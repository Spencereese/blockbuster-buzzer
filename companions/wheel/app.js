/* Wheel of Misfortune: phone view and host engine.
   The host's phone runs the rules (engine.js, shared with the TV) and owns
   rooms/{code}/wheel: stage, s (the game state as JSON), a (move number)
   and hb (heartbeat). Other phones send their move to wheel/in/{uid} with
   the current a; the host applies it if it is that player's turn, then
   bumps a, so old or doubled taps do nothing. The puzzle bank ships with
   the page, like the trivia packs, so nothing here is secret. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR } from "../../auth.js";
import {
  ref, get, set, update, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const E = window.WheelEngine;
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-wheel";
const AV_KEY = "gn-wheel-av";
const RECENT_KEY = "gn-wheel-recent";
const DONE_KEY = "gn-wheel-done";
const AVATARS = E.AVATARS;
const ROOT_TV = ["trivia", "blockbuster", "take5tv", "words"];

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit",
  "play", "room-code", "code-label", "hint", "view", "remote"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let S = null;
let sRaw = "";
let myName = "";
let avPref = 0;
let unwatch = null;
let offset = 0;
let mode = "";
let solveDraft = "";
let lastHtml = "";
let sending = false;
let note = "";
let resetArm = 0;

function setError(text) { if (els.error) els.error.textContent = text || ""; }
function setHint(text) { if (els.hint) els.hint.textContent = text || ""; }
function show(el, on) { if (el) el.hidden = !on; }
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function cleanName(value) { return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16); }
function serverNow() { return Date.now() + offset; }
function isExpired(createdAt) { return typeof createdAt === "number" && createdAt < serverNow() - TWELVE_HOURS; }
function syncUid() { uid = auth.currentUser && auth.currentUser.uid || uid; }
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function path() { return "rooms/" + code; }
function wn() { return (room && room.wheel) || {}; }
function isHost() { return !!(room && room.hostId === uid); }
function nameOf(pid) {
  const row = room && room.players && room.players[pid];
  return row && row.name ? row.name : "Someone";
}
function avOf(pid) {
  const row = room && room.players && room.players[pid];
  return AVATARS[row && typeof row.av === "number" ? row.av : 0] || AVATARS[0];
}
function joinOrder() {
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].name)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}
function myTurn() { return !!(S && E.current(S) === uid); }
function parseState() {
  const raw = wn().s;
  if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
  if (raw === sRaw) return;
  try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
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
function goTo(game) {
  const url = new URL("../" + game + "/index.html", location.href);
  url.searchParams.set("room", code);
  if (myName) url.searchParams.set("name", myName);
  if (EMULATOR) url.searchParams.set("emu", "1");
  location.replace(url.href);
}

onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
  const value = snap.val();
  offset = typeof value === "number" ? value : 0;
});

/* ---------- join ---------- */

function paintAvatars() {
  els["join-av"].innerHTML = AVATARS.map((color, i) =>
    `<button type="button" data-av="${i}" class="${i === avPref ? "is-on" : ""}" style="background:${color}" aria-label="Color ${i + 1}"></button>`
  ).join("");
}
function savedPlayer() {
  try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; }
}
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
  syncUid();
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) { setError("No room with that code."); return false; }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) { setError("That room has expired. Ask for a new code."); return false; }
  code = value;
  myName = name;
  if (ROOT_TV.indexOf(data.game) !== -1 || data.game === "halls") { goTo(data.game); return true; }
  if (data.game !== "wheel") {
    const url = new URL("../room/index.html", location.href);
    url.searchParams.set("room", value);
    url.searchParams.set("name", name);
    location.replace(url.href);
    return true;
  }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  await set(mineRef, {
    name,
    score: 0,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
    av: avPref
  });
  let hostId = data.hostId || "";
  let msg = "";
  if (!hostId || (wantHost && hostId !== uid)) {
    try {
      await set(ref(db, "rooms/" + value + "/hostId"), uid);
      hostId = uid;
    } catch (e) {
      if (wantHost) msg = "Someone is already hosting, and the game has started. You're in as a player.";
    }
  }
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  document.title = name + " · " + value;
  setError(msg);
  show(els.gate, false);
  show(els.play, true);
  if (els["room-code"]) els["room-code"].textContent = value;
  watchRoom();
  return true;
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (!snap.exists()) { setError("The room closed."); return; }
    room = snap.val() || {};
    if (room.game !== "wheel") {
      if (ROOT_TV.indexOf(room.game) !== -1) goTo(room.game);
      return;
    }
    parseState();
    if (isHost()) pump();
    noteDone();
    render();
  }, () => setError("Lost the connection. Check your internet."));
}

/* ---------- host engine ---------- */

let committedA = -1;
let busy = false;
let landTimer = 0;
let landFor = 0;
let nextTimer = 0;
let nextFor = 0;
let hbTimer = 0;

/* Test hook (localhost emulator runs only): the next spin lands on this wedge. */
function forcedWedge() {
  if (!EMULATOR || typeof window.__wheelNext !== "number") return undefined;
  const v = window.__wheelNext;
  window.__wheelNext = undefined;
  return v;
}

async function commit(next, extra) {
  const w = wn();
  const a = (typeof w.a === "number" ? w.a : 0) + 1;
  committedA = a - 1;
  busy = true;
  try {
    await update(ref(db, path() + "/wheel"), Object.assign({ s: JSON.stringify(next), a }, extra || {}));
    return true;
  } catch (e) {
    console.warn(e);
    committedA = -1;
    return false;
  } finally {
    busy = false;
  }
}

function recentPuzzles() {
  try { const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); return Array.isArray(list) ? list : []; } catch (e) { return []; }
}
function rememberPuzzles(list) {
  const all = recentPuzzles().concat(list).slice(-40);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(all)); } catch (e) {}
}

async function startGame() {
  if (!isHost() || busy) return;
  const order = joinOrder();
  if (!order.length) return;
  const pz = E.pickPuzzles(3, recentPuzzles());
  rememberPuzzles(pz);
  const state = E.newGame(order, pz, serverNow());
  mode = "";
  solveDraft = "";
  await commit(state, { stage: "play", start: null, in: null, hb: serverTimestamp() });
}

async function resetGame() {
  if (!isHost()) return;
  mode = "";
  await update(ref(db, path() + "/wheel"), { stage: "lobby", s: null, in: null, start: null, a: (wn().a || 0) + 1 }).catch((e) => console.warn(e));
}

function armLand(at) {
  if (landFor === at && landTimer) return;
  clearTimeout(landTimer);
  landFor = at;
  landTimer = setTimeout(() => { landTimer = 0; pump(); }, Math.max(30, at - serverNow()) + 80);
}
function armNext(at) {
  if (nextFor === at && nextTimer) return;
  clearTimeout(nextTimer);
  nextFor = at;
  nextTimer = setTimeout(() => { nextTimer = 0; pump(); }, Math.max(30, at - serverNow()) + 80);
}
function armHeartbeat(on) {
  if (on && !hbTimer) {
    hbTimer = setInterval(() => {
      if (!isHost() || wn().stage !== "play") return;
      set(ref(db, path() + "/wheel/hb"), serverTimestamp()).catch(() => {});
    }, 5000);
  } else if (!on && hbTimer) {
    clearInterval(hbTimer);
    hbTimer = 0;
  }
}

async function advance() {
  const next = E.nextRound(S, serverNow(), joinOrder());
  const extra = next.ph === "over" ? { stage: "over" } : null;
  await commit(next, extra);
}

/* Look at the room and do whatever the host owes it. */
function pump() {
  if (!isHost() || busy || !room) return;
  const w = wn();
  const stage = w.stage || "lobby";
  armHeartbeat(stage === "play");
  if ((stage === "lobby" || stage === "over") && typeof w.start === "number" && w.start > serverNow() - 60000) {
    startGame();
    return;
  }
  if (stage !== "play" || !S) return;
  const a = typeof w.a === "number" ? w.a : 0;
  if (a === committedA) return;
  const now = serverNow();
  if (S.ph === "spun") {
    if (now >= S.at) commit(E.land(S, now));
    else armLand(S.at);
    return;
  }
  if (S.ph === "solved") {
    if (S.nx && now >= S.nx) advance();
    else if (S.nx) armNext(S.nx);
    return;
  }
  const turn = E.current(S);
  const box = w.in || {};
  const move = box[turn];
  if (turn !== uid && move && move.a === a && typeof move.k === "string") {
    const v = move.k === "spin" ? forcedWedge() : move.v;
    const res = E.act(S, turn, move.k, v, now);
    if (res.ok) commit(res.state);
  }
}

/* ---------- moves ---------- */

async function doMove(k, v) {
  if (!S || sending) return;
  const err = E.why(S, uid, k, v);
  if (err) { note = err; render(); return; }
  note = "";
  mode = "";
  if (k === "solve") solveDraft = "";
  if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) {} }
  if (isHost()) {
    const res = E.act(S, uid, k, k === "spin" ? forcedWedge() : v, serverNow());
    if (res.ok) await commit(res.state);
    else note = res.err;
    render();
    return;
  }
  sending = true;
  render();
  const w = wn();
  const entry = { a: typeof w.a === "number" ? w.a : 0, k };
  if (typeof v === "string") entry.v = v.toUpperCase().replace(/[^A-Z '&!?.,-]/g, "").slice(0, 40);
  try {
    await set(ref(db, path() + "/wheel/in/" + uid), entry);
  } catch (e) {
    note = "That didn't go through. Try again.";
  }
  sending = false;
  render();
}

async function hostTool(kind) {
  if (!isHost() || !S) return;
  const now = serverNow();
  if (kind === "skip") await commit(E.skipTurn(S, now));
  else if (kind === "newpz") {
    const used = S.pz || [];
    const pick = E.pickPuzzles(1, used.concat(recentPuzzles()))[0];
    rememberPuzzles([pick]);
    await commit(E.newPuzzle(S, pick, now));
  } else if (kind === "next" && S.ph === "solved") await advance();
  else if (kind === "drop") await commit(E.dropPlayer(S, E.current(S), now));
}

async function takeOver() {
  try { await set(ref(db, path() + "/hostId"), uid); } catch (e) { setError("Couldn't take over. Try again in a moment."); }
}

/* Lifetime stats once per finished game on this phone. */
function noteDone() {
  if (!S || wn().stage !== "over" || !S.o || S.o.indexOf(uid) === -1) return;
  const key = code + ":" + (S.pz || []).join(",");
  let last = "";
  try { last = localStorage.getItem(DONE_KEY) || ""; } catch (e) {}
  if (last === key) return;
  try { localStorage.setItem(DONE_KEY, key); } catch (e) {}
  if (window.HubStats) {
    window.HubStats.bump({ game: "wheel", games: 1, wins: E.winners(S).indexOf(uid) !== -1 ? 1 : 0, solves: (S.sv || {})[uid] || 0 });
  }
}

/* ---------- render ---------- */

function boardHtml() {
  const pz = E.puzzleOf(S);
  const grid = E.layout(pz.answer);
  const rev = S.rev || "";
  const all = S.ph === "solved" || S.ph === "over";
  let html = '<div class="wl-board" aria-label="Puzzle board">';
  for (const row of grid) {
    html += '<div class="wl-row">';
    for (const cell of row) {
      if (cell === "") html += '<span class="wl-t is-dead"></span>';
      else if (cell === "_") html += '<span class="wl-t"></span>';
      else {
        const open = !E.isLetter(cell) || rev.indexOf(cell) !== -1 || all;
        html += `<span class="wl-t is-on">${open ? esc(cell) : ""}</span>`;
      }
    }
    html += "</div>";
  }
  return html + `</div><p class="wl-cat">${esc(pz.cat)}</p>`;
}

function bannerHtml() {
  let info = E.describe(S.e, nameOf);
  if (S.ph === "spun" && serverNow() < S.at) info = { text: (myTurn() ? "You spin" : nameOf(E.current(S)) + " spins") + "\u2026", tone: "" };
  if (S.ph === "turn" && S.e && (S.e.k === "start" || S.e.k === "round" || S.e.k === "newpz")) info = { text: (S.e.k === "round" ? "Round " + S.r + ". " : S.e.k === "newpz" ? "New puzzle! " : "") + "Let's spin!", tone: "" };
  if (S.ph === "letter" && myTurn()) return "";
  return `<p class="wl-banner${info.tone ? " is-" + info.tone : ""}" role="status">${esc(info.text)}</p>`;
}

function scoresHtml() {
  const turn = E.current(S);
  return '<ol class="wl-scores">' + S.o.map((pid) =>
    `<li class="${pid === turn && S.ph !== "solved" && S.ph !== "over" ? "is-turn" : ""}${pid === uid ? " is-me" : ""}">` +
    `<i style="background:${avOf(pid)}"></i><span>${esc(nameOf(pid))}${pid === uid ? " (you)" : ""}</span>` +
    `<b>${E.money((S.rb || {})[pid] || 0)}</b><small>${E.money((S.tot || {})[pid] || 0)}</small></li>`).join("") + "</ol>";
}

function wheelHtml() {
  return `<div class="wl-mini">${E.wheelSvg({ id: "ph-rot", rot: E.spinAngle(S, serverNow()) })}</div>`;
}

function lettersHtml(set, kind) {
  const rev = S.rev || "";
  return `<div class="wl-keys is-${kind}">` + set.split("").map((ch) =>
    `<button type="button" class="wl-key" data-${kind}="${ch}" ${rev.indexOf(ch) !== -1 ? "disabled" : ""}>${ch}</button>`).join("") + "</div>";
}

function turnHtml() {
  const me = myTurn();
  const who = nameOf(E.current(S));
  const answer = E.puzzleOf(S).answer;
  const rev = S.rev || "";
  const mine = (S.rb || {})[uid] || 0;
  const waiting = sending ? '<p class="fine t-left">Sending\u2026</p>' : "";
  const tip = note ? `<p class="wl-note" role="alert">${esc(note)}</p>` : "";
  if (S.ph === "solved") {
    return `<p class="bb-status">The answer: <b>${esc(answer)}</b></p><p class="fine t-left">${S.r >= S.n ? "Final scores coming up\u2026" : "Next round in a moment\u2026"}</p>`;
  }
  if (S.ph === "spun") {
    return `${wheelHtml()}<p class="bb-status">${me ? "Spinning\u2026" : esc(who) + " is spinning\u2026"}</p>`;
  }
  if (S.ph === "letter") {
    const wedge = E.WEDGES[S.w] || {};
    if (!me) return `${wheelHtml()}<p class="bb-status">${esc(who)} landed on ${E.money(wedge.v)} and is picking a letter.</p>`;
    return `<p class="wl-landed">You landed on <b>${E.money(wedge.v)}</b></p><p class="bb-status">Pick a consonant.</p>${tip}${lettersHtml(E.CONSONANTS, "letter")}${waiting}`;
  }
  if (!me) return `<p class="bb-status">${esc(who)}'s turn.</p><p class="fine t-left">Watch the TV. Your turn comes around.</p>`;
  const noCons = !E.hidden(answer, rev, E.CONSONANTS).length;
  const noVow = !E.hidden(answer, rev, E.VOWELS).length;
  if (mode === "vowel") {
    return `<p class="bb-status">Buy a vowel for ${E.money(E.VOWEL_COST)}.</p>${tip}${lettersHtml(E.VOWELS, "vowel")}
      <button type="button" class="btn btn-ghost" id="cancel">Back</button>${waiting}`;
  }
  if (mode === "solve") {
    return `<p class="bb-status">Solve the puzzle.</p>${tip}
      <label class="field wl-field" for="solve-text"><span>${esc(E.puzzleOf(S).cat)}</span>
      <input id="solve-text" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="Your answer" value="${esc(solveDraft)}"></label>
      <div class="bb-actions"><button type="button" class="btn btn-gold" id="solve-go">Solve</button>
      <button type="button" class="btn btn-ghost" id="cancel">Back</button></div>${waiting}`;
  }
  return `<p class="wl-yourturn">Your turn!</p>${tip}
    <div class="wl-acts">
      <button type="button" class="btn btn-gold wl-spin" id="act-spin" ${noCons ? "disabled" : ""}>Spin</button>
      <button type="button" class="btn wl-act" id="act-vowel" ${noVow || mine < E.VOWEL_COST ? "disabled" : ""}>Buy a vowel <small>${E.money(E.VOWEL_COST)}</small></button>
      <button type="button" class="btn wl-act" id="act-solve">Solve</button>
    </div>
    ${noCons ? '<p class="fine t-left">No consonants left. Buy a vowel or solve.</p>' : ""}${waiting}`;
}

function takeoverHtml() {
  const w = wn();
  if (isHost() || w.stage !== "play") return "";
  const hostGone = !(room.players && room.players[room.hostId]) || (typeof w.hb === "number" && w.hb < serverNow() - 15000);
  return hostGone ? `<div class="bb-actions"><button type="button" class="btn btn-ghost" id="take-over">The host is away. Take over hosting</button></div>` : "";
}

function renderPlay() {
  const mine = (S.rb || {})[uid] || 0;
  return `<p class="wl-round">Round ${S.r} of ${S.n} \u00b7 You: <b>${E.money(mine)}</b></p>
    ${boardHtml()}${bannerHtml()}<div class="wl-turn">${turnHtml()}</div>${scoresHtml()}${takeoverHtml()}`;
}

function renderLobby() {
  const order = joinOrder();
  const list = order.map((pid) => `<li><i style="background:${avOf(pid)}"></i>${esc(nameOf(pid))}${pid === room.hostId ? " <small>host</small>" : ""}${pid === uid ? " <small>you</small>" : ""}</li>`).join("");
  const legend = `<ul class="wl-legend">
      <li><b class="w-bk">Bankrupt</b>Lose your round money.</li>
      <li><b class="w-lose">Lose a Turn</b>Pass the wheel.</li>
      <li><b class="w-swap">Swap Meet</b>${esc(E.MISFORTUNE.swap.replace(/^Swap Meet: /, ""))}</li>
      <li><b class="w-gift">Gift Card</b>${esc(E.MISFORTUNE.gift.replace(/^Gift Card: /, ""))}</li>
      <li><b class="w-spoil">Spoiler</b>${esc(E.MISFORTUNE.spoil.replace(/^Spoiler: /, ""))}</li></ul>`;
  return `<h2 class="section-label">Players</h2><ul class="wl-people">${list || "<li>Nobody yet</li>"}</ul>
    ${isHost() ? `<div class="bb-actions"><button type="button" class="btn btn-gold" id="start" ${order.length ? "" : "disabled"}>Start game</button></div>
      <p class="fine t-left">${order.length < 2 ? "Best with 2 or more. " : ""}3 rounds. Highest total wins.</p>` : `<p class="bb-status">Waiting for the host to start.</p>`}
    <h2 class="section-label">The wheel</h2>${legend}`;
}

function renderOver() {
  const win = E.winners(S);
  const names = win.map(nameOf);
  const order = S.o.slice().sort((a, b) => ((S.tot || {})[b] || 0) - ((S.tot || {})[a] || 0));
  const youWon = win.indexOf(uid) !== -1;
  return `<p class="kicker">Game over</p>
    <p class="wl-win">${esc(names.length > 1 ? names.join(" & ") + " tie!" : (names[0] || "Nobody") + " wins!")}</p>
    ${youWon ? '<p class="bb-status">That\'s you! Nice spinning.</p>' : ""}
    <ol class="wl-final">${order.map((pid, i) => `<li class="${win.indexOf(pid) !== -1 ? "is-win" : ""}"><span>${i + 1}. ${esc(nameOf(pid))}</span><b>${E.money((S.tot || {})[pid] || 0)}</b></li>`).join("")}</ol>
    ${isHost() ? `<div class="bb-actions"><button type="button" class="btn btn-gold" id="again">Play again</button>
      <button type="button" class="btn btn-ghost" id="lobby">Lobby</button></div>` : `<p class="fine t-left">Waiting for the host.</p>`}`;
}

function remoteHtml() {
  if (!isHost() || !S || wn().stage !== "play") return "";
  const who = nameOf(E.current(S));
  const solved = S.ph === "solved";
  return `<p class="wl-remote-label">Host tools</p><div class="wl-tools">
    ${solved ? `<button type="button" class="btn btn-ghost" id="h-next">Next round now</button>` : `<button type="button" class="btn btn-ghost" id="h-skip">Skip ${esc(who)}'s turn</button>`}
    <button type="button" class="btn btn-ghost" id="h-newpz">New puzzle</button>
    ${!solved && S.o.length > 1 && E.current(S) !== uid ? `<button type="button" class="btn btn-ghost" id="h-drop">Remove ${esc(who)}</button>` : ""}
    <button type="button" class="btn btn-ghost wl-danger" id="h-reset">${resetArm > Date.now() ? "Tap again to reset" : "Reset game"}</button></div>`;
}

let qh = null;
function paintQuick(stage) {
  const slot = $("qh-slot");
  const on = isHost() && stage === "lobby" && !room.tvId;
  if (!slot || (!on && slot.hidden)) return;
  if (!on) { slot.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slot, true, { getCode: () => code, join: true, hasTv: () => !!(room && room.tvId) });
  if (qh) go(qh);
  else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}
async function quickHost() {
  try {
    const mod = qh || await import("../quickhost.js");
    qh = mod;
    if (!mod.wantsQuickHost()) return false;
    show(els.gate, false);
    show(els.connect, true);
    const next = await mod.quickHostRoom("wheel");
    uid = (await mod.settledUid()) || uid;
    if (await joinRoom(next, mod.hostName(), true)) return true;
  } catch (e) {
    setError(e && e.message ? e.message : "Couldn't open a room. Try again.");
  }
  showGate("");
  return false;
}

let lastTurnBuzz = "";
function render() {
  show(els.connect, false);
  if (!code || !room) return;
  const w = wn();
  let stage = w.stage || "lobby";
  if ((stage === "play" || stage === "over") && !S) stage = "lobby";
  els.play.classList.toggle("is-ingame", stage !== "lobby");
  paintQuick(stage);
  setHint(stage === "lobby" ? (room.tvId ? "The TV is showing this room." : "Everyone joins with this code, or scans the TV's QR code.") : "");
  if (S && (S.ph !== "turn" || !myTurn())) { if (mode) mode = ""; }
  if (S && stage === "play") {
    const buzz = myTurn() && S.ph === "turn" ? S.r + ":" + S.e.id : "";
    if (buzz && buzz !== lastTurnBuzz && navigator.vibrate) { try { navigator.vibrate([30, 40, 30]); } catch (e) {} }
    lastTurnBuzz = buzz;
  }
  let html = "";
  if (stage === "lobby") html = renderLobby();
  else if (stage === "over") html = renderOver();
  else html = renderPlay();
  const focused = document.activeElement && document.activeElement.id === "solve-text";
  if (html !== lastHtml) {
    els.view.innerHTML = html;
    lastHtml = html;
    bindView();
    if (focused && $("solve-text")) {
      const input = $("solve-text");
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    }
  }
  const remote = remoteHtml();
  if (els.remote.innerHTML !== remote) {
    els.remote.innerHTML = remote;
    const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
    on("h-skip", () => hostTool("skip"));
    on("h-next", () => hostTool("next"));
    on("h-newpz", () => hostTool("newpz"));
    on("h-drop", () => hostTool("drop"));
    on("h-reset", () => {
      if (resetArm > Date.now()) { resetArm = 0; resetGame(); return; }
      resetArm = Date.now() + 4000;
      render();
      setTimeout(render, 4100);
    });
  }
  show(els.remote, !!remote);
  spinLoop();
}

/* The phone's wheel follows the same easing as the TV. */
let spinning = false;
function spinLoop() {
  if (spinning || !S || S.ph !== "spun") return;
  spinning = true;
  const step = () => {
    const g = $("ph-rot");
    if (g && S) g.setAttribute("transform", "rotate(" + E.spinAngle(S, serverNow()).toFixed(2) + ")");
    if (!S || S.ph !== "spun" || serverNow() >= S.at + 100) {
      spinning = false;
      lastHtml = "";
      render();
      return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function bindView() {
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("start", () => startGame());
  on("again", () => startGame());
  on("lobby", () => resetGame());
  on("act-spin", () => doMove("spin"));
  on("act-vowel", () => { mode = "vowel"; note = ""; render(); });
  on("act-solve", () => { mode = "solve"; note = ""; render(); setTimeout(() => { const i = $("solve-text"); if (i) i.focus(); }, 0); });
  on("cancel", () => { mode = ""; note = ""; render(); });
  on("solve-go", () => doMove("solve", solveDraft));
  on("take-over", () => takeOver());
  els.view.querySelectorAll("[data-letter]").forEach((btn) => btn.addEventListener("click", () => doMove("letter", btn.getAttribute("data-letter"))));
  els.view.querySelectorAll("[data-vowel]").forEach((btn) => btn.addEventListener("click", () => doMove("vowel", btn.getAttribute("data-vowel"))));
  const input = $("solve-text");
  if (input) {
    input.addEventListener("input", () => { solveDraft = input.value.toUpperCase().replace(/[^A-Z '&!?.,-]/g, ""); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doMove("solve", solveDraft); } });
  }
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
    els["join-submit"].disabled = !(normalizeCode(els["join-code"].value).length === 4 && cleanName(els["join-name"].value));
  });
});
els["join-form"].addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!uid) {
    try { const user = await ensureUser(); if (user) uid = user.uid; } catch (e) {}
  }
  if (!uid) { setError("Couldn't connect. Check your internet."); return; }
  const value = normalizeCode(els["join-code"].value);
  const name = cleanName(els["join-name"].value);
  if (value.length !== 4 || !name) return;
  els["join-submit"].disabled = true;
  try {
    const ok = await joinRoom(value, name, els["join-host"].checked);
    if (!ok) els["join-submit"].disabled = false;
  } catch (e) {
    setError("Couldn't join that room. Try again.");
    els["join-submit"].disabled = false;
  }
});

/* The host's spin timer can be late when the phone sleeps; check again
   whenever the page comes back. */
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && isHost()) pump(); });
setInterval(() => { if (isHost() && S && (S.ph === "spun" || S.ph === "solved")) pump(); if (S && wn().stage === "play" && !isHost()) render(); }, 2000);

/* ---------- boot ---------- */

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
