/* Ring Out phone controller. ES5, Firebase 8 namespaced SDK.
   A stick to steer and a DASH button. The TV runs the match. */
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
  var A = window.RingArt;
  var CIRC = 327;

  function $(id) { return document.getElementById(id); }
  var els = {};
  var ids = ["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-submit", "play", "play-av", "me-name", "me-code", "me-status", "portrait", "stick-wrap", "stick", "nub", "btn-dash", "dash-ring", "btn-again", "needs-tv", "ko-card", "ko-alive", "ko-time", "ranks", "match-hud", "hud-round", "hud-arena", "hud-wins", "hud-ring", "controls"];
  var i;
  for (i = 0; i < ids.length; i++) els[ids[i]] = $(ids[i]);

  var db = null;
  var auth = null;
  var uid = "";
  var code = "";
  var room = null;
  var roomRef = null;
  var offset = 0;
  var av = 0;
  var myName = "";
  var taken = {};
  var stickX = 0;
  var stickY = 0;
  var dashCount = 0;
  var rematchCount = 0;
  var lastSend = 0;
  var pointing = false;
  var snap = null;
  var lastAlive = true;
  var lastPhase = "";
  var wasLocked = false;
  var hubAuto = false;

  function setError(text) { if (els.error) els.error.textContent = text || ""; }
  function show(el, on) { if (el) el.hidden = !on; }
  function setText(el, text) { if (el) el.textContent = text; }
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
    return name;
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

  function savedName() {
    try { return cleanName(localStorage.getItem("gn-display-name") || ""); } catch (e) { return ""; }
  }

  function buzz(pattern) {
    if (!navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch (e) {}
  }

  function paintColors() {
    var boxes = [els["join-av"], els["play-av"]];
    var b, box, html, n, col, cls;
    if (!A) return;
    for (b = 0; b < boxes.length; b++) {
      box = boxes[b];
      if (!box) continue;
      html = "";
      for (n = 0; n < A.COLORS.length; n++) {
        col = A.COLORS[n].hex;
        cls = n === av ? "is-on" : "";
        if (taken[n]) cls += " is-taken";
        html += '<button type="button" data-av="' + n + '" class="' + cls + '" style="background:' + col + '" aria-label="Color ' + (n + 1) + '"></button>';
      }
      box.innerHTML = html;
    }
  }

  function firstFree() {
    var n;
    for (n = 0; n < A.COLORS.length; n++) if (!taken[n]) return n;
    return 0;
  }

  function seatIndex(players) {
    var ids = [];
    var pid, row, n;
    players = players || {};
    for (pid in players) {
      if (!players.hasOwnProperty(pid)) continue;
      row = players[pid] || {};
      if (!row.name) continue;
      ids.push(pid);
    }
    if (ids.indexOf(uid) < 0) ids.push(uid);
    ids.sort(function (a, b) {
      var ja = (players[a] && players[a].joined) || 0;
      var jb = (players[b] && players[b].joined) || 0;
      return (ja - jb) || (a < b ? -1 : 1);
    });
    for (n = 0; n < ids.length; n++) if (ids[n] === uid) return n;
    return 0;
  }

  function settleFromRoom(players) {
    var pid, row, clash = false, nextAv;
    for (pid in players) {
      if (!players.hasOwnProperty(pid) || pid === uid) continue;
      row = players[pid] || {};
      if (row.name && row.av === av) clash = true;
    }
    if (!clash) return;
    noteTaken(players);
    nextAv = firstFree();
    if (nextAv === av) return;
    av = nextAv;
    if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/av").set(av);
    paintColors();
    applyMe();
  }

  function settleHubLooks(value) {
    window.setTimeout(function () {
      if (!db || !uid) return;
      db.ref("rooms/" + value + "/players").once("value", function (snapPlayers) {
        var players = snapPlayers.val() || {};
        var nextAv = seatIndex(players) % A.COLORS.length;
        if (nextAv !== av) {
          av = nextAv;
          db.ref("rooms/" + value + "/players/" + uid + "/av").set(av);
          paintColors();
          applyMe();
        }
      });
    }, 450);
  }

  function applyMe() {
    var col = A.colorOf(av);
    var pad = els.play;
    if (!pad) return;
    pad.style.setProperty("--me", col.hex);
    pad.style.setProperty("--me-dark", col.dark);
    pad.style.setProperty("--me-ink", col.ink);
    pad.style.background = "linear-gradient(180deg, " + col.hex + " 0px, #12080c 168px)";
  }

  function showGate(pref) {
    show(els.connect, false);
    show(els.play, false);
    show(els.gate, true);
    if (pref) els["join-code"].value = pref;
    if (!els["join-name"].value) els["join-name"].value = savedName();
    show(els["needs-tv"], !pref);
    paintColors();
    refreshSubmit();
  }

  function refreshSubmit() {
    var ok = normalizeCode(els["join-code"].value).length === 4 && !!cleanName(els["join-name"].value);
    els["join-submit"].disabled = !ok;
  }

  function noteTaken(players) {
    var pid, row;
    taken = {};
    if (!players) return;
    for (pid in players) {
      if (!players.hasOwnProperty(pid) || pid === uid) continue;
      row = players[pid] || {};
      if (!row.name || row.on === false) continue;
      if (typeof row.av === "number") taken[row.av] = true;
    }
    if (taken[av]) av = firstFree();
    paintColors();
  }

  function peekColors(value) {
    if (!db || value.length !== 4) return;
    db.ref("rooms/" + value + "/players").once("value", function (snapPlayers) {
      noteTaken(snapPlayers.val() || {});
    });
  }

  function sendInput(force) {
    var now, x, y;
    if (!db || !code || !uid) return;
    now = Date.now();
    if (!force && now - lastSend < 70) return;
    lastSend = now;
    x = Math.round(stickX * 100);
    y = Math.round(stickY * 100);
    if (x > 100) x = 100;
    if (x < -100) x = -100;
    if (y > 100) y = 100;
    if (y < -100) y = -100;
    db.ref("rooms/" + code + "/ringout/in/" + uid).set({ x: x, y: y, d: dashCount, r: rematchCount });
  }

  function colorKey(roomCode) { return "gn-ringout-av-" + (roomCode || code); }
  function saveAv() {
    try { sessionStorage.setItem(colorKey(), String(av)); } catch (e) {}
  }
  function loadAv(roomCode) {
    var n;
    try { n = parseInt(sessionStorage.getItem(colorKey(roomCode)), 10); } catch (e) { n = NaN; }
    return !isNaN(n) && n >= 0 ? n : null;
  }

  function markOnline() {
    var base;
    if (!db || !code || !uid) return;
    base = db.ref("rooms/" + code + "/players/" + uid);
    base.child("on").onDisconnect().set(false);
    base.child("offAt").onDisconnect().set(firebase.database.ServerValue.TIMESTAMP);
    base.update({ on: true, offAt: null, beat: firebase.database.ServerValue.TIMESTAMP });
  }

  /* A playlist handoff can drop the previous page after this phone has
     already joined. If this phone is still here, put the same seat back. */
  function restoreSeat() {
    var mine, saved, patch;
    if (!db || !code || !uid || !myName) return;
    if (!room || (room.game && room.game !== GAME)) return;
    mine = room.players && room.players[uid];
    if (mine && mine.name && mine.on !== false) {
      if (typeof mine.av === "number") av = mine.av;
      saveAv();
      return;
    }
    if (mine && typeof mine.av === "number") av = mine.av;
    else {
      saved = loadAv();
      if (saved != null) av = saved;
    }
    saveAv();
    patch = {
      name: myName,
      av: av,
      on: true,
      offAt: null,
      beat: firebase.database.ServerValue.TIMESTAMP,
      joined: mine && typeof mine.joined === "number" ? mine.joined : firebase.database.ServerValue.TIMESTAMP,
      score: mine && typeof mine.score === "number" ? mine.score : 0
    };
    db.ref("rooms/" + code + "/players/" + uid).update(patch).then(function () {
      markOnline();
      applyMe();
    }).catch(function () {});
  }

  function lifeSync() {
    var st;
    if (!window.GnLife || !room || !code) return;
    st = (room.ringout && room.ringout.stage) || "lobby";
    window.GnLife.sync(room, {
      side: "phone",
      code: code,
      uid: uid,
      game: GAME,
      stage: st,
      inGame: st === "play",
      over: st === "over",
      isHost: false,
      name: myName,
      anon: !auth.currentUser || !!auth.currentUser.isAnonymous,
      now: serverNow,
      write: function (patch) { return db.ref("rooms/" + code).update(patch); }
    });
  }

  function watch() {
    if (roomRef) roomRef.off();
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snapRoom) {
      if (!snapRoom.exists()) {
        setError("This room is gone.");
        return;
      }
      room = snapRoom.val() || {};
      if (room.game && room.game !== GAME) {
        var hop = window.HUB && window.HUB.hop && window.HUB.hop(room.game, location.href, code, myName, EMU);
        if (hop) { location.replace(hop); return; }
        setError("That code is a different game.");
        return;
      }
      if (room.house && window.GnHouse && window.GnHouse.adopt) window.GnHouse.adopt(room.house);
      restoreSeat();
      renderPlay();
      lifeSync();
    });
  }

  function mineFromSnap() {
    var n;
    if (!snap || !snap.p) return null;
    for (n = 0; n < snap.p.length; n++) if (snap.p[n].id === uid) return snap.p[n];
    return null;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function ordinal(n) {
    var v = n % 100;
    if (v >= 11 && v <= 13) return n + "th";
    v = n % 10;
    if (v === 1) return n + "st";
    if (v === 2) return n + "nd";
    if (v === 3) return n + "rd";
    return n + "th";
  }

  function powerName(pw) {
    if (pw === "heavy") return "Heavy";
    if (pw === "turbo") return "Turbo";
    if (pw === "shock") return "Blast";
    return "";
  }

  function ranked(list) {
    var rows = [];
    var n, place;
    for (n = 0; n < list.length; n++) rows.push(list[n]);
    rows.sort(function (a, b) {
      var d = (b.w || 0) - (a.w || 0);
      var an, bn;
      if (d) return d;
      an = a.nm || "";
      bn = b.nm || "";
      if (an < bn) return -1;
      if (an > bn) return 1;
      return 0;
    });
    place = 1;
    for (n = 0; n < rows.length; n++) {
      if (n > 0 && (rows[n].w || 0) !== (rows[n - 1].w || 0)) place = n + 1;
      rows[n].place = place;
    }
    return rows;
  }

  function placeOf(rows, id) {
    var n;
    for (n = 0; n < rows.length; n++) if (rows[n].id === id) return rows[n].place || (n + 1);
    return 0;
  }

  function paintAlive(rows) {
    var html = "";
    var n, row, col;
    if (!els["ko-alive"]) return;
    for (n = 0; n < rows.length; n++) {
      row = rows[n];
      if (!row.a) continue;
      col = A.colorOf(row.c || 0).hex;
      html += '<li><i style="background:' + col + '"></i>' + esc(row.nm || "Fighter") + "</li>";
    }
    if (!html) html = '<li>Ring is clear</li>';
    if (els["ko-alive"].innerHTML !== html) els["ko-alive"].innerHTML = html;
  }

  function paintRanks(rows) {
    var html = "";
    var n, row, col;
    if (!els.ranks) return;
    for (n = 0; n < rows.length; n++) {
      row = rows[n];
      col = A.colorOf(row.c || 0).hex;
      html += '<li><span class="ro-rank-place">' + ordinal(row.place) + '</span><i class="ro-rank-dot" style="background:' + col + '"></i><span class="ro-rank-name">' + esc(row.nm || "Fighter") + '</span><span class="ro-rank-score">' + (row.w || 0) + "</span></li>";
    }
    if (els.ranks.innerHTML !== html) els.ranks.innerHTML = html;
  }

  function lockControls(on) {
    if (els["btn-dash"]) els["btn-dash"].disabled = !!on;
    if (els.stick) els.stick.setAttribute("aria-disabled", on ? "true" : "false");
    if (on && !wasLocked) stickReset();
    wasLocked = !!on;
  }

  function renderPlay() {
    var node = (room && room.ringout) || {};
    var raw = node.s;
    var mine, rows, place;
    var phase, cd, status, knocked, waiting, locked, hidePad, aliveN, ringWord, E;
    E = window.RingEngine;
    if (typeof raw === "string" && raw) {
      try { snap = JSON.parse(raw); } catch (e) { snap = snap; }
    }
    mine = mineFromSnap();
    rows = snap && snap.p ? ranked(snap.p) : [];
    phase = snap && snap.ph ? snap.ph : "lobby";
    place = mine ? placeOf(rows, mine.id) : 0;
    cd = mine && typeof mine.cd === "number" ? mine.cd : 0;
    knocked = phase === "fight" && !!(mine && !mine.a);
    waiting = !mine && (phase === "fight" || phase === "count" || phase === "roundover");
    locked = knocked || waiting;
    hidePad = locked || phase === "over";
    if (els["dash-ring"]) els["dash-ring"].setAttribute("stroke-dashoffset", String(Math.round(CIRC * (locked ? 1 : cd))));
    if (els["btn-dash"]) {
      if (!locked && cd < 0.04) els["btn-dash"].className = "ro-dash is-ready";
      else els["btn-dash"].className = "ro-dash";
    }
    status = "Watch the TV";
    if (phase === "lobby") status = "Waiting in the lobby";
    else if (waiting) status = "Joining next round";
    else if (phase === "count") status = "Get ready";
    else if (knocked) status = "Knocked out. Spectating.";
    else if (phase === "fight") status = mine && mine.pw ? "Power: " + powerName(mine.pw) : "Stay in the ring";
    else if (phase === "roundover") status = snap.win ? snap.win + " holds the ring" : "Round over";
    else if (phase === "over") {
      if (snap.tie) {
        if (mine && place === 1) status = "Tied for 1st!";
        else status = snap.hd || ("Tie for 1st: " + (snap.tw || ""));
      } else if (mine && snap.mw && mine.nm === snap.mw) status = "You won!";
      else if (mine && place) status = "You placed " + ordinal(place);
      else status = snap.hd || ((snap.mw || "Winner") + " wins");
    }
    setText(els["me-status"], status);
    aliveN = 0;
    if (snap && snap.p) {
      for (i = 0; i < snap.p.length; i++) if (snap.p[i].a) aliveN += 1;
    }
    ringWord = "Waiting";
    if (phase === "fight") ringWord = (snap && snap.sd) ? "Sudden Death" : (aliveN + " alive · " + ((snap && snap.sh) ? "Shrinking" : "Open ring"));
    else if (phase === "count") ringWord = "Get ready";
    else if (phase === "roundover") ringWord = "Round over";
    else if (phase === "over") ringWord = "Match over";
    setText(els["hud-round"], "Round " + ((snap && snap.rd) || 1) + " / " + ((snap && snap.mr) || 5));
    setText(els["hud-arena"], (snap && snap.an) || "Classic Stone Ring");
    setText(els["hud-wins"], "Wins " + (mine && typeof mine.w === "number" ? mine.w : 0));
    setText(els["hud-ring"], ringWord);
    els.play.className = "ro-pad" + (knocked ? " is-ko" : "") + (waiting ? " is-wait" : "") + (phase === "over" ? " is-win" : "");
    lockControls(locked || hidePad);
    if (els.controls) els.controls.style.display = hidePad ? "none" : "";
    show(els["ko-card"], knocked);
    if (knocked) {
      paintAlive(snap.p || []);
      setText(els["ko-time"], snap && typeof snap.tm === "number" ? String(snap.tm) : "0");
    }
    show(els.ranks, phase === "over" && rows.length > 0);
    if (phase === "over") paintRanks(rows);
    show(els["btn-again"], phase === "over");
    if (els["play-av"]) show(els["play-av"], phase === "lobby" || phase === "over");
    if (room && room.players) {
      noteTaken(room.players);
      if ((phase === "lobby" || phase === "over") && hubAuto) settleFromRoom(room.players);
    }
    applyMe();
    if (mine && typeof mine.c === "number" && mine.c !== av) {
      av = mine.c;
      applyMe();
    }
    if (mine && lastAlive && !mine.a) buzz([20, 40, 30]);
    if (phase !== lastPhase && phase === "over") buzz([12, 40, 12, 40, 24]);
    lastAlive = !mine || !!mine.a;
    lastPhase = phase;
  }

  function joinRoom(value, name, auto) {
    hubAuto = !!auto;
    uid = (auth.currentUser && auth.currentUser.uid) || uid;
    db.ref("rooms/" + value).once("value", function (snapRoom) {
      var data, ref, block, mine;
      if (!snapRoom.exists()) {
        setError("No room with that code.");
        return;
      }
      data = snapRoom.val() || {};
      if (typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) {
        setError("That room has expired. Ask for a new code.");
        return;
      }
      if (data.game && data.game !== GAME) {
        var hop = window.HUB && window.HUB.hop && window.HUB.hop(data.game, location.href, value, name, EMU);
        if (hop) { location.replace(hop); return; }
        setError("That code is a different game.");
        return;
      }
      block = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
      if (block === "kicked") {
        if (window.GnHouse.showKicked) window.GnHouse.showKicked(name);
        setError("That name was removed. Ask the host to invite you back.");
        return;
      }
      if (block) {
        setError("That name is taken.");
        return;
      }
      mine = data.players && data.players[uid];
      noteTaken(data.players || {});
      if (auto) {
        if (mine && typeof mine.av === "number" && !taken[mine.av]) av = mine.av;
        else if (loadAv(value) != null && !taken[loadAv(value)]) av = loadAv(value);
        else av = seatIndex(data.players || {}) % A.COLORS.length;
        if (taken[av]) av = firstFree();
        paintColors();
      } else if (taken[av]) {
        av = firstFree();
        paintColors();
      }
      myName = name;
      ref = db.ref("rooms/" + value + "/players/" + uid);
      ref.set({
        name: name,
        score: mine && typeof mine.score === "number" ? mine.score : 0,
        joined: mine && typeof mine.joined === "number" ? mine.joined : firebase.database.ServerValue.TIMESTAMP,
        av: av,
        on: true,
        beat: firebase.database.ServerValue.TIMESTAMP
      }, function (err) {
        if (err) {
          setError("Couldn't join. " + (err.message || ""));
          return;
        }
        code = value;
        saveAv();
        settleHubLooks(value);
        try { localStorage.setItem("gn-display-name", name); } catch (e) {}
        try { history.replaceState(null, "", location.pathname + "?room=" + value + (EMU ? "&emu=1" : "")); } catch (e2) {}
        markOnline();
        setError("");
        show(els.gate, false);
        show(els.play, true);
        setText(els["me-name"], name);
        setText(els["me-code"], value);
        applyMe();
        document.title = name + " · " + value;
        sendInput(true);
        watch();
      });
    }, function () { setError("Couldn't reach the room."); });
  }

  function stickFrom(ev) {
    var rect = els.stick.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var dx = ev.clientX - cx;
    var dy = ev.clientY - cy;
    var max = rect.width * 0.36;
    var mag = Math.sqrt(dx * dx + dy * dy) || 1;
    if (mag > max) {
      dx = dx / mag * max;
      dy = dy / mag * max;
    }
    stickX = dx / max;
    stickY = dy / max;
    els.nub.style.left = (rect.width / 2 + dx) + "px";
    els.nub.style.top = (rect.height / 2 + dy) + "px";
    sendInput(false);
  }

  function stickReset() {
    pointing = false;
    stickX = 0;
    stickY = 0;
    els.nub.style.left = "50%";
    els.nub.style.top = "50%";
    sendInput(true);
  }

  els["stick-wrap"].addEventListener("pointerdown", function (ev) {
    pointing = true;
    try { els["stick-wrap"].setPointerCapture(ev.pointerId); } catch (e) {}
    stickFrom(ev);
    ev.preventDefault();
  });
  els["stick-wrap"].addEventListener("pointermove", function (ev) {
    if (!pointing) return;
    stickFrom(ev);
    ev.preventDefault();
  });
  els["stick-wrap"].addEventListener("pointerup", stickReset);
  els["stick-wrap"].addEventListener("pointercancel", stickReset);

  els["btn-dash"].addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    if (els.play.className.indexOf("is-ko") !== -1 || els.play.className.indexOf("is-wait") !== -1) return;
    dashCount += 1;
    sendInput(true);
    buzz(14);
  });
  els["btn-again"].addEventListener("click", function () {
    rematchCount += 1;
    sendInput(true);
  });

  function onColorClick(ev) {
    var btn = ev.target;
    var n, phase;
    while (btn && btn !== els["join-av"] && btn !== els["play-av"]) {
      if (btn.getAttribute && btn.getAttribute("data-av")) break;
      btn = btn.parentNode;
    }
    if (!btn || !btn.getAttribute || !btn.getAttribute("data-av")) return;
    n = parseInt(btn.getAttribute("data-av"), 10);
    if (isNaN(n) || taken[n]) return;
    if (els.play && !els.play.hidden) {
      phase = snap && snap.ph ? snap.ph : "lobby";
      if (phase !== "lobby" && phase !== "over") return;
    }
    av = n;
    paintColors();
    applyMe();
    if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/av").set(av);
  }
  els["join-av"].addEventListener("click", onColorClick);
  if (els["play-av"]) els["play-av"].addEventListener("click", onColorClick);
  els["join-code"].addEventListener("input", function () {
    var next = normalizeCode(els["join-code"].value);
    if (els["join-code"].value !== next) els["join-code"].value = next;
    setError("");
    refreshSubmit();
    if (next.length === 4) peekColors(next);
  });
  els["join-name"].addEventListener("input", function () {
    setError("");
    refreshSubmit();
  });
  els["join-form"].addEventListener("submit", function (ev) {
    var value, name;
    ev.preventDefault();
    value = normalizeCode(els["join-code"].value);
    name = cleanName(els["join-name"].value);
    if (value.length !== 4 || !name) return;
    if (!auth.currentUser) {
      setError("Still connecting. Try again in a moment.");
      return;
    }
    joinRoom(value, name, false);
  });

  function loopPortrait() {
    var c = els.portrait;
    if (c && els.play && !els.play.hidden) {
      A.bust(c.getContext("2d"), av);
    }
    window.requestAnimationFrame(loopPortrait);
  }

  function boot() {
    if (!window.firebase || !A) {
      setError("Couldn't load the game. Reload the page.");
      return;
    }
    var app = firebase.initializeApp(CONFIG);
    auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snapOff) {
      var v = snapOff.val();
      offset = typeof v === "number" ? v : 0;
    });
    var pref = normalizeCode(param("room") || param("code"));
    var named = cleanName(param("name"));
    auth.onAuthStateChanged(function (user) {
      if (!user) return;
      uid = user.uid;
      showGate(pref);
      if (named) els["join-name"].value = named;
      else if (!els["join-name"].value) els["join-name"].value = savedName();
      refreshSubmit();
      if (pref.length === 4) peekColors(pref);
      if (pref.length === 4) {
        db.ref("rooms/" + pref + "/players/" + uid).once("value", function (snapMe) {
          var mine = snapMe.val() || {};
          var useName = named || cleanName(mine.name);
          var savedAv = null;
          if (typeof mine.av === "number") av = mine.av;
          else {
            try { savedAv = parseInt(sessionStorage.getItem("gn-ringout-av-" + pref), 10); } catch (eAv) { savedAv = NaN; }
            if (!isNaN(savedAv) && savedAv >= 0) av = savedAv;
          }
          if (useName) joinRoom(pref, useName, true);
        }, function () { if (named) joinRoom(pref, named, true); });
      }
    });
    auth.signInAnonymously()["catch"](function () {
      show(els.connect, false);
      setError("Couldn't connect. Check your internet, then reload.");
    });
    window.requestAnimationFrame(loopPortrait);
    window.setInterval(function () {
      if (!db || !code || !uid) return;
      db.ref("rooms/" + code + "/players/" + uid + "/beat").set(firebase.database.ServerValue.TIMESTAMP);
    }, 4000);
  }
  boot();
})();
