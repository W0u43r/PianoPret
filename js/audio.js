/* Pianopret – geluid (Web Audio).
 * Een eenvoudige piano-achtige synth voor de begeleiding, de metronoom en
 * voor noten die je met muis of computertoetsenbord speelt. Het echte keyboard
 * maakt zelf geluid, dus die noten spelen we hier niet af.
 */
(function () {
  'use strict';

  let ctx = null, out, accBus, userBus, clickBus;
  const vol = { acc: 0.6, user: 0.7, click: 0.5 };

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
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  const freq = m => 440 * Math.pow(2, (m - 69) / 12);

  function voice(midi, velocity, bus) {
    if (!ctx) init();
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
    setVolume,
    accNote: (midi, v) => voice(midi, v, accBus),
    userNote: (midi, v) => voice(midi, v, userBus)
  };
})();
