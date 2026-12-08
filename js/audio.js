/* Pianopret – geluid (Web Audio).
 * Begeleiding en noten die je met muis of computertoetsenbord speelt klinken met
 * echte pianosamples (Salamander Grand Piano, CC-BY 3.0, via tonejs.github.io).
 * Zolang die nog laden – of als er geen internet is – speelt een eenvoudige synth.
 * Het echte keyboard maakt zelf geluid, dus die noten spelen we hier niet af.
 */
(function () {
  'use strict';

  let ctx = null, out, accBus, userBus, clickBus;
  const vol = { acc: 0.6, user: 0.7, click: 0.5 };

  const SAMPLE_BASE = 'https://tonejs.github.io/audio/salamander/';
  const SAMPLE_NAMES = ['A1', 'C2', 'Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4', 'A4',
                        'C5', 'Ds5', 'Fs5', 'A5', 'C6', 'Ds6', 'Fs6', 'A6', 'C7'];
  const samples = [];   // { midi, buffer }
  let loading = null;

  function sampleMidi(name) {
    const m = /^([A-G])(s?)(\d)$/.exec(name);
    const idx = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
    return (parseInt(m[3], 10) + 1) * 12 + idx + (m[2] ? 1 : 0);
  }

  function loadPiano() {
    if (loading) return loading;
    loading = Promise.all(SAMPLE_NAMES.map(name =>
      fetch(SAMPLE_BASE + name + '.mp3')
        .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(ab => ctx.decodeAudioData(ab))
        .then(buffer => { samples.push({ midi: sampleMidi(name), buffer }); })
    )).then(() => {
      samples.sort((a, b) => a.midi - b.midi);
      return true;
    }).catch(err => {
      console.warn('Pianosamples niet geladen, de synth wordt gebruikt.', err);
      samples.length = 0;
      return false;
    });
    return loading;
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(comp);
    accBus = ctx.createGain(); accBus.gain.value = vol.acc; accBus.connect(out);
    userBus = ctx.createGain(); userBus.gain.value = vol.user; userBus.connect(out);
    clickBus = ctx.createGain(); clickBus.gain.value = vol.click; clickBus.connect(out);
    try { ctx.onstatechange = () => log('geluid: ' + ctx.state); } catch (e) { /* niet overal */ }
  }

  function init() {
    if (!ctx) { build(); loadPiano(); }
    if (ctx.state !== 'running') wake(true);
  }

  /* Na het vergrendelen of de slaapstand van de iPad (of een telefoontje, of even een andere app)
   * blijft het geluid vaak stil. Soms zegt iOS dan zelfs dat het geluid "aan" staat terwijl er niets
   * klinkt. Daarom maken we na elke afwezigheid een nieuw geluidskanaal; de geladen klanken gaan mee.
   * Bij elke tik zetten we het geluid daarnaast nog eens aan (iOS wil dat soms tijdens een tik). */
  let stale = false, checkTimer = null, lastRenew = 0;
  const log = m => { if (window.ppLog) window.ppLog(m); };
  function renew(why) {
    if (!ctx || Date.now() - lastRenew < 1500) return;
    lastRenew = Date.now();
    log('nieuw geluidskanaal (' + why + ', was ' + ctx.state + ')');
    const old = ctx;
    build();
    noise = null;
    if (old.state !== 'closed') old.close().catch(() => {});
    stale = false;
    wake(false);
  }
  function wake(gesture) {
    if (!ctx) return;
    if (gesture && (stale || ctx.state === 'closed' || ctx.state === 'interrupted')) { renew('tik'); }
    if (gesture) unlock();
    if (ctx.state === 'running') { stale = false; return; }
    try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* straks opnieuw */ }
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => { if (ctx.state !== 'running') stale = true; }, 500);
  }
  // iOS zet het geluid pas echt aan als er tijdens een tik iets klinkt: een heel kort stil geluidje.
  function unlock() {
    try {
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) { /* niet erg */ }
  }
  // Weg geweest? Na terugkomen altijd een nieuw kanaal, en bij de eerstvolgende tik nog eens (voor de zekerheid).
  let wasAway = false;
  function back(why) { if (!wasAway) return; wasAway = false; renew(why); stale = true; }
  document.addEventListener('visibilitychange', () => { if (document.hidden) wasAway = true; else back('terug in de app'); });
  window.addEventListener('pagehide', () => { wasAway = true; });
  window.addEventListener('pageshow', () => back('pagina terug'));
  window.addEventListener('focus', () => wake(false));
  // Niet elke iPad-app meldt het vergrendelen. Een "gat" in de tijd (de app lag stil) telt dan ook.
  let tick = Date.now();
  setInterval(() => { const n = Date.now(); if (n - tick > 5000) { wasAway = true; back('slaapstand'); } tick = n; }, 1000);
  ['pointerdown', 'touchend', 'keydown', 'mousedown'].forEach(k =>
    document.addEventListener(k, () => wake(true), { capture: true, passive: true }));

  const freq = m => 440 * Math.pow(2, (m - 69) / 12);

  function voice(midi, velocity, bus) {
    if (!ctx) init();
    if (samples.length === SAMPLE_NAMES.length) return sampleVoice(midi, velocity, bus);
    return synthVoice(midi, velocity, bus);
  }

  function sampleVoice(midi, velocity, bus) {
    let s = samples[0];
    samples.forEach(x => { if (Math.abs(x.midi - midi) < Math.abs(s.midi - midi)) s = x; });
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.playbackRate.value = Math.pow(2, (midi - s.midi) / 12);
    const amp = ctx.createGain();
    amp.gain.value = 0.25 + 0.75 * velocity;
    src.connect(amp).connect(bus);
    src.start(t);
    let stopped = false;
    return {
      stop() {
        if (stopped) return;
        stopped = true;
        const t2 = ctx.currentTime;
        amp.gain.cancelScheduledValues(t2);
        amp.gain.setTargetAtTime(0, t2, 0.09);
        src.stop(t2 + 0.6);
      }
    };
  }

  function synthVoice(midi, velocity, bus) {
    const t = ctx.currentTime;
    const f = freq(midi);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(Math.min(9000, f * 9), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(f * 2.5, 400), t + 1.4);

    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
    const o3 = ctx.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = f; o3.detune.value = 4;
    const g2 = ctx.createGain(); g2.gain.value = 0.22;
    // Lage noten krijgen wat meer boventonen zodat ze ook op laptopspeakers hoorbaar zijn.
    const g3 = ctx.createGain(); g3.gain.value = midi < 52 ? 0.22 : 0.08;

    o1.connect(lp);
    o2.connect(g2).connect(lp);
    o3.connect(g3).connect(lp);
    lp.connect(amp).connect(bus);

    const peak = 0.32 * velocity;
    amp.gain.linearRampToValueAtTime(peak, t + 0.006);
    // Snel wegsterven naar een zachte "aangehouden" toon, zodat een akkoord blijft klinken als de app op jou wacht.
    amp.gain.setTargetAtTime(peak * 0.28, t + 0.01, 0.35);

    [o1, o2, o3].forEach(o => o.start(t));
    let stopped = false;
    return {
      stop() {
        if (stopped) return;
        stopped = true;
        const t2 = ctx.currentTime;
        if (amp.gain.cancelAndHoldAtTime) amp.gain.cancelAndHoldAtTime(t2);
        else { amp.gain.cancelScheduledValues(t2); amp.gain.setValueAtTime(amp.gain.value, t2); }
        amp.gain.setTargetAtTime(0, t2, 0.1);
        [o1, o2, o3].forEach(o => o.stop(t2 + 0.8));
      }
    };
  }

  /* ---------- andere instrumenten (FluidR3 GM, per noot een mp3) ---------- */
  const INST_BASE = 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/';
  const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const inst = {};   // programma → { samples: Map(midi → buffer), loading: Set }

  // Laadt elke derde halve toon binnen het bereik; tussenliggende noten worden een beetje verstemd.
  function loadInstrument(program, lo, hi) {
    if (!ctx) init();
    const name = window.PianoInstruments && window.PianoInstruments.GM[program];
    if (!name || program === 0) return Promise.resolve(true);
    const I = inst[program] = inst[program] || { samples: new Map(), loading: new Map() };
    const jobs = [];
    for (let m = Math.max(21, Math.floor((lo - 1) / 3) * 3); m <= Math.min(108, hi + 2); m += 3) {
      if (I.samples.has(m)) continue;
      if (!I.loading.has(m)) {
        const file = NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);
        I.loading.set(m, fetch(INST_BASE + name + '-mp3/' + file + '.mp3')
          .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
          .then(ab => ctx.decodeAudioData(ab))
          .then(buf => { I.samples.set(m, buf); })
          .catch(err => { console.warn('Klank niet geladen:', name, file, err); }));
      }
      jobs.push(I.loading.get(m));
    }
    return Promise.all(jobs).then(() => I.samples.size > 0);
  }

  function instVoice(program, midi, velocity, bus) {
    const I = inst[program];
    if (!I || !I.samples.size) return voice(midi, velocity, bus);
    let best = null;
    I.samples.forEach((buf, m) => { if (best === null || Math.abs(m - midi) < Math.abs(best - midi)) best = m; });
    if (Math.abs(best - midi) > 6) return voice(midi, velocity, bus);
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = I.samples.get(best);
    src.playbackRate.value = Math.pow(2, (midi - best) / 12);
    const amp = ctx.createGain();
    const peak = 0.2 + 0.8 * velocity;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.01);
    src.connect(amp).connect(bus);
    src.start(t);
    let stopped = false;
    return {
      stop() {
        if (stopped) return;
        stopped = true;
        const t2 = ctx.currentTime;
        amp.gain.cancelScheduledValues(t2);
        amp.gain.setValueAtTime(amp.gain.value, t2);
        amp.gain.setTargetAtTime(0, t2, 0.06);
        src.stop(t2 + 0.5);
      }
    };
  }

  /* ---------- drums (zelf gemaakt, werkt ook zonder internet) ---------- */
  let noise = null;
  function noiseBuf() {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noise;
  }
  function hit(bus, t, gain, decay, build) {
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + decay);
    amp.connect(bus);
    build(amp);
  }
  function noiseHit(bus, t, gain, decay, type, f, q) {
    hit(bus, t, gain, decay, amp => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf();
      const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; if (q) flt.Q.value = q;
      src.connect(flt).connect(amp); src.start(t); src.stop(t + decay + 0.05);
    });
  }
  function toneHit(bus, t, gain, decay, f0, f1, type) {
    hit(bus, t, gain, decay, amp => {
      const o = ctx.createOscillator(); o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.8);
      o.connect(amp); o.start(t); o.stop(t + decay + 0.05);
    });
  }
  const TOMS = { 41: 90, 43: 110, 45: 135, 47: 160, 48: 190, 50: 230 };
  function drum(note, velocity, bus) {
    if (!ctx) init();
    const t = ctx.currentTime, v = 0.3 + 0.7 * velocity;
    if (note === 35 || note === 36) toneHit(bus, t, 1.1 * v, 0.35, 140, 45);
    else if (note === 38 || note === 40) { noiseHit(bus, t, 0.55 * v, 0.18, 'highpass', 1200); toneHit(bus, t, 0.5 * v, 0.12, 220, 160, 'triangle'); }
    else if (note === 37) toneHit(bus, t, 0.5 * v, 0.05, 900, 700, 'square');
    else if (note === 39) [0, 0.012, 0.024].forEach(d => noiseHit(bus, t + d, 0.5 * v, 0.09, 'bandpass', 1400, 1.5));
    else if (TOMS[note]) toneHit(bus, t, 0.8 * v, 0.35, TOMS[note] * 1.5, TOMS[note]);
    else if (note === 42 || note === 44) noiseHit(bus, t, 0.3 * v, 0.05, 'highpass', 8000);
    else if (note === 46) noiseHit(bus, t, 0.3 * v, 0.35, 'highpass', 7000);
    else if (note === 49 || note === 52 || note === 55 || note === 57) noiseHit(bus, t, 0.4 * v, 1.3, 'highpass', 5000);
    else if (note === 51 || note === 53 || note === 59) { noiseHit(bus, t, 0.2 * v, 0.6, 'bandpass', 6000, 0.8); toneHit(bus, t, 0.08 * v, 0.6, 3200, 3000); }
    else if (note === 54 || note === 69 || note === 70) noiseHit(bus, t, 0.25 * v, 0.12, 'highpass', 6000);
    else if (note === 56) toneHit(bus, t, 0.3 * v, 0.15, 560, 540, 'square');
    else noiseHit(bus, t, 0.3 * v, 0.08, 'bandpass', 3000, 1);
    return { stop() {} };
  }

  function click(accent) {
    if (!ctx) init();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = accent ? 1600 : 1050;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(accent ? 0.5 : 0.32, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g).connect(clickBus);
    o.start(t);
    o.stop(t + 0.08);
  }

  function setVolume(which, v) {
    vol[which] = v;
    const bus = { acc: accBus, user: userBus, click: clickBus }[which];
    if (bus) bus.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
  }

  window.PianoAudio = {
    init,
    click,
    pianoReady: () => samples.length === SAMPLE_NAMES.length,
    setVolume,
    accNote: (midi, v, program) => program === 'drums' ? drum(midi, v, accBus)
      : program ? instVoice(program, midi, v, accBus) : voice(midi, v, accBus),
    loadInstrument,
    wake: () => wake(false),
    state: () => (ctx ? ctx.state : 'nog niet gestart'),
    userNote: (midi, v) => voice(midi, v, userBus)
  };
})();
