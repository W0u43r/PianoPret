/* Pianopret – scherm aan houden (geen slaapstand) zolang je speelt.
 *  1. Screen Wake Lock: de nette manier (Chrome, Edge, Safari vanaf iOS 16.4).
 *  2. Op de iPad ook nog een onzichtbaar, stil filmpje (zoals NoSleep.js). In iPad-apps zoals MIDIWeb
 *     zegt de wake lock vaak "gelukt", maar houdt hij het scherm toch niet aan.
 *     Let op: iOS houdt het scherm alleen wakker voor een filmpje dat geluid heeft (een stil geluidsspoor),
 *     niet op stil staat en niet herhaalt. Daarom zetten we het zelf steeds terug naar het begin.
 * Na 20 minuten zonder toetsen of tikken mag het scherm weer gewoon uit (scheelt batterij).
 */
(function () {
  'use strict';

  const IDLE_MS = 20 * 60 * 1000;
  const IOS = /iPad|iPhone|iPod|MIDIWeb/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let lock = null, video = null, idleTimer = null, wanted = false, asking = false;
  let lockOk = false, videoOk = false;
  const log = m => { if (window.ppLog) window.ppLog(m); };

  function makeVideo() {
    video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    video.setAttribute('title', 'Pianopret');
    video.preload = 'auto';
    video.src = 'media/nosleep.mp4';   // 1 beeldje met een stil geluidsspoor (NoSleep.js, MIT)
    video.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none';
    // niet "loop": een herhalend filmpje telt voor iOS niet. Zelf terugspoelen voor het einde.
    video.addEventListener('timeupdate', () => { if (video.currentTime > 0.5) video.currentTime = Math.random() * 0.4; });
    video.addEventListener('pause', () => { videoOk = false; });
    document.body.appendChild(video);
  }
  function startVideo() {
    if (!video) makeVideo();
    if (!video.paused) return;
    const p = video.play();
    if (p && p.then) p.then(() => { if (!videoOk) log('scherm blijft aan (filmpje)'); videoOk = true; },
      e => { videoOk = false; log('filmpje start niet: ' + (e && e.name)); });
  }

  async function requestLock() {
    if (lock || asking || !('wakeLock' in navigator)) return;
    asking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      lockOk = true;
      log('wake lock aan');
      lock.addEventListener('release', () => { lock = null; lockOk = false; });
    } catch (e) { lockOk = false; log('wake lock lukt niet: ' + (e && e.message)); }
    finally { asking = false; }
  }

  function acquire() {
    wanted = true;
    requestLock().then(() => {
      // Op iOS altijd ook het filmpje; elders alleen als de wake lock niet lukt.
      if (wanted && (IOS || !lock)) startVideo();
    });
  }

  function release() {
    wanted = false;
    if (lock) { lock.release().catch(() => {}); lock = null; }
    if (video && !video.paused) video.pause();
    lockOk = videoOk = false;
    log('scherm mag weer uit (20 min niets gedaan)');
  }

  // Bij elke toets of tik: (opnieuw) aan, en de tijd tot "mag weer uit" opnieuw laten lopen.
  function activity() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(release, IDLE_MS);
    if (!lock || (IOS && !videoOk)) acquire();
  }

  ['pointerdown', 'touchend', 'keydown'].forEach(k => document.addEventListener(k, activity, { capture: true, passive: true }));
  // Terug in de app: de wake lock is dan vervallen en het filmpje gepauzeerd, dus opnieuw.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && wanted) acquire(); });

  window.PianoAwake = {
    activity,
    status: () => [lockOk && 'wake lock', videoOk && 'filmpje'].filter(Boolean).join(' + ') || 'uit'
  };
})();
