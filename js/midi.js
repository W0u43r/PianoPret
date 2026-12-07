/* Pianopret – MIDI-invoer via de Web MIDI API (Chrome en Edge). */
(function () {
  'use strict';

  let access = null;
  let statusCb = () => {};
  const noteCbs = [];

  function emit(type, note, vel) {
    noteCbs.forEach(cb => cb(type, note, vel));
  }

  function handle(e) {
    const [st, d1, d2] = e.data;
    const cmd = st & 0xf0;
    if (cmd === 0x90 && d2 > 0) emit('on', d1, d2);
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) emit('off', d1, 0);
  }

  function refresh() {
    if (!access) return;
    const inputs = Array.from(access.inputs.values()).filter(i => i.state !== 'disconnected');
    inputs.forEach(i => { i.onmidimessage = handle; });
    if (inputs.length) {
      statusCb({ ok: true, msg: inputs.map(i => i.name).join(', ') + ' verbonden' });
    } else {
      statusCb({ ok: false, msg: 'Geen keyboard gevonden' });
    }
  }

  async function init(onStatus) {
    if (onStatus) statusCb = onStatus;
    if (!navigator.requestMIDIAccess) {
      statusCb({ ok: false, msg: 'Deze browser kan geen MIDI – gebruik Chrome of Edge' });
      return;
    }
    try {
      access = await navigator.requestMIDIAccess();
      access.onstatechange = refresh;
      refresh();
    } catch (err) {
      statusCb({ ok: false, msg: 'Geen toegang tot MIDI (toestemming geweigerd?)' });
    }
  }

  window.PianoMidi = {
    init,
    onNote: cb => noteCbs.push(cb)
  };
})();
