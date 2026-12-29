/* Optional TV keep-awake for LG OLED / webOS browsers.
   Default OFF so other TVs stay quiet. The TV bar toggle is the user
   gesture that starts Screen Wake Lock and a tiny muted looping video.
   ES5 only (Chromium 65 / WebView 66).

   Skipped inside the Cast receiver: a Cast session already keeps the
   TV awake, and a hidden video can confuse the receiver. */

(function (root) {
  var KEY = "gn-tv-awake";
  var wanted = false;
  var lock = null;
  var video = null;
  var retry = 0;
  var asking = false;
  var bound = false;
  var uiReady = false;
  var btn = null;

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

  function loadWanted() {
    try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; }
  }

  function saveWanted(on) {
    try {
      if (on) localStorage.setItem(KEY, "1");
      else localStorage.removeItem(KEY);
    } catch (e) {}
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
    v.width = 1;
    v.height = 1;
    v.setAttribute("width", "1");
    v.setAttribute("height", "1");
    /* Stay in the layout (opacity 0 / display:none lets some TVs ignore it). */
    v.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0.02;pointer-events:none;z-index:0;";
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
    try { video.removeAttribute("src"); video.load(); } catch (e2) {}
    if (video.parentNode) video.parentNode.removeChild(video);
    video = null;
  }

  function releaseLock() {
    var held = lock;
    lock = null;
    asking = false;
    if (!held) return;
    try { if (held.release) held.release(); } catch (e) {}
  }

  function requestLock() {
    if (lock || asking) return true;
    if (!navigator.wakeLock || !navigator.wakeLock.request) return false;
    asking = true;
    try {
      navigator.wakeLock.request("screen").then(function (held) {
        asking = false;
        if (!wanted) {
          try { if (held.release) held.release(); } catch (e) {}
          return;
        }
        lock = held;
        held.addEventListener("release", function () {
          lock = null;
          if (wanted && !skipped() && !hidden()) acquire();
        });
      }, function () {
        asking = false;
        if (wanted) playVideo();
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

  function halt() {
    clearTimeout(retry);
    retry = 0;
    releaseLock();
    stopVideo();
  }

  function onVis() {
    if (!wanted) return;
    if (hidden()) {
      try { if (video) video.pause(); } catch (e) {}
      return;
    }
    acquire();
  }

  function onGesture() {
    if (wanted && !skipped() && !hidden()) acquire();
  }

  function bindKeep() {
    if (bound) return;
    bound = true;
    document.addEventListener("visibilitychange", onVis);
    document.addEventListener("webkitvisibilitychange", onVis);
    window.addEventListener("pageshow", onGesture);
    document.addEventListener("click", onGesture, true);
    document.addEventListener("keydown", onGesture, true);
    document.addEventListener("touchstart", onGesture, true);
    document.addEventListener("pointerdown", onGesture, true);
    setInterval(function () {
      if (!wanted || skipped() || hidden()) return;
      playVideo();
    }, 8000);
  }

  function iconSvg(on) {
    if (on) {
      return '<svg class="gn-awake-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="4.2" fill="currentColor"/>' +
        '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2.6v2.4M12 19v2.4M2.6 12h2.4M19 12h2.4M5.1 5.1l1.7 1.7M17.2 17.2l1.7 1.7M18.9 5.1l-1.7 1.7M6.8 17.2l-1.7 1.7"/>' +
        "</svg>";
    }
    return '<svg class="gn-awake-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 3.2v2M12 18.8v2M3.2 12h2M18.8 12h2"/>' +
      '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M5 19 L19 5"/>' +
      "</svg>";
  }

  function paintBtn() {
    if (!btn) return;
    btn.setAttribute("aria-pressed", wanted ? "true" : "false");
    btn.setAttribute("aria-label", wanted ? "Keep TV awake on" : "Keep TV awake off");
    btn.innerHTML = iconSvg(wanted) + "<span>" + (wanted ? "Awake on" : "Awake off") + "</span>";
    if (wanted) {
      if ((" " + btn.className + " ").indexOf(" is-on ") === -1) btn.className += " is-on";
    } else {
      btn.className = btn.className.replace(/\bis-on\b/g, "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    }
  }

  function ensureCss() {
    var s;
    if (document.getElementById("gn-awake-css")) return;
    s = document.createElement("style");
    s.id = "gn-awake-css";
    s.type = "text/css";
    s.appendChild(document.createTextNode(
      ".gn-awake-btn{display:-webkit-inline-flex;display:inline-flex;-webkit-align-items:center;align-items:center;}" +
      ".gn-awake-ico{width:1.15em;height:1.15em;margin-right:.35em;vertical-align:middle;color:inherit;}" +
      ".tv-tools .gn-awake-btn{margin-left:.8rem;color:#f7f2ea;}" +
      ".tv-tools .gn-awake-btn.is-on{color:#fff8e8;}" +
      ".pk-filters .gn-awake-btn{margin-left:.6vw;color:#e9e5f0;}" +
      ".pk-filters .gn-awake-btn.is-on{color:#fff8e8;}" +
      ".pk-filters .gn-awake-btn:focus,.pk-filters .gn-awake-btn:focus.is-on{color:#15121c;background:#fff;}" +
      ".pk-filters .gn-awake-btn .gn-awake-ico{width:1.15vw;height:1.15vw;}"
    ));
    (document.head || document.documentElement).appendChild(s);
  }

  function mountUi() {
    var host, pill;
    if (uiReady || skipped() || !document.body) return;
    host = document.querySelector(".tv-tools") || document.querySelector(".pk-filters");
    if (!host) return;
    uiReady = true;
    ensureCss();
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = host.className.indexOf("pk-filters") !== -1 ? "pk-awake" : "tv-awake";
    pill = host.className.indexOf("pk-filters") !== -1;
    btn.className = pill ? "pk-f pk-pill gn-awake-btn" : "tv-btn tv-small tv-focus gn-awake-btn";
    btn.addEventListener("click", function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (ev && ev.stopPropagation) ev.stopPropagation();
      toggle();
    });
    if (pill) {
      var codeBtn = document.getElementById("pk-cd");
      if (codeBtn && codeBtn.parentNode === host) host.insertBefore(btn, codeBtn);
      else host.appendChild(btn);
    } else {
      var full = document.getElementById("tv-full");
      if (full && full.parentNode === host) host.insertBefore(btn, full.nextSibling);
      else host.appendChild(btn);
    }
    paintBtn();
  }

  function setWanted(on, fromGesture) {
    wanted = !!on;
    saveWanted(wanted);
    paintBtn();
    if (!wanted) {
      halt();
      return;
    }
    bindKeep();
    if (fromGesture) acquire();
  }

  function toggle() {
    setWanted(!wanted, true);
  }

  function start() {
    if (skipped()) return;
    mountUi();
    if (wanted) bindKeep();
  }

  function mode() {
    if (skipped() || !wanted) return "off";
    if (lock) return "lock";
    if (video && !video.paused && !video.ended) return "video";
    return "pending";
  }

  wanted = loadWanted();

  function boot() {
    mountUi();
    if (wanted) bindKeep();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  root.GNWake = {
    start: start,
    stop: function () { setWanted(false, false); },
    toggle: toggle,
    skipped: skipped,
    mode: mode,
    wanted: function () { return !!wanted; },
    video: function () { return video; }
  };
})(this);
