/* Priorities Web Audio SFX. ES5. */
(function (root) {
  "use strict";
  var ctx = null;
  var muted = false;
  function ac() {
    var C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    if (!ctx) { try { ctx = new C(); } catch (e) { return null; } }
    if (ctx.state === "suspended" && ctx.resume) { try { ctx.resume(); } catch (e2) {} }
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
  function chord(freqs, dur, peak) {
    var i;
    for (i = 0; i < freqs.length; i++) tone(freqs[i], dur, "triangle", peak || 0.07);
  }
  root.PrioritiesSound = {
    mute: function (on) { muted = !!on; },
    unlock: function () { ac(); },
    lock: function () { tone(520, 0.12, "triangle", 0.1, 780); },
    tap: function () { tone(640, 0.07, "square", 0.05); },
    reveal: function () { chord([392, 494, 587], 0.28, 0.08); },
    perfect: function () { chord([523, 659, 784, 1046], 0.55, 0.09); },
    win: function () { chord([392, 523, 659, 784], 0.7, 0.09); }
  };
})(typeof window !== "undefined" ? window : this);
