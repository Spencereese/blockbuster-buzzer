/* Vault Heist: TV view.
   Strict ES5 (Chromium 56+ / TV browsers), Firebase 8.10.1 namespaced SDK.
   Synthesized Web Audio SFX, House Rules timer multiplier (GnHouse),
   Game Night Cup reporting (GNNight), zero emoji. */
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
  var BASE_CHOICE_SEC = 12;
  var LATE_CHOICE_SEC = 10;
  var RX_GAP_MS = 1500;
  var RX_MAX_BUBBLES = 4;
  var RX_SHOW_MS = 2600;
  var REVEAL_MS = 2800;
  var BUST_MS = 3400;
  var FLIP_MS = 950;
  var E = window.VaultEngine;

  function $(id) { return document.getElementById(id); }
  var els = {};
  var ids = [
    "tv-room", "tv-mute", "tv-full", "tv-change", "tv-entry", "tv-form", "tv-code",
    "tv-msg", "tv-msg-text", "tv-new", "tv-lobby", "tv-code-big", "tv-link",
    "tv-count", "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-settings", "tv-settings-panel", "tv-settings-close", "vh-entry-art",
    "vh-lobby-door", "tv-game", "vh-vault-pill", "vh-step-pill", "vh-deck-pill",
    "vh-traps-strip", "vh-timer-box", "vh-timer-val", "vh-floor-loot", "vh-relic-list",
    "vh-removed-val", "vh-card", "vh-card-tag", "vh-card-art", "vh-card-title",
    "vh-card-sub", "vh-reveal-bar", "vh-action-row", "vh-next-btn", "vh-crew-list",
    "vh-rx-toast", "tv-over", "vh-winner", "vh-cup-note", "vh-final-list",
    "vh-awards-list", "tv-again", "vh-bust-flash", "vh-flipper", "vh-podium", "vh-confetti", "vh-trophy"
  ];
  var idx;
  for (idx = 0; idx < ids.length; idx++) {
    els[ids[idx]] = $(ids[idx]);
  }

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
  var seenRx = {};
  var rxLastAt = {};
  var rxChips = {};
  var phaseTimer = 0;
  var tickTimer = 0;
  var muted = false;
  var audioCtx = null;
  var cupReportedKey = "";
  var lastFlipKey = "";
  var leaving = false;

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
    } catch (e) {
      return param("emu") === "1";
    }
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

  /* ---------- Synthesized Web Audio SFX ---------- */
  function getAudio() {
    if (muted) return null;
    if (window.GnSound && window.GnSound.muted && window.GnSound.muted()) return null;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch (e) {
      return null;
    }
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

  /* Card whoosh: short filtered noise sweep for the 3D flip. */
  function playWhoosh() {
    var ctx = getAudio();
    var len, buf, data, i, src, filt, g, now;
    if (!ctx || !ctx.createBuffer) return;
    try {
      now = ctx.currentTime;
      len = Math.floor(ctx.sampleRate * 0.32);
      buf = ctx.createBuffer(1, len, ctx.sampleRate);
      data = buf.getChannelData(0);
      for (i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      src = ctx.createBufferSource();
      src.buffer = buf;
      filt = ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(500, now);
      filt.frequency.exponentialRampToValueAtTime(2200, now + 0.26);
      g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
      src.connect(filt);
      filt.connect(g);
      g.connect(ctx.destination);
      src.start(now);
    } catch (e) {}
  }

  function playSfx(kind) {
    if (kind === "flip") {
      tone(220, 0.09, "sine", 0.08, 0);
      tone(330, 0.08, "triangle", 0.06, 0.04);
    } else if (kind === "loot") {
      tone(587.3, 0.14, "triangle", 0.12, 0);
      tone(783.9, 0.16, "triangle", 0.12, 0.08);
      tone(1046.5, 0.22, "sine", 0.10, 0.16);
    } else if (kind === "relic") {
      tone(523.3, 0.24, "sine", 0.13, 0);
      tone(659.3, 0.26, "sine", 0.13, 0.09);
      tone(783.9, 0.30, "sine", 0.14, 0.18);
      tone(1046.5, 0.45, "triangle", 0.14, 0.28);
    } else if (kind === "warn") {
      tone(185, 0.22, "sawtooth", 0.10, 0);
      tone(165, 0.26, "sawtooth", 0.10, 0.18);
    } else if (kind === "bust") {
      tone(440, 0.20, "sawtooth", 0.15, 0);
      tone(293.7, 0.22, "sawtooth", 0.15, 0.18);
      tone(440, 0.20, "sawtooth", 0.15, 0.36);
      tone(146.8, 0.45, "sawtooth", 0.16, 0.54);
    } else if (kind === "bail") {
      tone(392, 0.12, "triangle", 0.11, 0);
      tone(523.3, 0.14, "triangle", 0.11, 0.07);
      tone(659.3, 0.20, "sine", 0.12, 0.15);
    } else if (kind === "fanfare") {
      tone(392, 0.22, "triangle", 0.12, 0);
      tone(523.3, 0.22, "triangle", 0.12, 0.14);
      tone(659.3, 0.26, "triangle", 0.13, 0.28);
      tone(783.9, 0.52, "triangle", 0.15, 0.44);
    }
  }

  /* ---------- Screens ---------- */
  function showScreen(name) {
    show(els["tv-entry"], name === "entry");
    show(els["tv-msg"], name === "msg");
    show(els["tv-lobby"], name === "lobby");
    show(els["tv-game"], name === "game");
    show(els["tv-over"], name === "over");
    show(els["tv-change"], name !== "entry");
  }

  function message(text) {
    setText(els["tv-msg-text"], text);
    showScreen("msg");
  }

  /* ---------- House Rules Timer ---------- */
  /* 12s per card, 10s once 2+ traps are already out in this vault, scaled by House Rules. */
  function roomCfg() {
    var raw = room && room.vault && room.vault.cfg ? room.vault.cfg : {};
    return E.normCfg ? E.normCfg(raw) : { v: 5, relics: 1, t: 12 };
  }

  function choiceSeconds() {
    var cfg = roomCfg();
    var base;
    var sec;
    if (E.choiceSeconds) base = E.choiceSeconds(state, cfg);
    else {
      base = cfg.t || BASE_CHOICE_SEC;
      if (state && state.seenTraps && state.seenTraps.length >= 2) base = Math.max(8, base - 2);
    }
    sec = base;
    if (window.GnHouse && typeof window.GnHouse.scaleSec === "function") {
      sec = window.GnHouse.scaleSec(base);
    }
    return Math.max(8, Math.round(sec));
  }

  /* ---------- Room Creation & Ownership ---------- */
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
        if (cur !== null && !(cur && typeof cur.createdAt === "number" && cur.createdAt < Date.now() - TWELVE_HOURS - 60000)) {
          return undefined;
        }
        var born = {
          createdAt: firebase.database.ServerValue.TIMESTAMP,
          tvId: uid,
          game: "vault",
          vault: { stage: "lobby" }
        };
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

  function syncSnapshot(deadline, timerSec) {
    if (!roomRef || !state || !isAuthority()) return;
    var snap = E.publicSnapshot(state, deadline || 0, timerSec || choiceSeconds());
    publicState = snap;
    var payload = {
      stage: state.stage,
      s: JSON.stringify(snap)
    };
    roomRef.child("vault").update(payload).catch(function () {});
  }

  /* ---------- Game Flow (Authority on TV) ---------- */
  function startNewGame() {
    if (!room || !room.players || !isAuthority()) return;
    var pCount = 0;
    var k;
    for (k in room.players) {
      if (room.players.hasOwnProperty(k) && room.players[k] && room.players[k].name) pCount += 1;
    }
    if (pCount < 2) return;
    clearPhaseTimer();
    cupReportedKey = "";
    state = E.createGame(room.players, null, roomCfg());
    roomRef.child("vault/ch").remove().catch(function () {});
    syncSnapshot(0, choiceSeconds());
    renderGame(publicState);
    phaseTimer = setTimeout(doFlip, FLIP_MS);
  }

  function doFlip() {
    if (!state || !isAuthority() || state.stage !== "play") return;
    clearPhaseTimer();
    roomRef.child("vault/ch").remove().catch(function () {});
    var res = E.flipNextCard(state);
    playSfx("flip");

    if (res.event === "loot") {
      playSfx("loot");
      scheduleChoiceWindow();
    } else if (res.event === "relic") {
      playSfx("relic");
      scheduleChoiceWindow();
    } else if (res.event === "warn") {
      playSfx("warn");
      scheduleChoiceWindow();
    } else if (res.event === "bust") {
      playSfx("bust");
      triggerBustFlash();
      syncSnapshot(0, choiceSeconds());
      renderGame(publicState);
      phaseTimer = setTimeout(function () {
        if (!state || !isAuthority()) return;
        E.finishVault(state, true);
        syncSnapshot(0, choiceSeconds());
        renderGame(publicState);
      }, BUST_MS);
    } else {
      E.finishVault(state, false);
      syncSnapshot(0, choiceSeconds());
      renderGame(publicState);
    }
  }

  function scheduleChoiceWindow() {
    var sec = choiceSeconds();
    var deadline = serverNow() + sec * 1000;
    syncSnapshot(deadline, sec);
    renderGame(publicState);
    phaseTimer = setTimeout(function () {
      resolveTurnFromRoom();
    }, sec * 1000 + 250);
  }

  function collectTurnChoices() {
    var out = {};
    var ch = room && room.vault && room.vault.ch ? room.vault.ch : {};
    var active = state ? E.activeIds(state) : [];
    var i, pid, rec;
    for (i = 0; i < active.length; i++) {
      pid = active[i];
      rec = ch[pid];
      if (rec && rec.t === state.turn && (rec.c === "stay" || rec.c === "bail")) {
        out[pid] = rec.c;
      }
    }
    return out;
  }

  function allActiveChosen() {
    if (!state || state.phase !== "choose") return false;
    var active = E.activeIds(state);
    if (!active.length) return true;
    var ch = collectTurnChoices();
    var i;
    for (i = 0; i < active.length; i++) {
      if (!ch[active[i]]) return false;
    }
    return true;
  }

  /* Active players who never locked a choice before the deadline (auto-STAY). */
  function timedOutIds(ch) {
    var out = [];
    var active = state ? E.activeIds(state) : [];
    var i;
    for (i = 0; i < active.length; i++) {
      if (!ch[active[i]]) out.push(active[i]);
    }
    return out;
  }

  function resolveTurnFromRoom() {
    if (!state || !isAuthority() || state.phase !== "choose") return;
    clearPhaseTimer();
    var ch = collectTurnChoices();
    var timedOut = timedOutIds(ch);
    var rev = E.resolveChoices(state, ch);
    rev.timedOut = timedOut;
    if (rev.bailers.length > 0) playSfx("bail");
    else playSfx("flip");
    syncSnapshot(0, choiceSeconds());
    renderGame(publicState);

    phaseTimer = setTimeout(function () {
      if (!state || !isAuthority() || state.stage !== "play") return;
      var remaining = E.activeIds(state);
      if (remaining.length === 0) {
        E.finishVault(state, false);
        syncSnapshot(0, choiceSeconds());
        renderGame(publicState);
      } else {
        doFlip();
      }
    }, REVEAL_MS);
  }

  function advanceNextVault() {
    if (!state || !isAuthority()) return;
    if (state.phase !== "vaultEnd" && state.phase !== "bust") return;
    clearPhaseTimer();
    var res = E.advanceAfterVault(state);
    if (res.event === "over") {
      playSfx("fanfare");
      syncSnapshot(0, choiceSeconds());
      reportNightCup(publicState);
      renderOver(publicState);
      return;
    }
    roomRef.child("vault/ch").remove().catch(function () {});
    syncSnapshot(0, choiceSeconds());
    renderGame(publicState);
    phaseTimer = setTimeout(doFlip, FLIP_MS);
  }

  function reportNightCup(snap) {
    if (!window.GNNight || !snap || !snap.standings || !snap.standings.length) return;
    var key = code + ":" + snap.standings.map(function (p) { return p.name + ":" + p.bank; }).join(",");
    if (cupReportedKey === key) return;
    cupReportedKey = key;
    var places = [];
    var i;
    for (i = 0; i < snap.standings.length; i++) {
      places.push({
        name: snap.standings[i].name,
        score: snap.standings[i].bank,
        place: snap.standings[i].rank || (i + 1)
      });
    }
    if (window.GNNight.finish({ game: "vault", title: "Vault Heist", key: key, places: places }) && db) {
      window.GNNight.publish(db, code);
    }
  }

  function triggerBustFlash() {
    var el = els["vh-bust-flash"];
    if (!el) return;
    el.className = "vh-bust-flash";
    void el.offsetWidth;
    el.className = "vh-bust-flash is-on";
    var safe = document.querySelector(".tv-safe");
    if (safe) {
      safe.className = "tv-safe";
      void safe.offsetWidth;
      safe.className = "tv-safe is-shake";
    }
  }

  /* ---------- Reactions Toast ----------
     One bubble per player (a new reaction replaces that player's bubble),
     max 4 bubbles, shown in the header strip so they never cover the card
     or the reveal bar. TV also ignores repeats from one player < 1.5s apart. */
  function checkReactions(rxMap, playersMap) {
    if (!rxMap || !playersMap) return;
    var k, rec, name, label, now;
    for (k in rxMap) {
      if (!rxMap.hasOwnProperty(k)) continue;
      rec = rxMap[k];
      if (!rec || !rec.n || seenRx[k] === rec.n) continue;
      seenRx[k] = rec.n;
      now = Date.now();
      if (rxLastAt[k] && now - rxLastAt[k] < RX_GAP_MS) continue;
      rxLastAt[k] = now;
      name = playersMap[k] && playersMap[k].name ? playersMap[k].name : "Crew";
      label = E.REACTIONS[rec.k] || "";
      if (label) popReaction(k, name, label);
    }
  }

  function dropChip(uidKey) {
    var box = els["vh-rx-toast"];
    var chip = rxChips[uidKey];
    if (chip && box && chip.parentNode === box) box.removeChild(chip);
    delete rxChips[uidKey];
  }

  function popReaction(uidKey, name, label) {
    var box = els["vh-rx-toast"];
    var chip;
    if (!box) return;
    dropChip(uidKey);
    while (box.children.length >= RX_MAX_BUBBLES && box.firstChild) {
      var first = box.firstChild;
      var fk;
      for (fk in rxChips) {
        if (rxChips.hasOwnProperty(fk) && rxChips[fk] === first) delete rxChips[fk];
      }
      box.removeChild(first);
    }
    chip = document.createElement("div");
    chip.className = "vh-rx-chip";
    chip.setAttribute("data-uid", uidKey);
    chip.textContent = name + ": " + label;
    box.appendChild(chip);
    rxChips[uidKey] = chip;
    setTimeout(function () {
      if (rxChips[uidKey] === chip) dropChip(uidKey);
    }, RX_SHOW_MS);
  }

  /* ---------- Rendering ---------- */
  function renderLobby() {
    showScreen("lobby");
    setText(els["tv-room"], "ROOM " + code);
    setText(els["tv-code-big"], code);
    var url = joinUrl(code);
    setText(els["tv-link"], url.replace(/^https?:\/\//, ""));
    setHtml(els["vh-lobby-door"], E.svg.vaultDoor());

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
            if (qr.isDark(r, c)) {
              rects += '<rect x="' + (c + q) + '" y="' + (r + q) + '" width="1" height="1"/>';
            }
          }
        }
        els["tv-qr"].innerHTML = '<svg viewBox="0 0 ' + size + ' ' + size + '" width="210" height="210" shape-rendering="crispEdges"><rect width="' + size + '" height="' + size + '" fill="#ffffff"/><g fill="#0d0f14">' + rects + '</g></svg>';
      } catch (e) {}
    }

    var players = (room && room.players) || {};
    var ids = [];
    var k;
    for (k in players) {
      if (players.hasOwnProperty(k) && players[k] && players[k].name) ids.push(k);
    }
    ids.sort();
    setText(els["tv-count"], ids.length ? ("Crew ready (" + ids.length + " / 10)") : "Waiting for crew (2-10 players)");

    var html = "";
    var i;
    for (i = 0; i < ids.length; i++) {
      var col = E.AVATARS[i % E.AVATARS.length];
      html += '<li class="tv-chip"><span class="tv-chip-dot" style="background:' + col + '"></span>' + esc(players[ids[i]].name) + '</li>';
    }
    setHtml(els["tv-chips"], html);

    var canStart = ids.length >= 2;
    if (els["tv-start"]) els["tv-start"].disabled = !canStart;
    setText(els["tv-start-note"], canStart ? "Press OK or tap Play on the host phone." : "Need at least 2 players to crack Vault 1.");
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
      if (key[0] === "v") on = String(cfg.v) === val;
      if (key[0] === "t") on = String(cfg.t) === val;
      if (key[0] === "relics") on = String(cfg.relics) === val;
      btns[i].className = btns[i].className.replace(/ is-on/g, "") + (on ? " is-on" : "");
    }
  }

  function writeCfg( partial) {
    var cfg = roomCfg();
    var k;
    if (!roomRef || !isAuthority()) return;
    for (k in partial) {
      if (partial.hasOwnProperty(k)) cfg[k] = partial[k];
    }
    cfg = E.normCfg(cfg);
    roomRef.child("vault/cfg").set(cfg).catch(function () {});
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

  function renderGame(snap) {
    if (!snap) return;
    showScreen("game");
    setText(els["tv-room"], "ROOM " + code);
    setText(els["vh-vault-pill"], "VAULT " + snap.vault + " / " + snap.maxVaults);
    setText(els["vh-step-pill"], "STEP " + snap.step);
    setText(els["vh-deck-pill"], "DECK " + snap.deckLeft);

    /* Active Traps strip */
    var trapsHtml = "";
    var i, tr, isSeen, isBust, cls;
    for (i = 0; i < E.TRAPS.length; i++) {
      tr = E.TRAPS[i];
      isSeen = snap.seenTraps && snap.seenTraps.indexOf(tr.id) !== -1;
      isBust = snap.bustedTrap === tr.id && snap.phase === "bust";
      cls = "vh-trap-badge" + (isBust ? " is-bust" : (isSeen ? " is-warn" : ""));
      trapsHtml += '<span class="' + cls + '">' + esc(tr.shortName) + '</span>';
    }
    setHtml(els["vh-traps-strip"], trapsHtml);

    /* Timer */
    show(els["vh-timer-box"], snap.phase === "choose" && snap.deadline > 0);
    updateTimerDisplay(snap);

    /* Vault Floor panel */
    setText(els["vh-floor-loot"], "$" + snap.floorLoot + "M");
    var relHtml = "";
    var relicLost = (snap.phase === "bust") ||
      (snap.phase === "vaultEnd" && snap.lastVaultSummary && snap.lastVaultSummary.lostRelics && snap.lastVaultSummary.lostRelics.length > 0);
    if (snap.floorRelics && snap.floorRelics.length) {
      for (i = 0; i < snap.floorRelics.length; i++) {
        var r = snap.floorRelics[i];
        relHtml += '<div class="vh-relic-item' + (relicLost ? " is-lost" : "") + '"><div class="vh-relic-ico">' + E.svg.relic(r.id) + '</div>' +
          '<div class="vh-relic-info"><b>' + esc(r.name) + '</b>' +
          (relicLost ? '<span class="vh-lost-badge">LOST</span><span>Lost in the bust</span>' : '<span>+$' + r.val + 'M SOLO</span>') +
          '</div></div>';
      }
    } else {
      relHtml = '<p class="vh-empty-note">None on the floor yet</p>';
    }
    setHtml(els["vh-relic-list"], relHtml);

    if (snap.removedTraps && snap.removedTraps.length) {
      var names = [];
      for (i = 0; i < snap.removedTraps.length; i++) names.push(E.trapById(snap.removedTraps[i]).shortName);
      setText(els["vh-removed-val"], names.join(", "));
    } else {
      setText(els["vh-removed-val"], "None yet");
    }

    /* Center Card */
    renderCenterCard(snap);

    /* Reveal Bar: headline + per-player chips + status sub-line */
    if (snap.phase === "reveal" && snap.lastReveal) {
      var rev = snap.lastReveal;
      var timedOut = rev.timedOut || [];
      var chips = "";
      var head, bp;
      if (rev.bailers.length === 0) {
        head = timedOut.length ? "NOBODY BAILED - CREW STAYS" : "FULL CREW STAYS";
      } else {
        head = "CREW GETAWAY";
      }
      for (i = 0; i < rev.bailers.length; i++) {
        bp = snap.players[rev.bailers[i]];
        if (bp) chips += '<span class="vh-rv-chip is-bail">' + esc(bp.name) + ' &middot; BAILED +$' + bp.lastGain + 'M</span>';
      }
      for (i = 0; i < rev.stayers.length; i++) {
        var sp = snap.players[rev.stayers[i]];
        if (!sp) continue;
        if (timedOut.indexOf(rev.stayers[i]) !== -1) {
          chips += '<span class="vh-rv-chip is-timeout">' + esc(sp.name) + ' &middot; Timed out (STAY)</span>';
        } else {
          chips += '<span class="vh-rv-chip is-stay">' + esc(sp.name) + ' &middot; STAY</span>';
        }
      }
      if (rev.soloRelicVal > 0) {
        chips += '<span class="vh-rv-chip is-relic">SOLO RELIC STEAL: ' + esc(rev.soloRelicNames.join(", ")) + ' +$' + rev.soloRelicVal + 'M</span>';
      }
      var subLine = rev.stayers.length
        ? (rev.stayers.length + " pushing deeper into Vault " + snap.vault)
        : "Vault cleared! Moving to summary...";
      setHtml(els["vh-reveal-bar"], '<div class="vh-reveal-van">' + E.svg.getawayVan() + '</div><div class="vh-reveal-copy"><b class="vh-reveal-head">' + esc(head) + '</b><div class="vh-reveal-chips">' + chips + '</div><span class="vh-reveal-sub">' + esc(subLine) + '</span></div>');
      show(els["vh-reveal-bar"], true);
    } else {
      show(els["vh-reveal-bar"], false);
    }

    /* Next Vault button on vaultEnd */
    var showNext = snap.phase === "vaultEnd";
    show(els["vh-action-row"], showNext);
    if (showNext && els["vh-next-btn"]) {
      setText(els["vh-next-btn"], snap.vault >= snap.maxVaults ? "Final Heist Payout" : ("Crack Vault " + (snap.vault + 1)));
    }

    /* Right Crew Roster */
    var chMap = (room && room.vault && room.vault.ch) || {};
    var crewHtml = "";
    for (i = 0; i < snap.order.length; i++) {
      var pid = snap.order[i];
      var p = snap.players[pid];
      if (!p) continue;
      var rowCls = "vh-crew-row";
      var badgeText = "IN VAULT";
      var badgeCls = "vh-crew-badge";

      if (snap.phase === "reveal" && p.lastChoice === "bail") {
        rowCls += " is-bail";
        badgeText = "BAIL +$" + p.lastGain + "M";
        badgeCls += " is-bail";
      } else if (snap.phase === "reveal" && p.lastChoice === "stay") {
        badgeText = (snap.lastReveal && snap.lastReveal.timedOut && snap.lastReveal.timedOut.indexOf(pid) !== -1) ? "TIMED OUT" : "STAY";
        badgeCls += " is-stay";
      } else if (p.lastChoice === "bust") {
        rowCls += " is-bust";
        badgeText = "BUSTED";
        badgeCls += " is-bust";
      } else if (!p.inVault) {
        rowCls += " is-out";
        badgeText = "ESCAPED";
      } else if (snap.phase === "choose" && chMap[pid] && chMap[pid].t === snap.turn) {
        badgeText = "LOCKED";
        badgeCls += " is-locked";
      }

      var lostChip = "";
      if ((snap.phase === "bust" || (snap.phase === "vaultEnd" && snap.lastVaultSummary && snap.lastVaultSummary.busted)) &&
          p.lastChoice === "bust" && snap.lastCard && snap.lastCard.busted) {
        for (var bi = 0; bi < snap.lastCard.busted.length; bi++) {
          if (snap.lastCard.busted[bi].uid === pid) {
            lostChip = '<span class="vh-lost-chip">-$' + snap.lastCard.busted[bi].lost + 'M</span>';
          }
        }
      }
      crewHtml += '<li class="' + rowCls + '">' + lostChip +
        '<span class="vh-crew-dot" style="background:' + esc(p.color) + '"></span>' +
        '<span class="vh-crew-name">' + esc(p.name) + '</span>' +
        '<span class="' + badgeCls + '">' + esc(badgeText) + '</span>' +
        '<span class="vh-crew-bag">$' + p.bag + 'M</span>' +
        '<span class="vh-crew-bank">$' + p.bank + 'M</span>' +
        '</li>';
    }
    setHtml(els["vh-crew-list"], crewHtml);
  }

  function triggerFlip() {
    var fl = els["vh-flipper"];
    if (!fl) return;
    fl.className = "vh-flipper";
    void fl.offsetWidth;
    fl.className = "vh-flipper is-flipping";
  }

  function renderCenterCard(snap) {
    var card = els["vh-card"];
    var lc = snap.lastCard;
    var cls = "vh-card";
    var tag = "VAULT " + snap.vault + " / " + snap.maxVaults;
    var art = E.svg.vaultDoor();
    var title = "Cracking Vault " + snap.vault + "...";
    var sub = "Relic inside: " + (snap.nextRelic ? (snap.nextRelic.name + " (+$" + snap.nextRelic.val + "M)") : "Hidden");

    if (snap.phase === "vaultEnd" && snap.lastVaultSummary) {
      var sum = snap.lastVaultSummary;
      if (sum.busted) {
        cls += " is-bust";
        tag = "VAULT " + sum.vault + " BUSTED";
        art = E.svg.trap(sum.trapId);
        title = sum.trapName + " Triggered!";
        sub = "$" + sum.lostTotal + "M in unbanked bags lost. One " + sum.trapName + " card permanently disarmed.";
        if (sum.lostRelics && sum.lostRelics.length) sub += " " + E.lostRelicNote(sum.lostRelics) + ".";
      } else {
        cls += " is-relic";
        tag = "VAULT " + sum.vault + " COMPLETE";
        art = E.svg.getawayVan();
        title = "Clean Getaway!";
        sub = snap.vault >= snap.maxVaults ? "All 5 vaults cracked. Ready for the final payout." : ("Ready to crack Vault " + (snap.vault + 1) + ".");
        if (sum.lostRelics && sum.lostRelics.length) sub += " " + E.lostRelicNote(sum.lostRelics) + ".";
      }
    } else if (lc) {
      if (lc.kind === "loot") {
        cls += " is-loot";
        tag = "LOOT FOUND";
        art = E.svg.loot(lc.val);
        title = "$" + lc.val + "M Haul";
        if (lc.share === 0) {
          sub = "Too small to split — all $" + lc.val + "M goes to the floor";
        } else {
          sub = "+$" + lc.share + "M to each of " + lc.activeCount + " inside" + (lc.rem > 0 ? (" · $" + lc.rem + "M drops to floor") : " · clean split");
        }
      } else if (lc.kind === "relic") {
        cls += " is-relic";
        tag = "RARE RELIC";
        art = E.svg.relic(lc.id);
        title = lc.name + " (+$" + lc.val + "M)";
        sub = "Drops to the floor. Claimed ONLY if a single player bails alone!";
      } else if (lc.kind === "trap" && !lc.bust) {
        cls += " is-warn";
        tag = "TRAP WARNING";
        art = E.svg.trap(lc.trap);
        title = lc.name;
        sub = "First " + lc.name + " spotted! A second one busts everyone still inside.";
      } else if (lc.kind === "trap" && lc.bust) {
        cls += " is-bust";
        tag = "BUST! SECOND TRAP";
        art = E.svg.trap(lc.trap);
        title = lc.name + "!";
        sub = "Everyone still inside loses their unbanked bag ($" + lc.lostTotal + "M wiped)!";
        if (snap.floorRelics && snap.floorRelics.length) {
          var lostNow = [];
          var li;
          for (li = 0; li < snap.floorRelics.length; li++) lostNow.push(snap.floorRelics[li].name);
          sub += " " + E.lostRelicNote(lostNow) + ".";
        }
      }
    }

    var flipKey = snap.vault + ":" + snap.step + ":" + (snap.phase === "vaultEnd" ? "end" : (snap.phase === "bust" ? "bust" : "card"));
    if (flipKey !== lastFlipKey) {
      var firstDraw = lastFlipKey === "";
      lastFlipKey = flipKey;
      triggerFlip();
      if (!firstDraw && snap.phase !== "bust") playWhoosh();
    }
    if (card) card.className = cls;
    setText(els["vh-card-tag"], tag);
    setHtml(els["vh-card-art"], art);
    setText(els["vh-card-title"], title);
    setText(els["vh-card-sub"], sub);
  }

  var overShownKey = "";
  function trophySvg() {
    return '<svg viewBox="0 0 120 100" role="img" aria-label="Open vault trophy">' +
      '<rect x="8" y="10" width="70" height="80" rx="8" fill="#1b1f2b" stroke="#e8b84a" stroke-width="4"/>' +
      '<path d="M78 14l32-8v84l-32-6z" fill="#2b2312" stroke="#e8b84a" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="40" cy="50" r="18" fill="#0d0f14" stroke="#e8b84a" stroke-width="3"/>' +
      '<path d="M40 36v28M26 50h28" stroke="#f7d984" stroke-width="3"/>' +
      '<rect x="20" y="74" width="18" height="8" rx="2" fill="#f7d984"/>' +
      '<rect x="40" y="72" width="18" height="8" rx="2" fill="#e8b84a"/>' +
      '</svg>';
  }
  function burstConfetti(box) {
    var html = "";
    var i, colors = ["#e8b84a", "#f7d984", "#38d39f", "#f4efe6", "#ff9f43"];
    if (!box) return;
    for (i = 0; i < 46; i++) {
      var left = Math.round(Math.random() * 98);
      var delay = (Math.random() * 1.6).toFixed(2);
      var dur = (2.4 + Math.random() * 1.8).toFixed(2);
      if (i % 3 === 0) {
        html += '<i class="is-bar" style="left:' + left + '%;animation-delay:' + delay + 's;-webkit-animation-delay:' + delay + 's;animation-duration:' + dur + 's;-webkit-animation-duration:' + dur + 's"></i>';
      } else {
        var w = 8 + Math.round(Math.random() * 6);
        html += '<i style="left:' + left + '%;width:' + w + 'px;height:' + Math.round(w * 0.55) + 'px;background:' + colors[i % colors.length] + ';animation-delay:' + delay + 's;-webkit-animation-delay:' + delay + 's;animation-duration:' + dur + 's;-webkit-animation-duration:' + dur + 's"></i>';
      }
    }
    box.innerHTML = html;
  }
  function countUpAll(root, suffix, prefix) {
    if (!root) return;
    var nodes = root.querySelectorAll("[data-count]");
    var start = Date.now();
    var dur = 1100;
    function step() {
      var t = Math.min(1, (Date.now() - start) / dur);
      var e = 1 - Math.pow(1 - t, 3);
      var k;
      for (k = 0; k < nodes.length; k++) {
        var target = Number(nodes[k].getAttribute("data-count")) || 0;
        nodes[k].textContent = prefix + Math.round(target * e) + suffix;
      }
      if (t < 1) setTimeout(step, 40);
    }
    step();
  }

  function renderOver(snap) {
    if (!snap) return;
    showScreen("over");
    setText(els["tv-room"], "ROOM " + code);
    var st = snap.standings || [];
    if (st.length) {
      var topNames = E.topTiedNames(st);
      if (topNames.length > 1) {
        setText(els["vh-winner"], "TIE! " + E.joinNames(topNames) + " — $" + st[0].bank + "M each");
      } else {
        setText(els["vh-winner"], st[0].name + " Wins with $" + st[0].bank + "M!");
      }
    } else {
      setText(els["vh-winner"], "Heist Complete!");
    }

    var listHtml = "";
    var i, p;
    var groups = [];
    for (i = 0; i < st.length; i++) {
      p = st[i];
      if (groups.length && groups[groups.length - 1][0].bank === p.bank) groups[groups.length - 1].push(p);
      else groups.push([p]);
    }
    function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
    function metaText(q) {
      return plural(q.cleanVaults, "escape", "escapes") + " &middot; " + plural(q.relics, "relic", "relics") + " &middot; " + plural(q.busts, "bust", "busts");
    }
    /* Stepped podium: slot order left=2nd, center=1st, right=3rd */
    var podHtml = "";
    var slots = [1, 0, 2];
    var si, g, names, metas;
    for (si = 0; si < 3; si++) {
      g = groups[slots[si]];
      var place = slots[si] + 1;
      if (!g) {
        podHtml += '<div class="vh-pod vh-pod-' + place + ' vh-pod-empty"></div>';
        continue;
      }
      names = "";
      metas = "";
      if (g.length > 2) {
        var nm = [];
        for (i = 0; i < g.length; i++) nm.push(esc(g[i].name));
        names = '<span class="vh-pod-name is-many">' + E.joinNames(nm) + '</span>';
      } else {
        for (i = 0; i < g.length; i++) {
          names += '<span class="vh-pod-name">' + esc(g[i].name) + '</span>';
          metas += '<span class="vh-pod-meta">' + metaText(g[i]) + '</span>';
        }
      }
      var rk = g[0].rank || place;
      podHtml += '<div class="vh-pod vh-pod-' + place + '"><div class="vh-pod-people">' +
        '<span class="vh-pod-rank">#' + rk + (g.length > 1 || g[0].tied ? " (Tied)" : "") + '</span>' +
        names +
        '<span class="vh-pod-score" data-count="' + g[0].bank + '">$' + g[0].bank + 'M</span>' +
        metas +
        '</div><div class="vh-pod-block">' + rk + '</div></div>';
    }
    setHtml(els["vh-podium"], podHtml);
    /* Full standings in rank order (kept in the DOM for standings readers; podium rows are visually hidden) */
    for (var ai = 0; ai < st.length; ai++) {
      var ap = st[ai];
      var onPod = false;
      for (var gj = 0; gj < Math.min(3, groups.length) && !onPod; gj++) {
        if (groups[gj].indexOf(ap) !== -1) onPod = true;
      }
      if (onPod) {
        listHtml += '<li class="vh-final-row is-podium-dup" hidden>' +
          '<span class="vh-final-rank">#' + (ap.rank || (ai + 1)) + (ap.tied ? " (Tied)" : "") + '</span>' +
          '<span class="vh-final-name">' + esc(ap.name) + '</span>' +
          '<span class="vh-final-score">$' + ap.bank + 'M</span></li>';
      }
    }
    for (var gi = 3; gi < groups.length; gi++) {
      for (i = 0; i < groups[gi].length; i++) {
        p = groups[gi][i];
        listHtml += '<li class="vh-final-row">' +
          '<span class="vh-final-rank">#' + (p.rank || (gi + 1)) + (p.tied ? " (Tied)" : "") + '</span>' +
          '<span class="vh-final-name">' + esc(p.name) + '</span>' +
          '<span class="vh-final-meta">' + metaText(p) + '</span>' +
          '<span class="vh-final-score" data-count="' + p.bank + '">$' + p.bank + 'M</span>' +
          '</li>';
      }
    }
    setHtml(els["vh-final-list"], listHtml);
    show(els["vh-final-list"], listHtml !== "");

    var aw = snap.awards || [];
    var awHtml = "";
    for (i = 0; i < aw.length; i++) {
      awHtml += '<div class="vh-award-card">' +
        '<p class="vh-award-title">' + esc(aw[i].title) + '</p>' +
        '<p class="vh-award-winner">' + esc(aw[i].winner) + ' · <span class="vh-award-detail">' + esc(aw[i].detail) + '</span></p>' +
        '</div>';
    }
    setHtml(els["vh-awards-list"], awHtml);

    var overKey = code + ":" + st.map(function (q) { return q.name + q.bank; }).join(",");
    if (overKey !== overShownKey) {
      overShownKey = overKey;
      setHtml(els["vh-trophy"], trophySvg());
      burstConfetti(els["vh-confetti"]);
      countUpAll(els["tv-over"], "M", "$");
    }
  }

  function updateTimerDisplay(snap) {
    if (!snap || snap.phase !== "choose" || !snap.deadline) return;
    var left = Math.max(0, Math.ceil((snap.deadline - serverNow()) / 1000));
    setText(els["vh-timer-val"], left + "s");
    if (els["vh-timer-box"]) {
      els["vh-timer-box"].className = "vh-timer-box" + (left <= 4 ? " is-low" : "");
    }
  }

  /* ---------- Room Watcher ---------- */
  function watch(roomCode) {
    if (roomRef) roomRef.off();
    clearPhaseTimer();
    code = normalizeCode(roomCode);
    try { history.replaceState(null, "", roomUrl(code)); } catch (e) {}
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      room = snap.val();
      if (!room) {
        message("Room " + code + " was closed.");
        return;
      }
      if (window.GnHouse && room.house) {
        window.GnHouse.adopt(room.house);
      }
      if (!room.tvId && uid) {
        roomRef.child("tvId").set(uid).catch(function () {});
      }
      if (room.life && room.life.closed) {
        leaveRoom("");
        return;
      }
      /* Playlist Mode (and TV Back) put the same room in the lobby, or open
         the next game. Leave this page without closing the room so phones
         can follow and the next slot can start. */
      if (room.game && room.game !== "vault") {
        followRoomGame();
        return;
      }
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());

      var v = room.vault || { stage: "lobby" };
      if (v.rx && room.players) checkReactions(v.rx, room.players);

      /* Handle host phone commands */
      if (isAuthority() && v.cmd && v.cmd.n && v.cmd.n > lastCmdN) {
        lastCmdN = v.cmd.n;
        if (v.cmd.a === "start" && (!v.stage || v.stage === "lobby")) {
          startNewGame();
          return;
        }
        if (v.cmd.a === "again" && v.stage === "over") {
          startNewGame();
          return;
        }
        if (v.cmd.a === "next" && state && (state.phase === "vaultEnd" || state.phase === "bust")) {
          advanceNextVault();
          return;
        }
      }

      /* If everyone active has locked in their choice, reveal immediately */
      if (isAuthority() && state && state.phase === "choose" && allActiveChosen()) {
        resolveTurnFromRoom();
        return;
      }

      if (!v.stage || v.stage === "lobby") {
        renderLobby();
        return;
      }

      var parsed = null;
      if (v.s) {
        try { parsed = JSON.parse(v.s); } catch (e) { parsed = null; }
      }
      if (parsed) publicState = parsed;

      if (v.stage === "over" && publicState) {
        reportNightCup(publicState);
        renderOver(publicState);
      } else if (publicState) {
        renderGame(publicState);
      }
    });
  }

  function stageNow() {
    var v = room && room.vault;
    return (v && v.stage) || "lobby";
  }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: "vault", stage: st,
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
  function followRoomGame() {
    if (leaving) return;
    leaving = true;
    var from = code;
    if (roomRef) roomRef.off();
    roomRef = null;
    goHubMenu(from);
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
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    code = "";
    qrFor = "";
    setText(els["tv-room"], "");
    goHubMenu(from);
  }

  /* ---------- UI Events ---------- */
  function bindEvents() {
    setHtml(els["vh-entry-art"], E.svg.vaultDoor());

    if (els["tv-new"]) {
      els["tv-new"].onclick = function () { openRoom(); };
    }
    if (els["tv-form"]) {
      els["tv-form"].onsubmit = function (ev) {
        ev.preventDefault();
        var c = normalizeCode(els["tv-code"] ? els["tv-code"].value : "");
        if (c.length === 4) watch(c);
      };
    }
    if (els["tv-start"]) {
      els["tv-start"].onclick = function () { startNewGame(); };
    }
    if (els["tv-settings"]) {
      els["tv-settings"].onclick = function () { toggleSettings(); };
    }
    if (els["tv-settings-close"]) {
      els["tv-settings-close"].onclick = function () { toggleSettings(false); };
    }
    if (els["tv-settings-panel"]) {
      els["tv-settings-panel"].onclick = function (ev) {
        var t = ev.target;
        var parts, patch;
        while (t && t !== els["tv-settings-panel"] && !(t.getAttribute && t.getAttribute("data-cfg"))) t = t.parentNode;
        if (!t || !t.getAttribute || !t.getAttribute("data-cfg")) return;
        parts = String(t.getAttribute("data-cfg")).split(":");
        patch = {};
        if (parts[0] === "v") patch.v = parts[1] === "3" ? 3 : 5;
        if (parts[0] === "t") patch.t = parts[1] === "10" ? 10 : parts[1] === "15" ? 15 : 12;
        if (parts[0] === "relics") patch.relics = parts[1] === "0" ? 0 : 1;
        writeCfg(patch);
      };
    }
    if (els["vh-next-btn"]) {
      els["vh-next-btn"].onclick = function () { advanceNextVault(); };
    }
    if (els["tv-again"]) {
      els["tv-again"].onclick = function () { startNewGame(); };
    }
    if (els["tv-mute"]) {
      els["tv-mute"].onclick = function () {
        muted = !muted;
        els["tv-mute"].setAttribute("aria-pressed", muted ? "true" : "false");
        setText(els["tv-mute"], muted ? "Sound off" : "Sound on");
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
    if (els["tv-change"]) {
      els["tv-change"].onclick = function () { leave(); };
    }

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
          ev.preventDefault();
          startNewGame();
        } else if (els["vh-action-row"] && !els["vh-action-row"].hasAttribute("hidden")) {
          ev.preventDefault();
          advanceNextVault();
        } else if (els["tv-over"] && !els["tv-over"].hasAttribute("hidden")) {
          ev.preventDefault();
          startNewGame();
        }
      }
    });

    tickTimer = setInterval(function () {
      if (publicState && publicState.phase === "choose") {
        updateTimerDisplay(publicState);
      }
    }, 250);
  }

  /* ---------- Boot ---------- */
  function boot() {
    bindEvents();
    if (!window.firebase || !E) {
      message("Could not load Vault Heist. Check connection and reload.");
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

    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting..." : "Opening Vault Heist room...");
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
