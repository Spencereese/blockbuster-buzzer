/* Phone lobby (rooms/{code}, game "lobby").
   - ?room=CODE: join that room (from the TV's QR, the home Join box, or a
     TV game's Back calling the phones over).
   - no room: this phone hosts a fresh lobby (the home TV button), so it
     can Cast/AirPlay it or have a TV browser type its code.
   First phone in is the host. The host picks a game: with a TV it asks the
   TV (lobby/pick) and the TV switches the room; with no TV this phone
   switches it. Either way the room keeps its code and everyone follows
   room.game to the game's page. With a TV on, the host also gets a remote
   (lobby/key) for the TV picker, since a Cast/AirPlay screen has no remote. */
import { db, auth, ensureUser, displayName, cleanName, iconField, EMULATOR } from "../../auth.js";
import { ref, get, set, update, onValue, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import { autoHost, joinHost } from "../hostsync.js";
import { quickHostRoom, paintTvSlot, normalizeCode, INIT, settledUid } from "../quickhost.js";

const GAMES = ["trivia", "roadtrip", "wheel", "close", "survey", "charades", "dialin", "doodle", "punchline", "priorities", "mole", "wtj", "ridgefire", "blockbuster", "take5tv", "vault", "blitz", "wagers", "words", "halls", "dungeons", "ringout"];
/* Ring Out art lives with the game, not in picker-art/. */
const CARD_ART = { ringout: "../../companions/ringout/picker/card.jpg" };
function lobbyCard(id) { return CARD_ART[id] || ("../../picker-art/" + id + "-card.jpg"); }
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const COLORS = ["#ff8a5b", "#7ad0ff", "#c9a6ff", "#ffd166", "#7be0a8", "#ff8fb1", "#9bb4ff", "#f4a261"];
const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "miss", "miss-title", "name-form", "name-in", "room", "qr", "code", "who", "qh-slot", "ontv", "pad", "games", "wait", "night", "end-night", "cup-link"].forEach((id) => { els[id] = $(id); });

let uid = "";
let code = "";
let room = null;
let myName = "";
let offset = 0;
let leaving = false;
let wantHost = false;
onValue(ref(db, ".info/serverTimeOffset"), (s) => { const v = s.val(); offset = typeof v === "number" ? v : 0; });
const now = () => Date.now() + offset;
const isHost = () => !!(room && room.hostId === uid);
const expired = (d) => d && typeof d.createdAt === "number" && d.createdAt < now() - TWELVE_HOURS;
/* The TV that opened this lobby stopped checking in (it left the page). */
const tvAway = (d) => !!(window.GnLife && window.GnLife.tvAway && window.GnLife.tvAway(d, now));
/* tvSeen only changes while the TV is there, so re-check on a timer. */
setInterval(() => {
  if (!room || !code || leaving) return;
  if (tvAway(room) && !(room.life && room.life.closed)) { setError("That room has ended."); els.room.hidden = true; }
}, 5000);
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function setError(t) { els.error.textContent = t || ""; }
function showMiss(text) {
  els.connect.hidden = true;
  if (els["name-form"]) els["name-form"].hidden = true;
  if (els.room) els.room.hidden = true;
  setError("");
  if (els["miss-title"]) els["miss-title"].textContent = text || "No room.";
  if (els.miss) els.miss.hidden = false;
}
function title(id) { const c = (window.HUB.companions || []).find((x) => x.id === id); return c ? c.title : id; }
function toneStyle(id) {
  const c = (window.HUB.companions || []).find((x) => x.id === id);
  const t = (c && c.theme) || {};
  const bg = t.cardBg || (t.markFrom && t.markTo ? "linear-gradient(160deg," + t.markFrom + " 0%," + t.markTo + " 100%)" : (t.bg || ""));
  return bg ? ' style="background:' + String(bg).replace(/["'<>]/g, "") + '"' : "";
}
function missImg(img) {
  if (!img || img.getAttribute("data-miss") === "1") return;
  img.setAttribute("data-miss", "1");
  img.onload = null;
  img.onerror = null;
  img.removeAttribute("src");
  if (img.parentNode && img.parentNode.classList) img.parentNode.classList.add("is-miss");
}
function armImages(root) {
  (root || document).querySelectorAll("img[data-src]").forEach((img) => {
    if (img.getAttribute("data-armed") === "1") return;
    img.setAttribute("data-armed", "1");
    const src = img.getAttribute("data-src") || "";
    if (!src) { missImg(img); return; }
    img.onload = () => { if (!img.naturalWidth) { missImg(img); return; } if (img.parentNode && img.parentNode.classList) img.parentNode.classList.add("is-ready"); };
    img.onerror = () => missImg(img);
    img.src = src;
  });
}

function joinUrl(c) {
  const u = new URL("./", location.href);
  u.search = "";
  u.searchParams.set("room", c);
  if (EMULATOR) u.searchParams.set("emu", "1");
  return u.href;
}
let qrFor = "";
function drawQr(text) {
  if (qrFor === text || typeof window.qrcode !== "function") return;
  const qr = window.qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), q = 2, total = n + q * 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + q) + " " + (r + q) + "h1v1h-1z";
  els.qr.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" shape-rendering="crispEdges" aria-hidden="true"><rect width="' + total + '" height="' + total + '" fill="#fff"/><path d="' + d + '" fill="#0b0a10"/></svg>';
  els.qr.setAttribute("data-url", text);
  qrFor = text;
}

/* ---------- follow the room's game ---------- */
function gameUrl(game) {
  const hop = window.HUB.hop && window.HUB.hop(game, location.href, code, myName, EMULATOR);
  if (hop) return hop;
  const u = new URL("../" + game + "/index.html", location.href);
  u.searchParams.set("room", code);
  if (myName) u.searchParams.set("name", myName);
  if (EMULATOR) u.searchParams.set("emu", "1");
  return u.href;
}
function follow(game) {
  if (leaving || GAMES.indexOf(game) === -1) return;
  leaving = true;
  location.replace(gameUrl(game));
}

/* ---------- render ---------- */
function players() {
  const p = (room && room.players) || {};
  return Object.keys(p).filter((k) => p[k] && p[k].name && p[k].name !== "Driver").map((k) => ({ id: k, name: String(p[k].name), icon: p[k].icon || "", joined: p[k].joined || 0 }))
    .sort((a, b) => (a.joined - b.joined) || (a.id < b.id ? -1 : 1));
}
let gamesFor = "";
function render() {
  els.connect.hidden = true;
  els["name-form"].hidden = true;
  setError("");
  els.room.hidden = false;
  els.code.textContent = code;
  drawQr(joinUrl(code));
  els.who.innerHTML = players().map((p, i) =>
    '<li class="' + (p.id === room.hostId ? "is-host " : "") + (p.id === uid ? "is-me" : "") + '"><i style="background:' + COLORS[i % COLORS.length] + '"></i><b>' +
    esc(p.name) + "</b></li>").join("");
  const host = isHost();
  const tv = !!room.tvId;
  els.ontv.hidden = !tv;
  els.pad.hidden = !(host && tv);
  els.night.hidden = !code;
  els["end-night"].hidden = !(host && tv);
  els["cup-link"].href = "../../cup.html?room=" + code;
  els.games.hidden = !host;
  els.wait.hidden = host;
  paintTvSlot(els["qh-slot"], host && !tv, { getCode: () => code, hasTv: () => !!(room && room.tvId) });
  if (window.GnHouse) {
    window.GnHouse.adopt(room.house);
    window.GnHouse.mountPhone({
      host, anchor: els.room, room: () => room,
      save: (next) => update(ref(db, "rooms/" + code + "/house"), next || {}),
      savePatch: (part) => update(ref(db, "rooms/" + code + "/house"), part || {}),
      drop: (pid) => set(ref(db, "rooms/" + code + "/players/" + pid), null)
    });
  }
  const key = host + "|" + tv;
  if (host && gamesFor !== key) {
    gamesFor = key;
    els.games.innerHTML = GAMES.map((id) => '<button type="button" class="lb-game" data-game="' + id + '" aria-label="' + esc(title(id)) + '"><img alt="" data-src="' + lobbyCard(id) + '"><span class="lb-fallback"' + toneStyle(id) + "><i></i><b>" + esc(title(id)) + "</b></span></button>").join("");
    armImages(els.games);
  }
}

/* ---------- host actions ---------- */
let n = 0;
function tick() { n = Math.max(n + 1, now()); return n; }
async function pick(id) {
  if (!isHost() || leaving) return;
  if (room.tvId) {
    await set(ref(db, "rooms/" + code + "/lobby/pick"), { id, n: tick() }).catch(() => setError("Couldn't reach the TV."));
    return;
  }
  /* No TV: this phone switches the room itself, same code. */
  const patch = Object.assign({ game: id, lobby: null }, INIT[id] || {});
  try { await update(ref(db, "rooms/" + code), patch); } catch (e) { setError("Couldn't start that game."); }
}
function key(k) {
  if (!isHost() || !room.tvId) return;
  set(ref(db, "rooms/" + code + "/lobby/key"), { k, n: tick() }).catch(() => {});
  try { if (window.GnLife && window.GnLife.vibe) window.GnLife.vibe(8); } catch (e) {}
}
els.games.addEventListener("click", (e) => {
  const b = e.target.closest("[data-game]");
  if (b) { b.disabled = true; pick(b.getAttribute("data-game")).finally(() => { b.disabled = false; }); }
});
els.pad.addEventListener("click", (e) => {
  const b = e.target.closest("[data-k]");
  if (b) key(b.getAttribute("data-k"));
});
els["end-night"].addEventListener("click", () => {
  if (!isHost() || !code) return;
  set(ref(db, "rooms/" + code + "/lobby/stage"), "endnight").catch(() => setError("Couldn't reach the TV."));
});

/* ---------- join ---------- */
function lifeSync() {
  if (!window.GnLife || !room) return;
  window.GnLife.sync(room, {
    side: "phone", code, uid, game: "lobby", stage: "lobby", inGame: false, over: false, isHost: isHost(), name: myName,
    write: (patch) => update(ref(db, "rooms/" + code), patch), now
  });
}
let unwatch = null;
function watch() {
  if (unwatch) { unwatch(); unwatch = null; }
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    const d = snap.val();
    if (!d || expired(d)) { showMiss("That room has ended."); return; }
    room = d;
    if (window.GnHouse) window.GnHouse.onRoom(d);
    lifeSync();
    if (tvAway(d) && !(d.life && d.life.closed)) { setError("That room has ended."); els.room.hidden = true; return; }
    if (d.life && d.life.closed) return;
    if (d.game && d.game !== "lobby") { follow(d.game); return; }
    if (myName && window.GnHouse && window.GnHouse.blockJoin(myName, d.players, uid, d.house) === "kicked") {
      window.GnHouse.showKicked(myName);
      els.room.hidden = true;
      els["name-form"].hidden = true;
      return;
    }
    if (window.GnHouse && window.GnHouse.kickedShown()) window.GnHouse.hideKicked();
    if (!d.players || !d.players[uid] || !d.players[uid].name) {
      if (!els["name-form"].hidden) return;
      joinMe().catch(() => {});
      return;
    }
    claimHost();
    if (wantHost && room && room.hostId !== uid) takeReservedHost();
    render();
  });
}
function nameTaken(players, name) {
  const want = cleanName(name).toLowerCase();
  if (!want) return false;
  return Object.keys(players || {}).some((pid) => {
    if (pid === uid) return false;
    const row = players[pid] || {};
    if (row.on === false) return false;
    return cleanName(row.name).toLowerCase() === want;
  });
}
let joining = false;
async function joinMe() {
  if (joining) return;
  joining = true;
  try {
    for (;;) {
      const liveSnap = await get(ref(db, "rooms/" + code));
      const live = liveSnap.val() || room || {};
      if (live.house) room = Object.assign({}, room || {}, live);
      if (window.GnHouse) window.GnHouse.adopt(live.house);
      if (window.GnHouse && window.GnHouse.blockJoin(myName, {}, uid, live.house) === "kicked") {
        window.GnHouse.showKicked(myName);
        els.room.hidden = true;
        els["name-form"].hidden = true;
        return;
      }
      const open = window.GnHouse && window.GnHouse.rules().unique === false;
      if (open || !nameTaken(live.players, myName)) break;
      setError("That name is taken.");
      els.connect.hidden = true;
      els.room.hidden = true;
      myName = await askName();
      setError("");
    }
    const mine = ref(db, "rooms/" + code + "/players/" + uid);
    const prev = (await get(mine)).val();
    await set(mine, Object.assign({ name: myName, joined: prev && typeof prev.joined === "number" ? prev.joined : serverTimestamp() }, iconField()));
    els["name-form"].hidden = true;
  } finally {
    joining = false;
  }
}
/* Nobody hosting (no host, or the host left): the first person in line takes
   it, by compare-and-set. A host who is only asleep keeps the seat. */
let claiming = false;
async function claimHost() {
  if (claiming || !room) return;
  claiming = true;
  try { await autoHost(code, uid, room, now()); } catch (e) {} finally { claiming = false; }
}
async function takeReservedHost() {
  if (!wantHost || !room || !code || !uid) return;
  try { await joinHost(code, uid, room); } catch (e) {}
}
async function enter(c) {
  const snap = await get(ref(db, "rooms/" + c));
  const d = snap.val();
  if (!d || expired(d) || (d.life && d.life.closed) || tvAway(d)) { showMiss("No room with that code."); return; }
  code = c;
  if (d.game !== "lobby") { follow(d.game); return; }
  try { localStorage.setItem("gn-player-lobby", JSON.stringify({ code, name: myName })); } catch (e) {}
  room = d;
  await joinMe();
  watch();
}
let nameWait = null;
els["name-form"].addEventListener("submit", (e) => {
  e.preventDefault();
  const v = cleanName(els["name-in"].value);
  if (!v) return;
  myName = v;
  if (nameWait) { const done = nameWait; nameWait = null; done(v); return; }
  joinMe().catch(() => setError("Couldn't join. Try again."));
});
function askName() {
  return new Promise((resolve) => {
    nameWait = resolve;
    els.connect.hidden = true;
    els["name-form"].hidden = false;
    els["name-in"].focus();
  });
}

async function boot() {
  await ensureUser().catch(() => {});
  uid = await settledUid();
  if (!uid) { els.connect.hidden = true; setError("Couldn't connect. Check your internet."); return; }
  const p = new URLSearchParams(location.search);
  const c = normalizeCode(p.get("room") || p.get("code"));
  myName = cleanName(p.get("name") || displayName() || "");
  if (!myName) {
    try {
      const saved = JSON.parse(localStorage.getItem("gn-player-lobby") || "null");
      if (saved && saved.name) myName = cleanName(saved.name);
    } catch (e) {}
  }
  if (!myName) {
    try { myName = cleanName(localStorage.getItem("gn-road-name") || localStorage.getItem("gn-display-name") || ""); } catch (e2) {}
  }
  if (!myName) myName = await askName();
  wantHost = p.get("host") === "1";
  try {
    if (c.length === 4) await enter(c);
    else {
      const next = await quickHostRoom("lobby");
      try { history.replaceState(null, "", location.pathname + "?room=" + next + (EMULATOR ? "&emu=1" : "")); } catch (e) {}
      await enter(next);
    }
  } catch (e) {
    els.connect.hidden = true;
    setError("Couldn't connect. Check your internet.");
  }
}
window.addEventListener("pageshow", () => {
  if (!code || leaving) return;
  watch();
});
boot();
