/* The Mole Web Audio SFX. ES5. Tension, lock-in, vote, reveal, steal. */
(function (root) {
  "use strict";
  var ctx = null;
  var muted = false;

  function ac() {
    var C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    if (!ctx) {
      try { ctx = new C(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended" && ctx.resume) {
      try { ctx.resume(); } catch (e2) {}
    }
    return ctx;
  }
  function env(g, now, a, h, r, peak) {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + a);
    g.gain.setValueAtTime(peak, now + a + h);
    g.gain.exponentialRampToValueAtTime(0.0001, now + a + h + r);
  }
  function tone(freq, dur, type, peak, slide) {
    var c = ac(), o, g, now;
    if (!c || muted) return;
    now = c.currentTime;
    o = c.createOscillator();
    g = c.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, now);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, now + dur);
    env(g, now, 0.01, Math.max(0.02, dur * 0.35), Math.max(0.04, dur * 0.6), peak || 0.12);
    o.connect(g);
    g.connect(c.destination);
    o.start(now);
    o.stop(now + dur + 0.05);
  }
  function noise(dur, peak, hp) {
    var c = ac(), buf, src, g, f, now, i, data;
    if (!c || muted) return;
    now = c.currentTime;
    buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    data = buf.getChannelData(0);
    for (i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    src = c.createBufferSource();
    src.buffer = buf;
    f = c.createBiquadFilter();
    f.type = hp ? "highpass" : "lowpass";
    f.frequency.value = hp || 900;
    g = c.createGain();
    env(g, now, 0.02, dur * 0.4, dur * 0.5, peak || 0.08);
    src.connect(f);
    f.connect(g);
    g.connect(c.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }
  function chord(freqs, dur, peak) {
    var i;
    for (i = 0; i < freqs.length; i++) tone(freqs[i], dur, "triangle", peak || 0.07);
  }

  var api = {
    mute: function (on) { muted = !!on; },
    unlock: function () { ac(); },
    brief: function () { tone(196, 0.35, "sine", 0.07, 140); noise(0.2, 0.04, 500); },
    lock: function () { tone(520, 0.12, "triangle", 0.1, 780); },
    vote: function () { tone(640, 0.08, "square", 0.06); },
    tension: function () {
      tone(110, 0.5, "sawtooth", 0.05, 90);
      setTimeout(function () { tone(116, 0.45, "sawtooth", 0.05, 98); }, 220);
    },
    reveal: function () { chord([220, 277, 330], 0.32, 0.08); noise(0.16, 0.05, 1400); },
    stamp: function () {
      noise(0.08, 0.12, 280);
      tone(90, 0.16, "square", 0.1, 60);
      tone(180, 0.12, "triangle", 0.07);
    },
    steal: function () { tone(180, 0.2, "square", 0.07, 420); tone(420, 0.18, "triangle", 0.06); },
    tick: function () { tone(880, 0.06, "square", 0.05); },
    win: function () { chord([392, 523, 659, 784], 0.7, 0.09); },
    escape: function () { chord([196, 247, 294], 0.45, 0.08); noise(0.2, 0.05, 300); }
  };
  root.MoleSound = api;
})(typeof window !== "undefined" ? window : this);
