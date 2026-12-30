/* Wheel of Misfortune rules: turns, scoring, bankrupt, solve, leaving.
   node tools/wheel-engine-test.js */
var path = require("path");
var fails = 0;
function ok(c, m) { if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); }

global.window = global;
require(path.join(__dirname, "..", "companions", "wheel", "puzzles.js"));
require(path.join(__dirname, "..", "companions", "wheel", "engine.js"));
var E = window.WheelEngine;
var newGame = E.newGame;
E.newGame = function (order, pz, now, sec, opt) {
  opt = opt || {};
  if (opt.toss == null) opt.toss = 0;
  if (opt.bonus == null) opt.bonus = 0;
  if (opt.speed == null) opt.speed = 0;
  return newGame(order, pz, now, sec, opt);
};
var PUZ = window.WHEEL_PUZZLES;

function names(id) { return { a: "Ada", b: "Bo", c: "Cy" }[id] || id; }

/* ---------- puzzles ---------- */
var seen = {};
var badFit = 0;
PUZ.forEach(function (p) {
  if (!E.boardFits(p[1])) badFit++;
  var key = E.letters(p[1]);
  if (seen[key]) badFit++;
  seen[key] = 1;
  if (p[1].length > 36) badFit++;
  p[1].split(/\s+/).forEach(function (w) { if (w.length > 12) badFit++; });
});
ok(PUZ.length >= 200, "puzzle bank is large (" + PUZ.length + ")");
ok(badFit === 0, "every puzzle fits, is unique, and keeps words whole");
["easy", "tricky", "say", "places", "food", "party"].forEach(function (pack) {
  var ids = E.pickPuzzles(5, [], function () { return 0.3; }, pack);
  var set = {};
  var dup = false;
  ids.forEach(function (id) { if (set[id]) dup = true; set[id] = 1; });
  ok(ids.length === 5 && !dup, pack + " pack deals 5 different puzzles");
});
var avoided = E.pickPuzzles(3, [0, 1, 2], function () { return 0; }, "mix");
ok(avoided.indexOf(0) === -1 && avoided.indexOf(1) === -1, "a session does not repeat recent puzzles");

/* ---------- scoring, bankrupt, turns ---------- */
var s = E.newGame(["a", "b", "c"], [0, 1, 2], 1000, 30, { n: 3, pack: "mix", timer: 30 });
ok(s.ph === "turn" && E.current(s) === "a" && s.td === 1000 + 30000, "a new game gives the first player a fresh clock");
var spun = E.act(s, "b", "spin", { w: 0 }, 1100);
ok(!spun.ok, "it isn't your turn until the wheel comes to you");
spun = E.act(s, "a", "spin", { w: 0, ms: 2400 }, 1100);
ok(spun.ok && spun.state.ph === "spun" && spun.state.w === 0, "a spin lands on the chosen wedge");
s = E.land(spun.state, 4000);
ok(s.ph === "letter" && s.e.k === "cash", "cash asks for a consonant");
var before = s.rb.a;
var hit = E.act(s, "a", "letter", "t", 4100);
ok(hit.ok && hit.state.e.k === "hit" && hit.state.e.n === E.count(E.puzzleOf(s).answer, "T"), "a hit counts every copy of the letter");
ok(hit.state.rb.a === before + 500 * hit.state.e.n && hit.state.t === 0, "cash pays the wedge times the letter, and you keep the turn");
s = hit.state;
var miss = E.act(s, "a", "letter", "Q", 5000);
ok(!miss.ok, "you cannot call a letter before you spin");
s.ph = "letter";
s.w = 0;
miss = E.act(s, "a", "letter", "Q", 5000);
ok(miss.ok && miss.state.e.k === "miss" && miss.state.rev.indexOf("Q") !== -1 && E.current(miss.state) === "b", "a miss is remembered and the turn passes");
ok(miss.state.td > 5000, "the next player gets a new clock");

s = E.newGame(["a", "b"], [0, 1], 1000, 30);
s.rb.a = 800;
spun = E.act(s, "a", "spin", { w: 3, ms: 2400 }, 1100);
s = E.land(spun.state, 4000);
ok(s.e.k === "bankrupt" && s.rb.a === 0 && s.tot.a === 0 && E.current(s) === "b", "bankrupt wipes round money and passes");
ok(s.tot.b === 0, "bankrupt does not touch the bank");

s = E.newGame(["a", "b"], [0, 1], 1000, 30);
s.rb.a = 400;
spun = E.act(s, "a", "spin", { w: 7, ms: 2400 }, 1100);
s = E.land(spun.state, 4000);
ok(s.e.k === "lose" && s.rb.a === 400 && E.current(s) === "b", "lose a turn keeps the money and passes");

/* ---------- vowels and solve ---------- */
s = E.newGame(["a", "b"], [0, 1], 1000, 30);
var cheap = E.act(s, "a", "vowel", "E", 1100);
ok(!cheap.ok, "a vowel costs " + E.VOWEL_COST);
s.rb.a = 250;
var vow = E.act(s, "a", "vowel", "e", 1100);
ok(vow.ok && vow.state.e.k === "vowel" && vow.state.rb.a === 0 && E.current(vow.state) === "a", "a vowel that hits stays with you and costs 250");
var again = E.act(vow.state, "a", "vowel", "E", 1200);
ok(!again.ok, "a used vowel stays used");

s = E.newGame(["a", "b"], [0, 1], 1000, 30);
s.rb.a = 900;
var solved = E.act(s, "a", "solve", "  better, late than never!! ", 2000);
ok(solved.ok && solved.state.ph === "solved" && solved.state.tot.a === 900 && solved.state.rb.a === 0 && solved.state.rb.b === 0, "solve ignores case, spaces, and punctuation, and only the solver banks");
var wrong = E.act(E.newGame(["a", "b"], [0, 1], 1000, 20), "a", "solve", "NOPE", 5000);
ok(wrong.state.e.k === "wrong" && E.current(wrong.state) === "b" && wrong.state.td === 5000 + 20000, "a wrong solve passes and rearms the clock");
ok(E.describe(wrong.state.e, names).text.indexOf("Not the answer") === 0, "a wrong solve says what happened");

s = E.newGame(["a", "b"], [0, 1], 1000, 30);
s.rb.a = 100;
solved = E.act(s, "a", "solve", "BETTER LATE THAN NEVER", 2000);
ok(solved.state.tot.a === E.MIN_SOLVE, "a small round still pays the solve minimum");

/* Filling the board on a hit solves it. */
s = E.newGame(["a", "b"], [0, 1], 1000, 30);
s.rev = E.letters(E.puzzleOf(s).answer).replace(/T/g, "");
spun = E.act(s, "a", "spin", { w: 0, ms: 2400 }, 1100);
s = E.land(spun.state, 4000);
hit = E.act(s, "a", "letter", "T", 4100);
ok(hit.state.ph === "solved" && hit.state.e.k === "solve", "the last letter solves the puzzle");

/* ---------- timer off, double round ---------- */
s = E.newGame(["a", "b"], [0, 1, 2], 1000, 0, { timer: 0, pack: "mix", n: 3 });
ok(s.tm === 0 && s.td === 0, "the timer can be off");
var stalled = E.expireTurn(s, 999999);
ok(stalled === s, "a game with no timer does not expire a turn");
s.tot.a = 1000;
s.tot.b = 200;
s.ph = "solved";
s.r = 2;
s.n = 3;
s.nx = 1;
var nxt = E.nextRound(s, 5000, ["a", "b"]);
ok(nxt.r === 3 && nxt.dbl === 1 && E.current(nxt) === "b" && nxt.rb.b === E.VOWEL_COST && nxt.rb.a === 0, "the last round is double and last place spins first with a vowel");
spun = E.act(nxt, "b", "spin", { w: 0, ms: 2400 }, 5100);
nxt = E.land(spun.state, 8000);
var letter = E.hidden(E.puzzleOf(nxt).answer, nxt.rev, E.CONSONANTS)[0];
hit = E.act(nxt, "b", "letter", letter, 8100);
ok(hit.ok && hit.state.e.k === "hit" && hit.state.e.amt === 500 * hit.state.e.n * 2, "double round pays twice");

/* ---------- leaving, away, rejoin ---------- */
s = E.newGame(["a", "b", "c"], [0, 1], 1000, 30);
s.ph = "letter";
s.w = 0;
s.rb.a = 700;
s.tot.b = 50;
var dropped = E.dropPlayer(s, "a", 2000);
ok(E.current(dropped) === "b" && dropped.ph === "turn" && dropped.o.indexOf("a") === -1 && dropped.tot.b === 50, "leaving mid-letter gives the turn to the next player");
ok(dropped.td === 2000 + 30000, "the next player is not stuck on the old clock");
ok(E.dropPlayer(E.newGame(["a"], [0], 1, 30), "a", 2) .o.length === 1, "the last player is not removed");

s = E.newGame(["a", "b", "c"], [0], 1000, 0, { timer: 0 });
var away = E.passAbsent(s, 3000, { seated: ["a", "b", "c"], gone: ["a"] });
ok(away.e.k === "away" && E.current(away) === "b" && away.o.indexOf("a") !== -1 && away.tot.a === 0, "a dropped connection skips the turn and keeps the seat");
var back = E.seatMissing(E.dropPlayer(s, "c", 3000), ["a", "b", "c"], 4000);
ok(back.o.indexOf("c") !== -1 && back.e.k === "back" && E.current(back) === "a", "a player who comes back sits down without stealing the turn");

s.t = 2;
var wheel = { stage: "play", a: 2, s: JSON.stringify(s), in: null };
var ticked = E.tick(wheel, 5000, { order: ["a", "b"], seated: ["a", "b"], gone: [] });
ok(ticked.changed && JSON.parse(ticked.wheel.s).o.indexOf("c") === -1, "someone who left the room is dropped by the tick");
s = E.newGame(["a", "b"], [0], 1000, 30);
wheel = { stage: "lobby", start: 9000, a: 1, s: JSON.stringify({ opt: 1, n: 2, pack: "easy", timer: 0 }) };
ticked = E.tick(wheel, 9000, { order: ["a", "b"], avoid: [], rng: function () { return 0.2; } });
var started = JSON.parse(ticked.wheel.s);
ok(ticked.wheel.stage === "play" && started.n === 2 && started.tm === 0 && started.pk === "easy", "host settings travel with the start");
ok(E.describe({ k: "time", p: "a" }, names).text.indexOf("Time's up") === 0, "a timeout says whose clock ran out");

s = E.newGame(["a", "b"], [0], 1000, 30);
var held = E.holdSolve(s, "a", 8000);
ok(held.svl === 1 && held.svlLeft === 23000 && held.td === 8000 + E.SOLVE_HOLD_MS, "opening Solve holds the turn clock for a long type");
ok(E.expireTurn(held, 1000 + 30000) === held, "the original 30s deadline does not boot a player who is solving");
ok(E.holdSolve(held, "b", 9000) === held, "only the current player can hold the Solve clock");
var released = E.releaseSolve(held, "a", 12000);
ok(!released.svl && released.td === 12000 + 23000, "canceling Solve restores the time that was left");
var heldOut = E.expireTurn(held, held.td);
ok(heldOut.e.k === "time" && E.current(heldOut) === "b" && !heldOut.svl, "a Solve hold still ends if the generous window runs out");
var bonusHold = E.newGame(["a", "b"], [0, 1], 1000, 30, { bonus: 1, toss: 0 });
bonusHold.ph = "bonus";
bonusHold.td = 11000;
ok(E.holdSolve(bonusHold, "a", 2000) === bonusHold, "bonus keeps its own 10 second clock");

/* ---------- wheel lands on a wedge center ---------- */
var coast = E.coastFromVel(12, 0.03);
ok(coast.ms >= 2400 && E.wedgeAt(coast.rot) === coast.w, "a light flick still spins and stops on a wedge center");
var aimed = E.targetRot(0, 5, Math.random, 4);
ok(E.wedgeAt(aimed) === 5, "a button spin is aimed at the middle of a wedge");

/* ---------- twists ---------- */
var busts = 0;
E.WEDGES.forEach(function (w) { if (w.t === "bankrupt") busts++; });
ok(busts === 1, "the wheel has one Bankrupt");
s = E.newGame(["a", "b"], [0, 1], 1000, 30);
s.dbl = 1;
s.rb.a = 400;
spun = E.act(s, "a", "spin", { w: 2, ms: 2200 }, 1100);
s = E.land(spun.state, 4000);
ok(s.e.k === "bankrupt" && s.rb.a === 0, "the final round adds a second Bankrupt");

s = E.newGame(["a", "b"], [0, 1], 1000, 30);
s.rb.a = 900;
spun = E.act(s, "a", "spin", { w: 6, ms: 2200 }, 1100);
s = E.land(spun.state, 4000);
ok(s.e.k === "free" && s.fs.a === 1 && s.ph === "turn", "Free Spin is saved and you keep the turn");
spun = E.act(s, "a", "spin", { w: 3, ms: 2200 }, 5000);
s = E.land(spun.state, 8000);
ok(s.e.k === "save" && s.rb.a === 900 && E.current(s) === "a", "Free Spin blocks one Bankrupt");

s = E.newGame(["a", "b", "c", "d", "e", "f", "g", "h"], [0], 1000, 30);
ok(s.o.length === 8, "eight players all get a seat");
s = E.dropPlayer(s, "h", 2000);
ok(s.o.length === 7 && E.current(s) === "a", "a player can leave an eight-player game");

s = E.newGame(["a", "b"], [0, 1, 2], 1000, 30, { toss: 1, bonus: 0, speed: 0 });
ok(s.ph === "toss", "a game can open on a toss-up");
s = E.revealToss(s, 1000);
ok(s.rev.length === 1 && s.ph === "toss", "the toss-up shows one letter at a time");
var wrongBuzz = E.act(s, "b", "solve", "NOPE", 1200);
ok(wrongBuzz.ok && wrongBuzz.state.out.indexOf("b,") !== -1 && wrongBuzz.state.ph === "toss", "a wrong buzz locks that phone out");
var right = E.act(wrongBuzz.state, "a", "solve", E.puzzleOf(s).answer, 1300);
ok(right.ok && right.state.e.k === "tbuzz" && right.state.rb.a === E.TOSS_BONUS && E.current(right.state) === "a", "the right buzz pays a bonus and spins first");

s = E.newGame(["a", "b"], [0, 1], 1000, 30, { bonus: 1, toss: 0, speed: 0 });
s.tot.a = 1000;
s.tot.b = 1000;
s.ph = "solved";
s.r = 2;
s.n = 2;
s.nx = 1;
var tied = E.nextRound(s, 5000, ["a", "b"]);
ok(tied.ph === "over" && tied.e.k === "over" && tied.e.win.length === 2, "a tie skips the bonus puzzle");
s.tot.b = 100;
var sole = E.nextRound(s, 5000, ["a", "b"]);
ok(sole.ph === "bonus" && E.current(sole) === "a" && sole.td === 5000 + 10000, "the sole winner gets a 10 second bonus");
var slow = E.expireTurn(sole, sole.td);
ok(slow.ph === "over" && slow.e.k === "bmiss", "the bonus ends when the clock runs out");
var won = E.nextRound(s, 5000, ["a", "b"]);
var solvedBonus = E.act(won, "a", "solve", E.puzzleOf(won).answer, 6000);
ok(solvedBonus.ok && solvedBonus.state.ph === "over" && solvedBonus.state.tot.a === 1000 + E.BONUS_PAY, "solving the bonus adds the prize");

s = E.newGame(["a", "b"], [0], 1, 30, { speed: 1, toss: 0, bonus: 0 });
s.rs = 0;
var sped = E.tick({ stage: "play", a: 1, s: JSON.stringify(s) }, E.SPEED_MS + 5, { order: ["a", "b"] });
var fast = JSON.parse(sped.wheel.s);
ok(fast.spd === 1 && fast.e.k === "speed", "a long round becomes a speed round");
var quick = E.act(fast, "a", "letter", "T", E.SPEED_MS + 10);
ok(quick.ok && quick.state.e.k === "hit" && quick.state.e.amt === E.SPEED_PAY * quick.state.e.n, "speed consonants pay a flat amount");
ok(E.why(fast, "a", "solve", E.puzzleOf(fast).answer) === "", "speed round always allows Solve");
fast.rb.a = 500;
ok(E.why(fast, "a", "vowel", "A") === "", "speed round allows a vowel buy");
var speedSolve = E.act(fast, "a", "solve", E.puzzleOf(fast).answer, E.SPEED_MS + 20);
ok(speedSolve.ok && (speedSolve.state.ph === "solved" || speedSolve.state.ph === "over" || speedSolve.state.e.k === "solve"), "speed round Solve ends the puzzle");
var onlyVowels = E.puzzleOf(fast).answer;
var cons = E.CONSONANTS;
var vi;
fast.rev = "";
for (vi = 0; vi < cons.length; vi++) fast.rev += cons.charAt(vi);
ok(!E.hidden(onlyVowels, fast.rev, E.CONSONANTS).length, "speed fixture can clear every consonant");
ok(E.why(fast, "a", "solve", onlyVowels) === "", "Solve stays available when only vowels remain");
ok(E.why(fast, "a", "vowel", "E") === "" || E.why(fast, "a", "vowel", "A") === "" || E.why(fast, "a", "vowel", "I") === "" || E.why(fast, "a", "vowel", "O") === "" || E.why(fast, "a", "vowel", "U") === "", "a vowel pick stays legal when only vowels remain");

s = E.newGame(["a", "b"], [0], 1, 30, { speed: 0, toss: 0, bonus: 0 });
s.r = 2;
s.w = 2;
var paid = E.letterPay(s);
ok(paid % 50 === 0, "round 2 letter pay is a multiple of 50 (got " + paid + ")");
ok(E.roundCash(650 * 1.25) === 800, "650 times 1.25 rounds to 800, not 813");
ok(E.roundCash(350 * 1.25) % 50 === 0, "odd wedge products round to a show amount");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
