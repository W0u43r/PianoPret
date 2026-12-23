/* Pianopret – lespad.
 * Elke les (unit) heeft stappen. Een stap is vrij als de vorige minstens één ster heeft.
 *   { type: 'drill', id, title, notes: [...], hand }   – noten leren: speel de noot die je ziet
 *   { type: 'song', song, hands, mode }                  – een liedje uit songs.js
 */
(function () {
  'use strict';

  const Songs = window.PianoSongs;

  const UNITS = [
    {
      id: 's1', optional: true, title: 'Hallo piano!', desc: 'Zoek de C: de witte toets links naast twee zwarte toetsjes. Je duim speelt hem.',
      steps: [
        { type: 'drill', id: 'd-c1', title: 'Alleen de C', notes: ['C4'], hand: 'R', len: 6, hints: 6 },
        { type: 'song', song: 'ex-alleen-c', hands: 'R', mode: 'wait' },
        { type: 'drill', id: 'd-c-overal', title: 'Alle C\'s', notes: ['C4', 'C5', 'C3'], hand: 'R', len: 6, hints: 6,
          fingers: { C3: 1, C4: 1, C5: 1 } },
        { type: 'song', song: 'ex-alleen-c', hands: 'R', mode: 'tempo' }
      ]
    },
    {
      id: 's2', optional: true, title: 'Twee buurtjes: C en D', desc: 'Duim op de C, wijsvinger op de D. De D ligt tussen de twee zwarte toetsjes.',
      steps: [
        { type: 'drill', id: 'd-cd', title: 'C en D', notes: ['C4', 'D4'], hand: 'R', len: 8, hints: 6 },
        { type: 'song', song: 'ex-c-d', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-c-d', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-belletje', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-belletje', hands: 'R', mode: 'tempo' }
      ]
    },
    {
      id: 's3', optional: true, title: 'Linkerhand zegt hallo', desc: 'Nu je andere hand: pink op de lage C, ringvinger op de D.',
      steps: [
        { type: 'drill', id: 'd-lh-c1', title: 'Links: de C', notes: ['C3'], hand: 'L', len: 6, hints: 6 },
        { type: 'song', song: 'ex-links-c', hands: 'L', mode: 'wait' },
        { type: 'drill', id: 'd-lh-cd', title: 'Links: C en D', notes: ['C3', 'D3'], hand: 'L', len: 8, hints: 6 },
        { type: 'song', song: 'ex-links-cd', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-links-cd', hands: 'L', mode: 'tempo' }
      ]
    },
    {
      id: 'u1', title: 'Je eerste noten', desc: 'Rechterduim op de C: C, D en E.',
      steps: [
        { type: 'drill', id: 'd-cde', title: 'C, D, E', notes: ['C4', 'D4', 'E4'], hand: 'R' },
        { type: 'song', song: 'ex-trapje', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-trapje', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'opwarmer', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-lang-kort', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-lang-kort', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'opwarmer', hands: 'R', mode: 'tempo' }
      ]
    },
    {
      id: 'u2', title: 'Sprongetje naar G', desc: 'Je pink pakt de G. En je linkerhand speelt alleen.',
      steps: [
        { type: 'drill', id: 'd-cdeg', title: 'C, D, E, G', notes: ['C4', 'D4', 'E4', 'G4'], hand: 'R' },
        { type: 'song', song: 'ex-sprong-g', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-sprong-g', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'mary', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'mary', hands: 'R', mode: 'tempo' },
        { type: 'drill', id: 'd-lh-cg', title: 'Links: C en G', notes: ['C3', 'G3'], hand: 'L' },
        { type: 'song', song: 'ex-links-cg', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-links-cg', hands: 'L', mode: 'tempo' },
        { type: 'song', song: 'mary', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'mary', hands: 'L', mode: 'tempo' }
      ]
    },
    {
      id: 'u2b', title: 'Twee handen', desc: 'Rustig opbouwen: eerst om de beurt, dan samen, dan links af en toe erbij.',
      steps: [
        { type: 'drill', id: 'd-lh-cde', title: 'Links: C, D, E', notes: ['C3', 'D3', 'E3'], hand: 'L' },
        { type: 'song', song: 'buns-echo', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'buns-echo', hands: 'B', mode: 'tempo' },
        { type: 'song', song: 'buns', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'buns', hands: 'B', mode: 'tempo' },
        { type: 'song', song: 'ex-samen-c', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'mary-licht', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'mary-licht', hands: 'B', mode: 'tempo' },
        { type: 'song', song: 'mary', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'mary', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u3', title: 'Vijf vingers', desc: 'Elke vinger een eigen toets: C tot en met G.',
      steps: [
        { type: 'drill', id: 'd-c5', title: 'C tot G', notes: ['C4', 'D4', 'E4', 'F4', 'G4'], hand: 'R' },
        { type: 'song', song: 'ex-vijf', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-vijf', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ode', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ode', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-vijf', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ode', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ode-licht', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ode', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ode', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u4', title: 'Een stapje verder', desc: 'De A erbij, en links de F.',
      steps: [
        { type: 'drill', id: 'd-a', title: 'C tot A', notes: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4'], hand: 'R' },
        { type: 'song', song: 'ex-tot-a', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-tot-a', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'kortjakje', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'kortjakje', hands: 'R', mode: 'tempo' },
        { type: 'drill', id: 'd-lh-cfg', title: 'Links: C, F, G', notes: ['C3', 'F3', 'G3'], hand: 'L' },
        { type: 'song', song: 'kortjakje', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-vijf', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'kortjakje', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'kortjakje', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u5', title: 'Snelle noten', desc: 'Achtste noten en een echt kerstliedje.',
      steps: [
        { type: 'song', song: 'ex-achtsten', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-achtsten', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'jingle', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'jingle', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-achtsten', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'jingle', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'jingle', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'jingle', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u6', title: 'Liedjes van vroeger', desc: 'Twee bekende kinderliedjes, en links alle vijf de vingers.',
      steps: [
        { type: 'song', song: 'ex-herhaal', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-herhaal', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'eendjes', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'eendjes', hands: 'R', mode: 'tempo' },
        { type: 'drill', id: 'd-lh-c5', title: 'Links: C tot G', notes: ['C3', 'D3', 'E3', 'F3', 'G3'], hand: 'L' },
        { type: 'song', song: 'eendjes', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'eendjes', hands: 'B', mode: 'tempo' },
        { type: 'song', song: 'hanschen', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'hanschen', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'hanschen', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'hanschen', hands: 'L', mode: 'wait' }
      ]
    },
    {
      id: 'u7', title: 'Drie tellen', desc: 'Een wals: tel 1-2-3, 1-2-3. Een lange noot duurt nu drie tellen.',
      steps: [
        { type: 'song', song: 'ex-wals', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-wals', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'walsje', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'walsje', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'walsje', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-wals', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'walsje', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'walsje', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u8', title: 'Duim omlaag', desc: 'Vader Jacob: aan het eind speelt je duim de G onder de C.',
      steps: [
        { type: 'drill', id: 'd-g3', title: 'G, C, D, E', notes: ['G3', 'C4', 'D4', 'E4'], hand: 'R',
          fingers: { G3: 1, C4: 2, D4: 3, E4: 4 } },
        { type: 'song', song: 'ex-duim', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-duim', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'vaderjacob', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'vaderjacob', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'vaderjacob', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'vaderjacob', hands: 'B', mode: 'tempo' },
        { type: 'song', song: 'hanschen', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u9', title: 'Je eerste zwarte toets', desc: 'Duim op de D. Je middelvinger speelt de zwarte F♯.',
      steps: [
        { type: 'drill', id: 'd-d5', title: 'D, E, F♯, G, A', notes: ['D4', 'E4', 'F#4', 'G4', 'A4'], hand: 'R',
          fingers: { D4: 1, E4: 2, 'F#4': 3, G4: 4, A4: 5 }, chordFor: { 2: 'D', 4: 'A', 6: 'D', 7: 'Em', 9: 'D' } },
        { type: 'song', song: 'ex-fis', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-fis', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'mary-d', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'mary-d', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'mary-d', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-fis', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'mary-d', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'mary-d', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u10', title: 'Om de beurt', desc: 'Alle eendjes: rechts speelt de eendjes, links het falderalderiere. Beide duimen op de middelste C.',
      steps: [
        { type: 'drill', id: 'd-lh-cg-hi', title: 'Links: C, B, A, G', notes: ['C4', 'B3', 'A3', 'G3'], hand: 'L',
          fingers: { C4: 1, B3: 2, A3: 3, G3: 4 } },
        { type: 'song', song: 'eendjes-nl', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'eendjes-nl', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'eendjes-nl', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'eendjes-nl', hands: 'L', mode: 'tempo' },
        { type: 'song', song: 'eendjes-nl', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'eendjes-nl', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u11', title: 'Na de rust', desc: 'When the Saints: elke regel begint na een rust. Tel 1, en dan pas spelen.',
      steps: [
        { type: 'song', song: 'ex-rust', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-rust', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'saints', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'saints', hands: 'R', mode: 'tempo' },
        { type: 'drill', id: 'd-lh-cfg2', title: 'Links: C, F, G', notes: ['C3', 'F3', 'G3'], hand: 'L' },
        { type: 'song', song: 'saints', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-rust', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'saints', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'saints', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u12', title: 'Hand verschuiven', desc: 'Au clair de la lune: in het middenstuk zet je je duim op de lage G.',
      steps: [
        { type: 'drill', id: 'd-g-pos', title: 'G, A, B, C, D', notes: ['G3', 'A3', 'B3', 'C4', 'D4'], hand: 'R',
          fingers: { G3: 1, A3: 2, B3: 3, C4: 4, D4: 5 }, chordFor: { 7: 'G', 9: 'D', 11: 'G', 0: 'C', 2: 'G' } },
        { type: 'song', song: 'ex-g-pos', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-g-pos', hands: 'R', mode: 'tempo' },
        { type: 'drill', id: 'd-lh-cdg', title: 'Links: C, D, G', notes: ['C3', 'D3', 'G3'], hand: 'L',
          fingers: { C3: 5, D3: 4, G3: 1 } },
        { type: 'song', song: 'ex-g-pos', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'clairdelune', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'clairdelune', hands: 'R', mode: 'tempo' }
      ]
    },
    {
      id: 'u12b', title: 'Zacht en hard', desc: 'Je keyboard hoort hoe hard je een toets aanslaat. f = hard (forte), p = zacht (piano).',
      steps: [
        { type: 'song', song: 'ex-dyn-echo', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-dyn-echo', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-dyn-wissel', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-dyn-ode', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-dyn-ode', hands: 'R', mode: 'tempo' }
      ]
    },
    {
      id: 'u13', title: 'Akkoorden met links', desc: 'Links speelt drie toetsen tegelijk: het C-, F- en G-akkoord. Daarna Stille Nacht.',
      steps: [
        { type: 'song', song: 'ex-akkoord', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-akkoord', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ex-akkoord', hands: 'B', mode: 'tempo' },
        { type: 'song', song: 'stillenacht', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'stillenacht', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'stillenacht', hands: 'B', mode: 'wait' }
      ]
    },
    {
      id: 'u13b', title: 'Popakkoorden', desc: 'Met C, G, Am en F speel je heel veel popliedjes. Je linkerhand blijft bijna op zijn plek.',
      steps: [
        { type: 'song', song: 'ex-pop-grepen', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-pop-grepen', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ex-pop-ritme', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-pop-ritme', hands: 'L', mode: 'tempo' },
        { type: 'song', song: 'ex-pop-ritme', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'zomerwind', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'zomerwind', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'zomerwind', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'zomerwind', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u13c', title: 'Gebroken akkoorden', desc: 'Dezelfde vier akkoorden, maar nu de toetsen na elkaar. Zo klinken veel rustige popliedjes.',
      steps: [
        { type: 'song', song: 'ex-pop-gebroken', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-pop-gebroken', hands: 'L', mode: 'tempo' },
        { type: 'song', song: 'ex-pop-gebroken', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'sterrenzee', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'sterrenzee', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'sterrenzee', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'sterrenzee', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u14', title: 'Duim onderdoor', desc: 'De toonladder van C: na de E kruipt je duim onder je hand door naar de F.',
      steps: [
        { type: 'song', song: 'ex-toonladder', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-toonladder', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-toonladder', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-toonladder', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ex-ladder-liedje', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-ladder-liedje', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-ladder-liedje', hands: 'B', mode: 'wait' }
      ]
    },
    {
      id: 'u15', title: 'De opmaat', desc: 'Sommige liedjes beginnen vóór tel 1. Daarna het slaapliedje van Brahms.',
      steps: [
        { type: 'song', song: 'ex-opmaat', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-opmaat', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'wiegenlied', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'wiegenlied', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'wiegenlied', hands: 'B', mode: 'wait' }
      ]
    },
    {
      id: 'u16', title: 'Je eerste mol: B♭', desc: 'Duim op de F. Je ringvinger speelt de zwarte B♭ (bes).',
      steps: [
        { type: 'drill', id: 'd-f-pos', title: 'F, G, A, B♭, C', notes: ['F4', 'G4', 'A4', 'Bb4', 'C5'], hand: 'R', flats: true,
          fingers: { F4: 1, G4: 2, A4: 3, Bb4: 4, C5: 5 }, chordFor: { 5: 'F', 7: 'C7', 9: 'F', 10: 'Bb', 0: 'F' } },
        { type: 'song', song: 'ex-bes', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-bes', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-bes', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ex-bes-liedje', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-bes-liedje', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-bes-liedje', hands: 'B', mode: 'wait' }
      ]
    },
    {
      id: 'u16b', title: 'Wals in G', desc: 'Rechts: duim op de G. Links speelt lange noten van drie tellen, net als straks in het Menuet.',
      steps: [
        { type: 'drill', id: 'd-g4-pos', title: 'G, A, B, C, D', notes: ['G4', 'A4', 'B4', 'C5', 'D5'], hand: 'R',
          fingers: { G4: 1, A4: 2, B4: 3, C5: 4, D5: 5 } },
        { type: 'song', song: 'ex-wals-g', hands: 'R', mode: 'wait' },
        { type: 'drill', id: 'd-lh-g3-pos', title: 'Links: G tot D', notes: ['G3', 'A3', 'B3', 'C4', 'D4'], hand: 'L',
          fingers: { G3: 5, A3: 4, B3: 3, C4: 2, D4: 1 } },
        { type: 'song', song: 'ex-wals-g', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-wals-g', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ex-wals-g', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u16c', title: 'Achtsten in drie tellen', desc: 'Twee snelle noten op één tel. Tel hardop: 1-en 2 3.',
      steps: [
        { type: 'song', song: 'ex-wals-g8', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-wals-g8', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'ex-wals-g8', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ex-wals-g8', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u16d', title: 'Twee stemmen', desc: 'Nu speelt je linkerhand ook een melodie. Vaak gaan de handen elk een andere kant op.',
      steps: [
        { type: 'song', song: 'ex-tweestemmig', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'ex-tweestemmig', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'ex-tweestemmig', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'ex-tweestemmig', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u17', title: 'Een echt pianostuk', desc: 'Het Menuet in G uit het muziekboekje van Anna Magdalena Bach. Eerst in twee stukjes, elke hand apart.',
      steps: [
        { type: 'song', song: 'menuet-1', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'menuet-1', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'menuet-1', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'menuet-2', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'menuet-2', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'menuet-2', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'menuet', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'menuet', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'menuet', hands: 'L', mode: 'wait' },
        { type: 'song', song: 'menuet', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'menuet', hands: 'B', mode: 'tempo' }
      ]
    },
    {
      id: 'u18', title: 'Beroemde stukken', desc: 'De Bergkoning van Grieg en het begin van Für Elise van Beethoven.',
      steps: [
        { type: 'song', song: 'bergkoning', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'bergkoning', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'bergkoning', hands: 'B', mode: 'wait' },
        { type: 'song', song: 'furelise', hands: 'R', mode: 'wait' },
        { type: 'song', song: 'furelise', hands: 'R', mode: 'tempo' },
        { type: 'song', song: 'furelise', hands: 'B', mode: 'wait' }
      ]
    }
  ];

  // Vingers in C-positie.
  const FINGER = {
    R: { C4: 1, D4: 2, E4: 3, F4: 4, G4: 5, A4: 5 },
    L: { C3: 5, D3: 4, E3: 3, F3: 2, G3: 1 }
  };
  // Akkoord onder een noot, zodat de begeleiding mooi meeklinkt.
  const CHORD_FOR = { 0: 'C', 2: 'G', 4: 'C', 5: 'F', 7: 'G', 9: 'F', 11: 'G' };

  const DRILL_LEN = 12;          // aantal noten per oefening
  const DRILL_HINTS = 4;         // bij de eerste noten licht de toets nog op

  // Maakt van een oefening een speelbaar "liedje" met willekeurige noten (nooit twee keer dezelfde achter elkaar).
  function drillSong(step) {
    const pool = step.notes.map(Songs.noteToMidi);
    const notes = [];
    let prev = null;
    const len = step.len || DRILL_LEN, hints = step.hints || DRILL_HINTS;
    for (let i = 0; i < len; i++) {
      // eerst elke noot één keer op volgorde, daarna willekeurig (bij één noot: steeds dezelfde)
      const options = pool.length > 1 ? pool.filter(x => x !== prev) : pool;
      const p = i < pool.length ? pool[i] : options[Math.floor(Math.random() * options.length)];
      prev = p;
      notes.push({ p, b: i * 2, d: 2, f: (step.fingers || FINGER[step.hand])[Songs.midiName(p, true, step.flats)] || null, hand: step.hand, hideHint: i >= hints });
    }
    const chords = [];
    const chordFor = step.chordFor || CHORD_FOR;
    for (let m = 0; m < len / 2; m++) chords.push(chordFor[notes[m * 2].p % 12] || (step.chordFor ? 'D' : 'C'));
    return {
      id: 'drill:' + step.id,
      title: 'Noten leren: ' + step.title,
      subtitle: 'Speel de noot die je ziet',
      level: 0, bpm: step.len ? 72 : 84, meter: 4,
      chords,
      notes,
      melody: notes.filter(n => n.hand === 'R'),
      hasLeft: step.hand === 'L',
      endBeat: len * 2,
      isDrill: true,
      flats: !!step.flats
    };
  }

  // Een kort stukje uit een liedje, een paar keer achter elkaar (voor "lastige stukjes").
  function snippetSong(song, m0, len, reps) {
    const meter = song.meter;
    const mEnd = Math.min(m0 + len, Math.ceil(song.endBeat / meter));
    const b0 = m0 * meter, b1 = mEnd * meter, L = b1 - b0;
    const part = song.notes.filter(n => n.b >= b0 - 1e-6 && n.b < b1 - 1e-6);
    const notes = [], chords = [];
    for (let k = 0; k < reps; k++) {
      part.forEach(n => notes.push(Object.assign({}, n, { b: n.b - b0 + k * L, d: Math.min(n.d, b1 - n.b) })));
      if (song.chords) chords.push(...song.chords.slice(m0, mEnd));
    }
    return Object.assign({}, song, {
      title: song.title + ' · maat ' + (m0 + 1) + '–' + mEnd,
      notes,
      melody: notes.filter(n => n.hand === 'R'),
      chords: song.chords ? chords : null,
      endBeat: reps * L,
      isSnippet: true,
      snippetStart: m0,
      partKey: song.id + '#' + m0 + '+' + len
    });
  }

  function songFor(step) {
    if (step.type === 'drill') return drillSong(step);
    return Songs.list.find(s => s.id === step.song);
  }
  function stepKey(step) {
    return step.type === 'drill' ? 'drill:' + step.id + '|' + step.hand + '|wait' : step.song + '|' + step.hands + '|' + step.mode;
  }

  window.PianoLessons = { units: UNITS, songFor, stepKey, snippetSong };
})();
