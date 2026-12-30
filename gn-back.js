/* Host phone: send a TV room back to the game menu.
   ES5. Phone game pages load this file. The TV is unchanged: game pages
   already route to tv-picker.html when rooms/{code}/game is "lobby", and
   phones already hop to companions/lobby/.

   Shown only when this phone is rooms/{code}/hostId and the room has a
   tvId. Tapping "Back to game menu" opens a full-screen confirm. The
   room is written only after "End game". */
(function () {
  "use strict";
  if (window.GnBack) return;

  var ALLOW = {
    trivia: 1, wheel: 1, close: 1, survey: 1, charades: 1, dialin: 1,
    doodle: 1, punchline: 1, priorities: 1, wtj: 1, ridgefire: 1,
    blockbuster: 1, take5tv: 1, words: 1, roadtrip: 1
  };
  var room = null;
  var uid = "";
  var code = "";
  var watching = "";
  var writing = false;
  var asked = false;
  var bar = null;
  var layer = null;
  var keepBtn = null;
  var writeFn = null;
  var modCtx = null;
  var styled = false;
  var bootTries = 0;
  var booting = false;

  function companion() {
    try { return (document.body && document.body.getAttribute("data-companion")) || ""; }
    catch (e) { return ""; }
  }
  function isTv() {
    try {
      if (document.body && /(^|\s)tv(\s|$)/.test(document.body.className || "")) return true;
      return /\/tv(-picker)?\.html$/i.test(location.pathname || "");
    } catch (e) { return false; }
  }
  function allowed() {
    var id = companion();
    return !!(id && ALLOW[id] && !isTv());
  }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search || "");
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  function roomCode() {
    var c = String(param("room") || param("code") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    return c.length === 4 ? c : "";
  }
  function emuOn() {
    try {
      var h = location.hostname;
      if (h !== "localhost" && h !== "127.0.0.1") return false;
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) { return param("emu") === "1"; }
  }
  function isHost() {
    return !!(room && uid && room.hostId === uid);
  }
  function inTvGame() {
    return !!(room && room.tvId && room.game && room.game !== "lobby" && !(room.life && room.life.closed));
  }
  function shouldShow() {
    return allowed() && isHost() && inTvGame();
  }
  function lobbyPatch() {
    /* Same shape the TV picker already watches: game "lobby" on this
       code, with players, seats, hostId, and tvId left in place. Game
       subtrees stay; the next pick overwrites them, matching how the TV
       already starts a game. Child validate rules reject deleting many
       of those nodes, so this write stays to fields the host may set. */
    var patch = { game: "lobby", lobby: { stage: "lobby" } };
    if (room && room.life && room.life.pause) patch["life/pause"] = null;
    if (room && room.playlist && room.playlist.active) patch.playlist = null;
    return patch;
  }
  function rootHref(file) {
    var scripts = document.getElementsByTagName("script");
    var i, src, clean;
    for (i = 0; i < scripts.length; i++) {
      src = scripts[i].getAttribute("src") || "";
      clean = src.split("?")[0];
      if (/gn-back\.js$/.test(clean) || /gn-life\.js$/.test(clean)) {
        return clean.replace(/[^\/]+$/, file);
      }
    }
    return "../../" + file;
  }

  function style() {
    var el;
    if (styled) return;
    styled = true;
    el = document.createElement("style");
    el.id = "gn-back-css";
    el.appendChild(document.createTextNode(
      ".gnb-bar{display:flex;justify-content:center;padding:8px 12px 0;}" +
      ".gnb-open{min-height:44px;padding:8px 14px;border-radius:12px;border:1px solid var(--line);" +
      "background:var(--surface);color:var(--ink);font:700 15px/1.2 var(--display),sans-serif;" +
      "letter-spacing:0.04em;cursor:pointer;}" +
      ".gnb-open:focus{outline:2px solid var(--focus);outline-offset:2px;}" +
      ".gnb-layer{position:fixed;inset:0;z-index:80;display:flex;align-items:stretch;justify-content:center;" +
      "background:var(--bg);color:var(--ink);padding:max(20px,env(safe-area-inset-top)) 18px max(20px,env(safe-area-inset-bottom));}" +
      ".gnb-card{margin:auto;width:min(420px,100%);display:flex;flex-direction:column;gap:14px;}" +
      ".gnb-card h2{margin:0;font:800 26px/1.2 var(--display),sans-serif;color:var(--title);}" +
      ".gnb-card p{margin:0;font:500 17px/1.4 var(--body),sans-serif;color:var(--ink);}" +
      ".gnb-card .btn{min-height:52px;width:100%;font-size:18px;}" +
      ".gnb-err{color:var(--danger-hi);min-height:1.2em;}"
    ));
    (document.head || document.documentElement).appendChild(el);
  }

  function hideBar() {
    if (bar) bar.hidden = true;
  }
  function showBar() {
    var header, main;
    style();
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "gnb-bar";
      bar.innerHTML = '<button type="button" class="gnb-open" id="gn-back-open">Back to game menu</button>';
      header = document.querySelector("header.game-bar");
      main = document.querySelector("main");
      if (header && header.parentNode) header.parentNode.insertBefore(bar, header.nextSibling);
      else if (main && main.parentNode) main.parentNode.insertBefore(bar, main);
      else document.body.appendChild(bar);
      bar.querySelector("button").addEventListener("click", ask);
    }
    bar.hidden = !shouldShow();
  }

  function hideAsk() {
    asked = false;
    if (layer) layer.hidden = true;
  }
  function ask() {
    if (!shouldShow() || writing) return;
    style();
    asked = true;
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "gnb-layer";
      layer.setAttribute("role", "dialog");
      layer.setAttribute("aria-modal", "true");
      layer.setAttribute("aria-labelledby", "gnb-title");
      layer.innerHTML =
        '<div class="gnb-card">' +
        '<h2 id="gnb-title">End this game for everyone?</h2>' +
        "<p>Everyone goes back to the game menu. Scores from this game will be lost.</p>" +
        '<p class="gnb-err" id="gnb-err" role="alert"></p>' +
        '<button type="button" class="btn btn-gold" id="gnb-keep">Keep playing</button>' +
        '<button type="button" class="btn btn-danger" id="gnb-end">End game</button>' +
        "</div>";
      document.body.appendChild(layer);
      keepBtn = layer.querySelector("#gnb-keep");
      keepBtn.addEventListener("click", keep);
      layer.querySelector("#gnb-end").addEventListener("click", endGame);
    }
    var plActive = !!(room && room.playlist && room.playlist.active);
    var titleEl = layer.querySelector("#gnb-title");
    if (titleEl) titleEl.textContent = plActive ? "End this game and stop the playlist?" : "End this game for everyone?";
    layer.hidden = false;
    layer.querySelector("#gnb-err").textContent = "";
    try { keepBtn.focus(); } catch (e) {}
  }
  function keep() {
    hideAsk();
  }
  function setErr(text) {
    var el = layer && layer.querySelector("#gnb-err");
    if (el) el.textContent = text || "";
  }
  function applyLocal(patch) {
    var k;
    if (!room) room = {};
    for (k in patch) {
      if (!patch.hasOwnProperty(k)) continue;
      if (k.indexOf("/") !== -1) continue;
      if (patch[k] == null) delete room[k];
      else room[k] = patch[k];
    }
  }
  function doWrite(patch) {
    if (writeFn) return Promise.resolve(writeFn(patch));
    return Promise.reject(new Error("no write"));
  }
  function endGame() {
    var patch;
    if (!asked || writing) return;
    if (!shouldShow()) { hideAsk(); return; }
    writing = true;
    patch = lobbyPatch();
    return doWrite(patch).then(function () {
      applyLocal(patch);
      writing = false;
      hideAsk();
      hideBar();
    }, function () {
      writing = false;
      setErr("Could not reach the room. Try again.");
    });
  }

  function paint() {
    if (!allowed()) { hideBar(); hideAsk(); return; }
    showBar();
    if (!shouldShow()) hideAsk();
  }

  function onRoom(data) {
    room = data || null;
    paint();
  }

  function watchCompat() {
    var db, auth;
    if (!window.firebase || !firebase.apps) return false;
    try {
      if (!firebase.apps.length) return false;
      db = firebase.database();
      auth = firebase.auth();
    } catch (e) { return false; }
    auth.onAuthStateChanged(function (user) {
      uid = user && user.uid ? user.uid : "";
      paint();
    });
    code = roomCode();
    if (!code || watching === code) return true;
    watching = code;
    writeFn = function (patch) { return db.ref("rooms/" + code).update(patch); };
    db.ref("rooms/" + code).on("value", function (snap) { onRoom(snap.val()); });
    return true;
  }

  function watchModular() {
    var authUrl = rootHref("auth.js");
    var dbUrl = "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
    return import(authUrl).then(function (mod) {
      return import(dbUrl).then(function (rdb) {
        return mod.ensureUser().then(function (user) {
          uid = (user && user.uid) || (mod.auth.currentUser && mod.auth.currentUser.uid) || "";
          code = roomCode();
          if (!code) { paint(); return; }
          watching = code;
          modCtx = { db: mod.db, rdb: rdb };
          writeFn = function (patch) { return rdb.update(rdb.ref(mod.db, "rooms/" + code), patch); };
          rdb.onValue(rdb.ref(mod.db, "rooms/" + code), function (snap) { onRoom(snap.val()); });
          paint();
        });
      });
    });
  }

  function boot() {
    if (!allowed() || booting) return;
    if (watchCompat()) return;
    booting = true;
    watchModular().then(function () {
      booting = false;
    }, function () {
      booting = false;
      bootTries += 1;
      if (bootTries < 8) setTimeout(boot, 400);
    });
  }

  function tickCode() {
    var next = roomCode();
    if (next && next !== watching && allowed()) {
      watching = "";
      boot();
    }
    paint();
  }

  window.GnBack = {
    lobbyPatch: lobbyPatch,
    shouldShow: shouldShow,
    ask: ask,
    keep: keep,
    endGame: endGame,
    paint: paint,
    configure: function (opts) {
      opts = opts || {};
      if (opts.uid) uid = opts.uid;
      if (opts.room) room = opts.room;
      if (opts.code) code = opts.code;
      if (opts.write) writeFn = opts.write;
      paint();
    },
    txPlaylist: function (roomId, reducer, onDone) {
      if (!modCtx || !modCtx.rdb || !modCtx.rdb.runTransaction || !roomId) return false;
      modCtx.rdb.runTransaction(modCtx.rdb.ref(modCtx.db, "rooms/" + roomId + "/playlist"), function (cur) {
        return reducer(cur);
      }).then(function (res) {
        if (res && res.committed && onDone) onDone(res.snapshot ? res.snapshot.val() : null);
      }, function () {});
      return true;
    },
    asked: function () { return asked; },
    writing: function () { return writing; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  setInterval(tickCode, 700);
})();
