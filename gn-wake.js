/* Keep a TV screen from sleeping while a Game Night TV page is open.

   Tries the Screen Wake Lock API (Chrome 84+). If that is missing or
   fails — webOS, Fire TV, old Android WebView — falls back to a tiny
   muted looping video, the way NoSleep.js does. Re-acquires when the
   page becomes visible again.

   Skipped inside the Cast receiver: a Cast session already keeps the
   TV awake, and a hidden video can confuse the receiver. */

(function (root) {
  var wanted = true;
  var lock = null;
  var video = null;
  var retry = 0;
  var asking = false;

  function param(name) {
    var q = (location.search || "").replace(/^\?/, "").split("&");
    var i, p;
    for (i = 0; i < q.length; i++) {
      p = q[i].split("=");
      if (decodeURIComponent(p[0] || "") === name) {
        return decodeURIComponent((p[1] || "").replace(/\+/g, " "));
      }
    }
    return "";
  }

  function skipped() {
    if (param("via") === "cast") return true;
    try {
      if (window !== window.top && /cast-receiver\.html(?:\?|#|$)/.test(String(window.parent.location.pathname))) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function hidden() {
    return document.visibilityState && document.visibilityState !== "visible";
  }

  /* gn-wake.js's own URL, captured while this file is evaluating, when
     document.currentScript is this tag. Read later (e.g. when another
     script calls GNWake.start() synchronously), currentScript is that
     other script and the media would resolve to e.g. tv.js.webm (404). */
  var OWN_SRC = (function () {
    var el = document.currentScript;
    var list, i;
    if (el && el.src && /gn-wake\.js(?:\?|#|$)/.test(el.src)) return el.src;
    list = document.getElementsByTagName("script");
    for (i = list.length - 1; i >= 0; i--) {
      if (list[i].src && /gn-wake\.js(?:\?|#|$)/.test(list[i].src)) {
        return list[i].src;
      }
    }
    return "";
  })();

  function mediaUrl() {
    if (OWN_SRC) return OWN_SRC.replace(/gn-wake\.js(?:\?.*)?$/, "gn-wake");
    return "gn-wake";
  }

  function pickSrc(v) {
    var base = mediaUrl();
    var webm = base + ".webm";
    var mp4 = base + ".mp4";
    /* Prefer MP4 on TVs (webOS, Fire TV). Fall back to WebM for Chromium
       builds that ship without H.264 (our Chrome 65 test binary). */
    try {
      if (v.canPlayType && v.canPlayType('video/mp4; codecs="avc1.42E01E"')) return mp4;
      if (v.canPlayType && v.canPlayType('video/webm; codecs="vp8, vorbis"')) return webm;
      if (v.canPlayType && v.canPlayType("video/webm")) return webm;
    } catch (e) {}
    return mp4;
  }

  function playPromise(v) {
    try {
      var p = v.play();
      if (p && p.then) p.then(function () {}, function () {});
    } catch (e) {}
  }

  function makeVideo() {
    var v, url;
    if (video) return video;
    if (!document.body) return null;
    v = document.createElement("video");
    v.setAttribute("data-gn-wake", "1");
    v.setAttribute("muted", "muted");
    v.setAttribute("loop", "loop");
    v.setAttribute("playsinline", "");
    v.setAttribute("webkit-playsinline", "");
    v.setAttribute("autoplay", "autoplay");
    v.setAttribute("disableRemotePlayback", "");
    v.setAttribute("x-webkit-airplay", "deny");
    v.setAttribute("aria-hidden", "true");
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    v.controls = false;
    v.preload = "auto";
    v.volume = 0;
    if ("disableRemotePlayback" in v) v.disableRemotePlayback = true;
    v.width = 2;
    v.height = 2;
    v.setAttribute("width", "2");
    v.setAttribute("height", "2");
    /* Stay in the layout (opacity 0 / display:none lets some TVs ignore it). */
    v.style.cssText = "position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:0;";
    url = pickSrc(v);
    v.src = url;
    document.body.appendChild(v);
    video = v;
    v.addEventListener("pause", function () {
      if (!wanted || skipped() || hidden() || lock) return;
      clearTimeout(retry);
      retry = setTimeout(acquire, 500);
    });
    v.addEventListener("ended", function () {
      try { v.currentTime = 0; } catch (e) {}
      if (wanted && !skipped() && !hidden() && !lock) playPromise(v);
    });
    return v;
  }

  function playVideo() {
    var v = makeVideo();
    if (v) playPromise(v);
  }

  function stopVideo() {
    if (!video) return;
    try { video.pause(); } catch (e) {}
  }

  function requestLock() {
    if (lock || asking) return true;
    if (!navigator.wakeLock || !navigator.wakeLock.request) return false;
    asking = true;
    try {
      navigator.wakeLock.request("screen").then(function (held) {
        asking = false;
        lock = held;
        stopVideo();
        held.addEventListener("release", function () {
          lock = null;
          if (wanted && !skipped() && !hidden()) acquire();
        });
      }, function () {
        asking = false;
        playVideo();
      });
      return true;
    } catch (e) {
      asking = false;
      return false;
    }
  }

  function acquire() {
    if (!wanted || skipped()) return;
    if (hidden()) return;
    /* Some TVs (webOS) ignore Wake Lock or grant it and still sleep.
       Always also run the silent loop, and re-play after a remote tap. */
    requestLock();
    playVideo();
  }

  function onVis() {
    if (hidden()) {
      stopVideo();
      return;
    }
    acquire();
  }

  function start() {
    if (skipped()) return;
    acquire();
    document.addEventListener("visibilitychange", onVis);
    document.addEventListener("webkitvisibilitychange", onVis);
    window.addEventListener("pageshow", acquire);
    document.addEventListener("click", acquire, true);
    document.addEventListener("keydown", acquire, true);
    document.addEventListener("touchstart", acquire, true);
    document.addEventListener("pointerdown", acquire, true);
    setInterval(function () {
      if (!wanted || skipped() || hidden()) return;
      playVideo();
    }, 8000);
  }

  function mode() {
    if (skipped() || !wanted) return "off";
    if (lock) return "lock";
    if (video && !video.paused && !video.ended) return "video";
    return "pending";
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  root.GNWake = {
    start: acquire,
    skipped: skipped,
    mode: mode,
    video: function () { return video; }
  };
})(this);
