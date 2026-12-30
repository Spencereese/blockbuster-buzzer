/* Survey Showdown TV. ES5 only (Chromium 65 / Fire TV WebView 66). */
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
  var GAME = "survey";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, wheel: 1, close: 1, lobby: 1 };
  var E = window.SurveyEngine;
  var PK = window.SurveyPacks;

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-lobby", "tv-code-big", "tv-count",
    "tv-teams", "tv-qr", "tv-start", "tv-start-note", "tv-gear", "sv-gear", "sv-opt-pack", "sv-opt-rounds", "sv-opt-mul",
    "sv-opt-fm", "sv-cfg", "tv-game", "sv-gold-sc", "sv-blue-sc", "sv-bank-n", "sv-prompt", "sv-phase", "sv-board",
    "sv-strikes", "sv-fm", "sv-clock", "tv-over", "sv-winner", "sv-final", "tv-again", "tv-again-note", "tv-home", "sv-x"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null, offset = 0, code = "", roomRef = null, room = null, S = null, sRaw = "";
  var uid = "", creating = false, qrFor = "", startAsked = 0, tickBusy = false, previewing = false;
  var ROOM_KEY = "gn-survey-tv-room";
  var xTimer = 0, lastStrike = 0;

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
    return name.replace(/^\s+|\s+$/g, "").slice(0, 16) || "Player";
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

  function node() { return (room && room.survey) || {}; }
  function gNode() { return node().g || {}; }
  function cfg() { return E.cleanCfg(node().cfg); }
  function players() {
    var out = [], list = (room && room.players) || {};
    Object.keys(list).forEach(function (pid) {
      var row = list[pid] || {};
      if (!row.name) return;
      out.push({ pid: pid, name: cleanName(row.name), joined: typeof row.joined === "number" ? row.joined : 0, team: row.team || "" });
    });
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.pid < b.pid ? -1 : 1); });
    return out;
  }
  function joinOrder() { var l = players(), o = [], i; for (i = 0; i < l.length; i++) o.push(l[i].pid); return o; }
  function nameOf(pid) { var row = room && room.players && room.players[pid]; return row && row.name ? cleanName(row.name) : "Someone"; }
  function parseState() {
    var raw = gNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }
  function teamsNow() {
    var order = joinOrder(), picks = {}, list = players(), i;
    for (i = 0; i < list.length; i++) if (list[i].team === "gold" || list[i].team === "blue") picks[list[i].pid] = list[i].team;
    return E.balanceTeams(order, picks);
  }

  function tickOpts() {
    var n = node();
    return { order: joinOrder(), ins: n["in"] || {}, cfg: n.cfg, life: (room && room.life) || {}, players: (room && room.players) || {} };
  }
  function tickSurvey() {
    if (previewing || !roomRef || tickBusy || !room) return;
    if (window.GnLife && window.GnLife.paused()) return;
    if (room.life && room.life.closed) return;
    var g = gNode();
    var opts = tickOpts();
    if (!E.stepDue(g, serverNow(), opts)) return;
    tickBusy = true;
    var now = serverNow();
    roomRef.child("survey/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, now, opts);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }

  var heardId = -1;
  function sounds() {
    var snd = window.GnSound;
    if (!snd || !S) return;
    var e = S.e || {};
    if (e.id && e.id !== heardId) {
      var first = heardId === -1;
      heardId = e.id;
      if (!first) {
        if (e.k === "hit" || e.k === "winface") snd.play("correct");
        else if (e.k === "strike" || e.k === "miss") snd.play("miss");
        else if (e.k === "over" || e.k === "jackpot") snd.play("fanfare");
        else if (e.k === "buzz") snd.play("ding", 2);
      }
    }
  }

  function phaseLine() {
    if (!S) return "";
    if (S.ph === "intro") return "Round " + S.r + " of " + S.n + (E.mulFor(S) > 1 ? "  x" + E.mulFor(S) : "");
    if (S.ph === "face") return "Face-off: " + nameOf(S.fo.g) + " vs " + nameOf(S.fo.b);
    if (S.ph === "face1") return nameOf(S.fo.w) + " buzzed in";
    if (S.ph === "face2") return "Beat that answer";
    if (S.ph === "pick") return nameOf(S.pickBy) + " chooses Play or Pass";
    if (S.ph === "board") return nameOf(S.turn) + " to answer";
    if (S.ph === "steal") return "Steal chance for " + nameOf(S.stealWho);
    if (S.ph === "reveal") return S.stolen ? "Stolen!" : "Board reveal";
    if (S.ph === "fmintro" || S.ph === "fmplay") return "Fast Money";
    if (S.ph === "fmreveal") return "Fast Money tally";
    return "";
  }

  function boardHtml() {
    if (!S || !S.bd) return "";
    var html = "", i, row, open;
    for (i = 0; i < S.bd.length; i++) {
      row = S.bd[i];
      open = !!row.open || S.ph === "reveal";
      html += '<div class="sv-slot' + (open ? " is-open" : "") + '"><i>' + (i + 1) + "</i><b>" +
        (open ? esc(row.t) : "") + "</b><em>" + (open ? row.p : "") + "</em></div>";
    }
    return html;
  }

  function fmHtml() {
    if (!S || (S.ph !== "fmplay" && S.ph !== "fmreveal" && S.ph !== "fmintro")) return "";
    if (S.ph === "fmintro") return "<p>Fast Money! Hit 200 to win the jackpot.</p>";
    if (S.ph === "fmplay") {
      var q = S.fmQ && S.fmQ[S.fmI];
      return "<p>" + esc(nameOf(S.fmWho[S.fmP])) + " · question " + (S.fmI + 1) + " of 5</p><p>" + esc(q && q.t) + "</p>";
    }
    var html = "<ol>", i, row;
    for (i = 0; i < (S.fmRows || []).length; i++) {
      row = S.fmRows[i];
      html += "<li>" + esc(row.l1 || row.a1 || "—") + " " + row.p1 + (row.a2 ? " / " + esc(row.dup ? "Duplicate" : (row.l2 || row.a2)) + " " + row.p2 : "") + "</li>";
    }
    html += "</ol><p>Total " + (S.fmTot || 0) + (S.fmWin ? " · Jackpot!" : "") + "</p>";
    return html;
  }

  function renderLobby() {
    var list = players().filter(function (p) {
      var row = room && room.players && room.players[p.pid || p.id];
      return !window.GnPlayers || !row || window.GnPlayers.listed(row, typeof serverNow === "function" ? serverNow() : Date.now());
    });
    var tm = teamsNow();
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" : "Waiting for players");
    function col(side, ids) {
      var html = '<div class="sv-teamcol ' + side + '"><h2>' + (side === "gold" ? "Gold Team" : "Blue Team") + "</h2><ul>", i;
      for (i = 0; i < ids.length; i++) html += "<li>" + esc(nameOf(ids[i])) + "</li>";
      if (!ids.length) html += "<li>Waiting</li>";
      return html + "</ul></div>";
    }
    setHtml(els["tv-teams"], col("gold", tm.gold) + col("blue", tm.blue));
    var c = cfg();
    setHtml(els["sv-cfg"], "<b>" + esc(PK.names[c.pack]) + "</b> · " + c.rounds + " rounds · Multipliers " + (c.mul ? "on" : "off") + " · Fast Money " + (c.fm ? "on" : "off"));
    setText(els["sv-opt-pack"], "Pack: " + PK.names[c.pack]);
    setText(els["sv-opt-rounds"], "Rounds: " + c.rounds);
    setText(els["sv-opt-mul"], "Double & Triple: " + (c.mul ? "On" : "Off"));
    setText(els["sv-opt-fm"], "Fast Money: " + (c.fm ? "On" : "Off"));
    var pending = startAsked && gNode().start && gNode().start >= startAsked - 5000;
    var text = "";
    if (!list.length) text = "Scan the code to join";
    else if (list.length < 2) text = "Need 2 or more players";
    else if (pending) text = "Starting…";
    else text = NOINPUT ? "The host starts from their phone" : "";
    els["tv-start"].disabled = list.length < 2 || !!pending;
    setText(els["tv-start-note"], text);
  }

  function renderGame() {
    setText(els["sv-gold-sc"], String((S.sc && S.sc.gold) || 0));
    setText(els["sv-blue-sc"], String((S.sc && S.sc.blue) || 0));
    setText(els["sv-bank-n"], String(S.bank || 0));
    var prompt = "";
    if (S.ph === "fmplay" && S.fmQ) prompt = (S.fmQ[S.fmI] && S.fmQ[S.fmI].t) || "";
    else if (S.q) prompt = S.q.t || "";
    setText(els["sv-prompt"], prompt);
    setText(els["sv-phase"], phaseLine());
    var fmOn = S.ph === "fmintro" || S.ph === "fmplay" || S.ph === "fmreveal";
    show(els["sv-fm"], fmOn);
    show(els["sv-board"], !fmOn);
    if (fmOn) setHtml(els["sv-fm"], fmHtml());
    else setHtml(els["sv-board"], boardHtml());
    var xs = "";
    var n = S.strikes || 0, i;
    for (i = 0; i < n; i++) xs += "X ";
    setText(els["sv-strikes"], xs);
    if (n > lastStrike) {
      lastStrike = n;
      show(els["sv-x"], true);
      clearTimeout(xTimer);
      xTimer = setTimeout(function () { show(els["sv-x"], false); }, 900);
    }
    if (!n) lastStrike = 0;
    var left = S.dl ? Math.max(0, Math.ceil((S.dl - serverNow()) / 1000)) : 0;
    setText(els["sv-clock"], left ? left + "s" : "");
  }

  function renderOver() {
    var win = S.win === "tie" ? "It's a tie" : ((S.win === "gold" ? "Gold" : "Blue") + " Team wins");
    setText(els["sv-winner"], win);
    setText(els["sv-final"], "Gold " + ((S.sc && S.sc.gold) || 0) + "  ·  Blue " + ((S.sc && S.sc.blue) || 0) + (S.fmTot ? "  ·  Fast Money " + S.fmTot : ""));
  }

  var paintKey = "";
  function render(force) {
    if (!room) return;
    parseState();
    sounds();
    var stage = gNode().stage || "lobby";
    var stamp = (gNode().a || 0) + "|" + stage + "|" + (S && S.ph) + "|" + (S && S.id) + "|" + joinOrder().join(",") + "|" + cfg().pack;
    if (!force && stamp === paintKey && stage === "play") { if (S) renderGame(); return; }
    paintKey = stamp;
    setText(els["tv-room"], "Room " + code);
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    if (window.GnLife) window.GnLife.sync(room, lifeCtx());
  }

  function askStart() {
    if (previewing || !roomRef || !room) return;
    startAsked = serverNow();
    roomRef.child("survey/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }
  function setCfg(patch) {
    if (previewing || !roomRef) return;
    var c = cfg();
    var next = { pack: c.pack, rounds: c.rounds, mul: c.mul, fm: c.fm };
    for (var k in patch) if (patch.hasOwnProperty(k)) next[k] = patch[k];
    if (EMU) next.fast = true;
    roomRef.child("survey/cfg").set(next).catch(function () {});
  }

  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function randomCode() { var out = "", i; for (i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return out; }
  function savedRoom() { try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; } }
  function saveRoom(value) { try { localStorage.setItem(ROOM_KEY, value); } catch (e) {} }
  function expired(data) { return typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS; }

  function defaultCfg() {
    var c = { pack: "mix", rounds: 3, mul: true, fm: true };
    if (EMU) c.fast = true;
    return c;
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
      return { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: GAME,
        survey: { g: { stage: "lobby" }, cfg: defaultCfg() } };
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
    var want = normalizeCode(param("room"));
    if (want.length === 4) { watch(want); return; }
    var last = VIA ? savedRoom() : "";
    if (last.length !== 4) { createRoom(0); return; }
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed)) watch(last);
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
    goHubMenu();
  }
  function toRootTv(roomCode) { location.replace("../../tv.html?room=" + roomCode + emuQuery() + viaQuery()); }
  function deadRoom(text) { message(text); show(els["tv-home"], true); }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next; room = null; S = null; sRaw = "";
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery()); } catch (e) {}
    message("Finding room " + code + "…");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; deadRoom("No room with that code."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game === "lobby") { goHubMenu(); return; }
      if (data.game !== GAME) {
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      room = data;
      if (window.GnHouse) window.GnHouse.adopt(data.house);
      if (data.life && data.life.closed) { leaveRoom(""); return; }
      tickSurvey();
      render(false);
    }, function () { message("Lost the connection. Check the TV's internet."); });
  }

  function focusables() {
    var list = document.querySelectorAll(".tv-focus"), out = [], i;
    for (i = 0; i < list.length; i++) if ((list[i].offsetWidth || list[i].offsetHeight) && !list[i].disabled) out.push(list[i]);
    return out;
  }
  document.addEventListener("keydown", function (event) {
    var kc = event.keyCode;
    var key = event.key || "";
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack" || kc === 8;
    if (isBack && !event.defaultPrevented) {
      if (!(stageNow() === "play")) { event.preventDefault(); leave(); }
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
    var open = els["sv-gear"].hasAttribute("hidden");
    show(els["sv-gear"], open);
    els["tv-gear"].setAttribute("aria-expanded", open ? "true" : "false");
  });
  els["sv-opt-pack"].addEventListener("click", function () {
    var o = PK.order, c = cfg();
    setCfg({ pack: o[(o.indexOf(c.pack) + 1) % o.length] });
  });
  els["sv-opt-rounds"].addEventListener("click", function () { setCfg({ rounds: cfg().rounds === 3 ? 5 : 3 }); });
  els["sv-opt-mul"].addEventListener("click", function () { setCfg({ mul: !cfg().mul }); });
  els["sv-opt-fm"].addEventListener("click", function () { setCfg({ fm: !cfg().fm }); });
  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement, doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen(); else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try { if (root.requestFullscreen) root.requestFullscreen(); else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen(); } catch (e) {}
  });

  setInterval(function () {
    if (room && !previewing) { tickSurvey(); sounds(); if (S && stageNow() === "play") renderGame(); }
  }, 250);

  function boot() {
    message("Connecting…");
    firebase.initializeApp(CONFIG);
    if (EMU) {
      firebase.database().useEmulator("127.0.0.1", 9000);
      firebase.auth().useEmulator("http://127.0.0.1:9099");
    }
    db = firebase.database();
    db.ref(".info/serverTimeOffset").on("value", function (snap) { offset = snap.val() || 0; });
    firebase.auth().signInAnonymously().then(function (cred) {
      uid = cred.user.uid;
      openRoom();
    }).catch(function () { message("Couldn't sign in. Reload the TV."); });
  }
  boot();
})();
