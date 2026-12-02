/* Wheel of Misfortune: the TV view.
   ES5 on purpose (old Chromium on TVs, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV never runs the rules; the host's
   phone does (engine.js) and writes rooms/{code}/wheel/s. The TV draws the
   board, spins the wheel to the angle in the state, and shows the scores.
   Opening this page with no room makes one (the TV is rooms/{code}/tvId).
   ?via=cast|airplay|firetv|browser works like tv.html: no input needed. */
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
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1 };
  var E = window.WheelEngine;

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-full", "tv-change", "tv-entry", "tv-form", "tv-code", "tv-msg", "tv-msg-text", "tv-new",
    "tv-lobby", "tv-code-big", "tv-link", "tv-count", "tv-chips", "tv-qr", "tv-start", "tv-start-note",
    "tv-game", "tv-over", "tv-again", "tv-again-note", "wl-legend", "wl-board", "wl-cat", "wl-banner",
    "wl-scores", "wl-used", "wl-round", "wl-turn", "wl-wheel-box", "wl-join", "wl-winner", "wl-final", "wl-confetti"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var S = null;
  var sRaw = "";
  var uid = "";
  var creating = false;
  var qrFor = "";
  var wakeLock = null;
  var startAsked = 0;
  var ROOM_KEY = "gn-wheel-tv-room";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setHtml(el, html) { if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function show(el, on) {
    if (!el) return;
    if (on) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }
  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "").slice(0, 16);
    return name || "Player";
  }
  function serverNow() { return Date.now() + offset; }

  /* Test-only emulator switch, honored on localhost only. */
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

  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  if (VIA) {
    if ((" " + document.body.className + " ").indexOf(" via-" + VIA + " ") === -1) {
      document.body.className += " via-" + VIA + (NOINPUT ? " is-noinput" : "");
    }
  }
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }
  function emuQuery() { return EMU ? "&emu=1" : ""; }

  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function joinUrl(roomCode) { return baseDir() + "?room=" + roomCode + emuQuery(); }

  /* ---------- screens ---------- */

  var SCREENS = ["tv-entry", "tv-msg", "tv-lobby", "tv-game", "tv-over"];
  var onScreen = "";
  function screen(id) {
    onScreen = id;
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], id !== "tv-entry" && !NOINPUT);
    if (id === "tv-entry") setTimeout(function () { try { els["tv-code"].focus(); } catch (e) {} }, 0);
  }
  function message(text) {
    setText(els["tv-msg-text"], text);
    screen("tv-msg");
  }

  /* Inline SVG, not canvas (blank canvas QR on Fire TV WebView 66). */
  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function" || qrFor === text) return;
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

  /* ---------- data ---------- */

  function players() {
    var out = [];
    var list = (room && room.players) || {};
    Object.keys(list).forEach(function (pid) {
      var row = list[pid] || {};
      if (!row.name) return;
      out.push({ pid: pid, name: cleanName(row.name), joined: typeof row.joined === "number" ? row.joined : 0,
        av: typeof row.av === "number" && row.av >= 0 && row.av < E.AVATARS.length ? row.av : 0, off: row.on === false });
    });
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.pid < b.pid ? -1 : 1); });
    return out;
  }
  function nameOf(pid) {
    var row = room && room.players && room.players[pid];
    return row && row.name ? cleanName(row.name) : "Someone";
  }
  function avOf(pid) {
    var row = room && room.players && room.players[pid];
    var av = row && typeof row.av === "number" ? row.av : 0;
    return E.AVATARS[av] || E.AVATARS[0];
  }
  function wheelNode() { return (room && room.wheel) || {}; }
  function parseState() {
    var raw = wheelNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }

  /* ---------- render ---------- */

  function render() {
    if (!room) return;
    parseState();
    var w = wheelNode();
    var stage = w.stage || "lobby";
    setText(els["tv-room"], "Room " + code);
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    confetti(stage === "over" && !!S);
    tellShell(false);
  }

  function legend() {
    var rows = [
      ["#0b0a0e", "#ffffff", "Bankrupt", "Lose your round money."],
      ["#f4efe2", "#17141f", "Lose a Turn", "Pass the wheel."],
      [E.SPECIAL.swap.fill, "#ffffff", "Swap Meet", "Trade round money with the leader."],
      [E.SPECIAL.gift.fill, "#0b0a0e", "Gift Card", "Give 500 to whoever has the least."],
      [E.SPECIAL.spoil.fill, "#0b0a0e", "Spoiler", "A free letter for everyone."]
    ];
    var html = '<li>Spin for cash, call consonants, buy vowels for $' + E.VOWEL_COST + ', and solve. 3 rounds.</li>';
    for (var i = 0; i < rows.length; i++) {
      html += '<li><b style="background:' + rows[i][0] + ";color:" + rows[i][1] + '">' + rows[i][2] + "</b>" + esc(rows[i][3]) + "</li>";
    }
    return html;
  }

  function renderLobby() {
    var list = players();
    setText(els["tv-code-big"], code);
    var url = joinUrl(code);
    setText(els["tv-link"], url.replace(/^https?:\/\//, ""));
    drawQr(url);
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" : "Waiting for players");
    var chips = "";
    for (var i = 0; i < list.length; i++) {
      chips += '<li class="tv-chip"><i style="background:' + E.AVATARS[list[i].av] + '"></i>' + esc(list[i].name) +
        (room.hostId === list[i].pid ? " \u00b7 host" : "") + "</li>";
    }
    setHtml(els["tv-chips"], chips);
    setHtml(els["wl-legend"], legend());
    paintStart(list, els["tv-start"], els["tv-start-note"]);
  }

  function paintStart(list, btn, note) {
    var hostIn = !!(room && room.hostId && room.players && room.players[room.hostId]);
    var w = wheelNode();
    var pending = startAsked && w.start && w.start >= startAsked - 5000;
    var text = "";
    if (!list.length) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (pending) text = "Starting on the host's phone\u2026";
    else text = NOINPUT ? "The host starts from their phone" : "";
    btn.disabled = !list.length || !hostIn || !!pending;
    setText(note, text);
    if (btn.disabled && document.activeElement === btn) { try { btn.blur(); } catch (e) {} }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body) && !NOINPUT) { try { btn.focus(); } catch (e2) {} }
  }

  /* Board: tiles flip in when their letter is first called. */
  var shownFor = "";
  var shownRev = "";
  function renderBoard() {
    var pz = E.puzzleOf(S);
    var grid = E.layout(pz.answer);
    var rev = S.rev || "";
    var all = S.ph === "solved" || S.ph === "over";
    var key = (S.r || 1) + "|" + pz.answer;
    var before = key === shownFor ? shownRev : null;
    var html = "";
    var delay = 0;
    for (var r = 0; r < grid.length; r++) {
      html += '<div class="wl-row">';
      for (var c = 0; c < grid[r].length; c++) {
        var cell = grid[r][c];
        if (cell === "") { html += '<span class="wl-tile is-dead"></span>'; continue; }
        if (cell === "_") { html += '<span class="wl-tile"></span>'; continue; }
        var letter = E.isLetter(cell);
        var open = !letter || rev.indexOf(cell) !== -1 || all;
        if (!open) { html += '<span class="wl-tile is-on"></span>'; continue; }
        var fresh = letter && before !== null && before.indexOf(cell) === -1 && (rev.indexOf(cell) !== -1 || all);
        var style = fresh ? ' style="-webkit-animation-delay:' + delay + "s;animation-delay:" + delay + 's"' : "";
        if (fresh) delay = Math.min(delay + 0.12, 1.2);
        html += '<span class="wl-tile is-on' + (fresh ? " is-new" : "") + '"' + style + ">" + esc(cell) + "</span>";
      }
      html += "</div>";
    }
    /* Only repaint (and replay the flip) when something changed. */
    var sig = key + "|" + rev + "|" + all;
    if (els["wl-board"].__sig !== sig) {
      els["wl-board"].innerHTML = html;
      els["wl-board"].__sig = sig;
    }
    shownFor = key;
    shownRev = all ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : rev;
    setText(els["wl-cat"], pz.cat);
  }

  function renderUsed() {
    var rev = S.rev || "";
    var pz = E.puzzleOf(S).answer;
    var html = "";
    var abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (var i = 0; i < abc.length; i++) {
      var ch = abc.charAt(i);
      if (rev.indexOf(ch) === -1) html += ch;
      else if (pz.indexOf(ch) !== -1) html += "<b>" + ch + "</b>";
      else html += "<s>" + ch + "</s>";
    }
    setHtml(els["wl-used"], html);
  }

  function renderScores() {
    var turn = E.current(S);
    var html = "";
    for (var i = 0; i < S.o.length; i++) {
      var pid = S.o[i];
      var off = !(room.players && room.players[pid]) || room.players[pid].on === false;
      html += '<li class="wl-score' + (pid === turn && S.ph !== "solved" && S.ph !== "over" ? " is-turn" : "") + (off ? " is-off" : "") + '">' +
        '<p class="wl-score-name"><i style="background:' + avOf(pid) + '"></i>' + esc(nameOf(pid)) + "</p>" +
        '<p class="wl-score-rb">' + E.money((S.rb || {})[pid] || 0) + "</p>" +
        '<p class="wl-score-tot">Total ' + E.money((S.tot || {})[pid] || 0) + "</p></li>";
    }
    setHtml(els["wl-scores"], html);
  }

  var bannerId = -1;
  function renderBanner() {
    var e = S.e || {};
    var now = serverNow();
    var info;
    if (S.ph === "spun" && now < S.at) info = { text: nameOf(E.current(S)) + " spins\u2026", tone: "" };
    else info = E.describe(e, nameOf);
    if (S.ph === "turn" && (e.k === "start" || e.k === "round" || e.k === "newpz")) {
      info = { text: (e.k === "round" ? "Round " + S.r + ". " : e.k === "newpz" ? "New puzzle! " : "") + nameOf(E.current(S)) + ", spin, buy a vowel, or solve.", tone: "" };
    }
    var el = els["wl-banner"];
    var cls = "wl-banner" + (info.tone ? " is-" + info.tone : "");
    var big = e.id !== bannerId && (info.tone === "bad" || info.tone === "mis" || e.k === "solve");
    bannerId = e.id;
    if (big) {
      el.className = cls;
      void el.offsetWidth;
      el.className = cls + " is-big";
    } else if (el.className.replace(" is-big", "") !== cls) {
      el.className = cls;
    }
    setText(el, info.text);
  }

  function renderGame() {
    renderBoard();
    renderUsed();
    renderScores();
    renderBanner();
    setText(els["wl-round"], "Round " + S.r + " of " + S.n);
    var turnName = S.ph === "solved" ? nameOf((S.e || {}).p) + " solved it!" : nameOf(E.current(S));
    setText(els["wl-turn"], turnName);
    setHtml(els["wl-join"], "Join: <b>" + esc(code) + "</b>");
    if (!els["wl-wheel-box"].firstChild) {
      els["wl-wheel-box"].innerHTML = E.wheelSvg({ id: "wl-rot", rot: S.rot || 0 });
    }
    spinLoop();
  }

  /* The wheel turns from rf to rot, easing out, ending at `at`. */
  var raf = window.requestAnimationFrame || window.webkitRequestAnimationFrame || function (fn) { return setTimeout(fn, 33); };
  var spinning = false;
  var lastAngle = null;
  function paintWheel() {
    var g = $("wl-rot");
    if (!g || !S) return false;
    var now = serverNow();
    var angle = E.spinAngle(S, now);
    if (angle !== lastAngle) {
      g.setAttribute("transform", "rotate(" + angle.toFixed(2) + ")");
      lastAngle = angle;
    }
    var moving = S.ph === "spun" && now < S.at;
    var box = els["wl-wheel-box"];
    var cls = moving ? "wl-wheel-box is-spinning" : "wl-wheel-box";
    if (box.className !== cls) box.className = cls;
    return moving;
  }
  function spinLoop() {
    if (!paintWheel() || spinning) return;
    spinning = true;
    (function step() {
      if (!paintWheel()) { spinning = false; return; }
      raf(step);
    })();
  }

  function renderOver() {
    var win = E.winners(S);
    var names = [];
    for (var i = 0; i < win.length; i++) names.push(nameOf(win[i]));
    setText(els["wl-winner"], names.length > 1 ? names.join(" & ") + " tie!" : (names[0] || "Nobody") + " wins!");
    var order = S.o.slice().sort(function (a, b) { return ((S.tot || {})[b] || 0) - ((S.tot || {})[a] || 0); });
    var html = "";
    for (var j = 0; j < order.length; j++) {
      var pid = order[j];
      html += '<li' + (win.indexOf(pid) !== -1 ? ' class="is-win"' : "") + "><span>" + (j + 1) + ". " + esc(nameOf(pid)) + "</span><em>" +
        E.money((S.tot || {})[pid] || 0) + "</em></li>";
    }
    setHtml(els["wl-final"], html);
    paintStart(players(), els["tv-again"], els["tv-again-note"]);
    if (!startAsked) setText(els["tv-again-note"], NOINPUT ? "The host can play again from their phone" : "");
  }

  var confettiOn = false;
  function confetti(on) {
    if (on === confettiOn) return;
    confettiOn = on;
    var box = els["wl-confetti"];
    if (!on) { box.innerHTML = ""; return; }
    var colors = ["#f5c518", "#e8508f", "#2f7fd8", "#3aa55d", "#f07f22", "#ffffff"];
    var html = "";
    for (var i = 0; i < 46; i++) {
      html += '<i style="left:' + ((i * 37) % 100) + "%;background:" + colors[i % colors.length] +
        ";-webkit-animation-delay:" + ((i * 0.23) % 3.6).toFixed(2) + "s;animation-delay:" + ((i * 0.23) % 3.6).toFixed(2) + 's"></i>';
    }
    box.innerHTML = html;
  }

  /* Start lives on the TV too: it writes wheel/start and the host's phone
     starts the game. */
  function askStart() {
    if (!roomRef || !room) return;
    startAsked = serverNow();
    roomRef.child("wheel/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }

  /* ---------- room ---------- */

  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function randomCode() {
    var out = "";
    for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    return out;
  }
  function savedRoom() { try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; } }
  function saveRoom(value) { try { localStorage.setItem(ROOM_KEY, value); } catch (e) {} }
  function expired(data) { return typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS; }

  function createRoom(tries) {
    if (creating && !tries) return;
    creating = true;
    tries = tries || 0;
    if (tries > 8) {
      creating = false;
      message("Couldn't open a room. Check the TV's internet" + (VIA ? ". Trying again\u2026" : ", then reload."));
      if (VIA) setTimeout(function () { if (!code || !room) createRoom(0); }, 10000);
      return;
    }
    message("Opening a room\u2026");
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (current) {
      if (current !== null) return undefined;
      return { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: "wheel", wheel: { stage: "lobby" } };
    }, function (error, committed) {
      if (error || !committed) { createRoom(tries + 1); return; }
      creating = false;
      saveRoom(next);
      watch(next);
    }, false);
  }

  function openRoom() {
    var last = savedRoom();
    if (last.length !== 4) { createRoom(0); return; }
    message("Opening a room\u2026");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      if (data && data.tvId === uid && data.game === "wheel" && !expired(data)) watch(last);
      else createRoom(0);
    }, function () { createRoom(0); });
  }

  function leave() {
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    S = null;
    sRaw = "";
    code = "";
    qrFor = "";
    setText(els["tv-room"], "");
    confetti(false);
    try { history.replaceState(null, "", location.pathname + (EMU ? "?emu=1" : "")); } catch (e) {}
    if (VIA && VIA !== "browser") { createRoom(0); return; }
    screen("tv-entry");
    els["tv-code"].value = "";
  }

  /* A different game in this room: the main TV page shows those. */
  function toRootTv(roomCode) {
    location.replace("../../tv.html?room=" + roomCode + emuQuery() + viaQuery());
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    S = null;
    sRaw = "";
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery()); } catch (e) {}
    message("Finding room " + code + "\u2026");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; deadRoom("No room " + code + "."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game !== "wheel") {
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      clearTimeout(deadTimer);
      if (followGo(data)) return;
      room = data;
      render();
    }, function () {
      message("Lost the connection. Check the TV's internet.");
    });
  }

  var deadTimer = 0;
  function deadRoom(text) {
    clearTimeout(deadTimer);
    if (!VIA) { message(text + " Press Change room to open a new one."); return; }
    message(text + " Opening a new room\u2026");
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
  function tellShell(force) {
    if (!BRIDGE || !code || !room) return;
    var stage = wheelNode().stage || "lobby";
    var key = code + "|wheel|" + stage;
    if (!force && key === bridgeSent) return;
    bridgeSent = key;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: "wheel", stage: stage, via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { tellShell(true); });

  /* A host phone typed this TV's code: it points rooms/{tv code}/go at its
     own room and names this TV as that room's tvId. Move over to it. */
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
      var ok = target && target.tvId === uid && !expired(target) && (target.game === "wheel" || ROOT_GAMES[target.game]);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game !== "wheel") { toRootTv(next); return; }
      saveRoom(next);
      watch(next);
    }, function () { going = ""; });
    return false;
  }

  /* ---------- remote control ---------- */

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
    if (next.length !== 4) { els["tv-code"].focus(); return; }
    try { els["tv-code"].blur(); } catch (e) {}
    watch(next);
  });
  els["tv-change"].addEventListener("click", leave);
  els["tv-new"].addEventListener("click", function () { createRoom(0); });
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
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
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") keepAwake(); });
  window.addEventListener("resize", function () { qrFor = ""; if (room) render(); });

  /* The banner text for a spin changes when the wheel stops, with no new
     data from the room, so tick while a spin is live. */
  setInterval(function () { if (room && S && S.ph === "spun") render(); }, 500);

  function watchNet() {
    var note = document.createElement("p");
    note.className = "tv-net is-hidden";
    note.id = "tv-net";
    note.setAttribute("role", "status");
    note.appendChild(document.createTextNode("Reconnecting\u2026"));
    document.body.appendChild(note);
    var ever = false;
    var timer = 0;
    db.ref(".info/connected").on("value", function (snap) {
      var on = snap.val() === true;
      clearTimeout(timer);
      if (on) { ever = true; note.className = "tv-net is-hidden"; return; }
      if (!ever) return;
      timer = setTimeout(function () { note.className = "tv-net"; }, 1500);
    });
  }

  function boot() {
    if (!window.firebase || !E) { message("Couldn't load. Check the TV's internet, then reload."); return; }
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
    watchNet();
    keepAwake();
    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting\u2026" : "Opening a room\u2026");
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
