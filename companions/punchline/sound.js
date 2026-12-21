/* Punchline Web Audio SFX. ES5. No samples: curtain, drumroll, lock-in,
   vote tick, reveal sting, Clean Sweep fanfare, countdown ticks. */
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
    curtain: function () { noise(0.55, 0.1, 400); tone(180, 0.4, "sine", 0.05, 90); },
    drum: function () {
      var i;
      for (i = 0; i < 8; i++) {
        (function (n) {
          setTimeout(function () { tone(90 + n * 4, 0.08, "square", 0.05); noise(0.06, 0.04, 200); }, n * 70);
        })(i);
      }
    },
    lock: function () { tone(520, 0.12, "triangle", 0.1, 780); tone(780, 0.1, "sine", 0.05); },
    vote: function () { tone(640, 0.08, "square", 0.06); },
    reveal: function () { chord([392, 494, 587], 0.28, 0.08); noise(0.18, 0.05, 1200); },
    sweep: function () {
      chord([523, 659, 784, 1046], 0.55, 0.09);
      setTimeout(function () { chord([587, 740, 880], 0.4, 0.08); }, 180);
      setTimeout(function () { chord([659, 831, 988, 1318], 0.6, 0.1); }, 360);
    },
    tick: function () { tone(880, 0.06, "square", 0.05); },
    win: function () { chord([392, 523, 659, 784], 0.7, 0.09); }
  };
  root.PunchlineSound = api;
})(typeof window !== "undefined" ? window : this);
