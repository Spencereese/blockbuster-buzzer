/* Quick host: tapping a game makes a room with this phone as host, and
   "Show on TV" pairs a TV to that same room.

   Pairing: the TV shows its own code (tv.html makes a room it owns). The
   host types that code here. This phone names the TV as its room's tvId,
   then points rooms/{tv code}/go at its own room. The TV sees go, checks
   it is that room's TV, and moves over. Rules only accept a go that points
   at a room which already names that same TV. */
import { db, auth, displayName, cleanName } from "../auth.js";
import {
  ref, get, set, update, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import "../gn-bridge.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
export const TV_GAMES = ["trivia", "halls", "blockbuster", "take5tv", "words", "wheel", "close"];

export function normalizeCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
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
    const result = await runTransaction(ref(db, "rooms/" + next), (current) => {
      if (current !== null && !(current && typeof current.createdAt === "number" && current.createdAt < Date.now() - TWELVE_HOURS - 60000)) return undefined;
      return Object.assign({ createdAt: serverTimestamp(), hostId: uid, game: game }, init || {});
    }, { applyLocally: false }).catch(() => null);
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
  close: { close: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 8, tw: true } } }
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

/* This phone's own room for `game`: the last one if it is still ours and
   still open, else a fresh one. */
export async function quickHostRoom(game) {
  const uid = await settledUid();
  if (!uid) throw new Error("Couldn't connect. Check your internet.");
  const key = "gn-qh-" + game;
  let last = "";
  try { last = localStorage.getItem(key) || ""; } catch (e) {}
  if (/^[A-Z]{4}$/.test(last)) {
    try {
      const data = (await get(ref(db, "rooms/" + last))).val();
      if (isOpenRoom(data) && data.hostId === uid && data.game === game && !(typeof data.createdAt === "number" && data.createdAt < Date.now() - TWELVE_HOURS + 600000)) return last;
    } catch (e) {}
  }
  const next = await createHostRoom(uid, game, INIT[game]);
  try { localStorage.setItem(key, next); } catch (e) {}
  return next;
}

/* Show the row in `slot` only while `on`; mount it once. */
export function paintTvSlot(slot, on, opts) {
  if (!slot) return;
  slot.hidden = !on;
  if (on) mountTvRow(slot, opts);
}

const CAST_ICON = '<svg class="qh-cast-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21 3H3a2 2 0 0 0-2 2v3h2V5h18v14h-7v2h7a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zM1 18v3h3a3 3 0 0 0-3-3zm0-4v2a5 5 0 0 1 5 5h2a7 7 0 0 0-7-7zm0-4v2a9 9 0 0 1 9 9h2A11 11 0 0 0 1 10z"/></svg>';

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

/* The slim row under a room code. opts:
   getCode(): current room code
   board: { label, run() }  optional "Play without a board"
   beforeTv(): optional, returns the extra patch for pairTv
   afterTv(tvCode): optional
   hasTv(): optional, true when the room already has a TV */
export function mountTvRow(el, opts) {
  if (!el || el.dataset.qh) return;
  el.dataset.qh = "1";
  const short = tvPageUrl().replace(/^https?:\/\//, "").replace(/\?.*$/, "");
  el.innerHTML =
    '<div class="qh-row">' +
    (opts.board ? '<button type="button" class="qh-link" data-qh="board">' + opts.board.label + "</button>" : "") +
    '<button type="button" class="qh-link" data-qh="tv" aria-expanded="false">Show on TV</button>' +
    '<button type="button" class="qh-link qh-cast" data-qh="cast" hidden>' + CAST_ICON + "Cast</button>" +
    (opts.join ? '<a class="qh-link" data-qh="join" href="' + joinUrl() + '">Join another room</a>' : "") +
    "</div>" +
    '<form class="qh-tv" hidden autocomplete="off">' +
    '<p class="qh-steps">On the TV, open <b>' + short + '</b>. Type the code it shows:</p>' +
    '<div class="qh-pair"><input class="qh-code" type="text" inputmode="text" maxlength="4" autocapitalize="characters" spellcheck="false" placeholder="ABCD" aria-label="TV code">' +
    '<button type="submit" class="btn btn-gold qh-go">Show</button></div>' +
    '<p class="qh-msg" role="status"></p>' +
    "</form>";
  const form = el.querySelector(".qh-tv");
  const input = el.querySelector(".qh-code");
  const msg = el.querySelector(".qh-msg");
  const tvBtn = el.querySelector('[data-qh="tv"]');
  const boardBtn = el.querySelector('[data-qh="board"]');
  const say = (text, bad) => { msg.textContent = text || ""; msg.classList.toggle("is-bad", !!bad); };
  tvBtn.addEventListener("click", () => {
    form.hidden = !form.hidden;
    tvBtn.setAttribute("aria-expanded", String(!form.hidden));
    say("");
    if (!form.hidden) setTimeout(() => { try { input.focus(); } catch (e) {} }, 0);
  });
  /* Opened from the home "On the TV" tab (?tv=1): the TV step starts open. */
  try {
    if (new URLSearchParams(location.search).get("tv") === "1" && !(opts.hasTv && opts.hasTv())) {
      form.hidden = false;
      tvBtn.setAttribute("aria-expanded", "true");
    }
  } catch (e) {}
  /* One path for every way a TV shows up: a typed code, Cast, or a native
     shell's AirPlay screen. All of them pair the TV's own code. */
  let pairing = false;
  const pairWith = async (tvCode) => {
    if (pairing) return;
    pairing = true;
    const go = el.querySelector(".qh-go");
    go.disabled = true;
    say("Connecting…");
    try {
      const extra = opts.beforeTv ? await opts.beforeTv() : null;
      const tv = await pairTv(opts.getCode(), tvCode, extra);
      say("On the TV now.");
      if (opts.afterTv) await opts.afterTv(tv);
    } catch (e) {
      say(e && e.message && !/permission/i.test(e.message) ? e.message : "Couldn't reach that TV. Check the code.", true);
    } finally {
      go.disabled = false;
      pairing = false;
    }
  };
  const castBtn = el.querySelector('[data-qh="cast"]');
  import("./cast-sender.js").then((cs) => cs.castReady().then((ok) => {
    if (!ok) return;
    castBtn.hidden = false;
    castBtn.addEventListener("click", async () => {
      castBtn.disabled = true;
      form.hidden = false;
      tvBtn.setAttribute("aria-expanded", "true");
      say("Pick your TV…");
      try {
        const tv = await cs.castForCode();
        input.value = tv;
        await pairWith(tv);
      } catch (e) {
        say(e && e.cancelled ? "" : (e && e.message) || "Couldn't cast. Try again.", !(e && e.cancelled));
      } finally {
        castBtn.disabled = false;
      }
    });
  })).catch(() => {});
  /* iPhone app: its AirPlay screen runs tv.html?via=airplay, and the app
     hands that screen's code to this page. */
  const bridge = window.GNBridge;
  if (bridge) {
    bridge.on("tv-room", (msg) => {
      if (!el.isConnected || el.hidden || (opts.hasTv && opts.hasTv())) return;
      const tv = normalizeCode(msg && msg.code);
      if (tv.length !== 4) return;
      input.value = tv;
      pairWith(tv);
    });
    try { bridge.send("hosting", { code: opts.getCode() }); } catch (e) {}
  }
  if (boardBtn) boardBtn.addEventListener("click", () => { boardBtn.disabled = true; Promise.resolve(opts.board.run()).catch(() => { boardBtn.disabled = false; }); });
  input.addEventListener("input", () => {
    const next = normalizeCode(input.value);
    if (input.value !== next) input.value = next;
    say("");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    pairWith(input.value);
  });
}
