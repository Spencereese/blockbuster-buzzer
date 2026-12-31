/* Ring Out, TV view.
   ES5 on purpose (Chromium 65 / old webOS): var and function only,
   Firebase 8 namespaced SDK. The TV runs the bumper-sumo match and draws it.
   Phones write a stick and a dash counter to rooms/{code}/ringout/in/{uid}. */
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
  var GAME = "ringout";
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var E = window.RingEngine;
  var A = window.RingArt;

  function $(id) { return document.getElementById(id); }
  var els = {};
  var ids = ["tv-room", "tv-msg", "tv-msg-text", "lobby", "tv-code", "tv-chips", "tv-qr", "tv-start", "tv-wait", "tv-again", "tv-bots", "view", "tv-settings", "tv-settings-panel", "tv-settings-close", "tv-set-pill", "tv-arenas", "tv-orbs", "tv-rounds", "tv-house-note"];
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
  var seenD = {};
  var seenR = {};
  var sim = null;
  var last = 0;
  var lastPub = 0;
  var pubPhase = "";
  var canvas = els.view;
  var ctx = canvas.getContext("2d");
  var DEBUG = false;
  var botsOn = false;
  var arenasOn = true;
  var orbsOn = true;
  var bestOf = 5;
  var SETTINGS_OPEN = false;
  var nightNoted = false;
  var matchSeq = 0;
  var sawGame = false;
  var lobbyWait = 0;
  var LOBBY_WAIT_MS = 4000;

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

  var STALE_GRACE_MS = 6000;
  var sweepTimer = 0;

  function goneAt(row) {
    if (typeof row.offAt === "number") return row.offAt;
    if (typeof row.beat === "number") return row.beat;
    if (typeof row.joined === "number") return row.joined;
    return 0;
  }

  function isLive(row, now) {
    if (!row || !row.name) return false;
    if (row.on === false) {
      return now - goneAt(row) < STALE_GRACE_MS;
    }
    if (row.on !== true) {
      return typeof row.joined === "number" && now - row.joined < 45000;
    }
    if (typeof row.beat === "number" && now - row.beat < 15000) return true;
    if (typeof row.joined === "number" && now - row.joined < 20000) return true;
    return false;
  }

  function armSweep() {
    if (sweepTimer || sim) return;
    sweepTimer = setTimeout(function () {
      sweepTimer = 0;
      if (!sim && room) paintLobby();
    }, STALE_GRACE_MS + 250);
  }

  function sweepStale() {
    var list, pid, row, now, waiting;
    if (!roomRef || !room || sim) return;
    list = room.players || {};
    now = serverNow();
    waiting = false;
    for (pid in list) {
      if (!list.hasOwnProperty(pid)) continue;
      row = list[pid] || {};
      if (isLive(row, now)) {
        if (row.on === false) waiting = true;
        continue;
      }
      roomRef.child("players/" + pid).remove();
    }
    if (waiting) armSweep();
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function canStart(list) {
    if (botsOn) return list.length >= 1;
    return list.length >= 2;
  }

  function paintBots() {
    if (!els["tv-bots"]) return;
    els["tv-bots"].textContent = botsOn ? "AI Bots: On" : "AI Bots: Off";
    els["tv-bots"].setAttribute("aria-pressed", botsOn ? "true" : "false");
    if (botsOn) els["tv-bots"].className = "tv-btn tv-focus tv-bots is-on";
    else els["tv-bots"].className = "tv-btn tv-focus tv-bots";
  }

  function paintLobby() {
    var list = roster();
    var chips = "";
    var n, col, ready;
    setText(els["tv-code"], code);
    setText(els["tv-room"], code);
    drawQr(joinUrl(code));
    for (n = 0; n < list.length; n++) {
      col = A.colorOf(list[n].color).hex;
      chips += '<li class="tv-chip"><i style="background:' + col + '"></i>' + esc(list[n].name) + "</li>";
    }
    if (els["tv-chips"].innerHTML !== chips) els["tv-chips"].innerHTML = chips;
    ready = canStart(list);
    show(els["tv-start"], ready);
    show(els["tv-wait"], !ready);
    setText(els["tv-wait"], list.length ? "Need 2 fighters, or turn on AI Bots" : "Needs a phone");
    els["tv-start"].disabled = !ready;
    paintBots();
    paintSettings();
    if (!sim) sweepStale();
  }

  function controlMap() {
    var out = {};
    var id, row, d;
    for (id in inputs) {
      if (!inputs.hasOwnProperty(id)) continue;
      row = inputs[id] || {};
      d = typeof row.d === "number" ? row.d : 0;
      out[id] = {
        x: (typeof row.x === "number" ? row.x : 0) / 100,
        y: (typeof row.y === "number" ? row.y : 0) / 100,
        dash: d > (seenD[id] || 0)
      };
      seenD[id] = d;
    }
    return out;
  }

  function watchRematch() {
    var id, row, r, n;
    if (!sim || sim.phase !== "over") return;
    for (id in inputs) {
      if (!inputs.hasOwnProperty(id)) continue;
      row = inputs[id] || {};
      r = typeof row.r === "number" ? row.r : 0;
      n = seenR[id] || 0;
      if (r > n) {
        seenR[id] = r;
        begin();
        return;
      }
      seenR[id] = r;
    }
  }

  function playSound(ev) {
    var snd = window.RingSound;
    var n;
    if (!snd || !ev) return;
    for (n = 0; n < ev.length; n++) snd.effect(ev[n]);
  }

  function snapshot() {
    var list = [];
    var n, p, lead;
    var phase = sim ? sim.phase : "lobby";
    if (sim) {
      lead = E.leaderOf(sim);
      for (n = 0; n < sim.players.length; n++) {
        p = sim.players[n];
        list.push({
          id: p.id,
          nm: p.name,
          w: p.wins,
          a: p.alive ? 1 : 0,
          c: p.color,
          cd: p.dashMax ? p.dashCd / p.dashMax : 0,
          ch: p.charge,
          pw: p.power || "",
          bot: p.bot ? 1 : 0
        });
      }
    }
    return JSON.stringify({
      ph: phase,
      rd: sim ? sim.round : 0,
      mr: sim ? (sim.maxRounds || 5) : 5,
      ar: sim ? sim.arena : "stone",
      an: sim ? (E.ARENA_NAMES[sim.arena] || "Ring") : "Classic Stone Ring",
      win: sim ? sim.winner : "",
      mw: sim ? sim.matchWinner : "",
      tie: sim && sim.matchTie ? 1 : 0,
      tw: sim ? (sim.matchTie || "") : "",
      hd: sim && sim.phase === "over" ? E.matchHeadline(sim) : "",
      lead: lead ? lead.id : "",
      last: sim ? sim.lastKo : "",
      tm: sim && sim.phase === "fight" ? Math.max(0, Math.ceil(sim.roundLen - sim.time)) : 0,
      al: sim ? E.living(sim).n : 0,
      sh: sim && sim.phase === "fight" && sim.time > 1 ? 1 : 0,
      sd: sim && sim.phase === "fight" && sim.radius <= 92 ? 1 : 0,
      p: list
    });
  }

  function publish(force) {
    var now = Date.now();
    var stage;
    if (!roomRef || !sim) return;
    if (!force && now - lastPub < 220 && sim.phase === pubPhase) return;
    lastPub = now;
    pubPhase = sim.phase;
    stage = "play";
    if (sim.phase === "over") stage = "over";
    roomRef.child("ringout").update({ stage: stage, s: snapshot(), bots: botsOn ? 1 : 0 });
  }

  function noteNight() {
    var places, key;
    if (nightNoted || !sim || sim.phase !== "over" || !window.GNNight) return;
    nightNoted = true;
    places = E.places(sim);
    if (!places.length) return;
    key = "ringout:" + code + ":" + matchSeq;
    if (window.GNNight.noteMoment && E.nightLine(sim)) {
      window.GNNight.noteMoment("ringout", { kind: "ringout", name: (E.leadersOf(sim)[0] && E.leadersOf(sim)[0].name) || "Ring Out", line: E.nightLine(sim) });
    }
    if (window.GNNight.finish({ game: "ringout", title: "Ring Out", key: key, places: places }) && db) {
      window.GNNight.publish(db, code);
    }
  }

  function resize() {
    var rect = canvas.parentNode.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var w, h, pw, ph, sc;
    if (dpr > 2) dpr = 2;
    w = Math.max(320, rect.width);
    h = Math.max(240, rect.height);
    pw = Math.round(w * dpr);
    ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    sc = Math.min(pw / A.W, ph / A.H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0c0608";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(sc, 0, 0, sc, (pw - A.W * sc) / 2, (ph - A.H * sc) / 2);
  }

  function draw() {
    var shakeX = 0;
    var shakeY = 0;
    resize();
    ctx.clearRect(-40, -40, A.W + 80, A.H + 80);
    if (sim && sim.shake > 0.4) {
      shakeX = (Math.random() - 0.5) * sim.shake * 1.05;
      shakeY = (Math.random() - 0.5) * sim.shake * 1.05;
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
        watchRematch();
        if (sim.phase === "over") noteNight();
        publish(false);
      }
      show(els["tv-again"], sim.phase === "over");
      show(els.lobby, false);
      show(els["tv-msg"], false);
    }
    draw();
    if (DEBUG) expose();
    window.requestAnimationFrame(loop);
  }

  function expose() {
    window.__RINGOUT = function () {
      var ps = [];
      var n, p;
      if (!sim) return { phase: "lobby", round: 0, arena: "stone", players: ps, bots: botsOn, code: code };
      for (n = 0; n < sim.players.length; n++) {
        p = sim.players[n];
        ps.push({
          id: p.id, name: p.name, x: Math.round(p.x), y: Math.round(p.y),
          alive: !!p.alive, wins: p.wins, color: p.color, bot: !!p.bot, power: p.power || ""
        });
      }
      return {
        phase: sim.phase,
        round: sim.round,
        arena: sim.arena,
        radius: Math.round(sim.radius),
        time: sim.time,
        winner: sim.winner,
        matchWinner: sim.matchWinner,
        matchTie: sim.matchTie || "",
        headline: E.matchHeadline(sim),
        orbs: sim.orbs.length,
        orb: sim.orbs.length && !sim.orbs[0].taken ? { kind: sim.orbs[0].kind, x: Math.round(sim.orbs[0].x), y: Math.round(sim.orbs[0].y) } : null,
        leader: (function () { var L = E.leaderOf(sim); return L ? L.name : ""; })(),
        players: ps,
        bots: botsOn,
        code: code,
        night: nightNoted
      };
    };
    window.__RINGOUT_FORCE = function (kind) {
      var n, scores, top, bot, human;
      if (!sim) return;
      if (kind === "ko" && sim.players[0]) {
        sim.players[0].grace = 0;
        sim.players[0].x = E.CX + sim.radius + 80;
        sim.players[0].y = E.CY;
      }
      if (kind === "orb") {
        sim.orbs.push({ kind: "shock", x: E.CX, y: E.CY, t: 0, taken: false });
      }
      if (kind === "endround") {
        sim.time = sim.roundLen + 0.1;
      }
      if (kind === "win") {
        sim.players[0].wins = 3;
        sim.matchWinner = sim.players[0].name;
        sim.matchTie = "";
        sim.phase = "over";
      }
      if (kind === "tie") {
        if (sim.players[0]) sim.players[0].wins = 2;
        if (sim.players[1]) sim.players[1].wins = 2;
        sim.matchWinner = "";
        sim.matchTie = E.joinAmp(E.leadersOf(sim));
        sim.phase = "over";
      }
      if (kind === "roundwin") {
        sim.phase = "roundover";
        sim.phaseT = 3.2;
        sim.winner = sim.players[0] ? sim.players[0].name : "";
        sim.winFlash = 1;
      }
      if (kind === "podium") {
        scores = [3, 2, 1, 0, 0, 0, 0, 0];
        top = sim.players[0];
        for (n = 0; n < sim.players.length; n++) {
          sim.players[n].wins = scores[n] || 0;
          if (sim.players[n].wins > top.wins) top = sim.players[n];
        }
        sim.matchWinner = top.name;
        sim.phase = "over";
      }
      if (kind === "botwin") {
        bot = null;
        human = null;
        for (n = 0; n < sim.players.length; n++) {
          sim.players[n].wins = 0;
          if (sim.players[n].bot && !bot) bot = sim.players[n];
          if (!sim.players[n].bot && !human) human = sim.players[n];
        }
        if (bot) {
          bot.wins = 3;
          sim.matchWinner = bot.name;
          sim.matchTie = "";
        }
        if (human) human.lived = 2;
        sim.phase = "over";
      }
    };
  }

  function roundLen() {
    var mul = 1;
    if (window.GnHouse && window.GnHouse.mul) mul = window.GnHouse.mul() || 1;
    return 24 * mul;
  }

  function begin() {
    var list = roster();
    if (!canStart(list) || !roomRef) return;
    matchSeq += 1;
    nightNoted = false;
    sim = E.create();
    E.start(sim, list, { bots: botsOn, roundLen: roundLen(), arenas: arenasOn, orbs: orbsOn, best: bestOf });
    seenD = {};
    show(els.lobby, false);
    show(els["tv-again"], false);
    openSettings(false);
    publish(true);
    if (window.RingSound) window.RingSound.unlock();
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
        ringout: { stage: "lobby", bots: 0 }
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

  function goHubMenu() {
    var q = [];
    if (code) q.push("room=" + code);
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    location.replace("../../tv-picker.html" + (q.length ? "?" + q.join("&") : ""));
  }
  function clearLobbyWait() {
    if (lobbyWait) {
      clearTimeout(lobbyWait);
      lobbyWait = 0;
    }
  }
  /* Lobby wins once this TV has seen the game. If the page opened first,
     wait briefly for the launch write, then leave if the room stays lobby. */
  function onLobby() {
    if (sawGame) {
      clearLobbyWait();
      goHubMenu();
      return;
    }
    if (!lobbyWait) {
      lobbyWait = setTimeout(function () {
        lobbyWait = 0;
        goHubMenu();
      }, LOBBY_WAIT_MS);
    }
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    sim = null;
    inputs = {};
    sawGame = false;
    clearLobbyWait();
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
      if (data.game === "lobby") {
        onLobby();
        return;
      }
      if (data.game && data.game !== GAME) {
        message("Room " + code + " is a different game.");
        return;
      }
      if (data.game === GAME) {
        sawGame = true;
        clearLobbyWait();
      }
      room = data;
      if (data.house && window.GnHouse && window.GnHouse.adopt) window.GnHouse.adopt(data.house);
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
    roomRef.child("ringout/in").on("value", function (snap) {
      inputs = snap.val() || {};
    });
  }

  function lifeSync() {
    var st, playing;
    if (!window.GnLife || !room || !code) return;
    playing = !!(sim && sim.phase !== "over");
    st = sim ? (playing ? "play" : "over") : ((room.ringout && room.ringout.stage) || "lobby");
    window.GnLife.sync(room, {
      side: "tv",
      code: code,
      uid: uid,
      game: GAME,
      stage: st,
      inGame: playing,
      over: !!(sim && sim.phase === "over"),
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
      if (SETTINGS_OPEN) {
        event.preventDefault();
        openSettings(false);
        return;
      }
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
  function paintTwist(el, on, label) {
    if (!el) return;
    el.textContent = label + (on ? ": On" : ": Off");
    el.setAttribute("aria-pressed", on ? "true" : "false");
    el.className = "tv-btn tv-focus tv-twist" + (on ? " is-on" : "");
  }
  function paintSettings() {
    var bits = [];
    var mul = 1;
    paintTwist(els["tv-arenas"], arenasOn, "Fun arenas");
    paintTwist(els["tv-orbs"], orbsOn, "Power-up orbs");
    if (els["tv-rounds"]) els["tv-rounds"].textContent = "Rounds: Best of " + bestOf;
    if (!arenasOn) bits.push("Stone only");
    if (!orbsOn) bits.push("No orbs");
    if (bestOf !== 5) bits.push("Best of 3");
    if (botsOn) bits.push("Bots on");
    if (els["tv-set-pill"]) {
      setText(els["tv-set-pill"], bits.join(" · "));
      show(els["tv-set-pill"], bits.length > 0);
    }
    if (els["tv-house-note"] && window.GnHouse && window.GnHouse.mul) {
      mul = window.GnHouse.mul() || 1;
      setText(els["tv-house-note"], mul === 1 ? "Hub House Rules timers still apply." : "Hub House Rules: timers x" + mul);
    }
    show(els["tv-settings-panel"], SETTINGS_OPEN);
  }
  function openSettings(on) {
    SETTINGS_OPEN = !!on;
    paintSettings();
  }
  els["tv-bots"].addEventListener("click", function () {
    botsOn = !botsOn;
    paintBots();
    paintLobby();
    if (roomRef) roomRef.child("ringout/bots").set(botsOn ? 1 : 0);
  });
  if (els["tv-settings"]) els["tv-settings"].addEventListener("click", function () { openSettings(true); });
  if (els["tv-settings-close"]) els["tv-settings-close"].addEventListener("click", function () { openSettings(false); });
  if (els["tv-arenas"]) els["tv-arenas"].addEventListener("click", function () { arenasOn = !arenasOn; paintLobby(); });
  if (els["tv-orbs"]) els["tv-orbs"].addEventListener("click", function () { orbsOn = !orbsOn; paintLobby(); });
  if (els["tv-rounds"]) els["tv-rounds"].addEventListener("click", function () { bestOf = bestOf === 5 ? 3 : 5; paintLobby(); });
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
    if (window.RingSound) window.RingSound.paint();
    if (window.GnHouse && window.GnHouse.attachTv) window.GnHouse.attachTv();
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
    if (DEBUG) expose();
  }
  boot();
})();
