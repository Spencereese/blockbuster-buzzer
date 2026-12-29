#!/usr/bin/env node
/* Wild Halls balance lab.
   Drives the real catch-and-gym engine (companions/halls/engine.js) with
   seeded player bots. One command reruns the full grid:

     node tools/halls-balance-sim.js
     node tools/halls-balance-sim.js --runs 40 --seed 1 --json /tmp/halls-balance.json
     node tools/halls-balance-sim.js --quick

   Party sizes 2..6, modes First Trail / Standard / Quick / Wild, and four
   strategy mixes: random, greedy, coop, mixed. See the comments on STRATS. */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.resolve(__dirname, "..");
var HALLS_DIR = path.join(ROOT, "companions", "halls");

var MODES = {
  first: { id: "first", name: "First Trail", cfg: { d: "standard", l: 6, m: "first" } },
  standard: { id: "standard", name: "Standard", cfg: { d: "standard", l: 6, m: "free" } },
  quick: { id: "quick", name: "Quick", cfg: { d: "standard", l: 4, m: "free" } },
  wild: { id: "wild", name: "Wild", cfg: { d: "wild", l: 6, m: "free" } }
};
var MODE_ORDER = ["first", "standard", "quick", "wild"];
var PARTY = [2, 3, 4, 5, 6];
var STRAT_ORDER = ["random", "greedy", "coop", "mixed"];

/* Player strategies
   random  Picks a living creature and a legal action at random. Catch throws
           land in a wide quality band. Map votes are random. This is the
           "nobody is trying very hard" table.
   greedy  Always fields the best type/power matchup, spends signature moves
           on the highest-damage option, heals a creature under 30% HP, and
           throws well. Ignores team moves unless the default strike happens
           to answer them.
   coop    Watches the telegraphed Next move. Guards or cheers when the
           keeper asks for a team answer, taps TEAM BURST when the meter is
           full, swaps onto a better type, sets up Elemental Combos, and
           uses Spirit Break / Spirit Cheer when KO'd.
   mixed   Seats rotate random / greedy / coop so a table is not all one
           skill. This is the headline mix for party-size fairness. */
var STRATS = {
  random: "Random living creature and a random legal action; loose throws.",
  greedy: "Best matchup, highest-damage signature, heal under 30% HP.",
  coop: "Team-move answers, combos, Team Burst, swaps, Spirit assists.",
  mixed: "Seats rotate random, greedy, and coop."
};

function loadEngine() {
  var ctx = { console: console, Math: Math, Date: Date, JSON: JSON };
  ctx.window = ctx;
  ctx.global = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(HALLS_DIR, "bestiary.js"), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(path.join(HALLS_DIR, "engine.js"), "utf8"), ctx);
  if (!ctx.WILD_HALLS || !ctx.WILD_HALLS_ENGINE) {
    throw new Error("Wild Halls engine failed to load");
  }
  return { W: ctx.WILD_HALLS, E: ctx.WILD_HALLS_ENGINE };
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function parseArgs(argv) {
  var out = { runs: 40, seed: 1, json: "", quick: false, modes: MODE_ORDER.slice(), strats: STRAT_ORDER.slice() };
  for (var i = 2; i < argv.length; i++) {
    var a = argv[i];
    if (a === "--quick") { out.quick = true; out.runs = 8; }
    else if (a === "--runs") out.runs = Math.max(1, parseInt(argv[++i], 10) || 40);
    else if (a === "--seed") out.seed = parseInt(argv[++i], 10) || 1;
    else if (a === "--json") out.json = argv[++i] || "";
    else if (a === "--mode") out.modes = String(argv[++i] || "").split(",").filter(Boolean);
    else if (a === "--strat") out.strats = String(argv[++i] || "").split(",").filter(Boolean);
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function emptyCreature() {
  return { seen: 0, caught: 0, fielded: 0, dmg: 0, ko: 0, runs: 0, wins: 0 };
}
function emptyGym() {
  return { fights: 0, wins: 0, turns: 0, kos: 0, combos: 0, bursts: 0, dmg: 0 };
}
function addGym(g, row) {
  g.fights++;
  if (row.won) g.wins++;
  g.turns += row.turns;
  g.kos += row.kos;
  g.combos += row.combos;
  g.bursts += row.bursts;
  g.dmg += row.dmg;
}

function livingSlots(team) {
  var out = [];
  var i;
  for (i = 0; i < (team || []).length; i++) if (team[i] && team[i].hp > 0 && !team[i].cap) out.push(i);
  return out;
}

function moveScore(kind) {
  if (kind === "blast" || kind === "sunflare") return 6;
  if (kind === "pierce" || kind === "eclipse") return 5;
  if (kind === "drain" || kind === "burn" || kind === "blight") return 4;
  if (kind === "soak" || kind === "lull" || kind === "snare") return 3;
  if (kind === "daze") return 2;
  if (kind === "mend" || kind === "rally" || kind === "shield") return 1;
  return 2;
}

function bestGreedyMove(W, c) {
  var moves = W.knownMoves ? W.knownMoves(c) : [];
  var best = 0, score = -1, i, sc;
  for (i = 0; i < moves.length; i++) {
    sc = moveScore(moves[i].kind);
    if (sc > score) { score = sc; best = i; }
  }
  return { i: best, kind: (moves[best] && moves[best].kind) || "strike", n: moves.length };
}

function comboMove(W, E, S, uid, c) {
  var moves = W.knownMoves ? W.knownMoves(c) : [];
  var info = W.creature(c.id);
  var typ = info ? info.typ : "";
  var i, preview;
  for (i = 0; i < moves.length; i++) {
    preview = E.comboPreview ? E.comboPreview(S, uid, typ, moves[i].kind) : "";
    if (preview) return { i: i, kind: moves[i].kind, combo: preview };
  }
  preview = E.comboPreview ? E.comboPreview(S, uid, typ, "strike") : "";
  if (preview) return { i: 0, kind: "strike", combo: preview, strike: true };
  return null;
}

function greedySlot(W, p, btyp) {
  var best = -1, bv = -1, i, c, info, v;
  for (i = 0; i < (p.team || []).length; i++) {
    c = p.team[i];
    if (!c || c.hp <= 0 || c.cap) continue;
    info = W.creature(c.id);
    v = (c.pw || 1) * (info && btyp ? W.typeMod(info.typ, btyp) : 1) + (c.hp / Math.max(1, c.mx)) * 0.45;
    if (v > bv) { bv = v; best = i; }
  }
  return best;
}

function seatStrat(mix, idx) {
  if (mix !== "mixed") return mix;
  return ["random", "greedy", "coop"][idx % 3];
}

function catchQuality(strat, rng) {
  if (strat === "random") return 38 + Math.floor(rng() * 50);
  if (strat === "greedy") return 70 + Math.floor(rng() * 26);
  return 76 + Math.floor(rng() * 22);
}

function voteMap(S, strat, rng) {
  var fl = S.map && S.map.fl ? S.map.fl[S.map.f] : null;
  var opts = (fl && fl.o) || [];
  var i, hurt = 0, total = 0, uid;
  if (!opts.length) return 0;
  if (strat === "random") return Math.floor(rng() * opts.length);
  Object.keys(S.P || {}).forEach(function (id) {
    (S.P[id].team || []).forEach(function (c) {
      total++;
      if (!c.hp || c.hp < c.mx * 0.55) hurt++;
    });
  });
  if (hurt >= Math.max(1, Math.ceil(total * 0.35))) {
    for (i = 0; i < opts.length; i++) if (opts[i].k === "camp" || opts[i].k === "grove") return i;
  }
  if (strat === "coop") {
    for (i = 0; i < opts.length; i++) if (opts[i].k === "relic") return i;
    for (i = 0; i < opts.length; i++) if (opts[i].k === "hunt" || opts[i].k === "sight") return i;
  }
  if (strat === "greedy") {
    for (i = 0; i < opts.length; i++) if (opts[i].k === "hunt" || opts[i].k === "patch") return i;
    for (i = 0; i < opts.length; i++) if (opts[i].k === "relic") return i;
    for (i = 0; i < opts.length; i++) if (opts[i].k === "ambush") return i;
  }
  for (i = 0; i < opts.length; i++) if (opts[i].k === "patch" || opts[i].k === "hunt") return i;
  for (i = 0; i < opts.length; i++) if (opts[i].k === "trader" || opts[i].k === "relic") return i;
  void uid;
  return 0;
}

function shopBuy(p, strat) {
  if (!p) return "";
  var hurt = (p.team || []).some(function (c) { return c.hp > 0 && c.hp < c.mx * 0.5; });
  var down = (p.team || []).some(function (c) { return c.hp <= 0; });
  if (strat === "random") return p.c >= 4 && hurt ? "tonic" : "";
  if (down && p.c >= 5) return "seed";
  if (hurt && p.c >= 4) return "tonic";
  if (p.c >= 3) return "snack";
  return "";
}

function teamNeed(it) {
  if (!it) return "";
  if (it.k === "crown") {
    if (it.step === 1) return "cheer";
    if (it.step === 2) return "guard";
    return "strike";
  }
  if (it.need) return it.act || "";
  return "";
}

function battleInput(W, E, S, uid, p, strat, rng, idx) {
  var live = livingSlots(p.team);
  var b = S.boss || {};
  var it = b.intent;
  var s, act, mv, payload, need, combo, info, leadTyp, slotTyp;
  if (!live.length) {
    if (strat === "coop") {
      act = (b.gd || 0) > 0 ? "sbreak" : "scheer";
      return { a: S.a, k: "act", v: act, s: "0", q: 72 };
    }
    return { a: S.a, k: "act", v: "spirit", s: "0", q: strat === "random" ? 30 + Math.floor(rng() * 60) : 70 };
  }
  if (strat === "random") {
    s = live[Math.floor(rng() * live.length)];
    act = ["strike", "sig", "guard", "cheer", "strike"][Math.floor(rng() * 5)];
    if (act === "sig" && (p.team[s].cd > 0 || (p.team[s].fx && p.team[s].fx.hush))) act = "strike";
    payload = { a: S.a, k: "act", v: act, s: String(s) };
    if (act === "sig") payload.q = Math.floor(rng() * Math.max(1, (W.knownMoves(p.team[s]) || []).length));
    return payload;
  }
  s = greedySlot(W, p, b.typ);
  if (s < 0) s = live[0];
  if (strat === "coop" && typeof p.lead === "number" && p.lead !== s && p.team[p.lead] && p.team[p.lead].hp > 0) {
    info = W.creature(p.team[s].id);
    leadTyp = W.creature(p.team[p.lead].id);
    slotTyp = info;
    if (leadTyp && slotTyp && W.typeMod(slotTyp.typ, b.typ) > W.typeMod(leadTyp.typ, b.typ)) {
      return { a: S.a, k: "act", v: "swap", s: String(s) };
    }
  }
  if (p.team[s].hp / Math.max(1, p.team[s].mx) < 0.3 && p.bag && p.bag.tonic > 0) {
    return { a: S.a, k: "act", v: "item", s: String(s), x: "tonic" };
  }
  var down = -1, di;
  for (di = 0; di < p.team.length; di++) if (p.team[di].hp <= 0 && !p.team[di].cap) { down = di; break; }
  if (down >= 0 && p.bag && p.bag.seed > 0 && strat !== "random") {
    return { a: S.a, k: "act", v: "item", s: String(down), x: "seed" };
  }
  need = teamNeed(it);
  if (strat === "coop" && need) {
    if (need === "guard") return { a: S.a, k: "act", v: "guard", s: String(s) };
    if (need === "cheer") return { a: S.a, k: "act", v: "cheer", s: String(s) };
  }
  if (strat === "coop" && (S.tb || 0) >= 100) {
    return { a: S.a, k: "act", v: "burst", s: String(s) };
  }
  if (strat === "coop" && it && (it.k === "charge" || it.k === "blast") && idx === 0) {
    return { a: S.a, k: "act", v: "guard", s: String(s) };
  }
  if (strat === "coop") {
    combo = comboMove(W, E, S, uid, p.team[s]);
    if (combo && !combo.strike && p.team[s].cd <= 0) {
      return { a: S.a, k: "act", v: "sig", s: String(s), q: combo.i };
    }
    if (combo && combo.strike) return { a: S.a, k: "act", v: "strike", s: String(s) };
  }
  mv = bestGreedyMove(W, p.team[s]);
  if (p.team[s].cd <= 0 && mv.n) {
    if (strat === "greedy" || moveScore(mv.kind) >= 3) {
      return { a: S.a, k: "act", v: "sig", s: String(s), q: mv.i };
    }
  }
  if (p.team[s].bl && !p.team[s].bu && strat === "coop") {
    return { a: S.a, k: "act", v: "bloom", s: String(s) };
  }
  return { a: S.a, k: "act", v: "strike", s: String(s) };
}

function makeInputs(W, E, S, players, mix, rng) {
  var inputs = {};
  var vote = voteMap(S, mix === "mixed" ? "coop" : mix, rng);
  players.forEach(function (pl, idx) {
    var strat = seatStrat(mix, idx);
    var p = S.P[pl.uid];
    if (S.stage === "catch") {
      var toss = { a: S.a, k: "toss", q: catchQuality(strat, rng) };
      if (strat !== "random" && p && p.bag) {
        if (p.bag.gilded > 0 && S.sight) toss.x = "gilded";
        else if (p.bag.berry > 0) toss.x = "berry";
      }
      inputs[pl.uid] = toss;
    } else if (S.stage === "map") {
      inputs[pl.uid] = { a: S.a, k: "vote", v: String(strat === "random" ? voteMap(S, "random", rng) : vote) };
    } else if (S.stage === "shop") {
      var buy = shopBuy(p, strat);
      if (buy) inputs[pl.uid] = { a: S.a, k: "buy", v: buy };
    } else if (S.stage === "event") {
      inputs[pl.uid] = { a: S.a, k: "vote", v: strat === "random" && rng() < 0.5 ? "1" : "0" };
    } else if (S.stage === "camp") {
      var q = strat === "random" ? 35 + Math.floor(rng() * 50) : 62 + Math.floor(rng() * 30);
      var item = "";
      if (strat !== "random" && p && p.c >= 4) item = "tonic";
      inputs[pl.uid] = { a: S.a, k: "vote", v: item, q: q };
    } else if (S.stage === "intro") {
      inputs[pl.uid] = { a: S.a, k: "vote", v: "ready" };
    } else if (S.stage === "battle") {
      inputs[pl.uid] = battleInput(W, E, S, pl.uid, p, strat, rng, idx);
    }
  });
  return inputs;
}

function snapshotKos(S) {
  var n = 0;
  Object.keys(S.P || {}).forEach(function (uid) {
    n += (S.P[uid].st && S.P[uid].st.ko) || 0;
  });
  return n;
}

function noteCreatures(S, bag, seenRun) {
  Object.keys(S.P || {}).forEach(function (uid) {
    (S.P[uid].team || []).forEach(function (c) {
      if (!c || !c.id) return;
      if (!bag[c.id]) bag[c.id] = emptyCreature();
      if (!seenRun[c.id]) {
        seenRun[c.id] = 1;
        bag[c.id].runs++;
      }
      bag[c.id].caught++;
    });
  });
}

function playRun(W, E, opt) {
  var n = opt.n;
  var seed = opt.seed >>> 0;
  var mix = opt.strat;
  var cfg = opt.cfg;
  var rng = mulberry32((seed ^ 0x9e3779b9 ^ (n * 2654435761)) >>> 0);
  var players = [];
  var i;
  for (i = 0; i < n; i++) players.push({ uid: "p" + i, name: "P" + (i + 1), joined: i, on: true });
  var now = 1000;
  var ctx = { now: now, players: players, inputs: {}, cfg: cfg, seed: seed, fast: true };
  var S = E.newRun(null, ctx);
  var guard = 0;
  var hall = null;
  var halls = [];
  var creatures = {};
  var seenRun = {};
  var fieldedTurn = {};
  var comboNames = {};
  var lastEcs = 0, lastTbs = 0, lastCombos = 0;
  W.CREATURES.forEach(function (c) { creatures[c.id] = emptyCreature(); });

  function markSeenWild() {
    var uid;
    if (S.wm) {
      Object.keys(S.wm).forEach(function (id) {
        var w = S.wm[id];
        if (w && w.id) {
          if (!creatures[w.id]) creatures[w.id] = emptyCreature();
          creatures[w.id].seen++;
        }
      });
    }
    if (S.sight && S.sight.id) {
      if (!creatures[S.sight.id]) creatures[S.sight.id] = emptyCreature();
      creatures[S.sight.id].seen++;
    }
    void uid;
  }

  while (S.stage !== "victory" && S.stage !== "defeat" && guard++ < 5000) {
    if (S.stage === "catch") markSeenWild();
    ctx.now = now;
    ctx.inputs = makeInputs(W, E, S, players, mix, rng);
    if (S.stage === "battle" && S.boss) {
      players.forEach(function (pl) {
        var inp = ctx.inputs[pl.uid];
        var p = S.P[pl.uid];
        var slot = inp ? parseInt(inp.s, 10) : p.lead;
        var c = p && p.team && p.team[slot];
        if (c && c.id) {
          if (!creatures[c.id]) creatures[c.id] = emptyCreature();
          creatures[c.id].fielded++;
          fieldedTurn[pl.uid] = c.id;
        }
      });
    }
    var next = E.tick(S, ctx);
    if (!next) {
      now = Math.max(now + 1, (S.endsAt || now) + 1);
      ctx.now = now;
      ctx.inputs = {};
      next = E.tick(S, ctx);
    }
    if (!next) {
      return { ok: false, why: "stuck", stage: S.stage, seed: seed, n: n, strat: mix, mode: opt.mode };
    }
    if (next.stage === "intro" && next.boss && (!hall || hall.n !== next.boss.n)) {
      hall = {
        n: next.boss.n,
        name: next.boss.name,
        hp: next.boss.mx,
        pw: next.boss.pw,
        turns0: next.turns || 0,
        kos0: snapshotKos(next),
        ecs0: next.ecs || 0,
        tbs0: next.tbs || 0,
        combos0: next.combos || 0,
        dmg0: 0
      };
    }
    if (S.stage === "clash" && S.clash) {
      (S.clash.hits || []).forEach(function (h) {
        if (!h || !h.u || !h.d || h.t && typeof h.t === "number") return;
        var id = fieldedTurn[h.u];
        if (id) {
          if (!creatures[id]) creatures[id] = emptyCreature();
          creatures[id].dmg += h.d;
        }
      });
      (S.clash.ec || []).forEach(function (ec) {
        var nm = (ec && ec.n) || "COMBO";
        comboNames[nm] = (comboNames[nm] || 0) + 1;
      });
      if (S.clash.duo) comboNames["DUO " + S.clash.duo] = (comboNames["DUO " + S.clash.duo] || 0) + 1;
      if (S.clash.tb) comboNames["TEAM BURST"] = (comboNames["TEAM BURST"] || 0) + 1;
    }
    if (hall && (next.stage === "hallwin" || next.stage === "defeat" || next.stage === "victory") && S.stage === "clash") {
      var won = next.stage !== "defeat" && (next.win || 0) > (S.win || 0);
      halls.push({
        n: hall.n,
        won: won,
        turns: (next.turns || 0) - hall.turns0,
        kos: snapshotKos(next) - hall.kos0,
        combos: (next.ecs || 0) - hall.ecs0,
        bursts: (next.tbs || 0) - hall.tbs0,
        dmg: 0,
        hp: hall.hp,
        pw: hall.pw
      });
      hall = next.stage === "hallwin" ? null : hall;
    }
    S = next;
    now += 8;
  }

  var wonRun = S.stage === "victory";
  noteCreatures(S, creatures, seenRun);
  Object.keys(seenRun).forEach(function (id) {
    if (wonRun) creatures[id].wins++;
  });
  Object.keys(S.P || {}).forEach(function (uid) {
    (S.P[uid].team || []).forEach(function (c) {
      if (c && c.hp <= 0 && creatures[c.id]) creatures[c.id].ko++;
    });
  });

  return {
    ok: S.stage === "victory" || S.stage === "defeat",
    stage: S.stage,
    win: wonRun,
    hallsCleared: S.win || 0,
    turns: S.turns || 0,
    kos: snapshotKos(S),
    combos: S.combos || 0,
    ecs: S.ecs || 0,
    tbs: S.tbs || sbsSafe(S),
    duos: S.duos || 0,
    halls: halls,
    creatures: creatures,
    comboNames: comboNames,
    seed: seed,
    n: n,
    strat: mix,
    mode: opt.mode,
    guard: guard
  };
}

function sbsSafe(S) { return S.tbs || 0; }

function pct(n, d) { return d ? n / d : 0; }
function r1(x) { return Math.round(x * 10) / 10; }
function r2(x) { return Math.round(x * 100) / 100; }
function pctStr(x) { return (x * 100).toFixed(1) + "%"; }

function summarize(rows, W) {
  var byParty = {}, byGym = {}, byCreature = {}, byMode = {}, byStrat = {}, combos = {};
  var totals = { runs: 0, wins: 0, turns: 0, kos: 0, ecs: 0, tbs: 0, stuck: 0 };
  PARTY.forEach(function (n) {
    byParty[n] = { runs: 0, wins: 0, turns: 0, kos: 0, ecs: 0, tbs: 0, halls: 0 };
  });
  MODE_ORDER.forEach(function (m) {
    byMode[m] = { runs: 0, wins: 0, turns: 0, kos: 0 };
  });
  STRAT_ORDER.forEach(function (s) {
    byStrat[s] = { runs: 0, wins: 0, turns: 0, kos: 0 };
  });
  (W.HALLS || []).forEach(function (h) {
    byGym[h.n] = { name: h.name, keeper: h.keeper, all: emptyGym(), byParty: {} };
    PARTY.forEach(function (n) { byGym[h.n].byParty[n] = emptyGym(); });
  });
  (W.CREATURES || []).forEach(function (c) {
    byCreature[c.id] = emptyCreature();
    byCreature[c.id].name = c.name;
    byCreature[c.id].typ = c.typ;
    byCreature[c.id].rarity = c.rarity;
    byCreature[c.id].from = c.from || "";
  });

  rows.forEach(function (row) {
    totals.runs++;
    if (!row.ok) totals.stuck++;
    if (row.win) totals.wins++;
    totals.turns += row.turns || 0;
    totals.kos += row.kos || 0;
    totals.ecs += row.ecs || 0;
    totals.tbs += row.tbs || 0;
    var p = byParty[row.n];
    if (p) {
      p.runs++;
      if (row.win) p.wins++;
      p.turns += row.turns || 0;
      p.kos += row.kos || 0;
      p.ecs += row.ecs || 0;
      p.tbs += row.tbs || 0;
      p.halls += row.hallsCleared || 0;
    }
    if (byMode[row.mode]) {
      byMode[row.mode].runs++;
      if (row.win) byMode[row.mode].wins++;
      byMode[row.mode].turns += row.turns || 0;
      byMode[row.mode].kos += row.kos || 0;
    }
    if (byStrat[row.strat]) {
      byStrat[row.strat].runs++;
      if (row.win) byStrat[row.strat].wins++;
      byStrat[row.strat].turns += row.turns || 0;
      byStrat[row.strat].kos += row.kos || 0;
    }
    (row.halls || []).forEach(function (h) {
      if (!byGym[h.n]) return;
      addGym(byGym[h.n].all, h);
      if (byGym[h.n].byParty[row.n]) addGym(byGym[h.n].byParty[row.n], h);
    });
    Object.keys(row.creatures || {}).forEach(function (id) {
      var src = row.creatures[id];
      if (!byCreature[id]) byCreature[id] = emptyCreature();
      byCreature[id].seen += src.seen;
      byCreature[id].caught += src.caught;
      byCreature[id].fielded += src.fielded;
      byCreature[id].dmg += src.dmg;
      byCreature[id].ko += src.ko;
      byCreature[id].runs += src.runs;
      byCreature[id].wins += src.wins;
    });
    Object.keys(row.comboNames || {}).forEach(function (nm) {
      combos[nm] = (combos[nm] || 0) + row.comboNames[nm];
    });
  });

  return { totals: totals, byParty: byParty, byGym: byGym, byCreature: byCreature, byMode: byMode, byStrat: byStrat, combos: combos };
}

function printReport(sum, W, args, ms) {
  var t = sum.totals;
  console.log("Wild Halls balance lab");
  console.log("runs " + t.runs + "  seed " + args.seed + "  per cell " + args.runs + "  " + ms + " ms");
  console.log("overall win " + pctStr(pct(t.wins, t.runs)) + "  avg turns " + r1(t.turns / Math.max(1, t.runs)) +
    "  avg KO " + r2(t.kos / Math.max(1, t.runs)) + "  avg elemental combos " + r2(t.ecs / Math.max(1, t.runs)) +
    "  avg Team Burst " + r2(t.tbs / Math.max(1, t.runs)));
  if (t.stuck) console.log("STUCK RUNS: " + t.stuck);
  console.log("");
  console.log("By mode");
  MODE_ORDER.forEach(function (m) {
    var r = sum.byMode[m];
    if (!r.runs) return;
    console.log("  " + MODES[m].name + "  win " + pctStr(pct(r.wins, r.runs)) + "  turns " + r1(r.turns / r.runs) + "  KO " + r2(r.kos / r.runs) + "  n=" + r.runs);
  });
  console.log("");
  console.log("By strategy");
  STRAT_ORDER.forEach(function (s) {
    var r = sum.byStrat[s];
    if (!r.runs) return;
    console.log("  " + s + "  win " + pctStr(pct(r.wins, r.runs)) + "  turns " + r1(r.turns / r.runs) + "  KO " + r2(r.kos / r.runs) + "  n=" + r.runs);
  });
  console.log("");
  console.log("By party size");
  PARTY.forEach(function (n) {
    var r = sum.byParty[n];
    if (!r.runs) return;
    console.log("  " + n + "p  win " + pctStr(pct(r.wins, r.runs)) + "  turns " + r1(r.turns / r.runs) +
      "  KO " + r2(r.kos / r.runs) + "  combos " + r2(r.ecs / r.runs) + "  halls " + r2(r.halls / r.runs));
  });
  console.log("");
  console.log("By gym (all party sizes)");
  Object.keys(sum.byGym).forEach(function (k) {
    var g = sum.byGym[k];
    var a = g.all;
    if (!a.fights) return;
    console.log("  Hall " + k + " " + g.name + "  clear " + pctStr(pct(a.wins, a.fights)) +
      "  turns " + r1(a.turns / a.fights) + "  KO " + r2(a.kos / a.fights) + "  combos " + r2(a.combos / a.fights) +
      "  fights " + a.fights);
    PARTY.forEach(function (n) {
      var p = g.byParty[n];
      if (!p.fights) return;
      console.log("    " + n + "p  clear " + pctStr(pct(p.wins, p.fights)) + "  turns " + r1(p.turns / p.fights) + "  KO " + r2(p.kos / p.fights));
    });
  });
  console.log("");
  console.log("Combos");
  Object.keys(sum.combos).sort(function (a, b) { return sum.combos[b] - sum.combos[a]; }).forEach(function (nm) {
    console.log("  " + nm + "  " + sum.combos[nm]);
  });
  console.log("");
  console.log("Creatures (fielded, dmg/field, KO, run win when on a team)");
  var list = Object.keys(sum.byCreature).map(function (id) {
    var c = sum.byCreature[id];
    c.id = id;
    c.dpf = c.fielded ? c.dmg / c.fielded : 0;
    c.wr = c.runs ? c.wins / c.runs : 0;
    return c;
  }).sort(function (a, b) { return b.fielded - a.fielded; });
  list.forEach(function (c) {
    if (!c.seen && !c.caught && !c.fielded && !c.runs) return;
    console.log("  " + c.id + "  " + (c.name || "") + "  seen " + c.seen + "  teams " + c.runs +
      "  field " + c.fielded + "  dmg/f " + r2(c.dpf) + "  KO " + c.ko + "  win " + pctStr(c.wr));
  });
}

function runGrid(args) {
  var loaded = loadEngine();
  var W = loaded.W, E = loaded.E;
  var rows = [];
  var t0 = Date.now();
  var mi, pi, si, ri, mode, n, strat, seed, row;
  for (mi = 0; mi < args.modes.length; mi++) {
    mode = MODES[args.modes[mi]];
    if (!mode) throw new Error("unknown mode " + args.modes[mi]);
    for (pi = 0; pi < PARTY.length; pi++) {
      n = PARTY[pi];
      for (si = 0; si < args.strats.length; si++) {
        strat = args.strats[si];
        if (!STRATS[strat]) throw new Error("unknown strat " + strat);
        for (ri = 0; ri < args.runs; ri++) {
          seed = (args.seed + ri * 10007 + n * 9176 + mi * 1301 + si * 4243) >>> 0;
          row = playRun(W, E, { n: n, seed: seed, strat: strat, cfg: mode.cfg, mode: mode.id });
          rows.push(row);
        }
      }
    }
  }
  var sum = summarize(rows, W);
  var ms = Date.now() - t0;
  printReport(sum, W, args, ms);
  if (args.json) {
    fs.writeFileSync(args.json, JSON.stringify({ args: args, ms: ms, summary: sum }, null, 2));
    console.log("wrote " + args.json);
  }
  var stuck = rows.filter(function (r) { return !r.ok; });
  if (stuck.length) {
    console.error("stuck " + stuck.length);
    process.exitCode = 1;
  }
  return { rows: rows, summary: sum, ms: ms };
}

function main() {
  var args = parseArgs(process.argv);
  if (args.help) {
    console.log("node tools/halls-balance-sim.js [--runs N] [--seed N] [--json path] [--quick] [--mode standard,wild] [--strat mixed,coop]");
    console.log("Strategies:");
    STRAT_ORDER.forEach(function (s) { console.log("  " + s + "  " + STRATS[s]); });
    return;
  }
  runGrid(args);
}

if (require.main === module) main();

module.exports = { loadEngine: loadEngine, playRun: playRun, MODES: MODES, STRATS: STRATS, PARTY: PARTY };
