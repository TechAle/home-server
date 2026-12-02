/**
 * WebView identity and injected scripts for the AniSaturn player.
 * Same browser identity the server uses for AniSaturn.
 */
export const ANISATURN_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36';

/** Disable popups, alerts and target=_blank links inside the player. */
export const NO_POPUPS_JS = `
(function () {
  try {
    window.open = function () { return null; };
    window.alert = function () {};
    window.confirm = function () { return false; };
    window.prompt = function () { return null; };
    document.addEventListener('click', function (event) {
      var node = event.target;
      while (node && node !== document) {
        if (node.tagName === 'A' && node.target === '_blank') {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        node = node.parentNode;
      }
    }, true);
  } catch (error) {}
})();
(function () {
  function post(value) {
    try {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(
          JSON.stringify({type: 'player-fullscreen', value: value})
        );
      }
    } catch (error) {}
  }
  function leaveNative() {
    try { if (document.exitFullscreen) document.exitFullscreen(); } catch (error) {}
    try { if (document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch (error) {}
  }
  document.addEventListener('fullscreenchange', function () {
    if (document.fullscreenElement) { leaveNative(); post(true); }
  }, true);
  document.addEventListener('webkitfullscreenchange', function () {
    if (document.webkitFullscreenElement) { leaveNative(); post(true); }
  }, true);
  document.addEventListener('webkitbeginfullscreen', function (event) {
    try { if (event.target && event.target.webkitExitFullscreen) event.target.webkitExitFullscreen(); } catch (error) {}
    post(true);
  }, true);
})();
true;
`;

/**
 * A local MP4 is shown as a WebKit media document: the generated <video> has a
 * fixed ~700px size and ignores the view size. Force it to fill the WebView so
 * fullscreen covers the whole window (object-fit keeps the aspect ratio), and
 * wire the shortcuts the player advertises (space, arrows ±5s).
 */
export const FILL_LOCAL_VIDEO_JS = `
(function () {
  function video() {
    return document.querySelector('video');
  }
  function fit() {
    try {
      var root = document.documentElement;
      var body = document.body;
      if (root) {
        root.style.margin = '0';
        root.style.width = '100%';
        root.style.height = '100%';
        root.style.background = '#000';
        root.style.overflow = 'hidden';
      }
      if (body) {
        body.style.margin = '0';
        body.style.width = '100%';
        body.style.height = '100%';
        body.style.background = '#000';
        body.style.overflow = 'hidden';
      }
      var player = video();
      if (player) {
        player.style.width = '100%';
        player.style.height = '100%';
        player.style.maxWidth = 'none';
        player.style.maxHeight = 'none';
        player.style.objectFit = 'contain';
        player.style.background = '#000';
      }
    } catch (error) {}
  }
  function focusPlayer() {
    try {
      var player = video();
      if (player) {
        player.setAttribute('tabindex', '0');
        player.focus();
      }
      window.focus();
    } catch (error) {}
  }
  function togglePlayback() {
    var player = video();
    if (!player) return;
    if (player.paused) {
      var started = player.play();
      if (started && started.catch) started.catch(function () {});
    } else {
      player.pause();
    }
  }
  function seek(delta) {
    var player = video();
    if (!player) return;
    var next = player.currentTime + delta;
    if (next < 0) next = 0;
    if (isFinite(player.duration) && next > player.duration) next = player.duration;
    player.currentTime = next;
  }
  document.addEventListener('keydown', function (event) {
    var key = event.key || event.code || '';
    if (key === ' ' || key === 'Spacebar' || key === 'Space') {
      event.preventDefault();
      event.stopPropagation();
      togglePlayback();
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Left' || key === 'Right') {
      event.preventDefault();
      event.stopPropagation();
      seek(key === 'ArrowRight' || key === 'Right' ? 5 : -5);
    }
  }, true);
  document.addEventListener('click', focusPlayer, true);
  fit();
  focusPlayer();
  document.addEventListener('DOMContentLoaded', function () { fit(); focusPlayer(); }, true);
  window.addEventListener('resize', fit);
  setTimeout(function () { fit(); focusPlayer(); }, 150);
})();
true;
`;

/** Resume support: seek to the saved position and report progress to RN. */
export function buildLocalVideoJs(startAt: number): string {
  const start = Number.isFinite(startAt)
    ? Math.max(0, Math.floor(startAt))
    : 0;

  return `
(function () {
  var START_AT = ${start};
  function player() {
    return document.querySelector('video');
  }
  function post(payload) {
    try {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    } catch (error) {}
  }
  function report(final) {
    var video = player();
    if (!video) return;
    post({
      type: 'player-progress',
      value: video.currentTime,
      final: !!final
    });
  }
  function reportDuration(video) {
    if (!video || video.getAttribute('data-duration-sent') === '1') return;
    if (!isFinite(video.duration) || video.duration <= 0) return;
    video.setAttribute('data-duration-sent', '1');
    post({type: 'player-duration', value: video.duration});
  }
  function attach(video) {
    if (!video || video.getAttribute('data-resume-attached') === '1') return;
    video.setAttribute('data-resume-attached', '1');
    var last = 0;
    function send(final) {
      var now = Date.now();
      if (final || now - last >= 1000) {
        last = now;
        report(!!final);
      }
    }
    reportDuration(video);
    video.addEventListener('loadedmetadata', function () { reportDuration(video); });
    video.addEventListener('durationchange', function () { reportDuration(video); });
    video.addEventListener('timeupdate', function () { send(false); });
    video.addEventListener('pause', function () { send(true); });
    video.addEventListener('seeked', function () { send(true); });
    video.addEventListener('ended', function () { send(true); post({type: 'player-ended'}); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') send(true);
    });
    window.addEventListener('beforeunload', function () { send(true); });
  }
  function applyStart() {
    var video = player();
    if (!video) return;
    reportDuration(video);
    var resuming = false;
    if (START_AT > 1) {
      var duration = video.duration;
      // Ignore a saved position that is basically the end of the video.
      if (!isFinite(duration) || START_AT < duration - 5) {
        try {
          video.currentTime = START_AT;
          resuming = true;
        } catch (error) {}
      }
    }
    if (!resuming) {
      attach(video);
      return;
    }
    // Do not report timeupdate until the resume seek lands: a first message at
    // 0 would overwrite the saved position before the video moves.
    var attached = false;
    function attachAfterResume() {
      if (attached) return;
      attached = true;
      video.removeEventListener('seeked', attachAfterResume);
      attach(video);
    }
    video.addEventListener('seeked', attachAfterResume);
    setTimeout(attachAfterResume, 1000);
  }
  var video = player();
  if (video) {
    if (video.readyState >= 1) {
      applyStart();
    } else {
      video.addEventListener('loadedmetadata', function () { applyStart(); });
    }
  } else {
    document.addEventListener('DOMContentLoaded', applyStart);
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (player()) {
        clearInterval(timer);
        applyStart();
      } else if (tries > 40) {
        clearInterval(timer);
      }
    }, 100);
  }
})();
true;
`;
}

/** Only the resolved /embed/ page may be loaded; every other navigation is dropped. */
export function isAllowedEmbedRequest(
  requestUrl: string,
  embedUrl: string,
): boolean {
  if (requestUrl === 'about:blank') {return true;}
  if (/^(?:data|blob):/i.test(requestUrl)) {return true;}

  const allowed = /^https:\/\/([^/?#]+)(\/embed\/[^?#]*)/i.exec(embedUrl);
  if (!allowed) {return false;}
  const target = /^https:\/\/([^/?#]+)(\/embed\/[^?#]*)/i.exec(requestUrl);
  if (!target) {return false;}

  const trim = (value: string) => value.replace(/\/+$/, '');
  return (
    target[1].toLowerCase() === allowed[1].toLowerCase() &&
    trim(target[2]) === trim(allowed[2])
  );
}
