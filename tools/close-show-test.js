/* Showcase reveal hold, and the answers sheet surviving into the over screen.
   Run from the repo root: node tools/close-show-test.js */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
global.window = global;
require(root + "/companions/close/packs.js");
require(root + "/companions/close/engine.js");
const E = window.CloseEngine;
let fails = 0;
function ok(c, m, x) {
  if (c) console.log("  ok   " + m);
  else { fails++; console.log("  FAIL " + m + (x !== undefined ? " -- " + JSON.stringify(x) : "")); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }

console.log("showcase hold");
ok(E.REV.show >= 11000 && E.REV.show <= 13000, "showcase reveal hold is about 12s", E.REV.show);
ok(E.REV.show > E.REV.guess, "showcase reveal stays longer than a guess reveal");

console.log("showcase data survives into over");
const order = ["a", "b", "c"];
const cfg = { pack: "animals", rounds: 3, tw: true };
let g = { stage: "lobby", start: 1000 };
let now = 1000;
function tick(opts) {
  const res = E.tick(g, now, Object.assign({ order: order, ins: {}, sabs: {}, cfg: cfg, rng: function () { return 0.17; } }, opts || {}));
  if (res.changed) g = res.g;
  return res;
}
function S() { return JSON.parse(g.s); }
function locksFor(state) {
  const ins = {};
  const id = state.id;
  if (state.rt === "show") {
    const parts = (state.q && state.q.parts) || [];
    const fin = state.fin || [];
    order.forEach(function (p) {
      if (fin.indexOf(p) !== -1) {
        ins[p] = {
          q: id,
          p1: Math.max(0, (parts[0] && parts[0].a) - 1),
          p2: Math.max(0, (parts[1] && parts[1].a) - 2),
          p3: Math.max(0, (parts[2] && parts[2].a) - 3)
        };
      } else ins[p] = { q: id, pick: fin[0] };
    });
    return ins;
  }
  order.forEach(function (p, i) {
    ins[p] = { q: id, v: Math.max(0, (state.q && state.q.a ? state.q.a : 10) - i) };
  });
  return ins;
}
function playUntilOver() {
  let guard = 0;
  tick();
  while (g.stage !== "over" && guard < 80) {
    guard += 1;
    const s = S();
    if (s.ph === "intro" || s.ph === "reveal" || s.ph === "board") {
      now = s.nx;
      tick();
    } else if (s.ph === "guess") {
      const ins = locksFor(s);
      now = s.at + 1000;
      tick({ ins: ins });
      now = S().dl;
      tick({ ins: ins });
    } else break;
  }
  return guard;
}
playUntilOver();
ok(g.stage === "over", "match reaches over after the Showcase", { stage: g.stage, ph: S() && S().ph, r: S() && S().r, rt: S() && S().rt });
ok(S().ph === "over", "engine phase is over", S().ph);
ok(S().rt === "show", "last round was the Showcase", S().rt);
ok(S().res && S().res.kind === "show", "S.res survives into over", S().res && S().res.kind);
ok(S().q && S().q.parts && S().q.parts.length === 3, "S.q.parts survives into over", S().q && S().q.parts && S().q.parts.length);
ok(S().res && S().res.rows && S().res.rows.length >= 2, "finalist rows survive into over", S().res && S().res.rows && S().res.rows.length);
ok(typeof (S().res && S().res.total) === "number", "showcase total survives into over", S().res && S().res.total);
const kept = JSON.parse(g.s);
ok(kept.res && kept.q && kept.q.parts, "saved JSON still has res and q for a TV reload");

console.log("TV over screen keeps the sheet");
const tv = read("companions/close/tv.js");
const html = read("companions/close/tv.html");
const css = read("companions/close/tv.css");
ok(/function renderOver\(/.test(tv), "TV has renderOver");
ok(/function renderOver\(/.test(tv) && /paintOverShow\(/.test(tv) && /revealShow\(mount, S\.res/.test(tv), "renderOver draws the Showcase answers sheet");
ok(/id="ce-over-show"/.test(html) || /ce-over-show/.test(tv), "over screen has a Showcase sheet mount");
ok(/has-show/.test(css) || /ce-over-show/.test(css), "over layout styles the Showcase sheet");
ok(/S\.res/.test(tv) && /kind === \"show\"/.test(tv), "TV rebuilds the sheet from saved S.res");

console.log("phones mention the TV sheet");
const app = read("companions/close/app.js");
ok(/Showcase answers are on the TV/.test(app) || /showGuessHtml\(\)/.test(app.slice(app.indexOf("function renderOver"))), "phone over screen points at the Showcase answers");

if (fails) { console.log("FAILED", fails); process.exit(1); }
console.log("close-show PASSED");
