/* Charades: the TV view.
   ES5 on purpose (old TV Chromium 65, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV shows the timer ring, whose turn
   it is, and the scores. It never shows the prompt: only the actor's phone
   does. It also runs due steps (engine.js tick in a transaction).
   Opening this page with no room makes one (rooms/{code}/tvId). */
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
  var GAME = "charades";
  var E = window.CharadesEngine;
  var PK = window.CharadesPacks;
  var TEAM_NAMES = { gold: "Gold", blue: "Blue" };

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-lobby", "tv-code-big", "tv-count",
    "ch-lobby-teams", "tv-start", "tv-gear", "ch-gear", "ch-opt-mode", "ch-opt-secs", "ch-opt-rounds", "ch-cfg",
    "tv-game", "ch-main", "ch-scores", "tv-over", "ch-winner", "ch-final", "tv-again", "ch-flash", "tv-qr"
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
  var ROOM_KEY = "gn-charades-tv-room";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setHtml(el, html) { if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function show(el, on) { if (!el) return; if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", ""); }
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
    qrFor = text;
  }

  /* ---------- data ---------- */

  function node() { return (room && room.charades) || {}; }
  function gNode() { return node().g || {}; }
  function cfg() { return E.cleanCfg(node().cfg); }
  function custom() { return PK.parseCustom(node().custom); }
  function players() {
    var out = [];
    var list = (room && room.players) || {};
    Object.keys(list).forEach(function (pid) {
      var row = list[pid] || {};
      if (!row.name) return;
      out.push({ pid: pid, name: cleanName(row.name), joined: typeof row.joined === "number" ? row.joined : 0,
        av: typeof row.av === "number" && row.av >= 0 && row.av < E.AVATARS.length ? row.av : 0,
        team: row.team === "gold" || row.team === "blue" ? row.team : "" });
    });
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.pid < b.pid ? -1 : 1); });
    return out;
  }
  function joinOrder() { var l = players(), o = []; for (var i = 0; i < l.length; i++) o.push(l[i].pid); return o; }
  function liveOrder() {
    var now = serverNow(), out = [], i, pid, row, list = joinOrder();
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      row = room && room.players && room.players[pid];
      if (window.GnHost && window.GnHost.isGone(row, now)) continue;
      out.push(pid);
    }
    return out;
  }
  function teamsNow() { var l = players(), o = {}; for (var i = 0; i < l.length; i++) if (l[i].team) o[l[i].pid] = l[i].team; return o; }
  function nameOf(pid) { var row = room && room.players && room.players[pid]; return row && row.name ? cleanName(row.name) : "Someone"; }
  function avIndex(pid) {
    var row = room && room.players && room.players[pid];
    var av = row && typeof row.av === "number" ? row.av : 0;
    if (av < 0 || av >= E.AVATARS.length) av = 0;
    var n = av, id = String(pid || ""), i;
    for (i = 0; i < id.length; i++) n = (n * 33 + id.charCodeAt(i)) % 997;
    return Math.abs(n) % 8;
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
  function faceHtml(av, pid) {
    var svg = window.GN_FACE ? window.GN_FACE(pid ? avIndex(pid) : (av % 8)) : "";
    return '<span class="ch-face" style="background:' + (E.AVATARS[av] || E.AVATARS[0]) + '">' + svg + "</span>";
  }
  function sideColor(s) {
    if (s === "gold" || s === "blue") return E.TEAM_COLORS[s];
    return avOf(s);
  }
  function sideStyle(s) {
    var bg = sideColor(s);
    var ink = E.chipInk ? E.chipInk(bg) : "#ffffff";
    return "background:" + bg + ";color:" + ink;
  }
  function sideName(s) {
    if (s === "gold" || s === "blue") return TEAM_NAMES[s];
    return nameOf(s);
  }
  function parseState() {
    var raw = gNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }
  function stageNow() {
    var st = gNode().stage || "lobby";
    if ((st === "play" || st === "over") && !S) st = "lobby";
    return st;
  }

  /* Any device runs due steps; the TV is one of them. */
  var tickBusy = false;
  function tickGame() {
    if (!roomRef || tickBusy || !room) return;
    if (window.GnLife && window.GnLife.paused()) return;
    if (room.life && room.life.closed) return;
    var g = gNode();
    var st = g.stage || "lobby";
    var actorGone = st === "play" && S && E.actor(S) && liveOrder().indexOf(E.actor(S)) === -1;
    var due = st === "play" && S && (actorGone || (S.ph === "count" && serverNow() >= S.nx) || (S.ph === "act" && serverNow() >= S.dl) || (S.ph === "review" && serverNow() >= S.nx));
    if (!due && !(typeof g.start === "number")) return;
    tickBusy = true;
    var now = serverNow();
    var opts = { order: liveOrder(), cfg: node().cfg, teams: teamsNow(), custom: custom(), life: room.life || {}, host: room.hostId || "" };
    roomRef.child("charades/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, now, opts);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }

  /* ---------- sound + flashes ---------- */

  var heardId = -1;
  var lastBeep = 0;
  function flash(k) {
    var box = els["ch-flash"];
    if (!box) return;
    box.className = "ch-flash";
    void box.offsetWidth;
    box.className = "ch-flash is-" + k;
  }
  function sounds() {
    var snd = window.GnSound;
    if (!S) return;
    var e = S.e || {};
    if (e.id && e.id !== heardId) {
      var first = heardId === -1;
      heardId = e.id;
      if (!first) {
        if (e.k === "got") { if (snd) snd.play("correct"); flash("got"); }
        else if (e.k === "skip") { if (snd) snd.play("miss"); flash("skip"); }
        else if (e.k === "time") { if (snd) snd.play("buzz"); flash("time"); }
        else if (e.k === "go" || e.k === "round") { if (snd) snd.play("ding", 2); }
        else if (e.k === "over") { if (snd) snd.play("fanfare"); }
      }
    }
    if (S.ph === "act" && S.dl) {
      var left = Math.ceil((S.dl - serverNow()) / 1000);
      if (left > 0 && left <= 5 && left !== lastBeep) { lastBeep = left; if (snd) snd.play("tick"); }
    }
  }

  /* ---------- render ---------- */

  var RING_R = 44;
  function ring(frac, low, num) {
    var C = 2 * Math.PI * RING_R;
    return '<div class="ch-ring' + (low ? " is-low" : "") + '"><svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<circle cx="50" cy="50" r="' + RING_R + '" class="ch-ring-bg"/>' +
      '<circle cx="50" cy="50" r="' + RING_R + '" class="ch-ring-fg" id="ch-ring-fg" stroke-dasharray="' + C.toFixed(2) +
      '" stroke-dashoffset="' + (C * (1 - frac)).toFixed(2) + '" transform="rotate(-90 50 50)"/></svg>' +
      '<b id="ch-ring-num">' + num + "</b></div>";
  }
  function renderRing() {
    if (!S || S.ph !== "act") return;
    var fg = $("ch-ring-fg"), num = $("ch-ring-num");
    var leftMs = Math.max(0, S.dl - serverNow());
    var C = 2 * Math.PI * RING_R;
    if (fg) fg.setAttribute("stroke-dashoffset", (C * (1 - leftMs / (S.secs * 1000))).toFixed(2));
    if (num) setText(num, String(Math.ceil(leftMs / 1000)));
    var box = fg && fg.parentNode && fg.parentNode.parentNode;
    if (box) box.className = "ch-ring" + (leftMs <= 5000 ? " is-low" : "");
  }

  function actorBlock(a, s, cls) {
    var tag = S.mode === "teams" ? '<span class="ch-tag" style="' + sideStyle(s) + '">' + esc(TEAM_NAMES[s]) + "</span>" : "";
    return '<div class="ch-who ' + (cls || "") + '"><span class="ch-av" style="background:' + avOf(a) + '">' +
      (window.GN_FACE ? window.GN_FACE(avIndex(a)) : "") + "</span>" +
      '<span class="ch-who-name">' + esc(nameOf(a)) + "</span>" + tag + "</div>";
  }

  function logList(log) {
    var html = '<ul class="ch-log">', i;
    for (i = 0; i < (log || []).length; i++) {
      html += '<li class="' + (log[i].ok ? "is-got" : "is-miss") + '"><span class="ch-mark"></span><span>' + esc(log[i].w) + "</span></li>";
    }
    return html + "</ul>";
  }

  function renderGame() {
    var html = "";
    var a = E.actor(S), s = E.side(S);
    var round = '<p class="ch-round">Round ' + Math.min(S.r, S.n) + " / " + S.n + "</p>";
    if (S.ph === "ready") {
      html = round + actorBlock(a, s, "is-ready") + '<p class="ch-you">You\'re up!</p><div class="ch-ready-ring">' + ring(1, false, S.secs) + "</div>";
    } else if (S.ph === "count") {
      var n = Math.max(1, Math.ceil(((S.nx || 0) - serverNow()) / 1000));
      html = round + actorBlock(a, s, "is-ready") + '<p class="ch-count-num" id="ch-count-num">' + n + "</p>";
    } else if (S.ph === "act") {
      var leftMs = Math.max(0, S.dl - serverNow());
      html = round + '<div class="ch-act-row">' + ring(leftMs / (S.secs * 1000), leftMs <= 5000, Math.ceil(leftMs / 1000)) +
        actorBlock(a, s, "is-acting") + "</div>";
    } else if (S.ph === "review") {
      var res = S.res || {};
      html = round + '<div class="ch-rev"><div class="ch-rev-head">' + actorBlock(res.a, res.s, "") +
        '<span class="ch-rev-pts">+' + (res.pts || 0) + "</span></div>" + logList(res.log) + "</div>";
    }
    setHtml(els["ch-main"], html);
    renderScores();
  }

  function renderScores() {
    var list = E.ranked(S);
    var acting = S.ph !== "review" ? E.side(S) : "";
    var html = "", i, x;
    if (S.mode === "teams") {
      for (i = 0; i < list.length; i++) {
        x = list[i];
        html += '<div class="ch-score ch-score-' + x.s + (x.s === acting ? " is-turn" : "") + '"><span class="ch-score-name"><i style="background:' + sideColor(x.s) + '"></i>' +
          esc(TEAM_NAMES[x.s]) + '</span><b>' + x.pts + "</b>" + teamMembers(x.s) + "</div>";
      }
    } else {
      html += '<ol class="ch-score-list">';
      for (i = 0; i < list.length; i++) {
        x = list[i];
        html += '<li class="' + (x.s === acting ? "is-turn" : "") + '"><span><i style="background:' + sideColor(x.s) + '"></i>' + esc(nameOf(x.s)) + "</span><b>" + x.pts + "</b></li>";
      }
      html += "</ol>";
    }
    setHtml(els["ch-scores"], html);
  }
  function teamMembers(team) {
    var html = "", i, pid, live = liveOrder();
    for (i = 0; i < S.o.length; i++) {
      pid = S.o[i];
      if (live.indexOf(pid) === -1) continue;
      if (S.tm && S.tm[pid] === team) html += '<span class="ch-mem"><i style="background:' + avOf(pid) + '"></i>' + esc(nameOf(pid)) + "</span>";
    }
    return '<span class="ch-mems">' + html + "</span>";
  }

  function renderLobby() {
    var list = players().filter(function (p) {
      var row = room && room.players && room.players[p.pid || p.id];
      return !window.GnPlayers || !row || window.GnPlayers.listed(row, typeof serverNow === "function" ? serverNow() : Date.now());
    });
    var c = cfg();
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" : "Waiting for players");
    var html = "", i, t;
    if (c.mode === "teams") {
      var tm = E.assignTeams(joinOrder(), teamsNow());
      var cols = { gold: "", blue: "" };
      for (i = 0; i < list.length; i++) {
        t = tm[list[i].pid];
        cols[t] += "<li>" + faceHtml(list[i].av, list[i].pid) + esc(list[i].name) + "</li>";
      }
      html = '<div class="ch-lteam ch-lteam-gold"><p>Gold</p><ul>' + cols.gold + '</ul></div><div class="ch-lteam ch-lteam-blue"><p>Blue</p><ul>' + cols.blue + "</ul></div>";
    } else {
      html = '<ul class="ch-lffa">';
      for (i = 0; i < list.length; i++) html += "<li>" + faceHtml(list[i].av, list[i].pid) + esc(list[i].name) + "</li>";
      html += "</ul>";
    }
    setHtml(els["ch-lobby-teams"], html);
    var cats = [], k;
    var cust = custom();
    for (k = 0; k < c.cats.length; k++) if (c.cats[k] !== "custom" || cust.length) cats.push(PK.NAMES[c.cats[k]]);
    setHtml(els["ch-cfg"], "<b>" + (c.mode === "teams" ? "Teams" : "Free-for-all") + "</b> \u00b7 " + c.secs + "s turns \u00b7 " + c.rounds + " rounds \u00b7 " + esc(cats.join(", ")));
    setText(els["ch-opt-mode"], c.mode === "teams" ? "Teams" : "Free-for-all");
    setText(els["ch-opt-secs"], c.secs + "s turns");
    setText(els["ch-opt-rounds"], c.rounds + " rounds");
    var ready = E.canStart(liveOrder(), c, teamsNow(), cust);
    var g = gNode();
    var pending = startAsked && g.start && g.start >= startAsked - 5000;
    els["tv-start"].disabled = !ready || !!pending || NOINPUT;
  }

  function renderOver() {
    var win = E.winners(S);
    var names = [], i;
    for (i = 0; i < win.length; i++) names.push(sideName(win[i]));
    setText(els["ch-winner"], names.length > 1 ? names.join(" & ") + " tie!" : (names[0] || "") + (S.mode === "teams" ? " team wins!" : " wins!"));
    var list = E.ranked(S), html = "";
    for (i = 0; i < list.length; i++) {
      html += "<li" + (win.indexOf(list[i].s) !== -1 ? ' class="is-win"' : "") + '><span><i style="background:' + sideColor(list[i].s) + '"></i>' + esc(sideName(list[i].s)) + "</span><em>" + list[i].pts + "</em></li>";
    }
    setHtml(els["ch-final"], html);
  }

  var paintKey = "";
  function render(force) {
    if (!room) return;
    parseState();
    if (force) tickGame();
    sounds();
    var stage = stageNow();
    var stamp = (gNode().a || 0) + "|" + stage + "|" + (S && S.ph) + "|" + (S && S.ti) + "|" + players().length + "|" + JSON.stringify(teamsNow()) + "|" + JSON.stringify(node().cfg || {}) + "|" + (node().custom || "");
    if (!force && stamp === paintKey && stage === "play") { renderRing(); return; }
    paintKey = stamp;
    setText(els["tv-room"], "Room " + code);
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    tellShell(false);
  }

  /* ---------- lobby actions ---------- */

  function askStart() {
    if (!roomRef || !room) return;
    startAsked = serverNow();
    roomRef.child("charades/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () { startAsked = 0; });
    render();
  }
  function setCfg(patch) {
    if (!roomRef) return;
    var c = cfg();
    var next = { mode: c.mode, secs: c.secs, rounds: c.rounds, cats: c.cats.join(",") || "none" };
    for (var k in patch) if (patch.hasOwnProperty(k)) next[k] = patch[k];
    roomRef.child("charades/cfg").set(next).catch(function () {});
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
        charades: { g: { stage: "lobby" }, cfg: { mode: "teams", secs: 60, rounds: 3, cats: "movies,actions,animals,people" } } };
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
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed) && !(data.charades && data.charades.g && data.charades.g.stage === "over")) watch(last);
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
    goHubMenu();
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next; room = null; S = null; sRaw = "";
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery()); } catch (e) {}
    message("Finding room " + code + "\u2026");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; deadRoom("No room with that code."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game === "lobby") { goHubMenu(); return; }
      if (data.game !== GAME) { deadRoom("Room " + code + " is a different game."); return; }
      clearTimeout(deadTimer);
      room = data;
      if (window.GnHouse) window.GnHouse.adopt(data.house);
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
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack";
    if (isBack && !event.defaultPrevented) {
      var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
      if (!lifeOpen) { event.preventDefault(); leave(); }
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
  els["tv-gear"].addEventListener("click", function () {
    var open = els["ch-gear"].hasAttribute("hidden");
    show(els["ch-gear"], open);
    els["tv-gear"].setAttribute("aria-expanded", open ? "true" : "false");
  });
  els["ch-opt-mode"].addEventListener("click", function () { setCfg({ mode: cfg().mode === "teams" ? "ffa" : "teams" }); });
  els["ch-opt-secs"].addEventListener("click", function () {
    var at = E.SECS.indexOf(cfg().secs);
    setCfg({ secs: E.SECS[(at + 1) % E.SECS.length] });
  });
  els["ch-opt-rounds"].addEventListener("click", function () {
    var at = E.ROUNDS.indexOf(cfg().rounds);
    setCfg({ rounds: E.ROUNDS[(at + 1) % E.ROUNDS.length] });
  });
  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      return;
    }
    try {
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) {}
  });

  setInterval(function () {
    if (!room) return;
    tickGame();
    sounds();
    renderRing();
    var num = $("ch-count-num");
    if (num && S && S.ph === "count") setText(num, String(Math.max(1, Math.ceil(((S.nx || 0) - serverNow()) / 1000))));
  }, 250);
  setInterval(function () { if (room) render(false); }, 2000);

  function boot() {
    if (!window.firebase || !E || !PK) { message("Couldn't load. Check the TV's internet, then reload."); return; }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) { var v = snap.val(); offset = typeof v === "number" ? v : 0; });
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
