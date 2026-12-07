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

  function init() {
    if (!ctx) {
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
      loadPiano();
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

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
    accNote: (midi, v) => voice(midi, v, accBus),
    userNote: (midi, v) => voice(midi, v, userBus)
  };
})();
