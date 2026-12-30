/* Bet the Board rules: sorting, stacking, odds, closest-without-going-over,
   Smaller than all, closest-guess bonus, and Double-Down final payouts.
   Run from the repo root: node tools/wagers-engine-test.js */
"use strict";
const path = require("path");
const root = path.resolve(__dirname, "..");
global.window = global;
require(root + "/companions/wagers/engine.js");
const E = window.WagersEngine;

let fails = 0;
function ok(c, m, x) {
  if (c) return;
  fails++;
  if (fails <= 50) console.log("  FAIL " + m + (x !== undefined ? " -- " + JSON.stringify(x) : ""));
}
function eq(a, b, m) {
  ok(a === b, m, { got: a, want: b });
}

console.log("parse and format");
eq(E.parseGuess("42"), 42, "integer");
eq(E.parseGuess("3.5"), 3.5, "decimal");
eq(E.parseGuess("1,200"), 1200, "commas");
eq(E.parseGuess("  8.25  "), 8.25, "trim");
ok(E.parseGuess("abc") == null, "reject letters");
ok(E.parseGuess("12e3") == null, "reject exponent junk");
ok(E.parseGuess("") == null, "reject empty");
ok(E.parseGuess("-4") == null, "reject negative");
ok(E.parseGuess("1.2.3") == null, "reject double dot");
eq(E.formatNum(1967), "1,967", "group thousands");
eq(E.formatNum(3.5), "3.5", "keep decimal");

console.log("sort and stack");
const stacked = E.buildSlots({
  a: 10, b: 4, c: 10, d: 22, e: 4
});
eq(stacked.length, 4, "STA plus 3 unique guesses");
eq(stacked[0].id, "sta", "STA is far left");
eq(stacked[0].odds, 6, "STA pays 6:1");
eq(stacked[1].val, 4, "lowest guess first");
eq(stacked[1].uids.join(","), "b,e", "identical 4s stack");
eq(stacked[2].val, 10, "middle unique");
eq(stacked[2].uids.join(","), "a,c", "identical 10s stack");
eq(stacked[3].val, 22, "highest guess last");

console.log("odds curve");
function oddsOf(nUnique) {
  const g = {};
  let i;
  for (i = 0; i < nUnique; i++) g["p" + i] = (i + 1) * 10;
  return E.buildSlots(g).map(function (s) { return s.odds; });
}
eq(oddsOf(1).join(","), "6,2", "one guess: STA 6, center 2");
eq(oddsOf(2).join(","), "6,2,2", "two guesses: both centers 2");
eq(oddsOf(3).join(","), "6,3,2,3", "three guesses");
eq(oddsOf(5).join(","), "6,4,3,2,3,4", "five guesses");
eq(oddsOf(7).join(","), "6,5,4,3,2,3,4,5", "seven guesses");
eq(oddsOf(8).join(","), "6,5,4,3,2,2,3,4,5", "eight guesses two centers");
eq(oddsOf(10).join(","), "6,5,5,4,3,2,2,3,4,5,5", "ten guesses cap at 5:1");

console.log("closest without going over");
const slots = E.buildSlots({ a: 10, b: 20, c: 30, d: 40 });
eq(E.winningSlotId(slots, 30), slots.filter(function (s) { return s.val === 30; })[0].id, "exact hits");
eq(E.winningSlotId(slots, 29), slots.filter(function (s) { return s.val === 20; })[0].id, "under 30 wins 20");
eq(E.winningSlotId(slots, 9), "sta", "all over -> STA");
eq(E.winningSlotId(slots, 40), slots.filter(function (s) { return s.val === 40; })[0].id, "highest exact");
eq(E.winningSlotId(slots, 100), slots.filter(function (s) { return s.val === 40; })[0].id, "all under -> highest");

console.log("payouts, bonus, double-down");
const players = {
  a: { name: "Alex" },
  b: { name: "Blair" },
  c: { name: "Casey" },
  d: { name: "Drew" }
};
let S = E.createGame(players, [
  { q: "Q1", a: 30, unit: "", note: "n1" },
  { q: "Q2", a: 12, unit: "", note: "n2" },
  { q: "Q3", a: 8, unit: "", note: "n3" },
  { q: "Q4", a: 50, unit: "", note: "n4" },
  { q: "Q5", a: 7, unit: "", note: "n5" }
], { rounds: 5, dd: 1, bonus: 1, t: 40 }, function () { return 0; });
eq(S.players.a.bank, 0, "start at 0 chips");
E.beginGuess(S);
E.lockGuess(S, "a", 10);
E.lockGuess(S, "b", 20);
E.lockGuess(S, "c", 30);
E.lockGuess(S, "d", 40);
E.openBoard(S);
ok(S.slots && S.slots.length === 5, "board has STA + 4");
const winId = E.winningSlotId(S.slots, 30);
const winSlot = S.slots.filter(function (s) { return s.id === winId; })[0];
eq(winSlot.val, 30, "30 is the winning guess");
eq(winSlot.odds, 2, "with 4 unique guesses, 30 is a center slot at 2:1");

E.lockBet(S, "a", { s0: winId, s1: winId, extra: 0 });
E.lockBet(S, "b", { s0: "sta", s1: winId, extra: 0 });
E.lockBet(S, "c", { s0: winId, s1: S.slots[1].id, extra: 0 });
E.lockBet(S, "d", { s0: S.slots[4].id, s1: S.slots[4].id, extra: 0 });
E.reveal(S);
/* Casey wrote 30: closest bonus +300. Alex stacked both chips on 2:1 -> +400.
   Blair split STA miss + 2:1 hit -> +200. Casey one hit 2:1 -> +200 plus bonus.
   Drew both on 40 miss -> 0. */
eq(S.players.a.bank, 400, "Alex 2x 2:1");
eq(S.players.b.bank, 200, "Blair one 2:1");
eq(S.players.c.bank, 200 + 300, "Casey hit + closest bonus");
eq(S.players.d.bank, 0, "Drew missed");
ok(S.bonusUids.indexOf("c") !== -1, "Casey earned closest bonus");

/* Round with everyone over: STA 6:1 */
E.nextRound(S);
E.beginGuess(S);
E.lockGuess(S, "a", 20);
E.lockGuess(S, "b", 21);
E.lockGuess(S, "c", 22);
E.lockGuess(S, "d", 23);
E.openBoard(S);
eq(E.winningSlotId(S.slots, 12), "sta", "all guesses over 12");
E.lockBet(S, "a", { s0: "sta", s1: "sta", extra: 0 });
E.lockBet(S, "b", { s0: "sta", s1: S.slots[1].id, extra: 0 });
E.lockBet(S, "c", { s0: S.slots[1].id, s1: S.slots[2].id, extra: 0 });
E.lockBet(S, "d", { s0: S.slots[3].id, s1: S.slots[4].id, extra: 0 });
const beforeA = S.players.a.bank;
E.reveal(S);
eq(S.players.a.bank, beforeA + 1200, "STA 6:1 twice = +1200");
eq(S.winId, "sta", "winning slot is STA");
eq((S.bonusUids || []).length, 0, "STA win pays no closest bonus");

/* Skip to final round and Double-Down */
while (S.round < S.rounds) {
  E.nextRound(S);
  if (S.stage === "over") break;
  E.beginGuess(S);
  E.lockGuess(S, "a", 5);
  E.lockGuess(S, "b", 6);
  E.lockGuess(S, "c", 7);
  E.lockGuess(S, "d", 9);
  E.openBoard(S);
  const wid = E.winningSlotId(S.slots, S.q.a);
  E.lockBet(S, "a", { s0: wid, s1: wid, extra: 0 });
  E.lockBet(S, "b", { s0: wid, s1: wid, extra: 0 });
  E.lockBet(S, "c", { s0: wid, s1: wid, extra: 0 });
  E.lockBet(S, "d", { s0: wid, s1: wid, extra: 0 });
  if (S.round === S.rounds) {
    ok(S.final === true, "last round is final");
    const bankC = S.players.c.bank;
    ok(bankC > 0, "Casey has a stack to double down");
    E.lockBet(S, "c", { s0: wid, s1: wid, extra: bankC });
    eq(S.players.c.bank, 0, "double-down deducts the stack at lock");
    E.reveal(S);
    const odds = S.slots.filter(function (s) { return s.id === wid; })[0].odds;
    /* two free chips * odds * 100 + extra * odds + closest bonus if Casey wrote winner */
    const wrote = S.slots.filter(function (s) { return s.id === wid; })[0].uids.indexOf("c") !== -1;
    const expect = bankC + (200 * odds) + (bankC * odds) + (wrote && S.cfg.bonus ? 300 : 0);
    eq(S.players.c.bank, expect, "double-down pays extra at slot odds");
  } else {
    E.reveal(S);
  }
}
E.nextRound(S);
eq(S.stage, "over", "game ends after last reveal");
const st = E.standings(S);
ok(st.length === 4, "four standings");
ok(st[0].bank >= st[1].bank, "sorted by bankroll");

console.log("cfg");
const cfg = E.normCfg({ rounds: 9, dd: 0, bonus: 0, t: 30 });
eq(cfg.rounds, 9, "9 rounds");
eq(cfg.dd, 0, "dd off");
eq(cfg.bonus, 0, "bonus off");
eq(cfg.t, 30, "timer 30");
eq(E.normCfg({}).rounds, 7, "default 7 rounds");
eq(E.normCfg({}).dd, 1, "dd on by default");
eq(E.normCfg({}).bonus, 1, "bonus on by default");

console.log("bonus off");
S = E.createGame(players, [{ q: "Q", a: 10, unit: "", note: "n" }], { rounds: 5, bonus: 0, dd: 0 }, function () { return 0; });
E.beginGuess(S);
E.lockGuess(S, "a", 10);
E.lockGuess(S, "b", 8);
E.lockGuess(S, "c", 12);
E.lockGuess(S, "d", 9);
E.openBoard(S);
const w = E.winningSlotId(S.slots, 10);
E.lockBet(S, "a", { s0: w, s1: w, extra: 0 });
E.lockBet(S, "b", { s0: w, s1: w, extra: 0 });
E.lockBet(S, "c", { s0: w, s1: w, extra: 0 });
E.lockBet(S, "d", { s0: w, s1: w, extra: 0 });
E.reveal(S);
eq(S.players.a.bank, 200 * S.slots.filter(function (s) { return s.id === w; })[0].odds, "bonus off: no +300");

if (fails) {
  console.log(fails + " failed");
  process.exit(1);
}
console.log("all ok");
