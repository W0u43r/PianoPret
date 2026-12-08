/* Pianopret – scherm aan houden (geen slaapstand) zolang je speelt.
 *  1. Screen Wake Lock: de nette manier (Chrome, Edge, Safari vanaf iOS 16.4).
 *  2. Lukt dat niet (bijv. in een iPad-app zoals MIDIWeb): een onzichtbaar, stil filmpje laten lopen.
 *     Zolang er video speelt, gaat een iPad niet in slaapstand.
 * Na 10 minuten zonder toetsen of tikken mag het scherm weer gewoon uit (scheelt batterij).
 */
(function () {
  'use strict';

  const IDLE_MS = 10 * 60 * 1000;
  let lock = null, video = null, idleTimer = null, wanted = false, how = 'uit';
  const log = m => { if (window.ppLog) window.ppLog(m); };

  function startVideo() {
    if (!video) {
      video = document.createElement('video');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.setAttribute('muted', '');
      video.setAttribute('aria-hidden', 'true');
      video.muted = true;
      video.loop = true;
      video.src = 'media/awake.mp4';
      video.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
      document.body.appendChild(video);
    }
    if (!video.paused) return;
    const p = video.play();
    if (p && p.then) p.then(() => { how = 'filmpje'; log('scherm blijft aan (filmpje)'); }, () => { how = 'lukt niet'; });
  }

  async function acquire() {
    wanted = true;
    if (lock) return;
    if ('wakeLock' in navigator) {
      try {
        lock = await navigator.wakeLock.request('screen');
        how = 'wake lock';
        log('scherm blijft aan (wake lock)');
        lock.addEventListener('release', () => { lock = null; if (how === 'wake lock') how = 'uit'; });
        return;
      } catch (e) { log('wake lock lukt niet: ' + (e && e.message)); }
    }
    startVideo();
  }

  function release() {
    wanted = false;
    if (lock) { lock.release().catch(() => {}); lock = null; }
    if (video && !video.paused) video.pause();
    how = 'uit';
  }

  // Bij elke toets of tik: (opnieuw) aan, en de tijd tot "mag weer uit" opnieuw laten lopen.
  function activity() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(release, IDLE_MS);
    if (!lock && !(video && !video.paused)) acquire();
  }

  ['pointerdown', 'touchstart', 'keydown'].forEach(k => document.addEventListener(k, activity, { capture: true, passive: true }));
  // Terug in de app: de wake lock is dan vervallen, dus opnieuw aanvragen.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && wanted) acquire(); });

  window.PianoAwake = { activity, status: () => how };
})();
