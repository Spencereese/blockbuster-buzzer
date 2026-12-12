/* Doodle Relay: a player who leaves mid-game must not leave a stale
   Write prompt, and the chain count follows who is still in the room.
   Run from the repo root: node tools/doodle-leave-test.js */
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var src = fs.readFileSync(path.join(__dirname, "../companions/doodle/engine.js"), "utf8");
var sandbox = { window: {} };
vm.runInNewContext(src, sandbox);
var E = sandbox.window.DoodleEngine;
var fails = 0;
function ok(cond, msg) {
  if (!cond) { fails++; console.log("FAIL " + msg); }
  else console.log("ok   " + msg);
}

var order = ["a", "b", "c", "d"];
var S = E.newGame(order, 1000, function () { return 0.1; }, false);
ok(S.n === 4 && S.r === 0, "four players start at step 1");
ok(E.taskFor(S, {}, order, "b") === "write", "step 1 is a fresh phrase");

/* Everyone but d wrote. d leaves before submitting. */
var book = { [S.gid]: { 0: { 0: { by: "a", w: "cat" } }, 1: { 0: { by: "b", w: "bus" } }, 2: { 0: { by: "c", w: "hat" } } } };
var live = ["a", "b", "c"];
var g = { stage: "play", s: JSON.stringify(S), a: 1 };
/* Force the deadline so the step advances once the remaining players are done.
   d has no entry and has left, so allDone should already be true. */
ok(E.allDone(S, book, live), "a leaver's blank does not block the step");
S.dl = 1000;
g.s = JSON.stringify(S);
var stepped = E.tick(g, 5000, { order: live, book: book });
ok(stepped.changed, "tick advances");
var S2 = JSON.parse(stepped.g.s);
ok(S2.r === 1, "remaining players move to step 2 of 4");
ok(E.taskFor(S2, book, live, "b") === "draw", "step 2 draws the previous phrase");
/* b at step 1 works on chain (1-1)=0, whose step 0 was a's cat. */
ok(E.taskFor(S2, book, live, "a") === "wait", "the player after a leaver does not get a fresh Write prompt");

var chains = E.activeChains(S2, live);
ok(chains.length === 3, "three players remain, so three chains");
ok(chains.indexOf(3) === -1, "the leaver's chain is not active");

if (fails) { console.error(fails + " failed"); process.exit(1); }
console.log("all ok");
