/* Higher/Lower anchors and typed guesses stay inside each question's range.
   Run from the repo root: node tools/close-hilo-test.js */
"use strict";
const path = require("path");
const root = path.resolve(__dirname, "..");
global.window = global;
require(root + "/companions/close/packs.js");
require(root + "/companions/close/engine.js");
const E = window.CloseEngine;
const PK = window.CloseEnoughPacks;
const NOW = new Date().getFullYear();
let fails = 0;
let anchors = 0;
let questions = 0;
function ok(c, m, x) {
  if (c) return;
  fails++;
  if (fails <= 40) console.log("  FAIL " + m + (x !== undefined ? " -- " + JSON.stringify(x) : ""));
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function closeBand(a) {
  const x = Math.abs(a);
  if (x < 20) return { min: 1, max: 3 };
  const min = Math.max(1, Math.round(x * 0.08));
  const max = Math.max(min, Math.round(x * 0.30));
  return { min: min, max: max };
}
function offsetOk(a, dec, b) {
  const band = closeBand(a);
  const off = Math.abs(dec - a);
  const lowRoom = a - Math.max(1, (b.lo || 0) + 1);
  const highRoom = b.hi == null ? band.max : (b.hi - 1) - a;
  const fit = Math.max(lowRoom, highRoom, 1);
  const minNeed = Math.min(band.min, fit);
  if (off + 1e-9 < minNeed) return false;
  if (off - 1e-9 > band.max && off - 1e-9 > fit) return false;
  if (off - 1e-9 > band.max && fit >= band.min) return false;
  return off >= 1 && dec !== 0;
}
function tipValues(text) {
  const scales = { million: 1e6, billion: 1e9, trillion: 1e12, quadrillion: 1e15, quintillion: 1e18 };
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(million|billion|trillion|quadrillion|quintillion)?/gi;
  const out = [];
  let m;
  while ((m = re.exec(text))) {
    let n = Number(m[1].replace(/,/g, ""));
    if (m[2]) n *= scales[m[2].toLowerCase()];
    out.push(n);
  }
  return out;
}
function inRange(n, b) {
  if (!(n >= b.lo)) return false;
  if (b.hi != null && n > b.hi) return false;
  return true;
}

console.log("question data");
const seen = {};
const facts = [];
Object.keys(PK.packs).forEach(function (id) {
  const pack = PK.packs[id];
  const qs = pack.qs || [];
  qs.forEach(function (q) {
    questions++;
    ok(q.id && !seen[q.id], "duplicate or missing id " + q.id);
    seen[q.id] = id;
    ok(typeof q.q === "string" && q.q.length > 8, q.id + " question text");
    ok(typeof q.a === "number" && isFinite(q.a) && q.a >= 0, q.id + " answer", q.a);
    ok(typeof q.u === "string", q.id + " unit field");
    ok(typeof q.n === "string" && q.n.length > 3, q.id + " source note");
    const year = E.isYear(q.q);
    if (!q.u) ok(year, q.id + " blank unit only on year questions", q.q);
    if (/\bpercent\b|%/.test(q.q)) ok(q.u === "%", q.id + " percent questions use u: '%'");
    const b = E.bounds(q);
    ok(q.a >= b.lo && (b.hi == null || q.a <= b.hi), q.id + " answer inside its range", { a: q.a, b: b, q: q.q });
    if (q.a === Math.round(q.a)) ok(b.int, q.id + " whole answer is an integer range");
    facts.push({ pack: id, q: q, b: b });
  });
});
ok(questions > 300, "audited the full bank", questions);

function factBy(id) {
  return facts.filter(function (row) { return row.q.id === id; })[0];
}
function kindOf(id, kind, hi) {
  const row = factBy(id);
  ok(!!row, "missing " + id);
  if (!row) return;
  ok(row.b.kind === kind, id + " kind " + kind, row.b);
  if (hi !== undefined) ok(row.b.hi === hi, id + " hi " + hi, row.b.hi);
}
kindOf("fd13", "pct", 100);
kindOf("fd31", "pct", 100);
kindOf("fd37", "pct", 100);
kindOf("bo24", "pct", 100);
kindOf("bo25", "pct", 100);
kindOf("bo37", "pct", 100);
kindOf("an39", "hours", 24);
kindOf("an19", "deg", 360);
kindOf("sp37", "deg", 180);
kindOf("sr22", "score", 180);
kindOf("wh05", "age", 130);
kindOf("sp15", "num", null);
kindOf("sp12", "year", NOW);
kindOf("hi37", "bce", 5000);
kindOf("wh21", "bce", 5000);
const halley = factBy("sp33");
ok(halley && halley.b.kind === "year" && halley.b.hi > 2061 && halley.b.hi <= NOW + 200, "Halley year stays in a near future", halley && halley.b);

console.log("anchors");
facts.forEach(function (row) {
  const q = row.q;
  const b = row.b;
  const plain = b.kind === "year" || b.kind === "bce";
  const answerFace = (q.u === "%" || (q.u && q.u.charAt(0) === "\u00b0"))
    ? E.withUnit(q.a, q.u, plain)
    : E.fmt(q.a, plain);
  for (let n = 0; n < 40; n++) {
    const dec = E.hiloAnchor(q, mulberry32(q.id.charCodeAt(0) * 1000 + n * 17 + q.a));
    anchors++;
    const label = E.hiloLabel({ dec: dec, u: q.u, y: plain ? 1 : 0 });
    ok(typeof dec === "number" && isFinite(dec), q.id + " anchor number", dec);
    ok(dec > b.lo, q.id + " anchor above the low bound", { dec: dec, lo: b.lo, a: q.a });
    ok(b.hi == null || dec < b.hi, q.id + " anchor below the high bound", { dec: dec, hi: b.hi, a: q.a });
    ok(dec !== q.a, q.id + " anchor is not the answer", dec);
    ok(dec !== 0, q.id + " anchor is never zero", dec);
    ok(offsetOk(q.a, dec, b), q.id + " anchor stays inside the closeness band", { dec: dec, a: q.a, band: closeBand(q.a), kind: b.kind });
    if (b.int) ok(dec === Math.round(dec), q.id + " whole unit stays whole", dec);
    ok(dec >= 0, q.id + " anchor is not negative", dec);
    ok(label && !/e/i.test(label), q.id + " anchor formats like the answer", label);
    ok(label !== answerFace, q.id + " anchor does not display as the answer", { label: label, answerFace: answerFace });
    if (b.kind === "pct") {
      ok(dec > 0 && dec < 100, q.id + " percent anchor is between 0 and 100", dec);
      ok(/%$/.test(label), q.id + " percent anchor shows %", label);
    }
    if (b.kind === "year" && q.a <= NOW) ok(dec < NOW, q.id + " past year anchor is not in the future", dec);
    if (b.kind === "bce") ok(dec >= 1 && dec <= 5000, q.id + " B.C. year anchor", dec);
  }
});
ok(anchors === questions * 40, "anchor count", { anchors: anchors, questions: questions });

console.log("tips stay in range");
facts.forEach(function (row) {
  const q = row.q;
  const b = row.b;
  const y = b.kind === "year" || b.kind === "bce";
  for (let n = 0; n < 12; n++) {
    const rng = mulberry32(9000 + n * 13 + q.a);
    const tip = E.trueTip(q.a, rng, y, q);
    const nums = tipValues(tip);
    ok(nums.length >= 1, q.id + " true tip has a number", tip);
    nums.forEach(function (num) {
      ok(inRange(num, b), q.id + " true tip inside range", { tip: tip, num: num, b: b });
    });
    if (/^It's (more than|after) /.test(tip)) ok(nums[0] < q.a, q.id + " true low tip", tip);
    else if (/^It's (less than|before) /.test(tip)) ok(nums[0] > q.a, q.id + " true high tip", tip);
    else if (/^It's between /.test(tip)) ok(nums.length === 2 && nums[0] < q.a && q.a < nums[1], q.id + " true range tip", tip);
    else ok(false, q.id + " unknown true tip", tip);
    ["lo", "hi"].forEach(function (dir) {
      const fake = E.fakeTip(q.a, dir, mulberry32(12000 + n * 19 + q.a + dir.charCodeAt(0)), y, q);
      const fn = tipValues(fake);
      ok(fn.length === 1, q.id + " fake tip has one number", fake);
      if (!fn.length) return;
      ok(inRange(fn[0], b), q.id + " fake tip inside range", { fake: fake, b: b });
      if (/^It's (less than|before) /.test(fake)) ok(fn[0] <= q.a, q.id + " fake low is false", fake);
      else if (/^It's (more than|after) /.test(fake)) ok(fn[0] >= q.a, q.id + " fake high is false", fake);
      else ok(false, q.id + " unknown fake tip", fake);
    });
  }
});

console.log("keypad and guess clamps");
const melon = factBy("fd13").q;
ok(E.limitNum(150, melon) === 100, "percent guess clamps at 100");
ok(E.limitNum(100, melon) === 100, "100% is a legal guess");
ok(E.limitNum(0, melon) === 0, "0% is a legal guess");
ok(E.limitNum(92, melon) === 92, "exact percent stays");
ok(E.nextDigits("9", "000", melon) === "9", "9000 blocked on a percent");
ok(E.nextDigits("10", "0", melon) === "100", "100 still fits");
ok(E.nextDigits("100", "0", melon) === "100", "past 100 blocked");
ok(E.nextDigits("50", "0", melon) === "50", "500 blocked");
ok(E.nextDigits("", "8", melon) === "8", "first digit still works");
const bat = factBy("an39").q;
ok(E.limitNum(30, bat) === 24, "hours in a day clamp at 24");
ok(E.nextDigits("2", "5", bat) === "2", "25 hours blocked");
ok(E.nextDigits("2", "0", bat) === "20", "20 hours allowed");
ok(E.nextDigits("2", "4", bat) === "24", "24 hours allowed");
const dart = factBy("sr22").q;
ok(E.limitNum(181, dart) === 180 && E.hiloAnchor(dart, function () { return 0.99; }) < 180, "darts stay at or under 180");
const moon = factBy("sp12").q;
ok(E.limitNum(9999, moon) === NOW, "a past year cannot be typed in the future");
ok(E.limitNum(1981, moon) === 1981, "the real year still locks");
const jup = factBy("sp15").q;
ok(E.limitNum(30, jup) === 30, "a Jupiter day is not capped at 24 hours");
const comet = factBy("sp33").q;
ok(E.limitNum(3000, comet) === comet.a + 80 || E.limitNum(3000, comet) <= NOW + 200, "Halley guesses stay near", E.limitNum(3000, comet));
ok(E.limitNum(3000, comet) >= 2061, "the Halley cap still includes the answer", E.bounds(comet));

console.log("family prompts");
PK.packs.family.prompts.forEach(function (prompt) {
  const b = E.bounds({ q: prompt, text: prompt, a: 0, u: "" });
  ok(b.lo >= 0 && (b.hi == null || b.hi > b.lo), "family range " + prompt, b);
  if (/\bwhat year\b/i.test(prompt)) ok(b.kind === "year" && b.hi === NOW, "family year " + prompt, b);
  if (/\bhow old\b/i.test(prompt)) ok(b.kind === "age" && b.hi === 130, "family age " + prompt, b);
  if (/hours did I sleep|hours of screen time/i.test(prompt)) ok(b.hi === 24, "family hours " + prompt, b);
  if (/states have I/i.test(prompt)) ok(b.hi === 50, "family states " + prompt, b);
});
const sleep = { q: "How many hours did I sleep last night?", a: 0, u: "" };
ok(E.nextDigits("2", "9", sleep) === "2", "sleep pad blocks 29 hours");
ok(E.limitNum(40, sleep) === 24, "sleep answer clamps at 24");

console.log("a played higher/lower round");
function playUntilHilo(seed) {
  const rng = mulberry32(seed);
  let g = { stage: "lobby", start: 1000 };
  let now = 1000;
  const order = ["a", "b"];
  function step(ins) {
    const res = E.tick(g, now, { order: order, ins: ins || {}, cfg: { pack: "mix", rounds: 8, tw: true }, rng: rng });
    if (res.changed) g = res.g;
    return res;
  }
  step();
  for (let n = 0; n < 80; n++) {
    const S = JSON.parse(g.s);
    if (S.rt === "hilo" && S.ph === "guess" && S.q) return S;
    if (S.ph === "over") return S;
    if (S.ph === "guess" || S.ph === "tell") {
      const ins = {};
      if (S.ph === "tell") ins.a = { q: S.id, tell: 4, pi: 0 };
      else if (S.rt === "range") {
        ins.a = { q: S.id, lo: 1, hi: 10 };
        ins.b = { q: S.id, lo: 1, hi: 12 };
      } else if (S.rt === "show") {
        ins.a = { q: S.id, p1: 1, p2: 1, p3: 1 };
        ins.b = { q: S.id, p1: 2, p2: 2, p3: 2 };
      } else if (S.rt !== "hilo") {
        ins.a = { q: S.id, v: 3 };
        ins.b = { q: S.id, v: 4 };
      }
      now = (S.dl || now) + 900;
      step(ins);
    } else {
      now = Math.max(now + 1, S.nx || now + 1);
      step();
    }
  }
  return JSON.parse(g.s);
}
for (let seed = 1; seed <= 6; seed++) {
  const S = playUntilHilo(seed);
  ok(S && S.rt === "hilo" && S.q && typeof S.q.dec === "number", "reached higher/lower seed " + seed, S && { rt: S.rt, ph: S.ph, r: S.r });
  if (!S || !S.q || S.rt !== "hilo") continue;
  const b = E.bounds(S.q);
  ok(S.q.dec !== S.q.a && S.q.dec > b.lo && (b.hi == null || S.q.dec < b.hi), "live anchor in range", { q: S.q.text, dec: S.q.dec, a: S.q.a, b: b });
  ok(E.hiloLabel(S.q) === ((S.q.u === "%" || (S.q.u && S.q.u.charAt(0) === "\u00b0")) ? E.withUnit(S.q.dec, S.q.u, !!S.q.y) : E.fmt(S.q.dec, !!S.q.y)), "live label matches the answer format", E.hiloLabel(S.q));
}

console.log("higher/lower split");
let hiCalls = 0;
let loCalls = 0;
facts.forEach(function (row) {
  if (E.isYear(row.q.q) || row.q.a < 3) return;
  for (let n = 0; n < 20; n++) {
    const dec = E.hiloAnchor(row.q, mulberry32(row.q.id.charCodeAt(0) * 1000 + n * 17 + row.q.a));
    if (row.q.a > dec) hiCalls += 1;
    else loCalls += 1;
  }
});
const split = hiCalls + loCalls;
ok(split > 0 && hiCalls / split > 0.4 && hiCalls / split < 0.6, "Higher and Lower each land near half the time", { hiCalls: hiCalls, loCalls: loCalls, split: split });

if (fails) {
  console.log("FAILED", fails, "across", questions, "questions and", anchors, "anchors");
  process.exit(1);
}
console.log("hilo-bounds PASSED", questions, "questions,", anchors, "anchors");
