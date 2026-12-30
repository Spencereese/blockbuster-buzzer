/* Quick host: tapping a game makes a room with this phone as host, and
   the TV button puts that same room on a TV (Cast, AirPlay, or the code
   typed on the TV picker).

   Pairing: the TV shows its own code (tv.html makes a room it owns). The
   host types that code here. This phone names the TV as its room's tvId,
   then points rooms/{tv code}/go at its own room. The TV sees go, checks
   it is that room's TV, and moves over. Rules only accept a go that points
   at a room which already names that same TV. */
import { db, auth, displayName, cleanName } from "../auth.js";
import {
  ref, get, set, update, remove, onValue, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import "../gn-bridge.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
export const TV_GAMES = ["trivia", "halls", "blockbuster", "take5tv", "vault", "blitz", "wagers", "words", "wheel", "close", "survey", "charades", "dialin", "doodle", "punchline", "priorities", "wtj", "ridgefire"];

export function normalizeCode(value) {
  if (typeof window !== "undefined" && window.GnPlayers && window.GnPlayers.normalizeCode) {
    return window.GnPlayers.normalizeCode(value, window.GnPlayers.JOIN_ALPHABET);
  }
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/0/g, "O").replace(/1/g, "I").replace(/[^A-Z]/g, "").slice(0, 4);
}

export function hostName() {
  return cleanName(displayName() || "") || "Host";
}

function randomCode() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 4; i += 1) out += letters[bytes[i] % 26];
  return out;
}

/* A fresh room with this phone as host. A transaction only claims a free
   (or long-expired) code. */
export async function createHostRoom(uid, game, init) {
  for (let tries = 0; tries < 8; tries += 1) {
    const next = randomCode();
    let result = null;
    try {
      result = await runTransaction(ref(db, "rooms/" + next), (current) => {
        if (current !== null && !(current && typeof current.createdAt === "number" && current.createdAt < Date.now() - TWELVE_HOURS - 60000)) return undefined;
        return Object.assign({ createdAt: serverTimestamp(), hostId: uid, game: game }, init || {});
      }, { applyLocally: false });
    } catch (e) {
      const P = typeof window !== "undefined" ? window.GnPlayers : null;
      if (P && P.shouldRetry && P.shouldRetry(tries, 8, e)) {
        await new Promise((resolve) => setTimeout(resolve, P.retryWait(tries)));
        tries -= 1;
        continue;
      }
      result = null;
    }
    if (result && result.committed) return next;
  }
  throw new Error("Couldn't open a room. Check your connection.");
}

/* Starting shapes for a phone-made room, matching what tv.html makes. */
export const INIT = {
  trivia: { phase: "locked", round: 1, trivia: { mode: "buzz", stage: "lobby", n: 0, attempt: 0, open: false, pts: 1, pack: "Movie Night" } },
  halls: { phase: "locked", round: 1, halls: { stage: "lobby" } },
  blockbuster: { blockbuster: { stage: "lobby" } },
  take5tv: { take5tv: { stage: "lobby" } },
  words: { words: { stage: "lobby" } },
  wheel: { wheel: { stage: "lobby" } },
  close: { close: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 8, tw: true } } },
  survey: { survey: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 3, mul: true, fm: true } } },
  charades: { charades: { g: { stage: "lobby" }, cfg: { mode: "teams", secs: 60, rounds: 3, cats: "movies,actions,animals,people" } } },
  dialin: { dialin: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 6, mode: "ffa" } } },
  doodle: { doodle: { g: { stage: "lobby" } } },
  punchline: { punchline: { g: { stage: "lobby" } } },
  priorities: { priorities: { g: { stage: "lobby" }, cfg: { pack: "mix", laps: 1 } } },
  wtj: { wtj: { g: { stage: "lobby" }, cfg: { jews: 1, prompts: 2, turn: 45 } } },
  ridgefire: { ridgefire: { g: { stage: "lobby" } } },
  vault: { vault: { stage: "lobby" } },
  blitz: { blitz: { stage: "lobby" } },
  wagers: { wagers: { stage: "lobby" } },
  lobby: { lobby: { stage: "lobby" } }
};

/* Opened from the home Games list with no room in the link. ?join=1 means
   "show me the join form instead". */
export function wantsQuickHost() {
  try {
    const p = new URLSearchParams(location.search);
    return !p.get("room") && !p.get("code") && p.get("join") !== "1";
  } catch (e) { return false; }
}

export function joinUrl() {
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("join", "1");
  try { if (new URLSearchParams(location.search).get("emu") === "1") url.searchParams.set("emu", "1"); } catch (e) {}
  return url.href;
}

/* Two anonymous sign-ins can race on a fresh phone; use whichever won. */
export async function settledUid() {
  if (typeof auth.authStateReady === "function") {
    try { await auth.authStateReady(); } catch (e) {}
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return auth.currentUser ? auth.currentUser.uid : "";
}

/* A closed room (Quit, TV Back, game over) must not be reused as a lobby. */
export function isOpenRoom(data) {
  return !!(data && !(data.life && data.life.closed));
}

function roomGameOf(slot) {
  return String(slot || "").indexOf("trivia") === 0 ? "trivia" : slot;
}

function playModeOf(data) {
  const t = data && data.trivia;
  return (t && t.mode) || "";
}

function isFinishedRoom(data) {
  if (!data) return true;
  if (data.trivia && data.trivia.stage === "over") return true;
  return false;
}

/* This phone's own room for `game`: the last one if it is still ours and
   still open, else a fresh one. Home-only tiles pass trivia-answer,
   trivia-pursuit, trivia-vote, trivia-fib so Quiz never reuses Pursuit. */
export async function quickHostRoom(game, expectMode) {
  const uid = await settledUid();
  if (!uid) throw new Error("Couldn't connect. Check your internet.");
  const kind = roomGameOf(game);
  const key = "gn-qh-" + game;
  let last = "";
  try { last = localStorage.getItem(key) || ""; } catch (e) {}
  if (/^[A-Z]{4}$/.test(last)) {
    try {
      const data = (await get(ref(db, "rooms/" + last))).val();
      const modeOk = !expectMode || !playModeOf(data) || playModeOf(data) === expectMode || (data.trivia && data.trivia.stage === "lobby");
      if (isOpenRoom(data) && !isFinishedRoom(data) && data.hostId === uid && data.game === kind && modeOk && !(typeof data.createdAt === "number" && data.createdAt < Date.now() - TWELVE_HOURS + 600000)) return last;
    } catch (e) {}
  }
  let init = INIT[kind];
  if (kind === "trivia" && expectMode) {
    init = {
      phase: "locked",
      round: 1,
      trivia: { mode: expectMode, stage: "lobby", n: 0, attempt: 0, open: false, pts: 1, pack: expectMode === "answer" ? "Quiz" : "Movie Night" }
    };
  }
  const next = await createHostRoom(uid, kind, init);
  try { localStorage.setItem(key, next); } catch (e) {}
  return next;
}

/* Show the row in `slot` only while `on`; mount it once. */
export function paintTvSlot(slot, on, opts) {
  if (!slot) return;
  slot.hidden = !on;
  if (on) mountTvRow(slot, opts);
  /* A row mounted in the lobby folds its steps away once play starts. */
  if (on && opts && opts.collapse && slot.dataset.qhOpen !== "0") {
    const how = slot.querySelector(".qh-tv-how");
    const btn = slot.querySelector('[data-qh="tv"]');
    if (how) how.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }
  if (opts) slot.dataset.qhOpen = opts.collapse ? "0" : "1";
}


export function tvPageUrl() {
  return new URL("../tv.html", import.meta.url).href;
}

/* Point the TV showing tvCode at room `code`. extra is merged into the
   room first (e.g. switching a buzzer room to the TV game). */
export async function pairTv(code, tvCode, extra) {
  const tv = normalizeCode(tvCode);
  if (tv.length !== 4) throw new Error("Type the 4 letters the TV shows.");
  if (tv === code) throw new Error("That's this room's code. Type the code on the TV.");
  const snap = await get(ref(db, "rooms/" + tv));
  const data = snap.val();
  if (!snap.exists() || !data || typeof data.tvId !== "string") throw new Error("No TV with that code. Check the TV screen.");
  if (typeof data.createdAt === "number" && data.createdAt < Date.now() - TWELVE_HOURS) throw new Error("That TV code has expired. Reload the TV page.");
  await update(ref(db, "rooms/" + code), Object.assign({}, extra || {}, { tvId: data.tvId }));
  await set(ref(db, "rooms/" + tv + "/go"), code);
  return tv;
}

/* The slim row under a room code: one TV button. opts:
   getCode(): current room code
   board: { label, run() }  optional "Play without a board"
   beforeTv(): optional, returns the extra patch for pairTv
   afterTv(tvCode): optional
   hasTv(): optional, true when the room already has a TV
   join: optional "Join another room" link

   One room, one code. A TV gets onto this room by
   - Cast (Chrome): the receiver opens the TV picker, which tells us its
     own lobby code; we pair it here, nobody types anything.
   - AirPlay (iPhone app): the app hands us its screen's code the same way.
   - a TV browser / Fire TV: open Game Night there, press Code and type THIS
     room's code. The TV writes rooms/{code}/tvAsk = its lobby code and this
     phone pairs it.
   The old "type the TV's code on the phone" form is gone (?tv=1 links still
   land here). */
export function mountTvRow(el, opts) {
  if (!el || el.dataset.qh) return;
  el.dataset.qh = "1";
  el.innerHTML =
    '<div class="qh-row">' +
    (opts.board ? '<button type="button" class="qh-link" data-qh="board">' + opts.board.label + "</button>" : "") +
    '<button type="button" class="qh-link qh-tv-btn" data-qh="tv" aria-expanded="true" aria-label="Show on TV">' + TV_ICON + "Show on TV</button>" +
    (opts.join ? '<a class="qh-link" data-qh="join" href="' + joinUrl() + '">Join another room</a>' : "") +
    "</div>" +
    '<p class="qh-tv-how"><span class="qh-how-step">On the TV, open Game Night</span><span class="qh-how-arrow" aria-hidden="true"> </span><span class="qh-how-step">type this code</span><b class="qh-how-code"></b></p>' +
    '<p class="qh-msg" role="status"></p>';
  const msg = el.querySelector(".qh-msg");
  const how = el.querySelector(".qh-tv-how");
  const tvBtn = el.querySelector('[data-qh="tv"]');
  const boardBtn = el.querySelector('[data-qh="board"]');
  const say = (text, bad) => { msg.textContent = text || ""; msg.classList.toggle("is-bad", !!bad); };
  let pairing = false;
  const pairWith = async (tvCode) => {
    if (pairing) return;
    pairing = true;
    say("…");
    try {
      const extra = opts.beforeTv ? await opts.beforeTv() : null;
      const tv = await pairTv(opts.getCode(), tvCode, extra);
      say("");
      how.hidden = true;
      if (opts.afterTv) await opts.afterTv(tv);
    } catch (e) {
      say(e && e.message && !/permission/i.test(e.message) ? e.message : "Couldn't reach that TV.", true);
    } finally {
      pairing = false;
    }
  };
  const slot0Collapsed = () => el.dataset.qhOpen === "0" || !!opts.collapse;
  let castOk = false;
  let cs = null;
  const showHow = () => {
    how.querySelector(".qh-how-code").textContent = opts.getCode();
    how.hidden = false;
    tvBtn.setAttribute("aria-expanded", "true");
  };
  const hideHow = () => {
    how.hidden = true;
    tvBtn.setAttribute("aria-expanded", "false");
  };
  /* collapse: start with the steps tucked behind Show on TV, and let that
     button open and close them (when this browser can't cast). */
  if (opts.collapse) hideHow(); else showHow();
  tvBtn.addEventListener("click", async () => {
    say("");
    if (!castOk || !cs) {
      if (tvBtn.getAttribute("aria-expanded") === "false") showHow();
      else if (how.hidden) showHow();
      else if (slot0Collapsed()) hideHow();
      else showHow();
      return;
    }
    tvBtn.disabled = true;
    try {
      const tv = await cs.castForCode();
      await pairWith(tv);
    } catch (e) {
      if (!(e && e.cancelled)) { say((e && e.message) || "Couldn't cast.", true); showHow(); }
    } finally {
      tvBtn.disabled = false;
    }
  });
  import("./cast-sender.js").then((mod) => mod.castReady().then((ok) => {
    cs = mod;
    castOk = !!ok;
    tvBtn.classList.toggle("is-cast", castOk);
  })).catch(() => {});
  /* A TV browser typed this room's code: it asks, we pair it. */
  watchTvAsk(opts, pairWith);
  /* iPhone app: its AirPlay screen runs the TV picker, and the app hands
     that screen's code to this page. */
  const bridge = window.GNBridge;
  if (bridge) {
    bridge.on("tv-room", (m) => {
      if (!el.isConnected || el.hidden || (opts.hasTv && opts.hasTv())) return;
      const tv = normalizeCode(m && m.code);
      if (tv.length !== 4) return;
      pairWith(tv);
    });
    try { bridge.send("hosting", { code: opts.getCode() }); } catch (e) {}
  }
  if (boardBtn) boardBtn.addEventListener("click", () => { boardBtn.disabled = true; Promise.resolve(opts.board.run()).catch(() => { boardBtn.disabled = false; }); });
}

/* rooms/{code}/tvAsk: a TV that typed our code. Only the host pairs it. */
const asking = new Set();
export function watchTvAsk(opts, pairWith) {
  const code = opts.getCode();
  if (!code || asking.has(code)) return;
  asking.add(code);
  const askRef = ref(db, "rooms/" + code + "/tvAsk");
  onValue(askRef, (snap) => {
    const tv = normalizeCode(snap.val());
    if (tv.length !== 4) return;
    if (opts.hasTv && opts.hasTv()) { remove(askRef).catch(() => {}); return; }
    Promise.resolve(pairWith(tv)).finally(() => { remove(askRef).catch(() => {}); });
  });
}

const TV_ICON = '<svg class="qh-tv-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5v-10zm2 .5v9h14V6H5zm3 13h8v1.6H8V19z"/></svg>';
