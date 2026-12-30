/* Priorities: the TV view.
   ES5 on purpose (old TV Chromium 65, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV runs due game steps so a
   backgrounded host never stalls play. Opening this page with no room
   makes one (rooms/{code}/tvId). VIP order stays off this screen until
   the staged reveal. */
(function () {
  "use strict";

  var CONFIG = {
    apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
    authDomain: "game-night-hub-sr.firebaseapp.com",
    databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
    projectId: "game-night-hub-sr",
    appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
    messagingSenderId: "364430667607"
  };
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var GAME = "priorities";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, wheel: 1, close: 1, lobby: 1, doodle: 1, wtj: 1, charades: 1, punchline: 1, dialin: 1 };
  var E = window.PrioritiesEngine;
  var PK = window.PrioritiesPacks;
  var PACKS = ["mix", "everyday", "food", "chaos", "family"];

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-lobby", "tv-code-big", "tv-count",
    "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-game", "pr-round", "pr-kind", "pr-stage", "pr-timer", "pr-timer-bar", "pr-board", "tv-over",
    "pr-over-stage", "tv-again", "tv-again-note", "pr-confetti", "tv-next", "tv-reveal", "tv-gear", "pr-gear", "pr-cfg",
    "pr-opt-pack", "pr-opt-laps", "tv-hub", "tv-quit"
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
  var gearOpen = false;
  var ROOM_KEY = "gn-priorities-tv-room";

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
  function packName(id) { return (PK && PK.NAMES && PK.NAMES[id]) || "All Mixed"; }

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

  function node() { return (room && room.priorities) || {}; }
  function gNode() { return node().g || {}; }
  function book() { return node().r || {}; }
  function cfg() {
    var c = node().cfg || {};
    return { pack: PACKS.indexOf(c.pack) !== -1 ? c.pack : "mix", laps: c.laps === 2 ? 2 : 1 };
  }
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
  function nameMap() {
    var out = {}, list = (room && room.players) || {}, pid;
    for (pid in list) if (list.hasOwnProperty(pid) && list[pid] && list[pid].name) out[pid] = cleanName(list[pid].name);
    return out;
  }
  function stillHere(row, now) {
    if (!row || row.on !== false) return true;
    if (typeof row.offAt !== "number") return true;
    return !(window.GnHost && window.GnHost.isGone(row, now));
  }
  function liveOrder() {
    var now = serverNow(), out = [], i, pid, row;
    var list = joinOrder();
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      row = room && room.players && room.players[pid];
      if (!stillHere(row, now)) continue;
      out.push(pid);
    }
    return out;
  }
  function seatedOrder() { return S ? E.present(S, liveOrder()) : liveOrder(); }
  function nameOf(pid) {
    var row = room && room.players && room.players[pid];
    if (row && row.name) return cleanName(row.name);
    if (S && S.nm && S.nm[pid]) return S.nm[pid];
    return "Someone";
  }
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
  function sfx() { return window.PrioritiesSound || null; }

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
    var opts = {
      order: seatedOrder(), roomOrder: liveOrder(), book: book(), cfg: cfg(),
      life: room.life || {}, adv: !!adv, fast: fastMode(), names: nameMap()
    };
    roomRef.child("priorities/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, now, opts);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }

  var heardId = -1;
  function sounds() {
    var snd = sfx();
    var house = window.GnSound;
    if (house && house.muted && house.muted()) { if (snd) snd.mute(true); }
    else if (snd) snd.mute(false);
    if (!S) return;
    var e = S.e || {};
    if (e.id && e.id !== heardId) {
      var first = heardId === -1;
      heardId = e.id;
      if (!first && snd) {
        if (e.k === "reveal" || e.k === "slot" || e.k === "score") snd.reveal();
        else if (e.k === "perfect") snd.perfect();
        else if (e.k === "over") snd.win();
      }
    }
  }

  function boardHtml() {
    var order = S ? E.ranked(S) : liveOrder();
    var html = "", i, pid;
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      html += '<li><i class="pr-dot" style="background:' + avOf(pid) + '"></i>' + esc(nameOf(pid)) +
        (S && S.sc ? " " + ((S.sc[pid] || 0)) : "") + "</li>";
    }
    return html;
  }
  function itemCards(showNums) {
    var html = '<div class="pr-cards">', i;
    if (!S || !S.items) return "";
    for (i = 0; i < 5; i++) {
      html += '<div class="pr-card"><b>' + (showNums ? (i + 1) : "") + "</b><span>" + esc(E.itemText(S, i)) + "</span></div>";
    }
    return html + "</div>";
  }
  function statusChips() {
    var list = seatedOrder(), html = '<ul class="pr-status">', i, pid, done;
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      done = E.locked(book(), S, pid);
      html += '<li class="' + (done ? "is-in" : "is-wait") + '">' + esc(nameOf(pid)) + (done ? " locked in" : " ranking...") + "</li>";
    }
    return html + "</ul>";
  }
  function revealHtml() {
    var slot = S.slot;
    var truth = S.res ? E.parseOrder(S.res.order) : null;
    var item = truth ? truth[slot] : 0;
    var html = '<div class="pr-center"><p class="pr-kicker-tv">#' + (slot + 1) + " · " + esc(E.SLOT_LABEL[slot]) + "</p>";
    html += '<p class="pr-prompt-tv">' + esc(E.itemText(S, item)) + "</p>";
    html += '<p class="pr-waitline">' + esc(nameOf(S.res && S.res.vip)) + " put this at #" + (slot + 1) + "</p>";
    html += '<div class="pr-hits">';
    var list = E.guessersOf(S, liveOrder()), i, uid, guess;
    for (i = 0; i < list.length; i++) {
      uid = list[i];
      guess = S.res && S.res.guesses ? E.parseOrder(S.res.guesses[uid]) : null;
      if (guess && truth && guess[slot] === truth[slot]) html += "<i>" + esc(nameOf(uid)) + "</i>";
    }
    html += "</div></div>";
    return html;
  }
  function scoreHtml() {
    var html = '<div class="pr-center">';
    if (S.res && S.res.perfect && S.res.perfect.length) html += '<p class="pr-perfect">PERFECT 5/5</p>';
    html += '<p class="pr-kicker-tv">Round scores</p>';
    var list = E.guessersOf(S, liveOrder()), i, uid, pts;
    for (i = 0; i < list.length; i++) {
      uid = list[i];
      pts = (S.res && S.res.pts && S.res.pts[uid]) || 0;
      html += '<p class="pr-scoreline">' + esc(nameOf(uid)) + " · +" + pts + "</p>";
    }
    html += "</div>";
    return html;
  }
  function podiumHtml() {
    var rows = S ? E.places(S) : [];
    var a = rows[1], b = rows[0], c = rows[2];
    function step(row, slot) {
      if (!row) return '<div class="pr-step"></div>';
      return '<div class="pr-step"><i style="background:' + avOf(row.pid) + '"></i><b>' + esc(nameOf(row.pid)) +
        "</b><em>" + row.score + '</em><div class="pr-block pr-block-' + slot + '">' + E.placeLabel(row.place, row.tied) + "</div></div>";
    }
    var rest = "", i, row, awards, bits, j;
    for (i = 3; i < rows.length; i++) {
      row = rows[i];
      rest += "<li><b>" + E.placeLabel(row.place, row.tied) + "</b> · " + esc(nameOf(row.pid)) + " · " + row.score + "</li>";
    }
    awards = S ? E.awards(S) : [];
    bits = "";
    for (i = 0; i < awards.length; i++) {
      bits += '<p class="pr-awards">' + esc(awards[i].title) + ": ";
      for (j = 0; j < awards[i].pids.length; j++) bits += (j ? ", " : "") + esc(nameOf(awards[i].pids[j]));
      bits += "</p>";
    }
    return '<div class="pr-podium"><h2>' + esc(E.winnerHeadline(S, nameOf)) + '</h2><div class="pr-steps">' +
      step(a, 2) + step(b, 1) + step(c, 3) + "</div>" +
      (rest ? '<ol class="pr-rest">' + rest + "</ol>" : "") + bits + "</div>";
  }

  function renderGame() {
    var html = "";
    var kind = "";
    var vip = S ? E.vipOf(S) : "";
    if (S.ph === "intro") {
      setText(els["pr-round"], "Round " + S.r + " / " + S.n);
      kind = "VIP";
      html = '<div class="pr-center"><p class="pr-kicker-tv">This round</p><p class="pr-prompt-tv">' + esc(nameOf(vip)) + " is the VIP</p></div>";
    } else if (S.ph === "rank") {
      setText(els["pr-round"], "Round " + S.r + " / " + S.n);
      kind = "Rank";
      html = '<div class="pr-center"><p class="pr-kicker-tv">' + esc(nameOf(vip)) + " is ranking</p>" +
        itemCards(false) + '<p class="pr-waitline">' + E.lockedCount(S, book(), seatedOrder()) + " locked in</p>" + statusChips() + "</div>";
    } else if (S.ph === "reveal") {
      setText(els["pr-round"], "Round " + S.r + " / " + S.n);
      kind = "Reveal";
      html = revealHtml();
    } else if (S.ph === "score") {
      setText(els["pr-round"], "Round " + S.r + " / " + S.n);
      kind = "Scores";
      html = scoreHtml();
    } else if (S.ph === "board") {
      setText(els["pr-round"], "Round " + S.r + " / " + S.n);
      kind = "Board";
      html = '<div class="pr-center"><p class="pr-kicker-tv">Scoreboard</p><p class="pr-prompt-tv">Round ' + S.r + " is in.</p></div>";
    } else {
      html = '<div class="pr-center"><p class="pr-prompt-tv">Priorities</p></div>';
    }
    setText(els["pr-kind"], kind);
    setHtml(els["pr-stage"], html);
    setHtml(els["pr-board"], boardHtml());
    renderTimer();
    paintHost();
  }
  function renderTimer() {
    var on = S && S.ph === "rank" && S.dl;
    var auto = S && (S.ph === "intro" || S.ph === "reveal" || S.ph === "score" || S.ph === "board") && S.nx && S.at;
    if (on || auto) addClass(els["pr-timer"], "is-on"); else delClass(els["pr-timer"], "is-on");
    if (!on && !auto) return;
    var pct;
    if (on) {
      var len = E.ms(S, "rank") || 1;
      pct = Math.max(0, Math.min(100, (S.dl - serverNow()) / len * 100));
    } else {
      var span = Math.max(1, S.nx - S.at);
      pct = Math.max(0, Math.min(100, (S.nx - serverNow()) / span * 100));
    }
    els["pr-timer-bar"].style.width = pct.toFixed(1) + "%";
  }
  function paintHost() {
    show(els["tv-reveal"], !!(S && S.ph === "rank" && !NOINPUT));
    show(els["tv-next"], !!(S && (S.ph === "intro" || S.ph === "reveal" || S.ph === "score" || S.ph === "board") && !NOINPUT));
  }

  function renderLobby() {
    var ids = liveOrder();
    var list = players().filter(function (p) {
      var row = room && room.players && room.players[p.pid];
      return ids.indexOf(p.pid) !== -1 && (!window.GnPlayers || !row || window.GnPlayers.listed(row, typeof serverNow === "function" ? serverNow() : Date.now()));
    });
    var c = cfg();
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" : "Waiting for players");
    var chips = "";
    for (var i = 0; i < list.length; i++) {
      chips += '<li class="tv-chip"><i style="background:' + E.AVATARS[list[i].av] + '"></i>' + esc(list[i].name) +
        (room.hostId === list[i].pid ? " \u00b7 host" : "") + "</li>";
    }
    setHtml(els["tv-chips"], chips);
    setText(els["pr-cfg"], packName(c.pack) + " · " + (c.laps === 2 ? "Twice" : "Once") + " per player");
    setText(els["pr-opt-pack"], packName(c.pack));
    setText(els["pr-opt-laps"], c.laps === 2 ? "Twice each" : "Once each");
    show(els["pr-gear"], gearOpen && !NOINPUT);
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
  function renderOver() {
    setHtml(els["pr-over-stage"], podiumHtml());
    var ids = liveOrder();
    paintStart(players().filter(function (p) { return ids.indexOf(p.pid) !== -1; }), els["tv-again"], els["tv-again-note"]);
  }

  var confettiOn = false;
  function confetti(on) {
    if (on === confettiOn) return;
    confettiOn = on;
    var box = els["pr-confetti"];
    if (!on) { box.innerHTML = ""; return; }
    var colors = ["#e8b84a", "#7ad0c8", "#e07a6a", "#ffe7a8", "#ffffff"];
    var html = "";
    for (var i = 0; i < 40; i++) {
      var d = ((i * 0.23) % 3.6).toFixed(2);
      html += '<i style="left:' + ((i * 37) % 100) + "%;background:" + colors[i % colors.length] + ";-webkit-animation-delay:" + d + "s;animation-delay:" + d + 's"></i>';
    }
    box.innerHTML = html;
  }

  function noteNight(stage) {
    var places, order, i, pid, key;
    if (!window.GNNight || !S || stage !== "over") return;
    order = E.ranked(S);
    places = [];
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      places.push({ name: nameOf(pid), score: (S.sc && S.sc[pid]) || 0 });
    }
    key = "priorities:" + code + ":" + (S.gid || 0);
    if (window.GNNight.finish({ game: "priorities", title: "Priorities", key: key, places: places }) && db) window.GNNight.publish(db, code);
  }

  var paintKey = "";
  function render(force) {
    if (!room) return;
    parseState();
    if (force) tickGame();
    sounds();
    var stage = gNode().stage || "lobby";
    var stamp = stage + "|" + (S ? S.id + ":" + S.ph + ":" + S.slot + ":" + JSON.stringify(S.sc || {}) : "") + "|" +
      JSON.stringify(book()[S && S.gid] || {}) + "|" + liveOrder().join(",") + "|" + JSON.stringify(cfg());
    if (!force && stamp === paintKey && stage === "play") { renderTimer(); paintHost(); return; }
    paintKey = stamp;
    setText(els["tv-room"], "Room " + code);
    if ((stage === "play" || stage === "over") && !S) stage = "lobby";
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    confetti((stage === "over" && !!S) || (S && S.ph === "score" && S.res && S.res.perfect && S.res.perfect.length));
    tellShell(false);
    noteNight(stage);
  }

  function askStart() {
    if (!roomRef || !room) return;
    var list = players();
    if (list.length < E.MIN || list.length > E.MAX) return;
    startAsked = serverNow();
    roomRef.child("priorities/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }
  function cycleCfg(kind) {
    if (!roomRef) return;
    var c = cfg();
    if (kind === "pack") {
      var at = PACKS.indexOf(c.pack);
      c.pack = PACKS[(at + 1) % PACKS.length];
    } else c.laps = c.laps === 2 ? 1 : 2;
    roomRef.child("priorities/cfg").set(c).catch(function () {});
  }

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
        priorities: { g: { stage: "lobby" }, cfg: { pack: "mix", laps: 1 } } };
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
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed) && !(data.priorities && data.priorities.g && data.priorities.g.stage === "over")) watch(last);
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
  if (els["tv-next"]) els["tv-next"].addEventListener("click", function () { tickGame(true); });
  if (els["tv-reveal"]) els["tv-reveal"].addEventListener("click", function () { tickGame(true); });
  if (els["tv-gear"]) els["tv-gear"].addEventListener("click", function () { gearOpen = !gearOpen; render(true); });
  if (els["pr-opt-pack"]) els["pr-opt-pack"].addEventListener("click", function () { cycleCfg("pack"); });
  if (els["pr-opt-laps"]) els["pr-opt-laps"].addEventListener("click", function () { cycleCfg("laps"); });
  if (els["tv-hub"]) els["tv-hub"].addEventListener("click", function () { leaveRoom("menu"); });
  if (els["tv-quit"]) els["tv-quit"].addEventListener("click", function () { leaveRoom("quit"); });
  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement, doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen(); else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try { if (root.requestFullscreen) root.requestFullscreen(); else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen(); } catch (e) {}
  });
  window.addEventListener("resize", function () { qrFor = ""; if (room) render(); });
  document.addEventListener("pointerdown", function () { if (sfx()) sfx().unlock(); });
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
