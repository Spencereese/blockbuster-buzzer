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

if (!process.exitCode) console.log("all halls engine checks passed");
