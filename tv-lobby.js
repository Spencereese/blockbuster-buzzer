/* The TV picker's room. ES5 (Chromium 65 / WebView 66), Firebase 8.10.1.

   One room, one code: as soon as the picker opens it owns a lobby room
   (rooms/{code}, game "lobby", tvId = this TV) and shows its code and QR in
   a corner card. Phones scan or type it and land on companions/lobby/; the
   first phone in is the host. Picking a game switches that SAME room to the
   game (game + its starting shape) and opens the game's TV page with
   ?room=, and the phones follow the room's game, so nobody retypes.

   Who drives the picker:
     TV browser / Fire TV / LG  the remote (D-pad, OK, Back), as before.
     Cast / AirPlay             the host phone's lobby remote: it writes
                                lobby/key {k, n} and lobby/pick {id, n}.
                                Real key events still work if a receiver
                                gets them.
   Other ways in:
     ?room=CODE  show that room (a phone-made lobby this TV was paired to).
     go          a host phone paired this TV (Cast, AirPlay, or the code
                 typed on the TV): follow it to the phone's room.
     Enter code  the remote types a phone's room code: we write
                 rooms/{that}/tvAsk = our code, the host phone pairs us. */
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
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  var KEY_ROOM = "gn-tv-lobby";
  var START = {
    trivia: "tv.html", blockbuster: "tv.html", take5tv: "tv.html", words: "tv.html",
    quiz: "tv.html", pursuit: "tv.html", likely: "tv.html", fibhunt: "tv.html",
    wheel: "companions/wheel/tv.html", close: "companions/close/tv.html", charades: "companions/charades/tv.html", dialin: "companions/dialin/tv.html", doodle: "companions/doodle/tv.html", punchline: "companions/punchline/tv.html", priorities: "companions/priorities/tv.html", wtj: "companions/wtj/tv.html", ridgefire: "companions/ridgefire/tv.html", halls: "halls.html", dungeons: "companions/dungeons/tv.html", ringout: "companions/ringout/tv.html",
    roadtrip: "companions/roadtrip/tv.html",
    vault: "companions/vault/tv.html",
    blitz: "companions/blitz/tv.html",
    wagers: "companions/wagers/tv.html",
    mole: "companions/mole/tv.html",
    survey: "companions/survey/tv.html"
  };
  function triviaSeed(mode, pack) {
    return { phase: "locked", round: 1, trivia: { mode: mode, stage: "lobby", n: 0, attempt: 0, open: false, pts: 1, pack: pack } };
  }
  function roomGame(id) {
    if (id === "roadtrip") return "close";
    if (id === "quiz" || id === "pursuit" || id === "likely" || id === "fibhunt") return "trivia";
    return id;
  }
  /* Same starting shapes the game TV pages make for their own rooms. */
  function seed(id) {
    if (id === "trivia") return triviaSeed("buzz", "Movie Night");
    if (id === "quiz") return triviaSeed("answer", "Quiz");
    if (id === "pursuit") return triviaSeed("pursuit", "Pursuit");
    if (id === "likely") return triviaSeed("vote", "Most Likely To");
    if (id === "fibhunt") return triviaSeed("fib", "Fib Hunt");
    if (id === "blockbuster") return { phase: "locked", round: 1, blockbuster: { stage: "lobby" } };
    if (id === "take5tv") return { phase: "locked", round: 1, take5tv: { stage: "lobby" } };
    if (id === "words") return { phase: "locked", round: 1, words: { stage: "lobby" } };
    if (id === "wheel") return { wheel: { stage: "lobby" } };
    if (id === "close") return { close: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 8, tw: true } } };
    if (id === "charades") return { charades: { g: { stage: "lobby" }, cfg: { mode: "teams", secs: 60, rounds: 3, cats: "movies,actions,animals,people" } } };
    if (id === "dialin") return { dialin: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 6, mode: "ffa" } } };
    if (id === "doodle") return { doodle: { g: { stage: "lobby" } } };
    if (id === "punchline") return { punchline: { g: { stage: "lobby" } } };
    if (id === "priorities") return { priorities: { g: { stage: "lobby" }, cfg: { pack: "mix", laps: 1 } } };
    if (id === "ridgefire") return { ridgefire: { g: { stage: "lobby" } } };
    if (id === "wtj") return { wtj: { g: { stage: "lobby" }, cfg: { jews: 1, prompts: 2, turn: 45 } } };
    if (id === "halls") return { phase: "locked", round: 1, halls: { stage: "lobby" } };
    if (id === "dungeons") return { dungeons: { stage: "lobby" } };
    if (id === "ringout") return { ringout: { stage: "lobby", bots: 0 } };
    if (id === "mole") return { mole: { g: { stage: "lobby" }, cfg: { rounds: 3, clues: "typed", timer: 120, two: 1, bots: 0 } } };
    if (id === "survey") return { survey: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 3, mul: true, fm: true } } };
    if (id === "vault") return { vault: { stage: "lobby" } };
    if (id === "blitz") return { blitz: { stage: "lobby" } };
    if (id === "wagers") return { wagers: { stage: "lobby" } };
    /* Road Trip keeps game "close" (an allowed room value) and a kind
       flag inside close/g/s. Phones that open Close Enough hop over. */
    if (id === "roadtrip") return {
      close: {
        g: { stage: "lobby", s: '{"kind":"road","v":1,"ph":"wait","rounds":8,"id":0,"sc":{}}', a: 0 },
        cfg: { pack: "mix", rounds: 8, tw: true }
      }
    };
    return null;
  }
  function roadRoom(d) {
    try {
      var raw = d && d.close && d.close.g && d.close.g.s;
      if (typeof raw !== "string") return false;
      return JSON.parse(raw).kind === "road";
    } catch (e) { return false; }
  }

  function $(id) { return document.getElementById(id); }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(v) {
    if (window.GnPlayers && window.GnPlayers.normalizeCode) return window.GnPlayers.normalizeCode(v, window.GnPlayers.JOIN_ALPHABET);
    return String(v || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  }
  function esc(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function emu() {
    var h = location.hostname;
    if (h !== "localhost" && h !== "127.0.0.1") return false;
    try { if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1"); return sessionStorage.getItem("gn-emu") === "1"; } catch (e) { return param("emu") === "1"; }
  }
  var EMU = emu();
  var VIA = (function () { var v = param("via").toLowerCase(); return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : ""; })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function query() { var q = []; if (EMU) q.push("emu=1"); if (VIA) q.push("via=" + VIA); return q.join("&"); }
  function joinUrl(c) { return baseDir() + "companions/lobby/?room=" + c + (EMU ? "&emu=1" : ""); }

  var db = null, uid = "", offset = 0;
  var code = "", roomRef = null, room = null;
  var seenKey = -1, seenPick = -1, leaving = false, going = "";
  function now() { return Date.now() + offset; }
  function expired(d) { return d && typeof d.createdAt === "number" && d.createdAt < now() - TWELVE_HOURS; }
  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }

  /* ---------- corner card ---------- */
  var els = {};
  var qrFor = "";
  function drawQr(text) {
    if (qrFor === text || typeof window.qrcode !== "function") return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var n = qr.getModuleCount(), quiet = 2, total = n + quiet * 2, d = "";
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    els.qr.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" width="100%" height="100%" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#0b0a10"/></svg>';
    els.qr.setAttribute("data-url", text);
    qrFor = text;
  }
  var COLORS = ["#ff8a5b", "#7ad0ff", "#c9a6ff", "#ffd166", "#7be0a8", "#ff8fb1", "#9bb4ff", "#f4a261"];
  function people() {
    var out = [], p = (room && room.players) || {}, k;
    if (window.GnPlayers && window.GnPlayers.visible) return window.GnPlayers.visible(p, now());
    for (k in p) if (p.hasOwnProperty(k) && p[k] && p[k].name && p[k].name !== "Driver") out.push({ id: k, name: String(p[k].name), icon: p[k].icon || "", joined: p[k].joined || 0 });
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.id < b.id ? -1 : 1); });
    return out;
  }
  function paint() {
    if (!els.card) return;
    if (!code) {
      els.card.className = "pk-room";
      if (els.code) els.code.textContent = "Opening";
      return;
    }
    els.card.className = "pk-room";
    els.card.setAttribute("data-live", room ? "1" : "0");
    els.code.textContent = code;
    drawQr(joinUrl(code));
    var list = people(), html = "", i, max = Math.min(list.length, 8);
    for (i = 0; i < max; i++) {
      var me = list[i], host = room && room.hostId === me.id;
      html += '<li><button type="button" class="pk-who' + (host ? " is-host" : "") + '" data-pid="' + esc(me.id) + '"><i style="background:' + COLORS[i % COLORS.length] + '"></i><b>' + esc(me.name) + "</b></button></li>";
    }
    if (list.length > max) html += '<li class="pk-who pk-more"><b>+' + (list.length - max) + "</b></li>";
    els.who.innerHTML = html;
  }

  /* ---------- room ---------- */
  function randomCode() { var o = ""; for (var i = 0; i < 4; i++) o += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return o; }
  var preferCode = "";
  var creating = false;
  function create(tries) {
    tries = tries || 0;
    if (creating && tries === 0) return;
    creating = true;
    if (!code && els.code) els.code.textContent = "Opening";
    if (tries > 8) {
      creating = false;
      setTimeout(function () { create(0); }, 4000);
      return;
    }
    var next = (tries === 0 && preferCode) ? preferCode : randomCode();
    if (tries === 0) preferCode = "";
    db.ref("rooms/" + next).transaction(function (cur) {
      if (cur !== null) return undefined;
      var born = { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: "lobby", lobby: { stage: "lobby" } };
      if (window.GnHouse) born.house = window.GnHouse.forRoom();
      return born;
    }, function (err, ok) {
      if (err || !ok) {
        var wait = window.GnPlayers && window.GnPlayers.retryWait ? window.GnPlayers.retryWait(tries) : 400;
        setTimeout(function () { creating = false; create(tries + 1); }, wait);
        return;
      }
      creating = false;
      store(KEY_ROOM, next);
      if (window.GnLife) { window.GnLife.tvTrack(next); window.GnLife.tvSweep(db, uid, next); }
      callPhonesOver(next);
      watch(next);
    }, false);
  }
  /* Copy hostId and seats onto the new lobby so the host badge cannot
     jump to whichever phone reconnects first. */
  function adoptPrevRoom(prev, next, done) {
    db.ref("rooms/" + prev).once("value", function (s) {
      var old = s.val() || {};
      var patch = {};
      var players = {}, k, row;
      if (typeof old.hostId === "string" && old.hostId) patch.hostId = old.hostId;
      if (old.house) patch.house = old.house;
      if (old.players) {
        for (k in old.players) {
          if (!old.players.hasOwnProperty(k)) continue;
          row = old.players[k];
          if (!row || !row.name || row.name === "Driver") continue;
          /* Departed players stay off the new room. Offline more than about
             2 minutes, or stale last-seen, is skipped. */
          if (window.GnPlayers && window.GnPlayers.listed && !window.GnPlayers.listed(row, now())) continue;
          if (row.on === false && typeof row.offAt === "number" && now() - row.offAt > 120000) continue;
          /* Presence fields can only be written by that phone. Copy the seat, not on/offAt. */
          players[k] = { name: row.name };
          if (typeof row.score === "number") players[k].score = row.score;
          if (typeof row.joined === "number") players[k].joined = row.joined;
          if (typeof row.av === "number") players[k].av = row.av;
          if (typeof row.cls === "number") players[k].cls = row.cls;
          if (typeof row.icon === "string") players[k].icon = row.icon;
        }
        patch.players = players;
      }
      var finish = function () {
        db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: "lobby" }).catch(function () {});
        if (done) done();
      };
      if (!patch.hostId && !patch.players) { finish(); return; }
      db.ref("rooms/" + next).update(patch).then(finish, finish);
    }, function () {
      db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: "lobby" }).catch(function () {});
      if (done) done();
    });
  }
  /* The TV came back from a game: phones in that ended room follow here. */
  var skipAdopt = false;
  function callPhonesOver(next) {
    var prev = "";
    var fromUrl = "";
    if (skipAdopt) { skipAdopt = false; return; }
    try { prev = sessionStorage.getItem("gn-tv-prev") || ""; sessionStorage.removeItem("gn-tv-prev"); } catch (e) {}
    fromUrl = normalizeCode(param("room") || param("code"));
    if (!/^[A-Z]{4}$/.test(prev) && fromUrl.length === 4) prev = fromUrl;
    if (/^[A-Z]{4}$/.test(prev) && prev !== next) adoptPrevRoom(prev, next);
  }
  function stripRoomUrl() {
    try { history.replaceState(null, "", location.pathname + (query() ? "?" + query() : "")); } catch (e) {}
  }
  function newRoom(ask) {
    if (ask && !window.confirm("Start a new room? The current code will close.")) return;
    var prev = code || normalizeCode(load(KEY_ROOM) || param("room") || param("code"));
    skipAdopt = true;
    preferCode = "";
    store(KEY_ROOM, null);
    stripRoomUrl();
    if (roomRef) { roomRef.off(); roomRef = null; }
    room = null;
    code = "";
    paint();
    if (db && prev && prev.length === 4) {
      db.ref("rooms/" + prev + "/life").update({
        closed: firebase.database.ServerValue.TIMESTAMP,
        why: "new",
        pause: null
      }).catch(function () {});
    }
    creating = false;
    create(0);
  }
  function alive(d) { return d && d.tvId === uid && d.game === "lobby" && !expired(d) && !(d.life && d.life.closed); }
  function openOwn() {
    var last = normalizeCode(load(KEY_ROOM));
    if (last.length !== 4) { create(0); return; }
    db.ref("rooms/" + last).once("value", function (s) {
      if (alive(s.val())) { if (window.GnLife) { window.GnLife.tvTrack(last); window.GnLife.tvSweep(db, uid, last); } callPhonesOver(last); watch(last); } else create(0);
    }, function () { create(0); });
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    seenKey = -1;
    seenPick = -1;
    try { history.replaceState(null, "", location.pathname + "?room=" + code + (query() ? "&" + query() : "")); } catch (e) {}
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      var d = snap.val();
      if (!d || expired(d) || (d.life && d.life.closed) || d.tvId !== uid) {
        if (code !== next) return;
        roomRef.off(); roomRef = null; room = null;
        /* Keep the last code on screen until a new room is ready. */
        create(0);
        return;
      }
      if (window.GnPlaylist && window.GnPlaylist.recoverTransition &&
          window.GnPlaylist.recoverTransition(d, code, uid,
            function (patch) { return db.ref("rooms/" + next).update(patch); },
            function () { if (code === next && roomRef) watch(next); })) return;
      if (followGo(d)) return;
      if (d.game !== "lobby") { routeGame(d.game, d, code); return; }
      room = d;
      if (window.GnHouse) {
        window.GnHouse.onRoom(d);
        if (!d.house) db.ref("rooms/" + code + "/house").set(window.GnHouse.forRoom()).catch(function () {});
      }
      var L = d.lobby || {};
      if (L.key && typeof L.key.n === "number") {
        if (seenKey === -1) seenKey = L.key.n;
        else if (L.key.n !== seenKey) { seenKey = L.key.n; if (api()) api().key(L.key.k); }
      } else if (seenKey === -1) seenKey = 0;
      if (L.pick && typeof L.pick.n === "number") {
        if (seenPick === -1) seenPick = L.pick.n;
        else if (L.pick.n !== seenPick) { seenPick = L.pick.n; if (api()) api().play(L.pick.id); }
      } else if (seenPick === -1) seenPick = 0;
      paint();
      tellShell();
      if (L.stage === "endnight" && window.GNRecap && window.GNRecap.requestEnd) {
        window.GNRecap.requestEnd();
      }
      if (window.GNNight && window.GNNight.publish) window.GNNight.publish(db, code);
      if (window.GnPlaylist && window.GnPlaylist.sync) {
        window.GnPlaylist.sync(d, { side: "tv", code: code, uid: uid, game: "lobby", over: false, isHost: false, now: now });
      }
    }, function () {});
  }
  function api() { return window.GnPicker || null; }

  /* A phone paired this TV to its room. */
  function followGo(d) {
    var next = d && d.go;
    if (!next || !/^[A-Z]{4}$/.test(next) || next === code || going === next) return false;
    going = next;
    db.ref("rooms/" + next).once("value", function (s) {
      var t = s.val();
      going = "";
      db.ref("rooms/" + code + "/go").remove().catch(function () {});
      if (!t || t.tvId !== uid || expired(t) || (t.life && t.life.closed)) return;
      asked(""); if (closeEnter()) hush();
      if (t.game === "lobby") { watch(next); return; }
      if (START[t.game] || roadRoom(t)) routeGame(t.game, t, next);
    }, function () { going = ""; });
    return true;
  }
  function routeGame(game, data, roomCode) {
    if (game === "close" && roadRoom(data)) { go("companions/roadtrip/tv.html", roomCode); return; }
    if (game === "roadtrip") { go(START.roadtrip, roomCode); return; }
    if (START[game]) go(START[game], roomCode);
    else if (game === "trivia") go("tv.html", roomCode);
  }
  function go(page, roomCode) {
    if (leaving) return;
    leaving = true;
    if (roomRef) roomRef.off();
    var q = query();
    location.replace(baseDir() + page + "?room=" + roomCode + (q ? "&" + q : ""));
  }
  function toGame(game) { routeGame(game, room, code); }

  /* OK on a game: this room becomes that game, same code.
     Road Trip writes game "close" so the rules stay as they are. */
  function start(id) {
    if (!roomRef || !room || !START[id] || leaving) return false;
    var patch = seed(id);
    if (!patch) return false;
    patch.game = roomGame(id);
    patch.lobby = null;
    if (room && room.playlist) patch.playlist = null;
    roomRef.update(patch).then(function () { routeGame(id, patch, code); }, function () { leaving = false; });
    return true;
  }

  /* ---------- the TV types a phone's code ---------- */
  var askTimer = 0;
  function sayCode(text) {
    if (els.msg) els.msg.textContent = text || "";
  }
  function asked(state) {
    if (!els.enter) return;
    clearTimeout(askTimer);
    els.enter.className = "pk-enter" + (state ? " is-" + state : "");
    if (state === "bad") {
      sayCode("No room with that code");
      askTimer = setTimeout(function () {
        if (els.enter) els.enter.className = "pk-enter";
      }, 2500);
      return;
    }
    if (state !== "wait") sayCode("");
  }
  function ask(value) {
    var c = normalizeCode(value);
    if (c.length !== 4 || !code || !db) { asked("bad"); return; }
    if (c === code) { asked(""); closeEnter(); return; }
    asked("wait");
    db.ref("rooms/" + c).once("value", function (s) {
      var t = s.val();
      if (!t || expired(t) || (t.life && t.life.closed)) { asked("bad"); return; }
      if (t.tvId === uid) { closeEnter(); if (t.game === "lobby") watch(c); else routeGame(t.game, t, c); return; }
      db.ref("rooms/" + c + "/tvAsk").set(code).then(function () {
        askTimer = setTimeout(function () { asked("bad"); }, 15000);
      }, function () { asked("bad"); });
    }, function () { asked("bad"); });
  }
  function openEnter() {
    if (!els.enter) return;
    els.enter.hidden = false;
    els.input.value = "";
    asked("");
    try { els.input.focus(); } catch (e) {}
  }
  /* Typing the 4th letter already joins; an OK pressed right after that
     shouldn't reopen the entry or start a game. */
  var hushUntil = 0;
  function hush() { hushUntil = Date.now() + 1200; }
  function closeEnter() {
    if (!els.enter || els.enter.hidden) return false;
    els.enter.hidden = true;
    asked("");
    if (api()) api().refocus();
    return true;
  }

  var shellSent = "";
  function tellShell() {
    if (!BRIDGE || !code) return;
    if (shellSent === code) return;
    shellSent = code;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: "lobby", stage: "lobby", via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { shellSent = ""; tellShell(); });

  function boot() {
    els.card = $("pk-room"); els.code = $("pk-room-code"); els.qr = $("pk-room-qr"); els.who = $("pk-room-who");
    els.enter = $("pk-enter"); els.input = $("pk-enter-code"); els.msg = $("pk-enter-msg");
    if (NOINPUT) document.body.className += " is-noinput";
    if (els.enter) {
      els.enter.addEventListener("submit", function (e) { e.preventDefault(); ask(els.input.value); });
      els.input.addEventListener("input", function () {
        var v = normalizeCode(els.input.value);
        if (v !== els.input.value) els.input.value = v;
        if (v.length < 4) sayCode("");
        if (v.length === 4) ask(v);
      });
      els.input.addEventListener("keydown", function (e) {
        var k = e.key || "", kc = e.keyCode;
        if (k === "Escape" || k === "GoBack" || kc === 27 || kc === 10009 || kc === 461 || (kc === 8 && !els.input.value)) { e.preventDefault(); e.stopPropagation(); closeEnter(); }
        else e.stopPropagation();
      });
    }
    code = normalizeCode(window.__gnEarlyCode || param("room") || param("code") || load(KEY_ROOM));
    preferCode = code;
    paint();
    if (els.card && code) els.card.setAttribute("data-live", "0");
    if (els.who) {
      els.who.addEventListener("click", function (ev) {
        var b = ev.target;
        while (b && b !== els.who && !(b.getAttribute && b.getAttribute("data-pid"))) b = b.parentNode;
        if (!b || b === els.who) return;
        var pid = b.getAttribute("data-pid") || "";
        var row = room && room.players && room.players[pid];
        var name = row && row.name ? String(row.name) : "this player";
        if (!pid || !window.confirm("Remove " + name + " from the room?")) return;
        if (window.GnHouse && window.GnHouse.kickPid) window.GnHouse.kickPid(pid);
        else if (db && code) db.ref("rooms/" + code + "/players/" + pid).remove();
      });
    }
    if (window.GnHouse) {
      window.GnHouse.attachTv({
        room: function () { return room; },
        refocus: function () { if (window.GnPicker) window.GnPicker.refocus(); },
        save: function (next) {
          if (!db || !code) return Promise.reject();
          return db.ref("rooms/" + code + "/house").update(next || {});
        },
        savePatch: function (part) {
          if (!db || !code) return Promise.reject();
          return db.ref("rooms/" + code + "/house").update(part || {});
        },
        drop: function (pid) {
          if (!db || !code) return Promise.reject();
          return db.ref("rooms/" + code + "/players/" + pid).remove();
        }
      });
    }
    if (!window.firebase) return;
    var app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) { auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true }); db.useEmulator("127.0.0.1", 9000); }
    db.ref(".info/serverTimeOffset").on("value", function (s) { var v = s.val(); offset = typeof v === "number" ? v : 0; });
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (param("new") === "1") { newRoom(false); return; }
      var first = normalizeCode(param("room") || param("code"));
      if (first.length === 4) {
        db.ref("rooms/" + first).once("value", function (s) {
          var t = s.val();
          if (t && t.tvId === uid && !expired(t) && !(t.life && t.life.closed)) {
            if (t.game === "lobby") watch(first);
            else if (START[t.game] || roadRoom(t)) routeGame(t.game, t, first);
            else openOwn();
          } else openOwn();
        }, openOwn);
      } else openOwn();
    });
    function signIn(attempt) {
      auth.signInAnonymously().catch(function (err) {
        if (started) return;
        var P = window.GnPlayers;
        if (P && P.shouldRetry && P.shouldRetry(attempt, 5, err || { message: "network" })) {
          setTimeout(function () { signIn(attempt + 1); }, P.retryWait(attempt));
          return;
        }
        if (els.code) els.code.textContent = "Offline";
      });
    }
    signIn(0);
    setInterval(function () { if (room) paint(); }, 15000);
  }

  window.GnTvLobby = {
    start: start,
    ready: function () { return !!(roomRef && room); },
    code: function () { return code; },
    openEnter: openEnter,
    closeEnter: closeEnter,
    entering: function () { return !!(els.enter && !els.enter.hidden) || Date.now() < hushUntil; },
    noInput: NOINPUT,
    db: function () { return db; },
    setStage: function (v) { if (roomRef) roomRef.child("lobby/stage").set(v).catch(function () {}); },
    newRoom: newRoom,
    closeNight: function () {
      var prev = code;
      if (!db || !prev) return;
      if (window.GnLife && window.GnLife.tvLeft) window.GnLife.tvLeft(prev);
      db.ref("rooms/" + prev + "/life").update({
        closed: firebase.database.ServerValue.TIMESTAMP,
        why: "done",
        pause: null
      }).catch(function () {});
    }
  };
  boot();
})();
