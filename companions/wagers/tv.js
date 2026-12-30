/* Bet the Board: TV view. Strict ES5, Firebase 8.10.1. */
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
  var GUESS_GRACE = 700;
  var REVEAL_MS = 7000;
  var E = window.WagersEngine;
  var PACK = (window.WagersPack && window.WagersPack.PACK) || [];

  function $(id) { return document.getElementById(id); }
  var els = {};
  var ids = [
    "tv-room", "tv-mute", "tv-full", "tv-change", "tv-entry", "tv-form", "tv-code",
    "tv-msg", "tv-msg-text", "tv-new", "tv-lobby", "tv-code-big", "tv-link",
    "tv-count", "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-settings",
    "tv-settings-panel", "tv-settings-close", "tv-game", "wg-round", "wg-phase",
    "wg-timer", "wg-qk", "wg-qq", "wg-qu", "wg-locks", "wg-mat", "wg-reveal",
    "wg-ra", "wg-rn", "wg-banks", "wg-next-row", "tv-next", "tv-over", "wg-winner",
    "wg-cup-note", "wg-podium", "wg-final-list", "tv-again", "tv-lobby-back",
    "wg-confetti", "wg-entry-art", "wg-lobby-felt"
  ];
  var idx;
  for (idx = 0; idx < ids.length; idx++) els[ids[idx]] = $(ids[idx]);

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var uid = "";
  var qrFor = "";
  var state = null;
  var publicState = null;
  var lastCmdN = 0;
  var phaseTimer = 0;
  var tickTimer = 0;
  var muted = false;
  var audioCtx = null;
  var cupReportedKey = "";
  var leaving = false;
  var grooveTimer = 0;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setHtml(el, html) { if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function show(el, on) {
    if (!el) return;
    if (on) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(v) { return String(v || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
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
  function emuQuery() { return EMU ? "&emu=1" : ""; }
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function joinUrl(roomCode) { return baseDir() + "?room=" + roomCode + emuQuery(); }
  function roomUrl(roomCode) {
    return location.pathname + "?room=" + roomCode + emuQuery() + (VIA ? "&via=" + VIA : "");
  }

  function getAudio() {
    if (muted) return null;
    if (window.GnSound && window.GnSound.muted && window.GnSound.muted()) return null;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function tone(freq, dur, type, gainVal, delay) {
    var ctx = getAudio();
    if (!ctx) return;
    try {
      var now = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal || 0.12, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (e) {}
  }
  function noiseBurst(dur, gainVal) {
    var ctx = getAudio();
    var len, buf, data, i, src, g, now;
    if (!ctx || !ctx.createBuffer) return;
    try {
      now = ctx.currentTime;
      len = Math.floor(ctx.sampleRate * dur);
      buf = ctx.createBuffer(1, len, ctx.sampleRate);
      data = buf.getChannelData(0);
      for (i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      src = ctx.createBufferSource();
      src.buffer = buf;
      g = ctx.createGain();
      g.gain.setValueAtTime(gainVal || 0.12, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(g);
      g.connect(ctx.destination);
      src.start(now);
    } catch (e) {}
  }
  function playSfx(kind) {
    if (kind === "deal") { noiseBurst(0.12, 0.08); tone(420, 0.08, "triangle", 0.08, 0); }
    else if (kind === "tick") { tone(880, 0.05, "square", 0.05, 0); }
    else if (kind === "chip") { tone(980, 0.06, "square", 0.07, 0); tone(620, 0.08, "triangle", 0.06, 0.04); }
    else if (kind === "reveal") { tone(392, 0.18, "sine", 0.12, 0); tone(523.3, 0.22, "sine", 0.12, 0.12); tone(784, 0.4, "triangle", 0.14, 0.26); }
    else if (kind === "fanfare") { tone(392, 0.2, "triangle", 0.12, 0); tone(523.3, 0.2, "triangle", 0.12, 0.12); tone(659.3, 0.24, "triangle", 0.13, 0.24); tone(784, 0.5, "triangle", 0.15, 0.4); }
  }
  function startGroove() {
    if (grooveTimer || muted) return;
    grooveTimer = setInterval(function () {
      if (muted) return;
      tone(110, 0.18, "sine", 0.03, 0);
      tone(164.8, 0.16, "triangle", 0.02, 0.18);
    }, 900);
  }
  function stopGroove() {
    if (grooveTimer) { clearInterval(grooveTimer); grooveTimer = 0; }
  }

  function showScreen(name) {
    show(els["tv-entry"], name === "entry");
    show(els["tv-msg"], name === "msg");
    show(els["tv-lobby"], name === "lobby");
    show(els["tv-game"], name === "game");
    show(els["tv-over"], name === "over");
    show(els["tv-change"], name !== "entry");
  }
  function message(text) { setText(els["tv-msg-text"], text); showScreen("msg"); }

  function roomCfg() {
    var raw = room && room.wagers && room.wagers.cfg ? room.wagers.cfg : {};
    return E.normCfg ? E.normCfg(raw) : { rounds: 7, t: 45, dd: 1, bonus: 1 };
  }
  function guessSeconds() {
    var base = roomCfg().t || 45;
    var sec = base;
    if (window.GnHouse && typeof window.GnHouse.scaleSec === "function") sec = window.GnHouse.scaleSec(base);
    return Math.max(8, Math.round(sec));
  }
  function betSeconds() {
    var base = 35;
    var sec = base;
    if (window.GnHouse && typeof window.GnHouse.scaleSec === "function") sec = window.GnHouse.scaleSec(base);
    return Math.max(8, Math.round(sec));
  }

  function randomCode() {
    var letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    var out = "";
    var i;
    for (i = 0; i < 4; i++) out += letters.charAt(Math.floor(Math.random() * letters.length));
    return out;
  }
  function openRoom() {
    var tries = 0;
    function attempt() {
      tries += 1;
      if (tries > 10) { message("Could not open a room. Please reload."); return; }
      var next = randomCode();
      var ref = db.ref("rooms/" + next);
      ref.transaction(function (cur) {
        if (cur !== null && !(cur && typeof cur.createdAt === "number" && cur.createdAt < Date.now() - TWELVE_HOURS - 60000)) return undefined;
        var born = { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: "wagers", wagers: { stage: "lobby" } };
        if (window.GnHouse && window.GnHouse.forRoom) born.house = window.GnHouse.forRoom();
        return born;
      }, function (err, committed) {
        if (err || !committed) { attempt(); return; }
        watch(next);
      }, false);
    }
    attempt();
  }
  function isAuthority() {
    if (!room || !uid) return false;
    return room.tvId === uid || (!room.tvId && room.hostId === uid);
  }
  function clearPhaseTimer() {
    if (phaseTimer) { clearTimeout(phaseTimer); phaseTimer = 0; }
  }
  function playerCount() {
    var n = 0, k, players = (room && room.players) || {};
    for (k in players) {
      if (players.hasOwnProperty(k) && players[k] && players[k].name) n += 1;
    }
    return n;
  }
  function syncSnapshot(deadline, timerSec) {
    if (!roomRef || !state || !isAuthority()) return;
    var snap = E.publicSnapshot(state, deadline || 0, timerSec || 0);
    publicState = snap;
    roomRef.child("wagers").update({ stage: state.stage, s: JSON.stringify(snap) }).catch(function () {});
  }

  function startNewGame() {
    if (!room || !room.players || !isAuthority()) return;
    if (playerCount() < 2) return;
    clearPhaseTimer();
    cupReportedKey = "";
    state = E.createGame(room.players, PACK, roomCfg());
    E.beginGuess(state);
    roomRef.child("wagers/gss").remove().catch(function () {});
    roomRef.child("wagers/bet").remove().catch(function () {});
    playSfx("deal");
    startGroove();
    scheduleGuess();
  }
  function scheduleGuess() {
    var sec = guessSeconds();
    var deadline = serverNow() + sec * 1000;
    syncSnapshot(deadline, sec);
    renderGame(publicState);
    phaseTimer = setTimeout(function () { closeGuess(); }, sec * 1000 + GUESS_GRACE);
  }
  function collectGuesses() {
    var out = {};
    var map = room && room.wagers && room.wagers.gss ? room.wagers.gss : {};
    var i, uidKey, rec;
    if (!state) return out;
    for (i = 0; i < state.order.length; i++) {
      uidKey = state.order[i];
      rec = map[uidKey];
      if (rec && rec.r === state.round && E.parseGuess(rec.v) != null) out[uidKey] = rec.v;
    }
    return out;
  }
  function allGuessedNow() {
    var g = collectGuesses();
    var i;
    if (!state) return false;
    for (i = 0; i < state.order.length; i++) if (g[state.order[i]] == null) return false;
    return state.order.length > 0;
  }
  function closeGuess() {
    var g, i, uidKey;
    if (!state || !isAuthority() || state.phase !== "guess") return;
    clearPhaseTimer();
    g = collectGuesses();
    for (i = 0; i < state.order.length; i++) {
      uidKey = state.order[i];
      if (g[uidKey] != null) E.lockGuess(state, uidKey, g[uidKey]);
    }
    E.openBoard(state);
    playSfx("chip");
    scheduleBet();
  }
  function scheduleBet() {
    var sec = betSeconds();
    var deadline = serverNow() + sec * 1000;
    syncSnapshot(deadline, sec);
    renderGame(publicState);
    phaseTimer = setTimeout(function () { closeBet(); }, sec * 1000 + GUESS_GRACE);
  }
  function collectBets() {
    var out = {};
    var map = room && room.wagers && room.wagers.bet ? room.wagers.bet : {};
    var i, uidKey, rec;
    if (!state) return out;
    for (i = 0; i < state.order.length; i++) {
      uidKey = state.order[i];
      rec = map[uidKey];
      if (rec && rec.r === state.round && rec.s0 && rec.s1) out[uidKey] = rec;
    }
    return out;
  }
  function allBetNow() {
    var b = collectBets();
    var i;
    if (!state) return false;
    for (i = 0; i < state.order.length; i++) if (!b[state.order[i]]) return false;
    return state.order.length > 0;
  }
  function closeBet() {
    var b, i, uidKey;
    if (!state || !isAuthority() || state.phase !== "bet") return;
    clearPhaseTimer();
    b = collectBets();
    for (i = 0; i < state.order.length; i++) {
      uidKey = state.order[i];
      if (b[uidKey]) E.lockBet(state, uidKey, b[uidKey]);
    }
    E.reveal(state);
    playSfx("reveal");
    syncSnapshot(0, 0);
    renderGame(publicState);
    phaseTimer = setTimeout(function () { advanceNext(); }, REVEAL_MS);
  }
  function advanceNext() {
    if (!state || !isAuthority()) return;
    if (state.phase !== "reveal" && state.stage !== "play") return;
    clearPhaseTimer();
    E.nextRound(state);
    if (state.stage === "over") {
      playSfx("fanfare");
      stopGroove();
      syncSnapshot(0, 0);
      reportNightCup(publicState);
      renderOver(publicState);
      return;
    }
    roomRef.child("wagers/gss").remove().catch(function () {});
    roomRef.child("wagers/bet").remove().catch(function () {});
    playSfx("deal");
    scheduleGuess();
  }

  function reportNightCup(snap) {
    if (!window.GNNight || !snap || !snap.standings || !snap.standings.length) return;
    var key = code + ":" + snap.standings.map(function (p) { return p.name + ":" + p.bank; }).join(",");
    if (cupReportedKey === key) return;
    cupReportedKey = key;
    var places = [];
    var i;
    for (i = 0; i < snap.standings.length; i++) {
      places.push({ name: snap.standings[i].name, score: snap.standings[i].bank, place: snap.standings[i].rank || (i + 1) });
    }
    if (window.GNNight.finish({ game: "wagers", title: "Bet the Board", key: key, places: places }) && db) {
      window.GNNight.publish(db, code);
    }
  }

  function feltSvg() {
    return '<svg viewBox="0 0 120 120" aria-hidden="true"><rect x="8" y="16" width="104" height="88" rx="14" fill="#0a4d2c" stroke="#f5c518" stroke-width="6"/><circle cx="42" cy="60" r="16" fill="#f5c518"/><circle cx="78" cy="60" r="16" fill="#fff6dc"/></svg>';
  }

  function renderLobby() {
    showScreen("lobby");
    setText(els["tv-room"], "ROOM " + code);
    setText(els["tv-code-big"], code);
    var url = joinUrl(code);
    setText(els["tv-link"], url.replace(/^https?:\/\//, ""));
    setHtml(els["wg-lobby-felt"], feltSvg());
    if (qrFor !== url && typeof window.qrcode === "function" && els["tv-qr"]) {
      qrFor = url;
      try {
        var qr = window.qrcode(0, "M");
        qr.addData(url);
        qr.make();
        var n = qr.getModuleCount();
        var q = 2;
        var size = n + q * 2;
        var rects = "";
        var r, c;
        for (r = 0; r < n; r++) {
          for (c = 0; c < n; c++) {
            if (qr.isDark(r, c)) rects += '<rect x="' + (c + q) + '" y="' + (r + q) + '" width="1" height="1"/>';
          }
        }
        els["tv-qr"].innerHTML = '<svg viewBox="0 0 ' + size + " " + size + '" width="210" height="210" shape-rendering="crispEdges"><rect width="' + size + '" height="' + size + '" fill="#ffffff"/><g fill="#071428">' + rects + "</g></svg>";
      } catch (e) {}
    }
    var players = (room && room.players) || {};
    var ids = [];
    var k;
    for (k in players) {
      if (players.hasOwnProperty(k) && players[k] && players[k].name) ids.push(k);
    }
    ids.sort();
    setText(els["tv-count"], ids.length ? ("Players ready (" + ids.length + " / 10)") : "Waiting for players (2-10)");
    var html = "";
    var i;
    for (i = 0; i < ids.length; i++) {
      html += '<li class="tv-chip"><span class="tv-chip-dot" style="background:' + E.AVATARS[i % E.AVATARS.length] + '"></span>' + esc(players[ids[i]].name) + "</li>";
    }
    setHtml(els["tv-chips"], html);
    var canStart = ids.length >= 2;
    if (els["tv-start"]) els["tv-start"].disabled = !canStart;
    setText(els["tv-start-note"], canStart ? "Press OK or tap Play on the host phone." : "Need at least 2 players to deal.");
    paintCfg();
  }

  function paintCfg() {
    var cfg = roomCfg();
    var panel = els["tv-settings-panel"];
    var btns, i, key, val, on;
    if (!panel) return;
    btns = panel.querySelectorAll("[data-cfg]");
    for (i = 0; i < btns.length; i++) {
      key = String(btns[i].getAttribute("data-cfg") || "").split(":");
      val = key[1];
      on = false;
      if (key[0] === "rounds") on = String(cfg.rounds) === val;
      if (key[0] === "t") on = String(cfg.t) === val;
      if (key[0] === "dd") on = String(cfg.dd) === val;
      if (key[0] === "bonus") on = String(cfg.bonus) === val;
      btns[i].className = btns[i].className.replace(/ is-on/g, "") + (on ? " is-on" : "");
    }
  }
  function writeCfg(partial) {
    var cfg = roomCfg();
    var k;
    if (!roomRef || !isAuthority()) return;
    for (k in partial) if (partial.hasOwnProperty(k)) cfg[k] = partial[k];
    cfg = E.normCfg(cfg);
    roomRef.child("wagers/cfg").set(cfg).catch(function () {});
  }
  function toggleSettings(force) {
    var panel = els["tv-settings-panel"];
    var btn = els["tv-settings"];
    var open;
    if (!panel) return;
    open = force === true || force === false ? force : panel.hasAttribute("hidden");
    show(panel, open);
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function slotTitle(slot) {
    if (!slot) return "";
    if (slot.kind === "sta") return "Smaller than all";
    return E.formatNum(slot.val);
  }
  function liveBets() {
    if (state && state.phase === "bet") return collectBets();
    return (publicState && publicState.bets) || {};
  }

  function renderGame(snap) {
    var i, uidKey, p, html, slots, bets, names, n, slot, chips, authors, unit;
    if (!snap) return;
    showScreen("game");
    setText(els["tv-room"], "ROOM " + code);
    setText(els["wg-round"], "ROUND " + snap.round + " / " + snap.rounds + (snap.final ? "  FINAL" : ""));
    setText(els["wg-phase"], snap.phase === "guess" ? "SECRET GUESS" : snap.phase === "bet" ? "PLACE BETS" : "REVEAL");
    show(els["wg-timer"], (snap.phase === "guess" || snap.phase === "bet") && snap.deadline > 0);
    updateTimerDisplay(snap);
    setText(els["wg-qk"], snap.phase === "guess" ? "Secret guess" : snap.phase === "bet" ? "The board is set" : "Reveal");
    setText(els["wg-qq"], (snap.q && snap.q.q) || "");
    unit = snap.q && snap.q.unit ? ("Answer in " + snap.q.unit) : "";
    setText(els["wg-qu"], unit);

    html = "";
    for (i = 0; i < snap.order.length; i++) {
      uidKey = snap.order[i];
      p = snap.players[uidKey];
      n = false;
      if (snap.phase === "guess") n = (snap.lockedGuess || []).indexOf(uidKey) !== -1 || (collectGuesses()[uidKey] != null);
      else if (snap.phase === "bet") n = !!liveBets()[uidKey];
      else n = true;
      html += '<li class="wg-lock' + (n ? " is-on" : "") + '">' + esc(p ? p.name : uidKey) + (n ? " locked" : "") + "</li>";
    }
    setHtml(els["wg-locks"], html);

    show(els["wg-mat"], snap.phase === "bet" || snap.phase === "reveal");
    show(els["wg-reveal"], snap.phase === "reveal");
    show(els["wg-next-row"], snap.phase === "reveal");
    if (snap.phase === "reveal") {
      unit = snap.q && snap.q.unit ? (" " + snap.q.unit) : "";
      setText(els["wg-ra"], E.formatNum(snap.q.a) + unit);
      setText(els["wg-rn"], (snap.q && snap.q.note) || "");
    }
    if (snap.phase === "bet" || snap.phase === "reveal") {
      slots = snap.slots || [];
      bets = liveBets();
      html = "";
      for (i = 0; i < slots.length; i++) {
        slot = slots[i];
        authors = [];
        for (n = 0; n < (slot.uids || []).length; n++) {
          p = snap.players[slot.uids[n]];
          if (p) authors.push(p.name);
        }
        chips = "";
        for (uidKey in bets) {
          if (!bets.hasOwnProperty(uidKey)) continue;
          p = snap.players[uidKey];
          if (bets[uidKey].s0 === slot.id) chips += '<i class="wg-chip" style="background:' + (p ? p.color : "#f5c518") + '"></i>';
          if (bets[uidKey].s1 === slot.id) chips += '<i class="wg-chip" style="background:' + (p ? p.color : "#f5c518") + '"></i>';
        }
        html += '<div class="wg-slot' + (snap.phase === "reveal" && snap.winId === slot.id ? " is-win" : "") + '"><h3>' +
          esc(slotTitle(slot)) + '</h3><div class="wg-odds">' + slot.odds + ':1</div><div class="wg-authors">' +
          esc(authors.join(", ")) + '</div><div class="wg-chipstack">' + chips + "</div></div>";
      }
      setHtml(els["wg-mat"], html);
    }
    html = "";
    for (i = 0; i < snap.order.length; i++) {
      p = snap.players[snap.order[i]];
      if (!p) continue;
      html += "<li>" + esc(p.name) + " · " + E.formatNum(p.bank) + " chips</li>";
    }
    setHtml(els["wg-banks"], html);
  }

  function burstConfetti(box) {
    var html = "";
    var i, colors = ["#f5c518", "#ffe58a", "#38d39f", "#fff6dc", "#ff9f43"];
    if (!box) return;
    for (i = 0; i < 42; i++) {
      html += '<i style="left:' + Math.round(Math.random() * 98) + "%;background:" + colors[i % colors.length] + ";animation-delay:" + (Math.random() * 1.2).toFixed(2) + 's"></i>';
    }
    box.innerHTML = html;
  }

  function renderOver(snap) {
    var st, i, html, groups, slots, si, g, names, top;
    if (!snap) return;
    showScreen("over");
    setText(els["tv-room"], "ROOM " + code);
    st = snap.standings || [];
    top = [];
    for (i = 0; i < st.length; i++) if (st.length && st[i].bank === st[0].bank) top.push(st[i].name);
    if (top.length > 1) setText(els["wg-winner"], "TIE! " + top.join(" and ") + " with " + E.formatNum(st[0].bank) + " chips");
    else if (st.length) setText(els["wg-winner"], st[0].name + " wins with " + E.formatNum(st[0].bank) + " chips");
    else setText(els["wg-winner"], "Table closed");
    groups = [];
    for (i = 0; i < st.length; i++) {
      if (groups.length && groups[groups.length - 1][0].bank === st[i].bank) groups[groups.length - 1].push(st[i]);
      else groups.push([st[i]]);
    }
    slots = [1, 0, 2];
    html = "";
    for (si = 0; si < 3; si++) {
      g = groups[slots[si]];
      if (!g) { html += '<div class="wg-pod wg-pod-' + (slots[si] + 1) + '"></div>'; continue; }
      names = [];
      for (i = 0; i < g.length; i++) names.push(g[i].name);
      html += '<div class="wg-pod wg-pod-' + (slots[si] + 1) + '"><b>#' + (slots[si] + 1) + "</b><div>" + esc(names.join(", ")) + "</div><div>" + E.formatNum(g[0].bank) + " chips</div></div>";
    }
    setHtml(els["wg-podium"], html);
    html = "";
    for (i = 0; i < st.length; i++) {
      html += "<li>#" + st[i].rank + (st[i].tied ? " tied" : "") + " " + esc(st[i].name) + " · " + E.formatNum(st[i].bank) + " chips</li>";
    }
    setHtml(els["wg-final-list"], html);
    burstConfetti(els["wg-confetti"]);
  }

  function updateTimerDisplay(snap) {
    if (!snap || !snap.deadline) return;
    if (snap.phase !== "guess" && snap.phase !== "bet") return;
    var left = Math.max(0, Math.ceil((snap.deadline - serverNow()) / 1000));
    setText(els["wg-timer"], left + "s");
    if (els["wg-timer"]) els["wg-timer"].className = "wg-timer" + (left <= 5 ? " is-low" : "");
  }

  function watch(roomCode) {
    if (roomRef) roomRef.off();
    clearPhaseTimer();
    code = normalizeCode(roomCode);
    try { history.replaceState(null, "", roomUrl(code)); } catch (e) {}
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      room = snap.val();
      if (!room) { message("Room " + code + " was closed."); return; }
      if (window.GnHouse && room.house) window.GnHouse.adopt(room.house);
      if (!room.tvId && uid) roomRef.child("tvId").set(uid).catch(function () {});
      if (room.life && room.life.closed) { leaveRoom(""); return; }
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
      var v = room.wagers || { stage: "lobby" };
      if (isAuthority() && v.cmd && v.cmd.n && v.cmd.n > lastCmdN) {
        lastCmdN = v.cmd.n;
        if (v.cmd.a === "start" && (!v.stage || v.stage === "lobby")) { startNewGame(); return; }
        if (v.cmd.a === "again" && v.stage === "over") { startNewGame(); return; }
        if (v.cmd.a === "next" && state && state.phase === "reveal") { advanceNext(); return; }
      }
      if (isAuthority() && state && state.phase === "guess" && allGuessedNow()) { closeGuess(); return; }
      if (isAuthority() && state && state.phase === "bet" && allBetNow()) { closeBet(); return; }
      if (!v.stage || v.stage === "lobby") { renderLobby(); return; }
      var parsed = null;
      if (v.s) { try { parsed = JSON.parse(v.s); } catch (e) { parsed = null; } }
      if (parsed) publicState = parsed;
      if (v.stage === "over" && publicState) { reportNightCup(publicState); renderOver(publicState); }
      else if (publicState) renderGame(publicState);
    });
  }

  function stageNow() {
    var v = room && room.wagers;
    return (v && v.stage) || "lobby";
  }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: "wagers", stage: st,
      inGame: st === "play", over: st === "over", isHost: false, now: serverNow,
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leaveRoom("quit"); }
    };
  }
  function goHubMenu(roomCode) {
    var q = [];
    if (roomCode) q.push("room=" + roomCode);
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    location.replace("../../tv-picker.html" + (q.length ? "?" + q.join("&") : ""));
  }
  function leaveRoom(why) {
    if (leaving) return;
    leaving = true;
    var from = code;
    var ref = roomRef;
    var done = false;
    var go = function () {
      if (done) return;
      done = true;
      if (from && window.GnLife) window.GnLife.tvLeft(from);
      leaveNow();
    };
    if (ref && room && !(room.life && room.life.closed)) {
      ref.child("life").update({
        closed: serverNow(),
        why: why || (stageNow() === "over" ? "done" : "menu"),
        pause: null
      }).then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }
  function leaveNow() {
    var from = code;
    stopGroove();
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    code = "";
    qrFor = "";
    setText(els["tv-room"], "");
    goHubMenu(from);
  }

  function bindEvents() {
    setHtml(els["wg-entry-art"], feltSvg());
    if (els["tv-new"]) els["tv-new"].onclick = function () { openRoom(); };
    if (els["tv-form"]) {
      els["tv-form"].onsubmit = function (ev) {
        ev.preventDefault();
        var c = normalizeCode(els["tv-code"] ? els["tv-code"].value : "");
        if (c.length === 4) watch(c);
      };
    }
    if (els["tv-start"]) els["tv-start"].onclick = function () { startNewGame(); };
    if (els["tv-settings"]) els["tv-settings"].onclick = function () { toggleSettings(); };
    if (els["tv-settings-close"]) els["tv-settings-close"].onclick = function () { toggleSettings(false); };
    if (els["tv-settings-panel"]) {
      els["tv-settings-panel"].onclick = function (ev) {
        var t = ev.target;
        var parts, patch;
        while (t && t !== els["tv-settings-panel"] && !(t.getAttribute && t.getAttribute("data-cfg"))) t = t.parentNode;
        if (!t || !t.getAttribute || !t.getAttribute("data-cfg")) return;
        parts = String(t.getAttribute("data-cfg")).split(":");
        patch = {};
        if (parts[0] === "rounds") patch.rounds = Number(parts[1]);
        if (parts[0] === "t") patch.t = Number(parts[1]);
        if (parts[0] === "dd") patch.dd = parts[1] === "0" ? 0 : 1;
        if (parts[0] === "bonus") patch.bonus = parts[1] === "0" ? 0 : 1;
        writeCfg(patch);
      };
    }
    if (els["tv-next"]) els["tv-next"].onclick = function () { advanceNext(); };
    if (els["tv-again"]) els["tv-again"].onclick = function () { startNewGame(); };
    if (els["tv-lobby-back"]) els["tv-lobby-back"].onclick = function () { leave(); };
    if (els["tv-mute"]) {
      els["tv-mute"].onclick = function () {
        muted = !muted;
        els["tv-mute"].setAttribute("aria-pressed", muted ? "true" : "false");
        setText(els["tv-mute"], muted ? "Sound off" : "Sound on");
        if (muted) stopGroove();
      };
    }
    if (els["tv-full"]) {
      els["tv-full"].onclick = function () {
        try {
          if (!document.fullscreenElement) document.documentElement.requestFullscreen();
          else document.exitFullscreen();
        } catch (e) {}
      };
    }
    if (els["tv-change"]) els["tv-change"].onclick = function () { leave(); };
    document.addEventListener("keydown", function (ev) {
      var k = ev.key || "";
      var kc = ev.keyCode;
      var isBack = kc === 461 || kc === 10009 || kc === 27 || k === "Escape" || k === "GoBack" || k === "BrowserBack";
      if (isBack && !ev.defaultPrevented) {
        var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
        if (!lifeOpen) { ev.preventDefault(); leave(); }
        return;
      }
      if (k === "Enter" || k === " ") {
        if (els["tv-lobby"] && !els["tv-lobby"].hasAttribute("hidden") && els["tv-start"] && !els["tv-start"].disabled) {
          ev.preventDefault(); startNewGame();
        } else if (els["wg-next-row"] && !els["wg-next-row"].hasAttribute("hidden")) {
          ev.preventDefault(); advanceNext();
        } else if (els["tv-over"] && !els["tv-over"].hasAttribute("hidden")) {
          ev.preventDefault(); startNewGame();
        }
      }
    });
    tickTimer = setInterval(function () {
      if (publicState && (publicState.phase === "guess" || publicState.phase === "bet")) updateTimerDisplay(publicState);
    }, 250);
  }

  function boot() {
    bindEvents();
    if (!window.firebase || !E) { message("Could not load Bet the Board. Check connection and reload."); return; }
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
    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting..." : "Opening Bet the Board room...");
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else openRoom();
    });
    auth.signInAnonymously().catch(function () {
      if (!started) message("Could not connect. Check connection and reload.");
    });
  }
  boot();
})();
