/* Survey Showdown phone. The answer box stays mounted while typing. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField } from "../../auth.js";
import { joinHost } from "../hostsync.js";
import {
  ref, get, set, update, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.SurveyEngine;
const PK = window.SurveyPacks;
const GAME = "survey";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-survey";

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-host", "join-submit",
  "play", "hud", "view", "sheet", "ans-form", "ans", "ans-send"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let S = null;
let sRaw = "";
let myName = "";
let unwatch = null;
let offset = 0;
let lastHtml = "";
let sheet = "";
let sending = false;
let lastAnsStep = -1;

function setError(text) { if (els.error) els.error.textContent = text || ""; }
function show(el, on) { if (el) el.hidden = !on; }
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function cleanName(value) { return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16); }
function nameTaken(players, name) {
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
function cn() { return (room && room.survey) || {}; }
function gn() { return cn().g || {}; }
function cfg() { return E.cleanCfg(cn().cfg); }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) { const row = room && room.players && room.players[pid]; return row && row.name ? row.name : "Someone"; }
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
  location.replace(hop || new URL("../room/index.html?room=" + code, location.href).href);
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
function teamsNow() {
  const order = joinOrder();
  const picks = {};
  order.forEach((pid) => {
    const t = room.players[pid] && room.players[pid].team;
    if (t === "gold" || t === "blue") picks[pid] = t;
  });
  return E.balanceTeams(order, picks);
}
function myTeam() {
  if (S) return E.teamOf(S, uid);
  const tm = teamsNow();
  if (tm.gold.indexOf(uid) !== -1) return "gold";
  if (tm.blue.indexOf(uid) !== -1) return "blue";
  return "";
}

onValue(ref(db, ".info/serverTimeOffset"), (snap) => { const v = snap.val(); offset = typeof v === "number" ? v : 0; });

function savedPlayer() { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; } }
function showGate(prefCode) {
  show(els.connect, false);
  show(els.play, false);
  show(els.gate, true);
  if (prefCode) els["join-code"].value = prefCode;
  const saved = savedPlayer();
  if (!els["join-name"].value) els["join-name"].value = (saved && saved.name) || displayName() || "";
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
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed."); return false; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  if (!(window.GnHouse && window.GnHouse.rules().unique === false) && nameTaken(data.players, name)) { setError("That name is taken."); return false; }
  const payload = { name, score: previous && typeof previous.score === "number" ? previous.score : 0, joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(), ...iconField() };
  if (previous && (previous.team === "gold" || previous.team === "blue")) payload.team = previous.team;
  await set(mineRef, payload);
  const hostId = await joinHost(value, uid, data);
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  document.title = name + " · " + value;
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
    isHost: isHost(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow,
    shift: () => ({}),
    write: (patch) => update(ref(db, path()), patch)
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { setError("The room closed."); return; }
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
async function tick() {
  if (!code || !room || busy) return false;
  if (window.GnLife && window.GnLife.paused()) return false;
  if (room.life && room.life.closed) return false;
  const c = cn();
  const opts = { order: joinOrder(), ins: c.in || {}, cfg: c.cfg, life: room.life || {}, players: room.players || {}, rng: Math.random };
  const now = serverNow();
  busy = true;
  try {
    const result = await runTransaction(ref(db, path() + "/survey/g"), (g) => {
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
  if (!room) return;
  const opts = { order: joinOrder(), ins: cn().in || {}, cfg: cn().cfg, life: room.life || {}, players: room.players || {} };
  if (E.stepDue(gn(), serverNow(), opts)) tick();
}

async function startGame() {
  try { await set(ref(db, path() + "/survey/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  tick();
}
async function setCfg(patch) {
  const c = cfg();
  const next = Object.assign({ pack: c.pack, rounds: c.rounds, mul: c.mul, fm: c.fm }, patch);
  if (EMULATOR) next.fast = true;
  try { await set(ref(db, path() + "/survey/cfg"), next); } catch (e) { setError("Only the host or the TV can change settings."); }
}
async function sendMove(entry) {
  if (!S || sending) return;
  if ((entry.k === "play" || entry.k === "pass") && !(S.ph === "pick" && S.pickBy === uid)) return;
  if (entry.k === "buzz" && !canBuzz()) return;
  if (entry.k === "ans" && !canAnswer()) return;
  sending = true;
  try {
    await set(ref(db, path() + "/survey/in/" + uid), Object.assign({ q: S.id }, entry));
    await tick();
  } catch (e) { setError("That didn't go through. Try again."); }
  sending = false;
  render();
}
async function switchTeam(side) {
  if ((gn().stage || "lobby") !== "lobby") return;
  try { await update(ref(db, path() + "/players/" + uid), { team: side }); } catch (e) { setError("Couldn't switch teams."); }
}

function canBuzz() {
  return S && S.ph === "face" && S.fo && (S.fo.g === uid || S.fo.b === uid);
}
function canAnswer() {
  if (!S) return false;
  if (S.ph === "face1") return S.fo && S.fo.w === uid;
  if (S.ph === "face2") return S.fo && S.fo.w !== uid && (S.fo.g === uid || S.fo.b === uid);
  if (S.ph === "board") return S.turn === uid;
  if (S.ph === "steal") return S.stealWho === uid;
  if (S.ph === "fmplay") return S.fmWho && S.fmWho[S.fmP] === uid;
  return false;
}
function myInput() { return S ? E.inputOf(S, cn().in || {}, uid) : null; }

function miniBoard() {
  if (!S || !S.bd) return "";
  return '<ol class="sv-mini">' + S.bd.map((row, i) =>
    `<li class="${row.open ? "is-open" : ""}"><span>${i + 1}. ${row.open ? esc(row.t) : "—"}</span><b>${row.open ? row.p : ""}</b></li>`
  ).join("") + "</ol>";
}

function renderLobby() {
  const order = joinOrder();
  const tm = teamsNow();
  const c = cfg();
  const can = isHost() || !room.hostId;
  const col = (side, ids) => `<div class="sv-col ${side}"><h2>${side === "gold" ? "Gold Team" : "Blue Team"}</h2>${
    ids.map((p) => `<button type="button" data-team="${side === "gold" ? "blue" : "gold"}" data-who="${esc(p)}">${esc(nameOf(p))}${p === uid ? " (you)" : ""}</button>`).join("") || "<p>Waiting</p>"
  }</div>`;
  return `<p class="sv-big">Room code</p><p class="sv-room">${esc(code)}</p>
    <div class="sv-teams">${col("gold", tm.gold)}${col("blue", tm.blue)}</div>
    <p class="sv-cfgline">${esc(PK.names[c.pack])} · ${c.rounds} rounds · Multipliers ${c.mul ? "on" : "off"} · Fast Money ${c.fm ? "on" : "off"}</p>
    ${can ? `<button type="button" class="btn btn-gold sv-start" id="start" ${order.length < 2 ? "disabled" : ""}>Play</button>
      <div class="sv-row"><button type="button" class="btn btn-ghost" id="gear">Settings</button></div>
      ${order.length < 2 ? '<p class="sv-wait"><small>Need 2 or more players</small></p>' : ""}`
    : `<p class="sv-wait">Waiting for the host</p>`}`;
}

function renderPlay() {
  if (!S) return '<p class="sv-wait">Loading the board…</p>';
  const q = S.ph === "fmplay" && S.fmQ ? ((S.fmQ[S.fmI] && S.fmQ[S.fmI].t) || "") : ((S.q && S.q.t) || "");
  let body = `<p class="sv-q">${esc(q)}</p>`;
  if (canBuzz() && !myInput()) body += '<button type="button" class="sv-buzz" id="buzz">BUZZ IN</button>';
  else if (S.ph === "pick" && S.pickBy === uid) body += '<div class="sv-pick"><button type="button" class="btn btn-gold" id="pick-play">Play</button><button type="button" class="btn btn-ghost" id="pick-pass">Pass</button></div>';
  else if (canAnswer() && myInput()) body += '<p class="sv-wait">Answer sent. Watch the TV.</p>';
  else if (canAnswer()) body += '<p class="sv-wait">Your turn. Type an answer.</p>';
  else if (S.ph === "face") body += '<p class="sv-wait">Face-off is live. Watch the TV.</p>';
  else if (S.ph === "board") body += `<p class="sv-wait">${esc(nameOf(S.turn))} is answering.</p>`;
  else if (S.ph === "steal") body += `<p class="sv-wait">${esc(nameOf(S.stealWho))} has the steal.</p>`;
  else body += '<p class="sv-wait">Watch the TV.</p>';
  if (S.bd) body += miniBoard();
  return body;
}

function renderOver() {
  const win = S && S.win === "tie" ? "It's a tie" : ((S && S.win === "gold" ? "Gold" : "Blue") + " Team wins");
  return `<p class="sv-win">${esc(win)}</p>
    <p class="sv-wait">Gold ${(S && S.sc && S.sc.gold) || 0} · Blue ${(S && S.sc && S.sc.blue) || 0}</p>
    ${isHost() ? '<button type="button" class="btn btn-gold sv-start" id="again">Play again</button>' : '<p class="sv-wait"><small>The host can start another game</small></p>'}`;
}

function sheetHtml() {
  if (sheet !== "gear") return "";
  const c = cfg();
  const packBtns = PK.order.map((p) => `<button type="button" data-cfg-pack="${p}" class="${c.pack === p ? "is-on" : ""}">${esc(PK.names[p])}</button>`).join("");
  return `<h2>Settings</h2>
    <p class="sv-label">Pack</p><div class="sv-opts">${packBtns}</div>
    <p class="sv-label">Rounds</p><div class="sv-opts"><button type="button" data-cfg-rounds="3" class="${c.rounds === 3 ? "is-on" : ""}">3</button><button type="button" data-cfg-rounds="5" class="${c.rounds === 5 ? "is-on" : ""}">5</button></div>
    <p class="sv-label">Double & Triple Point Rounds</p><div class="sv-opts"><button type="button" data-cfg-mul="1" class="${c.mul ? "is-on" : ""}">On</button><button type="button" data-cfg-mul="0" class="${!c.mul ? "is-on" : ""}">Off</button></div>
    <p class="sv-label">Fast Money Finale</p><div class="sv-opts"><button type="button" data-cfg-fm="1" class="${c.fm ? "is-on" : ""}">On</button><button type="button" data-cfg-fm="0" class="${!c.fm ? "is-on" : ""}">Off</button></div>
    <button type="button" class="btn btn-gold" id="sheet-close" style="width:100%">Done</button>`;
}

function paintAns() {
  const on = !!(S && canAnswer() && !myInput() && (gn().stage || "") === "play");
  show(els["ans-form"], on);
  if (!on) return;
  if (S.id !== lastAnsStep) {
    lastAnsStep = S.id;
    els.ans.value = "";
  }
}

function hudHtml(stage) {
  if (stage === "lobby") return `<span class="sv-chip">Room <b>${esc(code)}</b></span>`;
  if (stage === "play" && S) {
    const team = myTeam();
    return `<span class="sv-chip">${team ? team.toUpperCase() : "TEAM"}</span><span class="sv-chip">Bank <b>${S.bank || 0}</b></span><span class="sv-chip">X <b>${S.strikes || 0}</b></span>`;
  }
  return "";
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  let stage = gn().stage || "lobby";
  if ((stage === "play" || stage === "over") && !S) stage = "lobby";
  const html = stage === "lobby" ? renderLobby() : stage === "over" ? renderOver() : renderPlay();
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
  paintAns();
}

function bindView() {
  /* Look inside #view only. The page shell is <section id="play">, so a
     document-wide #play lookup would bind every tap in the game area. */
  const on = (id, fn) => { const el = els.view.querySelector("#" + id); if (el) el.addEventListener("click", fn); };
  on("start", () => startGame());
  on("again", () => startGame());
  on("gear", () => { sheet = "gear"; render(); });
  on("buzz", () => { buzz(30); sendMove({ k: "buzz", at: serverNow() }); });
  on("pick-play", () => sendMove({ k: "play" }));
  on("pick-pass", () => sendMove({ k: "pass" }));
  els.view.querySelectorAll("[data-who]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.getAttribute("data-who") !== uid) return;
      switchTeam(btn.getAttribute("data-team"));
    });
  });
}
function bindSheet() {
  const close = $("sheet-close");
  if (close) close.addEventListener("click", () => { sheet = ""; render(); });
  els.sheet.querySelectorAll("[data-cfg-pack]").forEach((b) => b.addEventListener("click", () => setCfg({ pack: b.getAttribute("data-cfg-pack") })));
  els.sheet.querySelectorAll("[data-cfg-rounds]").forEach((b) => b.addEventListener("click", () => setCfg({ rounds: Number(b.getAttribute("data-cfg-rounds")) })));
  els.sheet.querySelectorAll("[data-cfg-mul]").forEach((b) => b.addEventListener("click", () => setCfg({ mul: b.getAttribute("data-cfg-mul") === "1" })));
  els.sheet.querySelectorAll("[data-cfg-fm]").forEach((b) => b.addEventListener("click", () => setCfg({ fm: b.getAttribute("data-cfg-fm") === "1" })));
}

els["ans-form"].addEventListener("submit", (event) => {
  event.preventDefault();
  const v = String(els.ans.value || "").trim().slice(0, 40);
  if (!v) return;
  sendMove({ k: "ans", v });
});
els["join-form"].addEventListener("input", () => {
  els["join-submit"].disabled = !(normalizeCode(els["join-code"].value).length === 4 && cleanName(els["join-name"].value));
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
    if (await joinRoom(next, mod.hostName())) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { pump(); render(); } });
setInterval(() => { pump(); }, 400);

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
