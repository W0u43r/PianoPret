/* Pianopret – voortgang synchroniseren tussen apparaten (iPad, MacBook …) via een geheime GitHub-gist.
 *
 * Elk apparaat bewaart naast zijn eigen voortgang ook een "basis": de stand van de laatste keer
 * synchroniseren. Daarmee kan het samenvoegen eerlijk:
 *  - tellers (punten, aantal keer gespeeld, goede noten) worden niet dubbel geteld:
 *    online + (hier − basis);
 *  - scores: het beste resultaat blijft staan;
 *  - prestaties: de vroegste datum blijft staan;
 *  - iets dat op één apparaat is verwijderd (profiel, eigen liedje, les opnieuw), blijft weg.
 * Instellingen (tempo, precisie …) en wie er speelt, blijven per apparaat.
 */
(function () {
  'use strict';

  const CFG_KEY = 'pianopret.sync';      // { token, gistId, last }
  const BASE_KEY = 'pianopret.syncbase'; // stand van de laatste synchronisatie
  const FILE = 'pianopret.json';
  const DESC = 'Pianopret voortgang (wordt door de app bijgehouden)';
  const API = 'https://api.github.com';

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  /* ---------------- Zuinig bewaren ----------------
   * De browser geeft ongeveer 5 MB, samen met de andere apps op hetzelfde webadres. Eigen liedjes
   * worden daarom compact bewaard: noten als tekst "p,b,d,f,hand,g;…". Online blijft het gewone formaat. */
  const packNotes = ns => ns.map(n => [n.p, n.b, n.d, n.f == null ? '' : n.f, n.hand].concat('g' in n ? [n.g] : []).join(',')).join(';');
  const unpackNotes = t => t.split(';').map(x => {
    const v = x.split(',');
    const n = { p: +v[0], b: +v[1], d: +v[2], f: v[3] === '' ? null : +v[3], hand: v[4] };
    if (v.length > 5) n.g = +v[5];
    return n;
  });
  function packSong(s) {
    if (!s || !Array.isArray(s.notes) || !s.notes.length) return s;
    const notes = packNotes(s.notes);
    return same(unpackNotes(notes), s.notes) ? Object.assign({}, s, { notes }) : s;   // alleen als er niets verloren gaat
  }
  const unpackSong = s => (s && typeof s.notes === 'string' ? Object.assign({}, s, { notes: unpackNotes(s.notes) }) : s);
  const packStore = s => JSON.stringify(Object.assign({}, s, { imported: (s.imported || []).map(packSong) }));

  // Van eigen liedjes bewaart de basis alleen een vingerafdruk: genoeg om te zien of er iets veranderd is.
  function print(s) {
    if (s.print) return s.print;
    const t = JSON.stringify(s);
    let a = 2166136261, b = 5381;
    for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
    return t.length + '-' + (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36);
  }
  const prints = list => { const o = {}; (list || []).forEach(x => { if (x && x.id != null) o[x.id] = print(x); }); return o; };

  // Hier veranderd t.o.v. de basis? Dan wint hier, anders online.
  function pick(b, l, r) { return same(l, b) ? r : l; }
  // Teller: online + wat er hier sinds de vorige keer bij is gekomen.
  function counter(b, l, r) { return Math.max(0, num(r) + num(l) - num(b)); }

  /* Samenvoegen van twee "woordenboeken" (bijv. scores per liedje) met verwijderen:
   * staat iets in de basis maar hier niet meer, dan is het hier verwijderd (en andersom). */
  function merge3(b, l, r, leaf) {
    b = isObj(b) ? b : {}; l = isObj(l) ? l : {}; r = isObj(r) ? r : {};
    const out = {};
    new Set(Object.keys(l).concat(Object.keys(r))).forEach(k => {
      const inL = k in l, inR = k in r, inB = k in b;
      if (inL && inR) out[k] = leaf(b[k], l[k], r[k]);
      else if (inL) { if (!inB || !same(l[k], b[k])) out[k] = l[k]; }      // nieuw hier, of online verwijderd maar hier nog veranderd
      else if (inR) { if (!inB || !same(r[k], b[k])) out[k] = r[k]; }
    });
    return out;
  }
  const byId = list => { const o = {}; (list || []).forEach(x => { if (x && x.id != null) o[x.id] = x; }); return o; };

  function betterBest(b, l, r) {
    if (!isObj(l)) return r; if (!isObj(r)) return l;
    if (num(l.stars) !== num(r.stars)) return num(l.stars) > num(r.stars) ? l : r;
    return num(l.acc) >= num(r.acc) ? l : r;
  }
  function mergeStats(b, l, r) {
    b = b || {}; l = l || {}; r = r || {};
    const out = Object.assign({}, r, l);
    out.plays = counter(b.plays, l.plays, r.plays);
    const eb = b.errByMeasure || {}, el = l.errByMeasure || {}, er = r.errByMeasure || {};
    out.errByMeasure = {};
    new Set(Object.keys(el).concat(Object.keys(er))).forEach(m => { out.errByMeasure[m] = counter(eb[m], el[m], er[m]); });
    return out;
  }
  function mergeStreak(l, r) {
    if (!isObj(l)) return r; if (!isObj(r)) return l;
    if (l.last !== r.last) return (l.last || '') > (r.last || '') ? l : r;
    return num(l.count) >= num(r.count) ? l : r;
  }

  const COUNTERS = ['xp', 'plays', 'notesPlayed', 'reviewsDone'];
  function mergeProfile(b, l, r) {
    b = b || {};
    const out = {};
    new Set(Object.keys(l).concat(Object.keys(r))).forEach(k => {
      if (COUNTERS.includes(k)) out[k] = counter(b[k], l[k], r[k]);
      else if (k === 'best') out[k] = merge3(b[k], l[k], r[k], betterBest);
      else if (k === 'games') out[k] = merge3(b[k], l[k], r[k], (_, x, y) => Math.max(num(x), num(y)));
      else if (k === 'tempoBuild') out[k] = merge3(b[k], l[k], r[k], (_, x, y) => Math.max(num(x), num(y)));
      else if (k === 'ach') out[k] = merge3(b[k], l[k], r[k], (_, x, y) => (x && y ? (x < y ? x : y) : x || y));
      else if (k === 'stats') out[k] = merge3(b[k], l[k], r[k], mergeStats);
      else if (k === 'review') out[k] = Object.values(merge3(byId(b[k]), byId(l[k]), byId(r[k]), pick));
      else if (k === 'days') out[k] = Array.from(new Set((l[k] || []).concat(r[k] || []))).sort().slice(-60);
      else if (k === 'streak') out[k] = mergeStreak(l[k], r[k]);
      else if (!(k in l)) out[k] = r[k];
      else if (!(k in r)) out[k] = l[k];
      else out[k] = pick(b[k], l[k], r[k]);
    });
    return out;
  }

  /* De eerste keer op een nieuw apparaat: profielen met dezelfde naam zijn dezelfde speler
   * (ook al hebben ze op elk apparaat een eigen nummer). */
  function matchByName(local, remote) {
    const remoteByName = {};
    (remote.profiles || []).forEach(p => { remoteByName[String(p.name).trim().toLowerCase()] = p.id; });
    const map = {};
    (local.profiles || []).forEach(p => {
      const rid = remoteByName[String(p.name).trim().toLowerCase()];
      if (rid && rid !== p.id && !(remote.profiles || []).some(x => x.id === p.id)) map[p.id] = rid;
    });
    return map;
  }

  /* Alleen de gedeelde delen: profielen en eigen liedjes. */
  function shared(s) { return { profiles: (s && s.profiles) || [], imported: (s && s.imported) || [] }; }

  function merge(base, local, remote) {
    base = shared(base); local = shared(local); remote = shared(remote);
    const idMap = base.profiles.length ? {} : matchByName(local, remote);
    if (Object.keys(idMap).length) {
      local = Object.assign({}, local, { profiles: local.profiles.map(p => (idMap[p.id] ? Object.assign({}, p, { id: idMap[p.id] }) : p)) });
    }
    const profiles = merge3(byId(base.profiles), byId(local.profiles), byId(remote.profiles), mergeProfile);
    // volgorde: zoals online, nieuwe van hier erachter
    const order = remote.profiles.map(p => p.id).concat(local.profiles.map(p => p.id));
    const seen = new Set();
    const list = order.filter(id => profiles[id] && !seen.has(id) && seen.add(id)).map(id => profiles[id]);
    const lp = prints(local.imported), rp = prints(remote.imported);
    const chosen = merge3(prints(base.imported), lp, rp, pick);
    const ls = byId(local.imported), rs = byId(remote.imported), imported = {};
    Object.keys(chosen).forEach(id => { imported[id] = rp[id] === chosen[id] ? rs[id] : ls[id]; });
    const iorder = remote.imported.map(x => x.id).concat(local.imported.map(x => x.id));
    const iseen = new Set();
    return {
      profiles: list,
      imported: iorder.filter(id => imported[id] && !iseen.has(id) && iseen.add(id)).map(id => imported[id]),
      idMap
    };
  }

  /* ---------------- GitHub-gist ---------------- */
  function cfg() { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch (e) { return {}; } }
  function setCfg(c) { localStorage.setItem(CFG_KEY, JSON.stringify(c)); }
  function base() { try { return JSON.parse(localStorage.getItem(BASE_KEY)); } catch (e) { return null; } }
  const baseText = s => JSON.stringify({ profiles: shared(s).profiles, imported: shared(s).imported.map(x => ({ id: x.id, print: print(x) })) });
  function setBase(s) { localStorage.setItem(BASE_KEY, baseText(s)); }
  // Vooraf kijken of het straks past. Loopt het pas na het versturen vast, dan zouden punten dubbel tellen.
  function checkRoom(s) {
    const old = localStorage.getItem(BASE_KEY);
    try { localStorage.setItem(BASE_KEY, baseText(s) + ' '.repeat(20000)); }
    finally { if (old == null) localStorage.removeItem(BASE_KEY); else localStorage.setItem(BASE_KEY, old); }
  }
  const isFull = e => !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22);

  async function gh(path, opts) {
    const c = cfg();
    const res = await fetch(API + path, Object.assign({}, opts, {
      headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + c.token },
        opts && opts.body ? { 'Content-Type': 'application/json' } : {}),
      cache: 'no-store'
    }));
    if (res.status === 401) throw new Error('De code (token) klopt niet of is verlopen.');
    if (res.status === 403 || res.status === 404) {
      if (path.startsWith('/gists/')) throw Object.assign(new Error('gist weg'), { gone: true });
      throw new Error('Geen toestemming: geef de code het vinkje "gist".');
    }
    if (!res.ok) throw new Error('GitHub gaf een fout (' + res.status + ').');
    return res.status === 204 ? null : res.json();
  }

  async function findGist() {
    for (let page = 1; page <= 5; page++) {
      const list = await gh('/gists?per_page=100&page=' + page);
      const hit = list.find(g => g.files && g.files[FILE]);
      if (hit) return hit.id;
      if (list.length < 100) break;
    }
    return null;
  }
  async function readGist(id) {
    const g = await gh('/gists/' + id);
    const f = g.files && g.files[FILE];
    if (!f) return null;
    let text = f.content;
    if (f.truncated && f.raw_url) text = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
    try { return JSON.parse(text); } catch (e) { return null; }
  }
  const payload = s => JSON.stringify({ app: 'pianopret', saved: new Date().toISOString(), profiles: s.profiles, imported: s.imported });

  let running = null;
  /* Eén keer synchroniseren. getLocal() geeft de huidige voortgang, apply(merged) zet de samengevoegde terug. */
  function syncNow(getLocal, apply) {
    if (running) return running;
    running = (async () => {
      const c = cfg();
      if (!c.token) throw new Error('Nog niet gekoppeld.');
      if (!c.gistId) { c.gistId = await findGist(); setCfg(c); }
      let remote = null;
      if (c.gistId) {
        try { remote = await readGist(c.gistId); }
        catch (e) { if (!e.gone) throw e; c.gistId = await findGist(); setCfg(c); remote = c.gistId ? await readGist(c.gistId) : null; }
      }
      const local = getLocal();
      const merged = remote ? merge(base(), local, remote) : shared(local);
      const changedOnline = !remote || !same(shared(remote), shared(merged));
      checkRoom(merged);
      if (changedOnline) {
        const body = JSON.stringify({ description: DESC, files: { [FILE]: { content: payload(merged) } } });
        if (c.gistId) await gh('/gists/' + c.gistId, { method: 'PATCH', body });
        else { const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: DESC, public: false, files: { [FILE]: { content: payload(merged) } } }) }); c.gistId = g.id; }
      }
      setBase(merged);
      c.last = Date.now(); setCfg(c);
      apply(merged);
      return merged;
    })().finally(() => { running = null; });
    return running;
  }

  async function link(token) {
    setCfg({ token: token.trim() });
    try { await gh('/gists?per_page=1'); }
    catch (e) { localStorage.removeItem(CFG_KEY); throw e; }
  }
  // De basis blijft bewaard: wie later opnieuw koppelt, telt zijn punten dan niet dubbel.
  function unlink() { localStorage.removeItem(CFG_KEY); }

  window.PianoSync = {
    merge, syncNow, link, unlink, packStore, unpackSong, isFull,
    linked: () => !!cfg().token,
    lastSync: () => cfg().last || 0
  };
})();
