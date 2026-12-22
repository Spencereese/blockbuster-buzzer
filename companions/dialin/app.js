/* Dial In phone: a shared room (TV + phones) or pass-and-play on one phone.
   Rules live in engine.js. The target stays in dialin/g/hid until reveal.
   The TV writes dialin/g/tvSeen when that step is on the screen. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField } from "../../auth.js";
import { joinHost, handOff, markLeaving } from "../hostsync.js";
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
function avOf(pid) {
  if (local) return AVATARS[local.people[pid] ? local.people[pid].av : 0];
  const row = room && room.players && room.players[pid];
  return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0];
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
  await set(mineRef, {
    name, score: previous && typeof previous.score === "number" ? previous.score : 0,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
    av: avPref, ...iconField()
  });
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
      const res = E.tick(g, serverNow(), opts);
      return res.changed ? res.g : undefined;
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

function dialOpts() {
  const viewS = seenState() || S;
  const reveal = viewS && viewS.ph === "reveal";
  const marks = [];
  if (reveal && viewS.locks) {
    Object.keys(viewS.locks).forEach((k) => {
      marks.push({ pos: viewS.locks[k], color: k === "gold" ? "#f0b429" : k === "blue" ? "#3f7fe0" : avOf(k) });
    });
  }
  const peek = !!(amGiver() && viewS && viewS.ph === "peek" && typeof viewS.target === "number");
  const show = reveal || peek;
  const guessing = !!(viewS && viewS.ph === "guess" && myKey());
  const at = show && typeof viewS.target === "number" ? viewS.target : guessing ? needle : null;
  return { needle: at, showZones: !!show, target: show ? viewS.target : null, markers: marks };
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
    return `<li class="is-${esc(r.band)}"><i style="background:${color}"></i><span>${esc(label)}</span><b>${r.pts}</b></li>`;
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
      <div class="di-row"><button type="button" class="btn btn-ghost" id="gear">Settings</button><button type="button" class="btn btn-ghost" id="pass">On this phone</button></div>`
    : `<div class="di-row"><button type="button" class="btn btn-ghost" id="pass">On this phone</button></div>`}
    <button type="button" class="btn btn-ghost di-leave" id="leave">Leave</button>`;
}

function renderPeek() {
  return `<div class="di-play">${poles(S.spec)}${stageHtml(null)}
    <div class="di-actions"><input class="di-clue-in" id="clue" maxlength="${E.CLUE_MAX}" placeholder="Type a clue, or leave blank to say it out loud" autocomplete="off" enterkeyhint="done">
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
  if (!mine) return `<div class="di-play">${poles(S.spec)}${clue || '<p class="di-wait">Waiting for guesses...</p>'}${stageHtml(null)}${revealBtn}</div>`;
  return `<div class="di-play">${poles(S.spec)}${clue}${stageHtml(null)}
    <div class="di-actions"><button type="button" class="btn btn-gold di-lock" id="lock" ${locked ? "disabled" : ""}>${locked ? "Locked" : "Lock in"}</button>${revealBtn}</div></div>`;
}
function renderReveal() {
  const clue = S.clue ? `<p class="di-clue">${esc(S.clue)}</p>` : "";
  const next = amGiver() || isHost() || local;
  return `<div class="di-play">${poles(S.spec)}${clue}${stageHtml(false)}${resultRows()}
    ${next ? '<button type="button" class="btn btn-gold di-go" id="next">Next</button>' : ""}</div>`;
}
function renderOver() {
  const rows = S && S.mode === "teams" ? E.rankedTeams(S, teamsNow()) : E.ranked(S || { o: [], sc: {} });
  const top = rows.length ? rows[0].pts : 0;
  const winners = rows.filter((r) => r.pts === top && top > 0);
  const title = winners.length > 1 ? "Tie" : winners.length === 1 ? (winners[0].p === "gold" ? "Gold" : winners[0].p === "blue" ? "Blue" : nameOf(winners[0].p)) : "Done";
  return `<p class="di-win">${esc(title)}</p>
    <ol class="di-final">${rows.map((r) => {
      const label = r.p === "gold" ? "Gold" : r.p === "blue" ? "Blue" : nameOf(r.p);
      const tied = winners.length > 1 && winners.some((w) => w.p === r.p);
      return `<li class="${winners.some((w) => w.p === r.p) ? "is-win" : ""}"><span>${esc(label)}${tied ? " · Tie" : ""}</span><b>${r.pts}</b></li>`;
    }).join("")}</ol>
    ${(local || isHost()) ? '<button type="button" class="btn btn-gold di-start" id="again">Play again</button>' : ""}`;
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
    return `<div class="di-cover"><p class="di-pass">Pass to ${esc(name)}</p><b>${esc(name)}</b>
      <button type="button" class="btn btn-gold di-go" id="uncover">I'm ${esc(name)}, show target</button></div>`;
  }
  return `<div class="di-cover"><p class="di-pass">Pass to ${esc(name)}</p><b>${esc(name)}</b><button type="button" class="btn btn-gold di-go" id="uncover">Ready</button></div>`;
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
  if (local || !slotEl) return;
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
    if (S && S.ph === "reveal") {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const stageEl = $("di-stage");
        if (stageEl) stageEl.classList.add("is-open");
      }));
    }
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
