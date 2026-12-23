/* Ring Out TV audio. ES5, Web Audio only (Chromium 65 / webOS). */
(function (root) {
  "use strict";

  var KEY = "gn-tv-mute";
  var ctx = null;
  var master = null;
  var sfxGain = null;
  var muted = false;
  var unlocked = false;

  try { muted = root.localStorage.getItem(KEY) === "1"; } catch (e) {}

  function context() {
    var C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    if (ctx) return ctx;
    try { ctx = new C(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    sfxGain = ctx.createGain();
    sfxGain.gain.value = 1;
    sfxGain.connect(master);
    master.connect(ctx.destination);
    return ctx;
  }

  function tone(type, freq, t, dur, peak) {
    var o, g;
    if (!ctx) return;
    o = ctx.createOscillator();
    g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noiseBurst(t, dur, peak, freq) {
    var buf, src, g, f, data, i, len;
    if (!ctx) return;
    len = Math.floor(ctx.sampleRate * dur);
    buf = ctx.createBuffer(1, len, ctx.sampleRate);
    data = buf.getChannelData(0);
    for (i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    src = ctx.createBufferSource();
    src.buffer = buf;
    f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function unlock() {
    var c = context();
    if (!c) return false;
    unlocked = true;
    if (c.resume) {
      try { c.resume(); } catch (e) {}
    }
    return true;
  }

  function applyMute() {
    if (master && ctx) master.gain.setValueAtTime(muted ? 0 : 0.9, ctx.currentTime);
    paint();
  }

  function toggle() {
    muted = !muted;
    try { root.localStorage.setItem(KEY, muted ? "1" : "0"); } catch (e) {}
    applyMute();
  }

  function paint() {
    var btn = root.document && root.document.getElementById("tv-mute");
    var word;
    if (!btn) return;
    word = root.document.getElementById("tv-mute-word");
    if (btn.classList) btn.classList.toggle("is-muted", muted);
    btn.setAttribute("aria-pressed", muted ? "true" : "false");
    btn.setAttribute("aria-label", muted ? "Sound off" : "Sound on");
    if (word) word.textContent = muted ? "Off" : "On";
  }

  function effect(name) {
    var t;
    if (!unlocked) return;
    if (!context()) return;
    t = ctx.currentTime;
    if (name === "dash") noiseBurst(t, 0.14, 0.22, 700);
    else if (name === "hit") {
      tone("square", 160, t, 0.1, 0.22);
      tone("square", 90, t, 0.12, 0.16);
      noiseBurst(t, 0.12, 0.22, 380);
    } else if (name === "boing") {
      tone("sine", 420, t, 0.12, 0.16);
      tone("sine", 640, t + 0.06, 0.14, 0.14);
    } else if (name === "meteor") {
      tone("sawtooth", 70, t, 0.35, 0.16);
      noiseBurst(t, 0.3, 0.22, 180);
    } else if (name === "warn") tone("sine", 880, t, 0.08, 0.08);
    else if (name === "ko" || name === "splash") {
      tone("triangle", 520, t, 0.14, 0.16);
      tone("triangle", 180, t + 0.08, 0.34, 0.2);
      noiseBurst(t, 0.22, 0.2, 220);
    } else if (name === "shock") {
      tone("sine", 240, t, 0.2, 0.16);
      tone("sine", 480, t + 0.05, 0.18, 0.12);
    } else if (name === "power") {
      tone("sine", 660, t, 0.1, 0.1);
      tone("sine", 990, t + 0.08, 0.12, 0.08);
    } else if (name === "go") tone("sine", 520, t, 0.08, 0.07);
    else if (name === "round") {
      tone("triangle", 392, t, 0.12, 0.1);
      tone("triangle", 523, t + 0.1, 0.16, 0.1);
    } else if (name === "win") {
      tone("triangle", 523.25, t, 0.18, 0.12);
      tone("triangle", 659.25, t + 0.14, 0.18, 0.12);
      tone("triangle", 783.99, t + 0.28, 0.2, 0.12);
      tone("triangle", 1046.5, t + 0.42, 0.32, 0.12);
    }
  }

  function bind() {
    var btn = root.document.getElementById("tv-mute");
    if (btn && !btn.getAttribute("data-bound")) {
      btn.setAttribute("data-bound", "1");
      btn.addEventListener("click", function (ev) {
        if (ev.preventDefault) ev.preventDefault();
        unlock();
        toggle();
      });
    }
    paint();
  }

  function onGesture() { unlock(); }
  root.document.addEventListener("keydown", onGesture, true);
  root.document.addEventListener("click", onGesture, true);
  root.document.addEventListener("touchstart", onGesture, true);
  if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", bind);
  else bind();

  root.RingSound = {
    unlock: unlock,
    toggle: toggle,
    paint: paint,
    effect: effect
  };
})(window);
