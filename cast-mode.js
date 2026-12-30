/* Cast mode (iPhone app). ES5 on purpose, loaded by index.html, menu.html and
   companions/lobby/ (classic scripts).

   Only inside the iPhone app (gn-bridge.js sees the "gn" message handler):
   - the home TV button is hidden and a Cast button takes its place;
   - tapping Cast asks the shell to show its Cast / AirPlay sheet ("cast-open");
   - the shell reports the TV: "cast-state" { on: "1"|"0", via, code }, where
     code is the TV picker's own lobby room. The page asks for it on load
     ("cast-state-please"), since a new page misses earlier reports.
   While a TV is on, this phone joins that TV lobby room by itself (as a
   player, and takes the host seat if nobody holds it). Picking a game then
   writes lobby/pick {id, n}; the TV picker starts that game in the same room
   (tv-lobby.js), and the phone follows room.game to the game's controller.
   Outside the app nothing changes. ?castsim=1 on localhost pretends to be the
   app and takes cast-state from window.__gnCastSim (tests and shots only). */
(function () {
  "use strict";
  var KEY = "gn-cast";
  var TV_GAMES = ["trivia", "blockbuster", "take5tv", "vault", "blitz", "wagers", "words", "wheel", "close", "survey", "charades", "dialin", "doodle", "punchline", "priorities", "wtj", "ridgefire", "halls", "dungeons", "ringout"];
  /* Games that lean on a shared screen. Without a TV they stay playable but
     sit in a "Best with a TV" group on the app's home. */
  var BEST_TV = ["trivia", "roadtrip", "quiz", "pursuit", "likely", "fibhunt", "doodle", "punchline", "priorities", "wtj", "ridgefire", "charades", "vault", "blitz", "wagers", "dungeons", "ringout"];
  var bridge = window.GNBridge || null;
  var SELF = document.currentScript ? document.currentScript.src : location.href;

  function local() { var h = location.hostname; return h === "localhost" || h === "127.0.0.1"; }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search || "");
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  var sim = local() && param("castsim") === "1";
  function inApp() {
    if (sim) return true;
    try { return !!bridge && bridge.shell() === "ios"; } catch (e) { return false; }
  }
  var APP = inApp();

  function norm(v) { return String(v || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function read() {
    try {
      var d = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (d && typeof d === "object") return { on: !!d.on, via: String(d.via || ""), code: norm(d.code) };
    } catch (e) {}
    return { on: false, via: "", code: "" };
  }
  function write(s) { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  var state = read();
  var listeners = [];
  function emit() { for (var i = 0; i < listeners.length; i++) { try { listeners[i](state); } catch (e) {} } }

  function setState(next) {
    var s = { on: !!next.on, via: String(next.via || ""), code: norm(next.code) };
    if (!s.on) { s.via = ""; s.code = ""; }
    var same = s.on === state.on && s.via === state.via && s.code === state.code;
    state = s;
    write(s);
    if (!same) emit();
    paintButtons();
    syncRoom();
  }

  /* ---------- the room on the TV ---------- */
  var room = null;          /* latest TV lobby room data */
  var roomCode = "";        /* code we're joined to */
  var uid = "";
  var fb = null;            /* { db, ref, ... } once Firebase is loaded */
  var stopWatch = null;
  var pendingPick = "";
  var following = "";

  function loadFirebase() {
    if (fb) return Promise.resolve(fb);
    return Promise.all([import("./auth.js"), import("https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js")]).then(function (mods) {
      var a = mods[0], d = mods[1];
      fb = { db: a.db, auth: a.auth, ensureUser: a.ensureUser, displayName: a.displayName, cleanName: a.cleanName, iconField: a.iconField,
        ref: d.ref, get: d.get, set: d.set, update: d.update, onValue: d.onValue, runTransaction: d.runTransaction, serverTimestamp: d.serverTimestamp };
      return fb;
    });
  }

  function page() { return (document.body && document.body.getAttribute("data-cast-page")) || ""; }

  function myName() {
    var name = "";
    try { name = (fb && fb.cleanName(fb.displayName() || "")) || ""; } catch (e) {}
    if (!name) { try { name = String(localStorage.getItem("gn-display-name") || "").replace(/^\s+|\s+$/g, "").slice(0, 16); } catch (e2) {} }
    if (!name && room && uid && room.players && room.players[uid] && room.players[uid].name) name = String(room.players[uid].name);
    return name;
  }

  function joinUrl(game, code) {
    var root = new URL("./", SELF).pathname;
    var u = root + "companions/" + game + "/index.html?room=" + code;
    var name = myName();
    if (name) u += "&name=" + encodeURIComponent(name);
    if (param("emu") === "1") u += "&emu=1";
    if (sim) u += "&castsim=1";
    return u;
  }

  /* Home and the game menu: the person walked back on purpose. Stay there
     until they pick a game. Auto-following would bounce them back into the
     game the TV is still showing. */
  function onMenuPage() {
    var p = page();
    return p === "home" || p === "menu";
  }
  var parked = onMenuPage();

  function follow(game) {
    if (parked || following || TV_GAMES.indexOf(game) === -1) return;
    following = game;
    location.replace(joinUrl(game, roomCode));
  }

  var returning = false;
  function returnToLobby() {
    if (returning || !fb || !roomCode || !isHost()) return;
    if (!room || room.game === "lobby") return;
    if (room.life && room.life.closed) return;
    returning = true;
    fb.update(fb.ref(fb.db, "rooms/" + roomCode), { game: "lobby", lobby: { stage: "lobby" } }).then(function () {
      returning = false;
    }, function () { returning = false; });
  }

  function claimHost(data) {
    if (!fb || !data || !uid) return;
    if (typeof data.hostId === "string" && data.hostId) return;
    if (!data.players || !data.players[uid]) return;
    fb.runTransaction(fb.ref(fb.db, "rooms/" + roomCode + "/hostId"), function (cur) {
      return cur === null ? uid : cur;
    }, { applyLocally: false }).catch(function () {});
  }

  var joined = false;
  function joinMe(data) {
    if (joined || !fb || !uid) return;
    joined = true;
    var name = "";
    try { name = fb.cleanName(fb.displayName() || localStorage.getItem("gn-display-name") || ""); } catch (e) {}
    if (!name) name = "Host";
    var prev = data && data.players && data.players[uid];
    var mine = { name: (prev && prev.name) || name };
    if (prev && typeof prev.joined === "number") mine.joined = prev.joined; else mine.joined = fb.serverTimestamp();
    var icon = fb.iconField();
    for (var k in icon) if (icon.hasOwnProperty(k)) mine[k] = icon[k];
    fb.set(fb.ref(fb.db, "rooms/" + roomCode + "/players/" + uid), mine).catch(function () { joined = false; });
  }

  function unwatch() {
    if (stopWatch) { try { stopWatch(); } catch (e) {} }
    stopWatch = null;
    room = null;
    roomCode = "";
    joined = false;
  }

  function syncRoom() {
    if (!APP) return;
    var want = state.on ? state.code : "";
    if (want === roomCode) return;
    unwatch();
    if (want.length !== 4) return;
    roomCode = want;
    var code = want;
    loadFirebase().then(function (f) {
      return f.ensureUser().catch(function () {}).then(function () { return f; });
    }).then(function (f) {
      if (roomCode !== code) return;
      uid = f.auth.currentUser ? f.auth.currentUser.uid : "";
      var r = f.ref(f.db, "rooms/" + code);
      stopWatch = f.onValue(r, function (snap) {
        if (roomCode !== code) return;
        var d = snap.val();
        if (!d || (d.life && d.life.closed)) { room = null; return; }
        room = d;
        if (d.game && d.game !== "lobby") {
          if (parked) { returnToLobby(); return; }
          /* The lobby page follows room.game itself. */
          if (page() !== "lobby") follow(d.game);
          return;
        }
        if (!d.players || !d.players[uid]) { joinMe(d); return; }
        claimHost(d);
        if (pendingPick && d.hostId === uid) { var p = pendingPick; pendingPick = ""; pick(p); }
      });
    }).catch(function () {});
  }

  function isHost() { return !!(room && uid && room.hostId === uid); }

  /* Ask the TV to start game id in its lobby room. */
  function pick(id) {
    parked = false;
    if (TV_GAMES.indexOf(id) === -1 || !roomCode) return false;
    if (!room || room.game !== "lobby") { pendingPick = id; return true; }
    if (!isHost()) {
      if (!room.hostId) { pendingPick = id; claimHost(room); return true; }
      return false;
    }
    var n = Date.now();
    fb.set(fb.ref(fb.db, "rooms/" + roomCode + "/lobby/pick"), { id: id, n: n }).catch(function () {});
    return true;
  }

  function active() { return APP && state.on && state.code.length === 4; }

  /* ---------- buttons on the home ---------- */
  var CAST_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M1 18v3h3a3 3 0 0 0-3-3zm0-4v2a5 5 0 0 1 5 5h2a7 7 0 0 0-7-7zm0-4v2a9 9 0 0 1 9 9h2c0-6.08-4.93-11-11-11zm20-7H3a2 2 0 0 0-2 2v3h2V5h18v14h-7v2h7a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z"/></svg>';

  function openSheet() {
    if (sim) { window.__gnCastOpen = (window.__gnCastOpen || 0) + 1; return; }
    try { bridge.send("cast-open", {}); } catch (e) {}
  }

  function paintButtons() {
    if (!APP) return;
    var tv = document.getElementById("hub-tv");
    if (tv) tv.hidden = true;
    var btn = document.getElementById("hub-cast");
    if (!btn && tv && tv.parentNode) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.id = "hub-cast";
      btn.className = "hub-tv hub-cast";
      btn.innerHTML = CAST_ICON;
      btn.addEventListener("click", openSheet);
      tv.parentNode.insertBefore(btn, tv);
    }
    if (btn) {
      var on = state.on;
      btn.className = "hub-tv hub-cast" + (on ? " is-on" : "");
      btn.setAttribute("aria-label", on ? "Casting. Cast and AirPlay options" : "Cast or AirPlay to a TV");
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  /* ---------- bridge ---------- */
  if (bridge) {
    bridge.on("cast-state", function (m) {
      setState({ on: String(m.on) === "1" || m.on === true, via: m.via, code: m.code });
    });
  }
  window.addEventListener("__gnCastSim", function (ev) { if (sim) setState(ev.detail || {}); });

  function askShell() {
    if (!APP) return;
    if (sim) { if (window.__gnCastSim) setState(window.__gnCastSim); return; }
    try { bridge.send("cast-state-please", {}); } catch (e) {}
  }

  window.GnCastMode = {
    inApp: function () { return APP; },
    active: active,
    state: function () { return { on: state.on, via: state.via, code: state.code }; },
    pick: pick,
    bestWithTv: function (id) { return BEST_TV.indexOf(id) !== -1; },
    on: function (fn) { if (typeof fn === "function") listeners.push(fn); },
    openSheet: openSheet
  };

  function boot() {
    parked = onMenuPage();
    if (APP) document.documentElement.className += " gn-app";
    paintButtons();
    askShell();
    syncRoom();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  window.addEventListener("pageshow", function (ev) { if (ev.persisted) askShell(); });
})();
