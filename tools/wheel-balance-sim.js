/* Family-night sim for Wheel of Misfortune.
   node tools/wheel-balance-sim.js
   Bots of mixed skill play full games. Prints how close the night is,
   how often one Bankrupt flips the winner, and how long a puzzle runs. */
var path = require("path");
global.window = global;
require(path.join(__dirname, "..", "companions", "wheel", "puzzles.js"));
require(path.join(__dirname, "..", "companions", "wheel", "engine.js"));
var E = window.WheelEngine;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function revealed(answer, rev) {
  var letters = E.letters(answer);
  var known = 0;
  var i;
  for (i = 0; i < letters.length; i++) if (rev.indexOf(letters.charAt(i)) !== -1) known++;
  return letters.length ? known / letters.length : 1;
}

function bestLetter(answer, rev, set, rng, skill) {
  var hidden = E.hidden(answer, rev, set);
  if (!hidden.length) return "";
  if (rng() > skill) return hidden[Math.floor(rng() * hidden.length)];
  var best = hidden[0];
  var bestN = -1;
  var i, n;
  for (i = 0; i < hidden.length; i++) {
    n = E.count(answer, hidden[i]);
    if (n > bestN) { bestN = n; best = hidden[i]; }
  }
  return best;
}

/* One night. skill is 0..1 per player (higher solves sooner and guesses better). */
function play(n, rng, skills) {
  var ids = [];
  var i;
  for (i = 0; i < n; i++) ids.push("p" + i);
  var pz = E.pickPuzzles(3, [], rng, "mix");
  var s = E.newGame(ids, pz, 0, 30, { n: 3, pack: "mix", timer: 30, toss: 1, free: 1, mystery: 1, speed: 1, bonus: 0 });
  var turns = 0;
  var spins = 0;
  var bankrupts = 0;
  var bustWho = {};
  var roundTurns = [0, 0, 0, 0];
  var guard = 0;
  var secs = 0;
  while (s.ph !== "over" && s.ph !== "bonus" && guard++ < 500) {
    if (s.ph === "spun") {
      s = E.land(s, secs, rng);
      if (s.e && s.e.k === "bankrupt") {
        bankrupts++;
        bustWho[s.e.p] = (bustWho[s.e.p] || 0) + (s.e.amt || 0);
      }
      secs += 4;
      continue;
    }
    if (s.ph === "solved") {
      s = E.nextRound(s, secs, ids);
      secs += 6;
      continue;
    }
    if (s.ph === "tosswon") {
      secs += 4;
      s = E.finishTossWin(s, secs);
      continue;
    }
    if (s.ph === "toss") {
      var ans = E.puzzleOf(s).answer;
      var guesser = -1;
      var g;
      var shown = (s.tl || []).length / Math.max(1, E.letters(ans).length);
      for (g = 0; g < n; g++) {
        if (!E.why(s, ids[g], "buzz") && shown + 0.15 >= skills[g] && rng() < 0.35 + skills[g] * 0.4) { guesser = g; break; }
      }
      if (guesser >= 0 && E.letters(ans)) {
        var buzz = E.act(s, ids[guesser], "buzz", "", secs, rng);
        if (buzz.ok) {
          s = buzz.state;
          var answerT = E.act(s, ids[guesser], "solve", rng() < skills[guesser] ? ans : "NOPE", secs, rng);
          if (answerT.ok) s = answerT.state;
        }
      } else s = E.revealToss(s, secs, rng);
      secs += 2;
      turns++;
      continue;
    }
    var pid = E.current(s);
    var si = ids.indexOf(pid);
    var skill = skills[si] == null ? 0.6 : skills[si];
    var answer = E.puzzleOf(s).answer;
    var known = revealed(answer, s.rev || "");
    turns++;
    if (s.r >= 1 && s.r <= 3) roundTurns[s.r]++;
    if (s.ph === "letter" || (s.spd && s.ph === "turn")) {
      var ch = bestLetter(answer, s.rev, E.CONSONANTS, rng, skill);
      if (!ch) ch = bestLetter(answer, s.rev, E.VOWELS, rng, skill);
      var moved = ch ? E.act(s, pid, s.ph === "letter" ? "letter" : "letter", ch, secs, rng) : { ok: false };
      if (!moved.ok) {
        var solved = E.act(s, pid, "solve", known > skill ? answer : "NOPE", secs, rng);
        if (solved.ok) s = solved.state;
      } else s = moved.state;
      secs += 8;
      continue;
    }
    if (known >= skill) {
      var good = rng() < (0.45 + skill * 0.5);
      var sol = E.act(s, pid, "solve", good ? answer : "NOT THE PUZZLE", secs, rng);
      if (sol.ok) s = sol.state;
      secs += 8;
      continue;
    }
    if ((s.rb[pid] || 0) >= E.VOWEL_COST && E.hidden(answer, s.rev, E.VOWELS).length && known > 0.28 && rng() < 0.45) {
      var vow = bestLetter(answer, s.rev, E.VOWELS, rng, skill);
      var bought = E.act(s, pid, "vowel", vow, secs, rng);
      if (bought.ok) { s = bought.state; secs += 6; continue; }
    }
    var w = Math.floor(rng() * E.WEDGES.length);
    var spun = E.act(s, pid, "spin", { w: w, ms: 2200 }, secs, rng);
    if (!spun.ok) {
      var forced = E.act(s, pid, "solve", known > 0.4 ? answer : answer, secs, rng);
      if (forced.ok) s = forced.state;
      else break;
      secs += 8;
      continue;
    }
    s = spun.state;
    spins++;
    secs += 10;
  }
  var totals = ids.map(function (id) { return s.tot[id] || 0; }).sort(function (a, b) { return b - a; });
  var top = totals[0] || 0;
  var second = totals.length > 1 ? totals[1] : 0;
  var gap = top - second;
  var flipped = false;
  var p;
  for (p in bustWho) {
    if (bustWho[p] > 0 && (s.tot[p] || 0) + bustWho[p] > top && (s.tot[p] || 0) < top) flipped = true;
  }
  /* A bankrupt flipped the night if the leader's lead is smaller than one wipe
     and someone went bankrupt. */
  var closeFlip = bankrupts > 0 && gap > 0 && gap < (E.MIN_SOLVE || 500);
  return {
    n: n,
    top: top,
    second: second,
    gap: gap,
    gapPct: top ? gap / top : 0,
    bankrupts: bankrupts,
    flipped: flipped || closeFlip,
    turns: turns,
    spins: spins,
    secs: secs,
    perRound: (roundTurns[1] + roundTurns[2] + roundTurns[3]) / 3,
    roundSecs: secs / 3
  };
}

function summarize(label, rows) {
  var i, gap = 0, flip = 0, bust = 0, secs = 0, turns = 0;
  for (i = 0; i < rows.length; i++) {
    gap += rows[i].gapPct;
    if (rows[i].flipped) flip++;
    bust += rows[i].bankrupts;
    secs += rows[i].roundSecs;
    turns += rows[i].perRound;
  }
  var m = rows.length || 1;
  console.log(label +
    "  nights " + m +
    "  lead " + Math.round(100 * gap / m) + "% of the winner" +
    "  bankrupt " + (bust / m).toFixed(2) + "/game" +
    "  one wipe decided " + Math.round(100 * flip / m) + "%" +
    "  puzzle " + Math.round(secs / m) + "s (" + (turns / m).toFixed(1) + " turns)");
}

function run(seed) {
  var rng = mulberry32(seed);
  var counts = [2, 3, 4, 6];
  var c, k, skills, rows;
  console.log("vowel $" + E.VOWEL_COST + "  min solve $" + E.MIN_SOLVE + "  wedges " + E.WEDGES.length);
  var busts = 0, loses = 0, i, w;
  for (i = 0; i < E.WEDGES.length; i++) {
    w = E.WEDGES[i];
    if (w.t === "bankrupt") busts++;
    if (w.t === "lose") loses++;
  }
  console.log("bankrupt wedges " + busts + "  lose-a-turn " + loses);
  for (c = 0; c < counts.length; c++) {
    rows = [];
    for (k = 0; k < 200; k++) {
      skills = [];
      for (i = 0; i < counts[c]; i++) skills.push(0.45 + rng() * 0.45);
      rows.push(play(counts[c], rng, skills));
    }
    summarize(counts[c] + " players", rows);
  }
}

run(20261214);
