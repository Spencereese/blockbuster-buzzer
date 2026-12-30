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

/* 2. Finish detection for every included game */
for (var gi = 0; gi < PL.CATALOG.length; gi++) {
  var g = PL.CATALOG[gi];
  var rg = PL.roomGame(g.id);
  var seed = PL.seedFor(g.id);
  ok(!!seed, "seedFor(" + g.id + ") exists");
  var lobbyRoom = Object.assign({ game: rg }, seed);
  ok(!PL.isGameOver(lobbyRoom, g.id, false), "isGameOver(" + g.id + ") false in lobby");

  var overRoom = { game: rg };
  if (rg === "trivia") overRoom.trivia = { stage: "over" };
  else if (rg === "wheel") overRoom.wheel = { stage: "over" };
  else if (rg === "blockbuster") overRoom.blockbuster = { stage: "over" };
  else if (rg === "take5tv") overRoom.take5tv = { stage: "over" };
  else if (rg === "words") overRoom.words = { stage: "over" };
  else if (rg === "blitz") overRoom.blitz = { stage: "over" };
  else if (rg === "wagers") overRoom.wagers = { stage: "over" };
  else if (rg === "ringout") overRoom.ringout = { stage: "over" };
  else overRoom[rg] = { g: { stage: "over" } };

  ok(PL.isGameOver(overRoom, g.id, false), "isGameOver(" + g.id + ") true when stage === over");
  ok(PL.isGameOver(lobbyRoom, g.id, true), "isGameOver(" + g.id + ") true when GnLife reports over=true");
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
ok(plRule && plRule[".validate"].indexOf("hostId") !== -1 && plRule[".validate"].indexOf("tvId") !== -1, "playlist rule restricts writes to hostId or tvId");

console.log(fails ? ("FAILED: " + fails + " check(s)") : "ALL PLAYLIST TESTS PASSED");
process.exit(fails ? 1 : 0);
