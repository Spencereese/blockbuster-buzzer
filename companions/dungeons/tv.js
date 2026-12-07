/* Epstein Dungeons, TV view.
   ES5 on purpose (Chromium 65 / old webOS): var and function only,
   Firebase 8 namespaced SDK. The TV runs the cartoon fight and draws it.
   Phones are controllers; they write a stick and two buttons to
   rooms/{code}/dungeons/in/{uid}. */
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
  var GAME = "dungeons";
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var E = window.DungeonEngine;
  var A = window.DungeonArt;

  function $(id) { return document.getElementById(id); }
  var els = {};
  var ids = ["tv-room", "tv-msg", "tv-msg-text", "lobby", "tv-code", "tv-chips", "tv-qr", "tv-start", "tv-wait", "tv-again", "view"];
  var i;
  for (i = 0; i < ids.length; i++) els[ids[i]] = $(ids[i]);

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var uid = "";
  var creating = false;
  var qrFor = "";
  var inputs = {};
  var seenA = {};
  var seenB = {};
  var sim = null;
  var last = 0;
  var lastPub = 0;
  var pubPhase = "";
  var canvas = els.view;
  var ctx = canvas.getContext("2d");
  var DEBUG = false;

  function setText(el, text) { if (el) el.textContent = text; }
  function show(el, on) {
    if (!el) return;
    if (on) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }
  function param(name) {
    var q = (location.search || "").replace(/^\?/, "").split("&");
    var p, k;
    for (i = 0; i < q.length; i++) {
      p = q[i].split("=");
      k = decodeURIComponent(p[0] || "");
      if (k === name) return decodeURIComponent((p[1] || "").replace(/\+/g, " "));
    }
    return "";
  }
  function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "");
    if (name.length > 16) name = name.slice(0, 16);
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
  DEBUG = param("debug") === "1";
  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  function emuQuery() { return EMU ? "&emu=1" : ""; }
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function joinUrl(roomCode) { return baseDir() + "index.html?room=" + roomCode + emuQuery(); }
  function message(text) {
    setText(els["tv-msg-text"], text);
    show(els["tv-msg"], true);
    show(els.lobby, false);
  }

  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function" || qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount();
    var quiet = 4;
    var total = count + quiet * 2;
    var d = "";
    var r, c;
    for (r = 0; r < count; r++) {
      for (c = 0; c < count; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    }
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" width="100%" height="100%" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    qrFor = text;
  }

  function roster() {
    var out = [];
    var list = (room && room.players) || {};
    var now = serverNow();
    var pid, row;
    for (pid in list) {
      if (!list.hasOwnProperty(pid)) continue;
      row = list[pid] || {};
      if (!isLive(row, now)) continue;
      out.push({
        id: pid,
        name: cleanName(row.name),
        color: typeof row.av === "number" ? row.av : 0,
        joined: typeof row.joined === "number" ? row.joined : 0
      });
    }
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.id < b.id ? -1 : 1); });
    return out;
  }

  /* A phone is here only while it keeps saying so. A name left over from an
     older visit, or a phone still sitting on the Join form, does not count. */
  function isLive(row, now) {
    if (!row || !row.name || row.on !== true) return false;
    if (typeof row.beat === "number" && now - row.beat < 15000) return true;
    if (typeof row.joined === "number" && now - row.joined < 8000) return true;
    return false;
  }

  function sweepStale() {
    var list, pid, row, now;
    if (!roomRef || !room || sim) return;
    list = room.players || {};
    now = serverNow();
    for (pid in list) {
      if (!list.hasOwnProperty(pid)) continue;
      row = list[pid] || {};
      if (isLive(row, now)) continue;
      roomRef.child("players/" + pid).remove();
    }
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function paintLobby() {
    var list = roster();
    var chips = "";
    var n, col;
    setText(els["tv-code"], code);
    setText(els["tv-room"], code);
    drawQr(joinUrl(code));
    for (n = 0; n < list.length; n++) {
      col = A.colorOf(list[n].color).hex;
      chips += '<li class="tv-chip"><i style="background:' + col + '"></i>' + esc(list[n].name) + "</li>";
    }
    if (els["tv-chips"].innerHTML !== chips) els["tv-chips"].innerHTML = chips;
    show(els["tv-start"], list.length > 0);
    show(els["tv-wait"], list.length === 0);
    els["tv-start"].disabled = !list.length;
    if (!sim) sweepStale();
  }

  function controlMap() {
    var out = {};
    var id, row, a, b;
    for (id in inputs) {
      if (!inputs.hasOwnProperty(id)) continue;
      row = inputs[id] || {};
      a = typeof row.a === "number" ? row.a : 0;
      b = typeof row.b === "number" ? row.b : 0;
      out[id] = {
        x: (typeof row.x === "number" ? row.x : 0) / 100,
        y: (typeof row.y === "number" ? row.y : 0) / 100,
        atk: a > (seenA[id] || 0),
        ab: b > (seenB[id] || 0)
      };
      seenA[id] = a;
      seenB[id] = b;
    }
    return out;
  }

  function playSound(ev) {
    var snd = window.DungeonSound;
    var n;
    if (!snd || !ev) return;
    for (n = 0; n < ev.length; n++) snd.effect(ev[n]);
  }

  function snapshot() {
    var list = [];
    var phase = sim ? sim.phase : "lobby";
    var ph = "lobby";
    var n, p;
    if (phase === "fight") ph = "fight";
    else if (phase === "clear") ph = "clear";
    else if (phase === "bossintro") ph = "boss";
    else if (phase === "victory") ph = "win";
    else if (phase === "defeat") ph = "lose";
    if (sim) {
      for (n = 0; n < sim.players.length; n++) {
        p = sim.players[n];
        list.push({
          id: p.id,
          hp: Math.round(p.hp),
          mx: p.maxHp,
          dn: p.down ? 1 : 0,
          c: p.color,
          ac: p.atkCd > 0 ? p.atkCd / 0.4 : 0,
          bc: p.abCd > 0 ? p.abCd / 3.2 : 0
        });
      }
    }
    return JSON.stringify({ ph: ph, lv: sim ? sim.level : 0, p: list });
  }

  function publish(force) {
    var now = Date.now();
    if (!roomRef || !sim) return;
    if (!force && now - lastPub < 280 && sim.phase === pubPhase) return;
    lastPub = now;
    pubPhase = sim.phase;
    var stage = "play";
    if (sim.phase === "victory" || sim.phase === "defeat") stage = "over";
    roomRef.child("dungeons").update({ stage: stage, s: snapshot() });
  }

  function resize() {
    var rect = canvas.parentNode.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    if (dpr > 2) dpr = 2;
    var w = Math.max(320, rect.width);
    var h = Math.max(240, rect.height);
    var pw = Math.round(w * dpr);
    var ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    var sc = Math.min(pw / A.W, ph / A.H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#120a18";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(sc, 0, 0, sc, (pw - A.W * sc) / 2, (ph - A.H * sc) / 2);
  }

  function draw() {
    var shakeX = 0;
    var shakeY = 0;
    resize();
    ctx.clearRect(-40, -40, A.W + 80, A.H + 80);
    if (sim && sim.shake > 0.4) {
      shakeX = (Math.random() - 0.5) * sim.shake;
      shakeY = (Math.random() - 0.5) * sim.shake;
      ctx.translate(shakeX, shakeY);
    }
    if (!sim || sim.phase === "lobby") A.lobby(ctx, roster(), Date.now() / 1000);
    else A.frame(ctx, sim);
  }

  function loop(now) {
    var dt = last ? (now - last) / 1000 : 0;
    var ev;
    last = now;
    if (sim && room) {
      if (window.GnLife && window.GnLife.paused()) {
        publish(false);
      } else {
        E.syncPlayers(sim, roster());
        ev = E.step(sim, dt, controlMap());
        if (ev.length) playSound(ev);
        publish(false);
      }
      show(els["tv-again"], sim.phase === "victory" || sim.phase === "defeat");
      show(els.lobby, false);
      show(els["tv-msg"], false);
    }
    if (window.DungeonSound) window.DungeonSound.sync(sim ? sim.phase : "lobby", sim ? sim.level : 0);
    draw();
    if (DEBUG) expose();
    window.requestAnimationFrame(loop);
  }

  function expose() {
    window.__DUNGEON = function () {
      var ps = [];
      var n, p, bossHp = 0, bossMax = 0, bossFlash = 0, bossPuff = 0, bossDying = 0, bossSpin = 0, b;
      if (!sim) return { phase: "lobby", level: 0, players: ps, foes: 0, bossHp: 0, bossMax: 0, theme: "moss" };
      for (n = 0; n < sim.players.length; n++) {
        p = sim.players[n];
        ps.push({ id: p.id, name: p.name, x: Math.round(p.x), y: Math.round(p.y), hp: Math.round(p.hp), down: !!p.down, color: p.color });
      }
      for (n = 0; n < sim.foes.length; n++) {
        if (sim.foes[n].kind === "boss") {
          b = sim.foes[n];
          bossHp = Math.round(b.hp);
          bossMax = b.maxHp;
          bossFlash = b.flash > 0 ? 1 : 0;
          bossPuff = b.puff > 0 ? 1 : 0;
          bossDying = b.dying > 0 ? b.dying : 0;
          bossSpin = b.spin > 0 ? 1 : 0;
        }
      }
      return {
        phase: sim.phase,
        level: sim.level,
        phaseT: sim.phaseT,
        theme: sim.theme,
        players: ps,
        foes: sim.foes.length,
        shots: sim.shots.length,
        bossHp: bossHp,
        bossMax: bossMax,
        flash: bossFlash,
        puff: bossPuff,
        dying: bossDying,
        spin: bossSpin
      };
    };
  }

  function begin() {
    var list = roster();
    if (!list.length || !roomRef) return;
    sim = E.create();
    E.start(sim, list);
    seenA = {};
    seenB = {};
    show(els.lobby, false);
    show(els["tv-again"], false);
    publish(true);
    if (window.DungeonSound) window.DungeonSound.unlock();
  }

  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function randomCode() {
    var out = "";
    var n;
    for (n = 0; n < 4; n++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    return out;
  }
  function expired(data) {
    return data && typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS;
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
      if (current !== null) return;
      return {
        createdAt: firebase.database.ServerValue.TIMESTAMP,
        tvId: uid,
        game: GAME,
        dungeons: { stage: "lobby" }
      };
    }, function (error, committed, snap) {
      if (error || !committed) {
        if (error) message(String(error.message || error.code || "Couldn't open a room."));
        createRoom(tries + 1);
        return;
      }
      creating = false;
      watch(next);
    }, false);
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    sim = null;
    inputs = {};
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery() + (DEBUG ? "&debug=1" : "")); } catch (e) {}
    message("Finding room " + code + "…");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) {
        message("No room " + code + ".");
        return;
      }
      var data = snap.val() || {};
      if (expired(data)) {
        message("Room " + code + " has expired.");
        return;
      }
      if (data.game && data.game !== GAME) {
        message("Room " + code + " is a different game.");
        return;
      }
      room = data;
      if (data.life && data.life.closed) {
        leave();
        return;
      }
      lifeSync();
      if (!sim) {
        show(els["tv-msg"], false);
        show(els.lobby, true);
        paintLobby();
      } else paintLobby();
    }, function (err) {
      message("Lost the connection. " + (err && err.message ? err.message : ""));
    });
    roomRef.child("dungeons/in").on("value", function (snap) {
      inputs = snap.val() || {};
    });
  }

  function lifeSync() {
    var st, playing;
    if (!window.GnLife || !room || !code) return;
    playing = !!(sim && sim.phase !== "victory" && sim.phase !== "defeat");
    st = sim ? (playing ? "play" : "over") : ((room.dungeons && room.dungeons.stage) || "lobby");
    window.GnLife.sync(room, {
      side: "tv",
      code: code,
      uid: uid,
      game: GAME,
      stage: st,
      inGame: playing,
      over: !!(sim && (sim.phase === "victory" || sim.phase === "defeat")),
      isHost: false,
      now: serverNow,
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leave(); }
    });
  }

  function leave() {
    location.replace("../../tv-picker.html" + (EMU ? "?emu=1" : "") + (VIA ? (EMU ? "&" : "?") + "via=" + VIA : ""));
  }

  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    var n;
    for (n = 0; n < list.length; n++) {
      if ((list[n].offsetWidth || list[n].offsetHeight) && !list[n].disabled && !list[n].hasAttribute("hidden")) out.push(list[n]);
    }
    return out;
  }

  document.addEventListener("keydown", function (event) {
    var kc = event.keyCode;
    var key = event.key || "";
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack";
    var list, at, n, next;
    if (isBack) {
      if (window.GnLife && window.GnLife.back()) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      leave();
      return;
    }
    if (key !== "ArrowUp" && key !== "ArrowDown" && key !== "ArrowLeft" && key !== "ArrowRight" && kc !== 37 && kc !== 38 && kc !== 39 && kc !== 40) return;
    list = focusables();
    if (!list.length) return;
    at = -1;
    for (n = 0; n < list.length; n++) if (list[n] === document.activeElement) at = n;
    next = at === -1 ? 0 : (at + 1) % list.length;
    list[next].focus();
    event.preventDefault();
  });

  els["tv-start"].addEventListener("click", begin);
  els["tv-again"].addEventListener("click", begin);
  var back = $("tv-change");
  if (back) back.addEventListener("click", leave);
  var full = $("tv-full");
  if (full) full.addEventListener("click", function () {
    var root = document.documentElement;
    var doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try {
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) {}
  });

  function boot() {
    if (!window.firebase || !E || !A) {
      message("Couldn't load the game. Reload the page.");
      return;
    }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) {
      var v = snap.val();
      offset = typeof v === "number" ? v : 0;
    });
    if (window.DungeonSound) window.DungeonSound.paint();
    var first = normalizeCode(param("room") || param("code"));
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else createRoom(0);
    });
    auth.signInAnonymously()["catch"](function () {
      if (!started) message("Couldn't connect. Check the TV's internet, then reload.");
    });
    window.requestAnimationFrame(loop);
  }
  boot();
})();
