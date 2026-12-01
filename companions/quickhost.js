/* Quick host: tapping a game makes a room with this phone as host, and
   "Show on TV" pairs a TV to that same room.

   Pairing: the TV shows its own code (tv.html makes a room it owns). The
   host types that code here. This phone names the TV as its room's tvId,
   then points rooms/{tv code}/go at its own room. The TV sees go, checks
   it is that room's TV, and moves over. Rules only accept a go that points
   at a room which already names that same TV. */
import { db, displayName, cleanName } from "../auth.js";
import {
  ref, get, set, update, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
export const TV_GAMES = ["trivia", "blockbuster", "take5tv", "words"];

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
  if (boardBtn) boardBtn.addEventListener("click", () => { boardBtn.disabled = true; Promise.resolve(opts.board.run()).catch(() => { boardBtn.disabled = false; }); });
  input.addEventListener("input", () => {
    const next = normalizeCode(input.value);
    if (input.value !== next) input.value = next;
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const go = el.querySelector(".qh-go");
    go.disabled = true;
    say("Connecting…");
    try {
      const extra = opts.beforeTv ? await opts.beforeTv() : null;
      const tv = await pairTv(opts.getCode(), input.value, extra);
      say("On the TV now.");
      if (opts.afterTv) await opts.afterTv(tv);
    } catch (e) {
      say(e && e.message && !/permission/i.test(e.message) ? e.message : "Couldn't reach that TV. Check the code.", true);
    } finally {
      go.disabled = false;
    }
  });
}
