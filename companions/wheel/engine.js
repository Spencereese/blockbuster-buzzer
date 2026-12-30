/* Wheel of Misfortune: rules engine, board layout and the wheel drawing.
   ES5 on purpose: the TV page (old Chromium, Fire TV WebView 66) loads this
   file as well as the phones. Pure functions on a plain state object; the
   any connected player or the TV can apply them (via a transaction on
   rooms/{code}/wheel) so a backgrounded host never stalls the game.

   State (JSON in rooms/{code}/wheel/s):
     r, n      round (1-based) and rounds in the game
     o, t      turn order (player ids) and index of whose turn it is
     pz        puzzle indexes into WHEEL_PUZZLES, one per round
     rev       letters called this round (right or wrong), e.g. "RSTE"
     rb, tot   round money and banked totals by player id
     sv        puzzles solved by player id
     ph        "turn" | "spun" | "letter" | "solved" | "over"
     w, rot, rf, at   last wedge, wheel angle after the spin, angle before
                      it, and when the wheel stops (server ms)
     tm, ts, td  timer on (1/0), turn length in seconds, deadline (server ms)
     dbl, pk   1 on the double catch-up round; puzzle pack id
     opt       { n, pack, timer } copied from the lobby so Play again matches
     e         the last thing that happened, for the TV and phones to show
     nx        when the next round starts by itself (after a solve)

   Lobby settings live in wheel/s as {"opt":1,"n":3,"pack":"mix","timer":30}
   because wheel/cfg may only store turnSec. timer 0 means no clock. */
(function () {
  "use strict";

  var VOWELS = "AEIOU";
  var CONSONANTS = "BCDFGHJKLMNPQRSTVWXYZ";
  var SPIN_MS = 4600;
  var VOWEL_COST = 250;
  var MIN_SOLVE = 500;
  var GIFT = 300;
  var NEXT_MS = 6000;
  var TOSS_HOLD_MS = 5000;
  var TOSS_MS = 1300;
  var TOSS_ANSWER_MS = 15000;
  var TOSS_WIN_MS = 4000;
  var TOSS_BONUS = 400;
  var TOSS_RULE = "Tiles turn over one at a time. First to buzz in and solve gets $400 and spins first.";
  var BONUS_MS = 10000;
  var BONUS_PAY = 1000;
  var SPEED_MS = 210000;
  var SPEED_PAY = 500;
  /* This cash wedge becomes a second Bankrupt only in the final round. */
  var FINAL_BUST = 2;

  /* One Bankrupt and two Lose a Turns. Free Spin and Mystery are the twists.
     Gift and Spoiler stay small. The $1000 top is the biggest early wedge.
     Index 0 stays $500 and index 3 stays Bankrupt so older tests still land. */
  var WEDGES = [
    { t: "cash", v: 500 }, { t: "cash", v: 700 }, { t: "cash", v: 350 }, { t: "bankrupt" },
    { t: "cash", v: 800 }, { t: "cash", v: 450 }, { t: "free" }, { t: "lose" },
    { t: "cash", v: 900 }, { t: "cash", v: 400 }, { t: "cash", v: 550 }, { t: "mystery" },
    { t: "cash", v: 650 }, { t: "cash", v: 500 }, { t: "cash", v: 600 }, { t: "gift" },
    { t: "cash", v: 750 }, { t: "cash", v: 450 }, { t: "lose" }, { t: "cash", v: 550 },
    { t: "spoil" }, { t: "cash", v: 1000 }, { t: "cash", v: 400 }, { t: "cash", v: 600 }
  ];
  var STEP = 360 / WEDGES.length;
  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
  /* Each cash color is at least 4.5:1 with the ink chosen in ink().
     Jewel stops stay close so a metallic gradient keeps that contrast. */
  var CASH_COLORS = ["#b4232f", "#e8b923", "#1d4f91", "#0f6b3c", "#5a2d9a", "#d4a017"];
  var CASH_JEWEL = [
    { a: "#d43344", b: "#8a1a28", ink: "#fff8f2" },
    { a: "#f6d56a", b: "#d4a017", ink: "#1a1208" },
    { a: "#2f6fbf", b: "#163a72", ink: "#f4f8ff" },
    { a: "#147a42", b: "#0c542c", ink: "#f4fff8" },
    { a: "#7a4ad0", b: "#3e2278", ink: "#f8f4ff" },
    { a: "#e0a018", b: "#c49212", ink: "#1a1208" }
  ];
  var TOP_JEWEL = { a: "#ffe27a", b: "#d4a017", ink: "#1a1208" };
  var SPECIAL = {
    bankrupt: { label: "BANKRUPT", fill: "#1a0608", ink: "#fff4ee", name: "Bankrupt" },
    lose: { label: "LOSE TURN", fill: "#e8edf4", ink: "#141820", name: "Lose a Turn" },
    gift: { label: "GIFT", fill: "#1aa89a", ink: "#061412", name: "Gift" },
    spoil: { label: "SPOILER", fill: "#e8a018", ink: "#1a1208", name: "Spoiler" },
    free: { label: "FREE", fill: "#5a2d9a", ink: "#ffffff", name: "Free Spin" },
    mystery: { label: "MYSTERY", fill: "#e8b923", ink: "#1a1208", name: "Mystery" }
  };
  var SPECIAL_JEWEL = {
    bankrupt: { a: "#6a1018", b: "#1a0608", ink: "#fff4ee" },
    lose: { a: "#f4f7fb", b: "#b8c0cc", ink: "#141820" },
    gift: { a: "#2ec4b4", b: "#1aa89a", ink: "#061412" },
    spoil: { a: "#f0b43a", b: "#c48410", ink: "#1a1208" },
    free: { a: "#7a4ad0", b: "#3e2278", ink: "#ffffff" },
    mystery: { a: "#f6d56a", b: "#d4a017", ink: "#1a1208" }
  };
  /* One plain line per special wedge. */
  var MISFORTUNE = {
    gift: "Gift: hand $300 of your round money to last place.",
    spoil: "Spoiler: one free letter shows for everyone.",
    free: "Free Spin: keep it. It saves you from one miss or one Bankrupt.",
    mystery: "Mystery: either $800 or you lose half your round money."
  };
  var PACKS = [
    { id: "mix", label: "Family mix" },
    { id: "easy", label: "Easy" },
    { id: "tricky", label: "Trickier" },
    { id: "say", label: "Sayings" },
    { id: "places", label: "Places" },
    { id: "food", label: "Food and fun" },
    { id: "party", label: "Party" }
  ];
  var ROUND_CHOICES = [2, 3, 4, 5];
  var TIMER_CHOICES = [0, 20, 30, 45];

  function isLetter(ch) { return ch >= "A" && ch <= "Z"; }
  function isVowel(ch) { return VOWELS.indexOf(ch) !== -1; }
  function isConsonant(ch) { return CONSONANTS.indexOf(ch) !== -1; }

  function letters(text) {
    return String(text || "").replace(/[\u2018\u2019]/g, "'").toUpperCase().replace(/[^A-Z]/g, "");
  }

  function count(answer, ch) {
    var n = 0;
    for (var i = 0; i < answer.length; i++) if (answer.charAt(i) === ch) n++;
    return n;
  }

  /* Distinct letters of `set` in the answer that nobody has called yet. */
  function hidden(answer, rev, set) {
    var out = [];
    for (var i = 0; i < answer.length; i++) {
      var ch = answer.charAt(i);
      if (isLetter(ch) && (!set || set.indexOf(ch) !== -1) && rev.indexOf(ch) === -1 && out.indexOf(ch) === -1) out.push(ch);
    }
    return out;
  }

  function allShown(answer, rev) { return hidden(answer, rev || "").length === 0; }

  /* ---------- board ---------- */

  /* The board is 4 rows of 14; the top and bottom rows have 12 tiles
     (their end cells are dead). Words wrap greedily and each line is
     centered. Cells: "" dead, "_" empty tile, else the answer character. */
  var ROW_W = [12, 14, 14, 12];
  function wrap(words, widths) {
    var lines = [];
    var cur = "";
    var li = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var next = cur ? cur + " " + w : w;
      if (li >= widths.length) return null;
      if (next.length <= widths[li]) { cur = next; continue; }
      /* A word that does not fit this row moves down whole. Never split it. */
      if (!cur) {
        if (li + 1 >= widths.length || w.length > widths[li + 1]) return null;
        li++;
        cur = w;
        continue;
      }
      lines.push(cur);
      li++;
      if (li >= widths.length || w.length > widths[li]) return null;
      cur = w;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : null;
  }

  function layout(answer) {
    var words = String(answer || "").toUpperCase().split(/\s+/).filter(function (w) { return !!w; });
    var rows = null;
    var start = 0;
    var widths = null;
    var plans = [
      [1, [14, 14]],
      [0, [12, 14]],
      [1, [14, 14, 12]],
      [0, [12, 14, 14]],
      [0, [12, 14, 14, 12]],
      [0, [14, 14, 14, 14]]
    ];
    var p, got;
    for (p = 0; p < plans.length && !rows; p++) {
      got = wrap(words, plans[p][1]);
      if (got && got.length <= plans[p][1].length) {
        rows = got;
        start = plans[p][0];
        widths = plans[p][1];
      }
    }
    var grid = [];
    var r, c, width, off, row;
    for (r = 0; r < 4; r++) {
      row = [];
      if (widths && r >= start && r < start + widths.length) width = widths[r - start];
      else width = ROW_W[r];
      off = (14 - width) / 2;
      for (c = 0; c < 14; c++) row.push(c < off || c >= off + width ? "" : "_");
      grid.push(row);
    }
    if (!rows) return grid;
    for (var k = 0; k < rows.length; k++) {
      var line = rows[k];
      var ri = start + k;
      if (ri > 3) break;
      var wdt = widths[k];
      var col = (14 - wdt) / 2 + Math.floor((wdt - line.length) / 2);
      if (col < 0) col = 0;
      for (var j = 0; j < line.length && col + j < 14; j++) {
        var ch = line.charAt(j);
        if (ch !== " ") grid[ri][col + j] = ch;
      }
    }
    return grid;
  }

  /* True when every word sits on one row and the board reads back the answer. */
  function boardFits(answer) {
    var norm = String(answer || "").trim().replace(/\s+/g, " ").toUpperCase();
    if (!norm) return false;
    var grid = layout(norm);
    var lines = [];
    var r, c, line, cell;
    for (r = 0; r < grid.length; r++) {
      line = "";
      for (c = 0; c < grid[r].length; c++) {
        cell = grid[r][c];
        if (cell === "") continue;
        line += cell === "_" ? " " : cell;
      }
      line = line.replace(/\s+/g, " ").trim();
      if (line) lines.push(line);
    }
    if (lines.join(" ") !== norm) return false;
    var words = norm.split(" ");
    var wi = 0;
    var i, parts, j;
    for (i = 0; i < lines.length; i++) {
      parts = lines[i].split(" ");
      for (j = 0; j < parts.length; j++) {
        if (parts[j] !== words[wi]) return false;
        wi++;
      }
    }
    return wi === words.length;
  }

  /* ---------- game ---------- */

  function clone(state) { return JSON.parse(JSON.stringify(state)); }
  function num(map, id) { return map && typeof map[id] === "number" ? map[id] : 0; }
  function puzzles() { return window.WHEEL_PUZZLES || []; }
  function puzzleOf(state) {
    var list = puzzles();
    var idx = -1;
    if (state && state.ph === "bonus") idx = state.bz;
    else if (state && state.pz) idx = state.pz[(state.r || 1) - 1];
    var p = list[idx];
    return p ? { cat: p[0], answer: p[1] } : { cat: "", answer: "" };
  }
  function current(state) { return state && state.o ? state.o[state.t] || "" : ""; }

  function tagOf(p) { return p && p[2] ? String(p[2]) : "m"; }
  function catOf(p) { return p ? String(p[0] || "") : ""; }

  function inPack(p, pack) {
    if (!p || !p[1]) return false;
    var cat = catOf(p);
    var tag = tagOf(p);
    if (pack === "easy") return tag === "e";
    if (pack === "tricky") return tag === "t";
    if (pack === "say") return cat === "Phrase" || cat === "Before & After" || cat === "Song Lyrics" || cat === "Rhyme Time" || cat === "What Are You Doing?";
    if (pack === "places") return cat === "Place" || cat === "On The Map" || cat === "Thing" || cat === "Things" || cat === "Living Thing" || cat === "Nature";
    if (pack === "food") return cat === "Food & Drink" || cat === "Around the House" || cat === "Fun & Games";
    if (pack === "party") return cat === "Event" || cat === "Misfortune" || cat === "Movie Magic" || cat === "Occupation" || cat === "School Days" || cat === "What Are You Doing?";
    return true;
  }

  function packId(id) {
    var i;
    for (i = 0; i < PACKS.length; i++) if (PACKS[i].id === id) return id;
    return "mix";
  }
  function roundCount(n) {
    n = Math.round(Number(n));
    return ROUND_CHOICES.indexOf(n) !== -1 ? n : 3;
  }
  function timerChoice(n) {
    if (n === 0) return 0;
    n = Math.round(Number(n));
    if (TIMER_CHOICES.indexOf(n) !== -1) return n;
    if (n >= 10 && n <= 90) return n;
    return DEFAULT_TURN_SEC;
  }
  function onFlag(v) { return v === 0 ? 0 : 1; }
  function normalizeOpt(raw) {
    raw = raw || {};
    return {
      n: roundCount(raw.n),
      pack: packId(raw.pack),
      timer: raw.timer === 0 ? 0 : timerChoice(raw.timer == null ? DEFAULT_TURN_SEC : raw.timer),
      free: onFlag(raw.free),
      mystery: onFlag(raw.mystery),
      toss: onFlag(raw.toss),
      speed: onFlag(raw.speed),
      bonus: onFlag(raw.bonus)
    };
  }
  function optionsOf(wheel) {
    var o = normalizeOpt(null);
    var cfgSec = wheel && wheel.cfg && typeof wheel.cfg.turnSec === "number" ? timerChoice(wheel.cfg.turnSec) : 0;
    var raw = wheel && wheel.s;
    if (typeof raw !== "string" || !raw) {
      if (cfgSec) o.timer = cfgSec;
      return o;
    }
    try {
      var p = JSON.parse(raw);
      if (p && p.opt === 1) return normalizeOpt(p);
      if (p && p.opt && typeof p.opt === "object") return normalizeOpt(p.opt);
    } catch (e) {}
    if (cfgSec) o.timer = cfgSec;
    return o;
  }
  function packLabel(id) {
    var i;
    id = packId(id);
    for (i = 0; i < PACKS.length; i++) if (PACKS[i].id === id) return PACKS[i].label;
    return "Family mix";
  }
  function settingsLine(opt) {
    opt = normalizeOpt(opt || {});
    var timer = opt.timer === 0 ? "No timer" : opt.timer + " second turns";
    return opt.n + " rounds · " + packLabel(opt.pack) + " · " + timer;
  }

  /* Pick `n` distinct puzzle indexes. Prefer `pack`, then anything not in
     `avoid`, then the whole bank. Never repeats inside the returned list. */
  function pickPuzzles(n, avoid, rng, pack) {
    rng = rng || Math.random;
    pack = packId(pack || "mix");
    n = n > 0 ? n : 1;
    var list = puzzles();
    var filtered = [];
    var fresh = [];
    var all = [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (!list[i] || !list[i][1]) continue;
      if (window.GnHouse && window.GnHouse.allow && !window.GnHouse.allow("wheel", list[i][1], { cat: list[i][0], tag: list[i][2] })) continue;
      all.push(i);
      if (!avoid || avoid.indexOf(i) === -1) fresh.push(i);
      if (inPack(list[i], pack) && (!avoid || avoid.indexOf(i) === -1)) filtered.push(i);
    }
    var pool = filtered.slice();
    var extra = fresh.length ? fresh : all;
    for (i = 0; i < extra.length && pool.length < n; i++) {
      if (pool.indexOf(extra[i]) === -1) pool.push(extra[i]);
    }
    var out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return out;
  }

  function newGame(order, pz, now, sec, opt) {
    var rb = {};
    var tot = {};
    var sv = {};
    var i;
    opt = opt || {};
    for (i = 0; i < order.length; i++) { rb[order[i]] = 0; tot[order[i]] = 0; sv[order[i]] = 0; }
    var baseTimer = (opt.timer === 0 || sec === 0) ? 0 : turnSec(sec || opt.timer || DEFAULT_TURN_SEC);
    var timer = baseTimer ? turnSec(Math.round(baseTimer * houseMul())) : 0;
    var pack = packId(opt.pack);
    var flags = {
      n: pz.length, pack: pack, timer: baseTimer,
      free: onFlag(opt.free), mystery: onFlag(opt.mystery),
      toss: onFlag(opt.toss), speed: onFlag(opt.speed), bonus: onFlag(opt.bonus)
    };
    /* One opening Toss-Up decides who spins first, when it is turned on. */
    var game = {
      v: 3, r: 1, n: pz.length, o: order.slice(), t: 0, pz: pz.slice(), rev: "",
      rb: rb, tot: tot, sv: sv, fs: {}, ph: flags.toss === 1 ? "toss" : "turn",
      w: -1, rot: 0, rf: 0, at: 0, nx: 0,
      tm: timer ? 1 : 0, ts: timer || 0, td: flags.toss !== 1 && timer ? now + timer * 1000 : 0,
      dbl: 0, pk: pack, opt: flags, tu: now, tc: 0, tk: 3, tb: "", tl: [], tg: 0, out: "", rs: now, spd: 0, bz: -1,
      e: { id: 1, k: flags.toss === 1 ? "toss" : "start", at: now }
    };
    if (game.ph === "toss") {
      var extra = tossReplacement(game);
      if (extra >= 0) {
        game.tq = game.pz[0];
        game.pz[0] = extra;
        game.tu = now + TOSS_HOLD_MS;
        game.to = tossOrder(game);
      } else {
        game.ph = "turn";
        game.e.k = "start";
        armTurn(game, now);
      }
    }
    return game;
  }

  function event(state, e, now) {
    var id = (state.e && state.e.id || 0) + 1;
    e.id = id;
    e.at = now;
    state.e = e;
  }

  function pass(state, now) {
    state.t = state.o.length ? (state.t + 1) % state.o.length : 0;
    state.ph = "turn";
    if (typeof now === "number") armTurn(state, now);
  }

  function finishRound(state, pid, now) {
    var amt = Math.max(num(state.rb, pid), MIN_SOLVE);
    state.tot[pid] = num(state.tot, pid) + amt;
    state.sv[pid] = num(state.sv, pid) + 1;
    /* Only the solver banks. Everyone else's round money is gone, like the show. */
    var i;
    for (i = 0; i < state.o.length; i++) state.rb[state.o[i]] = 0;
    state.ph = "solved";
    state.nx = now + NEXT_MS;
    clearSolveHold(state);
    event(state, { k: "solve", p: pid, amt: amt, last: state.r >= state.n }, now);
  }

  /* After a solve: the next round, or the end of the game. `order` is the
     room's players in join order, so late joiners get a seat. */
  function nextRound(state, now, order) {
    var s = clone(state);
    if (s.ph !== "solved") return s;
    if (order && order.length) {
      for (var i = 0; i < order.length; i++) {
        if (s.o.indexOf(order[i]) === -1) {
          s.o.push(order[i]);
          s.tot[order[i]] = 0;
          s.sv[order[i]] = 0;
        }
      }
    }
    if (s.r >= s.n) {
      if (twist(s, "bonus") && winners(s).length === 1) return startBonus(s, now);
      s.ph = "over";
      s.nx = 0;
      event(s, { k: "over", win: winners(s) }, now);
      return s;
    }
    s.r += 1;
    s.rev = "";
    for (var j = 0; j < s.o.length; j++) s.rb[s.o[j]] = 0;
    s.ph = "turn";
    clearToss(s);
    s.tu = now;
    s.tc = 0;
    s.tk = 3;
    s.tg = 0;
    s.tw = "";
    s.out = "";
    s.spd = 0;
    s.rs = now;
    if (s.pay != null) delete s.pay;
    s.nx = 0;
    s.dbl = 0;
    if (s.n > 1 && s.r === s.n && s.o.length) {
      /* Last round pays double. The player furthest behind spins first,
         with enough round money for one vowel if they are not tied for the lead. */
      s.dbl = 1;
      var ti = 0;
      var low = num(s.tot, s.o[0]);
      var hi = low;
      var v;
      for (var i = 1; i < s.o.length; i++) {
        v = num(s.tot, s.o[i]);
        if (v < low) { low = v; ti = i; }
        if (v > hi) hi = v;
      }
      s.t = ti;
      if (low < hi) s.rb[s.o[ti]] = VOWEL_COST;
    } else {
      s.t = s.o.length ? (s.r - 1) % s.o.length : 0;
    }
    if (s.ph === "turn") armTurn(s, now);
    else s.td = 0;
    event(s, { k: "round", r: s.r, dbl: s.dbl || 0 }, now);
    return s;
  }

  function winners(state) {
    var best = -1;
    var out = [];
    for (var i = 0; i < state.o.length; i++) {
      var v = num(state.tot, state.o[i]);
      if (v > best) { best = v; out = [state.o[i]]; }
      else if (v === best) out.push(state.o[i]);
    }
    return out;
  }

  function clamp(n, lo, hi) {
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  var DEFAULT_TURN_SEC = 30;
  /* Generous window so a long puzzle can be typed without the turn clock
     booting the player. Other phones and the TV honor the same deadline. */
  var SOLVE_HOLD_MS = 90000;
  function turnSec(v) {
    var n = typeof v === "number" && isFinite(v) ? v : DEFAULT_TURN_SEC;
    return clamp(Math.round(n), 10, 90);
  }
  function timerOn(state) { return !state || state.tm !== 0; }
  function clearSolveHold(state) {
    if (!state) return state;
    if (state.svl) delete state.svl;
    if (state.svlLeft != null) delete state.svlLeft;
    return state;
  }
  /* Pause the turn clock while the current player is typing a Solve.
     The deadline moves out to SOLVE_HOLD_MS so a disconnect cannot stall
     the table forever. Toss-up and bonus keep their own clocks. */
  function holdSolve(state, pid, now) {
    if (!state || current(state) !== pid) return state;
    if (state.ph !== "turn" || state.spd) return state;
    if (!timerOn(state) || typeof state.td !== "number" || !state.td) return state;
    if (state.svl) return state;
    var s = clone(state);
    s.svl = 1;
    s.svlLeft = Math.max(0, s.td - now);
    s.td = now + SOLVE_HOLD_MS;
    return s;
  }
  function releaseSolve(state, pid, now) {
    if (!state || !state.svl) return state;
    if (current(state) !== pid) return state;
    var s = clone(state);
    var left = typeof s.svlLeft === "number" ? s.svlLeft : 0;
    clearSolveHold(s);
    if (timerOn(s) && s.ph === "turn") s.td = now + Math.max(0, left);
    return s;
  }
  function houseMul() {
    var h = window.GnHouse;
    var m = h && h.mul ? h.mul() : 1;
    return m === 1.5 || m === 2 ? m : 1;
  }
  function armTurn(state, now) {
    var base;
    if (!state) return state;
    clearSolveHold(state);
    if (!timerOn(state)) { state.ts = 0; state.td = 0; return state; }
    base = state.opt && typeof state.opt.timer === "number" ? state.opt.timer : (state.ts || DEFAULT_TURN_SEC);
    if (!base) { state.ts = 0; state.td = 0; return state; }
    state.ts = turnSec(Math.round(base * houseMul()));
    state.td = now + state.ts * 1000;
    return state;
  }
  function turnLeft(state, now) {
    if (!state || typeof state.td !== "number") return 0;
    return Math.max(0, state.td - now);
  }
  function turnFrac(state, now) {
    var ms = turnSec(state && state.ts) * 1000;
    if (!ms) return 0;
    return clamp(turnLeft(state, now) / ms, 0, 1);
  }

  /* turns (full rotations) comes from a flick's strength; default 4.
     Deterministic: lands on the center of wedge `idx`, in the sign of
     `turns`, with at least |turns| rotations and no idle jitter. */
  function targetRot(prev, idx, rng, turns) {
    var dir = (typeof turns === "number" && turns < 0) ? -1 : 1;
    var n = typeof turns === "number" ? clamp(Math.abs(turns), 2, 10) : 4;
    var start = prev || 0;
    var want = -idx * STEP;
    var landed = start + 360 * n * dir;
    var adj, final;
    if (dir > 0) {
      adj = ((want - landed) % 360 + 360) % 360;
      final = landed + adj;
    } else {
      adj = ((landed - want) % 360 + 360) % 360;
      final = landed - adj;
    }
    return Math.round(final * 10) / 10;
  }

  function spinOpts(v) {
    if (v && typeof v === "object") return v;
    if (typeof v === "number") return { w: v };
    return {};
  }

  /* Flick power 1–10 → rotations and duration. */
  function spinFeel(power) {
    var p = typeof power === "number" ? clamp(power, 1, 10) : 6;
    return { turns: 4 + Math.round((p - 1) * (4 / 9)), ms: Math.round(3200 + (p - 1) * 280) };
  }

  /* Constant deceleration, deg/ms². A 1 deg/ms flick coasts about 3 turns. */
  var COAST_ALPHA = 0.000463;

  /* Coast from a 1:1 drag release. `vel` is deg/ms (sign is direction).
     Lands on the nearest wedge center with a short snap, no extra forced
     rotations — distance and duration come from the release speed. */
  function coastFromVel(from, vel, forcedW) {
    var start = typeof from === "number" && isFinite(from) ? from : 0;
    var omega = typeof vel === "number" && isFinite(vel) ? vel : 0;
    var dir = omega < 0 ? -1 : 1;
    var speed = Math.abs(omega);
    var natural = (speed * speed) / (2 * COAST_ALPHA);
    if (speed < 0.015) natural = Math.max(natural, 24);
    var dist = clamp(natural, 0, 360 * 10);
    var floored = false;
    /* A committed flick always travels at least three turns, so a light
       finger still gets a real spin instead of a nudge onto a neighbor. */
    if (dist < 360 * 3) { dist = 360 * 3; floored = true; }
    var ms = (!floored && speed > 0.001) ? Math.round(speed / COAST_ALPHA) : Math.round(700 + 520 * Math.sqrt(dist / 360));
    ms = clamp(ms, 2400, 7000);
    var raw = start + dir * dist;
    var idx;
    if (typeof forcedW === "number" && forcedW >= 0 && forcedW < WEDGES.length) idx = forcedW;
    else idx = wedgeAt(raw);
    var want = -idx * STEP;
    var delta = ((want - raw) % 360 + 540) % 360 - 180;
    var final = Math.round((raw + delta) * 10) / 10;
    return { rot: final, w: idx, ms: ms, dir: dir, dist: dist };
  }

  function wedgeAt(rot) {
    var a = ((-rot) % 360 + 360) % 360;
    return Math.round(a / STEP) % WEDGES.length;
  }

  /* Peg under the pointer. Changes when the wheel crosses a wedge edge. */
  function pegIndex(rot) {
    var a = ((-(rot || 0)) % 360 + 360) % 360;
    return Math.floor((a + STEP / 2) / STEP);
  }

  /* Can the player whose turn it is do `k` right now? Returns "" or why not. */
  function why(state, pid, k, v) {
    if (!state || state.ph === "over") return "The game is over.";
    if (state.ph === "tosswon") return "Wait for the new puzzle.";
    if (!(state.ph === "toss" && (k === "solve" || k === "buzz")) && current(state) !== pid) return "It isn't your turn.";
    var answer = puzzleOf(state).answer;
    var rev = state.rev || "";
    var ch = String(v || "").toUpperCase();
    if (k === "spin") {
      if (state.spd && state.ph === "turn") return "Speed round. Call a consonant.";
      if (state.ph !== "turn") return "Not now.";
      if (!hidden(answer, rev, CONSONANTS).length) return "No consonants left. Buy a vowel or solve.";
      return "";
    }
    if (k === "letter") {
      if (state.spd && state.ph === "turn") {
        if (!isConsonant(ch) || ch.length !== 1) return "Pick a consonant.";
        if (rev.indexOf(ch) !== -1) return ch + " was already called.";
        return "";
      }
      if (state.ph !== "letter") return "Spin first.";
      if (!isConsonant(ch) || ch.length !== 1) return "Pick a consonant.";
      if (rev.indexOf(ch) !== -1) return ch + " was already called.";
      return "";
    }
    if (k === "vowel") {
      if (state.ph !== "turn") return "Not now.";
      if (!isVowel(ch) || ch.length !== 1) return "Pick a vowel.";
      if (rev.indexOf(ch) !== -1) return ch + " was already called.";
      if (num(state.rb, pid) < VOWEL_COST) return "A vowel costs " + VOWEL_COST + ".";
      return "";
    }
    if (k === "buzz") {
      if (state.ph !== "toss") return "Not now.";
      if ((state.o || []).indexOf(pid) === -1) return "You aren't in this game.";
      if (tossIsOut(state, pid)) return "You're out of this Toss-Up.";
      if (state.tb) return "Someone else buzzed in.";
      if (tossHold(state)) return "Wait for the first tile.";
      return "";
    }
    if (k === "solve") {
      if (state.ph === "toss") {
        if (tossIsOut(state, pid)) return "You're out of this Toss-Up.";
        if (state.tb !== pid) return "Buzz in first.";
        if (!letters(v)) return "Type your answer.";
        return "";
      }
      if (state.ph === "bonus") {
        if (current(state) !== pid) return "It isn't your bonus.";
        if (!letters(v)) return "Type your answer.";
        return "";
      }
      if (state.ph !== "turn") return "Not now.";
      if (!letters(v)) return "Type your answer.";
      return "";
    }
    return "Not now.";
  }

  /* Apply one move. rng picks the wedge. Returns { ok, state, err }. */
  function act(state, pid, k, v, now, rng) {
    if (state && state.ph === "toss" && state.tk !== 3) state = readyToss(state, now);
    var err = why(state, pid, k, v);
    if (err) return { ok: false, state: state, err: err };
    rng = rng || Math.random;
    var s = clone(state);
    var answer = puzzleOf(s).answer;
    var ch = String(v || "").toUpperCase();
    if (k === "spin") {
      var opts = spinOpts(v);
      var idx, feel, turns, ms, coast;
      if (typeof opts.vel === "number") {
        s.rf = typeof opts.from === "number" ? opts.from : (s.rot || 0);
        coast = coastFromVel(s.rf, opts.vel, opts.w);
        s.rot = coast.rot;
        s.w = coast.w;
        s.sd = coast.ms;
        s.at = now + coast.ms;
      } else {
        idx = typeof opts.w === "number" && opts.w >= 0 && opts.w < WEDGES.length ? opts.w : Math.floor(rng() * WEDGES.length);
        feel = spinFeel(opts.p);
        turns = typeof opts.turns === "number" ? opts.turns : feel.turns;
        ms = typeof opts.ms === "number" ? opts.ms : feel.ms;
        ms = clamp(ms, 2200, 8000);
        s.rf = s.rot || 0;
        s.rot = targetRot(s.rf, idx, rng, turns);
        s.w = idx;
        s.sd = ms;
        s.at = now + ms;
      }
      s.ph = "spun";
      event(s, { k: "spin", p: pid, w: s.w }, now);
      return { ok: true, state: s };
    }
    if (k === "letter") {
      s.rev += ch;
      var n = count(answer, ch);
      if (n > 0) {
        var amt = letterPay(s) * n;
        if (s.pay != null) delete s.pay;
        s.rb[pid] = num(s.rb, pid) + amt;
        s.ph = "turn";
        s.spd = s.spd || 0;
        event(s, { k: "hit", p: pid, l: ch, n: n, amt: amt, big: amt >= 1500 ? 1 : 0 }, now);
        if (allShown(answer, s.rev)) finishRound(s, pid, now);
        else armTurn(s, now);
      } else if (holdToken(s, pid)) {
        s.fs[pid] = 0;
        s.ph = "turn";
        event(s, { k: "save", p: pid, l: ch }, now);
        armTurn(s, now);
      } else {
        event(s, { k: "miss", p: pid, l: ch }, now);
        pass(s, now);
      }
      return { ok: true, state: s };
    }
    if (k === "vowel") {
      s.rb[pid] = num(s.rb, pid) - VOWEL_COST;
      s.rev += ch;
      var vn = count(answer, ch);
      if (vn > 0) {
        event(s, { k: "vowel", p: pid, l: ch, n: vn }, now);
        if (allShown(answer, s.rev)) finishRound(s, pid, now);
        else armTurn(s, now);
      } else {
        event(s, { k: "vmiss", p: pid, l: ch }, now);
        pass(s, now);
      }
      return { ok: true, state: s };
    }
    if (k === "buzz") {
      s.trem = s.tu ? Math.max(0, s.tu - now) : TOSS_MS;
      s.tb = pid;
      s.tu = now + TOSS_ANSWER_MS;
      event(s, { k: "tbuzzin", p: pid }, now);
      return { ok: true, state: s };
    }
    if (k === "solve") {
      if (s.ph === "toss") {
        if (s.tu && now >= s.tu) return { ok: true, state: tossFail(s, pid, now, "ttime") };
        if (letters(v) === letters(answer)) {
          s.rb[pid] = num(s.rb, pid) + TOSS_BONUS;
          var at = s.o.indexOf(pid);
          if (at >= 0) s.t = at;
          s.ph = "tosswon";
          s.tw = pid;
          s.tu = now + TOSS_WIN_MS;
          s.td = 0;
          s.tp = tossAfter(s);
          event(s, { k: "tbuzz", p: pid, amt: TOSS_BONUS }, now);
        } else {
          return { ok: true, state: tossFail(s, pid, now, "tmiss") };
        }
        return { ok: true, state: s };
      }
      if (s.ph === "bonus") {
        if (letters(v) === letters(answer)) {
          s.tot[pid] = num(s.tot, pid) + BONUS_PAY;
          event(s, { k: "bgood", p: pid, amt: BONUS_PAY }, now);
        } else event(s, { k: "bmiss", p: pid }, now);
        s.ph = "over";
        s.td = 0;
        clearSolveHold(s);
        return { ok: true, state: s };
      }
      if (letters(v) === letters(answer)) finishRound(s, pid, now);
      else {
        event(s, { k: "wrong", p: pid, g: String(v).toUpperCase().slice(0, 40) }, now);
        pass(s, now);
      }
      return { ok: true, state: s };
    }
    return { ok: false, state: state, err: "Not now." };
  }

  function twist(state, key) {
    var o = state && state.opt;
    if (!o || o[key] == null) return 1;
    return o[key] === 0 ? 0 : 1;
  }
  function holdToken(state, pid) {
    return !!(twist(state, "free") && state.fs && state.fs[pid]);
  }
  function cashMul(state) {
    if (!state || state.spd) return 1;
    if (state.dbl) return 2;
    if (state.r > 1) return 1.25;
    return 1;
  }
  /* Show-style cash: always a multiple of 50. */
  function roundCash(n) {
    n = Math.round(Number(n) || 0);
    if (n <= 0) return 0;
    return Math.round(n / 50) * 50;
  }
  function wedgeNow(state, idx) {
    var w = WEDGES[idx] || { t: "lose", v: 0 };
    if (state && state.dbl && idx === FINAL_BUST && w.t === "cash") return { t: "bankrupt" };
    if (w.t === "free" && !twist(state, "free")) return { t: "cash", v: 500 };
    if (w.t === "mystery" && !twist(state, "mystery")) return { t: "cash", v: 700 };
    if (state && state.spd && w.t !== "cash") return { t: "cash", v: SPEED_PAY };
    return w;
  }
  function letterPay(state) {
    if (state && typeof state.pay === "number") return state.pay;
    if (state && state.spd) return SPEED_PAY;
    var w = wedgeNow(state, state ? state.w : -1);
    return roundCash((w.v || 0) * cashMul(state));
  }
  function tossChars(answer) {
    return String(answer || "").toUpperCase().replace(/\s+/g, "");
  }
  function tossOrder(state) {
    var chars = tossChars(puzzleOf(state).answer);
    var order = [], i, j, tmp;
    var text = String(state.pz && state.pz[(state.r || 1) - 1]) + ":" + String(state.rs || 0) + ":" + chars;
    var seed = 17;
    for (i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) % 2147483647;
    if (!seed) seed = 17;
    for (i = 0; i < chars.length; i++) if (isLetter(chars.charAt(i))) order.push(i);
    for (i = order.length - 1; i > 0; i--) {
      seed = (seed * 48271) % 2147483647;
      j = seed % (i + 1);
      tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    return order;
  }
  function clearToss(s) {
    delete s.tq;
    delete s.tp;
    delete s.to;
    delete s.tl;
    delete s.tb;
    delete s.trem;
  }
  function tossIsOut(state, pid) {
    return ("," + (state.out || "")).indexOf("," + pid + ",") !== -1;
  }
  function tossAllOut(state) {
    var o = state.o || [];
    for (var i = 0; i < o.length; i++) if (!tossIsOut(state, o[i])) return false;
    return true;
  }
  function tossAfter(state) {
    return typeof state.tq === "number" && state.tq >= 0 ? state.tq : tossReplacement(state);
  }
  function endToss(state, now, all) {
    var s = state;
    s.ph = "tosswon";
    s.tw = "";
    s.tb = "";
    s.tu = now + TOSS_WIN_MS;
    s.td = 0;
    s.tg = 0;
    s.tp = tossAfter(s);
    event(s, { k: "tossend", all: all ? 1 : 0 }, now);
    return s;
  }
  function tossFail(state, pid, now, kind) {
    var s = state;
    if (!tossIsOut(s, pid)) s.out = (s.out || "") + pid + ",";
    if (s.tb === pid) {
      s.tb = "";
      s.tu = now + Math.max(300, typeof s.trem === "number" ? s.trem : TOSS_MS);
      delete s.trem;
    }
    event(s, { k: kind, p: pid }, now);
    if (tossAllOut(s)) return endToss(s, now, true);
    return s;
  }
  function tossHold(state) {
    return !!(state && state.ph === "toss" && !state.tc);
  }
  /* Saved games using the old letter-by-letter Toss-Up keep what was shown. */
  function readyToss(state, now) {
    if (state.tk === 3) return state;
    var s = clone(state);
    var chars = tossChars(puzzleOf(s).answer);
    var shown = [], i;
    s.o = s.o || [];
    s.rev = s.rev || "";
    s.rb = s.rb || {};
    for (i = 0; i < chars.length; i++) {
      if (isLetter(chars.charAt(i)) && s.rev.indexOf(chars.charAt(i)) !== -1) shown.push(i);
    }
    s.tk = 3;
    s.tg = 0;
    s.tb = "";
    s.out = s.out || "";
    s.to = tossOrder(s).filter(function (n) { return shown.indexOf(n) === -1; });
    s.tl = shown;
    s.tc = shown.length;
    s.rev = "";
    s.tu = now + (shown.length ? TOSS_MS : TOSS_HOLD_MS);
    return s;
  }
  function tossBase(s, now) {
    if (typeof s.tu === "number" && s.tu > 0 && s.tu <= now && now - s.tu < 1500) return s.tu;
    return now;
  }
  function revealToss(state, now) {
    if (!state || state.ph !== "toss") return state;
    var s = clone(readyToss(state, now));
    if (s.tb) return now >= s.tu ? tossFail(s, s.tb, now, "ttime") : state;
    if (tossAllOut(s)) return endToss(s, now, true);
    if (!s.to) s.to = tossOrder(s);
    if (!s.tl) s.tl = [];
    var base = tossBase(s, now);
    if (s.to.length) {
      s.tl.push(s.to.shift());
      s.tc = s.tl.length;
    }
    if (!s.to.length) return endToss(s, now, false);
    s.tu = base + TOSS_MS;
    event(s, { k: "toss" }, now);
    return s;
  }
  function usedPuzzles(state) {
    var used = ((state && state.pz) || []).slice();
    used = used.concat((state && state.tx) || []);
    if (state && typeof state.tq === "number" && state.tq >= 0) used.push(state.tq);
    if (state && typeof state.bz === "number" && state.bz >= 0) used.push(state.bz);
    return used;
  }
  /* Same saved state always picks the same replacement, whichever device
     applies the answer. */
  function tossReplacement(state) {
    var used = usedPuzzles(state);
    var list = puzzles();
    var text = used.join(",") + ":" + (state.r || 1) + ":" + (state.rs || 0);
    var seed = 17, i;
    for (i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) % 2147483647;
    function rng() {
      seed = (seed * 48271) % 2147483647;
      if (!seed) seed = 17;
      return seed / 2147483647;
    }
    var picked = pickPuzzles(1, used, rng, state.pk || (state.opt && state.opt.pack) || "mix");
    if (picked.length && used.indexOf(picked[0]) === -1) return picked[0];
    for (i = 0; i < list.length; i++) {
      if (list[i] && list[i][1] && used.indexOf(i) === -1) return i;
    }
    return -1;
  }
  function finishTossWin(state, now) {
    if (!state || state.ph !== "tosswon") return state;
    var s = clone(state);
    var moneyKept = s.rb || {};
    var old = s.pz[s.r - 1];
    var reserved = typeof s.tq === "number" && s.tq >= 0;
    var idx;
    delete s.tq;
    if (reserved) idx = state.tq;
    else {
      idx = typeof s.tp === "number" && s.tp >= 0 ? s.tp : tossReplacement(s);
      if (idx >= 0 && usedPuzzles(s).indexOf(idx) !== -1) idx = tossReplacement(s);
    }
    if (idx >= 0) {
      s = newPuzzle(s, idx, now);
    }
    s.rb = moneyKept;
    s.rev = "";
    s.ph = "turn";
    s.tu = 0;
    s.tg = 0;
    s.out = "";
    s.rs = now;
    var at = s.o.indexOf(s.tw);
    if (at >= 0) s.t = at;
    clearToss(s);
    var won = !!s.tw;
    s.tw = "";
    armTurn(s, now);
    event(s, { k: "tnew", p: current(s), none: won ? 0 : 1 }, now);
    return s;
  }
  /* Bonus reveals R S T L N E first. Prefer a leftover puzzle that still
     hides plenty of other letters, so the 10-second solve stays fair and hard. */
  function bonusHiddenCount(answer) {
    var text = letters(answer);
    var seen = "";
    var n = 0;
    var i, ch;
    for (i = 0; i < text.length; i++) {
      ch = text.charAt(i);
      if ("RSTLNE".indexOf(ch) === -1 && seen.indexOf(ch) === -1) {
        seen += ch;
        n++;
      }
    }
    return n;
  }
  function sparePuzzle(state) {
    var used = usedPuzzles(state);
    var list = puzzles();
    var i, p, ans, score, best = -1, bestScore = -1;
    for (i = 0; i < list.length; i++) {
      if (used.indexOf(i) !== -1 || !list[i] || !list[i][1]) continue;
      p = list[i];
      ans = p[1];
      score = bonusHiddenCount(ans) * 12 + letters(ans).length;
      if (tagOf(p) === "t") score += 10;
      if (tagOf(p) === "e") score -= 16;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best >= 0 ? best : 0;
  }
  function startBonus(state, now) {
    var s = clone(state);
    var who = winners(s)[0];
    var idx = sparePuzzle(s);
    var answer = (puzzles()[idx] || ["", ""])[1];
    var i, ch;
    s.bz = idx;
    s.ph = "bonus";
    s.rev = "";
    for (i = 0; i < "RSTLNE".length; i++) {
      ch = "RSTLNE".charAt(i);
      if (answer.indexOf(ch) !== -1) s.rev += ch;
    }
    s.t = Math.max(0, s.o.indexOf(who));
    s.tm = 1;
    s.ts = 10;
    s.td = now + BONUS_MS;
    s.nx = 0;
    s.spd = 0;
    event(s, { k: "bonus", p: who }, now);
    return s;
  }
  function endBonus(state, now, pid) {
    var s = clone(state);
    s.ph = "over";
    s.td = 0;
    clearSolveHold(s);
    event(s, { k: "bmiss", p: pid || current(s) }, now);
    return s;
  }

  /* The wheel has stopped: settle the wedge. */
  function land(state, now, rng) {
    if (!state || state.ph !== "spun") return state;
    rng = rng || Math.random;
    var s = clone(state);
    var pid = current(s);
    var wedge = wedgeNow(s, s.w);
    var others = s.o.filter(function (id) { return id !== pid; });
    if (!s.fs) s.fs = {};
    if (wedge.t === "cash") {
      s.ph = "letter";
      if (s.pay != null) delete s.pay;
      event(s, { k: "cash", p: pid, amt: letterPay(s) }, now);
      return s;
    }
    if (wedge.t === "free") {
      if (s.fs[pid]) {
        s.pay = roundCash(500 * cashMul(s));
        s.ph = "letter";
        event(s, { k: "cash", p: pid, amt: s.pay }, now);
      } else {
        s.fs[pid] = 1;
        s.ph = "turn";
        armTurn(s, now);
        event(s, { k: "free", p: pid }, now);
      }
      return s;
    }
    if (wedge.t === "mystery") {
      if (rng() < 0.55) {
        s.pay = roundCash(800 * cashMul(s));
        s.ph = "letter";
        event(s, { k: "mystery", p: pid, good: 1, amt: s.pay }, now);
      } else {
        var half = Math.floor(num(s.rb, pid) / 2);
        s.rb[pid] = num(s.rb, pid) - half;
        event(s, { k: "mystery", p: pid, good: 0, amt: half }, now);
        pass(s, now);
      }
      return s;
    }
    if (wedge.t === "bankrupt") {
      if (holdToken(s, pid)) {
        s.fs[pid] = 0;
        s.ph = "turn";
        armTurn(s, now);
        event(s, { k: "save", p: pid }, now);
        return s;
      }
      var lost = num(s.rb, pid);
      s.rb[pid] = 0;
      event(s, { k: "bankrupt", p: pid, amt: lost }, now);
    } else if (wedge.t === "lose") {
      event(s, { k: "lose", p: pid }, now);
    } else if (wedge.t === "swap") {
      if (!others.length) event(s, { k: "swap", p: pid, to: "", amt: num(s.rb, pid) }, now);
      else {
        var mine = num(s.rb, pid);
        var top = others[0];
        var low = others[0];
        for (var i = 1; i < others.length; i++) {
          if (num(s.rb, others[i]) > num(s.rb, top)) top = others[i];
          if (num(s.rb, others[i]) < num(s.rb, low)) low = others[i];
        }
        var to = mine >= num(s.rb, top) ? low : top;
        s.rb[pid] = num(s.rb, to);
        s.rb[to] = mine;
        event(s, { k: "swap", p: pid, to: to, amt: s.rb[pid], was: mine }, now);
      }
    } else if (wedge.t === "gift") {
      var amt = Math.min(GIFT, num(s.rb, pid));
      var poor = "";
      for (var j = 0; j < others.length; j++) if (!poor || num(s.rb, others[j]) < num(s.rb, poor)) poor = others[j];
      if (poor && amt > 0) {
        s.rb[pid] = num(s.rb, pid) - amt;
        s.rb[poor] = num(s.rb, poor) + amt;
      }
      event(s, { k: "gift", p: pid, to: poor, amt: poor ? amt : 0 }, now);
    } else if (wedge.t === "spoil") {
      var answer = puzzleOf(s).answer;
      var pool = hidden(answer, s.rev, CONSONANTS);
      if (!pool.length) pool = hidden(answer, s.rev, VOWELS);
      /* Never give away the very last letter. */
      if (hidden(answer, s.rev).length > 1 && pool.length) {
        var free = pool[Math.floor(rng() * pool.length)];
        s.rev += free;
        event(s, { k: "spoil", p: pid, l: free, n: count(answer, free) }, now);
      } else {
        event(s, { k: "spoil", p: pid, l: "", n: 0 }, now);
      }
    }
    pass(s, now);
    return s;
  }

  /* Host tools. */
  function skipTurn(state, now) {
    if (!state || state.ph === "over" || state.ph === "solved" || state.ph === "tosswon") return state;
    var s = clone(state);
    if (s.ph === "toss") return endToss(s, now, false);
    event(s, { k: "skip", p: current(s) }, now);
    pass(s, now);
    return s;
  }

  /* The turn clock ran out. Same pass as a miss; not a host skip. */
  function expireTurn(state, now) {
    if (!state || state.ph === "bonus") {
      if (state && state.ph === "bonus" && typeof state.td === "number" && state.td && now >= state.td) return endBonus(state, now, current(state));
      return state;
    }
    if (!timerOn(state) || (state.ph !== "turn" && state.ph !== "letter")) return state;
    if (typeof state.td !== "number" || !state.td || now < state.td) return state;
    var s = clone(state);
    clearSolveHold(s);
    event(s, { k: "time", p: current(s) }, now);
    pass(s, now);
    return s;
  }

  function newPuzzle(state, idx, now) {
    if (!state || state.ph === "over") return state;
    var s = clone(state);
    var previous = s.pz[s.r - 1];
    s.tx = s.tx || [];
    if (typeof previous === "number" && previous !== idx && s.tx.indexOf(previous) === -1) s.tx.push(previous);
    if (typeof s.tq === "number" && s.tq >= 0 && s.tq !== idx && s.tx.indexOf(s.tq) === -1) s.tx.push(s.tq);
    clearToss(s);
    s.tw = "";
    s.pz[s.r - 1] = idx;
    s.rev = "";
    for (var i = 0; i < s.o.length; i++) s.rb[s.o[i]] = 0;
    s.ph = "turn";
    s.nx = 0;
    armTurn(s, now);
    event(s, { k: "newpz", p: current(s) }, now);
    return s;
  }

  /* Drop a player who left (host only); keeps the turn on the right person. */
  function dropPlayer(state, pid, now) {
    var at = state && state.o ? state.o.indexOf(pid) : -1;
    if (at === -1 || state.o.length < 2) return state;
    var s = clone(state);
    var wasTurn = at === s.t;
    s.o.splice(at, 1);
    if (at < s.t) s.t -= 1;
    if (s.t >= s.o.length) s.t = 0;
    if (wasTurn && (s.ph === "spun" || s.ph === "letter")) s.ph = "turn";
    if (wasTurn && s.ph !== "toss" && s.ph !== "tosswon") armTurn(s, now);
    event(s, { k: "drop", p: pid }, now);
    if (s.ph === "toss") {
      if (s.tb === pid) return tossFail(s, pid, now, "tleave");
      if (tossAllOut(s)) return endToss(s, now, true);
    }
    return s;
  }

  function allGone(state, gone) {
    var i;
    if (!state || !state.o || !state.o.length || !gone || !gone.length) return false;
    for (i = 0; i < state.o.length; i++) if (gone.indexOf(state.o[i]) === -1) return false;
    return true;
  }

  /* A player who left the room is removed. A player who only dropped
     connection keeps their score and seat, and the turn moves on. */
  function passAbsent(state, now, opts) {
    opts = opts || {};
    if (!state || state.ph === "over" || state.ph === "solved" || state.ph === "spun") return state;
    var pid = current(state);
    if (!pid || state.o.length < 2) return state;
    var seated = opts.seated;
    if (seated && seated.indexOf(pid) === -1) return dropPlayer(state, pid, now);
    var gone = opts.gone || [];
    if (gone.indexOf(pid) !== -1 && !allGone(state, gone) && (state.ph === "turn" || state.ph === "letter")) {
      var s = clone(state);
      event(s, { k: "away", p: pid }, now);
      pass(s, now);
      return s;
    }
    return state;
  }

  /* Someone rejoined, or joined late. They sit at the end and keep a score
     they already had. The current turn does not move. */
  function seatMissing(state, order, now) {
    if (!state || !order || !order.length || !state.o) return state;
    var s = null;
    var added = [];
    var i, id;
    for (i = 0; i < order.length; i++) {
      id = order[i];
      if (!id || state.o.indexOf(id) !== -1) continue;
      if (s && s.o.indexOf(id) !== -1) continue;
      if (!s) s = clone(state);
      s.o.push(id);
      if (typeof s.tot[id] !== "number") s.tot[id] = 0;
      if (typeof s.sv[id] !== "number") s.sv[id] = 0;
      if (typeof s.rb[id] !== "number") s.rb[id] = 0;
      added.push(id);
    }
    if (!s) return state;
    event(s, { k: "back", p: added[0], n: added.length }, now);
    return s;
  }

  /* ---------- the wheel drawing (SVG string) ---------- */

  function pt(r, deg) {
    var a = (deg - 90) * Math.PI / 180;
    return (r * Math.cos(a)).toFixed(2) + " " + (r * Math.sin(a)).toFixed(2);
  }

  function label(w) {
    if (w.t === "cash") return String(w.v);
    return SPECIAL[w.t].label;
  }

  function jewelOf(w, i) {
    if (w.t === "cash" && w.v === 1000) return TOP_JEWEL;
    if (w.t === "cash") return CASH_JEWEL[i % CASH_JEWEL.length];
    return SPECIAL_JEWEL[w.t] || { a: fill(w, i), b: fill(w, i), ink: ink(w, i) };
  }

  function fill(w, i) {
    if (w.t === "cash" && w.v === 1000) return TOP_JEWEL.b;
    if (w.t === "cash") return CASH_COLORS[i % CASH_COLORS.length];
    return SPECIAL[w.t].fill;
  }

  function ink(w, i) {
    if (w.t === "cash") return jewelOf(w, i).ink;
    return SPECIAL[w.t].ink;
  }

  function gid(opts, name) {
    var prefix = (opts && opts.id) ? String(opts.id).replace(/[^A-Za-z0-9_-]/g, "") : "wlw";
    if (!prefix) prefix = "wlw";
    return prefix + "-" + name;
  }

  /* opts.id: id on the rotating <g>. The pointer sits at the top. */
  function wheelSvg(opts) {
    opts = opts || {};
    var defs = "<defs>";
    var body = "";
    var i, w, a0, a1, text, size, weight, jewel, id, mid;
    defs += '<linearGradient id="' + gid(opts, "brass") + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#f6e2a2"/><stop offset="0.45" stop-color="#c9a24a"/>' +
      '<stop offset="1" stop-color="#7a5a1c"/></linearGradient>';
    defs += '<radialGradient id="' + gid(opts, "hub") + '" cx="38%" cy="32%" r="70%">' +
      '<stop offset="0" stop-color="#3a2a12"/><stop offset="0.55" stop-color="#1a1208"/>' +
      '<stop offset="1" stop-color="#0a0804"/></radialGradient>';
    defs += '<linearGradient id="' + gid(opts, "gloss") + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/>' +
      '<stop offset="0.45" stop-color="#ffffff" stop-opacity="0"/>' +
      '<stop offset="1" stop-color="#000000" stop-opacity="0.22"/></linearGradient>';
    for (i = 0; i < WEDGES.length; i++) {
      w = WEDGES[i];
      jewel = jewelOf(w, i);
      id = gid(opts, "w" + i);
      defs += '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="' + jewel.a + '"/><stop offset="1" stop-color="' + jewel.b + '"/></linearGradient>';
    }
    defs += "</defs>";
    for (i = 0; i < WEDGES.length; i++) {
      w = WEDGES[i];
      jewel = jewelOf(w, i);
      a0 = i * STEP - STEP / 2;
      a1 = i * STEP + STEP / 2;
      body += '<path d="M0 0L' + pt(100, a0) + "A100 100 0 0 1 " + pt(100, a1) + 'Z" fill="url(#' + gid(opts, "w" + i) +
        ')" stroke="#f3e2a8" stroke-width="0.7"/>';
      text = label(w);
      size = text.length > 6 ? (text.length > 9 ? 6.8 : 7.8) : 12;
      weight = w.t === "cash" ? 900 : 800;
      if (w.t !== "cash" && w.t !== "bankrupt" && w.t !== "lose") {
        mid = pt(30, i * STEP).split(" ");
        body += '<circle cx="' + mid[0] + '" cy="' + mid[1] + '" r="3.2" fill="' + jewel.ink + '" opacity="0.9"/>';
      }
      body += '<text transform="rotate(' + (i * STEP - 90) + ')" x="95" y="0" dy="0.36em" text-anchor="end" font-size="' + size +
        '" font-weight="' + weight + '" letter-spacing="0.3" fill="' + jewel.ink +
        '" font-family="Avenir Next, Helvetica Neue, Segoe UI, Roboto, Arial, sans-serif">' + text + "</text>";
    }
    var pegs = "";
    for (var k = 0; k < WEDGES.length; k++) {
      var pp = pt(103.2, k * STEP + STEP / 2).split(" ");
      pegs += '<circle cx="' + pp[0] + '" cy="' + pp[1] + '" r="2.15" fill="#f4e2a4" stroke="#7a5a1c" stroke-width="0.45"/>';
      pegs += '<circle cx="' + (Number(pp[0]) - 0.45).toFixed(2) + '" cy="' + (Number(pp[1]) - 0.45).toFixed(2) + '" r="0.7" fill="#fff8dc"/>';
    }
    var rot = typeof opts.rot === "number" ? opts.rot : 0;
    var disc = defs +
      '<circle r="109.5" fill="url(#' + gid(opts, "brass") + ')"/>' +
      '<circle r="105.2" fill="#1a1208"/>' +
      body + pegs +
      '<circle r="100" fill="url(#' + gid(opts, "gloss") + ')" pointer-events="none"/>';
    if (opts.layer === "disc") {
      return '<svg class="wl-wheel-svg" viewBox="-112 -112 224 224" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">' + disc + "</svg>";
    }
    return '<svg class="wl-wheel" viewBox="-114 -122 228 236" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">' +
      '<g' + (opts.id ? ' id="' + opts.id + '"' : "") + ' transform="rotate(' + rot + ')">' + disc + "</g>" +
      '<circle r="18.5" fill="url(#' + gid(opts, "hub") + ')" stroke="#e8b923" stroke-width="2.6"/>' +
      '<circle r="14.2" fill="none" stroke="#f6e2a2" stroke-width="0.7" opacity="0.7"/>' +
      '<text x="0" y="0" dy="0.36em" text-anchor="middle" font-size="8" font-weight="900" fill="#ffe9a8" font-family="Avenir Next, Helvetica Neue, Segoe UI, Roboto, Arial, sans-serif">SPIN</text>' +
      '<path d="M-10 -120L10 -120L0 -96Z" fill="#c81e2a" stroke="#f6e2a2" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M-4.2 -118.2L4.2 -118.2L0 -104Z" fill="#f6e2a2"/>' +
      "</svg>";
  }

  function wedgeName(w) {
    if (!w) return "";
    if (w.t === "cash") return w.v + "";
    return SPECIAL[w.t].name;
  }

  /* Ease out: fast start, long slow stop. */
  function spinMs(state) {
    var d = state && state.sd;
    return d > 0 ? d : SPIN_MS;
  }

  function spinAngle(state, now) {
    if (!state) return 0;
    if (state.ph !== "spun" || !state.at) return state.rot || 0;
    var t = 1 - (state.at - now) / spinMs(state);
    if (t >= 1) return state.rot;
    if (t <= 0) return state.rf || 0;
    var e = 1 - Math.pow(1 - t, 3);
    return (state.rf || 0) + ((state.rot || 0) - (state.rf || 0)) * e;
  }

  function escTile(ch) {
    return String(ch).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /* 4 rows × 14 cells (12/14/14/12 playable). Same markup on the TV and phones. */
  function boardRows(state, opts) {
    opts = opts || {};
    var cls = opts.tile || "wl-tile";
    var grid = layout(puzzleOf(state).answer);
    var rev = state && state.rev || "";
    var all = !!(state && (state.ph === "solved" || state.ph === "over" || state.ph === "tosswon"));
    var before = opts.before;
    var delay = 0;
    var html = "";
    var r, c, cell, letter, open, fresh, style, usedRows, u;
    var positional = !!(state && state.ph === "toss" && state.tk === 3);
    var positions = positional && state.tl || [];
    var pos = 0;
    usedRows = [];
    for (r = 0; r < 4; r++) {
      for (c = 0; c < 14; c++) {
        cell = grid[r] && grid[r][c];
        if (cell && cell !== "_") { usedRows.push(r); break; }
      }
    }
    if (!usedRows.length) usedRows = [1];
    for (u = 0; u < usedRows.length; u++) {
      r = usedRows[u];
      html += '<div class="wl-row">';
      for (c = 0; c < 14; c++) {
        cell = grid[r] && c < grid[r].length ? grid[r][c] : "";
        if (cell === "") { html += '<span class="' + cls + ' is-dead"></span>'; continue; }
        if (cell === "_") { html += '<span class="' + cls + '"></span>'; continue; }
        letter = isLetter(cell);
        var here = pos++;
        open = !letter || rev.indexOf(cell) !== -1 || all || (positional && positions.indexOf(here) !== -1);
        if (!open) { html +=  '<span class="' + cls + ' is-on"></span>'; continue; }
        fresh = !!(opts.flip && letter && before != null && before.indexOf(cell) === -1 && (rev.indexOf(cell) !== -1 || all));
        if (positional) fresh = !!(opts.flip && letter && here === positions[positions.length - 1]);
        style = fresh ? ' style="-webkit-animation-delay:' + delay + "s;animation-delay:" + delay + 's"' : "";
        if (fresh) delay = Math.min(delay + 0.12, 1.2);
        html += '<span class="' + cls + " is-on is-show" + (fresh ? " is-new" : "") + '"' + style + ">" + (open ? escTile(cell) : "") + "</span>";
      }
      html += "</div>";
    }
    return html;
  }

  function copyWheel(w) {
    var out = {}, k;
    for (k in w) if (Object.prototype.hasOwnProperty.call(w, k)) out[k] = w[k];
    return out;
  }

  function tossInputKind(move) {
    if (!move) return "";
    /* The existing database rules allow these two moves without changes.
       A solve input with no answer is the opening buzz. */
    if (move.k === "buzz") return "buzz";
    if (move.k === "solve") return letters(move.v) ? "solve" : "buzz";
    return "";
  }
  function buzzToss(state, wheel, now) {
    if (!state || !wheel || !wheel.in) return null;
    var a = typeof wheel.a === "number" ? wheel.a : 0;
    var o = state.o || [], i, pid, move, kind, res;
    if (state.tb) {
      pid = state.tb;
      move = wheel.in[pid];
      if (move && move.a === a && tossInputKind(move) === "solve") {
        res = act(state, pid, "solve", move.v, now);
        if (res.ok) return res.state;
      }
      return null;
    }
    /* If several buzzes reach the same transaction, all devices choose the
       same one. The Firebase transaction commits only one winner. */
    var start = o.length ? (state.tl || []).length % o.length : 0;
    for (i = 0; i < o.length; i++) {
      pid = o[(start + i) % o.length];
      move = wheel.in[pid];
      if (!move || move.a !== a || tossInputKind(move) !== "buzz") continue;
      res = act(state, pid, "buzz", "", now);
      if (res.ok) return res.state;
    }
    return null;
  }
  function tossDepartures(state, opts, now) {
    if (!opts || !opts.seated) return state;
    var i, pid, s = state;
    var list = (state.o || []).slice();
    for (i = 0; i < list.length && s.ph === "toss"; i++) {
      pid = list[i];
      if (opts.seated.indexOf(pid) !== -1 || tossIsOut(s, pid)) continue;
      if (s === state) s = clone(state);
      s = tossFail(s, pid, now, "tleave");
    }
    return s;
  }
  function maybeSpeed(state, now) {
    if (!state || state.spd || !twist(state, "speed")) return state;
    if (state.ph !== "turn" && state.ph !== "letter") return state;
    if (typeof state.rs !== "number" || now - state.rs < SPEED_MS) return state;
    var s = clone(state);
    s.spd = 1;
    if (s.ph === "letter") s.ph = "turn";
    if (s.pay != null) delete s.pay;
    event(s, { k: "speed" }, now);
    armTurn(s, now);
    return s;
  }

  /* Apply one due host-side step to rooms/{code}/wheel. Safe for a transaction
     on the TV or any phone: land a finished spin, apply the current player's
     input, start a pending game, or advance after a solve. */
  function tick(wheel, now, opts) {
    opts = opts || {};
    if (!wheel) return { changed: false, wheel: wheel };
    var order = opts.order || [];
    var rng = opts.rng || Math.random;
    var stage = wheel.stage || "lobby";
    var out, state, res, turn, move, a, feel, v, prev;
    if ((stage === "lobby" || stage === "over") && typeof wheel.start === "number" && wheel.start > now - 60000) {
      if (!order.length) return { changed: false, wheel: wheel };
      var opt = optionsOf(wheel);
      var choose = (window.WheelEngine && window.WheelEngine.pickPuzzles) || pickPuzzles;
      state = newGame(order, choose(opt.n, opts.avoid, rng, opt.pack), now, opt.timer, opt);
      out = copyWheel(wheel);
      out.stage = "play";
      out.s = JSON.stringify(state);
      out.a = (typeof wheel.a === "number" ? wheel.a : 0) + 1;
      out.start = null;
      out.in = null;
      if (out.hb !== undefined) delete out.hb;
      return { changed: true, wheel: out };
    }
    if (stage !== "play" || !wheel.s) return { changed: false, wheel: wheel };
    try { state = JSON.parse(wheel.s); } catch (e) { return { changed: false, wheel: wheel }; }
    if (state && state.opt === 1) return { changed: false, wheel: wheel };
    if (state.ph === "spun") {
      if (now < state.at) return { changed: false, wheel: wheel };
      state = land(state, now, rng);
    } else if (state.ph === "solved") {
      if (!state.nx || now < state.nx) return { changed: false, wheel: wheel };
      state = nextRound(state, now, order);
    } else if (state.ph === "toss") {
      var migrated = state.tk !== 3;
      state = readyToss(state, now);
      prev = tossDepartures(state, opts, now);
      if (prev !== state) state = prev;
      else if (typeof wheel.drop === "string" && (opts.drop === wheel.drop || opts.canDrop) && dropPlayer(state, wheel.drop, now) !== state) {
        state = dropPlayer(state, wheel.drop, now);
      } else if (tossAllOut(state)) state = endToss(clone(state), now, true);
      else {
        prev = state.tb && state.tu && now >= state.tu ? null : buzzToss(state, wheel, now);
        if (prev) state = prev;
        else if (!state.tu || now >= state.tu) {
          if (state.tb && !state.tu) {
            state = clone(state);
            state.tu = now + TOSS_ANSWER_MS;
          } else state = revealToss(state, now);
        } else if (!migrated) {
          /* Discard inputs that lost a race so phones do not keep retrying them. */
          if (!wheel.in || !Object.keys(wheel.in).length) return { changed: false, wheel: wheel };
          out = copyWheel(wheel);
          out.in = null;
          if (out.hb !== undefined) delete out.hb;
          return { changed: true, wheel: out };
        }
      }
    } else if (state.ph === "tosswon") {
      if (state.tu && now < state.tu) return { changed: false, wheel: wheel };
      state = finishTossWin(state, now);
    } else if (state.ph === "bonus") {
      turn = current(state);
      a = typeof wheel.a === "number" ? wheel.a : 0;
      move = turn && wheel.in ? wheel.in[turn] : null;
      if (move && move.a === a && move.k === "solve") {
        res = act(state, turn, "solve", move.v, now, rng);
        if (!res.ok) return { changed: false, wheel: wheel };
        state = res.state;
      } else if (state.td && now >= state.td) state = endBonus(state, now, turn);
      else return { changed: false, wheel: wheel };
    } else {
      prev = maybeSpeed(state, now);
      if (prev !== state) state = prev;
      else {
      turn = current(state);
      a = typeof wheel.a === "number" ? wheel.a : 0;
      move = turn && wheel.in ? wheel.in[turn] : null;
      if (move && move.a === a && typeof move.k === "string") {
        if (move.k === "spin") {
          if (typeof move.vel === "number") {
            v = { vel: move.vel, from: move.from };
            if (move.d === 1 || move.d === -1) v.d = move.d;
            if (typeof move.w === "number") v.w = move.w;
            else if (typeof opts.wedge === "number") v.w = opts.wedge;
          } else {
            feel = spinFeel(move.p);
            v = { p: move.p, turns: feel.turns * (move.d === -1 ? -1 : 1), ms: feel.ms };
            if (typeof move.w === "number") v.w = move.w;
            else if (typeof opts.wedge === "number") v.w = opts.wedge;
          }
        } else v = move.v;
        res = act(state, turn, move.k, v, now, rng);
        if (!res.ok) return { changed: false, wheel: wheel };
        state = res.state;
      } else if ((prev = passAbsent(state, now, opts)) !== state) {
        state = prev;
      } else if (typeof wheel.drop === "string" && (opts.drop === wheel.drop || opts.canDrop)) {
        prev = state;
        state = dropPlayer(state, wheel.drop, now);
        if (state === prev) return { changed: false, wheel: wheel };
      } else if (timerOn(state) && (state.ph === "turn" || state.ph === "letter") && typeof state.td === "number" && state.td && now >= state.td) {
        prev = state;
        state = expireTurn(state, now);
        if (state === prev) return { changed: false, wheel: wheel };
      } else {
        prev = seatMissing(state, order, now);
        if (prev === state) return { changed: false, wheel: wheel };
        state = prev;
      }
      }
    }
    out = copyWheel(wheel);
    out.s = JSON.stringify(state);
    out.a = (typeof wheel.a === "number" ? wheel.a : 0) + 1;
    out.in = null;
    if (out.drop !== undefined) delete out.drop;
    if (state.ph === "over") out.stage = "over";
    /* Do not rewrite hb: its rule requires a fresh server timestamp. */
    if (out.hb !== undefined) delete out.hb;
    return { changed: true, wheel: out };
  }


  function money(n) {
    var v = Math.round(Math.abs(n || 0));
    var out = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (n < 0 ? "-$" : "$") + out;
  }

  /* Two lines for a letter that is not in the puzzle. Same words on the TV and the phone. */
  function missCallout(letter) {
    var L = String(letter || "").toUpperCase().replace(/[^A-Z]/g, "").charAt(0);
    if (!L) return { title: "Not in the puzzle", sub: "Next player!" };
    return { title: "No " + L + "'s", sub: "No " + L + " in the puzzle \u2014 next player!" };
  }

  /* One line for the TV banner and the phones. name(pid) gives a name.
     tone: "good" | "bad" | "mis" | "" */
  function describe(e, name) {
    if (!e || !e.k) return { text: "", tone: "" };
    var who = e.p ? name(e.p) : "";
    var to = e.to ? name(e.to) : "";
    var L = e.l || "";
    switch (e.k) {
      case "start": return { text: "Let's spin! " + who, tone: "" };
      case "spin": return { text: who + " spins\u2026", tone: "" };
      case "cash": return { text: who + " landed on " + money(e.amt) + ". Pick a consonant.", tone: "" };
      case "hit": return { text: (e.n === 1 ? "There's one " + L : "There are " + e.n + " " + L + "'s") + ". +" + money(e.amt) + " for " + who, tone: "good" };
      case "miss": return { text: missCallout(L).sub, tone: "bad" };
      case "vowel": return { text: who + " bought " + (e.n === 1 ? "one " : e.n + " ") + L + (e.n === 1 ? "" : "'s") + ".", tone: "good" };
      case "vmiss": return { text: missCallout(L).sub, tone: "bad" };
      case "bankrupt": return { text: "BANKRUPT! " + who + (e.amt ? " loses " + money(e.amt) + "." : " had nothing to lose."), tone: "bad" };
      case "lose": return { text: "Lose a Turn! Sorry, " + who + ".", tone: "bad" };
      case "swap": return { text: to ? "Swap Meet! " + who + " swaps money with " + to + "." : "Swap Meet! Nobody to swap with.", tone: "mis" };
      case "gift": return { text: e.amt ? "Gift. " + who + " hands " + money(e.amt) + " to " + to + ", who has the least this round." : "Gift. " + who + " had nothing to hand over.", tone: "mis" };
      case "spoil": return { text: L ? "Spoiler. A free " + L + " shows for everyone." : "Spoiler. Nothing left to show.", tone: "mis" };
      case "free": return { text: "Free Spin. " + who + " saves it for a miss or a Bankrupt.", tone: "good" };
      case "save": return { text: "Free Spin used. " + who + " stays in.", tone: "good" };
      case "mystery": return { text: e.good ? "Mystery. " + who + " got " + money(e.amt) + ". Pick a consonant." : "Mystery. " + who + " loses half, " + money(e.amt) + ".", tone: e.good ? "good" : "bad" };
      case "toss": return { text: "Toss-Up. " + TOSS_RULE, tone: "" };
      case "tbuzz": return { text: who + " got the toss-up. +" + money(e.amt) + " and first spin.", tone: "good" };
      case "tbuzzin": return { text: who + " buzzed in", tone: "" };
      case "ttime": return { text: who + " ran out of time and is out of this Toss-Up.", tone: "" };
      case "tleave": return { text: who + " left and is out of this Toss-Up.", tone: "" };
      case "tmiss": return { text: "Not it, " + who + ". You're out of this toss-up.", tone: "" };
      case "tossend": return { text: e.all ? "Nobody got the Toss-Up. A new puzzle is next." : "All tiles are turned over. Nobody wins money.", tone: "" };
      case "tnew": return { text: "New puzzle! " + who + ", you spin first.", tone: "good" };
      case "speed": return { text: "Speed round. Every consonant pays " + money(SPEED_PAY) + ". No wheel.", tone: "" };
      case "bonus": return { text: who + " plays the bonus puzzle. 10 seconds.", tone: "good" };
      case "bgood": return { text: who + " solved the bonus. +" + money(e.amt), tone: "good" };
      case "bmiss": return { text: "No bonus this time.", tone: "" };
      case "wrong": return { text: "Not the answer, " + who + ". Next player.", tone: "" };
      case "solve": return { text: who + " solved it! +" + money(e.amt), tone: "good" };
      case "round": return { text: e.dbl ? "Double round. Cash pays double." : "Round " + e.r + ". New puzzle!", tone: "" };
      case "time": return { text: "Time's up, " + who + ". Next player.", tone: "" };
      case "away": return { text: who + " stepped away. Next player.", tone: "" };
      case "back": return { text: e.n > 1 ? "Players are back in." : who + " is back.", tone: "" };
      case "skip": return { text: "The host skipped " + who + "'s turn.", tone: "" };
      case "newpz": return { text: "New puzzle!", tone: "" };
      case "drop": return { text: who + " left the game.", tone: "" };
      case "over": return { text: "That's the game.", tone: "good" };
    }
    return { text: "", tone: "" };
  }

  window.WheelEngine = {
    AVATARS: AVATARS, VOWELS: VOWELS, CONSONANTS: CONSONANTS, WEDGES: WEDGES, SPECIAL: SPECIAL, MISFORTUNE: MISFORTUNE,
    PACKS: PACKS, ROUND_CHOICES: ROUND_CHOICES, TIMER_CHOICES: TIMER_CHOICES,
    SPIN_MS: SPIN_MS, VOWEL_COST: VOWEL_COST, MIN_SOLVE: MIN_SOLVE, GIFT: GIFT, NEXT_MS: NEXT_MS, STEP: STEP,
    TOSS_BONUS: TOSS_BONUS, TOSS_HOLD_MS: TOSS_HOLD_MS, TOSS_MS: TOSS_MS, TOSS_ANSWER_MS: TOSS_ANSWER_MS, tossIsOut: tossIsOut, tossDepartures: tossDepartures, TOSS_WIN_MS: TOSS_WIN_MS, TOSS_RULE: TOSS_RULE, tossHold: tossHold, finishTossWin: finishTossWin, BONUS_PAY: BONUS_PAY, SPEED_PAY: SPEED_PAY, SPEED_MS: SPEED_MS,
    DEFAULT_TURN_SEC: DEFAULT_TURN_SEC, SOLVE_HOLD_MS: SOLVE_HOLD_MS, turnSec: turnSec, timerOn: timerOn, armTurn: armTurn, turnLeft: turnLeft, turnFrac: turnFrac, expireTurn: expireTurn, holdSolve: holdSolve, releaseSolve: releaseSolve,
    isLetter: isLetter, isVowel: isVowel, isConsonant: isConsonant, letters: letters, count: count,
    hidden: hidden, allShown: allShown, layout: layout, boardFits: boardFits, puzzleOf: puzzleOf, current: current,
    packId: packId, roundCount: roundCount, timerChoice: timerChoice, normalizeOpt: normalizeOpt, optionsOf: optionsOf, settingsLine: settingsLine, inPack: inPack,
    pickPuzzles: pickPuzzles, newGame: newGame, nextRound: nextRound, winners: winners, why: why,
    act: act, land: land, revealToss: revealToss, skipTurn: skipTurn, expireTurn: expireTurn, newPuzzle: newPuzzle, dropPlayer: dropPlayer, passAbsent: passAbsent, seatMissing: seatMissing, pass: pass,
    targetRot: targetRot, coastFromVel: coastFromVel, wedgeAt: wedgeAt, pegIndex: pegIndex, wheelSvg: wheelSvg, wedgeName: wedgeName, spinAngle: spinAngle,
    spinMs: spinMs, spinFeel: spinFeel, boardRows: boardRows, tick: tick, clamp: clamp,
    money: money, roundCash: roundCash, letterPay: letterPay, describe: describe, missCallout: missCallout, MISS_HOLD: 2000
  };
})();

/* Letter hit and miss tones for the TV and the phone. ES5, no sound files.
   Mute follows the TV Sound button (WheelSound) and the phone Quiet setting
   (HubSound). Audio starts on a tap so the guess that follows can be heard. */
(function () {
  "use strict";
  var ctx = null;
  var unlocked = false;
  var resumeP = null;

  function AC() {
    return window.AudioContext || window.webkitAudioContext;
  }

  function soundOff() {
    var ws, gs, hub;
    try {
      ws = window.WheelSound;
      if (ws && typeof ws.muted === "function" && ws.muted()) return true;
      gs = window.GnSound;
      if (gs && gs !== ws && typeof gs.muted === "function" && gs.muted()) return true;
      hub = window.HubSound;
      if (hub && typeof hub.quiet === "function" && hub.quiet()) return true;
    } catch (e) {}
    return false;
  }

  function context() {
    var C = AC();
    if (!C) return null;
    if (!ctx) {
      try { ctx = new C(); } catch (e) { ctx = null; return null; }
    }
    return ctx;
  }

  function unlock() {
    var c, b, s, p;
    c = context();
    if (!c) return false;
    unlocked = true;
    if (c.state === "suspended" && c.resume) {
      try {
        p = c.resume();
        resumeP = p;
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }
    try {
      b = c.createBuffer(1, 1, 22050);
      s = c.createBufferSource();
      s.buffer = b;
      s.connect(c.destination);
      if (s.start) s.start(0);
      else if (s.noteOn) s.noteOn(0);
    } catch (e2) {}
    return true;
  }

  function tone(c, type, freq, at, dur, vol, slide) {
    var osc, amp, start, len, gain;
    if (!c) return;
    try {
      osc = c.createOscillator();
      amp = c.createGain();
    } catch (e) { return; }
    start = c.currentTime + (at || 0);
    len = dur || 0.12;
    gain = vol || 0.16;
    osc.type = type || "square";
    osc.frequency.setValueAtTime(freq, start);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), start + len);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + len);
    osc.connect(amp);
    amp.connect(c.destination);
    try {
      if (osc.start) { osc.start(start); osc.stop(start + len + 0.02); }
      else { osc.noteOn(start); osc.noteOff(start + len + 0.02); }
    } catch (e2) {}
  }

  /* Classic two-beat wrong-letter buzzer: ehh, ehh. */
  function buzz(c) {
    tone(c, "sawtooth", 196, 0, 0.16, 0.34, 120);
    tone(c, "square", 98, 0.012, 0.14, 0.12);
    tone(c, "sawtooth", 174, 0.28, 0.2, 0.36, 90);
    tone(c, "square", 87, 0.292, 0.18, 0.13);
  }

  /* Short rising ding, the opposite of the buzzer. */
  function chime(c, n) {
    var i, count;
    count = n > 1 ? n : 1;
    if (count > 4) count = 4;
    for (i = 0; i < count; i++) {
      tone(c, "sine", 880, i * 0.12, 0.09, 0.2);
      tone(c, "sine", 1320, i * 0.12 + 0.045, 0.12, 0.16);
      tone(c, "triangle", 1760, i * 0.12 + 0.07, 0.1, 0.06);
    }
  }

  function run(fn) {
    var c, p;
    if (soundOff() || !unlocked) return false;
    c = context();
    if (!c) return false;
    if (c.state === "running") { fn(c); return true; }
    if (c.resume) {
      try {
        p = resumeP || c.resume();
        resumeP = p;
        if (p && p.then) {
          p.then(function () {
            if (!soundOff() && c.state === "running") fn(c);
          }).catch(function () {});
          return true;
        }
      } catch (e) {}
    }
    return false;
  }

  function event(e) {
    var k;
    if (!e || !e.k) return false;
    k = e.k;
    if (k === "miss" || k === "vmiss" || k === "tmiss") return run(buzz);
    if (k === "bankrupt") return run(function (c) {
      tone(c, "sawtooth", 110, 0, 0.45, 0.4, 55);
      tone(c, "square", 55, 0.02, 0.4, 0.16);
    });
    if (k === "hit" || k === "vowel") return run(function (c) { chime(c, e.big ? 3 : (e.n || 1)); });
    if (k === "solve" || k === "tbuzz" || k === "bgood") return run(function (c) { chime(c, 3); });
    if (k === "mystery") return run(function (c) { if (e.good) chime(c, 2); else buzz(c); });
    if (k === "free" || k === "save") return run(function (c) { chime(c, 1); });
    return false;
  }

  function bind() {
    function once() { unlock(); }
    document.addEventListener("pointerdown", once, true);
    document.addEventListener("touchstart", once, true);
    document.addEventListener("click", once, true);
    document.addEventListener("keydown", once, true);
  }

  if (typeof document !== "undefined" && document && document.addEventListener) bind();

  window.WheelTone = {
    unlock: unlock,
    event: event,
    muted: soundOff,
    ready: function () { return unlocked; }
  };
})();

/* Miss buzz for the guesser's phone. Never throws, and never calls vibrate
   on iOS, where the call can log a console error. */
(function () {
  "use strict";
  function ios() {
    var ua, plat, touches;
    try {
      ua = String(navigator.userAgent || "");
      plat = String(navigator.platform || "");
      touches = navigator.maxTouchPoints || 0;
    } catch (e) { return true; }
    if (/iP(hone|ad|od)/.test(ua)) return true;
    if (plat === "MacIntel" && touches > 1) return true;
    return false;
  }

  function miss() {
    var vibe;
    try {
      if (typeof navigator === "undefined" || !navigator) return false;
      if (ios()) return false;
      if (window.GnLife && window.GnLife.vibe) return !!window.GnLife.vibe([36, 50, 64]);
      vibe = navigator.vibrate;
      if (typeof vibe !== "function") return false;
      vibe.call(navigator, [36, 50, 64]);
      return true;
    } catch (e) {
      return false;
    }
  }

  window.WheelVibe = { miss: miss };
})();
