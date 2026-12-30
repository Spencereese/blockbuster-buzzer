/* Close Enough: phone view.
   Rules live in engine.js (shared with the TV). Any connected phone or the
   TV runs due steps in a transaction on rooms/{code}/close/g, so a
   backgrounded host never blocks a round. Phones lock answers at
   close/in/{uid} (with q = the step id) and play their one fake-tip card at
   close/sab/{uid}. The phone stays lean: keypad, lock-in, a status chip. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, takeHost, claimSeat, markOnline } from "../hostsync.js";
import {
  ref, get, set, update, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.CloseEngine;
const PK = window.CloseEnoughPacks;
const GAME = "close";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-close";
const AV_KEY = "gn-close-av";
const RECENT_KEY = "gn-close-recent";
const AVATARS = E.AVATARS;
const ROUND_OPTS = [5, 8, 10, 12];
const PROMPTS = PK.packs.family.prompts;
function promptList() {
  if (!window.GnHouse || !window.GnHouse.allow) return PROMPTS;
  const list = PROMPTS.filter((p) => window.GnHouse.allow("close", p));
  return list.length ? list : PROMPTS;
}

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit",
  "play", "hud", "view", "sheet"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let S = null;
let sRaw = "";
let myName = "";
let avPref = 0;
let unwatch = null;
let offset = 0;
let lastHtml = "";
let sheet = "";
/* Typed drafts, reset each step. */
let draftFor = -1;
let draft = "";
let slots = ["", "", ""];
let slot = 0;
let promptAt = -1;
let sending = false;
let previewing = false;

function setError(text) { if (els.error) els.error.textContent = text || ""; }
function show(el, on) { if (el) el.hidden = !on; }
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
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
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function path() { return "rooms/" + code; }
function cn() { return (room && room.close) || {}; }
function gn() { return cn().g || {}; }
function cfg() { return E.cleanCfg(cn().cfg); }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) { const row = room && room.players && room.players[pid]; return row && row.name ? row.name : "Someone"; }
/* A player's icon (validated: other players write it) for lobby lists. */
function icoOf(pid) {
  const r = room && room.players && room.players[pid];
  return r && validIcon(r.icon) ? r.icon + " " : "";
}
function freeAvClose(players, want) {
  const n = AVATARS.length;
  const used = {};
  Object.keys(players || {}).forEach((pid) => { const r = players[pid]; if (pid !== uid && r && typeof r.av === "number") used[r.av] = true; });
  for (let i = 0; i < n; i += 1) { const c = (want + i) % n; if (!used[c]) return c; }
  return want;
}
function avOf(pid) {
  const order = joinOrder();
  const seen = {};
  let clash = false;
  order.forEach((id) => {
    const row = room && room.players && room.players[id];
    const av = row && typeof row.av === "number" ? row.av : 0;
    if (seen[av]) clash = true;
    seen[av] = true;
  });
  if (clash) {
    const at = order.indexOf(pid);
    if (at >= 0) return AVATARS[at % AVATARS.length];
  }
  const row = room && room.players && room.players[pid];
  return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0];
}
function joinOrder() {
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].name)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}
function parseState() {
  const raw = gn().s;
  if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
  if (raw === sRaw) return;
  try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
}
function buzz(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
function goTo(game) {
  const hop = window.HUB && window.HUB.hop && window.HUB.hop(game, location.href, code, myName, EMULATOR);
  location.replace(hop || new URL("../room/index.html?room=" + code + (myName ? "&name=" + encodeURIComponent(myName) : ""), location.href).href);
}
/* Road Trip reuses this room shape (game stays "close") and marks the
   blob kind "road". Send those phones to the car controller. */
function isRoadRoom(data) {
  try {
    const raw = data && data.close && data.close.g && data.close.g.s;
    if (typeof raw !== "string") return false;
    return JSON.parse(raw).kind === "road";
  } catch (e) { return false; }
}
function goRoad(data, roomCode, name) {
  if (!isRoadRoom(data)) return false;
  const u = new URL("../roadtrip/index.html", location.href);
  u.search = "";
  const c = roomCode || code || "";
  if (c) u.searchParams.set("room", c);
  const who = name || myName || "";
  if (who) u.searchParams.set("name", who);
  if (EMULATOR) u.searchParams.set("emu", "1");
  location.replace(u.href);
  return true;
}
function showCodeInUrl(next) {
  try {
    const url = new URL(location.href);
    if (next) url.searchParams.set("room", next); else url.searchParams.delete("room");
    if (EMULATOR) url.searchParams.set("emu", "1");
    url.searchParams.delete("name");
    url.searchParams.delete("host");
    history.replaceState(null, "", url.pathname + url.search);
  } catch (e) {}
}

onValue(ref(db, ".info/serverTimeOffset"), (snap) => { const v = snap.val(); offset = typeof v === "number" ? v : 0; });

/* ---------- join ---------- */

function paintAvatars() {
  els["join-av"].innerHTML = AVATARS.map((color, i) =>
    `<button type="button" data-av="${i}" class="${i === avPref ? "is-on" : ""}" style="background:${color}" aria-label="Color ${i + 1}"></button>`).join("");
}
function savedPlayer() { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; } }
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
  uid = (auth.currentUser && auth.currentUser.uid) || uid;
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  code = value;
  myName = name;
  if (data.game !== GAME) { goTo(data.game); return true; }
  if (goRoad(data, value, name)) return true;
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  if (!(window.GnHouse && window.GnHouse.rules().unique === false) && nameTaken(data.players, name)) { setError("That name is taken."); return false; }
  const av = previous && typeof previous.av === "number" ? previous.av : freeAvClose(data.players, avPref);
  const claimed = await claimSeat(value, uid, name, {
    now: serverNow(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: { name, score: previous && typeof previous.score === "number" ? previous.score : 0, joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(), av, ...iconField() }
  });
  if (!claimed.ok && claimed.taken) { setError("That name is taken."); return false; }
  /* First phone in hosts; a join never replaces a host who is still here. */
  const hostId = await joinHost(value, uid, data);
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  document.title = name + " \u00b7 " + value;
  setError("");
  show(els.gate, false);
  show(els.play, true);
  watchRoom();
  markOnline(value, uid);
  return true;
}

function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = gn().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: GAME, stage: st, inGame: st === "play", over: st === "over",
    isHost: isHost(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow,
    /* The engine moves its own clocks on after a pause (any device), so
       the host has nothing extra to shift. */
    shift: () => ({}),
    write: (patch) => update(ref(db, path()), patch)
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { setError("The room closed."); return; }
    room = snap.val() || {};
    if (goRoad(room, code, myName)) return;
    if (window.GnHouse) window.GnHouse.adopt(room.house);
    if (myName && window.GnHouse && window.GnHouse.blockJoin(myName, room.players, uid, room.house) === "kicked") {
      window.GnHouse.showKicked(myName);
      return;
    }
    if (room.game !== GAME) { goTo(room.game); return; }
    parseState();
    pump();
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

/* ---------- steps (any device) ---------- */

let busy = false;
function recent() { try { const l = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
async function tick() {
  if (previewing || !code || !room || busy) return false;
  if (window.GnLife && window.GnLife.paused()) return false;
  if (room.life && room.life.closed) return false;
  const c = cn();
  const opts = { order: joinOrder(), ins: c.in || {}, sabs: c.sab || {}, cfg: c.cfg, life: room.life || {}, avoid: recent(), rng: Math.random };
  const now = serverNow();
  busy = true;
  try {
    const result = await runTransaction(ref(db, path() + "/close/g"), (g) => {
      if (!g) return g;
      const res = E.tick(g, now, opts);
      return res.changed ? res.g : undefined;
    });
    return !!(result && result.committed);
  } catch (e) {
    console.warn(e);
    return false;
  } finally {
    busy = false;
  }
}
function pump() {
  if (previewing || !room) return;
  const opts = { order: joinOrder(), ins: cn().in || {}, sabs: cn().sab || {}, cfg: cn().cfg, life: room.life || {} };
  if (E.stepDue(gn(), serverNow(), opts)) tick();
}

function rememberUsed() {
  if (!S || !S.used) return;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent().concat(S.used).filter((v, i, a) => a.indexOf(v) === i).slice(-120))); } catch (e) {}
}

/* ---------- actions ---------- */

async function startGame() {
  if (previewing) return;
  try { await set(ref(db, path() + "/close/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  tick();
}
async function setCfg(patch) {
  if (previewing) return;
  const c = cfg();
  const next = Object.assign({ pack: c.pack, rounds: c.rounds, tw: c.tw }, patch);
  if (EMULATOR && param("fast") === "1") next.fast = true;
  try { await set(ref(db, path() + "/close/cfg"), next); } catch (e) { setError("Only the host or the TV can change settings."); }
}
async function lockIn(entry) {
  if (previewing || !S || sending) return;
  sending = true;
  render();
  buzz([20, 30, 50]);
  try {
    await set(ref(db, path() + "/close/in/" + uid), Object.assign({ q: S.id }, entry));
    await tick();
  } catch (e) {
    setError("That didn't go through. Try again.");
  }
  sending = false;
  render();
}
async function sendSab(to, dir) {
  if (previewing || !S) return;
  sheet = "";
  try {
    await set(ref(db, path() + "/close/sab/" + uid), { q: S.id, to, dir });
    buzz(30);
    await tick();
  } catch (e) { setError("Couldn't send the card."); }
  render();
}
async function resetLobby() {
  if (previewing || !isHost()) return;
  await update(ref(db, path() + "/close"), { "g/stage": "lobby", "g/s": null, "g/start": null, in: null, sab: null }).catch(() => {});
}

/* ---------- render ---------- */

function resetDrafts() {
  if (!S || draftFor === S.id) return;
  draftFor = S.id;
  draft = "";
  slots = ["", "", ""];
  slot = 0;
  if (S.ph === "tell" && promptAt < 0) promptAt = Math.floor(Math.random() * promptList().length);
}
function myInput() { return S ? E.inputOf(S, cn().in || {}, uid) : null; }
function role() { return S ? E.role(S, uid) : ""; }
function myScore() { return S ? (S.sc || {})[uid] || 0 : 0; }
function needCount() {
  const list = E.eligible(S, joinOrder());
  const ins = cn().in || {};
  return [list.filter((p) => E.locked(S, ins, p)).length, list.length];
}

function ico(name) {
  if (name === "clock") return '<svg class="ce-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  if (name === "card") return '<svg class="ce-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="11" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="3" width="11" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  if (name === "gear") return '<svg class="ce-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/></svg>';
  if (name === "del") return '<svg class="ce-ico ce-ico-del" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M8 5h12v14H8l-5-7 5-7z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M11 9l6 6M17 9l-6 6"/></svg>';
  const d = name === "up" ? "M6 14l6-7 6 7" : "M6 10l6 7 6-7";
  return `<svg class="ce-ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
}
function clockEnd() {
  if (!S || S.early) return 0;
  /* Only the live answer clock. Reveal, scores, and the round card
     are holds, not a second countdown that restarts on each one. */
  if ((S.ph === "guess" || S.ph === "tell") && !myInput() && S.dl) return S.dl;
  return 0;
}
function hudHtml(stage) {
  const chips = [];
  if (stage === "lobby") {
    chips.push(`<span class="ce-chip">Room <b class="ce-code">${esc(code)}</b></span>`);
  } else if (stage === "play" && S) {
    chips.push(`<span class="ce-chip">${S.rt === "show" ? "Final" : "R" + S.r + "/" + S.n}</span>`);
    const end = clockEnd();
    if (end) {
      const left = Math.max(0, Math.ceil((end - serverNow()) / 1000));
      const low = (S.ph === "guess" || S.ph === "tell") && left <= 5;
      chips.push(`<span class="ce-chip${low ? " is-low" : ""}" id="hud-timer">${ico("clock")}<b>${left}</b></span>`);
    }
    chips.push(`<span class="ce-chip is-me"><i style="background:${avOf(uid)}"></i><b>${E.fmt(myScore())}</b></span>`);
    if (S.tw && !(S.su && S.su[uid]) && S.rt !== "show") chips.push(`<span class="ce-chip">${ico("card")}<b>1</b></span>`);
  } else if (stage === "over") {
    chips.push(`<span class="ce-chip">Final <b>${E.fmt(myScore())}</b></span>`);
  }
  return chips.join("");
}

function padHtml() {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "del"];
  return '<div class="ce-pad">' + keys.map((k) =>
    `<button type="button" class="ce-key${k === "del" || k === "000" ? " is-fn" : ""}" data-k="${k}" aria-label="${k === "del" ? "Delete" : k}">${k === "del" ? ico("del") : k}</button>`).join("") + "</div>";
}
/* Years print without commas. */
const yr = () => !!(S && S.q && (S.q.y || (S.ph === "tell" && E.isYear(promptList()[promptAt]))));
const nf = (n) => E.fmt(n, yr());
function shown(v) { return v === "" ? "" : E.fmt(v, yr()); }
function tipHtml() {
  const t = S.tips && S.tips[uid];
  return t ? `<div class="ce-tip" id="ce-tip"><i>Insider tip</i><span>${esc(t.t)}</span></div>` : "";
}
function cardHtml() {
  if (!S.tw || (S.su && S.su[uid]) || (S.rt !== "guess" && S.rt !== "range")) return "";
  const others = E.eligible(S, joinOrder()).filter((p) => p !== uid);
  if (!others.length) return "";
  return `<button type="button" class="ce-card-btn" id="open-card">${ico("card")} Fake tip</button>`;
}
function lockedHtml(label, value) {
  const order = S ? E.eligible(S, joinOrder()) : [];
  const ins = cn().in || {};
  const dots = order.map((p) => `<i class="${E.locked(S, ins, p) ? "is-on" : ""}" style="background:${avOf(p)}"></i>`).join("");
  return `<div class="ce-locked"><span class="ce-lockmark" aria-hidden="true"></span><b>${esc(value)}</b>
    <div class="ce-dots" aria-hidden="true">${dots}</div></div>`;
}
function hostNextHtml() {
  if (!isHost()) return "";
  return '<button type="button" class="btn btn-gold ce-next" id="ce-next">Next</button>';
}
async function hostNext() {
  if (previewing || !isHost() || !code || !room || busy) return;
  const opts = { order: joinOrder(), ins: cn().in || {}, sabs: cn().sab || {}, cfg: cn().cfg, life: room.life || {}, avoid: recent(), rng: Math.random, adv: true };
  const now = serverNow();
  busy = true;
  try {
    await runTransaction(ref(db, path() + "/close/g"), (g) => {
      if (!g) return g;
      const res = E.tick(g, now, opts);
      return res.changed ? res.g : undefined;
    });
  } catch (e) { console.warn(e); }
  finally { busy = false; }
  render();
}

const ROUND_LINE = {
  guess: "Type a number. Closest without going over wins.",
  range: "Set a low, then a high. Only a tight range scores.",
  hilo: "Higher or lower than the TV's number. A streak pays more.",
  show: "Guess three numbers. Closest total without going over wins."
};
function renderPlay() {
  resetDrafts();
  const r = role();
  const mine = myInput();
  const q = S.q || {};
  if (S.ph === "intro") {
    const name = S.pk === "family" && S.rt === "guess" ? "Your Family" : E.NAMES[S.rt];
    const line = S.pk === "family" && (S.rt === "guess" || S.rt === "range") ? "Someone answers about themselves." : (ROUND_LINE[S.rt] || "");
    return `<div class="ce-intro"><b>${esc(name)}</b><span>${esc(line)}</span>${hostNextHtml()}</div>`;
  }
  if (S.ph === "tell") {
    if (r !== "tell") return `<div class="ce-wait ce-pulse"><i class="ce-dot ce-dot-lg" style="background:${avOf(q.teller)}"></i></div>`;
    if (mine) return lockedHtml("Your secret number", nf(mine.tell));
    return `<p class="ce-big">Your turn to answer</p><p class="ce-q is-tell" id="ce-prompt">${esc(promptList()[promptAt])}</p>
      <button type="button" class="btn btn-ghost" id="shuffle" style="width:100%;min-height:40px;margin-bottom:8px">Another question</button>
      <div class="ce-display is-empty" id="ce-display"><small>True number</small><b id="ce-live">0</b></div>
      ${padHtml()}<button type="button" class="btn btn-gold ce-lock" id="lock" disabled>Lock it in</button>`;
  }
  if (S.ph === "guess") {
    const qline = q.fam ? `${esc(nameOf(q.teller))}: \u201c${esc(q.text)}\u201d` : esc(q.text || "");
    if (r === "teller") return `<div class="ce-display"><b>${nf(q.a)}</b></div>`;
    if (r === "guess") {
      if (mine) return lockedHtml(q.u || "", nf(mine.v));
      return `<p class="ce-q">${qline}</p>${tipHtml()}${cardHtml()}
        <div class="ce-display is-empty" id="ce-display"><small>${esc(q.u || "Your guess")}</small><b id="ce-live">0</b></div>
        ${padHtml()}<button type="button" class="btn btn-gold ce-lock" id="lock" disabled>Lock in</button>`;
    }
    if (r === "range") {
      if (mine) return lockedHtml("Your range", nf(mine.lo) + " \u2013 " + nf(mine.hi));
      return `<p class="ce-q">${qline}</p>${tipHtml()}${cardHtml()}
        <div class="ce-slots"><button type="button" class="ce-slot is-on is-empty" data-slot="0"><small>Low</small><b id="ce-s0">\u2013</b></button><button type="button" class="ce-slot is-empty" data-slot="1"><small>High</small><b id="ce-s1">\u2013</b></button></div>
        <p class="ce-warn" id="ce-warn"></p>
        ${padHtml()}<button type="button" class="btn btn-gold ce-lock" id="lock" disabled>Lock range</button>`;
    }
    if (r === "hilo") {
      if (mine) return lockedHtml("", mine.hl === "hi" ? "Higher" : "Lower");
      const streak = (S.st || {})[uid] || 0;
      return `<p class="ce-q">${esc(q.text)}</p><p class="ce-dec">Higher or lower than<b>${esc(E.hiloLabel(q))}</b></p>
        <div class="ce-hl"><button type="button" class="btn btn-gold" id="hl-hi">Higher ${ico("up")}</button><button type="button" class="btn btn-ghost" id="hl-lo">Lower ${ico("down")}</button></div>
        ${streak ? `<p class="ce-wait"><small>Streak x${streak}. Next right pick is worth ${E.PTS.hilo * (streak + 1)}</small></p>` : ""}`;
    }
    if (r === "final") {
      if (mine) return lockedHtml("Your Showcase total", E.fmt(mine.vals[0] + mine.vals[1] + mine.vals[2]));
      const part = q.parts[slot];
      return `<p class="ce-big" id="ce-part-label">The Showcase \u00b7 part ${slot + 1} of 3</p><p class="ce-q" id="ce-part-q">${esc(part.q)}</p>
        <div class="ce-slots">${[0, 1, 2].map((i) => `<button type="button" class="ce-slot${i === 0 ? " is-on" : ""} is-empty" data-slot="${i}"><small>Part ${i + 1}</small><b id="ce-s${i}">\u2013</b></button>`).join("")}</div>
        ${padHtml()}<button type="button" class="btn btn-gold ce-lock" id="lock" disabled>Fill all 3</button>`;
    }
    if (r === "pred") {
      if (mine) return lockedHtml("You're backing", nameOf(mine.pick));
      return `<p class="ce-big">The Showcase</p><p class="ce-wait">Who wins it?<small>Right pick: +${E.PTS.pred}</small></p>
        <div class="ce-hl">${(S.fin || []).map((p) => `<button type="button" class="btn btn-gold" data-pick="${esc(p)}"><span class="ce-dot" style="background:${avOf(p)}"></span> ${esc(nameOf(p))}</button>`).join("")}</div>`;
    }
  }
  if (S.ph === "reveal") return revealHtml() + hostNextHtml();
  if (S.ph === "board") return rankHtml() + hostNextHtml();
  return "";
}
function rankHtml() {
  const win = E.winners(S);
  const order = E.ranked(S);
  return `<p class="ce-big">Scores</p><ol class="ce-final">${order.map((p, i) => `<li class="${win.indexOf(p) !== -1 ? "is-win" : ""}${p === uid ? " is-me" : ""}"><span>${i + 1}. ${esc(nameOf(p))}</span><b>${E.fmt((S.sc || {})[p] || 0)}</b></li>`).join("")}</ol>`;
}
function miniScale(res) {
  const row = (res.rows || []).find((x) => x.p === uid);
  if (!row || res.kind !== "guess" || typeof row.v !== "number") return "";
  const same = row.v === res.a;
  const lo = Math.min(row.v, res.a);
  const hi = Math.max(row.v, res.a);
  const span = same ? 1 : hi - lo;
  const at = (n) => (same ? 50 : 10 + 80 * ((n - lo) / span)).toFixed(1);
  return `<div class="ce-mini" aria-hidden="true"><i class="ce-mini-ans" style="left:${at(res.a)}%"></i><i class="ce-mini-me${row.over ? " is-over" : ""}" style="left:${at(row.v)}%;background:${avOf(uid)}"></i></div>`;
}

function showGuessHtml() {
  const res = S && S.res;
  if (!res || res.kind !== "show" || !S.q || !S.q.parts) return "";
  const rows = (res.rows || []).slice().sort((a, b) => {
    if (!!a.over !== !!b.over) return a.over ? 1 : -1;
    if (a.tot !== b.tot) return a.over ? a.tot - b.tot : b.tot - a.tot;
    return 0;
  });
  const real = typeof res.total === "number" ? res.total : res.a;
  const lines = S.q.parts.map((part, i) => {
    const guesses = rows.map((r) => `${esc(nameOf(r.p))} ${E.fmt((r.vals || [])[i])}`).join(" · ");
    return `<p><b>${i + 1}.</b> ${esc(part.q)}<span>Real ${esc(E.withUnit(part.a, part.u))}</span><small>${guesses}</small></p>`;
  });
  const tots = rows.map((r) => {
    const off = r.tot === real ? "dead on" : r.over ? `${E.fmt(r.tot - real)} over` : `${E.fmt(real - r.tot)} under`;
    return `${esc(nameOf(r.p))} ${E.fmt(r.tot)} (${off}${r.pts ? ", +" + E.fmt(r.pts) : ""})`;
  }).join(" · ");
  lines.push(`<p class="is-tot"><span>Total ${esc(E.fmt(real))}</span><small>${tots}</small></p>`);
  return `<div class="ce-smini">${lines.join("")}</div>`;
}
function revealHtml() {
  const res = S.res || {};
  if (res.kind === "skip") return `<p class="ce-wait">${esc(nameOf(res.p))} ran out of time.<small>Next round coming up</small></p>`;
  const row = (res.rows || []).find((x) => x.p === uid);
  const pred = (res.preds || []).find((x) => x.p === uid);
  let pts = (row && row.pts) || 0;
  if (pred) pts += pred.pts;
  if (res.teller && res.teller.p === uid) pts += res.teller.pts;
  let line = "";
  const unit = S.q && S.q.u;
  if (res.kind === "guess" && row) line = row.exact ? "Dead on!" : row.over ? (row.win ? "Everyone went over. You were closest." : "Over by " + E.fmt(row.v - res.a)) : row.win ? "Closest without going over!" : "Under by " + E.fmt(res.a - row.v);
  else if (res.kind === "range" && row) line = row.pin ? "Pinpoint!" : row.best ? "Tightest range!" : row.hit ? "Caught it." : "Missed it.";
  else if (res.kind === "hilo" && row) line = row.ok ? "Right!" + (row.streak > 1 ? " Streak x" + row.streak : "") : row.hl ? "Wrong way." : "No pick.";
  else if (res.kind === "show" && row) line = row.perfect ? "PERFECT SHOWCASE!" : row.win ? "You won the Showcase!" : row.over ? "Went over by " + E.fmt(row.tot - res.total) : "So close.";
  else if (pred) line = pred.ok ? "You backed the winner!" : "Wrong finalist.";
  else if (res.teller && res.teller.p === uid) line = "You stumped " + res.teller.n + "!";
  else line = "No answer this time.";
  const fooled = (res.sb || []).find((x) => x.to === uid);
  const answer = res.kind === "show" ? "Total " + E.fmt(res.total) : "Answer " + E.withUnit(res.a, unit, yr());
  return `<div class="ce-res${pts > 0 ? " is-win" : ""}"><span class="ce-pts">${pts > 0 ? "+" + E.fmt(pts) : "0"}</span><p>${esc(line)}</p><p>${esc(answer)}</p></div>${miniScale(res)}
    ${showGuessHtml()}
    ${fooled ? `<p class="ce-wait"><small>That tip was fake! ${esc(nameOf(fooled.by))} got you.</small></p>` : ""}`;
}

function renderLobby() {
  const order = joinOrder();
  const c = cfg();
  const people = order.map((p) => `<li><i style="background:${avOf(p)}"></i>${icoOf(p)}${esc(nameOf(p))}${p === uid ? " (you)" : ""}${room.hostId === p ? " \u00b7 host" : ""}</li>`).join("");
  const line = `${esc(PK.names[c.pack])} \u00b7 ${c.rounds} rounds \u00b7 Twists ${c.tw ? "on" : "off"}`;
  const can = isHost() || !room.hostId;
  return `<p class="ce-big">Room code</p><p class="ce-room">${esc(code)}</p>
    <ul class="ce-people">${people || "<li>Nobody yet</li>"}</ul>
    <p class="ce-cfgline">${line}</p>
    ${can ? `<button type="button" class="btn btn-gold ce-start" id="start" ${order.length < 2 ? "disabled" : ""}>Start</button>
      <div class="ce-row"><button type="button" class="btn btn-ghost" id="gear">${ico("gear")} Settings</button></div>
      ${order.length < 2 ? '<p class="ce-wait"><small>Need 2 or more players</small></p>' : ""}`
    : `<p class="ce-wait">Waiting for the host</p>`}`;
}

function renderOver() {
  const win = E.winners(S);
  const order = E.ranked(S);
  const show = S && S.res && S.res.kind === "show" && S.q && S.q.parts;
  return `<p class="ce-win">${esc(win.length > 1 ? win.map(nameOf).join(" & ") + " tie!" : nameOf(win[0]) + " wins!")}</p>
    ${show ? '<p class="ce-wait">Showcase answers are on the TV</p>' + showGuessHtml() : ""}
    <ol class="ce-final">${order.map((p, i) => `<li class="${win.indexOf(p) !== -1 ? "is-win" : ""}${p === uid ? " is-me" : ""}"><span>${i + 1}. ${esc(nameOf(p))}</span><b>${E.fmt((S.sc || {})[p] || 0)}</b></li>`).join("")}</ol>
    ${isHost() ? `<button type="button" class="btn btn-gold ce-start" id="again">Play again</button><div class="ce-row"><button type="button" class="btn btn-ghost" id="lobby">Lobby</button><button type="button" class="btn btn-ghost" id="gear">${ico("gear")} Settings</button></div>` : '<p class="ce-wait"><small>The host can start another game</small></p>'}`;
}

function sheetHtml() {
  if (sheet === "gear") {
    const c = cfg();
    const packBtns = PK.order.map((p) => `<button type="button" data-cfg-pack="${p}" class="${c.pack === p ? "is-on" : ""}">${esc(PK.names[p])}</button>`).join("");
    const rBtns = ROUND_OPTS.map((n) => `<button type="button" data-cfg-rounds="${n}" class="${c.rounds === n ? "is-on" : ""}">${n}</button>`).join("");
    return `<div class="ce-sheet-in"><h2>Settings</h2>
      <p class="ce-label">Pack</p><div class="ce-opts">${packBtns}</div>
      <p class="ce-label">Rounds</p><div class="ce-opts">${rBtns}</div>
      <p class="ce-label">Twists</p><div class="ce-opts"><button type="button" data-cfg-tw="1" class="${c.tw ? "is-on" : ""}">On</button><button type="button" data-cfg-tw="0" class="${!c.tw ? "is-on" : ""}">Off</button></div>
      <p>Twists add range bets, higher or lower, one fake tip, and a finale.</p>
      <button type="button" class="btn btn-gold" id="sheet-close" style="width:100%">Done</button></div>`;
  }
  if (sheet === "card" && S) {
    const others = E.eligible(S, joinOrder()).filter((p) => p !== uid);
    return `<div class="ce-sheet-in"><h2>${ico("card")} Fake tip</h2><p>Send one player a bad hint. It looks like a real tip. Once per game.</p>
      ${others.map((p) => `<p class="ce-label"><span class="ce-dot" style="background:${avOf(p)}"></span> ${esc(nameOf(p))}</p>
        <div class="ce-opts"><button type="button" data-sab="${esc(p)}" data-dir="hi">Push high ${ico("up")}</button><button type="button" data-sab="${esc(p)}" data-dir="lo">Push low ${ico("down")}</button></div>`).join("")}
      <button type="button" class="btn btn-ghost" id="sheet-close" style="width:100%">Keep it for later</button></div>`;
  }
  return "";
}

let seenTip = "";
let lastPhase = "";
let qh = null;
function paintQuick(stage) {
  const slotEl = $("qh-slot");
  const on = isHost() && stage === "lobby" && !room.tvId;
  if (!slotEl || (!on && slotEl.hidden)) return;
  if (!on) { slotEl.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slotEl, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
  if (qh) go(qh); else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}

/* Achievements: my result on each reveal, and the final standing. */
const exactRun = { gid: "", ids: {} };
function noteAch() {
  const A = window.GNAchieve;
  if (!A || !S || !code) return;
  const stage = gn().stage || "lobby";
  if (S.ph === "reveal" && S.res && stage !== "lobby") {
    const res = S.res;
    const row = (res.rows || []).find((x) => x.p === uid);
    const k = code + ":" + S.gid + ":" + S.id;
    if (row && row.exact) {
      A.event("close", "exact", { key: k });
      if (exactRun.gid !== S.gid) { exactRun.gid = S.gid; exactRun.ids = {}; }
      exactRun.ids[S.id] = 1;
      if (Object.keys(exactRun.ids).length >= 2) A.event("close", "sharp", { key: code + ":" + S.gid });
    }
    if (row && row.pin) A.event("close", "pin", { key: k });
    if (row && res.kind === "hilo" && row.streak >= 3) A.event("close", "streak", { key: k, n: row.streak });
    if (row && row.perfect) A.event("close", "perfect", { key: k });
  }
  if (stage === "over" && S.o && S.o.indexOf(uid) !== -1) {
    A.event("close", "done", { key: code + ":" + S.gid, host: isHost(), won: E.winners(S).indexOf(uid) !== -1 });
  }
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  let stage = gn().stage || "lobby";
  if ((stage === "play" || stage === "over") && !S) stage = "lobby";
  paintQuick(stage);
  if (S && stage === "play") {
    const ph = S.id + ":" + S.ph;
    if (ph !== lastPhase) {
      lastPhase = ph;
      if (S.ph === "guess" || (S.ph === "tell" && role() === "tell")) buzz([30, 40, 30]);
      if (S.ph !== "tell") promptAt = -1;
    }
    const t = S.tips && S.tips[uid];
    const tipKey = t ? S.id + ":" + t.t : "";
    if (tipKey && tipKey !== seenTip) { seenTip = tipKey; buzz([15, 40, 15, 40, 15]); }
    if (S.ph === "over") rememberUsed();
  }
  if (stage === "over") rememberUsed();
  noteAch();
  document.body.classList.toggle("is-playing", stage === "play");
  let html = stage === "lobby" ? renderLobby() : stage === "over" ? renderOver() : renderPlay();
  if (stage === "play") html = `<div class="ce-play">${html}</div>`;
  if (html !== lastHtml) {
    els.view.innerHTML = html;
    lastHtml = html;
    bindView();
  }
  paintLive();
  const hud = hudHtml(stage);
  if (els.hud.__h !== hud) { els.hud.innerHTML = hud; els.hud.__h = hud; }
  const sh = sheetHtml();
  if (els.sheet.__h !== sh) { els.sheet.innerHTML = sh; els.sheet.__h = sh; bindSheet(); }
  show(els.sheet, !!sh);
}

function rangeNote() {
  if (slots[0] !== "" && slots[1] !== "" && Number(slots[0]) > Number(slots[1])) return "High has to be at least the low.";
  if (slots[0] !== "" && slots[1] === "" && slot === 0) return "Tap High next.";
  return "";
}
/* Digits update the number in place. Rebuilding the keypad on each tap
   (or each timer tick) drops the next press. */
function paintLive() {
  const r = S ? role() : "";
  const live = $("ce-live");
  if (live) {
    const empty = draft === "";
    live.textContent = empty ? "0" : shown(draft);
    const box = $("ce-display");
    if (box) box.classList.toggle("is-empty", empty);
    const lock = $("lock");
    if (lock && !$("ce-s0")) lock.disabled = empty || sending;
  }
  const s0 = $("ce-s0");
  if (!s0) return;
  const n = r === "final" ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const el = $("ce-s" + i);
    const btn = el && el.parentElement;
    if (!el || !btn) continue;
    const empty = slots[i] === "";
    el.textContent = empty ? "\u2013" : shown(slots[i]);
    btn.classList.toggle("is-empty", empty);
    btn.classList.toggle("is-on", slot === i);
  }
  if (r === "range") {
    const warn = $("ce-warn");
    const note = rangeNote();
    if (warn && warn.textContent !== note) warn.textContent = note;
    const bad = slots[0] !== "" && slots[1] !== "" && Number(slots[0]) > Number(slots[1]);
    const ready = slots[0] !== "" && slots[1] !== "" && !bad;
    const lock = $("lock");
    if (lock) lock.disabled = !ready || sending;
  }
  if (r === "final" && S && S.q && S.q.parts) {
    const label = $("ce-part-label");
    const qq = $("ce-part-q");
    if (label) label.textContent = "The Showcase \u00b7 part " + (slot + 1) + " of 3";
    if (qq && S.q.parts[slot]) qq.textContent = S.q.parts[slot].q;
    const ready = slots.every((v) => v !== "");
    const lock = $("lock");
    if (lock) {
      lock.disabled = !ready || sending;
      const total = slots.reduce((sum, v) => sum + Number(v || 0), 0);
      lock.textContent = ready ? "Lock total " + E.fmt(total) : "Fill all 3";
    }
  }
}
function entryFact() {
  if (!S) return null;
  if (S.ph === "tell") {
    const text = promptList()[promptAt] || "";
    return { q: text, text, a: 0, u: "" };
  }
  if (S.rt === "show" && S.q && S.q.parts && S.q.parts[slot]) return S.q.parts[slot];
  return S.q || null;
}
function typeKey(k) {
  const r = role();
  const multi = r === "range" || r === "final";
  const cur = multi ? slots[slot] : draft;
  const next = E.nextDigits(cur, k, entryFact());
  if (multi) slots[slot] = next; else draft = next;
  buzz(8);
  if ($("ce-live") || $("ce-s0")) paintLive();
  else render();
}

function bindView() {
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("start", () => startGame());
  on("again", () => startGame());
  on("lobby", () => resetLobby());
  on("gear", () => { sheet = "gear"; render(); });
  on("open-card", () => { sheet = "card"; render(); });
  on("shuffle", () => { const n = promptList().length; promptAt = (promptAt + 1 + Math.floor(Math.random() * Math.max(1, n - 1))) % n; render(); });
  on("hl-hi", () => lockIn({ hl: "hi" }));
  on("ce-next", () => hostNext());
  on("hl-lo", () => lockIn({ hl: "lo" }));
  on("lock", () => {
    const r = role();
    if (r === "tell") {
      const tell = E.limitNum(draft, entryFact());
      if (tell == null) return;
      lockIn({ tell, pi: promptAt });
    }
    else if (r === "guess") {
      const v = E.limitNum(draft, entryFact());
      if (v == null) return;
      lockIn({ v });
    }
    else if (r === "range") {
      if (slots[0] !== "" && slots[1] === "") { slot = 1; paintLive(); return; }
      if (!(slots[0] !== "" && slots[1] !== "" && Number(slots[0]) <= Number(slots[1]))) { paintLive(); return; }
      const lo = E.limitNum(slots[0], entryFact());
      const hi = E.limitNum(slots[1], entryFact());
      if (lo == null || hi == null) return;
      lockIn({ lo, hi });
    }
    else if (r === "final") {
      const parts = (S.q && S.q.parts) || [];
      const p1 = E.limitNum(slots[0], parts[0]);
      const p2 = E.limitNum(slots[1], parts[1]);
      const p3 = E.limitNum(slots[2], parts[2]);
      if (p1 == null || p2 == null || p3 == null) return;
      lockIn({ p1, p2, p3 });
    }
  });
  els.view.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => typeKey(b.getAttribute("data-k"))));
  els.view.querySelectorAll("[data-slot]").forEach((b) => b.addEventListener("click", () => { slot = Number(b.getAttribute("data-slot")); paintLive(); }));
  els.view.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => lockIn({ pick: b.getAttribute("data-pick") })));
}
function bindSheet() {
  const close = $("sheet-close");
  if (close) close.addEventListener("click", () => { sheet = ""; render(); });
  els.sheet.querySelectorAll("[data-cfg-pack]").forEach((b) => b.addEventListener("click", () => setCfg({ pack: b.getAttribute("data-cfg-pack") })));
  els.sheet.querySelectorAll("[data-cfg-rounds]").forEach((b) => b.addEventListener("click", () => setCfg({ rounds: Number(b.getAttribute("data-cfg-rounds")) })));
  els.sheet.querySelectorAll("[data-cfg-tw]").forEach((b) => b.addEventListener("click", () => setCfg({ tw: b.getAttribute("data-cfg-tw") === "1" })));
  els.sheet.querySelectorAll("[data-sab]").forEach((b) => b.addEventListener("click", () => sendSab(b.getAttribute("data-sab"), b.getAttribute("data-dir"))));
}
els.sheet.addEventListener("click", (ev) => { if (ev.target === els.sheet) { sheet = ""; render(); } });

/* Hardware keyboard digits work too (desktop testing, iPad keyboards). */
document.addEventListener("keydown", (ev) => {
  if (!S || !$("lock") || (ev.target && ev.target.tagName === "INPUT")) return;
  if (/^[0-9]$/.test(ev.key)) { typeKey(ev.key); ev.preventDefault(); }
  else if (ev.key === "Backspace") { typeKey("del"); ev.preventDefault(); }
  else if (ev.key === "Enter") { const b = $("lock"); if (b && !b.disabled) b.click(); }
});

els["join-av"].addEventListener("click", (event) => {
  const btn = event.target.closest("[data-av]");
  if (!btn) return;
  avPref = parseInt(btn.getAttribute("data-av"), 10) || 0;
  try { localStorage.setItem(AV_KEY, String(avPref)); } catch (e) {}
  paintAvatars();
});
["join-code", "join-name"].forEach((id) => {
  els[id].addEventListener("input", () => {
    if (id === "join-code") { const next = normalizeCode(els[id].value); if (els[id].value !== next) els[id].value = next; }
    els["join-submit"].disabled = !(normalizeCode(els["join-code"].value).length === 4 && cleanName(els["join-name"].value));
  });
});
els["join-form"].addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!uid) { try { const user = await ensureUser(); if (user) uid = user.uid; } catch (e) {} }
  const value = normalizeCode(els["join-code"].value);
  const name = cleanName(els["join-name"].value);
  if (value.length !== 4 || !name) return;
  els["join-submit"].disabled = true;
  try { const ok = await joinRoom(value, name, els["join-host"].checked); if (!ok) els["join-submit"].disabled = false; }
  catch (e) { setError("Couldn't join that room. Try again."); els["join-submit"].disabled = false; }
});

async function quickHost() {
  try {
    const mod = qh || await import("../quickhost.js");
    qh = mod;
    if (!mod.wantsQuickHost()) return false;
    show(els.gate, false);
    show(els.connect, true);
    const next = await mod.quickHostRoom(GAME);
    uid = (await mod.settledUid()) || uid;
    if (await joinRoom(next, mod.hostName(), true)) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !previewing) { pump(); render(); } });
setInterval(() => {
  if (!previewing) pump();
  const end = clockEnd();
  const t = $("hud-timer");
  if (!end) {
    if (t) t.remove();
    if (els.hud && els.hud.__h && els.hud.__h.indexOf("hud-timer") !== -1) els.hud.__h = "";
    return;
  }
  if (!t) return;
  const left = Math.max(0, Math.ceil((end - serverNow()) / 1000));
  const b = t.querySelector("b");
  if (b && b.textContent !== String(left)) {
    b.textContent = String(left);
    t.classList.toggle("is-low", !!(S && (S.ph === "guess" || S.ph === "tell") && left <= 5 && !myInput()));
  }
}, 500);
function bootPreview(which) {
  previewing = true;
  document.documentElement.style.setProperty("--safe-area-top", "47px");
  document.documentElement.style.setProperty("--safe-area-bottom", "34px");
  uid = "me";
  code = "PLAY";
  myName = "Sam";
  const now = Date.now();
  S = {
    v: 1, gid: "prev", o: ["me", "b"], n: 8, r: 2, rt: "guess",
    ph: which === "reveal" ? "reveal" : "guess",
    rt: which === "range" ? "range" : "guess",
    id: 3, pk: "animals", tw: false, sp: 1,
    sc: { me: 500, b: 200 },
    q: { t: "guess", text: "About how many teeth does a garden snail have?", a: 14000, u: "teeth" },
    tips: {}, su: {}, at: now, dl: now + 28000, nx: now + 9000, link: 0, e: { id: 0, k: "" },
    res: which === "reveal" ? { kind: "guess", a: 14000, allOver: false, missed: [], sb: [], rows: [{ p: "me", v: 12000, over: false, pts: 500, win: true, exact: false }] } : null
  };
  room = {
    hostId: "me",
    players: { me: { name: "Sam", av: 0, joined: 1 }, b: { name: "Jo", av: 3, joined: 2 } },
    close: { g: { stage: "play", a: 1, s: JSON.stringify(S) }, cfg: { pack: "animals", rounds: 8, tw: false }, in: {} }
  };
  sRaw = room.close.g.s;
  show(els.connect, false);
  show(els.gate, false);
  show(els.play, true);
  render();
}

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
if (param("preview")) bootPreview(param("preview"));
else boot();
