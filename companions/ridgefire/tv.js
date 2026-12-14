/* Ridgefire: the TV view. The TV is the authoritative game.
   ES5 on purpose (old TV Chromium 65, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. Phones are landscape controllers; their
   input arrives over a WebRTC data channel (link.js), with RTDB fallback.
   Opening this page with no room makes one (rooms/{code}/tvId). */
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
  var GAME = "ridgefire";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1 };
  var E = window.RidgeEngine;
  var A = window.RidgeArt;
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-home", "tv-lobby", "tv-code-big", "tv-chips",
    "tv-start", "tv-over", "tv-over-title", "tv-scores", "tv-awards", "tv-again", "tv-to-lobby", "rf-canvas", "rf-over-art", "tv-qr", "rf-splash",
    "tv-act", "tv-act-kicker", "tv-act-name", "tv-act-scores", "tv-act-awards", "tv-act-next"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var uid = "";
  var creating = false;
  var qrFor = "";
  var ROOM_KEY = "gn-ridgefire-tv-room";
  var link = null;
  var S = null;
  var stage = "lobby";
  var canvas = els["rf-canvas"], ctx = canvas.getContext("2d");
  var keys = { x: 0, y: 0, j: 0, jd: 0, f: 0 };
  var perf = { frames: 0, worst: 0, samples: [], last: 0 };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setHtml(el, html) { if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function show(el, on) { if (!el) return; if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", ""); }
  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "").slice(0, 16);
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
  function joinUrl(roomCode) { return baseDir() + "?room=" + roomCode + emuQuery(); }

  var SCREENS = ["tv-msg", "tv-lobby", "tv-over"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], !NOINPUT);
  }
  function message(text) {
    setText(els["tv-msg-text"], text || "");
    show(els["tv-home"], false);
    if (text) {
      screen("tv-msg");
      show(els["rf-splash"], false);
    } else {
      show(els["tv-msg"], false);
      if (!room) show(els["rf-splash"], true);
    }
  }

  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function" || qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount(), quiet = 4, total = count + quiet * 2, d = "";
    for (var r = 0; r < count; r++) for (var c = 0; c < count; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    box.setAttribute("data-url", text);
    qrFor = text;
  }

  /* ---------- players ---------- */
  function players() {
    var out = [];
    var list = (room && room.players) || {};
    Object.keys(list).forEach(function (pid) {
      var row = list[pid] || {};
      if (!row.name) return;
      out.push({ pid: pid, name: cleanName(row.name), joined: typeof row.joined === "number" ? row.joined : 0, off: row.on === false, icon: typeof row.icon === "string" ? row.icon : "" });
    });
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.pid < b.pid ? -1 : 1); });
    return out;
  }
  /* Seats: up to 4, in join order. A seat's color is its slot. */
  var seats = [];
  function syncSeats() {
    var list = players(), i, k, present = {};
    for (i = 0; i < list.length; i++) present[list[i].pid] = list[i];
    /* drop-out: player gone from the room */
    for (i = seats.length - 1; i >= 0; i--) {
      if (RFTEST && seats[i] === "tv-test") continue;
      if (!present[seats[i]]) {
        if (S) E.removePlayer(S, seats[i]);
        if (link) link.drop(seats[i]);
        seats.splice(i, 1);
      }
    }
    /* drop-in into a seat whose phone has been gone (closed tab) */
    for (i = 0; i < list.length && seats.length >= 4; i++) {
      var cand = list[i];
      if (cand.off || seats.indexOf(cand.pid) !== -1) continue;
      for (k = 0; k < seats.length; k++) {
        var occ = present[seats[k]];
        if (occ && occ.off) {
          if (S) E.removePlayer(S, seats[k]);
          if (link) link.drop(seats[k]);
          seats[k] = cand.pid;
          if (S && stage === "play") E.addPlayer(S, cand.pid);
          break;
        }
      }
    }
    /* drop-in */
    for (i = 0; i < list.length && seats.length < 4; i++) {
      if (seats.indexOf(list[i].pid) === -1) {
        seats.push(list[i].pid);
        if (S && stage === "play") { E.addPlayer(S, list[i].pid); assignLooks(); }
      }
    }
    /* a phone that closed its tab keeps its seat but steps out of play */
    if (S) {
      for (i = 0; i < S.players.length; i++) {
        var row = present[S.players[i].uid];
        S.players[i].active = !(row && row.off);
      }
    }
  }

  function gNode() { return (room && room.ridgefire && room.ridgefire.g) || {}; }
  function stageNow() { return gNode().stage || "lobby"; }

  /* ---------- game ---------- */
  var seenStart = null;
  function startGame() {
    S = E.create(Math.floor(Math.random() * 1e9));
    for (var i = 0; i < seats.length; i++) E.addPlayer(S, seats[i]);
    assignLooks();
    acc = 0;
  }
  function castById(id) {
    var list = E.CAST || [], i;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function assignLooks() {
    if (!S) return;
    var used = {}, list = (room && room.players) || {}, i, k, p, icon, found;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      icon = list[p.uid] && list[p.uid].icon;
      found = castById(icon);
      if (found && !used[found.id]) { p.who = found.id; used[found.id] = 1; }
      p.name = list[p.uid] && list[p.uid].name ? cleanName(list[p.uid].name) : "";
    }
    for (i = 0; i < S.players.length; i++) {
      if (S.players[i].who) continue;
      for (k = 0; k < (E.CAST || []).length; k++) {
        if (!used[E.CAST[k].id]) { S.players[i].who = E.CAST[k].id; used[E.CAST[k].id] = 1; break; }
      }
    }
  }
  function setStage(next) {
    if (!roomRef) return;
    roomRef.child("ridgefire/g/stage").set(next).catch(function () {});
  }

  var STEP = 1 / 60, acc = 0, lastT = 0, lastPub = 0;
  var linkStates = {};
  function gatherInputs() {
    var inputs = {}, i, uid2, li;
    if (!link) return inputs;
    for (i = 0; i < seats.length; i++) {
      uid2 = seats[i];
      li = link.inputs[uid2];
      if (li) inputs[uid2] = { x: li.x, y: li.y, j: li.j, f: li.f, jd: li.jd };
      linkStates[uid2] = link.peerState(uid2);
    }
    /* keyboard on the TV drives seat 1 (testing / remote debugging) */
    if (seats.length && (keys.x || keys.y || keys.j || keys.f || keys.jd)) {
      var k0 = inputs[seats[0]] || { x: 0, y: 0, j: 0, f: 0, jd: 0 };
      inputs[seats[0]] = { x: keys.x || k0.x, y: keys.y || k0.y, j: keys.j || k0.j, f: keys.f || k0.f, jd: (k0.jd || 0) + keys.jd };
    }
    return inputs;
  }

  var sndCtx = null;
  function sfx(kind) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || (window.GnSound && window.GnSound.muted && window.GnSound.muted())) return;
      if (!sndCtx) sndCtx = new AC();
      var c = sndCtx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.connect(g); g.connect(c.destination);
      if (kind === "shot") { o.type = "square"; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.06); g.gain.setValueAtTime(0.025, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07); o.start(t); o.stop(t + 0.08); }
      else if (kind === "boom") { o.type = "sawtooth"; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.3); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32); o.start(t); o.stop(t + 0.33); }
      else if (kind === "pick") { o.type = "triangle"; o.frequency.setValueAtTime(520, t); o.frequency.setValueAtTime(780, t + 0.08); o.frequency.setValueAtTime(1040, t + 0.16); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.31); }
      else if (kind === "down") { o.type = "square"; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.35); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.36); o.start(t); o.stop(t + 0.37); }
      else if (kind === "revive") { o.type = "sine"; o.frequency.setValueAtTime(440, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.25); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.31); }
    } catch (e) {}
  }

  function handleEvents() {
    if (!S || !S.events.length) return;
    var i, e, shotThisFrame = false;
    for (i = 0; i < S.events.length; i++) {
      e = S.events[i];
      if (e.k === "shot" && !shotThisFrame) { sfx("shot"); shotThisFrame = true; }
      else if (e.k === "boom" || e.k === "bossdead") sfx("boom");
      else if (e.k === "pick") sfx("pick");
      else if (e.k === "down") { sfx("down"); hapticSlot(e.e, [80, 40, 80]); }
      else if (e.k === "revive") sfx("revive");
      else if (e.k === "win" || e.k === "lose") finishRun(S.result);
    }
    S.events.length = 0;
  }
  function hapticSlot(slot, pattern) {
    if (!link) return;
    for (var i = 0; i < S.players.length; i++) if (S.players[i].slot === slot) link.haptic(S.players[i].uid, pattern);
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = window.innerWidth || 960, h = window.innerHeight || 540;
    var scale = Math.min(w / 960, h / 540);
    var cw = Math.round(960 * scale * dpr), ch = Math.round(540 * scale * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    canvas.style.width = Math.round(960 * scale) + "px";
    canvas.style.height = Math.round(540 * scale) + "px";
    canvas.style.left = Math.round((w - 960 * scale) / 2) + "px";
    canvas.style.top = Math.round((h - 540 * scale) / 2) + "px";
    ctx.setTransform(cw / 960, 0, 0, ch / 540, 0, 0);
  }
  window.addEventListener("resize", resize);

  function frame(ts) {
    var now = ts || Date.now();
    var dt = lastT ? (now - lastT) / 1000 : STEP;
    lastT = now;
    if (dt > 0.25) dt = 0.25;
    if (perf.last) {
      var fms = now - perf.last;
      perf.samples.push(fms);
      if (perf.samples.length > 600) perf.samples.shift();
    }
    perf.last = now;
    if (stage === "play" && S) {
      acc += dt;
      var inputs = gatherInputs();
      var n = 0;
      while (acc >= STEP && n < 4) { E.step(S, inputs, STEP); acc -= STEP; n++; }
      if (n === 4) acc = 0;
      handleEvents();
      A.draw(ctx, S, S.t, linkStates);
      paintAct();
      if (now - lastPub > 500) { lastPub = now; publishTv(); pushGear(); }
    } else if (stage === "lobby" || stage === "over") {
      /* attract backdrop: the ridge at night, slowly drifting */
      if (!attract) { attract = E.create(1); attract.attract = true; }
      attract.cam = (attract.cam + dt * 30) % 6000;
      A.draw(ctx, attract, (attract.t += dt), null);
    }
    requestAnimationFrame(frame);
  }
  var attract = null;

  function overArt(result) {
    var win = result === "win";
    var svg = '<svg viewBox="0 0 880 440" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><radialGradient id="rfo-g" cx="50%" cy="60%" r="60%"><stop offset="0" stop-color="' + (win ? "#ffd27a" : "#5a6a9a") + '" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>' +
      '<ellipse cx="440" cy="250" rx="420" ry="200" fill="url(#rfo-g)"/>';
    if (win) {
      /* the radar dish toppled, smoking, and a flag planted on the ridge */
      svg += '<path d="M40 360C200 330 420 340 840 350L840 440L40 440Z" fill="#2a263d"/><path d="M40 360C200 330 420 340 840 350L840 362C420 352 200 342 40 372Z" fill="#5a9463"/>' +
        '<g transform="translate(520 300) rotate(24)"><path d="M-120 0C-120 -70 120 -70 120 0Z" fill="#7f8ba6"/><path d="M-90 0C-90 -50 90 -50 90 0Z" fill="#b9c4da"/><rect x="-10" y="-6" width="20" height="50" fill="#4a5570"/></g>' +
        '<g fill="#6b7388" opacity=".6"><circle cx="470" cy="210" r="26"/><circle cx="520" cy="160" r="34"/><circle cx="580" cy="110" r="42"/></g>' +
        '<rect x="300" y="150" width="8" height="210" fill="#d9c59a"/><path d="M308 156L420 186L308 222Z" fill="#ff9f43"/>';
    } else {
      /* a downed scout helmet on the ridge under the moon */
      svg += '<circle cx="680" cy="110" r="44" fill="#fff2c4"/><circle cx="664" cy="98" r="40" fill="#0d1d4a"/>' +
        '<path d="M40 360C200 330 420 340 840 350L840 440L40 440Z" fill="#2a263d"/><path d="M40 360C200 330 420 340 840 350L840 362C420 352 200 342 40 372Z" fill="#3f6b4a"/>' +
        '<g transform="translate(420 330) rotate(-18)"><path d="M-70 0A70 60 0 0 1 70 0Z" fill="#9aa3b8"/><rect x="-90" y="-4" width="180" height="18" rx="8" fill="#6b7388"/><rect x="-30" y="-36" width="60" height="12" rx="6" fill="#1b2238"/></g>';
    }
    svg += "</svg>";
    setHtml(els["rf-over-art"], svg);
  }

  /* ---------- render UI ---------- */
  var ending = false;
  var finalScores = null;
  function takeScores() {
    var rows = [], list = (room && room.players) || {}, i, p, name;
    if (S && S.players.length) {
      for (i = 0; i < S.players.length; i++) {
        p = S.players[i];
        name = list[p.uid] && list[p.uid].name ? cleanName(list[p.uid].name) : "Player";
        rows.push({ name: name, score: p.score || 0, slot: p.slot });
      }
    } else {
      var plist = players();
      for (i = 0; i < plist.length && i < 4; i++) {
        rows.push({ name: plist[i].name, score: typeof list[plist[i].pid].score === "number" ? list[plist[i].pid].score : 0, slot: i });
      }
    }
    rows.sort(function (a, b) { return b.score - a.score; });
    return rows;
  }
  function awardRows() {
    var rows = [], i, p, list = (room && room.players) || {};
    if (!S) return rows;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      rows.push({
        name: list[p.uid] && list[p.uid].name ? cleanName(list[p.uid].name) : (p.name || "Scout"),
        slot: p.slot, who: p.who || "", stat: p.stat, score: p.score || 0
      });
    }
    return rows;
  }
  function paintAct() {
    var card = S && S.actCard;
    show(els["tv-act"], !!card);
    if (!card) return;
    setText(els["tv-act-kicker"], "Act " + card.n);
    setText(els["tv-act-name"], card.name);
    var scores = "", awards = "", i, row, a;
    for (i = 0; i < (card.rows || []).length; i++) {
      row = card.rows[i];
      scores += "<li>" + esc(row.name) + "<b>" + (row.score || 0) + "</b></li>";
    }
    for (i = 0; i < (card.awards || []).length; i++) {
      a = card.awards[i];
      awards += '<li class="tv-award"><i>' + esc(a.title) + "</i>" + esc(a.name) + "</li>";
    }
    setHtml(els["tv-act-scores"], scores);
    setHtml(els["tv-act-awards"], awards);
    if (link && link.tell) {
      for (i = 0; i < seats.length; i++) link.tell(seats[i], { k: "act", n: card.n, name: card.name, rows: card.rows, awards: card.awards });
    }
  }
  function pushGear() {
    if (!S || !link || !link.tell) return;
    var i, p;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      link.tell(p.uid, { k: "g", w: p.weapon, l: p.lv || 1 });
    }
  }
  function finishRun(result) {
    if (!S || ending) return;
    ending = true;
    show(els["tv-act"], false);
    S.result = result || S.result;
    finalScores = takeScores();
    S.awards = E.awardsFor(awardRows());
    overArt(S.result);
    if (link && link.tell) {
      for (var ai = 0; ai < seats.length; ai++) link.tell(seats[ai], { k: "end", awards: S.awards.awards, solo: !!S.awards.solo, summary: S.awards.summary || "" });
    }
    stage = "over";
    document.body.className = document.body.className.replace(/\s*is-playing/g, "").replace(/\s*is-over/g, "") + " is-over";
    show(els["rf-splash"], false);
    screen("tv-over");
    paintScores();
    var patch = { "ridgefire/g/stage": "over", "ridgefire/tv/st": "over", "ridgefire/tv/lives": S.lives };
    var list = (room && room.players) || {}, i, p, n;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (!p.uid || !list[p.uid] || !list[p.uid].name) continue;
      n = Math.round(p.score || 0);
      if (n < 0) n = 0;
      patch["players/" + p.uid + "/score"] = n;
    }
    if (roomRef) roomRef.update(patch).catch(function () {});
    try { els["tv-again"].focus(); } catch (e) {}
  }
  function paintScores() {
    var rows = finalScores || takeScores(), i, html = "";
    for (i = 0; i < rows.length; i++) {
      html += '<li><i style="background:' + E.COLORS[rows[i].slot] + '"></i>' + esc(rows[i].name) + "<b>" + rows[i].score + "</b></li>";
    }
    setHtml(els["tv-scores"], html);
    var pack = (S && S.awards && S.awards.awards) || [], ah = "", ai, award;
    for (ai = 0; ai < pack.length; ai++) {
      award = pack[ai];
      ah += '<li class="tv-award"><i>' + esc(award.title) + "</i>" + esc(award.name) + "</li>";
    }
    if (S && S.awards && S.awards.solo && S.awards.summary) ah += '<li class="tv-award">' + esc(S.awards.summary) + "</li>";
    setHtml(els["tv-awards"], ah);
    setText(els["tv-over-title"], S && S.result === "win" ? "You made it" : "Game over");
  }
  function render() {
    if (!room) return;
    show(els["rf-splash"], false);
    var st = stageNow();
    var g = gNode();
    var freshStart = st === "play" && typeof g.start === "number" && g.start !== seenStart;
    /* Keep the results up until the room actually leaves this run. */
    if (ending && st === "play" && !freshStart) st = "over";
    if (st === "lobby" || freshStart) ending = false;
    if (freshStart) {
      seenStart = g.start;
      finalScores = null;
      ending = false;
      startGame();
    }
    if (st !== stage) {
      stage = st;
      if (stage === "play" && !S) startGame();
      if (stage === "lobby") { S = null; ending = false; finalScores = null; }
      document.body.className = document.body.className.replace(/\s*is-playing/g, "").replace(/\s*is-over/g, "") + (stage === "play" ? " is-playing" : stage === "over" ? " is-over" : "");
    }
    syncSeats();
    setText(els["tv-room"], "Room " + code);
    if (stage === "play") {
      screen("");
    } else if (stage === "over") {
      screen("tv-over");
      if (S && S.result) overArt(S.result);
      paintScores();
      var active = document.activeElement;
      if (!NOINPUT && (!active || active === document.body)) { try { els["tv-again"].focus(); } catch (e2) {} }
    } else renderLobby();
    publishTv();
    tellShell(false);
  }
  function shadeHex(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    function ch(shift) { return Math.max(0, Math.min(255, ((n >> shift) & 255) + amt)); }
    return "rgb(" + ch(16) + "," + ch(8) + "," + ch(0) + ")";
  }
  function soldierSvg(helm, color) {
    var look = (window.RidgeArt && window.RidgeArt.lookId) ? window.RidgeArt.lookId() : (window.SOLDIER_LOOK || "current");
    if (look !== "current" && window.RidgeSoldierLooks && window.RidgeSoldierLooks.cardSvg) {
      var alt = window.RidgeSoldierLooks.cardSvg(look, helm, color);
      if (alt) return alt;
    }
    var dark = shadeHex(color, -60), top = "";
    if (helm === 1) top = '<path d="M68 58 L80 22 L92 58 Z" fill="' + dark + '"/><rect x="56" y="66" width="48" height="9" rx="2" fill="' + dark + '"/>';
    else if (helm === 2) top = '<path d="M62 74 A18 16 0 0 1 98 74 Z" fill="' + dark + '"/><rect x="42" y="68" width="76" height="9" rx="3" fill="' + dark + '"/>';
    else if (helm === 3) top = '<rect x="68" y="24" width="24" height="40" rx="4" fill="' + dark + '"/><rect x="56" y="66" width="48" height="9" rx="2" fill="' + dark + '"/>';
    else top = '<path d="M62 74 A18 16 0 0 1 98 74 Z" fill="' + dark + '"/><rect x="56" y="68" width="48" height="8" rx="2" fill="' + dark + '"/>';
    return '<svg viewBox="0 0 160 200" aria-hidden="true"><ellipse cx="76" cy="192" rx="42" ry="6" fill="rgba(0,0,0,0.45)"/>' +
      '<path d="M60 124 L50 174" stroke="#2b3147" stroke-width="14" stroke-linecap="round"/>' +
      '<path d="M92 124 L102 174" stroke="#2b3147" stroke-width="14" stroke-linecap="round"/>' +
      '<rect x="36" y="168" width="28" height="12" rx="3" fill="#1a1d2b"/>' +
      '<rect x="86" y="168" width="28" height="12" rx="3" fill="#1a1d2b"/>' +
      '<rect x="50" y="88" width="48" height="44" rx="12" fill="' + color + '"/>' +
      '<rect x="50" y="118" width="48" height="9" fill="' + dark + '"/>' +
      '<rect x="50" y="96" width="12" height="24" rx="3" fill="' + dark + '"/>' +
      '<circle cx="80" cy="74" r="20" fill="#f1c9a0"/>' + top +
      '<rect x="86" y="64" width="18" height="7" rx="1" fill="#1b2238"/>' +
      '<path d="M76 108 L108 112" stroke="#f1c9a0" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M98 112 L148 112" stroke="#3a3f52" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M112 103 L144 103" stroke="#707890" stroke-width="4" stroke-linecap="round"/></svg>';
  }
  function renderLobby() {
    screen("tv-lobby");
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    var list = players(), byIcon = {}, i, cards = "", cast = E.CAST || [];
    for (i = 0; i < list.length; i++) {
      if (castById(list[i].icon) && !byIcon[list[i].icon]) byIcon[list[i].icon] = list[i];
    }
    for (i = 0; i < cast.length; i++) {
      var c = cast[i];
      var owner = byIcon[c.id];
      cards += '<li class="tv-slot' + (owner ? " is-filled" : " is-open") + '"' +
        (owner ? ' style="border-color:' + c.color + '"' : "") + ">" +
        soldierSvg(c.helm, c.color) +
        '<p class="tv-slot-name" style="color:' + c.color + '">' + esc(c.name) + "</p>" +
        '<p class="tv-slot-who">' + (owner ? esc(owner.name) : "Open") + "</p></li>";
    }
    setHtml(els["tv-chips"], cards);
    els["tv-start"].disabled = list.length < 1;
    var active = document.activeElement;
    if (!els["tv-start"].disabled && (!active || active === document.body) && !NOINPUT) { try { els["tv-start"].focus(); } catch (e) {} }
  }

  var tvPub = "";
  function publishTv() {
    if (!roomRef) return;
    var o = { st: stage, lives: S ? S.lives : E.START_LIVES };
    var k = JSON.stringify(o);
    if (k === tvPub) return;
    tvPub = k;
    roomRef.child("ridgefire/tv").set(o).catch(function () {});
  }

  function askStart() {
    if (!roomRef) return;
    roomRef.child("ridgefire/g").update({ stage: "play", start: firebase.database.ServerValue.TIMESTAMP }).catch(function () {});
  }

  /* ---------- rooms ---------- */
  function randomCode() { var out = ""; for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return out; }
  function savedRoom() { try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; } }
  function saveRoom(value) { try { localStorage.setItem(ROOM_KEY, value); } catch (e) {} }
  function expired(data) { return typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS; }

  function createRoom(tries) {
    if (creating && !tries) return;
    creating = true;
    tries = tries || 0;
    if (tries > 8) {
      creating = false;
      message("Couldn't open a room. Check the TV's internet" + (VIA ? ". Trying again\u2026" : ", then reload."));
      if (VIA) setTimeout(function () { if (!code || !room) createRoom(0); }, 10000);
      return;
    }
    message("");
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (current) {
      if (current !== null) return undefined;
      return { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: GAME, ridgefire: { g: { stage: "lobby" } } };
    }, function (error, committed) {
      if (error || !committed) { createRoom(tries + 1); return; }
      creating = false;
      saveRoom(next);
      var prev = window.GnLife ? window.GnLife.tvTakePrev() : "";
      if (prev && prev !== next) db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: GAME }).catch(function () {});
      watch(next);
    }, false);
  }
  function openRoom() {
    var last = VIA ? savedRoom() : "";
    if (last.length !== 4) { createRoom(0); return; }
    message("");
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
    return {
      side: "tv", code: code, uid: uid, game: GAME, stage: stage,
      inGame: stage === "play", over: stage === "over", isHost: false, now: serverNow,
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
      ref.child("life").update({ closed: serverNow(), why: why || (stage === "over" ? "done" : "menu"), pause: null }).then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }
  function leaveNow() {
    if (roomRef) roomRef.off();
    if (link) link.close();
    roomRef = null; room = null; code = ""; qrFor = "";
    goHubMenu();
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    if (link) { link.close(); link = null; }
    code = next; room = null; seats = []; S = null; seenStart = null; stage = "lobby"; tvPub = "";
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery()); } catch (e) {}
    message("");
    roomRef = db.ref("rooms/" + code);
    link = RidgeLink.tv({ db: RidgeLink.compatDb(db), code: code });
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; deadRoom("No room " + code + "."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game === "lobby") { goHubMenu(); return; }
      if (data.game !== GAME) {
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      clearTimeout(deadTimer);
      if (followGo(data)) return;
      room = data;
      if (data.life && data.life.closed) {
        if (NOINPUT) { if (window.GnLife) window.GnLife.tvLeft(code); deadRoom("That game ended."); return; }
        leaveRoom("");
        return;
      }
      render();
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
    }, function () { message("Lost the connection. Check the TV's internet."); });
  }
  var deadTimer = 0;
  function deadRoom(text) {
    clearTimeout(deadTimer);
    if (!VIA) { message(text); show(els["tv-home"], true); return; }
    message(text + " Opening a new room\u2026");
    var from = code;
    deadTimer = setTimeout(function () {
      if (code !== from) return;
      if (roomRef) roomRef.off();
      roomRef = null; room = null;
      createRoom(0);
    }, 3000);
  }
  var bridgeSent = "";
  function tellShell(force) {
    if (!BRIDGE || !code || !room) return;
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
      var ok = target && target.tvId === uid && !expired(target) && !(target.life && target.life.closed);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game !== GAME) { toRootTv(next); return; }
      saveRoom(next);
      watch(next);
    }, function () { going = ""; });
    return false;
  }

  /* ---------- remote control + keyboard ---------- */
  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) if ((list[i].offsetWidth || list[i].offsetHeight) && !list[i].disabled) out.push(list[i]);
    return out;
  }
  var keyDir = { 37: [-1, 0], 39: [1, 0], 38: [0, -1], 40: [0, 1] };
  document.addEventListener("keydown", function (event) {
    var kc = event.keyCode;
    var key = event.key || "";
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack";
    if (isBack && !event.defaultPrevented) {
      var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
      if (!lifeOpen) { event.preventDefault(); leave(); }
      return;
    }
    if (stage === "play") {
      if (S && S.actCard && (kc === 13 || kc === 32)) { E.skipAct(S); event.preventDefault(); return; }
      if (keyDir[kc]) { if (keyDir[kc][0]) keys.x = keyDir[kc][0]; if (keyDir[kc][1]) keys.y = keyDir[kc][1]; event.preventDefault(); return; }
      if (kc === 90 || kc === 32 || kc === 13) { if (!keys.j) keys.jd++; keys.j = 1; event.preventDefault(); return; }
      if (kc === 88 || kc === 67) { keys.f = 1; event.preventDefault(); return; }
      return;
    }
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
  function stopGesture(event) { event.preventDefault(); }
  document.addEventListener("gesturestart", stopGesture, { passive: false });
  document.addEventListener("gesturechange", stopGesture, { passive: false });
  document.addEventListener("gestureend", stopGesture, { passive: false });
  document.addEventListener("dblclick", stopGesture, false);
  if (canvas) {
    canvas.addEventListener("touchstart", stopGesture, { passive: false });
    canvas.addEventListener("touchmove", stopGesture, { passive: false });
  }

  document.addEventListener("keyup", function (event) {
    var kc = event.keyCode;
    if (keyDir[kc]) { if (keyDir[kc][0]) keys.x = 0; if (keyDir[kc][1]) keys.y = 0; }
    if (kc === 90 || kc === 32 || kc === 13) keys.j = 0;
    if (kc === 88 || kc === 67) keys.f = 0;
  });
  els["tv-change"].addEventListener("click", leave);
  if (els["tv-home"]) els["tv-home"].addEventListener("click", goHubMenu);
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
  els["tv-to-lobby"].addEventListener("click", function () { ending = false; setStage("lobby"); });
  if (els["tv-act-next"]) els["tv-act-next"].addEventListener("click", function () { if (S && E.skipAct) E.skipAct(S); });
  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      return;
    }
    try {
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) {}
  });

  /* Test harness only: ?rftest=1 on localhost lets an automated test move the
     camera / make players tough for screenshots. Never on for players. */
  var RFTEST = false;
  try { RFTEST = /[?&]rftest=1/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname); } catch (e) {}

  window.__ridgefire = {
    state: function () { return S; },
    stage: function () { return stage; },
    seats: function () { return seats.slice(); },
    room: function () { return RFTEST ? room : null; },
    code: function () { return code; },
    link: function () { return link; },
    perf: function () {
      var a = perf.samples.slice().sort(function (x, y) { return x - y; });
      if (!a.length) return null;
      return { n: a.length, med: a[Math.floor(a.length / 2)], p95: a[Math.floor(a.length * 0.95)], max: a[a.length - 1] };
    },
    resetPerf: function () { perf.samples = []; },
    warp: function (x, zone) {
      if (!RFTEST || !S) return false;
      var i, p;
      if (zone && E.enterZone) E.enterZone(S, zone, typeof x === "number" ? x : 120, 200);
      else {
        if (S.zone && S.zone !== "main" && E.enterZone) E.enterZone(S, "main", x, 200);
        S.cam = Math.min(x, (S.bossX != null ? S.bossX : E.BOSS_X));
        for (i = 0; i < S.players.length; i++) {
          p = S.players[i];
          p.x = S.cam + 160 + i * 50; p.y = 200; p.vy = 0;
        }
      }
      return true;
    },
    tough: function (on) { if (RFTEST && S) S.testTough = !!on; },
    solo: function () {
      if (!RFTEST) return false;
      if (seats.indexOf("tv-test") === -1) seats.push("tv-test");
      askStart();
      return true;
    },
    /* Harness only: end the run with a score so the results screen can be checked. */
    reap: function () {
      if (!RFTEST || !S || !S.players.length || stage !== "play") return false;
      S.players[0].score = 800;
      if (S.players[1]) S.players[1].score = 250;
      S.lives = 1;
      var i;
      for (i = 0; i < S.players.length; i++) { S.players[i].down = true; S.players[i].active = true; }
      S.wipeT = 3;
      return true;
    },
    key: function (name, down) {
      if (!RFTEST) return;
      if (name === "left") keys.x = down ? -1 : 0;
      if (name === "right") keys.x = down ? 1 : 0;
      if (name === "up") keys.y = down ? -1 : 0;
      if (name === "down") keys.y = down ? 1 : 0;
      if (name === "jump") { if (down && !keys.j) keys.jd++; keys.j = down ? 1 : 0; }
      if (name === "fire") keys.f = down ? 1 : 0;
    }
  };

  function boot() {
    if (!window.firebase || !E) { message("Couldn't load. Check the TV's internet, then reload."); return; }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) { var v = snap.val(); offset = typeof v === "number" ? v : 0; });
    if (window.GnSound) window.GnSound.paint();
    resize();
    requestAnimationFrame(frame);
    var first = normalizeCode(param("room") || param("code"));
    message("");
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else openRoom();
    });
    auth.signInAnonymously().catch(function () { if (!started) message("Couldn't connect. Check the TV's internet, then reload."); });
  }
  boot();
})();
