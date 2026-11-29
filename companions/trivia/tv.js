/* TV Trivia: the TV view.
   Written in ES5 on purpose. Samsung Tizen TV browsers run old Chromium
   (Tizen 4 is about Chromium 56), so: var/function only, no arrows,
   template strings, optional chaining, or modules. Firebase is the
   namespaced 8.x SDK, which is ES5. Data shape: see app.js.
   Opening tv.html with no room creates one (the TV is rooms/{code}/tvId).
   Phones join; the first one in (or whoever taps I'm hosting) is the host.
   The TV's Start button writes trivia/start; the host's phone, which holds
   the questions and answers, sees it and starts the game. */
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

  function $(id) { return document.getElementById(id); }

  var els = {};
  ["tv-room", "tv-full", "tv-change", "tv-entry", "tv-form", "tv-code", "tv-msg", "tv-msg-text",
    "tv-lobby", "tv-code-big", "tv-link", "tv-count", "tv-chips", "tv-pack", "tv-qr",
    "tv-game", "tv-meta", "tv-clock", "tv-question", "tv-answer", "tv-buzz-kicker",
    "tv-buzz-name", "tv-buzz-rest", "tv-scores", "tv-join-small", "tv-over", "tv-winner", "tv-final",
    "tv-catband", "tv-wheel", "tv-new", "tv-start", "tv-start-note", "tv-again"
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
  var ROOM_KEY = "gn-tv-room";
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

  var CATS = window.TRIVIA_CATEGORIES || [];
  function catInfo(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return null;
  }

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

  /* Test-only emulator switch, honored on localhost only. */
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
    return baseDir() + "companions/trivia/?room=" + roomCode + (EMU ? "&emu=1" : "");
  }

  function serverNow() { return Date.now() + offset; }

  /* ---------- screens ---------- */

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

  /* ---------- QR ---------- */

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

  /* ---------- data helpers ---------- */

  function playerRows(players) {
    var rows = [];
    Object.keys(players || {}).forEach(function (pid) {
      var row = players[pid] || {};
      rows.push({
        pid: pid,
        name: cleanName(row.name),
        score: typeof row.score === "number" ? row.score : 0,
        joined: typeof row.joined === "number" ? row.joined : 0
      });
    });
    rows.sort(function (a, b) {
      return (b.score - a.score) || (a.joined - b.joined) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    return rows;
  }

  function buzzRows(trivia) {
    var rows = [];
    var buzzes = (trivia && trivia.buzzes) || {};
    Object.keys(buzzes).forEach(function (pid) {
      var row = buzzes[pid];
      if (!row || typeof row.at !== "number" || row.a !== trivia.attempt) return;
      rows.push({ pid: pid, name: cleanName(row.name), at: row.at });
    });
    rows.sort(function (a, b) { return (a.at - b.at) || (a.pid < b.pid ? -1 : 1); });
    return rows;
  }

  function wedgeCount(trivia, pid) {
    var mine = (trivia.wedges || {})[pid] || {};
    var n = 0;
    for (var i = 0; i < CATS.length; i++) if (mine[CATS[i].id] === true) n++;
    return n;
  }

  function wedgeHtml(rows, trivia, limit) {
    if (!rows.length) return '<li class="tv-empty">No players yet</li>';
    rows = rows.slice().sort(function (a, b) {
      return (wedgeCount(trivia, b.pid) - wedgeCount(trivia, a.pid)) || (a.joined - b.joined);
    });
    return rows.slice(0, limit).map(function (row) {
      var mine = (trivia.wedges || {})[row.pid] || {};
      var dots = CATS.map(function (c) {
        var on = mine[c.id] === true;
        return '<span class="tv-dot' + (on ? " is-on" : "") + '" style="border-color:' + c.color + (on ? ";background:" + c.color : "") + '"></span>';
      }).join("");
      return '<li class="tv-score tv-wscore' + (row.pid === trivia.turn ? " is-turn" : "") + '"><span class="tv-who">' + esc(row.name) +
        '</span><span class="tv-dots">' + dots + "</span></li>";
    }).join("");
  }

  function scoresHtml(rows, limit) {
    if (!rows.length) return '<li class="tv-empty">No players yet</li>';
    var top = rows[0].score;
    return rows.slice(0, limit).map(function (row, i) {
      var lead = row.score === top && top > 0 ? " is-lead" : "";
      return '<li class="tv-score' + lead + '"><span class="tv-rank">' + (i + 1) + '</span><span class="tv-who">' +
        esc(row.name) + '</span><span class="tv-pts">' + row.score + "</span></li>";
    }).join("");
  }

  function clockParts(timer) {
    if (!timer || (timer.status !== "run" && timer.status !== "pause")) return null;
    var left = timer.status === "run" ? timer.endsAt - serverNow() : timer.remainMs;
    if (typeof left !== "number" || isNaN(left)) return null;
    return { left: Math.max(0, left), running: timer.status === "run" };
  }

  function formatClock(ms) {
    var sec = Math.ceil(ms / 1000);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function paintClock() {
    var trivia = room && room.trivia;
    var el = els["tv-clock"];
    var parts = trivia && trivia.stage === "question" ? clockParts(trivia.timer) : null;
    if (!parts) {
      show(el, false);
      return;
    }
    show(el, true);
    var text = parts.left <= 0 ? "Time!" : formatClock(parts.left);
    setText(el, text);
    el.className = "tv-clock" + (parts.left <= 5000 ? " is-urgent" : "") + (parts.running ? "" : " is-paused");
  }

  function startClock() {
    if (clockTimer) return;
    clockTimer = setInterval(paintClock, 200);
  }

  /* ---------- render ---------- */

  function render() {
    if (!room) return;
    var trivia = room.trivia || {};
    var stage = trivia.stage || "lobby";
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
      var modeName = trivia.mode === "wedges" ? "Category wheel" : (trivia.pack || "");
      setText(els["tv-pack"], modeName ? "Up next: " + modeName + (room.hostId ? "  ·  the host picks the mode and pack" : "") : "");
      paintStart(players, els["tv-start"], els["tv-start-note"]);
      return;
    }

    if (stage === "over" && trivia.mode === "wedges") {
      screen("tv-over");
      var champ = null;
      for (var w = 0; w < players.length; w++) if (wedgeCount(trivia, players[w].pid) >= CATS.length) champ = players[w];
      setText(els["tv-winner"], champ ? champ.name + " wins!" : "Thanks for playing");
      els["tv-final"].innerHTML = wedgeHtml(players, trivia, 10);
      paintStart(players, els["tv-again"], null);
      return;
    }

    if (stage === "over") {
      screen("tv-over");
      var top = players.length ? players[0].score : 0;
      var winners = players.filter(function (row) { return row.score === top; });
      var line = !players.length ? "Thanks for playing" :
        winners.length > 1 ? "Tie: " + winners.map(function (w) { return w.name; }).join(" & ") :
        winners[0].name + " wins!";
      setText(els["tv-winner"], line);
      els["tv-final"].innerHTML = scoresHtml(players, 10);
      paintStart(players, els["tv-again"], null);
      return;
    }

    screen("tv-game");
    var band = els["tv-catband"];
    var cat = catInfo(trivia.cat);
    if (cat && (stage === "question" || stage === "reveal")) {
      setText(band, cat.name);
      band.style.background = cat.color;
      band.style.color = cat.ink;
      show(band, true);
    } else {
      show(band, false);
    }
    if (trivia.mode === "wedges") {
      renderWedges(trivia, stage, players);
      return;
    }
    show(els["tv-wheel"], false);
    var n = typeof trivia.n === "number" ? trivia.n : 0;
    var total = typeof trivia.total === "number" ? trivia.total : 0;
    setText(els["tv-meta"], (trivia.pack ? trivia.pack + "  ·  " : "") +
      (stage === "intro" ? total + " questions" : "Question " + (n + 1) + (total ? " of " + total : "")));
    els["tv-scores"].innerHTML = scoresHtml(players, 8);

    var q = els["tv-question"];
    if (stage === "intro") {
      setText(q, "Get ready!");
      q.className = "tv-question is-intro";
    } else {
      var text = String(trivia.q || "");
      setText(q, text);
      q.className = "tv-question" + (text.length > 160 ? " is-long" : text.length > 90 ? " is-mid" : "");
    }

    var answer = els["tv-answer"];
    if (stage === "reveal" && trivia.answer) {
      setText(answer, trivia.answer);
      show(answer, true);
    } else {
      show(answer, false);
    }

    var kicker = "";
    var name = "";
    var rest = "";
    var result = trivia.result;
    var rows = buzzRows(trivia);
    var resultHere = result && result.n === n;
    if (stage === "intro") {
      kicker = "Grab your phones";
      name = "Buzz when you know";
    } else if (stage === "reveal") {
      if (resultHere && result.ok) {
        kicker = "Correct";
        name = cleanName(result.name) + " +" + (result.pts || 1);
      } else {
        kicker = "Answer";
        name = "Nobody got it";
      }
    } else if (rows.length) {
      kicker = "Buzzed first";
      name = rows[0].name;
      if (rows.length > 1) {
        rest = rows.slice(1, 4).map(function (row) {
          return row.name + " +" + Math.max(0, Math.round(row.at - rows[0].at)) + " ms";
        }).join("   ");
      }
    } else if (trivia.open) {
      kicker = resultHere && result.ok === false ? cleanName(result.name) + " missed it" : "Buzzers open";
      name = resultHere && result.ok === false ? "Buzzers open" : "";
      if (!name) name = "Buzz in!";
    } else {
      var parts = clockParts(trivia.timer);
      kicker = "Buzzers closed";
      name = parts && parts.left <= 0 ? "Time's up" : "Hold on";
    }
    setText(els["tv-buzz-kicker"], kicker);
    setText(els["tv-buzz-name"], name);
    setText(els["tv-buzz-rest"], rest);
    els["tv-buzz-name"].className = "tv-buzz-name" + (rows.length && stage === "question" ? " is-first" : "");
    paintClock();
  }

  function renderWedges(trivia, stage, players) {
    var turnName = "";
    for (var i = 0; i < players.length; i++) if (players[i].pid === trivia.turn) turnName = players[i].name;
    var cat = catInfo(trivia.cat);
    var result = trivia.result && trivia.result.n === trivia.n ? trivia.result : null;
    setText(els["tv-meta"], "Category wheel  ·  " + (turnName ? turnName + "'s turn" : ""));
    els["tv-scores"].innerHTML = wedgeHtml(players, trivia, 8);
    var q = els["tv-question"];
    var wheel = els["tv-wheel"];
    var mine = (trivia.wedges || {})[trivia.turn] || {};
    var answer = els["tv-answer"];
    var kicker = "";
    var name = "";
    if (stage === "pick") {
      setText(q, turnName + ", pick a category");
      q.className = "tv-question is-pick";
      wheel.innerHTML = CATS.map(function (c) {
        var won = mine[c.id] === true;
        return '<li class="tv-wedge' + (won ? " is-won" : "") + '" style="border-color:' + c.color + (won ? "" : ";background:" + c.color + ";color:" + c.ink) + '">' +
          esc(c.name) + (won ? '<span class="tv-have">won</span>' : "") + "</li>";
      }).join("");
      show(wheel, true);
      show(answer, false);
      kicker = "On your phone";
      name = "Tap a color";
    } else {
      show(wheel, false);
      var text = String(trivia.q || "");
      setText(q, text);
      q.className = "tv-question" + (text.length > 160 ? " is-long" : text.length > 90 ? " is-mid" : "");
      if (stage === "reveal" && trivia.answer) {
        setText(answer, trivia.answer);
        show(answer, true);
      } else {
        show(answer, false);
      }
      if (stage === "reveal") {
        if (result && result.ok) {
          kicker = "Correct";
          name = result.pts && cat ? cleanName(result.name) + " wins " + cat.name : cleanName(result.name) + " already had it";
        } else {
          kicker = "Not this time";
          name = "Next turn";
        }
      } else {
        kicker = "Answering";
        name = turnName;
      }
    }
    setText(els["tv-buzz-kicker"], kicker);
    setText(els["tv-buzz-name"], name);
    setText(els["tv-buzz-rest"], "");
    els["tv-buzz-name"].className = "tv-buzz-name" + (stage === "question" ? " is-first" : "");
    paintClock();
  }

  /* Start lives on the TV too. It only asks: the host's phone holds the
     deck, sees trivia/start and runs the game. */
  function paintStart(players, btn, note) {
    var trivia = (room && room.trivia) || {};
    var hostIn = !!(room && room.hostId && room.players && room.players[room.hostId]);
    var pending = startAsked && trivia.start && trivia.start >= startAsked - 5000;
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
    roomRef.child("trivia/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }

  /* ---------- room ---------- */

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

  /* Make a fresh room owned by this TV. A transaction only claims a free
     code, so two TVs can never end up in the same room. */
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
        game: "trivia",
        trivia: { mode: "buzz", stage: "lobby", n: 0, attempt: 0, open: false, pts: 1, pack: "Movie Night" }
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

  /* Reopen this TV's last room if it is still alive, else make a new one. */
  function openRoom() {
    var last = savedRoom();
    if (last.length !== 4) {
      createRoom(0);
      return;
    }
    message("Opening a room…");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      var alive = data && data.tvId === uid && data.game === "trivia" &&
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
      if (data.game !== "trivia") {
        message("Room " + code + " isn't a trivia room.");
        return;
      }
      room = data;
      render();
    }, function () {
      message("Lost the connection. Check the TV's internet.");
    });
  }

  /* ---------- remote control ---------- */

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

  /* Keep the screen awake where the Wake Lock API exists (Chromium 84+).
     Older TVs ignore this; their own screen saver settings apply. */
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

  /* ---------- boot ---------- */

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
