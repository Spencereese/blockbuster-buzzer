/* TV Trivia: host and player phones.
   Uses the same rooms/{CODE} records as Buzzer Room (players, scores,
   12-hour expiry) with game: "trivia" and a trivia node:

   rooms/{CODE}/trivia
     stage:    "lobby" | "round" | "intro" | "question" | "reveal" | "over"
     rnd, rtitle: round number and title shown on the round card
     paused:   true while the host has paused the game
     pack:     pack title shown on the TV
     total:    questions in this game
     n:        current question index (0-based)
     q, cat:   current question text (pushed when it is shown)
     answer:   only written when the host reveals it
     open:     buzzers open
     attempt:  bumps every time buzzing reopens; buzzes carry it
     pts:      points for a right answer
     out/{uid}: true for players who missed this question
     buzzes/{uid}: { at: server time, a: attempt, name }
     timer:    { status: "run" | "pause", endsAt, remainMs, len }
     result:   { uid, name, ok, pts, n } last call by the host
     mode:     "buzz" (buzzer race), "wedges" (category wheel) or "answer"
               (everyone answers every question on their phone)
     Answer on phone (mode "answer", and the final question of a wager game):
       ask:      "phone" while a question is answered on phones
       choices:  { 0..3: text } for multiple choice (no correct index until
                 the reveal writes ci); none for typed custom questions
       qAt:      server time the question opened (speed bonus)
       locked/{uid}: true once that player locked in (TV lights them up)
       results/{uid}: { ok, pts, p: pick, w: wager } written at the reveal
     Final wager:
       wager:    true when the host turned the final wager round on
       stage "wager": players bet 0..their score; wlocked/{uid} once locked
       final:    true on the final (wagered) question
     secret/{CODE}/a/{n}/{uid} and secret/{CODE}/w/{uid} hold answers and
       bets. Only the host can read them, so players can't copy each other.
     Party modes (mode "vote" = Most likely to, mode "fib" = Fib Hunt):
       stages vote/vreveal and fwrite/fvote/freveal; voted, fdone, fvoted
       flags; tally, opts, ri, fauth, redo written by the host. Votes, fakes,
       authorship and the real answer live in secret/{CODE} (v, f, fv, own,
       real) until the reveal. See the Party modes section below.
     Category mix (mix: true, the default question source for buzz/answer):
       cvote/{uid}/{cat}: lobby picks (up to 3 per phone, own slot only)
       cats/{cat}: categories in play; wedges/{uid}/{cat} earned by a
       player's first right answer in that category; wedgewin: game ends
       when someone holds every category in play (wwin = their uid).
       Round cards: rkind "mix" (opening) or "mini" (themed mini-round,
       rcat = its category).
     Classic (board game) setting = Category wheel only:
       stage "pick": turn picks a category, then the host pushes a question
       turn:     uid whose turn it is
       pick:     { uid, cat } written by the turn player's phone
       wedges/{uid}/{cat}: true for every category that player has won

   Room setup (TV first):
     tvId:   the TV that opened the room (tv.html creates it)
     hostId: the first phone to join, or whoever taps I'm hosting in the
             lobby. The host is also a player (players/{hostId}).
     trivia/start: server time the TV's Start button was pressed; the
             host phone, which holds the deck, sees it and starts.

   Never lose a game (v2.21):
     secret/{CODE}/td: { d: the host's deck as JSON, at } so a reloaded or
       replacement host carries on (only the current host can read it).
     beats/{CODE}/h: host heartbeat every 10 s. If it goes quiet for 30 s
       mid-game, any seated player may take over hosting (rules enforce it).
     players/{uid}/on: presence (onDisconnect sets false). Offline players
       are skipped in turn order and in "everyone has answered" checks.
     trivia/step: bumps by exactly 1 on every host step; the rules refuse a
       stale or duplicate step from a second tab or phone.

   Answers live on the host phone (localStorage deck, mirrored to secret/td).
   Because the host also plays, the host phone hides the answer until
   someone else buzzes in (buzzer race) or while it is the host's own turn
   (category wheel). Once the host has seen an answer they sit that
   question out (trivia/out/{hostId}). If the host buzzes first, Right or
   Wrong reveals the answer on the TV so everyone can check.
   rooms/{CODE}/reactions/{uid}: { e: reaction id, at: server time } (one
     slot per player, rate limited by the rules; the TV floats them).
   players/{uid}/av: avatar color index picked on the phone.
   Rules: only the host can write trivia fields (the TV can only set up
   the lobby and ask to start); a player can only write their own buzz,
   once per attempt, while buzzers are open.

   Lock-in and reveal (v2.34): every mode answers on the phone. Nobody
   judges themselves: the host phone grades, reveals and moves on by
   itself (trivia/due = server time of the next automatic step).
     who/{uid}:  only these players may answer (Wheel turn, Pursuit unit)
     d:          difficulty of the question on screen (1 easy .. 3 hard)
     diff:       the game's setting (easy | mixed | hard)
     finale:     double | wager | ghost; x2 = this question counts double
     twists:     the Screw and a Bluff round are on
     tok/{uid}:  holds the Screw this question; screw/{uid} = { t, n, at }
     sdl/{uid}:  a screwed player's answer deadline (server time)
     gf:         Ghost final is on; ghost/{uid} = out of lives (half points)
     bluff:      a Bluff round (Fib Hunt rules) inside a Quiz game
     six:        the Classic Six names and colours are in use
     results/{uid}.s streak, .k screw points, .g turned ghost, .b bonus */
import { db, auth, ensureUser, onUser, displayName, iconField, validIcon, guestId } from "../../auth.js";
import * as Sets from "./sets.js";
import { TEMPLATES, THEMES } from "./kit.js";
import * as Mc from "./mc.js";
import {
  normalizeList,
  syncCustom,
  primaryPath,
  payloadFromList
} from "./custom-sync.js";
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
import { joinHost, takeHost, handOff, autoHost, markOnline as presenceOn, markLeaving as presenceOff } from "../hostsync.js";
import { isRevealStep, showForward, forwardLabel, skipsRoundCard } from "./forward.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const PLAYER_KEY = (function () {
  try {
    const p = new URLSearchParams(location.search).get("play");
    const map = { quiz: "answer", answer: "answer", pursuit: "pursuit", likely: "vote", vote: "vote", fib: "fib" };
    return map[p] ? "gn-player-trivia-" + map[p] : "gn-player-trivia";
  } catch (e) { return "gn-player-trivia"; }
})();
const CUSTOM_KEY = "gn-trivia-custom";
const DECK_KEY = "gn-trivia-deck";
const PREFS_KEY = "gn-trivia-prefs";
/* The last SEEN_MAX questions this phone has hosted (short ids), so new
   games deal fresh cards first, across games and nights. */
const SEEN_KEY = "gn-trivia-seen";
const SEEN_MAX = 400;
const CUSTOM_ID = "custom";
const MIX_ID = "mix";
const SIX_ID = "six";
const MIX_RUN = 4;
const MINI_SIZE = 3;
const MAX_PICKS = 3;
const AV_KEY = "gn-trivia-av";
const ROUND_SIZE = 5;
const REACT_GAP = 1600;
const AVATARS = Array.isArray(window.TRIVIA_AVATARS) ? window.TRIVIA_AVATARS : [];
const REACTIONS = Array.isArray(window.TRIVIA_REACTIONS) ? window.TRIVIA_REACTIONS : [];

const $ = (id) => document.getElementById(id);
const els = {};
[
  "connect", "error", "gate", "host", "player", "join-host", "tv-tip", "h-buzz", "h-me", "claim-host", "join-form", "join-code", "join-name",
  "join-submit", "room-code", "tv-hint", "setup", "final", "final-winner", "lobby-players", "packs",
  "count", "count-opt", "start", "custom", "sets-home", "sets-list", "custom-row", "tpl-view", "tpl-list", "tpl-back", "set-colors", "set-cloud", "set-play", "qrows", "q-add", "end-actions", "end-again", "end-new", "end-menu", "set-view", "set-meta", "set-name", "set-emoji", "set-vis", "set-nudge", "set-back", "set-del", "set-mc", "custom-done", "play", "q-meta", "h-question", "h-answer",
  "fair-time", "fair-presets", "fair-go", "fair-stop", "first-kicker", "h-first", "judge", "right", "wrong",
  "h-order", "advance", "reveal", "h-scores", "end", "end-confirm", "end-yes", "end-no", "host-leave",
  "p-meta", "p-wait", "p-wait-names", "p-question", "p-clock", "place", "gap", "buzz", "p-answer", "board", "player-leave",
  "mode", "mode-lock", "h-cats", "p-cats",
  "join-av", "p-reacts", "h-reacts", "remote", "pause", "skip",
  "wager-toggle", "h-results", "diff", "diff-opt", "finale", "finale-opt", "twists-opt", "twists-row", "h-screw", "p-screw",
  "p-pad", "p-choices", "p-type", "p-type-input", "p-lock-note", "p-wager", "p-wager-range", "p-wager-num", "p-wager-max",
  "h-pad", "h-choices", "h-type", "h-type-input", "h-lock-note", "h-wager", "h-wager-range", "h-wager-num", "h-wager-max",
  "p-party", "p-vote", "p-fib", "p-fib-input", "p-party-note", "h-party", "h-vote", "h-fib", "h-fib-input", "h-party-note",
  "edit-prompts", "prompts", "prompt-form", "prompt-text", "prompt-list", "prompts-done",
  "h-cvote", "p-cvote",
  "h-code", "settings", "settings-open", "settings-done", "settings-title", "h-bar", "timer-open", "more-open", "more",
  "adjust-scores", "play-leave", "fair", "final-fix", "board-label", "lobby-label",
  "t-forward", "host-open", "host-sheet", "host-done", "skip-confirm", "skip-ask", "skip-yes", "skip-no",
  "net", "host-gone", "host-gone-name", "take-over", "h-pu", "p-pu", "plen", "plen-opt",
  "pteams", "pcset", "h-team", "p-team",
  "reclaim", "reclaim-q", "reclaim-sub", "reclaim-yes", "reclaim-no", "h-clock"
].forEach((id) => { els[id] = $(id); });

let uid = "";
let role = "";
let code = "";
let myName = "";
let room = null;
let unwatch = null;
let serverOffset = 0;
let offsetKnown = false;
let offsetResolve = null;
const offsetReady = new Promise((resolve) => { offsetResolve = resolve; });
let busy = false;
let buzzing = false;
let clock = 0;
let fairSeconds = 20;
let editIndex = -1;
let editSetId = "";
let roomSetIdx = {};
let unsets = null;
let setsUser = "";
const sharedCache = {};
let autoKey = "";
/* Last question the typed/fib fields were filled for. Cleared when the
   question index or text changes, not on mid-question re-renders. */
let typedFor = "";
function syncTypedAnswerFields(t, stage) {
  const key = (!t || stage === "lobby" || stage === "over") ? "" : (typeof t.n === "number" ? t.n : "") + ":" + (t.q || "");
  if (key === typedFor) return;
  typedFor = key;
  ["h-type-input", "p-type-input", "h-fib-input", "p-fib-input"].forEach((id) => {
    if (els[id]) els[id].value = "";
  });
}
let expiredKey = "";
let lastBuzzKey = "";
const prefs = readJson(PREFS_KEY, {}) || {};
let packId = typeof prefs.pack === "string" ? (prefs.pack === CUSTOM_ID ? "set:" + Sets.DEFAULT_ID : prefs.pack) : "mix";
let countPref = typeof prefs.count === "number" ? prefs.count : 20;
let fibCountPref = [5, 10, 20].indexOf(prefs.fibCount) !== -1 ? prefs.fibCount : 10;
function partyCount() { return modePref === "fib" ? fibCountPref : countPref; }
const ptsPref = 1;
/* Buzzer race is gone from the menu: old "buzz" prefs play Quiz. */
let modePref = ["answer", "vote", "fib", "pursuit"].indexOf(prefs.mode) !== -1 ? prefs.mode : "answer";
/* Pursuit board length: "quick" (about 25 min) or "classic" (about an hour). */
let lenPref = prefs.plen === "quick" ? "quick" : "classic";
/* Pursuit teams (0 = everyone for themselves, or 2-4 teams) and the
   category set ("" = Game Night, "six" = Classic Six). */
let teamsPref = [2, 3, 4].indexOf(prefs.pteams) !== -1 ? prefs.pteams : 0;
let csetPref = prefs.cset === "six" ? "six" : "";
/* Category Wheel is retired. Saved "classic" / "wedges" prefs open Quiz.
   A room already playing wedges can still finish; the lobby will not start
   a new one. ?play=wheel and ?play=wedges are ignored. */
let classicPref = false;
if (prefs.mode === "wedges" || prefs.classic === true) modePref = "answer";
/* A home tile opens one mode (?play=). Trivia Night has no play param.
   The room stays game "trivia" either way, so old links and saved rooms
   still land here. */
const PLAY_LOCK = (function () {
  try {
    const p = new URLSearchParams(location.search).get("play");
    const map = { quiz: "answer", answer: "answer", pursuit: "pursuit", likely: "vote", vote: "vote", fib: "fib" };
    return map[p] || "";
  } catch (e) { return ""; }
})();
const PLAY_TITLES = { answer: "Quiz", pursuit: "Pursuit", vote: "Most Likely To", fib: "Fib Hunt" };
const PLAY_HOW = {
  answer: "Everyone answers on their phone. Fastest right answer scores most.",
  pursuit: "Roll, move, and answer. Win a wedge at each HQ, then race into the hub.",
  vote: "Vote for who fits the prompt, yourself included. Vote with the room to score.",
  fib: "Write a fake answer, then find the real one. Truth scores, and so does a fool."
};
if (PLAY_LOCK) { classicPref = false; modePref = PLAY_LOCK; }
if (PLAY_LOCK && modePref === "answer" && packId === "fibs") packId = "mix";
function roomPlayMode() {
  const mode = room && room.trivia && room.trivia.mode;
  if (mode === "fib" || mode === "vote" || mode === "pursuit" || mode === "answer") return mode;
  return PLAY_LOCK || "";
}
/* TV-room picks seed trivia.mode. The host setup follows that mode so
   Start cannot overwrite Pursuit with a saved Quiz preference. */
function adoptRoomMode() {
  if (PLAY_LOCK) return;
  const mode = room && room.trivia && room.trivia.mode;
  if (mode === "buzz" || mode === "answer") { modePref = "answer"; classicPref = false; return; }
  if (mode === "vote" || mode === "fib" || mode === "pursuit") { modePref = mode; classicPref = false; }
}
function playTitle() {
  if (PLAY_LOCK) return PLAY_TITLES[PLAY_LOCK] || "Trivia Night";
  const t = room && room.trivia;
  /* Bluff rounds reuse Fib Hunt rules. Regular Trivia Night keeps TRIVIA NIGHT. */
  if (t && t.bluff) return "Trivia Night";
  const mode = roomPlayMode();
  if (!mode || mode === "answer") return "Trivia Night";
  return PLAY_TITLES[mode] || "Trivia Night";
}
function applyBrand() {
  const title = playTitle();
  const barTitle = document.querySelector(".game-bar-title");
  if (barTitle) barTitle.textContent = title;
  const rulesBtn = document.getElementById("open-rules");
  if (rulesBtn) rulesBtn.setAttribute("aria-label", "How to play " + title);
  document.title = title + " · Game Night";
}
const wedgeWinPref = false;
function effMode() { return classicPref ? "wedges" : modePref; }
function quizPref() { return !classicPref && modePref === "answer"; }
function mixOn() { return quizPref() && packId === MIX_ID; }
function normDiff(want) {
  if (want === "easy" || want === "hard" || want === "standard") return want;
  if (want === "mixed") return "standard";
  return "standard";
}
let diffPref = normDiff(prefs.diff);
let finalePref = ["double", "wager", "ghost"].indexOf(prefs.finale) !== -1 ? prefs.finale : prefs.wager === true ? "wager" : "ghost";
let twistsPref = prefs.twists !== false;
let wagerPref = finalePref === "wager";
function wagerOn() { return wagerPref && quizPref(); }
let pickKey2 = "";
let lockKey = "";
let sending = false;
let pickKey = "";
let startKey = 0;
let lobbyKey = 0;
let seenKey = "";
let avPref = (() => {
  const saved = Number(localStorage.getItem(AV_KEY));
  if (Number.isInteger(saved) && saved >= 0 && saved < AVATARS.length) return saved;
  const pick = new Uint32Array(1);
  crypto.getRandomValues(pick);
  return AVATARS.length ? pick[0] % AVATARS.length : 0;
})();
let lastReact = 0;
/* Host phone UI state (not synced): folded panels + score fixing. */
let timerOpen = false;
let moreOpen = false;
let hostOpen = false;
let adjustScores = false;
/* The action captured when the finger went down, so a timer tick that
   relabels the same button cannot turn a Reveal tap into Next. */
let armedAct = "";
/* Never lose a game: deck mirror, host heartbeat, presence. */
const BEAT_MS = 10000;
const GONE_MS = 35000;
let deckRestoring = false;
let hostBeat = null;
let unbeat = null;
let connected = false;
let everConnected = false;
let netTimer = 0;
let secretClear = Promise.resolve();
let hostSince = 0;
const CATS = Array.isArray(window.TRIVIA_CATEGORIES) ? window.TRIVIA_CATEGORIES : [];
const CAT_IDS = CATS.map((c) => c.id);
function catInfo(id) { return CATS.find((c) => c.id === id) || null; }

/* ---------- small helpers ---------- */

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}
function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
/* Errors float over the page (no layout shift) and clear themselves. */
let errorTimer = 0;
function setError(message) {
  setText(els.error, message || "");
  if (errorTimer) clearTimeout(errorTimer);
  errorTimer = message ? setTimeout(() => { errorTimer = 0; setText(els.error, ""); }, 4500) : 0;
}
function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}
function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
function cleanName(value) {
  return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}
function showName(value) { return cleanName(value) || "Player"; }
function cleanText(value, max) {
  return String(value || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}
function serverNow() { return Date.now() + serverOffset; }
function isExpired(createdAt) {
  return offsetKnown && typeof createdAt === "number" && createdAt > 0 && createdAt < serverNow() - TWELVE_HOURS;
}
function randomCode() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 4; i += 1) out += letters[bytes[i] % 26];
  return out;
}
function friendlyError(error) {
  const c = error && error.code;
  if (c === "auth/network-request-failed") return "Couldn't reach the room. Check your connection.";
  if (c === "PERMISSION_DENIED" || /permission/i.test(String(error && error.message))) return "This room isn't allowing that.";
  return "Couldn't connect. Try again.";
}
function roomPath(rest) { return "rooms/" + code + (rest ? "/" + rest : ""); }
function savePrefs() { writeJson(PREFS_KEY, { pack: packId, count: countPref, fibCount: fibCountPref, mode: modePref, classic: classicPref, plen: lenPref, pteams: teamsPref, cset: csetPref, diff: diffPref, finale: finalePref, twists: twistsPref }); }

/* Host phone: keep the lobby line on the TV in step with the setup. */
function lobbySync() {
  if (role !== "host" || (trivia().stage || "lobby") !== "lobby") return;
  hostUpdate({
    "trivia/mode": effMode(),
    "trivia/pack": lobbyPackTitle(),
    "trivia/wager": wagerOn(),
    "trivia/diff": isParty(effMode()) ? null : diffPref,
    "trivia/finale": quizPref() ? finalePref : null,
    "trivia/mix": mixOn() ? true : null,
    "trivia/pursuit": lobbyPursuit()
  });
}
function showCodeInUrl(value) {
  try {
    const url = new URL(location.href);
    if (value) url.searchParams.set("room", value);
    else url.searchParams.delete("room");
    url.searchParams.delete("name");
    const qs = url.searchParams.toString();
    history.replaceState(null, "", url.pathname + (qs ? "?" + qs : "") + url.hash);
  } catch (e) {}
}
function tvUrl() {
  const play = (PLAY_LOCK === "fib" || roomPlayMode() === "fib") ? "&play=fib" : "";
  return new URL("../../tv.html?room=" + code + play, location.href).href;
}

/* ---------- packs and custom questions ---------- */

function builtInPacks() { return Array.isArray(window.TRIVIA_PACKS) ? window.TRIVIA_PACKS : []; }
/* Pack rows: [q, a, cat, [3 wrong], d] (d = 1 easy, 2 medium, 3 hard). */
function packItem(row) {
  return { q: row[0], a: row[1], cat: row[2] || "wild", wrong: Array.isArray(row[3]) ? row[3].slice(0, 3) : null, d: tierOf(row[4]) };
}
function houseKeep(item) {
  if (!window.GnHouse || !window.GnHouse.allow) return true;
  return window.GnHouse.allow("trivia", item && item.q, item);
}
function fromSetItem(i) {
  const out = { q: i.q, a: i.a, cat: i.cat, d: 2 };
  const w = Mc.cleanWrong(i.wrong, i.a);
  if (w) out.wrong = w;
  if (i.t) out.t = i.t;
  return out;
}
function choicePool() { return Mc.packPool(window.TRIVIA_PACKS || []); }
function readFormWrongs(answer) {
  if (!els["custom-w0"] || !els["custom-w1"] || !els["custom-w2"]) return null;
  return Mc.cleanWrong([els["custom-w0"].value, els["custom-w1"].value, els["custom-w2"].value], answer);
}
function writeFormWrongs(wrong) {
  if (!els["custom-w0"] || !els["custom-w1"] || !els["custom-w2"]) return;
  const w = wrong || ["", "", ""];
  els["custom-w0"].value = w[0] || "";
  els["custom-w1"].value = w[1] || "";
  els["custom-w2"].value = w[2] || "";
}
/* Classic Six rows: [q, a, slot, d, [other accepted answers]]. */
function sixItem(row) {
  return { q: cleanText(row[0], 300), a: cleanText(row[1], 200), cat: row[2], d: tierOf(row[3]), al: Array.isArray(row[4]) ? row[4].slice(0, 6) : null };
}
function sixRows() { return (Array.isArray(window.TRIVIA_SIX) ? window.TRIVIA_SIX : []).filter((row) => Array.isArray(row) && CAT_IDS.indexOf(row[2]) !== -1); }
function readCustomStorage() {
  const list = readJson(CUSTOM_KEY, []);
  return Array.isArray(list) ? list : [];
}

function paintCustomSaved() { paintCloud(); }
/* Where this phone's sets stand: icon only (phone, spinning ring, cloud with a tick, or a warning). */
function paintCloud() {
  const box = els && els["set-cloud"];
  if (!box) return;
  const state = Sets.cloudState();
  if (!box.firstChild) {
    box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect class="k-c-local" x="7" y="3" width="10" height="18" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<circle class="k-c-pending" cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="14 36" stroke-linecap="round"/>' +
      '<path class="k-c-synced" d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 9.4 4.3 4.3 0 0 1 17 18zM9.5 13.5l2 2 3.5-3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="k-c-error" d="M12 4 2.5 20h19zM12 10v4.5M12 17.5v.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  box.className = "k-cloud is-" + state;
  box.setAttribute("aria-label", state);
}

let customBackupTimer = 0;
let customBackupChain = Promise.resolve();
/* After an edit to My questions: write the exact list to the old cloud backup
   (users/{uid}/triviaCustom, or guests/{id}/triviaCustom), so a delete sticks. */
function pushCustomBackup() {
  clearTimeout(customBackupTimer);
  paintCloud();
  customBackupTimer = setTimeout(function () {
    customBackupChain = customBackupChain.then(pushCustomExact).then(function () { paintCloud(); }).catch(function () {});
  }, 300);
}
async function pushCustomExact() {
  const user = auth.currentUser;
  const path = primaryPath(user, guestId());
  if (!path) return;
  const payload = payloadFromList(readCustomStorage());
  if (path.indexOf("guests/") === 0) await update(ref(db, path.replace(/\/triviaCustom$/, "")), { owner: user && user.uid, triviaCustom: payload });
  else await set(ref(db, path), payload);
}

function syncCustomBackup() {
  paintCloud();
  const run = customBackupChain.then(async function () {
    const user = auth.currentUser;
    const gid = guestId();
    const result = await syncCustom({
      user: user,
      guestId: gid,
      getLocal: readCustomStorage,
      setLocal: function (list) { writeJson(CUSTOM_KEY, list); },
      getCloud: async function (path) {
        const snap = await get(ref(db, path));
        return snap.exists() ? snap.val() : null;
      },
      setCloud: async function (path, payload, who) {
        if (path.indexOf("guests/") === 0) {
          const root = path.replace(/\/triviaCustom$/, "");
          await update(ref(db, root), { owner: who && who.uid, triviaCustom: payload });
        } else {
          await set(ref(db, path), payload);
        }
      }
    });
    if (result && (result.uploaded || (result.path && result.merged && result.merged.length))) paintCustomSaved(true);
    if (result && result.localChanged) {
      try { Sets.pullLegacy(); } catch (e) {}
      try { if (editSetId) renderSets(); } catch (e) {}
      try { renderSetupControls(); } catch (e) {}
    }
    return result;
  }).catch(function () {});
  customBackupChain = run.then(function () {}, function () {});
  return run;
}
function setItem(i) {
  const out = { q: i.q, a: i.a, cat: i.cat, d: 2 };
  const w = Mc.cleanWrong(i.wrong, i.a);
  if (w) out.wrong = w;
  if (i.t) out.t = i.t;
  return out;
}
function allPacks() {
  const builtIn = builtInPacks();
  const mixItems = [];
  builtIn.forEach((pack) => pack.items.forEach((row) => { const item = packItem(row); if (houseKeep(item)) mixItems.push(item); }));
  const list = [{ id: MIX_ID, title: "Category mix", items: mixItems, shuffle: true, mix: true }].concat(builtIn.map((pack) => ({
    id: pack.id,
    title: pack.title,
    items: pack.items.map(packItem).filter(houseKeep),
    shuffle: true
  })));
  /* Classic Six, typed: no choices, so it's the hard way to play. */
  const six = sixRows();
  if (six.length) list.push({ id: SIX_ID, title: "Classic Six (type it)", items: six.map(sixItem).filter(houseKeep), shuffle: true, six: true });
  Sets.listSets().forEach((set) => {
    if (!set.items.length) return;
    list.push({ id: "set:" + set.id, title: cleanText(set.name, 24), icon: cleanText(set.emoji, 8), items: set.items.map(setItem).filter(houseKeep), shuffle: true, mine: true, setId: set.id, shared: set.shared });
  });
  const me = Sets.myUid() || uid;
  Object.keys(roomSetIdx).forEach((owner) => {
    if (owner === me || !roomSetIdx[owner] || typeof roomSetIdx[owner] !== "object") return;
    Object.keys(roomSetIdx[owner]).forEach((sid) => {
      const meta = roomSetIdx[owner][sid];
      if (!meta || typeof meta.name !== "string") return;
      const items = sharedCache[owner + "/" + sid];
      list.push({ id: "rs:" + owner + ":" + sid, title: cleanText(meta.name, 24), icon: cleanText(meta.emoji, 8), items: Array.isArray(items) ? items.map(setItem).filter(houseKeep) : [], count: Number(meta.n) || 0, shuffle: true, mine: true, theirs: true, owner: owner, sid: sid, shared: true });
    });
  });
  return list;
}
function setTitle(set) {
  const name = cleanText(set.name, 24);
  const emoji = cleanText(set.emoji, 8);
  return emoji ? emoji + " " + name : name;
}
/* Other players' shared sets: fetch their questions once the host sees them. */
function loadTheirSets() {
  Object.keys(roomSetIdx).forEach((owner) => {
    const sets = roomSetIdx[owner];
    if (!sets || typeof sets !== "object") return;
    Object.keys(sets).forEach((sid) => {
      const key = owner + "/" + sid;
      if (sharedCache[key] !== undefined) return;
      sharedCache[key] = null;
      Sets.loadShared(owner, sid).then((items) => {
        sharedCache[key] = items;
        if (role === "host") renderSetupControls();
      }).catch(() => { delete sharedCache[key]; });
    });
  });
}
function watchSets() {
  if (unsets) unsets();
  unsets = null;
  roomSetIdx = {};
  const want = code;
  if (!want) return;
  Sets.publishToRoom(want);
  unsets = Sets.watchRoomSets(want, (idx) => {
    if (want !== code) return;
    roomSetIdx = idx && typeof idx === "object" ? idx : {};
    loadTheirSets();
    if (role === "host") renderSetupControls();
  });
}
function refreshSets() {
  const key = Sets.myUid() || "guest";
  if (key === setsUser) return;
  setsUser = key;
  Sets.initSets();
  if (Sets.canShare()) paintCloud();
  Sets.syncCloud().then((saved) => { if (saved || Sets.cloudState() === "synced") paintCloud(); if (role === "host") renderSetupControls(); });
  if (code) Sets.publishToRoom(code);
}
function lobbyPackTitle() {
  if (classicPref) return "Wheel";
  if (modePref === "pursuit") {
    const board = lenPref === "quick" ? "Quick" : "Classic";
    if (!teamsPref && !csetPref) return "Pursuit · " + board + " board";
    const extras = (teamsPref ? " · " + teamsPref + " teams" : "") + (csetPref ? " · Classic Six" : "");
    /* The room's pack line holds 40 characters; the TV shows the board anyway. */
    return ("Pursuit · " + board + extras).length <= 40 ? "Pursuit · " + board + extras : "Pursuit" + extras;
  }
  return isParty(modePref) ? partyTitle(modePref) : findPack(packId).title;
}

function findPack(id) {
  const list = allPacks();
  return list.find((pack) => pack.id === id) || list[0];
}
function shuffled(items) {
  const out = items.slice();
  const rand = new Uint32Array(out.length || 1);
  crypto.getRandomValues(rand);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rand[i] % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}
/* ---------- no repeats across games ---------- */
function qid(text) {
  const v = String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let h = 2166136261;
  for (let i = 0; i < v.length; i += 1) {
    h ^= v.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}
function readSeen() {
  const list = readJson(SEEN_KEY, []);
  return Array.isArray(list) ? list.filter((x) => typeof x === "string" && x.length <= 12).slice(-SEEN_MAX) : [];
}
function markSeen(texts) {
  const add = (Array.isArray(texts) ? texts : [texts]).filter(Boolean).map(qid);
  if (!add.length) return;
  const keep = readSeen().filter((x) => add.indexOf(x) === -1);
  writeJson(SEEN_KEY, keep.concat(add).slice(-SEEN_MAX));
}
/* Unseen cards first (shuffled), then the ones asked longest ago. */
function freshOrder(items, textOf) {
  const of = textOf || ((item) => item.q);
  const seen = readSeen();
  const at = {};
  seen.forEach((id, i) => { at[id] = i; });
  const fresh = [];
  const old = [];
  items.forEach((item) => {
    const i = at[qid(of(item))];
    if (i === undefined) fresh.push(item);
    else old.push({ item: item, i: i });
  });
  old.sort((a, b) => a.i - b.i);
  return shuffled(fresh).concat(old.map((x) => x.item));
}
/* A replacement host learns what this game has already asked. */
function deckAsked(deck) {
  const out = [];
  if (Array.isArray(deck.items) && typeof trivia().n === "number") {
    deck.items.slice(0, trivia().n + 1).forEach((item) => { if (item && item.q) out.push(item.q); });
  }
  if (deck.byCat && deck.pos) {
    Object.keys(deck.byCat).forEach((cat) => {
      const list = deck.byCat[cat] || [];
      const n = Math.min(list.length, deck.pos[cat] || 0);
      list.slice(0, n).forEach((item) => { if (item && item.q) out.push(item.q); });
    });
  }
  return out;
}
function readDeck() {
  const deck = readJson(DECK_KEY, null);
  if (!deck || deck.code !== code || !Array.isArray(deck.items)) return null;
  return deck;
}
/* Every deck change is mirrored to secret/{CODE}/td (host-only), after any
   pending clear of the secret node, so another phone can pick it up. */
function saveDeck(deck) {
  if (deck && !deck.seen) deck.seen = readSeen();
  writeJson(DECK_KEY, deck);
  const want = code;
  if (!want || !deck || deck.code !== want) return;
  const text = JSON.stringify(deck);
  secretClear.then(() => set(ref(db, "secret/" + want + "/td"), { d: text, at: serverTimestamp() })).catch(() => {});
}
function clearSecret() {
  secretClear = remove(ref(db, "secret/" + code)).catch(() => {});
  return secretClear;
}
async function restoreDeck() {
  const want = code;
  if (!want || role !== "host") return;
  deckRestoring = true;
  try {
    const text = (await get(ref(db, "secret/" + want + "/td/d"))).val();
    if (typeof text === "string" && want === code) {
      const deck = JSON.parse(text);
      if (deck && deck.code === want && Array.isArray(deck.items)) {
        writeJson(DECK_KEY, deck);
        /* Keep the old host's memory too, then what this game already asked. */
        if (Array.isArray(deck.seen)) {
          const mine = readSeen();
          writeJson(SEEN_KEY, deck.seen.filter((x) => typeof x === "string" && mine.indexOf(x) === -1).concat(mine).slice(-SEEN_MAX));
        }
        markSeen(deckAsked(deck));
      }
    }
  } catch (e) {
    /* Keep whatever this phone has. */
  } finally {
    deckRestoring = false;
  }
  if (want === code && role === "host") {
    render();
    hostAuto();
  }
}


/* ---------- Lock in, reveal, move on (v2.34) ----------
   Everyone locks an answer in on their phone; nobody taps Right or Wrong.
   The host phone closes answers when everyone who may answer is in (or
   time runs out), waits a beat, grades, reveals, and moves on when
   trivia/due comes round. Pause stops all of it; Reveal and Next on the
   host phone are shortcuts. */
const MC_MS = 20000;
const TYPED_MS = 30000;
const SUSPENSE_MS = 1200;
const ROUND_CARD_MS = 3500;
const REVEAL_MS = 7000;
const WHEEL_REVEAL_MS = 5000;
const WAGER_MS = 30000;
const VOTE_REVEAL_MS = 9000;
const FAKES_MS = 60000;
const FVOTE_MS = 30000;
/* Score: 500 + 100 per difficulty tier, up to 400 more for speed, then
   +10% per right answer in a row after the first (up to +50%). */
const SPEED_PTS = 400;
const STREAK_STEP = 0.1;
const STREAK_MAX = 0.5;
/* The Screw: whoever is last gets it every few questions. They pick a
   player, who then has SCREW_MS to answer. Right: the screwer loses what
   the target scored. Wrong: the screwer gains SCREW_PTS. */
const SCREW_MS = 6000;
const SCREW_PTS = 500;
/* Ghost final: the last GHOST_RUN questions. A miss makes you a ghost
   (half points); whoever is still alive at the end gets SURVIVE_PTS. */
const GHOST_RUN = 5;
const SURVIVE_PTS = 1000;
/* Bluff round (Fib Hunt rules) about every BLUFF_EVERY questions. */
const BLUFF_EVERY = 6;
const BLUFF_TRUTH = 600;
const BLUFF_FOOL = 300;

function tierOf(d) { return d === 2 || d === 3 ? d : 1; }
function basePts(d) { return 500 + 100 * tierOf(d); }
const TIER_NAMES = ["", "Easy", "Medium", "Hard"];

/* Difficulty: Easy includes the lighter cards. Standard (default) plays
   medium and hard only. Hard plays the toughest first. Unseen cards first
   inside every tier. Custom sets with no medium/hard cards still play. */
function diffOrder(items, want) {
  want = normDiff(want);
  const fresh = freshOrder(items);
  const tier = (n) => fresh.filter((item) => tierOf(item.d) === n);
  if (want === "easy") return tier(1).concat(tier(2), tier(3));
  if (want === "hard") {
    const hard = tier(3);
    return hard.length ? hard.concat(tier(2)) : tier(2).concat(tier(1));
  }
  const mid = tier(2);
  const hard = tier(3);
  if (!mid.length && !hard.length) return fresh;
  const lists = [mid, hard];
  const out = [];
  const pattern = [0, 0, 1, 0, 1, 1];
  for (let i = 0; out.length < mid.length + hard.length && i < (mid.length + hard.length) * 4; i += 1) {
    let k = pattern[i % pattern.length];
    if (!lists[k].length) k = lists.findIndex((l) => l.length);
    if (k < 0) break;
    out.push(lists[k].shift());
  }
  return out;
}
/* Mixed ramps up: inside each category, easier questions come first. The
   slots stay put, so rounds keep their shape. */
function rampDeck(items) {
  const slots = {};
  items.forEach((item, i) => {
    if (item.kind) return;
    const key = item.cat || "wild";
    (slots[key] = slots[key] || []).push(i);
  });
  const out = items.slice();
  Object.keys(slots).forEach((key) => {
    const at = slots[key];
    const sorted = at.map((i) => items[i]).sort((a, b) => tierOf(a.d) - tierOf(b.d));
    at.forEach((i, j) => { out[i] = Object.assign({}, sorted[j], { r: items[i].r }); });
  });
  return out;
}
/* Wheel and Pursuit draw per category: same rules, then trim so the
   mirrored deck stays small. */
function catOrder(list) {
  const ordered = diffOrder(list, diffPref);
  if (normDiff(diffPref) !== "standard") return ordered.slice(0, 80);
  return ordered.slice(0, 80).map((item, i) => ({ item: item, i: i })).sort((a, b) => (Math.floor(a.i / 6) - Math.floor(b.i / 6)) || (tierOf(a.item.d) - tierOf(b.item.d))).map((x) => x.item);
}

/* Twists and the finale go into the quiz deck after the rounds are built. */
function addTwists(built, title) {
  let items = built.items.slice();
  const rounds = built.rounds.slice();
  const kinds = Array.isArray(built.kinds) ? built.kinds.slice() : rounds.map(() => null);
  const rcats = Array.isArray(built.rcats) ? built.rcats.slice() : rounds.map(() => null);
  const cards = Array.isArray(built.cards) ? built.cards.slice() : rounds.map(() => true);
  const rnums = Array.isArray(built.rnums) ? built.rnums.slice() : rounds.map((x, i) => i + 1);
  const newRound = (name, kind) => {
    rounds.push(name);
    kinds.push(kind);
    rcats.push(null);
    cards.push(true);
    rnums.push(1);
    return rounds.length - 1;
  };
  if (normDiff(diffPref) !== "hard") items = rampDeck(items);
  let ghostFrom = -1;
  if (finalePref === "ghost" && items.length >= 6) {
    const run = Math.min(GHOST_RUN, Math.max(3, Math.floor(items.length / 3)));
    const r = newRound("Ghost final", "ghost");
    ghostFrom = items.length - run;
    for (let i = ghostFrom; i < items.length; i += 1) items[i] = Object.assign({}, items[i], { r: r });
  }
  if (twistsPref && items.length >= 8 && playerRows(false).length >= 2) {
    const fibs = freshOrder((Array.isArray(window.TRIVIA_FIBS) ? window.TRIVIA_FIBS : []).map((row) => ({ q: row[0], a: row[1], fakes: (row[2] || []).slice(0, 3) }))).filter(houseKeep);
    const stop = ghostFrom > 0 ? ghostFrom : items.length;
    /* A Bluff round takes a question's place, so the count stays put. */
    for (let at = Math.min(BLUFF_EVERY, Math.max(3, Math.floor(stop / 2))); at <= stop - 2 && fibs.length; at += BLUFF_EVERY + 1) {
      const fib = fibs.shift();
      const r = newRound("Bluff round", "bluff");
      items[at] = { kind: "bluff", q: cleanText(fib.q, 300), a: cleanText(fib.a, 60), fakes: fib.fakes, cat: "wild", r: r };
    }
  }
  return { items: items, rounds: rounds, kinds: kinds, rcats: rcats, cards: cards, rnums: rnums, ghostFrom: ghostFrom, pack: title };
}
function firstOfRound(deck, n) {
  const item = deck.items[n];
  if (!item || typeof item.r !== "number") return false;
  for (let i = 0; i < n; i += 1) if (deck.items[i] && deck.items[i].r === item.r) return false;
  return true;
}

/* Who may answer right now (Wheel: the turn; Pursuit: the turn's unit). */
function eligibleRows(t) {
  const who = t.who || null;
  return liveRows().filter((row) => !who || who[row.pid] === true);
}
function answersDone(t) {
  const rows = eligibleRows(t);
  const locked = t.locked || {};
  const sdl = t.sdl || {};
  if (t.mode === "pursuit") return rows.some((row) => locked[row.pid]);
  return rows.length > 0 && rows.every((row) => locked[row.pid] || (typeof sdl[row.pid] === "number" && serverNow() > sdl[row.pid] + 250));
}
function answerMs(item) {
  if (item && (item.t === 10 || item.t === 20 || item.t === 30)) return item.t * 1000;
  return Array.isArray(item && item.wrong) && item.wrong.length === 3 ? MC_MS : TYPED_MS;
}
function houseMs(ms) { return window.GnHouse && window.GnHouse.scaleMs ? window.GnHouse.scaleMs(ms) : ms; }
function runTimer(ms) {
  const scaled = houseMs(ms);
  return { status: "run", endsAt: Math.round(serverNow() + scaled), remainMs: scaled, len: scaled };
}
function dueIn(ms) { return Math.round(serverNow() + ms); }
function answerMatches(typed, item) {
  if (typedMatches(typed, item.a)) return true;
  return Array.isArray(item.al) && item.al.some((alt) => typedMatches(typed, alt));
}
/* Grade one phone answer against the item and what was shown. */
function gradeOne(mine, item, shown) {
  if (mine && typeof mine.c === "number" && shown) return { ok: mine.c === shown.ci, p: mine.c };
  if (mine && typeof mine.t === "string") return { ok: answerMatches(mine.t, item), p: mine.t.slice(0, 60) };
  return { ok: false, p: null };
}
function pickText(t, p) {
  if (typeof p === "number") return "ABCD"[p] + ". " + ((t.choices || {})[p] || "");
  return typeof p === "string" ? p : "";
}

let flowKey = "";
let flowTimer = 0;
/* An auto step the rules turned down is never retried on its own (a rejected
   write flips the room back, which would re-arm it forever). The host's own
   button still works. */
let flowRunning = "";
const flowDead = {};
function flowLater(key, ms, fn) {
  if (flowKey === key || flowDead[key]) return;
  flowKey = key;
  if (flowTimer) clearTimeout(flowTimer);
  flowTimer = setTimeout(() => {
    flowTimer = 0;
    if (flowKey !== key || role !== "host") return;
    flowRunning = key;
    Promise.resolve().then(fn).catch(() => {}).then(() => { if (flowRunning === key) flowRunning = ""; });
  }, Math.max(0, ms));
}
function flowRejected() { if (flowRunning) flowDead[flowRunning] = true; }
function flowStop() {
  flowKey = "";
  if (flowTimer) clearTimeout(flowTimer);
  flowTimer = 0;
}
function dueLater(key, t, fn) {
  if (typeof t.due !== "number") return;
  flowLater(key, t.due - serverNow(), fn);
}
async function closeAnswers() {
  const t = trivia();
  if (!t.open) return;
  const patch = { "trivia/open": false };
  const left = timerLeft(t.timer);
  if (t.timer && t.timer.status === "run" && left !== null) patch["trivia/timer"] = { status: "pause", remainMs: Math.round(left), len: t.timer.len || Math.round(left) };
  await hostUpdate(patch);
}
/* Runs on every room update and every clock tick on the host phone. */
function hostFlow() {
  if (role !== "host" || !room || !offsetKnown) return;
  if (window.GnLife && window.GnLife.frozen()) return;
  const t = trivia();
  const stage = t.stage || "lobby";
  const step = t.step;
  if (stage === "lobby" || stage === "over") {
    flowStop();
    return;
  }
  if (t.paused) {
    flowStop();
    return;
  }
  if (t.mode === "pursuit") {
    if (stage === "pcard" && t.ask === "phone") {
      if (t.open && (answersDone(t) || timerLeft(t.timer) === 0 || !eligibleRows(t).length)) flowLater("close:" + step, 0, closeAnswers);
      else if (!t.open) flowLater("grade:" + step, SUSPENSE_MS, () => gradePursuit(step));
    }
    return;
  }
  if (isParty(t.mode)) {
    if (stage === "round" || stage === "vreveal" || stage === "freveal") dueLater("adv:" + step, t, advance);
    else if (stage === "vote" && !t.open) flowLater("rev:" + step, SUSPENSE_MS, revealVote);
    else if (stage === "fvote" && !t.open) flowLater("rev:" + step, SUSPENSE_MS, revealFib);
    else if ((stage === "fvote" || stage === "fwrite") && typeof t.due === "number") dueLater("due:" + step + ":" + t.attempt, t, stage === "fwrite" ? openFibVote : revealFib);
    return;
  }
  if (t.mode !== "answer" && t.mode !== "wedges") return;
  if (stage === "round" || stage === "intro" || stage === "reveal") {
    dueLater("adv:" + step, t, advance);
    return;
  }
  if (stage === "wager") {
    const rows = liveRows();
    if (rows.length && rows.every((row) => (t.wlocked || {})[row.pid])) flowLater("adv:" + step + ":all", SUSPENSE_MS, advance);
    else dueLater("adv:" + step, t, advance);
    return;
  }
  if (stage === "question" && t.ask === "phone") {
    screwCheck(t);
    /* Time up reveals in one write. A separate "answers closed" step used to
       jump the layout and leave the button saying Reveal, so the next tap
       felt like it did nothing. */
    const grade = () => (t.mode === "wedges" ? gradeWheel() : revealPhone());
    if (t.open && timerLeft(t.timer) === 0) {
      flowLater("grade:" + step, 0, grade);
      return;
    }
    if (t.open) {
      if (answersDone(t)) flowLater("close:" + step, 0, closeAnswers);
      return;
    }
    flowLater("grade:" + step, SUSPENSE_MS, grade);
  }
}

/* The Screw, host side: apply each screw once. */
const screwDone = {};
function screwCheck(t) {
  const screws = t.screw || {};
  Object.keys(screws).forEach((by) => {
    const s = screws[by];
    if (!s || s.n !== t.n || typeof s.t !== "string") return;
    const key = code + ":" + t.n + ":" + by;
    if (screwDone[key]) return;
    screwDone[key] = true;
    const deck = readDeck();
    if (!deck) return;
    const left = timerLeft(t.timer);
    const until = Math.round(serverNow() + Math.min(houseMs(SCREW_MS), left === null ? houseMs(SCREW_MS) : left));
    deck.screws = deck.screws || {};
    deck.screws[t.n] = { by: by, t: s.t };
    saveDeck(deck);
    hostUpdate({ ["trivia/sdl/" + s.t]: until, ["trivia/tok/" + by]: null }).then((ok) => { if (!ok) delete screwDone[key]; });
  });
}
/* Who gets the Screw on question n: the last-place player. */
function screwHolder(deck, n) {
  if (!twistsPref && !trivia().twists) return "";
  if (n < 2 || (n - 2) % 5 !== 0 || (deck.ghostFrom >= 0 && n >= deck.ghostFrom) || n === deck.items.length - 1) return "";
  const rows = liveRows();
  if (rows.length < 2) return "";
  const low = Math.min.apply(null, rows.map((row) => row.score));
  const high = Math.max.apply(null, rows.map((row) => row.score));
  if (low === high) return "";
  const last = rows.filter((row) => row.score === low);
  return last[randInt(last.length)].pid;
}

/* ---------- room data helpers ---------- */

function trivia() { return (room && room.trivia) || {}; }
function playerRows(byScore) {
  const players = (room && room.players) || {};
  const rows = Object.keys(players).map((pid) => {
    const row = players[pid] || {};
    return {
      pid: pid,
      name: showName(row.name),
      score: typeof row.score === "number" ? row.score : 0,
      joined: typeof row.joined === "number" ? row.joined : 0,
      av: typeof row.av === "number" ? row.av : -1,
      ico: validIcon(row.icon) ? row.icon + " " : "",
      off: row.on === false
    };
  });
  rows.sort((a, b) => (byScore ? (b.score - a.score) : 0) || (a.joined - b.joined) || (a.name < b.name ? -1 : 1));
  return rows;
}
/* Players who are connected (this phone always counts itself). */
function liveRows() {
  return playerRows(false).filter((row) => !row.off || row.pid === uid);
}
function buzzRows() {
  const t = trivia();
  const buzzes = t.buzzes || {};
  const rows = [];
  Object.keys(buzzes).forEach((pid) => {
    const row = buzzes[pid];
    if (!row || typeof row.at !== "number" || row.a !== t.attempt) return;
    rows.push({ pid: pid, name: showName(row.name), at: row.at });
  });
  rows.sort((a, b) => (a.at - b.at) || (a.pid < b.pid ? -1 : 1));
  return rows.map((row, i) => ({ pid: row.pid, name: row.name, at: row.at, place: i + 1, gap: row.at - rows[0].at }));
}
function timerLeft(timer) {
  if (!timer) return null;
  if (timer.status === "run" && typeof timer.endsAt === "number") return Math.max(0, timer.endsAt - serverNow());
  if (timer.status === "pause" && typeof timer.remainMs === "number") return Math.max(0, timer.remainMs);
  return null;
}
/* Tiny phone sounds for the Pursuit answer clock. Audio starts on the
   first tap (phones need a gesture); no files. */
let sfxCtx = null;
document.addEventListener("pointerdown", () => {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!sfxCtx && C) sfxCtx = new C();
  else if (sfxCtx && sfxCtx.state === "suspended") sfxCtx.resume();
}, true);
function beep(freq, dur, vol, type) {
  if (!sfxCtx || sfxCtx.state !== "running") return;
  const o = sfxCtx.createOscillator();
  const g = sfxCtx.createGain();
  const t0 = sfxCtx.currentTime;
  o.type = type || "sine";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol || 0.1, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(sfxCtx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}
let sfxKey = "";
let sfxSec = 99;
/* Ticks for the last five seconds and a buzz at time up, only on the
   phone that is answering the Pursuit card. */
function puClockSfx(t, left) {
  if (t.mode !== "pursuit" || t.stage !== "pcard" || left === null || !(t.who || {})[uid] || (t.locked || {})[uid]) return;
  const key = t.step + ":" + t.q;
  if (key !== sfxKey) { sfxKey = key; sfxSec = 99; }
  const sec = Math.ceil(left / 1000);
  if (t.open && sec >= 1 && sec <= 5 && sec < sfxSec) { sfxSec = sec; beep(1250, 0.05, 0.08, "square"); }
  if (sec <= 0 && sfxSec > 0) {
    sfxSec = 0;
    beep(200, 0.4, 0.14, "sawtooth");
    if (navigator.vibrate) navigator.vibrate(300);
  }
}
/* A shrinking bar under the clock (CSS reads --tf). */
function clockBar(node, left, t) {
  const len = t.timer && t.timer.len ? t.timer.len : 0;
  node.style.setProperty("--tf", len ? String(Math.max(0, Math.min(1, left / len))) : "1");
}
function formatClock(ms) {
  const sec = Math.ceil(ms / 1000);
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
function winnerLine(rows) {
  if (!rows.length) return "No players";
  const top = rows[0].score;
  const winners = rows.filter((row) => row.score === top);
  if (winners.length > 1) return "Tie: " + winners.map((row) => row.name).join(" & ");
  return winners[0].name + " wins";
}

/* ---------- screens ---------- */

function showOnly(which) {
  els.gate.hidden = which !== "gate";
  els.host.hidden = which !== "host";
  els.player.hidden = which !== "player";
}

function showGate(message) {
  reclaimAsk = null;
  paintReclaim();
  stopClock();
  if (unwatch) unwatch();
  unwatch = null;
  if (unbeat) unbeat();
  unbeat = null;
  hostBeat = null;
  if (unpc) unpc();
  unpc = null;
  pcData = null;
  if (unsets) unsets();
  unsets = null;
  roomSetIdx = {};
  if (code) Sets.leaveRoomSets(code);
  role = "";
  code = "";
  room = null;
  if (window.GnLife && window.GnLife.reset) window.GnLife.reset();
  showOnly("gate");
  applyBrand();
  if (!els["join-name"].value) els["join-name"].value = displayName() || "";
  els["tv-tip"].innerHTML = "On the TV's web browser, open <b>" + esc(tvUrl().replace(/^https?:\/\//, "").replace(/\?.*$/, "")) +
    "</b>. It shows a room code and a QR code to scan.";
  setError(message || "");
  setGateBusy(false);
}

/* A missing field shakes and glows red in place; nothing else moves. */
function badField(input) {
  if (!input) return;
  input.classList.remove("is-bad");
  void input.offsetWidth;
  input.classList.add("is-bad");
  try { input.focus(); } catch (e) {}
  const clear = () => { input.classList.remove("is-bad"); input.removeEventListener("input", clear); };
  input.addEventListener("input", clear);
}

function setGateBusy(on) {
  els["join-submit"].disabled = on || !uid;
}

/* Room lifecycle (gn-life.js). A Pause from the TV or any phone runs the
   host's own trivia pause, so clocks and auto steps hold. */
let lifeOwnPause = false;
function lifeSync() {
  if (!window.GnLife || !room || !code) return;
  const st = trivia().stage || "lobby";
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: "trivia", stage: st, inGame: st !== "lobby" && st !== "over", over: st === "over",
    isHost: role === "host", onLeave: () => leaveRoom(true), name: myName, anon: !auth.currentUser || !!auth.currentUser.isAnonymous, now: serverNow, node: "trivia",
    write: (patch) => update(ref(db, roomPath()), patch),
    stamp: () => serverTimestamp(),
    hostPause: () => { if (!trivia().paused) { lifeOwnPause = true; togglePause().catch(() => {}); } },
    shift: (lp) => {
      if (lifeOwnPause && trivia().paused) { lifeOwnPause = false; togglePause().catch(() => {}); return {}; }
      lifeOwnPause = false;
      const patch = window.GnLife._shiftPatch(lp);
      const sdl = trivia().sdl || {};
      Object.keys(sdl).forEach((pid) => { if (typeof sdl[pid] === "number" && sdl[pid] > lp.at) patch["trivia/sdl/" + pid] = sdl[pid] + lp.ms; });
      return patch;
    }
  });
}

/* One short tip per mode, once per phone (tips.js). */
function triviaTip() {
  if (!window.TriviaTips || !room || !code) return;
  if (els["host-sheet"] && !els["host-sheet"].hidden) return;
  /* Keep the tip in normal flow above the scores so it never covers them. */
  const answering = ["question", "pcard", "vote", "fwrite", "fvote", "wager"].indexOf(trivia().stage) !== -1;
  window.TriviaTips.show(trivia(), uid, { bottom: false, ms: answering ? 5000 : 7000 });
}

function watchRoom() {
  if (unwatch) unwatch();
  const watching = code;
  unwatch = onValue(ref(db, roomPath()), (snap) => {
    if (watching !== code) return;
    if (!snap.exists()) {
      dropRoom("That room is gone.");
      return;
    }
    const nextRoom = snap.val() || {};
    /* Reactions alone don't change this screen: skip the full re-render. */
    const sigNow = roomSigNoReact(nextRoom);
    if (room && sigNow === lastRoomSig) { room = nextRoom; return; }
    lastRoomSig = sigNow;
    room = nextRoom;
    if (window.GnHouse) window.GnHouse.adopt(room.house);
    if (myName && window.GnHouse && window.GnHouse.blockJoin(myName, room.players, uid, room.house) === "kicked") {
      window.GnHouse.showKicked(myName);
      return;
    }
    if (isExpired(room.createdAt)) {
      dropRoom("That room has expired.");
      return;
    }
    /* The TV picked another TV game: follow it. */
    if (room.game && room.game !== "trivia") {
      const hop = window.HUB && window.HUB.hop && window.HUB.hop(room.game, location.href, code, myName);
      if (hop) { location.replace(hop); return; }
      const next = new URL("../" + room.game + "/index.html", location.href);
      next.searchParams.set("room", code);
      if (myName) next.searchParams.set("name", myName);
      location.replace(next.href);
      return;
    }
    /* Adopt the room's mode before the host lobby sync, or a saved Quiz
       preference overwrites the mode the TV just seeded. */
    adoptRoomMode();
    showRole();
    render();
    if (role === "host") hostAuto();
    lifeSync();
    triviaTip();
    hostWatch();
  }, () => setError("Lost the room connection. Check your connection."));
  watchBeat();
  watchPc();
  watchSets();
  startClock();
}
/* ---------- one host, one source of truth ---------- */
let presenceFixedAt = 0;
let expiryTimer = 0;
let handoffBusy = false;
/* Runs on every room update. The host is room.hostId and nothing else; this
   only (1) repairs my own presence if the database says I'm off while I'm
   connected, (2) moves the host on when the host really left, and (3) redraws
   once when a name tips into "gone". */
function hostWatch() {
  if (!room || !code || !uid) return;
  const G = window.GnHost;
  const me = room.players && room.players[uid];
  if (me && me.on === false && connected && Date.now() - presenceFixedAt > 3000) {
    presenceFixedAt = Date.now();
    markOnline();
  }
  clearTimeout(expiryTimer);
  const wait = G.nextExpiry(room, serverNow());
  if (wait) expiryTimer = setTimeout(() => { if (room) { render(); hostWatch(); } }, wait);
  if (!me || handoffBusy || !offsetKnown) return;
  /* A finished or closed game has nothing left to host. */
  if ((room.life && room.life.closed) || (room.trivia && room.trivia.stage === "over")) return;
  handoffBusy = true;
  autoHost(code, uid, room, serverNow()).catch(() => false).then(() => { handoffBusy = false; });
}

/* ---------- never lose a game ---------- */
function watchBeat() {
  if (unbeat) unbeat();
  unbeat = null;
  hostBeat = null;
  const want = code;
  if (!want) return;
  unbeat = onValue(ref(db, "beats/" + want + "/h"), (snap) => {
    if (want !== code) return;
    hostBeat = typeof snap.val() === "number" ? snap.val() : null;
    paintGone();
  }, () => {});
}
function beat() {
  if (role !== "host" || !code || !room || room.hostId !== uid || !connected) return;
  set(ref(db, "beats/" + code), { h: serverTimestamp() }).catch(() => {});
}
/* The host phone has gone quiet mid-game (no heartbeat for 35 s). */
function hostGone() {
  if (role !== "player" || !room || !room.hostId || !room.players || !room.players[uid]) return false;
  if ((trivia().stage || "lobby") === "lobby") return false;
  return typeof hostBeat === "number" && hostBeat < serverNow() - GONE_MS;
}
function paintGone() {
  const gone = hostGone();
  els["host-gone"].hidden = !gone;
  if (!gone) return;
  const host = room.players[room.hostId];
  setText(els["host-gone-name"], (host ? showName(host.name) + "'s" : "The host's") + " phone went quiet.");
}
async function takeOver() {
  if (!code || !hostGone()) return;
  hostPopOkAt = Date.now() + 8000;
  syncUid();
  els["take-over"].disabled = true;
  try {
    const got = await takeHost(code, uid, room);
    if (!got.ok) throw new Error("host changed");
    setError("");
    /* Keep playing the same kind of game when someone taps Play again. */
    const t = trivia();
    if (t.mode === "pursuit") {
      modePref = "pursuit";
      classicPref = false;
      if (t.pursuit && (t.pursuit.len === "quick" || t.pursuit.len === "classic")) lenPref = t.pursuit.len;
      teamsPref = t.pursuit && [2, 3, 4].indexOf(t.pursuit.teams) !== -1 ? t.pursuit.teams : 0;
      csetPref = t.pursuit && t.pursuit.cset === "six" ? "six" : "";
      savePrefs();
    }
  } catch (e) {
    setError("The host is back, so you can't take over right now.");
  } finally {
    els["take-over"].disabled = false;
  }
}
/* on = connected. The server stamps offAt when the connection drops, and
   screens only grey a name after a grace (gn-host.js), so a lock screen or
   an app switch never reads as "gone". */
function markOnline() {
  if (!code || !uid || !connected) return;
  presenceOn(code, uid);
}
function markLeaving(roomCode) {
  if (!roomCode || !uid) return Promise.resolve();
  return presenceOff(roomCode, uid);
}
function paintNet() {
  clearTimeout(netTimer);
  if (connected || !everConnected) {
    els.net.hidden = true;
    return;
  }
  /* Only for real drops, not a blip. */
  netTimer = setTimeout(() => { els.net.hidden = connected; }, 1500);
}

function dropRoom(message) {
  markLeaving(code);
  localStorage.removeItem(PLAYER_KEY);
  showCodeInUrl("");
  showGate(message);
}

/* ---------- roles ---------- */

function hostPlays() { return !!(room && room.players && room.players[uid]); }

/* Only the signed-in uid that matches rooms/{code}/hostId is the host.
   An empty uid must never win this check, or every phone looks like the host. */
function iAmHost() {
  return !!(uid && !tabAway && room && !(room.life && room.life.closed) && typeof room.hostId === "string" && room.hostId === uid);
}

/* One tab per phone: the same browser shares one player, so the tab that
   already holds the room keeps it and a newly opened tab waits behind
   "Play here". Tapping it moves the seat over and the other tab steps aside. */
const TAB_ID = Math.random().toString(36).slice(2, 10);
let tabAway = false;
let tabChan = null;
let tabHello = null;
let hostPopOkAt = 0;
try { tabChan = typeof BroadcastChannel === "function" ? new BroadcastChannel("gn-trivia-tab") : null; } catch (e) { tabChan = null; }
function tabSay(msg) { if (tabChan) { try { tabChan.postMessage(msg); } catch (e) {} } }
function claimTab(passive) {
  tabAway = false;
  if (!tabChan || !code) { paintTabAway(); return Promise.resolve(); }
  if (!passive) {
    paintTabAway();
    tabSay({ k: "claim", code: code, id: TAB_ID });
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = (away) => {
      if (done) return;
      done = true;
      tabHello = null;
      if (away) { tabAway = true; flowStop(); }
      paintTabAway();
      resolve();
    };
    tabHello = finish;
    setTimeout(() => finish(false), 350);
    tabSay({ k: "hello", code: code, id: TAB_ID });
  });
}
if (tabChan) {
  tabChan.onmessage = (ev) => {
    const m = (ev && ev.data) || {};
    if (m.id === TAB_ID || !m.code || m.code !== code) return;
    if (m.k === "hello") {
      if (!tabAway && role) tabSay({ k: "here", code: code, id: TAB_ID, to: m.id });
      return;
    }
    if (m.k === "here") {
      if (m.to === TAB_ID && tabHello) tabHello(true);
      return;
    }
    if (m.k !== "claim" || tabAway) return;
    tabAway = true;
    flowStop();
    paintTabAway();
    render();
  };
}
function paintTabAway() {
  let el = document.getElementById("tab-away");
  if (!tabAway) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement("div");
    el.id = "tab-away";
    el.className = "t-tab-away";
    el.innerHTML = '<div class="t-tab-card"><svg class="t-tab-ico" viewBox="0 0 64 48" aria-hidden="true"><rect x="4" y="10" width="38" height="30" rx="5" fill="none" stroke="currentColor" stroke-width="3.5" opacity=".45"/><rect x="20" y="4" width="40" height="32" rx="5" fill="#241e33" stroke="currentColor" stroke-width="3.5"/><path d="M34 14l10 6-10 6z" fill="currentColor"/></svg>' +
      '<button type="button" class="btn btn-gold" id="tab-here">Play here</button></div>';
    document.body.appendChild(el);
    el.querySelector("#tab-here").addEventListener("click", () => {
      hostPopOkAt = Date.now() + 8000;
      claimTab(false);
      showRole();
      render();
      if (role === "host") hostAuto();
    });
  }
  el.hidden = false;
}

/* Everyone joins as a player; the phone whose uid is hostId also gets the
   host controls. Re-checked on every room update, so a hand-off in the
   lobby (I'm hosting) switches both phones. */
function showRole() {
  if (!room || !uid) return;
  const next = iAmHost() ? "host" : "player";
  if (next === role) return;
  const was = role;
  role = next;
  /* Ignore a refused claim that flickered this phone to host for a moment. */
  if (was === "host" && role === "player" && !tabAway && Date.now() - hostSince > 5000 && (trivia().stage || "lobby") !== "lobby") {
    setError("Someone else took over hosting while your phone was away.");
  }
  if (was === "host" && role === "player") {
    /* Someone else is hosting now: put this phone's host sheets away so a
       settings screen can't sit open behind the player view. */
    openSettings(false);
    openHost(false);
    els["end-confirm"].hidden = true;
    claimArmed = 0;
  }
  if (role === "host") {
    /* The host seat moved to this phone (the host left): a crown pops. */
    if (was === "player" && Date.now() > hostPopOkAt && trivia().stage !== "over" && window.GnLife && window.GnLife.crown) window.GnLife.crown("Host");
    hostSince = Date.now();
    beat();
    if ((trivia().stage || "lobby") !== "lobby") restoreDeck();
    setText(els["room-code"], code);
    setText(els["tv-hint"], "You're hosting and playing.");
    els.setup.hidden = false;
    els.custom.hidden = true;
    showOnly("host");
    renderSetupControls();
    if ((trivia().stage || "lobby") === "lobby") {
      hostUpdate({ "trivia/mode": effMode(), "trivia/pack": lobbyPackTitle(), "trivia/pts": ptsPref, "trivia/wager": wagerOn(), "trivia/mix": mixOn() ? true : null, "trivia/pursuit": lobbyPursuit() });
    }
  } else {
    showOnly("player");
  }
}

/* Host instead: a takeover is only ever this tap. With a host in the room it
   takes two taps (the second within 4 s), and it only lands if that host is
   still who you were looking at. */
let claimArmed = 0;
async function claimHost() {
  if (!code || !room) return;
  hostPopOkAt = Date.now() + 8000;
  syncUid();
  const h = window.GnHost.host(room);
  const hostHere = h.id && h.seat && !window.GnHost.isGone(room.players[h.id], serverNow());
  if (hostHere && h.id !== uid && Date.now() > claimArmed) {
    claimArmed = Date.now() + 4000;
    setTimeout(() => { if (Date.now() >= claimArmed) { claimArmed = 0; render(); } }, 4100);
    render();
    return;
  }
  claimArmed = 0;
  try {
    const got = await takeHost(code, uid, room);
    setError(got.ok ? "" : "Someone else is hosting now.");
  } catch (e) {
    setError("Someone is already hosting, and the game has started.");
  }
  render();
}

/* Leave buttons ask "Leave?" first, same as the back arrow. */
function askLeave() {
  if (window.GnLife && window.GnLife.back && window.GnLife.back()) return;
  leaveRoom();
}
async function leaveRoom(home) {
  const was = code;
  const leaving = room;
  const wasHost = !!(leaving && leaving.hostId === uid);
  localStorage.removeItem(PLAYER_KEY);
  showCodeInUrl("");
  showGate("");
  if (!was) return;
  await markLeaving(was);
  const now = serverNow();
  const players = (leaving && leaving.players) || {};
  const alive = Object.keys(players).filter((pid) => pid !== uid && !window.GnHost.isGone(players[pid], now));
  const stage = (leaving && leaving.trivia && leaving.trivia.stage) || "lobby";
  const tv = !!(leaving && leaving.tvId);
  const closed = !!(leaving && leaving.life && leaving.life.closed);
  /* Nobody else is here (and no TV is watching): the room goes with them. */
  if (leaving && !tv && !alive.length) {
    try {
      await remove(ref(db, "secret/" + was)).catch(() => {});
      await remove(ref(db, "beats/" + was)).catch(() => {});
      await remove(ref(db, "rooms/" + was));
      return;
    } catch (e) {}
  }
  try {
    if (wasHost) {
      /* After the game the host leaving ends it for everyone. Mid-game or in
         the lobby the next player takes over and gets a crown. */
      if (stage === "over" && !tv && !closed) {
        await update(ref(db, "rooms/" + was), { "life/closed": serverNow(), "life/why": "done", "life/pause": null });
      }
      /* The seat passes on either way, so whoever is last out can clear the room. */
      await handOff(was, uid, leaving, now);
    }
    await remove(ref(db, "rooms/" + was + "/players/" + uid));
  } catch (e) {}
}

/* ---------- player: join ---------- */

/* Seat reclaim: a new phone (new uid) whose name matches a seat that has
   dropped off is asked "Are you X?". Yes writes players/{uid}/was = the old
   seat, and the host moves its score, wedges, turn and spot over. */
let reclaimAsk = null;
function offlineSeat(data, name) {
  const players = (data && data.players) || {};
  if (window.GnPlayers) {
    const plan = window.GnPlayers.plan(players, name, uid, serverNow());
    return plan.kind === "takeover" ? plan.oldId : "";
  }
  const want = cleanName(name).toLowerCase();
  if (!want || players[uid]) return "";
  return Object.keys(players).find((pid) => {
    const row = players[pid] || {};
    return pid !== uid && row.on === false && cleanName(row.name).toLowerCase() === want;
  }) || "";
}
function paintReclaim() {
  const ask = reclaimAsk;
  els.reclaim.hidden = !ask;
  els["join-form"].hidden = !!ask;
  els["tv-tip"].hidden = !!ask;
  if (!ask) return;
  const row = (ask.data.players || {})[ask.old] || {};
  const name = showName(row.name);
  const mode = ask.data.trivia && ask.data.trivia.stage && ask.data.trivia.stage !== "lobby";
  setText(els["reclaim-q"], "Are you " + name + "?");
  setText(els["reclaim-sub"], mode
    ? name + " dropped off" + (typeof row.score === "number" && row.score > 0 ? " with " + row.score + (row.score === 1 ? " point" : " points") : "") + ". Pick up that seat on this phone?"
    : name + " is in this room on another phone. Is that you?");
}
async function answerReclaim(mine) {
  const ask = reclaimAsk;
  if (!ask) return;
  reclaimAsk = null;
  paintReclaim();
  setGateBusy(true);
  try {
    await joinRoom(ask.value, ask.name, ask.wantHost, mine ? ask.old : "");
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    setGateBusy(false);
  }
}

/* Two phones never share a name while both are in the room. An offline
   seat is left for the "Are you X?" reclaim. */
function nameTaken(players, name) {
  if (window.GnPlayers) return window.GnPlayers.plan(players, name, uid, serverNow()).kind === "taken";
  const want = cleanName(name).toLowerCase();
  if (!want) return false;
  return Object.keys(players || {}).some((pid) => {
    if (pid === uid) return false;
    const row = players[pid] || {};
    if (row.on === false) return false;
    return cleanName(row.name).toLowerCase() === want;
  });
}
/* Two phones never get the same color: a taken one moves to the next free one. */
function freeAv(players, want) {
  const n = AVATARS.length;
  if (!n) return want;
  const used = {};
  Object.keys(players || {}).forEach((pid) => { const r = players[pid]; if (pid !== uid && r && typeof r.av === "number") used[r.av] = true; });
  for (let i = 0; i < n; i += 1) {
    const c = (want + i) % n;
    if (!used[c]) return c;
  }
  return want;
}
async function joinRoom(value, name, wantHost, was) {
  syncUid();
  const snap = await get(ref(db, "rooms/" + value));
  if (!snap.exists()) {
    setError("No room with that code.");
    return false;
  }
  const data = snap.val() || {};
  if (isExpired(data.createdAt)) {
    setError("That room has expired. Ask for a new code.");
    return false;
  }
  /* A finished or closed game can't be rejoined by someone who left it. A
     phone still seated (a reload) just comes back to its own results. */
  const seated = !!(data.players && data.players[uid]);
  if ((data.life && typeof data.life.closed === "number") ||
      (data.trivia && data.trivia.stage === "over" && !seated)) {
    setError("That game has ended. Ask for a new code.");
    return false;
  }
  if (data.game && data.game !== "trivia") {
    const hop = window.HUB && window.HUB.hop && window.HUB.hop(data.game, location.href, value, name, typeof EMULATOR !== "undefined" && EMULATOR);
    if (hop) { location.replace(hop); return true; }
    location.replace(new URL("../" + data.game + "/index.html?room=" + value + "&name=" + encodeURIComponent(name), location.href).href);
    return true;
  }
  if (PLAY_LOCK && data.trivia && data.trivia.mode && data.trivia.mode !== PLAY_LOCK) {
    setError("That room is a different game. Start a new one from Home.");
    return false;
  }
  const nameBlock = window.GnHouse && window.GnHouse.blockJoin(name, data.players, uid, data.house);
  if (nameBlock === "kicked") { window.GnHouse.showKicked(name); setError("That name was removed. Ask the host to invite you back."); return false; }
  const mineRef = ref(db, "rooms/" + value + "/players/" + uid);
  const mine = await get(mineRef);
  const previous = mine.exists() ? mine.val() : null;
  const old = was === undefined && !previous ? offlineSeat(data, name) : "";
  if (old) {
    return joinRoom(value, name, wantHost, old);
  }
  if (!(window.GnHouse && window.GnHouse.rules().unique === false) && nameTaken(data.players, name)) {
    setError("That name is taken.");
    return false;
  }
  const row = {
    name: name,
    score: previous && typeof previous.score === "number" ? previous.score : 0,
    joined: previous && typeof previous.joined === "number" ? previous.joined : serverTimestamp(),
    av: freeAv(data.players, avPref),
    ...iconField(),
    on: true
  };
  if (was && data.players && data.players[was]) row.was = was;
  await set(mineRef, row);
  /* First phone in hosts; a join never replaces a host who is still here. */
  /* The host seat is only taken if nobody holds it (compare-and-set), and
     this phone shows whatever the database says, not what it hoped for. */
  let note = "";
  if (was && data.hostId === was) {
    try { await takeHost(value, uid, data); } catch (eHost) {}
  }
  const hostId = await joinHost(value, uid, data);
  if (wantHost && hostId !== uid && data.hostId !== uid) {
    note = "Someone is already hosting. You're in as a player.";
  }
  role = "";
  code = value;
  myName = name;
  room = Object.assign({}, data, { hostId: hostId });
  localStorage.setItem(PLAYER_KEY, JSON.stringify({ code: value, name: name }));
  showCodeInUrl(value);
  await claimTab(true);
  adoptRoomMode();
  showRole();
  document.title = name + " · " + playTitle();
  setError(note);
  watchRoom();
  markOnline();
  return true;
}

async function onJoin(event) {
  event.preventDefault();
  if (!uid) return;
  const value = normalizeCode(els["join-code"].value);
  const name = cleanName(els["join-name"].value);
  els["join-code"].value = value;
  if (value.length !== 4) { badField(els["join-code"]); return; }
  if (!name) { badField(els["join-name"]); return; }
  setGateBusy(true);
  setText(els["join-submit"], "Joining…");
  try {
    await joinRoom(value, name, els["join-host"].checked);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    setText(els["join-submit"], "Join");
    setGateBusy(false);
  }
}

/* ---------- host: game flow ---------- */

/* A host step (stage or question change) carries trivia/step = last + 1.
   The rules only accept exactly last + 1, so a second tab, a stale phone or
   a double tap can't move the game on twice. */
function isStep(patch) {
  return Object.prototype.hasOwnProperty.call(patch, "trivia") ? !!patch.trivia :
    Object.prototype.hasOwnProperty.call(patch, "trivia/stage") || Object.prototype.hasOwnProperty.call(patch, "trivia/n");
}
async function hostUpdate(patch) {
  if (!iAmHost()) return false;
  let step = 0;
  if (isStep(patch)) {
    const last = trivia().step;
    step = (typeof last === "number" ? last : 0) + 1;
    if (patch.trivia) patch = Object.assign({}, patch, { trivia: Object.assign({}, patch.trivia, { step: step }) });
    else patch = Object.assign({}, patch, { "trivia/step": step });
  }
  try {
    await update(ref(db, roomPath()), patch);
    return true;
  } catch (e) {
    if (step) {
      /* Someone already took this step: stay quiet, the room will catch up. */
      const now = await get(ref(db, roomPath("trivia/step"))).then((snap) => snap.val()).catch(() => null);
      if (typeof now === "number" && now >= step) return false;
    }
    flowRejected();
    setError(friendlyError(e));
    return false;
  }
}

function questionPatch(deck, n, final) {
  const item = deck.items[n];
  if (item && item.kind === "bluff") return bluffPatch(deck, n);
  const t = trivia();
  /* Coming out of a Bluff round the room is still in fib mode for this write. */
  const phone = t.mode === "answer" || t.mode === "wedges" || !!t.bluff || !!final;
  const last = n === deck.items.length - 1;
  const ghost = deck.ghostFrom >= 0 && n >= deck.ghostFrom;
  const tok = screwHolder(deck, n);
  const extra = {
    "trivia/ask": phone ? "phone" : null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/qAt": phone ? serverTimestamp() : null,
    "trivia/locked": null,
    "trivia/results": null,
    "trivia/wlocked": null,
    "trivia/final": final ? true : null,
    "trivia/d": tierOf(item.d),
    "trivia/x2": t.finale === "double" && last && !final ? true : null,
    "trivia/gf": ghost ? true : null,
    "trivia/tok": tok ? { [tok]: true } : null,
    "trivia/screw": null,
    "trivia/sdl": null,
    "trivia/due": null,
    "trivia/rkind": null
  };
  if (phone && Array.isArray(item.wrong) && item.wrong.length === 3) {
    const choices = shuffled([item.a].concat(item.wrong));
    extra["trivia/choices"] = { 0: choices[0], 1: choices[1], 2: choices[2], 3: choices[3] };
    deck.shown = { n: n, choices: choices, ci: choices.indexOf(item.a) };
  } else {
    deck.shown = null;
  }
  saveDeck(deck);
  markSeen(item.q);
  return Object.assign(extra, {
    "trivia/stage": "question",
    "trivia/n": n,
    "trivia/q": item.q,
    "trivia/cat": item.cat || null,
    "trivia/answer": null,
    "trivia/open": true,
    "trivia/attempt": (typeof t.attempt === "number" ? t.attempt : 0) + 1,
    "trivia/out": null,
    "trivia/buzzes": null,
    "trivia/result": null,
    "trivia/timer": phone ? runTimer(answerMs(item)) : null,
    "trivia/tvx": null,
    "trivia/paused": null
  });
}

/* A Bluff round inside a Quiz: Fib Hunt rules for one question. */
function bluffPatch(deck, n) {
  const t = trivia();
  const item = deck.items[n];
  deck.shown = null;
  saveDeck(deck);
  markSeen(item.q);
  const want = code;
  secretClear.then(() => set(ref(db, "secret/" + want + "/real/" + n), { k: fibKey(item.a) || "-" })).catch(() => {});
  return {
    "trivia/mode": "fib",
    "trivia/bluff": true,
    "trivia/stage": "fwrite",
    "trivia/n": n,
    "trivia/q": cleanText(item.q, 300),
    "trivia/cat": null,
    "trivia/d": null,
    "trivia/open": true,
    "trivia/due": dueIn(FAKES_MS),
    "trivia/attempt": (typeof t.attempt === "number" ? t.attempt : 0) + 1,
    "trivia/answer": null, "trivia/voted": null, "trivia/fdone": null, "trivia/fvoted": null, "trivia/tally": null,
    "trivia/opts": null, "trivia/ri": null, "trivia/fauth": null, "trivia/redo": null, "trivia/results": null,
    "trivia/timer": runTimer(FAKES_MS), "trivia/paused": null, "trivia/choices": null, "trivia/ci": null, "trivia/ask": null,
    "trivia/locked": null, "trivia/wlocked": null, "trivia/final": null, "trivia/qAt": null, "trivia/buzzes": null,
    "trivia/out": null, "trivia/result": null, "trivia/tok": null, "trivia/screw": null, "trivia/sdl": null, "trivia/x2": null
  };
}
/* Back from a Bluff round to the quiz. */
function unbluff(patch) {
  ["voted", "fdone", "fvoted", "tally", "opts", "ri", "fauth", "redo"].forEach((k) => { patch["trivia/" + k] = null; });
  patch["trivia/mode"] = "answer";
  patch["trivia/bluff"] = null;
  return patch;
}

/* Final wager: before the last question everyone bets 0..their score. */
function wagerDue(deck, n) {
  const t = trivia();
  return !!t.wager && t.mode !== "wedges" && n === deck.items.length - 1 && !(deck.items[n] && deck.items[n].kind);
}

function wagerPatch(deck, n) {
  const t = trivia();
  return {
    "trivia/stage": "wager",
    "trivia/n": n,
    "trivia/q": null,
    "trivia/cat": deck.items[n].cat || null,
    "trivia/answer": null,
    "trivia/open": false,
    "trivia/attempt": (typeof t.attempt === "number" ? t.attempt : 0) + 1,
    "trivia/out": null,
    "trivia/buzzes": null,
    "trivia/result": null,
    "trivia/results": null,
    "trivia/timer": null,
    "trivia/paused": null,
    "trivia/locked": null,
    "trivia/wlocked": null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/ask": null,
    "trivia/final": null,
    "trivia/qAt": null,
    "trivia/due": dueIn(WAGER_MS),
    "trivia/tok": null,
    "trivia/screw": null,
    "trivia/sdl": null,
    "trivia/x2": null
  };
}

/* Questions come in rounds: the deck is grouped by category and cut into
   rounds of up to ROUND_SIZE. Each round opens with a card on the TV. */
function buildRounds(items) {
  const groups = [];
  const byCat = {};
  items.forEach((item) => {
    const key = item.cat || "wild";
    if (!byCat[key]) {
      byCat[key] = [];
      groups.push(key);
    }
    byCat[key].push(item);
  });
  /* Categories with only a question or two share a Mixed Bag round. */
  const mixed = [];
  const chunks = [];
  groups.forEach((key) => {
    const list = byCat[key];
    if (list.length < 3 && groups.length > 1) {
      mixed.push.apply(mixed, list);
      return;
    }
    chunks.push({ title: (catInfo(key) || { name: "General" }).name, list: list });
  });
  if (mixed.length) chunks.push({ title: "Mixed Bag", list: mixed });
  const out = [];
  const titles = [];
  chunks.forEach((chunk) => {
    for (let i = 0; i < chunk.list.length; i += ROUND_SIZE) {
      const r = titles.length;
      titles.push(chunk.title);
      chunk.list.slice(i, i + ROUND_SIZE).forEach((item) => out.push(Object.assign({}, item, { r: r })));
    }
  });
  return { items: out, rounds: titles };
}

function roundPatch(deck, n) {
  const r = deck.items[n].r;
  const t = trivia();
  return {
    "trivia/stage": "round",
    "trivia/n": n,
    "trivia/rnd": Array.isArray(deck.rnums) ? deck.rnums[r] : r + 1,
    "trivia/rtitle": cleanText(deck.rounds[r] || deck.pack || "Trivia", 40),
    "trivia/rkind": Array.isArray(deck.kinds) ? deck.kinds[r] : null,
    "trivia/rcat": Array.isArray(deck.rcats) && deck.rcats[r] ? deck.rcats[r] : null,
    "trivia/q": null,
    "trivia/cat": null,
    "trivia/answer": null,
    "trivia/open": false,
    "trivia/attempt": (typeof t.attempt === "number" ? t.attempt : 0) + 1,
    "trivia/out": null,
    "trivia/buzzes": null,
    "trivia/result": null,
    "trivia/timer": null,
    "trivia/paused": null,
    "trivia/results": null,
    "trivia/locked": null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/ask": null,
    "trivia/qAt": null,
    "trivia/due": dueIn(ROUND_CARD_MS),
    "trivia/d": null,
    "trivia/tok": null,
    "trivia/screw": null,
    "trivia/sdl": null,
    "trivia/x2": null,
    "trivia/gf": Array.isArray(deck.kinds) && deck.kinds[r] === "ghost" ? true : null
  };
}

/* What comes after question n-1: a round card at a round boundary, the
   next question, or null when the deck is done. */
function nextPatch(deck, n) {
  if (n >= deck.items.length) return null;
  if (wagerDue(deck, n)) return wagerPatch(deck, n);
  const item = deck.items[n];
  const prev = n > 0 ? deck.items[n - 1] : null;
  if (Array.isArray(deck.rounds) && typeof item.r === "number" && (!prev || prev.r !== item.r) && firstOfRound(deck, n) && (!Array.isArray(deck.cards) || deck.cards[item.r])) return roundPatch(deck, n);
  return questionPatch(deck, n);
}

function wedgeCount(pid) {
  const mine = (trivia().wedges || {})[pid] || {};
  return CAT_IDS.filter((id) => mine[id] === true).length;
}

function wedgeWinner() {
  return playerRows(false).find((row) => wedgeCount(row.pid) >= CAT_IDS.length) || null;
}

function nextTurn(current) {
  const order = playerRows(false);
  if (!order.length) return "";
  const at = order.findIndex((row) => row.pid === current);
  /* Skip phones that dropped off; they rejoin the rotation when back. */
  for (let i = 1; i <= order.length; i++) {
    const row = order[(at + i) % order.length];
    if (!row.off || row.pid === uid) return row.pid;
  }
  return order[(at + 1) % order.length].pid;
}

function wheelPickPatch(t) {
  return {
    "trivia/stage": "pick",
    "trivia/turn": nextTurn(t.turn),
    "trivia/q": null,
    "trivia/cat": null,
    "trivia/answer": null,
    "trivia/result": null,
    "trivia/timer": null,
    "trivia/pick": null,
    "trivia/paused": null,
    "trivia/ask": null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/who": null,
    "trivia/locked": null,
    "trivia/results": null,
    "trivia/qAt": null,
    "trivia/open": false,
    "trivia/due": null,
    "trivia/d": null
  };
}

async function startWedges() {
  const order = playerRows(false);
  if (!order.length) {
    setError("Wait for at least one player to join.");
    return;
  }
  const byCat = {};
  CAT_IDS.forEach((id) => { byCat[id] = []; });
  allPacks().forEach((pack) => {
    if (pack.mix || pack.six || pack.mine) return;
    pack.items.forEach((item) => {
      const cat = CAT_IDS.indexOf(item.cat) !== -1 ? item.cat : "wild";
      byCat[cat].push(item);
    });
  });
  CAT_IDS.forEach((id) => { byCat[id] = catOrder(byCat[id]); });
  await clearSecret();
  saveDeck({ code: code, mode: "wedges", pack: "Wheel", byCat: byCat, pos: {}, current: null, items: [] });
  const patch = {
    trivia: {
      mode: "wedges",
      stage: "pick",
      pack: "Wheel",
      diff: diffPref,
      total: 0,
      n: 0,
      attempt: (typeof trivia().attempt === "number" ? trivia().attempt : 0) + 1,
      open: false,
      pts: 1,
      turn: order[0].pid
    }
  };
  order.forEach((row) => { patch["players/" + row.pid + "/score"] = 0; });
  setError("");
  await hostUpdate(patch);
}

async function pushCategory(cat) {
  const t = trivia();
  const deck = readDeck();
  if (!deck || deck.mode !== "wedges" || t.stage !== "pick" || CAT_IDS.indexOf(cat) === -1) return;
  const list = deck.byCat[cat] || [];
  if (!list.length) {
    setError("No " + catInfo(cat).name + " questions. Pick another.");
    return;
  }
  const pos = deck.pos[cat] || 0;
  const item = list[pos % list.length];
  deck.pos[cat] = pos + 1;
  deck.current = item;
  const asked = Math.min(500, (typeof t.total === "number" ? t.total : 0) + 1);
  const mc = Array.isArray(item.wrong) && item.wrong.length === 3;
  let choices = null;
  if (mc) {
    const list4 = shuffled([item.a].concat(item.wrong));
    choices = { 0: list4[0], 1: list4[1], 2: list4[2], 3: list4[3] };
    deck.shown = { n: asked - 1, choices: list4, ci: list4.indexOf(item.a) };
  } else {
    deck.shown = null;
  }
  saveDeck(deck);
  markSeen(item.q);
  await offsetReady;
  await hostUpdate({
    "trivia/stage": "question",
    "trivia/cat": cat,
    "trivia/q": item.q,
    "trivia/tvx": null,
    "trivia/n": asked - 1,
    "trivia/total": asked,
    "trivia/answer": null,
    "trivia/result": null,
    "trivia/results": null,
    "trivia/locked": null,
    "trivia/pick": null,
    "trivia/ask": "phone",
    "trivia/choices": choices,
    "trivia/ci": null,
    "trivia/who": { [t.turn]: true },
    "trivia/qAt": serverTimestamp(),
    "trivia/d": tierOf(item.d),
    "trivia/timer": runTimer(answerMs(item)),
    "trivia/due": null,
    "trivia/open": true
  });
}

/* Wheel: grade the turn player's locked answer. */
async function gradeWheel() {
  const t = trivia();
  const deck = readDeck();
  if (t.mode !== "wedges" || t.stage !== "question" || !deck || !deck.current) return;
  const n = typeof t.n === "number" ? t.n : 0;
  const answers = (await get(ref(db, "secret/" + code + "/a/" + n))).val() || {};
  const shown = deck.shown && deck.shown.n === n ? deck.shown : null;
  const g = gradeOne(answers[t.turn], deck.current, shown);
  await judgeWedge(g.ok, shown, g.p);
}

/* ---------- Pursuit (board mode) ----------
   trivia/mode "pursuit": the closest thing to the real board game. The TV
   draws the board (pursuit-board.js: a ring with 6 HQs, spokes, a hub and
   roll-again spaces); everyone starts in the hub. The host phone is the
   referee and the only writer of game state. Players write intents only,
   each carrying k = trivia/step, so a stale or doubled tap never counts:
     stage "proll": trivia/turn rolls on their phone (pursuit/roll {u, k, v})
     stage "pmove": pursuit/die and up to 3 pursuit/opts/{i} {s: space, p:
       path "a.b.c"}; the turn taps one (pursuit/dest {u, k, i})
     stage "pcard": trivia/q, trivia/cat; pursuit/reader (the next player)
       sees the answer in secret/{CODE}/pc/{reader} {a, k} and taps Right
       or Wrong (pursuit/verdict {u, k, ok}). Right keeps the turn, and right
       on a HQ earns that wedge (trivia/wedges; score = wedges held).
     stage "pcat": landed in the hub; pursuit/picker picks the category
       (pursuit/pick {u, k, cat}). Before you hold every wedge you pick for
       yourself; with all 6 the next player picks your final (pursuit/fin).
       Right on the final wins (trivia/wwin); wrong passes the turn.
   Also: pursuit/len "quick" | "classic", pos/{unit} (space id), mv {u, p}
   (last move, for the TV animation), sp (the card's space) and last {u, ok,
   w, again, skip} (what just happened, for the TV and phones).
   Teams (A2): pursuit/teams (2-4) and team/{uid} = "team-red"...; then the
   turn, pos, wedges and mv are keyed by the team id ("unit") and any
   teammate may roll, move and pick. The reader comes from another team.
   Final vote: in the hub with every wedge, every opponent writes
   pursuit/fvote/{uid} {u, k, cat}; most votes wins, a tie goes to whoever
   is next. pursuit/streak {u, n} (right answers in a row), best {u, n},
   cset "six" (Classic Six names and questions), wteam (winning team). */
const PB = window.PursuitBoard || null;
const PU_STAGES = ["proll", "pmove", "pcard", "pcat"];
const PU_ROLL_MS = 650;
let puKey = "";
let puSending = false;
let puRolling = null;
let pcData = null;
let unpc = null;
function isPursuitStage(stage) { return PU_STAGES.indexOf(stage) !== -1; }
function puState() { return trivia().pursuit || {}; }
function puBoard() { return PB.build(puState().len); }
function puPos(pid) {
  const b = puBoard();
  const at = (puState().pos || {})[pid];
  return PB.valid(b, at) ? at : b.hub;
}
function haveOf(pid) { return (trivia().wedges || {})[pid] || {}; }
function puTeamCount() { return typeof puState().teams === "number" ? puState().teams : 0; }
/* The unit a player plays for: their team id, or themselves. */
function unitOf(pid) { return puTeamCount() ? (puState().team || {})[pid] || "" : pid; }
function puUnits() {
  const rows = playerRows(false).map((row) => ({ pid: row.pid, name: row.name, off: row.off && row.pid !== uid }));
  return PB.units(rows, puTeamCount(), puState().team || {});
}
function isMyTurn(t) { return !!t.turn && (t.turn === uid || unitOf(uid) === t.turn); }
function nameOf(pid) {
  const tm = PB && PB.team(pid);
  if (tm && /^team-/.test(String(pid))) return tm.name;
  return showName(room && room.players && room.players[pid] && room.players[pid].name);
}
/* Next unit to play: skips teams or players who are all offline. */
function nextUnit(current) {
  const list = puUnits();
  if (!list.length) return "";
  const at = list.findIndex((u) => u.id === current);
  for (let i = 1; i <= list.length; i += 1) {
    const u = list[(at + i + list.length) % list.length];
    if (!u.off) return u.id;
  }
  return list[(at + 1 + list.length) % list.length].id;
}
/* Everyone who isn't playing for the turn, starting with the next unit
   (the final-category voters, and the tie-break order). */
function opponentsOf(turn) {
  const list = puUnits();
  const at = list.findIndex((u) => u.id === turn);
  const out = [];
  for (let i = 1; i < list.length; i += 1) {
    const u = list[(at + i + list.length) % list.length];
    if (u.id === turn) continue;
    u.members.forEach((m) => { if (!m.off) out.push(m.pid); });
  }
  return out;
}
function isOffline(pid) {
  const row = room && room.players && room.players[pid];
  return !row || row.on === false;
}
/* The card reader: the next connected player after the turn (with teams,
   someone on the next team, taking turns within it). On your own you read
   your own card. */
function pickReader(turn) {
  if (puTeamCount()) {
    const list = puUnits();
    const at = list.findIndex((u) => u.id === turn);
    for (let i = 1; i < list.length; i += 1) {
      const u = list[(at + i + list.length) % list.length];
      const live = u.members.filter((m) => !m.off);
      if (u.id !== turn && live.length) return live[(typeof trivia().total === "number" ? trivia().total : 0) % live.length].pid;
    }
    const mine = list.find((u) => u.id === turn);
    const live = mine ? mine.members.filter((m) => !m.off) : [];
    return live.length ? live[0].pid : uid;
  }
  const order = playerRows(false);
  const at = order.findIndex((row) => row.pid === turn);
  for (let i = 1; i < order.length; i += 1) {
    const row = order[(at + i + order.length) % order.length];
    if (row.pid !== turn && (!row.off || row.pid === uid)) return row.pid;
  }
  return turn;
}
function watchPc() {
  if (unpc) unpc();
  unpc = null;
  pcData = null;
  const want = code;
  const me = uid;
  if (!want || !me) return;
  unpc = onValue(ref(db, "secret/" + want + "/pc/" + me), (snap) => {
    if (want !== code) return;
    const v = snap.val();
    pcData = v && typeof v.a === "string" ? v : null;
    render();
  }, () => { pcData = null; });
}
function puClear() {
  return {
    "trivia/pursuit/roll": null,
    "trivia/pursuit/dest": null,
    "trivia/pursuit/verdict": null,
    "trivia/pursuit/pick": null,
    "trivia/pursuit/opts": null,
    "trivia/pursuit/reader": null,
    "trivia/pursuit/picker": null,
    "trivia/pursuit/fin": null,
    "trivia/pursuit/fvote": null,
    "trivia/ask": null,
    "trivia/choices": null,
    "trivia/ci": null,
    "trivia/who": null,
    "trivia/locked": null,
    "trivia/results": null,
    "trivia/qAt": null,
    "trivia/timer": null,
    "trivia/open": false,
    "trivia/d": null
  };
}

/* Teams: keep each player's lobby pick, put the rest on the smallest team,
   then make sure no team is left empty. */
function assignTeams(order, n) {
  const list = PB.TEAMS.slice(0, n);
  const of = {};
  const size = list.map(() => 0);
  order.forEach((row) => {
    const pick = room.players[row.pid] && room.players[row.pid].team;
    const i = list.findIndex((tm) => tm.key === pick);
    if (i !== -1) { of[row.pid] = list[i].id; size[i] += 1; }
  });
  order.forEach((row) => {
    if (of[row.pid]) return;
    let i = 0;
    size.forEach((c, j) => { if (c < size[i]) i = j; });
    of[row.pid] = list[i].id;
    size[i] += 1;
  });
  for (let guard = 0; guard < 8; guard += 1) {
    const empty = size.indexOf(0);
    if (empty === -1) break;
    let big = 0;
    size.forEach((c, j) => { if (c > size[big]) big = j; });
    if (size[big] < 2) break;
    const mover = order.slice().reverse().find((row) => of[row.pid] === list[big].id);
    of[mover.pid] = list[empty].id;
    size[big] -= 1;
    size[empty] += 1;
  }
  return of;
}

async function startPursuit() {
  const order = playerRows(false);
  if (!order.length) {
    setError("Wait for at least one player to join.");
    return;
  }
  if (!PB) {
    setError("The board didn't load. Reload this page.");
    return;
  }
  const six = csetPref === "six" && Array.isArray(window.TRIVIA_SIX);
  const byCat = {};
  CAT_IDS.forEach((id) => { byCat[id] = []; });
  if (six) {
    sixRows().forEach((row) => { byCat[row[2]].push(sixItem(row)); });
  } else {
    allPacks().forEach((pack) => {
      if (pack.mix || pack.six || pack.mine) return;
      pack.items.forEach((item) => {
        const cat = CAT_IDS.indexOf(item.cat) !== -1 ? item.cat : "wild";
        byCat[cat].push({ q: item.q, a: item.a, wrong: item.wrong, d: item.d });
      });
    });
  }
  CAT_IDS.forEach((id) => { byCat[id] = catOrder(byCat[id]); });
  await clearSecret();
  saveDeck({ code: code, mode: "pursuit", pack: "Pursuit", byCat: byCat, pos: {}, current: null, items: [] });
  const board = PB.build(lenPref);
  const teams = teamsPref >= 2 && order.length >= 2 ? Math.min(teamsPref, order.length) : 0;
  const teamOf = teams ? assignTeams(order, teams) : {};
  const units = PB.units(order.map((row) => ({ pid: row.pid, name: row.name, off: row.off && row.pid !== uid })), teams, teamOf);
  const live = units.filter((u) => !u.off);
  const pool = live.length ? live : units;
  const pos = {};
  units.forEach((u) => { pos[u.id] = board.hub; });
  const pursuit = { len: board.len, pos: pos };
  if (teams) {
    pursuit.teams = teams;
    pursuit.team = teamOf;
  }
  if (six) pursuit.cset = "six";
  const patch = {
    trivia: {
      mode: "pursuit",
      stage: "proll",
      pack: lobbyPackTitle(),
      total: 0,
      n: 0,
      attempt: (typeof trivia().attempt === "number" ? trivia().attempt : 0) + 1,
      open: false,
      pts: 1,
      diff: diffPref,
      turn: pool[randInt(pool.length)].id,
      pursuit: pursuit
    }
  };
  order.forEach((row) => { patch["players/" + row.pid + "/score"] = 0; });
  setError("");
  puKey = "";
  await hostUpdate(patch);
}

/* Host: draw the next card in a category into `patch` (stage pcard). The
   reader's answer goes to secret/{CODE}/pc/{reader}, keyed to the new step. */
function drawCard(patch, cat, fin) {
  const t = trivia();
  const deck = readDeck();
  if (!deck || deck.mode !== "pursuit" || !deck.byCat) {
    setError(deckRestoring ? "Loading the questions…" : "This phone lost the question list. Start a new game.");
    return false;
  }
  let use = cat;
  if (!(deck.byCat[use] || []).length) use = CAT_IDS.find((id) => (deck.byCat[id] || []).length) || "";
  if (!use) {
    setError("No questions to ask.");
    return false;
  }
  const list = deck.byCat[use];
  const at = deck.pos[use] || 0;
  const item = list[at % list.length];
  deck.pos[use] = at + 1;
  deck.current = { q: item.q, a: item.a, cat: use, al: item.al || null, wrong: item.wrong || null, d: item.d };
  const asked = Math.min(500, (typeof t.total === "number" ? t.total : 0) + 1);
  /* The turn's unit answers on their phones; nobody reads or judges. */
  const who = {};
  puMembers(t.turn).forEach((pid) => { who[pid] = true; });
  const mc = Array.isArray(item.wrong) && item.wrong.length === 3;
  let choices = null;
  if (mc) {
    const list4 = shuffled([item.a].concat(item.wrong));
    choices = { 0: list4[0], 1: list4[1], 2: list4[2], 3: list4[3] };
    deck.shown = { n: asked - 1, choices: list4, ci: list4.indexOf(item.a) };
  } else {
    deck.shown = null;
  }
  saveDeck(deck);
  markSeen(item.q);
  Object.assign(patch, puClear(), {
    "trivia/stage": "pcard",
    "trivia/q": cleanText(item.q, 300),
    "trivia/cat": use,
    "trivia/answer": null,
    "trivia/n": asked - 1,
    "trivia/total": asked,
    "trivia/pursuit/fin": fin ? true : null,
    "trivia/ask": "phone",
    "trivia/choices": choices,
    "trivia/who": Object.keys(who).length ? who : null,
    "trivia/qAt": serverTimestamp(),
    "trivia/timer": runTimer(answerMs(item)),
    "trivia/d": tierOf(item.d),
    "trivia/open": true
  });
  return true;
}

/* Pursuit: grade the first locked answer from the turn's unit. */
async function gradePursuit(step) {
  const t = trivia();
  const deck = readDeck();
  if (t.mode !== "pursuit" || t.stage !== "pcard" || t.step !== step || !deck || !deck.current) return;
  const n = typeof t.n === "number" ? t.n : 0;
  const answers = (await get(ref(db, "secret/" + code + "/a/" + n))).val() || {};
  let best = null;
  Object.keys(t.who || {}).forEach((pid) => {
    const a = answers[pid];
    if (a && (!best || (a.at || 0) < (best.at || 0))) best = a;
  });
  const shown = deck.shown && deck.shown.n === n ? deck.shown : null;
  const g = gradeOne(best, deck.current, shown);
  await applyVerdict(g.ok, g.p === null ? "" : cleanText(pickText(t, g.p), 60));
}

async function puApply(patch) {
  const ok = await hostUpdate(patch);
  if (!ok) puKey = "";
  return ok;
}

async function applyRoll(v) {
  const t = trivia();
  const die = Math.max(1, Math.min(6, Math.round(Number(v) || 1)));
  const opts = PB.options(puBoard(), puPos(t.turn), die, haveOf(t.turn), 3, typeof t.step === "number" ? t.step : 0);
  const o = {};
  opts.forEach((x, i) => { o[i] = { s: x.s, p: x.p.join(".") }; });
  await puApply(Object.assign(puClear(), {
    "trivia/stage": "pmove",
    "trivia/pursuit/die": die,
    "trivia/pursuit/opts": o,
    "trivia/pursuit/last": null
  }));
}

async function applyDest(i) {
  const t = trivia();
  const P = puState();
  const opt = (P.opts || {})[i];
  const b = puBoard();
  if (!opt || !PB.valid(b, opt.s)) {
    puKey = "";
    return;
  }
  const sp = b.spaces[opt.s];
  const turn = t.turn;
  const patch = Object.assign(puClear(), {
    ["trivia/pursuit/pos/" + turn]: opt.s,
    "trivia/pursuit/mv": { u: turn, p: String(opt.p) },
    "trivia/pursuit/sp": opt.s,
    "trivia/pursuit/last": null
  });
  if (sp.kind === "again") {
    patch["trivia/stage"] = "proll";
    patch["trivia/pursuit/last"] = { u: turn, again: true };
  } else if (sp.kind === "hub") {
    const fin = PB.hasAll(haveOf(turn));
    patch["trivia/stage"] = "pcat";
    /* The final: every opponent votes (pursuitAuto tallies). With nobody
       to vote you pick it yourself. */
    patch["trivia/pursuit/picker"] = fin && opponentsOf(turn).length ? null : turn;
    patch["trivia/pursuit/fin"] = fin ? true : null;
    patch["trivia/q"] = null;
    patch["trivia/cat"] = null;
    patch["trivia/answer"] = null;
  } else if (!drawCard(patch, sp.cat, false)) {
    puKey = "";
    return;
  }
  await puApply(patch);
}

async function applyPick(cat) {
  const patch = {};
  if (!drawCard(patch, cat, !!puState().fin)) {
    puKey = "";
    return;
  }
  await puApply(patch);
}

/* The board result of a card, worked out from a given trivia state. Both
   outcomes write the same keys (best, the HQ wedge and score), so a flip
   can restore the state from before the card exactly. */
function verdictCore(t, ok, pick) {
  const P = t.pursuit || {};
  const turn = t.turn;
  const sp = PB.build(P.len).spaces[P.sp];
  const have = (t.wedges || {})[turn] || {};
  const last = { u: turn, ok: !!ok };
  if (pick) last.p = pick;
  const patch = {};
  const streak = P.streak && P.streak.u === turn && typeof P.streak.n === "number" ? P.streak.n : 0;
  if (ok) {
    const n = Math.min(1000, streak + 1);
    patch["trivia/pursuit/streak"] = { u: turn, n: n };
    patch["trivia/pursuit/best"] = !P.best || typeof P.best.n !== "number" || n > P.best.n ? { u: turn, n: n } : P.best;
  } else {
    patch["trivia/pursuit/streak"] = null;
    patch["trivia/pursuit/best"] = P.best || null;
  }
  if (ok && P.fin) {
    last.win = true;
    patch["trivia/pursuit/last"] = last;
    if (/^team-/.test(turn)) patch["trivia/pursuit/wteam"] = turn;
    else patch["trivia/wwin"] = turn;
    return { patch: patch, fin: true };
  }
  if (sp && sp.kind === "hq" && sp.cat === t.cat && have[sp.cat] !== true) {
    const won = !!ok;
    patch["trivia/wedges/" + turn + "/" + sp.cat] = won ? true : null;
    puMembers(turn).forEach((pid) => { patch["players/" + pid + "/score"] = PB.countHave(have) + (won ? 1 : 0); });
    if (won) last.w = sp.cat;
  }
  patch["trivia/stage"] = "proll";
  patch["trivia/turn"] = ok ? turn : nextUnit(turn);
  patch["trivia/pursuit/last"] = last;
  return { patch: patch, fin: false };
}

async function applyVerdict(ok, pick) {
  const t = trivia();
  const P = puState();
  const deck = readDeck();
  const answer = (deck && deck.current && deck.current.a) || t.answer || "";
  secretClear.then(() => remove(ref(db, "secret/" + code + "/pc"))).catch(() => {});
  const core = verdictCore(t, ok, pick);
  const patch = Object.assign(puClear(), { "trivia/answer": answer ? cleanText(answer, 200) : null }, core.patch);
  if (core.fin) {
    await endGame(patch);
    return;
  }
  /* Remember the state from before the card, so the host can flip it. */
  if (!P.fin) {
    const pre = {};
    Object.keys(patch).forEach((k) => { const v = getPath(room, k); pre[k] = v === undefined ? null : v; });
    const undo = { k: (typeof t.step === "number" ? t.step : 0) + 1, ok: !!ok, pre: JSON.stringify(pre) };
    if (pick) undo.p = pick;
    if (undo.pre.length <= 20000) patch["trivia/pursuit/undo"] = undo;
  }
  await puApply(patch);
}

/* Flip the last Pursuit card (right <-> wrong): put the room back as it was
   before the card, then apply the other result, in one atomic write. The
   token stays where it landed; the move came before the card. */
function puFlipOk(t) {
  const P = t.pursuit || {};
  const U = P.undo;
  return role === "host" && !!U && U.k === t.step && t.stage === "proll" && !t.paused && !(P.roll && P.roll.k === t.step) && !puRolling;
}
async function puFlip() {
  return;
}
function puFlipHtml() {
  /* Hosts run the room. They do not overrule a scored card. */
  return "";
}

/* The players behind a unit (a team's members, or the player). */
function puMembers(unit) {
  if (!/^team-/.test(unit)) return room.players && room.players[unit] ? [unit] : [];
  const of = puState().team || {};
  return Object.keys(of).filter((pid) => of[pid] === unit && room.players && room.players[pid]);
}

async function skipPursuitTurn() {
  const t = trivia();
  if (!isPursuitStage(t.stage)) return;
  await hostUpdate(Object.assign(puClear(), {
    "trivia/stage": "proll",
    "trivia/turn": nextUnit(t.turn),
    "trivia/pursuit/last": t.turn ? { u: t.turn, skip: true } : null,
    "trivia/pursuit/streak": null,
    "trivia/paused": null
  }));
}

/* Host side: apply each intent once (keyed by step). A failed write clears
   the key so the next room update retries it. */
function pursuitAuto(t, stage) {
  if (!PB || !isPursuitStage(stage) || t.paused) return;
  const P = t.pursuit || {};
  const step = t.step;
  const once = (key, fn) => {
    if (puKey === key) return;
    puKey = key;
    fn();
  };
  const mine = (intent, who) => intent && intent.k === step && (intent.u === who || intent.u === uid || (!!puTeamCount() && unitOf(intent.u) === who));
  if (t.turn && room.players && !puMembers(t.turn).length) {
    once("gone:" + step, () => { skipPursuitTurn(); });
    return;
  }
  if (stage === "proll" && mine(P.roll, t.turn)) once("roll:" + step, () => { applyRoll(P.roll.v); });
  else if (stage === "pmove" && mine(P.dest, t.turn)) once("dest:" + step, () => { applyDest(P.dest.i); });
  else if (stage === "pcat" && mine(P.pick, P.picker) && CAT_IDS.indexOf(P.pick.cat) !== -1) once("pick:" + step, () => { applyPick(P.pick.cat); });
  else if (stage === "pcard" && mine(P.verdict, P.reader)) once("verdict:" + step, () => { applyVerdict(!!P.verdict.ok); });
  else if (stage === "pcard" && P.reader && P.reader !== uid && isOffline(P.reader)) {
    /* The reader dropped off: hand the card to the next connected player. */
    const next = pickReader(t.turn);
    if (next === P.reader) return;
    once("reader:" + step + ":" + next, () => {
      const deck = readDeck();
      const answer = cleanText((deck && deck.current && deck.current.a) || "", 200) || "—";
      const want = code;
      secretClear.then(() => set(ref(db, "secret/" + want + "/pc"), { [next]: { a: answer, k: step } })).catch(() => {});
      hostUpdate({ "trivia/pursuit/reader": next });
    });
  } else if (stage === "pcat" && P.fin && !P.picker) {
    /* The final: wait for every connected opponent's vote. If they all
       drop off, the turn picks it. */
    const voters = opponentsOf(t.turn);
    if (!voters.length) {
      once("picker:" + step, () => { hostUpdate({ "trivia/pursuit/picker": t.turn }); });
      return;
    }
    const votes = P.fvote || {};
    if (!voters.every((pid) => votes[pid] && votes[pid].k === step)) return;
    const cat = PB.tally(votes, step, voters);
    if (cat) once("vote:" + step, () => { applyPick(cat); });
  }
}

/* Phones: intents. */
async function puIntent(kind, body) {
  const t = trivia();
  if (puSending || t.paused || !code) return;
  syncUid();
  puSending = true;
  render();
  try {
    await set(ref(db, roomPath("trivia/pursuit/" + kind)), Object.assign({ u: uid, k: t.step }, body));
    setError("");
  } catch (e) {
    setError("That didn't go through. Try again.");
  } finally {
    puSending = false;
    render();
  }
}
function puRoll() {
  const t = trivia();
  if (puRolling || puSending || t.stage !== "proll" || !isMyTurn(t) || t.paused) return;
  const v = randInt(6) + 1;
  const started = Date.now();
  puRolling = { face: 1, timer: 0 };
  const spin = () => {
    if (!puRolling) return;
    if (Date.now() - started >= PU_ROLL_MS) {
      puRolling = null;
      puIntent("roll", { v: v });
      return;
    }
    puRolling.face = (puRolling.face % 6) + 1;
    render();
    puRolling.timer = setTimeout(spin, 80);
  };
  spin();
}

/* Landing on a roll-again space rolls again on its own after a short beat. */
let puAgainKey = "";
function puAutoAgain(t) {
  const P = (t && t.pursuit) || {};
  if (!t || t.mode !== "pursuit" || t.stage !== "proll" || t.paused || !isMyTurn(t)) return;
  if (!P.last || !P.last.again) return;
  if (P.roll && P.roll.k === t.step) return;
  const key = code + ":" + t.step;
  if (puAgainKey === key) return;
  puAgainKey = key;
  setTimeout(puRoll, 900);
}

/* ---------- Pursuit: phone panel (host and players share it) ---------- */
function puOptLabel(b, o, have) {
  const sp = b.spaces[o.s];
  if (!sp) return { name: "", tag: "", style: "" };
  const cat = catInfo(sp.cat);
  const paint = cat ? "--c:" + cat.color + ";--ci:" + cat.ink : "";
  if (sp.kind === "hub") return { name: "Hub", tag: PB.hasAll(have) ? "final question" : "pick any category", style: "", cls: " is-hub" };
  if (sp.kind === "again") return { name: "Roll again", tag: "free roll", style: "", cls: " is-again" };
  if (sp.kind === "hq") return { name: cat.name, tag: have[sp.cat] === true ? "HQ" : "HQ · wedge", style: paint, cls: have[sp.cat] === true ? "" : " is-wedge" };
  return { name: cat.name, tag: "question", style: paint, cls: "" };
}
function puMeHtml() {
  if (!(room && room.players && room.players[uid])) return "";
  const me = unitOf(uid);
  if (!me) return "";
  const have = haveOf(me);
  const n = PB.countHave(have);
  const tm = puTeamCount() ? PB.team(me) : null;
  const chips = CATS.map((c) => '<span class="t-pu-wedge' + (have[c.id] === true ? " is-on" : "") + '" style="--c:' + c.color + ";--ci:" + c.ink + '" title="' + esc(c.name) + '">' + esc(c.name.charAt(0)) + "</span>").join("");
  return '<div class="t-pu-me">' + PB.pieSvg(have, CATS, "t-pu-pie") + '<div class="t-pu-wedges" aria-hidden="true">' + chips + '</div><p class="t-pu-count">' + (tm ? '<span class="t-pu-team" style="--tc:' + tm.color + '">' + esc(tm.name) + "</span> · " : "") + n + " of 6 wedges</p></div>";
}
function puLastLine(t) {
  const last = puState().last;
  if (!last || !last.u) return "";
  const mine = last.u === uid || last.u === unitOf(uid);
  if (last.w) {
    const c = catInfo(last.w);
    return (mine ? (puTeamCount() ? "Your team earned the " : "You earned the ") : nameOf(last.u) + " earned the ") + (c ? c.name : "") + " wedge!";
  }
  if (last.again) return mine ? "Roll-again space!" : nameOf(last.u) + " landed on roll again.";
  if (last.skip) return nameOf(last.u) + "'s turn was skipped.";
  if (last.ok === true) return (mine ? "Right! " : nameOf(last.u) + " got it. ") + (t.answer ? "Answer: " + t.answer : "");
  if (last.ok === false) return (last.p ? (mine ? "Not quite. " : nameOf(last.u) + " missed. ") + "Picked " + last.p + ". " : (mine ? "Time's up. " : nameOf(last.u) + " ran out of time. ")) + (t.answer ? "Answer: " + t.answer : "");
  return "";
}
function puPanelHtml(t, stage) {
  const P = puState();
  const b = puBoard();
  const turn = t.turn;
  const mineTurn = isMyTurn(t);
  const teamUp = !!puTeamCount();
  const who = nameOf(turn);
  const have = haveOf(turn);
  const kick = (text) => '<p class="t-pu-kicker">' + esc(text) + "</p>";
  const title = (text) => '<h2 class="t-pu-title">' + esc(text) + "</h2>";
  const sub = (text) => (text ? '<p class="t-pu-sub">' + esc(text) + "</p>" : "");
  const busyNow = puSending;
  let html = "";
  if (stage === "over") {
    const wteam = P.wteam && PB.team(P.wteam);
    const champ = wteam || (t.wwin && room.players && room.players[t.wwin]);
    const won = wteam ? unitOf(uid) === P.wteam : t.wwin === uid;
    const best = P.best && typeof P.best.n === "number" && P.best.n >= 2 ? "Longest streak: " + nameOf(P.best.u) + ", " + P.best.n + " in a row." : "";
    html = kick("Pursuit · Game over") + title(champ ? (won ? (wteam ? "Your team wins!" : "You win!") : (wteam ? wteam.name : nameOf(t.wwin)) + " wins!") : "Thanks for playing") +
      sub(champ ? "Every wedge, then the final in the hub." : winnerLine(playerRows(true))) + sub(best);
    return html + puMeHtml();
  }
  if (t.paused) {
    return kick("Pursuit") + title("Paused") + sub("The host paused the game.") + puMeHtml();
  }
  const cardCat = catInfo(t.cat);
  if (stage === "proll") {
    const last = puLastLine(t);
    const pending = P.roll && P.roll.k === t.step ? P.roll.v : null;
    html = kick("Pursuit · " + (mineTurn ? (teamUp ? "Your team's turn" : "Your turn") : who + "'s turn")) + (last ? '<p class="t-pu-last">' + esc(last) + "</p>" : "") + puFlipHtml(t);
    if (mineTurn) {
      const face = puRolling ? puRolling.face : pending;
      html += title(PB.hasAll(have) ? "Head for the hub" : "Your roll") +
        sub(PB.hasAll(have) ? "You have every wedge. Land in the hub with an exact roll." : "") +
        '<button type="button" class="t-pu-roll" data-pu="roll"' + (puRolling || pending || busyNow ? " disabled" : "") + ">" +
        (face ? '<span class="t-pu-face">' + face + "</span>" : "Roll") + "</button>";
    } else {
      html += title(who + "'s turn") + sub(pending ? who + " rolled " + pending + "." : "Waiting for " + who + " to roll.");
    }
  } else if (stage === "pmove") {
    const die = typeof P.die === "number" ? P.die : "";
    if (mineTurn) {
      const chosen = P.dest && P.dest.k === t.step ? P.dest.i : -1;
      html = kick("Pursuit · " + (teamUp ? "Your team's turn" : "Your turn")) + title(P.dest && P.dest.k === t.step && P.dest.u !== uid ? nameOf(P.dest.u) + " picked" : "You rolled") + '<p class="t-pu-die">' + die + "</p>" + sub("Pick where to land") + '<div class="t-pu-opts">';
      for (let i = 0; i < 3; i += 1) {
        const o = (P.opts || {})[i];
        if (!o) continue;
        const l = puOptLabel(b, o, have);
        html += '<button type="button" class="t-pu-opt' + l.cls + (chosen === i ? " is-chosen" : "") + '" data-pu="dest" data-i="' + i + '" style="' + l.style + '"' +
          (chosen !== -1 || busyNow ? " disabled" : "") + '><span class="t-pu-opt-name">' + esc(l.name) + '</span><span class="t-pu-opt-tag">' + esc(l.tag) + "</span></button>";
      }
      html += "</div>";
    } else {
      html = kick("Pursuit · " + who + "'s turn") + title(who + " rolled " + die) + sub("Picking where to land.");
    }
  } else if (stage === "pcard") {
    const sp = b.spaces[P.sp];
    const wedgeQ = sp && sp.kind === "hq" && have[sp.cat] !== true;
    const catLine = (cardCat ? cardCat.name : "Question") + (P.fin ? " · Final question" : wedgeQ ? " · HQ wedge" : "") + diffTag(t);
    const band = '<p class="t-pu-band" style="' + (cardCat ? "--c:" + cardCat.color + ";--ci:" + cardCat.ink : "") + '"><span class="t-pu-band-name">' + esc(cardCat ? cardCat.name : "Question") + "</span>" + (P.fin ? '<span class="t-pu-band-tag">Final</span>' : wedgeQ ? '<span class="t-pu-band-tag">HQ wedge</span>' : "") + "</p>";
    const answering = !!(t.who || {})[uid];
    const locked = !!(t.locked || {})[uid];
    const mateIn = !locked && Object.keys(t.locked || {}).some((pid) => (t.who || {})[pid]);
    const line = answering
      ? (locked ? "Locked in." : mateIn ? "Your team locked in." : !t.open ? "Time's up." : P.fin ? "Right wins the game!" : "")
      : who + " is answering…";
    html = kick("Pursuit · " + (answering ? (teamUp ? "Your team's question" : "Your question") : who + "'s question")) + band +
      '<p class="t-pu-q">' + esc(t.q || "") + "</p>" + sub(line);  } else if (stage === "pcat") {
    const picker = P.picker;
    if (P.fin && !picker) {
      const voters = opponentsOf(turn);
      const votes = P.fvote || {};
      const done = voters.filter((pid) => votes[pid] && votes[pid].k === t.step).length;
      const count = done + " of " + voters.length + " voted";
      const myVote = votes[uid] && votes[uid].k === t.step ? votes[uid].cat : "";
      if (!mineTurn && room.players && room.players[uid]) {
        html = kick("Pursuit · " + who + "'s final") + title("Vote on " + who + "'s final category") +
          sub((myVote ? "Vote in. You can still change it. " : "Right wins them the game. ") + count + ".") +
          '<div class="t-cats t-pu-cats">' + CATS.map((c) => '<button type="button" class="t-cat' + (myVote === c.id ? " is-picked" : "") + '" data-pu="vote" data-cat="' + c.id + '" style="--c:' + c.color + ";--ci:" + c.ink + '"' + (busyNow ? " disabled" : "") + "><span>" + esc(c.name) + "</span></button>").join("") + "</div>";
      } else {
        html = kick("Pursuit · Final") + title(mineTurn ? (teamUp ? "Your team made it to the hub!" : "You made it to the hub!") : who + " made it to the hub!") +
          sub("The other " + (teamUp ? "teams are" : "players are") + " voting on the final category. " + count + ".");
      }
    } else if (picker === uid || (teamUp && unitOf(uid) === picker)) {
      html = kick(P.fin ? "Pursuit · " + who + "'s final" : "Pursuit · Hub") +
        title(P.fin ? "Pick " + who + "'s final category" : "Pick any category") +
        sub(P.fin ? "Right wins them the game. Make it a tough one." : "You're in the hub, so the choice is yours.") +
        '<div class="t-cats t-pu-cats">' + CATS.map((c) => '<button type="button" class="t-cat" data-pu="pick" data-cat="' + c.id + '" style="--c:' + c.color + ";--ci:" + c.ink + '"' + (busyNow ? " disabled" : "") + "><span>" + esc(c.name) + "</span></button>").join("") + "</div>";
    } else if (P.fin) {
      html = kick("Pursuit · Final") + title(mineTurn ? "You made it to the hub!" : who + " made it to the hub!") + sub(nameOf(picker) + " is picking the final category.");
    } else {
      html = kick("Pursuit · Hub") + title(who + " is in the hub") + sub("Picking any category.");
    }
  }
  return html + puMeHtml();
}
let puWasMine = false;
function puMineNow(t, stage) {
  if (t.paused || stage === "over") return "";
  const P = puState();
  const team = !!puTeamCount();
  if ((stage === "proll" || stage === "pmove") && isMyTurn(t)) return team ? "Your team's turn!" : "Your turn!";
  if (stage === "pcard" && (t.who || {})[uid] && !(t.locked || {})[uid]) return team ? "Your team's question!" : "Your question!";
  if (stage === "pcat" && (P.picker === uid || (team && unitOf(uid) === P.picker))) return "Your pick!";
  return "";
}
function paintPu(el, t, stage) {
  /* A Fib breakdown left from an earlier round must not linger under Pursuit. */
  ["p-fbreak", "h-fbreak"].forEach((id) => { const box = document.getElementById(id); if (box) box.hidden = true; });
  const mineLine = PB ? puMineNow(t, stage) : "";
  el.classList.toggle("is-mine", !!mineLine);
  if (!!mineLine && !puWasMine && navigator.vibrate) navigator.vibrate([120, 60, 120]);
  puWasMine = !!mineLine;
  const html = (mineLine ? '<p class="t-pu-yours">' + esc(mineLine) + "</p>" : "") + (PB ? puPanelHtml(t, stage) : '<p class="t-pu-sub">The board didn\'t load. Reload this page.</p>');
  if (el.__html !== html) {
    el.innerHTML = html;
    el.__html = html;
  }
}
function onPuClick(event) {
  const btn = event.target.closest("[data-pu]");
  if (!btn || btn.disabled) return;
  const act = btn.getAttribute("data-pu");
  if (act === "flip") return;
  const t = trivia();
  if (act === "roll") puRoll();
  else if (act === "dest" && t.stage === "pmove" && isMyTurn(t)) puIntent("dest", { i: Number(btn.getAttribute("data-i")) });
  else if ((act === "right" || act === "wrong") && t.stage === "pcard" && puState().reader === uid) puIntent("verdict", { ok: act === "right" });
  else if (act === "pick" && t.stage === "pcat" && (puState().picker === uid || (!!puTeamCount() && unitOf(uid) === puState().picker))) puIntent("pick", { cat: btn.getAttribute("data-cat") });
  else if (act === "vote" && t.stage === "pcat" && puState().fin && !isMyTurn(t)) puIntent("fvote/" + uid, { cat: btn.getAttribute("data-cat") });
}
function renderHostPursuit(t, stage) {
  els.play.classList.add("is-pu");
  els["h-pu"].hidden = false;
  paintPu(els["h-pu"], t, stage);
  paintPad("h", t, stage);
  paintClock();
  paintRemote(t, stage);
  paintForward(t, stage);
  paintFolds(t, stage);
}
function renderPlayerPursuit(t, stage) {
  els.player.classList.add("is-pu");
  els["p-pu"].hidden = false;
  paintPu(els["p-pu"], t, stage);
  paintPad("p", t, stage);
  paintClock();
}

let nightFast = null;
async function startGame() {
  nightFast = null;
  if (!iAmHost()) return;
  if (modePref === "pursuit" && !classicPref) {
    await startPursuit();
    return;
  }
  if (isParty(modePref) && !classicPref) {
    await startParty();
    return;
  }
  if (classicPref) {
    await startWedges();
    return;
  }
  if (mixOn()) {
    await startMix();
    return;
  }
  let pack = findPack(packId);
  if (pack.theirs && !pack.items.length) {
    try { sharedCache[pack.owner + "/" + pack.sid] = await Sets.loadShared(pack.owner, pack.sid); } catch (e) {}
    pack = findPack(packId);
  }
  if (!pack.items.length) {
    setError(pack.mine ? "Add questions to this set first." : "That pack is empty.");
    return;
  }
  let items = pack.shuffle ? diffOrder(pack.items, diffPref) : pack.items.slice();
  if (countPref > 0) items = items.slice(0, countPref);
  await offsetReady;
  const built = addTwists(buildRounds(items), pack.title);
  const deck = { code: code, pack: pack.title, items: built.items, rounds: built.rounds, kinds: built.kinds, rcats: built.rcats, cards: built.cards, rnums: built.rnums, ghostFrom: built.ghostFrom, streaks: {} };
  saveDeck(deck);
  await clearSecret();
  const patch = {
    trivia: Object.assign(quizTrivia(), {
      stage: "round",
      rnd: 1,
      rtitle: cleanText(built.rounds[built.items[0].r] || pack.title, 40),
      pack: pack.title,
      total: built.items.length,
      six: pack.six ? true : null
    }, built.kinds[built.items[0].r] ? { rkind: built.kinds[built.items[0].r] } : {})
  };
  playerRows(false).forEach((row) => { patch["players/" + row.pid + "/score"] = 0; });
  setError("");
  await hostUpdate(patch);
}

/* The trivia node a new Quiz starts from. */
function quizTrivia() {
  return {
    mode: "answer",
    wager: finalePref === "wager",
    finale: finalePref,
    diff: diffPref,
    twists: twistsPref,
    n: 0,
    attempt: (typeof trivia().attempt === "number" ? trivia().attempt : 0) + 1,
    open: false,
    pts: 1,
    due: dueIn(ROUND_CARD_MS)
  };
}

async function advance(manual) {
  const t = trivia();
  if (t.bluff && isParty(t.mode)) {
    if (t.stage !== "freveal") return;
    const deck = readDeck();
    if (!deck) return;
    const next = nextPatch(deck, (typeof t.n === "number" ? t.n : 0) + 1);
    if (!next) await endGame(unbluff({}));
    else await hostUpdate(Object.assign(unbluff({}), next));
    return;
  }
  if (isParty(t.mode)) {
    if (t.stage === "round" || t.stage === "vreveal" || t.stage === "freveal") await nextParty();
    return;
  }
  const deck = readDeck();
  if (!deck) {
    setError(deckRestoring ? "Loading the questions…" : "This phone lost the question list. Start a new game.");
    return;
  }
  if (t.mode === "wedges") {
    if (t.stage !== "reveal") return;
    if (wedgeWinner()) {
      await endGame();
      return;
    }
    await hostUpdate(wheelPickPatch(t));
    return;
  }
  if (t.stage === "intro") {
    await hostUpdate(questionPatch(deck, 0));
    return;
  }
  if (t.stage === "round") {
    const at = typeof t.n === "number" ? t.n : 0;
    if (at < deck.items.length) await hostUpdate(wagerDue(deck, at) ? wagerPatch(deck, at) : questionPatch(deck, at));
    return;
  }
  if (t.stage === "wager") {
    const at = typeof t.n === "number" ? t.n : 0;
    if (at < deck.items.length) await hostUpdate(questionPatch(deck, at, true));
    return;
  }
  if (t.stage === "reveal") {
    const champ = mixWinner();
    if (champ) {
      await endGame({ "trivia/wwin": champ.pid });
      return;
    }
    const at = (typeof t.n === "number" ? t.n : 0) + 1;
    let patch = nextPatch(deck, at);
    if (patch && skipsRoundCard(!!manual, "reveal", patch["trivia/stage"])) patch = questionPatch(deck, at);
    if (!patch) await endGame();
    else await hostUpdate(patch);
  }
}

/* ---------- host remote: skip, pause ---------- */

async function skip() {
  if (busy) return;
  const t = trivia();
  if (t.bluff && isParty(t.mode)) {
    const deck = readDeck();
    if (!deck) return;
    const next = nextPatch(deck, (typeof t.n === "number" ? t.n : 0) + 1);
    if (!next) await endGame(unbluff({}));
    else await hostUpdate(Object.assign(unbluff({}), next));
    return;
  }
  if (isParty(t.mode)) {
    if (t.stage === "vote" || t.stage === "fwrite" || t.stage === "fvote") {
      const deck = readDeck();
      const n = typeof t.n === "number" ? t.n : 0;
      if (deck && n + 1 < deck.items.length) await showPartyPrompt(deck, n + 1);
      else await endGame();
    }
    return;
  }
  if (t.mode === "pursuit") {
    await skipPursuitTurn();
    return;
  }
  if (t.mode === "wedges") {
    if (t.stage !== "pick" && t.stage !== "question") return;
    await hostUpdate(wheelPickPatch(t));
    return;
  }
  if (t.stage !== "question") return;
  const deck = readDeck();
  if (!deck) {
    setError("This phone lost the question list. Start a new game.");
    return;
  }
  const patch = nextPatch(deck, (typeof t.n === "number" ? t.n : 0) + 1);
  if (!patch) await endGame();
  else await hostUpdate(patch);
}

async function togglePause() {
  const t = trivia();
  const stage = t.stage;
  const answering = (stage === "question" || stage === "pcard") && t.ask === "phone";
  if (t.mode === "pursuit" && !answering) {
    if (isPursuitStage(stage)) await hostUpdate({ "trivia/paused": t.paused ? null : true });
    return;
  }
  /* Between questions, Pause holds the automatic next step. */
  if (["round", "intro", "reveal", "wager", "vreveal", "freveal"].indexOf(stage) !== -1) {
    await offsetReady;
    await hostUpdate(t.paused ? { "trivia/paused": null, "trivia/due": dueIn(stage === "wager" ? 15000 : 4000) } : { "trivia/paused": true, "trivia/due": null });
    return;
  }
  if (stage !== "question" && !answering) return;
  if (!t.paused) {
    const patch = { "trivia/paused": true, "trivia/open": false };
    const left = timerLeft(t.timer);
    if (t.timer && t.timer.status === "run" && left !== null) {
      patch["trivia/timer"] = { status: "pause", remainMs: Math.round(Math.max(0, left)), len: t.timer.len || Math.round(left) };
    }
    await hostUpdate(patch);
    return;
  }
  await offsetReady;
  const patch = { "trivia/paused": null };
  const reopen = t.ask === "phone"
    ? !answersDone(t) && timerLeft(t.timer) !== 0
    : t.mode !== "wedges" && !buzzRows().length && playerRows(false).some((row) => !(t.out || {})[row.pid]);
  if (reopen) patch["trivia/open"] = true;
  const timer = t.timer;
  if (reopen && timer && timer.status === "pause" && timer.remainMs > 0) {
    patch["trivia/timer"] = { status: "run", endsAt: Math.round(serverNow() + timer.remainMs), remainMs: timer.remainMs, len: timer.len || timer.remainMs };
  }
  await hostUpdate(patch);
}

/* ---------- reactions ---------- */
let lastRoomSig = "";
function roomSigNoReact(d) {
  const keep = d.reactions;
  const had = Object.prototype.hasOwnProperty.call(d, "reactions");
  if (had) delete d.reactions;
  let out;
  try { out = JSON.stringify(d); } catch (e) { out = String(Date.now()) + Math.random(); }
  if (had) d.reactions = keep;
  return out;
}

async function sendReaction(id) {
  if (!REACTIONS.some((r) => r.id === id) || !code || !(room && room.players && room.players[uid])) return;
  const now = Date.now();
  if (now - lastReact < REACT_GAP) return;
  lastReact = now;
  syncUid();
  document.querySelectorAll("[data-react]").forEach((btn) => { btn.disabled = true; });
  setTimeout(() => { document.querySelectorAll("[data-react]").forEach((btn) => { btn.disabled = false; }); }, REACT_GAP);
  try {
    await set(ref(db, roomPath("reactions/" + uid)), { e: id, at: serverTimestamp() });
  } catch (e) {
    /* Too fast for the rules; the next tap will land. */
  }
}

function reactionsHtml() {
  return REACTIONS.map((r) => '<button type="button" class="t-react" data-react="' + esc(r.id) + '" aria-label="' + esc(r.label) + '">' + (window.TRIVIA_REACTION_SVG ? window.TRIVIA_REACTION_SVG(r.id) : "") + "</button>").join("");
}

function avatarPickerHtml() {
  return AVATARS.map((color, i) => '<button type="button" role="radio" class="t-av" data-av="' + i + '" style="background:' + color +
    '" aria-checked="' + (i === avPref) + '" aria-label="Color ' + (i + 1) + '"></button>').join("");
}

function currentAnswer() {
  const deck = readDeck();
  const t = trivia();
  if (deck && (deck.mode === "wedges" || deck.mode === "pursuit")) return deck.current ? deck.current.a : "";
  const item = deck && deck.items[t.n];
  return item ? item.a : "";
}

/* ---------- Answer on phone: scoring ---------- */

function normAnswer(value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\b(the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
}

function editDistance(a, b) {
  if (a === b) return 0;
  let prev = [];
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/* Simple, forgiving match for typed answers: ignores case, accents,
   punctuation and "the/a/an"; allows a typo or two; accepts the key word
   of a longer answer ("Spielberg" for "Steven Spielberg"). The host can
   still flip any call. */
function typedMatches(typed, answer) {
  const a = normAnswer(answer);
  const b = normAnswer(typed);
  if (!a || !b) return false;
  if (a === b) return true;
  const slackOf = (word) => (word.length <= 4 ? 0 : word.length <= 8 ? 1 : 2);
  const slack = slackOf(a);
  if (editDistance(a, b) <= slack) return true;
  if (b.length >= 4 && b.length >= a.length / 3 && b.indexOf(" ") === -1 &&
      a.split(" ").some((word) => word.length >= 4 && editDistance(word, b) <= slackOf(word))) return true;
  const paren = normAnswer(String(answer).replace(/\(.*?\)/g, ""));
  return !!paren && paren !== a && editDistance(paren, b) <= slack;
}

async function revealPhone() {
  if (busy) return;
  const t = trivia();
  const deck = readDeck();
  if (!deck || t.ask !== "phone" || t.stage !== "question" || t.mode === "wedges") return;
  busy = true;
  try {
    await offsetReady;
    const n = typeof t.n === "number" ? t.n : 0;
    const item = deck.items[n] || {};
    const shown = deck.shown && deck.shown.n === n ? deck.shown : null;
    const answers = (await get(ref(db, "secret/" + code + "/a/" + n))).val() || {};
    const wagers = t.final ? ((await get(ref(db, "secret/" + code + "/w"))).val() || {}) : {};
    const windowMs = (t.timer && t.timer.len) || answerMs(item);
    const qAt = typeof t.qAt === "number" ? t.qAt : 0;
    const last = n === deck.items.length - 1;
    const patch = {
      "trivia/stage": "reveal",
      "trivia/answer": item.a || "—",
      "trivia/open": false,
      "trivia/timer": null,
      "trivia/paused": null,
      "trivia/tok": null,
      "trivia/due": dueIn(REVEAL_MS)
    };
    if (shown) patch["trivia/ci"] = shown.ci;
    const rows = playerRows(false);
    rows.forEach((row) => {
      const mine = answers[row.pid];
      if (!mine || typeof mine.at !== "number" || !qAt) return;
      const ms = mine.at - qAt;
      if (ms < 40 || ms > 60000) return;
      if (!nightFast || ms < nightFast.ms) nightFast = { name: row.name, ms: Math.round(ms) };
    });
    if (nightFast) update(ref(db, "rooms/" + code + "/night"), { buzzName: String(nightFast.name || "").slice(0, 16), buzzMs: nightFast.ms }).catch(() => {});
    const ghosts = t.ghost || {};
    const graded = {};
    rows.forEach((row) => { graded[row.pid] = gradeOne(answers[row.pid], item, shown); });
    /* Ghost final: a miss costs your life, unless every living player missed. */
    const alive = rows.filter((row) => !ghosts[row.pid]);
    const spare = alive.length > 0 && alive.every((row) => !graded[row.pid].ok);
    deck.streaks = deck.streaks || {};
    const results = {};
    const scoreOf = {};
    rows.forEach((row) => {
      const mine = answers[row.pid];
      const g = graded[row.pid];
      const before = Math.min(1000, deck.streaks[row.pid] || 0);
      const streak = g.ok ? Math.min(1000, before + 1) : 0;
      deck.streaks[row.pid] = streak;
      let pts = 0;
      const out = { ok: g.ok, pts: 0, s: streak, ps: before };
      if (t.final) {
        const bet = wagers[row.pid] && typeof wagers[row.pid].w === "number" ? Math.max(0, Math.min(wagers[row.pid].w, row.score)) : 0;
        pts = g.ok ? bet : -bet;
        out.w = bet;
      } else if (g.ok) {
        const elapsed = mine && typeof mine.at === "number" && qAt ? Math.max(0, mine.at - qAt) : windowMs;
        const speed = SPEED_PTS * Math.max(0, Math.min(1, 1 - (elapsed - 1000) / Math.max(1, windowMs - 1000)));
        let raw = (basePts(item.d) + speed) * (1 + Math.min(STREAK_MAX, STREAK_STEP * (streak - 1)));
        if (t.x2) raw *= 2;
        if (t.gf) raw *= ghosts[row.pid] ? 0.5 : 2;
        pts = Math.round(raw / 10) * 10;
      }
      if (t.gf && !ghosts[row.pid] && !g.ok && !spare) {
        out.g = true;
        patch["trivia/ghost/" + row.pid] = true;
      }
      out.pts = pts;
      if (g.p !== null) out.p = g.p;
      results[row.pid] = out;
      scoreOf[row.pid] = row.score + pts;
      if (g.ok) addWedge(patch, row.pid, t.cat, n);
    });
    /* The Screw: settle up between the screwer and their target. */
    const sc = deck.screws && deck.screws[n];
    if (sc && results[sc.by] && results[sc.t]) {
      let k = results[sc.t].ok ? -Math.abs(results[sc.t].pts) : SCREW_PTS;
      k = Math.max(k, -scoreOf[sc.by]);
      results[sc.by].k = k;
      scoreOf[sc.by] += k;
    }
    /* End of the Ghost final: everyone still alive gets the bonus. */
    if (t.gf && last) {
      rows.forEach((row) => {
        if (!ghosts[row.pid] && !results[row.pid].g) {
          results[row.pid].b = SURVIVE_PTS;
          scoreOf[row.pid] += SURVIVE_PTS;
        }
      });
    }
    rows.forEach((row) => { if (scoreOf[row.pid] !== row.score) patch["players/" + row.pid + "/score"] = scoreOf[row.pid]; });
    patch["trivia/results"] = results;
    saveDeck(deck);
    await hostUpdate(patch);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    busy = false;
  }
}

/* One atomic change built from fresh room data. The patch and the next
   trivia/step go out in a single multi-path update; the rules only accept
   step = old + 1, so if anything moved in between the whole write is
   rejected and rebuilt from the new data. Returns the patch, or null. */
async function atomicRoom(build) {
  for (let i = 0; i < 4; i += 1) {
    const rm = await get(ref(db, roomPath())).then((snap) => snap.val()).catch(() => null);
    if (!rm || !rm.trivia) return null;
    const patch = build(rm);
    if (!patch) return null;
    patch["trivia/step"] = (typeof rm.trivia.step === "number" ? rm.trivia.step : 0) + 1;
    try {
      await update(ref(db, roomPath()), patch);
      return patch;
    } catch (e) {
      /* Stale step: go round again with fresh data. */
    }
  }
  setError("Couldn't change that call. Try again.");
  return null;
}
function getPath(obj, path) {
  return path.split("/").reduce((o, k) => (o && typeof o === "object" && k in o ? o[k] : null), obj);
}
function setPath(obj, path, value) {
  const keys = path.split("/");
  let o = obj;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (!o[keys[i]] || typeof o[keys[i]] !== "object") o[keys[i]] = {};
    o = o[keys[i]];
  }
  if (value === null || value === undefined) delete o[keys[keys.length - 1]];
  else o[keys[keys.length - 1]] = value;
}

/* "Marked Wrong · Undo" for five seconds. */
let undoTimer = 0;
function undoToast(text, fn) {
  let box = document.getElementById("undo-toast");
  if (!box) {
    box = document.createElement("div");
    box.id = "undo-toast";
    box.className = "t-undo-toast";
    box.setAttribute("role", "status");
    document.body.appendChild(box);
  }
  box.innerHTML = '<span class="t-undo-text">' + esc(text) + '</span><button type="button" class="t-undo-btn">Undo</button>';
  box.hidden = false;
  /* A tip toast would sit on top of Undo; the host needs Undo more. */
  if (window.GnLife && window.GnLife.hideTip) window.GnLife.hideTip();
  box.querySelector("button").onclick = () => {
    box.hidden = true;
    clearTimeout(undoTimer);
    fn();
  };
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { box.hidden = true; }, 5000);
}

/* Host override: flip a right/wrong call after the reveal (typed answers
   can be close calls). A flipped-right answer scores the base points. */
async function flipResult() {
  return;
}
/* ---------- Answer on phone: players ---------- */

async function submitAnswer(payload) {
  const t = trivia();
  syncUid();
  if (sending || t.ask !== "phone" || (t.stage !== "question" && t.stage !== "pcard") || !t.open || t.paused || (t.locked || {})[uid]) return;
  if (t.who && !t.who[uid]) return;
  const n = typeof t.n === "number" ? t.n : 0;
  sending = true;
  pickKey2 = n + ":" + t.attempt + ":" + JSON.stringify(payload);
  render();
  try {
    await update(ref(db), {
      ["secret/" + code + "/a/" + n + "/" + uid]: Object.assign({}, payload, { at: serverTimestamp() }),
      ["rooms/" + code + "/trivia/locked/" + uid]: true
    });
    buzzFeedback();
  } catch (e) {
    pickKey2 = "";
    setError("Couldn't lock that in. Answers may have closed.");
  } finally {
    sending = false;
    render();
  }
}

let screwOpen = false;
async function submitScrew(target) {
  const t = trivia();
  syncUid();
  if (sending || t.stage !== "question" || !t.open || !(t.tok || {})[uid] || (t.locked || {})[uid]) return;
  sending = true;
  try {
    await set(ref(db, roomPath("trivia/screw/" + uid)), { t: target, n: t.n, at: serverTimestamp() });
    screwOpen = false;
    buzzFeedback();
  } catch (e) {
    setError("Couldn't screw them. They may have locked in already.");
  } finally {
    sending = false;
    render();
  }
}
function screwTargets(t) {
  return liveRows().filter((row) => row.pid !== uid && !(t.locked || {})[row.pid] && !(t.sdl || {})[row.pid]);
}
function screwedBy(t) {
  const s = t.screw || {};
  const by = Object.keys(s).find((pid) => s[pid] && s[pid].t === uid && s[pid].n === t.n);
  return by ? showName(room.players && room.players[by] && room.players[by].name) : "";
}
function paintScrew(prefix, t, show) {
  const box = els[prefix + "-screw"];
  const targets = show ? screwTargets(t) : [];
  const on = show && !!(t.tok || {})[uid] && targets.length > 0;
  box.hidden = !on;
  if (!on) return;
  const html = screwOpen
    ? '<p class="t-screw-q">Who do you screw?</p><div class="t-screw-list">' + targets.map((row) => '<button type="button" class="btn btn-danger" data-screw="' + esc(row.pid) + '">' + esc(row.name) + "</button>").join("") + "</div>"
    : '<button type="button" class="btn t-screw-btn" data-screw-open="1">Screw someone</button><p class="t-screw-hint">You\'re last, so you get the Screw. Pick a player: they get ' + Math.round(SCREW_MS / 1000) + " seconds to answer.</p>";
  if (box.__html !== html) {
    box.innerHTML = html;
    box.__html = html;
  }
}

async function submitWager(amount) {
  const t = trivia();
  syncUid();
  const me = room.players && room.players[uid];
  const max = me && typeof me.score === "number" ? Math.max(0, me.score) : 0;
  const w = Math.max(0, Math.min(max, Math.round(Number(amount) || 0)));
  if (sending || t.stage !== "wager" || (t.wlocked || {})[uid]) return;
  sending = true;
  try {
    await update(ref(db), {
      ["secret/" + code + "/w/" + uid]: { w: w, at: serverTimestamp() },
      ["rooms/" + code + "/trivia/wlocked/" + uid]: true
    });
    lockKey = "w:" + t.attempt + ":" + w;
  } catch (e) {
    setError("Couldn't lock that bet.");
  } finally {
    sending = false;
    render();
  }
}

function myPickLabel(t) {
  if (!pickKey2) return "";
  const parts = pickKey2.split(":");
  if (parts[0] + ":" + parts[1] !== t.n + ":" + t.attempt) return "";
  try {
    const p = JSON.parse(parts.slice(2).join(":"));
    if (typeof p.c === "number") return "ABCD"[p.c] + ". " + ((t.choices || {})[p.c] || "");
    return p.t || "";
  } catch (e) { return ""; }
}

/* One pad per section (p- for players, h- for the host, who plays too). */
function paintPad(prefix, t, stage) {
  const pad = els[prefix + "-pad"];
  const me = room && room.players && room.players[uid];
  const inGame = !!me;
  const phoneQ = t.ask === "phone" && (stage === "question" || stage === "pcard") && inGame && (!t.who || t.who[uid] === true);
  const wagerQ = stage === "wager" && inGame;
  /* Reveal recap: the four answers stay up, the right one lights, a miss is crossed. */
  const recap = stage === "reveal" && t.ask === "phone" && inGame && !!t.choices && typeof t.ci === "number";
  pad.hidden = !(phoneQ || wagerQ || recap);
  els[prefix + "-choices"].hidden = true;
  els[prefix + "-choices"].classList.toggle("is-recap", recap);
  els[prefix + "-type"].hidden = true;
  els[prefix + "-wager"].hidden = true;
  const note = els[prefix + "-lock-note"];
  paintScrew(prefix, t, phoneQ && stage === "question" && !!t.open && !t.paused && !(t.locked || {})[uid] && !sending);
  if (recap) {
    const r = (t.results || {})[uid];
    const mine = r && typeof r.p === "number" ? r.p : -1;
    const list = els[prefix + "-choices"];
    const html = [0, 1, 2, 3].map((i) => typeof t.choices[i] === "string"
      ? '<button type="button" disabled class="t-choice k-c' + i + (i === t.ci ? " is-right" : "") + (i === mine && i !== t.ci ? " is-miss" : "") + (i === mine ? " is-mine" : "") + '"><span class="t-choice-letter">' + "\u25B2\u25C6\u25CF\u25A0"[i] + "</span>" + esc(t.choices[i]) + "</button>"
      : "").join("");
    if (list.getAttribute("data-html") !== html) {
      list.innerHTML = html;
      list.setAttribute("data-html", html);
    }
    list.hidden = false;
    setText(note, "");
    return;
  }
  if (!phoneQ && !wagerQ) return;
  if (wagerQ) {
    const locked = !!(t.wlocked || {})[uid];
    const max = Math.max(0, typeof me.score === "number" ? me.score : 0);
    els[prefix + "-wager"].hidden = locked;
    if (!locked) {
      const range = els[prefix + "-wager-range"];
      const num = els[prefix + "-wager-num"];
      if (range.max !== String(max)) {
        range.max = String(max);
        num.max = String(max);
        range.value = String(Math.min(Number(range.value) || 0, max));
        num.value = range.value;
      }
      setText(els[prefix + "-wager-max"], "0 to " + max);
    }
    const bet = lockKey.indexOf("w:" + t.attempt + ":") === 0 ? lockKey.split(":")[2] : "";
    setText(note, locked ? "Bet locked" + (bet ? ": " + bet : "") + "." : max ? "" : "You have 0 points, so your bet is 0.");
    return;
  }
  const locked = !!(t.locked || {})[uid];
  const busyNow = sending && pickKey2;
  if (locked || busyNow) {
    const label = myPickLabel(t);
    setText(note, (busyNow && !locked ? "Locking in…" : "Locked in") + (label ? ": " + label : "") + ".");
    return;
  }
  if (!t.open || t.paused) {
    setText(note, t.paused ? "Paused." : "Answers are closed.");
    /* Keep the choices mounted when time runs out. Collapsing them jumped
       the forward button and the tap landed on whatever slid up. */
    if (t.ask === "phone" && (stage === "question" || stage === "pcard")) {
      if (t.choices) {
        const list = els[prefix + "-choices"];
        const html = [0, 1, 2, 3].map((i) => typeof t.choices[i] === "string"
          ? '<button type="button" disabled class="t-choice k-c' + i + '"><span class="t-choice-letter">' + "\u25B2\u25C6\u25CF\u25A0"[i] + "</span>" + esc(t.choices[i]) + "</button>"
          : "").join("");
        if (list.getAttribute("data-html") !== html) {
          list.innerHTML = html;
          list.setAttribute("data-html", html);
        }
        list.hidden = false;
        pad.hidden = false;
      } else {
        els[prefix + "-type"].hidden = false;
        els[prefix + "-type-input"].disabled = true;
        const go = els[prefix + "-type"].querySelector("button");
        if (go) go.disabled = true;
        pad.hidden = false;
      }
    }
    return;
  }
  els[prefix + "-type-input"].disabled = false;
  const typeGo = els[prefix + "-type"].querySelector("button");
  if (typeGo) typeGo.disabled = false;
  const by = screwedBy(t);
  const ghostNote = !t.gf ? "" : (t.ghost || {})[uid] ? "You're a ghost: half points." : "Ghost final: double points. Miss and you're a ghost.";
  setText(note, by ? by + " screwed you. Answer fast." : t.final ? "Final question" : t.x2 ? "Double points!" : ghostNote);
  if (t.choices) {
    const list = els[prefix + "-choices"];
    const html = [0, 1, 2, 3].map((i) => typeof t.choices[i] === "string"
      ? '<button type="button" class="t-choice k-c' + i + '" data-choice="' + i + '"><span class="t-choice-letter">' + "\u25B2\u25C6\u25CF\u25A0"[i] + "</span>" + esc(t.choices[i]) + "</button>"
      : "").join("");
    if (list.getAttribute("data-html") !== html) {
      list.innerHTML = html;
      list.setAttribute("data-html", html);
    }
    list.hidden = false;
  } else {
    els[prefix + "-type"].hidden = false;
  }
}

async function reveal(result) {
  const patch = {
    "trivia/stage": "reveal",
    "trivia/answer": currentAnswer() || "—",
    "trivia/open": false,
    "trivia/timer": null,
    "trivia/result": result || null,
    "trivia/paused": null
  };
  await hostUpdate(patch);
}

async function judge(ok) {
  if (busy) return;
  const t = trivia();
  if (t.mode === "wedges") {
    await judgeWedge(ok);
    return;
  }
  const first = buzzRows()[0];
  if (t.stage !== "question" || !first) return;
  busy = true;
  try {
    const n = typeof t.n === "number" ? t.n : 0;
    const pts = typeof t.pts === "number" ? t.pts : 1;
    if (ok) {
      const player = room.players && room.players[first.pid];
      const score = player && typeof player.score === "number" ? player.score : 0;
      const patch = {
        ["players/" + first.pid + "/score"]: score + pts,
        "trivia/stage": "reveal",
        "trivia/answer": currentAnswer() || "—",
        "trivia/open": false,
        "trivia/timer": null,
        "trivia/result": { uid: first.pid, name: first.name, ok: true, pts: pts, n: n },
        "trivia/paused": null
      };
      addWedge(patch, first.pid, t.cat, n);
      await hostUpdate(patch);
      return;
    }
    if (first.pid === uid) {
      /* The host never saw the answer; revealing it lets the room check. */
      await reveal({ uid: first.pid, name: first.name, ok: false, pts: 0, n: n });
      return;
    }
    const out = Object.assign({}, t.out || {});
    out[first.pid] = true;
    const left = playerRows(false).filter((row) => !out[row.pid]).length;
    const patch = {
      ["trivia/out/" + first.pid]: true,
      "trivia/attempt": (t.attempt || 0) + 1,
      "trivia/buzzes": null,
      "trivia/open": left > 0 && !t.paused,
      "trivia/result": { uid: first.pid, name: first.name, ok: false, pts: 0, n: n }
    };
    const timer = t.timer;
    if (left > 0 && !t.paused && timer && timer.status === "pause" && timer.remainMs > 0) {
      patch["trivia/timer"] = { status: "run", endsAt: Math.round(serverNow() + timer.remainMs), remainMs: timer.remainMs, len: timer.len || timer.remainMs };
    }
    await hostUpdate(patch);
  } finally {
    busy = false;
  }
}

async function judgeWedge(ok, shown, pick) {
  const t = trivia();
  const pid = t.turn;
  if (t.stage !== "question" || !pid || busy) return;
  busy = true;
  try {
    const name = showName(room.players && room.players[pid] && room.players[pid].name);
    const n = typeof t.n === "number" ? t.n : 0;
    const had = ((t.wedges || {})[pid] || {})[t.cat] === true;
    const patch = {
      "trivia/stage": "reveal",
      "trivia/answer": currentAnswer() || "—",
      "trivia/timer": null,
      "trivia/result": { uid: pid, name: name, ok: !!ok, pts: ok && !had ? 1 : 0, n: n },
      "trivia/paused": null,
      "trivia/open": false,
      "trivia/ci": shown ? shown.ci : null,
      "trivia/results": { [pid]: Object.assign({ ok: !!ok, pts: ok && !had ? 1 : 0 }, pick !== null && pick !== undefined ? { p: pick } : {}) },
      "trivia/due": dueIn(WHEEL_REVEAL_MS)
    };
    if (ok && CAT_IDS.indexOf(t.cat) !== -1) {
      patch["trivia/wedges/" + pid + "/" + t.cat] = true;
      patch["players/" + pid + "/score"] = wedgeCount(pid) + (had ? 0 : 1);
    }
    await hostUpdate(patch);
  } finally {
    busy = false;
  }
}

async function endGame(extra) {
  els["end-confirm"].hidden = true;
  await hostUpdate(Object.assign({}, extra || {}, {
    "trivia/stage": "over",
    "trivia/open": false,
    "trivia/timer": null,
    "trivia/buzzes": null,
    "trivia/paused": null,
    "trivia/due": null,
    "trivia/tok": null,
    "trivia/screw": null,
    "trivia/sdl": null,
    "trivia/who": null,
    "trivia/ask": null
  }));
  remove(ref(db, "secret/" + code)).catch(() => {});
}

async function backToLobby() {
  await hostUpdate({
    trivia: Object.assign({ mode: effMode(), stage: "lobby", n: 0, attempt: (trivia().attempt || 0) + 1, open: false, pts: 1, pack: lobbyPackTitle(), diff: diffPref }, quizPref() ? { finale: finalePref } : {}, mixOn() ? { mix: true } : {}, lobbyPursuit() ? { pursuit: lobbyPursuit() } : {})
  });
}
/* What the lobby shows for Pursuit: teams and the category set. */
function lobbyPursuit() {
  if (effMode() !== "pursuit" || (!teamsPref && !csetPref)) return null;
  const out = {};
  if (teamsPref) out.teams = teamsPref;
  if (csetPref) out.cset = csetPref;
  return out;
}

async function timerGo() {
  const t = trivia();
  if (t.stage !== "question" || t.paused) return;
  await offsetReady;
  let ms = fairSeconds * 1000;
  if (t.timer && t.timer.status === "pause" && t.timer.remainMs > 0) ms = t.timer.remainMs;
  const patch = {
    "trivia/timer": { status: "run", endsAt: Math.round(serverNow() + ms), remainMs: ms, len: fairSeconds * 1000 }
  };
  if (t.ask === "phone" ? playerRows(false).some((row) => !(t.locked || {})[row.pid]) : (!buzzRows().length && playerRows(false).some((row) => !(t.out || {})[row.pid]))) patch["trivia/open"] = true;
  await hostUpdate(patch);
}

async function timerStop() {
  const t = trivia();
  const left = timerLeft(t.timer);
  if (left === null) return;
  await hostUpdate({ "trivia/timer": { status: "pause", remainMs: Math.round(left), len: (t.timer && t.timer.len) || fairSeconds * 1000 } });
}

/* Host-side automation: the first buzz closes buzzing and pauses the clock;
   when the clock runs out, buzzing closes. Keyed so each fires once. */
function diffTag(t) { return t.d ? " · " + TIER_NAMES[tierOf(t.d)] : ""; }
function hostSeesAnswer(t) {
  if (!hostPlays()) return true;
  if (t.stage !== "question" && t.stage !== "pcard") return true;
  if (t.ask === "phone") return !t.open || !!(t.locked || {})[uid] || (!!t.who && !t.who[uid]);
  if (t.mode === "wedges") return t.turn !== uid;
  if ((t.out || {})[uid]) return true;
  const first = buzzRows()[0];
  return !!(first && first.pid !== uid);
}

/* Host: merge a reclaimed seat into the phone that claimed it. */
let mergeKey = "";
function mergeSeats() {
  const players = (room && room.players) || {};
  const pid = Object.keys(players).find((p) => typeof players[p].was === "string" && players[p].was !== p);
  if (!pid) return false;
  const old = players[pid].was;
  const key = pid + ">" + old;
  if (mergeKey === key) return true;
  mergeKey = key;
  const from = players[old];
  const patch = { ["players/" + pid + "/was"]: null };
  if (!from || from.on !== false) {
    hostUpdate(patch).then((ok) => { if (!ok) mergeKey = ""; });
    return true;
  }
  const t = trivia();
  const P = t.pursuit || {};
  patch["players/" + old] = null;
  patch["players/" + pid + "/score"] = typeof from.score === "number" ? from.score : 0;
  if (cleanName(from.name)) patch["players/" + pid + "/name"] = cleanName(from.name);
  if (typeof from.joined === "number") patch["players/" + pid + "/joined"] = from.joined;
  /* The phone that reclaimed the seat keeps the look it picked. */
  if (typeof from.av === "number" && typeof players[pid].av !== "number") patch["players/" + pid + "/av"] = from.av;
  if (validIcon(from.icon) && !validIcon(players[pid].icon)) patch["players/" + pid + "/icon"] = from.icon;
  if (typeof from.team === "string") patch["players/" + pid + "/team"] = from.team;
  const moveKey = (path, obj) => {
    if (obj && Object.prototype.hasOwnProperty.call(obj, old)) {
      patch[path + "/" + pid] = obj[old];
      patch[path + "/" + old] = null;
    }
  };
  moveKey("trivia/wedges", t.wedges);
  moveKey("trivia/results", t.results);
  if (t.turn === old) patch["trivia/turn"] = pid;
  if (t.wwin === old) patch["trivia/wwin"] = pid;
  if (t.mode === "pursuit") {
    moveKey("trivia/pursuit/pos", P.pos);
    moveKey("trivia/pursuit/team", P.team);
    if (P.fvote && P.fvote[old]) patch["trivia/pursuit/fvote/" + old] = null;
    if (P.picker === old) patch["trivia/pursuit/picker"] = pid;
    ["streak", "best", "last"].forEach((k) => { if (P[k] && P[k].u === old) patch["trivia/pursuit/" + k + "/u"] = pid; });
    if (P.mv && P.mv.u === old) patch["trivia/pursuit/mv"] = null;
    if (P.reader === old) {
      patch["trivia/pursuit/reader"] = pid;
      const deck = readDeck();
      const answer = cleanText((deck && deck.current && deck.current.a) || "", 200) || "—";
      const want = code;
      const k = t.step;
      secretClear.then(() => set(ref(db, "secret/" + want + "/pc"), { [pid]: { a: answer, k: k } })).catch(() => {});
    }
  }
  hostUpdate(patch).then((ok) => { if (!ok) mergeKey = ""; });
  return true;
}

function hostAuto() {
  const t = trivia();
  const stage = t.stage || "lobby";
  if (mergeSeats()) return;
  if (stage === "over" && typeof t.lobby === "number" && t.lobby !== lobbyKey) {
    lobbyKey = t.lobby;
    if (Math.abs(serverNow() - t.lobby) < 10000) { backToLobby(); return; }
  }
  if ((stage === "lobby" || stage === "over") && typeof t.start === "number" && t.start !== startKey) {
    startKey = t.start;
    startGame();
    return;
  }
  hostFlow();
  if (isParty(t.mode)) {
    partyAuto(t, stage);
    return;
  }
  if (t.mode === "pursuit") {
    pursuitAuto(t, stage);
    return;
  }
  /* Answers on phones: hostFlow closes, grades and moves on. */
  if (t.ask === "phone") return;
  /* Buzzer race: once the host can see the answer, they sit the question out. */
  if (t.mode !== "wedges" && stage === "question" && hostPlays() && !(t.out || {})[uid] && hostSeesAnswer(t)) {
    const key = t.n + ":" + t.attempt;
    if (seenKey !== key) {
      seenKey = key;
      hostUpdate({ ["trivia/out/" + uid]: true });
    }
  }
  if (t.mode === "wedges") {
    if (t.stage === "pick" && t.pick && CAT_IDS.indexOf(t.pick.cat) !== -1 &&
        (t.pick.uid === t.turn || t.pick.uid === uid)) {
      const key = "pick:" + t.total + ":" + t.turn;
      if (pickKey === key) return;
      pickKey = key;
      pushCategory(t.pick.cat);
    }
    return;
  }
  if (t.stage !== "question") return;
  const rows = buzzRows();
  if (t.open && rows.length) {
    const key = "buzz:" + t.n + ":" + t.attempt;
    if (autoKey === key) return;
    autoKey = key;
    const patch = { "trivia/open": false };
    const left = timerLeft(t.timer);
    if (t.timer && t.timer.status === "run" && left !== null) {
      patch["trivia/timer"] = { status: "pause", remainMs: Math.round(left), len: t.timer.len || Math.round(left) };
    }
    hostUpdate(patch);
  }
}

function hostClockTick() {
  if (window.GnLife && window.GnLife.frozen()) return;
  const t = trivia();
  if (role !== "host" || (t.stage !== "question" && t.stage !== "pcard") || !t.timer || t.timer.status !== "run" || !t.open) return;
  /* Phone questions reveal from hostFlow. A halfway "time's up" write here
     re-rendered the button under the finger and ate the tap. */
  if (t.ask === "phone") return;
  const left = timerLeft(t.timer);
  if (left !== null && left <= 0) {
    const key = "time:" + t.n + ":" + t.attempt + ":" + t.timer.endsAt;
    if (expiredKey === key) return;
    expiredKey = key;
    hostUpdate({ "trivia/open": false, "trivia/timer": { status: "pause", remainMs: 0, len: t.timer.len || 0 } });
  }
}

async function changeScore() {
  /* Scores come from the answers. The host cannot add or take points. */
}

/* ---------- player: buzz ---------- */

function buzzFeedback() {
  const sound = window.HubSound;
  try {
    if (sound) {
      if (!sound.quiet()) sound.play([{ freq: 196, dur: 0.07 }, { freq: 523, at: 0.08, dur: 0.16 }]);
      else sound.flash();
      sound.vibrate([50, 40, 90]);
    } else if (navigator.vibrate) {
      navigator.vibrate([50, 40, 90]);
    }
  } catch (e) {}
}

function canBuzz() {
  const t = trivia();
  if (!(role === "player" || (role === "host" && hostPlays())) || t.stage !== "question" || !t.open || t.paused || t.ask === "phone") return false;
  if ((t.out || {})[uid]) return false;
  if (buzzRows().length) return false;
  return true;
}

async function buzz() {
  syncUid();
  if (buzzing || !canBuzz()) return;
  const t = trivia();
  buzzing = true;
  lastBuzzKey = t.n + ":" + t.attempt;
  render();
  try {
    await set(ref(db, roomPath("trivia/buzzes/" + uid)), { at: serverTimestamp(), a: t.attempt, name: myName });
    buzzFeedback();
  } catch (e) {
    lastBuzzKey = "";
    setText(role === "host" ? els["h-me"] : els.gap, "Too late. Buzzers just closed.");
  } finally {
    buzzing = false;
    render();
  }
}

/* ---------- render ---------- */

function wedgeDots(pid, only) {
  const mine = (trivia().wedges || {})[pid] || {};
  const list = only ? CATS.filter((c) => only.indexOf(c.id) !== -1) : CATS;
  return '<span class="t-dots" aria-label="' + list.filter((c) => mine[c.id] === true).map((c) => c.name).join(", ") + '">' +
    list.map((c) => '<span class="t-dot' + (mine[c.id] === true ? " is-on" : "") + '" style="--c:' + c.color + '" title="' + esc(c.name) + '"></span>').join("") +
    "</span>";
}

function catsHtml(pid, attr) {
  const mine = (trivia().wedges || {})[pid] || {};
  return CATS.map((c) => '<button type="button" class="t-cat' + (mine[c.id] === true ? " is-won" : "") + '" ' + attr + '="' + c.id +
    '" style="--c:' + c.color + ";--ci:" + c.ink + '"><span>' + esc(c.name) + "</span>" +
    (mine[c.id] === true ? '<small>Have it</small>' : "") + "</button>").join("");
}

function scoresHtml(rows, withControls) {
  if (!rows.length) return '<li class="score"><span class="who">Waiting for players.</span></li>';
  if (trivia().mode === "wedges" || trivia().mode === "pursuit") {
    const turn = trivia().turn;
    return rows.map((row) => '<li class="score t-wrow' + (row.pid === uid ? " is-me" : "") + (row.pid === turn ? " is-turn" : "") + (row.off ? " is-off" : "") +
      '"><span class="who">' + row.ico + esc(row.name) + "</span>" + wedgeDots(row.pid) + '<span class="pts">' + wedgeCount(row.pid) + "</span></li>").join("");
  }
  const mixDots = !!trivia().mix && (trivia().stage || "lobby") !== "lobby";
  const fixStep = isParty(trivia().mode) ? 50 : 100;
  return rows.map((row) => {
    const controls = withControls
      ? '<button type="button" class="step" data-pid="' + esc(row.pid) + '" data-d="-' + fixStep + '" aria-label="Take ' + fixStep + ' from ' + esc(row.name) + '">−</button>' +
        '<span class="pts">' + row.score + "</span>" +
        '<button type="button" class="step" data-pid="' + esc(row.pid) + '" data-d="' + fixStep + '" aria-label="Give ' + fixStep + ' to ' + esc(row.name) + '">+</button>'
      : '<span class="pts">' + row.score + "</span>";
    return '<li class="score' + (row.pid === uid ? " is-me" : "") + (row.off ? " is-off" : "") + '"><span class="who">' + row.ico + esc(row.name) + ((trivia().ghost || {})[row.pid] ? ' <svg class="t-ghost" viewBox="0 0 24 24" aria-label="ghost"><path d="M6 11c0-4 2.8-7 6-7s6 3 6 7v8l-2-1.5L14 19l-2-1.5L10 19l-2-1.5L6 19z" fill="currentColor"/></svg>' : "") + "</span>" + (mixDots ? wedgeDots(row.pid, inPlay()) : "") + controls + "</li>";
  }).join("");
}

const MODE_NAMES = { answer: "Quiz", wheel: "Category Wheel", pursuit: "Pursuit", vote: "Most likely", fib: "Fib Hunt" };
function allFibPacks() {
  const fibs = Array.isArray(window.TRIVIA_FIBS) ? window.TRIVIA_FIBS : [];
  const built = [{
    id: "fibs",
    title: "Fib Hunt",
    items: fibs.map((r) => ({ q: r[0], a: r[1], fakes: (r[2] || []).slice(0, 3) })),
    shuffle: true,
    count: fibs.length
  }];
  return built.concat(allPacks().filter((pack) => pack.mine || /^set:/.test(pack.id)));
}

function paintCountChoices() {
  if (!els.count) return;
  const fib = modePref === "fib" && !classicPref;
  const html = fib
    ? '<button type="button" role="radio" data-count="5">5</button><button type="button" role="radio" data-count="10">10</button><button type="button" role="radio" data-count="20">20</button>'
    : '<button type="button" role="radio" data-count="10">10</button><button type="button" role="radio" data-count="20">20</button><button type="button" role="radio" data-count="0">All</button>';
  if (els.count.getAttribute("data-html") !== html) {
    els.count.innerHTML = html;
    els.count.setAttribute("data-html", html);
  }
  const value = fib ? fibCountPref : countPref;
  els.count.querySelectorAll("button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.getAttribute("data-count") === String(value)));
  });
}

function renderSetupControls() {

  const fib = modePref === "fib" && !classicPref;
  const packs = fib ? allFibPacks() : allPacks();
  if (!packs.some((pack) => pack.id === packId)) packId = packs[0].id;
  const pick = (box, attr, value) => box.querySelectorAll("button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.getAttribute(attr) === String(value)));
  });
  const party = isParty(modePref) && !classicPref;
  const pursuit = modePref === "pursuit" && !classicPref;
  const quiz = quizPref();
  /* Main page: Custom (your sets), then categories, then the game row. */
  const fibOn = modePref === "fib" && !classicPref;
  els["custom-row"].hidden = !(quiz || fibOn);
  els.packs.hidden = !quiz;
  const mineHtml = packs.filter((pack) => pack.mine).map((pack) => {
    const on = pack.id === packId;
    const count = pack.count != null ? pack.count : pack.items.length;
    const set = pack.setId ? Sets.getSet(pack.setId) : null;
    const hex = THEMES[set && set.color] || THEMES.sun;
    const mc = pack.items.length && pack.items.every((i) => Array.isArray(i.wrong));
    return '<button type="button" role="radio" class="k-card" style="--k:' + hex + '" data-pack="' + esc(pack.id) + '" aria-checked="' + on + '" aria-label="' + esc(cleanText(pack.title, 24)) + '">' +
      '<span class="k-emoji">' + esc(pack.icon || "\uD83C\uDFAF") + '</span><span class="k-count">' + count + '</span>' + (mc ? '<span class="k-mc" aria-hidden="true"></span>' : "") +
      '<span class="k-badge" aria-hidden="true">' + (pack.shared ? "\uD83D\uDC65" : "\uD83D\uDD12") + "</span></button>";
  }).join("") + '<button type="button" class="k-card k-plus" data-sets="1" aria-label="Custom"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M12 5v14M5 12h14"/></svg></button>';
  if (els["custom-row"].getAttribute("data-html") !== mineHtml) {
    els["custom-row"].innerHTML = mineHtml;
    els["custom-row"].setAttribute("data-html", mineHtml);
  }
  if (quiz) {
    const html = packs.filter((pack) => !pack.mine).map((pack) => {
      const on = pack.id === packId;
      const count = pack.count != null ? pack.count : pack.items.length;
      return '<button type="button" role="radio" class="t-pack" data-pack="' + esc(pack.id) + '" aria-checked="' + on + '">' +
        '<span class="t-pack-title">' + (pack.icon ? esc(pack.icon) + " " : "") + esc(pack.title) + '</span><span class="t-pack-count">' + count + "</span></button>";
    }).join("");
    if (els.packs.getAttribute("data-html") !== html) {
      els.packs.innerHTML = html;
      els.packs.setAttribute("data-html", html);
    }
  }
  pick(els.mode, "data-mode", classicPref ? "wheel" : modePref);
  if (els.mode) els.mode.hidden = !!PLAY_LOCK;
  if (els["mode-lock"]) {
    els["mode-lock"].hidden = !PLAY_LOCK;
    if (PLAY_LOCK) els["mode-lock"].textContent = PLAY_HOW[PLAY_LOCK] || "";
  }
  applyBrand();
  /* Settings: only what the selected game uses. */
  paintCountChoices();
  pick(els.diff, "data-diff", diffPref);
  pick(els.finale, "data-finale", finalePref);
  pick(els.plen, "data-plen", lenPref);
  pick(els.pteams, "data-pteams", teamsPref);
  pick(els.pcset, "data-pcset", csetPref);
  els["diff-opt"].hidden = party;
  els["plen-opt"].hidden = !pursuit;
  els["count-opt"].hidden = !(quiz || party);
  els["finale-opt"].hidden = !quiz;
  els["twists-row"].hidden = !quiz;
  els["twists-opt"].checked = twistsPref;
  els["edit-prompts"].hidden = modePref !== "vote" || classicPref;
  const mine = readPrompts().length;
  setText(els["edit-prompts"], mine ? "My prompts (" + mine + ")" : "My prompts");
  setText(els["settings-title"], "Settings");
}

function openSettings(on) {
  els.settings.hidden = !on;
  els["settings-open"].setAttribute("aria-expanded", String(!!on));
  document.body.classList.toggle("t-sheet-open", !!on);
  if (on) els["settings-done"].focus();
  else els["settings-open"].focus();
}

/* Custom: your sets as cards, a template picker, and one set open in the builder. */
let tplOpen = false;
let drafts = [];
let draftTimer = 0;
const SHAPES = "\u25B2\u25C6\u25CF\u25A0";
function renderSets() {
  const sets = Sets.listSets();
  if (editSetId && !sets.some((s) => s.id === editSetId)) editSetId = "";
  els["sets-home"].hidden = !!editSetId || tplOpen;
  els["tpl-view"].hidden = !tplOpen || !!editSetId;
  els["set-view"].hidden = !editSetId;
  paintCloud();
  if (!editSetId && !tplOpen) {
    els["sets-list"].innerHTML = sets.map((s) =>
      '<button type="button" class="k-card k-big" style="--k:' + (THEMES[s.color] || THEMES.sun) + '" data-open="' + esc(s.id) + '" aria-label="' + esc(cleanText(s.name, 24)) + '">' +
      '<span class="k-emoji">' + esc(s.emoji || "\uD83C\uDFAF") + '</span><span class="k-name">' + esc(cleanText(s.name, 24)) + '</span>' +
      '<span class="k-count">' + s.items.length + '</span><span class="k-badge" aria-hidden="true">' + (s.shared ? "\uD83D\uDC65" : "\uD83D\uDD12") + '</span></button>').join("") +
      (sets.length < Sets.MAX_SETS ? '<button type="button" class="k-card k-big k-plus" data-new="1" aria-label="New set"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M12 5v14M5 12h14"/></svg></button>' : "");
    return;
  }
  if (!editSetId) {
    els["tpl-list"].innerHTML = TEMPLATES.map((t) =>
      '<button type="button" class="k-card k-big k-tplcard" style="--k:' + THEMES[t.color] + '" data-tpl="' + t.id + '" aria-label="' + esc(t.name) + '">' +
      '<span class="k-emoji">' + t.emoji + '</span><span class="k-name">' + esc(t.name) + '</span>' +
      (t.items.length ? '<span class="k-count">' + t.items.length + '</span>' : "") + "</button>").join("");
    return;
  }
  const cur = sets.find((s) => s.id === editSetId);
  const can = Sets.canShare();
  els["set-view"].style.setProperty("--k", THEMES[cur.color] || THEMES.sun);
  els["set-colors"].innerHTML = Sets.COLORS.map((c) =>
    '<button type="button" role="radio" class="k-dot" style="--k:' + THEMES[c] + '" data-color="' + c + '" aria-checked="' + ((cur.color || "sun") === c) + '" aria-label="' + c + '"></button>').join("");
  els["set-vis"].querySelectorAll("button").forEach((btn) => {
    const shared = btn.getAttribute("data-vis") === "shared";
    btn.setAttribute("aria-checked", String(shared === (cur.shared && can)));
  });
  els["set-nudge"].hidden = can;
  els["set-del"].hidden = cur.id === Sets.DEFAULT_ID;
}
function openSet(id) {
  const cur = Sets.getSet(id);
  if (!cur) return;
  editSetId = id;
  tplOpen = false;
  els["set-name"].value = cur.name;
  els["set-emoji"].value = cur.emoji;
  drafts = cur.items.map((i) => ({ q: i.q, c: [i.a].concat(i.wrong || []).concat(["", "", ""]).slice(0, 4), k: 0, t: i.t || 0, cat: i.cat }));
  if (!drafts.length) drafts.push(blankDraft());
  renderRows();
  renderSets();
  els["set-view"].scrollIntoView && window.scrollTo(0, 0);
}
function blankDraft() { return { q: "", c: ["", "", "", ""], k: 0, t: 0, cat: "wild" }; }
function rowHtml(d, i) {
  const ready = d.q.trim() && d.c.every((x) => x.trim());
  return '<div class="k-q' + (ready ? " is-ready" : "") + '" data-i="' + i + '">' +
    '<div class="k-q-head"><textarea class="k-qin" rows="2" maxlength="300" data-f="q" placeholder="?" aria-label="Question">' + esc(d.q) + '</textarea>' +
    '<button type="button" class="k-x" data-del="1" aria-label="Delete question"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
    '<div class="k-ans">' + [0, 1, 2, 3].map((n) =>
      '<div class="k-a k-c' + n + (d.k === n ? " is-ok" : "") + '"><button type="button" class="k-shape" data-k="' + n + '" aria-pressed="' + (d.k === n) + '" aria-label="Correct answer">' + (d.k === n ? "\u2713" : SHAPES[n]) + '</button>' +
      '<input type="text" maxlength="200" autocomplete="off" data-f="c' + n + '" value="' + esc(d.c[n]) + '" aria-label="Answer ' + (n + 1) + '"></div>').join("") + '</div>' +
    '<div class="k-tm"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 9v4l3 2M9 3h6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>' +
    [10, 20, 30].map((n) => '<button type="button" data-t="' + n + '" aria-pressed="' + (d.t === n) + '">' + n + '</button>').join("") + '</div></div>';
}
let fillWas = {};
function paintFillBtn(btn, setId, count, need) {
  if (!btn) return;
  const signed = !!Sets.myUid();
  const st = setId ? Sets.fillState(setId) : null;
  const pending = !!(st && st.status === "pending");
  const ready = !!(st && st.status === "Ready" && !need);
  const hide = !count || !signed || (!need && !pending && !ready);
  btn.hidden = hide;
  btn.classList.toggle("is-pending", pending);
  btn.classList.toggle("is-ready", ready);
  const was = fillWas[setId] || "";
  if (ready && was === "pending") {
    btn.classList.add("is-sparkle");
    setTimeout(() => { btn.classList.remove("is-sparkle"); }, 900);
  }
  if (setId) fillWas[setId] = st ? st.status : "";
  if (pending) {
    btn.setAttribute("aria-busy", "true");
    btn.setAttribute("aria-label", "Fill in answers");
    btn.disabled = true;
  } else if (ready) {
    btn.removeAttribute("aria-busy");
    btn.setAttribute("aria-label", "Fill in answers");
    btn.disabled = true;
  } else {
    btn.removeAttribute("aria-busy");
    btn.setAttribute("aria-label", "Fill in answers");
    btn.disabled = false;
  }
}
function renderRows() {
  els.qrows.innerHTML = drafts.map(rowHtml).join("");
  const cur = editSetId ? Sets.getSet(editSetId) : null;
  const list = cur ? cur.items : [];
  const need = list.some((item) => !Mc.hasChoices(item));
  paintFillBtn(els["set-mc"], editSetId, list.length, need);
}
/* Questions the builder can save: a question and its right answer; the three wrongs only when all are filled. */
function draftItems() {
  const out = [];
  drafts.forEach((d) => {
    const q = cleanText(d.q, 300);
    const a = cleanText(d.c[d.k], 200);
    if (!q || !a) return;
    const item = { q: q, a: a, cat: d.cat || "wild" };
    const others = d.c.filter((x, n) => n !== d.k).map((x) => cleanText(x, 200));
    if (others.every(Boolean)) item.wrong = others;
    if (d.t) item.t = d.t;
    out.push(item);
  });
  return out;
}
function runDraftSave() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  if (editSetId && Sets.getSet(editSetId)) Sets.saveItems(editSetId, draftItems());
  paintCloud();
}
function saveDrafts() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(runDraftSave, 450);
  const box = els["set-cloud"];
  if (box) box.className = "k-cloud is-pending";
}
function flushDrafts() { if (draftTimer) runDraftSave(); }

/* Quick host: tapping Trivia on the home screen makes this phone's own
   room; the host can then pair a TV by the code the TV shows. */
let qh = null;
function paintQuick(stage) {
  const slot = $("qh-slot");
  const on = stage === "lobby" && !(room && room.tvId);
  if (!slot || (!on && slot.hidden)) return;
  if (!on) { slot.hidden = true; return; }
  const go = (mod) => mod.paintTvSlot(slot, true, { getCode: () => code, join: true });
  if (qh) go(qh);
  else import("../quickhost.js").then((mod) => { qh = mod; go(mod); }).catch(() => {});
}
async function quickHost() {
  try {
    const mod = qh || await import("../quickhost.js");
    qh = mod;
    if (!mod.wantsQuickHost()) return false;
    els.connect.hidden = false;
    const slot = PLAY_LOCK ? "trivia-" + PLAY_LOCK : "trivia";
    const next = await mod.quickHostRoom(slot, PLAY_LOCK || "");
    syncUid();
    const ok = await joinRoom(next, mod.hostName(), true);
    els.connect.hidden = true;
    return !!ok;
  } catch (e) {
    els.connect.hidden = true;
    setError(friendlyError(e));
    return false;
  }
}

function renderHost() {
  const t = trivia();
  const stage = t.stage || "lobby";
  els.play.classList.remove("is-pu");
  els["h-pu"].hidden = true;
  els["h-pad"].hidden = true;
  els["h-results"].hidden = true;
  els["h-party"].hidden = true;
  const setup = stage === "lobby" || stage === "over";
  els["tv-hint"].hidden = stage !== "lobby";
  paintQuick(stage);
  els.host.classList.toggle("is-playing", !setup);
  if (setup) {
    moreOpen = false;
    if (hostOpen) openHost(false);
    els.play.classList.remove("has-forward");
    if (stage === "lobby") adjustScores = false;
    setText(els["final-fix"], adjustScores ? "Done fixing" : "Fix scores");
    els["final-fix"].hidden = true;
    els["final-fix"].setAttribute("aria-pressed", String(adjustScores));
    els.play.hidden = true;
    if (els.custom.hidden && els.prompts.hidden) els.setup.hidden = false;
    els.final.hidden = stage !== "over";
    els.setup.classList.toggle("is-over", stage === "over");
    els["end-actions"].hidden = stage !== "over";
    if (stage === "over") {
      const wteam = t.mode === "pursuit" && PB && t.pursuit && PB.team(t.pursuit.wteam);
      const champ = wteam ? { name: wteam.name } : t.wwin && room.players && room.players[t.wwin] ? { name: showName(room.players[t.wwin].name) } : null;
      const win = t.mode === "wedges" ? wedgeWinner() : champ;
      setText(els["final-winner"], win ? win.name + " wins" : winnerLine(playerRows(true)));
    }
    els["lobby-players"].innerHTML = stage === "over" ? scoresHtml(playerRows(true), false) : lobbyHtml(playerRows(false));
    els["lobby-players"].classList.toggle("is-adjust", adjustScores);
    els["lobby-players"].classList.toggle("t-chips", stage !== "over");
    setText(els["lobby-label"], stage === "over" ? "Scores" : "Players · " + playerRows(false).length);
    setText(els.start, stage === "over" ? "Play again" : "Start game");
    paintCvote("h", t, stage);
      return;
  }
  els.setup.hidden = true;
  els.custom.hidden = true;
  els.play.hidden = false;
  if (!els.settings.hidden) openSettings(false);
  paintFolds(t, stage);
  if (t.mode === "pursuit") {
    renderHostPursuit(t, stage);
    return;
  }
  if (t.mode === "wedges") {
    renderHostWedges(t, stage);
    return;
  }
  if (isParty(t.mode)) {
    renderHostParty(t, stage);
    return;
  }
  els["h-cats"].hidden = true;
  els["h-order"].hidden = false;
  setText(els["first-kicker"], "First buzz");
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  const roundName = "Round " + (t.rnd || 1) + (t.rtitle ? ": " + t.rtitle : "");
  const phone = t.ask === "phone";
  setText(els["q-meta"], stage === "wager" ? "Before the last question" : t.final ? "Final question" : (t.pack ? t.pack + " · " : "") + (stage === "intro" ? total + " questions" : stage === "round" ? roundName : "Question " + (n + 1) + " of " + total + diffTag(t)));
  const deck = readDeck();
  if (stage === "wager") {
    const locked = playerRows(false).filter((row) => (t.wlocked || {})[row.pid]).length;
    setText(els["h-question"], "Final wager · " + locked + " of " + playerRows(false).length + " bets locked");
    setText(els["h-answer"], "");
    els["h-answer"].hidden = true;
  } else if (stage === "round") {
    setText(els["h-question"], t.rkind === "mini" ? "Mini-round: " + (t.rtitle || "") : t.rkind === "mix" ? "Category mix" : t.rkind === "bluff" ? "Bluff round" : t.rkind === "ghost" ? "Ghost final" : roundName);
    setText(els["h-answer"], "");
    els["h-answer"].hidden = true;
  } else if (stage === "intro") {
    setText(els["h-question"], "Get ready");
    setText(els["h-answer"], "");
    els["h-answer"].hidden = true;
  } else {
    setText(els["h-question"], t.q || "");
    const answer = deck && deck.items[n] ? deck.items[n].a : (t.answer || "");
    const first = buzzRows()[0];
    if (!hostSeesAnswer(t) && phone) {
      setText(els["h-answer"], "Answer hidden until you lock in");
      els["h-answer"].classList.add("is-hidden-note");
      els["h-answer"].hidden = false;
    } else if (!hostSeesAnswer(t)) {
      setText(els["h-answer"], first && first.pid === uid
        ? "You're first: say it, then tap Right or Wrong"
        : "Answer hidden until someone buzzes");
      els["h-answer"].classList.add("is-hidden-note");
      els["h-answer"].hidden = false;
    } else {
      setText(els["h-answer"], answer ? "Answer: " + answer : "");
      els["h-answer"].classList.remove("is-hidden-note");
      els["h-answer"].hidden = !answer;
    }
  }
  const rows = buzzRows();
  const question = stage === "question";
  paintHostBuzz(t, stage, rows);
  paintPad("h", t, stage);
  els["first-kicker"].hidden = !question;
  els["h-first"].hidden = !question;
  els["h-order"].hidden = !question || phone;
  if (question && phone) {
    const all = playerRows(false);
    const locked = all.filter((row) => (t.locked || {})[row.pid]);
    setText(els["first-kicker"], "Locked in");
    setText(els["h-first"], locked.length + " of " + all.length);
    els["h-first"].classList.toggle("is-empty", !locked.length);
  } else if (question) {
    const first = rows[0];
    setText(els["h-first"], first ? first.name : (t.open ? "Buzzers open" : "Buzzers closed"));
    els["h-first"].classList.toggle("is-empty", !first);
    els["h-order"].innerHTML = rows.slice(1).map((row) =>
      '<li><span class="place">' + row.place + '</span><span class="who">' + esc(row.name) + '</span><span class="gap">+' +
      Math.round(row.gap).toLocaleString("en-US") + " ms</span></li>").join("");
    const out = Object.keys(t.out || {}).map((pid) => showName(room.players && room.players[pid] && room.players[pid].name));
    if (out.length) els["h-order"].innerHTML += '<li class="order-empty"><span class="who">Missed: ' + esc(out.join(", ")) + "</span></li>";
    setText(els.right, "Right +" + (t.pts || 1));
  }
  els.judge.hidden = true;
  paintHostResults(t, stage);
  paintRemote(t, stage);
  els["h-scores"].innerHTML = scoresHtml(playerRows(true), false);
  paintForward(t, stage);
  paintFolds(t, stage);
  paintClock();
}

/* One forward button. The label is the action: Reveal while the question
   is open, Next once the answer is up. The node stays put across ticks. */
function paintForward(t, stage) {
  syncEarlyReveal();
  const box = els["t-forward"];
  const btn = els.advance;
  if (!box || !btn) return;
  const on = showForward(t.mode, stage);
  box.hidden = !on;
  els.play.classList.toggle("has-forward", on);
  if (els.reveal) els.reveal.hidden = true;
  if (!on) return;
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  const deck = readDeck();
  const deckLen = deck ? deck.items.length : total;
  const kind = isRevealStep(t.mode, stage) ? "reveal" : "advance";
  btn.hidden = false;
  btn.setAttribute("data-act", kind);
  setText(btn, forwardLabel({
    mode: t.mode,
    stage: stage,
    n: n,
    total: total,
    bluff: !!t.bluff,
    nextWager: stage === "reveal" && !!t.wager && n + 2 === deckLen,
    gameOver: stage === "reveal" && (n + 1 >= total || !!mixWinner()),
    wedgeOver: !!wedgeWinner()
  }));
  const own = ["h-wager", "h-type", "h-fib"].some((id) => els[id] && !els[id].hidden && !els[id].closest("[hidden]"));
  /* Early reveal stays available (someone may have left) but is not the
     main button until someone has locked in or voted. */
  const early = kind === "reveal" && !anyoneIn(t, stage);
  btn.classList.toggle("is-early", early);
  const back = !els.judge.hidden || own || early;
  btn.classList.toggle("btn-gold", !back);
  btn.classList.toggle("btn-ghost", back);
}

function anyoneIn(t, stage) {
  const rows = playerRows(false);
  if (!rows.length) return true;
  let flags = stage === "question" ? t.locked : stage === "fvote" ? t.fvoted : stage === "vote" ? t.voted : stage === "fwrite" ? t.fdone : null;
  /* No votes recorded yet means nobody is in, not everybody. */
  if (!flags) flags = {};
  if (stage === "question") return rows.some((row) => (t.locked || {})[row.pid] || (t.wlocked || {})[row.pid]);
  if (stage === "fvote") return rows.some((row) => (t.fvoted || {})[row.pid] || (t.kn || {})[row.pid]);
  return rows.some((row) => flags[row.pid]);
}

/* Zero answers or votes: the host confirms before revealing. The prompt
   belongs to one question and closes as soon as that state changes. */
let earlyReveal = null;
let earlyRevealBox = null;
let earlyRevealGuard = 0;
function earlyRevealKey(t) {
  return JSON.stringify([code, t.mode, t.stage, t.n, t.attempt, t.step, t.qAt]);
}
function closeEarlyReveal(restoreFocus) {
  if (!earlyReveal) return;
  earlyReveal = null;
  if (earlyRevealBox) earlyRevealBox.hidden = true;
  if (restoreFocus && els.advance && !els.advance.hidden) {
    try { els.advance.focus({ preventScroll: true }); } catch (e) {}
  }
}
function guardEarlyReveal() {
  earlyRevealGuard = Date.now() + 600;
}
function syncEarlyReveal() {
  if (!earlyReveal) return;
  const t = trivia();
  if (!iAmHost() || earlyRevealKey(t) !== earlyReveal.key || !isRevealStep(t.mode, t.stage) || anyoneIn(t, t.stage)) {
    closeEarlyReveal(false);
  }
}
function revealCurrent() {
  if (isParty(trivia().mode)) partyReveal();
  else if (trivia().ask === "phone") revealPhone();
  else reveal(null);
}
function askEarlyReveal() {
  const t = trivia();
  if (!iAmHost() || !isRevealStep(t.mode, t.stage) || anyoneIn(t, t.stage)) return false;
  if (earlyReveal) return true;
  if (!earlyRevealBox) {
    earlyRevealBox = document.createElement("div");
    earlyRevealBox.id = "early-reveal";
    earlyRevealBox.className = "t-early";
    earlyRevealBox.innerHTML =
      '<div class="t-early-card" role="alertdialog" aria-modal="true" aria-labelledby="early-reveal-text">' +
      '<p id="early-reveal-text"></p>' +
      '<div class="t-early-actions">' +
      '<button type="button" id="early-reveal-yes">Reveal</button>' +
      '<button type="button" id="early-reveal-no">Keep waiting</button>' +
      "</div></div>";
    document.body.appendChild(earlyRevealBox);
    earlyRevealBox.querySelector("#early-reveal-no").addEventListener("click", () => {
      guardEarlyReveal();
      closeEarlyReveal(true);
    });
    earlyRevealBox.addEventListener("click", (event) => {
      if (event.target === earlyRevealBox) { guardEarlyReveal(); closeEarlyReveal(true); }
    });
    earlyRevealBox.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeEarlyReveal(true);
      } else if (event.key === "Tab") {
        const yes = earlyRevealBox.querySelector("#early-reveal-yes");
        const no = earlyRevealBox.querySelector("#early-reveal-no");
        event.preventDefault();
        (document.activeElement === yes ? no : yes).focus();
      }
    });
    earlyRevealBox.querySelector("#early-reveal-yes").addEventListener("click", (event) => {
      const asked = earlyReveal;
      if (!asked) return;
      const now = trivia();
      closeEarlyReveal(false);
      guardEarlyReveal();
      if (!iAmHost() || asked.key !== earlyRevealKey(now) || !isRevealStep(now.mode, now.stage)) return;
      revealCurrent();
    });
    /* A second tap must not land on the Next button underneath. */
    document.addEventListener("click", (event) => {
      if (Date.now() < earlyRevealGuard && !(event.target.closest && event.target.closest("#early-reveal"))) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }
  earlyReveal = { key: earlyRevealKey(t) };
  const text = t.stage === "fvote" || t.stage === "vote" ? "Nobody has voted yet. Reveal anyway?" :
    t.stage === "fwrite" ? "Nobody has written a fake yet. Show the answers anyway?" :
    "Nobody has answered yet. Reveal anyway?";
  earlyRevealBox.querySelector("#early-reveal-text").textContent = text;
  earlyRevealBox.hidden = false;
  try { earlyRevealBox.querySelector("#early-reveal-no").focus({ preventScroll: true }); } catch (e) {}
  return true;
}

function openHost(on) {
  hostOpen = !!on;
  if (!hostOpen) {
    els["skip-confirm"].hidden = true;
    els["end-confirm"].hidden = true;
  }
  els["host-sheet"].hidden = !hostOpen;
  if (hostOpen) {
    const tip = document.getElementById("gn-tip");
    if (tip && tip.parentNode) tip.parentNode.removeChild(tip);
  }
  els["host-open"].setAttribute("aria-expanded", String(hostOpen));
  document.body.classList.toggle("t-sheet-open", hostOpen || !els.settings.hidden);
  if (hostOpen) els["host-done"].focus();
}

/* Players in the lobby: names only (everyone is on 0). */
function lobbyHtml(rows) {
  if (!rows.length) return '<li class="score"><span class="who">Waiting for players.</span></li>';
  const teams = lobbyTeams(trivia());
  const dot = (row) => {
    const tm = teams.length && room.players[row.pid] ? teams.find((x) => x.key === room.players[row.pid].team) : null;
    return tm ? '<span class="t-tdot" style="--tc:' + tm.color + '" aria-label="' + esc(tm.name) + '"></span>' : "";
  };
  return rows.map((row) => '<li class="score t-lobby-row' + (row.pid === uid ? " is-me" : "") + '"><span class="who">' + dot(row) + row.ico + esc(row.name) +
    (room && row.pid === room.hostId ? ' <small class="t-host-tag">host</small>' : "") + "</span></li>").join("");
}

/* Host actions stay in the sheet. The manual timer panel stays folded. */
function paintFolds(t, stage) {
  const question = stage === "question";
  const running = !!(t.timer && (t.timer.status === "run" || (t.timer.status === "pause" && t.timer.remainMs > 0)) && question);
  const timerAllowed = false;
  els["timer-open"].hidden = !timerAllowed;
  els["timer-open"].setAttribute("aria-expanded", String(timerOpen));
  els["timer-open"].classList.toggle("is-on", timerOpen || running);
  els.fair.hidden = !(timerAllowed && (timerOpen || running));
  els.more.hidden = true;
  els["more-open"].hidden = true;
  els["host-sheet"].hidden = !hostOpen;
  els["host-open"].setAttribute("aria-expanded", String(hostOpen));
  els["adjust-scores"].setAttribute("aria-pressed", String(adjustScores));
  els["adjust-scores"].classList.toggle("is-on", adjustScores);
  setText(els["adjust-scores"], adjustScores ? "Done fixing" : "Fix scores");
  els["h-scores"].classList.toggle("is-adjust", adjustScores);
}

/* After a phone reveal: everyone's answer with a right/wrong flip. */
function paintHostResults(t, stage) {
  const list = els["h-results"];
  const show = stage === "reveal" && t.ask === "phone" && !!t.results;
  list.hidden = !show;
  if (!show) return;
  const results = t.results || {};
  const wheel = t.mode === "wedges";
  const html = playerRows(false).filter((row) => !wheel || results[row.pid]).map((row) => {
    const r = results[row.pid] || { ok: false, pts: 0 };
    const pick = typeof r.p === "number" ? "ABCD"[r.p] + ". " + ((t.choices || {})[r.p] || "") : typeof r.p === "string" ? r.p : "No answer";
    const total = (r.pts || 0) + (r.k || 0) + (r.b || 0);
    const pts = wheel ? (r.ok ? "✓" : "✗") : total > 0 ? "+" + total : total < 0 ? "−" + Math.abs(total) : "0";
    return '<li class="score t-res' + (r.ok ? " is-right" : "") + '"><span class="who">' + esc(row.name) + '<small class="t-res-pick">' + esc(pick) +
      (typeof r.w === "number" ? " · bet " + r.w : "") + extrasLine(r) + "</small></span><span class=\"pts\">" + pts + "</span>" +
      "</li>";
  }).join("");
  if (list.__html !== html) {
    list.innerHTML = html;
    list.__html = html;
  }
}

/* Streak, Screw, ghost and survivor notes under a result. */
function extrasLine(r) {
  let out = "";
  if (r.s >= 2) out += " · " + r.s + " in a row";
  if (typeof r.k === "number" && r.k) out += " · Screw " + (r.k > 0 ? "+" + r.k : "−" + Math.abs(r.k));
  if (r.g) out += " · Ghost";
  if (r.b) out += " · survived +" + r.b;
  return esc(out);
}

function paintRemote(t, stage) {
  const pursuit = t.mode === "pursuit";
  const between = (t.mode === "answer" || t.mode === "wedges") && (stage === "round" || stage === "reveal" || stage === "wager");
  const canPause = pursuit ? isPursuitStage(stage) : stage === "question" || between;
  const canSkip = pursuit ? isPursuitStage(stage) : t.mode === "wedges" ? (stage === "pick" || stage === "question") : stage === "question";
  els.remote.hidden = !(canPause || canSkip);
  els.pause.hidden = !canPause;
  setText(els.pause, t.paused ? "Resume" : "Pause");
  els.pause.classList.toggle("btn-gold", !!t.paused);
  els.pause.classList.toggle("btn-ghost", !t.paused);
  els.skip.hidden = !canSkip;
  if (!canSkip) els["skip-confirm"].hidden = true;
  const skipTurn = t.mode === "wedges" || pursuit;
  setText(els.skip, skipTurn ? "Skip turn" : "Skip question");
  els.skip.setAttribute("aria-label", skipTurn ? "Skip turn" : "Skip question");
  setText(els["skip-ask"], skipTurn ? "Skip this turn?" : "Skip this question?");
  els["wager-toggle"].hidden = true;
  els["adjust-scores"].hidden = true;
  setText(els["wager-toggle"], "Final wager: " + (t.wager ? "On" : "Off"));
  els["wager-toggle"].setAttribute("aria-pressed", String(!!t.wager));
}

function paintHostBuzz(t, stage, rows) {
  const show = hostPlays() && stage === "question" && t.mode !== "wedges" && t.ask !== "phone";
  els["h-buzz"].hidden = !show;
  els["h-me"].hidden = !show;
  if (!show) return;
  const mineFirst = rows[0] && rows[0].pid === uid;
  const open = canBuzz() && !buzzing;
  els["h-buzz"].disabled = !open;
  els["h-buzz"].classList.toggle("is-locked", !open && !mineFirst);
  els["h-buzz"].classList.toggle("is-first", !!mineFirst);
  setText(els["h-buzz"], mineFirst ? "First!" : buzzing ? "Buzzing…" : open ? "Buzz" : "Locked");
  /* Sitting this one out (saw the answer): no point showing a dead buzzer. */
  els["h-buzz"].hidden = !!(t.out || {})[uid] && !mineFirst;
  let note = "";
  if (mineFirst) note = "You're first! Say your answer.";
  else if (t.paused) note = "Paused.";
  else if ((t.out || {})[uid]) note = "You saw the answer, so you sit this one out.";
  else if (!t.open) note = "Buzzers are closed.";
  setText(els["h-me"], note);
  els["h-me"].hidden = !note;
}

function turnName(t) {
  return showName(room && room.players && room.players[t.turn] && room.players[t.turn].name);
}

function renderHostWedges(t, stage) {
  const who = turnName(t);
  const cat = catInfo(t.cat);
  setText(els["q-meta"], "Wheel · " + who + "'s turn" + (stage === "question" ? diffTag(t) : ""));
  els["h-order"].hidden = true;
  els["h-cats"].hidden = stage !== "pick";
  els["h-buzz"].hidden = true;
  els["h-me"].hidden = true;
  if (stage === "pick") {
    setText(els["h-question"], t.turn === uid ? "Your turn! Pick a category:" : who + " is picking a category. You can pick for them:");
    setText(els["h-answer"], "");
    els["h-cats"].innerHTML = catsHtml(t.turn, "data-hcat");
    els["h-answer"].hidden = true;
  } else {
    setText(els["h-question"], (cat ? cat.name + ": " : "") + (t.q || ""));
    const answer = currentAnswer() || t.answer || "";
    if (!hostSeesAnswer(t)) {
      setText(els["h-answer"], "Your turn. The answer stays hidden until you lock in.");
      els["h-answer"].classList.add("is-hidden-note");
      els["h-answer"].hidden = false;
    } else {
      setText(els["h-answer"], answer ? "Answer: " + answer : "");
      els["h-answer"].classList.remove("is-hidden-note");
      els["h-answer"].hidden = !answer;
    }
  }
  const question = stage === "question";
  els["first-kicker"].hidden = !question;
  els["h-first"].hidden = !question;
  setText(els["first-kicker"], "Answering");
  setText(els["h-first"], who);
  els["h-first"].classList.remove("is-empty");
  els.judge.hidden = true;
  paintPad("h", t, stage);
  paintHostResults(t, stage);
  paintRemote(t, stage);
  els["h-scores"].innerHTML = scoresHtml(playerRows(false), false);
  paintForward(t, stage);
  paintFolds(t, stage);
  paintClock();
}

function renderPlayerWedges(t, stage) {
  const mineTurn = t.turn === uid;
  const who = turnName(t);
  const cat = catInfo(t.cat);
  const result = t.result && t.result.n === t.n ? t.result : null;
  els.buzz.hidden = true;
  els["p-cats"].hidden = !(stage === "pick" && mineTurn);
  if (stage === "pick" && mineTurn) els["p-cats"].innerHTML = catsHtml(uid, "data-pcat");
  setText(els["p-meta"], "Wheel" + (stage === "question" ? diffTag(t) : ""));
  paintPad("p", t, stage);
  let place = "";
  let gap = "";
  if (stage === "pick") {
    place = mineTurn ? "Your turn!" : who + "'s turn";
    gap = mineTurn ? "Pick a category." : who + " is picking a category.";
  } else if (stage === "question" && t.paused) {
    place = "Paused";
    gap = "The host paused the game.";
  } else if (stage === "question") {
    const locked = !!(t.locked || {})[uid];
    place = mineTurn ? (locked ? "Locked in" : t.open ? "Your question" : "Time's up") : who + " is answering…";
    gap = (cat ? cat.name : "") + (mineTurn && !locked && t.open ? " · Lock in your answer." : "");
  } else if (stage === "reveal") {
    const r = (t.results || {})[t.turn];
    const picked = r && r.p !== undefined ? pickText(t, r.p) : "";
    if (result && result.ok) {
      place = (result.uid === uid ? "You got it!" : showName(result.name) + " got it");
      gap = result.pts && cat ? "+ " + cat.name + " wedge" : "Already had that wedge.";
    } else {
      place = result && result.uid === uid ? "Not this time" : who + " missed";
      gap = (picked ? "Picked " + picked + ". " : "No answer. ") + "Next turn soon.";
    }
  } else if (stage === "over") {
    const win = wedgeWinner();
    place = "Game over";
    gap = win ? win.name + " collected every wedge" : winnerLine(playerRows(true));
  } else {
    place = "You're in";
    gap = "The host starts the game.";
  }
  setText(els.place, place);
  setText(els.gap, gap);
  els["p-question"].hidden = !((stage === "question" || stage === "reveal") && t.q);
  setText(els["p-question"], t.q || "");
  const showA = stage === "reveal" && t.answer;
  els["p-answer"].hidden = !showA;
  setText(els["p-answer"], showA ? "Answer: " + t.answer : "");
  els.board.innerHTML = scoresHtml(playerRows(false), false);
  paintClock();
}

async function pickCategory(cat) {
  const t = trivia();
  if (t.mode !== "wedges" || t.stage !== "pick" || t.turn !== uid || CAT_IDS.indexOf(cat) === -1) return;
  try {
    await set(ref(db, roomPath("trivia/pick")), { uid: uid, cat: cat });
    els["p-cats"].hidden = true;
    setText(els.gap, "Picked " + catInfo(cat).name + ".");
  } catch (e) {
    setError(friendlyError(e));
  }
}

function extrasText(r) {
  let out = "";
  if (r.s >= 2) out += " · " + r.s + " in a row";
  if (typeof r.k === "number" && r.k) out += r.k > 0 ? " · +" + r.k + " from your Screw" : " · −" + Math.abs(r.k) + ": your Screw backfired";
  if (r.b) out += " · Survived! +" + r.b;
  return out;
}

function renderPlayerPhone(t, stage) {
  els.buzz.hidden = true;
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  setText(els["p-meta"], stage === "wager" ? "Before the last question" : t.final ? "Final question" : "Question " + (n + 1) + " of " + total + diffTag(t));
  const showQ = stage !== "wager" && t.q;
  els["p-question"].hidden = !showQ;
  setText(els["p-question"], showQ ? t.q : "");
  const showA = stage === "reveal" && t.answer;
  els["p-answer"].hidden = !showA;
  setText(els["p-answer"], showA ? "Answer: " + t.answer : "");
  let place = "";
  let gap = "";
  if (stage === "wager") {
    const cat = catInfo(t.cat);
    place = "Final wager";
    gap = (cat ? "Category: " + cat.name + ". " : "") + "How much will you bet?";
  } else if (stage === "reveal") {
    const r = (t.results || {})[uid];
    const extra = r ? extrasText(r) : "";
    if (r && r.ok) {
      place = "You got it!";
      gap = (r.pts >= 0 ? "+" : "") + r.pts + (t.final ? " from your bet" : " points") + extra;
    } else if (r && typeof r.p !== "undefined") {
      place = r.g ? "You're a ghost" : "Not this time";
      gap = (t.final && r.w ? "−" + r.w + " from your bet" : r.g ? "Half points from here on." : "") + extra;
    } else {
      place = r && r.g ? "You're a ghost" : "No answer";
      gap = (r && r.g ? "Half points from here on." : "") + extra;
    }
  } else if (t.paused) {
    place = "Paused";
    gap = "The host paused the game.";
  } else {
    place = (t.locked || {})[uid] ? "Locked in" : t.open ? "Your answer" : "Time's up";
    gap = "";
  }
  setText(els.place, place);
  setText(els.gap, gap);
  els.board.innerHTML = scoresHtml(playerRows(true), false);
  paintClock();
}

function renderPlayer() {
  const t = trivia();
  const stage = t.stage || "lobby";
  /* The lobby's waiting-for-host avatar never carries into a game. */
  if (stage !== "lobby") {
    if (els["p-wait"]) els["p-wait"].hidden = true;
    ["p-meta", "place", "gap"].forEach((id) => { if (els[id]) els[id].hidden = false; });
  }
  els.player.classList.remove("is-pu");
  els["p-pu"].hidden = true;
  els["p-pad"].hidden = true;
  els["p-party"].hidden = true;
  if (t.mode === "pursuit" && stage !== "lobby") {
    renderPlayerPursuit(t, stage);
    return;
  }
  if (isParty(t.mode) && stage !== "lobby" && stage !== "over") {
    renderPlayerParty(t, stage);
    return;
  }
  if (t.mode === "wedges" && stage !== "lobby") {
    renderPlayerWedges(t, stage);
    return;
  }
  els["p-cats"].hidden = true;
  paintCvote("p", t, stage);
  paintPad("p", t, stage);
  if (stage === "wager" || (t.ask === "phone" && (stage === "question" || stage === "reveal"))) {
    renderPlayerPhone(t, stage);
    return;
  }
  /* No buzzer before the game starts, between questions, or after it ends.
     A round card used to leave the big Locked circle up before question 1. */
  const between = stage === "round" || stage === "intro";
  els.buzz.hidden = stage === "lobby" || stage === "over" || between;
  const rows = buzzRows();
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  setText(els["p-meta"], stage === "question" || stage === "reveal" ? "Question " + (n + 1) + " of " + total : stage === "round" ? "Round " + (t.rnd || 1) : (t.pack || "Trivia Night"));
  const showQ = (stage === "question" || stage === "reveal") && t.q;
  els["p-question"].hidden = !showQ;
  setText(els["p-question"], showQ ? t.q : "");
  const showA = stage === "reveal" && t.answer;
  els["p-answer"].hidden = !showA;
  setText(els["p-answer"], showA ? "Answer: " + t.answer : "");
  let place = "";
  let gap = "";
  let state = "locked";
  const mine = rows.find((row) => row.pid === uid);
  const result = t.result && t.result.n === n ? t.result : null;
  const waiting = stage === "lobby";
  if (els["p-wait"]) {
    els["p-wait"].hidden = !waiting;
    if (waiting && els["p-wait-names"]) {
      const names = playerRows(false).map((row) => showName(row.name));
      els["p-wait-names"].textContent = names.length ? names.join(", ") : "Waiting for players";
    }
  }
  if (els["p-meta"]) els["p-meta"].hidden = waiting;
  if (els.place) els.place.hidden = waiting;
  if (els.gap) els.gap.hidden = waiting;
  if (waiting) {
    place = "";
    gap = "";
  } else if (stage === "intro") {
    place = "Get ready";
    gap = "The question is coming.";
  } else if (stage === "round") {
    place = t.rkind === "mini" ? "Mini-round" : t.rkind === "bluff" ? "Bluff round" : t.rkind === "ghost" ? "Ghost final" : "Round " + (t.rnd || 1);
    gap = t.rkind === "bluff" ? "Write a fake answer, then spot the truth." : t.rkind === "ghost" ? "Double points. Miss once and you're a ghost (half points). Survive for +" + SURVIVE_PTS + "." : (t.rtitle ? t.rtitle + ". " : "") + (t.mode === "answer" ? "Get ready to answer." : "Get ready to buzz.");
  } else if (stage === "over") {
    place = "Game over";
    const champ = t.wwin && room.players && room.players[t.wwin];
    gap = champ ? showName(champ.name) + " collected every wedge" : winnerLine(playerRows(true));
  } else if (stage === "reveal") {
    if (result && result.ok) {
      place = result.uid === uid ? "You got it!" : showName(result.name) + " got it";
      gap = "+" + (result.pts || 1) + (result.uid === uid ? " for you" : "");
    } else {
      place = "Answer's up";
      gap = "Next question soon.";
    }
  } else if (t.paused && !(rows.length && rows[0].pid === uid)) {
    place = "Paused";
    gap = "The host paused the game.";
  } else if ((t.out || {})[uid]) {
    place = "Missed it";
    gap = "You're out for this question.";
  } else if (rows.length) {
    if (rows[0].pid === uid) {
      place = "You're first!";
      gap = "Say your answer.";
      state = "first";
    } else {
      place = rows[0].name + " is first";
      gap = mine ? "You were #" + mine.place + " (+" + Math.round(mine.gap) + " ms)." : "Buzzers are locked.";
    }
  } else if (buzzing || lastBuzzKey === n + ":" + t.attempt && !rows.length && t.open) {
    place = "Buzzing…";
    gap = "";
  } else if (t.open) {
    place = "Buzz!";
    gap = result && result.ok === false ? showName(result.name) + " missed. Buzzers are open again." : "First buzz answers.";
    state = "open";
  } else {
    const left = timerLeft(t.timer);
    place = left === 0 ? "Time's up" : "Hold on";
    gap = "Buzzers are closed.";
  }
  setText(els.place, place);
  setText(els.gap, gap);
  els.buzz.disabled = state !== "open";
  els.buzz.classList.toggle("is-locked", state === "locked");
  els.buzz.classList.toggle("is-first", state === "first");
  setText(els.buzz, state === "first" ? "First!" : state === "open" ? "Buzz" : "Locked");
  els.board.innerHTML = scoresHtml(playerRows(true), false);
  paintClock();
}

/* Achievements for this phone: right answers, streaks, wagers, the Ghost
   final and winning. Keys keep a repaint or reload from counting twice. */
const triRun = { base: "", seen: {}, right: 0, count: 0 };
function noteAch() {
  const A = window.GNAchieve;
  if (!A || !room || !code) return;
  const t = trivia();
  const stage = t.stage || "lobby";
  const mine = !!(room.players && room.players[uid]);
  if (!mine && role !== "host") return;
  const base = code + ":" + (t.start || t.attempt || 0);
  /* Per-game tally for Flawless Quiz. Not keyed on t.attempt: that bumps every question. */
  const runKey = code + ":" + (t.start || 0);
  if (triRun.base !== runKey || stage === "lobby" || (stage === "question" && !t.n)) { triRun.base = runKey; triRun.seen = {}; triRun.right = 0; triRun.count = 0; }
  if (stage === "reveal" && t.mode !== "pursuit" && t.mode !== "wedges" && mine) {
    const r0 = (t.results || {})[uid];
    const k0 = t.step || t.n || 0;
    triRun.seen[k0] = r0 && r0.ok ? 2 : 1;
    triRun.count = Object.keys(triRun.seen).length;
    triRun.right = Object.keys(triRun.seen).filter((q) => triRun.seen[q] === 2).length;
  }
  if (stage === "reveal" && t.mode !== "pursuit" && mine) {
    const r = (t.results || {})[uid];
    const k = base + ":" + (t.step || t.n || 0);
    if (r && r.ok) A.event("trivia", "right", { key: k });
    if (r && r.s >= 3) A.event("trivia", "streak", { key: k, n: r.s });
    if (r && r.ok && t.final && r.w > 0) A.event("trivia", "bet", { key: k });
    if (r && r.b) A.event("trivia", "survive", { key: k });
  }
  if (t.mode === "pursuit" && mine) {
    const P = puState();
    if (P.streak && P.streak.u === uid && P.streak.n >= 3) A.event("trivia", "streak", { key: base + ":pu:" + P.streak.n, n: P.streak.n });
  }
  if (stage === "over") {
    const rows = playerRows(true);
    let won = false;
    let pie = false;
    if (t.mode === "pursuit") {
      const wteam = puState().wteam;
      won = mine && (wteam ? unitOf(uid) === wteam : t.wwin === uid);
      pie = won;
    } else if (t.mode === "wedges") {
      const w = wedgeWinner();
      won = !!w && w.pid === uid;
      pie = won;
    } else if (mine && rows.length > 1 && rows[0].score > 0 && !isParty(t.mode)) {
      won = rows.some((row) => row.pid === uid && row.score === rows[0].score);
    }
    A.event("trivia", "done", { key: base, host: role === "host", won: won, pie: pie });
    if (mine && triRun.count >= 10 && triRun.right === triRun.count) A.event("trivia", "perfect", { key: base });
  }
}

function render() {
  syncEarlyReveal();
  applyBrand();
  showRole();
  const tNow = trivia();
  syncTypedAnswerFields(tNow, tNow.stage || "lobby");
  puAutoAgain(tNow);
  if (tNow.stage !== "freveal") ["p-fbreak", "h-fbreak"].forEach((id) => { const box = document.getElementById(id); if (box) box.hidden = true; });
  noteAch();
  /* Classic Six renames and recolours the six categories for this game. */
  if (window.TRIVIA_USE_SET) window.TRIVIA_USE_SET((trivia().mode === "pursuit" && puState().cset === "six") || trivia().six === true ? "six" : "");
  if (iAmHost()) renderHost();
  else if (role === "player") renderPlayer();
  if (room) {
    paintTeam("h", trivia(), role === "host" ? trivia().stage || "lobby" : "");
    paintTeam("p", trivia(), role === "player" ? trivia().stage || "lobby" : "");
  }
  const inRoom = !!(room && room.players && room.players[uid]);
  els["p-reacts"].hidden = !(role === "player" && inRoom);
  els["h-reacts"].hidden = !(role === "host" && inRoom);
  const stage = trivia().stage || "lobby";
  els["claim-host"].hidden = role !== "player" || !(stage === "lobby" || !(room && room.hostId));
  /* With a host already running things, taking over is a quiet link. */
  const quiet = !!(room && room.hostId && room.players && room.players[room.hostId]) && !window.GnHost.isGone(room.players[room.hostId], serverNow());
  els["claim-host"].className = quiet ? "text-btn t-claim is-quiet" : "btn btn-ghost t-claim";
  const armed = quiet && Date.now() < claimArmed;
  const hostRow = quiet ? room.players[room.hostId] : null;
  setText(els["claim-host"], armed ? "Take over from " + showName(hostRow && hostRow.name) + "?" : quiet ? "Host instead" : "I'm hosting");
  els["claim-host"].classList.toggle("is-armed", armed);
  /* Everyone is on 0 in the lobby: the TV already lists who's in. */
  els.board.hidden = role === "player" && stage === "lobby";
  els["board-label"].hidden = els.board.hidden;
  paintGone();
}

function paintClock() {
  const t = trivia();
  const asking = t.stage === "question" || t.stage === "pcard" || ((t.stage === "fwrite" || t.stage === "fvote") && !!t.bluff);
  let left = asking ? timerLeft(t.timer) : null;
  const mine = (t.sdl || {})[uid];
  if (left !== null && typeof mine === "number" && !(t.locked || {})[uid]) left = Math.min(left, Math.max(0, mine - serverNow()));
  puClockSfx(t, left);
  const hc = els["h-clock"];
  if (hc) {
    /* Stay on screen for the whole question, including the moment answers
       close. Hiding it on that tick shoved the button up under the finger. */
    hc.hidden = role !== "host" || left === null;
    if (!hc.hidden) {
      setText(hc, formatClock(left));
      clockBar(hc, left, t);
      hc.classList.toggle("is-urgent", left <= 5000);
    }
  }
  if (role === "player") {
    els["p-clock"].hidden = left === null || !t.open;
    if (!els["p-clock"].hidden) {
      setText(els["p-clock"], formatClock(left));
      clockBar(els["p-clock"], left, t);
      els["p-clock"].classList.toggle("is-urgent", left <= 5000);
    }
    return;
  }
  if (role === "host") {
    const running = !!(t.timer && t.timer.status === "run" && left > 0);
    setText(els["fair-time"], formatClock(left === null ? fairSeconds * 1000 : left));
    els["fair-time"].classList.toggle("is-urgent", left !== null && left <= 5000);
    els["fair-go"].disabled = running || !!t.paused;
    setText(els["fair-go"], t.timer && t.timer.status === "pause" && t.timer.remainMs > 0 ? "Resume" : "Start");
    els["fair-stop"].disabled = !running;
  } else if (role === "player") {
    els["p-clock"].hidden = left === null;
    if (left !== null) {
      setText(els["p-clock"], formatClock(left));
      clockBar(els["p-clock"], left, t);
      els["p-clock"].classList.toggle("is-urgent", left <= 5000);
    }
  }
}

function startClock() {
  if (clock) return;
  clock = setInterval(() => {
    paintClock();
    hostClockTick();
    hostFlow();
  }, 200);
}
function stopClock() {
  if (clock) clearInterval(clock);
  clock = 0;
}

/* ---------- Party modes: Most likely to + Fib Hunt ----------
   Most likely to (mode "vote"): the TV shows "Who is most likely to ...?"
     and everyone votes for a player on their phone (yourself is allowed).
     Votes go to secret/{CODE}/v/{n}/{uid} and the TV only sees voted/{uid}.
     The reveal writes tally/{uid} (votes received) and results. Points are
     light: +50 to everyone who voted with the room (for whoever got the most
     votes, ties included). Getting voted earns nothing, so it stays a joke.
   Fib Hunt (mode "fib"): the TV shows a weird-but-true fact with a blank.
     Stage "fwrite": everyone writes a fake (secret/{CODE}/f/{n}/{uid}); the
       rules reject an exact match of the real answer (secret/.../real/{n}/k)
       and the host phone bounces near-misses with redo/{uid} to retry.
     Stage "fvote": the TV shows every fake plus the truth, shuffled (opts).
       Who wrote what lives in secret/{CODE}/own/{n}; the rules stop you
       voting for your own fake. Votes go to secret/{CODE}/fv/{n}/{uid}.
     Stage "freveal": ri (the truth), fauth (authors) and results. +100 for
       finding the truth, +50 to the author for every player they fooled. */
const PROMPTS_KEY = "gn-trivia-prompts";
const VOTE_PTS = 50;
const TRUTH_PTS = 100;
const FOOL_PTS = 50;
const MAX_OPTS = 12;
const FAKE_KEY = "gn-trivia-fake";
const OPT_LETTERS = "ABCDEFGHIJKL";
let partyBusy = false;
let partySending = false;
let reactGuard = 0;
let partyNote = "";
let myVote = "";
const fibChecked = {};
let fibRetry = 0;

/* A fake can land in fdone before the host's read of secret/f sees it (the
   host's own fake still in flight, or a check already running). No new room
   event may follow, so look again shortly instead of stalling. */
function retryFibSoon() {
  if (fibRetry) return;
  fibRetry = setTimeout(() => {
    fibRetry = 0;
    const t = trivia();
    if (role === "host" && t.stage === "fwrite" && t.open) partyAuto(t, t.stage);
  }, 700);
}

function isParty(mode) { return mode === "vote" || mode === "fib"; }
function partyTitle(mode) { return mode === "fib" ? "Fib Hunt" : "Most Likely To"; }
function partyName(t) { return t.bluff ? "Bluff round" : partyTitle(t.mode); }
function truthPts(t) { return t.bluff ? BLUFF_TRUTH : TRUTH_PTS; }
function foolPts(t) { return t.bluff ? BLUFF_FOOL : FOOL_PTS; }
/* Same normalizing as the rules (lowercase, drop spaces and . , - ' ! ? "). */
function fibKey(text) {
  let out = String(text || "").toLowerCase();
  [" ", ".", ",", "-", "'", "!", "?", '"'].forEach((ch) => { out = out.split(ch).join(""); });
  return out;
}
function readPrompts() {
  const list = readJson(PROMPTS_KEY, []);
  return Array.isArray(list) ? list.filter((p) => typeof p === "string" && p).map((p) => cleanPrompt(p)).filter(Boolean) : [];
}
function writePrompts(list) { writeJson(PROMPTS_KEY, list.slice(0, 100)); }
function cleanPrompt(value) {
  return cleanText(value, 120).replace(/^who('s| is)? most likely to\s*/i, "").replace(/[?.!\s]+$/, "").trim();
}
function myFake() {
  const f = readJson(FAKE_KEY, null);
  return f && f.code === code ? f : null;
}
function acceptedFake(t) {
  if (!t || !(t.fdone || {})[uid]) return null;
  if (typeof (t.redo || {})[uid] === "number") return null;
  const fake = myFake();
  return fake && fake.n === t.n ? fake : null;
}
function clearRejectedFake(t) {
  const fake = myFake();
  if (!fake || !t || fake.n !== t.n) return;
  if (typeof (t.redo || {})[uid] === "number") {
    writeJson(FAKE_KEY, null);
    return;
  }
  if (t.stage === "fvote" && !(t.fdone || {})[uid]) writeJson(FAKE_KEY, null);
}
let partyPhase = "";
function syncPartyPhase(t, stage) {
  const key = (stage || "") + ":" + (t && typeof t.n === "number" ? t.n : "");
  if (key === partyPhase) return;
  partyPhase = key;
  partyNote = "";
}
function avColor(row) {
  if (row.av >= 0 && AVATARS[row.av]) return AVATARS[row.av];
  let h = 0;
  for (let i = 0; i < row.pid.length; i += 1) h = (h * 31 + row.pid.charCodeAt(i)) % 9973;
  return AVATARS.length ? AVATARS[h % AVATARS.length] : "#888";
}
function countFlags(flags) {
  return playerRows(false).filter((row) => (flags || {})[row.pid]).length;
}
async function rootUpdate(patch) {
  if (!iAmHost()) return false;
  /* Same step guard as hostUpdate for party steps written from the root. */
  const T = "rooms/" + code + "/trivia/";
  let step = 0;
  if (Object.prototype.hasOwnProperty.call(patch, T + "stage") || Object.prototype.hasOwnProperty.call(patch, T + "n")) {
    const last = trivia().step;
    step = (typeof last === "number" ? last : 0) + 1;
    patch = Object.assign({}, patch, { [T + "step"]: step });
  }
  try {
    await update(ref(db), patch);
    return true;
  } catch (e) {
    if (step) {
      const now = await get(ref(db, T + "step")).then((snap) => snap.val()).catch(() => null);
      if (typeof now === "number" && now >= step) return false;
    }
    flowRejected();
    setError(friendlyError(e));
    return false;
  }
}

async function startParty() {
  const fib = modePref === "fib";
  const rows = playerRows(false);
  if (rows.length < 2) {
    setError("You need at least 2 players for " + partyTitle(modePref) + ".");
    return;
  }
  let items;
  if (fib) {
    const pack = allFibPacks().find((p) => p.id === packId) || allFibPacks()[0];
    items = freshOrder((pack && pack.items ? pack.items : []).map((it) => ({
      q: it.q, a: it.a, fakes: Array.isArray(it.fakes) && it.fakes.length ? it.fakes.slice(0, 3) : (Array.isArray(it.wrong) ? it.wrong.slice(0, 3) : [])
    })).filter((it) => it.q && it.a));
    if (partyCount() > 0) items = items.slice(0, partyCount());
  } else {
    const mine = readPrompts().map((p) => ({ q: p }));
    const pack = freshOrder((Array.isArray(window.TRIVIA_MLT) ? window.TRIVIA_MLT : []).map((p) => ({ q: p }))).filter(houseKeep);
    const slots = partyCount() > 0 ? Math.max(0, partyCount() - mine.length) : pack.length;
    items = shuffled(mine.concat(pack.slice(0, slots)));
    if (partyCount() > 0) items = items.slice(0, Math.max(partyCount(), mine.length));
  }
  if (!items.length) {
    setError("No prompts to play.");
    return;
  }
  const pack = fib ? (allFibPacks().find((p) => p.id === packId) || allFibPacks()[0]) : null;
  const title = (fib && pack && pack.id !== "fibs" && pack.title) ? pack.title : partyTitle(modePref);
  saveDeck({ code: code, mode: modePref, pack: title, items: items, rounds: [title], shown: null });
  await clearSecret();
  await offsetReady;
  const patch = {
    trivia: {
      mode: modePref,
      wager: false,
      stage: "round",
      rnd: 1,
      rtitle: title,
      pack: title,
      total: items.length,
      n: 0,
      attempt: (typeof trivia().attempt === "number" ? trivia().attempt : 0) + 1,
      open: false,
      pts: 1,
      due: dueIn(ROUND_CARD_MS)
    }
  };
  rows.forEach((row) => { patch["players/" + row.pid + "/score"] = 0; });
  setError("");
  await hostUpdate(patch);
}

function partyClear(t) {
  const R = "rooms/" + code + "/trivia/";
  const out = {};
  ["answer", "voted", "fdone", "fvoted", "fhit", "tally", "opts", "ri", "fauth", "redo", "results", "timer", "paused", "cat",
    "choices", "ci", "ask", "locked", "wlocked", "final", "qAt", "buzzes", "out", "result", "due"].forEach((k) => { out[R + k] = null; });
  out[R + "attempt"] = (typeof t.attempt === "number" ? t.attempt : 0) + 1;
  return out;
}

async function showPartyPrompt(deck, n) {
  const t = trivia();
  const item = deck.items[n];
  if (!item) {
    await endGame();
    return;
  }
  const R = "rooms/" + code + "/trivia/";
  const patch = partyClear(t);
  patch[R + "n"] = n;
  patch[R + "open"] = true;
  if (t.mode === "fib") {
    patch[R + "stage"] = "fwrite";
    patch[R + "q"] = cleanText(item.q, 300);
    patch["secret/" + code + "/real/" + n] = deck.custom ? { k: fibKey(item.a) || "-", c: true } : { k: fibKey(item.a) || "-" };
  } else {
    patch[R + "stage"] = "vote";
    patch[R + "q"] = cleanText("Who is most likely to " + item.q + "?", 300);
  }
  deck.shown = null;
  saveDeck(deck);
  markSeen(item.q);
  await rootUpdate(patch);
}

async function nextParty() {
  const t = trivia();
  const deck = readDeck();
  if (!deck) {
    setError("This phone lost the prompt list. Start a new game.");
    return;
  }
  const n = typeof t.n === "number" ? t.n : 0;
  if (t.stage === "round") await showPartyPrompt(deck, n);
  else if (n + 1 < deck.items.length) await showPartyPrompt(deck, n + 1);
  else await endGame();
}

async function revealVote() {
  const t = trivia();
  if (t.stage !== "vote" || partyBusy) return;
  partyBusy = true;
  try {
    const n = typeof t.n === "number" ? t.n : 0;
    const votes = (await get(ref(db, "secret/" + code + "/v/" + n))).val() || {};
    const rows = playerRows(false);
    const ids = rows.map((row) => row.pid);
    const tally = {};
    rows.forEach((row) => {
      const v = votes[row.pid];
      if (v && ids.indexOf(v.p) !== -1) tally[v.p] = (tally[v.p] || 0) + 1;
    });
    const top = Object.keys(tally).reduce((m, k) => Math.max(m, tally[k]), 0);
    await offsetReady;
    const patch = { "trivia/stage": "vreveal", "trivia/open": false, "trivia/tally": Object.keys(tally).length ? tally : null, "trivia/due": dueIn(VOTE_REVEAL_MS) };
    const results = {};
    rows.forEach((row) => {
      const v = votes[row.pid];
      if (!v || ids.indexOf(v.p) === -1) return;
      const ok = top > 0 && tally[v.p] === top;
      results[row.pid] = { ok: ok, pts: ok ? VOTE_PTS : 0, p: v.p };
      if (ok) patch["players/" + row.pid + "/score"] = row.score + VOTE_PTS;
    });
    patch["trivia/results"] = Object.keys(results).length ? results : null;
    await hostUpdate(patch);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    partyBusy = false;
  }
}

/* Fakes in: build the shuffled list (fakes + truth), pad with house fakes. */
async function openFibVote() {
  const t = trivia();
  const deck = readDeck();
  if (t.stage !== "fwrite" || !deck) return;
  if (partyBusy) {
    setTimeout(() => { if (trivia().stage === "fwrite") openFibVote(); }, 700);
    return;
  }
  partyBusy = true;
  try {
    const n = typeof t.n === "number" ? t.n : 0;
    const item = deck.items[n];
    const fakes = (await get(ref(db, "secret/" + code + "/f/" + n))).val() || {};
    const realK = fibKey(item.a);
    const groups = [];
    const kn = [];
    playerRows(false).forEach((row) => {
      const f = fakes[row.pid];
      if (!f || typeof f.t !== "string") return;
      const k = fibKey(f.t);
      const real = k === realK || typedMatches(f.t, item.a);
      if (!k || real) return;
      let g = groups.find((x) => x.k === k);
      if (!g) {
        g = { t: cleanText(f.t, 40), k: k, a: [] };
        groups.push(g);
      }
      g.a.push(row.pid);
    });
    (item.fakes || []).forEach((h) => {
      if (groups.length >= 3) return;
      const k = fibKey(h);
      if (k === realK || groups.some((g) => g.k === k)) return;
      groups.push({ t: h, k: k, a: [] });
    });
    const opts = shuffled(groups.slice(0, MAX_OPTS - 1).concat([{ t: item.a, k: realK, a: [], r: true }]));
    const ri = opts.findIndex((o) => o.r);
    const R = "rooms/" + code + "/trivia/";
    const own = {};
    const list = {};
    opts.forEach((o, i) => {
      list[i] = cleanText(o.t, 60);
      if (o.a.length) {
        own[i] = {};
        o.a.forEach((pid) => { own[i][pid] = true; });
      }
    });
    deck.shown = { n: n, opts: opts.map((o) => ({ t: o.t, a: o.a, r: !!o.r })), ri: ri, kn: kn };
    saveDeck(deck);
    const patch = {};
    patch["secret/" + code + "/real/" + n] = deck.custom ? { k: realK || "-", i: ri, c: true } : { k: realK || "-", i: ri };
    kn.forEach((pid) => { patch[R + "kn/" + pid] = true; });
    patch["secret/" + code + "/own/" + n] = Object.keys(own).length ? own : null;
    patch[R + "opts"] = list;
    patch[R + "stage"] = "fvote";
    patch[R + "open"] = true;
    patch[R + "redo"] = null;
    patch[R + "attempt"] = (typeof t.attempt === "number" ? t.attempt : 0) + 1;
    patch[R + "due"] = t.bluff ? dueIn(FVOTE_MS) : null;
    patch[R + "timer"] = t.bluff ? runTimer(FVOTE_MS) : null;
    await rootUpdate(patch);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    partyBusy = false;
  }
}

async function revealFib() {
  const t = trivia();
  const deck = readDeck();
  const n = typeof t.n === "number" ? t.n : 0;
  const shown = deck && deck.shown && deck.shown.n === n ? deck.shown : null;
  if (t.stage !== "fvote" || !shown || partyBusy) return;
  partyBusy = true;
  try {
    const votes = (await get(ref(db, "secret/" + code + "/fv/" + n))).val() || {};
    const rows = playerRows(false);
    const gain = {};
    const picks = {};
    const kn = shown.kn || [];
    rows.forEach((row) => {
      const v = votes[row.pid];
      const o = v && typeof v.o === "number" ? shown.opts[v.o] : null;
      if (kn.indexOf(row.pid) !== -1) { gain[row.pid] = (gain[row.pid] || 0) + truthPts(t); return; }
      if (!o || o.a.indexOf(row.pid) !== -1) return;
      picks[row.pid] = v.o;
      if (o.r) gain[row.pid] = (gain[row.pid] || 0) + truthPts(t);
      else o.a.forEach((pid) => { gain[pid] = (gain[pid] || 0) + foolPts(t); });
    });
    const patch = {
      "trivia/stage": "freveal",
      "trivia/open": false,
      "trivia/ri": shown.ri,
      "trivia/answer": cleanText(deck.items[n].a, 200) || "-",
      /* Fib Hunt waits for Next so the breakdown can be read; Bluff rounds keep their timer. */
      "trivia/due": t.bluff ? dueIn(VOTE_REVEAL_MS) : null,
      "trivia/timer": null
    };
    const fauth = {};
    shown.opts.forEach((o, i) => {
      if (!o.a.length) return;
      fauth[i] = {};
      o.a.forEach((pid) => { fauth[i][pid] = true; });
    });
    patch["trivia/fauth"] = Object.keys(fauth).length ? fauth : null;
    const results = {};
    rows.forEach((row) => {
      if ((t.fhit || {})[row.pid]) {
        const hitGain = truthPts(t) + (gain[row.pid] || 0);
        results[row.pid] = { ok: true, pts: truthPts(t), hit: true };
        patch["players/" + row.pid + "/score"] = row.score + hitGain;
        return;
      }
      const g = gain[row.pid] || 0;
      const has = typeof picks[row.pid] === "number";
      if (!has && !g) return;
      const res = { ok: kn.indexOf(row.pid) !== -1 || (has && !!shown.opts[picks[row.pid]].r), pts: g };
      if (has) res.p = picks[row.pid];
      results[row.pid] = res;
      if (g) patch["players/" + row.pid + "/score"] = row.score + g;
    });
    patch["trivia/results"] = Object.keys(results).length ? results : null;
    await hostUpdate(patch);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    partyBusy = false;
  }
}

function partyReveal() {
  const stage = trivia().stage;
  if (stage === "vote") revealVote();
  else if (stage === "fwrite") openFibVote();
  else if (stage === "fvote") revealFib();
}

/* Host phone: if a fake matches the real answer, bounce it so the player
   writes a bluff. Move on to voting once every remaining fake is in. */
async function fibCheck() {
  const t = trivia();
  const deck = readDeck();
  if (t.stage !== "fwrite" || !deck) return;
  if (partyBusy) {
    retryFibSoon();
    return;
  }
  const n = typeof t.n === "number" ? t.n : 0;
  const item = deck.items[n];
  if (!item) return;
  const done = Object.keys(t.fdone || {}).filter((pid) => !fibChecked[code + ":" + n + ":" + pid + ":" + t.attempt]);
  if (!done.length) return;
  partyBusy = true;
  try {
    const fakes = (await get(ref(db, "secret/" + code + "/f/" + n))).val() || {};
    const patch = {};
    done.forEach((pid) => {
      const f = fakes[pid];
      if (!f || typeof f.t !== "string") {
        retryFibSoon();
        return;
      }
      fibChecked[code + ":" + n + ":" + pid + ":" + t.attempt] = true;
      if (fibKey(f.t) === fibKey(item.a) || typedMatches(f.t, item.a)) {
        patch["secret/" + code + "/f/" + n + "/" + pid] = null;
        patch["rooms/" + code + "/trivia/fdone/" + pid] = null;
        patch["rooms/" + code + "/trivia/redo/" + pid] = n;
        /* Bounced: the player's next fake must be checked again, or it
           sits unchecked with redo set and the player looks stuck. */
        delete fibChecked[code + ":" + n + ":" + pid + ":" + t.attempt];
      } else if (typeof (t.redo || {})[pid] === "number") {
        patch["rooms/" + code + "/trivia/redo/" + pid] = null;
      }
    });
    if (Object.keys(patch).length) await update(ref(db), patch);
  } catch (e) {
    setError(friendlyError(e));
  } finally {
    partyBusy = false;
  }
}

function partyAuto(t, stage) {
  const rows = liveRows();
  if (!rows.length) return;
  if ((stage === "vote" || stage === "fvote") && t.open) {
    const flags = stage === "vote" ? t.voted : t.fvoted;
    if (rows.every((row) => (flags || {})[row.pid] || (stage === "fvote" && (t.kn || {})[row.pid]))) {
      const key = stage + ":" + t.n + ":" + t.attempt;
      if (autoKey !== key) {
        autoKey = key;
        hostUpdate({ "trivia/open": false });
      }
    }
  }
  if (stage === "fwrite" && t.open) {
    fibCheck().then(() => {
      const now = trivia();
      if (now.stage !== "fwrite" || now.n !== t.n) return;
      const all = liveRows();
      const checked = (row) => fibChecked[code + ":" + now.n + ":" + row.pid + ":" + now.attempt];
      if (all.length && all.every((row) => (now.fdone || {})[row.pid] && checked(row)) && !Object.keys(now.redo || {}).length) {
        const key = "fakes:" + now.n + ":" + now.attempt;
        if (autoKey !== key) {
          autoKey = key;
          setTimeout(() => {
            const later = trivia();
            if (later.stage === "fwrite" && later.n === now.n && liveRows().every((row) => (later.fdone || {})[row.pid])) openFibVote();
          }, 900);
        }
      }
    });
  }
}

/* ---------- Party modes: phones ---------- */

async function submitFake(text) {
  const t = trivia();
  syncUid();
  const n = typeof t.n === "number" ? t.n : 0;
  const clean = cleanText(text, 40);
  const k = fibKey(clean);
  if (!clean || !k) {
    partyNote = "Write a fake answer first.";
    const form = els[(role === "host" ? "h" : "p") + "-fib"];
    if (form) {
      form.classList.remove("is-shake");
      void form.offsetWidth;
      form.classList.add("is-shake");
    }
    render();
    return;
  }
  const deck = readDeck();
  const item = deck && deck.items ? deck.items[n] : null;
  if (item && item.a && (k === fibKey(item.a) || typedMatches(clean, item.a))) {
    partyNote = "That's the real answer — write a fake!";
    render();
    return;
  }
  const bounced = typeof (t.redo || {})[uid] === "number";
  if (partySending || t.stage !== "fwrite" || !t.open || ((t.fdone || {})[uid] && !bounced)) return;
  partySending = true;
  partyNote = "";
  render();
  try {
    await update(ref(db), {
      ["secret/" + code + "/f/" + n + "/" + uid]: { t: clean, k: k, at: serverTimestamp() },
      ["rooms/" + code + "/trivia/fdone/" + uid]: true
    });
    writeJson(FAKE_KEY, { code: code, n: n, k: k, t: clean });
    buzzFeedback();
  } catch (e) {
    const now = trivia();
    partyNote = now.stage === "fwrite" && now.open && now.n === n
      ? "That's the real answer — write a fake!"
      : "Too late, the fakes are in.";
  } finally {
    partySending = false;
    render();
  }
}

async function submitPartyVote(kind, value) {
  const t = trivia();
  syncUid();
  const n = typeof t.n === "number" ? t.n : 0;
  const flag = kind === "v" ? "voted" : "fvoted";
  if (partySending || !t.open || (t[flag] || {})[uid]) return;
  if (kind === "v" && t.stage !== "vote") return;
  if (kind === "fv" && t.stage !== "fvote") return;
  partySending = true;
  myVote = kind + ":" + n + ":" + value;
  partyNote = "";
  render();
  try {
    await update(ref(db), {
      ["secret/" + code + "/" + kind + "/" + n + "/" + uid]: kind === "v" ? { p: value, at: serverTimestamp() } : { o: value, at: serverTimestamp() },
      ["rooms/" + code + "/trivia/" + flag + "/" + uid]: true
    });
    buzzFeedback();
  } catch (e) {
    myVote = "";
    partyNote = kind === "fv" ? "You can't vote for your own fake. Pick another." : "Couldn't send that vote. Voting may be closed.";
  } finally {
    partySending = false;
    render();
  }
}

function myVoteValue(kind, t) {
  const parts = myVote.split(":");
  if (parts[0] !== kind || Number(parts[1]) !== t.n) return null;
  return parts.slice(2).join(":");
}

function voteButtonsHtml(t) {
  const mine = myVoteValue("v", t);
  return playerRows(false).map((row) => '<button type="button" class="t-choice t-vote' + (mine === row.pid ? " is-picked" : "") + '" data-vote="' + esc(row.pid) + '">' +
    '<span class="t-choice-letter" style="background:' + avColor(row) + '">' + esc(row.name.charAt(0).toUpperCase()) + "</span>" +
    esc(row.name) + (row.pid === uid ? " <small>(you)</small>" : "") + "</button>").join("");
}

function optsList(t) {
  const out = [];
  const opts = t.opts || {};
  for (let i = 0; i < MAX_OPTS; i += 1) {
    const text = opts[i];
    if (typeof text === "string") out.push({ i: i, t: text });
  }
  return out;
}

function fibButtonsHtml(t) {
  const fake = acceptedFake(t);
  const ownK = fake ? fake.k : "";
  const mine = myVoteValue("fv", t);
  const deck = readDeck();
  const item = deck && deck.items && typeof t.n === "number" ? deck.items[t.n] : null;
  return optsList(t).map((o) => {
    const truth = !!(item && item.a && (fibKey(o.t) === fibKey(item.a) || typedMatches(o.t, item.a)));
    const own = !!(ownK && !truth && (fibKey(o.t) === ownK || (fake && typedMatches(o.t, fake.t))));
    return '<button type="button" class="t-choice' + (own ? " is-own" : "") + (mine === String(o.i) ? " is-picked" : "") + '" data-opt="' + o.i + '"' + (own ? " disabled" : "") + ">" +
      '<span class="t-choice-letter">' + OPT_LETTERS[o.i] + "</span>" + esc(o.t) + (own ? " <small>(your fake)</small>" : "") + "</button>";
  }).join("");
}

function paintPartyPad(prefix, t, stage) {
  const pad = els[prefix + "-party"];
  const inGame = !!(room && room.players && room.players[uid]);
  const list = els[prefix + "-vote"];
  const form = els[prefix + "-fib"];
  const note = els[prefix + "-party-note"];
  const active = inGame && (stage === "vote" || stage === "fwrite" || stage === "fvote");
  pad.hidden = !active;
  list.hidden = true;
  form.hidden = true;
  syncPartyPhase(t, stage);
  if (stage === "fwrite" || stage === "fvote") clearRejectedFake(t);
  if (!active) {
    setText(note, "");
    const state = document.getElementById(prefix + "-party-state");
    if (state) state.hidden = true;
    return;
  }
  let html = "";
  let msg = partyNote || "";
  let mark = "";
  if (stage === "vote") {
    if ((t.voted || {})[uid] || (partySending && myVoteValue("v", t) !== null)) {
      mark = partySending ? "pending" : "in";
    } else if (t.open) {
      html = voteButtonsHtml(t);
    } else {
      mark = "in";
    }
  } else if ((stage === "fwrite" || stage === "fvote") && (t.kn || {})[uid]) {
    html = '<div class="k-nailed" role="img" aria-label="Got it">\u2B50</div>';
  } else if (stage === "fwrite") {
    const bounced = typeof (t.redo || {})[uid] === "number";
    if ((t.fhit || {})[uid] && !bounced) {
      mark = "ready";
    } else if ((t.fdone || {})[uid] && !bounced) {
      mark = "in";
    } else if (t.open) {
      form.hidden = false;
      if (bounced && !partyNote) partyNote = "That's the real answer — write a fake!";
      if (partySending) mark = "pending";
    }
  } else if (stage === "fvote") {
    if ((t.fhit || {})[uid]) {
      mark = "ready";
    } else if ((t.fvoted || {})[uid] || (partySending && myVoteValue("fv", t) !== null)) {
      mark = partySending ? "pending" : "in";
    } else if (t.open) {
      html = fibButtonsHtml(t);
    }
  }
  const state = document.getElementById(prefix + "-party-state");
  if (state) {
    /* Sent: your fake (or pick) sits in a chip under the mark while others finish. */
    const fake = myFake();
    const sentText = stage === "fwrite" && fake && fake.n === t.n && mark === "in" ? fake.t : "";
    state.setAttribute("data-pts", "");
    state.setAttribute("data-sent", sentText);
    state.hidden = !mark;
    state.classList.toggle("is-pending", mark === "pending");
    state.classList.toggle("is-ready", mark === "ready");
    state.classList.toggle("is-in", mark === "in");
    state.classList.toggle("is-sparkle", mark === "ready");
  }
  if (mark === "in" && stage === "fwrite") msg = "Waiting for others...";
  else if (mark) msg = "";
  if (html) {
    if (list.getAttribute("data-html") !== html) {
      list.innerHTML = html;
      list.setAttribute("data-html", html);
    }
    list.hidden = false;
  }
  setText(note, msg);
}

function partyResultLine(t, stage) {
  const r = (t.results || {})[uid];
  if (stage === "vreveal") {
    const tally = t.tally || {};
    const top = Object.keys(tally).reduce((m, k) => Math.max(m, tally[k]), 0);
    const winners = playerRows(false).filter((row) => top > 0 && tally[row.pid] === top);
    const place = !winners.length ? "No votes" : winners.length > 1 ? "It's a tie!" : (winners[0].pid === uid ? "It's you!" : winners[0].name + "!");
    const gap = r && r.ok ? "+" + r.pts + " for voting with the room." : r ? "The room didn't agree with you." : "You didn't vote this time.";
    return { place: place, gap: gap };
  }
  const fooled = Object.keys(t.results || {}).filter((pid) => {
    const x = t.results[pid];
    return typeof x.p === "number" && ((t.fauth || {})[x.p] || {})[uid];
  }).length;
  let place = r && r.hit ? "You found it!" : r && r.ok ? "You found it!" : r && typeof r.p === "number" ? "Fooled!" : "No vote";
  let gap = "";
  if (r && typeof r.p === "number" && !r.ok) {
    const authors = Object.keys((t.fauth || {})[r.p] || {}).map((pid) => showName(room.players[pid] && room.players[pid].name));
    gap = authors.length ? "You fell for " + authors.join(" & ") + "'s fake." : "That was a house fake.";
  }
  if (fooled) gap = (gap ? gap + " " : "") + "You fooled " + fooled + (fooled === 1 ? " player" : " players") + ".";
  if (r && r.pts) gap = (gap ? gap + " " : "") + "+" + r.pts + " points.";
  if (!gap) gap = "";
  return { place: place, gap: gap };
}

/* Fib reveal on the phones: each answer with who wrote it and who picked it. */
function fibBreakdownHtml(t) {
  const opts = optsList(t);
  const res = t.results || {};
  const fauth = t.fauth || {};
  const players = (room && room.players) || {};
  const chip = (pid, cls) => {
    const p = players[pid] || {};
    const row = { pid: pid, av: typeof p.av === "number" ? p.av : -1 };
    const ico = validIcon(p.icon) ? p.icon : showName(p.name).charAt(0).toUpperCase();
    return '<span class="t-fb-chip' + (cls || "") + (pid === uid ? " is-me" : "") + '" style="background:' + avColor(row) + '" title="' + esc(showName(p.name)) + '">' + esc(ico) + "</span>";
  };
  const rows = opts.map((o) => {
    const truth = o.i === t.ri;
    const voters = Object.keys(res).filter((pid) => res[pid] && res[pid].p === o.i && !res[pid].hit);
    if (truth) Object.keys(res).forEach((pid) => { if (res[pid] && res[pid].hit && voters.indexOf(pid) === -1) voters.push(pid); });
    const authors = Object.keys(fauth[o.i] || {});
    return { o: o, truth: truth, voters: voters, authors: authors };
  }).filter((x) => x.truth || x.voters.length || x.authors.length);
  rows.sort((a, b) => (b.truth ? 1 : 0) - (a.truth ? 1 : 0) || b.voters.length - a.voters.length);
  return rows.map((x) => '<div class="t-fb-row' + (x.truth ? " is-truth" : "") + '">' +
    '<span class="t-fb-letter">' + (x.truth ? "\u2713" : OPT_LETTERS[x.o.i]) + "</span>" +
    '<span class="t-fb-text">' + esc(x.o.t) + (x.authors.length ? '<span class="t-fb-by">' + x.authors.map((pid) => chip(pid, " is-by")).join("") + "</span>" : "") + "</span>" +
    '<span class="t-fb-votes">' + x.voters.map((pid) => chip(pid)).join("") + "</span></div>").join("");
}
function paintFibBreakdown(prefix, t, stage) {
  const anchor = els[prefix + "-answer"];
  let box = document.getElementById(prefix + "-fbreak");
  if (!box && anchor) {
    box = document.createElement("div");
    box.id = prefix + "-fbreak";
    box.className = "t-fbreak";
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
  }
  if (!box) return;
  const show = t.mode === "fib" || t.bluff ? stage === "freveal" && typeof t.ri === "number" : false;
  box.hidden = !show;
  const html = show ? fibBreakdownHtml(t) : "";
  if (box.getAttribute("data-html") !== html) {
    box.innerHTML = html;
    box.setAttribute("data-html", html);
  }
}

function renderPlayerParty(t, stage) {
  els.buzz.hidden = true;
  els["p-pad"].hidden = true;
  els["p-cats"].hidden = true;
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  setText(els["p-meta"], partyName(t) + (stage === "round" || t.bluff ? "" : " · " + (n + 1) + " of " + total));
  const showQ = stage !== "round" && t.q;
  els["p-question"].hidden = !showQ;
  setText(els["p-question"], showQ ? t.q : "");
  const showA = stage === "freveal" && t.answer;
  els["p-answer"].hidden = !showA;
  setText(els["p-answer"], showA ? "The truth: " + t.answer : "");
  let place = "";
  let gap = "";
  if (stage === "round") {
    place = partyName(t);
    gap = "";
  } else if (stage === "vreveal" || stage === "freveal") {
    const line = partyResultLine(t, stage);
    place = line.place;
    gap = line.gap;
  } else if (stage === "vote") {
    place = (t.voted || {})[uid] ? "" : t.open ? "Your vote" : "";
  } else if (stage === "fwrite") {
    place = "";
  } else if (stage === "fvote") {
    place = (t.fhit || {})[uid] || (t.fvoted || {})[uid] ? "" : t.open ? "Spot the truth" : "";
  }
  setText(els.place, place);
  setText(els.gap, gap);
  paintPartyPad("p", t, stage);
  paintFibBreakdown("p", t, stage);
  els.board.innerHTML = scoresHtml(playerRows(true), false);
}

function renderHostParty(t, stage) {
  ["h-cats", "h-order", "fair", "judge", "h-buzz", "h-me", "h-pad", "h-results", "wager-toggle"].forEach((id) => { if (els[id]) els[id].hidden = true; else $(id).hidden = true; });
  const n = typeof t.n === "number" ? t.n : 0;
  const total = typeof t.total === "number" ? t.total : 0;
  const title = partyName(t);
  setText(els["q-meta"], title + (stage === "round" || t.bluff ? "" : " · " + (n + 1) + " of " + total));
  setText(els["h-question"], stage === "round" ? title : (t.q || ""));
  const answerEl = els["h-answer"];
  if (t.mode === "fib" && stage === "fvote") {
    setText(answerEl, "Spot the truth");
    answerEl.classList.remove("is-hidden-note");
    answerEl.classList.add("is-spot");
    answerEl.hidden = false;
  } else if (t.mode === "fib" && stage === "fwrite") {
    setText(answerEl, "");
    answerEl.classList.remove("is-spot");
    answerEl.hidden = true;
  } else if (stage === "freveal" && t.answer) {
    answerEl.classList.remove("is-spot");
    setText(answerEl, "The truth: " + t.answer);
    answerEl.classList.remove("is-hidden-note");
    answerEl.hidden = false;
  } else {
    setText(answerEl, "");
    answerEl.hidden = true;
  }
  const all = playerRows(false).length;
  const counts = stage === "vote" ? ["Voted", countFlags(t.voted)] : stage === "fwrite" ? ["Fakes in", countFlags(t.fdone)] : stage === "fvote" ? ["Votes in", countFlags(t.fvoted)] : null;
  els["first-kicker"].hidden = !counts;
  els["h-first"].hidden = !counts;
  if (counts) {
    setText(els["first-kicker"], counts[0]);
    setText(els["h-first"], counts[1] + " of " + all);
    els["h-first"].classList.toggle("is-empty", !counts[1]);
  }
  const active = stage === "vote" || stage === "fwrite" || stage === "fvote";
  const between = stage === "round" || stage === "vreveal" || stage === "freveal";
  els.remote.hidden = !(active || between);
  els.pause.hidden = !between;
  setText(els.pause, t.paused ? "Resume" : "Pause");
  els.skip.hidden = !active;
  if (!active) els["skip-confirm"].hidden = true;
  setText(els.skip, "Skip prompt");
  els.skip.setAttribute("aria-label", "Skip prompt");
  setText(els["skip-ask"], "Skip this prompt?");
  paintPartyPad("h", t, stage);
  paintFibBreakdown("h", t, stage);
  els["h-scores"].innerHTML = scoresHtml(playerRows(true), false);
  paintForward(t, stage);
  paintFolds(t, stage);
}

function renderPrompts() {
  const list = readPrompts();
  els["prompt-list"].innerHTML = list.length ? list.map((p, i) =>
    '<li class="score t-custom-item"><span class="t-custom-copy"><span class="t-custom-q">Who is most likely to ' + esc(p) + '?</span></span>' +
    '<button type="button" class="text-btn t-del" data-pdel="' + i + '" aria-label="Delete prompt ' + (i + 1) + '">Delete</button></li>'
  ).join("") : '<li class="score"><span class="who">No prompts yet.</span></li>';
}

function bindParty() {
  ["p", "h"].forEach((prefix) => {
    els[prefix + "-vote"].addEventListener("click", (event) => {
      const v = event.target.closest("[data-vote]");
      const o = event.target.closest("[data-opt]");
      if (v) submitPartyVote("v", v.getAttribute("data-vote"));
      else if (o && !o.disabled) submitPartyVote("fv", Number(o.getAttribute("data-opt")));
    });
    els[prefix + "-fib"].addEventListener("submit", (event) => {
      event.preventDefault();
      submitFake(els[prefix + "-fib-input"].value);
    });
    els[prefix + "-fib-input"].addEventListener("input", () => { if (partyNote) { partyNote = ""; render(); } });
  });
  els["edit-prompts"].addEventListener("click", () => {
    openSettings(false);
    els.setup.hidden = true;
    els.prompts.hidden = false;
    renderPrompts();
    els["prompt-text"].focus();
  });
  els["prompts-done"].addEventListener("click", () => {
    openSettings(false);
    els.prompts.hidden = true;
    els.setup.hidden = false;
    renderSetupControls();
    render();
  });
  els["prompt-form"].addEventListener("submit", (event) => {
    event.preventDefault();
    const p = cleanPrompt(els["prompt-text"].value);
    if (!p) {
      setError("Finish the sentence: Who is most likely to …");
      return;
    }
    setError("");
    const list = readPrompts();
    list.push(p);
    writePrompts(list);
    els["prompt-form"].reset();
    renderPrompts();
    els["prompt-text"].focus();
  });
  els["prompt-list"].addEventListener("click", (event) => {
    const del = event.target.closest("[data-pdel]");
    if (!del) return;
    const list = readPrompts();
    list.splice(Number(del.getAttribute("data-pdel")), 1);
    writePrompts(list);
    renderPrompts();
  });
}

/* ---------- Category mix: lobby vote, auto-mixed deck, wedges ---------- */

/* Categories the room picked in the lobby: votes per category from players
   still in the room. */
function cvoteTally(t) {
  const out = {};
  CAT_IDS.forEach((id) => { out[id] = 0; });
  const votes = t.cvote || {};
  const players = (room && room.players) || {};
  Object.keys(votes).forEach((pid) => {
    if (!players[pid]) return;
    CAT_IDS.forEach((id) => { if (votes[pid] && votes[pid][id] === true) out[id] += 1; });
  });
  return out;
}

function randInt(max) {
  const r = new Uint32Array(1);
  crypto.getRandomValues(r);
  return max > 0 ? r[0] % max : 0;
}

/* Deal the game: picked categories weigh more (1 + 3 per vote), every
   category in the pool can still turn up. Then cut it into short mixed runs
   with a themed mini-round after each, rotating through the room's favorites. */
function buildMixDeck(pool, count, tally) {
  const byCat = {};
  CAT_IDS.forEach((id) => { byCat[id] = []; });
  pool.forEach((item) => { (byCat[CAT_IDS.indexOf(item.cat) !== -1 ? item.cat : "wild"]).push(item); });
  CAT_IDS.forEach((id) => { byCat[id] = diffOrder(byCat[id], diffPref); });
  const total = Math.min(count > 0 ? count : pool.length, pool.length);
  const weight = (id) => 1 + 3 * (tally[id] || 0);
  const alloc = {};
  CAT_IDS.forEach((id) => { alloc[id] = []; });
  /* Balance: a favourite can lead, but no category takes over the night
     (then the mixed runs never need the same category twice in a row). */
  const cap = Math.max(MINI_SIZE + 1, Math.ceil(total * 0.35));
  for (let i = 0; i < total; i += 1) {
    let open = CAT_IDS.filter((id) => byCat[id].length && alloc[id].length < cap);
    if (!open.length) open = CAT_IDS.filter((id) => byCat[id].length);
    if (!open.length) break;
    const sum = open.reduce((acc, id) => acc + weight(id), 0);
    let roll = randInt(sum * 1000) / 1000;
    let pick = open[open.length - 1];
    for (const id of open) {
      if (roll < weight(id)) { pick = id; break; }
      roll -= weight(id);
    }
    alloc[pick].push(byCat[pick].shift());
  }
  const dealt = CAT_IDS.reduce((acc, id) => acc + alloc[id].length, 0);
  /* Mini-rounds: one per MIX_RUN + MINI_SIZE questions, favorites first. */
  const favs = CAT_IDS.slice().sort((a, b) => (weight(b) - weight(a)) || (alloc[b].length - alloc[a].length));
  const minis = [];
  let want = Math.floor(dealt / (MIX_RUN + MINI_SIZE));
  let at = 0;
  let guard = 0;
  while (want > 0 && guard < favs.length * 3) {
    const id = favs[at % favs.length];
    at += 1;
    guard += 1;
    if (alloc[id].length >= MINI_SIZE + 1 || (alloc[id].length >= MINI_SIZE && tally[id])) {
      minis.push({ cat: id, list: alloc[id].splice(0, MINI_SIZE) });
      want -= 1;
      guard = 0;
    }
  }
  /* Mixed runs: never the same category twice in a row when avoidable. */
  const mixed = [];
  let prev = "";
  for (;;) {
    const open = CAT_IDS.filter((id) => alloc[id].length);
    if (!open.length) break;
    open.sort((a, b) => (alloc[b].length - alloc[a].length) || (randInt(3) - 1));
    const pick = open.find((id) => id !== prev) || open[0];
    mixed.push(alloc[pick].shift());
    prev = pick;
  }
  const items = [];
  const rounds = [];
  const kinds = [];
  const rcats = [];
  const cards = [];
  const rnums = [];
  const runs = minis.length + 1;
  const runLen = Math.max(1, Math.ceil(mixed.length / runs));
  let m = 0;
  let mini = 0;
  for (let k = 0; k < runs; k += 1) {
    const chunk = mixed.slice(m, m + runLen);
    m += chunk.length;
    if (chunk.length || k === 0) {
      const r = rounds.length;
      rounds.push("Category mix");
      kinds.push("mix");
      rcats.push(null);
      cards.push(r === 0);
      rnums.push(1);
      chunk.forEach((item) => items.push(Object.assign({}, item, { r: r })));
    }
    if (k < minis.length) {
      const r = rounds.length;
      mini += 1;
      rounds.push((catInfo(minis[k].cat) || { name: "General" }).name + " round");
      kinds.push("mini");
      rcats.push(minis[k].cat);
      cards.push(true);
      rnums.push(mini);
      minis[k].list.forEach((item) => items.push(Object.assign({}, item, { r: r })));
    }
  }
  while (m < mixed.length) items.push(Object.assign({}, mixed[m++], { r: rounds.length - 1 }));
  /* An empty opening run (tiny games) would leave round 0 cardless items. */
  if (items.length && items[0].r !== 0) cards[items[0].r] = true;
  return { items: items, rounds: rounds, kinds: kinds, rcats: rcats, cards: cards, rnums: rnums };
}

async function startMix() {
  const rows = playerRows(false);
  if (!rows.length) {
    setError("Wait for at least one player to join.");
    return;
  }
  const t = trivia();
  const tally = cvoteTally(t);
  const pack = findPack(MIX_ID);
  const raw = buildMixDeck(pack.items, countPref, tally);
  if (!raw.items.length) {
    setError("No questions to mix.");
    return;
  }
  await offsetReady;
  const built = addTwists(raw, pack.title);
  const cats = {};
  built.items.forEach((item) => { if (!item.kind && CAT_IDS.indexOf(item.cat) !== -1) cats[item.cat] = true; });
  const deck = { code: code, pack: pack.title, mix: true, items: built.items, rounds: built.rounds, kinds: built.kinds, rcats: built.rcats, cards: built.cards, rnums: built.rnums, ghostFrom: built.ghostFrom, streaks: {}, wlog: {} };
  saveDeck(deck);
  await clearSecret();
  const picked = CAT_IDS.filter((id) => tally[id] > 0).sort((a, b) => tally[b] - tally[a]).map((id) => catInfo(id).name);
  const patch = {
    trivia: Object.assign(quizTrivia(), {
      mix: true,
      cats: cats,
      wedgewin: false,
      stage: "round",
      rnd: 1,
      rkind: "mix",
      rtitle: cleanText(picked.length ? picked.slice(0, 3).join(" · ") : "Category mix", 40),
      pack: pack.title,
      total: built.items.length
    })
  };
  rows.forEach((row) => { patch["players/" + row.pid + "/score"] = 0; });
  setError("");
  await hostUpdate(patch);
}

function inPlay() {
  const cats = trivia().cats || {};
  return CAT_IDS.filter((id) => cats[id] === true);
}

/* A player's first right answer in a category earns its wedge. */
function addWedge(patch, pid, cat, n) {
  const t = trivia();
  if (!t.mix || !(t.cats || {})[cat]) return;
  if (((t.wedges || {})[pid] || {})[cat] === true) return;
  patch["trivia/wedges/" + pid + "/" + cat] = true;
  const deck = readDeck();
  if (deck) {
    deck.wlog = deck.wlog || {};
    const list = deck.wlog[n] || [];
    if (list.indexOf(pid) === -1) list.push(pid);
    deck.wlog[n] = list;
    saveDeck(deck);
  }
}

/* Host flipped a right call to wrong: take back a wedge earned on it. */
function dropWedge(patch, pid, cat, n) {
  const t = trivia();
  const deck = readDeck();
  if (!t.mix || !deck || !deck.wlog || !(deck.wlog[n] || []).includes(pid)) return;
  patch["trivia/wedges/" + pid + "/" + cat] = null;
  deck.wlog[n] = deck.wlog[n].filter((x) => x !== pid);
  saveDeck(deck);
}

function mixWinner() {
  const t = trivia();
  if (!t.mix || !t.wedgewin || t.stage !== "reveal") return null;
  const cats = inPlay();
  if (!cats.length) return null;
  return playerRows(true).find((row) => cats.every((id) => ((t.wedges || {})[row.pid] || {})[id] === true)) || null;
}

function myPicks(t) {
  const mine = (t.cvote || {})[uid] || {};
  return CAT_IDS.filter((id) => mine[id] === true);
}

function paintCvote(prefix, t, stage) {
  const box = els[prefix + "-cvote"];
  const on = stage === "lobby" && !!t.mix && !!(room && room.players && room.players[uid]);
  box.hidden = !on;
  if (!on) return;
  const picks = myPicks(t);
  const tally = cvoteTally(t);
  const full = picks.length >= MAX_PICKS;
  const html = '<p class="t-cvote-head">Your categories <small>' + picks.length + " of " + MAX_PICKS + " picked</small></p>" +
    '<div class="t-cvote-list">' + CATS.map((c) => {
      const mine = picks.indexOf(c.id) !== -1;
      return '<button type="button" class="t-cat t-cv' + (mine ? " is-picked" : "") + '" data-cv="' + c.id + '" aria-pressed="' + mine + '"' +
        (!mine && full ? " disabled" : "") + ' style="--c:' + c.color + ";--ci:" + c.ink + '"><span>' + esc(c.name) + "</span>" +
        "<small>" + (tally[c.id] ? tally[c.id] + (tally[c.id] === 1 ? " vote" : " votes") : "&nbsp;") + "</small></button>";
    }).join("") + "</div>";
  if (box.getAttribute("data-html") !== html) {
    box.innerHTML = html;
    box.setAttribute("data-html", html);
  }
}

/* Pursuit teams: in the lobby everyone taps a team (or leaves it to the
   host, who fills the teams evenly at the start). */
function lobbyTeams(t) {
  const n = t.mode === "pursuit" && t.pursuit && [2, 3, 4].indexOf(t.pursuit.teams) !== -1 ? t.pursuit.teams : 0;
  return n && PB ? PB.TEAMS.slice(0, n) : [];
}
function paintTeam(prefix, t, stage) {
  const box = els[prefix + "-team"];
  const list = stage === "lobby" ? lobbyTeams(t) : [];
  const on = list.length > 0 && !!(room && room.players && room.players[uid]);
  box.hidden = !on;
  if (!on) return;
  const mine = room.players[uid].team || "";
  const count = {};
  Object.keys(room.players).forEach((pid) => { const k = room.players[pid].team; count[k] = (count[k] || 0) + 1; });
  const html = '<p class="t-cvote-head">Your team <small>' + (list.some((tm) => tm.key === mine) ? "tap another to switch" : "or the host fills them in") + "</small></p>" +
    '<div class="t-team-list">' + list.map((tm) => {
      const me = tm.key === mine;
      return '<button type="button" class="t-teambtn' + (me ? " is-picked" : "") + '" data-team="' + tm.key + '" aria-pressed="' + me + '" style="--tc:' + tm.color + '">' +
        "<span>" + esc(tm.short) + "</span><small>" + (count[tm.key] || 0) + "</small></button>";
    }).join("") + "</div>";
  if (box.getAttribute("data-html") !== html) {
    box.innerHTML = html;
    box.setAttribute("data-html", html);
  }
}
async function pickTeam(key) {
  syncUid();
  const list = lobbyTeams(trivia());
  if ((trivia().stage || "lobby") !== "lobby" || !list.some((tm) => tm.key === key)) return;
  try {
    await set(ref(db, roomPath("players/" + uid + "/team")), key);
  } catch (e) {
    setError("Couldn't save your team.");
  }
}

async function toggleCvote(cat) {
  const t = trivia();
  syncUid();
  if ((t.stage || "lobby") !== "lobby" || !t.mix || CAT_IDS.indexOf(cat) === -1) return;
  const mine = myPicks(t).indexOf(cat) !== -1;
  if (!mine && myPicks(t).length >= MAX_PICKS) return;
  try {
    await set(ref(db, roomPath("trivia/cvote/" + uid + "/" + cat)), mine ? null : true);
  } catch (e) {
    setError("Couldn't save that pick.");
  }
}

/* ---------- UI wiring ---------- */

function bind() {
  els["claim-host"].addEventListener("click", () => { claimHost(); });
  els["reclaim-yes"].addEventListener("click", () => { answerReclaim(true); });
  els["reclaim-no"].addEventListener("click", () => { answerReclaim(false); });
  els["take-over"].addEventListener("click", () => { takeOver(); });
  els["h-buzz"].addEventListener("click", () => { buzz(); });
  els["join-form"].addEventListener("submit", onJoin);
  els["join-code"].addEventListener("input", () => {
    const next = normalizeCode(els["join-code"].value);
    if (els["join-code"].value !== next) els["join-code"].value = next;
  });
  els.mode.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-mode]");
    if (!btn || PLAY_LOCK) return;
    const picked = btn.getAttribute("data-mode");
    if (picked === "wheel") return;
    classicPref = false;
    modePref = ["answer", "vote", "fib", "pursuit"].indexOf(picked) !== -1 ? picked : "answer";
    if (modePref === "fib" && !classicPref) {
      if (!allFibPacks().some((pack) => pack.id === packId)) packId = "fibs";
    } else if (modePref === "answer" && packId === "fibs") {
      packId = "mix";
    }
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  els.plen.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-plen]");
    if (!btn) return;
    lenPref = btn.getAttribute("data-plen") === "quick" ? "quick" : "classic";
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  els.pteams.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pteams]");
    if (!btn) return;
    const n = Number(btn.getAttribute("data-pteams"));
    teamsPref = [2, 3, 4].indexOf(n) !== -1 ? n : 0;
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  els.pcset.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pcset]");
    if (!btn) return;
    csetPref = btn.getAttribute("data-pcset") === "six" ? "six" : "";
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  ["h", "p"].forEach((prefix) => {
    els[prefix + "-team"].addEventListener("click", (event) => {
      const btn = event.target.closest("[data-team]");
      if (btn && !btn.disabled) pickTeam(btn.getAttribute("data-team"));
    });
  });
  els["h-pu"].addEventListener("click", onPuClick);
  els["p-pu"].addEventListener("click", onPuClick);
  els["h-cats"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-hcat]");
    if (btn) pushCategory(btn.getAttribute("data-hcat"));
  });
  els["p-cats"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pcat]");
    if (btn) pickCategory(btn.getAttribute("data-pcat"));
  });
  els.count.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-count]");
    if (!btn) return;
    const nextCount = Number(btn.getAttribute("data-count"));
    if (modePref === "fib") fibCountPref = [5, 10, 20].indexOf(nextCount) !== -1 ? nextCount : 10;
    else countPref = nextCount;
    savePrefs();
    renderSetupControls();
  });
  els.diff.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-diff]");
    if (!btn) return;
    const v = btn.getAttribute("data-diff");
    diffPref = normDiff(v);
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  els.finale.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-finale]");
    if (!btn) return;
    const v = btn.getAttribute("data-finale");
    finalePref = ["double", "wager", "ghost"].indexOf(v) !== -1 ? v : "ghost";
    wagerPref = finalePref === "wager";
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  els["twists-opt"].addEventListener("change", () => {
    twistsPref = els["twists-opt"].checked;
    savePrefs();
    renderSetupControls();
  });
  ["h", "p"].forEach((prefix) => {
    els[prefix + "-screw"].addEventListener("click", (event) => {
      const btn = event.target.closest("[data-screw]");
      if (btn && !btn.disabled) submitScrew(btn.getAttribute("data-screw"));
      else if (event.target.closest("[data-screw-open]")) {
        screwOpen = !screwOpen;
        render();
      }
    });
  });
  els.start.addEventListener("click", () => {
    if (!iAmHost()) return;
    if (trivia().stage === "over") backToLobby();
    else startGame();
  });
  function closeSets() {
    flushDrafts();
    openSettings(false);
    els.custom.hidden = true;
    els.setup.hidden = false;
    editSetId = "";
    tplOpen = false;
    drafts = [];
    renderSetupControls();
    render();
  }
  els.packs.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pack]");
    if (!btn) return;
    packId = btn.getAttribute("data-pack");
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  els["custom-row"].addEventListener("click", (event) => {
    if (event.target.closest("[data-sets]")) {
      els.setup.hidden = true;
      els.custom.hidden = false;
      editSetId = "";
      tplOpen = false;
      renderSets();
      return;
    }
    const btn = event.target.closest("[data-pack]");
    if (!btn) return;
    const id = btn.getAttribute("data-pack");
    packId = id === packId ? MIX_ID : id;
    savePrefs();
    renderSetupControls();
    lobbySync();
  });
  els["custom-done"].addEventListener("click", closeSets);
  els["sets-list"].addEventListener("click", (event) => {
    const open = event.target.closest("[data-open]");
    if (open) { openSet(open.getAttribute("data-open")); return; }
    if (event.target.closest("[data-new]")) { tplOpen = true; renderSets(); }
  });
  els["tpl-back"].addEventListener("click", () => { tplOpen = false; renderSets(); });
  els["tpl-list"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-tpl]");
    if (!btn) return;
    const tpl = TEMPLATES.find((x) => x.id === btn.getAttribute("data-tpl"));
    if (!tpl) return;
    const made = Sets.createSet(tpl.name, tpl.emoji, { color: tpl.color, items: tpl.items.map((i) => ({ q: i.q, a: i.a, wrong: i.wrong, t: i.t, cat: "wild" })) });
    if (made) openSet(made.id);
  });
  els["set-back"].addEventListener("click", () => {
    flushDrafts();
    editSetId = "";
    drafts = [];
    setError("");
    renderSets();
  });
  els["set-play"].addEventListener("click", () => {
    flushDrafts();
    const cur = Sets.getSet(editSetId);
    if (cur && cur.items.length) { packId = "set:" + cur.id; savePrefs(); lobbySync(); }
    closeSets();
  });
  els["set-name"].addEventListener("change", () => { if (editSetId) { const s = Sets.patchSet(editSetId, { name: els["set-name"].value }); if (s) els["set-name"].value = s.name; } });
  els["set-emoji"].addEventListener("change", () => { if (editSetId) Sets.patchSet(editSetId, { emoji: els["set-emoji"].value }); });
  els["set-meta"].addEventListener("submit", (event) => { event.preventDefault(); document.activeElement && document.activeElement.blur(); });
  els["set-colors"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-color]");
    if (!btn || !editSetId) return;
    Sets.patchSet(editSetId, { color: btn.getAttribute("data-color") });
    renderSets();
  });
  els["set-vis"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-vis]");
    if (!btn || !editSetId) return;
    Sets.patchSet(editSetId, { shared: btn.getAttribute("data-vis") === "shared" });
    renderSets();
  });
  els["set-del"].addEventListener("click", () => {
    if (!editSetId) return;
    if (els["set-del"].getAttribute("data-sure") !== editSetId) {
      els["set-del"].setAttribute("data-sure", editSetId);
      els["set-del"].classList.add("is-sure");
      setTimeout(() => { els["set-del"].removeAttribute("data-sure"); els["set-del"].classList.remove("is-sure"); }, 3000);
      return;
    }
    els["set-del"].removeAttribute("data-sure");
    els["set-del"].classList.remove("is-sure");
    clearTimeout(draftTimer);
    draftTimer = 0;
    Sets.deleteSet(editSetId);
    editSetId = "";
    drafts = [];
    renderSets();
  });
  els.qrows.addEventListener("input", (event) => {
    const field = event.target.getAttribute && event.target.getAttribute("data-f");
    const row = event.target.closest && event.target.closest("[data-i]");
    if (!field || !row) return;
    const d = drafts[Number(row.getAttribute("data-i"))];
    if (!d) return;
    if (field === "q") d.q = event.target.value;
    else d.c[Number(field.slice(1))] = event.target.value;
    row.classList.toggle("is-ready", !!(d.q.trim() && d.c.every((x) => x.trim())));
    saveDrafts();
  });
  els.qrows.addEventListener("click", (event) => {
    const row = event.target.closest("[data-i]");
    if (!row) return;
    const i = Number(row.getAttribute("data-i"));
    const d = drafts[i];
    if (!d) return;
    const shape = event.target.closest("[data-k]");
    const tm = event.target.closest("[data-t]");
    if (event.target.closest("[data-del]")) {
      drafts.splice(i, 1);
      if (!drafts.length) drafts.push(blankDraft());
      renderRows();
      saveDrafts();
      flushDrafts();
    } else if (shape) {
      d.k = Number(shape.getAttribute("data-k"));
      row.outerHTML = rowHtml(d, i);
      saveDrafts();
    } else if (tm) {
      const n = Number(tm.getAttribute("data-t"));
      d.t = d.t === n ? 0 : n;
      row.querySelectorAll("[data-t]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.getAttribute("data-t")) === d.t)));
      saveDrafts();
    }
  });
  els["set-mc"].addEventListener("click", () => {
    if (!editSetId || !Sets.myUid()) return;
    const st = Sets.fillState(editSetId);
    if (st && st.status === "pending") return;
    Sets.requestFill(editSetId).then(() => { renderRows(); }).catch(() => { renderRows(); });
  });
  els["q-add"].addEventListener("click", () => {
    drafts.push(blankDraft());
    renderRows();
    const rows = els.qrows.querySelectorAll(".k-q");
    const last = rows[rows.length - 1];
    if (last) { last.scrollIntoView({ block: "center" }); const f = last.querySelector("textarea"); if (f) f.focus(); }
  });
  window.addEventListener("pagehide", flushDrafts);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flushDrafts(); });
  els["end-again"].addEventListener("click", () => { startGame(); });
  els["end-new"].addEventListener("click", () => { backToLobby(); });
  els["end-menu"].addEventListener("click", () => { leaveRoom(); });
  els["fair-presets"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-sec]");
    if (!btn) return;
    fairSeconds = Number(btn.getAttribute("data-sec"));
    els["fair-presets"].querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    paintClock();
  });
  els["fair-go"].addEventListener("click", () => { timerGo(); });
  els["fair-stop"].addEventListener("click", () => { timerStop(); });
  els.right.addEventListener("click", () => { judge(true); });
  els.wrong.addEventListener("click", () => { judge(false); });
  els.advance.addEventListener("pointerdown", () => {
    armedAct = els.advance.getAttribute("data-act") || "";
  });
  els.advance.addEventListener("click", () => {
    const act = armedAct || els.advance.getAttribute("data-act") || "";
    armedAct = "";
    if (act === "reveal") {
      if (askEarlyReveal()) return;
      revealCurrent();
      return;
    }
    advance(true);
  });
  els.reveal.addEventListener("click", () => { if (askEarlyReveal()) return; if (isParty(trivia().mode)) partyReveal(); else if (trivia().ask === "phone") revealPhone(); else reveal(null); });
  ["p", "h"].forEach((prefix) => {
    els[prefix + "-choices"].addEventListener("click", (event) => {
      const btn = event.target.closest("[data-choice]");
      if (btn) submitAnswer({ c: Number(btn.getAttribute("data-choice")) });
    });
    els[prefix + "-type"].addEventListener("submit", (event) => {
      event.preventDefault();
      const value = cleanText(els[prefix + "-type-input"].value, 60);
      if (value) submitAnswer({ t: value });
    });
    const range = els[prefix + "-wager-range"];
    const num = els[prefix + "-wager-num"];
    range.addEventListener("input", () => { num.value = range.value; });
    num.addEventListener("input", () => { range.value = num.value; });
    els[prefix + "-wager"].addEventListener("submit", (event) => {
      event.preventDefault();
      submitWager(num.value);
    });
  });

  ["h", "p"].forEach((prefix) => {
    els[prefix + "-cvote"].addEventListener("click", (event) => {
      const btn = event.target.closest("[data-cv]");
      if (btn && !btn.disabled) toggleCvote(btn.getAttribute("data-cv"));
    });
  });

  els.end.addEventListener("click", () => {
    els["end-confirm"].hidden = false;
    /* The confirm can open below the fold on a phone: bring it up. */
    requestAnimationFrame(() => { try { els["end-confirm"].scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {} });
  });
  els["end-no"].addEventListener("click", () => { els["end-confirm"].hidden = true; });
  els["end-yes"].addEventListener("click", () => { endGame(); });
  els["h-scores"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pid]");
    if (btn) changeScore(btn.getAttribute("data-pid"), Number(btn.getAttribute("data-d")));
  });
  els["lobby-players"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pid]");
    if (btn) changeScore(btn.getAttribute("data-pid"), Number(btn.getAttribute("data-d")));
  });
  els.buzz.addEventListener("click", () => { buzz(); });
  els["host-leave"].addEventListener("click", () => { openSettings(false); askLeave(); });
  els["play-leave"].addEventListener("click", () => { askLeave(); });
  els["settings-open"].addEventListener("click", () => { openSettings(true); });
  els["settings-done"].addEventListener("click", () => { openSettings(false); });
  els.settings.addEventListener("click", (event) => { if (event.target === els.settings) openSettings(false); });
  els["host-sheet"].addEventListener("click", (event) => { if (event.target === els["host-sheet"]) openHost(false); });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!els["host-sheet"].hidden) openHost(false);
    else if (!els.settings.hidden) openSettings(false);
  });
  els["host-open"].addEventListener("click", () => { openHost(!hostOpen); });
  els["host-done"].addEventListener("click", () => { openHost(false); });
  els["timer-open"].addEventListener("click", () => { timerOpen = !timerOpen; render(); });
  els["more-open"].addEventListener("click", () => { openHost(true); });
  if (els["adjust-scores"]) els["adjust-scores"].hidden = true;
  if (els["final-fix"]) els["final-fix"].hidden = true;
  els.pause.addEventListener("click", () => { togglePause(); });
  els.skip.addEventListener("click", () => { els["skip-confirm"].hidden = false; });
  els["skip-yes"].addEventListener("click", () => { els["skip-confirm"].hidden = true; skip(); });
  els["skip-no"].addEventListener("click", () => { els["skip-confirm"].hidden = true; });
  [els["p-reacts"], els["h-reacts"]].forEach((bar) => {
    bar.innerHTML = reactionsHtml();
    bar.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-react]");
      /* A fast second tap on an answer must not land on a reaction that slid up. */
      if (btn && Date.now() < reactGuard) return;
      if (btn) sendReaction(btn.getAttribute("data-react"));
    });
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.target.closest && event.target.closest("[data-choice], [data-opt], [data-vote], .t-type button, .t-wager button")) reactGuard = Date.now() + 1200;
  }, true);
  els["join-av"].innerHTML = avatarPickerHtml();
  els["join-av"].addEventListener("click", (event) => {
    const btn = event.target.closest("[data-av]");
    if (!btn) return;
    avPref = Number(btn.getAttribute("data-av"));
    localStorage.setItem(AV_KEY, String(avPref));
    els["join-av"].querySelectorAll("[data-av]").forEach((b) => b.setAttribute("aria-checked", String(b === btn)));
  });
  els["player-leave"].addEventListener("click", () => { askLeave(); });
  bindParty();
}

/* ---------- boot ---------- */

function queryJoin() {
  const params = new URLSearchParams(location.search);
  return {
    code: normalizeCode(params.get("room") || params.get("code") || ""),
    name: cleanName(params.get("name") || "")
  };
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
      if (PLAY_LOCK && data && data.trivia && data.trivia.mode && data.trivia.mode !== PLAY_LOCK) {
        localStorage.removeItem(PLAYER_KEY);
        return false;
      }
      if (PLAY_LOCK && data && data.trivia && data.trivia.stage === "over") {
        localStorage.removeItem(PLAYER_KEY);
        return false;
      }
      if (await joinRoom(saved.code, cleanName(saved.name))) return true;
    } catch (e) {}
    localStorage.removeItem(PLAYER_KEY);
  }
  return false;
}

/* On a fresh phone, auth.js and ensureUser() can each start an anonymous
   sign-in, and the one that lands last wins. Always act as the current user,
   because the rules check hostId and buzz keys against auth.uid. */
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
  onValue(ref(db, ".info/connected"), (snap) => {
    connected = snap.val() === true;
    if (connected) {
      everConnected = true;
      markOnline();
      beat();
    }
    paintNet();
  });
  setInterval(beat, BEAT_MS);
  setInterval(paintGone, 2000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) beat(); });
  onUser((snap) => { if (snap && snap.uid) uid = snap.uid; syncCustomBackup(); refreshSets(); });
  Sets.onChange(() => { if (code) Sets.publishToRoom(code); if (role === "host") renderSetupControls(); paintCloud(); });
  const fillSeen = {};
  Sets.onChange(() => {
    let pull = false;
    Sets.listSets().forEach((stSet) => {
      const st = Sets.fillState(stSet.id);
      const now = st ? st.status : "";
      if (now === "Ready" && fillSeen[stSet.id] === "pending") pull = true;
      fillSeen[stSet.id] = now;
    });
    if (pull) Sets.syncCloud().then(() => {
      if (editSetId) {
        const cur = Sets.getSet(editSetId);
        if (cur) {
          drafts = cur.items.map((i) => ({ q: i.q, c: [i.a].concat(i.wrong || []).concat(["", "", ""]).slice(0, 4), k: 0, t: i.t || 0, cat: i.cat }));
          if (!drafts.length) drafts.push(blankDraft());
        }
        renderRows();
        renderSets();
      }
    });
  });
  Sets.onDefaultEdit(pushCustomBackup);
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    serverOffset = typeof snap.val() === "number" ? snap.val() : 0;
    if (!offsetKnown) {
      offsetKnown = true;
      offsetResolve(serverOffset);
    }
  });
  const query = queryJoin();
  if (query.code) els["join-code"].value = query.code;
  if (query.name) els["join-name"].value = query.name;
  ensureUser().then(async (user) => {
    uid = user.uid;
    await syncCustomBackup();
    await offsetReady;
    await settleAuth();
    syncUid();
    refreshSets();
    els.connect.hidden = true;
    if (PLAY_LOCK && !query.code) {
      if (new URLSearchParams(location.search).get("join") === "1" || !(await quickHost())) showGate("");
      return;
    }
    if (query.code) {
      try {
        const snap = await get(ref(db, "rooms/" + query.code));
        const data = snap.val();
        const saved = readJson(PLAYER_KEY, null);
        const isHost = snap.exists() && data && data.hostId === uid;
        const name = query.name || (saved && saved.code === query.code ? cleanName(saved.name) : "") ||
          (isHost ? cleanName(displayName()) || "Host" : "");
        if (PLAY_LOCK && data && data.trivia && data.trivia.mode && data.trivia.mode !== PLAY_LOCK && data.trivia.stage === "over") {
          localStorage.removeItem(PLAYER_KEY);
        } else if (name && await joinRoom(query.code, name)) return;
      } catch (e) {
        setError(friendlyError(e));
      }
      showGate(els.error.textContent);
      els["join-code"].value = query.code;
      if (query.name) els["join-name"].value = query.name;
      else els["join-name"].focus();
      return;
    }
    if (new URLSearchParams(location.search).get("join") === "1" || (!(await resume()) && !(await quickHost()))) showGate("");
  }).catch((error) => {
    els.connect.hidden = true;
    showGate(friendlyError(error));
    els["join-submit"].disabled = true;
  });
}

boot();
