/* Ridgefire: phone view. In the lobby the phone shows the room code and who
   is in. Once the TV starts, the phone turns into a landscape gamepad: a
   virtual stick (8 directions: run, aim up/down/diagonals, lay flat) on the
   left, Jump and Fire on the right. Input goes to the TV over WebRTC
   (link.js) with an RTDB fallback shown by a lag icon (no text). */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField } from "../../auth.js";
import { joinHost, markOnline, claimSeat } from "../hostsync.js";
import {
  ref, get, set, update, onValue, serverTimestamp, onDisconnect
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const GAME = "ridgefire";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-ridgefire";
const COLORS = ["#ff6a3d", "#36c5f0", "#9be15d", "#ffd23f"];

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-submit", "lobby", "lobby-code", "lobby-people",
  "lobby-start", "lobby-ready", "cast", "over", "over-title", "over-scores", "over-actions", "over-again", "over-lobby",
  "pad", "stick", "knob", "btn-jump", "btn-fire", "pad-up", "pad-down", "pad-left", "pad-right", "pad-slot", "pad-who", "pad-lv", "pad-lag", "pad-lives", "rotate", "qh-slot",
  "over-awards", "act-card", "act-kicker", "act-name", "act-scores", "act-award",
  "pad-home", "bar-home", "home-ask", "home-stay", "home-go"
].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let myName = "";
let link = null;
let tvState = {};
let mode = "connecting";

function setError(text) { if (els.error) els.error.textContent = text || ""; }
function show(el, on) { if (el) el.hidden = !on; }
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function cleanName(value) { return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16); }
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function isExpired(createdAt) { return typeof createdAt === "number" && createdAt < Date.now() - TWELVE_HOURS; }
function isHost() { return !!(room && room.hostId === uid); }
function gNode() { return (room && room.ridgefire && room.ridgefire.g) || {}; }
function stageNow() { return gNode().stage || "lobby"; }

const CAST = [
  { id: "ash", name: "Ash", color: "#ff6a3d", helm: 0 },
  { id: "bolt", name: "Bolt", color: "#36c5f0", helm: 1 },
  { id: "nova", name: "Nova", color: "#9be15d", helm: 2 },
  { id: "pike", name: "Pike", color: "#ffd23f", helm: 3 }
];
function castById(id) {
  for (let i = 0; i < CAST.length; i++) if (CAST[i].id === id) return CAST[i];
  return null;
}
function players() {
  const list = (room && room.players) || {};
  return Object.keys(list).filter((pid) => list[pid] && list[pid].name)
    .map((pid) => ({
      pid, name: cleanName(list[pid].name),
      joined: typeof list[pid].joined === "number" ? list[pid].joined : 0,
      off: list[pid].on === false,
      icon: typeof list[pid].icon === "string" ? list[pid].icon : ""
    }))
    .sort((a, b) => (a.joined - b.joined) || a.pid.localeCompare(b.pid));
}
function mySlot() {
  const seats = players().slice(0, 4).map((p) => p.pid);
  return seats.indexOf(uid);
}

/* modular SDK adapter for link.js */
function modDb() {
  return {
    set: (p, v) => set(ref(db, p), v),
    update: (p, v) => update(ref(db, p), v),
    remove: (p) => set(ref(db, p), null),
    on: (p, cb) => onValue(ref(db, p), (s) => cb(s.val())),
    onChild: () => () => {},
    onDisconnectRemove: (p) => { onDisconnect(ref(db, p)).remove().catch(() => {}); }
  };
}

/* ---------- join ---------- */
function savedPlayer() { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; } }
function showGate(prefCode) {
  show(els.connect, false);
  show(els.lobby, false);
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
  if (data.game !== GAME) {
    if (data.game === "lobby") {
      const hopLobby = window.HUB && window.HUB.hop && window.HUB.hop("lobby", location.href, value, name, EMULATOR);
      location.replace(hopLobby || ("../lobby/index.html?room=" + value));
      return true;
    }
    const hop = window.HUB && window.HUB.hop && window.HUB.hop(data.game, location.href, value, name, EMULATOR);
    if (hop) { location.replace(hop); return true; }
  }
  code = value;
  myName = name;
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const mine = await get(ref(db, "rooms/" + value + "/players/" + uid));
  const previous = mine.exists() ? mine.val() : null;
  const claimed = await claimSeat(value, uid, name, {
    now: typeof serverNow === "function" ? serverNow() : Date.now(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: { name, score: previous && typeof previous.score === "number" ? previous.score : 0, joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(), ...iconField() }
  });
  if (!claimed.ok && claimed.taken) { setError("That name is taken."); return false; }
  try { await joinHost(value, uid, data); } catch (e) {}
  try { markOnline(value, uid); } catch (e) {}
  try { localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name })); } catch (e) {}
  try {
    const url = new URL(location.href);
    url.searchParams.set("room", value);
    history.replaceState(null, "", url.href);
  } catch (e) {}
  document.title = name + " \u00b7 " + value;
  setError("");
  show(els.gate, false);
  startLink();
  onValue(ref(db, "rooms/" + code), (s) => {
    if (!s.exists()) { setError("The room closed."); return; }
    room = s.val() || {};
    render();
  });
  return true;
}

function startLink() {
  if (link) return;
  link = RidgeLink.phone({
    db: modDb(), code, uid,
    forceRtdb: param("force") === "rtdb",
    onEvent: (ev, m) => { if (ev === "mode") { mode = m; paintLag(); } },
    onTv: (v) => { tvState = v || {}; paintLives(); if (stageNow() === "over") paintOver(); },
    onGear: (m) => { gear = m || {}; paintLv(); },
    onAct: (m) => { showAct(m); },
    onEnd: (m) => { endPack = m || null; if (stageNow() === "over") paintOver(); },
    onHaptic: () => {}
  });
  window.__rfPhone = { link, mode: () => link.mode() };
}

/* ---------- render ---------- */
let qh = null;
function paintQuick() {
  const slotEl = els["qh-slot"];
  const on = isHost() && stageNow() === "lobby" && !room.tvId;
  if (!slotEl || (!on && slotEl.hidden)) return;
  if (!on) { slotEl.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slotEl, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
  if (qh) go(qh); else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}

let lastView = "";
let gear = {};
let endPack = null;
function paintLv() {
  const box = els["pad-lv"];
  if (!box) return;
  const lv = Math.max(1, Math.min(3, gear.l || 1));
  let h = "";
  for (let i = 0; i < 3; i++) h += `<i class="${i < lv ? "is-on" : ""}"></i>`;
  if (box.__h !== h) { box.innerHTML = h; box.__h = h; }
}
function showAct(m) {
  const card = els["act-card"];
  if (!card) return;
  if (!m || !m.name) { card.hidden = true; return; }
  els["act-kicker"].textContent = "Act " + (m.n || "");
  els["act-name"].textContent = m.name;
  const scores = m.rows || [];
  els["act-scores"].innerHTML = scores.map((r) => `<li><span>${esc(r.name)}</span><b>${r.score || 0}</b></li>`).join("");
  const award = (m.awards && m.awards[0]) || null;
  els["act-award"].textContent = award ? award.title + " · " + award.name : "";
  card.hidden = false;
}
function render() {
  show(els.connect, false);
  if (!code || !room) return;
  if (room.game && room.game !== GAME) {
    if (room.game === "lobby") {
      const hopLobby = window.HUB && window.HUB.hop && window.HUB.hop("lobby", location.href, code, myName, EMULATOR);
      location.replace(hopLobby || ("../lobby/index.html?room=" + code));
      return;
    }
    const hop = window.HUB && window.HUB.hop && window.HUB.hop(room.game, location.href, code, myName, EMULATOR);
    if (hop) { location.replace(hop); return; }
  }
  const st = stageNow();
  const playing = st === "play";
  const over = st === "over";
  document.body.classList.toggle("rf-playing", playing);
  show(els.pad, playing);
  show(els.over, over);
  show(els.lobby, !playing && !over);
  if (!playing) show(els["home-ask"], false);
  if (playing) {
    const me = players().filter((p) => p.pid === uid)[0];
    const mine = me && castById(me.icon);
    const slot = mySlot();
    const fig = mine ? soldierSvg(mine.helm, mine.color) : "";
    if (els["pad-slot"].__h !== fig) { els["pad-slot"].innerHTML = fig; els["pad-slot"].__h = fig; fitSlot(); }
    els["pad-slot"].style.background = fig ? "transparent" : (slot >= 0 ? COLORS[slot] : "#556");
    if (els["pad-who"]) els["pad-who"].textContent = mine ? mine.name : "";
    paintLag();
    paintLives();
    paintRotate();
    return;
  }
  if (over) { paintOver(); return; }
  paintQuick();
  const list = players();
  const castKey = list.map((p) => p.pid + ":" + p.icon + ":" + p.name + ":" + (p.off ? 0 : 1)).join(",");
  const key = code + "|" + castKey + "|" + (isHost() ? 1 : 0) + "|" + st;
  if (key === lastView) return;
  lastView = key;
  els["lobby-code"].textContent = code;
  paintCast(list);
  const me = list.filter((p) => p.pid === uid)[0];
  const picked = me && castById(me.icon);
  const host = isHost() && list.length >= 1;
  els.lobby.classList.toggle("is-host", host);
  show(els["lobby-start"], host);
  els["lobby-start"].textContent = "Start";
  if (els["lobby-ready"]) {
    const showReady = !(host && picked);
    els["lobby-ready"].hidden = !showReady;
    if (!picked) els["lobby-ready"].textContent = "Pick a soldier";
    else els["lobby-ready"].textContent = "Ready";
    els["lobby-ready"].classList.toggle("is-set", !!(picked && !host));
  }
}

function soldierSvg(helm, color) {
  const id = helm === 1 ? "bolt" : helm === 2 ? "nova" : helm === 3 ? "pike" : "ash";
  return window.RidgePixels.cardSvg(id, color);
}
function fitCast() {
  const figs = Array.from(document.querySelectorAll(".rf-fig"));
  const svgs = figs.map((fig) => fig.querySelector("svg")).filter(Boolean);
  if (!svgs.length || !window.RidgePixels) return;
  const maxH = Math.min.apply(null, figs.map((fig) => fig.clientHeight));
  const maxW = Math.min.apply(null, figs.map((fig) => fig.clientWidth));
  window.RidgePixels.fitGroup(svgs, Math.floor(maxH * 0.98), Math.floor(maxW * 0.96));
}
function fitSlot() {
  const svg = els["pad-slot"] && els["pad-slot"].querySelector("svg");
  if (!svg || !window.RidgePixels) return;
  const vmin = Math.min(window.innerWidth, window.innerHeight);
  const target = Math.floor(vmin * 0.22);
  window.RidgePixels.fitGroup([svg], target, Math.floor(vmin * 0.36));
}
let fitQueued = false;
function fitSoldiers() {
  fitCast();
  fitSlot();
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; fitCast(); fitSlot(); });
}
window.addEventListener("resize", fitSoldiers);
function paintCast(list) {
  const box = els.cast;
  if (!box) return;
  const taken = {};
  list.forEach((p) => { if (castById(p.icon)) taken[p.icon] = p; });
  const mine = (list.filter((p) => p.pid === uid)[0] || {}).icon || "";
  const html = CAST.map((c) => {
    const owner = taken[c.id];
    const mineOn = mine === c.id;
    const blocked = owner && owner.pid !== uid;
    const who = mineOn ? "You" : blocked ? owner.name : "Open";
    const cls = (mineOn ? "is-mine" : "") + (blocked ? " is-taken" : "");
    const label = blocked ? c.name + ", taken by " + owner.name : mineOn ? c.name + ", your soldier" : c.name + ", open";
    return `<button type="button" data-who="${c.id}" class="${cls}" style="--soldier:${c.color}" aria-pressed="${mineOn ? "true" : "false"}" aria-label="${esc(label)}" ${blocked ? "disabled" : ""}><span class="rf-fig">${soldierSvg(c.helm, c.color)}</span><span class="rf-card-name">${esc(c.name)}</span><span class="rf-card-who">${esc(who)}</span></button>`;
  }).join("");
  if (box.__h !== html) { box.innerHTML = html; box.__h = html; }
  fitSoldiers();
}
async function chooseWho(id) {
  if (!code || !uid || !castById(id)) return;
  const list = players();
  if (list.some((p) => p.pid !== uid && p.icon === id)) return;
  try { await update(ref(db, "rooms/" + code + "/players/" + uid), { icon: id }); } catch (e) {}
}
if (els.cast) {
  els.cast.addEventListener("click", (ev) => {
    const btn = ev.target.closest && ev.target.closest("button[data-who]");
    if (!btn || btn.disabled) return;
    chooseWho(btn.getAttribute("data-who"));
  });
}

function paintOver() {
  const list = players().slice(0, 4).map((p, i) => {
    const row = (room.players || {})[p.pid] || {};
    return { name: p.name, score: typeof row.score === "number" ? row.score : 0, color: i < 4 ? COLORS[i] : "#556" };
  }).sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name));
  const html = list.map((p) => `<li><i style="background:${p.color}"></i><span>${esc(p.name)}</span><b>${p.score}</b></li>`).join("");
  if (els["over-scores"].__h !== html) { els["over-scores"].innerHTML = html; els["over-scores"].__h = html; }
  const awards = (endPack && endPack.awards) || [];
  const ah = awards.map((a) => `<li><b>${esc(a.title)}</b><span>${esc(a.name)}</span></li>`).join("");
  if (els["over-awards"] && els["over-awards"].__h !== ah) { els["over-awards"].innerHTML = ah; els["over-awards"].__h = ah; }
  if (els["act-card"]) els["act-card"].hidden = true;
  const won = tvState.st === "over" && typeof tvState.lives === "number" && tvState.lives > 0;
  els["over-title"].textContent = won ? "You made it" : "Game over";
  show(els["over-actions"], isHost());
}

function paintLag() {
  els["pad-lag"].classList.toggle("is-on", mode === "rtdb");
}
function paintLives() {
  const lives = typeof tvState.lives === "number" ? tvState.lives : 4;
  const n = Math.max(0, Math.min(10, lives));
  let h = "";
  for (let i = 0; i < n; i++) h += `<i></i>`;
  if (els["pad-lives"].__h !== h) { els["pad-lives"].innerHTML = h; els["pad-lives"].__h = h; }
}
function paintRotate() {
  const portrait = window.innerHeight > window.innerWidth;
  const playing = document.body.classList.contains("rf-playing");
  /* Phones are too narrow sideways-up. An iPad fits the pad in either orientation. */
  const narrow = Math.min(window.innerWidth, window.innerHeight) < 520;
  show(els.rotate, playing && portrait && narrow);
}
window.addEventListener("resize", paintRotate);
window.addEventListener("orientationchange", () => setTimeout(paintRotate, 200));

/* ---------- controls ---------- */
const stick = { id: null, cx: 0, cy: 0, r: 1 };
function stickCenter() {
  const r = els.stick.getBoundingClientRect();
  stick.cx = r.left + r.width / 2;
  stick.cy = r.top + r.height / 2;
  stick.r = r.width / 2;
}
const aimDir = { x: 0, y: 0 };
const padDir = { x: 0, y: 0 };
function sendMove() {
  if (!link) return;
  link.stick(aimDir.x || padDir.x, aimDir.y || padDir.y);
}
function stickMove(ev) {
  const dx = (ev.clientX - stick.cx) / (stick.r * 0.7);
  const dy = (ev.clientY - stick.cy) / (stick.r * 0.7);
  const len = Math.sqrt(dx * dx + dy * dy);
  let kx = dx, ky = dy;
  if (len > 1) { kx = dx / len; ky = dy / len; }
  els.knob.style.transform = `translate(${(kx * stick.r * 0.45).toFixed(1)}px, ${(ky * stick.r * 0.45).toFixed(1)}px)`;
  if (len < 0.28) { aimDir.x = 0; aimDir.y = 0; sendMove(); return; }
  /* snap to 8 directions */
  const ang = Math.atan2(dy, dx);
  const oct = Math.round(ang / (Math.PI / 4));
  aimDir.x = Math.round(Math.cos(oct * Math.PI / 4));
  aimDir.y = Math.round(Math.sin(oct * Math.PI / 4));
  sendMove();
}
function stickEnd(ev) {
  if (stick.id !== null && ev.pointerId !== stick.id) return;
  stick.id = null;
  els.knob.style.transform = "translate(0px, 0px)";
  aimDir.x = 0;
  aimDir.y = 0;
  sendMove();
}
els.stick.addEventListener("pointerdown", (ev) => {
  if (ev.target.closest && ev.target.closest(".rf-ar")) return;
  ev.preventDefault();
  stickCenter();
  stick.id = ev.pointerId;
  try { els.stick.setPointerCapture(ev.pointerId); } catch (e) {}
  stickMove(ev);
});
els.stick.addEventListener("pointermove", (ev) => { if (stick.id === ev.pointerId) stickMove(ev); });
els.stick.addEventListener("pointerup", stickEnd);
els.stick.addEventListener("pointercancel", stickEnd);

function bindButton(el, name) {
  const down = (ev) => {
    ev.preventDefault();
    el.classList.add("is-down");
    try { el.setPointerCapture(ev.pointerId); } catch (e) {}
    if (link) link.button(name, true);
  };
  const up = (ev) => {
    if (ev) ev.preventDefault();
    if (!el.classList.contains("is-down")) return;
    el.classList.remove("is-down");
    if (link) link.button(name, false);
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
bindButton(els["btn-jump"], "j");
bindButton(els["btn-fire"], "f");

function bindDir(el, x, y) {
  const down = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    el.classList.add("is-down");
    try { el.setPointerCapture(ev.pointerId); } catch (e) {}
    if (x) padDir.x = x;
    if (y) padDir.y = y;
    sendMove();
  };
  const up = (ev) => {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
    if (!el.classList.contains("is-down")) return;
    el.classList.remove("is-down");
    if (x && padDir.x === x) padDir.x = 0;
    if (y && padDir.y === y) padDir.y = 0;
    sendMove();
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
bindDir(els["pad-up"], 0, -1);
bindDir(els["pad-down"], 0, 1);
bindDir(els["pad-left"], -1, 0);
bindDir(els["pad-right"], 1, 0);

/* iOS Safari zooms on a fast double-tap or pinch. Swallow those on the pad. */
function swallowTouch(el) {
  if (!el) return;
  const stop = (ev) => {
    /* The portrait screen sits inside the pad. Let its Back link turn a
       touch tap into the normal click. */
    if (ev.target && ev.target.closest && ev.target.closest("#rotate-back")) return;
    ev.preventDefault();
  };
  el.addEventListener("touchstart", stop, { passive: false });
  el.addEventListener("touchmove", stop, { passive: false });
}
swallowTouch(els.pad);
swallowTouch(els.stick);
["btn-jump", "btn-fire", "pad-up", "pad-down", "pad-left", "pad-right", "pad-home"].forEach((id) => swallowTouch(els[id]));
["gesturestart", "gesturechange", "gestureend"].forEach((name) => {
  document.addEventListener(name, (ev) => { ev.preventDefault(); }, { passive: false });
});
document.addEventListener("dblclick", (ev) => {
  const onPad = ev.target.closest && ev.target.closest("#pad");
  if (onPad || document.body.classList.contains("rf-playing")) ev.preventDefault();
});

/* keyboard on a laptop used as a controller (testing) */
const keyMap = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const keyState = { x: 0, y: 0 };
document.addEventListener("keydown", (ev) => {
  if (els.pad.hidden) return;
  if (keyMap[ev.key]) {
    const d = keyMap[ev.key];
    if (d[0]) keyState.x = d[0];
    if (d[1]) keyState.y = d[1];
    aimDir.x = keyState.x;
    aimDir.y = keyState.y;
    sendMove();
    ev.preventDefault();
  }
  if ((ev.key === "z" || ev.key === " ") && link && !ev.repeat) link.button("j", true);
  if (ev.key === "x" && link && !ev.repeat) link.button("f", true);
});
document.addEventListener("keyup", (ev) => {
  if (keyMap[ev.key]) {
    const d = keyMap[ev.key];
    if (d[0]) keyState.x = 0;
    if (d[1]) keyState.y = 0;
    aimDir.x = keyState.x;
    aimDir.y = keyState.y;
    sendMove();
  }
  if ((ev.key === "z" || ev.key === " ") && link) link.button("j", false);
  if (ev.key === "x" && link) link.button("f", false);
});

async function setStage(next) {
  const patch = { stage: next };
  if (next === "play") patch.start = serverTimestamp();
  await update(ref(db, "rooms/" + code + "/ridgefire/g"), patch);
}
els["lobby-start"].addEventListener("click", async () => {
  try { await setStage("play"); }
  catch (e) { setError("Only the host or the TV can start."); }
});
els["over-again"].addEventListener("click", async () => {
  try { await setStage("play"); }
  catch (e) { setError("Only the host or the TV can start."); }
});
els["over-lobby"].addEventListener("click", async () => {
  try { await setStage("lobby"); }
  catch (e) { setError("Only the host or the TV can start."); }
});

function askHome(event) {
  if (!document.body.classList.contains("rf-playing")) return;
  event.preventDefault();
  show(els["home-ask"], true);
}
els["pad-home"].addEventListener("click", askHome);
els["bar-home"].addEventListener("click", askHome);
els["home-stay"].addEventListener("click", () => show(els["home-ask"], false));
els["home-go"].addEventListener("click", () => { location.href = "../../index.html"; });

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

let qhMod = null;
async function quickHost() {
  try {
    const mod = qhMod || await import("../quickhost.js");
    qhMod = mod;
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
