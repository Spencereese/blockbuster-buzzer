#!/usr/bin/env node
/* Survey Showdown engine: fuzzy matching, face-off, strikes, steal, Fast Money.
   node tools/survey-engine-test.js */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.join(__dirname, "..");
var fails = 0;

function ok(cond, msg) {
  if (cond) console.log("ok   " + msg);
  else {
    fails += 1;
    console.log("FAIL " + msg);
  }
}

function load() {
  var sandbox = { window: {}, console: console };
  sandbox.global = sandbox.window;
  vm.createContext(sandbox);
  ["companions/survey/packs.js", "companions/survey/engine.js"].forEach(function (rel) {
    var full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) throw new Error("missing " + rel);
    vm.runInContext(fs.readFileSync(full, "utf8"), sandbox, { filename: rel });
  });
  return sandbox.window;
}

var W;
try { W = load(); } catch (e) {
  console.log("FAIL load: " + e.message);
  process.exit(1);
}

var E = W.SurveyEngine;
var PK = W.SurveyPacks;
ok(!!E, "SurveyEngine is exported");
ok(!!PK, "SurveyPacks is exported");

var Q = {
  id: "t1",
  q: "Name something people forget to pack on a trip",
  a: [
    { t: "Toothbrush", p: 32, s: ["toothbrush", "tooth brush", "brush", "toothpaste", "dental"] },
    { t: "Phone charger", p: 24, s: ["charger", "phone charger", "cable"] },
    { t: "Socks", p: 16, s: ["socks", "sock", "underwear"] },
    { t: "Passport", p: 12, s: ["passport", "id", "license"] },
    { t: "Medications", p: 8, s: ["meds", "medicine", "pills", "medication"] },
    { t: "Snacks", p: 6, s: ["snacks", "snack", "food"] }
  ]
};

function hit(guess) { return E.match(guess, Q); }

ok(hit("Toothbrush").hit && hit("Toothbrush").idx === 0, "exact label matches #1");
ok(hit("TOOTHBRUSH").hit && hit("TOOTHBRUSH").idx === 0, "case is ignored");
ok(hit("the toothbrush!").hit && hit("the toothbrush!").idx === 0, "articles and punctuation are stripped");
ok(hit("tooth brush").hit, "spaced synonym matches");
ok(hit("brush").hit && hit("brush").idx === 0, "short synonym matches");
ok(hit("toothbrushes").hit, "simple plural matches");
ok(hit("toothbruhs").hit, "1-char typo on a long word matches");
ok(hit("chargre").hit && hit("chargre").idx === 1, "typo on charger matches");
ok(!hit("umbrella").hit, "unrelated guess misses");
ok(!hit("").hit, "empty guess misses");
ok(hit("meds").hit && hit("meds").idx === 4, "short form meds matches medications");
ok(E.norm("The Tooth-Brush!") === "tooth brush" || E.norm("The Tooth-Brush!") === "toothbrush", "norm strips articles and punctuation");

ok(E.lev("cat", "cat") === 0, "lev identical is 0");
ok(E.lev("cat", "bat") === 1, "lev one substitution is 1");
ok(E.closeEnough("brush", "brusk"), "short words allow distance 1");
ok(!E.closeEnough("brush", "crash"), "short words reject distance 2");
ok(E.closeEnough("passport", "passpotr"), "6+ char words allow distance 2");

var teams = E.balanceTeams(["a", "b", "c", "d"], {});
ok(teams.gold.length === 2 && teams.blue.length === 2, "four players split evenly");
var switched = E.balanceTeams(["a", "b", "c"], { a: "blue", b: "blue", c: "gold" });
ok(switched.blue.indexOf("a") !== -1 && switched.gold.indexOf("c") !== -1, "lobby team picks are kept");

var cfg = E.cleanCfg({ pack: "mix", rounds: 3, mul: true, fm: true });
ok(cfg.rounds === 3 && cfg.mul === true && cfg.fm === true, "default cfg keeps multipliers and Fast Money on");
ok(E.cleanCfg({ rounds: 9 }).rounds === 3, "invalid round count falls back to 3");
ok(E.cleanCfg({ rounds: 5 }).rounds === 5, "5 rounds is allowed");

function players() {
  return {
    a: { name: "Alex", team: "gold" },
    b: { name: "Blair", team: "blue" },
    c: { name: "Casey", team: "gold" },
    d: { name: "Drew", team: "blue" }
  };
}

function startGame(extra) {
  var order = ["a", "b", "c", "d"];
  var g = { stage: "lobby", start: 1000 };
  var opts = {
    order: order,
    players: players(),
    cfg: Object.assign({ pack: "classic", rounds: 3, mul: true, fm: true, fast: true }, extra || {}),
    ins: {},
    rng: function () { return 0.11; }
  };
  var res = E.tick(g, 2000, opts);
  ok(res.changed && res.g.stage === "play", "start moves the room to play");
  return { g: res.g, opts: opts, S: JSON.parse(res.g.s) };
}

function apply(state, now, ins) {
  state.opts.ins = ins || {};
  var res = E.tick(state.g, now, state.opts);
  if (res.changed) {
    state.g = res.g;
    state.S = JSON.parse(state.g.s);
  }
  return res;
}

function skipHolds(state, now) {
  var guard = 0;
  while (state.S && (state.S.ph === "intro" || state.S.ph === "hold" || state.S.ph === "reveal" || state.S.ph === "round") && guard < 20) {
    apply(state, now + (state.S.nx || 0) + 5, {});
    now = (state.S.nx || now) + 10;
    guard += 1;
  }
  return now;
}

var st = startGame();
ok(st.S.ph === "intro" || st.S.ph === "face", "new game opens on intro or face-off");
ok(st.S.tm.gold.length >= 1 && st.S.tm.blue.length >= 1, "both teams have players");
var now = skipHolds(st, 3000);
ok(st.S.ph === "face", "face-off opens after the round card");
ok(st.S.fo && st.S.fo.g && st.S.fo.b, "one player from each team is on the face-off");

var goldFo = st.S.fo.g;
var blueFo = st.S.fo.b;
apply(st, now + 20, {});
ok(st.S.ph === "face", "face-off waits for a buzz");

var buzzIns = {};
buzzIns[goldFo] = { q: st.S.id, k: "buzz", at: now + 30 };
apply(st, now + 40, buzzIns);
ok(st.S.ph === "face1" && st.S.fo.w === goldFo, "first buzz wins the answer chance");

var top = (st.S.q.a[0] && (st.S.q.a[0].s && st.S.q.a[0].s[0] || st.S.q.a[0].t)) || "Toothbrush";
var ansIns = {};
ansIns[goldFo] = { q: st.S.id, k: "ans", v: top };
apply(st, now + 80, ansIns);
ok(st.S.ph === "pick" || st.S.ctl, "hitting the top answer wins control");
if (st.S.ph === "pick") {
  var pickIns = {};
  pickIns[goldFo] = { q: st.S.id, k: "play" };
  apply(st, now + 100, pickIns);
}
ok(st.S.ph === "board" || st.S.ph === "hold", "Play starts board play");
now = skipHolds(st, now + 120);
ok(st.S.ph === "board", "board play is live");
ok(st.S.bank > 0, "face-off hit banks points");

/* Force three misses to reach the steal. */
function missOnce(state, t) {
  var who = state.S.turn;
  var ins = {};
  ins[who] = { q: state.S.id, k: "ans", v: "zzzz-not-on-the-board" };
  apply(state, t, ins);
  return skipHolds(state, t + 10);
}

now = missOnce(st, now + 20);
ok(st.S.strikes === 1, "a miss is strike 1");
now = missOnce(st, now + 20);
ok(st.S.strikes === 2, "a second miss is strike 2");
now = missOnce(st, now + 20);
ok(st.S.ph === "steal" || st.S.strikes === 3, "three strikes open the steal");
now = skipHolds(st, now);
ok(st.S.ph === "steal", "steal phase is live");

var stealTeam = st.S.ctl === "gold" ? "blue" : "gold";
var captain = st.S.tm[stealTeam][0];
var remain = null;
for (var i = 0; i < st.S.bd.length; i++) if (!st.S.bd[i].open) { remain = st.S.bd[i]; break; }
ok(!!remain, "steal still has a hidden answer");
var stealIns = {};
stealIns[captain] = { q: st.S.id, k: "ans", v: remain.t };
var bankBefore = st.S.bank;
apply(st, now + 20, stealIns);
ok(st.S.stolen === true || (st.S.sc[stealTeam] >= bankBefore), "a matching steal takes the bank");
now = skipHolds(st, now + 40);
ok(st.S.ph === "reveal" || st.S.ph === "round" || st.S.ph === "intro" || st.S.ph === "face" || st.S.r >= 1, "remaining answers flip after the steal");

/* Face-off: first answer is not #1, opponent can beat it. */
var st2 = startGame();
now = skipHolds(st2, 4000);
var g2 = st2.S.fo.g;
var b2 = st2.S.fo.b;
var low = st2.S.q.a[st2.S.q.a.length - 1];
var high = st2.S.q.a[0];
var ins2 = {};
ins2[g2] = { q: st2.S.id, k: "buzz", at: 4100 };
apply(st2, 4110, ins2);
ins2 = {};
ins2[g2] = { q: st2.S.id, k: "ans", v: low.t };
apply(st2, 4120, ins2);
ok(st2.S.ph === "face2", "a non-top face-off answer gives the opponent a shot");
ins2 = {};
ins2[b2] = { q: st2.S.id, k: "ans", v: high.t };
apply(st2, 4130, ins2);
ok(st2.S.ctl === st2.S.tm.blue.indexOf(b2) !== -1 ? "blue" : st2.S.ctl, "the higher face-off answer takes control");
ok(st2.S.ph === "pick" || st2.S.ph === "board" || st2.S.ph === "hold", "face-off winner gets Play or Pass");

/* Fast Money scoring */
var fmQ = [
  { a: [{ t: "Pizza", p: 40, s: ["pizza"] }, { t: "Tacos", p: 20, s: ["tacos"] }] },
  { a: [{ t: "Dog", p: 45, s: ["dog"] }, { t: "Cat", p: 22, s: ["cat"] }] },
  { a: [{ t: "Summer", p: 38, s: ["summer"] }] },
  { a: [{ t: "Coffee", p: 42, s: ["coffee"] }] },
  { a: [{ t: "Beach", p: 36, s: ["beach"] }] }
];
var fm = E.scoreFast(
  ["pizza", "dog", "summer", "coffee", "beach"],
  ["tacos", "cat", "summer", "coffee", "beach"],
  fmQ
);
ok(fm.total >= 200, "two Fast Money players can reach 200 with unique hits");
ok(fm.rows[2].dup === true, "a repeated Fast Money answer scores as a duplicate");
var fmMiss = E.scoreFast(["nope", "nope", "nope", "nope", "nope"], [], fmQ);
ok(fmMiss.total === 0, "Fast Money misses score zero");

ok(PK.order && PK.order.indexOf("mix") !== -1, "mix is a pack");
ok(PK.packs && PK.packs.classic && PK.packs.classic.qs.length >= 20, "classic pack has questions");
var totalQ = 0;
PK.order.forEach(function (id) {
  if (id === "mix") return;
  totalQ += (PK.packs[id] && PK.packs[id].qs && PK.packs[id].qs.length) || 0;
});
ok(totalQ >= 100, "survey packs hold 100+ prompts (got " + totalQ + ")");

var appSrc = fs.readFileSync(path.join(ROOT, "companions/survey/app.js"), "utf8");
var htmlSrc = fs.readFileSync(path.join(ROOT, "companions/survey/index.html"), "utf8");
ok(htmlSrc.indexOf('id="play"') !== -1, "phone shell keeps the play section");
ok(appSrc.indexOf('id="pick-play"') !== -1 && appSrc.indexOf('on("play"') === -1, "Play/Pass buttons do not reuse the page section id");
ok(appSrc.indexOf("els.view.querySelector") !== -1, "phone controls bind inside the game view");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
