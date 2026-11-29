/* TV Trivia: host and player phones.
   Uses the same rooms/{CODE} records as Buzzer Room (players, scores,
   12-hour expiry) with game: "trivia" and a trivia node:

   rooms/{CODE}/trivia
     stage:    "lobby" | "round" | "intro" | "question" | "reveal" | "over"
     rnd, rtitle: round number and title shown on the round card
     paused:   true while the host has paused the game
     pack:     pack title shown on the TV
     total:    questions in this game
     n:        current question index (0-based)
     q, cat:   current question text (pushed when it is shown)
     answer:   only written when the host reveals it
     open:     buzzers open
     attempt:  bumps every time buzzing reopens; buzzes carry it
     pts:      points for a right answer
     out/{uid}: true for players who missed this question
     buzzes/{uid}: { at: server time, a: attempt, name }
     timer:    { status: "run" | "pause", endsAt, remainMs, len }
     result:   { uid, name, ok, pts, n } last call by the host
     mode:     "buzz" (buzzer race), "wedges" (category wheel) or "answer"
               (everyone answers every question on their phone)
     Answer on phone (mode "answer", and the final question of a wager game):
       ask:      "phone" while a question is answered on phones
       choices:  { 0..3: text } for multiple choice (no correct index until
                 the reveal writes ci); none for typed custom questions
       qAt:      server time the question opened (speed bonus)
       locked/{uid}: true once that player locked in (TV lights them up)
       results/{uid}: { ok, pts, p: pick, w: wager } written at the reveal
     Final wager:
       wager:    true when the host turned the final wager round on
       stage "wager": players bet 0..their score; wlocked/{uid} once locked
       final:    true on the final (wagered) question
     secret/{CODE}/a/{n}/{uid} and secret/{CODE}/w/{uid} hold answers and
       bets. Only the host can read them, so players can't copy each other.
     Category wheel only:
       stage "pick": turn picks a category, then the host pushes a question
       turn:     uid whose turn it is
       pick:     { uid, cat } written by the turn player's phone
       wedges/{uid}/{cat}: true for every category that player has won

   Room setup (TV first):
     tvId:   the TV that opened the room (tv.html creates it)
     hostId: the first phone to join, or whoever taps I'm hosting in the
             lobby. The host is also a player (players/{hostId}).
     trivia/start: server time the TV's Start button was pressed; the
             host phone, which holds the deck, sees it and starts.

   Answers live only on the host phone (localStorage deck) until revealed.
   Because the host also plays, the host phone hides the answer until
   someone else buzzes in (buzzer race) or while it is the host's own turn
   (category wheel). Once the host has seen an answer they sit that
   question out (trivia/out/{hostId}). If the host buzzes first, Right or
   Wrong reveals the answer on the TV so everyone can check.
   rooms/{CODE}/reactions/{uid}: { e: reaction id, at: server time } (one
     slot per player, rate limited by the rules; the TV floats them).
   players/{uid}/av: avatar color index picked on the phone.
   Rules: only the host can write trivia fields (the TV can only set up
   the lobby and ask to start); a player can only write their own buzz,
   once per attempt, while buzzers are open. */
import { db, auth, ensureUser, onUser, displayName } from "../../auth.js";
import {
  ref,
  get,
  set,
  update,
  remove,
  onValue,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-trivia";
const CUSTOM_KEY = "gn-trivia-custom";
const DECK_KEY = "gn-trivia-deck";
const PREFS_KEY = "gn-trivia-prefs";
const CUSTOM_ID = "custom";
const AV_KEY = "gn-trivia-av";
const ROUND_SIZE = 5;
const REACT_GAP = 1600;
const AVATARS = Array.isArray(window.TRIVIA_AVATARS) ? window.TRIVIA_AVATARS : [];
const REACTIONS = Array.isArray(window.TRIVIA_REACTIONS) ? window.TRIVIA_REACTIONS : [];

const $ = (id) => document.getElementById(id);
const els = {};
[
  "connect", "error", "gate", "host", "player", "join-host", "tv-tip", "h-buzz", "h-me", "claim-host", "join-form", "join-code", "join-name",
  "join-submit", "room-code", "tv-hint", "setup", "final", "final-winner", "lobby-players", "packs",
  "count", "pts", "start", "edit-custom", "custom", "custom-form", "custom-mode", "custom-q", "custom-a",
  "custom-save", "custom-cancel", "custom-list", "custom-done", "play", "q-meta", "h-question", "h-answer",
  "fair-time", "fair-presets", "fair-go", "fair-stop", "first-kicker", "h-first", "judge", "right", "wrong",
  "h-order", "advance", "reveal", "h-scores", "end", "end-confirm", "end-yes", "end-no", "host-leave",
  "p-meta", "p-question", "p-clock", "place", "gap", "buzz", "p-answer", "board", "player-leave",
  "mode", "mode-note", "buzz-opts", "custom-cat", "h-cats", "p-cats",
  "join-av", "p-reacts", "h-reacts", "remote", "pause", "skip",
  "wager-opt", "wager-row", "pts-opt", "wager-toggle", "h-results",
  "p-pad", "p-choices", "p-type", "p-type-input", "p-lock-note", "p-wager", "p-wager-range", "p-wager-num", "p-wager-max",
  "h-pad", "h-choices", "h-type", "h-type-input", "h-lock-note", "h-wager", "h-wager-range", "h-wager-num", "h-wager-max"
].forEach((id) => { els[id] = $(id); });

let uid = "";
let role = "";
let code = "";
let myName = "";
let room = null;
let unwatch = null;
let serverOffset = 0;
let offsetKnown = false;
let offsetResolve = null;
const offsetReady = new Promise((resolve) => { offsetResolve = resolve; });
let busy = false;
let buzzing = false;
let clock = 0;
let fairSeconds = 20;
let editIndex = -1;
let autoKey = "";
let expiredKey = "";
let lastBuzzKey = "";
const prefs = readJson(PREFS_KEY, {}) || {};
let packId = typeof prefs.pack === "string" ? prefs.pack : "movies";
let countPref = typeof prefs.count === "number" ? prefs.count : 20;
let ptsPref = typeof prefs.pts === "number" ? prefs.pts : 1;
let modePref = prefs.mode === "wedges" || prefs.mode === "answer" ? prefs.mode : "buzz";
let wagerPref = prefs.wager === true;
let pickKey2 = "";
let lockKey = "";
let sending = false;
let pickKey = "";
let startKey = 0;
let seenKey = "";
let avPref = (() => {
  const saved = Number(localStorage.getItem(AV_KEY));
  if (Number.isInteger(saved) && saved >= 0 && saved < AVATARS.length) return saved;
  const pick = new Uint32Array(1);
  crypto.getRandomValues(pick);
  return AVATARS.length ? pick[0] % AVATARS.length : 0;
})();
let lastReact = 0;
const CATS = Array.isArray(window.TRIVIA_CATEGORIES) ? window.TRIVIA_CATEGORIES : [];
const CAT_IDS = CATS.map((c) => c.id);
function catInfo(id) { return CATS.find((c) => c.id === id) || null; }

/* ---------- small helpers ---------- */

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}
function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
function setError(message) { setText(els.error, message || ""); }
function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function cleanName(value) {
  return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}
function showName(value) { return cleanName(value) || "Player"; }
function cleanText(value, max) {
  return String(value || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}
function serverNow() { return Date.now() + serverOffset; }
function isExpired(createdAt) {
  return offsetKnown && typeof createdAt === "number" && createdAt > 0 && createdAt < serverNow() - TWELVE_HOURS;
}
function randomCode() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 4; i += 1) out += letters[bytes[i] % 26];
  return out;
}
function friendlyError(error) {
  const c = error && error.code;
  if (c === "auth/network-request-failed") return "Couldn't reach the room. Check your connection.";
  if (c === "PERMISSION_DENIED" || /permission/i.test(String(error && error.message))) return "This room isn't allowing that.";
  return "Couldn't connect. Try again.";
}
function roomPath(rest) { return "rooms/" + code + (rest ? "/" + rest : ""); }
function savePrefs() { writeJson(PREFS_KEY, { pack: packId, count: countPref, pts: ptsPref, mode: modePref, wager: wagerPref }); }
function showCodeInUrl(value) {
  try {
    const url = new URL(location.href);
    if (value) url.searchParams.set("room", value);
    else url.searchParams.delete("room");
    url.searchParams.delete("name");
    const qs = url.searchParams.toString();
    history.replaceState(null, "", url.pathname + (qs ? "?" + qs : "") + url.hash);
  } catch (e) {}
}
function tvUrl() {
  return new URL("../../tv.html?room=" + code, location.href).href;
}

/* ---------- packs and custom questions ---------- */

function builtInPacks() { return Array.isArray(window.TRIVIA_PACKS) ? window.TRIVIA_PACKS : []; }
function readCustom() {
  const list = readJson(CUSTOM_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && typeof item.q === "string" && item.q && typeof item.a === "string" && item.a)
    .map((item) => ({ q: cleanText(item.q, 300), a: cleanText(item.a, 200), cat: CAT_IDS.indexOf(item.cat) !== -1 ? item.cat : "wild" }));
}
function writeCustom(list) { writeJson(CUSTOM_KEY, list.slice(0, 200)); }
function allPacks() {
  const list = builtInPacks().map((pack) => ({
    id: pack.id,
    title: pack.title,
    items: pack.items.map((row) => ({ q: row[0], a: row[1], cat: row[2] || "wild", wrong: Array.isArray(row[3]) ? row[3].slice(0, 3) : null })),
    shuffle: true
  }));
  const mine = readCustom();
  list.push({ id: CUSTOM_ID, title: "My questions", items: mine, shuffle: false });
  return list;
}
function lobbyPackTitle() { return modePref === "wedges" ? "Category wheel" : findPack(packId).title; }

function findPack(id) {
  const list = allPacks();
  return list.find((pack) => pack.id === id) || list[0];
}
function shuffled(items) {
  const out = items.slice();
  const rand = new Uint32Array(out.length || 1);
  crypto.getRandomValues(rand);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rand[i] % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}
function readDeck() {
  const deck = readJson(DECK_KEY, null);
  if (!deck || deck.code !== code || !Array.isArray(deck.items)) return null;
  return deck;
}

/* ---------- room data helpers ---------- */

function trivia() { return (room && room.trivia) || {}; }
function playerRows(byScore) {
  const players = (room && room.players) || {};
  const rows = Object.keys(players).map((pid) => {
    const row = players[pid] || {};
    return {
      pid: pid,
      name: showName(row.name),
      score: typeof row.score === "number" ? row.score : 0,
      joined: typeof row.joined === "number" ? row.joined : 0,
      av: typeof row.av === "number" ? row.av : -1
    };
  });
  rows.sort((a, b) => (byScore ? (b.score - a.score) : 0) || (a.joined - b.joined) || (a.name < b.name ? -1 : 1));
  return rows;
}
function buzzRows() {
  const t = trivia();
  const buzzes = t.buzzes || {};
  const rows = [];
  Object.keys(buzzes).forEach((pid) => {
    const row = buzzes[pid];
    if (!row || typeof row.at !== "number" || row.a !== t.attempt) return;
    rows.push({ pid: pid, name: showName(row.name), at: row.at });
  });
  rows.sort((a, b) => (a.at - b.at) || (a.pid < b.pid ? -1 : 1));
  return rows.map((row, i) => ({ pid: row.pid, name: row.name, at: row.at, place: i + 1, gap: row.at - rows[0].at }));
}
function timerLeft(timer) {
  if (!timer) return null;
  if (timer.status === "run" && typeof timer.endsAt === "number") return Math.max(0, timer.endsAt - serverNow());
  if (timer.status === "pause" && typeof timer.remainMs === "number") return Math.max(0, timer.remainMs);
  return null;
}
function formatClock(ms) {
  const sec = Math.ceil(ms / 1000);
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
function winnerLine(rows) {
  if (!rows.length) return "No players";
  const top = rows[0].score;
  const winners = rows.filter((row) => row.score === top);
  if (winners.length > 1) return "Tie: " + winners.map((row) => row.name).join(" & ");
  return winners[0].name + " wins";
}

/* ---------- screens ---------- */

function showOnly(which) {
  els.gate.hidden = which !== "gate";
  els.host.hidden = which !== "host";
  els.player.hidden = which !== "player";
}

function showGate(message) {
  stopClock();
  if (unwatch) unwatch();
  unwatch = null;
  role = "";
  code = "";
  room = null;
  showOnly("gate");
  document.title = "TV Trivia · Game Night";
  if (!els["join-name"].value) els["join-name"].value = displayName() || "";
  els["tv-tip"].innerHTML = "On the TV's web browser, open <b>" + esc(tvUrl().replace(/^https?:\/\//, "").replace(/\?.*$/, "")) +
    "</b>. It shows a room code and a QR code to scan.";
  setError(message || "");
  setGateBusy(false);
}

function setGateBusy(on) {
  els["join-submit"].disabled = on || !uid;
}

function watchRoom() {
  if (unwatch) unwatch();
  const watching = code;
  unwatch = onValue(ref(db, roomPath()), (snap) => {
    if (watching !== code) return;
    if (!snap.exists()) {
      dropRoom("That room is gone.");
      return;
    }
    room = snap.val() || {};
    if (isExpired(room.createdAt)) {
      dropRoom("That room has expired.");
      return;
    }
    showRole();
    render();
    if (role === "host") hostAuto();
  }, () => setError("Lost the room connection. Check your connection."));
  startClock();
}

function dropRoom(message) {
  localStorage.removeItem(PLAYER_KEY);
  showCodeInUrl("");
  showGate(message);
}

/* ---------- roles ---------- */

function hostPlays() { return !!(room && room.players && room.players[uid]); }

/* Everyone joins as a player; the phone whose uid is hostId also gets the
   host controls. Re-checked on every room update, so a hand-off in the
   lobby (I'm hosting) switches both phones. */
function showRole() {
  const next = room && room.hostId === uid ? "host" : "player";
  if (next === role) return;
  role = next;
  if (role === "host") {
    setText(els["room-code"], code);
    setText(els["tv-hint"], "You're hosting and playing. Pick the mode and pack, then tap Start here or on the TV.");
    els.setup.hidden = false;
    els.custom.hidden = true;
    showOnly("host");
    renderSetupControls();
    if ((trivia().stage || "lobby") === "lobby") {
      hostUpdate({ "trivia/mode": modePref, "trivia/pack": lobbyPackTitle(), "trivia/pts": ptsPref, "trivia/wager": wagerPref && modePref !== "wedges" });
    }
  } else {
    showOnly("player");
  }
}

async function claimHost() {
  if (!code) return;
  syncUid();
  try {
    await set(ref(db, roomPath("hostId")), uid);
    setError("");
  } catch (e) {
    setError("Someone is already hosting, and the game has started.");
  }
}

async function leaveRoom() {
  const was = code;
  const wasHost = role === "host";
  localStorage.removeItem(PLAYER_KEY);
  showCodeInUrl("");
  showGate("");
  if (!was) return;
  try {
    if (wasHost) await remove(ref(db, "rooms/" + was + "/hostId"));
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
}

/* ---------- player: join ---------- */

async function joinRoom(value, name, wantHost) {
  syncUid();
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) {
    setError("No room with that code.");
    return false;
  }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) {
    setError("That room has expired. Ask for a new code.");
    return false;
  }
  if (data.game !== "trivia") {
    location.replace(new URL("../room/index.html?room=" + value + "&name=" + encodeURIComponent(name), location.href).href);
    return true;
  }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  await set(mineRef, {
    name: name,
    score: previous && typeof previous.score === "number" ? previous.score : 0,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
    av: avPref
  });
  /* First phone in hosts. I'm hosting takes over in the lobby; the rules
     refuse a takeover once the game has started. */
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
  role = "";
  code = value;
  myName = name;
  room = Object.assign({}, data, { hostId: hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name: name }));
  showCodeInUrl(value);
  showRole();
  document.title = name + " · " + value;
  setError(note);
  watchRoom();
  return true;
}

async function onJoin(event) {
  event.preventDefault();
  if (!uid) return;
  const value = normalizeCode(els["join-code"].value);
  const name = cleanName(els["join-name"].value);
  els["join-code"].value = value;
  if (value.length !== 4) { setError("Enter the 4-letter room code."); return; }
  if (!name) { setError("Add a name."); return; }
  setGateBusy(true);
  setText(els["join-submit"], "Joining…");
  try {
    await joinRoom(value, name, els["join-host"].checked);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    setText(els["join-submit"], "Join");
    setGateBusy(false);
  }
}

/* ---------- host: game flow ---------- */

async function hostUpdate(patch) {
  try {
    await update(ref(db, roomPath()), patch);
    return true;
  } catch (e) {
    setError(friendlyError(e));
    return false;
  }
}

function questionPatch(deck, n, final) {
  const item = deck.items[n];
  const t = trivia();
  const phone = t.mode === "answer" || !!final;
  const extra = {
    "trivia/ask": phone ? "phone" : null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/qAt": phone ? serverTimestamp() : null,
    "trivia/locked": null,
    "trivia/results": null,
    "trivia/wlocked": null,
    "trivia/final": final ? true : null
  };
  if (phone && Array.isArray(item.wrong) && item.wrong.length === 3) {
    const choices = shuffled([item.a].concat(item.wrong));
    extra["trivia/choices"] = { 0: choices[0], 1: choices[1], 2: choices[2], 3: choices[3] };
    deck.shown = { n: n, choices: choices, ci: choices.indexOf(item.a) };
  } else {
    deck.shown = null;
  }
  writeJson(DECK_KEY, deck);
  return Object.assign(extra, {
    "trivia/stage": "question",
    "trivia/n": n,
    "trivia/q": item.q,
    "trivia/cat": item.cat || null,
    "trivia/answer": null,
    "trivia/open": true,
    "trivia/attempt": (typeof t.attempt === "number" ? t.attempt : 0) + 1,
    "trivia/out": null,
    "trivia/buzzes": null,
    "trivia/result": null,
    "trivia/timer": null,
    "trivia/paused": null
  });
}

/* Final wager: before the last question everyone bets 0..their score. */
function wagerDue(deck, n) {
  const t = trivia();
  return !!t.wager && t.mode !== "wedges" && n === deck.items.length - 1;
}

function wagerPatch(deck, n) {
  const t = trivia();
  return {
    "trivia/stage": "wager",
    "trivia/n": n,
    "trivia/q": null,
    "trivia/cat": deck.items[n].cat || null,
    "trivia/answer": null,
    "trivia/open": false,
    "trivia/attempt": (typeof t.attempt === "number" ? t.attempt : 0) + 1,
    "trivia/out": null,
    "trivia/buzzes": null,
    "trivia/result": null,
    "trivia/results": null,
    "trivia/timer": null,
    "trivia/paused": null,
    "trivia/locked": null,
    "trivia/wlocked": null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/ask": null,
    "trivia/final": null,
    "trivia/qAt": null
  };
}

/* Questions come in rounds: the deck is grouped by category and cut into
   rounds of up to ROUND_SIZE. Each round opens with a card on the TV. */
function buildRounds(items) {
  const groups = [];
  const byCat = {};
  items.forEach((item) => {
    const key = item.cat || "wild";
    if (!byCat[key]) {
      byCat[key] = [];
      groups.push(key);
    }
    byCat[key].push(item);
  });
  /* Categories with only a question or two share a Mixed Bag round. */
  const mixed = [];
  const chunks = [];
  groups.forEach((key) => {
    const list = byCat[key];
    if (list.length < 3 && groups.length > 1) {
      mixed.push.apply(mixed, list);
      return;
    }
    chunks.push({ title: (catInfo(key) || { name: "Wild Card" }).name, list: list });
  });
  if (mixed.length) chunks.push({ title: "Mixed Bag", list: mixed });
  const out = [];
  const titles = [];
  chunks.forEach((chunk) => {
    for (let i = 0; i < chunk.list.length; i += ROUND_SIZE) {
      const r = titles.length;
      titles.push(chunk.title);
      chunk.list.slice(i, i + ROUND_SIZE).forEach((item) => out.push(Object.assign({}, item, { r: r })));
    }
  });
  return { items: out, rounds: titles };
}

function roundPatch(deck, n) {
  const r = deck.items[n].r;
  const t = trivia();
  return {
    "trivia/stage": "round",
    "trivia/n": n,
    "trivia/rnd": r + 1,
    "trivia/rtitle": cleanText(deck.rounds[r] || deck.pack || "Trivia", 40),
    "trivia/q": null,
    "trivia/cat": null,
    "trivia/answer": null,
    "trivia/open": false,
    "trivia/attempt": (typeof t.attempt === "number" ? t.attempt : 0) + 1,
    "trivia/out": null,
    "trivia/buzzes": null,
    "trivia/result": null,
    "trivia/timer": null,
    "trivia/paused": null,
    "trivia/results": null,
    "trivia/locked": null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/ask": null,
    "trivia/qAt": null
  };
}

/* What comes after question n-1: a round card at a round boundary, the
   next question, or null when the deck is done. */
function nextPatch(deck, n) {
  if (n >= deck.items.length) return null;
  if (wagerDue(deck, n)) return wagerPatch(deck, n);
  const item = deck.items[n];
  const prev = n > 0 ? deck.items[n - 1] : null;
  if (Array.isArray(deck.rounds) && typeof item.r === "number" && (!prev || prev.r !== item.r)) return roundPatch(deck, n);
  return questionPatch(deck, n);
}

function wedgeCount(pid) {
  const mine = (trivia().wedges || {})[pid] || {};
  return CAT_IDS.filter((id) => mine[id] === true).length;
}

function wedgeWinner() {
  return playerRows(false).find((row) => wedgeCount(row.pid) >= CAT_IDS.length) || null;
}

function nextTurn(current) {
  const order = playerRows(false);
  if (!order.length) return "";
  const at = order.findIndex((row) => row.pid === current);
  return order[(at + 1) % order.length].pid;
}

async function startWedges() {
  const order = playerRows(false);
  if (!order.length) {
    setError("Wait for at least one player to join.");
    return;
  }
  const byCat = {};
  CAT_IDS.forEach((id) => { byCat[id] = []; });
  allPacks().forEach((pack) => pack.items.forEach((item) => {
    const cat = CAT_IDS.indexOf(item.cat) !== -1 ? item.cat : "wild";
    byCat[cat].push(item);
  }));
  CAT_IDS.forEach((id) => { byCat[id] = shuffled(byCat[id]); });
  writeJson(DECK_KEY, { code: code, mode: "wedges", pack: "Category wheel", byCat: byCat, pos: {}, current: null, items: [] });
  const patch = {
    trivia: {
      mode: "wedges",
      stage: "pick",
      pack: "Category wheel",
      total: 0,
      n: 0,
      attempt: (typeof trivia().attempt === "number" ? trivia().attempt : 0) + 1,
      open: false,
      pts: 1,
      turn: order[0].pid
    }
  };
  order.forEach((row) => { patch["players/" + row.pid + "/score"] = 0; });
  setError("");
  await hostUpdate(patch);
}

async function pushCategory(cat) {
  const t = trivia();
  const deck = readDeck();
  if (!deck || deck.mode !== "wedges" || t.stage !== "pick" || CAT_IDS.indexOf(cat) === -1) return;
  const list = deck.byCat[cat] || [];
  if (!list.length) {
    setError("No " + catInfo(cat).name + " questions. Pick another.");
    return;
  }
  const pos = deck.pos[cat] || 0;
  const item = list[pos % list.length];
  deck.pos[cat] = pos + 1;
  deck.current = item;
  writeJson(DECK_KEY, deck);
  const asked = (typeof t.total === "number" ? t.total : 0) + 1;
  await hostUpdate({
    "trivia/stage": "question",
    "trivia/cat": cat,
    "trivia/q": item.q,
    "trivia/n": asked - 1,
    "trivia/total": asked,
    "trivia/answer": null,
    "trivia/result": null,
    "trivia/timer": null,
    "trivia/pick": null,
    "trivia/open": false
  });
}

async function startGame() {
  if (modePref === "wedges") {
    await startWedges();
    return;
  }
  const pack = findPack(packId);
  if (!pack.items.length) {
    setError(pack.id === CUSTOM_ID ? "Add a question to My questions first." : "That pack is empty.");
    return;
  }
  let items = pack.shuffle ? shuffled(pack.items) : pack.items.slice();
  if (countPref > 0) items = items.slice(0, countPref);
  const built = buildRounds(items);
  const deck = { code: code, pack: pack.title, items: built.items, rounds: built.rounds };
  writeJson(DECK_KEY, deck);
  try { await remove(ref(db, "secret/" + code)); } catch (e) {}
  const patch = {
    trivia: {
      mode: modePref === "answer" ? "answer" : "buzz",
      wager: wagerPref,
      stage: "round",
      rnd: 1,
      rtitle: cleanText(built.rounds[0] || pack.title, 40),
      pack: pack.title,
      total: built.items.length,
      n: 0,
      attempt: (typeof trivia().attempt === "number" ? trivia().attempt : 0) + 1,
      open: false,
      pts: ptsPref
    }
  };
  playerRows(false).forEach((row) => { patch["players/" + row.pid + "/score"] = 0; });
  setError("");
  await hostUpdate(patch);
}

async function advance() {
  const t = trivia();
  const deck = readDeck();
  if (!deck) {
    setError("This phone lost the question list. Start a new game.");
    return;
  }
  if (t.mode === "wedges") {
    if (t.stage !== "reveal") return;
    if (wedgeWinner()) {
      await endGame();
      return;
    }
    await hostUpdate({
      "trivia/stage": "pick",
      "trivia/turn": nextTurn(t.turn),
      "trivia/q": null,
      "trivia/cat": null,
      "trivia/answer": null,
      "trivia/result": null,
      "trivia/timer": null,
      "trivia/pick": null,
      "trivia/paused": null
    });
    return;
  }
  if (t.stage === "intro") {
    await hostUpdate(questionPatch(deck, 0));
    return;
  }
  if (t.stage === "round") {
    const at = typeof t.n === "number" ? t.n : 0;
    if (at < deck.items.length) await hostUpdate(wagerDue(deck, at) ? wagerPatch(deck, at) : questionPatch(deck, at));
    return;
  }
  if (t.stage === "wager") {
    const at = typeof t.n === "number" ? t.n : 0;
    if (at < deck.items.length) await hostUpdate(questionPatch(deck, at, true));
    return;
  }
  if (t.stage === "reveal") {
    const patch = nextPatch(deck, (typeof t.n === "number" ? t.n : 0) + 1);
    if (!patch) await endGame();
    else await hostUpdate(patch);
  }
}

/* ---------- host remote: skip, pause ---------- */

async function skip() {
  if (busy) return;
  const t = trivia();
  if (t.mode === "wedges") {
    if (t.stage !== "pick" && t.stage !== "question") return;
    await hostUpdate({
      "trivia/stage": "pick",
      "trivia/turn": nextTurn(t.turn),
      "trivia/q": null,
      "trivia/cat": null,
      "trivia/answer": null,
      "trivia/result": null,
      "trivia/timer": null,
      "trivia/pick": null,
      "trivia/paused": null
    });
    return;
  }
  if (t.stage !== "question") return;
  const deck = readDeck();
  if (!deck) {
    setError("This phone lost the question list. Start a new game.");
    return;
  }
  const patch = nextPatch(deck, (typeof t.n === "number" ? t.n : 0) + 1);
  if (!patch) await endGame();
  else await hostUpdate(patch);
}

async function togglePause() {
  const t = trivia();
  if (t.stage !== "question") return;
  if (!t.paused) {
    const patch = { "trivia/paused": true, "trivia/open": false };
    const left = timerLeft(t.timer);
    if (t.timer && t.timer.status === "run" && left !== null) {
      patch["trivia/timer"] = { status: "pause", remainMs: Math.round(Math.max(0, left)), len: t.timer.len || Math.round(left) };
    }
    await hostUpdate(patch);
    return;
  }
  await offsetReady;
  const patch = { "trivia/paused": null };
  const reopen = t.ask === "phone"
    ? playerRows(false).some((row) => !(t.locked || {})[row.pid]) && timerLeft(t.timer) !== 0
    : t.mode !== "wedges" && !buzzRows().length && playerRows(false).some((row) => !(t.out || {})[row.pid]);
  if (reopen) patch["trivia/open"] = true;
  const timer = t.timer;
  if ((reopen || t.mode === "wedges") && timer && timer.status === "pause" && timer.remainMs > 0) {
    patch["trivia/timer"] = { status: "run", endsAt: Math.round(serverNow() + timer.remainMs), remainMs: timer.remainMs, len: timer.len || timer.remainMs };
  }
  await hostUpdate(patch);
}

/* ---------- reactions ---------- */

async function sendReaction(id) {
  if (!REACTIONS.some((r) => r.id === id) || !code || !(room && room.players && room.players[uid])) return;
  const now = Date.now();
  if (now - lastReact < REACT_GAP) return;
  lastReact = now;
  syncUid();
  document.querySelectorAll("[data-react]").forEach((btn) => { btn.disabled = true; });
  setTimeout(() => { document.querySelectorAll("[data-react]").forEach((btn) => { btn.disabled = false; }); }, REACT_GAP);
  try {
    await set(ref(db, roomPath("reactions/" + uid)), { e: id, at: serverTimestamp() });
  } catch (e) {
    /* Too fast for the rules; the next tap will land. */
  }
}

function reactionsHtml() {
  return REACTIONS.map((r) => '<button type="button" class="t-react" data-react="' + esc(r.id) + '" aria-label="' + esc(r.label) + '">' + r.emoji + "</button>").join("");
}

function avatarPickerHtml() {
  return AVATARS.map((color, i) => '<button type="button" role="radio" class="t-av" data-av="' + i + '" style="background:' + color +
    '" aria-checked="' + (i === avPref) + '" aria-label="Color ' + (i + 1) + '"></button>').join("");
}

function currentAnswer() {
  const deck = readDeck();
  const t = trivia();
  if (deck && deck.mode === "wedges") return deck.current ? deck.current.a : "";
  const item = deck && deck.items[t.n];
  return item ? item.a : "";
}

/* ---------- Answer on phone: scoring ---------- */

function normAnswer(value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\b(the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
}

function editDistance(a, b) {
  if (a === b) return 0;
  let prev = [];
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/* Simple, forgiving match for typed answers: ignores case, accents,
   punctuation and "the/a/an"; allows a typo or two; accepts the key word
   of a longer answer ("Spielberg" for "Steven Spielberg"). The host can
   still flip any call. */
function typedMatches(typed, answer) {
  const a = normAnswer(answer);
  const b = normAnswer(typed);
  if (!a || !b) return false;
  if (a === b) return true;
  const slackOf = (word) => (word.length <= 4 ? 0 : word.length <= 8 ? 1 : 2);
  const slack = slackOf(a);
  if (editDistance(a, b) <= slack) return true;
  if (b.length >= 4 && b.length >= a.length / 3 && b.indexOf(" ") === -1 &&
      a.split(" ").some((word) => word.length >= 4 && editDistance(word, b) <= slackOf(word))) return true;
  const paren = normAnswer(String(answer).replace(/\(.*?\)/g, ""));
  return !!paren && paren !== a && editDistance(paren, b) <= slack;
}

const BASE_PTS = 100;
const SPEED_PTS = 50;

async function revealPhone() {
  if (busy) return;
  const t = trivia();
  const deck = readDeck();
  if (!deck || t.ask !== "phone") return;
  busy = true;
  try {
    const n = typeof t.n === "number" ? t.n : 0;
    const item = deck.items[n] || {};
    const shown = deck.shown && deck.shown.n === n ? deck.shown : null;
    const answers = (await get(ref(db, "secret/" + code + "/a/" + n))).val() || {};
    const wagers = t.final ? ((await get(ref(db, "secret/" + code + "/w"))).val() || {}) : {};
    const windowMs = (t.timer && t.timer.len) || fairSeconds * 1000;
    const qAt = typeof t.qAt === "number" ? t.qAt : 0;
    const patch = {
      "trivia/stage": "reveal",
      "trivia/answer": item.a || "—",
      "trivia/open": false,
      "trivia/timer": null,
      "trivia/paused": null
    };
    const results = {};
    if (shown) patch["trivia/ci"] = shown.ci;
    playerRows(false).forEach((row) => {
      const mine = answers[row.pid];
      let ok = false;
      let pick = null;
      if (mine && typeof mine.c === "number" && shown) {
        pick = mine.c;
        ok = mine.c === shown.ci;
      } else if (mine && typeof mine.t === "string") {
        pick = mine.t.slice(0, 60);
        ok = typedMatches(mine.t, item.a);
      }
      let pts = 0;
      const out = { ok: ok, pts: 0 };
      if (t.final) {
        const bet = wagers[row.pid] && typeof wagers[row.pid].w === "number" ? Math.max(0, Math.min(wagers[row.pid].w, row.score)) : 0;
        pts = ok ? bet : -bet;
        out.w = bet;
      } else if (ok) {
        const elapsed = mine && typeof mine.at === "number" && qAt ? Math.max(0, mine.at - qAt) : windowMs;
        pts = BASE_PTS + Math.round(SPEED_PTS * Math.max(0, 1 - elapsed / windowMs));
      }
      out.pts = pts;
      if (pick !== null) out.p = pick;
      results[row.pid] = out;
      if (pts) patch["players/" + row.pid + "/score"] = row.score + pts;
    });
    patch["trivia/results"] = results;
    await hostUpdate(patch);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    busy = false;
  }
}

/* Host override: flip a right/wrong call after the reveal. */
async function flipResult(pid) {
  const t = trivia();
  const r = t.results && t.results[pid];
  const player = room.players && room.players[pid];
  if (t.stage !== "reveal" || !r || !player) return;
  const ok = !r.ok;
  const pts = t.final ? (ok ? (r.w || 0) : -(r.w || 0)) : (ok ? BASE_PTS : 0);
  const next = { ok: ok, pts: pts };
  if (typeof r.p !== "undefined") next.p = r.p;
  if (typeof r.w === "number") next.w = r.w;
  const score = typeof player.score === "number" ? player.score : 0;
  await hostUpdate({
    ["trivia/results/" + pid]: next,
    ["players/" + pid + "/score"]: score + pts - (r.pts || 0)
  });
}

/* ---------- Answer on phone: players ---------- */

async function submitAnswer(payload) {
  const t = trivia();
  syncUid();
  if (sending || t.ask !== "phone" || t.stage !== "question" || !t.open || t.paused || (t.locked || {})[uid]) return;
  const n = typeof t.n === "number" ? t.n : 0;
  sending = true;
  pickKey2 = n + ":" + t.attempt + ":" + JSON.stringify(payload);
  render();
  try {
    await update(ref(db), {
      ["secret/" + code + "/a/" + n + "/" + uid]: Object.assign({}, payload, { at: serverTimestamp() }),
      ["rooms/" + code + "/trivia/locked/" + uid]: true
    });
    buzzFeedback();
  } catch (e) {
    pickKey2 = "";
    setError("Couldn't lock that in. Answers may have closed.");
  } finally {
    sending = false;
    render();
  }
}

async function submitWager(amount) {
  const t = trivia();
  syncUid();
  const me = room.players && room.players[uid];
  const max = me && typeof me.score === "number" ? Math.max(0, me.score) : 0;
  const w = Math.max(0, Math.min(max, Math.round(Number(amount) || 0)));
  if (sending || t.stage !== "wager" || (t.wlocked || {})[uid]) return;
  sending = true;
  try {
    await update(ref(db), {
      ["secret/" + code + "/w/" + uid]: { w: w, at: serverTimestamp() },
      ["rooms/" + code + "/trivia/wlocked/" + uid]: true
    });
    lockKey = "w:" + t.attempt + ":" + w;
  } catch (e) {
    setError("Couldn't lock that bet.");
  } finally {
    sending = false;
    render();
  }
}

function myPickLabel(t) {
  if (!pickKey2) return "";
  const parts = pickKey2.split(":");
  if (parts[0] + ":" + parts[1] !== t.n + ":" + t.attempt) return "";
  try {
    const p = JSON.parse(parts.slice(2).join(":"));
    if (typeof p.c === "number") return "ABCD"[p.c] + ". " + ((t.choices || {})[p.c] || "");
    return p.t || "";
  } catch (e) { return ""; }
}

/* One pad per section (p- for players, h- for the host, who plays too). */
function paintPad(prefix, t, stage) {
  const pad = els[prefix + "-pad"];
  const me = room && room.players && room.players[uid];
  const inGame = !!me;
  const phoneQ = t.ask === "phone" && stage === "question" && inGame;
  const wagerQ = stage === "wager" && inGame;
  pad.hidden = !(phoneQ || wagerQ);
  els[prefix + "-choices"].hidden = true;
  els[prefix + "-type"].hidden = true;
  els[prefix + "-wager"].hidden = true;
  const note = els[prefix + "-lock-note"];
  if (!phoneQ && !wagerQ) return;
  if (wagerQ) {
    const locked = !!(t.wlocked || {})[uid];
    const max = Math.max(0, typeof me.score === "number" ? me.score : 0);
    els[prefix + "-wager"].hidden = locked;
    if (!locked) {
      const range = els[prefix + "-wager-range"];
      const num = els[prefix + "-wager-num"];
      if (range.max !== String(max)) {
        range.max = String(max);
        num.max = String(max);
        range.value = String(Math.min(Number(range.value) || 0, max));
        num.value = range.value;
      }
      setText(els[prefix + "-wager-max"], "0 to " + max);
    }
    const bet = lockKey.indexOf("w:" + t.attempt + ":") === 0 ? lockKey.split(":")[2] : "";
    setText(note, locked ? "Bet locked" + (bet ? ": " + bet : "") + ". Watch the TV." : max ? "Bet secretly. Right adds it, wrong takes it away." : "You have 0 points, so your bet is 0. Lock it in.");
    return;
  }
  const locked = !!(t.locked || {})[uid];
  const busyNow = sending && pickKey2;
  if (locked || busyNow) {
    const label = myPickLabel(t);
    setText(note, (busyNow && !locked ? "Locking in…" : "Locked in") + (label ? ": " + label : "") + ". Watch the TV.");
    return;
  }
  if (!t.open || t.paused) {
    setText(note, t.paused ? "Paused." : "Answers are closed.");
    return;
  }
  setText(note, t.final ? "Final question. Answer on your phone." : "Answer on your phone. Faster right answers score more.");
  if (t.choices) {
    const list = els[prefix + "-choices"];
    const html = [0, 1, 2, 3].map((i) => typeof t.choices[i] === "string"
      ? '<button type="button" class="t-choice" data-choice="' + i + '"><span class="t-choice-letter">' + "ABCD"[i] + "</span>" + esc(t.choices[i]) + "</button>"
      : "").join("");
    if (list.getAttribute("data-html") !== html) {
      list.innerHTML = html;
      list.setAttribute("data-html", html);
    }
    list.hidden = false;
  } else {
    els[prefix + "-type"].hidden = false;
  }
}

async function reveal(result) {
  const patch = {
    "trivia/stage": "reveal",
    "trivia/answer": currentAnswer() || "—",
    "trivia/open": false,
    "trivia/timer": null,
    "trivia/result": result || null,
    "trivia/paused": null
  };
  await hostUpdate(patch);
}

async function judge(ok) {
  if (busy) return;
  const t = trivia();
  if (t.mode === "wedges") {
    await judgeWedge(ok);
    return;
  }
  const first = buzzRows()[0];
  if (t.stage !== "question" || !first) return;
  busy = true;
  try {
    const n = typeof t.n === "number" ? t.n : 0;
    const pts = typeof t.pts === "number" ? t.pts : 1;
    if (ok) {
      const player = room.players && room.players[first.pid];
      const score = player && typeof player.score === "number" ? player.score : 0;
      await hostUpdate({
        ["players/" + first.pid + "/score"]: score + pts,
        "trivia/stage": "reveal",
        "trivia/answer": currentAnswer() || "—",
        "trivia/open": false,
        "trivia/timer": null,
        "trivia/result": { uid: first.pid, name: first.name, ok: true, pts: pts, n: n },
        "trivia/paused": null
      });
      return;
    }
    if (first.pid === uid) {
      /* The host never saw the answer; revealing it lets the room check. */
      await reveal({ uid: first.pid, name: first.name, ok: false, pts: 0, n: n });
      return;
    }
    const out = Object.assign({}, t.out || {});
    out[first.pid] = true;
    const left = playerRows(false).filter((row) => !out[row.pid]).length;
    const patch = {
      ["trivia/out/" + first.pid]: true,
      "trivia/attempt": (t.attempt || 0) + 1,
      "trivia/buzzes": null,
      "trivia/open": left > 0 && !t.paused,
      "trivia/result": { uid: first.pid, name: first.name, ok: false, pts: 0, n: n }
    };
    const timer = t.timer;
    if (left > 0 && !t.paused && timer && timer.status === "pause" && timer.remainMs > 0) {
      patch["trivia/timer"] = { status: "run", endsAt: Math.round(serverNow() + timer.remainMs), remainMs: timer.remainMs, len: timer.len || timer.remainMs };
    }
    await hostUpdate(patch);
  } finally {
    busy = false;
  }
}

async function judgeWedge(ok) {
  const t = trivia();
  const pid = t.turn;
  if (t.stage !== "question" || !pid || busy) return;
  busy = true;
  try {
    const name = showName(room.players && room.players[pid] && room.players[pid].name);
    const n = typeof t.n === "number" ? t.n : 0;
    const had = ((t.wedges || {})[pid] || {})[t.cat] === true;
    const patch = {
      "trivia/stage": "reveal",
      "trivia/answer": currentAnswer() || "—",
      "trivia/timer": null,
      "trivia/result": { uid: pid, name: name, ok: !!ok, pts: ok && !had ? 1 : 0, n: n },
      "trivia/paused": null
    };
    if (ok && CAT_IDS.indexOf(t.cat) !== -1) {
      patch["trivia/wedges/" + pid + "/" + t.cat] = true;
      patch["players/" + pid + "/score"] = wedgeCount(pid) + (had ? 0 : 1);
    }
    await hostUpdate(patch);
  } finally {
    busy = false;
  }
}

async function endGame() {
  els["end-confirm"].hidden = true;
  await hostUpdate({
    "trivia/stage": "over",
    "trivia/open": false,
    "trivia/timer": null,
    "trivia/buzzes": null,
    "trivia/paused": null
  });
  remove(ref(db, "secret/" + code)).catch(() => {});
}

async function backToLobby() {
  await hostUpdate({
    trivia: { mode: modePref, stage: "lobby", n: 0, attempt: (trivia().attempt || 0) + 1, open: false, pts: ptsPref, pack: lobbyPackTitle() }
  });
}

async function timerGo() {
  const t = trivia();
  if (t.stage !== "question" || t.paused) return;
  await offsetReady;
  let ms = fairSeconds * 1000;
  if (t.timer && t.timer.status === "pause" && t.timer.remainMs > 0) ms = t.timer.remainMs;
  const patch = {
    "trivia/timer": { status: "run", endsAt: Math.round(serverNow() + ms), remainMs: ms, len: fairSeconds * 1000 }
  };
  if (t.ask === "phone" ? playerRows(false).some((row) => !(t.locked || {})[row.pid]) : (!buzzRows().length && playerRows(false).some((row) => !(t.out || {})[row.pid]))) patch["trivia/open"] = true;
  await hostUpdate(patch);
}

async function timerStop() {
  const t = trivia();
  const left = timerLeft(t.timer);
  if (left === null) return;
  await hostUpdate({ "trivia/timer": { status: "pause", remainMs: Math.round(left), len: (t.timer && t.timer.len) || fairSeconds * 1000 } });
}

/* Host-side automation: the first buzz closes buzzing and pauses the clock;
   when the clock runs out, buzzing closes. Keyed so each fires once. */
function hostSeesAnswer(t) {
  if (!hostPlays()) return true;
  if (t.stage !== "question") return true;
  if (t.ask === "phone") return !t.open || !!(t.locked || {})[uid];
  if (t.mode === "wedges") return t.turn !== uid;
  if ((t.out || {})[uid]) return true;
  const first = buzzRows()[0];
  return !!(first && first.pid !== uid);
}

function hostAuto() {
  const t = trivia();
  const stage = t.stage || "lobby";
  if ((stage === "lobby" || stage === "over") && typeof t.start === "number" && t.start !== startKey) {
    startKey = t.start;
    startGame();
    return;
  }
  /* Buzzer race: once the host can see the answer, they sit the question out. */
  if (t.ask === "phone") {
    if (stage === "question" && t.open) {
      const rows = playerRows(false);
      if (rows.length && rows.every((row) => (t.locked || {})[row.pid])) {
        const key = "locked:" + t.n + ":" + t.attempt;
        if (autoKey !== key) {
          autoKey = key;
          const patch = { "trivia/open": false };
          const left = timerLeft(t.timer);
          if (t.timer && t.timer.status === "run" && left !== null) patch["trivia/timer"] = { status: "pause", remainMs: Math.round(left), len: t.timer.len || Math.round(left) };
          hostUpdate(patch);
        }
      }
    }
    return;
  }
  if (t.mode !== "wedges" && stage === "question" && hostPlays() && !(t.out || {})[uid] && hostSeesAnswer(t)) {
    const key = t.n + ":" + t.attempt;
    if (seenKey !== key) {
      seenKey = key;
      hostUpdate({ ["trivia/out/" + uid]: true });
    }
  }
  if (t.mode === "wedges") {
    if (t.stage === "pick" && t.pick && CAT_IDS.indexOf(t.pick.cat) !== -1 &&
        (t.pick.uid === t.turn || t.pick.uid === uid)) {
      const key = "pick:" + t.total + ":" + t.turn;
      if (pickKey === key) return;
      pickKey = key;
      pushCategory(t.pick.cat);
    }
    return;
  }
  if (t.stage !== "question") return;
  const rows = buzzRows();
  if (t.open && rows.length) {
    const key = "buzz:" + t.n + ":" + t.attempt;
    if (autoKey === key) return;
    autoKey = key;
    const patch = { "trivia/open": false };
    const left = timerLeft(t.timer);
    if (t.timer && t.timer.status === "run" && left !== null) {
      patch["trivia/timer"] = { status: "pause", remainMs: Math.round(left), len: t.timer.len || Math.round(left) };
    }
    hostUpdate(patch);
  }
}

function hostClockTick() {
  const t = trivia();
  if (role !== "host" || t.stage !== "question" || !t.timer || t.timer.status !== "run") return;
  const left = timerLeft(t.timer);
  if (left !== null && left <= 0) {
    const key = "time:" + t.n + ":" + t.attempt + ":" + t.timer.endsAt;
    if (expiredKey === key) return;
    expiredKey = key;
    hostUpdate({ "trivia/open": false, "trivia/timer": { status: "pause", remainMs: 0, len: t.timer.len || 0 } });
  }
}

async function changeScore(pid, delta) {
  const player = room && room.players && room.players[pid];
  if (!player) return;
  const score = typeof player.score === "number" ? player.score : 0;
  await hostUpdate({ ["players/" + pid + "/score"]: score + delta });
}

/* ---------- player: buzz ---------- */

function buzzFeedback() {
  const sound = window.HubSound;
  try {
    if (sound) {
      if (!sound.quiet()) sound.play([{ freq: 196, dur: 0.07 }, { freq: 523, at: 0.08, dur: 0.16 }]);
      else sound.flash();
      sound.vibrate([50, 40, 90]);
    } else if (navigator.vibrate) {
      navigator.vibrate([50, 40, 90]);
    }
  } catch (e) {}
}

function canBuzz() {
  const t = trivia();
  if (!(role === "player" || (role === "host" && hostPlays())) || t.stage !== "question" || !t.open || t.paused || t.ask === "phone") return false;
  if ((t.out || {})[uid]) return false;
  if (buzzRows().length) return false;
  return true;
}

async function buzz() {
  syncUid();
  if (buzzing || !canBuzz()) return;
  const t = trivia();
  buzzing = true;
  lastBuzzKey = t.n + ":" + t.attempt;
  render();
  try {
    await set(ref(db, roomPath("trivia/buzzes/" + uid)), { at: serverTimestamp(), a: t.attempt, name: myName });
    buzzFeedback();
  } catch (e) {
    lastBuzzKey = "";
    setText(role === "host" ? els["h-me"] : els.gap, "Too late. Buzzers just closed.");
  } finally {
    buzzing = false;
    render();
  }
}

/* ---------- render ---------- */

function wedgeDots(pid) {
  const mine = (trivia().wedges || {})[pid] || {};
  return '<span class="t-dots" aria-label="' + CATS.filter((c) => mine[c.id] === true).map((c) => c.name).join(", ") + '">' +
    CATS.map((c) => '<span class="t-dot' + (mine[c.id] === true ? " is-on" : "") + '" style="--c:' + c.color + '" title="' + esc(c.name) + '"></span>').join("") +
    "</span>";
}

function catsHtml(pid, attr) {
  const mine = (trivia().wedges || {})[pid] || {};
  return CATS.map((c) => '<button type="button" class="t-cat' + (mine[c.id] === true ? " is-won" : "") + '" ' + attr + '="' + c.id +
    '" style="--c:' + c.color + ";--ci:" + c.ink + '"><span>' + esc(c.name) + "</span>" +
    (mine[c.id] === true ? '<small>Have it</small>' : "") + "</button>").join("");
}

function scoresHtml(rows, withControls) {
  if (!rows.length) return '<li class="score"><span class="who">Waiting for players.</span></li>';
  if (trivia().mode === "wedges") {
    const turn = trivia().turn;
    return rows.map((row) => '<li class="score t-wrow' + (row.pid === uid ? " is-me" : "") + (row.pid === turn ? " is-turn" : "") +
      '"><span class="who">' + esc(row.name) + "</span>" + wedgeDots(row.pid) + '<span class="pts">' + wedgeCount(row.pid) + "</span></li>").join("");
  }
  return rows.map((row) => {
    const controls = withControls
      ? '<button type="button" class="step" data-pid="' + esc(row.pid) + '" data-d="-1" aria-label="Take a point from ' + esc(row.name) + '">−</button>' +
        '<span class="pts">' + row.score + "</span>" +
        '<button type="button" class="step" data-pid="' + esc(row.pid) + '" data-d="1" aria-label="Give a point to ' + esc(row.name) + '">+</button>'
      : '<span class="pts">' + row.score + "</span>";
    return '<li class="score' + (row.pid === uid ? " is-me" : "") + '"><span class="who">' + esc(row.name) + "</span>" + controls + "</li>";
  }).join("");
}

function renderSetupControls() {
  const packs = allPacks();
  if (!packs.some((pack) => pack.id === packId)) packId = packs[0].id;
  els.packs.innerHTML = packs.map((pack) => {
    const on = pack.id === packId;
    const count = pack.items.length;
    return '<button type="button" role="radio" class="t-pack" data-pack="' + esc(pack.id) + '" aria-checked="' + on + '">' +
      '<span class="t-pack-title">' + esc(pack.title) + '</span><span class="t-pack-count">' +
      (count ? count + " questions" : "None yet") + "</span></button>";
  }).join("");
  els.count.querySelectorAll("button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(Number(btn.getAttribute("data-count")) === countPref));
  });
  els.pts.querySelectorAll("button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(Number(btn.getAttribute("data-pts")) === ptsPref));
  });
  els.mode.querySelectorAll("button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.getAttribute("data-mode") === modePref));
  });
  els["buzz-opts"].hidden = modePref === "wedges";
  els["pts-opt"].hidden = modePref === "answer";
  els["wager-row"].hidden = modePref === "wedges";
  els["wager-opt"].checked = wagerPref;
  setText(els["mode-note"], modePref === "answer"
    ? "Everyone answers every question on their phone: pick from 4 choices (or type it for My questions). Right answers score 100, plus up to 50 for speed."
    : modePref === "wedges"
    ? "Take turns. On your turn, pick one of 6 colored categories and answer out loud. A right answer wins that color's wedge. First to collect all 6 wins."
    : "Everyone races to buzz in. The first buzz answers.");
  const mine = readCustom().length;
  setText(els["edit-custom"], mine ? "My questions (" + mine + ")" : "My questions");
}

function renderCustom() {
  const list = readCustom();
  els["custom-list"].innerHTML = list.length ? list.map((item, i) =>
    '<li class="score t-custom-item"><span class="t-custom-copy"><span class="t-custom-q">' + esc(item.q) +
    '</span><span class="t-custom-a">' + esc(item.a) + ' <span class="t-custom-cat" style="--c:' + (catInfo(item.cat) || CATS[CATS.length - 1]).color + '">' +
    esc((catInfo(item.cat) || { name: "Wild Card" }).name) + '</span></span></span>' +
    '<button type="button" class="text-btn" data-edit="' + i + '">Edit</button>' +
    '<button type="button" class="text-btn t-del" data-del="' + i + '" aria-label="Delete question ' + (i + 1) + '">Delete</button></li>'
  ).join("") : '<li class="score"><span class="who">No questions yet.</span></li>';
  if (!els["custom-cat"].options.length) {
    els["custom-cat"].innerHTML = CATS.map((c) => '<option value="' + c.id + '">' + esc(c.name) + "</option>").join("");
    els["custom-cat"].value = "wild";
  }
  setText(els["custom-mode"], editIndex >= 0 ? "Edit question " + (editIndex + 1) : "New question");
  setText(els["custom-save"], editIndex >= 0 ? "Save" : "Add");
  els["custom-cancel"].hidden = editIndex < 0;
}

function renderHost() {
  const t = trivia();
  const stage = t.stage || "lobby";
  els["h-pad"].hidden = true;
  els["h-results"].hidden = true;
  const setup = stage === "lobby" || stage === "over";
  els["tv-hint"].hidden = !setup;
  if (setup) {
    els.play.hidden = true;
    if (els.custom.hidden) els.setup.hidden = false;
    els.final.hidden = stage !== "over";
    if (stage === "over") {
      const win = t.mode === "wedges" ? wedgeWinner() : null;
      setText(els["final-winner"], win ? win.name + " wins" : winnerLine(playerRows(true)));
    }
    els["lobby-players"].innerHTML = scoresHtml(stage === "over" ? playerRows(true) : playerRows(false), stage === "over");
    setText(els.start, stage === "over" ? "Play again" : "Start game");
    return;
  }
  els.setup.hidden = true;
  els.custom.hidden = true;
  els.play.hidden = false;
  if (t.mode === "wedges") {
    renderHostWedges(t, stage);
    return;
  }
  els["h-cats"].hidden = true;
  els["h-order"].hidden = false;
  setText(els["first-kicker"], "First buzz");
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  const roundName = "Round " + (t.rnd || 1) + (t.rtitle ? ": " + t.rtitle : "");
  const phone = t.ask === "phone";
  setText(els["q-meta"], stage === "wager" ? "Before the last question" : t.final ? "Final question" : (t.pack ? t.pack + " · " : "") + (stage === "intro" ? total + " questions" : stage === "round" ? roundName : "Question " + (n + 1) + " of " + total));
  const deck = readDeck();
  if (stage === "wager") {
    const locked = playerRows(false).filter((row) => (t.wlocked || {})[row.pid]).length;
    setText(els["h-question"], "Final wager on the TV. " + locked + " of " + playerRows(false).length + " bets locked. Show the final question when everyone's in.");
    setText(els["h-answer"], "");
    els["h-answer"].hidden = true;
  } else if (stage === "round") {
    setText(els["h-question"], "The TV shows " + roundName + ". Show the question when everyone's set.");
    setText(els["h-answer"], "");
    els["h-answer"].hidden = true;
  } else if (stage === "intro") {
    setText(els["h-question"], "The TV says Get ready. Show the first question when everyone's set.");
    setText(els["h-answer"], "");
    els["h-answer"].hidden = true;
  } else {
    setText(els["h-question"], t.q || "");
    const answer = deck && deck.items[n] ? deck.items[n].a : (t.answer || "");
    const first = buzzRows()[0];
    if (!hostSeesAnswer(t) && phone) {
      setText(els["h-answer"], "Answer hidden until you lock in, since you're playing too.");
      els["h-answer"].classList.add("is-hidden-note");
      els["h-answer"].hidden = false;
    } else if (!hostSeesAnswer(t)) {
      setText(els["h-answer"], first && first.pid === uid
        ? "You buzzed first. Say your answer, then tap Right or Wrong. The TV shows the answer so everyone can check."
        : "Answer hidden, since you're playing too. It shows here once someone else buzzes in, and then you sit this question out.");
      els["h-answer"].classList.add("is-hidden-note");
      els["h-answer"].hidden = false;
    } else {
      setText(els["h-answer"], answer ? "Answer: " + answer : "");
      els["h-answer"].classList.remove("is-hidden-note");
      els["h-answer"].hidden = !answer;
    }
  }
  const rows = buzzRows();
  const question = stage === "question";
  paintHostBuzz(t, stage, rows);
  paintPad("h", t, stage);
  $("fair").hidden = !question;
  els["first-kicker"].hidden = !question;
  els["h-first"].hidden = !question;
  els["h-order"].hidden = !question || phone;
  if (question && phone) {
    const all = playerRows(false);
    const locked = all.filter((row) => (t.locked || {})[row.pid]);
    setText(els["first-kicker"], "Locked in");
    setText(els["h-first"], locked.length + " of " + all.length);
    els["h-first"].classList.toggle("is-empty", !locked.length);
  } else if (question) {
    const first = rows[0];
    setText(els["h-first"], first ? first.name : (t.open ? "Buzzers open" : "Buzzers closed"));
    els["h-first"].classList.toggle("is-empty", !first);
    els["h-order"].innerHTML = rows.slice(1).map((row) =>
      '<li><span class="place">' + row.place + '</span><span class="who">' + esc(row.name) + '</span><span class="gap">+' +
      Math.round(row.gap).toLocaleString("en-US") + " ms</span></li>").join("");
    const out = Object.keys(t.out || {}).map((pid) => showName(room.players && room.players[pid] && room.players[pid].name));
    if (out.length) els["h-order"].innerHTML += '<li class="order-empty"><span class="who">Missed: ' + esc(out.join(", ")) + "</span></li>";
    setText(els.right, "Right +" + (t.pts || 1));
  }
  els.judge.hidden = !(question && rows.length) || phone;
  els.advance.hidden = question;
  const deckLen = deck ? deck.items.length : total;
  const nextWager = stage === "reveal" && !!t.wager && n + 2 === deckLen;
  setText(els.advance, stage === "wager" ? "Show final question" : stage === "intro" || stage === "round" ? "Show question " + (n + 1) : (n + 1 >= total ? "Final scores" : nextWager ? "Final wager" : "Next question"));
  els.reveal.hidden = !question;
  setText(els.reveal, phone ? "Reveal answers" : "Reveal answer");
  paintHostResults(t, stage);
  paintRemote(t, stage);
  els["h-scores"].innerHTML = scoresHtml(playerRows(true), true);
  paintClock();
}

/* After a phone reveal: everyone's answer with a right/wrong flip. */
function paintHostResults(t, stage) {
  const list = els["h-results"];
  const show = stage === "reveal" && t.ask === "phone" && !!t.results;
  list.hidden = !show;
  if (!show) return;
  const results = t.results || {};
  list.innerHTML = playerRows(false).map((row) => {
    const r = results[row.pid] || { ok: false, pts: 0 };
    const pick = typeof r.p === "number" ? "ABCD"[r.p] + ". " + ((t.choices || {})[r.p] || "") : typeof r.p === "string" ? r.p : "No answer";
    const pts = r.pts > 0 ? "+" + r.pts : r.pts < 0 ? "−" + Math.abs(r.pts) : "0";
    return '<li class="score t-res' + (r.ok ? " is-right" : "") + '"><span class="who">' + esc(row.name) + '<small class="t-res-pick">' + esc(pick) +
      (typeof r.w === "number" ? " · bet " + r.w : "") + '</small></span><span class="pts">' + pts + '</span><button type="button" class="step t-flip" data-flip="' + esc(row.pid) +
      '" aria-label="Mark ' + esc(row.name) + (r.ok ? " wrong" : " right") + '">' + (r.ok ? "✓" : "✗") + "</button></li>";
  }).join("");
}

function paintRemote(t, stage) {
  const canPause = stage === "question";
  const canSkip = t.mode === "wedges" ? (stage === "pick" || stage === "question") : stage === "question";
  els.remote.hidden = !(canPause || canSkip);
  els.pause.hidden = !canPause;
  setText(els.pause, t.paused ? "Resume" : "Pause");
  els.pause.classList.toggle("btn-gold", !!t.paused);
  els.pause.classList.toggle("btn-ghost", !t.paused);
  els.skip.hidden = !canSkip;
  setText(els.skip, t.mode === "wedges" ? "Skip turn" : "Skip question");
  els["wager-toggle"].hidden = t.mode === "wedges" || stage === "wager" || !!t.final;
  setText(els["wager-toggle"], "Final wager: " + (t.wager ? "On" : "Off"));
  els["wager-toggle"].setAttribute("aria-pressed", String(!!t.wager));
}

function paintHostBuzz(t, stage, rows) {
  const show = hostPlays() && stage === "question" && t.mode !== "wedges" && t.ask !== "phone";
  els["h-buzz"].hidden = !show;
  els["h-me"].hidden = !show;
  if (!show) return;
  const mineFirst = rows[0] && rows[0].pid === uid;
  const open = canBuzz() && !buzzing;
  els["h-buzz"].disabled = !open;
  els["h-buzz"].classList.toggle("is-locked", !open && !mineFirst);
  els["h-buzz"].classList.toggle("is-first", !!mineFirst);
  setText(els["h-buzz"], mineFirst ? "First!" : buzzing ? "Buzzing…" : open ? "Buzz" : "Locked");
  let note = "You play too. Buzz when you know it.";
  if (mineFirst) note = "You're first! Say your answer.";
  else if (t.paused) note = "Paused.";
  else if ((t.out || {})[uid]) note = "You've seen the answer, so you sit this one out.";
  else if (!t.open) note = "Buzzers are closed.";
  setText(els["h-me"], note);
}

function turnName(t) {
  return showName(room && room.players && room.players[t.turn] && room.players[t.turn].name);
}

function renderHostWedges(t, stage) {
  const who = turnName(t);
  const cat = catInfo(t.cat);
  setText(els["q-meta"], "Category wheel · " + who + "'s turn");
  els["h-order"].hidden = true;
  els["h-cats"].hidden = stage !== "pick";
  els["h-buzz"].hidden = true;
  els["h-me"].hidden = true;
  if (stage === "pick") {
    setText(els["h-question"], t.turn === uid ? "Your turn! Pick a category:" : who + " is picking a category. You can pick for them:");
    els["h-cats"].innerHTML = catsHtml(t.turn, "data-hcat");
    els["h-answer"].hidden = true;
  } else {
    setText(els["h-question"], (cat ? cat.name + ": " : "") + (t.q || ""));
    const answer = currentAnswer() || t.answer || "";
    if (!hostSeesAnswer(t)) {
      setText(els["h-answer"], "Your turn. Answer out loud, then tap Right or Wrong. The TV shows the answer so everyone can check.");
      els["h-answer"].classList.add("is-hidden-note");
      els["h-answer"].hidden = false;
    } else {
      setText(els["h-answer"], answer ? "Answer: " + answer : "");
      els["h-answer"].classList.remove("is-hidden-note");
      els["h-answer"].hidden = !answer;
    }
  }
  const question = stage === "question";
  $("fair").hidden = !question;
  els["first-kicker"].hidden = !question;
  els["h-first"].hidden = !question;
  setText(els["first-kicker"], "Answering");
  setText(els["h-first"], who);
  els["h-first"].classList.remove("is-empty");
  const had = cat && ((t.wedges || {})[t.turn] || {})[cat.id] === true;
  setText(els.right, cat && !had ? "Right · " + cat.name + " wedge" : "Right");
  els.judge.hidden = !question;
  els.reveal.hidden = true;
  els.advance.hidden = stage !== "reveal";
  setText(els.advance, wedgeWinner() ? "Final scores" : "Next turn");
  paintRemote(t, stage);
  els["h-scores"].innerHTML = scoresHtml(playerRows(false), true);
  paintClock();
}

function renderPlayerWedges(t, stage) {
  const mineTurn = t.turn === uid;
  const who = turnName(t);
  const cat = catInfo(t.cat);
  const result = t.result && t.result.n === t.n ? t.result : null;
  els.buzz.hidden = true;
  els["p-cats"].hidden = !(stage === "pick" && mineTurn);
  if (stage === "pick" && mineTurn) els["p-cats"].innerHTML = catsHtml(uid, "data-pcat");
  setText(els["p-meta"], "Category wheel");
  let place = "";
  let gap = "";
  if (stage === "pick") {
    place = mineTurn ? "Your turn!" : who + "'s turn";
    gap = mineTurn ? "Pick a category." : who + " is picking a category.";
  } else if (stage === "question" && t.paused) {
    place = "Paused";
    gap = "The host paused the game.";
  } else if (stage === "question") {
    place = mineTurn ? "Your question" : who + " is answering";
    gap = (cat ? cat.name : "") + (mineTurn ? " · Answer out loud." : "");
  } else if (stage === "reveal") {
    if (result && result.ok) {
      place = (result.uid === uid ? "You got it!" : showName(result.name) + " got it");
      gap = result.pts && cat ? "+ " + cat.name + " wedge" : "Already had that wedge.";
    } else {
      place = "Not this time";
      gap = "Next turn soon.";
    }
  } else if (stage === "over") {
    const win = wedgeWinner();
    place = "Game over";
    gap = win ? win.name + " collected every wedge" : winnerLine(playerRows(true));
  } else {
    place = "You're in";
    gap = "Watch the TV. The host starts the game.";
  }
  setText(els.place, place);
  setText(els.gap, gap);
  els["p-question"].hidden = !((stage === "question" || stage === "reveal") && t.q);
  setText(els["p-question"], t.q || "");
  const showA = stage === "reveal" && t.answer;
  els["p-answer"].hidden = !showA;
  setText(els["p-answer"], showA ? "Answer: " + t.answer : "");
  els.board.innerHTML = scoresHtml(playerRows(false), false);
  paintClock();
}

async function pickCategory(cat) {
  const t = trivia();
  if (t.mode !== "wedges" || t.stage !== "pick" || t.turn !== uid || CAT_IDS.indexOf(cat) === -1) return;
  try {
    await set(ref(db, roomPath("trivia/pick")), { uid: uid, cat: cat });
    els["p-cats"].hidden = true;
    setText(els.gap, "Picked " + catInfo(cat).name + ". Watch the TV.");
  } catch (e) {
    setError(friendlyError(e));
  }
}

function renderPlayerPhone(t, stage) {
  els.buzz.hidden = true;
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  setText(els["p-meta"], stage === "wager" ? "Before the last question" : t.final ? "Final question" : "Question " + (n + 1) + " of " + total);
  const showQ = stage !== "wager" && t.q;
  els["p-question"].hidden = !showQ;
  setText(els["p-question"], showQ ? t.q : "");
  const showA = stage === "reveal" && t.answer;
  els["p-answer"].hidden = !showA;
  setText(els["p-answer"], showA ? "Answer: " + t.answer : "");
  let place = "";
  let gap = "";
  if (stage === "wager") {
    const cat = catInfo(t.cat);
    place = "Final wager";
    gap = (cat ? "Category: " + cat.name + ". " : "") + "How much will you bet?";
  } else if (stage === "reveal") {
    const r = (t.results || {})[uid];
    if (r && r.ok) {
      place = "You got it!";
      gap = (r.pts >= 0 ? "+" : "") + r.pts + (t.final ? " from your bet" : " points");
    } else if (r && typeof r.p !== "undefined") {
      place = "Not this time";
      gap = t.final && r.w ? "−" + r.w + " from your bet" : "Watch the TV for who got it.";
    } else {
      place = "No answer";
      gap = "Watch the TV for who got it.";
    }
  } else if (t.paused) {
    place = "Paused";
    gap = "The host paused the game.";
  } else {
    place = (t.locked || {})[uid] ? "Locked in" : t.open ? "Your answer" : "Time's up";
    gap = "";
  }
  setText(els.place, place);
  setText(els.gap, gap);
  els.board.innerHTML = scoresHtml(playerRows(true), false);
  paintClock();
}

function renderPlayer() {
  const t = trivia();
  const stage = t.stage || "lobby";
  els["p-pad"].hidden = true;
  if (t.mode === "wedges" && stage !== "lobby") {
    renderPlayerWedges(t, stage);
    return;
  }
  els["p-cats"].hidden = true;
  paintPad("p", t, stage);
  if (stage === "wager" || (t.ask === "phone" && (stage === "question" || stage === "reveal"))) {
    renderPlayerPhone(t, stage);
    return;
  }
  els.buzz.hidden = false;
  const rows = buzzRows();
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  setText(els["p-meta"], stage === "question" || stage === "reveal" ? "Question " + (n + 1) + " of " + total : stage === "round" ? "Round " + (t.rnd || 1) : (t.pack || "TV Trivia"));
  const showQ = (stage === "question" || stage === "reveal") && t.q;
  els["p-question"].hidden = !showQ;
  setText(els["p-question"], showQ ? t.q : "");
  const showA = stage === "reveal" && t.answer;
  els["p-answer"].hidden = !showA;
  setText(els["p-answer"], showA ? "Answer: " + t.answer : "");
  let place = "";
  let gap = "";
  let state = "locked";
  const mine = rows.find((row) => row.pid === uid);
  const result = t.result && t.result.n === n ? t.result : null;
  if (stage === "lobby") {
    const hostRow = room.hostId && room.players && room.players[room.hostId];
    place = "You're in";
    gap = hostRow ? showName(hostRow.name) + " is hosting. The game starts from the TV or the host's phone." : "Waiting for a host. Tap I'm hosting to run the game.";
  } else if (stage === "intro") {
    place = "Get ready";
    gap = "Buzz when you know the answer.";
  } else if (stage === "round") {
    place = "Round " + (t.rnd || 1);
    gap = (t.rtitle ? t.rtitle + ". " : "") + (t.mode === "answer" ? "Get ready to answer." : "Get ready to buzz.");
  } else if (stage === "over") {
    place = "Game over";
    gap = winnerLine(playerRows(true));
  } else if (stage === "reveal") {
    if (result && result.ok) {
      place = result.uid === uid ? "You got it!" : showName(result.name) + " got it";
      gap = "+" + (result.pts || 1) + (result.uid === uid ? " for you" : "");
    } else {
      place = "Answer's up";
      gap = "Next question soon.";
    }
  } else if (t.paused && !(rows.length && rows[0].pid === uid)) {
    place = "Paused";
    gap = "The host paused the game.";
  } else if ((t.out || {})[uid]) {
    place = "Missed it";
    gap = "You're out for this question.";
  } else if (rows.length) {
    if (rows[0].pid === uid) {
      place = "You're first!";
      gap = "Say your answer.";
      state = "first";
    } else {
      place = rows[0].name + " is first";
      gap = mine ? "You were #" + mine.place + " (+" + Math.round(mine.gap) + " ms)." : "Buzzers are locked.";
    }
  } else if (buzzing || lastBuzzKey === n + ":" + t.attempt && !rows.length && t.open) {
    place = "Buzzing…";
    gap = "";
  } else if (t.open) {
    place = "Buzz!";
    gap = result && result.ok === false ? showName(result.name) + " missed. Buzzers are open again." : "First buzz answers.";
    state = "open";
  } else {
    const left = timerLeft(t.timer);
    place = left === 0 ? "Time's up" : "Hold on";
    gap = "Buzzers are closed.";
  }
  setText(els.place, place);
  setText(els.gap, gap);
  els.buzz.disabled = state !== "open";
  els.buzz.classList.toggle("is-locked", state === "locked");
  els.buzz.classList.toggle("is-first", state === "first");
  setText(els.buzz, state === "first" ? "First!" : state === "open" ? "Buzz" : "Locked");
  els.board.innerHTML = scoresHtml(playerRows(true), false);
  paintClock();
}

function render() {
  if (role === "host") renderHost();
  else if (role === "player") renderPlayer();
  const inRoom = !!(room && room.players && room.players[uid]);
  els["p-reacts"].hidden = !(role === "player" && inRoom);
  els["h-reacts"].hidden = !(role === "host" && inRoom);
  const stage = trivia().stage || "lobby";
  els["claim-host"].hidden = role !== "player" || !(stage === "lobby" || !(room && room.hostId));
}

function paintClock() {
  const t = trivia();
  const left = t.stage === "question" ? timerLeft(t.timer) : null;
  if (role === "host") {
    const running = !!(t.timer && t.timer.status === "run" && left > 0);
    setText(els["fair-time"], formatClock(left === null ? fairSeconds * 1000 : left));
    els["fair-time"].classList.toggle("is-urgent", left !== null && left <= 5000);
    els["fair-go"].disabled = running || !!t.paused;
    setText(els["fair-go"], t.timer && t.timer.status === "pause" && t.timer.remainMs > 0 ? "Resume" : "Start");
    els["fair-stop"].disabled = !running;
  } else if (role === "player") {
    els["p-clock"].hidden = left === null;
    if (left !== null) {
      setText(els["p-clock"], formatClock(left));
      els["p-clock"].classList.toggle("is-urgent", left <= 5000);
    }
  }
}

function startClock() {
  if (clock) return;
  clock = setInterval(() => {
    paintClock();
    hostClockTick();
  }, 200);
}
function stopClock() {
  if (clock) clearInterval(clock);
  clock = 0;
}

/* ---------- UI wiring ---------- */

function bind() {
  els["claim-host"].addEventListener("click", () => { claimHost(); });
  els["h-buzz"].addEventListener("click", () => { buzz(); });
  els["join-form"].addEventListener("submit", onJoin);
  els["join-code"].addEventListener("input", () => {
    const next = normalizeCode(els["join-code"].value);
    if (els["join-code"].value !== next) els["join-code"].value = next;
  });
  els.packs.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pack]");
    if (!btn) return;
    packId = btn.getAttribute("data-pack");
    savePrefs();
    renderSetupControls();
    if (role === "host" && (trivia().stage || "lobby") === "lobby") hostUpdate({ "trivia/pack": lobbyPackTitle() });
  });
  els.mode.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-mode]");
    if (!btn) return;
    const picked = btn.getAttribute("data-mode");
    modePref = picked === "wedges" || picked === "answer" ? picked : "buzz";
    savePrefs();
    renderSetupControls();
    if (role === "host" && (trivia().stage || "lobby") === "lobby") hostUpdate({ "trivia/mode": modePref, "trivia/pack": lobbyPackTitle(), "trivia/wager": wagerPref && modePref !== "wedges" });
  });
  els["h-cats"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-hcat]");
    if (btn) pushCategory(btn.getAttribute("data-hcat"));
  });
  els["p-cats"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pcat]");
    if (btn) pickCategory(btn.getAttribute("data-pcat"));
  });
  els.count.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-count]");
    if (!btn) return;
    countPref = Number(btn.getAttribute("data-count"));
    savePrefs();
    renderSetupControls();
  });
  els.pts.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pts]");
    if (!btn) return;
    ptsPref = Number(btn.getAttribute("data-pts"));
    savePrefs();
    renderSetupControls();
  });
  els.start.addEventListener("click", () => {
    if (trivia().stage === "over") backToLobby();
    else startGame();
  });
  els["edit-custom"].addEventListener("click", () => {
    els.setup.hidden = true;
    els.custom.hidden = false;
    editIndex = -1;
    renderCustom();
    els["custom-q"].focus();
  });
  els["custom-done"].addEventListener("click", () => {
    els.custom.hidden = true;
    els.setup.hidden = false;
    editIndex = -1;
    els["custom-form"].reset();
    renderSetupControls();
    render();
  });
  els["custom-cancel"].addEventListener("click", () => {
    editIndex = -1;
    els["custom-form"].reset();
    renderCustom();
  });
  els["custom-form"].addEventListener("submit", (event) => {
    event.preventDefault();
    const q = cleanText(els["custom-q"].value, 300);
    const a = cleanText(els["custom-a"].value, 200);
    if (!q || !a) {
      setError("Add a question and its answer.");
      return;
    }
    setError("");
    const list = readCustom();
    const cat = CAT_IDS.indexOf(els["custom-cat"].value) !== -1 ? els["custom-cat"].value : "wild";
    if (editIndex >= 0 && editIndex < list.length) list[editIndex] = { q: q, a: a, cat: cat };
    else list.push({ q: q, a: a, cat: cat });
    writeCustom(list);
    editIndex = -1;
    els["custom-form"].reset();
    els["custom-cat"].value = cat;
    renderCustom();
    els["custom-q"].focus();
  });
  els["custom-list"].addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit]");
    const del = event.target.closest("[data-del]");
    const list = readCustom();
    if (edit) {
      editIndex = Number(edit.getAttribute("data-edit"));
      const item = list[editIndex];
      if (!item) return;
      els["custom-q"].value = item.q;
      els["custom-a"].value = item.a;
      els["custom-cat"].value = item.cat;
      renderCustom();
      els["custom-q"].focus();
    } else if (del) {
      const at = Number(del.getAttribute("data-del"));
      list.splice(at, 1);
      writeCustom(list);
      if (editIndex === at) {
        editIndex = -1;
        els["custom-form"].reset();
      } else if (editIndex > at) {
        editIndex -= 1;
      }
      renderCustom();
    }
  });
  els["fair-presets"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-sec]");
    if (!btn) return;
    fairSeconds = Number(btn.getAttribute("data-sec"));
    els["fair-presets"].querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    paintClock();
  });
  els["fair-go"].addEventListener("click", () => { timerGo(); });
  els["fair-stop"].addEventListener("click", () => { timerStop(); });
  els.right.addEventListener("click", () => { judge(true); });
  els.wrong.addEventListener("click", () => { judge(false); });
  els.advance.addEventListener("click", () => { advance(); });
  els.reveal.addEventListener("click", () => { if (trivia().ask === "phone") revealPhone(); else reveal(null); });
  ["p", "h"].forEach((prefix) => {
    els[prefix + "-choices"].addEventListener("click", (event) => {
      const btn = event.target.closest("[data-choice]");
      if (btn) submitAnswer({ c: Number(btn.getAttribute("data-choice")) });
    });
    els[prefix + "-type"].addEventListener("submit", (event) => {
      event.preventDefault();
      const value = cleanText(els[prefix + "-type-input"].value, 60);
      if (value) submitAnswer({ t: value });
    });
    const range = els[prefix + "-wager-range"];
    const num = els[prefix + "-wager-num"];
    range.addEventListener("input", () => { num.value = range.value; });
    num.addEventListener("input", () => { range.value = num.value; });
    els[prefix + "-wager"].addEventListener("submit", (event) => {
      event.preventDefault();
      submitWager(num.value);
    });
  });
  els["h-results"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-flip]");
    if (btn) flipResult(btn.getAttribute("data-flip"));
  });
  els["wager-opt"].addEventListener("change", () => {
    wagerPref = els["wager-opt"].checked;
    savePrefs();
    if (role === "host" && (trivia().stage || "lobby") === "lobby") hostUpdate({ "trivia/wager": wagerPref && modePref !== "wedges" });
  });
  els["wager-toggle"].addEventListener("click", () => {
    const on = !trivia().wager;
    wagerPref = on;
    savePrefs();
    hostUpdate({ "trivia/wager": on });
  });
  els.end.addEventListener("click", () => { els["end-confirm"].hidden = false; });
  els["end-no"].addEventListener("click", () => { els["end-confirm"].hidden = true; });
  els["end-yes"].addEventListener("click", () => { endGame(); });
  els["h-scores"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pid]");
    if (btn) changeScore(btn.getAttribute("data-pid"), Number(btn.getAttribute("data-d")));
  });
  els["lobby-players"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pid]");
    if (btn) changeScore(btn.getAttribute("data-pid"), Number(btn.getAttribute("data-d")));
  });
  els.buzz.addEventListener("click", () => { buzz(); });
  els["host-leave"].addEventListener("click", () => { leaveRoom(); });
  els.pause.addEventListener("click", () => { togglePause(); });
  els.skip.addEventListener("click", () => { skip(); });
  [els["p-reacts"], els["h-reacts"]].forEach((bar) => {
    bar.innerHTML = reactionsHtml();
    bar.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-react]");
      if (btn) sendReaction(btn.getAttribute("data-react"));
    });
  });
  els["join-av"].innerHTML = avatarPickerHtml();
  els["join-av"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-av]");
    if (!btn) return;
    avPref = Number(btn.getAttribute("data-av"));
    localStorage.setItem(AV_KEY, String(avPref));
    els["join-av"].querySelectorAll("[data-av]").forEach((b) => b.setAttribute("aria-checked", String(b === btn)));
  });
  els["player-leave"].addEventListener("click", () => { leaveRoom(); });
}

/* ---------- boot ---------- */

function queryJoin() {
  const params = new URLSearchParams(location.search);
  return {
    code: normalizeCode(params.get("room") || params.get("code") || ""),
    name: cleanName(params.get("name") || "")
  };
}

async function resume() {
  const saved = readJson(PLAYER_KEY, null);
  if (saved && /^[A-Z]{4}$/.test(saved.code) && cleanName(saved.name)) {
    try {
      if (await joinRoom(saved.code, cleanName(saved.name))) return true;
    } catch (e) {}
    localStorage.removeItem(PLAYER_KEY);
  }
  return false;
}

/* On a fresh phone, auth.js and ensureUser() can each start an anonymous
   sign-in, and the one that lands last wins. Always act as the current user,
   because the rules check hostId and buzz keys against auth.uid. */
function settleAuth() {
  if (typeof auth.authStateReady !== "function") return Promise.resolve();
  return auth.authStateReady().then(() => new Promise((resolve) => setTimeout(resolve, 400))).catch(() => {});
}

function syncUid() {
  const user = auth.currentUser;
  if (user && user.uid) uid = user.uid;
  return uid;
}

function boot() {
  bind();
  onUser((snap) => { if (snap && snap.uid) uid = snap.uid; });
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    serverOffset = typeof snap.val() === "number" ? snap.val() : 0;
    if (!offsetKnown) {
      offsetKnown = true;
      offsetResolve(serverOffset);
    }
  });
  const query = queryJoin();
  if (query.code) els["join-code"].value = query.code;
  if (query.name) els["join-name"].value = query.name;
  ensureUser().then(async (user) => {
    uid = user.uid;
    await offsetReady;
    await settleAuth();
    syncUid();
    els.connect.hidden = true;
    if (query.code) {
      try {
        const snap = await get(ref(db, "rooms/" + query.code));
        const data = snap.val();
        const saved = readJson(PLAYER_KEY, null);
        const isHost = snap.exists() && data && data.hostId === uid;
        const name = query.name || (saved && saved.code === query.code ? cleanName(saved.name) : "") ||
          (isHost ? cleanName(displayName()) || "Host" : "");
        if (name && await joinRoom(query.code, name)) return;
      } catch (e) {
        setError(friendlyError(e));
      }
      showGate(els.error.textContent);
      els["join-code"].value = query.code;
      if (query.name) els["join-name"].value = query.name;
      else els["join-name"].focus();
      return;
    }
    if (!(await resume())) showGate("");
  }).catch((error) => {
    els.connect.hidden = true;
    showGate(friendlyError(error));
    els["join-submit"].disabled = true;
  });
}

boot();
