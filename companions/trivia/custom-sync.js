/* Backup My Questions to the Realtime Database.
   Local storage (gn-trivia-custom) stays the working copy. This module
   mirrors the full list to the cloud whenever it is written, and on load
   restores or merges a cloud copy. Merge is by question id (if present)
   or question text, so later question-set work can add ids without a
   format break. Never replaces a non-empty local list with an empty
   cloud copy. */

export const CUSTOM_KEY = "gn-trivia-custom";
export const CUSTOM_MAX = 200;
const Q_MAX = 300;
const A_MAX = 200;
const ID_MAX = 64;
const CAT_MAX = 16;
const GUEST_RE = /^[a-f0-9]{16}$/;

export function cleanText(value, max) {
  return String(value || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function normalizeItem(item) {
  if (!item || typeof item !== "object") return null;
  const q = cleanText(item.q, Q_MAX);
  const a = cleanText(item.a, A_MAX);
  if (!q || !a) return null;
  const out = { q: q, a: a };
  const cat = cleanText(item.cat, CAT_MAX);
  out.cat = cat || "wild";
  const id = cleanText(item.id, ID_MAX);
  if (id) out.id = id;
  return out;
}

export function asList(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    return Object.keys(value).sort(function (a, b) {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
      return a < b ? -1 : a > b ? 1 : 0;
    }).map(function (key) { return value[key]; });
  }
  return [];
}

export function normalizeList(list) {
  const out = [];
  const seen = new Set();
  asList(list).forEach(function (raw) {
    const item = normalizeItem(raw);
    if (!item) return;
    const key = itemKey(item);
    if (seen.has(key) || seen.has(textKey(item))) return;
    seen.add(key);
    seen.add(textKey(item));
    out.push(item);
  });
  return out.slice(0, CUSTOM_MAX);
}

export function itemKey(item) {
  if (item && item.id) return "id:" + item.id;
  return textKey(item);
}

export function textKey(item) {
  return "q:" + String(item && item.q || "").toLowerCase();
}

/* Local items first (this phone's latest edits win on the same id or
   question text). Cloud-only items are appended. An empty cloud copy
   never wipes a non-empty local list. An empty local list is restored
   from the cloud. */
export function mergeLists(local, cloud) {
  const loc = normalizeList(local);
  const rem = normalizeList(cloud);
  if (!loc.length) return rem;
  if (!rem.length) return loc;
  const out = loc.slice();
  const seen = new Set();
  out.forEach(function (item) {
    seen.add(itemKey(item));
    seen.add(textKey(item));
  });
  rem.forEach(function (item) {
    if (out.length >= CUSTOM_MAX) return;
    const key = itemKey(item);
    const text = textKey(item);
    if (seen.has(key) || seen.has(text)) return;
    seen.add(key);
    seen.add(text);
    out.push(item);
  });
  return out;
}

export function listsEqual(a, b) {
  return JSON.stringify(normalizeList(a)) === JSON.stringify(normalizeList(b));
}

export function itemsFromSnap(val) {
  if (!val || typeof val !== "object") return [];
  return normalizeList(val.items);
}

export function payloadFromList(list, now) {
  const items = normalizeList(list);
  const body = { v: 1, updatedAt: typeof now === "number" ? now : Date.now() };
  if (items.length) body.items = items;
  return body;
}

/* Signed-in accounts (not anonymous) use users/{uid}/triviaCustom.
   Guests use guests/{gn-guest-id}/triviaCustom. If a guest later signs
   in, we still read the old guest path and the new user path, then
   write the merged list to the signed-in path. */
export function primaryPath(user, guestId) {
  if (user && user.uid && !user.isAnonymous) return "users/" + user.uid + "/triviaCustom";
  if (guestId && GUEST_RE.test(guestId)) return "guests/" + guestId + "/triviaCustom";
  if (user && user.uid) return "users/" + user.uid + "/triviaCustom";
  return null;
}

export function readPaths(user, guestId) {
  const paths = [];
  const seen = new Set();
  function add(path) {
    if (!path || seen.has(path)) return;
    seen.add(path);
    paths.push(path);
  }
  add(primaryPath(user, guestId));
  if (user && user.uid) add("users/" + user.uid + "/triviaCustom");
  if (guestId && GUEST_RE.test(guestId)) add("guests/" + guestId + "/triviaCustom");
  return paths;
}

export function isGuestPath(path) {
  return typeof path === "string" && path.indexOf("guests/") === 0;
}

export function guestRootFromPath(path) {
  const match = /^guests\/([a-f0-9]{16})(?:\/|$)/.exec(path || "");
  return match ? "guests/" + match[1] : null;
}

export async function syncCustom(opts) {
  const getLocal = opts.getLocal;
  const setLocal = opts.setLocal;
  const getCloud = opts.getCloud;
  const setCloud = opts.setCloud;
  const user = opts.user;
  const guestId = opts.guestId;
  const now = opts.now;
  const primary = primaryPath(user, guestId);
  const local = normalizeList(getLocal());
  let cloud = [];
  const pathItems = {};
  const paths = readPaths(user, guestId);
  for (let i = 0; i < paths.length; i += 1) {
    const path = paths[i];
    let items = [];
    try { items = itemsFromSnap(await getCloud(path)); }
    catch (e) { items = []; }
    pathItems[path] = items;
    cloud = mergeLists(cloud, items);
  }
  const merged = mergeLists(local, cloud);
  let localChanged = false;
  if (!listsEqual(merged, local)) {
    setLocal(merged);
    localChanged = true;
  }
  let uploaded = false;
  if (primary && !listsEqual(merged, pathItems[primary] || [])) {
    await setCloud(primary, payloadFromList(merged, now), user);
    uploaded = true;
  }
  return { merged: merged, localChanged: localChanged, uploaded: uploaded, path: primary };
}
