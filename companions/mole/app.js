/* The Mole phone view. ES5, Firebase 8 namespaced SDK.
   Rules live in engine.js. The TV or any phone runs due steps. */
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
  var GAME = "mole";
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var PLAYER_KEY = "gn-player-mole";
  var AV_KEY = "gn-mole-av";
  var E = window.MoleEngine;
  var ART = window.MoleArt || {};
  var AVATARS = E.AVATARS;

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit", "host-phone", "play", "hud", "view"].forEach(function (id) {
    els[id] = $(id);
  });

  var db = null, auth = null, uid = "", code = "", room = null, S = null, sRaw = "";
  var myName = "", avPref = 0, offset = 0, lastHtml = "", sending = false, leaving = false;
  var peek = false, draft = "", keptStep = "", peekKey = "", holdBound = false, clueErr = "", gridOpen = false;
  var settingsOpen = false;

  function setError(text) { if (els.error) els.error.textContent = text || ""; }
  function show(el, on) { if (el) el.hidden = !on; }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function cleanName(value) { return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 16); }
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
  function fastMode() { return param("fast") === "1"; }
  function path() { return "rooms/" + code; }
  function node() { return (room && room.mole) || {}; }
  function gn() { return node().g || {}; }
  function clues() { return node().c || {}; }
  function votes() { return node().v || {}; }
  function ready() { return node().in || {}; }
  function guesses() { return node().k || {}; }
  function localOpts() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem("gn-mole-opts") || "null"); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object") raw = {};
    return {
      unmask: raw.unmask !== 0 && raw.unmask !== false,
      steal: raw.steal !== 0 && raw.steal !== false
    };
  }
  function saveLocalOpts(next) {
    try { localStorage.setItem("gn-mole-opts", JSON.stringify({ unmask: next.unmask ? 1 : 0, steal: next.steal ? 1 : 0 })); } catch (e) {}
  }
  function cfgNow() {
    var raw = node().cfg || {};
    var loc = canHost() ? localOpts() : { unmask: true, steal: true };
    if (S && typeof S.unmask === "boolean") loc.unmask = S.unmask;
    if (S && typeof S.stealOn === "boolean") loc.steal = S.stealOn;
    return E.cleanCfg({
      rounds: raw.rounds, clues: raw.clues, timer: raw.timer,
      two: raw.two !== 0 && raw.two !== false, bots: raw.bots === 1 || raw.bots === true,
      unmask: loc.unmask, steal: loc.steal,
      fast: fastMode()
    });
  }
  function canHost() { return !!(room && (room.hostId === uid || (!room.tvId && !room.hostId))); }
  function isHost() { return canHost(); }
  function nameOf(pid) {
    var row = room && room.players && room.players[pid];
    if (row && row.name) return row.name;
    if (S && S.nm && S.nm[pid]) return S.nm[pid];
    if (E.isBot(pid)) return E.nameOfBot(pid);
    return "Someone";
  }
  function nameMap() {
    var out = {}, players = (room && room.players) || {}, pid;
    for (pid in players) if (players.hasOwnProperty(pid) && players[pid] && players[pid].name) out[pid] = players[pid].name;
    return out;
  }
  function stillHere(row, now) {
    if (!row || row.on !== false) return true;
    if (typeof row.offAt !== "number") return true;
    return !(window.GnHost && window.GnHost.isGone(row, now));
  }
  function avOf(pid) {
    if (E.isBot(pid)) return AVATARS[(parseInt(String(pid).replace("bot-", ""), 10) + 4) % AVATARS.length];
    var row = room && room.players && room.players[pid];
    return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0];
  }
  function joinOrder() {
    var players = (room && room.players) || {};
    var ids = [], pid;
    for (pid in players) if (players.hasOwnProperty(pid) && players[pid] && players[pid].name) ids.push(pid);
    ids.sort(function (a, b) { return (players[a].joined || 0) - (players[b].joined || 0) || (a < b ? -1 : 1); });
    return ids;
  }
  function liveOrder() {
    var now = serverNow(), ids = joinOrder(), out = [], i, row;
    for (i = 0; i < ids.length; i++) {
      row = room.players[ids[i]];
      if (stillHere(row, now)) out.push(ids[i]);
    }
    return out;
  }
  function seatedOrder() { return S ? E.present(S, liveOrder()) : liveOrder(); }
  function parseState() {
    var raw = gn().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
    syncPeek();
  }
  function syncPeek() {
    var key = S ? (String(S.gid || "") + ":" + String(S.r || "")) : "";
    if (key !== peekKey) {
      peek = false;
      peekKey = key;
    }
  }
  function buzz(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
  function sfx() { return window.MoleSound || null; }
  function showCodeInUrl(next) {
    try {
      var url = location.pathname + "?room=" + next + (EMU ? "&emu=1" : "") + (fastMode() ? "&fast=1" : "");
      history.replaceState(null, "", url);
    } catch (e) {}
  }

  function freeAv(players, want) {
    var n = AVATARS.length, used = {}, pid, i, c;
    for (pid in players) if (players.hasOwnProperty(pid) && pid !== uid && players[pid] && typeof players[pid].av === "number") used[players[pid].av] = true;
    for (i = 0; i < n; i++) { c = (want + i) % n; if (!used[c]) return c; }
    return want;
  }
  function paintAvatars() {
    var html = "", i;
    for (i = 0; i < AVATARS.length; i++) {
      html += '<button type="button" data-av="' + i + '" class="' + (i === avPref ? "is-on" : "") + '" style="background:' + AVATARS[i] + '" aria-label="Color ' + (i + 1) + '"></button>';
    }
    els["join-av"].innerHTML = html;
  }
  function savedPlayer() { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; } }
  function showGate(prefCode) {
    show(els.connect, false);
    show(els.play, false);
    show(els.gate, true);
    if (prefCode) els["join-code"].value = prefCode;
    var saved = savedPlayer();
    if (!els["join-name"].value) els["join-name"].value = (saved && saved.name) || "";
    try { avPref = parseInt(localStorage.getItem(AV_KEY) || "0", 10) || 0; } catch (e) { avPref = 0; }
    paintAvatars();
    els["join-submit"].disabled = !(cleanName(els["join-name"].value) && (normalizeCode(els["join-code"].value).length === 4 || els["join-host"].checked));
  }

  function joinRoom(value, name, hostWanted) {
    uid = (auth.currentUser && auth.currentUser.uid) || uid;
    db.ref("rooms/" + value).once("value", function (snap) {
      var data, block, previous, av, mine;
      if (!snap.exists()) { setError("No room with that code."); els["join-submit"].disabled = false; return; }
      data = snap.val() || {};
      if (typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) {
        setError("That room has expired. Ask for a new code."); els["join-submit"].disabled = false; return;
      }
      if (data.game && data.game !== GAME) {
        var hop = window.HUB && window.HUB.hop && window.HUB.hop(data.game, location.href, value, name, EMU);
        if (hop) { location.replace(hop); return; }
        setError("That code is a different game."); els["join-submit"].disabled = false; return;
      }
      if ((data.life && typeof data.life.closed === "number") && !(data.players && data.players[uid])) {
        setError("That game has ended. Ask for a new code."); els["join-submit"].disabled = false; return;
      }
      block = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
      if (block === "kicked") {
        if (window.GnHouse.showKicked) window.GnHouse.showKicked(name);
        setError("That name was removed. Ask the host to invite you back.");
        els["join-submit"].disabled = false; return;
      }
      if (block) { setError("That name is taken."); els["join-submit"].disabled = false; return; }
      code = value;
      myName = name;
      previous = data.players && data.players[uid];
      av = previous && typeof previous.av === "number" ? previous.av : freeAv(data.players, avPref);
      mine = {
        name: name,
        score: previous && typeof previous.score === "number" ? previous.score : 0,
        joined: previous && typeof previous.joined === "number" ? previous.joined : firebase.database.ServerValue.TIMESTAMP,
        av: av,
        on: true
      };
      db.ref(path() + "/players/" + uid).set(mine, function (err) {
        if (err) { setError("Couldn't join. Try again."); els["join-submit"].disabled = false; return; }
        if (hostWanted && !data.hostId) db.ref(path() + "/hostId").set(uid);
        try { localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name: name })); } catch (e) {}
        showCodeInUrl(value);
        document.title = name + " · " + value;
        setError("");
        show(els.gate, false);
        show(els.play, true);
        markOnline();
        watchRoom();
      });
    }, function () { setError("Couldn't reach the room."); els["join-submit"].disabled = false; });
  }

  function hostRoom() {
    var name = cleanName(els["join-name"].value) || "Host";
    var letters = "ABCDEFGHJKLMNPQRSTUVWXYZ", tries = 0;
    function attempt() {
      var next = "", i;
      tries += 1;
      if (tries > 8) { setError("Couldn't open a room. Try again."); return; }
      for (i = 0; i < 4; i++) next += letters.charAt(Math.floor(Math.random() * letters.length));
      db.ref("rooms/" + next).transaction(function (current) {
        if (current !== null) return undefined;
        return {
          createdAt: firebase.database.ServerValue.TIMESTAMP,
          hostId: uid,
          game: GAME,
          mole: { g: { stage: "lobby" }, cfg: { rounds: 3, clues: "typed", timer: 120, two: 1, bots: 0 } }
        };
      }, function (error, committed) {
        if (error || !committed) { attempt(); return; }
        joinRoom(next, name, true);
      }, false);
    }
    attempt();
  }

  function watchRoom() {
    db.ref(path()).on("value", function (snap) {
      if (!snap.exists()) { if (!leaving) setError("The room closed."); return; }
      room = snap.val() || {};
      if (window.GnHouse) window.GnHouse.adopt(room.house);
      if (room.game !== GAME) {
        var hop = window.HUB && window.HUB.hop && window.HUB.hop(room.game, location.href, code, myName, EMU);
        if (hop) location.replace(hop);
        return;
      }
      parseState();
      pump();
      render();
      lifeSync();
    }, function () { setError("Lost the connection. Check your internet."); });
  }

  function lifeSync() {
    if (!window.GnLife || !room || !code) return;
    var st = gn().stage || "lobby";
    window.GnLife.sync(room, {
      side: "phone", code: code, uid: uid, game: GAME, stage: st, inGame: st === "play", over: st === "over",
      isHost: !!(room.hostId === uid), onLeave: function () { leaveRoom(); }, name: myName,
      anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow,
      shift: function () { return {}; },
      write: function (patch) { return db.ref(path()).update(patch); }
    });
  }
  function markOnline() {
    var base;
    if (!db || !code || !uid) return;
    base = db.ref(path() + "/players/" + uid);
    try {
      base.child("on").onDisconnect().set(false);
      base.child("offAt").onDisconnect().set(firebase.database.ServerValue.TIMESTAMP);
    } catch (e) {}
    base.update({ on: true, offAt: null });
  }
  function markGone() {
    if (!db || !code || !uid) return;
    db.ref(path() + "/players/" + uid).update({
      on: false,
      offAt: firebase.database.ServerValue.TIMESTAMP
    });
  }
  function leaveRoom() {
    if (leaving) return;
    markGone();
    leaving = true;
    try { localStorage.removeItem(PLAYER_KEY); } catch (e) {}
    location.href = "../../index.html";
  }

  var busy = false;
  function tick(extra) {
    extra = extra || {};
    if (!code || !room || busy) return;
    if (window.GnLife && window.GnLife.paused()) return;
    if (room.life && room.life.closed) return;
    var n = node();
    var c = cfgNow();
    var opts = {
      order: liveOrder(), roomOrder: liveOrder(), clues: n.c || {}, votes: n.v || {},
      ready: n.in || {}, guesses: n.k || {}, life: room.life || {}, names: nameMap(),
      cfg: c, adv: !!extra.adv, callVote: !!extra.callVote, nextSpeaker: !!extra.nextSpeaker
    };
    var now = serverNow();
    busy = true;
    db.ref(path() + "/mole/g").transaction(function (g) {
      if (!g) return g;
      var res = E.tick(g, now, opts);
      return res.changed ? res.g : undefined;
    }, function () { busy = false; }, false);
  }
  function pump() {
    if (!room) return;
    var g = gn();
    var st = g.stage || "lobby";
    if ((st === "lobby" || st === "over") && typeof g.start === "number" && g.start > serverNow() - 60000) {
      if (room.tvId && !canHost()) return;
      tick();
      return;
    }
    if (st !== "play" || !S) return;
    var now = serverNow();
    if (S.ph === "brief" && (now >= S.dl || E.allReady(S, ready(), liveOrder()))) tick();
    else if (S.ph === "clue" && (now >= S.dl || E.allClued(S, clues(), liveOrder()))) tick();
    else if (S.ph === "vote" && (now >= S.dl || E.allVoted(S, votes(), liveOrder()))) tick();
    else if (S.ph === "steal" && (now >= S.dl || E.guessOf(S, guesses(), S.caught))) tick();
    else if (S.dl && now >= S.dl) tick();
    else if (S.nx && now >= S.nx) tick();
  }

  function writeCfg(next) {
    if (!canHost()) return;
    var c = E.cleanCfg(next);
    saveLocalOpts(c);
    db.ref(path() + "/mole/cfg").set({
      rounds: c.rounds, clues: c.clues, timer: c.timer, two: c.two ? 1 : 0, bots: c.bots ? 1 : 0
    }).catch(function () {});
  }
  function startGame() {
    if (!canHost()) return;
    var c = cfgNow();
    var n = E.fillBots(liveOrder(), c.bots).length;
    if (n < E.MIN || n > E.MAX) return;
    db.ref(path() + "/mole/g/start").set(firebase.database.ServerValue.TIMESTAMP);
    tick();
  }
  function resetLobby() {
    if (!canHost()) return;
    db.ref(path() + "/mole").update({ "g/stage": "lobby", "g/s": null, "g/start": null });
  }

  function gridHtml(clickSteal) {
    var html = '<div class="mo-grid">', i, word;
    var grid = (S && S.grid) || [];
    for (i = 0; i < grid.length; i++) {
      word = grid[i];
      if (clickSteal) html += '<button type="button" class="mo-cell" data-steal="' + esc(word) + '">' + esc(word) + "</button>";
      else html += '<div class="mo-cell">' + esc(word) + "</div>";
    }
    return html + "</div>";
  }
  function scoreList() {
    if (!S) return "";
    var html = '<ol class="mo-score">', rows = E.rankRows ? E.rankRows(S) : [], i, row, tags, t;
    if (!rows.length) {
      var order = E.ranked(S), pid;
      for (i = 0; i < order.length; i++) {
        pid = order[i];
        html += "<li><span>" + esc(nameOf(pid)) + "</span><b>" + ((S.sc && S.sc[pid]) || 0) + "</b></li>";
      }
      return html + "</ol>";
    }
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      tags = E.tagsOf ? E.tagsOf(S, row.pid) : [];
      html += "<li><span>" + esc(row.label) + " · " + esc(nameOf(row.pid));
      if (tags.length) {
        html += '<em class="mo-tags">';
        for (t = 0; t < tags.length; t++) html += '<i>' + esc(tags[t]) + "</i>";
        html += "</em>";
      }
      html += "</span><b>" + row.score + "</b></li>";
    }
    return html + "</ol>";
  }
  function holdBtn(id) {
    return '<button type="button" class="btn mo-peek mo-hold" id="' + id + '">' + (peek ? "Release to Hide" : "Hold to Peek") + "</button>";
  }
  function clueCardsHtml() {
    var list = seatedOrder(), html = '<div class="mo-clues-phone">', i, pid, t;
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      t = E.clueOf(S, clues(), pid) || "...";
      html += '<div class="mo-clue-phone"><b>' + esc(t) + "</b><span>" + esc(nameOf(pid)) + "</span></div>";
    }
    return html + "</div>";
  }
  function voteWaitHtml() {
    var list = seatedOrder(), n = E.votedCount(S, votes(), liveOrder()), html = "", i, pid, locked;
    html += '<div class="mo-wait mo-wait-vote"><div class="mo-hero">' + (ART.lockMark ? ART.lockMark() : "") + "</div>";
    html += "<h2>Vote locked</h2><p>Votes locked: " + n + " / " + list.length + "</p>";
    html += clueCardsHtml();
    html += '<ul class="mo-pills">';
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      locked = !!E.voteOf(S, votes(), pid);
      html += '<li class="' + (locked ? "is-in" : "") + '">' + esc(nameOf(pid)) + (locked ? " locked" : "") + "</li>";
    }
    html += "</ul></div>";
    return html;
  }

  function renderLobby() {
    var order = liveOrder(), c = cfgNow(), seats = E.fillBots(order, c.bots);
    var people = "", i, can = canHost();
    var ok = seats.length >= E.MIN && seats.length <= E.MAX;
    for (i = 0; i < order.length; i++) {
      people += '<li><i style="background:' + avOf(order[i]) + '"></i>' + esc(nameOf(order[i])) + (order[i] === uid ? " (you)" : "") + (room.hostId === order[i] ? " · host" : "") + "</li>";
    }
    if (c.bots) {
      for (i = 0; i < seats.length; i++) if (E.isBot(seats[i])) people += '<li><i style="background:' + avOf(seats[i]) + '"></i>' + esc(E.nameOfBot(seats[i])) + " · bot</li>";
    }
    var html = '<div class="mo-hero">' + (ART.fedora ? ART.fedora() : "") + "</div>" +
      '<p class="mo-big">Room code</p><p class="mo-room">' + esc(code) + "</p>" +
      '<ul class="mo-people">' + (people || "<li>Nobody yet</li>") + "</ul>" +
      '<div class="mo-range"><b>' + E.MIN + "–" + E.MAX + " players</b></div>";
    if (can) {
      html += '<button type="button" class="btn btn-gold mo-start" id="start"' + (ok ? "" : " disabled") + ">PLAY</button>";
      html += '<button type="button" class="btn mo-settings-btn" id="mo-settings">Settings</button>';
      html += '<div class="mo-settings-sheet" id="mo-settings-sheet"' + (settingsOpen ? "" : " hidden") + ">";
      html += '<div class="mo-rules"><h2>Settings</h2>' +
        '<button type="button" class="mo-opt" data-rule="rounds">Rounds: ' + c.rounds + "</button>" +
        '<button type="button" class="mo-opt" data-rule="clues">Clues: ' + (c.clues === "spoken" ? "Spoken" : "Typed") + "</button>" +
        '<button type="button" class="mo-opt" data-rule="timer">Timer: ' + c.timer + "s</button>" +
        '<button type="button" class="mo-opt" data-rule="two">Two Moles at 7+: ' + (c.two ? "On" : "Off") + "</button>" +
        '<button type="button" class="mo-opt' + (c.bots ? " is-on" : "") + '" data-rule="bots">AI Bots: ' + (c.bots ? "On" : "Off") + "</button>" +
        '<button type="button" class="mo-opt' + (c.unmask !== false ? " is-on" : "") + '" data-rule="unmask">Dramatic unmasking: ' + (c.unmask !== false ? "On" : "Off") + "</button>" +
        '<button type="button" class="mo-opt' + (c.steal !== false ? " is-on" : "") + '" data-rule="steal">Last-chance steal: ' + (c.steal !== false ? "On" : "Off") + "</button>" +
        '<button type="button" class="mo-opt" id="mo-settings-close">Done</button></div></div>';
    } else {
      html += '<div class="mo-wait"><h2>Waiting for host</h2><p>The host starts when the room is ready.</p></div>';
    }
    html += '<div class="mo-how"><h2>How to play</h2><ul>' +
      "<li>Agents see the secret word. The Mole only sees the category grid.</li>" +
      "<li>Give a short clue that fits the word without saying it.</li>" +
      "<li>Vote for the Mole. A caught Mole gets one last guess.</li></ul></div>";
    return html;
  }

  function roleCard() {
    var mole = E.isMole(S, uid);
    var partner = mole ? E.partnerName(S, uid) : "";
    var html = '<div class="mo-card ' + (mole ? "is-mole" : "is-agent") + '">';
    html += '<div class="mo-card-art">' + (mole ? (ART.moleCover ? ART.moleCover() : "") : (ART.agentMark ? ART.agentMark() : (ART.shield ? ART.shield() : ""))) + "</div>";
    html += "<h2>" + (mole ? "COVER: THE MOLE" : "CLEARANCE: AGENT") + "</h2>";
    if (mole) html += "<p>Blend in and figure out the secret word.</p>";
    else html += '<span class="mo-word">' + esc(S.word) + "</span>";
    html += "<p>" + esc(S.catName || "") + "</p>";
    if (partner) html += '<span class="mo-badge">' + (ART.partner ? ART.partner() : "") + " Partner: " + esc(partner) + "</span>";
    html += "</div>" + gridHtml(false);
    return html;
  }

  function renderBrief() {
    if (E.present(S, liveOrder()).indexOf(uid) === -1 && !E.isBot(uid)) {
      return '<div class="mo-wait"><h2>Audience seat</h2><p>You joined mid-mission. Watch the TV.</p></div>';
    }
    if (!peek) {
      return '<div class="mo-cover" id="peek-card"><div>' + (ART.eye ? ART.eye("", false) : "") +
        "</div><h2>Hold to Peek</h2><p>Keep the dossier covered from the couch.</p>" +
        holdBtn("peek-hold") + "</div>" +
        '<button type="button" class="btn btn-gold mo-lock" id="ready">Ready</button>';
    }
    return holdBtn("peek-hold") + roleCard() +
      (E.readyOf(S, ready(), uid) ? '<div class="mo-wait"><h2>Ready</h2><p>Waiting for the rest of the team.</p></div>' :
        '<button type="button" class="btn btn-gold mo-lock" id="ready">Ready</button>');
  }
  function renderClue() {
    if (S.cluesMode === "spoken") {
      return '<div class="mo-wait"><h2>Spoken clues</h2><p>Watch the TV. Speak when you are in the spotlight.</p></div>' +
        holdBtn("peek-hold") + (peek ? roleCard() : "");
    }
    if (E.clueOf(S, clues(), uid)) {
      return '<div class="mo-wait"><h2>Clue locked</h2><p>Waiting for the rest of the room.</p></div>' +
        holdBtn("peek-hold") + (peek ? roleCard() : "");
    }
    return '<p class="mo-kicker">1 to 3 words. Do not say the secret word.</p>' +
      holdBtn("peek-hold") + (peek ? roleCard() : "") +
      '<button type="button" class="btn mo-grid-toggle" id="grid-toggle">' + (gridOpen ? "Hide word grid" : "Show word grid") + "</button>" +
      (gridOpen ? '<p class="mo-label">' + esc(S.catName || "Category") + "</p>" + gridHtml(false) : "") +
      '<label class="mo-label" for="clue">Your clue</label>' +
      '<input class="mo-box' + (clueErr ? " is-bad" : "") + '" id="clue" maxlength="' + E.CLUE_MAX + '" value="' + esc(draft) + '">' +
      '<p class="mo-clue-err' + (clueErr ? " is-on" : "") + '" id="clue-err" role="alert">' + esc(clueErr) + "</p>" +
      '<button type="button" class="btn btn-gold mo-lock" id="send-clue">Submit Clue</button>';
  }
  function renderVote() {
    var mine = E.voteOf(S, votes(), uid);
    var list = seatedOrder(), html = '<p class="mo-kicker">Accuse the Mole</p>' + clueCardsHtml() + '<div class="mo-vote">', i, pid;
    if (mine) return voteWaitHtml();
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      if (pid === uid) continue;
      html += '<button type="button" class="mo-pick" data-vote="' + esc(pid) + '"><i class="mo-pick-dot" style="background:' + avOf(pid) + '"></i>' + esc(nameOf(pid)) + "</button>";
    }
    return html + "</div>";
  }
  function renderSteal() {
    if (uid !== S.caught) {
      return '<div class="mo-wait"><h2>Last-chance steal</h2><p>' + esc(nameOf(S.caught)) + " is guessing the secret word.</p></div>";
    }
    return '<p class="mo-kicker">Tap the secret word</p>' + gridHtml(true);
  }
  function renderOver() {
    var ranked = S ? E.ranked(S) : [];
    var win = ranked[0] ? nameOf(ranked[0]) : "";
    var html = '<div class="mo-over"><div class="mo-hero">' + (ART.crown ? ART.crown() : "") + "</div><h2>" + esc(win) + " takes the night</h2><p class=\"mo-note\">Final dossier scores</p>" + scoreList() + "</div>";
    if (canHost()) html += '<button type="button" class="btn btn-gold mo-start" id="again">Play again</button><div class="mo-row"><button type="button" class="btn" id="lobby">Lobby</button></div>';
    html += '<p class="mo-note"><a href="../../index.html">Back to Hub</a></p>';
    return html;
  }

  function hudHtml(stage) {
    var chips = [];
    if (stage === "lobby") chips.push('<span class="mo-chip">Room <b class="mo-code">' + esc(code) + "</b></span>");
    else if (S) {
      chips.push('<span class="mo-chip">Round <b>' + S.r + "</b></span>");
      if (S.sc && typeof S.sc[uid] === "number") chips.push('<span class="mo-chip">Score <b>' + S.sc[uid] + "</b></span>");
      if (S.dl && (S.ph === "clue" || S.ph === "vote" || S.ph === "steal" || S.ph === "talk" || S.ph === "brief")) {
        var left = Math.max(0, Math.ceil((S.dl - serverNow()) / 1000));
        chips.push('<span class="mo-chip mo-chip-time' + (left <= 8 ? " is-low" : "") + '"><i id="hud-time" style="width:100%"></i></span>');
      }
    }
    return chips.join("");
  }

  function render() {
    show(els.connect, false);
    if (!code || !room) return;
    var stage = gn().stage || "lobby";
    if ((stage === "play" || stage === "over") && !S) stage = "lobby";
    var html;
    if (stage === "lobby") html = renderLobby();
    else if (stage === "over") html = renderOver();
    else if (!S) html = renderLobby();
    else if (S.ph === "brief") html = renderBrief();
    else if (S.ph === "clue" || S.ph === "spoken") html = renderClue();
    else if (S.ph === "vote") html = renderVote();
    else if (S.ph === "steal") html = renderSteal();
    else if (S.ph === "result" || S.ph === "board") html = '<div class="mo-wait mo-wait-live"><div class="mo-hero">' + (ART.dossier ? ART.dossier() : "") + "</div><h2>Eyes on the TV</h2><p>Scores are landing.</p>" + clueCardsHtml() + "</div>" + scoreList();
    else if (S.ph === "flip") html = '<div class="mo-wait mo-wait-live"><div class="mo-hero">' + (ART.stamp ? ART.stamp() : "") + "</div><h2>The reveal</h2><p>" + (S.split ? "Split vote. The Mole may escape." : ("The room accused " + esc(nameOf(S.suspect)) + ".")) + "</p>" + clueCardsHtml() + "</div>";
    else if (S.ph === "talk" || S.ph === "show") html = '<div class="mo-wait mo-wait-live"><div class="mo-hero">' + (ART.glass ? ART.glass() : "") + "</div><h2>Discuss</h2><p>Talk it out. The TV calls the vote when time is up.</p>" + clueCardsHtml() + "</div>";
    else html = '<div class="mo-wait mo-wait-live"><div class="mo-hero">' + (ART.radar ? ART.radar() : "") + "</div><h2>Watch the TV</h2><p>The dossier is on the big screen.</p></div>";
    if (html !== lastHtml) {
      var box = $("clue");
      var stamp = S ? S.gid + ":" + S.ph + ":" + S.id : "lobby";
      var keep = box && document.activeElement === box && stamp === keptStep;
      if (!keep) {
        els.view.innerHTML = html;
        lastHtml = html;
        keptStep = stamp;
        bindView();
      }
    }
    var hud = hudHtml(stage);
    if (els.hud.__h !== hud) { els.hud.innerHTML = hud; els.hud.__h = hud; }
  }

  function bindView() {
    var start = $("start");
    if (start) start.addEventListener("click", startGame);
    var setBtn = $("mo-settings");
    if (setBtn) setBtn.addEventListener("click", function () { settingsOpen = true; lastHtml = ""; render(); });
    var setClose = $("mo-settings-close");
    if (setClose) setClose.addEventListener("click", function () { settingsOpen = false; lastHtml = ""; render(); });
    var again = $("again");
    if (again) again.addEventListener("click", startGame);
    var lobby = $("lobby");
    if (lobby) lobby.addEventListener("click", resetLobby);
    var readyBtn = $("ready");
    if (readyBtn) readyBtn.addEventListener("click", function () {
      db.ref(path() + "/mole/in/" + uid).set({ g: S.gid, id: S.id, k: "ready" });
      tick();
    });
    bindHold($("peek-hold"));
    bindHold($("peek-card"));
    var send = $("send-clue");
    var box = $("clue");
    var gridBtn = $("grid-toggle");
    if (box) box.addEventListener("input", function () { draft = box.value; clueErr = ""; });
    if (send) send.addEventListener("click", submitClue);
    if (gridBtn) gridBtn.addEventListener("click", function () {
      gridOpen = !gridOpen;
      lastHtml = "";
      render();
    });
    var picks = els.view.querySelectorAll("[data-vote]");
    var i;
    for (i = 0; i < picks.length; i++) {
      picks[i].addEventListener("click", function (ev) {
        var t = ev.currentTarget.getAttribute("data-vote");
        db.ref(path() + "/mole/v/" + uid).set({ g: S.gid, id: S.id, t: t });
        if (sfx()) sfx().vote();
        tick();
      });
    }
    var steals = els.view.querySelectorAll("[data-steal]");
    for (i = 0; i < steals.length; i++) {
      steals[i].addEventListener("click", function (ev) {
        var w = ev.currentTarget.getAttribute("data-steal");
        db.ref(path() + "/mole/k/" + uid).set({ g: S.gid, id: S.id, w: w });
        tick();
      });
    }
    var rules = els.view.querySelectorAll("[data-rule]");
    for (i = 0; i < rules.length; i++) {
      rules[i].addEventListener("click", function (ev) {
        var key = ev.currentTarget.getAttribute("data-rule");
        var c = cfgNow();
        if (key === "rounds") c.rounds = c.rounds === 3 ? 5 : 3;
        if (key === "clues") c.clues = c.clues === "typed" ? "spoken" : "typed";
        if (key === "timer") c.timer = c.timer === 90 ? 120 : c.timer === 120 ? 180 : 90;
        if (key === "two") c.two = !c.two;
        if (key === "bots") c.bots = !c.bots;
        if (key === "unmask") { c.unmask = !c.unmask; saveLocalOpts(c); lastHtml = ""; render(); return; }
        if (key === "steal") { c.steal = !c.steal; saveLocalOpts(c); lastHtml = ""; render(); return; }
        writeCfg(c);
      });
    }
  }

  function setPeek(on) {
    if (peek === !!on) return;
    peek = !!on;
    lastHtml = "";
    render();
  }
  function bindHold(el) {
    if (!el) return;
    function down(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      setPeek(true);
    }
    function up() { setPeek(false); }
    el.addEventListener("pointerdown", down);
    el.addEventListener("touchstart", down);
    el.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    if (!holdBound) {
      holdBound = true;
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
      document.addEventListener("touchend", up);
      document.addEventListener("pointerleave", function (ev) {
        if (ev.target === document || ev.target === document.documentElement) setPeek(false);
      });
    }
  }

  function submitClue() {
    var box = $("clue");
    var t = E.cleanClue(box ? box.value : draft);
    var mole = E.isMole(S, uid);
    if (!E.clueOk(t, S.word, mole)) {
      clueErr = !t ? "Write a clue first." : (E.leaksWord(t, S.word) && !mole ? "Don't say the secret word." : "Use 1 to 3 words.");
      setError("");
      lastHtml = "";
      render();
      return;
    }
    clueErr = "";
    sending = true;
    buzz(20);
    if (sfx()) sfx().lock();
    db.ref(path() + "/mole/c/" + S.gid + "/" + uid).set({ t: t }, function (err) {
      sending = false;
      if (err) setError("That clue didn't go through.");
      else { setError(""); draft = ""; tick(); }
    });
  }

  els["join-av"].addEventListener("click", function (event) {
    var btn = event.target;
    if (!btn || !btn.getAttribute || !btn.getAttribute("data-av")) return;
    avPref = parseInt(btn.getAttribute("data-av"), 10) || 0;
    try { localStorage.setItem(AV_KEY, String(avPref)); } catch (e) {}
    paintAvatars();
  });
  ["join-code", "join-name"].forEach(function (id) {
    els[id].addEventListener("input", function () {
      if (id === "join-code") {
        var next = normalizeCode(els[id].value);
        if (els[id].value !== next) els[id].value = next;
      }
      els["join-submit"].disabled = !(cleanName(els["join-name"].value) && (normalizeCode(els["join-code"].value).length === 4 || els["join-host"].checked));
    });
  });
  els["join-host"].addEventListener("change", function () {
    els["join-submit"].disabled = !(cleanName(els["join-name"].value) && (normalizeCode(els["join-code"].value).length === 4 || els["join-host"].checked));
  });
  if (els["host-phone"]) els["host-phone"].addEventListener("click", function () {
    var name = cleanName(els["join-name"].value);
    if (!name) { setError("Enter your name to host."); return; }
    els["join-host"].checked = true;
    els["join-submit"].disabled = true;
    hostRoom();
  });
  els["join-form"].addEventListener("submit", function (event) {
    event.preventDefault();
    var value = normalizeCode(els["join-code"].value);
    var name = cleanName(els["join-name"].value);
    if (!name) return;
    els["join-submit"].disabled = true;
    if (els["join-host"].checked && value.length !== 4) { hostRoom(); return; }
    if (value.length !== 4) { els["join-submit"].disabled = false; return; }
    joinRoom(value, name, !!els["join-host"].checked);
  });

  var backBtn = $("mo-back");
  if (backBtn) backBtn.addEventListener("click", function (event) {
    event.preventDefault();
    if (code && window.GnLife && window.GnLife.back && window.GnLife.back()) return;
    if (code) { leaveRoom(); return; }
    location.href = "../../index.html";
  });
  window.addEventListener("pagehide", function () { markGone(); });
  window.addEventListener("pageshow", function () { if (code && uid) markOnline(); });
  document.addEventListener("pointerdown", function () { if (sfx()) sfx().unlock(); });
  setInterval(function () { pump(); }, 500);

  function boot() {
    if (!window.firebase || !E) { setError("Couldn't load the game. Reload the page."); return; }
    var app = firebase.initializeApp(CONFIG);
    auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) { var v = snap.val(); offset = typeof v === "number" ? v : 0; });
    show(els.connect, true);
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      var qCode = normalizeCode(param("room") || param("code"));
      var qName = cleanName(param("name"));
      if (qName) els["join-name"].value = qName;
      showGate(qCode);
      var saved = savedPlayer();
      var name = qName || cleanName(saved && saved.code === qCode ? saved.name : "");
      if (qCode.length === 4 && name) joinRoom(qCode, name, false);
      else if (qCode.length === 4) {
        db.ref("rooms/" + qCode + "/players/" + uid).once("value", function (snapMe) {
          var mine = snapMe.val() || {};
          var useName = cleanName(mine.name);
          if (useName) joinRoom(qCode, useName, false);
        });
      }
    });
    auth.signInAnonymously()["catch"](function () {
      show(els.connect, false);
      setError("Couldn't connect. Check your internet.");
      showGate(normalizeCode(param("room")));
    });
  }
  boot();
})();
