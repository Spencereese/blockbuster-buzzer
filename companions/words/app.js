/* Secret Words: phone view and host engine for the TV-plus-phones game.
   The host phone holds the key and runs the game. The key lives at
   secret/{code}/words/key, readable only by the two clue-givers and the host.
   Guessing: anyone on the team taps words to suggest; one captain per team
   confirms each guess, so there is no vote to settle and no double taps. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, takeHost, handOff, markOnline, markLeaving, claimSeat } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp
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
  "play", "room-code", "code-label", "hint", "view", "remote", "sheet"].forEach((id) => { els[id] = $(id); });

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
let clueNote = "";
let lastHtml = "";
let leaving = false;
let sheet = "";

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
/* A player's icon (validated: other players write it) for lobby lists. */
function icoOf(pid) {
  const r = room && room.players && room.players[pid];
  return r && validIcon(r.icon) ? r.icon + " " : "";
}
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
function playerGone(pid) {
  const row = room && room.players && room.players[pid];
  if (!row || !row.name) return true;
  return !!(window.GnHost && window.GnHost.isGone(row, serverNow()));
}
function activeTeam(team) { return teamPlayers(team).filter((pid) => !playerGone(pid)); }
function teamShort(team) { return activeTeam(team).length < 2; }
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
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const mine = await get(ref(db, "rooms/" + value + "/players/" + uid));
  const previous = mine.exists() ? mine.val() : null;
  const row = {
    name,
    score: previous && typeof previous.score === "number" ? previous.score : 0,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
    av: avPref,
    ...iconField()
  };
  if (previous && (previous.team === "gold" || previous.team === "blue")) row.team = previous.team;
  const claimed = await claimSeat(value, uid, name, {
    now: serverNow(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: row
  });
  if (!claimed.ok && claimed.taken) { setError("That name is taken."); return false; }
  markOnline(value, uid);
  /* First phone in hosts; a join never replaces a host who is still here
     (compare-and-set), and this phone shows what the database says. */
  let note = "";
  const hostId = await joinHost(value, uid, data);
  if (wantHost && hostId !== uid && data.hostId !== uid) note = "Someone is already hosting. You're in as a player.";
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
    isHost: isHost(), hostQuit: true, onLeave: () => leaveRoom(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow, node: "words",
    write: (patch) => update(ref(db, path()), patch)
  });
}

async function leaveRoom() {
  const was = code;
  const room0 = room;
  if (!was || !room0 || leaving) return;
  leaving = true;
  const wasHost = room0.hostId === uid;
  localStorage.removeItem(PLAYER_KEY);
  if (unwatch) unwatch();
  unwatch = null;
  if (keyUnwatch) { keyUnwatch(); keyUnwatch = null; }
  room = null;
  code = "";
  const now = serverNow();
  const players = room0.players || {};
  try { await markLeaving(was, uid); } catch (e) {}
  try {
    const still = Object.keys(players).filter((pid) => pid !== uid && !(window.GnHost && window.GnHost.isGone(players[pid], now)));
    if (!room0.tvId && !still.length) {
      await remove(ref(db, "secret/" + was)).catch(() => {});
      await remove(ref(db, "rooms/" + was));
      return;
    }
  } catch (e) {}
  try {
    if (wasHost) await handOff(was, uid, room0, now);
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { if (!leaving) setError("The room closed."); return; }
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
  if (activeTeam("gold").length < 2 || activeTeam("blue").length < 2) return;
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
    const members = activeTeam(team);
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

/* The captain (and clue-giver) seat moves to someone still here. */
async function healRoles() {
  const w = wd();
  if (w.stage !== "clue" && w.stage !== "guess") return false;
  const patch = {};
  ["gold", "blue"].forEach((team) => {
    const members = activeTeam(team);
    let giver = giverOf(team);
    if (members.indexOf(giver) === -1) {
      giver = members[0] || "";
      if (giver) patch["givers/" + team] = giver;
    }
    const guessers = members.filter((pid) => pid && pid !== giver);
    const cap = capOf(team);
    if (guessers.length && guessers.indexOf(cap) === -1) patch["caps/" + team] = guessers[0];
  });
  if (!Object.keys(patch).length) return false;
  await update(ref(db, path() + "/words"), patch);
  return true;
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
      if (stage === "clue" || stage === "guess") {
        if (await healRoles()) break;
      }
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
  const raw = String(word || "");
  if (!raw.trim()) return "Write a clue first.";
  if (/\s/.test(raw)) return "One word only. No spaces.";
  if (!/^[A-Za-z][A-Za-z'-]{0,19}$/.test(raw.trim())) return "One word, letters only.";
  if (!(n >= 1 && n <= 9)) return "Pick a number.";
  const low = raw.trim().toLowerCase();
  if (boardWords().some((b) => b === low || b.indexOf(low) !== -1 || low.indexOf(b) !== -1)) return "That word is on the board.";
  return "";
}

async function sendClue() {
  const w = wd();
  if (teamShort(w.turn || "gold")) return;
  const word = clueDraft.w.trim();
  const problem = clueProblem(clueDraft.w, clueDraft.n);
  if (problem) { clueNote = problem; lastHtml = ""; render(); return; }
  clueNote = "";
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
  const names = teamPlayers(team).map((pid) => icoOf(pid) + esc(playerName(pid)) + (pid === g ? " <small>(clues)</small>" : "")).join(", ");
  return names || "Waiting";
}

function renderLobby() {
  const w = wd();
  const team = myTeam();
  const tlen = w.tlen || 0;
  const startOk = activeTeam("gold").length >= 2 && activeTeam("blue").length >= 2;
  const mineGiver = team && giverOf(team) === uid;
  const giverBit = !team ? "" : mineGiver
    ? `<p class="wd-role">You give the clues for ${TEAM[team]}.</p>`
    : `<button type="button" class="btn btn-ghost" id="claim-giver">I'll give clues for ${TEAM[team]}</button>`;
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
    <p class="fine t-left">${tlen ? tlen + "s turns" : "No timer"} · Clue-givers see the secret key. Everyone else taps words to suggest, and one captain per team confirms each guess.</p>
    ${isHost() ? `<div class="wd-start-dock">${startOk ? "" : `<p class="fine wd-need">Need at least two players on each team.</p>`}<div class="bb-actions"><button type="button" class="btn btn-gold" id="start" ${startOk ? "" : "disabled"}>Start game</button>
      <button type="button" class="btn btn-ghost" id="gear">Settings</button></div></div>` : `<p class="bb-status">Waiting for the host to start.</p>`}`;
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
    if ((grid[i] || "").length >= 8) cls.push("is-long");
    if (mode === "cap" && pick === i) cls.push("is-pick");
    if (mode === "sugg" && mine === i) cls.push("is-pick");
    const n = !r && w.stage === "guess" ? counts[i] || 0 : 0;
    const assassin = mode === "key" && k === "x" && !r;
    const label = assassin ? `${grid[i] || ""}, assassin` : "";
    cells += `<button type="button" class="${cls.join(" ")}" data-cell="${i}" ${tap ? "" : "disabled"}${label ? ` aria-label="${esc(label)}"` : ""}>` +
      `<span>${esc(grid[i] || "")}</span>${assassin ? xMark() : ""}${n ? `<i class="wd-n">${n}</i>` : ""}</button>`;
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

function xMark() {
  return `<svg class="wd-x" width="14" height="14" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="none" stroke="#fff8ec" stroke-width="2.6"/><path d="M16 6v20M6 16h20" fill="none" stroke="#fff8ec" stroke-width="2.4" stroke-linecap="round"/><circle cx="16" cy="16" r="2.4" fill="#fff8ec"/></svg>`;
}
function renderPlay() {
  const w = wd();
  const team = myTeam();
  const turn = w.turn || "gold";
  const mineTurn = team === turn;
  const giver = isGiver();
  const cap = capOf(turn) === uid;
  const head = `<p class="wd-score"><span class="wd-tag is-gold">Gold ${leftFor(w, "gold")}</span> <span class="wd-tag is-blue">Blue ${leftFor(w, "blue")}</span>${timeBit()}</p>`;
  const role = team ? `${TEAM[team]}${giver ? " · clue-giver" : capOf(team) === uid ? " · captain" : ""}` : "Watching";
  let body = "";
  if (teamShort(turn)) {
    body = `<p class="bb-status">${TEAM[turn]} needs another player.</p>
      <p class="fine t-left">Wait for a player, skip this turn, or end the game.</p>
      ${isHost() ? `<div class="bb-actions"><button type="button" class="btn btn-ghost" id="rebalance">Rebalance</button><button type="button" class="btn btn-gold" id="skip-short">Skip turn</button></div>` : ""}`;
    return `<p class="wd-me">${esc(role)}</p>${head}${body}`;
  }
  if (w.stage === "clue") {
    if (giver && giverOf(turn) === uid) {
      const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
        `<button type="button" class="wd-num${clueDraft.n === n ? " is-on" : ""}" data-n="${n}">${n}</button>`).join("");
      body = `<p class="bb-status">Your turn to give a clue.</p>
        ${key ? gridHtml("key") : `<p class="fine t-left">Loading the key…</p>`}
        <label class="field wd-field" for="clue-word"><span>One-word clue</span>
          <input id="clue-word" type="text" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Clue" value="${esc(clueDraft.w)}"></label>
        <p class="wd-clue-err" id="clue-err" role="alert">${esc(clueNote)}</p>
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
        <div class="bb-actions wd-confirm"><button type="button" class="btn btn-gold" id="confirm-guess" ${pick >= 0 ? "" : "disabled"}>${label}</button>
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
  if (stage === "guess" && capOf(wd().turn) === uid) return "";
  if (stage === "clue" || stage === "guess") {
    if (teamShort(wd().turn || "gold")) return "";
    return `<button type="button" class="btn btn-ghost" id="h-end">Skip turn</button>`;
  }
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
  const go = (mod) => mod.paintTvSlot(slot, true, { getCode: () => code, join: true, collapse: true });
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

/* Achievements: captain runs, and the final result. */
let wordsRun = 0;
let wordsSig = "";
let wordsTurn = "";
function noteAch() {
  const A = window.GNAchieve;
  const w = wd();
  if (!A || !uid || !myTeam()) return;
  const key = code + ":" + (w.start || 0) + ":" + (w.round || 1);
  const last = w.last;
  const sig = last ? w.g + ":" + last.i : "";
  if (!sig) wordsSig = "";
  if (sig && sig !== wordsSig) {
    wordsSig = sig;
    if (capOf(last.team) === uid) {
      wordsRun = last.c === last.team ? wordsRun + 1 : 0;
      if (wordsRun >= 3) A.event("words", "run", { key: key + ":" + w.g, n: wordsRun });
    }
  }
  if (w.turn !== wordsTurn) { wordsTurn = w.turn; wordsRun = 0; clueDraft = { w: "", n: 0 }; clueNote = ""; }
  if (w.stage === "over") {
    const mine = myTeam();
    A.event("words", "done", {
      key: key, host: isHost(), won: w.winner === mine,
      giver: giverOf(mine) === uid, trap: w.why === "assassin" && w.winner !== mine
    });
  }
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  const w = wd();
  const stage = w.stage || "lobby";
  noteAch();
  const lobby = stage === "lobby";
  els.play.classList.toggle("is-ingame", !lobby);
  paintQuick(stage);
  if (lobby) setHint("Choose a team. The host starts.");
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
  const sh = sheetHtml();
  if (els.sheet && els.sheet.__h !== sh) {
    els.sheet.innerHTML = sh;
    els.sheet.__h = sh;
    bindSheet();
  }
  show(els.sheet, !!sh);
  paintTime();
}

function sheetHtml() {
  if (sheet !== "gear" || !isHost()) return "";
  const tlen = wd().tlen || 0;
  const timerBits = TIMERS.map((t) =>
    `<button type="button" class="bb-mode${t === tlen ? " is-on" : ""}" data-tlen="${t}">${t ? t + "s" : "No timer"}</button>`
  ).join("");
  return `<div class="bb-sheet-in"><h2>Settings</h2>
    <h2 class="section-label">Turn timer</h2>
    <div class="bb-modes">${timerBits}</div>
    <button type="button" class="btn btn-ghost" id="balance">Balance teams</button>
    <button type="button" class="btn btn-gold" id="sheet-close" style="width:100%">Done</button></div>`;
}

function bindSheet() {
  if (!els.sheet) return;
  els.sheet.querySelectorAll("[data-tlen]").forEach((btn) => {
    btn.addEventListener("click", () => setTimer(parseInt(btn.getAttribute("data-tlen"), 10) || 0));
  });
  if ($("balance")) $("balance").addEventListener("click", () => balanceTeams());
  if ($("sheet-close")) $("sheet-close").addEventListener("click", () => { sheet = ""; lastHtml = ""; render(); });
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
    input.addEventListener("input", () => {
      clueDraft.w = input.value;
      if (clueNote) { clueNote = ""; const err = $("clue-err"); if (err) err.textContent = ""; }
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); input.blur(); } });
  }
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("claim-giver", () => claimGiver());
  on("balance", () => balanceTeams());
  on("gear", () => { sheet = "gear"; render(); });
  on("start", () => askStart());
  on("again", () => askStart());
  on("lobby", () => backToLobby());
  on("send-clue", () => sendClue());
  on("confirm-guess", () => { if (pick >= 0) confirmGuess(pick); });
  on("pass", () => confirmGuess(-1));
  on("rebalance", () => balanceTeams());
  on("skip-short", () => hostEndTurn());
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
