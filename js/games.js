/* Pianopret – spelletjes: Noten raden en Simon zegt.
 * Werkt met het keyboard (MIDI), de muis/vinger op het schermtoetsenbord en het computertoetsenbord.
 * app.js geeft de hulpfuncties mee (geluid, punten verwerken, terug naar het menu).
 */
(function () {
  'use strict';

  const $ = s => document.querySelector(s);
  const isBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const LETTER_IDX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];   // C=0 … B=6 (♯ hoort bij de letter eronder)
  const dia = m => Math.floor(m / 12) * 7 + LETTER_IDX[m % 12];
  const whites = (lo, hi) => { const a = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) a.push(m); return a; };
  const pickFrom = (list, not) => { let x; do { x = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && x === not); return x; };

  const DIFFS = [['easy', 'Makkelijk'], ['normal', 'Normaal'], ['hard', 'Moeilijk']];

  /* ---------------- De spelletjes ---------------- */
  const GAMES = {
    notes: {
      id: 'notes', icon: '🔎', name: 'Noten raden',
      blurb: 'Je ziet een noot. Welke toets is het? Raad er zoveel mogelijk in één minuut.',
      options: [['view', 'Wat zie je', [['staff', 'Notenbalk'], ['letter', 'Letters']]]],
      key: o => 'notes|' + o.view + '|' + o.diff,
      unit: 'goed',
      range(o) {
        if (o.view === 'letter') return [48, 83];
        return o.diff === 'easy' ? [60, 72] : o.diff === 'normal' ? [60, 84] : [41, 84];
      },
      help(o) {
        if (o.view === 'letter') return o.diff === 'hard' ? 'Alle toetsen, ook de zwarte (♯). Elke octaaf is goed.' : o.diff === 'easy' ? 'De letters C, D, E, F en G. Elke octaaf is goed.' : 'Alle witte toetsen: C D E F G A B. Elke octaaf is goed.';
        return o.diff === 'easy' ? 'Vijf noten vanaf de middelste C (C t/m G), met namen op de toetsen.' : o.diff === 'normal' ? 'Vioolsleutel, van de middelste C tot de hoge A.' : 'Vioolsleutel én bassleutel, ook met hulplijntjes.';
      }
    },
    simon: {
      id: 'simon', icon: '🧠', name: 'Simon zegt',
      blurb: 'Luister en kijk welke toetsen oplichten, en speel ze daarna na. Elke ronde komt er één bij.',
      options: [],
      key: o => 'simon|' + o.diff,
      unit: 'lang',
      range: () => [60, 72],
      help(o) { return o.diff === 'easy' ? 'Vijf toetsen: C D E F G.' : o.diff === 'normal' ? 'Alle witte toetsen van C tot C.' : 'Ook de zwarte toetsen, en het gaat sneller.'; }
    }
  };

  let deps = null;     // { Snd, finish(result) → html, leave(), best(key), labels }
  let cur = null;      // het spel dat nu loopt
  let opts = {};

  /* ---------------- Schermtoetsenbord ---------------- */
  function buildKeyboard(lo, hi, labels) {
    const box = $('#game-kb');
    box.innerHTML = '';
    const ws = whites(lo, hi);
    const w = 100 / ws.length;
    ws.forEach((m, i) => {
      const k = document.createElement('div');
      k.className = 'gk white';
      k.dataset.n = m;
      k.style.left = (i * w) + '%';
      k.style.width = w + '%';
      if (labels || m === 60) k.innerHTML = `<span>${labels ? NAMES[m % 12] : 'C4'}</span>`;
      box.appendChild(k);
    });
    for (let m = lo; m <= hi; m++) {
      if (!isBlack(m)) continue;
      const i = ws.indexOf(m - 1);
      if (i < 0) continue;
      const k = document.createElement('div');
      k.className = 'gk black';
      k.dataset.n = m;
      k.style.left = ((i + 1) * w - w * 0.3) + '%';
      k.style.width = (w * 0.6) + '%';
      box.appendChild(k);
    }
    box.style.setProperty('--white-w', w + '%');
  }
  function keyEl(n) { return $('#game-kb .gk[data-n="' + n + '"]'); }
  function mark(n, cls, ms) {
    const k = keyEl(n);
    if (!k) return;
    k.classList.add(cls);
    clearTimeout(k['t' + cls]);
    if (ms) k['t' + cls] = setTimeout(() => k.classList.remove(cls), ms);
  }
  function unmarkAll(cls) { document.querySelectorAll('#game-kb .gk.' + cls).forEach(k => k.classList.remove(cls)); }
  // vinger of muis op het schermtoetsenbord
  let ptrNote = null;
  function bindKeyboard() {
    const box = $('#game-kb');
    box.addEventListener('pointerdown', e => {
      const k = e.target.closest('.gk');
      if (!k) return;
      e.preventDefault();
      ptrNote = +k.dataset.n;
      deps.press(ptrNote);
    });
    const up = () => { if (ptrNote != null) { deps.release(ptrNote); ptrNote = null; } };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointerleave', up);
    box.addEventListener('pointercancel', up);
  }

  /* ---------------- Notenbalk tekenen (SVG) ---------------- */
  function staffSvg(m, clef) {
    const gap = 16, top = 60, W = 260, H = 210;
    const bottomY = top + 4 * gap;
    const ref = clef === 'bass' ? dia(43) : dia(64);    // onderste lijn: G2 (bas) of E4 (viool)
    const d = dia(m);
    const y = bottomY - (d - ref) * gap / 2;
    const x = 160;
    let s = `<svg class="staff" viewBox="0 0 ${W} ${H}" role="img" aria-label="noot op de notenbalk">`;
    for (let i = 0; i < 5; i++) s += `<line x1="10" x2="${W - 10}" y1="${top + i * gap}" y2="${top + i * gap}" />`;
    // sleutel
    s += clef === 'bass'
      ? `<text class="clef" x="16" y="${top + gap * 2.15}" font-size="${gap * 3.9}">𝄢</text>`
      : `<text class="clef" x="12" y="${top + gap * 3.35}" font-size="${gap * 5.4}">𝄞</text>`;
    // hulplijntjes
    for (let k = ref - 2; k >= d; k -= 2) { const ly = bottomY - (k - ref) * gap / 2; s += `<line class="ledger" x1="${x - 17}" x2="${x + 17}" y1="${ly}" y2="${ly}" />`; }
    for (let k = ref + 10; k <= d; k += 2) { const ly = bottomY - (k - ref) * gap / 2; s += `<line class="ledger" x1="${x - 17}" x2="${x + 17}" y1="${ly}" y2="${ly}" />`; }
    // kruis
    if (isBlack(m)) s += `<text class="acc" x="${x - 30}" y="${y + 7}" font-size="26">♯</text>`;
    // noot met steel
    const up = d < ref + 4;
    s += `<ellipse class="head" cx="${x}" cy="${y}" rx="9.5" ry="7" transform="rotate(-20 ${x} ${y})" />`;
    s += up ? `<line class="stem" x1="${x + 8.6}" x2="${x + 8.6}" y1="${y - 2}" y2="${y - 50}" />`
      : `<line class="stem" x1="${x - 8.6}" x2="${x - 8.6}" y1="${y + 2}" y2="${y + 50}" />`;
    return s + '</svg>';
  }

  /* ---------------- Algemeen ---------------- */
  function setMsg(text, cls) { const el = $('#game-msg'); el.textContent = text || ''; el.className = 'game-msg' + (cls ? ' ' + cls : ''); }
  function setStats(a, b) { $('#game-score').textContent = a; $('#game-extra').textContent = b || ''; $('#game-extra').classList.toggle('hidden', !b); }

  function openMenu(gameId) {
    const g = GAMES[gameId];
    stop();
    cur = null;
    opts = Object.assign({ diff: 'easy' }, (deps.lastOpts && deps.lastOpts(gameId)) || {});
    g.options.forEach(([k, , vals]) => { if (!vals.some(v => v[0] === opts[k])) opts[k] = vals[0][0]; });
    $('#game-name').textContent = g.icon + ' ' + g.name;
    $('#game-sub').textContent = '';
    setStats('', '');
    $('#game-prompt').innerHTML = '';
    setMsg('');
    renderStart(g);
    $('#game-end').classList.add('hidden');
    $('#game-start').classList.remove('hidden');
    const [lo, hi] = g.range(opts);
    buildKeyboard(lo, hi, gameId === 'notes' && opts.diff === 'easy' && opts.view === 'staff');
  }
  function renderStart(g) {
    const seg = (key, label, vals) => `<div class="pick-row"><span>${label}</span><span class="seg" data-key="${key}">` +
      vals.map(([v, t]) => `<button data-v="${v}" class="${opts[key] === v ? 'on' : ''}">${t}</button>`).join('') + '</span></div>';
    const best = deps.best(g.key(opts));
    $('#game-start-body').innerHTML =
      `<h2>${g.icon} ${g.name}</h2><p class="muted">${g.blurb}</p>` +
      g.options.map(([k, l, v]) => seg(k, l, v)).join('') +
      seg('diff', 'Moeilijkheid', DIFFS) +
      `<p class="game-help">${g.help(opts)}</p>` +
      `<p class="game-best">${best ? '🏆 Jouw record: <b>' + best + '</b> ' + g.unit : 'Nog geen record – zet er een neer!'}</p>`;
    document.querySelectorAll('#game-start-body .seg').forEach(sg => {
      sg.querySelectorAll('button').forEach(b => {
        b.onclick = () => { opts[sg.dataset.key] = b.dataset.v; openMenuKeep(g); };
      });
    });
  }
  function openMenuKeep(g) {
    renderStart(g);
    const [lo, hi] = g.range(opts);
    buildKeyboard(lo, hi, g.id === 'notes' && opts.diff === 'easy' && opts.view === 'staff');
  }

  function start() {
    const id = $('#game-name').dataset.game;
    const g = GAMES[id];
    deps.init();
    if (deps.saveOpts) deps.saveOpts(id, opts);
    $('#game-start').classList.add('hidden');
    $('#game-end').classList.add('hidden');
    $('#game-sub').textContent = DIFFS.find(d => d[0] === opts.diff)[1] + (id === 'notes' ? ' · ' + (opts.view === 'staff' ? 'Notenbalk' : 'Letters') : '');
    cur = id === 'notes' ? startNotes() : startSimon();
    cur.g = g;
  }
  function stop() {
    if (!cur) return;
    cur.stopped = true;
    (cur.timers || []).forEach(clearTimeout);
    clearInterval(cur.tick);
    (cur.voices || []).forEach(v => { try { v.stop(); } catch (e) { /* al klaar */ } });
  }
  function end(score, extra) {
    if (!cur || cur.over) return;
    cur.over = true;
    stop();
    unmarkAll('target');
    const g = cur.g;
    const res = Object.assign({ game: g.id, key: g.key(opts), score, diff: opts.diff, unit: g.unit }, extra);
    const html = deps.finish(res);
    $('#game-end-body').innerHTML = html;
    $('#game-end').classList.remove('hidden');
    endAt = performance.now();
  }
  const later = (fn, ms) => { const t = setTimeout(() => { if (cur && !cur.stopped) fn(); }, ms); cur.timers.push(t); return t; };

  /* ---------------- Noten raden ---------------- */
  function notesPool() {
    if (opts.view === 'letter') {
      const pcs = opts.diff === 'easy' ? [0, 2, 4, 5, 7] : opts.diff === 'normal' ? [0, 2, 4, 5, 7, 9, 11] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      return pcs.map(pc => ({ pc, m: 60 + pc }));
    }
    if (opts.diff === 'easy') return [60, 62, 64, 65, 67].map(m => ({ m, clef: 'treble' }));
    if (opts.diff === 'normal') return whites(60, 81).map(m => ({ m, clef: 'treble' }));
    return whites(57, 84).map(m => ({ m, clef: 'treble' })).concat(whites(41, 60).map(m => ({ m, clef: 'bass' })));
  }
  function startNotes() {
    const st = { timers: [], score: 0, wrong: 0, streak: 0, bestStreak: 0, left: 60, pool: notesPool(), target: null, firstTry: true };
    const show = () => {
      const prev = st.last || null;
      st.target = pickFrom(st.pool, prev);
      if (prev && st.pool.length > 1) while (st.target.m === prev.m) st.target = pickFrom(st.pool, prev);
      st.firstTry = true;
      unmarkAll('target');
      const t = st.target;
      $('#game-prompt').innerHTML = opts.view === 'letter'
        ? `<div class="big-letter">${NAMES[t.pc]}</div>`
        : staffSvg(t.m, t.clef) + (t.clef === 'bass' ? '<div class="clef-name">bassleutel</div>' : '');
      $('#game-prompt').classList.remove('pop'); void $('#game-prompt').offsetWidth; $('#game-prompt').classList.add('pop');
    };
    const upd = () => setStats(`✔ ${st.score}`, `⏱ ${st.left}s`);
    st.note = n => {
      if (st.over || !st.target) return;
      const t = st.target;
      const ok = opts.view === 'letter' ? ((n % 12) + 12) % 12 === t.pc : n === t.m;
      if (ok) {
        mark(n, 'good', 300);
        unmarkAll('target');
        if (st.firstTry) { st.score++; st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); setMsg(st.streak >= 5 ? `🔥 ${st.streak} op rij!` : 'Goed!', 'good'); }
        else setMsg('Ja, die is het.', '');
        upd();
        st.last = t;
        st.target = null;          // tot de volgende noot verschijnt telt een toets niet
        later(show, 220);
      } else {
        mark(n, 'bad', 400);
        st.wrong++;
        st.streak = 0;
        st.firstTry = false;
        // laat zien welke toets het wel is
        const hintN = opts.view === 'letter' ? 60 + t.pc : t.m;
        mark(hintN, 'target');
        setMsg('Niet goed – de juiste toets licht op.', 'bad');
      }
    };
    st.tick = setInterval(() => {
      st.left--;
      upd();
      if (st.left <= 0) end(st.score, { wrong: st.wrong, bestStreak: st.bestStreak, good: st.score });
    }, 1000);
    // even aftellen
    $('#game-prompt').innerHTML = '<div class="big-letter">Klaar?</div>';
    setMsg('Speel de noot die je ziet.');
    upd();
    st.timers.push(setTimeout(show, 900));
    return st;
  }

  /* ---------------- Simon zegt ---------------- */
  function startSimon() {
    const pool = opts.diff === 'easy' ? [60, 62, 64, 65, 67] : opts.diff === 'normal' ? whites(60, 72) : [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71];
    const st = { timers: [], voices: [], seq: [], idx: 0, phase: 'listen', score: 0, correct: 0 };
    const upd = () => setStats(`🧠 ${st.score}`, st.phase === 'input' ? '🎹 jij' : '👂 luister');
    const round = () => {
      st.seq.push(pickFrom(pool, st.seq[st.seq.length - 1]));
      st.phase = 'listen';
      st.idx = 0;
      upd();
      $('#game-prompt').innerHTML = `<div class="big-letter">${st.seq.length}</div><div class="clef-name">${st.seq.length === 1 ? 'noot' : 'noten'}</div>`;
      setMsg('Luister en kijk…');
      const speed = opts.diff === 'hard' ? 0.75 : 1;
      const dur = Math.max(260, (560 - st.seq.length * 18) * speed), gap = 160 * speed;
      st.seq.forEach((n, i) => {
        later(() => {
          mark(n, 'lit', dur);
          const v = deps.play(n);
          if (v) { st.voices.push(v); later(() => v.stop(), dur); }
        }, 500 + i * (dur + gap));
      });
      later(() => { st.phase = 'input'; upd(); setMsg('Nu jij! Speel ze na.'); }, 500 + st.seq.length * (dur + gap));
    };
    st.note = n => {
      if (st.over || st.phase !== 'input') return;
      if (n === st.seq[st.idx]) {
        mark(n, 'good', 250);
        st.correct++;
        st.idx++;
        if (st.idx === st.seq.length) {
          st.score = st.seq.length;
          st.phase = 'wait';
          upd();
          setMsg(st.score >= 5 ? `Super! ${st.score} noten onthouden.` : 'Goed zo!', 'good');
          later(round, 1000);
        }
      } else {
        mark(n, 'bad', 600);
        mark(st.seq[st.idx], 'target');
        st.phase = 'over';
        setMsg('Oei, dat was een andere toets.', 'bad');
        later(() => end(st.score, { good: st.correct }), 1300);
      }
    };
    $('#game-prompt').innerHTML = '<div class="big-letter">Klaar?</div>';
    upd();
    st.timers.push(setTimeout(round, 600));
    return st;
  }

  /* ---------------- Koppeling met app.js ---------------- */
  let endAt = 0;
  function noteOn(n) {
    // eindscherm: met de pianotoetsen kiezen (links = andere spelletjes, rechts = nog een keer)
    if (!$('#game-end').classList.contains('hidden')) {
      if (performance.now() - endAt < 1200) return;
      const btn = n < 66 ? $('#game-menu') : $('#game-again');
      endAt = Infinity;
      btn.classList.add('key-pick');
      setTimeout(() => { btn.classList.remove('key-pick'); btn.click(); }, 180);
      return;
    }
    // startscherm: een toets op het keyboard start het spel
    if (!$('#game-start').classList.contains('hidden')) { start(); return; }
    if (cur && cur.note) cur.note(n);
  }

  function init(d) {
    deps = d;
    bindKeyboard();
    $('#game-go').onclick = start;
    $('#game-again').onclick = () => { $('#game-end').classList.add('hidden'); start(); };
    $('#game-menu').onclick = () => { stop(); cur = null; deps.leave(); };
    $('#game-back').onclick = () => { if (cur && !cur.over && !cur.stopped) stop(); cur = null; deps.leave(); };
  }
  function open(id) {
    $('#game-name').dataset.game = id;
    openMenu(id);
  }

  window.PianoGames = {
    LIST: Object.values(GAMES).map(g => ({ id: g.id, icon: g.icon, name: g.name, blurb: g.blurb, unit: g.unit })),
    init, open, noteOn, stop: () => { stop(); cur = null; },
    active: () => $('#screen-game').classList.contains('active')
  };
})();
