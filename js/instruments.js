/* Pianopret – instrumenten voor de begeleiding van eigen liedjes.
 * Nummers volgen General MIDI (0–127); 'drums' is het slagwerk.
 * De klanken komen uit de FluidR3 GM-soundfont (MIT-licentie, via gleitz.github.io/midi-js-soundfonts)
 * en worden pas geladen als een liedje ze gebruikt. Drums maakt de app zelf (synth).
 */
(function () {
  'use strict';

  // bestandsnamen van de soundfont, in General MIDI-volgorde
  const GM = ('acoustic_grand_piano bright_acoustic_piano electric_grand_piano honkytonk_piano electric_piano_1 electric_piano_2 harpsichord clavinet ' +
    'celesta glockenspiel music_box vibraphone marimba xylophone tubular_bells dulcimer ' +
    'drawbar_organ percussive_organ rock_organ church_organ reed_organ accordion harmonica tango_accordion ' +
    'acoustic_guitar_nylon acoustic_guitar_steel electric_guitar_jazz electric_guitar_clean electric_guitar_muted overdriven_guitar distortion_guitar guitar_harmonics ' +
    'acoustic_bass electric_bass_finger electric_bass_pick fretless_bass slap_bass_1 slap_bass_2 synth_bass_1 synth_bass_2 ' +
    'violin viola cello contrabass tremolo_strings pizzicato_strings orchestral_harp timpani ' +
    'string_ensemble_1 string_ensemble_2 synth_strings_1 synth_strings_2 choir_aahs voice_oohs synth_choir orchestra_hit ' +
    'trumpet trombone tuba muted_trumpet french_horn brass_section synth_brass_1 synth_brass_2 ' +
    'soprano_sax alto_sax tenor_sax baritone_sax oboe english_horn bassoon clarinet ' +
    'piccolo flute recorder pan_flute blown_bottle shakuhachi whistle ocarina ' +
    'lead_1_square lead_2_sawtooth lead_3_calliope lead_4_chiff lead_5_charang lead_6_voice lead_7_fifths lead_8_bass__lead ' +
    'pad_1_new_age pad_2_warm pad_3_polysynth pad_4_choir pad_5_bowed pad_6_metallic pad_7_halo pad_8_sweep ' +
    'fx_1_rain fx_2_soundtrack fx_3_crystal fx_4_atmosphere fx_5_brightness fx_6_goblins fx_7_echoes fx_8_scifi ' +
    'sitar banjo shamisen koto kalimba bagpipe fiddle shanai ' +
    'tinkle_bell agogo steel_drums woodblock taiko_drum melodic_tom synth_drum reverse_cymbal ' +
    'guitar_fret_noise breath_noise seashore bird_tweet telephone_ring helicopter applause gunshot').split(' ');

  // de instrumenten die je in de lijst kunt kiezen, met Nederlandse namen
  const CHOICES = [
    [0, 'Piano'], [4, 'Elektrische piano'], [6, 'Klavecimbel'], [11, 'Vibrafoon'], [12, 'Marimba'], [9, 'Klokkenspel'],
    [19, 'Kerkorgel'], [16, 'Orgel'], [21, 'Accordeon'], [22, 'Mondharmonica'],
    [24, 'Akoestische gitaar'], [25, 'Staalsnarige gitaar'], [27, 'Elektrische gitaar'], [29, 'Rockgitaar'],
    [32, 'Contrabas'], [33, 'Basgitaar'], [38, 'Synthbas'],
    [40, 'Viool'], [41, 'Altviool'], [42, 'Cello'], [45, 'Pizzicato'], [46, 'Harp'], [48, 'Strijkers'], [47, 'Pauken'],
    [52, 'Koor'], [53, 'Zang (oeh)'],
    [56, 'Trompet'], [57, 'Trombone'], [58, 'Tuba'], [60, 'Hoorn'], [61, 'Koperblazers'],
    [64, 'Sopraansax'], [65, 'Altsax'], [66, 'Tenorsax'], [68, 'Hobo'], [70, 'Fagot'], [71, 'Klarinet'],
    [72, 'Piccolo'], [73, 'Dwarsfluit'], [74, 'Blokfluit'], [75, 'Panfluit'],
    [80, 'Synth (blokgolf)'], [81, 'Synth (zaagtand)'], [88, 'Synth-pad'], [105, 'Banjo'], [114, 'Steeldrums'],
    ['drums', 'Drums']
  ];

  // naam van de partij → instrument, voor bestanden zonder instrumentnummer
  const GUESS = [
    [/drum|percuss|slagwerk|batter|schlagzeug|kit\b/i, 'drums'],
    [/timpani|pauk/i, 47], [/glock|klokkensp/i, 9], [/xylo/i, 13], [/marimba/i, 12], [/vibra/i, 11],
    [/contrab|double bass|kontrab/i, 32], [/bass|bas\b|basgit/i, 33],
    [/violoncel|cello/i, 42], [/viola|altviool|bratsche/i, 41], [/violin|viool|geige|fiddle/i, 40],
    [/string|strijk|streich/i, 48], [/harp|harfe/i, 46],
    [/piccolo/i, 72], [/flute|fluit|flöte|flauto/i, 73], [/recorder|blokfl|blockfl/i, 74],
    [/clarinet|klarinet/i, 71], [/oboe|hobo/i, 68], [/bassoon|fagot/i, 70],
    [/sax/i, 65], [/trumpet|trompet|cornet|kornet/i, 56], [/trombone|posaune/i, 57], [/tuba/i, 58], [/horn|hoorn/i, 60],
    [/choir|koor|chor|voice|vocal|zang|stem|soprano|sopraan|alto\b|alt\b|tenor|bariton|melod/i, 53],
    [/guitar|gitaar|gitarre/i, 24], [/organ|orgel/i, 19], [/accord|akkordeon/i, 21],
    [/e-?piano|rhodes|electric piano/i, 4], [/harpsi|klavec|cembalo/i, 6]
  ];

  function guess(name) {
    for (const [re, inst] of GUESS) if (re.test(name || '')) return inst;
    return 0;
  }

  function label(inst) {
    const c = CHOICES.find(x => x[0] === inst);
    if (c) return c[1];
    const n = GM[inst];
    return n ? n.replace(/_/g, ' ').replace(/^./, s => s.toUpperCase()) : 'Piano';
  }

  window.PianoInstruments = { GM, CHOICES, guess, label };
})();
