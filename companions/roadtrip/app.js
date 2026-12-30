/* Road Trip phone. Answers go to close/in/{uid} on a room whose game
   stays "close". One passenger can also answer for the driver: a second
   signed-in seat named Driver, same paths, no new rules. */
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
  var E = window.RoadEngine;
  var db = null, uid = "", offset = 0, code = "", room = null, unwatch = null;
  var driverUid = "", driverDb = null, tickBusy = false, sawLink = false;
  var driverWanted = null; /* null: follow the driver answer; true/false: the player's own choice */
  var NAME_KEY = "gn-road-name";

  function $(id) { return document.getElementById(id); }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  function emu() {
    var h = location.hostname;
    if (h !== "localhost" && h !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) { return param("emu") === "1"; }
  }
  var EMU = emu();
  function now() { return Date.now() + offset; }
  function esc(t) {
    return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function norm(v) { return String(v || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function cleanName(v) { return String(v || "").replace(/^\s+|\s+$/g, "").slice(0, 16); }
  function gNode() { return (room && room.close && room.close.g) || {}; }
  function state() { return E ? E.parse(gNode()) : null; }
  function isRoad(d) {
    try {
      var raw = d && d.close && d.close.g && d.close.g.s;
      if (typeof raw !== "string") return false;
      return JSON.parse(raw).kind === "road";
    } catch (e) { return false; }
  }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }
  function text(id, v) { var el = $(id); if (el) el.textContent = v; }
  function paintRoom() {
    var el = $("rt-room");
    if (!el) return;
    if (!code) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = "Room " + code;
  }
  function players() {
    var p = (room && room.players) || {}, out = [], k;
    for (k in p) if (Object.prototype.hasOwnProperty.call(p, k) && p[k] && p[k].name) out.push({ id: k, name: String(p[k].name) });
    return out;
  }
  function order() {
    var list = players(), ids = [], i;
    for (i = 0; i < list.length; i++) ids.push(list[i].id);
    return ids;
  }
  function driverTaken() {
    var list = players(), i;
    for (i = 0; i < list.length; i++) {
      if (list[i].name === "Driver" && list[i].id !== driverUid) return true;
    }
    return false;
  }
  function mine(id) {
    var ins = (room && room.close && room.close["in"]) || {};
    var S = state();
    var row = ins[id];
    if (!S || !row || row.q !== S.id || typeof row.v !== "number") return -1;
    return row.v;
  }
  function choices(rootId, who) {
    var S = state();
    var box = $(rootId);
    var letters = ["A", "B", "C", "D"];
    var html = "", i, on, locked;
    if (!box) return;
    if (!S || S.ph !== "ask" || !(S.ch && S.ch.length)) { box.innerHTML = ""; return; }
    locked = S.ph !== "ask";
    on = mine(who);
    for (i = 0; i < S.ch.length; i++) {
      html += '<button type="button" class="rt-choice' + (on === i ? " is-on" : "") + '" data-who="' + esc(who) + '" data-i="' + i + '"' + (locked ? " disabled" : "") + ">" + letters[i] + ". " + esc(S.ch[i]) + "</button>";
    }
    box.innerHTML = html;
  }
  function render() {
    var S = state();
    var stage = gNode().stage || "lobby";
    var list = players(), html = "", i, pts;
    paintRoom();
    if (!room || !isRoad(room)) return;
    if (stage === "lobby" || !S || S.ph === "wait") {
      show("rt-play", true);
      show("rt-driver", false);
      text("rt-status", "Waiting for the car to start");
      text("rt-q", "");
      $("rt-you").innerHTML = "";
      $("rt-drive").innerHTML = "";
      return;
    }
    show("rt-play", true);
    for (i = 0; i < list.length; i++) {
      pts = (S.sc && S.sc[list[i].id]) || 0;
      html += "<li>" + esc(list[i].name) + " <b>" + pts + "</b></li>";
    }
    $("rt-scores").innerHTML = html;
    if (S.ph === "over" || stage === "over") {
      show("rt-driver", false);
      text("rt-status", "Game over");
      text("rt-q", "");
      $("rt-you").innerHTML = "";
      $("rt-drive").innerHTML = "";
      return;
    }
    if (S.ph === "show") {
      show("rt-driver", false);
      var letters = ["A", "B", "C", "D"];
      text("rt-status", "Answer");
      text("rt-q", (letters[S.ci] || "") + ". " + ((S.ch && S.ch[S.ci]) || ""));
      $("rt-you").innerHTML = "";
      $("rt-drive").innerHTML = "";
      show("rt-covered", false);
      return;
    }
    show("rt-driver", true);
    text("rt-status", "Question " + S.n);
    text("rt-q", S.qt || "");
    choices("rt-you", uid);
    /* Opens by itself once the driver has an answer, but Hide still closes it. */
    var driverOpen = driverWanted === null ? !!(driverUid && mine(driverUid) !== -1) : driverWanted;
    var tg = $("rt-driver-toggle");
    if (driverTaken() && !driverUid) {
      $("rt-drive").innerHTML = "";
      show("rt-covered", true);
      if (tg) tg.hidden = true;
    } else {
      show("rt-covered", false);
      if (tg) {
        tg.hidden = false;
        tg.setAttribute("aria-expanded", driverOpen ? "true" : "false");
        tg.textContent = driverOpen ? "Hide driver answers" : "Answer for the driver";
      }
      if (driverOpen) choices("rt-drive", driverUid || "driver");
      else $("rt-drive").innerHTML = "";
      show("rt-drive", !!driverOpen);
    }
  }
  function tick() {
    if (!db || !code || !room || tickBusy || !E || !isRoad(room)) return;
    var node = room.close || {};
    var o = { order: order(), ins: node["in"] || {}, rng: Math.random };
    if (!E.stepDue(gNode(), now(), o)) return;
    tickBusy = true;
    var at = now();
    db.ref("rooms/" + code + "/close/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, at, o);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }
  function savedName() {
    var n = "";
    try { n = localStorage.getItem(NAME_KEY) || localStorage.getItem("gn-display-name") || ""; } catch (e) {}
    return cleanName(n);
  }
  function lobbyHref(c, name) {
    var n = cleanName(name) || savedName();
    var host = !!(room && room.hostId === uid);
    return "../lobby/index.html?room=" + c + (n ? "&name=" + encodeURIComponent(n) : "") + (host ? "&host=1" : "") + (EMU ? "&emu=1" : "");
  }
  function dropDriverSeat() {
    if (!driverUid || !driverDb || !code) return;
    try { driverDb.ref("rooms/" + code + "/players/" + driverUid).remove(); } catch (e) {}
  }
  function followOut() {
    if (!room) return false;
    if (room.game === "lobby") {
      dropDriverSeat();
      location.replace(lobbyHref(code));
      return true;
    }
    if (room.game === "close" && isRoad(room)) return false;
    if (window.HUB && window.HUB.hop) {
      var hop = window.HUB.hop(room.game, location.href, code, savedName(), EMU);
      if (hop) { location.replace(hop); return true; }
    }
    return false;
  }
  function watch() {
    if (unwatch) unwatch.off();
    unwatch = db.ref("rooms/" + code);
    unwatch.on("value", function (snap) {
      room = snap.val();
      if (!room) return;
      if (window.GnHouse) window.GnHouse.adopt(room.house);
      if (followOut()) return;
      render();
      tick();
    });
  }
  function joinSeat(appDb, id, name) {
    var ref = appDb.ref("rooms/" + code + "/players/" + id);
    return appDb.ref("rooms/" + code).once("value").then(function (roomSnap) {
      var data = roomSnap.val() || {};
      var players = data.players || {};
      var plan = window.GnPlayers ? window.GnPlayers.plan(players, name, id, now()) : { kind: "fresh" };
      return ref.once("value").then(function (snap) {
        var prev = snap.val() || {};
        var seat = {
          name: name,
          score: typeof prev.score === "number" ? prev.score : 0,
          joined: typeof prev.joined === "number" ? prev.joined : firebase.database.ServerValue.TIMESTAMP,
          on: true,
          seen: firebase.database.ServerValue.TIMESTAMP
        };
        if (plan.kind === "takeover" && plan.seat) {
          if (typeof plan.seat.score === "number") seat.score = plan.seat.score;
          if (typeof plan.seat.joined === "number") seat.joined = plan.seat.joined;
          if (typeof plan.seat.av === "number") seat.av = plan.seat.av;
          if (plan.seat.team) seat.team = plan.seat.team;
        }
        return ref.set(seat).then(function () {
          try {
            ref.child("on").onDisconnect().set(false);
            ref.child("offAt").onDisconnect().set(firebase.database.ServerValue.TIMESTAMP);
          } catch (eOn) {}
          if (plan.kind === "takeover" && plan.oldId) {
            var done = function () { return appDb.ref("rooms/" + code + "/players/" + plan.oldId).remove(); };
            if (data.hostId === plan.oldId) {
              return appDb.ref("rooms/" + code + "/hostId").transaction(function (cur) {
                return cur === plan.oldId ? id : cur;
              }).then(done, done);
            }
            return done();
          }
        });
      });
    });
  }
  function send(id, choice, appDb) {
    var S = state();
    if (!S || S.ph !== "ask" || !id) return;
    appDb.ref("rooms/" + code + "/close/in/" + id).set({ q: S.id, v: choice });
  }
  function ensureDriver(cb) {
    if (driverUid && driverDb) { cb(driverUid); return; }
    if (driverTaken()) { cb(""); return; }
    var existing = null, apps = firebase.apps || [], i;
    for (i = 0; i < apps.length; i++) if (apps[i].name === "gn-driver") existing = apps[i];
    var app = existing || firebase.initializeApp(CONFIG, "gn-driver");
    var auth = app.auth();
    driverDb = app.database();
    if (EMU) {
      try { auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true }); } catch (e) {}
      try { driverDb.useEmulator("127.0.0.1", 9000); } catch (e2) {}
    }
    auth.signInAnonymously().then(function () {
      driverUid = auth.currentUser.uid;
      return joinSeat(driverDb, driverUid, "Driver");
    }).then(function () { cb(driverUid); }, function () { cb(""); });
  }
  function onChoice(who, index) {
    if (who === "driver" || (driverUid && who === driverUid)) {
      ensureDriver(function (id) {
        if (!id) { render(); return; }
        send(id, index, driverDb);
      });
      return;
    }
    if (who === uid) send(uid, index, db);
  }
  function join(value, name) {
    code = value;
    text("rt-err", "");
    db.ref("rooms/" + value).once("value").then(function (snap) {
      var data = snap.val();
      if (!data) { text("rt-err", "No room with that code."); return; }
      if (data.game === "lobby") {
        location.replace(lobbyHref(value, name));
        return;
      }
      if (!(data.game === "close" && isRoad(data))) {
        if (window.HUB && window.HUB.hop) {
          var hop = window.HUB.hop(data.game, location.href, value, name, EMU);
          if (hop) { location.replace(hop); return; }
        }
        text("rt-err", "That room is a different game.");
        return;
      }
      if (window.GnHouse) {
        var block = window.GnHouse.blockJoin(name, {}, uid, data.house);
        if (block === "kicked") { window.GnHouse.showKicked(name); text("rt-err", "That name was removed. Ask the host to invite you back."); return; }
      }
      if (window.GnPlayers) {
        var plan = window.GnPlayers.plan(data.players || {}, name, uid, now());
        if (plan.kind === "taken" && !(window.GnHouse && window.GnHouse.rules().unique === false)) {
          text("rt-err", "That name is taken.");
          return;
        }
      }
      try { localStorage.setItem(NAME_KEY, name); } catch (e) {}
      return joinSeat(db, uid, name).then(function () {
        show("join-form", false);
        paintRoom();
        try {
          history.replaceState(null, "", location.pathname + "?room=" + value + (EMU ? "&emu=1" : ""));
        } catch (err) {}
        watch();
      });
    }).catch(function () { text("rt-err", "Couldn't join. Try again."); });
  }
  function boot() {
    var form = $("join-form");
    var saved = "";
    try { saved = localStorage.getItem(NAME_KEY) || ""; } catch (e) {}
    if (saved && !$("join-name").value) $("join-name").value = saved;
    var qCode = norm(param("room") || param("code"));
    if (qCode) $("join-code").value = qCode;
    var qName = cleanName(param("name"));
    if (qName) $("join-name").value = qName;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var c = norm($("join-code").value);
      var n = cleanName($("join-name").value);
      $("join-code").value = c;
      if (c.length !== 4) { text("rt-err", "Enter the 4 letter code."); return; }
      if (!n) { text("rt-err", "Add your name."); return; }
      if (n === "Driver") { text("rt-err", "Pick another name."); return; }
      join(c, n);
    });
    var dtg = $("rt-driver-toggle");
    if (dtg) dtg.addEventListener("click", function () {
      var open = driverWanted === null ? !!(driverUid && mine(driverUid) !== -1) : driverWanted;
      driverWanted = !open;
      render();
    });
    document.addEventListener("click", function (ev) {
      var b = ev.target;
      while (b && b !== document && !(b.getAttribute && b.getAttribute("data-i"))) b = b.parentNode;
      if (!b || b === document || b.disabled) return;
      onChoice(b.getAttribute("data-who"), parseInt(b.getAttribute("data-i"), 10));
    });
    setInterval(tick, 500);
    if (!window.firebase) return;
    var app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (s) { var v = s.val(); offset = typeof v === "number" ? v : 0; });
    db.ref(".info/connected").on("value", function (s) {
      var on = s.val() === true;
      if (on) sawLink = true;
      show("rt-signal", !on && sawLink);
      if (on) tick();
    });
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      show("join-form", true);
      var n = cleanName($("join-name").value);
      if (qCode.length === 4 && n) join(qCode, n);
    });
    auth.signInAnonymously().catch(function () { text("rt-err", "Couldn't connect."); show("join-form", true); });
    /* Packs load with the page scripts. Extra fetches here abort on the
       lobby hop and show up as net::ERR_FAILED. */
  }
  boot();
})();
