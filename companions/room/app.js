/* Buzzer Room
   Realtime Database shape (kept small on purpose):

   rooms/{CODE}
     createdAt:  ServerValue.TIMESTAMP
     hostId:     anonymous auth uid
     phase:      "armed" | "locked"
     round:      number
     players/{uid}
       name:     string, 1–16
       score:    number
       joined:   ServerValue.TIMESTAMP
     buzzes/{uid}
       at:       ServerValue.TIMESTAMP   ← order by this, never a client clock
       name:     string
       round:    number
     undo/{pushId}
       pid:      player uid
       d:        1 or -1

   First place is the smallest `at` among buzzes for the current round.
   Millisecond gaps are differences of those server timestamps.
   .info/serverTimeOffset corrects any clock this page shows (room age,
   and the 12-hour expiry check). The host phone deletes rooms older
   than 12 hours when it creates a new one.
*/
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  remove,
  push,
  onValue,
  runTransaction,
  query,
  orderByChild,
  endAt,
  limitToLast,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
  authDomain: "game-night-hub-sr.firebaseapp.com",
  databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
  projectId: "game-night-hub-sr",
  appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
  messagingSenderId: "364430667607"
};

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const HOST_LIST = "gn-hosted-rooms";
const HOST_CODE = "gn-host-code";
const PLAYER_KEY = "gn-player";
const UNDO_CAP = 20;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const $ = (id) => document.getElementById(id);
const connectEl = $("connect");
const errorEl = $("error");
const gateEl = $("gate");
const hostEl = $("host");
const playerEl = $("player");
const hostCreateBtn = $("host-create");
const joinForm = $("join-form");
const joinCodeInput = $("join-code");
const joinNameInput = $("join-name");
const joinSubmitBtn = $("join-submit");
const codeEl = $("room-code");
const ageEl = $("room-age");
const phaseEl = $("phase");
const winnerEl = $("winner-name");
const orderEl = $("order");
const playersEl = $("players");
const playersLabel = $("players-label");
const armBtn = $("arm");
const lockBtn = $("lock");
const undoBtn = $("undo");
const newRoomBtn = $("new-room");
const newConfirm = $("new-confirm");
const placeEl = $("place");
const gapEl = $("gap");
const buzzBtn = $("buzz");
const metaEl = $("player-meta");
const boardEl = $("board");

let uid = "";
let role = "";
let activeCode = "";
let myName = "";
let room = null;
let unwatch = null;
let serverOffset = 0;
let offsetKnown = false;
let offsetReadyResolve = null;
const offsetReady = new Promise((resolve) => {
  offsetReadyResolve = resolve;
});
let buzzing = false;
let hostBusy = false;
let staleBusy = false;
let buzzedRound = null;
let orderSig = null;
let playerSig = null;
let boardSig = null;
let scoreChain = Promise.resolve();

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function setError(message) {
  setText(errorEl, message || "");
}

function randomCode() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 4; i += 1) code += letters[bytes[i] % 26];
  return code;
}

function normalizeCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

function cleanName(value) {
  return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}

function showName(value) {
  const name = cleanName(value);
  return name || "Player";
}

function serverNow() {
  return Date.now() + serverOffset;
}

function isExpired(createdAt) {
  if (!offsetKnown || typeof createdAt !== "number" || !(createdAt > 0)) return false;
  return createdAt < serverNow() - TWELVE_HOURS;
}

function formatAge(createdAt) {
  if (!offsetKnown || typeof createdAt !== "number") return "";
  const ms = Math.max(0, serverNow() - createdAt);
  const min = Math.floor(ms / 60000);
  if (min < 1) return "Opened just now";
  if (min < 60) return "Open " + min + " min";
  const hr = Math.floor(min / 60);
  const rem = min % 60;
  if (!rem) return "Open " + hr + " hr";
  return "Open " + hr + " hr " + rem + " min";
}

function formatGap(ms) {
  return "+" + Math.max(0, Math.round(ms)).toLocaleString("en-US") + " ms";
}

/* Order is the server timestamp on each buzz. Client clocks are not an input. */
function buzzRows(data) {
  const round = data && data.round;
  const buzzes = (data && data.buzzes) || {};
  const rows = [];
  Object.keys(buzzes).forEach((pid) => {
    const row = buzzes[pid];
    if (!row || typeof row.at !== "number") return;
    if (row.round !== round) return;
    rows.push({ pid: pid, name: showName(row.name), at: row.at });
  });
  rows.sort((a, b) => (a.at - b.at) || (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0));
  const first = rows.length ? rows[0].at : 0;
  return rows.map((row, index) => ({
    pid: row.pid,
    name: row.name,
    at: row.at,
    place: index + 1,
    gap: row.at - first
  }));
}

function playerRows(players) {
  const rows = [];
  Object.keys(players || {}).forEach((pid) => {
    const row = players[pid] || {};
    rows.push({
      pid: pid,
      name: showName(row.name),
      score: typeof row.score === "number" ? row.score : 0,
      joined: typeof row.joined === "number" ? row.joined : 0
    });
  });
  rows.sort((a, b) => (a.joined - b.joined) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return rows;
}

function readKnown() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HOST_LIST) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && /^[A-Z]{4}$/.test(item.code));
  } catch (e) {
    return [];
  }
}

function writeKnown(list) {
  try {
    localStorage.setItem(HOST_LIST, JSON.stringify(list.slice(-40)));
  } catch (e) {}
}

function remember(code, createdAt) {
  const list = readKnown().filter((item) => item.code !== code);
  list.push({
    code: code,
    createdAt: typeof createdAt === "number" ? createdAt : serverNow()
  });
  writeKnown(list);
}

function forget(code) {
  writeKnown(readKnown().filter((item) => item.code !== code));
}

function readPlayer() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PLAYER_KEY) || "null");
    if (!parsed || !/^[A-Z]{4}$/.test(parsed.code)) return null;
    const name = cleanName(parsed.name);
    if (!name) return null;
    return { code: parsed.code, name: name };
  } catch (e) {
    return null;
  }
}

function watchOffset() {
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    const value = snap.val();
    serverOffset = typeof value === "number" ? value : 0;
    if (!offsetKnown) {
      offsetKnown = true;
      offsetReadyResolve(serverOffset);
    }
    renderAge();
  });
}

function ensureUser() {
  return new Promise((resolve, reject) => {
    let settled = false;
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user || settled) return;
      settled = true;
      unsub();
      resolve(user);
    }, (error) => {
      if (settled) return;
      settled = true;
      try { unsub(); } catch (e) {}
      reject(error);
    });
    signInAnonymously(auth).catch((error) => {
      if (settled) return;
      settled = true;
      try { unsub(); } catch (e) {}
      reject(error);
    });
  });
}

function friendlyError(error) {
  const code = error && error.code;
  if (code === "auth/configuration-not-found") return "Room sign-in isn't set up on this project yet.";
  if (code === "auth/operation-not-allowed") return "Sign-in for rooms is turned off.";
  if (code === "auth/network-request-failed") return "Couldn't reach the buzzer room. Check the connection.";
  if (code === "PERMISSION_DENIED") return "The room turned that down.";
  return "Couldn't connect. Try again.";
}

async function sweep() {
  await offsetReady;
  const cutoff = serverNow() - TWELVE_HOURS;
  const doomed = new Set();
  const localStamp = {};
  readKnown().forEach((item) => {
    localStamp[item.code] = item.createdAt;
    if (typeof item.createdAt === "number" && item.createdAt < cutoff) doomed.add(item.code);
  });
  try {
    const snap = await get(query(ref(db, "rooms"), orderByChild("createdAt"), endAt(cutoff)));
    if (snap.exists()) {
      snap.forEach((child) => {
        if (/^[A-Z]{4}$/.test(child.key || "")) doomed.add(child.key);
      });
    }
  } catch (e) {
    /* Listing /rooms needs a parent read. Current rules may only allow
       rooms/{CODE}. Known codes are still checked one by one. */
  }
  for (const code of doomed) {
    if (code === activeCode) continue;
    try {
      const snap = await get(ref(db, "rooms/" + code));
      if (!snap.exists()) {
        forget(code);
        continue;
      }
      const createdAt = snap.val() && snap.val().createdAt;
      const stamp = typeof createdAt === "number" ? createdAt : localStamp[code];
      if (typeof stamp === "number" && stamp < cutoff) {
        await remove(ref(db, "rooms/" + code));
        forget(code);
      }
    } catch (e) {}
  }
}

function showCodeInUrl(code) {
  try {
    const url = new URL(location.href);
    url.searchParams.set("room", code);
    url.searchParams.delete("code");
    const qs = url.searchParams.toString();
    history.replaceState(null, "", url.pathname + (qs ? "?" + qs : "") + url.hash);
  } catch (e) {}
}

function showGate() {
  role = "";
  activeCode = "";
  room = null;
  gateEl.hidden = false;
  hostEl.hidden = true;
  playerEl.hidden = true;
  document.title = "Buzzer Room · Game Night";
}

function watchRoom(code) {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (activeCode !== code) return;
    if (!snap.exists()) {
      dropRoom("That room is gone.");
      return;
    }
    room = snap.val() || {};
    if (isExpired(room.createdAt)) {
      const wasHost = role === "host";
      dropRoom("That room has expired.");
      if (wasHost) {
        remove(ref(db, "rooms/" + code)).catch(() => {});
        forget(code);
      }
      return;
    }
    if (role === "host" && typeof room.createdAt === "number") remember(code, room.createdAt);
    if (role === "host") clearStaleBuzzes(code, room);
    render();
  }, () => {
    setError("Lost the room connection. Check the network.");
  });
}

function dropRoom(message) {
  const wasHost = role === "host";
  if (unwatch) unwatch();
  unwatch = null;
  if (wasHost) localStorage.removeItem(HOST_CODE);
  else localStorage.removeItem(PLAYER_KEY);
  orderSig = null;
  playerSig = null;
  boardSig = null;
  buzzedRound = null;
  showGate();
  setError(message);
  setGateBusy(false);
}

function enterHost(code) {
  role = "host";
  activeCode = code;
  localStorage.setItem(HOST_CODE, code);
  localStorage.removeItem(PLAYER_KEY);
  showCodeInUrl(code);
  setText(codeEl, code);
  gateEl.hidden = true;
  playerEl.hidden = true;
  hostEl.hidden = false;
  newConfirm.hidden = true;
  document.title = code + " · Buzzer Room";
  setError("");
  watchRoom(code);
}

async function createRoom() {
  if (!uid || hostBusy) return;
  hostBusy = true;
  setGateBusy(true);
  setError("");
  setText(hostCreateBtn, "Opening…");
  try {
    await sweep();
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const code = randomCode();
      const roomRef = ref(db, "rooms/" + code);
      const existing = await get(roomRef);
      if (existing.exists()) {
        const createdAt = existing.val() && existing.val().createdAt;
        if (!isExpired(createdAt)) continue;
        try { await remove(roomRef); } catch (e) { continue; }
      }
      await set(roomRef, {
        createdAt: serverTimestamp(),
        hostId: uid,
        phase: "armed",
        round: 1
      });
      const after = await get(roomRef);
      if (!after.exists() || !after.val() || after.val().hostId !== uid) continue;
      remember(code, serverNow());
      enterHost(code);
      return;
    }
    setError("Couldn't open a room. Try again.");
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    hostBusy = false;
    setText(hostCreateBtn, "Host a room");
    setGateBusy(false);
  }
}

async function joinRoom(code, name) {
  const roomRef = ref(db, "rooms/" + code);
  const snap = await get(roomRef);
  if (!snap.exists()) {
    setError("No room with that code.");
    return false;
  }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) {
    setError("That room has expired. Ask for a new code.");
    return false;
  }
  const playerRef = ref(db, "rooms/" + code + "/players/" + uid);
  const mine = await get(playerRef);
  const previous = mine.exists() ? mine.val() : null;
  const score = previous && typeof previous.score === "number" ? previous.score : 0;
  await set(playerRef, {
    name: name,
    score: score,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp()
  });
  myName = name;
  role = "player";
  activeCode = code;
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: code, name: name }));
  localStorage.removeItem(HOST_CODE);
  showCodeInUrl(code);
  gateEl.hidden = true;
  hostEl.hidden = true;
  playerEl.hidden = false;
  document.title = name + " · " + code;
  setError("");
  watchRoom(code);
  return true;
}

async function onJoin(event) {
  event.preventDefault();
  if (!uid) return;
  const code = normalizeCode(joinCodeInput.value);
  const name = cleanName(joinNameInput.value);
  joinCodeInput.value = code;
  if (code.length !== 4) {
    setError("Enter the 4-letter room code.");
    return;
  }
  if (!name) {
    setError("Add a name.");
    return;
  }
  setGateBusy(true);
  setText(joinSubmitBtn, "Joining…");
  setError("");
  try {
    await joinRoom(code, name);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    setText(joinSubmitBtn, "Join");
    setGateBusy(false);
  }
}

function clearStaleBuzzes(code, data) {
  if (staleBusy || !data || !data.buzzes) return;
  const stale = Object.keys(data.buzzes).filter((pid) => {
    const row = data.buzzes[pid];
    return !row || row.round !== data.round;
  });
  if (!stale.length) return;
  staleBusy = true;
  Promise.all(stale.map((pid) => remove(ref(db, "rooms/" + code + "/buzzes/" + pid))))
    .catch(() => {})
    .finally(() => { staleBusy = false; });
}

function buzzFeedback() {
  const sound = window.HubSound;
  try {
    if (sound) {
      if (!sound.quiet()) {
        sound.play([{ freq: 196, dur: 0.07 }, { freq: 523, at: 0.08, dur: 0.16 }]);
      } else {
        sound.flash();
      }
      sound.vibrate([50, 40, 90]);
    } else if (navigator.vibrate) {
      navigator.vibrate([50, 40, 90]);
    }
  } catch (e) {}
}

async function buzz() {
  if (buzzing || role !== "player" || !room || !activeCode) return;
  if (room.phase === "locked") return;
  const round = room.round;
  const mine = room.buzzes && room.buzzes[uid];
  if (mine && mine.round === round && typeof mine.at === "number") return;
  buzzing = true;
  buzzedRound = round;
  renderPlayer();
  try {
    await set(ref(db, "rooms/" + activeCode + "/buzzes/" + uid), {
      at: serverTimestamp(),
      name: myName,
      round: round
    });
    buzzFeedback();
  } catch (e) {
    if (buzzedRound === round) buzzedRound = null;
    setError("The buzz didn't land. Try again.");
  } finally {
    buzzing = false;
    renderPlayer();
  }
}

function enqueueScore(fn) {
  scoreChain = scoreChain.then(fn, fn);
  return scoreChain;
}

async function changeScore(pid, delta) {
  if (role !== "host" || !activeCode || (delta !== 1 && delta !== -1)) return;
  const scoreRef = ref(db, "rooms/" + activeCode + "/players/" + pid + "/score");
  let applied = 0;
  await runTransaction(scoreRef, (current) => {
    const n = typeof current === "number" ? current : 0;
    const next = Math.max(-999, Math.min(9999, n + delta));
    applied = next - n;
    return next;
  });
  if (!applied) return;
  const entry = push(ref(db, "rooms/" + activeCode + "/undo"));
  await set(entry, { pid: pid, d: applied });
  await trimUndo();
}

async function undoScore() {
  if (role !== "host" || !activeCode) return;
  const snap = await get(query(ref(db, "rooms/" + activeCode + "/undo"), limitToLast(1)));
  if (!snap.exists()) return;
  let entry = null;
  let entryRef = null;
  snap.forEach((child) => {
    entry = child.val();
    entryRef = child.ref;
  });
  if (!entry || !entryRef || (entry.d !== 1 && entry.d !== -1)) {
    if (entryRef) await remove(entryRef);
    return;
  }
  const scoreRef = ref(db, "rooms/" + activeCode + "/players/" + entry.pid + "/score");
  await runTransaction(scoreRef, (current) => {
    const n = typeof current === "number" ? current : 0;
    return Math.max(-999, Math.min(9999, n - entry.d));
  });
  await remove(entryRef);
}

async function trimUndo() {
  const snap = await get(query(ref(db, "rooms/" + activeCode + "/undo"), limitToLast(UNDO_CAP + 1)));
  if (!snap.exists()) return;
  const keys = [];
  snap.forEach((child) => keys.push(child.key));
  if (keys.length <= UNDO_CAP) return;
  const extra = keys.length - UNDO_CAP;
  await Promise.all(keys.slice(0, extra).map((key) => remove(ref(db, "rooms/" + activeCode + "/undo/" + key))));
}

async function resetRound() {
  if (role !== "host" || !room || !activeCode || hostBusy) return;
  hostBusy = true;
  renderHost();
  try {
    const round = typeof room.round === "number" ? room.round : 1;
    await update(ref(db), {
      ["rooms/" + activeCode + "/phase"]: "armed",
      ["rooms/" + activeCode + "/round"]: round + 1,
      ["rooms/" + activeCode + "/buzzes"]: null
    });
  } catch (e) {
    setError("Couldn't reset the round. Try again.");
  } finally {
    hostBusy = false;
    renderHost();
  }
}

async function lockBuzzers() {
  if (role !== "host" || !room || !activeCode || room.phase === "locked" || hostBusy) return;
  hostBusy = true;
  renderHost();
  try {
    await set(ref(db, "rooms/" + activeCode + "/phase"), "locked");
  } catch (e) {
    setError("Couldn't lock the buzzers. Try again.");
  } finally {
    hostBusy = false;
    renderHost();
  }
}

function renderAge() {
  if (role !== "host" || !room) return;
  setText(ageEl, formatAge(room.createdAt));
}

function renderOrder(rows) {
  const sig = rows.map((row) => row.pid + ":" + row.at + ":" + row.place).join("|");
  if (sig === orderSig) return;
  orderSig = sig;
  if (!rows.length) {
    orderEl.innerHTML = '<li class="order-empty"><span class="who">No buzzes yet.</span></li>';
    return;
  }
  orderEl.innerHTML = rows.map((row) => {
    const gap = row.place === 1 ? "First" : formatGap(row.gap);
    return '<li class="' + (row.place === 1 ? "is-first" : "") + '" data-place="' + row.place +
      '" data-pid="' + esc(row.pid) + '" data-name="' + esc(row.name) + '" data-at="' + row.at +
      '" data-gap="' + Math.round(row.gap) + '"><span class="place">' + row.place +
      '</span><span class="who">' + esc(row.name) + '</span><span class="gap">' + gap + "</span></li>";
  }).join("");
}

function renderPeople(list, rows, withControls) {
  if (!rows.length) {
    list.innerHTML = '<li class="score"><span class="who">Waiting for players.</span></li>';
    return;
  }
  list.innerHTML = rows.map((row) => {
    const controls = withControls
      ? '<button type="button" class="step" data-pid="' + esc(row.pid) + '" data-d="-1" aria-label="Subtract a point from ' + esc(row.name) + '">−</button>' +
        '<span class="pts">' + row.score + "</span>" +
        '<button type="button" class="step" data-pid="' + esc(row.pid) + '" data-d="1" aria-label="Add a point to ' + esc(row.name) + '">+</button>'
      : '<span class="pts">' + row.score + "</span>";
    return '<li class="score" data-pid="' + esc(row.pid) + '" data-score="' + row.score + '"><span class="who">' +
      esc(row.name) + "</span>" + controls + "</li>";
  }).join("");
}

function renderHost() {
  if (role !== "host" || !room) return;
  const rows = buzzRows(room);
  const people = playerRows(room.players);
  const locked = room.phase === "locked";
  setText(codeEl, activeCode);
  renderAge();
  setText(phaseEl, "Round " + (room.round || 1) + (locked ? " · Locked" : " · Armed"));
  if (rows.length) {
    setText(winnerEl, rows[0].name);
    winnerEl.classList.remove("is-empty");
  } else {
    setText(winnerEl, "—");
    winnerEl.classList.add("is-empty");
  }
  renderOrder(rows);
  setText(playersLabel, people.length ? "Players · " + people.length : "Players");
  const sig = people.map((row) => row.pid + ":" + row.name + ":" + row.score).join("|");
  if (sig !== playerSig) {
    playerSig = sig;
    renderPeople(playersEl, people, true);
  }
  const undoCount = room.undo ? Object.keys(room.undo).length : 0;
  undoBtn.disabled = hostBusy || undoCount === 0;
  armBtn.disabled = hostBusy;
  lockBtn.disabled = hostBusy || locked;
  setText(lockBtn, locked ? "Locked" : "Lock");
}

function renderPlayer() {
  if (role !== "player" || !room) return;
  const rows = buzzRows(room);
  const people = playerRows(room.players);
  const mine = rows.filter((row) => row.pid === uid)[0];
  const locked = room.phase === "locked";
  const pending = buzzedRound === room.round && !mine;
  buzzBtn.classList.toggle("is-first", !!(mine && mine.place === 1));
  buzzBtn.classList.toggle("is-locked", locked && !mine);
  buzzBtn.disabled = buzzing || locked || !!mine || pending;
  if (mine && mine.place === 1) {
    setText(buzzBtn, "First");
    setText(placeEl, "You were first");
    setText(gapEl, "Fastest on the server clock.");
  } else if (mine) {
    setText(buzzBtn, "#" + mine.place);
    setText(placeEl, "You were #" + mine.place);
    setText(gapEl, formatGap(mine.gap) + " after first");
  } else if (pending) {
    setText(buzzBtn, "…");
    setText(placeEl, "Buzzing");
    setText(gapEl, "Checking the server clock.");
  } else if (locked) {
    setText(buzzBtn, "Locked");
    setText(placeEl, "Buzzers locked");
    setText(gapEl, "Wait for the host to arm the next round.");
  } else {
    setText(buzzBtn, "Buzz");
    setText(placeEl, "Ready");
    setText(gapEl, "First buzz wins.");
  }
  setText(metaEl, myName + " · " + activeCode);
  const sig = people.map((row) => row.pid + ":" + row.name + ":" + row.score).join("|");
  if (sig !== boardSig) {
    boardSig = sig;
    renderPeople(boardEl, people, false);
  }
}

function render() {
  if (role === "host") renderHost();
  else if (role === "player") renderPlayer();
}

function setGateBusy(busy) {
  const ready = !!uid && !busy;
  hostCreateBtn.disabled = !ready;
  joinSubmitBtn.disabled = !ready;
}

function prefillCode() {
  try {
    const params = new URLSearchParams(location.search);
    const code = normalizeCode(params.get("room") || params.get("code") || "");
    if (code.length === 4) joinCodeInput.value = code;
  } catch (e) {}
}

async function resume() {
  const hostCode = localStorage.getItem(HOST_CODE) || "";
  if (/^[A-Z]{4}$/.test(hostCode)) {
    try {
      const snap = await get(ref(db, "rooms/" + hostCode));
      if (snap.exists() && snap.val() && snap.val().hostId === uid && !isExpired(snap.val().createdAt)) {
        enterHost(hostCode);
        return true;
      }
    } catch (e) {}
    localStorage.removeItem(HOST_CODE);
  }
  const saved = readPlayer();
  if (saved) {
    try {
      const ok = await joinRoom(saved.code, saved.name);
      if (ok) return true;
    } catch (e) {}
    localStorage.removeItem(PLAYER_KEY);
    setError("");
  }
  return false;
}

function bindUi() {
  hostCreateBtn.addEventListener("click", () => { createRoom(); });
  joinForm.addEventListener("submit", onJoin);
  joinCodeInput.addEventListener("input", () => {
    const next = normalizeCode(joinCodeInput.value);
    if (joinCodeInput.value !== next) joinCodeInput.value = next;
  });
  armBtn.addEventListener("click", () => { resetRound(); });
  lockBtn.addEventListener("click", () => { lockBuzzers(); });
  undoBtn.addEventListener("click", () => {
    enqueueScore(() => undoScore()).catch(() => setError("Couldn't undo that."));
  });
  playersEl.addEventListener("click", (event) => {
    const button = event.target.closest("[data-d]");
    if (!button) return;
    const pid = button.getAttribute("data-pid");
    const delta = Number(button.getAttribute("data-d"));
    if (!pid) return;
    enqueueScore(() => changeScore(pid, delta)).catch(() => setError("Couldn't update the score."));
  });
  buzzBtn.addEventListener("click", () => { buzz(); });
  newRoomBtn.addEventListener("click", () => { newConfirm.hidden = false; });
  $("new-room-no").addEventListener("click", () => { newConfirm.hidden = true; });
  $("new-room-yes").addEventListener("click", () => {
    newConfirm.hidden = true;
    if (unwatch) unwatch();
    unwatch = null;
    orderSig = null;
    playerSig = null;
    boardSig = null;
    showGate();
    createRoom();
  });
  setInterval(renderAge, 20000);
}

bindUi();
prefillCode();
watchOffset();

ensureUser().then(async (user) => {
  uid = user.uid;
  await offsetReady;
  connectEl.hidden = true;
  const back = await resume();
  if (!back) {
    showGate();
    setGateBusy(false);
  }
}).catch((error) => {
  connectEl.hidden = true;
  setGateBusy(true);
  hostCreateBtn.disabled = true;
  joinSubmitBtn.disabled = true;
  setError(friendlyError(error));
});
