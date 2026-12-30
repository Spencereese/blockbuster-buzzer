#!/usr/bin/env node
/* Wild Halls Field Guide: roster, types, group status, turn yield.
   node tools/halls-guide-test.js */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.resolve(__dirname, "..");

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL " + msg);
    process.exitCode = 1;
  } else console.log("ok " + msg);
}

function load() {
  var ctx = { console: console };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.global = ctx;
  vm.createContext(ctx);
  ["companions/halls/bestiary.js", "companions/halls/guide.js"].forEach(function (rel) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), ctx, { filename: rel });
  });
  return ctx;
}

var ctx = load();
var W = ctx.WILD_HALLS;
var G = ctx.WILD_HALLS_GUIDE;

assert(W && W.CREATURES && W.CREATURES.length > 0, "bestiary loaded");
assert(G && typeof G.creatureIds === "function", "guide helpers loaded");

var ids = G.creatureIds(W);
var dataIds = W.CREATURES.map(function (c) { return c.id; });
assert(ids.length === dataIds.length, "guide creature list length equals W.CREATURES");
assert(ids.join(",") === dataIds.join(","), "guide creature list equals W.CREATURES");

W.CREATURES.forEach(function (c) {
  var t = G.typeOf(W, c);
  assert(t && t.id === c.typ, c.id + " type comes from creature data");
  assert(W.TYPES[c.typ] && t.name === W.TYPES[c.typ].name, c.id + " type name comes from TYPES");
});

var sample = W.CREATURES[0];
var other = W.CREATURES[1];
var S = {
  dex: {},
  order: ["p0", "p1"],
  P: {
    p0: { n: "AlexandriaQuinn", team: [{ id: sample.id, lv: 2 }] },
    p1: { n: "Blair", team: [{ id: other.id, lv: 1 }] }
  }
};
S.dex[sample.id] = 2;
S.dex[other.id] = 1;
S.dex[W.CREATURES[2].id] = 3;

assert(G.groupLevel(S, sample.id) === 2, "group caught comes from room dex");
assert(G.groupLevel(S, other.id) === 1, "group seen comes from room dex");
assert(G.groupLevel(S, W.CREATURES[2].id) === 3, "group rare comes from room dex");
assert(G.groupLevel(S, W.CREATURES[3].id) === 0, "missing room dex is not found");
assert(G.groupWord(2, sample) === (sample.from ? "Evolved" : "Caught"), "caught wording");
assert(G.groupWord(1, other) === "Seen", "seen wording");
assert(G.groupWord(3, W.CREATURES[2]) === "Rare", "rare wording");

var journal = { c: {} };
journal.c[sample.id] = 3;
journal.c[W.CREATURES[4].id] = 2;
assert(G.personalLevel(journal, sample.id) === 3, "personal history stays on the journal");
assert(G.groupLevel(S, W.CREATURES[4].id) === 0, "personal catch is not treated as room catch");
assert(G.counts(W, S).caught === 2, "room caught count ignores journal-only creatures");
assert(G.personalCounts(W, journal).caught === 2, "personal caught count reads the journal");

var held = G.holders(S, sample.id);
assert(held.length === 1 && held[0].name === "AlexandriaQuinn", "team holders come from room player state");

var ember = G.matchups(W, "ember");
assert(ember.strong.indexOf("bramble") !== -1, "ember strong against comes from type chart");
assert(ember.weak.indexOf("brine") !== -1, "ember weak to comes from type chart");

var filtered = G.filterList(W, S, { typ: sample.typ, caught: "caught" });
assert(filtered.every(function (c) { return c.typ === sample.typ && (S.dex[c.id] || 0) >= 2; }), "type and caught filters use data and room dex");

var stages = G.INPUT_STAGES;
assert(stages.indexOf("catch") !== -1 && stages.indexOf("battle") !== -1 && stages.indexOf("camp") !== -1, "input stages listed");
stages.forEach(function (st) {
  var info = { stage: st, hasPlayer: true, hasInput: false, hasWild: true, sentToss: false, sentCamp: false };
  assert(G.needsAct(info) === true, "guide yields on " + st + " when this phone must act");
  info.hasInput = true;
  assert(G.needsAct(info) === false, "guide can stay open on " + st + " after input");
});
assert(G.needsAct({ stage: "catch", hasPlayer: true, hasInput: false, hasWild: false }) === false, "late catch wait does not force yield");
assert(G.needsAct({ stage: "lobby", hasPlayer: true, hasInput: false }) === false, "lobby does not force yield");
assert(G.needsAct({ stage: "result", hasPlayer: true, hasInput: false }) === false, "result does not force yield");
assert(G.needsAct({ stage: "node", hasPlayer: true, hasInput: false }) === false, "node does not force yield");
assert(G.needsAct({ stage: "clash", hasPlayer: true, hasInput: false }) === false, "clash does not force yield");
assert(G.revealName(0) === false, "unknown creatures keep names hidden");
assert(G.revealName(1) === true, "seen creatures show names");

var move = G.movePlain(W, sample);
assert(move.name === sample.move.name, "signature move name comes from creature data");
assert(move.text === W.MOVE_KINDS[sample.move.kind], "signature move words come from MOVE_KINDS");

var line = G.evoLine(W, "cinderkit");
assert(line[0] === "cinderkit" && line[1] === W.riseOf("cinderkit"), "evolution line comes from rise data");

if (!process.exitCode) console.log("all halls guide tests passed");
