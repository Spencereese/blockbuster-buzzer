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


console.log("higher/lower question selection");
const excludedHilo = {
  ev01: 1, ev03: 1, ev04: 1, ev05: 1, ev06: 1, ev07: 1, ev08: 1, ev10: 1, ev18: 1,
  ev21: 1, ev22: 1, ev23: 1, ev24: 1, sp28: 1, sp42: 1, bo13: 1, hi22: 1, sr19: 1,
  sr22: 1, mv03: 1, fd13: 1, fd19: 1, hi45: 1, wh05: 1
};
function yearFact(f) {
  return E.isYear(f.q) || !f.u || /^(B\.?C\.?|BCE)$/.test(f.u);
}
function blockedHilo(f) {
  return f.a < 20 || yearFact(f) || !!excludedHilo[f.id];
}
Object.keys(excludedHilo).forEach(function (id) {
  ok(!!factBy(id), "excluded higher/lower fact still exists " + id);
});
facts.forEach(function (row) {
  const f = row.q;
  ok(E.hiloOk(f) === !blockedHilo(f), f.id + " higher/lower eligibility", f.q);
  ok(f.id !== "sp18" && !/how old is Earth/i.test(f.q), "Earth's age question is removed", f.id);
  if (!blockedHilo(f)) {
    let lower = 0, higher = 0;
    for (let n = 0; n < 60; n++) {
      const dec = E.hiloAnchor(f, mulberry32(700 + n * 31));
      if (dec < f.a) lower++; else higher++;
      if (f.u === "%") ok(dec > 0 && dec <= 90, f.id + " percentage decoy stays away from 100", dec);
    }
    ok(lower > 0 && higher > 0, f.id + " higher/lower can go both ways", { lower: lower, higher: higher });
  }
});
const replacement = E.factById("sp44");
ok(replacement && seen.sp44 === "space" && E.hiloOk(replacement), "space pack has a replacement fact");

function playFullGame(seed, pack, avoid) {
  const rng = mulberry32(seed);
  const cfg = { pack: pack, rounds: 15, tw: true };
  const order = ["a", "b"];
  let g = { stage: "lobby", start: 1000 };
  let now = 1000;
  const drawn = [];
  const steps = {};
  for (let n = 0; n < 1000 && (n === 0 || g.stage !== "over"); n++) {
    const res = E.tick(g, now, { order: order, ins: {}, cfg: cfg, rng: rng, avoid: avoid || [] });
    if (res.changed) g = res.g;
    const S = JSON.parse(g.s);
    if ((S.ph === "guess" || S.ph === "reveal") && S.q && !S.q.fam && !steps[S.id]) {
      steps[S.id] = 1;
      if (S.q.parts) S.q.parts.forEach(function (p) { drawn.push({ rt: S.rt, q: p, before: null }); });
      else drawn.push({ rt: S.rt, q: S.q });
    }
    if (g.stage === "over" || S.ph === "over") return { S: S, drawn: drawn, done: true };
    if (res.changed && n === 0) continue;
    if (S.ph === "guess") {
      if (now <= S.dl + 5000) now = Math.max(now + 1, S.dl + 1);
      else now += 1000;
      // Move far enough to cover the lock grace period.
      if (!res.changed) now += 2000;
    } else if (S.ph === "tell") {
      now = Math.max(now + 1, S.dl + 1);
      if (!res.changed) now += 2000;
    } else {
      now = Math.max(now + 1, S.nx || 0);
    }
  }
  return { S: JSON.parse(g.s), drawn: drawn, done: false };
}

let fullGames = 0, hiloDrawn = 0, borrowed = 0;
const otherDraws = { guess: {}, range: {}, show: {} };
const allPackIds = PK.order.slice();
["mix", "family"].forEach(function (p) { ok(allPackIds.indexOf(p) !== -1, "pack list includes " + p); });
allPackIds.forEach(function (pack) {
  const own = {};
  E.factPool(pack === "family" ? "" : pack).forEach(function (f) { own[f.id] = 1; });
  let avoid = [];
  for (let seed = 1; seed <= 100; seed++) {
    const game = playFullGame(seed * 101 + allPackIds.indexOf(pack), pack, seed % 2 === 0 ? avoid : []);
    fullGames++;
    const tag = pack + " seed " + seed;
    ok(game.done, tag + " full game finished", { ph: game.S.ph, r: game.S.r, rt: game.S.rt });
    ok(game.S.pk === pack && game.S.n === 15, tag + " played the requested pack and length");
    const ids = game.S.used || [];
    const unique = {};
    ids.forEach(function (id) {
      ok(!unique[id], tag + " no repeated question " + id);
      unique[id] = 1;
      ok(id !== "sp18", tag + " removed question not drawn");
    });
    let count = 0;
    game.drawn.forEach(function (d) {
      const f = E.factById(d.q.k);
      ok(!!f, tag + " known question", d.q.k);
      if (!f) return;
      if (d.rt !== "hilo") {
        if (otherDraws[d.rt]) otherDraws[d.rt][f.id] = 1;
        return;
      }
      count++;
      hiloDrawn++;
      ok(!blockedHilo(f), tag + " unsuitable higher/lower question " + f.id, f.q);
      ok(!E.isYear(d.q.text) && !d.q.y, tag + " higher/lower is not a year", d.q.text);
      ok(typeof d.q.dec === "number" && d.q.dec !== f.a, tag + " higher/lower decoy differs", d.q);
      if (!own[f.id]) {
        borrowed++;
        const at = ids.indexOf(f.id);
        const before = ids.slice(0, at);
        Object.keys(own).forEach(function (id) {
          const candidate = E.factById(id);
          if (!blockedHilo(candidate)) ok(before.indexOf(id) !== -1, tag + " borrowed before using " + id);
        });
      }
    });
    ok(count === 12, tag + " has 12 higher/lower questions", count);
    const shown = {};
    game.drawn.forEach(function (d) {
      ok(!shown[d.q.k], tag + " displayed question repeated " + d.q.k);
      shown[d.q.k] = 1;
    });
    avoid = ids.slice(-60);
  }
});
ok(borrowed > 0, "thin packs borrow suitable questions");
["guess", "range", "show"].forEach(function (rt) {
  ok(!!otherDraws[rt].hi11 || rt === "show", "hi11 still drawn in " + rt);
  ok(Object.keys(excludedHilo).some(function (id) { return !!otherDraws[rt][id]; }), rt + " still draws facts excluded from higher/lower");
});

console.log("higher/lower exhaustive fallback");
allPackIds.forEach(function (pack) {
  const S = { pk: pack, used: [], avoid: facts.map(function (row) { return row.q.id; }) };
  const rng = mulberry32(4242);
  const suitable = facts.filter(function (row) { return !blockedHilo(row.q); }).length;
  const drawn = {};
  for (let i = 0; i < suitable + 10; i++) {
    const f = E.pickFact(S, rng, E.hiloOk);
    ok(f && !blockedHilo(f), pack + " fallback only returns suitable facts", f && f.id);
    if (!f) break;
    if (i < suitable) {
      ok(!drawn[f.id], pack + " fallback does not repeat before exhaustion", f.id);
      drawn[f.id] = 1;
    }
  }
});

// House rules still apply to borrowed questions.
const oldHouse = global.GnHouse;
global.GnHouse = { allow: function (game, text, item) { return !item || item.id !== "an02"; } };
const restricted = { pk: "weird", used: PK.packs.weird.qs.map(function (f) { return f.id; }), avoid: [] };
for (let i = 0; i < 200; i++) {
  const f = E.pickFact(restricted, mulberry32(i + 1), E.hiloOk);
  ok(f && !blockedHilo(f) && f.id !== "an02", "borrowed question follows house rules", f && f.id);
}
if (oldHouse === undefined) delete global.GnHouse; else global.GnHouse = oldHouse;

console.log("full games:", fullGames, "higher/lower questions:", hiloDrawn, "borrowed:", borrowed);

console.log("higher/lower split");
let hiCalls = 0;
let loCalls = 0;
facts.forEach(function (row) {
  if (!E.hiloOk(row.q)) return;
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
