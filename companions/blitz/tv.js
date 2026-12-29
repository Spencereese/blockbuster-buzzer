/* Letter Blitz: TV view.
   Strict ES5 (Chromium 56+ / TV browsers), Firebase 8.10.1 namespaced SDK.
   The TV is the game authority: it rolls letters, runs timers, scores each
   category with BlitzEngine, resolves challenge votes, and publishes a public
   snapshot as JSON in rooms/{code}/blitz/s.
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
  var ROLL_MS = 3200;
  var WRITE_SEC = 60;

  function roomCfg() {
    var raw = room && room.blitz && room.blitz.cfg ? room.blitz.cfg : {};
    return E.normCfg ? E.normCfg(raw) : { r: 3, w: 60, ch: 1, al: 1 };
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
      if (key[0] === "r") on = String(cfg.r) === val;
      if (key[0] === "w") on = String(cfg.w) === val;
      if (key[0] === "ch") on = String(cfg.ch) === val;
      if (key[0] === "al") on = String(cfg.al) === val;
      btns[i].className = btns[i].className.replace(/ is-on/g, "") + (on ? " is-on" : "");
    }
  }

  function writeCfg(partial) {
    var cfg = roomCfg();
    var k;
    if (!roomRef || !isAuthority()) return;
    for (k in partial) {
      if (partial.hasOwnProperty(k)) cfg[k] = partial[k];
    }
    cfg = E.normCfg(cfg);
    roomRef.child("blitz/cfg").set(cfg).catch(function () {});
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
  var REVIEW_SEC = 60;   /* safety fallback only: reveals are host/room paced */
  var VOTE_SEC = 8;
  var VOTE_RESULT_MS = 2600;
  var SUMMARY_SEC = 90;  /* safety fallback only: standings wait for host Next */
  var E = window.BlitzEngine;

  function $(id) { return document.getElementById(id); }
  var els = {};
  var ids = [
    "tv-room", "tv-mute", "tv-full", "tv-change", "tv-entry", "tv-form", "tv-code",
    "tv-msg", "tv-msg-text", "tv-new", "tv-lobby", "tv-code-big", "tv-link",
    "tv-count", "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-settings", "tv-settings-panel", "tv-settings-close", "lb-lobby-art",
    "tv-game", "lb-round-pill", "lb-phase-pill", "lb-timer-box", "lb-dial",
    "lb-timer-fill", "lb-timer-val", "lb-write", "lb-letter-kicker", "lb-drum",
    "lb-cats", "lb-reveal", "lb-reveal-letter", "lb-reveal-kicker", "lb-reveal-cat",
    "lb-answers", "lb-vote", "lb-reveal-hint", "lb-summary", "lb-summary-kicker",
    "lb-summary-list", "lb-progress", "lb-action-row", "lb-next-btn", "tv-over",
    "lb-crown", "lb-winner", "lb-final-list", "lb-awards-list", "tv-again", "lb-rest-list", "lb-confetti"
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
  var phaseTimer = 0;
  var muted = false;
  var audioCtx = null;
  var cupReportedKey = "";
  var locks = {};
  var lockOrder = [];
  var handledCh = {};
  var deadline = 0;
  var timerTotal = 0;
  var reviewLeftMs = 0;
  var reviewStartedAt = 0;
  var lastTickSec = -1;
  var lastSfxKey = "";
  var spinTimer = 0;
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
  function joinUrl(roomCode) { return baseDir() + "index.html?room=" + roomCode + emuQuery(); }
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

  function playSfx(kind) {
    var i;
    if (kind === "drum") {
      tone(180, 0.05, "square", 0.05, 0);
    } else if (kind === "ding") {
      tone(1318.5, 0.5, "sine", 0.14, 0);
      tone(1975.5, 0.6, "sine", 0.08, 0.02);
    } else if (kind === "tick") {
      tone(880, 0.06, "square", 0.07, 0);
    } else if (kind === "buzzer") {
      tone(140, 0.7, "sawtooth", 0.16, 0);
      tone(139, 0.7, "square", 0.08, 0);
    } else if (kind === "unique") {
      tone(659.3, 0.12, "triangle", 0.11, 0);
      tone(987.8, 0.2, "triangle", 0.11, 0.09);
    } else if (kind === "allit") {
      tone(659.3, 0.1, "triangle", 0.11, 0);
      tone(830.6, 0.1, "triangle", 0.11, 0.08);
      tone(1318.5, 0.3, "sine", 0.12, 0.16);
    } else if (kind === "dupe") {
      tone(220, 0.18, "sawtooth", 0.12, 0);
      tone(150, 0.24, "sawtooth", 0.12, 0.1);
    } else if (kind === "gavel") {
      tone(160, 0.09, "square", 0.16, 0);
      tone(120, 0.12, "square", 0.16, 0.16);
    } else if (kind === "reject") {
      tone(392, 0.16, "sawtooth", 0.12, 0);
      tone(261.6, 0.3, "sawtooth", 0.12, 0.14);
    } else if (kind === "allow") {
      tone(523.3, 0.14, "triangle", 0.12, 0);
      tone(784, 0.24, "triangle", 0.12, 0.12);
    } else if (kind === "fanfare") {
      var notes = [392, 523.3, 659.3, 783.9, 1046.5];
      for (i = 0; i < notes.length; i++) tone(notes[i], i === notes.length - 1 ? 0.7 : 0.2, "triangle", 0.13, i * 0.13);
    }
  }

  function unlockAudio() {
    getAudio();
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
  function scaled(sec) {
    var out = sec;
    if (window.GnHouse && typeof window.GnHouse.scaleSec === "function") {
      out = window.GnHouse.scaleSec(sec);
    }
    return Math.max(3, Math.round(out));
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
          game: "blitz",
          blitz: { stage: "lobby" }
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

  function gameIds() {
    return state ? E.playerIds(state.players) : [];
  }

  function blitzNode() {
    return (room && room.blitz) || {};
  }

  /* Progress for the TV pills: filled count + locked, never the words. */
  function progressList() {
    var ids2 = gameIds();
    var ans = blitzNode().ans || {};
    var out = [];
    var i, j, pid, rec, filled;
    for (i = 0; i < ids2.length; i++) {
      pid = ids2[i];
      rec = ans[pid];
      filled = 0;
      if (rec && state && Number(rec.r) === state.round) {
        for (j = 0; j < 5; j++) {
          if (rec["a" + j] && String(rec["a" + j]).replace(/\s+/g, "")) filled += 1;
        }
      }
      out.push({
        id: pid,
        name: state.players[pid].name,
        filled: filled,
        locked: !!(rec && state && Number(rec.r) === state.round && Number(rec.lock) === 1),
        ok: isOk(pid)
      });
    }
    return out;
  }

  function isOk(pid) {
    var ok = blitzNode().ok || {};
    if (!state || state.phase !== "reveal") return false;
    return !!(ok[pid] && ok[pid].k === okKey());
  }

  function okKey() {
    return state ? ("r" + state.round + "c" + state.cat) : "";
  }

  function collectAnswers() {
    var ans = blitzNode().ans || {};
    var out = {};
    var ids2 = gameIds();
    var i, j, pid, rec, row;
    for (i = 0; i < ids2.length; i++) {
      pid = ids2[i];
      rec = ans[pid];
      row = [];
      for (j = 0; j < 5; j++) {
        row.push(rec && Number(rec.r) === state.round && rec["a" + j] ? String(rec["a" + j]) : "");
      }
      out[pid] = row;
    }
    return out;
  }

  function buildSnapshot() {
    var snap = {
      v: 1,
      stage: state.stage,
      phase: state.phase,
      round: state.round,
      rounds: state.rounds,
      letter: state.letter,
      cats: state.cats,
      cat: state.cat,
      deadline: deadline,
      timerSec: timerTotal,
      players: {},
      progress: progressList()
    };
    var ids2 = gameIds();
    var i, c, rows, out;
    for (i = 0; i < ids2.length; i++) {
      snap.players[ids2[i]] = { name: state.players[ids2[i]].name, score: state.players[ids2[i]].score };
    }
    if (state.phase === "reveal" || state.phase === "vote") {
      rows = state.results[state.cat] || [];
      out = [];
      for (i = 0; i < rows.length; i++) {
        out.push({
          id: rows[i].id, name: rows[i].name, text: rows[i].text, status: rows[i].status,
          pts: rows[i].pts, allit: !!rows[i].allit, allowed: !!rows[i].allowed
        });
      }
      snap.rows = out;
    }
    if (state.vote) {
      snap.vote = {
        id: state.vote.id,
        target: state.vote.target,
        targetName: state.players[state.vote.target] ? state.players[state.vote.target].name : "",
        byName: state.players[state.vote.by] ? state.players[state.vote.by].name : "",
        result: state.vote.result || "",
        allow: state.vote.allow || 0,
        reject: state.vote.reject || 0,
        votesIn: countVotes()
      };
    }
    if (state.phase === "summary") {
      snap.roundScores = state.roundScores;
      snap.standings = E.standings(state);
    }
    if (state.stage === "over") {
      snap.standings = state.standings || E.standings(state);
      snap.awards = state.awards || [];
      snap.winner = state.winner || "";
    }
    c = state.results;
    return snap;
  }

  function countVotes() {
    var v = blitzNode().v || {};
    var n = 0;
    var k;
    if (!state || !state.vote) return 0;
    for (k in v) {
      if (v.hasOwnProperty(k) && v[k] && v[k].k === state.vote.id && k !== state.vote.target && state.players[k]) n += 1;
    }
    return n;
  }

  function publish() {
    if (!roomRef || !state || !isAuthority()) return;
    publicState = buildSnapshot();
    roomRef.child("blitz").update({
      stage: state.stage,
      s: JSON.stringify(publicState)
    }).catch(function () {});
  }

  /* ---------- Game Flow (Authority on TV) ---------- */
  function startNewGame() {
    if (!room || !room.players || !isAuthority()) return;
    var players = {};
    var k, n = 0;
    for (k in room.players) {
      if (room.players.hasOwnProperty(k) && room.players[k] && room.players[k].name) {
        players[k] = { name: room.players[k].name };
        n += 1;
      }
    }
    if (n < 2) return;
    clearPhaseTimer();
    cupReportedKey = "";
    locks = {};
    handledCh = {};
    state = E.createGame(players, null, roomCfg());
    WRITE_SEC = (state.cfg && state.cfg.w) || 60;
    roomRef.child("blitz/ans").remove().catch(function () {});
    roomRef.child("blitz/ok").remove().catch(function () {});
    roomRef.child("blitz/ch").remove().catch(function () {});
    roomRef.child("blitz/v").remove().catch(function () {});
    beginRoll();
  }

  function beginRoll() {
    clearPhaseTimer();
    state.phase = "roll";
    deadline = 0;
    timerTotal = 0;
    lockOrder = [];
    publish();
    renderGame(publicState);
    phaseTimer = setTimeout(beginWrite, ROLL_MS);
  }

  function beginWrite() {
    var sec;
    if (!state || !isAuthority()) return;
    clearPhaseTimer();
    state.phase = "write";
    sec = scaled(WRITE_SEC);
    timerTotal = sec;
    deadline = serverNow() + sec * 1000;
    playSfx("ding");
    publish();
    renderGame(publicState);
    phaseTimer = setTimeout(endWrite, sec * 1000 + 900);
  }

  function allLocked() {
    var p = progressList();
    var i;
    if (!p.length) return false;
    for (i = 0; i < p.length; i++) {
      if (!p[i].locked) return false;
    }
    return true;
  }

  function endWrite() {
    if (!state || !isAuthority() || state.phase !== "write") return;
    clearPhaseTimer();
    playSfx("buzzer");
    E.setAnswers(state, collectAnswers());
    deadline = 0;
    beginReview(true);
  }

  function beginReview(fresh) {
    var sec = scaled(REVIEW_SEC);
    clearPhaseTimer();
    state.phase = "reveal";
    if (fresh) reviewLeftMs = sec * 1000;
    reviewStartedAt = serverNow();
    deadline = reviewStartedAt + reviewLeftMs;
    timerTotal = sec;
    publish();
    renderGame(publicState);
    phaseTimer = setTimeout(nextCategory, reviewLeftMs + 150);
  }

  function pauseReview() {
    var spent = serverNow() - reviewStartedAt;
    reviewLeftMs = Math.max(1500, reviewLeftMs - spent);
    clearPhaseTimer();
  }

  function findChallenge() {
    var ch = blitzNode().ch || {};
    var k;
    for (k in ch) {
      if (!ch.hasOwnProperty(k) || !ch[k]) continue;
      if (handledCh[k + ":" + ch[k].n]) continue;
      handledCh[k + ":" + ch[k].n] = 1;
      if (!state.players[k]) continue;
      if (E.canChallenge(state, ch[k].k) && ch[k].k !== k) return { by: k, target: ch[k].k };
    }
    return null;
  }

  function startVote(found) {
    var sec = scaled(VOTE_SEC);
    pauseReview();
    E.openVote(state, found.target, found.by);
    timerTotal = sec;
    deadline = serverNow() + sec * 1000;
    playSfx("gavel");
    publish();
    renderGame(publicState);
    phaseTimer = setTimeout(endVote, sec * 1000 + 300);
  }

  function eligibleVoters() {
    var ids2 = gameIds();
    var out = [];
    var i;
    for (i = 0; i < ids2.length; i++) {
      if (!state.vote || ids2[i] !== state.vote.target) out.push(ids2[i]);
    }
    return out;
  }

  function allVoted() {
    var el = eligibleVoters();
    return state.vote && countVotes() >= el.length;
  }

  function endVote() {
    var v = blitzNode().v || {};
    var votes = {};
    var k, res;
    if (!state || !isAuthority() || state.phase !== "vote" || !state.vote) return;
    clearPhaseTimer();
    for (k in v) {
      if (v.hasOwnProperty(k) && v[k] && v[k].k === state.vote.id) votes[k] = v[k].val;
    }
    res = E.resolveVote(state, votes);
    if (res) playSfx(res.result === "rejected" ? "reject" : "allow");
    deadline = 0;
    publish();
    renderGame(publicState);
    phaseTimer = setTimeout(function () {
      if (!state || !isAuthority()) return;
      state.vote = null;
      beginReview(false);
    }, VOTE_RESULT_MS);
  }

  function allOk() {
    var ids2 = gameIds();
    var i;
    if (!ids2.length || state.phase !== "reveal") return false;
    for (i = 0; i < ids2.length; i++) {
      if (!isOk(ids2[i])) return false;
    }
    return true;
  }

  function nextCategory() {
    if (!state || !isAuthority()) return;
    if (state.phase !== "reveal") return;
    if (state.vote && state.vote.result === "" ) return;
    clearPhaseTimer();
    state.vote = null;
    if (state.cat < 4) {
      state.cat += 1;
      beginReview(true);
      return;
    }
    E.finishRound(state);
    state.phase = "summary";
    timerTotal = SUMMARY_SEC;
    deadline = serverNow() + SUMMARY_SEC * 1000;
    publish();
    renderGame(publicState);
    phaseTimer = setTimeout(afterSummary, SUMMARY_SEC * 1000);
  }

  function afterSummary() {
    if (!state || !isAuthority() || state.phase !== "summary") return;
    clearPhaseTimer();
    if (state.round >= state.rounds) {
      E.finishGame(state, locks);
      deadline = 0;
      playSfx("fanfare");
      publish();
      reportNightCup(publicState);
      renderOver(publicState);
      return;
    }
    state.round += 1;
    E.startRound(state);
    roomRef.child("blitz/ok").remove().catch(function () {});
    beginRoll();
  }

  function reportNightCup(snap) {
    if (!window.GNNight || !snap || !snap.standings || !snap.standings.length) return;
    var key = code + ":blitz:" + snap.standings.map(function (p) { return p.name + ":" + p.score; }).join(",");
    if (cupReportedKey === key) return;
    cupReportedKey = key;
    var places = [];
    var i;
    for (i = 0; i < snap.standings.length; i++) {
      places.push({
        name: snap.standings[i].name,
        score: snap.standings[i].score,
        place: snap.standings[i].rank || (i + 1)
      });
    }
    if (window.GNNight.finish({ game: "blitz", title: "Letter Blitz", key: key, places: places }) && db) {
      window.GNNight.publish(db, code);
    }
  }

  /* ---------- Rendering ---------- */
  function renderLobby() {
    var players = (room && room.players) || {};
    var ids2 = [];
    var html = "";
    var k, url;
    showScreen("lobby");
    setText(els["tv-room"], "ROOM " + code);
    setText(els["tv-code-big"], code);
    for (k in players) {
      if (players.hasOwnProperty(k) && players[k] && players[k].name) ids2.push(k);
    }
    ids2.sort();
    for (k = 0; k < ids2.length; k++) {
      html += "<li>" + esc(players[ids2[k]].name) + (ids2[k] === room.hostId ? ' <span class="lb-host-pill">Host</span>' : "") + "</li>";
    }
    setHtml(els["tv-chips"], html);
    setText(els["tv-count"], ids2.length + (ids2.length === 1 ? " player" : " players") + " joined (2-10)");
    if (els["tv-start"]) els["tv-start"].disabled = ids2.length < 2;
    setText(els["tv-start-note"], ids2.length < 2 ? "Need at least 2 players to start." : "Press OK on the remote or tap Play on the host phone.");
    paintCfg();
    url = joinUrl(code);
    setText(els["tv-link"], url.replace(/^https?:\/\//, "").replace(/[?&]emu=1/, ""));
    if (qrFor !== url && typeof window.qrcode === "function" && els["tv-qr"]) {
      try {
        var qr = window.qrcode(0, "M");
        qr.addData(url);
        qr.make();
        els["tv-qr"].innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
        qrFor = url;
      } catch (e) {}
    }
  }

  /* Vertical spinning letter reel: a strip of letters scrolls through an
     overflow-hidden drum window, decelerates (ease-out) and snaps onto the
     rolled letter with a spring bounce. */
  var REEL_H = 196;
  var reelBuilt = false;
  var reelKey = "";
  var reelTickTimer = 0;
  function reelEnsure() {
    var d = els["lb-drum"];
    if (!d || reelBuilt) return;
    reelBuilt = true;
    d.innerHTML = E.svg.drum(" ") +
      '<div class="lb-reel-window" id="lb-reel-window"><div class="lb-reel-strip" id="lb-reel-strip"></div></div>' +
      '<span class="lb-reel-pin" aria-hidden="true"></span>';
  }
  function reelStripHtml(list) {
    var html = "";
    var i;
    for (i = 0; i < list.length; i++) html += '<div class="lb-reel-item">' + esc(list[i]) + '</div>';
    return html;
  }
  function reelRand() { return E.LETTERS[Math.floor(Math.random() * E.LETTERS.length)]; }
  function startSpin(snap) {
    var strip, list, i;
    reelEnsure();
    if (!snap) return;
    var key = snap.round + ":" + snap.letter;
    if (reelKey === "spin:" + key) return;
    reelKey = "spin:" + key;
    strip = $("lb-reel-strip");
    if (!strip) return;
    list = [];
    for (i = 0; i < 26; i++) list.push(reelRand());
    list.push(snap.letter);
    strip.style.webkitTransition = "none";
    strip.style.transition = "none";
    strip.style.webkitTransform = "translateY(0px)";
    strip.style.transform = "translateY(0px)";
    strip.innerHTML = reelStripHtml(list);
    strip.className = "lb-reel-strip";
    void strip.offsetHeight;
    strip.style.webkitTransition = "-webkit-transform 2.9s cubic-bezier(0.12, 0.62, 0.08, 1)";
    strip.style.transition = "transform 2.9s cubic-bezier(0.12, 0.62, 0.08, 1)";
    strip.style.webkitTransform = "translateY(-" + (26 * REEL_H) + "px)";
    strip.style.transform = "translateY(-" + (26 * REEL_H) + "px)";
    if (reelTickTimer) clearInterval(reelTickTimer);
    var ticks = 0;
    reelTickTimer = setInterval(function () {
      ticks += 1;
      playSfx("drum");
      if (ticks >= 14 && reelTickTimer) { clearInterval(reelTickTimer); reelTickTimer = 0; }
    }, 190);
  }

  function stopSpin(snap) {
    var strip, key;
    if (spinTimer) { clearInterval(spinTimer); spinTimer = 0; }
    reelEnsure();
    if (!snap || !snap.letter) return;
    key = snap.round + ":" + snap.letter;
    if (reelKey === "land:" + key) return;
    var wasSpinning = reelKey === "spin:" + key;
    reelKey = "land:" + key;
    if (reelTickTimer) { clearInterval(reelTickTimer); reelTickTimer = 0; }
    strip = $("lb-reel-strip");
    if (!strip) return;
    strip.style.webkitTransition = "none";
    strip.style.transition = "none";
    strip.innerHTML = reelStripHtml([snap.letter]);
    strip.style.webkitTransform = "translateY(0px)";
    strip.style.transform = "translateY(0px)";
    strip.className = "lb-reel-strip";
    if (wasSpinning) {
      void strip.offsetHeight;
      strip.className = "lb-reel-strip is-landed";
    }
  }

  /* Per-slot category accents + badge icons (slots 1-5). */
  var CAT_COLORS = ["#f5b82e", "#2dd4bf", "#ff6b6b", "#38bdf8", "#c084fc"];
  var CAT_ICONS = [
    '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    '<path d="M4 5h16v11H9l-5 4z"/>',
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="#182033"/>',
    '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
    '<path d="M12 2l9 10-9 10-9-10z"/>'
  ];
  function catIcon(i) {
    var c = CAT_COLORS[i % 5];
    return '<span class="lb-cat-ico"><svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><g fill="' + c + '" stroke="' + c + '" stroke-width="1.5" stroke-linejoin="round">' + CAT_ICONS[i % 5] + '</g></svg></span>';
  }

  function renderCats(snap, spinning) {
    var html = "";
    var i;
    for (i = 0; i < snap.cats.length; i++) {
      html += '<li class="lb-cat lb-cat-c' + (i % 5) + (spinning ? " is-wait" : "") + '"><span class="lb-cat-num">' + (i + 1) + '</span>' + catIcon(i) + '<span class="lb-cat-text">' + (spinning ? "..." : esc(snap.cats[i])) + "</span></li>";
    }
    setHtml(els["lb-cats"], html);
  }

  function statusLabel(row) {
    if (row.status === "blank") return "BLANK";
    if (row.status === "wrong") return "WRONG LETTER";
    if (row.status === "dupe") return "DUPE";
    if (row.status === "votedout") return "VOTED OUT";
    if (row.status === "allit") return "ALLITERATION!";
    return "UNIQUE";
  }

  function ptsText(n, plus) {
    var v = Number(n) || 0;
    return (plus ? "+" : "") + v + (v === 1 ? " pt" : " pts");
  }

  function ptsLabel(row) {
    if (row.pts === 2) return "+2 PTS";
    if (row.pts === 1) return "+1 PT";
    return "0 PTS";
  }

  function renderReveal(snap) {
    var html = "";
    var rows = snap.rows || [];
    var i, row, struck, cls;
    setText(els["lb-reveal-letter"], snap.letter);
    setText(els["lb-reveal-kicker"], "CATEGORY " + (snap.cat + 1) + " / 5");
    var catIdx = snap.cat || 0;
    setHtml(els["lb-reveal-cat"], catIcon(catIdx) + '<span class="lb-reveal-cat-text">' + esc(snap.cats[snap.cat] || "") + "</span>");
    if (els["lb-reveal-cat"]) els["lb-reveal-cat"].style.color = CAT_COLORS[catIdx % 5];
    var rb = document.querySelector(".lb-reveal-head");
    if (rb) rb.className = "lb-reveal-head lb-cat-c" + (catIdx % 5);
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      struck = row.status === "dupe" || row.status === "votedout" || row.status === "wrong";
      cls = "lb-ans is-" + row.status + (row.allowed ? " is-allowed" : "");
      html += '<li class="' + cls + '" style="-webkit-animation-delay:' + (i * 0.05) + 's;animation-delay:' + (i * 0.05) + 's">' +
        '<span class="lb-ans-name">' + esc(row.name) + "</span>" +
        '<span class="lb-ans-text' + (struck ? " is-struck" : "") + '">' + (row.text ? esc(row.text) : "(blank)") + "</span>" +
        '<span class="lb-ans-status">' + (row.status === "allit" ? '<span class="lb-star">' + E.svg.star() + "</span>" : "") +
        (row.status === "dupe" ? '<span class="lb-dupe-ico">' + E.svg.dupe() + "</span>" : "") +
        esc(statusLabel(row)) + (row.allowed ? " - ALLOWED!" : "") + "</span>" +
        '<span class="lb-ans-pts">' + esc(ptsLabel(row)) + "</span></li>";
    }
    setHtml(els["lb-answers"], html);
    if (snap.vote) {
      var v = snap.vote;
      var vh = '<span class="lb-gavel">' + E.svg.gavel() + "</span>";
      if (!v.result) {
        vh += '<div><p class="lb-vote-title">CHALLENGE: ' + esc(v.targetName) + "'s answer</p>" +
          '<p class="lb-vote-sub">' + (v.byName ? esc(v.byName) + " challenged it. " : "") + "Vote ALLOW or REJECT on your phone. " + v.votesIn + " voted.</p></div>";
      } else {
        vh += '<div><p class="lb-vote-title">' + (v.result === "rejected" ? "VOTED OUT - 0 PTS" : "ALLOWED!") + "</p>" +
          '<p class="lb-vote-sub">Allow ' + v.allow + " - Reject " + v.reject + (v.reject === v.allow ? " (tie keeps it)" : "") + "</p></div>";
      }
      setHtml(els["lb-vote"], vh);
      els["lb-vote"].className = "lb-vote" + (v.result ? " is-" + v.result : "");
      show(els["lb-vote"], true);
    } else {
      show(els["lb-vote"], false);
    }
    setText(els["lb-reveal-hint"], snap.phase === "vote" ? "Room vote in progress. Majority REJECT votes it out. Ties keep it." : "Looks Good from everyone, or Next, continues. Challenges are decided by room vote.");
  }

  var summaryAnimKey = "";
  function blitzCountUp(root, dur) {
    if (!root) return;
    var nodes = root.querySelectorAll("[data-count]");
    var bars = root.querySelectorAll("[data-bar]");
    var start = Date.now();
    var k;
    for (k = 0; k < bars.length; k++) bars[k].style.width = "0%";
    function step() {
      var t = Math.min(1, (Date.now() - start) / dur);
      var e = 1 - Math.pow(1 - t, 3);
      var j, target;
      for (j = 0; j < nodes.length; j++) {
        target = Number(nodes[j].getAttribute("data-count")) || 0;
        var plus = nodes[j].getAttribute("data-plus") === "1";
        nodes[j].textContent = ptsText(Math.round(target * e), plus);
      }
      for (j = 0; j < bars.length; j++) {
        bars[j].style.width = ((Number(bars[j].getAttribute("data-bar")) || 0) * e).toFixed(1) + "%";
      }
      if (t < 1) setTimeout(step, 40);
    }
    step();
  }

  function renderSummary(snap) {
    var html = "";
    var rows = (snap.standings || []).slice();
    var deltas = {};
    var i;
    var leader = 0;
    for (i = 0; i < (snap.roundScores || []).length; i++) deltas[snap.roundScores[i].id] = snap.roundScores[i].delta;
    for (i = 0; i < rows.length; i++) if (rows[i].score > leader) leader = rows[i].score;
    setText(els["lb-summary-kicker"], "ROUND " + snap.round + " RESULTS - LETTER " + snap.letter + (snap.round >= snap.rounds ? " - HOST: TAP FINAL PODIUM" : " - HOST: TAP NEXT ROUND"));
    for (i = 0; i < rows.length; i++) {
      var d = deltas[rows[i].id] || 0;
      var pct = leader > 0 ? Math.round(rows[i].score / leader * 100) : 0;
      html += '<li class="lb-stand-row' + (rows[i].rank === 1 ? " is-top" : "") + '"><div class="lb-stand-main"><span class="lb-rank">#' + rows[i].rank + (rows[i].tied ? " (Tied)" : "") + '</span><span class="lb-stand-name">' + esc(rows[i].name) +
        '</span><span class="lb-delta" data-count="' + d + '" data-plus="1">' + ptsText(d, true) + '</span><span class="lb-stand-score" data-count="' + rows[i].score + '">' + ptsText(rows[i].score) + "</span></div>" +
        '<span class="lb-stand-bar"><span class="lb-stand-fill" data-bar="' + pct + '" style="width:' + pct + '%"></span></span></li>';
    }
    setHtml(els["lb-summary-list"], html);
    var key = snap.round + ":" + rows.map(function (r) { return r.id + r.score; }).join(",");
    if (key !== summaryAnimKey) {
      summaryAnimKey = key;
      blitzCountUp(els["lb-summary-list"], 1100);
    }
  }

  function renderProgress(snap) {
    var html = "";
    var p = snap.progress || [];
    var i, label, cls;
    for (i = 0; i < p.length; i++) {
      cls = "lb-prog";
      if (snap.phase === "write") {
        label = p[i].locked ? "LOCKED" : (p[i].filled + "/5");
        if (p[i].locked) cls += " is-locked";
      } else if (snap.phase === "reveal" || snap.phase === "vote") {
        label = p[i].ok && snap.phase === "reveal" ? "LOOKS GOOD" : "reviewing";
        if (p[i].ok) cls += " is-locked";
      } else {
        label = ptsText(snap.players[p[i].id] ? snap.players[p[i].id].score : 0);
      }
      html += '<li class="' + cls + '">' + esc(p[i].name) + " <b>" + esc(label) + "</b></li>";
    }
    setHtml(els["lb-progress"], html);
  }

  function phaseName(snap) {
    if (snap.phase === "roll") return "LETTER ROLL";
    if (snap.phase === "write") return "WRITING BLITZ";
    if (snap.phase === "vote") return "ROOM VOTE";
    if (snap.phase === "reveal") return "REVEAL";
    if (snap.phase === "summary") return "ROUND STANDINGS";
    return "";
  }

  function renderGame(snap) {
    var key;
    if (!snap) return;
    showScreen("game");
    setText(els["tv-room"], "ROOM " + code);
    setText(els["lb-round-pill"], "ROUND " + snap.round + " / " + snap.rounds);
    setText(els["lb-phase-pill"], phaseName(snap));
    show(els["lb-write"], snap.phase === "roll" || snap.phase === "write");
    show(els["lb-reveal"], snap.phase === "reveal" || snap.phase === "vote");
    show(els["lb-summary"], snap.phase === "summary");
    show(els["lb-timer-box"], snap.phase === "write" || snap.phase === "reveal" || snap.phase === "vote" || snap.phase === "summary");

    if (snap.phase === "roll") {
      setText(els["lb-letter-kicker"], "ROLLING THE LETTER...");
      startSpin(snap);
      renderCats(snap, true);
    } else if (snap.phase === "write") {
      stopSpin(snap);
      setText(els["lb-letter-kicker"], "THE LETTER IS");
      renderCats(snap, false);
    } else {
      stopSpin(snap);
    }
    if (snap.phase === "reveal" || snap.phase === "vote") renderReveal(snap);
    if (snap.phase === "summary") renderSummary(snap);
    renderProgress(snap);

    show(els["lb-action-row"], (snap.phase === "reveal" && !(snap.vote && !snap.vote.result)) || snap.phase === "summary");
    setText(els["lb-next-btn"], snap.phase === "summary" ? (snap.round >= snap.rounds ? "Final Podium" : "Next Round") : (snap.cat >= 4 ? "Round Results" : "Next Category"));

    /* Reveal SFX once per category / vote */
    key = snap.phase + ":" + snap.round + ":" + snap.cat + ":" + (snap.vote ? snap.vote.id + ":" + snap.vote.result : "");
    if (key !== lastSfxKey) {
      lastSfxKey = key;
      if (snap.phase === "reveal" && snap.rows) {
        var hasDupe = false, hasAllit = false, i;
        for (i = 0; i < snap.rows.length; i++) {
          if (snap.rows[i].status === "dupe") hasDupe = true;
          if (snap.rows[i].status === "allit") hasAllit = true;
        }
        playSfx(hasAllit ? "allit" : (hasDupe ? "dupe" : "unique"));
      }
    }
    updateTimer(snap);
  }

  var podiumKey = "";
  function blitzConfetti(box) {
    var html = "";
    var i;
    var colors = ["#f5b82e", "#2dd4bf", "#ff6b6b", "#38bdf8", "#c084fc", "#ffffff"];
    if (!box) return;
    for (i = 0; i < 60; i++) {
      var left = Math.round(Math.random() * 98);
      var delay = (Math.random() * 1.8).toFixed(2);
      var dur = (2.6 + Math.random() * 1.8).toFixed(2);
      var w = 8 + Math.round(Math.random() * 8);
      html += '<i style="left:' + left + '%;width:' + w + 'px;height:' + Math.round(w * (i % 2 ? 0.5 : 1.4)) + 'px;background:' + colors[i % colors.length] + ';animation-delay:' + delay + 's;-webkit-animation-delay:' + delay + 's;animation-duration:' + dur + 's;-webkit-animation-duration:' + dur + 's"></i>';
    }
    box.innerHTML = html;
  }

  function renderOver(snap) {
    var html = "";
    var rows = snap.standings || [];
    var i, aw = "";
    showScreen("over");
    setText(els["tv-room"], "ROOM " + code);
    setHtml(els["lb-crown"], E.svg.crown());
    setText(els["lb-winner"], snap.winner || E.winnerLine(rows));

    var groups = [];
    for (i = 0; i < rows.length; i++) {
      if (groups.length && groups[groups.length - 1][0].score === rows[i].score) groups[groups.length - 1].push(rows[i]);
      else groups.push([rows[i]]);
    }
    var slots = [1, 0, 2];
    var si, g, k;
    for (si = 0; si < 3; si++) {
      g = groups[slots[si]];
      var place = slots[si] + 1;
      if (!g) {
        html += '<li class="lb-pod lb-pod-' + place + ' lb-pod-empty" aria-hidden="true"></li>';
        continue;
      }
      var names = "";
      if (g.length > 2) {
        var nm = [];
        for (k = 0; k < g.length; k++) nm.push(esc(g[k].name));
        names = '<span class="lb-pod-name is-many">' + nm.slice(0, nm.length - 1).join(", ") + " &amp; " + nm[nm.length - 1] + '</span>';
      } else {
        for (k = 0; k < g.length; k++) names += '<span class="lb-pod-name">' + esc(g[k].name) + '</span>';
      }
      html += '<li class="lb-pod lb-pod-' + place + (g[0].rank === 1 ? " is-top" : "") + '"><div class="lb-pod-people">' +
        '<span class="lb-rank">#' + g[0].rank + (g.length > 1 || g[0].tied ? " (Tied)" : "") + '</span>' + names +
        '<span class="lb-stand-score lb-pod-score" data-count="' + g[0].score + '">' + ptsText(g[0].score) + '</span>' +
        '</div><div class="lb-pod-block">' + g[0].rank + '</div></li>';
    }
    setHtml(els["lb-final-list"], html);
    var rest = "";
    for (var gi = 3; gi < groups.length; gi++) {
      for (k = 0; k < groups[gi].length; k++) {
        rest += '<li class="lb-rest-row"><span class="lb-rank">#' + groups[gi][k].rank + (groups[gi][k].tied ? " (Tied)" : "") +
          '</span><span class="lb-stand-name">' + esc(groups[gi][k].name) + '</span><span class="lb-stand-score" data-count="' + groups[gi][k].score + '">' + ptsText(groups[gi][k].score) + '</span></li>';
      }
    }
    setHtml(els["lb-rest-list"], rest);
    show(els["lb-rest-list"], rest !== "");
    for (i = 0; i < (snap.awards || []).length; i++) {
      aw += '<div class="lb-award-card"><b>' + esc(snap.awards[i].title) + "</b><span>" + esc(snap.awards[i].text) + "</span></div>";
    }
    setHtml(els["lb-awards-list"], aw || '<p class="lb-empty">No awards this game.</p>');
    var key = code + ":" + rows.map(function (r) { return r.name + r.score; }).join(",");
    if (key !== podiumKey) {
      podiumKey = key;
      blitzConfetti(els["lb-confetti"]);
      blitzCountUp(els["tv-over"], 1200);
    }
  }

  function updateTimer(snap) {
    var left, frac;
    if (!snap || !snap.deadline) return;
    left = Math.max(0, Math.ceil((snap.deadline - serverNow()) / 1000));
    setText(els["lb-timer-val"], left + "s");
    frac = snap.timerSec ? Math.max(0, Math.min(1, (snap.deadline - serverNow()) / (snap.timerSec * 1000))) : 0;
    if (els["lb-timer-fill"]) els["lb-timer-fill"].style.width = Math.round(frac * 100) + "%";
    if (els["lb-timer-box"]) {
      els["lb-timer-box"].className = "lb-timer" + (snap.phase === "write" && left <= 10 ? " is-low" : "");
    }
    if (snap.phase === "write" && left <= 10 && left > 0 && left !== lastTickSec) {
      lastTickSec = left;
      playSfx("tick");
    }
    if (left > 10) lastTickSec = -1;
  }

  /* ---------- Room Watcher ---------- */
  var lastProgressKey = "";
  function progressChanged() {
    var key = JSON.stringify(progressList());
    if (key === lastProgressKey) return false;
    lastProgressKey = key;
    return true;
  }

  function trackLocks() {
    var ans = blitzNode().ans || {};
    var k;
    if (!state || state.phase !== "write") return;
    for (k in ans) {
      if (!ans.hasOwnProperty(k) || !ans[k] || !state.players[k]) continue;
      if (Number(ans[k].r) === state.round && Number(ans[k].lock) === 1 && lockOrder.indexOf(k) === -1) {
        lockOrder.push(k);
      }
    }
  }

  function watch(roomCode) {
    if (roomRef) roomRef.off();
    clearPhaseTimer();
    code = normalizeCode(roomCode);
    try { history.replaceState(null, "", roomUrl(code)); } catch (e) {}
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      var b, parsed, found;
      room = snap.val();
      if (!room) {
        message("Room " + code + " was closed.");
        return;
      }
      if (window.GnHouse && room.house) window.GnHouse.adopt(room.house);
      if (!room.tvId && uid) roomRef.child("tvId").set(uid).catch(function () {});
      if (room.life && room.life.closed) {
        leaveRoom("");
        return;
      }
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
      b = room.blitz || { stage: "lobby" };

      if (isAuthority() && b.cmd && b.cmd.n && b.cmd.n > lastCmdN) {
        lastCmdN = b.cmd.n;
        if (b.cmd.a === "start" && (!b.stage || b.stage === "lobby")) { startNewGame(); return; }
        if (b.cmd.a === "again" && b.stage === "over") { startNewGame(); return; }
        if (b.cmd.a === "next" && state) {
          if (state.phase === "reveal") { nextCategory(); return; }
          if (state.phase === "summary") { afterSummary(); return; }
        }
      }

      if (isAuthority() && state && state.phase === "write") {
        trackLocks();
        if (allLocked()) {
          var i;
          for (i = 0; i < lockOrder.length; i++) {
            if (i === 0) locks[lockOrder[0]] = (locks[lockOrder[0]] || 0) + 1;
          }
          endWrite();
          return;
        }
      }

      if (isAuthority() && state && state.phase === "reveal" && !(state.vote && state.vote.result)) {
        found = findChallenge();
        if (found) { startVote(found); return; }
        if (allOk()) { nextCategory(); return; }
      }

      if (isAuthority() && state && state.phase === "vote" && state.vote && !state.vote.result && allVoted()) {
        endVote();
        return;
      }

      if (!b.stage || b.stage === "lobby") {
        renderLobby();
        return;
      }

      parsed = null;
      if (b.s) {
        try { parsed = JSON.parse(b.s); } catch (e) { parsed = null; }
      }
      if (parsed) publicState = parsed;

      if (isAuthority() && state && (state.phase === "write" || state.phase === "reveal") && progressChanged()) {
        publish();
      }

      if (b.stage === "over" && publicState) {
        reportNightCup(publicState);
        renderOver(publicState);
      } else if (publicState) {
        renderGame(publicState);
      }
    });
  }

  function stageNow() {
    var b = room && room.blitz;
    return (b && b.stage) || "lobby";
  }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: "blitz", stage: st,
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
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    state = null;
    publicState = null;
    code = "";
    qrFor = "";
    clearPhaseTimer();
    setText(els["tv-room"], "");
    goHubMenu(from);
  }

  /* Track lock order for Speed Demon from phone writes. */
  function bindEvents() {
    if (els["tv-new"]) els["tv-new"].onclick = function () { openRoom(); };
    if (els["tv-form"]) {
      els["tv-form"].onsubmit = function (ev) {
        ev.preventDefault();
        var c = normalizeCode(els["tv-code"] ? els["tv-code"].value : "");
        if (c.length === 4) watch(c);
      };
    }
    if (els["tv-start"]) els["tv-start"].onclick = function () { unlockAudio(); startNewGame(); };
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
        if (parts[0] === "r") patch.r = parts[1] === "2" ? 2 : parts[1] === "5" ? 5 : 3;
        if (parts[0] === "w") patch.w = parts[1] === "45" ? 45 : parts[1] === "90" ? 90 : 60;
        if (parts[0] === "ch") patch.ch = parts[1] === "0" ? 0 : 1;
        if (parts[0] === "al") patch.al = parts[1] === "0" ? 0 : 1;
        writeCfg(patch);
      };
    }
    if (els["lb-next-btn"]) {
      els["lb-next-btn"].onclick = function () {
        unlockAudio();
        if (!state || !isAuthority()) return;
        if (state.phase === "reveal") nextCategory();
        else if (state.phase === "summary") afterSummary();
      };
    }
    if (els["tv-again"]) els["tv-again"].onclick = function () { unlockAudio(); startNewGame(); };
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
      unlockAudio();
      if (isBack && !ev.defaultPrevented) {
        var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
        if (!lifeOpen) { ev.preventDefault(); leave(); }
        return;
      }
      if (k === "Enter" || k === " ") {
        if (els["tv-lobby"] && !els["tv-lobby"].hasAttribute("hidden") && els["tv-start"] && !els["tv-start"].disabled) {
          ev.preventDefault();
          startNewGame();
        } else if (els["lb-action-row"] && !els["lb-action-row"].hasAttribute("hidden")) {
          ev.preventDefault();
          els["lb-next-btn"].onclick();
        } else if (els["tv-over"] && !els["tv-over"].hasAttribute("hidden")) {
          ev.preventDefault();
          startNewGame();
        }
      }
    });
    document.addEventListener("pointerdown", unlockAudio);
    setHtml(els["lb-dial"], E.svg.dial());
    setInterval(function () {
      if (publicState && publicState.stage !== "over" && els["tv-game"] && !els["tv-game"].hasAttribute("hidden")) {
        updateTimer(publicState);
      }
    }, 250);
  }

  function boot() {
    bindEvents();
    if (!window.firebase || !E) {
      message("Could not load Letter Blitz. Check connection and reload.");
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
    message(first.length === 4 ? "Connecting..." : "Opening Letter Blitz room...");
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
