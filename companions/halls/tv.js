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
    "tv-lobby", "tv-code-big", "tv-link", "tv-count", "tv-chips", "tv-qr", "tv-dexline",
    "tv-game", "tv-meta", "tv-clock", "tv-view", "tv-side-kicker", "tv-scores", "tv-join-small",
    "tv-new", "tv-start", "tv-start-note", "tv-flash", "tv-album", "tv-album-full"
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
  var wakeLock = null;
  var uid = "";
  var creating = false;
  var startAsked = 0;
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

  function baseDir() {
    return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
  }

  function joinUrl(roomCode) {
    return baseDir() + "companions/halls/?room=" + roomCode + (EMU ? "&emu=1" : "");
  }

  function serverNow() { return Date.now() + offset; }
  function typeInfo(id) { return (W.typeInfo && W.typeInfo(id)) || { id: id, name: id, color: "#e8b84a", ink: "#2a1e08" }; }
  function creature(id) { return W.creature ? W.creature(id) : null; }
  function hallInfo(n) { return (W.hallInfo && W.hallInfo(n)) || { name: "A hall", keeper: "The keeper", typ: "ember", ph: [], line: "", trick: "" }; }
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
  function paintSound() {
    setText(els["tv-sound"], soundOn ? "Sound on" : "Sound off");
    els["tv-sound"].setAttribute("aria-pressed", soundOn ? "true" : "false");
  }
  function toggleSound() {
    soundOn = !soundOn;
    try { localStorage.setItem(SOUND_KEY, soundOn ? "on" : "off"); } catch (e) {}
    paintSound();
    if (soundOn) tone([660, 990], 90);
  }
  var master = null;
  function tone(freqs, ms, type, vol) {
    if (!soundOn) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audio) audio = new Ctx();
      if (audio.state === "suspended" && audio.resume) audio.resume();
      var t = audio.currentTime;
      /* v5e: one compressor on the master so stacked stingers don't clip; +/-6% pitch so repeats don't fatigue */
      if (!master) { try { master = audio.createDynamicsCompressor(); master.connect(audio.destination); } catch (e) { master = audio.destination; } }
      var pv = 0.94 + Math.random() * 0.12;
      for (var i = 0; i < freqs.length; i++) {
        var o = audio.createOscillator();
        var g = audio.createGain();
        o.type = type || "triangle";
        o.frequency.value = freqs[i] * pv;
        var at = t + i * (ms / 1000);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.setValueAtTime(vol || 0.07, at);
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
    var k = st && S ? st + ":" + S.a : "";
    if (st === "result" && soundKey === "hold:" + (S && S.a) && revealPending()) return;
    if (!k || k === soundKey) return;
    var first = !soundKey;
    soundKey = k;
    if (first) return;
    if (st === "catch") tone([520, 780], 70);
    else if (st === "result") {
      if (revealPending()) { tone([262, 277, 262, 294], 300, "triangle", 0.05); soundKey = "hold:" + S.a; return; }
      if (anyCaught()) tone([660, 830, 990, 1320], 90); else tone([440, 330], 140, "sawtooth", 0.05);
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
    var el = els["tv-flash"];
    el.className = "tv-flash" + (kind ? " is-" + kind : "");
    el.innerHTML = "<span>" + esc(text) + "</span>";
    show(el, false);
    void el.offsetWidth;
    show(el, true);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { show(el, false); }, 2300);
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
    if (S.ev && S.ev.at && serverNow() - S.ev.at < 6000 && flashKey !== "ev" + S.ev.at && flashKey) { flash("ev" + S.ev.at, S.ev.t === "goal" ? "Room goal done! +3c each" : S.ev.txt, S.ev.t === "goal" ? "bloom" : "gift"); return; }
    if (st === "catch" && S.cr && S.cr.why === "victory" && S.sight && S.sight.id === S.feat) { flash("ft" + S.a, "This week's Wanderer!", "shimmer"); return; }
    if (st === "catch" && S.cr && S.cr.why === "victory" && !S.sight) { flash("fr" + S.a, "Freed from the hall!"); return; }
    if (st === "camp") { flash("cp" + S.a, "Camp Game!", "bloom"); return; }
    if (st === "result" && revealPending()) return;
    if (st === "clash" && S.clash && S.clash.sec) { flash("ws" + S.a, "WEAK SPOT!", "shimmer"); crowd(0.8, "ws" + S.a); return; }
    if (st === "clash" && S.clash && S.clash.team && S.clash.team.ok && S.clash.team.k === "crown") { var cdone = S.boss && S.boss.fin > 3; flash("cr" + S.a, cdone ? "CROWN BREAK!" : ((W.CROWN || [])[(S.boss.fin || 2) - 2] || {}).name + "!", "shimmer"); crowd(1, "cr" + S.a); return; }
    if (st === "battle" && S.boss && S.boss.intent && S.boss.intent.k === "crown") { flash("cf" + S.a, "CROWN FINALE " + S.boss.intent.step + "/3", "boss"); return; }
    if (st === "clash" && S.clash && S.clash.team && S.clash.team.ok) { flash("tb" + S.a, TEAM_OK[S.clash.team.k] || "TEAM BLOCK!", "bloom"); crowd(0.9, "tb" + S.a); return; }
    if (st === "battle" && S.boss && S.boss.intent && S.boss.intent.need) { flash("tm" + S.a, "TEAM MOVE!", "boss"); return; }
    if (st === "clash" && S.clash && S.clash.duo) { flash("du" + S.a, "DUO: " + S.clash.duo + "!", "bloom"); return; }
    if (st === "clash" && S.clash && S.clash.raid && !hasLine(S.clash.lines, "teamcombo")) { flash("ra" + S.a, "ROSTER RALLY!", "bloom"); return; }
    if (st === "catch" && S.sight) flash("si" + S.a, ((creature(S.sight.id) || {}).rarity >= 3 ? "Wanderer sighted!" : "Rare sighting!"), "shimmer");
    else if (st === "catch" && S.wm && Object.keys(S.wm).length > 1) flash("sw" + S.a, "Swarm! Everyone toss!");
    else if (st === "result" && S.sres && S.sres.ok) flash("sr" + S.a, "Caught together!", "shimmer");
    else if (st === "result" && anyShimmer()) flash("sh" + S.a, "Shimmering catch!", "shimmer");
    else if (st === "clash" && S.clash && hasLine(S.clash.lines, "teamcombo")) flash("tc" + S.a, "TEAM COMBO!", "bloom");
    else if (st === "clash" && S.clash && hasLine(S.clash.lines, "revive")) flash("rv" + S.a, "Back on their feet!", "bloom");
    else if (st === "intro" && S.boss) flash("in" + S.a, hallInfo(S.boss.n).final ? "Final keeper!" : "Keeper!", "boss");
    else if (st === "clash" && S.clash && hasLine(S.clash.lines, "bloom")) flash("bl" + S.a, "Bloom!", "bloom");
    else if (st === "clash" && S.clash && hasLine(S.clash.lines, "phase")) flash("ph" + S.a, "Phase shift!", "boss");
    else if (st === "hallwin") flash("hw" + S.a, "Hall cleared!");
    else if (st === "victory") flash("v" + S.a, "Victory!");
    else if (st === "defeat") flash("d" + S.a, "The run ends", "boss");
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
  function gameName(g) { return g === "rhythm" ? "Rhythm toss: tap the beat" : g === "aim" ? "Aimed toss: lock the lines" : "Timing toss: stop in the gold"; }
  function optLabel(o) {
    if (o.k === "patch") return "Wild swarm";
    if (o.k === "event") return "Mystery";
    return (W.NODES[o.k] || {}).name || o.k;
  }
  function optText(o) {
    if (o.k === "patch") return "A wild creature for everyone at once. Likely " + typeInfo(o.t).name + ".";
    return (W.NODES[o.k] || {}).text || "";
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
        var st = { ember: "burn", brine: "soak", bramble: "snare", glimmer: "daze", gloam: "hush" }[it.t];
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
  /* Lantern Twin and the oven rescue get their own little bars under the keeper. */
  function mechBars(b) {
    var h = "";
    if (b.fin) {
      var steps = (W.CROWN || []).map(function (c, i) { var cls = b.fin > i + 1 ? " is-done" : b.fin === i + 1 ? " is-now" : ""; return '<span class="tv-crown-step' + cls + '">' + esc(c.name) + "</span>"; }).join("");
      h += '<div class="tv-mech is-crown"><span class="tv-mech-n">Crown Finale</span><span class="tv-crown-steps">' + steps + "</span>" + (b.fm ? '<span class="tv-mech-v">try ' + esc(b.fm + 1) + "</span>" : "") + "</div>";
    }
    var sp = spiritsList();
    if (sp.length && S.stage === "battle") h += '<div class="tv-mech is-spirits"><span class="tv-mech-n">Spirits</span><span class="tv-spirits">' + sp.map(function (pid) { return '<span class="tv-spirit-chip">' + dot(pid) + esc(nameOf(pid)) + "</span>"; }).join("") + '</span><span class="tv-mech-v">Sparks, Wisp guard or Cheer' + (sp.length >= 2 ? " · chorus!" : "") + "</span></div>";
    if (b.tw && b.tw.hp > 0) h += '<div class="tv-mech is-twin"><span class="tv-mech-n">' + esc(b.tw.n) + " · pop it first</span>" + bar(b.tw.hp, b.tw.mx, "tv-twin-bar") + '<span class="tv-mech-v">' + esc(b.tw.hp) + " / " + esc(b.tw.mx) + "</span></div>";
    if (b.cap) {
      var left = Math.max(0, b.cap.need - b.cap.got);
      h += '<div class="tv-mech is-rescue"><span class="tv-mech-n">Rescue ' + dot(b.cap.u) + esc(nameOf(b.cap.u)) + "'s " + esc(b.cap.nm) + "</span>" + bar(b.cap.got, b.cap.need, "tv-rescue-bar") + '<span class="tv-mech-v">' + esc(left) + " more · " + esc(b.cap.left) + " turn" + (b.cap.left === 1 ? "" : "s") + "</span></div>";
    }
    return h;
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
  var TITLES = [[0, "Trail Rookies"], [8, "Patch Rangers"], [16, "Hall Breakers"], [26, "Keeper Friends"], [36, "Wild Wardens"], [46, "Crown Keepers"]];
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
    box.innerHTML = '<p class="tv-kicker">Team album · this TV</p>' +
      '<p class="tv-album-t"><b>' + esc(n) + "</b> / " + esc(tot) + ' found · <span class="tv-album-rank">' + esc(t.name) + "</span></p>" +
      '<div class="tv-adots">' + albumDots() + "</div>" +
      '<p class="tv-album-s">' + esc(album.cr) + " crown" + (album.cr === 1 ? "" : "s") + " · " + esc(album.r) + " run" + (album.r === 1 ? "" : "s") + (t.next ? " · next title at " + esc(t.next[0]) : "") + "</p>" +
      '<button type="button" class="tv-btn tv-focus tv-album-open" id="tv-album-open">Open album</button>';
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
      return '<span class="tv-acard' + (got ? " is-" + esc(c.typ) : "") + (got === 2 ? " is-sh" : "") + '">' + (got ? esc(c.name) + (pe ? '<small>' + esc(pe) + "</small>" : "") : "???") + "</span>";
    }).join("");
    o.innerHTML = '<div class="tv-album-box"><p class="tv-kicker">Team album · kept on this TV across every game</p>' +
      '<h1 class="tv-title">' + esc(t.name) + '</h1><p class="tv-lede">' + esc(n) + " of " + esc((W.CREATURES || []).length) + " creatures found · " + esc(album.cr) + " Wild Crown" + (album.cr === 1 ? "" : "s") + " · " + esc(album.w) + " wins in " + esc(album.r) + " runs</p>" +
      '<p class="tv-akeeps">' + keepers + '</p><div class="tv-acards">' + cards + "</div>" +
      '<button type="button" class="tv-btn tv-gold tv-focus" id="tv-album-close">Close album</button></div>';
    o.hidden = false;
    var cb = $("tv-album-close");
    if (cb) { cb.addEventListener("click", function () { openAlbum(false); }); cb.focus(); }
  }
  function route() {
    if (!S || !S.map) return "";
    var out = "";
    S.map.fl.forEach(function (fl, i) {
      var cls = i < S.map.f ? " is-done" : i === S.map.f ? " is-now" : "";
      if (fl.h) {
        var h = hallInfo(fl.h);
        out += '<li class="tv-rt' + cls + '"><span class="tv-rt-ico is-hall">' + (W.nodeIcon ? W.nodeIcon("hall") : "") + '</span><span class="tv-rt-name">' + esc(h.name) + "</span></li>";
      } else {
        var ch = fl.p >= 0 ? fl.o[fl.p] : null;
        var hs = !ch && fl.o.some(function (o) { return o.k === "sight"; });
        out += '<li class="tv-rt' + cls + (hs ? " has-sight" : "") + '"><span class="tv-rt-ico">' + (ch && W.nodeIcon ? W.nodeIcon(ch.k) : hs && W.nodeIcon ? W.nodeIcon("sight") : '<span class="tv-rt-q">?</span>') + '</span><span class="tv-rt-name">' + (ch ? esc(optLabel(ch)) : hs ? "Sighting" : "") + "</span></li>";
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
  function readyLine(kind) {
    var ins = inputsNow();
    var pres = presentIds();
    var n = 0;
    var chips = pres.map(function (pid) {
      var done = ins[pid] && ins[pid].k === kind && (kind !== "vote" || typeof ins[pid].q === "number" || S.stage !== "camp");
      if (done) n++;
      return '<span class="tv-rchip' + (done ? " is-done" : "") + '">' + dot(pid) + esc(nameOf(pid)) + (done ? " ✓" : "") + "</span>";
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
      return '<p class="tv-goal' + (g.done ? " is-done" : "") + '">' + (g.done ? "✓ " : "○ ") + esc(g.txt) + "</p>";
    }).join("") + "</div>";
  }
  function featLine() {
    var f = S && S.feat ? creature(S.feat) : (W.featured ? W.featured(serverNow()) : null);
    if (!f) return "";
    return '<div class="tv-feat"><span class="tv-feat-art">' + art(f.id, { still: true }) + '</span><span><b>This week\'s Wanderer: ' + esc(f.name) + "</b><br>It shows up halfway up the halls. Catch it together!</span></div>";
  }
  function presentIds() {
    var on = halls().on || {};
    return ((S && S.order) || []).filter(function (pid) { return S.P[pid] && room.players && room.players[pid] && on[pid] !== false; });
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
    if (!m) return "";
    return '<div class="tv-mod"><p class="tv-mod-k">' + (S.day ? "Daily trail " + esc(S.day) + " · " : "Trail modifier · ") + esc(m.name) + '</p><p class="tv-mod-t">' + esc(m.text) + "</p></div>";
  }
  /* ---------- v5: live toss lanes, reveal, secrets, team moves ---------- */
  function revealMs() { return (S && S.rv) || 2600; }
  function revealPending() { return !!(S && S.stage === "result" && S.slow && typeof S.rt === "number" && serverNow() < S.rt + revealMs()); }
  function grade(q) { return q >= 90 ? "PERFECT" : q >= 60 ? "Nice" : q >= 30 ? "OK" : "Miss"; }
  /* The phone's meter is deterministic (round start + per-player phase), so
     the TV runs the same puck as a CSS animation: no per-frame JS, no writes. */
  function lane(pid, g, inp) {
    if (inp && inp.k === "toss" && g === "shy" && inp.q === 0) return '<div class="tv-lane is-locked is-spook"><span class="tv-lane-q">MOVED TOO SOON!</span></div>';
    if (inp && inp.k === "toss" && g === "net") {
      var nq = typeof inp.q === "number" ? inp.q : 0;
      return '<div class="tv-lane is-locked is-net' + (nq >= 50 ? " is-good" : "") + '"><span class="tv-net-fill" style="width:' + Math.max(0, Math.min(100, nq)) + '%"></span><span class="tv-lane-q">held ' + esc(nq) + "%</span></div>";
    }
    if (inp && inp.k === "toss") {
      var q = typeof inp.q === "number" ? inp.q : 0;
      return '<div class="tv-lane is-locked' + (q >= 90 ? " is-perfect" : q >= 60 ? " is-good" : "") + '"><span class="tv-lane-q">' + grade(q) + " " + esc(q) + "</span></div>";
    }
    if (g === "net") return '<div class="tv-lane is-net"><span class="tv-lane-t">holding the net…</span></div>';
    if (g === "shy") return '<div class="tv-lane is-shy"><span class="tv-lane-t">still…</span></div>';
    if (g === "rhythm") return '<div class="tv-lane is-drum"><span class="tv-pulse"></span><span class="tv-lane-t">drumming…</span></div>';
    if (g === "aim") return '<div class="tv-lane is-aim"><span class="tv-sweep"></span><span class="tv-lane-t">aiming…</span></div>';
    var ph = E.meterPhase ? E.meterPhase(pid) : 0;
    var el = serverNow() - ((S.tc || serverNow()) + ph);
    var e = ((el % 2600) + 2600) % 2600;
    var d = "-" + e + "ms";
    return '<div class="tv-lane" data-pid="' + esc(pid) + '"><span class="tv-lane-gold"></span><span class="tv-run" style="-webkit-animation-delay:' + d + ";animation-delay:" + d + '"><span class="tv-puck" style="background:' + colorOf(pid) + '"></span></span></div>';
  }
  /* The TV only ever sees the public bits: pt (revealed type) and hw (hint word). */
  function secretLine() {
    var sc = S.sec;
    if (!sc || !S.boss) return "";
    if (sc.hit && sc.pt) return '<p class="tv-secret is-found">Weak spot found: ' + typBadge(sc.pt) + " hits extra hard</p>";
    var tn = S.boss.tn || 0;
    var txt = sc.pt ? "Nobody used it, so here it is: " + esc(S.boss.name) + " is weak to " + typBadge(sc.pt) :
      sc.ef && sc.hw ? "The secret got lost on the way to " + dot(sc.u) + "<b>" + esc(nameOf(sc.u)) + "</b>'s phone, so here's an early hint: " + esc(sc.hw) + "!" :
      tn >= 3 && sc.hw ? dot(sc.u) + "<b>" + esc(nameOf(sc.u)) + "</b> knows the weak spot. Hint: " + esc(sc.hw) + "!" :
      tn >= 2 ? "Psst… " + dot(sc.u) + "<b>" + esc(nameOf(sc.u)) + "</b> knows the keeper's secret weak spot. Ask them!" :
      "One of your phones holds the keeper's <b>secret weak spot</b>. Who has it?";
    return '<p class="tv-secret">' + txt + "</p>";
  }
  function teamBox() {
    var it = S.boss && S.boss.intent;
    if (!it || !it.need) return "";
    var ins = inputsNow();
    var who = [];
    presentIds().forEach(function (pid) {
      var v = ins[pid];
      if (!v || v.k !== "act") return;
      var c = it.k === "crown" ? (it.act === "cheer" ? (v.v === "cheer" || v.v === "spirit") : it.act === "guard" ? (v.v === "guard" || v.v === "wisp") : (v.v === "strike" || v.v === "sig" || v.v === "bloom" || (v.v === "spirit" && v.q >= 35))) :
        it.k === "stampede" && v.v === "wisp" ? true :
        it.k === "howl" ? (v.v === "cheer" || v.v === "spirit") : it.k === "pincer" ? (v.v === "guard" && (pid === it.u || pid === it.u2)) : it.act === "guard" ? v.v === "guard" : (v.v === "strike" || v.v === "sig" || v.v === "bloom");
      if (c) who.push(pid);
    });
    var met = who.length >= it.need;
    var word = it.k === "howl" || (it.k === "crown" && it.act === "cheer") ? "Cheers" : it.k === "pincer" ? "Targets guarding" : it.act === "guard" ? "Guards" : "Strikers";
    return '<div class="tv-teambox' + (met ? " is-met" : "") + '"><span class="tv-teambox-k">' + (it.tut ? "Practice team move" : it.k === "crown" ? "Crown finale" : "Team move") + '</span><b>' + word + " " + esc(Math.min(who.length, 9)) + " / " + esc(it.need) + "</b>" +
      who.map(function (pid) { return '<span class="tv-rchip is-done">' + dot(pid) + esc(nameOf(pid)) + "</span>"; }).join("") +
      (met ? "<span>Ready!</span>" : "<span>Talk it out!</span>") + "</div>";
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
    return '<div class="tv-center tv-hold"><p class="tv-kicker">' + (S.sres ? "The charm is thrown" : "Rare toss") + '</p><h1 class="tv-title">Will it hold…?</h1><div class="tv-hold-row">' + cards + "</div></div>";
  }
  function viewOpen() {
    var rounds = S.order.length <= 2 ? 3 : 2;
    if (S.mod === "swarm") rounds++;
    if (S.cfg && S.cfg.m === "first") rounds = S.order.length <= 1 ? 3 : 2;
    var first = (S.runs || 1) === 1 || (S.cfg && S.cfg.m === "first");
    var edge = '<div class="tv-goals-b tv-edge"><p class="tv-kicker">Type edge</p><p class="tv-goal">' + typBadge("ember") + " › " + typBadge("bramble") + " › " + typBadge("brine") + " › " + typBadge("ember") + '</p><p class="tv-goal">' + typBadge("glimmer") + " ‹›  " + typBadge("gloam") + "</p></div>";
    var how = first ? '<div class="tv-howto">' +
      '<div class="tv-how"><span class="tv-how-n">1</span><b>Catch</b><span>Everyone plays a quick toss game on their phone at the same time.</span></div>' +
      '<div class="tv-how"><span class="tv-how-n">2</span><b>Choose the trail</b><span>Vote where to go: wild patches, rest, the trader, mysteries.</span></div>' +
      '<div class="tv-how"><span class="tv-how-n">3</span><b>Team up in the halls</b><span>Read the keeper\'s next move. Strike, Guard and Cheer together.</span></div>' +
      "</div>" : "";
    return '<div class="tv-center' + (first ? " tv-open-first" : "") + '"><p class="tv-kicker">' + (S.cfg && S.cfg.m === "first" ? esc((W.FIRST || {}).name || "First Trail") + " · about 6 minutes" : "Run " + esc(S.runs || 1) + " · " + esc((W.DIFFS[S.cfg.d] || {}).name || "")) + "</p>" +
      '<h1 class="tv-title">' + (first ? "How to play Wild Halls" : "Into the wild") + '</h1><p class="tv-lede">' + (first ? "Grab your phones! A swarm is coming: " + rounds + " round" + (rounds === 1 ? "" : "s") + ", everyone at once." : "A swarm is coming! Everyone gets their own wild creature at the same time, " + rounds + " rounds in a row. Grab your phones!") + "</p>" +
      how + '<div class="tv-open-row">' + goalsBlock(S.goals, "This run's room goals") + (first ? edge : featLine()) + "</div>" + (first ? "" : modLine()) + "</div>";
  }
  function viewCatch() {
    var ins = inputsNow();
    if (S.sight) {
      var w = S.sight;
      var info = creature(w.id) || { name: "?", typ: "ember", rarity: 2, blurb: "" };
      var tossed = presentIds().map(function (pid) {
        var done = ins[pid] && ins[pid].k === "toss";
        return '<span class="tv-tosser' + (done ? " is-done" : "") + '">' + dot(pid) + esc(nameOf(pid)) + (done ? " ✓" : "") + "</span>";
      }).join("");
      var featNow = S.cr && S.cr.why === "victory" && w.id === S.feat;
      var enc = w.k ? (W.ENCOUNTERS || {})[w.k] : null;
      var shy = "";
      if (w.k === "shy") {
        var wait = Math.max(0, ((S.tc || serverNow()) + (w.at || 3000)) - serverNow());
        var dl = (wait / 1000).toFixed(2) + "s";
        shy = '<div class="tv-shy"><span class="tv-shy-hush" style="-webkit-animation-delay:' + dl + ";animation-delay:" + dl + '">SHHH… stay still</span><span class="tv-shy-now" style="-webkit-animation-delay:' + dl + ";animation-delay:" + dl + '">NOW! TOSS!</span></div>';
      }
      return '<div class="tv-spot tv-sight is-' + esc(info.typ) + (w.sh ? " is-shimmer" : "") + '">' +
        '<div class="tv-spot-art"><span class="tv-anim">' + art(w.id, { shimmer: !!w.sh }) + '</span><span class="tv-charm-idle"></span></div>' +
        '<div class="tv-spot-info"><p class="tv-kicker tv-sight-k' + (enc ? " is-" + esc(w.k) : "") + '">' + (enc ? esc(enc.name) : featNow ? "This week's Wanderer!" : info.rarity >= 3 ? "A Wanderer appears!" : "A rare sighting!") + "</p>" +
        '<p class="tv-big-name">' + esc(info.name) + "</p>" + typBadge(info.typ) + '<span class="tv-rar r' + Math.min(2, info.rarity) + '">' + (info.rarity >= 3 ? "Wanderer" : rarityWord(info.rarity)) + '</span><span class="tv-lv">Lv ' + esc(w.lv || 1) + "</span>" +
        (enc ? "" : '<p class="tv-blurb">' + esc(info.blurb) + "</p>") +
        '<p class="tv-turn">' + (enc ? esc(enc.text) : "Everyone toss! The best toss throws. Every toss of 50+ helps.") + "</p>" + shy +
        '<p class="tv-tossers">' + tossed + "</p>" + '<div class="tv-lanes">' + presentIds().slice(0, 6).map(function (pid) {
          return '<div class="tv-lane-row"><span class="tv-lane-n">' + dot(pid) + esc(nameOf(pid)) + "</span>" + lane(pid, w.g, ins[pid]) + "</div>";
        }).join("") + "</div></div></div>";
    }
    var ids = (S.order || []).filter(function (pid) { return S.wm && S.wm[pid]; });
    var many = ids.length > 3;
    var cards = ids.map(function (pid) {
      var w2 = S.wm[pid];
      var ci = creature(w2.id) || { name: "?", typ: "ember", rarity: 0 };
      var done = ins[pid] && ins[pid].k === "toss";
      return '<div class="tv-swc is-' + esc(ci.typ) + (w2.sh ? " is-shimmer" : "") + (done ? " is-done" : "") + '" style="border-color:' + colorOf(pid) + '">' +
        '<p class="tv-swc-p">' + dot(pid) + esc(nameOf(pid)) + "</p>" +
        '<div class="tv-swc-art"><span class="tv-anim">' + art(w2.id, { shimmer: !!w2.sh, still: many }) + "</span></div>" +
        '<p class="tv-swc-n">' + esc(ci.name) + "</p>" + '<p class="tv-swc-t">' + typBadge(ci.typ) + '<span class="tv-rar r' + ci.rarity + '">' + rarityWord(ci.rarity) + "</span></p>" +
        lane(pid, w2.g, ins[pid]) + "</div>";
    }).join("");
    var freed = S.cr && S.cr.why === "victory";
    var nk = freed && S.cr.nk ? hallInfo(S.cr.nk) : null;
    var title = freed ? "Freed from the hall!" + (nk && S.cr.b ? " " + typBadge(S.cr.b) + " ones hit " + esc(nk.keeper) + " hard." : "") : ids.length > 1 ? "Swarm! Everyone toss at once." : "A wild creature! Toss your charm.";
    return '<p class="tv-map-lede tv-swarm-title">' + title + "</p>" +
      '<div class="tv-swarm' + (many ? " is-many" : "") + (ids.length > 4 ? " is-crowd" : "") + '">' + cards + "</div>";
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
        var sub = r.k === "net" ? "Net strength " + esc(r.q) + "% · " + esc(r.ch) + "% chance · " + esc((r.as || []).length) + " of " + esc(r.n) + " held tight" :
          r.u2 ? "Pair: " + dot(r.u) + esc(nameOf(r.u)) + " " + esc(r.q) + " + " + dot(r.u2) + esc(nameOf(r.u2)) + " " + esc(r.q2) + " · " + esc(r.ch) + "% chance" : "";
        return '<div class="tv-spot is-' + esc(info.typ) + (r.sh ? " is-shimmer" : "") + (r.ok ? " is-caught" : " is-miss") + '">' +
          '<div class="tv-spot-art"><span class="tv-anim">' + art(r.id, { shimmer: !!r.sh }) + "</span>" + (r.ok ? '<span class="tv-sparkle"></span>' : "") + "</div>" +
          '<div class="tv-spot-info"><p class="tv-kicker">' + (r.ok ? (r.k === "net" ? "The net holds! " + esc(r.got.length) + " caught" : "Caught as a pair!") : "Slipped away") + "</p>" +
          '<p class="tv-big-name">' + esc(info.name) + "</p>" + typBadge(info.typ) +
          '<p class="tv-turn">' + esc(r.j) + "</p>" + (r.ok ? catchBanter(r.id, r.a) : "") + (got ? '<p class="tv-tossers">' + got + "</p>" : "") +
          (sub ? '<p class="tv-small-line">' + sub + "</p>" : "") + "</div></div>";
      }
      var spk = r.k === "shy" && r.sp && r.sp.length ? '<p class="tv-small-line">Moved too soon: ' + r.sp.map(function (pid) { return dot(pid) + esc(nameOf(pid)); }).join(", ") + "</p>" : "";
      return '<div class="tv-spot is-' + esc(info.typ) + (r.sh ? " is-shimmer" : "") + (r.ok ? " is-caught" : " is-miss") + '">' +
        '<div class="tv-spot-art"><span class="tv-anim">' + art(r.id, { shimmer: !!r.sh }) + "</span>" +
        (r.n ? '<span class="tv-charm-fly"></span>' : "") + (r.ok ? '<span class="tv-sparkle"></span>' : "") + "</div>" +
        '<div class="tv-spot-info"><p class="tv-kicker">' + (r.ok ? "Caught together" : "Slipped away") + "</p>" +
        '<p class="tv-big-name' + (catchFxA === S.a ? " hj-slamin" : "") + '">' + esc(info.name) + "</p>" + typBadge(info.typ) +
        '<p class="tv-turn">' + (r.ok ? dot(r.u) + "<b>" + esc(nameOf(r.u)) + "</b> catches it!" : esc(r.j)) + "</p>" +
        (r.ok ? '<p class="tv-small-line">' + esc(r.j) + "</p>" + catchBanter(r.id, r.u) : "") +
        (r.n && r.ch ? '<p class="tv-small-line">Best toss ' + esc(r.q) + " · " + esc(r.ch) + "% chance" + (as ? " · assists: " + as : "") + "</p>" : "") + spk + "</div></div>";
    }
    var res = S.res || {};
    var ids = (S.order || []).filter(function (pid) { return res[pid]; });
    var many = ids.length > 3;
    var cards = ids.map(function (pid) {
      var o = res[pid];
      var ci = creature(o.id) || { name: "?", typ: "ember" };
      return '<div class="tv-swc is-' + esc(ci.typ) + (o.sh ? " is-shimmer" : "") + (o.ok ? " is-caught" : " is-miss") + '" style="border-color:' + colorOf(pid) + '">' +
        '<p class="tv-swc-p">' + dot(pid) + esc(nameOf(pid)) + "</p>" +
        '<div class="tv-swc-art"><span class="tv-anim">' + art(o.id, { shimmer: !!o.sh, still: true }) + "</span>" + (o.ok ? '<span class="tv-swc-ok">✓</span>' : "") + "</div>" +
        '<p class="tv-swc-n">' + (o.ok ? "Caught " : "Missed ") + esc(ci.name) + "</p>" +
        '<p class="tv-swc-j">' + esc(o.j || "") + "</p></div>";
    }).join("");
    return '<p class="tv-map-lede tv-swarm-title">' + ids.filter(function (pid) { return res[pid].ok; }).length + " of " + ids.length + " caught!</p>" +
      '<div class="tv-swarm' + (many ? " is-many" : "") + (ids.length > 4 ? " is-crowd" : "") + '">' + cards + "</div>";
  }
  function viewMap() {
    var fl = S.map.fl[S.map.f];
    var nh = nextHall();
    var html = route() + '<p class="tv-map-lede">Vote on your phones: where next?' + (nh ? " Then <b>" + esc(nh.name) + "</b> (" + esc(typeInfo(nh.typ).name) + ")." : "") + "</p><div class=\"tv-opts\">";
    fl.o.forEach(function (o, i) {
      var v = voters(i, "vote");
      html += '<div class="tv-opt' + (o.k === "sight" ? " is-sight" : "") + '"><span class="tv-opt-ico">' + (W.nodeIcon ? W.nodeIcon(o.k) : "") + "</span>" +
        '<p class="tv-opt-name">' + esc(optLabel(o)) + "</p>" + (o.k === "patch" ? typBadge(o.t) : "") + '<p class="tv-opt-text">' + esc(optText(o)) + "</p>" +
        '<p class="tv-opt-votes">' + esc(v.join(", ")) + "</p></div>";
    });
    return html + "</div>";
  }
  function viewNode() {
    var n = S.node || {};
    if (n.k === "camp") return viewCampRes();
    var title = n.k === "grove" ? "Rest grove" : n.k === "trader" ? "The trader" : n.k === "event" ? "Mystery" : n.k === "sight" ? "Wanderer sighting" : "On the trail";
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
      '<p class="tv-lede">' + esc(g.text) + " Top score wins a Gilded charm. Everyone who plays gets XP. The camp cart is open on your phones.</p></div>" + readyLine("vote");
  }
  function viewCampRes() {
    var r = S.cres || { rows: [] };
    var rows = r.rows || [];
    var podium = rows.map(function (row, i) {
      return '<div class="tv-pod' + (i === 0 && rows.length > 1 ? " is-first" : "") + '"><p class="tv-pod-n">' + (rows.length > 1 ? ["1st", "2nd", "3rd", "4th", "5th", "6th"][i] : "Score") + "</p>" +
        '<p class="tv-pod-p">' + dot(row.u) + esc(nameOf(row.u)) + '</p><p class="tv-pod-q">' + esc(row.q) + '</p><p class="tv-pod-pr">' +
        (row.pr === "gilded" ? "Gilded charm" : row.pr === "berry" ? "Sweetberry" : "+1 coin") + "</p></div>";
    }).join("");
    return '<div class="tv-center tv-camp"><p class="tv-kicker">Camp Game results</p><h1 class="tv-title">' + esc(r.j || "") + '</h1><div class="tv-podium' + (rows.length > 4 ? " is-many" : "") + '">' + podium + "</div>" +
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
      (np > 1 && ev.id !== "tracks" ? '<p class="tv-small-line tv-agree">Talk it over! If everyone picks the same thing: <b>+1 coin each</b>.</p>' : "") + '</div><div class="tv-opts' + (ev.opts.length > 2 ? " is-three" : "") + '">';
    ev.opts.forEach(function (o, i) {
      var v = voters(i, "vote");
      var all = np > 1 && v.length === np;
      html += '<div class="tv-opt' + (all ? " is-all" : "") + '"><p class="tv-opt-name">' + esc(o) + '</p><p class="tv-opt-votes">' + (v.length ? "<b>" + esc(v.length) + "</b> · " : "") + esc(v.join(", ")) + (all ? " · everyone!" : "") + "</p></div>";
    });
    return html + "</div>" + readyLine("vote");
  }
  function keeperPanel(withIntent, hit) {
    var b = S.boss;
    var hall = hallInfo(b.n);
    var phases = (hall.ph || []).length + 1;
    var pips = "";
    for (var i = 0; i < phases; i++) pips += '<span class="tv-pip' + (i <= b.ph ? " on" : "") + '"></span>';
    var sp = "";
    var spv = S.spirit || 0;
    for (var j = 0; j < 6; j++) sp += '<span class="tv-sp' + (j < spv ? " on" : "") + (j === spv - 1 && spirited ? " is-new" : "") + '"></span>';
    sp += '<span class="tv-sp-word">' + (spv >= 5 ? "ROARING" : spv >= 3 ? "LOUD" : spv >= 1 ? "warming up" : "quiet") + "</span>";
    var it = b.intent;
    var big = it && (it.k === "blast" || it.k === "charge" || it.k === "ward" || it.k === "grab" || it.mir);
    var dm = "";
    if (hit && S.clash && S.clash.hits) {
      var lead = cueLead();
      S.clash.hits.forEach(function (h, k) {
        if (!h.d) return;
        dm += '<span class="tv-dmg' + (h.crit ? " is-crit" : h.eff > 0 ? " is-eff" : "") + (h.sec ? " is-sec" : "") + '" style="' + (h.u ? "color:" + colorOf(h.u) + ";" : "") + 'left:' + (10 + (k * 23) % 70) + "%;-webkit-animation-delay:" + (k * 0.18 + lead) + "s;animation-delay:" + (k * 0.18 + lead) + 's">' + esc(h.d) + "</span>";
      });
    }
    return '<div class="tv-keeper' + (hit && S.clash && S.clash.dmg > 0 ? " is-hit" : "") + ' tv-clash-top">' +
      '<div class="tv-keeper-art">' + (W.keeperArt ? W.keeperArt(b.n, b.typ, {}) : "") + (it && it.k === "charge" && withIntent ? '<span class="tv-charge"></span>' : "") + "</div>" +
      (dm ? '<div class="tv-dmgs">' + dm + "</div>" : "") +
      '<div class="tv-keeper-info"><p class="tv-kicker">' + esc(hall.name) + (hall.final ? " · the final keeper" : "") + "</p>" +
      '<p class="tv-keeper-name">' + esc(b.name) + "</p>" +
      '<p class="tv-keeper-tags">' + typBadge(b.typ) + '<span class="tv-pips">' + pips + "</span>" + fxChips(b.fx) + "</p>" +
      bar(b.hp, b.mx, "tv-boss-bar") + '<p class="tv-hp-label">' + esc(b.hp) + " / " + esc(b.mx) + "</p>" + mechBars(b) +
      '<p class="tv-spirit' + (spv >= 5 ? " is-roar" : spv >= 3 ? " is-loud" : "") + '"><span>Team spirit</span>' + sp + "</p></div></div>" +
      (withIntent && it ? '<div class="tv-intent' + (big ? " is-big" : "") + '"><span class="tv-intent-k">Next move</span><span class="tv-intent-t">' + intentFull(it) + "</span></div>" : "");
  }
  function viewIntro() {
    var b = S.boss;
    var hall = hallInfo(b.n);
    return '<div class="tv-intro has-huddle"><div class="tv-intro-art">' + (W.keeperArt ? W.keeperArt(b.n, b.typ, {}) : "") + "</div>" +
      '<div><p class="tv-kicker">' + esc(hall.name) + (hall.final ? " · the final keeper" : "") + '</p><p class="tv-big-name">' + esc(b.name) + "</p>" + typBadge(b.typ) +
      '<p class="tv-blurb">' + esc(hall.line) + '</p><p class="tv-trick">' + esc(hall.trick) + "</p></div></div>" + sayBubble(b.name, b.say, true) + huddleBox();
  }
  /* Huddle: a planning beat before turn 1. Phones tap Ready to skip it. */
  function huddleBox() {
    var b = S.boss;
    var ins = inputsNow();
    var strong = [];
    (W.TYPE_ORDER || []).forEach(function (t) { if (W.typeMod && W.typeMod(t, b.typ) > 1) strong.push(typBadge(t)); });
    var chips = presentIds().map(function (pid) {
      var v = ins[pid];
      var r = v && v.k === "vote" && v.v === "ready";
      return '<span class="tv-rchip' + (r ? " is-done" : "") + '">' + dot(pid) + esc(nameOf(pid)) + (r ? " · ready" : "") + "</span>";
    }).join("");
    var sc = S.sec;
    return '<div class="tv-huddle"><p class="tv-huddle-k">Huddle · plan together</p>' +
      '<p class="tv-huddle-t">' + (strong.length ? "Strong here: " + strong.join(" ") + " · " : "") + (sc && sc.u ? "Someone's phone holds a <b>secret weak spot</b>. Who?" : "Pick who strikes and who guards.") + "</p>" +
      '<p class="tv-huddle-r">' + chips + "</p></div>";
  }
  function viewBattle() { var tb = teamBox(); if (tb && S.boss.intent.tut) tb = tb.replace("</div>", '<span class="tv-tut">Practice! Two of you tap <b>Guard</b> together.</span></div>'); return keeperPanel(true, false) + (tb || secretLine()) + readyLine("act"); }
  /* Team-move and weak-spot lines are the headline; never let them fall off the log. */
  function bigFirst(lines) {
    var top = [], rest = [];
    lines.forEach(function (l) { (l.t === "team" || l.t === "secret" ? top : rest).push(l); });
    return top.concat(rest);
  }
  /* twin / rescue bars take room from the log, so the log shows fewer lines */
  function mechRows(b) { return (b && b.tw && b.tw.hp > 0 ? 1 : 0) + (b && b.cap ? 1 : 0) + (b && b.fin ? 1 : 0); }
  /* v5d: a creature's personality line in the clash. */
  function banterBox(bt) {
    if (!bt || !bt.txt) return "";
    var pe = (W.PERSONAS || {})[bt.pe] || {};
    return '<div class="tv-bt is-' + esc(bt.k) + '"><span class="tv-bt-art">' + art(bt.id, { still: true }) + '</span><span class="tv-bt-b"><span class="tv-bt-who" style="color:' + colorOf(bt.u) + '">' + esc(nameOf(bt.u)) + "'s " + esc(bt.nm) + (pe.name ? " · " + esc(pe.name) : "") + '</span><span class="tv-bt-t">“' + esc(bt.txt) + "”</span></span></div>";
  }
  function viewClash() {
    var c = S.clash || { lines: [] };
    var call = c.top && c.top.u && S.P[c.top.u] ? '<p class="tv-callout" style="color:' + colorOf(c.top.u) + '">' + esc(nameOf(c.top.u)) + " hits for " + esc(c.top.d) + "!</p>" : "";
    /* banter is a bonus: it only shows when the keeper panel isn't already crowded */
    var btb = mechRows(S.boss) + (call ? 1 : 0) + (c.say ? 1 : 0) <= 2 ? banterBox(c.bt) : "";
    return keeperPanel(false, true) + call + sayBubble(S.boss.name, c.say, true) + btb + '<ul class="tv-log">' + bigFirst(c.lines || []).slice(0, Math.max(3, (c.say ? (call ? 5 : 6) : 8) - mechRows(S.boss) - (btb ? (call && c.say ? 2 : 1) : 0))).map(function (l, i) {
      return '<li class="tv-ln tv-ln-' + esc(l.t) + '" style="-webkit-animation-delay:' + (i * 0.12) + "s;animation-delay:" + (i * 0.12) + 's">' + esc(l.txt) + "</li>";
    }).join("") + "</ul>";
  }
  function viewHallwin() {
    var hw = S.hw || { lines: [] };
    var hlh = highlights(hw.hl);
    return '<div class="tv-center tv-win' + (hlh ? " has-hl" : "") + '"><span class="tv-node-big">' + (W.keeperArt && hw.n ? W.keeperArt(hw.n, hallInfo(hw.n).typ, { still: true }) : "") + "</span>" +
      '<p class="tv-kicker">' + esc(hw.hall || "") + '</p><h1 class="tv-title">' + esc(hw.name || "The keeper") + " steps aside!</h1>" +
      sayBubble(hw.name || "The keeper", hw.say, true) +
      '<p class="tv-lede">+' + esc(hw.coins || 0) + " coins each. Resting creatures wake up.</p>" +
      (hw.nx ? '<p class="tv-lede tv-next">Next up: ' + (hw.fx === "feat" ? "<b>this week's Wanderer</b> appears!" : "creatures freed from the hall: " + typBadge(hw.fx) + " strong vs <b>" + esc(hallInfo(hw.nx).keeper) + "</b>") + (hw.camp ? " · then a <b>Camp Game</b>" : "") + "</p>" : "") +
      (hlh || (hw.lines || []).slice(0, hw.say ? 2 : 5).map(function (l) { return '<p class="tv-small-line tv-line-in">' + esc(l) + "</p>"; }).join("")) + "</div>";
  }
  /* End-of-hall replay: best toss, biggest hit, clutch save. */
  function highlights(hl) {
    if (!hl) return "";
    var cards = [];
    function card(k, u, big, sub) {
      if (!u || !S.P[u]) return;
      cards.push('<div class="tv-hl" style="border-color:' + colorOf(u) + ";-webkit-animation-delay:" + (0.5 + cards.length * 0.9) + "s;animation-delay:" + (0.5 + cards.length * 0.9) + 's"><p class="tv-hl-k">' + esc(k) + '</p><p class="tv-hl-big" style="color:' + colorOf(u) + '">' + esc(big) + '</p><p class="tv-hl-n">' + dot(u) + esc(nameOf(u)) + "</p>" + (sub ? '<p class="tv-hl-s">' + esc(sub) + "</p>" : "") + "</div>");
    }
    if (hl.toss) card("Best toss", hl.toss.u, hl.toss.q + "%", (hl.toss.sh ? "Shimmering " : "") + ((creature(hl.toss.id) || {}).name || ""));
    if (hl.hit) card("Biggest hit", hl.hit.u, String(hl.hit.d), "in one blow");
    if (hl.save) card("Clutch save", hl.save.u, "SAVE!", hl.save.txt);
    if (!cards.length) return "";
    return '<div class="tv-hls"><p class="tv-kicker">Hall highlights</p><div class="tv-hl-row">' + cards.join("") + "</div></div>";
  }
  function starOf(p) {
    var best = null;
    (p.team || []).forEach(function (c) { if (!best || c.lv > best.lv || (c.lv === best.lv && c.mx > best.mx)) best = c; });
    return best;
  }
  function viewOver() {
    var won = S.stage === "victory";
    var rc = S.recap || { awards: [] };
    var mins = Math.max(1, Math.round((rc.ms || 0) / 60000));
    var ft = !!rc.first;
    var html = '<div class="tv-center tv-over-v4' + (won ? " tv-win" : "") + '"><p class="tv-kicker">' + (ft ? "First Trail " + (won ? "complete" : "over") : won ? "The Wild Crown" : "Not this time") + "</p>" +
      '<h1 class="tv-title">' + (ft ? (won ? "Ready for the real halls!" : "Good practice!") : won ? "The halls are yours!" : "The keeper stands") + "</h1>" +
      '<p class="tv-lede">' + esc(rc.halls) + " hall" + (rc.halls === 1 ? "" : "s") + " cleared · " + esc(rc.turns) + " turns · " + esc(rc.combos || 0) + " combos · " + (rc.duos ? esc(rc.duos) + " duos · " : "") + mins + " min · bestiary " + esc(rc.caught) + " caught</p></div>" +
      (rc.say ? sayBubble(S.boss ? S.boss.name : "The keeper", rc.say, true) : "");
    var an = albumNew(), acount = albumCount();
    html += '<p class="tv-album-new"><b>Team album</b> ' + esc(acount) + " / " + esc((W.CREATURES || []).length) + " · " + esc(albumTitle(acount).name) +
      (an.length ? " · <b>New:</b> " + esc(an.slice(0, 5).join(", ")) + (an.length > 5 ? " +" + (an.length - 5) : "") : "") + (won && S.crown ? " · <b>Wild Crown won!</b>" : "") + "</p>";
    if (rc.awards && rc.awards.length) {
      html += '<div class="tv-awards' + (rc.awards.length > 4 ? " is-many" : "") + '">' + rc.awards.map(function (a) {
        return '<div class="tv-award"><p class="tv-award-t">' + esc(a.title) + '</p><p class="tv-award-n">' + esc(a.u2 ? nameOf(a.u) + " & " + nameOf(a.u2) : nameOf(a.u)) + '</p><p class="tv-award-s">' + esc(a.text) + "</p></div>";
      }).join("") + "</div>";
    }
    var troph = 0;
    Object.keys(S.ach || {}).forEach(function (k) { troph += S.ach[k] || 0; });
    if (rc.goals && rc.goals.length) html += '<p class="tv-recap-goals"><b>Room goals</b> ' + rc.goals.map(function (g) {
      return '<span class="tv-goal-i' + (g.done ? " is-done" : "") + '">' + (g.done ? "✓ " : "○ ") + esc(g.txt) + "</span>";
    }).join("") + (troph ? " <b>· " + troph + " room trophies</b>" : "") + "</p>";
    var stars = "";
    (S.order || []).forEach(function (pid) {
      var p = S.P[pid];
      var c = p && starOf(p);
      if (!c) return;
      var info = creature(c.id) || { name: c.id };
      stars += '<div class="tv-star">' + art(c.id, { bloom: !!c.bl, shimmer: !!c.sh, still: (S.order || []).length > 4 }) + '<p class="tv-star-p">' + dot(pid) + esc(p.n) + '</p><p class="tv-star-c">' + esc(c.nk || info.name) + " · Lv " + esc(c.lv) + "</p></div>";
    });
    if (stars) html += '<div class="tv-stars">' + stars + "</div>";
    var fame = (S.fame || []).slice(-4).reverse();
    if (fame.length) {
      html += '<div class="tv-fame"><p class="tv-kicker">Room hall of fame</p>' + fame.map(function (f) {
        return '<p class="tv-fame-row"><b>' + esc((f.names || []).join(", ")) + "</b> · " + esc((W.DIFFS[f.d] || {}).name || f.d) + " · " + esc(f.l) + " halls" + (f.day ? " · daily " + esc(f.day) : "") + " · " + esc(f.turns) + " turns</p>";
      }).join("") + "</div>";
    }
    var cfg = halls().cfg || {};
    var d = cfg.d || S.cfg.d || "standard";
    var l = (cfg.l || S.cfg.l) === 4 ? 4 : 6;
    html += '<div class="tv-center"><div class="tv-cfg"><div class="tv-cfg-row"><span class="tv-cfg-label">Difficulty</span>' +
      ["cozy", "standard", "wild"].map(function (k) { return '<button type="button" class="tv-seg tv-focus' + (d === k ? " is-on" : "") + '" data-cfg="d:' + k + '">' + esc((W.DIFFS[k] || {}).name || k) + "</button>"; }).join("") +
      '<span class="tv-cfg-label" style="margin-left:1.5rem">Length</span>' +
      '<button type="button" class="tv-seg tv-focus' + (l === 4 ? " is-on" : "") + '" data-cfg="l:4">Quick</button><button type="button" class="tv-seg tv-focus' + (l === 6 ? " is-on" : "") + '" data-cfg="l:6">Full</button>' +
      '</div><div class="tv-cfg-row"><span class="tv-cfg-label">Trail</span>' +
      '<button type="button" class="tv-seg tv-focus' + (cfg.m !== "daily" && cfg.m !== "first" ? " is-on" : "") + '" data-cfg="m:free">Fresh</button><button type="button" class="tv-seg tv-focus' + (cfg.m === "daily" ? " is-on" : "") + '" data-cfg="m:daily">Daily</button><button type="button" class="tv-seg tv-focus' + (cfg.m === "first" ? " is-on" : "") + '" data-cfg="m:first">First</button></div></div>' +
      '<button type="button" class="tv-btn tv-gold tv-focus tv-start" id="tv-again">' + (ft && cfg.m !== "first" ? "Start the full trail" : "Play again") + '</button><p class="tv-start-note" id="tv-again-note"></p></div>';
    return html;
  }

  function metaLine() {
    if (!S) return "";
    var diff = (W.DIFFS[S.cfg.d] || {}).name || "";
    var total = S.cfg.l || 6;
    var st = S.stage;
    var mod = S.mod && W.mod && W.mod(S.mod) ? " · " + W.mod(S.mod).name : "";
    if (st === "camp" || (st === "node" && S.node && S.node.k === "camp")) return "Camp Game · " + diff + mod;
    if (st === "open" || st === "catch" || st === "result") return (S.sight ? "Sighting" : S.cr && S.cr.why === "patch" ? "Wild swarm" : S.cr && S.cr.why === "victory" ? "Freed from the hall" : "Catching") + (S.cr && S.cr.n + S.cr.left > 1 ? " · round " + (S.cr.n + 1) + " of " + (S.cr.n + S.cr.left) : "") + " · " + diff + mod;
    if (st === "victory" || st === "defeat") return "Run over · " + diff;
    var hallNo = Math.min(total, (S.win || 0) + 1);
    return "Hall " + hallNo + " of " + total + " · " + diff + mod;
  }

  function sideHtml() {
    var ins = inputsNow();
    var on = halls().on || {};
    var it = S.boss && S.stage === "battle" ? S.boss.intent : null;
    return (S.order || []).map(function (pid) {
      var p = S.P[pid];
      if (!p) return "";
      var gone = !(room.players && room.players[pid]);
      var away = gone || on[pid] === false;
      var turn = S.stage === "catch" && !(ins[pid] && ins[pid].k === "toss") && (S.sight || (S.wm && S.wm[pid]));
      var tgt = it && (it.u === pid || it.u2 === pid);
      var tick = ins[pid] && (S.stage === "battle" || S.stage === "map" || S.stage === "event" || S.stage === "shop" || S.stage === "catch" || S.stage === "camp");
      var downAll = (p.team || []).length && !(p.team || []).some(function (c) { return c.hp > 0; });
      var hearts = downAll && S.boss && (S.stage === "battle" || S.stage === "clash") ? '<span class="tv-spirit-tag">Spirit</span><span class="tv-hearts">' + (p.hrt ? "♥" : "♡") + (p.hrt >= 2 ? "♥" : "♡") + "</span>" : "";
      var team = (p.team || []).map(function (c) {
        return '<span class="tv-mini' + (c.hp <= 0 ? " is-down" : "") + '">' + (W.art ? W.art(c.id, { still: true, bloom: !!c.bl, shimmer: !!c.sh }) : "") +
          '<span class="tv-mini-lv">' + esc(c.lv) + "</span>" + bar(c.hp, c.mx, "tv-mini-bar") + "</span>";
      }).join("");
      return '<li class="tv-score' + (turn ? " is-turn" : "") + (tgt ? " is-target" : "") + (away ? " is-away" : "") + '">' +
        '<p class="tv-score-top"><span class="tv-coins">' + esc(p.c) + "c</span>" + dot(pid) + esc(p.n) + hearts +
        (pid === room.hostId ? '<span class="tv-host-tag">host</span>' : "") + (away ? '<span class="tv-away">away</span>' : "") + (tick ? '<span class="tv-tick">ready</span>' : "") + "</p>" +
        '<p class="tv-team">' + (team || '<span class="tv-small-line">No creatures yet</span>') + "</p></li>";
    }).join("");
  }

  function paintClock() {
    var el = els["tv-clock"];
    var ends = S && typeof S.endsAt === "number" ? S.endsAt : 0;
    if (!S || !TIMED[S.stage] || !ends) { show(el, false); return; }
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
    if (firstTouched === key || firstTouched === "done:" + key) return;
    firstTouched = "done:" + key;
    var cfg = cfgNow();
    if (cfg.m === "first" || !roomRef) return;
    cfg.m = "first";
    roomRef.child("halls/cfg").set(cfg).catch(function () {});
  }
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
  var RX_TXT = { wow: "WOW!", nice: "NICE!", haha: "HAHA", nooo: "NOOO", go: "GO GO!", love: "♥" };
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
    var best = "", kos = 0, blooms = 0, combo = 0;
    (c.hits || []).forEach(function (h) {
      if (!h.d) return;
      var k = h.eff > 0 || h.sec ? "weak" : h.crit ? "crit" : "hit";
      if (k === "weak" || (k === "crit" && best !== "weak") || !best) best = k;
    });
    (c.lines || []).forEach(function (l) { if (l.t === "ko") kos++; else if (l.t === "bloom") blooms++; else if (l.t === "combo") combo++; });
    if (c.dmg > 0) {
      J.kick(kos && best !== "weak" ? "ko" : best || "hit");
      jClass(art, best === "hit" ? "hj-hit" : "hj-hit-crit");
      J.burst(best === "weak" ? "sparkw" : "spark", pt.x, pt.y, best === "hit" ? 14 : 26, { speed: best === "hit" ? 500 : 800, life: 0.6 });
    } else if (c.taken || kos) J.kick(kos ? "ko" : "hit");
    if (combo) J.ring(pt.x, pt.y, "#ffd166");
    if (blooms) { J.burst("petal", pt.x, pt.y, 30, { speed: 420, g: 160, life: 1.4 }); J.ring(pt.x, pt.y, "#ff9ed2"); if (!(c.team && c.team.ok)) J.slam("BLOOM!", "bloom"); }
    if (kos) J.rise(window.innerWidth * 0.4, window.innerHeight * 0.85, 15);
    if (c.team && c.team.ok) {
      var tk = c.team.k;
      J.banner(TEAM_NAME[tk] || "TEAM MOVE!", c.team.got + " of you together", tk === "crown" ? "#ffb070" : "#ffd166", tk);
      if (tk === "stampede") J.burst("leaf", 0, window.innerHeight * 0.7, 18, { speed: 900, g: 200, up: false, life: 0.8 });
      tone([523, 659, 784, 1047], 110, "triangle", 0.07);
    } else if (c.team && c.team.k === "crown" && !c.team.ok && S.boss && S.boss.intent && S.boss.intent.step === 3) J.kick("quake");
  }
  function catchFx() {
    var J = window.HJ;
    if (!J || !S || S.stage !== "result" || revealPending()) return;
    if (S.sres) {
      var spot = jq(".tv-spot-art"), pt = J.center(spot);
      if (S.sres.ok) {
        J.kick("catch");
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
    if (cards.length) J.kick("catch");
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
    if (stage !== jStage) { if (jStage && WIPE_STAGES[stage]) J.wipe(); jStage = stage; }
    var key = code + ":" + (S.t0 || 0) + ":" + S.a, at = cueAt();
    if (stage === "clash") J.at("c" + key, at, serverNow, clashFx);
    else if (stage === "result") J.at("r" + key, Math.max(at, revealPending() ? S.rt + revealMs() + 140 : 0), serverNow, catchFx);
    else if (stage === "hallwin") J.at("h" + key, at, serverNow, function () { setTimeout(function () { J.kick("big"); J.slam("HALL CLEARED!", "clear"); J.rain(150, 2.5); }, J.reduced ? 0 : 380); });
    else if (stage === "victory") J.at("v" + key, at, serverNow, function () { var crown = S.crown; setTimeout(function () { J.kick("big"); J.slam(crown ? "THE CROWN IS YOURS!" : "VICTORY!", "win"); J.rain(150, 2.5); }, J.reduced ? 0 : 380); });
    else if (stage === "battle" && fin) {
      var fk = code + ":" + (S.t0 || 0) + ":" + S.boss.n;
      if (!finSeen[fk]) { finSeen[fk] = 1; J.at("f" + key, at, serverNow, function () { J.kick("big"); J.burst("ember", window.innerWidth / 2, window.innerHeight * 0.9, 40, { up: true, spread: 2.4, speed: 700, g: 120, life: 1.6 }); tone([196, 247, 294, 392], 160, "sawtooth", 0.05); }); }
    } else if (stage === "battle" && S.boss && S.boss.intent && S.boss.intent.need) J.at("b" + key, at, serverNow, function () { J.pulse("#ffd166"); });
  }

  function render() {
    if (!room) return;
    var h = halls();
    parseState();
    var players = playerRows(room.players);
    setText(els["tv-room"], "Room " + code);
    setText(els["tv-join-small"], "Join with code " + code);
    var stage = S ? S.stage : (h.stage || "lobby");

    if (stage === "lobby" || !S) {
      screen("tv-lobby");
      setText(els["tv-code-big"], code);
      var url = joinUrl(code);
      setText(els["tv-link"], "Or open " + baseDir().replace(/^https?:\/\//, "").replace(/\/$/, "") + " and tap Join.");
      drawQr(url);
      setText(els["tv-count"], players.length ? players.length + " player" + (players.length === 1 ? "" : "s") + " in" : "Waiting for players");
      els["tv-chips"].innerHTML = players.map(function (row) {
        var host = row.pid === room.hostId;
        return '<li class="tv-chip' + (host ? " is-host" : "") + '">' + esc(row.name) + (host ? ' <span class="tv-host-tag">host</span>' : "") + "</li>";
      }).join("");
      autoFirst(h, players);
      paintCfg(els["tv-lobby"]);
      var ft = W.featured ? W.featured(serverNow()) : null;
      var tro = 0;
      if (S && S.ach) Object.keys(S.ach).forEach(function (k) { tro += S.ach[k] || 0; });
      els["tv-dexline"].innerHTML = '<p class="tv-small-line">' + esc((W.CREATURES || []).length) + " creatures to find · 5 types · 6 halls" + (tro ? " · " + tro + " room trophies" : "") + "</p>" +
        (ft ? '<p class="tv-small-line tv-feat-line">This week\'s Wanderer: <b>' + esc(ft.name) + "</b></p>" : "");
      paintStart(players, els["tv-start"], els["tv-start-note"]);
      albumSync();
      paintAlbum();
      return;
    }
    if (els["tv-album-full"] && !els["tv-album-full"].hidden) openAlbum(false);
    albumSync();

    screen("tv-game");
    afterFirst();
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
    setText(els["tv-side-kicker"], S.stage === "battle" || S.stage === "clash" ? "The team · spirit " + (S.spirit || 0) : "The team");
    var side = sideHtml();
    if (els["tv-scores"].innerHTML !== side) els["tv-scores"].innerHTML = side;
    var gEl = $("tv-goals");
    if (gEl) {
      var gh = "";
      if ((S.goals || []).length && S.stage !== "victory" && S.stage !== "defeat" && (S.order || []).length <= 4) {
        var gd = S.goals.filter(function (g) { return g.done; }).length;
        var gn = S.goals.filter(function (g) { return !g.done; })[0];
        gh = '<p class="tv-goal-mini"><b>Room goals ' + gd + "/" + S.goals.length + "</b>" + (gn ? " · " + esc(gn.txt) : " · all done!") + "</p>";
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
      }
      paintStart(players, again, $("tv-again-note"));
    }
    try { moments(stage); } catch (e) {}
  }

  function paintStart(players, btn, note) {
    var h = halls();
    var hostIn = !!(room && room.hostId && room.players && room.players[room.hostId]);
    var pending = startAsked && h.start && h.start >= startAsked - 5000 && (!S || !(S.sk >= h.start));
    var text = "";
    if (!players.length) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (pending) text = "Starting on the host's phone…";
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

  function drawQr(text) {
    var canvas = els["tv-qr"];
    if (!canvas || typeof window.qrcode !== "function") return;
    if (qrFor === text + "|" + canvas.clientWidth) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount();
    var quiet = 4;
    var total = count + quiet * 2;
    var css = canvas.clientWidth || 480;
    var ratio = window.devicePixelRatio || 1;
    var cell = Math.max(2, Math.floor((css * ratio) / total));
    var size = cell * total;
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000000";
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
      }
    }
    canvas.setAttribute("data-url", text);
    qrFor = text + "|" + canvas.clientWidth;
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

  function leave() {
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    code = "";
    qrFor = "";
    setText(els["tv-room"], "");
    try { history.replaceState(null, "", location.pathname + (EMU ? "?emu=1" : "")); } catch (e) {}
    screen("tv-entry");
    els["tv-code"].value = "";
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    try { history.replaceState(null, "", location.pathname + "?room=" + code + (EMU ? "&emu=1" : "")); } catch (e) {}
    message("Finding room " + code + "…");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) {
        room = null;
        message("No room " + code + ". Press Change room to open a new one.");
        return;
      }
      var data = snap.val() || {};
      if (typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) {
        message("Room " + code + " has expired. Press Change room to open a new one.");
        return;
      }
      if (data.game !== "halls") {
        message("Room " + code + " isn't a Wild Halls room.");
        return;
      }
      room = data;
      render();
    }, function () {
      message("Lost the connection. Check the TV's internet.");
    });
  }

  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if ((el.offsetWidth || el.offsetHeight) && !el.disabled) out.push(el);
    }
    return out;
  }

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
  els["tv-start"].addEventListener("click", askStart);
  els["tv-sound"].addEventListener("click", toggleSound);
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

  function keepAwake() {
    try {
      if (!navigator.wakeLock || !navigator.wakeLock.request || wakeLock) return;
      navigator.wakeLock.request("screen").then(function (lock) {
        wakeLock = lock;
        lock.addEventListener("release", function () { wakeLock = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") keepAwake();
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
    keepAwake();
    if (window.HJ) window.HJ.init(document.querySelector(".tv-main"));
    makeRxBox();
    paintSound();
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
