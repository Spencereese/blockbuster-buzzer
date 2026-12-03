/* Shared Game Night TV audio. ES5 WebAudio, no sound files.
   Mute is remembered in localStorage (gn-tv-mute). A click, tap, or
   remote keypress unlocks audio on old TV browsers (Chromium 65 / webOS). */
(function (root) {
  "use strict";
  var KEY = "gn-tv-mute";
  var ctx = null;
  var unlocked = false;
  var muted = false;
  var musicOn = false;
  var musicTimer = 0;
  var musicBar = 0;
  /* Optional lofi file (set with GnSound.lofi(src)): loops under the sounds and ducks for them. */
  var lofiSrc = "";
  var lofiEl = null;
  var lofiBad = false;
  var duckTimer = 0;
  var LOFI_VOL = 0.28;
  function lofiPlay() {
    var p;
    if (!lofiSrc || lofiBad || muted || !unlocked) return false;
    if (!lofiEl) {
      try {
        lofiEl = new Audio(lofiSrc);
        lofiEl.loop = true;
        lofiEl.volume = LOFI_VOL;
        lofiEl.addEventListener("error", function () { lofiBad = true; if (musicOn && !muted) startMusic(); });
      } catch (e) { lofiBad = true; lofiEl = null; return false; }
    }
    try {
      p = lofiEl.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e2) { return false; }
    return true;
  }
  function lofiPause() { if (lofiEl) { try { lofiEl.pause(); } catch (e) {} } }
  function duck() {
    var step = 0;
    if (!lofiEl || lofiEl.paused) return;
    clearInterval(duckTimer);
    lofiEl.volume = LOFI_VOL * 0.2;
    duckTimer = setTimeout(function () {
      duckTimer = setInterval(function () {
        step += 1;
        if (!lofiEl) { clearInterval(duckTimer); return; }
        lofiEl.volume = Math.min(LOFI_VOL, LOFI_VOL * (0.2 + step * 0.1));
        if (step >= 8) clearInterval(duckTimer);
      }, 120);
    }, 1300);
  }
  try { muted = localStorage.getItem(KEY) === "1"; } catch (e) {}

  function AC() { return root.AudioContext || root.webkitAudioContext; }

  function context() {
    var C = AC();
    if (!C) return null;
    if (!ctx) ctx = new C();
    if (ctx.state === "suspended" && ctx.resume) ctx.resume();
    return ctx;
  }

  function unlock() {
    var c = context();
    if (!c) return false;
    unlocked = true;
    if (c.state === "suspended" && c.resume) c.resume();
    try {
      var b = c.createBuffer(1, 1, 22050);
      var s = c.createBufferSource();
      s.buffer = b;
      s.connect(c.destination);
      if (s.start) s.start(0); else s.noteOn(0);
    } catch (e) {}
    if (musicOn && !muted) startMusic();
    return true;
  }

  function bindUnlock() {
    function once() {
      unlock();
      document.removeEventListener("click", once, true);
      document.removeEventListener("touchstart", once, true);
      document.removeEventListener("keydown", once, true);
      document.removeEventListener("pointerdown", once, true);
    }
    document.addEventListener("click", once, true);
    document.addEventListener("touchstart", once, true);
    document.addEventListener("keydown", once, true);
    document.addEventListener("pointerdown", once, true);
  }

  function isMuted() { return muted; }
  function setMuted(on) {
    muted = !!on;
    try { localStorage.setItem(KEY, muted ? "1" : "0"); } catch (e) {}
    if (muted) stopMusic(true);
    else {
      unlock();
      if (musicOn) startMusic();
    }
    paintButtons();
  }
  function toggle() { setMuted(!muted); return muted; }

  function paintButtons() {
    var list = document.querySelectorAll("[data-gn-mute]");
    var i, btn, on;
    on = !muted;
    for (i = 0; i < list.length; i++) {
      btn = list[i];
      btn.setAttribute("aria-pressed", on ? "false" : "true");
      if (!btn.getAttribute("data-label-off")) {
        btn.textContent = on ? "Sound on" : "Sound off";
      }
      btn.setAttribute("aria-label", on ? "Mute sounds" : "Unmute sounds");
    }
  }

  function tone(c, type, freq, at, dur, vol, slide) {
    var osc, amp, start, len, gain;
    if (!c) return;
    osc = c.createOscillator();
    amp = c.createGain();
    start = c.currentTime + (at || 0);
    len = dur || 0.12;
    gain = vol || 0.16;
    osc.type = type || "square";
    osc.frequency.setValueAtTime(freq, start);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), start + len);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + len);
    osc.connect(amp);
    amp.connect(c.destination);
    if (osc.start) { osc.start(start); osc.stop(start + len + 0.02); }
    else { osc.noteOn(start); osc.noteOff(start + len + 0.02); }
  }

  function play(name, extra) {
    var c, n, i;
    if (muted) return false;
    if (name !== "tick" && name !== "timer") duck();
    c = context();
    if (!c || c.state === "suspended") return false;
    n = extra || 1;
    if (name === "tick") { tone(c, "square", 1400, 0, 0.035, 0.07); return true; }
    if (name === "ding" || name === "correct") {
      for (i = 0; i < n; i++) {
        tone(c, "sine", 880, i * 0.14, 0.16, 0.2);
        tone(c, "sine", 1320, i * 0.14 + 0.02, 0.12, 0.1);
      }
      return true;
    }
    if (name === "miss" || name === "wrong") {
      tone(c, "square", 220, 0, 0.22, 0.18, 90);
      return true;
    }
    if (name === "buzz") {
      tone(c, "sawtooth", 140, 0, 0.28, 0.22);
      tone(c, "square", 90, 0.02, 0.22, 0.12);
      return true;
    }
    if (name === "timer") {
      tone(c, "square", 980, 0, 0.06, 0.1);
      return true;
    }
    if (name === "timeup") {
      tone(c, "square", 420, 0, 0.12, 0.16);
      tone(c, "square", 280, 0.12, 0.22, 0.16, 90);
      return true;
    }
    if (name === "bankrupt") {
      tone(c, "sawtooth", 180, 0, 0.22, 0.22, 70);
      tone(c, "sawtooth", 120, 0.16, 0.35, 0.22, 50);
      return true;
    }
    if (name === "misfortune") {
      tone(c, "triangle", 494, 0, 0.14, 0.16);
      tone(c, "triangle", 392, 0.12, 0.14, 0.16);
      tone(c, "triangle", 311, 0.24, 0.28, 0.18);
      return true;
    }
    if (name === "achieve") {
      tone(c, "sine", 659, 0, 0.12, 0.14);
      tone(c, "sine", 880, 0.1, 0.12, 0.14);
      tone(c, "sine", 1175, 0.2, 0.3, 0.15);
      return true;
    }
    if (name === "solve" || name === "fanfare") {
      tone(c, "sine", 523, 0, 0.18, 0.18);
      tone(c, "sine", 659, 0.14, 0.18, 0.18);
      tone(c, "sine", 784, 0.28, 0.18, 0.18);
      tone(c, "sine", 1046, 0.42, 0.45, 0.2);
      return true;
    }
    return false;
  }

  function eventSound(e) {
    if (!e || !e.k) return;
    if (e.k === "hit" || e.k === "vowel") play("ding", e.n || 1);
    else if (e.k === "miss" || e.k === "vmiss" || e.k === "wrong" || e.k === "lose") play("miss");
    else if (e.k === "bankrupt") play("bankrupt");
    else if (e.k === "swap" || e.k === "gift" || e.k === "spoil") play("misfortune");
    else if (e.k === "solve") play("solve");
  }

  /* A quiet synthesized bed (original, not a copied theme). */
  function startMusic() {
    musicOn = true;
    if (muted || !unlocked) return;
    if (lofiSrc && !lofiBad && lofiPlay()) return;
    if (musicTimer) return;
    musicBar = 0;
    function bar() {
      var c, t, notes, j;
      if (!musicOn || muted) { musicTimer = 0; return; }
      c = context();
      if (!c || c.state === "suspended") { musicTimer = setTimeout(bar, 800); return; }
      notes = musicBar % 2 === 0 ? [196, 247, 294, 247] : [175, 220, 262, 220];
      t = 0;
      for (j = 0; j < notes.length; j++) {
        tone(c, "triangle", notes[j], t, 0.42, 0.035);
        tone(c, "sine", notes[j] * 2, t + 0.02, 0.28, 0.012);
        t += 0.45;
      }
      musicBar += 1;
      musicTimer = setTimeout(bar, 1800);
    }
    bar();
  }
  function stopMusic(keepWanted) {
    if (!keepWanted) musicOn = false;
    lofiPause();
    clearTimeout(musicTimer);
    musicTimer = 0;
  }
  function setMusic(on) {
    if (on) startMusic();
    else stopMusic();
  }

  function bindButtons() {
    var list = document.querySelectorAll("[data-gn-mute]");
    var i;
    function onClick(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      toggle();
    }
    for (i = 0; i < list.length; i++) list[i].addEventListener("click", onClick);
    paintButtons();
  }

  bindUnlock();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindButtons);
  else bindButtons();

  var api = {
    unlock: unlock, play: play, event: eventSound,
    music: setMusic, lofi: function (src) { lofiSrc = src || ""; }, muted: isMuted, setMuted: setMuted, toggle: toggle,
    ready: function () { return unlocked; }, paint: paintButtons
  };
  root.GnSound = api;
  root.WheelSound = api;
})(this);
