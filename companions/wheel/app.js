/* Wheel of Misfortune: phone view.
   Rules live in engine.js (shared with the TV). Any connected player or
   the TV applies due steps with a transaction on rooms/{code}/wheel, so
   a backgrounded host never blocks a spin, vowel, or solve. Phones write
   a move to wheel/in/{uid} with the current a, then tick. The puzzle bank
   ships with the page. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, takeHost, handOff, claimSeat, markOnline } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.WheelEngine;
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-wheel";
const AV_KEY = "gn-wheel-av";
const RECENT_KEY = "gn-wheel-recent";
const DONE_KEY = "gn-wheel-done";
const OPT_KEY = "gn-wheel-opt";
const AVATARS = E.AVATARS;
const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit",
  "play", "room-code", "code-label", "hint", "view", "row-leave", "host-open", "host-sheet", "host-done",
  "copy-code", "gear-sheet", "gear-done", "gear-body", "lobby-hero",
  "h-newpz", "h-newpz-ask", "h-newpz-yes", "h-newpz-no",
  "h-drop", "h-drop-ask", "h-drop-ask-text", "h-drop-yes", "h-drop-no",
  "h-reset", "h-reset-ask", "h-reset-yes", "h-reset-no", "h-endnight"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let S = null;
let sRaw = "";
let myName = "";
let avPref = 0;
let unwatch = null;
let offset = 0;
let mode = "";
let solveDraft = "";
let solveFor = "";
let solvePh = "";
let lastHtml = "";
let sending = false;
let sendingA = -1;
let sendingAt = 0;
let note = "";
let hostOpen = false;
let gearOpen = false;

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
function serverNow() { return Date.now() + offset; }
function isExpired(createdAt) { return typeof createdAt === "number" && createdAt < serverNow() - TWELVE_HOURS; }
function syncUid() { uid = auth.currentUser && auth.currentUser.uid || uid; }
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function path() { return "rooms/" + code; }
function wn() { return (room && room.wheel) || {}; }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) {
  const row = room && room.players && room.players[pid];
  return row && row.name ? row.name : "Someone";
}
function avOf(pid) {
  const row = room && room.players && room.players[pid];
  return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0];
}
function joinOrder() {
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].name)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}
function myTurn() { return !!(S && E.current(S) === uid); }
function playerGone(pid) {
  if (!pid || !window.GnHost) return false;
  return window.GnHost.isGone((room && room.players && room.players[pid]) || null, serverNow());
}
let optLocal = null;
function currentOpt() {
  if (isHost() && optLocal) return optLocal;
  try {
    const parsed = JSON.parse(wn().s || "null");
    if (parsed && parsed.opt === 1) {
      const fromRoom = E.normalizeOpt(parsed);
      if (isHost()) optLocal = fromRoom;
      return fromRoom;
    }
    if (parsed && parsed.opt && typeof parsed.opt === "object") {
      const nested = E.normalizeOpt(parsed.opt);
      if (isHost()) optLocal = nested;
      return nested;
    }
  } catch (e) {}
  if (isHost()) {
    try {
      const saved = JSON.parse(localStorage.getItem(OPT_KEY) || "null");
      if (saved && saved.pack) { optLocal = E.normalizeOpt(saved); return optLocal; }
    } catch (e2) {}
    optLocal = E.normalizeOpt(null);
    return optLocal;
  }
  return E.normalizeOpt(null);
}
let optWrite = Promise.resolve();
function publishOpt() {
  optWrite = optWrite.then(writeOpt, writeOpt);
  return optWrite;
}
async function writeOpt() {
  if (!isHost() || !code || (wn().stage || "lobby") !== "lobby") return;
  const o = currentOpt();
  const body = JSON.stringify({
    opt: 1, n: o.n, pack: o.pack, timer: o.timer,
    free: o.free, mystery: o.mystery, toss: o.toss, speed: o.speed, bonus: o.bonus
  });
  if (wn().s === body) return;
  try {
    await update(ref(db, path() + "/wheel"), { s: body });
    if (o.timer > 0) await update(ref(db, path() + "/wheel/cfg"), { turnSec: o.timer });
  } catch (e) { if (!(e && /permission_denied/i.test(String(e && e.message || e)))) console.warn(e); }
}
async function setOpt(group, val) {
  if (!isHost()) return;
  const cur = currentOpt();
  const next = {
    n: cur.n, pack: cur.pack, timer: cur.timer,
    free: cur.free, mystery: cur.mystery, toss: cur.toss, speed: cur.speed, bonus: cur.bonus
  };
  if (group === "n") next.n = E.roundCount(val);
  else if (group === "pack") next.pack = E.packId(val);
  else if (group === "timer") next.timer = String(val) === "0" ? 0 : E.timerChoice(val);
  else if (group === "free" || group === "mystery" || group === "toss" || group === "speed" || group === "bonus") {
    next[group] = String(val) === "0" ? 0 : 1;
  }
  optLocal = E.normalizeOpt(next);
  try { localStorage.setItem(OPT_KEY, JSON.stringify(optLocal)); } catch (e) {}
  lastHtml = "";
  render();
  await publishOpt();
}
function presence() {
  const players = (room && room.players) || {};
  const now = serverNow();
  const seated = [];
  const gone = [];
  Object.keys(players).forEach((pid) => {
    const row = players[pid];
    if (!row || typeof row.name !== "string") return;
    seated.push(pid);
    if (window.GnHost && window.GnHost.isGone(row, now)) gone.push(pid);
  });
  return { seated, gone };
}
const RING = 97.389;
function ringMarkup(id) {
  return `<div class="wl-ring" id="${id}" hidden><svg class="wl-ring-svg" viewBox="0 0 36 36" aria-hidden="true" focusable="false"><circle class="wl-ring-track" cx="18" cy="18" r="15.5" fill="none" stroke-width="3.2"/><circle class="wl-ring-val" cx="18" cy="18" r="15.5" fill="none" stroke-width="3.2" stroke-dasharray="${RING}" stroke-dashoffset="0"/></svg><b class="wl-secs" id="wl-secs"></b></div>`;
}
function clockOn() {
  if (!S || !S.td) return false;
  if (S.ph === "bonus") return true;
  return !!(E.timerOn(S) && (S.ph === "turn" || S.ph === "letter"));
}
function paintRing() {
  if (S && S.ph === "toss" && S.tb) {
    const count = document.querySelector(".wl-toss-count");
    const left = Math.max(0, Math.ceil((S.tu - serverNow()) / 1000));
    if (count) {
      const value = left + (left === 1 ? " second left" : " seconds left");
      count.setAttribute("data-count", value);
      count.textContent = value;
    }
  }
  const el = $("wl-ring");
  const val = el && el.querySelector(".wl-ring-val");
  if (el && val) {
    const ticking = clockOn();
    el.hidden = !ticking;
    if (!ticking) val.style.transition = "none";
    else {
      const now = serverNow();
      const left = E.turnLeft(S, now);
      const frac = S.ph === "bonus" ? Math.max(0, Math.min(1, left / 10000)) : E.turnFrac(S, now);
      const secs = $("wl-secs");
      if (secs) secs.textContent = String(Math.max(0, Math.ceil(left / 1000)));
      el.classList.toggle("is-low", frac < 0.2);
      val.style.transition = "none";
      val.style.strokeDashoffset = ((1 - frac) * RING).toFixed(2);
      void val.getBoundingClientRect();
      if (left > 40) {
        val.style.transition = "stroke-dashoffset " + left + "ms linear";
        val.style.strokeDashoffset = String(RING);
      }
    }
  }
  const set = $("wl-set-ring");
  const setVal = set && set.querySelector(".wl-ring-val");
  if (set && setVal) {
    set.hidden = false;
    const frac = (currentOpt().timer || 30) / 90;
    setVal.style.transition = "none";
    setVal.style.strokeDashoffset = ((1 - frac) * RING).toFixed(2);
  }
}
let goneTimer = 0;
function armGone() {
  clearTimeout(goneTimer);
  const ms = window.GnHost && window.GnHost.nextExpiry(room, serverNow());
  if (ms) goneTimer = setTimeout(() => render(), ms);
}
function parseState() {
  const raw = wn().s;
  if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
  if (raw === sRaw) return;
  try {
    const parsed = JSON.parse(raw);
    /* Lobby settings are not a board. */
    if (parsed && parsed.opt === 1) { S = null; sRaw = raw; return; }
    S = parsed;
    sRaw = raw;
  } catch (e) { S = null; sRaw = ""; }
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

/* Two phones never get the same color: a taken one moves to the next free one. */
function freeAv(players, want) {
  const n = AVATARS.length;
  if (!n) return want;
  const used = {};
  Object.keys(players || {}).forEach((pid) => { const r = players[pid]; if (pid !== uid && r && typeof r.av === "number") used[r.av] = true; });
  for (let i = 0; i < n; i += 1) {
    const c = (want + i) % n;
    if (!used[c]) return c;
  }
  return want;
}
async function joinRoom(value, name, wantHost) {
  syncUid();
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  /* A finished or closed game can't be rejoined by someone who left it. */
  const seated = !!(data.players && data.players[uid]);
  if (data.game === "wheel" && ((data.life && typeof data.life.closed === "number") || (data.wheel && data.wheel.stage === "over" && !seated))) {
    setError("That game has ended. Ask for a new code.");
    return false;
  }
  code = value;
  myName = name;
  if (data.game !== "wheel") { goTo(data.game); return true; }
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  if (!(window.GnHouse && window.GnHouse.rules().unique === false) && nameTaken(data.players, name)) { setError("That name is taken."); return false; }
  const claimed = await claimSeat(value, uid, name, {
    now: serverNow(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: {
      name,
      score: previous && typeof previous.score === "number" ? previous.score : 0,
      joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
      av: freeAv(data.players, avPref),
      ...iconField()
    }
  });
  if (!claimed.ok && claimed.taken) { setError("That name is taken."); return false; }
  markOnline(value, uid);
  /* First phone in hosts; a join never replaces a host who is still here
     (compare-and-set), and this phone shows what the database says. */
  let msg = "";
  const hostId = await joinHost(value, uid, data);
  if (wantHost && hostId !== uid && data.hostId !== uid) msg = "Someone is already hosting. You're in as a player.";
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  document.title = name + " · " + value;
  setError(msg);
  show(els.gate, false);
  show(els.play, true);
  if (els["room-code"]) els["room-code"].textContent = value;
  optLocal = null;
  watchRoom();
  return true;
}

let leaving = false;
let seenAsPlayer = false;
let hostPopOkAt = 0;
/* Leaving removes my seat. The last one out deletes the room; after the game
   the host leaving ends it for everyone; mid-game the next player is crowned. */
async function leaveRoom() {
  const was = code;
  const room0 = room;
  if (!was || !room0 || leaving) return;
  leaving = true;
  const wasHost = room0.hostId === uid;
  localStorage.removeItem(PLAYER_KEY);
  if (unwatch) unwatch();
  unwatch = null;
  room = null;
  code = "";
  const now = serverNow();
  const players = room0.players || {};
  const alive = Object.keys(players).filter((pid) => pid !== uid && !(window.GnHost && window.GnHost.isGone(players[pid], now)));
  const stage = (room0.wheel && room0.wheel.stage) || "lobby";
  const tv = !!room0.tvId;
  const closed = !!(room0.life && room0.life.closed);
  try {
    if (!tv && !alive.length) {
      await remove(ref(db, "secret/" + was)).catch(() => {});
      await remove(ref(db, "beats/" + was)).catch(() => {});
      await remove(ref(db, "rooms/" + was));
      return;
    }
  } catch (e) {}
  try {
    if (wasHost) {
      if (stage === "over" && !tv && !closed) await update(ref(db, "rooms/" + was), { "life/closed": serverNow(), "life/why": "done", "life/pause": null });
      await handOff(was, uid, room0, now);
    }
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
}

/* Room lifecycle (gn-life.js): Pause / Quit, Game over, follow the TV. */
function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = wn().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: "wheel", stage: st, inGame: st === "play", over: st === "over",
    isHost: isHost(), hostQuit: true, onLeave: () => leaveRoom(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow, node: "wheel",
    write: (patch) => update(ref(db, path()), patch)
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) {
      if (leaving) return;
      if (unwatch) unwatch();
      unwatch = null;
      localStorage.removeItem(PLAYER_KEY);
      code = "";
      room = null;
      showCodeInUrl("");
      showGate("");
      setError("That room is gone.");
      return;
    }
    room = snap.val() || {};
    if (window.GnHouse) window.GnHouse.adopt(room.house);
    if (myName && window.GnHouse && window.GnHouse.blockJoin(myName, room.players, uid, room.house) === "kicked") {
      window.GnHouse.showKicked(myName);
      return;
    }
    /* The host seat moved to me (the host left): crown pop. */
    if (room.hostId === uid && seenAsPlayer && Date.now() > hostPopOkAt && wn().stage !== "over" && !(room.life && room.life.closed) && window.GnLife && window.GnLife.crown) window.GnLife.crown("Host");
    seenAsPlayer = room.hostId !== uid;
    if (room.game !== "wheel") {
      goTo(room.game);
      return;
    }
    parseState();
    /* Previous move is already in state, so a new tap can go through. */
    if (sending && typeof wn().a === "number" && wn().a !== sendingA) sending = false;
    if (sending && Date.now() - sendingAt >= 2500) sending = false;
    pump();
    noteDone();
    noteAch();
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

/* ---------- host engine ---------- */

let committedA = -1;
let busy = false;
let landTimer = 0;
let landFor = 0;
let nextTimer = 0;
let nextFor = 0;
let hbTimer = 0;

/* Test hook (localhost emulator runs only): the next spin lands on this wedge. */
function forcedWedge() {
  if (!EMULATOR || typeof window.__wheelNext !== "number") return undefined;
  const v = window.__wheelNext;
  window.__wheelNext = undefined;
  return v;
}

async function commit(next, extra) {
  /* Host tools still write a full state (skip, new puzzle). Play moves use tickWheel. */
  const w = wn();
  const a = (typeof w.a === "number" ? w.a : 0) + 1;
  committedA = a - 1;
  busy = true;
  try {
    await update(ref(db, path() + "/wheel"), Object.assign({ s: JSON.stringify(next), a }, extra || {}));
    return true;
  } catch (e) {
    console.warn(e);
    committedA = -1;
    return false;
  } finally {
    busy = false;
  }
}

async function tickWheel(opts) {
  if (!code || !room) return false;
  if (window.GnLife && window.GnLife.frozen()) return false;
  const order = joinOrder();
  const now = serverNow();
  const avoid = recentPuzzles();
  const wedge = opts && typeof opts.wedge === "number" ? opts.wedge : forcedWedge();
  busy = true;
  try {
    const result = await runTransaction(ref(db, path() + "/wheel"), (w) => {
      if (!w) return w;
      const drop = (opts && opts.drop) || (typeof w.drop === "string" ? w.drop : "");
      const canDrop = !!(drop && window.GnHost && window.GnHost.isGone((room.players || {})[drop], now));
      const here = presence();
      const res = E.tick(w, now, { order, wedge, avoid, rng: Math.random, drop, canDrop, seated: here.seated, gone: here.gone });
      if (res.changed && res.wheel && res.wheel.s) {
        try {
          const st = JSON.parse(res.wheel.s);
          if (st && st.pz) rememberPuzzles(st.pz);
        } catch (e) {}
      }
      return res.changed ? res.wheel : undefined;
    });
    return !!(result && result.committed);
  } catch (e) {
    console.warn(e);
    return false;
  } finally {
    busy = false;
  }
}

function recentPuzzles() {
  try { const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); return Array.isArray(list) ? list : []; } catch (e) { return []; }
}
function rememberPuzzles(list) {
  const all = recentPuzzles().concat(list).slice(-40);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(all)); } catch (e) {}
}

async function startGame() {
  if (busy || !isHost()) return;
  const order = joinOrder();
  if (!order.length) return;
  /* Write start; tick (this phone or the TV) applies it once. */
  try {
    await set(ref(db, path() + "/wheel/start"), serverTimestamp());
  } catch (e) {
    if (isHost()) {
      const o = currentOpt();
      const pz = E.pickPuzzles(o.n, recentPuzzles(), Math.random, o.pack);
      rememberPuzzles(pz);
      const state = E.newGame(order, pz, serverNow(), o.timer, o);
      mode = "";
      solveDraft = "";
      await commit(state, { stage: "play", start: null, in: null });
    }
    return;
  }
  mode = "";
  solveDraft = "";
  await tickWheel();
}

async function resetGame() {
  if (!isHost()) return;
  mode = "";
  await update(ref(db, path() + "/wheel"), { stage: "lobby", s: null, in: null, start: null, a: (wn().a || 0) + 1 }).catch((e) => console.warn(e));
}

function armLand(at) {
  if (landFor === at && landTimer) return;
  clearTimeout(landTimer);
  landFor = at;
  landTimer = setTimeout(() => { landTimer = 0; pump(); }, Math.max(30, at - serverNow()) + 80);
}
function armNext(at) {
  if (nextFor === at && nextTimer) return;
  clearTimeout(nextTimer);
  nextFor = at;
  nextTimer = setTimeout(() => { nextTimer = 0; pump(); }, Math.max(30, at - serverNow()) + 80);
}
let expireTimer = 0;
let expireFor = 0;
function armExpire(at) {
  if (expireFor === at && expireTimer) return;
  clearTimeout(expireTimer);
  expireFor = at;
  expireTimer = setTimeout(() => { expireTimer = 0; pump(); }, Math.max(30, at - serverNow()) + 40);
}
function armHeartbeat(on) {
  if (on && !hbTimer) {
    hbTimer = setInterval(() => {
      if (!isHost() || wn().stage !== "play") return;
      set(ref(db, path() + "/wheel/hb"), serverTimestamp()).catch(() => {});
    }, 5000);
  } else if (!on && hbTimer) {
    clearInterval(hbTimer);
    hbTimer = 0;
  }
}

async function advance() {
  await tickWheel();
}

/* Land a finished spin, apply a waiting move, or start the next round.
   Any phone (and the TV) can do this; the host does not have to be here. */
function pump() {
  if (busy || !room) return;
  const w = wn();
  const stage = w.stage || "lobby";
  armHeartbeat(isHost() && stage === "play");
  if ((stage === "lobby" || stage === "over") && typeof w.start === "number" && w.start > serverNow() - 60000) {
    tickWheel();
    return;
  }
  if (stage !== "play" || !S) return;
  const now = serverNow();
  if (S.ph === "spun") {
    if (now >= S.at) tickWheel();
    else armLand(S.at);
    return;
  }
  if (S.ph === "solved") {
    if (S.nx && now >= S.nx) tickWheel();
    else if (S.nx) armNext(S.nx);
    return;
  }
  if (S.ph === "toss" || S.ph === "tosswon") {
    const sent = w.in || {};
    const turnA = typeof w.a === "number" ? w.a : 0;
    const pending = S.ph === "toss" && Object.keys(sent).some(id =>
      sent[id] && sent[id].k === "solve" && sent[id].a === turnA);
    const here = presence().seated;
    const departed = S.ph === "toss" && (S.o || []).some(id => here.indexOf(id) === -1 && !E.tossIsOut(S, id));
    if (pending || departed || typeof w.drop === "string" || !S.tu || now >= S.tu || (S.ph === "toss" && S.tk !== 3)) tickWheel();
    else armNext(S.tu);
    return;
  }
  const turn = E.current(S);
  const move = (w.in || {})[turn];
  const a = typeof w.a === "number" ? w.a : 0;
  if (move && move.a === a && typeof move.k === "string") { tickWheel(); return; }
  if (typeof w.drop === "string") { tickWheel({ drop: w.drop }); return; }
  if (clockOn()) {
    if (now >= S.td) tickWheel();
    else armExpire(S.td);
  }
}

/* ---------- moves ---------- */

function vibe(pattern) {
  try {
    if (window.GnLife && window.GnLife.vibe) window.GnLife.vibe(pattern);
  } catch (e) {}
}
function canWriteMove(k) {
  const w = wn();
  if (!code || !room || !uid) return false;
  if ((w.stage || "lobby") !== "play") return false;
  if (!room.players || !room.players[uid]) return false;
  if (!S) return false;
  if (S.ph === "tosswon") return false;
  if (k === "solve" && S.ph === "toss") return S.tb === uid && !E.tossIsOut(S, uid);
  if (k === "solve" && S.ph === "bonus") return myTurn();
  if (k === "solve") return myTurn() || S.ph === "toss";
  return myTurn();
}
async function doMove(k, v) {
  /* The letter tap is the gesture that unlocks audio, before the result comes back. */
  if (window.WheelTone) { try { window.WheelTone.unlock(); } catch (e) {} }
  if (!S) return;
  if (!canWriteMove(k)) { note = E.why(S, uid, k, k === "spin" ? undefined : v) || "Not now."; render(); return; }
  /* Don't drop a new spin/vowel after a hit just because the previous
     write is still finishing. Firebase already applied it (a moved). */
  const curA = typeof wn().a === "number" ? wn().a : 0;
  if (sending && curA === sendingA && Date.now() - sendingAt < 2500) return;
  if (sending && (curA !== sendingA || Date.now() - sendingAt >= 2500)) sending = false;
  let spinArg = k === "spin" && v && typeof v === "object" ? Object.assign({}, v) : (k === "spin" ? {} : v);
  if (k === "spin" && typeof (spinArg && spinArg.w) !== "number") {
    const forced = forcedWedge();
    if (typeof forced === "number") spinArg = Object.assign({}, spinArg || {}, { w: forced });
    else if (typeof (spinArg && spinArg.vel) !== "number") {
      spinArg = Object.assign({}, spinArg || {}, { w: Math.floor(Math.random() * E.WEDGES.length) });
    }
  }
  const whyV = k === "spin" ? undefined : v;
  const err = E.why(S, uid, k, whyV);
  if (err) { note = err; render(); return; }
  note = "";
  /* Stay on the vowel keys after a buy so you can buy another, but Spin
     stays available on that screen too. */
  if (k !== "vowel") mode = "";
  if (k === "solve") {
    solveDraft = "";
    solveHoldWanted = false;
  }
  vibe(k === "spin" ? [20, 30, 40] : 15);
  if (k === "spin") { restRot = null; landHold = 0; }
  sending = true;
  sendingA = curA;
  sendingAt = Date.now();
  render();
  const w = wn();
  const entry = { a: typeof w.a === "number" ? w.a : 0, k };
  if (typeof v === "string") entry.v = v.toUpperCase().replace(/[^A-Z '&!?.,-]/g, "").slice(0, 40);
  if (k === "spin" && spinArg && typeof spinArg.p === "number") entry.p = Math.max(1, Math.min(10, Math.round(spinArg.p)));
  if (k === "spin" && spinArg && typeof spinArg.w === "number") entry.w = spinArg.w;
  if (k === "spin" && spinArg && (spinArg.d === 1 || spinArg.d === -1)) entry.d = spinArg.d;
  if (k === "spin" && spinArg && typeof spinArg.vel === "number" && isFinite(spinArg.vel)) {
    entry.vel = Math.max(-40, Math.min(40, spinArg.vel));
  }
  if (k === "spin" && spinArg && typeof spinArg.from === "number" && isFinite(spinArg.from)) {
    entry.from = Math.max(-1000000, Math.min(1000000, spinArg.from));
  }
  try {
    const liveA = typeof wn().a === "number" ? wn().a : 0;
    if (entry.a !== liveA) { note = "That didn't go through. Try again."; sending = false; render(); return; }
    await set(ref(db, path() + "/wheel/in/" + uid), entry);
    const wedge = k === "spin" && typeof spinArg.w === "number" ? spinArg.w : forcedWedge();
    await tickWheel({ wedge });
  } catch (e) {
    note = "That didn't go through. Try again.";
  }
  sending = false;
  render();
}

let buzzPending = false;
async function sendTossBuzz() {
  if (buzzPending || !S || S.ph !== "toss") return;
  const err = E.why(S, uid, "buzz");
  if (err || !code || !room || !room.players || !room.players[uid]) { note = err || "Not now."; render(); return; }
  if (window.WheelTone) { try { window.WheelTone.unlock(); } catch (e) {} }
  buzzPending = true;
  note = "";
  solveDraft = "";
  /* Open and focus during the tap so iPhone shows its keyboard. */
  render();
  const input = $("solve-text");
  if (input) input.focus();
  const gameKey = String(S.rs) + ":" + String((S.pz || [])[0]);
  try {
    var failed = false;
    for (let tries = 0; tries < 5; tries++) {
      if (!S || S.ph !== "toss" || String(S.rs) + ":" + String((S.pz || [])[0]) !== gameKey) break;
      if (S.tb) break;
      if (E.why(S, uid, "buzz")) break;
      const w = wn();
      const a = typeof w.a === "number" ? w.a : 0;
      try {
        /* Encoded with an existing allowed move; no database rules change. */
        await set(ref(db, path() + "/wheel/in/" + uid), { a: a, k: "solve", v: "" });
        failed = false;
        await tickWheel();
        break;
      } catch (e) {
        failed = true;
        await new Promise(resolve => setTimeout(resolve, 120));
      }
    }
    if (failed) note = "That didn't go through. Try again.";
  } finally {
    buzzPending = false;
    render();
    const again = $("solve-text");
    if (again && S && S.ph === "toss" && S.tb === uid && document.activeElement !== again) again.focus();
  }
}

async function hostTool(kind) {
  if (!isHost() || !S) return;
  const now = serverNow();
  if (kind === "skip") return;
  if (kind === "newpz") {
    const used = (S.pz || []).concat(S.tx || []);
    const pick = E.pickPuzzles(1, used.concat(recentPuzzles()), Math.random, (S && S.pk) || currentOpt().pack)[0];
    rememberPuzzles([pick]);
    await commit(E.newPuzzle(S, pick, now));
  } else if (kind === "next" && S.ph === "solved") await advance();
  else if (kind === "drop") {
    const pid = E.current(S);
    if (!playerGone(pid)) return;
    try {
      await set(ref(db, path() + "/wheel/drop"), pid);
      await tickWheel({ drop: pid });
    } catch (e) { console.warn(e); }
  }
}

async function takeOver() {
  hostPopOkAt = Date.now() + 8000;
  try { const got = await takeHost(code, uid, room); if (!got.ok) setError("Someone else is hosting now."); } catch (e) { setError("Couldn't take over. Try again in a moment."); }
}

/* Lifetime stats once per finished game on this phone. */
function noteDone() {
  if (!S || wn().stage !== "over" || !S.o || S.o.indexOf(uid) === -1) return;
  const key = code + ":" + (S.pz || []).join(",");
  let last = "";
  try { last = localStorage.getItem(DONE_KEY) || ""; } catch (e) {}
  if (last === key) return;
  try { localStorage.setItem(DONE_KEY, key); } catch (e) {}
  if (window.HubStats) {
    window.HubStats.bump({ game: "wheel", games: 1, wins: E.winners(S).indexOf(uid) !== -1 ? 1 : 0, solves: (S.sv || {})[uid] || 0 });
  }
  if (window.GNAchieve) {
    window.GNAchieve.event("wheel", "done", { key: key, host: isHost(), won: E.winners(S).indexOf(uid) !== -1, sweep: S.n > 0 && (S.sv || {})[uid] === S.n });
  }
}

/* Achievements: my own spin results (solve, big wedge, bankrupt). */
function noteAch() {
  const e = S && S.e;
  if (!window.GNAchieve || !e || e.p !== uid || (e.k !== "solve" && e.k !== "cash" && e.k !== "bankrupt")) return;
  window.GNAchieve.event("wheel", e.k, { key: code + ":" + (S.pz || []).join("") + ":" + S.r + ":" + e.id, amt: e.amt, rev: (S.rev || "").length });
}

/* ---------- render ---------- */

let shownKey = "";
let shownRev = "";
function boardHtml() {
  const pz = E.puzzleOf(S);
  const key = (S.r || 1) + "|" + pz.answer;
  const before = key === shownKey ? shownRev : null;
  const html = `<div class="wl-board" aria-label="${esc(pz.cat)}">` +
    E.boardRows(S, { tile: "wl-t", flip: true, before: before }) + `</div><p class="wl-cat">${esc(pz.cat)}</p>`;
  shownKey = key;
  shownRev = (S.ph === "solved" || S.ph === "over" || S.ph === "tosswon") ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : (S.rev || "");
  return html;
}
function sizePhoneBoard() {
  const board = els.view && els.view.querySelector(".wl-board");
  if (!board) return;
  const tiles = board.querySelectorAll(".wl-t");
  if (!tiles.length) return;
  const w = tiles[0].offsetWidth;
  if (!w) return;
  const h = Math.max(22, Math.round(w * 1.3));
  const fs = Math.max(11, Math.round(w * 0.7));
  tiles.forEach((el) => { el.style.height = h + "px"; el.style.fontSize = fs + "px"; });
}

function solveBoxOpen() {
  if (!S) return false;
  if (S.ph === "bonus" && myTurn()) return true;
  return mode === "solve" && solveStillValid();
}
function bannerHtml() {
  if (solveBoxOpen() || S.ph === "toss" || S.ph === "tosswon") return "";
  let info = E.describe(S.e, nameOf);
  if (S.ph === "spun" && serverNow() < S.at) info = { text: (myTurn() ? "You spin" : nameOf(E.current(S)) + " spins") + "\u2026", tone: "" };
  if (S.ph === "turn" && S.e && (S.e.k === "start" || S.e.k === "round" || S.e.k === "newpz")) info = { text: (S.e.k === "round" ? "Round " + S.r + ". " : S.e.k === "newpz" ? "New puzzle! " : "") + "Let's spin!", tone: "" };
  if (S.ph === "letter" && myTurn()) return "";
  return `<p class="wl-banner${info.tone ? " is-" + info.tone : ""}${announcing() ? " is-ann" : ""}" role="status">${esc(info.text)}</p>`;
}

/* A player's icon (validated: other players write it) for lobby lists. */
function icoOf(pid) {
  const r = room && room.players && room.players[pid];
  return r && validIcon(r.icon) ? r.icon + " " : "";
}

function scoresHtml() {
  const turn = E.current(S);
  return '<ol class="wl-scores">' + S.o.map((pid) =>
    `<li class="${((S.ph === "toss" && S.tb && pid === S.tb) || (pid === turn && S.ph !== "solved" && S.ph !== "over" && S.ph !== "toss" && S.ph !== "tosswon")) ? "is-turn" : ""}${pid === uid ? " is-me" : ""}">` +
    `<i style="background:${avOf(pid)}"></i><span>${icoOf(pid)}${esc(nameOf(pid))}${pid === uid ? " (you)" : ""}</span>` +
    `<b class="wl-score-rb"><span>Round</span>${E.money((S.rb || {})[pid] || 0)}</b><small class="wl-score-tot">Total ${E.money((S.tot || {})[pid] || 0)}${(S.fs && S.fs[pid]) ? " · Free spin" : ""}</small></li>`).join("") + "</ol>";
}

function wheelHtml() {
  return `<div class="wl-mini">${E.wheelSvg({ id: "ph-rot", rot: E.spinAngle(S, serverNow()) })}</div>`;
}

function lettersHtml(set, kind) {
  const rev = S.rev || "";
  const answer = E.puzzleOf(S).answer;
  return `<div class="wl-keys is-${kind}">` + set.split("").map((ch) => {
    const used = rev.indexOf(ch) !== -1;
    const hit = used && answer.indexOf(ch) !== -1;
    const miss = used && !hit;
    const cls = "wl-key" + (hit ? " is-hit" : "") + (miss ? " is-miss" : "");
    const label = miss ? ch + ", not in the puzzle" : hit ? ch + ", in the puzzle" : ch;
    return `<button type="button" class="${cls}" data-${kind}="${ch}" aria-label="${esc(label)}" ${used ? "disabled" : ""}>${ch}</button>`;
  }).join("") + "</div>";
}

function usedHtml() {
  const rev = S.rev || "";
  const answer = E.puzzleOf(S).answer;
  let html = '<p class="wl-used" aria-label="Letters called">';
  for (let i = 0; i < 26; i++) {
    const ch = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".charAt(i);
    if (rev.indexOf(ch) === -1) html += "<span>" + ch + "</span>";
    else if (answer.indexOf(ch) !== -1) html += '<b class="is-hit">' + ch + "</b>";
    else html += '<s class="is-miss">' + ch + "</s>";
  }
  return html + "</p>";
}

function turnHtml() {
  const me = myTurn();
  const who = nameOf(E.current(S));
  const answer = E.puzzleOf(S).answer;
  const rev = S.rev || "";
  const mine = (S.rb || {})[uid] || 0;
  const waiting = sending ? '<p class="fine t-left">Sending\u2026</p>' : "";
  const tip = note ? `<p class="wl-note" role="alert">${esc(note)}</p>` : "";
  if (S.ph === "toss") {
    const locked = E.tossIsOut(S, uid);
    if (!locked && (S.tb === uid || (buzzPending && !S.tb))) {
      const confirmed = S.tb === uid;
      return '<p class="wl-waitbig">' + (confirmed ? "You buzzed in!" : "Buzzing in\u2026") + '</p>' +
        (confirmed ? '<p class="bb-status wl-toss-count">15 seconds to answer</p>' : "") + tip +
        '<label class="field wl-field" for="solve-text"><span>Your answer</span>' +
        '<input id="solve-text" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="Type the puzzle" enterkeyhint="send"></label>' +
        '<div class="bb-actions"><button type="button" class="btn btn-gold" id="solve-go"' + (sending ? " disabled" : "") + '>Submit</button></div>';
    }
    if (S.tb) {
      return '<p class="wl-waitbig">' + esc(nameOf(S.tb)) + ' buzzed in</p><p class="bb-status wl-toss-count">15 seconds to answer</p>' +
        (locked ? '<p class="wl-note">You\'re out of this Toss-Up.</p>' : '<p class="bb-status">Tiles are paused.</p>') + tip;
    }
    const hold = E.tossHold(S);
    return '<p class="wl-waitbig">Toss-Up</p><p class="wl-toss-phone">' + esc(E.TOSS_RULE) + "</p>" + tip +
      (locked ? '<p class="wl-note">You\'re out of this Toss-Up.</p>' :
      '<div class="bb-actions"><button type="button" class="btn btn-gold wl-buzz" id="act-solve"' + (hold ? " disabled" : "") + '>' + (hold ? "Get ready" : "Buzz") + '</button></div>');
  }
  if (S.ph === "tosswon") {
    return '<p class="wl-waitbig">' + (S.tw ? esc(nameOf(S.tw)) + ' won the Toss-Up!' : 'Nobody got the Toss-Up') + '</p><p class="wl-toss-phone">The answer: <b>' + esc(answer) + '</b></p>' +
      '<p class="bb-status">' + (S.tw ? '+' + E.money(E.TOSS_BONUS) + ' and first spin on a new puzzle.' : (S.e && S.e.all ? 'No one wins money. A new puzzle is next.' : 'All tiles are showing. No one wins money.')) + '</p>';
  }
  if (S.ph === "bonus") {
    if (!me) return `${ringMarkup("wl-ring")}<p class="wl-waitbig">${esc(who)}'s bonus</p><p class="bb-status">10 seconds. One solve.</p>`;
    return `${ringMarkup("wl-ring")}<p class="wl-waitbig">Bonus puzzle</p><p class="bb-status">10 seconds. One solve.</p>${tip}
      <label class="field wl-field" for="solve-text"><span>${esc(E.puzzleOf(S).cat)}</span>
      <input id="solve-text" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="Type the puzzle"></label>
      <div class="bb-actions"><button type="button" class="btn btn-gold" id="solve-go">Solve</button></div>`;
  }
  if (S.spd && S.ph === "turn") {
    if (!me) return `<p class="wl-waitbig">${esc(who)}'s speed round</p><p class="bb-status">Every consonant pays ${E.money(E.SPEED_PAY)}.</p>`;
    if (mode === "solve") {
      return `<p class="wl-waitbig">Speed round</p><p class="bb-status">Solve the puzzle.</p>${tip}
        <label class="field wl-field" for="solve-text"><span>${esc(E.puzzleOf(S).cat)}</span>
        <input id="solve-text" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="Type the puzzle"></label>
        <div class="bb-actions"><button type="button" class="btn btn-gold" id="solve-go">Solve</button>
        <button type="button" class="btn btn-ghost" id="cancel">Back</button></div>${waiting}`;
    }
    const noVow = !E.hidden(answer, rev, E.VOWELS).length;
    const noCons = !E.hidden(answer, rev, E.CONSONANTS).length;
    const vowelBlock = noVow ? "" : `<p class="bb-status">Buy a vowel for ${E.money(E.VOWEL_COST)}.</p>${lettersHtml(E.VOWELS, "vowel")}`;
    const consBlock = noCons ? `<p class="bb-status">No consonants left. Buy a vowel or solve.</p>` : `<p class="bb-status">Call a consonant. Each one pays ${E.money(E.SPEED_PAY)}.</p>${lettersHtml(E.CONSONANTS, "letter")}`;
    return `<p class="wl-waitbig">Speed round</p>${tip}${consBlock}${vowelBlock}
      <div class="bb-actions"><button type="button" class="btn btn-gold" id="act-solve">Solve</button></div>${waiting}`;
  }
  if (S.ph === "solved") {
    const last = S.r >= S.n;
    return `<p class="bb-status">The answer: <b>${esc(answer)}</b></p>` +
      `<button type="button" class="btn btn-gold" id="act-next">${last ? "Final scores" : "Next round"}</button>`;
  }
  if (me && (S.ph === "spun" || (landHold && Date.now() < landHold))) {
    const ang = S.ph === "spun" ? (S.rf || 0) : (S.rot || 0);
    const landed = S.ph !== "spun" || (S.at && serverNow() >= S.at - 40);
    return spinStageHtml(ang, true, landed);
  }
  if (S.ph === "letter") {
    const wedge = E.WEDGES[S.w] || {};
    const worth = (wedge.v || 0) * (S.dbl ? 2 : 1);
    if (!me) return `${E.timerOn(S) ? ringMarkup("wl-ring") : ""}<p class="wl-waitbig">${esc(who)} is picking a letter</p><p class="bb-status">Landed on ${E.money(worth)}.</p>`;
    return `${E.timerOn(S) ? ringMarkup("wl-ring") : ""}<p class="wl-landed">You landed on <b>${E.money(worth)}</b>${S.dbl ? " · double" : ""}</p><p class="bb-status">Pick a consonant.</p>${tip}${lettersHtml(E.CONSONANTS, "letter")}${waiting}`;
  }
  if (!me) {
    let status = esc(who) + "'s turn";
    if (S.ph === "letter") status = esc(who) + " is picking a letter";
    else if (S.ph === "spun") status = esc(who) + " is spinning";
    const clock = E.timerOn(S) ? ringMarkup("wl-ring") : "";
    return clock + `<p class="wl-waitbig">${status}</p><p class="bb-status">Watch the TV.</p>`;
  }
  const noCons = !E.hidden(answer, rev, E.CONSONANTS).length;
  const noVow = !E.hidden(answer, rev, E.VOWELS).length;
  if (mode === "vowel") {
    return `${ringMarkup("wl-ring")}<p class="bb-status">Buy a vowel for ${E.money(E.VOWEL_COST)}.</p>${tip}${lettersHtml(E.VOWELS, "vowel")}
      <div class="wl-acts">
        <button type="button" class="btn btn-gold wl-spin" id="act-spin" ${noCons ? "disabled" : ""}>Spin</button>
        <button type="button" class="btn btn-ghost" id="cancel">Back</button>
      </div>${waiting}`;
  }
  if (mode === "solve") {
    return `${ringMarkup("wl-ring")}<p class="bb-status">Solve the puzzle.</p>${tip}
      <label class="field wl-field" for="solve-text"><span>${esc(E.puzzleOf(S).cat)}</span>
      <input id="solve-text" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="Type the puzzle"></label>
      <div class="bb-actions"><button type="button" class="btn btn-gold" id="solve-go">Solve</button>
      <button type="button" class="btn btn-ghost" id="cancel">Back</button></div>${waiting}`;
  }
  if (noCons) {
    return `<div class="wl-turn-top">${ringMarkup("wl-ring")}</div>${tip}
      <div class="wl-acts wl-acts-row">
        <button type="button" class="btn wl-act" id="act-vowel" ${noVow || mine < E.VOWEL_COST ? "disabled" : ""}>Buy a vowel <small>${E.money(E.VOWEL_COST)}</small></button>
        <button type="button" class="btn wl-act" id="act-solve">Solve</button>
      </div>${waiting}`;
  }
  return spinStageHtml(typeof restRot === "number" ? restRot : (S.rot || 0), false, false) + tip;
}

function hudHtml() {
  const mine = (S.rb || {})[uid] || 0;
  const total = (S.tot || {})[uid] || 0;
  const who = nameOf(E.current(S));
  const turn = S.ph === "toss" || S.ph === "tosswon" ? "Toss-Up" : myTurn() ? "Your turn" : who;
  return `<div class="wl-hud">
      <p class="wl-round"><span>Round ${S.r} of ${S.n}${S.dbl ? " · Double" : ""}</span><span>This round <b>${E.money(mine)}</b></span><span>Total <b>${E.money(total)}</b></span></p>
      <p class="wl-turnpill">${esc(turn)}</p>
    </div>`;
}

function spinStageHtml(angle, spinning, landed) {
  const disc = E.wheelSvg({ layer: "disc", id: "phdisc" });
  const uri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(disc);
  const wedge = landed && S && S.w >= 0 ? (E.WEDGES[S.w] || {}) : null;
  const pop = wedge ? (wedge.t === "cash" ? E.money((wedge.v || 0) * (S && S.dbl ? 2 : 1)) : (E.SPECIAL[wedge.t] && E.SPECIAL[wedge.t].label) || "") : "";
  const noCons = S ? !E.hidden(E.puzzleOf(S).answer, S.rev || "", E.CONSONANTS).length : false;
  const noVow = S ? !E.hidden(E.puzzleOf(S).answer, S.rev || "", E.VOWELS).length : false;
  const mine = S ? ((S.rb || {})[uid] || 0) : 0;
  const acts = spinning ? "" : `<div class="wl-acts">
      <button type="button" class="btn btn-gold wl-spin" id="act-spin" ${noCons ? "disabled" : ""}>Spin</button>
      <div class="wl-acts-row">
        <button type="button" class="btn wl-act" id="act-vowel" ${noVow || mine < E.VOWEL_COST ? "disabled" : ""}>Buy a vowel <small>${E.money(E.VOWEL_COST)}</small></button>
        <button type="button" class="btn wl-act" id="act-solve">Solve</button>
      </div>
    </div>`;
  const hint = spinning ? `<p class="wl-flick-hint">Wheel is spinning</p>` : `<p class="wl-flick-hint">Swipe the wheel or tap Spin</p>`;
  return `<div class="wl-spin-stage">${hint}
      <div class="wl-spin-wheel wl-spin-arc${spinning ? " is-spin" : ""}${landed ? " is-landed" : ""}" id="wl-flick">
        <div class="wl-tick" aria-hidden="true"></div>
        <img class="wl-wheel-disc" id="ph-disc" alt="" width="880" height="880" src="${uri}" data-angle="${angle}">
        <div class="wl-arc-fade" aria-hidden="true"></div>
      </div>
      <p class="wl-land-pill wl-pop${landed && pop ? " is-on" : ""}" id="wl-pop">${pop ? `<b>${esc(pop)}</b>` : ""}</p>
      <div class="wl-spin-under">${ringMarkup("wl-ring")}${acts}</div>
    </div>`;
}

function takeoverHtml() {
  const w = wn();
  if (isHost() || (w.stage !== "play" && w.stage !== "lobby")) return "";
  /* Optional only, and only after a long absence. Play is never blocked. */
  const stale = typeof w.hb === "number" && w.hb < serverNow() - 60000;
  const missing = room.hostId && !(room.players && room.players[room.hostId]);
  if (!stale && !missing) return "";
  return `<p class="fine t-left"><button type="button" class="btn btn-ghost" id="take-over">Host from this phone</button></p>`;
}

/* After a result comes back to you (a hit, Lose a Turn, Spoiler, a miss in a
   one-phone game), the phone shows the board with the TV's line first, then
   the wheel. Spinning is held until then. */
let annSeen = "";
let annUntil = 0;
function announcing() { return !!(S && S.ph === "turn" && Date.now() < annUntil); }
function noteAnnounce() {
  if (!S || wn().stage !== "play" || !S.e) return;
  const key = String(S.r) + ":" + String(S.e.id) + ":" + String(S.e.k);
  if (key === annSeen) return;
  /* The first state this phone sees (a reload) is old news. */
  const first = !annSeen;
  annSeen = key;
  if (first || S.ph !== "turn" || !myTurn()) return;
  if (["start", "round", "newpz", "tnew", "spin", "time"].indexOf(S.e.k) !== -1) return;
  if (!E.describe(S.e, nameOf).text) return;
  const from = Math.max(Date.now(), landHold || 0);
  annUntil = from + 2600;
  setTimeout(render, annUntil - Date.now() + 40);
}
function isSpinMoment() {
  if (S && (S.spd || S.ph === "toss" || S.ph === "bonus")) return false;
  return !!(S && !mode && myTurn() && ((S.ph === "turn" && !announcing()) || S.ph === "spun" || (landHold && Date.now() < landHold)));
}

function solveStillValid() {
  if (!S || !room || (wn().stage || "lobby") !== "play") return false;
  if (S.ph === "bonus") return myTurn();
  if (S.ph === "toss") {
    if (E.tossIsOut(S, uid)) return false;
    return S.tb === uid || (buzzPending && !S.tb);
  }
  return S.ph === "turn" && myTurn() && mode === "solve" && !S.spd;
}

function liveSolveInput() {
  const input = $("solve-text");
  return !!(input && els.view && els.view.contains(input));
}

function swapNode(oldEl, html) {
  if (!oldEl || !html) return;
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  const next = wrap.firstElementChild;
  if (next) oldEl.replaceWith(next);
}

/* While Solve is open, rewrite the board, scores, and status in place.
   Replacing #view.innerHTML would destroy the focused input and drop the
   iOS keyboard, and a later focus() from Firebase cannot reopen it. */
function patchSolveView() {
  if (!S || !els.view) return;
  const play = els.view;
  const mine = (S.rb || {})[uid] || 0;
  const total = (S.tot || {})[uid] || 0;
  const round = play.querySelector(".wl-round");
  if (round) {
    round.innerHTML = `<span>Round ${S.r} of ${S.n}${S.dbl ? " · Double" : ""}</span><span>This round <b>${E.money(mine)}</b></span><span>Total <b>${E.money(total)}</b></span>`;
  }
  const pill = play.querySelector(".wl-turnpill");
  if (pill) pill.textContent = S.ph === "toss" || S.ph === "tosswon" ? "Toss-Up" : myTurn() ? "Your turn" : nameOf(E.current(S));
  const cat = play.querySelector(".wl-cat");
  const board = play.querySelector(".wl-board");
  if (cat || board) {
    const wrap = document.createElement("div");
    wrap.innerHTML = boardHtml();
    const nextCat = wrap.querySelector(".wl-cat");
    const nextBoard = wrap.querySelector(".wl-board");
    if (cat && nextCat) cat.textContent = nextCat.textContent;
    if (board && nextBoard) {
      board.setAttribute("aria-label", nextBoard.getAttribute("aria-label") || "");
      board.innerHTML = nextBoard.innerHTML;
    }
  }
  const bhtml = bannerHtml();
  const banner = play.querySelector(".wl-banner");
  if (!bhtml) {
    if (banner) banner.remove();
  } else if (banner) {
    const wrap = document.createElement("div");
    wrap.innerHTML = bhtml;
    const next = wrap.firstElementChild;
    if (next) {
      banner.className = next.className;
      banner.textContent = next.textContent;
    }
  }
  const scores = play.querySelector(".wl-scores");
  if (scores) swapNode(scores, scoresHtml());
  const used = play.querySelector(".wl-used");
  if (used) swapNode(used, usedHtml());
  const turn = play.querySelector(".wl-turn");
  if (!turn) return;
  if (S.ph === "toss" && S.tb === uid) {
    const heading = turn.querySelector(".wl-waitbig");
    if (heading) {
      heading.textContent = "You buzzed in!";
      let count = turn.querySelector(".wl-toss-count");
      if (!count) {
        count = document.createElement("p");
        count.className = "bb-status wl-toss-count";
        heading.after(count);
      }
      const left = Math.max(0, Math.ceil((S.tu - serverNow()) / 1000));
      count.textContent = left + (left === 1 ? " second left" : " seconds left");
    }
  }
  let noteEl = turn.querySelector(".wl-note");
  if (note) {
    if (!noteEl) {
      noteEl = document.createElement("p");
      noteEl.className = "wl-note";
      noteEl.setAttribute("role", "alert");
      const anchor = turn.querySelector(".bb-status") || turn.querySelector(".wl-waitbig");
      if (anchor) anchor.after(noteEl);
      else turn.insertBefore(noteEl, turn.firstChild);
    }
    noteEl.textContent = note;
  } else if (noteEl) noteEl.remove();
  let waitEl = turn.querySelector(".fine.t-left");
  if (sending) {
    if (!waitEl) {
      waitEl = document.createElement("p");
      waitEl.className = "fine t-left";
      waitEl.textContent = "Sending\u2026";
      turn.appendChild(waitEl);
    }
  } else if (waitEl) waitEl.remove();
}

let solveHoldWanted = false;
async function writeSolveHold(on) {
  if (!code || !room || !S) return;
  if (on && (S.ph !== "turn" || !myTurn() || S.spd || !E.timerOn(S))) return;
  const now = serverNow();
  try {
    await runTransaction(ref(db, path() + "/wheel"), (w) => {
      if (!w || typeof w.s !== "string") return;
      let state;
      try { state = JSON.parse(w.s); } catch (e) { return; }
      if (!state || state.opt === 1) return;
      const next = on ? E.holdSolve(state, uid, now) : E.releaseSolve(state, uid, now);
      if (!next || next === state) return;
      const out = {};
      Object.keys(w).forEach((k) => { out[k] = w[k]; });
      out.s = JSON.stringify(next);
      out.a = (typeof w.a === "number" ? w.a : 0) + 1;
      if (out.hb !== undefined) delete out.hb;
      return out;
    });
  } catch (e) { console.warn(e); }
  if (on && !solveHoldWanted) await writeSolveHold(false);
}

let releasingHold = false;
function maybeReleaseAbandonedHold() {
  if (!S || !S.svl || !myTurn() || !code || !room) return;
  if (mode === "solve" && solveStillValid()) return;
  if (liveSolveInput() && solveStillValid()) return;
  if (releasingHold) return;
  releasingHold = true;
  solveHoldWanted = false;
  writeSolveHold(false).then(function () { releasingHold = false; }, function () { releasingHold = false; });
}

let bonusFocusKey = "";
function focusBonusSolve(firstMount) {
  if (!firstMount || !S || S.ph !== "bonus" || !myTurn()) return;
  const key = String(S.r || "") + ":" + String(S.bz == null ? "" : S.bz);
  if (bonusFocusKey === key) return;
  const input = $("solve-text");
  if (!input) return;
  bonusFocusKey = key;
  try { input.focus(); } catch (e) {}
}

async function endNight() {
  if (!isHost() || !code) return;
  if ((wn().stage || "lobby") === "play") {
    setError("Finish or quit this game first.");
    return;
  }
  try {
    await update(ref(db, path()), { "lobby/stage": "endnight" });
  } catch (e) {
    setError("Couldn't reach the TV.");
  }
}

function renderPlay() {
  const spinMoment = isSpinMoment();
  if (spinMoment) {
    return `${hudHtml()}${boardHtml()}<div class="wl-turn">${turnHtml()}</div>${playFootHtml()}`;
  }
  return `${hudHtml()}
    ${boardHtml()}${bannerHtml()}<div class="wl-turn">${turnHtml()}</div>${scoresHtml()}${usedHtml()}${takeoverHtml()}`;
}

/* Spin moment hides the scores and the top-right row, and it has no letter
   keys. The player chips and Leave sit under the wheel. Everywhere else,
   Leave is the top-right pill (same row as Host, not inside the Host sheet
   and not under the letter keys). Both ask "Leave?" first, same as the
   back arrow. */
function playFootHtml() {
  const turn = E.current(S);
  const chips = '<ul class="wl-foot-who" aria-label="Players">' + S.o.map((pid) =>
    `<li class="${((S.ph === "toss" && S.tb && pid === S.tb) || (pid === turn && S.ph !== "solved" && S.ph !== "over" && S.ph !== "toss" && S.ph !== "tosswon")) ? "is-turn" : ""}${pid === uid ? " is-me" : ""}">` +
    `<i style="background:${avOf(pid)}"></i><span>${esc(nameOf(pid))}${pid === uid ? " (you)" : ""}</span>` +
    `<b>${E.money((S.rb || {})[pid] || 0)}</b></li>`).join("") + "</ul>";
  return `<div class="wl-play-foot">${chips}<button type="button" class="wl-leave" id="wl-leave">Leave</button></div>`;
}

function chipRow(label, group, choices) {
  const cur = currentOpt();
  const buttons = choices.map((c) => {
    const on = group === "n" ? cur.n === c.id : group === "pack" ? cur.pack === c.id : group === "timer" ? cur.timer === c.id : cur[group] === c.id;
    return `<button type="button" class="wl-pick${on ? " is-on" : ""}" data-opt="${group}" data-val="${esc(String(c.id))}" aria-pressed="${on ? "true" : "false"}">${esc(c.label)}</button>`;
  }).join("");
  return `<p class="wl-opt-label" id="opt-${group}">${label}</p><div class="wl-picks" role="radiogroup" aria-labelledby="opt-${group}">${buttons}</div>`;
}
function switchRow(label, group) {
  const on = currentOpt()[group] !== 0;
  return `<div class="wl-switch" role="radiogroup" aria-label="${esc(label)}">
      <span class="wl-switch-label" id="opt-${group}">${esc(label)}</span>
      <span class="wl-switch-btns">
        <button type="button" class="wl-pick${on ? " is-on" : ""}" data-opt="${group}" data-val="1" aria-pressed="${on ? "true" : "false"}">On</button>
        <button type="button" class="wl-pick${on ? "" : " is-on"}" data-opt="${group}" data-val="0" aria-pressed="${on ? "false" : "true"}">Off</button>
      </span>
    </div>`;
}
function optionsHtml() {
  const o = currentOpt();
  if (!isHost()) return `<p class="wl-settings">${esc(E.settingsLine(o))}</p>`;
  const timers = [{ id: 0, label: "Off" }, { id: 20, label: "20s" }, { id: 30, label: "30s" }, { id: 45, label: "45s" }];
  return `<div class="wl-opts">
      ${chipRow("Rounds", "n", E.ROUND_CHOICES.map((n) => ({ id: n, label: String(n) })))}
      ${chipRow("Puzzles", "pack", E.PACKS.map((p) => ({ id: p.id, label: p.label })))}
      ${chipRow("Turn timer", "timer", timers)}
      ${switchRow("Toss-up", "toss")}
      ${switchRow("Free spin", "free")}
      ${switchRow("Mystery", "mystery")}
      ${switchRow("Speed round", "speed")}
      ${switchRow("Bonus puzzle", "bonus")}
    </div>
    <p class="fine t-left">No repeats. Last place spins first on the double round. One Toss-Up opens the game on a separate puzzle to decide who spins first.</p>`;
}
function seatHtml(pid) {
  const tags = [];
  if (pid === room.hostId) tags.push("host");
  if (pid === uid) tags.push("you");
  const initial = (nameOf(pid).charAt(0) || "?").toUpperCase();
  return `<li class="wl-seat${pid === uid ? " is-you" : ""}">
      <span class="wl-medal" aria-hidden="true"><i style="background:${avOf(pid)}"></i><b>${esc(initial)}</b></span>
      <span class="wl-seat-name">${esc(nameOf(pid))}</span>
      ${tags.length ? `<small>${esc(tags.join(" · "))}</small>` : ""}
    </li>`;
}
function gearSvg() {
  return `<svg class="wl-gear-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10.2 2.4h3.6l.4 2.2a7.6 7.6 0 0 1 1.8.8l2-1.1 2.5 2.5-1.1 2a7.6 7.6 0 0 1 .8 1.8l2.2.4v3.6l-2.2.4a7.6 7.6 0 0 1-.8 1.8l1.1 2-2.5 2.5-2-1.1a7.6 7.6 0 0 1-1.8.8l-.4 2.2h-3.6l-.4-2.2a7.6 7.6 0 0 1-1.8-.8l-2 1.1-2.5-2.5 1.1-2a7.6 7.6 0 0 1-.8-1.8L2.4 13.8v-3.6l2.2-.4a7.6 7.6 0 0 1 .8-1.8l-1.1-2 2.5-2.5 2 1.1a7.6 7.6 0 0 1 1.8-.8l.4-2.2zM12 9.2A2.8 2.8 0 1 0 12 14.8 2.8 2.8 0 0 0 12 9.2z"/></svg>`;
}
function paintGearSheet() {
  if (!els["gear-body"]) return;
  if (isHost() && (wn().stage || "lobby") === "lobby") els["gear-body"].innerHTML = optionsHtml();
  else els["gear-body"].innerHTML = "";
  show(els["gear-sheet"], gearOpen && isHost() && (wn().stage || "lobby") === "lobby");
  document.body.classList.toggle("wl-sheet-open", hostOpen || (gearOpen && isHost()));
  const gearBtn = $("gear");
  if (gearBtn) gearBtn.setAttribute("aria-expanded", gearOpen ? "true" : "false");
  if (gearOpen) bindGearOpts();
}
function openGear(on) {
  gearOpen = !!on && isHost();
  paintGearSheet();
  if (gearOpen) bindGearOpts();
}
function bindGearOpts() {
  const root = els["gear-body"] || document;
  root.querySelectorAll("[data-opt]").forEach((btn) => btn.addEventListener("click", () => setOpt(btn.getAttribute("data-opt"), btn.getAttribute("data-val"))));
}
function renderLobby() {
  const order = joinOrder();
  const list = order.map(seatHtml).join("");
  const hostName = room && room.hostId ? nameOf(room.hostId) : "the host";
  const hostStart = isHost()
    ? `<div class="bb-actions wl-lobby-cta"><button type="button" class="btn btn-gold wl-play" id="start" ${order.length ? "" : "disabled"}>Start game</button></div>`
    : `<div class="wl-wait-stage">
        <p class="wl-wait-show">Waiting for ${esc(hostName)} to spin up the show...</p>
        <ul class="wl-roster wl-wait-you">${seatHtml(uid)}</ul>
      </div>`;
  const few = isHost() && order.length < 2 ? `<p class="wl-few">Best with 2 or more.</p>` : "";
  const settingsBtn = isHost()
    ? `<button type="button" class="wl-settings-btn" id="gear" aria-haspopup="dialog" aria-controls="gear-sheet" aria-expanded="${gearOpen ? "true" : "false"}">${gearSvg()}<span>Settings</span></button>`
    : `<p class="wl-settings">${esc(E.settingsLine(currentOpt()))}</p>`;
  return `<div class="wl-lobby">
    <h2 class="wl-lobby-kicker">Contestants</h2>
    <ul class="wl-roster">${list || "<li class='wl-seat is-empty'>Nobody yet</li>"}</ul>
    ${few}${hostStart}
    ${settingsBtn}
  </div>`;
}

function renderOver() {
  const win = E.winners(S);
  const names = win.map(nameOf);
  const order = S.o.slice().sort((a, b) => ((S.tot || {})[b] || 0) - ((S.tot || {})[a] || 0));
  const youWon = win.indexOf(uid) !== -1;
  return `<p class="kicker">Highest total</p>
    <p class="wl-win">${esc(names.length > 1 ? names.join(" and ") + " tie" : (names[0] || "Nobody") + " wins")}</p>
    ${youWon ? '<p class="bb-status">That\'s you.</p>' : '<p class="bb-status">Totals decide the winner.</p>'}
    <ol class="wl-final">${order.map((pid, i) => `<li class="${win.indexOf(pid) !== -1 ? "is-win" : ""}"><span>${i + 1}. ${esc(nameOf(pid))}</span><b>${E.money((S.tot || {})[pid] || 0)} · ${(S.sv || {})[pid] || 0} solved</b></li>`).join("")}</ol>
    <div class="bb-actions"><button type="button" class="btn btn-gold" id="again">Play again</button>
      <button type="button" class="btn btn-ghost" id="lobby">Change settings</button>
      ${isHost() && room && room.tvId ? '<button type="button" class="btn btn-ghost" id="end-night">End the night</button>' : ""}</div>`;
}

function closeHostAsks() {
  ["h-newpz-ask", "h-drop-ask", "h-reset-ask"].forEach((id) => { if (els[id]) els[id].hidden = true; });
}
function openHost(on) {
  hostOpen = !!on;
  if (!hostOpen) closeHostAsks();
  show(els["host-sheet"], hostOpen);
  if (els["host-open"]) els["host-open"].setAttribute("aria-expanded", String(hostOpen));
  document.body.classList.toggle("wl-sheet-open", hostOpen || gearOpen);
}
function askLeave() {
  if (window.GnLife && window.GnLife.back && window.GnLife.back()) return;
}
function paintRowLeave() {
  const on = !!S && wn().stage === "play" && !isSpinMoment();
  show(els["row-leave"], on);
}
function paintHostTools() {
  const on = isHost() && !!S && wn().stage === "play" && !isSpinMoment();
  show(els["host-open"], on);
  if (!on && hostOpen) openHost(false);
  const who = S ? nameOf(E.current(S)) : "";
  const solved = S && S.ph === "solved";
  const gone = !!(S && !solved && S.o.length > 1 && playerGone(E.current(S)));
  show(els["h-drop"], gone);
  if (!gone && els["h-drop-ask"]) els["h-drop-ask"].hidden = true;
  if (els["h-drop"]) els["h-drop"].textContent = gone ? "Remove " + who : "Remove player";
  if (els["h-drop-ask-text"]) els["h-drop-ask-text"].textContent = "Remove " + who + "?";
  if (els["h-endnight"]) els["h-endnight"].hidden = wn().stage === "play";
}

let qh = null;
function paintQuick(stage) {
  const slot = $("qh-slot");
  const on = isHost() && !room.tvId;
  if (!slot) return;
  if (!on) { slot.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slot, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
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
    const next = await mod.quickHostRoom("wheel");
    uid = (await mod.settledUid()) || uid;
    if (await joinRoom(next, mod.hostName(), true)) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

let lastTurnBuzz = "";
let cueSeen = -1;
let missTimer = 0;
function cueFresh(e) {
  if (!e || typeof e.at !== "number") return false;
  const age = serverNow() - e.at;
  return age >= -1000 && age < 2200;
}
function dismissMiss() {
  clearTimeout(missTimer);
  missTimer = 0;
  const box = $("wl-miss");
  if (!box) return;
  box.classList.remove("is-on");
  box.hidden = true;
}
function paintMiss(letter) {
  const box = $("wl-miss");
  if (!box || !E.missCallout) return;
  const call = E.missCallout(letter);
  const title = $("wl-miss-title");
  const sub = $("wl-miss-sub");
  if (title) title.textContent = call.title;
  if (sub) sub.textContent = call.sub;
  box.hidden = false;
  box.classList.remove("is-on");
  void box.offsetWidth;
  box.classList.add("is-on");
  clearTimeout(missTimer);
  missTimer = setTimeout(dismissMiss, E.MISS_HOLD || 2000);
}
function playLetterCue(e) {
  const tone = window.WheelTone;
  const sound = window.WheelSound || window.GnSound;
  if (tone && tone.event && tone.event(e)) return;
  /* Don't open an AudioContext here. A tap already unlocked the shared player, or sound stays off. */
  if (!sound || !sound.play || !sound.ready || !sound.ready()) return;
  if (sound.muted && sound.muted()) return;
  try {
    if (e.k === "miss" || e.k === "vmiss") sound.play("miss");
    else sound.play("ding", e.n || 1);
  } catch (err) {}
}
function noteCue(stage) {
  if (stage !== "play" || !S || !S.e || typeof S.e.id !== "number") {
    if (stage !== "play") dismissMiss();
    return;
  }
  if (S.e.id === cueSeen) return;
  const first = cueSeen < 0;
  cueSeen = S.e.id;
  const k = S.e.k;
  const letter = k === "miss" || k === "vmiss" || k === "hit" || k === "vowel";
  if (first && !(letter && cueFresh(S.e))) return;
  if (k === "miss" || k === "vmiss") {
    paintMiss(S.e.l);
    if (S.e.p === uid && window.WheelVibe) { try { window.WheelVibe.miss(); } catch (err) {} }
    playLetterCue(S.e);
    return;
  }
  if (k === "hit" || k === "vowel") {
    dismissMiss();
    playLetterCue(S.e);
    return;
  }
  if (k === "solve" || k === "over") dismissMiss();
}
function render() {
  show(els.connect, false);
  if (!code || !room) return;
  const w = wn();
  let stage = w.stage || "lobby";
  if ((stage === "play" || stage === "over") && !S) stage = "lobby";
  els.play.classList.toggle("is-ingame", stage !== "lobby");
  document.body.classList.toggle("wl-lobby-on", stage === "lobby");
  if (stage !== "lobby" && gearOpen) openGear(false);
  paintQuick(stage);
  setHint(stage === "lobby" ? (room.tvId ? "The TV is showing this room." : "Everyone joins with this code, or scans the TV's QR code.") : "");
  /* Toss-up ending (solved, timed out, or letters done) must close the box
     even when this phone now has the spin. */
  if (S && solvePh === "toss" && S.ph !== "toss") {
    mode = "";
    solveDraft = "";
  }
  if (S) solvePh = S.ph;
  else solvePh = "";
  /* Anyone may buzz during a toss-up, so keep the answer box open there. */
  if (S && S.ph !== "toss" && S.ph !== "bonus" && (S.ph !== "turn" || !myTurn())) { if (mode) mode = ""; }
  if (S && S.ph === "toss") {
    if ((S.tb === uid || (buzzPending && !S.tb)) && !E.tossIsOut(S, uid)) mode = "solve";
    else { mode = ""; solveDraft = ""; }
  }
  const pzKey = S ? (S.r || "") + ":" + ((S.pz && S.pz[(S.r || 1) - 1] != null) ? S.pz[(S.r || 1) - 1] : "") + ":" + (S.ph === "bonus" ? "b" + S.bz : "") : "";
  if (pzKey !== solveFor) { solveFor = pzKey; solveDraft = ""; if (mode === "solve") mode = ""; }
  if (!solveStillValid()) {
    if (mode === "solve") mode = "";
    solveDraft = "";
  }
  maybeReleaseAbandonedHold();
  if (S && stage === "play") {
    const buzz = myTurn() && S.ph === "turn" ? S.r + ":" + S.e.id : "";
    if (buzz && buzz !== lastTurnBuzz) vibe([30, 40, 30]);
    lastTurnBuzz = buzz;
  }
  noteAnnounce();
  noteCue(stage);
  const keepSolve = solveStillValid() && liveSolveInput();
  let html = lastHtml;
  if (!keepSolve) {
    html = "";
    if (stage === "lobby") { html = renderLobby(); if (isHost()) publishOpt(); paintGearSheet(); }
    else if (stage === "over") html = renderOver();
    else html = renderPlay();
  }
  if (keepSolve) {
    patchSolveView();
  } else if (html !== lastHtml) {
    els.view.innerHTML = html;
    lastHtml = html;
    bindView();
    const input = $("solve-text");
    if (input && solveDraft && !input.value) input.value = solveDraft;
    focusBonusSolve(true);
  } else {
    focusBonusSolve(true);
  }
  paintHostTools();
  paintRowLeave();
  sizePhoneBoard();
  const spinMoment = isSpinMoment();
  document.body.classList.toggle("wl-spin-moment", spinMoment);
  document.documentElement.classList.toggle("wl-spin-moment", spinMoment);
  if (spinMoment && hostOpen) openHost(false);
  document.body.classList.remove("wl-has-peek");
  document.documentElement.classList.remove("wl-has-peek");
  const turnKey = S ? String(S.t) + ":" + String(S.ph) + ":" + String(E.current(S) || "") : "";
  if (turnKey !== lastTurnKey) {
    if (!spinMoment) restRot = null;
    lastTurnKey = turnKey;
  }
  spinLoop();
  bindFlick();
  paintRing();
  armGone();
}

/* The phone's wheel follows the same CSS ease as the TV. */
let spinArmed = "";
let restRot = null;
let landHold = 0;
let lastTurnKey = "";
function setDiscAngle(el, angle) {
  if (!el) return;
  const t = "rotate(" + angle.toFixed(2) + "deg)";
  el.style.webkitTransform = t;
  el.style.transform = t;
  el.setAttribute("data-angle", angle.toFixed(2));
}
function spinLoop() {
  const el = $("ph-disc") || $("ph-rot");
  if (!el || !S) return;
  if (S.ph !== "spun" || !S.at) {
    spinArmed = "";
    el.removeAttribute("data-spin");
    el.style.webkitTransition = "none";
    el.style.transition = "none";
    const hold = typeof restRot === "number" ? restRot : (S.rot || 0);
    setDiscAngle(el, hold);
    return;
  }
  const key = String(S.at) + ":" + String(S.rot);
  /* Key lives on the node so a remount mid-spin restarts from spinAngle. */
  if (el.getAttribute("data-spin") === key) return;
  el.setAttribute("data-spin", key);
  spinArmed = key;
  const now = serverNow();
  const left = S.at - now;
  const from = E.spinAngle(S, now);
  const to = S.rot || 0;
  el.style.webkitTransition = "none";
  el.style.transition = "none";
  setDiscAngle(el, from);
  void el.offsetWidth;
  if (left <= 16) { setDiscAngle(el, to); armLandPop(); return; }
  watchSpinPegs();
  const ease = "cubic-bezier(0.215, 0.61, 0.355, 1)";
  el.style.webkitTransition = "-webkit-transform " + left + "ms " + ease;
  el.style.transition = "transform " + left + "ms " + ease;
  setDiscAngle(el, to);
  el.addEventListener("transitionend", armLandPop, { once: true });
}
let pegRaf = 0;
let pegLast = null;
let pegKey = "";
function watchSpinPegs() {
  if (pegRaf) return;
  const frame = () => {
    pegRaf = 0;
    if (!S || S.ph !== "spun" || !S.at || serverNow() >= S.at) { pegLast = null; return; }
    const key = String(S.at);
    if (key !== pegKey) { pegKey = key; pegLast = null; }
    const peg = E.pegIndex(E.spinAngle(S, serverNow()));
    if (pegLast == null) pegLast = peg;
    else if (peg !== pegLast) {
      pegLast = peg;
      const tick = document.querySelector("#wl-flick .wl-tick");
      if (tick) {
        tick.classList.remove("is-tick");
        void tick.offsetWidth;
        tick.classList.add("is-tick");
      }
      if (window.GnSound && window.GnSound.play) { try { window.GnSound.play("tick"); } catch (e) {} }
    }
    pegRaf = requestAnimationFrame(frame);
  };
  pegRaf = requestAnimationFrame(frame);
}
function armLandPop() {
  if (landHold && Date.now() < landHold) return;
  const stage = $("wl-flick");
  if (stage) stage.classList.add("is-landed");
  const pop = $("wl-pop");
  if (pop && S && S.w >= 0) {
    const wedge = E.WEDGES[S.w] || {};
    const label = wedge.t === "cash" ? E.money(wedge.v) : ((E.SPECIAL[wedge.t] && E.SPECIAL[wedge.t].label) || "");
    if (label) { pop.innerHTML = "<b>" + esc(label) + "</b>"; pop.classList.add("is-on"); }
  }
  landHold = Date.now() + 700;
  setTimeout(() => { if (Date.now() >= landHold - 20) render(); }, 760);
}

function bindFlick() {
  const box = $("wl-flick");
  const disc = $("ph-disc");
  if (!box || !disc || !S || S.ph !== "turn" || !myTurn()) return;
  if (box.dataset.bound) return;
  box.dataset.bound = "1";
  const STEP = 360 / E.WEDGES.length;
  const REST_VEL = 0.04;
  let down = false, lastA = 0, cur = S.rot || 0, samples = [], lastPeg = 0;
  const point = (ev) => {
    if (ev.clientX != null) return { x: ev.clientX, y: ev.clientY };
    const t = ev.touches && ev.touches[0] || ev.changedTouches && ev.changedTouches[0];
    return t ? { x: t.clientX, y: t.clientY } : null;
  };
  const angleAt = (ev) => {
    const pt = point(ev);
    if (!pt) return lastA;
    const r = disc.getBoundingClientRect();
    const x = pt.x - (r.left + r.width / 2);
    const y = pt.y - (r.top + r.height / 2);
    return Math.atan2(y, x) * 180 / Math.PI;
  };
  const velFromSamples = (now) => {
    const window = samples.filter((s) => now - s.t <= 80);
    if (window.length < 2) return 0;
    const a = window[0], b = window[window.length - 1];
    let d = b.a - a.a;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    const dt = Math.max(8, b.t - a.t);
    return d / dt;
  };
  const tickPegs = () => {
    const peg = E.pegIndex(cur);
    if (peg === lastPeg) return;
    lastPeg = peg;
    const tick = box.querySelector(".wl-tick");
    if (tick) {
      tick.classList.remove("is-tick");
      void tick.offsetWidth;
      tick.classList.add("is-tick");
    }
    if (window.GnSound && window.GnSound.play) { try { window.GnSound.play("tick"); } catch (e) {} }
    vibe(8);
  };
  const fromHub = (ev) => !!(ev.target && ev.target.closest && ev.target.closest("#act-spin, button.wl-hub"));
  const start = (ev) => {
    if (!myTurn() || S.ph !== "turn" || announcing() || sending) return;
    if (fromHub(ev)) return;
    down = true; samples = [];
    lastA = angleAt(ev);
    const now = performance.now();
    samples.push({ a: lastA, t: now });
    cur = parseFloat(disc.getAttribute("data-angle") || "0");
    if (!isFinite(cur)) cur = (typeof restRot === "number" ? restRot : (S.rot || 0));
    lastPeg = E.pegIndex(cur);
    box.classList.add("is-drag");
    document.documentElement.classList.add("wl-dragging");
    disc.style.transition = "none";
    disc.style.webkitTransition = "none";
    if (ev.pointerId != null && box.setPointerCapture) {
      try { box.setPointerCapture(ev.pointerId); } catch (e) {}
    }
    ev.preventDefault();
  };
  const move = (ev) => {
    if (!down) return;
    const a = angleAt(ev);
    const now = performance.now();
    let d = a - lastA;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    cur += d;
    lastA = a;
    samples.push({ a: a, t: now });
    if (samples.length > 20) samples = samples.slice(-20);
    setDiscAngle(disc, cur);
    tickPegs();
    ev.preventDefault();
  };
  const end = (ev) => {
    if (!down) return;
    down = false;
    box.classList.remove("is-drag");
    document.documentElement.classList.remove("wl-dragging");
    const now = performance.now();
    const vel = velFromSamples(now);
    /* Held or slow release: the wheel stays where you left it. No turn used. */
    if (!isFinite(vel) || Math.abs(vel) < REST_VEL) {
      restRot = cur;
      if (ev) ev.preventDefault();
      return;
    }
    /* The turn moved on while the finger was down: put the wheel back. */
    if (!myTurn() || S.ph !== "turn" || announcing()) {
      restRot = null;
      setDiscAngle(disc, S.rot || 0);
      if (ev) ev.preventDefault();
      return;
    }
    const forced = forcedWedge();
    const arg = { vel, from: cur, d: vel < 0 ? -1 : 1 };
    if (typeof forced === "number") arg.w = forced;
    restRot = null;
    vibe(Math.min(40, 12 + Math.abs(vel) * 40));
    doMove("spin", arg);
    if (ev) ev.preventDefault();
  };
  box.addEventListener("pointerdown", start);
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
  box.addEventListener("touchstart", start, { passive: false });
  box.addEventListener("touchmove", move, { passive: false });
  box.addEventListener("touchend", end);
}

function bindView() {
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("start", () => startGame());
  on("again", () => startGame());
  on("lobby", () => resetGame());
  on("end-night", () => endNight());
  on("gear", () => { openGear(!gearOpen); });
  if (gearOpen) bindGearOpts();
  on("act-next", () => hostTool("next"));
  on("act-spin", () => doMove("spin"));
  on("act-vowel", () => { mode = "vowel"; note = ""; render(); });
  on("act-solve", () => {
    if (S && S.ph === "toss") { sendTossBuzz(); return; }
    mode = "solve";
    note = "";
    render();
    if (S && S.ph === "turn") {
      solveHoldWanted = true;
      writeSolveHold(true);
    }
    setTimeout(() => { const i = $("solve-text"); if (i) i.focus(); }, 0);
  });
  on("cancel", () => {
    const held = solveHoldWanted || !!(S && S.ph === "turn" && S.svl);
    solveHoldWanted = false;
    mode = "";
    solveDraft = "";
    note = "";
    render();
    if (held) writeSolveHold(false);
  });
  on("solve-go", () => doMove("solve", solveDraft));
  on("take-over", () => takeOver());
  on("wl-leave", () => askLeave());
  const input = $("solve-text");
  if (input) {
    input.addEventListener("input", () => { solveDraft = input.value.replace(/[\u2018\u2019]/g, "'").toUpperCase().replace(/[^A-Z '&!?.,-]/g, ""); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doMove("solve", solveDraft); } });
  }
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
els["row-leave"].addEventListener("click", () => askLeave());
els["host-open"].addEventListener("click", () => { openHost(!hostOpen); });
els["host-done"].addEventListener("click", () => { openHost(false); });
els["host-sheet"].addEventListener("click", (event) => { if (event.target === els["host-sheet"]) openHost(false); });
if (els["gear-done"]) els["gear-done"].addEventListener("click", () => { openGear(false); });
if (els["gear-sheet"]) els["gear-sheet"].addEventListener("click", (event) => { if (event.target === els["gear-sheet"]) openGear(false); });
if (els["copy-code"]) els["copy-code"].addEventListener("click", () => { copyRoomCode(); });
els["h-newpz"].addEventListener("click", () => { closeHostAsks(); els["h-newpz-ask"].hidden = false; });
els["h-newpz-no"].addEventListener("click", () => { els["h-newpz-ask"].hidden = true; });
els["h-newpz-yes"].addEventListener("click", () => { closeHostAsks(); openHost(false); hostTool("newpz"); });
els["h-drop"].addEventListener("click", () => { closeHostAsks(); els["h-drop-ask"].hidden = false; });
els["h-drop-no"].addEventListener("click", () => { els["h-drop-ask"].hidden = true; });
els["h-drop-yes"].addEventListener("click", () => { closeHostAsks(); openHost(false); hostTool("drop"); });
els["h-reset"].addEventListener("click", () => { closeHostAsks(); els["h-reset-ask"].hidden = false; });
els["h-reset-no"].addEventListener("click", () => { els["h-reset-ask"].hidden = true; });
els["h-reset-yes"].addEventListener("click", () => { closeHostAsks(); openHost(false); resetGame(); });
if (els["h-endnight"]) els["h-endnight"].addEventListener("click", () => { openHost(false); endNight(); });
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (gearOpen) openGear(false);
  else if (hostOpen) openHost(false);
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

/* The host's spin timer can be late when the phone sleeps; check again
   whenever the page comes back. */
if (els.view) {
  els.view.addEventListener("click", (event) => {
    const letter = event.target.closest("[data-letter]");
    if (letter && !letter.disabled) { doMove("letter", letter.getAttribute("data-letter")); return; }
    const vowel = event.target.closest("[data-vowel]");
    if (vowel && !vowel.disabled) { doMove("vowel", vowel.getAttribute("data-vowel")); }
  });
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pump(); });
setInterval(() => { pump(); paintRing(); }, 1000);
window.addEventListener("resize", () => sizePhoneBoard());

/* ---------- boot ---------- */

/* Localhost only: paint a real missed-letter result without opening a room. */
function localMissPreview() {
  let host = "";
  try { host = location.hostname; } catch (e) { return false; }
  if (host !== "localhost" && host !== "127.0.0.1") return false;
  if (param("preview") !== "miss") return false;
  const order = ["p1", "p2"];
  let s = E.newGame(order, [0, 0, 0], 1);
  let spun = E.act(s, "p1", "spin", { w: 0, ms: 2200 }, 20);
  if (!spun.ok) return false;
  s = E.land(spun.state, 3000);
  const hit = E.act(s, "p1", "letter", "T", 4000);
  if (!hit.ok || hit.state.e.k !== "hit") return false;
  s = hit.state;
  spun = E.act(s, "p1", "spin", { w: 1, ms: 2200 }, 5000);
  if (!spun.ok) return false;
  s = E.land(spun.state, 8000);
  let ch = "Q";
  const answer = E.puzzleOf(s).answer;
  if (answer.indexOf(ch) !== -1) {
    const cons = E.CONSONANTS;
    for (let i = 0; i < cons.length; i++) {
      if (answer.indexOf(cons.charAt(i)) === -1) { ch = cons.charAt(i); break; }
    }
  }
  const missed = E.act(s, "p1", "letter", ch, 9000);
  if (!missed.ok || missed.state.e.k !== "miss") return false;
  s = missed.state;
  s.e.at = Date.now();
  uid = "p1";
  code = "PLAY";
  myName = "Sam";
  room = {
    hostId: "p2",
    game: "wheel",
    tvId: "tv",
    players: {
      p1: { name: "Sam", av: 0, joined: 1 },
      p2: { name: "Alex", av: 1, joined: 2 }
    },
    wheel: { stage: "play", a: 3, s: JSON.stringify(s) }
  };
  S = s;
  sRaw = room.wheel.s;
  show(els.connect, false);
  show(els.gate, false);
  show(els.play, true);
  if (els["room-code"]) els["room-code"].textContent = "PLAY";
  document.title = "Sam \u00b7 PLAY";
  render();
  return true;
}

async function copyRoomCode() {
  const value = code || (els["room-code"] && els["room-code"].textContent) || "";
  if (!value) return;
  const btn = els["copy-code"];
  try {
    if (navigator.share) {
      await navigator.share({ title: "Wheel of Misfortune", text: "Join Wheel of Misfortune. Room code " + value });
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
    }
    if (btn) btn.textContent = "Copied";
  } catch (e) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(value);
      if (btn) btn.textContent = "Copied";
    } catch (e2) {}
  }
  setTimeout(() => { if (btn) btn.textContent = "Copy code"; }, 1400);
}

function localLobbyPreview() {
  let host = "";
  try { host = location.hostname; } catch (e) { return false; }
  if (host !== "localhost" && host !== "127.0.0.1") return false;
  const preview = param("preview");
  if (preview !== "lobby" && preview !== "guest") return false;
  uid = preview === "guest" ? "p2" : "p1";
  code = "SHOW";
  myName = preview === "guest" ? "Blair" : "Alex";
  room = {
    hostId: "p1",
    game: "wheel",
    tvId: "tv",
    players: {
      p1: { name: "Alex", av: 5, joined: 1 },
      p2: { name: "Blair", av: 0, joined: 2 },
      p3: { name: "Casey", av: 3, joined: 3 }
    },
    wheel: { stage: "lobby" }
  };
  show(els.connect, false);
  show(els.gate, false);
  show(els.play, true);
  if (els["room-code"]) els["room-code"].textContent = "SHOW";
  document.title = myName + " · SHOW";
  render();
  return true;
}

function boot() {
  if (localMissPreview()) return;
  if (localLobbyPreview()) return;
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
