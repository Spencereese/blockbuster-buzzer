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
import { ref, get, set, update, remove, onValue, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import { autoHost, joinHost, claimSeat, markOnline, markAway, markLeaving } from "../hostsync.js";
import { quickHostRoom, paintTvSlot, normalizeCode as hostNormalize, INIT, settledUid } from "../quickhost.js";

function normalizeCode(value) {
  if (window.GnPlayers && window.GnPlayers.normalizeCode) return window.GnPlayers.normalizeCode(value, window.GnPlayers.JOIN_ALPHABET);
  return hostNormalize(value);
}
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function withRetry(kind, fn) {
  const P = window.GnPlayers;
  let last = null;
  for (let attempt = 0; attempt <= 4; attempt += 1) {
    try { return await fn(); }
    catch (e) {
      last = e;
      if (!P || !P.shouldRetry(attempt, 4, e)) break;
      setError(P.retryMessage(attempt, kind));
      await sleep(P.retryWait(attempt));
    }
  }
  throw last || new Error("Couldn't connect. Check your internet.");
}

/* Room values the database rules allow. Trivia modes stay game "trivia". */
const FOLLOW = ["trivia", "roadtrip", "wheel", "close", "survey", "charades", "dialin", "doodle", "punchline", "priorities", "mole", "wtj", "ridgefire", "blockbuster", "take5tv", "vault", "blitz", "wagers", "words", "halls", "dungeons", "ringout"];
const SHELVES = [
  { id: "trivia", label: "Trivia" },
  { id: "party", label: "Party" },
  { id: "drawing", label: "Drawing" },
  { id: "action", label: "Action" },
  { id: "word", label: "Word" },
  { id: "strategy", label: "Strategy" }
];
const TRIVIA_MODE = { quiz: "answer", pursuit: "pursuit", likely: "vote", fibhunt: "fib" };
const TRIVIA_PACK = { quiz: "Quiz", pursuit: "Pursuit", likely: "Most Likely To", fibhunt: "Fib Hunt" };
/* Ring Out and Crypt Quest art lives with the game, not in picker-art/. */
const CARD_ART = {
  ringout: "../../companions/ringout/picker/card.jpg",
  dungeons: "../../companions/dungeons/picker/card.jpg"
};
function lobbyCard(id) { return CARD_ART[id] || ("../../picker-art/" + id + "-card.jpg"); }
function companionOf(id) {
  const list = (window.HUB && window.HUB.companions) || [];
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
function hasTvPage(id) {
  if (id === "trivia" || id === "blockbuster" || id === "take5tv" || id === "words" || id === "halls") return true;
  if (TRIVIA_MODE[id]) return true;
  return FOLLOW.indexOf(id) !== -1;
}
function tvCapable(game) {
  if (!game || game.category !== "game" || game.menu === false || game.ready === false) return false;
  return !!(game.needsTv || hasTvPage(game.id) || game.engine === "trivia" || game.play);
}
function lobbyTvGames() {
  const order = (window.HUB && window.HUB.GAMES) || [];
  const ids = [];
  order.forEach((id) => {
    if (tvCapable(companionOf(id)) && ids.indexOf(id) === -1) ids.push(id);
  });
  ((window.HUB && window.HUB.companions) || []).forEach((game) => {
    if (tvCapable(game) && ids.indexOf(game.id) === -1) ids.push(game.id);
  });
  return ids;
}
function lobbyTvGroups() {
  const ids = lobbyTvGames();
  const groups = [];
  SHELVES.forEach((shelf) => {
    const row = ids.filter((id) => {
      const game = companionOf(id);
      return game && game.shelf === shelf.id;
    });
    if (row.length) groups.push({ shelf: shelf.id, label: shelf.label, ids: row });
  });
  return groups;
}
function roomGame(id) {
  if (id === "roadtrip") return "close";
  if (TRIVIA_MODE[id]) return "trivia";
  return id;
}
function triviaSeed(mode, pack) {
  return { phase: "locked", round: 1, trivia: { mode: mode, stage: "lobby", n: 0, attempt: 0, open: false, pts: 1, pack: pack } };
}
function seedPick(id) {
  if (id === "trivia") return triviaSeed("answer", "Movie Night");
  if (TRIVIA_MODE[id]) return triviaSeed(TRIVIA_MODE[id], TRIVIA_PACK[id]);
  if (id === "roadtrip") {
    return {
      close: {
        g: { stage: "lobby", s: '{"kind":"road","v":1,"ph":"wait","rounds":8,"id":0,"sc":{}}', a: 0 },
        cfg: { pack: "mix", rounds: 8, tw: true }
      }
    };
  }
  if (id === "mole") return { mole: { g: { stage: "lobby" }, cfg: { rounds: 3, clues: "typed", timer: 120, two: 1, bots: 0 } } };
  if (id === "dungeons") return { dungeons: { stage: "lobby" } };
  if (id === "ringout") return { ringout: { stage: "lobby", bots: 0 } };
  return INIT[id] || INIT[roomGame(id)] || {};
}
function menuHref(id) {
  const game = companionOf(id);
  const href = (game && game.href) || ("companions/" + id + "/index.html");
  return new URL("../../" + href, location.href).href;
}
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const COLORS = ["#ff8a5b", "#7ad0ff", "#c9a6ff", "#ffd166", "#7be0a8", "#ff8fb1", "#9bb4ff", "#f4a261"];
const $ = (id) => document.getElementById(id);
const els = {};
["connect", "error", "miss", "miss-title", "name-form", "name-in", "room", "qr", "code", "who", "qh-slot", "ontv", "pad", "pad-cap", "games", "wait", "playlist-btn", "night", "end-night", "cup-link"].forEach((id) => { els[id] = $(id); });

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
  if (leaving || FOLLOW.indexOf(game) === -1) return;
  leaving = true;
  location.replace(gameUrl(game));
}

/* ---------- render ---------- */
function players() {
  if (window.GnPlayers) return window.GnPlayers.visible((room && room.players) || {}, now());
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
  const host = isHost();
  const tv = !!room.tvId;
  els.who.innerHTML = players().map((p, i) => {
    const canDrop = window.GnPlayers && window.GnPlayers.canRemove(uid, room.hostId, p.id, tv);
    return '<li class="' + (p.id === room.hostId ? "is-host " : "") + (p.id === uid ? "is-me" : "") + '"><i style="background:' + COLORS[i % COLORS.length] + '"></i><b>' +
      esc(p.name) + "</b>" + (canDrop ? '<button type="button" class="lb-remove" data-remove="' + esc(p.id) + '" aria-label="Remove ' + esc(p.name) + '">Remove</button>' : "") + "</li>";
  }).join("");
  els.ontv.hidden = !tv;
  els.pad.hidden = !(host && tv);
  if (els["pad-cap"]) els["pad-cap"].hidden = els.pad.hidden;
  els.games.classList.toggle("is-guest", !host);
  els.night.hidden = !code;
  els["end-night"].hidden = !(host && tv);
  els["cup-link"].href = "../../cup.html?room=" + code;
  els.games.hidden = false;
  els.wait.hidden = host;
  if (els["playlist-btn"]) els["playlist-btn"].hidden = !host;
  els.wait.textContent = "Host picks";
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
  if (gamesFor !== key) {
    gamesFor = key;
    els.games.innerHTML = lobbyTvGroups().map((group) =>
      '<h2 class="lb-shelf">' + esc(group.label) + '</h2><div class="lb-shelf-grid">' +
      group.ids.map((id) => '<button type="button" class="lb-game" data-game="' + id + '"' + (host ? "" : " disabled") + ' aria-label="' + esc(title(id)) + '"><img alt="" data-src="' + lobbyCard(id) + '"><span class="lb-fallback"' + toneStyle(id) + "><i></i><b>" + esc(title(id)) + "</b></span></button>").join("") +
      "</div>"
    ).join("");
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
  /* No TV: this phone switches the room itself, same code.
     Trivia modes stay game "trivia". A game the room cannot host opens
     the same page the home menu uses. */
  const game = roomGame(id);
  if (FOLLOW.indexOf(game) === -1) {
    leaving = true;
    location.replace(menuHref(id));
    return;
  }
  const patch = Object.assign({ game: game, lobby: null }, seedPick(id));
  if (room && room.playlist) patch.playlist = null;
  try { await update(ref(db, "rooms/" + code), patch); } catch (e) { setError("Couldn't start that game."); }
}
function key(k) {
  if (!isHost() || !room.tvId) return;
  set(ref(db, "rooms/" + code + "/lobby/key"), { k, n: tick() }).catch(() => {});
  try { if (window.GnLife && window.GnLife.vibe) window.GnLife.vibe(8); } catch (e) {}
}
els.games.addEventListener("click", (e) => {
  const b = e.target.closest("[data-game]");
  if (!b || !isHost()) return;
  b.disabled = true;
  pick(b.getAttribute("data-game")).finally(() => { b.disabled = false; });
});
els.pad.addEventListener("click", (e) => {
  const b = e.target.closest("[data-k]");
  if (b) key(b.getAttribute("data-k"));
});
if (els["playlist-btn"]) {
  els["playlist-btn"].addEventListener("click", () => {
    if (!isHost() || !window.GnPlaylist) return;
    window.GnPlaylist.openPhonePicker();
  });
}
els["end-night"].addEventListener("click", () => {
  if (!isHost() || !code) return;
  set(ref(db, "rooms/" + code + "/lobby/stage"), "endnight").catch(() => setError("Couldn't reach the TV."));
});
els.who.addEventListener("click", (e) => {
  const b = e.target.closest("[data-remove]");
  if (!b || !isHost() || !room || !room.tvId) return;
  const pid = b.getAttribute("data-remove") || "";
  const row = room.players && room.players[pid];
  const name = row && row.name ? String(row.name) : "this player";
  if (!pid || pid === uid) return;
  if (!window.confirm("Remove " + name + " from the room?")) return;
  remove(ref(db, "rooms/" + code + "/players/" + pid)).catch(() => setError("Couldn't remove that player."));
});

/* ---------- join ---------- */
function lifeSync() {
  if (!room) return;
  const ctx = {
    side: "phone", code, uid, game: "lobby", stage: "lobby", inGame: false, over: false, isHost: isHost(), name: myName,
    write: (patch) => update(ref(db, "rooms/" + code), patch),
    patchRoom: (patch) => update(ref(db, "rooms/" + code), patch),
    txPlaylist: (reducer, onDone) => {
      runTransaction(ref(db, "rooms/" + code + "/playlist"), (cur) => reducer(cur)).then((res) => {
        if (res && res.committed && onDone) onDone(res.snapshot ? res.snapshot.val() : null);
      }, () => {});
    },
    now
  };
  if (window.GnLife) window.GnLife.sync(room, ctx);
  if (window.GnPlaylist) window.GnPlaylist.sync(room, ctx);
}
let unwatch = null;
let seated = false;
function watch() {
  if (unwatch) { unwatch(); unwatch = null; }
  unwatch = onValue(ref(db, "rooms/" + code), (snap) => {
    const d = snap.val();
    if (!d || expired(d)) { showMiss("That room has ended."); return; }
    room = d;
    if (window.GnHouse) window.GnHouse.onRoom(d);
    if (window.GnPlaylist && window.GnPlaylist.recoverTransition &&
        window.GnPlaylist.recoverTransition(d, code, uid,
          (patch) => update(ref(db, "rooms/" + code), patch),
          () => { if (!leaving) watch(); })) return;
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
      if (seated) {
        seated = false;
        markLeaving(code, uid);
        showMiss("You were removed.");
        return;
      }
      if (!els["name-form"].hidden) return;
      joinMe().catch(() => {});
      return;
    }
    seated = true;
    claimHost();
    if (wantHost && room && room.hostId !== uid) takeReservedHost();
    render();
  });
}
function nameTaken(players, name) {
  if (window.GnPlayers) return window.GnPlayers.plan(players, name, uid, now()).kind === "taken";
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
    const prev = ((await withRetry("join", () => get(ref(db, "rooms/" + code + "/players/" + uid)))).val()) || {};
    const claimed = await withRetry("join", () => claimSeat(code, uid, myName, {
      now: now(),
      unique: !(window.GnHouse && window.GnHouse.rules().unique === false),
      row: Object.assign({ joined: typeof prev.joined === "number" ? prev.joined : serverTimestamp() }, iconField())
    }));
    if (!claimed.ok && claimed.taken) {
      setError("That name is taken.");
      els.connect.hidden = true;
      els.room.hidden = true;
      myName = await askName();
      setError("");
      joining = false;
      return joinMe();
    }
    seated = true;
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
  const snap = await withRetry("join", () => get(ref(db, "rooms/" + c)));
  const d = snap.val();
  if (!d || expired(d) || (d.life && d.life.closed) || tvAway(d)) { showMiss("No room with that code."); return; }
  code = c;
  if (window.GnPlaylist && window.GnPlaylist.recoverTransition &&
      window.GnPlaylist.recoverTransition(d, code, uid,
        (patch) => update(ref(db, "rooms/" + c), patch),
        () => { if (!leaving) enter(c); })) return;
  if (d.game !== "lobby") { follow(d.game); return; }
  /* Same uid after a kill keeps the seat. A new uid with the same name
     takes over a stale seat in joinMe. */
  if (d.players && d.players[uid] && d.players[uid].name) myName = cleanName(d.players[uid].name) || myName;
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
  try {
    await withRetry("auth", () => ensureUser());
  } catch (e) {
    els.connect.hidden = true;
    setError(/too.?many/i.test(String(e && (e.code || e.message) || "")) ? "Too many sign-ins from this network. Wait a few minutes and try again." : "Couldn't connect. Check your internet.");
    return;
  }
  uid = await settledUid();
  if (!uid) {
    try { await withRetry("auth", () => ensureUser()); uid = await settledUid(); } catch (e2) {}
  }
  if (!uid) { els.connect.hidden = true; setError("Couldn't connect. Check your internet."); return; }
  const p = new URLSearchParams(location.search);
  let c = normalizeCode(p.get("room") || p.get("code"));
  myName = cleanName(p.get("name") || displayName() || "");
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("gn-player-lobby") || "null"); } catch (e) { saved = null; }
  if (!myName && saved && saved.name) myName = cleanName(saved.name);
  if (!myName) {
    try { myName = cleanName(localStorage.getItem("gn-road-name") || localStorage.getItem("gn-display-name") || ""); } catch (e2) {}
  }
  /* QR and typed ?room= land straight in that room. */
  if (!myName && c.length === 4) myName = await askName();
  if (!myName) myName = await askName();
  wantHost = p.get("host") === "1";
  try {
    if (c.length === 4) await enter(c);
    else {
      const next = await withRetry("create", () => quickHostRoom("lobby"));
      try { history.replaceState(null, "", location.pathname + "?room=" + next + (EMULATOR ? "&emu=1" : "")); } catch (e) {}
      await enter(next);
    }
  } catch (e) {
    els.connect.hidden = true;
    setError((e && e.message && /no room|taken|removed/i.test(e.message)) ? e.message : "Couldn't join. Check the code and try again.");
  }
}
window.addEventListener("pageshow", () => {
  if (!code || leaving) return;
  watch();
  if (seated) markOnline(code, uid);
});
document.addEventListener("visibilitychange", () => {
  if (!code || !uid || leaving || !seated) return;
  if (document.visibilityState === "hidden") markAway(code, uid);
  else markOnline(code, uid);
});
window.addEventListener("pagehide", () => {
  if (!code || !uid || leaving || !seated) return;
  markAway(code, uid);
});
setInterval(() => {
  if (!room || !code || leaving || els.room.hidden) return;
  render();
}, 15000);
boot();
