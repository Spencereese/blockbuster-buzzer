#!/usr/bin/env node
/* Pack checker for Game Night Hub party games.
   Run from the repo root:  node tools/check-packs.js
   Covers trivia / quiz / pursuit / fib hunt / most likely to, plus
   punchline, priorities, dial in, wheel, road trip, close enough,
   charades, who's the joke, blockbuster, codenames word data, and
   Bet the Board.

   Fails (exit 1) on: duplicate or near-duplicate entries (normalized
   case and punctuation), empty or malformed fields, trivia answer
   validity, Wheel board length, emoji, and packs below a healthy size. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const errors = [];
const warnings = [];

function fail(msg) { errors.push(msg); }
function warn(msg) { warnings.push(msg); }

function loadWindow(files) {
  const sandbox = { window: {}, console: console };
  sandbox.global = sandbox.window;
  vm.createContext(sandbox);
  files.forEach(function (rel) {
    const full = path.join(ROOT, rel);
    vm.runInContext(fs.readFileSync(full, "utf8"), sandbox, { filename: rel });
  });
  return sandbox.window;
}

const STOP = new Set(["the", "a", "an", "of", "and", "in", "on", "to", "for", "is", "it", "by", "at", "or", "with", "from", "de", "la", "le", "el", "s"]);
function norm(v) {
  return String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function core(v) { return norm(v).split(" ").filter(function (w) { return w && !STOP.has(w); }).join(" "); }
function tokens(v) { return core(v).split(" ").filter(Boolean); }
function hasPhrase(text, phrase) { return !!phrase && (" " + text + " ").indexOf(" " + phrase + " ") !== -1; }
function words(v) { return core(v).split(" ").filter(function (w) { return w.length >= 4; }); }
function givesAway(q, a) {
  const nq = norm(q);
  const ca = core(String(a || "").replace(/\([^)]*\)/g, " "));
  if (!ca) return "";
  if (hasPhrase(nq, ca)) return ca;
  const hit = words(String(a || "").replace(/\([^)]*\)/g, " ")).filter(function (w) {
    return w.length >= 5 && !/^\d+$/.test(w) && hasPhrase(nq, w);
  });
  return hit.length && hit.length === words(String(a || "").replace(/\([^)]*\)/g, " ")).length ? hit.join(" ") : "";
}

const EMOJI_RE = /[\u203C\u2049\u20E3\u2122\u2139\u2194-\u21AA\u231A\u231B\u2328\u23CF\u23E9-\u23F3\u23F8-\u23FA\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB-\u25FE\u2600-\u27BF\u2934\u2935\u2B05-\u2B07\u2B1B\u2B1C\u2B50\u2B55\u3030\u303D\u3297\u3299\uFE0F\uD83C-\uDBFF]/;
function hasEmoji(v) { return EMOJI_RE.test(String(v || "")); }

function jaccard(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  if (A.length < 4 || B.length < 4) return 0;
  const sa = new Set(A);
  const sb = new Set(B);
  let inter = 0;
  sa.forEach(function (w) { if (sb.has(w)) inter += 1; });
  const uni = sa.size + sb.size - inter;
  return uni ? inter / uni : 0;
}

function nearDup(a, b) {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ca = core(a);
  const cb = core(b);
  if (ca && ca === cb && ca.length >= 12) return true;
  return jaccard(a, b) >= 0.92;
}

function checkTextList(label, items, opts) {
  opts = opts || {};
  const min = opts.min || 1;
  const maxLen = opts.maxLen || 200;
  const minLen = opts.minLen || 2;
  if (!Array.isArray(items)) { fail(label + ": expected an array"); return 0; }
  if (items.length < min) fail(label + ": has " + items.length + " items (needs " + min + ")");
  const seen = [];
  items.forEach(function (raw, i) {
    const where = label + "#" + (i + 1);
    const text = typeof raw === "string" ? raw : (raw && (raw.t || raw.q || raw.title)) || "";
    if (typeof text !== "string" || !text.trim()) { fail(where + ": empty or malformed"); return; }
    if (text.length < minLen) fail(where + ": too short (" + text.length + ")");
    if (text.length > maxLen) fail(where + ": too long (" + text.length + " > " + maxLen + ")");
    if (hasEmoji(text)) fail(where + ": emoji is not allowed");
    for (let j = 0; j < seen.length; j++) {
      if (nearDup(text, seen[j].text)) {
        fail(where + ": duplicate or near-duplicate of " + seen[j].where);
        break;
      }
    }
    seen.push({ text: text, where: where });
  });
  return items.length;
}

function checkMcRow(where, q, a, wrong, extra) {
  extra = extra || {};
  if (typeof q !== "string" || !q.trim()) fail(where + ": empty question");
  else {
    if (q.length > (extra.qMax || 300)) fail(where + ": question length " + q.length);
    if (hasEmoji(q)) fail(where + ": emoji in question");
  }
  if (typeof a !== "string" || !a.trim()) fail(where + ": empty answer");
  else {
    if (a.length > (extra.aMax || 200)) fail(where + ": answer length " + a.length);
    if (hasEmoji(a)) fail(where + ": emoji in answer");
  }
  if (wrong !== undefined) {
    if (!Array.isArray(wrong) || wrong.length !== 3) fail(where + ": needs exactly 3 wrong answers");
    else {
      const set = new Set(wrong.map(norm));
      if (set.size !== 3) fail(where + ": repeated wrong answer");
      if (set.has(norm(a))) fail(where + ": the answer is also a wrong answer");
      wrong.forEach(function (w) {
        if (typeof w !== "string" || !w.trim() || w.length > 200) fail(where + ": bad wrong answer " + JSON.stringify(w));
        if (hasEmoji(w)) fail(where + ": emoji in wrong answer");
      });
      /* Answer-index validity: a 4-choice list must contain the answer once. */
      const choices = [a].concat(wrong);
      const idx = choices.map(norm).indexOf(norm(a));
      if (idx !== 0) fail(where + ": answer index is invalid");
      if (new Set(choices.map(norm)).size !== 4) fail(where + ": choices are not 4 distinct answers");
    }
  }
}

/* ---------- Trivia / Quiz / Pursuit / Fib Hunt / Most Likely To ---------- */
const triviaDir = ["companions/trivia/categories.js", "companions/trivia/packs.js", "companions/trivia/packs-plus.js", "companions/trivia/packs-six.js", "companions/trivia/party-packs.js"];
const trivia = loadWindow(triviaDir);
const cats = (trivia.TRIVIA_CATEGORIES || []).map(function (c) { return c.id; });
const packs = (trivia.TRIVIA_PACKS || []).map(function (pack) { return Object.assign({ set: "night" }, pack); })
  .concat([{ id: "six", title: "Classic Six", set: "six", items: trivia.TRIVIA_SIX || [] }]);
const minArg = process.argv.indexOf("--min");
const MIN = minArg !== -1 ? Number(process.argv[minArg + 1]) : 40;

const seenQ = [];
const counts = { night: {}, six: {} };
const tiers = { night: { 1: 0, 2: 0, 3: 0 }, six: { 1: 0, 2: 0, 3: 0 } };
Object.keys(counts).forEach(function (set) { cats.forEach(function (c) { counts[set][c] = 0; }); });
let total = 0;
const packIds = {};
packs.forEach(function (pack) {
  if (!pack.id || !pack.title || !Array.isArray(pack.items)) { fail("Pack without id/title/items: " + JSON.stringify(pack.id)); return; }
  if (packIds[pack.id]) fail("duplicate trivia pack id " + pack.id);
  packIds[pack.id] = 1;
  pack.items.forEach(function (row, i) {
    const where = pack.id + "#" + (i + 1);
    total += 1;
    if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") { fail(where + ": not [question, answer, cat, wrong]"); return; }
    const q = row[0];
    const a = row[1];
    const cat = row[2];
    const wrong = pack.set === "six" ? undefined : row[3];
    const d = pack.set === "six" ? row[3] : row[4];
    if ([1, 2, 3].indexOf(d) === -1) fail(where + ": difficulty must be 1, 2 or 3");
    else tiers[pack.set][d] += 1;
    const al = pack.set === "six" ? row[4] : undefined;
    if (al !== undefined && (!Array.isArray(al) || !al.length || al.length > 6 || al.some(function (x) { return typeof x !== "string" || !x.trim() || x.length > 60; }))) fail(where + ": aliases must be 1-6 short strings");
    checkMcRow(where, q, a, wrong);
    if (!q.trim() || q.length > 300) fail(where + ": question length " + q.length + " (1..300)");
    if (!a.trim() || a.length > 200) fail(where + ": answer length " + a.length + " (1..200)");
    if (a.length > 60) warn(where + ": long answer (" + a.length + " chars) is hard to read on a phone");
    if (cats.indexOf(cat) === -1) fail(where + ": unknown category " + JSON.stringify(cat));
    else counts[pack.set][cat] += 1;
    if (pack.set === "night" && wrong === undefined) fail(where + ": needs 3 wrong answers");
    for (let s = 0; s < seenQ.length; s++) {
      if (nearDup(q, seenQ[s].q)) { fail(where + ": duplicate of " + seenQ[s].where); break; }
    }
    seenQ.push({ q: q, where: where });
    const give = givesAway(q, a);
    if (give) fail(where + ": the answer is in the question (\"" + give + "\")");
  });
});
const byAnswer = new Map();
packs.forEach(function (pack) {
  pack.items.forEach(function (row, i) {
    const key = pack.set + "|" + row[2] + "|" + core(row[1]);
    const where = pack.id + "#" + (i + 1);
    if (byAnswer.has(key)) warn(where + ": same answer as " + byAnswer.get(key) + " (" + row[1] + ")");
    else byAnswer.set(key, where);
  });
});

const fibs = trivia.TRIVIA_FIBS || [];
const seenFib = [];
if (fibs.length < 60) fail("fibs: has " + fibs.length + " facts (needs 60)");
fibs.forEach(function (row, i) {
  const where = "fibs#" + (i + 1);
  if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") { fail(where + ": not [fact, answer, fakes]"); return; }
  const q = row[0];
  const a = row[1];
  const fakes = row[2];
  if ((q.match(/____/g) || []).length !== 1) fail(where + ": needs exactly one ____ blank");
  if (q.length > 300 || !a.trim() || a.length > 60) fail(where + ": bad length");
  if (hasEmoji(q) || hasEmoji(a)) fail(where + ": emoji is not allowed");
  const nq = norm(q);
  if (hasPhrase(nq, norm(a)) || words(a).some(function (w) { return w.length >= 5 && hasPhrase(nq, w); })) fail(where + ": the real answer is in the fact (" + a + ")");
  if (!Array.isArray(fakes) || fakes.length !== 3 || new Set(fakes.map(norm)).size !== 3 || fakes.map(norm).indexOf(norm(a)) !== -1) fail(where + ": needs 3 different fakes, none the real answer");
  else fakes.forEach(function (f) { if (hasEmoji(f)) fail(where + ": emoji in fake"); });
  for (let s = 0; s < seenFib.length; s++) {
    if (nearDup(q, seenFib[s].q)) { fail(where + ": duplicate of " + seenFib[s].where); break; }
  }
  seenFib.push({ q: q, where: where });
});

const mlt = trivia.TRIVIA_MLT || [];
checkTextList("mlt", mlt, { min: 80, maxLen: 140, minLen: 8 });

Object.keys(counts).forEach(function (set) {
  cats.forEach(function (c) {
    if (counts[set][c] < MIN) fail(set + ": category " + c + " has " + counts[set][c] + " questions (needs " + MIN + ")");
  });
});
/* Classic Six Standard play uses medium+hard. Keep a real pool in every slot. */
if (packs.some(function (p) { return p.set === "six"; })) {
  const sixTiers = {};
  cats.forEach(function (c) { sixTiers[c] = { 1: 0, 2: 0, 3: 0 }; });
  (trivia.TRIVIA_SIX || []).forEach(function (row) {
    if (row && sixTiers[row[2]] && (row[3] === 1 || row[3] === 2 || row[3] === 3)) sixTiers[row[2]][row[3]] += 1;
  });
  cats.forEach(function (c) {
    const t = sixTiers[c];
    const standard = t[2] + t[3];
    if (t[1] < 8) fail("six: category " + c + " has " + t[1] + " easy questions (needs 8 for Easy)");
    if (standard < 30) fail("six: category " + c + " has " + standard + " Standard questions (needs 30 medium+hard)");
    if (t[3] < 8) fail("six: category " + c + " has " + t[3] + " hard questions (needs 8)");
  });
}
["movies", "general", "pop", "grab", "busters"].forEach(function (id) {
  if (!packIds[id]) fail("trivia pack id missing: " + id);
});

/* ---------- Punchline ---------- */
const punch = loadWindow(["companions/punchline/prompts.js"]);
const punchItems = punch.PunchlinePrompts || [];
let punchFamily = 0;
let punchAdult = 0;
let punchCloser = 0;
const seenPunch = [];
punchItems.forEach(function (row, i) {
  const where = "punchline#" + (i + 1);
  if (!row || typeof row.t !== "string" || !row.t.trim()) { fail(where + ": empty prompt"); return; }
  if (typeof row.family !== "boolean") fail(where + ": family must be true or false");
  if (row.closer !== undefined && typeof row.closer !== "boolean") fail(where + ": closer must be boolean");
  if (row.t.length < 12 || row.t.length > 160) fail(where + ": prompt length " + row.t.length);
  if (hasEmoji(row.t)) fail(where + ": emoji is not allowed");
  if (row.family) punchFamily += 1; else punchAdult += 1;
  if (row.closer) punchCloser += 1;
  for (let s = 0; s < seenPunch.length; s++) {
    if (nearDup(row.t, seenPunch[s].t)) { fail(where + ": duplicate of " + seenPunch[s].where); break; }
  }
  seenPunch.push({ t: row.t, where: where });
});
if (punchFamily < 80) fail("punchline: family pack has " + punchFamily + " (needs 80)");
if (punchAdult < 80) fail("punchline: adults pack has " + punchAdult + " (needs 80)");
if (punchCloser < 12) fail("punchline: closer prompts " + punchCloser + " (needs 12)");

/* ---------- Priorities ---------- */
const prio = loadWindow(["companions/priorities/packs.js"]);
const prioPacks = (prio.PrioritiesPacks && prio.PrioritiesPacks.PACKS) || {};
["everyday", "food", "chaos", "family"].forEach(function (id) {
  if (!prioPacks[id] || !Array.isArray(prioPacks[id].items)) fail("priorities: missing pack " + id);
  else checkTextList("priorities." + id, prioPacks[id].items, { min: 60, maxLen: 80, minLen: 6 });
});

/* ---------- Dial In ---------- */
const dial = loadWindow(["companions/dialin/packs.js"]);
const dialPacks = (dial.DialInPacks && dial.DialInPacks.PACKS) || {};
const dialOrder = (dial.DialInPacks && dial.DialInPacks.ORDER) || [];
["classics", "pop", "food", "chaos", "life"].forEach(function (id) {
  if (dialOrder.indexOf(id) === -1) fail("dialin: ORDER missing " + id);
  const pack = dialPacks[id];
  if (!pack || !Array.isArray(pack.pairs)) { fail("dialin: missing pack " + id); return; }
  if (pack.pairs.length < 24) fail("dialin." + id + ": has " + pack.pairs.length + " pairs (needs 24)");
  const seen = [];
  pack.pairs.forEach(function (pair, i) {
    const where = "dialin." + id + "#" + (i + 1);
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "string" || typeof pair[1] !== "string") { fail(where + ": not [left, right]"); return; }
    if (!pair[0].trim() || !pair[1].trim()) fail(where + ": empty pole");
    if (norm(pair[0]) === norm(pair[1])) fail(where + ": poles are the same");
    if (pair[0].length > 28 || pair[1].length > 28) fail(where + ": pole too long for the dial");
    if (hasEmoji(pair[0]) || hasEmoji(pair[1])) fail(where + ": emoji is not allowed");
    const key = norm(pair[0]) + " | " + norm(pair[1]);
    const flip = norm(pair[1]) + " | " + norm(pair[0]);
    for (let s = 0; s < seen.length; s++) {
      if (seen[s].key === key || seen[s].key === flip) { fail(where + ": duplicate of " + seen[s].where); break; }
    }
    seen.push({ key: key, where: where });
  });
});

/* ---------- Wheel ---------- */
const wheel = loadWindow(["companions/wheel/puzzles.js"]);
const puzzles = wheel.WHEEL_PUZZLES || [];
if (puzzles.length < 240) fail("wheel: has " + puzzles.length + " puzzles (needs 240)");
const wheelCats = {};
const seenWheel = [];
const WHEEL_OK = /^[A-Z0-9 '&!?.,:-]+$/;
puzzles.forEach(function (row, i) {
  const where = "wheel#" + (i + 1);
  if (!Array.isArray(row) || row.length < 3) { fail(where + ": not [category, answer, tag]"); return; }
  const cat = row[0];
  const ans = row[1];
  const tag = row[2];
  if (typeof cat !== "string" || !cat.trim()) fail(where + ": empty category");
  if (typeof ans !== "string" || !ans.trim()) fail(where + ": empty answer");
  else {
    if (ans !== ans.toUpperCase()) fail(where + ": answer must be uppercase");
    if (ans.length > 36) fail(where + ": board length " + ans.length + " > 36");
    if (!WHEEL_OK.test(ans)) fail(where + ": answer has characters the board cannot show");
    ans.split(/\s+/).forEach(function (w) {
      const letters = w.replace(/[^A-Z]/g, "");
      if (letters.length > 12) fail(where + ": word longer than 12 letters (" + w + ")");
    });
    if (hasEmoji(ans)) fail(where + ": emoji is not allowed");
  }
  if (["e", "m", "t"].indexOf(tag) === -1) fail(where + ": tag must be e, m, or t");
  wheelCats[cat] = (wheelCats[cat] || 0) + 1;
  for (let s = 0; s < seenWheel.length; s++) {
    if (nearDup(ans, seenWheel[s].ans) || norm(ans) === norm(seenWheel[s].ans)) { fail(where + ": duplicate of " + seenWheel[s].where); break; }
  }
  seenWheel.push({ ans: ans, where: where });
});
["Phrase", "Place", "Thing", "Food & Drink", "Fun & Games", "Living Thing", "Occupation", "Around the House", "Before & After", "Event", "Misfortune", "Movie Magic", "Song Lyrics", "Nature", "School Days"].forEach(function (cat) {
  if (!wheelCats[cat] || wheelCats[cat] < 8) fail("wheel: category " + cat + " has " + (wheelCats[cat] || 0) + " (needs 8)");
});

/* ---------- Road Trip ---------- */
const road = loadWindow(["companions/roadtrip/pack.js"]);
const roadPack = road.ROAD_PACK || [];
if (roadPack.length < 80) fail("roadtrip: has " + roadPack.length + " questions (needs 80)");
const seenRoad = [];
roadPack.forEach(function (row, i) {
  const where = "roadtrip#" + (i + 1);
  if (!row || typeof row !== "object") { fail(where + ": malformed"); return; }
  checkMcRow(where, row.q, row.a, row.w, { qMax: 140, aMax: 60 });
  if (row.q && row.q.length > 140) fail(where + ": question too long to read in the car");
  for (let s = 0; s < seenRoad.length; s++) {
    if (nearDup(row.q, seenRoad[s].q)) { fail(where + ": duplicate of " + seenRoad[s].where); break; }
  }
  seenRoad.push({ q: row.q, where: where });
  const give = givesAway(row.q || "", row.a || "");
  if (give) fail(where + ": the answer is in the question (\"" + give + "\")");
});

/* ---------- Close Enough ---------- */
const close = loadWindow(["companions/close/packs.js", "companions/close/engine.js"]);
const closePacks = (close.CloseEnoughPacks && close.CloseEnoughPacks.packs) || {};
const closeOrder = (close.CloseEnoughPacks && close.CloseEnoughPacks.order) || [];
const CloseEngine = close.CloseEngine;
const CLOSE_GIVEAWAYS = [
  "baskin",
  "one for each day of the month",
  "dalmatians are in the title",
  "hundred years' war",
  "back to the future trilogy",
  "original star wars trilogy",
  "original jurassic park trilogy",
  "how many keys does a standard piano",
  "basketball team are on the court",
  "how many days are in a week",
  "how many hours are in a day",
  "how many months are in a year",
  "how many planets are in our solar system",
  "how many legs does a spider"
];
function closeHiloBand(a) {
  const x = Math.abs(a);
  if (x < 20) return { min: 1, max: 3 };
  const min = Math.max(1, Math.round(x * 0.08));
  const max = Math.max(min, Math.round(x * 0.30));
  return { min: min, max: max };
}
function closeSeed(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
["animals", "space", "food", "history", "body", "movies", "sports", "everyday", "weird"].forEach(function (id) {
  if (closeOrder.indexOf(id) === -1) fail("close: order missing " + id);
  const pack = closePacks[id];
  if (!pack || !Array.isArray(pack.qs)) { fail("close: missing pack " + id); return; }
  const min = (id === "movies" || id === "sports" || id === "everyday" || id === "weird") ? 28 : 36;
  if (pack.qs.length < min) fail("close." + id + ": has " + pack.qs.length + " (needs " + min + ")");
  const ids = {};
  const seen = [];
  pack.qs.forEach(function (row, i) {
    const where = "close." + id + "#" + (i + 1);
    if (!row || typeof row.id !== "string" || typeof row.q !== "string") { fail(where + ": malformed"); return; }
    if (ids[row.id]) fail(where + ": duplicate id " + row.id);
    ids[row.id] = 1;
    if (!row.q.trim() || row.q.length > 180) fail(where + ": bad question length");
    if (typeof row.a !== "number" || !isFinite(row.a)) fail(where + ": answer must be a finite number");
    if (typeof row.u !== "string") fail(where + ": unit must be a string");
    if (typeof row.n !== "string" || !row.n.trim()) fail(where + ": missing fact-check note");
    if (hasEmoji(row.q) || hasEmoji(row.n)) fail(where + ": emoji is not allowed");
    if (row.min !== undefined && typeof row.min !== "number") fail(where + ": min must be a number");
    if (row.max !== undefined && typeof row.max !== "number") fail(where + ": max must be a number");
    if (row.min !== undefined && row.max !== undefined && row.min > row.max) fail(where + ": min > max");
    if (row.min !== undefined && row.a < row.min) fail(where + ": answer below min");
    if (row.max !== undefined && row.a > row.max) fail(where + ": answer above max");
    const qn = String(row.q || "").toLowerCase();
    CLOSE_GIVEAWAYS.forEach(function (phrase) {
      if (qn.indexOf(phrase) !== -1) fail(where + ": removed giveaway or common-knowledge prompt (" + phrase + ")");
    });
    if (CloseEngine && typeof row.a === "number" && row.a >= 3 && !CloseEngine.isYear(row.q)) {
      const band = closeHiloBand(row.a);
      const b = CloseEngine.bounds(row);
      for (let n = 0; n < 12; n++) {
        const dec = CloseEngine.hiloAnchor(row, closeSeed(row.id.charCodeAt(0) * 1000 + n * 17 + row.a));
        const off = Math.abs(dec - row.a);
        const lowRoom = row.a - Math.max(1, (b.lo || 0) + 1);
        const highRoom = b.hi == null ? band.max : (b.hi - 1) - row.a;
        const fit = Math.max(lowRoom, highRoom, 1);
        if (!(dec > 0) || dec === row.a) fail(where + ": hilo decoy must be off the answer and never zero (" + dec + ")");
        else if (off < Math.min(band.min, fit)) fail(where + ": hilo decoy " + dec + " is too close to " + row.a);
        else if (off > band.max && fit >= band.min) fail(where + ": hilo decoy " + dec + " is outside the closeness band for " + row.a);
      }
    }
    for (let s = 0; s < seen.length; s++) {
      if (nearDup(row.q, seen[s].q)) { fail(where + ": duplicate of " + seen[s].where); break; }
    }
    seen.push({ q: row.q, where: where });
  });
});
if (!closePacks.family || !Array.isArray(closePacks.family.prompts)) fail("close: missing family prompts");
else checkTextList("close.family", closePacks.family.prompts, { min: 36, maxLen: 90, minLen: 10 });

/* ---------- Survey Showdown ---------- */
const survey = loadWindow(["companions/survey/packs.js"]);
const surveyPacks = (survey.SurveyPacks && survey.SurveyPacks.packs) || {};
const surveyOrder = (survey.SurveyPacks && survey.SurveyPacks.order) || [];
let surveyTotal = 0;
["classic", "everyday", "food", "family", "chaos"].forEach(function (id) {
  if (surveyOrder.indexOf(id) === -1) fail("survey: order missing " + id);
  const pack = surveyPacks[id];
  if (!pack || !Array.isArray(pack.qs)) { fail("survey: missing pack " + id); return; }
  if (pack.qs.length < 20) fail("survey." + id + ": has " + pack.qs.length + " (needs 20)");
  surveyTotal += pack.qs.length;
  const ids = {};
  const seen = [];
  pack.qs.forEach(function (row, i) {
    const where = "survey." + id + "#" + (i + 1);
    if (!row || typeof row.id !== "string" || typeof row.q !== "string") { fail(where + ": malformed"); return; }
    if (ids[row.id]) fail(where + ": duplicate id " + row.id);
    ids[row.id] = 1;
    if (!row.q.trim() || row.q.length > 90) fail(where + ": bad question length");
    if (hasEmoji(row.q)) fail(where + ": emoji is not allowed");
    if (!Array.isArray(row.a) || row.a.length < 5 || row.a.length > 8) fail(where + ": needs 5-8 answers");
    let sum = 0;
    (row.a || []).forEach(function (ans, j) {
      const aw = where + ".a" + (j + 1);
      if (!ans || typeof ans.t !== "string" || !ans.t.trim()) fail(aw + ": missing label");
      if (typeof ans.p !== "number" || ans.p < 1) fail(aw + ": bad points");
      if (!Array.isArray(ans.s) || !ans.s.length) fail(aw + ": needs synonyms");
      if (hasEmoji(ans.t)) fail(aw + ": emoji is not allowed");
      sum += ans.p || 0;
    });
    if (sum < 90 || sum > 110) fail(where + ": points sum " + sum + " (need about 95-100)");
    for (let s = 0; s < seen.length; s++) {
      if (nearDup(row.q, seen[s].q)) { fail(where + ": duplicate of " + seen[s].where); break; }
    }
    seen.push({ q: row.q, where: where });
  });
});
if (surveyOrder.indexOf("mix") === -1) fail("survey: order missing mix");
if (surveyTotal < 100) fail("survey: has " + surveyTotal + " prompts (needs 100)");

/* ---------- Charades ---------- */
const charades = loadWindow(["companions/charades/packs.js"]);
const chPacks = (charades.CharadesPacks && charades.CharadesPacks.packs) || {};
const chCats = (charades.CharadesPacks && charades.CharadesPacks.CATS) || [];
["movies", "actions", "animals", "people"].forEach(function (id) {
  if (chCats.indexOf(id) === -1) fail("charades: CATS missing " + id);
  checkTextList("charades." + id, chPacks[id] || [], { min: 60, maxLen: 40, minLen: 2 });
});

/* ---------- What's the Joke ---------- */
const wtj = loadWindow(["companions/wtj/prompts.js"]);
checkTextList("wtj", wtj.WtjPrompts || [], { min: 70, maxLen: 120, minLen: 12 });

/* ---------- Blockbuster ---------- */
const bb = loadWindow(["companions/blockbuster/pack.js"]);
const BB = bb.BB_PACK || {};
const bbMovies = (BB.movies || []).concat(BB.returnsMovies || []);
if ((BB.movies || []).length < 152) fail("blockbuster: base movies " + ((BB.movies || []).length) + " (needs 152)");
if ((BB.returnsMovies || []).length < 80) fail("blockbuster: returns movies " + ((BB.returnsMovies || []).length) + " (needs 80)");
if ((BB.categories || []).length < 50) fail("blockbuster: base categories " + ((BB.categories || []).length) + " (needs 50)");
const bbIds = {};
const seenTitles = [];
bbMovies.forEach(function (m, i) {
  const where = "blockbuster.movie#" + (i + 1);
  if (!m || typeof m.id !== "string" || typeof m.title !== "string" || typeof m.genre !== "string") { fail(where + ": malformed"); return; }
  if (bbIds[m.id]) fail(where + ": duplicate id " + m.id);
  bbIds[m.id] = 1;
  if (!m.title.trim() || m.title.length > 60) fail(where + ": bad title");
  if (hasEmoji(m.title)) fail(where + ": emoji is not allowed");
  for (let s = 0; s < seenTitles.length; s++) {
    if (nearDup(m.title, seenTitles[s].title)) { fail(where + ": duplicate title of " + seenTitles[s].where); break; }
  }
  seenTitles.push({ title: m.title, where: where });
});
checkTextList("blockbuster.categories", BB.categories || [], { min: 50, maxLen: 80, minLen: 10 });
const returnsCats = [];
((BB.packs || []).forEach(function (p) {
  if (p && p.id === "returns") (p.categories || []).forEach(function (c) { returnsCats.push(c); });
}));
if (returnsCats.length) checkTextList("blockbuster.returnsCategories", returnsCats, { min: 24, maxLen: 80, minLen: 10 });

/* ---------- Bet the Board ---------- */
const wagers = loadWindow(["companions/wagers/pack.js"]);
const wagersPack = (wagers.WagersPack && wagers.WagersPack.PACK) || [];
if (wagersPack.length < 130) fail("wagers: has " + wagersPack.length + " questions (needs 130)");
const seenWagers = [];
wagersPack.forEach(function (row, i) {
  const where = "wagers#" + (i + 1);
  if (!row || typeof row.q !== "string") { fail(where + ": malformed"); return; }
  if (!row.q.trim() || row.q.length > 180) fail(where + ": bad question length");
  if (typeof row.a !== "number" || !isFinite(row.a) || row.a < 0) fail(where + ": answer must be a finite number >= 0");
  if (typeof row.unit !== "string") fail(where + ": unit must be a string");
  if (typeof row.note !== "string" || !row.note.trim()) fail(where + ": missing fun-fact note");
  if (hasEmoji(row.q) || hasEmoji(row.note) || hasEmoji(row.unit)) fail(where + ": emoji is not allowed");
  for (let s = 0; s < seenWagers.length; s++) {
    if (nearDup(row.q, seenWagers[s].q)) { fail(where + ": duplicate of " + seenWagers[s].where); break; }
  }
  seenWagers.push({ q: row.q, where: where });
  const give = givesAway(row.q || "", String(row.a));
  if (give) fail(where + ": the answer is in the question (\"" + give + "\")");
});

/* ---------- Codenames word data ---------- */
const cnPath = path.join(ROOT, "companions/codenames/words.js");
if (!fs.existsSync(cnPath)) fail("codenames: companions/codenames/words.js is missing");
else {
  const cn = loadWindow(["companions/codenames/words.js"]);
  const wordsList = cn.CODENAMES_WORDS || [];
  if (!Array.isArray(wordsList) || wordsList.length < 200) fail("codenames: has " + ((wordsList && wordsList.length) || 0) + " words (needs 200)");
  const seenW = {};
  wordsList.forEach(function (w, i) {
    const where = "codenames#" + (i + 1);
    if (typeof w !== "string" || !w.trim()) { fail(where + ": empty word"); return; }
    if (w !== w.toUpperCase()) fail(where + ": words must be uppercase");
    if (!/^[A-Z]+(?:[ -][A-Z]+)?$/.test(w)) fail(where + ": word must be 1-2 plain tokens");
    if (w.length < 3 || w.length > 16) fail(where + ": word length " + w.length);
    if (hasEmoji(w)) fail(where + ": emoji is not allowed");
    const key = norm(w);
    if (seenW[key]) fail(where + ": duplicate of " + seenW[key]);
    else seenW[key] = where;
  });
}

console.log(total + " questions, " + fibs.length + " Fib Hunt facts, " + mlt.length + " Most Likely To prompts");
Object.keys(counts).forEach(function (set) {
  console.log("  " + (set === "six" ? "Classic Six" : "Game Night") + ": " + cats.map(function (c) { return c + " " + counts[set][c]; }).join(", ") +
    " | easy " + tiers[set][1] + ", medium " + tiers[set][2] + ", hard " + tiers[set][3]);
});
console.log("  punchline " + punchItems.length + " (family " + punchFamily + ", adults " + punchAdult + "), priorities packs checked, dial-in packs checked");
console.log("  wheel " + puzzles.length + ", roadtrip " + roadPack.length + ", survey " + surveyTotal + ", wagers " + wagersPack.length + ", charades/wtj/close/blockbuster/codenames checked");
warnings.forEach(function (w) { console.log("warn  " + w); });
errors.forEach(function (e) { console.log("ERROR " + e); });
console.log(errors.length ? errors.length + " problem(s)" : "Packs OK");
process.exit(errors.length ? 1 : 0);
