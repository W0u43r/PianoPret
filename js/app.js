/* Pianopret – app: profielen, liedjeskeuze, speelmotor (wacht- en tempomodus) en weergave. */
(function () {
  'use strict';

  const Songs = window.PianoSongs;
  // ?demo=… : voorbeeldscherm voor ontwerpen.html, met verzonnen spelers. Er wordt niets gelezen of bewaard en er klinkt niets.
  const DEMO = new URLSearchParams(location.search).get('demo');
  const Snd = DEMO ? silentAudio() : window.PianoAudio;
  const Midi = window.PianoMidi;
  const Sheet = window.PianoSheet;
  const Lessons = window.PianoLessons;
  const Importer = window.PianoImport;
  const Inst = window.PianoInstruments;

  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- Opslag (localStorage) ---------------- */
  const STORE_KEY = 'pianopret.v1';
  let store = loadStore();

  function loadStore() {
    let s = null;
    if (DEMO) s = demoStore();
    else try { s = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { /* leeg */ }
    s = s || {};
    s.profiles = s.profiles || [];
    s.imported = (s.imported || []).map(window.PianoSync.unpackSong);
    s.settings = Object.assign({ countdown: '3', tempo: 100, tempoMode: 'fixed', split: 'whole', partSize: '4', accOn: true, accVol: 60, hands: 'R', mode: 'wait', view: 'notes', precision: 'normal' }, s.settings);
    // fase 1 bewaarde scores per liedje; nu per liedje + handen + modus
    s.profiles.forEach(p => {
      Object.keys(p.best || {}).forEach(k => {
        if (!k.includes('|')) { p.best[k + '|R|wait'] = p.best[k]; delete p.best[k]; }
      });
    });
    return s;
  }
  function save() {
    if (DEMO) return;
    localStorage.setItem(STORE_KEY, window.PianoSync.packStore(store));
    if (window.scheduleSync) window.scheduleSync();
  }

  function silentAudio() {
    const voice = { stop() {} };
    return { init() {}, click() {}, pianoReady: () => false, setVolume() {}, accNote: () => voice, userNote: () => voice, loadInstrument: () => Promise.resolve(true) };
  }
  // Verzonnen spelers voor de voorbeeldschermen.
  function demoStore() {
    const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return dayStr(d); };
    const best = {};
    const U = Lessons.units;
    U[0].steps.forEach((st, i) => { best[Lessons.stepKey(st)] = { stars: i === 1 ? 2 : 3, acc: 0.95 }; });
    U[1].steps.slice(0, 3).forEach((st, i) => { best[Lessons.stepKey(st)] = { stars: i === 2 ? 2 : 3, acc: 0.9 }; });
    const sam = {
      id: 'demo-sam', name: 'Sam', emoji: '🦊', color: '#ffa94d', best, stats: {}, tempoBuild: {},
      streak: { last: ago(0), count: 4 }, days: [ago(6), ago(3), ago(2), ago(1), ago(0)],
      review: [
        { id: 'mary|R|2', song: 'mary', hands: 'R', m: 2, box: 0, due: ago(0) },
        { id: 'opwarmer|R|1', song: 'opwarmer', hands: 'R', m: 1, box: 1, due: ago(1) }
      ]
    };
    const noor = { id: 'demo-noor', name: 'Noor', emoji: '🦄', color: '#f783ac', stats: {},
      best: { 'drill:d-cde|R|wait': { stars: 3, acc: 1 }, 'opwarmer|R|wait': { stars: 2, acc: 0.86 } } };
    const papa = { id: 'demo-papa', name: 'Papa', emoji: '🎸', color: '#4dabf7', stats: {},
      best: { 'ode|B|wait': { stars: 3, acc: 0.97 }, 'ode|R|tempo': { stars: 2, acc: 0.8 }, 'kortjakje|B|wait': { stars: 3, acc: 0.96 }, 'jingle|R|wait': { stars: 1, acc: 0.7 } } };
    const ode = Songs.list.find(x => x.id === 'ode');
    const own = { id: 'demo-own', title: 'Mijn eigen liedje', subtitle: 'Ingelezen uit MuseScore', level: 0, bpm: ode.bpm, meter: ode.meter,
      notes: ode.notes, endBeat: ode.endBeat, chords: null, imported: true };
    return { profiles: [sam, noor, papa], current: 'demo-sam', imported: [own], settings: {} };
  }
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
    p.days = (p.days || []).filter(d => d !== today).concat(today).slice(-60);
    if (p.streak && p.streak.last === today) return;
    const count = p.streak && p.streak.last === yesterdayStr() ? p.streak.count + 1 : 1;
    p.streak = { last: today, count };
  }
  function totalStars(p) {
    // per liedje telt de beste score
    const per = {};
    Object.entries(p.best || {}).forEach(([k, b]) => {
      const id = k.split('|')[0];
      if (id.includes('#')) return;   // sterren van stukjes tellen niet als apart liedje
      per[id] = Math.max(per[id] || 0, b.stars || 0);
    });
    return Object.values(per).reduce((a, b) => a + b, 0);
  }
  /* ---------------- Punten en prestaties ---------------- */
  const Rewards = window.PianoRewards;
  // Bestaande spelers beginnen niet bij nul: hun sterren en keren spelen tellen mee.
  function ensureRewards(p) {
    if (p.xp == null) {
      const plays = Object.values(p.stats || {}).reduce((a, s) => a + (s.plays || 0), 0);
      p.plays = p.plays || plays;
      p.xp = totalStars(p) * 10 + plays * 5;
    }
    p.plays = p.plays || 0;
    p.ach = p.ach || {};
  }
  function lessonsDone(p) {
    return Lessons.units.filter(u => u.steps.every(st => stepStars(p, st) >= STARS_TO_PASS)).length;
  }
  function rewardState(p, g) {
    return {
      p, g, plays: p.plays, stars: totalStars(p), streak: streakOf(p),
      songs: Object.keys(p.stats || {}).length,
      lessons: lessonsDone(p), lessonsTotal: Lessons.units.length,
      level: Rewards.levelOf(p.xp).level
    };
  }
  // Nieuwe prestaties zoeken en vastleggen; geeft de nieuwe terug.
  function checkAchievements(p, g) {
    const s = rewardState(p, g), today = dayStr(new Date()), fresh = [];
    Rewards.ACH.forEach(a => {
      if (p.ach[a.id]) return;
      let ok = false;
      try { ok = !!a.test(s); } catch (e) { ok = false; }
      if (ok) { p.ach[a.id] = today; fresh.push(a); }
    });
    return fresh;
  }
  // Gestopt of opnieuw begonnen voor het einde: je goede noten leveren toch punten op.
  function bankPractice() {
    const p = profile();
    if (!p || !game || game.finished || game.banked || game.listen) return;
    game.banked = true;
    const g = { mode: game.mode, hits: game.hits, perfect: game.perfect, good: game.good };
    const n = Rewards.goodNotes(g);
    if (!n) return;
    ensureRewards(p);
    let pts = Rewards.notePoints(g);
    if ((store.settings.precision || 'normal') === 'strict') pts = Math.round(pts * 1.5);
    p.notesPlayed = (p.notesPlayed || 0) + n;
    p.xp += pts;
    const fresh = checkAchievements(p, null);
    save();
    toast(`+${pts} punten voor ${n} goede ${n === 1 ? 'noot' : 'noten'}` + (fresh.length ? ` · nieuwe prestatie: ${fresh.map(a => a.icon + ' ' + a.name).join(', ')}` : ''));
  }
  function toast(text) {
    let el = $('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), 4500);
  }
  // fromXp: de balk begint daar en schuift dan door naar de nieuwe stand
  function levelBar(p, fromXp) {
    const L = Rewards.levelOf(p.xp);
    const pctOf = x => Math.max(0, Math.round(100 * (x - L.from) / (L.to - L.from)));
    const pct = pctOf(p.xp), start = fromXp != null ? pctOf(fromXp) : 0;
    return `<div class="lvl"><span class="lvl-badge tier${L.tier}">${L.level}</span><div class="lvl-text"><b>Niveau ${L.level} · ${L.icon} ${L.title}</b>` +
      `<div class="lvl-bar"><i style="width:${start}%" data-to="${pct}"></i></div><small>${p.xp} punten · nog ${L.to - p.xp} tot niveau ${L.level + 1}</small></div></div>`;
  }
  // punten optellen en de niveaubalk laten vollopen
  function animateReward() {
    const box = $('#res-reward');
    setTimeout(() => {
      box.querySelectorAll('.lvl-bar i[data-to]').forEach(i => { i.style.width = i.dataset.to + '%'; });
      box.querySelectorAll('[data-count]').forEach(el => {
        const to = +el.dataset.count, t0 = performance.now(), dur = Math.min(1600, 400 + to * 8);
        const tick = now => {
          const k = Math.min(1, (now - t0) / dur);
          el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, 1300);
  }
  function pointsHelp(p) {
    const cur = Rewards.levelOf(p.xp).level;
    const R = Rewards.RANKS, rows = [];
    R.forEach(([l, t, ic], i) => {
      const nextL = R[i + 1] ? R[i + 1][0] : null;
      const here = cur >= l && (!nextL || cur < nextL);
      const range = nextL && nextL - 1 > l ? `${l}–${nextL - 1}` : nextL ? `${l}` : `${l}+`;
      rows.push(`<tr class="${here ? 'cur' : cur >= l ? 'done' : ''}"><td>Niveau ${range}</td><td>${Rewards.xpFor(l).toLocaleString('nl-NL')}</td><td>${ic} ${t}</td></tr>`);
    });
    return `<details><summary>Hoe verdien je punten?</summary><table class="rules">` +
      Rewards.RULES.map(([w, v]) => `<tr><td>${esc(w)}</td><td><b>${v}</b></td></tr>`).join('') +
      `</table><p class="muted small">Stop je halverwege, dan krijg je de punten voor je goede noten toch.</p></details>` +
      `<details><summary>Hoeveel punten per niveau?</summary><table class="rules levels"><tr><th>Niveau</th><th>Punten nodig</th><th>Titel</th></tr>${rows.join('')}</table><p class="muted small">Elke 10 niveaus krijgt je badge een nieuwe kleur.</p></details>`;
  }
  function openAchievements() {
    const p = profile();
    if (!p) return;
    ensureRewards(p);
    const got = Rewards.ACH.filter(a => p.ach[a.id]).length;
    $('#ach-level').innerHTML = levelBar(p, p.xp);
    $('#ach-count').textContent = `Prestaties: ${got} van ${Rewards.ACH.length}` +
      ` · in totaal ${(p.notesPlayed || 0).toLocaleString('nl-NL')} goede noten gespeeld`;
    $('#ach-rules').innerHTML = pointsHelp(p);
    $('#ach-grid').innerHTML = Rewards.ACH.map(a => {
      const on = p.ach[a.id];
      return `<div class="ach-item${on ? ' on' : ''}" title="${esc(a.how)}"><span class="ach-ico">${on ? a.icon : '🔒'}</span>` +
        `<b>${esc(a.name)}</b><small>${esc(a.how)}</small></div>`;
    }).join('');
    $('#ach').classList.remove('hidden');
  }
  $('#ach-close').onclick = () => $('#ach').classList.add('hidden');
  $('#ach').addEventListener('click', e => { if (e.target.id === 'ach') $('#ach').classList.add('hidden'); });

  function bestFor(p, songId) {
    let best = 0;
    Object.entries(p.best || {}).forEach(([k, b]) => { if (k.split('|')[0] === songId) best = Math.max(best, b.stars || 0); });
    return best;
  }

  const HANDS = { R: 'Rechterhand', L: 'Linkerhand', B: 'Beide handen' };
  const MODES = { wait: 'Wachten', tempo: 'Op tempo' };

  // Ingebouwde liedjes + eigen (geïmporteerde) liedjes.
  const prepared = new Map();
  function prepareImported(raw) {
    if (!prepared.has(raw.id)) {
      raw = window.PianoImport.trimLead(raw);   // ook al eerder ingelezen liedjes: lege beginmaten eruit
      prepared.set(raw.id, Object.assign({}, raw, {
        melody: raw.notes.filter(n => n.hand === 'R'),
        hasLeft: raw.notes.some(n => n.hand === 'L')
      }));
    }
    return prepared.get(raw.id);
  }
  const allSongs = () => Songs.list.concat(store.imported.map(prepareImported));
  const findSong = id => allSongs().find(x => x.id === id);

  /* ---------------- Schermen ---------------- */
  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    // Tijdens het oefenen geen bovenbalk (meer ruimte voor de bladmuziek), behalve als het keyboard weg is.
    document.documentElement.classList.toggle('focus-play', id === 'screen-play' || id === 'screen-view');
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
        `<span class="pname">${esc(p.name)}</span><span class="pstars">⭐ ${totalStars(p)} · niveau ${p.xp != null ? Rewards.levelOf(p.xp).level : 1}</span></button>` +
        `<button class="profile-del" title="Profiel verwijderen">×</button>`;
      card.querySelector('.profile-open').onclick = () => { Snd.init(); scrollPathOnce = true; store.current = p.id; save(); openSongs(); };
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

  /* ---------------- Thuis: leerpad en vrij spelen ---------------- */
  let homeTab = 'path';
  const DAY_LETTERS = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
  const REVIEW_TEMPO = [60, 70, 80, 90, 100, 100];   // oefentempo per "doosje"
  const REVIEW_DAYS = [1, 2, 4, 7, 14, 30];          // na hoeveel dagen een stukje terugkomt

  function addDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return dayStr(d); }
  function stepStars(p, step) {
    const key = Lessons.stepKey(step);
    const b = p && p.best && p.best[key];
    let stars = b ? b.stars : 0;
    // een wachtstap telt ook als je hem op tempo hebt gespeeld (dat is moeilijker)
    if (key.endsWith('|wait')) {
      const t = p && p.best && p.best[key.slice(0, -5) + '|tempo'];
      if (t) stars = Math.max(stars, t.stars);
    }
    return stars;
  }
  // Een stap gaat open als je de stap ervoor met 3 sterren hebt gehaald.
  // Wat je al eens gespeeld hebt (minstens één ster) blijft altijd open.
  const STARS_TO_PASS = 3;
  // Startlessen (optional) mag je overslaan: de lessen erna wachten daar niet op.
  function stepUnlocked(p, ui, si) {
    const flat = [];
    if (Lessons.units[ui].optional && si === 0) return true;   // elke startles kun je los beginnen
    const skip = !Lessons.units[ui].optional;
    Lessons.units.forEach((u, a) => { if (!(skip && u.optional)) u.steps.forEach((st, b) => flat.push({ st, a, b })); });
    const idx = flat.findIndex(x => x.a === ui && x.b === si);
    if (idx <= 0) return true;
    if (stepStars(p, flat[idx].st) >= 1) return true;
    return stepStars(p, flat[idx - 1].st) >= STARS_TO_PASS;
  }
  // lijn-icoontjes voor het leerpad (kleuren mee met het ontwerp)
  const svgIcon = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const STEP_ICON = {
    keys: svgIcon('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 12v8M15 12v8"/><rect x="7" y="4" width="4" height="8" rx="1" fill="currentColor"/><rect x="13" y="4" width="4" height="8" rx="1" fill="currentColor"/>'),
    note: svgIcon('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
    ex: svgIcon('<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>'),
    clock: svgIcon('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2.5M9.5 2.5h5M12 2.5V6"/>'),
    lock: svgIcon('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>')
  };
  function stepLabel(step) {
    if (step.type === 'drill') return { icon: 'keys', name: 'Noten leren', sub: step.title };
    const song = Songs.list.find(x => x.id === step.song);
    if (song.exercise) {
      const short = song.title.replace(/^Oefening:\s*/, '');
      return { icon: step.mode === 'tempo' ? 'clock' : 'ex', name: short.charAt(0).toUpperCase() + short.slice(1),
        sub: 'Oefening · ' + HANDS[step.hands] + ' · ' + MODES[step.mode] };
    }
    return { icon: step.mode === 'tempo' ? 'clock' : 'note', name: song.title, sub: HANDS[step.hands] + ' · ' + MODES[step.mode] };
  }
  function dueReviews(p) {
    const t = dayStr(new Date());
    return (p.review || []).filter(r => r.due <= t);
  }

  function openSongs() { openHome(); }
  function openHome(tab) {
    const p = profile();
    if (!p) { renderProfiles(); show('screen-profiles'); return; }
    if (tab) homeTab = tab;
    $('#who').innerHTML = `<span class="avatar md" style="--c:${p.color}">${p.emoji}</span>` +
      `<span class="who-text"><b>Hoi ${esc(p.name)}!</b><small>Andere speler kiezen</small></span>`;
    const st = streakOf(p);
    const days = new Set(p.days || []);
    let week = '';
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      week += `<span class="day${days.has(dayStr(d)) ? ' on' : ''}${i === 0 ? ' today' : ''}">${DAY_LETTERS[d.getDay()]}</span>`;
    }
    ensureRewards(p);
    const lv = Rewards.levelOf(p.xp);
    const nAch = Rewards.ACH.filter(a => p.ach[a.id]).length;
    $('#streak').innerHTML =
      `<span class="stat" title="Zoveel dagen op rij gespeeld">🔥 <b>${st}</b> <span>${st === 1 ? 'dag' : 'dagen'}</span></span>` +
      `<span class="week">${week}</span>` +
      `<span class="stat" title="Al je sterren">⭐ <b>${totalStars(p)}</b> <span>sterren</span></span>`;
    const pct = Math.round(100 * (p.xp - lv.from) / (lv.to - lv.from));
    const recent = Rewards.ACH.filter(a => p.ach[a.id]).sort((a, b) => (p.ach[b.id] > p.ach[a.id] ? 1 : -1)).slice(0, 5);
    $('#points-card').innerHTML =
      `<span class="pc-badge tier${lv.tier}"><small>niveau</small>${lv.level}</span>` +
      `<span class="pc-main"><span class="pc-top"><b class="pc-pts">${p.xp.toLocaleString('nl-NL')}</b> <span>punten</span>` +
      `<span class="pc-title">${lv.icon} ${lv.title}</span></span>` +
      `<span class="lvl-bar"><i style="width:${pct}%"></i></span>` +
      `<small>Nog <b>${lv.to - p.xp}</b> punten tot niveau ${lv.level + 1}</small></span>` +
      `<span class="pc-ach"><b>🏆 ${nAch}/${Rewards.ACH.length}</b><span class="pc-icons">${recent.map(a => a.icon).join('') || '🔒'}</span><small>prestaties bekijken ›</small></span>`;
    $('#points-card').onclick = openAchievements;
    document.querySelectorAll('.home-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === homeTab));
    $('#view-pick').classList.toggle('hidden', homeTab !== 'path');
    $('#tab-path').classList.toggle('hidden', homeTab !== 'path');
    $('#tab-free').classList.toggle('hidden', homeTab !== 'free');
    $('#tab-games').classList.toggle('hidden', homeTab !== 'games');
    document.querySelectorAll('#home-prec button').forEach(b => b.classList.toggle('on', (store.settings.precision || 'normal') === b.dataset.v));
    document.querySelectorAll('#home-view button').forEach(b => {
      b.classList.toggle('on', store.settings.view === b.dataset.v);
      b.disabled = b.dataset.v === 'sheet' && !Sheet.available();
    });
    show('screen-songs');
    if (homeTab === 'path') renderPath(p); else if (homeTab === 'games') renderGames(p); else renderFree(p);
  }

  /* ---------------- Spelletjes ---------------- */
  const Games = window.PianoGames;
  function renderGames(p) {
    const list = $('#games-list');
    list.innerHTML = '';
    const games = p.games || {};
    Games.LIST.forEach(g => {
      let best = 0;
      Object.keys(games).forEach(k => { if (k.split('|')[0] === g.id) best = Math.max(best, games[k]); });
      const card = document.createElement('button');
      card.className = 'song-card game-card lvl1';
      card.innerHTML = `<span class="song-cover">${g.icon}</span><span class="song-info"><span class="lvl-chip">Spelletje</span>` +
        `<span class="song-title">${esc(g.name)}</span><span class="song-sub">${esc(g.blurb)}</span>` +
        `<span class="song-sub">${best ? '🏆 Record: <b>' + best + '</b> ' + g.unit : 'Nog niet gespeeld'}</span></span>`;
      card.onclick = () => { Snd.init(); show('screen-game'); Games.open(g.id); };
      list.appendChild(card);
    });
  }
  // Punten en record voor een gespeeld spelletje; geeft de tekst voor het eindscherm terug.
  function finishGame(r) {
    const p = profile();
    const T = {
      simon: [r.score ? 'Je onthield er' : 'Volgende keer beter!', (r.score === 1 ? 'noot' : 'noten') + ' op een rij'],
      ear: [r.score >= 8 ? 'Wat een goede oren!' : 'Klaar!', 'van de 10 in één keer gevonden' + (r.good > r.score ? ` · ${r.good} gevonden in totaal` : '')],
      hl: [r.score >= 10 ? 'Super gehoord!' : 'Je levens zijn op', r.score === 1 ? 'keer goed' : 'keer goed'],
      read: [r.score >= 18 ? 'Wat lees jij goed!' : r.score >= 12 ? 'Goed gelezen!' : 'Klaar – blijf oefenen!', 'van de 20 noten in één keer goed']
    }[r.game] || ['Klaar!', ''];
    let html = `<div class="game-result"><h2>${T[0]}</h2><div class="big">${r.score}</div><div class="muted">${T[1]}</div>`;
    if (!p) return html + '</div>';
    ensureRewards(p);
    p.games = p.games || {};
    const prev = p.games[r.key] || 0;
    const record = r.score > prev;
    if (record) p.games[r.key] = r.score;
    const fromXp = p.xp;
    const firstToday = !(p.days || []).includes(dayStr(new Date()));
    const mult = r.diff === 'hard' ? 2 : r.diff === 'normal' ? 1.5 : 1;
    const parts = [[r.good + ' goed' + (mult > 1 ? ` (×${String(mult).replace('.', ',')} voor ${r.diff === 'hard' ? 'Moeilijk' : 'Normaal'})` : ''), Math.round(r.good * mult)]];
    if (record && prev) parts.push(['nieuw record', 15]);
    if (record && !prev) parts.push(['eerste keer', 10]);
    if (firstToday) parts.push(['eerste keer vandaag', 10]);
    const total = parts.reduce((a, [, v]) => a + v, 0);
    p.xp += total;
    p.notesPlayed = (p.notesPlayed || 0) + (r.good || 0);
    bumpStreak(p);
    const fresh = checkAchievements(p, { game: r.game, score: r.score, diff: r.diff, clef: r.clef, count: r.count });
    save();
    if (record && prev) html += `<div class="rec">🏆 Nieuw record! (was ${prev})</div>`;
    else if (prev) html += `<div class="muted">Je record is ${prev}.</div>`;
    html += `<div class="reward"><div class="reward-pts">+<b data-count="${total}">0</b> punten</div>` +
      `<div class="reward-parts">${parts.map(([l, v]) => `${esc(l)} +${v}`).join(' · ')}</div>` +
      levelBar(p, fromXp) +
      (fresh.length ? `<div class="reward-ach"><b>Nieuwe prestatie!</b>${fresh.map(a => `<span class="ach-new">${a.icon} <b>${esc(a.name)}</b></span>`).join('')}</div>` : '') +
      '</div></div>';
    setTimeout(() => {
      const box = $('#game-end-body');
      box.querySelectorAll('.lvl-bar i[data-to]').forEach(i => { i.style.width = i.dataset.to + '%'; });
      box.querySelectorAll('[data-count]').forEach(el => { el.textContent = el.dataset.count; });
    }, 400);
    return html;
  }
  Games.init({
    init: () => Snd.init(),
    play: n => { Snd.init(); return Snd.accNote(n, 0.8); },
    press: n => noteOn(n, 100, 'mouse'),
    release: n => noteOff(n),
    best: key => { const p = profile(); return (p && p.games && p.games[key]) || 0; },
    lastOpts: id => (store.settings.games || {})[id],
    saveOpts: (id, o) => { store.settings.games = store.settings.games || {}; store.settings.games[id] = Object.assign({}, o); save(); },
    finish: finishGame,
    leave: () => openHome('games')
  });
  document.querySelectorAll('.home-tabs button').forEach(b => { b.onclick = () => openHome(b.dataset.tab); });
  $('#home-prec').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    store.settings.precision = b.dataset.v;
    save();
    openHome();
  });
  $('#home-view').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    store.settings.view = b.dataset.v;
    save();
    openHome();
  });
  $('#who').onclick = () => { renderProfiles(); show('screen-profiles'); };

  // sterren van lesstappen wissen (na bevestiging)
  function resetSteps(p, steps, question) {
    if (!confirm(question)) return;
    steps.forEach(st => { if (p.best) delete p.best[Lessons.stepKey(st)]; });
    save();
    openHome('path');
  }

  function renderPath(p) {
    const box = $('#path');
    box.innerHTML = '';
    let current = null;
    Lessons.units.forEach((u, ui) => {
      const el = document.createElement('div');
      el.className = 'unit';
      const done = u.steps.filter(st => stepStars(p, st) >= STARS_TO_PASS).length;
      const played = u.steps.some(st => stepStars(p, st) >= 1);
      const full = done === u.steps.length;
      el.innerHTML =
        `<div class="unit-head"><div><div class="unit-num">Les ${ui + 1}</div>` +
        `<div class="unit-title">${esc(u.title)}${u.optional ? ' <span class="unit-opt">mag je overslaan</span>' : ''}</div><div class="unit-desc">${esc(u.desc)}</div></div>` +
        `<div class="unit-side"><div class="unit-prog${full ? ' full' : ''}">${full ? '✓ ' : ''}${done}/${u.steps.length}</div>` +
        (played ? `<button class="unit-reset" title="Deze les opnieuw beginnen">↺ Opnieuw</button>` : '') + `</div></div>` +
        `<div class="unit-bar"><i style="width:${Math.round(done / u.steps.length * 100)}%"></i></div><div class="steps"></div>`;
      const rb = el.querySelector('.unit-reset');
      if (rb) rb.onclick = () => resetSteps(p, u.steps,
        `Les ${ui + 1} "${u.title}" opnieuw beginnen?\n\nDe sterren van deze les worden gewist (ook bij Vrij spelen voor deze liedjes, met dezelfde handen en modus). Dit kan niet ongedaan gemaakt worden.`);
      const row = el.querySelector('.steps');
      u.steps.forEach((st, si) => {
        const open = stepUnlocked(p, ui, si);
        const stars = stepStars(p, st);
        const lb = stepLabel(st);
        const passed = stars >= STARS_TO_PASS;
        const isCur = open && !passed && !current;
        if (isCur) current = st;
        const b = document.createElement('button');
        b.className = 'step' + (open ? '' : ' locked') + (isCur ? ' current' : '') + (passed ? ' done' : stars ? ' partial' : '');
        b.disabled = !open;
        b.title = open ? (stars && !passed ? 'Haal 3 sterren om verder te gaan' : '') : 'Haal eerst 3 sterren bij de stap ervoor';
        b.innerHTML =
          `<span class="step-node">${STEP_ICON[open ? lb.icon : 'lock']}</span>` +
          `<span class="step-name">${esc(lb.name)}</span><span class="step-sub">${esc(lb.sub)}</span>` +
          `<span class="song-stars">${starHtml(stars)}</span>`;
        b.onclick = () => startStep(ui, si);
        row.appendChild(b);
      });
      box.appendChild(el);
    });
    const all = [].concat(...Lessons.units.map(u => u.steps));
    if (all.some(st => stepStars(p, st) >= 1)) {
      const foot = document.createElement('div');
      foot.className = 'path-foot';
      foot.innerHTML = '<button class="link">↺ Het hele leerpad opnieuw beginnen</button>';
      foot.querySelector('button').onclick = () => resetSteps(p, all,
        `Het hele leerpad opnieuw beginnen voor ${p.name}?\n\nAlle sterren van alle lessen worden gewist (ook bij Vrij spelen voor deze liedjes). Je eigen liedjes, de dagen op rij en de andere spelers blijven bewaard. Dit kan niet ongedaan gemaakt worden.`);
      box.appendChild(foot);
    }
    // naar de huidige stap scrollen (alleen dit scherm, niet de pagina eromheen)
    const cur = box.querySelector('.step.current');
    if (cur && !DEMO && scrollPathOnce) {
      scrollPathOnce = false;
      const sc = $('#screen-songs');
      const y = cur.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      sc.scrollTop = Math.max(0, y - sc.clientHeight / 2);
    }
  }

  // Alleen naar de huidige stap springen als je een speler kiest of terugkomt uit een les,
  // niet bij elk bijwerken van het scherm (zoals na synchroniseren).
  let scrollPathOnce = true;

  // Indeling van de liedjes bij Vrij spelen
  const SONG_CATS = [
    ['begin', '🌱 Eerste liedjes'], ['kids', '🧸 Kinderliedjes'], ['kerst', '🎄 Kerst'], ['klassiek', '🎻 Klassiek'], ['pop', '🎤 Popstijl'], ['eigen', '⭐ Eigen liedjes']
  ];
  const CAT_OF = {
    opwarmer: 'begin', mary: 'begin', 'buns-echo': 'begin', buns: 'begin', 'mary-licht': 'begin', 'ode-licht': 'begin', walsje: 'begin', 'mary-d': 'begin',
    zomerwind: 'pop', sterrenzee: 'pop',
    jingle: 'kerst', stillenacht: 'kerst', adeste: 'kerst', nowell: 'kerst', wenceslas: 'kerst',
    ode: 'klassiek', wiegenlied: 'klassiek', menuet: 'klassiek', furelise: 'klassiek', bergkoning: 'klassiek',
    greensleeves: 'klassiek', donau: 'klassiek', 'schumann-melodie': 'klassiek', musette: 'klassiek'
  };
  const catOf = song => song.imported ? 'eigen' : CAT_OF[song.id] || 'kids';
  function renderFree(p) {
    const list = $('#song-list');
    list.innerHTML = '';
    const songs = allSongs().filter(song => !song.exercise);
    let cur = store.settings.songCat || 'all';
    if (cur !== 'all' && !SONG_CATS.some(c => c[0] === cur)) cur = 'all';
    const counts = {};
    songs.forEach(sg => { counts[catOf(sg)] = (counts[catOf(sg)] || 0) + 1; });
    $('#song-cats').innerHTML = [['all', 'Alles']].concat(SONG_CATS).map(([k, l]) =>
      `<button class="cat-chip${k === cur ? ' on' : ''}" data-c="${k}">${l}${k !== 'all' ? ` <small>${counts[k] || 0}</small>` : ''}</button>`).join('');
    $('#song-cats').onclick = e => {
      const b = e.target.closest('.cat-chip');
      if (!b) return;
      store.settings.songCat = b.dataset.c;
      save();
      renderFree(p);
    };
    SONG_CATS.forEach(([k, label]) => {
      if (cur !== 'all' && cur !== k) return;
      const inCat = songs.filter(sg => catOf(sg) === k);
      if (cur === 'all') {
        const h = document.createElement('h3');
        h.className = 'cat-head';
        h.textContent = label;
        list.appendChild(h);
      }
      if (k === 'eigen') list.appendChild(addCard());
      inCat.forEach(song => list.appendChild(songCard(p, song)));
    });
  }
  function addCard() {
    const add = document.createElement('button');
    add.className = 'song-card add-song';
    add.innerHTML = '<span class="song-cover">+</span><span class="song-info"><span class="song-title">Liedje toevoegen</span>' +
      '<span class="song-sub">Kies of sleep een MIDI- of MusicXML-bestand (.mid, .mxl, .musicxml) hierheen.</span></span>';
    add.onclick = () => $('#imp-file').click();
    return add;
  }
  function songCard(p, song) {
    {
      const stars = bestFor(p, song.id);
      const card = document.createElement('button');
      card.className = 'song-card ' + (song.imported ? 'own' : 'lvl' + song.level);
      card.innerHTML =
        `<span class="song-cover">${song.imported ? '♫' : '♪'}</span>` +
        `<span class="song-info"><span class="lvl-chip">${song.imported ? 'Eigen liedje' : 'Niveau ' + song.level}</span>` +
        `<span class="song-title">${esc(song.title)}</span>` +
        `<span class="song-sub">${esc(song.subtitle || '')}</span>` +
        `<span class="song-stars">${starHtml(stars)}</span></span>` +
        (song.imported ? '<span class="del-song" title="Verwijderen">×</span>' : '');
      card.onclick = e => {
        if (e.target.classList.contains('del-song')) { deleteImported(song); return; }
        openSetup(song);
      };
      return card;
    }
  }

  function deleteImported(song) {
    if (!confirm(`"${song.title}" verwijderen? De sterren voor dit liedje verdwijnen ook.`)) return;
    store.imported = store.imported.filter(x => x.id !== song.id);
    prepared.delete(song.id);
    store.profiles.forEach(p => {
      Object.keys(p.best || {}).forEach(k => { const id = k.split('|')[0]; if (id === song.id || id.startsWith(song.id + '#')) delete p.best[k]; });
      Object.keys(p.tempoBuild || {}).forEach(k => { if (k.startsWith(song.id + '|') || k.startsWith(song.id + '#')) delete p.tempoBuild[k]; });
      p.review = (p.review || []).filter(r => r.song !== song.id);
    });
    save();
    openHome();
  }

  /* ---------------- Eigen liedjes inlezen ---------------- */
  const ASSIGN = [['R', 'Rechterhand'], ['L', 'Linkerhand'], ['S', 'Splitsen bij C4'], ['A', 'Begeleiding'], ['X', 'Niet gebruiken']];
  let importing = null;   // { parsed }

  $('#imp-file').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) importFile(f);
  });
  const songsScreen = $('#screen-songs');
  songsScreen.addEventListener('dragover', e => {
    if (homeTab !== 'free') return;
    e.preventDefault();
    songsScreen.classList.add('dropping');
  });
  songsScreen.addEventListener('dragleave', e => { if (e.target === songsScreen) songsScreen.classList.remove('dropping'); });
  songsScreen.addEventListener('drop', e => {
    songsScreen.classList.remove('dropping');
    if (homeTab !== 'free') return;
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) importFile(f);
  });

  async function importFile(file) {
    let parsed;
    try {
      parsed = await Importer.readFile(file);
    } catch (err) {
      alert('Dit bestand kon niet gelezen worden.\n\n' + err.message);
      return;
    }
    openImport(parsed);
  }

  function noteRange(notes) {
    const ps = notes.map(n => n.p);
    return Songs.midiName(Math.min.apply(null, ps), true) + '–' + Songs.midiName(Math.max.apply(null, ps), true);
  }

  function openImport(parsed) {
    importing = { parsed };
    const assign = Importer.defaultAssign(parsed);
    $('#imp-title').value = parsed.title;
    $('#imp-bpm').value = parsed.tempo;
    $('#imp-quant-wrap').classList.toggle('hidden', parsed.source !== 'midi');
    $('#imp-simplify').checked = parsed.source === 'midi';
    $('#imp-info').textContent = (parsed.source === 'midi' ? 'MIDI-bestand' : 'MusicXML-bestand') +
      ` · ${parsed.tracks.length} ${parsed.tracks.length === 1 ? 'partij' : 'partijen'} · maatsoort ${parsed.meter}/4. Kies welke partij bij welke hand hoort` +
      (parsed.tracks.length > 2 ? ', en welke instrumenten op de achtergrond meespelen. Dit blijft zo voor dit liedje.' : '.');
    $('#imp-tracks').innerHTML = parsed.tracks.map((t, i) => {
      const drums = t.inst === 'drums';
      const opts = drums ? ASSIGN.filter(([v]) => v === 'A' || v === 'X') : ASSIGN;
      return `<div class="track"><div><b>${esc(t.name)}</b><span>${t.notes.length} noten` +
        (drums ? ' · slagwerk' : ' · ' + noteRange(t.notes)) + `</span></div><div class="track-ctl">` +
        `<select class="assign" data-i="${i}">${opts.map(([v, l]) => `<option value="${v}"${assign[i] === v ? ' selected' : ''}>${drums && v === 'A' ? 'Drums op de achtergrond' : l}</option>`).join('')}</select>` +
        (drums ? '' : `<select class="inst" data-i="${i}" title="Klank als begeleiding">${instOptions(t.inst)}</select>`) +
        `</div></div>`;
    }).join('');
    syncTrackInst();
    $('#imp-error').textContent = '';
    $('#import').classList.remove('hidden');
  }

  // instrumentenlijst; een instrument uit het bestand dat niet in de lijst staat komt erbij
  function instOptions(cur) {
    const list = Inst.CHOICES.filter(c => c[0] !== 'drums');
    if (cur !== 'drums' && cur != null && !list.some(c => c[0] === cur)) list.unshift([cur, Inst.label(cur)]);
    return list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  }
  // de klank kies je alleen voor begeleiding; je eigen handen spelen piano
  function syncTrackInst() {
    document.querySelectorAll('#imp-tracks .track').forEach(tr => {
      const a = tr.querySelector('select.assign'), ins = tr.querySelector('select.inst');
      if (ins) ins.classList.toggle('hidden', a.value !== 'A');
    });
  }
  $('#imp-tracks').addEventListener('change', e => {
    if (e.target.matches('select.assign')) syncTrackInst();
    if (e.target.matches('select.inst')) {
      const v = +e.target.value;
      Snd.init();
      const t = importing.parsed.tracks[+e.target.dataset.i];
      const ps = t.notes.map(n => n.p), mid = Math.round((Math.min(...ps) + Math.max(...ps)) / 2);
      Snd.loadInstrument(v, mid, mid).then(() => { const vc = Snd.accNote(mid, 0.8, v); setTimeout(() => vc.stop(), 700); });
    }
  });

  $('#imp-cancel').onclick = () => { importing = null; $('#import').classList.add('hidden'); };
  $('#imp-save').onclick = () => {
    if (!importing) return;
    const assign = Array.from(document.querySelectorAll('#imp-tracks select.assign')).map(s => s.value);
    const inst = importing.parsed.tracks.map((t, i) => {
      const sel = document.querySelector(`#imp-tracks select.inst[data-i="${i}"]`);
      return sel ? +sel.value : t.inst;
    });
    let song;
    try {
      song = Importer.buildSong(importing.parsed, {
        title: $('#imp-title').value.trim(),
        tempo: +$('#imp-bpm').value,
        assign,
        inst,
        simplify: $('#imp-simplify').checked,
        quant: +$('#imp-quant').value
      });
    } catch (err) {
      $('#imp-error').textContent = err.message;
      return;
    }
    store.imported.push(song);
    try {
      save();
    } catch (err) {
      store.imported.pop();
      $('#imp-error').textContent = 'Er is geen ruimte meer om dit liedje te bewaren. Verwijder eerst een ander eigen liedje.';
      return;
    }
    importing = null;
    $('#import').classList.add('hidden');
    openHome('free');
    openSetup(findSong(song.id));
  };

  function startStep(ui, si) {
    const step = Lessons.units[ui].steps[si];
    const song = Lessons.songFor(step);
    const opts = step.type === 'drill'
      ? { hands: step.hand, mode: 'wait', view: store.settings.view }
      : { hands: step.hands, mode: step.mode, view: store.settings.view };
    opts.ctx = { type: 'lesson', ui, si };
    startSong(song, opts);
  }

  /* ---------------- Lastige stukjes (spaced repetition) ----------------
   * Het blok op het beginscherm is weggehaald; er worden geen nieuwe stukjes meer verzameld. */
  let reviewQueue = [];
  function playReview(i) {
    const p = profile();
    const item = p && (p.review || []).find(r => r.id === reviewQueue[i]);
    if (!item) { openHome(); return; }
    const song = findSong(item.song);
    if (!song) { openHome(); return; }
    startSong(Lessons.snippetSong(song, item.m, 2, 3), {
      hands: item.hands, mode: 'tempo', view: store.settings.view,
      tempoPct: REVIEW_TEMPO[item.box] || 100,
      ctx: { type: 'review', i, id: item.id }
    });
  }
  // Na een gewoon spel: maten met fouten worden "lastige stukjes" (twee maten lang).
  function collectReviews(p) {
    const song = game.song;
    if (song.isDrill || song.isSnippet) return;
    const last = Math.ceil(song.endBeat / song.meter) - 1;
    p.review = p.review || [];
    Object.keys(game.errByMeasure).forEach(mk => {
      const m = Math.max(0, Math.min(+mk, last - 1));
      const id = song.id + '|' + game.hands + '|' + m;
      const old = p.review.find(r => r.id === id);
      if (old) { old.box = 0; old.due = dayStr(new Date()); }
      else p.review.push({ id, song: song.id, hands: game.hands, m, box: 0, due: dayStr(new Date()) });
    });
    if (p.review.length > 30) p.review = p.review.slice(-30);
  }
  // Na een herhaling: goed gespeeld = later terug, anders morgen opnieuw.
  function scheduleReview(p, score) {
    const item = (p.review || []).find(r => r.id === game.ctx.id);
    if (!item) return '';
    if (score >= 0.9) {
      const wait = REVIEW_DAYS[item.box] || 30;
      item.box++;
      if (item.box > 5) {
        p.review = p.review.filter(r => r !== item);
        return 'Dit stukje kun je nu! Het komt niet meer terug.';
      }
      item.due = addDays(wait);
      return `Goed zo! Dit stukje komt over ${wait} ${wait === 1 ? 'dag' : 'dagen'} terug, een beetje sneller.`;
    }
    item.box = 0;
    item.due = addDays(1);
    return 'Dit stukje oefenen we morgen nog een keer.';
  }

  const starHtml = n => '<i class="on">★</i>'.repeat(n) + '<i>★</i>'.repeat(3 - n);

  /* ---------------- Instellen voor het spelen ---------------- */
  let setupSong = null;

  function openSetup(song) {
    setupSong = song;
    pickFirstPart(song);
    planPick = -1;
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
    // stukjes
    $('#setup-parts').classList.toggle('hidden', s.split === 'whole');
    $('#setup-part-list').classList.toggle('hidden', s.split !== 'parts');
    $('#setup-plan').classList.toggle('hidden', s.split !== 'plan');
    document.querySelectorAll('#setup .plan-hide').forEach(el => el.classList.toggle('hidden', s.split === 'plan'));
    $('#setup-partsize').value = +s.partSize || 4;
    $('#setup-partsize-val').textContent = (+s.partSize || 4) + ((+s.partSize || 4) === 1 ? ' maat' : ' maten');
    if (s.split === 'parts') renderParts();
    if (s.split === 'plan') renderPlan();
    // tempo: vast of opbouwen
    $('#setup-tempo-fixed').classList.toggle('hidden', s.tempoMode !== 'fixed');
    $('#setup-tempo-build').classList.toggle('hidden', s.tempoMode !== 'build');
    $('#setup-tempo').value = s.tempo;
    $('#setup-tempo-val').textContent = s.tempo + '%';
    const lvl = buildLevel(profile(), buildKeyFor(setupTarget(), s.hands, s.mode));
    $('#setup-build-text').textContent = `Nu op ${lvl}%. Speel je het goed (2 of 3 sterren), dan gaat het de volgende keer ${BUILD_STEP}% sneller, tot 100%.`;
    $('#setup-build-reset').classList.toggle('hidden', lvl === BUILD_START);
    $('#setup-help').textContent = s.mode === 'wait'
      ? 'Het liedje wacht tot je de goede toets speelt. Fijn om een nieuw liedje te leren.'
      : 'Het liedje loopt door, net als met een band. Je krijgt punten voor op tijd spelen.';
    if (!Sheet.available()) $('#setup-help').textContent += ' (Bladmuziek kon niet laden – is er internet?)';
    $('#setup-view').disabled = !Sheet.available();
    const p = profile();
    const rows = [];
    ['R', 'L', 'B'].forEach(h => ['wait', 'tempo'].forEach(m => {
      const b = p && p.best && p.best[setupSong.id + '|' + h + '|' + m];
      if (b) rows.push(`<span>${HANDS[h]} · ${MODES[m]}</span><span class="song-stars">${starHtml(b.stars)}</span>`);
    }));
    $('#setup-best').innerHTML = rows.length ? '<div class="best-grid">' + rows.join('') + '</div>' : '';
    renderMix();
  }

  /* begeleidingsinstrumenten van een eigen liedje: vastgelegd bij het toevoegen, hier alleen ter info */
  function renderMix() {
    const bk = (setupSong.backing || []).filter(b => b.vol);
    $('#setup-mix').classList.toggle('hidden', !bk.length);
    if (!bk.length) return;
    $('#setup-mix-list').innerHTML = '<div class="mix-info">' +
      bk.map(b => `<span class="mix-chip">${esc(b.inst === 'drums' ? 'Drums' : Inst.label(b.inst))}</span>`).join('') +
      '</div><p class="muted mix-note">Anders? Voeg het liedje opnieuw toe en kies dan andere instrumenten.</p>';
    preloadBacking(setupSong);
  }
  // klanken alvast laden (alleen het bereik dat de partij gebruikt)
  function preloadBacking(song) {
    const bk = song.backing || [];
    if (!bk.length) return;
    Snd.init();
    bk.forEach((b, g) => {
      if (b.inst === 'drums' || !b.inst || !b.vol) return;
      const ps = song.notes.filter(n => n.hand === 'A' && n.g === g).map(n => n.p);
      if (ps.length) Snd.loadInstrument(b.inst, Math.min(...ps), Math.max(...ps));
    });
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
  const setupOpts = extra => Object.assign(freeOpts(), store.settings.split === 'parts' ? { part: partsOf(setupSong)[setupPart] } : {}, extra);
  $('#setup-start').onclick = () => {
    $('#setup').classList.add('hidden');
    if (store.settings.split === 'plan') startPlanStep(setupSong, planPick);
    else startSong(setupSong, setupOpts());
  };
  /* ---------------- Alleen bladmuziek (vrij oefenen) ---------------- */
  let viewSong = null;
  function renderView() {
    const box = $('#view-sheet');
    const w = Math.min(box.clientWidth - 16, 1400);
    if (w <= 0 || !viewSong) return;
    const z = store.settings.viewZoom || 1;
    if (!Sheet.renderAll(box, viewSong, w, z)) box.innerHTML = '<p class="muted center" style="padding:40px">De bladmuziek kon niet getekend worden voor dit liedje.</p>';
  }
  function openView(song) {
    viewSong = song;
    $('#view-title').textContent = song.title;
    show('screen-view');
    $('#view-sheet').scrollTop = 0;
    requestAnimationFrame(renderView);
  }
  const zoomView = f => {
    store.settings.viewZoom = Math.max(0.6, Math.min(1.8, Math.round(((store.settings.viewZoom || 1) * f) * 100) / 100));
    save();
    renderView();
  };
  $('#view-smaller').onclick = () => zoomView(1 / 1.15);
  $('#view-bigger').onclick = () => zoomView(1.15);
  $('#view-back').onclick = () => { viewSong = null; openHome('free'); };
  let viewW = 0;
  window.addEventListener('resize', () => {
    if (!viewSong || !$('#screen-view').classList.contains('active')) return;
    const w = $('#view-sheet').clientWidth;
    if (Math.abs(w - viewW) > 20) { viewW = w; renderView(); }
  });
  $('#setup-view').onclick = () => { $('#setup').classList.add('hidden'); openView(setupSong); };

  $('#setup-listen').onclick = () => {
    $('#setup').classList.add('hidden');
    if (store.settings.split === 'plan') {
      const st = planOf(setupSong)[planPick];
      startSong(setupSong, Object.assign(freeOpts(), { part: st.part, listen: true }));
    } else startSong(setupSong, setupOpts({ listen: true }));
  };

  /* ---------------- Stukjes ---------------- */
  let setupPart = 0;
  const measuresOf = song => Math.ceil(song.endBeat / song.meter - 1e-9);
  function partsOf(song) {
    const size = +store.settings.partSize || 4;
    const total = measuresOf(song);
    const out = [];
    for (let m0 = 0; m0 < total; m0 += size) out.push({ m0, len: Math.min(size, total - m0) });
    return out;
  }
  const partSong = (song, part) => Lessons.snippetSong(song, part.m0, part.len, 1);
  // het stukje (of hele liedje) dat in het instelscherm gekozen is
  function setupTarget() {
    if (store.settings.split !== 'parts') return setupSong;
    const parts = partsOf(setupSong);
    return partSong(setupSong, parts[Math.min(setupPart, parts.length - 1)]);
  }
  function partStars(p, song, part, hands, mode) {
    const key = song.id + '#' + part.m0 + '+' + part.len + '|' + (song.hasLeft ? hands : 'R') + '|' + mode;
    const b = p && p.best && p.best[key];
    return b ? b.stars : 0;
  }
  function renderParts() {
    const s = store.settings, p = profile();
    const parts = partsOf(setupSong);
    if (setupPart >= parts.length) setupPart = 0;
    $('#setup-part-list').innerHTML = parts.map((pt, i) =>
      `<button class="part${i === setupPart ? ' on' : ''}" data-i="${i}"><b>Stukje ${i + 1}</b>` +
      `<span>maat ${pt.m0 + 1}–${pt.m0 + pt.len}</span>` +
      `<span class="song-stars">${starHtml(partStars(p, setupSong, pt, s.hands, s.mode))}</span></button>`
    ).join('');
  }
  $('#setup-part-list').addEventListener('click', e => {
    const b = e.target.closest('.part');
    if (!b) return;
    setupPart = +b.dataset.i;
    renderSetup();
  });
  // bij openen: het eerste stukje dat nog geen 2 sterren heeft
  function pickFirstPart(song) {
    const s = store.settings, p = profile();
    const i = partsOf(song).findIndex(pt => partStars(p, song, pt, s.hands, s.mode) < 2);
    setupPart = i < 0 ? 0 : i;
  }
  /* ---------------- Stap voor stap (oefenplan) ----------------
   * Per stukje: eerst elke hand apart en wachtend, dan samen, dan op tempo.
   * Daarna twee stukjes aan elkaar, en tot slot het hele liedje.
   * Stukjes die precies hetzelfde zijn als een eerder stukje worden overgeslagen. */
  const PLAN_PASS = 2;
  let planPick = 0;
  function partSig(song, pt) {
    const b0 = pt.m0 * song.meter, b1 = (pt.m0 + pt.len) * song.meter;
    return pt.len + ':' + song.notes.filter(n => n.hand !== 'A' && n.b >= b0 - 1e-6 && n.b < b1 - 1e-6)
      .map(n => n.hand + n.p + '@' + Math.round((n.b - b0) * 96) + '/' + Math.round(Math.min(n.d, b1 - n.b) * 24))
      .sort().join(',');
  }
  function planOf(song) {
    const parts = partsOf(song), steps = [], seen = {};
    const order = song.hasLeft ? [['R', 'wait'], ['L', 'wait'], ['B', 'wait'], ['B', 'tempo']] : [['R', 'wait'], ['R', 'tempo']];
    const both = song.hasLeft ? 'B' : 'R';
    let prevNew = null;
    parts.forEach((pt, i) => {
      const sig = partSig(song, pt);
      if (seen[sig] != null) {
        steps.push({ same: true, i, of: seen[sig], part: pt });
        return;
      }
      seen[sig] = i;
      order.forEach(([h, m]) => steps.push({ i, part: pt, hands: h, mode: m }));
      // aan elkaar plakken met het stukje ervoor (als dat ervoor nieuw was)
      if (prevNew === i - 1) {
        const prev = parts[i - 1];
        steps.push({ join: true, i, part: { m0: prev.m0, len: prev.len + pt.len }, hands: both, mode: 'tempo' });
      }
      prevNew = i;
    });
    if (parts.length > 1) {
      steps.push({ whole: true, part: null, hands: both, mode: 'wait' });
      steps.push({ whole: true, part: null, hands: both, mode: 'tempo' });
    }
    return steps;
  }
  function planStars(p, song, st) {
    if (st.same) return 0;
    if (st.whole) { const b = p && p.best && p.best[song.id + '|' + st.hands + '|' + st.mode]; return b ? b.stars : 0; }
    return partStars(p, song, st.part, st.hands, st.mode);
  }
  // open: de eerste stap, alles wat je al gespeeld hebt, en de stap na een geslaagde stap
  function planState(p, song) {
    const steps = planOf(song);
    let prevOk = true, current = -1;
    const out = steps.map((st, idx) => {
      if (st.same) return { st, idx, open: false, stars: 0 };
      const stars = planStars(p, song, st);
      const open = prevOk || stars >= 1;
      if (open && stars < PLAN_PASS && current < 0) current = idx;
      prevOk = stars >= PLAN_PASS;
      return { st, idx, open, stars };
    });
    return { rows: out, current };
  }
  const HAND_TXT = { R: 'Rechterhand', L: 'Linkerhand', B: 'Beide handen' };
  function renderPlan() {
    const p = profile(), song = setupSong;
    const { rows, current } = planState(p, song);
    if (planPick < 0 || planPick >= rows.length || !rows[planPick].open) planPick = current >= 0 ? current : rows.findIndex(r => r.open);
    const done = rows.filter(r => !r.st.same && r.stars >= PLAN_PASS).length, total = rows.filter(r => !r.st.same).length;
    let html = `<div class="plan-prog"><b>${done}/${total}</b> stappen klaar <div class="unit-bar"><i style="width:${Math.round(done / Math.max(1, total) * 100)}%"></i></div></div>`;
    let lastHead = '';
    rows.forEach(r => {
      const st = r.st;
      const head = st.whole ? 'Hele liedje' : st.join ? '' : `Stukje ${st.i + 1} · maat ${st.part.m0 + 1}–${st.part.m0 + st.part.len}`;
      if (st.same) {
        html += `<div class="plan-same">Stukje ${st.i + 1} (maat ${st.part.m0 + 1}–${st.part.m0 + st.part.len}) is hetzelfde als stukje ${st.of + 1} ✓</div>`;
        lastHead = '';
        return;
      }
      if (head && head !== lastHead) { html += `<div class="plan-head">${esc(head)}</div>`; lastHead = head; }
      const name = st.join ? `Stukje ${st.i} + ${st.i + 1} aan elkaar` : HAND_TXT[st.hands];
      const sub = st.join ? `${MODES[st.mode]} · maat ${st.part.m0 + 1}–${st.part.m0 + st.part.len}` : MODES[st.mode];
      html += `<button class="plan-step${r.idx === planPick ? ' on' : ''}${r.stars >= PLAN_PASS ? ' done' : ''}${r.open ? '' : ' locked'}" data-i="${r.idx}"${r.open ? '' : ' disabled'}>` +
        `<span class="plan-ic">${r.open ? (r.stars >= PLAN_PASS ? '✓' : st.mode === 'tempo' ? '⏱' : '♪') : '🔒'}</span>` +
        `<span class="plan-name">${esc(name)}<small>${esc(sub)}</small></span>` +
        `<span class="song-stars">${starHtml(r.stars)}</span></button>`;
    });
    const box = $('#setup-plan-list');
    box.innerHTML = html;
    const on = box.querySelector('.plan-step.on');
    if (on) box.scrollTop = Math.max(0, on.offsetTop - box.offsetTop - box.clientHeight / 2 + on.offsetHeight / 2);
  }
  $('#setup-plan-list').addEventListener('click', e => {
    const b = e.target.closest('.plan-step');
    if (!b || b.disabled) return;
    planPick = +b.dataset.i;
    renderPlan();
  });
  function startPlanStep(song, idx) {
    const st = planOf(song)[idx];
    if (!st || st.same) return;
    startSong(song, Object.assign(freeOpts(), { hands: st.hands, mode: st.mode, part: st.part, ctx: { type: 'plan', idx } }));
  }

  $('#setup-partsize').oninput = () => {
    store.settings.partSize = String($('#setup-partsize').value);
    save();
    pickFirstPart(setupSong);
    planPick = -1;
    renderSetup();
  };
  $('#setup-tempo').oninput = () => {
    store.settings.tempo = +$('#setup-tempo').value;
    $('#setup-tempo-val').textContent = store.settings.tempo + '%';
    $('#tempo').value = store.settings.tempo;
    $('#tempo-val').textContent = store.settings.tempo + '%';
    save();
  };
  $('#setup-build-reset').onclick = () => {
    const p = profile();
    if (p && p.tempoBuild) delete p.tempoBuild[buildKeyFor(setupTarget(), store.settings.hands, store.settings.mode)];
    save();
    renderSetup();
  };

  // Opbouwtempo: begint op 60% en gaat 10% omhoog na elke keer goed spelen.
  const BUILD_START = 60, BUILD_STEP = 10;
  const buildKeyFor = (song, hands, mode) => (song.partKey || song.id) + '|' + (song.hasLeft ? hands : 'R') + '|' + mode;
  const buildLevel = (p, key) => (p && p.tempoBuild && p.tempoBuild[key]) || BUILD_START;
  const freeOpts = () => ({
    hands: store.settings.hands, mode: store.settings.mode, view: store.settings.view,
    build: store.settings.tempoMode === 'build', ctx: { type: 'free' }
  });

  /* ---------------- MIDI & invoer ---------------- */
  function midiStatus(status) {
    const pill = $('#midi-status');
    pill.classList.toggle('on', status.ok);
    pill.classList.toggle('off', !status.ok);
    const was = document.documentElement.classList.contains('midi-off');
    document.documentElement.classList.toggle('midi-off', !status.ok);
    if (was !== !status.ok && $('#screen-play').classList.contains('active')) requestAnimationFrame(layout);
    pill.querySelector('.label').textContent = status.msg;
    pill.title = status.detail ? 'MIDI: ' + status.detail : '';
  }
  if (DEMO) midiStatus({ ok: true, msg: 'Keyboard aangesloten' });
  else Midi.init(midiStatus);
  Midi.onNote((type, note, vel) => (type === 'on' ? noteOn(note, vel, 'midi') : noteOff(note)));
  $('#midi-retry').onclick = () => Midi.reconnect();
  // Terug achter de computer (of uit slaapstand): MIDI opnieuw verbinden en het geluid weer aanzetten.
  let lastAway = 0;
  function backAgain() {
    if (DEMO || document.hidden) return;
    const now = Date.now();
    if (now - lastAway < 1000) return;
    lastAway = now;
    Midi.reconnect();
  }
  document.addEventListener('visibilitychange', backAgain);
  window.addEventListener('focus', backAgain);
  window.addEventListener('pageshow', backAgain);
  // Als de pagina helemaal geladen is nog een keer (in sommige iPad-apps werkt MIDI pas dan).
  window.addEventListener('load', () => { if (!DEMO) setTimeout(() => Midi.reconnect(), 300); });

  const down = new Set();        // toetsen die nu ingedrukt zijn
  const heldVoices = new Map();  // geluid voor muis/computertoetsen
  const keyFx = new Map();       // korte kleurflits per toets

  /* Eindscherm kiezen met je pianotoetsen, net als de knoppen van links naar rechts.
   * Het keyboard (61 toetsen, C2–C7) in drie even grote stukken:
   * links (C2–G3) = Liedjes, midden (G♯3–E5) = Opnieuw, rechts (F5–C7) = Volgende. */
  const KEY_MID = 56, KEY_RIGHT = 77;
  let resultAt = 0;
  // Waar gaat "terug" naartoe: na een les naar het leerpad, na vrij spelen naar de liedjes.
  const backTab = () => (game && game.ctx && game.ctx.type === 'lesson' ? 'path' : game && game.ctx && (game.ctx.type === 'free' || game.ctx.type === 'plan') ? 'free' : null);
  function showResult() {
    resultAt = performance.now();
    const bt = backTab();
    const backLabel = bt === 'path' ? 'Leerpad' : bt === 'free' ? 'Liedjes' : 'Terug';
    $('#res-songs').textContent = '← ' + backLabel;
    const hasNext = $('#res-next').style.display !== 'none';
    $('#res-keys').innerHTML = '🎹 Kies met je keyboard: <b>links</b> = ' + backLabel + ' · <b>midden</b> = ' + esc($('#res-again').textContent) +
      ' · <b>rechts</b> = ' + esc(hasNext ? $('#res-next').textContent.replace(/\s*[→▶]\s*$/, '') : $('#res-again').textContent);
    $('#result-overlay').classList.remove('hidden');
  }
  function resultKey(note) {
    if (performance.now() - resultAt < 1200) return;   // de laatste noot van het liedje telt niet als keuze
    const hasNext = $('#res-next').style.display !== 'none';
    const btn = note < KEY_MID ? $('#res-songs') : note < KEY_RIGHT || !hasNext ? $('#res-again') : $('#res-next');
    btn.classList.add('key-pick');
    setTimeout(() => { btn.classList.remove('key-pick'); btn.click(); }, 180);
    resultAt = Infinity;   // maar één keuze
  }
  function noteOn(note, vel, src) {
    down.add(note);
    if (window.PianoAwake) window.PianoAwake.activity();   // spelen = scherm blijft aan
    if (Snd.wake) Snd.wake();                               // geluid weer aan na vergrendelen
    if (game && game.finished && src === 'midi' && $('#screen-play').classList.contains('active') &&
        !$('#result-overlay').classList.contains('hidden')) { resultKey(note); return; }
    if (src !== 'midi') {
      Snd.init();
      const old = heldVoices.get(note);
      if (old) old.stop();
      heldVoices.set(note, Snd.userNote(note, vel / 127));
    }
    if (Games.active()) { Games.noteOn(note); return; }
    if (game && game.ready && !game.paused && $('#screen-play').classList.contains('active')) { startCountdown(); flash(note, 'neutral'); return; }
    // na de pauze (bijv. omdat je even weg was) gaat een toets op je keyboard gewoon verder
    if (game && game.paused && !game.finished && src === 'midi' && $('#screen-play').classList.contains('active')) { togglePause(false); flash(note, 'neutral'); return; }
    if (game && game.running && !game.paused && !game.finished && game.countdown <= 0) judge(note, vel);
    else flash(note, 'neutral');
  }
  function noteOff(note) {
    down.delete(note);
    if (game && game.held) {
      const n = game.held.get(note);
      if (n) { game.held.delete(note); checkHold(n, note); }
    }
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
      if (game.ready && !game.paused) startCountdown(); else togglePause();
      return;
    }
    if (e.repeat) return;
    if (e.key === 'ArrowRight' && game && $('#screen-play').classList.contains('active')) { e.preventDefault(); skipAhead(); return; }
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
  /* Precisie: hoe nauwkeurig je moet spelen.
     early   = wachtmodus: zoveel tellen te vroeg mag je een noot al aanslaan
     perfect = tempomodus: binnen zoveel seconden is het "Perfect!"
     good    = tempomodus: binnen zoveel seconden is het "Goed", anders gemist
     hold    = zo'n deel van de noot moet je vasthouden (0 = niet gecontroleerd)
     stars   = hoeveel procent je nodig hebt voor 3 en 2 sterren (wachtmodus) */
  const PRECISION = {
    easy:   { label: 'Makkelijk', early: 1.0,  perfect: 0.15, good: 0.35, hold: 0,   stars: [0.85, 0.65] },
    normal: { label: 'Normaal',   early: 0.75, perfect: 0.10, good: 0.25, hold: 0,   stars: [0.95, 0.8] },
    strict: { label: 'Precies',   early: 0.35, perfect: 0.06, good: 0.15, hold: 0.6, stars: [0.97, 0.88] }
  };
  const prec = () => PRECISION[store.settings.precision] || PRECISION.normal;
  const EARLY_MAX = 1.0;       // aftellen: zolang telt een aanslag nergens mee
  const VISIBLE_BEATS = 6;     // zoveel tellen zie je vooruit
  let game = null;

  function startSong(song, opts) {
    bankPractice();
    const s = store.settings;
    opts = opts || freeOpts();
    const baseSong = song;
    if (opts.part) song = partSong(song, opts.part);
    Snd.init();
    Snd.setVolume('acc', s.accVol / 100);
    stopAccompaniment();
    const listen = !!opts.listen;
    const hands = song.hasLeft ? opts.hands : 'R';
    const practice = h => !listen && (hands === 'B' || hands === h);
    const notes = song.notes.filter(n => n.hand !== 'A')
      .map(n => Object.assign({}, n, { hit: false, missed: false, practice: practice(n.hand) }));
    // Twee noten op dezelfde toets tegelijk (bijv. links en rechts allebei de G): één keer drukken is genoeg.
    const same = {};
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      if (!n.practice) continue;
      const k = Math.round(n.b * 1000) + '_' + n.p, o = same[k];
      if (!o) { same[k] = n; continue; }
      if (n.d > o.d) Object.assign(o, { d: n.d, f: n.f || o.f, hand: n.hand });
      notes.splice(i, 1);
    }
    const extra = song.notes.filter(n => n.hand === 'A');   // begeleidingspartijen uit een eigen bestand
    const play = notes.filter(n => n.practice);
    const groups = [];
    play.forEach(n => {
      const g = groups.length && Math.abs(groups[groups.length - 1].b - n.b) < 1e-6 ? groups[groups.length - 1] : null;
      if (g) g.notes.push(n); else groups.push({ b: n.b, notes: [n] });
    });
    // begeleiding: akkoorden (zonder bas als er een linkerhand is) + de hand die je niet oefent
    const acc = Songs.buildAccompaniment(song, { bass: !song.hasLeft })
      .concat(notes.filter(n => !n.practice).map(n => ({ p: [n.p], b: n.b, d: n.d * 0.95, v: 0.75 })))
      .concat(extra.map(n => {
        const bk = song.backing && song.backing[n.g];
        if (!bk) return { p: [n.p], b: n.b, d: n.d * 0.95, v: 0.55 };
        return bk.vol ? { p: [n.p], b: n.b, d: n.d * 0.95, v: 0.65 * bk.vol / 100, inst: bk.inst } : null;
      }).filter(Boolean))
      .sort((a, b) => a.b - b.b);
    preloadBacking(song);

    const pitches = notes.map(n => n.p);
    const lo = Math.min.apply(null, pitches), hi = Math.max.apply(null, pitches);
    kb.baseLow = Math.min(48, Math.floor(lo / 12) * 12);
    kb.baseHigh = Math.max(84, Math.ceil((hi + 1) / 12) * 12);
    if (W) buildKeys();

    // tempo: oefentempo (lastige stukjes), opbouwtempo of de schuif
    let tempoPct = opts.tempoPct || null, tempoLabel = tempoPct ? 'oefentempo' : '', buildKey = null;
    if (!tempoPct && opts.build) {
      buildKey = buildKeyFor(song, hands, opts.mode);
      tempoPct = buildLevel(profile(), buildKey);
      tempoLabel = 'opbouwtempo';
      if (listen) buildKey = null;
    }

    game = {
      song, baseSong, notes, play, groups, acc, hands, opts, listen, buildKey, tempoLabel,
      ctx: opts.ctx || { type: 'free' },
      tempoPct,
      mode: listen ? 'tempo' : opts.mode, view: opts.view === 'sheet' && Sheet.available() ? 'sheet' : 'notes',
      ai: 0, active: [],
      beat: -song.meter - 0.25,      // één maat aftellen
      gi: 0, hits: 0, mistakes: 0, errByMeasure: {},
      perfect: 0, good: 0, missed: 0, offsets: [], short: 0, dynOk: 0, dynMiss: 0, held: new Map(),
      banked: false, shownPts: 0,
      running: true, paused: false, finished: false,
      waiting: false, waitTime: 0,
      ready: true, countdown: 0,
      endBeat: song.endBeat
    };
    particles.length = 0;
    popups.length = 0;
    loopErrors = 0;
    if ($('#notice')) $('#notice').classList.add('hidden');
    $('#play-title').textContent = song.title;
    $('#play-mode').textContent = (listen ? '🎧 Luisteren' : HANDS[hands] + ' · ' + MODES[game.mode] +
      (store.settings.precision && store.settings.precision !== 'normal' ? ' · ' + prec().label : '')) +
      (game.ctx.type === 'lesson' ? ' · Les ' + (game.ctx.ui + 1) : '') +
      (game.tempoPct ? ' · ' + tempoLabel + ' ' + game.tempoPct + '%' : '');
    document.querySelector('.live-score').classList.toggle('hidden', listen);
    $('#tempo').disabled = !!game.tempoPct;
    $('#tempo-val').textContent = (game.tempoPct || s.tempo) + '%';
    $('#pause-overlay').classList.add('hidden');
    $('#result-overlay').classList.add('hidden');
    $('#ready-title').textContent = listen ? 'Klaar om te luisteren?' : 'Klaar om te spelen?';
    $('#ready-hint').textContent = handHint() + '.';
    // wachten of op tempo: ook bij een les zelf te kiezen (niet bij luisteren of lastige stukjes)
    $('#ready-mode').classList.toggle('hidden', listen || game.ctx.type === 'review');
    document.querySelectorAll('#ready-mode button').forEach(b => b.classList.toggle('on', b.dataset.v === game.mode));
    $('#ready-overlay').classList.remove('hidden');
    $('#progress-fill').style.width = '0%';
    $('#sc-pts').textContent = '0';
    updateCountIn();
    $('#btn-pause').innerHTML = ICON.pause;
    $('#sheet').classList.toggle('hidden', game.view !== 'sheet');
    $('#btn-letters').classList.toggle('hidden', game.view !== 'sheet');
    if (game.view === 'sheet') Sheet.load(song, notes);
    $('#sc-good-wrap').classList.toggle('hidden', game.mode !== 'tempo');
    updateHint();
    updateScore();
    show('screen-play');
  }

  const bps = () => (game.song.bpm * (game.tempoPct || store.settings.tempo) / 100) / 60;
  const measureOf = b => Math.floor(Math.max(0, b) / game.song.meter);
  function addError(b) {
    const m = measureOf(b);
    game.errByMeasure[m] = (game.errByMeasure[m] || 0) + 1;
  }

  /* Zacht en hard: noten met n.dyn ('p' of 'f') controleren we op de aanslag (MIDI-snelheid 1–127). */
  const DYN_SPLIT = 70;
  function judgeDyn(n, note, vel) {
    if (!n.dyn || vel == null) return true;
    const soft = vel < DYN_SPLIT;
    const ok = n.dyn === 'p' ? soft : !soft;
    if (ok) { game.dynOk++; popup(note, n.dyn === 'p' ? 'Zacht ✓' : 'Hard ✓', PAL.perfect); }
    else { game.dynMiss++; popup(note, n.dyn === 'p' ? 'Zachter! 🤫' : 'Harder! 💪', PAL.ok); }
    return ok;
  }
  function judge(note, vel) {
    if (game.mode === 'tempo') return judgeTempo(note, vel);
    const g = game.groups[game.gi];
    if (g && game.beat >= g.b - prec().early) {
      const n = g.notes.find(x => x.p === note && !x.hit);
      if (n) {
        n.hit = true;
        n.hitBeat = game.beat;
        game.held.set(note, n);
        game.hits++;
        flash(note, 'good');
        if (judgeDyn(n, note, vel)) burst(note);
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

  // Precies: een noot van een tel of langer moet je lang genoeg vasthouden, anders telt hij maar half.
  function checkHold(n, note) {
    const need = prec().hold;
    if (!need || n.d < 1 || game.finished || !game.running) return;
    const held = game.beat - Math.max(n.hitBeat, n.b - 0.25);
    if (held >= need * n.d - 1e-6) return;
    n.short = true;
    game.short++;
    popup(note, 'Te kort', PAL.ok);
    updateScore();
  }

  function judgeTempo(note, vel) {
    const win = prec().good * bps();
    let best = null;
    game.play.forEach(n => {
      if (n.hit || n.missed || n.p !== note) return;
      const d = game.beat - n.b;
      if (Math.abs(d) <= win && (!best || Math.abs(d) < Math.abs(best.d))) best = { n, d };
    });
    if (best) {
      const ms = best.d / bps() * 1000;
      best.n.hit = true;
      best.n.hitBeat = game.beat;
      game.held.set(note, best.n);
      best.n.offset = ms;
      game.offsets.push(ms);
      game.hits++;
      const perfect = Math.abs(ms) <= prec().perfect * 1000;
      if (perfect) game.perfect++; else game.good++;
      if (!best.n.dyn) popup(note, perfect ? 'Perfect!' : ms < 0 ? 'Goed · vroeg' : 'Goed · laat', perfect ? PAL.perfect : PAL.ok);
      else judgeDyn(best.n, note, vel);
      flash(note, 'good');
      if (perfect) burst(note);
      Sheet.markDirty();
      updateHint();
      updateScore();
      return;
    }
    if (game.beat < -EARLY_MAX) { flash(note, 'neutral'); return; }
    game.mistakes++;
    addError(game.beat);
    flash(note, 'bad');
    updateScore();
  }

  function update(dt) {
    if (!game || !game.running || game.paused || game.finished) return;
    if (game.ready) return;                       // wacht tot je op Start drukt
    if (game.countdown > 0) {                     // aftelklok in seconden
      const before = Math.ceil(game.countdown);
      game.countdown -= dt;
      if (game.countdown > 0 && Math.ceil(game.countdown) < before) Snd.click(false);
      updateCountIn();
      return;
    }
    // oefentijd: telt alleen als je de laatste 15 seconden een toets hebt aangeslagen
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

    // aftellen (tikken tijdens de voortelmaat)
    for (let k = Math.floor(game.beat) + 1; k <= Math.floor(nb); k++) {
      if (k < 0) Snd.click(((k % game.song.meter) + game.song.meter) % game.song.meter === 0);
    }

    // begeleiding
    while (game.ai < game.acc.length && game.acc[game.ai].b <= nb) {
      const e = game.acc[game.ai++];
      if (s.accOn || game.listen) e.p.forEach(p => game.active.push({ end: e.b + e.d, v: Snd.accNote(p, e.v, e.inst) }));
    }
    game.active = game.active.filter(a => {
      if (a.end <= nb) { a.v.stop(); return false; }
      return true;
    });

    // tempomodus: noten die voorbij zijn tellen als gemist
    if (game.mode === 'tempo') {
      const win = prec().good * bps();
      let changed = false;
      game.play.forEach(n => {
        if (!n.hit && !n.missed && nb - n.b > win) {
          n.missed = true;
          game.missed++;
          addError(n.b);
          popup(n.p, 'Gemist', PAL.missed);
          changed = true;
        }
      });
      if (changed) { Sheet.markDirty(); updateHint(); updateScore(); }
    }

    game.beat = nb;
    updateSkip();
    $('#progress-fill').style.width = Math.max(0, Math.min(100, (nb / game.endBeat) * 100)) + '%';
    updateCountIn();
    const done = game.mode === 'wait' ? !g && nb >= game.endBeat : nb >= game.endBeat + 0.25;
    if (done) finish();
  }

  /* Doorspoelen: komt er lang niets voor jou (meer dan 2 maten), dan kun je doorspoelen
     naar één maat vóór je volgende noot, zodat je rustig weer kunt instappen. */
  const SKIP_MEASURES = 2;
  function skipTarget() {
    if (!game || game.listen || game.finished || game.ready || game.paused || game.countdown > 0 || game.beat < 0) return null;
    let next;
    if (game.mode === 'wait') next = game.groups[game.gi] && game.groups[game.gi].b;
    else { const n = game.play.find(x => !x.hit && !x.missed && x.b > game.beat); next = n && n.b; }
    if (next == null) return null;
    const meter = game.song.meter;
    if (next - game.beat <= SKIP_MEASURES * meter) return null;
    const target = (Math.floor(next / meter + 1e-9) - 1) * meter;
    return target > game.beat + 0.5 ? target : null;
  }
  let skipShown = null;
  function updateSkip() {
    const t = skipTarget();
    if (t === skipShown) return;
    skipShown = t;
    $('#skip').classList.toggle('hidden', t === null);
    if (t !== null) $('#skip-to').textContent = 'verder vanaf maat ' + (t / game.song.meter + 1 + (game.song.snippetStart || 0));
  }
  function skipAhead() {
    const t = skipTarget();
    if (t === null) return;
    while (game.ai < game.acc.length && game.acc[game.ai].b < t) game.ai++;   // overgeslagen begeleiding niet naspelen
    game.active.forEach(a => a.v.stop());
    game.active = [];
    game.beat = t;
    game.waiting = false;
    Sheet.markDirty();
    updateSkip();
  }
  $('#skip').onclick = () => { skipAhead(); $('#skip').blur(); };

  function handHint() {
    if (game.listen) return 'Luister en kijk mee';
    const first = game.play[0];
    const hand = game.hands === 'L' ? 'Linkerhand' : game.hands === 'B' ? 'Beide handen' : 'Rechterhand';
    if (!first) return hand + ' klaar';
    return hand + ' klaar · eerste noot ' + Songs.midiName(first.p, false, game.song.flats) + (first.f ? ' (vinger ' + first.f + ')' : '');
  }
  // Eerst de aftelklok (seconden), dan één maat voortellen op tempo (grote cijfers).
  function updateCountIn() {
    const el = $('#countin');
    el.classList.remove('clock');
    if (game.paused || game.ready) {
      el.classList.add('hidden');
    } else if (game.countdown > 0) {
      el.classList.remove('hidden');
      el.classList.add('clock');
      el.firstElementChild.textContent = Math.ceil(game.countdown);
      el.lastElementChild.textContent = handHint();
    } else if (game.beat < 0) {
      const m = game.song.meter;
      const n = Math.min(Math.ceil(m - 1e-9), Math.floor(m + game.beat + 1e-9) + 1);   // hele tellen, ook bij 5/8 of 7/8
      el.classList.toggle('hidden', n < 1);
      el.firstElementChild.textContent = Math.max(1, n);
      el.lastElementChild.textContent = game.listen ? 'Luister mee!' : 'Tel mee… en spelen!';
    } else {
      el.classList.add('hidden');
    }
  }

  // Klaar-scherm → aftelklok → één maat aftellen → spelen
  function startCountdown(secs) {
    if (!game) return;
    Snd.init();
    game.ready = false;
    game.countdown = secs != null ? secs : +store.settings.countdown || 3;
    $('#ready-overlay').classList.add('hidden');
    updateCountIn();
  }
  $('#btn-ready').onclick = () => startCountdown();
  $('#ready-mode').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !game || !game.ready || b.dataset.v === game.mode) return;
    startSong(game.baseSong, Object.assign({}, game.opts, { mode: b.dataset.v }));
  });

  function stopAccompaniment() {
    if (game) { game.active.forEach(a => a.v.stop()); game.active = []; }
  }

  const ICON = {
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>'
  };
  $('#btn-pause').innerHTML = ICON.pause;

  function togglePause(force) {
    if (!game || game.finished) return;
    game.paused = typeof force === 'boolean' ? force : !game.paused;
    if (game.paused) stopAccompaniment();
    else if (!game.ready) game.countdown = Math.max(game.countdown, 3);   // even klaarzetten na de pauze
    updateCountIn();
    $('#pause-overlay').classList.toggle('hidden', !game.paused);
    $('#btn-pause').innerHTML = game.paused ? ICON.play : ICON.pause;
    updateSkip();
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
    if (game && game.listen) { $('#hint').innerHTML = '🎧 Luister en kijk mee…'; return; }
    const list = game ? nextNotes() : [];
    if (!list.length) { $('#hint').innerHTML = 'Bijna klaar…'; return; }
    $('#hint').innerHTML = 'Speel ' + list.map(n =>
      `<b class="h${n.hand}">${Songs.midiName(n.p, false, game.song.flats)}</b>` +
      (n.f ? ` <span class="finger">${game.hands === 'B' ? handWord(n.hand) + ' ' : ''}vinger ${n.f}</span>` : '')
    ).join(' + ');
  }
  // Punten die je tot nu toe in dit liedje verdient (sterren en bonussen komen er aan het eind bij).
  function livePoints() {
    let pts = Rewards.notePoints(game);
    if ((store.settings.precision || 'normal') === 'strict') pts = Math.round(pts * 1.5);
    return pts;
  }
  function showLivePoints() {
    if (!game || game.listen) return;
    const v = livePoints();
    if (v === game.shownPts) return;
    const el = $('#sc-pts');
    el.textContent = v;
    if (v > (game.shownPts || 0)) { el.parentElement.classList.remove('bump'); void el.offsetWidth; el.parentElement.classList.add('bump'); }
    game.shownPts = v;
  }
  function updateScore() {
    showLivePoints();
    $('#sc-hits').textContent = game.mode === 'tempo' ? game.perfect : game.hits;
    $('#sc-good').textContent = game.good;
    $('#sc-miss').textContent = game.mistakes + game.missed;
  }

  function finish() {
    game.finished = true;
    game.running = false;
    updateSkip();
    const thisGame = game;
    setTimeout(() => { if (game === thisGame) stopAccompaniment(); }, 900);
    $('#res-again').textContent = game.listen ? 'Nog een keer luisteren' : 'Opnieuw';

    if (game.listen) {
      $('#res-title').textContent = 'Klaar met luisteren!';
      $('#res-stars').innerHTML = '<i class="on" style="animation-delay:.1s">🎧</i>';
      $('#res-stats').innerHTML = '';
      $('#res-note').textContent = 'Zo klinkt het. Probeer het nu zelf!';
      $('#res-reward').innerHTML = '';
      $('#res-lock').textContent = '';
      const nx = nextAction();
      $('#res-next').style.display = '';
      $('#res-next').textContent = nx.label;
      setTimeout(() => { if (game === thisGame) showResult(); }, 600);
      return;
    }

    let stars, score, stats, note;
    if (game.mode === 'wait') {
      const total = game.hits + game.mistakes;
      score = total ? Math.max(0, game.hits - 0.5 * game.short - 0.5 * game.dynMiss) / total : 1;
      const [s3, s2] = prec().stars;
      stars = score >= s3 ? 3 : score >= s2 ? 2 : 1;
      stats = [[game.hits, 'goede noten'], [game.mistakes, 'foutjes']];
      if (game.short) stats.push([game.short, 'te kort']);
      if (game.dynOk + game.dynMiss) stats.push([game.dynOk + '/' + (game.dynOk + game.dynMiss), 'zacht/hard goed']);
      stats.push([Math.round(score * 100) + '%', 'nauwkeurig']);
    } else {
      const n = game.play.length || 1;
      score = Math.max(0, Math.min(1, (game.perfect + 0.7 * game.good - 0.5 * game.short - 0.5 * game.dynMiss) / n - 0.02 * game.mistakes));
      stars = score >= 0.9 ? 3 : score >= 0.7 ? 2 : score >= 0.4 ? 1 : 0;
      stats = [[game.perfect, 'perfect'], [game.good, 'goed'], [game.missed, 'gemist'], [game.mistakes, 'foute toetsen']];
      if (game.short) stats.splice(3, 0, [game.short, 'te kort']);
      if (game.dynOk + game.dynMiss) stats.push([game.dynOk + '/' + (game.dynOk + game.dynMiss), 'zacht/hard goed']);
      if (game.offsets.length) {
        const avg = game.offsets.reduce((a, b) => a + b, 0) / game.offsets.length;
        note = Math.abs(avg) < 30 ? 'Je timing is precies goed!'
          : `Je speelde gemiddeld ${Math.round(Math.abs(avg))} ms te ${avg < 0 ? 'vroeg' : 'laat'}.`;
      }
    }

    const p = profile();
    let isRecord = false;
    const key = (game.song.partKey || game.song.id) + '|' + game.hands + '|' + game.mode;
    let reviewText = '', rewardHtml = '';
    let firstTime = false, buildDone = false;
    if (p) {
      p.best = p.best || {};
      p.stats = p.stats || {};
      ensureRewards(p);
      const firstToday = !(p.days || []).includes(dayStr(new Date()));
      if (game.ctx.type === 'review' || (game.song.isSnippet && !game.opts.part)) {
        reviewText = scheduleReview(p, score);
        p.reviewsDone = (p.reviewsDone || 0) + 1;
      } else {
        const prev = p.best[key];
        firstTime = !prev || !prev.stars;
        if (!prev || stars > prev.stars || (stars === prev.stars && score > prev.acc)) {
          p.best[key] = { stars, acc: score };
          isRecord = !!prev;
        }
        if (!game.song.isDrill) {
          const st = p.stats[game.song.id] = p.stats[game.song.id] || { plays: 0, errByMeasure: {} };
          st.plays++;
          Object.entries(game.errByMeasure).forEach(([m, c]) => { st.errByMeasure[m] = (st.errByMeasure[m] || 0) + c; });
        }
        if (game.buildKey) {
          const cur = game.tempoPct;
          const nextPct = stars >= 2 ? Math.min(100, cur + BUILD_STEP) : cur;
          p.tempoBuild = p.tempoBuild || {};
          p.tempoBuild[game.buildKey] = nextPct;
          buildDone = cur >= 100 && stars >= 2;
          reviewText = stars < 2 ? `Volgende keer blijft het tempo ${cur}% – nog even oefenen.`
            : cur >= 100 ? 'Je speelt het al op vol tempo!'
            : `Volgende keer speel je het op ${nextPct}%.`;
        }
      }
      bumpStreak(p);

      // punten, niveau en prestaties
      const g = {
        mode: game.mode, hands: game.hands, view: game.view, stars, record: isRecord, firstTime,
        hits: game.hits, perfect: game.perfect, good: game.good, mistakes: game.mistakes, missed: game.missed,
        notes: game.mode === 'tempo' ? game.play.length : game.hits + game.mistakes,
        precision: store.settings.precision || 'normal', drill: !!game.song.isDrill, snippet: !!game.song.isSnippet,
        imported: !!game.baseSong.imported, buildDone
      };
      p.notesPlayed = (p.notesPlayed || 0) + Rewards.goodNotes(g);
      const xpBefore = p.xp;
      const beforeL = Rewards.levelOf(p.xp), before = beforeL.level;
      const pts = Rewards.points(g, firstToday);
      p.plays++;
      p.xp += pts.total;
      const fresh = checkAchievements(p, g);
      const after = Rewards.levelOf(p.xp).level;
      rewardHtml =
        `<div class="reward-pts">+<b data-count="${pts.total}">0</b> punten</div>` +
        `<div class="reward-parts">${pts.parts.filter(x => x[1]).map(([l, v]) => `${esc(l)} +${v}`).join(' · ')}</div>` +
        (after > before ? (() => { const L = Rewards.levelOf(p.xp);
          return `<div class="reward-up">🎉 Je bent nu niveau ${after}!` + (L.title !== beforeL.title ? ` Nieuwe titel: ${L.icon} ${L.title}` : '') + '</div>'; })() : '') +
        levelBar(p, after > before ? null : xpBefore) +
        (fresh.length ? `<div class="reward-ach"><b>${fresh.length === 1 ? 'Nieuwe prestatie!' : fresh.length + ' nieuwe prestaties!'}</b>` +
          fresh.slice(0, 4).map((a, i) => `<span class="ach-new" style="animation-delay:${0.9 + i * 0.25}s">${a.icon} ${esc(a.name)}</span>`).join('') +
          (fresh.length > 4 ? `<small>en nog ${fresh.length - 4} – kijk bij je prestaties</small>` : '') + '</div>' : '');
      save();
    }
    $('#res-reward').innerHTML = rewardHtml;
    animateReward();

    const titles = ['Nog even oefenen!', 'Goed geprobeerd!', 'Netjes gespeeld!', 'Super gedaan!'];
    $('#res-title').textContent = (isRecord ? 'Nieuw record! ' : '') + titles[stars];
    $('#res-stars').innerHTML = [0, 1, 2].map(i => `<i class="${i < stars ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.25}s">★</i>`).join('');
    $('#res-stats').innerHTML = stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    const worst = Object.entries(game.errByMeasure).sort((a, b) => b[1] - a[1])[0];
    const worstText = worst
      ? `Lastigste stukje: maat ${+worst[0] + 1} (${worst[1]} ${worst[1] === 1 ? 'foutje' : 'foutjes'}).`
      : 'Geen enkel foutje – knap!';
    const showWorst = !game.song.isSnippet && !game.song.isDrill;
    let lockText = '';
    if (game.ctx.type === 'lesson' && p) {
      const st = Lessons.units[game.ctx.ui].steps[game.ctx.si];
      if (stepStars(p, st) < STARS_TO_PASS && !nextAction()) lockText = 'Haal 3 sterren om de volgende stap te openen – probeer het nog een keer!';
    }
    if (game.ctx.type === 'plan' && p && stars < PLAN_PASS) lockText = 'Haal 2 sterren om de volgende stap te openen – probeer het nog een keer!';
    $('#res-note').textContent = (note ? note + ' ' : '') + (showWorst && game.ctx.type !== 'review' ? worstText + ' ' : '') + reviewText;
    $('#res-lock').textContent = lockText;
    const nx = nextAction();
    $('#res-next').style.display = nx ? '' : 'none';
    if (nx) $('#res-next').textContent = nx.label;
    if (store.settings.loop) { loopAgain(thisGame, stars); return; }
    setTimeout(() => { if (game === thisGame) showResult(); }, 600);
  }

  /* ---------------- Herhalen (loop) ----------------
   * Staat herhalen aan, dan begint het liedje (of stukje) na het einde meteen opnieuw, zonder eindscherm.
   * Sterren en punten tellen wel gewoon mee. */
  function syncLoopBtn() {
    const on = !!store.settings.loop;
    $('#btn-loop').classList.toggle('on', on);
    $('#btn-loop').setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  $('#btn-loop').onclick = () => {
    store.settings.loop = !store.settings.loop;
    save();
    syncLoopBtn();
    toast(store.settings.loop ? '🔁 Herhalen staat aan: na het einde begin je meteen opnieuw' : 'Herhalen staat uit');
    // stond het eindscherm al open, dan meteen weer beginnen
    if (store.settings.loop && game && game.finished && !$('#result-overlay').classList.contains('hidden')) {
      $('#result-overlay').classList.add('hidden');
      loopAgain(game, null);
    }
  };
  syncLoopBtn();
  // Letters boven de noten in de bladmuziek (staat standaard aan).
  function syncLetters() {
    const on = store.settings.letters !== false;
    Sheet.setLetters(on);
    ['#btn-letters', '#view-letters'].forEach(id => {
      $(id).classList.toggle('on', on);
      $(id).setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function toggleLetters() {
    store.settings.letters = store.settings.letters === false;
    save();
    syncLetters();
    toast(store.settings.letters ? 'De letters staan boven de noten' : 'Letters uit: lees de noten zelf');
    if ($('#screen-view').classList.contains('active')) renderView();
    if (game && game.view === 'sheet') Sheet.update(game.beat || 0);
  }
  $('#btn-letters').onclick = toggleLetters;
  $('#view-letters').onclick = toggleLetters;
  syncLetters();
  function loopAgain(prev, stars) {
    const round = (prev.loopRound || 1) + 1;
    if (stars != null) toast(`${'★'.repeat(stars) || 'Nog even oefenen'} · ronde ${round} komt eraan 🔁`);
    setTimeout(() => {
      if (game !== prev) return;
      if (!store.settings.loop) { showResult(); return; }
      startSong(prev.baseSong, prev.opts);
      game.loopRound = round;
      $('#play-mode').textContent += ' · 🔁 ronde ' + round;
      startCountdown(0);
    }, 1400);
  }

  /* ---------------- Bediening ---------------- */
  function leavePlay() {
    bankPractice();
    const tab = backTab();
    if (tab === 'path') scrollPathOnce = true;
    if (game) { game.running = false; stopAccompaniment(); }
    game = null;
    $('#tempo').disabled = false;
    $('#tempo-val').textContent = store.settings.tempo + '%';
    openHome(tab || undefined);
  }
  $('#btn-back').onclick = leavePlay;
  $('#btn-pause').onclick = () => togglePause();
  $('#btn-resume').onclick = () => togglePause(false);
  $('#btn-restart').onclick = () => game && startSong(game.baseSong, game.opts);
  $('#res-again').onclick = () => startSong(game.baseSong, game.opts);
  $('#res-songs').onclick = leavePlay;
  $('#res-next').onclick = () => { const nx = nextAction(); if (nx) nx.go(); };

  // Wat doet de knop "Volgende" op het eindscherm?
  function nextAction() {
    if (!game) return null;
    const c = game.ctx;
    if (game.listen) return { label: 'Zelf spelen ▶', go: () => startSong(game.baseSong, Object.assign({}, game.opts, { listen: false })) };
    if (c.type === 'plan') {
      const { rows } = planState(profile(), game.baseSong);
      const cur = rows[c.idx];
      if (cur && cur.stars < PLAN_PASS) return null;
      const nx = rows.find(r => r.idx > c.idx && r.open && !r.st.same);
      if (!nx) return null;
      return { label: 'Volgende stap →', go: () => startPlanStep(game.baseSong, nx.idx) };
    }
    if (game.opts.part) {
      const parts = partsOf(game.baseSong);
      const i = parts.findIndex(pt => pt.m0 === game.opts.part.m0);
      if (i >= 0 && i < parts.length - 1) return { label: 'Volgend stukje →', go: () => startSong(game.baseSong, Object.assign({}, game.opts, { part: parts[i + 1] })) };
      return { label: 'Hele liedje ▶', go: () => startSong(game.baseSong, Object.assign({}, game.opts, { part: null })) };
    }
    if (c.type === 'lesson') {
      const u = Lessons.units[c.ui];
      const ni = c.si + 1 < u.steps.length ? [c.ui, c.si + 1] : c.ui + 1 < Lessons.units.length ? [c.ui + 1, 0] : null;
      if (!ni || !stepUnlocked(profile(), ni[0], ni[1])) return null;
      return { label: ni[1] === 0 ? 'Volgende les →' : 'Volgende stap →', go: () => startStep(ni[0], ni[1]) };
    }
    if (c.type === 'review') {
      if (c.i + 1 < reviewQueue.length) return { label: 'Volgend stukje →', go: () => playReview(c.i + 1) };
      return null;
    }
    const list = allSongs();
    const i = list.findIndex(x => x.id === game.song.id);
    if (i < 0 || i >= list.length - 1) return null;
    return { label: 'Volgende liedje →', go: () => startSong(list[i + 1], freeOpts()) };
  }

  function bindSettings() {
    const s = store.settings;
    const tempo = $('#tempo'), accOn = $('#acc-on'), accVol = $('#acc-vol');
    tempo.value = s.tempo; accOn.checked = s.accOn; accVol.value = s.accVol;
    $('#tempo-val').textContent = s.tempo + '%';
    tempo.oninput = () => { s.tempo = +tempo.value; $('#tempo-val').textContent = s.tempo + '%'; save(); };
    accOn.onchange = () => { s.accOn = accOn.checked; if (!s.accOn && !(game && game.listen)) stopAccompaniment(); save(); };
    accVol.oninput = () => { s.accVol = +accVol.value; Snd.init(); Snd.setVolume('acc', s.accVol / 100); save(); };
  }
  bindSettings();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && game.running && !game.finished) togglePause(true);
  });

  /* ---------------- Weergave (canvas) ---------------- */
  const cv = $('#stage');
  const cx = cv.getContext('2d');
  let W = 0, H = 0;
  const kb = { low: 48, high: 84, baseLow: 48, baseHigh: 84, keys: {}, whiteW: 0, top: 0, h: 0 };
  const isBlack = m => [1, 3, 6, 8, 10].includes(m % 12);
  const SHEET_GAP = 46;   // strook tussen bladmuziek en toetsenbord voor de feedback

  Sheet.attach($('#sheet'));
  // Bladmuziek is (later) geladen: knoppen voor bladmuziek aanzetten.
  document.addEventListener('pianopret:vex', () => {
    document.querySelectorAll('button[data-v="sheet"]').forEach(b => { b.disabled = false; });
    if (setupSong && !$('#setup').classList.contains('hidden')) renderSetup();
  });

  let lite = false;   // eenvoudiger tekenen op een trager apparaat
  function layout() {
    const r = cv.parentElement.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // Scherpte: hooguit 2× (iPad/retina); loopt het beeld traag, dan 1× zodat het soepel blijft.
    const dpr = lite ? 1 : Math.min(2, window.devicePixelRatio || 1);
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

  // Op een heel breed scherm: eerst extra octaven tonen (tot 61 toetsen, C2–C7),
  // en zijn de toetsen dan nog te breed, dan blijven ze even breed en staat het toetsenbord in het midden.
  const KEY_MAX_W = 90, KB_MIN = 36, KB_MAX = 96;
  const countWhites = (lo, hi) => { let n = 0; for (let m = lo; m <= hi; m++) if (!isBlack(m)) n++; return n; };
  function buildKeys() {
    kb.low = kb.baseLow; kb.high = kb.baseHigh;
    for (let flip = 0; W / countWhites(kb.low, kb.high) > KEY_MAX_W; flip++) {
      if (flip % 2 === 0 && kb.low - 12 >= KB_MIN) kb.low -= 12;
      else if (kb.high + 12 <= KB_MAX) kb.high += 12;
      else if (kb.low - 12 >= KB_MIN) kb.low -= 12;
      else break;
    }
    const whites = countWhites(kb.low, kb.high);
    kb.whiteW = Math.min(KEY_MAX_W, W / whites);
    const x0 = (W - kb.whiteW * whites) / 2;
    kb.h = Math.min(200, Math.max(110, H * 0.27));
    kb.top = H - kb.h;
    kb.keys = {};
    let wi = 0;
    for (let m = kb.low; m <= kb.high; m++) {
      if (!isBlack(m)) { kb.keys[m] = { x: x0 + wi * kb.whiteW, w: kb.whiteW, black: false }; wi++; }
      else { const bw = kb.whiteW * 0.6; kb.keys[m] = { x: x0 + wi * kb.whiteW - bw / 2, w: bw, black: true }; }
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

  /* Kleuren van het ontwerp (css: --cv-, --r- en --l-variabelen). */
  let PAL = null;
  function readPalette() {
    const cs = getComputedStyle(document.documentElement);
    const v = n => cs.getPropertyValue(n).trim();
    const hand = h => ({ base: v(`--${h}-base`), black: v(`--${h}-black`), target: v(`--${h}-target`), glow: v(`--${h}-glow`),
      key: v(`--${h}-key`), bkey: v(`--${h}-bkey`), dot: v(`--${h}-dot`) });
    PAL = {
      font: v('--cv-font') || 'system-ui, sans-serif',
      laneTop: v('--cv-lane-top'), laneBottom: v('--cv-lane-bottom'), laneBlack: v('--cv-lane-black'), octave: v('--cv-octave'),
      measure: v('--cv-measure'), label: v('--cv-label'), hitline: v('--cv-hitline'), hitlineWait: v('--cv-hitline-wait'),
      other: v('--cv-other'), hit: v('--cv-hit'), miss: v('--cv-miss'), noteText: v('--cv-note-text'), fingerBg: v('--cv-finger-bg'),
      targetLine: v('--cv-target-line'), kbBg: v('--cv-kb-bg'), felt: v('--cv-felt'),
      white: v('--cv-white'), whiteShade: v('--cv-white-shade'), black: v('--cv-black'), blackLip: v('--cv-black-lip'),
      pressed: v('--cv-pressed'), pressedBlack: v('--cv-pressed-black'), good: v('--cv-good'), bad: v('--cv-bad'),
      cLabel: v('--cv-c-label'), c4Label: v('--cv-c4-label'),
      spark1: v('--cv-spark1'), spark2: v('--cv-spark2'), perfect: v('--cv-perfect'), ok: v('--cv-ok'), missed: v('--cv-missed'),
      R: hand('r'), L: hand('l')
    };
  }
  // "#rrggbb" met doorzichtigheid
  function alpha(hex, a) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  readPalette();
  document.addEventListener('pianopret:theme', () => { readPalette(); Sheet.markDirty(); });
  const modeBtn = $('#mode-toggle');
  const syncModeBtn = () => { modeBtn.title = window.PianoTheme.dark() ? 'Lichte modus' : 'Donkere modus'; };
  modeBtn.onclick = () => { window.PianoTheme.setMode(window.PianoTheme.dark() ? 'light' : 'dark'); syncModeBtn(); };
  syncModeBtn();
  const handPal = h => PAL[h === 'L' ? 'L' : 'R'];
  const font = (weight, size) => `${weight} ${size}px ${PAL.font}`;

  function draw(now, dt) {
    if (!game || !W) return;
    const hitY = kb.top;
    const ppb = hitY / VISIBLE_BEATS;
    const beat = game.beat;
    const meter = game.song.meter;
    const next = game.listen
      ? game.notes.filter(n => n.b <= game.beat + 1e-6 && game.beat < n.b + n.d - 0.05)
      : nextNotes().filter(n => !n.hideHint);
    const targets = new Map(next.map(n => [n.p, n]));
    const pulse = game.waiting ? 0.5 + 0.5 * Math.sin(now / 180) : 0.6;

    // achtergrond
    const bg = cx.createLinearGradient(0, 0, 0, hitY);
    bg.addColorStop(0, PAL.laneTop);
    bg.addColorStop(1, PAL.laneBottom);
    cx.fillStyle = bg;
    cx.fillRect(0, 0, W, hitY);

    if (game.view === 'notes') drawLane(now, hitY, ppb, beat, meter, targets);
    else {
      Sheet.update(beat);
      if (Sheet.failed()) {           // bladmuziek lukt niet voor dit liedje: verder met vallende noten
        game.view = 'notes';
        $('#sheet').classList.add('hidden');
        showNotice('De bladmuziek van dit liedje kon niet getekend worden. Je speelt verder met vallende noten.');
      }
    }

    // raaklijn (met een zachte gloed als het liedje op je wacht)
    if (game.waiting) {
      const gl = cx.createLinearGradient(0, hitY - 28, 0, hitY);
      gl.addColorStop(0, alpha(PAL.hitlineWait, 0));
      gl.addColorStop(1, alpha(PAL.hitlineWait, 0.12 + 0.18 * pulse));
      cx.fillStyle = gl;
      cx.fillRect(0, hitY - 28, W, 28);
    }
    cx.fillStyle = game.waiting ? PAL.hitlineWait : PAL.hitline;
    cx.fillRect(0, hitY - 2, W, 3);

    // vonkjes
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt;
      if (p.t >= p.life) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt;
      cx.globalAlpha = 1 - p.t / p.life;
      cx.fillStyle = i % 3 ? PAL.spark1 : PAL.spark2;
      cx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    // tekstjes (Perfect!, Gemist …)
    cx.font = font(900, 16);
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
    // banen voor zwarte toetsen, en een dun lijntje bij elke C (octaaf)
    for (let m = kb.low; m <= kb.high; m++) {
      const k = kb.keys[m];
      if (k.black) { cx.fillStyle = PAL.laneBlack; cx.fillRect(k.x, 0, k.w, hitY); }
      else if (m % 12 === 0 && m > kb.low) { cx.fillStyle = PAL.octave; cx.fillRect(Math.round(k.x), 0, 1, hitY); }
    }
    // doellicht in de baan van de volgende noot
    targets.forEach(n => {
      const k = kb.keys[n.p];
      if (!k) return;
      const c = handPal(n.hand);
      const lg = cx.createLinearGradient(0, hitY - 170, 0, hitY);
      lg.addColorStop(0, alpha(c.glow, 0));
      lg.addColorStop(1, alpha(c.glow, 0.3));
      cx.fillStyle = lg;
      cx.fillRect(k.x, hitY - 170, k.w, 170);
    });

    // maatstrepen
    cx.font = font(700, 12);
    cx.textAlign = 'left';
    cx.textBaseline = 'alphabetic';
    for (let mi = Math.max(0, Math.floor(beat / meter)); mi * meter <= game.endBeat; mi++) {
      const y = hitY - (mi * meter - beat) * ppb;
      if (y < 0) break;
      if (y > hitY) continue;
      cx.fillStyle = PAL.measure;
      cx.fillRect(0, y, W, 1);
      cx.fillStyle = PAL.label;
      cx.fillText('maat ' + (mi + 1 + (game.song.isSnippet ? game.song.snippetStart || 0 : 0)), 8, y - 5);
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
      const c = handPal(n.hand);
      const pad = k.black ? 1 : 3;
      const x = k.x + pad, w = k.w - pad * 2, y = yt + 2, h = n.d * ppb - 4;
      const isTarget = targets.get(n.p) === n;
      const other = !n.practice && !game.listen;
      let fill = k.black ? c.black : c.base;
      if (other) fill = PAL.other;
      else if (n.hit) fill = PAL.hit;
      else if (n.missed) fill = PAL.miss;
      else if (isTarget) fill = c.target;
      cx.save();
      if (isTarget) {
        // gloed als een paar doorschijnende randen (shadowBlur is op de iPad veel te zwaar)
        const pulse = game.waiting ? 0.5 + 0.5 * Math.sin(now / 180) : 1;
        const g = 4 + 6 * pulse;
        cx.fillStyle = c.glow;
        for (let i = 3; i >= 1; i--) {
          const e = g * i / 3;
          cx.globalAlpha = 0.22;
          roundRect(x - e, y - e, w + e * 2, h + e * 2, 8 + e);
          cx.fill();
        }
        cx.globalAlpha = 1;
      }
      roundRect(x, y, w, h, 8);
      cx.fillStyle = fill;
      cx.fill();
      cx.restore();
      if (!other && h > 14) {
        // glansje bovenop
        cx.fillStyle = 'rgba(255,255,255,0.16)';
        roundRect(x + 2, y + 2, w - 4, Math.min(12, h / 3), 6);
        cx.fill();
      }
      if (isTarget) {
        cx.lineWidth = 2;
        cx.strokeStyle = PAL.targetLine;
        roundRect(x, y, w, h, 8);
        cx.stroke();
      }
      // vinger en nootnaam
      // zacht of hard: bovenaan in de noot
      if (n.practice && n.dyn && h > 30) {
        cx.fillStyle = PAL.noteText;
        cx.font = font(900, w >= 40 ? 13 : 12);
        cx.textAlign = 'center';
        cx.textBaseline = 'top';
        cx.fillText(w >= 40 ? (n.dyn === 'p' ? 'zacht' : 'hard') : n.dyn, x + w / 2, y + 5);
      }
      if (n.practice && h > 24 && w > 16) {
        const r = Math.min(11, w / 2 - 2);
        const cyy = y + h - r - 5;
        if (n.f) {
          cx.fillStyle = PAL.fingerBg;
          cx.beginPath();
          cx.arc(x + w / 2, cyy, r, 0, Math.PI * 2);
          cx.fill();
          cx.fillStyle = fill;
          cx.font = font(900, Math.round(r * 1.3));
          cx.textAlign = 'center';
          cx.textBaseline = 'middle';
          cx.fillText(n.f, x + w / 2, cyy + 1);
        }
        if (h > 52) {
          cx.fillStyle = PAL.noteText;
          cx.font = font(800, 13);
          cx.textAlign = 'center';
          cx.textBaseline = 'alphabetic';
          cx.fillText(Songs.midiName(n.p, false, game.song.flats), x + w / 2, cyy - r - 6);
        }
      }
    });
    cx.restore();
  }

  function drawKeyboard(now, targets, pulse) {
    const top = kb.top, h = kb.h, felt = 4;
    const bh = h * 0.6;
    cx.fillStyle = PAL.kbBg;
    cx.fillRect(0, top, W, h);
    // witte en zwarte toetsen krijgen een beetje diepte
    const whiteGrad = cx.createLinearGradient(0, top, 0, top + h);
    whiteGrad.addColorStop(0, PAL.white);
    whiteGrad.addColorStop(0.78, PAL.white);
    whiteGrad.addColorStop(1, PAL.whiteShade);
    const blackGrad = cx.createLinearGradient(0, top, 0, top + bh);
    blackGrad.addColorStop(0, PAL.black);
    blackGrad.addColorStop(0.84, PAL.black);
    blackGrad.addColorStop(0.9, PAL.blackLip);
    blackGrad.addColorStop(1, PAL.black);
    const keyColor = (m, black) => {
      const fx = keyFx.get(m);
      if (fx && fx.until > now) return fx.type === 'good' ? PAL.good : fx.type === 'bad' ? PAL.bad : (black ? PAL.pressedBlack : PAL.pressed);
      if (down.has(m)) return black ? PAL.pressedBlack : PAL.pressed;
      const t = targets.get(m);
      if (t) {
        const c = handPal(t.hand);
        return black ? alpha(c.bkey, 0.7 + 0.3 * pulse) : alpha(c.key, 0.65 + 0.35 * pulse);
      }
      return black ? blackGrad : whiteGrad;
    };
    // witte toetsen
    for (let m = kb.low; m <= kb.high; m++) {
      const k = kb.keys[m];
      if (k.black) continue;
      roundRect(k.x + 1, top + felt, k.w - 2, h - felt - 2, 5);
      cx.fillStyle = keyColor(m, false);
      cx.fill();
      if (m % 12 === 0) {
        cx.fillStyle = m === 60 ? PAL.c4Label : PAL.cLabel;
        cx.font = font(m === 60 ? 900 : 700, 12);
        cx.textAlign = 'center';
        cx.textBaseline = 'alphabetic';
        cx.fillText(Songs.midiName(m, true), k.x + k.w / 2, top + h - 11);
      }
    }
    // viltstrook boven de toetsen
    cx.fillStyle = PAL.felt;
    cx.fillRect(0, top, W, felt);
    // zwarte toetsen
    for (let m = kb.low; m <= kb.high; m++) {
      const k = kb.keys[m];
      if (!k.black) continue;
      roundRect(k.x, top + felt - 1, k.w, bh - felt + 1, 4);
      cx.fillStyle = keyColor(m, true);
      cx.fill();
    }
    // vingernummer op de doeltoets
    targets.forEach(n => {
      if (!n.f) return;
      const k = kb.keys[n.p];
      if (!k) return;
      const cxp = k.x + k.w / 2;
      const cyp = k.black ? top + bh - 18 : top + h - 42;
      const r = Math.min(14, k.w / 2 - 3);
      cx.fillStyle = handPal(n.hand).dot;
      cx.beginPath();
      cx.arc(cxp, cyp, r, 0, Math.PI * 2);
      cx.fill();
      cx.fillStyle = '#fff';
      cx.font = font(900, Math.round(r * 1.25));
      cx.textAlign = 'center';
      cx.textBaseline = 'middle';
      cx.fillText(n.f, cxp, cyp + 1);
    });
  }

  let last = performance.now();
  // Een fout in één beeldje mag de app nooit laten vastlopen: de lus gaat altijd door.
  let loopErrors = 0;
  let slow = 0, last0 = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!$('#screen-play').classList.contains('active')) { slow = 0; return; }
    // Haalt het apparaat structureel minder dan ~35 beeldjes per seconde, teken dan minder scherp.
    if (!lite && dt > 0) {
      slow = (now - last0 > 28) ? slow + 1 : Math.max(0, slow - 2);
      if (slow > 90) { lite = true; layout(); }
    }
    last0 = now;
    try { update(dt); } catch (err) { reportLoopError(err); }
    try { draw(now, dt); } catch (err) { reportLoopError(err); }
  }
  function reportLoopError(err) {
    if (loopErrors++ < 3) console.error('Pianopret:', err);
    if (loopErrors === 1) showNotice('Er ging iets mis bij dit liedje. Het speelt zo goed mogelijk verder.');
  }
  function showNotice(text) {
    let el = $('#notice');
    if (!el) { el = document.createElement('div'); el.id = 'notice'; el.className = 'notice'; $('#screen-play .stage').appendChild(el); }
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(showNotice.t);
    showNotice.t = setTimeout(() => el.classList.add('hidden'), 6000);
  }
  requestAnimationFrame(loop);

  /* ---------------- Voorbeeldschermen (ontwerpen.html) ---------------- */
  function runDemo(what) {
    const ode = findSong('ode');
    const opts = view => ({ hands: 'B', mode: 'wait', view, ctx: { type: 'free' } });
    // tot de volgende noot doorlopen (het liedje wacht daar)
    const advance = () => {
      update(0.001);
      for (let i = 0; i < 4000 && game && !game.waiting && !game.finished; i++) update(0.05);
    };
    // de eerste groepjes noten goed spelen, eventueel met één foutje
    const playGroups = (count, wrongAt) => {
      startCountdown(0);
      for (let k = 0; k < count && game.gi < game.groups.length; k++) {
        advance();
        const g = game.groups[game.gi];
        if (!g) break;
        if (k === wrongAt) noteOn(g.notes[0].p + 1, 100, 'midi');
        g.notes.forEach(n => { noteOn(n.p, 100, 'midi'); noteOff(n.p); });
      }
      advance();
    };
    switch (what) {
      case 'profiles': renderProfiles(); show('screen-profiles'); break;
      case 'free': openHome('free'); break;
      case 'setup': openHome('free'); openSetup(ode); break;
      case 'ready': startSong(ode, opts('notes')); break;
      case 'play': startSong(ode, opts('notes')); playGroups(6); break;
      case 'sheet': startSong(ode, opts('sheet')); playGroups(9); break;
      case 'result': startSong(ode, opts('notes')); playGroups(Infinity, 9); break;
      default: openHome('path');
    }
  }

  /* ---------------- Synchroniseren tussen apparaten ---------------- */
  const Sync = window.PianoSync;
  function syncUi(state, msg) {
    const btn = $('#sync-btn');
    btn.classList.toggle('ok', state === 'ok');
    btn.classList.toggle('busy', state === 'busy');
    btn.classList.toggle('err', state === 'err');
    btn.title = msg || 'Voortgang synchroniseren';
    const linked = Sync.linked();
    $('#sync-off').classList.toggle('hidden', linked);
    $('#sync-on').classList.toggle('hidden', !linked);
    const last = Sync.lastSync();
    $('#sync-state').textContent = linked
      ? (last ? 'Gekoppeld. Laatst gesynchroniseerd: ' + new Date(last).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : 'Gekoppeld.')
        + ' Dit gebeurt vanzelf bij het opstarten en na het spelen.'
      : '';
    const m = $('#sync-msg');
    m.textContent = state === 'err' ? msg : (state === 'busy' ? 'Bezig…' : (msg || ''));
    m.classList.toggle('err', state === 'err');
  }
  // De samengevoegde voortgang overnemen. Bestaande profielen worden ter plekke bijgewerkt,
  // zodat een liedje dat net speelt gewoon in hetzelfde profiel blijft schrijven.
  function applyMerged(m) {
    if (m.idMap && m.idMap[store.current]) store.current = m.idMap[store.current];
    const old = {};
    store.profiles.forEach(p => { old[p.id] = p; });
    store.profiles = m.profiles.map(np => {
      const o = old[np.id];
      if (!o) return np;
      Object.keys(o).forEach(k => { if (!(k in np)) delete o[k]; });
      return Object.assign(o, np);
    });
    store.imported = m.imported;
    if (store.current && !profile()) store.current = null;
    localStorage.setItem(STORE_KEY, window.PianoSync.packStore(store));   // zonder opnieuw te synchroniseren
    const active = document.querySelector('.screen.active');
    if (active && active.id === 'screen-profiles') renderProfiles();
    else if (active && active.id === 'screen-songs') {
      const sc = $('#screen-songs'), top = sc.scrollTop;
      if (profile()) { openHome(); sc.scrollTop = top; } else { renderProfiles(); show('screen-profiles'); }
    }
  }
  function runSync(manual) {
    if (DEMO || !Sync.linked()) { syncUi(''); return Promise.resolve(); }
    syncUi('busy', 'Bezig met synchroniseren…');
    return Sync.syncNow(() => store, applyMerged)
      .then(() => syncUi('ok', manual ? 'Klaar! Alles is gelijk.' : 'Gesynchroniseerd'))
      .catch(err => {
        const offline = err instanceof TypeError;   // geen internet
        syncUi('err', offline ? 'Geen internet – probeert het later opnieuw.'
          : Sync.isFull(err) ? 'De opslag van deze browser is vol. Verwijder een eigen liedje dat je niet meer speelt en probeer het opnieuw.' : err.message);
      });
  }
  let syncTimer = null;
  window.scheduleSync = () => {
    if (!Sync.linked()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => runSync(false), 4000);
  };
  let lastAutoSync = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || DEMO || !Sync.linked() || Date.now() - lastAutoSync < 30000) return;
    lastAutoSync = Date.now();
    runSync(false);
  });
  $('#sync-btn').onclick = () => { syncUi(Sync.linked() ? '' : ''); $('#sync-msg').textContent = ''; $('#sync').classList.remove('hidden'); };
  $('#sync-close').onclick = () => $('#sync').classList.add('hidden');
  $('#sync-link').onclick = () => {
    const tok = $('#sync-token').value.trim();
    if (!tok) { syncUi('err', 'Plak eerst de code van GitHub.'); return; }
    syncUi('busy', 'Koppelen…');
    Sync.link(tok)
      .then(() => { $('#sync-token').value = ''; return runSync(true); })
      .catch(err => syncUi('err', err instanceof TypeError ? 'Geen internet.' : err.message));
  };
  $('#sync-now').onclick = () => runSync(true);
  $('#sync-unlink').onclick = () => {
    if (!confirm('Dit apparaat ontkoppelen? De voortgang hier blijft gewoon staan.')) return;
    Sync.unlink();
    syncUi('', 'Ontkoppeld.');
  };
  syncUi('');
  if (DEMO) $('#sync-btn').classList.add('hidden');

  /* ---------------- Start ---------------- */
  // als app te installeren en zonder internet te gebruiken (niet in de voorbeeldschermen)
  if (!DEMO && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* gewoon als website verder */ });
  }
  if (DEMO) runDemo(DEMO);
  else { renderProfiles(); show('screen-profiles'); lastAutoSync = Date.now(); runSync(false); }

  // Alleen voor testen in de console.
  window.__pianopret = { get game() { return game; }, noteOn, noteOff, go: () => { startCountdown(0); }, step: dt => update(dt), draw: () => draw(performance.now(), 0) };
})();
