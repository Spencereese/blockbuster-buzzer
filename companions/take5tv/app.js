/* Take 5 for TV and phones: phone view and host engine.
   The host phone deals. Each hand lives in secret/{code}/t5/h/{uid}, which
   only that player and the host can read. Picks go to
   secret/{code}/t5/p/{n}/{uid}; the rules check the card is in your hand,
   that it's your seat and the current turn, and that you only pick once.
   The host mirrors who has locked in (never the card) into the room, then
   reveals every card at once. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR } from "../../auth.js";
import {
  ref, get, set, update, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const R = window.TAKE5_RULES;
const GAME = "take5tv";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-t5";
const AV_KEY = "gn-t5-av";
const MAX_SEATS = 10;
const REVEAL_MS = 1600;
const STEP_MS = 900;
const HOLD_MS = 2200;
const SCORED_MS = 8000;
const AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
const TEST = (function () {
  try {
    const host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    return new URLSearchParams(location.search).get("test") === "1";
  } catch (e) { return false; }
})();
const TARGETS = TEST ? [10, 33, 66, 100] : [33, 50, 66, 100];
const TIMERS = [20, 30, 45, 60];

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit",
  "play", "room-code", "t5-me", "view", "remote"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let myName = "";
let avPref = 0;
let unwatch = null;
let myHand = null;
let handUnwatch = null;
let myPick = null;
let pickUnwatch = null;
let pickWatchN = -1;
let offset = 0;
let sel = 0;
let selN = -1;
let tick = 0;

/* host-only state */
let allHands = null;
let allHandsUnwatch = null;
let picks = {};
let picksUnwatch = null;
let picksN = -1;
let engineBusy = false;
let engineAgain = false;
let lastStart = 0;
let armedKey = "";
let armedTimer = 0;
const done = {};

function setError(text) { if (els.error) els.error.textContent = text || ""; }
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
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function isHost() { return !!(room && room.hostId === uid); }
function t5() { return (room && room[GAME]) || {}; }
function path() { return "rooms/" + code; }
function seatIds() {
  const seats = t5().seats || {};
  const players = (room && room.players) || {};
  return Object.keys(seats).filter((id) => seats[id] === true)
    .sort((a, b) => ((players[a] || {}).joined || 0) - ((players[b] || {}).joined || 0) || (a < b ? -1 : 1));
}
function isSeated() { return seatIds().indexOf(uid) !== -1; }
function nameOf(pid) {
  const row = room && room.players && room.players[pid];
  return row && row.name ? cleanName(row.name) || "Player" : "Player";
}
function numList(obj) {
  if (!obj) return [];
  const out = [];
  Object.keys(obj).forEach((k) => { const v = obj[k]; if (typeof v === "number") out.push(v); });
  return out;
}
function rowsOf(obj) {
  const out = [];
  for (let r = 0; r < R.ROWS; r++) {
    const row = obj && obj[r];
    out.push(row ? numList(row) : []);
  }
  return out;
}
function handOf(obj) {
  if (!obj) return [];
  return Object.keys(obj).filter((k) => obj[k] === true).map(Number)
    .filter((c) => c >= 1 && c <= 104).sort((a, b) => a - b);
}
function cardsMap(obj) {
  const out = {};
  Object.keys(obj || {}).forEach((pid) => { if (typeof obj[pid] === "number") out[pid] = obj[pid]; });
  return out;
}
function bullsOf(pid) { const b = t5().bulls || {}; return typeof b[pid] === "number" ? b[pid] : 0; }
function target() { const t = t5().target; return typeof t === "number" ? t : 66; }
function secs() { const s = t5().secs; return typeof s === "number" ? s : 30; }
function showCodeInUrl(next) {
  try {
    const url = new URL(location.href);
    if (next) url.searchParams.set("room", next); else url.searchParams.delete("room");
    if (EMULATOR) url.searchParams.set("emu", "1");
    if (TEST) url.searchParams.set("test", "1");
    url.searchParams.delete("name");
    url.searchParams.delete("host");
    history.replaceState(null, "", url.pathname + url.search);
  } catch (e) {}
}
function goGame(game, value, name) {
  const known = window.HUB && window.HUB.GAMES ? window.HUB.GAMES : ["trivia", "halls", "blockbuster", "take5tv", "words", "wheel", "buzzer", "spontuneous"];
  const dir = known.indexOf(game) !== -1 ? game : "room";
  const url = new URL("../" + dir + "/index.html", location.href);
  url.searchParams.set("room", value);
  if (name) url.searchParams.set("name", name);
  if (EMULATOR) url.searchParams.set("emu", "1");
  location.replace(url.href);
}

onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
  const value = snap.val();
  offset = typeof value === "number" ? value : 0;
});

/* ---------- card art ---------- */

function bullIcons(card) {
  const n = R.bulls(card);
  let out = "";
  for (let i = 0; i < n; i++) out += '<i class="t5-bull"></i>';
  return out;
}
function cardHtml(card, extra, attrs) {
  return `<button type="button" class="t5-card b${R.bulls(card)}${extra ? " " + extra : ""}" ${attrs || ""}>` +
    `<span class="t5-heads" aria-hidden="true">${bullIcons(card)}</span><span class="t5-num">${card}</span>` +
    `<span class="t5-sr">${card}, ${R.bulls(card)} bull${R.bulls(card) === 1 ? "" : "s"}</span></button>`;
}
function miniRows(rows, pickable) {
  return `<ol class="t5-rows${pickable ? " is-pick" : ""}">` + rows.map((row, r) => {
    const cards = row.map((c) => `<span class="t5-mini b${R.bulls(c)}">${c}</span>`).join("");
    const b = R.rowBulls(row);
    const inner = `<span class="t5-row-cards">${cards}</span><span class="t5-row-b">${b}<i class="t5-bull"></i></span>`;
    return pickable
      ? `<li><button type="button" class="t5-row-btn" data-row="${r}">${inner}</button></li>`
      : `<li class="t5-row${row.length >= R.MAX_IN_ROW ? " is-full" : ""}">${inner}</li>`;
  }).join("") + "</ol>";
}

/* ---------- join ---------- */

function paintAvatars() {
  els["join-av"].innerHTML = AVATARS.map((color, i) =>
    `<button type="button" data-av="${i}" class="${i === avPref ? "is-on" : ""}" style="background:${color}" aria-label="Color ${i + 1}"></button>`
  ).join("");
}

function showGate(prefCode) {
  show(els.connect, false);
  show(els.play, false);
  show(els.gate, true);
  if (prefCode) els["join-code"].value = prefCode;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { saved = null; }
  if (!els["join-name"].value) els["join-name"].value = (saved && saved.name) || displayName() || "";
  try { avPref = parseInt(localStorage.getItem(AV_KEY) || "0", 10) || 0; } catch (e) { avPref = 0; }
  paintAvatars();
  els["join-submit"].disabled = !(normalizeCode(els["join-code"].value).length === 4 && cleanName(els["join-name"].value));
}

async function joinRoom(value, name, wantHost) {
  uid = (auth.currentUser && auth.currentUser.uid) || uid;
  if (!uid) { setError("Couldn't connect. Check your internet."); return false; }
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  if (data.game !== GAME) { goGame(data.game, value, name); return true; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  await set(mineRef, {
    name,
    score: previous && typeof previous.score === "number" ? previous.score : 0,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
    av: avPref
  });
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
  code = value;
  myName = name;
  room = Object.assign({}, data, { hostId });
  try { localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name })); } catch (e) {}
  showCodeInUrl(value);
  document.title = name + " · " + value;
  setError(note);
  show(els.gate, false);
  show(els.play, true);
  watchRoom();
  return true;
}

/* Room lifecycle (gn-life.js): Pause / Quit, Game over, follow the TV. */
function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = t5().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: GAME, stage: st, inGame: st !== "lobby" && st !== "over", over: st === "over",
    isHost: isHost(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow, node: GAME,
    write: (patch) => update(ref(db, path()), patch)
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { setError("The room closed."); return; }
    room = snap.val() || {};
    if (room.game && room.game !== GAME) { goGame(room.game, code, myName); return; }
    watchHand();
    watchMyPick();
    if (isHost()) { watchAllHands(); watchPicks(); pumpEngine(); }
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

function watchHand() {
  if (handUnwatch) return;
  handUnwatch = onValue(ref(db, "secret/" + code + "/t5/h/" + uid), (snap) => {
    myHand = snap.exists() ? handOf(snap.val()) : [];
    render();
  }, () => { myHand = null; });
}

function watchMyPick() {
  const n = t5().n || 0;
  if (pickWatchN === n) return;
  if (pickUnwatch) pickUnwatch();
  pickWatchN = n;
  myPick = null;
  pickUnwatch = onValue(ref(db, "secret/" + code + "/t5/p/" + n + "/" + uid), (snap) => {
    const v = snap.val();
    myPick = v && typeof v.c === "number" ? v.c : null;
    render();
  }, () => { myPick = null; });
}

/* ---------- host engine ---------- */

function watchAllHands() {
  if (allHandsUnwatch) return;
  allHandsUnwatch = onValue(ref(db, "secret/" + code + "/t5/h"), (snap) => {
    allHands = snap.val() || {};
  }, () => { allHands = null; });
}

function watchPicks() {
  const n = t5().n || 0;
  if (picksN === n) return;
  if (picksUnwatch) picksUnwatch();
  picksN = n;
  picks = {};
  picksUnwatch = onValue(ref(db, "secret/" + code + "/t5/p/" + n), (snap) => {
    const raw = snap.val() || {};
    const next = {};
    Object.keys(raw).forEach((pid) => { if (raw[pid] && typeof raw[pid].c === "number") next[pid] = raw[pid].c; });
    picks = next;
    pumpEngine();
  }, () => {});
}

function clearArm() { if (armedTimer) { clearTimeout(armedTimer); armedTimer = 0; } armedKey = ""; }
function arm(key, at, fn) {
  /* The time is part of the key, so a resumed pause (moved times) re-arms. */
  key = key + "@" + at;
  if (armedKey === key) return;
  clearArm();
  armedKey = key;
  armedTimer = setTimeout(() => {
    armedTimer = 0; armedKey = "";
    if (window.GnLife && window.GnLife.frozen()) return;
    fn();
  }, Math.max(60, at - serverNow()) + 60);
}
function once(key) { if (done[key]) return false; done[key] = true; return true; }

async function startGame() {
  const players = room.players || {};
  const ids = Object.keys(players)
    .sort((a, b) => ((players[a] || {}).joined || 0) - ((players[b] || {}).joined || 0) || (a < b ? -1 : 1))
    .slice(0, MAX_SEATS);
  if (ids.length < 2) return;
  const seats = {};
  const bulls = {};
  ids.forEach((id) => { seats[id] = true; bulls[id] = 0; });
  await update(ref(db, path() + "/" + GAME), {
    seats, bulls, hand: 0, turn: 0, target: target(), secs: secs(),
    got: null, plays: null, prev: null, shown: null, locked: null, auto: null,
    chooser: "", rowPick: null, timer: null, nextAt: null
  });
  room[GAME] = Object.assign({}, t5(), { seats, bulls, hand: 0 });
  await dealHand();
}

async function dealHand() {
  const ids = seatIds();
  const d = R.deal(ids);
  const h = {};
  const got = {};
  ids.forEach((id) => { h[id] = {}; d.hands[id].forEach((c) => { h[id][c] = true; }); got[id] = 0; });
  const n = (t5().n || 0) + 1;
  const len = secs() * 1000;
  const g = path() + "/" + GAME + "/";
  const patch = {};
  patch["secret/" + code + "/t5/p"] = null;
  patch["secret/" + code + "/t5/h"] = h;
  patch[g + "stage"] = "pick";
  patch[g + "hand"] = (t5().hand || 0) + 1;
  patch[g + "turn"] = 1;
  patch[g + "n"] = n;
  patch[g + "rows"] = d.rows;
  patch[g + "prev"] = null;
  patch[g + "shown"] = null;
  patch[g + "plays"] = null;
  patch[g + "locked"] = null;
  patch[g + "auto"] = null;
  patch[g + "got"] = got;
  patch[g + "chooser"] = "";
  patch[g + "rowPick"] = null;
  patch[g + "nextAt"] = null;
  patch[g + "timer"] = { status: "run", endsAt: serverNow() + len, len };
  allHands = h;
  await update(ref(db), patch);
}

async function nextTurn() {
  const n = (t5().n || 0) + 1;
  const len = secs() * 1000;
  await update(ref(db, path() + "/" + GAME), {
    stage: "pick", turn: (t5().turn || 0) + 1, n,
    prev: null, shown: null, plays: null, locked: null, auto: null,
    chooser: "", rowPick: null, nextAt: null,
    timer: { status: "run", endsAt: serverNow() + len, len }
  });
}

async function mirrorLocks() {
  const want = {};
  seatIds().forEach((id) => { if (typeof picks[id] === "number") want[id] = true; });
  const have = t5().locked || {};
  const same = Object.keys(want).length === Object.keys(have).length && Object.keys(want).every((k) => have[k] === true);
  if (!same) await update(ref(db, path() + "/" + GAME), { locked: Object.keys(want).length ? want : null });
}

async function reveal(n) {
  if (!once("reveal:" + n)) return;
  clearArm();
  let hands = allHands;
  if (!hands) {
    const snap = await get(ref(db, "secret/" + code + "/t5/h"));
    hands = snap.val() || {};
  }
  if (picksN !== n) picks = {};
  try {
    const fresh = await get(ref(db, "secret/" + code + "/t5/p/" + n));
    const raw = fresh.val() || {};
    Object.keys(raw).forEach((pid) => { if (raw[pid] && typeof raw[pid].c === "number") picks[pid] = raw[pid].c; });
  } catch (e) {}
  const ids = seatIds();
  const shown = {};
  const auto = {};
  const locked = {};
  const patch = {};
  ids.forEach((id) => {
    const hand = handOf(hands[id]);
    let c = picks[id];
    if (typeof c !== "number" || hand.indexOf(c) === -1) {
      if (!hand.length) return;
      c = hand[Math.floor(Math.random() * hand.length)];
      auto[id] = true;
    }
    shown[id] = c;
    locked[id] = true;
    patch["secret/" + code + "/t5/h/" + id + "/" + c] = null;
  });
  if (!Object.keys(shown).length) return;
  const g = path() + "/" + GAME + "/";
  patch[g + "shown"] = shown;
  patch[g + "auto"] = Object.keys(auto).length ? auto : null;
  patch[g + "locked"] = locked;
  const rows = rowsOf(t5().rows);
  const low = R.needsChoice(rows, shown);
  if (low) {
    const len = secs() * 1000;
    patch[g + "stage"] = "row";
    patch[g + "chooser"] = low.p;
    patch[g + "rowPick"] = null;
    patch[g + "timer"] = { status: "run", endsAt: serverNow() + len, len };
    await update(ref(db), patch);
    return;
  }
  await place(rows, shown, null, patch);
}

async function place(rows, shown, choice, patch) {
  const res = R.resolve(rows, shown, choice);
  const bulls = Object.assign({}, t5().bulls || {});
  const got = Object.assign({}, t5().got || {});
  seatIds().forEach((id) => {
    bulls[id] = (bulls[id] || 0) + (res.got[id] || 0);
    got[id] = (got[id] || 0) + (res.got[id] || 0);
  });
  const steps = res.plays.length + res.plays.filter((p) => p.take).length;
  const nextAt = serverNow() + REVEAL_MS + steps * STEP_MS + HOLD_MS;
  const g = path() + "/" + GAME + "/";
  patch = patch || {};
  patch[g + "stage"] = "place";
  patch[g + "prev"] = rows;
  patch[g + "rows"] = res.rows;
  patch[g + "plays"] = res.plays;
  patch[g + "shown"] = shown;
  patch[g + "bulls"] = bulls;
  patch[g + "got"] = got;
  patch[g + "chooser"] = "";
  patch[g + "rowPick"] = null;
  patch[g + "timer"] = null;
  patch[g + "nextAt"] = nextAt;
  await update(ref(db), patch);
}

async function placeFromRow(n, choice) {
  if (!once("place:" + n)) return;
  clearArm();
  await place(rowsOf(t5().rows), cardsMap(t5().shown), choice, null);
}

async function advance(key) {
  if (!once(key)) return;
  const s = t5();
  if (s.stage === "place") {
    if ((s.turn || 0) < R.HAND) { await nextTurn(); return; }
    await update(ref(db, path() + "/" + GAME), { stage: "scored", nextAt: serverNow() + SCORED_MS });
    return;
  }
  if (s.stage === "scored") {
    const top = Math.max.apply(null, seatIds().map(bullsOf).concat([0]));
    if (top >= target()) { await finish(); return; }
    await dealHand();
  }
}

async function finish() {
  clearArm();
  const patch = {};
  const g = path() + "/" + GAME + "/";
  patch[g + "stage"] = "over";
  patch[g + "timer"] = null;
  patch[g + "nextAt"] = null;
  patch[g + "chooser"] = "";
  patch[g + "rowPick"] = null;
  patch["secret/" + code + "/t5"] = null;
  await update(ref(db), patch);
}

async function pumpEngine() {
  if (!isHost()) return;
  if (window.GnLife && window.GnLife.frozen()) return;
  if (engineBusy) { engineAgain = true; return; }
  engineBusy = true;
  try {
    do {
      engineAgain = false;
      const s = t5();
      const stage = s.stage || "lobby";
      const n = s.n || 0;
      if ((stage === "lobby" || stage === "over") && s.start && s.start > lastStart) {
        lastStart = s.start;
        /* Ignore a stale start left over from an earlier game. */
        if (s.start < serverNow() - 30000) continue;
        if (seatCandidates() >= 2) await startGame();
      } else if (stage === "pick") {
        watchPicks();
        await mirrorLocks();
        const ids = seatIds();
        if (ids.length && ids.every((id) => typeof picks[id] === "number")) await reveal(n);
        else if (s.timer && s.timer.endsAt) arm("pick:" + n, s.timer.endsAt, () => reveal(n));
      } else if (stage === "row") {
        if (s.rowPick && typeof s.rowPick.r === "number") await placeFromRow(n, s.rowPick.r);
        else if (s.timer && s.timer.endsAt) arm("row:" + n, s.timer.endsAt, () => placeFromRow(n, null));
      } else if (stage === "place" || stage === "scored") {
        const key = stage + ":" + n + ":" + (s.hand || 0);
        if (s.nextAt) arm(key, s.nextAt, () => advance(key));
      }
    } while (engineAgain);
  } catch (e) {
    console.warn(e);
  }
  engineBusy = false;
  if (engineAgain) pumpEngine();
}

function seatCandidates() { return Math.min(MAX_SEATS, Object.keys((room && room.players) || {}).length); }

/* ---------- player actions ---------- */

async function lockIn(card) {
  const s = t5();
  if (s.stage !== "pick" || !isSeated() || myPick != null) return;
  if (!myHand || myHand.indexOf(card) === -1) return;
  try {
    await set(ref(db, "secret/" + code + "/t5/p/" + (s.n || 0) + "/" + uid), { c: card, at: serverTimestamp() });
  } catch (e) {
    setError("Couldn't lock that in. Try again.");
  }
}

async function chooseRow(r) {
  const s = t5();
  if (s.stage !== "row" || s.chooser !== uid) return;
  try {
    await set(ref(db, path() + "/" + GAME + "/rowPick"), { r, at: serverTimestamp() });
  } catch (e) { setError("Couldn't pick that row. Try again."); }
}

async function setOption(key, value) {
  if (!isHost() || (t5().stage && t5().stage !== "lobby" && t5().stage !== "over")) return;
  await update(ref(db, path() + "/" + GAME), { [key]: value });
}

async function askStart() {
  if (!isHost()) return;
  await set(ref(db, path() + "/" + GAME + "/start"), serverTimestamp());
}

/* ---------- render ---------- */

function clockText() {
  const t = t5().timer;
  if (!t || !t.endsAt) return "";
  const left = Math.max(0, Math.ceil((t.endsAt - serverNow()) / 1000));
  return left + "s";
}

function handHtml(hand, canPick, picked) {
  if (!hand || !hand.length) return "";
  return `<div class="t5-hand${canPick ? "" : " is-wait"}" id="hand">` + hand.map((c) => {
    const cls = (c === sel && canPick ? "is-sel" : "") + (picked === c ? " is-picked" : "");
    return cardHtml(c, cls, `data-card="${c}" ${canPick ? "" : "disabled"}`);
  }).join("") + "</div>";
}

/* Lean phone (TV connected): the TV shows the four rows, scores and who
   played what. This phone is the hand, one Lock in button and a timer. */
const lean = () => !!(window.GnHud && GnHud.tv());
const ic = (n) => (window.GnHud ? GnHud.icon(n) : "");
function waitT5(icn, label, pid) {
  const dot = pid ? `<span class="gn-wait-dot" style="background:${avColor(pid)}"></span>` : `<span class="gn-wait-big">${ic(icn)}</span>`;
  return `<div class="gn-wait" role="status">${dot}${pid ? `<p class="gn-wait-name">${esc(nameOf(pid))}</p>` : ""}<p class="gn-wait-sub">${pid ? ic(icn) : ""}<span>${esc(label)}</span></p></div>`;
}
function avColor(pid) {
  const row = room && room.players && room.players[pid];
  return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0];
}
let lastAuto = "";
function hudSync(stage) {
  if (!window.GnHud) return;
  const s = t5();
  const chips = [];
  if (stage === "lobby") {
    chips.push({ id: "users", icon: "users", text: String(Object.keys(room.players || {}).length), label: "Players" });
    if (code) chips.push({ id: "code", icon: "key", text: code, label: "Room code" });
  } else if (isSeated() && stage !== "over") {
    chips.push({ id: "turn", icon: "flag", text: (s.turn || 1) + "/" + R.HAND, label: "Turn " + (s.turn || 1) + " of " + R.HAND });
    chips.push({ id: "bulls", icon: "bull", text: String(bullsOf(uid)), label: "Your bulls" });
    const t = s.timer;
    if ((stage === "pick" || stage === "row") && t && t.endsAt) chips.push({ id: "timer", label: "Time left", ring: { endsAt: t.endsAt, total: secs(), now: serverNow } });
  }
  GnHud.set({ tv: !!room.tvId, ingame: stage !== "lobby", chips });
  const auto = stage === "place" && (s.auto || {})[uid] ? (s.n || 0) + ":" + (s.turn || 0) : "";
  if (auto && auto !== lastAuto && GnHud.tv()) GnHud.toast("Time ran out. Played " + (cardsMap(s.shown)[uid] || "a random card"), { tone: "bad", icon: "clock" });
  lastAuto = auto;
}
function renderPickLean() {
  const s = t5();
  if (!isSeated()) return renderPick(true);
  if (myHand == null) return `<p class="t5-status">Loading your hand\u2026</p>`;
  if ((s.n || 0) !== selN) { sel = 0; selN = s.n || 0; }
  const waiting = seatIds().filter((id) => !(s.locked || {})[id]).length;
  if (myPick != null) {
    return `<p class="t5-status is-lean">${ic("check")} ${myPick} locked${waiting ? " \u00b7 " + waiting + " to go" : ""}</p>${handHtml(myHand, false, myPick)}`;
  }
  return `${handHtml(myHand, true, null)}
    <div class="gn-dock"><button type="button" class="btn btn-gold t5-go" id="lock" ${sel ? "" : "disabled"}>${sel ? ic("check") + " Lock in " + sel : "Pick a card"}</button></div>`;
}
function renderRowLean() {
  const s = t5();
  const rows = rowsOf(s.rows);
  if (s.chooser === uid) return `<p class="t5-status is-lean">${ic("bull")} Take a row</p>${miniRows(rows, true)}`;
  return waitT5("eye", "Picking a row", s.chooser);
}
function renderScoredLean() {
  const s = t5();
  const got = (s.got || {})[uid] || 0;
  return waitT5(got ? "bull" : "check", isSeated() ? (got ? "+" + got + " bull" + (got === 1 ? "" : "s") : "Safe") : "Hand done");
}

function renderLobby() {
  const players = room.players || {};
  const ids = Object.keys(players).sort((a, b) => ((players[a] || {}).joined || 0) - ((players[b] || {}).joined || 0));
  const list = ids.map((id) => esc(nameOf(id)) + (id === room.hostId ? " (host)" : "")).join(", ") || "Waiting";
  const host = isHost();
  const chips = (key, values, now, unit) => values.map((v) =>
    `<button type="button" class="t5-chip${v === now ? " is-on" : ""}" data-opt="${key}" data-val="${v}" ${host ? "" : "disabled"}>${v}${unit}</button>`
  ).join("");
  if (lean()) {
    const pills = ids.map((id) => `<li class="${id === uid ? "is-me" : ""}"><i style="background:${avColor(id)}"></i>${esc(nameOf(id))}${id === room.hostId ? ic("crown") : ""}</li>`).join("");
    return `<ul class="gn-people">${pills}</ul>
      ${host ? `<div class="t5-opt"><span class="t5-opt-ic" aria-label="Play to">${ic("target")}</span><div class="t5-chips">${chips("target", TARGETS, target(), "")}</div></div>
      <div class="t5-opt"><span class="t5-opt-ic" aria-label="Turn timer">${ic("clock")}</span><div class="t5-chips">${chips("secs", TIMERS, secs(), "s")}</div></div>` : `<p class="gn-wait-sub">${ic("target")} ${target()} \u00b7 ${ic("clock")} ${secs()}s</p>`}
      ${host ? `<div class="gn-dock"><button type="button" class="btn btn-gold t5-go" id="start" ${ids.length >= 2 ? "" : "disabled"}>${ic("play")} Start</button></div>`
      : `<p class="gn-wait-sub gn-dock">${ic("clock")} Waiting for the host</p>`}`;
  }
  return `
    <p class="t5-status">${ids.length} in: ${list}</p>
    ${ids.length > MAX_SEATS ? `<p class="fine t-left">Up to ${MAX_SEATS} play. The first ${MAX_SEATS} in get seats.</p>` : ""}
    <h2 class="section-label">Play to</h2>
    <div class="t5-chips">${chips("target", TARGETS, target(), "")}</div>
    <h2 class="section-label">Turn timer</h2>
    <div class="t5-chips">${chips("secs", TIMERS, secs(), "s")}</div>
    ${host ? `<button type="button" class="btn btn-gold t5-go" id="start" ${ids.length >= 2 ? "" : "disabled"}>Start game</button>
      ${ids.length < 2 ? `<p class="fine">Need at least 2 players.</p>` : ""}`
      : `<p class="t5-status">Waiting for the host to start.</p>`}`;
}

function renderPick(noLean) {
  if (lean() && !noLean) return renderPickLean();
  const s = t5();
  if (!isSeated()) return `<p class="t5-status">${seatIds().length >= MAX_SEATS ? "This game is full (10 players)." : "This game started before you joined."} You'll get a seat next game.</p>`;
  if (myHand == null) return `<p class="t5-status">Loading your hand…</p>`;
  if ((s.n || 0) !== selN) { sel = 0; selN = s.n || 0; }
  const rows = rowsOf(s.rows);
  const waiting = seatIds().filter((id) => !(s.locked || {})[id]).length;
  if (myPick != null) {
    return `<p class="t5-head">Turn ${s.turn || 1} of ${R.HAND}<span class="t5-clock" id="clock">${clockText()}</span></p>
      ${miniRows(rows)}
      <p class="t5-status">Locked in ${myPick}. ${waiting ? "Waiting on " + waiting + (waiting === 1 ? " player." : " players.") : "Revealing…"}</p>
      ${handHtml(myHand, false, myPick)}`;
  }
  return `<p class="t5-head">Turn ${s.turn || 1} of ${R.HAND}<span class="t5-clock" id="clock">${clockText()}</span></p>
    ${miniRows(rows)}
    ${handHtml(myHand, true, null)}
    <button type="button" class="btn btn-gold t5-go" id="lock" ${sel ? "" : "disabled"}>${sel ? "Lock in " + sel : "Pick a card"}</button>`;
}

function renderRow() {
  if (lean()) return renderRowLean();
  const s = t5();
  const shown = cardsMap(s.shown);
  const rows = rowsOf(s.rows);
  if (s.chooser === uid) {
    return `<p class="t5-head">Take a row<span class="t5-clock" id="clock">${clockText()}</span></p>
      <p class="t5-status">Your ${shown[uid]} is lower than every row. Take one; your card starts it fresh.</p>
      ${miniRows(rows, true)}
      <p class="fine t-left">If time runs out, you take the row with the fewest bulls.</p>`;
  }
  return `<p class="t5-status">${esc(nameOf(s.chooser))} played ${shown[s.chooser] || "a low card"} and is picking a row.</p>
    ${miniRows(rows)}${handHtml(myHand, false, null)}`;
}

function renderPlace() {
  if (lean()) return waitT5("eye", "Watch the TV");
  const s = t5();
  const auto = (s.auto || {})[uid];
  return `<p class="t5-status">${auto ? "Time ran out, so you played " + (cardsMap(s.shown)[uid] || "a random card") + ". " : ""}Watch the TV.</p>
    ${handHtml(myHand, false, null)}`;
}

function renderScored() {
  if (lean()) return renderScoredLean();
  const s = t5();
  const got = (s.got || {})[uid] || 0;
  const ids = seatIds().slice().sort((a, b) => bullsOf(a) - bullsOf(b));
  const list = ids.map((id) => `<li${id === uid ? ' class="is-me"' : ""}><span>${esc(nameOf(id))}</span><b>${bullsOf(id)}</b></li>`).join("");
  return `<p class="t5-head">Hand ${s.hand || 1} done</p>
    ${isSeated() ? `<p class="t5-status">You took ${got} bull${got === 1 ? "" : "s"} this hand.</p>` : ""}
    <ol class="t5-board">${list}</ol>
    <p class="fine t-left">First to ${target()} ends the game. Lowest wins.</p>`;
}

function renderOver() {
  const ids = seatIds();
  if (!ids.length) return `<p class="t5-status">Thanks for playing.</p>`;
  const low = Math.min.apply(null, ids.map(bullsOf));
  const winners = ids.filter((id) => bullsOf(id) === low).map(nameOf);
  const sorted = ids.slice().sort((a, b) => bullsOf(a) - bullsOf(b));
  const list = sorted.map((id) => `<li${id === uid ? ' class="is-me"' : ""}><span>${esc(nameOf(id))}</span><b>${bullsOf(id)}</b></li>`).join("");
  return `<p class="t5-head">${esc(winners.join(" & "))} win${winners.length === 1 ? "s" : ""}!</p>
    <ol class="t5-board">${list}</ol>
    ${isHost() ? `<h2 class="section-label">Play to</h2><div class="t5-chips">${TARGETS.map((v) => `<button type="button" class="t5-chip${v === target() ? " is-on" : ""}" data-opt="target" data-val="${v}">${v}</button>`).join("")}</div>
      <button type="button" class="btn btn-gold t5-go" id="start">Play again</button>` : `<p class="t5-status">The host can start another game.</p>`}`;
}

function remoteHtml() {
  if (!isHost()) return "";
  const stage = t5().stage || "lobby";
  if (lean()) {
    /* End game is gone: the Back arrow already offers Pause or Quit. */
    if (stage === "scored") return `<div class="gn-icons"><button type="button" class="btn btn-gold is-wide" id="h-next">${ic("skip")} Next hand</button></div>`;
    if (stage === "over") return `<div class="gn-icons"><button type="button" class="btn btn-ghost is-wide" id="h-lobby">${ic("users")} Lobby</button></div>`;
    return "";
  }
  const bits = [];
  if (stage === "scored") bits.push(`<button type="button" class="btn btn-ghost" id="h-next">Next hand</button>`);
  if (stage === "over") bits.push(`<button type="button" class="btn btn-ghost" id="h-lobby">Back to lobby</button>`);
  if (stage === "pick" || stage === "row" || stage === "place" || stage === "scored") {
    bits.push(`<button type="button" class="btn btn-ghost t5-end" id="h-end">End game</button>`);
  }
  return bits.join("");
}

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
    const next = await mod.quickHostRoom("take5tv");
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
  const s = t5();
  const stage = s.stage || "lobby";
  els["room-code"].textContent = "Room " + code;
  els["t5-me"].textContent = stage !== "lobby" && isSeated() ? "Your bulls: " + bullsOf(uid) : "";
  hudSync(stage);
  paintQuick(stage);
  let html = "";
  if (stage === "pick") html = renderPick();
  else if (stage === "row") html = renderRow();
  else if (stage === "place") html = renderPlace();
  else if (stage === "scored") html = renderScored();
  else if (stage === "over") html = renderOver();
  else html = renderLobby();
  if (els.view.dataset.html !== html) {
    els.view.innerHTML = html;
    els.view.dataset.html = html;
    bindView();
  }
  const remote = remoteHtml();
  if (els.remote.dataset.html !== remote) {
    els.remote.innerHTML = remote;
    els.remote.dataset.html = remote;
    if ($("h-next")) $("h-next").addEventListener("click", () => advance("scored:" + (t5().n || 0) + ":" + (t5().hand || 0)));
    if ($("h-lobby")) $("h-lobby").addEventListener("click", () => update(ref(db, path() + "/" + GAME), { stage: "lobby" }));
    if ($("h-end")) $("h-end").addEventListener("click", () => { if (confirm("End the game for everyone?")) finish(); });
  }
  show(els.remote, !!remote);
}

function bindView() {
  els.view.querySelectorAll("[data-opt]").forEach((btn) => {
    btn.addEventListener("click", () => setOption(btn.getAttribute("data-opt"), parseInt(btn.getAttribute("data-val"), 10)));
  });
  if ($("start")) $("start").addEventListener("click", () => askStart());
  const hand = $("hand");
  if (hand && !hand.classList.contains("is-wait")) {
    hand.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-card]");
      if (!btn) return;
      sel = parseInt(btn.getAttribute("data-card"), 10);
      render();
    });
  }
  if ($("lock")) $("lock").addEventListener("click", () => { if (sel) lockIn(sel); });
  els.view.querySelectorAll("[data-row]").forEach((btn) => {
    btn.addEventListener("click", () => chooseRow(parseInt(btn.getAttribute("data-row"), 10)));
  });
}

function startTick() {
  if (tick) return;
  tick = setInterval(() => {
    const el = $("clock");
    if (el) el.textContent = clockText();
  }, 500);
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

function boot() {
  show(els.connect, true);
  startTick();
  let started = false;
  onUser((user) => {
    if (!user || !user.uid || started) return;
    started = true;
    uid = user.uid;
    const qCode = normalizeCode(param("room") || param("code"));
    const qName = cleanName(param("name"));
    if (qName && !els["join-name"].value) els["join-name"].value = qName;
    showGate(qCode);
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { saved = null; }
    const name = qName || (saved && saved.code === qCode ? cleanName(saved.name) : "");
    if (qCode.length === 4 && name) joinRoom(qCode, name, param("host") === "1").catch(() => setError("Couldn't join that room. Try again."));
    else if (qCode.length !== 4) quickHost();
  });
  ensureUser().catch(() => {
    show(els.connect, false);
    setError("Couldn't connect. Check your internet.");
    showGate(normalizeCode(param("room")));
  });
}

boot();
