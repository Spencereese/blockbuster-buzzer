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



/* ---------- opening Toss-Up and buzzing ---------- */
var tStart = 10000;
function tcopy(st) { return JSON.parse(JSON.stringify(st)); }
function twheel(st, inputs) {
  var w = { stage: "play", a: 7, s: JSON.stringify(st) };
  if (inputs) {
    w.in = {};
    Object.keys(inputs).forEach(function (id) { w.in[id] = { a: 7, k: "solve", v: inputs[id] }; });
  }
  return w;
}
function tstep(st, now, inputs, opts) {
  var r = E.tick(twheel(st, inputs), now, Object.assign({ order: st.o }, opts || {}));
  return r.changed ? JSON.parse(r.wheel.s) : st;
}
function tnew(ids, opt) {
  return newGame(ids || ["a", "b", "c"], [0, 1, 2], tStart, 30, Object.assign({ toss: 1, bonus: 1, speed: 1, timer: 30 }, opt || {}));
}
function tone(st, extra) { return tstep(st, st.tu, extra); }
function input(id, value) { var o = {}; o[id] = value; return o; }

[1, 3].forEach(function (n) {
  var off = tnew(["a", "b"], { toss: 0 });
  off.n = n;
  ok(off.r === 1 && off.ph === "turn" && off.rev === "" && !off.spd && off.td === tStart + 30000 && E.why(off, "a", "spin") === "",
    "Toss-Up off starts a normal spinning round 1");
});
var tr = tnew();
ok(tr.r === 1 && tr.ph === "toss" && tr.rev === "" && !tr.spd && tr.td === 0 && E.tossHold(tr), "Toss-Up on opens the game with one Toss-Up, not speed or bonus");
ok([0, 1, 2].indexOf(tr.pz[0]) === -1 && tr.tq === 0 && tr.pz[1] === 1 && tr.pz[2] === 2, "the Toss-Up uses a separate unused puzzle");
var defaults = newGame(["a", "b"], [0, 1, 2], tStart, 30, {});
ok(defaults.ph === "toss" && defaults.opt.toss === 1, "the Toss-Up default remains on");
ok(tr.tu === tStart + 5000 && !E.tick(twheel(tr), tStart + 4999).changed, "the Toss-Up holds for 5 seconds");
ok(!E.act(tr, "a", "buzz", "", tStart + 1000).ok, "players wait for the opening explanation before buzzing");

var punct = -1;
PUZ.forEach(function (p, i) { if (punct < 0 && p[1].indexOf("'") !== -1) punct = i; });
var single = tnew();
single.pz[0] = punct;
single.to = [];
/* Rebuild this fixture through the saved-state migration. */
single.tk = 2;
single = tstep(single, tStart);
var initialBoard = E.boardRows(single, { tile: "x" });
ok(initialBoard.indexOf(">'<") === -1 || initialBoard.indexOf("is-show") !== -1, "punctuation is rendered as showing");
ok(/is-show[^>]*>'<\/span>/.test(initialBoard) && (initialBoard.match(/is-show/g) || []).length === PUZ[punct][1].replace(/[A-Z ]/g, "").length,
  "all punctuation shows before any letter");

tr = tone(tr);
ok(tr.ph === "toss" && tr.tc === 1 && tr.tl.length === 1 && tr.rev === "" && tr.tu === tStart + 6300, "the first single tile turns over after 5 seconds; the next is 1.3 seconds later");
var twin = tstep(tcopy(tr), tr.tu - 1);
ok(twin.tc === 1, "no tile turns over early");

/* Two clients compute the same transaction from the same starting point. */
var bench = twheel(tr, { a: "", b: "" });
var client1 = E.tick(tcopy(bench), tr.tu - 100, { order: tr.o });
var client2 = E.tick(tcopy(bench), tr.tu - 90, { order: tr.o });
ok(client1.changed && client2.changed, "both clients can try to settle simultaneous buzzes");
var settled = client1.wheel;
var retry = E.tick(tcopy(settled), tr.tu - 90, { order: tr.o });
var buzzed = JSON.parse(settled.s);
var buzzed2 = JSON.parse(client2.wheel.s);
ok((buzzed.tb === "a" || buzzed.tb === "b") && buzzed.tb === buzzed2.tb && !retry.changed && settled.in === null,
  "simultaneous buzzes settle on one player and the losing transaction does nothing");
var same1 = E.tick(twheel(tr), tr.tu, { order: tr.o });
var same2 = E.tick(twheel(tcopy(tr)), tr.tu, { order: tr.o });
ok(same1.wheel.s === same2.wheel.s, "two clients reveal the same tile position");

var buzzer = buzzed.tb;
var loser = buzzer === "a" ? "b" : "a";
ok(buzzed.tu === tr.tu - 100 + 15000 && buzzed.out === "", "the first buzz gets 15 seconds and the losing simultaneous buzz is not locked out");
ok(!E.tick(twheel(buzzed), tr.tu + 3000, { order: buzzed.o }).changed, "tiles pause while the player answers");
ok(!E.act(buzzed, loser, "buzz", "", tr.tu + 10).ok && !E.act(buzzed, loser, "solve", E.puzzleOf(buzzed).answer, tr.tu + 10).ok,
  "other players cannot buzz or answer while someone is answering");
var reconnected = JSON.parse(JSON.stringify(buzzed));
ok(!E.tick(twheel(reconnected), tr.tu + 4000, { order: reconnected.o, seated: reconnected.o, gone: [] }).changed && reconnected.tb === buzzer,
  "reconnecting keeps the same player and deadline");

var wrong = tstep(buzzed, tr.tu + 1000, input(buzzer, "NOPE"));
ok(wrong.ph === "toss" && !wrong.tb && E.tossIsOut(wrong, buzzer) && wrong.tl.length === tr.tl.length, "a wrong answer locks that player out without changing tiles");
var resumed = tone(wrong);
ok(resumed.tl.length === wrong.tl.length + 1 && resumed.rev === "", "tiles resume after a wrong answer");
ok(!E.act(resumed, buzzer, "buzz", "", resumed.tu - 1).ok, "a player who answered wrong cannot buzz again");

var timed = tstep(resumed, resumed.tu - 100, input(loser, ""));
ok(timed.tb === loser, "another player can buzz after a wrong answer");
var timedOut = tstep(timed, timed.tu);
ok(timedOut.ph === "toss" && !timedOut.tb && E.tossIsOut(timedOut, loser) && timedOut.e.k === "ttime", "a 15-second timeout locks that player out");
var late = tstep(timed, timed.tu + 1, input(loser, E.puzzleOf(timed).answer));
ok(late.ph === "toss" && E.tossIsOut(late, loser) && late.rb[loser] === 0, "an answer after the deadline does not win");
timedOut = tone(timedOut);
var cBuzz = tstep(timedOut, timedOut.tu - 100, input("c", ""));
ok(cBuzz.tb === "c", "the last remaining player can still buzz");
var cWin = tstep(cBuzz, cBuzz.tu - 1000, input("c", E.puzzleOf(cBuzz).answer));
ok(cWin.ph === "tosswon" && cWin.tw === "c" && cWin.rb.c === 400, "a correct answer shows the winner and pays $400");
ok(E.boardRows(cWin, { tile: "x" }).indexOf('class="x is-on"') === -1, "the winning board reveals every letter");
ok(cWin.tu === cBuzz.tu - 1000 + 4000 && !E.tick(twheel(cWin), cWin.tu - 1).changed, "the answer stays up for 4 seconds");
ok(!E.act(cWin, "c", "spin", { w: 0 }, cWin.tu - 1).ok, "nobody spins while the answer is showing");
var round1 = tone(cWin);
ok(round1.r === 1 && round1.ph === "turn" && round1.rev === "" && !round1.tl && !round1.tb && round1.pz[0] === 0 && round1.tx.indexOf(tr.pz[0]) !== -1 && !round1.spd,
  "round 1 then starts on a fresh blank puzzle");
ok(E.current(round1) === "c" && round1.rb.c === 400 && round1.td === cWin.tu + 30000, "the winner keeps $400 and spins first");

var walk = tcopy(round1);
var seenRounds = true;
for (var rj = 2; rj <= 3; rj++) {
  walk.ph = "solved";
  walk = E.nextRound(walk, tStart + rj * 100000);
  if (walk.r !== rj || walk.ph !== "turn" || walk.rev !== "") seenRounds = false;
}
ok(seenRounds, "later rounds never have another Toss-Up");
walk.ph = "solved";
walk.tot = { a: 1000, b: 0, c: 400 };
var bonusT = E.nextRound(walk, tStart + 400000);
ok(bonusT.ph === "bonus" && walk.pz.concat(walk.tx).indexOf(bonusT.bz) === -1, "the bonus avoids the Toss-Up and all round puzzles");

/* Every tile turns over once, including repeated letters. */
var allTiles = tnew(["a", "b"]);
var totalLetters = E.letters(E.puzzleOf(allTiles).answer).length;
var revealedCount = 0;
var unique = true;
while (allTiles.ph === "toss" && revealedCount < 100) {
  allTiles = tone(allTiles);
  revealedCount++;
}
ok(revealedCount === totalLetters && allTiles.tl.length === totalLetters && allTiles.tl.every(function (v, i) { return allTiles.tl.indexOf(v) === i; }),
  "every letter position turns over one at a time");
ok(allTiles.ph === "tosswon" && !allTiles.tw && allTiles.rb.a === 0 && allTiles.rb.b === 0 && /Nobody wins|No one|nobody/i.test(E.describe(allTiles.e, names).text),
  "turning over the whole puzzle ends with no winner and no money");
var noWin = tone(allTiles);
ok(noWin.r === 1 && noWin.ph === "turn" && noWin.rev === "" && noWin.pz[0] === 0 && E.current(noWin) === "a", "no winner starts a fresh blank round 1 with the usual first player");

/* Duplicate letters remain hidden individually. */
var dup = tnew();
for (var di = 1; di < 4; di++) dup = tone(dup);
var dupShown = (E.boardRows(dup, { tile: "x" }).match(/x is-on is-show/g) || []).length;
var dupPunct = E.puzzleOf(dup).answer.replace(/[A-Z ]/g, "").length;
ok(dupShown === 3 + dupPunct, "three turns show exactly three tiles, even with repeated letters");

var solo = tone(tnew(["a"]));
solo = tstep(solo, solo.tu - 100, input("a", ""));
ok(solo.tb === "a", "a single player can buzz");
var soloWrong = tstep(solo, solo.tu - 1000, input("a", "NOPE"));
ok(soloWrong.ph === "tosswon" && !soloWrong.tw && soloWrong.e.all === 1, "a single player's wrong answer ends the Toss-Up at once");
var soloGood = tstep(solo, solo.tu - 1000, input("a", E.puzzleOf(solo).answer));
ok(soloGood.ph === "tosswon" && tone(soloGood).rb.a === 400, "a single player can win the Toss-Up");

var left = tone(tnew());
left = tstep(left, left.tu - 100, input("b", ""));
var leftAfter = tstep(left, left.tu - 14000, null, { seated: ["a", "c"], order: ["a", "c"] });
ok(leftAfter.ph === "toss" && !leftAfter.tb && E.tossIsOut(leftAfter, "b"), "a buzzing player who leaves is locked out and the tiles resume");
var returned = tstep(leftAfter, leftAfter.tu, input("", ""));
ok(returned.tl.length === leftAfter.tl.length + 1, "tiles continue after a player leaves");
var dropped = E.dropPlayer(left, "b", left.tu - 14000);
ok(dropped.ph === "toss" && !dropped.tb && dropped.o.indexOf("b") === -1, "removing the buzzing player also resumes the Toss-Up");

var everyone = tone(tnew(["a", "b"]));
["a", "b"].forEach(function (id) {
  everyone = tstep(everyone, everyone.tu - 100, input(id, ""));
  everyone = tstep(everyone, everyone.tu - 50, input(id, "NOPE"));
});
ok(everyone.ph === "tosswon" && !everyone.tw && everyone.e.all === 1, "when everyone is locked out the Toss-Up ends with no winner");
everyone = tone(everyone);
ok(everyone.ph === "turn" && everyone.rev === "" && everyone.pz[0] === 0, "all locked out leads to a fresh blank round 1");

/* An old live game, saved before positional tiles and separate buzzing. */
var old = { v: 3, r: 1, n: 2, o: ["a", "b"], t: 0, pz: [0, 1], rev: "B", rb: { a: 0, b: 0 }, tot: { a: 0, b: 0 }, sv: {}, fs: {},
  ph: "toss", tu: tStart, tc: 1, out: "b,", rs: tStart, spd: 0, tm: 1, ts: 30, td: 0, pk: "mix", bz: -1, e: { id: 2, k: "toss", at: tStart } };
var oldNext = tstep(old, tStart + 100);
var bCount = E.count(PUZ[0][1], "B");
ok(oldNext.ph === "toss" && oldNext.tk === 3 && oldNext.tl.length === bCount && oldNext.rev === "" && E.tossIsOut(oldNext, "b"),
  "an old saved Toss-Up keeps shown letters and locked-out players");
var oldBuzz = tstep(oldNext, oldNext.tu - 100, input("a", ""));
var oldWin = tstep(oldBuzz, oldBuzz.tu - 100, input("a", PUZ[0][1]));
var oldDone = tone(oldWin);
ok(oldDone.ph === "turn" && oldDone.rev === "" && [0, 1].indexOf(oldDone.pz[0]) === -1 && oldDone.rb.a === 400, "an old saved Toss-Up finishes on a fresh puzzle");
var oldEmpty = tcopy(old);
oldEmpty.rev = ""; oldEmpty.tc = 0; delete oldEmpty.tu;
var oldEmptyNext = tstep(oldEmpty, tStart);
ok(oldEmptyNext.ph === "toss" && oldEmptyNext.tu === tStart + 5000, "an old Toss-Up without a timer gets the opening hold");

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


/* ---------- TV wheel landing ---------- */
(function () {
  var fs = require("fs");
  var vm = require("vm");
  var tv = fs.readFileSync(path.join(__dirname, "..", "companions", "wheel", "tv.js"), "utf8");
  var start = tv.indexOf("  function setDiscAngle(");
  var end = tv.indexOf("  function renderOver() {");
  var disc = { style: {}, attrs: {}, offsetWidth: 100,
    setAttribute: function (k, v) { this.attrs[k] = v; },
    getAttribute: function (k) { return this.attrs[k]; } };
  var clock = 100000;
  var ctx = {
    E: E, S: null, room: null, spinArmed: "", spinDoneTimer: 0,
    document: { body: { className: "" } },
    $: function (id) { return id === "wl-rot" ? disc : null; },
    serverNow: function () { return clock; },
    setTimeout: function () { return 1; },
    clearTimeout: function () {},
    render: function () {}
  };
  vm.createContext(ctx);
  vm.runInContext(tv.slice(start, end), ctx);
  var svg = E.wheelSvg({ layer: "disc", id: "test" });
  var labels = [], m, re = /<path d="M0 0L([^ ]+) ([^A]+)A100 100 0 0 1 ([^ ]+) ([^Z]+)Z"/g;
  while ((m = re.exec(svg))) labels.push({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4] });
  var allMatch = labels.length === E.WEDGES.length;
  var choices = [0, 3, 8, 11, 17, 21, 23, 1, 15];
  var prevRot = 0;
  choices.forEach(function (w, i) {
    var st = E.newGame(["a", "b"], [0, 1], clock, 0, { toss: 0 });
    st.rot = prevRot;
    st = E.act(st, "a", "spin", { w: w, turns: i % 2 ? -2 : 3, ms: 3000 }, clock).state;
    ctx.S = st;
    ctx.armCssSpin();
    var midMatch = /^rotate\((-?[\d.]+)deg\)$/.exec(disc.style.transform);
    var target = midMatch ? Number(midMatch[1]) : NaN;
    clock += 3100;
    ctx.endCssSpin();
    var finalMatch = /^rotate\((-?[\d.]+)deg\)$/.exec(disc.style.transform);
    var angle = finalMatch ? Number(finalMatch[1]) : NaN;

    /* Transform the point directly below the top pointer back into the
       unrotated disc, then find which drawn SVG wedge contains it. */
    var rad = -angle * Math.PI / 180;
    var px = 0, py = -80;
    var x = px * Math.cos(rad) - py * Math.sin(rad);
    var y = px * Math.sin(rad) + py * Math.cos(rad);
    var found = -1;
    labels.forEach(function (wedge, j) {
      var c0 = wedge.x0 * y - wedge.y0 * x;
      var c1 = x * wedge.y1 - y * wedge.x1;
      if (c0 >= -0.01 && c1 >= -0.01) found = j;
    });
    var landed = E.land(st, clock, function () { return 0.5; });
    if (!isFinite(target) || found !== st.w || landed.w !== w || found !== landed.w ||
        disc.style.webkitTransform !== disc.style.transform) {
      allMatch = false;
      console.log("landing mismatch", w, st.w, found, angle);
    }
    prevRot = st.rot;
  });
  ok(allMatch, "TV pointer lands on the engine's wedge for forward and reverse spins");
})();

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
