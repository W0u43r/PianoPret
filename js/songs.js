/* Pianopret – ingebouwde liedjes en begeleiding.
 *
 * Liedjesformaat (tijd in tellen):
 *   melody: "NOOT/DUUR/VINGER ..."  bv. "E4/1/3" = E4, 1 tel, vinger 3 (1 = duim, 5 = pink)
 *           "R/1" = rust van 1 tel. Een "|" (maatstreep) mag, wordt genegeerd.
 *   chords: één akkoord per maat, of ["G","C"] voor twee akkoorden in één maat.
 *   left:   linkerhand, gemaakt uit de akkoorden: 'whole' (grondtoon per maat/akkoord)
 *           of 'half' (grondtoon op elke halve noot). Of een eigen string zoals melody.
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

  function parseMelody(str, hand) {
    const out = [];
    let b = 0;
    str.split(/[\s|]+/).forEach(tok => {
      if (!tok) return;
      const [p, d, f] = tok.split('/');
      const dur = parseFloat(d);
      if (p !== 'R') out.push({ p: noteToMidi(p), b, d: dur, f: f ? parseInt(f, 10) : null, hand: hand || 'R' });
      b += dur;
    });
    return out;
  }

  // Ligging van de akkoorden: links onder de melodie, bas een octaaf lager.
  const CHORDS = {
    C:  { bass: 'C2', fifth: 'G2', notes: ['C3', 'E3', 'G3'], lh: 'C3', lf: 5 },
    F:  { bass: 'F2', fifth: 'C2', notes: ['C3', 'F3', 'A3'], lh: 'F3', lf: 2 },
    G:  { bass: 'G2', fifth: 'D2', notes: ['B2', 'D3', 'G3'], lh: 'G3', lf: 1 },
    G7: { bass: 'G2', fifth: 'D2', notes: ['B2', 'F3', 'G3'], lh: 'G3', lf: 1 },
    Am: { bass: 'A2', fifth: 'E2', notes: ['C3', 'E3', 'A3'], lh: 'A2', lf: 5 },
    Dm: { bass: 'D2', fifth: 'A2', notes: ['D3', 'F3', 'A3'], lh: 'D3', lf: 4 },
    Em: { bass: 'E2', fifth: 'B2', notes: ['B2', 'E3', 'G3'], lh: 'E3', lf: 3 },
    D:  { bass: 'D2', fifth: 'A2', notes: ['D3', 'F#3', 'A3'], lh: 'D3', lf: 5 },
    A:  { bass: 'A2', fifth: 'E2', notes: ['C#3', 'E3', 'A3'], lh: 'A3', lf: 1 }
  };

  // Maakt een eenvoudige "bas – akkoord – bas – akkoord" begeleiding.
  function buildLeft(song) {
    if (!song.left) return [];
    if (song.left !== 'whole' && song.left !== 'half') return parseMelody(song.left, 'L');
    const out = [];
    const m = song.meter;
    song.chords.forEach((c, i) => {
      const parts = Array.isArray(c) ? c : [c];
      const len = m / parts.length;
      parts.forEach((name, j) => {
        const ch = CHORDS[name];
        const start = i * m + j * len;
        const step = song.left === 'half' && len >= 4 && i < song.chords.length - 1 ? 2 : len;
        for (let b = start; b < start + len - 1e-6; b += step) {
          out.push({ p: noteToMidi(ch.lh), b, d: step, f: ch.lf, hand: 'L' });
        }
      });
    });
    return out;
  }

  // opts.bass = false: geen baslijn (als de linkerhand die al speelt)
  function buildAccompaniment(song, opts) {
    const withBass = !opts || opts.bass !== false;
    const ev = [];
    if (!song.chords) return ev;   // eigen liedjes hebben geen akkoorden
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
        if (withBass) ev.push({ p: [noteToMidi(ch.bass)], b: start, d: m, v: 0.8 });
        ev.push({ p: ch.notes.map(noteToMidi), b: start, d: m, v: 0.5 });
        return;
      }
      if (m === 3) {
        const ch = chord(parts[0]);
        if (withBass) ev.push({ p: [noteToMidi(ch.bass)], b: start, d: 1, v: 0.8 });
        ev.push({ p: ch.notes.map(noteToMidi), b: start + 1, d: 0.9, v: 0.45 });
        ev.push({ p: ch.notes.map(noteToMidi), b: start + 2, d: 0.9, v: 0.45 });
        return;
      }
      const halves = parts.length === 1 ? [parts[0], parts[0]] : parts;
      halves.forEach((hc, h) => {
        const ch = chord(hc);
        const b0 = start + h * 2;
        const bass = parts.length === 1 && h === 1 ? ch.fifth : ch.bass;
        if (withBass) ev.push({ p: [noteToMidi(bass)], b: b0, d: 1.9, v: 0.8 });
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
      chords: ['C', 'C', ['C', 'G'], 'C', ['C', 'G'], 'C', 'G', 'C'],
      left: 'whole'
    },
    {
      id: 'mary',
      title: 'Mary Had a Little Lamb',
      subtitle: 'C, D, E en een sprongetje naar G',
      level: 1, bpm: 96, meter: 4,
      melody:
        'E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/1/3 E4/1/3 E4/2/3 | D4/1/2 D4/1/2 D4/2/2 | E4/1/3 G4/1/5 G4/2/5 |' +
        'E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/1/3 E4/1/3 E4/1/3 E4/1/3 | D4/1/2 D4/1/2 E4/1/3 D4/1/2 | C4/4/1',
      chords: ['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C'],
      left: 'whole'
    },
    {
      id: 'eendjes',
      title: 'Alle meine Entchen',
      subtitle: 'Duits kinderliedje – je pink reikt naar de A',
      level: 1, bpm: 96, meter: 4,
      melody:
        'C4/1/1 D4/1/2 E4/1/3 F4/1/4 | G4/2/5 G4/2/5 | A4/1/5 A4/1/5 A4/1/5 A4/1/5 | G4/4/5 |' +
        'A4/1/5 A4/1/5 A4/1/5 A4/1/5 | G4/4/5 | F4/1/4 F4/1/4 F4/1/4 F4/1/4 | E4/2/3 E4/2/3 | D4/1/2 D4/1/2 D4/1/2 D4/1/2 | C4/4/1',
      chords: ['C', 'C', 'F', 'C', 'F', 'C', 'G7', 'C', 'G', 'C'],
      left: 'whole'
    },
    {
      id: 'ode',
      title: 'Ode an die Freude',
      subtitle: 'Beethoven – vijf vingers, vijf noten',
      level: 2, bpm: 100, meter: 4,
      melody:
        'E4/1/3 E4/1/3 F4/1/4 G4/1/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 C4/1/1 D4/1/2 E4/1/3 | E4/1.5/3 D4/0.5/2 D4/2/2 |' +
        'E4/1/3 E4/1/3 F4/1/4 G4/1/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 C4/1/1 D4/1/2 E4/1/3 | D4/1.5/2 C4/0.5/1 C4/2/1',
      chords: ['C', 'G', 'C', 'G', 'C', 'G', 'C', ['G', 'C']],
      left: 'whole'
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
               'C', ['F', 'C'], ['F', 'C'], ['G', 'C']],
      left: 'whole'
    },
    {
      id: 'hanschen',
      title: 'Hänschen klein',
      subtitle: 'Duits kinderliedje – alle vijf vingers',
      level: 2, bpm: 100, meter: 4,
      melody:
        'G4/1/5 E4/1/3 E4/2/3 | F4/1/4 D4/1/2 D4/2/2 | C4/1/1 D4/1/2 E4/1/3 F4/1/4 | G4/1/5 G4/1/5 G4/2/5 |' +
        'G4/1/5 E4/1/3 E4/2/3 | F4/1/4 D4/1/2 D4/2/2 | C4/1/1 E4/1/3 G4/1/5 G4/1/5 | C4/4/1 |' +
        'D4/1/2 D4/1/2 D4/1/2 D4/1/2 | D4/1/2 E4/1/3 F4/2/4 | E4/1/3 E4/1/3 E4/1/3 E4/1/3 | E4/1/3 F4/1/4 G4/2/5 |' +
        'G4/1/5 E4/1/3 E4/2/3 | F4/1/4 D4/1/2 D4/2/2 | C4/1/1 E4/1/3 G4/1/5 G4/1/5 | C4/4/1',
      chords: ['C', 'G7', 'C', 'C', 'C', 'G7', 'C', 'C', 'G7', 'G7', 'C', 'C', 'C', 'G7', 'C', 'C'],
      left: 'whole'
    },
    {
      id: 'walsje',
      title: 'Klein walsje',
      subtitle: 'In drie tellen: 1-2-3, 1-2-3',
      level: 2, bpm: 108, meter: 3,
      melody:
        'C4/1/1 E4/1/3 G4/1/5 | G4/3/5 | F4/1/4 E4/1/3 D4/1/2 | E4/3/3 |' +
        'C4/1/1 E4/1/3 G4/1/5 | G4/2/5 F4/1/4 | E4/1/3 D4/1/2 E4/1/3 | C4/3/1',
      chords: ['C', 'C', 'G7', 'C', 'C', 'G7', 'G', 'C'],
      left: 'whole'
    },
    {
      id: 'vaderjacob',
      title: 'Vader Jacob',
      subtitle: 'Canon – met de lage G onder je duim',
      level: 2, bpm: 100, meter: 4,
      melody:
        'C4/1/1 D4/1/2 E4/1/3 C4/1/1 | C4/1/1 D4/1/2 E4/1/3 C4/1/1 | E4/1/3 F4/1/4 G4/2/5 | E4/1/3 F4/1/4 G4/2/5 |' +
        'G4/0.5/4 A4/0.5/5 G4/0.5/4 F4/0.5/3 E4/1/2 C4/1/1 | G4/0.5/4 A4/0.5/5 G4/0.5/4 F4/0.5/3 E4/1/2 C4/1/1 |' +
        'C4/1/2 G3/1/1 C4/2/2 | C4/1/2 G3/1/1 C4/2/2',
      chords: ['C', 'C', 'C', 'C', 'C', 'C', 'C', 'C'],
      left: 'half'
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
      chords: ['C', 'C', 'C', 'C', 'F', 'C', 'G', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C'],
      left: 'half'
    },
    {
      id: 'mary-d',
      title: 'Mary in D',
      subtitle: 'Je eerste zwarte toets: de F♯',
      level: 3, bpm: 96, meter: 4,
      melody:
        'F#4/1/3 E4/1/2 D4/1/1 E4/1/2 | F#4/1/3 F#4/1/3 F#4/2/3 | E4/1/2 E4/1/2 E4/2/2 | F#4/1/3 A4/1/5 A4/2/5 |' +
        'F#4/1/3 E4/1/2 D4/1/1 E4/1/2 | F#4/1/3 F#4/1/3 F#4/1/3 F#4/1/3 | E4/1/2 E4/1/2 F#4/1/3 E4/1/2 | D4/4/1',
      chords: ['D', 'D', 'A', 'D', 'D', 'D', 'A', 'D'],
      left: 'whole'
    },
    {
      // Nederlands volksliedje (traditioneel). Om de beurt: rechts de tekst, links "falderalderiere".
      // Beide duimen delen de middelste C.
      id: 'eendjes-nl',
      title: 'Alle eendjes zwemmen in het water',
      subtitle: 'Om de beurt: rechts de eendjes, links falderalderiere',
      level: 2, bpm: 92, meter: 4,
      melody:
        'C4/1/1 C4/1/1 D4/1/2 D4/1/2 | G4/0.75/5 G4/0.25/5 G4/0.75/5 F4/0.25/4 E4/1/3 D4/1/2 | R/4 | R/4 |' +
        'C4/1/1 C4/1/1 D4/1/2 D4/1/2 | G4/0.75/5 G4/0.25/5 G4/0.75/5 F4/0.25/4 E4/1/3 D4/1/2 | R/4 |' +
        'C4/0.75/1 E4/0.25/3 G4/0.75/5 E4/0.25/3 C4/0.75/1 E4/0.25/3 G4/0.75/5 E4/0.25/3 | C4/1/1 C4/1/1 C4/2/1',
      left:
        'R/4 | R/4 | C4/0.75/1 C4/0.25/1 C4/0.75/1 B3/0.25/2 A3/1/3 G3/1/4 | C4/0.75/1 C4/0.25/1 C4/0.75/1 B3/0.25/2 A3/1/3 G3/1/4 |' +
        'R/4 | R/4 | A3/2/3 B3/2/2 | R/4 | R/4',
      chords: ['C', 'G7', ['C', 'G7'], ['C', 'G7'], 'C', 'G7', ['F', 'G7'], 'C', 'C']
    }
  ];

  const list = RAW.map(s => {
    const melody = parseMelody(s.melody, 'R');
    const melodyEnd = melody.reduce((m, n) => Math.max(m, n.b + n.d), 0);
    const song = Object.assign({}, s, { melody });
    const left = buildLeft(song);
    song.hasLeft = left.length > 0;
    song.notes = melody.concat(left).sort((a, b) => a.b - b.b || a.p - b.p);
    song.endBeat = Math.max(melodyEnd, s.chords.length * s.meter);
    if (Math.abs(melodyEnd - s.chords.length * s.meter) > 1e-6) {
      console.warn('Melodie en akkoorden zijn niet even lang in', s.id, melodyEnd, s.chords.length * s.meter);
    }
    return song;
  });

  window.PianoSongs = { list, midiName, noteToMidi, buildAccompaniment };
})();
