/* Epstein Dungeons TV audio. ES5, Web Audio only (Chromium 65 / webOS).
   No samples and no CDN. A quiet minor-key loop sits under the effects.
   The context is created on the first remote key, click, or touch, because
   old TV browsers stay silent until a user gesture. */
(function (root) {
  "use strict";

  var KEY = "gn-tv-mute";
  var ctx = null;
  var master = null;
  var musicGain = null;
  var sfxGain = null;
  var warmth = null;
  var noiseBuf = null;
  var muted = false;
  var unlocked = false;
  var mode = "off";
  var timer = 0;
  var nextNote = 0;
  var beat = 0;
  var log = [];
  var heard = {};

  try { muted = root.localStorage.getItem(KEY) === "1"; } catch (e) {}

  var CHILL = [
    [110, 164.81, 220],
    [87.31, 130.81, 174.61],
    [98, 146.83, 196],
    [82.41, 123.47, 164.81]
  ];
  var BOSS = [
    [110, 130.81, 164.81],
    [103.83, 155.56, 207.65],
    [92.5, 138.59, 185],
    [98, 146.83, 196]
  ];

  function note(msg) {
    if (!heard[msg]) {
      heard[msg] = 0;
      log.push(msg);
      if (log.length > 60) log.shift();
      if (root.console && root.console.log) root.console.log("dungeon-audio " + msg);
    }
    heard[msg] += 1;
  }

  function context() {
    var C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    if (ctx) return ctx;
    try { ctx = new C(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    warmth = ctx.createBiquadFilter();
    warmth.type = "lowpass";
    warmth.frequency.value = 1600;
    warmth.Q.value = 0.5;
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.34;
    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.9;
    musicGain.connect(warmth);
    warmth.connect(master);
    sfxGain.connect(master);
    master.connect(ctx.destination);
    note("context " + ctx.state);
    return ctx;
  }

  function noise() {
    var c, len, buf, data, i;
    c = context();
    if (!c) return null;
    if (noiseBuf) return noiseBuf;
    len = c.sampleRate * 0.4;
    buf = c.createBuffer(1, len, c.sampleRate);
    data = buf.getChannelData(0);
    for (i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  function envGain(when, peak, dur, dest) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    g.connect(dest);
    return g;
  }

  function tone(type, freq, when, dur, peak, dest) {
    var o, g;
    if (!ctx) return;
    o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    g = envGain(when, peak, dur, dest);
    o.connect(g);
    o.start(when);
    o.stop(when + dur + 0.03);
  }

  function noiseBurst(when, dur, peak, freq, type, dest) {
    var src, f, g;
    if (!ctx || !noise()) return;
    src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    f = ctx.createBiquadFilter();
    f.type = type || "lowpass";
    f.frequency.setValueAtTime(freq, when);
    g = envGain(when, peak, dur, dest);
    src.connect(f);
    f.connect(g);
    src.start(when);
    src.stop(when + dur + 0.03);
  }

  function kick(when, strong) {
    var o, g;
    o = ctx.createOscillator();
    g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(strong ? 156 : 120, when);
    o.frequency.exponentialRampToValueAtTime(46, when + 0.14);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(strong ? 0.5 : 0.26, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    o.connect(g);
    g.connect(musicGain);
    o.start(when);
    o.stop(when + 0.22);
  }

  function hat(when, open) {
    noiseBurst(when, open ? 0.09 : 0.035, open ? 0.07 : 0.045, 6000, "highpass", musicGain);
  }

  function snare(when) {
    tone("triangle", 196, when, 0.08, 0.08, musicGain);
    noiseBurst(when, 0.12, 0.1, 1800, "highpass", musicGain);
  }

  function pad(when, freqs, dur) {
    var i, o, g;
    for (i = 0; i < freqs.length; i++) {
      o = ctx.createOscillator();
      g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(freqs[i], when);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.04, when + 0.18);
      g.gain.linearRampToValueAtTime(0.02, when + dur * 0.72);
      g.gain.linearRampToValueAtTime(0.0001, when + dur);
      o.connect(g);
      g.connect(musicGain);
      o.start(when);
      o.stop(when + dur + 0.02);
    }
  }

  function bass(when, freq, dur) {
    var o, g;
    o = ctx.createOscillator();
    g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.09, when + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g);
    g.connect(musicGain);
    o.start(when);
    o.stop(when + dur + 0.02);
  }

  function pulse(when, freq, dur) {
    tone("sawtooth", freq, when, dur, 0.035, musicGain);
  }

  function scheduleBeat(when, index, kind) {
    var bpm = kind === "boss" ? 108 : 74;
    var spb = 60 / bpm;
    var chords = kind === "boss" ? BOSS : CHILL;
    var chord = chords[(index / 4) | 0];
    if (index % 4 === 0) {
      pad(when, chord, spb * 3.7);
      bass(when, chord[0] / 2, spb * 0.85);
      kick(when, true);
    }
    if (index % 4 === 2) snare(when);
    if (kind === "boss" && index % 2 === 1) kick(when, false);
    hat(when, index % 2 === 1);
    if (kind === "boss" && index % 4 === 0) pulse(when, chord[0], spb * 0.35);
  }

  function scheduler() {
    var c, look, bpm, spb;
    timer = 0;
    c = ctx;
    if (!c || !unlocked) return;
    if (mode === "chill" || mode === "boss") {
      if (warmth) warmth.frequency.setTargetAtTime(mode === "boss" ? 2400 : 1400, c.currentTime, 0.4);
      look = c.currentTime + 0.28;
      if (nextNote < c.currentTime) nextNote = c.currentTime + 0.05;
      bpm = mode === "boss" ? 108 : 74;
      spb = 60 / bpm;
      while (nextNote < look) {
        scheduleBeat(nextNote, beat, mode);
        nextNote += spb;
        beat = (beat + 1) % 16;
      }
      if (!heard["music " + mode]) note("music " + mode);
    }
    timer = root.setTimeout(scheduler, 90);
  }

  function ensureClock() {
    if (!timer) {
      if (ctx && nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.06;
      scheduler();
    }
  }

  function sting(freqs, peak) {
    var i, t0;
    if (!ctx) return;
    t0 = ctx.currentTime + 0.02;
    for (i = 0; i < freqs.length; i++) tone("triangle", freqs[i], t0 + i * 0.13, 0.28, peak, sfxGain);
  }

  function setMode(next) {
    if (next === mode) return;
    mode = next;
    note("mode " + next);
    if (!ctx) return;
    if (next === "win") sting([523.25, 659.25, 783.99, 1046.5], 0.16);
    else if (next === "lose") sting([392, 349.23, 293.66, 220], 0.14);
    else if (next === "boss") tone("sawtooth", 55, ctx.currentTime, 0.7, 0.08, sfxGain);
    if (next === "chill" || next === "boss") ensureClock();
  }

  function unlock() {
    var c = context();
    if (!c) {
      note("no-audio");
      return false;
    }
    unlocked = true;
    if (c.resume) {
      try { c.resume(); } catch (e) {}
    }
    note("unlock " + c.state);
    if (mode === "off") setMode("chill");
    else ensureClock();
    return true;
  }

  function applyMute() {
    if (master && ctx) master.gain.setValueAtTime(muted ? 0 : 0.9, ctx.currentTime);
    paint();
  }

  function toggle() {
    muted = !muted;
    try { root.localStorage.setItem(KEY, muted ? "1" : "0"); } catch (e) {}
    note(muted ? "mute" : "unmute");
    applyMute();
  }

  function paint() {
    var btn = root.document && root.document.getElementById("tv-mute");
    if (!btn) return;
    var word = root.document.getElementById("tv-mute-word");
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
    note("sfx " + name);
    if (name === "swing" || name === "axe") noiseBurst(t, name === "axe" ? 0.14 : 0.09, 0.18, name === "axe" ? 420 : 900, "bandpass", sfxGain);
    else if (name === "dagger") {
      noiseBurst(t, 0.05, 0.14, 1800, "highpass", sfxGain);
      noiseBurst(t + 0.05, 0.05, 0.1, 2200, "highpass", sfxGain);
    } else if (name === "mace") {
      tone("sine", 90, t, 0.12, 0.2, sfxGain);
      noiseBurst(t, 0.1, 0.16, 240, "lowpass", sfxGain);
    } else if (name === "bolt") tone("square", 880, t, 0.08, 0.08, sfxGain);
    else if (name === "arrow") {
      noiseBurst(t, 0.06, 0.12, 1600, "highpass", sfxGain);
      tone("triangle", 740, t, 0.07, 0.07, sfxGain);
    } else if (name === "volley") {
      tone("triangle", 660, t, 0.06, 0.07, sfxGain);
      tone("triangle", 880, t + 0.05, 0.06, 0.07, sfxGain);
      tone("triangle", 990, t + 0.1, 0.08, 0.07, sfxGain);
    } else if (name === "whirl") {
      noiseBurst(t, 0.18, 0.18, 500, "bandpass", sfxGain);
      tone("sawtooth", 140, t, 0.16, 0.08, sfxGain);
    } else if (name === "chain") {
      tone("square", 980, t, 0.05, 0.07, sfxGain);
      tone("square", 1240, t + 0.05, 0.07, 0.07, sfxGain);
    } else if (name === "frost") tone("sine", 1180, t, 0.12, 0.07, sfxGain);
    else if (name === "fire") noiseBurst(t, 0.12, 0.12, 700, "bandpass", sfxGain);
    else if (name === "spike" || name === "vent" || name === "poison") {
      noiseBurst(t, 0.1, 0.14, name === "poison" ? 400 : 260, "lowpass", sfxGain);
    } else if (name === "vault" || name === "switch" || name === "shrine") {
      tone("triangle", 520, t, 0.08, 0.08, sfxGain);
      tone("triangle", 780, t + 0.07, 0.1, 0.08, sfxGain);
    } else if (name === "mini") {
      tone("sawtooth", 80, t, 0.35, 0.08, sfxGain);
    } else if (name === "dash") noiseBurst(t, 0.12, 0.16, 500, "bandpass", sfxGain);
    else if (name === "nova") {
      tone("sine", 990, t, 0.12, 0.08, sfxGain);
      tone("triangle", 660, t + 0.06, 0.16, 0.07, sfxGain);
    } else if (name === "blink") noiseBurst(t, 0.14, 0.18, 700, "bandpass", sfxGain);
    else if (name === "heal") {
      tone("sine", 523, t, 0.1, 0.08, sfxGain);
      tone("sine", 784, t + 0.08, 0.14, 0.08, sfxGain);
    } else if (name === "chest" || name === "crate") {
      noiseBurst(t, 0.12, 0.18, 280, "lowpass", sfxGain);
      tone("square", 520, t + 0.04, 0.06, 0.06, sfxGain);
    } else if (name === "pickup") tone("triangle", 1046, t, 0.1, 0.1, sfxGain);
    else if (name === "boon") {
      tone("sine", 784, t, 0.08, 0.1, sfxGain);
      tone("sine", 1046, t + 0.07, 0.12, 0.1, sfxGain);
    }
    else if (name === "combo") {
      tone("square", 880, t, 0.06, 0.07, sfxGain);
      tone("square", 1174, t + 0.06, 0.08, 0.07, sfxGain);
    } else if (name === "slam") {
      tone("sine", 70, t, 0.2, 0.18, sfxGain);
      noiseBurst(t, 0.18, 0.2, 200, "lowpass", sfxGain);
    } else if (name === "phase") {
      tone("sawtooth", 90, t, 0.28, 0.08, sfxGain);
      tone("triangle", 440, t + 0.12, 0.16, 0.07, sfxGain);
    } else if (name === "hit") tone("square", 640, t, 0.07, 0.12, sfxGain);
    else if (name === "poof") noiseBurst(t, 0.28, 0.2, 500, "lowpass", sfxGain);
    else if (name === "hurt") tone("sine", 140, t, 0.16, 0.2, sfxGain);
    else if (name === "ability") {
      tone("sine", 660, t, 0.1, 0.1, sfxGain);
      tone("sine", 880, t + 0.07, 0.12, 0.1, sfxGain);
      tone("sine", 1320, t + 0.14, 0.16, 0.08, sfxGain);
    } else if (name === "down") {
      tone("triangle", 440, t, 0.12, 0.12, sfxGain);
      tone("triangle", 220, t + 0.1, 0.22, 0.12, sfxGain);
    } else if (name === "revive") {
      tone("sine", 523, t, 0.1, 0.1, sfxGain);
      tone("sine", 784, t + 0.09, 0.16, 0.1, sfxGain);
    } else if (name === "clear") sting([392, 523.25, 659.25], 0.12);
    else if (name === "boss") {
      tone("sawtooth", 70, t, 0.4, 0.08, sfxGain);
      tone("triangle", 392, t + 0.16, 0.09, 0.07, sfxGain);
      tone("triangle", 311, t + 0.26, 0.09, 0.07, sfxGain);
      tone("triangle", 523, t + 0.38, 0.16, 0.08, sfxGain);
    } else if (name === "cackle") {
      tone("triangle", 494, t, 0.08, 0.07, sfxGain);
      tone("triangle", 370, t + 0.09, 0.08, 0.07, sfxGain);
      tone("triangle", 587, t + 0.18, 0.12, 0.08, sfxGain);
    } else if (name === "go") tone("sine", 520, t, 0.08, 0.06, sfxGain);
    else if (name === "win") setMode("win");
    else if (name === "lose") setMode("lose");
  }

  function sync(phase, level, sim) {
    var want = "chill";
    var mini = 0;
    var i;
    if (!unlocked) return;
    if (sim && sim.foes) {
      for (i = 0; i < sim.foes.length; i++) if (sim.foes[i].mini && sim.foes[i].hp > 0) mini = 1;
    }
    if (phase === "bossintro" || (phase === "fight" && (level % 4) === 3) || mini) want = "boss";
    else if (phase === "victory") want = "win";
    else if (phase === "defeat") want = "lose";
    setMode(want);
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

  root.DungeonSound = {
    unlock: unlock,
    toggle: toggle,
    paint: paint,
    effect: effect,
    sync: sync,
    snapshot: function () {
      return {
        state: ctx ? ctx.state : "none",
        unlocked: unlocked,
        muted: muted,
        mode: mode,
        log: log.slice(),
        heard: heard
      };
    }
  };
  root.__DUNGEON_AUDIO = root.DungeonSound.snapshot;
})(window);
