/* Monty, the Game Night voice host. window.GNHost.
   A skippable intro: sprite, timed captions, and a real voice clip.

   Room-host handoff (who holds the lobby) stays in gn-host.js as
   window.GnHost. This file is separate so a voice prototype never
   collides with that seat.

   ES5 on purpose: TV pages run on older Chromium. Drop-in:
     <script src="gn-voice.js"></script>
     GNHost.intro("trivia", { onDone: startRound });
   The stylesheet injects itself. Clips live in assets/host/<voiceId>/,
   and fall back to assets/host/ if that file is missing.
   Voice on/off is localStorage gn_host_voice ("1" / "0", default off).
   Which voice is localStorage gn_host_voice_id (default monty-radio).
   A saved goofy-barker is the old default and moves to monty-radio once.
   Picking Game-Show Ham after that still sticks.
   Quiet mode in bb-hub-settings mutes the clip and keeps the captions.
   If the browser blocks autoplay, captions and the sprite still run,
   and one tap on "Unmute host" starts the audio. Nothing waits forever. */
(function (root) {
  var KEY = "gn_host_voice";
  var VOICE_KEY = "gn_host_voice_id";
  var MIGRATED_KEY = "gn_host_voice_migrated";
  var DEFAULT_VOICE = "monty-radio";
  var LEGACY_VOICE = "goofy-barker";
  var VOICES = [
    { id: "monty-radio", label: "Monty — Radio Showman" },
    { id: "goofy-barker", label: "Game-Show Ham" },
    { id: "radio-demon", label: "Radio Demon" },
    { id: "squeaky-gremlin", label: "Squeaky Sidekick" },
    { id: "posh-ham", label: "Theatrical Ham" }
  ];
  var POSE_LINES = {
    idle: "This is my resting face. You're welcome.",
    smirk: "I already know how this round ends.",
    explain: "Rules. Then regret. In that order.",
    hype: "Phones up. I want a show.",
    roast: "Bold strategy. Let's see it miss."
  };

  var SHOWS = {
    trivia: {
      kind: "intro",
      file: "trivia-intro.mp3",
      kicker: "Trivia Night",
      dur: 11.18,
      cues: [
        { t: 0.05, pose: "smirk", text: "Trivia Night." },
        { t: 1.14, pose: "explain", text: "A question, a clock, and a room full of people who will remember this." },
        { t: 4.91, pose: "hype", text: "Buzz in when you know it." },
        { t: 6.15, pose: "explain", text: "Take a wild swing when you don't." },
        { t: 8.29, pose: "roast", text: "Freeze, and I am telling everyone you peaked in seventh grade." }
      ]
    },
    wheel: {
      kind: "intro",
      file: "wheel-intro.mp3",
      kicker: "Wheel of Misfortune",
      dur: 10.63,
      cues: [
        { t: 0.05, pose: "hype", text: "Wheel of Misfortune." },
        { t: 1.31, pose: "explain", text: "Spin the wheel, call a letter, solve the puzzle." },
        { t: 4.04, pose: "roast", text: "Land on Misfortune and I get to mess up your money with a smile." },
        { t: 7.16, pose: "explain", text: "Vowels cost cash." },
        { t: 8.50, pose: "smirk", text: "Regret is complimentary." }
      ]
    },
    close: {
      kind: "intro",
      file: "close-intro.mp3",
      kicker: "Close Enough",
      dur: 11.26,
      cues: [
        { t: 0.05, pose: "smirk", text: "Close Enough." },
        { t: 0.95, pose: "explain", text: "I ask for a ridiculous number." },
        { t: 2.98, pose: "explain", text: "You guess." },
        { t: 3.88, pose: "explain", text: "Closest without going over wins the round." },
        { t: 6.35, pose: "roast", text: "Go over, and you are wrong, even if your heart was in the right place." },
        { t: 9.78, pose: "hype", text: "Lock it in before I yawn." }
      ]
    },
    "times-up": {
      kind: "sting",
      file: "times-up.mp3",
      kicker: "Time's up",
      dur: 2.06,
      cues: [
        { t: 0.05, pose: "roast", text: "That's time, superstar." }
      ]
    },
    "final-round": {
      kind: "sting",
      file: "final-round.mp3",
      kicker: "Final round",
      dur: 2.06,
      cues: [
        { t: 0.05, pose: "hype", text: "Final round." },
        { t: 0.90, pose: "smirk", text: "No pressure." }
      ]
    }
  };

  /* Per-voice caption clocks, measured from each performance.
     A faster or slower file scales these in fitToAudio. */
  var VOICE_CLOCK = {
    "monty-radio": {
      trivia: { dur: 14.03, t: [0.06, 1.43, 6.16, 7.72, 10.40] },
      wheel: { dur: 13.40, t: [0.06, 1.65, 5.09, 9.03, 10.71] },
      close: { dur: 12.75, t: [0.06, 1.08, 3.37, 4.39, 7.19, 11.07] },
      "times-up": { dur: 1.96, t: [0.05] },
      "final-round": { dur: 2.04, t: [0.05, 0.89] }
    },
    "goofy-barker": {
      trivia: { dur: 11.18, t: [0.05, 1.14, 4.91, 6.15, 8.29] },
      wheel: { dur: 10.63, t: [0.05, 1.31, 4.04, 7.16, 8.50] },
      close: { dur: 11.26, t: [0.05, 0.95, 2.98, 3.88, 6.35, 9.78] },
      "times-up": { dur: 2.06, t: [0.05] },
      "final-round": { dur: 2.06, t: [0.05, 0.90] }
    },
    "squeaky-gremlin": {
      trivia: { dur: 12.14, t: [0.05, 1.00, 5.46, 6.50, 8.61] },
      wheel: { dur: 11.02, t: [0.05, 1.16, 4.30, 7.74, 8.97] },
      close: { dur: 11.74, t: [0.05, 0.82, 2.85, 3.51, 6.05, 10.12] },
      "times-up": { dur: 2.06, t: [0.05] },
      "final-round": { dur: 2.06, t: [0.05, 0.85] }
    },
    "posh-ham": {
      trivia: { dur: 11.16, t: [0.05, 0.97, 4.96, 5.93, 8.12] },
      wheel: { dur: 10.37, t: [0.05, 1.16, 3.97, 7.19, 8.41] },
      close: { dur: 10.75, t: [0.05, 0.81, 2.66, 3.35, 5.79, 9.25] },
      "times-up": { dur: 1.94, t: [0.05] },
      "final-round": { dur: 2.06, t: [0.05, 1.02] }
    },
    "radio-demon": {
      trivia: { dur: 10.37, t: [0.05, 0.92, 4.52, 5.49, 7.37] },
      wheel: { dur: 9.22, t: [0.05, 1.01, 3.61, 6.38, 7.58] },
      close: { dur: 10.06, t: [0.05, 0.79, 2.48, 3.21, 5.36, 8.66] },
      "times-up": { dur: 1.94, t: [0.05] },
      "final-round": { dur: 1.90, t: [0.05, 0.88] }
    }
  };

  var ALIAS = {
    "trivia-intro": "trivia",
    "wheel-intro": "wheel",
    "close-intro": "close"
  };

  var session = null;
  var hideTimer = 0;
  var loopOn = false;
  var playToken = 0;
  var mouth = 0.06;
  var built = false;
  var wired = false;
  var ctx = null;
  var analyser = null;
  var bins = null;
  var gainNode = null;
  var rootEl, lineEl, kickerEl, skipBtn, unmuteBtn, audio, spot;

  function nowMs() {
    return (root.performance && root.performance.now) ? root.performance.now() : Date.now();
  }

  function raf(fn) {
    if (root.requestAnimationFrame) return root.requestAnimationFrame(fn);
    return setTimeout(function () { fn(nowMs()); }, 16);
  }

  function clamp(n, lo, hi) {
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  function isQuiet() {
    try {
      var saved = JSON.parse(root.localStorage.getItem("bb-hub-settings") || "null");
      return !!(saved && saved.quiet);
    } catch (e) {
      return false;
    }
  }

  function volume() {
    try {
      var saved = JSON.parse(root.localStorage.getItem("bb-hub-settings") || "null");
      if (saved && typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1) return saved.volume;
    } catch (e) {}
    return 1;
  }

  /* Host sits on top of the bed without covering it. User volume still scales this. */
  var HOST_MIX = 0.65;
  function applyVoiceLevel() {
    var v = volume();
    if (gainNode) {
      if (audio) audio.volume = v;
      gainNode.gain.value = v * HOST_MIX;
    } else if (audio) audio.volume = v * HOST_MIX;
  }
  function setHostDuck(on) {
    var snd = root.GnSound;
    if (!snd || typeof snd.hostDuck !== "function") return;
    try { snd.hostDuck(!!on); } catch (e) {}
  }

  /* TV Sound (gn-sound.js) is the room mute. Host on + Sound off keeps
     the sprite and captions and does not play the clip. */
  function tvMuted() {
    try {
      if (root.GnSound && typeof root.GnSound.muted === "function" && root.GnSound.muted()) return true;
    } catch (e) {}
    return false;
  }

  function shouldAudible() {
    return isEnabled() && !isQuiet() && !tvMuted() && volume() > 0;
  }

  function isEnabled() {
    try {
      if (!root.localStorage) return false;
      var v = root.localStorage.getItem(KEY);
      if (v === null || v === "") return false;
      return v === "1" || v === "true" || v === "on";
    } catch (e) {
      return false;
    }
  }

  function voiceById(id) {
    var i;
    for (i = 0; i < VOICES.length; i++) {
      if (VOICES[i].id === id) return VOICES[i];
    }
    return null;
  }

  function migrated() {
    try {
      return !!(root.localStorage && root.localStorage.getItem(MIGRATED_KEY) === "1");
    } catch (e) {
      return false;
    }
  }

  function markMigrated() {
    try {
      if (root.localStorage) root.localStorage.setItem(MIGRATED_KEY, "1");
    } catch (e) {}
  }

  function getVoice() {
    var id = "";
    try {
      if (root.localStorage) id = root.localStorage.getItem(VOICE_KEY) || "";
    } catch (e) {}
    if (!id) return DEFAULT_VOICE;
    /* goofy-barker was the unspoken default. Move that save to the
       ElevenLabs voice once. An explicit pick after that still sticks. */
    if (id === LEGACY_VOICE && !migrated()) {
      markMigrated();
      try {
        if (root.localStorage) root.localStorage.setItem(VOICE_KEY, DEFAULT_VOICE);
      } catch (e2) {}
      return DEFAULT_VOICE;
    }
    if (!voiceById(id)) return DEFAULT_VOICE;
    return id;
  }

  function setVoice(id) {
    if (!voiceById(id)) return getVoice();
    if (id === LEGACY_VOICE) markMigrated();
    try {
      if (root.localStorage) root.localStorage.setItem(VOICE_KEY, id);
    } catch (e) {}
    return id;
  }

  function canonId(id) {
    if (SHOWS[id]) return id;
    if (ALIAS[id] && SHOWS[ALIAS[id]]) return ALIAS[id];
    return "";
  }

  function timedShow(showId, show) {
    var voice = getVoice();
    var pack = VOICE_CLOCK[voice] && VOICE_CLOCK[voice][showId];
    var cues = [];
    var base = [];
    var i, t, dur;
    dur = show.dur;
    if (pack && typeof pack.dur === "number") dur = pack.dur;
    for (i = 0; i < show.cues.length; i++) {
      t = show.cues[i].t;
      if (pack && pack.t && typeof pack.t[i] === "number") t = pack.t[i];
      cues.push({ t: t, pose: show.cues[i].pose, text: show.cues[i].text });
      base.push(t);
    }
    return { dur: dur, cues: cues, base: base };
  }

  function applyClock(showId) {
    var pack, i;
    if (!session || !showId) return;
    pack = VOICE_CLOCK[DEFAULT_VOICE] && VOICE_CLOCK[DEFAULT_VOICE][showId];
    if (!pack) return;
    session.planDur = pack.dur;
    session.dur = pack.dur;
    session.cueBase = [];
    for (i = 0; i < session.cues.length; i++) {
      if (pack.t && typeof pack.t[i] === "number") {
        session.cues[i].t = pack.t[i];
        session.cueBase.push(pack.t[i]);
      } else {
        session.cueBase.push(session.cues[i].t);
      }
    }
    session.cueIndex = -1;
    session.fitDur = 0;
  }

  function setEnabled(on) {
    try {
      if (root.localStorage) root.localStorage.setItem(KEY, on ? "1" : "0");
    } catch (e) {}
    if (!session || session.kind === "pose") return;
    if (!on || !shouldAudible()) {
      stopAudio();
      session.synthetic = true;
      session.silentHold = true;
      if (unmuteBtn) unmuteBtn.hidden = true;
    } else {
      session.silentHold = false;
      session.synthetic = false;
      resumeAudio();
    }
  }

  function poseLine(name) {
    return POSE_LINES[name] || "";
  }

  function catalog() {
    var out = [];
    var id;
    for (id in SHOWS) {
      if (!Object.prototype.hasOwnProperty.call(SHOWS, id)) continue;
      out.push({
        id: id,
        kind: SHOWS[id].kind,
        file: SHOWS[id].file,
        kicker: SHOWS[id].kicker,
        dur: SHOWS[id].dur,
        cues: SHOWS[id].cues
      });
    }
    return out;
  }

  function resolve(id) {
    if (SHOWS[id]) return SHOWS[id];
    if (ALIAS[id] && SHOWS[ALIAS[id]]) return SHOWS[ALIAS[id]];
    return null;
  }

  function scriptBase() {
    var nodes, i, src, clean;
    if (!root.document || !document.getElementsByTagName) return "";
    nodes = document.getElementsByTagName("script");
    for (i = nodes.length - 1; i >= 0; i--) {
      src = nodes[i].src || "";
      clean = src.split("?")[0];
      if (/gn-voice\.js$/.test(clean)) return clean.replace(/gn-voice\.js$/, "");
    }
    return "";
  }

  function ensureCss() {
    var link;
    if (document.getElementById("gn-voice-css")) return;
    link = document.createElement("link");
    link.id = "gn-voice-css";
    link.rel = "stylesheet";
    link.href = scriptBase() + "gn-voice.css";
    (document.head || document.documentElement).appendChild(link);
  }

  function sprite() {
    return [
      '<svg class="gnv-svg" viewBox="0 0 400 520" aria-hidden="true" focusable="false">',
      "<defs>",
      '<linearGradient id="gnv-wood" x1="0" y1="0" x2="1" y2="1">',
      '<stop offset="0" stop-color="#4a2a18"/>',
      '<stop offset="0.42" stop-color="#a56a3c"/>',
      '<stop offset="0.55" stop-color="#e0a868"/>',
      '<stop offset="0.78" stop-color="#6d3e24"/>',
      '<stop offset="1" stop-color="#2c1810"/>',
      "</linearGradient>",
      '<linearGradient id="gnv-brass" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="#fff3c4"/>',
      '<stop offset="0.48" stop-color="#e2b34c"/>',
      '<stop offset="1" stop-color="#8d6818"/>',
      "</linearGradient>",
      '<radialGradient id="gnv-glass" cx="48%" cy="40%" r="68%">',
      '<stop offset="0" stop-color="#1f6474"/>',
      '<stop offset="0.55" stop-color="#0d3342"/>',
      '<stop offset="1" stop-color="#061018"/>',
      "</radialGradient>",
      '<linearGradient id="gnv-satin" x1="0" y1="0" x2="1" y2="1">',
      '<stop offset="0" stop-color="#4a4468"/>',
      '<stop offset="1" stop-color="#1c1830"/>',
      "</linearGradient>",
      '<pattern id="gnv-scan" width="3" height="3" patternUnits="userSpaceOnUse">',
      '<rect width="3" height="1.1" fill="#021018" opacity="0.55"/>',
      "</pattern>",
      '<clipPath id="gnv-screen-clip">',
      '<rect x="108" y="84" width="184" height="132" rx="16"/>',
      "</clipPath>",
      "</defs>",
      '<ellipse class="gnv-shadow" cx="200" cy="502" rx="112" ry="13" fill="#000" opacity="0.38"/>',
      '<g class="gnv-enter">',
      '<g class="gnv-bob">',
      '<path fill="#161222" d="M124 274 C104 312 112 400 134 462 L176 500 L200 472 L224 500 L266 462 C288 400 296 312 276 274 C244 252 156 252 124 274 Z"/>',
      '<path fill="url(#gnv-satin)" d="M158 286 L198 372 L186 348 C174 318 162 300 148 288 Z"/>',
      '<path fill="url(#gnv-satin)" d="M242 286 L202 372 L214 348 C226 318 238 300 252 288 Z"/>',
      '<path fill="#f7f2ea" d="M186 278 L200 356 L214 278 Z"/>',
      '<rect x="196" y="352" width="8" height="78" rx="3" fill="#f7f2ea"/>',
      '<path fill="#ff8a5b" d="M148 338 L170 338 L159 356 Z"/>',
      '<path fill="#fff8ef" d="M152 338 L166 338 L159 348 Z"/>',
      '<g class="gnv-bow" transform="translate(200 318) rotate(-4)">',
      '<path fill="#f5c518" d="M0 -1 C-8 -20 -40 -22 -44 -6 C-46 10 -16 18 -2 5 C16 18 46 10 44 -6 C40 -22 8 -20 0 -1 Z"/>',
      '<ellipse cx="0" cy="1" rx="7.5" ry="8.5" fill="#ff8a5b"/>',
      '<ellipse cx="0" cy="-0.5" rx="3" ry="3.2" fill="#ffd7c2"/>',
      "</g>",
      '<circle cx="200" cy="404" r="5" fill="#f5c518"/>',
      '<circle cx="200" cy="432" r="5" fill="#f5c518"/>',
      '<path d="M156 470 C176 456 190 468 200 458 C210 468 224 456 244 470" fill="none" stroke="#2a2440" stroke-width="3" stroke-linecap="round" opacity="0.7"/>',
      '<g class="gnv-arm gnv-arm-r">',
      '<circle cx="264" cy="314" r="18" fill="#161222"/>',
      '<path d="M262 322 C294 368 332 418 310 458" fill="none" stroke="#14101c" stroke-width="28" stroke-linecap="round"/>',
      '<path d="M262 322 C294 368 332 418 310 458" fill="none" stroke="#3a3458" stroke-width="10" stroke-linecap="round"/>',
      '<g transform="translate(310 470)">',
      '<ellipse cx="0" cy="0" rx="18" ry="16" fill="#f7f2ea"/>',
      '<ellipse cx="14" cy="-5" rx="8" ry="10" transform="rotate(36 14 -5)" fill="#f4efe6"/>',
      '<path d="M-8 1 Q0 8 9 0" fill="none" stroke="#e4d8c8" stroke-width="1.6" stroke-linecap="round"/>',
      "</g>",
      "</g>",
      '<g class="gnv-head">',
      '<g class="gnv-ant gnv-ant-l">',
      '<line x1="154" y1="54" x2="112" y2="16" stroke="#e2b34c" stroke-width="7" stroke-linecap="round"/>',
      '<circle cx="108" cy="12" r="9" fill="#f5c518"/>',
      '<circle cx="106" cy="10" r="3.5" fill="#fff6d0"/>',
      "</g>",
      '<g class="gnv-ant gnv-ant-r">',
      '<line x1="252" y1="56" x2="318" y2="22" stroke="#e2b34c" stroke-width="7" stroke-linecap="round"/>',
      '<circle cx="324" cy="18" r="8" fill="#ff8a5b"/>',
      '<circle cx="322" cy="16" r="3" fill="#ffd7c2"/>',
      "</g>",
      '<rect x="78" y="56" width="260" height="214" rx="40" fill="#2a160e"/>',
      '<rect x="70" y="46" width="260" height="214" rx="40" fill="url(#gnv-wood)"/>',
      '<ellipse cx="156" cy="92" rx="78" ry="36" fill="#fff" opacity="0.1"/>',
      '<rect x="96" y="72" width="208" height="154" rx="22" fill="url(#gnv-brass)"/>',
      '<circle cx="112" cy="90" r="4" fill="#fff3c4"/>',
      '<circle cx="112" cy="208" r="4" fill="#c4922e"/>',
      '<circle cx="288" cy="90" r="4" fill="#fff3c4"/>',
      '<circle cx="288" cy="208" r="4" fill="#c4922e"/>',
      '<g clip-path="url(#gnv-screen-clip)">',
      '<rect x="108" y="84" width="184" height="132" fill="url(#gnv-glass)"/>',
      '<ellipse cx="200" cy="168" rx="70" ry="28" fill="#c47a3a" opacity="0.16"/>',
      '<g class="gnv-eye gnv-eye-l">',
      '<ellipse class="gnv-white" cx="164" cy="140" rx="20" ry="24" fill="#f7f2ea"/>',
      '<ellipse cx="164" cy="144" rx="11" ry="13" fill="#3a2a22"/>',
      '<ellipse class="gnv-pupil" cx="164" cy="146" rx="6.5" ry="8" fill="#140e0a"/>',
      '<ellipse cx="170" cy="134" rx="4" ry="4" fill="#fff"/>',
      '<ellipse cx="158" cy="152" rx="2" ry="2" fill="#fff" opacity="0.75"/>',
      '<ellipse class="gnv-lid" cx="164" cy="140" rx="20" ry="24" fill="#0e3644"/>',
      "</g>",
      '<g class="gnv-eye gnv-eye-r">',
      '<ellipse class="gnv-white" cx="236" cy="140" rx="19" ry="24" fill="#f7f2ea"/>',
      '<ellipse cx="236" cy="144" rx="11" ry="13" fill="#3a2a22"/>',
      '<ellipse class="gnv-pupil" cx="236" cy="146" rx="6.5" ry="8" fill="#140e0a"/>',
      '<ellipse cx="242" cy="134" rx="4" ry="4" fill="#fff"/>',
      '<ellipse cx="230" cy="152" rx="2" ry="2" fill="#fff" opacity="0.75"/>',
      '<ellipse class="gnv-lid" cx="236" cy="140" rx="19" ry="24" fill="#0e3644"/>',
      "</g>",
      '<rect class="gnv-brow gnv-brow-l" x="142" y="106" width="46" height="11" rx="5.5" fill="#ffd978"/>',
      '<rect class="gnv-brow gnv-brow-r" x="214" y="106" width="46" height="11" rx="5.5" fill="#ffd978"/>',
      '<ellipse cx="182" cy="176" rx="18" ry="7.5" transform="rotate(-14 182 176)" fill="#f0c56a"/>',
      '<ellipse cx="218" cy="176" rx="18" ry="7.5" transform="rotate(14 218 176)" fill="#f0c56a"/>',
      '<ellipse cx="200" cy="178" rx="8" ry="5" fill="#e2b34c"/>',
      '<g class="gnv-mouth">',
      '<ellipse class="gnv-maw" cx="200" cy="198" rx="24" ry="15" fill="#2a1016"/>',
      '<rect class="gnv-teeth" x="186" y="188" width="28" height="7" rx="2" fill="#fff8ef"/>',
      '<path class="gnv-tongue" d="M192 202 Q200 214 208 202 Q200 210 192 202" fill="#e25b6a"/>',
      '<path class="gnv-smile" d="M174 196 Q200 214 226 196" fill="none" stroke="#f7f2ea" stroke-width="4" stroke-linecap="round"/>',
      "</g>",
      '<rect x="108" y="84" width="184" height="132" fill="url(#gnv-scan)" opacity="0.22"/>',
      '<path d="M128 96 Q168 88 210 108" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity="0.18"/>',
      "</g>",
      '<path d="M132 228 H268" stroke="#3a2216" stroke-width="3" stroke-linecap="round"/>',
      '<path d="M140 238 H260" stroke="#3a2216" stroke-width="3" stroke-linecap="round"/>',
      '<path d="M150 248 H250" stroke="#3a2216" stroke-width="3" stroke-linecap="round"/>',
      '<g class="gnv-dial">',
      '<circle cx="344" cy="120" r="16" fill="url(#gnv-brass)"/>',
      '<circle cx="344" cy="120" r="8" fill="#2a180e"/>',
      '<rect class="gnv-dial-hand" x="342" y="106" width="4" height="12" rx="2" fill="#fff3c4"/>',
      '<circle cx="344" cy="168" r="12" fill="url(#gnv-brass)"/>',
      '<circle cx="344" cy="168" r="5" fill="#ff8a5b"/>',
      "</g>",
      '<g class="gnv-onair" transform="translate(300 64)">',
      '<circle class="gnv-lamp-glow" cx="0" cy="0" r="12" fill="#ff3144"/>',
      '<circle class="gnv-lamp" cx="0" cy="0" r="6.5" fill="#8a2432" stroke="#fff3c4" stroke-width="2"/>',
      "</g>",
      "</g>",
      '<g class="gnv-arm gnv-arm-l">',
      '<path d="M146 312 C104 358 92 408 114 446" fill="none" stroke="#14101c" stroke-width="26" stroke-linecap="round"/>',
      '<path d="M146 312 C104 358 92 408 114 446" fill="none" stroke="#322c4a" stroke-width="9" stroke-linecap="round" opacity="0.85"/>',
      '<g transform="translate(108 418)">',
      '<rect x="-7" y="8" width="14" height="40" rx="6" fill="#241c18"/>',
      '<rect x="-7" y="16" width="14" height="6" fill="#f5c518"/>',
      '<rect x="-20" y="-28" width="40" height="38" rx="14" fill="#d9d3c8"/>',
      '<rect x="-15" y="-23" width="30" height="28" rx="10" fill="#8a847c"/>',
      '<path d="M-10 -16 H10 M-10 -9 H10 M-10 -2 H10 M-10 5 H10" stroke="#f4efe6" stroke-width="1.7" stroke-linecap="round"/>',
      '<rect x="16" y="-18" width="8" height="18" rx="2" fill="#ff8a5b"/>',
      "</g>",
      '<g transform="translate(114 456)">',
      '<ellipse cx="0" cy="0" rx="15" ry="16" fill="#f7f2ea"/>',
      '<ellipse cx="-12" cy="-2" rx="6.5" ry="8" transform="rotate(-30 -12 -2)" fill="#f4efe6"/>',
      "</g>",
      "</g>",
      '<path class="gnv-spark gnv-spark-a" d="M84 58 l3.4 8.6 8.6 3.4 -8.6 3.4 -3.4 8.6 -3.4 -8.6 -8.6 -3.4 8.6 -3.4 z" fill="#fff1b0"/>',
      '<path class="gnv-spark gnv-spark-b" d="M338 88 l2.6 6.4 6.4 2.6 -6.4 2.6 -2.6 6.4 -2.6 -6.4 -6.4 -2.6 6.4 -2.6 z" fill="#ff8a5b"/>',
      "</g>",
      "</g>",
      "</svg>"
    ].join("");
  }

  function ensure() {
    if (built) return;
    if (!root.document || !document.body) return;
    ensureCss();
    rootEl = document.createElement("div");
    rootEl.className = "gnv";
    rootEl.setAttribute("role", "region");
    rootEl.setAttribute("aria-label", "Monty, the host");
    rootEl.hidden = true;
    rootEl.innerHTML = '<div class="gnv-veil"></div><div class="gnv-spot"></div>';
    spot = rootEl.querySelector(".gnv-spot");
    var figure = document.createElement("div");
    figure.className = "gnv-figure";
    figure.innerHTML = sprite();
    var plate = document.createElement("div");
    plate.className = "gnv-plate";
    kickerEl = document.createElement("p");
    kickerEl.className = "gnv-kicker";
    lineEl = document.createElement("p");
    lineEl.className = "gnv-line";
    lineEl.setAttribute("aria-live", "polite");
    plate.appendChild(kickerEl);
    plate.appendChild(lineEl);
    var actions = document.createElement("div");
    actions.className = "gnv-actions";
    unmuteBtn = document.createElement("button");
    unmuteBtn.type = "button";
    unmuteBtn.className = "gnv-unmute";
    unmuteBtn.textContent = "Unmute host";
    unmuteBtn.hidden = true;
    skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "gnv-skip";
    skipBtn.textContent = "Skip";
    actions.appendChild(unmuteBtn);
    actions.appendChild(skipBtn);
    audio = document.createElement("audio");
    audio.setAttribute("preload", "auto");
    audio.setAttribute("playsinline", "");
    audio.className = "gnv-audio";
    spot.appendChild(figure);
    spot.appendChild(plate);
    spot.appendChild(actions);
    spot.appendChild(audio);
    document.body.appendChild(rootEl);
    skipBtn.addEventListener("click", function (e) {
      if (e.preventDefault) e.preventDefault();
      userSkip();
    });
    unmuteBtn.addEventListener("click", function (e) {
      if (e.preventDefault) e.preventDefault();
      resumeAudio();
    });
    spot.addEventListener("click", function () {
      if (session && session.kind === "sting") userSkip();
    });
    document.addEventListener("keydown", onKey, true);
    audio.addEventListener("error", onAudioError);
    audio.addEventListener("loadedmetadata", fitToAudio);
    built = true;
  }

  function onKey(e) {
    var k, tag;
    if (!session || session.kind === "pose") return;
    k = e.key || "";
    if (k !== "Enter" && k !== " " && k !== "Escape" && k !== "Spacebar") return;
    tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (inDock(e.target)) return;
    if (e.preventDefault) e.preventDefault();
    if (e.stopPropagation) e.stopPropagation();
    userSkip();
  }

  function inDock(node) {
    while (node && node !== document.body) {
      if (node.className && typeof node.className === "string" && node.className.indexOf("dock") !== -1) return true;
      node = node.parentNode;
    }
    return false;
  }

  function setMouth(open) {
    var o = clamp(open, 0, 1);
    var teeth = o - 0.18;
    var smile = 1 - o * 1.25;
    if (teeth < 0) teeth = 0;
    if (smile < 0) smile = 0;
    if (!rootEl) return;
    rootEl.style.setProperty("--gnv-mouth", o.toFixed(3));
    rootEl.style.setProperty("--gnv-teeth", teeth.toFixed(3));
    rootEl.style.setProperty("--gnv-smile", smile.toFixed(3));
  }

  function readLevel() {
    var i, sum, v, rms, open;
    if (!analyser || !wired || !bins) return -1;
    if (ctx && ctx.state !== "running") return -1;
    analyser.getByteTimeDomainData(bins);
    sum = 0;
    for (i = 0; i < bins.length; i++) {
      v = (bins[i] - 128) / 128;
      sum += v * v;
    }
    rms = Math.sqrt(sum / bins.length);
    if (!(rms >= 0)) return -1;
    open = (rms - 0.012) * 7;
    return clamp(open, 0, 1);
  }

  function synthOpen(ts) {
    var a = Math.abs(Math.sin(ts * 0.017));
    var b = Math.abs(Math.sin(ts * 0.043 + 1.2));
    var gate = Math.sin(ts * 0.008) > -0.15 ? 1 : 0.22;
    return clamp((a * 0.62 + b * 0.38) * gate, 0, 1);
  }

  /* The game board is on screen. The host then sits in a corner instead of
     over the question, puzzle, scores, or letter tray. */
  function boardUp() {
    var ids = ["tv-game", "tv-round", "tv-t5", "tv-bb", "tv-words"], i, el;
    for (i = 0; i < ids.length; i++) {
      el = document.getElementById(ids[i]);
      if (el && !el.hidden && el.offsetWidth > 8 && el.offsetHeight > 8) return true;
    }
    return false;
  }
  /* Drop the corner card just under the header so Full screen and Back stay visible. */
  function pinCorner() {
    var head, edge, below, spot, cardH;
    if (!document.documentElement || !document.documentElement.style) return;
    head = document.querySelector(".tv-head");
    below = 100;
    if (head && head.getBoundingClientRect) {
      edge = head.getBoundingClientRect().bottom;
      if (edge > 24) below = Math.ceil(edge) + 8;
    }
    spot = document.querySelector(".gnv.is-corner .gnv-spot");
    cardH = 84;
    if (spot && spot.offsetHeight > 24) cardH = spot.offsetHeight;
    document.documentElement.style.setProperty("--gnv-below-head", below + "px");
    document.documentElement.style.setProperty("--gnv-card-h", cardH + "px");
  }
  function placeHost() {
    var live, on, cls, scores;
    live = !!(rootEl && !rootEl.hidden && rootEl.classList.contains("is-live") && !rootEl.classList.contains("is-out"));
    on = live && boardUp();
    if (rootEl) {
      rootEl.classList.toggle("is-corner", on);
      /* Trivia keeps scores in a right column. Park Monty on the left so he misses them.
         Class name avoids "dock": gn-voice treats that word as a text field. */
      scores = document.getElementById("tv-scores");
      rootEl.classList.toggle("is-corner-left", !!(on && scores && scores.offsetParent));
    }
    pinCorner();
    if (document.body) {
      cls = document.body.className || "";
      if (on) {
        if (cls.indexOf("gn-host-live") === -1) document.body.className = (cls + " gn-host-live").replace(/^\s+/, "");
      } else if (cls.indexOf("gn-host-live") !== -1) {
        document.body.className = cls.replace(/\bgn-host-live\b/g, "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
      }
    }
  }

  function loop(ts) {
    if (!loopOn) return;
    placeHost();
    step(ts);
    if (loopOn) raf(loop);
  }

  function step(ts) {
    var target, level, audibleNow;
    if (session && !session.done) {
      session.elapsed = (ts - session.t0) / 1000;
      if (session.cues && session.cues.length && session.kind !== "pose") syncCues();
      if (session.kind !== "pose") {
        audibleNow = shouldAudible();
        if (!audibleNow && !session.silentHold) {
          session.silentHold = true;
          session.synthetic = true;
          stopAudio();
          if (session.speak) stopSpeech();
          if (unmuteBtn) unmuteBtn.hidden = true;
        } else if (audibleNow && session.silentHold) {
          session.silentHold = false;
          session.synthetic = false;
          if (session.file) resumeAudio();
          else if (session.speak && session.cues && session.cues[session.cueIndex]) speakLine(session.cues[session.cueIndex].text);
        }
      }
      if (!session.hold && session.elapsed >= session.dur + 0.28) finish("end", false);
    }
    if (!rootEl || rootEl.hidden) return;
    target = 0.05 + Math.sin(ts * 0.0026) * 0.02;
    if (session && session.talking && !session.done) {
      if (session.synthetic || !shouldAudible()) target = synthOpen(ts);
      else {
        level = readLevel();
        if (level < 0) target = synthOpen(ts);
        else target = level;
      }
    }
    mouth += (target - mouth) * (target > mouth ? 0.55 : 0.28);
    setMouth(mouth);
  }

  function startLoop() {
    if (loopOn) return;
    loopOn = true;
    raf(loop);
  }

  function stopLoop() {
    loopOn = false;
  }

  function syncCues() {
    var cues = session.cues;
    var next = -1;
    var n;
    for (n = 0; n < cues.length; n++) {
      if (n === 0 || cues[n].t <= session.elapsed + 0.04) next = n;
    }
    if (next !== session.cueIndex && cues[next]) {
      session.cueIndex = next;
      applyCue(cues[next]);
    }
  }

  function applyCue(cue) {
    if (!cue || !rootEl) return;
    rootEl.setAttribute("data-pose", cue.pose || "idle");
    lineEl.textContent = cue.text || "";
    lineEl.className = "gnv-line";
    void lineEl.offsetWidth;
    lineEl.className = "gnv-line is-fresh";
    if (session && session.speak) speakLine(cue.text || "");
  }

  function stopAudio() {
    if (!audio) return;
    try { audio.pause(); } catch (e) {}
  }

  function wire() {
    var AC;
    if (wired || !audio) return;
    AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.45;
      bins = new root.Uint8Array(analyser.fftSize);
      gainNode = ctx.createGain();
      gainNode.gain.value = volume() * HOST_MIX;
      ctx.createMediaElementSource(audio).connect(analyser);
      analyser.connect(gainNode);
      gainNode.connect(ctx.destination);
      wired = true;
    } catch (e) {
      wired = false;
    }
  }

  function onStarted() {
    if (!session || session.done) return;
    session.synthetic = false;
    session.blocked = false;
    if (unmuteBtn) unmuteBtn.hidden = true;
    if (ctx && ctx.resume) {
      try { ctx.resume(); } catch (e) {}
    }
  }

  function onBlocked(err) {
    if (!session || session.done) return;
    if (err && err.name === "AbortError") return;
    session.blocked = true;
    session.synthetic = true;
    setHostDuck(false);
    if (unmuteBtn && session.kind !== "pose" && isEnabled() && !isQuiet() && !tvMuted()) unmuteBtn.hidden = false;
  }

  function playUrl(url, at) {
    var token = ++playToken;
    if (session) session.fitDur = 0;
    var start = function () {
      var p;
      if (token !== playToken || !session || session.done) return;
      try { audio.currentTime = at || 0; } catch (e) {}
      try { p = audio.play(); } catch (err) { onBlocked(err); return; }
      if (p && typeof p.then === "function") {
        p.then(function () {
          if (token !== playToken) return;
          onStarted();
        }, function (err) {
          if (token !== playToken) return;
          onBlocked(err);
        });
      } else onStarted();
    };
    if (audio.getAttribute("data-src") === url && audio.readyState >= 1) {
      start();
      return;
    }
    audio.setAttribute("data-src", url);
    audio.addEventListener("loadedmetadata", function once() {
      audio.removeEventListener("loadedmetadata", once);
      start();
    });
    audio.src = url;
  }

  function armAudio(show, at) {
    if (!audio) return;
    if (!shouldAudible()) {
      session.synthetic = true;
      if (unmuteBtn) unmuteBtn.hidden = true;
      stopAudio();
      setHostDuck(false);
      return;
    }
    session.synthetic = false;
    wire();
    applyVoiceLevel();
    setHostDuck(true);
    if (ctx && ctx.resume) {
      try { ctx.resume(); } catch (e) {}
    }
    playUrl(clipUrl(show.file, getVoice()), at || 0);
  }

  function clipUrl(file, voiceId) {
    return scriptBase() + "assets/host/" + voiceId + "/" + file;
  }

  function fallbackUrl(file) {
    return scriptBase() + "assets/host/" + file;
  }

  function onAudioError() {
    var cur, fb;
    if (!session || session.done || !audio) return;
    if (audio.error && audio.error.code === 1) return;
    if (!session.triedFallback && session.file) {
      session.triedFallback = true;
      fb = fallbackUrl(session.file);
      cur = audio.getAttribute("data-src") || "";
      if (cur && cur !== fb) {
        applyClock(session.showId);
        playUrl(fb, session.elapsed || 0);
        return;
      }
    }
    session.synthetic = true;
  }

  function fitToAudio() {
    var dur, ratio, i;
    if (!session || session.kind === "pose" || !audio) return;
    dur = audio.duration;
    if (!(dur > 0.3) || dur === Infinity) return;
    if (session.fitDur === dur) return;
    if (!(session.planDur > 0.3)) session.planDur = session.dur;
    ratio = dur / session.planDur;
    if (session.cueBase && Math.abs(ratio - 1) >= 0.02) {
      for (i = 0; i < session.cues.length; i++) {
        session.cues[i].t = Math.round(session.cueBase[i] * ratio * 100) / 100;
      }
      session.cueIndex = -1;
      syncCues();
    }
    session.dur = dur;
    session.fitDur = dur;
  }

  function resumeAudio() {
    if (!session || session.kind === "pose" || !audio) return;
    session.synthetic = false;
    wire();
    if (ctx && ctx.resume) {
      try { ctx.resume(); } catch (e) {}
    }
    try { audio.currentTime = session.elapsed || 0; } catch (e2) {}
    var p;
    try { p = audio.play(); } catch (err) { onBlocked(err); return; }
    if (p && typeof p.then === "function") p.then(onStarted, onBlocked);
    else onStarted();
  }

  function hideNow() {
    if (session) return;
    if (!rootEl) return;
    rootEl.classList.remove("is-in");
    rootEl.classList.remove("is-out");
    rootEl.classList.remove("is-live");
    rootEl.classList.remove("is-talking");
    rootEl.classList.remove("is-sting");
    rootEl.classList.remove("is-corner");
    rootEl.classList.remove("is-corner-left");
    rootEl.hidden = true;
    stopLoop();
    placeHost();
  }

  function stopSpeech() {
    try {
      if (root.speechSynthesis) root.speechSynthesis.cancel();
    } catch (e) {}
  }

  function speakLine(text) {
    var u;
    if (!text || !shouldAudible() || !root.speechSynthesis || !root.SpeechSynthesisUtterance) return;
    stopSpeech();
    try {
      u = new root.SpeechSynthesisUtterance(text);
      u.rate = 1;
      u.pitch = getVoice() === "squeaky-gremlin" ? 1.4 : 0.92;
      u.volume = volume();
      root.speechSynthesis.speak(u);
    } catch (e2) {}
  }

  function finish(kind, immediate) {
    var sess, tokenAtHide;
    stopSpeech();
    if (rootEl) rootEl.classList.remove("is-recap");
    if (!session || session.done) return;
    sess = session;
    sess.done = true;
    session = null;
    stopAudio();
    setHostDuck(false);
    if (unmuteBtn) unmuteBtn.hidden = true;
    if (rootEl) rootEl.classList.remove("is-talking");
    if (kind === "skip" && typeof sess.onSkip === "function") {
      try { sess.onSkip(); } catch (e) {}
    }
    if (typeof sess.onDone === "function") {
      try { sess.onDone(); } catch (e2) {}
    }
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
    if (session) return;
    if (immediate) {
      hideNow();
      return;
    }
    if (!rootEl) return;
    rootEl.classList.remove("is-in");
    rootEl.classList.add("is-out");
    tokenAtHide = sess;
    hideTimer = setTimeout(function () {
      hideTimer = 0;
      if (session) return;
      if (tokenAtHide) hideNow();
    }, 360);
  }

  function userSkip() {
    finish("skip", false);
  }

  function playIn(sting) {
    rootEl.hidden = false;
    if (sting) rootEl.classList.add("is-sting");
    else rootEl.classList.remove("is-sting");
    rootEl.classList.remove("is-out");
    rootEl.classList.remove("is-in");
    void rootEl.offsetWidth;
    rootEl.classList.add("is-live");
    rootEl.classList.add("is-in");
    if (session && session.talking) rootEl.classList.add("is-talking");
    else rootEl.classList.remove("is-talking");
    startLoop();
  }

  function begin(showId, show, opts, kind) {
    var at, showSkip, timed, i, base;
    if (!root.document || !document.body) {
      if (opts && typeof opts.onDone === "function") opts.onDone();
      return;
    }
    ensure();
    if (!built) {
      if (opts && typeof opts.onDone === "function") opts.onDone();
      return;
    }
    finish("replace", true);
    at = opts && typeof opts.at === "number" && opts.at > 0 ? opts.at : 0;
    showSkip = !(opts && opts.showSkip === false);
    if (kind !== "intro") showSkip = !!(opts && opts.showSkip === true);
    timed = timedShow(showId, show);
    base = [];
    for (i = 0; i < timed.base.length; i++) base.push(timed.base[i]);
    session = {
      kind: kind,
      talking: true,
      done: false,
      hold: !!(opts && opts.hold),
      dur: timed.dur,
      planDur: timed.dur,
      cues: timed.cues,
      cueBase: base,
      cueIndex: -1,
      kicker: show.kicker,
      onDone: opts && opts.onDone,
      onSkip: opts && opts.onSkip,
      elapsed: at,
      t0: nowMs() - at * 1000,
      synthetic: !shouldAudible(),
      silentHold: !shouldAudible(),
      file: show.file,
      showId: showId,
      voiceId: getVoice(),
      triedFallback: false,
      fitDur: 0,
      speak: kind === "narrate"
    };
    kickerEl.textContent = show.kicker || "Monty";
    skipBtn.hidden = !showSkip;
    unmuteBtn.hidden = true;
    rootEl.setAttribute("data-mode", kind);
    if (kind === "narrate") rootEl.classList.add("is-recap");
    else rootEl.classList.remove("is-recap");
    syncCues();
    playIn(kind === "sting");
    if (kind === "narrate") {
      session.synthetic = !shouldAudible();
      session.silentHold = session.synthetic;
      stopAudio();
      setHostDuck(false);
    } else armAudio(show, at);
    if (showSkip) {
      try { skipBtn.focus(); } catch (e) {}
    }
  }

  function intro(gameId, opts) {
    var id = canonId(gameId);
    var show = id ? SHOWS[id] : null;
    opts = opts || {};
    if (!show || show.kind !== "intro") {
      if (typeof opts.onDone === "function") opts.onDone();
      return;
    }
    begin(id, show, opts, "intro");
  }

  function sting(clipId, opts) {
    var id = canonId(clipId);
    var show = id ? SHOWS[id] : null;
    opts = opts || {};
    if (!show || show.kind !== "sting") {
      if (typeof opts.onDone === "function") opts.onDone();
      return;
    }
    begin(id, show, opts, "sting");
  }

  /* Spoken captions for a recap. Pre-recorded clips cannot say who won,
     so this uses speechSynthesis when the host voice and TV sound are on.
     Captions and the sprite still run when they are off. */
  function narrate(opts) {
    var cues, i, show;
    opts = opts || {};
    cues = [];
    if (opts.cues) {
      for (i = 0; i < opts.cues.length; i++) {
        cues.push({
          t: Number(opts.cues[i].t) || 0,
          pose: opts.cues[i].pose || "idle",
          text: String(opts.cues[i].text || "")
        });
      }
    }
    if (!cues.length) {
      if (typeof opts.onDone === "function") opts.onDone();
      return;
    }
    show = {
      kicker: opts.kicker || "Tonight",
      dur: typeof opts.dur === "number" && opts.dur > 0 ? opts.dur : 30,
      cues: cues,
      file: ""
    };
    opts.showSkip = true;
    begin("narrate", show, opts, "narrate");
  }

  function pose(name) {
    var line;
    if (!POSE_LINES[name]) name = "idle";
    line = POSE_LINES[name];
    if (!root.document || !document.body) return;
    ensure();
    if (!built) return;
    finish("replace", true);
    session = {
      kind: "pose",
      talking: false,
      done: false,
      hold: true,
      dur: 9999,
      cues: [{ t: 0, pose: name, text: line }],
      cueIndex: 0,
      elapsed: 0,
      t0: nowMs(),
      synthetic: true
    };
    kickerEl.textContent = name;
    lineEl.textContent = line;
    skipBtn.hidden = true;
    unmuteBtn.hidden = true;
    rootEl.setAttribute("data-mode", "pose");
    rootEl.setAttribute("data-pose", name);
    lineEl.className = "gnv-line is-fresh";
    playIn(false);
  }

  function dismiss() {
    if (!session) return;
    finish(session.kind === "pose" ? "end" : "skip", false);
  }

  /* One intro per visit from the lobby, and one sting per beat.
     The first report after a reload already in a round is remembered
     and not played, so a mid-game refresh stays quiet. */
  var gate = { booted: false, sawLobby: false, finalKey: "", times: {} };

  function cue(info) {
    var opened;
    info = info || {};
    try {
      if (!gate.booted) {
        gate.booted = true;
        if (info.lobby) {
          gate.sawLobby = true;
          return;
        }
        gate.sawLobby = false;
        if (info.final) gate.finalKey = String(info.final);
        if (info.timeUp) gate.times[String(info.timeUp)] = 1;
        return;
      }
      if (info.lobby) {
        gate.sawLobby = true;
        gate.finalKey = "";
        gate.times = {};
        return;
      }
      opened = false;
      if (info.round1 && gate.sawLobby) {
        gate.sawLobby = false;
        opened = true;
        (root.GNHost && root.GNHost.intro ? root.GNHost.intro : intro)(info.game, { onDone: info.onDone });
      }
      if (!opened && info.final && String(info.final) !== gate.finalKey) {
        gate.finalKey = String(info.final);
        opened = true;
        (root.GNHost && root.GNHost.sting ? root.GNHost.sting : sting)("final-round", { onDone: info.onDone });
      }
      if (!opened && info.timeUp && !gate.times[String(info.timeUp)]) {
        gate.times[String(info.timeUp)] = 1;
        (root.GNHost && root.GNHost.sting ? root.GNHost.sting : sting)("times-up", { onDone: info.onDone });
      }
    } catch (err) {
      if (info && typeof info.onDone === "function") {
        try { info.onDone(); } catch (e2) {}
      }
    }
  }

  function paintToggle(btn) {
    var on = isEnabled();
    if (!btn) return;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.textContent = on ? "Host on" : "Host off";
    btn.setAttribute("aria-label", on ? "Turn host off" : "Turn host on");
  }

  function mountToggle() {
    var mute = document.getElementById("tv-mute");
    var btn, cls;
    if (!mute || !mute.parentNode) return;
    btn = document.getElementById("tv-host");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.id = "tv-host";
      cls = String(mute.className || "tv-btn tv-small tv-focus");
      cls = cls.replace(/\btv-mute\b/g, "tv-host");
      if (cls.indexOf("tv-host") === -1) cls += " tv-host";
      if (cls.indexOf("tv-btn") === -1) cls += " tv-btn";
      if (cls.indexOf("tv-small") === -1) cls += " tv-small";
      if (cls.indexOf("tv-focus") === -1) cls += " tv-focus";
      btn.className = cls.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
      if (mute.nextSibling) mute.parentNode.insertBefore(btn, mute.nextSibling);
      else mute.parentNode.appendChild(btn);
    }
    if (btn.getAttribute("data-gn-host") !== "1") {
      btn.setAttribute("data-gn-host", "1");
      btn.addEventListener("click", function (e) {
        if (e && e.preventDefault) e.preventDefault();
        setEnabled(!isEnabled());
        paintToggle(btn);
      });
    }
    paintToggle(btn);
    /* Host voice is off for now. Keep the node so pages that look up
       #tv-host still find it, but do not show the pill. */
    btn.hidden = true;
    btn.setAttribute("hidden", "");
    btn.setAttribute("aria-hidden", "true");
  }

  function bootHostChrome() {
    if (!root.document || !document.getElementById) return;
    if (!document.getElementById("tv-mute")) return;
    mountToggle();
  }

  if (root.document && document.addEventListener) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootHostChrome);
    else bootHostChrome();
  }

  /* Read a line through the speakers. Used by Road Trip so the car
     asks the question. No sprite and no caption plate: the caller
     decides what the screen shows. onDone fires when speech ends,
     when it is blocked, or after a cap so a round never waits forever. */
  function speak(text, opts) {
    var synth, utter, voices, i, pick, cap, done = false;
    opts = opts || {};
    function finish() {
      if (done) return;
      done = true;
      if (typeof opts.onDone === "function") {
        try { opts.onDone(); } catch (e) {}
      }
    }
    text = String(text || "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    if (!text || !isEnabled() || isQuiet()) { finish(); return { cancel: finish }; }
    synth = root.speechSynthesis;
    if (!synth || typeof root.SpeechSynthesisUtterance !== "function") { finish(); return { cancel: finish }; }
    try { synth.cancel(); } catch (e1) {}
    utter = new root.SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = typeof opts.rate === "number" ? opts.rate : 0.96;
    try {
      voices = synth.getVoices ? synth.getVoices() : [];
      pick = null;
      for (i = 0; i < voices.length; i++) {
        if (!voices[i] || !voices[i].lang || voices[i].lang.indexOf("en") !== 0) continue;
        if (!pick) pick = voices[i];
        if (/Google|Samantha|Daniel|Natural/i.test(voices[i].name || "")) { pick = voices[i]; break; }
      }
      if (pick) utter.voice = pick;
    } catch (e2) {}
    utter.onend = finish;
    utter.onerror = finish;
    try {
      if (synth.resume) synth.resume();
      synth.speak(utter);
    } catch (e3) { finish(); return { cancel: finish }; }
    cap = text.length * 80;
    if (cap < 4000) cap = 4000;
    if (cap > 60000) cap = 60000;
    setTimeout(finish, cap);
    return { cancel: function () { try { synth.cancel(); } catch (e4) {} finish(); } };
  }

  root.GNHost = {
    intro: intro,
    sting: sting,
    narrate: narrate,
    pose: pose,
    speak: speak,
    dismiss: dismiss,
    cue: cue,
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    catalog: catalog,
    poseLine: poseLine,
    voices: VOICES,
    getVoice: getVoice,
    setVoice: setVoice
  };
})(typeof window !== "undefined" ? window : this);
