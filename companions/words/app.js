/* Secret Words: phone view and host engine for the TV-plus-phones game.
   The host phone holds the key and runs the game. The key lives at
   secret/{code}/words/key, readable only by the two clue-givers and the host.
   Guessing: anyone on the team taps words to suggest; one captain per team
   confirms each guess, so there is no vote to settle and no double taps. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR } from "../../auth.js";
import {
  ref, get, set, update, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-words";
const AV_KEY = "gn-words-av";
const AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
const TIMERS = [0, 60, 90, 120];
const TEAM = { gold: "Gold", blue: "Blue" };
const LIST = (window.WORDS_LIST || []).slice();

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit",
  "play", "room-code", "code-label", "hint", "view", "remote"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let myName = "";
let avPref = 0;
let unwatch = null;
let key = null;
let keyUnwatch = null;
let offset = 0;
let expireTimer = 0;
let expireFor = 0;
let engineBusy = false;
let pick = -1;
let clueDraft = { w: "", n: 0 };
let lastHtml = "";

function setError(text) { if (els.error) els.error.textContent = text || ""; }
function setHint(text) { if (els.hint) els.hint.textContent = text || ""; }
function show(el, on) { if (el) el.hidden = !on; }
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function cleanName(value) { return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16); }
function serverNow() { return Date.now() + offset; }
function isExpired(createdAt) { return typeof createdAt === "number" && createdAt < serverNow() - TWELVE_HOURS; }
function syncUid() { uid = auth.currentUser && auth.currentUser.uid || uid; }
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function path() { return "rooms/" + code; }
function wd() { return (room && room.words) || {}; }
function isHost() { return !!(room && room.hostId === uid); }
function other(team) { return team === "blue" ? "gold" : "blue"; }
function teamOf(pid) {
  const row = room && room.players && room.players[pid];
  return row && (row.team === "gold" || row.team === "blue") ? row.team : "";
}
function myTeam() { return teamOf(uid); }
function giverOf(team) { return (wd().givers || {})[team] || ""; }
function capOf(team) { return (wd().caps || {})[team] || ""; }
function isGiver() { return giverOf("gold") === uid || giverOf("blue") === uid; }
function playerName(pid) {
  const row = room && room.players && room.players[pid];
  return row && row.name ? row.name : "Someone";
}
function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function teamPlayers(team) {
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].team === team)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}
function leftFor(w, team, rev) {
  const total = w.first === team ? 9 : 8;
  const r = rev || w.rev || {};
  return total - Object.keys(r).filter((k) => r[k] === team).length;
}
function showCodeInUrl(next) {
  try {
    const url = new URL(location.href);
    if (next) url.searchParams.set("room", next); else url.searchParams.delete("room");
    if (EMULATOR) url.searchParams.set("emu", "1");
    url.searchParams.delete("name");
    history.replaceState(null, "", url.pathname + url.search);
  } catch (e) {}
}
function goTo(game) {
  const hop = window.HUB && window.HUB.hop && window.HUB.hop(game, location.href, code, myName, EMULATOR);
  if (hop) { location.replace(hop); return; }
  const url = new URL("../" + game + "/index.html", location.href);
  url.searchParams.set("room", code);
  if (myName) url.searchParams.set("name", myName);
  if (EMULATOR) url.searchParams.set("emu", "1");
  location.replace(url.href);
}

onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
  const value = snap.val();
  offset = typeof value === "number" ? value : 0;
});

/* ---------- join ---------- */

function paintAvatars() {
  els["join-av"].innerHTML = AVATARS.map((color, i) =>
    `<button type="button" data-av="${i}" class="${i === avPref ? "is-on" : ""}" style="background:${color}" aria-label="Color ${i + 1}"></button>`
  ).join("");
}

function savedPlayer() {
  try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; }
}

function showGate(prefCode) {
  show(els.connect, false);
  show(els.play, false);
  show(els.gate, true);
  if (prefCode) els["join-code"].value = prefCode;
  const saved = savedPlayer();
  if (!els["join-name"].value) els["join-name"].value = (saved && saved.name) || displayName() || "";
  try { avPref = parseInt(localStorage.getItem(AV_KEY) || "0", 10) || 0; } catch (e) { avPref = 0; }
  paintAvatars();
  els["join-submit"].disabled = !(normalizeCode(els["join-code"].value).length === 4 && cleanName(els["join-name"].value));
}

async function joinRoom(value, name, wantHost) {
  syncUid();
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  code = value;
  myName = name;
  if (data.game && data.game !== "words") { goTo(data.game); return true; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  const row = {
    name,
    score: previous && typeof previous.score === "number" ? previous.score : 0,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
    av: avPref
  };
  if (previous && (previous.team === "gold" || previous.team === "blue")) row.team = previous.team;
  await set(mineRef, row);
  let hostId = data.hostId || "";
  let note = "";
  if (!hostId || (wantHost && hostId !== uid)) {
    try {
      await set(ref(db, "rooms/" + value + "/hostId"), uid);
      hostId = uid;
    } catch (e) {
      if (wantHost) note = "Someone is already hosting, and the game has started. You're in as a player.";
    }
  }
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  document.title = name + " · " + value;
  setError(note);
  show(els.gate, false);
  show(els.play, true);
  if (els["room-code"]) els["room-code"].textContent = value;
  watchRoom();
  return true;
}

/* Room lifecycle (gn-life.js): Pause / Quit, Game over, follow the TV. */
function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = wd().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: "words", stage: st, inGame: st !== "lobby" && st !== "over", over: st === "over",
    isHost: isHost(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow, node: "words",
    write: (patch) => update(ref(db, path()), patch)
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { setError("The room closed."); return; }
    room = snap.val() || {};
    if (room.game && room.game !== "words") { goTo(room.game); return; }
    watchKey();
    if (isHost()) pumpEngine();
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

/* Only clue-givers and the host may read the key; the rules refuse anyone else. */
function watchKey() {
  const want = isGiver() || isHost();
  if (!want) {
    if (keyUnwatch) { keyUnwatch(); keyUnwatch = null; }
    key = null;
    return;
  }
  if (keyUnwatch) return;
  keyUnwatch = onValue(ref(db, "secret/" + code + "/words/key"), (snap) => {
    key = snap.exists() ? snap.val() : null;
    if (isHost()) pumpEngine();
    render();
  }, () => { key = null; keyUnwatch = null; });
}

/* ---------- host engine ---------- */

function clearExpire() {
  if (expireTimer) window.clearTimeout(expireTimer);
  expireTimer = 0;
  expireFor = 0;
}

function armExpire(endsAt) {
  if (expireFor === endsAt && expireTimer) return;
  clearExpire();
  expireFor = endsAt;
  expireTimer = window.setTimeout(() => {
    expireTimer = 0;
    const w = wd();
    if (window.GnLife && window.GnLife.frozen()) { expireFor = 0; return; }
    if (isHost() && (w.stage === "clue" || w.stage === "guess") && w.tend === endsAt) {
      update(ref(db, path() + "/words"), endTurnPatch(w, "time")).catch((e) => console.warn(e));
    }
  }, Math.max(50, endsAt - serverNow()) + 60);
}

function turnEnd(w) { return w.tlen ? serverNow() + w.tlen * 1000 : null; }

function endTurnPatch(w, why) {
  const turn = w.turn || "gold";
  const patch = {
    stage: "clue",
    turn: other(turn),
    clue: null,
    sugg: null,
    left: 0,
    tend: turnEnd(w)
  };
  if (why === "pass" || why === "time") patch.last = { i: -1, c: why, team: turn, at: serverTimestamp() };
  return patch;
}

function keyArray(map) {
  const out = [];
  for (let i = 0; i < 25; i++) out.push(map && map[i]);
  return out;
}

async function startGame() {
  if (!isHost()) return;
  const w = wd();
  if (teamPlayers("gold").length < 2 || teamPlayers("blue").length < 2) return;
  const round = (w.round || 0) + 1;
  const first = round % 2 === 1 ? "gold" : "blue";
  const words = shuffle(LIST).slice(0, 25);
  const colors = [];
  for (let i = 0; i < 9; i++) colors.push(first);
  for (let i = 0; i < 8; i++) colors.push(other(first));
  for (let i = 0; i < 7; i++) colors.push("n");
  colors.push("x");
  const k = shuffle(colors);
  const givers = {};
  const caps = {};
  ["gold", "blue"].forEach((team) => {
    const members = teamPlayers(team);
    const keep = giverOf(team);
    givers[team] = members.includes(keep) ? keep : members[0];
    const guessers = members.filter((pid) => pid !== givers[team]);
    caps[team] = guessers.length ? guessers[(round - 1) % guessers.length] : givers[team];
  });
  /* Givers first, while the stage is still lobby or over. Then the key. */
  await update(ref(db, path() + "/words"), { givers });
  const keyMap = {};
  k.forEach((c, i) => { keyMap[i] = c; });
  await set(ref(db, "secret/" + code + "/words/key"), keyMap);
  key = keyMap;
  const grid = {};
  words.forEach((word, i) => { grid[i] = word; });
  pick = -1;
  await update(ref(db, path() + "/words"), {
    stage: "clue",
    round,
    first,
    turn: first,
    caps,
    grid,
    rev: null,
    clue: null,
    sugg: null,
    guess: null,
    g: 0,
    left: 0,
    last: null,
    winner: null,
    why: null,
    keyout: null,
    tend: turnEnd(w)
  });
}

async function applyClue(w) {
  const n = w.clue.n;
  await update(ref(db, path() + "/words"), { stage: "guess", left: Math.min(10, n + 1), sugg: null });
}

async function applyGuess(w) {
  const guess = w.guess;
  const turn = w.turn;
  if (!guess || guess.g !== w.g || guess.by !== capOf(turn)) return;
  if (guess.i === -1) {
    await update(ref(db, path() + "/words"), Object.assign(endTurnPatch(w, "pass"), { g: w.g + 1 }));
    return;
  }
  if (!key || !key[guess.i]) return;
  const c = key[guess.i];
  const rev = Object.assign({}, w.rev || {});
  rev[guess.i] = c;
  let patch = {
    ["rev/" + guess.i]: c,
    g: w.g + 1,
    sugg: null,
    last: { i: guess.i, c, team: turn, w: String((w.grid || {})[guess.i] || ""), at: serverTimestamp() }
  };
  let winner = "";
  let why = "words";
  if (c === "x") { winner = other(turn); why = "assassin"; }
  else if (leftFor(w, turn, rev) === 0) winner = turn;
  else if (leftFor(w, other(turn), rev) === 0) winner = other(turn);
  if (winner) {
    const wins = Object.assign({ gold: 0, blue: 0 }, w.wins || {});
    wins[winner] = (wins[winner] || 0) + 1;
    patch = Object.assign(patch, { stage: "over", winner, why, wins, keyout: key, tend: null, left: 0 });
    clearExpire();
  } else if (c === turn && (w.left || 0) > 1) {
    patch.left = w.left - 1;
  } else {
    patch = Object.assign(patch, endTurnPatch(w, "wrong"));
  }
  await update(ref(db, path() + "/words"), patch);
}

let lastStart = 0;
async function pumpEngine() {
  if (!isHost()) return;
  if (engineBusy) { pumpEngine.again = true; return; }
  engineBusy = true;
  try {
    do {
      pumpEngine.again = false;
      const w = wd();
      const stage = w.stage || "lobby";
      const fresh = typeof w.start === "number" && w.start > serverNow() - 20000;
      if ((stage === "lobby" || stage === "over") && fresh && w.start > lastStart) {
        /* A server timestamp first arrives as a local estimate, then as the
           real value a few ms later. Skip both so one tap starts one game. */
        lastStart = Math.max(w.start, serverNow()) + 2000;
        await startGame();
      } else if (stage === "clue" && w.clue && w.clue.team === w.turn) {
        await applyClue(w);
      } else if (stage === "guess" && w.guess && w.guess.g === w.g) {
        await applyGuess(w);
      }
      const now = wd();
      if ((now.stage === "clue" || now.stage === "guess") && typeof now.tend === "number") armExpire(now.tend);
      else clearExpire();
    } while (pumpEngine.again);
  } catch (e) {
    console.warn(e);
  }
  engineBusy = false;
}

/* ---------- player actions ---------- */

async function pickTeam(team) {
  if ((wd().stage || "lobby") !== "lobby" && wd().stage !== "over") return;
  await update(ref(db, path() + "/players/" + uid), { team });
}

async function claimGiver() {
  const team = myTeam();
  if (!team) return;
  try {
    await set(ref(db, path() + "/words/givers/" + team), uid);
  } catch (e) {
    setError("Couldn't switch clue-givers right now.");
  }
}

async function setTimer(sec) {
  if (!isHost()) return;
  await update(ref(db, path() + "/words"), { tlen: sec });
}

async function askStart() {
  if (!isHost()) return;
  await set(ref(db, path() + "/words/start"), serverTimestamp());
}

async function balanceTeams() {
  if (!isHost()) return;
  const players = room.players || {};
  const ids = Object.keys(players).sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0));
  const patch = {};
  ids.forEach((pid, i) => { patch[pid + "/team"] = i % 2 === 0 ? "gold" : "blue"; });
  await update(ref(db, path() + "/players"), patch);
}

function boardWords() {
  const grid = wd().grid || {};
  const rev = wd().rev || {};
  return Object.keys(grid).filter((i) => !rev[i]).map((i) => String(grid[i]).toLowerCase());
}

function clueProblem(word, n) {
  if (!/^[A-Za-z][A-Za-z'-]{0,19}$/.test(word)) return "One word, letters only.";
  if (!(n >= 1 && n <= 9)) return "Pick a number.";
  const low = word.toLowerCase();
  if (boardWords().some((b) => b === low || b.indexOf(low) !== -1 || low.indexOf(b) !== -1)) return "That's too close to a word on the board.";
  return "";
}

async function sendClue() {
  const w = wd();
  const word = clueDraft.w.trim();
  const problem = clueProblem(word, clueDraft.n);
  if (problem) { setError(problem); return; }
  setError("");
  try {
    await set(ref(db, path() + "/words/clue"), { w: word, n: clueDraft.n, team: w.turn, at: serverTimestamp() });
    clueDraft = { w: "", n: 0 };
  } catch (e) {
    setError("Couldn't send that clue.");
  }
}

async function suggest(i) {
  try {
    const mine = (wd().sugg || {})[uid];
    await set(ref(db, path() + "/words/sugg/" + uid), mine === i ? null : i);
  } catch (e) {}
}

async function confirmGuess(i) {
  const w = wd();
  try {
    await set(ref(db, path() + "/words/guess"), { i, g: w.g || 0, by: uid, at: serverTimestamp() });
    pick = -1;
  } catch (e) {
    setError("Couldn't send that guess.");
  }
}

async function hostEndTurn() {
  const w = wd();
  if (!isHost() || (w.stage !== "clue" && w.stage !== "guess")) return;
  await update(ref(db, path() + "/words"), Object.assign(endTurnPatch(w, "pass"), { g: (w.g || 0) + 1 }));
}

async function backToLobby() {
  if (!isHost()) return;
  await update(ref(db, path() + "/words"), { stage: "lobby" });
}

/* ---------- render ---------- */

function teamLine(team) {
  const g = giverOf(team);
  const names = teamPlayers(team).map((pid) => esc(playerName(pid)) + (pid === g ? " <small>(clues)</small>" : "")).join(", ");
  return names || "Waiting";
}

/* Lean phone (TV connected): the TV shows the grid, the clue and the score.
   Phones that act keep a (smaller) grid; everyone else gets a quiet panel. */
const lean = () => !!(window.GnHud && GnHud.tv());
const ic = (n) => (window.GnHud ? GnHud.icon(n) : "");
const lic = (n) => (lean() ? ic(n) : "");
function hudSync(stage) {
  if (!window.GnHud) return;
  const w = wd();
  const chips = [];
  const team = myTeam();
  if (stage === "lobby") {
    if (team) chips.push({ id: "team", tone: team, text: TEAM[team], label: "Your team" });
    chips.push({ id: "users", icon: "users", text: String(Object.keys((room && room.players) || {}).length), label: "Players" });
    if (code) chips.push({ id: "code", icon: "key", text: code, label: "Room code" });
  } else if (stage === "clue" || stage === "guess") {
    chips.push({ id: "g", tone: "gold", text: String(leftFor(w, "gold")), label: "Gold words left" });
    chips.push({ id: "b", tone: "blue", text: String(leftFor(w, "blue")), label: "Blue words left" });
    if (isGiver()) chips.push({ id: "role", icon: "key", tone: "me", text: "Clues", label: "You are a clue-giver" });
    else if (team && capOf(team) === uid) chips.push({ id: "role", icon: "crown", tone: "me", text: "Cap", label: "You are the captain" });
    else if (team) chips.push({ id: "role", icon: "users", text: TEAM[team], label: "Your team" });
    if (w.tlen && typeof w.tend === "number") chips.push({ id: "timer", label: "Time left", ring: { endsAt: w.tend, total: w.tlen, now: serverNow } });
  }
  GnHud.set({ tv: !!(room && room.tvId), ingame: stage !== "lobby", chips });
}
function waitWords(turn, icn) {
  const col = turn === "blue" ? "#3d7eff" : "#f5c518";
  return `<div class="gn-wait" role="status"><span class="gn-wait-dot" style="background:${col}"></span><p class="gn-wait-name">${TEAM[turn] || ""}</p><p class="gn-wait-sub">${ic(icn || "clock")}<span>${icn === "eye" ? "TV" : ""}</span></p></div>`;
}
function renderPlayLean() {
  const w = wd();
  const team = myTeam();
  const turn = w.turn || "gold";
  const mineTurn = team === turn;
  const giver = isGiver();
  const cap = capOf(turn) === uid;
  if (w.stage === "clue") {
    if (giver && giverOf(turn) === uid) {
      const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
        `<button type="button" class="wd-num${clueDraft.n === n ? " is-on" : ""}" data-n="${n}">${n}</button>`).join("");
      return `${key ? gridHtml("key") : `<p class="fine t-left">Loading the key\u2026</p>`}
        <input id="clue-word" class="wd-lean-input" type="text" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="One-word clue" aria-label="One-word clue" value="${esc(clueDraft.w)}">
        <div class="wd-nums" aria-label="How many words">${nums}</div>
        <div class="gn-dock"><button type="button" class="btn btn-gold" id="send-clue">${ic("check")} Send clue</button></div>`;
    }
    if (giver) return gridHtml("key");
    return waitWords(turn, "clock");
  }
  if (giver) return `${clueLine()}${gridHtml("key")}`;
  if (cap) {
    const grid = w.grid || {};
    const label = pick >= 0 && !(w.rev || {})[pick] ? `Guess ${esc(String(grid[pick] || "").toUpperCase())}` : "Tap a word";
    return `${clueLine()}${gridHtml("cap")}
      <div class="gn-dock"><button type="button" class="btn btn-gold" id="confirm-guess" ${pick >= 0 ? "" : "disabled"}>${pick >= 0 ? ic("check") + " " : ""}${label}</button>
      <button type="button" class="btn btn-ghost" id="pass" aria-label="End turn" title="End turn">${ic("skip")}</button></div>`;
  }
  if (mineTurn) return `${clueLine()}${gridHtml("sugg")}`;
  return waitWords(turn, "eye");
}

function renderLobbyLean() {
  const w = wd();
  const team = myTeam();
  const tlen = w.tlen || 0;
  const startOk = teamPlayers("gold").length >= 2 && teamPlayers("blue").length >= 2;
  const mineGiver = team && giverOf(team) === uid;
  const giverBit = !team ? "" : mineGiver
    ? `<p class="gn-wait-sub">${ic("key")} You give the clues</p>`
    : `<button type="button" class="btn btn-ghost" id="claim-giver">${ic("key")} Give clues</button>`;
  const timerBits = TIMERS.map((t) =>
    `<button type="button" class="bb-mode${t === tlen ? " is-on" : ""}" data-tlen="${t}" ${isHost() ? "" : "disabled"}>${t ? t + "s" : "Off"}</button>`
  ).join("");
  return `<div class="bb-teams">
      <button type="button" data-team="gold" class="${team === "gold" ? "is-on" : ""}">Gold</button>
      <button type="button" data-team="blue" class="${team === "blue" ? "is-on" : ""}">Blue</button>
    </div>
    ${giverBit}
    ${isHost() ? `<div class="t5-opt"><span class="t5-opt-ic" aria-label="Turn timer">${ic("clock")}</span><div class="bb-modes">${timerBits}</div></div>` : ""}
    ${isHost() ? `<div class="gn-dock"><button type="button" class="btn btn-ghost" id="balance" aria-label="Balance teams" title="Balance teams">${ic("shuffle")}</button>
      <button type="button" class="btn btn-gold" id="start" ${startOk ? "" : "disabled"}>${ic("play")} Start</button></div>` : `<p class="gn-wait-sub gn-dock">${ic("clock")} Waiting for the host</p>`}`;
}

function renderLobby() {
  if (lean()) return renderLobbyLean();
  const w = wd();
  const team = myTeam();
  const tlen = w.tlen || 0;
  const startOk = teamPlayers("gold").length >= 2 && teamPlayers("blue").length >= 2;
  const mineGiver = team && giverOf(team) === uid;
  const giverBit = !team ? "" : mineGiver
    ? `<p class="wd-role">You give the clues for ${TEAM[team]}.</p>`
    : `<button type="button" class="btn btn-ghost" id="claim-giver">I'll give clues for ${TEAM[team]}</button>`;
  const timerBits = TIMERS.map((t) =>
    `<button type="button" class="bb-mode${t === tlen ? " is-on" : ""}" data-tlen="${t}" ${isHost() ? "" : "disabled"}>${t ? t + "s" : "No timer"}</button>`
  ).join("");
  const wins = w.wins || {};
  return `
    <h2 class="section-label">Your team</h2>
    <div class="bb-teams">
      <button type="button" data-team="gold" class="${team === "gold" ? "is-on" : ""}">Gold</button>
      <button type="button" data-team="blue" class="${team === "blue" ? "is-on" : ""}">Blue</button>
    </div>
    ${giverBit}
    <ul class="bb-list wd-teams">
      <li><span class="wd-tag is-gold">Gold</span> ${teamLine("gold")}</li>
      <li><span class="wd-tag is-blue">Blue</span> ${teamLine("blue")}</li>
    </ul>
    ${(wins.gold || wins.blue) ? `<p class="fine t-left">Wins: Gold ${wins.gold || 0} · Blue ${wins.blue || 0}</p>` : ""}
    <h2 class="section-label">Turn timer</h2>
    <div class="bb-modes">${timerBits}</div>
    <p class="fine t-left">Clue-givers see the secret key. Everyone else taps words to suggest, and one captain per team confirms each guess.</p>
    ${isHost() ? `<div class="bb-actions"><button type="button" class="btn btn-ghost" id="balance">Balance teams</button>
      <button type="button" class="btn btn-gold" id="start" ${startOk ? "" : "disabled"}>Start game</button></div>
      ${startOk ? "" : `<p class="fine t-left">Need at least two players on each team.</p>`}` : `<p class="bb-status">Waiting for the host to start.</p>`}`;
}

function gridHtml(mode) {
  /* mode: "key" (clue-giver), "cap" (captain), "sugg" (teammate), "view" */
  const w = wd();
  const grid = w.grid || {};
  const rev = w.rev || {};
  const sugg = w.sugg || {};
  const counts = {};
  Object.keys(sugg).forEach((pid) => {
    if (teamOf(pid) === w.turn && typeof sugg[pid] === "number") counts[sugg[pid]] = (counts[sugg[pid]] || 0) + 1;
  });
  const mine = sugg[uid];
  let cells = "";
  for (let i = 0; i < 25; i++) {
    const r = rev[i];
    const k = mode === "key" && key ? key[i] : "";
    const tap = !r && (mode === "cap" || mode === "sugg");
    const cls = ["wd-cell"];
    if (r) cls.push("is-rev", "is-" + r);
    else if (k) cls.push("k-" + k);
    if (mode === "cap" && pick === i) cls.push("is-pick");
    if (mode === "sugg" && mine === i) cls.push("is-pick");
    const n = !r && w.stage === "guess" ? counts[i] || 0 : 0;
    cells += `<button type="button" class="${cls.join(" ")}" data-cell="${i}" ${tap ? "" : "disabled"}>` +
      `<span>${esc(grid[i] || "")}</span>${n ? `<i class="wd-n">${n}</i>` : ""}</button>`;
  }
  return `<div class="wd-grid${mode === "key" ? " is-key" : ""}">${cells}</div>`;
}

function clueLine() {
  const w = wd();
  const clue = w.clue && w.clue.team === w.turn ? w.clue : null;
  if (!clue) return "";
  return `<p class="wd-clue is-${w.turn}">${esc(String(clue.w).toUpperCase())} · ${clue.n}<small>${w.left || 0} ${w.left === 1 ? "guess" : "guesses"} left</small></p>`;
}

function timeBit() {
  const w = wd();
  return w.tlen && typeof w.tend === "number" ? ` <span class="wd-time" id="wd-time"></span>` : "";
}

function renderPlay() {
  if (lean()) return renderPlayLean();
  const w = wd();
  const team = myTeam();
  const turn = w.turn || "gold";
  const mineTurn = team === turn;
  const giver = isGiver();
  const cap = capOf(turn) === uid;
  const head = `<p class="wd-score"><span class="wd-tag is-gold">Gold ${leftFor(w, "gold")}</span> <span class="wd-tag is-blue">Blue ${leftFor(w, "blue")}</span>${timeBit()}</p>`;
  const role = team ? `${TEAM[team]}${giver ? " · clue-giver" : capOf(team) === uid ? " · captain" : ""}` : "Watching";
  let body = "";
  if (w.stage === "clue") {
    if (giver && giverOf(turn) === uid) {
      const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
        `<button type="button" class="wd-num${clueDraft.n === n ? " is-on" : ""}" data-n="${n}">${n}</button>`).join("");
      body = `<p class="bb-status">Your turn to give a clue.</p>
        ${key ? gridHtml("key") : `<p class="fine t-left">Loading the key…</p>`}
        <label class="field wd-field" for="clue-word"><span>One-word clue</span>
          <input id="clue-word" type="text" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Clue" value="${esc(clueDraft.w)}"></label>
        <p class="wd-label">How many words?</p>
        <div class="wd-nums">${nums}</div>
        <button type="button" class="btn btn-gold" id="send-clue">Send clue</button>`;
    } else if (giver) {
      body = `<p class="bb-status">${TEAM[turn]} is thinking of a clue.</p>${gridHtml("key")}`;
    } else {
      body = `<p class="bb-status">${TEAM[turn]}'s clue-giver is thinking…</p>${gridHtml("view")}`;
    }
  } else if (w.stage === "guess") {
    if (giver) {
      body = `${clueLine()}<p class="bb-status">${giverOf(turn) === uid ? "Your team is guessing. No hints!" : TEAM[turn] + " is guessing."}</p>${gridHtml("key")}`;
    } else if (cap) {
      const grid = w.grid || {};
      const label = pick >= 0 && !(w.rev || {})[pick] ? `Guess ${esc(String(grid[pick] || "").toUpperCase())}` : "Tap a word";
      body = `${clueLine()}<p class="bb-status">You're the captain. Tap a word, then confirm. Numbers are your team's picks.</p>
        ${gridHtml("cap")}
        <div class="bb-actions"><button type="button" class="btn btn-gold" id="confirm-guess" ${pick >= 0 ? "" : "disabled"}>${label}</button>
        <button type="button" class="btn btn-ghost" id="pass">End turn</button></div>`;
    } else if (mineTurn) {
      body = `${clueLine()}<p class="bb-status">Tap a word to suggest it. ${esc(playerName(capOf(turn)))} confirms.</p>${gridHtml("sugg")}`;
    } else {
      body = `${clueLine()}<p class="bb-status">${TEAM[turn]} is guessing.</p>${gridHtml("view")}`;
    }
  }
  return `<p class="wd-me">${esc(role)}</p>${head}${body}`;
}

function renderOver() {
  const w = wd();
  const champ = w.winner === "blue" ? "blue" : "gold";
  const wins = w.wins || {};
  const why = w.why === "assassin" ? `${TEAM[other(champ)]} hit the trap word.` : `${TEAM[champ]} found all their words.`;
  return `<p class="kicker">Game ${w.round || 1}</p>
    <p class="wd-win is-${champ}">${TEAM[champ]} wins!</p>
    <p class="bb-status">${esc(why)}</p>
    <p class="fine t-left">Wins: Gold ${wins.gold || 0} · Blue ${wins.blue || 0}</p>
    ${myTeam() ? "" : `<h2 class="section-label">Pick a team for the next game</h2>
      <div class="bb-teams"><button type="button" data-team="gold">Gold</button><button type="button" data-team="blue">Blue</button></div>`}
    ${isHost() ? `<div class="bb-actions"><button type="button" class="btn btn-gold" id="again">Play again</button>
      <button type="button" class="btn btn-ghost" id="lobby">Lobby</button></div>` : `<p class="fine t-left">Waiting for the host.</p>`}`;
}

function remoteHtml() {
  if (!isHost()) return "";
  const stage = wd().stage;
  if (lean() && (stage === "clue" || stage === "guess")) return capOf(wd().turn) === uid && stage === "guess" ? "" : `<div class="gn-icons"><button type="button" class="btn btn-ghost" id="h-end" aria-label="End this turn" title="End this turn">${ic("skip")}</button></div>`;
  if (stage === "guess" && capOf(wd().turn) === uid) return "";
  if (stage === "clue" || stage === "guess") return `<button type="button" class="btn btn-ghost" id="h-end">Host: end this turn</button>`;
  return "";
}

function paintTime() {
  const el = $("wd-time");
  const w = wd();
  if (!el || !w.tend) return;
  el.textContent = Math.max(0, Math.ceil((w.tend - serverNow()) / 1000)) + "s";
}
window.setInterval(paintTime, 500);

/* Quick host: tapping the game on the home screen makes this phone's own
   room; the host can then pair a TV by the code the TV shows. */
let qh = null;
function paintQuick(stage) {
  const slot = $("qh-slot");
  const on = isHost() && stage === "lobby" && !room.tvId;
  if (!slot || (!on && slot.hidden)) return;
  if (!on) { slot.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slot, true, { getCode: () => code, join: true });
  if (qh) go(qh);
  else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}
async function quickHost() {
  try {
    const mod = qh || await import("../quickhost.js");
    qh = mod;
    if (!mod.wantsQuickHost()) return false;
    show(els.gate, false);
    show(els.connect, true);
    const next = await mod.quickHostRoom("words");
    uid = (await mod.settledUid()) || uid;
    if (await joinRoom(next, mod.hostName(), true)) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  const w = wd();
  const stage = w.stage || "lobby";
  const lobby = stage === "lobby";
  els.play.classList.toggle("is-ingame", !lobby);
  hudSync(stage);
  paintQuick(stage);
  if (lobby) setHint("Pick Gold or Blue. The first phone in hosts.");
  else setHint("");
  if (stage !== "guess" || capOf(w.turn) !== uid || (w.rev || {})[pick]) pick = -1;
  let html = "";
  if (lobby) html = renderLobby();
  else if (stage === "over") html = renderOver();
  else html = renderPlay();
  const focused = document.activeElement && document.activeElement.id === "clue-word";
  if (html !== lastHtml) {
    els.view.innerHTML = html;
    lastHtml = html;
    bindView();
    if (focused && $("clue-word")) {
      const input = $("clue-word");
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    }
  }
  const remote = remoteHtml();
  if (els.remote.innerHTML !== remote) {
    els.remote.innerHTML = remote;
    if ($("h-end")) $("h-end").addEventListener("click", () => hostEndTurn());
  }
  show(els.remote, !!remote);
  paintTime();
}

function bindView() {
  els.view.querySelectorAll("[data-team]").forEach((btn) => {
    btn.addEventListener("click", () => pickTeam(btn.getAttribute("data-team")));
  });
  els.view.querySelectorAll("[data-tlen]").forEach((btn) => {
    btn.addEventListener("click", () => setTimer(parseInt(btn.getAttribute("data-tlen"), 10) || 0));
  });
  els.view.querySelectorAll("[data-n]").forEach((btn) => {
    btn.addEventListener("click", () => { clueDraft.n = parseInt(btn.getAttribute("data-n"), 10); lastHtml = ""; render(); });
  });
  els.view.querySelectorAll("[data-cell]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = parseInt(btn.getAttribute("data-cell"), 10);
      const w = wd();
      if (w.stage !== "guess") return;
      if (capOf(w.turn) === uid) { pick = pick === i ? -1 : i; lastHtml = ""; render(); }
      else suggest(i);
    });
  });
  const input = $("clue-word");
  if (input) {
    input.addEventListener("input", () => { clueDraft.w = input.value.replace(/\s+/g, ""); if (input.value !== clueDraft.w) input.value = clueDraft.w; });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); input.blur(); } });
  }
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("claim-giver", () => claimGiver());
  on("balance", () => balanceTeams());
  on("start", () => askStart());
  on("again", () => askStart());
  on("lobby", () => backToLobby());
  on("send-clue", () => sendClue());
  on("confirm-guess", () => { if (pick >= 0) confirmGuess(pick); });
  on("pass", () => confirmGuess(-1));
}

els["join-av"].addEventListener("click", (event) => {
  const btn = event.target.closest("[data-av]");
  if (!btn) return;
  avPref = parseInt(btn.getAttribute("data-av"), 10) || 0;
  try { localStorage.setItem(AV_KEY, String(avPref)); } catch (e) {}
  paintAvatars();
});
["join-code", "join-name"].forEach((id) => {
  els[id].addEventListener("input", () => {
    if (id === "join-code") {
      const next = normalizeCode(els[id].value);
      if (els[id].value !== next) els[id].value = next;
    }
    els["join-submit"].disabled = !(normalizeCode(els["join-code"].value).length === 4 && cleanName(els["join-name"].value));
  });
});
els["join-form"].addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!uid) {
    try { const user = await ensureUser(); if (user) uid = user.uid; } catch (e) {}
  }
  if (!uid) { setError("Couldn't connect. Check your internet."); return; }
  const value = normalizeCode(els["join-code"].value);
  const name = cleanName(els["join-name"].value);
  if (value.length !== 4 || !name) return;
  els["join-submit"].disabled = true;
  try {
    const ok = await joinRoom(value, name, els["join-host"].checked);
    if (!ok) els["join-submit"].disabled = false;
  } catch (e) {
    setError("Couldn't join that room. Try again.");
    els["join-submit"].disabled = false;
  }
});

/* ---------- boot ---------- */

function boot() {
  show(els.connect, true);
  let started = false;
  onUser((user) => {
    if (!user || !user.uid || started) return;
    started = true;
    uid = user.uid;
    const qCode = normalizeCode(param("room") || param("code"));
    const qName = cleanName(param("name"));
    if (qName && !els["join-name"].value) els["join-name"].value = qName;
    showGate(qCode);
    const saved = savedPlayer();
    const name = qName || cleanName(saved && saved.code === qCode ? saved.name : "");
    if (qCode.length === 4 && name) joinRoom(qCode, name, param("host") === "1");
    else if (qCode.length !== 4) quickHost();
  });
  ensureUser().catch(() => {
    show(els.connect, false);
    setError("Couldn't connect. Check your internet.");
    showGate(normalizeCode(param("room")));
  });
}

boot();
