/*
 * Service worker: maakt Pianopret installeerbaar en offline bruikbaar.
 *  - Eigen bestanden: eerst het netwerk (aanpassingen zijn meteen zichtbaar), anders de bewaarde versie.
 *  - Bladmuziek (VexFlow), lettertypes en pianosamples komen van andere sites en veranderen nooit:
 *    die worden één keer bewaard en daarna uit de opslag gehaald.
 *    Instrumentklanken (gleitz.github.io) worden bewaard zodra een liedje ze gebruikt.
 */
const CACHE = 'pianopret-v31';
const EXTERN = 'pianopret-extern-v1';
const FILES = [
  './', 'index.html', 'manifest.json', 'css/style.css', 'css/themes.css',
  'js/songs.js', 'js/instruments.js', 'js/audio.js', 'js/midi.js', 'js/sheet.js', 'js/lessons.js', 'js/rewards.js', 'js/importer.js', 'js/awake.js', 'js/sync.js', 'js/games.js', 'js/app.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/favicon-32.png', 'media/nosleep.mp4'
];
const SAMPLES = ['A1', 'C2', 'Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4', 'A4',
                 'C5', 'Ds5', 'Fs5', 'A5', 'C6', 'Ds6', 'Fs6', 'A6', 'C7']
  .map(n => 'https://tonejs.github.io/audio/salamander/' + n + '.mp3');
const VEXFLOW = 'https://cdn.jsdelivr.net/npm/vexflow@4.2.5/build/cjs/vexflow.js';
const EXTERN_HOSTS = ['tonejs.github.io', 'gleitz.github.io', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    await (await caches.open(CACHE)).addAll(FILES);
    // extern: zo veel mogelijk alvast ophalen, maar de installatie mislukt niet als dat niet lukt
    const ext = await caches.open(EXTERN);
    await Promise.all(SAMPLES.map(u => ext.add(u).catch(() => {})).concat(
      fetch(VEXFLOW, { mode: 'no-cors' }).then(r => ext.put(VEXFLOW, r)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== EXTERN).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    e.respondWith(
      // pagina zelf (navigatie): zonder extra opties ophalen, sommige browsers (Safari/iPad) weigeren die anders
      (e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' }))
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
          return res;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true })
          .then(r => r || caches.match('index.html'))
          .then(r => r || fetch(e.request)))
    );
  } else if (EXTERN_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(EXTERN).then(c => c.match(e.request.url).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok || res.type === 'opaque') c.put(e.request.url, res.clone());
      return res;
    }))));
  }
});
