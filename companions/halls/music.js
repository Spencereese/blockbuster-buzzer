/* Wild Halls original music and SFX. Procedural Web Audio only, ES5,
   no external files and no copyrighted tunes. TV starts this on the
   first tap or keypress. Volume is Off / Low / On / High. */
(function (root) {
  var audio = null, master = null, musicGain = null, sfxGain = null, comp = null;
  var src = null, bufs = {}, track = "", pending = "", fading = 0;
  var level = 2, started = false, wiring = false;
  var LEVELS = [0, 0.16, 0.38, 0.62];
  var LABELS = ["Sound off", "Sound low", "Sound on", "Sound high"];
  var KEY = "gn-halls-tv-vol";
  var lastSfx = {};

  function now() { return audio ? audio.currentTime : 0; }

  function readLevel() {
    try {
      var v = localStorage.getItem(KEY);
      if (v === "0" || v === "1" || v === "2" || v === "3") return +v;
      var old = localStorage.getItem("gn-halls-tv-sound");
      if (old === "off") return 0;
    } catch (e) {}
    return 2;
  }

  function saveLevel() {
    try {
      localStorage.setItem(KEY, String(level));
      localStorage.setItem("gn-halls-tv-sound", level === 0 ? "off" : "on");
    } catch (e) {}
  }

  function applyVol() {
    if (!master) return;
    var v = LEVELS[level] || 0;
    try { master.gain.setTargetAtTime(v, now(), 0.04); } catch (e) { master.gain.value = v; }
  }

  function ensure() {
    if (audio) {
      if (audio.state === "suspended" && audio.resume) audio.resume();
      return audio;
    }
    var Ctx = root.AudioContext || root.webkitAudioContext;
    if (!Ctx) return null;
    try { audio = new Ctx(); } catch (e) { return null; }
    if (audio.state === "suspended" && audio.resume) audio.resume();
    try {
      comp = audio.createDynamicsCompressor();
      if (comp.threshold) comp.threshold.value = -16;
      if (comp.knee) comp.knee.value = 12;
      if (comp.ratio) comp.ratio.value = 3;
      comp.connect(audio.destination);
    } catch (e) { comp = audio.destination; }
    master = audio.createGain();
    master.gain.value = LEVELS[level] || 0;
    master.connect(comp);
    musicGain = audio.createGain();
    musicGain.gain.value = 0.0001;
    musicGain.connect(master);
    sfxGain = audio.createGain();
    sfxGain.gain.value = 1;
    sfxGain.connect(master);
    return audio;
  }

  function addNote(d, sr, start, dur, freq, amp, typ, decay) {
    var i0 = Math.floor(start * sr);
    var n = Math.floor(dur * sr);
    var i, t, env, ph, s, k;
    decay = decay || 3.2;
    for (i = 0; i < n; i++) {
      k = i0 + i;
      if (k < 0 || k >= d.length) continue;
      t = i / sr;
      env = (t < 0.012 ? t / 0.012 : 1) * Math.exp(-t * decay);
      ph = 6.283185307179586 * freq * t;
      if (typ === "square") s = Math.sin(ph) > 0 ? 0.7 : -0.7;
      else if (typ === "saw") s = ((freq * t) % 1) * 2 - 1;
      else if (typ === "tri") {
        s = 2 * Math.abs(2 * ((freq * t) % 1) - 1) - 1;
      } else s = Math.sin(ph);
      d[k] += s * env * amp;
    }
  }

  function addNoise(d, sr, start, dur, amp, decay) {
    var i0 = Math.floor(start * sr);
    var n = Math.floor(dur * sr);
    var i, t, last = 0;
    for (i = 0; i < n; i++) {
      if (i0 + i >= d.length) break;
      t = i / sr;
      last = last * 0.7 + (Math.random() * 2 - 1) * 0.3;
      d[i0 + i] += last * amp * Math.exp(-t * (decay || 8));
    }
  }

  function clip(d) {
    var i, x;
    for (i = 0; i < d.length; i++) {
      x = d[i];
      d[i] = x > 1 ? 1 : x < -1 ? -1 : x;
    }
  }

  function beat(bpm, bars, sr) {
    return { beat: 60 / bpm, len: bars * 4 * (60 / bpm), sr: sr };
  }

  function build(kind) {
    if (!audio) return null;
    if (bufs[kind]) return bufs[kind];
    var sr = audio.sampleRate || 44100;
    var t, buf, d, i, b, len;
    if (kind === "lobby") {
      b = beat(88, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var lobby = [196, 246.9, 261.6, 329.6, 392, 329.6, 261.6, 246.9];
      for (i = 0; i < 16; i++) addNote(d, sr, i * b.beat * 0.5, b.beat * 0.55, lobby[i % lobby.length], 0.22, "tri", 2.4);
      for (i = 0; i < 4; i++) addNote(d, sr, i * b.beat * 2, b.beat * 1.8, 98, 0.12, "sine", 1.4);
    } else if (kind === "catch") {
      b = beat(112, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var catchN = [392, 440, 523.3, 587.3, 523.3, 440, 392, 349.2];
      for (i = 0; i < 16; i++) addNote(d, sr, i * b.beat * 0.5, b.beat * 0.32, catchN[i % catchN.length], 0.22, "tri", 6);
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 0.2, 196, 0.1, "square", 8);
    } else if (kind === "battle" || kind === "early") {
      b = beat(118, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var bass = [130.8, 146.8, 164.8, 146.8, 130.8, 123.5, 130.8, 164.8];
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 0.7, bass[i], 0.26, "tri", 3.2);
      for (i = 0; i < 16; i++) if (i % 2) addNote(d, sr, i * b.beat * 0.5, b.beat * 0.18, 261.6, 0.08, "square", 10);
      for (i = 0; i < 8; i++) addNoise(d, sr, i * b.beat, 0.04, 0.06, 18);
    } else if (kind === "mid") {
      b = beat(128, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var midB = [146.8, 146.8, 220, 146.8, 130.8, 130.8, 196, 146.8];
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 0.68, midB[i], 0.28, "saw", 3.4);
      for (i = 0; i < 16; i++) addNote(d, sr, i * b.beat * 0.5, b.beat * 0.16, i % 2 ? 329.6 : 261.6, 0.09, "square", 11);
      for (i = 0; i < 8; i++) addNoise(d, sr, i * b.beat, 0.05, 0.09, 16);
    } else if (kind === "crown") {
      b = beat(136, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var crB = [98, 98, 116.5, 87.3, 98, 130.8, 116.5, 87.3];
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 0.85, crB[i], 0.32, "saw", 2.2);
      for (i = 0; i < 16; i++) addNote(d, sr, i * b.beat * 0.5, b.beat * 0.2, 196 + (i % 4) * 32, 0.1, "square", 9);
      for (i = 0; i < 8; i++) addNoise(d, sr, i * b.beat, 0.07, 0.12, 12);
    } else if (kind === "boss") {
      b = beat(108, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var low = [87.3, 87.3, 82.4, 73.4, 87.3, 98, 82.4, 73.4];
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 0.95, low[i], 0.3, "saw", 1.8);
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat + b.beat * 0.5, b.beat * 0.4, low[i] * 1.5, 0.12, "tri", 4);
      for (i = 0; i < 8; i++) addNoise(d, sr, i * b.beat, 0.08, 0.12, 12);
    } else if (kind === "victory") {
      b = beat(120, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var win = [261.6, 329.6, 392, 523.3, 392, 329.6, 392, 523.3];
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 0.7, win[i], 0.26, "tri", 2.2);
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 0.7, win[i] * 1.5, 0.1, "sine", 2.2);
    } else if (kind === "defeat") {
      b = beat(72, 2, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var lose = [196, 185, 174.6, 164.8, 155.6, 146.8, 130.8, 110];
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat, b.beat * 1.1, lose[i], 0.24, "sine", 1.2);
    } else if (kind === "title") {
      /* Slow hall theme for the title screen: low pads and a rising hook. */
      b = beat(76, 4, sr); len = b.len;
      buf = audio.createBuffer(1, Math.floor(sr * len), sr); d = buf.getChannelData(0);
      var pad = [98, 123.5, 146.8, 196, 146.8, 123.5, 110, 98];
      var hook = [196, 246.9, 293.7, 392, 329.6, 293.7, 246.9, 220];
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat * 2, b.beat * 2.4, pad[i], 0.18, "sine", 1.1);
      for (i = 0; i < 8; i++) addNote(d, sr, i * b.beat * 2, b.beat * 2.2, pad[i] * 2, 0.08, "tri", 1.3);
      for (i = 0; i < 16; i++) addNote(d, sr, 4 * b.beat + i * b.beat * 0.5, b.beat * 0.7, hook[i % hook.length], 0.16, "tri", 2.0);
    } else {
      return null;
    }
    clip(d);
    bufs[kind] = buf;
    return buf;
  }

  function fadeMusic(to, sec) {
    if (!musicGain) return;
    var t = now();
    try {
      musicGain.gain.cancelScheduledValues(t);
      musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), t);
      musicGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, to), t + (sec || 0.18));
    } catch (e) { musicGain.gain.value = to; }
  }

  function startSrc(kind) {
    var buf = build(kind);
    if (!buf || !musicGain) return;
    try { if (src) { src.stop(); src.disconnect(); } } catch (e) {}
    src = audio.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(musicGain);
    try { src.start(0); } catch (e) {}
    fadeMusic(1, 0.22);
    track = kind;
  }

  function setTrack(kind) {
    if (!kind) return;
    pending = kind;
    if (!ensure()) return;
    if (level === 0) return;
    if (kind === track && src) return;
    fadeMusic(0.0001, 0.12);
    clearTimeout(fading);
    fading = setTimeout(function () { startSrc(kind); }, 130);
  }

  function blip(freqs, ms, typ, amp) {
    if (!ensure() || level === 0 || !sfxGain) return;
    var t = now(), i, o, g, at;
    amp = amp || 0.22;
    for (i = 0; i < freqs.length; i++) {
      try {
        o = audio.createOscillator();
        g = audio.createGain();
        o.type = typ || "triangle";
        o.frequency.value = freqs[i];
        at = t + i * (ms / 1000);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.setValueAtTime(amp, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000 + 0.06);
        o.connect(g); g.connect(sfxGain);
        o.start(at); o.stop(at + ms / 1000 + 0.1);
      } catch (e) {}
    }
  }

  function noiseBurst(ms, amp, freq) {
    if (!ensure() || level === 0 || !sfxGain) return;
    try {
      var n = Math.floor(audio.sampleRate * (ms / 1000 + 0.05));
      var buf = audio.createBuffer(1, n, audio.sampleRate);
      var d = buf.getChannelData(0), i, last = 0;
      for (i = 0; i < n; i++) { last = last * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = last; }
      var srcN = audio.createBufferSource();
      srcN.buffer = buf;
      var f = audio.createBiquadFilter();
      f.type = "bandpass"; f.frequency.value = freq || 800; f.Q.value = 0.8;
      var g = audio.createGain();
      var t = now();
      g.gain.setValueAtTime(amp || 0.2, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      srcN.connect(f); f.connect(g); g.connect(sfxGain);
      srcN.start(t); srcN.stop(t + ms / 1000 + 0.05);
    } catch (e) {}
  }

  var SFX = {
    hit: function () { blip([220, 180], 70, "square", 0.2); noiseBurst(60, 0.12, 400); },
    crit: function () { blip([523, 784, 1047], 90, "triangle", 0.28); },
    resist: function () { blip([196, 147], 140, "sawtooth", 0.18); noiseBurst(120, 0.1, 250); },
    catch: function () { blip([660, 830, 990, 1320], 85, "triangle", 0.24); },
    rare: function () { blip([784, 988, 1175, 1568], 100, "sine", 0.26); },
    levelup: function () { blip([523, 659, 784, 1047], 110, "triangle", 0.26); },
    evolve: function () { blip([392, 523, 659, 784, 1047], 120, "triangle", 0.28); },
    status: function () { blip([349, 277, 233], 130, "sine", 0.2); },
    swap: function () { blip([440, 554, 440], 80, "triangle", 0.2); },
    ko: function () { blip([196, 147, 98], 180, "sawtooth", 0.24); noiseBurst(200, 0.16, 180); },
    menu: function () { blip([392, 523], 50, "triangle", 0.16); },
    ok: function () { blip([523, 784, 1047], 70, "triangle", 0.22); },
    combo: function () { blip([659, 880, 1175, 1568], 70, "triangle", 0.26); blip([1319], 160, "sine", 0.12); },
    burstready: function () { blip([523, 659, 784, 1047, 1319], 60, "square", 0.14); },
    burst: function () { noiseBurst(260, 0.2, 300); blip([262, 330, 392, 523, 659, 784, 1047], 90, "sawtooth", 0.2); },
    stagger: function () { noiseBurst(180, 0.22, 2400); blip([988, 740, 523], 90, "square", 0.18); },
    phase: function () { blip([147, 139, 131, 98], 200, "sawtooth", 0.24); noiseBurst(300, 0.14, 160); },
    fanfare: function () { blip([392, 494, 587, 784, 988, 1175, 1568], 110, "triangle", 0.26); },
    ember: function () { noiseBurst(90, 0.16, 700); blip([220, 330, 440], 50, "sawtooth", 0.18); },
    brine: function () { noiseBurst(140, 0.14, 400); blip([196, 247, 294], 70, "sine", 0.18); },
    bramble: function () { noiseBurst(80, 0.12, 1200); blip([174, 220, 262], 55, "triangle", 0.16); },
    glimmer: function () { blip([523, 784, 1046, 1318], 55, "sine", 0.2); },
    gloam: function () { blip([147, 185, 220, 165], 80, "sawtooth", 0.18); noiseBurst(100, 0.1, 220); }
  };

  function sfx(name, key) {
    if (!SFX[name]) return;
    if (key && lastSfx[name] === key) return;
    if (key) lastSfx[name] = key;
    SFX[name]();
  }

  function start() {
    started = true;
    level = readLevel();
    if (!ensure()) return false;
    applyVol();
    if (pending && level > 0) setTrack(pending);
    return true;
  }

  function wire() {
    if (wiring) return;
    wiring = true;
    level = readLevel();
    function kick() { start(); }
    document.addEventListener("pointerdown", kick, true);
    document.addEventListener("mousedown", kick, true);
    document.addEventListener("click", kick, true);
    document.addEventListener("touchstart", kick, true);
    document.addEventListener("touchend", kick, true);
    document.addEventListener("keydown", kick, true);
    document.addEventListener("keyup", kick, true);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") start();
    });
  }

  function cycle() {
    start();
    level = (level + 1) % 4;
    saveLevel();
    applyVol();
    if (level === 0) {
      fadeMusic(0.0001, 0.1);
    } else {
      if (pending) setTrack(pending);
      else setTrack(track || "lobby");
      blip([660, 990], 70, "triangle", 0.2);
    }
    return level;
  }

  function setLevel(n) {
    level = Math.max(0, Math.min(3, n | 0));
    saveLevel();
    if (audio) applyVol();
    return level;
  }

  level = readLevel();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();

  root.HallsAudio = {
    start: start,
    setTrack: setTrack,
    sfx: sfx,
    cycle: cycle,
    setLevel: setLevel,
    level: function () { return level; },
    label: function () { return LABELS[level] || "Sound on"; },
    track: function () { return track || pending; },
    ready: function () { return !!(audio && audio.state !== "closed"); },
    ctx: function () { return audio; },
    dest: function () { return master || (audio && audio.destination); },
    on: function () { return level > 0; }
  };
})(this);
