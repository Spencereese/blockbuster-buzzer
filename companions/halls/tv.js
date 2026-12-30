/* Wild Halls: the TV view.
   Written in ES5 on purpose. Samsung Tizen TV browsers run old Chromium
   (Tizen 4 is about Chromium 56), so: var/function only, no arrows,
   template strings, optional chaining, or modules. Firebase is the
   namespaced 8.x SDK, which is ES5. Data shape: see app.js and engine.js.
   Opening halls.html with no room creates one (the TV is rooms/{code}/tvId).
   Phones join; the first one in (or whoever taps I'm hosting) is the host.
   The TV's Start button writes halls/start; the host's phone runs the game
   engine and writes the whole state as one JSON string at halls/s, which
   this view only reads and draws. */
(function () {
  "use strict";

  /* Keep in sync with firebaseConfig in auth.js. */
  var CONFIG = {
    apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
    authDomain: "game-night-hub-sr.firebaseapp.com",
    databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
    projectId: "game-night-hub-sr",
    appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
    messagingSenderId: "364430667607"
  };
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var W = window.WILD_HALLS || {};
  var E = window.WILD_HALLS_ENGINE || {};
  var ROOM_KEY = "gn-halls-tv-room";
  var SOUND_KEY = "gn-halls-tv-sound";
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  var TIMED = { catch: 1, map: 1, shop: 1, event: 1, battle: 1 };

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-full", "tv-sound", "tv-change", "tv-entry", "tv-form", "tv-code", "tv-msg", "tv-msg-text",
    "tv-lobby", "tv-code-big", "tv-link", "tv-count", "tv-chips", "tv-qr", "tv-dexline", "tv-logo", "tv-press", "tv-title-menu", "tv-opts-back",
    "tv-modes", "tv-modes-panel", "tv-mode-now", "tv-title-info", "tv-title-tip", "tv-title-best", "tv-title-ver",
    "tv-game", "tv-meta", "tv-clock", "tv-view", "tv-side-kicker", "tv-scores", "tv-join-small",
    "tv-new", "tv-start", "tv-start-note", "tv-cont", "tv-cont-sum", "tv-opts", "tv-opts-panel", "tv-flash", "tv-album", "tv-album-full"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var S = null;
  var sRaw = "";
  var clockTimer = 0;
  var qrFor = "";
  var uid = "";
  var creating = false;
  var startAsked = 0;
  var contAsked = 0;
  var optsOpen = false;
  var overOptsOpen = false;
  var overHoldKey = "";
  var overHoldUntil = 0;
  var overHoldTimer = 0;
  var modesOpen = false;
  var viewHtml = "";
  var viewKey = "";
  var flashKey = "";
  var soundKey = "";
  var flashTimer = 0;
  var audio = null;
  var soundOn = readSound();
  var revealTimer = 0;
  var firstKey = "";
  var firstTouched = "";
  var firstOff = "";
  var emptySince = 0;
  var emptyTimer = 0;
  var emptyShown = false;
  var forcedLobby = false;
  var EMPTY_GRACE = 1800;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function show(el, on) {
    if (!el) return;
    if (on) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }

  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }

  function normalizeCode(value) {
    return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  }

  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "").slice(0, 16);
    return name || "Player";
  }

  function useEmulator() {
    var host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) {
      return param("emu") === "1";
    }
  }
  var EMU = useEmulator();

  /* ?via= shells (Cast receiver, iPhone AirPlay screen, Fire TV app, TV hub
     menu). Same handling as the Wheel TV page: carry ?via on, hide the buttons
     on no-input screens, and tell the shell this room's code (gn-bridge.js). */
  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  if (VIA && (" " + document.body.className + " ").indexOf(" via-" + VIA + " ") === -1) {
    document.body.className += " via-" + VIA + (NOINPUT ? " is-noinput" : "");
  }
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }

  function baseDir() {
    return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
  }

  function joinUrl(roomCode) {
    return baseDir() + "companions/halls/?room=" + roomCode + (EMU ? "&emu=1" : "");
  }

  function serverNow() { return Date.now() + offset; }
  function typeInfo(id) { return (W.typeInfo && W.typeInfo(id)) || { id: id, name: id, color: "#e8b84a", ink: "#2a1e08" }; }
  function creature(id) { return W.creature ? W.creature(id) : null; }
  function hallInfo(n) { return (W.hallInfo && W.hallInfo(n)) || { name: "A hall", keeper: "The boss", typ: "ember", ph: [], line: "", trick: "" }; }
  function halls() { return (room && room.halls) || {}; }

  var SCREENS = ["tv-entry", "tv-msg", "tv-lobby", "tv-game"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], id !== "tv-entry");
    if (id === "tv-entry") setTimeout(function () { try { els["tv-code"].focus(); } catch (e) {} }, 0);
  }
  function message(text) { setText(els["tv-msg-text"], text); screen("tv-msg"); }

  /* ---------- sound: tiny WebAudio blips, off switch saved on the TV ---------- */
  function readSound() { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch (e) { return true; } }
  function kickMedia() {
    try { if (window.GNWake && GNWake.start) GNWake.start(); } catch (e) {}
    try { if (window.HallsAudio && HallsAudio.start) HallsAudio.start(); } catch (e) {}
  }
  function paintSound() {
    var on = window.HallsAudio ? HallsAudio.on() : soundOn;
    var label = (window.HallsAudio && HallsAudio.label()) || (on ? "Sound on" : "Sound off");
    setText(els["tv-sound"], label);
    els["tv-sound"].setAttribute("aria-pressed", on ? "true" : "false");
    soundOn = on;
  }
  function toggleSound() {
    if (window.HallsAudio) {
      HallsAudio.cycle();
      soundOn = HallsAudio.on();
    } else {
      soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? "on" : "off"); } catch (e) {}
      if (soundOn) tone([660, 990], 90);
    }
    paintSound();
    kickMedia();
  }
  function musicFor(st) {
    if (st === "catch" || st === "hold" || st === "result") return "catch";
    if (st === "battle" || st === "intro" || st === "clash") {
      var n = S && S.boss ? S.boss.n : 1;
      if (n >= 6) return "crown";
      if (n >= 3) return "mid";
      return "early";
    }
    if (st === "victory" || st === "hallwin") return "victory";
    if (st === "defeat") return "defeat";
    if (st === "lobby" || !st) return "title";
    return "lobby";
  }
  function playSfx(name, key) {
    try { if (window.HallsAudio && HallsAudio.sfx) HallsAudio.sfx(name, key); } catch (e) {}
  }
  var master = null;
  function tone(freqs, ms, type, vol) {
    if (!soundOn) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (window.HallsAudio && HallsAudio.start) HallsAudio.start();
      if (window.HallsAudio && HallsAudio.ctx()) audio = HallsAudio.ctx();
      if (!audio) audio = new Ctx();
      if (audio.state === "suspended" && audio.resume) audio.resume();
      var t = audio.currentTime;
      /* v5e: one compressor on the master so stacked stingers don't clip; +/-6% pitch so repeats don't fatigue */
      if (window.HallsAudio && HallsAudio.dest()) master = HallsAudio.dest();
      if (!master) { try { master = audio.createDynamicsCompressor(); master.connect(audio.destination); } catch (e) { master = audio.destination; } }
      var pv = 0.94 + Math.random() * 0.12;
      for (var i = 0; i < freqs.length; i++) {
        var o = audio.createOscillator();
        var g = audio.createGain();
        o.type = type || "triangle";
        o.frequency.value = freqs[i] * pv;
        var at = t + i * (ms / 1000);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.setValueAtTime(vol || 0.12, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000 + 0.05);
        o.connect(g); g.connect(master);
        o.start(at); o.stop(at + ms / 1000 + 0.08);
      }
    } catch (e) {}
  }
  /* Crowd swell: filtered noise that rises and falls, like a room cheering. */
  var noiseBuf = null, crowdKey = "";
  function crowd(level, key) {
    if (!soundOn || (key && key === crowdKey)) return;
    if (key) crowdKey = key;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audio) audio = new Ctx();
      if (audio.state === "suspended" && audio.resume) audio.resume();
      if (!noiseBuf) {
        noiseBuf = audio.createBuffer(1, Math.floor(audio.sampleRate * 1.6), audio.sampleRate);
        var d = noiseBuf.getChannelData(0), last = 0;
        for (var i = 0; i < d.length; i++) { last = last * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = last; }
      }
      var t = audio.currentTime, len = 0.9 + level * 0.7;
      var src = audio.createBufferSource();
      src.buffer = noiseBuf;
      var f = audio.createBiquadFilter();
      f.type = "bandpass"; f.frequency.value = 700 + level * 600; f.Q.value = 0.8;
      var g = audio.createGain();
      var vol = 0.05 + level * 0.1;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.25 + level * 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(f); f.connect(g); g.connect(audio.destination);
      src.start(t); src.stop(t + len + 0.05);
    } catch (e) {}
  }
  function stageSound(st) {
    try { if (window.HallsAudio && st) HallsAudio.setTrack(musicFor(st)); } catch (e) {}
    var k = st && S ? st + ":" + S.a : "";
    if (st === "result" && soundKey === "hold:" + (S && S.a) && revealPending()) return;
    if (!k || k === soundKey) return;
    var first = !soundKey;
    soundKey = k;
    if (first) return;
    if (st === "catch") tone([520, 780], 70);
    else if (st === "result") {
      if (revealPending()) { tone([262, 277, 262, 294], 300, "triangle", 0.05); soundKey = "hold:" + S.a; return; }
      if (anyCaught()) { tone([660, 830, 990, 1320], 90); playSfx(anyShimmer() ? "rare" : "catch", "c" + S.a); }
      else tone([440, 330], 140, "sawtooth", 0.05);
    }
    else if (st === "map" || st === "event") tone([392, 523], 90);
    else if (st === "shop") tone([880, 1175], 70);
    else if (st === "camp") tone([523, 659, 523, 784], 90);
    else if (st === "intro") tone([196, 147, 110], 220, "sawtooth", 0.06);
    else if (st === "battle") tone([330], 90);
    else if (st === "clash") tone([150, 120], 110, "square", 0.05);
    else if (st === "hallwin") { tone([523, 659, 784, 1047], 120); crowd(1, "hw" + S.a); }
    else if (st === "victory") tone([523, 659, 784, 1047, 1319, 1568], 130);
    else if (st === "defeat") tone([392, 330, 262, 196], 220, "sine", 0.06);
  }

  /* ---------- flash banner for big moments ---------- */
  /* v5e: these moments get the juice kit's own banner / stamp / nameplate slam instead of the flash */
  var JUICE_COVERS = { tb: 1, sr: 1, hw: 1, v: 1, bl: 1 };
  function flash(key, text, kind) {
    if (!key || key === flashKey) return;
    var first = !flashKey;
    flashKey = key;
    if (first) return;
    if (window.HJ && JUICE_COVERS[(key.match(/^[a-z]+/) || [""])[0]]) return;
    /* v8.2: a flash that waited in the callout queue past its own beat (S.a moved on) is dropped, not shown late. */
    var fa = S ? S.a : -1;
    if (kind === "top") { showFlash(text, kind); return; }
    if (window.HJ && window.HJ.cue) { window.HJ.cue(function () { if (S && S.a !== fa) return; showFlash(text, kind); }, kind === "top" ? 1300 : 2300); return; }
    showFlash(text, kind);
  }
  function showFlash(text, kind) {
    var el = els["tv-flash"];
    /* v8.2: the catch intro is a short strip above the cards, and never shows late once throwing has started. */
    if (kind === "top" && (!S || S.stage !== "catch" || Object.keys(inputsNow()).length)) return;
    el.className = "tv-flash" + (kind ? " is-" + kind : "");
    el.innerHTML = "<span>" + esc(text) + "</span>";
    show(el, false);
    void el.offsetWidth;
    show(el, true);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { show(el, false); }, kind === "top" ? 1300 : 2300);
  }
  function anyCaught() {
    if (S.sres) return !!S.sres.ok;
    var res = S.res || {};
    for (var k in res) if (res.hasOwnProperty(k) && res[k].ok) return true;
    return false;
  }
  function anyShimmer() {
    if (S.sres) return S.sres.ok && S.sres.sh;
    var res = S.res || {};
    for (var k in res) if (res.hasOwnProperty(k) && res[k].ok && res[k].sh) return true;
    return false;
  }
  var TEAM_OK = { crown: "CROWN STEP!", shell: "SHELL CRACKED!", howl: "CHEER WALL!", pincer: "PINCER COUNTERED!", stampede: "TEAM BLOCK!" };
  function maybeFlash() {
    if (!S) return;
    var st = S.stage;
    var fl = els["tv-flash"];
    if (fl && !fl.hidden && fl.className.indexOf("is-top") !== -1 && (st !== "catch" || Object.keys(inputsNow()).length)) { clearTimeout(flashTimer); show(fl, false); }
    if (S.ev && S.ev.at && serverNow() - S.ev.at < 6000 && flashKey !== "ev" + S.ev.at && flashKey) { flash("ev" + S.ev.at, S.ev.t === "goal" ? "Room goal done! +3c each" : S.ev.txt, S.ev.t === "goal" ? "bloom" : "gift"); return; }
    if (st === "catch" && S.cr && S.cr.why === "victory" && S.sight && S.sight.id === S.feat) { flash("ft" + S.a, "This week's featured!", "shimmer"); return; }
    if (st === "catch" && S.cr && S.cr.why === "victory" && !S.sight) { flash("fr" + S.a, "Freed from the hall!"); return; }
    if (st === "camp") { flash("cp" + S.a, "Camp Game!", "bloom"); return; }
    if (st === "result" && revealPending()) return;
    if (st === "clash" && S.clash && S.clash.lrn) { crowd(0.8, "ws" + S.a); }
    if (st === "clash" && S.clash && S.clash.team && S.clash.team.ok && S.clash.team.k === "crown") { var cdone = S.boss && S.boss.fin > 3; flash("cr" + S.a, cdone ? "CROWN BREAK!" : ((W.CROWN || [])[(S.boss.fin || 2) - 2] || {}).name + "!", "shimmer"); crowd(1, "cr" + S.a); return; }
    if (st === "battle" && S.boss && S.boss.intent && S.boss.intent.k === "crown") { flash("cf" + S.a, "CROWN FINALE " + S.boss.intent.step + "/3", "boss"); return; }
    if (st === "clash" && S.clash && S.clash.team && S.clash.team.ok) { flash("tb" + S.a, TEAM_OK[S.clash.team.k] || "TEAM BLOCK!", "bloom"); crowd(0.9, "tb" + S.a); return; }
    if (st === "battle" && S.boss && S.boss.intent && S.boss.intent.need) { flash("tm" + S.a, "TEAM MOVE!", "boss"); return; }
    if (st === "clash" && S.clash && S.clash.duo) { flash("du" + S.a, "DUO: " + S.clash.duo + "!", "bloom"); return; }
    if (st === "clash" && S.clash && S.clash.raid && !hasLine(S.clash.lines, "teamcombo")) { flash("ra" + S.a, "TEAM RALLY!", "bloom"); return; }
    if (st === "catch" && S.sight) flash("si" + S.a, ((creature(S.sight.id) || {}).rarity >= 3 ? "Legendary sighted!" : "Rare sighting!"), "shimmer");
    else if (st === "catch" && S.wm && Object.keys(S.wm).length > 1) flash("sw" + S.a, "Swarm! Everyone throw!", "top");
    else if (st === "result" && S.sres && S.sres.ok) flash("sr" + S.a, "Caught together!", "shimmer");
    else if (st === "result" && anyShimmer()) flash("sh" + S.a, "Rare catch!", "shimmer");
    else if (st === "clash" && S.clash && !S.clash.rise && hasLine(S.clash.lines, "teamcombo")) flash("tc" + S.a, "TEAM COMBO!", "bloom");
    else if (st === "clash" && S.clash && hasLine(S.clash.lines, "revive")) flash("rv" + S.a, "Revived!", "bloom");
    else if (st === "intro" && S.boss) flash("in" + S.a, hallInfo(S.boss.n).final ? "Final boss!" : "Boss!", "boss");
    else if (st === "clash" && S.clash && hasLine(S.clash.lines, "bloom")) flash("bl" + S.a, "Level up!", "bloom");
    else if (st === "clash" && S.clash && !S.clash.tb && (S.clash.p2 || hasLine(S.clash.lines, "phase"))) flash("ph" + S.a, "PHASE 2!", "boss");
    else if (st === "hallwin") flash("hw" + S.a, "Hall cleared!");
    else if (st === "victory") flashKey = flashKey || ("v" + S.a);
    else if (st === "defeat") flashKey = flashKey || ("d" + S.a);
    else flashKey = flashKey || "start";
  }
  function hasLine(lines, t) {
    for (var i = 0; i < (lines || []).length; i++) if (lines[i].t === t) return true;
    return false;
  }

  /* ---------- players ---------- */
  function playerRows(players) {
    var on = halls().on || {};
    var rows = [];
    Object.keys(players || {}).forEach(function (pid) {
      var row = players[pid] || {};
      rows.push({ pid: pid, name: cleanName(row.name), joined: typeof row.joined === "number" ? row.joined : 0, on: on[pid] !== false });
    });
    rows.sort(function (a, b) { return (a.joined - b.joined) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    return rows;
  }
  function nameOf(pid) {
    if (S && S.P && S.P[pid]) return S.P[pid].n;
    var p = room && room.players && room.players[pid];
    return p ? cleanName(p.name) : "Someone";
  }
  function inputsNow() {
    var out = {};
    var all = halls().in || {};
    if (!S) return out;
    Object.keys(all).forEach(function (pid) { if (all[pid] && all[pid].a === S.a) out[pid] = all[pid]; });
    return out;
  }

  /* ---------- pieces ---------- */
  function art(id, opts) { return W.art ? '<span class="tv-svg">' + W.art(id, opts || {}) + "</span>" : ""; }
  function typBadge(typ) {
    var t = typeInfo(typ);
    return '<span class="tv-typ" style="background:' + esc(t.color) + ";color:" + esc(t.ink) + '">' + (W.typeIcon ? W.typeIcon(typ) : "") + esc(t.name) + "</span>";
  }
  function rarityWord(r) { return r === 2 ? "Rare" : r === 1 ? "Uncommon" : "Common"; }
  function bar(cur, max, cls) {
    var pct = max ? Math.max(0, Math.min(100, Math.round((cur / max) * 100))) : 0;
    return '<span class="tv-bar' + (cls ? " " + cls : "") + (pct <= 25 ? " is-low" : "") + '"><span style="width:' + pct + '%"></span></span>';
  }
  function fxChips(fx) {
    var out = "";
    Object.keys(fx || {}).forEach(function (k) {
      if (fx[k] > 0 && (E.STATUS_NAME || {})[k]) out += '<span class="tv-fx tv-fx-' + esc(k) + '">' + esc(E.STATUS_NAME[k]) + "</span>";
    });
    return out;
  }
  function gameName(g) { return g === "rhythm" ? "Rhythm throw: tap the beat" : g === "aim" ? "Aimed throw: lock the lines" : "Timing throw: stop in the gold"; }
  function optLabel(o) {
    if (o.k === "patch") return "Wild swarm";
    if (o.k === "event") return "Mystery";
    return (W.NODES[o.k] || {}).name || o.k;
  }
  function optText(o) {
    if (o.k === "patch") return "A wild creature for everyone at once. Likely " + typeInfo(o.t).name + ".";
    var n = W.NODES[o.k] || {};
    if (n.risk) return n.risk + " · " + n.reward;
    return n.text || "";
  }
  function relicBadges() {
    var rel = (S && S.rel) || [];
    if (!rel.length) return "";
    return '<div class="tv-relics">' + rel.map(function (id) {
      var r = (W.RELICS && W.RELICS[id]) || { name: id };
      return '<span class="tv-relic">' + esc(r.name) + "</span>";
    }).join("") + "</div>";
  }
  function trailMapHtml() {
    if (!S || !S.map) return "";
    var halls = [];
    S.map.fl.forEach(function (fl, i) {
      if (fl.h) halls.push({ n: fl.h, i: i, done: i < S.map.f, now: i === S.map.f || (S.map.f < i && S.win + 1 === fl.h) });
    });
    var path = halls.map(function (h, idx) {
      var info = hallInfo(h.n);
      var cls = h.i < S.map.f ? " is-done" : (S.win || 0) + 1 === h.n ? " is-now" : "";
      return (idx ? '<span class="tv-trail-link' + (h.i <= S.map.f ? " is-lit" : "") + '"></span>' : "") +
        '<span class="tv-trail-hall' + cls + '"><b>' + esc(h.n) + "</b><small>" + esc(info.name) + "</small></span>";
    }).join("");
    return '<div class="tv-trail"><p class="tv-kicker">Trail Map · Hall 1 to Wild Crown</p><div class="tv-trail-path">' + path + "</div>" + relicBadges() + "</div>";
  }
  function intentText(it) {
    if (!it) return "";
    var tgt = it.u ? "<b>" + esc(nameOf(it.u)) + "</b>" + (it.u2 ? " and <b>" + esc(nameOf(it.u2)) + "</b>" : "") : "";
    var hi = it.hi ? " (high tide)" : "";
    var n = "<b>" + esc(it.n) + "</b>";
    switch (it.k) {
      case "swipe": return "Swipe at " + tgt + ": " + n + " damage" + hi;
      case "sweep": return "Sweep the whole team: " + n + " each" + hi;
      case "charge": return "Gathering power. Next turn: a <b>huge blast</b>!";
      case "blast": return "HUGE BLAST: " + n + " to everyone. Guard together!";
      case "thorns": return "Thorns: " + n + " to all. Strikers get pricked.";
      case "hex":
        var st = (E.STATUS_BY_TYPE || {})[it.t || (S.boss && S.boss.typ)] || "burn";
        return "Hex " + tgt + ": " + n + " damage and " + esc((E.STATUS_NAME || {})[st] || "a curse");
      case "mend": return "Mend itself for " + n;
      case "drain": return "Drain spirit: " + n + " to all";
      case "ward": return "<b>WARD UP!</b> Takes 70% less unless <b>2+ different types</b> strike. Pushes " + n + " to all";
      case "stampede": return "<b>STAMPEDE!</b> " + esc(it.need) + "+ of you must <b>Guard</b>, or it tramples everyone for " + n;
      case "shell": return "<b>SHELL UP!</b> " + esc(it.need) + "+ of you must <b>Strike</b> together to crack it";
      case "howl": return "<b>HOWL!</b> " + esc(it.need) + "+ of you must <b>Cheer</b>, or it hits everyone for " + n + " and sinks your spirit";
      case "pincer": return "<b>PINCER!</b> " + dot(it.u) + esc(nameOf(it.u)) + " and " + dot(it.u2) + esc(nameOf(it.u2)) + " must BOTH <b>Guard</b> (" + n + " each if not)";
      case "crown":
        var cs = (W.CROWN || [])[it.step - 1] || {};
        return "<b>CROWN FINALE " + esc(it.step) + "/3 · " + esc(cs.name) + "!</b> " + esc(it.need) + "+ of you must <b>" + esc(it.act === "cheer" ? "Cheer" : it.act === "guard" ? "Guard" : "Strike") + "</b>" + (it.step === 2 ? ", or the Crown Quake hits everyone for " + n : it.step === 3 ? " together to break the crown" : " to max out team spirit") + ". <b>Spirits count!</b>";
      case "grab": return "<b>GRAB!</b> It reaches for " + dot(it.u) + "<b>" + esc(nameOf(it.u)) + "</b>'s creature. <b>Guard</b> to slip free!";
      default: return "";
    }
  }
  function intentFull(it) {
    var t = intentText(it);
    if (it && it.nt) t += (t ? " " : "") + (it.mir ? "<b>Then it turns</b> " + typBadge(it.nt) + " to resist your best hitter. <b>Swap!</b>" : "Then it turns " + typBadge(it.nt) + ".");
    return t;
  }
  function spiritsList() {
    return presentIds().filter(function (pid) {
      var t = S.P[pid] && S.P[pid].team;
      if (!t || !t.length) return false;
      for (var i = 0; i < t.length; i++) if (t[i].hp > 0) return false;
      return true;
    });
  }
  /* ---------- v5d team album: meta progress across runs, kept on this TV ---------- */
  var ALBUM_KEY = "gn-halls-album-v1";
  var HOF_KEY = "gn-halls-hof-v1";
  function hofRead() {
    var h = null;
    try { h = JSON.parse(localStorage.getItem(HOF_KEY) || "null"); } catch (e) { h = null; }
    return E.emptyHof ? Object.assign(E.emptyHof(), h || {}) : (h || { seen: {}, rare: {}, bestKo: null, bestTurns: null, bestCombo: 0, bestBurst: 0 });
  }
  var hof = hofRead();
  var hofNotes = [];
  var TITLES = [[0, "Trail Rookies"], [8, "Patch Rangers"], [16, "Hall Breakers"], [26, "Veterans"], [36, "Wild Wardens"], [46, "Champions"], [58, "Collectors"]];
  function albumRead() {
    var a = null;
    try { a = JSON.parse(localStorage.getItem(ALBUM_KEY) || "null"); } catch (e) { a = null; }
    if (!a || typeof a !== "object") a = {};
    a.c = a.c && typeof a.c === "object" ? a.c : {};
    a.fr = a.fr && typeof a.fr === "object" ? a.fr : {};
    a.k = a.k && typeof a.k === "object" ? a.k : {};
    a.cr = a.cr || 0; a.r = a.r || 0; a.w = a.w || 0;
    a.done = a.done && a.done.length ? a.done : [];
    return a;
  }
  var album = albumRead();
  var albumSig = "";
  function albumCount() { var n = 0; for (var k in album.c) if (album.c.hasOwnProperty(k) && creature(k)) n++; return n; }
  function albumTitle(n) {
    var t = TITLES[0], nx = null;
    for (var i = 0; i < TITLES.length; i++) { if (n >= TITLES[i][0]) t = TITLES[i]; else if (!nx) nx = TITLES[i]; }
    if (n >= (W.CREATURES || []).length && n > 0) return { name: "Legends of the Wild", next: null };
    return { name: t[1], next: nx };
  }
  function runKey() { return code + ":" + (S.runs || 0) + ":" + (S.t0 || 0); }
  function albumSync() {
    if (!S) return;
    var sig = S.stage + "|" + S.a + "|" + code;
    if (sig === albumSig) return;
    albumSig = sig;
    var rk = runKey(), ch = false;
    var dex = S.dex || {};
    for (var id in dex) if (dex.hasOwnProperty(id) && dex[id] >= 2 && !album.c[id] && creature(id)) { album.c[id] = 1; album.fr[id] = rk; ch = true; }
    (S.order || []).forEach(function (pid) {
      var t = (S.P[pid] && S.P[pid].team) || [];
      t.forEach(function (c) { if (c.sh && album.c[c.id] !== 2 && creature(c.id)) { album.c[c.id] = 2; ch = true; } });
    });
    if (S.stage === "hallwin" && S.hw && S.hw.n) {
      var hk = rk + ":" + S.hw.n;
      if (album.done.indexOf(hk) === -1) { album.done.push(hk); album.k[S.hw.n] = (album.k[S.hw.n] || 0) + 1; ch = true; }
    }
    if (S.stage === "victory" || S.stage === "defeat") {
      var ek = rk + ":end";
      if (album.done.indexOf(ek) === -1) {
        album.done.push(ek); album.r++;
        if (S.stage === "victory") album.w++;
        if (S.stage === "victory" && S.crown) album.cr++;
        ch = true;
        if (E.mergeHof) {
          hof = E.mergeHof(hof, {
            win: S.stage === "victory", crown: !!S.crown, dex: S.dex || {},
            kos: (S.recap && S.recap.kos) || 0, turns: S.turns || 0,
            comboBest: S.comboBest || S.ecs || 0, tbs: S.tbs || 0
          });
          hofNotes = hof.notes || [];
          try { localStorage.setItem(HOF_KEY, JSON.stringify(hof)); } catch (e2) {}
        }
      }
    }
    if (album.done.length > 80) album.done = album.done.slice(-60);
    if (ch) { try { localStorage.setItem(ALBUM_KEY, JSON.stringify(album)); } catch (e) {} }
  }
  function albumNew() {
    var rk = runKey(), out = [];
    for (var id in album.fr) if (album.fr.hasOwnProperty(id) && album.fr[id] === rk && creature(id)) out.push(creature(id).name);
    return out;
  }
  function albumDots() {
    return (W.CREATURES || []).map(function (c) {
      var got = album.c[c.id];
      return '<span class="tv-adot' + (got ? " is-" + esc(c.typ) : "") + (got === 2 ? " is-sh" : "") + '"></span>';
    }).join("");
  }
  var albumPaint = "";
  function paintAlbum() {
    var box = els["tv-album"];
    if (!box) return;
    var n = albumCount(), tot = (W.CREATURES || []).length, t = albumTitle(n);
    var sig = n + "|" + album.cr + "|" + album.r + "|" + JSON.stringify(album.c).length;
    if (sig === albumPaint) return;
    albumPaint = sig;
    box.innerHTML = '<p class="tv-kicker">Creature Log</p>' +
      '<p class="tv-album-t"><b>' + esc(n) + "</b> / " + esc(tot) + ' found · <span class="tv-album-rank">' + esc(t.name) + "</span></p>" +
      '<div class="tv-adots">' + albumDots() + "</div>" +
      '<p class="tv-album-s">' + ico("crown") + esc(album.cr) + " · " + ico("clock") + esc(album.r) + (t.next ? " · next " + esc(t.next[0]) : "") + "</p>" +
      '<button type="button" class="tv-btn tv-focus tv-album-open" id="tv-album-open">Open log</button>';
  }
  function openAlbum(on) {
    var o = els["tv-album-full"];
    if (!o) return;
    if (!on) { o.hidden = true; o.innerHTML = ""; var b = $("tv-album-open"); if (b) b.focus(); return; }
    var n = albumCount(), t = albumTitle(n);
    var keepers = (W.HALLS || []).map(function (h) { var k = album.k[h.n] || 0; return '<span class="tv-akeep' + (k ? " is-done" : "") + '">' + esc(h.keeper) + (k ? " ×" + esc(k) : "") + "</span>"; }).join("");
    var cards = (W.CREATURES || []).map(function (c) {
      var got = album.c[c.id];
      var pe = got && W.personaOf ? (W.PERSONAS[W.personaOf(c.id)] || {}).name : "";
      var tag = got === 2 ? "<small>Rare</small>" : (c.from && got ? "<small>Evolved</small>" : (pe ? "<small>" + esc(pe) + "</small>" : ""));
      return '<span class="tv-acard' + (got ? " is-" + esc(c.typ) : "") + (got === 2 ? " is-sh" : "") + (c.from && got ? " is-rise" : "") + '">' + (got ? esc(c.name) + tag : "???") + "</span>";
    }).join("");
    var seenN = 0, rareN = 0;
    Object.keys(hof.seen || {}).forEach(function (id) { if (creature(id)) seenN++; });
    Object.keys(hof.rare || {}).forEach(function (id) { if (creature(id)) rareN++; });
    var totC = (W.CREATURES || []).length;
    o.innerHTML = '<div class="tv-album-box"><p class="tv-kicker">Group Hall of Fame · saved on this TV</p>' +
      '<div class="tv-hof-tabs"><button type="button" class="tv-btn tv-focus is-on" id="tv-hof-dex">Bestiary</button><button type="button" class="tv-btn tv-focus" id="tv-hof-rec">Hall of Fame</button></div>' +
      '<div id="tv-hof-dex-pane"><h1 class="tv-title">' + esc(t.name) + '</h1><p class="tv-lede">' + esc(n) + " of " + esc(totC) + " caught · " + esc(seenN) + " / " + esc(totC) + " discovered · " + esc(rareN) + " rare variants · " + esc(album.cr) + " Wild Crown" + (album.cr === 1 ? "" : "s") + "</p>" +
      '<p class="tv-akeeps">' + keepers + '</p><div class="tv-acards">' + cards + "</div></div>" +
      '<div id="tv-hof-rec-pane" hidden><h1 class="tv-title">Hall of Fame</h1><div class="tv-hof-grid">' +
      '<p><b>Cleanest Wild Crown</b><span>' + (hof.bestKo == null ? "—" : esc(hof.bestKo) + " KOs") + "</span></p>" +
      '<p><b>Fastest win</b><span>' + (hof.bestTurns == null ? "—" : esc(hof.bestTurns) + " turns") + "</span></p>" +
      '<p><b>Highest combo streak</b><span>' + esc(hof.bestCombo || 0) + "</span></p>" +
      '<p><b>Most Team Bursts</b><span>' + esc(hof.bestBurst || 0) + "</span></p>" +
      '<p><b>Wins</b><span>' + esc(hof.wins || album.w || 0) + " / " + esc(hof.runs || album.r || 0) + "</span></p>" +
      "</div></div>" +
      '<button type="button" class="tv-btn tv-gold tv-focus" id="tv-album-close">Close log</button></div>';
    o.hidden = false;
    var cb = $("tv-album-close");
    if (cb) { cb.addEventListener("click", function () { openAlbum(false); }); cb.focus(); }
    var dexBtn = $("tv-hof-dex"), recBtn = $("tv-hof-rec");
    function showHof(rec) {
      var d = $("tv-hof-dex-pane"), r = $("tv-hof-rec-pane");
      if (d) d.hidden = !!rec;
      if (r) r.hidden = !rec;
      if (dexBtn) dexBtn.className = "tv-btn tv-focus" + (rec ? "" : " is-on");
      if (recBtn) recBtn.className = "tv-btn tv-focus" + (rec ? " is-on" : "");
    }
    if (dexBtn) dexBtn.addEventListener("click", function () { showHof(false); });
    if (recBtn) recBtn.addEventListener("click", function () { showHof(true); });
  }
  function route() {
    if (!S || !S.map) return "";
    var out = "";
    S.map.fl.forEach(function (fl, i) {
      var cls = i < S.map.f ? " is-done" : i === S.map.f ? " is-now" : "";
      if (fl.h) {
        var h = hallInfo(fl.h);
        out += '<li class="tv-rt is-hall' + cls + '"><span class="tv-rt-ico is-hall">' + (W.nodeIcon ? W.nodeIcon("hall") : "") + '</span><span class="tv-rt-name">' + esc(fl.h) + "</span></li>";
      } else {
        var ch = fl.p >= 0 ? fl.o[fl.p] : null;
        var hs = !ch && fl.o.some(function (o) { return o.k === "sight"; });
        out += '<li class="tv-rt' + cls + (hs ? " has-sight" : "") + '"><span class="tv-rt-ico">' + (ch && W.nodeIcon ? W.nodeIcon(ch.k) : hs && W.nodeIcon ? W.nodeIcon("sight") : '<span class="tv-rt-q">?</span>') + "</span>" + (i === S.map.f ? '<span class="tv-rt-you">' + ico("team") + "</span>" : "") + "</li>";
      }
    });
    return '<ol class="tv-route">' + out + "</ol>";
  }
  function nextHall() {
    if (!S || !S.map) return null;
    for (var i = S.map.f; i < S.map.fl.length; i++) if (S.map.fl[i].h) return hallInfo(S.map.fl[i].h);
    return null;
  }
  function voters(idx, kind) {
    var ins = inputsNow();
    var names = [];
    Object.keys(ins).forEach(function (pid) { if (ins[pid].k === kind && String(ins[pid].v) === String(idx)) names.push(nameOf(pid)); });
    return names;
  }
  function voterIds(idx, kind) {
    var ins = inputsNow(), out = [];
    presentIds().forEach(function (pid) { if (ins[pid] && ins[pid].k === kind && String(ins[pid].v) === String(idx)) out.push(pid); });
    return out;
  }
  var OPT_TAG = { grove: "Heal all", trader: "Shop", event: "?", sight: "Rare!", camp: "Heal + Burst", patch: "Catch", hunt: "Rare catch", relic: "Run relic", ambush: "XP + relic" };
  function optTag(o) { return OPT_TAG[o.k] || ""; }
  function readyLine(kind) {
    var ins = inputsNow();
    var pres = presentIds();
    var n = 0;
    var chips = pres.map(function (pid) {
      var done = ins[pid] && ins[pid].k === kind && (kind !== "vote" || typeof ins[pid].q === "number" || S.stage !== "camp");
      if (done) n++;
      return '<span class="tv-rchip' + (done ? " is-done" : "") + '">' + dot(pid) + esc(nameOf(pid)) + (done ? " ready" : "") + "</span>";
    }).join("");
    return '<p class="tv-ready">' + (n >= pres.length && pres.length ? "Everyone's in!" : "Waiting on " + (pres.length - n) + " of " + pres.length) + '</p><p class="tv-ready-chips">' + chips + "</p>";
  }
  function sayBubble(who, text, mini) {
    if (!text) return "";
    return '<div class="tv-say' + (mini ? " is-mini" : "") + '"><span class="tv-say-who">' + esc(who) + '</span><span class="tv-say-t">“' + esc(text) + '”</span></div>';
  }
  function goalsBlock(goals, title) {
    if (!goals || !goals.length) return "";
    return '<div class="tv-goals-b"><p class="tv-kicker">' + esc(title || "Room goals") + "</p>" + goals.map(function (g) {
      return '<p class="tv-goal' + (g.done ? " is-done" : "") + '">' + (g.done ? "Done: " : "") + esc(g.txt) + "</p>";
    }).join("") + "</div>";
  }
  function featLine() {
    var f = S && S.feat ? creature(S.feat) : (W.featured ? W.featured(serverNow()) : null);
    if (!f) return "";
    return '<div class="tv-feat"><span class="tv-feat-art">' + art(f.id, { still: true }) + '</span><span><b>Featured: ' + esc(f.name) + "</b><br>Halfway up · catch it!</span></div>";
  }
  function presentIds() {
    var on = halls().on || {};
    return ((S && S.order) || []).filter(function (pid) { return S.P[pid] && room.players && room.players[pid] && on[pid] !== false; });
  }
  function liveStage() {
    var h = halls();
    if (forcedLobby || h.stage === "lobby") return "lobby";
    return S ? S.stage : (h.stage || "lobby");
  }
  function activePlayerCount() {
    var rows = playerRows(room && room.players);
    var n = 0;
    for (var i = 0; i < rows.length; i++) if (rows[i].on) n++;
    return n;
  }
  function hideEmptyOverlay() {
    emptyShown = false;
    emptySince = 0;
    if (emptyTimer) { clearTimeout(emptyTimer); emptyTimer = 0; }
    var el = $("tv-empty");
    if (el) el.hidden = true;
  }
  function showEmptyOverlay() {
    var host = document.querySelector(".tv-safe") || document.body;
    var el = $("tv-empty");
    if (!el) {
      el = document.createElement("div");
      el.id = "tv-empty";
      el.className = "tv-empty";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-label", "All players left");
      el.innerHTML = '<div class="tv-empty-card"><p class="tv-kicker">Paused</p><h1 class="tv-title">All players left</h1><p class="tv-lede">The phones left this run. Return to the lobby, or wait if someone is coming back.</p><button type="button" class="tv-btn tv-gold tv-focus" id="tv-empty-lobby">Return to Lobby</button></div>';
      host.appendChild(el);
      var btn = $("tv-empty-lobby");
      if (btn) btn.addEventListener("click", returnToLobby);
    }
    el.hidden = false;
    emptyShown = true;
    var go = $("tv-empty-lobby");
    if (go) try { go.focus(); } catch (e) {}
  }
  function returnToLobby() {
    hideEmptyOverlay();
    forcedLobby = true;
    if (!roomRef) return;
    roomRef.child("halls/stage").set("lobby").catch(function () { forcedLobby = false; });
    viewKey = "";
    viewHtml = "";
    render();
  }
  function watchEmptyParty(stage) {
    var mid = stage && stage !== "lobby" && stage !== "victory" && stage !== "defeat";
    if (!mid || activePlayerCount() > 0) {
      hideEmptyOverlay();
      return;
    }
    if (!emptySince) emptySince = Date.now();
    if (Date.now() - emptySince >= EMPTY_GRACE) {
      showEmptyOverlay();
      return;
    }
    if (!emptyTimer) {
      emptyTimer = setTimeout(function () {
        emptyTimer = 0;
        watchEmptyParty(liveStage());
      }, EMPTY_GRACE - (Date.now() - emptySince) + 20);
    }
  }

  /* ---------- views ---------- */
  function colorOf(pid) {
    var p = S && S.P && S.P[pid];
    var list = W.COLORS || [];
    return p && list[p.col] ? list[p.col].hex : "#f2c14a";
  }
  function dot(pid) { return '<span class="tv-dot" style="background:' + colorOf(pid) + '"></span>'; }
  function modLine() {
    var m = S && S.mod && W.mod ? W.mod(S.mod) : null;
    if (!m || !m.name) return "";
    return '<div class="tv-mod"><p class="tv-mod-k">' + (S.day ? "Daily " + esc(S.day) + " · " : "") + esc(m.name) + '</p><p class="tv-mod-t">' + esc(m.text) + "</p></div>";
  }
  /* ---------- v5: live toss lanes, reveal, team moves ---------- */
  function revealMs() { return (S && S.rv) || 2600; }
  function revealPending() { return !!(S && S.stage === "result" && S.slow && typeof S.rt === "number" && serverNow() < S.rt + revealMs()); }
  function grade(q) { return q >= 90 ? "PERFECT" : q >= 60 ? "Nice" : q >= 30 ? "OK" : "Miss"; }
  /* The phone's meter is deterministic (round start + per-player phase), so
     the TV runs the same puck as a CSS animation: no per-frame JS, no writes. */
  function lane(pid, g, inp) {
    if (inp && inp.k === "toss" && g === "shy" && inp.q === 0) return '<div class="tv-lane is-locked is-spook"><span class="tv-lane-q">TOO SOON!</span></div>';
    if (inp && inp.k === "toss" && g === "net") {
      var nq = typeof inp.q === "number" ? inp.q : 0;
      return '<div class="tv-lane is-locked is-net' + (nq >= 50 ? " is-good" : "") + '"><span class="tv-net-fill" style="width:' + Math.max(0, Math.min(100, nq)) + '%"></span><span class="tv-lane-q">held ' + esc(nq) + "%</span></div>";
    }
    if (inp && inp.k === "toss") {
      var q = typeof inp.q === "number" ? inp.q : 0;
      return '<div class="tv-lane is-locked' + (q >= 90 ? " is-perfect" : q >= 60 ? " is-good" : "") + '"><span class="tv-lane-q">' + grade(q) + " " + esc(q) + "</span></div>";
    }
    if (g === "net") return '<div class="tv-lane is-net"><span class="tv-lane-t">Holding</span></div>';
    if (g === "shy") return '<div class="tv-lane is-shy"><span class="tv-lane-t">Stay still</span></div>';
    if (g === "rhythm") return '<div class="tv-lane is-drum"><span class="tv-pulse"></span><span class="tv-lane-t">Drumming</span></div>';
    if (g === "aim") return '<div class="tv-lane is-aim"><span class="tv-sweep"></span><span class="tv-lane-t">Aiming</span></div>';
    var ph = E.meterPhase ? E.meterPhase(pid) : 0;
    var el = serverNow() - ((S.tc || serverNow()) + ph);
    var e = ((el % 2600) + 2600) % 2600;
    var d = "-" + e + "ms";
    return '<div class="tv-lane" data-pid="' + esc(pid) + '"><span class="tv-lane-gold"></span><span class="tv-run" style="-webkit-animation-delay:' + d + ";animation-delay:" + d + '"><span class="tv-puck" style="background:' + colorOf(pid) + '"></span></span></div>';
  }
  /* v5e "Will it hold?": three escalating wobbles with dead-still pauses, timed off the server's reveal
     start (S.rt) so the TV and the thrower's phone count "one... two... three" together. */
  function holdBeat() { return Math.max(150, Math.round(revealMs() / 3.4)); }
  function holdSync(k) {
    var beat = holdBeat(), off = Math.max(0, serverNow() - (S.rt || serverNow()));
    var dur = k == null ? beat * 3 : beat * 3, del = (k == null ? 0 : k * beat) - off;
    return ' style="-webkit-animation-duration:' + dur + "ms;animation-duration:" + dur + "ms;-webkit-animation-delay:" + del + "ms;animation-delay:" + del + 'ms"';
  }
  var holdTicked = "";
  function holdTicks() {
    var hk = code + ":" + S.a;
    if (holdTicked === hk) return;
    holdTicked = hk;
    var beat = holdBeat();
    for (var k = 0; k < 3; k++) (function (k) {
      var at = S.rt + k * beat + Math.round(beat * 0.25), d = at - serverNow();
      if (d > -40) setTimeout(function () { if (revealPending()) tone([660 * Math.pow(2, k / 6)], 70, "square", 0.04); }, Math.max(0, d));
    })(k);
  }
  function viewHold() {
    holdTicks();
    var list = [];
    if (S.sres) list.push(S.sres);
    else (S.order || []).forEach(function (pid) { var o = S.res && S.res[pid]; if (o && o.q > 0 && ((creature(o.id) || {}).rarity >= 2 || o.sh)) list.push(o); });
    var cards = list.slice(0, 3).map(function (o) {
      var ci = creature(o.id) || { name: "?", typ: "ember" };
      return '<div class="tv-hold-c is-' + esc(ci.typ) + '"><span class="tv-hold-art">' + art(o.id, { shimmer: !!o.sh, still: true }) + '</span><span class="tv-hold-charm"' + holdSync() + '></span>' +
        '<span class="tv-knots"><i' + holdSync(0) + '></i><i' + holdSync(1) + '></i><i' + holdSync(2) + '></i></span><p class="tv-swc-n">' + esc(ci.name) + "</p></div>";
    }).join("");
    return '<div class="tv-center tv-hold"><p class="tv-kicker">' + (S.sres ? "It's in the air" : "Rare throw") + '</p><h1 class="tv-title">Catching…</h1><div class="tv-hold-row">' + cards + "</div></div>";
  }
  function viewOpen() {
    var rounds = S.order.length <= 2 ? 3 : 2;
    if (S.mod === "swarm") rounds++;
    if (S.cfg && S.cfg.m === "first") rounds = S.order.length <= 1 ? 3 : 2;
    var first = (S.runs || 1) === 1 || (S.cfg && S.cfg.m === "first");
    var edge = '<div class="tv-goals-b tv-edge"><p class="tv-goal">' + typBadge("ember") + " › " + typBadge("bramble") + " › " + typBadge("brine") + " › " + typBadge("ember") + '</p><p class="tv-goal">' + typBadge("glimmer") + " ‹›  " + typBadge("gloam") + "</p></div>";
    var how = first ? '<div class="tv-howto">' +
      '<div class="tv-how"><span class="tv-how-n">1</span><span class="tv-how-ico"><span class="tv-lantern"></span></span><b>Throw</b><span>Time your throw</span></div>' +
      '<div class="tv-how"><span class="tv-how-n">2</span><span class="tv-how-ico">' + (W.nodeIcon ? W.nodeIcon("patch") : "") + '</span><b>Vote</b><span>Pick the trail</span></div>' +
      '<div class="tv-how"><span class="tv-how-n">3</span><span class="tv-how-ico tv-how-trio">' + ico("sword") + ico("shield") + ico("star") + '</span><b>Team up</b><span>Beat the boss</span></div>' +
      "</div>" : "";
    return '<div class="tv-center' + (first ? " tv-open-first" : "") + '"><p class="tv-kicker">' + (S.cfg && S.cfg.m === "first" ? esc((W.FIRST || {}).name || "First Trail") + " · ~6 min" : "Run " + esc(S.runs || 1) + " · " + esc((W.DIFFS[S.cfg.d] || {}).name || "")) + "</p>" +
      '<h1 class="tv-title">' + (first ? "How to play" : "Into the wild") + '</h1><p class="tv-lede">' + ico("bolt") + "Swarm! " + rounds + " round" + (rounds === 1 ? "" : "s") + " · grab your phones</p>" +
      how + '<div class="tv-open-row">' + goalsBlock(S.goals, "Room goals") + (first ? edge : featLine()) + "</div>" + (first ? "" : modLine()) + "</div>";
  }
  function viewCatch() {
    var ins = inputsNow();
    if (S.sight) {
      var w = S.sight;
      var info = creature(w.id) || { name: "?", typ: "ember", rarity: 2, blurb: "" };
      var tossed = presentIds().map(function (pid) {
        var done = ins[pid] && ins[pid].k === "toss";
        return '<span class="tv-tosser' + (done ? " is-done" : "") + '">' + dot(pid) + esc(nameOf(pid)) + (done ? " ready" : "") + "</span>";
      }).join("");
      var featNow = S.cr && S.cr.why === "victory" && w.id === S.feat;
      var enc = w.k ? (W.ENCOUNTERS || {})[w.k] : null;
      var shy = "";
      if (w.k === "shy") {
        var wait = Math.max(0, ((S.tc || serverNow()) + (w.at || 3000)) - serverNow());
        var dl = (wait / 1000).toFixed(2) + "s";
        shy = '<div class="tv-shy"><span class="tv-shy-hush" style="-webkit-animation-delay:' + dl + ";animation-delay:" + dl + '">SHHH… stay still</span><span class="tv-shy-now" style="-webkit-animation-delay:' + dl + ";animation-delay:" + dl + '">NOW! THROW!</span></div>';
      }
      return '<div class="tv-spot tv-sight is-' + esc(info.typ) + (w.sh ? " is-shimmer" : "") + '">' +
        '<div class="tv-spot-art"><span class="tv-anim">' + art(w.id, { shimmer: !!w.sh }) + '</span><span class="tv-charm-idle"></span></div>' +
        '<div class="tv-spot-info"><p class="tv-kicker tv-sight-k' + (enc ? " is-" + esc(w.k) : "") + '">' + (enc ? esc(enc.name) : featNow ? "This week's featured!" : info.rarity >= 3 ? "A Legendary!" : "Rare sighting!") + "</p>" +
        '<p class="tv-big-name">' + esc(info.name) + "</p>" + typBadge(info.typ) + '<span class="tv-rar r' + Math.min(2, info.rarity) + '">' + (info.rarity >= 3 ? "Legendary" : rarityWord(info.rarity)) + '</span><span class="tv-lv">Lv ' + esc(w.lv || 1) + "</span>" +
        '<p class="tv-turn">' + (enc ? esc(enc.text) : ico("bolt") + "Everyone throw!") + "</p>" + shy +
        '<p class="tv-tossers">' + tossed + "</p>" + '<div class="tv-lanes">' + presentIds().slice(0, 6).map(function (pid) {
          return '<div class="tv-lane-row"><span class="tv-lane-n">' + dot(pid) + esc(nameOf(pid)) + "</span>" + lane(pid, w.g, ins[pid]) + "</div>";
        }).join("") + "</div></div></div>";
    }
    var ids = (S.order || []).filter(function (pid) { return S.wm && S.wm[pid]; });
    var many = ids.length > 3;
    var nCls = " n" + Math.min(6, ids.length);
    var cards = ids.map(function (pid) {
      var w2 = S.wm[pid];
      var ci = creature(w2.id) || { name: "?", typ: "ember", rarity: 0 };
      var done = ins[pid] && ins[pid].k === "toss";
      return '<div class="tv-swc is-' + esc(ci.typ) + (w2.sh ? " is-shimmer" : "") + (done ? " is-done" : "") + '" style="border-color:' + colorOf(pid) + '">' +
        '<p class="tv-swc-p">' + dot(pid) + esc(nameOf(pid)) + "</p>" +
        '<div class="tv-swc-art"><span class="tv-anim">' + art(w2.id, { shimmer: !!w2.sh, still: many }) + "</span></div>" +
        '<p class="tv-swc-n">' + esc(ci.name) + "</p>" + '<p class="tv-swc-t">' + typBadge(ci.typ) + (ci.rarity ? '<span class="tv-rar r' + ci.rarity + '">' + (ci.rarity >= 2 ? "RARE" : "UNCOMMON") + "</span>" : "") + "</p>" +
        (done ? '<span class="tv-toss-fly"><span class="tv-lantern"></span></span>' : "") + lane(pid, w2.g, ins[pid]) + "</div>";
    }).join("");
    var freed = S.cr && S.cr.why === "victory";
    var nk = freed && S.cr.nk ? hallInfo(S.cr.nk) : null;
    var title = freed ? "Freed!" + (nk && S.cr.b ? " " + typBadge(S.cr.b) + " " + ico("sword") + esc(nk.keeper) : "") : ids.length > 1 ? ico("bolt") + "Swarm! Everyone throw" : ico("bolt") + "Throw!";
    return '<p class="tv-map-lede tv-swarm-title' + (ids.length > 4 ? " is-crowd" : "") + '">' + title + "</p>" +
      '<div class="tv-swarm' + nCls + (many ? " is-many" : "") + (ids.length > 4 ? " is-crowd" : "") + '">' + cards + "</div>";
  }
  function catchBanter(id, salt) {
    if (!W.banter || !id) return "";
    var h = 0, k = String(salt || "") + (S.a || 0);
    for (var i = 0; i < k.length; i++) h = (h * 17 + k.charCodeAt(i)) % 997;
    var b = W.banter(id, "cat", (h % 100) / 100);
    var pe = (W.PERSONAS || {})[b.pe] || {};
    return '<p class="tv-cbt"><span class="tv-cbt-pe">' + esc(pe.name || "") + "</span> “" + esc(b.txt) + "”</p>";
  }
  function viewResult() {
    if (revealPending()) return viewHold();
    if (S.sres) {
      var r = S.sres;
      var info = creature(r.id) || { name: "It", typ: "ember", rarity: 0 };
      var as = (r.as || []).map(function (pid) { return dot(pid) + esc(nameOf(pid)); }).join(", ");
      if (r.k === "net" || r.k === "pair") {
        var got = (r.got || []).map(function (pid) { return '<span class="tv-rchip is-done">' + dot(pid) + esc(nameOf(pid)) + "</span>"; }).join("");
        var sub = r.k === "net" ? ico("team") + esc((r.as || []).length) + "/" + esc(r.n) + " held · " + esc(r.ch) + "%" :
          r.u2 ? "Pair: " + dot(r.u) + esc(nameOf(r.u)) + " " + esc(r.q) + " + " + dot(r.u2) + esc(nameOf(r.u2)) + " " + esc(r.q2) + " · " + esc(r.ch) + "%" : "";
        return '<div class="tv-spot is-' + esc(info.typ) + (r.sh ? " is-shimmer" : "") + (r.ok ? " is-caught" : " is-miss") + '">' +
          '<div class="tv-spot-art"><span class="tv-anim">' + art(r.id, { shimmer: !!r.sh }) + "</span>" + (r.ok ? '<span class="tv-sparkle"></span>' : "") + "</div>" +
          '<div class="tv-spot-info"><p class="tv-kicker">' + (r.ok ? (r.k === "net" ? "The net holds! " + esc(r.got.length) + " caught" : "Caught as a pair!") : "Slipped away") + "</p>" +
          '<p class="tv-big-name">' + esc(info.name) + "</p>" + typBadge(info.typ) +
          '<p class="tv-turn">' + esc(r.j) + "</p>" + (r.ok ? catchBanter(r.id, r.a) : "") + (got ? '<p class="tv-tossers">' + got + "</p>" : "") +
          (sub ? '<p class="tv-small-line">' + sub + "</p>" : "") + "</div></div>";
      }
      var spk = r.k === "shy" && r.sp && r.sp.length ? '<p class="tv-small-line">Too soon: ' + r.sp.map(function (pid) { return dot(pid) + esc(nameOf(pid)); }).join(", ") + "</p>" : "";
      return '<div class="tv-spot is-' + esc(info.typ) + (r.sh ? " is-shimmer" : "") + (r.ok ? " is-caught" : " is-miss") + '">' +
        '<div class="tv-spot-art"><span class="tv-anim">' + art(r.id, { shimmer: !!r.sh }) + "</span>" +
        (r.n ? '<span class="tv-charm-fly"></span>' : "") + (r.ok ? '<span class="tv-sparkle"></span>' : "") + "</div>" +
        '<div class="tv-spot-info"><p class="tv-kicker">' + (r.ok ? "Caught together" : "Slipped away") + "</p>" +
        '<p class="tv-big-name' + (catchFxA === S.a ? " hj-slamin" : "") + '">' + esc(info.name) + "</p>" + typBadge(info.typ) +
        '<p class="tv-turn">' + (r.ok ? dot(r.u) + "<b>" + esc(nameOf(r.u)) + "</b> catches it!" : esc(r.j)) + "</p>" +
        (r.ok ? catchBanter(r.id, r.u) : "") +
        (r.n && r.ch ? '<p class="tv-small-line">' + ico("target") + esc(r.q) + " · " + esc(r.ch) + "%" + (as ? " · " + as : "") + "</p>" : "") + spk + "</div></div>";
    }
    var res = S.res || {};
    var ids = (S.order || []).filter(function (pid) { return res[pid]; });
    var many = ids.length > 3;
    var cards = ids.map(function (pid) {
      var o = res[pid];
      var ci = creature(o.id) || { name: "?", typ: "ember" };
      return '<div class="tv-swc is-' + esc(ci.typ) + (o.sh ? " is-shimmer" : "") + (o.ok ? " is-caught" : " is-miss") + '" style="border-color:' + colorOf(pid) + '">' +
        '<p class="tv-swc-p">' + dot(pid) + esc(nameOf(pid)) + "</p>" +
        '<div class="tv-swc-art"><span class="tv-anim">' + art(o.id, { shimmer: !!o.sh, still: true }) + "</span>" + (o.ok ? '<span class="tv-swc-ok">OK</span><span class="tv-swc-lan"><span class="tv-lantern"></span></span>' : '<span class="tv-swc-no">MISS</span>') + "</div>" +
        '<p class="tv-swc-n">' + esc(ci.name) + "</p>" +
        '<p class="tv-swc-j' + (o.q >= 90 ? " is-perfect" : o.q >= 60 ? " is-good" : "") + '">' + (o.miss ? "—" : grade(o.q || 0) + " " + esc(o.q || 0)) + "</p></div>";
    }).join("");
    return '<p class="tv-map-lede tv-swarm-title' + (ids.length > 4 ? " is-crowd" : "") + '">' + ids.filter(function (pid) { return res[pid].ok; }).length + " / " + ids.length + " caught!</p>" +
      '<div class="tv-swarm n' + Math.min(6, ids.length) + (many ? " is-many" : "") + (ids.length > 4 ? " is-crowd" : "") + '">' + cards + "</div>";
  }
  function viewMap() {
    var fl = S.map.fl[S.map.f];
    var nh = nextHall();
    var html = trailMapHtml() + '<p class="tv-map-lede">' + ico("check") + "Vote the next stop" + (nh ? ' <span class="tv-map-next">then ' + esc(nh.name) + " " + typBadge(nh.typ) + "</span>" : "") + "</p><div class=\"tv-opts tv-opts-map tv-trail-opts\">";
    fl.o.forEach(function (o, i) {
      var vu = voterIds(i, "vote");
      html += '<div class="tv-opt tv-stop is-' + esc(o.k) + (o.k === "sight" || o.k === "hunt" ? " is-sight" : "") + (vu.length ? " has-votes" : "") + '"><span class="tv-opt-ico">' + (W.nodeIcon ? W.nodeIcon(o.k) : "") + "</span>" +
        '<p class="tv-opt-name">' + esc(optLabel(o)) + "</p>" + (o.k === "patch" ? typBadge(o.t) : '<p class="tv-opt-text">' + esc(optText(o)) + "</p>") +
        '<p class="tv-opt-votes"><b>' + vu.length + "</b> " + vu.map(function (pid) { return '<span class="tv-vdot" style="background:' + colorOf(pid) + '"></span>'; }).join("") + "</p></div>";
    });
    return html + "</div>";
  }
  function viewNode() {
    var n = S.node || {};
    if (n.k === "camp") return viewCampRes();
    var title = n.k === "grove" ? "Rest grove" : n.k === "trader" ? "The trader" : n.k === "event" ? "Mystery" : n.k === "sight" ? "Rare sighting" : n.k === "hunt" ? "Rare Hunt" : n.k === "camp" ? "Campfire Heal" : n.k === "relic" ? "Relic Shrine" : n.k === "ambush" ? "Risky Ambush" : "On the trail";
    return '<div class="tv-center"><span class="tv-node-big">' + (W.nodeIcon ? W.nodeIcon(n.k || "event") : "") + "</span>" +
      '<h1 class="tv-title">' + esc(title) + "</h1>" + (n.lines || []).map(function (l) { return '<p class="tv-lede tv-line-in">' + esc(l) + "</p>"; }).join("") + "</div>";
  }
  function viewCamp() {
    var c = S.camp || {};
    var g = null;
    (W.CAMP_GAMES || []).forEach(function (x) { if (x.id === c.g) g = x; });
    g = g || { name: "Camp Game", text: "" };
    return '<div class="tv-center tv-camp"><span class="tv-node-big">' + (W.nodeIcon ? W.nodeIcon("camp") : "") + "</span>" +
      '<p class="tv-kicker">Camp Game · everyone plays at once</p><h1 class="tv-title">' + esc(g.name) + "</h1>" +
      '<p class="tv-lede">' + esc(g.text) + (presentIds().length > 1 ? " Top score wins a Gold lure. Everyone who plays gets XP." : " Score 80+ for a Gold lure, 50+ for a Berry. You get XP either way.") + " The camp cart is open on your phones.</p></div>" + readyLine("vote");
  }
  function viewCampRes() {
    var r = S.cres || { rows: [] };
    var rows = r.rows || [];
    var podium = rows.map(function (row, i) {
      return '<div class="tv-pod' + (i === 0 && rows.length > 1 ? " is-first" : "") + '"><p class="tv-pod-n">' + (rows.length > 1 ? ["1st", "2nd", "3rd", "4th", "5th", "6th"][i] : "Score") + "</p>" +
        '<p class="tv-pod-p">' + dot(row.u) + esc(nameOf(row.u)) + '</p><p class="tv-pod-q">' + esc(row.q) + '</p><p class="tv-pod-pr">' +
        (row.pr === "gilded" ? "Gold lure" : row.pr === "berry" ? "Berry" : "+1 coin") + "</p></div>";
    }).join("");
    return '<div class="tv-center tv-camp tv-camp-res"><p class="tv-kicker">Camp Game results</p><h1 class="tv-title">' + esc(r.j || "") + '</h1><div class="tv-podium' + (rows.length > 4 ? " is-many" : "") + '">' + podium + "</div>" +
      ((S.node && S.node.lines) || []).slice(1, 3).map(function (l) { return '<p class="tv-small-line tv-line-in">' + esc(l) + "</p>"; }).join("") + "</div>";
  }
  function viewShop() {
    var html = route() + '<p class="tv-map-lede">The trader\'s cart. Everyone picks one thing on their phone, or skips.</p><div class="tv-opts">';
    ((S.node && S.node.items) || []).forEach(function (k) {
      var it = W.ITEMS[k] || { name: k, price: 0, text: "" };
      html += '<div class="tv-opt"><p class="tv-opt-name">' + esc(it.name) + '</p><p class="tv-price">' + esc(E.price ? E.price(S, k) : it.price) + ' coins</p><p class="tv-opt-text">' + esc(it.text) + "</p>" +
        '<p class="tv-opt-votes">' + esc(voters(k, "buy").join(", ")) + "</p></div>";
    });
    return html + "</div>" + readyLine("buy");
  }
  function viewEvent() {
    var ev = null;
    (W.EVENTS || []).forEach(function (e) { if (S.node && e.id === S.node.e) ev = e; });
    ev = ev || { title: "Something odd", text: "", opts: ["Yes", "No"] };
    var np = presentIds().length;
    var html = '<div class="tv-center"><span class="tv-node-big">' + (W.nodeIcon ? W.nodeIcon("event") : "") + '</span><h1 class="tv-title">' + esc(ev.title) + '</h1><p class="tv-lede">' + esc(ev.text) + "</p>" +
      (np > 1 && ev.id !== "tracks" ? '<p class="tv-small-line tv-agree">' + ico("team") + 'All agree: <b>+1c each</b></p>' : "") + '</div><div class="tv-opts' + (ev.opts.length > 2 ? " is-three" : "") + '">';
    ev.opts.forEach(function (o, i) {
      var v = voters(i, "vote");
      var all = np > 1 && v.length === np;
      html += '<div class="tv-opt' + (all ? " is-all" : "") + '"><p class="tv-opt-name">' + esc(o) + '</p><p class="tv-opt-votes">' + (v.length ? "<b>" + esc(v.length) + "</b> · " : "") + esc(v.join(", ")) + (all ? " · everyone!" : "") + "</p></div>";
    });
    return html + "</div>" + readyLine("vote");
  }
  /* ---------- v5f battle stage: keeper + team as big sprites on a hall backdrop, with a game HUD ---------- */
  var ICO = {
    sword: '<path d="M20 3h1v1l-9.5 9.5-1-1zM8.8 12.6l2.6 2.6-1.4 1.4-1-1L5 19.6 6.4 21l-2 1-2-2 1-2 1.4 1.4 4-4-1-1z" /><path d="M21 3l-10 10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    shield: '<path d="M12 2l8.5 3v6.2c0 5.2-3.6 9.1-8.5 10.8-4.9-1.7-8.5-5.6-8.5-10.8V5z"/>',
    star: '<path d="M12 1.8l3 6.6 7.2.7-5.4 4.8 1.6 7.1L12 17.3 5.6 21l1.6-7.1L1.8 9.1 9 8.4z"/>',
    heart: '<path d="M12 21.5l-1.5-1.3C5 15.4 1.8 12.4 1.8 8.6 1.8 5.5 4.3 3 7.4 3c1.8 0 3.5.8 4.6 2.2C13.1 3.8 14.8 3 16.6 3c3.1 0 5.6 2.5 5.6 5.6 0 3.8-3.2 6.8-8.7 11.6z"/>',
    clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.8"/><path d="M12 6.5V12l3.6 2.4" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
    key: '<circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="2.8"/><path d="M11.6 11.6L21 21M16.5 16.5l2.4-2.4M19 19l2.2-2.2" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
    bolt: '<path d="M13.5 1.5L3.5 14h7l-1.5 8.5L20.5 9.5h-7.2z"/>',
    ghost: '<path d="M12 2a8 8 0 0 0-8 8v12l2.7-2 2.6 2 2.7-2 2.7 2 2.6-2 2.7 2V10a8 8 0 0 0-8-8zM9 8.5a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zm6 0a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2z"/>',
    check: '<path d="M3.5 12.5l5.2 5.2L20.5 6" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>',
    target: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="12" r="3.4"/>',
    flower: '<circle cx="12" cy="5.5" r="4"/><circle cx="18.5" cy="12" r="4"/><circle cx="12" cy="18.5" r="4"/><circle cx="5.5" cy="12" r="4"/><circle cx="12" cy="12" r="3.2" fill="#ffd166"/>',
    zz: '<path d="M3 5h8l-8 9h8M13 11h8l-8 9h8" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
    crown: '<path d="M2.5 7l5 4.5L12 4l4.5 7.5 5-4.5-2 12.5h-15z"/>',
    team: '<circle cx="8" cy="8" r="3.8"/><circle cx="16.5" cy="8.5" r="3.3"/><path d="M1.5 20c0-4 3-6.6 6.5-6.6s6.5 2.6 6.5 6.6zM14.6 13.6c3.6-.4 7.9 1.6 7.9 6.4h-6.4"/>'
  };
  function ico(n, cls) { return '<span class="ic ic-' + n + (cls ? " " + cls : "") + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + (ICO[n] || "") + "</svg></span>"; }
  var HALL_TAG = { 1: "Thorns prick strikers", 2: "High tide · swaps type", 3: "Splits in two", 4: "Burns · grabs creatures", 5: "Drains spirit · shifts type", 6: "The raid · Crown Finale" };
  function actIco(a) { return a === "cheer" ? "star" : a === "guard" ? "shield" : "sword"; }
  function who(u) { return u ? '<span class="ar-who">' + dot(u) + esc(nameOf(u)) + "</span>" : ""; }
  /* One line, icons first. Keeps the key words the old telegraph used (GRAB, CROWN FINALE n/3, turns, Swap). */
  function intentShort(it) {
    if (!it) return "";
    var n = "<b>" + esc(it.n) + "</b>";
    var need = function (a) { return '<span class="ar-need">' + ico(actIco(a)) + "×" + esc(it.need) + "</span>"; };
    var s = "";
    switch (it.k) {
      case "swipe": s = "<b>SWIPE</b> " + ico("target") + who(it.u) + " " + n; break;
      case "sweep": s = "<b>SWEEP</b> " + ico("team") + n; break;
      case "charge": s = "<b>CHARGING</b> · blast next!"; break;
      case "blast": s = "<b>HUGE BLAST</b> " + ico("team") + n + " " + need("guard").replace("×" + esc(it.need), "!"); break;
      case "thorns": s = "<b>THORNS</b> " + ico("team") + n + " · " + ico("sword") + "strikers hurt"; break;
      case "hex":
        var st = (E.STATUS_BY_TYPE || {})[it.t || (S.boss && S.boss.typ)] || "burn";
        s = "<b>HEX</b> " + ico("target") + who(it.u) + " " + n + " + " + esc((E.STATUS_NAME || {})[st] || "curse"); break;
      case "mend": s = ico("heart") + "<b>REGEN</b> +" + n + " HP"; break;
      case "drain": s = "<b>DRAIN</b> " + ico("star") + n; break;
      case "ward": s = ico("shield") + "<b>WARD UP</b> · 2+ types"; break;
      case "stampede": s = "<b>STAMPEDE!</b> " + need("guard") + " or " + ico("team") + n; break;
      case "shell": s = "<b>SHELL UP!</b> " + need("strike"); break;
      case "howl": s = "<b>HOWL!</b> " + need("cheer") + " or " + ico("team") + n; break;
      case "pincer": s = "<b>PINCER!</b> " + who(it.u) + "+" + who(it.u2) + " " + ico("shield") + " · " + n; break;
      case "crown":
        var cs = (W.CROWN || [])[it.step - 1] || {};
        s = "<b>CROWN FINALE " + esc(it.step) + "/3</b> " + esc(cs.name) + " " + need(it.act); break;
      case "grab": s = "<b>GRAB!</b> " + ico("target") + who(it.u) + " " + ico("shield") + " escape"; break;
    }
    if (it.hi) s += " · tide";
    if (it.p2) s += ' · <b class="ar-p2">PHASE 2</b>';
    if (it.nt) s += " · " + (it.mir ? "turns " + typBadge(it.nt) + " <b>Swap!</b>" : "turns " + typBadge(it.nt));
    return s;
  }
  function mechBars(b) {
    var h = "";
    if (b.fin) {
      var steps = (W.CROWN || []).map(function (c, i) { var cls = b.fin > i + 1 ? " is-done" : b.fin === i + 1 ? " is-now" : ""; return '<span class="tv-crown-step' + cls + '">' + esc(c.name) + "</span>"; }).join("");
      h += '<div class="tv-mech is-crown">' + ico("crown") + '<span class="tv-crown-steps">' + steps + "</span>" + (b.fm ? '<span class="tv-mech-v">try ' + esc(b.fm + 1) + "</span>" : "") + "</div>";
    }
    var sp = spiritsList();
    if (sp.length && S.stage === "battle") h += '<div class="tv-mech is-spirits">' + ico("ghost") + '<span class="tv-spirits">' + sp.map(function (pid) { return '<span class="tv-spirit-chip">' + dot(pid) + esc(nameOf(pid)) + "</span>"; }).join("") + "</span>" + (sp.length >= 2 ? '<span class="tv-mech-v">chorus!</span>' : "") + "</div>";
    if (b.tw && b.tw.hp > 0) h += '<div class="tv-mech is-twin"><span class="tv-mech-n">' + esc(b.tw.n) + "</span>" + bar(b.tw.hp, b.tw.mx, "tv-twin-bar") + '<span class="tv-mech-v">pop first</span></div>';
    if (b.cap) {
      var left = Math.max(0, b.cap.need - b.cap.got);
      h += '<div class="tv-mech is-rescue"><span class="tv-mech-n">' + ico("heart") + who(b.cap.u) + "</span>" + bar(b.cap.got, b.cap.need, "tv-rescue-bar") + '<span class="tv-mech-v">' + esc(left) + " · " + ico("clock") + esc(b.cap.left) + "</span></div>";
    }
    return h;
  }
  /* v5g: open types. The room's matchup chart fills in as hits land
     (S.mu["ember>bramble"] = 1 strong, 0 even, -1 weak); unknown cells show "?". */
  function known(atk, def) {
    var m = S && S.mu, k = atk + ">" + def;
    return m && m.hasOwnProperty(k) ? m[k] : null;
  }
  function typeDot(typ, cls) {
    var t = typeInfo(typ);
    return '<span class="tv-tdot' + (cls ? " " + cls : "") + '" style="background:' + esc(t.color) + ";color:" + esc(t.ink) + '" title="' + esc(t.name) + '">' + (W.typeIcon ? W.typeIcon(typ) : "") + "</span>";
  }
  function chartLine() {
    var b = S.boss;
    if (!b) return "";
    var cells = "";
    (W.TYPE_ORDER || []).forEach(function (ty) {
      var k = known(ty, b.typ);
      cells += '<span class="tv-mu' + (k === 1 ? " is-strong" : k === -1 ? " is-weak" : k === 0 ? " is-even" : " is-unknown") + '">' + typeDot(ty) + "<i>" + (k === 1 ? "CRIT" : k === -1 ? "RESIST" : k === 0 ? "EVEN" : "?") + "</i></span>";
    });
    return '<p class="tv-chart">' + ico("sword") + '<span class="tv-mu-vs">vs</span>' + typeDot(b.typ, "is-def") + cells + "</p>";
  }
  function teamBox() {
    var it = S.boss && S.boss.intent;
    if (!it || !it.need) return "";
    var ins = inputsNow();
    var got = [];
    presentIds().forEach(function (pid) {
      var v = ins[pid];
      if (!v || v.k !== "act") return;
      var c = it.k === "crown" ? (it.act === "cheer" ? (v.v === "cheer" || v.v === "spirit" || v.v === "scheer") : it.act === "guard" ? (v.v === "guard" || v.v === "wisp") : (v.v === "strike" || v.v === "sig" || v.v === "bloom" || v.v === "sbreak" || (v.v === "spirit" && v.q >= 35))) :
        it.k === "stampede" && v.v === "wisp" ? true :
        it.k === "howl" ? (v.v === "cheer" || v.v === "spirit" || v.v === "scheer") : it.k === "pincer" ? (v.v === "guard" && (pid === it.u || pid === it.u2)) : it.act === "guard" ? v.v === "guard" : (v.v === "strike" || v.v === "sig" || v.v === "bloom");
      if (c) got.push(pid);
    });
    var met = got.length >= it.need;
    var act = it.k === "howl" || (it.k === "crown" && it.act === "cheer") ? "cheer" : it.k === "pincer" || it.act === "guard" ? "guard" : "strike";
    var word = act === "cheer" ? "Cheers" : it.k === "pincer" ? "Targets" : act === "guard" ? "Guards" : "Strikers";
    var pips = "";
    for (var i = 0; i < it.need; i++) pips += '<span class="ar-tpip' + (i < got.length ? " on" : "") + '">' + (got[i] ? dot(got[i]) : "") + "</span>";
    return '<div class="tv-teambox' + (met ? " is-met" : "") + '">' + ico(actIco(act)) + '<span class="tv-teambox-k">' + (it.tut ? "Practice" : it.k === "crown" ? "Crown finale" : "Team move") + "</span>" +
      '<span class="ar-tpips">' + pips + "</span><b>" + word + " " + esc(Math.min(got.length, 9)) + " / " + esc(it.need) + "</b>" + (met ? ico("check", "ar-met") : "") + "</div>";
  }
  function spiritMeter() {
    var spv = S.spirit || 0, sp = "";
    for (var j = 0; j < 6; j++) sp += '<span class="tv-sp' + (j < spv ? " on" : "") + (j === spv - 1 && spirited ? " is-new" : "") + '"></span>';
    return '<p class="tv-spirit' + (spv >= 5 ? " is-roar" : spv >= 3 ? " is-loud" : "") + '">' + ico("star") + sp + (spv >= 5 ? '<span class="tv-sp-word">ROAR</span>' : "") + "</p>";
  }
  function fxStrip(c) {
    if (!c || !c.fx) return "";
    var out = "", names = (typeof WILD_HALLS_ENGINE !== "undefined" && WILD_HALLS_ENGINE.STATUS_NAME) || {};
      ["burn", "blight", "lull", "soak", "snare", "daze", "hush"].forEach(function (k) {
      if (c.fx[k] > 0) out += '<span class="tv-fx is-' + k + '">' + esc(({ burn: "Burn", blight: "Poison", lull: "Sleep", soak: "Soak", snare: "Stun", daze: "Daze", hush: "Silence" })[k] || names[k] || k) + "</span>";
    });
    return out ? '<span class="tv-fxs">' + out + "</span>" : "";
  }
  function teamStage(mode) {
    var ins = inputsNow(), it = S.boss && S.boss.intent, c = mode === "clash" ? S.clash : null;
    var lead = mode === "clash" ? cueLead() : 0;
    var hitAt = {}, koU = {}, blU = {};
    if (c) {
      (c.hits || []).forEach(function (h, k) { if (h.u && h.d && hitAt[h.u] == null) hitAt[h.u] = k; });
      (c.lines || []).forEach(function (l) { if (l.t === "ko" && l.u) koU[l.u] = 1; if (l.t === "bloom" && l.u) blU[l.u] = 1; });
    }
    var allHit = c && c.taken > 0 && /^(sweep|blast|thorns|stampede|howl|drain|ward|crown)$/.test(c.k || "");
    var plan = mode === "battle" && E.comboPlan ? E.comboPlan(S, ins) : null, spU = {}, sbU = {};
    if (c) {
      (c.sp || []).forEach(function (x) { if (x.u) spU[x.u] = x; });
      (c.hits || []).forEach(function (h) { if (h.u && h.sb) sbU[h.u] = 1; });
    }
    var ids = presentIds();
    return '<div class="ar-team n' + ids.length + '">' + ids.map(function (pid, i) {
      var p = S.P[pid], team = p.team || [], lc = null;
      if (typeof p.lead === "number" && team[p.lead] && team[p.lead].hp > 0) lc = team[p.lead];
      if (!lc) { for (var j = 0; j < team.length; j++) if (team[j].hp > 0) { lc = team[j]; break; } }
      var ghost = !lc && team.length > 0;
      lc = lc || team[0];
      var v = ins[pid];
      var inn = mode === "battle" ? !!(v && v.k === "act") : mode === "intro" ? !!(v && v.k === "vote" && v.v === "ready") : false;
      var onLead = !!(lc && typeof p.lead === "number" && team[p.lead] === lc);
      var cls = "ar-mon" + (ghost ? " is-spirit" : "") + (inn ? " is-in" : "") + (onLead ? " is-lead" : "") + (it && mode === "battle" && (it.u === pid || it.u2 === pid) ? " is-target" : "") + (spU[pid] ? " is-assist" : "") + (sbU[pid] ? " is-boosted" : "");
      if (lc && lc.fx) {
        if (lc.fx.burn) cls += " is-burn";
        if (lc.fx.blight) cls += " is-poison";
        if (lc.fx.lull) cls += " is-sleep";
      }
      var badge = plan && inn ? intentBadge(plan.picks[pid], v, comboWith(plan, pid)) : "";
      var spTag = spU[pid] ? '<span class="ar-sp-tag">' + ico("ghost") + (spU[pid].k === "break" ? (spU[pid].g ? "BREAK -1 GUARD" : "SPIRIT BREAK") : "SPIRIT BOOST") + "</span>" : sbU[pid] ? '<span class="ar-sp-tag is-boost">+20%</span>' : "";
      var dl = "", anim = "";
      if (hitAt[pid] != null) { cls += " is-lunge"; dl = hitAt[pid] * 0.18 + lead; }
      else if (koU[pid] || allHit) { cls += " is-recoil"; dl = lead + 0.35; }
      if (dl !== "") anim = ' style="-webkit-animation-delay:' + dl + "s;animation-delay:" + dl + 's"';
      var bob = ' style="-webkit-animation-delay:-' + (i * 0.37) + "s;animation-delay:-" + (i * 0.37) + 's"';
      return '<div class="' + cls + '"' + anim + '><span class="ar-mon-art"' + bob + ">" + (lc && W.art ? W.art(lc.id, { bloom: !!lc.bl, shimmer: !!lc.sh }) : "") + "</span>" +
        (ghost ? ico("ghost", "ar-ghost") : "") + (koU[pid] ? '<span class="ar-ko">' + ico("zz") + "</span>" : "") + (blU[pid] ? '<span class="ar-bloom">' + ico("flower") + "</span>" : "") +
        (lc ? bar(lc.hp, lc.mx, "ar-mon-bar") : "") + fxStrip(lc) + '<span class="ar-mon-n">' + (lc && creature(lc.id) ? typeDot(creature(lc.id).typ, "is-mini") : dot(pid)) + '<span style="color:' + colorOf(pid) + '">' + esc(p.n) + "</span>" + (lc && lc.sh ? " RARE" : "") + "</span>" + (inn ? '<span class="ar-ok">' + ico("check") + "</span>" : "") + badge + spTag + "</div>";
    }).join("") + "</div>";
  }
  /* ---------- v8.2: live move intent badges + COMBO READY / LOCKED chip ---------- */
  var INTENT_WORD = { strike: "STRIKE", guard: "GUARD", cheer: "CHEER", heal: "HEAL", swap: "SWAP", burst: "TEAM BURST", spirit: "SPIRIT" };
  var INTENT_ICO = { strike: "sword", guard: "shield", cheer: "star", heal: "heart", swap: "team", burst: "team", spirit: "ghost" };
  function comboWith(plan, pid) {
    for (var i = 0; i < plan.combos.length; i++) if (plan.combos[i].a === pid || plan.combos[i].b === pid) return plan.combos[i];
    return null;
  }
  function intentBadge(pk, v, cmb) {
    if (!pk || !pk.k) return "";
    var k = pk.k, word = INTENT_WORD[k] || "", t = k === "strike" && pk.t ? typeInfo(pk.t) : null;
    if (k === "spirit") word = v && v.v === "sbreak" ? "SPIRIT BREAK" : v && (v.v === "scheer" || v.v === "cheer") ? "SPIRIT CHEER" : v && v.v === "wisp" ? "SPIRIT GUARD" : "SPIRIT";
    var icon = t && W.typeIcon ? '<span class="ar-intent-ico">' + W.typeIcon(pk.t) + "</span>" : ico(INTENT_ICO[k] || "check");
    return '<span class="ar-intent is-' + k + (cmb ? " is-combo" : "") + '"' + (t ? ' style="background:' + esc(t.color) + ";color:" + esc(t.ink) + '"' : "") + ">" + icon + "<b>" + esc(word) + "</b></span>";
  }
  function v8cfg() { return E.v8 ? E.v8() : (W.V8 || E.V8D || {}); }
  function comboBonusPct() {
    if (E.comboBonusPct) return E.comboBonusPct();
    return Math.round(((v8cfg().combo) || 0.3) * 100);
  }
  function staggerBonusPct() {
    if (E.staggerBonusPct) return E.staggerBonusPct();
    return Math.round((((v8cfg().stg) || 1.5) - 1) * 100);
  }
  function comboChip(plan) {
    var c = plan && plan.combos[0];
    if (!c) return "";
    function tn(ty) { return typeDot(ty, "is-mini") + "<i>" + esc(String(typeInfo(ty).name).toUpperCase()) + "</i>"; }
    var who = c.lk ? "" : ' <span class="tv-combo-who">' + (c.a && !(plan.picks[c.a] && plan.picks[c.a].k === "strike") ? dot(c.a) + esc(nameOf(c.a)) : c.b ? dot(c.b) + esc(nameOf(c.b)) : "") + " · Strike!</span>";
    return '<div class="tv-combo-live' + (c.lk ? " is-locked" : "") + '"><span class="tv-combo-k">' + (c.lk ? "LOCKED:" : "COMBO READY:") + "</span>" +
      (c.ta ? tn(c.ta) + '<span class="tv-combo-plus">+</span>' : "") + (c.tb ? tn(c.tb) : "") + '<span class="tv-combo-arrow">→</span><b class="tv-combo-n">' + esc(c.n) + '</b><span class="tv-combo-pct">+' + esc(plan.bonus || comboBonusPct()) + "%</span>" + who + "</div>";
  }
  function hpBar(b, mode) {
    var pct = b.mx ? Math.max(0, Math.min(100, Math.round((b.hp / b.mx) * 100))) : 0;
    var ghost = "";
    if (mode === "clash" && S.clash && S.clash.dmg > 0) {
      var pre = b.mx ? Math.max(pct, Math.min(100, Math.round(((b.hp + S.clash.dmg) / b.mx) * 100))) : pct;
      var dl = cueLead() + 0.25;
      if (pre > pct) ghost = '<span class="ar-hp-ghost" style="left:' + pct + "%;width:" + (pre - pct) + "%;-webkit-animation-delay:" + dl + "s;animation-delay:" + dl + 's"></span>';
    }
    return '<span class="tv-bar tv-boss-bar ar-hp' + (pct <= 25 ? " is-low" : "") + '"><span style="width:' + pct + '%"></span>' + ghost + '</span>';
  }
  function arena(mode) {
    var b = S.boss;
    var hall = hallInfo(b.n);
    var phases = (hall.ph || []).length + 1, pips = "";
    for (var i = 0; i < phases; i++) pips += '<span class="tv-pip' + (i <= b.ph ? " on" : "") + '"></span>';
    var it = b.intent;
    var big = it && (it.k === "blast" || it.k === "charge" || it.k === "ward" || it.k === "grab" || it.mir || (E.bigIntent && E.bigIntent(it)));
    var dm = "";
    if (mode === "clash" && S.clash && S.clash.hits) {
      var lead = cueLead();
      S.clash.hits.forEach(function (h, k) {
        if (!h.d) return;
        dm += '<span class="tv-dmg' + (h.eff > 0 ? " is-eff" : h.eff < 0 ? " is-dull" : h.crit ? " is-crit" : "") + '" style="' + (h.u ? "color:" + colorOf(h.u) + ";" : "") + "left:" + (8 + (k * 29) % 66) + "%;top:" + (40 - (k % 3) * 16) + "%;-webkit-animation-delay:" + (k * 0.18 + lead) + "s;animation-delay:" + (k * 0.18 + lead) + 's">' + (h.eff > 0 ? "CRIT " : h.eff < 0 ? "RESIST " : "") + esc(h.d) + "</span>";
      });
    }
    var hit = mode === "clash" && S.clash && S.clash.dmg > 0;
    var hallNo = Math.min((E.hallsTotal ? E.hallsTotal(S) : (S.cfg && S.cfg.l) || 6), (S.win || 0) + 1);
    var hallMax = E.hallsTotal ? E.hallsTotal(S) : (S.cfg && S.cfg.l) || 6;
    var top = '<div class="ar-top"><div class="ar-kname"><span class="ar-hall">HALL ' + esc(hallNo) + "/" + esc(hallMax) + " · " + esc(hall.name) + '</span><b class="tv-keeper-name">' + esc(b.name) + "</b>" + typBadge(b.typ) + fxChips(b.fx) + "</div>" +
      '<div class="ar-hpwrap">' + hpBar(b, mode) + '<span class="tv-hp-label">' + esc(b.hp) + " / " + esc(b.mx) + '</span></div><div class="ar-meta"><span class="tv-pips">' + pips + "</span>" +
      guardPips(b) + (mode !== "intro" ? '<span class="tv-turn">' + ico("clock") + "T" + esc((b.tn || 0) + 1) + "</span>" : "") + "</div></div>";
    var vfx = "";
    if (mode === "clash" && S.clash && S.clash.hits) {
      var seenT = {};
      S.clash.hits.forEach(function (h) {
        if (!h.d || !h.t || seenT[h.t]) return;
        seenT[h.t] = 1;
        vfx += '<span class="ar-vfx is-' + esc(h.t) + '"></span>';
      });
      if (S.clash.taken) vfx += '<span class="ar-vfx is-' + esc(b.typ) + ' is-boss"></span>';
    }
    var keeper = '<div class="tv-keeper ar-keeper' + (hit ? " is-hit" : "") + (b.fin ? " is-fin" : "") + (b.p2 ? " is-p2" : "") + (b.fx && b.fx.burn ? " is-burn" : "") + (b.fx && b.fx.blight ? " is-poison" : "") + (b.fx && b.fx.lull ? " is-sleep" : "") + ' tv-clash-top"><div class="tv-keeper-art">' + (W.keeperArt ? W.keeperArt(b.n, b.typ, {}) : "") +
      (it && it.k === "charge" && mode === "battle" ? '<span class="tv-charge"></span>' : "") + vfx + "</div><span class=\"ar-shadow\"></span>" + (dm ? '<div class="tv-dmgs">' + dm + "</div>" : "") + "</div>";
    var mb = mechBars(b);
    var hud = '<div class="ar-hud">' + spiritMeter() + burstMeter() + (mode === "battle" ? teamBox() : "") + chartLine() + relicBadges() + "</div>" + (mb ? '<div class="ar-mechs">' + mb + "</div>" : "");
    return { top: top, keeper: keeper, team: teamStage(mode), hud: hud, it: it, big: big, hall: hall };
  }
  /* ---------- v8 HUD: Stagger pips, Team Burst gauge, Phase hint, combo / burst / evolve beats ---------- */
  function guardPips(b) {
    if (!b || !b.gm) return "";
    var h = "";
    for (var i = 0; i < b.gm; i++) h += '<i class="tv-gp' + (i < (b.gd || 0) && !b.sw ? " on" : "") + '"></i>';
    return '<span class="tv-guard' + (b.sw ? " is-broken" : "") + '" title="Guard">' + ico("shield") + h + (b.sw ? "<b>STAGGERED</b>" : "") + "</span>";
  }
  function burstMeter() {
    var v = Math.max(0, Math.min(100, Math.round((S && S.tb) || 0)));
    var ready = v >= 100;
    return '<div class="tv-burst' + (ready ? " is-ready" : "") + '"><span class="tv-burst-k">TEAM BURST</span><span class="tv-burst-bar"><span style="width:' + v + '%"></span></span><b>' + (ready ? "READY!" : v + "%") + "</b></div>";
  }
  function phaseTag(b) {
    var t = E.phaseHint ? E.phaseHint(b) : "";
    return t ? '<span class="tv-phint">' + ico("bolt") + "PHASE 2 · " + esc(t) + "</span>" : "";
  }
  function comboTags(c) {
    var out = "";
    (c.ec || []).slice(0, 2).forEach(function (e) { out += '<span class="ar-tag is-combo">' + typeDot(e.t) + esc(e.n) + "</span>"; });
    if (c.stg) out += '<span class="ar-tag is-stagger">' + ico("shield") + "STAGGERED!</span>";
    if (c.p2) out += '<span class="ar-tag is-p2">PHASE 2</span>';
    return out;
  }
  function burstSeq(c) {
    if (!c || !c.tb || !c.tb.ids || !c.tb.ids.length) return "";
    var mons = c.tb.ids.slice(0, 6).map(function (id, i) {
      var u = c.tb.u[i];
      return '<span class="tv-tb-mon" style="-webkit-animation-delay:' + (i * 0.12) + "s;animation-delay:" + (i * 0.12) + "s;border-color:" + colorOf(u) + '">' + art(id, { still: true }) + "</span>";
    }).join("");
    return '<div class="tv-tbseq"><p class="tv-tb-t">TEAM BURST!</p><div class="tv-tb-mons">' + mons + '</div><p class="tv-tb-d">' + esc(c.tb.d) + " DMG</p></div>";
  }
  function evoFanfare(l) {
    if (!l || !l.id || !l.from) return "";
    var to = creature(l.id) || { name: l.id }, fr = creature(l.from) || { name: l.from };
    var dh = Math.max(0, (l.mx || 0) - (l.mx0 || 0)), da = Math.max(0, (l.pw || 0) - (l.pw0 || 0));
    var who = l.u && S.P && S.P[l.u] ? S.P[l.u].n : String(l.u || "");
    return '<div class="tv-evo"><p class="tv-evo-k">EVOLVE!</p><div class="tv-evo-row"><span class="tv-evo-a">' + art(l.from, { still: true }) + '</span><span class="tv-evo-arrow">' + ico("sword") + '</span><span class="tv-evo-b">' + art(l.id, { bloom: true }) + "</span></div>" +
      '<p class="tv-evo-n">' + esc(fr.name) + " to <b>" + esc(to.name) + "</b></p>" + '<p class="tv-evo-s"><span>+' + esc(dh) + " HP</span><span>+" + esc(da) + " ATK</span>" + (who ? '<span class="tv-evo-who">' + esc(who) + "</span>" : "") + "</p></div>";
  }
  function arenaWrap(mode, a, mid) {
    return '<div class="tv-arena is-' + mode + " is-" + esc(S.boss.typ) + " is-hall-" + esc(S.boss.n || 1) + (S.boss.fin ? " is-fin" : "") + '"><span class="ar-bg"><span class="ar-arch"></span><span class="ar-floor"></span></span>' +
      a.top + '<div class="ar-stage">' + a.team + a.keeper + mid + "</div>" + a.hud + "</div>";
  }
  function viewIntro() {
    var b = S.boss, a = arena("intro");
    var strong = [];
    (W.TYPE_ORDER || []).forEach(function (t) { if (known(t, b.typ) === 1) strong.push(typBadge(t)); });
    var mid = '<div class="ar-reveal tv-boss-card"><p class="tv-kicker">Boss</p><p class="tv-big-name">' + esc(b.name) + '</p><p class="tv-trick">' + esc(HALL_TAG[b.n] || "") + "</p>" + phaseTag(b) + "</div>" + sayBubble(b.name, b.say, true) + modLine() +
      '<div class="tv-huddle">' + ico("team") + '<span class="tv-huddle-k">' + (presentIds().length > 1 ? "Huddle" : "Get ready") + "</span>" + (strong.length ? '<span class="ar-strong">' + ico("sword") + strong.join("") + "</span>" : "") + "</div>";
    return arenaWrap("intro", a, mid);
  }
  function viewBattle() {
    var a = arena("battle"), it = a.it;
    var mid = it ? '<div class="tv-intent' + (a.big ? " is-big" : "") + (it.need ? " is-team" : "") + '"><span class="tv-intent-k tv-next-k">NEXT:</span><span class="tv-intent-t"><b class="tv-intent-name">' + (it.k === "crown" || it.k === "grab" ? "" : esc(E.intentName ? E.intentName(it, S.boss) : "") + "</b> ") + intentShort(it).replace(it.k === "crown" || it.k === "grab" ? /^$/ : /^<b>[^<]*<\/b>\s*/, "") + "</span></div>" : "";
    var notes = E.comboPlan ? comboChip(E.comboPlan(S, inputsNow())) : "";
    if (S.tb >= 100) notes += '<p class="tv-tb-ready">TEAM BURST READY! Tap it on your phones</p>';
    if (it && it.tut) notes += '<p class="tv-tut">' + ico("shield") + ico("shield") + " Practice: 2 Guard!</p>";
    if (notes) mid += '<div class="ar-notes">' + notes + "</div>";
    return arenaWrap("battle", a, mid);
  }
  function banterBox(bt) {
    if (!bt || !bt.txt) return "";
    return '<div class="tv-bt is-' + esc(bt.k) + '"><span class="tv-bt-who" style="color:' + colorOf(bt.u) + '">' + esc(bt.nm) + '</span><span class="tv-bt-t">“' + esc(bt.txt) + "”</span></div>";
  }
  function viewClash() {
    var c = S.clash || { lines: [] }, a = arena("clash");
    var call = c.top && c.top.u && S.P[c.top.u] ? '<p class="tv-callout" style="color:' + colorOf(c.top.u) + '">' + esc(nameOf(c.top.u)) + " hits for " + esc(c.top.d) + "!</p>" : "";
    var tags = "", tg = [];
    if (c.team && c.team.ok) tags += '<span class="ar-tag is-team">' + ico("team") + (TEAM_OK[c.team.k] || "TEAM MOVE!") + "</span>";
    var strongH = null, weakH = null;
    (c.hits || []).forEach(function (h) { if (h.d && h.eff > 0 && (!strongH || h.nw)) strongH = h; if (h.d && h.eff < 0 && !weakH) weakH = h; });
    if (strongH) tags += '<span class="ar-tag is-strong">' + (strongH.t ? typeDot(strongH.t) : ico("bolt")) + "CRIT!</span>";
    if (weakH) tags += '<span class="ar-tag is-dull">' + (weakH.t ? typeDot(weakH.t) : "") + "RESIST</span>";
    if (c.duo) tags += '<span class="ar-tag is-duo">' + ico("star") + esc(c.duo) + "</span>";
    var spx = (c.sp || [])[0];
    if (spx) tags = '<span class="ar-tag is-spirit">' + ico("ghost") + (spx.k === "break" ? (spx.g ? "SPIRIT BREAK -1 GUARD!" : "SPIRIT BREAK!") : "SPIRIT BOOST!") + "</span>" + tags;
    tags = comboTags(c) + tags;
    if (!c.dmg && !c.taken) tags += '<span class="ar-tag">' + ico("shield") + "Held!</span>";
    /* one row only: combos, CRIT/RESIST and STAGGERED! win; the rest still get their own TV callout */
    tg = tags.split('<span class="ar-tag').filter(function (x) { return !!x; }).map(function (x) { return '<span class="ar-tag' + x; });
    if (tg.length > 3) {
      var rank = function (x) { return /is-combo/.test(x) ? 0 : /is-strong|is-dull|is-spirit/.test(x) ? 1 : /is-stagger/.test(x) ? 2 : /is-team/.test(x) ? 3 : 4; };
      tags = tg.map(function (x, i) { return { x: x, r: rank(x) * 10 + i }; }).sort(function (p, q) { return p.r - q.r; }).slice(0, 3).map(function (o) { return o.x; }).join("");
    }
    /* Playtester: at most two floating callouts at once. A TEAM BURST card owns the middle, so the hit line and chatter step aside. */
    var bs = burstSeq(c);
    var mid = bs ? (tags ? '<div class="ar-tags">' + tags + "</div>" : "") + bs + evoFanfare(c.rise) :
      call + (tags ? '<div class="ar-tags">' + tags + "</div>" : "") + (call && tags ? sayBubble(S.boss.name, c.say, true) : sayBubble(S.boss.name, c.say, true) + banterBox(c.bt)) + evoFanfare(c.rise);
    return arenaWrap("clash", a, mid);
  }
  function viewHallwin() {
    var hw = S.hw || { lines: [] };
    var hlh = highlights(hw.hl);
    return '<div class="tv-center tv-win' + (hlh ? " has-hl" : "") + '"><span class="tv-node-big">' + (W.keeperArt && hw.n ? W.keeperArt(hw.n, hallInfo(hw.n).typ, { still: true }) : "") + "</span>" +
      '<p class="tv-kicker">' + esc(hw.hall || "") + '</p><h1 class="tv-title">' + esc(hw.name || "Boss") + " beaten!</h1>" +
      sayBubble(hw.name || "The boss", hw.say, true) +
      '<p class="tv-lede tv-win-chips"><span class="tv-wchip"><span class="tv-coin"></span>+' + esc(hw.coins || 0) + ' each</span><span class="tv-wchip">' + ico("heart") + "team healed</span></p>" +
      (hw.nx ? '<p class="tv-lede tv-next">Next: ' + (hw.fx === "feat" ? "<b>the featured!</b>" : typBadge(hw.fx) + " " + ico("sword") + "<b>" + esc(hallInfo(hw.nx).keeper) + "</b>") + (hw.camp ? " · <b>Camp</b>" : "") + "</p>" : "") +
      (hlh || "") + "</div>" + evoFanfare(hw.rise);
  }
  /* End-of-hall replay: best toss, biggest hit, clutch save. */
  function highlights(hl) {
    if (!hl) return "";
    var cards = [];
    function card(k, u, big, sub) {
      if (!u || !S.P[u]) return;
      cards.push('<div class="tv-hl" style="border-color:' + colorOf(u) + ";-webkit-animation-delay:" + (0.5 + cards.length * 0.9) + "s;animation-delay:" + (0.5 + cards.length * 0.9) + 's"><p class="tv-hl-k">' + esc(k) + '</p><p class="tv-hl-big" style="color:' + colorOf(u) + '">' + esc(big) + '</p><p class="tv-hl-n">' + dot(u) + esc(nameOf(u)) + "</p>" + (sub ? '<p class="tv-hl-s">' + esc(sub) + "</p>" : "") + "</div>");
    }
    if (hl.toss) card("Best throw", hl.toss.u, hl.toss.q + "%", "");
    if (hl.hit) card("Biggest hit", hl.hit.u, String(hl.hit.d), "");
    if (hl.save) card("Clutch save", hl.save.u, "SAVE!", "");
    if (!cards.length) return "";
    return '<div class="tv-hls"><div class="tv-hl-row">' + cards.join("") + "</div></div>";
  }
  /* v8.2: co-op awards first (combos, guard breaks, spirit assists), at most 6 so the 720p end screen still fits. */
  var AWARD_RANK = ["Heavy Hitter", "Combo Starter", "Guard Breaker", "Spirit MVP", "Dream Duo", "Stalwart", "Heart of the Team", "Bodyguard", "Mender", "Brightest Spirit", "Catch Ace", "Wingmate"];
  function topAwards(list) {
    var rk = function (a) { var i = AWARD_RANK.indexOf(a.title); return i === -1 ? 99 : i; };
    return list.map(function (a, i) { return { a: a, r: rk(a) * 100 + i }; }).sort(function (x, y) { return x.r - y.r; }).slice(0, 6).map(function (o) { return o.a; });
  }
  function starOf(p) {
    var best = null;
    (p.team || []).forEach(function (c) { if (!best || c.lv > best.lv || (c.lv === best.lv && c.mx > best.mx)) best = c; });
    return best;
  }
  function overBannerText() {
    if (S.stage === "defeat") return "THE RUN ENDS";
    if (S.crown) return "THE CROWN IS YOURS!";
    if (S.recap && S.recap.first) return "YOU'RE READY!";
    return "VICTORY!";
  }
  function overHoldActive() {
    if (!S || (S.stage !== "victory" && S.stage !== "defeat")) return false;
    if (window.HJ && HJ.reduced) return false;
    var key = S.stage + ":" + (S.a || 0);
    if (overHoldKey !== key) {
      overHoldKey = key;
      overHoldUntil = Date.now() + 2200;
      if (overHoldTimer) clearTimeout(overHoldTimer);
      overHoldTimer = setTimeout(function () { overHoldTimer = 0; viewHtml = ""; render(); }, 2240);
    }
    return Date.now() < overHoldUntil;
  }
  function viewOverHold() {
    var defeat = S.stage === "defeat";
    return '<div class="tv-center tv-over-hold' + (defeat ? " is-defeat" : "") + '"><p class="tv-kicker">' +
      (defeat ? "Run over" : (S.recap && S.recap.first ? "First Trail" : "The Wild Crown")) +
      '</p><h1 class="tv-title">' + esc(overBannerText()) + "</h1></div>";
  }
  function viewOver() {
    if (overHoldActive()) return viewOverHold();
    var won = S.stage === "victory";
    var rc = S.recap || { awards: [] };
    var mins = Math.max(1, Math.round((rc.ms || 0) / 60000));
    var ft = !!rc.first;
    var html = '<div class="tv-over-wrap' + (overOptsOpen ? " is-opts" : "") + '"><div class="tv-center tv-over-v4' + (won ? " tv-win" : "") + '"><p class="tv-kicker">' + (ft ? "First Trail" : won ? "The Wild Crown" : "Defeat") + "</p>" +
      '<h1 class="tv-title">' + (ft ? (won ? "You're ready!" : "Nice try!") : won ? "Victory!" : "Defeat") + "</h1>" +
      (typeof rc.score === "number" ? '<p class="tv-score">Score <b>' + esc(rc.score) + "</b></p>" : "") +
      '<p class="tv-lede tv-recap-chips"><span class="tv-wchip">' + (W.nodeIcon ? '<span class="tv-wico">' + W.nodeIcon("hall") + "</span>" : "") + esc(rc.halls) + '<i class="tv-wlab">' + (rc.halls === 1 ? "Hall" : "Halls") + '</i></span><span class="tv-wchip">' + ico("clock") + mins + '<i class="tv-wlab">min</i></span><span class="tv-wchip">' + ico("star") + esc(rc.combos || 0) + '<i class="tv-wlab">Team Combos</i></span>' + (rc.ecs ? '<span class="tv-wchip">' + ico("bolt") + esc(rc.ecs) + '<i class="tv-wlab">Combos</i></span>' : "") + (rc.tbs ? '<span class="tv-wchip">' + ico("team") + esc(rc.tbs) + '<i class="tv-wlab">Team Bursts</i></span>' : "") + (rc.duos ? '<span class="tv-wchip">' + ico("team") + esc(rc.duos) + '<i class="tv-wlab">Duos</i></span>' : "") + '<span class="tv-wchip"><span class="tv-lantern"></span>' + esc(rc.caught) + '<i class="tv-wlab">Caught</i></span></p></div>' +
      (rc.say ? sayBubble(S.boss ? S.boss.name : "The boss", rc.say, true) : "");
    var an = albumNew(), acount = albumCount();
    html += '<p class="tv-album-new"><b>Log</b> ' + esc(acount) + " / " + esc((W.CREATURES || []).length) + " · " + esc(albumTitle(acount).name) +
      (an.length ? " · <b>+" + esc(an.length) + " new</b>" : "") + (won && S.crown ? " · " + ico("crown") + "<b>Crown!</b>" : "") + "</p>";
    if (hofNotes && hofNotes.length) {
      html += '<p class="tv-hof-cheer">' + hofNotes.slice(0, 4).map(function (n) {
        if (n.k === "seen") return "New species: " + esc((creature(n.id) || {}).name || n.id);
        if (n.k === "rare") return "Rare variant: " + esc((creature(n.id) || {}).name || n.id);
        if (n.k === "ko") return "New record: fewest KOs (" + esc(n.n) + ")";
        if (n.k === "turns") return "New record: fastest win (" + esc(n.n) + " turns)";
        if (n.k === "combo") return "New record: combo streak " + esc(n.n);
        if (n.k === "burst") return "New record: Team Bursts " + esc(n.n);
        return "";
      }).filter(Boolean).join(" · ") + "</p>";
    }
    var awl = topAwards(rc.awards || []);
    if (awl.length) {
      html += '<div class="tv-awards' + (awl.length > 4 ? " is-many" : "") + '">' + awl.map(function (a) {
        var ac = a.u && S.P[a.u] ? starOf(S.P[a.u]) : null;
        return '<div class="tv-award" style="border-color:' + colorOf(a.u) + '">' + (ac ? '<span class="tv-award-art">' + art(ac.id, { still: true, bloom: !!ac.bl, shimmer: !!ac.sh }) + "</span>" : "") + '<span class="tv-award-tx"><p class="tv-award-t">' + esc(a.title) + '</p><p class="tv-award-n' + (a.u2 ? " is-duo" : "") + '" style="color:' + colorOf(a.u) + '">' + (a.u2 ? esc(nameOf(a.u)) + " &amp;<br>" + esc(nameOf(a.u2)) : esc(nameOf(a.u))) + "</p></span></div>";
      }).join("") + "</div>";
    }
    var troph = 0;
    Object.keys(S.ach || {}).forEach(function (k) { troph += S.ach[k] || 0; });
    if (rc.goals && rc.goals.length) html += '<p class="tv-recap-goals">' + rc.goals.map(function (g) {
      return '<span class="tv-goal-i' + (g.done ? " is-done" : "") + '">' + (g.done ? "Done: " : "") + esc(g.txt) + "</span>";
    }).join("") + (troph ? ' <span class="tv-goal-x">' + ico("crown") + troph + "</span>" : "") + "</p>";
    var stars = "";
    (S.order || []).forEach(function (pid) {
      var p = S.P[pid];
      var c = p && starOf(p);
      /* Playtester: someone who pressed Leave room is gone from the room, so they drop off the results row */
      if (!c || !(room.players && room.players[pid])) return;
      var info = creature(c.id) || { name: c.id };
      stars += '<div class="tv-star">' + art(c.id, { bloom: !!c.bl, shimmer: !!c.sh, still: (S.order || []).length > 4 }) + '<p class="tv-star-p">' + dot(pid) + esc(p.n) + '</p><p class="tv-star-c">Lv ' + esc(c.lv) + "</p></div>";
    });
    if (stars) html += '<div class="tv-stars">' + stars + "</div>";
    var fame = (S.fame || []).slice(-4).reverse();
    if (fame.length) {
      html += '<div class="tv-fame">' + ico("crown") + fame.map(function (f) {
        return '<span class="tv-fame-row">' + esc((W.DIFFS[f.d] || {}).name || f.d) + " " + esc(f.l) + " · " + esc(f.turns) + "T</span>";
      }).join("") + "</div>";
    }
    var cfg = halls().cfg || {};
    var d = cfg.d || S.cfg.d || "standard";
    var l = (cfg.l || S.cfg.l) === 4 ? 4 : 6;
    html += '<div class="tv-center"><button type="button" class="tv-btn tv-gold tv-focus tv-start" id="tv-again">' + (ft && cfg.m !== "first" ? "Start the full trail" : "Play again") + '</button>' +
      '<button type="button" class="tv-opts-btn tv-focus" id="tv-over-opts" aria-expanded="' + (overOptsOpen ? "true" : "false") + '">' + (overOptsOpen ? "Close settings" : "Settings") + '</button>' +
      '<div class="tv-cfg' + (overOptsOpen ? "" : " is-shut") + '" id="tv-over-cfg"><div class="tv-cfg-row"><span class="tv-cfg-label">Difficulty</span>' +
      ["cozy", "standard", "wild"].map(function (k) { return '<button type="button" class="tv-seg tv-focus' + (d === k ? " is-on" : "") + '" data-cfg="d:' + k + '">' + esc((W.DIFFS[k] || {}).name || k) + "</button>"; }).join("") +
      '<span class="tv-cfg-label" style="margin-left:1.5rem">Length</span>' +
      '<button type="button" class="tv-seg tv-focus' + (l === 4 ? " is-on" : "") + '" data-cfg="l:4">Quick</button><button type="button" class="tv-seg tv-focus' + (l === 6 ? " is-on" : "") + '" data-cfg="l:6">Full</button>' +
      '</div><div class="tv-cfg-row"><span class="tv-cfg-label">Trail</span>' +
      '<button type="button" class="tv-seg tv-focus' + (cfg.m !== "daily" && cfg.m !== "first" ? " is-on" : "") + '" data-cfg="m:free">Fresh</button><button type="button" class="tv-seg tv-focus' + (cfg.m === "daily" ? " is-on" : "") + '" data-cfg="m:daily">Daily</button><button type="button" class="tv-seg tv-focus' + (cfg.m === "first" ? " is-on" : "") + '" data-cfg="m:first">First</button></div></div>' +
      '<p class="tv-start-note" id="tv-again-note"></p></div></div>';
    return html;
  }

  function metaLine() {
    if (!S) return "";
    var diff = (W.DIFFS[S.cfg.d] || {}).name || "";
    var total = E.hallsTotal ? E.hallsTotal(S) : S.cfg.l || 6;
    var st = S.stage;
    var mod = S.mod && W.mod && W.mod(S.mod) ? " · " + W.mod(S.mod).name : "";
    if (st === "camp" || (st === "node" && S.node && S.node.k === "camp")) return "Camp Game" + mod;
    if (st === "open" || st === "catch" || st === "result") return (S.sight ? "Sighting" : S.cr && S.cr.why === "hunt" ? "Rare Hunt" : S.cr && S.cr.why === "patch" ? "Wild swarm" : S.cr && S.cr.why === "victory" ? "Freed from the hall" : "Catching") + (S.cr && S.cr.n + S.cr.left > 1 ? " · " + (S.cr.n + 1) + "/" + (S.cr.n + S.cr.left) : "") + mod;
    if (st === "victory") return (S.cfg.m === "first" ? "First Trail cleared" : "Victory") + " · " + diff;
    if (st === "defeat") return "Run over · " + diff;
    var hallNo = Math.min(total, (S.win || 0) + 1);
    return "Hall " + hallNo + "/" + total + mod;
  }

  function sideHtml() {
    var ins = inputsNow();
    var on = halls().on || {};
    var it = S.boss && S.stage === "battle" ? S.boss.intent : null;
    return (S.order || []).map(function (pid) {
      var p = S.P[pid];
      if (!p) return "";
      var gone = !(room.players && room.players[pid]);
      /* Leave room removes the player from the room: drop them. A dropped connection keeps them as "away". */
      if (gone) return "";
      var away = on[pid] === false;
      var turn = S.stage === "catch" && !(ins[pid] && ins[pid].k === "toss") && (S.sight || (S.wm && S.wm[pid]));
      var tgt = it && (it.u === pid || it.u2 === pid);
      var tick = ins[pid] && (S.stage === "battle" || S.stage === "map" || S.stage === "event" || S.stage === "shop" || S.stage === "catch" || S.stage === "camp");
      var downAll = (p.team || []).length && !(p.team || []).some(function (c) { return c.hp > 0; });
      var hearts = downAll && S.boss && (S.stage === "battle" || S.stage === "clash") ? '<span class="tv-spirit-tag">Spirit</span><span class="tv-hearts">' + ico("heart") + (p.hrt ? " " + p.hrt : " 0") + "/2</span>" : "";
      var team = (p.team || []).map(function (c) {
        return '<span class="tv-mini' + (c.hp <= 0 ? " is-down" : "") + '">' + (W.art ? W.art(c.id, { still: true, bloom: !!c.bl, shimmer: !!c.sh }) : "") +
          '<span class="tv-mini-lv">' + esc(c.lv) + "</span>" + bar(c.hp, c.mx, "tv-mini-bar") + "</span>";
      }).join("");
      return '<li class="tv-score' + (turn ? " is-turn" : "") + (tgt ? " is-target" : "") + (away ? " is-away" : "") + '">' +
        '<p class="tv-score-top"><span class="tv-coins">' + esc(p.c) + "c</span>" + dot(pid) + esc(p.n) + hearts +
        (pid === room.hostId ? '<span class="tv-host-tag">' + ico("crown") + "</span>" : "") + (away ? '<span class="tv-away">away</span>' : "") + (tick ? '<span class="tv-tick">' + ico("check") + "</span>" : "") + "</p>" +
        '<p class="tv-team">' + (team || '<span class="tv-mini is-empty"></span><span class="tv-mini is-empty"></span>') + "</p></li>";
    }).join("");
  }

  function paintClock() {
    try { watchEmptyParty(liveStage()); } catch (e0) {}
    var el = els["tv-clock"];
    var ends = S && typeof S.endsAt === "number" ? S.endsAt : 0;
    if (!S || liveStage() === "lobby" || !TIMED[S.stage] || !ends) { show(el, false); return; }
    var left = ends - serverNow();
    show(el, true);
    setText(el, left <= 0 ? "!" : String(Math.max(0, Math.ceil(left / 1000))));
    el.className = "tv-clock" + (left <= 3000 ? " is-urgent" : "");
  }
  function startClock() { if (!clockTimer) clockTimer = setInterval(paintClock, 200); }

  function parseState() {
    var raw = halls().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
    if (S && (typeof S.stage !== "string" || !S.cfg || !S.P)) { S = null; sRaw = ""; }
  }

  function cfgNow() {
    var cfg = halls().cfg || {};
    return { d: cfg.d === "cozy" || cfg.d === "wild" ? cfg.d : "standard", l: cfg.l === 4 ? 4 : 6, m: cfg.m === "daily" ? "daily" : cfg.m === "first" ? "first" : "free" };
  }
  function paintCfg(scope) {
    var cfg = cfgNow();
    var btns = scope.querySelectorAll("[data-cfg]");
    for (var i = 0; i < btns.length; i++) {
      var v = btns[i].getAttribute("data-cfg");
      var on = v === "d:" + cfg.d || v === "l:" + cfg.l || v === "m:" + cfg.m;
      btns[i].className = "tv-seg tv-focus" + (on ? " is-on" : "");
    }
  }
  function writeCfg(v) {
    if (!roomRef) return;
    var cfg = cfgNow();
    var parts = String(v).split(":");
    if (parts[0] === "d") cfg.d = parts[1];
    if (parts[0] === "l") cfg.l = parseInt(parts[1], 10) === 4 ? 4 : 6;
    if (parts[0] === "m") { cfg.m = parts[1] === "daily" ? "daily" : parts[1] === "first" ? "first" : "free"; firstTouched = firstKey; }
    if ((parts[0] === "d" || parts[0] === "l") && cfg.m === "first") cfg.m = "free";
    roomRef.child("halls/cfg").set(cfg).catch(function () {});
    tone([700], 50);
  }
  function wireCfg(scope) {
    scope.addEventListener("click", function (ev) {
      var t = ev.target;
      while (t && t !== scope && !(t.getAttribute && t.getAttribute("data-cfg"))) t = t.parentNode;
      if (t && t !== scope && t.getAttribute) writeCfg(t.getAttribute("data-cfg"));
    });
  }

  /* First Trail is the default on a room's first run, or whenever a new phone
     (no finished runs) is in the lobby. Picking any trail by hand wins until
     another new phone shows up. */
  function autoFirst(h, players) {
    var fresh = h.fresh || {};
    var newbies = players.filter(function (row) { return fresh[row.pid] === true; }).map(function (row) { return row.pid; }).sort();
    var noRuns = !h.s;
    if (!players.length || (!noRuns && !newbies.length)) return;
    var key = code + "|" + (noRuns ? "new-room" : "") + "|" + newbies.join(",");
    firstKey = key;
    /* Playtester: a trail picked by hand on the host phone sticks. Only a brand-new phone joining after that pick brings First Trail back. */
    var cj = JSON.stringify(cfgNow());
    if (autoCfgJ && cj !== autoCfgJ && cfgNow().m !== "first") { handBy = "," + newbies.join(",") + ","; autoCfgJ = ""; }
    if (handBy && newbies.every(function (n) { return handBy.indexOf("," + n + ",") !== -1; })) return;
    if (firstTouched === key || firstTouched === "done:" + key) return;
    firstTouched = "done:" + key;
    var cfg = cfgNow();
    if (cfg.m === "first" || !roomRef) { autoCfgJ = JSON.stringify(cfg); return; }
    cfg.m = "first";
    autoCfgJ = JSON.stringify(cfg);
    handBy = "";
    roomRef.child("halls/cfg").set(cfg).catch(function () {});
  }
  var autoCfgJ = "", handBy = "";
  /* After a First Trail, the next run defaults back to a fresh trail. */
  function afterFirst() {
    if (!S || !S.cfg || S.cfg.m !== "first" || (S.stage !== "victory" && S.stage !== "defeat")) return;
    var k = code + ":" + S.t0;
    if (firstOff === k || !roomRef) return;
    firstOff = k;
    var cfg = cfgNow();
    if (cfg.m !== "first") return;
    cfg.m = "free";
    roomRef.child("halls/cfg").set(cfg).catch(function () {});
  }
  var lastSpirit = -1, lastSpiritA = -1, spirited = false, rxSeen = {}, rxBox = null, rxLive = 0;
  var RX_TXT = { wow: "WOW!", nice: "NICE!", haha: "HAHA", nooo: "NOOO", go: "GO GO!", love: "LOVE" };
  /* Phone reactions float up the right edge of the TV. */
  function reactions(rx) {
    if (!rx) return;
    var now = serverNow();
    Object.keys(rx).forEach(function (pid) {
      var r = rx[pid];
      if (!r || typeof r.at !== "number" || !RX_TXT[r.e]) return;
      var seen = rxSeen[pid];
      rxSeen[pid] = r.at;
      if (seen === undefined && now - r.at > 3000) return;
      if (seen !== undefined && r.at <= seen) return;
      if (now - r.at > 6000 || rxLive >= 8) return;
      if (!rxBox) makeRxBox();
      var el = document.createElement("div");
      el.className = "tv-rx-pop is-" + r.e;
      el.style.borderColor = colorOf(pid);
      el.innerHTML = '<b style="color:' + colorOf(pid) + '">' + esc(RX_TXT[r.e]) + "</b><span>" + esc(nameOf(pid)) + "</span>";
      rxBox.appendChild(el);
      /* keep the whole pop inside the strip */
      var room = Math.max(1, rxBox.offsetWidth - el.offsetWidth - 4), w = el.offsetWidth, x = 0;
      /* try a few spots that don't sit on top of a pop that's still showing */
      for (var t = 0; t < 8; t++) {
        x = Math.floor(Math.random() * room);
        var clear = true;
        for (var k = 0; k < rxBox.children.length; k++) {
          var o2 = rxBox.children[k];
          if (o2 === el) continue;
          var l2 = o2.offsetLeft;
          if (x < l2 + o2.offsetWidth + 6 && x + w + 6 > l2) { clear = false; break; }
        }
        if (clear) break;
      }
      el.style.left = x + "px";
      rxLive++;
      if (r.e === "wow" || r.e === "go") crowd(0.35);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); rxLive--; }, 2800);
    });
  }
  /* v5c: reactions live in the header strip between the logo and the room code,
     so they never cover the keeper, the log or the side panel. */
  function makeRxBox() {
    if (rxBox) return rxBox;
    rxBox = document.createElement("div");
    rxBox.className = "tv-rx";
    rxBox.id = "tv-rx";
    rxBox.setAttribute("aria-hidden", "true");
    var head = document.querySelector(".tv-head");
    var roomEl = els["tv-room"];
    if (head && roomEl && roomEl.parentNode === head) head.insertBefore(rxBox, roomEl);
    else document.body.appendChild(rxBox);
    return rxBox;
  }
  /* ---------- v5e juice: big moments fire on the host's cue time (server clock) ---------- */
  function cueAt() { return S && S.cue && S.cue.a === S.a && typeof S.cue.at === "number" ? S.cue.at : serverNow(); }
  function cueLead() {
    /* seconds until the cue, captured once per state so re-renders don't shift the damage pops */
    if (!S) return 0;
    if (leadKey !== S.a) { leadKey = S.a; leadVal = Math.max(0, Math.min(0.6, (cueAt() - serverNow()) / 1000)); leadVal = Math.round(leadVal * 100) / 100; }
    return leadVal;
  }
  var catchFxA = -1, leadKey = -1, leadVal = 0, jStage = "", finSeen = {};
  var TEAM_NAME = { stampede: "STAMPEDE STOPPED!", shell: "SHELL CRACKED!", howl: "HOWL DROWNED OUT!", pincer: "PINCER BLOCKED!", crown: "THE CROWN SHAKES!" };
  var WIPE_STAGES = { open: 1, map: 1, intro: 1, hallwin: 1, camp: 1, shop: 1, event: 1, victory: 1, defeat: 1 };
  function jq(sel) { return els["tv-view"] ? els["tv-view"].querySelector(sel) : null; }
  function jClass(node, cls) { if (!node) return; node.className = node.className.replace(/\s*hj-[a-z-]+\b/g, ""); void node.offsetWidth; node.className += " " + cls; }
  function clashFx() {
    var J = window.HJ, c = S && S.clash;
    if (!J || !c || S.stage !== "clash") return;
    var art = jq(".tv-keeper-art");
    var pt = J.center(art);
    var best = "", kos = 0, blooms = 0, combo = 0, slammed = 0;
    (c.hits || []).forEach(function (h) {
      if (!h.d) return;
      var k = h.eff > 0 ? "weak" : h.crit ? "crit" : "hit";
      if (k === "weak" || (k === "crit" && best !== "weak") || !best) best = k;
    });
    (c.lines || []).forEach(function (l) { if (l.t === "ko") kos++; else if (l.t === "bloom") blooms++; else if (l.t === "combo") combo++; });
    if (c.dmg > 0) {
      J.kick(kos && best !== "weak" ? "ko" : best || "hit");
      jClass(art, best === "hit" ? "hj-hit" : "hj-hit-crit");
      J.burst(best === "weak" ? "sparkw" : "spark", pt.x, pt.y, best === "hit" ? 14 : 26, { speed: best === "hit" ? 500 : 800, life: 0.6 });
      var dull = (c.hits || []).some(function (h) { return h.d && h.eff < 0; });
      if (best === "weak") { J.slam("CRIT!", "strong"); slammed = 1; }
      else if (dull) { slammed = 1; J.slam("RESIST", "resist"); J.burst("dust", pt.x, pt.y, 12, { speed: 160, g: -40, life: 0.9 }); jClass(art, "hj-dull"); }
    } else if (c.taken || kos) J.kick(kos ? "ko" : "hit");
    if (combo) J.ring(pt.x, pt.y, "#ffd166");
    if (blooms) { J.burst("petal", pt.x, pt.y, 30, { speed: 420, g: 160, life: 1.4 }); J.ring(pt.x, pt.y, "#ff9ed2"); if (!(c.team && c.team.ok) && !c.rise) J.slam("LEVEL UP!", "bloom"); }
    var rises = 0, swaps = 0;
    (c.lines || []).forEach(function (l) { if (l.t === "rise") rises++; else if (l.t === "swap") swaps++; });
    if (rises) { J.burst("spark", pt.x, pt.y, 28, { speed: 640, life: 0.9 }); J.ring(pt.x, pt.y, "#ffd166"); if (!c.rise) J.slam("EVOLVE!", "rise"); }
    else if (swaps) { J.burst("mote", pt.x, pt.y, 12, { speed: 280, life: 0.6 }); J.slam("SWAP!", "swap"); }
    if (c.dmg > 0) {
      playSfx("hit", "h" + S.a);
      var typHit = "";
      (c.hits || []).forEach(function (h) { if (h.d && h.t && !typHit) typHit = h.t; });
      if (typHit) playSfx(typHit, "el" + S.a);
      if (best === "weak") { playSfx("crit", "cr" + S.a); J.kick("crit"); }
      else if (dull) playSfx("resist", "rs" + S.a);
    }
    if (blooms) playSfx("levelup", "lv" + S.a);
    if (rises) playSfx("evolve", "ev" + S.a);
    else if (swaps) playSfx("swap", "sw" + S.a);
    if (kos) playSfx("ko", "ko" + S.a);
    if ((c.lines || []).some(function (l) { return l.t === "status"; })) playSfx("status", "st" + S.a);
    if (kos) J.rise(window.innerWidth * 0.4, window.innerHeight * 0.85, 15);
    if (c.team && c.team.ok) {
      var tk = c.team.k;
      J.banner(TEAM_NAME[tk] || "TEAM MOVE!", c.team.got + " of you together", tk === "crown" ? "#ffb070" : "#ffd166", tk);
      if (tk === "stampede") J.burst("leaf", 0, window.innerHeight * 0.7, 18, { speed: 900, g: 200, up: false, life: 0.8 });
      tone([523, 659, 784, 1047], 110, "triangle", 0.07);
    } else if (c.team && c.team.k === "crown" && !c.team.ok && S.boss && S.boss.intent && S.boss.intent.step === 3) J.kick("quake");
    v8Fx(J, c, pt, art, slammed || hasLine(c.lines, "teamcombo") ? 1700 : 0);
  }
  /* v8 beats, staggered so the banners never stack: Team Burst / Combo, then Stagger, then Phase 2, then Burst Ready. */
  function v8Fx(J, c, pt, art, t0) {
    /* one beat at a time: CRIT/RESIST or a team move plays first, then each v8 callout gets its own slot */
    var t = Math.max(c.team && c.team.ok ? 1700 : 0, t0 || 0);
    function later(ms, fn) { if (J.reduced || !ms) fn(); else setTimeout(fn, ms); }
    if (c.tb) {
      later(t, function () {
        J.kick("big"); J.banner("TEAM BURST!", c.tb.u.length + " together · " + c.tb.d + " DMG", "#7ae0ff", "");
        J.ring(pt.x, pt.y, "#7ae0ff"); J.burst("spark", pt.x, pt.y, 44, { speed: 950, life: 0.9 });
        playSfx("burst", "tb" + S.a);
        for (var i = 1; i <= 3; i++) (function (k) { later(k * 220, function () { J.kick("crit"); J.burst("sparkw", pt.x + (k - 2) * 40, pt.y, 16, { speed: 700, life: 0.6 }); }); })(i);
      });
      t += 1700;
    } else if (c.ec && c.ec.length) {
      later(t, function () {
        J.banner(c.ec[0].n, "COMBO · +" + comboBonusPct() + "% DMG", "#ffd166", "");
        J.ring(pt.x, pt.y, "#ffd166"); J.burst("spark", pt.x, pt.y, 30, { speed: 800, life: 0.8 }); J.kick("crit");
        playSfx("combo", "ec" + S.a);
      });
      t += 1700;
    }
    var sps = c.sp || [];
    if (sps.length) {
      var brk = null;
      sps.forEach(function (x) { if (x.k === "break" && (!brk || x.g)) brk = x; });
      later(t, function () {
        J.slam(brk ? (brk.g ? "SPIRIT BREAK -1 GUARD!" : "SPIRIT BREAK!") : "SPIRIT BOOST!", "spirit");
        J.ring(pt.x, pt.y, "#b8c8ff"); J.burst("mote", pt.x, pt.y, 18, { speed: 380, g: -60, life: 1 });
        playSfx("status", "sp" + S.a);
      });
      t += 1600;
    }
    if (c.stg) {
      later(t, function () {
        J.kick("big"); J.slam("STAGGERED! +" + staggerBonusPct() + "% DMG", "stagger"); jClass(art, "hj-hit-crit");
        J.burst("sparkw", pt.x, pt.y, 36, { speed: 1000, g: 300, life: 1 }); J.ring(pt.x, pt.y, "#bfe6ff");
        playSfx("stagger", "sg" + S.a);
      });
      t += 1800;
    }
    if (c.p2) {
      later(t, function () {
        J.kick("big"); J.pulse("#ff8a7a"); jClass(jq(".tv-keeper"), "hj-p2");
        J.burst("ember", pt.x, pt.y, 30, { up: true, spread: 2.4, speed: 600, g: 100, life: 1.2 });
        playSfx("phase", "p2" + S.a);
      });
      t += 900;
    }
    if (c.tbr) later(t, function () { J.slam("TEAM BURST READY!", "burst"); playSfx("burstready", "tbr" + S.a); });
    if (c.rise) later(Math.max(300, t), function () { playSfx("fanfare", "fan" + S.a); J.rain(60, 1.5); });
  }
  function catchFx() {
    var J = window.HJ;
    if (!J || !S || S.stage !== "result" || revealPending()) return;
    if (S.sres) {
      var spot = jq(".tv-spot-art"), pt = J.center(spot);
      if (S.sres.ok) {
        J.kick("catch");
        playSfx(S.sres.sh ? "rare" : "catch", "sr" + S.a);
        J.ring(pt.x, pt.y, S.sres.sh ? "#bff" : "#ffd166");
        J.burst("spark", pt.x, pt.y, 40, { speed: 700, life: 0.8 });
        J.burst("leaf", pt.x, pt.y, 10, { speed: 400, g: 300, life: 1.2 });
        catchFxA = S.a;
        jClass(spot, "hj-pop");
        jClass(jq(".tv-big-name"), "hj-slamin");
      } else J.burst("mote", pt.x, pt.y, 10, { speed: 260, g: -40, life: 0.9 });
      return;
    }
    var cards = els["tv-view"] ? els["tv-view"].querySelectorAll(".tv-swc.is-caught") : [];
    if (cards.length) { J.kick("catch"); playSfx(anyShimmer() ? "rare" : "catch", "swc" + S.a); }
    for (var i = 0; i < cards.length && i < 6; i++) {
      var p = J.center(cards[i]);
      J.ring(p.x, p.y, "#ffd166");
      J.burst("spark", p.x, p.y, 12, { speed: 520, life: 0.7 });
      jClass(cards[i], "hj-slamin");
    }
  }
  function moments(stage) {
    var J = window.HJ;
    if (!J || !S) return;
    var fin = !!(S.boss && S.boss.fin && (stage === "battle" || stage === "clash"));
    J.ember(fin); J.letterbox(fin);
    J.idle(stage !== "victory" && stage !== "defeat");
    if (stage !== jStage) { if (jStage && WIPE_STAGES[stage] && stage !== "victory" && stage !== "defeat") J.wipe(); jStage = stage; }
    var key = code + ":" + (S.t0 || 0) + ":" + S.a, at = cueAt();
    if (stage === "clash") J.at("c" + key, at, serverNow, clashFx);
    else if (stage === "result") J.at("r" + key, Math.max(at, revealPending() ? S.rt + revealMs() + 140 : 0), serverNow, catchFx);
    else if (stage === "hallwin") J.at("h" + key, at, serverNow, function () { setTimeout(function () { J.kick("big"); J.slam("BOSS DOWN!", "clear"); J.rain(150, 2.5); }, J.reduced ? 0 : 380); });
    else if (stage === "victory") J.at("v" + key, at, serverNow, function () { J.rain(150, 2.5); });
    else if (stage === "battle" && fin) {
      var fk = code + ":" + (S.t0 || 0) + ":" + S.boss.n;
      if (!finSeen[fk]) { finSeen[fk] = 1; J.at("f" + key, at, serverNow, function () { J.kick("big"); J.burst("ember", window.innerWidth / 2, window.innerHeight * 0.9, 40, { up: true, spread: 2.4, speed: 700, g: 120, life: 1.6 }); tone([196, 247, 294, 392], 160, "sawtooth", 0.05); }); }
    } else if (stage === "battle" && S.boss && S.boss.intent && S.boss.intent.need) J.at("b" + key, at, serverNow, function () { J.pulse("#ffd166"); });
    else if (stage === "battle" && S.tb >= 100) J.at("tb" + key, at, serverNow, function () { J.pulse("#7ae0ff"); playSfx("burstready", "tbb" + S.a); });
    if (stage === "hallwin" && S.hw && S.hw.rise) J.at("he" + key, at, serverNow, function () { playSfx("fanfare", "hfan" + S.a); });
  }

  function render() {
    if (!room) return;
    var h = halls();
    parseState();
    if (halls().stage === "lobby") forcedLobby = false;
    else if (forcedLobby && S && halls().stage && halls().stage !== "lobby" && typeof halls().start === "number" && halls().start > (S.sk || 0)) forcedLobby = false;
    var players = playerRows(room.players);
    setText(els["tv-room"], "Room " + code);
    setText(els["tv-join-small"], "Join: " + code);
    var stage = liveStage();
    tellShell(stage, false);
    watchEmptyParty(stage);

    if (stage === "lobby" || !S) {
      hideEmptyOverlay();
      screen("tv-lobby");
      setText(els["tv-code-big"], code);
      var url = joinUrl(code);
      setText(els["tv-link"], "Scan to join");
      drawQr(url);
      setText(els["tv-count"], players.length ? players.length + " player" + (players.length === 1 ? "" : "s") + " in" : "Waiting for players");
      els["tv-chips"].innerHTML = players.map(function (row) {
        var host = row.pid === room.hostId;
        return '<li class="tv-chip' + (host ? " is-host" : "") + '">' + esc(row.name) + (host ? ' <span class="tv-host-tag">host</span>' : "") + "</li>";
      }).join("");
      autoFirst(h, players);
      paintCfg(els["tv-lobby"]);
      paintModeNow();
      paintModeCards();
      var ft = W.featured ? W.featured(serverNow()) : null;
      var tro = 0;
      if (S && S.ach) Object.keys(S.ach).forEach(function (k) { tro += S.ach[k] || 0; });
      els["tv-dexline"].innerHTML = (ft ? '<div class="tv-feat-card"><span class="tv-feat-art">' + art(ft.id, {}) + '</span><span><span class="tv-feat-k">This week\'s featured</span><b>' + esc(ft.name) + "</b></span></div>" : "") +
        '<p class="tv-small-line tv-dex-chips"><span class="tv-wchip"><span class="tv-lantern"></span>' + esc((W.CREATURES || []).length) + '</span><span class="tv-wchip">' + (W.nodeIcon ? '<span class="tv-wico">' + W.nodeIcon("hall") + "</span>" : "") + "6</span>" + (tro ? '<span class="tv-wchip">' + ico("crown") + tro + "</span>" : "") + "</p>";
      paintStart(players, els["tv-start"], els["tv-start-note"]);
      paintCont(players);
      albumSync();
      paintAlbum();
      setupTitle(players);
      return;
    }
    if (els["tv-album-full"] && !els["tv-album-full"].hidden) openAlbum(false);
    albumSync();

    screen("tv-game");
    afterFirst();
    var gameEl = els["tv-game"], wantCls = /^(intro|battle|clash|victory|defeat)$/.test(stage) ? " is-arena" : "";
    if (gameEl && (gameEl.className.indexOf(" is-arena") >= 0) !== !!wantCls) gameEl.className = gameEl.className.replace(/ is-arena/g, "") + wantCls;
    reactions(h.rx);
    var spNow = S.spirit || 0;
    spirited = S.stage === "clash" && spNow > lastSpirit && lastSpiritA === S.a - 1;
    if ((S.stage === "clash" || S.stage === "battle") && spNow > lastSpirit && lastSpirit >= 0) crowd(Math.min(1, 0.3 + spNow * 0.12), "sp" + S.a + ":" + spNow);
    if (S.stage === "clash" || S.stage === "battle") { lastSpirit = spNow; lastSpiritA = S.a; } else lastSpirit = -1;
    if (stage === "result" && revealPending() && !revealTimer) {
      revealTimer = setTimeout(function () { revealTimer = 0; render(); }, Math.max(50, S.rt + revealMs() - serverNow() + 60));
    }
    stageSound(stage);
    maybeFlash();
    setText(els["tv-meta"], metaLine());
    setText(els["tv-side-kicker"], "Team");
    var side = sideHtml();
    if (els["tv-scores"].innerHTML !== side) els["tv-scores"].innerHTML = side;
    var gEl = $("tv-goals");
    if (gEl) {
      var gh = "";
      if ((S.goals || []).length && S.stage !== "victory" && S.stage !== "defeat" && S.stage !== "open" && (S.order || []).length <= 4) {
        var gd = S.goals.filter(function (g) { return g.done; }).length;
        var gn = S.goals.filter(function (g) { return !g.done; })[0];
        gh = '<p class="tv-goal-mini">' + ico("target") + "<b>" + gd + "/" + S.goals.length + "</b>" + (gn ? " " + esc(gn.txt) : " " + ico("check")) + "</p>";
      }
      if (gEl.innerHTML !== gh) gEl.innerHTML = gh;
    }
    var compact = (S.order || []).length > 4 ? "tv-scores is-compact" : "tv-scores";
    if (els["tv-scores"].className !== compact) els["tv-scores"].className = compact;
    paintClock();

    var html = "";
    try {
      if (stage === "open") html = viewOpen();
      else if (stage === "catch") html = viewCatch();
      else if (stage === "result") html = viewResult();
      else if (stage === "map") html = viewMap();
      else if (stage === "node") html = viewNode();
      else if (stage === "shop") html = viewShop();
      else if (stage === "event") html = viewEvent();
      else if (stage === "camp") html = viewCamp();
      else if (stage === "intro") html = viewIntro();
      else if (stage === "battle") html = viewBattle();
      else if (stage === "clash") html = viewClash();
      else if (stage === "hallwin") html = viewHallwin();
      else if (stage === "victory" || stage === "defeat") html = viewOver();
    } catch (e) {
      html = '<div class="tv-center"><p class="tv-lede">Loading…</p></div>';
    }
    var key = stage + ":" + S.a;
    var view = els["tv-view"];
    var overNow = stage === "victory" || stage === "defeat";
    if (!overNow) overOptsOpen = false;
    document.body.className = String(document.body.className || "").replace(/\s*is-halls-over-hold/g, "").replace(/\s*is-halls-over-results/g, "");
    if (overNow) document.body.className += overHoldActive() ? " is-halls-over-hold" : " is-halls-over-results";
    var vcls = "tv-view" + (overNow ? " is-over" : "");
    if (view.className !== vcls) view.className = vcls;
    if (key !== viewKey) {
      viewKey = key;
      view.style.webkitAnimation = "none"; view.style.animation = "none";
      void view.offsetWidth;
      view.style.webkitAnimation = ""; view.style.animation = "";
    }
    if (html !== viewHtml) {
      var hadFocus = document.activeElement && view.contains(document.activeElement) ? document.activeElement.getAttribute("data-cfg") || document.activeElement.id : "";
      viewHtml = html;
      view.innerHTML = html;
      if (hadFocus) {
        var back = view.querySelector('[data-cfg="' + hadFocus + '"]') || $(hadFocus);
        if (back) try { back.focus(); } catch (e) {}
      }
    }
    var again = $("tv-again");
    if (again) {
      if (!again.getAttribute("data-wired")) {
        again.setAttribute("data-wired", "1");
        again.addEventListener("click", askStart);
        wireCfg(view.querySelector(".tv-cfg"));
        var overOpts = $("tv-over-opts");
        var overCfg = $("tv-over-cfg");
        if (overOpts && overCfg) overOpts.addEventListener("click", function () { toggleOverOpts(); });
      }
      paintStart(players, again, $("tv-again-note"));
    }
    try { moments(stage); } catch (e) {}
  }


  var titleReady = false;
  var lastMenuAt = 0;
  var lastMenuI = -1;
  function menuItems() {
    var out = [];
    var ids = ["tv-start", "tv-cont", "tv-opts"];
    for (var i = 0; i < ids.length; i++) {
      var el = els[ids[i]];
      if (el && !el.hidden && !el.disabled && (el.offsetWidth || el.offsetHeight)) out.push(el);
    }
    return out;
  }
  function setupTitle(players) {
    var box = els["tv-lobby"];
    if (window.HallsTitle && box) {
      HallsTitle.start(box);
      if (els["tv-logo"] && !els["tv-logo"].getAttribute("data-logo")) {
        els["tv-logo"].innerHTML = HallsTitle.logoHtml();
        els["tv-logo"].setAttribute("data-logo", "1");
      }
    }
    var ready = !!(players && players.length);
    if (els["tv-press"]) els["tv-press"].hidden = ready;
    if (els["tv-title-menu"]) els["tv-title-menu"].hidden = !ready;
    try { if (window.HallsAudio && HallsAudio.setTrack) HallsAudio.setTrack("title"); } catch (e) {}
    var h = halls();
    if (h.menu && typeof h.menu.i === "number" && h.menu.at && h.menu.at > lastMenuAt) {
      lastMenuAt = h.menu.at;
      focusMenu(h.menu.i, true);
    } else if (ready && document.activeElement && document.activeElement.id !== "tv-start" && lastMenuI < 0) {
      var first = els["tv-start"];
      if (first && !first.disabled) try { first.focus(); } catch (e2) {}
    }
    fillModesPanel();
    polishTitleLobby();
    paintModeNow();
    paintModeCards();
    startTips();
    paintMenuCursor();
  }
  function paintMenuCursor() {
    var items = document.querySelectorAll(".tv-title-menu .tv-title-item");
    var active = document.activeElement;
    for (var i = 0; i < items.length; i++) {
      var on = items[i] === active && !items[i].hidden;
      if (on) items[i].className = items[i].className.replace(/\s*is-on\b/g, "") + " is-on";
      else items[i].className = items[i].className.replace(/\s*is-on\b/g, "");
    }
  }
  function focusMenu(i, quiet) {
    var items = menuItems();
    if (!items.length) return;
    if (i < 0) i = items.length - 1;
    if (i >= items.length) i = 0;
    lastMenuI = i;
    try { items[i].focus(); } catch (e) {}
    paintMenuCursor();
    if (!quiet) playSfx("menu", "m" + i + ":" + Date.now());
  }
  function writeMenu(i) {
    if (!roomRef) return;
    lastMenuI = i;
    lastMenuAt = serverNow();
    roomRef.child("halls/menu").set({ i: i, at: firebase.database.ServerValue.TIMESTAMP }).catch(function () {});
  }
  function menuIndexOf(el) {
    var items = menuItems();
    for (var i = 0; i < items.length; i++) if (items[i] === el) return i;
    return -1;
  }

  function polishTitleLobby() {
    var start = els["tv-start"];
    var opts = els["tv-opts"];
    var modes = els["tv-modes"];
    var panel = els["tv-opts-panel"];
    var modesPanel = els["tv-modes-panel"];
    if (start && start.textContent !== "Play") start.textContent = "Play";
    if (opts && opts.textContent !== "Settings") opts.textContent = "Settings";
    if (modes) {
      modes.hidden = true;
      modes.setAttribute("aria-hidden", "true");
    }
    if (panel) {
      var k = panel.querySelector(".tv-title-panel-k");
      if (k) k.textContent = "Settings";
      if (modesPanel && !panel.querySelector("#tv-settings-modes")) {
        var wrap = document.createElement("div");
        wrap.id = "tv-settings-modes";
        wrap.className = "tv-settings-modes";
        wrap.innerHTML = modesPanel.innerHTML.replace("tv-modes-back", "tv-settings-modes-back");
        panel.insertBefore(wrap, panel.firstChild ? panel.firstChild.nextSibling : null);
        wrap.addEventListener("click", function (ev) {
          var t = ev.target;
          while (t && t !== wrap && !(t.getAttribute && t.getAttribute("data-mode"))) t = t.parentNode;
          if (t && t.getAttribute && t.getAttribute("data-mode")) {
            var card = modesPanel.querySelector('[data-mode="' + t.getAttribute("data-mode") + '"]');
            if (card) card.click();
          }
        });
      }
    }
  }
  function fillModesPanel() {
    var box = els["tv-modes-panel"];
    if (!box || box.getAttribute("data-ready") === "1") return;
    var T = window.HallsTitle;
    var modes = T && T.MODES ? T.MODES : [];
    var html = '<p class="tv-title-panel-k">Modes</p><div class="tv-mode-list">';
    var i, m;
    for (i = 0; i < modes.length; i++) {
      m = modes[i];
      html += '<button type="button" class="tv-mode-card tv-focus" data-mode="' + m.id + '" id="tv-mode-' + m.id + '">' +
        (T && T.modeIcon ? T.modeIcon(m.id) : "") +
        '<span class="tv-mode-copy"><span class="tv-mode-name">' + esc(m.name) + "</span>" +
        '<span class="tv-mode-blurb">' + esc(m.blurb) + "</span>" +
        '<span class="tv-mode-pips">' + (T && T.pips ? T.pips(m.diff) : "") + "Difficulty · " +
        (T && T.pips ? T.pips(m.len) : "") + "Length · ~" + esc(String(m.mins)) + "m</span></span></button>";
    }
    html += '</div><button type="button" class="tv-title-item tv-focus" id="tv-modes-back">Back</button>';
    box.innerHTML = html;
    box.setAttribute("data-ready", "1");
    els["tv-modes-back"] = $("tv-modes-back");
    if (els["tv-modes-back"]) {
      els["tv-modes-back"].addEventListener("click", function () { kickMedia(); toggleModes(false); });
    }
    box.addEventListener("click", function (ev) {
      var t = ev.target;
      while (t && t !== box && !(t.getAttribute && t.getAttribute("data-mode"))) t = t.parentNode;
      if (t && t !== box && t.getAttribute) pickMode(t.getAttribute("data-mode"));
    });
  }
  function pickMode(id) {
    var T = window.HallsTitle;
    var modes = T && T.MODES ? T.MODES : [];
    var m = null, i;
    for (i = 0; i < modes.length; i++) if (modes[i].id === id) m = modes[i];
    if (!m || !roomRef) return;
    if (T && T.writeMode) T.writeMode(id);
    firstTouched = firstKey || "mode";
    roomRef.child("halls/cfg").set({ d: m.cfg.d, l: m.cfg.l, m: m.cfg.m }).catch(function () {});
    playSfx("ok", "mode");
    paintModeNow();
    paintModeCards();
    toggleModes(false);
  }
  function paintModeNow() {
    var el = els["tv-mode-now"];
    if (!el) return;
    var T = window.HallsTitle;
    setText(el, T && T.modeLabel ? T.modeLabel(cfgNow()) : "");
  }
  function paintModeCards() {
    var T = window.HallsTitle;
    var cur = T && T.modeOf ? T.modeOf(cfgNow()) : null;
    var cards = document.querySelectorAll("#tv-modes-panel [data-mode]");
    var i, on;
    for (i = 0; i < cards.length; i++) {
      on = !!(cur && cards[i].getAttribute("data-mode") === cur.id);
      cards[i].className = "tv-mode-card tv-focus" + (on ? " is-on" : "");
    }
  }
  function paintTitleInfo() {
    var T = window.HallsTitle;
    if (els["tv-title-tip"] && T && T.tipAt) setText(els["tv-title-tip"], T.tipAt(Date.now()));
    if (els["tv-title-best"]) {
      var n = albumCount(), wins = album.w || 0, cr = album.cr || 0, runs = album.r || 0;
      var title = albumTitle(n).name;
      if (runs || n || cr) {
        els["tv-title-best"].hidden = false;
        var bits = [];
        if (cr) bits.push(cr + (cr === 1 ? " Wild Crown" : " Wild Crowns"));
        if (wins) bits.push(wins + (wins === 1 ? " win" : " wins"));
        if (n) bits.push(n + " found · " + title);
        setText(els["tv-title-best"], bits.join(" · "));
      } else {
        els["tv-title-best"].hidden = true;
        setText(els["tv-title-best"], "");
      }
    }
    if (els["tv-title-ver"] && T && T.ver) {
      var v = T.ver();
      setText(els["tv-title-ver"], v ? "v" + v : "");
    }
  }
  var tipTimer = 0;
  function startTips() {
    paintTitleInfo();
    if (tipTimer) return;
    var reduced = window.HallsTitle && HallsTitle.flags && HallsTitle.flags().reduced;
    if (reduced) return;
    tipTimer = setInterval(function () { paintTitleInfo(); }, 7000);
  }
  function toggleModes(force) {
    if (force === true || force === false) modesOpen = force;
    else modesOpen = !modesOpen;
    if (modesOpen && optsOpen) toggleOpts(false);
    fillModesPanel();
    paintModeCards();
    var panel = els["tv-modes-panel"];
    if (panel) panel.className = modesOpen ? "tv-title-panel" : "tv-title-panel is-shut";
    if (els["tv-modes"]) els["tv-modes"].setAttribute("aria-expanded", modesOpen ? "true" : "false");
    if (modesOpen) {
      var cur = document.querySelector("#tv-modes-panel .tv-mode-card.is-on") || (panel && panel.querySelector(".tv-focus"));
      if (cur) try { cur.focus(); } catch (e) {}
    } else if (els["tv-modes"]) {
      try { els["tv-modes"].focus(); } catch (e2) {}
    }
    playSfx("ok", "modes");
  }

  function paintStart(players, btn, note) {
    var h = halls();
    var hostIn = !!(room && room.hostId && room.players && room.players[room.hostId]);
    var pending = startAsked && h.start && h.start >= startAsked - 5000 && (!S || !(S.sk >= h.start));
    var text = "";
    if (!players.length) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (pending) text = "Starting on the host's phone…";
    else if (NOINPUT) text = "The host starts from their phone";
    btn.disabled = !players.length || !hostIn || !!pending;
    if (note) setText(note, text);
    if (btn.disabled && document.activeElement === btn) { try { btn.blur(); } catch (e) {} }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body)) { try { btn.focus(); } catch (e2) {} }
  }

  function askStart() {
    if (!roomRef || !room) return;
    startAsked = serverNow();
    tone([523, 784], 80);
    roomRef.child("halls/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      var note = $("tv-again-note") || els["tv-start-note"];
      setText(note, "Couldn't start. Try again.");
    });
    render();
  }


  function saveLine(sum) {
    if (!sum) return "";
    var dname = (W.DIFFS && W.DIFFS[sum.d] && W.DIFFS[sum.d].name) || "Standard";
    var hall = "Hall " + sum.hall + " of " + sum.halls;
    var trail = sum.m === "first" ? "First Trail" : sum.m === "daily" ? "Daily" : "";
    var names = sum.names || "";
    return [trail || hall, trail ? hall : "", dname, names].filter(Boolean).join(" · ");
  }
  function paintCont(players) {
    var h = halls();
    var btn = els["tv-cont"];
    var sumEl = els["tv-cont-sum"];
    if (!btn) return;
    var on = !!h.hasSave && h.saveSum;
    btn.hidden = !on;
    if (sumEl) {
      sumEl.hidden = !on;
      if (on) setText(sumEl, saveLine(h.saveSum));
    }
    var hostIn = !!(room && room.hostId && room.players && room.players[room.hostId]);
    var pending = contAsked && h.cont && h.cont >= contAsked - 5000 && (!S || !(S.ck >= h.cont));
    btn.disabled = !on || !hostIn || !!pending || !players.length;
  }
  function askCont() {
    if (!roomRef || !room) return;
    var h = halls();
    if (!h.hasSave) return;
    contAsked = serverNow();
    tone([523, 784], 80);
    roomRef.child("halls/cont").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      contAsked = 0;
      setText(els["tv-start-note"], "Couldn't continue. Try again.");
    });
    render();
  }
  /* End screen Options: kept open across re-renders, opens in view (the recap trims down), Back closes it. */
  function toggleOverOpts(force) {
    overOptsOpen = force === true || force === false ? force : !overOptsOpen;
    viewHtml = "";
    render();
    var tgt = overOptsOpen ? els["tv-view"].querySelector("#tv-over-cfg .tv-seg.is-on") || els["tv-view"].querySelector("#tv-over-cfg .tv-focus") : $("tv-over-opts");
    if (tgt) { try { tgt.focus(); } catch (e) {} if (tgt.scrollIntoView) try { tgt.scrollIntoView(false); } catch (e2) {} }
    tone([overOptsOpen ? 660 : 520], 50);
  }
  function toggleOpts(force) {
    if (force === true || force === false) optsOpen = force;
    else optsOpen = !optsOpen;
    if (optsOpen && modesOpen) {
      modesOpen = false;
      if (els["tv-modes-panel"]) els["tv-modes-panel"].className = "tv-title-panel is-shut";
      if (els["tv-modes"]) els["tv-modes"].setAttribute("aria-expanded", "false");
    }
    var panel = els["tv-opts-panel"];
    if (panel) panel.className = optsOpen ? "tv-title-panel" : "tv-title-panel is-shut";
    if (els["tv-opts"]) els["tv-opts"].setAttribute("aria-expanded", optsOpen ? "true" : "false");
    if (optsOpen) {
      var first = panel && panel.querySelector(".tv-focus");
      if (first) try { first.focus(); } catch (e) {}
    } else if (els["tv-opts"]) {
      try { els["tv-opts"].focus(); } catch (e2) {}
    }
    playSfx("ok", "opts");
  }

  /* Inline SVG, not canvas: the canvas QR came out blank on Android TV
     WebView 66 (Fire TV class). One <path> scales with CSS, so no
     devicePixelRatio or backing-size maths. */
  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function") return;
    if (qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount();
    var quiet = 4;
    var total = count + quiet * 2;
    var d = "";
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
      }
    }
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    box.setAttribute("data-url", text);
    qrFor = text;
  }

  function randomCode() {
    var out = "";
    for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    return out;
  }

  function savedRoom() {
    try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; }
  }

  function saveRoom(value) {
    try { localStorage.setItem(ROOM_KEY, value); } catch (e) {}
  }

  function createRoom(tries) {
    if (creating && !tries) return;
    creating = true;
    tries = tries || 0;
    if (tries > 8) {
      creating = false;
      message("Couldn't open a room. Check the TV's internet, then reload.");
      return;
    }
    message("Opening a room…");
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (current) {
      if (current !== null) return undefined;
      return {
        createdAt: firebase.database.ServerValue.TIMESTAMP,
        tvId: uid,
        phase: "locked",
        round: 1,
        game: "halls",
        halls: { stage: "lobby" }
      };
    }, function (error, committed) {
      if (error || !committed) {
        createRoom(tries + 1);
        return;
      }
      creating = false;
      saveRoom(next);
      watch(next);
    }, false);
  }

  function openRoom() {
    var last = savedRoom();
    if (last.length !== 4) {
      createRoom(0);
      return;
    }
    message("Opening a room…");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      var alive = data && data.tvId === uid && data.game === "halls" &&
        !(typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS);
      if (alive) watch(last);
      else createRoom(0);
    }, function () {
      createRoom(0);
    });
  }

  function goHubMenu() {
    var q = [];
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    location.replace("tv-picker.html" + (q.length ? "?" + q.join("&") : ""));
  }

  function stageNow() {
    return liveStage();
  }
  function midGame() {
    var st = stageNow();
    return st && st !== "lobby" && st !== "victory" && st !== "defeat";
  }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: "halls", stage: st,
      inGame: midGame(), over: st === "victory" || st === "defeat", isHost: false, now: serverNow,
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leaveRoom("quit"); }
    };
  }
  var leaving = false;
  function leaveRoom(why) {
    if (leaving) return;
    leaving = true;
    var from = code, ref = roomRef, done = false;
    var go = function () { if (done) return; done = true; if (from && window.GnLife) window.GnLife.tvLeft(from); leaveNow(); };
    if (ref && room && !(room.life && room.life.closed)) {
      ref.child("life").update({ closed: serverNow(), why: why || (midGame() ? "menu" : "done"), pause: null }).then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }
  function leaveNow() {
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    code = "";
    qrFor = "";
    setText(els["tv-room"], "");
    goHubMenu();
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    try { history.replaceState(null, "", location.pathname + "?room=" + code + (EMU ? "&emu=1" : "") + viaQuery()); } catch (e) {}
    message("Finding room " + code + "…");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) {
        room = null;
        deadRoom("No room " + code + ".");
        return;
      }
      var data = snap.val() || {};
      if (typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) {
        deadRoom("Room " + code + " has expired.");
        return;
      }
      if (data.game !== "halls") {
        /* Another game's room (a typed code, or a phone that paired this TV): the main TV page shows those. */
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      clearTimeout(deadTimer);
      if (followGo(data)) return;
      room = data;
      if (data.life && data.life.closed) {
        if (NOINPUT) { if (window.GnLife) window.GnLife.tvLeft(code); deadRoom("That game ended."); return; }
        leaveRoom("");
        return;
      }
      render();
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
    }, function () {
      message("Lost the connection. Check the TV's internet.");
    });
  }

  /* Another game's room: tv.html (the main TV page) shows it. */
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, wheel: 1, close: 1, lobby: 1, dialin: 1 };
  function toRootTv(roomCode) {
    location.replace("tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }

  /* A room that ended or never existed. With a remote, the viewer presses
     Change room. With ?via (no input), open a fresh room after a moment. */
  var deadTimer = 0;
  function deadRoom(text) {
    clearTimeout(deadTimer);
    if (!VIA) { message(text + " Press Change room to open a new one."); return; }
    message(text + " Opening a new room…");
    var from = code;
    deadTimer = setTimeout(function () {
      if (code !== from) return;
      if (roomRef) roomRef.off();
      roomRef = null;
      room = null;
      createRoom(0);
    }, 3000);
  }

  var bridgeSent = "";
  function tellShell(stage, force) {
    if (!BRIDGE || !code || !room) return;
    var key = code + "|halls|" + stage;
    if (!force && key === bridgeSent) return;
    bridgeSent = key;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: "halls", stage: stage, via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { tellShell((room && (S ? S.stage : halls().stage)) || "lobby", true); });

  /* A host phone typed this TV's code: it points rooms/{tv code}/go at its own
     room and names this TV as that room's tvId. Move over to it. */
  var going = "";
  function followGo(data) {
    var next = data && data.go;
    if (!next || !uid || data.tvId !== uid || next === code || going === next) return false;
    if (!/^[A-Z]{4}$/.test(next)) return false;
    going = next;
    var from = code;
    db.ref("rooms/" + next).once("value", function (snap) {
      var target = snap.val();
      going = "";
      if (from !== code) return;
      var ok = target && target.tvId === uid && !(target.life && target.life.closed) &&
        (target.game === "halls" || ROOT_GAMES[target.game]) &&
        !(typeof target.createdAt === "number" && target.createdAt < serverNow() - TWELVE_HOURS);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game !== "halls") { toRootTv(next); return; }
      saveRoom(next);
      watch(next);
    }, function () { going = ""; });
    return false;
  }

  function focusables() {
    var lobbyOn = els["tv-lobby"] && !els["tv-lobby"].hidden;
    var scope = document;
    if (lobbyOn && modesOpen && els["tv-modes-panel"]) scope = els["tv-modes-panel"];
    else if (lobbyOn && optsOpen && els["tv-opts-panel"]) scope = els["tv-opts-panel"];
    else if (lobbyOn && els["tv-title-menu"] && !els["tv-title-menu"].hidden) scope = els["tv-title-menu"];
    var list = scope.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if ((el.offsetWidth || el.offsetHeight) && !el.disabled) out.push(el);
    }
    if (lobbyOn && !optsOpen && scope === els["tv-title-menu"]) {
      var extra = document.getElementById("tv-album-open");
      if (extra && (extra.offsetWidth || extra.offsetHeight) && !extra.disabled) out.push(extra);
    }
    if (!out.length) {
      list = document.querySelectorAll(".tv-focus");
      for (i = 0; i < list.length; i++) {
        el = list[i];
        if ((el.offsetWidth || el.offsetHeight) && !el.disabled) out.push(el);
      }
    }
    return out;
  }

  /* Remote Back: same as the on-screen Back button (mid-game, gn-life.js asks Pause or Quit first). */
  document.addEventListener("keydown", function (event) {
    var key = event.key || "";
    var kc = event.keyCode;
    if (event.defaultPrevented || !(kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack")) return;
    event.preventDefault();
    if (modesOpen) { toggleModes(false); return; }
    if (optsOpen) { toggleOpts(false); return; }
    if (overOptsOpen && S && (S.stage === "victory" || S.stage === "defeat")) { toggleOverOpts(false); return; }
    leave();
  });

  document.addEventListener("keydown", function (event) {
    var key = event.key || "";
    var kc = event.keyCode;
    var back = key === "ArrowUp" || key === "ArrowLeft" || kc === 37 || kc === 38;
    var fwd = key === "ArrowDown" || key === "ArrowRight" || kc === 39 || kc === 40;
    if (!back && !fwd) return;
    var active = document.activeElement;
    if (active && active.tagName === "INPUT" && (kc === 37 || kc === 39) && active.value) return;
    var list = focusables();
    if (!list.length) return;
    var at = list.indexOf(active);
    var next = at === -1 ? 0 : (at + (fwd ? 1 : -1) + list.length) % list.length;
    list[next].focus();
    event.preventDefault();
    var lobbyOn = els["tv-lobby"] && !els["tv-lobby"].hidden;
    if (lobbyOn) {
      playSfx("menu", "mv" + next);
      var idx = menuIndexOf(list[next]);
      if (idx >= 0) writeMenu(idx);
      paintMenuCursor();
    }
  });

  els["tv-code"].addEventListener("input", function () {
    var next = normalizeCode(els["tv-code"].value);
    if (els["tv-code"].value !== next) els["tv-code"].value = next;
  });

  els["tv-form"].addEventListener("submit", function (event) {
    event.preventDefault();
    var next = normalizeCode(els["tv-code"].value);
    if (next.length !== 4) {
      els["tv-code"].focus();
      return;
    }
    try { els["tv-code"].blur(); } catch (e) {}
    watch(next);
  });

  els["tv-change"].addEventListener("click", leave);
  els["tv-new"].addEventListener("click", function () { createRoom(0); });
  els["tv-start"].addEventListener("click", function () { kickMedia(); askStart(); });
  if (els["tv-cont"]) els["tv-cont"].addEventListener("click", function () { kickMedia(); askCont(); });
  if (els["tv-opts"]) els["tv-opts"].addEventListener("click", function () { kickMedia(); toggleOpts(true); });
  if (els["tv-opts-back"]) els["tv-opts-back"].addEventListener("click", function () { kickMedia(); toggleOpts(false); });
  if (els["tv-modes"]) els["tv-modes"].addEventListener("click", function () { kickMedia(); toggleModes(true); });
  if (els["tv-title-menu"]) {
    els["tv-title-menu"].addEventListener("click", function (ev) {
      var t = ev.target;
      if (t && t.id === "tv-start") playSfx("ok", "start");
      if (t && t.id === "tv-cont") playSfx("ok", "cont");
    });
    els["tv-title-menu"].addEventListener("focusin", function () { paintMenuCursor(); });
  }
  els["tv-sound"].addEventListener("click", toggleSound);
  /* gn-wake and music both need a user gesture on TVs that block autoplay.
     The TV often never gets a click if the game is started from a phone, so
     also hook remote keys and any pointer. */
  ["pointerdown", "mousedown", "click", "touchstart", "touchend", "keydown", "keyup"].forEach(function (ev) {
    document.addEventListener(ev, kickMedia, true);
  });
  wireCfg(els["tv-lobby"]);
  if (els["tv-album"]) els["tv-album"].addEventListener("click", function (ev) {
    var t = ev.target;
    while (t && t !== els["tv-album"] && t.id !== "tv-album-open") t = t.parentNode;
    if (t && t.id === "tv-album-open") openAlbum(true);
  });

  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement;
    var doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try {
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) {}
  });

  window.addEventListener("resize", function () {
    qrFor = "";
    if (room) render();
  });

  function boot() {
    if (!window.firebase) {
      message("Couldn't load. Check the TV's internet, then reload.");
      return;
    }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) {
      var value = snap.val();
      offset = typeof value === "number" ? value : 0;
    });
    if (window.HJ) window.HJ.init(document.querySelector(".tv-main"));
    makeRxBox();
    paintSound();
    /* gn-wake.js now captures its own script URL at load (OWN_SRC), so a
       synchronous kick from this file no longer resolves to tv.js.webm. */
    kickMedia();
    startClock();
    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting…" : "Opening a room…");
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else openRoom();
    });
    auth.signInAnonymously().catch(function () {
      if (!started) message("Couldn't connect. Check the TV's internet, then reload.");
    });
  }

  boot();
})();
