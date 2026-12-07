/* Pianopret – eigen liedjes inlezen: MIDI (.mid) en MusicXML (.musicxml, .xml, .mxl).
 * Resultaat van parse(): { source, title, tempo, meter, tracks: [{ name, notes: [{p, b, d, f}], staff, inst }] }
 * inst = General MIDI-instrument (0–127) of 'drums'.
 * Tijd is in tellen (kwartnoten). buildSong() maakt er een speelbaar liedje van.
 */
(function () {
  'use strict';

  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const DUR_OK = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];   // lengtes die de bladmuziek netjes kan tonen
  const MAX_NOTES = 10000;
  const Inst = window.PianoInstruments;

  /* ---------------- ZIP (voor .mxl) ---------------- */
  async function inflateRaw(bytes) {
    if (!window.DecompressionStream) throw new Error('Deze browser kan geen .mxl uitpakken. Exporteer als .musicxml.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function unzip(buf) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Dit .mxl-bestand is geen geldig zip-bestand.');
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    const files = {};
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true);
      const csize = dv.getUint32(off + 20, true);
      const nlen = dv.getUint16(off + 28, true), xlen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true);
      files[dec.decode(u8.subarray(off + 46, off + 46 + nlen))] = { method, csize, lho };
      off += 46 + nlen + xlen + clen;
    }
    const read = async name => {
      const f = files[name];
      const start = f.lho + 30 + dv.getUint16(f.lho + 26, true) + dv.getUint16(f.lho + 28, true);
      const data = u8.subarray(start, start + f.csize);
      if (f.method === 0) return data;
      if (f.method === 8) return inflateRaw(data);
      throw new Error('Onbekende compressie in .mxl-bestand.');
    };
    return { names: Object.keys(files), read };
  }

  async function mxlToXml(buf) {
    const z = await unzip(buf);
    let root = null;
    if (z.names.includes('META-INF/container.xml')) {
      const c = new TextDecoder().decode(await z.read('META-INF/container.xml'));
      const m = /full-path="([^"]+)"/.exec(c);
      if (m && z.names.includes(m[1])) root = m[1];
    }
    if (!root) root = z.names.find(n => !n.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(n));
    if (!root) throw new Error('Geen bladmuziek gevonden in het .mxl-bestand.');
    return new TextDecoder().decode(await z.read(root));
  }

  /* ---------------- MIDI ---------------- */
  function parseMidi(buf) {
    const dv = new DataView(buf);
    let pos = 0;
    const u8 = () => dv.getUint8(pos++);
    const u16 = () => { const v = dv.getUint16(pos); pos += 2; return v; };
    const u32 = () => { const v = dv.getUint32(pos); pos += 4; return v; };
    const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(pos + i)); pos += n; return s; };
    const vlq = () => { let v = 0, b; do { b = u8(); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };

    if (str(4) !== 'MThd') throw new Error('Dit is geen MIDI-bestand.');
    const hlen = u32();
    u16();                           // formaat
    const ntracks = u16();
    const div = u16();
    pos = 8 + hlen;
    if (div & 0x8000) throw new Error('Dit MIDI-bestand gebruikt SMPTE-tijd; dat wordt niet ondersteund.');

    let tempo = null, meter = null;
    const tracks = [];
    for (let t = 0; t < ntracks && pos + 8 <= buf.byteLength; t++) {
      const id = str(4);
      const len = u32();
      const end = Math.min(pos + len, buf.byteLength);
      if (id !== 'MTrk') { pos = end; continue; }
      let tick = 0, status = 0, name = '';
      const open = {};
      const byCh = {};
      const prog = {};
      const close = (o, endTick) => {
        (byCh[o.ch] = byCh[o.ch] || []).push({ p: o.p, b: o.start / div, d: Math.max(1, endTick - o.start) / div, f: null });
      };
      while (pos < end) {
        tick += vlq();
        let b = u8();
        if (b === 0xff) {
          const type = u8();
          const l = vlq();
          if (type === 0x51 && tempo === null && l >= 3) {
            tempo = 60e6 / ((dv.getUint8(pos) << 16) | (dv.getUint8(pos + 1) << 8) | dv.getUint8(pos + 2));
          } else if (type === 0x58 && meter === null && l >= 2) {
            const num = dv.getUint8(pos), den = 1 << dv.getUint8(pos + 1);
            meter = num * 4 / den;
          } else if (type === 0x03 && !name) {
            for (let i = 0; i < l; i++) name += String.fromCharCode(dv.getUint8(pos + i));
          }
          pos += l;
          continue;
        }
        if (b === 0xf0 || b === 0xf7) { pos += vlq(); continue; }
        if (b < 0x80) { pos--; b = status; } else status = b;
        const cmd = b & 0xf0, ch = b & 0x0f;
        if (cmd === 0x90 || cmd === 0x80) {
          const p = u8(), v = u8();
          const key = ch * 128 + p;
          if (cmd === 0x90 && v > 0) {
            if (open[key]) close(open[key], tick);
            open[key] = { p, ch, start: tick };
          } else if (open[key]) {
            close(open[key], tick);
            delete open[key];
          }
        } else if (cmd === 0xc0) {
          const pr = u8();
          if (!(ch in prog)) prog[ch] = pr;
        } else if (cmd === 0xd0) pos += 1;
        else pos += 2;
      }
      Object.values(open).forEach(o => close(o, tick));
      pos = end;
      const chans = Object.keys(byCh);
      chans.forEach(ch => {
        const drums = +ch === 9;   // kanaal 10 = drums
        const label = (name.trim() || (drums ? 'Drums' : 'Spoor ' + (t + 1))) + (chans.length > 1 ? ' (kanaal ' + (+ch + 1) + ')' : '');
        const inst = drums ? 'drums' : ch in prog ? prog[ch] : Inst.guess(name);
        tracks.push({ name: label, inst, notes: byCh[ch].sort((a, b) => a.b - b.b) });
      });
    }
    if (!tracks.length) throw new Error('Er staan geen noten in dit MIDI-bestand.');
    return { source: 'midi', title: '', tempo: tempo || 120, meter: meter || 4, tracks };
  }

  /* ---------------- MusicXML ---------------- */
  function parseMusicXml(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Dit MusicXML-bestand kan niet gelezen worden.');
    if (!doc.querySelector('score-partwise')) throw new Error('Alleen "partwise" MusicXML wordt ondersteund (de standaard uit MuseScore).');
    const txt = (el, sel) => { const x = el.querySelector(sel); return x ? x.textContent.trim() : ''; };
    const title = txt(doc, 'work > work-title') || txt(doc, 'movement-title');
    const partNames = {}, partInst = {}, unpitched = {};
    doc.querySelectorAll('part-list > score-part').forEach(sp => {
      partNames[sp.id] = txt(sp, 'part-name') || sp.id;
      const mi = sp.querySelector('midi-instrument');
      if (mi) {
        const prg = parseInt(txt(mi, 'midi-program'), 10), chn = parseInt(txt(mi, 'midi-channel'), 10);
        if (chn === 10 || mi.querySelector('midi-unpitched')) partInst[sp.id] = 'drums';
        else if (prg >= 1 && prg <= 128) partInst[sp.id] = prg - 1;
      }
      sp.querySelectorAll('midi-instrument').forEach(m => {
        const u = parseInt(txt(m, 'midi-unpitched'), 10);
        if (u) unpitched[m.getAttribute('id')] = u - 1;
      });
    });
    // slagwerk zonder midi-gegevens: plek op de balk → drumgeluid
    const DRUM_AT = { E4: 36, F4: 36, G4: 41, A4: 43, B4: 45, C5: 38, D5: 47, E5: 48, F5: 50, G5: 42, A5: 49, B5: 51 };

    let tempo = null, meter = null, pickup = 0;
    const tracks = [];
    doc.querySelectorAll('score-partwise > part').forEach((part, pi) => {
      let divisions = 1, mStart = 0, isDrums = partInst[part.id] === 'drums';
      // transponerende instrumenten (trompet, sax, klarinet, gitaar, bas …): genoteerd ≠ klinkend
      const shift = {};   // per balk; '*' = alle balken
      const byStaff = {};
      const tied = {};
      part.querySelectorAll(':scope > measure').forEach((meas, mi) => {
        let cur = 0, maxCur = 0, lastStart = 0;
        for (const el of meas.children) {
          const tag = el.tagName;
          if (tag === 'attributes') {
            const d = el.querySelector('divisions');
            if (d) divisions = +d.textContent || 1;
            el.querySelectorAll(':scope > transpose').forEach(tr => {
              const semis = (parseInt(txt(tr, 'chromatic'), 10) || 0) + 12 * (parseInt(txt(tr, 'octave-change'), 10) || 0);
              shift[tr.getAttribute('number') || '*'] = semis;
            });
            const t = el.querySelector('time');
            if (t && meter === null) {
              const beats = parseFloat(txt(t, 'beats')), type = parseFloat(txt(t, 'beat-type'));
              if (beats && type) meter = beats * 4 / type;
            }
          } else if (tag === 'direction' || tag === 'sound') {
            const snd = tag === 'sound' ? el : el.querySelector('sound');
            if (snd && snd.getAttribute('tempo') && tempo === null) tempo = parseFloat(snd.getAttribute('tempo'));
          } else if (tag === 'backup') {
            cur -= +txt(el, 'duration') || 0;
          } else if (tag === 'forward') {
            cur += +txt(el, 'duration') || 0;
            maxCur = Math.max(maxCur, cur);
          } else if (tag === 'note') {
            if (el.querySelector(':scope > grace')) continue;
            const dur = +txt(el, ':scope > duration') || 0;
            const isChord = !!el.querySelector(':scope > chord');
            const start = isChord ? lastStart : cur;
            if (!isChord) { lastStart = cur; cur += dur; maxCur = Math.max(maxCur, cur); }
            if (el.querySelector(':scope > rest')) continue;
            const pitch = el.querySelector(':scope > pitch');
            const unp = el.querySelector(':scope > unpitched');
            let p;
            if (pitch) {
              const stf = txt(el, ':scope > staff') || '1';
              p = (parseInt(txt(pitch, 'octave'), 10) + 1) * 12 + STEP[txt(pitch, 'step')] + Math.round(parseFloat(txt(pitch, 'alter')) || 0) +
                (stf in shift ? shift[stf] : shift['*'] || 0);
            } else if (unp) {
              isDrums = true;
              const ins = el.querySelector(':scope > instrument');
              const id = ins && ins.getAttribute('id');
              p = id in unpitched ? unpitched[id] : DRUM_AT[txt(unp, 'display-step') + txt(unp, 'display-octave')] || 38;
            } else continue;
            const staff = parseInt(txt(el, ':scope > staff'), 10) || 1;
            const b = mStart + start / divisions, d = dur / divisions;
            const fing = el.querySelector('notations technical fingering');
            const f = fing ? parseInt(fing.textContent, 10) || null : null;
            const ties = Array.from(el.querySelectorAll(':scope > tie')).map(t => t.getAttribute('type'));
            const key = staff + '-' + p;
            if (ties.includes('stop') && tied[key]) {
              tied[key].d = b + d - tied[key].b;
              if (!ties.includes('start')) delete tied[key];
              continue;
            }
            const n = { p, b, d, f };
            (byStaff[staff] = byStaff[staff] || []).push(n);
            if (ties.includes('start')) tied[key] = n;
          }
        }
        let len = maxCur / divisions;
        const full = meter || 4;
        if (mi === 0 && pi === 0 && len > 0 && len < full - 1e-6) pickup = full - len;   // opmaat
        if (len <= 0) len = full;
        mStart += len;
      });
      const staves = Object.keys(byStaff).sort();
      staves.forEach(st => {
        const name = (partNames[part.id] || 'Partij ' + (pi + 1)) +
          (staves.length > 1 ? (st === staves[0] ? ' – bovenste balk' : ' – onderste balk') : '');
        const pname = partNames[part.id] || '';
        const inst = isDrums ? 'drums' : part.id in partInst ? partInst[part.id] : Inst.guess(pname);
        tracks.push({ name, staff: +st, part: pi, inst, notes: byStaff[st].sort((a, b) => a.b - b.b) });
      });
    });
    // een opmaat aanvullen tot een hele maat, zodat de maatstrepen goed vallen
    if (pickup) tracks.forEach(t => t.notes.forEach(n => { n.b += pickup; }));
    if (!tracks.some(t => t.notes.length)) throw new Error('Er staan geen noten in dit bestand.');
    return { source: 'musicxml', title, tempo: tempo || 100, meter: meter || 4, tracks: tracks.filter(t => t.notes.length) };
  }

  /* ---------------- Inlezen ---------------- */
  async function parse(buf, filename) {
    const ext = (filename.split('.').pop() || '').toLowerCase();
    let res;
    if (ext === 'mid' || ext === 'midi') res = parseMidi(buf);
    else if (ext === 'mxl') res = parseMusicXml(await mxlToXml(buf));
    else if (ext === 'musicxml' || ext === 'xml') res = parseMusicXml(new TextDecoder().decode(buf));
    else throw new Error('Kies een .mid-, .midi-, .mxl- of .musicxml-bestand.');
    if (!res.title) res.title = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    res.tempo = Math.max(30, Math.min(240, Math.round(res.tempo)));
    return res;
  }

  async function readFile(file) {
    if (file.size > 5 * 1024 * 1024) throw new Error('Dit bestand is te groot (meer dan 5 MB).');
    return parse(await file.arrayBuffer(), file.name);
  }

  // Voorstel: welke partij bij welke hand hoort.
  // R = rechterhand, L = linkerhand, S = splitsen bij de middelste C, A = begeleiding, X = niet gebruiken
  function defaultAssign(parsed) {
    const t = parsed.tracks;
    const avg = tr => tr.notes.reduce((s, n) => s + n.p, 0) / tr.notes.length;
    const melodic = t.map((tr, i) => i).filter(i => t[i].inst !== 'drums');
    if (!melodic.length) return t.map(() => 'A');
    if (melodic.length === 1) return t.map((tr, i) => (i === melodic[0] ? 'S' : 'A'));
    // piano met twee balken (MusicXML): boven = rechts, onder = links
    const piano = t.findIndex((tr, i) => tr.staff === 1 && t[i + 1] && t[i + 1].part === tr.part && t[i + 1].staff === 2 && tr.inst !== 'drums');
    if (piano >= 0) return t.map((tr, i) => (i === piano ? 'R' : i === piano + 1 ? 'L' : 'A'));
    // anders: de twee partijen met de meeste noten; de hoogste wordt rechts
    const order = melodic.slice().sort((a, b) => t[b].notes.length - t[a].notes.length);
    const [a, b] = order;
    const hi = avg(t[a]) >= avg(t[b]) ? a : b, lo = hi === a ? b : a;
    return t.map((tr, i) => (i === hi ? 'R' : i === lo ? 'L' : 'A'));
  }

  const snapDown = d => DUR_OK.find(x => x <= d + 1e-6) || 0.25;

  // opts: { title, tempo, assign: [...], inst: [...], simplify, quant }
  function buildSong(parsed, opts) {
    const q = opts.quant || 0.25;
    const meter = parsed.meter;
    const lists = { R: [], L: [], A: [] };
    const backing = [];   // begeleidingspartijen: { name, inst, vol }
    parsed.tracks.forEach((tr, i) => {
      const inst = opts.inst && opts.inst[i] != null ? opts.inst[i] : tr.inst != null ? tr.inst : 0;
      let a = opts.assign[i];
      if (a === 'X') return;
      if (inst === 'drums') a = 'A';            // drums speel je niet op de piano
      let g = -1;
      if (a === 'A') { g = backing.length; backing.push({ name: tr.name, inst, vol: 100 }); }
      tr.notes.forEach(n => {
        const hand = a === 'S' ? (n.p >= 60 ? 'R' : 'L') : a;
        const c = Object.assign({}, n);
        if (g >= 0) c.g = g;
        lists[hand].push(c);
      });
    });
    if (!lists.R.length && !lists.L.length) throw new Error('Kies minstens één partij voor de rechter- of linkerhand.');

    const notes = [];
    ['R', 'L'].forEach(hand => {
      const list = lists[hand];
      list.forEach(n => { n.b = Math.round(n.b / q) * q; n.d = Math.max(q, Math.round(n.d / q) * q); });
      // per starttijd groeperen, dubbele toonhoogtes eruit
      const groups = new Map();
      list.forEach(n => {
        const k = n.b.toFixed(4);
        const g = groups.get(k) || groups.set(k, []).get(k);
        if (!g.some(x => x.p === n.p)) g.push(n);
      });
      const starts = Array.from(groups.keys()).sort((a, b) => a - b);
      starts.forEach((k, gi) => {
        let g = groups.get(k);
        if (opts.simplify) g = [g.reduce((x, y) => (hand === 'R' ? (y.p > x.p ? y : x) : (y.p < x.p ? y : x)))];
        const b = +k;
        const next = gi + 1 < starts.length ? +starts[gi + 1] : Infinity;
        const mEnd = (Math.floor(b / meter + 1e-9) + 1) * meter;
        g.forEach(n => {
          const d = snapDown(Math.min(n.d, next - b, mEnd - b));
          notes.push({ p: n.p, b, d, f: n.f || null, hand });
        });
      });
    });
    lists.A.forEach(n => {
      notes.push({ p: n.p, b: Math.round(n.b / q) * q, d: Math.max(q, n.d), f: null, hand: 'A', g: n.g });
    });
    if (notes.length > MAX_NOTES) throw new Error('Dit liedje heeft te veel noten (' + notes.length + '). Kies minder partijen of vereenvoudig het.');
    notes.sort((a, b) => a.b - b.b || a.p - b.p);
    const end = notes.reduce((m, n) => Math.max(m, n.b + n.d), 0);
    return trimLead({
      id: 'imp-' + Date.now().toString(36),
      title: (opts.title || parsed.title || 'Eigen liedje').slice(0, 60),
      subtitle: 'Eigen liedje · ' + (parsed.source === 'midi' ? 'MIDI' : 'MusicXML'),
      level: 0,
      bpm: Math.max(30, Math.min(240, Math.round(opts.tempo || parsed.tempo))),
      meter,
      chords: null,
      notes,
      backing,
      endBeat: Math.max(meter, Math.ceil(end / meter - 1e-9) * meter),
      imported: true
    });
  }

  // Lege maten aan het begin weghalen (veel MIDI- en MusicXML-bestanden beginnen met een stille maat).
  // Alleen hele maten, zodat de maatstrepen goed blijven vallen. Een opmaat blijft dus staan.
  function trimLead(song) {
    if (!song.notes || !song.notes.length) return song;
    const first = song.notes.reduce((m, n) => Math.min(m, n.b), Infinity);
    const shift = Math.floor(first / song.meter + 1e-9) * song.meter;
    if (shift <= 0) return song;
    return Object.assign({}, song, {
      notes: song.notes.map(n => Object.assign({}, n, { b: n.b - shift })),
      endBeat: Math.max(song.meter, song.endBeat - shift),
      trimmed: (song.trimmed || 0) + shift / song.meter
    });
  }

  window.PianoImport = { parse, readFile, defaultAssign, buildSong, trimLead };
})();
