/* Pianopret – punten, niveaus en prestaties.
 * Punten verdien je met elk gespeeld liedje. Met genoeg punten ga je een niveau omhoog.
 * Prestaties ontgrendel je één keer; ze blijven altijd staan.
 */
(function () {
  'use strict';

  // Punten nodig voor niveau n (niveau 1 = 0): 300, 750, 1350, 2100 … (elke stap 150 meer)
  function xpFor(level) { return level <= 1 ? 0 : 75 * (level - 1) * (level + 2); }
  // Titels: vanaf welk niveau je welke titel krijgt.
  const RANKS = [
    [1, 'Pianomuisje', '🐭'], [3, 'Toetsentikker', '👆'], [5, 'Notenvanger', '🎣'], [7, 'Vingerdanser', '💃'],
    [9, 'Melodiemaker', '🎵'], [11, 'Ritmeridder', '🛡️'], [13, 'Maatmeester', '🥁'], [15, 'Akkoordenkoning', '🤴'],
    [17, 'Toonladderheld', '🪜'], [19, 'Bladmuzieklezer', '🎼'], [21, 'Pianoheld', '🦸'], [23, 'Klavierkampioen', '🏅'],
    [25, 'Podiumster', '🌟'], [27, 'Concertpianist', '🎹'], [30, 'Virtuoos', '🎻'], [33, 'Maestro', '🎩'],
    [36, 'Grootmeester', '🧙'], [40, 'Pianotovenaar', '🪄'], [44, 'Pianolegende', '🏆'], [48, 'Superster', '💫'],
    [50, 'Onsterfelijke pianist', '👑']
  ];
  function rankOf(level) { let r = RANKS[0]; RANKS.forEach(x => { if (level >= x[0]) r = x; }); return r; }
  function levelOf(xp) {
    let l = 1;
    while (xpFor(l + 1) <= xp) l++;
    const r = rankOf(l);
    // kleur van je badge: elke 10 niveaus een andere
    return { level: l, from: xpFor(l), to: xpFor(l + 1), title: r[1], icon: r[2], tier: Math.min(5, Math.floor(l / 10)) };
  }

  /* Elke prestatie: id, emoji, naam, hoe je hem haalt, en een test op de spelersgegevens (s).
   * s = { p, game: info over het net gespeelde liedje, stars, streak, songs, plays, lessons, lessonsTotal, level } */
  const ACH = [
    { id: 'first', icon: '🎹', name: 'Eerste noten', how: 'Speel je eerste liedje of oefening.', test: s => s.plays >= 1 },
    { id: 'star3', icon: '🌟', name: 'Drie sterren', how: 'Haal ergens drie sterren.', test: s => s.g && s.g.stars === 3 },
    { id: 'clean', icon: '✨', name: 'Foutloos', how: 'Speel een liedje van minstens 20 noten zonder één foutje.', test: s => s.g && s.g.mistakes === 0 && s.g.missed === 0 && s.g.notes >= 20 && !s.g.drill },
    { id: 'lefty', icon: '🫲', name: 'Linkerhand', how: 'Speel een liedje met alleen je linkerhand (minstens één ster).', test: s => s.g && s.g.hands === 'L' && s.g.stars >= 1 && !s.g.drill },
    { id: 'both', icon: '🙌', name: 'Twee handen', how: 'Speel een liedje met beide handen (minstens één ster).', test: s => s.g && s.g.hands === 'B' && s.g.stars >= 1 },
    { id: 'both3', icon: '🤹', name: 'Handige handen', how: 'Haal drie sterren met beide handen.', test: s => s.g && s.g.hands === 'B' && s.g.stars === 3 },
    { id: 'tempo', icon: '⏱️', name: 'Op tempo', how: 'Speel een liedje op tempo met minstens twee sterren.', test: s => s.g && s.g.mode === 'tempo' && s.g.stars >= 2 },
    { id: 'timing', icon: '🎯', name: 'Precies op tijd', how: 'Speel op tempo met 9 van de 10 noten perfect.', test: s => s.g && s.g.mode === 'tempo' && s.g.notes >= 15 && s.g.perfect >= 0.9 * s.g.notes },
    { id: 'strict', icon: '💎', name: 'Scherpschutter', how: 'Haal drie sterren met precisie op Precies.', test: s => s.g && s.g.precision === 'strict' && s.g.stars === 3 },
    { id: 'sheet', icon: '🎼', name: 'Notenlezer', how: 'Speel een liedje met bladmuziek en haal twee sterren.', test: s => s.g && s.g.view === 'sheet' && s.g.stars >= 2 && !s.g.drill },
    { id: 'own', icon: '💿', name: 'Eigen liedje', how: 'Speel een liedje dat je zelf hebt toegevoegd.', test: s => s.g && s.g.imported },
    { id: 'build', icon: '🚀', name: 'Volle snelheid', how: 'Bouw het tempo op tot 100%.', test: s => s.g && s.g.buildDone },
    { id: 'streak3', icon: '🔥', name: 'Drie dagen', how: 'Speel drie dagen op rij.', test: s => s.streak >= 3 },
    { id: 'streak7', icon: '📅', name: 'Hele week', how: 'Speel zeven dagen op rij.', test: s => s.streak >= 7 },
    { id: 'streak30', icon: '🏆', name: 'Een maand lang', how: 'Speel dertig dagen op rij.', test: s => s.streak >= 30 },
    { id: 'songs5', icon: '🎵', name: 'Liedjesverzamelaar', how: 'Speel 5 verschillende liedjes.', test: s => s.songs >= 5 },
    { id: 'songs12', icon: '📚', name: 'Groot repertoire', how: 'Speel 12 verschillende liedjes.', test: s => s.songs >= 12 },
    { id: 'notes500', icon: '👆', name: '500 noten', how: 'Speel in totaal 500 goede noten.', test: s => (s.p.notesPlayed || 0) >= 500 },
    { id: 'notes2000', icon: '✋', name: '2000 noten', how: 'Speel in totaal 2000 goede noten.', test: s => (s.p.notesPlayed || 0) >= 2000 },
    { id: 'notes10000', icon: '🙏', name: '10.000 noten', how: 'Speel in totaal 10.000 goede noten.', test: s => (s.p.notesPlayed || 0) >= 10000 },
    { id: 'plays25', icon: '💪', name: 'Oefenbeest', how: 'Speel 25 keer.', test: s => s.plays >= 25 },
    { id: 'plays100', icon: '🦾', name: 'Honderd keer', how: 'Speel 100 keer.', test: s => s.plays >= 100 },
    { id: 'stars25', icon: '⭐', name: '25 sterren', how: 'Verzamel 25 sterren.', test: s => s.stars >= 25 },
    { id: 'stars60', icon: '🌠', name: '60 sterren', how: 'Verzamel 60 sterren.', test: s => s.stars >= 60 },
    { id: 'lesson1', icon: '🎓', name: 'Eerste les', how: 'Maak een hele les af.', test: s => s.lessons >= 1 },
    { id: 'lesson5', icon: '🗺️', name: 'Op weg', how: 'Maak vijf lessen af.', test: s => s.lessons >= 5 },
    { id: 'lessonAll', icon: '👑', name: 'Alle lessen', how: 'Maak alle lessen van het leerpad af.', test: s => s.lessonsTotal > 0 && s.lessons >= s.lessonsTotal },
    { id: 'read15', icon: '📖', name: 'Notenlezer', how: 'Speel bij Noten lezen 15 van de 20 noten in één keer goed.', test: s => s.g && s.g.game === 'read' && s.g.score >= 15 },
    { id: 'readRow', icon: '👀', name: 'Vooruit lezen', how: 'Speel bij Noten lezen met rijtjes van 4 alle 20 noten in één keer goed.', test: s => s.g && s.g.game === 'read' && s.g.count === '4' && s.g.score >= 20 },
    { id: 'readBass', icon: '🎼', name: 'Twee sleutels', how: 'Speel bij Noten lezen met allebei de sleutels 18 van de 20 in één keer goed.', test: s => s.g && s.g.game === 'read' && s.g.clef === 'gf' && s.g.score >= 18 },
    { id: 'ear5', icon: '👂', name: 'Goed gehoor', how: 'Vind bij Op het gehoor 5 van de 10 noten in één keer.', test: s => s.g && s.g.game === 'ear' && s.g.score >= 5 },
    { id: 'ear10', icon: '🎧', name: 'Gouden oren', how: 'Vind bij Op het gehoor alle 10 noten in één keer.', test: s => s.g && s.g.game === 'ear' && s.g.score >= 10 },
    { id: 'hl10', icon: '↕️', name: 'Hoog en laag', how: 'Heb bij Hoger of lager 10 keer goed.', test: s => s.g && s.g.game === 'hl' && s.g.score >= 10 },
    { id: 'hlHard', icon: '🦻', name: 'Fijn gehoor', how: 'Heb bij Hoger of lager op Moeilijk 10 keer goed.', test: s => s.g && s.g.game === 'hl' && s.g.diff === 'hard' && s.g.score >= 10 },
    { id: 'simon6', icon: '🧠', name: 'Goed onthouden', how: 'Speel bij Simon zegt 6 noten op een rij na.', test: s => s.g && s.g.game === 'simon' && s.g.score >= 6 },
    { id: 'simon12', icon: '🐘', name: 'Olifantengeheugen', how: 'Speel bij Simon zegt 12 noten op een rij na.', test: s => s.g && s.g.game === 'simon' && s.g.score >= 12 },
    { id: 'level5', icon: '🥉', name: 'Niveau 5', how: 'Bereik niveau 5.', test: s => s.level >= 5 },
    { id: 'level10', icon: '🥈', name: 'Niveau 10', how: 'Bereik niveau 10.', test: s => s.level >= 10 },
    { id: 'level20', icon: '🥇', name: 'Niveau 20', how: 'Bereik niveau 20.', test: s => s.level >= 20 },
    { id: 'level30', icon: '🏵️', name: 'Niveau 30', how: 'Bereik niveau 30.', test: s => s.level >= 30 },
    { id: 'level40', icon: '🎖️', name: 'Niveau 40', how: 'Bereik niveau 40.', test: s => s.level >= 40 },
    { id: 'level50', icon: '🌈', name: 'Niveau 50', how: 'Bereik niveau 50.', test: s => s.level >= 50 }
  ];

  // Elke goede toetsaanslag levert punten op: 1 per goede noot, op tempo 2 als hij perfect op tijd is.
  function notePoints(g) { return g.mode === 'tempo' ? g.perfect * 2 + g.good : g.hits; }
  const goodNotes = g => (g.mode === 'tempo' ? g.perfect + g.good : g.hits);
  // Hoe de punten werken, voor de uitleg in het prestatievenster.
  const RULES = [
    ['Elke goede noot', '1'], ['Op tempo: perfect op tijd', '2'], ['Elke ster', '10'],
    ['Een stap of liedje voor het eerst gehaald', '25'], ['Nieuw record', '15'], ['Eerste keer spelen vandaag', '10'],
    ['Gespeeld op Precies', '+50%'], ['Spelletjes: elke goede noot', '1 (Normaal ×1,5, Moeilijk ×2)'], ['Spelletjes: nieuw record', '15']
  ];

  /* Punten voor één gespeeld liedje.
   * g = { mode, hits, perfect, good, notes, stars, record, firstTime, precision, drill, snippet } */
  function points(g, firstToday) {
    const parts = [];
    parts.push([goodNotes(g) + ' goede noten', notePoints(g)]);
    if (g.stars) parts.push([g.stars === 1 ? '1 ster' : g.stars + ' sterren', g.stars * 10]);
    if (g.firstTime && g.stars >= 1) parts.push(['nieuw gehaald', 25]);
    else if (g.record) parts.push(['nieuw record', 15]);
    if (firstToday) parts.push(['eerste keer vandaag', 10]);
    let total = parts.reduce((a, [, v]) => a + v, 0);
    if (g.precision === 'strict') { const bonus = Math.round(total * 0.5); parts.push(['Precies-bonus', bonus]); total += bonus; }
    return { total, parts };
  }

  window.PianoRewards = { ACH, levelOf, xpFor, points, notePoints, goodNotes, RULES, RANKS, rankOf };
})();
