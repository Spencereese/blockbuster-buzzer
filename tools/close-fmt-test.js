/* Unit tests for Close Enough fmt, timers, board hold, and host Next. */
global.window = global;
const path = require("path");
const root = path.resolve(__dirname, "..");
require(root + "/companions/close/packs.js");
require(root + "/companions/close/engine.js");
const E = window.CloseEngine;
let fails = 0;
function ok(c, m, x) {
  if (c) console.log("  ok   " + m);
  else { fails++; console.log("  FAIL " + m + (x !== undefined ? " -- " + JSON.stringify(x) : "")); }
}

console.log("fmt");
ok(E.fmt(480000000) === "480 million", "alveoli as million");
ok(E.fmt(150000000) === "150 million", "hot dogs as million");
ok(E.fmt(1969, true) === "1969", "year plain");
ok(E.fmt(1969) === "1,969", "under a million still uses commas");
ok(E.fmt(0) === "0", "zero");
ok(E.fmt(-1234567) === "-1.23 million", "negative million");
ok(E.fmt(1000000) === "1 million", "exact million");
ok(E.fmt(1200000) === "1.2 million", "one decimal million");
ok(E.fmt(1250000) === "1.25 million", "two decimal million");
ok(E.fmt(1234000) === "1.23 million", "trims and rounds to two decimals");
ok(E.fmt(1235000) === "1.24 million", "rounds half up");
ok(E.fmt(999995000) === "1 billion", "999.995 million steps up a scale");
ok(E.fmt(1200000000) === "1.2 billion", "billion");
ok(E.fmt(3000000000000) === "3 trillion", "trillion");
ok(E.fmt("1e15") === "1 quadrillion", "quadrillion from exp string");
ok(E.fmt("2.5e18") === "2.5 quintillion", "quintillion");
ok(E.fmt("1.2e+21") === "1,200,000,000,000,000,000,000", "beyond quintillion is full digits");
ok(E.fmt(1.2e21) === "1,200,000,000,000,000,000,000", "sci number beyond quintillion is full digits");
ok(!/e/i.test(E.fmt(1.2e21)) && !/e/i.test(E.fmt("4.8e+8")), "never emits exponent letters");
ok(E.fmt("4.8e+8") === "480 million", "lowercase e string as million");
ok(E.fmt("1,234,567") === "1.23 million", "grouped string");
ok(E.fmt("-001234.5600") === "-1,234.56", "signed decimal under a million");
ok(E.fmt(1.5) === "1.5", "decimal number");
ok(E.fmt("1.23e-4") === "0.000123", "negative exponent");
ok(E.fmt("  +42 ") === "42", "whitespace and plus");
ok(E.fmt(null) === "" && E.fmt(Infinity) === "" && E.fmt("abc") === "", "invalid is empty");
ok(E.withUnit(480000000, "air sacs") === "480 million air sacs", "withUnit uses word form");
ok(E.fmt(999999, true) === "999999" && E.fmt(1000000, true) === "1000000", "plain skips words and commas");
ok(String(Math.round(1.2e21)).indexOf("e") !== -1, "baseline: raw String() uses scientific notation (the old bug)");

console.log("timers");
ok(E.T.guess === 45000 && E.T.range === 55000 && E.T.hilo === 25000 && E.T.show === 75000, "answer windows unchanged", E.T);
ok(E.T.intro === 3200, "round card is a short hold", E.T.intro);
ok(E.REV.guess === 4200 && E.BOARD.guess === 2000, "reveal then a short scoreboard", { REV: E.REV, BOARD: E.BOARD });
ok(E.REV.guess + E.BOARD.guess >= 5000 && E.REV.guess + E.BOARD.guess <= 8000, "guess reveal + scores is 5-8s");
ok(E.REV.range + E.BOARD.range >= 5000 && E.REV.range + E.BOARD.range <= 8000, "range reveal + scores is 5-8s");
ok(E.REV.show >= 11000 && E.REV.show <= 13000, "showcase reveal hold is about 12s", E.REV.show);
ok(E.REV.show + E.BOARD.show > E.REV.guess + E.BOARD.guess, "showcase holds a little longer so both answers can be read");
{
  const spawnSync = require("child_process").spawnSync;
  const showTest = spawnSync(process.execPath, [require("path").join(__dirname, "close-show-test.js")], { encoding: "utf8" });
  ok(showTest.status === 0, "showcase sheet persists on over", (showTest.stdout || "") + (showTest.stderr || ""));
}
ok(E.REV.hilo + E.BOARD.hilo >= 5000 && E.REV.hilo + E.BOARD.hilo <= 8000, "last higher/lower reveal + scores is 5-8s");

console.log("score still works");
let r = E.scoreGuess(100, [{ p: "a", v: 90 }, { p: "b", v: 101 }, { p: "c", v: 50 }]);
ok(r.rows.find((x) => x.p === "a").win && r.rows.find((x) => x.p === "a").pts === 500, "closest under still wins");

console.log("flow: reveal -> board -> next, host adv skips wait");
const order = ["a", "b"];
let g = { stage: "lobby", start: 1000 };
let now = 1000;
function tick(opts) {
  const res = E.tick(g, now, Object.assign({ order, ins: {}, sabs: {}, cfg: { pack: "animals", rounds: 3, tw: false }, rng: () => 0.1 }, opts || {}));
  if (res.changed) g = res.g;
  return res;
}
function S() { return JSON.parse(g.s); }
tick();
ok(g.stage === "play" && S().ph === "intro", "start -> intro");
now = S().nx; tick();
ok(S().ph === "guess", "intro timer opens guess");
ok(S().dl - S().at === E.T.guess, "guess window is 45s at normal speed", S().dl - S().at);
// lock both
now = S().at + 1000;
g = E.tick(g, now, { order, ins: { a: { q: S().id, v: S().q.a }, b: { q: S().id, v: S().q.a + 10 } }, cfg: { pack: "animals", rounds: 3, tw: false }, rng: () => 0.1 }).g;
ok(S().ph === "guess" && S().early, "all locked starts early close");
ok(S().dl - now === 800, "all-locked beat is under a second", S().dl - now);
now = S().dl; tick({ ins: { a: { q: S().id, v: S().q.a }, b: { q: S().id, v: S().q.a + 10 } } });
ok(S().ph === "reveal" && S().res && S().res.kind === "guess", "deadline -> reveal");
ok(S().nx - S().at === E.REV.guess, "reveal hold matches REV", S().nx - S().at);
const mid = S().at + 100;
now = mid; tick();
ok(S().ph === "reveal", "does not auto-advance mid-reveal");
now = mid; tick({ adv: true });
ok(S().ph === "board", "host Next during reveal goes to scoreboard");
ok(S().nx - S().at === E.BOARD.guess, "scoreboard hold matches BOARD", S().nx - S().at);
now = S().at + 100; tick({ adv: true });
ok(S().ph === "intro" && S().r === 2, "host Next on scoreboard starts the next intro");

console.log("fmt on a huge reveal answer stays plain");
ok(!/e/i.test(E.fmt(S().q && S().q.a)), "current pack answer has no exponent");

if (fails) { console.log("FAILED", fails); process.exit(1); }
console.log("fmt-and-flow PASSED");
