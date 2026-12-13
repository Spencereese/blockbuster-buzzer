/* Wild Halls v5e: TV juice kit (ES5, Chromium 65-safe).
   One rAF loop owns hit-stop, game-area shake and a single half-resolution
   particle canvas with an adaptive cap. Also: pooled rings, banners, title
   slams, letterbox, canopy wipe, and a cue scheduler keyed to server time.
   ?lite=1 = low tier, ?debug=1 = frame-time readout, prefers-reduced-motion
   caps shake, drops hit-stop and trims particles. */
(function () {
  "use strict";
  var J = {};
  window.HJ = J;
  var ua = navigator.userAgent || "";
  var q = location.search || "";
  var cv = parseInt((ua.match(/Chrom(?:e|ium)\/(\d+)/) || [])[1] || "0", 10);
  var stick = /CrKey|AFT[A-Z]|BRAVIA|SMART-TV|Tizen|Web0S|Android TV/i.test(ua);
  var lite = /[?&]lite=1/.test(q);
  var debug = /[?&]debug=1/.test(q);
  var reduced = false;
  try { reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
  if (!cv) cv = parseInt((ua.match(/\b(\d{2,3})\.0\.\d{4}\.\d+/) || [])[1] || "0", 10);
  /* no Web Animations getAnimations() = older than Chrome 84: use the old-TV tier */
  var old = (cv > 0 && cv < 80) || !(window.Element && Element.prototype && "getAnimations" in Element.prototype);
  var tier = lite ? "lite" : old ? "old" : stick ? "stick" : "hi";
  var CAP0 = lite || old ? 80 : stick ? 150 : 300;
  if (reduced) CAP0 = Math.min(CAP0, 30);
  var cap = CAP0;
  J.tier = tier; J.reduced = reduced; J.lite = lite;

  var stageEl = null, layer = null, canvas = null, ctx = null, scale = 0.5;
  var trauma = 0, stopUntil = 0, running = false, last = 0, tAcc = 0;
  var P = [], n = 0, SPR = {};
  var frames = [], allFrames = [], win = [], winSum = 0;
  var dbg = null, dbgAt = 0, idle = false, moteT = 0;
  var cueSeen = {}, cueLog = [], stops = 0;
  window.__juiceFrames = allFrames;
  window.__cueLog = cueLog;

  function now() { return window.performance && performance.now ? performance.now() : Date.now(); }
  function el(tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; (parent || layer).appendChild(e); return e; }
  function restart(e, cls) { e.className = e.className.replace(new RegExp("\\s*" + cls + "\\b", "g"), ""); void e.offsetWidth; e.className += " " + cls; }

  /* ---------- sprites (pre-rendered once; no per-frame gradients) ---------- */
  function sprite(kind, color) {
    var c = document.createElement("canvas");
    var s = 32; c.width = s; c.height = s;
    var g = c.getContext("2d");
    if (kind === "spark" || kind === "mote") {
      var rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      rg.addColorStop(0, "rgba(255,255,255,1)");
      rg.addColorStop(kind === "spark" ? 0.25 : 0.4, color);
      rg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = rg; g.fillRect(0, 0, s, s);
    } else if (kind === "leaf" || kind === "petal") {
      g.fillStyle = color;
      g.beginPath(); g.moveTo(16, 2); g.quadraticCurveTo(30, 16, 16, 30); g.quadraticCurveTo(2, 16, 16, 2); g.fill();
      g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(15, 6, 2, 20);
    } else {
      g.fillStyle = color; g.fillRect(8, 4, 16, 24);
    }
    return c;
  }
  function buildSprites() {
    SPR.spark = sprite("spark", "rgba(255,214,110,0.9)");
    SPR.sparkw = sprite("spark", "rgba(190,240,255,0.9)");
    SPR.mote = sprite("mote", "rgba(255,240,190,0.5)");
    SPR.motec = sprite("mote", "rgba(170,230,255,0.55)");
    SPR.leaf = sprite("leaf", "#6fcf6a");
    SPR.petal = sprite("petal", "#ff9ed2");
    SPR.ember = sprite("spark", "rgba(255,120,60,0.9)");
    SPR.dust = sprite("mote", "rgba(170,160,150,0.6)");
    var cols = ["#ffd166", "#ef476f", "#06d6a0", "#4cc9f0", "#c77dff"];
    for (var i = 0; i < cols.length; i++) SPR["conf" + i] = sprite("conf", cols[i]);
  }

  /* ---------- setup ---------- */
  J.init = function (stage) {
    stageEl = stage;
    if (layer) return;
    document.documentElement.className += " hj-" + tier + (reduced ? " hj-reduced" : "");
    layer = document.createElement("div");
    layer.className = "hj-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
    canvas = el("canvas", "hj-canvas");
    sizeCanvas();
    ctx = canvas.getContext("2d");
    buildSprites();
    window.addEventListener("resize", sizeCanvas);
    if (debug) { dbg = el("div", "hj-debug"); ensure(); }
  };
  function sizeCanvas() {
    if (!canvas) return;
    scale = tier === "hi" ? 0.5 : 0.4;
    canvas.width = Math.max(64, Math.round(window.innerWidth * scale));
    canvas.height = Math.max(64, Math.round(window.innerHeight * scale));
  }
  function ensure() { if (!running && layer) { running = true; last = 0; window.requestAnimationFrame(loop); } }

  /* ---------- the loop ---------- */
  function noise(t, a, b) { return Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4; }
  function loop(ts) {
    if (!last) last = ts;
    var dtMs = ts - last; last = ts;
    if (dtMs > 0 && dtMs < 1000) {
      frames.push(dtMs); if (frames.length > 240) frames.shift();
      if (allFrames.length < 20000) allFrames.push(Math.round(dtMs * 10) / 10);
      win.push(dtMs); winSum += dtMs;
      if (win.length > 30) winSum -= win.shift();
      if (win.length === 30 && winSum / 30 > 20 && cap > 20) { cap = Math.max(20, Math.floor(cap / 2)); win = []; winSum = 0; }
    }
    var real = Math.min(0.05, dtMs / 1000);
    var t = ts / 1000;
    var stopped = ts < stopUntil;
    var dt = stopped ? 0 : real;
    /* shake on the game area only */
    if (stageEl) {
      if (trauma > 0) {
        trauma = Math.max(0, trauma - 1.5 * real);
        var s = trauma * trauma;
        var mx = window.innerWidth / 1920 * 18;
        stageEl.style.transform = "translate3d(" + (mx * s * noise(t, 41, 67)).toFixed(2) + "px," + (mx * 0.66 * s * noise(t, 53, 29)).toFixed(2) + "px,0) rotate(" + (0.6 * s * noise(t, 37, 23)).toFixed(3) + "deg)";
        if (trauma === 0) stageEl.style.transform = "";
      }
    }
    if (!stopped && stageEl && stageEl.className.indexOf("hj-stop") !== -1) stageEl.className = stageEl.className.replace(/\s*hj-stop\b/g, "");
    /* ambient motes on the modern tier */
    if (idle && tier === "hi" && !reduced) { moteT -= real; if (moteT <= 0 && countKind("mote") < 20) { moteT = 0.4; mote(); } }
    step(dt);
    if (dbg && ts - dbgAt > 250) { dbgAt = ts; var st = J.stats(); dbg.textContent = "frame " + st.avg + " ms avg · " + st.p95 + " p95 · " + st.max + " max · parts " + n + "/" + cap + " · " + tier + (reduced ? " · reduced" : ""); }
    if (n > 0 || trauma > 0 || stopped || dbg || idle) window.requestAnimationFrame(loop);
    else { running = false; if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }
  function countKind(k) { var c = 0; for (var i = 0; i < n; i++) if (P[i].m === k) c++; return c; }
  function step(dt) {
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var lighter = false;
    for (var i = 0; i < n; i++) {
      var p = P[i];
      p.vy += p.g * dt; p.vx *= p.drag; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.sway) p.x += Math.sin((p.max - p.life) * 3 + p.ph) * p.sway * dt;
      p.rot += p.vr * dt;
      if (p.life <= 0) { P[i] = P[n - 1]; P[n - 1] = p; n--; i--; continue; }
      var add = p.m === "spark";
      if (add !== lighter) { ctx.globalCompositeOperation = add ? "lighter" : "source-over"; lighter = add; }
      ctx.globalAlpha = Math.min(1, p.life / p.max * 1.6) * p.a;
      var r = p.r * scale;
      if (p.vr) { ctx.save(); ctx.translate(p.x * scale, p.y * scale); ctx.rotate(p.rot); ctx.drawImage(p.s, -r, -r * 1.4, r * 2, r * 2.8); ctx.restore(); }
      else ctx.drawImage(p.s, p.x * scale - r, p.y * scale - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  }
  function add(o) {
    if (!ctx) return null;
    if (n >= cap) return null;
    var p = P[n];
    if (!p) { p = {}; P[n] = p; }
    n++;
    p.x = o.x; p.y = o.y; p.vx = o.vx || 0; p.vy = o.vy || 0; p.g = o.g || 0; p.drag = o.drag || 1;
    p.life = p.max = o.life || 1; p.r = o.r || 8; p.s = o.s; p.m = o.m || "p"; p.a = o.a == null ? 1 : o.a;
    p.sway = o.sway || 0; p.ph = Math.random() * 6; p.rot = Math.random() * 6; p.vr = o.vr || 0;
    return p;
  }
  function mote() {
    var w = window.innerWidth, h = window.innerHeight;
    add({ x: Math.random() * w, y: h * (0.5 + Math.random() * 0.5), vy: -(12 + Math.random() * 18), life: 6 + Math.random() * 4, r: 5 + Math.random() * 6, s: Math.random() < 0.5 ? SPR.mote : SPR.motec, m: "mote", sway: 14, a: 0.7 });
  }
  /* public: a radial burst at page coords */
  J.burst = function (kind, x, y, count, o) {
    if (!layer) return 0;
    o = o || {};
    if (tier !== "hi") count = Math.ceil(count / 2);
    if (reduced) count = Math.ceil(count / 3);
    var sp = (o.speed || 600) * (window.innerWidth / 1920);
    var made = 0;
    for (var i = 0; i < count; i++) {
      var a = o.up ? -Math.PI / 2 + (Math.random() - 0.5) * (o.spread || 1.2) : Math.random() * Math.PI * 2;
      var v = sp * (0.55 + Math.random() * 0.75);
      var s = kind === "conf" ? SPR["conf" + (i % 5)] : SPR[kind] || SPR.spark;
      var p = add({ x: x + (o.w ? (Math.random() - 0.5) * o.w : 0), y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: o.g == null ? 600 : o.g, drag: o.drag || 0.985,
        life: (o.life || 0.9) * (0.7 + Math.random() * 0.6), r: (o.r || 10) * (0.7 + Math.random() * 0.6), s: s, m: kind === "spark" || kind === "sparkw" ? "spark" : kind, sway: o.sway || 0,
        vr: kind === "conf" || kind === "leaf" || kind === "petal" ? (Math.random() - 0.5) * 10 : 0 });
      if (p) made++;
    }
    ensure();
    return made;
  };
  J.rise = function (x, y, count) { /* slow motes for a creature that has to rest */
    if (!layer) return;
    if (tier !== "hi") count = Math.ceil(count / 2);
    for (var i = 0; i < count; i++) add({ x: x + (Math.random() - 0.5) * 80, y: y + Math.random() * 30, vy: -(50 + Math.random() * 50), life: 1.4 + Math.random() * 0.6, r: 7, s: SPR.motec, m: "mote", sway: 30, a: 0.9 });
    ensure();
  };
  J.rain = function (count, secs) { /* confetti/leaf rain spawned gradually */
    if (!layer) return;
    if (tier !== "hi") count = Math.min(count, 80);
    if (reduced) count = Math.min(count, 20);
    var each = Math.max(1, Math.round(count / (secs * 10))), left = count;
    var w = window.innerWidth;
    /* confetti starts under the TV header so it never covers the header buttons */
    var hd = document.querySelector(".tv-head"), y0 = hd && hd.getBoundingClientRect ? hd.getBoundingClientRect().bottom - 10 : -20;
    var iv = setInterval(function () {
      for (var i = 0; i < each && left > 0; i++, left--) {
        var k = Math.random() < 0.25 ? "leaf" : "conf";
        add({ x: Math.random() * w, y: y0, vx: (Math.random() - 0.5) * 60, vy: 120 + Math.random() * 120, g: 40, life: 3 + Math.random(), r: 9, s: k === "conf" ? SPR["conf" + (left % 5)] : SPR.leaf, m: k, sway: 40, vr: (Math.random() - 0.5) * 8 });
      }
      ensure();
      if (left <= 0) clearInterval(iv);
    }, 100);
  };
  J.idle = function (on) { idle = !!on && tier === "hi" && !reduced && !lite; if (idle) ensure(); };

  /* ---------- hit-stop + shake ---------- */
  var PRESET = { tap: [40, 0.15], hit: [60, 0.3], crit: [100, 0.55], weak: [140, 0.7], ko: [160, 0.8], catch: [90, 0.35], big: [200, 0.5], quake: [120, 0.75] };
  J.kick = function (name) {
    var pr = PRESET[name] || PRESET.hit;
    var tr = pr[1];
    if (reduced) tr = Math.min(tr, 0.3);
    trauma = Math.min(reduced ? 0.3 : 1, Math.max(trauma, tr));
    if (!reduced && stageEl) {
      stops++;
      stopUntil = now() + pr[0];
      if (stageEl.className.indexOf("hj-stop") === -1) stageEl.className += " hj-stop";
    }
    ensure();
  };

  /* ---------- pooled DOM flourishes (transform + opacity only) ---------- */
  var rings = [], ringI = 0, banner = null, slamEl = null, lbox = null, wipeEl = null, pulseEl = null;
  J.ring = function (x, y, color) {
    if (!layer) return;
    if (rings.length < 4) rings.push(el("span", "hj-ring"));
    var r = rings[ringI++ % rings.length];
    r.style.left = x + "px"; r.style.top = y + "px"; r.style.borderColor = color || "#ffd166";
    restart(r, "is-go");
  };
  /* v8.1: one centre-screen callout at a time (banners, slams, the TV flash). Others wait their turn;
     at most 2 wait, extras are dropped. While one shows, body gets .hj-center-on so the stage text steps back. */
  var cueQ = [], cueBusy = 0, cueTimer = 0, cueOff = 0;
  function cueBody(on) {
    var b = document.body;
    if (!b) return;
    var has = (" " + b.className + " ").indexOf(" hj-center-on ") !== -1;
    if (on && !has) b.className += " hj-center-on";
    else if (!on && has) b.className = (" " + b.className + " ").replace(" hj-center-on ", " ").replace(/^\s+|\s+$/g, "");
  }
  function cueNext() {
    cueTimer = 0;
    var t = now();
    if (t < cueBusy) { cueTimer = setTimeout(cueNext, cueBusy - t); return; }
    var c = cueQ.shift();
    if (!c) { cueBody(false); return; }
    cueBusy = t + c.ms + 120;
    cueBody(true);
    try { c.fn(); } catch (e) {}
    clearTimeout(cueOff);
    cueTimer = setTimeout(cueNext, c.ms + 120);
  }
  J.cue = function (fn, ms) {
    if (cueQ.length >= 2) return false;
    cueQ.push({ fn: fn, ms: ms || 1600 });
    if (!cueTimer) cueNext();
    return true;
  };
  J.cueState = function () { return { busy: Math.max(0, cueBusy - now()), waiting: cueQ.length }; };
  J.banner = function (title, sub, color, kind) {
    if (!layer) return;
    J.cue(function () { bannerNow(title, sub, color, kind); }, 1600);
  };
  function bannerNow(title, sub, color, kind) {
    if (!banner) { banner = el("div", "hj-banner"); banner.innerHTML = '<p class="hj-banner-sub"></p><p class="hj-banner-t"></p><div class="hj-sig"></div>'; }
    banner.children[0].textContent = sub || "";
    banner.children[1].textContent = title || "";
    banner.children[1].style.color = color || "#ffd166";
    var sig = banner.children[2];
    var bits = "";
    var k = kind || "";
    var cnt = k === "stampede" ? 5 : k === "shell" || k === "crown" ? 6 : k === "howl" ? 3 : k === "pincer" ? 2 : 0;
    for (var i = 0; i < cnt; i++) bits += '<span class="hj-s hj-s-' + k + '" style="-webkit-animation-delay:' + (i * (k === "shell" || k === "crown" ? 0.03 : k === "howl" ? 0.15 : 0.07)) + "s;animation-delay:" + (i * (k === "shell" || k === "crown" ? 0.03 : k === "howl" ? 0.15 : 0.07)) + "s;--i:" + i + '"></span>';
    sig.innerHTML = bits;
    sig.className = "hj-sig is-" + k;
    restart(banner, "is-go");
  }
  J.slam = function (text, kind) {
    if (!layer) return;
    J.cue(function () { slamNow(text, kind); }, kind === "clear" || kind === "win" ? 2200 : 1900);
  };
  function slamNow(text, kind) {
    if (!slamEl) slamEl = el("div", "hj-slam");
    slamEl.textContent = text;
    slamEl.className = "hj-slam is-" + (kind || "title");
    restart(slamEl, "is-go");
  }
  J.letterbox = function (on) {
    if (!layer) return;
    if (!lbox) { lbox = el("div", "hj-lbox"); lbox.innerHTML = "<span></span><span></span>"; }
    lbox.className = "hj-lbox" + (on ? " is-on" : "");
  };
  var emberEl = null;
  J.ember = function (on) {
    if (!layer) return;
    if (!emberEl) { emberEl = document.createElement("div"); emberEl.className = "hj-ember"; layer.insertBefore(emberEl, layer.firstChild); }
    var want = "hj-ember" + (on ? " is-on" : "");
    if (emberEl.className !== want) emberEl.className = want;
  };
  J.wipe = function () {
    if (!layer || reduced) return;
    if (!wipeEl) { wipeEl = el("div", "hj-wipe"); wipeEl.innerHTML = "<span></span><span></span><span></span>"; }
    restart(wipeEl, "is-go");
  };
  J.pulse = function (color) {
    if (!layer) return;
    if (!pulseEl) pulseEl = el("div", "hj-pulse");
    pulseEl.style.borderColor = color || "#ffd166";
    restart(pulseEl, "is-go");
  };
  J.at = function (key, atServer, serverNow, fn) {
    /* schedule fn at a server time; each key fires once. Late cues still fire on the TV (visuals),
       but anything over 1.5 s late is dropped as stale. */
    if (cueSeen[key]) return;
    cueSeen[key] = 1;
    var delay = typeof atServer === "number" ? atServer - serverNow() : 0;
    if (delay < -1500) return;
    setTimeout(function () {
      var late = Math.round(serverNow() - (typeof atServer === "number" ? atServer : serverNow()));
      if (cueLog.length < 500) cueLog.push({ k: key, at: atServer, late: late, pt: Math.round(now()) });
      try { fn(); } catch (e) {}
    }, Math.max(0, delay));
  };
  J.center = function (node) {
    if (!node || !node.getBoundingClientRect) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    var r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  J.stats = function () {
    var a = frames.slice().sort(function (x, y) { return x - y; });
    var sum = 0; for (var i = 0; i < a.length; i++) sum += a[i];
    return { avg: a.length ? Math.round(sum / a.length * 10) / 10 : 0, p95: a.length ? Math.round(a[Math.floor(a.length * 0.95)] * 10) / 10 : 0, max: a.length ? Math.round(a[a.length - 1] * 10) / 10 : 0, n: a.length, parts: n, cap: cap, tier: tier, reduced: reduced };
  };
  J.parts = function () { return n; };
  J.stops = function () { return stops; };
  J.cap = function () { return cap; };
})();
