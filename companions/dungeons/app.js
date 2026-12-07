/* Epstein Dungeons phone controller. ES5, Firebase 8 namespaced SDK.
   A stick, an Attack button, and an Ability button. The TV runs the fight. */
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
  var A = window.DungeonArt;

  function $(id) { return document.getElementById(id); }
  var els = {};
  var ids = ["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-submit", "play", "me-name", "me-code", "hearts", "portrait", "stick", "nub", "btn-atk", "btn-ab", "atk-cd", "ab-cd"];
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
  var atkCount = 0;
  var abCount = 0;
  var lastSend = 0;
  var pointing = false;
  var holdingAtk = false;
  var atkTimer = 0;
  var snap = null;

  function setError(text) { if (els.error) els.error.textContent = text || ""; }
  function show(el, on) { if (el) el.hidden = !on; }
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

  function paintColors() {
    var box = els["join-av"];
    var html = "";
    var n, col, cls;
    if (!box || !A) return;
    for (n = 0; n < A.COLORS.length; n++) {
      col = A.COLORS[n].hex;
      cls = n === av ? "is-on" : "";
      if (taken[n]) cls += " is-taken";
      html += '<button type="button" data-av="' + n + '" class="' + cls + '" style="background:' + col + '" aria-label="Color ' + (n + 1) + '"></button>';
    }
    box.innerHTML = html;
  }

  function firstFree() {
    var n;
    for (n = 0; n < A.COLORS.length; n++) if (!taken[n]) return n;
    return 0;
  }

  function applyMe() {
    var col = A.colorOf(av);
    var pad = els.play;
    if (!pad) return;
    pad.style.setProperty("--me", col.hex);
    pad.style.setProperty("--me-dark", col.dark);
    pad.style.setProperty("--me-ink", col.ink);
    pad.style.background = "linear-gradient(180deg, " + col.hex + " 0px, #140c1c 168px)";
  }

  function showGate(pref) {
    show(els.connect, false);
    show(els.play, false);
    show(els.gate, true);
    if (pref) els["join-code"].value = pref;
    if (!els["join-name"].value) els["join-name"].value = savedName();
    paintColors();
    refreshSubmit();
  }

  function refreshSubmit() {
    var ok = normalizeCode(els["join-code"].value).length === 4 && !!cleanName(els["join-name"].value);
    els["join-submit"].disabled = !ok;
  }

  function noteTaken(players) {
    var pid, row, used = {}, n;
    taken = {};
    if (!players) return;
    for (pid in players) {
      if (!players.hasOwnProperty(pid) || pid === uid) continue;
      row = players[pid] || {};
      if (!row.name || row.on === false) continue;
      if (typeof row.av === "number") {
        taken[row.av] = true;
        used[row.av] = true;
      }
    }
    if (taken[av]) av = firstFree();
    paintColors();
  }

  function peekColors(value) {
    if (!db || value.length !== 4) return;
    db.ref("rooms/" + value + "/players").once("value", function (snap) {
      noteTaken(snap.val() || {});
    });
  }

  function sendInput(force) {
    var now, x, y;
    if (!db || !code || !uid) return;
    now = Date.now();
    if (!force && now - lastSend < 80) return;
    lastSend = now;
    x = Math.round(stickX * 100);
    y = Math.round(stickY * 100);
    if (x > 100) x = 100;
    if (x < -100) x = -100;
    if (y > 100) y = 100;
    if (y < -100) y = -100;
    db.ref("rooms/" + code + "/dungeons/in/" + uid).set({ x: x, y: y, a: atkCount, b: abCount });
  }

  function markOnline() {
    var base;
    if (!db || !code || !uid) return;
    base = db.ref("rooms/" + code + "/players/" + uid);
    base.child("on").onDisconnect().set(false);
    base.child("offAt").onDisconnect().set(firebase.database.ServerValue.TIMESTAMP);
    base.update({ on: true, offAt: null, beat: firebase.database.ServerValue.TIMESTAMP });
  }

  function lifeSync() {
    var st;
    if (!window.GnLife || !room || !code) return;
    st = (room.dungeons && room.dungeons.stage) || "lobby";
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
    roomRef.on("value", function (snap) {
      if (!snap.exists()) {
        setError("This room is gone.");
        return;
      }
      room = snap.val() || {};
      if (room.game && room.game !== GAME) {
        setError("That code is a different game.");
        return;
      }
      renderPlay();
      lifeSync();
    });
  }

  function renderPlay() {
    var node = (room && room.dungeons) || {};
    var raw = node.s;
    var mine = null;
    var n, row, hearts, on, phase;
    if (typeof raw === "string" && raw) {
      try { snap = JSON.parse(raw); } catch (e) { snap = snap; }
    }
    if (snap && snap.p) {
      for (n = 0; n < snap.p.length; n++) if (snap.p[n].id === uid) mine = snap.p[n];
    }
    hearts = "";
    var hp = mine ? mine.hp : 120;
    var mx = mine && mine.mx ? mine.mx : 120;
    var parts = 5;
    var ratio = mx ? hp / mx : 1;
    if (mine && mine.dn) ratio = 0;
    for (n = 0; n < parts; n++) {
      on = ratio >= (n + 0.5) / parts;
      hearts += '<i class="' + (on ? "is-on" : "") + '"></i>';
    }
    if (els.hearts.innerHTML !== hearts) els.hearts.innerHTML = hearts;
    phase = snap && snap.ph ? snap.ph : "lobby";
    els.play.className = "dg-pad" + (mine && mine.dn ? " is-down" : "") + (phase === "win" ? " is-win" : "") + (phase === "lose" ? " is-lose" : "");
    applyMe();
    if (els["atk-cd"]) els["atk-cd"].style.height = Math.max(0, Math.min(1, mine ? mine.ac || 0 : 0)) * 100 + "%";
    if (els["ab-cd"]) els["ab-cd"].style.height = Math.max(0, Math.min(1, mine ? mine.bc || 0 : 0)) * 100 + "%";
    if (mine && typeof mine.c === "number" && mine.c !== av) {
      av = mine.c;
      applyMe();
    }
  }

  function joinRoom(value, name) {
    uid = (auth.currentUser && auth.currentUser.uid) || uid;
    db.ref("rooms/" + value).once("value", function (snapRoom) {
      var data, ref;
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
        setError("That code is a different game.");
        return;
      }
      code = value;
      myName = name;
      ref = db.ref("rooms/" + value + "/players/" + uid);
        ref.set({
        name: name,
        score: 0,
        joined: firebase.database.ServerValue.TIMESTAMP,
        av: av,
        on: true,
        beat: firebase.database.ServerValue.TIMESTAMP
      }, function (err) {
        if (err) {
          setError("Couldn't join. " + (err.message || ""));
          return;
        }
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

  function setText(el, text) { if (el) el.textContent = text; }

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

  els.stick.addEventListener("pointerdown", function (ev) {
    pointing = true;
    try { els.stick.setPointerCapture(ev.pointerId); } catch (e) {}
    stickFrom(ev);
    ev.preventDefault();
  });
  els.stick.addEventListener("pointermove", function (ev) {
    if (!pointing) return;
    stickFrom(ev);
    ev.preventDefault();
  });
  els.stick.addEventListener("pointerup", stickReset);
  els.stick.addEventListener("pointercancel", stickReset);

  function pressAtk() {
    atkCount += 1;
    sendInput(true);
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  }
  function pressAb() {
    abCount += 1;
    sendInput(true);
    if (navigator.vibrate) { try { navigator.vibrate([10, 30, 10]); } catch (e) {} }
  }

  els["btn-atk"].addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    holdingAtk = true;
    pressAtk();
    clearInterval(atkTimer);
    atkTimer = setInterval(function () { if (holdingAtk) pressAtk(); }, 360);
  });
  function releaseAtk() { holdingAtk = false; clearInterval(atkTimer); }
  els["btn-atk"].addEventListener("pointerup", releaseAtk);
  els["btn-atk"].addEventListener("pointercancel", releaseAtk);
  els["btn-atk"].addEventListener("pointerleave", releaseAtk);
  els["btn-ab"].addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    pressAb();
  });

  els["join-av"].addEventListener("click", function (ev) {
    var btn = ev.target;
    var n;
    if (!btn || !btn.getAttribute) return;
    if (!btn.getAttribute("data-av")) return;
    n = parseInt(btn.getAttribute("data-av"), 10);
    if (isNaN(n) || taken[n]) return;
    av = n;
    paintColors();
  });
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
    joinRoom(value, name);
  });

  function loopPortrait() {
    var c = els.portrait;
    var down = els.play && els.play.className.indexOf("is-down") !== -1;
    if (c && els.play && !els.play.hidden) {
      var g = c.getContext("2d");
      A.bust(g, av, Date.now() / 1000, down);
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
      refreshSubmit();
      if (pref.length === 4) peekColors(pref);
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
