/* Punchline: phone view.
   Rules live in engine.js (shared with the TV). Any connected phone or the
   TV runs due steps in a transaction on rooms/{code}/punchline/g.
   Answers go to punchline/a/{answerGid}/{slot}/{uid} = { t }.
   Round 2 uses a separate book key so it cannot replay Round 1.
   Head-to-head votes: punchline/v/{uid} = { g, id, k }.
   Closer votes: punchline/f/{uid} = { g, id, gold, silver, bronze }. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, handOff, markOnline, markLeaving, claimSeat } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.PunchlineEngine;
const GAME = "punchline";
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-punchline";
const AV_KEY = "gn-punchline-av";
const AVATARS = E.AVATARS;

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
let draftKey = "";
let drafts = ["", ""];
let closerDraft = "";
let medal = { gold: "", silver: "", bronze: "" };
let keptStep = "";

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
function dn() { return (room && room.punchline) || {}; }
function gn() { return dn().g || {}; }
function book() { return dn().a || {}; }
function votes() { return dn().v || {}; }
function finals() { return dn().f || {}; }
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
  return joinOrder().filter((pid) => {
    const row = room.players[pid];
    return stillHere(row, now);
  });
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
function familyFlag() {
  if (window.GnHouse && window.GnHouse.familyOn) return window.GnHouse.familyOn();
  return true;
}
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
function sfx() { return window.PunchlineSound || null; }
function art() { return window.PunchlineArt || {}; }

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
    order: seatedOrder(), roomOrder: liveOrder(), book: n.a || {}, votes: n.v || {}, finals: n.f || {},
    life: room.life || {}, rng: Math.random, adv: !!adv, fast: fastMode(), fam: familyFlag(), names: nameMap()
  };
  const now = serverNow();
  busy = true;
  try {
    const result = await runTransaction(ref(db, path() + "/punchline/g"), (g) => {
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
  if ((S.ph === "write" || S.ph === "cwrite") && now >= S.dl - 400 && !sending) autoFill();
  if (S.ph === "write" || S.ph === "cwrite" || S.ph === "vote" || S.ph === "cvote") {
    const all = S.ph === "write" ? E.wroteAll(S, book(), seatedOrder())
      : S.ph === "cwrite" ? E.closerWrote(S, book(), seatedOrder())
      : S.ph === "vote" ? E.allVoted(S, votes(), liveOrder())
      : E.allCloserVoted(S, finals(), liveOrder());
    if (now >= S.dl || (all && !S.early)) tick();
  } else if (S.nx && now >= S.nx) tick();
}

function mySlots() { return S ? E.slotsFor(S, uid) : []; }
function myWrote(slot) { return !!(S && E.answerAt(book(), E.answerGid(S), slot, uid)); }
function isAuthor() {
  if (!S) return false;
  const a = E.authorsOf(S);
  return a[0] === uid || a[1] === uid;
}
function canVoteH2h() {
  if (!S || S.ph !== "vote") return false;
  return E.votersFor(S, liveOrder()).indexOf(uid) !== -1;
}

async function startGame() {
  const n = liveOrder().length;
  if (n < E.MIN || n > E.MAX) return;
  try { await set(ref(db, path() + "/punchline/g/start"), serverTimestamp()); } catch (e) { setError("Couldn't start. Try again."); return; }
  tick();
}
async function resetLobby() {
  if (!isHost()) return;
  await update(ref(db, path() + "/punchline"), { "g/stage": "lobby", "g/s": null, "g/start": null }).catch(() => {});
}

function readDrafts() {
  const a = $("ans0");
  const b = $("ans1");
  const c = $("ansc");
  if (a) drafts[0] = a.value;
  if (b) drafts[1] = b.value;
  if (c) closerDraft = c.value;
}

async function submitWrite() {
  if (!S || S.ph !== "write" || sending) return;
  if (E.present(S, liveOrder()).indexOf(uid) === -1) return;
  readDrafts();
  const slots = mySlots();
  const texts = slots.map((slot, i) => E.cleanAnswer(drafts[i] || ""));
  if (texts.some((t) => !t)) { setError("Write both answers, then lock them in."); return; }
  sending = true;
  buzz([20, 30, 50]);
  if (sfx()) sfx().lock();
  try {
    const patch = {};
    slots.forEach((slot, i) => { patch[slot + "/" + uid] = { t: texts[i] }; });
    await update(ref(db, path() + "/punchline/a/" + E.answerGid(S)), patch);
    await tick();
    setError("");
  } catch (e) {
    setError("That didn't go through. Try again.");
  }
  sending = false;
  render();
}
async function submitCloser() {
  if (!S || S.ph !== "cwrite" || sending) return;
  if (E.present(S, liveOrder()).indexOf(uid) === -1) return;
  readDrafts();
  const t = E.cleanAnswer(closerDraft);
  if (!t) { setError("Write your closer, then lock it in."); return; }
  sending = true;
  buzz([20, 30, 50]);
  if (sfx()) sfx().lock();
  try {
    await set(ref(db, path() + "/punchline/a/" + E.answerGid(S) + "/c/" + uid), { t });
    await tick();
    setError("");
  } catch (e) {
    setError("That didn't go through. Try again.");
  }
  sending = false;
  render();
}
async function autoFill() {
  if (!S || sending) return;
  if (E.present(S, liveOrder()).indexOf(uid) === -1) return;
  readDrafts();
  try {
    if (S.ph === "write") {
      const slots = mySlots();
      const patch = {};
      let need = false;
      slots.forEach((slot, i) => {
        if (myWrote(slot)) return;
        const t = E.cleanAnswer(drafts[i] || "") || E.FALLBACK;
        patch[slot + "/" + uid] = { t };
        need = true;
      });
      if (!need) return;
      sending = true;
      await update(ref(db, path() + "/punchline/a/" + E.answerGid(S)), patch);
    } else if (S.ph === "cwrite") {
      if (myWrote("c")) return;
      sending = true;
      await set(ref(db, path() + "/punchline/a/" + E.answerGid(S) + "/c/" + uid), { t: E.cleanAnswer(closerDraft) || E.FALLBACK });
    }
    await tick();
  } catch (e) {}
  sending = false;
}
async function vote(k) {
  if (!S || S.ph !== "vote" || !canVoteH2h()) return;
  buzz(20);
  if (sfx()) sfx().vote();
  try { await set(ref(db, path() + "/punchline/v/" + uid), { g: S.gid, id: S.id, k: k }); await tick(); }
  catch (e) { setError("That vote didn't go through."); }
  render();
}
function rankName(pid) {
  if (medal.gold === pid) return "gold";
  if (medal.silver === pid) return "silver";
  if (medal.bronze === pid) return "bronze";
  return "";
}
function clearRank(pid) {
  if (medal.gold === pid) medal.gold = "";
  if (medal.silver === pid) medal.silver = "";
  if (medal.bronze === pid) medal.bronze = "";
}
function tapRank(pid) {
  if (!pid || pid === uid) return;
  const had = rankName(pid);
  if (had) { clearRank(pid); return; }
  if (!medal.gold) medal.gold = pid;
  else if (!medal.silver) medal.silver = pid;
  else if (!medal.bronze) medal.bronze = pid;
}
async function submitCloserVote() {
  if (!S || S.ph !== "cvote") return;
  if (medal.gold === uid || medal.silver === uid || medal.bronze === uid) { setError("You can't rank your own line."); return; }
  if (!medal.gold) { setError("Tap a line for gold."); return; }
  buzz(20);
  if (sfx()) sfx().vote();
  try {
    await set(ref(db, path() + "/punchline/f/" + uid), {
      g: S.gid, id: S.id, gold: medal.gold, silver: medal.silver || "", bronze: medal.bronze || ""
    });
    await tick();
    setError("");
  } catch (e) { setError("That vote didn't go through."); }
  render();
}
function timePct() {
  if (!S || !S.dl) return 0;
  let key = "write";
  if (S.ph === "vote") key = "vote";
  else if (S.ph === "cwrite") key = "cwrite";
  else if (S.ph === "cvote") key = "cvote";
  const len = E.ms(S, key) || 1;
  return Math.max(0, Math.min(100, (S.dl - serverNow()) / len * 100)).toFixed(1);
}
function hudHtml(stage) {
  const chips = [];
  if (stage === "lobby") chips.push(`<span class="pl-chip">Room <b class="pl-code">${esc(code)}</b></span>`);
  else if (S) {
    chips.push(`<span class="pl-chip">Round <b>${S.r}</b></span>`);
    if (S.sc && typeof S.sc[uid] === "number") chips.push(`<span class="pl-chip">Score <b>${S.sc[uid]}</b></span>`);
    if ((S.ph === "write" || S.ph === "vote" || S.ph === "cwrite" || S.ph === "cvote") && S.dl) {
      const left = Math.max(0, Math.ceil((S.dl - serverNow()) / 1000));
      chips.push(`<span class="pl-chip pl-chip-time${left <= 8 ? " is-low" : ""}"><i id="hud-time" style="width:${timePct()}%"></i></span>`);
    }
  }
  return chips.join("");
}

function renderLobby() {
  const order = liveOrder();
  const people = order.map((p) => `<li><i style="background:${avOf(p)}"></i>${icoOf(p)}${esc(nameOf(p))}${p === uid ? " (you)" : ""}${room.hostId === p ? " \u00b7 host" : ""}</li>`).join("");
  const can = isHost() || !room.hostId;
  const ok = order.length >= E.MIN && order.length <= E.MAX;
  const hostName = room.hostId ? nameOf(room.hostId) : "The host";
  const how = `<div class="pl-how"><h2>How to play</h2><ul>
      <li>Write a punchline for every prompt on your phone.</li>
      <li>The room votes. The funnier line takes the points.</li>
      <li>The Closer is one prompt. Rank the top three.</li>
    </ul></div>`;
  const wait = can ? "" : `<div class="pl-wait-hud"><h2>Waiting for host</h2><p>${esc(hostName)} starts the show when the room is ready.</p></div>${how}`;
  return `<div class="pl-hero">${art().mic ? art().mic() : ""}</div>
    <p class="pl-big">Room code</p><p class="pl-room">${esc(code)}</p>
    <ul class="pl-people">${people || "<li>Nobody yet</li>"}</ul>
    <div class="pl-range"><b>${E.MIN}\u2013${E.MAX} players</b></div>
    ${can ? `<button type="button" class="btn btn-gold pl-start" id="start" ${ok ? "" : "disabled"}>Start</button>${how}` : wait}`;
}

function resetDraft() {
  if (!S) return;
  const key = S.gid + ":" + S.ph + ":" + S.r + ":" + S.id;
  if (key === draftKey) return;
  draftKey = key;
  drafts = ["", ""];
  closerDraft = "";
  medal = { gold: "", silver: "", bronze: "" };
}

function renderWrite() {
  resetDraft();
  const slots = mySlots();
  if (E.present(S, liveOrder()).indexOf(uid) === -1) {
    return `<div class="pl-wait-hud"><h2>Audience seat</h2><p>You joined mid-show. Vote when the matchups hit the stage.</p></div>`;
  }
  if (slots.length && slots.every((slot) => myWrote(slot))) {
    return waitHud("Locked in", waitingWriteLine(), waitingWriteNames());
  }
  let html = `<p class="pl-kicker">Round ${S.r} · write both</p>`;
  slots.forEach((slot, i) => {
    const m = S.ms[slot];
    const prompt = m ? E.promptText(m.p) : "";
    html += `<div class="pl-prompt"><p>${esc(prompt)}</p></div>
      <label class="pl-label" for="ans${i}">Your punchline</label>
      <textarea class="pl-box" id="ans${i}" maxlength="${E.ANS_MAX}" rows="2">${esc(drafts[i] || "")}</textarea>
      <p class="pl-count">${(drafts[i] || "").length} / ${E.ANS_MAX}</p>`;
  });
  html += `<button type="button" class="btn btn-gold pl-lock" id="lock">Lock in</button>
    <p class="pl-note">If the clock runs out, a blank line becomes ${esc(E.FALLBACK)}.</p>`;
  return html;
}
function renderCloserWrite() {
  resetDraft();
  if (E.present(S, liveOrder()).indexOf(uid) === -1) {
    return `<div class="pl-wait-hud"><h2>Audience seat</h2><p>Vote on the closer when the answers hit the TV.</p></div>`;
  }
  if (myWrote("c")) {
    return waitHud("Locked in", waitingCloserLine(), waitingCloserNames());
  }
  return `<p class="pl-kicker">The Closer · one line for the room</p>
    <div class="pl-prompt"><p>${esc(E.promptText(S.cp))}</p></div>
    <label class="pl-label" for="ansc">Your punchline</label>
    <textarea class="pl-box" id="ansc" maxlength="${E.ANS_MAX}" rows="3">${esc(closerDraft)}</textarea>
    <p class="pl-count">${closerDraft.length} / ${E.ANS_MAX}</p>
    <button type="button" class="btn btn-gold pl-lock" id="lockc">Lock in</button>`;
}
function renderAuthorWatch() {
  const m = S.ms[S.m];
  if (!m) return `<div class="pl-wait-hud"><h2>Your answers are up</h2><p>Watch the TV.</p></div>`;
  const gid = E.answerGid(S);
  const lines = [0, 1].map((k) => {
    const pid = m.a[k];
    const mine = pid === uid;
    return `<div class="pl-card${mine ? " is-yours" : ""}"><span>${mine ? "Yours" : esc(nameOf(pid))}</span><b>${esc(E.shownAnswer(book(), gid, S.m, pid))}</b></div>`;
  }).join("");
  const got = E.votedCount(S, votes(), liveOrder());
  const need = E.votersFor(S, liveOrder()).length;
  return `<p class="pl-kicker">Your matchup is up</p>
    <div class="pl-prompt"><p>${esc(E.promptText(m.p))}</p></div>
    <div class="pl-vote">${lines}</div>
    <p class="pl-note">${got} of ${need} ${need === 1 ? "vote" : "votes"} in</p>
    ${waitHud("Votes coming in", waitingVoteLine(false), waitingVoteNames(false))}`;
}
function renderVote() {
  const m = S.ms[S.m];
  const prompt = m ? E.promptText(m.p) : "";
  if (isAuthor() && E.votersFor(S, liveOrder()).indexOf(uid) === -1) return renderAuthorWatch();
  if (!canVoteH2h()) {
    return waitHud("Watch the stage", waitingVoteLine(false), waitingVoteNames(false));
  }
  const mine = E.voteOf(votes(), S, uid);
  const a0 = E.shownAnswer(book(), E.answerGid(S), S.m, m.a[0]);
  const a1 = E.shownAnswer(book(), E.answerGid(S), S.m, m.a[1]);
  return `<p class="pl-kicker">Vote for the funnier line</p>
    <div class="pl-prompt"><p>${esc(prompt)}</p></div>
    <div class="pl-vote">
      <button type="button" class="pl-card${mine === 0 ? " is-on" : ""}" data-vote="0"><span>Answer A</span><b>${esc(a0)}</b></button>
      <button type="button" class="pl-card${mine === 1 ? " is-on" : ""}" data-vote="1"><span>Answer B</span><b>${esc(a1)}</b></button>
    </div>
    <p class="pl-note">${mine === -1 ? "Tap the funnier answer." : "Vote locked. You can still switch until the reveal."}</p>
    ${mine === -1 ? "" : waitHud("Vote locked", waitingVoteLine(false), waitingVoteNames(false))}`;
}
function closerChoices() {
  return E.present(S, liveOrder()).map((pid) => ({ pid, t: E.shownAnswer(book(), E.answerGid(S), "c", pid) }));
}
function renderCloserVote() {
  resetDraft();
  const mine = E.closerVote(finals(), S, uid);
  if (mine) {
    return waitHud("Picks locked", waitingVoteLine(true), waitingVoteNames(true));
  }
  const cards = closerChoices().map((row) => {
    const yours = row.pid === uid;
    const rank = yours ? "" : rankName(row.pid);
    const badge = yours ? "Yours" : rank === "gold" ? "Gold · 500" : rank === "silver" ? "Silver · 300" : rank === "bronze" ? "Bronze · 150" : "Tap to rank";
    return `<button type="button" class="pl-card pl-rank${yours ? " is-yours" : ""}${rank ? " is-" + rank : ""}" data-rank="${esc(row.pid)}"${yours ? " disabled" : ""}><span>${badge}</span><b>${esc(row.t)}</b></button>`;
  }).join("");
  return `<p class="pl-kicker">Rank top 3 · 500 / 300 / 150</p>
    <div class="pl-prompt"><p>${esc(E.promptText(S.cp))}</p></div>
    <div class="pl-vote">${cards}</div>
    <button type="button" class="btn btn-gold pl-lock" id="lockf">Lock picks</button>
    <p class="pl-note">Tap for gold, then silver, then bronze. Tap again to undo. Your own line stays out.</p>`;
}
function autoPhase() {
  if (!S) return false;
  return S.ph === "intro" || S.ph === "show" || S.ph === "reveal" || S.ph === "result" || S.ph === "sweep" || S.ph === "board" || S.ph === "cintro" || S.ph === "cshow" || S.ph === "creveal";
}
function autoPct() {
  if (!S || !S.nx || !S.at) return 100;
  const len = Math.max(1, S.nx - S.at);
  return Math.max(0, Math.min(100, (S.nx - serverNow()) / len * 100));
}
function waitHud(title, line, names) {
  const chips = (names && names.length) ? `<ul class="pl-wait-list">${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
  return `<div class="pl-wait-hud"><h2>${esc(title)}</h2><p>${esc(line)}</p>${chips}<div class="pl-pulse" aria-hidden="true"><i></i><i></i><i></i></div>${scoreList()}</div>`;
}
function waitingWriteNames() {
  return seatedOrder().filter((pid) => {
    const slots = E.slotsFor(S, pid);
    return slots.some((slot) => !E.answerAt(book(), E.answerGid(S), slot, pid));
  }).map(nameOf);
}
function waitingWriteLine() {
  const names = waitingWriteNames();
  if (!names.length) return "Everyone is in.";
  if (names.length === 1) return "Waiting on " + names[0] + ".";
  return "Waiting on " + names.length + " players.";
}
function waitingCloserNames() {
  return seatedOrder().filter((pid) => !E.answerAt(book(), E.answerGid(S), "c", pid)).map(nameOf);
}
function waitingCloserLine() {
  const names = waitingCloserNames();
  if (!names.length) return "Everyone is in.";
  if (names.length === 1) return "Waiting on " + names[0] + ".";
  return "Waiting on " + names.length + " players.";
}
function waitingVoteNames(closer) {
  const list = closer ? liveOrder() : E.votersFor(S, liveOrder());
  return list.filter((pid) => closer ? !E.closerVote(finals(), S, pid) : E.voteOf(votes(), S, pid) === -1).map(nameOf);
}
function waitingVoteLine(closer) {
  const names = waitingVoteNames(closer);
  if (!names.length) return "Every vote is in.";
  if (names.length === 1) return "Waiting on " + names[0] + ".";
  return "Waiting on " + names.length + " players.";
}
function renderWait(title, line) {
  const bar = autoPhase() ? `<div class="pl-auto" aria-hidden="true"><i id="pl-auto-bar" style="width:${autoPct().toFixed(1)}%"></i></div>` : "";
  return `<div class="pl-wait-hud"><h2>${esc(title)}</h2><p>${esc(line)}</p>${bar}</div>${scoreList()}`;
}
function myRevealCopy() {
  if (!S || !S.res) return { title: "The reveal", line: "Scores are landing." };
  if (S.res.kind === "closer") {
    const ranked = S.res.ranked || [];
    const at = ranked.indexOf(uid);
    if (at === 0) return { title: "Gold for you", line: "Your closer took the top rank." };
    if (at === 1) return { title: "Silver for you", line: "Your closer landed second." };
    if (at === 2) return { title: "Bronze for you", line: "Your closer made the podium." };
    return { title: "Closer scores", line: "The medals are on the TV." };
  }
  const authors = S.res.a || [];
  const side = authors[0] === uid ? 0 : authors[1] === uid ? 1 : -1;
  const win = S.res.win;
  if (S.res.sweep && side === win) return { title: "Clean sweep", line: "Every vote came your way." };
  if (S.res.sweep && side !== -1) return { title: "Swept", line: "The room went the other way." };
  if (S.res.sweep) return { title: "Unanimous room", line: "Every vote landed on one line." };
  if (side === win) return { title: "You won the matchup", line: "+" + ((S.res.pts && S.res.pts[side]) || 0) + " points." };
  if (side !== -1 && win === -1) return { title: "Split decision", line: "The votes tied this matchup." };
  if (side !== -1) return { title: "They took this one", line: "Your line still scored +" + ((S.res.pts && S.res.pts[side]) || 0) + "." };
  const mine = E.voteOf(votes(), S, uid);
  if (mine === win) return { title: "With the majority", line: "You picked the winning line." };
  if (mine !== -1 && win === -1) return { title: "Split vote", line: "The room could not separate them." };
  if (mine !== -1) return { title: "Against the room", line: "Your pick came up short." };
  return { title: "The reveal", line: "Scores are landing." };
}
function renderRevealPhone() {
  const copy = myRevealCopy();
  const res = S && S.res;
  let cards = "";
  if (res && res.kind === "h2h") {
    cards = `<div class="pl-vote pl-reveal-phone">${[0, 1].map((k) => {
      const pid = res.a[k];
      return `<div class="pl-card${res.win === k ? " is-on" : ""}"><span>${esc(nameOf(pid))}</span><b>${esc(res.ans[k])}</b>
        <i class="pl-bar"><i style="--pl-pct:${res.pct[k]}%"></i></i>
        <span class="pl-pop">+${res.pts[k]} · ${res.pct[k]}%</span></div>`;
    }).join("")}</div>`;
  }
  return `<div class="pl-wait-hud"><h2>${esc(copy.title)}</h2><p>${esc(copy.line)}</p></div>${cards}${scoreList()}`;
}
function scoreList() {
  if (!S) return "";
  return `<ol class="pl-score">${E.places(S).map((row) => `<li class="${row.tied ? "is-tie" : ""}"><span>${esc(E.placeLabel(row.place, row.tied))} · ${esc(nameOf(row.pid))}</span><b>${row.score}</b></li>`).join("")}</ol>`;
}
function renderOver() {
  const headline = S ? E.winnerHeadline(S, nameOf) : "That's a wrap";
  let html = `<div class="pl-over"><div class="pl-hero">${art().trophy ? art().trophy() : ""}</div><h2>${esc(headline)}</h2>${scoreList()}</div>`;
  if (isHost()) html += '<button type="button" class="btn btn-gold pl-start" id="again">Play again</button><div class="pl-row"><button type="button" class="btn btn-ghost" id="lobby">Lobby</button></div>';
  return html;
}
function tuckNudge() {
  const n = document.getElementById("gn-nudge");
  const over = !!(S && (gn().stage === "over" || S.ph === "podium"));
  document.body.classList.toggle("pl-finale", over);
  if (n && over && els.view && n.parentNode !== els.view) els.view.appendChild(n);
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
  return S.gid + ":" + S.ph + ":" + S.id + ":" + S.m;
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
  else if (S.ph === "write") html = renderWrite();
  else if (S.ph === "cwrite") html = renderCloserWrite();
  else if (S.ph === "vote") html = renderVote();
  else if (S.ph === "cvote") html = renderCloserVote();
  else if (S.ph === "intro") html = renderWait("Round " + S.r, S.r === 2 ? "Same game, bigger points." : "Two prompts each. Make them sting.");
  else if (S.ph === "cintro") html = renderWait("The Closer", "One prompt for the room. Rank the top three.");
  else if (S.ph === "show" || S.ph === "reveal" || S.ph === "cshow") html = renderWait("Eyes on the TV", "The stage is doing the talking.");
  else if (S.ph === "result" || S.ph === "sweep" || S.ph === "creveal") html = renderRevealPhone();
  else if (S.ph === "board") html = renderWait("Scoreboard", "Round " + S.r + " is in the books.");
  else html = renderWait("Punchline", "Watch the TV.");
  if (html !== lastHtml) {
    const box = $("ans0") || $("ansc");
    const stamp = stepStamp();
    const keep = box && document.activeElement === box && stamp === keptStep;
    if (!keep) {
      els.view.innerHTML = html;
      lastHtml = html;
      keptStep = stamp;
      bindView();
    }
  }
  const hud = hudHtml(stage);
  if (els.hud.__h !== hud) { els.hud.innerHTML = hud; els.hud.__h = hud; }
  tuckNudge();
}

function bindView() {
  const start = $("start");
  if (start) start.addEventListener("click", startGame);
  const again = $("again");
  if (again) again.addEventListener("click", startGame);
  const lobby = $("lobby");
  if (lobby) lobby.addEventListener("click", resetLobby);
  const lock = $("lock");
  if (lock) lock.addEventListener("click", submitWrite);
  const lockc = $("lockc");
  if (lockc) lockc.addEventListener("click", submitCloser);
  const lockf = $("lockf");
  if (lockf) lockf.addEventListener("click", submitCloserVote);
  els.view.querySelectorAll("[data-rank]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      tapRank(btn.getAttribute("data-rank"));
      setError("");
      lastHtml = "";
      render();
    });
  });
  els.view.querySelectorAll("[data-vote]").forEach((btn) => {
    btn.addEventListener("click", () => vote(parseInt(btn.getAttribute("data-vote"), 10)));
  });
  ["ans0", "ans1", "ansc"].forEach((id) => {
    const box = $(id);
    if (!box) return;
    box.addEventListener("input", () => {
      readDrafts();
      const count = box.parentNode.querySelector(".pl-count");
      if (count) count.textContent = box.value.length + " / " + E.ANS_MAX;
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
const backBtn = $("pl-back");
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
  const auto = $("pl-auto-bar");
  if (auto && autoPhase()) auto.style.width = autoPct().toFixed(1) + "%";
}, 500);

function boot() {
  const demo = param("demo");
  if (demo === "reveal" || demo === "podium" || demo === "wait") {
    show(els.connect, false);
    show(els.gate, false);
    show(els.play, true);
    uid = "b";
    code = "DEMO";
    room = { hostId: "a", players: { a: { name: "Tester1", av: 0 }, b: { name: "Tester2", av: 1 }, c: { name: "Tester3", av: 2 }, d: { name: "Tester4", av: 3 } }, punchline: { g: { stage: demo === "podium" ? "over" : "play" } } };
    S = {
      gid: "demo", r: 1, m: 0, ph: demo === "podium" ? "podium" : demo === "wait" ? "write" : "result",
      o: ["a", "b", "c", "d"], sc: { a: 400, b: 400, c: 400, d: 80 },
      ms: [{ p: 0, a: ["a", "b"] }],
      res: { kind: "h2h", a: ["a", "b"], ans: ["A tidy roast", "A louder roast"], win: 0, pct: [67, 33], pts: [200, 100], sweep: false }
    };
    sRaw = "demo";
    render();
    return;
  }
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
