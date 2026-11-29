/* Wild Halls engine: the whole game as pure functions over one state
   object. ES5 so any page can load it. The host phone runs it; the TV and
   other phones only read the state it writes (rooms/{CODE}/halls/s).

   E.tick(S, ctx) -> new state, or null when nothing changed.
   E.newRun(S, ctx) -> fresh run that keeps the room's bestiary.

   ctx = {
     now:      server time (ms)
     players:  [{ uid, name, joined, on }]   on=false means away
     inputs:   { uid: { a, k, v, s, q, x } } this attempt's player inputs
     cfg:      { d: cozy|standard|wild, l: 4|6 }
     fast:     shorter timers (tests)
     force:    { catch: bool, quality: n, shimmer: bool, bossMul: n }  tests only
   }

   State S (JSON):
     v, stage, a (attempt; every input window bumps it), endsAt, seed, t0,
     cfg, order [uid], P { uid: player }, map, cq (catch queue), wild,
     result, node, boss, spirit, clash, win, dex { id: 1 seen | 2 caught |
     3 shimmer caught }, log, runs.
   Player: { n name, c coins, bag {item: count}, team [inst], st stats }
   Creature inst: { id, lv, xp, hp, mx, pw, sp, sh, bl, cd, bu, fx } */
(function (root) {
  "use strict";
  var W = root.WILD_HALLS || {};

  var DUR = {
    toss: 15000, result: 2800, vote: 15000, node: 5000, shop: 20000,
    event: 15000, outcome: 5500, intro: 4200, pick: 25000, clash: 4600,
    hallwin: 6500, open: 4000
  };
  var FAST = {
    toss: 6000, result: 900, vote: 5000, node: 900, shop: 5000,
    event: 5000, outcome: 900, intro: 900, pick: 6000, clash: 1100,
    hallwin: 1100, open: 900
  };
  var STAGES = ["lobby", "open", "catch", "result", "map", "node", "shop", "event", "intro", "battle", "clash", "hallwin", "victory", "defeat"];
  var ACTS = ["strike", "sig", "bloom", "guard", "cheer", "item"];
  var GAMES = ["meter", "rhythm", "aim"];

  function dur(ctx, k) { return (ctx && ctx.fast ? FAST : DUR)[k] || 3000; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function mulberry(seed) {
    var t = seed >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      var r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  if (!Math.imul) {
    Math.imul = function (a, b) {
      var ah = (a >>> 16) & 0xffff, al = a & 0xffff, bh = (b >>> 16) & 0xffff, bl = b & 0xffff;
      return ((al * bl) + (((ah * bl + al * bh) << 16) >>> 0) | 0);
    };
  }
  function rngFor(S, salt) { return mulberry(((S.seed || 1) ^ ((S.a || 0) * 7919) ^ ((salt || 0) * 104729)) >>> 0); }
  function pick(r, list) { return list[Math.floor(r() * list.length)]; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function cname(v) {
    var s = String(v || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 16);
    return s || "Player";
  }

  /* ---------- creatures ---------- */
  function creature(id) { return W.creature ? W.creature(id) : null; }
  function recalc(c) {
    var b = creature(c.id) || { hp: 10, pow: 2, spd: 2 };
    var mx = b.hp + (c.lv - 1) * 2 + (c.bl ? 4 : 0) + (c.bh || 0);
    var pw = b.pow + Math.floor((c.lv - 1) / 2) + (c.bl ? 1 : 0);
    var sp = b.spd + (c.bl ? 1 : 0);
    if (c.sh) { mx = Math.round(mx * 1.15); pw += 1; }
    var old = c.mx || mx;
    c.mx = mx; c.pw = pw; c.sp = sp;
    if (typeof c.hp !== "number") c.hp = mx;
    else if (c.hp > 0) c.hp = clamp(c.hp + (mx - old), 1, mx);
  }
  function makeInst(id, lv, sh) {
    lv = clamp(lv || 1, 1, W.MAX_LV || 6);
    var c = { id: id, lv: lv, xp: (W.XP_AT || [0])[lv - 1] || 0, sh: sh ? 1 : 0, bl: 0, cd: 0, bu: 0, fx: {} };
    if (lv >= (W.BLOOM_LV || 4)) c.bl = 1;
    recalc(c);
    c.hp = c.mx;
    return c;
  }
  function label(c) {
    var b = creature(c.id);
    return (b ? b.name : c.id);
  }
  function gainXp(c, amount, owner, lines) {
    var XP = W.XP_AT || [0, 3, 7, 12, 18, 25];
    var max = W.MAX_LV || 6;
    c.xp = (c.xp || 0) + amount;
    while (c.lv < max && c.xp >= XP[c.lv]) {
      c.lv++;
      recalc(c);
      if (c.hp > 0) c.hp = Math.min(c.mx, c.hp + 2);
      if (!c.bl && c.lv >= (W.BLOOM_LV || 4)) {
        c.bl = 1;
        recalc(c);
        if (c.hp > 0) c.hp = c.mx;
        if (lines) lines.push({ t: "bloom", u: owner, id: c.id, txt: owner + "'s " + label(c) + " BLOOMS! New look, new move: " + W.BLOOM_MOVES[(creature(c.id) || {}).typ || "ember"].name + "." });
      } else if (lines) {
        lines.push({ t: "level", u: owner, id: c.id, txt: owner + "'s " + label(c) + " grew to level " + c.lv + "." });
      }
    }
  }
  function living(team) {
    var out = [];
    for (var i = 0; i < (team || []).length; i++) if (team[i] && team[i].hp > 0) out.push(i);
    return out;
  }
  function score(c) { return (c.mx || 0) + (c.pw || 0) * 4 + (c.lv || 1) * 3 + (c.sh ? 4 : 0); }

  /* ---------- players ---------- */
  function newPlayer(name) {
    return { n: cname(name), c: 5, bag: { berry: 1, tonic: 1 }, team: [], st: { dmg: 0, guard: 0, cheer: 0, heal: 0, cat: 0, ko: 0, sh: 0 } };
  }
  function presentIds(S, ctx) {
    var out = [];
    var map = {};
    (ctx.players || []).forEach(function (p) { map[p.uid] = p; });
    (S.order || []).forEach(function (uid) {
      var p = map[uid];
      if (p && p.on !== false && S.P[uid]) out.push(uid);
    });
    return out;
  }
  function avgLevel(S) {
    var sum = 0, cnt = 0;
    Object.keys(S.P || {}).forEach(function (uid) {
      (S.P[uid].team || []).forEach(function (c) { sum += c.lv; cnt++; });
    });
    return cnt ? Math.max(1, Math.round(sum / cnt)) : 1;
  }
  function loan(S, uid, r) {
    var commons = W.commons ? W.commons() : [];
    var info = commons[Math.floor(r() * commons.length)] || W.CREATURES[0];
    var c = makeInst(info.id, avgLevel(S), 0);
    c.loan = 1;
    S.P[uid].team.push(c);
    mark(S, info.id, 2);
    return c;
  }
  function syncPlayers(S, ctx) {
    var changed = false;
    if (!S.P) S.P = {};
    if (!S.order) S.order = [];
    var r = rngFor(S, 77);
    var rows = (ctx.players || []).slice().sort(function (a, b) { return (a.joined || 0) - (b.joined || 0); });
    rows.forEach(function (p) {
      if (!S.P[p.uid]) {
        S.P[p.uid] = newPlayer(p.name);
        if (S.order.indexOf(p.uid) === -1) S.order.push(p.uid);
        if (S.stage !== "lobby") {
          loan(S, p.uid, r);
          note(S, cname(p.name) + " joined the run with a loaner creature.");
        }
        changed = true;
      } else if (S.P[p.uid].n !== cname(p.name)) {
        S.P[p.uid].n = cname(p.name);
        changed = true;
      }
      if (S.order.indexOf(p.uid) === -1) { S.order.push(p.uid); changed = true; }
    });
    return changed;
  }
  function note(S, text) {
    if (!S.log) S.log = [];
    S.log.push(String(text).slice(0, 140));
    if (S.log.length > 12) S.log = S.log.slice(-12);
  }
  function mark(S, id, level) {
    if (!S.dex) S.dex = {};
    if (!(S.dex[id] >= level)) S.dex[id] = level;
  }

  /* ---------- run setup ---------- */
  function normCfg(cfg) {
    cfg = cfg || {};
    var d = W.DIFFS && W.DIFFS[cfg.d] ? cfg.d : "standard";
    var l = cfg.l === 4 ? 4 : 6;
    return { d: d, l: l };
  }
  function buildMap(S, r) {
    var halls = W.hallsFor(S.cfg.l);
    var fl = [];
    var kinds = ["patch", "grove", "trader", "event"];
    function floor(idx, wantRest) {
      var opts = [];
      var bag = ["patch", "patch", "event", "event", "trader", "grove"];
      var count = r() < 0.3 ? 2 : 3;
      if (wantRest) opts.push({ k: r() < 0.5 ? "grove" : "trader" });
      while (opts.length < count) {
        var k = pick(r, bag);
        var dup = false;
        for (var i = 0; i < opts.length; i++) if (opts[i].k === k) dup = true;
        if (!dup) opts.push({ k: k });
      }
      opts.forEach(function (o) {
        if (o.k === "patch") o.t = pick(r, W.TYPE_ORDER);
        if (o.k === "event") o.e = pick(r, W.EVENTS).id;
      });
      for (var j = opts.length - 1; j > 0; j--) {
        var m = Math.floor(r() * (j + 1));
        var tmp = opts[j]; opts[j] = opts[m]; opts[m] = tmp;
      }
      return { o: opts, p: -1 };
    }
    halls.forEach(function (h, i) {
      var legs = i === 0 ? 1 : (S.cfg.l === 4 ? 2 : 2);
      for (var k = 0; k < legs; k++) fl.push(floor(fl.length, i >= 2 && k === legs - 1));
      fl.push({ h: h });
    });
    void kinds;
    return { f: 0, fl: fl };
  }
  function newRun(S0, ctx) {
    var old = S0 || {};
    var seed = (ctx.seed != null ? ctx.seed : Math.floor(Math.random() * 2000000000)) >>> 0;
    var S = {
      v: 2, stage: "open", a: (old.a || 0) + 1, seed: seed, t0: ctx.now, cfg: normCfg(ctx.cfg),
      order: [], P: {}, dex: old.dex || {}, runs: (old.runs || 0) + 1, log: [], spirit: 0, win: 0,
      turns: 0, endsAt: ctx.now + dur(ctx, "open")
    };
    S.stage = "lobby";
    syncPlayers(S, ctx);
    S.stage = "open";
    var r = rngFor(S, 3);
    S.map = buildMap(S, r);
    return S;
  }

  /* ---------- catching ---------- */
  function depth(S) { return S.win || 0; }
  function pickWild(S, bias, rare) {
    var r = rngFor(S, 11);
    var d = depth(S);
    var owned = {};
    Object.keys(S.P).forEach(function (uid) { S.P[uid].team.forEach(function (c) { owned[c.id] = 1; }); });
    var bag = [];
    W.CREATURES.forEach(function (c) {
      var w = c.rarity === 0 ? 8 : c.rarity === 1 ? 3 + d : 1 + d * 0.9;
      if (rare) w = c.rarity === 0 ? 0.5 : c.rarity === 1 ? 3 : 6;
      if (bias && c.typ === bias) w *= 3;
      if (owned[c.id]) w *= 0.35;
      if (S.dex && S.dex[c.id] === 1) w *= 1.4;
      bag.push([c, w]);
    });
    var total = 0;
    bag.forEach(function (b) { total += b[1]; });
    var roll = r() * total;
    var info = bag[0][0];
    for (var i = 0; i < bag.length; i++) { roll -= bag[i][1]; if (roll <= 0) { info = bag[i][0]; break; } }
    var diff = W.DIFFS[S.cfg.d] || W.DIFFS.standard;
    var sh = r() < 1 / diff.shimmer ? 1 : 0;
    var lv = clamp(1 + Math.floor(d * 0.9) + (r() < 0.35 ? 1 : 0), 1, 5);
    var game = info.rarity === 2 ? pick(r, ["rhythm", "aim"]) : GAMES[(S.a + Math.floor(r() * 3)) % 3];
    return { id: info.id, sh: sh, lv: lv, g: game, tx: Math.round(20 + r() * 60), ty: Math.round(25 + r() * 45), sd: Math.floor(r() * 1e6) };
  }
  function startCatchQueue(S, ctx, queue, why, bias, rare) {
    S.cq = { q: queue.slice(), why: why, b: bias || "", rare: rare ? 1 : 0, n: queue.length };
    return nextToss(S, ctx);
  }
  function nextToss(S, ctx) {
    var pres = presentIds(S, ctx);
    while (S.cq && S.cq.q.length && pres.indexOf(S.cq.q[0]) === -1) S.cq.q.shift();
    if (!S.cq || !S.cq.q.length) return afterCatches(S, ctx);
    S.a++;
    S.stage = "catch";
    S.turn = S.cq.q[0];
    S.wild = pickWild(S, S.cq.b, S.cq.rare);
    if (ctx.force && ctx.force.shimmer) S.wild.sh = 1;
    mark(S, S.wild.id, 1);
    S.result = null;
    S.endsAt = ctx.now + dur(ctx, "toss");
    return S;
  }
  function catchChance(S, q, wild, item) {
    var info = creature(wild.id) || { rarity: 0 };
    var diff = W.DIFFS[S.cfg.d] || W.DIFFS.standard;
    var cap = info.rarity === 2 ? 0.56 : info.rarity === 1 ? 0.74 : 0.9;
    if (wild.sh) cap *= 0.85;
    var p = 0.08 + (clamp(q, 0, 100) / 100) * (cap - 0.08);
    if (item === "berry") p += 0.15;
    if (item === "gilded") p += 0.28;
    p += diff.catchBonus;
    return clamp(p, 0.03, 0.97);
  }
  function addToTeam(S, uid, inst, lines) {
    var p = S.P[uid];
    var max = W.ROSTER_MAX || 4;
    var nm = label(inst);
    if (p.team.length < max) { p.team.push(inst); return "joined"; }
    var weakest = -1;
    for (var i = 0; i < p.team.length; i++) {
      if (weakest === -1 || score(p.team[i]) < score(p.team[weakest]) || (p.team[i].loan && !p.team[weakest].loan)) weakest = i;
    }
    if (p.team[weakest].loan || score(inst) > score(p.team[weakest])) {
      var gone = label(p.team[weakest]);
      p.team[weakest] = inst;
      lines.push(nm + " took " + gone + "'s spot. " + gone + " heads home happy.");
      return "swapped";
    }
    p.c += 2;
    lines.push("The team is full, so " + nm + " waves and wanders off. +2 coins.");
    return "released";
  }
  function resolveToss(S, ctx, inp) {
    var uid = S.turn;
    var p = S.P[uid];
    var q = inp && typeof inp.q === "number" ? clamp(Math.round(inp.q), 0, 100) : 0;
    if (ctx.force && typeof ctx.force.quality === "number" && inp) q = ctx.force.quality;
    var item = inp && (inp.x === "berry" || inp.x === "gilded") && p && p.bag[inp.x] > 0 ? inp.x : "";
    if (item) p.bag[item]--;
    var r = rngFor(S, 21);
    var chance = catchChance(S, q, S.wild, item);
    var ok = r() < chance;
    if (ctx.force && ctx.force.catch === true && inp) ok = true;
    if (ctx.force && ctx.force.catch === false) ok = false;
    if (!inp) ok = false;
    var lines = [];
    var res = { ok: ok ? 1 : 0, u: uid, id: S.wild.id, sh: S.wild.sh, q: q, x: item, miss: inp ? 0 : 1, lines: lines };
    if (ok && p) {
      var inst = makeInst(S.wild.id, S.wild.lv, S.wild.sh);
      res.how = addToTeam(S, uid, inst, lines);
      p.c += 1;
      p.st.cat++;
      if (S.wild.sh) p.st.sh++;
      mark(S, S.wild.id, S.wild.sh ? 3 : 2);
    }
    S.result = res;
    S.stage = "result";
    S.endsAt = ctx.now + dur(ctx, "result");
    return S;
  }
  function afterCatches(S, ctx) {
    var why = S.cq ? S.cq.why : "open";
    S.cq = null;
    S.turn = "";
    S.wild = null;
    if (why === "open") {
      var r = rngFor(S, 31);
      Object.keys(S.P).forEach(function (uid) { if (!S.P[uid].team.length) loan(S, uid, r); });
    }
    if (why !== "open") return finishNode(S, ctx);
    return enterFloor(S, ctx);
  }

  /* ---------- route ---------- */
  function enterFloor(S, ctx) {
    var fl = S.map.fl[S.map.f];
    if (!fl) return finish(S, ctx, "victory");
    S.node = null;
    if (fl.h) return startHall(S, ctx, fl.h);
    S.a++;
    S.stage = "map";
    S.endsAt = ctx.now + dur(ctx, "vote");
    return S;
  }
  function tally(S, ctx, nOpts) {
    var pres = presentIds(S, ctx);
    var counts = [];
    for (var i = 0; i < nOpts; i++) counts.push(0);
    var votes = 0;
    pres.forEach(function (uid) {
      var inp = ctx.inputs && ctx.inputs[uid];
      if (inp && inp.a === S.a && inp.k === "vote") {
        var v = parseInt(inp.v, 10);
        if (v >= 0 && v < nOpts) { counts[v]++; votes++; }
      }
    });
    return { counts: counts, votes: votes, all: pres.length > 0 && votes >= pres.length };
  }
  function winner(S, counts, salt) {
    var best = -1, ties = [];
    for (var i = 0; i < counts.length; i++) {
      if (counts[i] > best) { best = counts[i]; ties = [i]; } else if (counts[i] === best) ties.push(i);
    }
    var r = rngFor(S, salt);
    return ties[Math.floor(r() * ties.length)];
  }
  function heal(c, frac, revive) {
    if (c.hp <= 0) {
      if (!revive) return 0;
      c.hp = Math.max(1, Math.round(c.mx * revive));
      c.fx = {};
      return c.hp;
    }
    var before = c.hp;
    c.hp = Math.min(c.mx, c.hp + Math.ceil(c.mx * frac));
    return c.hp - before;
  }
  function eachInst(S, fn) {
    Object.keys(S.P).forEach(function (uid) { S.P[uid].team.forEach(function (c) { fn(c, uid); }); });
  }
  function enterNode(S, ctx, opt) {
    S.node = { k: opt.k, t: opt.t || "", e: opt.e || "", lines: [] };
    if (opt.k === "patch") {
      var pres = presentIds(S, ctx);
      return startCatchQueue(S, ctx, pres, "patch", opt.t, false);
    }
    if (opt.k === "grove") {
      eachInst(S, function (c) { heal(c, 0.6, 0.5); c.fx = {}; });
      eachInst(S, function (c, uid) { gainXp(c, 1, S.P[uid].n, null); });
      S.node.lines.push("The team rests under the old trees. Everyone heals, and resting creatures wake up.");
      S.stage = "node";
      S.endsAt = ctx.now + dur(ctx, "node");
      return S;
    }
    if (opt.k === "trader") {
      S.a++;
      S.node.items = ["berry", "gilded", "tonic", "seed"];
      S.stage = "shop";
      S.endsAt = ctx.now + dur(ctx, "shop");
      return S;
    }
    S.a++;
    S.stage = "event";
    S.endsAt = ctx.now + dur(ctx, "event");
    return S;
  }
  function finishNode(S, ctx) {
    S.map.f++;
    return enterFloor(S, ctx);
  }
  function resolveShop(S, ctx) {
    var pres = presentIds(S, ctx);
    var lines = [];
    pres.forEach(function (uid) {
      var inp = ctx.inputs && ctx.inputs[uid];
      var p = S.P[uid];
      if (!inp || inp.a !== S.a || inp.k !== "buy") return;
      var it = W.ITEMS[inp.v];
      if (!it) return;
      var qty = inp.q === 2 ? 2 : 1;
      var bought = 0;
      while (bought < qty && p.c >= it.price) { p.c -= it.price; p.bag[it.id] = (p.bag[it.id] || 0) + 1; bought++; }
      if (bought) lines.push(p.n + " bought " + (bought > 1 ? bought + " " : "a ") + it.name + (bought > 1 ? "s" : "") + ".");
    });
    if (!lines.length) lines.push("The trader tips their hat. Maybe next time.");
    S.node.lines = lines;
    S.stage = "node";
    S.endsAt = ctx.now + dur(ctx, "node");
    return S;
  }
  function resolveEvent(S, ctx, choice) {
    var r = rngFor(S, 41);
    var ev = S.node.e;
    var lines = [];
    var pres = presentIds(S, ctx);
    S.node.c = choice;
    function each(fn) { pres.forEach(function (uid) { fn(S.P[uid], uid); }); }
    if (ev === "giant") {
      if (choice === 0) { each(function (p) { p.c += 3; }); lines.push("Everyone tiptoes past, and finds coins it dropped. +3 coins each."); }
      else if (r() < 0.6) { eachInst(S, function (c, uid) { gainXp(c, 3, S.P[uid].n, lines); }); lines.unshift("The giant yawns, stretches, and shows the team a few tricks. +3 XP for every creature."); }
      else { eachInst(S, function (c) { if (c.hp > 0) c.hp = Math.max(1, c.hp - Math.ceil(c.mx * 0.2)); }); lines.push("The giant rolls over grumpily. Everyone gets squashed a bit."); }
    } else if (ev === "pool") {
      if (choice === 0) {
        each(function (p) {
          if (p.c < 1) return;
          p.c -= 1;
          var it = pick(r, ["berry", "tonic", "seed", "gilded"]);
          p.bag[it] = (p.bag[it] || 0) + 1;
          lines.push(p.n + " wished and found a " + W.ITEMS[it].name + ".");
        });
        if (!lines.length) lines.push("Nobody had a coin to spare.");
      } else { eachInst(S, function (c) { heal(c, 0.35, 0); }); lines.push("Cool, clear water. Every creature heals."); }
    } else if (ev === "cart") {
      if (choice === 0) { each(function (p) { p.bag.tonic = (p.bag.tonic || 0) + 1; }); lines.push("The trader turns up, grateful. A Tonic for everyone."); }
      else {
        each(function (p) {
          if (r() < 0.5) { p.bag.gilded = (p.bag.gilded || 0) + 1; lines.push(p.n + " found a Gilded charm."); }
          else lines.push(p.n + " found only straw.");
        });
      }
    } else if (ev === "tracks") {
      if (choice === 0) {
        var fewest = pres.slice().sort(function (a, b) { return S.P[a].team.length - S.P[b].team.length; })[0];
        if (fewest) {
          S.node.lines = [S.P[fewest].n + " follows the tracks to something rare..."];
          return startCatchQueue(S, ctx, [fewest], "event", "", true);
        }
      }
      each(function (p) { p.c += 2; });
      lines.push("The team keeps to the path and finds a few coins. +2 each.");
    } else if (ev === "post") {
      if (choice === 0) {
        eachInst(S, function (c, uid) { if (c.hp > 0) { c.hp = Math.max(1, c.hp - Math.ceil(c.mx * 0.15)); gainXp(c, 4, S.P[uid].n, lines); } });
        lines.unshift("A hard workout. Every creature takes a few bumps and gains 4 XP.");
      } else { eachInst(S, function (c) { heal(c, 0.25, 0); }); lines.push("A good stretch. Every creature heals a little."); }
    } else if (ev === "shrooms") {
      if (choice === 0) {
        if (r() < 0.55) { eachInst(S, function (c) { c.bh = (c.bh || 0) + 2; recalc(c); if (c.hp > 0) c.hp = Math.min(c.mx, c.hp + 2); }); lines.push("Delicious! Every creature gets +2 max HP for the run."); }
        else { eachInst(S, function (c) { if (c.hp > 0) c.hp = Math.max(1, c.hp - 3); }); lines.push("Ugh. Tummy aches all round. Everyone loses a little HP."); }
      } else { each(function (p) { p.bag.berry = (p.bag.berry || 0) + 1; }); lines.push("Mushrooms make great bait. A Sweetberry for everyone."); }
    }
    S.node.lines = lines.map(function (l) { return typeof l === "string" ? l : l.txt; }).slice(0, 8);
    S.stage = "node";
    S.endsAt = ctx.now + dur(ctx, "outcome");
    return S;
  }

  /* ---------- halls ---------- */
  function hallPower(S, hall) {
    var diff = W.DIFFS[S.cfg.d] || W.DIFFS.standard;
    return Math.max(2, Math.round(hall.power * diff.pw));
  }
  function startHall(S, ctx, n) {
    var hall = W.hallInfo(n);
    var diff = W.DIFFS[S.cfg.d] || W.DIFFS.standard;
    var pres = presentIds(S, ctx);
    var np = Math.max(1, pres.length);
    var r = rngFor(S, 51);
    pres.forEach(function (uid) { if (!S.P[uid].team.length) loan(S, uid, r); });
    var mul = (ctx.force && ctx.force.bossMul) || 1;
    var hp = Math.round((hall.base + hall.per * np) * diff.hp * mul);
    eachInst(S, function (c) { c.cd = 0; c.bu = 0; c.fx = {}; });
    var pw = Math.round(hallPower(S, hall) * (np === 1 ? 0.72 : 0.65 + 0.2 * np) * (mul > 1 ? 3 : 1));
    S.boss = { n: n, id: hall.id, name: hall.keeper, typ: hall.typ, hp: hp, mx: hp, pw: pw, ph: 0, fx: {}, chg: 0, tn: 0, tide: 0, np: np };
    S.spirit = 0;
    S.clash = null;
    S.a++;
    S.stage = "intro";
    S.endsAt = ctx.now + dur(ctx, "intro");
    return S;
  }
  function targetFor(S, ctx, r) {
    var pres = presentIds(S, ctx).filter(function (uid) { return living(S.P[uid].team).length > 0; });
    return pres.length ? pick(r, pres) : "";
  }
  function chooseIntent(S, ctx) {
    var b = S.boss;
    var hall = W.hallInfo(b.n);
    var r = rngFor(S, 61);
    var pat = hall.pat[Math.min(b.ph, hall.pat.length - 1)];
    var k;
    if (b.chg) k = "blast";
    else {
      k = pat[b.tn % pat.length];
      if (r() < 0.22) k = pick(r, pat);
      if (k === "mend" && b.hp > b.mx * 0.7) k = "sweep";
      if (k === "charge" && b.tn === 0) k = "swipe";
    }
    var pw = b.pw;
    var high = hall.id === "spray-house" && (b.tide || b.tn % 2 === 1);
    var m = high ? 1.3 : 1;
    var it = { k: k, u: "", n: 0, hi: high ? 1 : 0 };
    if (k === "swipe") {
      it.u = targetFor(S, ctx, r);
      it.n = Math.round(pw * 1.7 * m);
      if ((b.np || 1) >= 4) {
        var others = presentIds(S, ctx).filter(function (uid) { return uid !== it.u && living(S.P[uid].team).length > 0; });
        if (others.length) it.u2 = pick(r, others);
      }
    }
    else if (k === "sweep") it.n = Math.max(1, Math.round(pw * 0.8 * m));
    else if (k === "blast") it.n = Math.round(pw * 2.6 * m);
    else if (k === "thorns") it.n = Math.max(1, Math.round(pw * 0.5 * m));
    else if (k === "hex") { it.u = targetFor(S, ctx, r); it.n = Math.max(1, Math.round(pw * 0.7 * m)); it.t = b.typ; }
    else if (k === "mend") it.n = Math.round(b.mx * 0.12);
    else if (k === "drain") it.n = Math.max(1, Math.round(pw * 0.7 * m));
    if (hall.id === "hollow-stair" && b.ph >= 1) {
      var tri = ["ember", "brine", "bramble"];
      it.nt = tri[(tri.indexOf(b.typ) + 1) % 3];
    }
    b.intent = it;
  }
  function beginTurn(S, ctx) {
    var b = S.boss;
    var hall = W.hallInfo(b.n);
    if (hall.id === "hollow-stair" && b.ph >= 1 && b.intent && b.intent.nt) b.typ = b.intent.nt;
    chooseIntent(S, ctx);
    S.a++;
    S.stage = "battle";
    S.clash = null;
    S.endsAt = ctx.now + dur(ctx, "pick");
    return S;
  }
  var STATUS_BY_TYPE = { ember: "burn", brine: "soak", bramble: "snare", glimmer: "daze", gloam: "hush" };
  var STATUS_NAME = { burn: "burned", soak: "soaked", snare: "snared", daze: "dazzled", hush: "hushed" };

  function resolveTurn(S, ctx) {
    var b = S.boss;
    var hall = W.hallInfo(b.n);
    var r = rngFor(S, 71);
    var lines = [];
    var hits = [];
    var pres = presentIds(S, ctx);
    var acts = [];
    var spiritGain = 0;
    pres.forEach(function (uid) {
      var p = S.P[uid];
      var inp = ctx.inputs && ctx.inputs[uid];
      if (!(inp && inp.a === S.a && inp.k === "act")) inp = null;
      var s = inp ? parseInt(inp.s, 10) : -1;
      var act = inp && ACTS.indexOf(inp.v) !== -1 ? inp.v : "strike";
      var item = inp && (inp.x === "tonic" || inp.x === "seed") ? inp.x : "";
      var live = living(p.team);
      if (act === "item" && (!item || !(p.bag[item] > 0))) act = "strike";
      if (act === "item" && item === "seed") {
        if (!(p.team[s] && p.team[s].hp <= 0)) {
          var down = -1;
          for (var i = 0; i < p.team.length; i++) if (p.team[i].hp <= 0) { down = i; break; }
          s = down;
        }
        if (s < 0) act = "strike";
      }
      if (act !== "item" || item !== "seed") {
        if (!(p.team[s] && p.team[s].hp > 0)) s = live.length ? live[0] : -1;
      }
      if (s < 0) {
        acts.push({ uid: uid, p: p, act: "cheer", c: null, trainer: 1 });
        return;
      }
      var c = p.team[s];
      if (c.fx && c.fx.snare > 0 && act !== "item") {
        acts.push({ uid: uid, p: p, act: "snared", c: c, s: s });
        return;
      }
      var info = creature(c.id);
      if (act === "sig" && (c.cd > 0 || (c.fx && c.fx.hush > 0))) act = "strike";
      if (act === "bloom" && (!c.bl || c.bu || (c.fx && c.fx.hush > 0))) act = "strike";
      acts.push({ uid: uid, p: p, act: act, c: c, s: s, info: info, item: item });
    });

    var guards = 0;
    acts.forEach(function (a) {
      if (a.act === "guard") guards++;
      if (a.act === "sig" && a.info.move.kind === "shield") guards++;
      if (a.act === "bloom" && (a.info.typ === "brine" || a.info.typ === "bramble")) guards += 2;
      if (a.act === "cheer") spiritGain++;
      if (a.act === "sig" && a.info.move.kind === "rally") spiritGain += 2;
      if (a.act === "bloom" && a.info.typ === "glimmer") spiritGain += 2;
    });
    var wall = guards >= 2;
    var thicket = false;
    S.spirit = clamp((S.spirit || 0) + spiritGain, 0, 6);
    if (spiritGain) lines.push({ t: "spirit", txt: "Team spirit rises to " + S.spirit + "!" });
    if (wall) lines.push({ t: "wall", txt: "Shield wall! " + guards + " guards cover the team." });

    var strikeTypes = {};
    acts.forEach(function (a) {
      if (a.c && (a.act === "strike" || (a.act === "sig" && ["mend", "rally", "shield"].indexOf(a.info.move.kind) === -1) || (a.act === "bloom" && ["ember", "gloam"].indexOf(a.info.typ) !== -1))) {
        strikeTypes[a.info.typ] = (strikeTypes[a.info.typ] || 0) + 1;
      }
    });
    var thorns = b.intent && b.intent.k === "thorns";
    var total = 0;
    var spiritMul = 1 + 0.1 * (S.spirit || 0);
    var comboShown = {};
    acts.forEach(function (a) {
      var p = a.p;
      if (a.act === "snared") { lines.push({ t: "status", u: a.uid, txt: p.n + "'s " + label(a.c) + " is snared and can't move." }); return; }
      if (a.trainer) { p.st.cheer++; lines.push({ t: "cheer", u: a.uid, txt: p.n + " cheers from the sidelines." }); return; }
      var c = a.c, info = a.info;
      if (a.act === "guard") { p.st.guard++; lines.push({ t: "guard", u: a.uid, txt: p.n + "'s " + label(c) + " guards." }); return; }
      if (a.act === "cheer") { p.st.cheer++; lines.push({ t: "cheer", u: a.uid, txt: p.n + "'s " + label(c) + " cheers the team on." }); return; }
      if (a.act === "item") {
        p.bag[a.item]--;
        if (a.item === "tonic") { var hh = heal(c, 0.6, 0); p.st.heal += hh; lines.push({ t: "heal", u: a.uid, txt: p.n + " used a Tonic. " + label(c) + " heals " + hh + "." }); }
        else { heal(c, 0, 0.5); p.st.heal += c.hp; lines.push({ t: "heal", u: a.uid, txt: p.n + " used a Revive seed. " + label(c) + " is back up!" }); }
        return;
      }
      var kind = "strike", mult = 1, name = "";
      if (a.act === "sig") { kind = info.move.kind; name = info.move.name; c.cd = 3; c.used = 1; }
      if (a.act === "bloom") { kind = W.BLOOM_MOVES[info.typ].kind; name = W.BLOOM_MOVES[info.typ].name; c.bu = 1; }
      if (kind === "mend") {
        var best = null, bestOwner = "";
        Object.keys(S.P).forEach(function (uid) {
          if (pres.indexOf(uid) === -1) return;
          S.P[uid].team.forEach(function (t) {
            var need = t.hp <= 0 ? 2 : 1 - t.hp / t.mx;
            if (!best || need > (best.hp <= 0 ? 2 : 1 - best.hp / best.mx)) { best = t; bestOwner = uid; }
          });
        });
        if (best) {
          var was = best.hp;
          heal(best, 0.4, 0.3);
          p.st.heal += best.hp - Math.max(0, was);
          lines.push({ t: "heal", u: a.uid, txt: p.n + "'s " + label(c) + " uses " + name + ". " + S.P[bestOwner].n + "'s " + label(best) + (was <= 0 ? " is back up!" : " heals.") });
        }
        return;
      }
      if (kind === "rally") { p.st.cheer += 2; lines.push({ t: "cheer", u: a.uid, txt: p.n + "'s " + label(c) + " uses " + name + "!" }); return; }
      if (kind === "shield") { p.st.guard += 2; lines.push({ t: "guard", u: a.uid, txt: p.n + "'s " + label(c) + " uses " + name + " and shields everyone." }); return; }
      if (kind === "tidewall") {
        pres.forEach(function (uid) { S.P[uid].team.forEach(function (t) { if (t.hp > 0) heal(t, 0.25, 0); }); });
        p.st.guard += 2; p.st.heal += 6;
        lines.push({ t: "bloom", u: a.uid, txt: p.n + "'s " + label(c) + " raises a Tidewall! The team heals and is shielded." });
        return;
      }
      if (kind === "thicket") { thicket = true; p.st.guard += 2; lines.push({ t: "bloom", u: a.uid, txt: p.n + "'s " + label(c) + " grows a Thicket Wall!" }); return; }
      if (kind === "prism") { b.fx.daze = 2; lines.push({ t: "bloom", u: a.uid, txt: p.n + "'s " + label(c) + " casts Prism Veil! " + b.name + " is dazzled." }); return; }
      if (kind === "blast") mult = 2;
      else if (kind === "drain") mult = 1.3;
      else if (kind === "pierce") mult = 1.4 * (b.chg ? 2 : 1);
      else if (kind === "snare") mult = 0.7;
      else if (kind === "soak") mult = 0.9;
      else if (kind === "daze") mult = 0.8;
      else if (kind === "burn") mult = 1;
      else if (kind === "sunflare") mult = 2.8;
      else if (kind === "eclipse") mult = 2;
      if (c.fx && c.fx.daze > 0 && r() < 0.4) { lines.push({ t: "miss", u: a.uid, txt: p.n + "'s " + label(c) + " is dazzled and misses." }); return; }
      var tm = W.typeMod(info.typ, b.typ);
      var combo = strikeTypes[info.typ] >= 2 ? 1.2 : 1;
      var crit = r() < 0.04 + (c.sp || 1) * 0.025;
      var soak = b.fx.soak > 0 ? 1.25 : 1;
      var dmg = Math.max(1, Math.round(c.pw * tm * mult * spiritMul * combo * (crit ? 1.5 : 1) * soak));
      total += dmg;
      p.st.dmg += dmg;
      c.dealt = (c.dealt || 0) + dmg;
      hits.push({ u: a.uid, d: dmg, crit: crit ? 1 : 0, eff: tm > 1 ? 1 : tm < 1 ? -1 : 0 });
      var txt = p.n + "'s " + label(c) + (name ? " uses " + name + "! " : " strikes. ") + dmg + " damage" +
        (tm > 1 ? ", super strong" : tm < 1 ? ", resisted" : "") + (crit ? ", critical!" : "") + ".";
      if (combo > 1 && !comboShown[info.typ]) { comboShown[info.typ] = 1; lines.push({ t: "combo", txt: W.TYPES[info.typ].name + " combo! Same-type strikes hit harder." }); }
      lines.push({ t: "hit", u: a.uid, txt: txt });
      if (kind === "drain" || kind === "eclipse") {
        heal(c, kind === "eclipse" ? 0.3 : 0.25, 0);
        if (kind === "eclipse") pres.forEach(function (uid) { S.P[uid].team.forEach(function (t) { if (t.hp > 0) heal(t, 0.15, 0); }); });
      }
      if (kind === "burn") b.fx.burn = 2;
      if (kind === "soak") b.fx.soak = 2;
      if (kind === "daze") b.fx.daze = 2;
      if (kind === "snare" && r() < 0.6) { b.fx.stun = 1; lines.push({ t: "status", txt: b.name + " is tangled up!" }); }
      if (thorns && kind !== "pierce" && c.hp > 0) {
        var prick = Math.max(1, Math.round(b.pw * 0.4));
        c.hp = Math.max(0, c.hp - prick);
        if (c.hp <= 0) { p.st.ko++; lines.push({ t: "ko", u: a.uid, txt: label(c) + " is pricked by thorns and has to rest." }); }
      }
    });
    b.hp = Math.max(0, b.hp - total);

    var phases = hall.ph || [];
    if (b.hp > 0 && b.ph < phases.length && b.hp / b.mx <= phases[b.ph].at) {
      var ph = phases[b.ph];
      b.ph++;
      lines.push({ t: "phase", txt: ph.text });
      if (ph.heal) b.hp = Math.min(b.mx, b.hp + Math.round(b.mx * ph.heal));
      if (ph.pw) b.pw += ph.pw;
      if (ph.typ) b.typ = ph.typ;
      if (ph.tide) b.tide = 1;
      b.chg = 0;
      b.fx.stun = 0;
    }

    var taken = 0;
    var bossDown = b.hp <= 0;
    var it = b.intent || { k: "swipe" };
    function fielded() {
      return acts.filter(function (a) { return a.c && a.c.hp > 0; });
    }
    function hurt(a, amount, why) {
      var c = a.c;
      var amt = amount;
      if (a.act === "guard" || (a.act === "sig" && a.info.move.kind === "shield")) amt *= 0.5;
      if (wall) amt *= it.k === "blast" ? 0.3 : 0.6;
      if (c.fx && c.fx.soak > 0) amt *= 1.3;
      amt = Math.max(1, Math.round(amt));
      c.hp = Math.max(0, c.hp - amt);
      taken += amt;
      hits.push({ u: a.uid, t: amt });
      if (thicket) b.hp = Math.max(0, b.hp - Math.ceil(amt * 0.5));
      if (c.hp <= 0) { a.p.st.ko++; lines.push({ t: "ko", u: a.uid, txt: a.p.n + "'s " + label(c) + " has to rest!" + (why || "") }); }
      return amt;
    }
    if (!bossDown) {
      if (b.fx.stun > 0) {
        lines.push({ t: "status", txt: b.name + " is stuck and loses its turn." });
        b.fx.stun = 0;
        if (it.k === "blast") b.chg = 0;
      } else if (it.k === "charge") {
        b.chg = 1;
        lines.push({ t: "charge", txt: b.name + " gathers power. Guard together next turn!" });
      } else if (it.k === "mend") {
        b.hp = Math.min(b.mx, b.hp + it.n);
        lines.push({ t: "boss", txt: b.name + " heals " + it.n + "." });
      } else {
        var targets = fielded();
        if (it.k === "swipe" || it.k === "hex") {
          var aims = [it.u];
          if (it.u2) aims.push(it.u2);
          aims.forEach(function (aim, ai) {
          var tgt = null;
          targets.forEach(function (a) { if (a.uid === aim) tgt = a; });
          if (!tgt && targets.length && ai === 0) tgt = targets[Math.floor(r() * targets.length)];
          if (tgt && tgt.c.hp > 0) {
            var dodge = r() < (tgt.c.sp || 1) * 0.03 || (b.fx.daze > 0 && r() < 0.4);
            if (dodge) lines.push({ t: "dodge", u: tgt.uid, txt: tgt.p.n + "'s " + label(tgt.c) + " dodges!" });
            else {
              var d1 = hurt(tgt, it.n);
              lines.push({ t: "boss", u: tgt.uid, txt: b.name + (it.k === "hex" ? " hexes " : " swipes at ") + tgt.p.n + "'s " + label(tgt.c) + " for " + d1 + "." });
              if (it.k === "hex" && tgt.c.hp > 0) {
                var st = STATUS_BY_TYPE[it.t || b.typ] || "burn";
                tgt.c.fx = tgt.c.fx || {};
                tgt.c.fx[st] = st === "snare" ? 1 : 2;
                lines.push({ t: "status", u: tgt.uid, txt: label(tgt.c) + " is " + STATUS_NAME[st] + "." });
              }
            }
          }
          });
        } else {
          if (it.k === "drain" && S.spirit > 0) {
            S.spirit = Math.max(0, S.spirit - 2);
            lines.push({ t: "boss", txt: b.name + " drains the team's spirit." });
          }
          targets.forEach(function (a) { hurt(a, it.n); });
          if (targets.length) lines.push({ t: "boss", txt: b.name + (it.k === "blast" ? " unleashes a huge blast" : it.k === "thorns" ? " lashes out with thorns" : it.k === "drain" ? " drains everyone" : " sweeps the team") + " (" + it.n + " each" + (wall ? ", blocked by the wall" : "") + ")." });
          if (it.k === "blast") b.chg = 0;
        }
      }
    }
    if (thicket && b.hp <= 0 && !bossDown) lines.push({ t: "hit", txt: "The thicket's thorns finish off " + b.name + "!" });

    Object.keys(S.P).forEach(function (uid) {
      S.P[uid].team.forEach(function (c) {
        if (!c.fx) c.fx = {};
        if (c.fx.burn > 0 && c.hp > 0) {
          c.hp = Math.max(0, c.hp - 2);
          if (c.hp <= 0) { S.P[uid].st.ko++; lines.push({ t: "ko", u: uid, txt: label(c) + " is worn out by the burn." }); }
        }
        ["burn", "soak", "snare", "daze", "hush"].forEach(function (k) { if (c.fx[k] > 0) c.fx[k]--; if (!c.fx[k]) delete c.fx[k]; });
        if (c.cd > 0 && !c.used) c.cd--;
        delete c.used;
      });
    });
    if (b.fx.burn > 0 && b.hp > 0) { b.hp = Math.max(0, b.hp - 3); lines.push({ t: "hit", txt: b.name + " smolders for 3." }); }
    ["burn", "soak", "daze"].forEach(function (k) { if (b.fx[k] > 0) b.fx[k]--; });

    acts.forEach(function (a) { if (a.c && a.act !== "snared") gainXp(a.c, 1, a.p.n, lines); });
    b.tn++;
    S.turns = (S.turns || 0) + 1;
    S.clash = { lines: lines.slice(0, 14), dmg: total, taken: taken, hits: hits.slice(0, 16), n: b.tn, k: it.k };
    S.stage = "clash";
    S.endsAt = ctx.now + dur(ctx, "clash") + Math.min(3000, Math.max(0, lines.length - 4) * 350) * (ctx.fast ? 0 : 1);
    return S;
  }
  function afterClash(S, ctx) {
    var b = S.boss;
    if (b.hp <= 0) return hallWon(S, ctx);
    var pres = presentIds(S, ctx);
    var alive = 0;
    pres.forEach(function (uid) { alive += living(S.P[uid].team).length; });
    if (!alive && pres.length) return finish(S, ctx, "defeat");
    return beginTurn(S, ctx);
  }
  function hallWon(S, ctx) {
    var b = S.boss;
    var hall = W.hallInfo(b.n);
    var lines = [];
    S.win = (S.win || 0) + 1;
    var coins = 4 + S.win;
    Object.keys(S.P).forEach(function (uid) {
      var p = S.P[uid];
      p.c += coins;
      p.team.forEach(function (c) {
        if (c.hp <= 0) c.hp = Math.max(1, Math.round(c.mx * 0.25));
        else heal(c, 0.25, 0);
        c.fx = {};
        gainXp(c, c.dealt ? 4 : 3, p.n, lines);
        delete c.dealt;
      });
    });
    S.clash = null;
    S.hw = { n: b.n, name: hall.keeper, hall: hall.name, coins: coins, lines: lines.map(function (l) { return l.txt; }).slice(0, 10), blooms: lines.filter(function (l) { return l.t === "bloom"; }).length };
    note(S, "Cleared " + hall.name + ".");
    S.stage = "hallwin";
    S.a++;
    S.endsAt = ctx.now + dur(ctx, "hallwin") + (lines.length > 3 ? 1500 : 0) * (ctx.fast ? 0 : 1);
    return S;
  }
  function finish(S, ctx, how) {
    S.stage = how;
    S.endsAt = 0;
    S.turn = "";
    S.t1 = ctx.now;
    S.a++;
    S.recap = recap(S);
    return S;
  }
  function recap(S) {
    var awards = [];
    var ids = Object.keys(S.P);
    function best(key, title, text) {
      var top = null;
      ids.forEach(function (uid) {
        var v = S.P[uid].st[key] || 0;
        if (v > 0 && (!top || v > (S.P[top].st[key] || 0))) top = uid;
      });
      if (top) awards.push({ u: top, title: title, text: text.replace("#", S.P[top].st[key]) });
    }
    best("dmg", "Heavy Hitter", "# damage dealt");
    best("guard", "Stalwart", "# guards and shields");
    best("cheer", "Heart of the Team", "# cheers and rallies");
    best("heal", "Mender", "# HP healed");
    best("cat", "Charm Ace", "# creatures caught");
    var caught = 0, seen = 0;
    Object.keys(S.dex || {}).forEach(function (id) { seen++; if (S.dex[id] >= 2) caught++; });
    return { awards: awards, halls: S.win || 0, turns: S.turns || 0, caught: caught, seen: seen, ms: Math.max(0, (S.t1 || 0) - (S.t0 || 0)) };
  }

  /* ---------- tick ---------- */
  function inputsReady(S, ctx, kind) {
    var pres = presentIds(S, ctx);
    if (!pres.length) return false;
    for (var i = 0; i < pres.length; i++) {
      var inp = ctx.inputs && ctx.inputs[pres[i]];
      if (!(inp && inp.a === S.a && inp.k === kind)) return false;
    }
    return true;
  }
  function tick(S0, ctx) {
    if (!S0 || !S0.stage || S0.stage === "lobby") return null;
    var S = clone(S0);
    var changed = syncPlayers(S, ctx);
    var now = ctx.now;
    var timeUp = typeof S.endsAt === "number" && S.endsAt > 0 && now >= S.endsAt;
    var st = S.stage;
    var next = null;
    if (st === "open") {
      if (timeUp) {
        var pres = presentIds(S, ctx);
        var q = pres.concat(pres);
        next = startCatchQueue(S, ctx, q, "open", "", false);
      }
    } else if (st === "catch") {
      var inp = ctx.inputs && ctx.inputs[S.turn];
      var turnAway = presentIds(S, ctx).indexOf(S.turn) === -1;
      if (inp && inp.a === S.a && inp.k === "toss") next = resolveToss(S, ctx, inp);
      else if (timeUp || turnAway) next = resolveToss(S, ctx, null);
    } else if (st === "result") {
      if (timeUp) { if (S.cq) S.cq.q.shift(); next = nextToss(S, ctx); }
    } else if (st === "map") {
      var fl = S.map.fl[S.map.f];
      var t = tally(S, ctx, fl.o.length);
      if (t.all || timeUp) {
        fl.p = winner(S, t.counts, 81);
        fl.v = t.counts;
        next = enterNode(S, ctx, fl.o[fl.p]);
      }
    } else if (st === "node") {
      if (timeUp) next = finishNode(S, ctx);
    } else if (st === "shop") {
      if (timeUp || inputsReady(S, ctx, "buy")) next = resolveShop(S, ctx);
    } else if (st === "event") {
      var t2 = tally(S, ctx, 2);
      if (t2.all || timeUp) next = resolveEvent(S, ctx, winner(S, t2.counts, 91));
    } else if (st === "intro") {
      if (timeUp) next = beginTurn(S, ctx);
    } else if (st === "battle") {
      if (timeUp || inputsReady(S, ctx, "act")) next = resolveTurn(S, ctx);
    } else if (st === "clash") {
      if (timeUp) next = afterClash(S, ctx);
    } else if (st === "hallwin") {
      if (timeUp) { S.hw = null; S.map.f++; next = enterFloor(S, ctx); }
    }
    if (next) return next;
    return changed ? S : null;
  }

  root.WILD_HALLS_ENGINE = {
    tick: tick,
    newRun: newRun,
    makeInst: makeInst,
    catchChance: catchChance,
    presentIds: presentIds,
    living: living,
    STAGES: STAGES,
    GAMES: GAMES,
    STATUS_NAME: STATUS_NAME,
    DUR: DUR,
    FAST: FAST,
    mulberry: mulberry
  };
})(this);
