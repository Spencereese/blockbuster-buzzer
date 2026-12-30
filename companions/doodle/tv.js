/* Doodle Relay: the TV view.
   ES5 on purpose (old TV Chromium 65, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV shows whose turn it is (word or
   drawing), who is done, and the step-by-step chain reveal with favorite
   stars. It also runs due game steps
   (engine.js tick in a transaction) so a backgrounded host never stalls
   play. Opening this page with no room makes one (rooms/{code}/tvId).
   ?via=cast|airplay|firetv|browser works like the other TV pages. */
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
  var GAME = "doodle";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, wheel: 1, close: 1, lobby: 1, doodle: 1, punchline: 1, dialin: 1 };
  var E = window.DoodleEngine;

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-lobby", "tv-code-big", "tv-count",
    "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-game", "dr-round", "dr-kind", "dr-stage", "dr-timer", "dr-timer-bar", "dr-board", "tv-over",
    "dr-over-stage", "tv-again", "tv-again-note", "dr-confetti", "tv-next"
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
  var ROOM_KEY = "gn-doodle-tv-room";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setHtml(el, html) { if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function show(el, on) { if (!el) return; if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", ""); }
  function hasClass(el, c) { return (" " + el.className + " ").indexOf(" " + c + " ") !== -1; }
  function addClass(el, c) { if (el && !hasClass(el, c)) el.className += " " + c; }
  function delClass(el, c) { if (el && hasClass(el, c)) el.className = (" " + el.className + " ").replace(" " + c + " ", " ").replace(/^\s+|\s+$/g, ""); }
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

  function useEmulator() {
    var host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) { return param("emu") === "1"; }
  }
  var EMU = useEmulator();
  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  if (VIA) document.body.className += " via-" + VIA + (NOINPUT ? " is-noinput" : "");
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }
  function emuQuery() { return EMU ? "&emu=1" : ""; }
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function joinUrl(roomCode) { return baseDir() + "?room=" + roomCode + emuQuery(); }

  var SCREENS = ["tv-msg", "tv-lobby", "tv-game", "tv-over"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], !NOINPUT);
  }
  function message(text) { setText(els["tv-msg-text"], text); screen("tv-msg"); }

  /* Inline SVG QR, not canvas (blank canvas QR on Fire TV WebView 66). */
  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function" || qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount(), quiet = 4, total = count + quiet * 2, d = "";
    for (var r = 0; r < count; r++) for (var c = 0; c < count; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    box.setAttribute("data-url", text);
    qrFor = text;
  }

  /* ---------- data ---------- */

  function node() { return (room && room.doodle) || {}; }
  function gNode() { return node().g || {}; }
  function book() { return node().b || {}; }
  function votes() { return node().v || {}; }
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
  function joinOrder() { var l = players(), o = []; for (var i = 0; i < l.length; i++) o.push(l[i].pid); return o; }
  function liveOrder() {
    var now = serverNow(), out = [], i, pid, row;
    var list = joinOrder();
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      row = room && room.players && room.players[pid];
      if (window.GnHost && window.GnHost.isGone(row, now)) continue;
      out.push(pid);
    }
    return out;
  }
  function nameOf(pid) { var row = room && room.players && room.players[pid]; return row && row.name ? cleanName(row.name) : "Someone"; }
  function avOf(pid) {
    var row = room && room.players && room.players[pid];
    var av = row && typeof row.av === "number" ? row.av : 0;
    return E.AVATARS[av] || E.AVATARS[0];
  }
  function parseState() {
    var raw = gNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }
  function fastMode() { return EMU && param("fast") === "1"; }

  /* Any device runs due steps; the TV is one of them. */
  var tickBusy = false;
  function tickGame(adv) {
    if (!roomRef || tickBusy || !room) return;
    if (window.GnLife && window.GnLife.paused()) return;
    if (room.life && room.life.closed) return;
    var g = gNode();
    var st = g.stage || "lobby";
    if (st !== "play" && !(typeof g.start === "number")) return;
    tickBusy = true;
    var now = serverNow();
    var n = node();
    var opts = { order: liveOrder(), book: n.b || {}, votes: n.v || {}, life: room.life || {}, adv: !!adv, fast: fastMode() };
    roomRef.child("doodle/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, now, opts);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }

  /* ---------- sound ---------- */

  var heardId = -1;
  var lastBeep = 0;
  function sounds() {
    var snd = window.GnSound;
    if (!snd || !S) return;
    var e = S.e || {};
    if (e.id && e.id !== heardId) {
      var first = heardId === -1;
      heardId = e.id;
      if (!first) {
        if (e.k === "start" || e.k === "turn") snd.play("ding", 2);
        else if (e.k === "step" || e.k === "reveal" || e.k === "chain") snd.play("correct");
        else if (e.k === "finale") snd.play("fanfare");
        else if (e.k === "over") snd.play("fanfare");
      }
    }
    if (S.ph === "play" && S.dl) {
      var left = Math.ceil((S.dl - serverNow()) / 1000);
      if (left > 0 && left <= 5 && left !== lastBeep) { lastBeep = left; snd.play("tick"); }
    }
  }

  /* ---------- drawn icons (no emoji) ---------- */

  function pencilIcon(cls) {
    return '<svg class="dr-ico ' + (cls || "") + '" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<g transform="rotate(45 24 24)"><rect x="18" y="4" width="12" height="8" rx="2" fill="#f28ca6"/>' +
      '<rect x="17" y="12" width="14" height="4" fill="#c9ced8"/><rect x="18" y="16" width="12" height="20" fill="#ffd23f"/>' +
      '<path d="M18 36h12l-6 9z" fill="#f3d2a0"/><path d="M21.6 40.6L24 45l2.4-4.4z" fill="#2a2233"/></g></svg>';
  }
  function wordIcon(cls) {
    return '<svg class="dr-ico ' + (cls || "") + '" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<rect x="5" y="9" width="38" height="26" rx="6" fill="#fff8ec" stroke="#2a2233" stroke-width="3"/>' +
      '<path d="M15 35l-3 8 11-8z" fill="#fff8ec" stroke="#2a2233" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M12 18h24M12 25h16" stroke="#7c4dcc" stroke-width="3.4" stroke-linecap="round"/></svg>';
  }
  function starIcon(cls) {
    var d = "", i, a;
    for (i = 0; i < 10; i++) { a = -Math.PI / 2 + i * Math.PI / 5; d += (i ? "L" : "M") + (24 + Math.cos(a) * (i % 2 ? 9 : 21)).toFixed(1) + " " + (24 + Math.sin(a) * (i % 2 ? 9 : 21)).toFixed(1); }
    return '<svg class="dr-ico ' + (cls || "") + '" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="' + d + 'Z" fill="#ffd23f" stroke="#b8860b" stroke-width="2.5" stroke-linejoin="round"/></svg>';
  }
  function arrowIcon() {
    return '<svg class="dr-arrow" viewBox="0 0 40 24" aria-hidden="true" focusable="false"><path d="M2 12h28M22 3l9 9-9 9" fill="none" stroke="#ffd23f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  /* ---------- render ---------- */

  var paintKey = "";
  function render(force) {
    if (!room) return;
    parseState();
    if (force) tickGame();
    sounds();
    var stage = gNode().stage || "lobby";
    var g = gNode();
    var list = players();
    var bk = S ? JSON.stringify(book()[S.gid] || {}) : "";
    var vt = S ? JSON.stringify(votes()) : "";
    var stamp = (g.a || 0) + "|" + stage + "|" + list.length + "|" + (room.hostId || "") + "|" + bk.length + "|" + vt;
    if (S) stamp += "|" + bk;
    if (!force && stamp === paintKey && stage === "play") { renderTimer(); paintNext(); return; }
    paintKey = stamp;
    setText(els["tv-room"], "Room " + code);
    if ((stage === "play" || stage === "over") && !S) stage = "lobby";
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    confetti(stage === "over" && !!S);
    tellShell(false);
    noteDoodleNight(stage);
  }

  function noteDoodleNight(stage) {
    var favs, top, winners, seen, places, i, f, nm, order, key;
    if (!window.GNNight || !S || stage !== "over") return;
    favs = E.favorites(S, votes());
    top = favs.length ? favs[0].n : 0;
    winners = [];
    seen = {};
    if (top > 0) {
      for (i = 0; i < favs.length; i++) {
        f = favs[i];
        if (f.n !== top) break;
        nm = nameOf(authorOf(f.c, f.k));
        if (!seen[nm]) { seen[nm] = 1; winners.push({ name: nm, score: top }); }
      }
      window.GNNight.noteMoment("doodle", { kind: "doodle", name: winners[0].name, votes: top });
    }
    places = winners.slice();
    order = liveOrder();
    for (i = 0; i < order.length; i++) {
      nm = nameOf(order[i]);
      if (!seen[nm]) { seen[nm] = 1; places.push({ name: nm, score: 0 }); }
    }
    key = "doodle:" + code + ":" + (S.gid || 0);
    if (window.GNNight.finish({ game: "doodle", title: "Doodle Relay", key: key, places: places }) && db) window.GNNight.publish(db, code);
  }

  function renderLobby() {
    var ids = liveOrder();
    var list = players().filter(function (p) {
      var row = room && room.players && room.players[p.pid];
      return ids.indexOf(p.pid) !== -1 && (!window.GnPlayers || !row || window.GnPlayers.listed(row, typeof serverNow === "function" ? serverNow() : Date.now()));
    });
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" : "Waiting for players");
    var chips = "";
    for (var i = 0; i < list.length; i++) {
      chips += '<li class="tv-chip"><i style="background:' + E.AVATARS[list[i].av] + '"></i>' + esc(list[i].name) +
        (room.hostId === list[i].pid ? " \u00b7 host" : "") + "</li>";
    }
    setHtml(els["tv-chips"], chips);
    paintStart(list, els["tv-start"], els["tv-start-note"]);
  }
  function startNote(list) {
    var g = gNode();
    var pending = startAsked && g.start && g.start >= startAsked - 5000;
    if (!list.length) return "Scan the code to join";
    if (list.length < E.MIN) return "Need " + E.MIN + " or more players";
    if (list.length > E.MAX) return "Up to " + E.MAX + " players";
    if (pending) return "Starting\u2026";
    return NOINPUT ? "The host starts from their phone" : "";
  }
  function paintStart(list, btn, note) {
    var g = gNode();
    var pending = startAsked && g.start && g.start >= startAsked - 5000;
    btn.disabled = list.length < E.MIN || list.length > E.MAX || !!pending;
    setText(note, startNote(list));
    if (btn.disabled && document.activeElement === btn) { try { btn.blur(); } catch (e) {} }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body) && !NOINPUT) { try { btn.focus(); } catch (e2) {} }
  }

  function canAdvance() {
    return !NOINPUT && S && stageNow() === "play" && (S.ph === "reveal" || S.ph === "vote" || S.ph === "finale");
  }
  function paintNext() { show(els["tv-next"], canAdvance()); }
  function askAdvance() {
    if (!roomRef || !S || !canAdvance()) return;
    tickGame(true);
  }

  /* ---------- cards ---------- */

  function chainCountLabel() {
    var active = E.activeChains(S, liveOrder());
    var pos = E.indexOf(active, S.c);
    return "Chain " + (pos < 0 ? 1 : pos + 1) + " of " + active.length;
  }
  function whoTag(pid, cls) {
    return '<span class="dr-who ' + (cls || "") + '"><i style="background:' + avOf(pid) + '"></i>' + esc(nameOf(pid)) + "</span>";
  }
  /* Author of chain c at step k. */
  function authorOf(c, k) { return S.o[E.mod(c + k, S.n)]; }
  function entry(c, k) { return E.entryAt(book(), S.gid, c, k); }

  /* One album card. state: "" | "is-new" | "is-fav" */
  function cardHtml(c, k, extra) {
    var e = entry(c, k);
    var kind = E.entryKind(e, k);
    var body;
    if (!e) body = '<div class="dr-blank" aria-label="No entry"></div>';
    else if (kind === "word") body = '<p class="dr-word">' + esc(e.w || "") + "</p>";
    else body = '<div class="dr-draw">' + E.svg(e.d || "") + "</div>";
    if (e && ((kind === "word" && !e.w) || (kind === "draw" && !e.d))) body = '<div class="dr-blank" aria-label="Blank"></div>';
    return '<div class="dr-card dr-card-' + kind + " " + (extra || "") + '" data-k="' + k + '">' +
      '<div class="dr-card-in">' + body + "</div>" +
      '<div class="dr-card-foot">' + (kind === "word" ? wordIcon("dr-mini") : pencilIcon("dr-mini")) + whoTag(authorOf(c, k)) + "</div>" +
      '<div class="dr-stars" id="dr-stars-' + c + "-" + k + '"></div></div>';
  }

  function chainHtml(c, upto, votesOn) {
    var steps = E.visibleSteps(S, book(), liveOrder(), c);
    var html = '<div class="dr-chain-head">' + whoTag(S.o[c], "dr-owner") + '<span class="dr-chain-n">' + chainCountLabel() + "</span></div>";
    var n = Math.max(1, steps.length);
    var rows = n > 6 ? 2 : 1, per = Math.ceil(n / rows), size = rows === 2 ? "dr-w" + per : "dr-n" + n;
    html += '<div class="dr-strip' + (rows === 2 ? " dr-rows" : "") + '" id="dr-strip">';
    for (var r = 0; r < rows; r++) {
      html += '<div class="dr-srow ' + size + '">';
      for (var i = r * per; i < Math.min(n, (r + 1) * per); i++) {
        var k = steps[i];
        if (i % per) html += arrowIcon();
        if (typeof k !== "number") continue;
        if (k <= upto) html += cardHtml(c, k, k === upto ? "is-new" : "");
        else html += '<div class="dr-card dr-card-later"><span class="dr-qmark">?</span></div>';
      }
      html += "</div>";
    }
    html += "</div>";
    return html;
  }

  function paintStars(c, showCounts) {
    if (!S) return;
    var t = E.tally(S, votes(), c);
    var best = 0, k;
    for (k = 0; k < t.length; k++) best = Math.max(best, t[k]);
    for (k = 0; k < S.n; k++) {
      var box = $("dr-stars-" + c + "-" + k);
      if (!box) continue;
      var card = box.parentNode;
      var html = "";
      if (showCounts && t[k] > 0) {
        for (var i = 0; i < Math.min(t[k], 5); i++) html += starIcon("dr-star");
        if (t[k] > 5) html += "<b>+" + (t[k] - 5) + "</b>";
      }
      setHtml(box, html);
      if (showCounts && best > 0 && t[k] === best) addClass(card, "is-fav"); else delClass(card, "is-fav");
    }
  }

  function renderGame() {
    var kind = E.kindOf(S.r);
    if (S.ph === "play") {
      setText(els["dr-round"], "Step " + (S.r + 1) + " of " + S.n);
      setHtml(els["dr-kind"], (kind === "word" ? wordIcon() : pencilIcon()) );
    } else {
      setText(els["dr-round"], chainCountLabel());
      setHtml(els["dr-kind"], S.ph === "vote" || S.ph === "finale" ? starIcon() : "");
    }
    var key = S.ph + "|" + S.r + "|" + S.c + "|" + S.k + "|" + S.gid;
    var stage = els["dr-stage"];
    if (key !== stageKey) {
      stageKey = key;
      if (S.ph === "play") stage.innerHTML = playHtml();
      else stage.innerHTML = chainHtml(S.c, S.ph === "reveal" ? S.k : S.n - 1);
    }
    if (S.ph === "play") paintPlay();
    if (S.ph !== "play") paintStars(S.c, S.ph === "finale");
    renderTimer();
    renderBoard();
    if (S.ph === "play") addClass(els["dr-board"], "is-hidden"); else delClass(els["dr-board"], "is-hidden");
    paintNext();
  }
  var stageKey = "";

  /* Play: a big drawn icon of the task and a ring of players with done marks. */
  function taskLine() {
    if (!S) return "";
    if (E.kindOf(S.r) === "draw") return "Draw this";
    if (S.r === 0) return "Write a secret phrase";
    return "Caption the drawing";
  }
  function playHtml() {
    var kind = E.kindOf(S.r);
    return '<div class="dr-play"><div class="dr-task">' + (kind === "word" ? wordIcon("dr-big") : pencilIcon("dr-big")) +
      '<p class="dr-taskline">' + esc(taskLine()) + '</p></div><ul class="dr-ring" id="dr-ring"></ul></div>';
  }
  function paintPlay() {
    var ring = $("dr-ring");
    if (!ring) { els["dr-stage"].innerHTML = playHtml(); ring = $("dr-ring"); }
    var done = E.doneList(S, book());
    var here = E.present(S, liveOrder());
    var html = "";
    for (var i = 0; i < here.length; i++) {
      var p = here[i];
      html += '<li class="' + (E.indexOf(done, p) !== -1 ? "is-done" : "") + '"><i style="background:' + avOf(p) + '"></i><span>' + esc(nameOf(p)) + "</span></li>";
    }
    setHtml(ring, html);
  }

  function renderTimer() {
    var bar = els["dr-timer"], fill = els["dr-timer-bar"];
    if (!bar || !S) return;
    var on = stageNow() === "play" && (S.ph === "play" || S.ph === "vote") && S.dl;
    if (on) addClass(bar, "is-on"); else delClass(bar, "is-on");
    if (!on) return;
    var len = S.ph === "vote" ? E.T.vote : E.T[E.kindOf(S.r)];
    len = len * (typeof S.sp === "number" && S.sp > 0 ? S.sp : 1);
    var left = Math.max(0, S.dl - serverNow());
    var f = Math.max(0, Math.min(1, left / len));
    fill.style.width = (f * 100).toFixed(1) + "%";
    if (left <= 8000) addClass(bar, "is-low"); else delClass(bar, "is-low");
  }

  function renderBoard() {
    var html = "", i, p;
    if (S.ph === "play") {
      var done = E.doneList(S, book());
      var here = E.present(S, liveOrder());
      for (i = 0; i < here.length; i++) {
        p = here[i];
        html += '<li class="' + (E.indexOf(done, p) !== -1 ? "is-done" : "") + '"><i class="dr-dot" style="background:' + avOf(p) + '"></i>' + esc(nameOf(p)) + '<span class="dr-lock"></span></li>';
      }
    } else if (S.ph === "vote") {
      var voted = E.votedList(S, votes());
      var voters = E.present(S, liveOrder());
      for (i = 0; i < voters.length; i++) {
        p = voters[i];
        html += '<li class="' + (E.indexOf(voted, p) !== -1 ? "is-done" : "") + '"><i class="dr-dot" style="background:' + avOf(p) + '"></i>' + esc(nameOf(p)) + starIcon("dr-lockstar") + "</li>";
      }
    } else {
      for (i = 0; i < S.n; i++) html += '<li class="dr-chaindot' + (i === S.c ? " is-cur" : i < S.c ? " is-done" : "") + '">' + (i + 1) + "</li>";
    }
    setHtml(els["dr-board"], html);
  }

  function renderOver() {
    var box = els["dr-over-stage"];
    var favs = E.favorites(S, votes());
    var html = '<div class="dr-over"><p class="dr-over-kicker">Game over</p><h2 class="dr-over-title">Highlights</h2>';
    html += '<div class="dr-favs">';
    var shown = 0, c, steps, last, f, i, j;
    if (favs.length) {
      for (i = 0; i < favs.length; i++) {
        f = favs[i];
        html += '<div class="dr-fav"><div class="dr-fav-card">' + cardHtml(f.c, f.k, "is-fav") + '</div><div class="dr-fav-n">';
        for (j = 0; j < Math.min(f.n, 6); j++) html += starIcon("dr-star");
        html += "</div><p class=\"dr-fav-who\">" + esc(nameOf(S.o[f.c])) + "</p></div>";
        shown++;
      }
    }
    for (c = 0; c < S.n; c++) {
      var already = false;
      for (i = 0; i < favs.length; i++) if (favs[i].c === c) already = true;
      if (already) continue;
      steps = E.visibleSteps(S, book(), liveOrder(), c);
      last = steps.length ? steps[steps.length - 1] : -1;
      if (last < 0) continue;
      html += '<div class="dr-fav"><div class="dr-fav-card">' + cardHtml(c, last, "") + '</div><p class="dr-fav-who">' + esc(nameOf(S.o[c])) + "</p></div>";
      shown++;
    }
    html += "</div>";
    if (shown < S.n) html += '<p class="dr-over-note">Showing ' + shown + " of " + S.n + " chains.</p>";
    html += "</div>";
    setHtml(box, html);
    var ids = liveOrder();
    paintStart(players().filter(function (p) { return ids.indexOf(p.pid) !== -1; }), els["tv-again"], els["tv-again-note"]);
  }

  var confettiOn = false;
  function confetti(on) {
    if (on === confettiOn) return;
    confettiOn = on;
    var box = els["dr-confetti"];
    if (!on) { box.innerHTML = ""; return; }
    var colors = ["#ffd23f", "#ff6b9d", "#7c4dcc", "#4dabf7", "#ffffff"];
    var html = "";
    for (var i = 0; i < 40; i++) {
      var d = ((i * 0.23) % 3.6).toFixed(2);
      html += '<i style="left:' + ((i * 37) % 100) + "%;background:" + colors[i % colors.length] + ";-webkit-animation-delay:" + d + "s;animation-delay:" + d + 's"></i>';
    }
    box.innerHTML = html;
  }

  /* ---------- lobby actions ---------- */

  function askStart() {
    if (!roomRef || !room) return;
    var list = players();
    if (list.length < E.MIN || list.length > E.MAX) return;
    startAsked = serverNow();
    roomRef.child("doodle/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }

  /* ---------- room ---------- */

  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function randomCode() { var out = ""; for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return out; }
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
      return { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: GAME,
        doodle: { g: { stage: "lobby" } } };
    }, function (error, committed) {
      if (error || !committed) { createRoom(tries + 1); return; }
      creating = false;
      saveRoom(next);
      var prev = window.GnLife ? window.GnLife.tvTakePrev() : "";
      if (prev && prev !== next) db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: GAME }).catch(function () {});
      watch(next);
    }, false);
  }
  function openRoom() {
    var last = VIA ? savedRoom() : "";
    if (last.length !== 4) { createRoom(0); return; }
    message("Opening a room\u2026");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed) && !(data.doodle && data.doodle.g && data.doodle.g.stage === "over")) watch(last);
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
  function stageNow() { return gNode().stage || "lobby"; }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: GAME, stage: st,
      inGame: st === "play", over: st === "over", isHost: false, now: serverNow,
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
      ref.child("life").update({ closed: serverNow(), why: why || (stageNow() === "over" ? "done" : "menu"), pause: null }).then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }
  function leaveNow() {
    if (roomRef) roomRef.off();
    roomRef = null; room = null; S = null; sRaw = ""; code = ""; qrFor = "";
    setText(els["tv-room"], "");
    confetti(false);
    goHubMenu();
  }
  function toRootTv(roomCode) { location.replace("../../tv.html?room=" + roomCode + emuQuery() + viaQuery()); }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next; room = null; S = null; sRaw = "";
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery()); } catch (e) {}
    message("Finding room " + code + "\u2026");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; deadRoom("No room " + code + "."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game === "lobby") { goHubMenu(); return; }
      if (data.game !== GAME) {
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
      render(true);
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
    }, function () { message("Lost the connection. Check the TV's internet."); });
  }
  var deadTimer = 0;
  function deadRoom(text) {
    clearTimeout(deadTimer);
    if (!VIA) { message(text + " Press Back for the menu."); return; }
    message(text + " Opening a new room\u2026");
    var from = code;
    deadTimer = setTimeout(function () {
      if (code !== from) return;
      if (roomRef) roomRef.off();
      roomRef = null; room = null;
      createRoom(0);
    }, 3000);
  }
  var bridgeSent = "";
  function tellShell(force) {
    if (!BRIDGE || !code || !room) return;
    var stage = stageNow();
    var key = code + "|" + GAME + "|" + stage;
    if (!force && key === bridgeSent) return;
    bridgeSent = key;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: GAME, stage: stage, via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { tellShell(true); });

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
      var ok = target && target.tvId === uid && !expired(target) && !(target.life && target.life.closed) && (target.game === GAME || ROOT_GAMES[target.game]);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game !== GAME) { toRootTv(next); return; }
      saveRoom(next);
      watch(next);
    }, function () { going = ""; });
    return false;
  }

  /* ---------- remote control ---------- */

  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) if ((list[i].offsetWidth || list[i].offsetHeight) && !list[i].disabled) out.push(list[i]);
    return out;
  }
  document.addEventListener("keydown", function (event) {
    var kc = event.keyCode;
    var key = event.key || "";
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack" || kc === 8;
    if (isBack && !event.defaultPrevented) {
      var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
      if (!lifeOpen && !(stageNow() === "play")) { event.preventDefault(); leave(); }
      return;
    }
    var back = key === "ArrowUp" || key === "ArrowLeft" || kc === 37 || kc === 38;
    var fwd = key === "ArrowDown" || key === "ArrowRight" || kc === 39 || kc === 40;
    if (!back && !fwd) return;
    var list = focusables();
    if (!list.length) return;
    var at = list.indexOf(document.activeElement);
    var next = at === -1 ? 0 : (at + (fwd ? 1 : -1) + list.length) % list.length;
    list[next].focus();
    event.preventDefault();
  });
  els["tv-change"].addEventListener("click", leave);
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
  if (els["tv-next"]) els["tv-next"].addEventListener("click", function () { askAdvance(); });
  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement, doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen(); else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try { if (root.requestFullscreen) root.requestFullscreen(); else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen(); } catch (e) {}
  });
  window.addEventListener("resize", function () { qrFor = ""; if (room) render(); });
  setInterval(function () { if (room) { tickGame(); sounds(); if (S && stageNow() === "play") renderTimer(); } }, 500);
  setInterval(function () { if (room) render(false); }, 2000);

  function watchNet() {
    var note = document.createElement("p");
    note.className = "tv-net is-hidden";
    note.id = "tv-net";
    note.setAttribute("role", "status");
    note.appendChild(document.createTextNode("Reconnecting\u2026"));
    document.body.appendChild(note);
    var ever = false, timer = 0;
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
    db.ref(".info/serverTimeOffset").on("value", function (snap) { var v = snap.val(); offset = typeof v === "number" ? v : 0; });
    watchNet();
    if (window.GnSound) { window.GnSound.music(true); window.GnSound.paint(); }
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
    auth.signInAnonymously().catch(function () { if (!started) message("Couldn't connect. Check the TV's internet, then reload."); });
  }
  boot();
})();
