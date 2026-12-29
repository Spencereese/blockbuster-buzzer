/* Letter Blitz phone controller (ES module, Firebase 13.4.0). */
import { db, ensureUser, displayName, cleanName, EMULATOR } from "../../auth.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import {
  wantsQuickHost, createHostRoom, INIT, normalizeCode
} from "../quickhost.js";

const $ = (id) => document.getElementById(id);

const els = {
  connect: $("connect"), error: $("error"), gate: $("gate"), joinForm: $("join-form"),
  joinCode: $("join-code"), joinName: $("join-name"), joinNameError: $("join-name-error"),
  lobby: $("lobby"), lobbyCode: $("lobby-code"), lobbyNote: $("lobby-note"), lobbyRoster: $("lobby-roster"),
  lobbyHostBar: $("lobby-host-bar"), hostStart: $("host-start"), leaveBtn: $("leave-btn"),
  lobbySettings: $("lobby-settings"), lobbySettingsPanel: $("lobby-settings-panel"), lobbySettingsClose: $("lobby-settings-close"),
  play: $("play"), pRound: $("p-round"), pLetter: $("p-letter"), pTimer: $("p-timer"), pScore: $("p-score"),
  pWrite: $("p-write"), pWriteHead: $("p-write-head"), pUrgency: $("p-urgency"), answerForm: $("answer-form"),
  pRows: $("p-rows"), pSaveNote: $("p-save-note"), btnLock: $("btn-lock"),
  pLocked: $("p-locked"), pLockedTitle: $("p-locked-title"), pLockedSub: $("p-locked-sub"), pLockedList: $("p-locked-list"),
  pReview: $("p-review"), pReviewKicker: $("p-review-kicker"), pReviewCat: $("p-review-cat"),
  pReviewList: $("p-review-list"), pReviewNote: $("p-review-note"), btnOk: $("btn-ok"),
  pVote: $("p-vote"), pVoteTitle: $("p-vote-title"), pVoteAnswer: $("p-vote-answer"), pVoteBtns: $("p-vote-btns"),
  pVoteNote: $("p-vote-note"), btnAllow: $("btn-allow"), btnReject: $("btn-reject"),
  pSummary: $("p-summary"), pSummaryKicker: $("p-summary-kicker"), pSummaryMine: $("p-summary-mine"), pSummaryList: $("p-summary-list"),
  playHostBar: $("play-host-bar"), hostNext: $("host-next"),
  over: $("over"), overTitle: $("over-title"), overMine: $("over-mine"), overList: $("over-list"),
  overAwards: $("over-awards"), overHostBar: $("over-host-bar"), hostAgain: $("host-again"),
  pWelcome: $("p-welcome")
};

let uid = "";
let code = "";
let unsub = null;
let room = null;
let snapState = null;
let cmdSeq = 0;
let chSeq = 0;
let vSeq = 0;
let okSeq = 0;
let serverOffset = 0;
let welcomeShown = false;
let welcomeTimer = 0;
let hopping = false;
let leaving = false;

/* Local answer draft for the current round. */
let draftRound = 0;
let draft = ["", "", "", "", ""];
let draftLocked = false;
let rowsBuiltFor = "";
let saveTimer = 0;
let lastSaved = "";
let myVote = { id: "", val: "" };
let myOk = "";

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
function show(el, on) {
  if (!el) return;
  if (on) el.removeAttribute("hidden");
  else el.setAttribute("hidden", "");
}
function setError(msg) { if (els.error) els.error.textContent = msg || ""; }
function setStatus(msg) {
  if (els.connect) {
    els.connect.textContent = msg || "";
    show(els.connect, !!msg);
  }
}
function param(name) {
  try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; }
}
function isHost() { return !!(room && uid && room.hostId === uid); }
function serverNow() { return Date.now() + serverOffset; }

function sendCmd(action) {
  if (!code || !isHost()) return;
  cmdSeq += 1;
  set(ref(db, "rooms/" + code + "/blitz/cmd"), { a: action, n: cmdSeq }).catch(() => {});
}

/* ---------- Answer saving ---------- */
function saveAnswers(lock) {
  if (!code || !uid || !draftRound) return Promise.resolve();
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
  const payload = { r: draftRound, lock: (lock || draftLocked) ? 1 : 0 };
  for (let i = 0; i < 5; i++) payload["a" + i] = String(draft[i] || "").slice(0, 40);
  const key = JSON.stringify(payload);
  if (key === lastSaved) return Promise.resolve();
  lastSaved = key;
  return set(ref(db, "rooms/" + code + "/blitz/ans/" + uid), payload).catch(() => { lastSaved = ""; });
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = 0; saveAnswers(false); }, 350);
}

function readInputs() {
  for (let i = 0; i < 5; i++) {
    const inp = $("ans-" + i);
    if (inp) draft[i] = inp.value;
  }
}

function buildRows(letter) {
  const cats = (snapState && snapState.cats) || [];
  let html = "";
  for (let i = 0; i < 5; i++) {
    html += '<label class="lb-row" for="ans-' + i + '">' +
      '<span class="lb-row-letter" aria-hidden="true">' + esc(letter) + "</span>" +
      '<span class="lb-row-body"><span class="lb-row-cat lb-cat-c' + i + '"><span class="lb-cat-dot" aria-hidden="true"></span>' + (i + 1) + ". " + esc(cats[i] || "") + "</span>" +
      '<input class="lb-input" id="ans-' + i + '" data-i="' + i + '" type="text" maxlength="40" autocomplete="off" autocapitalize="words" spellcheck="false" ' +
      'enterkeyhint="' + (i < 4 ? "next" : "done") + '" placeholder="Starts with ' + esc(letter) + '"></span></label>';
  }
  els.pRows.innerHTML = html;
  for (let i = 0; i < 5; i++) {
    const inp = $("ans-" + i);
    inp.value = draft[i] || "";
    inp.addEventListener("input", () => {
      draft[i] = inp.value;
      scheduleSave();
    });
    inp.addEventListener("blur", () => { draft[i] = inp.value; saveAnswers(false); });
    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        draft[i] = inp.value;
        saveAnswers(false);
        if (i < 4) {
          const next = $("ans-" + (i + 1));
          if (next) next.focus();
        } else {
          inp.blur();
        }
      }
    });
  }
}

function syncDraft(s) {
  if (draftRound === s.round) return;
  draftRound = s.round;
  draft = ["", "", "", "", ""];
  draftLocked = false;
  lastSaved = "";
  rowsBuiltFor = "";
  const rec = room && room.blitz && room.blitz.ans && room.blitz.ans[uid];
  if (rec && Number(rec.r) === s.round) {
    for (let i = 0; i < 5; i++) draft[i] = rec["a" + i] ? String(rec["a" + i]) : "";
    draftLocked = Number(rec.lock) === 1;
  }
}

/* ---------- Join ---------- */
async function joinRoom(targetCode, rawName) {
  const c = normalizeCode(targetCode);
  const name = cleanName(rawName || "");
  if (c.length !== 4) { setError("Enter a 4-letter room code."); return false; }
  if (!name) {
    setStatus("");
    setError("Enter your name to join.");
    if (els.joinNameError) { els.joinNameError.textContent = "Enter your name to join."; show(els.joinNameError, true); }
    if (els.joinName) els.joinName.focus();
    return false;
  }
  show(els.joinNameError, false);
  setError("");
  setStatus("Joining " + c + "...");

  const snap = await get(ref(db, "rooms/" + c)).catch(() => null);
  const data = snap && snap.val();
  if (!data) {
    setStatus("");
    setError("Room " + c + " not found.");
    return false;
  }
  if (data.game && data.game !== "blitz" && window.HUB && window.HUB.hop) {
    const hopUrl = window.HUB.hop(data.game, location.href, c, name, EMULATOR);
    if (hopUrl) { hopping = true; location.replace(hopUrl); return true; }
  }
  if (window.GnHouse && typeof window.GnHouse.blockJoin === "function") {
    const blocked = window.GnHouse.blockJoin(name, data.players, uid, data.house);
    if (blocked === "kicked") {
      if (window.GnHouse.showKicked) window.GnHouse.showKicked(name);
      setStatus("");
      setError("That name was removed by the host.");
      return false;
    }
    if (blocked === "taken") {
      setStatus("");
      setError("Someone already has that name. Pick another.");
      return false;
    }
  }
  const updates = {};
  updates["rooms/" + c + "/players/" + uid] = { name: name, joinedAt: serverTimestamp() };
  if (!data.hostId) updates["rooms/" + c + "/hostId"] = uid;
  try {
    await update(ref(db), updates);
  } catch (e) {
    setStatus("");
    setError("Could not join. Check your connection.");
    return false;
  }
  try {
    localStorage.setItem("gn-last-room", JSON.stringify({ code: c, game: "blitz", name: name, at: Date.now() }));
  } catch (e) {}
  try {
    localStorage.setItem("blitz-session", JSON.stringify({ code: c, name: name, at: Date.now() }));
  } catch (e) {}
  watchRoom(c);
  return true;
}

function hopTo(game, roomCode) {
  if (hopping) return true;
  const dest = game || "lobby";
  const next = roomCode || code;
  const name = displayName() || savedNameFor(next) || savedNameFor(code) || "";
  const hopUrl = window.HUB && window.HUB.hop && window.HUB.hop(dest, location.href, next, name, EMULATOR);
  if (!hopUrl) return false;
  hopping = true;
  location.replace(hopUrl);
  return true;
}

function stageNow() {
  const b = room && room.blitz;
  return (b && b.stage) || "lobby";
}

function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = stageNow();
  window.GnLife.sync(room, {
    side: "phone",
    code: code,
    uid: uid,
    game: "blitz",
    stage: st,
    inGame: st === "play",
    over: st === "over",
    isHost: isHost(),
    hostQuit: true,
    onLeave: () => leaveRoom(),
    onQuit: () => closeRoomForAll("quit"),
    name: displayName() || savedNameFor(code) || "",
    anon: true,
    now: () => Date.now() + serverOffset,
    followUrl: (next, game) => {
      const dest = game || "lobby";
      const name = displayName() || savedNameFor(code) || "";
      return (window.HUB && window.HUB.hop && window.HUB.hop(dest, location.href, next, name, EMULATOR)) ||
        ("../lobby/index.html?room=" + next + (name ? "&name=" + encodeURIComponent(name) : "") + (EMULATOR ? "&emu=1" : ""));
    },
    write: (patch) => update(ref(db, "rooms/" + code), patch)
  });
}

async function leaveRoom() {
  if (leaving) return;
  leaving = true;
  if (code && uid) {
    await remove(ref(db, "rooms/" + code + "/players/" + uid)).catch(() => {});
  }
  try { localStorage.removeItem("gn-last-room"); } catch (e) {}
  try { localStorage.removeItem("blitz-session"); } catch (e) {}
}

async function closeRoomForAll(why) {
  if (!code) return;
  await update(ref(db, "rooms/" + code + "/life"), {
    closed: Date.now() + serverOffset,
    why: why || "done",
    pause: null
  }).catch(() => {});
}

function watchRoom(targetCode) {
  if (unsub) { unsub(); unsub = null; }
  code = targetCode;
  setStatus("");
  show(els.gate, false);
  unsub = onValue(ref(db, "rooms/" + code), (snap) => {
    if (hopping || leaving) return;
    room = snap.val();
    if (!room) {
      setError("Room " + code + " closed.");
      show(els.lobby, false);
      show(els.play, false);
      show(els.over, false);
      show(els.gate, true);
      return;
    }
    /* Closed rooms follow the TV's next lobby once. Skip the game-hop
       path so a stage/game reset and life.next cannot both navigate. */
    if (room.life && room.life.closed) {
      if (room.life.next && hopTo(room.life.nextGame || "lobby", room.life.next)) return;
      setStatus("Waiting for the TV to pick the next game...");
      return;
    }
    if (room.game && room.game !== "blitz") {
      if (hopTo(room.game, code)) return;
    }
    if (window.GnHouse && room.house) window.GnHouse.adopt(room.house);
    const b = room.blitz || { stage: "lobby" };
    snapState = null;
    if (b.s) { try { snapState = JSON.parse(b.s); } catch (e) { snapState = null; } }
    if (!b.stage || b.stage === "lobby") {
      welcomeShown = true;
      draftRound = 0;
      renderLobby();
    } else if (b.stage === "over" && snapState) {
      renderOver();
    } else if (snapState) {
      renderPlay();
    }
    lifeSync();
  });
}

/* Saved name for this room from our own blitz-session or the hub's gn-last-room. */
function savedNameFor(c) {
  const keys = ["blitz-session", "gn-last-room"];
  for (const key of keys) {
    try {
      const rec = JSON.parse(localStorage.getItem(key) || "null");
      if (rec && normalizeCode(rec.code) === c && (!rec.game || rec.game === "blitz") && rec.name) {
        const n = cleanName(rec.name);
        if (n) return n;
      }
    } catch (e) {}
  }
  return "";
}

function renderLobby() {
  show(els.lobby, true);
  show(els.play, false);
  show(els.over, false);
  els.lobbyCode.textContent = "ROOM " + code;
  const players = (room && room.players) || {};
  const ids = Object.keys(players).sort().filter((k) => players[k] && players[k].name);
  const hostId = (room && room.hostId) || "";
  els.lobbyRoster.innerHTML = ids.map((k) =>
    "<li>" + esc(players[k].name) + (k === hostId ? ' <span class="lb-host-pill">Host</span>' : "") + (k === uid ? ' <span class="lb-you-pill">You</span>' : "") + "</li>"
  ).join("");
  const host = isHost();
  show(els.lobbyHostBar, host);
  if (host) {
    els.hostStart.disabled = ids.length < 2;
    els.lobbyNote.textContent = "You're the host. " + (ids.length >= 2
      ? "Everyone is in! Tap Play below or press OK on the TV."
      : "Need at least 2 players to start.");
  } else {
    const hostName = hostId && players[hostId] && players[hostId].name ? players[hostId].name : "";
    els.lobbyNote.textContent = (hostName ? (hostName + " is the host. ") : "") + "Waiting for the host or TV to start.";
  }
  paintCfg();
}

function roomCfg() {
  const raw = room && room.blitz && room.blitz.cfg ? room.blitz.cfg : {};
  return window.BlitzEngine && BlitzEngine.normCfg ? BlitzEngine.normCfg(raw) : { r: 3, w: 60, ch: 1, al: 1 };
}

function paintCfg() {
  const cfg = roomCfg();
  const panel = els.lobbySettingsPanel;
  if (!panel) return;
  panel.querySelectorAll("[data-cfg]").forEach((btn) => {
    const parts = String(btn.getAttribute("data-cfg") || "").split(":");
    let on = false;
    if (parts[0] === "r") on = String(cfg.r) === parts[1];
    if (parts[0] === "w") on = String(cfg.w) === parts[1];
    if (parts[0] === "ch") on = String(cfg.ch) === parts[1];
    if (parts[0] === "al") on = String(cfg.al) === parts[1];
    btn.classList.toggle("is-on", on);
    btn.disabled = !isHost();
  });
}

function writeCfg(partial) {
  if (!code || !isHost()) return;
  const next = window.BlitzEngine && BlitzEngine.normCfg ? BlitzEngine.normCfg(Object.assign(roomCfg(), partial)) : Object.assign(roomCfg(), partial);
  set(ref(db, "rooms/" + code + "/blitz/cfg"), next).catch(() => {});
}

function toggleSettings(force) {
  const panel = els.lobbySettingsPanel;
  const btn = els.lobbySettings;
  if (!panel) return;
  const open = force === true || force === false ? force : panel.hasAttribute("hidden");
  show(panel, open);
  if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
}

function maybeWelcomeBack(s) {
  if (welcomeShown) return;
  welcomeShown = true;
  const me = s && s.players && s.players[uid];
  if (!me || !els.pWelcome) return;
  els.pWelcome.textContent = "Welcome back, " + me.name + " \u00b7 " + ptsText(me.score) + " safe";
  show(els.pWelcome, true);
  if (welcomeTimer) clearTimeout(welcomeTimer);
  welcomeTimer = setTimeout(() => show(els.pWelcome, false), 4500);
}

function hideAll() {
  show(els.pWrite, false);
  show(els.pLocked, false);
  show(els.pReview, false);
  show(els.pVote, false);
  show(els.pSummary, false);
}

function statusText(row) {
  if (row.status === "blank") return "BLANK - 0 PTS";
  if (row.status === "wrong") return "WRONG LETTER - 0 PTS";
  if (row.status === "dupe") return "DUPE - 0 PTS";
  if (row.status === "votedout") return "VOTED OUT - 0 PTS";
  if (row.status === "allit") return "ALLITERATION! +2 PTS";
  return "UNIQUE +1 PT" + (row.allowed ? " - ALLOWED!" : "");
}

function renderReview(s) {
  show(els.pReview, true);
  els.pReviewKicker.textContent = "CATEGORY " + (s.cat + 1) + " / 5 - LETTER " + s.letter;
  els.pReviewCat.textContent = s.cats[s.cat] || "";
  els.pReviewCat.className = "lb-review-cat lb-cat-c" + (s.cat || 0);
  const rows = s.rows || [];
  els.pReviewList.innerHTML = rows.map((row) => {
    const challengeable = roomCfg().ch !== 0 && (row.status === "unique" || row.status === "allit") && row.id !== uid && s.phase === "reveal" && !s.vote;
    return '<li class="lb-review-row is-' + esc(row.status) + (row.id === uid ? " is-me" : "") + '">' +
      '<span class="lb-review-name">' + esc(row.name) + (row.id === uid ? " (You)" : "") + "</span>" +
      '<span class="lb-review-text">' + (row.text ? esc(row.text) : "(blank)") + "</span>" +
      '<span class="lb-review-status">' + esc(statusText(row)) + "</span>" +
      (challengeable ? '<button type="button" class="lb-challenge-btn" data-target="' + esc(row.id) + '">Challenge</button>' : "") +
      "</li>";
  }).join("");
  const key = "r" + s.round + "c" + s.cat;
  const okRec = room && room.blitz && room.blitz.ok && room.blitz.ok[uid];
  const done = myOk === key || (okRec && okRec.k === key);
  els.btnOk.disabled = !!done;
  els.btnOk.textContent = done ? "Waiting for others..." : "Looks Good";
  els.pReviewNote.textContent = "Sketchy answer? Tap Challenge to start a room vote.";
}

function renderVote(s) {
  const v = s.vote;
  show(els.pVote, true);
  const rows = s.rows || [];
  const target = rows.filter((r) => r.id === v.target)[0];
  els.pVoteTitle.textContent = (v.byName ? v.byName + " challenged " : "Challenge: ") + v.targetName + "'s answer";
  els.pVoteAnswer.textContent = target && target.text ? '"' + target.text + '"' : "";
  const mine = v.target === uid;
  const voted = myVote.id === v.id ? myVote.val : "";
  show(els.pVoteBtns, !mine && !v.result);
  els.btnAllow.classList.toggle("is-picked", voted === "allow");
  els.btnReject.classList.toggle("is-picked", voted === "reject");
  if (v.result) {
    els.pVoteNote.textContent = (v.result === "rejected" ? "VOTED OUT - 0 PTS" : "ALLOWED!") + " (Allow " + v.allow + " - Reject " + v.reject + ")";
  } else if (mine) {
    els.pVoteNote.textContent = "Your answer is being voted on. The room decides!";
  } else if (voted) {
    els.pVoteNote.textContent = "Vote sent: " + voted.toUpperCase() + ". Waiting for the rest.";
  } else {
    els.pVoteNote.textContent = "Does it count? Majority REJECT votes it out. Ties keep it.";
  }
}

function ptsText(n, plus) {
  const v = Number(n) || 0;
  return (plus ? "+" : "") + v + (v === 1 ? " pt" : " pts");
}

function standingsHtml(rows) {
  return (rows || []).map((r) =>
    "<li" + (r.id === uid ? ' class="is-me"' : "") + '><span class="lb-rank">#' + r.rank + (r.tied ? " (Tied)" : "") + "</span> " +
    esc(r.name) + " - " + ptsText(r.score) + "</li>").join("");
}

function renderPlay() {
  const s = snapState;
  maybeWelcomeBack(s);
  show(els.lobby, false);
  show(els.play, true);
  show(els.over, false);
  hideAll();
  els.pRound.textContent = "ROUND " + s.round + "/" + s.rounds;
  els.pLetter.textContent = s.phase === "roll" ? "?" : (s.letter || "?");
  const me = s.players && s.players[uid];
  els.pScore.textContent = ptsText(me ? me.score : 0);
  show(els.pTimer, !!s.deadline && s.phase !== "roll");

  if (s.phase === "roll") {
    show(els.pLocked, true);
    els.pLockedTitle.textContent = "ROUND " + s.round;
    els.pLockedSub.textContent = "Watch the TV - the letter is rolling!";
    els.pLockedList.innerHTML = "";
  } else if (s.phase === "write") {
    syncDraft(s);
    if (draftLocked) {
      show(els.pLocked, true);
      els.pLockedTitle.textContent = "LOCKED IN";
      els.pLockedSub.textContent = "Waiting for the other players. Watch the TV.";
      els.pLockedList.innerHTML = s.cats.map((c, i) => "<li><span>" + (i + 1) + ". " + esc(c) + "</span><b>" + (draft[i] ? esc(draft[i]) : "(blank)") + "</b></li>").join("");
    } else {
      show(els.pWrite, true);
      const key = s.round + ":" + s.letter;
      if (rowsBuiltFor !== key) {
        buildRows(s.letter);
        rowsBuiltFor = key;
      }
      els.pWriteHead.textContent = "Letter " + s.letter + ": write an answer for each category.";
    }
  } else if (s.phase === "reveal" || s.phase === "vote") {
    if (draftRound === s.round && !draftLocked && rowsBuiltFor) {
      /* Time ran out while typing: flush whatever is in the inputs. */
      readInputs();
      saveAnswers(false);
      rowsBuiltFor = "";
    }
    if (s.phase === "vote" && s.vote) renderVote(s);
    else renderReview(s);
  } else if (s.phase === "summary") {
    show(els.pSummary, true);
    els.pSummaryKicker.textContent = "ROUND " + s.round + " RESULTS - LETTER " + s.letter;
    const mineRow = (s.roundScores || []).filter((r) => r.id === uid)[0];
    els.pSummaryMine.textContent = mineRow ? ("You scored " + ptsText(mineRow.delta, true) + " this round (" + ptsText(mineRow.score) + " total)") : "";
    els.pSummaryList.innerHTML = standingsHtml(s.standings);
    if (isHost()) {
      els.pSummaryMine.textContent += (els.pSummaryMine.textContent ? " " : "") + (s.round >= s.rounds ? "Host: tap Final Podium." : "Host: tap Next Round.");
    }
  }

  const host = isHost();
  show(els.playHostBar, host && ((s.phase === "reveal" && !(s.vote && !s.vote.result)) || s.phase === "summary"));
  els.hostNext.textContent = s.phase === "summary" ? (s.round >= s.rounds ? "Final Podium" : "Next Round") : (s.cat >= 4 ? "Round Results" : "Next Category");
  updatePhoneTimer();
}

function renderOver() {
  const s = snapState;
  show(els.lobby, false);
  show(els.play, false);
  show(els.over, true);
  els.overTitle.textContent = s.winner || "";
  const mine = (s.standings || []).filter((r) => r.id === uid)[0];
  els.overMine.textContent = mine ? ("You finished #" + mine.rank + (mine.tied ? " (Tied)" : "") + " with " + ptsText(mine.score)) : "Thanks for watching!";
  els.overList.innerHTML = standingsHtml(s.standings);
  els.overAwards.innerHTML = (s.awards || []).map((a) => '<div class="lb-award"><b>' + esc(a.title) + "</b><span>" + esc(a.text) + "</span></div>").join("");
  show(els.overHostBar, isHost());
}

function updatePhoneTimer() {
  const s = snapState;
  if (!s || !s.deadline || !els.pTimer) return;
  const left = Math.max(0, Math.ceil((s.deadline - serverNow()) / 1000));
  els.pTimer.textContent = left + "s";
  els.pTimer.classList.toggle("is-low", s.phase === "write" && left <= 10);
  els.pTimer.classList.toggle("is-warn", s.phase === "write" && left <= 20 && left > 10);
  if (s.phase === "write" && left <= 10 && left > 0 && !draftLocked) {
    els.pUrgency.textContent = left + " seconds left - finish and check your answers!";
    show(els.pUrgency, true);
  } else {
    show(els.pUrgency, false);
  }
  if (s.phase === "write" && left === 0 && draftRound === s.round) {
    readInputs();
    saveAnswers(false);
  }
}

function bindEvents() {
  els.joinForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    joinRoom(els.joinCode.value, els.joinName.value);
  });
  els.joinName.addEventListener("input", () => {
    if (els.joinName.value.trim()) show(els.joinNameError, false);
  });
  els.leaveBtn.addEventListener("click", async () => {
    await leaveRoom();
    location.href = "../../index.html";
  });
  const homeLink = document.querySelector('.game-bar-start a[href$="index.html"]');
  if (homeLink) {
    homeLink.addEventListener("click", (ev) => {
      if (!code || hopping || leaving) return;
      if (window.GnLife && window.GnLife.back && window.GnLife.back()) {
        ev.preventDefault();
      }
    });
  }
  els.hostStart.addEventListener("click", () => sendCmd("start"));
  if (els.lobbySettings) els.lobbySettings.addEventListener("click", () => toggleSettings());
  if (els.lobbySettingsClose) els.lobbySettingsClose.addEventListener("click", () => toggleSettings(false));
  if (els.lobbySettingsPanel) {
    els.lobbySettingsPanel.addEventListener("click", (ev) => {
      const btn = ev.target.closest ? ev.target.closest("[data-cfg]") : null;
      if (!btn || !isHost()) return;
      const parts = String(btn.getAttribute("data-cfg") || "").split(":");
      const patch = {};
      if (parts[0] === "r") patch.r = parts[1] === "2" ? 2 : parts[1] === "5" ? 5 : 3;
      if (parts[0] === "w") patch.w = parts[1] === "45" ? 45 : parts[1] === "90" ? 90 : 60;
      if (parts[0] === "ch") patch.ch = parts[1] === "0" ? 0 : 1;
      if (parts[0] === "al") patch.al = parts[1] === "0" ? 0 : 1;
      writeCfg(patch);
    });
  }
  els.hostAgain.addEventListener("click", () => sendCmd("again"));
  els.hostNext.addEventListener("click", () => sendCmd("next"));
  els.answerForm.addEventListener("submit", (ev) => ev.preventDefault());
  els.btnLock.addEventListener("click", () => {
    readInputs();
    draftLocked = true;
    saveAnswers(true);
    if (snapState) renderPlay();
  });
  els.btnOk.addEventListener("click", () => {
    const s = snapState;
    if (!s || s.phase !== "reveal") return;
    const key = "r" + s.round + "c" + s.cat;
    myOk = key;
    okSeq += 1;
    set(ref(db, "rooms/" + code + "/blitz/ok/" + uid), { k: key, n: okSeq }).catch(() => {});
    renderPlay();
  });
  els.pReviewList.addEventListener("click", (ev) => {
    const btn = ev.target.closest ? ev.target.closest(".lb-challenge-btn") : null;
    const s = snapState;
    if (!btn || !s || s.phase !== "reveal") return;
    chSeq += 1;
    set(ref(db, "rooms/" + code + "/blitz/ch/" + uid), { k: btn.getAttribute("data-target"), n: chSeq }).catch(() => {});
  });
  const vote = (val) => {
    const s = snapState;
    if (!s || s.phase !== "vote" || !s.vote || s.vote.target === uid) return;
    myVote = { id: s.vote.id, val: val };
    vSeq += 1;
    set(ref(db, "rooms/" + code + "/blitz/v/" + uid), { k: s.vote.id, val: val, n: vSeq }).catch(() => {});
    renderPlay();
  };
  els.btnAllow.addEventListener("click", () => vote("allow"));
  els.btnReject.addEventListener("click", () => vote("reject"));
  window.addEventListener("pagehide", () => { if (draftRound) { readInputs(); saveAnswers(false); } });
  setInterval(updatePhoneTimer, 250);
}

async function boot() {
  bindEvents();
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    const v = snap.val();
    serverOffset = typeof v === "number" ? v : 0;
  });
  const user = await ensureUser().catch(() => null);
  if (!user) {
    setStatus("");
    setError("Could not sign in. Check your connection.");
    return;
  }
  uid = user.uid;
  const urlCode = normalizeCode(param("room") || param("code"));
  let urlName = cleanName(param("name") || displayName() || "");
  if (!urlName && urlCode.length === 4) urlName = savedNameFor(urlCode);
  if (urlName && els.joinName) els.joinName.value = urlName;
  if (urlCode.length === 4) {
    if (els.joinCode) els.joinCode.value = urlCode;
    if (urlName) {
      await joinRoom(urlCode, urlName);
      return;
    }
    setStatus("");
    show(els.gate, true);
    return;
  }
  if (wantsQuickHost()) {
    try {
      setStatus("Opening Letter Blitz room...");
      const c = await createHostRoom(uid, "blitz", INIT.blitz || { blitz: { stage: "lobby" } });
      await joinRoom(c, urlName || "Host");
      return;
    } catch (e) {
      setError(e.message || "Could not open room.");
    }
  }
  setStatus("");
  show(els.gate, true);
}

boot();
