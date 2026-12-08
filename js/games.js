/* Pianopret – spelletjes: Op het gehoor, Hoger of lager en Simon zegt.
 * Werkt met het keyboard (MIDI), de muis/vinger op het schermtoetsenbord en het computertoetsenbord.
 * app.js geeft de hulpfuncties mee (geluid, punten verwerken, terug naar het menu).
 */
(function () {
  'use strict';

  const $ = s => document.querySelector(s);
  const isBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const whites = (lo, hi) => { const a = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) a.push(m); return a; };
  const pickFrom = (list, not) => { let x; do { x = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && x === not); return x; };

  const DIFFS = [['easy', 'Makkelijk'], ['normal', 'Normaal'], ['hard', 'Moeilijk']];

  /* ---------------- De spelletjes ---------------- */
  const GAMES = {
    ear: {
      id: 'ear', icon: '👂', name: 'Op het gehoor',
      blurb: 'Je hoort een noot. Zoek hem op het keyboard! Na een foute toets hoor je of hij hoger of lager is.',
      options: [],
      key: o => 'ear|' + o.diff,
      unit: 'van 10 in één keer',
      range: o => (o.diff === 'hard' ? [48, 72] : [60, 72]),
      labels: o => o.diff === 'easy',
      help(o) { return o.diff === 'easy' ? 'Vijf toetsen: C D E F G, met namen erop.' : o.diff === 'normal' ? 'Alle witte toetsen van C tot C.' : 'Twee octaven, ook de zwarte toetsen.'; }
    },
    hl: {
      id: 'hl', icon: '↕️', name: 'Hoger of lager',
      blurb: 'Je hoort twee noten. Ging de tweede omhoog of omlaag? Je hebt drie levens.',
      options: [],
      key: o => 'hl|' + o.diff,
      unit: 'goed',
      range: () => [48, 84],
      labels: () => false,
      help(o) { return o.diff === 'easy' ? 'De noten liggen ver uit elkaar.' : o.diff === 'normal' ? 'De noten liggen dichter bij elkaar.' : 'Soms maar één toets verschil!'; }
    },
    simon: {
      id: 'simon', icon: '🧠', name: 'Simon zegt',
      blurb: 'Luister en kijk welke toetsen oplichten, en speel ze daarna na. Elke ronde komt er één bij.',
      options: [],
      key: o => 'simon|' + o.diff,
      unit: 'lang',
      range: () => [60, 72],
      labels: () => false,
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
    buildKeyboard(lo, hi, g.labels(opts));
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
    buildKeyboard(lo, hi, g.labels(opts));
  }

  function start() {
    const id = $('#game-name').dataset.game;
    const g = GAMES[id];
    deps.init();
    if (deps.saveOpts) deps.saveOpts(id, opts);
    $('#game-start').classList.add('hidden');
    $('#game-end').classList.add('hidden');
    $('#game-sub').textContent = DIFFS.find(d => d[0] === opts.diff)[1];
    cur = id === 'ear' ? startEar() : id === 'hl' ? startHL() : startSimon();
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

  // een noot laten horen
  function playNote(st, n, ms) {
    const v = deps.play(n);
    if (v) { st.voices.push(v); later(() => v.stop(), ms || 800); }
  }
  // De laagste toetsen van het keyboard (C2–B2, helemaal links) of de spatiebalk = nog eens horen.
  const REPLAY_BELOW = 48;
  function replayBtn(label) {
    return `<button class="btn ghost replay" id="game-replay">🔊 ${label || 'Nog eens horen'}</button>` +
      `<div class="replay-hint">of druk op een van de laagste toetsen (helemaal links) of op de spatiebalk</div>`;
  }

  /* ---------------- Op het gehoor ---------------- */
  function startEar() {
    const pool = opts.diff === 'easy' ? [60, 62, 64, 65, 67] : opts.diff === 'normal' ? whites(60, 72) : (() => { const a = []; for (let m = 48; m <= 72; m++) a.push(m); return a; })();
    const ROUNDS = 10;
    const st = { timers: [], voices: [], round: 0, score: 0, found: 0, tries: 0, target: null, busy: true };
    const upd = () => setStats(`✔ ${st.score}`, `${Math.min(st.round, ROUNDS)}/${ROUNDS}`);
    const hear = () => { if (st.target != null) playNote(st, st.target, 900); };
    const ask = () => {
      if (st.round >= ROUNDS) { end(st.score, { good: st.found }); return; }
      st.round++;
      st.tries = 0;
      st.target = pickFrom(pool, st.target);
      unmarkAll('target');
      upd();
      $('#game-prompt').innerHTML = `<div class="big-letter">🎧</div><div class="clef-name">Welke toets hoor je?</div>` + replayBtn();
      $('#game-replay').onclick = hear;
      st.replay = hear;
      setMsg('Luister goed…');
      st.busy = false;
      later(hear, 300);
    };
    st.note = n => {
      if (st.over || st.busy) return;
      if (n === st.target) {
        mark(n, 'good', 500);
        if (st.tries === 0) { st.score++; setMsg('Goed! In één keer! 🎉', 'good'); }
        else setMsg('Gevonden!', 'good');
        st.found++;
        st.busy = true;
        upd();
        later(ask, 1100);
      } else {
        mark(n, 'bad', 400);
        st.tries++;
        if (st.tries >= 3) {
          st.busy = true;
          mark(st.target, 'target');
          setMsg('Deze was het – luister nog eens.', 'bad');
          later(hear, 500);
          later(ask, 2200);
        } else {
          setMsg(n < st.target ? 'Hoger ⬆️' : 'Lager ⬇️', 'bad');
          later(hear, 650);
        }
      }
    };
    $('#game-prompt').innerHTML = '<div class="big-letter">Klaar?</div>';
    upd();
    st.timers.push(setTimeout(ask, 700));
    return st;
  }

  /* ---------------- Hoger of lager ---------------- */
  function startHL() {
    const [lo, hi] = opts.diff === 'easy' ? [5, 12] : opts.diff === 'normal' ? [2, 7] : [1, 4];
    const st = { timers: [], voices: [], score: 0, lives: 3, a: null, b: null, phase: 'listen' };
    const hearts = () => '❤️'.repeat(st.lives) + '🤍'.repeat(3 - st.lives);
    const upd = () => setStats(`✔ ${st.score}`, hearts());
    const playPair = () => {
      st.phase = 'listen';
      setButtons(false);
      playNote(st, st.a, 650);
      later(() => playNote(st, st.b, 650), 850);
      later(() => { st.phase = 'answer'; setButtons(true); setMsg('Ging hij omhoog of omlaag?'); }, 1550);
    };
    const setButtons = on => document.querySelectorAll('#game-prompt .hl-btn').forEach(b => { b.disabled = !on; });
    const ask = () => {
      unmarkAll('lit'); unmarkAll('good'); unmarkAll('bad');
      const step = lo + Math.floor(Math.random() * (hi - lo + 1));
      const up = Math.random() < 0.5;
      const a = 55 + Math.floor(Math.random() * 18);   // G3 … C5
      st.a = a;
      st.b = up ? a + step : a - step;
      $('#game-prompt').innerHTML =
        `<div class="hl-row"><button class="hl-btn" data-a="down">⬇️<span>Lager</span></button>` +
        `<button class="hl-btn" data-a="up">⬆️<span>Hoger</span></button></div>` + replayBtn('Nog eens horen');
      document.querySelectorAll('#game-prompt .hl-btn').forEach(b => { b.onclick = () => answer(b.dataset.a === 'up'); });
      $('#game-replay').onclick = () => { if (st.phase === 'answer') playPair(); };
      st.replay = () => { if (st.phase === 'answer') playPair(); };
      setMsg('Luister…');
      upd();
      later(playPair, 400);
    };
    const answer = up => {
      if (st.over || st.phase !== 'answer') return;
      st.phase = 'wait';
      setButtons(false);
      const right = (st.b > st.a) === up;
      mark(st.a, 'lit');
      mark(st.b, right ? 'good' : 'bad');
      if (right) { st.score++; setMsg(`Goed! Hij ging ${st.b > st.a ? 'omhoog ⬆️' : 'omlaag ⬇️'}`, 'good'); }
      else { st.lives--; setMsg(`Nee, hij ging ${st.b > st.a ? 'omhoog ⬆️' : 'omlaag ⬇️'}`, 'bad'); }
      upd();
      if (st.lives <= 0) later(() => end(st.score, { good: st.score }), 1500);
      else later(ask, 1500);
    };
    // pianotoets: linkerhelft = lager, rechterhelft = hoger (de laagste toetsen zijn voor nog eens horen)
    st.note = n => answer(n >= 66);
    $('#game-prompt').innerHTML = '<div class="big-letter">Klaar?</div>';
    setMsg('Antwoord met de knoppen, of met je keyboard: links = lager, rechts = hoger.');
    upd();
    st.timers.push(setTimeout(ask, 1200));
    return st;
  }

  /* ---------------- Simon zegt ---------------- */
  // Elke toon een eigen felle kleur (zoals bij het echte Simon-spel), zodat je ze beter onthoudt.
  const SIMON_COLORS = ['#ff3b3b', '#ff5fa2', '#ff8c1a', '#c45bff', '#ffd000', '#2fd05a', '#00c2c7', '#2e8bff', '#8a5cff', '#ff6a3d', '#e04bd0', '#a3e635'];
  function simonFlash(n, ms) {
    const col = SIMON_COLORS[((n % 12) + 12) % 12];
    const k = keyEl(n);
    if (k) k.style.setProperty('--lit', col);
    mark(n, 'lit', ms);
    const dot = $('#simon-dot');
    if (dot) {
      dot.style.setProperty('--lit', col);
      dot.classList.remove('on'); void dot.offsetWidth; dot.classList.add('on');
      clearTimeout(simonFlash.t);
      simonFlash.t = setTimeout(() => dot.classList.remove('on'), ms);
    }
  }
  function startSimon() {
    const pool = opts.diff === 'easy' ? [60, 62, 64, 65, 67] : opts.diff === 'normal' ? whites(60, 72) : [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71];
    const st = { timers: [], voices: [], seq: [], idx: 0, phase: 'listen', score: 0, correct: 0 };
    const upd = () => setStats(`🧠 ${st.score}`, st.phase === 'input' ? '🎹 jij' : '👂 luister');
    const round = () => {
      st.seq.push(pickFrom(pool, st.seq[st.seq.length - 1]));
      st.phase = 'listen';
      st.idx = 0;
      upd();
      $('#game-prompt').innerHTML = `<div id="simon-dot" class="simon-dot"><span>${st.seq.length}</span></div><div class="clef-name">${st.seq.length === 1 ? 'noot' : 'noten'}</div>`;
      setMsg('Luister en kijk…');
      const speed = opts.diff === 'hard' ? 0.75 : 1;
      const dur = Math.max(260, (560 - st.seq.length * 18) * speed), gap = 160 * speed;
      st.seq.forEach((n, i) => {
        later(() => {
          simonFlash(n, dur);
          const v = deps.play(n);
          if (v) { st.voices.push(v); later(() => v.stop(), dur); }
        }, 500 + i * (dur + gap));
      });
      later(() => { st.phase = 'input'; upd(); setMsg('Nu jij! Speel ze na.'); }, 500 + st.seq.length * (dur + gap));
    };
    st.note = n => {
      if (st.over || st.phase !== 'input') return;
      if (n === st.seq[st.idx]) {
        simonFlash(n, 260);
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
    if (cur && cur.replay && n < REPLAY_BELOW && !cur.over) { cur.replay(); return; }
    if (cur && cur.note) cur.note(n);
  }
  // spatiebalk = nog eens horen
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || !$('#screen-game').classList.contains('active') || !cur || !cur.replay || cur.over) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    e.preventDefault();
    if (!e.repeat) cur.replay();
  });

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
