/* Wild Halls: host and player phones.
   rooms/{CODE} with game: "halls". The game itself lives in one JSON string,
   halls/s, written only by the host phone, which runs engine.js. Everyone
   else (the TV and the other phones) just renders it.

   rooms/{CODE}/halls
     s        host: the whole game state (see engine.js)
     stage    host: mirror of s.stage (rules use it for host handoff)
     a        host: current input window; inputs must match it
     turn     host: unused since v3 (everyone tosses at once), kept null
     endsAt   host: when the current window closes (server time)
     hb       host: heartbeat (server time), every few seconds
     start    TV or host: server time Start was pressed
     cfg      TV or host: { d: cozy|standard|wild, l: 4|6, m: free|daily }
     in/{uid} that player only: { a, k, v, s, q, x } toss, vote, buy or act
     on/{uid} that player only: true while connected
     nick/{uid} that player only: { s, n, at } nickname for team slot s
     pt/{uid}   that player only: { id, sh, n } partner for the next run
     gift/{uid} that player only: { s, to, at } give a creature between halls

   On the phone (localStorage): gn-halls-partner (the favorite you carry
   between runs), gn-halls-record (your lifetime trail record), and
   gn-halls-save-v1 (the host's mid-run save). A copy also lives at
   users/{uid}/halls/save when the host is signed in.

   tvId is the TV that opened the room. hostId is the first phone in, or
   whoever taps I'm hosting in the lobby. If the host's phone disconnects or
   stops its heartbeat mid-run, the earliest-joined phone that is still here
   takes over and the run carries on from the saved state. */
import { db, auth, ensureUser, onUser, displayName, cleanName as authClean, EMULATOR, iconField, validIcon } from "../../auth.js";
import {
  ref,
  get,
  set,
  update,
  remove,
  onValue,
  onDisconnect,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const W = window.WILD_HALLS || {};
const E = window.WILD_HALLS_ENGINE || {};
const G = window.WILD_HALLS_GUIDE || {};
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-halls";
const SOUND_KEY = "gn-halls-sound";
const SOUND_VOL_KEY = "gn-halls-sound-vol";
const SOUND_LEVELS = ["Sound off", "Sound low", "Sound on", "Sound high"];
function readSoundLevel() {
  try {
    const v = localStorage.getItem(SOUND_VOL_KEY);
    if (v === "0" || v === "1" || v === "2" || v === "3") return +v;
    if (localStorage.getItem(SOUND_KEY) === "off") return 0;
  } catch (e) {}
  return 2;
}
function writeSoundLevel(n) {
  try {
    localStorage.setItem(SOUND_VOL_KEY, String(n));
    localStorage.setItem(SOUND_KEY, n === 0 ? "off" : "on");
  } catch (e) {}
}
let soundLevel = readSoundLevel();
function readSound() { return soundLevel > 0; }
const PARTNER_KEY = "gn-halls-partner";
const RECORD_KEY = "gn-halls-record";
const SAVE_KEY = "gn-halls-save-v1";
const TIPS_KEY = "gn-halls-tips";
const BIG_KEY = "gn-halls-big";
const GIFT_STAGES = ["map", "node", "shop", "event", "hallwin"];

const $ = (id) => document.getElementById(id);
const els = {};
[
  "connect", "error", "gate", "join-form", "join-code", "join-name", "join-host", "join-submit",
  "play", "qh-slot", "code-label", "room-code", "hint", "turn", "meta", "me-bar", "clock", "view", "dex", "dex-toggle",
  "guide-cue", "sound-toggle", "save-run", "leave"
].forEach((id) => { els[id] = $(id); });

let uid = "";
let role = "";
let code = "";
let myName = "";
let room = null;
let S = null;
let sRaw = "";
let unwatch = null;
let unConnected = null;
let serverOffset = 0;
let offsetKnown = false;
let offsetResolve = null;
const offsetReady = new Promise((resolve) => { offsetResolve = resolve; });
let viewKey = "";
let lastViewStage = "";
let lastViewA = -1;
let lastPhaseFocus = "";
let holdTimer = 0;
let cleanup = null;
let busy = false;
let lastHb = 0;
let staleSince = 0;
let sel = -1;
let tossItem = "";
let sent = {};
let dexOpen = false;
let guideDetail = "";
let guideHof = false;
let guideTyp = "";
let guideCaught = "";
let guideScroll = 0;
let guideGridScroll = 0;
let guidePaintKey = "";
let guideYielded = false;
let guideHist = 0;
let roomHist = false;
let guideRevealKey = "";
let soundOn = readSound();
let manage = "";
let ptSent = "";
let recorded = "";
let audio = null;
let campItem = "";
let miniCtx = null;
let buzzKey = "";
let rxAt = 0;
let moreOpen = "";
let swapOpen = false;
let menuI = 0;
let saveFlash = "";
let saveAnnounced = "";
let cloudTried = false;

/* ---------- small helpers ---------- */
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}
function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
function setError(message) { setText(els.error, message || ""); }
function cleanName(value) { return authClean(value) || "Player"; }
function rawName(value) { return authClean(value); }
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function serverNow() { return Date.now() + serverOffset; }
function isExpired(createdAt) { return typeof createdAt === "number" && createdAt < serverNow() - TWELVE_HOURS; }
function roomPath(rest) { return "rooms/" + code + (rest ? "/" + rest : ""); }
function halls() { return (room && room.halls) || {}; }
function creature(id) { return W.creature ? W.creature(id) : null; }
function typeInfo(id) { return W.typeInfo ? W.typeInfo(id) : { id, name: id, color: "#ffd24a", ink: "#1a1408" }; }
function fast() { return !!(window.__hallsFast && EMULATOR); }
function readJson(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
}
/* Haptics where the phone supports them (Android Chrome; iPhones ignore it).
   The sound toggle turns buzzing off too. */
/* Chrome blocks navigator.vibrate until the player has touched the page; only buzz after a real gesture. */
let gestured = false;
["pointerdown", "touchstart", "keydown"].forEach((k) => window.addEventListener(k, () => { gestured = true; }, { capture: true, passive: true }));
function canBuzz() {
  if (!navigator.vibrate) return false;
  const ua = navigator.userActivation;
  return ua ? !!ua.hasBeenActive : gestured;
}
function buzz(pattern) {
  if (!soundOn || !canBuzz()) return;
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
}
/* First-time coach tips, one per kind per phone. */
function tipsSeen() { return readJson(TIPS_KEY, {}) || {}; }
let pendingTimedTips = {};
let tipStage = "";
function tipTimed() {
  return !!(S && typeof S.endsAt === "number" && S.endsAt > 0);
}
function markTipsDone(kinds) {
  const seen = tipsSeen();
  let changed = false;
  Object.keys(kinds || {}).forEach((kind) => {
    if (seen[kind] !== "done") { seen[kind] = "done"; changed = true; }
  });
  if (changed) {
    try { localStorage.setItem(TIPS_KEY, JSON.stringify(seen)); } catch (e) {}
  }
}
function settleTimedTips(stage) {
  if (tipStage && tipStage !== stage) {
    markTipsDone(pendingTimedTips);
    pendingTimedTips = {};
  }
  tipStage = stage || "";
}
function hint(kind, text) {
  if ((tipsSeen()[kind] || "") === "done") return "";
  if (tipTimed()) {
    pendingTimedTips[kind] = 1;
    return `<p class="wh-hint is-passive" data-hint="${esc(kind)}"><span>${esc(text)}</span></p>`;
  }
  return `<p class="wh-hint" data-hint="${esc(kind)}"><span>${esc(text)}</span><button type="button" class="wh-hint-ok" data-do="hint:${kind}" aria-label="Dismiss hint">OK</button></p>`;
}
function coach(kind, text) { return hint(kind, text); }
function fold(id, label, inner) {
  const on = moreOpen === id;
  return `<div class="wh-fold${on ? " is-open" : ""}" data-fold="${esc(id)}"><button type="button" class="wh-fold-btn" data-do="fold:${id}" aria-expanded="${on ? "true" : "false"}">${esc(label)}</button><div class="wh-fold-body">${inner}</div></div>`;
}
function readBig() { try { return localStorage.getItem(BIG_KEY) === "on"; } catch (e) { return false; } }
function paintBig() { document.documentElement.classList.toggle("wh-big", readBig()); }
function friendlyError(e) {
  const text = String((e && (e.code || e.message)) || e || "");
  if (/permission|PERMISSION/i.test(text)) return "That didn't go through. Try again.";
  return "Something went wrong. Check your connection.";
}
function showOnly(id) { ["gate", "play"].forEach((key) => { if (els[key]) els[key].hidden = key !== id; }); }
function me() { return S && S.P ? S.P[uid] : null; }
function colorOf(pid) {
  const p = S && S.P && S.P[pid];
  const list = W.COLORS || [];
  return p && list[p.col] ? list[p.col].hex : "#f2c14a";
}
function dot(pid) { return `<span class="tdot" style="background:${colorOf(pid)}"></span>`; }
function myWild() { return S && S.stage === "catch" ? (S.sight || (S.wm && S.wm[uid]) || null) : null; }
function readPartner() { const v = readJson(PARTNER_KEY, null); return v && v.id && creature(v.id) ? v : null; }
function readRecord() { return Object.assign({ runs: 0, wins: 0, caught: 0, shimmer: 0, wan: 0, best: 0, daily: {} }, readJson(RECORD_KEY, {}) || {}); }
function saveLine(sum) {
  if (!sum) return "";
  const dname = (W.DIFFS && W.DIFFS[sum.d] && W.DIFFS[sum.d].name) || "Standard";
  const hall = "Hall " + sum.hall + " of " + sum.halls;
  const trail = sum.m === "first" ? "First Trail" : sum.m === "daily" ? "Daily" : "";
  const names = Array.isArray(sum.names) ? sum.names.join(", ") : String(sum.names || "");
  return [trail || hall, trail ? hall : "", dname, names].filter(Boolean).join(" · ");
}
function readSave() {
  const v = readJson(SAVE_KEY, null);
  if (v && v.v === 1 && v.s && v.stage && v.stage !== "lobby" && v.stage !== "victory" && v.stage !== "defeat" && saveWorthy(v)) return v;
  return null;
}
/* Playtester: Continue only for a real run in progress (a hall cleared or a few catches), never First Trail or stale saves. */
function saveWorthy(v) {
  const sum = v && v.sum;
  if (!sum || sum.m === "first") return false;
  if (typeof v.at === "number" && v.at > 0 && Date.now() - v.at > 30 * 86400000) return false;
  return (sum.win || 0) >= 1 || (sum.caught || 0) >= 3;
}
function writeSave(blob) {
  if (!blob) return false;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(blob)); } catch (e) { return false; }
  pushCloudSave(blob);
  return true;
}
function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  const u = auth.currentUser && auth.currentUser.uid;
  if (u) remove(ref(db, "users/" + u + "/halls/save")).catch(() => {});
  saveAnnounced = "";
}
function pushCloudSave(blob) {
  const u = auth.currentUser && auth.currentUser.uid;
  if (!u || !blob) return;
  const sum = blob.sum || {};
  const names = (Array.isArray(sum.names) ? sum.names.join(", ") : String(sum.names || "Party")).slice(0, 120) || "Party";
  const cloud = {
    v: 1, at: blob.at || serverNow(),
    s: typeof blob.s === "string" ? blob.s : JSON.stringify(blob.s),
    sum: {
      hall: sum.hall || 1, halls: sum.halls === 4 ? 4 : 6, win: sum.win || 0,
      d: sum.d === "cozy" || sum.d === "wild" ? sum.d : "standard",
      l: sum.l === 4 ? 4 : 6, m: sum.m === "daily" || sum.m === "first" ? sum.m : "free",
      names, log: sum.log || 0, caught: sum.caught || 0, at: blob.at || serverNow()
    }
  };
  set(ref(db, "users/" + u + "/halls/save"), cloud).catch(() => {});
}
async function pullCloudSave() {
  const u = auth.currentUser && auth.currentUser.uid;
  if (!u) return null;
  try {
    const snap = await get(ref(db, "users/" + u + "/halls/save"));
    if (!snap.exists()) return null;
    const v = snap.val();
    if (!v || v.v !== 1 || !v.s) return null;
    const s = typeof v.s === "string" ? JSON.parse(v.s) : v.s;
    if (!s || !s.stage || s.stage === "lobby") return null;
    const blob = { v: 1, at: v.at || 0, stage: s.stage, sum: v.sum || (E.saveSummary && E.saveSummary(s)) || null, s };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(blob)); } catch (e) {}
    return blob;
  } catch (e) { return null; }
}
function maybeAutosave(next) {
  if (role !== "host" || !next) return;
  if (next.stage === "victory" || next.stage === "defeat") { clearSave(); announceSave(true); return; }
  if (!E.isSaveSafe || !E.isSaveSafe(next.stage)) return;
  const blob = E.packSave(next, serverNow());
  if (!blob) return;
  writeSave(blob);
}
function announceSave(forceOff) {
  if (role !== "host" || !code) return;
  const blob = forceOff ? null : readSave();
  const on = !!blob;
  const sig = on ? ("1:" + (blob.at || 0) + ":" + ((blob.sum && blob.sum.hall) || 0)) : "0";
  if (sig === saveAnnounced) return;
  saveAnnounced = sig;
  const patch = { "halls/hasSave": on };
  if (on && blob.sum) {
    const sum = blob.sum;
    const names = (Array.isArray(sum.names) ? sum.names.join(", ") : String(sum.names || "Party")).slice(0, 120) || "Party";
    patch["halls/saveSum"] = {
      hall: sum.hall || 1, halls: sum.halls === 4 ? 4 : 6, win: sum.win || 0,
      d: sum.d === "cozy" || sum.d === "wild" ? sum.d : "standard",
      l: sum.l === 4 ? 4 : 6, m: sum.m === "daily" || sum.m === "first" ? sum.m : "free",
      names, log: sum.log || 0, caught: sum.caught || 0, at: blob.at || serverNow()
    };
  }
  update(ref(db, roomPath()), patch).catch(() => {});
}
function paintSaveBtn() {
  const btn = els["save-run"];
  if (!btn) return;
  const stage = currentStage();
  const show = role === "host" && !!S && stage !== "lobby" && stage !== "victory" && stage !== "defeat";
  btn.hidden = !show;
  setText(btn, saveFlash || "Save");
}
function maybePullCloud() {
  if (cloudTried || readSave() || role !== "host") return;
  cloudTried = true;
  pullCloudSave().then((blob) => {
    if (!blob) return;
    saveAnnounced = "";
    viewKey = "";
    announceSave();
    render();
  });
}
async function continueRun() {
  if (role !== "host") return;
  let blob = readSave();
  if (!blob) blob = await pullCloudSave();
  if (!blob) { setError("No save to continue."); return; }
  const ctx = hostCtx();
  const next = E.applySave(blob, ctx);
  if (!next) { setError("That save couldn't be loaded."); return; }
  const h = halls();
  next.sk = typeof h.start === "number" ? h.start : 0;
  next.ck = typeof h.cont === "number" ? h.cont : 0;
  sent = {};
  sel = -1;
  tossItem = "";
  await hostWrite(next);
}
function manualSave() {
  if (role !== "host" || !S) return;
  const blob = E.packSave(S, serverNow());
  if (!blob) { setError("You can save after this hall or catch."); return; }
  writeSave(blob);
  saveFlash = "Saved!";
  paintSaveBtn();
  saveAnnounced = "";
  announceSave();
  setTimeout(() => { if (saveFlash === "Saved!") { saveFlash = ""; paintSaveBtn(); } }, 1500);
  beep(700, 80);
}
function nameOf(pid) { return (S && S.P && S.P[pid] && S.P[pid].n) || (room && room.players && room.players[pid] && cleanName(room.players[pid].name)) || "Someone"; }
function myInput() { const v = (halls().in || {})[uid]; return v && S && v.a === S.a ? v : null; }

function playerRows() {
  const rows = [];
  const on = halls().on || {};
  Object.keys((room && room.players) || {}).forEach((pid) => {
    const row = room.players[pid] || {};
    rows.push({ pid, name: cleanName(row.name), emo: "", joined: typeof row.joined === "number" ? row.joined : 0, on: on[pid] !== false });
  });
  rows.sort((a, b) => (a.joined - b.joined) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return rows;
}

/* ---------- sound (tiny WebAudio blips; off switch saved on the phone) ---------- */
function beep(freq, ms, type, vol) {
  if (!soundOn) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audio) audio = new Ctx();
    if (audio.state === "suspended") audio.resume();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type || "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol || [0, 0.05, 0.1, 0.16][soundLevel] || 0.1, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + ms / 1000);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + ms / 1000 + 0.02);
  } catch (e) {}
}
function chime(ok) {
  if (ok) { beep(660, 120); setTimeout(() => beep(880, 160), 110); setTimeout(() => beep(1320, 220), 230); }
  else { beep(330, 160, "triangle"); setTimeout(() => beep(220, 240, "triangle"), 150); }
}
function paintSound() {
  setText(els["sound-toggle"], SOUND_LEVELS[soundLevel] || (soundOn ? "Sound on" : "Sound off"));
  els["sound-toggle"].setAttribute("aria-pressed", soundOn ? "true" : "false");
}

/* ---------- render pieces ---------- */
/* v5f controller icons (same set as the TV) */
const ICO = {
  sword: '<path d="M20 3h1v1l-9.5 9.5-1-1zM8.8 12.6l2.6 2.6-1.4 1.4-1-1L5 19.6 6.4 21l-2 1-2-2 1-2 1.4 1.4 4-4-1-1z" /><path d="M21 3l-10 10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  shield: '<path d="M12 2l8.5 3v6.2c0 5.2-3.6 9.1-8.5 10.8-4.9-1.7-8.5-5.6-8.5-10.8V5z"/>',
  star: '<path d="M12 1.8l3 6.6 7.2.7-5.4 4.8 1.6 7.1L12 17.3 5.6 21l1.6-7.1L1.8 9.1 9 8.4z"/>',
  heart: '<path d="M12 21.5l-1.5-1.3C5 15.4 1.8 12.4 1.8 8.6 1.8 5.5 4.3 3 7.4 3c1.8 0 3.5.8 4.6 2.2C13.1 3.8 14.8 3 16.6 3c3.1 0 5.6 2.5 5.6 5.6 0 3.8-3.2 6.8-8.7 11.6z"/>',
  clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.8"/><path d="M12 6.5V12l3.6 2.4" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
  key: '<circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="2.8"/><path d="M11.6 11.6L21 21M16.5 16.5l2.4-2.4M19 19l2.2-2.2" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
  bolt: '<path d="M13.5 1.5L3.5 14h7l-1.5 8.5L20.5 9.5h-7.2z"/>',
  ghost: '<path d="M12 2a8 8 0 0 0-8 8v12l2.7-2 2.6 2 2.7-2 2.7 2 2.6-2 2.7 2V10a8 8 0 0 0-8-8zM9 8.5a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zm6 0a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2z"/>',
  check: '<path d="M3.5 12.5l5.2 5.2L20.5 6" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>',
  target: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="12" r="3.4"/>',
  flower: '<circle cx="12" cy="5.5" r="4"/><circle cx="18.5" cy="12" r="4"/><circle cx="12" cy="18.5" r="4"/><circle cx="5.5" cy="12" r="4"/><circle cx="12" cy="12" r="3.2" fill="#ffd166"/>',
  crown: '<path d="M2.5 7l5 4.5L12 4l4.5 7.5 5-4.5-2 12.5h-15z"/>',
  team: '<circle cx="8" cy="8" r="3.8"/><circle cx="16.5" cy="8.5" r="3.3"/><path d="M1.5 20c0-4 3-6.6 6.5-6.6s6.5 2.6 6.5 6.6zM14.6 13.6c3.6-.4 7.9 1.6 7.9 6.4h-6.4"/>',
  pen: '<path d="M3 21l1.2-5L16 4.2l3.8 3.8L8 19.8zM14.5 5.7l3.8 3.8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>',
  gift: '<path d="M3 9h18v4H3zM5 13h14v8H5zM11 9h2v12h-2zM12 9c-2-4-6-5-6-2s4 2 6 2zm0 0c2-4 6-5 6-2s-4 2-6 2z"/>',
  potion: '<path d="M9 2h6v2h-1v4.2l5.2 8.3A3.6 3.6 0 0 1 16.1 22H7.9a3.6 3.6 0 0 1-3.1-5.5L10 8.2V4H9z"/>'
};
function ico(n, cls) { return `<span class="ic ic-${n}${cls ? " " + cls : ""}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICO[n] || ""}</svg></span>`; }
function heartPips(n) {
  const filled = Math.max(0, Math.min(2, n || 0));
  let html = "";
  for (let i = 0; i < 2; i++) html += `<span class="heart-pip${i < filled ? " is-on" : ""}" aria-hidden="true">${ico("heart")}</span>`;
  return html;
}
const HALL_TAG = { 1: "Thorns prick strikers", 2: "High tide · swaps type", 3: "Splits in two", 4: "Burns · grabs creatures", 5: "Drains spirit · shifts type", 6: "The raid · Crown Finale" };
function artHtml(id, opts) { return W.art ? `<span class="wh-art">${W.art(id, opts || {})}</span>` : ""; }
function typeIco(typ) {
  const t = W.TYPES[typ] || { name: typ, color: "#888" };
  return `<span class="typ-ico is-${esc(typ)}" style="background:${t.color}" aria-label="${esc(t.name)}">${W.typeIcon ? W.typeIcon(typ) : ""}</span>`;
}
function typBadge(typ) {
  const t = typeInfo(typ);
  return `<span class="typ-badge is-${esc(typ)}">${W.typeIcon ? W.typeIcon(typ) : ""}${esc(t.name)}</span>`;
}
function rarityWord(r) { return r === 2 ? "Rare" : r === 1 ? "Uncommon" : "Common"; }
function hpBar(cur, max, withNum) {
  const pct = max ? Math.max(0, Math.min(100, Math.round((cur / max) * 100))) : 0;
  return `<span class="hp${pct <= 25 ? " is-low" : ""}"><span style="width:${pct}%"></span></span>` +
    (withNum ? `<span class="hp-num">${esc(cur)} / ${esc(max)}</span>` : "");
}
function fxChips(fx) {
  const out = [];
  Object.keys(fx || {}).forEach((k) => { if (fx[k] > 0) out.push(`<span class="fx fx-${esc(k)}">${esc((E.STATUS_NAME || {})[k] || k)}</span>`); });
  return out.join("");
}
function roleChip(id) {
  const r = W.role ? W.role(id) : null;
  return r ? `<span class="role role-${esc(r.id)}" title="${esc(r.text)}">${esc(r.name)}</span>` : "";
}
function critCard(c, opts) {
  const info = creature(c.id) || { name: c.id, typ: "ember", move: { name: "", kind: "" } };
  const shown = c.nk ? `${esc(c.nk)} <small class="species">${esc(info.name)}</small>` : esc(info.name);
  const down = c.hp <= 0;
  const o = opts || {};
  const tag = o.button ? "button" : "div";
  const capd = !!c.cap;
  const attrs = o.button ? ` type="button" data-do="slot:${o.slot}"` : "";
  return `<${tag} class="crit is-${esc(info.typ)}${down ? " is-down" : ""}${capd ? " is-cap" : ""}${o.picked ? " is-picked" : ""}${o.lead ? " is-lead" : ""}${info.from ? " is-risen" : ""}"${attrs}${capd && o.button ? " disabled" : ""}>` +
    artHtml(c.id, { still: true, bloom: !!c.bl, shimmer: !!c.sh }) +
    `<span class="crit-body"><span class="crit-name">${c.pt ? '<span class="pt-star" title="Partner">P</span> ' : ""}${shown}${c.bl ? ` <span class="bloom-tag" title="Level 4">${ico("flower")}</span>` : ""}${c.sh ? ' <span class="shim-tag" title="Rare">Rare</span>' : ""}${info.from ? ' <span class="rise-tag" title="Evolved">Evo</span>' : ""}${c.loan ? ' <span class="loan-tag">Loan</span>' : ""}</span>` +
    `<span class="crit-sub">${typBadge(info.typ)} ${roleChip(c.id)} <span class="lv">Lv ${c.lv}</span> <span class="stat" title="Power">${ico("sword")}${c.pw}</span> <span class="stat" title="Speed">${ico("bolt")}${c.sp}</span></span>` +
    hpBar(c.hp, c.mx) +
    `<span class="hp-label">${capd ? "Grabbed!" : down ? "Resting" : ""}${fxChips(c.fx)}</span></span>` +
    `</${tag}>`;
}
function teamHtml(p, opts) {
  if (!p || !p.team || !p.team.length) return `<p class="fine">${ico("team")}—</p>`;
  return `<div class="roster">` + p.team.map((c, i) => critCard(c, Object.assign({ slot: i, picked: opts && opts.sel === i, button: opts && opts.pick, lead: p.lead === i }, {}))).join("") + `</div>`;
}
function bagLine(p) {
  if (!p) return "";
  const bits = [`${dot(uid)}<span class="coin-ico"></span><span class="coin">${p.c}</span>`];
  Object.keys(W.ITEMS || {}).forEach((k) => { if (p.bag && p.bag[k] > 0) bits.push(`${esc(W.ITEMS[k].name)} ×${p.bag[k]}`); });
  return bits.join(" · ");
}

/* Team care between halls: nickname, partner for next run, give away. */
function manageHtml(opts) {
  const p = me();
  if (!p || !p.team || !p.team.length) return "";
  const o = opts || {};
  const canGift = GIFT_STAGES.indexOf(S.stage) !== -1 && p.team.length > 1;
  const partner = readPartner();
  let html = `<h2 class="section-label">Your team</h2><div class="roster">`;
  p.team.forEach((c, i) => {
    const isPt = partner && partner.id === c.id && !!partner.sh === !!c.sh;
    html += `<div class="crit-wrap">` + critCard(c) + `<div class="crit-tools">` +
      `<button type="button" class="chip ico-chip" data-do="mg:nk:${i}" aria-label="Name">${ico("pen")}</button>` +
      (c.loan ? "" : `<button type="button" class="chip ico-chip${isPt ? " is-on" : ""}" data-do="mg:pt:${i}" aria-label="${isPt ? "Partner" : "Make partner"}">${ico("star")}${isPt ? "Partner" : ""}</button>`) +
      (canGift && !c.loan && !o.noGift ? `<button type="button" class="chip ico-chip" data-do="mg:gift:${i}" aria-label="Give">${ico("gift")}</button>` : "") + `</div>`;
    if (manage === "nk:" + i) {
      html += `<form class="nick-form" data-form="nick:${i}"><input class="nick-in" id="nick-in" maxlength="12" value="${esc(c.nk || "")}" placeholder="${esc((creature(c.id) || {}).name || "")}" aria-label="Nickname">` +
        `<button type="submit" class="chip is-on" aria-label="Save">${ico("check")}</button></form>`;
    }
    if (manage === "gift:" + i) {
      const mates = (S.order || []).filter((pid) => pid !== uid && S.P[pid] && S.P[pid].team.length < (W.ROSTER_MAX || 4));
      html += `<div class="gift-row">` + (mates.length ? mates.map((pid) => `<button type="button" class="chip" data-do="gift:${i}:${esc(pid)}">${dot(pid)}${esc(nameOf(pid))}</button>`).join("") : `<span class="fine">Teams full</span>`) + `</div>`;
    }
    html += `</div>`;
  });
  return html + `</div>` + (o.noPartnerNote ? "" : `<p class="fine">${ico("star")} = partner next run</p>`);
}
function recordHtml() {
  const r = readRecord();
  if (!r.runs) return "";
  return `<p class="fine record">${ico("clock")}${r.runs} · ${ico("crown")}${r.wins} · ${ico("team")}${r.caught} · best ${r.best}</p>`;
}
function modCard() {
  const m = S && S.mod && W.mod ? W.mod(S.mod) : null;
  if (!m || !m.name) return "";
  return `<div class="mod-card"><b>${S.day ? "Daily · " : ""}${esc(m.name)}</b>${m.text ? `<span>${esc(m.text)}</span>` : ""}</div>`;
}
function saveRecord() {
  if (!S || !S.P || !S.P[uid] || (S.stage !== "victory" && S.stage !== "defeat")) return;
  const key = code + ":" + S.t0;
  if (recorded === key) return;
  recorded = key;
  const r = readRecord();
  if (r.last === key) return;
  const p = S.P[uid];
  r.last = key;
  r.runs++;
  const first = S.cfg && S.cfg.m === "first";
  if (window.HubStats) window.HubStats.bump({ game: "halls", runs: 1, wins: S.stage === "victory" && !first ? 1 : 0 });
  if (window.GNAchieve) window.GNAchieve.event("halls", "done", { key: key, host: !!(room && room.hostId === uid), won: S.stage === "victory", first: !!first, caught: p.st.cat || 0, shimmer: p.st.sh || 0, diff: S.cfg && S.cfg.d, ko: p.st.ko || 0 });
  if (S.stage === "victory" && !first) r.wins++;
  r.caught += p.st.cat || 0;
  r.shimmer += p.st.sh || 0;
  try { syncJournal(); } catch (e) {}
  r.wan += p.st.wan || 0;
  if (!first) r.best = Math.max(r.best, S.win || 0);
  if (S.day) r.daily[S.day] = Math.max(r.daily[S.day] || 0, S.stage === "victory" ? 99 : S.win || 0);
  const days = Object.keys(r.daily).sort();
  while (days.length > 30) delete r.daily[days.shift()];
  try { localStorage.setItem(RECORD_KEY, JSON.stringify(r)); } catch (e) {}
  if (code && uid) set(ref(db, roomPath("halls/fresh/" + uid)), false).catch(() => {});
}
function sendPartner() {
  const pt = readPartner();
  if (!pt || !code || !uid || !room || !room.players || !room.players[uid]) return;
  const key = code + ":" + pt.id + ":" + (pt.sh ? 1 : 0) + ":" + (pt.n || "");
  if (ptSent === key) return;
  ptSent = key;
  const val = { id: pt.id, sh: !!pt.sh };
  if (pt.n) val.n = String(pt.n).slice(0, 12);
  set(ref(db, roomPath("halls/pt/" + uid)), val).catch(() => { ptSent = ""; });
}

function routeHtml() {
  if (!S || !S.map) return "";
  const out = [];
  S.map.fl.forEach((fl, i) => {
    const cls = i < S.map.f ? "done" : i === S.map.f ? "now" : "later";
    if (fl.h) {
      const h = W.hallInfo(fl.h);
      out.push(`<li class="rt-step rt-hall is-${cls}"><span class="rt-ico">${W.nodeIcon("hall")}</span><span>${fl.h}</span></li>`);
    } else {
      const chosen = fl.p >= 0 ? fl.o[fl.p] : null;
      const hasSight = fl.o.some((o) => o.k === "sight");
      out.push(`<li class="rt-step is-${cls}${hasSight && !chosen ? " has-sight" : ""}"><span class="rt-ico">${W.nodeIcon(chosen ? chosen.k : hasSight ? "sight" : "event")}</span></li>`);
    }
  });
  return `<ol class="route">${out.join("")}</ol>`;
}
function nextHall() {
  if (!S || !S.map) return null;
  for (let i = S.map.f; i < S.map.fl.length; i++) if (S.map.fl[i].h) return W.hallInfo(S.map.fl[i].h);
  return null;
}
function optLabel(o) {
  if (o.k === "patch") return "Wild swarm";
  if (o.k === "event") return "Mystery";
  return (W.NODES[o.k] || {}).name || o.k;
}
function optText(o) {
  const n = W.NODES[o.k] || {};
  if (n.risk) return n.risk + " · " + n.reward;
  return ({ grove: "Heal all", trader: "Shop", event: "?", sight: "Rare!", camp: "Mini-game", patch: "Catch" })[o.k] || n.text || "";
}
function teamWord(it) { return it.k === "howl" || (it.k === "crown" && it.act === "cheer") ? "Cheers" : it.k === "pincer" ? "Targets guarding" : it.act === "guard" ? "Guards" : "Strikers"; }
function teamCounts(it, pid, v) {
  if (!v || v.k !== "act") return false;
  if (it.k === "howl") return v.v === "cheer" || v.v === "spirit" || v.v === "scheer";
  if (it.k === "crown") return it.act === "cheer" ? v.v === "cheer" || v.v === "spirit" || v.v === "scheer" : it.act === "guard" ? v.v === "guard" || v.v === "wisp" : (v.v === "strike" || v.v === "sig" || v.v === "bloom" || v.v === "sbreak" || (v.v === "spirit" && v.q >= 35));
  if (it.k === "stampede" && v.v === "wisp") return true;
  if (it.k === "pincer") return v.v === "guard" && (pid === it.u || pid === it.u2);
  return it.act === "guard" ? v.v === "guard" : (v.v === "strike" || v.v === "sig" || v.v === "bloom");
}
function intentText(it, b) {
  if (!it) return "";
  const who = (u) => (u === uid ? "YOU" : nameOf(u));
  const tgt = it.u ? who(it.u) + (it.u2 ? " + " + who(it.u2) : "") : "";
  const hi = it.hi ? " · tide" : "";
  switch (it.k) {
    case "swipe": return `SWIPE ${tgt} · ${it.n}${hi}`;
    case "sweep": return `SWEEP all · ${it.n}${hi}`;
    case "charge": return "CHARGING · blast next!";
    case "blast": return `HUGE BLAST all · ${it.n} · GUARD!`;
    case "thorns": return `THORNS all · ${it.n} · strikers pricked`;
    case "hex": return `HEX ${tgt} · ${it.n} + ${(E.STATUS_NAME || {})[(E.STATUS_BY_TYPE || {})[it.t || (b && b.typ)]] || "curse"}`;
    case "mend": return `REGEN +${it.n} HP`;
    case "drain": return `DRAIN spirit · ${it.n} all`;
    case "ward": return `WARD UP · strike with 2+ types`;
    case "stampede": return `STAMPEDE! ${it.need}+ GUARD or ${it.n} all`;
    case "shell": return `SHELL UP! ${it.need}+ STRIKE`;
    case "howl": return `HOWL! ${it.need}+ CHEER or ${it.n} all`;
    case "pincer": return `PINCER ${tgt}! Both GUARD · ${it.n}`;
    case "crown": return `CROWN FINALE ${it.step}/3 · ${(W.CROWN[it.step - 1] || {}).name}: ${it.need}+ ${String(it.act).toUpperCase()}`;
    case "grab": return it.u === uid ? "GRAB! YOU · GUARD to escape" : `GRAB! ${tgt} · GUARD`;
    default: return "";
  }
}
function intentFull(it, b) {
  let t = intentText(it, b);
  if (it && it.nt) t += (t ? " · " : "") + (it.mir ? `turns ${typeInfo(it.nt).name}: swap!` : `turns ${typeInfo(it.nt).name}`);
  return t;
}
function bloomFor(id) {
  const info = creature(id);
  return (W.bloomOf && W.bloomOf(id)) || (info ? W.BLOOM_MOVES[info.typ] : { name: "Bloom move", text: "" });
}
function extraBars(b) {
  let h = "";
  if (b.tw && b.tw.hp > 0) h += `<div class="mech-bar is-twin"><span class="mech-name">${esc(b.tw.n)} · pop first</span>${hpBar(b.tw.hp, b.tw.mx)}</div>`;
  if (b.cap) {
    const left = Math.max(0, b.cap.need - b.cap.got);
    h += `<div class="mech-bar is-rescue${b.cap.u === uid ? " is-me" : ""}"><span class="mech-name">${ico("heart")}RESCUE ${b.cap.u === uid ? "YOURS" : esc(nameOf(b.cap.u))} · ${left} · ${ico("clock")}${b.cap.left}</span>${hpBar(b.cap.got, b.cap.need)}</div>`;
  }
  return h;
}
/* v8: Stagger pips and the shared Team Burst gauge, one compact row. */
function v8cfg() { return E.v8 ? E.v8() : (W.V8 || E.V8D || {}); }
function comboBonusPct() {
  if (E.comboBonusPct) return E.comboBonusPct();
  return Math.round(((v8cfg().combo) || 0.3) * 100);
}
function staggerBonusPct() {
  if (E.staggerBonusPct) return E.staggerBonusPct();
  return Math.round((((v8cfg().stg) || 1.5) - 1) * 100);
}
function burstGain(k, fallback) {
  if (E.burstGain) return E.burstGain(k, fallback);
  const g = v8cfg().gain || {};
  return typeof g[k] === "number" ? g[k] : fallback;
}
function v8Row(b) {
  if (!b || !b.gm) return "";
  let gp = "";
  for (let i = 0; i < b.gm; i++) gp += `<i class="gp${i < (b.gd || 0) && !b.sw ? " on" : ""}"></i>`;
  const tb = Math.max(0, Math.min(100, Math.round(S.tb || 0)));
  return `<p class="v8-row"><span class="v8-guard${b.sw ? " is-broken" : ""}">${ico("shield")}${b.sw ? `STAGGERED +${staggerBonusPct()}% DMG` : gp}</span>` +
    `<span class="v8-tb${tb >= 100 ? " is-ready" : ""}"><b>TEAM BURST</b><span class="v8-tb-bar"><span style="width:${tb}%"></span></span>${tb >= 100 ? "READY" : tb + "%"}</span></p>`;
}
function comboBadge(typ, kind) {
  const n = E.comboPreview ? E.comboPreview(S, uid, typ, kind) : "";
  return n ? `<span class="combo-badge" title="${esc(n)}">COMBO</span>` : "";
}
/* v8.2: the team plan as everyone picks (who's striking with what, which combos are lit). */
function livePlan() { return S && E.comboPlan ? E.comboPlan(S, halls().in || {}) : null; }
function comboWord(n) { return String(n || "").replace(/!$/, ""); }
function liveCombo(plan) {
  const n = plan && plan.ready[uid];
  if (!n) return null;
  const c = plan.combos.find((x) => !x.lk && x.n === n && (x.a === uid || x.b === uid));
  const mate = c ? (c.a === uid ? c.b : c.a) : "";
  return { n, mate: mate && mate !== uid ? mate : "", bonus: plan.bonus || comboBonusPct() };
}
function spiritTarget(plan) {
  let best = "", bestPw = -1, bestStrike = false;
  (S.order || []).forEach((pid) => {
    const p = S.P[pid];
    if (pid === uid || !p || !(E.living && E.living(p.team).length)) return;
    const pk = plan && plan.picks[pid];
    const strike = !!(pk && pk.k === "strike");
    const lc = p.team[pk && typeof pk.s === "number" ? pk.s : p.lead] || p.team[0];
    const pw = (lc && lc.pw) || 0;
    if (!best || (strike && !bestStrike) || (strike === bestStrike && pw > bestPw)) { best = pid; bestPw = pw; bestStrike = strike; }
  });
  return best;
}
/* Playtester: only name the defences this player can actually use right now. */
function bigHitTip() {
  const p = me();
  const opts = ["Guard"];
  if (p && (p.team || []).filter((t) => t && t.hp > 0 && !t.cap).length > 1) opts.push("Swap");
  if (p && p.bag && p.bag.tonic > 0) opts.push("Heal");
  return opts.length === 1 ? opts[0] : opts.slice(0, -1).join(", ") + " or " + opts[opts.length - 1];
}
function keeperCard() {
  const b = S.boss;
  if (!b) return "";
  const hall = W.hallInfo(b.n);
  const it = b.intent;
  const aimed = it && (it.u === uid || it.u2 === uid);
  const phases = (hall.ph || []).length + 1;
  let pips = "";
  for (let i = 0; i < phases; i++) pips += `<span class="pip${i <= b.ph ? " on" : ""}"></span>`;
  return `<div class="boss-card is-${esc(b.typ)}">` +
    `<div class="boss-top">${W.keeperArt ? `<span class="wh-art boss-art">${W.keeperArt(b.n, b.typ, { still: true })}</span>` : ""}` +
    `<span class="boss-id"><span class="crit-name">${esc(b.name)}</span>${typBadge(b.typ)} <span class="pips">${pips}</span>` +
    hpBar(b.hp, b.mx, true) + `<span class="hp-label">${fxChips(b.fx)}</span></span></div>` +
    (it && S.stage === "battle" ? `<p class="intent${aimed ? " is-me" : ""}${it.k === "blast" || it.k === "charge" || it.k === "ward" || it.k === "grab" || it.need || it.mir ? " is-big" : ""}${it.need ? " is-team" : ""}${it.k === "crown" ? " is-crown" : ""}"><b class="intent-next">NEXT: ${esc(E.intentName ? E.intentName(it, b) : "")}</b> · ${esc(intentFull(it, b))}${it.p2 ? " · PHASE 2" : ""}</p>` +
      (E.bigIntent && E.bigIntent(it) && !it.need ? `<p class="warn-line" id="boss-warn">Big hit coming · ${esc(bigHitTip())}</p>` : "") +
      (it.need ? `<p class="team-count">${ico(it.k === "howl" || it.act === "cheer" ? "star" : it.act === "guard" || it.k === "pincer" ? "shield" : "sword")}<b id="teamcount">0</b> / ${it.need}</p>` + (it.tut ? `<p class="tut">Practice: ${ico("shield")}${ico("shield")} 2 Guard!</p>` : "") : "") : "") +
    extraBars(b) + v8Row(b) + `<p class="spirit">${ico("star")}${[0, 1, 2, 3, 4, 5].map((j) => `<i class="sp${j < (S.spirit || 0) ? " on" : ""}"></i>`).join("")}</p></div>`;
}

/* v5g: types are open; the room learns matchups by hitting. S.mu["ember>bramble"] = 1 / 0 / -1. */
function known(atk, def) { const m = S && S.mu; const k = atk + ">" + def; return m && Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }
function chartHtml() {
  const b = S && S.boss;
  if (!b) return "";
  const cells = (W.TYPE_ORDER || []).map((ty) => {
    const k = known(ty, b.typ);
    return `<span class="mu-cell${k === 1 ? " is-strong" : k === -1 ? " is-weak" : k === 0 ? " is-even" : " is-unknown"}" title="${esc(W.TYPES[ty].name)}">${typeIco(ty)}<i>${k === 1 ? "CRIT" : k === -1 ? "RESIST" : k === 0 ? "EVEN" : "?"}</i></span>`;
  }).join("");
  return `<p class="mu-row">${ico("sword")}<span class="mu-vs">vs</span>${typeIco(b.typ)}${cells}</p>`;
}
function revealMs() { return (S && S.rv) || 2600; }
function revealPending() { return !!(S && S.stage === "result" && S.slow && typeof S.rt === "number" && serverNow() < S.rt + revealMs()); }

/* ---------- views ---------- */
function cfgSummary(d, l, m) {
  const dn = (W.DIFFS[d] && W.DIFFS[d].name) || d;
  const ln = l === 4 ? "Quick" : "Full";
  const mn = m === "daily" ? "Daily" : m === "first" ? "First Trail" : "Fresh";
  return esc(dn) + " · " + ln + " · " + mn;
}
function cfgPanel(isHost, d, l, m, dm) {
  const ft = m === "first";
  return `<div class="wh-cfg${ft ? " is-first" : ""}"><p class="section-label">Difficulty${ft ? " · set by First Trail" : ""}</p><div class="seg">` +
    ["cozy", "standard", "wild"].map((k) => `<button type="button" class="seg-btn${d === k && !ft ? " is-on" : ""}" data-do="cfgd:${k}"${isHost ? "" : " disabled"}>${esc(W.DIFFS[k].name)}</button>`).join("") +
    `</div><p class="section-label">Length</p><div class="seg">` +
    `<button type="button" class="seg-btn${l === 4 && !ft ? " is-on" : ""}" data-do="cfgl:4"${isHost ? "" : " disabled"}>Quick ~12m</button>` +
    `<button type="button" class="seg-btn${l === 6 && !ft ? " is-on" : ""}" data-do="cfgl:6"${isHost ? "" : " disabled"}>Full ~22m</button></div>` +
    `<p class="section-label">Trail</p><div class="seg">` +
    `<button type="button" class="seg-btn${m === "free" ? " is-on" : ""}" data-do="cfgm:free"${isHost ? "" : " disabled"}>Fresh</button>` +
    `<button type="button" class="seg-btn${m === "daily" ? " is-on" : ""}" data-do="cfgm:daily"${isHost ? "" : " disabled"}>Daily</button>` +
    `<button type="button" class="seg-btn${m === "first" ? " is-on" : ""}" data-do="cfgm:first"${isHost ? "" : " disabled"}>First ~6m</button></div>` +
    (m === "first" ? `<p class="fine">First Trail: 1 hall, about 6 minutes. Pick a difficulty or length to play a full run instead.</p>` : m === "daily" && dm ? `<p class="fine">Today: ${esc(dm.name)}</p>` : "") + `</div>`;
}
function menuBeep(kind) {
  try { if (window.HallsAudio && HallsAudio.sfx) HallsAudio.sfx(kind === "ok" ? "ok" : "menu"); } catch (e) {}
  if (kind === "ok") beep(784, 70); else beep(523, 45);
}
function writeMenu(i) {
  if (role !== "host" || !code) return;
  menuI = i;
  set(ref(db, roomPath("halls/menu")), { i, at: serverTimestamp() }).catch(() => {});
}
function lobbyItems(save) {
  const items = ["start"];
  if (save) items.push("continue");
  items.push("settings");
  return items;
}
let lastModeApplied = "";
function maybeApplyLastMode() {
  if (role !== "host" || currentStage() !== "lobby" || !code) return;
  const T = window.HallsTitle;
  const saved = T && T.readMode && T.readMode();
  if (!saved || !saved.cfg) return;
  if (lastModeApplied === code) return;
  const cur = T.modeOf && T.modeOf(halls().cfg || {});
  if (cur && cur.id === saved.id) { lastModeApplied = code; return; }
  lastModeApplied = code;
  set(ref(db, roomPath("halls/cfg")), { d: saved.cfg.d, l: saved.cfg.l, m: saved.cfg.m }).catch(() => {});
}
function applyMode(id) {
  const T = window.HallsTitle;
  const modes = T && T.MODES ? T.MODES : [];
  const m = modes.find ? modes.find((x) => x.id === id) : null;
  let hit = m;
  if (!hit) for (let i = 0; i < modes.length; i++) if (modes[i].id === id) hit = modes[i];
  if (!hit || role !== "host") return;
  lastModeApplied = code;
  if (T && T.writeMode) T.writeMode(id);
  const cfg = Object.assign({ d: "standard", l: 6 }, halls().cfg || {}, hit.cfg);
  set(ref(db, roomPath("halls/cfg")), { d: cfg.d, l: cfg.l, m: cfg.m }).catch((e) => setError(friendlyError(e)));
  moreOpen = "";
  menuBeep("ok");
  viewKey = "";
  render();
}
function modesPanelHtml(cfg) {
  const T = window.HallsTitle;
  const modes = T && T.MODES ? T.MODES : [];
  const cur = T && T.modeOf ? T.modeOf(cfg) : null;
  let html = `<div class="wh-modes-panel" id="modes-panel"><p class="wh-opts-k">Modes</p>`;
  modes.forEach((m) => {
    html += `<button type="button" class="wh-mode-card${cur && cur.id === m.id ? " is-on" : ""}" data-do="mode:${m.id}" id="mode-${m.id}">` +
      (T && T.modeIcon ? T.modeIcon(m.id) : "") +
      `<span class="wh-mode-copy"><span class="wh-mode-name">${esc(m.name)}</span>` +
      `<span class="wh-mode-blurb">${esc(m.blurb)}</span>` +
      `<span class="wh-mode-pips">${T && T.pips ? T.pips(m.diff) : ""}Difficulty · ${T && T.pips ? T.pips(m.len) : ""}Length · ~${m.mins}m</span></span></button>`;
  });
  html += `</div>`;
  return html;
}
function titleInfoHtml(save) {
  const T = window.HallsTitle;
  const rec = readRecord();
  let best = "";
  if (rec && rec.runs) {
    const bits = [];
    if (rec.wins) bits.push(rec.wins + (rec.wins === 1 ? " win" : " wins"));
    if (rec.best) bits.push("Best hall " + rec.best);
    if (rec.caught) bits.push(rec.caught + " caught");
    best = bits.join(" · ");
  }
  const tip = T && T.tipHtml ? T.tipHtml(Date.now()) : "";
  const ver = T && T.verHtml ? T.verHtml() : "";
  let html = `<div class="wh-title-info">` + tip;
  if (save && save.sum) html += `<p class="wh-title-best">${esc(saveLine(save.sum))}</p>`;
  else if (best) html += `<p class="wh-title-best">${esc(best)}</p>`;
  html += ver + `</div>`;
  return html;
}
function lobbyView() {
  const isHost = role === "host";
  const h = halls();
  const cfg = h.cfg || {};
  const d = cfg.d || "standard";
  const l = cfg.l === 4 ? 4 : 6;
  const m = cfg.m === "daily" ? "daily" : cfg.m === "first" ? "first" : "free";
  const players = playerRows();
  const dm = E.dailyMod && W.mod ? W.mod(E.dailyMod(serverNow())) : null;
  const save = isHost ? readSave() : null;
  const items = lobbyItems(save);
  if (menuI >= items.length) menuI = 0;
  if (h.menu && typeof h.menu.i === "number" && h.menu.i >= 0 && h.menu.i < items.length) menuI = h.menu.i;
  const T = window.HallsTitle;
  const logo = T ? T.logoHtml() : `<h1 class="wh-logo-wild">WILD HALLS</h1>`;
  const scene = T ? T.sceneHtml() : "";
  const people = `<ul class="wh-title-people">` + (players.map((row) => `<li>${esc(row.name)}${row.pid === room.hostId ? " " + ico("crown") : ""}</li>`).join("") || "<li>—</li>") + `</ul>`;
  const settingsOpen = moreOpen === "opts" || moreOpen === "modes" || moreOpen === "settings";
  let html = `<div class="wh-title${settingsOpen ? " is-opts" : ""}" id="wh-title">` + scene + logo;
  if (isHost) {
    const on = (id) => items[menuI] === id ? " is-on" : "";
    html += `<nav class="wh-title-menu" id="title-menu">`;
    const Tlab = window.HallsTitle && HallsTitle.modeLabel ? HallsTitle.modeLabel({ d, l, m }) : "";
    html += `<button type="button" class="wh-title-item btn-hero lobby-play${on("start")}" data-do="start" id="start">Play</button>`;
    html += `<p class="wh-mode-now" id="mode-now">${esc(Tlab)}</p>`;
    if (save) {
      html += `<button type="button" class="wh-title-item${on("continue")}" data-do="continue" id="continue">Continue</button>`;
      html += `<p class="wh-cont-sum">${esc(saveLine(save.sum))}</p>`;
    }
    html += `<button type="button" class="wh-title-item lobby-settings${on("settings")}" data-do="settings" id="opts">Settings</button>`;
    html += `<button type="button" class="wh-title-item is-sr" data-do="modes" id="modes" hidden>Modes</button>`;
    html += `</nav>`;
    if (m === "daily" && dm) html += `<p class="wh-title-note">Today: ${esc(dm.name)}</p>`;
    html += titleInfoHtml(save);
    html += `<div class="wh-opts-panel${settingsOpen ? "" : " is-shut"}" id="opts-panel">`;
    html += `<p class="wh-opts-k">Settings</p>`;
    html += modesPanelHtml({ d, l, m });
    html += cfgPanel(true, d, l, m, dm);
    html += `<button type="button" class="wh-title-item" data-do="opts-back" id="opts-back">Back</button></div>`;
  } else {
    html += `<p class="wh-wait-title">Waiting for host</p>`;
    html += people;
    html += titleInfoHtml(null);
    html += `<button type="button" class="btn btn-ghost t-claim" data-do="claim" id="claim-host">I'm hosting</button>`;
  }
  html += `</div>`;
  if (isHost) html += people;
  const feat = featuredHtml();
  if (feat) html += feat;
  const extras = [];
  const pt = readPartner();
  if (pt) {
    const pi = creature(pt.id);
    extras.push(`<div class="partner-card">${artHtml(pt.id, { still: true, shimmer: !!pt.sh })}<span><b>${ico("star")}${esc(pt.n || pi.name)}</b></span>` +
      `<button type="button" class="chip" data-do="ptclear" aria-label="Leave home">Leave</button></div>`);
  }
  extras.push(recordHtml() + bigToggle());
  html += fold("more", "More", extras.join(""));
  return html;
}

function featuredHtml() {
  const f = W.featured ? W.featured(serverNow()) : null;
  if (!f) return "";
  return `<div class="partner-card feat-card">${artHtml(f.id, { still: true })}<span><b>Featured: ${esc(f.name)}</b></span></div>`;
}
function bigToggle() {
  return `<button type="button" class="chip big-toggle" data-do="big">${readBig() ? "Normal text" : "Bigger text"}</button>`;
}
function goalsHtml(goals) {
  if (!goals || !goals.length) return "";
  return `<div class="goals">` + goals.map((g) => `<p class="goal${g.done ? " is-done" : ""}">${g.done ? ico("check") : ico("target")} ${esc(g.txt)}</p>`).join("") + `</div>`;
}
function wildHero(w, opts) {
  const info = creature(w.id) || { name: "?", typ: "ember", rarity: 0, blurb: "" };
  const o = opts || {};
  return `<div class="crit-hero is-${esc(info.typ)}${w.sh ? " is-shimmer" : ""}${info.rarity >= 3 ? " is-wanderer" : ""}">` + artHtml(w.id, { shimmer: !!w.sh }) +
    `<span class="crit-name">${esc(info.name)}</span>${typBadge(info.typ)}${info.rarity ? ` <span class="rar r${info.rarity}">${info.rarity >= 3 ? "Legendary" : info.rarity >= 2 ? "Rare" : "Uncommon"}</span>` : ""}` +
    (w.sh ? ` <span class="shim-tag" title="Rare">Rare</span>` : "") + `<span class="lv">Lv ${w.lv || 1}</span>` + `</div>`;
}
function catchView() {
  const w = myWild();
  const p = me();
  if (!w) return lateJoin("You're in next round. Cheer the team on the TV!") + teamHtml(p);
  const ek = (S.sight && S.sight.k) || (w.g === "shy" || w.g === "net" ? w.g : "");
  const enc = ek ? (W.ENCOUNTERS || {})[ek] : null;
  const how = enc && !(sent["toss:" + S.a] || myInput()) ? howCard(ek) : "";
  const CATCH_HINT = { meter: "Stop it in the gold, then throw.", rhythm: "Tap on the beat to throw.", aim: "Tap to lock each line on the creature.", net: "Hold to fill the net.", shy: "Stay still, then throw on NOW!" };
  const cg = (w && w.g) || "meter";
  let html = how ? "" : hint("catch-" + cg, CATCH_HINT[cg] || CATCH_HINT.meter);
  const vic = S.cr && S.cr.why === "victory";
  const nk = vic && S.cr.nk ? W.hallInfo(S.cr.nk) : null;
  if (enc) html += `<p class="sight-banner is-${esc(ek)}">${esc(enc.name)}</p>` + (how || "");
  else if (S.sight) html += `<p class="sight-banner">${vic && S.feat === w.id ? "FEATURED!" : (creature(w.id) || {}).rarity >= 3 ? "LEGENDARY!" : "RARE SIGHTING!"}</p><p class="fine">${ico("team")}Best throw wins</p>`;
  else if (vic) html += `<p class="sight-banner is-free">FREED!</p>${nk ? `<p class="fine">${ico("sword")}${esc(nk.keeper)}</p>` : ""}`;
  const hero = enc ? `<div class="hero-small">${wildHero(w, { blurb: false })}</div>` : wildHero(w, { blurb: !S.sight });
  if (sent["toss:" + S.a] || myInput()) {
    return html + hero + `<p class="h-line locked">${ico("check")}Thrown! Waiting for everyone</p><p class="fine" id="ready"></p>`;
  }
  if (!enc) html += hero;
  const bag = (p && p.bag) || {};
  const lureBtns = ["berry", "gilded"].map((k) => `<button type="button" class="chip${tossItem === k ? " is-on" : ""}" data-do="titem:${k}"${bag[k] > 0 ? "" : " disabled"}><span class="tv-lan-mini${k === "gilded" ? " is-gold" : ""}"></span>${k === "berry" ? "Berry" : "Gold lure"} ×${bag[k] || 0}</button>`).join("");
  html += fold("lure", tossItem ? (tossItem === "gilded" ? "Gold lure on" : "Berry on") : "Use a lure", `<div class="items">${lureBtns}</div>`);
  html += `<div class="mini" id="mini"></div><p class="fine" id="ready"></p>`;
  if (enc) html += hero;
  return html;
}
/* v5d onboarding: the first time a phone meets each catch game, a short 3-step card. */
const HOW = {
  net: ["HOLD the net", "Don't let go", "50%+ = catch"],
  shy: ["Hands OFF", "Wait for NOW", "Tap once"],
  pair: ["Throw as usual", "Top 2 catch", "Both must land"]
};
function howCard(kind) {
  const steps = HOW[kind];
  if (!steps) return "";
  const seen = tipsSeen();
  const here = code + ":" + (S ? S.a : 0);
  const k = "how-" + kind;
  if (seen[k] && seen[k] !== here) return "";
  seen[k] = here;
  try { localStorage.setItem(TIPS_KEY, JSON.stringify(seen)); } catch (e) {}
  return `<div class="how-card is-${esc(kind)}"><ol class="how-steps">` +
    steps.map((t, i) => `<li><span class="how-n">${i + 1}</span><span class="how-ico how-ico-${esc(kind)}-${i + 1}" aria-hidden="true"></span><span class="how-t">${esc(t)}</span></li>`).join("") + `</ol></div>`;
}
function gameName(g) { return g === "rhythm" ? "rhythm throw" : g === "aim" ? "aimed throw" : "timing throw"; }

/* v5e: the thrower's phone counts the same three wobble beats as the TV (server-timed off S.rt) */
function holdBeat() { return Math.max(150, Math.round(revealMs() / 3.4)); }
function holdOff() { return Math.max(0, serverNow() - (S.rt || serverNow())); }
function holdBuzz() {
  const r = S.sres || (S.res && S.res[uid]);
  const mine = S.sres ? S.sres.u === uid || (S.sres.as || []).indexOf(uid) !== -1 : !!r;
  if (!mine) return;
  for (let k = 0; k < 3; k++) {
    const d = S.rt + k * holdBeat() + Math.round(holdBeat() * 0.25) - serverNow();
    if (d > -80) setTimeout(() => { if (revealPending()) buzz([18 + k * 8]); }, Math.max(0, d));
  }
}
function suspenseView() {
  holdBuzz();
  const r = S.sres || (S.res && S.res[uid]) || null;
  const id = r ? r.id : "";
  const info = creature(id) || { name: "It", typ: "ember" };
  return `<div class="crit-hero is-${esc(info.typ)} is-wobble">` + (id ? artHtml(id, { shimmer: !!r.sh, still: true }) : "") +
    `<span class="charm-wobble" aria-hidden="true"></span><span class="crit-name">${esc(info.name)}</span></div>` +
    `<p class="knots" aria-hidden="true">${[0, 1, 2].map((k) => `<i style="animation-delay:${k * holdBeat() - holdOff()}ms;animation-duration:${holdBeat() * 3}ms"></i>`).join("")}</p>` +
    `<p class="h-line big">Catching...</p>`;
}
function resultView() {
  if (revealPending()) return suspenseView();
  if (S.sres) {
    const r = S.sres;
    const info = creature(r.id) || { name: "It", typ: "ember" };
    let html = `<div class="crit-hero is-${esc(info.typ)} ${r.ok ? "is-caught" : "is-miss"}${info.rarity >= 3 ? " is-wanderer" : ""}">` + artHtml(r.id, { shimmer: !!r.sh }) +
      `<span class="crit-name">${esc(info.name)}</span>${typBadge(info.typ)}</div>`;
    const mine = r.u === uid, helped = (r.as || []).indexOf(uid) !== -1;
    if (r.k === "net" || r.k === "pair") {
      const gotMe = (r.got || []).indexOf(uid) !== -1;
      html += `<p class="h-line big">${gotMe ? ico("check") + "You got one!" : esc(r.j)}</p>`;
      if (r.k === "net") html += `<p class="fine">${ico("team")}${(r.as || []).length}/${r.n} · ${r.ch}%</p>`;
      else if (r.u2) html += `<p class="fine">pair ${esc(nameOf(r.u))} + ${esc(nameOf(r.u2))} · ${r.ch}%</p>`;
      return html;
    }
    if (r.k === "shy" && (r.sp || []).indexOf(uid) !== -1) html += `<p class="h-line">Too soon!</p>`;
    html += `<p class="h-line big">${r.ok ? ico("check") + (mine ? "You caught it!" : esc(nameOf(r.u)) + " caught it!") : esc(r.j)}</p>`;
    if (helped) html += `<p class="h-line">${ico("team")}Assist! ${r.ok ? "+2c" : "+1c"}</p>`;
    if (r.n) html += `<p class="fine">${ico("target")}${r.q} · ${r.ch}%</p>`;
    return html;
  }
  const res = S.res || {};
  const r = res[uid];
  let html = "";
  if (r) {
    const info = creature(r.id) || { name: "It", typ: "ember" };
    const line = r.ok ? "Caught!" : r.miss ? "Time's up!" : "So close!";
    html += `<div class="crit-hero is-${esc(info.typ)} ${r.ok ? "is-caught" : "is-miss"}">` + artHtml(r.id, { shimmer: !!r.sh }) +
      `<span class="crit-name">${esc(info.name)}</span>${typBadge(info.typ)}</div>` +
      `<p class="h-line big">${r.ok ? ico("check") : ""}${esc(line)}</p>` + (r.rb ? `<p class="h-line">${ico("star")}${esc(nameOf(r.rb))} helped!</p>` : "") +
      (!r.miss ? `<p class="fine">${ico("target")}${r.q}${r.x ? " · " + esc(W.ITEMS[r.x].name) : ""}</p>` : "");
  }
  const others = Object.keys(res).filter((pid) => pid !== uid);
  if (others.length) {
    html += `<ul class="res-list">` + others.map((pid) => {
      const o = res[pid], ci = creature(o.id) || { name: "?" };
      return `<li class="${o.ok ? "ok" : "no"}">${dot(pid)}<b>${esc(nameOf(pid))}</b> ${o.ok ? "caught" : "missed"}${o.sh ? " rare" : ""}</li>`;
    }).join("") + `</ul>`;
  }
  return html;
}

function mapView() {
  const fl = S.map.fl[S.map.f];
  const mine = myInput();
  const nh = nextHall();
  let html = routeHtml();
  html += `<p class="h-line">${ico("check")}Pick a stop${nh ? ` <span class="fine">then ${esc(nh.name)}</span>` : ""}</p><div class="opts trail-opts">`;
  fl.o.forEach((o, i) => {
    const on = mine && mine.k === "vote" && mine.v === String(i);
    html += `<button type="button" class="opt trail-stop is-${esc(o.k)}${on ? " is-on" : ""}${o.k === "sight" || o.k === "hunt" ? " is-sight" : ""}" data-do="vote:${i}"><span class="opt-ico">${W.nodeIcon(o.k)}</span>` +
      `<span class="opt-body"><b>${esc(optLabel(o))}</b>${o.k === "patch" ? typBadge(o.t) : `<span>${esc(optText(o))}</span>`}<small>${esc((W.NODES[o.k] || {}).text || "")}</small></span><span class="opt-n" data-votes="${i}"></span></button>`;
  });
  return html + `</div>` + hint("map", "Pick the next stop.") + fold("team", "Your team", manageHtml());
}
function shopView() {
  const p = me();
  const mine = myInput();
  let html = `<p class="h-line"><span class="coin-ico"></span><b>${p ? p.c : 0}</b> · pick one</p><div class="opts">`;
  (S.node.items || []).forEach((k) => {
    const it = W.ITEMS[k];
    const cost = E.price ? E.price(S, k) : it.price;
    const can = p && p.c >= cost;
    const on = mine && mine.v === k;
    html += `<button type="button" class="opt${on ? " is-on" : ""}" data-do="buy:${k}"${can && !mine ? "" : " disabled"}><span class="opt-body"><b>${esc(it.name)} · ${cost} coin${cost === 1 ? "" : "s"}</b><span>${esc(it.text)}</span></span></button>`;
  });
  html += `<button type="button" class="opt${mine && mine.v === "skip" ? " is-on" : ""}" data-do="buy:skip"${mine ? " disabled" : ""}><span class="opt-body"><b>Skip</b></span></button>`;
  return html + `</div>` + (mine ? `<p class="fine locked">${ico("check")}Locked in: ${mine.v === "skip" ? "Skip" : esc((W.ITEMS[mine.v] || {}).name || "Done")}</p>` : hint("shop", "Buy something, or skip.")) + fold("team", "Your team", manageHtml());
}
function eventView() {
  const ev = (W.EVENTS || []).find((e) => e.id === S.node.e) || { title: "Something odd", text: "", opts: ["Yes", "No"] };
  const mine = myInput();
  let html = `<div class="event-card">${W.nodeIcon("event")}<h2>${esc(ev.title)}</h2><p>${esc(ev.text)}</p>${(S.order || []).length > 1 && ev.id !== "tracks" ? `<p class="fine">${ico("team")}All agree: +1c each</p>` : ""}</div><div class="opts">`;
  ev.opts.forEach((o, i) => {
    const on = mine && mine.v === String(i);
    html += `<button type="button" class="opt${on ? " is-on" : ""}" data-do="vote:${i}"><span class="opt-body"><b>${esc(o)}</b></span><span class="opt-n" data-votes="${i}"></span></button>`;
  });
  return html + `</div>` + (mine ? `<p class="fine locked">${ico("check")}Locked in</p>` : hint("event", "Pick one."));
}
function campResHtml() {
  const r = S.cres;
  if (!r) return "";
  const medal = ["1st", "2nd", "3rd"];
  const rows = r.rows || [];
  const topQ = rows.length ? rows[0].q : -1;
  const tieTop = rows.filter((row) => row.q === topQ).length > 1;
  return `<ol class="podium">` + rows.map((row, i) => {
    const place = tieTop && row.q === topQ ? "Tied 1st" : (i < 3 && rows.length > 1 ? medal[i] : "");
    return `<li class="${row.u === uid ? "is-me" : ""}">${dot(row.u)}<b>${esc(nameOf(row.u))}</b> ${esc(row.q)}` +
      `<small>${place ? place + " · " : ""}${row.pr === "gilded" ? "Gold lure + 2 coins" : row.pr === "berry" ? "Berry + 1 coin" : "+1 coin"} · XP for the team</small></li>`;
  }).join("") + `</ol>`;
}
function nodeView() {
  const n = S.node || {};
  if (n.k === "camp") return `<div class="event-card camp-card">${W.nodeIcon ? W.nodeIcon("camp") : ""}<h2>Camp Game results</h2>${(n.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}</div>` + campResHtml() + fold("team", "Your team", manageHtml());
  const title = n.k === "grove" ? "Rest grove" : n.k === "trader" ? "Trader" : n.k === "event" ? "Mystery" : n.k === "sight" ? "Rare sighting" : n.k === "hunt" ? "Rare Hunt" : n.k === "camp" ? "Campfire Heal" : n.k === "relic" ? "Relic Shrine" : n.k === "ambush" ? "Risky Ambush" : "On the trail";
  return `<div class="event-card">${W.nodeIcon(n.k || "event")}<h2>${esc(title)}</h2>` +
    (n.lines || []).map((l) => `<p>${esc(l)}</p>`).join("") + `</div>` + fold("team", "Your team", manageHtml());
}
function introView() {
  const b = S.boss;
  const hall = W.hallInfo(b.n);
  return `<div class="boss-card is-${esc(b.typ)} intro">${W.keeperArt ? `<span class="wh-art boss-art big">${W.keeperArt(b.n, b.typ, {})}</span>` : ""}` +
    `<p class="kicker">${esc(hall.name)}${hall.final ? " · final" : ""}</p><span class="crit-name">${esc(b.name)}</span>${typBadge(b.typ)}` +
    `${b.say ? `<p class="say">“${esc(b.say)}”</p>` : ""}<p class="trick">${esc(HALL_TAG[b.n] || "")}</p>${E.phaseHint && E.phaseHint(b) ? `<p class="trick ph-hint">PHASE 2 · ${esc(E.phaseHint(b))}</p>` : ""}</div>` + modCard() + fold("chart", "Type chart", chartHtml()) + hint("intro", "This is the hall boss. Ready up when you're set.") + huddleHtml();
}
function huddleHtml() {
  const mine = myInput();
  const ready = mine && mine.k === "vote" && mine.v === "ready";
  const solo = (S.order || []).filter((pid) => S.P[pid]).length <= 1;
  return `<div class="huddle"><p class="kicker">${ico("team")}${solo ? "Get ready" : "Huddle"}</p><p class="huddle-ico">${ico("sword")}${ico("shield")}${ico("star")}</p>` +
    `<button type="button" class="btn ${ready ? "btn-ghost" : "btn-gold btn-hero"} huddle-go" data-do="vote:ready"${ready ? " disabled" : ""}>${ready ? ico("check") + "Ready" : "Ready!"}</button>` +
    `<p class="fine" id="ready"></p></div>`;
}
function battleView() {
  const p = me();
  const mine = myInput();
  let html = keeperCard();
  if (!p) return html + fold("chart", "Type chart", chartHtml()) + `<p class="h-line">${ico("clock")}Next fight!</p>`;
  const live = E.living ? E.living(p.team) : [];
  if (sel < 0 || !p.team[sel] || p.team[sel].cap || (p.team[sel].hp <= 0 && !(p.bag.seed > 0))) sel = live.length ? (E.bestSlot ? E.bestSlot(p.team, S.boss && S.boss.typ) : live[0]) : (typeof p.lead === "number" ? p.lead : 0);
  const chart = fold("chart", "Type chart", chartHtml());
  if (mine) {
    const c = mine.v === "spirit" || mine.v === "wisp" || mine.v === "scheer" || mine.v === "sbreak" || mine.v === "cheer" && !live.length ? null : p.team[parseInt(mine.s, 10)];
    html += chart + `<p class="h-line locked">${ico("check")}Locked in: ${esc(actName(mine, c))}</p><p class="fine" id="ready"></p>` + fold("team", "Your team", teamHtml(p));
    return html;
  }
  if (!live.length) {
    const sit = S.boss && S.boss.intent;
    const want = spiritWant(sit);
    html += chart + `<div class="spirit-card">${ico("ghost")}<b>You're out — you can still help</b>` +
      (want ? `<span class="spirit-want">${esc(want.txt)}</span>` : "") + `</div>` +
      hint("spirit", "Spirit Cheer, Spirit Break or Guard to help the team.") +
      `<div class="spirit-opts"><p class="kicker">${ico("bolt")}Sparks</p><div class="mini spirit-mini${want && want.k === "spirit" ? " is-team" : ""}" id="spirit"></div>` +
      spiritMoves(want) + `</div>` +
      `<p class="hearts">${heartPips(p.hrt || 0)} wake up</p><p class="fine" id="ready"></p>` +
      (p.bag.seed > 0 ? `<p class="spirit-alt"><button type="button" class="chip" data-do="act:item:seed">Revive ×${p.bag.seed}</button></p>` : "");
    html += fold("team", "Your team", teamHtml(p, { pick: true, sel }));
    return html;
  }
  const c = p.team[sel];
  const it0 = S.boss && S.boss.intent;
  const tip = it0 && it0.k === "grab" && it0.u === uid ? ico("shield") + "Guard to slip free!" :
    S.boss && S.boss.cap ? ico("sword") + "Hit to rescue!" :
    S.boss && S.boss.tw && S.boss.tw.hp > 0 ? ico("target") + "Pop the twin!" :
    it0 && it0.mir ? ico("team") + "Swap next turn" :
    it0 && it0.need ? ico("team") + "TEAM MOVE · talk it out!" :
    it0 && it0.k === "ward" ? ico("sword") + "Mix 2+ types" : "";
  const dh = duoHint(p, c);
  html += chart + `${tip ? `<p class="tip">${tip}</p>` : ""}${dh ? `<p class="tip duo-tip">${dh}</p>` : ""}` +
    hint("battle", "Pick a move. Strike is always safe.") + `<p class="fine" id="ready"></p>`;
  if (c) {
    const info = creature(c.id);
    const bm = bloomFor(c.id);
    const hushed = c.fx && c.fx.hush > 0;
    const down = c.hp <= 0;
    html += `<div class="lead-card">` + critCard(c, { lead: true }) + `</div>`;
    html += `<div class="acts">`;
    if (!down) {
      const kn = known(info.typ, S.boss.typ);
      const tStrike = it0 && it0.need && it0.act === "strike" ? " is-team" : "";
      const tGuard = it0 && it0.need && it0.act === "guard" && (it0.k !== "pincer" || it0.u === uid || it0.u2 === uid) ? " is-team" : "";
      const tCheer = it0 && it0.need && it0.act === "cheer" ? " is-team" : "";
      if ((S.tb || 0) >= 100) {
        const ins = halls().in || {};
        const tapped = (S.order || []).filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "act" && ins[pid].v === "burst").length;
        const need = Math.max(1, Math.ceil(((S.order || []).filter((pid) => S.P[pid] && E.living && E.living(S.P[pid].team).length > 0)).length / 2));
        html += `<button type="button" class="btn btn-hero act act-burst" data-do="act:burst" id="burst-btn">${ico("team", "act-ico")}<b>TEAM BURST</b><small>${need > 1 ? `${tapped}/${need} ready · tap together` : "Unleash it!"}</small></button>`;
      }
      const lc = liveCombo(livePlan());
      if (lc) html += `<p class="tip combo-tip" id="combo-tip">${ico("bolt")}${lc.mate ? `<b>${esc(nameOf(lc.mate))}</b> is set · ` : ""}Strike for <b>${esc(comboWord(lc.n))}</b> +${lc.bonus}%</p>`;
      html += `<button type="button" class="btn btn-gold ${(S.tb || 0) >= 100 ? "" : "btn-hero "}act${tStrike}${lc ? " is-combo" : ""}" data-do="act:strike">${ico("sword", "act-ico")}<b>Strike</b>${lc ? `<span class="combo-badge is-live" title="${esc(lc.n)}">COMBO +${lc.bonus}% · ${esc(comboWord(lc.n))}</span>` : comboBadge(info.typ, "strike")}${kn === 1 ? "<small>CRIT</small>" : kn === -1 ? "<small>RESIST</small>" : kn === null ? "<small>Type ?</small>" : "<small>Normal</small>"}</button>`;
      const moves = (W.knownMoves ? W.knownMoves(c) : (info.move ? [{ name: info.move.name, kind: info.move.kind, lv: 1 }] : []));
      moves.forEach((m, mi) => {
        const on = c.cd > 0 || hushed;
        html += `<button type="button" class="btn btn-gold act act-sig" data-do="act:sig:${mi}"${on ? " disabled" : ""}>${ico("bolt", "act-ico")}<b>${esc(m.name)}</b>${on ? "" : comboBadge(info.typ, m.kind)}${c.cd > 0 ? `<small>${ico("clock")}${c.cd}</small>` : hushed ? "<small>Silenced</small>" : `<small>Lv ${m.lv}</small>`}</button>`;
      });
      if (c.bl) html += `<button type="button" class="btn btn-bloom act act-sig" data-do="act:bloom"${c.bu || hushed ? " disabled" : ""}>${ico("flower", "act-ico")}<b>${esc(bm.name)}</b>${c.bu || hushed ? "" : comboBadge(info.typ, bm.kind)}${c.bu ? "<small>Used</small>" : ""}</button>`;
      html += `<div class="act-row">`;
      const isG = W.role && W.role(c.id).id === "guardian";
      html += `<button type="button" class="btn btn-ghost act${tGuard}" data-do="act:guard">${ico("shield", "act-ico")}<b>Guard</b>${isG ? "<small>Guardian</small>" : ""}</button>`;
      html += `<button type="button" class="btn btn-ghost act${tCheer}" data-do="act:cheer">${ico("star", "act-ico")}<b>Cheer</b></button>`;
      html += `</div>`;
      const liveSwap = (p.team || []).map((t, i) => (t && t.hp > 0 && i !== sel && !t.cap ? i : -1)).filter((i) => i >= 0);
      if (liveSwap.length) {
        html += `<button type="button" class="btn btn-ghost act btn-swap" data-do="swapui">${ico("team", "act-ico")}<b>Swap</b><small>Send another</small></button>`;
        /* Keep a hidden act:swap target so existing tests can still find the control. */
        html += `<button type="button" class="btn act" hidden data-do="act:swap:${liveSwap[0]}" tabindex="-1" aria-hidden="true">Swap</button>`;
      }
      if (p.bag.tonic > 0) html += `<button type="button" class="btn btn-ghost act btn-item" data-do="act:item:tonic">${ico("potion", "act-ico")}<b>Tonic ×${p.bag.tonic}</b></button>`;
    } else if (p.bag.seed > 0) {
      html += `<button type="button" class="btn btn-gold btn-hero act" data-do="act:item:seed">${ico("heart", "act-ico")}<b>Revive ×${p.bag.seed}</b></button>`;
    }
    html += `</div>`;
  }
  const teamInner = `<p class="fine" id="swap-hint"${swapOpen ? "" : " hidden"}>Tap who goes in</p>` + teamHtml(p, { pick: true, sel });
  html += fold("team", "Your team", teamInner);
  return html;
}
/* Duo hint: which teammate's likely creature pairs with mine for a Duo. */
function duoHint(p, c) {
  if (!c || !W.duo || !S.boss) return "";
  const info = creature(c.id);
  if (!info || c.hp <= 0) return "";
  for (const pid of S.order || []) {
    if (pid === uid || !S.P[pid]) continue;
    const t = S.P[pid].team;
    const k = E.bestSlot ? E.bestSlot(t, S.boss.typ) : -1;
    const oc = t[k];
    const oi = oc && creature(oc.id);
    const d = oi && W.duo(info.typ, oi.typ);
    if (d) return `${ico("team")}Duo + <b>${esc(nameOf(pid))}</b> to <b>${esc(d.name)}</b>`;
  }
  return "";
}
/* v8.2: two tactical Spirit moves each round, plus the Spirit Guard (wisp). */
function spiritMoves(want) {
  const b = S.boss || {};
  const pips = b.gm > 0 && (b.gd || 0) > 0 && !b.sw;
  const to = spiritTarget(livePlan());
  const hotBreak = !want && pips;
  return `<div class="spirit-row act-row spirit-moves">` +
    `<button type="button" class="btn btn-gold act scheer-btn${want && want.k === "cheer" ? " is-team" : ""}" data-do="act:cheer">${ico("star", "act-ico")}<b>Spirit Cheer</b><small>${to ? esc(nameOf(to)) + " · " : ""}Strike +20% · BURST +${burstGain("scheer", 15)}%</small></button>` +
    `<button type="button" class="btn btn-gold act sbreak-btn${hotBreak ? " is-team" : ""}" data-do="act:sbreak">${ico("bolt", "act-ico")}<b>Spirit Break</b><small>${pips ? "-1 GUARD pip" : `Chip hit · BURST +${burstGain("sbreak", 10)}%`}</small></button></div>` +
    `<div class="spirit-row act-row"><button type="button" class="btn btn-ghost act wisp-btn${want && want.k === "wisp" ? " is-team" : ""}" data-do="act:wisp">${ico("shield", "act-ico")}<b>Guard</b><small>Shield the team</small></button></div>`;
}
/* v5d: what a Spirit should do this turn, from the keeper's telegraph. */
function spiritWant(it) {
  if (!it) return null;
  if (it.k === "crown") return it.act === "cheer" ? { k: "cheer", txt: "Cheer counts!" } : it.act === "guard" ? { k: "wisp", txt: "Guard counts!" } : { k: "spirit", txt: "Sparks 35%+ count!" };
  if (it.k === "stampede") return { k: "wisp", txt: "Guard counts!" };
  if (it.k === "howl") return { k: "cheer", txt: "Cheer counts!" };
  if (it.k === "blast" || it.k === "sweep" || it.k === "drain" || it.k === "thorns") return { k: "wisp", txt: "Guard shields all" };
  return null;
}
function actName(inp, c) {
  const info = c ? creature(c.id) : null;
  const nm = c && c.nk ? c.nk : info ? info.name : "";
  if (inp.v === "sig") {
    const moves = W.knownMoves && c ? W.knownMoves(c) : [];
    const m = moves[typeof inp.m === "number" ? inp.m : inp.q] || moves[moves.length - 1];
    return (m && m.name) || (info ? info.move.name : "Move");
  }
  if (inp.v === "swap") return "Swap";
  if (inp.v === "burst") return "TEAM BURST";
  if (inp.v === "bloom") return (c ? bloomFor(c.id).name : "Bloom");
  if (inp.v === "item") return (inp.x === "seed" ? "Revive" : "Tonic");
  if (inp.v === "wisp") return "Guard";
  if (inp.v === "scheer") return "Spirit Cheer";
  if (inp.v === "sbreak") return "Spirit Break";
  if (inp.v === "spirit") return "Sparks " + (typeof inp.q === "number" ? inp.q : 0) + "%";
  return inp.v.charAt(0).toUpperCase() + inp.v.slice(1);
}
function happenedHtml() {
  const c = S.clash || { lines: [], hits: [] };
  const bits = [];
  if (c.top && c.top.u) {
    const who = c.top.u === uid ? "You" : nameOf(c.top.u);
    const hit = (c.hits || []).find((h) => h.u === c.top.u && h.d === c.top.d) || (c.hits || []).find((h) => h.u === c.top.u);
    const tag = hit && hit.eff > 0 ? " CRIT!" : hit && hit.eff < 0 ? " RESIST" : "";
    bits.push(`<p class="happened-head">${esc(who)} hit for ${c.top.d}!${tag}</p>`);
  }
  const mineHits = (c.hits || []).filter((h) => h.u === uid && h.d);
  if (mineHits.length && !(c.top && c.top.u === uid)) {
    const dmg = mineHits.reduce((n, h) => n + h.d, 0);
    const crit = mineHits.some((h) => h.eff > 0);
    const resist = mineHits.some((h) => h.eff < 0);
    bits.push(`<p class="happened-head">You hit for ${dmg}!${crit ? " CRIT!" : resist ? " RESIST" : ""}</p>`);
  }
  const notes = [];
  if (c.team && c.team.ok) notes.push("Team move!");
  (c.lines || []).forEach((l) => {
    if (l.u && l.u !== uid && l.t !== "hit") return;
    if (l.t === "ko") notes.push("KO");
    else if (l.t === "bloom") notes.push("Level Up!");
    else if (l.t === "rise") notes.push("Evolve!");
    else if (l.t === "swap") notes.push("Swap");
    else if (l.t === "status" || l.t === "burn" || l.t === "blight" || l.t === "lull") notes.push(l.txt || (E.STATUS_NAME && E.STATUS_NAME[l.t]) || "Status");
    else if (l.txt && (l.u === uid || !l.u) && l.t !== "hit") notes.push(l.txt);
  });
  if (c.say) notes.push("“" + c.say + "”");
  if (c.bt && c.bt.u === uid && c.bt.txt) notes.push((c.bt.nm || "Your creature") + ": “" + c.bt.txt + "”");
  if (notes.length) bits.push(`<p class="happened-sub">${notes.map((n) => esc(n)).join(" · ")}</p>`);
  /* Keep the existing tags so tests can still find CRIT!, RESIST, LEVEL UP, SWAP. */
  const myHit = mineHits.reduce((n, h) => n + h.d, 0);
  const tags = (myHit ? `<span class="clash-tag is-me">${ico("sword")}${myHit}</span>` : "") + (c.team && c.team.ok ? `<span class="clash-tag">${ico("team")}TEAM MOVE</span>` : "") +
    ((c.hits || []).some((h) => h.u === uid && h.eff > 0) ? `<span class="clash-tag is-strong">${ico("bolt")}CRIT!</span>` : "") + ((c.hits || []).some((h) => h.u === uid && h.eff < 0) ? `<span class="clash-tag is-weak">RESIST</span>` : "") +
    ((c.lines || []).some((l) => l.t === "ko" && l.u === uid) ? `<span class="clash-tag is-ko">KO</span>` : "") + ((c.lines || []).some((l) => l.t === "bloom" && l.u === uid) ? `<span class="clash-tag is-bloom">${ico("flower")}LEVEL UP</span>` : "") + ((c.lines || []).some((l) => l.t === "rise" && l.u === uid) ? `<span class="clash-tag is-rise">EVOLVE</span>` : "") + ((c.lines || []).some((l) => l.t === "swap" && l.u === uid) ? `<span class="clash-tag is-swap">SWAP</span>` : "");
  if (tags) bits.push(`<p class="clash-tags">${tags}</p>`);
  return bits.length ? `<div class="happened">${bits.join("")}</div>` : "";
}
function clashView() {
  return keeperCard() + fold("chart", "Type chart", chartHtml()) + happenedHtml() + fold("team", "Your team", teamHtml(me()));
}
function hallwinView() {
  const hw = S.hw || { lines: [] };
  return `<div class="event-card win"><p class="kicker">${esc(hw.hall || "")}</p><h2>${esc(hw.name || "Boss")} beaten!</h2>` +
    (hw.say ? `<p class="say">“${esc(hw.say)}”</p>` : "") +
    `<p class="win-chips"><span class="chip-st"><span class="coin-ico"></span>+${hw.coins || 0}</span><span class="chip-st">${ico("heart")}healed</span></p>` + (hw.nx ? `<p class="fine">Next: ${hw.fx === "feat" ? "the featured!" : typBadge(hw.fx) + " " + ico("sword") + esc(W.hallInfo(hw.nx).keeper)}${hw.camp ? " · Camp" : ""}</p>` : "") +
    `</div>` + fold("team", "Your team", manageHtml());
}
function overView() {
  const won = S.stage === "victory";
  const rc = S.recap || { awards: [] };
  const p = me();
  const first = !!rc.first;
  const chip = (icon, n, lab) => `<span class="chip-st">${icon}<b>${esc(n)}</b><i class="chip-lab">${esc(lab)}</i></span>`;
  const hallIco = W.nodeIcon ? `<span class="chip-node">${W.nodeIcon("hall")}</span>` : "";
  /* one headline only: the kicker never repeats it */
  let html = first ? `<p class="winner-kicker">First Trail</p><p class="winner-name">${won ? "You're ready!" : "Nice try!"}</p>` :
    (won ? `<p class="winner-kicker">The Wild Crown</p>` : "") + `<p class="winner-name">${won ? "Victory!" : "Defeat"}</p>`;
  html += `<p class="win-chips is-recap">` + chip(hallIco, rc.halls || 0, rc.halls === 1 ? "Hall" : "Halls") + chip(ico("clock"), runMins(rc), "min") +
    chip(ico("star"), rc.combos || 0, "Team Combos") + chip(ico("team"), rc.caught || 0, "Caught") + `</p>`;
  if (rc.say) html += `<p class="say">${esc(S.boss ? S.boss.name : "The boss")}: “${esc(rc.say)}”</p>`;
  if (rc.awards.length) html += `<div class="awards">` + rc.awards.map((a) => `<div class="award${a.u === uid || a.u2 === uid ? " is-me" : ""}"><b>${esc(a.title)}</b><span>${esc(a.u2 ? nameOf(a.u) + " & " + nameOf(a.u2) : nameOf(a.u))}</span></div>`).join("") + `</div>`;
  html += goalsHtml(rc.goals);
  const trophies = Object.keys(S.ach || {}).reduce((n, k) => n + (S.ach[k] || 0), 0);
  if (trophies) html += `<p class="fine">${ico("crown")}${trophies}</p>`;
  if (p) html += `<p class="win-k">${ico("crown")}Your run</p><p class="win-chips is-me">` + chip(ico("sword"), p.st.dmg, "Damage") + chip(ico("shield"), p.st.guard, p.st.guard === 1 ? "Guard" : "Guards") +
    chip(ico("star"), p.st.cheer, p.st.cheer === 1 ? "Cheer" : "Cheers") + chip(ico("team"), p.st.cat, "Caught") + `</p>`;
  if (role === "host") html += first ? `<button type="button" class="btn btn-gold btn-hero lobby-go" data-do="full" id="again">Start the full trail</button>` : `<button type="button" class="btn btn-gold btn-hero lobby-go" data-do="again" id="again">Play again</button>`;
  else html += `<p class="h-line wait-host" id="wait-host">${esc(guestWaitText())}</p>`;
  const extra = [];
  extra.push(recordHtml() + bigToggle());
  if (p) extra.push(`<p class="h-line">${ico("star")}Pick a partner</p>` + manageHtml({ noGift: true, noPartnerNote: true }));
  const fame = (S.fame || []).slice().reverse();
  if (fame.length) extra.push(`<h2 class="section-label">${ico("crown")}Fame</h2><ul class="fame">` + fame.map((f) => `<li><small>${esc((W.DIFFS[f.d] || {}).name || f.d)} ${f.l} · ${f.turns}T</small></li>`).join("") + `</ul>`);
  html += fold("more", "More", extra.join(""));
  return html;
}

/* ---------- Camp Games ---------- */
function campInfo() { return (W.CAMP_GAMES || []).find((g) => S.camp && g.id === S.camp.g) || { name: "Camp Game", text: "" }; }
function campView() {
  const p = me();
  const g = campInfo();
  const mine = myInput();
  const soloCamp = (S.order || []).filter((pid) => S.P[pid]).length <= 1;
  let html = coach("camp", soloCamp ? "Score 80+ for a Gold lure, 50+ for a Berry" : "Top score wins a Gold lure") +
    `<div class="event-card camp-card">${W.nodeIcon ? W.nodeIcon("camp") : ""}<h2>${esc(g.name)}</h2><p>${esc(g.text)}</p></div>`;
  if (!p) return html + lateJoin("You're in the next Camp Game. Cheer them on!");
  const done = sent["camp:" + S.a] != null || (mine && typeof mine.q === "number");
  if (done) {
    const q = mine && typeof mine.q === "number" ? mine.q : sent["camp:" + S.a];
    return html + `<p class="h-line big">You scored ${esc(q)}!</p>${mine && mine.v !== "play" && W.ITEMS[mine.v] ? `<p class="fine">Bought: ${esc(W.ITEMS[mine.v].name)}</p>` : ""}<p class="fine" id="ready"></p>`;
  }
  html += `<p class="section-label">Cart · <span class="coin-ico"></span>${p.c}</p><div class="items">` +
    ((S.camp && S.camp.cart) || []).map((k) => {
      const it = W.ITEMS[k]; const cost = E.price ? E.price(S, k) : it.price;
      return `<button type="button" class="chip${campItem === k ? " is-on" : ""}" data-do="citem:${k}"${p.c >= cost ? "" : " disabled"}>${esc(it.name)} · ${cost}c</button>`;
    }).join("") + `</div>`;
  html += `<p class="fine" id="citem-fine"${campItem && W.ITEMS[campItem] ? "" : " hidden"}>${campItem && W.ITEMS[campItem] ? esc(W.ITEMS[campItem].text) : ""}</p>`;
  html += `<div class="mini" id="mini"></div><p class="fine" id="ready"></p>`;
  return html;
}
function startCampMini() {
  const box = $("mini");
  if (!box || !S.camp) return null;
  if (box.getAttribute("data-camp-a") === String(S.a) && box.querySelector("#drum, #toss, #aim")) return cleanup;
  const p = me();
  const lead = p && p.team && p.team[0];
  const verbs = { meter: "Drop the berry", rhythm: "Drum", aim: "Throw" };
  miniCtx = { g: S.camp.g, id: lead ? lead.id : "glowgrub", sh: 0, tx: S.camp.tx, ty: S.camp.ty, send: sendCamp, verb: verbs[S.camp.g] || "Go", kind: "camp" };
  box.setAttribute("data-camp-a", String(S.a));
  document.body.classList.toggle("is-camp-drums", S.camp.g === "rhythm");
  document.body.classList.toggle("is-camp-aim", S.camp.g === "aim");
  setTimeout(fitMini, 60);
  if (S.camp.g === "rhythm") return rhythmGame(box);
  if (S.camp.g === "aim") return aimGame(box);
  return meterGame(box);
}
async function sendCamp(quality) {
  if (!S || sent["camp:" + S.a] != null) return;
  /* Keep the score if the host's camp clock just closed; the input window `a` is still this camp. */
  if (S.stage !== "camp" && S.stage !== "node") return;
  if (typeof halls().a === "number" && halls().a !== S.a) return;
  const f = forcedQuality();
  const q = Math.max(0, Math.min(100, Math.round(f != null ? f : quality)));
  sent["camp:" + S.a] = q;
  const p = me();
  const it = campItem && W.ITEMS[campItem] && p && p.c >= (E.price ? E.price(S, campItem) : W.ITEMS[campItem].price) ? campItem : "play";
  campItem = "";
  await writeInput({ k: "vote", v: it, q });
  viewKey = ""; render();
}

/* ---------- minigames ---------- */
/* v5d: on small phones, scroll so the catch game (and its how-it-works card) is on screen. */
function fitMini() {
  const box = $("mini");
  if (!box || !box.getBoundingClientRect) return;
  const card = box.closest(".how-card, .sight-banner, .camp-card, .event-card, .boss-card") || box;
  const rb = box.getBoundingClientRect();
  const cr = card.getBoundingClientRect();
  if (rb.top >= 8 && rb.bottom <= window.innerHeight - 8) return;
  /* Keep the card top on screen: never auto-scroll past the minigame card. */
  if (cr.top < 8) {
    const overflow = rb.bottom - (window.innerHeight - 8);
    const room = Math.max(0, 8 - cr.top);
    if (overflow > 0 && room > 0) {
      try { window.scrollBy(0, Math.min(overflow, room)); } catch (e) {}
    }
    return;
  }
  try { card.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (e) { card.scrollIntoView(false); }
}
function stopMini() { if (cleanup) { try { cleanup(); } catch (e) {} } cleanup = null; }
function miniSend(q) { if (miniCtx && miniCtx.send) miniCtx.send(q); }
function startMini() {
  const box = $("mini");
  const w = myWild();
  if (!box || !w) return;
  miniCtx = { g: w.g, id: w.id, sh: w.sh, tx: w.tx, ty: w.ty, send: sendToss, verb: "Throw", kind: "toss" };
  const g = w.g || "meter";
  setTimeout(fitMini, 60);
  if (g === "rhythm") return rhythmGame(box);
  if (g === "net") return netGame(box);
  if (g === "shy") return shyGame(box);
  if (g === "aim") return aimGame(box);
  return meterGame(box);
}
function forcedQuality() {
  const q = window.__hallsQuality;
  return (EMULATOR && typeof q === "number" && q >= 0 && q <= 100) ? Math.round(q) : null;
}
async function sendToss(quality) {
  if (!myWild() || sent["toss:" + S.a]) return;
  sent["toss:" + S.a] = 1;
  const f = forcedQuality();
  const q = Math.max(0, Math.min(100, Math.round(f != null ? f : quality)));
  const payload = { a: S.a, k: "toss", q };
  const p = me();
  if (tossItem && p && p.bag[tossItem] > 0) payload.x = tossItem;
  try {
    await set(ref(db, roomPath("halls/in/" + uid)), payload);
    setError("");
  } catch (e) {
    sent["toss:" + S.a] = 0;
    setError(friendlyError(e));
  }
}
function meterGame(box) {
  const camp = miniCtx && miniCtx.kind === "camp";
  box.innerHTML = `<p class="h-line">${camp ? "Tap when the berry is over the gold." : "Tap when the mark is in the gold."}</p>` +
    `<div class="meter-track" aria-hidden="true"><span class="meter-ok"></span><span class="meter-sweet"></span><span class="meter-perfect"></span><span class="meter-puck" id="puck"></span></div>` +
    `<button type="button" class="btn btn-gold big-btn" id="toss">${esc((miniCtx && miniCtx.verb) || "Throw")}</button>`;
  const puck = $("puck");
  /* Toss meters run on the shared clock from the round start plus a
     per-player phase, so the TV shows the exact same puck. */
  const synced = !camp && S && typeof S.tc === "number" && E.meterPhase;
  const clock = synced ? serverNow : () => performance.now();
  const start = synced ? S.tc + E.meterPhase(uid) : performance.now() - 350;
  let raf = 0;
  const pos = (now) => { const t = (now - start) / 1300; const m = ((t % 2) + 2) % 2; return 6 + (1 - Math.abs(m - 1)) * 88; };
  const tick = () => { puck.style.left = pos(clock()) + "%"; raf = requestAnimationFrame(tick); };
  tick();
  $("toss").addEventListener("click", () => {
    cancelAnimationFrame(raf);
    const d = Math.abs(pos(clock()) - 50);
    let q;
    if (d <= 4) q = 100;
    else if (d <= 12) q = Math.round(70 + ((12 - d) / 8) * 30);
    else if (d <= 22) q = Math.round(40 + ((22 - d) / 10) * 29);
    else q = Math.max(8, Math.round(30 - d));
    $("toss").disabled = true;
    beep(q >= 70 ? 880 : 440, 120);
    buzz(q >= 70 ? [30, 30, 60] : 40);
    miniSend(q);
  });
  return () => cancelAnimationFrame(raf);
}
/* Group net: press and hold with everyone. Score = how much of the pull you held. */
function netGame(box) {
  const need = fast() ? 1200 : 3000;
  box.innerHTML = `<p class="h-line">GROUP NET: press and HOLD with everyone. Don't let go!</p>` +
    `<div class="net-track" aria-hidden="true"><span class="net-fill" id="netfill"></span></div>` +
    `<button type="button" class="btn btn-gold big-btn net-btn" id="toss">Hold the net</button>`;
  const btn = $("toss"), fill = $("netfill");
  let t0 = 0, raf = 0, done = false;
  const pct = () => Math.min(100, Math.round((performance.now() - t0) / need * 100));
  const finish = () => {
    if (done || !t0) return;
    done = true; cancelAnimationFrame(raf);
    const q = pct();
    btn.disabled = true; btn.textContent = q >= 100 ? "Held tight!" : "Let go at " + q + "%";
    beep(q >= 50 ? 880 : 330, 140); buzz(q >= 50 ? [30, 30, 60] : 40);
    miniSend(q);
  };
  const tick = () => { const q = pct(); fill.style.width = q + "%"; if (q >= 100) { finish(); return; } raf = requestAnimationFrame(tick); };
  const down = (ev) => { if (ev) ev.preventDefault(); if (done || t0) return; t0 = performance.now(); btn.classList.add("is-hold"); btn.textContent = "Holding… keep holding!"; buzz(20); tick(); };
  btn.addEventListener("pointerdown", down);
  btn.addEventListener("keydown", (ev) => { if (ev.key === " " || ev.key === "Enter") down(ev); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((e) => btn.addEventListener(e, finish));
  btn.addEventListener("keyup", finish);
  return () => cancelAnimationFrame(raf);
}
/* Skittish: stay still. Any tap before NOW spooks it (q 0); after NOW, faster is better. */
function shyGame(box) {
  const w = myWild();
  const at = (S && typeof S.tc === "number" ? S.tc : serverNow()) + ((w && w.at) || 3000);
  box.innerHTML = `<p class="h-line">SHHH! Stay still. Don't touch until it says NOW.</p>` +
    `<button type="button" class="btn btn-ghost big-btn shy-btn" id="toss">shhh… wait…</button>`;
  const btn = $("toss");
  let done = false, open = false, timer = 0;
  const arm = () => { open = true; btn.classList.add("is-now"); btn.classList.remove("btn-ghost"); btn.classList.add("btn-gold"); btn.textContent = "NOW! THROW!"; buzz([60, 40, 60]); beep(990, 90); };
  const wait = at - serverNow();
  if (wait <= 0) arm(); else timer = setTimeout(arm, wait);
  btn.addEventListener("click", () => {
    if (done) return;
    done = true; clearTimeout(timer);
    let q = 0;
    if (open) { const rt = serverNow() - at; q = rt <= 400 ? 100 : Math.max(20, Math.round(100 - (rt - 400) / 15)); }
    btn.disabled = true; btn.textContent = q ? "Thrown! (" + q + ")" : "Oops, you moved!";
    beep(q ? 880 : 220, 140); buzz(q ? [30, 30, 60] : [100]);
    miniSend(q);
  });
  return () => clearTimeout(timer);
}
/* Spirit Sparks: five sparks pop up one at a time; tap as many as you can. */
function spiritGame(box) {
  const N = 5, LIFE = fast() ? 450 : 900, GAP = fast() ? 100 : 280;
  box.innerHTML = `<p class="h-line">Tap the sparks!</p><div class="spark-field" id="sfield"></div>` +
    `<div class="beats" id="sbeats">${"<span></span>".repeat(N)}</div>`;
  const field = $("sfield");
  const beats = Array.prototype.slice.call($("sbeats").children);
  let hits = 0, n = 0, done = false;
  const timers = [];
  function spawn() {
    if (done) return;
    if (n >= N) return finish();
    const i = n++;
    const sp = document.createElement("button");
    sp.type = "button";
    sp.className = "spark";
    sp.setAttribute("aria-label", "Spark");
    sp.style.left = Math.round(6 + Math.random() * 74) + "%";
    sp.style.top = Math.round(8 + Math.random() * 62) + "%";
    let got = false;
    const hit = (ev) => {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (got || done) return;
      got = true; hits++;
      sp.classList.add("is-hit");
      beats[i].className = "is-great";
      beep(820 + hits * 90, 60); buzz(20);
    };
    sp.addEventListener("pointerdown", hit);
    sp.addEventListener("click", hit);
    field.appendChild(sp);
    timers.push(setTimeout(() => {
      if (!got) beats[i].className = "is-miss";
      if (sp.parentNode) sp.parentNode.removeChild(sp);
      timers.push(setTimeout(spawn, GAP));
    }, LIFE));
  }
  function finish() {
    if (done) return;
    done = true;
    const q = Math.round((hits / N) * 100);
    field.innerHTML = `<p class="h-line">${hits} of ${N} sparks!</p>`;
    sendSpirit(q);
  }
  timers.push(setTimeout(spawn, fast() ? 200 : 600));
  return () => { done = true; timers.forEach(clearTimeout); };
}
async function sendSpirit(quality) {
  if (!S || S.stage !== "battle" || sent["spirit:" + S.a]) return;
  sent["spirit:" + S.a] = 1;
  const f = forcedQuality();
  const q = Math.max(0, Math.min(100, Math.round(f != null ? f : quality)));
  await writeInput({ k: "act", v: "spirit", s: "0", q });
}
function easyRun() { return !!(S && S.cfg && (S.cfg.m === "first" || S.cfg.d === "cozy")); }
function rhythmGame(box) {
  const camp = miniCtx && miniCtx.kind === "camp";
  box.innerHTML = `<p class="h-line">${camp ? "Campfire Drums: tap the drum on each beat. Any tap during the beat counts." : "Rhythm toss: after two count-in beats, tap the drum on each of the next four beats."}</p>` +
    `<div class="drum-wrap"><button type="button" class="drum" id="drum" aria-label="Drum"><span class="drum-ring" id="ring"></span><span class="drum-label" id="drum-label">Ready</span></button></div>` +
    `<div class="beats" id="beats"><span></span><span></span><span></span><span></span></div>`;
  const drum = $("drum");
  const ring = $("ring");
  const label = $("drum-label");
  const beatEls = Array.prototype.slice.call($("beats").children);
  const GAP = fast() ? 320 : easyRun() ? 820 : 640; /* emulator test speed only; First Trail / Cozy get a slower beat */
  /* Generous mobile window: most of the gap, with a floor so automated clicks still land. */
  const WINDOW = Math.max(Math.round(GAP * 0.72), fast() ? 220 : 280);
  let t0 = 0;
  let timers = [];
  let hits = [null, null, null, null];
  let tapped = 0;
  let done = false;
  let lastTapAt = 0;
  function grade(err) { return err <= 90 ? 100 : Math.max(28, Math.round(100 - (err - 90) * 0.28)); }
  function finish() {
    if (done) return;
    done = true;
    let q = Math.round(hits.reduce((s, h) => s + (h == null ? 0 : h), 0) / 4);
    /* A player who tapped during the drum phase always submits a real score. */
    if (tapped && q < 24) q = 24;
    label.textContent = q >= 80 ? "Great!" : q >= 50 ? "Nice" : tapped ? "Got it" : "Oops";
    buzz(q >= 70 ? [30, 30, 60] : 40);
    miniSend(q);
  }
  function begin() {
    if (t0 || done) return;
    t0 = performance.now() + GAP;
    label.textContent = "Ready";
    for (let i = 0; i < 6; i++) {
      timers.push(setTimeout(() => {
        ring.className = "drum-ring";
        void ring.offsetWidth;
        ring.className = "drum-ring is-pulse" + (i >= 2 ? " is-beat" : "");
        beep(i >= 2 ? 990 : 660, 70, "square", 0.05);
        if (i >= 2) buzz(25);
        label.textContent = i < 2 ? String(2 - i) : "Tap!";
      }, GAP + i * GAP));
    }
    timers.push(setTimeout(finish, GAP + 6 * GAP + Math.max(WINDOW, 360)));
    /* Don't let the camp clock expire while the drum sequence is still going. */
    if (camp && S && typeof S.endsAt === "number") {
      const left = S.endsAt - serverNow() - 280;
      if (left > 400) timers.push(setTimeout(finish, left));
    }
  }
  function onTap(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (done) return;
    const stamp = performance.now();
    if (stamp - lastTapAt < 40) return;
    lastTapAt = stamp;
    if (!t0) { begin(); return; }
    tapped++;
    const now = stamp;
    let best = -1, bestErr = 1e9;
    for (let i = 0; i < 4; i++) {
      const at = t0 + (i + 2) * GAP;
      const err = Math.abs(now - at);
      if (hits[i] == null && err < bestErr) { best = i; bestErr = err; }
    }
    if (best < 0) return;
    /* Count-in taps still mark participation; scoring taps use the wide window, then the nearest open beat. */
    if (bestErr > WINDOW) {
      if (hits.every((h) => h == null) && now < t0 + 2 * GAP) return;
      hits[best] = Math.max(hits[best] || 0, 32);
    } else {
      hits[best] = grade(bestErr);
    }
    beatEls[best].className = hits[best] >= 80 ? "is-great" : hits[best] >= 40 ? "is-ok" : "is-miss";
    if (hits.every((h) => h != null)) setTimeout(finish, 120);
  }
  drum.addEventListener("pointerdown", onTap);
  drum.addEventListener("touchstart", onTap, { passive: false });
  drum.addEventListener("click", onTap);
  drum.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") onTap(e); });
  /* Campfire Drums starts itself so a late first tap still lands inside the phrase. */
  if (camp) timers.push(setTimeout(begin, fast() ? 80 : 280));
  else label.textContent = "Start";
  return () => {
    timers.forEach(clearTimeout);
    timers = [];
    if (!done && (t0 || tapped)) finish();
  };
}
function aimGame(box) {
  const w = miniCtx || myWild() || {};
  box.innerHTML = `<p class="h-line" id="aim-line">Aimed toss: tap to lock the line across, then tap again to lock it up and down.</p>` +
    `<div class="aim" id="aim" role="button" tabindex="0" aria-label="Aim and lock toss"><span class="aim-target" id="aim-t">${W.art ? W.art(w.id, { still: true, shimmer: !!w.sh }) : ""}</span>` +
    `<span class="aim-x" id="aim-x"></span><span class="aim-y" id="aim-y"></span><span class="aim-hit" id="aim-hit" hidden></span></div>` +
    `<button type="button" class="btn btn-gold aim-lock" id="aim-lock" aria-label="Aim and lock toss">Lock</button>`;
  const field = $("aim");
  const lockBtn = $("aim-lock");
  const tEl = $("aim-t"), xEl = $("aim-x"), yEl = $("aim-y");
  const start = performance.now();
  let lockX = null, lockY = null, raf = 0, done = false;
  const tx = w.tx || 50, ty = w.ty || 50;
  const target = (now) => {
    const t = (now - start) / 1000;
    return { x: tx + Math.sin(t * 1.3) * 9, y: ty + Math.cos(t * 0.9) * 6 };
  };
  const sweep = (now, period) => { const t = ((now - start) / period) % 2; return 4 + (1 - Math.abs(t - 1)) * 92; };
  const tick = () => {
    const now = performance.now();
    const p = target(now);
    tEl.style.left = p.x + "%"; tEl.style.top = p.y + "%";
    if (lockX == null) xEl.style.left = sweep(now, 1100) + "%";
    else if (lockY == null) yEl.style.top = sweep(now, 1000) + "%";
    raf = requestAnimationFrame(tick);
  };
  yEl.style.display = "none";
  tick();
  field.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") tap(ev); });
  function tap(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (done) return;
    const now = performance.now();
    if (lockX == null) {
      lockX = sweep(now, 1100);
      xEl.style.left = lockX + "%";
      xEl.className = "aim-x is-locked";
      yEl.style.display = "";
      beep(700, 60);
      return;
    }
    lockY = sweep(now, 1000);
    yEl.style.top = lockY + "%";
    yEl.className = "aim-y is-locked";
    done = true;
    cancelAnimationFrame(raf);
    const p = target(now);
    const rect = field.getBoundingClientRect();
    const dx = (lockX - p.x) / 100 * rect.width;
    const dy = (lockY - p.y) / 100 * rect.height;
    const dist = Math.sqrt(dx * dx + dy * dy) / Math.max(1, rect.width) * 100;
    const q = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, dist - 3) * 4.2)));
    const hit = $("aim-hit");
    hit.style.left = lockX + "%"; hit.style.top = lockY + "%"; hit.hidden = false;
    setText($("aim-line"), q >= 80 ? "Perfect!" : q >= 50 ? "Close!" : "Miss...");
    if (lockBtn) lockBtn.disabled = true;
    beep(q >= 70 ? 990 : 420, 140);
    buzz(q >= 70 ? [30, 30, 60] : 40);
    miniSend(q);
  }
  field.addEventListener(window.PointerEvent ? "pointerdown" : "touchstart", tap);
  if (lockBtn) lockBtn.addEventListener("click", (ev) => { tap(ev); if (!done) setText(lockBtn, "Lock up-down"); });
  /* keep the whole pad and its Lock button above the fold on a 390x844 phone */
  setTimeout(() => { try { fitMini(); } catch (e) {} }, 60);
  return () => cancelAnimationFrame(raf);
}

/* ---------- render ---------- */
function parseState() {
  const raw = halls().s;
  if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
  if (raw === sRaw) return;
  try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  if (S && (typeof S.stage !== "string" || !S.cfg || !S.P)) { S = null; sRaw = ""; }
}
function currentStage() {
  const h = halls();
  if (!S || h.stage === "lobby") return "lobby";
  return S.stage || "lobby";
}
function computeKey(stage) {
  const h = halls();
  const mine = myInput();
  const mineKey = mine ? mine.k + mine.v + (mine.s || "") : "";
  if (stage === "lobby") return "lobby|" + role + "|" + JSON.stringify(h.cfg || {}) + "|" + playerRows().map((r) => r.pid + r.name).join(",") + "|" + room.hostId;
  const base = stage + "|" + S.a + "|" + role;
  if (stage === "catch") return base + "|" + (myWild() ? "in" : "out") + "|" + (sent["toss:" + S.a] || mine ? "tossed" : "") + "|" + tossItem;
  if (stage === "map" || stage === "node" || stage === "shop" || stage === "hallwin" || stage === "victory" || stage === "defeat") {
    const p = me();
    return base + "|" + mineKey + "|" + manage + "|" + (p ? JSON.stringify(p.team.map((c) => [c.id, c.nk || "", c.hp, c.lv])) : "") + "|" + JSON.stringify(readPartner()) + "|" + (stage === "map" ? "" : sRaw.length);
  }
  if (stage === "battle") { const p = me(); const dead = p && E.living && !E.living(p.team).length; const lp = dead || mine ? null : livePlan(); return base + "|" + (dead ? "spirit" : sel) + "|" + mineKey + "|" + (S.mu ? Object.keys(S.mu).length : 0) + (S.boss ? S.boss.typ : "") + "|" + (lp ? lp.ready[uid] || "" : ""); }
  if (stage === "camp") return base + "|" + (sent["camp:" + S.a] != null || (mine && typeof mine.q === "number") ? "played" : "") + "|" + (me() ? me().c : "");
  if (stage === "event" || stage === "intro") return base + "|" + mineKey;
  if (stage === "result") return base + "|" + (revealPending() ? "pre" : "post") + "|" + sRaw.length;
  return base + "|" + sRaw.length;
}
function render() {
  if (!room || !code) return;
  parseState();
  const stage = currentStage();
  settleTimedTips(stage);
  const isHost = role === "host";
  document.body.setAttribute("data-stage", stage);
  setText(els["room-code"], code);
  const inLobby = stage === "lobby";
  paintQuick(stage);
  els["code-label"].hidden = !inLobby;
  els["room-code"].hidden = !inLobby;
  const p = me();
  els["me-bar"].hidden = !p || inLobby;
  if (p && !inLobby) els["me-bar"].innerHTML = bagLine(p);
  setText(els.hint, "");
  setText(els.meta, metaText(stage));
  const key = computeKey(stage);
  if (key !== viewKey) {
    viewKey = key;
    swapOpen = false;
    stopMini();
    let html = "";
    if (stage === "lobby") html = lobbyView();
    else if (stage === "open") html = (S.cfg && S.cfg.m === "first" ? `<div class="event-card first-card is-open-info"><p class="kicker">${esc((W.FIRST || {}).name || "First Trail")}</p></div>` : "") + `<div class="event-card is-open-info"><h2 class="open-swarm">${ico("bolt")}Swarm!</h2><p>Get ready to throw</p></div>` +
      ((S.runs || 1) === 1 ? `<ol class="how-steps howto-row" aria-label="How a run works"><li><span class="how-n">1</span><span class="tv-lan-mini big"></span><b>Throw</b></li><li><span class="how-n">2</span>${W.nodeIcon ? `<span class="chip-node big">${W.nodeIcon("patch")}</span>` : ""}<b>Vote</b></li><li><span class="how-n">3</span><span class="huddle-ico">${ico("sword")}${ico("shield")}${ico("star")}</span><b>Team up</b></li></ol>` : "") +
      goalsHtml(S.goals) + modCard() + fold("team", "Your team", manageHtml({ noGift: true, noPartnerNote: true }));
    else if (stage === "catch") html = catchView();
    else if (stage === "result") html = resultView();
    else if (stage === "map") html = mapView();
    else if (stage === "shop") html = shopView();
    else if (stage === "event") html = eventView();
    else if (stage === "camp") html = campView();
    else if (stage === "node") html = nodeView();
    else if (stage === "intro") html = introView();
    else if (stage === "battle") html = battleView();
    else if (stage === "clash") html = clashView();
    else if (stage === "hallwin") html = hallwinView();
    else if (stage === "victory" || stage === "defeat") html = overView();
    if (RX_STAGES.indexOf(stage) !== -1 && me()) html += rxBar();
    /* Playtester: in a fight the view never shrinks under your thumb, so a fast second tap can't land on Leave room. */
    /* Held only for the same turn, then eased off once the double-tap window has passed. */
    const holdH = stage === "battle" && lastViewStage === "battle" && S && lastViewA === S.a;
    clearTimeout(holdTimer);
    els.view.style.minHeight = holdH ? Math.max(els.view.offsetHeight, parseFloat(els.view.style.minHeight) || 0) + "px" : "";
    if (holdH) holdTimer = setTimeout(() => { els.view.style.minHeight = ""; }, 1500);
    lastViewStage = stage;
    lastViewA = S ? S.a : -1;
    els.view.innerHTML = html;
    document.body.classList.toggle("is-halls-lobby", stage === "lobby");
    document.body.classList.toggle("is-halls-over", stage === "victory" || stage === "defeat");
    const campTurn = stage === "camp" && me() && sent["camp:" + (S && S.a)] == null && !(myInput() && typeof myInput().q === "number");
    document.body.classList.toggle("is-camp-play", !!campTurn);
    if (stage !== "camp") {
      document.body.classList.remove("is-camp-drums");
      document.body.classList.remove("is-camp-aim");
      document.body.classList.remove("is-camp-play");
    }
    if (stage === "lobby") maybeApplyLastMode();
    if (stage === "catch" && myWild() && !sent["toss:" + S.a] && !myInput()) {
      cleanup = startMini();
      beep(523, 90); setTimeout(() => beep(784, 120), 100);
    }
    if (stage === "camp" && me() && sent["camp:" + S.a] == null && !(myInput() && typeof myInput().q === "number")) cleanup = startCampMini();
    if (stage === "battle" && $("spirit") && !myInput() && !sent["spirit:" + S.a]) cleanup = spiritGame($("spirit"));
    if (stage === "result" && revealPending()) { const wait = S.rt + revealMs() - serverNow() + 40; setTimeout(() => { viewKey = ""; render(); }, Math.max(40, wait)); }
    hapticsFor(stage);
    if (stage === "result" && !revealPending() && S.res && S.res[uid]) chime(!!S.res[uid].ok);
    if (stage === "result" && !revealPending() && S.sres) chime(!!S.sres.ok);
    if (stage === "result" && revealPending()) beep(330, 260, "triangle", 0.05);
    if (stage === "victory" || stage === "defeat") saveRecord();
    resetPhaseChrome(stage);
    const ni = $("nick-in");
    if (ni) { try { ni.focus({ preventScroll: true }); } catch (e) { try { ni.focus(); } catch (e2) {} } }
    if (stage === "battle" && S.boss && S.boss.intent && (S.boss.intent.u === uid || S.boss.intent.u2 === uid) && !myInput()) beep(300, 160, "sawtooth", 0.04);
  }
  parkSignInNudge(stage);
  if (stage === "lobby" && role === "host") { announceSave(); maybePullCloud(); }
  paintSaveBtn();
  paintLive(stage);
  keepAwake(stage);
  syncGuideTurn(stage);
  if (dexOpen) paintDex();
}
/* v5e: "your moment" cues. Haptics + a full-screen border pulse fire at the host's cue time
   (server clock) so every phone twitches with the TV. Haptics more than 80 ms late are dropped;
   iPhones (no vibrate) get the visual pulse only. */
const CUE_LEAD = 400;
window.__cueLog = window.__cueLog || [];
function cueAtPhone() { return S && S.cue && S.cue.a === S.a && typeof S.cue.at === "number" ? S.cue.at : serverNow(); }
function cuePulse(color) {
  let el = $("cue-pulse");
  if (!el) { el = document.createElement("div"); el.id = "cue-pulse"; el.className = "cue-pulse"; el.setAttribute("aria-hidden", "true"); document.body.appendChild(el); }
  el.style.borderColor = color || "#e8b84a";
  el.classList.remove("is-go"); void el.offsetWidth; el.classList.add("is-go");
}
function cueFire(k, pattern, color) {
  const at = cueAtPhone();
  const delay = at - serverNow();
  if (delay < -600) return;
  setTimeout(() => {
    const late = Math.round(serverNow() - at);
    if (window.__cueLog.length < 500) window.__cueLog.push({ k, at, late });
    if (late <= 80 && pattern) buzz(pattern);
    cuePulse(color);
  }, Math.max(0, delay));
}
/* v5e: keep the phone screen on during a run so "your moment" pulses are seen (released in the lobby) */
let wake = null, wakeBusy = false;
function kickWake() {
  try { if (window.GNWake && GNWake.start) GNWake.start(); } catch (e) {}
}
function keepAwake(stage) {
  const want = document.visibilityState === "visible";
  if (want) kickWake();
  if (!("wakeLock" in navigator)) return;
  if (want && !wake && !wakeBusy) {
    wakeBusy = true;
    navigator.wakeLock.request("screen").then((w) => { wake = w; w.addEventListener("release", () => { wake = null; }); }).catch(() => {}).then(() => { wakeBusy = false; });
  } else if (!want && wake) { try { wake.release(); } catch (e) {} wake = null; }
}
function hapticsFor(stage) {
  const k = stage + ":" + (S ? S.a : "");
  if (k === buzzKey) return;
  const first = !buzzKey;
  buzzKey = k;
  if (first || !S) return;
  const c = S.clash;
  if (stage === "catch" && myWild()) cueFire(k, [60], "#7fd1ff");
  else if (stage === "result" && ((S.res && S.res[uid] && S.res[uid].ok) || (S.sres && S.sres.ok && (S.sres.u === uid || (S.sres.got || []).indexOf(uid) !== -1)))) {
    /* your catch landed: wait for the slow reveal like the TV does */
    const at = revealPending() ? S.rt + revealMs() + 140 : cueAtPhone();
    const delay = at - serverNow();
    setTimeout(() => { const late = Math.round(serverNow() - at); window.__cueLog.push({ k, at, late }); if (late <= 80) buzz([30, 40, 60]); cuePulse("#7ee08a"); }, Math.max(0, delay));
  }
  else if (stage === "battle" && S.boss && S.boss.intent && (S.boss.intent.u === uid || S.boss.intent.u2 === uid)) cueFire(k, [180], "#ff7a6a");
  else if (stage === "battle" && S.boss && S.boss.fin && S.boss.intent && S.boss.intent.k === "crown") cueFire(k, [30, 40, 30, 40, 120], "#ffb070");
  else if (stage === "battle") cueFire(k, [18], "#e8b84a");
  else if (stage === "clash" && c && (c.lines || []).some((l) => l.t === "ko" && l.u === uid)) cueFire(k, [80, 60, 80], "#b9c6ff");
  else if (stage === "clash" && c && c.team && c.team.ok) cueFire(k, [30, 40, 60], "#e8b84a");
  else if (stage === "clash" && c && (c.duo || (c.lines || []).some((l) => l.t === "teamcombo"))) cueFire(k, [30, 30, 30, 30, 90], "#e8b84a");
  else if (stage === "clash" && c && c.dmg > 0) cueFire(k, [18], "");
  else if (stage === "camp") buzz(60);
  else if (stage === "hallwin") cueFire(k, [60, 40, 60, 40, 200], "#e8b84a");
  else if (stage === "victory") cueFire(k, [80, 50, 80, 50, 80, 50, 300], "#e8b84a");
}
/* Same hall count as the TV header (tv.js metaLine): "Hall 1/4". */
function hallTag() {
  const total = E.hallsTotal ? E.hallsTotal(S) : (S.cfg && S.cfg.l) || 6;
  return "Hall " + Math.min(total, (S.win || 0) + 1) + "/" + total;
}
/* Same run length as the TV end screen: minutes from the recap clock, never turns. */
function runMins(rc) { return Math.max(1, Math.round(((rc && rc.ms) || 0) / 60000)); }
function metaText(stage) {
  if (!S || stage === "lobby") return "Lobby";
  const h = nextHall();
  if (stage === "open" || stage === "catch" || stage === "result") {
    const why = S.cr && S.cr.why;
    if (S.sight) return "Sighting · the whole room";
    const rounds = S.cr && S.cr.n + S.cr.left > 1 ? " · round " + Math.min(S.cr.n + 1, S.cr.n + S.cr.left) + " of " + (S.cr.n + S.cr.left) : "";
    return (why === "hunt" ? "Rare Hunt" : why === "patch" ? "Wild swarm" : why === "event" ? "Something rare" : why === "sight" ? "Rare sighting" : why === "victory" ? "Freed from the hall" : "Gather your team") + rounds;
  }
  if (stage === "map") return hallTag() + " · The trail";
  if (stage === "shop") return "Trader";
  if (stage === "camp") return "Camp Game";
  if (stage === "event" || stage === "node") return "On the trail";
  if (S.boss && (stage === "intro" || stage === "battle" || stage === "clash")) return hallTag() + " · " + W.hallInfo(S.boss.n).name + " · turn " + ((S.boss.tn || 0) + (stage === "clash" ? 0 : 1));
  if (stage === "hallwin") return "Hall cleared";
  void h;
  return "";
}
function presentNeed(stage) {
  const pres = E.presentIds ? E.presentIds(S, ctxPlayers()) : [];
  const ins = (halls().in || {});
  if (stage === "catch") {
    const need = S.sight ? pres : pres.filter((pid) => S.wm && S.wm[pid]);
    const done = need.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "toss").length;
    return { need, done };
  }
  if (stage === "camp") {
    const done = pres.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "vote" && typeof ins[pid].q === "number").length;
    return { need: pres, done };
  }
  if (stage === "intro") {
    const done = pres.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "vote" && ins[pid].v === "ready").length;
    return { need: pres, done };
  }
  if (stage === "battle") {
    const done = pres.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "act").length;
    return { need: pres, done };
  }
  if (stage === "map" || stage === "event" || stage === "shop") {
    const done = pres.filter((pid) => ins[pid] && ins[pid].a === S.a).length;
    return { need: pres, done };
  }
  return { need: pres, done: 0 };
}
function waitingNames(stage) {
  const { need } = presentNeed(stage);
  const ins = halls().in || {};
  const left = need.filter((pid) => !(ins[pid] && ins[pid].a === S.a));
  if (!left.length) return "everyone";
  if (left.length === 1) return nameOf(left[0]);
  return left.length + " players";
}
function guestWaitText() {
  const first = !!(S && S.recap && S.recap.first) || !!(S && S.cfg && S.cfg.m === "first");
  const hostId = room && room.hostId;
  const named = hostId && hostId !== uid ? nameOf(hostId) : "";
  const host = named && named !== "Someone" ? named : "";
  if (!host) return "Waiting for the host...";
  return first ? "Waiting for " + host + " to start the Full Trail..." : "Waiting for " + host + " to start the next run...";
}
function resetScrollTops() {
  try { window.scrollTo(0, 0); } catch (e) {}
  try { document.documentElement.scrollTop = 0; document.body.scrollTop = 0; } catch (e2) {}
  ["play", "view"].forEach((id) => { if (els[id]) els[id].scrollTop = 0; });
  document.querySelectorAll("main.halls, .wh-view, .room").forEach((el) => { try { el.scrollTop = 0; } catch (e3) {} });
  if (!dexOpen && els.dex) els.dex.scrollTop = 0;
}
function focusNoScroll(el) {
  if (!el) return;
  if (el !== document.body && el.tabIndex < 0 && !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute("tabindex", "-1");
  try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
}
function resetPhaseChrome(stage) {
  const key = stage + ":" + (S ? S.a : "lobby");
  if (key === lastPhaseFocus) return;
  lastPhaseFocus = key;
  resetScrollTops();
  const nick = $("nick-in");
  if (nick) { focusNoScroll(nick); return; }
  const heading = els.view && (els.view.querySelector("h2, .winner-name, .event-card h2, .h-line, .section-label") || els.meta);
  const primary = els.view && els.view.querySelector("#aim-lock, #toss, #drum, button.btn-hero:not([disabled]), button.btn-gold:not([disabled]), button.act:not([disabled]), button.opt, button.trail-stop, .huddle-go");
  /* Land keyboard focus on the action. Focusing the throw instructions drew a box on touch. */
  focusNoScroll(primary || heading || els.meta);
}
function parkSignInNudge(stage) {
  const over = stage === "victory" || stage === "defeat";
  const el = document.getElementById("gn-nudge");
  const play = document.getElementById("play");
  const foot = play && play.querySelector(".wh-foot");
  if (!over || !el || !play) return;
  /* Keep results and the wait/CTA first; park the optional sign-in card under the view, above the footer. */
  if (foot) {
    if (el.parentNode !== play || el.nextElementSibling !== foot) play.insertBefore(el, foot);
  } else if (el.parentNode !== play || play.lastElementChild !== el) {
    play.appendChild(el);
  }
}
function turnInfo(stage) {
  const hostName = room && room.hostId ? (room.hostId === uid ? "you" : nameOf(room.hostId)) : "the host";
  if (stage === "lobby") {
    return role === "host"
      ? { kind: "go", text: "Start when everyone's in" }
      : { kind: "wait", text: "Waiting for " + hostName + " to start" };
  }
  if (!S) return null;
  const mine = myInput();
  if (stage === "catch" && myWild()) {
    if (mine || sent["toss:" + S.a] != null) {
      const c = presentNeed(stage);
      return { kind: "wait", text: "Waiting for " + waitingNames(stage) + " · " + c.done + "/" + c.need.length };
    }
    return { kind: "go", text: "Your turn · throw!" };
  }
  if (stage === "map" || stage === "shop" || stage === "event" || stage === "intro" || stage === "battle" || stage === "camp") {
    if (mine || (stage === "camp" && sent["camp:" + S.a] != null)) {
      const c = presentNeed(stage);
      return { kind: "wait", text: "Waiting for " + waitingNames(stage) + " · " + c.done + "/" + c.need.length };
    }
    const go = {
      map: "Your turn · pick a path",
      shop: "Your turn · buy or skip",
      event: "Your turn · pick one",
      intro: "Your turn · ready up",
      battle: "Your turn · pick a move",
      camp: "Your turn · play"
    };
    return { kind: "go", text: go[stage] };
  }
  if (stage === "clash") return { kind: "info", text: "Here's what happened" };
  if (stage === "result") return { kind: "info", text: revealPending() ? "Throwing…" : "Here's what happened" };
  if (stage === "hallwin") return { kind: "info", text: "Hall cleared" };
  if (stage === "victory") return { kind: role === "host" ? "go" : "wait", text: role === "host" ? "Play again when you're ready" : guestWaitText() };
  if (stage === "defeat") return { kind: role === "host" ? "go" : "wait", text: role === "host" ? "Play again when you're ready" : guestWaitText() };
  return null;
}
function paintTurn(stage) {
  if (!els.turn) return;
  if (stage === "lobby" || stage === "victory" || stage === "defeat") { els.turn.hidden = true; els.turn.textContent = ""; return; }
  const info = turnInfo(stage);
  if (!info || !info.text) { els.turn.hidden = true; els.turn.textContent = ""; return; }
  els.turn.hidden = false;
  els.turn.className = "wh-turn is-" + (info.kind || "info");
  setText(els.turn, info.text);
}
function paintLive(stage) {
  paintTurn(stage);
  const h = halls();
  const ends = S && typeof S.endsAt === "number" ? S.endsAt : 0;
  const timed = ["catch", "map", "shop", "event", "battle", "camp"].indexOf(stage) !== -1 && ends;
  els.clock.hidden = !timed;
  if (timed) {
    const left = Math.max(0, ends - serverNow());
    setText(els.clock, left <= 0 ? "Time!" : Math.ceil(left / 1000) + "s");
    els.clock.className = "wh-clock" + (left <= 4000 ? " is-urgent" : "");
  }
  if (!S) return;
  const ins = h.in || {};
  const pres = E.presentIds ? E.presentIds(S, ctxPlayers()) : [];
  if (stage === "map" || stage === "event") {
    const counts = {};
    Object.keys(ins).forEach((pid) => { const v = ins[pid]; if (v && v.a === S.a && v.k === "vote") counts[v.v] = (counts[v.v] || 0) + 1; });
    els.view.querySelectorAll("[data-votes]").forEach((el) => {
      const n = counts[el.getAttribute("data-votes")] || 0;
      setText(el, n ? "×" + n : "");
    });
  }
  if (stage === "catch") {
    const need = S.sight ? pres : pres.filter((pid) => S.wm && S.wm[pid]);
    const done = need.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "toss").length;
    const el = $("ready");
    if (el) setText(el, done + "/" + need.length + " ready");
  }
  if (stage === "camp") {
    const done = pres.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "vote" && typeof ins[pid].q === "number").length;
    const el = $("ready");
    if (el) setText(el, done + "/" + pres.length + " ready");
  }
  if (stage === "intro") {
    const n = pres.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "vote" && ins[pid].v === "ready").length;
    const el = $("ready");
    if (el) setText(el, n + "/" + pres.length + " ready");
  }
  if (stage === "battle") {
    const ready = pres.filter((pid) => ins[pid] && ins[pid].a === S.a && ins[pid].k === "act").length;
    const el = $("ready");
    if (el) setText(el, ready + "/" + pres.length + " ready");
    const it = S.boss && S.boss.intent;
    const tc = $("teamcount");
    if (tc && it && it.need) {
      const n = pres.filter((pid) => { const v = ins[pid]; return v && v.a === S.a && teamCounts(it, pid, v); }).length;
      setText(tc, String(n));
    }
  }
}
/* Quick reactions: pop on the TV. Words, not emoji, so every TV font has them. */
const RX = [["wow", "WOW!"], ["nice", "NICE!"], ["haha", "HAHA"], ["nooo", "NOOO"], ["go", "GO GO!"], ["love", "LOVE"]];
const RX_STAGES = ["intro", "clash", "result", "hallwin", "victory", "defeat", "map", "node"];
function rxBar() {
  return `<div class="rx-bar" role="group" aria-label="React on the TV">` + RX.map((r) => `<button type="button" class="rx-btn is-${r[0]}" data-do="rx:${r[0]}" aria-label="React ${esc(r[1])}">${esc(r[1])}</button>`).join("") + `</div>`;
}
/* Late joiners and anyone waiting get live reactions instead of a dead screen. */
function lateJoin(text) {
  return `<div class="late-card" id="late-join"><p class="h-line">${ico("clock")}${esc(text)}</p>` + rxBar() + `</div>`;
}
function sendRx(e) {
  if (Date.now() - rxAt < 1300) return;
  rxAt = Date.now();
  set(ref(db, roomPath("halls/rx/" + uid)), { e, at: serverTimestamp() }).catch(() => {});
  beep(880, 40);
  if (canBuzz()) { try { navigator.vibrate(15); } catch (er) {} }
}
function ctxPlayers() {
  return { players: playerRows().map((r) => ({ uid: r.pid, name: r.name, joined: r.joined, on: r.on })) };
}

/* ---------- bestiary ---------- */
const JOURNAL_KEY = "gn-halls-journal-v1";
const PAST_KEY = "gn-halls-journal-past-v1";
const NIGHT_HOLD_KEY = "gn-halls-night-hold";
function readJournal() {
  let j = null;
  try { j = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "null"); } catch (e) { j = null; }
  if (!j || typeof j !== "object") j = {};
  j.c = j.c && typeof j.c === "object" ? j.c : {};
  return j;
}
function writeJournal(j) { try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(j)); } catch (e) {} }
function readPastSaved() {
  try { return JSON.parse(localStorage.getItem(PAST_KEY) || "null"); } catch (e) { return null; }
}
function readNightHold() {
  try { return JSON.parse(sessionStorage.getItem(NIGHT_HOLD_KEY) || "null"); } catch (e) { return null; }
}
function writeNightHold(roomCode) {
  if (!roomCode) return;
  try { sessionStorage.setItem(NIGHT_HOLD_KEY, JSON.stringify({ room: roomCode })); } catch (e) {}
}
function clearNightHold() {
  try { sessionStorage.removeItem(NIGHT_HOLD_KEY); } catch (e) {}
}
function pastJournal() {
  const live = readJournal();
  const day = G.localDay ? G.localDay() : "";
  const saved = readPastSaved();
  const hold = readNightHold();
  const holdSameRoom = !!(code && hold && hold.room === code);
  const past = G.pastBaseline ? G.pastBaseline(saved, live, day, holdSameRoom) : { day: day, c: Object.assign({}, live.c) };
  if (!saved || saved.day !== past.day || JSON.stringify(saved.c || {}) !== JSON.stringify(past.c || {})) {
    try { localStorage.setItem(PAST_KEY, JSON.stringify(past)); } catch (e) {}
  }
  if (code) writeNightHold(code);
  return past;
}
function syncJournal() {
  pastJournal();
  const j = readJournal();
  const dex = (S && S.dex) || {};
  let ch = false;
  Object.keys(dex).forEach((id) => {
    if (dex[id] > (j.c[id] || 0)) { j.c[id] = dex[id]; ch = true; }
  });
  if (S && S.P) Object.keys(S.P).forEach((pid) => {
    (S.P[pid].team || []).forEach((c) => {
      const lv = c.sh ? 3 : 2;
      if (lv > (j.c[c.id] || 0)) { j.c[c.id] = lv; ch = true; }
    });
  });
  if (ch) writeJournal(j);
  return j;
}
function phonePresent() {
  if (!room || !uid || !room.players || !room.players[uid]) return false;
  return room.players[uid].on !== false;
}
function phoneNeedsAct(stage) {
  const st = stage || currentStage();
  const mine = myInput();
  const p = me();
  let canInput = !!p;
  if (st === "catch") canInput = !!myWild();
  if (st === "camp") canInput = !!p;
  if (st === "battle" || st === "shop" || st === "map" || st === "event" || st === "intro") canInput = !!p;
  return G.needsAct ? G.needsAct({
    stage: st,
    hasPlayer: !!p,
    present: phonePresent(),
    canInput: canInput,
    hasInput: !!mine,
    hasWild: !!myWild(),
    sentToss: !!(S && sent["toss:" + S.a] != null),
    sentCamp: !!(S && (sent["camp:" + S.a] != null || (mine && typeof mine.q === "number")))
  }) : false;
}
function rememberGuidePlace() {
  if (!els.dex) return;
  guideScroll = els.dex.scrollTop || 0;
  const grid = els.dex.querySelector(".fg-grid");
  if (grid) guideGridScroll = grid.scrollTop || 0;
}
function fitGuideRows() {
  const grid = els.dex && els.dex.querySelector(".fg-grid");
  if (!grid) return;
  grid.style.maxHeight = "";
  const cell = grid.querySelector(".fg-cell");
  if (!cell || !els.dex) return;
  const dexBox = els.dex.getBoundingClientRect();
  const gridBox = grid.getBoundingClientRect();
  const avail = Math.floor(dexBox.bottom - gridBox.top - 4);
  const row = cell.getBoundingClientRect().height;
  const gap = parseFloat(getComputedStyle(grid).rowGap || getComputedStyle(grid).gap) || 0;
  if (!row || avail < row) return;
  const n = Math.max(1, Math.floor((avail + gap + 1) / (row + gap)));
  const h = n * row + Math.max(0, n - 1) * gap;
  grid.style.maxHeight = Math.floor(h) + "px";
}
function restoreGuidePlace() {
  if (!els.dex) return;
  fitGuideRows();
  const y = guideScroll;
  const gy = guideGridScroll;
  els.dex.scrollTop = y;
  const grid = els.dex.querySelector(".fg-grid");
  if (grid) grid.scrollTop = gy;
  requestAnimationFrame(() => {
    if (!els.dex || !dexOpen) return;
    fitGuideRows();
    els.dex.scrollTop = y;
    const again = els.dex.querySelector(".fg-grid");
    if (again) again.scrollTop = gy;
  });
}
function guideHistKind() {
  try { return history.state && history.state.wh; } catch (e) { return ""; }
}
function pushGuideHist(kind) {
  try {
    if (guideHistKind() === kind) return;
    history.pushState({ wh: kind }, "");
    guideHist++;
  } catch (e) {}
}
function collapseGuideHist() {
  try {
    const kind = guideHistKind();
    if (kind === "guide" || kind === "detail") history.replaceState({ wh: "room" }, "");
  } catch (e) {}
  guideHist = 0;
  roomHist = true;
}
function revealGuideAct() {
  const primary = els.view && els.view.querySelector("#aim-lock, #toss, #drum, button.btn-hero:not([disabled]), button.act[data-do='act:strike']:not([disabled]), button.btn-gold:not([disabled]), button.act:not([disabled]), button.opt, button.trail-stop, .huddle-go");
  if (!primary || !primary.getBoundingClientRect) return primary;
  const box = primary.getBoundingClientRect();
  if (box.top >= 0 && box.bottom <= window.innerHeight) return primary;
  if (box.bottom > window.innerHeight - 8) {
    try { window.scrollBy(0, Math.ceil(box.bottom - (window.innerHeight - 8))); } catch (e) {}
  }
  return primary;
}
function armRoomHist() {
  if (!code) return;
  if (guideHistKind() === "room") { roomHist = true; return; }
  if (roomHist && guideHistKind() !== "guide" && guideHistKind() !== "detail") return;
  try {
    history.pushState({ wh: "room" }, "");
    roomHist = true;
  } catch (e) {}
}
function setGuideOpen(on, fromHist) {
  if (on && phoneNeedsAct()) {
    paintGuideTurnCue(true);
    return;
  }
  if (!on) rememberGuidePlace();
  dexOpen = !!on;
  if (!dexOpen && !guideYielded) {
    guideDetail = "";
    guideHof = false;
  }
  els.dex.hidden = !dexOpen;
  document.body.classList.toggle("has-journal", dexOpen);
  document.body.classList.toggle("has-guide", dexOpen);
  els["dex-toggle"].setAttribute("aria-expanded", dexOpen ? "true" : "false");
  setText(els["dex-toggle"], dexOpen ? "Close guide" : "Field Guide");
  if (dexOpen) {
    hideGuideCue();
    guideYielded = false;
    guidePaintKey = "";
    if (!fromHist) {
      pushGuideHist("guide");
    }
    paintDex();
    restoreGuidePlace();
    const closeBtn = $("fg-close");
    if (closeBtn) focusNoScroll(closeBtn);
  } else if (!fromHist) {
    collapseGuideHist();
  }
}
function showGuideCue(text) {
  if (!els["guide-cue"]) return;
  els["guide-cue"].hidden = false;
  setText(els["guide-cue"], text || "Your turn");
}
function hideGuideCue() {
  if (!els["guide-cue"]) return;
  els["guide-cue"].hidden = true;
  setText(els["guide-cue"], "");
}
function stageTurnVisible() {
  return !!(els.turn && !els.turn.hidden && /Your turn/.test(els.turn.textContent || ""));
}
function paintGuideTurnCue(guideClosedItself) {
  /* The stage line already says Your turn. The extra bar is only for the
     moment the guide closed itself and that stage line is not on screen. */
  if (guideClosedItself && phoneNeedsAct() && !stageTurnVisible()) showGuideCue("Your turn");
  else hideGuideCue();
}
function syncGuideTurn(stage) {
  const need = phoneNeedsAct(stage);
  document.body.classList.toggle("needs-act", need);
  if (need) {
    const yielding = dexOpen;
    if (yielding) {
      rememberGuidePlace();
      guideYielded = true;
      dexOpen = false;
      els.dex.hidden = true;
      document.body.classList.remove("has-journal");
      document.body.classList.remove("has-guide");
      els["dex-toggle"].setAttribute("aria-expanded", "false");
      setText(els["dex-toggle"], "Field Guide");
      collapseGuideHist();
    }
    paintGuideTurnCue(yielding || guideYielded);
    const revealKey = (stage || currentStage()) + ":" + (S ? S.a : "");
    /* A new phase already starts at the top. Only pull the action back on
       screen when the Field Guide closed itself for this turn. */
    if (yielding) {
      try { window.scrollTo(0, 0); } catch (e4) {}
      try { fitMini(); } catch (e5) {}
      const primary = revealGuideAct();
      if (primary) guideRevealKey = revealKey;
      if (primary) focusNoScroll(primary);
    } else if (guideRevealKey !== revealKey) {
      guideRevealKey = revealKey;
    }
  } else {
    hideGuideCue();
    guideRevealKey = "";
    if (guideYielded && !dexOpen) guideYielded = false;
  }
  els["dex-toggle"].removeAttribute("aria-disabled");
}
function typeChip(typ) {
  const t = typeInfo(typ);
  return `<span class="typ-badge is-${esc(typ)}">${W.typeIcon ? W.typeIcon(typ) : ""}${esc(t.name)}</span>`;
}
function matchupLine(label, ids) {
  if (!ids || !ids.length) return `<p class="fg-mu"><b>${esc(label)}</b> None</p>`;
  return `<p class="fg-mu"><b>${esc(label)}</b> ${ids.map((id) => typeChip(id)).join(" ")}</p>`;
}
function holderLine(id) {
  const rows = G.holders ? G.holders(S, id) : [];
  if (!rows.length) return `<p class="fg-hold">Not on a team in this room</p>`;
  return `<p class="fg-hold">On a team: ${rows.map((r) => esc(r.name) + (r.nk ? " (" + esc(r.nk) + ")" : "")).join(", ")}</p>`;
}
function hofState() {
  let hof = E.emptyHof ? E.emptyHof() : { seen: {}, rare: {}, bestKo: null, bestTurns: null, bestCombo: 0, bestBurst: 0 };
  try { hof = Object.assign(hof, JSON.parse(localStorage.getItem("gn-halls-hof-v1") || "null") || {}); } catch (e) {}
  if (S && (S.stage === "victory" || S.stage === "defeat") && E.mergeHof) {
    const key = "hof:" + (S.t0 || 0) + ":" + (S.runs || 0);
    if (hof._k !== key) {
      hof = E.mergeHof(hof, { win: S.stage === "victory", crown: !!S.crown, dex: S.dex || {}, kos: (S.recap && S.recap.kos) || 0, turns: S.turns || 0, comboBest: S.comboBest || S.ecs || 0, tbs: S.tbs || 0 });
      hof._k = key;
      try { localStorage.setItem("gn-halls-hof-v1", JSON.stringify(hof)); } catch (e2) {}
    }
  }
  return hof;
}
function hostGuideBar() {
  const stage = currentStage();
  if (role !== "host") return "";
  if (stage === "lobby") {
    const save = readSave();
    return `<div class="fg-host" id="fg-host"><p class="fg-host-k">Host</p>` +
      `<button type="button" class="btn btn-gold" data-do="start" id="fg-start">Play</button>` +
      (save ? `<button type="button" class="btn btn-ghost" data-do="continue" id="fg-continue">Continue</button>` : "") +
      `<button type="button" class="btn btn-ghost" data-do="settings" id="fg-settings">Settings</button></div>`;
  }
  if (stage === "victory" || stage === "defeat") {
    const first = !!(S && S.recap && S.recap.first) || !!(S && S.cfg && S.cfg.m === "first");
    return `<div class="fg-host" id="fg-host"><p class="fg-host-k">Host</p>` +
      (first
        ? `<button type="button" class="btn btn-gold" data-do="full" id="fg-again">Start the full trail</button>`
        : `<button type="button" class="btn btn-gold" data-do="again" id="fg-again">Play again</button>`) +
      `</div>`;
  }
  return "";
}
function guideCell(c, journal) {
  const lv = G.groupLevel ? G.groupLevel(S, c.id) : ((S && S.dex && S.dex[c.id]) || 0);
  const known = lv >= 1;
  const word = G.groupWord ? G.groupWord(lv, c) : "";
  const name = known ? c.name : "Unknown";
  const art = W.art ? W.art(c.id, { still: true, sil: !known, shimmer: lv === 3 }) : "";
  return `<button type="button" class="dex-cell fg-cell${lv >= 2 ? " is-caught" : lv ? " is-seen" : " is-unknown"}${c.from ? " is-form" : ""}" data-fg="${esc(c.id)}" aria-label="${esc(name)}, ${esc(typeInfo(c.typ).name)}, ${esc(word)}">` +
    art + `<span class="fg-name">${esc(name)}</span>${typeChip(c.typ)}<em>${esc(word)}</em></button>`;
}
function guideDetailHtml(c, journal) {
  const lv = G.groupLevel ? G.groupLevel(S, c.id) : 0;
  const known = lv >= 1;
  const word = G.groupWord ? G.groupWord(lv, c) : "";
  const pers = G.personalLevel ? G.personalLevel(journal, c.id) : 0;
  const mu = G.matchups ? G.matchups(W, c.typ) : { strong: [], weak: [] };
  let html = `<div class="fg-detail" id="fg-detail" data-fg-id="${esc(c.id)}">` +
    `<button type="button" class="btn btn-ghost fg-back" id="fg-back">Back to list</button>` +
    `<div class="fg-detail-art">${W.art ? W.art(c.id, { still: true, sil: !known, shimmer: lv === 3 }) : ""}</div>` +
    `<h2 class="fg-detail-name">${known ? esc(c.name) : "Unknown"}</h2>` +
    typeChip(c.typ) +
    `<p class="fg-status"><b>This room:</b> ${esc(word)}</p>` +
    holderLine(c.id) +
    matchupLine("Strong against", mu.strong) +
    matchupLine("Weak to", mu.weak);
  if (known) {
    const mv = G.movePlain ? G.movePlain(W, c) : { name: c.move && c.move.name, text: "" };
    html += `<p class="fg-move"><b>Signature move:</b> ${esc(mv.name)}${mv.text ? " — " + esc(mv.text) : ""}</p>`;
    if (c.blurb) html += `<p class="fg-blurb">${esc(c.blurb)}</p>`;
    const line = G.evoLine ? G.evoLine(W, c.id) : [c.id];
    if (line.length > 1) {
      html += `<p class="fg-evo"><b>Evolution:</b> ` + line.map((id) => {
        const oc = creature(id);
        const olv = G.groupLevel ? G.groupLevel(S, id) : 0;
        return olv >= 1 && oc ? esc(oc.name) : "Unknown";
      }).join(" → ") + `</p>`;
    } else {
      html += `<p class="fg-evo"><b>Evolution:</b> Does not evolve</p>`;
    }
    html += `<p class="fine">HP ${esc(c.hp)} · Power ${esc(c.pow)} · Speed ${esc(c.spd)}</p>`;
  } else {
    html += `<p class="fg-move">Find this creature in a run to see its name, move, and evolution.</p>`;
  }
  html += `<p class="fg-personal"><b>This phone, past nights:</b> ${esc(G.personalWord ? G.personalWord(pers, c) : (pers ? "Seen" : "Not found"))}</p>`;
  html += `</div>`;
  return html;
}
function paintDex() {
  syncJournal();
  const j = pastJournal();
  const n = G.counts ? G.counts(W, S) : { total: (W.CREATURES || []).length, caught: 0, seen: 0, rare: 0, evolved: 0 };
  const pn = G.personalCounts ? G.personalCounts(W, j) : { caught: 0, seen: 0 };
  const hof = hofState();
  const seenHof = Object.keys(hof.seen || {}).length;
  const key = [
    guideTyp, guideCaught, guideDetail, guideHof ? "hof" : "list",
    JSON.stringify((S && S.dex) || {}),
    JSON.stringify(S && S.P ? Object.keys(S.P).map((pid) => [pid, (S.P[pid].team || []).map((c) => c.id + (c.nk || ""))]) : []),
    JSON.stringify(j.c || {}),
    role, currentStage(),
    n.caught, n.seen
  ].join("|");
  if (key === guidePaintKey && els.dex.querySelector(".fg")) {
    restoreGuidePlace();
    return;
  }
  rememberGuidePlace();
  guidePaintKey = key;
  const types = W.TYPE_ORDER || [];
  const filters = `<div class="fg-filters" role="toolbar" aria-label="Field Guide filters">` +
    `<div class="fg-filter-row" role="group" aria-label="Type">` +
    `<button type="button" class="fg-chip${guideTyp ? "" : " is-on"}" data-fg-typ="" aria-pressed="${guideTyp ? "false" : "true"}">All types</button>` +
    types.map((id) => `<button type="button" class="fg-chip is-${esc(id)}${guideTyp === id ? " is-on" : ""}" data-fg-typ="${esc(id)}" aria-pressed="${guideTyp === id ? "true" : "false"}">${W.typeIcon ? W.typeIcon(id) : ""}${esc(typeInfo(id).name)}</button>`).join("") +
    `</div><div class="fg-filter-row" role="group" aria-label="Caught">` +
    `<button type="button" class="fg-chip${guideCaught ? "" : " is-on"}" data-fg-caught="" aria-pressed="${guideCaught ? "false" : "true"}">All</button>` +
    `<button type="button" class="fg-chip${guideCaught === "caught" ? " is-on" : ""}" data-fg-caught="caught" aria-pressed="${guideCaught === "caught" ? "true" : "false"}">Caught</button>` +
    `<button type="button" class="fg-chip${guideCaught === "open" ? " is-on" : ""}" data-fg-caught="open" aria-pressed="${guideCaught === "open" ? "true" : "false"}">Not caught</button>` +
    `</div></div>`;
  let body = "";
  if (guideHof) {
    body = `<div class="hof-block" id="fg-hof"><p class="section-label">Hall of Fame</p>` +
      `<p>This phone</p>` +
      `<p>Discovered ${seenHof} / ${n.total}</p>` +
      `<p>Cleanest Wild Crown: ${hof.bestKo == null ? "—" : hof.bestKo + " KOs"}</p>` +
      `<p>Fastest win: ${hof.bestTurns == null ? "—" : hof.bestTurns + " turns"}</p>` +
      `<p>Combo streak: ${hof.bestCombo || 0}</p>` +
      `<p>Team Bursts: ${hof.bestBurst || 0}</p>` +
      `<button type="button" class="btn btn-ghost" id="fg-hof-back">Back to Field Guide</button></div>`;
  } else if (guideDetail && creature(guideDetail)) {
    body = guideDetailHtml(creature(guideDetail), j);
  } else {
    const list = G.filterList ? G.filterList(W, S, { typ: guideTyp, caught: guideCaught }) : (W.CREATURES || []);
    body = `<div class="dex-grid fg-grid">${list.map((c) => guideCell(c, j)).join("")}</div>` +
      (list.length ? "" : `<p class="fine">No creatures match these filters.</p>`);
  }
  els.dex.innerHTML = `<div class="fg" id="fg">` +
    `<div class="fg-top"><h2 class="fg-title" id="fg-title">Field Guide</h2>` +
    `<button type="button" class="btn btn-ghost" id="fg-close">Close</button></div>` +
    `<p class="fg-room"><b>This room:</b> ${n.caught} caught · ${n.seen} seen · ${n.rare} rare · ${n.evolved} evolved</p>` +
    `<p class="fg-phone"><b>This phone, past nights:</b> ${pn.caught} caught · ${pn.seen} seen</p>` +
    hostGuideBar() +
    (guideDetail ? "" : `<div class="fg-tabs"><button type="button" class="fg-chip${!guideHof ? " is-on" : ""}" id="fg-tab-list">Creatures</button>` +
    `<button type="button" class="fg-chip${guideHof ? " is-on" : ""}" id="fg-tab-hof">Hall of Fame</button></div>`) +
    (guideHof || guideDetail ? "" : filters) +
    body +
    `</div>`;
  restoreGuidePlace();
}
function openGuideDetail(id) {
  if (!creature(id)) return;
  rememberGuidePlace();
  guideHof = false;
  guideDetail = id;
  guidePaintKey = "";
  paintDex();
  const back = $("fg-back");
  if (back) focusNoScroll(back);
}
function closeGuideDetail(fromHist) {
  if (!guideDetail) return;
  guideDetail = "";
  guidePaintKey = "";
  paintDex();
  restoreGuidePlace();
}

/* ---------- host loop ---------- */
function hostCtx() {
  const h = halls();
  const force = {};
  if (EMULATOR) {
    if (window.__hallsCatch === true || window.__hallsCatch === false) force.catch = window.__hallsCatch;
    if (typeof window.__hallsQuality === "number") force.quality = window.__hallsQuality;
    if (window.__hallsShimmer) force.shimmer = true;
    if (typeof window.__hallsBossMul === "number") force.bossMul = window.__hallsBossMul;
    if (window.__hallsSight) force.sight = true;
    if (typeof window.__hallsEnc === "string") force.enc = window.__hallsEnc;
  }
  return {
    now: serverNow(),
    players: ctxPlayers().players,
    inputs: h.in || {},
    cfg: h.cfg || {},
    nicks: h.nick || {},
    partners: h.pt || {},
    gifts: h.gift || {},
    fast: fast(),
    force
  };
}
async function hostWrite(next, extra) {
  busy = true;
  /* v5e cue bus: every new state carries a cue a few hundred ms ahead on the server clock */
  if (next && (!S || next.a !== S.a || !next.cue)) next.cue = { a: next.a, at: Math.round(serverNow()) + CUE_LEAD };
  const raw = JSON.stringify(E.publicState ? E.publicState(next) : next);
  const patch = Object.assign({
    "halls/s": raw,
    "halls/stage": E.mirrorStage ? E.mirrorStage(next.stage) : next.stage,
    "halls/a": next.a,
    "halls/turn": next.turn || null,
    "halls/endsAt": next.endsAt || null,
    "halls/hb": serverTimestamp()
  }, extra || {});
  try {
    await update(ref(db, roomPath()), patch);
    lastHb = Date.now();
    S = next; sRaw = raw;
    maybeAutosave(next);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    busy = false;
  }
}
async function startRun(over) {
  if (role !== "host") return;
  const ctx = hostCtx();
  if (over) ctx.cfg = Object.assign({}, ctx.cfg, over);
  if (!ctx.players.length) { setError("Wait for at least one player to join."); return; }
  const next = E.newRun(S || {}, ctx);
  next.sk = typeof halls().start === "number" ? halls().start : 0;
  sent = {};
  sel = -1;
  tossItem = "";
  await hostWrite(next);
}
/* Room lifecycle (gn-life.js): Pause / Quit, Play again, follow the TV. */
function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = currentStage();
  const over = st === "victory" || st === "defeat";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: "halls", stage: st,
    inGame: st !== "lobby" && !over, over,
    isHost: role === "host", name: myName,
    anon: !auth.currentUser || !!auth.currentUser.isAnonymous,
    now: serverNow, node: "halls",
    write: (patch) => update(ref(db, roomPath()), patch),
    shift: (lp) => {
      const patch = window.GnLife._shiftPatch(lp);
      const raw = room && room.halls && room.halls.s;
      if (typeof raw === "string" && raw) {
        try {
          const stt = JSON.parse(raw);
          if (stt && typeof stt.endsAt === "number" && stt.endsAt > lp.at) {
            stt.endsAt += lp.ms;
            patch["halls/s"] = JSON.stringify(stt);
            patch["halls/endsAt"] = stt.endsAt;
          }
        } catch (e) {}
      }
      return patch;
    }
  });
}

function hostLoop() {
  if (role !== "host" || !room || busy || !code) return;
  if (window.GnLife && window.GnLife.frozen()) return;
  const h = halls();
  const stage = currentStage();
  const startAt = typeof h.start === "number" ? h.start : 0;
  if ((stage === "lobby" || stage === "victory" || stage === "defeat") && startAt && startAt > ((S && S.sk) || 0)) {
    startRun();
    return;
  }
  const contAt = typeof h.cont === "number" ? h.cont : 0;
  if (stage === "lobby" && contAt && contAt > ((S && S.ck) || 0)) {
    continueRun();
    return;
  }
  if (S && stage !== "lobby" && EMULATOR && typeof window.__hallsMutate === "function") {
    /* emulator-only test hook: one-shot edit of the host's state */
    const f = window.__hallsMutate; window.__hallsMutate = null;
    try { f(S, serverNow()); hostWrite(JSON.parse(JSON.stringify(S))); } catch (e) { setError("test hook: " + e.message); }
    return;
  }
  if (S && stage !== "lobby") {
    let next = null;
    try { next = E.tick(S, hostCtx()); } catch (e) { setError("The game hit a snag: " + (e && e.message)); }
    if (next) { hostWrite(next); return; }
  }
  if (Date.now() - lastHb > 3000) {
    lastHb = Date.now();
    update(ref(db, roomPath("halls")), { hb: serverTimestamp() }).catch(() => {});
  }
}
function maybeTakeOver() {
  if (role === "host" || !room || !code || !S) return;
  const stage = currentStage();
  if (stage === "lobby") return;
  const h = halls();
  const hostId = room.hostId;
  const on = h.on || {};
  const hostHere = hostId && room.players && room.players[hostId] && on[hostId] !== false;
  const hbOld = typeof h.hb === "number" && serverNow() - h.hb > 12000;
  if (hostHere && !hbOld) { staleSince = 0; return; }
  if (!staleSince) { staleSince = Date.now(); return; }
  if (Date.now() - staleSince < 3000) return;
  const present = playerRows().filter((r) => r.on && r.pid !== hostId);
  if (!present.length || present[0].pid !== uid) return;
  staleSince = Date.now() + 6000;
  set(ref(db, roomPath("hostId")), uid).then(() => {
    setError("");
    lastHb = 0;
  }).catch(() => {});
}

/* ---------- actions ---------- */
async function writeInput(payload) {
  if (!S) return false;
  const a0 = S.a;
  try {
    await set(ref(db, roomPath("halls/in/" + uid)), Object.assign({ a: a0 }, payload));
    setError("");
    return true;
  } catch (e) {
    /* A fast double tap can land after the turn already moved on; that isn't an error for the player. */
    if (!S || S.a !== a0 || myInput()) return false;
    setError(friendlyError(e));
    return false;
  }
}
function onView(event) {
  const btn = event.target.closest && event.target.closest("[data-do]");
  if (!btn || btn.disabled) return;
  const parts = btn.getAttribute("data-do").split(":");
  const what = parts[0];
  if (what === "hint") {
    const seen = tipsSeen();
    seen[parts[1]] = "done";
    try { localStorage.setItem(TIPS_KEY, JSON.stringify(seen)); } catch (e) {}
    const el = document.querySelector('.wh-hint[data-hint="' + parts[1] + '"]');
    if (el) el.remove();
    return;
  }
  if (what === "fold") {
    moreOpen = moreOpen === parts[1] ? "" : parts[1];
    document.querySelectorAll(".wh-fold").forEach((el) => {
      const on = el.getAttribute("data-fold") === moreOpen;
      el.classList.toggle("is-open", on);
      const btn = el.querySelector(".wh-fold-btn");
      if (btn) btn.setAttribute("aria-expanded", on ? "true" : "false");
    });
    const panel = $("opts-panel");
    if (panel && parts[1] === "opts") {
      panel.classList.toggle("is-shut", moreOpen !== "opts" && moreOpen !== "settings");
      menuBeep("ok");
      if (moreOpen === "opts" || moreOpen === "settings") writeMenu(lobbyItems(readSave()).indexOf("settings"));
    }
    return;
  }
  if (what === "swapui") {
    swapOpen = !swapOpen;
    moreOpen = swapOpen ? "team" : (moreOpen === "team" ? "" : moreOpen);
    document.querySelectorAll(".wh-fold").forEach((el) => {
      const on = el.getAttribute("data-fold") === moreOpen;
      el.classList.toggle("is-open", on);
      const btn = el.querySelector(".wh-fold-btn");
      if (btn) btn.setAttribute("aria-expanded", on ? "true" : "false");
    });
    const sh = $("swap-hint");
    if (sh) sh.hidden = !swapOpen;
    return;
  }
  if (what === "opts-back" || what === "modes-back") { moreOpen = ""; menuBeep("ok"); viewKey = ""; render(); return; }
  if (what === "settings" || what === "modes") { moreOpen = moreOpen === "settings" || moreOpen === "opts" || moreOpen === "modes" ? "" : "settings"; menuBeep("ok"); writeMenu(lobbyItems(readSave()).indexOf("settings")); viewKey = ""; render(); return; }
  if (what === "mode") { applyMode(parts[1]); return; }
  if (what === "start") { if (role === "host") { menuBeep("ok"); startRun(); } return; }
  if (what === "continue") { if (role === "host") { menuBeep("ok"); continueRun(); } return; }
  if (what === "save") { manualSave(); return; }
  if (what === "again") { if (role === "host") startRun(); return; }
  if (what === "full") {
    if (role !== "host") return;
    const cfg = Object.assign({ d: "standard", l: 6 }, halls().cfg || {}, { m: "free" });
    set(ref(db, roomPath("halls/cfg")), cfg).catch(() => {});
    startRun({ m: "free" });
    return;
  }
  if (what === "claim") { claimHost(); return; }
  if (what === "rx") { sendRx(parts[1]); return; }
  if (what === "cfgd" || what === "cfgl" || what === "cfgm") {
    if (role !== "host") return;
    lastModeApplied = code; /* a hand pick wins over the remembered mode */
    const cfg = Object.assign({ d: "standard", l: 6 }, halls().cfg || {});
    if (what === "cfgd") cfg.d = parts[1]; else if (what === "cfgl") cfg.l = parts[1] === "4" ? 4 : 6; else cfg.m = parts[1] === "daily" ? "daily" : parts[1] === "first" ? "first" : "free";
    /* One source of truth: picking a difficulty or length leaves First Trail, so Start runs what the label says. */
    if ((what === "cfgd" || what === "cfgl") && cfg.m === "first") cfg.m = "free";
    set(ref(db, roomPath("halls/cfg")), cfg).catch((e) => setError(friendlyError(e)));
    const picked = window.HallsTitle && HallsTitle.modeOf && HallsTitle.modeOf(cfg);
    if (picked && HallsTitle.writeMode) HallsTitle.writeMode(picked.id);
    return;
  }
  if (what === "ptclear") {
    try { localStorage.removeItem(PARTNER_KEY); } catch (e) {}
    ptSent = "";
    remove(ref(db, roomPath("halls/pt/" + uid))).catch(() => {});
    viewKey = ""; render();
    return;
  }
  if (what === "mg") {
    const p = me();
    const i = parseInt(parts[2], 10);
    const c = p && p.team[i];
    if (!c) return;
    if (parts[1] === "pt") {
      const cur = readPartner();
      if (cur && cur.id === c.id && !!cur.sh === !!c.sh) { try { localStorage.removeItem(PARTNER_KEY); } catch (e) {} remove(ref(db, roomPath("halls/pt/" + uid))).catch(() => {}); }
      else { try { localStorage.setItem(PARTNER_KEY, JSON.stringify({ id: c.id, sh: c.sh ? 1 : 0, n: c.nk || "", lv: c.lv || 1, xp: c.xp || 0 })); } catch (e) {} }
      ptSent = ""; sendPartner();
      beep(660, 70);
    } else {
      const k = parts[1] + ":" + i;
      manage = manage === k ? "" : k;
    }
    viewKey = ""; render();
    return;
  }
  if (what === "gift") {
    const i = parseInt(parts[1], 10);
    manage = "";
    set(ref(db, roomPath("halls/gift/" + uid)), { s: String(i), to: parts.slice(2).join(":"), at: serverTimestamp() }).catch((e) => setError(friendlyError(e)));
    beep(700, 80);
    viewKey = ""; render();
    return;
  }
  if (what === "big") { try { localStorage.setItem(BIG_KEY, readBig() ? "off" : "on"); } catch (e) {} paintBig(); viewKey = ""; render(); return; }
  if (what === "citem") {
    /* v5d: pick a cart item in place so a drum or toss already in progress isn't restarted. */
    campItem = campItem === parts[1] ? "" : parts[1];
    document.querySelectorAll('[data-do^="citem:"]').forEach((b) => b.classList.toggle("is-on", b.getAttribute("data-do") === "citem:" + campItem));
    const fine = $("citem-fine");
    if (fine) { const it = campItem && W.ITEMS[campItem]; fine.textContent = it ? it.text : ""; fine.hidden = !it; }
    return;
  }
  if (what === "titem") { tossItem = tossItem === parts[1] ? "" : parts[1]; const box = $("mini"); render(); void box; return; }
  if (what === "vote") { writeInput({ k: "vote", v: parts[1] }); beep(600, 60); return; }
  if (what === "buy") { writeInput({ k: "buy", v: parts[1] }); beep(600, 60); return; }
  if (what === "slot") {
    const i = parseInt(parts[1], 10);
    if (swapOpen) {
      const p = me();
      if (!p) return;
      /* Rules only allow a, k, v, s, q, x: the swap target rides in s. */
      const payload = { k: "act", v: "swap", s: String(Math.max(0, i)) };
      writeInput(payload);
      beep(520, 60);
      swapOpen = false;
      return;
    }
    sel = i;
    viewKey = "";
    render();
    return;
  }
  if (what === "act") {
    const p = me();
    if (!p) return;
    let s = sel;
    const payload = { k: "act", v: parts[1], s: String(Math.max(0, s)) };
    /* v8.2: rules only allow a, k, v, s, q, x on an input. The move index rides in q, the swap target in s. */
    if (parts[1] === "sig" && parts[2] != null) payload.q = Math.max(0, Math.min(3, parseInt(parts[2], 10) || 0));
    if (parts[1] === "swap") {
      const dest = parts[2] != null ? parseInt(parts[2], 10) : (p.team || []).findIndex((t, i) => t && t.hp > 0 && i !== s);
      payload.s = String(Math.max(0, dest));
    }
    /* A knocked-out player's Cheer is the v8.2 Spirit Cheer. */
    if (parts[1] === "cheer" && E.living && !E.living(p.team).length) payload.v = "scheer";
    if (parts[1] === "item") {
      payload.x = parts[2];
      if (parts[2] === "seed" && !(p.team[s] && p.team[s].hp <= 0)) {
        const d = p.team.findIndex((c) => c.hp <= 0);
        if (d >= 0) payload.s = String(d);
      }
    }
    if (parts[1] === "wisp" || parts[1] === "cheer" || parts[1] === "sbreak" || parts[1] === "item") sent["spirit:" + S.a] = 1;
    /* Ignore duplicate taps for the same turn. */
    const ak = "act:" + S.a;
    if (sent[ak] || myInput()) return;
    sent[ak] = 1;
    writeInput(payload).then((ok) => { if (!ok && S && sent[ak] && !myInput()) delete sent[ak]; });
    beep(520, 60);
  }
}

/* ---------- join / roles ---------- */
function showRole() {
  armRoomHist();
  const next = room && room.hostId === uid ? "host" : "player";
  if (next === role) return;
  role = next;
  viewKey = "";
  showOnly("play");
}
async function claimHost() {
  if (!code) return;
  syncUid();
  try {
    await set(ref(db, roomPath("hostId")), uid);
    setError("");
  } catch (e) {
    setError("Someone is already hosting, and the game has started.");
  }
}
async function leaveRoom() {
  const was = code;
  const wasHost = role === "host";
  localStorage.removeItem(PLAYER_KEY);
  dexOpen = false;
  guideDetail = "";
  guideHof = false;
  guideScroll = 0;
  guideGridScroll = 0;
  roomHist = false;
  guideHist = 0;
  clearNightHold();
  document.body.classList.remove("has-journal", "has-guide", "needs-act");
  if (els.dex) els.dex.hidden = true;
  hideGuideCue();
  showCodeInUrl("");
  showGate("");
  if (!was) return;
  try {
    await set(ref(db, "rooms/" + was + "/halls/on/" + uid), false);
    if (wasHost) await remove(ref(db, "rooms/" + was + "/hostId"));
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
}
/* Phone-hosted room, like the other games (quickhost.js): the home "On the TV"
   tile opens this page with no room, the phone makes one and hosts it, and
   "Show on TV" pairs a TV by the code that TV shows. */
let qh = null;
function paintQuick(stage) {
  const slot = els["qh-slot"];
  const on = role === "host" && stage === "lobby" && !room.tvId;
  if (!slot || (!on && slot.hidden)) return;
  if (!on) { slot.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slot, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
  if (qh) go(qh); else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}
async function quickHost() {
  try {
    const mod = qh || await import("../quickhost.js");
    qh = mod;
    if (!mod.wantsQuickHost()) return false;
    els.connect.hidden = false;
    const next = await mod.quickHostRoom("halls");
    uid = (await mod.settledUid()) || uid;
    els.connect.hidden = true;
    if (await joinRoom(next, mod.hostName(), true)) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  els.connect.hidden = true;
  showGate(els.error.textContent);
  return false;
}
function showGate(message) {
  role = "";
  code = "";
  room = null;
  S = null; sRaw = ""; viewKey = "";
  if (unwatch) { unwatch(); unwatch = null; }
  if (unConnected) { unConnected(); unConnected = null; }
  stopMini();
  setError(message);
  showOnly("gate");
  els["join-submit"].disabled = !uid;
  setText(els["join-submit"], "Join");
}
function showCodeInUrl(value) {
  try {
    const url = new URL(location.href);
    if (value) url.searchParams.set("room", value); else url.searchParams.delete("room");
    history.replaceState(null, "", url);
  } catch (e) {}
}
function markPresent() {
  if (!code || !uid) return;
  const onRef = ref(db, roomPath("halls/on/" + uid));
  set(onRef, true).catch(() => {});
  try { onDisconnect(onRef).set(false); } catch (e) {}
  /* New phones (no finished runs yet) ask the TV for the First Trail. */
  set(ref(db, roomPath("halls/fresh/" + uid)), readRecord().runs === 0).catch(() => {});
}
async function joinRoom(value, name, wantHost) {
  syncUid();
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  if (data.game !== "halls") {
    const url = new URL("../room/index.html?room=" + value + "&name=" + encodeURIComponent(name), location.href);
    if (EMULATOR) url.searchParams.set("emu", "1");
    location.replace(url.href);
    return true;
  }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  await set(mineRef, { name, joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(), ...iconField() });
  let hostId = data.hostId || "";
  let note = "";
  if (!hostId || (wantHost && hostId !== uid)) {
    try {
      await set(ref(db, "rooms/" + value + "/hostId"), uid);
      hostId = uid;
    } catch (e) {
      if (wantHost) note = "Someone is already hosting, and the game has started. You're in as a player.";
    }
  }
  role = "";
  code = value;
  myName = name;
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  showRole();
  document.title = name + " · " + value;
  setError(note);
  markPresent();
  if (unConnected) unConnected();
  unConnected = onValue(ref(db, ".info/connected"), (s) => { if (s.val() === true) markPresent(); });
  watchRoom();
  return true;
}
async function onJoin(event) {
  event.preventDefault();
  if (!uid) return;
  const value = normalizeCode(els["join-code"].value);
  const name = rawName(els["join-name"].value);
  els["join-code"].value = value;
  if (value.length !== 4) { setError("Enter the 4-letter room code."); return; }
  if (!name) { setError("Add a name."); return; }
  els["join-submit"].disabled = true;
  setText(els["join-submit"], "Joining…");
  try {
    await joinRoom(value, name, els["join-host"].checked);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    setText(els["join-submit"], "Join");
    els["join-submit"].disabled = !uid;
  }
}
function watchRoom() {
  if (unwatch) unwatch();
  const watching = code;
  unwatch = onValue(ref(db, roomPath()), (snap) => {
    if (watching !== code) return;
    if (!snap.exists()) { dropRoom("That room is gone."); return; }
    room = snap.val() || {};
    if (isExpired(room.createdAt)) { dropRoom("That room has expired."); return; }
    if (room.players && !room.players[uid] && myName) {
      set(ref(db, roomPath("players/" + uid)), { name: myName, joined: serverTimestamp(), ...iconField() }).catch(() => {});
    }
    showRole();
    try { parseState(); } catch (e) {}
    if (role === "host") hostLoop();
    try {
      render();
      sendPartner();
      lifeSync();
    } catch (e) {}
  }, () => setError("Lost the room connection. Check your connection."));
}
function dropRoom(message) {
  localStorage.removeItem(PLAYER_KEY);
  showCodeInUrl("");
  showGate(message);
}

function bind() {
  els["join-form"].addEventListener("submit", onJoin);
  els["join-code"].addEventListener("input", () => {
    const next = normalizeCode(els["join-code"].value);
    if (els["join-code"].value !== next) els["join-code"].value = next;
  });
  els.view.addEventListener("click", onView);
  document.addEventListener("keydown", (event) => {
    if (role !== "host" || currentStage() !== "lobby") return;
    if (moreOpen === "opts" || moreOpen === "modes" || moreOpen === "settings") {
      if (event.key === "Escape" || event.keyCode === 27) { moreOpen = ""; viewKey = ""; render(); event.preventDefault(); }
      return;
    }
    const save = readSave();
    const items = lobbyItems(save);
    const key = event.key || "";
    const kc = event.keyCode;
    if (key === "ArrowDown" || kc === 40) { menuI = (menuI + 1) % items.length; writeMenu(menuI); menuBeep("menu"); viewKey = ""; render(); event.preventDefault(); }
    else if (key === "ArrowUp" || kc === 38) { menuI = (menuI - 1 + items.length) % items.length; writeMenu(menuI); menuBeep("menu"); viewKey = ""; render(); event.preventDefault(); }
    else if (key === "Enter" || kc === 13) {
      const id = items[menuI];
      if (id === "start") startRun();
      else if (id === "continue") continueRun();
      else if (id === "settings" || id === "opts" || id === "modes") { moreOpen = "settings"; viewKey = ""; render(); }
      menuBeep("ok");
      event.preventDefault();
    }
  });
  els.view.addEventListener("submit", (ev) => {
    const f = ev.target.closest && ev.target.closest("[data-form]");
    if (!f) return;
    ev.preventDefault();
    const i = parseInt(f.getAttribute("data-form").split(":")[1], 10);
    const input = f.querySelector("input");
    const n = String((input && input.value) || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 12);
    manage = "";
    set(ref(db, roomPath("halls/nick/" + uid)), { s: String(i), n, at: serverTimestamp() }).catch((e) => setError(friendlyError(e)));
    const pt = readPartner();
    const c = me() && me().team[i];
    if (pt && c && pt.id === c.id && !!pt.sh === !!c.sh) {
      try { localStorage.setItem(PARTNER_KEY, JSON.stringify({ id: pt.id, sh: pt.sh, n })); } catch (e) {}
      ptSent = ""; sendPartner();
    }
    viewKey = ""; render();
  });
  if (els["save-run"]) els["save-run"].addEventListener("click", () => { manualSave(); });
  /* Wild Halls' own ? card: three picture steps. Runs before the hub's shared rules dialog (capture phase). */
function openRules() {
  let dlg = $("wh-rules");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "wh-rules";
    dlg.className = "wh-rules";
    dlg.setAttribute("aria-labelledby", "wh-rules-h");
    document.body.appendChild(dlg);
  }
  const step = (n, art, title, text) => `<li class="wh-rule"><span class="wh-rule-n">${n}</span><span class="wh-rule-art">${art}</span><span class="wh-rule-tx"><b>${title}</b><small>${text}</small></span></li>`;
  dlg.innerHTML = `<form method="dialog"><h2 id="wh-rules-h">How to play</h2><ol class="wh-rule-list">` +
    step(1, `<span class="tv-lan-mini big"></span>`, "Catch", "Play the quick throw game on your phone to catch creatures.") +
    step(2, `<span class="huddle-ico">${ico("sword")}${ico("shield")}${ico("star")}</span>`, "Fight halls together", "Vote a path, then team up on each boss. Watch NEXT on the TV. Hit its weakness for a CRIT.") +
    step(3, ico("crown"), "Win and Evolve", "Level Up and Evolve your team. Beat the last boss to win.") +
    `</ol><p class="fine wh-rule-join">Join: scan the TV's QR code or type its room code.</p><button class="btn btn-gold" value="close">Got it</button></form>`;
  if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute("open", "");
}
document.addEventListener("click", (ev) => {
  const b = ev.target && ev.target.closest ? ev.target.closest("#open-rules") : null;
  if (!b) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  openRules();
}, true);
/* Leave room takes two taps: the first arms it, a second tap 0.4-5 s later leaves. A fast double-tap never leaves. */
let leaveArmed = 0, leaveTimer = 0;
function disarmLeave() {
  leaveArmed = 0; clearTimeout(leaveTimer);
  els.leave.classList.remove("is-armed");
  setText(els.leave, "Leave room");
  els.leave.setAttribute("aria-label", "Leave room");
}
els.leave.addEventListener("click", () => {
  const now = Date.now();
  if (leaveArmed && now - leaveArmed < 400) return;
  if (leaveArmed) { disarmLeave(); leaveRoom(); return; }
  leaveArmed = now;
  els.leave.classList.add("is-armed");
  setText(els.leave, "Tap again to leave");
  els.leave.setAttribute("aria-label", "Confirm: tap again to leave the room");
  clearTimeout(leaveTimer);
  leaveTimer = setTimeout(disarmLeave, 5000);
});
  els["dex-toggle"].addEventListener("click", () => {
    if (dexOpen) setGuideOpen(false);
    else setGuideOpen(true);
  });
  els.dex.addEventListener("click", (ev) => {
    const hostBtn = ev.target.closest && ev.target.closest("[data-do]");
    if (hostBtn) {
      const what = (hostBtn.getAttribute("data-do") || "").split(":")[0];
      if (what === "settings") {
        setGuideOpen(false);
        moreOpen = "settings";
        viewKey = "";
        render();
        return;
      }
      onView({ target: hostBtn });
      return;
    }
    const cell = ev.target.closest && ev.target.closest(".fg-cell[data-fg]");
    if (cell) { openGuideDetail(cell.getAttribute("data-fg")); return; }
    const typBtn = ev.target.closest && ev.target.closest("[data-fg-typ]");
    if (typBtn) {
      guideTyp = typBtn.getAttribute("data-fg-typ") || "";
      guidePaintKey = "";
      paintDex();
      return;
    }
    const caughtBtn = ev.target.closest && ev.target.closest("[data-fg-caught]");
    if (caughtBtn) {
      guideCaught = caughtBtn.getAttribute("data-fg-caught") || "";
      guidePaintKey = "";
      paintDex();
      return;
    }
    if (ev.target.closest && ev.target.closest("#fg-close")) { setGuideOpen(false); return; }
    if (ev.target.closest && (ev.target.closest("#fg-back") || ev.target.closest("#fg-hof-back"))) {
      if (guideDetail) closeGuideDetail(false);
      else { guideHof = false; guidePaintKey = ""; paintDex(); }
      return;
    }
    if (ev.target.closest && ev.target.closest("#fg-tab-hof")) {
      rememberGuidePlace();
      guideHof = true;
      guideDetail = "";
      guidePaintKey = "";
      paintDex();
      return;
    }
    if (ev.target.closest && ev.target.closest("#fg-tab-list")) {
      guideHof = false;
      guidePaintKey = "";
      paintDex();
      restoreGuidePlace();
    }
  });
  window.addEventListener("popstate", () => {
    if (!code) return;
    if (dexOpen && guideDetail) {
      closeGuideDetail(true);
      pushGuideHist("guide");
      return;
    }
    if (dexOpen) {
      guideHist = 0;
      setGuideOpen(false, true);
      return;
    }
    armRoomHist();
  });
  window.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (guideDetail) { ev.preventDefault(); closeGuideDetail(false); return; }
    if (dexOpen) { ev.preventDefault(); setGuideOpen(false); }
  });
  els["sound-toggle"].addEventListener("click", () => {
    soundLevel = (soundLevel + 1) % 4;
    writeSoundLevel(soundLevel);
    soundOn = soundLevel > 0;
    paintSound();
    kickWake();
    if (soundOn) beep(660, 80);
  });
  paintSound();
  paintBig();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && code) { markPresent(); lastHb = 0; } try { keepAwake(currentStage()); } catch (e) {} });
  ["pointerdown", "mousedown", "touchstart", "touchend", "keydown", "keyup", "click"].forEach((ev) => {
    document.addEventListener(ev, kickWake, true);
  });
  setInterval(() => {
    if (!room || !code) return;
    const stage = currentStage();
    if (role === "host") hostLoop(); else maybeTakeOver();
    try { paintLive(stage); } catch (e) {}
    try { syncGuideTurn(stage); } catch (e3) {}
    try { parkSignInNudge(stage); } catch (e2) {}
  }, 250);
}

function queryJoin() {
  const params = new URLSearchParams(location.search);
  return { code: normalizeCode(params.get("room") || params.get("code") || ""), name: rawName(params.get("name") || "") };
}
async function resume() {
  const saved = readJson(PLAYER_KEY, null);
  if (saved && /^[A-Z]{4}$/.test(saved.code) && cleanName(saved.name)) {
    try {
      const data = (await get(ref(db, "rooms/" + saved.code))).val();
      if (data && data.life && data.life.closed) {
        localStorage.removeItem(PLAYER_KEY);
        return false;
      }
      if (await joinRoom(saved.code, cleanName(saved.name))) return true;
    } catch (e) {}
    localStorage.removeItem(PLAYER_KEY);
  }
  return false;
}
function settleAuth() {
  if (typeof auth.authStateReady !== "function") return Promise.resolve();
  return auth.authStateReady().then(() => new Promise((resolve) => setTimeout(resolve, 400))).catch(() => {});
}
function syncUid() {
  const user = auth.currentUser;
  if (user && user.uid) uid = user.uid;
  return uid;
}

function boot() {
  bind();
  onUser((snap) => { if (snap && snap.uid) uid = snap.uid; });
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    serverOffset = typeof snap.val() === "number" ? snap.val() : 0;
    if (!offsetKnown) { offsetKnown = true; offsetResolve(serverOffset); }
  });
  const query = queryJoin();
  if (query.code) els["join-code"].value = query.code;
  if (query.name) els["join-name"].value = query.name;
  ensureUser().then(async (user) => {
    uid = user.uid;
    await offsetReady;
    await settleAuth();
    syncUid();
    els.connect.hidden = true;
    if (query.code) {
      try {
        const snap = await get(ref(db, "rooms/" + query.code));
        const data = snap.val();
        const saved = readJson(PLAYER_KEY, null);
        const isHost = snap.exists() && data && data.hostId === uid;
        const inRoom = snap.exists() && data && data.players && data.players[uid];
        const name = query.name || (saved && saved.code === query.code ? cleanName(saved.name) : "") ||
          (inRoom ? cleanName(data.players[uid].name) : "") || (isHost ? cleanName(displayName()) || "Host" : "");
        if (name && await joinRoom(query.code, name)) return;
      } catch (e) {
        setError(friendlyError(e));
      }
      showGate(els.error.textContent);
      els["join-code"].value = query.code;
      if (query.name) els["join-name"].value = query.name;
      else els["join-name"].focus();
      return;
    }
    if (await quickHost()) return;
    if (!(await resume())) showGate("");
  }).catch((error) => {
    els.connect.hidden = true;
    showGate(friendlyError(error));
    els["join-submit"].disabled = true;
  });
}

boot();
