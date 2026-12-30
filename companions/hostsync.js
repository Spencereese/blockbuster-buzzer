/* Host writes for every phone page. The host is rooms/{code}/hostId and only
   these functions change it (rules in gn-host.js). Each one is a
   compare-and-set: it only writes if hostId is still what the caller was
   looking at, so two phones can never fight over it and a stale screen can
   never overwrite a newer host. */
import { db } from "../auth.js";
import {
  ref, get, set, update, remove, runTransaction, onDisconnect, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const G = () => window.GnHost;
const hostRef = (code) => ref(db, "rooms/" + code + "/hostId");

/* hostId: expect -> value. expect "" means "nobody". */
export async function casHost(code, expect, value) {
  const res = await runTransaction(hostRef(code), (cur) => {
    const have = typeof cur === "string" ? cur : "";
    if (have === value) return cur;
    /* First guess before the server value arrives: send it back unchanged and
       the server re-runs this with the real one. */
    if (cur === null && expect) return cur;
    if (have !== expect) return undefined;
    return value;
  }, { applyLocally: false });
  const now = res.snapshot.val();
  return { ok: now === value, hostId: typeof now === "string" ? now : "" };
}

/* Joining: take the host seat only if nobody holds it. A reserved hostId
   stays put even if that player's seat has not landed yet (game hop /
   room copy), so the badge cannot silently jump to whoever reconnects
   first. Never replaces a host who is still in the room. Returns the
   host id now in the database. */
export async function joinHost(code, uid, data) {
  const h = G().host(data);
  if (h.id && h.seat) return h.id;
  if (h.id && h.id !== uid) return h.id;
  try { return (await casHost(code, h.id, uid)).hostId; } catch (e) { return h.id; }
}

/* Explicit takeover (Host instead / Take over / I'm hosting). Only succeeds if
   the host is still who the player saw. */
export async function takeHost(code, uid, data) {
  const h = G().host(data);
  const r = await casHost(code, h.id, uid);
  return r;
}

/* The host leaves: hand hostId to the one fixed successor in a single
   transaction. If the rules refuse (older rules, or nobody else is here),
   clear it so the successor claims it with joinHost/autoHost. Call this
   before removing the host's own seat. */
export async function handOff(code, uid, data, now) {
  if (!data || data.hostId !== uid) return "";
  const next = G().successor(data, now, uid);
  if (next) {
    try {
      const r = await casHost(code, uid, next);
      if (r.ok) return next;
    } catch (e) {}
  }
  try { await remove(hostRef(code)); } catch (e) {}
  return "";
}

/* Nobody is hosting (the host left, or their seat was removed). The first
   person in line claims it right away; the next waits 3 s per place in line,
   so the room still gets a host if the first one's phone is dead. Every claim
   is a compare-and-set, so only one lands. A host who is merely asleep or on
   another screen keeps the seat. Returns true if this phone claimed it. */
export async function autoHost(code, uid, data, now) {
  const g = G();
  const reserved = g.host(data);
  /* Keep a reserved hostId while that phone is hopping back in. Only
     claim when the seat is gone for real (or hostId is empty). */
  if (reserved.id && reserved.id !== uid) {
    const row = data && data.players && data.players[reserved.id];
    if (!row) return false;
    if (!g.isGone(row, now)) return false;
  }
  if (!g.hostAbsent(data)) return false;
  const line = g.order(data, now, "");
  const place = line.indexOf(uid);
  if (place < 0) return false;
  if (place > 0) await new Promise((resolve) => setTimeout(resolve, place * 3000));
  try { return (await casHost(code, g.host(data).id, uid)).ok; } catch (e) { return false; }
}

/* Presence: on is true while connected; the server stamps offAt on a drop.
   last-seen (`seen`) is refreshed while the phone is here, so a killed
   PWA that never fired onDisconnect still goes stale. Safe to call again
   on every reconnect. */
let beatTimer = 0;
let beatCode = "";
let beatUid = "";
function pulseSeen() {
  if (!beatCode || !beatUid) return;
  update(ref(db, "rooms/" + beatCode + "/players/" + beatUid), { seen: serverTimestamp() }).catch(() => {});
}
function startBeat(code, uid) {
  beatCode = code;
  beatUid = uid;
  if (!beatTimer) beatTimer = setInterval(pulseSeen, 20000);
  pulseSeen();
}
function stopBeat() {
  if (beatTimer) clearInterval(beatTimer);
  beatTimer = 0;
  beatCode = "";
  beatUid = "";
}
export function markOnline(code, uid) {
  const base = "rooms/" + code + "/players/" + uid;
  startBeat(code, uid);
  return Promise.all([
    onDisconnect(ref(db, base + "/on")).set(false),
    onDisconnect(ref(db, base + "/offAt")).set(serverTimestamp())
  ]).then(() => update(ref(db, base), { on: true, offAt: null, seen: serverTimestamp() })).catch(() => {});
}
export function markAway(code, uid) {
  const base = "rooms/" + code + "/players/" + uid;
  return update(ref(db, base), { on: false, offAt: serverTimestamp() }).catch(() => {});
}
export function markLeaving(code, uid) {
  const base = "rooms/" + code + "/players/" + uid;
  stopBeat();
  return Promise.all([
    onDisconnect(ref(db, base + "/on")).cancel(),
    onDisconnect(ref(db, base + "/offAt")).cancel()
  ]).catch(() => {});
}

/* Join or take over a seat. Unique names refuse a clearly online match.
   An offline or stale match is copied onto this uid, host moves if that
   seat held it, and the old row is removed. */
export async function claimSeat(code, uid, name, opts) {
  opts = opts || {};
  const P = window.GnPlayers;
  const now = typeof opts.now === "number" ? opts.now : Date.now();
  const unique = opts.unique !== false;
  const snap = await get(ref(db, "rooms/" + code));
  const data = snap.val() || {};
  const players = data.players || {};
  const plan = P ? P.plan(players, name, uid, now) : { kind: players[uid] ? "self" : "fresh", oldId: "", seat: null };
  if (unique && plan.kind === "taken") return { ok: false, taken: true, data: data };
  const prev = players[uid] || null;
  const extra = opts.row || {};
  let seat = Object.assign({ name: name, on: true }, extra);
  if (plan.kind === "self" && prev) {
    seat = Object.assign({}, prev, extra, { name: name, on: true });
    if (typeof prev.joined === "number") seat.joined = prev.joined;
    if (typeof prev.score === "number" && typeof extra.score !== "number") seat.score = prev.score;
  } else if (plan.kind === "takeover" && plan.seat) {
    seat = Object.assign({}, extra, plan.seat, { name: name, on: true, was: plan.oldId });
  } else if (typeof seat.joined !== "number" && !(prev && typeof prev.joined === "number")) {
    seat.joined = extra.joined || serverTimestamp();
  } else if (prev && typeof prev.joined === "number") {
    seat.joined = prev.joined;
  }
  if (plan.kind !== "takeover") delete seat.was;
  await set(ref(db, "rooms/" + code + "/players/" + uid), seat);
  if (plan.kind === "takeover" && plan.oldId) {
    if (data.hostId === plan.oldId) {
      try { await casHost(code, plan.oldId, uid); } catch (e) {}
    }
    if (!opts.deferRemove) {
      try { await remove(ref(db, "rooms/" + code + "/players/" + plan.oldId)); } catch (e2) {}
    }
  }
  await markOnline(code, uid);
  return { ok: true, taken: false, takeover: plan.kind === "takeover", oldId: plan.oldId || "", data: data, hostId: data.hostId === plan.oldId ? uid : data.hostId };
}
