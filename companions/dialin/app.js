/* Dial In phone: a shared room (TV + phones) or pass-and-play on one phone.
   Rules live in engine.js. The target stays in dialin/g/hid until reveal.
   The TV writes dialin/g/tvSeen when that step is on the screen. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField } from "../../auth.js";
import { joinHost, handOff, markLeaving, claimSeat, markOnline } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.DialInEngine;
const PK = window.DialInPacks;
const GAME = "dialin";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-dialin";
const AV_KEY = "gn-dialin-av";
const AVATARS = E.AVATARS;
const NAMES = { classics: "Party Classics", pop: "Pop Culture", food: "Food and Drink", chaos: "Hot Takes", life: "Everyday Life", mix: "Mix" };

const $ = (id) => document.getElementById(id);
const els = {};
["error", "gate", "join-form", "join-code", "join-name", "join-av", "join-submit", "join-hint", "pass-gate",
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
let needle = 50;
let local = null;
let leaving = false;
let clueHint = false;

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
function dn() { return (room && room.dialin) || {}; }
function gn() { return dn().g || {}; }
function cfg() { return E.cleanCfg(dn().cfg); }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) {
  if (local) { const row = local.people[pid]; return row ? row.name : "Player"; }
  const row = room && room.players && room.players[pid];
  return row && row.name ? row.name : "Someone";
}
function colorMap() {
  const ids = joinOrder();
  const used = {};
  const assigned = {};
  ids.forEach((pid) => {
    const row = local ? local.people[pid] : (room && room.players && room.players[pid]);
    const av = row && typeof row.av === "number" ? row.av : -1;
    if (av >= 0 && av < AVATARS.length && !used[av]) {
      used[av] = true;
      assigned[pid] = av;
    }
  });
  ids.forEach((pid, i) => {
    if (assigned[pid] != null) return;
    for (let c = 0; c < AVATARS.length; c += 1) {
      if (!used[c]) { used[c] = true; assigned[pid] = c; return; }
    }
    assigned[pid] = i % AVATARS.length;
  });
  return assigned;
}
function avOf(pid) {
  if (pid === "gold") return "#f0b429";
  if (pid === "blue") return "#3f7fe0";
  const map = colorMap();
  const i = typeof map[pid] === "number" ? map[pid] : 0;
  return AVATARS[i] || AVATARS[0];
}
function freeAv(players, want) {
  const used = {};
  Object.keys(players || {}).forEach((pid) => {
    const r = players[pid];
    if (pid !== uid && r && typeof r.av === "number") used[r.av] = true;
  });
  for (let i = 0; i < AVATARS.length; i += 1) {
    const c = (want + i) % AVATARS.length;
    if (!used[c]) return c;
  }
  return want;
}
function joinOrder() {
  if (local) return local.order;
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].name)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}
function teamsNow() {
  if (local) return {};
  const players = (room && room.players) || {}, out = {};
  Object.keys(players).forEach((pid) => {
    const t = players[pid] && players[pid].team;
    if (t === "gold" || t === "blue") out[pid] = t;
  });
  return out;
}
function viewer() { return local ? local.who : uid; }
function parseState() {
  const raw = gn().s;
  if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
  if (raw === sRaw && S) return;
  try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  let hid = null;
  try { hid = gn().hid ? JSON.parse(gn().hid) : null; } catch (e2) { hid = null; }
  S = E.open(S, hid, viewer());
}
function seenState() {
  if (!S) return S;
  if (local) return S;
  let hid = null;
  try { hid = gn().hid ? JSON.parse(gn().hid) : null; } catch (e) { hid = null; }
  return E.open(S, hid, viewer());
}
function buzz(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
function goTo(game) {
  const hop = window.HUB && window.HUB.hop && window.HUB.hop(game, location.href, code, myName, EMULATOR);
  location.replace(hop || new URL("../room/index.html?room=" + code + (myName ? "&name=" + encodeURIComponent(myName) : ""), location.href).href);
}

onValue(ref(db, ".info/serverTimeOffset"), (snap) => { const v = snap.val(); offset = typeof v === "number" ? v : 0; });

function paintAvatars() {
  els["join-av"].innerHTML = AVATARS.map((color, i) =>
    `<button type="button" data-av="${i}" class="${i === avPref ? "is-on" : ""}" style="background:${color}" aria-label="Color ${i + 1}"></button>`).join("");
}
function savedPlayer() { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; } }
function showGate(prefCode) {
  show(els.play, false);
  show(els.gate, true);
  if (prefCode) els["join-code"].value = prefCode;
  const saved = savedPlayer();
  if (!els["join-name"].value) els["join-name"].value = (saved && saved.name) || displayName() || "";
  try { avPref = parseInt(localStorage.getItem(AV_KEY) || "0", 10) || 0; } catch (e) { avPref = 0; }
  paintAvatars();
  paintJoinHint();
}
function paintJoinHint() {
  const codeOk = normalizeCode(els["join-code"].value).length === 4;
  const nameOk = !!cleanName(els["join-name"].value);
  els["join-submit"].disabled = !(codeOk && nameOk);
  if (!els["join-hint"]) return;
  if (!codeOk && !nameOk) els["join-hint"].textContent = "Enter the 4-letter room code and your name.";
  else if (!codeOk) els["join-hint"].textContent = "Enter the 4-letter room code.";
  else if (!nameOk) els["join-hint"].textContent = "Enter your name.";
  else els["join-hint"].textContent = "";
}

async function joinRoom(value, name) {
  uid = (auth.currentUser && auth.currentUser.uid) || uid;
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  code = value;
  myName = name;
  if (data.game && data.game !== GAME) { goTo(data.game); return true; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  const seated = (await get(ref(db, "rooms/" + value + "/players"))).val() || data.players || {};
  const av = previous && typeof previous.av === "number" ? previous.av : freeAv(seated, avPref);
  const claimed = await claimSeat(value, uid, name, {
    now: serverNow(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: {
      name, score: previous && typeof previous.score === "number" ? previous.score : 0,
      joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
      av, ...iconField()
    }
  });
  if (!claimed.ok && claimed.taken) { setError("That name is taken."); return false; }
  markOnline(value, uid);
  const hostId = await joinHost(value, uid, data);
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  try {
    const url = new URL(location.href);
    url.searchParams.set("room", value);
    url.searchParams.delete("name");
    url.searchParams.delete("play");
    if (EMULATOR) url.searchParams.set("emu", "1");
    history.replaceState(null, "", url.pathname + url.search);
  } catch (e) {}
  document.title = name + " · " + value;
  setError("");
  show(els.gate, false);
  show(els.play, true);
  watchRoom();
  return true;
}

function lifeSync() {
  if (local || !window.GnLife || !room || !code) return;
  const st = gn().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: GAME, stage: st, inGame: st === "play", over: st === "over",
    isHost: isHost(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow,
    node: "dialin",
    shift: () => ({}),
    write: (patch) => update(ref(db, path()), patch)
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { setError("The room closed."); return; }
    room = snap.val() || {};
    if (room.game && room.game !== GAME) { goTo(room.game); return; }
    parseState();
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

function tickOpts(move) {
  return {
    order: joinOrder(), cfg: cfg(), teams: teamsNow(), life: (room && room.life) || {},
    host: (room && room.hostId) || "", move: move || null, rng: Math.random
  };
}
async function tick(move) {
  if (local) return localAct(move);
  if (!code || !room) return false;
  if (window.GnLife && window.GnLife.paused()) return false;
  if (room.life && room.life.closed) return false;
  const opts = tickOpts(move);
  let result = null;
  try {
    result = await runTransaction(ref(db, path() + "/dialin/g"), (g) => {
      if (!g) return g;
      const copy = g ? JSON.parse(JSON.stringify(g)) : g;
      const res = E.tick(copy, serverNow(), opts);
      return res.changed ? res.g : copy;
    });
  } catch (e) { console.warn(e); }
  return !!(result && result.committed);
}

async function leaveLobby() {
  if (leaving || local || !code) return;
  leaving = true;
  const was = code;
  const room0 = room;
  try { await markLeaving(was, uid); } catch (e) {}
  try {
    if (room0 && room0.hostId === uid) await handOff(was, uid, room0, serverNow());
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
  localStorage.removeItem(PLAYER_KEY);
  if (unwatch) { unwatch(); unwatch = null; }
  room = null;
  code = "";
  S = null;
  leaving = false;
  show(els.play, false);
  showGate("");
}

async function startGame() {
  try { await set(ref(db, path() + "/dialin/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  tick();
}
async function setCfg(patch) {
  const c = cfg();
  const next = { mode: c.mode, rounds: c.rounds, pack: c.pack };
  Object.assign(next, patch);
  try { await set(ref(db, path() + "/dialin/cfg"), next); } catch (e) { setError("Only the host can change settings."); }
}
async function setTeam(pid, team) {
  try { await set(ref(db, path() + "/players/" + pid + "/team"), team); } catch (e) { setError("Couldn't change teams."); }
}

function guessers() { return S ? E.guesserKeys(S, teamsNow()) : []; }
function myKey() { return S ? E.canLock(S, viewer(), teamsNow()) : ""; }
function amGiver() { return !!(S && viewer() === S.giver); }

let revealT = 1;
let revealAnimId = "";
let revealRaf = 0;
function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3); }
function dialOpts() {
  const viewS = seenState() || S;
  const reveal = viewS && viewS.ph === "reveal";
  const t = reveal ? ease(revealT) : 1;
  const marks = [];
  const needles = [];
  if (reveal && viewS.locks) {
    Object.keys(viewS.locks).forEach((k) => {
      const lock = viewS.locks[k];
      const color = k === "gold" ? "#f0b429" : k === "blue" ? "#3f7fe0" : avOf(k);
      needles.push({ pos: 50 + (lock - 50) * t, color });
      if (t > 0.72) marks.push({ pos: lock, color, label: k === "gold" ? "Gold" : k === "blue" ? "Blue" : nameOf(k) });
    });
  }
  const peek = !!(amGiver() && viewS && viewS.ph === "peek" && typeof viewS.target === "number");
  const show = reveal || peek;
  const guessing = !!(viewS && viewS.ph === "guess" && myKey());
  const target = show && typeof viewS.target === "number" ? viewS.target : null;
  const at = reveal && target != null ? 50 + (target - 50) * t : peek ? target : guessing ? needle : null;
  return { needle: at, showZones: peek || (reveal && t > 0.18), target: target, markers: marks, needles };
}
function startRevealAnim() {
  if (!S || S.ph !== "reveal") { revealT = 1; return; }
  if (revealAnimId === S.id && revealT >= 1) return;
  if (revealAnimId === S.id && revealRaf) return;
  revealAnimId = S.id;
  revealT = 0;
  const started = Date.now();
  const tickAnim = () => {
    if (!S || S.ph !== "reveal" || S.id !== revealAnimId) return;
    revealT = Math.min(1, (Date.now() - started) / 1100);
    paintDial();
    const stageEl = $("di-stage");
    if (stageEl && revealT > 0.08) stageEl.classList.add("is-open");
    const rows = document.querySelector(".di-results");
    if (rows && revealT > 0.62) rows.classList.add("is-in");
    if (revealT < 1) revealRaf = requestAnimationFrame(tickAnim);
    else revealRaf = 0;
  };
  paintDial();
  revealRaf = requestAnimationFrame(tickAnim);
}

function paintDial() {
  const slot = document.getElementById("di-slot");
  if (!slot) return;
  slot.innerHTML = E.dialSvg(dialOpts());
}

function poles(spec) {
  return `<div class="di-poles"><p class="di-pole">${esc(spec ? spec.L : "")}</p><p class="di-pole">${esc(spec ? spec.R : "")}</p></div>`;
}
function stageHtml(open) {
  return `<div class="di-stage${open ? " is-open" : ""}" id="di-stage"><div class="di-svg-slot" id="di-slot"></div>` +
    (open !== null && S && S.ph === "reveal" ? '<div class="di-shade di-shade-l"></div><div class="di-shade di-shade-r"></div>' : "") + "</div>";
}

function resultRows() {
  const rows = (S && S.res) || [];
  return `<ul class="di-results">${rows.map((r) => {
    const label = r.p === "gold" ? "Gold" : r.p === "blue" ? "Blue" : nameOf(r.p);
    const color = r.p === "gold" ? "#f0b429" : r.p === "blue" ? "#3f7fe0" : avOf(r.p);
    return `<li class="is-${esc(r.band)}"><i style="background:${color}"></i><span>${esc(label)}</span><b class="di-delta">+${r.pts}</b></li>`;
  }).join("")}</ul>`;
}

function renderLobby() {
  const order = joinOrder();
  const c = cfg();
  const teams = c.mode === "teams" ? teamsNow() : {};
  const people = order.map((p) => {
    const team = c.mode === "teams"
      ? `<span class="di-teams">${["gold", "blue"].map((t) => `<button type="button" class="di-team di-team-${t}${(teams[p] || "gold") === t ? " is-on" : ""}" data-team-for="${esc(p)}" data-team="${t}">${t === "gold" ? "Gold" : "Blue"}</button>`).join("")}</span>`
      : "";
    return `<li><i style="background:${avOf(p)}"></i><span class="di-pname">${esc(nameOf(p))}${p === uid ? " (you)" : ""}</span>${room && room.hostId === p ? '<span class="di-host" aria-label="Host"></span>' : ""}${team}</li>`;
  }).join("");
  const ready = order.length >= 2 && (c.mode !== "teams" || (order.some((p) => (teams[p] || "gold") === "gold") && order.some((p) => teams[p] === "blue")));
  return `<p class="di-big">Room code</p><p class="di-room">${esc(code)}</p>
    <ul class="di-people">${people || "<li>Nobody yet</li>"}</ul>
    <p class="di-cfg">${esc(NAMES[c.pack] || "Mix")} · ${c.rounds} rounds · ${c.mode === "teams" ? "Teams" : "Everyone guesses"}</p>
    ${isHost() ? `<button type="button" class="btn btn-gold di-start" id="start" ${ready ? "" : "disabled"}>Start</button>
      <div class="di-row"><button type="button" class="btn btn-ghost" id="gear">Settings</button>${room && room.tvId ? "" : '<button type="button" class="btn btn-ghost" id="pass">On this phone</button>'}</div>`
    : (room && room.tvId ? "" : `<div class="di-row"><button type="button" class="btn btn-ghost" id="pass">On this phone</button></div>`)}
    <button type="button" class="btn btn-ghost di-leave" id="leave">Leave</button>`;
}

function renderPeek() {
  return `<div class="di-play">${poles(S.spec)}${stageHtml(null)}
    <div class="di-actions"><input class="di-clue-in" id="clue" maxlength="${E.CLUE_MAX}" placeholder="Type your clue" autocomplete="off" enterkeyhint="done">
    <p class="di-hint" id="clue-hint"${clueHint ? "" : " hidden"}>Giving a spoken clue?</p>
    <button type="button" class="btn btn-gold di-go" id="ready">Clue Ready</button></div></div>`;
}
function renderWaitPeek() {
  return `<div class="di-play">${poles(S.spec)}<div class="di-wait"><p>${esc(nameOf(S.giver))} is thinking of a clue...</p></div>${stageHtml(null)}</div>`;
}
function renderGuess() {
  const mine = myKey();
  const locked = mine && S.locks && typeof S.locks[mine] === "number";
  const clue = S.clue ? `<p class="di-clue">${esc(S.clue)}</p>` : "";
  const canReveal = amGiver() || isHost() || !!local;
  const revealBtn = canReveal ? '<button type="button" class="btn btn-ghost di-go" id="reveal-now">Reveal now</button>' : "";
  if (!mine) return `<div class="di-play is-guess">${poles(S.spec)}${clue || '<p class="di-wait">Waiting for guesses...</p>'}${stageHtml(null)}${revealBtn}</div>`;
  return `<div class="di-play is-guess">${poles(S.spec)}${clue}${stageHtml(null)}
    <div class="di-actions"><button type="button" class="btn btn-gold di-lock" id="lock" ${locked ? "disabled" : ""}>${locked ? "Locked" : "Lock in"}</button>${revealBtn}</div></div>`;
}
function renderReveal() {
  const clue = S.clue ? `<p class="di-clue">${esc(S.clue)}</p>` : "";
  const next = amGiver() || isHost() || local;
  return `<div class="di-play">${poles(S.spec)}${clue}${stageHtml(false)}${resultRows()}
    ${next ? '<button type="button" class="btn btn-gold di-go" id="next">Next</button>' : ""}</div>`;
}
function trophySvg() {
  return `<svg class="di-trophy" viewBox="0 0 64 64" aria-hidden="true"><path d="M18 10h28v10c0 12-6 20-14 20s-14-8-14-20V10z" fill="#f0b429" stroke="#7a5410" stroke-width="2.4"/><path d="M18 16H10c0 10 6 14 10 14M46 16h8c0 10-6 14-10 14" fill="none" stroke="#f0b429" stroke-width="3"/><rect x="28" y="40" width="8" height="8" fill="#c9a24a"/><rect x="20" y="48" width="24" height="6" rx="2" fill="#f0b429"/></svg>`;
}
function placeWord(place, tied) {
  const n = place, mod = n % 100;
  let suf = "th";
  if (mod < 11 || mod > 13) {
    if (n % 10 === 1) suf = "st";
    else if (n % 10 === 2) suf = "nd";
    else if (n % 10 === 3) suf = "rd";
  }
  return `${tied ? "T-" : ""}${n}${suf}`;
}
function renderOver() {
  const rows = S && S.mode === "teams" ? E.rankedTeams(S, teamsNow()) : E.ranked(S || { o: [], sc: {} });
  const places = [];
  let place = 1, prev = null;
  rows.forEach((r, i) => {
    if (prev === null || r.pts !== prev) place = i + 1;
    prev = r.pts;
    places.push(place);
  });
  const top = rows.length ? rows[0].pts : 0;
  const winners = rows.filter((r) => r.pts === top && top > 0);
  const names = winners.map((w) => w.p === "gold" ? "Gold" : w.p === "blue" ? "Blue" : nameOf(w.p));
  let title = "Done";
  if (names.length === 1) title = names[0] + " takes it";
  else if (names.length === 2) title = names[0] + " & " + names[1] + " tie!";
  else if (names.length === 3) title = names[0] + ", " + names[1] + " & " + names[2] + " tie!";
  else if (names.length > 3) title = names.length + "-way tie!";
  const slot = [1, 0, 2];
  const podium = slot.map((ix) => {
    const r = rows[ix];
    if (!r) return `<div class="di-step"></div>`;
    const tied = places.filter((p) => p === places[ix]).length > 1;
    const label = r.p === "gold" ? "Gold" : r.p === "blue" ? "Blue" : nameOf(r.p);
    const color = r.p === "gold" ? "#f0b429" : r.p === "blue" ? "#3f7fe0" : avOf(r.p);
    const stepN = (tied && places[ix] === 1) ? 1 : (ix + 1);
    return `<div class="di-step di-step-${stepN}"><i style="background:${color}"></i><b>${esc(label)}</b><em>${r.pts}</em><div class="di-block">${placeWord(places[ix], tied)}</div></div>`;
  }).join("");
  const rest = rows.slice(3).map((r, i) => {
    const ix = i + 3;
    const tied = places.filter((p) => p === places[ix]).length > 1;
    const label = r.p === "gold" ? "Gold" : r.p === "blue" ? "Blue" : nameOf(r.p);
    return `<li><span>${placeWord(places[ix], tied)} · ${esc(label)}</span><b>${r.pts}</b></li>`;
  }).join("");
  return `<div class="di-over">${trophySvg()}<p class="di-win">${esc(title)}</p>
    <div class="di-podium">${podium}</div>
    ${rest ? `<ol class="di-final">${rest}</ol>` : ""}
    ${(local || isHost()) ? '<button type="button" class="btn btn-gold di-start" id="again">Play again</button>' : ""}</div>`;
}

function renderPassSetup() {
  const names = local.names;
  const packs = ["mix"].concat(PK.ORDER);
  return `<p class="di-big">On this phone</p>
    <div class="di-names">${names.map((n, i) => `<input data-name="${i}" maxlength="16" placeholder="Player ${i + 1}" value="${esc(n)}">`).join("")}</div>
    <div class="di-row"><button type="button" class="btn btn-ghost" id="add-name">Add player</button></div>
    <div class="di-pack">${packs.map((id) => `<button type="button" data-pack="${id}" class="${local.pack === id ? "is-on" : ""}">${esc(NAMES[id] || id)}</button>`).join("")}</div>
    <button type="button" class="btn btn-gold di-start" id="pass-start">Start</button>`;
}
function renderCover() {
  const psychic = !!(S && S.ph === "peek" && local && local.who === S.giver);
  const name = local.cover;
  if (psychic) {
    return `<div class="di-cover"><h2 class="di-pass-h">Pass to ${esc(name)}</h2>
      <button type="button" class="btn btn-gold di-go" id="uncover">Show Target</button></div>`;
  }
  return `<div class="di-cover"><h2 class="di-pass-h">Pass to ${esc(name)}</h2><button type="button" class="btn btn-gold di-go" id="uncover">Ready</button></div>`;
}

function hudHtml() {
  if (!S || local && local.setup) return "";
  const bits = [`<span class="di-chip">Round <b>${Math.min(S.r, S.n)}/${S.n}</b></span>`];
  if (S.mode === "teams") {
    E.rankedTeams(S, teamsNow()).forEach((r) => {
      bits.push(`<span class="di-chip"><i style="background:${r.p === "gold" ? "#f0b429" : "#3f7fe0"}"></i>${r.p === "gold" ? "Gold" : "Blue"} <b>${r.pts}</b></span>`);
    });
  } else {
    (S.o || []).forEach((p) => {
      bits.push(`<span class="di-chip${p === viewer() ? " is-me" : ""}"><i style="background:${avOf(p)}"></i>${esc(nameOf(p))} <b>${(S.sc && S.sc[p]) || 0}</b></span>`);
    });
  }
  return bits.join("");
}

function bodyHtml() {
  if (local && local.setup) return renderPassSetup();
  if (local && local.cover) return renderCover();
  if (!room && !local) return "";
  const stage = local ? (S && S.ph === "over" ? "over" : "play") : (gn().stage || "lobby");
  if (!local && (stage === "lobby" || !S)) return renderLobby();
  if (S.ph === "over" || stage === "over") return renderOver();
  if (S.ph === "peek") return amGiver() ? renderPeek() : renderWaitPeek();
  if (S.ph === "guess") return renderGuess();
  if (S.ph === "reveal") return renderReveal();
  return renderLobby();
}

let qh = null;
function paintQuick(stage) {
  const slotEl = $("qh-slot");
  if (!slotEl) return;
  if (local) { slotEl.hidden = true; return; }
  const on = isHost() && stage === "lobby" && room && !room.tvId;
  if (!on) { slotEl.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slotEl, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
  if (qh) go(qh); else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}

function render() {
  if (window.DIAL_SHOT) return;
  const stage = local ? "play" : (gn().stage || "lobby");
  paintQuick(local ? "" : stage);
  const html = bodyHtml();
  const clue = $("clue");
  const draft = clue ? clue.value : null;
  if (html !== lastHtml) {
    els.view.innerHTML = html;
    lastHtml = html;
    if (draft != null && $("clue")) $("clue").value = draft;
    paintDial();
    if (S && S.ph === "reveal") startRevealAnim();
  }
  const hud = hudHtml();
  if (els.hud.innerHTML !== hud) els.hud.innerHTML = hud;
  const sh = sheetHtml();
  if (els.sheet.dataset.h !== sh) {
    els.sheet.innerHTML = sh;
    els.sheet.dataset.h = sh;
  }
  show(els.sheet, !!sh);
}

function sheetHtml() {
  if (sheet !== "gear" || local) return "";
  const c = cfg();
  const opt = (attr, val, on, label) => `<button type="button" data-${attr}="${val}" class="${on ? "is-on" : ""}">${label}</button>`;
  const packs = ["mix"].concat(PK.ORDER);
  return `<div class="di-sheet-in"><h2>Settings</h2>
    <p class="di-label">Who guesses</p><div class="di-opts">${opt("cfg-mode", "ffa", c.mode === "ffa", "Everyone")}${opt("cfg-mode", "teams", c.mode === "teams", "Teams")}</div>
    <p class="di-label">Rounds</p><div class="di-opts">${E.ROUNDS.map((n) => opt("cfg-rounds", n, c.rounds === n, String(n))).join("")}</div>
    <p class="di-label">Spectra</p><div class="di-opts">${packs.map((id) => opt("cfg-pack", id, c.pack === id, NAMES[id] || id)).join("")}</div>
    <button type="button" class="btn btn-gold di-go" id="sheet-close">Done</button></div>`;
}

function posFrom(svg, ev) {
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height) return needle;
  const vb = svg.viewBox.baseVal;
  const x = ((ev.clientX - r.left) / r.width) * vb.width;
  const y = ((ev.clientY - r.top) / r.height) * vb.height;
  const deg = Math.atan2((vb.height - 26) - y, x - vb.width / 2) * 180 / Math.PI;
  return E.posFromDeg(deg);
}

els.view.addEventListener("pointerdown", (ev) => {
  const svg = ev.target.closest && ev.target.closest(".di-svg");
  if (!svg || !S || S.ph !== "guess" || !myKey()) return;
  if (S.locks && typeof S.locks[myKey()] === "number") return;
  ev.preventDefault();
  document.documentElement.classList.add("di-lock");
  const move = (e) => {
    const live = els.view.querySelector(".di-svg");
    if (!live) return;
    needle = posFrom(live, e);
    paintDial();
  };
  const up = () => {
    document.documentElement.classList.remove("di-lock");
    els.view.removeEventListener("pointermove", move);
    els.view.removeEventListener("pointerup", up);
    els.view.removeEventListener("pointercancel", up);
  };
  try { els.view.setPointerCapture(ev.pointerId); } catch (e) {}
  move(ev);
  els.view.addEventListener("pointermove", move);
  els.view.addEventListener("pointerup", up);
  els.view.addEventListener("pointercancel", up);
});

els.view.addEventListener("click", async (ev) => {
  const t = ev.target.closest ? ev.target.closest("button") : null;
  if (!t) return;
  if (t.id === "start" || t.id === "again") { buzz(20); if (local) localAgain(); else startGame(); return; }
  if (t.id === "gear") { sheet = "gear"; lastHtml = ""; render(); return; }
  if (t.id === "pass" || t.id === "pass-gate") { beginPass(); return; }
  if (t.id === "add-name" && local) { local.names.push(""); lastHtml = ""; render(); return; }
  if (t.id === "pass-start") { launchPass(); return; }
  if (t.dataset.pack && local && local.setup) { local.pack = t.dataset.pack; lastHtml = ""; render(); return; }
  if (t.id === "ready") { await sendClue(); return; }
  if (t.id === "uncover") { local.cover = ""; lastHtml = ""; render(); return; }
  if (t.id === "lock") { await sendLock(); return; }
  if (t.id === "reveal-now") { buzz(15); await send({ k: "reveal", by: local ? (S && S.giver) || local.order[0] : viewer() }); return; }
  if (t.id === "next") {
    buzz(15);
    const by = local ? ((S && S.giver) || local.order[0]) : viewer();
    await send({ k: "next", by });
    return;
  }
  if (t.id === "leave") { await leaveLobby(); return; }
  if (t.dataset.teamFor) { setTeam(t.dataset.teamFor, t.dataset.team); return; }
});
els.view.addEventListener("input", (ev) => {
  const input = ev.target;
  if (local && local.setup && input.dataset && input.dataset.name != null) {
    local.names[Number(input.dataset.name)] = input.value;
  }
});
els.view.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" && ev.target.id === "clue") { ev.preventDefault(); sendClue(); }
});

els.sheet.addEventListener("click", (ev) => {
  const t = ev.target.closest ? ev.target.closest("button") : null;
  if (!t) {
    if (ev.target === els.sheet) { sheet = ""; lastHtml = ""; render(); }
    return;
  }
  if (t.id === "sheet-close") { sheet = ""; lastHtml = ""; render(); return; }
  if (t.dataset.cfgMode) setCfg({ mode: t.dataset.cfgMode });
  if (t.dataset.cfgRounds) setCfg({ rounds: Number(t.dataset.cfgRounds) });
  if (t.dataset.cfgPack) setCfg({ pack: t.dataset.cfgPack });
});

async function send(move) {
  if (sending) return;
  sending = true;
  try { await tick(move); } finally { sending = false; }
  if (local && S && move && (move.k === "clue" || move.k === "ready" || move.k === "lock") && S.ph === "guess") coverNext();
  if (local && S && move && move.k === "next" && S.ph === "peek") {
    local.who = S.giver;
    local.cover = nameOf(S.giver);
    needle = 50;
  }
  render();
}
async function sendClue() {
  const input = $("clue");
  const text = input ? input.value : "";
  if (!text.trim() && !clueHint) {
    clueHint = true;
    lastHtml = "";
    render();
    const again = $("clue");
    if (again) again.value = text;
    return;
  }
  clueHint = false;
  buzz(20);
  const move = text.trim() ? { k: "clue", by: viewer(), text } : { k: "ready", by: viewer() };
  await send(move);
}
async function sendLock() {
  buzz([20, 30, 40]);
  await send({ k: "lock", by: viewer(), v: needle });
}

function beginPass() {
  local = { setup: true, names: ["", ""], pack: "mix", rounds: 6, order: [], people: {}, who: "", cover: "", qi: 0 };
  code = "";
  room = null;
  S = null;
  sheet = "";
  lastHtml = "";
  show(els.gate, false);
  show(els.play, true);
  if (unwatch) { unwatch(); unwatch = null; }
  render();
}
function launchPass() {
  const names = local.names.map(cleanName).filter(Boolean);
  if (names.length < 2) { setError("Add at least two players."); return; }
  setError("");
  const order = names.map((_, i) => "p" + i);
  const people = {};
  order.forEach((id, i) => { people[id] = { name: names[i], av: i % AVATARS.length }; });
  local.order = order;
  local.people = people;
  local.setup = false;
  local.who = order[0];
  S = E.begin(order, { rounds: local.rounds, pack: local.pack, mode: "ffa" }, Math.random);
  local.cover = nameOf(S.giver);
  needle = 50;
  lastHtml = "";
  render();
}
function localAgain() {
  S = E.begin(local.order, { rounds: local.rounds, pack: local.pack, mode: "ffa" }, Math.random);
  local.who = S.giver;
  local.cover = nameOf(S.giver);
  needle = 50;
  lastHtml = "";
  render();
}
function localAct(move) {
  if (!S || !move) return false;
  const changed = E.act(S, move, { host: local.order[0], rng: Math.random, teams: {} });
  if (S.ph === "peek") local.who = S.giver;
  return changed;
}
function coverNext() {
  const keys = guessers();
  const pending = keys.filter((k) => !(S.locks && typeof S.locks[k] === "number"));
  if (!pending.length || S.ph !== "guess") { local.cover = ""; local.who = S.giver; return; }
  local.who = pending[0];
  local.cover = nameOf(pending[0]);
  needle = 50;
  lastHtml = "";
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
    paintJoinHint();
  });
});
els["join-form"].addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!uid) { try { const user = await ensureUser(); if (user) uid = user.uid; } catch (e) {} }
  const value = normalizeCode(els["join-code"].value);
  const name = cleanName(els["join-name"].value);
  if (value.length !== 4 || !name) return;
  els["join-submit"].disabled = true;
  try {
    const ok = await joinRoom(value, name);
    if (!ok) els["join-submit"].disabled = false;
  } catch (e) { setError("Couldn't join that room. Try again."); els["join-submit"].disabled = false; }
});
els["pass-gate"].addEventListener("click", beginPass);

async function quickHost() {
  try {
    const mod = qh || await import("../quickhost.js");
    qh = mod;
    if (!mod.wantsQuickHost()) return false;
    const next = await mod.quickHostRoom(GAME);
    uid = (await mod.settledUid()) || uid;
    if (await joinRoom(next, mod.hostName())) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

function boot() {
  if (window.DIAL_SHOT) return;
  if (param("play") === "pass") { beginPass(); return; }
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
  ensureUser().catch(() => { showGate(normalizeCode(param("room"))); });
}
boot();
