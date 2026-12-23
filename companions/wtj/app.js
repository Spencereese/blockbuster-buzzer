/* Who's the Jew?: phone view.
   Hidden-role party game, 4 to 10 players. The host phone deals the secret
   role cards into secret/{code}/wtj/r/{uid} (each player reads only their
   own) and starts the game with the same game id. Votes go to
   secret/{code}/wtj/v/{uid}. Public inputs (peeked at the card, done with a
   turn) go to rooms/{code}/wtj/in/{uid}. At the reveal the dealer (host
   phone, or the TV) copies roles and votes into the public state. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, handOff, markOnline, markLeaving } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.WtjEngine;
const ART = window.WtjArt;
const PROMPTS = window.WtjPrompts;
const GAME = "wtj";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-wtj";
const AV_KEY = "gn-wtj-av";
const AVATARS = E.AVATARS;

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
let peeking = false;
let picks = [];
let picksFor = "";
/* Secrets this device may read. */
let myRole = null;      /* { j, g } */
let allRoles = null;    /* host: { uid: { j, g } } */
let allVotes = null;    /* host: { uid: { g, a, b } } */
let dealtFor = 0;       /* start stamp we already dealt for */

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
function wn() { return (room && room.wtj) || {}; }
function gn() { return wn().g || {}; }
function cfg() { return E.cleanCfg(wn().cfg); }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) { const row = room && room.players && room.players[pid]; return row && row.name ? row.name : ""; }
function icoOf(pid) {
  const r = room && room.players && room.players[pid];
  return r && validIcon(r.icon) ? esc(r.icon) + " " : "";
}
function avOf(pid) { const row = room && room.players && room.players[pid]; return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0]; }
function freeAv(players, want) {
  const n = AVATARS.length;
  const used = {};
  Object.keys(players || {}).forEach((pid) => { const r = players[pid]; if (pid !== uid && r && typeof r.av === "number") used[r.av] = true; });
  for (let i = 0; i < n; i += 1) { const c = (want + i) % n; if (!used[c]) return c; }
  return want;
}
function joinOrder() {
  const players = (room && room.players) || {};
  const now = serverNow();
  return Object.keys(players).filter((pid) => {
    const row = players[pid];
    if (!row || !row.name) return false;
    if (window.GnHost && window.GnHost.isGone(row, now)) return false;
    return true;
  }).sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b)).slice(0, E.MAX_PLAYERS);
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
function stageOf() {
  let st = gn().stage || "lobby";
  if ((st === "play" || st === "over") && !S) st = "lobby";
  return st;
}
function inGame() { return !!(S && S.o && S.o.indexOf(uid) !== -1); }
function gid8() {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789", b = new Uint8Array(8);
  crypto.getRandomValues(b);
  let s = "";
  for (let i = 0; i < 8; i += 1) s += abc.charAt(b[i] % abc.length);
  return s;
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

async function joinRoom(value, name) {
  uid = (auth.currentUser && auth.currentUser.uid) || uid;
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  const seated = !!(data.players && data.players[uid]);
  if (data.game === GAME && ((data.life && typeof data.life.closed === "number") || (data.wtj && data.wtj.g && data.wtj.g.stage === "over" && !seated))) {
    setError("That game has ended. Ask for a new code.");
    return false;
  }
  code = value;
  myName = name;
  if (data.game !== GAME) { goTo(data.game); return true; }
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  if (nameBlock) { setError("That name is taken."); return false; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  const av = previous && typeof previous.av === "number" ? previous.av : freeAv(data.players, avPref);
  await set(mineRef, { name, score: previous && typeof previous.score === "number" ? previous.score : 0, joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(), av, ...iconField() });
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
  watchSecrets();
  return true;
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
  const players = room0.players || {};
  const alive = Object.keys(players).filter((pid) => pid !== uid && !(window.GnHost && window.GnHost.isGone(players[pid], now)));
  const stage = (room0.wtj && room0.wtj.g && room0.wtj.g.stage) || "lobby";
  const tv = !!room0.tvId;
  const closed = !!(room0.life && room0.life.closed);
  try {
    if (!tv && !alive.length) {
      await remove(ref(db, "secret/" + was)).catch(() => {});
      await remove(ref(db, "rooms/" + was));
      return;
    }
  } catch (e) {}
  try {
    if (wasHost) {
      if (stage === "over" && !tv && !closed) await update(ref(db, "rooms/" + was), { "life/closed": serverNow(), "life/why": "done", "life/pause": null });
      await handOff(was, uid, room0, now);
    }
    await markLeaving(was, uid);
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
}

function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = gn().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: GAME, stage: st, inGame: st === "play", over: st === "over",
    isHost: isHost(), hostQuit: true, onLeave: () => leaveRoom(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow, node: "wtj",
    write: (patch) => update(ref(db, path()), patch)
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) {
      if (leaving) return;
      setError("The room closed.");
      return;
    }
    room = snap.val() || {};
    if (room.game !== GAME) { goTo(room.game); return; }
    parseState();
    maybeDeal();
    pump();
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

let secretWatched = "";
let voteWatched = "";
function watchSecrets() {
  if (!code) return;
  if (voteWatched !== code) {
    voteWatched = code;
    onValue(ref(db, "secret/" + code + "/wtj/v/" + uid), (snap) => { myVoteLocal = snap.val(); render(); }, () => {});
  }
  if (secretWatched === code + (isHost() ? "h" : "p")) return;
  secretWatched = code + (isHost() ? "h" : "p");
  onValue(ref(db, "secret/" + code + "/wtj/r/" + uid), (snap) => { myRole = snap.val(); render(); }, () => {});
  if (isHost()) {
    onValue(ref(db, "secret/" + code + "/wtj/r"), (snap) => { allRoles = snap.val(); pump(); render(); }, () => {});
    onValue(ref(db, "secret/" + code + "/wtj/v"), (snap) => { allVotes = snap.val(); pump(); render(); }, () => {});
  }
}

/* ---------- dealing (host phone) ---------- */

async function maybeDeal() {
  if (!isHost() || !room) return;
  const g = gn();
  const st = g.stage || "lobby";
  if (!((st === "lobby" || st === "over") && typeof g.start === "number" && g.start > serverNow() - 60000)) return;
  if (dealtFor === g.start) return;
  const order = joinOrder();
  if (order.length < E.MIN_PLAYERS) return;
  dealtFor = g.start;
  const c = cfg();
  const gid = gid8();
  const roles = E.deal(order, c.jews, Math.random);
  const patch = {};
  order.forEach((pid) => { patch["secret/" + code + "/wtj/r/" + pid] = { j: !!roles[pid], g: gid }; });
  patch["rooms/" + code + "/wtj/in"] = null;
  patch["rooms/" + code + "/wtj/adv"] = null;
  patch["rooms/" + code + "/wtj/g/deal"] = gid;
  try {
    await remove(ref(db, "secret/" + code + "/wtj")).catch(() => {});
    await update(ref(db), patch);
  } catch (e) {
    dealtFor = 0;
    setError("Couldn't deal the cards. Try Start again.");
    return;
  }
  tick();
}

/* ---------- steps (any device) ---------- */

let busy = false;
function knownSecrets() {
  const out = { roles: null, votes: null, voted: {} };
  if (!S) return out;
  const roles = {};
  let haveAll = true;
  const src = allRoles || {};
  S.o.forEach((pid) => {
    const r = src[pid];
    if (r && r.g === S.gid) roles[pid] = r.j === true; else haveAll = false;
  });
  if (haveAll && S.o.length) out.roles = roles;
  const votes = {};
  const vs = allVotes || {};
  S.o.forEach((pid) => {
    const v = vs[pid];
    if (v && v.g === S.gid) { votes[pid] = E.picksOf(v); out.voted[pid] = { g: S.gid }; }
  });
  out.votes = votes;
  return out;
}
async function tick() {
  if (!code || !room || busy) return false;
  if (window.GnLife && window.GnLife.paused()) return false;
  if (room.life && room.life.closed) return false;
  const g = gn();
  const st = g.stage || "lobby";
  const k = knownSecrets();
  const dealer = isHost() && typeof g.deal === "string" && g.deal.length > 0;
  if (st !== "play" && !(typeof g.start === "number" && dealer)) return false;
  const opts = { order: joinOrder(), ins: wn().in || {}, adv: wn().adv, cfg: wn().cfg, life: room.life || {}, roles: k.roles, votes: k.votes, voted: k.voted, dealer, gid: g.deal, rng: Math.random };
  const now = serverNow();
  busy = true;
  try {
    const result = await runTransaction(ref(db, path() + "/wtj/g"), (cur) => {
      if (!cur) return cur;
      const res = E.tick(cur, now, opts);
      return res.changed ? res.g : undefined;
    });
    return !!(result && result.committed);
  } catch (e) {
    return false;
  } finally {
    busy = false;
  }
}
function pump() {
  if (!room) return;
  const g = gn();
  const st = g.stage || "lobby";
  if ((st === "lobby" || st === "over") && typeof g.start === "number" && g.start > serverNow() - 60000) { tick(); return; }
  if (st !== "play" || !S) return;
  const now = serverNow();
  if (S.ph === "deal" || S.ph === "talk" || S.ph === "vote") {
    if (now >= S.dl + 700) { tick(); return; }
    tick();
    return;
  }
  if (S.ph === "reveal") tick();
}

/* ---------- actions ---------- */

async function startGame() {
  if (joinOrder().length < E.MIN_PLAYERS) { render(); return; }
  try { await set(ref(db, path() + "/wtj/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  maybeDeal();
}
async function setCfg(patch) {
  const c = cfg();
  const next = { jews: c.jews, prompts: c.prompts, turn: c.turn };
  Object.assign(next, patch);
  if (EMULATOR && param("fast") === "1") next.fast = true;
  try { await set(ref(db, path() + "/wtj/cfg"), next); } catch (e) { setError("Only the host can change settings."); }
}
async function mark(k) {
  if (!S || sending) return;
  sending = true;
  buzz(20);
  try { await set(ref(db, path() + "/wtj/in/" + uid), { q: S.id, k }); await tick(); } catch (e) { setError("That didn't go through. Try again."); }
  sending = false;
  render();
}
async function lockVote() {
  if (!S || sending || picks.length !== S.jc) return;
  sending = true;
  render();
  buzz([20, 30, 50]);
  const row = { g: S.gid, a: picks[0] };
  if (picks[1]) row.b = picks[1];
  try { await set(ref(db, "secret/" + code + "/wtj/v/" + uid), row); } catch (e) { setError("That vote didn't go through. Try again."); }
  sending = false;
  render();
}
async function hostNext() {
  if (!S || !(isHost())) return;
  try { await set(ref(db, path() + "/wtj/adv"), S.id); await tick(); } catch (e) {}
}
async function resetLobby() {
  if (!isHost()) return;
  const patch = {};
  patch["rooms/" + code + "/wtj/g/stage"] = "lobby";
  patch["rooms/" + code + "/wtj/g/s"] = null;
  patch["rooms/" + code + "/wtj/g/start"] = null;
  patch["rooms/" + code + "/wtj/g/deal"] = null;
  patch["rooms/" + code + "/wtj/in"] = null;
  patch["rooms/" + code + "/wtj/adv"] = null;
  patch["secret/" + code + "/wtj"] = null;
  await update(ref(db), patch).catch(() => {});
}

/* ---------- render ---------- */

function myVoted() {
  const v = allVotes && allVotes[uid] ? allVotes[uid] : myVoteLocal;
  return !!(v && S && v.g === S.gid);
}
let myVoteLocal = null;
function watchMyVote() {
  if (!code) return;
  onValue(ref(db, "secret/" + code + "/wtj/v/" + uid), (snap) => { myVoteLocal = snap.val(); render(); }, () => {});
}

function timerChip() {
  if (!S || !S.dl) return "";
  const left = Math.max(0, Math.ceil((S.dl - serverNow()) / 1000));
  return `<span class="wj-chip${left <= 5 ? " is-low" : ""}" id="hud-timer"><i class="wj-clock" aria-hidden="true"></i><b>${left}</b></span>`;
}
function hudHtml(stage) {
  const chips = [];
  if (stage === "lobby") chips.push(`<span class="wj-chip">Room <b class="wj-code">${esc(code)}</b></span>`);
  else if (S) {
    chips.push(`<span class="wj-chip">Game <b>${S.gn || 1}</b></span>`);
    if (stage === "play" && (S.ph === "deal" || S.ph === "talk" || S.ph === "vote")) chips.push(timerChip());
    chips.push(`<span class="wj-chip is-me"><i style="background:${avOf(uid)}"></i><b>${(S.sc || {})[uid] || 0}</b></span>`);
  }
  return chips.join("");
}
function peopleHtml(order, mark) {
  return `<ul class="wj-people">${order.map((p) => `<li class="${p === uid ? "is-me" : ""}"><i style="background:${avOf(p)}"></i>${icoOf(p)}${esc(nameOf(p))}${room.hostId === p ? '<span class="wj-crown" aria-label="host"></span>' : ""}${mark && mark[p] ? '<span class="wj-dot-on" aria-hidden="true"></span>' : ""}</li>`).join("")}</ul>`;
}
function cardSvg(face, hint) { return ART.card(face, hint); }

function renderLobby() {
  const order = joinOrder();
  const c = cfg();
  const can = isHost();
  const n = order.length;
  const ok = n >= E.MIN_PLAYERS && n <= E.MAX_PLAYERS;
  return `<p class="wj-big">Room code</p><p class="wj-room">${esc(code)}</p>
    ${peopleHtml(order)}
    <p class="wj-count">${n} ${n === 1 ? "player" : "players"}</p>
    <p class="wj-seclab">Secrets</p>
    <div class="wj-setrow" aria-label="Secrets">
      ${E.JEW_OPTS.map((j) => `<button type="button" class="wj-opt${c.jews === j ? " is-on" : ""}" data-cfg-jews="${j}" ${can ? "" : "disabled"} aria-label="${j} ${j === 1 ? "secret" : "secrets"}"><span class="wj-mini">${cardSvg("jew")}</span><b>${j}</b></button>`).join("")}
    </div>
    ${can ? `<button type="button" class="btn btn-gold wj-start" id="start" ${ok ? "" : "disabled"}>Start</button>
      <div class="wj-row"><button type="button" class="btn btn-ghost" id="gear" aria-label="Settings">Settings</button></div>
      ${gn().short && n < E.MIN_PLAYERS ? `<p class="wj-needline">A player left. Need 4 to play.</p>` : ok ? "" : `<p class="wj-needline">Need ${E.MIN_PLAYERS} players</p>`}`
    : `<div class="wj-pulse" aria-hidden="true"><i></i><i></i><i></i></div>`}`;
}

function myRoleFace() {
  if (!myRole || !S || myRole.g !== S.gid) return "";
  return myRole.j ? "jew" : "not";
}
function renderDeal() {
  if (!inGame()) return spectatorHtml();
  const face = myRoleFace();
  const seen = (S.seen && S.seen[uid]) || false;
  const order = E.seated(S, joinOrder());
  const marks = {};
  order.forEach((p) => { if (S.seen && S.seen[p]) marks[p] = 1; });
  return `<div class="wj-cardwrap${peeking ? " is-peek" : ""}" id="peek" role="button" tabindex="0" aria-label="Hold to peek at your card">
      <div class="wj-card is-back">${cardSvg("back", "peek")}</div>
      <div class="wj-card is-front">${face ? cardSvg(face) : cardSvg("back")}</div>
    </div>
    ${seen ? `<div class="wj-pulse" aria-hidden="true"><i></i><i></i><i></i></div>` : `<button type="button" class="btn btn-gold wj-wide" id="seen">Got it</button>`}
    ${peopleHtml(order, marks)}`;
}
function spectatorHtml() {
  return `<div class="wj-spot" aria-hidden="true"><div class="wj-card">${cardSvg("back")}</div></div><div class="wj-pulse" aria-hidden="true"><i></i><i></i><i></i></div>`;
}

function promptText() { return S && S.pr ? (PROMPTS[S.pr[S.pi]] || "") : ""; }
function turnStrip() {
  const t = E.turnOrder(S, joinOrder());
  return `<ol class="wj-turns">${t.map((p, i) => `<li class="${i === S.ti ? "is-now" : i < S.ti ? "is-done" : ""}${p === uid ? " is-me" : ""}" style="--c:${avOf(p)}" title="${esc(nameOf(p))}">${esc(nameOf(p).charAt(0).toUpperCase())}</li>`).join("")}</ol>`;
}
function renderTalk() {
  const who = E.speaker(S, joinOrder());
  const mine = who === uid;
  return `<p class="wj-round"><span>${S.pi + 1}</span><i>/</i><span>${S.pr.length}</span></p>
    <div class="wj-prompt">${esc(promptText())}</div>
    <div class="wj-turn${mine ? " is-mine" : ""}"><i style="background:${avOf(who)}"></i><b>${esc(mine ? "You" : nameOf(who))}</b></div>
    ${turnStrip()}
    ${mine ? `<button type="button" class="btn btn-gold wj-wide" id="done">Done</button>` : ""}
    ${isHost() && !mine ? `<button type="button" class="btn btn-ghost wj-wide" id="skip">Next</button>` : ""}
    ${peekButton()}`;
}
function peekButton() {
  if (!inGame() || !myRoleFace()) return "";
  return `<button type="button" class="wj-peekbtn${peeking ? " is-peek" : ""}" id="peekbtn" aria-label="Hold to see your card"><span class="wj-mini">${peeking ? cardSvg(myRoleFace()) : cardSvg("back")}</span></button>`;
}

function voteChoices() {
  return E.seated(S, joinOrder()).filter((p) => p !== uid);
}
function renderVote() {
  if (!inGame()) return spectatorHtml();
  if (picksFor !== S.gid) { picksFor = S.gid; picks = []; }
  const locked = myVoted();
  if (locked) {
    const order = E.seated(S, joinOrder());
    const voted = knownSecrets().voted;
    const marks = {};
    order.forEach((p) => { if (voted[p]) marks[p] = 1; });
    return `<div class="wj-locked"><span class="wj-lockmark" aria-hidden="true"></span></div>${peopleHtml(order, marks)}${peekButton()}`;
  }
  const list = voteChoices();
  return `<p class="wj-big wj-votelabel">${S.jc === 2 ? "Pick 2" : "Pick 1"}</p>
    <div class="wj-cands">${list.map((p) => `<button type="button" class="wj-cand${picks.indexOf(p) !== -1 ? " is-on" : ""}" data-vote="${esc(p)}"><i style="background:${avOf(p)}"></i><span>${esc(nameOf(p))}</span></button>`).join("")}</div>
    <button type="button" class="btn btn-gold wj-wide" id="lockvote" ${picks.length === S.jc && !sending ? "" : "disabled"}>Vote</button>
    ${peekButton()}`;
}

function renderReveal(final) {
  const res = S.res;
  if (!res) return `<div class="wj-spot" aria-hidden="true"><div class="wj-card">${cardSvg("back")}</div></div><div class="wj-pulse" aria-hidden="true"><i></i><i></i><i></i></div>`;
  const jews = res.jews || [];
  const meJew = jews.indexOf(uid) !== -1;
  const caught = (res.caught || []).indexOf(uid) !== -1;
  const pts = (res.pts || {})[uid] || 0;
  const order = S.o;
  const rows = order.map((p) => {
    const j = jews.indexOf(p) !== -1;
    const c = (res.caught || []).indexOf(p) !== -1;
    const got = (res.pts || {})[p] || 0;
    return `<li class="${j ? "is-jew " : ""}${p === uid ? "is-me" : ""}"><span class="wj-mini">${cardSvg(j ? "jew" : "not")}</span><span class="wj-rname"><i style="background:${avOf(p)}"></i>${esc(nameOf(p))}</span><span class="wj-votes">${voteDots(p, res)}</span>${j ? `<span class="wj-tag${c ? " is-caught" : " is-safe"}">${c ? "Caught" : "Safe"}</span>` : "<span class=\"wj-tag\"></span>"}<b>${got ? "+" + got : "0"}</b></li>`;
  }).join("");
  const hero = inGame() ? `<div class="wj-hero${pts > 0 ? " is-win" : ""}"><span class="wj-mini">${cardSvg(meJew ? "jew" : "not")}</span><span class="wj-pts">${pts > 0 ? "+" + pts : "0"}</span>${meJew ? `<span class="wj-tag ${caught ? "is-caught" : "is-safe"}">${caught ? "Caught" : "Safe"}</span>` : ""}</div>` : "";
  const win = final ? E.winners(S) : [];
  const winLine = final ? `<p class="wj-winline">${win.map(nameOf).map(esc).join(" &amp; ")} ${win.length > 1 ? "TIE!" : "WINS!"}</p>` : "";
  const board = final ? `${winLine}<ol class="wj-final">${E.ranked(S).map((p, i) => `<li class="${E.winners(S).indexOf(p) !== -1 ? "is-win" : ""}${p === uid ? " is-me" : ""}"><span>${i + 1}. <i style="background:${avOf(p)}"></i>${esc(nameOf(p))}</span><b>${(S.sc || {})[p] || 0}</b></li>`).join("")}</ol>` : "";
  const short = final && joinOrder().length < E.MIN_PLAYERS;
  const need = short ? `<p class="wj-needline">Need 4 players. Wait for another, or end the game.</p>` : "";
  const hostBtns = final && isHost() ? `${need}<div class="wj-row"><button type="button" class="btn btn-gold" id="again" ${short ? "disabled" : ""}>Play again</button><button type="button" class="btn btn-ghost" id="lobby">Lobby</button></div>` : (final ? need : "");
  return `${hero}<ul class="wj-reveal">${rows}</ul>${board}${hostBtns}`;
}
function voteDots(target, res) {
  const votes = res.votes || {};
  let s = "";
  Object.keys(votes).forEach((voter) => { if ((votes[voter] || []).indexOf(target) !== -1) s += `<i style="background:${avOf(voter)}" title="${esc(nameOf(voter))}"></i>`; });
  return s;
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  watchSecrets();
  const stage = stageOf();
  let html = "";
  if (stage === "lobby") html = renderLobby();
  else if (stage === "over") html = renderReveal(true);
  else if (S.ph === "deal") html = renderDeal();
  else if (S.ph === "talk") html = renderTalk();
  else if (S.ph === "vote") html = renderVote();
  else html = renderReveal(false);
  if (html !== lastHtml) {
    els.view.innerHTML = html;
    lastHtml = html;
    bindView();
  }
  const hud = hudHtml(stage);
  if (els.hud.__h !== hud) { els.hud.innerHTML = hud; els.hud.__h = hud; }
  const sh = sheetHtml();
  if (els.sheet.__h !== sh) { els.sheet.innerHTML = sh; els.sheet.__h = sh; bindSheet(); }
  show(els.sheet, !!sh);
}

function sheetHtml() {
  if (sheet !== "gear") return "";
  const c = cfg();
  const opt = (attr, val, label, on) => `<button type="button" data-${attr}="${val}" class="${on ? "is-on" : ""}">${label}</button>`;
  return `<div class="wj-sheet-in">
    <p class="wj-label">Secret Jewish players</p><div class="wj-opts">${E.JEW_OPTS.map((j) => opt("cfg-jews", j, String(j), c.jews === j)).join("")}</div>
    <p class="wj-label">Prompt rounds</p><div class="wj-opts">${E.PROMPT_OPTS.map((j) => opt("cfg-prompts", j, String(j), c.prompts === j)).join("")}</div>
    <p class="wj-label">Seconds per turn</p><div class="wj-opts">${E.TURN_OPTS.map((j) => opt("cfg-turn", j, String(j), c.turn === j)).join("")}</div>
    <button type="button" class="btn btn-gold wj-wide" id="sheet-close">Done</button></div>`;
}

function setPeek(on) {
  if (peeking === on) return;
  peeking = on;
  const w = $("peek");
  if (w) w.classList.toggle("is-peek", on);
  const b = $("peekbtn");
  if (b) { b.classList.toggle("is-peek", on); const m = b.querySelector(".wj-mini"); if (m) m.innerHTML = on && myRoleFace() ? cardSvg(myRoleFace()) : cardSvg("back"); }
  if (on) buzz(10);
}
function bindPeek(el) {
  if (!el) return;
  const down = (e) => { e.preventDefault(); setPeek(true); };
  const up = () => setPeek(false);
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("pointerleave", up);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
function bindView() {
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("start", () => startGame());
  on("again", () => startGame());
  on("lobby", () => resetLobby());
  on("gear", () => { sheet = "gear"; render(); });
  on("seen", () => mark("seen"));
  on("done", () => mark("done"));
  on("skip", () => hostNext());
  on("lockvote", () => lockVote());
  bindPeek($("peek"));
  bindPeek($("peekbtn"));
  els.view.querySelectorAll("[data-vote]").forEach((b) => b.addEventListener("click", () => togglePick(b.getAttribute("data-vote"))));
  els.view.querySelectorAll("[data-cfg-jews]").forEach((b) => b.addEventListener("click", () => { if (isHost()) setCfg({ jews: Number(b.getAttribute("data-cfg-jews")) }); }));
}
function togglePick(p) {
  const i = picks.indexOf(p);
  if (i !== -1) picks.splice(i, 1);
  else { picks.push(p); while (picks.length > S.jc) picks.shift(); }
  buzz(8);
  render();
}
function bindSheet() {
  const close = $("sheet-close");
  if (close) close.addEventListener("click", () => { sheet = ""; render(); });
  [["cfg-jews", "jews"], ["cfg-prompts", "prompts"], ["cfg-turn", "turn"]].forEach(([attr, key]) => {
    els.sheet.querySelectorAll("[data-" + attr + "]").forEach((b) => b.addEventListener("click", () => { const p = {}; p[key] = Number(b.getAttribute("data-" + attr)); setCfg(p); }));
  });
}
els.sheet.addEventListener("click", (ev) => { if (ev.target === els.sheet) { sheet = ""; render(); } });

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
    const mod = await import("../quickhost.js");
    if (!mod.wantsQuickHost()) return false;
    show(els.gate, false);
    show(els.connect, true);
    const next = await mod.quickHostRoom(GAME);
    uid = (await mod.settledUid()) || uid;
    return await joinRoom(next, mod.hostName());
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { pump(); render(); } });
setInterval(() => {
  pump();
  const t = $("hud-timer");
  if (t && S && S.dl) {
    const left = Math.max(0, Math.ceil((S.dl - serverNow()) / 1000));
    const b = t.querySelector("b");
    if (b && b.textContent !== String(left)) { b.textContent = String(left); t.classList.toggle("is-low", left <= 5); }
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
