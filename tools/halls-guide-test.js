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
assert(G.needsAct({ stage: "battle", hasPlayer: false, hasInput: false }) === false, "a phone with no seat is not asked to act");
assert(G.needsAct({ stage: "map", hasPlayer: true, present: false, hasInput: false }) === false, "a player marked away is not asked to vote");
assert(G.needsAct({ stage: "intro", hasPlayer: true, present: false, hasInput: false }) === false, "a player marked away is not asked to huddle");
assert(G.needsAct({ stage: "battle", hasPlayer: true, present: false, hasInput: false }) === false, "a player marked away is not asked to fight");
assert(G.needsAct({ stage: "camp", hasPlayer: true, present: false, hasInput: false, canInput: true, sentCamp: false }) === false, "a player marked away is not asked to play camp");
assert(G.needsAct({ stage: "shop", hasPlayer: true, hasInput: false, canInput: true }) === true, "shop skip or buy is still required");
assert(G.needsAct({ stage: "battle", hasPlayer: true, hasInput: false, canInput: true }) === true, "team burst and a spirit tap stay open until the act is sent");
assert(G.needsAct({ stage: "shop", hasPlayer: true, hasInput: false, canInput: true }) === true, "shop still asks for a buy or a skip");
assert(G.needsAct({ stage: "intro", hasPlayer: true, hasInput: false }) === true, "huddle ready is an input");
assert(G.needsAct({ stage: "battle", hasPlayer: true, hasInput: false }) === true, "a knocked-out trainer still has a spirit input");
assert(G.needsAct({ stage: "map", hasPlayer: true, hasInput: true }) === false, "a trail vote already sent does not keep the guide closed");
assert(G.needsAct({ stage: "event", hasPlayer: true, hasInput: false }) === true, "an event vote is an input");
assert(G.needsAct({ stage: "catch", hasPlayer: true, hasInput: false, hasWild: true, sentToss: false }) === true, "a catch stays open through the extra taps before the toss");
assert(G.needsAct({ stage: "catch", hasPlayer: true, hasInput: false, hasWild: true, sentToss: true }) === false, "a sent toss ends the catch turn");
assert(G.needsAct({ stage: "node", hasPlayer: true, hasInput: false }) === false, "a relic node asks for no vote");
assert(G.needsAct({ stage: "intro", hasPlayer: true, hasInput: false }) === true, "a huddle ready tap is required");
assert(G.needsAct({ stage: "battle", hasPlayer: true, hasInput: true }) === false, "a locked battle move ends the turn");
assert(G.needsAct({ stage: "camp", hasPlayer: true, hasInput: false, sentCamp: false, canInput: true }) === true, "camp still needs the mini-game result");

var live = { c: {} };
live.c[sample.id] = 2;
live.c[other.id] = 1;
var day = G.localDay(Date.UTC(2026, 11, 30, 18, 0, 0));
var first = G.pastBaseline(null, { c: {} }, day);
assert(G.personalCounts(W, first).caught === 0, "a fresh phone has no past-night catches");
var saved = G.pastBaseline(null, live, day);
assert(saved.day === day && saved.c[sample.id] === 2, "the first baseline keeps an existing journal");
var tonight = { c: {} };
tonight.c[sample.id] = 2;
tonight.c[W.CREATURES[5].id] = 2;
var again = G.pastBaseline(saved, tonight, day);
assert(again.c[W.CREATURES[5].id] == null, "tonight's new catch is not past-night history");
assert(G.personalCounts(W, again).caught === 1, "past-night count ignores tonight's finds");
var nextDay = G.pastBaseline(saved, tonight, "2026-12-31");
assert(nextDay.c[W.CREATURES[5].id] === 2, "the next night folds yesterday into past history");
var beforeMidnight = new Date(2026, 11, 30, 23, 55, 0).getTime();
var afterMidnight = new Date(2026, 11, 31, 0, 5, 0).getTime();
var nextEvening = new Date(2026, 11, 31, 19, 0, 0).getTime();
assert(G.localDay(beforeMidnight) === G.localDay(afterMidnight), "11:55 PM and 12:05 AM are the same game night");
var lateSaved = G.pastBaseline(null, live, G.localDay(beforeMidnight));
var lateTonight = { c: {} };
lateTonight.c[sample.id] = 2;
lateTonight.c[W.CREATURES[5].id] = 2;
var acrossMidnight = G.pastBaseline(lateSaved, lateTonight, G.localDay(afterMidnight));
assert(acrossMidnight.c[W.CREATURES[5].id] == null, "a catch after midnight stays out of past nights in the same night");
var held = G.pastBaseline(lateSaved, lateTonight, "2026-12-31", true);
assert(held.c[W.CREATURES[5].id] == null && held.day === lateSaved.day, "the same room keeps its baseline if the night cutoff passes mid-run");
var rolled = G.pastBaseline(lateSaved, lateTonight, G.localDay(nextEvening), false);
assert(G.localDay(nextEvening) !== G.localDay(beforeMidnight), "the next evening is a new game night");
assert(rolled.c[W.CREATURES[5].id] === 2, "the next evening folds the previous night into past history");
assert(G.localDay(new Date(2026, 11, 31, 5, 59, 0).getTime()) === G.localDay(beforeMidnight), "5:59 AM still belongs to the night before");
assert(G.localDay(new Date(2026, 11, 31, 6, 0, 0).getTime()) === "2026-12-31", "6:00 AM starts the new game night");

var appSrc = fs.readFileSync(path.join(ROOT, "companions/halls/app.js"), "utf8");
var yieldFn = appSrc.slice(appSrc.indexOf("function syncGuideTurn"), appSrc.indexOf("function typeChip"));
assert(yieldFn.indexOf("guideDetail = \"\"") === -1, "a turn close keeps the open creature detail");
assert(yieldFn.indexOf("hideGuideCue()") !== -1 && yieldFn.indexOf("if (!guideYielded) hideGuideCue()") === -1, "Your turn hides as soon as this phone has acted");
assert(appSrc.indexOf("function paintGuideTurnCue") !== -1 && appSrc.slice(appSrc.indexOf("function paintGuideTurnCue"), appSrc.indexOf("function syncGuideTurn")).indexOf("hideGuideCue()") !== -1, "the extra cue helper hides itself when the stage line is already showing");
assert(yieldFn.indexOf("paintGuideTurnCue(yielding || guideYielded)") !== -1, "the extra Your turn cue is only for a guide that closed itself");
assert(appSrc.indexOf("function stageTurnVisible") !== -1 && appSrc.indexOf("guideClosedItself && phoneNeedsAct() && !stageTurnVisible()") !== -1, "the extra cue stays hidden while the stage line already says Your turn");
assert(yieldFn.indexOf("showGuideCue(\"Your turn\")") === -1, "a needed turn does not always raise the extra Your turn bar");
assert(appSrc.indexOf("pastJournal()") !== -1 && appSrc.indexOf("This phone, past nights") !== -1, "the guide reads a past-night baseline");
assert(appSrc.indexOf("pushGuideHist(\"detail\")") === -1, "creature detail does not add a second history entry");
assert(appSrc.indexOf("history.replaceState({ wh: \"room\" }") !== -1, "closing the guide replaces its history entry");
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
