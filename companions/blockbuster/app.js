/* Blockbuster: phone view and host engine for the TV-plus-phones game.
   Winner draws 4, keeps 2, gives 2. Loser draws 2, keeps 1, gives 1.
   The host phone holds the deck. Titles live in secret/{code}/bb/hands. */
import { db, auth, ensureUser, onUser, displayName, EMULATOR, iconField, validIcon } from "../../auth.js";
import { joinHost, handOff, autoHost, takeHost, markOnline, markLeaving, claimSeat } from "../hostsync.js";
import {
  ref, get, set, update, remove, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = "gn-player-bb";
const AV_KEY = "gn-bb-av";
const DECK_KEY = "gn-bb-deck";
const REACT_GAP = 1600;
const H2H_MS = 15000;
const MOVIE_MS = 30000;
const VOTE_MS = 15000;
const METHODS = [
  { id: "word", label: "One Word" },
  { id: "quote", label: "Quote It" },
  { id: "act", label: "Act It" }
];
const AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
const REACTIONS = [
  { id: "laugh", emoji: "😂", label: "Laugh" },
  { id: "fire", emoji: "🔥", label: "Fire" },
  { id: "clap", emoji: "👏", label: "Clap" },
  { id: "wow", emoji: "😮", label: "Wow" },
  { id: "heart", emoji: "❤️", label: "Love" },
  { id: "party", emoji: "🎉", label: "Party" }
];
const PACK = window.BB_PACK || { packs: [], genres: [], byId: () => null, genreOf: () => null, shuffle: (a) => a, categoriesFor: () => [], moviesFor: () => [] };

const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "gate", "join-form", "join-code", "join-name", "join-av", "join-host", "join-submit",
  "play", "room-code", "hint", "view", "react", "remote"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let myName = "";
let avPref = 0;
let unwatch = null;
let secretHands = null;
let secretUnwatch = null;
let offset = 0;
let expireTimer = 0;
let lastReact = 0;
let engineBusy = false;
let leaving = false;
let gearOpen = false;
let sawOtherHost = false;
let handoffBusy = false;
const TEST = (function () {
  try {
    const host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    return new URLSearchParams(location.search).get("test") === "1";
  } catch (e) { return false; }
})();

function setError(text) { if (els.error) els.error.textContent = text || ""; }
function setHint(text) { if (els.hint) els.hint.textContent = text || ""; }
function show(el, on) { if (el) el.hidden = !on; }
function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}
function normalizeCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}
function cleanName(value) {
  return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}
function isExpired(createdAt) {
  return typeof createdAt === "number" && createdAt < Date.now() + offset - TWELVE_HOURS;
}
function serverNow() { return Date.now() + offset; }
function syncUid() { uid = auth.currentUser && auth.currentUser.uid || uid; }
function param(name) { return new URLSearchParams(location.search).get(name) || ""; }
function isHost() { return !!(room && room.hostId === uid); }
function bb() { return (room && room.blockbuster) || {}; }
function myTeam() {
  const row = room && room.players && room.players[uid];
  return row && (row.team === "blue" || row.team === "gold") ? row.team : "";
}
function otherTeam(team) { return team === "blue" ? "gold" : "blue"; }
function faceUid(team) { return (bb().face || {})[team] || ""; }
function isFace() {
  const face = bb().face || {};
  return face.gold === uid || face.blue === uid;
}
function packsOn() {
  const on = Object.assign({ base: true }, bb().packs || {});
  on.base = true;
  on.returns = playMode() !== "base";
  return on;
}

function playMode() {
  const m = bb() && bb().mode;
  return m === "returns" || m === "mega" ? m : "base";
}

function playGenres() {
  return (PACK.genresFor && PACK.genresFor(playMode())) || PACK.genres || [];
}

function ticketsNeeded() {
  return (PACK.ticketsNeeded && PACK.ticketsNeeded(playMode())) || 1;
}
function path() { return "rooms/" + code; }
/* Two phones never share a color: a taken one moves to the next free one. */
function freeAv(players, want) {
  const n = AVATARS.length;
  if (!n) return want;
  const used = {};
  Object.keys(players || {}).forEach((pid) => {
    const row = players[pid];
    if (pid !== uid && row && typeof row.av === "number") used[row.av] = true;
  });
  for (let i = 0; i < n; i += 1) {
    const c = (want + i) % n;
    if (!used[c]) return c;
  }
  return want;
}
function showCodeInUrl(next) {
  try {
    const url = new URL(location.href);
    if (next) url.searchParams.set("room", next); else url.searchParams.delete("room");
    if (EMULATOR) url.searchParams.set("emu", "1");
    if (TEST) url.searchParams.set("test", "1");
    history.replaceState(null, "", url.pathname + url.search);
  } catch (e) {}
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

function showGate(prefCode) {
  show(els.connect, false);
  show(els.play, false);
  show(els.gate, true);
  if (prefCode) els["join-code"].value = prefCode;
  const saved = (() => { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; } })();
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
  if (data.game && data.game !== "blockbuster") {
    const hop = window.HUB && window.HUB.hop && window.HUB.hop(data.game, location.href, value, name, EMULATOR);
    const url = hop ? new URL(hop) : new URL("../" + (data.game === "room" ? "room" : data.game) + "/index.html", location.href);
    if (!hop) {
      url.searchParams.set("room", value);
      url.searchParams.set("name", name);
      if (EMULATOR) url.searchParams.set("emu", "1");
    }
    location.replace(url.href);
    return true;
  }
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  const claimed = await claimSeat(value, uid, name, {
    now: serverNow(),
    unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
    row: {
      name,
      score: previous && typeof previous.score === "number" ? previous.score : 0,
      joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
      av: typeof (previous && previous.av) === "number" ? previous.av : freeAv(data.players, avPref),
      on: true,
      ...iconField()
    }
  });
  if (!claimed.ok && claimed.taken) { setError("That name is taken."); return false; }
  if (previous && (previous.team === "gold" || previous.team === "blue")) {
    await update(mineRef, { team: previous.team });
  }
  /* First phone in hosts. Re-read so a host who sat down while we were
     writing our seat is still the host (a join never replaces them). */
  let note = "";
  const fresh = (await get(ref(db, "rooms/" + value))).val() || data;
  let hostId = await joinHost(value, uid, fresh);
  if (!hostId) hostId = await joinHost(value, uid, Object.assign({}, fresh, { hostId: "" }));
  if (wantHost && hostId !== uid && fresh.hostId !== uid) note = "Someone is already hosting. You're in as a player.";
  code = value;
  myName = name;
  room = Object.assign({}, data, { hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name }));
  showCodeInUrl(value);
  document.title = name + " · " + value;
  setError(note);
  show(els.gate, false);
  show(els.play, true);
  if (els["room-code"]) els["room-code"].textContent = value;
  watchRoom();
  markOnline(value, uid);
  return true;
}

/* Leaving drops this seat. The host's seat passes to the next player still
   here before the row is removed, so the lobby count and Start stay in step. */
async function leaveRoom() {
  const was = code;
  const room0 = room;
  if (!was || !room0 || leaving) return;
  leaving = true;
  const wasHost = room0.hostId === uid;
  try { localStorage.removeItem(PLAYER_KEY); } catch (e) {}
  if (unwatch) unwatch();
  unwatch = null;
  room = null;
  code = "";
  const now = serverNow();
  const players = room0.players || {};
  const alive = Object.keys(players).filter((pid) => pid !== uid && !(window.GnHost && window.GnHost.isGone(players[pid], now)));
  const stage = (room0.blockbuster && room0.blockbuster.stage) || "lobby";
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
      if (stage === "over" && !tv && !closed) {
        await update(ref(db, "rooms/" + was), { "life/closed": serverNow(), "life/why": "done", "life/pause": null });
      }
      await handOff(was, uid, room0, now);
    }
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
    await markLeaving(was);
  } catch (e) {}
}

function hostWatch() {
  if (!room || !code || !uid || leaving) return;
  if (room.hostId && room.hostId !== uid) sawOtherHost = true;
  if (isHost() && sawOtherHost) {
    sawOtherHost = false;
    const stage = bb().stage || "lobby";
    if (stage !== "over" && !(room.life && room.life.closed) && window.GnLife && window.GnLife.crown) window.GnLife.crown("Host");
  }
  if (handoffBusy || !window.GnHost) return;
  if ((room.life && room.life.closed) || bb().stage === "over") return;
  const host = window.GnHost.host(room);
  const seat = host.id && room.players && room.players[host.id];
  const gone = !!(host.id && seat && window.GnHost.isGone(seat, serverNow()));
  if (!window.GnHost.hostAbsent(room) && !gone) return;
  if (host.id === uid) return;
  handoffBusy = true;
  const job = gone && !window.GnHost.hostAbsent(room) ? takeHost(code, uid, room) : autoHost(code, uid, room, serverNow());
  Promise.resolve(job).catch(() => false).then(() => { handoffBusy = false; });
}

/* Room lifecycle (gn-life.js). The host's own pause freezes the clock. */
let lifeOwnPause = false;
function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = bb().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: "blockbuster", stage: st, inGame: st !== "lobby" && st !== "over", over: st === "over",
    isHost: isHost(), hostQuit: true, onLeave: () => leaveRoom(), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow, node: "blockbuster",
    write: (patch) => update(ref(db, path()), patch),
    stamp: () => serverTimestamp(),
    hostPause: () => {
      const s = bb();
      if (!s.paused && s.timer && s.timer.status === "run") { lifeOwnPause = true; pauseToggle().catch(() => {}); }
    },
    shift: (lp) => {
      if (lifeOwnPause && bb().paused) { lifeOwnPause = false; pauseToggle().catch(() => {}); return {}; }
      lifeOwnPause = false;
      return window.GnLife._shiftPatch(lp);
    }
  });
}

function watchRoom() {
  if (unwatch) unwatch();
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    if (leaving) return;
    if (!snap.exists()) { setError("The room closed."); return; }
    room = snap.val() || {};
    if (window.GnHouse) window.GnHouse.adopt(room.house);
    if (myName && window.GnHouse && window.GnHouse.blockJoin(myName, room.players, uid, room.house) === "kicked") {
      window.GnHouse.showKicked(myName);
      return;
    }
    if (room.game && room.game !== "blockbuster") {
      const hop = window.HUB && window.HUB.hop && window.HUB.hop(room.game, location.href, code, myName, EMULATOR);
      if (hop) { location.replace(hop); return; }
      const url = new URL("../" + room.game + "/index.html", location.href);
      url.searchParams.set("room", code);
      if (myName) url.searchParams.set("name", myName);
      if (EMULATOR) url.searchParams.set("emu", "1");
      location.replace(url.href);
      return;
    }
    watchSecret();
    if (isHost()) pumpEngine();
    render();
    lifeSync();
    hostWatch();
  }, () => setError("Lost the connection. Check your internet."));
}

function watchSecret() {
  if (secretUnwatch) return;
  secretUnwatch = onValue(ref(db, "secret/" + code + "/bb/hands/" + uid), (snap) => {
    secretHands = snap.exists() ? snap.val() : null;
    render();
  }, () => { secretHands = null; });
}

/* ---------- host engine ---------- */

function deckState() {
  try {
    const raw = JSON.parse(localStorage.getItem(DECK_KEY + ":" + code) || "null");
    if (raw && Array.isArray(raw.movies) && Array.isArray(raw.cats)) return raw;
  } catch (e) {}
  return null;
}
function saveDeck(state) { localStorage.setItem(DECK_KEY + ":" + code, JSON.stringify(state)); }

function freshDeck() {
  const on = packsOn();
  const mode = playMode();
  let movies = PACK.shuffle(PACK.moviesFor(on, mode).map((m) => m.id));
  let cats = PACK.shuffle(PACK.categoriesFor(on, mode).slice());
  if (TEST && mode === "base") {
    const action = PACK.movies.filter((m) => m.genre === "action").map((m) => m.id);
    movies = action.concat(movies.filter((id) => !action.includes(id)));
    cats = PACK.categoriesFor({ base: true }, "base").slice();
  }
  const state = { movies, cats, mi: 0, ci: 0 };
  saveDeck(state);
  return state;
}

function nextCats(n) {
  let state = deckState() || freshDeck();
  const out = [];
  for (let i = 0; i < n; i++) {
    if (state.ci >= state.cats.length) {
      state.cats = PACK.shuffle(PACK.categoriesFor(packsOn(), playMode()).slice());
      state.ci = 0;
    }
    out.push(state.cats[state.ci++]);
  }
  saveDeck(state);
  return out;
}

function drawMovies(n) {
  let state = deckState() || freshDeck();
  const out = [];
  for (let i = 0; i < n; i++) {
    if (state.mi >= state.movies.length) {
      state.movies = PACK.shuffle(PACK.moviesFor(packsOn(), playMode()).map((m) => m.id));
      state.mi = 0;
    }
    out.push(state.movies[state.mi++]);
  }
  saveDeck(state);
  return out.map((id) => PACK.byId(id)).filter(Boolean);
}

function teamPlayers(team) {
  const players = room.players || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].team === team)
    .sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0) || a.localeCompare(b));
}

function nextFace() {
  const idx = Object.assign({ gold: 0, blue: 0 }, bb().faceIdx || {});
  const golds = teamPlayers("gold");
  const blues = teamPlayers("blue");
  if (golds.length < 1 || blues.length < 1) return null;
  const gold = golds[idx.gold % golds.length];
  const blue = blues[idx.blue % blues.length];
  return { gold, blue, faceIdx: { gold: (idx.gold + 1) % Math.max(golds.length, 1), blue: (idx.blue + 1) % Math.max(blues.length, 1) } };
}

function clearExpire() { if (expireTimer) { window.clearTimeout(expireTimer); expireTimer = 0; } }

let expireAt = 0;
function armExpire(endsAt, fn) {
  clearExpire();
  expireAt = endsAt;
  const wait = Math.max(50, endsAt - serverNow());
  expireTimer = window.setTimeout(() => {
    expireTimer = 0;
    /* Paused (gn-life.js): skip; the next update re-arms at the moved time. */
    if (window.GnLife && window.GnLife.frozen()) { expireAt = 0; return; }
    fn();
  }, wait + 40);
}

async function writeTimer(ms) {
  const endsAt = serverNow() + ms;
  await update(ref(db, path() + "/blockbuster"), {
    timer: { status: "run", endsAt, remainMs: ms, len: ms },
    paused: false
  });
  return endsAt;
}

async function startGame() {
  if (!isHost()) return;
  freshDeck();
  const patch = {
    "blockbuster/stage": "h2h",
    "blockbuster/round": 1,
    "blockbuster/collection": TEST ? testSeed() : { gold: {}, blue: {} },
    "blockbuster/traded": { gold: false, blue: false },
    "blockbuster/stalls": null,
    "blockbuster/winner": null,
    "blockbuster/steal": false,
    "blockbuster/pass": 0,
    "blockbuster/start": null
  };
  const mode = playMode();
  patch["blockbuster/mode"] = mode;
  patch["blockbuster/packs"] = { base: true, returns: mode !== "base" };
  await update(ref(db, path()), patch);
  await startH2H(1);
}

function testSeed() {
  /* Used only with ?test=1 on localhost. Gold is one ticket short of a win
     and has 3 extras of one genre so a 3-for-1 trade still leaves that genre. */
  const mode = playMode();
  if (mode === "returns") {
    return {
      gold: {
        heart: { 0: "r001", 1: "r002", 2: "r004", 3: "r005", 4: "r006" },
        world: { 0: "r031", 1: "r032" },
        notkids: { 0: "r021", 1: "r022" },
        remakes: { 0: "r071" }
      },
      blue: { remakes: { 0: "r072" } }
    };
  }
  if (mode === "mega") {
    return {
      gold: {
        action: { 0: "m077", 1: "m078", 2: "m079", 3: "m080" },
        family: { 0: "m001" },
        animation: { 0: "m020" },
        horror: { 0: "m039" },
        scifi: { 0: "m058" },
        drama: { 0: "m096" },
        comedy: { 0: "m115" },
        classics: { 0: "m134" },
        heart: { 0: "r001" },
        world: { 0: "r031" },
        notkids: { 0: "r021" }
      },
      blue: { remakes: { 0: "r071" } }
    };
  }
  return {
    gold: {
      action: { 0: "m077", 1: "m078", 2: "m079", 3: "m080" },
      family: { 0: "m001" },
      animation: { 0: "m020" },
      horror: { 0: "m039" },
      scifi: { 0: "m058" },
      drama: { 0: "m096" },
      comedy: { 0: "m115" }
    },
    blue: { classics: { 0: "m134" } }
  };
}

async function startH2H(round) {
  if (!isHost()) return;
  const face = nextFace();
  if (!face) return;
  const cat = nextCats(1)[0] || "Movies everyone has seen";
  await update(ref(db, path() + "/blockbuster"), {
    stage: "h2h",
    round: round || bb().round || 1,
    cat,
    face: { gold: face.gold, blue: face.blue },
    faceIdx: face.faceIdx,
    turn: "",
    open: true,
    paused: false,
    attempt: (bb().attempt || 0) + 1,
    timer: null,
    buzzes: null,
    challenge: null,
    cvotes: null,
    winner: null,
    picks: null,
    place: null,
    current: null,
    claim: null,
    steal: false,
    pass: 0,
    traded: { gold: false, blue: false }
  });
}

async function skipCategory() {
  if (!isHost() || bb().stage !== "h2h") return;
  await startH2H(bb().round || 1);
}

async function onFirstOrNextBuzz(pid) {
  const team = teamOfPid(pid);
  if (!team) return;
  const next = otherTeam(team);
  const endsAt = await writeTimer(H2H_MS);
  await update(ref(db, path() + "/blockbuster"), { turn: next, open: true });
  armExpire(endsAt, () => expireH2H());
}

function teamOfPid(pid) {
  const row = room.players && room.players[pid];
  return row && (row.team === "blue" || row.team === "gold") ? row.team : "";
}

async function expireH2H() {
  if (!isHost() || bb().stage !== "h2h") return;
  if (bb().challenge) return;
  const turn = bb().turn;
  if (!turn) return; /* nobody buzzed; host skips */
  const winner = otherTeam(turn);
  await finishH2H(winner, "timeout");
}

function namedFace() {
  const turn = bb().turn;
  if (!turn) return "";
  return faceUid(otherTeam(turn));
}

function eligibleVoters() {
  const namer = namedFace();
  const players = (room && room.players) || {};
  return Object.keys(players).filter((pid) => players[pid] && players[pid].name && pid !== namer);
}

function tallyVotes() {
  const votes = bb().cvotes || {};
  const voters = eligibleVoters();
  let ok = 0, no = 0, n = 0;
  voters.forEach((pid) => {
    if (votes[pid] === "ok") { ok += 1; n += 1; }
    else if (votes[pid] === "no") { no += 1; n += 1; }
  });
  return { ok: ok, no: no, n: n, need: voters.length };
}

async function voteChallenge(ok) {
  if (!uid || bb().stage !== "h2h" || !bb().challenge) return;
  if (uid === namedFace()) return;
  try {
    await set(ref(db, path() + "/blockbuster/cvotes/" + uid), ok ? "ok" : "no");
  } catch (e) {
    setError("Couldn't send that vote. Try again.");
  }
}

async function tallyChallenge() {
  if (!isHost() || !bb().challenge || bb().stage !== "h2h") return;
  const t = tallyVotes();
  const at = typeof bb().challenge.at === "number" ? bb().challenge.at : 0;
  const timedOut = at > 0 && serverNow() >= at + VOTE_MS;
  const allIn = t.need === 0 || t.n >= t.need;
  if (!allIn && !timedOut) {
    if (at) armExpire(at + VOTE_MS, () => tallyChallenge());
    return;
  }
  /* Tie or no votes: the title stands. */
  await resolveChallenge(t.ok >= t.no);
}

async function resolveChallenge(ok) {
  if (!isHost() || !bb().challenge) return;
  const challengedTeam = otherTeam(bb().turn || ""); /* last team to name a title */
  /* If no turn yet, ignore. If the answer is valid, the team that provided it wins.
     That team is the one who just buzzed, i.e. not currently on the clock. */
  const winner = ok ? (bb().turn ? otherTeam(bb().turn) : challengedTeam) : teamOfPid(bb().challenge.by) || otherTeam(challengedTeam);
  await finishH2H(winner, ok ? "valid" : "challenge");
}

async function finishH2H(winner, why) {
  clearExpire();
  const loser = otherTeam(winner);
  const face = bb().face || {};
  const winUid = face[winner];
  const loseUid = face[loser];
  const winDraw = drawMovies(4);
  const loseDraw = drawMovies(2);
  const publicMovies = (list) => list.map((m) => ({ id: m.id, title: m.title, genre: m.genre }));
  await set(ref(db, "secret/" + code + "/bb/hands/" + winUid), { role: "winner", team: winner, movies: publicMovies(winDraw) });
  await set(ref(db, "secret/" + code + "/bb/hands/" + loseUid), { role: "loser", team: loser, movies: publicMovies(loseDraw) });
  /* cat is free text and the deal screen no longer shows the category, so the
     win line lives there. A new field would be rejected by the room rules. */
  const whyLine = why === "timeout" ? "Time ran out." : why === "valid" ? "Valid title." : why === "challenge" ? "The title was thrown out." : "";
  await update(ref(db, path() + "/blockbuster"), {
    stage: "deal",
    winner,
    cat: whyLine || bb().cat || "",
    open: false,
    timer: null,
    challenge: null,
    cvotes: null,
    picks: null
  });
}

async function applyPicksIfReady() {
  if (!isHost() || bb().stage !== "deal") return;
  const face = bb().face || {};
  const winner = bb().winner;
  const loser = otherTeam(winner);
  const picks = bb().picks || {};
  const winPick = picks[face[winner]];
  const losePick = picks[face[loser]];
  if (!winPick || !losePick) return;
  const winKeep = vals(winPick.keep);
  const winGive = vals(winPick.give);
  const loseKeep = vals(losePick.keep);
  const loseGive = vals(losePick.give);
  if (winKeep.length !== 2 || winGive.length !== 2 || loseKeep.length !== 1 || loseGive.length !== 1) return;
  const goldIds = winner === "gold" ? winKeep.concat(loseGive) : loseKeep.concat(winGive);
  const blueIds = winner === "blue" ? winKeep.concat(loseGive) : loseKeep.concat(winGive);
  const asMovies = (ids) => ids.map((id) => PACK.byId(id)).filter(Boolean).map((m) => ({ id: m.id, title: m.title, genre: m.genre }));
  await set(ref(db, "secret/" + code + "/bb/hands/" + face.gold), { role: "place", team: "gold", movies: asMovies(goldIds) });
  await set(ref(db, "secret/" + code + "/bb/hands/" + face.blue), { role: "place", team: "blue", movies: asMovies(blueIds) });
  await update(ref(db, path() + "/blockbuster"), { stage: "place", place: null });
}

function vals(obj) {
  if (!obj) return [];
  if (Array.isArray(obj)) return obj.filter(Boolean);
  return Object.keys(obj).sort().map((k) => obj[k]).filter(Boolean);
}

async function applyPlaceIfReady() {
  if (!isHost() || bb().stage !== "place") return;
  const place = bb().place || {};
  if (!place.gold || !place.blue) return;
  const stallSide = (team) => {
    const p = place[team];
    const out = {};
    METHODS.forEach((m) => {
      const movie = PACK.byId(p[m.id]);
      out[m.id] = movie ? { id: movie.id, genre: movie.genre, got: false } : { got: false };
    });
    return out;
  };
  await update(ref(db, path() + "/blockbuster"), {
    stage: "movie",
    stalls: { gold: stallSide("gold"), blue: stallSide("blue") },
    active: bb().winner || "gold",
    steal: false,
    pass: 1,
    current: null,
    claim: null
  });
  const endsAt = await writeTimer(MOVIE_MS);
  armExpire(endsAt, () => expireMovie());
}

function leftoverMethods(team) {
  const side = (bb().stalls && bb().stalls[team]) || {};
  return METHODS.filter((m) => side[m.id] && !side[m.id].got).map((m) => m.id);
}

function asBucket(value) {
  const out = {};
  if (Array.isArray(value)) {
    value.forEach((id, i) => { if (id) out[i] = id; });
  } else if (value && typeof value === "object") {
    Object.keys(value).forEach((k) => { if (value[k] && k !== "_") out[k] = value[k]; });
  }
  return out;
}

function genreBucket(col, team, gid) {
  return asBucket(((col[team] || {})[gid]) || {});
}

function nextSlot(bucket) {
  let i = 0;
  while (bucket[i]) i++;
  return i;
}

function countGenre(col, team, gid) {
  return Object.keys(asBucket(genreBucket(col, team, gid))).length;
}

function genresHeld(col, team) {
  return playGenres().filter((g) => countGenre(col, team, g.id) > 0).map((g) => g.id);
}

function hasWon(col, team) {
  const need = ticketsNeeded();
  return playGenres().every((g) => countGenre(col, team, g.id) >= need);
}

async function applyClaim(claim) {
  if (!isHost() || bb().stage !== "movie" || !claim) return;
  const team = claim.team;
  const method = claim.method;
  const stalls = JSON.parse(JSON.stringify(bb().stalls || {}));
  const stall = stalls[team] && stalls[team][method];
  if (!stall || stall.got || !stall.id) {
    await update(ref(db, path() + "/blockbuster"), { claim: null });
    return;
  }
  const movie = PACK.byId(stall.id);
  if (!movie) return;
  stall.got = true;
  stall.title = movie.title;
  stall.genre = movie.genre;
  const collection = JSON.parse(JSON.stringify(bb().collection || { gold: {}, blue: {} }));
  if (!collection[team]) collection[team] = {};
  if (!collection[team][movie.genre]) collection[team][movie.genre] = {};
  const bucket = collection[team][movie.genre];
  bucket[nextSlot(bucket)] = movie.id;
  const won = hasWon(collection, team);
  const patch = { stalls: collectionWrap(stalls), collection, claim: null };
  /* collectionWrap just returns stalls; name is leftover. */
  patch.stalls = stalls;
  if (won) {
    clearExpire();
    patch.stage = "over";
    patch.timer = null;
    await update(ref(db, path() + "/blockbuster"), patch);
    return;
  }
  const active = bb().active;
  const steal = !!bb().steal;
  const ownLeft = leftoverMethods(active).filter((m) => !(team === active && m === method) && !((stalls[active] || {})[m] || {}).got);
  /* recompute leftovers after this stall */
  const stillOwn = METHODS.filter((m) => stalls[active] && stalls[active][m.id] && !stalls[active][m.id].got);
  const opp = otherTeam(active);
  const oppLeft = METHODS.filter((m) => stalls[opp] && stalls[opp][m.id] && !stalls[opp][m.id].got);
  if (stillOwn.length === 0 && oppLeft.length === 0) {
    patch.steal = false;
    patch.current = null;
    clearExpire();
    await update(ref(db, path() + "/blockbuster"), patch);
    await startTradeOrNext();
    return;
  }
  if (!steal && stillOwn.length === 0 && oppLeft.length && timerLeft() > 800) {
    patch.steal = true;
    patch.current = { team: opp, method: oppLeft[0].id };
  } else {
    patch.current = null;
  }
  await update(ref(db, path() + "/blockbuster"), patch);
}

function timerLeft() {
  const timer = bb().timer;
  if (!timer) return 0;
  if (timer.status === "run" && typeof timer.endsAt === "number") return Math.max(0, timer.endsAt - serverNow());
  return timer.remainMs || 0;
}

function collectionWrap(x) { return x; }

async function expireMovie() {
  if (!isHost() || bb().stage !== "movie") return;
  const pass = bb().pass || 1;
  if (pass < 2) {
    const next = otherTeam(bb().active || bb().winner || "gold");
    const left = leftoverMethods(next);
    if (!left.length) { await startTradeOrNext(); return; }
    await update(ref(db, path() + "/blockbuster"), { active: next, steal: false, pass: 2, current: null });
    const endsAt = await writeTimer(MOVIE_MS);
    armExpire(endsAt, () => expireMovie());
    return;
  }
  await startTradeOrNext();
}

function canTrade(team) {
  const col = bb().collection || {};
  const hasThree = playGenres().some((g) => countGenre(col, team, g.id) >= 3);
  const oppHas = playGenres().some((g) => countGenre(col, otherTeam(team), g.id) >= 1);
  const already = bb().traded && bb().traded[team];
  return hasThree && oppHas && !already;
}

async function startTradeOrNext() {
  if (canTrade("gold") || canTrade("blue")) {
    await update(ref(db, path() + "/blockbuster"), { stage: "trade", timer: null, steal: false, current: null });
    return;
  }
  await startH2H((bb().round || 1) + 1);
}

async function applyTrade(team, genre, takeId) {
  if (!isHost() || bb().stage !== "trade") return;
  const collection = JSON.parse(JSON.stringify(bb().collection || {}));
  const bucket = genreBucket(collection, team, genre);
  const ids = Object.keys(bucket).filter((k) => bucket[k] && k !== "_").sort().map((k) => bucket[k]);
  if (ids.length < 3) return;
  ids.slice(0, 3).forEach((id) => {
    const key = Object.keys(bucket).find((k) => bucket[k] === id);
    if (key) delete bucket[key];
  });
  collection[team][genre] = bucket;
  const opp = otherTeam(team);
  let taken = null;
  playGenres().forEach((g) => {
    const b = genreBucket(collection, opp, g.id);
    Object.keys(b).forEach((k) => {
      if (b[k] === takeId) {
        taken = { genre: g.id, key: k };
        delete b[k];
      }
    });
    collection[opp][g.id] = b;
  });
  if (!taken) return;
  const movie = PACK.byId(takeId);
  const gid = movie ? movie.genre : taken.genre;
  if (!collection[team][gid]) collection[team][gid] = {};
  collection[team][gid][nextSlot(collection[team][gid])] = takeId;
  const traded = Object.assign({ gold: false, blue: false }, bb().traded || {});
  traded[team] = true;
  const patch = { collection, traded, trade: null };
  if (hasWon(collection, team)) {
    patch.stage = "over";
    await update(ref(db, path() + "/blockbuster"), patch);
    return;
  }
  await update(ref(db, path() + "/blockbuster"), patch);
  if ((traded.gold || !canTrade("gold")) && (traded.blue || !canTrade("blue"))) {
    await startH2H((bb().round || 1) + 1);
  }
}

async function skipTrade(team) {
  if (!isHost()) return;
  const traded = Object.assign({ gold: false, blue: false }, bb().traded || {});
  if (team) traded[team] = true;
  else { traded.gold = true; traded.blue = true; }
  await update(ref(db, path() + "/blockbuster"), { traded });
  if (traded.gold && traded.blue) await startH2H((bb().round || 1) + 1);
}

async function pumpEngine() {
  if (!isHost()) return;
  if (engineBusy) { pumpEngine.again = true; return; }
  engineBusy = true;
  try {
    do {
      pumpEngine.again = false;
      const state = bb();
      if ((state.stage === "lobby" || state.stage === "over") && state.start && state.start > pumpEngine.lastStart &&
          state.start > serverNow() - 60000) {
        /* TV Start / Play again. startGame() clears the request, so a stale
           start can't stick the TV button or restart a game after a reload. */
        pumpEngine.lastStart = state.start;
        await startGame();
      } else if (state.stage === "h2h" && state.challenge) {
        await tallyChallenge();
      } else if (state.stage === "h2h" && state.open) {
        await considerBuzzes();
      } else if (state.stage === "deal") {
        await applyPicksIfReady();
      } else if (state.stage === "place") {
        await applyPlaceIfReady();
      } else if (state.stage === "movie" && state.claim) {
        await applyClaim(state.claim);
      } else if (state.stage === "trade" && state.trade && state.trade.team) {
        await applyTrade(state.trade.team, state.trade.genre, state.trade.takeId);
      }
      if (state.stage === "h2h" && state.timer && state.timer.status === "run" && state.timer.endsAt && (!expireTimer || expireAt !== state.timer.endsAt)) {
        armExpire(state.timer.endsAt, () => expireH2H());
      }
      if (state.stage === "movie" && state.timer && state.timer.status === "run" && state.timer.endsAt && (!expireTimer || expireAt !== state.timer.endsAt)) {
        armExpire(state.timer.endsAt, () => expireMovie());
      }
    } while (pumpEngine.again);
  } catch (e) {
    console.warn(e);
  }
  engineBusy = false;
  if (pumpEngine.again) pumpEngine();
}
pumpEngine.lastStart = 0;

async function considerBuzzes() {
  const state = bb();
  if (state.challenge || state.paused) return;
  const buzzes = state.buzzes || {};
  const face = state.face || {};
  const ranked = Object.keys(buzzes).map((pid) => ({ pid, at: buzzes[pid] && buzzes[pid].at || 0 }))
    .filter((row) => row.pid === face.gold || row.pid === face.blue)
    .sort((a, b) => a.at - b.at);
  if (!ranked.length) return;
  const latest = ranked[ranked.length - 1];
  if (!state.turn) {
    await onFirstOrNextBuzz(latest.pid);
    return;
  }
  /* A buzz from the team that is on the clock resets it onto the other team. */
  if (teamOfPid(latest.pid) === state.turn && (!considerBuzzes.last || latest.at > considerBuzzes.last)) {
    considerBuzzes.last = latest.at;
    await onFirstOrNextBuzz(latest.pid);
  }
}
considerBuzzes.last = 0;

async function pauseToggle() {
  if (!isHost()) return;
  const state = bb();
  if (!state.timer) return;
  if (state.paused || state.timer.status !== "run") {
    const remain = state.timer.remainMs || timerLeft();
    const endsAt = await writeTimer(remain);
    const expire = state.stage === "h2h" ? expireH2H : expireMovie;
    armExpire(endsAt, () => expire());
    return;
  }
  clearExpire();
  const remain = timerLeft();
  await update(ref(db, path() + "/blockbuster"), {
    paused: true,
    timer: { status: "pause", remainMs: remain, len: state.timer.len || remain, endsAt: null }
  });
}

/* ---------- player writes ---------- */

async function pickTeam(team) {
  if (!uid || !code) return;
  await update(ref(db, path() + "/players/" + uid), { team });
}

async function setPack(id, on) {
  if (!isHost() || id === "base") return;
  const mode = on ? (playMode() === "mega" ? "mega" : "returns") : "base";
  await update(ref(db, path()), {
    "blockbuster/packs": { [id]: !!on, base: true },
    "blockbuster/mode": mode
  });
}

async function setMode(mode) {
  if (!isHost() || (bb().stage && bb().stage !== "lobby")) return;
  if (mode !== "base" && mode !== "returns" && mode !== "mega") return;
  await update(ref(db, path()), {
    "blockbuster/mode": mode,
    "blockbuster/packs": { base: true, returns: mode !== "base" }
  });
}

async function buzz() {
  if (!isFace() || bb().stage !== "h2h" || !bb().open || bb().paused || bb().challenge) return;
  if (bb().turn && teamOfPid(uid) !== bb().turn) return;
  await set(ref(db, path() + "/blockbuster/buzzes/" + uid), { at: serverTimestamp(), name: myName || "Player" });
}

async function challenge() {
  if (bb().stage !== "h2h" || bb().challenge || !bb().turn) return;
  try {
    await set(ref(db, path() + "/blockbuster/challenge"), { by: uid, at: serverTimestamp() });
  } catch (e) {
    setError("Couldn't send that challenge. Try again.");
  }
}

async function submitDeal(keep, give) {
  if (bb().stage !== "deal" || !isFace()) return;
  const keepObj = {}; const giveObj = {};
  keep.forEach((id, i) => { keepObj[i] = id; });
  give.forEach((id, i) => { giveObj[i] = id; });
  await set(ref(db, path() + "/blockbuster/picks/" + uid), { keep: keepObj, give: giveObj, at: serverTimestamp() });
}

async function submitPlace(map) {
  if (bb().stage !== "place" || !isFace()) return;
  const team = myTeam();
  if (!team) return;
  await set(ref(db, path() + "/blockbuster/place/" + team), map);
}

async function setCurrent(team, method) {
  if (bb().stage !== "movie") return;
  if (!(isHost() || isFace())) return;
  await update(ref(db, path() + "/blockbuster"), { current: { team, method } });
}

async function gotIt() {
  const cur = bb().current;
  if (!cur || bb().stage !== "movie") return;
  if (!isClueGiver()) return;
  await update(ref(db, path() + "/blockbuster"), { claim: { team: cur.team, method: cur.method, at: serverTimestamp() } });
  if (window.GNAchieve && isClueGiver()) window.GNAchieve.event("blockbuster", "got", {});
}

function isClueGiver() {
  const face = bb().face || {};
  if (bb().steal) return face[bb().active] === uid;
  return face[bb().active] === uid;
}

async function submitTrade(genre, takeId) {
  const team = myTeam();
  if (!team || bb().stage !== "trade") return;
  await update(ref(db, path() + "/blockbuster"), { trade: { team, genre, takeId, at: serverTimestamp() } });
  if (window.GNAchieve) window.GNAchieve.event("blockbuster", "trade", {});
}

async function sendReact(id) {
  const now = Date.now();
  if (now - lastReact < REACT_GAP) return;
  lastReact = now;
  await set(ref(db, path() + "/reactions/" + uid), { e: id, at: serverTimestamp() });
}

async function balanceTeams() {
  if (!isHost()) return;
  const players = room.players || {};
  const ids = Object.keys(players).sort((a, b) => (players[a].joined || 0) - (players[b].joined || 0));
  const patch = {};
  ids.forEach((pid, i) => { patch[pid + "/team"] = i % 2 === 0 ? "gold" : "blue"; });
  await update(ref(db, path() + "/players"), patch);
}

/* ---------- render ---------- */

/* A player's icon (validated: other players write it) for lobby lists. */
function icoOf(pid) {
  const r = room && room.players && room.players[pid];
  return r && validIcon(r.icon) ? r.icon + " " : "";
}
function playerName(pid) {
  const row = room.players && room.players[pid];
  return row && row.name ? row.name : "Someone";
}

function hostMissing() {
  if (!room || !window.GnHost) return false;
  if (window.GnHost.hostAbsent(room)) return true;
  const host = window.GnHost.host(room);
  const seat = host.id && room.players && room.players[host.id];
  return !!(host.id && seat && window.GnHost.isGone(seat, serverNow()));
}

function renderLobby() {
  const who = (pid) => icoOf(pid) + esc(playerName(pid)) + (pid === room.hostId ? ' <span class="bb-host">Host</span>' : "");
  const gold = teamPlayers("gold").map(who).join(", ") || "Waiting";
  const blue = teamPlayers("blue").map(who).join(", ") || "Waiting";
  const team = myTeam();
  const packs = PACK.packs || [];
  const on = packsOn();
  const mode = playMode();
  const packBits = packs.map((p) => {
    const locked = p.locked || p.id === "base";
    const isOn = p.id === "base" || mode !== "base";
    const can = isHost() && !locked && (bb().stage || "lobby") === "lobby";
    return `<button type="button" class="bb-pack${isOn ? " is-on" : ""}" data-pack="${esc(p.id)}" ${can ? "" : "disabled"}>${esc(p.title)}${locked ? " (always on)" : isOn ? " · on" : " · off"}</button>`;
  }).join("");
  const canMode = isHost() && (bb().stage || "lobby") === "lobby" && mode !== "base";
  const modeBits = mode === "base" ? "" : `<div class="bb-modes">
      <button type="button" class="bb-mode${mode === "returns" ? " is-on" : ""}" data-mode="returns" ${canMode ? "" : "disabled"}>Returns</button>
      <button type="button" class="bb-mode${mode === "mega" ? " is-on" : ""}" data-mode="mega" ${canMode ? "" : "disabled"}>Mega game</button>
    </div>
    <p class="bb-mode-note">${mode === "mega" ? "Mega game: all 12 genres, first to 1 of each wins." : "Returns: 4 genres, first to 2 movies in each wins."}</p>`;
  const startOk = teamPlayers("gold").length >= 2 && teamPlayers("blue").length >= 2;
  const settings = isHost() && gearOpen ? `<div class="bb-gear" id="gear-panel">
      <p class="section-label">Packs</p>
      <div class="bb-packs">${packBits}</div>
      ${modeBits}
      <button type="button" class="btn btn-ghost" id="balance">Balance teams</button>
    </div>` : "";
  return `
    <h2 class="section-label">Your team</h2>
    <div class="bb-teams">
      <button type="button" data-team="gold" class="${team === "gold" ? "is-on" : ""}">Gold</button>
      <button type="button" data-team="blue" class="${team === "blue" ? "is-on" : ""}">Blue</button>
    </div>
    <ul class="bb-list"><li>Gold: ${gold}</li><li>Blue: ${blue}</li></ul>
    ${isHost() ? `<button type="button" class="btn btn-gold" id="start" ${startOk ? "" : "disabled"}>Start game</button>
      <button type="button" class="btn btn-ghost" id="gear" aria-expanded="${gearOpen ? "true" : "false"}">Settings</button>
      ${settings}` : `<p class="bb-status">${hostMissing() ? "The host left. Someone here will start." : "Waiting for the host to start."}</p>`}`;
}

function renderH2h() {
  const face = bb().face || {};
  const myTurn = isFace() && (!bb().turn || teamOfPid(uid) === bb().turn) && bb().open && !bb().challenge && !bb().paused;
  const canChal = !!bb().turn && !bb().challenge;
  return `
    <p class="kicker">Head-to-Head</p>
    <p class="bb-status">${esc(bb().cat || "")}</p>
    <p>${esc(playerName(face.gold))} (Gold) vs ${esc(playerName(face.blue))} (Blue)</p>
    ${isFace() ? `<button type="button" class="bb-buzz" id="bb-buzz" ${myTurn ? "" : "disabled"}>Buzz</button>
      <p class="fine">${(() => {
        const turn = bb().turn;
        if (!turn) return "Name a movie, then buzz. That starts the other team's 15 seconds.";
        if (teamOfPid(uid) === turn) return "Your 15 seconds. Name a movie, then buzz.";
        return "You buzzed. They have 15 seconds. If they buzz back, you get another 15.";
      })()}</p>`
      : `<p class="bb-status">Watch and mime. Don't talk.</p>`}
    ${bb().challenge ? challengeVoteHtml() : canChal ? `<button type="button" class="btn btn-ghost" id="bb-challenge">Challenge</button>` : ""}`;
}

function challengeVoteHtml() {
  const namer = namedFace();
  const mine = (bb().cvotes || {})[uid];
  const t = tallyVotes();
  if (uid === namer) return `<p class="bb-status">Challenge is in. The room is voting.</p>`;
  if (mine) return `<p class="bb-status">Vote locked. ${t.n} of ${t.need} in.</p>`;
  return `<p class="bb-status">Was that title valid?</p>
    <div class="bb-actions">
      <button type="button" class="btn btn-gold" id="cv-ok">Valid</button>
      <button type="button" class="btn btn-ghost" id="cv-no">Not valid</button>
    </div>`;
}

function renderDeal() {
  if (!secretHands || !secretHands.movies) {
    return `<p class="bb-status">${isFace() ? "Loading your movies…" : "Clue-givers are picking movies."}</p>`;
  }
  if (bb().picks && bb().picks[uid]) return `<p class="bb-status">Locked in. Waiting for the other clue-giver.</p>`;
  const role = secretHands.role;
  const needKeep = role === "winner" ? 2 : 1;
  const needGive = role === "winner" ? 2 : 1;
  const cards = secretHands.movies.map((m) => {
    const g = PACK.genreOf(m.genre);
    return `<button type="button" class="bb-card" data-id="${esc(m.id)}"><span class="g">${esc(g ? g.name : m.genre)}</span><span class="t">${esc(m.title)}</span></button>`;
  }).join("");
  return `
    <p class="kicker">${role === "winner" ? "You won. Keep 2, give 2." : "Keep 1, give 1."}</p>
    <p class="fine" id="deal-note">Tap to keep (green) or give (red).</p>
    <div id="deal-cards">${cards}</div>
    <button type="button" class="btn btn-gold" id="deal-done" disabled>Done</button>`;
}

function renderPlace() {
  if (!secretHands || !secretHands.movies) {
    return `<p class="bb-status">${isFace() ? "Loading your three movies…" : "Clue-givers are setting the board."}</p>`;
  }
  const team = secretHands.team || myTeam();
  if (bb().place && bb().place[team]) return `<p class="bb-status">Placed. Waiting for the other team.</p>`;
  const cards = secretHands.movies.map((m) => {
    const g = PACK.genreOf(m.genre);
    return `<button type="button" class="bb-card" data-id="${esc(m.id)}"><span class="g">${esc(g ? g.name : m.genre)}</span><span class="t">${esc(m.title)}</span></button>`;
  }).join("");
  const methods = METHODS.map((m) => `<button type="button" class="btn btn-ghost" data-method="${m.id}">${esc(m.label)}</button>`).join("");
  return `
    <p class="kicker">Assign One Word, Quote It, and Act It.</p>
    <p class="fine" id="place-note">Tap a movie, then a method.</p>
    <div id="place-cards">${cards}</div>
    <div class="bb-actions" id="place-methods">${methods}</div>
    <button type="button" class="btn btn-gold" id="place-done" disabled>Done</button>`;
}

function renderMovie() {
  const cur = bb().current || {};
  const active = bb().active;
  const steal = !!bb().steal;
  const targetTeam = steal ? otherTeam(active) : active;
  const giver = isClueGiver();
  const stalls = (bb().stalls && bb().stalls[targetTeam]) || {};
  const hand = (secretHands && secretHands.movies) || [];
  const byId = {};
  hand.forEach((m) => { byId[m.id] = m; });
  const cards = METHODS.map((m) => {
    const stall = stalls[m.id] || {};
    const movie = stall.id && (PACK.byId(stall.id) || byId[stall.id]);
    const title = giver && movie && !stall.got ? movie.title : stall.got && stall.title ? stall.title : m.label;
    const on = cur.team === targetTeam && cur.method === m.id;
    return `<button type="button" class="bb-card${on ? " is-on" : ""}${stall.got ? " is-keep" : ""}" data-stall="${m.id}" data-team="${targetTeam}" ${stall.got ? "disabled" : ""}"><span class="g">${esc(m.label)}</span><span class="t">${esc(title)}</span></button>`;
  }).join("");
  return `
    <p class="kicker">${steal ? "Steal" : "Movie round"} · ${active === "blue" ? "Blue" : "Gold"}</p>
    ${giver ? `<p class="fine">Your teammates guess out loud. Tap a movie, then Got it.</p>${cards}
      <button type="button" class="btn btn-gold" id="got-it" ${cur.method ? "" : "disabled"}>Got it</button>`
      : `<p class="bb-status">Guess out loud. Don't look at the clue-giver's phone.</p>`}`;
}

function renderTrade() {
  const team = myTeam();
  const col = bb().collection || {};
  const mine = canTradeFor(team);
  if (bb().traded && team && bb().traded[team]) return `<p class="bb-status">Your team is done trading.</p>`;
  if (!mine) return `<p class="bb-status">${isHost() ? "Waiting, or skip the trade." : "Waiting for a trade, or the host to skip."}</p>`;
  const genres = playGenres().filter((g) => countGenre(col, team, g.id) >= 3);
  const opp = otherTeam(team);
  const takes = [];
  playGenres().forEach((g) => {
    const b = genreBucket(col, opp, g.id);
    Object.keys(b).forEach((k) => {
      if (!b[k] || k === "_") return;
      const movie = PACK.byId(b[k]);
      takes.push({ id: b[k], genre: g, title: movie ? movie.title : "Movie" });
    });
  });
  return `
    <p class="kicker">Trade 3 of one genre for one of theirs.</p>
    <p class="fine">Discard</p>
    ${genres.map((g) => `<button type="button" class="bb-card" data-trade-genre="${g.id}"><span class="t">${esc(g.name)}</span></button>`).join("")}
    <p class="fine">Take</p>
    ${takes.map((t) => `<button type="button" class="bb-card" data-take="${esc(t.id)}"><span class="g">${esc(t.genre.name)}</span><span class="t">${esc(t.title)}</span></button>`).join("")}
    <button type="button" class="btn btn-gold" id="trade-done" disabled>Trade</button>
    <button type="button" class="btn btn-ghost" id="trade-skip">Skip</button>`;
}

function canTradeFor(team) {
  if (!team) return false;
  const col = bb().collection || {};
  const hasThree = playGenres().some((g) => countGenre(col, team, g.id) >= 3);
  const oppHas = playGenres().some((g) => countGenre(col, otherTeam(team), g.id) >= 1);
  const already = bb().traded && bb().traded[team];
  return hasThree && oppHas && !already;
}

function renderOver() {
  const col = bb().collection || {};
  const champ = hasWon(col, "gold") ? "Gold" : hasWon(col, "blue") ? "Blue" : "That's a wrap";
  return `<p class="kicker">Final</p><p class="bb-status">${esc(champ)}${champ === "That's a wrap" ? "" : " wins!"}</p>
    ${isHost() ? `<button type="button" class="btn btn-gold" id="again">Play again</button>` : ""}`;
}

function remoteHtml() {
  if (!isHost()) return "";
  const stage = bb().stage || "lobby";
  const bits = [];
  if (stage === "h2h") {
    bits.push(`<button type="button" class="btn btn-ghost" id="h-skip">Skip category</button>`);
  }
  if (stage === "h2h" || stage === "movie") bits.push(`<button type="button" class="btn btn-ghost" id="h-pause">${bb().paused ? "Resume" : "Pause"}</button>`);
  if (stage === "trade") bits.push(`<button type="button" class="btn btn-ghost" id="h-skip-trade">Skip trade</button>`);
  if (stage === "over") bits.push(`<button type="button" class="btn btn-gold" id="h-again">Play again</button>`);
  return bits.join("");
}

/* A phone-made room has no TV yet: the host can pair one by its code. */
function paintTvRow(stage) {
  const slot = $("qh-slot");
  if (!slot) return;
  const want = isHost() && stage === "lobby" && !room.tvId;
  slot.hidden = !want;
  if (!want || slot.dataset.qh) return;
  import("../quickhost.js").then((qh) => {
    qh.mountTvRow(slot, { getCode: () => code });
  }).catch(() => {});
}

/* Achievements: winning a face-off and the final result. */
function noteAch() {
  const A = window.GNAchieve;
  const b = bb();
  if (!A || !uid || room.game !== "blockbuster") return;
  const key = code + ":" + (b.start || 0) + ":" + (b.attempt || 0);
  const face = b.face || {};
  if (b.stage === "deal" && b.winner && face[b.winner] === uid) A.event("blockbuster", "duel", { key: key });
  if (b.stage === "over" && (myTeam() || isHost())) {
    const won = !!myTeam() && hasWon(b.collection || {}, myTeam());
    A.event("blockbuster", "done", { key: key, host: isHost(), won: won, shutout: won && genresHeld(b.collection || {}, otherTeam(myTeam())).length === 0 });
  }
}

function render() {
  show(els.connect, false);
  if (!code || !room) return;
  const stage = (room.game === "blockbuster" ? (bb().stage || "lobby") : "lobby");
  noteAch();
  if (els["room-code"]) els["room-code"].textContent = code;
  if (stage === "lobby") setHint("Pick Gold or Blue. The first phone in hosts.");
  else if (stage === "h2h") setHint("No sequels of a title already named.");
  else setHint("");
  let html = "";
  if (stage === "lobby") html = renderLobby();
  else if (stage === "h2h") html = renderH2h();
  else if (stage === "deal") html = renderDeal();
  else if (stage === "place") html = renderPlace();
  else if (stage === "movie") html = renderMovie();
  else if (stage === "trade") html = renderTrade();
  else if (stage === "over") html = renderOver();
  els.view.innerHTML = html;
  paintTvRow(stage);
  show(els.react, !!uid && stage !== "lobby");
  if (els.react && !els.react.dataset.ready) {
    els.react.innerHTML = REACTIONS.map((r) => `<button type="button" data-react="${r.id}" aria-label="${esc(r.label)}">${r.emoji}</button>`).join("");
    els.react.dataset.ready = "1";
  }
  const remote = remoteHtml();
  els.remote.innerHTML = remote;
  show(els.remote, isHost() && !!remote);
  bindView();
}

let dealSel = { keep: [], give: [] };
let placeSel = { pick: "", map: {} };
let tradeSel = { genre: "", takeId: "" };

function bindView() {
  els.view.querySelectorAll("[data-team]").forEach((btn) => {
    if (btn.getAttribute("data-stall")) return;
    btn.addEventListener("click", () => pickTeam(btn.getAttribute("data-team")));
  });
  els.view.querySelectorAll("[data-pack]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-pack");
      setPack(id, playMode() === "base");
    });
  });
  els.view.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.getAttribute("data-mode")));
  });
  ["start", "again", "h-again"].forEach((id) => {
    const btn = $(id);
    if (btn) btn.addEventListener("click", () => startGame());
  });
  if ($("balance")) $("balance").addEventListener("click", () => balanceTeams());
  if ($("bb-buzz")) $("bb-buzz").addEventListener("click", () => buzz());
  if ($("bb-challenge")) $("bb-challenge").addEventListener("click", () => challenge());
  if ($("h-skip")) $("h-skip").addEventListener("click", () => skipCategory());
  if ($("h-pause")) $("h-pause").addEventListener("click", () => pauseToggle());
  if ($("h-skip-trade")) $("h-skip-trade").addEventListener("click", () => skipTrade());
  if ($("got-it")) $("got-it").addEventListener("click", () => gotIt());
  if ($("cv-ok")) $("cv-ok").addEventListener("click", () => voteChallenge(true));
  if ($("cv-no")) $("cv-no").addEventListener("click", () => voteChallenge(false));
  if ($("gear")) $("gear").addEventListener("click", () => { gearOpen = !gearOpen; render(); });

  /* Deal keep/give toggles: first taps keep, tapping a kept card moves it to give, etc. */
  const dealCards = els.view.querySelector("#deal-cards");
  if (dealCards && secretHands && secretHands.movies) {
    const role = secretHands.role;
    const needKeep = role === "winner" ? 2 : 1;
    const needGive = role === "winner" ? 2 : 1;
    if (!dealSel.role) dealSel = { keep: [], give: [], role };
    const paint = () => {
      dealCards.querySelectorAll(".bb-card").forEach((btn) => {
        const id = btn.getAttribute("data-id");
        btn.classList.toggle("is-keep", dealSel.keep.includes(id));
        btn.classList.toggle("is-give", dealSel.give.includes(id));
      });
      const done = $("deal-done");
      if (done) done.disabled = !(dealSel.keep.length === needKeep && dealSel.give.length === needGive);
    };
    dealCards.querySelectorAll(".bb-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        if (dealSel.keep.includes(id)) {
          dealSel.keep = dealSel.keep.filter((x) => x !== id);
          if (dealSel.give.length < needGive) dealSel.give.push(id);
        } else if (dealSel.give.includes(id)) {
          dealSel.give = dealSel.give.filter((x) => x !== id);
        } else if (dealSel.keep.length < needKeep) {
          dealSel.keep.push(id);
        } else if (dealSel.give.length < needGive) {
          dealSel.give.push(id);
        }
        paint();
      });
    });
    if ($("deal-done")) $("deal-done").addEventListener("click", () => submitDeal(dealSel.keep, dealSel.give));
    paint();
  } else {
    dealSel = { keep: [], give: [] };
  }

  const placeCards = els.view.querySelector("#place-cards");
  if (placeCards && secretHands && secretHands.movies) {
    if (!placeSel.map) placeSel = { pick: "", map: {} };
    const paint = () => {
      placeCards.querySelectorAll(".bb-card").forEach((btn) => {
        const id = btn.getAttribute("data-id");
        const method = Object.keys(placeSel.map).find((k) => placeSel.map[k] === id);
        btn.classList.toggle("is-on", placeSel.pick === id);
        btn.classList.toggle("is-keep", !!method);
        const g = btn.querySelector(".g");
        if (g) {
          const movie = secretHands.movies.find((m) => m.id === id);
          const genre = PACK.genreOf(movie && movie.genre);
          const label = method ? METHODS.find((m) => m.id === method).label : (genre ? genre.name : "");
          g.textContent = label;
        }
      });
      const done = $("place-done");
      if (done) done.disabled = !(placeSel.map.word && placeSel.map.quote && placeSel.map.act);
    };
    placeCards.querySelectorAll(".bb-card").forEach((btn) => {
      btn.addEventListener("click", () => { placeSel.pick = btn.getAttribute("data-id"); paint(); });
    });
    els.view.querySelectorAll("[data-method]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!placeSel.pick) return;
        const method = btn.getAttribute("data-method");
        Object.keys(placeSel.map).forEach((k) => { if (placeSel.map[k] === placeSel.pick) delete placeSel.map[k]; });
        placeSel.map[method] = placeSel.pick;
        placeSel.pick = "";
        paint();
      });
    });
    if ($("place-done")) $("place-done").addEventListener("click", () => submitPlace(placeSel.map));
    paint();
  } else {
    placeSel = { pick: "", map: {} };
  }

  els.view.querySelectorAll("[data-stall]").forEach((btn) => {
    btn.addEventListener("click", () => setCurrent(btn.getAttribute("data-team"), btn.getAttribute("data-stall")));
  });

  const tradeGenreBtns = els.view.querySelectorAll("[data-trade-genre]");
  if (tradeGenreBtns.length) {
    const paint = () => {
      els.view.querySelectorAll("[data-trade-genre]").forEach((b) => b.classList.toggle("is-on", b.getAttribute("data-trade-genre") === tradeSel.genre));
      els.view.querySelectorAll("[data-take]").forEach((b) => b.classList.toggle("is-on", b.getAttribute("data-take") === tradeSel.takeId));
      if ($("trade-done")) $("trade-done").disabled = !(tradeSel.genre && tradeSel.takeId);
    };
    tradeGenreBtns.forEach((b) => b.addEventListener("click", () => { tradeSel.genre = b.getAttribute("data-trade-genre"); paint(); }));
    els.view.querySelectorAll("[data-take]").forEach((b) => b.addEventListener("click", () => { tradeSel.takeId = b.getAttribute("data-take"); paint(); }));
    if ($("trade-done")) $("trade-done").addEventListener("click", () => submitTrade(tradeSel.genre, tradeSel.takeId));
    if ($("trade-skip")) $("trade-skip").addEventListener("click", () => skipTrade(myTeam()));
    paint();
  }
}

els.react && els.react.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-react]");
  if (btn) sendReact(btn.getAttribute("data-react"));
});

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
    try {
      const user = await ensureUser();
      if (user) uid = user.uid;
    } catch (e) {}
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

/* ---------- boot ---------- */

async function quickHost() {
  try {
    const mod = await import("../quickhost.js");
    if (!mod.wantsQuickHost()) return false;
    show(els.gate, false);
    show(els.connect, true);
    const next = await mod.quickHostRoom("blockbuster");
    uid = (await mod.settledUid()) || uid;
    if (await joinRoom(next, mod.hostName(), true)) return true;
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
    const saved = (() => { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || "null"); } catch (e) { return null; } })();
    const name = qName || (saved && saved.code === qCode ? cleanName(saved.name) : "");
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
