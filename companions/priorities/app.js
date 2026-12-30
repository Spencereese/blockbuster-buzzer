/* Priorities: phone view.
   Rules live in engine.js. Rankings go to priorities/r/{gid}/{uid}.
   VIP order stays hidden on other phones until the reveal. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, handOff, markOnline, markLeaving, claimSeat } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.PrioritiesEngine;
const PK = window.PrioritiesPacks;
const GAME = "priorities";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-priorities";
const AV_KEY = "gn-priorities-av";
const AVATARS = E.AVATARS;
const PACKS = ["mix", "everyday", "food", "chaos", "family"];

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
let sending = false;
let leaving = false;
let qh = null;
let order = [0, 1, 2, 3, 4];
let pick = -1;
let draftKey = "";
let keptStep = "";
let draftTimer = 0;
let sheet = "";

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
function dn() { return (room && room.priorities) || {}; }
function gn() { return dn().g || {}; }
function book() { return dn().r || {}; }
function cfg() {
  const c = dn().cfg || {};
  return { pack: PACKS.indexOf(c.pack) !== -1 ? c.pack : "mix", laps: c.laps === 2 ? 2 : 1 };
}
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) {
  const row = room && room.players && room.players[pid];
  if (row && row.name) return row.name;
  if (S && S.nm && S.nm[pid]) return S.nm[pid];
  return "Someone";
}
function nameMap() {
  const out = {};
  const players = (room && room.players) || {};
  Object.keys(players).forEach((pid) => { if (players[pid] && players[pid].name) out[pid] = players[pid].name; });
  return out;
}
function stillHere(row, now) {
  if (!row || row.on !== false) return true;
  if (typeof row.offAt !== "number") return true;
  return !(window.GnHost && window.GnHost.isGone(row, now));
}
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
function liveOrder() {
  const now = serverNow();
  return joinOrder().filter((pid) => stillHere(room.players[pid], now));
}
function seatedOrder() {
  if (!S) return liveOrder();
  return E.present(S, liveOrder());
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
function sfx() { return window.PrioritiesSound || null; }
function art() { return window.PrioritiesArt || {}; }
function packName(id) { return (PK && PK.NAMES && PK.NAMES[id]) || "All Mixed"; }

onValue(ref(db, ".info/serverTimeOffset"), (snap) => { const v = snap.val(); offset = typeof v === "number" ? v : 0; });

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
  const now = serverNow();
  try { await markLeaving(was, uid); } catch (e) {}
  try {
    if (wasHost) await handOff(was, uid, room0, now);
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
  localStorage.removeItem(PLAYER_KEY);
  if (unwatch) unwatch();
  unwatch = null;
  room = null;
  code = "";
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { if (!leaving) setError("The room closed."); return; }
    room = snap.val() || {};
    if (window.GnHouse) window.GnHouse.adopt(room.house);
    if (room.game !== GAME) { goTo(room.game); return; }
    parseState();
    pump();
    render();
    lifeSync();
  }, () => setError("Lost the connection. Check your internet."));
}

let busy = false;
async function tick(adv) {
  if (!code || !room || busy) return false;
  if (window.GnLife && window.GnLife.paused()) return false;
  if (room.life && room.life.closed) return false;
  const n = dn();
  const opts = {
    order: seatedOrder(), roomOrder: liveOrder(), book: n.r || {}, cfg: cfg(),
    life: room.life || {}, rng: Math.random, adv: !!adv, fast: fastMode(), names: nameMap()
  };
  const now = serverNow();
  busy = true;
  try {
    const result = await runTransaction(ref(db, path() + "/priorities/g"), (g) => {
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
  if (S.ph === "rank") {
    const all = E.allLocked(S, book(), seatedOrder());
    if (now >= S.dl || (all && !S.early)) tick();
  } else if (S.nx && now >= S.nx) tick();
}

async function startGame() {
  const n = liveOrder().length;
  if (n < E.MIN || n > E.MAX) return;
  try { await set(ref(db, path() + "/priorities/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  tick();
}
async function resetLobby() {
  if (!isHost()) return;
  await update(ref(db, path() + "/priorities"), { "g/stage": "lobby", "g/s": null, "g/start": null }).catch(() => {});
}
async function setCfg(patch) {
  const next = Object.assign({}, cfg(), patch);
  try { await set(ref(db, path() + "/priorities/cfg"), next); } catch (e) { setError("Only the host can change settings."); }
}

function resetDraft() {
  if (!S) return;
  const key = S.gid + ":" + S.ph + ":" + S.id;
  if (key === draftKey) return;
  draftKey = key;
  pick = -1;
  const mine = E.rankRow(book(), S, uid);
  const parsed = mine ? E.parseOrder(mine.o) : null;
  order = parsed ? parsed.slice() : [0, 1, 2, 3, 4];
}
function writeDraft(lock) {
  if (!S || S.ph !== "rank") return;
  const key = E.orderKey(order);
  if (!key) return;
  const payload = { g: S.gid, id: S.id, o: key };
  if (lock) payload.k = "lock";
  set(ref(db, path() + "/priorities/r/" + S.gid + "/" + uid), payload).catch(() => {});
}
function queueDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => writeDraft(false), 180);
}
function swapAt(a, b) {
  if (a < 0 || b < 0 || a > 4 || b > 4 || a === b) return;
  const t = order[a];
  order[a] = order[b];
  order[b] = t;
  if (sfx()) sfx().tap();
  queueDraft();
  lastHtml = "";
  render();
}
async function lockIn() {
  if (!S || S.ph !== "rank" || sending) return;
  if (E.present(S, liveOrder()).indexOf(uid) === -1) return;
  sending = true;
  buzz([20, 30, 50]);
  if (sfx()) sfx().lock();
  try {
    await set(ref(db, path() + "/priorities/r/" + S.gid + "/" + uid), { g: S.gid, id: S.id, o: E.orderKey(order), k: "lock" });
    await tick();
    setError("");
  } catch (e) {
    setError("That didn't go through. Try again.");
  }
  sending = false;
  lastHtml = "";
  render();
}

function timePct() {
  if (!S || !S.dl) return 0;
  const len = E.ms(S, "rank") || 1;
  return Math.max(0, Math.min(100, (S.dl - serverNow()) / len * 100)).toFixed(1);
}
function hudHtml(stage) {
  const chips = [];
  if (stage === "lobby") chips.push(`<span class="pr-chip">Room <b class="pr-code">${esc(code)}</b></span>`);
  else if (S) {
    chips.push(`<span class="pr-chip">Round <b>${S.r}</b> / ${S.n}</span>`);
    if (S.sc && typeof S.sc[uid] === "number") chips.push(`<span class="pr-chip">Score <b>${S.sc[uid]}</b></span>`);
    if (S.ph === "rank" && S.dl) {
      const left = Math.max(0, Math.ceil((S.dl - serverNow()) / 1000));
      chips.push(`<span class="pr-chip pr-chip-time${left <= 8 ? " is-low" : ""}"><i id="hud-time" style="width:${timePct()}%"></i></span>`);
    }
  }
  return chips.join("");
}
function scoreList() {
  if (!S) return "";
  return `<ol class="pr-score">${E.places(S).map((row) => `<li><span>${esc(E.placeLabel(row.place, row.tied))} · ${esc(nameOf(row.pid))}</span><b>${row.score}</b></li>`).join("")}</ol>`;
}
function waitHud(title, line) {
  return `<div class="pr-wait-hud"><h2>${esc(title)}</h2><p>${esc(line)}</p></div>${scoreList()}`;
}

function renderLobby() {
  const orderP = liveOrder();
  const people = orderP.map((p) => `<li><i style="background:${avOf(p)}"></i>${icoOf(p)}${esc(nameOf(p))}${p === uid ? " (you)" : ""}${room.hostId === p ? " \u00b7 host" : ""}</li>`).join("");
  const can = isHost() || !room.hostId;
  const ok = orderP.length >= E.MIN && orderP.length <= E.MAX;
  const hostName = room.hostId ? nameOf(room.hostId) : "The host";
  const c = cfg();
  const how = `<div class="pr-how"><h2>How to play</h2><ul>
      <li>One player is the VIP and ranks five items in secret.</li>
      <li>Everyone else guesses that order on their phone.</li>
      <li>Each exact slot is 1 point. Highest score wins.</li>
    </ul></div>`;
  const wait = can ? "" : `<div class="pr-wait-hud"><h2>Waiting for host</h2><p>${esc(hostName)} starts when the room is ready.</p></div>${how}`;
  return `<div class="pr-hero">${art().stack ? art().stack() : ""}</div>
    <p class="pr-big">Room code</p><p class="pr-room">${esc(code)}</p>
    <ul class="pr-people">${people || "<li>Nobody yet</li>"}</ul>
    <div class="pr-range"><b>${E.MIN}\u2013${E.MAX} players</b></div>
    <p class="pr-note">${esc(packName(c.pack))} · ${c.laps === 2 ? "Twice" : "Once"} per player</p>
    ${can ? `<button type="button" class="btn btn-gold pr-start" id="start" ${ok ? "" : "disabled"}>Start</button>
      <div class="pr-row"><button type="button" class="btn btn-ghost" id="gear">Settings</button></div>${how}` : wait}`;
}

function renderRank() {
  resetDraft();
  if (E.present(S, liveOrder()).indexOf(uid) === -1) {
    return waitHud("Audience seat", "You joined mid-round. Watch the TV.");
  }
  if (E.locked(book(), S, uid)) {
    const waiting = seatedOrder().filter((pid) => !E.locked(book(), S, pid)).map(nameOf);
    const line = !waiting.length ? "Everyone is in." : waiting.length === 1 ? "Waiting on " + waiting[0] + "." : "Waiting on " + waiting.length + " players.";
    return waitHud("Locked in", line);
  }
  const vip = E.vipOf(S);
  const role = vip === uid ? "You are the VIP. Rank these from Love It to Hate It." : "Guess " + nameOf(vip) + "'s order. #1 is Love It.";
  const rows = order.map((slot, i) => `<li class="pr-slot${pick === i ? " is-on" : ""}" data-slot="${i}">
      <span class="pr-num">${i + 1}</span>
      <span class="pr-lab">${esc(E.SLOT_LABEL[i])}</span>
      <span class="pr-item">${esc(E.itemText(S, slot))}</span>
      <span class="pr-move">
        <button type="button" data-up="${i}" aria-label="Move up">Up</button>
        <button type="button" data-down="${i}" aria-label="Move down">Down</button>
      </span>
    </li>`).join("");
  return `<p class="pr-kicker">${vip === uid ? "VIP rank" : "Guess the VIP"}</p>
    <p class="pr-note">${esc(role)}</p>
    <ol class="pr-rank">${rows}</ol>
    <button type="button" class="btn btn-gold pr-lock" id="lock">Lock In</button>
    <p class="pr-note">Tap a row, then another to swap. Or use Up and Down.</p>`;
}

function renderScorePhone() {
  if (!S || !S.res) return waitHud("Scores", "The round is in.");
  const vip = S.res.vip;
  if (uid === vip) {
    return `<div class="pr-wait-hud"><h2>Your ranking is in</h2><p>Guessers scored by exact slots.</p></div>${scoreList()}`;
  }
  const marks = (S.res.hits && S.res.hits[uid]) || [];
  const guess = E.parseOrder(S.res.guesses && S.res.guesses[uid]) || [0, 1, 2, 3, 4];
  const truth = E.parseOrder(S.res.order) || [0, 1, 2, 3, 4];
  const pts = (S.res.pts && S.res.pts[uid]) || 0;
  const rows = [0, 1, 2, 3, 4].map((i) => {
    const hit = !!marks[i];
    return `<li class="${hit ? "is-hit" : "is-miss"}"><span>#${i + 1} ${esc(E.itemText(S, guess[i]))}</span><b>${hit ? "Hit" : "VIP: " + esc(E.itemText(S, truth[i]))}</b></li>`;
  }).join("");
  const banner = pts === 5 ? `<p class="pr-perfect">PERFECT 5/5</p>` : "";
  return `${banner}<div class="pr-wait-hud"><h2>${pts} of 5 this round</h2><p>Total score ${S.sc[uid] || 0}.</p></div><ul class="pr-break">${rows}</ul>${scoreList()}`;
}

function renderOver() {
  const headline = S ? E.winnerHeadline(S, nameOf) : "That's a wrap";
  const awards = S ? E.awards(S).map((a) => `<p class="pr-award">${esc(a.title)}: ${a.pids.map(nameOf).map(esc).join(", ")}</p>`).join("") : "";
  let html = `<div class="pr-over"><div class="pr-hero">${art().trophy ? art().trophy() : ""}</div><h2>${esc(headline)}</h2>${awards}${scoreList()}</div>`;
  if (isHost()) html += '<button type="button" class="btn btn-gold pr-start" id="again">Play again</button>';
  html += '<div class="pr-row"><button type="button" class="btn btn-ghost" id="hub">Back to Hub</button><button type="button" class="btn btn-ghost" id="quit">Quit</button></div>';
  if (isHost()) html += '<div class="pr-row"><button type="button" class="btn btn-ghost" id="lobby">Lobby</button></div>';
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
  return S.gid + ":" + S.ph + ":" + S.id + ":" + (S.slot || 0);
}
function tuckNudge() {
  const n = document.getElementById("gn-nudge");
  const over = !!(S && (gn().stage === "over" || S.ph === "podium"));
  document.body.classList.toggle("pr-finale", over);
  if (n && over && els.view && n.parentNode !== els.view) els.view.appendChild(n);
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  let stage = gn().stage || "lobby";
  if ((stage === "play" || stage === "over") && !S) stage = "lobby";
  paintQuick(stage);
  let html;
  if (stage === "lobby") html = renderLobby();
  else if (stage === "over") html = renderOver();
  else if (!S) html = renderLobby();
  else if (S.ph === "rank") html = renderRank();
  else if (S.ph === "intro") html = waitHud("Round " + S.r, nameOf(E.vipOf(S)) + " is the VIP.");
  else if (S.ph === "reveal") html = waitHud("Eyes on the TV", "Slot #" + ((S.slot || 0) + 1) + " is opening.");
  else if (S.ph === "score") html = renderScorePhone();
  else if (S.ph === "board") html = waitHud("Scoreboard", "Round " + S.r + " is in.");
  else html = waitHud("Priorities", "Watch the TV.");
  if (html !== lastHtml) {
    els.view.innerHTML = html;
    lastHtml = html;
    keptStep = stepStamp();
    bindView();
  }
  const hud = hudHtml(stage);
  if (els.hud.__h !== hud) { els.hud.innerHTML = hud; els.hud.__h = hud; }
  const sh = sheetHtml();
  if (els.sheet && els.sheet.__h !== sh) {
    els.sheet.innerHTML = sh;
    els.sheet.__h = sh;
    bindSheet();
  }
  show(els.sheet, !!sh);
  tuckNudge();
}

function sheetHtml() {
  if (sheet !== "gear") return "";
  const c = cfg();
  return `<div class="pr-sheet-in"><h2>Settings</h2>
    <p class="pr-kicker">Deck</p><div class="pr-opts">${PACKS.map((id) => `<button type="button" data-pack="${id}" class="${c.pack === id ? "is-on" : ""}">${esc(packName(id))}</button>`).join("")}</div>
    <p class="pr-kicker">Rounds per player</p><div class="pr-opts"><button type="button" data-laps="1" class="${c.laps === 1 ? "is-on" : ""}">Once</button><button type="button" data-laps="2" class="${c.laps === 2 ? "is-on" : ""}">Twice</button></div>
    <button type="button" class="btn btn-gold" id="sheet-close" style="width:100%">Done</button></div>`;
}

function bindSheet() {
  if (!els.sheet) return;
  const close = $("sheet-close");
  if (close) close.addEventListener("click", () => { sheet = ""; render(); });
  els.sheet.querySelectorAll("[data-pack]").forEach((btn) => {
    btn.addEventListener("click", () => setCfg({ pack: btn.getAttribute("data-pack") }));
  });
  els.sheet.querySelectorAll("[data-laps]").forEach((btn) => {
    btn.addEventListener("click", () => setCfg({ laps: parseInt(btn.getAttribute("data-laps"), 10) === 2 ? 2 : 1 }));
  });
}

function bindView() {
  const start = $("start");
  if (start) start.addEventListener("click", startGame);
  const gear = $("gear");
  if (gear) gear.addEventListener("click", () => { sheet = "gear"; render(); });
  const again = $("again");
  if (again) again.addEventListener("click", startGame);
  const lobby = $("lobby");
  if (lobby) lobby.addEventListener("click", resetLobby);
  const hub = $("hub");
  if (hub) hub.addEventListener("click", () => { location.href = "../../index.html"; });
  const quit = $("quit");
  if (quit) quit.addEventListener("click", () => { if (window.GnLife && window.GnLife.back) window.GnLife.back(); else leaveRoom(); });
  const lock = $("lock");
  if (lock) lock.addEventListener("click", lockIn);
  els.view.querySelectorAll("[data-pack]").forEach((btn) => {
    btn.addEventListener("click", () => setCfg({ pack: btn.getAttribute("data-pack") }));
  });
  els.view.querySelectorAll("[data-laps]").forEach((btn) => {
    btn.addEventListener("click", () => setCfg({ laps: parseInt(btn.getAttribute("data-laps"), 10) === 2 ? 2 : 1 }));
  });
  els.view.querySelectorAll("[data-up]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const i = parseInt(btn.getAttribute("data-up"), 10);
      if (i > 0) swapAt(i, i - 1);
    });
  });
  els.view.querySelectorAll("[data-down]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const i = parseInt(btn.getAttribute("data-down"), 10);
      if (i < 4) swapAt(i, i + 1);
    });
  });
  els.view.querySelectorAll("[data-slot]").forEach((row) => {
    row.addEventListener("click", () => {
      const i = parseInt(row.getAttribute("data-slot"), 10);
      if (pick === -1) { pick = i; lastHtml = ""; render(); return; }
      if (pick === i) { pick = -1; lastHtml = ""; render(); return; }
      const a = pick;
      pick = -1;
      swapAt(a, i);
    });
  });
}

els["join-av"].addEventListener("click", (event) => {
  const btn = event.target.closest("button[data-av]");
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
window.addEventListener("pagehide", () => {
  if (leaving || !code || !uid || !myName) return;
  update(ref(db, "rooms/" + code + "/players/" + uid), { name: myName, on: true }).catch(() => {});
});
const backBtn = $("pr-back");
if (backBtn) backBtn.addEventListener("click", (event) => {
  event.preventDefault();
  if (code && window.GnLife && window.GnLife.back && window.GnLife.back()) return;
  if (code) return;
  location.href = "../../index.html";
});
document.addEventListener("pointerdown", () => { if (sfx()) sfx().unlock(); }, { once: true });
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
