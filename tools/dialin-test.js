/* Dial In scoring, bounds, and round rotation.
   node tools/dialin-test.js */
"use strict";
var path = require("path");
var root = path.resolve(__dirname, "..");
global.window = global;
require(path.join(root, "companions/dialin/packs.js"));
require(path.join(root, "companions/dialin/engine.js"));
var E = window.DialInEngine;
var PK = window.DialInPacks;
var fails = 0;
function ok(c, m, x) {
  if (c) console.log("  ok   " + m);
  else { fails++; console.log("  FAIL " + m + (x !== undefined ? " -- " + JSON.stringify(x) : "")); }
}

console.log("bands");
ok(E.score(50, 50).band === "bull" && E.score(50, 50).pts === 4, "dead center is a bullseye");
ok(E.score(50, 50 + 3.5).pts === 4 && E.score(50, 50 - 3.5).band === "bull", "bullseye edge is inclusive");
ok(E.score(50, 50 + 3.51).band === "inner" && E.score(50, 50 + 3.51).pts === 3, "just outside bullseye is inner");
ok(E.score(50, 50 + 9).pts === 3 && E.score(50, 50 - 9).band === "inner", "inner edge is inclusive");
ok(E.score(50, 50 + 9.01).band === "outer" && E.score(50, 50 + 9.01).pts === 2, "just outside inner is outer");
ok(E.score(50, 50 + 18).pts === 2 && E.score(50, 68).band === "outer", "outer edge is inclusive");
ok(E.score(50, 50 + 18.01).band === "miss" && E.score(50, 0).pts === 0, "past the outer ring misses");
ok(E.score(2, 0).band === "bull" && E.score(2, 0).pts === 4, "a pole-side bullseye still scores");
ok(E.score(0, 100).band === "miss" && E.score(0, 100).pts === 0, "opposite poles do not wrap into a hit");

console.log("clamp and wrap");
ok(E.clamp(-10, 0, 100) === 0 && E.clamp(140, 0, 100) === 100 && E.clamp(40, 0, 100) === 40, "clamp keeps the closed range");
ok(E.clamp("nope", 0, 100) === 0 && E.clamp(Infinity, 0, 1) === 0, "bad numbers clamp to the low end");
ok(E.clampPos(-5) === 0 && E.clampPos(108) === 100 && E.clampPos(33.25) === 33.25, "positions clamp to 0..100");
ok(E.wrap(370, 360) === 10 && E.wrap(-20, 360) === 340 && E.wrap(0, 360) === 0, "wrap folds into a positive modulo");
ok(E.wrap(-90, 360) === 270 && E.wrap(720, 360) === 0, "wrap handles full turns and negatives");
ok(E.wrapDeg(450) === 90 && E.wrapDeg(-90) === 270, "degrees wrap onto 0..360");
ok(E.posFromDeg(180) === 0 && E.posFromDeg(90) === 50 && E.posFromDeg(0) === 100, "semicircle maps left, top, right");
ok(E.posFromDeg(450) === 50, "a full turn plus 90 lands on the top");
ok(E.posFromDeg(270) === 0 && E.posFromDeg(-90) === 0, "straight down ties to the left pole");
ok(E.posFromDeg(200) === 0 && E.posFromDeg(350) === 100, "angles under the horizon clamp to the nearer pole");
ok(Math.abs(E.degFromPos(0) - 180) < 1e-9 && Math.abs(E.degFromPos(100) - 0) < 1e-9, "positions map back to degrees");
ok(Math.abs(E.posFromDeg(E.degFromPos(37)) - 37) < 1e-6, "degree conversion round-trips");
var edge = E.wedge(0);
ok(edge[0].lo === 0 && edge[0].hi <= 18 && edge[2].lo === 0, "wedges clip at a pole instead of wrapping");
ok(E.wedge(50)[2].lo < 50 && E.wedge(50)[2].hi > 50, "bullseye wedge straddles the target");

console.log("rotation");
var order = ["a", "b", "c"];
ok(E.giverFor(order, 1) === "a" && E.giverFor(order, 2) === "b" && E.giverFor(order, 3) === "c", "rounds walk the table");
ok(E.giverFor(order, 4) === "a" && E.giverFor(order, 5) === "b", "the giver wraps after the last player");
ok(E.nextGiver(order, "c") === "a" && E.nextGiver(order, "a") === "b", "next giver wraps");
ok(E.nextGiver(order, "nope") === "a" && E.nextGiver([], "a") === "", "a missing giver starts over, an empty table stays empty");

console.log("round engine");
function seqRng(list) {
  var i = 0;
  return function () { var v = list[i % list.length]; i++; return v; };
}
var S = E.begin(["a", "b", "c"], { rounds: 4, pack: "classics", mode: "ffa" }, seqRng([0.2, 0.4, 0.6, 0.8]));
ok(S.ph === "peek" && S.r === 1 && S.giver === "a" && S.spec && S.spec.L && S.spec.R, "a game opens on the first giver");
ok(S.target >= 8 && S.target <= 92, "the target sits on the dial");
var pub = JSON.parse(E.publish(S));
ok(pub.target === undefined && pub.giver === "a" && pub.ph === "peek", "the public state hides the target");
var hid = JSON.parse(E.stash(S));
ok(hid.t === S.target && hid.id === S.id, "the stash keeps the target for the giver");
ok(E.open(pub, hid, "b").target == null && E.open(pub, hid, "a").target === S.target, "only the giver can open the stash");
ok(E.act(S, { k: "clue", by: "b", text: "nope" }, { host: "a" }) === false && S.ph === "peek", "a guesser cannot send the clue");
ok(E.act(S, { k: "clue", by: "a", text: "  lava   lamp  " }, {}) === true && S.ph === "guess" && S.clue === "lava lamp", "the giver's clue opens guessing");
ok(E.act(S, { k: "lock", by: "a", v: 10 }, {}) === false, "the giver cannot lock a guess");
ok(E.act(S, { k: "lock", by: "b", v: S.target }, {}) === true, "a guesser can lock");
ok(S.ph === "guess" && S.locks.b === E.clampPos(S.target), "one lock does not reveal early");
ok(E.act(S, { k: "lock", by: "c", v: 0 }, {}) === true && S.ph === "reveal", "the last lock reveals");
var bull = null, miss = null, i;
for (i = 0; i < S.res.length; i++) {
  if (S.res[i].p === "b") bull = S.res[i];
  if (S.res[i].p === "c") miss = S.res[i];
}
ok(bull && bull.pts === 4 && bull.band === "bull", "the locked bullseye scores 4");
ok(miss && miss.pts === 0 && miss.band === "miss", "a far lock misses");
ok(S.sc.b === 4 && S.sc.c === 0 && S.sc.a === 0, "points land on the guesser");
var shown = JSON.parse(E.publish(S));
ok(shown.target === S.target && shown.ph === "reveal", "the reveal publishes the target");
ok(E.act(S, { k: "next", by: "c" }, { host: "a" }) === false && S.ph === "reveal", "the last guesser cannot advance the reveal");
ok(E.act(S, { k: "next", by: "a" }, { rng: seqRng([0.3, 0.5, 0.7, 0.9]) }) === true, "next starts another round");
ok(S.r === 2 && S.giver === "b" && S.ph === "peek" && S.locks && !S.locks.b, "the giver rotates and the locks clear");
ok(E.giverFor(S.o, S.r) === "b", "round index matches the giver");

var g = { stage: "lobby", s: "", hid: "", start: 1000 };
var started = E.tick(g, 1000, { order: ["a", "b"], cfg: { rounds: 4, pack: "mix" }, rng: seqRng([0.25, 0.5, 0.75, 0.1, 0.2]) });
ok(started.changed && started.g.stage === "play" && started.S.giver === "a", "tick starts a fresh round from the lobby");
var again = E.tick(started.g, 2000, { order: ["a", "b"], cfg: { rounds: 4, pack: "mix" }, move: { k: "ready", by: "a" } });
ok(again.changed && again.S.ph === "guess" && again.S.clue === "", "Clue Ready moves to guessing with an empty clue");
var locked = E.tick(again.g, 3000, { order: ["a", "b"], move: { k: "lock", by: "b", v: 150 } });
ok(locked.S.ph === "reveal" && locked.S.locks.b === 100, "a lock past the dial clamps, then reveals");

console.log("packs");
var all = PK.all(), seen = {}, dup = false, bad = false;
ok(PK.ORDER.length >= 4 && PK.ORDER.length <= 5, "four or five packs");
ok(all.length >= 120, "at least 120 spectrum pairs", all.length);
for (i = 0; i < all.length; i++) {
  if (!all[i].L || !all[i].R || all[i].L === all[i].R) bad = true;
  if (seen[all[i].id]) dup = true;
  seen[all[i].id] = 1;
}
ok(!dup && !bad, "ids are unique and both poles are set");
var per = {};
PK.ORDER.forEach(function (id) { per[id] = PK.rows(id).length; });
ok(PK.ORDER.every(function (id) { return per[id] >= 20; }), "each pack has a real pile of pairs", per);

console.log("dial art");
var hidden = E.dialSvg({ needle: 40, showZones: false, target: 70 });
var shown = E.dialSvg({ needle: 40, showZones: true, target: 70, markers: [{ pos: 40, color: "#4dabf7" }] });
ok(hidden.indexOf("<svg") === 0 && hidden.indexOf("#ffe08a") === -1, "a hidden dial draws the needle without the bullseye wedge");
ok(shown.indexOf("#ffe08a") !== -1 && shown.indexOf("#3ecfb8") !== -1 && shown.indexOf("#7aa2ff") !== -1, "a reveal dial draws every scoring wedge");
ok(shown.indexOf("aria-valuenow") !== -1, "the dial exposes a slider value");
var labeled = E.dialSvg({ showZones: true, target: 50, markers: [{ pos: 4, color: "#4dabf7", label: "Ann" }, { pos: 8, color: "#f783ac", label: "Bea" }] });
ok(labeled.indexOf(">Ann<") !== -1 && labeled.indexOf(">Bea<") !== -1, "reveal markers can carry player names");

console.log("skip missing");
var skip = E.begin(["a", "b", "c"], { rounds: 4, pack: "classics", mode: "ffa" }, seqRng([0.2, 0.4, 0.6]));
E.act(skip, { k: "ready", by: "a" }, {});
E.act(skip, { k: "lock", by: "b", v: skip.target }, {});
ok(skip.ph === "guess", "one missing lock keeps the round open");
ok(E.act(skip, { k: "reveal", by: "a" }, {}) === true && skip.ph === "reveal" && skip.res.length === 1, "the giver can reveal without the missing guess");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
