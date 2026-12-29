#!/usr/bin/env node
/* Wild Halls engine smoke: load, seed, party sizes, deterministic rerun.
   node tools/halls-engine-test.js */
"use strict";

var sim = require("./halls-balance-sim.js");

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL " + msg);
    process.exitCode = 1;
  } else console.log("ok " + msg);
}

var loaded = sim.loadEngine();
var W = loaded.W, E = loaded.E;
assert(W.CREATURES.length >= 60, "roster has the full creature list");
assert(W.HALLS.length === 6, "six halls");
assert(typeof E.tick === "function" && typeof E.newRun === "function", "engine exports tick and newRun");
assert(E.comboBonusPct && E.comboBonusPct() === 22, "combo label percent comes from V8.combo");
assert(E.staggerBonusPct && E.staggerBonusPct() === 45, "stagger label percent comes from V8.stg");

var a = sim.playRun(W, E, { n: 3, seed: 99, strat: "coop", cfg: sim.MODES.standard.cfg, mode: "standard" });
var b = sim.playRun(W, E, { n: 3, seed: 99, strat: "coop", cfg: sim.MODES.standard.cfg, mode: "standard" });
assert(a.ok && b.ok, "seeded 3p Standard run finishes");
assert(a.stage === b.stage && a.turns === b.turns && a.hallsCleared === b.hallsCleared, "same seed replays the same run");

[2, 3, 4, 5, 6].forEach(function (n) {
  var r = sim.playRun(W, E, { n: n, seed: 7 + n, strat: "mixed", cfg: sim.MODES.quick.cfg, mode: "quick" });
  assert(r.ok, n + "p Quick mixed run finishes (" + r.stage + ")");
});

var first = sim.playRun(W, E, { n: 2, seed: 3, strat: "greedy", cfg: sim.MODES.first.cfg, mode: "first" });
assert(first.ok && first.hallsCleared >= 1, "First Trail can clear its hall");

function players(n) {
  var out = [];
  for (var i = 0; i < n; i++) out.push({ uid: "p" + i, name: "P" + (i + 1), joined: i, on: true });
  return out;
}

var ctxS = { now: 1000, players: players(3), inputs: {}, cfg: sim.MODES.standard.cfg, seed: 21, fast: true };
var std = E.newRun(null, ctxS);
assert(E.usesTrail(std), "Standard uses the branching trail");
var voteFloors = std.map.fl.filter(function (fl) { return fl.o && !fl.lin; });
assert(voteFloors.length === 6, "Standard offers a trail vote before each of 6 halls");
voteFloors.forEach(function (fl, i) {
  assert(fl.o.length >= 2 && fl.o.length <= 3, "trail floor " + i + " has 2-3 stops");
  fl.o.forEach(function (o) {
    assert(["hunt", "camp", "relic", "ambush"].indexOf(o.k) !== -1, "stop type is a v9 trail stop");
  });
});

var ctxQ = { now: 1000, players: players(3), inputs: {}, cfg: sim.MODES.quick.cfg, seed: 21, fast: true };
var quick = E.newRun(null, ctxQ);
assert(!E.usesTrail(quick), "Quick does not use the v9 trail stops");
assert(quick.map.fl.some(function (fl) { return fl.o && fl.o.some(function (o) { return o.k === "patch" || o.k === "grove"; }); }), "Quick keeps its original short-trail stops");

var ctxF = { now: 1000, players: players(2), inputs: {}, cfg: sim.MODES.first.cfg, seed: 3, fast: true };
var ft = E.newRun(null, ctxF);
assert(ft.map.fl.length === 1 && ft.map.fl[0].h === 1, "First Trail stays a single hall");

var tallyS = { P: { p0: {}, p1: {}, p2: {} }, order: ["p0", "p1", "p2"], a: 4 };
var tallyCtx = {
  now: 1,
  players: players(3),
  inputs: {
    p0: { a: 4, k: "vote", v: "1" },
    p1: { a: 4, k: "vote", v: "1" },
    p2: { a: 4, k: "vote", v: "0" }
  }
};
var tallied = E.tally(tallyS, tallyCtx, 3);
assert(tallied.counts[1] === 2 && tallied.counts[0] === 1, "trail votes count per stop");
assert(E.winner(tallyS, [1, 1, 0], 81) === 0, "trail tie-break picks the lowest tied index");
assert(E.winner(tallyS, [0, 2, 1], 81) === 1, "trail majority wins");

var relicS = E.newRun(null, ctxS);
relicS.node = { k: "relic", lines: [] };
var beforeMx = relicS.P.p0.team[0] ? relicS.P.p0.team[0].mx : 0;
if (!relicS.P.p0.team.length) relicS.P.p0.team.push(E.makeInst("cinderkit", 2, 0));
beforeMx = relicS.P.p0.team[0].mx;
var got = E.grantRelic(relicS, function () { return 0; });
assert(got === "heartstone", "first relic grant can award Heartstone");
assert(E.hasRel(relicS, "heartstone"), "Heartstone is stored on the run");
assert(relicS.P.p0.team[0].mx === beforeMx + 2, "Heartstone raises team max HP");
assert(std.map.fl[0].o.some(function (o) { return o.k === "hunt"; }), "first Standard trail vote offers Rare Hunt");

var campS = E.newRun(null, ctxS);
campS.stage = "camp";
campS.a = 9;
campS.camp = { g: "rhythm", n: 0, cart: ["snack"] };
campS.endsAt = 1;
var campPlayers = players(2);
var campMiss = E.tick(campS, { now: 10, players: campPlayers, inputs: {}, cfg: sim.MODES.standard.cfg, fast: true });
assert(campMiss && campMiss.stage === "camp" && campMiss.campGrace, "camp clock waits a beat for late drum scores");
var campHit = E.tick(campMiss, {
  now: campMiss.campGrace,
  players: campPlayers,
  inputs: {
    p0: { a: 9, k: "vote", v: "play", q: 0 },
    p1: { a: 9, k: "vote", v: "play", q: "72" }
  },
  cfg: sim.MODES.standard.cfg,
  fast: true
});
assert(campHit && campHit.cres && campHit.cres.rows.length === 2, "Campfire scores count even when q is 0 or a numeric string");
assert(campHit.cres.j.indexOf("Nobody played") === -1, "a submitted drum tap is never scored as Nobody played");

var hof0 = E.emptyHof();
var hof1 = E.mergeHof(hof0, { win: true, crown: true, dex: { cinderkit: 2, brookbit: 3 }, kos: 12, turns: 40, comboBest: 3, tbs: 2 });
assert(hof1.seen.cinderkit && hof1.rare.brookbit, "Hall of Fame records discoveries and rare variants");
assert(hof1.bestKo === 12 && hof1.bestTurns === 40 && hof1.bestCombo === 3 && hof1.bestBurst === 2, "Hall of Fame stores clear records");
var hof2 = E.mergeHof(hof1, { win: true, crown: true, dex: { cinderkit: 2 }, kos: 9, turns: 44, comboBest: 2, tbs: 1 });
assert(hof2.bestKo === 9, "Hall of Fame keeps the cleanest Wild Crown clear");
assert(hof2.notes.some(function (n) { return n.k === "ko"; }), "Hall of Fame reports a new KO record");

if (!process.exitCode) console.log("all halls engine checks passed");
