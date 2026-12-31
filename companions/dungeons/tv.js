/* Crypt Quest, TV view.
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
  var ids = ["tv-room", "tv-msg", "tv-msg-text", "lobby", "tv-code", "tv-chips", "tv-qr", "tv-start", "tv-wait", "tv-again", "tv-endless", "tv-diff", "view", "tv-settings", "tv-settings-panel", "tv-settings-close", "tv-set-pill", "tv-haz", "tv-boons", "tv-minis"];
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
  var DIFF = "classic";
  var HAZ_ON = true;
  var BOON_ON = true;
  var MINI_ON = true;
  var SETTINGS_OPEN = false;
  var BOARD_KEY = "gn-dg-board";
  var board = { classicMs: 0, nightmareMs: 0, endlessFloor: 0, chillMs: 0 };
  var recorded = "";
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
  var SIM = param("sim") === "1";
  var BOTS = SIM && param("bots") !== "0";
  var SIM_FAST = 1;
  var simRoster = [];
  var simGone = {};
  var simPaused = false;
  var seenAgain = {};
  var seenEndless = {};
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
    var list, n;
    if (SIM) {
      for (n = 0; n < simRoster.length; n++) {
        if (!simGone[simRoster[n].id]) out.push(simRoster[n]);
      }
      return out;
    }
    list = (room && room.players) || {};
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
        cls: typeof row.cls === "number" ? row.cls : 0,
        joined: typeof row.joined === "number" ? row.joined : 0
      });
    }
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.id < b.id ? -1 : 1); });
    return out;
  }

  /* A phone is here only while it keeps saying so. A name left over from an
     older visit, or a phone still sitting on the Join form, does not count. */
  function isLive(row, now) {
    var gone;
    if (!row || !row.name) return false;
    if (row.on === false) {
      gone = typeof row.offAt === "number" ? row.offAt : row.beat;
      return typeof gone === "number" && now - gone < 30000;
    }
    if (row.on !== true) {
      return typeof row.joined === "number" && now - row.joined < 45000;
    }
    if (typeof row.beat === "number" && now - row.beat < 15000) return true;
    if (typeof row.joined === "number" && now - row.joined < 20000) return true;
    if (typeof row.beat === "number" && now - row.beat < 30000) return true;
    return false;
  }

  function sweepStale() {
    var list, pid, row, now;
    if (!roomRef || !room || SIM) return;
    list = room.players || {};
    now = serverNow();
    for (pid in list) {
      if (!list.hasOwnProperty(pid)) continue;
      row = list[pid] || {};
      if (sim) {
        if (row.on === true) continue;
      } else if (isLive(row, now)) continue;
      roomRef.child("players/" + pid).remove();
      roomRef.child("dungeons/in/" + pid).remove();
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
    paintSettings();
    sweepStale();
    publishLobby();
  }

  var lastLobbyPub = "";
  function publishLobby() {
    var raw;
    if (!roomRef || sim) return;
    raw = JSON.stringify({ ph: "lobby", lv: 0, loop: 1, diff: DIFF, haz: HAZ_ON ? 1 : 0, boon: BOON_ON ? 1 : 0, mini: MINI_ON ? 1 : 0, p: [] });
    if (raw === lastLobbyPub && room && room.dungeons && room.dungeons.s === raw) return;
    lastLobbyPub = raw;
    roomRef.child("dungeons").update({ stage: "lobby", s: raw });
  }

  function stampAgain() {
    var list = (room && room.players) || {};
    var pid, row;
    for (pid in list) {
      if (!list.hasOwnProperty(pid)) continue;
      row = list[pid] || {};
      seenAgain[pid] = typeof row.again === "number" ? row.again : 0;
      seenEndless[pid] = typeof row.endless === "number" ? row.endless : 0;
    }
  }

  function checkRematch() {
    var list, pid, row, n;
    if (!sim || !room) return;
    if (sim.phase !== "victory" && sim.phase !== "defeat") return;
    list = room.players || {};
    for (pid in list) {
      if (!list.hasOwnProperty(pid)) continue;
      row = list[pid] || {};
      if (!isLive(row, serverNow())) continue;
      n = typeof row.again === "number" ? row.again : 0;
      if (n > (seenAgain[pid] || 0)) {
        seenAgain[pid] = n;
        begin();
        return;
      }
      n = typeof row.endless === "number" ? row.endless : 0;
      if (sim.phase === "victory" && n > (seenEndless[pid] || 0)) {
        seenEndless[pid] = n;
        beginEndless();
        return;
      }
    }
  }

  function urgent(ev) {
    var n, name;
    if (!ev) return false;
    for (n = 0; n < ev.length; n++) {
      name = ev[n];
      if (name === "heal" || name === "revive" || name === "hurt" || name === "down" || name === "clear" || name === "go" || name === "boss" || name === "win" || name === "lose" || name === "boon") return true;
    }
    return false;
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
    if (phase === "ready") ph = "ready";
    else if (phase === "fight") ph = "fight";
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
          cls: p.cls || 0,
          fl: p.flash > 0 ? 1 : 0,
          rv: p.down ? p.revive || 0 : 0,
          ht: p.pips || 5,
          ac: p.atkCd > 0 ? p.atkCd / (p.atkMax || 0.4) : 0,
          bc: p.abCd > 0 ? p.abCd / (p.abMax || 4) : 0,
          bn: nearestBoon(p),
          bp: p.boonLv === sim.level && p.lastBoon ? 1 : 0
        });
      }
    }
    return JSON.stringify({ ph: ph, lv: sim ? sim.level : 0, loop: sim ? (sim.loop || 1) : 1, diff: sim ? (sim.diff || DIFF) : DIFF, p: list });
  }

  function nearestBoon(p) {
    var i, b, dx, dy, best = "", bestD = 78 * 78, d;
    if (!sim || !p) return "";
    if (p.boonLv === sim.level && p.lastBoon) return p.lastBoon;
    if (!sim.boons) return "";
    for (i = 0; i < sim.boons.length; i++) {
      b = sim.boons[i];
      dx = p.x - b.x;
      dy = p.y - b.y;
      d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = b.kind;
      }
    }
    return best;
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
    ctx.setTransform(sc, 0, 0, sc, Math.round((pw - A.W * sc) / 2), Math.round((ph - A.H * sc) / 2));
  }

  function draw() {
    var shakeX = 0;
    var shakeY = 0;
    resize();
    ctx.fillStyle = "#120a18";
    ctx.fillRect(-48, -48, A.W + 96, A.H + 96);
    if (sim && sim.shake > 0.4 && sim.phase !== "defeat" && sim.phase !== "victory") {
      shakeX = (Math.random() - 0.5) * sim.shake;
      shakeY = (Math.random() - 0.5) * sim.shake;
      ctx.translate(shakeX, shakeY);
    }
    if (!sim || sim.phase === "lobby") A.lobby(ctx, roster(), Date.now() / 1000, { board: board, diff: DIFF });
    else {
      sim.board = board;
      A.frame(ctx, sim);
    }
  }

  function loop(now) {
    var dt = last ? (now - last) / 1000 : 0;
    var ev;
    last = now;
    if (sim && (room || SIM)) {
      if (!SIM && window.GnLife && window.GnLife.paused()) {
        publish(false);
      } else if (!simPaused) {
        var steps = SIM ? SIM_FAST : 1;
        var k, rush = false;
        E.syncPlayers(sim, roster());
        for (k = 0; k < steps; k++) {
          ev = E.step(sim, SIM ? 0.05 : dt, (SIM && BOTS) ? E.bot(sim) : controlMap());
          if (ev && ev.length) {
            playSound(ev);
            if (urgent(ev)) rush = true;
          }
          if (sim.phase === "victory" || sim.phase === "defeat") break;
        }
        publish(rush);
      }
      show(els["tv-again"], sim.phase === "victory" || sim.phase === "defeat");
      show(els["tv-endless"], sim.phase === "victory");
      show(els.lobby, false);
      show(els["tv-msg"], false);
      if (sim.phase === "victory" || sim.phase === "defeat") noteBoard(sim);
    }
    if (window.DungeonSound) window.DungeonSound.sync(sim ? sim.phase : "lobby", sim ? sim.level : 0, sim);
    draw();
    if (DEBUG) expose();
    window.requestAnimationFrame(loop);
  }

  function expose() {
    window.__DUNGEON = function () {
      var ps = [];
      var fs = [];
      var n, p, f, b, bossHp = 0, bossMax = 0, bossPhase = 0, bossSlam = 0, bossStun = 0;
      if (!sim) return { phase: "lobby", level: 0, players: ps, foes: 0, foeList: fs, bossHp: 0, bossMax: 0, theme: "crypt" };
      for (n = 0; n < sim.players.length; n++) {
        p = sim.players[n];
        ps.push({
          id: p.id,
          name: p.name,
          x: Math.round(p.x),
          y: Math.round(p.y),
          hp: Math.round(p.hp),
          down: !!p.down,
          cls: p.cls || 0,
          color: p.color,
          revive: p.revive || 0,
          score: Math.round(p.score || 0),
          pips: p.pips || 5,
          swift: p.swift || 0,
          relic: p.relic || 0,
          kit: p.kit || {},
          boonLv: typeof p.boonLv === "number" ? p.boonLv : -1,
          kills: p.kills || 0,
          saves: p.saves || 0,
          maxHp: p.maxHp
        });
      }
      for (n = 0; n < sim.foes.length; n++) {
        f = sim.foes[n];
        fs.push({ kind: f.kind, x: Math.round(f.x), y: Math.round(f.y), hp: Math.round(f.hp) });
        if (f.kind === "boss") {
          b = f;
          bossHp = Math.round(b.hp);
          bossMax = b.maxHp;
          bossPhase = b.phase || 1;
          bossSlam = b.slamT > 0 ? 1 : 0;
          bossStun = b.stun > 0 ? 1 : 0;
        }
        if (f.mini) {
          bossSlam = f.slamT > 0 || f.fanT > 0 ? 1 : bossSlam;
        }
      }
      var props = [];
      var drops = [];
      var boons = [];
      if (sim.props) {
        for (n = 0; n < sim.props.length; n++) {
          if (sim.props[n].hp > 0) props.push({ kind: sim.props[n].kind, x: Math.round(sim.props[n].x), y: Math.round(sim.props[n].y) });
        }
      }
      if (sim.drops) {
        for (n = 0; n < sim.drops.length; n++) drops.push({ kind: sim.drops[n].kind, x: Math.round(sim.drops[n].x), y: Math.round(sim.drops[n].y) });
      }
      if (sim.boons) {
        for (n = 0; n < sim.boons.length; n++) boons.push({ kind: sim.boons[n].kind, x: Math.round(sim.boons[n].x), y: Math.round(sim.boons[n].y) });
      }
      return {
        phase: sim.phase,
        level: sim.level,
        phaseT: sim.phaseT,
        theme: sim.theme,
        players: ps,
        foes: sim.foes.length,
        foeList: fs,
        propList: props,
        dropList: drops,
        boonList: boons,
        shots: sim.shots.length,
        props: sim.props.length,
        drops: sim.drops.length,
        bossHp: bossHp,
        bossMax: bossMax,
        bossPhase: bossPhase,
        bossSlam: bossSlam,
        bossStun: bossStun,
        opens: sim.stats ? sim.stats.opens : 0,
        picks: sim.stats ? sim.stats.picks : 0,
        revives: sim.stats ? sim.stats.revives : 0,
        phases: sim.stats ? sim.stats.phases : {},
        floors: sim.stats ? sim.stats.floors : {},
        mvp: typeof sim.mvp === "number" ? sim.mvp : -1,
        boons: sim.boons ? sim.boons.length : 0,
        stun: bossStun,
        hazards: sim.hazards ? sim.hazards.length : 0,
        hazardList: (function () {
          var hs = [];
          var hi;
          if (!sim.hazards) return hs;
          for (hi = 0; hi < sim.hazards.length; hi++) hs.push({ kind: sim.hazards[hi].kind, x: Math.round(sim.hazards[hi].x), y: Math.round(sim.hazards[hi].y), mode: sim.hazards[hi].mode });
          return hs;
        })(),
        diff: sim.diff || DIFF,
        loop: sim.loop || 1,
        runT: sim.runT || 0,
        board: board
      };
    };
  }

  function begin() {
    var list = roster();
    if (!list.length || !roomRef) return;
    sim = E.create();
    E.start(sim, list, DIFF, { hazards: HAZ_ON, boons: BOON_ON, minis: MINI_ON });
    lastLobbyPub = "";
    recorded = "";
    seenA = {};
    seenB = {};
    show(els.lobby, false);
    show(els["tv-again"], false);
    openSettings(false);
    publish(true);
    if (window.DungeonSound) window.DungeonSound.unlock();
    stampAgain();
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
      if (data.life && data.life.closed) {
        leaveNow();
        return;
      }
      lifeSync();
      if (!sim) {
        show(els["tv-msg"], false);
        show(els.lobby, true);
        paintLobby();
      } else {
        paintLobby();
        checkRematch();
      }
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

  var leaving = false;
  function leaveNow() {
    location.replace("../../tv-picker.html" + (EMU ? "?emu=1" : "") + (VIA ? (EMU ? "&" : "?") + "via=" + VIA : ""));
  }
  function leave() {
    var go;
    if (leaving) return;
    leaving = true;
    go = function () { leaveNow(); };
    if (roomRef && room && !(room.life && room.life.closed)) {
      roomRef.child("life").update({
        closed: firebase.database.ServerValue.TIMESTAMP,
        why: sim && sim.phase !== "victory" && sim.phase !== "defeat" ? "menu" : "done",
        pause: null
      }).then(go, go);
      setTimeout(go, 2500);
    } else go();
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

  function readBoard() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(BOARD_KEY) || "null"); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object") raw = {};
    board = {
      classicMs: typeof raw.classicMs === "number" ? raw.classicMs : 0,
      nightmareMs: typeof raw.nightmareMs === "number" ? raw.nightmareMs : 0,
      chillMs: typeof raw.chillMs === "number" ? raw.chillMs : 0,
      endlessFloor: typeof raw.endlessFloor === "number" ? raw.endlessFloor : 0
    };
  }
  function writeBoard() {
    try { localStorage.setItem(BOARD_KEY, JSON.stringify(board)); } catch (e) {}
    if (!db) return;
    db.ref("dungeonsBoard").transaction(function (cur) {
      var next = cur && typeof cur === "object" ? cur : {};
      var out = {
        classicMs: next.classicMs || 0,
        nightmareMs: next.nightmareMs || 0,
        chillMs: next.chillMs || 0,
        endlessFloor: next.endlessFloor || 0
      };
      if (board.classicMs && (!out.classicMs || board.classicMs < out.classicMs)) out.classicMs = board.classicMs;
      if (board.nightmareMs && (!out.nightmareMs || board.nightmareMs < out.nightmareMs)) out.nightmareMs = board.nightmareMs;
      if (board.chillMs && (!out.chillMs || board.chillMs < out.chillMs)) out.chillMs = board.chillMs;
      if (board.endlessFloor > (out.endlessFloor || 0)) out.endlessFloor = board.endlessFloor;
      return out;
    }, function () {}, false);
  }
  function pullBoard() {
    if (!db) return;
    db.ref("dungeonsBoard").on("value", function (snap) {
      var v = snap.val() || {};
      if (typeof v.classicMs === "number" && v.classicMs > 0 && (!board.classicMs || v.classicMs < board.classicMs)) board.classicMs = v.classicMs;
      if (typeof v.nightmareMs === "number" && v.nightmareMs > 0 && (!board.nightmareMs || v.nightmareMs < board.nightmareMs)) board.nightmareMs = v.nightmareMs;
      if (typeof v.chillMs === "number" && v.chillMs > 0 && (!board.chillMs || v.chillMs < board.chillMs)) board.chillMs = v.chillMs;
      if (typeof v.endlessFloor === "number" && v.endlessFloor > board.endlessFloor) board.endlessFloor = v.endlessFloor;
      try { localStorage.setItem(BOARD_KEY, JSON.stringify(board)); } catch (e) {}
    }, function () {});
  }
  function noteBoard(state) {
    var key, ms, floor;
    if (!state) return;
    key = state.phase + ":" + (state.loop || 1) + ":" + Math.round((state.runT || 0) * 10);
    if (recorded === key) return;
    recorded = key;
    ms = Math.round((state.runT || 0) * 1000);
    floor = ((state.loop || 1) - 1) * 4 + (state.level || 0) + 1;
    if (state.phase === "victory" && (state.loop || 1) <= 1) {
      if (state.diff === "classic" && ms > 0 && (!board.classicMs || ms < board.classicMs)) board.classicMs = ms;
      if (state.diff === "nightmare" && ms > 0 && (!board.nightmareMs || ms < board.nightmareMs)) board.nightmareMs = ms;
      if (state.diff === "chill" && ms > 0 && (!board.chillMs || ms < board.chillMs)) board.chillMs = ms;
    }
    if ((state.loop || 1) > 1 && floor > board.endlessFloor) board.endlessFloor = floor;
    writeBoard();
  }
  function paintDiff() {
    var btns, n, d;
    if (!els["tv-diff"]) return;
    btns = els["tv-diff"].getElementsByTagName("button");
    for (n = 0; n < btns.length; n++) {
      d = btns[n].getAttribute("data-diff");
      if (d === DIFF) btns[n].className = "tv-btn tv-focus is-on";
      else btns[n].className = "tv-btn tv-focus";
    }
  }
  function paintTwist(el, on, label) {
    if (!el) return;
    el.textContent = label + (on ? ": On" : ": Off");
    el.setAttribute("aria-pressed", on ? "true" : "false");
    el.className = "tv-btn tv-focus tv-twist" + (on ? " is-on" : "");
  }
  function paintSettings() {
    var bits = [];
    paintDiff();
    paintTwist(els["tv-haz"], HAZ_ON, "Hazards");
    paintTwist(els["tv-boons"], BOON_ON, "Boons");
    paintTwist(els["tv-minis"], MINI_ON, "Mini-bosses");
    if (DIFF !== "classic") bits.push(DIFF === "chill" ? "Chill" : "Nightmare");
    if (!HAZ_ON) bits.push("No hazards");
    if (!BOON_ON) bits.push("No boons");
    if (!MINI_ON) bits.push("No mini-bosses");
    if (els["tv-set-pill"]) {
      setText(els["tv-set-pill"], bits.join(" · "));
      show(els["tv-set-pill"], bits.length > 0);
    }
    show(els["tv-settings-panel"], SETTINGS_OPEN);
  }
  function openSettings(on) {
    SETTINGS_OPEN = !!on;
    paintSettings();
  }
  function beginEndless() {
    if (!sim || sim.phase !== "victory") return;
    E.beginEndless(sim);
    recorded = "";
    show(els["tv-again"], false);
    show(els["tv-endless"], false);
    publish(true);
    if (window.DungeonSound) window.DungeonSound.unlock();
  }
  readBoard();
  paintSettings();
  if (els["tv-diff"]) els["tv-diff"].addEventListener("click", function (ev) {
    var btn = ev.target;
    var d;
    while (btn && btn !== els["tv-diff"]) {
      if (btn.getAttribute && btn.getAttribute("data-diff")) break;
      btn = btn.parentNode;
    }
    if (!btn || !btn.getAttribute) return;
    d = btn.getAttribute("data-diff");
    if (d !== "chill" && d !== "classic" && d !== "nightmare") return;
    DIFF = d;
    paintSettings();
    publishLobby();
  });
  if (els["tv-settings"]) els["tv-settings"].addEventListener("click", function () { openSettings(true); });
  if (els["tv-settings-close"]) els["tv-settings-close"].addEventListener("click", function () { openSettings(false); });
  if (els["tv-haz"]) els["tv-haz"].addEventListener("click", function () { HAZ_ON = !HAZ_ON; paintSettings(); publishLobby(); });
  if (els["tv-boons"]) els["tv-boons"].addEventListener("click", function () { BOON_ON = !BOON_ON; paintSettings(); publishLobby(); });
  if (els["tv-minis"]) els["tv-minis"].addEventListener("click", function () { MINI_ON = !MINI_ON; paintSettings(); publishLobby(); });

  els["tv-start"].addEventListener("click", begin);
  els["tv-again"].addEventListener("click", begin);
  if (els["tv-endless"]) els["tv-endless"].addEventListener("click", beginEndless);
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

  function startSim() {
    var n = parseInt(param("players") || "1", 10);
    var raw = String(param("cls") || "").split(",");
    var names = ["Ada", "Bo", "Caz", "Dee"];
    var i, hero;
    if (isNaN(n) || n < 1) n = 1;
    if (n > 4) n = 4;
    SIM_FAST = parseInt(param("fast") || "1", 10);
    if (isNaN(SIM_FAST) || SIM_FAST < 1) SIM_FAST = 1;
    if (SIM_FAST > 10) SIM_FAST = 10;
    simRoster = [];
    simGone = {};
    for (i = 0; i < n; i++) {
      hero = parseInt(raw[i], 10);
      if (isNaN(hero)) hero = i % 6;
      simRoster.push({ id: "bot" + i, name: names[i] || "Hero", color: i, cls: hero, joined: i });
    }
    show(els["tv-msg"], false);
    show(els.lobby, false);
    sim = E.create();
    E.start(sim, roster(), param("diff") || "classic");
    window.__DUNGEON_PAUSE = function (v) { simPaused = v ? true : false; };
    window.__DUNGEON_FAST = function (n) {
      n = parseInt(n, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > 10) n = 10;
      SIM_FAST = n;
    };
    window.__DUNGEON_DOWN = function (index) {
      var p = sim && sim.players[index];
      if (!p || p.down) return;
      p.hp = 0;
      p.down = true;
      p.revive = 0;
    };
    window.__DUNGEON_LEAVE = function (index) {
      if (!simRoster[index]) return;
      simGone[simRoster[index].id] = 1;
    };
  }

  function boot() {
    if (SIM) {
      if (!E || !A) {
        message("Couldn't load the game. Reload the page.");
        return;
      }
      startSim();
      if (DEBUG) expose();
      window.requestAnimationFrame(loop);
      return;
    }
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
    pullBoard();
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
