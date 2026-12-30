/* Bet the Board phone controller (ES module, Firebase 13.4.0). */
import { db, ensureUser, displayName, cleanName, EMULATOR } from "../../auth.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import {
  wantsQuickHost, createHostRoom, INIT, normalizeCode
} from "../quickhost.js";

const E = window.WagersEngine;
const $ = (id) => document.getElementById(id);
const els = {};
[
  "connect", "error", "gate", "gate-art", "join-form", "join-code", "join-name",
  "lobby", "lobby-code", "lobby-note", "lobby-roster", "lobby-host-bar", "host-start",
  "lobby-settings", "lobby-settings-panel", "lobby-settings-close", "leave-btn",
  "play", "p-round", "p-timer", "p-bank", "p-question", "p-unit",
  "guess-zone", "guess-input", "guess-preview", "guess-lock", "guess-locked", "guess-locked-val",
  "bet-zone", "bet-help", "chips-left", "bet-slots", "dd-zone", "dd-minus", "dd-plus", "dd-all", "dd-amt", "bet-lock",
  "bet-locked", "reveal-zone", "p-answer", "p-note", "p-gain", "play-host-bar", "host-next",
  "over", "over-title", "over-mine", "over-list", "over-host-bar", "host-again"
].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let unsub = null;
let room = null;
let snapState = null;
let cmdSeq = 0;
let serverOffset = 0;
let tickId = 0;
let hopping = false;
let leaving = false;
let localGuess = "";
let localChips = [];
let localExtra = 0;
let lastBetRound = 0;

function show(el, on) {
  if (!el) return;
  if (on) el.removeAttribute("hidden");
  else el.setAttribute("hidden", "");
}
function setError(msg) { if (els.error) els.error.textContent = msg || ""; }
function setStatus(msg) {
  if (!els.connect) return;
  els.connect.textContent = msg || "";
  show(els.connect, !!msg);
}
function param(name) {
  try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; }
}
function isHost() { return !!(room && uid && room.hostId === uid); }
function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
function chipsLabel(n) { return (E.formatNum(n) || "0") + " chips"; }

function sendCmd(action) {
  if (!code || !isHost()) return;
  cmdSeq += 1;
  set(ref(db, "rooms/" + code + "/wagers/cmd"), { a: action, n: cmdSeq }).catch(() => {});
}

function myGuessLocked() {
  const g = room && room.wagers && room.wagers.gss && room.wagers.gss[uid];
  return !!(g && snapState && g.r === snapState.round && E.parseGuess(g.v) != null);
}
function myBetLocked() {
  const b = room && room.wagers && room.wagers.bet && room.wagers.bet[uid];
  return !!(b && snapState && b.r === snapState.round && b.s0 && b.s1);
}

function sendGuess() {
  if (!code || !uid || !snapState || snapState.phase !== "guess") return;
  const n = E.parseGuess(els["guess-input"].value);
  if (n == null) { setError("Enter a number, like 42 or 3.5."); return; }
  setError("");
  set(ref(db, "rooms/" + code + "/wagers/gss/" + uid), { r: snapState.round, v: n }).catch(() => {});
}

function sendBet() {
  if (!code || !uid || !snapState || snapState.phase !== "bet") return;
  if (localChips.length !== 2) { setError("Place both chips before locking."); return; }
  setError("");
  set(ref(db, "rooms/" + code + "/wagers/bet/" + uid), {
    r: snapState.round,
    s0: localChips[0],
    s1: localChips[1],
    extra: localExtra
  }).catch(() => {});
}

async function joinRoom(targetCode, rawName) {
  const c = normalizeCode(targetCode);
  const name = cleanName(rawName || "");
  if (c.length !== 4) { setError("Enter a 4-letter room code."); return false; }
  if (!name) { setStatus(""); setError("Enter your name to join."); return false; }
  setError("");
  setStatus("Joining " + c + "...");
  const snap = await get(ref(db, "rooms/" + c)).catch(() => null);
  const data = snap && snap.val();
  if (!data) { setStatus(""); setError("Room " + c + " not found."); return false; }
  if (data.game && data.game !== "wagers" && window.HUB && window.HUB.hop) {
    const hopUrl = window.HUB.hop(data.game, location.href, c, name, EMULATOR);
    if (hopUrl) { hopping = true; location.replace(hopUrl); return true; }
  }
  if (window.GnHouse && typeof window.GnHouse.blockJoin === "function") {
    const blocked = window.GnHouse.blockJoin(name, data.players, uid, data.house);
    if (blocked === "kicked") {
      if (window.GnHouse.showKicked) window.GnHouse.showKicked(name);
      setStatus(""); setError("That name was removed by the host."); return false;
    }
    if (blocked === "taken") { setStatus(""); setError("Someone already has that name. Pick another."); return false; }
  }
  const updates = {};
  updates["rooms/" + c + "/players/" + uid] = { name: name, joinedAt: serverTimestamp() };
  if (!data.hostId) updates["rooms/" + c + "/hostId"] = uid;
  await update(ref(db), updates);
  try { localStorage.setItem("gn-last-room", JSON.stringify({ code: c, game: "wagers", name: name, uid: uid, at: Date.now() })); } catch (e) {}
  watchRoom(c);
  return true;
}

function hopTo(game, roomCode) {
  if (hopping) return true;
  const dest = game || "lobby";
  const next = roomCode || code;
  const name = displayName() || "";
  const hopUrl = window.HUB && window.HUB.hop && window.HUB.hop(dest, location.href, next, name, EMULATOR);
  if (!hopUrl) return false;
  hopping = true;
  location.replace(hopUrl);
  return true;
}

function stageNow() {
  const v = room && room.wagers;
  return (v && v.stage) || "lobby";
}

function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = stageNow();
  window.GnLife.sync(room, {
    side: "phone", code: code, uid: uid, game: "wagers", stage: st,
    inGame: st === "play", over: st === "over", isHost: isHost(),
    hostQuit: true, onLeave: () => leaveRoom(), onQuit: () => closeRoomForAll("quit"),
    name: displayName() || "", anon: true, now: () => Date.now() + serverOffset,
    followUrl: (next, game) => {
      const dest = game || "lobby";
      const name = displayName() || "";
      return (window.HUB && window.HUB.hop && window.HUB.hop(dest, location.href, next, name, EMULATOR)) ||
        ("../lobby/index.html?room=" + next + (name ? "&name=" + encodeURIComponent(name) : "") + (EMULATOR ? "&emu=1" : ""));
    },
    write: (patch) => update(ref(db, "rooms/" + code), patch)
  });
}

async function leaveRoom() {
  if (leaving) return;
  leaving = true;
  if (code && uid) await remove(ref(db, "rooms/" + code + "/players/" + uid)).catch(() => {});
  try { localStorage.removeItem("gn-last-room"); } catch (e) {}
}
async function closeRoomForAll(why) {
  if (!code) return;
  await update(ref(db, "rooms/" + code + "/life"), { closed: Date.now() + serverOffset, why: why || "done", pause: null }).catch(() => {});
}

function watchRoom(targetCode) {
  if (unsub) { unsub(); unsub = null; }
  code = targetCode;
  setStatus("");
  show(els.gate, false);
  unsub = onValue(ref(db, "rooms/" + code), (snap) => {
    if (hopping || leaving) return;
    room = snap.val();
    if (!room) {
      setError("Room " + code + " closed.");
      show(els.lobby, false); show(els.play, false); show(els.over, false); show(els.gate, true);
      return;
    }
    if (room.life && room.life.closed) {
      if (room.life.next && hopTo(room.life.nextGame || "lobby", room.life.next)) return;
      setStatus("Waiting for the TV to pick the next game...");
      return;
    }
    if (room.game && room.game !== "wagers") { if (hopTo(room.game, code)) return; }
    if (window.GnHouse && room.house) window.GnHouse.adopt(room.house);
    const v = room.wagers || { stage: "lobby" };
    snapState = null;
    if (v.s) { try { snapState = JSON.parse(v.s); } catch (e) { snapState = null; } }
    if (!v.stage || v.stage === "lobby") renderLobby();
    else if (v.stage === "over" && snapState) renderOver();
    else if (snapState) renderPlay();
    lifeSync();
  });
}

function roomCfg() {
  const raw = room && room.wagers && room.wagers.cfg ? room.wagers.cfg : {};
  return E && E.normCfg ? E.normCfg(raw) : { rounds: 7, t: 45, dd: 1, bonus: 1 };
}
function paintCfg() {
  const cfg = roomCfg();
  const panel = els["lobby-settings-panel"];
  if (!panel) return;
  panel.querySelectorAll("[data-cfg]").forEach((btn) => {
    const parts = String(btn.getAttribute("data-cfg") || "").split(":");
    let on = false;
    if (parts[0] === "rounds") on = String(cfg.rounds) === parts[1];
    if (parts[0] === "t") on = String(cfg.t) === parts[1];
    if (parts[0] === "dd") on = String(cfg.dd) === parts[1];
    if (parts[0] === "bonus") on = String(cfg.bonus) === parts[1];
    btn.classList.toggle("is-on", on);
    btn.disabled = !isHost();
  });
}
function writeCfg(partial) {
  if (!code || !isHost()) return;
  const next = E.normCfg(Object.assign(roomCfg(), partial));
  set(ref(db, "rooms/" + code + "/wagers/cfg"), next).catch(() => {});
}
function toggleSettings(force) {
  const panel = els["lobby-settings-panel"];
  const btn = els["lobby-settings"];
  if (!panel) return;
  const open = force === true || force === false ? force : panel.hasAttribute("hidden");
  show(panel, open);
  if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
}

function renderLobby() {
  show(els.lobby, true); show(els.play, false); show(els.over, false);
  els["lobby-code"].textContent = "ROOM " + code;
  const players = (room && room.players) || {};
  const ids = Object.keys(players).sort().filter((k) => players[k] && players[k].name);
  const hostId = (room && room.hostId) || "";
  els["lobby-roster"].innerHTML = ids.map((k) =>
    "<li>" + esc(players[k].name) + (k === hostId ? ' <span class="wg-host-pill">Host</span>' : "") + (k === uid ? ' <span class="wg-you-pill">You</span>' : "") + "</li>"
  ).join("");
  const host = isHost();
  show(els["lobby-host-bar"], host);
  if (host) {
    els["host-start"].disabled = ids.length < 2;
    els["lobby-note"].textContent = ids.length >= 2 ? "You're the host. Tap Play to deal Round 1." : "Need at least 2 players to start.";
  } else {
    els["lobby-note"].textContent = "Waiting for the host or TV to deal Round 1.";
  }
  paintCfg();
}

function slotName(slot) {
  if (!slot) return "";
  if (slot.kind === "sta") return "Smaller than all";
  return E.formatNum(slot.val);
}

function renderPlay() {
  show(els.lobby, false); show(els.play, true); show(els.over, false);
  const s = snapState;
  const me = s.players && s.players[uid];
  els["p-round"].textContent = "ROUND " + s.round + "/" + s.rounds + (s.final ? " FINAL" : "");
  els["p-bank"].textContent = chipsLabel(me ? me.bank : 0);
  els["p-question"].textContent = (s.q && s.q.q) || "";
  els["p-unit"].textContent = s.q && s.q.unit ? ("Answer in " + s.q.unit) : "";
  show(els["p-timer"], (s.phase === "guess" || s.phase === "bet") && s.deadline > 0);
  updatePhoneTimer();

  const guessing = s.phase === "guess";
  const betting = s.phase === "bet";
  const revealing = s.phase === "reveal";
  show(els["guess-zone"], guessing && !myGuessLocked());
  show(els["guess-locked"], guessing && myGuessLocked());
  if (guessing && myGuessLocked()) {
    const g = room.wagers.gss[uid];
    els["guess-locked-val"].textContent = "You locked " + E.formatNum(g.v);
  }
  show(els["bet-zone"], betting && !myBetLocked());
  show(els["bet-locked"], betting && myBetLocked());
  show(els["reveal-zone"], revealing);
  if (revealing) {
    const unit = s.q && s.q.unit ? (" " + s.q.unit) : "";
    els["p-answer"].textContent = E.formatNum(s.q.a) + unit;
    els["p-note"].textContent = (s.q && s.q.note) || "";
    els["p-gain"].textContent = me ? ("This round: +" + chipsLabel(me.lastGain || 0) + "  Bank " + chipsLabel(me.bank)) : "";
  }
  if (betting && !myBetLocked()) {
    if (lastBetRound !== s.round) { lastBetRound = s.round; localChips = []; localExtra = 0; }
    paintBetSlots();
  }
  const canNext = isHost() && revealing;
  show(els["play-host-bar"], canNext);
}

function paintBetSlots() {
  const s = snapState;
  const slots = s.slots || [];
  els["chips-left"].textContent = (2 - localChips.length) + " chips left";
  els["bet-lock"].disabled = localChips.length !== 2;
  els["bet-slots"].innerHTML = slots.map((slot) => {
    const n = localChips.filter((id) => id === slot.id).length;
    const authors = (slot.uids || []).map((id) => (s.players[id] && s.players[id].name) || "").filter(Boolean).join(", ");
    return '<button type="button" class="wg-slot' + (n ? " is-on" : "") + '" data-slot="' + esc(slot.id) + '"><b>' +
      esc(slotName(slot)) + " · " + slot.odds + ':1</b><span>' + esc(authors || (slot.kind === "sta" ? "Pays if every guess went over" : "")) +
      (n ? (" · " + n + " chip" + (n > 1 ? "s" : "")) : "") + "</span></button>";
  }).join("");
  const dd = !!(s.final && s.cfg && s.cfg.dd);
  show(els["dd-zone"], dd);
  if (dd) {
    const me = s.players[uid];
    const max = me ? me.bank : 0;
    if (localExtra > max) localExtra = max;
    els["dd-amt"].textContent = chipsLabel(localExtra);
  }
}

function updatePhoneTimer() {
  if (!snapState || !snapState.deadline) return;
  if (snapState.phase !== "guess" && snapState.phase !== "bet") return;
  const left = Math.max(0, Math.ceil((snapState.deadline - (Date.now() + serverOffset)) / 1000));
  els["p-timer"].textContent = left + "s";
}

function renderOver() {
  show(els.lobby, false); show(els.play, false); show(els.over, true);
  const st = (snapState && snapState.standings) || [];
  const topCount = st.filter((p) => st.length && p.bank === st[0].bank).length;
  if (!st.length) els["over-title"].textContent = "Table Closed";
  else if (topCount > 1) els["over-title"].textContent = "Tie at the top";
  else els["over-title"].textContent = st[0].name + " Wins!";
  const myIdx = st.findIndex((p) => p.uid === uid);
  els["over-mine"].textContent = myIdx === -1 ? "" : ("You finished #" + st[myIdx].rank + " with " + chipsLabel(st[myIdx].bank));
  els["over-list"].innerHTML = st.map((p) =>
    '<li class="' + (p.uid === uid ? "is-me" : "") + '"><span>#' + p.rank + (p.tied ? " (Tied)" : "") + " " + esc(p.name) + "</span><b>" + chipsLabel(p.bank) + "</b></li>"
  ).join("");
  show(els["over-host-bar"], isHost());
}

function bindEvents() {
  if (els["gate-art"]) {
    els["gate-art"].innerHTML = '<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="6" y="10" width="68" height="60" rx="10" fill="#0a4d2c" stroke="#f5c518" stroke-width="4"/><circle cx="28" cy="40" r="10" fill="#f5c518"/><circle cx="52" cy="40" r="10" fill="#fff6dc"/></svg>';
  }
  els["join-form"].addEventListener("submit", (ev) => { ev.preventDefault(); joinRoom(els["join-code"].value, els["join-name"].value); });
  els["host-start"].addEventListener("click", () => sendCmd("start"));
  els["host-next"].addEventListener("click", () => sendCmd("next"));
  els["host-again"].addEventListener("click", () => sendCmd("again"));
  els["leave-btn"].addEventListener("click", async () => { await leaveRoom(); location.href = "../../index.html"; });
  els["lobby-settings"].addEventListener("click", () => toggleSettings());
  els["lobby-settings-close"].addEventListener("click", () => toggleSettings(false));
  els["lobby-settings-panel"].addEventListener("click", (ev) => {
    const btn = ev.target.closest ? ev.target.closest("[data-cfg]") : null;
    if (!btn || !isHost()) return;
    const parts = String(btn.getAttribute("data-cfg") || "").split(":");
    const patch = {};
    if (parts[0] === "rounds") patch.rounds = Number(parts[1]);
    if (parts[0] === "t") patch.t = Number(parts[1]);
    if (parts[0] === "dd") patch.dd = parts[1] === "0" ? 0 : 1;
    if (parts[0] === "bonus") patch.bonus = parts[1] === "0" ? 0 : 1;
    writeCfg(patch);
  });
  els["guess-input"].addEventListener("input", () => {
    let v = els["guess-input"].value.replace(/[^0-9.]/g, "");
    const dot = v.indexOf(".");
    if (dot !== -1) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, "");
    els["guess-input"].value = v;
    localGuess = v;
    const n = E.parseGuess(v);
    els["guess-preview"].textContent = n == null ? "" : ("Lock " + E.formatNum(n) + "?");
  });
  els["guess-lock"].addEventListener("click", sendGuess);
  els["bet-slots"].addEventListener("click", (ev) => {
    const btn = ev.target.closest ? ev.target.closest("[data-slot]") : null;
    if (!btn) return;
    const id = btn.getAttribute("data-slot");
    if (localChips.length < 2) localChips.push(id);
    else localChips = [id];
    paintBetSlots();
  });
  els["bet-lock"].addEventListener("click", sendBet);
  els["dd-minus"].addEventListener("click", () => { localExtra = Math.max(0, localExtra - 100); paintBetSlots(); });
  els["dd-plus"].addEventListener("click", () => {
    const me = snapState && snapState.players[uid];
    localExtra = Math.min(me ? me.bank : 0, localExtra + 100);
    paintBetSlots();
  });
  els["dd-all"].addEventListener("click", () => {
    const me = snapState && snapState.players[uid];
    localExtra = me ? me.bank : 0;
    paintBetSlots();
  });
  tickId = setInterval(updatePhoneTimer, 250);
}

async function boot() {
  bindEvents();
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    const v = snap.val();
    serverOffset = typeof v === "number" ? v : 0;
  });
  const user = await ensureUser().catch(() => null);
  if (!user) { setStatus(""); setError("Could not sign in. Check your connection."); return; }
  uid = user.uid;
  const urlCode = normalizeCode(param("room") || param("code"));
  let urlName = cleanName(param("name") || displayName() || "");
  if (urlName && els["join-name"]) els["join-name"].value = urlName;
  if (urlCode.length === 4) {
    if (els["join-code"]) els["join-code"].value = urlCode;
    if (urlName) { await joinRoom(urlCode, urlName); return; }
    setStatus(""); show(els.gate, true); return;
  }
  if (wantsQuickHost()) {
    try {
      setStatus("Opening Bet the Board room...");
      const c = await createHostRoom(uid, "wagers", INIT.wagers || { wagers: { stage: "lobby" } });
      await joinRoom(c, urlName || "Host");
      return;
    } catch (e) { setError(e.message || "Could not open room."); }
  }
  setStatus("");
  show(els.gate, true);
}

boot();
