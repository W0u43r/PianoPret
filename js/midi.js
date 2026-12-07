/* Pianopret – MIDI-invoer via de Web MIDI API (Chrome en Edge).
 * Na slaapstand of als je even weg bent geweest, kan Chrome de verbinding kwijtraken zonder
 * dat te melden. Daarom vraagt de app bij terugkomen een nieuwe verbinding aan (reconnect).
 */
(function () {
  'use strict';

  let access = null;
  let statusCb = () => {};
  const noteCbs = [];
  const bound = new Set();   // invoer waar onze luisteraar op zit
  let busy = null;

  function emit(type, note, vel) {
    noteCbs.forEach(cb => cb(type, note, vel));
  }

  function handle(e) {
    const [st, d1, d2] = e.data;
    const cmd = st & 0xf0;
    if (cmd === 0x90 && d2 > 0) emit('on', d1, d2);
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) emit('off', d1, 0);
  }

  function unbindAll() {
    bound.forEach(i => { try { i.onmidimessage = null; } catch (e) { /* al weg */ } });
    bound.clear();
  }

  function refresh() {
    if (!access) return;
    unbindAll();
    const inputs = Array.from(access.inputs.values()).filter(i => i.state !== 'disconnected');
    inputs.forEach(i => {
      i.onmidimessage = handle;
      bound.add(i);
      if (i.open) i.open().catch(() => {});
    });
    if (inputs.length) {
      statusCb({ ok: true, msg: inputs.map(i => i.name).join(', ') + ' verbonden' });
    } else {
      statusCb({ ok: false, msg: 'Geen keyboard gevonden' });
    }
  }

  async function connect() {
    if (!navigator.requestMIDIAccess) {
      statusCb({ ok: false, msg: 'Deze browser kan geen MIDI – gebruik Chrome of Edge' });
      return;
    }
    try {
      const fresh = await navigator.requestMIDIAccess();
      if (access && access !== fresh) access.onstatechange = null;
      access = fresh;
      access.onstatechange = refresh;
      refresh();
    } catch (err) {
      statusCb({ ok: false, msg: 'Geen toegang tot MIDI (toestemming geweigerd?)' });
    }
  }

  function init(onStatus) {
    if (onStatus) statusCb = onStatus;
    return reconnect();
  }

  // Nieuwe verbinding; nooit twee tegelijk, en de oude luisteraars eerst eraf (anders dubbele noten).
  function reconnect() {
    if (busy) return busy;
    busy = connect().finally(() => { busy = null; });
    return busy;
  }

  window.PianoMidi = {
    init,
    reconnect,
    onNote: cb => noteCbs.push(cb)
  };
})();
