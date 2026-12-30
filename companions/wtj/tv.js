/* Who's the Jew?: the TV view.
   ES5 on purpose (old TV Chromium 65, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV shows the timer, whose turn it is, the vote
   and the dramatic reveal. It also runs due game steps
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
  var GAME = "wtj";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, wheel: 1, lobby: 1, close: 1, charades: 1, doodle: 1, punchline: 1, dialin: 1 };
  var E = window.WtjEngine;
  var ART = window.WtjArt;
  var PROMPTS = window.WtjPrompts || [];

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-home", "tv-lobby", "tv-code-big", "tv-count",
    "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-gear", "wj-gear", "wj-opt-jews", "wj-opt-prompts", "wj-opt-turn",
    "wj-cfg", "tv-game", "wj-round", "wj-stage", "wj-timer", "wj-timer-bar", "wj-board", "tv-over",
    "wj-winner", "wj-final", "tv-again", "tv-again-note", "wj-confetti", "tv-next"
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
  var ROOM_KEY = "gn-wtj-tv-room";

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
  function message(text) { setText(els["tv-msg-text"], text); show(els["tv-home"], false); screen("tv-msg"); }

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

  function node() { return (room && room.wtj) || {}; }
  function gNode() { return node().g || {}; }
  function cfg() { return E.cleanCfg(node().cfg); }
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
  function joinOrder() {
    var now = serverNow(), l = players(), o = [], i, row;
    for (i = 0; i < l.length; i++) {
      row = room && room.players && room.players[l[i].pid];
      if (window.GnHost && window.GnHost.isGone(row, now)) continue;
      o.push(l[i].pid);
    }
    return o;
  }
  function nameOf(pid) { var row = room && room.players && room.players[pid]; return row && row.name ? cleanName(row.name) : ""; }
  function faceSvg(pid) {
    var id = String(pid || "p");
    var n = 0, i;
    for (i = 0; i < id.length; i++) n = (n * 33 + id.charCodeAt(i)) >>> 0;
    var ring = ["#f2c14e", "#8ea6ff", "#ff8a7a", "#7ddea0", "#e599f7", "#ffd166"][n % 6];
    var hairs = [
      '<path d="M16 30c0-14 32-16 32 2v6H16z" fill="#2a2118"/>',
      '<path d="M14 32c2-16 36-14 36 4-2 4-6 2-8 0-6 6-14 6-20 0-2 2-6 4-8-4z" fill="#1c140c"/>',
      '<path d="M18 30c2-12 26-14 28 2" fill="none" stroke="#2a2118" stroke-width="7" stroke-linecap="round"/>',
      '<path d="M14 28h36v8c-8 4-28 4-36 0z" fill="#3a2a18"/>'
    ];
    return '<svg class="gn-face" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="32" cy="36" r="24" fill="#fff6e8"/><circle cx="32" cy="36" r="24" fill="none" stroke="' + ring + '" stroke-width="5"/>' +
      hairs[n % 4] +
      '<circle cx="24" cy="36" r="3" fill="#1a1408"/><circle cx="40" cy="36" r="3" fill="#1a1408"/>' +
      '<path d="M25 46c4 4 10 4 14 0" fill="none" stroke="#1a1408" stroke-width="2.4" stroke-linecap="round"/></svg>';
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
  function parseState() {
    var raw = gNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }

  /* ---------- secrets (TV reads them; it shows roles only at the reveal) ---------- */

  var allRoles = null;
  var allVotes = null;
  var secretFor = "";
  function watchSecrets() {
    if (!code || secretFor === code) return;
    secretFor = code;
    allRoles = null;
    allVotes = null;
    db.ref("secret/" + code + "/wtj/r").on("value", function (snap) { allRoles = snap.val(); pump(); render(false); }, function () {});
    db.ref("secret/" + code + "/wtj/v").on("value", function (snap) { allVotes = snap.val(); pump(); render(false); }, function () {});
  }
  function knownSecrets() {
    var out = { roles: null, votes: {}, voted: {} };
    if (!S) return out;
    var roles = {}, haveAll = true, i, pid, r, v;
    var src = allRoles || {};
    for (i = 0; i < S.o.length; i++) {
      pid = S.o[i];
      r = src[pid];
      if (r && r.g === S.gid) roles[pid] = r.j === true; else haveAll = false;
    }
    if (haveAll && S.o.length) out.roles = roles;
    var vs = allVotes || {};
    for (i = 0; i < S.o.length; i++) {
      pid = S.o[i];
      v = vs[pid];
      if (v && v.g === S.gid) { out.votes[pid] = E.picksOf(v); out.voted[pid] = { g: S.gid }; }
    }
    return out;
  }
  function gid8() {
    var abc = "abcdefghijkmnpqrstuvwxyz23456789", s = "", i;
    for (i = 0; i < 8; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
    return s;
  }
  /* No phone host (TV-only room): the TV deals. */
  var dealtFor = 0;
  function maybeDeal() {
    if (!room || room.hostId) return;
    var g = gNode();
    var st = g.stage || "lobby";
    if (!((st === "lobby" || st === "over") && typeof g.start === "number" && g.start > serverNow() - 60000)) return;
    if (dealtFor === g.start) return;
    var order = joinOrder();
    if (order.length < E.MIN_PLAYERS) return;
    dealtFor = g.start;
    var gid = gid8();
    var roles = E.deal(order, cfg().jews, Math.random);
    db.ref("secret/" + code + "/wtj").remove().then(function () {
      var patch = {}, i;
      for (i = 0; i < order.length; i++) patch["secret/" + code + "/wtj/r/" + order[i]] = { j: !!roles[order[i]], g: gid };
      patch["rooms/" + code + "/wtj/in"] = null;
      patch["rooms/" + code + "/wtj/adv"] = null;
      patch["rooms/" + code + "/wtj/g/deal"] = gid;
      return db.ref().update(patch);
    }).then(function () { tickWtj(); }, function () { dealtFor = 0; });
  }

  /* ---------- steps ---------- */

  var tickBusy = false;
  function tickWtj() {
    if (!roomRef || tickBusy || !room) return;
    if (window.GnLife && window.GnLife.paused()) return;
    if (room.life && room.life.closed) return;
    var g = gNode();
    var st = g.stage || "lobby";
    var dealer = !room.hostId && typeof g.deal === "string" && g.deal.length > 0;
    if (st !== "play" && !(typeof g.start === "number" && dealer)) return;
    var k = knownSecrets();
    var n = node();
    var opts = { order: joinOrder(), ins: n["in"] || {}, adv: n.adv, cfg: n.cfg, life: room.life || {}, roles: k.roles, votes: k.votes, voted: k.voted, dealer: dealer, rng: Math.random };
    tickBusy = true;
    roomRef.child("wtj/g").transaction(function (cur) {
      if (!cur) return cur;
      var res = E.tick(cur, serverNow(), opts);
      return res.changed ? res.g : undefined;
    }, function () { tickBusy = false; }, false);
  }
  function pump() {
    if (!room) return;
    maybeDeal();
    tickWtj();
  }
  function askAdvance() {
    if (!roomRef || !S) return;
    roomRef.child("wtj/adv").set(S.id).catch(function () {});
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
        if (e.k === "deal") snd.play("ding", 2);
        else if (e.k === "prompt") snd.play("ding");
        else if (e.k === "vote") snd.play("timer");
        else if (e.k === "reveal") snd.play("ding", 3);
        else if (e.k === "over") snd.play("fanfare");
      }
    }
    if ((S.ph === "talk" || S.ph === "vote" || S.ph === "deal") && S.dl) {
      var left = Math.ceil((S.dl - serverNow()) / 1000);
      if (left > 0 && left <= 5 && left !== lastBeep) { lastBeep = left; snd.play("tick"); }
    }
  }

  /* ---------- render ---------- */

  var paintKey = "";
  function render(force) {
    if (!room) return;
    parseState();
    watchSecrets();
    if (force) pump();
    sounds();
    var stage = gNode().stage || "lobby";
    if ((stage === "play" || stage === "over") && !S) stage = "lobby";
    var list = players();
    var k = knownSecrets();
    var votedN = 0, kk;
    for (kk in k.voted) if (k.voted.hasOwnProperty(kk)) votedN++;
    var stamp = (gNode().a || 0) + "|" + stage + "|" + (S && S.ph) + "|" + (S && S.id) + "|" + (S && S.res ? 1 : 0) + "|" + list.length + "|" + (room.hostId || "") + "|" + votedN + "|" + JSON.stringify(cfg()) + "|" + JSON.stringify(node()["in"] || {});
    if (!force && stamp === paintKey) { renderTimer(); return; }
    paintKey = stamp;
    setText(els["tv-room"], "Room " + code);
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    confetti(stage === "over" && !!S);
    paintNext(stage);
    tellShell(false);
  }

  function miniCard(face) { return '<span class="wj-card-s">' + ART.card(face) + "</span>"; }
  function dot(pid) { return '<i style="background:' + avOf(pid) + '"></i>'; }

  function renderLobby() {
    var list = players().filter(function (p) {
      var row = room && room.players && room.players[p.pid || p.id];
      return !window.GnPlayers || !row || window.GnPlayers.listed(row, typeof serverNow === "function" ? serverNow() : Date.now());
    });
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") : "");
    var chips = "";
    for (var i = 0; i < list.length; i++) {
      chips += '<li class="tv-chip">' + dot(list[i].pid) + esc(list[i].name) + "</li>";
    }
    setHtml(els["tv-chips"], chips);
    var c = cfg();
    var cards = "";
    for (i = 0; i < c.jews; i++) cards += miniCard("jew");
    setHtml(els["wj-cfg"], '<span class="wj-cfg-cards">' + cards + "</span>");
    setHtml(els["wj-opt-jews"], '<span class="wj-opt-cards">' + cards + "</span>" + c.jews);
    setText(els["wj-opt-prompts"], c.prompts + " rounds");
    setText(els["wj-opt-turn"], c.turn + "s");
    paintStart(list, els["tv-start"], els["tv-start-note"]);
  }
  function paintStart(list, btn, note) {
    var g = gNode();
    var pending = startAsked && g.start && g.start >= startAsked - 5000;
    var text = "";
    var n = list.length;
    if (!n) text = "Scan the code to join";
    else if (g.short && n < E.MIN_PLAYERS) text = "A player left. Need 4 to play.";
    else if (n < E.MIN_PLAYERS) text = n + " / " + E.MIN_PLAYERS;
    else if (pending) text = "";
    btn.disabled = n < E.MIN_PLAYERS || n > E.MAX_PLAYERS || !!pending;
    setText(note, text);
    if (btn.disabled && document.activeElement === btn) { try { btn.blur(); } catch (e) {} }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body) && !NOINPUT) { try { btn.focus(); } catch (e2) {} }
  }
  function paintNext(stage) {
    var btn = els["tv-next"];
    if (!btn) return;
    var on = !NOINPUT && S && stage === "play";
    show(btn, on);
  }

  function promptText() { return S && S.pr ? (PROMPTS[S.pr[S.pi]] || "") : ""; }

  function renderGame() {
    var round = S.ph === "talk" ? (S.pi + 1) + " / " + S.pr.length : S.ph === "vote" ? "Vote" : S.ph === "reveal" ? "Reveal" : "";
    setText(els["wj-round"], round);
    var key = S.ph + "|" + S.id + "|" + (S.res ? 1 : 0) + "|" + S.gid + "|" + E.seated(S, joinOrder()).join(",");
    if (els["wj-stage"].__k !== key) {
      els["wj-stage"].__k = key;
      var html = "";
      if (S.ph === "deal") html = dealHtml();
      else if (S.ph === "talk") html = talkHtml();
      else if (S.ph === "vote") html = voteHtml();
      else html = revealHtml();
      els["wj-stage"].innerHTML = html;
      if (S.ph === "reveal") runReveal();
    } else if (S.ph === "deal" || S.ph === "vote") {
      updateMarks();
    }
    if (S.ph === "talk") updateTurns();
    renderBoard();
    renderTimer();
  }

  function dealHtml() {
    var list = E.seated(S, joinOrder()), html = "", i;
    for (i = 0; i < list.length; i++) {
      html += '<li class="wj-pcard" data-p="' + esc(list[i]) + '"><span class="wj-card-m">' + ART.card("back") + '</span><span class="wj-pname">' + dot(list[i]) + esc(nameOf(list[i])) + '</span><span class="wj-seen"></span></li>';
    }
    var jc = "";
    for (i = 0; i < S.jc; i++) jc += miniCard("jew");
    return '<div class="wj-deal"><div class="wj-deal-count">' + jc + '</div><ul class="wj-cards">' + html + "</ul></div>";
  }
  function updateMarks() {
    var ins = node()["in"] || {}, k = knownSecrets(), i, li, pid, on;
    var cards = els["wj-stage"].querySelectorAll(".wj-pcard");
    for (i = 0; i < cards.length; i++) {
      li = cards[i];
      pid = li.getAttribute("data-p");
      if (S.ph === "deal") on = !!((S.seen && S.seen[pid]) || (ins[pid] && ins[pid].q === S.id && ins[pid].k === "seen"));
      else on = !!k.voted[pid];
      var cls = li.className.replace(/\s*is-on/g, "");
      li.className = cls + (on ? " is-on" : "");
    }
    var title = $("wj-vote-n");
    if (title && S && S.ph === "vote") setText(title, voteCountText());
  }

  function talkHtml() {
    return '<div class="wj-talk"><div class="wj-prompt">' + esc(promptText()) + '</div>' +
      '<div class="wj-speaker" id="wj-speaker"></div></div>';
  }
  function updateTurns() {
    var box = $("wj-speaker");
    if (!box) return;
    var who = E.speaker(S, joinOrder());
    var t = E.turnOrder(S, joinOrder()), strip = "", i;
    for (i = 0; i < t.length; i++) {
      var nm = nameOf(t[i]);
      if (!nm) continue;
      strip += '<li class="' + (i === S.ti ? "is-now" : i < S.ti ? "is-done" : "") + '">' + faceSvg(t[i]) + "<b>" + esc(nm) + "</b></li>";
    }
    setHtml(box, '<div class="wj-who"><i style="background:' + avOf(who) + '"></i><b>' + esc(nameOf(who)) + '</b></div><ol class="wj-turns">' + strip + "</ol>");
  }

  function voteCountText() {
    var list = E.seated(S, joinOrder()), k = knownSecrets(), n = 0, i;
    for (i = 0; i < list.length; i++) if (k.voted[list[i]]) n++;
    return n + " of " + list.length + " voted";
  }
  function voteHtml() {
    var list = E.seated(S, joinOrder()), html = "", i;
    for (i = 0; i < list.length; i++) {
      var voter = nameOf(list[i]);
      if (!voter) continue;
      html += '<li class="wj-pcard is-voter" data-p="' + esc(list[i]) + '"><span class="wj-av-lg">' + faceSvg(list[i]) + '</span><span class="wj-pname">' + esc(voter) + '</span><span class="wj-seen"></span></li>';
    }
    return '<div class="wj-vote"><div class="wj-vote-title" id="wj-vote-n">' + voteCountText() + '</div><ul class="wj-cards">' + html + "</ul></div>";
  }

  function renderBoard() {
    var box = els["wj-board"];
    if (!box) return;
    if (S.ph === "reveal" || stageNow() === "over") { setHtml(box, ""); return; }
    var list = E.seated(S, joinOrder()), html = "", i, nm;
    for (i = 0; i < list.length; i++) {
      nm = nameOf(list[i]);
      if (!nm) continue;
      html += '<li>' + faceSvg(list[i]) + esc(nm) + "<b>" + ((S.sc || {})[list[i]] || 0) + "</b></li>";
    }
    setHtml(box, html);
  }

  function renderTimer() {
    var bar = els["wj-timer-bar"], box = els["wj-timer"];
    if (!bar || !box || !S) return;
    var on = stageNow() === "play" && (S.ph === "deal" || S.ph === "talk" || S.ph === "vote") && S.dl;
    if (on) addClass(box, "is-on"); else delClass(box, "is-on");
    if (!on) return;
    var total = S.ph === "deal" ? E.ms(S, E.T.deal) : S.ph === "vote" ? E.ms(S, E.T.vote) : E.ms(S, S.ts * 1000);
    var left = Math.max(0, S.dl - serverNow());
    var f = Math.max(0, Math.min(1, left / Math.max(1, total)));
    bar.style.width = (f * 100).toFixed(1) + "%";
    if (left <= 5000) addClass(box, "is-low"); else delClass(box, "is-low");
  }

  /* ---------- dramatic reveal ---------- */

  var revTimers = [];
  function later(fn, t) { revTimers.push(setTimeout(fn, Math.max(0, t))); }
  function clearReveal() { for (var i = 0; i < revTimers.length; i++) clearTimeout(revTimers[i]); revTimers = []; }
  function revealHtml() {
    var list = S.o, html = "", i;
    for (i = 0; i < list.length; i++) {
      html += '<li class="wj-rcard" data-p="' + esc(list[i]) + '"><div class="wj-flip"><div class="wj-f wj-f-back">' + ART.card("back") + '</div><div class="wj-f wj-f-front"></div></div>' +
        '<p class="wj-pname">' + dot(list[i]) + esc(nameOf(list[i])) + '</p><div class="wj-vdots"></div><div class="wj-rpts"></div></li>';
    }
    return '<div class="wj-reveal"><ul class="wj-rcards">' + html + '</ul><div class="wj-banner" id="wj-banner"></div></div>';
  }
  function runReveal() {
    clearReveal();
    if (!S || !S.res) return;
    var res = S.res;
    var each = E.ms(S, E.T.revealEach);
    var since = serverNow() - (S.at || serverNow());
    var cards = els["wj-stage"].querySelectorAll(".wj-rcard");
    var order = S.o, i;
    for (i = 0; i < cards.length; i++) {
      (function (card, pid, idx) {
        var jew = (res.jews || []).indexOf(pid) !== -1;
        var caught = (res.caught || []).indexOf(pid) !== -1;
        var front = card.querySelector(".wj-f-front");
        front.innerHTML = ART.card(jew ? "jew" : "not");
        var flip = function () {
          card.className += " is-flipped" + (jew ? " is-jew" : "");
          var snd = window.GnSound;
          if (snd) snd.play(jew ? "ding" : "tick", jew ? 2 : 1);
          var vd = card.querySelector(".wj-vdots"), votes = res.votes || {}, s = "", voter;
          for (voter in votes) if (votes.hasOwnProperty(voter) && votes[voter].indexOf(pid) !== -1) s += dot(voter);
          vd.innerHTML = s;
          if (jew) card.className += caught ? " is-caught" : " is-safe";
        };
        var at = each * (idx + 1);
        if (since >= at + 200) flip(); else later(flip, at - since);
      })(cards[i], order[i], i);
    }
    var bannerAt = each * (order.length + 1);
    var banner = function () {
      var b = $("wj-banner"), jews = res.jews || [], names = [], j;
      for (j = 0; j < jews.length; j++) names.push(esc(nameOf(jews[j])));
      var caughtAll = jews.length > 0;
      for (j = 0; j < jews.length; j++) if ((res.caught || []).indexOf(jews[j]) === -1) caughtAll = false;
      if (b) {
        b.innerHTML = '<span class="wj-b-names">' + names.join(" &amp; ") + '</span><span class="wj-b-tag ' + (caughtAll ? "is-caught" : "is-safe") + '">' + (caughtAll ? "Caught" : "Got away with it") + "</span>";
        b.className = "wj-banner is-in";
      }
      var pts = res.pts || {}, lis = els["wj-stage"].querySelectorAll(".wj-rcard"), k, p;
      for (k = 0; k < lis.length; k++) {
        p = (pts[lis[k].getAttribute("data-p")] || 0);
        lis[k].querySelector(".wj-rpts").textContent = p ? "+" + p : "0";
        lis[k].className += p ? " has-pts" : "";
      }
    };
    if (since >= bannerAt + 200) banner(); else later(banner, bannerAt - since);
  }

  function renderOver() {
    if (!S) return;
    var n = joinOrder().length;
    if (n < E.MIN_PLAYERS) {
      els["tv-again"].disabled = true;
      setText(els["tv-again-note"], "Need 4 players. Wait for another, or end the game.");
    } else {
      els["tv-again"].disabled = !!NOINPUT;
      setText(els["tv-again-note"], "");
    }
    var win = E.winners(S), names = [], i;
    for (i = 0; i < win.length; i++) names.push(esc(nameOf(win[i])));
    setHtml(els["wj-winner"], names.join(" &amp; ") + (win.length > 1 ? " TIE!" : " WINS!"));
    var r = E.ranked(S), html = "";
    for (i = 0; i < r.length; i++) {
      html += '<li class="' + (win.indexOf(r[i]) !== -1 ? "is-win" : "") + '"><span>' + (i + 1) + ". " + dot(r[i]) + esc(nameOf(r[i])) + "</span><b>" + ((S.sc || {})[r[i]] || 0) + "</b></li>";
    }
    setHtml(els["wj-final"], html);
  }

  var confettiOn = false;
  function confetti(on) {
    if (on === confettiOn) return;
    confettiOn = on;
    var box = els["wj-confetti"];
    if (!on) { box.innerHTML = ""; return; }
    var colors = ["#f2c14e", "#8ea6ff", "#fff1a8", "#ff6b6b", "#ffffff"];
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
    if (joinOrder().length < E.MIN_PLAYERS) { render(); return; }
    startAsked = serverNow();
    roomRef.child("wtj/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () { startAsked = 0; });
    render();
  }
  function setCfg(patch) {
    if (!roomRef) return;
    var c = cfg();
    var next = { jews: c.jews, prompts: c.prompts, turn: c.turn };
    for (var k in patch) if (patch.hasOwnProperty(k)) next[k] = patch[k];
    roomRef.child("wtj/cfg").set(next).catch(function () {});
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
        wtj: { g: { stage: "lobby" }, cfg: { jews: 1, prompts: 2, turn: 45 } } };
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
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed) && !(data.wtj && data.wtj.g && data.wtj.g.stage === "over")) watch(last);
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
    if (!VIA) { message(text); show(els["tv-home"], true); return; }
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
  if (els["tv-home"]) els["tv-home"].addEventListener("click", goHubMenu);
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
  els["tv-gear"].addEventListener("click", function () {
    var open = els["wj-gear"].hasAttribute("hidden");
    show(els["wj-gear"], open);
    els["tv-gear"].setAttribute("aria-expanded", open ? "true" : "false");
    if (open) { try { els["wj-opt-jews"].focus(); } catch (e) {} }
  });
  function cycle(list, v) { var at = list.indexOf(v); return list[(at + 1) % list.length]; }
  els["wj-opt-jews"].addEventListener("click", function () { setCfg({ jews: cycle(E.JEW_OPTS, cfg().jews) }); });
  els["wj-opt-prompts"].addEventListener("click", function () { setCfg({ prompts: cycle(E.PROMPT_OPTS, cfg().prompts) }); });
  els["wj-opt-turn"].addEventListener("click", function () { setCfg({ turn: cycle(E.TURN_OPTS, cfg().turn) }); });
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
  setInterval(function () { if (room) { pump(); sounds(); if (S && stageNow() === "play") renderTimer(); } }, 500);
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
    if (!window.firebase || !E || !ART) { message("Couldn't load. Check the TV's internet, then reload."); return; }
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
