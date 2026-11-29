/* Wild Halls: the TV view.
   Written in ES5 on purpose. Samsung Tizen TV browsers run old Chromium
   (Tizen 4 is about Chromium 56), so: var/function only, no arrows,
   template strings, optional chaining, or modules. Firebase is the
   namespaced 8.x SDK, which is ES5. Data shape: see app.js.
   Opening halls.html with no room creates one (the TV is rooms/{code}/tvId).
   Phones join; the first one in (or whoever taps I'm hosting) is the host.
   The TV's Start button writes halls/start; the host's phone runs the game. */
(function () {
  "use strict";

  /* Keep in sync with firebaseConfig in auth.js. */
  var CONFIG = {
    apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
    authDomain: "game-night-hub-sr.firebaseapp.com",
    databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
    projectId: "game-night-hub-sr",
    appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
    messagingSenderId: "364430667607"
  };
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var DATA = window.WILD_HALLS || {};

  function $(id) { return document.getElementById(id); }

  var els = {};
  ["tv-room", "tv-full", "tv-change", "tv-entry", "tv-form", "tv-code", "tv-msg", "tv-msg-text",
    "tv-lobby", "tv-code-big", "tv-link", "tv-count", "tv-chips", "tv-pack", "tv-qr",
    "tv-game", "tv-meta", "tv-clock", "tv-stage", "tv-art", "tv-who", "tv-name", "tv-badge",
    "tv-line", "tv-hp", "tv-hp-fill", "tv-hp-label", "tv-side-kicker", "tv-scores",
    "tv-join-small", "tv-over", "tv-over-kicker", "tv-winner", "tv-over-line", "tv-final",
    "tv-new", "tv-start", "tv-start-note", "tv-again"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var clockTimer = 0;
  var qrFor = "";
  var wakeLock = null;
  var uid = "";
  var creating = false;
  var startAsked = 0;
  var ROOM_KEY = "gn-halls-tv-room";
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

  function typeInfo(id) {
    return (DATA.typeInfo && DATA.typeInfo(id)) || { id: id, name: id, color: "#e8b84a", ink: "#2a1e08" };
  }
  function creature(id) { return DATA.creature ? DATA.creature(id) : null; }
  function hallInfo(n) { return DATA.hallInfo ? DATA.hallInfo(n) : null; }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function show(el, on) {
    if (!el) return;
    if (on) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }

  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }

  function normalizeCode(value) {
    return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  }

  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "").slice(0, 16);
    return name || "Player";
  }

  function useEmulator() {
    var host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) {
      return param("emu") === "1";
    }
  }
  var EMU = useEmulator();

  function baseDir() {
    return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
  }

  function joinUrl(roomCode) {
    return baseDir() + "companions/halls/?room=" + roomCode + (EMU ? "&emu=1" : "");
  }

  function serverNow() { return Date.now() + offset; }

  var SCREENS = ["tv-entry", "tv-msg", "tv-lobby", "tv-game", "tv-over"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], id !== "tv-entry");
    if (id === "tv-entry") {
      setTimeout(function () { try { els["tv-code"].focus(); } catch (e) {} }, 0);
    }
  }

  function message(text) {
    setText(els["tv-msg-text"], text);
    screen("tv-msg");
  }

  function drawQr(text) {
    var canvas = els["tv-qr"];
    if (!canvas || typeof window.qrcode !== "function") return;
    if (qrFor === text + "|" + canvas.clientWidth) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount();
    var quiet = 4;
    var total = count + quiet * 2;
    var css = canvas.clientWidth || 480;
    var ratio = window.devicePixelRatio || 1;
    var cell = Math.max(2, Math.floor((css * ratio) / total));
    var size = cell * total;
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000000";
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
      }
    }
    canvas.setAttribute("data-url", text);
    qrFor = text + "|" + canvas.clientWidth;
  }

  function playerRows(players) {
    var rows = [];
    Object.keys(players || {}).forEach(function (pid) {
      var row = players[pid] || {};
      rows.push({
        pid: pid,
        name: cleanName(row.name),
        joined: typeof row.joined === "number" ? row.joined : 0
      });
    });
    rows.sort(function (a, b) {
      return (a.joined - b.joined) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    return rows;
  }

  function rosterList(pid) {
    var bag = ((room && room.halls && room.halls.roster) || {})[pid] || {};
    var out = [];
    ["1", "2", "3", "4"].forEach(function (slot) {
      var row = bag[slot];
      if (!row || !row.id) return;
      var info = creature(row.id);
      out.push({
        slot: slot,
        id: row.id,
        name: info ? info.name : row.id,
        mark: info ? info.mark : "?",
        typ: info ? info.typ : "",
        hp: typeof row.hp === "number" ? row.hp : 0,
        maxHp: typeof row.maxHp === "number" ? row.maxHp : 1
      });
    });
    return out;
  }

  function paintBadge(el, typ) {
    if (!typ) { show(el, false); return; }
    var info = typeInfo(typ);
    setText(el, info.name);
    el.style.background = info.color;
    el.style.color = info.ink;
    show(el, true);
  }

  function paintArt(mark, typ) {
    setText(els["tv-art"], mark || "");
    els["tv-art"].className = "tv-art" + (typ ? " is-" + typ : "");
  }

  function paintHp(cur, max) {
    if (typeof cur !== "number" || typeof max !== "number" || max <= 0) {
      show(els["tv-hp"], false);
      show(els["tv-hp-label"], false);
      return;
    }
    var pct = Math.max(0, Math.min(100, Math.round((cur / max) * 100)));
    els["tv-hp-fill"].style.width = pct + "%";
    els["tv-hp"].className = "tv-hp" + (pct <= 25 ? " is-low" : "");
    setText(els["tv-hp-label"], cur + " / " + max);
    show(els["tv-hp"], true);
    show(els["tv-hp-label"], true);
  }

  function teamHtml(rows, turn, picks) {
    if (!rows.length) return '<li class="tv-empty">No players yet</li>';
    return rows.map(function (row) {
      var list = rosterList(row.pid);
      var names = list.map(function (c) {
        return c.mark + (c.hp <= 0 ? "" : "");
      }).join(" ");
      var picked = picks && picks[row.pid] ? " is-turn" : "";
      var isTurn = turn && row.pid === turn ? " is-turn" : picked;
      return '<li class="tv-score' + isTurn + '"><span class="tv-who-name">' + esc(row.name) +
        '</span><span class="tv-crits">' + (names || "—") + "</span></li>";
    }).join("");
  }

  function formatClock(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    return String(sec);
  }

  function paintClock() {
    var h = room && room.halls;
    var el = els["tv-clock"];
    var stage = h && h.stage;
    var ends = h && typeof h.endsAt === "number" ? h.endsAt : 0;
    var showClock = (stage === "catch" || stage === "battle") && ends > 0;
    if (!showClock) {
      show(el, false);
      return;
    }
    var left = ends - serverNow();
    show(el, true);
    setText(el, left <= 0 ? "!" : formatClock(left));
    el.className = "tv-clock" + (left <= 3000 ? " is-urgent" : "");
  }

  function startClock() {
    if (clockTimer) return;
    clockTimer = setInterval(paintClock, 200);
  }

  function render() {
    if (!room) return;
    var h = room.halls || {};
    var stage = h.stage || "lobby";
    var players = playerRows(room.players);
    setText(els["tv-room"], "Room " + code);
    setText(els["tv-join-small"], "Join with code " + code);

    if (stage === "lobby") {
      screen("tv-lobby");
      setText(els["tv-code-big"], code);
      var url = joinUrl(code);
      setText(els["tv-link"], url.replace(/^https?:\/\//, ""));
      drawQr(url);
      setText(els["tv-count"], players.length ? players.length + (players.length === 1 ? " player in" : " players in") : "Waiting for players");
      els["tv-chips"].innerHTML = players.map(function (row) {
        var host = row.pid === room.hostId;
        return '<li class="tv-chip' + (host ? " is-host" : "") + '">' + esc(row.name) + (host ? ' <span class="tv-host-tag">host</span>' : "") + "</li>";
      }).join("");
      paintStart(players, els["tv-start"], els["tv-start-note"]);
      return;
    }

    if (stage === "victory" || stage === "defeat") {
      screen("tv-over");
      setText(els["tv-over-kicker"], stage === "victory" ? "The three halls" : "Not this time");
      setText(els["tv-winner"], stage === "victory" ? "The halls are yours!" : "The keeper stands");
      setText(els["tv-over-line"], stage === "victory" ?
        "Everyone's creatures pulled together. Play again whenever you're ready." :
        "The team made a good run. Rest, then try the halls again.");
      els["tv-final"].innerHTML = teamHtml(players, "", null);
      paintStart(players, els["tv-again"], null);
      return;
    }

    screen("tv-game");
    els["tv-scores"].innerHTML = teamHtml(players, h.turn, h.picks);
    paintClock();

    if (stage === "catch" || stage === "result") {
      renderCatch(h, stage, players);
      return;
    }
    if (stage === "roster") {
      renderRoster(h, players);
      return;
    }
    renderBattle(h, stage, players);
  }

  function turnName(h, players) {
    for (var i = 0; i < players.length; i++) if (players[i].pid === h.turn) return players[i].name;
    return "Someone";
  }

  function renderCatch(h, stage, players) {
    var info = creature(h.wild && h.wild.id);
    var typ = (h.wild && h.wild.typ) || (info && info.typ) || "";
    var round = typeof h.round === "number" ? h.round : 1;
    var total = DATA.CATCH_ROUNDS || 3;
    setText(els["tv-meta"], "Catch  ·  Round " + round + " of " + total);
    setText(els["tv-side-kicker"], "The team");
    if (!info) {
      paintArt("?", "");
      setText(els["tv-who"], "");
      setText(els["tv-name"], "A rustle in the brush");
      paintBadge(els["tv-badge"], "");
      setText(els["tv-line"], turnName(h, players) + " is up.");
      paintHp();
      return;
    }
    paintArt(info.mark, typ);
    paintBadge(els["tv-badge"], typ);
    paintHp();
    if (stage === "result" && h.result) {
      setText(els["tv-who"], h.result.ok ? "Caught" : "Slipped away");
      setText(els["tv-name"], info.name);
      setText(els["tv-line"], h.result.ok ?
        cleanName(h.result.name) + " added " + info.name + " to the team." :
        cleanName(h.result.name) + " almost had it. Next toss.");
      return;
    }
    setText(els["tv-who"], "A wild creature");
    setText(els["tv-name"], info.name);
    setText(els["tv-line"], turnName(h, players) + " — toss your charm!");
  }

  function renderRoster(h, players) {
    var next = hallInfo(typeof h.hall === "number" && h.hall >= 1 ? h.hall : 1);
    setText(els["tv-meta"], "The team is ready");
    setText(els["tv-side-kicker"], "Rosters");
    paintArt(next ? next.mark : "🚪", next ? next.typ : "");
    setText(els["tv-who"], next ? "Up next" : "The halls");
    setText(els["tv-name"], next ? next.name : "The halls");
    paintBadge(els["tv-badge"], next ? next.typ : "");
    setText(els["tv-line"], next ? next.line : "Take a look at your team, then head in.");
    paintHp();
  }

  function renderBattle(h, stage, players) {
    var hall = hallInfo(h.hall || 1);
    var boss = h.boss || {};
    var typ = boss.typ || (hall && hall.typ) || "";
    setText(els["tv-meta"], (hall ? hall.name : "A hall") + "  ·  the team vs " + (boss.name || (hall && hall.keeper) || "the keeper"));
    setText(els["tv-side-kicker"], "The team");
    paintArt(hall ? hall.mark : "🚪", typ);
    paintBadge(els["tv-badge"], typ);
    setText(els["tv-name"], boss.name || (hall && hall.keeper) || "The keeper");
    paintHp(typeof boss.hp === "number" ? boss.hp : 0, typeof boss.maxHp === "number" ? boss.maxHp : 0);
    if (stage === "clash" && h.clash && h.clash.text) {
      setText(els["tv-who"], "The clash");
      setText(els["tv-line"], h.clash.text);
      return;
    }
    setText(els["tv-who"], hall ? hall.name : "A hall");
    var nPicked = 0;
    Object.keys(h.picks || {}).forEach(function (pid) {
      if (h.picks[pid] && h.picks[pid].a === h.attempt) nPicked++;
    });
    setText(els["tv-line"], nPicked + " of " + players.length + " ready. Strike, Guard, or Cheer.");
  }

  function paintStart(players, btn, note) {
    var h = (room && room.halls) || {};
    var hostIn = !!(room && room.hostId && room.players && room.players[room.hostId]);
    var pending = startAsked && h.start && h.start >= startAsked - 5000;
    var text = "";
    if (!players.length) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (pending) text = "Starting on the host's phone…";
    btn.disabled = !players.length || !hostIn || !!pending;
    if (note) setText(note, text);
    if (btn.disabled && document.activeElement === btn) {
      try { btn.blur(); } catch (e) {}
    }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body)) {
      try { btn.focus(); } catch (e2) {}
    }
  }

  function askStart() {
    if (!roomRef || !room) return;
    startAsked = serverNow();
    roomRef.child("halls/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }

  function randomCode() {
    var out = "";
    for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    return out;
  }

  function savedRoom() {
    try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; }
  }

  function saveRoom(value) {
    try { localStorage.setItem(ROOM_KEY, value); } catch (e) {}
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
      return {
        createdAt: firebase.database.ServerValue.TIMESTAMP,
        tvId: uid,
        phase: "locked",
        round: 1,
        game: "halls",
        halls: { stage: "lobby" }
      };
    }, function (error, committed) {
      if (error || !committed) {
        createRoom(tries + 1);
        return;
      }
      creating = false;
      saveRoom(next);
      watch(next);
    }, false);
  }

  function openRoom() {
    var last = savedRoom();
    if (last.length !== 4) {
      createRoom(0);
      return;
    }
    message("Opening a room…");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      var alive = data && data.tvId === uid && data.game === "halls" &&
        !(typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS);
      if (alive) watch(last);
      else createRoom(0);
    }, function () {
      createRoom(0);
    });
  }

  function leave() {
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    code = "";
    qrFor = "";
    setText(els["tv-room"], "");
    try { history.replaceState(null, "", location.pathname + (EMU ? "?emu=1" : "")); } catch (e) {}
    screen("tv-entry");
    els["tv-code"].value = "";
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    try { history.replaceState(null, "", location.pathname + "?room=" + code + (EMU ? "&emu=1" : "")); } catch (e) {}
    message("Finding room " + code + "…");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) {
        room = null;
        message("No room " + code + ". Press Change room to open a new one.");
        return;
      }
      var data = snap.val() || {};
      if (typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) {
        message("Room " + code + " has expired. Press Change room to open a new one.");
        return;
      }
      if (data.game !== "halls") {
        message("Room " + code + " isn't a Wild Halls room.");
        return;
      }
      room = data;
      render();
    }, function () {
      message("Lost the connection. Check the TV's internet.");
    });
  }

  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if ((el.offsetWidth || el.offsetHeight) && !el.disabled) out.push(el);
    }
    return out;
  }

  document.addEventListener("keydown", function (event) {
    var key = event.key || "";
    var kc = event.keyCode;
    var back = key === "ArrowUp" || key === "ArrowLeft" || kc === 37 || kc === 38;
    var fwd = key === "ArrowDown" || key === "ArrowRight" || kc === 39 || kc === 40;
    if (!back && !fwd) return;
    var active = document.activeElement;
    if (active && active.tagName === "INPUT" && (kc === 37 || kc === 39) && active.value) return;
    var list = focusables();
    if (!list.length) return;
    var at = list.indexOf(active);
    var next = at === -1 ? 0 : (at + (fwd ? 1 : -1) + list.length) % list.length;
    list[next].focus();
    event.preventDefault();
  });

  els["tv-code"].addEventListener("input", function () {
    var next = normalizeCode(els["tv-code"].value);
    if (els["tv-code"].value !== next) els["tv-code"].value = next;
  });

  els["tv-form"].addEventListener("submit", function (event) {
    event.preventDefault();
    var next = normalizeCode(els["tv-code"].value);
    if (next.length !== 4) {
      els["tv-code"].focus();
      return;
    }
    try { els["tv-code"].blur(); } catch (e) {}
    watch(next);
  });

  els["tv-change"].addEventListener("click", leave);
  els["tv-new"].addEventListener("click", function () { createRoom(0); });
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);

  els["tv-full"].addEventListener("click", function () {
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

  function keepAwake() {
    try {
      if (!navigator.wakeLock || !navigator.wakeLock.request || wakeLock) return;
      navigator.wakeLock.request("screen").then(function (lock) {
        wakeLock = lock;
        lock.addEventListener("release", function () { wakeLock = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") keepAwake();
  });

  window.addEventListener("resize", function () {
    qrFor = "";
    if (room) render();
  });

  function boot() {
    if (!window.firebase) {
      message("Couldn't load. Check the TV's internet, then reload.");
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
      var value = snap.val();
      offset = typeof value === "number" ? value : 0;
    });
    keepAwake();
    startClock();
    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting…" : "Opening a room…");
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else openRoom();
    });
    auth.signInAnonymously().catch(function () {
      if (!started) message("Couldn't connect. Check the TV's internet, then reload.");
    });
  }

  boot();
})();
