/* Question sets for TV Trivia: the host's own sets plus shared ones, each a
   Trivia category of its own.

   A set: { id, name, emoji, shared, at, items: [{ q, a, cat, wrong? }] }
   - Guests keep sets on this phone only (localStorage "gn-trivia-sets").
   - Signed-in players keep them at users/{uid}/questionSets/{id} and in a
     per-account cache ("gn-trivia-sets:uid:{uid}").
   - A shared set is also copied to sharedSets/{uid}/{id}. Each player in a
     room lists the shared sets they bring at roomSets/{code}/{uid}/{id}
     (name, emoji, count); the host's category list shows them and loads the
     questions from sharedSets. Private sets never leave the owner's phone
     and account.

   Old My questions: the list lives in "gn-trivia-custom" ([{q,a,cat}]).
   The first load of this version folds it into the default set "mine" and
   never deletes or rewrites the old key. Later edits to the default set are
   mirrored back to it in the same format, and anything an older cached
   copy of the app adds there is folded in again. "gn-trivia-custom-bak"
   keeps the first original. */
import { db, auth } from "../../auth.js";
import { cleanWrong } from "./mc.js";
import {
  ref, get as dbGet, set as dbSet, update as dbUpdate, remove as dbRemove, onValue, onDisconnect
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

export const MAX_SETS = 20;
export const TIMES = [10, 20, 30];
export const COLORS = ["sun", "sky", "berry", "mint", "grape", "coral"];
const MAX_ITEMS = 200;
export const DEFAULT_ID = "mine";
export const DEFAULT_NAME = "My questions";
const LEGACY = "gn-trivia-custom";
const LEGACY_LAST = "gn-trivia-custom-last";
const LEGACY_BAK = "gn-trivia-custom-bak";
const GUEST_KEY = "gn-trivia-sets";
const CATS = ["movies", "geo", "science", "music", "tv", "wild"];
const ID_RE = /^[a-z0-9]{3,12}$/;

const listeners = [];
const editors = [];
const fill = {};
let fillUnsub = null;
let queue = Promise.resolve();
let pushTimer = 0;
let cloud = "local"; /* "local" (guest) | "pending" | "synced" | "error" */

function cleanText(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}
function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
function signedUid() {
  const user = auth.currentUser;
  return user && !user.isAnonymous ? user.uid : "";
}
function storeKey() {
  const uid = signedUid();
  return uid ? GUEST_KEY + ":uid:" + uid : GUEST_KEY;
}
function cleanItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const q = cleanText(raw.q, 300);
  const a = cleanText(raw.a, 200);
  if (!q || !a) return null;
  const cat = raw.cat != null ? raw.cat : raw.c;
  const out = { q: q, a: a, cat: CATS.indexOf(cat) !== -1 ? cat : "wild" };
  const w = cleanWrong(raw.wrong != null ? raw.wrong : raw.w, a);
  if (w) out.wrong = w;
  const t = Number(raw.t);
  if (TIMES.indexOf(t) !== -1) out.t = t;
  return out;
}
function extraSig(i) {
  return (i && i.wrong ? i.wrong.join("\u0001") : "") + "\u0002" + (i && i.t ? i.t : "");
}
/* Same question on both sides: keep one copy, preferring the one with choices or a timer. */
function mergeItem(keep, other) {
  if (!keep) return other;
  if (!other) return keep;
  const out = Object.assign({}, keep);
  if (!out.wrong && other.wrong) out.wrong = other.wrong;
  if (!out.t && other.t) out.t = other.t;
  return out;
}
function itemList(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") return Object.keys(value).sort((x, y) => Number(x) - Number(y)).map((k) => value[k]);
  return [];
}
function cleanSet(raw, id) {
  if (!raw || typeof raw !== "object") return null;
  const sid = ID_RE.test(String(id || raw.id)) ? String(id || raw.id) : "";
  if (!sid) return null;
  const items = itemList(raw.items).map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS);
  return {
    id: sid,
    name: cleanText(raw.name, 24) || (sid === DEFAULT_ID ? DEFAULT_NAME : "Untitled"),
    emoji: cleanText(raw.emoji, 8),
    color: COLORS.indexOf(raw.color) !== -1 ? raw.color : "",
    shared: raw.shared === true,
    at: typeof raw.at === "number" ? raw.at : 0,
    items: items
  };
}
function readStore(key) {
  let data = null;
  try { data = JSON.parse(lsGet(key) || "null"); } catch (e) {}
  const out = [];
  itemList(data && data.sets).forEach((raw) => {
    const s = cleanSet(raw);
    if (s && !out.some((x) => x.id === s.id)) out.push(s);
  });
  return out.slice(0, MAX_SETS);
}
function writeStore(key, sets) { lsSet(key, JSON.stringify({ v: 1, sets: sets })); }
function load() { return readStore(storeKey()); }
function itemKey(i) { return i.q + "\u0001" + i.a; }
function union(a, b) {
  const seen = {};
  const out = [];
  a.concat(b).forEach((i) => {
    const k = itemKey(i);
    if (seen[k] != null) {
      out[seen[k]] = mergeItem(out[seen[k]], i);
      return;
    }
    if (out.length < MAX_ITEMS) { seen[k] = out.length; out.push(i); }
  });
  return out;
}
function newId(sets) {
  for (let t = 0; t < 20; t += 1) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const id = "s" + Array.prototype.map.call(bytes, (b) => (b % 36).toString(36)).join("");
    if (!sets.some((s) => s.id === id)) return id;
  }
  return "s" + Date.now().toString(36).slice(-8);
}
function emit() { listeners.slice().forEach((fn) => { try { fn(); } catch (e) {} }); }
export function onChange(fn) { listeners.push(fn); }
/* Fires after an edit to the default set (the one mirrored to the old key). */
export function onDefaultEdit(fn) { editors.push(fn); }
/* The old key changed under us (a cloud merge, or an older copy of the app). */
export function pullLegacy() {
  ensureLegacy();
  emit();
  schedulePush();
}

/* Write the default set back to the old key, same format, for any copy of
   the app still running the old code. */
function mirror(sets) {
  const mine = sets.find((s) => s.id === DEFAULT_ID);
  if (!mine) return;
  const raw = JSON.stringify(mine.items.map((i) => ({ q: i.q, a: i.a, cat: i.cat })));
  lsSet(LEGACY, raw);
  lsSet(LEGACY_LAST, raw);
}

/* Fold the old My questions list (or anything an old copy added to it)
   into the default set. Never deletes or rewrites the old key. */
function ensureLegacy() {
  const raw = lsGet(LEGACY);
  if (!raw) return;
  if (!lsGet(LEGACY_BAK)) lsSet(LEGACY_BAK, raw);
  if (raw === lsGet(LEGACY_LAST)) return;
  let list = null;
  try { list = JSON.parse(raw); } catch (e) {}
  if (!Array.isArray(list)) return;
  const items = list.map(cleanItem).filter(Boolean);
  const sets = load();
  let mine = sets.find((s) => s.id === DEFAULT_ID);
  if (!mine) {
    mine = { id: DEFAULT_ID, name: DEFAULT_NAME, emoji: "", shared: false, at: 0, items: [] };
    sets.unshift(mine);
  }
  const merged = union(mine.items, items);
  if (merged.length !== mine.items.length || !sets.length) {
    mine.items = merged;
    mine.at = Date.now();
  }
  writeStore(storeKey(), sets);
  lsSet(LEGACY_LAST, raw);
}

/* First time this account is seen on this phone: bring over what the
   guest side had (the old My questions included). */
function adoptGuest() {
  const uid = signedUid();
  if (!uid) return;
  const flag = GUEST_KEY + "-adopted:uid:" + uid;
  if (lsGet(flag)) return;
  const guest = readStore(GUEST_KEY);
  if (guest.length) {
    const mine = load();
    guest.forEach((g) => {
      const have = mine.find((s) => s.id === g.id);
      if (!have) { if (mine.length < MAX_SETS) mine.push(Object.assign({}, g, { shared: false })); }
      else if (g.id === DEFAULT_ID) {
        const merged = union(have.items, g.items);
        if (merged.length !== have.items.length) { have.items = merged; have.at = Date.now(); }
      }
    });
    writeStore(storeKey(), mine);
  }
  lsSet(flag, "1");
}

export function initSets() {
  ensureLegacy();
  adoptGuest();
  cloud = signedUid() ? "pending" : "local";
  watchFills();
  emit();
}

export function listSets() { ensureLegacy(); return load(); }
export function getSet(id) { return listSets().find((s) => s.id === id) || null; }
export function canShare() { return !!signedUid(); }
export function cloudState() { return cloud; }

function persist(sets, touched) {
  writeStore(storeKey(), sets);
  if (touched === DEFAULT_ID) {
    mirror(sets);
    editors.slice().forEach((fn) => { try { fn(); } catch (e) {} });
  }
  emit();
  schedulePush();
}

export function createSet(name, emoji, extra) {
  ensureLegacy();
  const sets = load();
  if (sets.length >= MAX_SETS) return null;
  const s = { id: newId(sets), name: cleanText(name, 24) || "New set", emoji: cleanText(emoji, 8), shared: false, at: Date.now(), items: [] };
  if (extra && COLORS.indexOf(extra.color) !== -1) s.color = extra.color;
  if (extra && Array.isArray(extra.items)) s.items = extra.items.map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS);
  sets.push(s);
  persist(sets, s.id);
  return s;
}
export function patchSet(id, patch) {
  ensureLegacy();
  const sets = load();
  const s = sets.find((x) => x.id === id);
  if (!s) return null;
  if (patch.name != null) s.name = cleanText(patch.name, 24) || s.name;
  if (patch.emoji != null) s.emoji = cleanText(patch.emoji, 8);
  if (patch.color != null) s.color = COLORS.indexOf(patch.color) !== -1 ? patch.color : "";
  if (patch.shared != null) {
    const want = patch.shared === true && canShare();
    if (s.shared && !want) unpublish(id);
    s.shared = want;
  }
  s.at = Date.now();
  persist(sets, id);
  return s;
}
export function saveItems(id, items) {
  ensureLegacy();
  const sets = load();
  const s = sets.find((x) => x.id === id);
  if (!s) return null;
  s.items = items.map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS);
  s.at = Date.now();
  persist(sets, id);
  return s;
}
export function deleteSet(id) {
  if (id === DEFAULT_ID) return false;
  ensureLegacy();
  const sets = load();
  const at = sets.findIndex((x) => x.id === id);
  if (at < 0) return false;
  const was = sets[at];
  sets.splice(at, 1);
  writeStore(storeKey(), sets);
  const uid = signedUid();
  if (uid) {
    const key = GUEST_KEY + "-del:uid:" + uid;
    let dels = [];
    try { dels = JSON.parse(lsGet(key) || "[]"); } catch (e) {}
    if (dels.indexOf(id) === -1) dels.push(id);
    lsSet(key, JSON.stringify(dels));
    if (was.shared) unpublish(id);
  }
  emit();
  schedulePush();
  return true;
}

/* ---------- cloud ---------- */

function toDb(s) {
  const out = {
    name: s.name,
    shared: s.shared === true,
    at: s.at || Date.now(),
    items: s.items.map((i) => {
      const row = { q: i.q, a: i.a, c: i.cat };
      const w = cleanWrong(i.wrong, i.a);
      if (w) row.w = w;
      if (i.t) row.t = i.t;
      return row;
    })
  };
  if (s.emoji) out.emoji = s.emoji;
  if (s.color) out.color = s.color;
  return out;
}
function unpublish(id) {
  const uid = signedUid();
  if (uid) dbRemove(ref(db, "sharedSets/" + uid + "/" + id)).catch(() => {});
}
function schedulePush() {
  if (!signedUid()) { cloud = "local"; return; }
  cloud = "pending";
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { syncCloud(); }, 700);
}

/* Merge this account's cloud sets with the phone's, upload what's newer,
   publish shared copies, and confirm by reading the cloud back. */
export function syncCloud() {
  queue = queue.then(runSync, runSync);
  return queue;
}
async function runSync() {
  const uid = signedUid();
  if (!uid) { cloud = "local"; return false; }
  try {
    watchFills();
    ensureLegacy();
    adoptGuest();
    const base = "users/" + uid + "/questionSets";
    const snap = await dbGet(ref(db, base));
    const remoteRaw = snap.val() || {};
    const remote = {};
    Object.keys(remoteRaw).forEach((id) => { const s = cleanSet(remoteRaw[id], id); if (s) remote[id] = s; });
    const delKey = GUEST_KEY + "-del:uid:" + uid;
    let dels = [];
    try { dels = JSON.parse(lsGet(delKey) || "[]"); } catch (e) {}
    const baseKey = GUEST_KEY + "-base:uid:" + uid;
    let synced = {};
    try { synced = JSON.parse(lsGet(baseKey) || "{}") || {}; } catch (e) {}
    const sets = load();
    const up = {};
    const out = [];
    const ids = {};
    sets.concat(Object.keys(remote).map((k) => remote[k])).forEach((s) => { ids[s.id] = 1; });
    Object.keys(ids).forEach((id) => {
      const l = sets.find((s) => s.id === id);
      const r = remote[id];
      if (dels.indexOf(id) !== -1) { if (r) up[id] = null; return; }
      if (l && !r) { out.push(l); up[id] = toDb(l); return; }
      if (r && !l) { out.push(r); return; }
      let pick = l;
      const baseKeys = synced[id] ? new Set(synced[id]) : null;
      const newer = r.at > l.at ? r : l;
      if (baseKeys) {
        /* Three-way: what was last synced decides whether a missing item was deleted or never there. */
        const rKeys = new Set(r.items.map(itemKey));
        const lKeys = new Set(l.items.map(itemKey));
        const rBy = {};
        r.items.forEach((i) => { rBy[itemKey(i)] = i; });
        const items = l.items.filter((i) => rKeys.has(itemKey(i)) || !baseKeys.has(itemKey(i))).map((i) => mergeItem(i, rBy[itemKey(i)]));
        r.items.forEach((i) => { if (!lKeys.has(itemKey(i)) && !baseKeys.has(itemKey(i)) && items.length < MAX_ITEMS) items.push(i); });
        pick = Object.assign({}, newer, { items: items });
        if (items.length !== l.items.length || items.some((i, n) => !l.items[n] || itemKey(l.items[n]) !== itemKey(i))) pick.at = Math.max(l.at, r.at, Date.now());
      } else if (id === DEFAULT_ID) {
        const items = union(l.items, r.items);
        pick = Object.assign({}, newer, { items: items });
        if (items.length !== l.items.length) pick.at = Math.max(l.at, r.at, Date.now());
      } else {
        pick = newer;
      }
      const same = pick.name === r.name && pick.emoji === r.emoji && (pick.color || "") === (r.color || "") && pick.shared === r.shared && pick.items.length === r.items.length && pick.items.every((i, n) => itemKey(r.items[n]) === itemKey(i) && extraSig(r.items[n]) === extraSig(i));
      if (!same) up[id] = toDb(pick);
      out.push(pick);
    });
    const kept = out.slice(0, MAX_SETS);
    const beforeMine = sets.find((s) => s.id === DEFAULT_ID);
    const afterMine = kept.find((s) => s.id === DEFAULT_ID);
    const mineChanged = !!afterMine && (!beforeMine || beforeMine.items.length !== afterMine.items.length);
    writeStore(storeKey(), kept);
    if (Object.keys(up).length) await dbUpdate(ref(db, base), up);
    /* Shared copies: write each shared set; unshared ones are removed when they're toggled or deleted. */
    for (let i = 0; i < kept.length; i += 1) {
      const s = kept[i];
      if (s.shared && s.items.length) await dbSet(ref(db, "sharedSets/" + uid + "/" + s.id), toDb(s));
    }
    const back = (await dbGet(ref(db, base))).val() || {};
    const okAll = kept.every((s) => {
      const r = back[s.id];
      return r && itemList(r.items).length === s.items.length;
    });
    if (dels.length) lsSet(delKey, "[]");
    if (!okAll) throw new Error("not confirmed");
    const nextBase = {};
    kept.forEach((k) => { nextBase[k.id] = k.items.map(itemKey); });
    lsSet(baseKey, JSON.stringify(nextBase));
    lsSet(GUEST_KEY + "-cloud:uid:" + uid, String(Date.now()));
    cloud = "synced";
    if (mineChanged) mirror(kept);
    emit();
    return true;
  } catch (e) {
    cloud = "error";
    emit();
    return false;
  }
}

/* ---------- rooms ---------- */

export function sharedIndex() {
  const out = {};
  if (!signedUid()) return out;
  listSets().forEach((s) => {
    if (!s.shared || !s.items.length) return;
    out[s.id] = { name: s.name, n: s.items.length };
    if (s.emoji) out[s.id].emoji = s.emoji;
  });
  return out;
}
/* Tell the room which shared sets this player brings. */
export function publishToRoom(code) {
  const uid = signedUid();
  if (!uid || !/^[A-Z]{4}$/.test(code || "")) return;
  const mine = ref(db, "roomSets/" + code + "/" + uid);
  const idx = sharedIndex();
  if (!Object.keys(idx).length) { dbRemove(mine).catch(() => {}); return; }
  onDisconnect(mine).remove().then(() => dbSet(mine, idx)).catch(() => {});
}
export function leaveRoomSets(code) {
  const uid = signedUid();
  if (!uid || !/^[A-Z]{4}$/.test(code || "")) return;
  const mine = ref(db, "roomSets/" + code + "/" + uid);
  onDisconnect(mine).cancel().catch(() => {});
  dbRemove(mine).catch(() => {});
}
export function watchRoomSets(code, cb) {
  return onValue(ref(db, "roomSets/" + code), (snap) => cb(snap.val() || {}), () => cb({}));
}
export async function loadShared(owner, id) {
  const snap = await dbGet(ref(db, "sharedSets/" + owner + "/" + id));
  const s = cleanSet(snap.val(), id);
  return s ? s.items : [];
}
export function myUid() { return signedUid(); }

/* ---------- fill-in-answers requests (bot-written choices) ---------- */

function newReqId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "r" + Array.prototype.map.call(bytes, (b) => (b % 36).toString(36)).join("");
}
export function fillState(setId) { return fill[setId] || null; }
export function watchFills() {
  if (fillUnsub) { try { fillUnsub(); } catch (e) {} fillUnsub = null; }
  Object.keys(fill).forEach((k) => { delete fill[k]; });
  const uid = signedUid();
  if (!uid) return;
  fillUnsub = onValue(ref(db, "users/" + uid + "/fillStatus"), (snap) => {
    const raw = snap.val() || {};
    Object.keys(fill).forEach((k) => { delete fill[k]; });
    Object.keys(raw).forEach((id) => {
      const row = raw[id];
      if (!row || typeof row !== "object") return;
      const status = row.status === "Ready" ? "Ready" : row.status === "pending" ? "pending" : "";
      if (!status) return;
      fill[id] = { rid: String(row.rid || ""), status: status, at: typeof row.at === "number" ? row.at : 0 };
    });
    emit();
  }, () => {});
}
export async function requestFill(id) {
  const uid = signedUid();
  const s = getSet(id);
  if (!uid) return { error: "sign-in" };
  if (!s || !s.items.length) return { error: "empty" };
  const have = fill[id];
  if (have && have.status === "pending") return have;
  const rid = newReqId();
  const at = Date.now();
  const path = "users/" + uid + "/questionSets/" + id;
  try {
    await dbSet(ref(db, "fillRequests/" + rid), { uid: uid, setId: id, status: "pending", at: at, path: path });
    await dbSet(ref(db, "users/" + uid + "/fillStatus/" + id), { rid: rid, status: "pending", at: at });
    fill[id] = { rid: rid, status: "pending", at: at };
    emit();
    return fill[id];
  } catch (err) {
    return { error: "write" };
  }
}
