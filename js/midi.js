/* Pianopret – MIDI-invoer via de Web MIDI API (Chrome en Edge; op de iPad via de app Web MIDI Browser).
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
  let poll = null;
  const log = m => { if (window.ppLog) window.ppLog(m); };
  log('midi.js versie 23');           // blijft zoeken zolang er geen keyboard is (niet elke browser meldt het insteken)

  // Lijst met invoer. Oudere MIDI-versies (o.a. in iPad-apps) geven inputs als functie of als lijst i.p.v. Map.
  function listInputs(a) {
    let ins = a.inputs;
    if (typeof ins === 'function') { try { ins = ins.call(a); } catch (e) { ins = []; } }
    if (!ins) return [];
    if (Array.isArray(ins)) return ins;
    if (typeof ins.values === 'function') return Array.from(ins.values());
    const out = [];
    if (typeof ins.forEach === 'function') ins.forEach(v => out.push(v));
    else Object.keys(ins).forEach(k => out.push(ins[k]));
    return out;
  }
  // De iPad-app zet de MIDI-functie soms pas iets later klaar: even wachten.
  async function waitForApi() {
    for (let i = 0; i < 20 && !navigator.requestMIDIAccess; i++) await new Promise(r => setTimeout(r, 150));
    return !!navigator.requestMIDIAccess;
  }

  function emit(type, note, vel) {
    noteCbs.forEach(cb => cb(type, note, vel));
  }

  function handle(e) {
    const d = e.data || [];
    const st = d[0], d1 = d[1], d2 = d[2];
    const cmd = st & 0xf0;
    if (cmd === 0x90 && d2 > 0) emit('on', d1, d2);
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) emit('off', d1, 0);
  }

  function unbindAll() {
    bound.forEach(i => { try { i.onmidimessage = null; } catch (e) { /* al weg */ } });
    bound.clear();
  }

  // Een verandering (keyboard erin/eruit) even laten bezinken en dan één keer verversen.
  // Nooit direct vanuit het bericht zelf: in sommige iPad-apps levert verversen weer een nieuw bericht op,
  // en dan bleef de app eindeloos rondgaan en liep hij vast.
  let stateTimer = null;
  function onState() {
    clearTimeout(stateTimer);
    stateTimer = setTimeout(() => {
      if (!access) return;
      const now = listInputs(access).filter(i => i && i.state !== 'disconnected').filter(isKeyboard);
      // alleen verversen als er echt iets veranderd is (een ander of nieuw keyboard)
      // op naam/id vergelijken: sommige iPad-apps geven elke keer nieuwe objecten voor hetzelfde keyboard
      if (keyOf(now) !== boundKey) refresh();
    }, 400);
  }
  let refreshing = false;
  let boundKey = '';
  const keyOf = list => list.map(i => i.id || i.name).sort().join('|');
  let burst = 0, burstT = 0;   // noodrem: nooit meer dan 5 keer verversen per seconde

  function refresh() {
    if (!access || refreshing) return;
    const t = Date.now();
    if (t - burstT > 1000) { burstT = t; burst = 0; }
    if (++burst > 5) return;
    refreshing = true;
    try { doRefresh(); } finally { refreshing = false; }
  }
  // Geen keyboards: verbindingen met andere Apple-apparaten (MacBook ↔ iPad via kabel, netwerk of Bluetooth)
  // en de interne Mac-bus. Die laten we weg, zodat alleen echte keyboards in de lijst staan.
  const NOT_A_KEYBOARD = /network|netwerk|session|sessie|idam|macbook|imac|mac mini|mac studio|mac pro|\bmac\b|ipad|iphone|ipod|iac|bus \d|driver/i;
  const isKeyboard = i => !NOT_A_KEYBOARD.test(String(i.name || '') + ' ' + String(i.manufacturer || ''));
  // Op welk apparaat draait de app? (iPadOS doet zich in Safari voor als Mac, maar heeft een touchscherm.)
  function deviceName() {
    const ua = navigator.userAgent || '';
    if (/iPad|MIDIWeb/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
    if (/iPhone|iPod/.test(ua)) return 'iPhone';
    if (/Macintosh|Mac OS X/.test(ua)) return 'MacBook';
    return 'deze computer';
  }
  function doRefresh() {
    unbindAll();
    const all = listInputs(access).filter(i => i && i.state !== 'disconnected');
    const inputs = all.filter(isKeyboard);
    if (inputs.length < all.length) log('overgeslagen (geen keyboard): ' + all.filter(i => !isKeyboard(i)).map(i => i.name).join(', '));
    boundKey = keyOf(inputs);
    // onmidimessage zetten opent de invoer vanzelf; zelf open() aanroepen is niet nodig
    inputs.forEach(i => {
      i.onmidimessage = handle;
      bound.add(i);
    });
    log('MIDI-invoer: ' + (inputs.map(i => i.name).join(', ') || 'geen'));
    if (inputs.length) {
      stopPoll();
      statusCb({ ok: true, msg: 'Verbonden met ' + deviceName(), detail: inputs.map(i => i.name || 'Keyboard').join(', ') });
    } else {
      statusCb({ ok: false, msg: 'Geen keyboard gevonden' });
      startPoll();
    }
  }

  function stopPoll() { if (poll) { clearInterval(poll); poll = null; } }
  function startPoll() {
    if (poll) return;
    let n = 0;
    poll = setInterval(() => { n++; if (n % 3 === 0) reconnect(); else refresh(); }, 2000);
  }

  async function connect() {
    if (!(await waitForApi())) {
      statusCb({ ok: false, msg: 'Deze browser kan geen MIDI – gebruik Chrome of Edge (iPad: Web MIDI Browser)' });
      return;
    }
    try {
      // In sommige iPad-apps komt er soms nooit antwoord: dan na 4 s gewoon opnieuw vragen.
      let fresh = null;
      for (let t = 1; !fresh && t <= (access ? 1 : 5); t++) {
        log('MIDI-toegang vragen (poging ' + t + ')');
        fresh = await Promise.race([
          navigator.requestMIDIAccess(),
          new Promise(r => setTimeout(() => r(null), 4000))
        ]);
        if (!fresh && !access) statusCb({ ok: false, msg: 'MIDI reageert niet, opnieuw proberen…' });
      }
      // Al eerder toegang gehad? Dan die gewoon blijven gebruiken.
      if (!fresh && access) { log('geen nieuw antwoord, oude MIDI-toegang blijft'); refresh(); return; }
      if (!fresh) { statusCb({ ok: false, msg: 'MIDI geeft geen antwoord – tik op Opnieuw zoeken' }); return; }
      log('MIDI-toegang gekregen');
      if (access && access !== fresh) access.onstatechange = null;
      access = fresh;
      try { access.onstatechange = onState; } catch (e) { /* niet overal */ }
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
