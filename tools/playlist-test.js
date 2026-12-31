/* Game Night Playlist Mode tests.
   node tools/playlist-test.js

   Covers:
   - Lineup selection for 2, 4, and 8 players at 1h, 2h, and evening
   - No repeats before the eligible pool is exhausted
   - Quick easy opener, strong finisher, varied types back to back
   - Finish detection (isGameOver) for every included game
   - Time-budget adjustment (running over trims; time left adds a game)
   - Skip, Swap next, Stop
   - Host handover (control follows room.hostId)
   - TV reload / resume from rooms/{code}/playlist
   - Double-advance race protection (idempotent seq transactions)
   - gn-back.js "Back to game menu" stops active playlist
   - database.rules.json playlist rule structure & backward compatibility */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.resolve(__dirname, "..");
var fails = 0;

function ok(cond, msg) {
  if (!cond) {
    fails++;
    console.log("FAIL " + msg);
  } else {
    console.log("ok   " + msg);
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function makeRng(seed) {
  var s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* Load gn-playlist.js in Node (pure ES5, no DOM) */
var PL = require(path.join(ROOT, "gn-playlist.js"));

ok(PL && Array.isArray(PL.CATALOG) && PL.CATALOG.length >= 16, "catalog loaded (" + PL.CATALOG.length + " included TV games)");

/* 1. Lineup selection for 2, 4, and 8 players at 1h, 2h, evening */
var counts = [2, 4, 8];
var lengths = ["1h", "2h", "evening"];
for (var ci = 0; ci < counts.length; ci++) {
  for (var li = 0; li < lengths.length; li++) {
    var pc = counts[ci];
    var lk = lengths[li];
    var lu = PL.buildLineup(pc, lk, { rng: makeRng(100 + ci * 17 + li * 31) });
    var pool = PL.eligibleFor(pc);
    var allFit = lu.games.every(function (g) { return pc >= g.min && pc <= g.max; });
    ok(allFit, "lineup " + pc + "p/" + lk + ": every game fits player count (" + lu.items.length + " games, ~" + lu.totalMin + "m)");

    var opener = lu.games[0];
    var finisher = lu.games[lu.games.length - 1];
    ok(opener && opener.opener === true, "lineup " + pc + "p/" + lk + ": starts with quick opener (" + (opener && opener.id) + ")");
    ok(finisher && finisher.finisher === true, "lineup " + pc + "p/" + lk + ": ends with strong finisher (" + (finisher && finisher.id) + ")");

    /* No repeats until the entire eligible pool has been used */
    var seen = {};
    var repeatBeforeExhausted = false;
    for (var i = 0; i < lu.items.length; i++) {
      var id = lu.items[i];
      if (seen[id] && Object.keys(seen).length < pool.length) {
        repeatBeforeExhausted = true;
      }
      seen[id] = true;
    }
    ok(!repeatBeforeExhausted, "lineup " + pc + "p/" + lk + ": no repeats before eligible pool (" + pool.length + ") exhausted");

    /* Varied types back to back */
    var backToBackSame = 0;
    for (var j = 1; j < lu.games.length; j++) {
      if (lu.games[j].type === lu.games[j - 1].type) backToBackSame++;
    }
    ok(backToBackSame === 0, "lineup " + pc + "p/" + lk + ": varied types back-to-back (clashes=" + backToBackSame + ")");

    /* Reasonable duration near target */
    var minFloor = lk === "1h" ? 40 : (lk === "2h" ? 95 : 150);
    var maxCeil = lk === "1h" ? 80 : (lk === "2h" ? 145 : 210);
    ok(lu.totalMin >= minFloor && lu.totalMin <= maxCeil, "lineup " + pc + "p/" + lk + ": total ~" + lu.totalMin + "m within [" + minFloor + "," + maxCeil + "]");
  }
}

/* Vault Heist is picked for 2 to 10 players */
[2, 3, 8, 10, 11, 12, 13, 16, 20].forEach(function (n) {
  var picked = 0, swapped = 0;
  var rng = makeRng(500 + n);
  for (var t = 0; t < 40; t++) {
    var l = PL.buildLineup(n, lengths[t % lengths.length], { rng: rng });
    if (l.items.indexOf("vault") !== -1) picked++;
    if (PL.pickSwapGame(["close", "blitz"], 1, n, rng) === "vault") swapped++;
  }
  if (n <= 10) ok(picked > 0 && swapped > 0, "Vault Heist can be picked and swapped in for " + n + " players");
  else ok(picked === 0 && swapped === 0, "Vault Heist is not picked or swapped in for " + n + " players");
});

/* 2. Finish detection for every included game */
for (var gi = 0; gi < PL.CATALOG.length; gi++) {
  var g = PL.CATALOG[gi];
  var rg = PL.roomGame(g.id);
  var seed = PL.seedFor(g.id);
  ok(!!seed, "seedFor(" + g.id + ") exists");
  var lobbyRoom = Object.assign({ game: rg }, seed);
  ok(!PL.isGameOver(lobbyRoom, g.id, false), "isGameOver(" + g.id + ") false in lobby");

  var overRoom = { game: rg };
  if (rg === "trivia") overRoom.trivia = { stage: "over", mode: { quiz: "answer", pursuit: "pursuit", likely: "vote", fibhunt: "fib" }[g.id] };
  else if (rg === "wheel") overRoom.wheel = { stage: "over" };
  else if (rg === "blockbuster") overRoom.blockbuster = { stage: "over" };
  else if (rg === "take5tv") overRoom.take5tv = { stage: "over" };
  else if (rg === "words") overRoom.words = { stage: "over" };
  else if (rg === "blitz") overRoom.blitz = { stage: "over" };
  else if (rg === "wagers") overRoom.wagers = { stage: "over" };
  else if (rg === "vault") overRoom.vault = { stage: "over" };
  else if (rg === "ringout") overRoom.ringout = { stage: "over" };
  else overRoom[rg] = { g: { stage: "over" } };

  ok(PL.isGameOver(overRoom, g.id, false), "isGameOver(" + g.id + ") true when stage === over");
  ok(!PL.isGameOver(lobbyRoom, g.id, true), "isGameOver(" + g.id + ") false in its lobby even if GnLife reports over=true");
  var wrongGame = Object.assign({}, overRoom, { game: rg === "wheel" ? "close" : "wheel" });
  ok(!PL.isGameOver(wrongGame, g.id, true), "isGameOver(" + g.id + ") false when a different game is open in the room");
  var inLobby = Object.assign({}, overRoom, { game: "lobby" });
  ok(!PL.isGameOver(inLobby, g.id, true), "isGameOver(" + g.id + ") false when the room is back in the lobby");
}

/* 3. Lifecycle + double-advance races (idempotent seq transactions) */
var t0 = 1700000000000;
var lineup = PL.buildLineup(4, "1h", { rng: makeRng(42) });
var st = PL.createState(lineup, t0);
ok(st.active === true && st.phase === "intro" && st.index === 0 && st.seq === 1, "createState starts in intro seq=1");

/* Two clients race to launch game 0 */
var launchA = PL.reduceLaunch(st, 1, t0 + 6000);
var launchB = PL.reduceLaunch(launchA, 1, t0 + 6001);
ok(launchA && launchA.phase === "playing" && launchA.seq === 2, "client A wins launch intro->playing (seq=2)");
ok(launchB === undefined, "client B stale seq=1 rejected (no double launch)");

/* Two clients race to mark game 0 finished */
var finA = PL.reduceFinish(launchA, 2, t0 + 600000, 4, makeRng(7));
var finB = PL.reduceFinish(finA, 2, t0 + 600001, 4, makeRng(7));
ok(finA && finA.phase === "between" && finA.played === 1 && finA.seq === 3, "client A wins finish playing->between (seq=3)");
ok(finB === undefined, "client B stale seq=2 rejected (no double finish)");

/* Two clients race to advance between -> game 1 intro */
var advA = PL.reduceAdvance(finA, 3, t0 + 615000);
var advB = PL.reduceAdvance(advA, 3, t0 + 615001);
ok(advA && advA.phase === "intro" && advA.index === 1 && advA.gameId === lineup.items[1] && advA.seq === 4, "client A advances to game 1 intro (seq=4)");
ok(advB === undefined, "client B stale seq=3 rejected (cannot skip two games)");

/* 4. Time budget: running over drops trailing games; time left appends a game */
var overState = PL.createState({ length: "1h", targetMin: 60, items: ["close", "wheel", "punchline", "fibhunt", "survey"] }, t0);
overState.phase = "playing";
overState.seq = 2;
var afterOver = PL.reduceFinish(overState, 2, t0 + 75 * 60000, 4, makeRng(9));
ok(afterOver && afterOver.nextId === "" && PL.parseItems(afterOver.items).length === 1, "running >10m over trims remaining games to finish cleanly");

var fastState = PL.createState({ length: "1h", targetMin: 60, items: ["close", "wheel"] }, t0);
fastState.index = 1;
fastState.gameId = "wheel";
fastState.nextId = "";
fastState.phase = "playing";
fastState.seq = 5;
var afterFast = PL.reduceFinish(fastState, 5, t0 + 25 * 60000, 4, makeRng(11));
ok(afterFast && PL.parseItems(afterFast.items).length === 3 && afterFast.nextId !== "", "time left (>=20m) on last game appends one suitable game (" + afterFast.nextId + ")");

/* 5. Skip, Swap next, Stop */
var swapBefore = advA.nextId;
var afterSwap = PL.reduceSwapNext(advA, advA.seq, 4, makeRng(55));
/* Note: during intro, swapNext swaps current intro game (index=1) */
ok(afterSwap && afterSwap.gameId !== advA.gameId && afterSwap.seq === advA.seq + 1, "swap during intro replaces current game (" + advA.gameId + " -> " + afterSwap.gameId + ")");

var playing1 = PL.reduceLaunch(afterSwap, afterSwap.seq, t0 + 621000);
var nextBefore = playing1.nextId;
var swappedNext = PL.reduceSwapNext(playing1, playing1.seq, 4, makeRng(77));
ok(swappedNext && swappedNext.nextId !== nextBefore && swappedNext.gameId === playing1.gameId, "swap during play replaces nextId (" + nextBefore + " -> " + swappedNext.nextId + ")");

var skipped = PL.reduceSkip(swappedNext, swappedNext.seq, t0 + 630000);
ok(skipped && skipped.index === playing1.index + 1 && skipped.phase === "intro", "skip advances to next game intro");

var stopped = PL.reduceStop(skipped, skipped.seq, t0 + 635000);
ok(stopped === null, "stop clears playlist state to null");

/* Skip on last game -> done */
var lastSt = PL.createState({ length: "1h", targetMin: 60, items: ["close"] }, t0);
var lastSkip = PL.reduceSkip(lastSt, 1, t0 + 1000);
ok(lastSkip && lastSkip.active === false && lastSkip.phase === "done", "skip on last game transitions to done");

/* 6. TV reload + Host handover in simulated DOM */
function makeFakeDom() {
  var elements = {};
  function FakeEl(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.id = "";
    this.className = "";
    this.hidden = false;
    this.innerHTML = "";
    this.textContent = "";
    this.style = {};
    this.attrs = {};
    this.children = [];
    this._listeners = {};
  }
  FakeEl.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === "id") { this.id = String(v); elements[this.id] = this; } };
  FakeEl.prototype.removeAttribute = function (k) { delete this.attrs[k]; };
  FakeEl.prototype.getAttribute = function (k) { return this.attrs[k] != null ? this.attrs[k] : null; };
  FakeEl.prototype.appendChild = function (c) { this.children.push(c); if (c.id) elements[c.id] = c; return c; };
  FakeEl.prototype.addEventListener = function (t, fn) { (this._listeners[t] || (this._listeners[t] = [])).push(fn); };
  FakeEl.prototype.querySelector = function () { return new FakeEl("button"); };
  var body = new FakeEl("body");
  var head = new FakeEl("head");
  var doc = {
    body: body,
    head: head,
    documentElement: body,
    createElement: function (tag) { return new FakeEl(tag); },
    createTextNode: function (t) { return { textContent: String(t) }; },
    getElementById: function (id) { return elements[id] || null; },
    getElementsByTagName: function () { return []; }
  };
  var win = {
    document: doc,
    location: { pathname: "/tv-picker.html", search: "?room=ABCD" },
    setInterval: function () { return 1; },
    clearInterval: function () {},
    setTimeout: function (fn) { return 1; },
    clearTimeout: function () {}
  };
  win.window = win;
  return { win: win, doc: doc, elements: elements };
}

/* Simulate TV reload mid-intro */
var tvDom = makeFakeDom();
vm.runInNewContext(read("gn-playlist.js"), tvDom.win, { filename: "gn-playlist.js" });
var reloadRoom = {
  tvId: "tv1",
  hostId: "p1",
  game: "lobby",
  players: { p1: { name: "Alex", joined: 1 }, p2: { name: "Sam", joined: 2 } },
  playlist: PL.createState(lineup, t0)
};
tvDom.win.GnPlaylist.sync(reloadRoom, { side: "tv", code: "ABCD", uid: "tv1", game: "lobby", now: function () { return t0 + 3000; } });
var tvLayer = tvDom.elements["gnp-tv-layer"];
ok(tvLayer && tvLayer.hidden === false && tvLayer.innerHTML.indexOf(PL.gameInfo(lineup.items[0]).title) !== -1, "TV reload mid-intro resumes intro screen with current game");

/* Simulate Host handover on phone during play */
var phDom = makeFakeDom();
vm.runInNewContext(read("gn-playlist.js"), phDom.win, { filename: "gn-playlist.js" });
var playRoom = {
  tvId: "tv1",
  hostId: "p1",
  game: "close",
  players: { p1: { name: "Alex", joined: 1 }, p2: { name: "Sam", joined: 2 } },
  playlist: launchA
};
phDom.win.GnPlaylist.sync(playRoom, { side: "phone", code: "ABCD", uid: "p2", game: "close", now: function () { return t0 + 10000; } });
var phBar = phDom.elements["gnp-phone-bar"];
ok(phBar && phBar.hidden === true, "non-host phone does not see playlist host controls");

/* p1 leaves and p2 becomes hostId */
var handedRoom = Object.assign({}, playRoom, { hostId: "p2" });
phDom.win.GnPlaylist.sync(handedRoom, { side: "phone", code: "ABCD", uid: "p2", game: "close", isHost: true, now: function () { return t0 + 12000; } });
ok(phBar && phBar.hidden === false && phBar.innerHTML.indexOf("Swap next") !== -1, "after host leaves, new host phone immediately gets playlist controls");

/* Old room without playlist: no UI shown */
var oldRoom = { tvId: "tv1", hostId: "p2", game: "close", players: { p2: { name: "Sam", joined: 2 } } };
phDom.win.GnPlaylist.sync(oldRoom, { side: "phone", code: "ABCD", uid: "p2", game: "close", isHost: true, now: function () { return t0 + 15000; } });
ok(phBar && phBar.hidden === true, "old room without playlist hides playlist UI completely");

/* 7. gn-back.js Back-to-game-menu stops active playlist */
var backDom = makeFakeDom();
backDom.win.location = { pathname: "/companions/close/index.html", search: "?room=ABCD" };
backDom.doc.body.attrs["data-companion"] = "close";
backDom.doc.querySelector = function () { return null; };
backDom.doc.readyState = "complete";
backDom.doc.addEventListener = function () {};
vm.runInNewContext(read("gn-back.js"), backDom.win, { filename: "gn-back.js" });
backDom.win.GnBack.configure({ uid: "p1", code: "ABCD", room: playRoom, write: function () { return Promise.resolve(); } });
var backPatch = backDom.win.GnBack.lobbyPatch();
ok(backPatch.game === "lobby" && backPatch.playlist === null, "gn-back.js lobbyPatch clears active playlist to null");

/* 8. database.rules.json playlist rule validation */
var rules = JSON.parse(read("database.rules.json"));
var plRule = rules && rules.rules && rules.rules.rooms && rules.rules.rooms.$code && rules.rules.rooms.$code.playlist;
ok(!!plRule, "database.rules.json has rooms/$code/playlist rule");
ok(plRule && plRule.$other && plRule.$other[".validate"] === false, "playlist rule rejects unknown extra keys ($other: false)");
ok(plRule && plRule[".write"] && plRule[".write"].indexOf("hostId") !== -1 && plRule[".write"].indexOf("tvId") !== -1, "playlist .write restricts writes and deletes to hostId or tvId");
ok(plRule && plRule[".validate"].indexOf("data.child('seq').val() + 1") !== -1, "playlist write over an existing one must have seq === old seq + 1");
var roomValidate = rules.rules.rooms.$code[".validate"] || "";
ok(roomValidate.indexOf("playlist") !== -1 && roomValidate.indexOf("hostId") !== -1, "room .validate stops non-host players deleting the playlist through a parent write");

/* 9. Catalog player ranges match registry.js (Blockbuster: registry says 2, but its start needs 2 per team) */
var regCtx = { window: {} };
vm.runInNewContext(read("registry.js"), regCtx, { filename: "registry.js" });
var REG = regCtx.window.HUB || regCtx.HUB;
var regById = {};
(REG && REG.companions ? REG.companions : []).forEach(function (x) { regById[x.id] = x; });
PL.CATALOG.forEach(function (g) {
  var r = regById[g.id];
  if (!r || !r.players) { ok(false, "registry has players for " + g.id); return; }
  var wantMin = g.id === "blockbuster" ? 4 : r.players[0];
  ok(g.min === wantMin && g.max === r.players[1], "catalog " + g.id + " range " + g.min + "-" + g.max + " matches registry " + r.players.join("-") + (g.id === "blockbuster" ? " (min raised to 4: two per team)" : ""));
});

/* 10. Trivia modes: stale or other trivia game cannot finish the slot */
ok(PL.isGameOver({ game: "trivia", trivia: { stage: "over", mode: "fib" } }, "quiz", false), "quiz slot finishes during its temporary bluff (fib) mode");
ok(!PL.isGameOver({ game: "trivia", trivia: { stage: "over", mode: "vote" } }, "quiz", false), "quiz slot not finished by a Most Likely To game");
ok(!PL.isGameOver({ game: "trivia", trivia: { stage: "over", mode: "answer" } }, "fibhunt", false), "fibhunt slot not finished by a Quiz game");
ok(!PL.isGameOver({ game: "close", close: { g: { stage: "lobby" } } }, "close", true), "lifeOver alone does not finish a game still in its lobby");

/* 11. Play again during the 15s: between -> playing, played not counted twice */
var st = PL.createState({ items: ["close", "quiz", "likely"], length: "1h", targetMin: 60 }, 1000);
st = PL.reduceLaunch(st, st.seq, 2000);
st = PL.reduceFinish(st, st.seq, 3000, 4);
ok(st.phase === "between" && st.played === 1, "finish moves to between and counts 1 played");
var rs = PL.reduceResume(st, st.seq, 4000);
ok(rs && rs.phase === "playing" && rs.played === 0 && rs.seq === st.seq + 1, "Play again during between returns to playing and un-counts the game");
ok(PL.reduceResume(rs, st.seq, 4100) === undefined, "second resume with the old seq is ignored");
var again = PL.reduceFinish(rs, rs.seq, 5000, 4);
ok(again.played === 1, "finishing again counts the game once");

/* 12. Player count changes: next game replaced if it no longer fits */
var st2 = PL.createState({ items: ["close", "words", "likely"], length: "1h", targetMin: 60 }, 1000);
st2 = PL.reduceLaunch(st2, st2.seq, 2000);
st2 = PL.reduceFinish(st2, st2.seq, 3000, 3);
var adv2 = PL.reduceAdvance(st2, st2.seq, 4000, 3, function () { return 0.3; });
var ng = PL.gameInfo(adv2.gameId);
ok(adv2.gameId !== "words" && 3 >= ng.min && 3 <= ng.max, "next game Secret Words (needs 4) replaced for 3 players by " + adv2.gameId);
var adv3 = PL.reduceAdvance(st2, st2.seq, 4000, 6, function () { return 0.3; });
ok(adv3.gameId === "words", "next game kept when it still fits 6 players");


/* 13. Leaving a game waits until the playlist write is acknowledged. */
(async function () {
  for (var action of ["stop", "skip"]) {
    var d = makeFakeDom(), w = d.win, listener = null, resolveWrite, rejectWrite;
    var moved = [], reloads = 0;
    w.URL = URL;
    w.location = {
      origin: "http://game.test", pathname: "/companions/vault/index.html", search: "?room=ABCD",
      replace: function (u) { moved.push(u); },
      assign: function (u) { moved.push(u); },
      reload: function () { reloads++; }
    };
    w.navigation = { addEventListener: function (type, fn) { if (type === "navigate") listener = fn; } };
    vm.runInNewContext(read("gn-playlist.js"), w, { filename: "gn-playlist.js" });
    var pl = PL.createState({ items: ["vault", "close"], length: "1h", targetMin: 60 }, 1000);
    pl = PL.reduceLaunch(pl, pl.seq, 2000);
    var room = { hostId: "p1", tvId: "tv1", game: "vault", players: { p1: { name: "Alex" }, p2: { name: "Sam" } }, playlist: pl };
    function navigate(same) {
      var ev = { cancelable: true, navigationType: "replace", destination: { url: "http://game.test/companions/lobby/index.html?room=ABCD", sameDocument: !!same }, prevented: false,
        preventDefault: function () { this.prevented = true; } };
      if (listener) listener(ev);
      return ev.prevented;
    }
    var ctx = { side: "phone", code: "ABCD", uid: "p1", game: "vault", isHost: true,
      patchRoom: function () { return new Promise(function (resolve, reject) { resolveWrite = resolve; rejectWrite = reject; }); } };
    w.GnPlaylist.sync(room, ctx);
    if (action === "stop") w.GnPlaylist.stopPlaylist(); else w.GnPlaylist.skipGame();
    ok(!!resolveWrite && navigate(false), action + " holds navigation before the write is acknowledged");
    ok(!navigate(true), action + " does not block same-document navigation");
    resolveWrite();
    await new Promise(function (r) { setImmediate(r); });
    ok(moved.length === 1 && /companions\/lobby/.test(moved[0]), action + " navigates once after the write is acknowledged");
    ok(!navigate(false), action + " no longer holds navigation after acknowledgment");

    if (action === "stop") w.GnPlaylist.stopPlaylist(); else w.GnPlaylist.skipGame();
    navigate(false);
    rejectWrite(new Error("permission_denied"));
    await new Promise(function (r) { setImmediate(r); });
    ok(reloads === 1 && moved.length === 1, action + " reloads the actual room when a held transition is refused");
  }

  /* Older browsers: the lobby completes only a transition that never landed. */
  var memory = {};
  function storage() {
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
      setItem: function (k, v) { memory[k] = String(v); },
      removeItem: function (k) { delete memory[k]; }
    };
  }
  var old = makeFakeDom().win;
  old.sessionStorage = storage();
  old.location = { pathname: "/companions/vault/index.html", search: "?room=ABCD" };
  vm.runInNewContext(read("gn-playlist.js"), old, { filename: "gn-playlist.js" });
  var p0 = PL.reduceLaunch(PL.createState({ items: ["vault", "close"], length: "1h", targetMin: 60 }, 1000), 1, 2000);
  var original = { hostId: "p1", tvId: "tv1", game: "vault", players: { p1: { name: "Alex" }, p2: { name: "Sam" } }, playlist: p0 };
  old.GnPlaylist.sync(original, { side: "phone", code: "ABCD", uid: "p1", game: "vault", isHost: true, patchRoom: function () { return new Promise(function () {}); } });
  old.GnPlaylist.stopPlaylist();
  var lobby = makeFakeDom().win;
  lobby.sessionStorage = storage();
  vm.runInNewContext(read("gn-playlist.js"), lobby, { filename: "gn-playlist.js" });
  var recovered = [];
  var held = lobby.GnPlaylist.recoverTransition(original, "ABCD", "p1", function (patch) { recovered.push(patch); return Promise.resolve(); }, function () {});
  await new Promise(function (r) { setImmediate(r); });
  ok(held && recovered.length === 1 && recovered[0].game === "lobby" && recovered[0].playlist === null, "older browser: lobby completes an unacknowledged Stop");
  old.GnPlaylist.stopPlaylist();
  var changed = JSON.parse(JSON.stringify(original));
  changed.playlist.seq++;
  held = lobby.GnPlaylist.recoverTransition(changed, "ABCD", "p1", function (patch) { recovered.push(patch); return Promise.resolve(); }, function () {});
  ok(!held && recovered.length === 1, "older browser: lobby leaves a playlist that already changed");
})().catch(function (e) { console.error(e); ok(false, "navigation regression test threw"); }).then(function () {
  console.log(fails ? ("FAILED: " + fails + " check(s)") : "ALL PLAYLIST TESTS PASSED");
  process.exit(fails ? 1 : 0);
});
