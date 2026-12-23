/* Pianopret – ingebouwde liedjes en begeleiding.
 *
 * Liedjesformaat (tijd in tellen):
 *   melody: "NOOT/DUUR/VINGER ..."  bv. "E4/1/3" = E4, 1 tel, vinger 3 (1 = duim, 5 = pink)
 *           "R/1" = rust van 1 tel. Een "|" (maatstreep) mag, wordt genegeerd.
 *           Zacht of hard: een vierde deel "p" of "f", bv. "C4/1/1/p" (zacht) of "G4/1/5/f" (hard).
 *           Akkoord in één hand: "C3+E3+G3/4/5+3+1" (noten en vingers met een +).
 *   flats:  true = zwarte toetsen als mol schrijven (B♭ in plaats van A♯).
 *   chords: mag null zijn (dan geen extra begeleiding, bv. bij klassieke stukken met een eigen linkerhand).
 *   chords: één akkoord per maat, of ["G","C"] voor twee akkoorden in één maat.
 *   left:   linkerhand, gemaakt uit de akkoorden: 'whole' (grondtoon per maat/akkoord)
 *           of 'half' (grondtoon op elke halve noot). Of een eigen string zoals melody.
 * Alle liedjes zijn publiek domein of zelf gecomponeerd.
 */
(function () {
  'use strict';

  const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  function noteToMidi(name) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    if (!m) throw new Error('Onbekende noot: ' + name);
    const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    return (parseInt(m[3], 10) + 1) * 12 + NOTE_INDEX[m[1]] + acc;
  }

  function midiName(midi, withOctave, flats) {
    const n = (flats ? FLAT_NAMES : NAMES)[midi % 12];
    return withOctave ? n + (Math.floor(midi / 12) - 1) : n;
  }

  function parseMelody(str, hand) {
    const out = [];
    let b = 0;
    str.split(/[\s|]+/).forEach(tok => {
      if (!tok) return;
      const [p, d, f, dyn] = tok.split('/');
      const dur = parseFloat(d);
      if (p !== 'R') {
        const fs = (f || '').split('+');
        p.split('+').forEach((q, i) => out.push({ p: noteToMidi(q), b, d: dur, f: fs[i] ? parseInt(fs[i], 10) : null, hand: hand || 'R', dyn: dyn || null }));
      }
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
    A:  { bass: 'A2', fifth: 'E2', notes: ['C#3', 'E3', 'A3'], lh: 'A3', lf: 1 },
    C7: { bass: 'C2', fifth: 'G2', notes: ['C3', 'E3', 'Bb3'], lh: 'C3', lf: 5 },
    Bb: { bass: 'Bb1', fifth: 'F2', notes: ['D3', 'F3', 'Bb3'], lh: 'Bb2', lf: 1 },
    D7: { bass: 'D2', fifth: 'A2', notes: ['C3', 'D3', 'F#3'], lh: 'D3', lf: 5 }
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

  // Musette: de eerste acht maten komen aan het eind terug (da capo).
  const MUS_R1 =
    'A5/1/5 G5/0.25/4 F#5/0.25/3 E5/0.25/2 D5/0.25/1 | A5/1/5 G5/0.25/4 F#5/0.25/3 E5/0.25/2 D5/0.25/1 | F#4/0.25/3 G4/0.25/4 A4/0.5/5 G4/0.5/4 F#4/0.5/3 | E4/0.5/2 A4/0.5/5 F#4/0.5/3 D4/0.5/1 |' +
    'A5/1/5 G5/0.25/4 F#5/0.25/3 E5/0.25/2 D5/0.25/1 | A5/1/5 G5/0.25/4 F#5/0.25/3 E5/0.25/2 D5/0.25/1 | F#4/0.25/3 G4/0.25/4 A4/0.5/5 G4/0.5/4 F#4/0.5/3 | E4/0.5/2 A4/0.5/5 D4/1/1';
  const MUS_L1 =
    'D2/0.5/5 D3/0.5/1 D2/0.5/5 D3/0.5/1 | D2/0.5/5 D3/0.5/1 D2/0.5/5 D3/0.5/1 | F#3/0.25/3 G3/0.25/2 A3/0.5/1 G3/0.5/2 F#3/0.5/3 | E3/0.5/4 A3/0.5/1 F#3/0.5/3 D3/0.5/5 |' +
    'D2/0.5/5 D3/0.5/1 D2/0.5/5 D3/0.5/1 | D2/0.5/5 D3/0.5/1 D2/0.5/5 D3/0.5/1 | F#3/0.25/3 G3/0.25/2 A3/0.5/1 G3/0.5/2 F#3/0.5/3 | E3/0.5/4 A3/0.5/1 D3/1/5';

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
      // Traditioneel. Om de beurt: rechts speelt, links speelt hetzelfde na (een octaaf lager).
      id: 'buns-echo',
      title: 'Hot Cross Buns – echo',
      subtitle: 'Om de beurt: rechts speelt voor, links speelt na',
      level: 1, bpm: 90, meter: 4,
      melody:
        'E4/1/3 D4/1/2 C4/2/1 | R/4 | E4/1/3 D4/1/2 C4/2/1 | R/4 |' +
        'C4/0.5/1 C4/0.5/1 C4/0.5/1 C4/0.5/1 D4/0.5/2 D4/0.5/2 D4/0.5/2 D4/0.5/2 | R/4 | E4/1/3 D4/1/2 C4/2/1 | R/4',
      left:
        'R/4 | E3/1/3 D3/1/4 C3/2/5 | R/4 | E3/1/3 D3/1/4 C3/2/5 |' +
        'R/4 | C3/0.5/5 C3/0.5/5 C3/0.5/5 C3/0.5/5 D3/0.5/4 D3/0.5/4 D3/0.5/4 D3/0.5/4 | R/4 | E3/1/3 D3/1/4 C3/2/5',
      chords: ['C', 'C', 'C', 'C', ['C', 'G'], ['C', 'G'], 'C', 'C']
    },
    {
      // Traditioneel. Beide handen tegelijk hetzelfde, een octaaf uit elkaar.
      id: 'buns',
      title: 'Hot Cross Buns – samen',
      subtitle: 'Beide handen tegelijk dezelfde noten',
      level: 1, bpm: 84, meter: 4,
      melody:
        'E4/1/3 D4/1/2 C4/2/1 | E4/1/3 D4/1/2 C4/2/1 |' +
        'C4/0.5/1 C4/0.5/1 C4/0.5/1 C4/0.5/1 D4/0.5/2 D4/0.5/2 D4/0.5/2 D4/0.5/2 | E4/1/3 D4/1/2 C4/2/1',
      left:
        'E3/1/3 D3/1/4 C3/2/5 | E3/1/3 D3/1/4 C3/2/5 |' +
        'C3/0.5/5 C3/0.5/5 C3/0.5/5 C3/0.5/5 D3/0.5/4 D3/0.5/4 D3/0.5/4 D3/0.5/4 | E3/1/3 D3/1/4 C3/2/5',
      chords: ['C', 'C', ['C', 'G'], 'C']
    },
    {
      // Mary, maar de linkerhand speelt alleen af en toe een lange noot.
      id: 'mary-licht',
      title: 'Mary – links af en toe',
      subtitle: 'Links speelt alleen op de eerste tel, en niet elke maat',
      level: 1, bpm: 92, meter: 4,
      melody:
        'E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/1/3 E4/1/3 E4/2/3 | D4/1/2 D4/1/2 D4/2/2 | E4/1/3 G4/1/5 G4/2/5 |' +
        'E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/1/3 E4/1/3 E4/1/3 E4/1/3 | D4/1/2 D4/1/2 E4/1/3 D4/1/2 | C4/4/1',
      left: 'C3/4/5 | R/4 | G3/4/1 | R/4 | C3/4/5 | R/4 | G3/4/1 | C3/4/5',
      chords: ['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C']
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
      // Ode, maar links alleen elke andere maat.
      id: 'ode-licht',
      title: 'Ode – links af en toe',
      subtitle: 'Links speelt om de maat een lange C',
      level: 2, bpm: 96, meter: 4,
      melody:
        'E4/1/3 E4/1/3 F4/1/4 G4/1/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 C4/1/1 D4/1/2 E4/1/3 | E4/1.5/3 D4/0.5/2 D4/2/2 |' +
        'E4/1/3 E4/1/3 F4/1/4 G4/1/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 C4/1/1 D4/1/2 E4/1/3 | D4/1.5/2 C4/0.5/1 C4/2/1',
      left: 'C3/4/5 | R/4 | C3/4/5 | R/4 | C3/4/5 | R/4 | C3/4/5 | G3/2/1 C3/2/5',
      chords: ['C', 'G', 'C', 'G', 'C', 'G', 'C', ['G', 'C']]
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
    },
    {
      // Traditioneel (spiritual). Elke regel begint na een rust: tel "1" en dan spelen.
      id: 'saints',
      title: 'When the Saints',
      subtitle: 'Begin na de rust: tel 1 en dan spelen',
      level: 2, bpm: 104, meter: 4,
      melody:
        'R/1 C4/1/1 E4/1/3 F4/1/4 | G4/4/5 | R/1 C4/1/1 E4/1/3 F4/1/4 | G4/4/5 |' +
        'R/1 C4/1/1 E4/1/3 F4/1/4 | G4/2/5 E4/2/3 | C4/2/1 E4/2/3 | D4/4/2 |' +
        'R/1 E4/1/3 E4/1/3 D4/1/2 | C4/3/1 C4/1/1 | E4/2/3 G4/1/5 G4/1/5 | F4/4/4 |' +
        'R/1 C4/1/1 E4/1/3 F4/1/4 | G4/2/5 E4/2/3 | C4/2/1 D4/2/2 | C4/4/1',
      chords: ['C', 'C', 'C', 'C', 'C', 'C', 'C', 'G', 'C', 'C', 'C', 'F', 'C', 'C', 'G', 'C'],
      left: 'whole'
    },
    {
      // Frans volksliedje (traditioneel). In het middenstuk schuift je hand naar beneden.
      id: 'clairdelune',
      title: 'Au clair de la lune',
      subtitle: 'Frans liedje – in het midden schuift je hand omlaag',
      level: 3, bpm: 96, meter: 4,
      melody:
        'C4/1/1 C4/1/1 C4/1/1 D4/1/2 | E4/2/3 D4/2/2 | C4/1/1 E4/1/3 D4/1/2 D4/1/2 | C4/4/1 |' +
        'C4/1/1 C4/1/1 C4/1/1 D4/1/2 | E4/2/3 D4/2/2 | C4/1/1 E4/1/3 D4/1/2 D4/1/2 | C4/4/1 |' +
        'D4/1/5 D4/1/5 D4/1/5 D4/1/5 | A3/2/2 A3/2/2 | D4/1/5 C4/1/4 B3/1/3 A3/1/2 | G3/4/1 |' +
        'C4/1/1 C4/1/1 C4/1/1 D4/1/2 | E4/2/3 D4/2/2 | C4/1/1 E4/1/3 D4/1/2 D4/1/2 | C4/4/1',
      chords: ['C', ['C', 'G'], ['C', 'G'], 'C', 'C', ['C', 'G'], ['C', 'G'], 'C',
               'G', 'D', 'G', 'G', 'C', ['C', 'G'], ['C', 'G'], 'C']
    },
    // ---- Klassiek en kerst. Noten nagekeken met de rechtenvrije partituren van het Mutopia Project. ----
    {
      // Franz Xaver Gruber (1818). Hier in C, in drie tellen.
      id: 'stillenacht',
      title: 'Stille Nacht',
      subtitle: 'Gruber – kerstlied in drie tellen',
      level: 4, bpm: 80, meter: 3,
      melody:
        'G4/1.5/3 A4/0.5/4 G4/1/3 | E4/3/1 | G4/1.5/3 A4/0.5/4 G4/1/3 | E4/3/1 |' +
        'D5/2/5 D5/1/5 | B4/3/3 | C5/2/4 C5/1/4 | G4/3/1 |' +
        'A4/2/2 A4/1/2 | C5/1.5/4 B4/0.5/3 A4/1/2 | G4/1.5/3 A4/0.5/4 G4/1/3 | E4/3/1 |' +
        'A4/2/2 A4/1/2 | C5/1.5/4 B4/0.5/3 A4/1/2 | G4/1.5/3 A4/0.5/4 G4/1/3 | E4/3/1 |' +
        'D5/2/3 D5/1/3 | F5/1.5/5 D5/0.5/3 B4/1/1 | C5/3/2 | E5/3/4 |' +
        'C5/1.5/5 G4/0.5/3 E4/1/1 | G4/1.5/4 F4/0.5/3 D4/1/1 | C4/3/1',
      chords: ['C', 'C', 'C', 'C', 'G', 'G', 'C', 'C', 'F', 'F', 'C', 'C', 'F', 'F', 'C', 'C', 'G', 'G7', 'C', 'C', 'C', 'G7', 'C'],
      left: 'whole'
    },
    {
      // Johannes Brahms, Wiegenlied op. 49 nr. 4 (1868). Hier in C. Begint met een opmaat.
      id: 'wiegenlied',
      title: 'Wiegenlied (slaapliedje)',
      subtitle: 'Brahms – begint met een opmaat',
      level: 4, bpm: 84, meter: 3,
      melody:
        'R/2 E4/0.5/1 E4/0.5/1 | G4/1.5/3 E4/0.5/1 E4/1/1 | G4/1/3 R/1 E4/0.5/1 G4/0.5/3 | C5/1/5 B4/1.5/4 A4/0.5/3 |' +
        'A4/1/3 G4/1/2 D4/0.5/1 E4/0.5/2 | F4/1/3 D4/1/1 D4/0.5/1 E4/0.5/2 | F4/1/3 R/1 D4/0.5/1 F4/0.5/3 | B4/0.5/4 A4/0.5/3 G4/1/2 B4/1/4 |' +
        'C5/1/5 R/1 C4/0.5/1 C4/0.5/1 | C5/2/5 A4/0.5/4 F4/0.5/2 | G4/2/3 E4/0.5/2 C4/0.5/1 | F4/1/3 G4/1/4 A4/1/5 |' +
        'G4/2/4 C4/0.5/1 C4/0.5/1 | C5/2/5 A4/0.5/4 F4/0.5/2 | G4/2/3 E4/0.5/2 C4/0.5/1 | F4/1/4 E4/1/3 D4/1/2 | C4/3/1',
      chords: ['C', 'C', 'C', 'G7', 'G7', 'G7', 'G7', 'G7', 'C', 'F', 'C', 'G7', 'C', 'F', 'C', 'G7', 'C'],
      left: 'whole'
    },
    {
      // Adeste fideles, J.F. Wade (1751). Noten nagekeken met Mutopia, hier in C.
      id: 'adeste',
      title: 'Komt allen tezamen',
      subtitle: 'Adeste fideles – kerstlied met een opmaat',
      level: 3, bpm: 96, meter: 4,
      melody:
        'R/3 C4/1/4 | C4/2/4 G3/1/1 C4/1/4 | D4/2/5 G3/2/1 | E4/1/3 D4/1/2 E4/1/3 F4/1/4 | E4/2/3 D4/1/2 C4/1/1 |' +
        'C4/2/4 B3/1/3 A3/1/2 | B3/1/1 C4/1/2 D4/1/3 E4/1/4 | B3/2/3 A3/1.5/2 G3/0.5/1 | G3/4/1 |' +
        'G4/2/5 F4/1/4 E4/1/3 | F4/2/4 E4/2/3 | D4/1/2 E4/1/3 C4/1/1 D4/1/2 | B3/1.5/3 A3/0.5/2 G3/1/1 C4/1/4 |' +
        'C4/1/4 B3/1/3 C4/1/4 D4/1/5 | C4/2/4 G3/1/1 E4/1/3 | E4/1/3 D4/1/2 E4/1/3 F4/1/4 | E4/2/3 D4/1/2 E4/1/3 |' +
        'F4/1/4 E4/1/3 D4/1/2 C4/1/1 | B3/2/1 C4/1/2 F4/1/5 | E4/2/4 D4/1.5/3 C4/0.5/2 | C4/4/2',
      chords: ['C', 'C', 'G', 'C', ['C', 'G'], ['Am', 'G'], 'G', ['G', 'D'], 'G', 'C', ['G', 'C'], ['G', 'Am'], ['G', 'C'],
        ['C', 'G'], 'C', 'C', ['C', 'G'], ['G7', 'Am'], ['G', 'F'], ['C', 'G7'], 'C'],
      left: 'whole'
    },
    {
      // Engels kerstlied (uitgave 1833). Noten nagekeken met Mutopia, hier in C.
      id: 'nowell',
      title: 'The First Nowell',
      subtitle: 'Kerstlied in drie tellen, alleen witte toetsen',
      level: 3, bpm: 92, meter: 3,
      melody:
        'R/2 E4/0.5/3 D4/0.5/2 | C4/1.5/1 D4/0.5/2 E4/0.5/3 F4/0.5/1 | G4/2/2 A4/0.5/3 B4/0.5/4 | C5/1/5 B4/1/4 A4/1/3 | G4/2/2 A4/0.5/3 B4/0.5/4 |' +
        'C5/1/5 B4/1/4 A4/1/3 | G4/1/2 A4/1/3 B4/1/4 | C5/1/5 G4/1/2 F4/1/1 | E4/2/3 E4/0.5/3 D4/0.5/2 |' +
        'C4/1.5/1 D4/0.5/2 E4/0.5/3 F4/0.5/1 | G4/2/2 A4/0.5/3 B4/0.5/4 | C5/1/5 B4/1/4 A4/1/3 | G4/2/2 A4/0.5/3 B4/0.5/4 |' +
        'C5/1/5 B4/1/4 A4/1/3 | G4/1/2 A4/1/3 B4/1/4 | C5/1/5 G4/1/2 F4/1/1 | E4/2/3 E4/0.5/3 D4/0.5/2 |' +
        'C4/1.5/1 D4/0.5/2 E4/0.5/3 F4/0.5/1 | G4/2/2 C5/0.5/5 B4/0.5/4 | A4/2/3 A4/1/3 | G4/2/2 G4/1/2 |' +
        'C5/1/5 B4/1/4 A4/1/3 | G4/1/2 A4/1/3 B4/1/4 | C5/1/5 G4/1/2 F4/1/1 | E4/3/3',
      chords: ['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C', 'C', 'C', 'G', 'C', 'C', 'C', 'G', 'C', 'C', 'C', 'Em', 'F', 'C', 'Am', 'G', 'C', 'C'],
      left: 'whole'
    },
    {
      // Middeleeuwse melodie (Piae Cantiones, 1582). Noten nagekeken met Mutopia, hier in C.
      id: 'wenceslas',
      title: 'Good King Wenceslas',
      subtitle: 'Vrolijk Engels kerstlied, bijna alleen kwartnoten',
      level: 2, bpm: 112, meter: 4,
      melody:
        'C4/1/4 C4/1/4 C4/1/4 D4/1/5 | C4/1/4 C4/1/4 G3/2/1 | A3/1/2 G3/1/1 A3/1/2 B3/1/3 | C4/2/4 C4/2/4 |' +
        'C4/1/4 C4/1/4 C4/1/4 D4/1/5 | C4/1/4 C4/1/4 G3/2/1 | A3/1/2 G3/1/1 A3/1/2 B3/1/3 | C4/2/4 C4/2/4 |' +
        'G4/1/5 F4/1/4 E4/1/3 D4/1/2 | E4/1/3 D4/1/2 C4/2/1 | A3/1/2 G3/1/1 A3/1/2 B3/1/3 | C4/2/4 C4/2/4 |' +
        'G3/1/1 G3/1/1 A3/1/2 B3/1/3 | C4/1/4 C4/1/4 D4/2/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/2/1 F4/2/4 | C4/4/1',
      chords: [['C', 'Am'], ['C', 'G'], ['F', 'G'], 'C', ['C', 'Am'], ['C', 'G'], ['F', 'G'], 'C', 'C', ['C', 'Am'], ['F', 'G'], 'C',
        ['C', 'G'], ['Am', 'G'], ['C', 'G'], ['Am', 'F'], 'C'],
      left: 'whole'
    },
    {
      // Engelse melodie uit de 16e eeuw. Melodie nagekeken met Mutopia, hier in a klein; links eenvoudige kwinten.
      id: 'greensleeves',
      title: 'Greensleeves',
      subtitle: 'Oud Engels liedje, links steeds dezelfde greep',
      level: 4, bpm: 66, meter: 1.5,
      melody:
        'R/1 A4/0.5/1 | C5/1/2 D5/0.5/3 | E5/0.75/4 F5/0.25/5 E5/0.5/4 | D5/1/3 B4/0.5/1 | G4/0.75/1 A4/0.25/2 B4/0.5/3 |' +
        'C5/1/5 A4/0.5/3 | A4/0.75/3 G#4/0.25/2 A4/0.5/3 | B4/1.5/4 | E4/1/1 A4/0.5/1 |' +
        'C5/1/2 D5/0.5/3 | E5/0.75/4 F5/0.25/5 E5/0.5/4 | D5/1/3 B4/0.5/1 | G4/0.75/1 A4/0.25/2 B4/0.5/3 |' +
        'C5/0.75/5 B4/0.25/4 A4/0.5/3 | G#4/0.75/2 F#4/0.25/1 G#4/0.5/2 | A4/1.5/3 | A4/1/3 R/0.5 |' +
        'G5/1.5/5 | G5/0.75/5 F#5/0.25/4 E5/0.5/3 | D5/1/3 B4/0.5/1 | G4/0.75/1 A4/0.25/2 B4/0.5/3 |' +
        'C5/1/5 A4/0.5/3 | A4/0.75/3 G#4/0.25/2 A4/0.5/3 | B4/1/4 G#4/0.5/2 | E4/1/1 R/0.5 |' +
        'G5/1.5/5 | G5/0.75/5 F5/0.25/4 E5/0.5/3 | D5/1/3 B4/0.5/1 | G4/0.75/1 A4/0.25/2 B4/0.5/3 |' +
        'C5/0.75/5 B4/0.25/4 A4/0.5/3 | G#4/0.75/2 F#4/0.25/1 G#4/0.5/2 | A4/1.5/3 | A4/1.5/3',
      left:
        'R/1.5 | A2+E3/1.5/5+1 | C3+G3/1.5/5+1 | G2+D3/1.5/5+1 | G2+D3/1.5/5+1 | A2+E3/1.5/5+1 | F2+C3/1.5/5+1 | E2+B2/1.5/5+1 | E2+B2/1.5/5+1 |' +
        'A2+E3/1.5/5+1 | C3+G3/1.5/5+1 | G2+D3/1.5/5+1 | G2+D3/1.5/5+1 | A2+E3/1.5/5+1 | E2+B2/1.5/5+1 | A2+E3/1.5/5+1 | A2+E3/1.5/5+1 |' +
        'C3+G3/1.5/5+1 | C3+G3/1.5/5+1 | G2+D3/1.5/5+1 | G2+D3/1.5/5+1 | A2+E3/1.5/5+1 | F2+C3/1.5/5+1 | E2+B2/1.5/5+1 | E2+B2/1.5/5+1 |' +
        'C3+G3/1.5/5+1 | C3+G3/1.5/5+1 | G2+D3/1.5/5+1 | G2+D3/1.5/5+1 | A2+E3/1.5/5+1 | E2+B2/1.5/5+1 | A2+E3/1.5/5+1 | A2+E3/1.5/5+1',
      chords: null
    },
    {
      // Johann Strauss jr., An der schönen blauen Donau op. 314 (1867). Alleen de bovenste noot van de melodie, in C.
      id: 'donau',
      title: 'An der schönen blauen Donau',
      subtitle: 'Strauss – de beroemde wals, met grote sprongen',
      level: 4, bpm: 132, meter: 3,
      melody:
        'R/2 C4/1/1 | C4/1/1 E4/1/3 G4/1/5 | G4/2/5 G5/1/5 | G5/2/5 E5/1/3 | E5/2/3 C4/1/1 | C4/1/1 E4/1/3 G4/1/5 | G4/2/5 G5/1/5 | G5/2/5 F5/1/4 | F5/2/4 B3/1/1 |' +
        'B3/1/1 D4/1/2 A4/1/5 | A4/2/5 A5/1/5 | A5/2/5 F5/1/3 | F5/2/3 B3/1/1 | B3/1/1 D4/1/2 A4/1/5 | A4/2/5 A5/1/5 | A5/2/5 E5/1/2 | E5/2/2 C4/1/1 |' +
        'C4/1/1 E4/1/2 G4/1/3 | C5/2/5 C6/1/5 | C6/2/5 G5/1/2 | G5/2/2 C4/1/1 | C4/1/1 E4/1/2 G4/1/3 | C5/2/5 C6/1/5 | C6/2/5 A5/1/3 | A5/2/3 D4/1/1 |' +
        'D4/1/1 F4/1/2 A4/1/4 | A4/3/4 | R/1 F#4/1/2 G4/1/3 | E5/3/5 | R/1 C5/1/5 E4/1/2 | E4/2/2 D4/1/1 | A4/2/5 G4/1/4 | C4/1.5/1 C5/0.5/5 C5/1/5 | C5/3/5',
      chords: ['C', 'C', 'C', 'C', 'C', 'C', 'G7', 'G7', 'G7', 'G7', 'G7', 'G7', 'G7', 'G7', 'C', 'C', 'C', 'C', 'C', 'C', 'C', 'C', 'Dm', 'Dm', 'Dm',
        'Dm', 'G7', 'G7', 'C', 'C', 'F', 'G', 'C', 'C'],
      left: 'whole'
    },
    {
      // R. Schumann, Album für die Jugend op. 68 nr. 1 (1848), maat 1-16. Links een octaaf lager, zonder de extra binnennoten rechts.
      id: 'schumann-melodie',
      title: 'Melodie',
      subtitle: 'Schumann – uit zijn Album voor de jeugd',
      level: 4, bpm: 84, meter: 4,
      melody:
        'E5/1/4 D5/1/3 C5/1/2 B4/1/1 | A4/0.5/1 C5/0.5/3 B4/0.5/2 D5/0.5/4 C5/1/3 G4/1/1 | G5/1/5 F5/1/4 E5/1/3 C5/1/1 | B4/1/3 A4/1/2 G4/1/1 R/1 |' +
        'E5/1/4 D5/1/3 C5/1/2 B4/1/1 | A4/0.5/1 C5/0.5/3 B4/0.5/2 D5/0.5/4 C5/1/3 G4/1/1 | G5/1/5 F5/1/4 E5/1/3 C5/1/1 | B4/1/3 A4/1/2 G4/1/1 R/1 |' +
        'D5/1/4 C5/1/3 B4/1/2 R/1 | F5/1/5 E5/1/4 D5/1/3 R/1 | A5/1/5 G5/1/4 F5/1/3 E5/1/2 | D5/0.5/1 F5/0.5/3 E5/0.5/2 G5/0.5/4 F5/1.5/3 D5/0.5/1 |' +
        'E5/1/4 D5/1/3 C5/1/2 B4/1/1 | A4/0.5/1 C5/0.5/3 B4/0.5/2 D5/0.5/4 C5/1/3 G4/1/1 | A5/1/5 G5/1/4 F5/1/3 E5/1/2 | D5/0.5/2 F5/0.5/4 B4/0.5/1 D5/0.5/3 C5/2/2',
      left:
        'C3/0.5/5 G3/0.5/1 F3/0.5/2 G3/0.5/1 E3/0.5/3 G3/0.5/1 C3/0.5/5 E3/0.5/3 | F3/0.5/2 D3/0.5/4 G3/0.5/1 F3/0.5/2 E3/0.5/3 F3/0.5/2 E3/0.5/3 D3/0.5/4 |' +
        'E3/0.5/3 G3/0.5/1 D3/0.5/4 G3/0.5/1 C3/0.5/5 G3/0.5/1 E3/0.5/3 G3/0.5/1 | D3/0.5/3 G3/0.5/1 C3/0.5/4 D3/0.5/3 B2/0.5/5 D3/0.5/3 G2/1/5 |' +
        'C3/0.5/5 G3/0.5/1 F3/0.5/2 G3/0.5/1 E3/0.5/3 G3/0.5/1 C3/0.5/5 E3/0.5/3 | F3/0.5/2 D3/0.5/4 G3/0.5/1 F3/0.5/2 E3/0.5/3 F3/0.5/2 E3/0.5/3 D3/0.5/4 |' +
        'E3/0.5/3 G3/0.5/1 D3/0.5/4 G3/0.5/1 C3/0.5/5 G3/0.5/1 E3/0.5/3 G3/0.5/1 | D3/0.5/3 G3/0.5/1 C3/0.5/4 D3/0.5/3 B2/0.5/5 D3/0.5/3 G2/1/5 |' +
        'F3/0.5/2 G3/0.5/1 E3/0.5/3 G3/0.5/1 D3/0.5/4 G3/0.5/1 F#3/0.5/2 G3/0.5/1 | D3/0.5/3 G3/0.5/1 C3/0.5/4 G3/0.5/1 B2/0.5/5 G3/0.5/1 F#3/0.5/2 G3/0.5/1 |' +
        'F3/0.5/2 G3/0.5/1 E3/0.5/3 G3/0.5/1 D3/0.5/4 G3/0.5/1 C3/0.5/5 G3/0.5/1 | B2/0.5/5 G3/0.5/1 C3/0.5/4 C#3/0.5/3 D3/1/2 G3/1/1 |' +
        'C3/0.5/5 G3/0.5/1 F3/0.5/2 G3/0.5/1 E3/0.5/3 G3/0.5/1 C3/0.5/5 E3/0.5/3 | F3/0.5/2 D3/0.5/4 G3/0.5/1 F3/0.5/2 E3/0.5/3 F3/0.5/2 E3/0.5/3 C3/0.5/5 |' +
        'F3/0.5/3 C4/0.5/1 E3/0.5/4 C4/0.5/1 D3/0.5/5 G3/0.5/1 C3/0.5/5 G3/0.5/1 | F3/0.5/4 A3/0.5/2 G3/0.5/3 F3/0.5/4 E3/0.5/3 G3/0.5/1 C3/1/5',
      chords: null
    },
    {
      // Musette in D (BWV Anh. 126), componist onbekend, uit het muziekboekje van Anna Magdalena Bach. Met herhaling van het begin.
      id: 'musette',
      title: 'Musette in D',
      subtitle: 'Uit het muziekboekje van Anna Magdalena Bach – net een doedelzak',
      level: 5, bpm: 76, meter: 2,
      melody: MUS_R1 + ' | ' +
        'C#5/0.25/2 D5/0.25/3 E5/0.5/4 C#5/0.25/2 D5/0.25/3 E5/0.5/4 | A5/0.5/5 E5/0.5/2 E5/1/2 | A5/0.5/5 E5/0.5/2 A5/0.5/5 E5/0.5/2 | D5/0.25/4 C#5/0.25/3 B4/0.25/2 A4/0.25/1 B4/0.5/4 E4/0.5/1 |' +
        'E5/0.5/5 D#5/0.5/4 E4/0.5/1 D5/1/4 | C#5/0.5/3 A5/0.5/5 G#5/0.5/4 | E5/0.5/5 D#5/0.5/4 E4/0.5/1 D5/1/4 | C#5/0.5/3 A5/0.5/5 G#5/0.5/4 |' +
        'E5/0.25/4 D#5/0.25/3 C#5/0.25/2 D#5/0.25/3 E5/0.25/4 D#5/0.25/3 C#5/0.25/2 D#5/0.25/3 | E5/0.5/5 G#4/0.5/2 A4/0.5/1 D5/0.5/4 | C#5/0.25/3 D5/0.25/4 E5/0.5/5 A4/0.5/2 D4/0.5/1 | C#4/0.25/2 D4/0.25/3 E4/0.5/4 A3/1/1 | ' + MUS_R1,
      left: MUS_L1 + ' | ' +
        'A2/0.5/5 A3/0.5/1 A2/0.5/5 A3/0.5/1 | A2/0.5/5 A3/0.5/1 A2/0.5/5 A3/0.5/1 | A2/0.5/5 A3/0.5/1 A2/0.5/5 A3/0.5/1 | A2/0.5/5 A3/0.5/1 E2/0.5/5 E3/0.5/1 |' +
        'E2/0.5/5 E3/0.5/1 E2/0.5/5 E3/0.5/1 | E2/0.5/5 E3/0.5/1 E2/0.5/5 E3/0.5/1 | E2/0.5/5 E3/0.5/1 E2/0.5/5 E3/0.5/1 | E2/0.5/5 E3/0.5/1 E2/0.5/5 E3/0.5/1 |' +
        'E2/0.5/5 E3/0.5/1 E2/0.5/5 E3/0.5/1 | E2/0.5/5 D3/0.5/1 C#3/0.5/2 D3/0.5/1 | E3/1/1 A2/0.5/5 D3/0.5/2 | C#3/0.25/3 D3/0.25/2 E3/0.5/1 A2/1/5 | ' + MUS_L1,
      chords: null
    },
    {
      // Christian Petzold, Menuet in G (BWV Anh. 114), uit het muziekboekje van Anna Magdalena Bach (1725).
      id: 'menuet',
      title: 'Menuet in G',
      subtitle: 'Petzold – uit het muziekboekje van Anna Magdalena Bach',
      level: 4, bpm: 96, meter: 3,
      melody:
        'D5/1/5 G4/0.5/1 A4/0.5/2 B4/0.5/3 C5/0.5/4 | D5/1/5 G4/1/1 G4/1/1 | E5/1/5 C5/0.5/1 D5/0.5/2 E5/0.5/3 F#5/0.5/4 | G5/1/5 G4/1/1 G4/1/1 |' +
        'C5/1/4 D5/0.5/5 C5/0.5/4 B4/0.5/3 A4/0.5/2 | B4/1/3 C5/0.5/4 B4/0.5/3 A4/0.5/2 G4/0.5/1 | F#4/1/2 G4/0.5/1 A4/0.5/2 B4/0.5/3 G4/0.5/1 | A4/3/2 |' +
        'D5/1/5 G4/0.5/1 A4/0.5/2 B4/0.5/3 C5/0.5/4 | D5/1/5 G4/1/1 G4/1/1 | E5/1/5 C5/0.5/1 D5/0.5/2 E5/0.5/3 F#5/0.5/4 | G5/1/5 G4/1/1 G4/1/1 |' +
        'C5/1/4 D5/0.5/5 C5/0.5/4 B4/0.5/3 A4/0.5/2 | B4/1/3 C5/0.5/4 B4/0.5/3 A4/0.5/2 G4/0.5/1 | A4/1/3 B4/0.5/4 A4/0.5/3 G4/0.5/2 F#4/0.5/1 | G4/3/2',
      left:
        'G3+B3+D4/2/5+3+1 A3/1/4 | B3/3/3 | C4/3/2 | B3/3/3 | A3/3/4 | G3/3/5 | D4/1/1 B3/1/3 G3/1/5 | D4/1/1 D3/0.5/5 C4/0.5/1 B3/0.5/2 A3/0.5/3 |' +
        'B3/2/2 A3/1/3 | G3/1/5 B3/1/3 G3/1/5 | C4/3/1 | B3/1/2 C4/0.5/1 B3/0.5/2 A3/0.5/3 G3/0.5/4 | A3/2/3 F#3/1/5 | G3/2/4 B3/1/2 | C4/1/2 D4/1/1 D3/1/5 | G3/2/1 G2/1/5',
      chords: null
    },
    {
      // Ludwig van Beethoven, Für Elise (WoO 59, 1810): het bekende begin, twee keer. Maat van 3/8.
      id: 'furelise',
      title: 'Für Elise',
      subtitle: 'Beethoven – het bekende begin, met snelle zestienden',
      level: 5, bpm: 56, meter: 1.5,
      melody: 'R/1 E5/0.25/5 D#5/0.25/4 | E5/0.25/5 D#5/0.25/4 E5/0.25/5 B4/0.25/2 D5/0.25/4 C5/0.25/3 | A4/0.5/1 R/0.25 C4/0.25/1 E4/0.25/2 A4/0.25/3 | B4/0.5/4 R/0.25 E4/0.25/1 G#4/0.25/3 B4/0.25/4 | C5/0.5/5 R/0.25 E4/0.25/1 E5/0.25/5 D#5/0.25/4 | E5/0.25/5 D#5/0.25/4 E5/0.25/5 B4/0.25/2 D5/0.25/4 C5/0.25/3 | A4/0.5/1 R/0.25 C4/0.25/1 E4/0.25/2 A4/0.25/3 | B4/0.5/4 R/0.25 E4/0.25/1 C5/0.25/5 B4/0.25/4 | A4/0.5/3 R/0.5 E5/0.25/5 D#5/0.25/4 | E5/0.25/5 D#5/0.25/4 E5/0.25/5 B4/0.25/2 D5/0.25/4 C5/0.25/3 | A4/0.5/1 R/0.25 C4/0.25/1 E4/0.25/2 A4/0.25/3 | B4/0.5/4 R/0.25 E4/0.25/1 G#4/0.25/3 B4/0.25/4 | C5/0.5/5 R/0.25 E4/0.25/1 E5/0.25/5 D#5/0.25/4 | E5/0.25/5 D#5/0.25/4 E5/0.25/5 B4/0.25/2 D5/0.25/4 C5/0.25/3 | A4/0.5/1 R/0.25 C4/0.25/1 E4/0.25/2 A4/0.25/3 | B4/0.5/4 R/0.25 E4/0.25/1 C5/0.25/5 B4/0.25/4 | A4/1.5/3',
      left: 'R/1.5 | R/1.5 | A2/0.25/5 E3/0.25/2 A3/0.25/1 R/0.75 | E2/0.25/5 E3/0.25/2 G#3/0.25/1 R/0.75 | A2/0.25/5 E3/0.25/2 A3/0.25/1 R/0.75 | R/1.5 | A2/0.25/5 E3/0.25/2 A3/0.25/1 R/0.75 | E2/0.25/5 E3/0.25/2 G#3/0.25/1 R/0.75 | A2/0.25/5 E3/0.25/2 A3/0.25/1 R/0.75 | R/1.5 | A2/0.25/5 E3/0.25/2 A3/0.25/1 R/0.75 | E2/0.25/5 E3/0.25/2 G#3/0.25/1 R/0.75 | A2/0.25/5 E3/0.25/2 A3/0.25/1 R/0.75 | R/1.5 | A2/0.25/5 E3/0.25/2 A3/0.25/1 R/0.75 | E2/0.25/5 E3/0.25/2 G#3/0.25/1 R/0.75 | A2/0.25/5 E3/0.25/2 A3/1/1',
      chords: null
    },
    {
      // Edvard Grieg, In de hal van de Bergkoning (Peer Gynt, 1875). Het thema, hier in a-klein.
      id: 'bergkoning',
      title: 'In de hal van de Bergkoning',
      subtitle: 'Grieg – sluipend thema met zwarte toetsen',
      level: 4, bpm: 100, meter: 4,
      melody: 'A3/0.5/1 B3/0.5/2 C4/0.5/3 D4/0.5/4 E4/0.5/5 C4/0.5/3 E4/1/5 | D#4/0.5/4 B3/0.5/2 D#4/1/4 D4/0.5/4 A#3/0.5/2 D4/1/4 | A3/0.5/1 B3/0.5/2 C4/0.5/3 D4/0.5/4 E4/0.5/5 C4/0.5/3 E4/0.5/5 A4/0.5/5 | G4/0.5/5 E4/0.5/3 C4/0.5/1 E4/0.5/3 G4/2/5 | A3/0.5/1 B3/0.5/2 C4/0.5/3 D4/0.5/4 E4/0.5/5 C4/0.5/3 E4/1/5 | D#4/0.5/4 B3/0.5/2 D#4/1/4 D4/0.5/4 A#3/0.5/2 D4/1/4 | A3/0.5/1 B3/0.5/2 C4/0.5/3 D4/0.5/4 E4/0.5/5 C4/0.5/3 E4/0.5/5 A4/0.5/5 | G4/0.5/5 E4/0.5/3 C4/0.5/1 E4/0.5/3 G4/2/5 | E4/0.5/1 F#4/0.5/2 G#4/0.5/3 A4/0.5/4 B4/0.5/5 G#4/0.5/3 B4/1/5 | C5/0.5/5 G#4/0.5/2 C5/1/5 B4/0.5/4 G#4/0.5/2 B4/1/4 | E4/0.5/1 F#4/0.5/2 G#4/0.5/3 A4/0.5/4 B4/0.5/5 G#4/0.5/3 B4/1/5 | C5/0.5/5 G#4/0.5/2 C5/1/5 B4/2/4 | A3/0.5/1 B3/0.5/2 C4/0.5/3 D4/0.5/4 E4/0.5/5 C4/0.5/3 E4/1/5 | D#4/0.5/4 B3/0.5/2 D#4/1/4 D4/0.5/4 A#3/0.5/2 D4/1/4 | A3/0.5/1 B3/0.5/2 C4/0.5/3 D4/0.5/4 E4/0.5/5 C4/0.5/3 E4/0.5/5 A4/0.5/5 | G4/0.5/5 E4/0.5/3 C4/0.5/1 E4/0.5/3 G4/2/5 | A3/4/1',
      left: 'A2/2/5 E3/2/1 | A2/2/5 E3/2/1 | A2/2/5 E3/2/1 | C3/2/5 G3/2/1 | A2/2/5 E3/2/1 | A2/2/5 E3/2/1 | A2/2/5 E3/2/1 | C3/2/5 G3/2/1 | E3/2/5 B3/2/1 | C3/1/5 G#3/1/1 E3/1/3 B3/1/1 | E3/2/5 B3/2/1 | C3/1/5 G#3/1/1 E3/2/5 | A2/2/5 E3/2/1 | A2/2/5 E3/2/1 | A2/2/5 E3/2/1 | C3/2/5 G3/2/1 | A2/4/5',
      chords: null
    },
    // ---- Korte oefeningen voor het leerpad (zelf gemaakt). Staan niet bij Vrij spelen. ----
    {
      id: 'ex-alleen-c', exercise: true,
      title: 'Oefening: alleen de C',
      subtitle: 'Eén toets, en luister naar de muziek eromheen',
      level: 1, bpm: 70, meter: 4,
      melody: 'C4/2/1 C4/2/1 | C4/4/1 | C4/2/1 C4/2/1 | C4/4/1 | C4/1/1 C4/1/1 C4/2/1 | C4/4/1 | C4/2/1 C4/2/1 | C4/4/1',
      left: 'whole',
      chords: ['C', 'F', 'C', 'G', 'C', 'F', 'G', 'C']
    },
    {
      id: 'ex-c-d', exercise: true,
      title: 'Oefening: C en D',
      subtitle: 'Duim en wijsvinger om de beurt',
      level: 1, bpm: 72, meter: 4,
      melody: 'C4/2/1 D4/2/2 | C4/4/1 | D4/2/2 C4/2/1 | D4/4/2 | C4/2/1 D4/2/2 | C4/2/1 D4/2/2 | D4/2/2 D4/2/2 | C4/4/1',
      left: 'whole',
      chords: ['C', 'C', 'G', 'G', 'C', ['C', 'G'], 'G', 'C']
    },
    {
      id: 'ex-belletje', exercise: true,
      title: 'Oefening: belletje C – D',
      subtitle: 'Iets sneller heen en weer, als een belletje',
      level: 1, bpm: 76, meter: 4,
      melody: 'C4/1/1 D4/1/2 C4/1/1 D4/1/2 | C4/4/1 | D4/1/2 C4/1/1 D4/1/2 C4/1/1 | D4/4/2 | C4/1/1 C4/1/1 D4/1/2 D4/1/2 | C4/2/1 D4/2/2 | D4/1/2 C4/1/1 D4/1/2 C4/1/1 | C4/4/1',
      left: 'whole',
      chords: [['C', 'G'], 'C', ['G', 'C'], 'G', ['C', 'G'], ['C', 'G'], ['G', 'C'], 'C']
    },
    {
      id: 'ex-links-c', exercise: true,
      title: 'Oefening: links de C',
      subtitle: 'Je linkerpink speelt de lage C',
      level: 1, bpm: 70, meter: 4,
      melody: 'E4/4/3 | G4/4/5 | E4/4/3 | C4/4/1',
      left: 'C3/4/5 | C3/2/5 C3/2/5 | C3/4/5 | C3/4/5',
      chords: ['C', 'C', 'C', 'C']
    },
    {
      id: 'ex-links-cd', exercise: true,
      title: 'Oefening: links C en D',
      subtitle: 'Pink en ringvinger om de beurt',
      level: 1, bpm: 72, meter: 4,
      melody: 'E4/4/3 | F4/4/4 | E4/4/3 | F4/4/4 | E4/4/3 | F4/2/4 E4/2/3 | D4/4/2 | E4/4/3',
      left: 'C3/4/5 | D3/4/4 | C3/2/5 C3/2/5 | D3/4/4 | C3/2/5 D3/2/4 | D3/2/4 C3/2/5 | D3/4/4 | C3/4/5',
      chords: ['C', 'Dm', 'C', 'Dm', 'C', ['Dm', 'C'], 'Dm', 'C']
    },
    {
      id: 'ex-bes-liedje', exercise: true, flats: true,
      title: 'Oefening: liedje met B♭',
      subtitle: 'F-positie, de B♭ komt steeds terug',
      level: 2, bpm: 84, meter: 4,
      melody: 'A4/1/3 Bb4/1/4 C5/2/5 | Bb4/1/4 A4/1/3 G4/2/2 | F4/1/1 G4/1/2 A4/1/3 Bb4/1/4 | A4/2/3 G4/2/2 |' +
        'A4/1/3 Bb4/1/4 C5/2/5 | Bb4/1/4 A4/1/3 G4/2/2 | A4/1/3 G4/1/2 Bb4/1/4 G4/1/2 | F4/4/1',
      left: 'whole',
      chords: ['F', 'C7', 'F', ['F', 'C7'], 'F', 'Bb', 'C7', 'F']
    },
    {
      id: 'ex-ladder-liedje', exercise: true,
      title: 'Oefening: toonladder in een liedje',
      subtitle: 'Duim onderdoor, en vinger 3 eroverheen terug',
      level: 2, bpm: 84, meter: 4,
      melody: 'C4/1/1 D4/1/2 E4/1/3 F4/1/1 | G4/1/2 A4/1/3 G4/2/2 | F4/1/1 E4/1/3 D4/1/2 C4/1/1 | E4/2/3 C4/2/1 |' +
        'E4/1/3 F4/1/1 G4/1/2 A4/1/3 | B4/1/4 C5/1/5 G4/2/2 | A4/1/3 G4/1/2 F4/1/1 E4/1/3 | D4/1/2 E4/1/3 C4/2/1',
      left: 'whole',
      chords: ['C', 'C', 'G7', 'C', ['C', 'F'], ['G', 'C'], ['F', 'C'], ['G', 'C']]
    },
    {
      id: 'ex-wals-g', exercise: true,
      title: 'Oefening: wals in G',
      subtitle: 'Rechts duim op de G, links lange noten van drie tellen',
      level: 2, bpm: 92, meter: 3,
      melody: 'G4/1/1 B4/1/3 D5/1/5 | C5/1/4 B4/1/3 A4/1/2 | B4/1/3 G4/1/1 B4/1/3 | A4/3/2 |' +
        'G4/1/1 A4/1/2 B4/1/3 | C5/1/4 A4/1/2 C5/1/4 | A4/1/2 B4/1/3 A4/1/2 | G4/3/1',
      left: 'G3/3/5 | C4/3/2 | B3/3/3 | D4/3/1 | G3/3/5 | A3/3/4 | D4/3/1 | G3/3/5',
      chords: ['G', 'C', 'G', 'D', 'G', 'Am', 'D', 'G']
    },
    {
      id: 'ex-wals-g8', exercise: true,
      title: 'Oefening: achtsten in drie tellen',
      subtitle: 'Twee snelle noten op één tel, zoals straks in het Menuet',
      level: 3, bpm: 84, meter: 3,
      melody: 'G4/0.5/1 A4/0.5/2 B4/1/3 G4/1/1 | A4/0.5/2 B4/0.5/3 C5/1/4 A4/1/2 | B4/0.5/3 C5/0.5/4 D5/1/5 B4/1/3 | A4/3/2 |' +
        'D5/0.5/5 C5/0.5/4 B4/1/3 D5/1/5 | C5/0.5/4 B4/0.5/3 A4/1/2 C5/1/4 | B4/0.5/3 A4/0.5/2 G4/0.5/1 A4/0.5/2 B4/0.5/3 A4/0.5/2 | G4/3/1',
      left: 'G3/3/5 | C4/3/2 | B3/3/3 | D4/3/1 | G3/3/5 | A3/3/4 | D4/3/1 | G3/3/5',
      chords: ['G', 'C', 'G', 'D', 'G', 'Am', 'D', 'G']
    },
    {
      id: 'ex-tweestemmig', exercise: true,
      title: 'Oefening: twee stemmen',
      subtitle: 'Beide handen spelen een eigen melodietje',
      level: 3, bpm: 80, meter: 3,
      melody: 'G4/1/1 A4/1/2 B4/1/3 | C5/2/4 B4/1/3 | A4/1/2 B4/1/3 C5/1/4 | D5/3/5 |' +
        'B4/1/3 A4/1/2 G4/1/1 | C5/1/4 B4/1/3 A4/1/2 | B4/1/3 A4/2/2 | G4/3/1',
      left: 'D4/1/1 C4/1/2 B3/1/3 | A3/2/4 G3/1/5 | C4/1/2 B3/1/3 A3/1/4 | G3/1/5 B3/1/3 D4/1/1 |' +
        'D4/1/1 C4/1/2 B3/1/3 | A3/1/4 B3/1/3 C4/1/2 | G3/1/5 D4/2/1 | G3/3/5',
      chords: null
    },
    {
      id: 'ex-trapje', exercise: true,
      title: 'Oefening: trapje C – D – E',
      subtitle: 'Stapjes omhoog en omlaag',
      level: 1, bpm: 88, meter: 4,
      melody: 'C4/1/1 D4/1/2 E4/1/3 D4/1/2 | C4/1/1 D4/1/2 E4/2/3 | E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/1/3 D4/1/2 C4/2/1 |C4/1/1 C4/1/1 D4/1/2 D4/1/2 | E4/1/3 E4/1/3 D4/2/2 | E4/1/3 D4/1/2 C4/1/1 D4/1/2 | C4/4/1',
      left: 'whole',
      chords: ['C', 'C', 'C', ['G', 'C'], 'C', 'G', 'C', 'C']
    },
    {
      id: 'ex-lang-kort', exercise: true,
      title: 'Oefening: lang en kort',
      subtitle: 'Halve en hele noten: blijf tellen',
      level: 1, bpm: 88, meter: 4,
      melody: 'C4/2/1 D4/2/2 | E4/4/3 | D4/2/2 C4/2/1 | D4/4/2 | E4/2/3 E4/2/3 | D4/2/2 D4/2/2 | C4/2/1 D4/2/2 | C4/4/1',
      left: 'whole',
      chords: ['C', 'C', 'G', 'G', 'C', 'G', ['C', 'G'], 'C']
    },
    {
      id: 'ex-sprong-g', exercise: true,
      title: 'Oefening: sprongetjes naar G',
      subtitle: 'Van C naar E naar G',
      level: 1, bpm: 88, meter: 4,
      melody: 'C4/1/1 E4/1/3 G4/2/5 | G4/1/5 E4/1/3 C4/2/1 | C4/1/1 D4/1/2 E4/1/3 G4/1/5 | G4/4/5 |G4/1/5 E4/1/3 D4/1/2 C4/1/1 | E4/1/3 D4/1/2 C4/2/1 | C4/1/1 E4/1/3 G4/1/5 E4/1/3 | C4/4/1',
      left: 'whole',
      chords: ['C', 'C', 'C', 'G', 'C', ['G', 'C'], 'C', 'C']
    },
    {
      id: 'ex-links-cg', exercise: true,
      title: 'Oefening: links C en G',
      subtitle: 'Je linkerhand wisselt tussen C en G',
      level: 1, bpm: 84, meter: 4,
      melody: 'E4/4/3 | E4/4/3 | D4/4/2 | E4/4/3 | E4/4/3 | E4/4/3 | D4/4/2 | C4/4/1',
      left: 'C3/2/5 C3/2/5 | C3/1/5 G3/1/1 C3/2/5 | G3/2/1 G3/2/1 | C3/4/5 | C3/2/5 G3/2/1 | C3/2/5 G3/2/1 | G3/1/1 G3/1/1 G3/2/1 | C3/4/5',
      chords: ['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C']
    },
    {
      id: 'ex-samen-c', exercise: true,
      title: 'Oefening: samen op de 1',
      subtitle: 'Links speelt alleen een lange C, precies samen met rechts',
      level: 1, bpm: 80, meter: 4,
      melody: 'C4/1/1 D4/1/2 E4/1/3 D4/1/2 | C4/4/1 | E4/1/3 D4/1/2 C4/1/1 D4/1/2 | E4/4/3 |C4/1/1 D4/1/2 E4/1/3 D4/1/2 | C4/2/1 E4/2/3 | D4/1/2 D4/1/2 E4/1/3 D4/1/2 | C4/4/1',
      left: 'C3/4/5 | C3/4/5 | C3/4/5 | C3/4/5 | C3/4/5 | C3/4/5 | C3/4/5 | C3/4/5',
      chords: ['C', 'C', 'C', 'C', 'C', 'C', 'C', 'C']
    },
    {
      id: 'ex-vijf', exercise: true,
      title: 'Oefening: vijf vingers',
      subtitle: 'C tot G op en neer – met rechts, links of samen',
      level: 1, bpm: 88, meter: 4,
      melody: 'C4/1/1 D4/1/2 E4/1/3 F4/1/4 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 D4/1/2 E4/1/3 F4/1/4 | G4/4/5 |G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/1/1 D4/1/2 E4/1/3 F4/1/4 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/4/1',
      left: 'C3/1/5 D3/1/4 E3/1/3 F3/1/2 | G3/1/1 F3/1/2 E3/1/3 D3/1/4 | C3/1/5 D3/1/4 E3/1/3 F3/1/2 | G3/4/1 |G3/1/1 F3/1/2 E3/1/3 D3/1/4 | C3/1/5 D3/1/4 E3/1/3 F3/1/2 | G3/1/1 F3/1/2 E3/1/3 D3/1/4 | C3/4/5',
      chords: ['C', ['G', 'C'], 'C', 'G', 'G', ['C', 'F'], 'G', 'C']
    },
    {
      id: 'ex-tot-a', exercise: true,
      title: 'Oefening: tot de A',
      subtitle: 'Je pink reikt even naar de A',
      level: 1, bpm: 88, meter: 4,
      melody: 'C4/1/1 E4/1/2 G4/1/4 A4/1/5 | G4/2/4 E4/2/2 | F4/1/3 A4/1/5 G4/1/4 F4/1/3 | E4/4/2 |A4/1/5 G4/1/4 F4/1/3 E4/1/2 | F4/1/3 G4/1/4 A4/2/5 | G4/1/4 F4/1/3 E4/1/2 D4/1/1 | C4/4/1',
      left: 'whole',
      chords: ['C', 'C', 'F', 'C', 'F', ['F', 'C'], 'G', 'C']
    },
    {
      id: 'ex-achtsten', exercise: true,
      title: 'Oefening: snelle achtsten',
      subtitle: 'Twee noten op één tel: tel 1-en-2-en',
      level: 1, bpm: 84, meter: 4,
      melody: 'C4/0.5/1 C4/0.5/1 D4/0.5/2 D4/0.5/2 E4/0.5/3 E4/0.5/3 D4/0.5/2 D4/0.5/2 | C4/1/1 E4/1/3 C4/2/1 |E4/0.5/3 E4/0.5/3 F4/0.5/4 F4/0.5/4 G4/0.5/5 G4/0.5/5 F4/0.5/4 F4/0.5/4 | E4/1/3 D4/1/2 C4/2/1 |G4/0.5/5 F4/0.5/4 E4/0.5/3 D4/0.5/2 C4/1/1 E4/1/3 | G4/0.5/5 F4/0.5/4 E4/0.5/3 D4/0.5/2 C4/2/1',
      left: 'whole',
      chords: ['C', 'C', 'C', ['G', 'C'], 'C', ['G', 'C']]
    },
    {
      id: 'ex-herhaal', exercise: true,
      title: 'Oefening: dezelfde noot',
      subtitle: 'Vier keer dezelfde toets, netjes gelijk',
      level: 1, bpm: 92, meter: 4,
      melody: 'G4/1/5 G4/1/5 G4/1/5 G4/1/5 | F4/1/4 F4/1/4 F4/2/4 | E4/1/3 E4/1/3 E4/1/3 E4/1/3 | D4/1/2 D4/1/2 D4/2/2 |E4/1/3 E4/1/3 F4/1/4 F4/1/4 | G4/1/5 G4/1/5 A4/2/5 | G4/1/5 F4/1/4 E4/1/3 D4/1/2 | C4/4/1',
      left: 'whole',
      chords: ['C', 'F', 'C', 'G', 'C', ['C', 'F'], 'G', 'C']
    },
    {
      id: 'ex-wals', exercise: true,
      title: 'Oefening: tel 1-2-3',
      subtitle: 'Driekwartsmaat: de eerste tel is de belangrijkste',
      level: 1, bpm: 100, meter: 3,
      melody: 'C4/3/1 | E4/3/3 | G4/2/5 E4/1/3 | C4/3/1 | D4/1/2 E4/1/3 F4/1/4 | G4/3/5 | F4/1/4 E4/1/3 D4/1/2 | C4/3/1',
      left: 'whole',
      chords: ['C', 'C', 'C', 'C', 'G7', 'C', 'G7', 'C']
    },
    {
      id: 'ex-duim', exercise: true,
      title: 'Oefening: duim naar de G',
      subtitle: 'Je duim speelt de G onder de C',
      level: 1, bpm: 88, meter: 4,
      melody: 'C4/1/2 G3/1/1 C4/2/2 | D4/1/3 C4/1/2 G3/2/1 | C4/1/2 D4/1/3 E4/1/4 C4/1/2 | G3/4/1 |G3/1/1 C4/1/2 D4/1/3 E4/1/4 | E4/1/4 D4/1/3 C4/2/2 | D4/1/3 C4/1/2 G3/1/1 G3/1/1 | C4/4/2',
      left: 'whole',
      chords: ['C', 'G', 'C', 'G', 'C', 'C', 'G', 'C']
    },
    {
      id: 'ex-fis', exercise: true,
      title: 'Oefening: de zwarte F♯',
      subtitle: 'D-positie: je middelvinger op de zwarte toets',
      level: 1, bpm: 88, meter: 4,
      melody: 'D4/1/1 E4/1/2 F#4/1/3 G4/1/4 | A4/1/5 G4/1/4 F#4/1/3 E4/1/2 | D4/1/1 F#4/1/3 A4/1/5 F#4/1/3 | D4/4/1 |A4/1/5 G4/1/4 F#4/1/3 G4/1/4 | A4/2/5 A4/2/5 | F#4/1/3 E4/1/2 D4/1/1 E4/1/2 | D4/4/1',
      left: 'whole',
      chords: ['D', 'A', 'D', 'D', 'D', 'D', ['D', 'A'], 'D']
    },
    {
      id: 'ex-rust', exercise: true,
      title: 'Oefening: rust op de 1',
      subtitle: 'Tel de 1 in je hoofd, en speel dan',
      level: 1, bpm: 96, meter: 4,
      melody: 'R/1 C4/1/1 E4/1/3 G4/1/5 | G4/4/5 | R/1 G4/1/5 E4/1/3 C4/1/1 | C4/4/1 |R/1 D4/1/2 F4/1/4 G4/1/5 | E4/4/3 | R/1 E4/1/3 D4/1/2 E4/1/3 | C4/4/1',
      left: 'whole',
      chords: ['C', 'C', 'C', 'C', 'G', 'C', 'G', 'C']
    },
    {
      id: 'ex-g-pos', exercise: true,
      title: 'Oefening: G-positie',
      subtitle: 'Duim op de lage G, dan terug naar de C',
      level: 1, bpm: 88, meter: 4,
      melody: 'G3/1/1 A3/1/2 B3/1/3 C4/1/4 | D4/1/5 C4/1/4 B3/1/3 A3/1/2 | G3/1/1 B3/1/3 D4/1/5 B3/1/3 | G3/4/1 |C4/1/1 D4/1/2 E4/1/3 D4/1/2 | C4/2/1 E4/2/3 | D4/1/2 C4/1/1 D4/1/2 E4/1/3 | C4/4/1',
      left: 'whole',
      chords: ['G', 'D', 'G', 'G', 'C', 'C', 'G', 'C']
    },
    {
      id: 'ex-akkoord', exercise: true,
      title: 'Oefening: akkoorden met links',
      subtitle: 'Links drie toetsen tegelijk: C, F en G',
      level: 1, bpm: 76, meter: 4,
      melody: 'E4/2/3 G4/2/5 | F4/2/4 A4/2/5 | D4/2/2 G4/2/5 | E4/4/3 | C4/2/1 E4/2/3 | F4/2/4 C4/2/1 | D4/2/2 F4/2/4 | E4/4/3',
      left: 'C3+E3+G3/4/5+3+1 | C3+F3+A3/4/5+2+1 | B2+D3+G3/4/5+3+1 | C3+E3+G3/4/5+3+1 | C3+E3+G3/4/5+3+1 | C3+F3+A3/4/5+2+1 | B2+D3+G3/4/5+3+1 | C3+E3+G3/4/5+3+1',
      chords: ['C', 'F', 'G', 'C', 'C', 'F', 'G7', 'C']
    },
    // Popakkoorden: zelf gemaakte oefeningen en liedjes met C, G, Am en F.
    {
      id: 'ex-pop-grepen', exercise: true,
      title: 'Oefening: vier popakkoorden',
      subtitle: 'C, Am, F en G: steeds maar een paar vingers verplaatsen',
      level: 2, bpm: 72, meter: 4,
      melody:
        'E4/4/3 | G4/4/5 | E4/4/3 | C4/4/1 | F4/4/4 | C4/4/1 |' +
        'D4/4/2 | G4/4/5 | E4/2/3 D4/2/2 | C4/2/1 F4/2/4 | E4/2/3 D4/2/2 | C4/4/1',
      left:
        'C3+E3+G3/4/5+3+1 | C3+E3+G3/4/5+3+1 | C3+E3+A3/4/5+3+1 | C3+E3+A3/4/5+3+1 | C3+F3+A3/4/5+2+1 | C3+F3+A3/4/5+2+1 |' +
        'B2+D3+G3/4/5+3+1 | B2+D3+G3/4/5+3+1 | C3+E3+G3/2/5+3+1 B2+D3+G3/2/5+3+1 | C3+E3+A3/2/5+3+1 C3+F3+A3/2/5+2+1 | C3+E3+G3/2/5+3+1 B2+D3+G3/2/5+3+1 | C3+E3+G3/4/5+3+1',
      chords: ['C', 'C', 'Am', 'Am', 'F', 'F', 'G', 'G', ['C', 'G'], ['Am', 'F'], ['C', 'G'], 'C']
    },
    {
      id: 'ex-pop-ritme', exercise: true,
      title: 'Oefening: popritme met links',
      subtitle: 'Lang, kort, kort: tel 1-2, 3, 4',
      level: 2, bpm: 80, meter: 4,
      melody:
        'E4/2/3 G4/2/5 | D4/4/2 | C4/2/1 E4/2/3 | F4/4/4 |' +
        'G4/2/5 E4/2/3 | D4/4/2 | E4/2/3 C4/2/1 | C4/4/1',
      left:
        'C3+E3+G3/2/5+3+1 C3+E3+G3/1/5+3+1 C3+E3+G3/1/5+3+1 | B2+D3+G3/2/5+3+1 B2+D3+G3/1/5+3+1 B2+D3+G3/1/5+3+1 | C3+E3+A3/2/5+3+1 C3+E3+A3/1/5+3+1 C3+E3+A3/1/5+3+1 | C3+F3+A3/2/5+2+1 C3+F3+A3/1/5+2+1 C3+F3+A3/1/5+2+1 |' +
        'C3+E3+G3/2/5+3+1 C3+E3+G3/1/5+3+1 C3+E3+G3/1/5+3+1 | B2+D3+G3/2/5+3+1 B2+D3+G3/1/5+3+1 B2+D3+G3/1/5+3+1 | C3+E3+A3/2/5+3+1 C3+E3+A3/1/5+3+1 C3+E3+A3/1/5+3+1 | C3+F3+A3/2/5+2+1 C3+F3+A3/1/5+2+1 C3+F3+A3/1/5+2+1',
      chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F']
    },
    {
      id: 'ex-pop-gebroken', exercise: true,
      title: 'Oefening: gebroken akkoorden',
      subtitle: 'Eerst langzaam, daarna twee keer zo snel',
      level: 3, bpm: 72, meter: 4,
      melody:
        'E4/4/3 | D4/4/2 | C4/4/1 | F4/4/4 |' +
        'G4/4/5 | D4/4/2 | E4/4/3 | F4/2/4 D4/2/2 | C4/4/1',
      left:
        'C3/1/5 E3/1/3 G3/1/1 E3/1/3 | B2/1/5 D3/1/3 G3/1/1 D3/1/3 | C3/1/5 E3/1/3 A3/1/1 E3/1/3 | C3/1/5 F3/1/2 A3/1/1 F3/1/2 |' +
        'C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 | B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 | C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 | C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 | C3+E3+G3/4/5+3+1',
      chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'C']
    },
    {
      id: 'zomerwind',
      title: 'Zomerwind',
      subtitle: 'Zelfgemaakt popliedje met vier akkoorden',
      level: 3, bpm: 92, meter: 4,
      melody:
        'E4/1/3 G4/1/5 E4/1/3 D4/1/2 | D4/1.5/2 E4/0.5/3 D4/2/2 | C4/1/1 E4/1/3 C4/1/1 D4/1/2 | C4/3/1 R/1 | E4/1/3 G4/1/5 G4/1/5 E4/1/3 | D4/1.5/2 E4/0.5/3 G4/2/5 | E4/1/3 D4/1/2 C4/1/1 E4/1/3 | F4/2/4 C4/2/1 |' +
        'G4/1.5/5 G4/0.5/5 E4/1/3 G4/1/5 | D4/1.5/2 D4/0.5/2 G4/2/5 | E4/1.5/3 E4/0.5/3 D4/1/2 C4/1/1 | F4/1/4 E4/1/3 C4/2/1 | G4/1.5/5 G4/0.5/5 E4/1/3 G4/1/5 | D4/1/2 E4/1/3 D4/2/2 | F4/1/4 E4/1/3 D4/1/2 D4/1/2 | C4/4/1',
      left:
        'C3+E3+G3/4/5+3+1 | B2+D3+G3/4/5+3+1 | C3+E3+A3/4/5+3+1 | C3+F3+A3/4/5+2+1 | C3+E3+G3/4/5+3+1 | B2+D3+G3/4/5+3+1 | C3+E3+A3/4/5+3+1 | C3+F3+A3/4/5+2+1 |' +
        'C3+E3+G3/4/5+3+1 | B2+D3+G3/4/5+3+1 | C3+E3+A3/4/5+3+1 | C3+F3+A3/4/5+2+1 | C3+E3+G3/4/5+3+1 | B2+D3+G3/4/5+3+1 | C3+F3+A3/2/5+2+1 B2+D3+G3/2/5+3+1 | C3+E3+G3/4/5+3+1',
      chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G', ['F', 'G'], 'C']
    },
    {
      id: 'sterrenzee',
      title: 'Sterren boven zee',
      subtitle: 'Zelfgemaakt rustig popliedje met gebroken akkoorden',
      level: 4, bpm: 76, meter: 4,
      melody:
        'E4/3/3 D4/0.5/2 C4/0.5/1 | C4/2/1 F4/2/4 | E4/3/3 F4/0.5/4 E4/0.5/3 | D4/4/2 | E4/2/3 G4/1/5 E4/1/3 | F4/2/4 C4/2/1 | G4/2/5 E4/2/3 | D4/4/2 |' +
        'E4/1/3 E4/1/3 G4/1/5 E4/1/3 | F4/1.5/4 E4/0.5/3 C4/2/1 | E4/1/3 E4/1/3 G4/1/5 E4/1/3 | D4/1.5/2 E4/0.5/3 D4/2/2 | C4/1/1 D4/1/2 E4/2/3 | F4/2/4 E4/1/3 D4/1/2 | D4/2/2 G4/2/5 | C4/4/1',
      left:
        'C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 | C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 | C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 | B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 | C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 | C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 | C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 | B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 |' +
        'C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 | C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 | C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 G3/0.5/1 E3/0.5/3 | B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 | C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 C3/0.5/5 E3/0.5/3 A3/0.5/1 E3/0.5/3 | C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 C3/0.5/5 F3/0.5/2 A3/0.5/1 F3/0.5/2 | B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 B2/0.5/5 D3/0.5/3 G3/0.5/1 D3/0.5/3 | C3+E3+G3/4/5+3+1',
      chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'C']
    },
    {
      id: 'ex-toonladder', exercise: true,
      title: 'Oefening: toonladder van C',
      subtitle: 'Je duim kruipt onder je hand door',
      level: 1, bpm: 80, meter: 4,
      melody: 'C4/1/1 D4/1/2 E4/1/3 F4/1/1 | G4/1/2 A4/1/3 B4/1/4 C5/1/5 | C5/1/5 B4/1/4 A4/1/3 G4/1/2 | F4/1/1 E4/1/3 D4/1/2 C4/1/1 |' +
        'E4/1/3 F4/1/1 G4/1/2 A4/1/3 | B4/1/4 C5/1/5 B4/1/4 A4/1/3 | G4/1/2 F4/1/1 E4/1/3 D4/1/2 | C4/4/1',
      left: 'C3/1/5 D3/1/4 E3/1/3 F3/1/2 | G3/1/1 A3/1/3 B3/1/2 C4/1/1 | C4/1/1 B3/1/2 A3/1/3 G3/1/1 | F3/1/2 E3/1/3 D3/1/4 C3/1/5 |' +
        'E3/1/3 F3/1/2 G3/1/1 A3/1/3 | B3/1/2 C4/1/1 B3/1/2 A3/1/3 | G3/1/1 F3/1/2 E3/1/3 D3/1/4 | C3/4/5',
      chords: ['C', ['C', 'G'], ['C', 'G'], ['F', 'C'], 'C', ['G', 'C'], ['C', 'G'], 'C']
    },
    {
      id: 'ex-opmaat', exercise: true,
      title: 'Oefening: de opmaat',
      subtitle: 'Tel 1-2-3 en speel op 4: het liedje begint vóór de maatstreep',
      level: 1, bpm: 88, meter: 4,
      melody: 'R/3 G4/1/5 | E4/2/3 E4/1/3 F4/1/4 | G4/3/5 G4/1/5 | F4/1/4 E4/1/3 D4/1/2 C4/1/1 | D4/3/2 G4/1/5 |' +
        'E4/2/3 E4/1/3 F4/1/4 | G4/2/5 E4/1/3 C4/1/1 | D4/2/2 E4/1/3 D4/1/2 | C4/4/1',
      chords: ['C', 'C', 'C', ['F', 'C'], 'G', 'C', 'C', 'G', 'C'],
      left: 'whole'
    },
    {
      id: 'ex-bes', exercise: true, flats: true,
      title: 'Oefening: de zwarte B♭',
      subtitle: 'F-positie: je ringvinger speelt de B♭',
      level: 1, bpm: 84, meter: 4,
      melody: 'F4/1/1 G4/1/2 A4/1/3 Bb4/1/4 | C5/2/5 A4/2/3 | Bb4/1/4 A4/1/3 G4/1/2 Bb4/1/4 | A4/4/3 |' +
        'C5/1/5 Bb4/1/4 A4/1/3 G4/1/2 | F4/2/1 A4/2/3 | G4/1/2 A4/1/3 Bb4/1/4 G4/1/2 | F4/4/1',
      left: 'F3/4/2 | F3/4/2 | C3/4/5 | F3/4/2 | F3/4/2 | F3/4/2 | C3/4/5 | F3/4/2',
      chords: ['F', 'F', 'C7', 'F', 'F', 'F', 'C7', 'F']
    },
    {
      id: 'ex-dyn-echo', exercise: true,
      title: 'Oefening: hard en zacht (echo)',
      subtitle: 'Eerst hard roepen, dan zacht terug als een echo',
      level: 1, bpm: 84, meter: 4,
      melody: 'C4/1/1/f E4/1/3/f G4/2/5/f | G4/1/5/f E4/1/3/f C4/2/1/f | C4/1/1/p E4/1/3/p G4/2/5/p | G4/1/5/p E4/1/3/p C4/2/1/p |' +
        'D4/1/2/f F4/1/4/f E4/1/3/f D4/1/2/f | C4/4/1/f | D4/1/2/p F4/1/4/p E4/1/3/p D4/1/2/p | C4/4/1/p',
      chords: ['C', 'C', 'C', 'C', 'G7', 'C', 'G7', 'C'],
      left: 'whole'
    },
    {
      id: 'ex-dyn-wissel', exercise: true,
      title: 'Oefening: hard, zacht, hard',
      subtitle: 'Om de maat wisselen: hard en dan zacht',
      level: 1, bpm: 80, meter: 4,
      melody: 'C4/1/1/f D4/1/2/f E4/2/3/f | E4/1/3/p D4/1/2/p C4/2/1/p | E4/1/3/f F4/1/4/f G4/2/5/f | G4/1/5/p F4/1/4/p E4/2/3/p |' +
        'G4/2/5/f E4/2/3/f | F4/2/4/p D4/2/2/p | E4/1/3/f D4/1/2/f C4/2/1/f | C4/4/1/p',
      chords: ['C', 'C', 'C', 'C', 'C', 'G7', ['C', 'G7'], 'C'],
      left: 'whole'
    },
    {
      id: 'ex-dyn-ode', exercise: true,
      title: 'Ode an die Freude – hard en zacht',
      subtitle: 'Beethoven: de eerste regel hard, de tweede zacht',
      level: 1, bpm: 92, meter: 4,
      melody:
        'E4/1/3/f E4/1/3/f F4/1/4/f G4/1/5/f | G4/1/5/f F4/1/4/f E4/1/3/f D4/1/2/f | C4/1/1/f C4/1/1/f D4/1/2/f E4/1/3/f | E4/1.5/3/f D4/0.5/2/f D4/2/2/f |' +
        'E4/1/3/p E4/1/3/p F4/1/4/p G4/1/5/p | G4/1/5/p F4/1/4/p E4/1/3/p D4/1/2/p | C4/1/1/p C4/1/1/p D4/1/2/p E4/1/3/p | D4/1.5/2/p C4/0.5/1/p C4/2/1/p',
      chords: ['C', 'G', 'C', 'G', 'C', 'G', 'C', ['G', 'C']],
      left: 'whole'
    }
  ];

  // Het Menuet in twee stukjes van 8 maten, uit dezelfde noten als het hele stuk.
  const MENUET = RAW.find(s => s.id === 'menuet');
  const bars = (str, a, b) => str.split('|').slice(a, b).join('|');
  [[0, 8, 1], [8, 16, 2]].forEach(([a, b, n]) => RAW.push({
    id: 'menuet-' + n, exercise: true,
    title: 'Menuet in G – deel ' + n,
    subtitle: 'Maat ' + (a + 1) + ' tot ' + b + ', rustig aan',
    level: 3, bpm: 76, meter: 3,
    melody: bars(MENUET.melody, a, b), left: bars(MENUET.left, a, b), chords: null
  }));

  const list = RAW.map(s => {
    const melody = parseMelody(s.melody, 'R');
    const melodyEnd = melody.reduce((m, n) => Math.max(m, n.b + n.d), 0);
    const song = Object.assign({}, s, { melody });
    const left = buildLeft(song);
    song.hasLeft = left.length > 0;
    song.notes = melody.concat(left).sort((a, b) => a.b - b.b || a.p - b.p);
    const leftEnd = left.reduce((m, n) => Math.max(m, n.b + n.d), 0);
    if (!s.chords) {
      song.endBeat = Math.max(melodyEnd, leftEnd);
      if (left.length && Math.abs(melodyEnd - leftEnd) > 1e-6) console.warn('Links en rechts zijn niet even lang in', s.id, melodyEnd, leftEnd);
      return song;
    }
    song.endBeat = Math.max(melodyEnd, s.chords.length * s.meter);
    if (Math.abs(melodyEnd - s.chords.length * s.meter) > 1e-6) {
      console.warn('Melodie en akkoorden zijn niet even lang in', s.id, melodyEnd, s.chords.length * s.meter);
    }
    return song;
  });

  window.PianoSongs = { list, midiName, noteToMidi, buildAccompaniment };
})();
