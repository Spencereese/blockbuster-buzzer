/* Crypt Quest phone controller. ES5, Firebase 8 namespaced SDK.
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
  var ids = ["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-cls", "join-submit", "play", "play-av", "play-cls", "dg-needs", "dg-end", "dg-end-title", "dg-end-sub", "btn-again", "btn-endless", "btn-leave", "btn-leave-end", "dg-wait", "dg-diff", "dg-cue", "dg-controls", "me-name", "me-code", "hearts", "portrait", "stick-wrap", "stick", "nub", "btn-atk", "btn-ab", "atk-cd", "ab-ring", "atk-ico", "ab-ico", "atk-label", "ab-label", "st-room", "st-floor", "st-hero"];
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
  var cls = 0;
  var myName = "";
  var lastHp = -1;
  var hitTimer = 0;
  var taken = {};
  var stickX = 0;
  var stickY = 0;
  var atkCount = 0;
  var abCount = 0;
  var againCount = 0;
  var lastSend = 0;
  var pointing = false;
  var holdingAtk = false;
  var atkTimer = 0;
  var snap = null;
  var hubAuto = false;
  var resumeJoin = false;
  var leaveArmed = 0;
  var leaveTimer = 0;
  var endlessCount = 0;
  var PLAYER_KEY = "gn-player-dungeons";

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
  function readSession() {
    var raw = null;
    var blob = null;
    try { raw = localStorage.getItem(PLAYER_KEY); } catch (e) { raw = null; }
    if (!raw) {
      try { raw = sessionStorage.getItem(PLAYER_KEY); } catch (e2) { raw = null; }
    }
    if (!raw) return null;
    try { blob = JSON.parse(raw); } catch (e3) { return null; }
    if (!blob || typeof blob !== "object") return null;
    blob.code = normalizeCode(blob.code);
    blob.name = cleanName(blob.name);
    if (blob.code.length !== 4 || !blob.name) return null;
    return blob;
  }
  function saveSession() {
    var blob;
    if (!code || !myName) return;
    blob = { code: code, uid: uid, name: myName, av: av, cls: cls };
    try { localStorage.setItem(PLAYER_KEY, JSON.stringify(blob)); } catch (e) {}
    try { sessionStorage.setItem(PLAYER_KEY, JSON.stringify(blob)); } catch (e2) {}
    try { localStorage.setItem("gn-display-name", myName); } catch (e3) {}
    try { localStorage.setItem("gn-dg-cls", String(cls)); } catch (e4) {}
  }
  function clearSession() {
    try { localStorage.removeItem(PLAYER_KEY); } catch (e) {}
    try { sessionStorage.removeItem(PLAYER_KEY); } catch (e2) {}
  }
  try {
    var savedCls = parseInt(localStorage.getItem("gn-dg-cls") || "0", 10);
    if (!isNaN(savedCls) && savedCls >= 0 && savedCls <= 5) cls = savedCls;
  } catch (eCls) {}

  var ATK_SVG = [
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M29 3h6l3 30h-12z"/><rect x="14" y="32" width="36" height="8" rx="2" fill="currentColor"/><rect x="28" y="40" width="8" height="14" rx="2" fill="currentColor"/><circle cx="32" cy="57" r="4" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M18 50 L42 10 l8 5 L28 54z"/><circle cx="46" cy="16" r="7" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M16 8h7l16 26h-7zm24 18h7L30 56h-7z"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="16" r="10" fill="currentColor"/><rect x="28" y="24" width="8" height="30" rx="3" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M12 50 L46 12 l6 6 L20 54z"/><path fill="none" stroke="currentColor" stroke-width="4" d="M18 18c10 4 18 14 22 28"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M10 40 L38 8 l10 8 L22 52z"/><rect x="8" y="44" width="22" height="8" rx="2" fill="currentColor"/></svg>'
  ];
  var AB_SVG = [
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M8 18h28v28H8z"/><path fill="currentColor" d="M36 28h16l-8 20z"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M32 6l4 14h14l-11 8 4 14-11-8-11 8 4-14-11-8h14z"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="24" cy="34" r="12" fill="currentColor"/><circle cx="40" cy="28" r="10" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="26" y="10" width="12" height="44" rx="3" fill="currentColor"/><rect x="10" y="26" width="44" height="12" rx="3" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M8 40 L28 16 l4 8 8-12 4 8 12-8-8 28z"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="8" fill="currentColor"/><path fill="currentColor" d="M32 6l6 16h16l-12 10 6 16-16-10-16 10 6-16-12-10h16z"/></svg>'
  ];
  var AB_NAMES = ["SHIELD", "FIREBALL", "DASH", "HEAL", "VOLLEY", "WHIRLWIND"];
  var BOON_CUE = {
    chain: "Chain — hits jump",
    frost: "Frost — slows foes",
    boom: "Boom — bigger blasts",
    vamp: "Vamp — heal hits",
    split: "Split — extra shots",
    fire: "Fire — burning trail",
    giant: "Giant — bigger hero",
    bash: "Bash — harder hits",
    boots: "Boots — move faster",
    power: "Power — more damage",
    heart: "Heart — extra heart",
    crit: "Crit — lucky crits"
  };

  function paintClasses() {
    var boxes = [els["join-cls"], els["play-cls"]];
    var b, n, html, meta, canvases;
    if (!A || !A.CLASSES) return;
    for (b = 0; b < boxes.length; b++) {
      if (!boxes[b]) continue;
      html = "";
      for (n = 0; n < A.CLASSES.length; n++) {
        meta = A.CLASSES[n];
        html += '<button type="button" data-cls="' + n + '" class="' + (n === cls ? "is-on" : "") + '" style="--chip:' + meta.accent + '" aria-label="' + meta.name + '">';
        html += '<canvas width="96" height="96"></canvas><b>' + meta.name + "</b></button>";
      }
      boxes[b].innerHTML = html;
      canvases = boxes[b].getElementsByTagName("canvas");
      for (n = 0; n < canvases.length; n++) A.icon(canvases[n].getContext("2d"), n, n);
    }
    paintWeapons();
  }

  function paintWeapons() {
    var n = cls;
    if (n < 0 || n > 5) n = 0;
    if (els["atk-ico"]) els["atk-ico"].innerHTML = ATK_SVG[n];
    if (els["ab-ico"]) els["ab-ico"].innerHTML = AB_SVG[n];
    if (els["atk-label"]) els["atk-label"].textContent = "ATTACK";
    if (els["ab-label"]) els["ab-label"].textContent = AB_NAMES[n] || "ABILITY";
    if (els["btn-ab"]) els["btn-ab"].setAttribute("aria-label", AB_NAMES[n] || "Ability");
  }

  function chooseClass(n) {
    var meta;
    if (isNaN(n) || n < 0 || n > 5) return;
    cls = n;
    try { localStorage.setItem("gn-dg-cls", String(cls)); } catch (e) {}
    paintClasses();
    applyMe();
    if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/cls").set(cls);
    saveSession();
  }

  function onClassClick(ev) {
    var btn = ev.target;
    var n, ph;
    while (btn && btn !== els["join-cls"] && btn !== els["play-cls"]) {
      if (btn.getAttribute && btn.getAttribute("data-cls")) break;
      btn = btn.parentNode;
    }
    if (!btn || !btn.getAttribute || !btn.getAttribute("data-cls")) return;
    if (els.play && !els.play.hidden) {
      ph = snap && snap.ph ? snap.ph : "lobby";
      if (ph !== "lobby" && ph !== "win" && ph !== "lose") return;
    }
    n = parseInt(btn.getAttribute("data-cls"), 10);
    chooseClass(n);
  }

  function paintColors() {
    var boxes = [els["join-av"], els["play-av"]];
    var b, box, html, n, col, mark;
    if (!A) return;
    for (b = 0; b < boxes.length; b++) {
      box = boxes[b];
      if (!box) continue;
      html = "";
      for (n = 0; n < A.COLORS.length; n++) {
        col = A.COLORS[n].hex;
        mark = n === av ? "is-on" : "";
        if (taken[n]) mark += " is-taken";
        html += '<button type="button" data-av="' + n + '" class="' + mark + '" style="background:' + col + '" aria-label="Color ' + (n + 1) + '"></button>';
      }
      box.innerHTML = html;
    }
  }

  function firstFree() {
    var n;
    for (n = 0; n < A.COLORS.length; n++) if (!taken[n]) return n;
    return 0;
  }

  function applyMe() {
    var col = A.colorOf(av);
    var pad = els.play;
    var meta;
    if (!pad) return;
    meta = A.CLASSES && A.CLASSES[cls] ? A.CLASSES[cls] : null;
    pad.style.setProperty("--me", col.hex);
    pad.style.setProperty("--me-dark", col.dark);
    pad.style.setProperty("--me-ink", col.ink);
    if (meta) pad.style.setProperty("--cls", meta.accent);
    pad.style.background = "linear-gradient(180deg, " + col.hex + " 0px, #140c1c 168px)";
  }

  function showGate(pref) {
    show(els.connect, false);
    show(els.play, false);
    show(els.gate, true);
    if (pref) els["join-code"].value = pref;
    if (!els["join-name"].value) els["join-name"].value = savedName();
    paintColors();
    paintClasses();
    paintNeeds();
    refreshSubmit();
  }

  function paintNeeds() {
    var banner = els["dg-needs"];
    var filled = normalizeCode(els["join-code"] ? els["join-code"].value : "").length === 4;
    if (banner) banner.hidden = !!filled;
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
    var pid, row, clashAv = false, clashCls = false, idx, nextAv, nextCls;
    for (pid in players) {
      if (!players.hasOwnProperty(pid) || pid === uid) continue;
      row = players[pid] || {};
      if (!row.name) continue;
      if (row.av === av) clashAv = true;
      if (row.cls === cls) clashCls = true;
    }
    if (!clashAv && !clashCls) return;
    idx = seatIndex(players);
    nextAv = idx % A.COLORS.length;
    nextCls = idx % 6;
    if (clashAv) {
      noteTaken(players);
      nextAv = firstFree();
      if (nextAv !== av) {
        av = nextAv;
        if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/av").set(av);
        paintColors();
        applyMe();
      }
    }
    if (clashCls) {
      nextCls = firstFreeClass(players);
      if (nextCls !== cls) {
        cls = nextCls;
        if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/cls").set(cls);
        paintClasses();
        paintWeapons();
      }
    }
  }

  function settleHubLooks(value) {
    window.setTimeout(function () {
      if (!db || !uid) return;
      db.ref("rooms/" + value + "/players").once("value", function (snapPlayers) {
        var players = snapPlayers.val() || {};
        var idx = seatIndex(players);
        var nextAv = idx % A.COLORS.length;
        var nextCls = idx % 6;
        if (nextAv !== av) {
          av = nextAv;
          db.ref("rooms/" + value + "/players/" + uid + "/av").set(av);
          paintColors();
          applyMe();
        }
        if (nextCls !== cls) {
          cls = nextCls;
          db.ref("rooms/" + value + "/players/" + uid + "/cls").set(cls);
          paintClasses();
          paintWeapons();
        }
      });
    }, 450);
  }

  function firstFreeClass(players) {
    var used = {};
    var pid, row, n;
    if (players) {
      for (pid in players) {
        if (!players.hasOwnProperty(pid) || pid === uid) continue;
        row = players[pid] || {};
        if (!row.name || row.on === false) continue;
        if (typeof row.cls === "number") used[row.cls] = true;
      }
    }
    if (!used[cls]) return cls;
    for (n = 0; n < 6; n++) if (!used[n]) return n;
    return cls;
  }

  function pickHubDefaults(players) {
    noteTaken(players || {});
    cls = firstFreeClass(players || {});
    paintClasses();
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
    if (!Number.isFinite(stickX) || !Number.isFinite(stickY)) {
      stickX = 0;
      stickY = 0;
    }
    x = Math.round(stickX * 100);
    y = Math.round(stickY * 100);
    if (!Number.isFinite(x)) x = 0;
    if (!Number.isFinite(y)) y = 0;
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
      write: function (patch) { return db.ref("rooms/" + code).update(patch); },
      onLeave: function () {
        var ref;
        if (!db || !code || !uid) return null;
        ref = db.ref("rooms/" + code + "/players/" + uid);
        try { ref.child("on").onDisconnect().cancel(); } catch (eLeave) {}
        try { ref.child("offAt").onDisconnect().cancel(); } catch (eOff) {}
        db.ref("rooms/" + code + "/dungeons/in/" + uid).remove();
        return ref.update({ on: false, offAt: firebase.database.ServerValue.TIMESTAMP });
      }
    });
  }

  function watch() {
    if (roomRef) roomRef.off();
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) {
        setError("This room is gone.");
        clearSession();
        code = "";
        showGate("");
        return;
      }
      room = snap.val() || {};
      if (room.game && room.game !== GAME) {
        setError("That code is a different game.");
        return;
      }
      if (room.life && room.life.closed) {
        clearSession();
        code = "";
        setError("The TV left the room.");
        showGate("");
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
    var parts = mine && mine.ht ? mine.ht : 5;
    var ratio = mx ? hp / mx : 1;
    if (mine && mine.dn) ratio = 0;
    for (n = 0; n < parts; n++) {
      on = ratio >= (n + 0.5) / parts;
      hearts += '<i class="' + (on ? "is-on" : "") + '"></i>';
    }
    if (els.hearts.innerHTML !== hearts) els.hearts.innerHTML = hearts;
    phase = snap && snap.ph ? snap.ph : ((room && room.dungeons && room.dungeons.stage === "play") ? "ready" : "lobby");
    if (room && room.dungeons && room.dungeons.stage === "lobby") phase = "lobby";
    var ended = phase === "lose" || phase === "win";
    var waiting = phase === "lobby";
    var fighting = !waiting && !ended;
    var floorN = (((snap && snap.loop) || 1) - 1) * 4 + (((snap && snap.lv) || 0) + 1);
    var bossFloor = (((snap && snap.lv) || 0) % 4) === 3;
    var hitOn = els.play.className.indexOf("is-hit") !== -1;
    els.play.className = "dg-pad" + (mine && mine.dn && !ended ? " is-ghost" : "") + (phase === "win" ? " is-win" : "") + (phase === "lose" ? " is-lose" : "") + (waiting ? " is-lobby" : "") + (fighting ? " is-fight" : "") + (ended ? " is-over" : "") + (hitOn ? " is-hit" : "");
    if (mine && typeof mine.cls === "number" && mine.cls !== cls && fighting) cls = mine.cls;
    applyMe();
    paintWeapons();
    if (els["play-cls"]) show(els["play-cls"], waiting);
    if (els["play-av"]) show(els["play-av"], waiting);
    show(els["dg-wait"], waiting);
    show(els["dg-diff"], waiting);
    show(els["dg-controls"], fighting);
    show(els["dg-cue"], fighting);
    show(els["btn-leave"], !ended);
    if (els["dg-diff"]) {
      var diffName = (snap && snap.diff) || "classic";
      els["dg-diff"].textContent = String(diffName).toUpperCase();
    }
    if (els["st-room"]) setText(els["st-room"], code || "");
    if (els["st-floor"]) setText(els["st-floor"], "Floor " + floorN);
    if (els["st-hero"]) setText(els["st-hero"], (A.CLASSES && A.CLASSES[cls] ? A.CLASSES[cls].name : "Hero"));
    if (els["dg-cue"]) {
      if (phase === "ready") els["dg-cue"].textContent = "Watch the TV — floor starting";
      else if (phase === "clear") els["dg-cue"].textContent = "Watch the TV — enter the top door";
      else if (phase === "boss" || bossFloor) els["dg-cue"].textContent = "Watch the TV — beat Grimskull";
      else els["dg-cue"].textContent = "Watch the TV — clear Floor " + floorN;
      if (mine && mine.bn && BOON_CUE[mine.bn]) {
        els["dg-cue"].textContent = (mine.bp ? "Got " : "") + BOON_CUE[mine.bn];
      }
    }
    if (room && room.players) {
      noteTaken(room.players);
      if (waiting && hubAuto && !resumeJoin) settleFromRoom(room.players);
    }
    if (els["dg-end"]) {
      show(els["dg-end"], ended);
      if (ended && els["dg-end-title"]) {
        els["dg-end-title"].textContent = phase === "lose" ? "Game over" : "You win";
      }
      if (ended && els["dg-end-sub"]) {
        els["dg-end-sub"].textContent = phase === "lose" ? ("Reached Floor " + floorN) : "The crypt is clear";
      }
      show(els["btn-endless"], phase === "win");
    }
    if (els["atk-cd"]) els["atk-cd"].style.height = Math.max(0, Math.min(1, mine ? mine.ac || 0 : 0)) * 100 + "%";
    if (els["ab-ring"]) {
      var circ = 2 * Math.PI * 40;
      var remain = Math.max(0, Math.min(1, mine ? mine.bc || 0 : 0));
      els["ab-ring"].style.strokeDasharray = circ + " " + circ;
      els["ab-ring"].style.strokeDashoffset = String(circ * remain);
    }
    if (mine && typeof mine.hp === "number") {
      if (lastHp >= 0 && mine.hp < lastHp) {
        els.play.classList.add("is-hit");
        if (navigator.vibrate) { try { navigator.vibrate(28); } catch (eHit) {} }
        clearTimeout(hitTimer);
        hitTimer = setTimeout(function () { if (els.play) els.play.classList.remove("is-hit"); }, 180);
      }
      lastHp = mine.dn ? 0 : mine.hp;
    }
    if (mine && typeof mine.c === "number" && mine.c !== av) {
      av = mine.c;
      applyMe();
    }
  }

  function restoreLooks(saved, mine, players, auto) {
    noteTaken(players || {});
    if (saved && typeof saved.av === "number") av = saved.av;
    if (saved && typeof saved.cls === "number") cls = saved.cls;
    if (mine && typeof mine.av === "number") av = mine.av;
    if (mine && typeof mine.cls === "number") cls = mine.cls;
    if (auto && !mine && !saved) {
      av = seatIndex(players || {}) % A.COLORS.length;
      cls = seatIndex(players || {}) % 6;
    }
    if (taken[av] && !(mine && mine.av === av)) av = firstFree();
    paintColors();
    paintClasses();
  }

  function restoreButtons(value) {
    if (!db || !uid) return;
    db.ref("rooms/" + value + "/dungeons/in/" + uid).once("value", function (snapIn) {
      var row = snapIn.val() || {};
      if (typeof row.a === "number" && row.a > atkCount) atkCount = row.a;
      if (typeof row.b === "number" && row.b > abCount) abCount = row.b;
    });
    db.ref("rooms/" + value + "/players/" + uid + "/again").once("value", function (snapAg) {
      var n = snapAg.val();
      if (typeof n === "number" && n > againCount) againCount = n;
    });
    db.ref("rooms/" + value + "/players/" + uid + "/endless").once("value", function (snapEn) {
      var n = snapEn.val();
      if (typeof n === "number" && n > endlessCount) endlessCount = n;
    });
  }

  function joinRoom(value, name, auto, saved) {
    hubAuto = !!auto;
    resumeJoin = !!saved;
    uid = (auth.currentUser && auth.currentUser.uid) || uid;
    db.ref("rooms/" + value).once("value", function (snapRoom) {
      var data, ref, mine;
      if (!snapRoom.exists()) {
        setError("No room with that code.");
        if (saved) clearSession();
        showGate(value);
        return;
      }
      data = snapRoom.val() || {};
      if (typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) {
        setError("That room has expired. Ask for a new code.");
        if (saved) clearSession();
        showGate("");
        return;
      }
      if (data.life && data.life.closed) {
        setError("That room is closed.");
        if (saved) clearSession();
        showGate("");
        return;
      }
      if (data.game && data.game !== GAME) {
        var hop = window.HUB && window.HUB.hop && window.HUB.hop(data.game, location.href, value, name, EMU);
        if (hop) { location.replace(hop); return; }
        setError("That code is a different game.");
        return;
      }
      mine = data.players && data.players[uid];
      restoreLooks(saved, mine, data.players || {}, auto);
      myName = name;
      ref = db.ref("rooms/" + value + "/players/" + uid);
        ref.set({
        name: name,
        score: mine && typeof mine.score === "number" ? mine.score : 0,
        joined: mine && typeof mine.joined === "number" ? mine.joined : firebase.database.ServerValue.TIMESTAMP,
        av: av,
        cls: cls,
        on: true,
        offAt: null,
        beat: firebase.database.ServerValue.TIMESTAMP
      }, function (err) {
        if (err) {
          setError("Couldn't join. " + (err.message || ""));
          return;
        }
        code = value;
        if (!resumeJoin && !mine) settleHubLooks(value);
        saveSession();
        try { history.replaceState(null, "", location.pathname + "?room=" + value + (EMU ? "&emu=1" : "")); } catch (e2) {}
        markOnline();
        setError("");
        show(els.connect, false);
        show(els.gate, false);
        show(els.play, true);
        setText(els["me-name"], name);
        setText(els["me-code"], value);
        applyMe();
        paintWeapons();
        document.title = name + " · " + value;
        restoreButtons(value);
        sendInput(true);
        watch();
        renderPlay();
      });
    }, function () { setError("Couldn't reach the room."); });
  }

  function disarmLeave() {
    leaveArmed = 0;
    clearTimeout(leaveTimer);
    if (els["btn-leave"]) {
      els["btn-leave"].className = "dg-leave";
      setText(els["btn-leave"], "Leave");
    }
    if (els["btn-leave-end"]) setText(els["btn-leave-end"], "Leave");
  }

  function leaveRoom() {
    var was = code;
    var ref;
    disarmLeave();
    clearSession();
    if (roomRef) {
      roomRef.off();
      roomRef = null;
    }
    if (db && was && uid) {
      ref = db.ref("rooms/" + was + "/players/" + uid);
      try { ref.child("on").onDisconnect().cancel(); } catch (eLeave) {}
      try { ref.child("offAt").onDisconnect().cancel(); } catch (eOff) {}
      db.ref("rooms/" + was + "/dungeons/in/" + uid).remove();
      ref.update({ on: false, offAt: firebase.database.ServerValue.TIMESTAMP });
    }
    code = "";
    room = null;
    snap = null;
    myName = "";
    try { history.replaceState(null, "", location.pathname + (EMU ? "?emu=1" : "")); } catch (eUrl) {}
    showGate("");
  }

  function askLeave() {
    var now = Date.now();
    if (!code) return;
    if (leaveArmed && now - leaveArmed < 400) return;
    if (leaveArmed) {
      leaveRoom();
      return;
    }
    leaveArmed = now;
    if (els["btn-leave"]) {
      els["btn-leave"].className = "dg-leave is-armed";
      setText(els["btn-leave"], "Tap again to leave");
    }
    if (els["btn-leave-end"]) setText(els["btn-leave-end"], "Tap again to leave");
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(disarmLeave, 5000);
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
    if (!Number.isFinite(stickX) || !Number.isFinite(stickY)) {
      stickX = 0;
      stickY = 0;
    }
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
  if (els["btn-again"]) els["btn-again"].addEventListener("click", function () {
    againCount += 1;
    if (navigator.vibrate) { try { navigator.vibrate(16); } catch (eAg) {} }
    if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/again").set(againCount);
  });
  if (els["btn-endless"]) els["btn-endless"].addEventListener("click", function () {
    endlessCount += 1;
    if (navigator.vibrate) { try { navigator.vibrate(16); } catch (eEn) {} }
    if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/endless").set(endlessCount);
  });
  if (els["btn-leave"]) els["btn-leave"].addEventListener("click", askLeave);
  if (els["btn-leave-end"]) els["btn-leave-end"].addEventListener("click", askLeave);
  (function () {
    var home = document.querySelector(".game-bar-start a");
    if (!home) return;
    home.addEventListener("click", function (ev) {
      if (!code) return;
      ev.preventDefault();
      askLeave();
    });
  })();
  els["btn-ab"].addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    pressAb();
  });

  if (els["join-cls"]) els["join-cls"].addEventListener("click", onClassClick);
  if (els["play-cls"]) els["play-cls"].addEventListener("click", onClassClick);
  function onColorClick(ev) {
    var btn = ev.target;
    var n, ph;
    while (btn && btn !== els["join-av"] && btn !== els["play-av"]) {
      if (btn.getAttribute && btn.getAttribute("data-av")) break;
      btn = btn.parentNode;
    }
    if (!btn || !btn.getAttribute || !btn.getAttribute("data-av")) return;
    n = parseInt(btn.getAttribute("data-av"), 10);
    if (isNaN(n) || taken[n]) return;
    if (els.play && !els.play.hidden) {
      ph = snap && snap.ph ? snap.ph : "lobby";
      if (ph !== "lobby" && ph !== "win" && ph !== "lose") return;
    }
    av = n;
    paintColors();
    applyMe();
    if (db && code && uid) db.ref("rooms/" + code + "/players/" + uid + "/av").set(av);
    saveSession();
  }
  els["join-av"].addEventListener("click", onColorClick);
  if (els["play-av"]) els["play-av"].addEventListener("click", onColorClick);
  els["join-code"].addEventListener("input", function () {
    var next = normalizeCode(els["join-code"].value);
    if (els["join-code"].value !== next) els["join-code"].value = next;
    setError("");
    refreshSubmit();
    if (next.length === 4) peekColors(next);
    paintNeeds();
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
    var down = els.play && els.play.className.indexOf("is-ghost") !== -1;
    if (c && els.play && !els.play.hidden) {
      var g = c.getContext("2d");
      A.bust(g, av, Date.now() / 1000, down, cls);
    }
    window.requestAnimationFrame(loopPortrait);
  }

  function boot() {
    var preview = param("preview");
    if (!A) {
      setError("Couldn't load the game. Reload the page.");
      return;
    }
    if (preview === "1" || preview === "pad" || preview === "lose") {
      var pick = parseInt(param("cls") || "", 10);
      if (!isNaN(pick) && pick >= 0 && pick <= 5) cls = pick;
      paintClasses();
      if (preview === "pad" || preview === "lose") {
        uid = "preview";
        snap = { ph: preview === "lose" ? "lose" : "fight", lv: 0, loop: 1, p: [{ id: "preview", hp: preview === "lose" ? 0 : 96, mx: 130, dn: preview === "lose" ? 1 : 0, c: av, cls: cls, ac: 0.15, bc: 0.45, fl: 0 }] };
        show(els.connect, false);
        show(els.gate, false);
        show(els.play, true);
        setText(els["me-name"], "Ada");
        setText(els["me-code"], "PLAY");
        renderPlay();
      } else showGate(normalizeCode(param("room") || param("code")));
      window.requestAnimationFrame(loopPortrait);
      return;
    }
    if (!window.firebase) {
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
    var saved = readSession();
    auth.onAuthStateChanged(function (user) {
      var resumeCode, resumeName, resumeBlob;
      if (!user) return;
      uid = user.uid;
      if (code) {
        markOnline();
        return;
      }
      showGate(pref);
      if (named) els["join-name"].value = named;
      else if (!els["join-name"].value) els["join-name"].value = savedName();
      refreshSubmit();
      resumeBlob = saved && (!pref || saved.code === pref) ? saved : null;
      resumeCode = pref.length === 4 ? pref : (resumeBlob ? resumeBlob.code : "");
      resumeName = named || (resumeBlob ? resumeBlob.name : "");
      if (resumeCode.length === 4) peekColors(resumeCode);
      if (resumeCode.length === 4) {
        db.ref("rooms/" + resumeCode + "/players/" + uid).once("value", function (snapMe) {
          var mine = snapMe.val() || {};
          var useName = resumeName || cleanName(mine.name);
          var restoring = resumeBlob || (mine && mine.name) ? (resumeBlob || { code: resumeCode, name: useName, av: mine.av, cls: mine.cls }) : null;
          if (!useName && restoring) useName = restoring.name;
          if (useName && (restoring || named)) joinRoom(resumeCode, useName, true, restoring);
        }, function () { if (resumeName) joinRoom(resumeCode, resumeName, true, resumeBlob); });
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
