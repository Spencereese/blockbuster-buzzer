/* Buzzer Room
   Realtime Database shape (kept small on purpose):

   rooms/{CODE}
     createdAt:  ServerValue.TIMESTAMP
     hostId:     anonymous auth uid
     phase:      "armed" | "locked"
     round:      number
     game:       "buzzer" | "spontuneous" | "room"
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
     timer:
       status:   "run" | "pause"
       endsAt:   server ms when the countdown hits 0 (Date.now + serverTimeOffset)
       remainMs: ms left while paused, and the length while running

   First place is the smallest `at` among buzzes for the current round.
   Millisecond gaps are differences of those server timestamps.
   .info/serverTimeOffset corrects any clock this page shows (room age,
   and the 12-hour expiry check). The host phone deletes rooms older
   than 12 hours when it creates a new one.
*/
import { db, auth, ensureUser, displayName, iconField, validIcon } from "../../auth.js";
import {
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
import { handOff, autoHost as autoHostSync, takeHost, markOnline, claimSeat } from "../hostsync.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const UNDO_CAP = 20;
let hostListKey = "gn-hosted-rooms";
let hostCodeKey = "gn-host-code";
let playerKey = "gn-player";
let gameId = "room";
let embeddedMode = "";
let roomRoot = null;
let statusHook = null;
let started = false;

const $ = (id) => document.getElementById(id);
let connectEl = null;
let errorEl = null;
let gateEl = null;
let hostEl = null;
let playerEl = null;
let hostCreateBtn = null;
let joinForm = null;
let joinCodeInput = null;
let joinNameInput = null;
let joinSubmitBtn = null;
let codeEl = null;
let ageEl = null;
let phaseEl = null;
let winnerEl = null;
let orderEl = null;
let playersEl = null;
let playersLabel = null;
let armBtn = null;
let lockBtn = null;
let undoBtn = null;
let newRoomBtn = null;
let newConfirm = null;
let placeEl = null;
let gapEl = null;
let buzzBtn = null;
let metaEl = null;
let boardEl = null;

function grabEls() {
  connectEl = $("connect");
  errorEl = $("error");
  gateEl = $("gate");
  hostEl = $("host");
  playerEl = $("player");
  hostCreateBtn = $("host-create");
  joinForm = $("join-form");
  joinCodeInput = $("join-code");
  joinNameInput = $("join-name");
  joinSubmitBtn = $("join-submit");
  codeEl = $("room-code");
  ageEl = $("room-age");
  phaseEl = $("phase");
  winnerEl = $("winner-name");
  orderEl = $("order");
  playersEl = $("players");
  playersLabel = $("players-label");
  armBtn = $("arm");
  lockBtn = $("lock");
  undoBtn = $("undo");
  newRoomBtn = $("new-room");
  newConfirm = $("new-confirm");
  placeEl = $("place");
  gapEl = $("gap");
  buzzBtn = $("room-buzz-btn");
  metaEl = $("player-meta");
  boardEl = $("board");
  fairTimeEl = $("fair-time");
  fairReadoutEl = $("fair-readout");
  fairGoBtn = $("fair-go");
  fairStopBtn = $("fair-stop");
  fairCustomEl = $("fair-custom");
  fairPresetsEl = $("fair-presets");
}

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
let fairTimeEl = null;
let fairReadoutEl = null;
let fairGoBtn = null;
let fairStopBtn = null;
let fairCustomEl = null;
let fairPresetsEl = null;
let fairClock = 0;
let fairEnds = 0;
let fairSec = null;
let fairDone = false;
let fairBusy = false;
let fairFlashTimer = 0;
let fairSeconds = 30;
let autoHost = false;
let pendingCode = "";
let pendingName = "";
let fromHomeJoin = false;
let liveCode = "";
let readyRound = null;
let readyAt = 0;
let sawClosed = false;
let pendingReaction = null;
const SETTLED_KEY = "gn-settled-rounds";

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
/* A missing field shakes and glows red in place; nothing else moves. */
function badField(input) {
  if (!input) return;
  input.classList.remove("is-bad");
  void input.offsetWidth;
  input.classList.add("is-bad");
  try { input.focus(); } catch (e) {}
  const clear = () => { input.classList.remove("is-bad"); input.removeEventListener("input", clear); };
  input.addEventListener("input", clear);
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
  if (window.GnPlayers && window.GnPlayers.normalizeCode) return window.GnPlayers.normalizeCode(value, window.GnPlayers.JOIN_ALPHABET);
  return String(value || "").toUpperCase().replace(/0/g, "O").replace(/1/g, "I").replace(/[^A-Z]/g, "").slice(0, 4);
}

function nameTaken(players, name) {
  if (window.GnPlayers) return window.GnPlayers.plan(players, name, uid, serverNow()).kind === "taken";
  const want = cleanName(name).toLowerCase();
  if (!want) return false;
  return Object.keys(players || {}).some((pid) => {
    if (pid === uid) return false;
    const row = players[pid] || {};
    if (row.on === false) return false;
    return cleanName(row.name).toLowerCase() === want;
  });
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
  if (min < 60) return "Opened " + min + " min ago";
  const hr = Math.floor(min / 60);
  const rem = min % 60;
  if (!rem) return "Opened " + hr + " hr ago";
  return "Opened " + hr + " hr " + rem + " min ago";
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
      emo: validIcon(row.icon) ? row.icon + " " : "",
      score: typeof row.score === "number" ? row.score : 0,
      joined: typeof row.joined === "number" ? row.joined : 0
    });
  });
  rows.sort((a, b) => (a.joined - b.joined) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return rows;
}

function readKnown() {
  try {
    const parsed = JSON.parse(localStorage.getItem(hostListKey) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && /^[A-Z]{4}$/.test(item.code));
  } catch (e) {
    return [];
  }
}

function writeKnown(list) {
  try {
    localStorage.setItem(hostListKey, JSON.stringify(list.slice(-40)));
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
    const parsed = JSON.parse(localStorage.getItem(playerKey) || "null");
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

function statsBump(patch) {
  const hub = window.HubStats;
  if (!hub || !hub.bump) return;
  try { hub.bump(patch); } catch (e) {}
}

function hasSettled(key) {
  try {
    const list = JSON.parse(localStorage.getItem(SETTLED_KEY) || "[]");
    return Array.isArray(list) && list.indexOf(key) !== -1;
  } catch (e) {
    return false;
  }
}

function markSettled(key) {
  try {
    const list = JSON.parse(localStorage.getItem(SETTLED_KEY) || "[]");
    const next = (Array.isArray(list) ? list : []).filter((item) => item !== key);
    next.push(key);
    localStorage.setItem(SETTLED_KEY, JSON.stringify(next.slice(-40)));
  } catch (e) {}
}

function prefillJoinName() {
  if (!joinNameInput || joinNameInput.value) return;
  const name = displayName();
  if (name) joinNameInput.value = name;
}

function friendlyError(error) {
  const code = error && error.code;
  if (code === "auth/configuration-not-found") {
    console.error(code, error && error.message);
    return "Can't open a room right now. Try again later.";
  }
  if (code === "auth/operation-not-allowed") return "Rooms aren't available right now.";
  if (code === "auth/network-request-failed") return "Couldn't reach the room. Check your connection.";
  if (code === "PERMISSION_DENIED") return "This room isn't allowing that.";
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

function gameLabel(id) {
  if (id === "buzzer") return "Blockbuster";
  if (id === "spontuneous") return "Spontuneous";
  return "";
}

function setTitle(text) {
  if (embeddedMode) return;
  document.title = text;
}

function barTitle(text) {
  const title = document.querySelector(".game-bar-title");
  if (title) title.textContent = text;
}

/* A code typed on the home Join box should come back there, not sit on this page. */
function sendHome(code) {
  const url = new URL("../../index.html", location.href);
  url.searchParams.set("badcode", "1");
  if (code) url.searchParams.set("code", code);
  location.replace(url.href);
}

function applyRoomGame(game) {
  const requested = game === "buzzer" || game === "spontuneous" ? game : "";
  const onRoomPage = document.body && document.body.getAttribute("data-companion") === "room";
  const target = requested || (onRoomPage ? "room" : (gameId === "buzzer" || gameId === "spontuneous" ? gameId : ""));
  if (target && window.HubTheme && document.documentElement.getAttribute("data-theme") !== target) {
    const found = window.HubTheme.find(target);
    if (found) window.HubTheme.apply(found);
  }
  if (onRoomPage && (requested === "buzzer" || requested === "spontuneous")) {
    const title = document.querySelector(".game-bar-title");
    if (title) title.textContent = requested === "buzzer" ? "Blockbuster" : "Spontuneous";
  }
}

function setBarLabel(text) {
  setText($("room-bar-label"), text);
  if (roomRoot) roomRoot.setAttribute("aria-label", text);
}

function paintClose() {
  const closeBtn = $("room-close");
  if (!closeBtn) return;
  closeBtn.setAttribute("aria-label", role === "host" ? "Leave lobby" : "Leave");
}

function emitStatus() {
  if (typeof statusHook !== "function") return;
  const rows = room ? buzzRows(room) : [];
  statusHook({
    role: role,
    code: activeCode,
    winner: rows.length ? rows[0].name : "",
    phase: room && room.phase ? room.phase : "",
    open: !(roomRoot && roomRoot.hidden)
  });
}

function showGate() {
  stopFairClock();
  liveCode = "";
  role = "";
  activeCode = "";
  room = null;
  gateEl.hidden = false;
  hostEl.hidden = true;
  playerEl.hidden = true;
  setBarLabel("Join");
  paintClose();
  barTitle("Buzzer Room");
  setTitle("Buzzer Room · Game Night");
  emitStatus();
  prefillJoinName();
}

/* Room lifecycle (gn-life.js): Pause / Quit and the Home button. */
function lifeSync() {
  if (!window.GnLife || !room || !activeCode || !role) return;
  window.GnLife.sync(room, {
    side: "phone", code: activeCode, uid, game: room.game || gameId, stage: "play",
    inGame: Object.keys(room.players || {}).length > 0, over: false,
    isHost: role === "host", hostQuit: false, onLeave: () => leaveSeat(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: () => Date.now() + serverOffset, node: "timer",
    write: (patch) => update(ref(db, "rooms/" + activeCode), patch)
  });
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
    if (role === "player" && TV_GAMES.indexOf(room.game) !== -1 && room.game !== gameId) {
      location.replace(gameUrl(room.game, code, myName));
      return;
    }
    applyRoomGame(room.game || gameId);
    render();
    lifeSync();
    considerHost();
  }, () => {
    setError("Lost the room connection. Check your connection.");
  });
}

function stopFairClock() {
  if (fairClock) {
    clearInterval(fairClock);
    fairClock = 0;
  }
  clearTimeout(fairFlashTimer);
  document.body.classList.remove("is-fair-flash");
}

function touchSeat(code, name) {
  const row = (room && room.players && room.players[uid]) || {};
  const patch = { name: row.name || name || "Host", on: true, offAt: null };
  if (typeof row.score !== "number") patch.score = 0;
  if (typeof row.joined !== "number") patch.joined = serverTimestamp();
  update(ref(db, "rooms/" + code + "/players/" + uid), patch).catch(() => {});
  markOnline(code, uid);
}

/* A seated host whose phone has dropped. A host with no player row is the
   older buzzer seat and is still in charge. */
function hostLeft(data) {
  const G = window.GnHost;
  if (!data || !data.hostId || !G) return !data || !data.hostId;
  const row = data.players && data.players[data.hostId];
  if (!row) return false;
  return G.isGone(row, Date.now());
}

let hostClaim = false;
function becomeHost() {
  if (role === "host") return;
  role = "host";
  if (gateEl) gateEl.hidden = true;
  if (playerEl) playerEl.hidden = true;
  if (hostEl) hostEl.hidden = false;
  try {
    localStorage.setItem(hostCodeKey, activeCode);
    localStorage.removeItem(playerKey);
  } catch (e) {}
  setBarLabel("Lobby");
  paintClose();
  render();
}

async function considerHost() {
  if (!room || !uid || !activeCode || hostClaim || !window.GnHost) return;
  if (room.hostId === uid) { becomeHost(); return; }
  if (role !== "player") return;
  const row = room.players && room.hostId && room.players[room.hostId];
  const empty = !room.hostId;
  const gone = !!(row && window.GnHost.isGone(row, Date.now()));
  if (!empty && !gone) return;
  hostClaim = true;
  try {
    if (empty) await autoHostSync(activeCode, uid, room, Date.now());
    else await takeHost(activeCode, uid, room);
  } catch (e) {}
  hostClaim = false;
}

async function leaveSeat() {
  const code = activeCode;
  const data = room;
  const was = role;
  try {
    if (was === "host" && data && data.hostId === uid) await handOff(code, uid, data, Date.now());
    if (code && uid) await remove(ref(db, "rooms/" + code + "/players/" + uid));
  } catch (e) {}
  try { localStorage.removeItem(was === "host" ? hostCodeKey : playerKey); } catch (e2) {}
}

function dropRoom(message) {
  const wasHost = role === "host";
  stopFairClock();
  fairEnds = 0;
  fairDone = false;
  fairSec = null;
  if (unwatch) unwatch();
  unwatch = null;
  if (wasHost) localStorage.removeItem(hostCodeKey);
  else localStorage.removeItem(playerKey);
  orderSig = null;
  playerSig = null;
  boardSig = null;
  buzzedRound = null;
  showGate();
  setError(message);
  setGateBusy(false);
}

function enterHost(code) {
  if (liveCode && liveCode !== code) liveCode = "";
  role = "host";
  activeCode = code;
  localStorage.setItem(hostCodeKey, code);
  localStorage.removeItem(playerKey);
  showCodeInUrl(code);
  setText(codeEl, code);
  gateEl.hidden = true;
  playerEl.hidden = true;
  hostEl.hidden = false;
  newConfirm.hidden = true;
  setBarLabel("Lobby");
  paintClose();
  setTitle(code + " · Lobby");
  emitStatus();
  setError("");
  watchRoom(code);
  mountQuick(code);
  touchSeat(code, displayName() || "Host");
}

/* Blockbuster basics: the same room can switch to the app-run game or
   go up on a TV (the TV version is the app-run game). */
const TV_GAMES = ["trivia", "halls", "blockbuster", "take5tv", "vault", "blitz", "wagers", "words", "wheel", "close", "survey", "charades", "dialin", "doodle", "punchline", "priorities", "wtj", "ridgefire", "dungeons", "ringout"];
function gameUrl(game, code, name) {
  const url = new URL("../" + game + "/index.html", location.href);
  url.searchParams.set("room", code);
  if (name) url.searchParams.set("name", name);
  try { if (new URLSearchParams(location.search).get("emu") === "1") url.searchParams.set("emu", "1"); } catch (e) {}
  return url.href;
}
function mountQuick(code) {
  const slot = $("qh-slot");
  if (!slot || gameId !== "buzzer") return;
  import("../quickhost.js").then((qh) => {
    const toGame = () => ({ game: "blockbuster", "blockbuster/stage": "lobby" });
    const go = () => { location.href = gameUrl("blockbuster", activeCode, qh.hostName()); };
    qh.mountTvRow(slot, {
      getCode: () => activeCode,
      board: {
        label: "Play without a board",
        run: async () => {
          await update(ref(db, "rooms/" + activeCode), toGame());
          go();
        }
      },
      beforeTv: toGame,
      afterTv: () => { setTimeout(go, 600); }
    });
  }).catch(() => {});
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
        phase: embeddedMode ? "locked" : "armed",
        round: 1,
        game: gameId
      });
      const after = await get(roomRef);
      if (!after.exists() || !after.val() || after.val().hostId !== uid) continue;
      remember(code, serverNow());
      enterHost(code);
      statsBump({ hosted: 1 });
      return;
    }
    setError("Couldn't open a room. Try again.");
    if (autoHost) showGate();
  } catch (e) {
    setError(friendlyError(e));
    if (autoHost && role !== "host") showGate();
  } finally {
    hostBusy = false;
    setText(hostCreateBtn, embeddedMode ? "Host" : "Host a room");
    setGateBusy(false);
  }
}

async function joinRoom(code, name) {
  const roomRef = ref(db, "rooms/" + code);
  const snap = await get(roomRef);
  if (!snap.exists()) {
    if (fromHomeJoin) {
      fromHomeJoin = false;
      sendHome(code);
      return true;
    }
    setError("No room with that code.");
    return false;
  }
  const data = snap.val() || {};
  applyRoomGame(data.game || gameId);
  if (isExpired(data.createdAt)) {
    if (fromHomeJoin) {
      fromHomeJoin = false;
      sendHome(code);
      return true;
    }
    setError("That room has expired. Ask for a new code.");
    return false;
  }
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const playerRef = ref(db, "rooms/" + code + "/players/" + uid);
  const mine = await get(playerRef);
  const previous = mine.exists() ? mine.val() : null;
  if (!(window.GnHouse && window.GnHouse.rules().unique === false) && nameTaken(data.players, name)) {
    setError("That name is taken.");
    return false;
  }
  const score = previous && typeof previous.score === "number" ? previous.score : 0;
  const claimed = await claimSeat(code, uid, name, {
    now: serverNow(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: {
      name: name,
      score: score,
      joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
      ...iconField()
    }
  });
  if (!claimed.ok && claimed.taken) {
    setError("That name is taken.");
    return false;
  }
  myName = name;
  role = "player";
  markOnline(code, uid);
  if (document.querySelector(".game-bar-title") && document.querySelector(".game-bar-title").textContent === "Game Night") barTitle("Buzzer Room");
  activeCode = code;
  localStorage.setItem(playerKey, JSON.stringify({ code: code, name: name }));
  localStorage.removeItem(hostCodeKey);
  showCodeInUrl(code);
  gateEl.hidden = true;
  hostEl.hidden = true;
  playerEl.hidden = false;
  setBarLabel("Joined");
  paintClose();
  setTitle(name + " · " + code);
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
    badField(joinCodeInput);
    return;
  }
  if (!name) {
    badField(joinNameInput);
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
  if (readyRound === round && readyAt) {
    const ms = Math.round(performance.now() - readyAt);
    if (ms >= 40 && ms <= 60000) pendingReaction = { round: round, ms: ms };
  }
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
    setError("That buzz didn't go through. Try again.");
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

function clampFair(value) {
  const n = parseInt(value, 10);
  if (!n || n < 1) return 30;
  if (n > 180) return 180;
  return n;
}

function formatFair(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ":" + (r < 10 ? "0" : "") + r;
}

function fairPhase(timer, now) {
  if (!timer || (timer.status !== "run" && timer.status !== "pause")) return "idle";
  if (timer.status === "pause") return "pause";
  if (typeof timer.endsAt !== "number") return "idle";
  if (timer.endsAt - now <= 0) return "done";
  return "run";
}

function fairRemaining(timer, now) {
  if (!timer) return fairSeconds * 1000;
  if (timer.status === "pause" && typeof timer.remainMs === "number") return Math.max(0, timer.remainMs);
  if (timer.status === "run" && typeof timer.endsAt === "number") return timer.endsAt - now;
  return fairSeconds * 1000;
}

function pulseFair() {
  document.body.classList.add("is-fair-flash");
  clearTimeout(fairFlashTimer);
  fairFlashTimer = setTimeout(() => document.body.classList.remove("is-fair-flash"), 450);
  const sound = window.HubSound;
  try {
    if (sound) sound.vibrate(60);
    else if (navigator.vibrate) navigator.vibrate(60);
  } catch (e) {}
}

function finishFair() {
  document.body.classList.add("is-fair-flash");
  clearTimeout(fairFlashTimer);
  fairFlashTimer = setTimeout(() => document.body.classList.remove("is-fair-flash"), 600);
  const sound = window.HubSound;
  try {
    if (sound) {
      sound.vibrate([90, 40, 140]);
      if (!sound.quiet()) {
        sound.play([
          { freq: 880, dur: 0.1 },
          { freq: 587, at: 0.12, dur: 0.2 }
        ]);
      }
    } else if (navigator.vibrate) {
      navigator.vibrate([90, 40, 140]);
    }
  } catch (e) {}
}

function cueFair(timer, left) {
  if (!timer || timer.status !== "run" || typeof timer.endsAt !== "number") return;
  if (fairEnds !== timer.endsAt) {
    fairEnds = timer.endsAt;
    fairSec = null;
    fairDone = left <= 0;
    if (fairDone) fairSec = 0;
  }
  if (fairDone) return;
  if (left <= 0) {
    fairDone = true;
    fairSec = 0;
    finishFair();
    return;
  }
  const sec = Math.ceil(left / 1000);
  if (sec !== fairSec) {
    fairSec = sec;
    if (sec <= 5) pulseFair();
  }
}

function paintPreset() {
  if (!fairPresetsEl) return;
  const buttons = fairPresetsEl.querySelectorAll("[data-sec]");
  for (let i = 0; i < buttons.length; i += 1) {
    const n = parseInt(buttons[i].getAttribute("data-sec"), 10);
    buttons[i].setAttribute("aria-pressed", n === fairSeconds ? "true" : "false");
  }
}

function paintFair() {
  const timer = room && room.timer;
  const now = serverNow();
  const phase = fairPhase(timer, now);
  const left = fairRemaining(timer, now);
  const label = formatFair(phase === "idle" ? fairSeconds * 1000 : left);
  const urgent = (phase === "run" && left <= 5000 && left > 0) || phase === "done";
  if (fairTimeEl) {
    setText(fairTimeEl, label);
    fairTimeEl.classList.toggle("is-urgent", urgent);
  }
  if (fairReadoutEl) {
    const show = phase === "run" || phase === "pause" || phase === "done";
    fairReadoutEl.hidden = !show;
    if (show) setText(fairReadoutEl, label);
    fairReadoutEl.classList.toggle("is-urgent", urgent);
  }
  if (fairGoBtn) {
    fairGoBtn.disabled = fairBusy || role !== "host";
    setText(fairGoBtn, phase === "run" ? "Pause" : phase === "pause" ? "Resume" : "Start");
  }
  if (fairStopBtn) fairStopBtn.disabled = fairBusy || phase === "idle";
  if (timer && timer.status === "run") cueFair(timer, left);
  if (phase === "run") {
    if (!fairClock) fairClock = setInterval(paintFair, 100);
  } else if (fairClock) {
    clearInterval(fairClock);
    fairClock = 0;
  }
}

async function commitTimer(value) {
  if (role !== "host" || !activeCode || fairBusy) return;
  fairBusy = true;
  paintFair();
  try {
    if (value == null) await remove(ref(db, "rooms/" + activeCode + "/timer"));
    else await update(ref(db, "rooms/" + activeCode), { timer: value });
  } catch (e) {
    setError("Couldn't update the timer.");
  } finally {
    fairBusy = false;
    paintFair();
  }
}

async function onFairGo() {
  const timer = room && room.timer;
  const now = serverNow();
  const phase = fairPhase(timer, now);
  if (phase === "run") {
    const left = Math.max(0, Math.round(timer.endsAt - now));
    await commitTimer({ status: "pause", endsAt: null, remainMs: left });
    return;
  }
  let ms;
  if (phase === "pause" && timer && typeof timer.remainMs === "number" && timer.remainMs > 200) {
    ms = Math.round(timer.remainMs);
  } else {
    if (fairCustomEl) fairSeconds = clampFair(fairCustomEl.value);
    ms = fairSeconds * 1000;
    paintPreset();
  }
  await offsetReady;
  const startAt = Math.round(serverNow() + ms);
  await commitTimer({ status: "run", endsAt: startAt, remainMs: ms });
}

async function onFairCancel() {
  fairEnds = 0;
  fairDone = false;
  fairSec = null;
  document.body.classList.remove("is-fair-flash");
  await commitTimer(null);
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
      (row.emo || "") + esc(row.name) + "</span>" + controls + "</li>";
  }).join("");
}

function renderHost() {
  if (role !== "host" || !room) return;
  const rows = buzzRows(room);
  const people = playerRows(room.players);
  const locked = room.phase === "locked";
  setText(codeEl, activeCode);
  renderAge();
  const label = gameLabel(room.game || gameId);
  setText(phaseEl, (label ? label + " · " : "") + "Round " + (room.round || 1) + (locked ? " · Locked" : " · Ready"));
  if (rows.length) {
    setText(winnerEl, rows[0].name);
    winnerEl.classList.remove("is-empty");
  } else {
    setText(winnerEl, "—");
    winnerEl.classList.add("is-empty");
  }
  renderOrder(rows);
  if (playersLabel) {
    const noun = $("round-panel") ? "Scores" : "Players";
    setText(playersLabel, people.length ? noun + " · " + people.length : noun);
  }
  const lobbyLabel = $("lobby-players-label");
  if (lobbyLabel) setText(lobbyLabel, people.length ? "Players · " + people.length : "Players");
  const sig = people.map((row) => row.pid + ":" + row.name + ":" + row.score).join("|");
  if (sig !== playerSig) {
    playerSig = sig;
    if (playersEl) renderPeople(playersEl, people, true);
    const lobbyList = $("lobby-people");
    if (lobbyList) {
      lobbyList.innerHTML = people.length
        ? people.map((row) => '<li class="score"><span class="who">' + (row.emo || "") + esc(row.name) + "</span></li>").join("")
        : '<li class="score"><span class="who">Waiting for players.</span></li>';
    }
  }
  const lobbyStart = $("lobby-start");
  if (lobbyStart) lobbyStart.disabled = hostBusy;
  syncRoundPanel();
  const undoCount = room.undo ? Object.keys(room.undo).length : 0;
  undoBtn.disabled = hostBusy || undoCount === 0;
  armBtn.disabled = hostBusy;
  lockBtn.disabled = hostBusy || locked;
  setText(lockBtn, locked ? "Locked" : "Lock");
}

function alreadyBuzzed() {
  const mine = room && room.buzzes && room.buzzes[uid];
  return !!(room && mine && mine.round === room.round && typeof mine.at === "number");
}

function watchBuzzReady() {
  if (role !== "player" || !room) {
    sawClosed = true;
    return;
  }
  const open = room.started === true && room.phase === "armed" && !alreadyBuzzed();
  if (!open) {
    sawClosed = true;
    return;
  }
  if (sawClosed && readyRound !== room.round) {
    readyRound = room.round;
    readyAt = performance.now();
    sawClosed = false;
  }
}

let settleTimer = 0;
let settleFor = "";

function scheduleSettle() {
  if (role !== "player" || !room || !activeCode) return;
  const round = room.round;
  const key = activeCode + ":" + round;
  if (hasSettled(key) || hasSettled(key + ":miss")) return;
  const mine = buzzRows(room).filter((row) => row.pid === uid)[0];
  const missed = !mine && room.phase === "locked" && room.started === true;
  if (!mine && !missed) return;
  if (settleFor === key) return;
  settleFor = key;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(function () {
    settleTimer = 0;
    if (!room || activeCode + ":" + room.round !== key) {
      settleFor = "";
      return;
    }
    settleRoomStats();
  }, mine ? 450 : 0);
}

function settleRoomStats() {
  if (role !== "player" || !room || !activeCode || !uid) return;
  const round = room.round;
  const key = activeCode + ":" + round;
  const rows = buzzRows(room);
  const mine = rows.filter((row) => row.pid === uid)[0];
  if (mine) {
    if (hasSettled(key)) return;
    markSettled(key);
    const patch = { game: "room", rounds: 1 };
    if (mine.place === 1) {
      patch.buzzFirst = 1;
      if (pendingReaction && pendingReaction.round === round) patch.fastestMs = pendingReaction.ms;
    } else patch.buzzBreak = 1;
    statsBump(patch);
    return;
  }
  if (room.phase === "locked" && room.started === true) {
    const miss = key + ":miss";
    if (hasSettled(miss) || hasSettled(key)) return;
    markSettled(miss);
    statsBump({ buzzBreak: 1 });
  }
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
    setText(gapEl, "You had the fastest buzz.");
  } else if (mine) {
    setText(buzzBtn, "#" + mine.place);
    setText(placeEl, "You were #" + mine.place);
    setText(gapEl, formatGap(mine.gap) + " after first");
  } else if (pending) {
    setText(buzzBtn, "…");
    setText(placeEl, "Buzzing");
    setText(gapEl, "Checking who was first.");
  } else if (locked) {
    const waiting = !(room && room.started);
    setText(buzzBtn, waiting ? "Wait" : "Locked");
    setText(placeEl, waiting ? "In the lobby" : "Buzzers locked");
    setText(gapEl, hostLeft(room) ? "The host left. Someone here will start." : (waiting ? "Wait for the host to start." : "Wait for the host to start the next round."));
  } else {
    setText(buzzBtn, "Buzz");
    setText(placeEl, "Ready");
    setText(gapEl, "First buzz wins.");
  }
  const label = gameLabel(room.game || gameId);
  setText(metaEl, myName + " · " + activeCode + (label ? " · " + label : ""));
  const sig = people.map((row) => row.pid + ":" + row.name + ":" + row.score).join("|");
  if (sig !== boardSig) {
    boardSig = sig;
    renderPeople(boardEl, people, false);
  }
  watchBuzzReady();
  scheduleSettle();
}

function render() {
  if (role === "host") renderHost();
  else if (role === "player") renderPlayer();
  paintFair();
  emitStatus();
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
  const hostCode = localStorage.getItem(hostCodeKey) || "";
  if (/^[A-Z]{4}$/.test(hostCode)) {
    try {
      const snap = await get(ref(db, "rooms/" + hostCode));
      const data = snap.val();
      if (snap.exists() && data && data.hostId === uid && !isExpired(data.createdAt) && !(data.life && data.life.closed)) {
        enterHost(hostCode);
        return true;
      }
    } catch (e) {}
    localStorage.removeItem(hostCodeKey);
  }
  const saved = readPlayer();
  if (saved) {
    try {
      const data = (await get(ref(db, "rooms/" + saved.code))).val();
      if (data && data.life && data.life.closed) {
        localStorage.removeItem(playerKey);
        return false;
      }
      const ok = await joinRoom(saved.code, saved.name);
      if (ok) return true;
    } catch (e) {}
    localStorage.removeItem(playerKey);
    setError("");
  }
  return false;
}

function isLive(data) {
  if (liveCode && liveCode === activeCode) return true;
  if (!data) return false;
  if (data.started === true) return true;
  if (data.phase === "armed") return true;
  if ((data.round || 1) > 1) return true;
  if (data.timer) return true;
  if (data.buzzes && Object.keys(data.buzzes).length) return true;
  return false;
}

function syncRoundPanel() {
  const panel = $("round-panel");
  const lobby = $("lobby-view");
  if (!panel || !lobby) return;
  const live = isLive(room);
  panel.hidden = !live;
  lobby.hidden = live;
}

async function beginRound() {
  if (role !== "host" || !activeCode || hostBusy) return;
  hostBusy = true;
  liveCode = activeCode;
  syncRoundPanel();
  const patch = {};
  patch["rooms/" + activeCode + "/phase"] = "armed";
  patch["rooms/" + activeCode + "/started"] = true;
  try {
    await update(ref(db), patch);
    statsBump({ game: "room", rounds: 1 });
  } catch (e) {
    try {
      await set(ref(db, "rooms/" + activeCode + "/phase"), "armed");
      statsBump({ game: "room", rounds: 1 });
    } catch (err) {
      if (liveCode === activeCode) liveCode = "";
      setError("Couldn't start the round. Try again.");
    }
  } finally {
    hostBusy = false;
    renderHost();
  }
}

function bindUi() {
  hostCreateBtn.addEventListener("click", async () => {
    if (await resumeHost()) return;
    createRoom();
  });
  const lobbyJoin = $("lobby-join");
  if (lobbyJoin) lobbyJoin.addEventListener("click", () => {
    if (unwatch) unwatch();
    unwatch = null;
    showGate();
    prefillCode();
    setGateBusy(false);
    try { if (joinCodeInput) joinCodeInput.focus(); } catch (e) {}
  });
  joinForm.addEventListener("submit", onJoin);
  joinCodeInput.addEventListener("input", () => {
    const next = normalizeCode(joinCodeInput.value);
    if (joinCodeInput.value !== next) joinCodeInput.value = next;
  });
  armBtn.addEventListener("click", () => { resetRound(); });
  lockBtn.addEventListener("click", () => { lockBuzzers(); });
  undoBtn.addEventListener("click", () => {
    enqueueScore(() => undoScore()).catch(() => setError("Couldn't undo that. Try again."));
  });
  playersEl.addEventListener("click", (event) => {
    const button = event.target.closest("[data-d]");
    if (!button) return;
    const pid = button.getAttribute("data-pid");
    const delta = Number(button.getAttribute("data-d"));
    if (!pid) return;
    enqueueScore(() => changeScore(pid, delta)).catch(() => setError("Couldn't update the score. Try again."));
  });
  buzzBtn.addEventListener("click", () => { buzz(); });
  if (fairGoBtn) fairGoBtn.addEventListener("click", () => { onFairGo(); });
  if (fairStopBtn) fairStopBtn.addEventListener("click", () => { onFairCancel(); });
  const lobbyStart = $("lobby-start");
  if (lobbyStart) lobbyStart.addEventListener("click", () => { beginRound(); });
  if (fairPresetsEl) {
    fairPresetsEl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-sec]");
      if (!button) return;
      fairSeconds = clampFair(button.getAttribute("data-sec"));
      if (fairCustomEl) fairCustomEl.value = String(fairSeconds);
      paintPreset();
      const phase = fairPhase(room && room.timer, serverNow());
      if (phase !== "run" && phase !== "pause") paintFair();
    });
  }
  if (fairCustomEl) {
    fairCustomEl.addEventListener("change", () => {
      fairSeconds = clampFair(fairCustomEl.value);
      fairCustomEl.value = String(fairSeconds);
      paintPreset();
      const phase = fairPhase(room && room.timer, serverNow());
      if (phase === "idle" || phase === "done") paintFair();
    });
  }
  paintPreset();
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
  setInterval(function () { renderAge(); considerHost(); }, 20000);
  window.addEventListener("pagehide", function () {
    if (role === "host" && activeCode && room && room.hostId === uid) handOff(activeCode, uid, room, Date.now());
  });
}

function bindClose() {
  const closeBtn = $("room-close");
  if (!closeBtn) return;
  paintClose();
  closeBtn.addEventListener("click", () => {
    if (roomRoot) roomRoot.hidden = true;
    const hostBtn = document.getElementById("host-room");
    if (hostBtn) hostBtn.setAttribute("aria-expanded", "false");
    emitStatus();
  });
}

function mountRoom(root) {
  root.innerHTML = [
    '<header class="game-bar">',
    '<div class="game-bar-start">',
    '<button type="button" class="icon-btn" id="room-close" aria-label="Leave lobby">',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M14.5 5.5 8 12l6.5 6.5"/></svg>',
    "</button></div>",
    '<h1 class="game-bar-title" id="room-bar-label">Lobby</h1>',
    '<div class="game-bar-tools"><span class="icon-spacer" aria-hidden="true"></span></div>',
    "</header>",
    '<div class="room phone-mount">',
    '<p class="connect" id="connect" role="status">Connecting…</p>',
    '<p class="error" id="error" role="alert"></p>',
    '<section id="gate">',
    '<button type="button" class="btn btn-gold" id="host-create" disabled>Host</button>',
    '<p class="or">or join</p>',
    '<form id="join-form">',
    '<label class="field" for="join-code"><span>Room code</span>',
    '<input id="join-code" type="text" inputmode="text" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD">',
    "</label>",
    '<label class="field" for="join-name"><span>Your name</span>',
    '<input id="join-name" type="text" maxlength="16" autocomplete="nickname" placeholder="Name">',
    "</label>",
    '<button type="submit" class="btn btn-gold" id="join-submit" disabled>Join</button>',
    "</form></section>",
    '<section id="host" hidden>',
    '<p class="kicker" id="code-label">Room code</p>',
    '<p class="room-code" id="room-code" aria-labelledby="code-label"></p>',
    '<p class="room-hint">Others tap Join on the home screen.</p>',
    '<p class="room-age" id="room-age"></p>',
    '<div id="qh-slot"></div>',
    '<div id="lobby-view">',
    '<h2 class="section-label" id="lobby-players-label">Players</h2>',
    '<ul class="score-list people" id="lobby-people" aria-labelledby="lobby-players-label"></ul>',
    '<button type="button" class="btn btn-gold" id="lobby-start">Start</button>',
    '<button type="button" class="text-btn qh-join" id="lobby-join">Join someone else\'s room</button>',
    "</div>",
    '<div id="round-panel" hidden>',
    '<p class="phase" id="phase">Round 1 · Ready</p>',
    '<div class="fair" id="fair">',
    '<p class="fair-time" id="fair-time">0:30</p>',
    '<div class="fair-presets" id="fair-presets" role="group" aria-label="Timer length">',
    '<button type="button" data-sec="10">10s</button>',
    '<button type="button" data-sec="30" aria-pressed="true">30s</button>',
    '<button type="button" data-sec="60">60s</button>',
    '<input id="fair-custom" type="number" inputmode="numeric" min="1" max="180" value="30" aria-label="Custom seconds">',
    "</div>",
    '<div class="fair-actions">',
    '<button type="button" class="btn btn-gold" id="fair-go">Start</button>',
    '<button type="button" class="btn btn-ghost" id="fair-stop" disabled>Cancel</button>',
    "</div></div>",
    '<p class="winner-kicker" id="winner-kicker">First</p>',
    '<p class="winner-name is-empty" id="winner-name" aria-live="assertive">—</p>',
    '<ol class="order" id="order" aria-live="polite" aria-label="Buzz order"></ol>',
    '<div class="timer-actions">',
    '<button type="button" class="btn btn-gold" id="arm">Reset round</button>',
    '<button type="button" class="btn btn-ghost" id="lock">Lock</button>',
    "</div>",
    '<h2 class="section-label" id="players-label">Scores</h2>',
    '<ul class="score-list people" id="players" aria-labelledby="players-label"></ul>',
    '<button type="button" class="btn btn-ghost" id="undo" disabled>Undo</button>',
    '<button type="button" class="text-btn" id="new-room">New room</button>',
    '<p class="new-confirm" id="new-confirm" hidden>',
    "<span>Start a new room with a new code?</span>",
    '<button type="button" class="btn btn-gold" id="new-room-yes">Yes, new code</button>',
    '<button type="button" class="btn btn-ghost" id="new-room-no">Stay</button>',
    "</p></div></section>",
    '<section id="player" hidden>',
    '<p class="player-fair" id="fair-readout" hidden></p>',
    '<p class="player-place" id="place" aria-live="polite">Ready</p>',
    '<p class="player-gap" id="gap">First buzz wins.</p>',
    '<button type="button" class="room-buzz" id="room-buzz-btn">Buzz</button>',
    '<p class="fine" id="player-meta"></p>',
    '<h2 class="section-label">Scores</h2>',
    '<ul class="score-list people" id="board" aria-label="Scores"></ul>',
    "</section></div>"
  ].join("");
}

function queryJoin() {
  try {
    const params = new URLSearchParams(location.search);
    return {
      code: normalizeCode(params.get("room") || params.get("code") || ""),
      name: cleanName(params.get("name") || "")
    };
  } catch (e) {
    return { code: "", name: "" };
  }
}

async function previewTheme(code) {
  try {
    const snap = await get(ref(db, "rooms/" + code));
    if (!snap.exists()) return null;
    const data = snap.val() || {};
    applyRoomGame(data.game || "");
    return data;
  } catch (e) {
    return null;
  }
}

async function redirectToGame(code, name) {
  const data = await previewTheme(code);
  if (!data) return false;
  const game = data.game;
  const here = document.body && document.body.getAttribute("data-companion");
  if ((game === "trivia" || game === "halls" || game === "blockbuster" || game === "take5tv" || game === "vault" || game === "blitz" || game === "wagers" || game === "words" || game === "wheel" || game === "close" || game === "survey" || game === "charades" || game === "doodle" || game === "punchline" || game === "priorities" || game === "wtj" || game === "ridgefire" || game === "dungeons" || game === "ringout" || game === "lobby") && here !== game) {
    const url = new URL("../" + game + "/index.html", location.href);
    url.searchParams.set("room", code);
    if (name) url.searchParams.set("name", name);
    location.replace(url.href);
    return true;
  }
  if ((game === "buzzer" || game === "spontuneous") && here !== game) {
    const url = new URL("../" + game + "/index.html", location.href);
    url.searchParams.set("room", code);
    if (name) {
      url.searchParams.set("join", "1");
      url.searchParams.set("name", name);
    }
    location.replace(url.href);
    return true;
  }
  if (data.hostId && data.hostId === uid && !isExpired(data.createdAt)) {
    enterHost(code);
    return true;
  }
  return false;
}

async function resumeHost() {
  const hostCode = localStorage.getItem(hostCodeKey) || "";
  if (!/^[A-Z]{4}$/.test(hostCode)) return false;
  try {
    const snap = await get(ref(db, "rooms/" + hostCode));
    const data = snap.val();
    if (snap.exists() && data && data.hostId === uid && !isExpired(data.createdAt) && (data.game || "room") === gameId && !(data.life && data.life.closed)) {
      enterHost(hostCode);
      return true;
    }
  } catch (e) {}
  localStorage.removeItem(hostCodeKey);
  return false;
}

export function startBuzzerRoom(options) {
  if (started) return;
  options = options || {};
  gameId = options.game === "buzzer" || options.game === "spontuneous" ? options.game : "room";
  embeddedMode = options.embedded === "inline" || options.embedded === "overlay" ? options.embedded : "";
  roomRoot = options.root || null;
  statusHook = typeof options.onStatus === "function" ? options.onStatus : null;
  autoHost = options.autoHost === true;
  if (options.joinCode) {
    pendingCode = normalizeCode(options.joinCode);
    pendingName = cleanName(options.joinName || "");
  } else if (!autoHost) {
    const query = queryJoin();
    pendingCode = query.code;
    pendingName = query.name;
    fromHomeJoin = pendingCode.length === 4 && !!pendingName;
    if (fromHomeJoin) {
      barTitle("Game Night");
      setTitle("Game Night");
    }
  } else {
    pendingCode = "";
    pendingName = "";
  }
  if (gameId === "buzzer" || gameId === "spontuneous") {
    hostListKey = "gn-hosted-rooms-" + gameId;
    hostCodeKey = "gn-host-code-" + gameId;
    playerKey = "gn-player-" + gameId;
  }
  if (roomRoot && !$("gate")) mountRoom(roomRoot);
  grabEls();
  if (!gateEl || !hostCreateBtn || !joinForm || !buzzBtn || !armBtn) return;
  started = true;
  applyRoomGame(gameId);
  bindUi();
  bindClose();
  prefillCode();
  if ((autoHost || pendingCode) && gateEl) gateEl.hidden = true;
  watchOffset();
  ensureUser().catch(() => ensureUser()).then(async (user) => {
    uid = user.uid;
    await offsetReady;
    /* On a fresh phone two anonymous sign-ins can race; act as whichever
       won, since the rules check hostId against auth.uid. */
    if (typeof auth.authStateReady === "function") {
      try { await auth.authStateReady(); } catch (e) {}
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (auth.currentUser && auth.currentUser.uid) uid = auth.currentUser.uid;
    connectEl.hidden = true;
    if (pendingCode) {
      const hop = await redirectToGame(pendingCode, pendingName);
      if (hop) return;
    }
    if (pendingCode && pendingName) {
      try {
        if (await joinRoom(pendingCode, pendingName)) return;
      } catch (e) {
        setError(friendlyError(e));
      }
      showGate();
      prefillCode();
      if (joinNameInput) joinNameInput.value = pendingName;
      setGateBusy(false);
      return;
    }
    if (autoHost) {
      const back = await resumeHost();
      if (!back) await createRoom();
      return;
    }
    if (pendingCode) {
      showGate();
      prefillCode();
      setGateBusy(false);
      return;
    }
    const back = await resume();
    if (!back) {
      showGate();
      prefillCode();
      setGateBusy(false);
    }
  }).catch((error) => {
    connectEl.hidden = true;
    if (gateEl) gateEl.hidden = false;
    setGateBusy(true);
    hostCreateBtn.disabled = true;
    joinSubmitBtn.disabled = true;
    setError(friendlyError(error));
  });
}

if (document.body && document.body.getAttribute("data-companion") === "room") {
  const requested = new URLSearchParams(location.search).get("game");
  startBuzzerRoom({
    game: requested === "buzzer" || requested === "spontuneous" ? requested : "room"
  });
}
