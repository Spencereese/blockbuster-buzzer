/* Dial In on the TV. ES5 (Chromium 65 / Fire TV WebView 66).
   Opens a room at rooms/{code} with this screen as tvId. Players join
   from their phones. The target stays in dialin/g/hid until the reveal.
   This page writes dialin/g/tvSeen to the step id once that step is drawn. */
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
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var GAME = "dialin";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, wheel: 1, close: 1, charades: 1, doodle: 1, punchline: 1, wtj: 1, ridgefire: 1, lobby: 1 };
  var E = window.DialInEngine;
  var PK = window.DialInPacks;
  var NAMES = { classics: "Party Classics", pop: "Pop Culture", food: "Food and Drink", chaos: "Hot Takes", life: "Everyday Life", mix: "Mix" };
  var ROOM_KEY = "gn-dialin-tv-room";

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-lobby", "tv-code-big",
    "tv-chips", "tv-qr", "tv-start", "tv-gear", "di-gear", "di-opt-pack", "di-opt-rounds", "di-opt-mode",
    "di-cfg", "tv-game", "di-round", "di-who", "di-clue", "di-left", "di-right", "di-stage", "di-slot",
    "di-scores", "di-locks", "tv-next", "tv-reveal", "tv-over", "di-winner", "di-final", "di-podium", "di-over-art", "tv-again"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null, offset = 0, code = "", roomRef = null, room = null, S = null, sRaw = "", uid = "";
  var creating = false, qrFor = "", seenMark = "", seenFailed = "", seeing = false, opened = "";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function show(el, on) { if (!el) return; if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", ""); }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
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
  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  if (VIA) document.body.className += " via-" + VIA + (NOINPUT ? " is-noinput" : "");
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }
  function emuQuery() { return EMU ? "&emu=1" : ""; }
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function joinUrl(roomCode) { return baseDir() + "index.html?room=" + roomCode + emuQuery(); }

  var SCREENS = ["tv-msg", "tv-lobby", "tv-game", "tv-over"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], !NOINPUT);
  }
  function message(text) { setText(els["tv-msg-text"], text); screen("tv-msg"); }

  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function" || qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount(), quiet = 4, total = count + quiet * 2, d = "", r, c;
    for (r = 0; r < count; r++) for (c = 0; c < count; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" width="100%" height="100%" shape-rendering="crispEdges" focusable="false" aria-hidden="true"><rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    qrFor = text;
  }

  function node() { return (room && room.dialin) || {}; }
  function gNode() { return node().g || {}; }
  function cfg() { return E.cleanCfg(node().cfg); }
  function players() { return (room && room.players) || {}; }
  function order() {
    var p = players(), ids = [], k;
    for (k in p) if (p.hasOwnProperty(k) && p[k] && p[k].name) ids.push(k);
    ids.sort(function (a, b) { return (p[a].joined || 0) - (p[b].joined || 0) || (a < b ? -1 : 1); });
    return ids;
  }
  function teams() {
    var p = players(), out = {}, k;
    for (k in p) if (p.hasOwnProperty(k) && p[k] && (p[k].team === "gold" || p[k].team === "blue")) out[k] = p[k].team;
    return out;
  }
  function nameOf(pid) {
    if (pid === "gold") return "Gold";
    if (pid === "blue") return "Blue";
    var row = players()[pid];
    return row && row.name ? row.name : "Player";
  }
  function colorMap() {
    var ids = order(), p = players(), used = {}, assigned = {}, i, c, row, av;
    for (i = 0; i < ids.length; i++) {
      row = p[ids[i]];
      av = row && typeof row.av === "number" ? row.av : -1;
      if (av >= 0 && av < E.AVATARS.length && !used[av]) {
        used[av] = true;
        assigned[ids[i]] = av;
      }
    }
    for (i = 0; i < ids.length; i++) {
      if (assigned[ids[i]] != null) continue;
      for (c = 0; c < E.AVATARS.length; c++) {
        if (!used[c]) { used[c] = true; assigned[ids[i]] = c; break; }
      }
      if (assigned[ids[i]] == null) assigned[ids[i]] = i % E.AVATARS.length;
    }
    return assigned;
  }
  function colorOf(pid) {
    if (pid === "gold") return "#f0b429";
    if (pid === "blue") return "#3f7fe0";
    var map = colorMap();
    var i = map[pid];
    if (typeof i !== "number") i = 0;
    return E.AVATARS[i] || E.AVATARS[0];
  }
  function parseState() {
    var raw = gNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw && S) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }

  function stageNow() { return gNode().stage || "lobby"; }

  function renderLobby() {
    screen("tv-lobby");
    setText(els["tv-code-big"], code);
    setText(els["tv-room"], code);
    drawQr(joinUrl(code));
    var ids = order(), p = players(), chips = "", i;
    for (i = 0; i < ids.length; i++) {
      if (window.GnPlayers && p[ids[i]] && !window.GnPlayers.listed(p[ids[i]], typeof serverNow === "function" ? serverNow() : Date.now())) continue;
      chips += '<li class="tv-chip"><i style="background:' + colorOf(ids[i]) + '"></i>' + esc(p[ids[i]].name) + "</li>";
    }
    els["tv-chips"].innerHTML = chips;
    var c = cfg();
    setText(els["di-cfg"], (NAMES[c.pack] || "Mix") + "  ·  " + c.rounds + " rounds  ·  " + (c.mode === "teams" ? "Teams" : "Everyone guesses"));
    setText(els["di-opt-pack"], NAMES[c.pack] || "Mix");
    setText(els["di-opt-rounds"], c.rounds + " rounds");
    setText(els["di-opt-mode"], c.mode === "teams" ? "Teams" : "Everyone");
    var ready = ids.length >= 2;
    if (c.mode === "teams") {
      var gold = false, blue = false;
      for (i = 0; i < ids.length; i++) { if ((teams()[ids[i]] || "gold") === "blue") blue = true; else gold = true; }
      ready = ready && gold && blue;
    }
    els["tv-start"].disabled = !ready;
  }

  function renderPlay() {
    screen("tv-game");
    setText(els["tv-room"], code);
    if (!S) return;
    setText(els["di-round"], "Round " + Math.min(S.r, S.n) + " / " + S.n);
    setText(els["di-who"], S.ph === "peek" ? (nameOf(S.giver) + " is thinking of a clue") : nameOf(S.giver));
    setText(els["di-clue"], S.ph === "peek" ? "" : (S.clue || (S.ph === "guess" ? "Spoken clue" : "")));
    setText(els["di-left"], S.spec ? S.spec.L : "");
    setText(els["di-right"], S.spec ? S.spec.R : "");
    var reveal = S.ph === "reveal";
    paintDial(reveal ? 0 : 1);
    paintLocks();
    var rows = "", res = S.res || [], i;
    if (reveal) {
      for (i = 0; i < res.length; i++) {
        rows += '<li class="is-' + esc(res[i].band) + '"><i style="background:' + colorOf(res[i].p) + '"></i>' +
          esc(nameOf(res[i].p)) + ' <b>+' + res[i].pts + "</b></li>";
      }
    }
    els["di-scores"].innerHTML = rows;
    els["di-scores"].className = "di-scores" + (reveal ? "" : "");
    show(els["tv-next"], reveal && !NOINPUT);
    show(els["tv-reveal"], S.ph === "guess" && !NOINPUT);
    var stageEl = els["di-stage"];
    if (!reveal) {
      stageEl.className = "di-stage is-shut";
      stopRevealAnim();
    } else if (opened === S.id) {
      stageEl.className = "di-stage is-open";
      paintDial(1);
      els["di-scores"].className = "di-scores is-in";
    } else {
      stageEl.className = "di-stage";
      startRevealAnim(S.id);
    }
    markSeen();
  }
  var animId = "";
  var animStart = 0;
  var animRaf = 0;
  function stopRevealAnim() {
    if (animRaf && window.cancelAnimationFrame) cancelAnimationFrame(animRaf);
    animRaf = 0;
    animId = "";
  }
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3); }
  function paintDial(progress) {
    var reveal = S && S.ph === "reveal";
    var marks = [], needles = [], k, lock, pos, t = ease(progress);
    if (reveal && S.locks) {
      for (k in S.locks) if (S.locks.hasOwnProperty(k) && typeof S.locks[k] === "number") {
        lock = S.locks[k];
        pos = 50 + (lock - 50) * t;
        needles.push({ pos: pos, color: colorOf(k) });
        if (t > 0.72) marks.push({ pos: lock, color: colorOf(k), label: nameOf(k) });
      }
    }
    var target = reveal && typeof S.target === "number" ? S.target : null;
    els["di-slot"].innerHTML = E.dialSvg({
      w: 900, h: 460,
      needle: reveal ? (50 + ((target == null ? 50 : target) - 50) * t) : null,
      showZones: reveal && t > 0.18,
      target: target,
      markers: marks,
      needles: needles
    });
  }
  function startRevealAnim(id) {
    stopRevealAnim();
    animId = id;
    animStart = Date.now();
    opened = "";
    function frame() {
      if (!S || S.id !== animId || S.ph !== "reveal") return;
      var p = Math.min(1, (Date.now() - animStart) / 1100);
      paintDial(p);
      if (p > 0.08) els["di-stage"].className = "di-stage is-open";
      if (p > 0.62) els["di-scores"].className = "di-scores is-in";
      if (p < 1) animRaf = requestAnimationFrame(frame);
      else opened = animId;
    }
    paintDial(0);
    animRaf = requestAnimationFrame(frame);
  }
  function paintLocks() {
    var box = els["di-locks"];
    if (!box) return;
    if (!S || S.ph !== "guess") { box.innerHTML = ""; return; }
    var keys = E.guesserKeys(S, teams()), html = "", i, locked;
    for (i = 0; i < keys.length; i++) {
      locked = S.locks && typeof S.locks[keys[i]] === "number";
      html += '<li class="' + (locked ? "is-in" : "is-wait") + '"><i style="background:' + colorOf(keys[i]) + '"></i>' +
        esc(nameOf(keys[i])) + (locked ? " locked in" : " dialing...") + "</li>";
    }
    box.innerHTML = html;
  }

  function trophySvg() {
    return '<svg class="di-trophy" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<path d="M18 10h28v10c0 12-6 20-14 20s-14-8-14-20V10z" fill="#f0b429" stroke="#7a5410" stroke-width="2.4"/>' +
      '<path d="M18 16H10c0 10 6 14 10 14M46 16h8c0 10-6 14-10 14" fill="none" stroke="#f0b429" stroke-width="3"/>' +
      '<rect x="28" y="40" width="8" height="8" fill="#c9a24a"/>' +
      '<rect x="20" y="48" width="24" height="6" rx="2" fill="#f0b429"/></svg>';
  }
  function placeWord(i, tied) {
    var n = i + 1, suf = n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th";
    return (tied ? "T-" : "") + n + suf;
  }
  function renderOver() {
    screen("tv-over");
    var rows = S && S.mode === "teams" ? E.rankedTeams(S, teams()) : E.ranked(S || { o: order(), sc: {} });
    var top = rows.length ? rows[0].pts : 0;
    var win = [], i, html = "", places = [], place = 1, prev = null;
    for (i = 0; i < rows.length; i++) if (rows[i].pts === top && top > 0) win.push(rows[i].p);
    for (i = 0; i < rows.length; i++) {
      if (prev === null || rows[i].pts !== prev) place = i + 1;
      prev = rows[i].pts;
      places.push(place);
    }
    var title = "Done";
    if (win.length === 1) title = nameOf(win[0]) + " takes it";
    else if (win.length === 2) title = nameOf(win[0]) + " & " + nameOf(win[1]) + " tie!";
    else if (win.length === 3) title = nameOf(win[0]) + ", " + nameOf(win[1]) + " & " + nameOf(win[2]) + " tie!";
    else if (win.length > 3) title = win.length + "-way tie!";
    setText(els["di-winner"], title);
    if (els["di-over-art"]) els["di-over-art"].innerHTML = trophySvg();
    var podium = "", slot, row, tied;
    var orderSlots = [1, 0, 2];
    for (i = 0; i < 3; i++) {
      slot = orderSlots[i];
      row = rows[slot];
      if (!row) { podium += '<div class="di-step"></div>'; continue; }
      tied = false;
      for (var j = 0; j < places.length; j++) if (places[j] === places[slot] && j !== slot) tied = true;
      var stepN = (tied && places[slot] === 1) ? 1 : (slot + 1);
      podium += '<div class="di-step di-step-' + stepN + '"><i style="background:' + colorOf(row.p) + '"></i><b>' +
        esc(nameOf(row.p)) + "</b><em>" + row.pts + '</em><div class="di-block">' + placeWord(places[slot] - 1, tied) + "</div></div>";
    }
    if (els["di-podium"]) els["di-podium"].innerHTML = podium;
    for (i = 3; i < rows.length; i++) {
      tied = false;
      for (j = 0; j < places.length; j++) if (places[j] === places[i] && j !== i) tied = true;
      html += '<li class="' + (win.indexOf(rows[i].p) !== -1 ? "is-win" : "") + '"><span>' +
        placeWord(places[i] - 1, tied) + " · " + esc(nameOf(rows[i].p)) + "</span><b>" + rows[i].pts + "</b></li>";
    }
    els["di-final"].innerHTML = html;
    els["tv-over"].className = "tv-panel tv-over is-in";
  }

  function render() {
    var st = stageNow();
    if (st === "play" && S) renderPlay();
    else if (st === "over" && S) renderOver();
    else renderLobby();
    tellShell(false);
  }

  function markSeen() {
    if (seeing || !S || !S.id || !roomRef) return;
    var key = S.id + ":" + S.ph;
    if ((gNode().tvSeen || "") === key || seenMark === key || seenFailed === key) return;
    seenMark = key;
    seeing = true;
    /* Firebase can deliver the local write before set() returns. A sync
       listener would call render() and markSeen() again and overflow the stack. */
    setTimeout(function () {
      seeing = false;
      if (!roomRef || !S) return;
      var nowKey = S.id + ":" + S.ph;
      if (nowKey !== key || seenFailed === key) return;
      if ((gNode().tvSeen || "") === key) return;
      roomRef.child("dialin/g/tvSeen").set(key).catch(function () {
        seenFailed = key;
      });
    }, 0);
    seeing = false;
  }

  function tickGame(move) {
    if (!roomRef || !room || !E) return;
    if (window.GnLife && window.GnLife.frozen()) return;
    var g = gNode();
    var st = g.stage || "lobby";
    var opts = { order: order(), cfg: node().cfg, teams: teams(), life: room.life || {}, host: room.hostId || "", move: move || null, rng: Math.random };
    if (!move) {
      if (!((st === "lobby" || st === "over") && typeof g.start === "number")) return;
    }
    var tx = roomRef.child("dialin/g").transaction(function (nodeG) {
      if (!nodeG) return nodeG;
      var copy = JSON.parse(JSON.stringify(nodeG));
      var res = E.tick(copy, serverNow(), opts);
      return res.changed ? res.g : copy;
    }, function () {}, false);
    if (tx && typeof tx.catch === "function") tx.catch(function () {});
  }

  function askStart() {
    if (!roomRef) return;
    roomRef.child("dialin/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {});
  }
  function setCfg(patch) {
    if (!roomRef) return;
    var c = cfg(), next = { pack: c.pack, rounds: c.rounds, mode: c.mode }, k;
    for (k in patch) if (patch.hasOwnProperty(k)) next[k] = patch[k];
    roomRef.child("dialin/cfg").set(next).catch(function () {});
  }

  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function randomCode() { var out = "", i; for (i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return out; }
  function savedRoom() { try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; } }
  function saveRoom(value) { try { localStorage.setItem(ROOM_KEY, value); } catch (e) {} }
  function expired(data) { return typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS; }

  function createRoom(tries) {
    if (creating && !tries) return;
    creating = true;
    tries = tries || 0;
    if (tries > 8) { creating = false; message("Couldn't open a room. Check the TV's internet."); return; }
    message("Opening a room");
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (current) {
      if (current !== null) return undefined;
      return {
        createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: GAME,
        dialin: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 6, mode: "ffa" } }
      };
    }, function (error, committed) {
      if (error || !committed) { createRoom(tries + 1); return; }
      creating = false;
      saveRoom(next);
      var prev = window.GnLife ? window.GnLife.tvTakePrev() : "";
      if (prev && prev !== next) db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: GAME }).catch(function () {});
      if (window.GnLife) window.GnLife.tvTrack(next);
      watch(next);
    }, false);
  }
  function openRoom() {
    var last = VIA ? savedRoom() : "";
    if (last.length !== 4) { createRoom(0); return; }
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed)) watch(last);
      else createRoom(0);
    }, function () { createRoom(0); });
  }
  function goHubMenu() {
    var q = [];
    if (code) q.push("room=" + code);
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    location.replace("../../tv-picker.html" + (q.length ? "?" + q.join("&") : ""));
  }
  function toRootTv(roomCode) { location.replace("../../tv.html?room=" + roomCode + emuQuery() + viaQuery()); }

  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: GAME, stage: st,
      inGame: st === "play", over: st === "over", isHost: false, now: serverNow,
      node: "dialin",
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leaveRoom("quit"); }
    };
  }
  var leaving = false;
  function leaveRoom(why) {
    if (leaving) return;
    leaving = true;
    var from = code, ref = roomRef, done = false;
    var go = function () { if (done) return; done = true; if (from && window.GnLife) window.GnLife.tvLeft(from); leaveNow(); };
    if (ref && room && !(room.life && room.life.closed)) {
      ref.child("life").update({ closed: serverNow(), why: why || (stageNow() === "over" ? "done" : "menu"), pause: null }).then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }
  function leaveNow() {
    if (roomRef) roomRef.off();
    roomRef = null; room = null; S = null; sRaw = ""; code = ""; qrFor = ""; seenMark = ""; seenFailed = "";
    goHubMenu();
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next; room = null; S = null; sRaw = ""; seenMark = ""; seenFailed = ""; opened = "";
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery()); } catch (e) {}
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; message("No room " + code + "."); return; }
      var data = snap.val() || {};
      if (expired(data)) { message("Room " + code + " has expired."); return; }
      if (data.game === "lobby") { goHubMenu(); return; }
      if (data.game !== GAME) {
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        message("Room " + code + " is a different game.");
        return;
      }
      if (followGo(data)) return;
      room = data;
      if (data.life && data.life.closed) {
        if (NOINPUT) { if (window.GnLife) window.GnLife.tvLeft(code); message("That game ended."); return; }
        leaveRoom("");
        return;
      }
      parseState();
      var g = gNode();
      if ((g.stage === "lobby" || g.stage === "over") && typeof g.start === "number") tickGame(null);
      render();
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
    }, function () { message("Lost the connection. Check the TV's internet."); });
  }

  var bridgeSent = "";
  function tellShell(force) {
    if (!BRIDGE || !code || !room) return;
    var stage = stageNow();
    var key = code + "|" + GAME + "|" + stage;
    if (!force && key === bridgeSent) return;
    bridgeSent = key;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: GAME, stage: stage, via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { tellShell(true); });

  var going = "";
  function followGo(data) {
    var next = data && data.go;
    if (!next || !uid || data.tvId !== uid || next === code || going === next) return false;
    if (!/^[A-Z]{4}$/.test(next)) return false;
    going = next;
    var from = code;
    db.ref("rooms/" + next).once("value", function (snap) {
      var target = snap.val();
      going = "";
      if (from !== code) return;
      var ok = target && target.tvId === uid && !expired(target) && !(target.life && target.life.closed) && (target.game === GAME || ROOT_GAMES[target.game]);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game !== GAME) { toRootTv(next); return; }
      saveRoom(next);
      watch(next);
    }, function () { going = ""; });
    return false;
  }

  function focusables() {
    var list = document.querySelectorAll(".tv-focus"), out = [], i;
    for (i = 0; i < list.length; i++) if ((list[i].offsetWidth || list[i].offsetHeight) && !list[i].disabled && !list[i].hidden) out.push(list[i]);
    return out;
  }
  document.addEventListener("keydown", function (event) {
    var kc = event.keyCode, key = event.key || "";
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack" || kc === 8;
    if (isBack && !event.defaultPrevented) {
      var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
      if (!lifeOpen && stageNow() !== "play") { event.preventDefault(); leave(); }
      return;
    }
    if (key === "Enter" || kc === 13) return;
    var back = key === "ArrowUp" || key === "ArrowLeft" || kc === 37 || kc === 38;
    var fwd = key === "ArrowDown" || key === "ArrowRight" || kc === 39 || kc === 40;
    if (!back && !fwd) return;
    var list = focusables();
    if (!list.length) return;
    var at = list.indexOf(document.activeElement);
    var next = at === -1 ? 0 : (at + (fwd ? 1 : -1) + list.length) % list.length;
    list[next].focus();
    event.preventDefault();
  });

  if (els["tv-change"]) els["tv-change"].addEventListener("click", leave);
  if (els["tv-start"]) els["tv-start"].addEventListener("click", askStart);
  if (els["tv-again"]) els["tv-again"].addEventListener("click", askStart);
  if (els["tv-next"]) els["tv-next"].addEventListener("click", function () {
    tickGame({ k: "next", by: (room && room.hostId) || (S && S.giver) || "" });
  });
  if (els["tv-reveal"]) els["tv-reveal"].addEventListener("click", function () {
    tickGame({ k: "reveal", by: (S && S.giver) || (room && room.hostId) || "" });
  });
  if (els["tv-gear"]) els["tv-gear"].addEventListener("click", function () {
    var open = els["di-gear"].hasAttribute("hidden");
    show(els["di-gear"], open);
    els["tv-gear"].setAttribute("aria-expanded", open ? "true" : "false");
  });
  if (els["di-opt-pack"]) els["di-opt-pack"].addEventListener("click", function () {
    var packs = ["mix"].concat(PK.ORDER), c = cfg(), at = packs.indexOf(c.pack);
    setCfg({ pack: packs[(at + 1) % packs.length] });
  });
  if (els["di-opt-rounds"]) els["di-opt-rounds"].addEventListener("click", function () {
    var c = cfg(), at = E.ROUNDS.indexOf(c.rounds);
    setCfg({ rounds: E.ROUNDS[(at + 1) % E.ROUNDS.length] });
  });
  if (els["di-opt-mode"]) els["di-opt-mode"].addEventListener("click", function () {
    setCfg({ mode: cfg().mode === "teams" ? "ffa" : "teams" });
  });
  if (els["tv-full"]) els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement, doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try { if (root.requestFullscreen) root.requestFullscreen(); else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen(); } catch (e) {}
  });

  function paintDemo() {
    var spec = { L: "Underrated", R: "Overrated" };
    var target = 34;
    S = { id: "demo", ph: "reveal", r: 2, n: 6, giver: "sam", spec: spec, clue: "Cult classic", target: target, locks: { sam: 36, alex: 70 }, res: [{ p: "sam", band: "bull", pts: 4 }, { p: "alex", band: "miss", pts: 0 }] };
    room = { players: { sam: { name: "Sam", av: 5 }, alex: { name: "Alex", av: 0 } } };
    screen("tv-game");
    setText(els["di-round"], "Round 2 / 6");
    setText(els["di-who"], "Sam");
    setText(els["di-clue"], "Cult classic");
    setText(els["di-left"], spec.L);
    setText(els["di-right"], spec.R);
    opened = "";
    startRevealAnim("demo");
    els["di-scores"].innerHTML = '<li class="is-bull"><i style="background:#4dabf7"></i>Sam <b>+4</b></li><li class="is-miss"><i style="background:#f783ac"></i>Alex <b>+0</b></li>';
    show(els["tv-next"], true);
  }

  function boot() {
    if (param("demo") === "reveal") { paintDemo(); return; }
    if (!window.firebase || !E || !PK) { message("Couldn't load. Check the TV's internet, then reload."); return; }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) { var v = snap.val(); offset = typeof v === "number" ? v : 0; });
    if (window.GnSound) { window.GnSound.music(true); window.GnSound.paint(); }
    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting" : "Opening a room");
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (window.GnLife) window.GnLife.tvSweep(db, uid, first);
      if (first.length === 4) watch(first);
      else openRoom();
    });
    auth.signInAnonymously().catch(function () { if (!started) message("Couldn't connect. Check the TV's internet, then reload."); });
  }
  boot();
})();
