/* Charades: phone view.
   Rules live in engine.js (shared with the TV). Any connected phone or the
   TV runs due steps in a transaction on rooms/{code}/charades/g; the actor
   sends got, skip, and review flips. The host may start or advance. Only the actor's phone shows the
   prompt. Optional tilt: hold the phone to your forehead; tip it down for
   Got it, back up for Skip, and bring it upright between prompts. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField } from "../../auth.js";
import { joinHost, handOff, markOnline, markLeaving, claimSeat } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.CharadesEngine;
const PK = window.CharadesPacks;
const GAME = "charades";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-charades";
const AV_KEY = "gn-charades-av";
const TILT_KEY = "gn-charades-tilt";
const AVATARS = E.AVATARS;
const TEAM_COLORS = E.TEAM_COLORS;
const TEAM_NAMES = { gold: "Gold", blue: "Blue" };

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
let sending = false;
let leaving = false;
let customDraft = null;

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
function cn() { return (room && room.charades) || {}; }
function gn() { return cn().g || {}; }
function cfg() { return E.cleanCfg(cn().cfg); }
function custom() { return PK.parseCustom(cn().custom); }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) { const row = room && room.players && room.players[pid]; return row && row.name ? row.name : "Someone"; }
function freeAvCharades(players, want) {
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
function faceMark(pid, cls) {
  const row = room && room.players && room.players[pid];
  let n = row && typeof row.av === "number" ? row.av : 0;
  const id = String(pid || "");
  for (let i = 0; i < id.length; i++) n = (n * 33 + id.charCodeAt(i)) % 997;
  const svg = window.GN_FACE ? window.GN_FACE(Math.abs(n) % 8) : "";
  return `<span class="ch-face${cls ? " " + cls : ""}" style="background:${avOf(pid)}">${svg}</span>`;
}
function joinOrder() {
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].name)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}
function liveOrder() {
  const now = serverNow();
  return joinOrder().filter((pid) => !(window.GnHost && window.GnHost.isGone(room.players[pid], now)));
}
function teamsNow() {
  const players = (room && room.players) || {}, out = {};
  Object.keys(players).forEach((pid) => { const t = players[pid] && players[pid].team; if (t === "gold" || t === "blue") out[pid] = t; });
  return out;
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
function stageNow() {
  let st = gn().stage || "lobby";
  if ((st === "play" || st === "over") && !S) st = "lobby";
  return st;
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
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  if (!(window.GnHouse && window.GnHouse.rules().unique === false) && nameTaken(data.players, name)) { setError("That name is taken."); return false; }
  const av = previous && typeof previous.av === "number" ? previous.av : freeAvCharades(data.players, avPref);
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
    isHost: isHost(), onLeave: () => leaveRoom(), leaveNote: isHost() ? "The next player becomes host." : "",
    name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow,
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

/* ---------- steps and moves (any device) ---------- */

let busy = false;
let queued = null;
function tickOpts(move) {
  const c = cn();
  return { order: liveOrder(), cfg: c.cfg, teams: teamsNow(), custom: custom(), life: (room && room.life) || {}, host: (room && room.hostId) || "", move: move || null, rng: Math.random };
}
async function tick(move) {
  if (busy) {
    /* A step is in flight: keep the newest move and run it right after. */
    if (move) queued = move;
    return false;
  }
  if (!code || !room) return false;
  if (window.GnLife && window.GnLife.paused()) return false;
  if (room.life && room.life.closed) return false;
  const opts = tickOpts(move);
  const now = serverNow();
  let result0 = null;
  busy = true;
  try {
    result0 = await runTransaction(ref(db, path() + "/charades/g"), (g) => {
      if (!g) return g;
      const res = E.tick(g, now, opts);
      return res.changed ? res.g : undefined;
    });
  } catch (e) {
    console.warn(e);
  } finally {
    busy = false;
  }
  if (queued) { const q = queued; queued = null; return tick(q); }
  return !!(result0 && result0.committed);
}
function pump() {
  if (!room) return;
  const g = gn();
  const st = g.stage || "lobby";
  if ((st === "lobby" || st === "over") && typeof g.start === "number" && g.start > serverNow() - 60000) { tick(); return; }
  if (st !== "play" || !S) return;
  const now = serverNow();
  const gone = E.actor(S) && liveOrder().indexOf(E.actor(S)) === -1;
  if (gone) tick();
  if (S.ph === "count" && now >= S.nx) tick();
  if (S.ph === "act" && now >= S.dl) tick();
  if (S.ph === "review" && now >= S.nx) tick();
}

/* ---------- actions ---------- */

async function move(k, i) {
  if (!S || sending) return;
  sending = true;
  buzz(k === "got" ? [25, 30, 60] : 20);
  await tick({ k, by: uid, i });
  sending = false;
  render();
}
async function startGame() {
  try { await set(ref(db, path() + "/charades/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  tick();
}
async function setCfg(patch) {
  const c = cfg();
  const next = { mode: c.mode, secs: c.secs, rounds: c.rounds, cats: c.cats.join(",") || "none" };
  Object.assign(next, patch);
  try { await set(ref(db, path() + "/charades/cfg"), next); } catch (e) { setError("Only the host or the TV can change settings."); }
}
async function setTeam(pid, team) {
  try { await set(ref(db, path() + "/players/" + pid + "/team"), team); } catch (e) { setError("Couldn't change teams."); }
}
async function saveCustom(text) {
  const list = PK.parseCustom(text);
  try {
    await set(ref(db, path() + "/charades/custom"), list.length ? list.join("\n") : null);
    const c = cfg();
    if (list.length && c.cats.indexOf("custom") === -1) await setCfg({ cats: c.cats.concat(["custom"]).join(",") });
    if (!list.length && c.cats.indexOf("custom") !== -1) await setCfg({ cats: c.cats.filter((x) => x !== "custom").join(",") || "none" });
  } catch (e) { setError("Only the host can add prompts."); }
}
async function resetLobby() {
  if (!isHost()) return;
  await update(ref(db, path() + "/charades"), { "g/stage": "lobby", "g/s": null, "g/start": null }).catch(() => {});
}

/* ---------- tilt (optional) ---------- */

const tilt = { on: false, ok: false, listening: false, base: null, armed: true, last: 0, flash: "", flashAt: 0, denied: false };
try { tilt.on = localStorage.getItem(TILT_KEY) === "1"; } catch (e) {}
function tiltAngle(ev) {
  const b = typeof ev.beta === "number" ? ev.beta : 0;
  const g = typeof ev.gamma === "number" ? ev.gamma : 0;
  const so = window.screen && window.screen.orientation;
  const ang = so && typeof so.angle === "number" ? so.angle : (typeof window.orientation === "number" ? window.orientation : 0);
  if (ang === 90) return g;
  if (ang === -90 || ang === 270) return -g;
  if (ang === 180) return -b;
  return b;
}
function onTilt(ev) {
  if (!tilt.on || !S || S.ph !== "act" || E.actor(S) !== uid) return;
  const a = tiltAngle(ev);
  if (tilt.base === null) { tilt.base = a; return; }
  const d = a - tilt.base;
  const now = Date.now();
  if (!tilt.armed) { if (Math.abs(d) < 18) tilt.armed = true; return; }
  if (now - tilt.last < 900) return;
  if (d <= -38) { tilt.armed = false; tilt.last = now; flashTilt("got"); move("got"); }
  else if (d >= 38) { tilt.armed = false; tilt.last = now; flashTilt("skip"); move("skip"); }
}
function flashTilt(k) {
  tilt.flash = k;
  tilt.flashAt = Date.now();
  setTimeout(() => { if (Date.now() - tilt.flashAt >= 650) { tilt.flash = ""; render(); } }, 700);
  render();
}
async function enableTilt() {
  try {
    if (typeof window.DeviceOrientationEvent !== "undefined" && typeof window.DeviceOrientationEvent.requestPermission === "function") {
      const r = await window.DeviceOrientationEvent.requestPermission();
      if (r !== "granted") { tilt.denied = true; tilt.on = false; render(); return; }
    }
  } catch (e) { tilt.denied = true; tilt.on = false; render(); return; }
  tilt.on = true;
  tilt.ok = true;
  tilt.base = null;
  tilt.armed = true;
  try { localStorage.setItem(TILT_KEY, "1"); } catch (e) {}
  listenTilt();
  render();
}
function disableTilt() {
  tilt.on = false;
  try { localStorage.setItem(TILT_KEY, "0"); } catch (e) {}
  render();
}
function listenTilt() {
  if (tilt.listening) return;
  tilt.listening = true;
  if (!(typeof window.DeviceOrientationEvent !== "undefined" && typeof window.DeviceOrientationEvent.requestPermission === "function")) tilt.ok = true;
  window.addEventListener("deviceorientation", onTilt);
}

/* ---------- render ---------- */

function sideName(s) {
  if (s === "gold" || s === "blue") return TEAM_NAMES[s] + " team";
  return nameOf(s);
}
function sideColor(s) {
  if (s === "gold" || s === "blue") return TEAM_COLORS[s];
  return avOf(s);
}
function sideStyle(s) {
  const bg = sideColor(s);
  const ink = E.chipInk ? E.chipInk(bg) : "#ffffff";
  return `background:${bg};color:${ink}`;
}
function actor() { return S ? E.actor(S) : ""; }
function mySide() { return S ? E.sideOf(S, uid) : ""; }

function ringSvg(left, total, cls) {
  const R = 52, C = 2 * Math.PI * R;
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return `<svg class="ch-ring ${cls || ""}" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${R}" class="ch-ring-bg"/>
    <circle cx="60" cy="60" r="${R}" class="ch-ring-fg" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(1)}" transform="rotate(-90 60 60)"/></svg>`;
}
function secsLeft() { return S && S.dl ? Math.max(0, Math.ceil((S.dl - serverNow()) / 1000)) : 0; }

function hudHtml(stage) {
  const chips = [];
  if (stage === "lobby") {
    /* The big room code is already on the lobby; no second chip. */
  } else if (S) {
    chips.push(`<span class="ch-chip">Round <b>${Math.min(S.r, S.n)}/${S.n}</b></span>`);
    const sides = E.ranked(S).slice().sort((a, b) => S.turns.findIndex((t) => t.s === a.s) - S.turns.findIndex((t) => t.s === b.s));
    sides.forEach((x) => {
      chips.push(`<span class="ch-chip${x.s === mySide() ? " is-me" : ""}"><i style="background:${sideColor(x.s)}"></i>${esc(S.mode === "teams" ? TEAM_NAMES[x.s] : nameOf(x.s))} <b>${x.pts}</b></span>`);
    });
  }
  return chips.join("");
}

function teamPickHtml(pid, picked, editable) {
  return ["gold", "blue"].map((t) =>
    `<button type="button" class="ch-team ch-team-${t}${picked === t ? " is-on" : ""}" data-team-for="${esc(pid)}" data-team="${t}" ${editable ? "" : "disabled"} aria-label="${TEAM_NAMES[t]} team">${TEAM_NAMES[t]}</button>`).join("");
}

function renderLobby() {
  const order = liveOrder();
  const c = cfg();
  const teams = c.mode === "teams" ? E.assignTeams(order, teamsNow()) : {};
  const cust = custom();
  const people = order.map((p) => {
    const editable = p === uid || isHost();
    const team = c.mode === "teams" ? `<span class="ch-teams">${teamPickHtml(p, teams[p], editable)}</span>` : "";
    return `<li>${faceMark(p)}<span class="ch-pname">${esc(nameOf(p))}${p === uid ? " (you)" : ""}</span>${room.hostId === p ? '<span class="ch-host" aria-label="Host"></span>' : ""}${team}</li>`;
  }).join("");
  const catNames = c.cats.map((k) => PK.NAMES[k]).filter(Boolean).join(", ");
  const line = `${c.mode === "teams" ? "Teams" : "Free-for-all"} \u00b7 ${c.secs}s turns \u00b7 ${c.rounds} rounds${catNames ? " \u00b7 " + esc(catNames) : ""}${cust.length && c.cats.indexOf("custom") !== -1 ? " (" + cust.length + ")" : ""}`;
  const can = isHost();
  const ready = E.canStart(order, c, teamsNow(), cust);
  return `<div class="ch-screen"><p class="ch-big">Room code</p><p class="ch-room">${esc(code)}</p>
    <ul class="ch-people">${people || "<li>Nobody yet</li>"}</ul>
    <p class="ch-cfgline">${line}</p>
    ${can ? `<button type="button" class="btn btn-gold ch-start" id="start" ${ready ? "" : "disabled"}>Start</button>
      <div class="ch-row"><button type="button" class="btn btn-ghost" id="gear">Settings</button></div>`
    : '<p class="ch-wait">Waiting for the host</p>'}
    <div class="ch-stage" aria-hidden="true"><svg viewBox="0 0 120 36"><path d="M8 30c8-16 18-16 26 0 8-16 18-16 26 0 8-16 18-16 26 0 8-16 16-16 26 0" fill="none" stroke="#ffd6ea" stroke-width="3" stroke-linecap="round"/><circle cx="22" cy="10" r="4" fill="#ffd54a"/><circle cx="60" cy="8" r="5" fill="#ff7ab8"/><circle cx="98" cy="11" r="4" fill="#4ad6a0"/></svg><p>Act it out. Everyone else guesses.</p></div></div>`;
}

function logHtml(log, editable) {
  if (!log || !log.length) return '<li class="ch-log-empty"><span class="ch-mark is-none"></span></li>';
  return log.map((x, i) => `<li class="${x.ok ? "is-got" : "is-miss"}"${editable ? ` data-flip="${i}" role="button" tabindex="0"` : ""}><span class="ch-mark ${x.ok ? "is-got" : "is-miss"}"></span><span>${esc(x.w)}</span></li>`).join("");
}

function renderReady() {
  const a = actor();
  const s = E.side(S);
  const mine = a === uid;
  const teamTag = S.mode === "teams" ? `<span class="ch-sidetag" style="${sideStyle(s)}">${TEAM_NAMES[s]}</span>` : "";
  if (mine) {
    return `<div class="ch-screen ch-ready is-mine">${teamTag}${faceMark(a, "ch-actor-av")}<p class="ch-you">You're up!</p><p class="ch-actor-name">${esc(nameOf(a))}</p>
      <button type="button" class="btn btn-gold ch-gobtn" id="go">Start</button></div>`;
  }
  return `<div class="ch-screen ch-ready">${teamTag}${faceMark(a, "ch-actor-av")}<p class="ch-actor-name">${esc(nameOf(a))}</p>
    ${isHost() ? '<button type="button" class="btn btn-ghost ch-small" id="go">Start</button>' : '<div class="ch-pulse" aria-hidden="true"><i></i><i></i><i></i></div>'}</div>`;
}

function renderAct() {
  const a = actor();
  const left = secsLeft();
  const low = left <= 5 ? " is-low" : "";
  if (a === uid) {
    const got = E.points(S.log);
    return `<div class="ch-act${tilt.flash ? " flash-" + tilt.flash : ""}">
      <div class="ch-clock${low}" id="ch-clock">${ringSvg(left, S.secs)}<b id="ch-secs">${left}</b></div>
      <div class="ch-prompt" id="ch-prompt">${esc(S.cur)}</div>
      <div class="ch-actions">
        <button type="button" class="ch-skip" id="skip">Skip</button>
        <button type="button" class="ch-got" id="got">Got it</button>
      </div>
      <div class="ch-actfoot">
        <span class="ch-gotcount" aria-label="Got this turn">${got}</span>
        <button type="button" class="ch-tilt${tilt.on ? " is-on" : ""}" id="tilt" aria-pressed="${tilt.on ? "true" : "false"}" aria-label="Tilt controls">${tiltIcon()}</button>
      </div>
    </div>`;
  }
  return `<div class="ch-screen ch-watch">
    <div class="ch-clock ch-clock-lg${low}" id="ch-clock">${ringSvg(left, S.secs)}<b id="ch-secs">${left}</b></div>
    ${faceMark(a, "ch-actor-av")}<p class="ch-actor-name">${esc(nameOf(a))}</p>
    <p class="ch-hint">Guess out loud!</p>
  </div>`;
}
function countNum() { return S && S.nx ? Math.max(1, Math.ceil((S.nx - serverNow()) / 1000)) : 3; }
function renderCount() {
  const a = actor();
  const mine = a === uid;
  return `<div class="ch-count">${mine ? '<p class="ch-you">Get ready</p>' : `<p class="ch-actor-name">${esc(nameOf(a))}</p>`}<b class="ch-num" id="ch-num">${countNum()}</b></div>`;
}

function tiltIcon() {
  return '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="11" y="4" width="10" height="24" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M6 12c-2 3-2 6 0 9M26 12c2 3 2 6 0 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
}

function renderReview() {
  const res = S.res || {};
  const editable = res.a === uid;
  const canAdvance = editable || isHost();
  const last = S.ti + 1 >= S.turns.length;
  return `<div class="ch-review">
    <div class="ch-revhead"><span class="ch-actor-av ch-av-sm" style="background:${avOf(res.a)}"></span><span class="ch-sidetag" style="${sideStyle(res.s)}">${esc(S.mode === "teams" ? TEAM_NAMES[res.s] : nameOf(res.s))}</span><b class="ch-revpts">+${res.pts || 0}</b></div>
    <ul class="ch-log">${logHtml(res.log, editable)}</ul>
    ${canAdvance ? `<button type="button" class="btn btn-gold ch-start" id="next">${last ? "Finish" : "Next"}</button>` : '<div class="ch-pulse" aria-hidden="true"><i></i><i></i><i></i></div>'}
  </div>`;
}

function renderOver() {
  const list = E.ranked(S);
  const win = E.winners(S);
  const title = win.length > 1 ? "It's a tie!" : sideName(win[0]) + (S.mode === "teams" ? " wins!" : " wins!");
  return `<p class="ch-win">${esc(title)}</p>
    <ol class="ch-final">${list.map((x, i) => `<li class="${win.indexOf(x.s) !== -1 ? "is-win" : ""}${x.s === mySide() ? " is-me" : ""}"><span><i style="background:${sideColor(x.s)}"></i>${esc(S.mode === "teams" ? TEAM_NAMES[x.s] : nameOf(x.s))}</span><b>${x.pts}</b></li>`).join("")}</ol>
    ${isHost() ? '<button type="button" class="btn btn-gold ch-start" id="again">Play again</button><div class="ch-row"><button type="button" class="btn btn-ghost" id="lobby">Lobby</button><button type="button" class="btn btn-ghost" id="gear">Settings</button></div>' : ""}`;
}

function renderPlay() {
  if (S.ph === "ready") return renderReady();
  if (S.ph === "count") return renderCount();
  if (S.ph === "act") return renderAct();
  if (S.ph === "review") return renderReview();
  if (S.ph === "over") return renderOver();
  return "";
}

function sheetHtml() {
  if (sheet !== "gear") return "";
  const c = cfg();
  const opt = (attr, val, on, label) => `<button type="button" data-${attr}="${val}" class="${on ? "is-on" : ""}">${label}</button>`;
  const cust = customDraft !== null ? customDraft : custom().join("\n");
  return `<div class="ch-sheet-in"><h2>Settings</h2>
    <p class="ch-label">Mode</p><div class="ch-opts">${opt("cfg-mode", "teams", c.mode === "teams", "Teams")}${opt("cfg-mode", "ffa", c.mode === "ffa", "Free-for-all")}</div>
    <p class="ch-label">Turn length</p><div class="ch-opts">${E.SECS.map((n) => opt("cfg-secs", n, c.secs === n, n + "s")).join("")}</div>
    <p class="ch-label">Rounds</p><div class="ch-opts">${E.ROUNDS.map((n) => opt("cfg-rounds", n, c.rounds === n, String(n))).join("")}</div>
    <p class="ch-label">Prompts</p><div class="ch-opts">${PK.CATS.concat(["custom"]).map((k) => opt("cfg-cat", k, c.cats.indexOf(k) !== -1, PK.NAMES[k])).join("")}</div>
    <p class="ch-label">Your pack <small>one prompt per line</small></p>
    <textarea id="custom-text" rows="5" maxlength="2500" class="ch-custom">${esc(cust)}</textarea>
    <button type="button" class="btn btn-ghost ch-savecustom" id="custom-save">Save pack</button>
    <button type="button" class="btn btn-gold" id="sheet-close" style="width:100%">Done</button></div>`;
}

let qh = null;
function paintQuick(stage) {
  const slotEl = $("qh-slot");
  const on = isHost() && stage === "lobby" && !room.tvId;
  if (!slotEl || (!on && slotEl.hidden)) return;
  if (!on) { slotEl.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slotEl, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
  if (qh) go(qh); else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}

let lastEv = -1;
function noteEvents() {
  if (!S || !S.e) return;
  const e = S.e;
  if (e.id === lastEv) return;
  const first = lastEv === -1;
  lastEv = e.id;
  if (first) return;
  if (e.k === "go" && actor() === uid) buzz([40, 60, 40]);
  if (e.k === "time") buzz([120, 60, 120]);
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  const stage = stageNow();
  paintQuick(stage);
  noteEvents();
  const acting = stage === "play" && S && S.ph === "act" && actor() === uid;
  document.body.classList.toggle("is-acting", !!acting);
  const html = stage === "lobby" ? renderLobby() : stage === "over" ? renderOver() : renderPlay();
  if (html !== lastHtml) {
    /* Keep what's typed in the custom pack box across repaints. */
    const ta = $("custom-text");
    if (ta) customDraft = ta.value;
    els.view.innerHTML = html;
    lastHtml = html;
    bindView();
  }
  const hud = hudHtml(stage);
  if (els.hud.__h !== hud) { els.hud.innerHTML = hud; els.hud.__h = hud; }
  const sh = sheetHtml();
  if (els.sheet.__h !== sh) {
    const ta = $("custom-text");
    if (ta) customDraft = ta.value;
    els.sheet.innerHTML = sh;
    els.sheet.__h = sh;
    bindSheet();
  }
  show(els.sheet, !!sh);
}

function bindView() {
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("start", () => startGame());
  on("again", () => startGame());
  on("lobby", () => resetLobby());
  on("gear", () => { sheet = "gear"; render(); });
  on("go", () => move("start"));
  on("got", () => move("got"));
  on("skip", () => move("skip"));
  on("next", () => move("next"));
  on("tilt", () => { if (tilt.on && tilt.ok) disableTilt(); else enableTilt(); });
  els.view.querySelectorAll("[data-team-for]").forEach((b) => b.addEventListener("click", () => setTeam(b.getAttribute("data-team-for"), b.getAttribute("data-team"))));
  els.view.querySelectorAll("[data-flip]").forEach((b) => b.addEventListener("click", () => move("flip", Number(b.getAttribute("data-flip")))));
}
function bindSheet() {
  const close = $("sheet-close");
  if (close) close.addEventListener("click", () => {
    const ta = $("custom-text");
    if (ta && ta.value !== custom().join("\n")) saveCustom(ta.value);
    customDraft = null;
    sheet = "";
    render();
  });
  const save = $("custom-save");
  if (save) save.addEventListener("click", () => { const ta = $("custom-text"); if (ta) { customDraft = ta.value; saveCustom(ta.value); } });
  els.sheet.querySelectorAll("[data-cfg-mode]").forEach((b) => b.addEventListener("click", () => setCfg({ mode: b.getAttribute("data-cfg-mode") })));
  els.sheet.querySelectorAll("[data-cfg-secs]").forEach((b) => b.addEventListener("click", () => setCfg({ secs: Number(b.getAttribute("data-cfg-secs")) })));
  els.sheet.querySelectorAll("[data-cfg-rounds]").forEach((b) => b.addEventListener("click", () => setCfg({ rounds: Number(b.getAttribute("data-cfg-rounds")) })));
  els.sheet.querySelectorAll("[data-cfg-cat]").forEach((b) => b.addEventListener("click", () => {
    const c = cfg(), k = b.getAttribute("data-cfg-cat");
    const next = c.cats.indexOf(k) !== -1 ? c.cats.filter((x) => x !== k) : c.cats.concat([k]);
    setCfg({ cats: next.join(",") || "none" });
  }));
}
els.sheet.addEventListener("click", (ev) => {
  if (ev.target !== els.sheet) return;
  const ta = $("custom-text");
  if (ta && ta.value !== custom().join("\n")) saveCustom(ta.value);
  customDraft = null;
  sheet = "";
  render();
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

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { pump(); render(); } });
setInterval(() => {
  pump();
  const b = $("ch-secs");
  const num = $("ch-num");
  if (num && S && S.ph === "count") {
    const n = String(countNum());
    if (num.textContent !== n) num.textContent = n;
  }
  if (b && S && S.ph === "act") {
    const left = secsLeft();
    if (b.textContent !== String(left)) b.textContent = String(left);
    const clock = $("ch-clock");
    if (clock) clock.classList.toggle("is-low", left <= 5);
    const fg = clock && clock.querySelector(".ch-ring-fg");
    if (fg) {
      const C = 2 * Math.PI * 52;
      fg.setAttribute("stroke-dashoffset", (C * (1 - Math.max(0, Math.min(1, (S.dl - serverNow()) / (S.secs * 1000))))).toFixed(1));
    }
  }
}, 250);

listenTilt();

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
