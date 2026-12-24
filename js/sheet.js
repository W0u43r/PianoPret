/* Pianopret – bladmuziek met een meelopende cursor (VexFlow).
 * Toont een pianosysteem (rechterhand in de vioolsleutel, linkerhand in de bassleutel)
 * met een paar maten per regel, plus de volgende regel eronder (op een laag scherm wat kleiner getekend).
 */
(function () {
  'use strict';

  const SHARP_KEYS = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  const FLAT_KEYS = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];
  let KEYS = SHARP_KEYS;
  const DURS = [[4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0], [0.75, '8', 1], [0.5, '8', 0], [0.25, '16', 0]];
  const SYSTEM_H = 210;          // gewone hoogte van één regel (twee notenbalken)
  const BASS_OFFSET = 100;       // gewone afstand tussen viool- en bassleutel; groter als noten en letters elkaar anders raken

  let box = null, svgBox = null, cursor = null;
  let notes = [], meter = 4, measures = 0, perLine = 4, mOffset = 0;
  let shownLine = -1, dirty = true, points = [];   // points: [{b, x}] van de bovenste regel
  let failed = false;                              // bladmuziek lukte niet voor dit liedje

  // maatsoort voor VexFlow: 3 → 3/4, 2.5 → 5/8 (meter is in kwartnoten)
  const timeSig = () => Number.isInteger(meter) ? { n: meter, v: 4 } : Number.isInteger(meter * 2) ? { n: meter * 2, v: 8 } : { n: Math.round(meter * 4), v: 16 };
  let W = 0, H = 0;      // tekenmaat (kan groter zijn dan het vak: dan wordt alles kleiner getoond)
  let boxW = 0, boxH = 0, zoom = 1, lines = 1;
  const NEED2 = SYSTEM_H * 2 + 60;   // hoogte voor twee regels onder elkaar
  const MIN_ZOOM = 0.55;              // kleiner wordt te priegelig: dan maar één regel
  const MAX_ZOOM = 1.35;              // is er ruimte over, dan groter tekenen (makkelijker lezen)

  const available = () => !!(window.Vex && window.Vex.Flow);

  function vexDur(d) {
    for (const [len, code, dots] of DURS) if (Math.abs(d - len) < 1e-6) return { code, dots };
    return null;
  }

  // Splits een stuk tijd in rusten.
  function restsFor(len) {
    const out = [];
    let rest = len;
    while (rest > 1e-6) {
      const pick = [4, 2, 1, 0.5, 0.25].find(x => x <= rest + 1e-6);
      if (!pick) break;
      out.push(pick);
      rest -= pick;
    }
    return out;
  }

  function attach(container) {
    box = container;
    box.innerHTML = '<div class="sheet-svg"></div><div class="sheet-cursor"></div>';
    svgBox = box.querySelector('.sheet-svg');
    cursor = box.querySelector('.sheet-cursor');
  }

  function load(song, gameNotes) {
    notes = gameNotes;
    KEYS = song.flats ? FLAT_KEYS : SHARP_KEYS;
    meter = song.meter;
    measures = Math.ceil(song.endBeat / meter);
    mOffset = song.isSnippet ? song.snippetStart || 0 : 0;   // echte maatnummers bij een stukje
    shownLine = -1;
    relayout = dirty = true;
    failed = false;
  }

  /* Altijd liefst twee regels onder elkaar, zodat je ziet wat er komt. Is het vak daar te laag voor
   * (bijv. op een iPad), dan tekenen we alles wat kleiner. */
  function resize(w, h) {
    boxW = w; boxH = h;
    relayout = dirty = true;
  }
  let relayout = true;
  function fit() {
    relayout = false;
    let need1 = SYSTEM_H + 40, need2 = NEED2;
    // hoeveel maten er op een regel passen hangt af van de grootte, en andersom: een paar keer bijstellen
    for (let k = 0; k < 3; k++) {
      if (boxH / need2 >= MIN_ZOOM) { zoom = Math.min(MAX_ZOOM, boxH / need2); lines = 2; }
      else { zoom = Math.min(1, Math.max(MIN_ZOOM, boxH / need1)); lines = 1; }
      W = boxW / zoom; H = boxH / zoom;
      perLine = W > 1000 ? 4 : W > 720 ? 3 : 2;   // iPad en groter: 4 maten per regel
      const n = Math.ceil(measures / perLine);
      for (let l = 0; l < n; l++) {
        const a = space(l), b = l + 1 < n ? space(l + 1) : null;
        need1 = Math.max(need1, a.up + a.gap + a.down + 20);
        if (b) need2 = Math.max(need2, a.up + a.gap + a.down + b.up + b.gap + b.down + 20);
      }
    }
  }

  /* Hoeveel ruimte een regel nodig heeft, zodat lage noten van rechts niet door de letters van links
   * lopen en regels elkaar niet raken. In tekenpunten: de bovenste lijn van een balk ligt op 40, de onderste op 80. */
  const ROW = 20;   // één rij letters of vingernummers
  function extent(list, clef) {
    let top = 40, bottom = 80;
    const byB = {};
    // noten met een balkje horen per tel bij elkaar
    list.forEach(n => { const k = n.d < 1 - 1e-6 ? 'tel' + Math.floor(n.b + 1e-6) : n.b.toFixed(3); (byB[k] = byB[k] || []).push(n); });
    Object.values(byB).forEach(g => {
      const ys = g.map(n => {
        const step = (Math.floor(n.p / 12) - 1) * 7 + 'cdefgab'.indexOf(KEYS[n.p % 12][0]);
        return 80 - 5 * (step - (clef === 'treble' ? 30 : 18));
      });
      let hi = Math.min(...ys), lo = Math.max(...ys);
      const stem = g[0].d >= 4 - 1e-6 ? 5 : g[0].d < 1 - 1e-6 ? 42 : 37, up = (hi + lo) / 2 > 60;
      hi -= up ? stem : 5; lo += up ? 5 : stem;
      const fing = g.some(n => n.practice && n.f), dyn = g.some(n => n.dyn);
      top = Math.min(top, Math.min(40, hi) - (letters ? ROW : 0) - (fing && clef === 'treble' ? ROW : 0) - 4);
      bottom = Math.max(bottom, Math.max(80, lo) + (fing && clef === 'bass' ? ROW : 0) + (dyn ? ROW : 0));
    });
    return { top, bottom };
  }
  function space(line) {
    let gap = BASS_OFFSET, top = 20, bottom = 80;
    for (let m = line * perLine; m < Math.min(measures, (line + 1) * perLine); m++) {
      const inM = notes.filter(n => n.b >= m * meter - 1e-6 && n.b < (m + 1) * meter - 1e-6);
      const R = extent(inM.filter(n => n.hand !== 'L'), 'treble'), L = extent(inM.filter(n => n.hand === 'L'), 'bass');
      gap = Math.max(gap, R.bottom - L.top + 4);
      top = Math.min(top, R.top); bottom = Math.max(bottom, L.bottom);
    }
    return { up: -top, gap, down: bottom + 6 };   // up: ruimte boven y, down: ruimte onder y + gap
  }

  function markDirty() { dirty = true; }

  // nootkleuren uit het ontwerp (css-variabelen --sheet-…)
  let ink = {};
  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n, d) => cs.getPropertyValue(n).trim() || d;
    ink = {
      hit: v('--sheet-hit', '#2f9e44'), miss: v('--sheet-miss', '#e03131'), other: v('--sheet-other', '#a3a9c9'),
      left: v('--sheet-left', '#d9480f'), right: v('--sheet-right', '#1d2350')
    };
  }

  function styleFor(n) {
    if (n.hit) return ink.hit;
    if (n.missed) return ink.miss;
    if (!n.practice) return ink.other;
    return n.hand === 'L' ? ink.left : ink.right;
  }

  let lastDyn = {};
  // Letters (C, D, F♯ …) boven de noten, voor wie nog geen noten kan lezen.
  let letters = true;
  const LETTER_COLOR = '#3b5bdb';   // blauw: anders dan de vingernummers
  function setLetters(on) { letters = !!on; relayout = dirty = true; }
  const letterOf = k => k[0].toUpperCase() + (k[1] === '#' ? '♯' : k[1] === 'b' ? '♭' : '');
  function buildTickables(VF, list, mStart, clef) {
    const out = [];   // { note, b }
    const add = (n, b) => out.push({ note: n, b });
    let t = mStart;
    const mEnd = mStart + meter;
    // groepeer noten die tegelijk beginnen tot één akkoord
    const groups = [];
    list.forEach(n => {
      const g = groups.find(x => Math.abs(x.b - n.b) < 1e-6);
      if (g) g.notes.push(n); else groups.push({ b: n.b, d: n.d, notes: [n] });
    });
    groups.sort((a, b) => a.b - b.b);
    const restKey = clef === 'treble' ? 'b/4' : 'd/3';
    const pushRests = (from, len) => {
      let b = from;
      restsFor(len).forEach(r => {
        const vd = vexDur(r) || { code: '16' };
        add(new VF.StaveNote({ clef, keys: [restKey], duration: vd.code + 'r' }), b);
        b += r;
      });
    };
    groups.forEach(g => {
      if (g.b > t + 1e-6) pushRests(t, g.b - t);
      const d = Math.min(g.d, mEnd - g.b);
      const vd = vexDur(d) || { code: 'q', dots: 0 };
      const sorted = g.notes.slice().sort((a, b) => a.p - b.p);
      const sn = new VF.StaveNote({
        clef,
        keys: sorted.map(n => KEYS[n.p % 12] + '/' + (Math.floor(n.p / 12) - 1)),
        duration: vd.code + (vd.dots ? 'd' : ''),
        auto_stem: true
      });
      sorted.forEach((n, i) => {
        if (KEYS[n.p % 12].length > 1) sn.addModifier(new VF.Accidental(KEYS[n.p % 12][1]), i);
      });
      if (vd.dots) VF.Dot.buildAndAttach([sn], { all: true });
      const color = styleFor(sorted[0]);
      sn.setStyle({ fillStyle: color, strokeStyle: color });
      // dynamiek (p / f) onder de noot, alleen als hij verandert
      const dn = sorted[0].dyn;
      if (dn && dn !== lastDyn[clef]) {
        const da = new VF.Annotation(dn);
        da.setFont('Times New Roman, serif', 16, 'bold italic');
        da.setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM);
        sn.addModifier(da, 0);
      }
      if (dn) lastDyn[clef] = dn;
      const fingers = sorted.filter(n => n.practice && n.f).map(n => n.f);
      if (fingers.length) {
        const a = new VF.Annotation(fingers.join(' '));
        a.setFont('Nunito, Arial, sans-serif', 12, 'bold');
        a.setVerticalJustification(clef === 'treble' ? VF.Annotation.VerticalJustify.TOP : VF.Annotation.VerticalJustify.BOTTOM);
        sn.addModifier(a, 0);
      }
      if (letters) {
        // naast elkaar, van laag naar hoog: dezelfde volgorde als de vingernummers
        const la = new VF.Annotation(sorted.map(n => letterOf(KEYS[n.p % 12])).join(' '));
        la.setFont('Nunito, Arial, sans-serif', 13, 'bold');
        la.setVerticalJustification(VF.Annotation.VerticalJustify.TOP);
        la.setStyle && la.setStyle({ fillStyle: LETTER_COLOR, strokeStyle: LETTER_COLOR });
        sn.addModifier(la, 0);
      }
      add(sn, g.b);
      t = g.b + d;
    });
    if (t < mEnd - 1e-6) pushRests(t, mEnd - t);
    return out;
  }

  /* Letters en vingernummers precies midden boven (of onder) de noot zetten, en net vrij van het nootje.
   * VexFlow schat de breedte van de tekst, en zit er bij kruisen en akkoorden naast. */
  function tidy(note, beam) {
    const el = note.getSVGElement && note.getSVGElement();
    if (!el || !el.getBBox) return;
    const heads = Array.from(el.querySelectorAll('.vf-notehead > path')).map(h => h.getBBox());
    const texts = Array.from(el.querySelectorAll('text')).map(e => ({ e, r: e.getBBox() })).filter(x => x.r.width);
    if (!heads.length || !texts.length) return;
    const mid = (Math.min(...heads.map(h => h.x)) + Math.max(...heads.map(h => h.x + h.width))) / 2;
    const top = Math.min(...heads.map(h => h.y)), bottom = Math.max(...heads.map(h => h.y + h.height));
    const pad = r => r.height * 0.2;   // witruimte in het tekstvak
    const above = texts.filter(x => x.r.y + x.r.height / 2 < (top + bottom) / 2), below = texts.filter(x => !above.includes(x));
    const aboveEnd = Math.max(...above.map(x => x.r.y + x.r.height - pad(x.r))), belowEnd = Math.min(...below.map(x => x.r.y + pad(x.r)));
    // bij een balkje staan alle letters netjes op één rij, net voorbij het balkje
    const up = !above.length ? 0 : beam && beam.isUp ? aboveEnd + 3 - beam.y : Math.max(0, aboveEnd + 2 - top);
    const down = !below.length ? 0 : beam && !beam.isUp ? beam.y + 3 - belowEnd : Math.max(0, bottom + 2 - belowEnd);
    texts.forEach(x => {
      x.e.setAttribute('x', +x.e.getAttribute('x') + mid - x.r.x - x.r.width / 2);
      x.e.setAttribute('y', +x.e.getAttribute('y') + (above.includes(x) ? -up : down));
    });
  }

  function renderSystem(VF, ctx, line, y, gap) {
    const m0 = line * perLine;
    lastDyn = {};
    const count = Math.min(perLine, measures - m0);
    if (count <= 0) return [];
    const left = 18;
    const extra = line === 0 ? 85 : 50;
    const avail = W - left * 2;
    const mw = (avail - extra) / perLine;
    let x = left;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const mi = m0 + i;
      const w = mw + (i === 0 ? extra : 0);
      const tre = new VF.Stave(x, y, w);
      const bas = new VF.Stave(x, y + gap, w);
      if (i === 0) {
        tre.addClef('treble');
        bas.addClef('bass');
        if (line === 0) {
          const ts = timeSig();
          tre.addTimeSignature(ts.n + '/' + ts.v);
          bas.addTimeSignature(ts.n + '/' + ts.v);
        }
        tre.setMeasure(mi + 1 + mOffset);
      }
      tre.setContext(ctx).draw();
      bas.setContext(ctx).draw();
      if (i === 0) {
        new VF.StaveConnector(tre, bas).setType(VF.StaveConnector.type.BRACE).setContext(ctx).draw();
        new VF.StaveConnector(tre, bas).setType(VF.StaveConnector.type.SINGLE_LEFT).setContext(ctx).draw();
      }
      new VF.StaveConnector(tre, bas).setType(VF.StaveConnector.type.SINGLE_RIGHT).setContext(ctx).draw();

      const mStart = mi * meter, mEnd = mStart + meter;
      const inM = n => n.b >= mStart - 1e-6 && n.b < mEnd - 1e-6;
      const tR = buildTickables(VF, notes.filter(n => n.hand !== 'L' && inM(n)), mStart, 'treble');
      const tL = buildTickables(VF, notes.filter(n => n.hand === 'L' && inM(n)), mStart, 'bass');
      const mk = list => {
        const ts = timeSig();
        const v = new VF.Voice({ num_beats: ts.n, beat_value: ts.v }).setMode(VF.Voice.Mode.SOFT);
        v.addTickables(list.map(t => t.note));
        return v;
      };
      const vR = mk(tR), vL = mk(tL);
      const beams = [];
      [tR, tL].forEach(list => {
        try { beams.push(...VF.Beam.generateBeams(list.map(t => t.note))); } catch (e) { /* geen balken */ }
      });
      new VF.Formatter().joinVoices([vR]).joinVoices([vL]).format([vR, vL], tre.getX() + tre.getWidth() - tre.getNoteStartX() - 14);
      vR.draw(ctx, tre);
      vL.draw(ctx, bas);
      beams.forEach(b => b.setContext(ctx).draw());
      const beamed = new Map();   // noot → uiterste punt van zijn balkje
      beams.forEach(b => {
        const ns = b.getNotes(), tips = ns.map(n => n.getStemExtents().topY), isUp = ns[0].getStemDirection() > 0;
        ns.forEach(n => beamed.set(n, { isUp, y: isUp ? Math.min(...tips) : Math.max(...tips) }));
      });
      tR.concat(tL).forEach(o => tidy(o.note, beamed.get(o.note)));

      pts.push({ b: mStart, x: tre.getNoteStartX() });
      tR.concat(tL).forEach(t => pts.push({ b: t.b, x: t.note.getAbsoluteX() + 6 }));
      pts.push({ b: mEnd, x: tre.getX() + tre.getWidth() - 4 });
      x += w;
    }
    pts.sort((a, b) => a.b - b.b || a.x - b.x);
    // per tel de meest linkse x bewaren
    return pts.filter((p, i) => i === 0 || Math.abs(p.b - pts[i - 1].b) > 1e-6);
  }

  function render(line) {
    const VF = window.Vex.Flow;
    readColors();
    svgBox.innerHTML = '';
    const renderer = new VF.Renderer(svgBox, VF.Renderer.Backends.SVG);
    renderer.resize(W, Math.max(H, SYSTEM_H));
    const ctx = renderer.getContext();
    const s1 = space(line), s2 = lines === 2 && (line + 1) * perLine < measures ? space(line + 1) : null;
    // gewone regels houden hun vaste plek; alleen als het krap wordt schuift de tweede regel op
    const usual = Math.max(5, Math.round((H - SYSTEM_H * lines) / 2)) + 25;
    let y1 = Math.max(s1.up + 4, usual), y2 = 0;
    if (s2) {
      const step = Math.max(SYSTEM_H, s1.gap + s1.down + s2.up);
      const over = y1 + step + s2.gap + s2.down - H;
      if (over > 0) y1 = Math.max(s1.up + 4, y1 - over);
      y2 = y1 + step;
    }
    points = renderSystem(VF, ctx, line, y1, s1.gap);
    if (s2) renderSystem(VF, ctx, line + 1, y2, s2.gap);
    const svg = svgBox.querySelector('svg');
    if (svg) {
      const vh = Math.max(H, SYSTEM_H);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + vh);
      svg.setAttribute('width', boxW);
      svg.setAttribute('height', vh * zoom);
      svg.style.width = boxW + 'px';
      svg.style.height = (vh * zoom) + 'px';
    }
    cursor.style.top = ((y1 - 15) * zoom) + 'px';
    cursor.style.height = ((s1.gap + 80) * zoom) + 'px';
    shownLine = line;
    dirty = false;
  }

  function xAt(beat) {
    if (!points.length) return 0;
    if (beat <= points[0].b) return points[0].x;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (beat <= b.b) return a.x + (b.x - a.x) * ((beat - a.b) / (b.b - a.b));
    }
    return points[points.length - 1].x;
  }

  function update(beat) {
    if (!box || !available() || !boxW || failed) return;
    if (relayout) fit();
    const line = Math.min(Math.floor(Math.max(0, beat) / meter / perLine), Math.ceil(measures / perLine) - 1);
    try {
      if (dirty || line !== shownLine) render(line);
      cursor.style.transform = 'translateX(' + Math.round(xAt(Math.max(0, beat)) * zoom) + 'px)';
    } catch (err) {
      console.error('Bladmuziek kon niet getekend worden:', err);
      failed = true;
    }
  }

  /* Het hele liedje in één keer, regel onder regel (om alleen te lezen, zonder spel).
   * Gebruikt dezelfde tekencode; de instellingen van het spelscherm worden daarna teruggezet. */
  function renderAll(container, song, width, z) {
    const VF = window.Vex.Flow;
    const keep = { notes, meter, measures, mOffset, W, perLine, zoom, KEYS };
    try {
      readColors();
      KEYS = song.flats ? FLAT_KEYS : SHARP_KEYS;
      notes = song.notes.filter(n => n.hand !== 'A').map(n => Object.assign({}, n, { practice: true }));
      meter = song.meter;
      measures = Math.ceil(song.endBeat / meter - 1e-9);
      mOffset = 0;
      W = width / z;
      perLine = W > 1000 ? 4 : W > 720 ? 3 : W > 480 ? 2 : 1;
      const nLines = Math.ceil(measures / perLine);
      const place = [];
      let h = 10;
      for (let l = 0; l < nLines; l++) {
        const s = space(l);
        const y = Math.max(l ? place[l - 1].y + SYSTEM_H + 30 : 30, h + s.up);
        place.push({ y, gap: s.gap });
        h = y + s.gap + s.down;
      }
      h += 30;
      container.innerHTML = '';
      const renderer = new VF.Renderer(container, VF.Renderer.Backends.SVG);
      renderer.resize(W, h);
      const ctx = renderer.getContext();
      for (let l = 0; l < nLines; l++) renderSystem(VF, ctx, l, place[l].y, place[l].gap);
      const svg = container.querySelector('svg');
      if (svg) {
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + h);
        svg.setAttribute('width', width);
        svg.setAttribute('height', h * z);
        svg.style.width = width + 'px';
        svg.style.height = (h * z) + 'px';
      }
      return true;
    } catch (err) {
      console.error('Bladmuziek kon niet getekend worden:', err);
      return false;
    } finally {
      ({ notes, meter, measures, mOffset, W, perLine, zoom, KEYS } = keep);
      relayout = dirty = true;
    }
  }

  window.PianoSheet = { available, attach, load, resize, markDirty, update, renderAll, setLetters, failed: () => failed };
})();
