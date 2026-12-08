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
      blurb: 'Je hoort twee noten. Ging de tweede omhoog of omlaag, en hoe ver? Je hebt vijf hartjes.',
      options: [],
      key: o => 'hl|' + o.diff + '|afstand',
      unit: 'goed',
      range: () => [48, 84],
      labels: () => false,
      help(o) {
        return (o.diff === 'easy' ? 'Afstand: dichtbij of ver.' : o.diff === 'normal' ? 'Afstand: dichtbij, middel of ver.' : 'Afstand: precies hoeveel stapjes (1 t/m 7).') +
          ' Je telt alleen witte toetsen: C → D is 1 stapje, C → E 2, C → hoge C 7. Een punt voor de richting en een punt voor de afstand. Je hebt 5 hartjes: een foute richting kost er 2, een foute afstand 1 (allebei fout: 2).';
      }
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
  // Afstanden om in te schatten, geteld in witte toetsen (zoals stapjes op de notenbalk:
  // C → D = 1, C → E = 2, C → hoge C = 7). Bij de afstand zijn beide noten altijd witte toetsen.
  function distChoices() {
    if (opts.diff === 'easy') return [['near', 'Dichtbij', '1–2 stapjes', 1, 2], ['far', 'Ver', '5–7 stapjes', 5, 7]];
    if (opts.diff === 'normal') return [['near', 'Dichtbij', '1–2 stapjes', 1, 2], ['mid', 'Middel', '3–4 stapjes', 3, 4], ['far', 'Ver', '5–7 stapjes', 5, 7]];
    return [1, 2, 3, 4, 5, 6, 7].map(n => [String(n), String(n), n === 1 ? 'stapje' : 'stapjes', n, n]);
  }
  const WHITE = whites(48, 84);
  function startHL() {
    const withDist = true;   // altijd: eerst hoger of lager, dan hoe ver
    const [lo, hi] = opts.diff === 'easy' ? [5, 12] : opts.diff === 'normal' ? [2, 7] : [1, 4];
    const dists = withDist ? distChoices() : null;
    const LIVES = 5;
    const st = { timers: [], voices: [], score: 0, lives: LIVES, a: null, b: null, phase: 'listen', up: null };
    const hearts = () => '❤️'.repeat(Math.max(0, st.lives)) + '🤍'.repeat(LIVES - Math.max(0, st.lives));
    const upd = () => setStats(`✔ ${st.score}`, hearts());
    const setButtons = (sel, on) => document.querySelectorAll('#game-prompt ' + sel).forEach(b => { b.disabled = !on; });
    const playPair = () => {
      const was = st.phase;
      st.phase = 'listen';
      setButtons('.hl-btn', false); setButtons('.dist-btn', false);
      playNote(st, st.a, 650);
      later(() => playNote(st, st.b, 650), 850);
      later(() => {
        st.phase = was === 'dist' ? 'dist' : 'answer';
        if (st.phase === 'dist') { setButtons('.dist-btn', true); setMsg('Hoe ver liggen ze uit elkaar?'); }
        else { setButtons('.hl-btn', true); setMsg('Ging hij omhoog of omlaag?'); }
      }, 1550);
    };
    const ask = () => {
      unmarkAll('lit'); unmarkAll('good'); unmarkAll('bad'); unmarkAll('between');
      const up = Math.random() < 0.5;
      if (withDist) {
        // witte toetsen: start tussen C4 en C5, dan tot 7 witte toetsen omhoog of omlaag (blijft altijd op het toetsenbord C3–C6)
        const d = dists[Math.floor(Math.random() * dists.length)];
        const step = d[3] + Math.floor(Math.random() * (d[4] - d[3] + 1));
        const i0 = WHITE.indexOf(60), i1 = WHITE.indexOf(72);
        const ia = i0 + Math.floor(Math.random() * (i1 - i0 + 1));
        st.a = WHITE[ia];
        st.b = WHITE[up ? ia + step : ia - step];
      } else {
        const step = lo + Math.floor(Math.random() * (hi - lo + 1));
        st.a = 55 + Math.floor(Math.random() * 18);   // G3 … C5
        st.b = up ? st.a + step : st.a - step;
      }
      st.up = null;
      $('#game-prompt').innerHTML =
        `<div class="hl-row"><button class="hl-btn" data-a="down">⬇️<span>Lager</span></button>` +
        `<button class="hl-btn" data-a="up">⬆️<span>Hoger</span></button></div>` +
        (withDist ? `<div class="dist-row hidden"><div class="dist-q">Hoe ver?</div>` +
          dists.map(d => `<button class="dist-btn${dists.length > 3 ? ' small' : ''}" data-d="${d[0]}"><b>${d[1]}</b><span>${d[2]}</span></button>`).join('') + '</div>' : '') +
        replayBtn('Nog eens horen');
      document.querySelectorAll('#game-prompt .hl-btn').forEach(b => { b.onclick = () => answer(b.dataset.a === 'up'); });
      document.querySelectorAll('#game-prompt .dist-btn').forEach(b => { b.onclick = () => answerDist(b.dataset.d); });
      $('#game-replay').onclick = () => st.replay();
      st.replay = () => { if (st.phase === 'answer' || st.phase === 'dist') playPair(); };
      setMsg('Luister…');
      upd();
      later(playPair, 400);
    };
    // alles laten zien: beide toetsen, en de toetsen ertussen
    const reveal = good => {
      mark(st.a, 'lit');
      mark(st.b, good ? 'good' : 'bad');
      const [x, y] = st.a < st.b ? [st.a, st.b] : [st.b, st.a];
      for (let m = x + 1; m < y; m++) if (!withDist || !isBlack(m)) mark(m, 'between');
    };
    // afstand: in witte toetsen bij "+ Afstand", anders in alle toetsen
    const steps = () => (withDist ? Math.abs(WHITE.indexOf(st.b) - WHITE.indexOf(st.a)) : Math.abs(st.b - st.a));
    const dirText = () => (st.b > st.a ? 'omhoog ⬆️' : 'omlaag ⬇️');
    const next = () => { upd(); if (st.lives <= 0) later(() => end(st.score, { good: st.score }), 1700); else later(ask, 1900); };
    const answer = up => {
      if (st.over || st.phase !== 'answer') return;
      setButtons('.hl-btn', false);
      const right = (st.b > st.a) === up;
      document.querySelector(`#game-prompt .hl-btn[data-a="${up ? 'up' : 'down'}"]`).classList.add(right ? 'right' : 'wrong');
      if (right) st.score++; else st.lives -= 2;   // foute richting: 2 hartjes
      if (withDist && st.lives > 0) {
        st.up = up;
        st.dirRight = right;
        st.phase = 'dist';
        $('#game-prompt .dist-row').classList.remove('hidden');
        setButtons('.dist-btn', true);
        setMsg(right ? `Goed, ${dirText()}! En hoe ver?` : `Nee, hij ging ${dirText()}. En hoe ver?`, right ? 'good' : 'bad');
        upd();
        return;
      }
      st.phase = 'wait';
      reveal(right);
      setMsg(right ? `Goed! Hij ging ${dirText()}` : `Nee, hij ging ${dirText()}`, right ? 'good' : 'bad');
      next();
    };
    const answerDist = id => {
      if (st.over || st.phase !== 'dist') return;
      st.phase = 'wait';
      setButtons('.dist-btn', false);
      const d = dists.find(x => x[0] === id);
      const n = steps();
      const right = n >= d[3] && n <= d[4];
      document.querySelector(`#game-prompt .dist-btn[data-d="${id}"]`).classList.add(right ? 'right' : 'wrong');
      if (!right) { const ok = dists.find(x => n >= x[3] && n <= x[4]); const el = ok && document.querySelector(`#game-prompt .dist-btn[data-d="${ok[0]}"]`); if (el) el.classList.add('right'); }
      // foute afstand: 1 hartje; was de richting ook al fout, dan blijft het bij die 2 hartjes
      if (right) st.score++; else if (st.dirRight) st.lives -= 1;
      reveal(right && st.dirRight);
      setMsg(`${right ? 'Goed! ' : ''}${n} ${n === 1 ? 'stapje' : 'stapjes'} ${dirText()} (witte toetsen)`, right ? 'good' : 'bad');
      next();
    };
    // pianotoets: bij omhoog/omlaag linkerhelft = lager, rechterhelft = hoger;
    // bij de afstand het keyboard in stukken van links (dichtbij) naar rechts (ver)
    st.note = n => {
      if (st.phase === 'answer') answer(n >= 66);
      else if (st.phase === 'dist' && dists.length <= 3) {
        const i = dists.length === 2 ? (n >= 66 ? 1 : 0) : (n < 61 ? 0 : n < 73 ? 1 : 2);
        answerDist(dists[i][0]);
      }
    };
    $('#game-prompt').innerHTML = '<div class="big-letter">Klaar?</div>';
    setMsg(withDist
      ? 'Eerst: omhoog of omlaag? Dan: hoe ver? Met de knoppen, of met je keyboard van links (dichtbij) naar rechts (ver).'
      : 'Antwoord met de knoppen, of met je keyboard: links = lager, rechts = hoger.');
    upd();
    st.timers.push(setTimeout(ask, 1400));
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
