#!/usr/bin/env node
/* Vault Heist first-decision timer: longer on vault 1 step 1 only.
   node tools/vault-choice-timer-test.js */
"use strict";

var path = require("path");
var E = require(path.join(__dirname, "..", "companions", "vault", "engine.js"));

var fails = 0;
function ok(cond, msg) {
  if (!cond) {
    fails++;
    console.error("FAIL " + msg);
  } else console.log("ok " + msg);
}

ok(E.FIRST_CHOICE_SEC === 20, "first-decision timer is 20s");
ok(E.choiceSeconds({ vault: 1, step: 1, seenTraps: [] }, { t: 12 }) === 20, "vault 1 first decision uses 20s");
ok(E.choiceSeconds({ vault: 1, step: 2, seenTraps: [] }, { t: 12 }) === 12, "vault 1 later decision stays 12s");
ok(E.choiceSeconds({ vault: 2, step: 1, seenTraps: [] }, { t: 12 }) === 12, "vault 2 first decision stays 12s");
ok(E.choiceSeconds({ vault: 1, step: 1, seenTraps: [] }, { t: 10 }) === 20, "10s setting still gives 20s on the first decision");
ok(E.choiceSeconds({ vault: 1, step: 2, seenTraps: [] }, { t: 10 }) === 10, "10s setting stays 10s after the first decision");
ok(E.choiceSeconds({ vault: 1, step: 1, seenTraps: [] }, { t: 15 }) === 23, "15s setting still lengthens the first decision");
ok(E.choiceSeconds({ vault: 1, step: 2, seenTraps: [] }, { t: 15 }) === 15, "15s setting stays 15s after the first decision");
ok(E.choiceSeconds({ vault: 1, step: 3, seenTraps: ["laser", "hound"] }, { t: 12 }) === 10, "two traps still shorten a later window to 10s");
ok(E.choiceSeconds({ vault: 2, step: 4, seenTraps: ["laser", "hound"] }, { t: 15 }) === 13, "two traps still shorten a 15s later window");
ok(E.laterChoiceSeconds({ vault: 1, step: 1, seenTraps: [] }, { t: 12 }) === 12, "laterChoiceSeconds keeps the old first-window length");
ok(E.isFirstVaultChoice({ vault: 1, step: 1 }) === true, "vault 1 step 1 is the first decision");
ok(E.isFirstVaultChoice({ vault: 1, step: 2 }) === false, "vault 1 step 2 is not the first decision");
ok(E.isFirstVaultChoice({ vault: 2, step: 1 }) === false, "vault 2 step 1 is not the first decision");

var state = E.createGame({ a: { name: "Alex" }, b: { name: "Blair" } }, function () { return 0.2; }, { t: 12 });
ok(state.vault === 1 && state.step === 0, "new game starts before the first card");
var guard = 0;
var flipped = null;
while (guard < 8) {
  flipped = E.flipNextCard(state);
  if (state.phase === "choose") break;
  if (state.phase === "bust" || state.phase === "vaultEnd") break;
  guard++;
}
if (state.phase === "choose" && state.vault === 1 && state.step === 1) {
  ok(E.choiceSeconds(state, state.cfg) === 20, "live first choose window is 20s");
  E.resolveChoices(state, { a: "stay", b: "stay" });
  E.flipNextCard(state);
  if (state.phase === "choose") {
    ok(E.choiceSeconds(state, state.cfg) === 12, "live second choose window stays 12s");
  } else {
    ok(state.step > 1, "second card advanced past the first decision");
  }
} else {
  ok(true, "first card was a bust, so the first choose window is covered by the state checks above");
}

if (fails) {
  console.error(fails + " failed");
  process.exit(1);
}
console.log("all vault choice timer tests passed");
