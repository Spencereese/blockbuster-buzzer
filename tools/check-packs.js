#!/usr/bin/env node
/* TV Trivia pack checker. Run from the repo root:  node tools/check-packs.js
   Fails (exit 1) on: duplicate questions, an answer that gives itself away
   in its own question, bad lengths (the database rules cap questions at 300
   and answers at 200), a bad category, broken wrong-answer lists, or fewer
   than --min questions (default 40) in any category. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const dir = path.join(__dirname, "..", "companions", "trivia");
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const f of ["categories.js", "packs.js", "packs-six.js"]) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), sandbox, { filename: f });
const cats = sandbox.window.TRIVIA_CATEGORIES.map((c) => c.id);
/* Game Night packs and the Classic Six set (Pursuit) are counted apart. */
const packs = sandbox.window.TRIVIA_PACKS.map((pack) => Object.assign({ set: "night" }, pack))
  .concat([{ id: "six", title: "Classic Six", set: "six", items: sandbox.window.TRIVIA_SIX || [] }]);
const minArg = process.argv.indexOf("--min");
const MIN = minArg !== -1 ? Number(process.argv[minArg + 1]) : 40;

const STOP = new Set(["the", "a", "an", "of", "and", "in", "on", "to", "for", "is", "it", "by", "at", "or", "with", "from", "de", "la", "le", "el", "s"]);
function norm(v) {
  return String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function core(v) { return norm(v).split(" ").filter((w) => w && !STOP.has(w)).join(" "); }
function hasPhrase(text, phrase) { return !!phrase && (" " + text + " ").indexOf(" " + phrase + " ") !== -1; }
function words(v) { return core(v).split(" ").filter((w) => w.length >= 4); }
/* "Ratatouille" in "Which Pixar film ... Ratatouille" or the core of a
   multi-word answer ("Isla Nublar") gives the answer away. */
function givesAway(q, a) {
  const nq = norm(q);
  const ca = core(a.replace(/\([^)]*\)/g, " "));
  if (!ca) return "";
  if (hasPhrase(nq, ca)) return ca;
  const hit = words(a.replace(/\([^)]*\)/g, " ")).filter((w) => w.length >= 5 && !/^\d+$/.test(w) && hasPhrase(nq, w));
  return hit.length && hit.length === words(a.replace(/\([^)]*\)/g, " ")).length ? hit.join(" ") : "";
}

const errors = [];
const warnings = [];
const seenQ = new Map();
const counts = { night: {}, six: {} };
Object.keys(counts).forEach((set) => cats.forEach((c) => { counts[set][c] = 0; }));
let total = 0;
packs.forEach((pack) => {
  if (!pack.id || !pack.title || !Array.isArray(pack.items)) { errors.push("Pack without id/title/items: " + JSON.stringify(pack.id)); return; }
  pack.items.forEach((row, i) => {
    const where = pack.id + "#" + (i + 1);
    total += 1;
    if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") { errors.push(where + ": not [question, answer, cat, wrong]"); return; }
    const [q, a, cat, wrong] = row;
    if (!q.trim() || q.length > 300) errors.push(where + ": question length " + q.length + " (1..300)");
    if (!a.trim() || a.length > 200) errors.push(where + ": answer length " + a.length + " (1..200)");
    if (a.length > 60) warnings.push(where + ": long answer (" + a.length + " chars) is hard to read on a phone");
    if (cats.indexOf(cat) === -1) errors.push(where + ": unknown category " + JSON.stringify(cat));
    else counts[pack.set][cat] += 1;
    if (pack.set === "night" && wrong === undefined) errors.push(where + ": needs 3 wrong answers");
    if (wrong !== undefined) {
      if (!Array.isArray(wrong) || wrong.length !== 3) errors.push(where + ": needs exactly 3 wrong answers");
      else {
        const set = new Set(wrong.map(norm));
        if (set.size !== 3) errors.push(where + ": repeated wrong answer");
        if (set.has(norm(a))) errors.push(where + ": the answer is also a wrong answer");
        wrong.forEach((w) => { if (typeof w !== "string" || !w.trim() || w.length > 200) errors.push(where + ": bad wrong answer " + JSON.stringify(w)); });
      }
    }
    const key = norm(q);
    if (seenQ.has(key)) errors.push(where + ": duplicate of " + seenQ.get(key));
    else seenQ.set(key, where);
    const give = givesAway(q, a);
    if (give) errors.push(where + ": the answer is in the question (\"" + give + "\")");
  });
});
/* Same answer and category twice is usually the same fact asked twice. */
const byAnswer = new Map();
packs.forEach((pack) => pack.items.forEach((row, i) => {
  const key = pack.set + "|" + row[2] + "|" + core(row[1]);
  const where = pack.id + "#" + (i + 1);
  if (byAnswer.has(key)) warnings.push(where + ": same answer as " + byAnswer.get(key) + " (" + row[1] + ")");
  else byAnswer.set(key, where);
}));
Object.keys(counts).forEach((set) => cats.forEach((c) => {
  if (counts[set][c] < MIN) errors.push(set + ": category " + c + " has " + counts[set][c] + " questions (needs " + MIN + ")");
}));

console.log(total + " questions");
Object.keys(counts).forEach((set) => console.log("  " + (set === "six" ? "Classic Six" : "Game Night") + ": " + cats.map((c) => c + " " + counts[set][c]).join(", ")));
warnings.forEach((w) => console.log("warn  " + w));
errors.forEach((e) => console.log("ERROR " + e));
console.log(errors.length ? errors.length + " problem(s)" : "Packs OK");
process.exit(errors.length ? 1 : 0);
