/* Pianopret – ingebouwde liedjes en begeleiding.
 *
 * Liedjesformaat (tijd in tellen):
 *   melody: "NOOT/DUUR/VINGER ..."  bv. "E4/1/3" = E4, 1 tel, vinger 3 (1 = duim, 5 = pink)
 *           "R/1" = rust van 1 tel. Een "|" (maatstreep) mag, wordt genegeerd.
 *   chords: één akkoord per maat, of ["G","C"] voor twee akkoorden in één maat.
 * Alle liedjes zijn publiek domein of zelf gecomponeerd.
 */
(function () {
  'use strict';

  const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  function noteToMidi(name) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    if (!m) throw new Error('Onbekende noot: ' + name);
    const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    return (parseInt(m[3], 10) + 1) * 12 + NOTE_INDEX[m[1]] + acc;
  }

  function midiName(midi, withOctave) {
    const n = NAMES[midi % 12];
    return withOctave ? n + (Math.floor(midi / 12) - 1) : n;
  }

  function parseMelody(str) {
    const out = [];
    let b = 0;
    str.split(/[\s|]+/).forEach(tok => {
      if (!tok) return;
      const [p, d, f] = tok.split('/');
      const dur = parseFloat(d);
      if (p !== 'R') out.push({ p: noteToMidi(p), b, d: dur, f: f ? parseInt(f, 10) : null, hand: 'R' });
      b += dur;
    });
    return out;
  }

  // Ligging van de akkoorden: links onder de melodie, bas een octaaf lager.
  const CHORDS = {
    C:  { bass: 'C2', fifth: 'G2', notes: ['C3', 'E3', 'G3'] },
    F:  { bass: 'F2', fifth: 'C2', notes: ['C3', 'F3', 'A3'] },
    G:  { bass: 'G2', fifth: 'D2', notes: ['B2', 'D3', 'G3'] },
    G7: { bass: 'G2', fifth: 'D2', notes: ['B2', 'F3', 'G3'] },
    Am: { bass: 'A2', fifth: 'E2', notes: ['C3', 'E3', 'A3'] },
    Dm: { bass: 'D2', fifth: 'A2', notes: ['D3', 'F3', 'A3'] },
    Em: { bass: 'E2', fifth: 'B2', notes: ['B2', 'E3', 'G3'] }
  };

  // Maakt een eenvoudige "bas – akkoord – bas – akkoord" begeleiding.
  function buildAccompaniment(song) {
    const ev = [];
    const m = song.meter;
    const chord = name => {
      const c = CHORDS[name];
      if (!c) throw new Error('Onbekend akkoord: ' + name);
      return c;
    };
    song.chords.forEach((c, i) => {
      const start = i * m;
      const parts = Array.isArray(c) ? c : [c];
      const last = i === song.chords.length - 1;
      if (last && parts.length === 1) {
        const ch = chord(c);
        ev.push({ p: [noteToMidi(ch.bass)], b: start, d: m, v: 0.8 });
        ev.push({ p: ch.notes.map(noteToMidi), b: start, d: m, v: 0.5 });
        return;
      }
      if (m === 3) {
        const ch = chord(parts[0]);
        ev.push({ p: [noteToMidi(ch.bass)], b: start, d: 1, v: 0.8 });
        ev.push({ p: ch.notes.map(noteToMidi), b: start + 1, d: 0.9, v: 0.45 });
        ev.push({ p: ch.notes.map(noteToMidi), b: start + 2, d: 0.9, v: 0.45 });
        return;
      }
      const halves = parts.length === 1 ? [parts[0], parts[0]] : parts;
      halves.forEach((hc, h) => {
        const ch = chord(hc);
        const b0 = start + h * 2;
        const bass = parts.length === 1 && h === 1 ? ch.fifth : ch.bass;
        ev.push({ p: [noteToMidi(bass)], b: b0, d: 1.9, v: 0.8 });
        ev.push({ p: ch.notes.map(noteToMidi), b: b0 + 1, d: 0.9, v: 0.45 });
      });
    });
    return ev.sort((a, b) => a.b - b.b);
  }

  const RAW = [
    {
      id: 'opwarmer',
      title: 'Opwarmer: C – D – E',
      subtitle: 'Je eerste drie noten',
      level: 1, bpm: 90, meter: 4,
      melody:
        'C4/1/1 D4/1/2 E4/2/3 | E4/1/3 D4/1/2 C4/2/1 | C4/1/1 D4/1/2 E4/1/3 D4/1/2 | C4/4/1 |' +
        'E4/1/3 E4/1/3 D4/1/2 D4/1/2 | C4/1/1 D4/1/2 E4/2/3 | D4/1/2 E4/1/3 D4/1/2 D4/1/2 | C4/4/1',
      chords: ['C', 'C', ['C', 'G'], 'C', ['C', 'G'], 'C', 'G', 'C']
    },
    {
      id: 'mary',
      title: 'Mary Had a Little Lamb',
      subtitle: 'C, D, E en een sprongetje naar G',
      level: 1, bpm: 96, meter: 4,
      melody:
        'E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/1/3 E4/1/3 E4/2/3 | D4/1/2 D4/1/2 D4/2/2 | E4/1/3 G4/1/5 G4/2/5 |' +
        'E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/1/3 E4/1/3 E4/1/3 E4/1/3 | D4/1/2 D4/1/2 E4/1/3 D4/1/2 | C4/4/1',
      chords: ['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C']
    },
    {
      id: 'ode',
      title: 'Ode an die Freude',
      subtitle: 'Beethoven – vijf vingers, vijf noten',
      level: 2, bpm: 100, meter: 4,
      melody:
        'E4/1/3 E4/1/3 F4/1/4 G4/1/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 C4/1/1 D4/1/2 E4/1/3 | E4/1.5/3 D4/0.5/2 D4/2/2 |' +
        'E4/1/3 E4/1/3 F4/1/4 G4/1/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 C4/1/1 D4/1/2 E4/1/3 | D4/1.5/2 C4/0.5/1 C4/2/1',
      chords: ['C', 'G', 'C', 'G', 'C', 'G', 'C', ['G', 'C']]
    },
    {
      id: 'kortjakje',
      title: 'Altijd is Kortjakje ziek',
      subtitle: 'Met een stapje naar de A',
      level: 2, bpm: 100, meter: 4,
      melody:
        'C4/1/1 C4/1/1 G4/1/4 G4/1/4 | A4/1/5 A4/1/5 G4/2/4 | F4/1/4 F4/1/4 E4/1/3 E4/1/3 | D4/1/2 D4/1/2 C4/2/1 |' +
        'G4/1/5 G4/1/5 F4/1/4 F4/1/4 | E4/1/3 E4/1/3 D4/2/2 | G4/1/5 G4/1/5 F4/1/4 F4/1/4 | E4/1/3 E4/1/3 D4/2/2 |' +
        'C4/1/1 C4/1/1 G4/1/4 G4/1/4 | A4/1/5 A4/1/5 G4/2/4 | F4/1/4 F4/1/4 E4/1/3 E4/1/3 | D4/1/2 D4/1/2 C4/2/1',
      chords: ['C', ['F', 'C'], ['F', 'C'], ['G', 'C'], ['C', 'G'], ['C', 'G'], ['C', 'G'], ['C', 'G'],
               'C', ['F', 'C'], ['F', 'C'], ['G', 'C']]
    },
    {
      id: 'jingle',
      title: 'Jingle Bells',
      subtitle: 'Refrein – met snelle achtste noten',
      level: 3, bpm: 112, meter: 4,
      melody:
        'E4/1/3 E4/1/3 E4/2/3 | E4/1/3 E4/1/3 E4/2/3 | E4/1/3 G4/1/5 C4/1.5/1 D4/0.5/2 | E4/4/3 |' +
        'F4/1/4 F4/1/4 F4/1.5/4 F4/0.5/4 | F4/1/4 E4/1/3 E4/1/3 E4/0.5/3 E4/0.5/3 | E4/1/3 D4/1/2 D4/1/2 E4/1/3 | D4/2/2 G4/2/5 |' +
        'E4/1/3 E4/1/3 E4/2/3 | E4/1/3 E4/1/3 E4/2/3 | E4/1/3 G4/1/5 C4/1.5/1 D4/0.5/2 | E4/4/3 |' +
        'F4/1/4 F4/1/4 F4/1.5/4 F4/0.5/4 | F4/1/4 E4/1/3 E4/1/3 E4/0.5/3 E4/0.5/3 | G4/1/5 G4/1/5 F4/1/4 D4/1/2 | C4/4/1',
      chords: ['C', 'C', 'C', 'C', 'F', 'C', 'G', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C']
    }
  ];

  const list = RAW.map(s => {
    const melody = parseMelody(s.melody);
    const melodyEnd = melody.reduce((m, n) => Math.max(m, n.b + n.d), 0);
    const song = Object.assign({}, s, { melody });
    song.endBeat = Math.max(melodyEnd, s.chords.length * s.meter);
    if (Math.abs(melodyEnd - s.chords.length * s.meter) > 1e-6) {
      console.warn('Melodie en akkoorden zijn niet even lang in', s.id, melodyEnd, s.chords.length * s.meter);
    }
    return song;
  });

  window.PianoSongs = { list, midiName, noteToMidi, buildAccompaniment };
})();
