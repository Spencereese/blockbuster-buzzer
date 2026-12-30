/* Wheel of Misfortune: the TV view.
   ES5 on purpose (old Chromium on TVs, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV draws the board, spins the
   wheel, plays sounds, and also applies due game steps (land, the current
   player's move, next round) so a backgrounded host never stalls play.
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
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, close: 1, charades: 1, doodle: 1, punchline: 1, wtj: 1, dialin: 1, lobby: 1 };
  var E = window.WheelEngine;

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-entry", "tv-form", "tv-code", "tv-msg", "tv-msg-text", "tv-new",
    "tv-lobby", "tv-code-big", "tv-link", "tv-count", "tv-chips", "tv-qr", "tv-start", "tv-start-note",
    "tv-endnight",
    "tv-game", "tv-over", "tv-again", "tv-again-note", "wl-legend", "wl-board", "wl-cat", "wl-banner",
    "wl-scores", "wl-used", "wl-round", "wl-turn", "wl-ring", "wl-wheel-box", "wl-join", "wl-winner", "wl-final", "wl-confetti"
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
    show($("wl-turn-head"), id === "tv-game");
    var bc = document.body.className.replace(/\s*wl-playing/g, "");
    document.body.className = bc + (id === "tv-game" ? " wl-playing" : "");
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
    var list = players(), i, seen = {}, clash = false, av;
    for (i = 0; i < list.length; i++) {
      av = list[i].av;
      if (seen[av]) clash = true;
      seen[av] = true;
    }
    if (clash) {
      for (i = 0; i < list.length; i++) if (list[i].pid === pid) return E.AVATARS[i % E.AVATARS.length];
    }
    var row = room && room.players && room.players[pid];
    av = row && typeof row.av === "number" ? row.av : 0;
    return E.AVATARS[av] || E.AVATARS[0];
  }
  function wheelNode() { return (room && room.wheel) || {}; }
  function parseState() {
    var raw = wheelNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.opt === 1) { S = null; sRaw = raw; return; }
      S = parsed;
      sRaw = raw;
    } catch (e) { S = null; sRaw = ""; }
  }

  function presence(now) {
    var players = (room && room.players) || {};
    var seated = [];
    var gone = [];
    var pid;
    for (pid in players) {
      if (!players.hasOwnProperty(pid) || !players[pid] || typeof players[pid].name !== "string") continue;
      seated.push(pid);
      if (window.GnHost && window.GnHost.isGone(players[pid], now)) gone.push(pid);
    }
    return { seated: seated, gone: gone };
  }

  function joinOrder() {
    var players = (room && room.players) || {};
    var ids = [];
    var k;
    for (k in players) {
      if (players[k] && players[k].name) ids.push(k);
    }
    ids.sort(function (a, b) {
      var ja = players[a].joined || 0, jb = players[b].joined || 0;
      if (ja !== jb) return ja - jb;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return ids;
  }

  var tickBusy = false;
  function tickWheel() {
    if (!roomRef || tickBusy || !room) return;
    if (window.GnLife && window.GnLife.frozen()) return;
    tickBusy = true;
    var now = serverNow();
    roomRef.child("wheel").transaction(function (cur) {
      if (!cur) return;
      var drop = cur && typeof cur.drop === "string" ? cur.drop : "";
      var canDrop = !!(drop && window.GnHost && window.GnHost.isGone((room.players || {})[drop], now));
      var here = presence(now);
      var res = E.tick(cur, now, { order: joinOrder(), drop: drop, canDrop: canDrop, seated: here.seated, gone: here.gone });
      if (!res.changed) return;
      return res.wheel;
    }, function () { tickBusy = false; }, false);
  }

  var expireTimer = 0;
  var expireFor = 0;
  function armExpire(at) {
    if (expireFor === at && expireTimer) return;
    clearTimeout(expireTimer);
    expireFor = at;
    expireTimer = setTimeout(function () { expireTimer = 0; tickWheel(); }, Math.max(30, at - serverNow()) + 40);
  }
  var RING = 97.389;
  function paintRing() {
    if (S && S.ph === "toss" && S.tb) {
      var leftSecs = Math.max(0, Math.ceil((S.tu - serverNow()) / 1000));
      setText(els["wl-banner"], tossCountdown());
      fitText(els["wl-banner"], 1.9, 1.25);
    }
    var el = els["wl-ring"];
    var val = el ? el.querySelector(".wl-ring-val") : null;
    if (!el || !val) return;
    var ticking = !!(S && S.td && (S.ph === "bonus" || (E.timerOn(S) && (S.ph === "turn" || S.ph === "letter"))));
    if (!ticking) { el.hidden = true; val.style.webkitTransition = "none"; val.style.transition = "none"; return; }
    el.hidden = false;
    var now = serverNow();
    var left = E.turnLeft(S, now);
    var secsEl = document.getElementById("wl-secs");
    if (secsEl) secsEl.textContent = String(Math.max(0, Math.ceil(left / 1000)));
    var frac = S.ph === "bonus" ? Math.max(0, Math.min(1, left / 10000)) : E.turnFrac(S, now);
    el.className = "wl-ring" + (frac < 0.2 ? " is-low" : "");
    val.style.webkitTransition = "none";
    val.style.transition = "none";
    val.setAttribute("stroke-dashoffset", ((1 - frac) * RING).toFixed(2));
    void el.offsetWidth;
    if (left > 40) {
      var trans = "stroke-dashoffset " + left + "ms linear";
      val.style.webkitTransition = trans;
      val.style.transition = trans;
      val.setAttribute("stroke-dashoffset", String(RING));
    }
    armExpire(S.td);
  }

  var heardId = -1;
  var pegRaf = 0;
  var pegLast = null;
  var pegKey = "";
  /* Ticks follow the slowing wheel, one click per wedge edge. */
  function watchPegs() {
    if (pegRaf) return;
    function frame() {
      var peg, tick, key;
      pegRaf = 0;
      if (!S || S.ph !== "spun" || !S.at || serverNow() >= S.at) { pegLast = null; return; }
      key = String(S.at);
      if (key !== pegKey) { pegKey = key; pegLast = null; }
      peg = E.pegIndex(E.spinAngle(S, serverNow()));
      if (pegLast == null) pegLast = peg;
      else if (peg !== pegLast) {
        pegLast = peg;
        if (window.WheelSound && window.WheelSound.play) window.WheelSound.play("tick");
        tick = document.querySelector(".wl-tick");
        if (tick) {
          tick.className = "wl-tick";
          void tick.offsetWidth;
          tick.className = "wl-tick is-tick";
        }
      }
      pegRaf = requestAnimationFrame(frame);
    }
    pegRaf = requestAnimationFrame(frame);
  }
  function playSounds() {
    var sound = window.WheelSound;
    if (!sound || !S) return;
    if (S.ph === "spun" && S.at && serverNow() < S.at) watchPegs();
    else { pegLast = null; pegKey = ""; }
    var e = S.e || {};
    if (e.id && e.id !== heardId) {
      heardId = e.id;
      /* Letter hit and miss use WheelTone (ehh-ehh / ding), not the shared buzz. */
      if (e.k === "miss" || e.k === "vmiss" || e.k === "hit" || e.k === "vowel") return;
      sound.event(e);
    }
  }

  var cueSeen = -1;
  var missTimer = 0;
  function dismissMiss() {
    clearTimeout(missTimer);
    missTimer = 0;
    var box = $("wl-miss");
    if (!box) return;
    box.className = "wl-miss";
    box.setAttribute("hidden", "");
  }
  function paintMiss(letter) {
    var box = $("wl-miss");
    var call, title, sub;
    if (!box || !E.missCallout) return;
    call = E.missCallout(letter);
    title = $("wl-miss-title");
    sub = $("wl-miss-sub");
    if (title) title.textContent = call.title;
    if (sub) sub.textContent = call.sub;
    box.removeAttribute("hidden");
    box.className = "wl-miss";
    void box.offsetWidth;
    box.className = "wl-miss is-on";
    clearTimeout(missTimer);
    missTimer = setTimeout(dismissMiss, E.MISS_HOLD || 2000);
  }
  function cueFresh(ev) {
    var age;
    if (!ev || typeof ev.at !== "number") return false;
    age = serverNow() - ev.at;
    return age >= -1000 && age < 2200;
  }
  function playLetterCue(ev) {
    var tone = window.WheelTone;
    var sound;
    if (tone && tone.event && tone.event(ev)) return;
    sound = window.WheelSound;
    /* Don't open an AudioContext here. A tap already unlocked the shared player, or sound stays off. */
    if (!sound || !sound.play || !sound.ready || !sound.ready()) return;
    if (sound.muted && sound.muted()) return;
    try {
      if (ev.k === "miss" || ev.k === "vmiss") sound.play("miss");
      else sound.play("ding", ev.n || 1);
    } catch (err) {}
  }
  function noteLetterCue() {
    var ev, k, first, letter;
    if (!S || !S.e || typeof S.e.id !== "number") return;
    if ((wheelNode().stage || "lobby") !== "play") { dismissMiss(); return; }
    ev = S.e;
    if (ev.id === cueSeen) return;
    first = cueSeen < 0;
    cueSeen = ev.id;
    k = ev.k;
    letter = k === "miss" || k === "vmiss" || k === "hit" || k === "vowel";
    if (first && !(letter && cueFresh(ev))) return;
    if (k === "miss" || k === "vmiss") {
      paintMiss(ev.l);
      playLetterCue(ev);
      return;
    }
    if (k === "hit" || k === "vowel") {
      dismissMiss();
      playLetterCue(ev);
      return;
    }
    if (k === "solve" || k === "over") dismissMiss();
  }

  function paintMute() {
    var btn = els["tv-mute"];
    var sound = window.WheelSound;
    if (!btn || !sound) return;
    var on = !sound.muted();
    btn.setAttribute("aria-pressed", on ? "false" : "true");
    btn.textContent = on ? "Sound on" : "Sound off";
    btn.setAttribute("aria-label", on ? "Mute sounds" : "Unmute sounds");
  }

  /* ---------- render ---------- */

  function render() {
    if (!room) return;
    parseState();
    tickWheel();
    noteLetterCue();
    playSounds();
    var w = wheelNode();
    var stage = w.stage || "lobby";
    setText(els["tv-room"], "Room " + code);
    if (stage === "play" && S) {
      if (els["tv-game"].hidden) screen("tv-game");
      renderGame();
      screen("tv-game");
    }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    if (window.GnSound && window.GnSound.theme) window.GnSound.theme(stage === "lobby" ? "lobby" : "wheel");
    if (els["tv-endnight"]) show(els["tv-endnight"], stage !== "play");
    confetti(stage === "over" && !!S);
    tellShell(false);
    noteWheelNight(stage);
    noteMonty();
  }

  function noteWheelNight(stage) {
    var places, order, i, pid, key;
    if (!window.GNNight || !S) return;
    if (S.e && S.e.k === "bankrupt") {
      window.GNNight.noteMoment("wheel", { kind: "bankrupt", name: nameOf(S.e.p), amt: S.e.amt || 0 });
    }
    if (stage !== "over") return;
    order = S.o.slice().sort(function (a, b) { return ((S.tot || {})[b] || 0) - ((S.tot || {})[a] || 0); });
    places = [];
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      places.push({ name: nameOf(pid), score: (S.tot || {})[pid] || 0 });
    }
    key = "wheel:" + code + ":" + (wheelNode().a || 0) + ":" + (S.n || 0);
    if (window.GNNight.finish({ game: "wheel", title: "Wheel of Misfortune", key: key, places: places }) && db) window.GNNight.publish(db, code);
  }

  /* Monty on the TV only. Lobby to Round 1 plays the intro once.
     A reload that opens mid-round does not. Final round and a turn
     clock hitting zero each sting once. */
  function noteMonty() {
    var stage, round1, finalId, timeUp;
    if (!room || !window.GNHost || !window.GNHost.cue) return;
    stage = wheelNode().stage || "lobby";
    round1 = false;
    finalId = "";
    timeUp = "";
    if (stage === "play" && S) {
      round1 = S.r === 1;
      if (S.n > 1 && S.r === S.n) finalId = "finale:" + S.n;
      if (E.timerOn(S) && (S.ph === "turn" || S.ph === "letter") && S.td && E.turnLeft(S, serverNow()) <= 0) {
        timeUp = "td:" + S.td;
      }
    }
    /* The intro is a hub interstitial. Keep it off the board once play is up. */
    if (stage === "play" && window.GNHost.dismiss) {
      var card = document.querySelector(".gnv.is-live");
      if (card && card.getAttribute("data-mode") === "intro") window.GNHost.dismiss();
    }
    window.GNHost.cue({
      game: "wheel",
      lobby: stage === "lobby",
      round1: stage === "play" ? false : round1,
      final: finalId,
      timeUp: timeUp
    });
  }

  function legend() {
    var opt = E.optionsOf(wheelNode());
    return "<li>" + esc(E.settingsLine(opt)) + ". Vowels cost " + E.money(E.VOWEL_COST) + ". The last round pays double.</li>";
  }

  function renderLobby() {
    var list = players().filter(function (p) {
      var row = room && room.players && room.players[p.pid || p.id];
      return !window.GnPlayers || !row || window.GnPlayers.listed(row, typeof serverNow === "function" ? serverNow() : Date.now());
    });
    setText(els["tv-code-big"], code);
    var url = joinUrl(code);
    /* "Scan to join" is already the line above; this one stays empty. */
    setText(els["tv-link"], "");
    drawQr(url);
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" : "Waiting for players");
    var chips = "";
    for (var i = 0; i < list.length; i++) {
      var initial = (list[i].name.charAt(0) || "?").toUpperCase();
      chips += '<li class="tv-chip tv-podium"><span class="tv-podium-av" aria-hidden="true"><i style="background:' +
        E.AVATARS[list[i].av] + '"></i><b>' + esc(initial) + "</b></span><span class=\"tv-podium-name\">" +
        esc(list[i].name) + "</span>" +
        (room.hostId === list[i].pid ? '<span class="tv-podium-role">Host</span>' : "") + "</li>";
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
  var cssFont = function () { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 20; };
  var remBase = 0;
  function rem() {
    if (!remBase) remBase = cssFont();
    return remBase;
  }
  function sizeBoardTiles() {
    var board = els["wl-board"];
    if (!board) return;
    var tiles = board.querySelectorAll(".wl-tile");
    var rows = board.querySelectorAll(".wl-row");
    if (!tiles.length || !rows.length) return;
    var cs = window.getComputedStyle(board);
    var aw = board.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var ah = board.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (aw <= 0 || ah <= 0) return;
    var gap = Math.max(2, Math.round(rem() * 0.16));
    var w = Math.floor((aw - 1) / 14) - gap * 2;
    var h = Math.floor((ah - 1) / rows.length) - gap * 2;
    /* Short puzzles: trim only the unused outer columns, so a short line
       can use bigger letters without splitting any word. */
    var first = 14, last = -1, i, j, cells, row, used;
    for (i = 0; i < rows.length; i++) {
      cells = rows[i].querySelectorAll(".wl-tile");
      for (j = 0; j < cells.length; j++) {
        if (!/is-dead/.test(cells[j].className) && /is-on/.test(cells[j].className)) {
          if (j < first) first = j;
          if (j > last) last = j;
        }
      }
    }
    var span = last >= first ? last - first + 1 : 14;
    /* Symmetric trimming keeps the puzzle centered. */
    var trim = Math.min(first, 13 - last);
    trim = Math.max(0, Math.min(trim, 4));
    if (rows.length === 1 && trim > 0) {
      w = Math.floor((aw - 1) / (14 - trim * 2)) - gap * 2;
    } else trim = 0;
    /* Keep letter tiles close to the shape of a game-show board. */
    if (h > w * 1.45) h = Math.floor(w * 1.45);
    if (w > h * 0.95) w = Math.floor(h * 0.95);
    w = Math.max(10, w);
    h = Math.max(18, h);
    var fs = Math.max(10, Math.round(Math.min(w * 0.72, h * 0.66)));
    var key = [w, h, gap, rows.length, trim, span].join(":");
    if (board.__size === key && tiles[0].style.width === w + "px") return;
    board.__size = key;
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      cells = row.querySelectorAll(".wl-tile");
      if (cells.length !== 14) board.__sig = "";
      for (j = 0; j < cells.length; j++) {
        used = cells[j];
        used.style.display = (j < trim || j >= 14 - trim) ? "none" : "";
        used.style.width = w + "px";
        used.style.height = h + "px";
        used.style.margin = gap + "px";
        used.style.lineHeight = (h - 2) + "px";
        used.style.fontSize = fs + "px";
      }
    }
  }

  /* Fit text into a fixed area only when its content or the screen changes. */
  function fitText(el, base, minimum) {
    if (!el) return;
    var text = el.textContent || "";
    var key = text + "|" + base + "|" + rem() + "|" + el.clientWidth + "|" + el.clientHeight;
    if (el.__fit === key) return;
    var size = base;
    el.style.fontSize = size + "rem";
    function tooBig() {
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return true;
      if (el.id === "wl-banner" && text && size > 1.55 && document.createRange) {
        var range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length > 1;
      }
      return false;
    }
    while (size > minimum && tooBig()) {
      size -= 0.1;
      el.style.fontSize = size.toFixed(2) + "rem";
    }
    el.__fit = key;
  }

  function renderBoard() {
    var pz = E.puzzleOf(S);
    var rev = S.rev || "";
    var all = S.ph === "solved" || S.ph === "over" || S.ph === "tosswon";
    var key = (S.r || 1) + "|" + pz.answer;
    var before = key === shownFor ? shownRev : null;
    var html = E.boardRows(S, { tile: "wl-tile", flip: true, before: before });
    var sig = key + "|" + rev + "|" + all + "|" + (S.tl || []).join(",");
    if (els["wl-board"].__sig !== sig) {
      els["wl-board"].innerHTML = html;
      els["wl-board"].__sig = sig;
    }
    shownFor = key;
    shownRev = all ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : rev;
    var rowCount = els["wl-board"].querySelectorAll(".wl-row").length;
    els["tv-game"].className = "tv-panel tv-game" + (rowCount <= 2 ? " is-short" : rowCount === 3 ? " is-tall is-three" : " is-tall");
    setText(els["wl-cat"], pz.cat);
    if (window.GnHouse) window.GnHouse.say("Category, " + pz.cat);
    sizeBoardTiles();
  }

  function renderUsed() {
    var rev = S.rev || "";
    var pz = E.puzzleOf(S).answer;
    var html = "";
    var abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (var i = 0; i < abc.length; i++) {
      if (i === 0 || i === 13) html += '<div class="wl-used-row">';
      var ch = abc.charAt(i);
      if (rev.indexOf(ch) === -1) html += "<span>" + ch + "</span>";
      else if (pz.indexOf(ch) !== -1) html += '<b class="is-hit">' + ch + "</b>";
      else html += '<s class="is-miss">' + ch + "</s>";
      if (i === 12 || i === 25) html += "</div>";
    }
    setHtml(els["wl-used"], html);
  }

  function renderScores() {
    var turn = E.current(S);
    var html = "";
    for (var i = 0; i < S.o.length; i++) {
      var pid = S.o[i];
      var row = room.players && room.players[pid];
      var off = !row || (window.GnHost ? window.GnHost.isGone(row, serverNow()) : row.on === false);
      html += '<li class="wl-score' + (((S.ph === "toss" && S.tb && pid === S.tb) || (pid === turn && S.ph !== "solved" && S.ph !== "over" && S.ph !== "toss" && S.ph !== "tosswon")) ? " is-turn" : "") + (off ? " is-off" : "") + '">' +
        '<div class="wl-score-card">' +
        '<p class="wl-score-name"><i style="background:' + avOf(pid) + '"></i><span>' + esc(nameOf(pid)) + "</span></p>" +
        '<div class="wl-score-money"><p class="wl-score-rb">' + E.money((S.rb || {})[pid] || 0) + "</p>" +
        '<p class="wl-score-tot">Total ' + E.money((S.tot || {})[pid] || 0) +
        ((S.fs && S.fs[pid]) ? " · Free spin" : "") + "</p></div></div></li>";
    }
    var count = S.o.length || 1;
    els["wl-scores"].className = "wl-scores is-n" + (count > 8 ? 8 : count);
    setHtml(els["wl-scores"], html);
  }

  var bannerId = -1;
  function renderToss() {
    var hold = S.ph === "toss" && E.tossHold(S);
    show($("wl-toss"), hold);
  }
  function tossCountdown() {
    var n = Math.max(0, Math.ceil(((S && S.tu) || 0) / 1000 - serverNow() / 1000));
    return nameOf(S.tb) + " buzzed in · " + n + (n === 1 ? " second left" : " seconds left");
  }

  function renderBanner() {
    var e = S.e || {};
    var now = serverNow();
    var info;
    if (S.ph === "spun" && now < S.at) info = { text: nameOf(E.current(S)) + " spins\u2026", tone: "" };
    else info = E.describe(e, nameOf);
    if (S.ph === "turn" && (e.k === "start" || e.k === "round" || e.k === "newpz")) {
      info = { text: (e.k === "round" ? "Round " + S.r + ". " : e.k === "newpz" ? "New puzzle! " : "") + nameOf(E.current(S)) + ", spin, buy a vowel, or solve.", tone: "" };
    }
    if (S.ph === "toss") {
      if (E.tossHold(S)) info = { text: "", tone: "" };
      else if (S.tb) info = { text: tossCountdown(), tone: "" };
      else if (e.k === "tmiss" || e.k === "ttime" || e.k === "tleave") info = E.describe(e, nameOf);
      else info = { text: "Buzz in when you can solve", tone: "" };
    } else if (S.ph === "tosswon") {
      info = S.tw ? { text: nameOf(S.tw) + " wins the Toss-Up!", tone: "" } : { text: "Nobody got it", tone: "" };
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
    var plain = S.ph === "toss" || S.ph === "tosswon";
    /* Use the open space above the wheel's left shoulder when there is no landing label. */
    el.style.width = landText() ? "" : "52rem";
    fitText(el, plain ? 1.9 : 2.15, 1.25);
  }

  function landText() {
    var w, k;
    if (!S) return "";
    if (S.ph === "toss" || S.ph === "tosswon") return "";
    if (S.ph === "spun") return "";
    if (S.w < 0) return "";
    w = E.WEDGES[S.w] || {};
    if (S.ph === "letter") return (S.e && S.e.amt) ? E.money(S.e.amt) : E.wedgeName(w);
    k = S.e && S.e.k;
    if (k === "bankrupt" || k === "lose" || k === "gift" || k === "spoil" || k === "free" || k === "mystery" || k === "save") return E.wedgeName(w) || (S.e && S.e.k) || "";
    return "";
  }
  function paintLand() {
    var el = $("wl-land");
    var text;
    if (!el) return;
    text = landText();
    setText(el, text);
    el.className = text ? "wl-land is-on" : "wl-land";
  }

  function renderGame() {
    mountWheel();
    show($("wl-turn-head"), true);
    var now = serverNow();
    var spinning = S.ph === "spun" && S.at && now < S.at;
    if (spinning) {
      /* A TV opened during a spin still needs the board and scores. */
      if (shownFor !== (S.r || 1) + "|" + E.puzzleOf(S).answer || !els["wl-board"].__sig) {
        renderToss();
        renderBoard();
        renderUsed();
        renderScores();
      }
      if (!spinArmed) {
        setText(els["wl-round"], (S.spd ? "Speed round · " : "") + "Round " + S.r + " of " + S.n + (S.dbl ? " · Double" : ""));
        setText(els["wl-turn"], nameOf(E.current(S)));
        setText(els["wl-banner"], nameOf(E.current(S)) + " spins\u2026");
        els["wl-banner"].className = "wl-banner";
        els["wl-banner"].style.width = "52rem";
        fitText(els["wl-banner"], 2.15, 1.25);
      }
      paintRing();
      paintLand();
      armCssSpin();
      return;
    }
    endCssSpin();
    renderToss();
    renderBoard();
    renderUsed();
    renderScores();
    renderBanner();
    setText(els["wl-round"], S.ph === "bonus" ? "Bonus round" : (S.spd ? "Speed round · " : "") + "Round " + S.r + " of " + S.n + (S.dbl ? " · Double" : ""));
    paintLand();
    var turnName = S.ph === "solved" ? nameOf((S.e || {}).p) + " solved it!" : nameOf(E.current(S));
    if (S.ph === "toss" || S.ph === "tosswon") turnName = "Toss-Up";
    setText(els["wl-turn"], turnName);
    fitText(els["wl-turn"], 3.1, 1.35);
    fitText(els["wl-cat"], 1.75, 1.1);
    paintRing();
  }

  /* Render the wheel once as a bitmap (from the SVG) and spin it with a
     single CSS transform transition. No per-frame JS, no filters. Built
     for weak TV GPUs (webOS / Chromium 79 class). */
  var spinArmed = "";
  var spinDoneTimer = 0;
  function mountWheel() {
    var box = els["wl-wheel-box"];
    if (!box || box.getAttribute("data-ready")) return;
    var svg = E.wheelSvg({ layer: "disc", id: "tvdisc" });
    /* One raster size, capped for weak TV GPUs: at most 1024 px square. */
    var px = (window.innerWidth || 1280) > 1280 ? 1024 : 768;
    svg = svg.replace("<svg ", '<svg width="' + px + '" height="' + px + '" ');
    var uri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    box.innerHTML =
      '<div class="wl-wheel-stage">' +
        '<img class="wl-wheel-disc" id="wl-rot" alt="" width="' + px + '" height="' + px + '" src="' + uri + '">' +
        '<div class="wl-tick" aria-hidden="true"></div>' +
        '<div class="wl-hub" aria-hidden="true">SPIN</div>' +
      "</div>";
    box.setAttribute("data-ready", "1");
  }
  function setDiscAngle(el, angle) {
    var t = "rotate(" + angle.toFixed(2) + "deg)";
    el.style.webkitTransform = t;
    el.style.transform = t;
    el.setAttribute("data-angle", angle.toFixed(2));
  }
  function setSpinningClass(on) {
    var has = (" " + document.body.className + " ").indexOf(" wl-is-spinning ") !== -1;
    if (on && !has) document.body.className += " wl-is-spinning";
    if (!on && has) document.body.className = document.body.className.replace(/\s*wl-is-spinning/g, "");
  }
  function armCssSpin() {
    var el = $("wl-rot");
    if (!el || !S || !S.at) return;
    var key = String(S.at) + ":" + String(S.rot);
    if (spinArmed === key) return;
    spinArmed = key;
    var now = serverNow();
    var left = S.at - now;
    var from = E.spinAngle(S, now);
    var to = S.rot || 0;
    el.style.webkitTransition = "none";
    el.style.transition = "none";
    setDiscAngle(el, from);
    void el.offsetWidth;
    if (left <= 16) { setDiscAngle(el, to); setSpinningClass(false); return; }
    var ease = "cubic-bezier(0.215, 0.61, 0.355, 1)";
    el.style.webkitTransition = "-webkit-transform " + left + "ms " + ease;
    el.style.transition = "transform " + left + "ms " + ease;
    setDiscAngle(el, to);
    setSpinningClass(true);
    clearTimeout(spinDoneTimer);
    spinDoneTimer = setTimeout(function () {
      endCssSpin();
      if (room) render();
    }, left + 40);
  }
  function endCssSpin() {
    clearTimeout(spinDoneTimer);
    spinArmed = "";
    setSpinningClass(false);
    var el = $("wl-rot");
    if (!el || !S) return;
    el.style.webkitTransition = "none";
    el.style.transition = "none";
    setDiscAngle(el, S.rot || 0);
  }

  function renderOver() {
    var win = E.winners(S);
    var names = [];
    for (var i = 0; i < win.length; i++) names.push(nameOf(win[i]));
    setText(els["wl-winner"], names.length > 1 ? names.join(" and ") + " tie" : (names[0] || "Nobody") + " wins");
    setText($("tv-over-kicker"), "Highest total");
    var order = S.o.slice().sort(function (a, b) { return ((S.tot || {})[b] || 0) - ((S.tot || {})[a] || 0); });
    var html = "";
    for (var j = 0; j < order.length; j++) {
      var pid = order[j];
      html += '<li' + (win.indexOf(pid) !== -1 ? ' class="is-win"' : "") + "><span>" + (j + 1) + ". " + esc(nameOf(pid)) + "</span><em>" +
        E.money((S.tot || {})[pid] || 0) + " · " + ((S.sv || {})[pid] || 0) + " solved</em></li>";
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
      if (window.GnLife) { window.GnLife.tvTrack(next); window.GnLife.tvSweep(db, uid, next); }
      var prev = window.GnLife ? window.GnLife.tvTakePrev() : "";
      if (prev && prev !== next) db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: "wheel" }).catch(function () {});
      watch(next);
    }, false);
  }

  /* Picking Wheel from the TV menu always opens a fresh lobby. Only a
     no-input shell (Cast, AirPlay, Fire TV) reloading mid-game picks its
     last room back up, and never one that ended. */
  function openRoom() {
    var last = VIA ? savedRoom() : "";
    if (last.length !== 4) { createRoom(0); return; }
    message("Opening a room\u2026");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      if (data && data.tvId === uid && data.game === "wheel" && !expired(data) && !(data.life && data.life.closed) && !(data.wheel && data.wheel.stage === "over")) watch(last);
      else createRoom(0);
    }, function () { createRoom(0); });
  }

  function goHubMenu() {
    var q = [];
    if (code) q.push("room=" + code);
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    location.replace("../../tv-picker.html" + (q.length ? "?" + q.join("&") : ""));
  }

  var endingNight = false;
  function runEndNight() {
    if (window.GNRecap) window.GNRecap.afterClose = function () { leaveRoom("done"); };
    if (window.GNRecap && window.GNRecap.requestEnd) window.GNRecap.requestEnd();
    else if (window.GNRecap && window.GNRecap.end) window.GNRecap.end();
  }
  function noteEndNight(data) {
    var stage = data && data.lobby && data.lobby.stage;
    if (stage !== "endnight" || endingNight) return;
    endingNight = true;
    if (roomRef) roomRef.child("lobby/stage").set("lobby").catch(function () {});
    runEndNight();
    setTimeout(function () { endingNight = false; }, 800);
  }
  function stageNow() { return wheelNode().stage || "lobby"; }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: "wheel", stage: st,
      inGame: st === "play", over: st === "over", isHost: false, now: serverNow,
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leaveRoom("quit"); }
    };
  }
  /* Ends this room (unless it already ended) and goes to the TV menu once
     the write is through, so phones see it before the page changes. */
  var leaving = false;
  function leaveRoom(why) {
    if (leaving) return;
    leaving = true;
    var from = code;
    var ref = roomRef;
    var done = false;
    var go = function () { if (done) return; done = true; if (from && window.GnLife) window.GnLife.tvLeft(from); leaveNow(); };
    if (ref && room && !(room.life && room.life.closed)) {
      ref.child("life").update({ closed: firebase.database.ServerValue.TIMESTAMP, why: why || (stageNow() === "over" ? "done" : "menu"), pause: null }).then(go, go);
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
    S = null;
    sRaw = "";
    code = "";
    qrFor = "";
    setText(els["tv-room"], "");
    confetti(false);
    goHubMenu();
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
      if (!snap.exists()) { room = null; deadRoom("No room with that code."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game === "lobby") { goHubMenu(); return; }
      if (data.game !== "wheel") {
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      clearTimeout(deadTimer);
      if (followGo(data)) return;
      room = data;
      if (window.GnHouse) window.GnHouse.adopt(data.house);
      if (data.life && data.life.closed) {
        if (VIA === "cast" || VIA === "airplay") { if (window.GnLife) window.GnLife.tvLeft(code); deadRoom("That game ended."); return; }
        leaveRoom("");
        return;
      }
      render();
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
      noteEndNight(data);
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
      var ok = target && target.tvId === uid && !expired(target) && !(target.life && target.life.closed) && (target.game === "wheel" || ROOT_GAMES[target.game]);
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
  /* Remote Back: same as the on-screen Back button (mid-game, gn-life.js asks Pause or Quit first). */
  document.addEventListener("keydown", function (event) {
    var key = event.key || "";
    var kc = event.keyCode;
    if (event.defaultPrevented || !(kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack")) return;
    var monty = document.querySelector(".gnv.is-live");
    if (monty && !monty.hidden) return;
    event.preventDefault();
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
  if (els["tv-endnight"]) els["tv-endnight"].addEventListener("click", function () { runEndNight(); });
  els["tv-new"].addEventListener("click", function () { createRoom(0); });
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
  if (els["tv-mute"]) {
    paintMute();
    els["tv-mute"].addEventListener("click", function () {
      if (window.WheelSound) window.WheelSound.toggle();
      if (window.WheelSound) window.WheelSound.unlock();
      if (window.WheelTone) window.WheelTone.unlock();
      paintMute();
    });
  }
  setInterval(function () { if (room) { tickWheel(); noteMonty(); paintRing(); } }, 250);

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
    remBase = 0;
    if (room) {
      render();
      if (!$("tv-game").hidden) {
        sizeBoardTiles();
        fitText(els["wl-turn"], 3.1, 1.35);
        fitText(els["wl-banner"], S && (S.ph === "toss" || S.ph === "tosswon") ? 1.9 : 2.15, 1.25);
      }
    }
  });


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

  /* Localhost only: paint a real missed-letter result without opening a room. */
  function previewMiss() {
    var host, order, s, spun, answer, ch, cons, i, missed;
    host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    if (param("preview") !== "miss") return false;
    if (!E) return false;
    order = ["p1", "p2"];
    s = E.newGame(order, [0, 0, 0], 1);
    spun = E.act(s, "p1", "spin", { w: 0, ms: 2200 }, 20);
    if (!spun.ok) return false;
    s = E.land(spun.state, 3000);
    missed = E.act(s, "p1", "letter", "T", 4000);
    if (!missed.ok || missed.state.e.k !== "hit") return false;
    s = missed.state;
    spun = E.act(s, "p1", "spin", { w: 1, ms: 2200 }, 5000);
    if (!spun.ok) return false;
    s = E.land(spun.state, 8000);
    answer = E.puzzleOf(s).answer;
    ch = "Q";
    if (answer.indexOf(ch) !== -1) {
      cons = E.CONSONANTS;
      for (i = 0; i < cons.length; i++) {
        if (answer.indexOf(cons.charAt(i)) === -1) { ch = cons.charAt(i); break; }
      }
    }
    missed = E.act(s, "p1", "letter", ch, 9000);
    if (!missed.ok || missed.state.e.k !== "miss") return false;
    s = missed.state;
    s.e.at = serverNow();
    room = {
      hostId: "p2",
      game: "wheel",
      players: {
        p1: { name: "Sam", av: 0, joined: 1 },
        p2: { name: "Alex", av: 1, joined: 2 }
      },
      wheel: { stage: "play" }
    };
    S = s;
    code = "PLAY";
    screen("tv-game");
    renderGame();
    noteLetterCue();
    setText(els["tv-room"], "Room PLAY");
    return true;
  }

  function montyPreviewMode() {
    var host = location.hostname;
    var mode;
    if (host !== "localhost" && host !== "127.0.0.1") return "";
    mode = param("preview");
    if (mode === "host" || mode === "mid" || mode === "lobby") return mode === "lobby" ? "host" : mode;
    return "";
  }
  function montyRoom(stage, state) {
    room = {
      hostId: "p1",
      game: "wheel",
      players: {
        p1: { name: "Sam", av: 0, joined: 1 },
        p2: { name: "Alex", av: 1, joined: 2 }
      },
      wheel: { stage: stage }
    };
    if (state) room.wheel.s = JSON.stringify(state);
    code = "PLAY";
  }
  var montyBeat = 0;
  var montyState = null;
  function bootMonty(mode) {
    if (!E) { message("Couldn't load."); return; }
    montyState = E.newGame(["p1", "p2"], [0, 1, 2], serverNow(), 30);
    window.__montyPreview = {
      lobby: function () {
        montyRoom("lobby");
        render();
      },
      round1: function () {
        montyState.r = 1;
        montyState.ph = "turn";
        montyState.td = serverNow() + 30000;
        montyRoom("play", montyState);
        render();
      },
      finalRound: function () {
        montyState.r = montyState.n;
        montyState.ph = "turn";
        montyState.td = serverNow() + 30000;
        montyRoom("play", montyState);
        render();
      },
      timesUp: function () {
        if (!montyBeat) montyBeat = serverNow() - 800;
        montyState.r = montyState.n;
        montyState.ph = "turn";
        montyState.td = montyBeat;
        montyRoom("play", montyState);
        render();
      }
    };
    if (mode === "mid") window.__montyPreview.round1();
    else window.__montyPreview.lobby();
  }

  function boot() {
    if (montyPreviewMode()) { bootMonty(montyPreviewMode()); return; }
    if (previewMiss()) return;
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
    if (window.GnSound) {
      window.GnSound.music(true);
      window.GnSound.paint();
    }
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
