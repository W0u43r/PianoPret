/* Pianopret – app: profielen, liedjeskeuze, speelmotor (wacht- en tempomodus) en weergave. */
(function () {
  'use strict';

  const Songs = window.PianoSongs;
  const Snd = window.PianoAudio;
  const Midi = window.PianoMidi;
  const Sheet = window.PianoSheet;

  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- Opslag (localStorage) ---------------- */
  const STORE_KEY = 'pianopret.v1';
  let store = loadStore();

  function loadStore() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { /* leeg */ }
    s = s || {};
    s.profiles = s.profiles || [];
    s.settings = Object.assign({ tempo: 100, accOn: true, accVol: 60, metro: false, hands: 'R', mode: 'wait', view: 'notes' }, s.settings);
    // fase 1 bewaarde scores per liedje; nu per liedje + handen + modus
    s.profiles.forEach(p => {
      Object.keys(p.best || {}).forEach(k => {
        if (!k.includes('|')) { p.best[k + '|R|wait'] = p.best[k]; delete p.best[k]; }
      });
    });
    return s;
  }
  function save() { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
  function profile() { return store.profiles.find(p => p.id === store.current) || null; }

  function dayStr(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function yesterdayStr() { const d = new Date(); d.setDate(d.getDate() - 1); return dayStr(d); }
  function streakOf(p) {
    if (!p.streak) return 0;
    return p.streak.last === dayStr(new Date()) || p.streak.last === yesterdayStr() ? p.streak.count : 0;
  }
  function bumpStreak(p) {
    const today = dayStr(new Date());
    if (p.streak && p.streak.last === today) return;
    const count = p.streak && p.streak.last === yesterdayStr() ? p.streak.count + 1 : 1;
    p.streak = { last: today, count };
  }
  function totalStars(p) {
    // per liedje telt de beste score
    const per = {};
    Object.entries(p.best || {}).forEach(([k, b]) => {
      const id = k.split('|')[0];
      per[id] = Math.max(per[id] || 0, b.stars || 0);
    });
    return Object.values(per).reduce((a, b) => a + b, 0);
  }
  function bestFor(p, songId) {
    let best = 0;
    Object.entries(p.best || {}).forEach(([k, b]) => { if (k.split('|')[0] === songId) best = Math.max(best, b.stars || 0); });
    return best;
  }

  const HANDS = { R: 'Rechterhand', L: 'Linkerhand', B: 'Beide handen' };
  const MODES = { wait: 'Wachten', tempo: 'Op tempo' };

  /* ---------------- Schermen ---------------- */
  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    if (id === 'screen-play') requestAnimationFrame(layout);
  }

  /* ---------------- Profielen ---------------- */
  const EMOJIS = ['🐱', '🐶', '🦊', '🐼', '🦄', '🐸', '🐵', '🦁', '🐧', '🚀', '⭐', '🎸'];
  const COLORS = ['#ff6b6b', '#ffa94d', '#fcc419', '#51cf66', '#4dabf7', '#9775fa', '#f783ac'];
  let pickedEmoji = EMOJIS[0];

  function renderProfiles() {
    const list = $('#profile-list');
    list.innerHTML = '';
    store.profiles.forEach(p => {
      const card = document.createElement('div');
      card.className = 'profile-card';
      card.style.setProperty('--c', p.color);
      card.innerHTML =
        `<button class="profile-open"><span class="avatar">${p.emoji}</span>` +
        `<span class="pname">${esc(p.name)}</span><span class="pstars">⭐ ${totalStars(p)}</span></button>` +
        `<button class="profile-del" title="Profiel verwijderen">×</button>`;
      card.querySelector('.profile-open').onclick = () => { Snd.init(); store.current = p.id; save(); openSongs(); };
      card.querySelector('.profile-del').onclick = () => {
        if (confirm(`Profiel "${p.name}" en alle sterren verwijderen?`)) {
          store.profiles = store.profiles.filter(x => x.id !== p.id);
          if (store.current === p.id) store.current = null;
          save();
          renderProfiles();
        }
      };
      list.appendChild(card);
    });
    const add = document.createElement('button');
    add.className = 'profile-card add';
    add.innerHTML = '<span class="avatar">+</span><span class="pname">Nieuw profiel</span>';
    add.onclick = openProfileForm;
    list.appendChild(add);
  }

  function openProfileForm() {
    $('#profile-form').classList.remove('hidden');
    $('#pf-name').value = '';
    pickedEmoji = EMOJIS[store.profiles.length % EMOJIS.length];
    renderEmojiPick();
    $('#pf-name').focus();
  }
  function renderEmojiPick() {
    const box = $('#pf-emojis');
    box.innerHTML = '';
    EMOJIS.forEach(e => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = e;
      b.className = e === pickedEmoji ? 'on' : '';
      b.onclick = () => { pickedEmoji = e; renderEmojiPick(); };
      box.appendChild(b);
    });
  }
  $('#profile-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#pf-name').value.trim();
    if (!name) return;
    const p = {
      id: 'p' + Date.now().toString(36),
      name,
      emoji: pickedEmoji,
      color: COLORS[store.profiles.length % COLORS.length],
      best: {},
      stats: {}
    };
    store.profiles.push(p);
    store.current = p.id;
    save();
    Snd.init();
    $('#profile-form').classList.add('hidden');
    openSongs();
  });
  $('#pf-cancel').onclick = () => $('#profile-form').classList.add('hidden');

  /* ---------------- Liedjes ---------------- */
  function openSongs() {
    const p = profile();
    if (!p) { renderProfiles(); show('screen-profiles'); return; }
    $('#who').innerHTML = `<span class="avatar sm" style="--c:${p.color}">${p.emoji}</span> ${esc(p.name)} <small>wisselen</small>`;
    const st = streakOf(p);
    $('#streak').innerHTML = `<span>🔥 ${st} ${st === 1 ? 'dag' : 'dagen'}</span><span>⭐ ${totalStars(p)}</span>`;
    const list = $('#song-list');
    list.innerHTML = '';
    Songs.list.forEach(song => {
      const stars = bestFor(p, song.id);
      const card = document.createElement('button');
      card.className = 'song-card lvl' + song.level;
      card.innerHTML =
        `<span class="lvl-chip">Niveau ${song.level}</span>` +
        `<span class="song-title">${esc(song.title)}</span>` +
        `<span class="song-sub">${esc(song.subtitle)}</span>` +
        `<span class="song-stars">${starHtml(stars)}</span>`;
      card.onclick = () => openSetup(song);
      list.appendChild(card);
    });
    show('screen-songs');
  }
  $('#who').onclick = () => { renderProfiles(); show('screen-profiles'); };

  const starHtml = n => '<i class="on">★</i>'.repeat(n) + '<i>★</i>'.repeat(3 - n);

  /* ---------------- Instellen voor het spelen ---------------- */
  let setupSong = null;

  function openSetup(song) {
    setupSong = song;
    $('#setup-title').textContent = song.title;
    $('#setup-sub').textContent = song.subtitle;
    renderSetup();
    $('#setup').classList.remove('hidden');
  }
  function renderSetup() {
    const s = store.settings;
    if (!setupSong.hasLeft && s.hands !== 'R') s.hands = 'R';
    document.querySelectorAll('#setup .seg').forEach(seg => {
      const key = seg.dataset.key;
      seg.querySelectorAll('button').forEach(b => {
        b.classList.toggle('on', s[key] === b.dataset.v);
        b.disabled = (key === 'hands' && b.dataset.v !== 'R' && !setupSong.hasLeft) ||
                     (key === 'view' && b.dataset.v === 'sheet' && !Sheet.available());
      });
    });
    $('#setup-help').textContent = s.mode === 'wait'
      ? 'Het liedje wacht tot je de goede toets speelt. Fijn om een nieuw liedje te leren.'
      : 'Het liedje loopt door, net als met een band. Je krijgt punten voor op tijd spelen.';
    if (!Sheet.available()) $('#setup-help').textContent += ' (Bladmuziek kon niet laden – is er internet?)';
    const p = profile();
    const rows = [];
    ['R', 'L', 'B'].forEach(h => ['wait', 'tempo'].forEach(m => {
      const b = p && p.best && p.best[setupSong.id + '|' + h + '|' + m];
      if (b) rows.push(`<span>${HANDS[h]} · ${MODES[m]}</span><span class="song-stars">${starHtml(b.stars)}</span>`);
    }));
    $('#setup-best').innerHTML = rows.length ? '<div class="best-grid">' + rows.join('') + '</div>' : '';
  }
  document.querySelectorAll('#setup .seg').forEach(seg => {
    seg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      store.settings[seg.dataset.key] = b.dataset.v;
      save();
      renderSetup();
    });
  });
  $('#setup-cancel').onclick = () => $('#setup').classList.add('hidden');
  $('#setup-start').onclick = () => { $('#setup').classList.add('hidden'); startSong(setupSong); };

  /* ---------------- MIDI & invoer ---------------- */
  Midi.init(status => {
    const pill = $('#midi-status');
    pill.classList.toggle('on', status.ok);
    pill.classList.toggle('off', !status.ok);
    pill.querySelector('.label').textContent = status.msg;
  });
  Midi.onNote((type, note, vel) => (type === 'on' ? noteOn(note, vel, 'midi') : noteOff(note)));
  $('#midi-retry').onclick = () => Midi.init();

  const down = new Set();        // toetsen die nu ingedrukt zijn
  const heldVoices = new Map();  // geluid voor muis/computertoetsen
  const keyFx = new Map();       // korte kleurflits per toets

  function noteOn(note, vel, src) {
    down.add(note);
    if (src !== 'midi') {
      Snd.init();
      const old = heldVoices.get(note);
      if (old) old.stop();
      heldVoices.set(note, Snd.userNote(note, vel / 127));
    }
    if (game && game.running && !game.paused && !game.finished) judge(note);
    else flash(note, 'neutral');
  }
  function noteOff(note) {
    down.delete(note);
    const v = heldVoices.get(note);
    if (v) { v.stop(); heldVoices.delete(note); }
  }
  function flash(note, type) { keyFx.set(note, { type, until: performance.now() + 280 }); }

  // Computertoetsenbord: A W S E D F T G Y H U J K O L P ; = C4 … E5. Z/X = octaaf omlaag/omhoog.
  const KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16 };
  let kbdBase = 60;
  const typing = el => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el.type === 'text' || el.type === '')));

  document.addEventListener('keydown', e => {
    if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space' && game && game.running && !game.finished && $('#screen-play').classList.contains('active')) {
      e.preventDefault();
      togglePause();
      return;
    }
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'z') { kbdBase = Math.max(36, kbdBase - 12); return; }
    if (k === 'x') { kbdBase = Math.min(84, kbdBase + 12); return; }
    if (k in KEYMAP) { e.preventDefault(); noteOn(kbdBase + KEYMAP[k], 100, 'kbd'); }
  });
  document.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    if (k in KEYMAP) noteOff(kbdBase + KEYMAP[k]);
  });

  /* ---------------- Speelmotor ---------------- */
  const EARLY = 0.75;          // wachtmodus: zoveel tellen te vroeg mag je een noot al spelen
  const PERFECT_S = 0.10;      // tempomodus: binnen 100 ms = perfect
  const GOOD_S = 0.25;         //             binnen 250 ms = goed, anders gemist
  const VISIBLE_BEATS = 6;     // zoveel tellen zie je vooruit
  let game = null;

  function startSong(song) {
    Snd.init();
    Snd.setVolume('acc', store.settings.accVol / 100);
    stopAccompaniment();
    const s = store.settings;
    const hands = song.hasLeft ? s.hands : 'R';
    const practice = h => hands === 'B' || hands === h;
    const notes = song.notes.map(n => Object.assign({}, n, { hit: false, missed: false, practice: practice(n.hand) }));
    const play = notes.filter(n => n.practice);
    const groups = [];
    play.forEach(n => {
      const g = groups.length && Math.abs(groups[groups.length - 1].b - n.b) < 1e-6 ? groups[groups.length - 1] : null;
      if (g) g.notes.push(n); else groups.push({ b: n.b, notes: [n] });
    });
    // begeleiding: akkoorden (zonder bas als er een linkerhand is) + de hand die je niet oefent
    const acc = Songs.buildAccompaniment(song, { bass: !song.hasLeft })
      .concat(notes.filter(n => !n.practice).map(n => ({ p: [n.p], b: n.b, d: n.d * 0.95, v: 0.75 })))
      .sort((a, b) => a.b - b.b);

    const pitches = notes.map(n => n.p);
    const lo = Math.min.apply(null, pitches), hi = Math.max.apply(null, pitches);
    kb.low = Math.min(48, Math.floor(lo / 12) * 12);
    kb.high = Math.max(84, Math.ceil((hi + 1) / 12) * 12);

    game = {
      song, notes, play, groups, acc, hands,
      mode: s.mode, view: s.view === 'sheet' && Sheet.available() ? 'sheet' : 'notes',
      ai: 0, active: [],
      beat: -song.meter - 0.25,      // één maat aftellen
      gi: 0, hits: 0, mistakes: 0, errByMeasure: {},
      perfect: 0, good: 0, missed: 0, offsets: [],
      running: true, paused: false, finished: false,
      waiting: false, waitTime: 0,
      endBeat: song.endBeat
    };
    particles.length = 0;
    popups.length = 0;
    $('#play-title').textContent = song.title;
    $('#play-mode').textContent = HANDS[hands] + ' · ' + MODES[game.mode];
    $('#pause-overlay').classList.add('hidden');
    $('#result-overlay').classList.add('hidden');
    $('#btn-pause').textContent = '⏸';
    $('#sheet').classList.toggle('hidden', game.view !== 'sheet');
    if (game.view === 'sheet') Sheet.load(song, notes);
    $('#sc-good-wrap').classList.toggle('hidden', game.mode !== 'tempo');
    updateHint();
    updateScore();
    show('screen-play');
  }

  const bps = () => (game.song.bpm * store.settings.tempo / 100) / 60;
  const measureOf = b => Math.floor(Math.max(0, b) / game.song.meter);
  function addError(b) {
    const m = measureOf(b);
    game.errByMeasure[m] = (game.errByMeasure[m] || 0) + 1;
  }

  function judge(note) {
    if (game.mode === 'tempo') return judgeTempo(note);
    const g = game.groups[game.gi];
    if (g && game.beat >= g.b - EARLY) {
      const n = g.notes.find(x => x.p === note && !x.hit);
      if (n) {
        n.hit = true;
        game.hits++;
        flash(note, 'good');
        burst(note);
        Sheet.markDirty();
        if (g.notes.every(x => x.hit)) { game.gi++; game.waitTime = 0; updateHint(); }
        updateScore();
        return;
      }
      if (g.notes.some(x => x.p === note)) { flash(note, 'neutral'); return; } // dubbel aangeslagen
    }
    if (game.beat < 0) { flash(note, 'neutral'); return; } // tijdens het aftellen telt niets mee
    game.mistakes++;
    addError(g ? g.b : game.beat);
    flash(note, 'bad');
    updateScore();
  }

  function judgeTempo(note) {
    const win = GOOD_S * bps();
    let best = null;
    game.play.forEach(n => {
      if (n.hit || n.missed || n.p !== note) return;
      const d = game.beat - n.b;
      if (Math.abs(d) <= win && (!best || Math.abs(d) < Math.abs(best.d))) best = { n, d };
    });
    if (best) {
      const ms = best.d / bps() * 1000;
      best.n.hit = true;
      best.n.offset = ms;
      game.offsets.push(ms);
      game.hits++;
      const perfect = Math.abs(ms) <= PERFECT_S * 1000;
      if (perfect) game.perfect++; else game.good++;
      popup(note, perfect ? 'Perfect!' : ms < 0 ? 'Goed · vroeg' : 'Goed · laat', perfect ? '#8ce99a' : '#ffe066');
      flash(note, 'good');
      if (perfect) burst(note);
      Sheet.markDirty();
      updateHint();
      updateScore();
      return;
    }
    if (game.beat < -EARLY) { flash(note, 'neutral'); return; }
    game.mistakes++;
    addError(game.beat);
    flash(note, 'bad');
    updateScore();
  }

  function update(dt) {
    if (!game || !game.running || game.paused || game.finished) return;
    const s = store.settings;
    let nb = game.beat + dt * bps();
    const g = game.groups[game.gi];
    if (game.mode === 'wait') {
      if (g && nb >= g.b) {
        nb = Math.max(game.beat, g.b);
        game.waiting = true;
        game.waitTime += dt;
      } else {
        game.waiting = false;
      }
    }

    // aftellen en metronoom
    for (let k = Math.floor(game.beat) + 1; k <= Math.floor(nb); k++) {
      if (k < 0 || (s.metro && k < game.endBeat)) Snd.click(((k % game.song.meter) + game.song.meter) % game.song.meter === 0);
    }

    // begeleiding
    while (game.ai < game.acc.length && game.acc[game.ai].b <= nb) {
      const e = game.acc[game.ai++];
      if (s.accOn) e.p.forEach(p => game.active.push({ end: e.b + e.d, v: Snd.accNote(p, e.v) }));
    }
    game.active = game.active.filter(a => {
      if (a.end <= nb) { a.v.stop(); return false; }
      return true;
    });

    // tempomodus: noten die voorbij zijn tellen als gemist
    if (game.mode === 'tempo') {
      const win = GOOD_S * bps();
      let changed = false;
      game.play.forEach(n => {
        if (!n.hit && !n.missed && nb - n.b > win) {
          n.missed = true;
          game.missed++;
          addError(n.b);
          popup(n.p, 'Gemist', '#ff8787');
          changed = true;
        }
      });
      if (changed) { Sheet.markDirty(); updateHint(); updateScore(); }
    }

    game.beat = nb;
    $('#progress-fill').style.width = Math.max(0, Math.min(100, (nb / game.endBeat) * 100)) + '%';
    updateCountIn();
    const done = game.mode === 'wait' ? !g && nb >= game.endBeat : nb >= game.endBeat + 0.25;
    if (done) finish();
  }

  function updateCountIn() {
    const el = $('#countin');
    if (game.beat < 0 && !game.paused) {
      const n = game.song.meter - Math.ceil(-game.beat) + 1;
      el.classList.toggle('hidden', n < 1);
      el.firstElementChild.textContent = Math.max(1, n);
      el.lastElementChild.textContent = game.hands === 'L' ? 'Leg je linkerpink op de C'
        : game.hands === 'B' ? 'Rechterduim en linkerpink op de C' : 'Leg je rechterduim op de C';
    } else {
      el.classList.add('hidden');
    }
  }

  function stopAccompaniment() {
    if (game) { game.active.forEach(a => a.v.stop()); game.active = []; }
  }

  function togglePause(force) {
    if (!game || game.finished) return;
    game.paused = typeof force === 'boolean' ? force : !game.paused;
    if (game.paused) stopAccompaniment();
    $('#pause-overlay').classList.toggle('hidden', !game.paused);
    $('#btn-pause').textContent = game.paused ? '▶' : '⏸';
  }

  const handWord = h => (h === 'L' ? 'links' : 'rechts');
  function nextNotes() {
    if (game.mode === 'wait') {
      const g = game.groups[game.gi];
      return g ? g.notes.filter(n => !n.hit) : [];
    }
    const open = game.play.filter(n => !n.hit && !n.missed);
    if (!open.length) return [];
    const b = open[0].b;
    return open.filter(n => Math.abs(n.b - b) < 1e-6);
  }
  function updateHint() {
    const list = game ? nextNotes() : [];
    if (!list.length) { $('#hint').innerHTML = 'Bijna klaar…'; return; }
    $('#hint').innerHTML = 'Speel ' + list.map(n =>
      `<b class="h${n.hand}">${Songs.midiName(n.p)}</b>` +
      (n.f ? ` <span class="finger">${game.hands === 'B' ? handWord(n.hand) + ' ' : ''}vinger ${n.f}</span>` : '')
    ).join(' + ');
  }
  function updateScore() {
    $('#sc-hits').textContent = game.mode === 'tempo' ? game.perfect : game.hits;
    $('#sc-good').textContent = game.good;
    $('#sc-miss').textContent = game.mistakes + game.missed;
  }

  function finish() {
    game.finished = true;
    game.running = false;
    const thisGame = game;
    setTimeout(() => { if (game === thisGame) stopAccompaniment(); }, 900);

    let stars, score, stats, note;
    if (game.mode === 'wait') {
      const total = game.hits + game.mistakes;
      score = total ? game.hits / total : 1;
      stars = score >= 0.95 ? 3 : score >= 0.8 ? 2 : 1;
      stats = [[game.hits, 'goede noten'], [game.mistakes, 'foutjes'], [Math.round(score * 100) + '%', 'nauwkeurig']];
    } else {
      const n = game.play.length || 1;
      score = Math.max(0, Math.min(1, (game.perfect + 0.7 * game.good) / n - 0.02 * game.mistakes));
      stars = score >= 0.9 ? 3 : score >= 0.7 ? 2 : score >= 0.4 ? 1 : 0;
      stats = [[game.perfect, 'perfect'], [game.good, 'goed'], [game.missed, 'gemist'], [game.mistakes, 'foute toetsen']];
      if (game.offsets.length) {
        const avg = game.offsets.reduce((a, b) => a + b, 0) / game.offsets.length;
        note = Math.abs(avg) < 30 ? 'Je timing is precies goed!'
          : `Je speelde gemiddeld ${Math.round(Math.abs(avg))} ms te ${avg < 0 ? 'vroeg' : 'laat'}.`;
      }
    }

    const p = profile();
    let isRecord = false;
    const key = game.song.id + '|' + game.hands + '|' + game.mode;
    if (p) {
      p.best = p.best || {};
      p.stats = p.stats || {};
      const prev = p.best[key];
      if (!prev || stars > prev.stars || (stars === prev.stars && score > prev.acc)) {
        p.best[key] = { stars, acc: score };
        isRecord = !!prev;
      }
      const st = p.stats[game.song.id] = p.stats[game.song.id] || { plays: 0, errByMeasure: {} };
      st.plays++;
      Object.entries(game.errByMeasure).forEach(([m, c]) => { st.errByMeasure[m] = (st.errByMeasure[m] || 0) + c; });
      bumpStreak(p);
      save();
    }

    const titles = ['Nog even oefenen!', 'Goed geprobeerd!', 'Netjes gespeeld!', 'Super gedaan!'];
    $('#res-title').textContent = (isRecord ? 'Nieuw record! ' : '') + titles[stars];
    $('#res-stars').innerHTML = [0, 1, 2].map(i => `<i class="${i < stars ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.25}s">★</i>`).join('');
    $('#res-stats').innerHTML = stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    const worst = Object.entries(game.errByMeasure).sort((a, b) => b[1] - a[1])[0];
    const worstText = worst
      ? `Lastigste stukje: maat ${+worst[0] + 1} (${worst[1]} ${worst[1] === 1 ? 'foutje' : 'foutjes'}).`
      : 'Geen enkel foutje – knap!';
    $('#res-note').textContent = (note ? note + ' ' : '') + worstText;
    const idx = Songs.list.indexOf(game.song);
    $('#res-next').style.display = idx < Songs.list.length - 1 ? '' : 'none';
    setTimeout(() => { if (game === thisGame) $('#result-overlay').classList.remove('hidden'); }, 600);
  }

  /* ---------------- Bediening ---------------- */
  function leavePlay() {
    if (game) { game.running = false; stopAccompaniment(); }
    game = null;
    openSongs();
  }
  $('#btn-back').onclick = leavePlay;
  $('#btn-pause').onclick = () => togglePause();
  $('#btn-resume').onclick = () => togglePause(false);
  $('#btn-restart').onclick = () => game && startSong(game.song);
  $('#res-again').onclick = () => startSong(game.song);
  $('#res-songs').onclick = leavePlay;
  $('#res-next').onclick = () => {
    const i = Songs.list.indexOf(game.song);
    if (i < Songs.list.length - 1) startSong(Songs.list[i + 1]);
  };

  function bindSettings() {
    const s = store.settings;
    const tempo = $('#tempo'), accOn = $('#acc-on'), accVol = $('#acc-vol'), metro = $('#metro-on');
    tempo.value = s.tempo; accOn.checked = s.accOn; accVol.value = s.accVol; metro.checked = s.metro;
    $('#tempo-val').textContent = s.tempo + '%';
    tempo.oninput = () => { s.tempo = +tempo.value; $('#tempo-val').textContent = s.tempo + '%'; save(); };
    accOn.onchange = () => { s.accOn = accOn.checked; if (!s.accOn) stopAccompaniment(); save(); };
    accVol.oninput = () => { s.accVol = +accVol.value; Snd.init(); Snd.setVolume('acc', s.accVol / 100); save(); };
    metro.onchange = () => { s.metro = metro.checked; save(); };
  }
  bindSettings();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && game.running && !game.finished) togglePause(true);
  });

  /* ---------------- Weergave (canvas) ---------------- */
  const cv = $('#stage');
  const cx = cv.getContext('2d');
  let W = 0, H = 0;
  const kb = { low: 48, high: 84, keys: {}, whiteW: 0, top: 0, h: 0 };
  const isBlack = m => [1, 3, 6, 8, 10].includes(m % 12);
  const SHEET_GAP = 46;   // strook tussen bladmuziek en toetsenbord voor de feedback

  Sheet.attach($('#sheet'));

  function layout() {
    const r = cv.parentElement.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = window.devicePixelRatio || 1;
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildKeys();
    const sh = Math.max(0, kb.top - SHEET_GAP);
    $('#sheet').style.height = sh + 'px';
    Sheet.resize(W, sh);
  }
  new ResizeObserver(layout).observe(cv.parentElement);

  function buildKeys() {
    let whites = 0;
    for (let m = kb.low; m <= kb.high; m++) if (!isBlack(m)) whites++;
    kb.whiteW = W / whites;
    kb.h = Math.min(200, Math.max(110, H * 0.27));
    kb.top = H - kb.h;
    kb.keys = {};
    let wi = 0;
    for (let m = kb.low; m <= kb.high; m++) {
      if (!isBlack(m)) { kb.keys[m] = { x: wi * kb.whiteW, w: kb.whiteW, black: false }; wi++; }
      else { const bw = kb.whiteW * 0.6; kb.keys[m] = { x: wi * kb.whiteW - bw / 2, w: bw, black: true }; }
    }
  }

  function keyAt(x, y) {
    if (y < kb.top) return null;
    if (y < kb.top + kb.h * 0.62) {
      for (let m = kb.low; m <= kb.high; m++) {
        const k = kb.keys[m];
        if (k && k.black && x >= k.x && x <= k.x + k.w) return m;
      }
    }
    for (let m = kb.low; m <= kb.high; m++) {
      const k = kb.keys[m];
      if (k && !k.black && x >= k.x && x < k.x + k.w) return m;
    }
    return null;
  }

  let pointerNote = null;
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect();
    const m = keyAt(e.clientX - r.left, e.clientY - r.top);
    if (m == null) return;
    cv.setPointerCapture(e.pointerId);
    pointerNote = m;
    noteOn(m, 100, 'mouse');
  });
  const release = () => { if (pointerNote != null) { noteOff(pointerNote); pointerNote = null; } };
  cv.addEventListener('pointerup', release);
  cv.addEventListener('pointercancel', release);

  // vonkjes en tekstjes
  const particles = [];
  const popups = [];
  function burst(note) {
    const k = kb.keys[note];
    if (!k) return;
    for (let i = 0; i < 14; i++) {
      particles.push({
        x: k.x + k.w / 2, y: kb.top - 4,
        vx: (Math.random() - 0.5) * 220, vy: -60 - Math.random() * 220,
        life: 0.6 + Math.random() * 0.3, t: 0
      });
    }
  }
  function popup(note, text, color) {
    const k = kb.keys[note];
    popups.push({ x: k ? k.x + k.w / 2 : W / 2, text, color, t: 0 });
  }

  function roundRect(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    cx.beginPath();
    cx.moveTo(x + r, y);
    cx.arcTo(x + w, y, x + w, y + h, r);
    cx.arcTo(x + w, y + h, x, y + h, r);
    cx.arcTo(x, y + h, x, y, r);
    cx.arcTo(x, y, x + w, y, r);
    cx.closePath();
  }

  const COL = {
    R: { base: '#5c7cfa', black: '#4c5fd6', target: '#9775fa', glow: '#b197fc', key: '208,191,255', bkey: '151,117,250', dot: '#7048e8' },
    L: { base: '#f08c00', black: '#d9480f', target: '#ffa94d', glow: '#ffc078', key: '255,216,168', bkey: '247,103,7', dot: '#e8590c' }
  };

  function draw(now, dt) {
    if (!game || !W) return;
    const hitY = kb.top;
    const ppb = hitY / VISIBLE_BEATS;
    const beat = game.beat;
    const meter = game.song.meter;
    const next = nextNotes();
    const targets = new Map(next.map(n => [n.p, n]));
    const pulse = game.waiting ? 0.5 + 0.5 * Math.sin(now / 180) : 0.6;

    // achtergrond
    const bg = cx.createLinearGradient(0, 0, 0, hitY);
    bg.addColorStop(0, '#0d1029');
    bg.addColorStop(1, '#1a1f4a');
    cx.fillStyle = bg;
    cx.fillRect(0, 0, W, hitY);

    if (game.view === 'notes') drawLane(now, hitY, ppb, beat, meter, targets);
    else Sheet.update(beat);

    // raaklijn
    cx.fillStyle = game.waiting ? '#b197fc' : 'rgba(255,255,255,0.5)';
    cx.fillRect(0, hitY - 2, W, 3);

    // vonkjes
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt;
      if (p.t >= p.life) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt;
      cx.globalAlpha = 1 - p.t / p.life;
      cx.fillStyle = i % 3 ? '#8ce99a' : '#ffe066';
      cx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    // tekstjes (Perfect!, Gemist …)
    cx.font = '900 16px Nunito, system-ui, sans-serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      p.t += dt;
      if (p.t >= 0.9) { popups.splice(i, 1); continue; }
      cx.globalAlpha = 1 - p.t / 0.9;
      cx.fillStyle = p.color;
      cx.fillText(p.text, Math.min(W - 50, Math.max(50, p.x)), hitY - 20 - p.t * 30);
    }
    cx.globalAlpha = 1;

    drawKeyboard(now, targets, pulse);
  }

  function drawLane(now, hitY, ppb, beat, meter, targets) {
    // banen voor zwarte toetsen
    cx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let m = kb.low; m <= kb.high; m++) {
      const k = kb.keys[m];
      if (k.black) cx.fillRect(k.x, 0, k.w, hitY);
    }
    // doellicht in de baan van de volgende noot
    targets.forEach(n => {
      const k = kb.keys[n.p];
      if (!k) return;
      const lg = cx.createLinearGradient(0, hitY - 160, 0, hitY);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(1, n.hand === 'L' ? 'rgba(255,169,77,0.22)' : 'rgba(151,117,250,0.22)');
      cx.fillStyle = lg;
      cx.fillRect(k.x, hitY - 160, k.w, 160);
    });

    // maatstrepen
    cx.font = '700 12px Nunito, system-ui, sans-serif';
    cx.textAlign = 'left';
    cx.textBaseline = 'alphabetic';
    for (let mi = Math.max(0, Math.floor(beat / meter)); mi * meter <= game.endBeat; mi++) {
      const y = hitY - (mi * meter - beat) * ppb;
      if (y < 0) break;
      if (y > hitY) continue;
      cx.fillStyle = 'rgba(255,255,255,0.10)';
      cx.fillRect(0, y, W, 1);
      cx.fillStyle = 'rgba(255,255,255,0.35)';
      cx.fillText('maat ' + (mi + 1), 8, y - 5);
    }

    // noten
    cx.save();
    cx.beginPath();
    cx.rect(0, 0, W, hitY);
    cx.clip();
    game.notes.forEach(n => {
      const k = kb.keys[n.p];
      if (!k) return;
      const yb = hitY - (n.b - beat) * ppb;
      const yt = yb - n.d * ppb;
      if (yb < 0 || yt > hitY) return;
      const c = COL[n.hand] || COL.R;
      const pad = k.black ? 1 : 3;
      const x = k.x + pad, w = k.w - pad * 2, y = yt + 2, h = n.d * ppb - 4;
      const isTarget = targets.get(n.p) === n;
      let fill = k.black ? c.black : c.base;
      if (!n.practice) fill = 'rgba(150,160,205,0.28)';
      else if (n.hit) fill = '#40c057';
      else if (n.missed) fill = 'rgba(224,49,49,0.7)';
      else if (isTarget) fill = c.target;
      cx.save();
      if (isTarget) {
        const pulse = game.waiting ? 0.5 + 0.5 * Math.sin(now / 180) : 1;
        cx.shadowColor = c.glow;
        cx.shadowBlur = 14 + 12 * pulse;
      }
      roundRect(x, y, w, h, 8);
      cx.fillStyle = fill;
      cx.fill();
      cx.restore();
      if (isTarget) {
        cx.lineWidth = 2;
        cx.strokeStyle = '#fff';
        roundRect(x, y, w, h, 8);
        cx.stroke();
      }
      // vinger en nootnaam
      if (n.practice && h > 24 && w > 16) {
        const r = Math.min(11, w / 2 - 2);
        const cyy = y + h - r - 5;
        if (n.f) {
          cx.fillStyle = 'rgba(255,255,255,0.92)';
          cx.beginPath();
          cx.arc(x + w / 2, cyy, r, 0, Math.PI * 2);
          cx.fill();
          cx.fillStyle = fill;
          cx.font = `900 ${Math.round(r * 1.3)}px Nunito, system-ui, sans-serif`;
          cx.textAlign = 'center';
          cx.textBaseline = 'middle';
          cx.fillText(n.f, x + w / 2, cyy + 1);
        }
        if (h > 52) {
          cx.fillStyle = 'rgba(255,255,255,0.9)';
          cx.font = '800 13px Nunito, system-ui, sans-serif';
          cx.textAlign = 'center';
          cx.textBaseline = 'alphabetic';
          cx.fillText(Songs.midiName(n.p), x + w / 2, cyy - r - 6);
        }
      }
    });
    cx.restore();
  }

  function drawKeyboard(now, targets, pulse) {
    const top = kb.top, h = kb.h;
    cx.fillStyle = '#0b0d20';
    cx.fillRect(0, top, W, h);
    const keyColor = (m, black) => {
      const fx = keyFx.get(m);
      if (fx && fx.until > now) return fx.type === 'good' ? '#51cf66' : fx.type === 'bad' ? '#ff6b6b' : (black ? '#5c6bc0' : '#c5cdfd');
      if (down.has(m)) return black ? '#5c6bc0' : '#c5cdfd';
      const t = targets.get(m);
      if (t) {
        const c = COL[t.hand] || COL.R;
        return black ? `rgba(${c.bkey},${0.7 + 0.3 * pulse})` : `rgba(${c.key},${0.65 + 0.35 * pulse})`;
      }
      return black ? '#1b1e2e' : '#fbfbff';
    };
    // witte toetsen
    for (let m = kb.low; m <= kb.high; m++) {
      const k = kb.keys[m];
      if (k.black) continue;
      roundRect(k.x + 1, top + 2, k.w - 2, h - 4, 6);
      cx.fillStyle = keyColor(m, false);
      cx.fill();
      if (m % 12 === 0) {
        cx.fillStyle = m === 60 ? '#7048e8' : '#8a91b8';
        cx.font = `${m === 60 ? 900 : 700} 12px Nunito, system-ui, sans-serif`;
        cx.textAlign = 'center';
        cx.textBaseline = 'alphabetic';
        cx.fillText(Songs.midiName(m, true), k.x + k.w / 2, top + h - 10);
      }
    }
    // zwarte toetsen
    for (let m = kb.low; m <= kb.high; m++) {
      const k = kb.keys[m];
      if (!k.black) continue;
      roundRect(k.x, top, k.w, h * 0.6, 4);
      cx.fillStyle = keyColor(m, true);
      cx.fill();
    }
    // vingernummer op de doeltoets
    targets.forEach(n => {
      if (!n.f) return;
      const k = kb.keys[n.p];
      if (!k) return;
      const cxp = k.x + k.w / 2;
      const cyp = k.black ? top + h * 0.6 - 18 : top + h - 40;
      const r = Math.min(14, k.w / 2 - 3);
      cx.fillStyle = (COL[n.hand] || COL.R).dot;
      cx.beginPath();
      cx.arc(cxp, cyp, r, 0, Math.PI * 2);
      cx.fill();
      cx.fillStyle = '#fff';
      cx.font = `900 ${Math.round(r * 1.25)}px Nunito, system-ui, sans-serif`;
      cx.textAlign = 'center';
      cx.textBaseline = 'middle';
      cx.fillText(n.f, cxp, cyp + 1);
    });
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if ($('#screen-play').classList.contains('active')) {
      update(dt);
      draw(now, dt);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  /* ---------------- Start ---------------- */
  renderProfiles();
  show('screen-profiles');

  // Alleen voor testen in de console.
  window.__pianopret = { get game() { return game; }, noteOn, noteOff, step: dt => update(dt), draw: () => draw(performance.now(), 0) };
})();
