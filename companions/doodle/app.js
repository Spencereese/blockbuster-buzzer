/* Doodle Relay: phone view.
   Rules live in engine.js (shared with the TV). Any connected phone or the
   TV runs due steps in a transaction on rooms/{code}/doodle/g.
   Entries go to doodle/b/{gid}/{chain}/{step} ({ by, w } word or { by, d }
   drawing). Favorite votes go to doodle/v/{uid} = { g, c, k }.
   The phone is the pad: a word box, or a canvas with a few colors, undo
   and clear, plus a timer bar. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, handOff, markOnline, markLeaving, claimSeat } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.DoodleEngine;
const GAME = "doodle";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-doodle";
const AV_KEY = "gn-doodle-av";
const AVATARS = E.AVATARS;
const IDEAS = ["a dragon on a skateboard", "grandma's secret recipe", "a penguin in a tuxedo", "the world's worst pizza",
  "a robot doing yoga", "a haunted toaster", "a cat driving a bus", "a shark at the dentist", "a wizard with a phone",
  "a snail race", "a dinosaur at the movies", "a taco with legs", "a pirate's birthday", "a flying couch",
  "a ninja squirrel", "a mermaid barista", "a haunted house party", "a llama in sunglasses", "a rocket made of cheese",
  "a ghost doing karaoke", "a sloth superhero", "a unicorn traffic jam"];

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit",
  "play", "hud", "view"].forEach((id) => { els[id] = $(id); });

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
let sending = false;
let leaving = false;
let qh = null;

/* Draft for the current step (kept across re-renders). */
let draftKey = "";
let word = "";
let strokes = [];
let ink = 0;
let width = 2;

function setError(text) { if (els.error) els.error.textContent = text || ""; }
function show(el, on) { if (el) el.hidden = !on; }
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function cleanName(value) { return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16); }
function serverNow() { return Date.now() + offset; }
function isExpired(createdAt) { return typeof createdAt === "number" && createdAt < serverNow() - TWELVE_HOURS; }
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function path() { return "rooms/" + code; }
function dn() { return (room && room.doodle) || {}; }
function gn() { return dn().g || {}; }
function book() { return dn().b || {}; }
function votes() { return dn().v || {}; }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) { const row = room && room.players && room.players[pid]; return row && row.name ? row.name : "Someone"; }
function icoOf(pid) {
  const r = room && room.players && room.players[pid];
  return r && validIcon(r.icon) ? r.icon + " " : "";
}
function avOf(pid) { const row = room && room.players && room.players[pid]; return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0]; }
function joinOrder() {
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].name)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}
/* Seated players who have not been gone long enough to count as left. */
function liveOrder() {
  const now = serverNow();
  return joinOrder().filter((pid) => {
    const row = room.players[pid];
    return !(window.GnHost && window.GnHost.isGone(row, now));
  });
}
function parseState() {
  const raw = gn().s;
  if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
  if (raw === sRaw) return;
  try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
}
function buzz(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
function fastMode() { return EMULATOR && param("fast") === "1"; }
function goTo(game) {
  const hop = window.HUB && window.HUB.hop && window.HUB.hop(game, location.href, code, myName, EMULATOR);
  location.replace(hop || new URL("../room/index.html?room=" + code + (myName ? "&name=" + encodeURIComponent(myName) : ""), location.href).href);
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

function freeAv(players, want) {
  const n = AVATARS.length;
  const used = {};
  Object.keys(players || {}).forEach((pid) => { const r = players[pid]; if (pid !== uid && r && typeof r.av === "number") used[r.av] = true; });
  for (let i = 0; i < n; i += 1) { const c = (want + i) % n; if (!used[c]) return c; }
  return want;
}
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

async function joinRoom(value, name) {
  uid = (auth.currentUser && auth.currentUser.uid) || uid;
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  code = value;
  myName = name;
  if (data.game !== GAME) { goTo(data.game); return true; }
  const seated = !!(data.players && data.players[uid]);
  if ((data.life && typeof data.life.closed === "number") && !seated) { setError("That game has ended. Ask for a new code."); return false; }
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const previous = seated ? data.players[uid] : null;
  const av = previous && typeof previous.av === "number" ? previous.av : freeAv(data.players, avPref);
  const claimed = await claimSeat(value, uid, name, {
    now: serverNow(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: { name, score: previous && typeof previous.score === "number" ? previous.score : 0, joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(), av, ...iconField() }
  });
  if (!claimed.ok && claimed.taken) { setError("That name is taken."); return false; }
  markOnline(value, uid);
  const hostId = await joinHost(value, uid, data);
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  document.title = name + " \u00b7 " + value;
  setError("");
  show(els.gate, false);
  show(els.play, true);
  watchRoom();
  return true;
}

function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = gn().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: GAME, stage: st, inGame: st === "play", over: st === "over",
    isHost: isHost(), onLeave: () => leaveRoom(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow,
    shift: () => ({}),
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
  room = null;
  code = "";
  const now = serverNow();
  try { await markLeaving(was, uid); } catch (e) {}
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
    if (room.game !== GAME) { goTo(room.game); return; }
    parseState();
    pump();
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

/* ---------- steps (any device) ---------- */

let busy = false;
async function tick(adv) {
  if (!code || !room || busy) return false;
  if (window.GnLife && window.GnLife.paused()) return false;
  if (room.life && room.life.closed) return false;
  const n = dn();
  const opts = { order: liveOrder(), book: n.b || {}, votes: n.v || {}, life: room.life || {}, rng: Math.random, adv: !!adv, fast: fastMode() };
  const now = serverNow();
  busy = true;
  try {
    const result = await runTransaction(ref(db, path() + "/doodle/g"), (g) => {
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
  if (!room || !S) {
    const g = gn();
    const st = g.stage || "lobby";
    if ((st === "lobby" || st === "over") && typeof g.start === "number" && g.start > serverNow() - 60000) tick();
    return;
  }
  const st = gn().stage || "lobby";
  if (st !== "play") return;
  const now = serverNow();
  /* Time's up: send whatever is on the pad or in the word box. */
  if (S.ph === "play" && now >= S.dl - 400 && !myEntry() && myIndex() >= 0 && E.present(S, liveOrder()).indexOf(uid) !== -1 && !sending) {
    const box = $("word");
    if (box) word = box.value;
    const task = myTask();
    if (task === "draw" ? strokes.length > 0 : !!E.cleanWord(word)) submitEntry();
  }
  if (S.ph === "play" || S.ph === "vote") {
    const order = liveOrder();
    const all = S.ph === "play" ? E.allDone(S, book(), order) : E.allVoted(S, votes(), order);
    if (now >= S.dl || (all && !S.early)) tick();
  } else if (now >= S.nx) tick();
}

/* ---------- my place in the relay ---------- */

function myIndex() { return S ? E.indexOf(S.o, uid) : -1; }
function myChain() { const i = myIndex(); return i < 0 ? -1 : E.mod(i - S.r, S.n); }
function myEntry() {
  if (!S || S.ph !== "play") return null;
  const c = myChain();
  if (c < 0) return null;
  const e = E.entryAt(book(), S.gid, c, S.r);
  return e && e.by === uid ? e : null;
}
function myPrompt() {
  if (!S || S.ph !== "play") return null;
  const c = myChain();
  if (c < 0) return null;
  return E.priorEntry(S, book(), liveOrder(), c, S.r);
}
/* write: a fresh phrase. caption: a drawing. draw: a word. */
function myTask() {
  if (!S) return "write";
  const task = E.taskFor(S, book(), liveOrder(), uid);
  return task || "write";
}
function taskCopy(task) {
  if (task === "caption") return "Caption the drawing";
  if (task === "draw") return "Draw this";
  return "Write a secret phrase";
}

/* ---------- actions ---------- */

async function startGame() {
  const n = liveOrder().length;
  if (n < E.MIN || n > E.MAX) return;
  try { await set(ref(db, path() + "/doodle/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  tick();
}
async function resetLobby() {
  if (!isHost()) return;
  await update(ref(db, path() + "/doodle"), { "g/stage": "lobby", "g/s": null, "g/start": null }).catch(() => {});
}
async function submitEntry() {
  if (!S || S.ph !== "play" || sending || myIndex() < 0) return;
  if (E.present(S, liveOrder()).indexOf(uid) === -1) return;
  const c = myChain();
  const task = myTask();
  const entry = { by: uid };
  const box = $("word");
  if (box) word = box.value;
  if (task === "draw") {
    const d = E.encode(strokes);
    if (d) entry.d = d;
    else return;
  } else {
    const w = E.cleanWord(word);
    if (!w) return;
    entry.w = w;
  }
  sending = true;
  buzz([20, 30, 50]);
  try {
    await set(ref(db, path() + "/doodle/b/" + S.gid + "/" + c + "/" + S.r), entry);
    await tick();
  } catch (e) {
    setError("That didn't go through. Try again.");
  }
  sending = false;
  render();
}
async function vote(k) {
  if (!S || S.ph !== "vote" || myIndex() < 0) return;
  buzz(20);
  try { await set(ref(db, path() + "/doodle/v/" + uid), { g: S.gid, c: S.c, k }); await tick(); }
  catch (e) { setError("That vote didn't go through."); }
  render();
}
async function hostNext() { if (isHost()) { await tick(true); render(); } }

/* ---------- drawn icons ---------- */

function pencilIcon(cls) {
  return '<svg class="dr-ico ' + (cls || "") + '" viewBox="0 0 48 48" aria-hidden="true"><g transform="rotate(45 24 24)"><rect x="18" y="4" width="12" height="8" rx="2" fill="#f28ca6"/>' +
    '<rect x="17" y="12" width="14" height="4" fill="#c9ced8"/><rect x="18" y="16" width="12" height="20" fill="#ffd23f"/><path d="M18 36h12l-6 9z" fill="#f3d2a0"/><path d="M21.6 40.6L24 45l2.4-4.4z" fill="#2a2233"/></g></svg>';
}
function wordIcon(cls) {
  return '<svg class="dr-ico ' + (cls || "") + '" viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="9" width="38" height="26" rx="6" fill="#fff8ec" stroke="#2a2233" stroke-width="3"/>' +
    '<path d="M15 35l-3 8 11-8z" fill="#fff8ec" stroke="#2a2233" stroke-width="3" stroke-linejoin="round"/><path d="M12 18h24M12 25h16" stroke="#7c4dcc" stroke-width="3.4" stroke-linecap="round"/></svg>';
}
function starIcon(cls) {
  let d = "";
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; d += (i ? "L" : "M") + (24 + Math.cos(a) * (i % 2 ? 9 : 21)).toFixed(1) + " " + (24 + Math.sin(a) * (i % 2 ? 9 : 21)).toFixed(1); }
  return '<svg class="dr-ico ' + (cls || "") + '" viewBox="0 0 48 48" aria-hidden="true"><path d="' + d + 'Z" fill="currentColor" stroke="#b8860b" stroke-width="2.5" stroke-linejoin="round"/></svg>';
}
function undoIcon() {
  return '<svg class="dr-ico" viewBox="0 0 48 48" aria-hidden="true"><path d="M16 14L7 23l9 9" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 23h19a11 11 0 0 1 0 22h-8" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>';
}
function clearIcon() {
  return '<svg class="dr-ico" viewBox="0 0 48 48" aria-hidden="true"><path d="M10 30l16-18a4 4 0 0 1 6 0l8 8a4 4 0 0 1 0 6L28 40H18z" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linejoin="round"/><path d="M18 22l14 12M8 40h32" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/></svg>';
}
function checkIcon() {
  return '<svg class="dr-ico" viewBox="0 0 48 48" aria-hidden="true"><path d="M9 25l10 10 20-22" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function nextIcon() {
  return '<svg class="dr-ico" viewBox="0 0 48 48" aria-hidden="true"><path d="M8 24h28M26 12l12 12-12 12" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function diceIcon() {
  return '<svg class="dr-ico" viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="7" width="34" height="34" rx="8" fill="#fff8ec" stroke="#2a2233" stroke-width="3.5"/><g fill="#2a2233"><circle cx="16" cy="16" r="3.4"/><circle cx="32" cy="16" r="3.4"/><circle cx="24" cy="24" r="3.4"/><circle cx="16" cy="32" r="3.4"/><circle cx="32" cy="32" r="3.4"/></g></svg>';
}

/* ---------- cards ---------- */

function whoTag(pid) {
  return `<span class="dr-who"><i style="background:${avOf(pid)}"></i>${esc(nameOf(pid))}</span>`;
}
function authorOf(c, k) { return S.o[E.mod(c + k, S.n)]; }
function cardHtml(c, k, extra, attrs) {
  const e = E.entryAt(book(), S.gid, c, k);
  const kind = E.entryKind(e, k);
  let body;
  if (!e || (kind === "word" && !e.w) || (kind === "draw" && !e.d)) body = '<div class="dr-blank"></div>';
  else if (kind === "word") body = `<p class="dr-word">${esc(e.w)}</p>`;
  else body = `<div class="dr-draw">${E.svg(e.d)}</div>`;
  return `<div class="dr-card dr-card-${kind} ${extra || ""}" ${attrs || ""}><div class="dr-card-in">${body}</div>
    <div class="dr-card-foot">${kind === "word" ? wordIcon("dr-mini") : pencilIcon("dr-mini")}${whoTag(authorOf(c, k))}</div></div>`;
}
function dots(list, done) {
  return `<div class="dr-dots">${list.map((p) => `<span class="dr-waitwho${done.indexOf(p) !== -1 ? " is-on" : ""}"><i style="background:${avOf(p)}">${esc((nameOf(p) || "?").charAt(0).toUpperCase())}</i><b>${esc(nameOf(p))}</b></span>`).join("")}</div>`;
}

/* ---------- render ---------- */

function resetDraft() {
  if (!S) return;
  const key = S.gid + ":" + S.r;
  if (key === draftKey) return;
  draftKey = key;
  word = "";
  strokes = [];
}

function hudHtml(stage) {
  const chips = [];
  if (stage === "lobby") chips.push(`<span class="dr-chip">Room <b class="dr-code">${esc(code)}</b></span>`);
  else if (S) {
    if (S.ph === "play") {
      chips.push(`<span class="dr-chip">${S.r + 1} / ${S.n}</span>`);
      chips.push(`<span class="dr-chip dr-chip-kind">${E.kindOf(S.r) === "word" ? wordIcon() : pencilIcon()}</span>`);
    } else {
      const active = E.activeChains(S, liveOrder());
      const pos = E.indexOf(active, S.c);
      chips.push(`<span class="dr-chip">${(pos < 0 ? 1 : pos + 1)} / ${active.length}</span>`);
    }
    if ((S.ph === "play" || S.ph === "vote") && S.dl) {
      const left = Math.max(0, Math.ceil((S.dl - serverNow()) / 1000));
      chips.push(`<span class="dr-chip dr-chip-time${left <= 8 ? " is-low" : ""}"><i id="hud-time" style="width:${timePct()}%"></i></span>`);
    }
  }
  return chips.join("");
}
function timePct() {
  if (!S || !S.dl) return 0;
  const len = (S.ph === "vote" ? E.T.vote : E.T[E.kindOf(S.r)]) * (S.sp || 1);
  return Math.max(0, Math.min(100, (S.dl - serverNow()) / len * 100)).toFixed(1);
}

function renderLobby() {
  const order = liveOrder();
  const people = order.map((p) => `<li><i style="background:${avOf(p)}"></i>${icoOf(p)}${esc(nameOf(p))}${p === uid ? " (you)" : ""}${room.hostId === p ? " \u00b7 host" : ""}</li>`).join("");
  const can = isHost() || !room.hostId;
  const ok = order.length >= E.MIN && order.length <= E.MAX;
  return `<p class="dr-big">Room code</p><p class="dr-room">${esc(code)}</p>
    <ul class="dr-people">${people || "<li>Nobody yet</li>"}</ul>
    <div class="dr-range" aria-label="${E.MIN} to ${E.MAX} players"><span class="dr-range-ico">${wordIcon()}${pencilIcon()}</span><b>${E.MIN}\u2013${E.MAX}</b></div>
    ${can ? `<button type="button" class="btn btn-gold dr-start" id="start" ${ok ? "" : "disabled"}>Start</button>`
    : '<div class="dr-pulse dr-wait" aria-hidden="true"><i></i><i></i><i></i></div>'}`;
}

function canvasTools() {
  const colors = E.INKS.map((c, i) => `<button type="button" class="dr-color${i === ink ? " is-on" : ""}" data-ink="${i}" style="background:${c}" aria-label="Color ${i + 1}"></button>`).join("");
  return `<div class="dr-tools"><div class="dr-colors">${colors}</div>
    <button type="button" class="dr-tool" id="undo" aria-label="Undo" ${strokes.length ? "" : "disabled"}>${undoIcon()}</button>
    <button type="button" class="dr-tool" id="clear" aria-label="Clear" ${strokes.length ? "" : "disabled"}>${clearIcon()}</button>
    <button type="button" class="dr-tool dr-done" id="done" aria-label="Done" ${strokes.length && !sending ? "" : "disabled"}>Done</button></div>`;
}

function promptHtml() {
  const p = myPrompt();
  if (!p || !p.e) return "";
  const kind = p.e.d ? "draw" : "word";
  const body = kind === "word" ? `<p class="dr-word">${esc(p.e.w)}</p>` : `<div class="dr-draw">${E.svg(p.e.d)}</div>`;
  return `<div class="dr-prompt dr-prompt-${kind}">${body}</div>`;
}
function waitingLine() {
  const here = E.present(S, liveOrder());
  const done = E.doneList(S, book());
  let n = 0;
  here.forEach((p) => { if (done.indexOf(p) === -1) n += 1; });
  if (n <= 0) return "Everyone's in";
  return "Waiting for " + n + " more";
}

function renderTurn() {
  resetDraft();
  const here = E.present(S, liveOrder());
  const done = E.doneList(S, book());
  if (myIndex() < 0 || here.indexOf(uid) === -1) return `<div class="dr-wait dr-pulse" aria-hidden="true"><i></i><i></i><i></i></div>`;
  const mine = myEntry();
  if (mine) {
    return `<div class="dr-locked"><span class="dr-check" aria-hidden="true">${checkIcon()}</span><p class="dr-waitline">${esc(waitingLine())}</p>
      ${dots(here, done)}</div>`;
  }
  const task = myTask();
  if (task === "wait") {
    return `<div class="dr-locked"><span class="dr-check" aria-hidden="true">${checkIcon()}</span><p class="dr-waitline">${esc(waitingLine())}</p>
      ${dots(here, done)}</div>`;
  }
  const line = `<p class="dr-taskline">${esc(taskCopy(task))}</p>`;
  if (task === "draw") {
    return `${line}${promptHtml()}
      <div class="dr-canvas-wrap"><canvas id="pad" width="800" height="600" aria-label="Drawing pad"></canvas></div>
      ${canvasTools()}`;
  }
  const hint = task === "write" ? "Try a cat on a skateboard" : "What is this?";
  return `${line}${promptHtml()}
    <div class="dr-wordbox"><input id="word" type="text" maxlength="${E.WORD_MAX}" autocomplete="off" autocapitalize="sentences" enterkeyhint="done" placeholder="${esc(hint)}" value="${esc(word)}" aria-label="${esc(taskCopy(task))}">
    ${task === "write" ? `<button type="button" class="dr-idea" id="idea" aria-label="Give me an idea">${diceIcon()}</button>` : ""}</div>
    <button type="button" class="btn btn-gold dr-submit" id="submit" aria-label="Submit" ${E.cleanWord(word) && !sending ? "" : "disabled"}>Submit</button>`;
}

function chainSteps(c) { return E.visibleSteps(S, book(), liveOrder(), c); }
function voteGridHtml() {
  const v = votes()[uid];
  const mine = v && v.g === S.gid && v.c === S.c ? v.k : -1;
  const steps = chainSteps(S.c);
  let html = '<div class="dr-vgrid">';
  steps.forEach((k) => { html += cardHtml(S.c, k, mine === k ? "is-picked" : "", `data-vote="${k}" role="button" tabindex="0"`); });
  html += "</div>";
  return html;
}

function renderReveal() {
  const host = isHost() ? `<button type="button" class="btn btn-gold dr-next" id="next" aria-label="Next">${nextIcon()}</button>` : "";
  const steps = chainSteps(S.c);
  if (S.ph === "reveal") {
    const shown = steps.filter((k) => k <= S.k);
    return `<div class="dr-rhead">${whoTag(S.o[S.c])}</div><div class="dr-rcur">${cardHtml(S.c, S.k, "is-new")}</div>
      <div class="dr-steps" aria-hidden="true">${shown.map((k) => `<i class="${k <= S.k ? "is-on" : ""}"></i>`).join("")}${steps.filter((k) => k > S.k).map(() => "<i></i>").join("")}</div>${host}`;
  }
  if (S.ph === "vote") {
    const voted = E.votedList(S, votes());
    return `<div class="dr-rhead">${starIcon("dr-star-h")}${whoTag(S.o[S.c])}</div>${voteGridHtml()}${dots(E.present(S, liveOrder()), voted)}${host}`;
  }
  /* finale: stars per card */
  const t = E.tally(S, votes(), S.c);
  const best = steps.length ? Math.max.apply(null, steps.map((k) => t[k])) : 0;
  let html = `<div class="dr-rhead">${starIcon("dr-star-h")}${whoTag(S.o[S.c])}</div><div class="dr-vgrid">`;
  steps.forEach((k) => {
    let stars = "";
    for (let i = 0; i < Math.min(t[k], 5); i++) stars += starIcon("dr-star");
    html += `<div class="dr-vcell">${cardHtml(S.c, k, best > 0 && t[k] === best ? "is-fav" : "")}<div class="dr-stars">${stars}</div></div>`;
  });
  html += "</div>" + host;
  return html;
}

function renderOver() {
  const favs = E.favorites(S, votes());
  let html = `<div class="dr-over-h"><p class="dr-over-kicker">Game over</p><h2>Highlights</h2></div>`;
  html += '<div class="dr-vgrid">';
  const seenChain = {};
  favs.forEach((f) => {
    let stars = "";
    for (let i = 0; i < Math.min(f.n, 6); i++) stars += starIcon("dr-star");
    html += `<div class="dr-vcell">${cardHtml(f.c, f.k, "is-fav")}<div class="dr-stars">${stars}</div><p>${esc(nameOf(S.o[f.c]))}</p></div>`;
    seenChain[f.c] = true;
  });
  for (let c = 0; c < S.n; c++) {
    if (seenChain[c]) continue;
    const steps = chainSteps(c);
    const last = steps.length ? steps[steps.length - 1] : -1;
    if (last < 0) continue;
    html += `<div class="dr-vcell">${cardHtml(c, last, "")}<p>${esc(nameOf(S.o[c]))}</p></div>`;
  }
  html += "</div>";
  if (isHost()) html += '<button type="button" class="btn btn-gold dr-start" id="again">Play again</button><div class="dr-row"><button type="button" class="btn btn-ghost" id="lobby">Lobby</button></div>';
  return html;
}

function paintQuick(stage) {
  const slotEl = $("qh-slot");
  const on = isHost() && stage === "lobby" && !room.tvId;
  if (!slotEl || (!on && slotEl.hidden)) return;
  if (!on) { slotEl.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slotEl, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
  if (qh) go(qh); else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}

function stepStamp() {
  if (!S) return "";
  return S.gid + ":" + S.ph + ":" + S.r + ":" + myTask();
}
let keptStep = "";

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  let stage = gn().stage || "lobby";
  if ((stage === "play" || stage === "over") && !S) stage = "lobby";
  paintQuick(stage);
  let html;
  if (stage === "lobby") html = renderLobby();
  else if (stage === "over") html = renderOver();
  else if (S.ph === "play") html = renderTurn();
  else html = renderReveal();
  if (html !== lastHtml) {
    /* Keep the caret while typing this step. A new step must rebuild,
       even if the box still has focus, or a Write prompt goes stale. */
    const input = $("word");
    const stamp = stepStamp();
    const keepWord = input && document.activeElement === input && html.indexOf('id="word"') !== -1 && stamp === keptStep;
    if (!keepWord) {
      els.view.innerHTML = html;
      lastHtml = html;
      keptStep = stamp;
      bindView();
      setupPad();
    }
  }
  const hud = hudHtml(stage);
  if (els.hud.__h !== hud) { els.hud.innerHTML = hud; els.hud.__h = hud; }
}

/* ---------- drawing pad ---------- */

let pad = null;
let drawing = null;
function setupPad() {
  pad = $("pad");
  if (!pad) return;
  redraw();
  const pos = (ev) => {
    const r = pad.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width * E.GW, (ev.clientY - r.top) / r.height * E.GH];
  };
  pad.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    try { pad.setPointerCapture(ev.pointerId); } catch (e) {}
    const p = pos(ev);
    drawing = { c: ink, w: width, p: [p[0], p[1]] };
    strokes.push(drawing);
    redraw();
  });
  pad.addEventListener("pointermove", (ev) => {
    if (!drawing) return;
    ev.preventDefault();
    const p = pos(ev);
    const n = drawing.p.length;
    const dx = p[0] - drawing.p[n - 2], dy = p[1] - drawing.p[n - 1];
    if (dx * dx + dy * dy < 1.2) return;
    drawing.p.push(p[0], p[1]);
    redraw();
  });
  const end = () => {
    if (!drawing) return;
    drawing = null;
    updateTools();
  };
  pad.addEventListener("pointerup", end);
  pad.addEventListener("pointercancel", end);
  pad.addEventListener("pointerleave", end);
}
function redraw() { if (pad) E.drawOn(pad, "", strokes); }
function updateTools() {
  const u = $("undo"), c = $("clear"), d = $("done");
  if (u) u.disabled = !strokes.length;
  if (c) c.disabled = !strokes.length;
  if (d) d.disabled = !strokes.length || sending;
}

function bindView() {
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("start", () => startGame());
  on("again", () => startGame());
  on("lobby", () => resetLobby());
  on("next", () => hostNext());
  on("submit", () => submitEntry());
  on("idea", () => {
    const cur = E.cleanWord(word).toLowerCase();
    let pick = IDEAS[Math.floor(Math.random() * IDEAS.length)];
    for (let i = 0; i < 5 && pick === cur; i++) pick = IDEAS[Math.floor(Math.random() * IDEAS.length)];
    word = pick;
    const input = $("word");
    if (input) input.value = word;
    const b = $("submit");
    if (b) b.disabled = !E.cleanWord(word);
    buzz(8);
  });
  on("undo", () => { strokes.pop(); redraw(); updateTools(); buzz(8); });
  on("clear", () => { strokes = []; redraw(); updateTools(); });
  on("done", () => submitEntry());
  const input = $("word");
  if (input) {
    input.addEventListener("input", () => {
      word = input.value;
      const b = $("submit");
      if (b) b.disabled = !E.cleanWord(word) || sending;
    });
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); input.blur(); submitEntry(); } });
  }
  els.view.querySelectorAll("[data-ink]").forEach((b) => b.addEventListener("click", () => {
    ink = Number(b.getAttribute("data-ink")) || 0;
    els.view.querySelectorAll("[data-ink]").forEach((x) => x.classList.toggle("is-on", x === b));
  }));
  els.view.querySelectorAll("[data-vote]").forEach((b) => b.addEventListener("click", () => vote(Number(b.getAttribute("data-vote")))));
}

/* ---------- gate ---------- */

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
  try { const ok = await joinRoom(value, name); if (!ok) els["join-submit"].disabled = false; }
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
    if (typeof mod.settledUid === "function") uid = (await mod.settledUid()) || uid;
    if (await joinRoom(next, mod.hostName())) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { pump(); render(); } });
setInterval(() => {
  pump();
  const t = $("hud-time");
  if (t && S && S.dl) {
    t.style.width = timePct() + "%";
    t.parentNode.classList.toggle("is-low", (S.dl - serverNow()) <= 8000);
  }
}, 500);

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
    if (qCode.length === 4 && name) joinRoom(qCode, name);
    else if (qCode.length !== 4) quickHost();
  });
  ensureUser().catch(() => {
    show(els.connect, false);
    setError("Couldn't connect. Check your internet.");
    showGate(normalizeCode(param("room")));
  });
}
boot();
