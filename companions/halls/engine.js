/* Wild Halls engine: the whole game as pure functions over one state
   object. ES5 so any page can load it. The host phone runs it; the TV and
   other phones only read the state it writes (rooms/{CODE}/halls/s).

   E.tick(S, ctx) -> new state, or null when nothing changed.
   E.newRun(S, ctx) -> fresh run that keeps the room's bestiary.

   ctx = {
     now:      server time (ms)
     players:  [{ uid, name, joined, on }]   on=false means away
     inputs:   { uid: { a, k, v, s, q, x } } this attempt's player inputs
     cfg:      { d: cozy|standard|wild, l: 4|6, m: free|daily }
     nicks:    { uid: { s, n, at } }       nickname for team slot s
     partners: { uid: { id, sh, n, lv, xp } }  favorite carried in from last run
     gifts:    { uid: { s, to, at } }      give team slot s to player "to"
     fast:     shorter timers (tests)
     force:    { catch: bool, quality: n, shimmer: bool, bossMul: n, sight: bool, status: k }  tests only
   }

   State S (JSON):
     v, stage, a (attempt; every input window bumps it), endsAt, seed, t0,
     cfg, order [uid], P { uid: player }, map, cr (catch rounds), wm (each
     player's wild this round), sight (the room's shared Wanderer), res /
     sres (round results), node, boss, spirit, clash, win, dex { id: 1 seen |
     2 caught | 3 glint caught }, log, runs, mod (run modifier), day (daily
     trail date), fame (room hall of fame), ev (latest room event banner),
     feat (this week's featured Wanderer), goals [{id,k,n,txt,done}] (room
     goals this run), ach {goal id: times done} (room trophies, kept across
     runs), duos, bonds {"uidA|uidB": duo strikes together}, camp (the Camp
     Game in progress), cres (Camp Game results).
   Player: { n name, col color index, c coins, bag {item: count}, team [inst],
     hrt sideline hearts, lead active slot, st stats }
   Creature inst: { id, lv, xp, hp, mx, pw, sp, sh, bl, cd, bu, fx, nk
     nickname, pt partner, loan, mv learned-move index } */
(function (root) {
  "use strict";
  var W = root.WILD_HALLS || {};

  var DUR = {
    toss: 15000, sight: 16000, result: 3200, results: 4600, vote: 15000, node: 5000, shop: 20000,
    event: 15000, outcome: 5500, intro: 4200, pick: 25000, clash: 4600,
    hallwin: 7500, open: 4000, openFirst: 14000, camp: 16000, campres: 5500, reveal: 2600, huddle: 10000
  };
  var FAST = {
    toss: 6000, sight: 6000, result: 900, results: 1800, vote: 5000, node: 900, shop: 5000,
    event: 5000, outcome: 900, intro: 900, pick: 6000, clash: 1100,
    hallwin: 3000, open: 900, openFirst: 900, camp: 6000, campres: 900, reveal: 500, huddle: 300
  };
  var STAGES = ["lobby", "open", "catch", "result", "map", "node", "shop", "event", "camp", "intro", "battle", "clash", "hallwin", "victory", "defeat"];
  /* The database only knows the v3 stage names; the host mirrors new ones. */
  var MIRROR = { camp: "node" };
  function mirrorStage(st) { return MIRROR[st] || st; }
  var ACTS = ["strike", "sig", "bloom", "guard", "cheer", "item", "spirit", "wisp", "swap", "burst"];
  var GAMES = ["meter", "rhythm", "aim"];

  /* Everyone's toss meter runs from the round start plus a per-player phase,
     so the TV can draw the same meter without any extra writes. */
  function meterPhase(uid) {
    var h = 0;
    for (var i = 0; i < (uid || "").length; i++) h = (h * 31 + uid.charCodeAt(i)) >>> 0;
    return h % 2600;
  }
  function dur(ctx, k) { return (ctx && ctx.fast ? FAST : DUR)[k] || 3000; }
  /* First Trail: a little extra reading time on the screens that teach. */
  var FIRST_EXTRA = { result: 1500, results: 1500, camp: 4000, campres: 2000, intro: 5000, clash: 1500 };
  /* Playtester: First Trail and Cozy give first-timers longer catch and Camp Game windows. */
  var EASY_EXTRA = { toss: 6000, sight: 6000, camp: 6000 };
  function fdur(S, ctx, k) {
    if (ctx && ctx.fast) return dur(ctx, k);
    var cfg = (S && S.cfg) || {};
    return dur(ctx, k) + (cfg.m === "first" ? FIRST_EXTRA[k] || 0 : 0) + (cfg.m === "first" || cfg.d === "cozy" ? EASY_EXTRA[k] || 0 : 0);
  }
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
    if (c && c.nk) return c.nk;
    var b = creature(c.id);
    return (b ? b.name : c.id);
  }
  function cnick(v) {
    return String(v || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 12);
  }
  function tryRise(c, owner, lines) {
    var nxt = W.riseOf ? W.riseOf(c.id) : "";
    if (!nxt || !creature(nxt) || c.lv < (W.RISE_LV || 5)) return false;
    var was = label(c);
    var oldId = c.id;
    var mx0 = c.mx || 0, pw0 = c.pw || 0;
    c.id = nxt;
    recalc(c);
    /* recalc already adds the new max; don't also refill, or long Wild runs swing too easy. */
    /* v8: the line carries the stat jump so the TV can run the Evolve fanfare. */
    if (lines) lines.push({ t: "rise", u: owner, id: c.id, from: oldId, mx0: mx0, pw0: pw0, mx: c.mx, pw: c.pw, txt: owner + "'s " + was + " evolved into " + label(c) + "!" });
    return true;
  }
  function hasRel(S, id) {
    var rel = (S && S.rel) || [];
    for (var i = 0; i < rel.length; i++) if (rel[i] === id) return true;
    return false;
  }
  function gainXp(c, amount, owner, lines, S) {
    var XP = W.XP_AT || [0, 3, 7, 12, 18, 25];
    var max = W.MAX_LV || 6;
    if (S && hasRel(S, "trailtome")) amount += 1;
    c.xp = (c.xp || 0) + amount;
    while (c.lv < max && c.xp >= XP[c.lv]) {
      c.lv++;
      recalc(c);
      if (c.hp > 0) c.hp = Math.min(c.mx, c.hp + 2);
      if (!c.bl && c.lv >= (W.BLOOM_LV || 4)) {
        c.bl = 1;
        recalc(c);
        if (c.hp > 0) c.hp = c.mx;
        if (lines) lines.push({ t: "bloom", u: owner, id: c.id, txt: owner + "'s " + label(c) + " leveled up! New look, new move: " + (W.bloomOf ? W.bloomOf(c.id) : W.BLOOM_MOVES[(creature(c.id) || {}).typ || "ember"]).name + "." });
      } else if (lines) {
        lines.push({ t: "level", u: owner, id: c.id, txt: owner + "'s " + label(c) + " leveled up to " + c.lv + "." });
      }
      if (tryRise(c, owner, lines) && S) mark(S, c.id, 2);
    }
  }
  function living(team) {
    var out = [];
    for (var i = 0; i < (team || []).length; i++) if (team[i] && team[i].hp > 0) out.push(i);
    return out;
  }
  /* The creature a player should field against this keeper: best expected
     hit (power x type edge), healthier breaks ties. Phones preselect it and
     the engine falls back to it. */
  function bestSlot(team, btyp) {
    var best = -1, bv = -1;
    for (var i = 0; i < (team || []).length; i++) {
      var c = team[i];
      if (!c || c.hp <= 0) continue;
      var info = creature(c.id);
      var v = (c.pw || 1) * (info && btyp ? W.typeMod(info.typ, btyp) : 1) + (c.hp / Math.max(1, c.mx)) * 0.5;
      if (v > bv) { bv = v; best = i; }
    }
    return best;
  }
  function score(c) { return (c.mx || 0) + (c.pw || 0) * 4 + (c.lv || 1) * 3 + (c.sh ? 4 : 0); }

  /* ---------- players ---------- */
  function newPlayer(name, col) {
    return { n: cname(name), col: col || 0, c: 5, bag: { berry: 1, tonic: 1 }, team: [], hrt: 0, lead: 0,
      st: { dmg: 0, guard: 0, cheer: 0, heal: 0, cat: 0, ko: 0, sh: 0, as: 0, cov: 0, wan: 0 } };
  }
  function partnerInst(S, ctx, uid) {
    var pt = ctx.partners && ctx.partners[uid];
    if (!pt || !creature(pt.id)) return null;
    var lv = typeof pt.lv === "number" ? pt.lv : 2;
    var c = makeInst(pt.id, lv, pt.sh ? 1 : 0);
    if (typeof pt.xp === "number") c.xp = pt.xp;
    c.pt = 1;
    var nk = cnick(pt.n);
    if (nk) c.nk = nk;
    mark(S, pt.id, pt.sh ? 3 : 2);
    return c;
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
    if (reclaimPlayers(S, ctx)) changed = true;
    var r = rngFor(S, 77);
    var rows = (ctx.players || []).slice().sort(function (a, b) { return (a.joined || 0) - (b.joined || 0); });
    rows.forEach(function (p) {
      if (!S.P[p.uid]) {
        if (S.order.indexOf(p.uid) === -1) S.order.push(p.uid);
        S.P[p.uid] = newPlayer(p.name, (S.order.indexOf(p.uid)) % ((W.COLORS || [1]).length));
        skipStale(S, ctx, p.uid);
        if (S.stage !== "lobby") {
          var mate = partnerInst(S, ctx, p.uid);
          if (mate) {
            mate.lv = clamp(avgLevel(S), 2, W.MAX_LV || 6); recalc(mate); mate.hp = mate.mx;
            S.P[p.uid].team.push(mate);
            note(S, cname(p.name) + " joined the run with their partner " + label(mate) + ".");
          } else {
            loan(S, p.uid, r);
            note(S, cname(p.name) + " joined the run with a loaner creature.");
          }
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
  var GIFT_STAGES = ["map", "node", "shop", "event", "hallwin"];
  /* Nickname and gift requests stay in the database between runs; a new
     player record only reacts to requests made after it exists. */
  function skipStale(S, ctx, uid) {
    var p = S.P[uid];
    if (!p) return;
    if (ctx.nicks && ctx.nicks[uid]) p.nka = ctx.nicks[uid].at;
    if (ctx.gifts && ctx.gifts[uid]) p.gfa = ctx.gifts[uid].at;
  }
  function applyExtras(S, ctx) {
    var changed = false;
    Object.keys(ctx.nicks || {}).forEach(function (uid) {
      var nk = ctx.nicks[uid], p = S.P[uid];
      if (!p || !nk || nk.at === p.nka) return;
      p.nka = nk.at;
      var c = p.team[parseInt(nk.s, 10)];
      if (!c) return;
      var v = cnick(nk.n);
      if (v) c.nk = v; else delete c.nk;
      changed = true;
    });
    Object.keys(ctx.gifts || {}).forEach(function (uid) {
      var g = ctx.gifts[uid], p = S.P[uid];
      if (!p || !g || g.at === p.gfa) return;
      p.gfa = g.at;
      changed = true;
      var to = S.P[g.to];
      var s = parseInt(g.s, 10);
      var c = p.team[s];
      if (GIFT_STAGES.indexOf(S.stage) === -1 || !to || g.to === uid || !c || c.loan || p.team.length < 2 ||
          to.team.length >= (W.ROSTER_MAX || 4)) return;
      p.team.splice(s, 1);
      delete c.pt;
      c.fr = p.n;
      to.team.push(c);
      to.team = to.team.filter(function (t) { return !(t.loan && to.team.length > 1 && t !== c); });
      var txt = p.n + " gave " + label(c) + " to " + to.n + "!";
      S.ev = { t: "gift", txt: txt, at: ctx.now, u: uid, to: g.to, id: c.id };
      note(S, txt);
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
    return { d: d, l: l, m: cfg.m === "daily" ? "daily" : cfg.m === "first" ? "first" : "free" };
  }
  /* The daily trail: same seed and modifier for everyone on a given day
     (America/Chicago-ish, a fixed UTC-6 so every device agrees). */
  function dayKey(now) {
    var d = new Date((now || 0) - 6 * 3600000);
    var m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    return d.getUTCFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (dd < 10 ? "0" : "") + dd;
  }
  function dailyMod(now) {
    var mods = W.MODS || [];
    return mods.length ? mods[hashStr("mod-" + dayKey(now)) % mods.length].id : "";
  }
  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function usesTrail(S) {
    return !!(S && S.cfg && S.cfg.m !== "first" && S.cfg.l === 6);
  }
  function trailFloor(r, first) {
    var bag = ["hunt", "camp", "relic", "ambush"];
    var count = r() < 0.35 ? 2 : 3;
    var opts = [];
    if (first) opts.push({ k: "hunt" });
    while (opts.length < count) {
      var k = pick(r, bag);
      var dup = false;
      for (var i = 0; i < opts.length; i++) if (opts[i].k === k) dup = true;
      if (!dup) opts.push({ k: k });
    }
    if (opts.length === 2 && r() < 0.55) {
      var extra = pick(r, bag);
      var has = false;
      for (var e = 0; e < opts.length; e++) if (opts[e].k === extra) has = true;
      if (!has) opts.push({ k: extra });
    }
    for (var j = opts.length - 1; j > 0; j--) {
      var m = Math.floor(r() * (j + 1));
      var tmp = opts[j]; opts[j] = opts[m]; opts[m] = tmp;
    }
    return { o: opts, p: -1 };
  }
  function buildMap(S, r) {
    /* First Trail: no route at all, just one gentle keeper after camp. */
    if (S.cfg.m === "first") return { f: 0, fl: [{ h: 1 }] };
    var halls = W.hallsFor(S.cfg.l);
    var fl = [];
    /* Quick stays on the original short trail so its pace and win rates hold. */
    if (!usesTrail(S)) {
      function floor(wantRest) {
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
        fl.push(floor(i >= 2));
        fl.push({ h: h });
      });
      var spots = [];
      for (var f = 1; f < fl.length; f++) if (!fl[f].h) spots.push(f);
      var want = Math.min(spots.length, S.mod === "wander" ? 2 : 1);
      for (var w = 0; w < want; w++) {
        var at = spots.splice(Math.floor(r() * spots.length), 1)[0];
        var o = fl[at].o;
        if (o.length >= 3) {
          var can = [];
          for (var z = 0; z < o.length; z++) if (o[z].k === "patch" || o[z].k === "event") can.push(z);
          o.splice(can.length ? can[Math.floor(r() * can.length)] : 0, 1, { k: "sight" });
        } else o.splice(Math.floor(r() * (o.length + 1)), 0, { k: "sight" });
      }
      return { f: 0, fl: fl };
    }
    /* Standard / Wild: one branching trail vote before every hall. */
    halls.forEach(function (h, i) {
      fl.push(trailFloor(r, i === 0));
      fl.push({ h: h });
    });
    return { f: 0, fl: fl };
  }
  function newRun(S0, ctx) {
    var old = S0 || {};
    var cfg = normCfg(ctx.cfg);
    var day = cfg.m === "daily" ? dayKey(ctx.now) : "";
    var seed = (day ? hashStr("wild-halls-" + day) : ctx.seed != null ? ctx.seed : Math.floor(Math.random() * 2000000000)) >>> 0;
    var S = {
      v: 9, stage: "open", a: (old.a || 0) + 1, seed: seed, t0: ctx.now, cfg: cfg, day: day,
      order: [], P: {}, dex: old.dex || {}, runs: (old.runs || 0) + 1, log: [], spirit: 0, win: 0,
      turns: 0, combos: 0, duos: 0, bonds: {}, fame: (old.fame || []).slice(-8), ach: old.ach || {},
      rel: [], tbCarry: 0,
      endsAt: ctx.now + dur(ctx, old.runs ? "open" : "openFirst")
    };
    var ft = W.featured ? W.featured(ctx.now) : null;
    if (ft) S.feat = ft.id;
    var mods = W.MODS || [];
    if (mods.length) S.mod = mods[(day ? hashStr("mod-" + day) : hashStr("m" + seed)) % mods.length].id;
    S.stage = "lobby";
    syncPlayers(S, ctx);
    Object.keys(S.P).forEach(function (uid) {
      var mate = partnerInst(S, ctx, uid);
      if (mate) S.P[uid].team.push(mate);
    });
    S.stage = "open";
    var r = rngFor(S, 3);
    S.map = buildMap(S, r);
    S.goals = cfg.m === "first" ? [] : pickGoals(S, ctx);
    return S;
  }
  function pickGoals(S, ctx) {
    var list = (W.GOALS || []).slice();
    var r = rngFor(S, 5);
    var np = Math.max(1, presentIds(S, ctx).length || (ctx.players || []).length || 1);
    var out = [];
    /* Solo rooms can't fire duos or combos or cover anyone. */
    if (np === 1) list = list.filter(function (g) { return g.k !== "duos" && g.k !== "combos" && g.k !== "cov"; });
    while (out.length < 3 && list.length) {
      var g = list.splice(Math.floor(r() * list.length), 1)[0];
      var n = g.n(np);
      out.push({ id: g.id, k: g.k, n: n, txt: g.text(n), done: 0 });
    }
    return out;
  }
  function goalValue(S, k) {
    var v = 0;
    if (k === "combos") return S.combos || 0;
    if (k === "duos") return S.duos || 0;
    if (k === "camp") return S.campAll || 0;
    Object.keys(S.P || {}).forEach(function (uid) {
      var p = S.P[uid];
      if (k === "bloom") p.team.forEach(function (c) { if (c.bl && !c.pt) v++; });
      else v += (p.st && p.st[k]) || 0;
    });
    return v;
  }
  /* Room goals: when one is reached, everyone gets 3 coins and the TV cheers. */
  function checkGoals(S, ctx) {
    var hit = null;
    (S.goals || []).forEach(function (g) {
      if (g.done || goalValue(S, g.k) < g.n) return;
      g.done = 1;
      if (!S.ach) S.ach = {};
      S.ach[g.id] = (S.ach[g.id] || 0) + 1;
      Object.keys(S.P).forEach(function (uid) { S.P[uid].c += 3; });
      note(S, "Room goal: " + g.txt + "!");
      hit = g;
    });
    if (hit) S.ev = { t: "goal", txt: "Room goal done: " + hit.txt + "! +3 coins each.", at: ctx.now };
  }

  /* ---------- catching ----------
     Everyone catches at once. A swarm round hands each present player their
     own wild creature (S.wm[uid]) and they all toss together. A sighting
     round puts one rare Wanderer in front of the whole room (S.sight): the
     best toss throws the charm, and everyone else who tossed well assists. */
  function depth(S) { return S.win || 0; }
  function shimmerOdds(S) {
    var diff = W.DIFFS[S.cfg.d] || W.DIFFS.standard;
    return (S.mod === "shimmer" || S.mod === "glint" ? 3 : 1) / diff.shimmer;
  }
  function pickWild(S, bias, rare, salt, avoid) {
    var r = rngFor(S, 11 + (salt || 0));
    var d = depth(S);
    var owned = {};
    Object.keys(S.P).forEach(function (uid) { S.P[uid].team.forEach(function (c) { owned[c.id] = 1; }); });
    var bag = [];
    W.CREATURES.forEach(function (c) {
      if (c.rarity >= 3 || c.from) return;
      var w = c.rarity === 0 ? 8 : c.rarity === 1 ? 3 + d : 1 + d * 0.9;
      if (rare) w = c.rarity === 0 ? 0.5 : c.rarity === 1 ? 3 : 6;
      if (bias && c.typ === bias) w *= S.cr && S.cr.why === "victory" ? 6 : 3;
      if (owned[c.id]) w *= 0.35;
      if (avoid && avoid[c.id]) w *= 0.05;
      if (S.dex && S.dex[c.id] === 1) w *= 1.4;
      bag.push([c, w]);
    });
    var total = 0;
    bag.forEach(function (b) { total += b[1]; });
    var roll = r() * total;
    var info = bag[0][0];
    for (var i = 0; i < bag.length; i++) { roll -= bag[i][1]; if (roll <= 0) { info = bag[i][0]; break; } }
    return wildOf(S, info, r);
  }
  function wildOf(S, info, r) {
    var d = depth(S);
    var sh = r() < shimmerOdds(S) ? 1 : 0;
    var lv = clamp(1 + Math.floor(d * 0.9) + (r() < 0.35 ? 1 : 0) + (info.rarity >= 3 ? 1 : 0), 1, 5);
    var game = info.rarity >= 2 ? pick(r, ["rhythm", "aim"]) : GAMES[(S.a + Math.floor(r() * 3)) % 3];
    return { id: info.id, sh: sh, lv: lv, g: game, tx: Math.round(20 + r() * 60), ty: Math.round(25 + r() * 45), sd: Math.floor(r() * 1e6) };
  }
  function pickSighting(S, wanderOnly, feat) {
    var r = rngFor(S, 13);
    if (feat && S.feat && creature(S.feat)) return wildOf(S, creature(S.feat), r);
    var wan = W.wanderers ? W.wanderers() : [];
    var fresh = wan.filter(function (c) { return !(S.dex && S.dex[c.id] >= 2); });
    var list = fresh.length ? fresh : wan;
    var info;
    if (list.length && (wanderOnly || r() < 0.7)) info = pick(r, list);
    else {
      var rares = W.CREATURES.filter(function (c) { return c.rarity === 2; });
      info = pick(r, rares);
    }
    return wildOf(S, info, r);
  }
  function startRound(S, ctx, why, bias, rounds, mode) {
    S.cr = { why: why, b: bias || "", left: Math.max(1, rounds || 1), mode: mode || "swarm", n: 0 };
    return nextRound(S, ctx);
  }
  function nextRound(S, ctx) {
    var pres = presentIds(S, ctx);
    if (!S.cr || S.cr.left <= 0 || !pres.length) return afterCatches(S, ctx);
    S.a++;
    S.stage = "catch";
    S.tc = ctx.now;
    S.turn = "";
    S.wild = null;
    S.res = null;
    S.sres = null;
    var sight = S.cr.mode === "sight" || (ctx.force && ctx.force.sight && S.cr.why === "open" && S.cr.n === 1);
    var enc = encounterFor(S, ctx, pres, sight);
    if ((enc === "net" || enc === "pair" || enc === "shy") && !sight) {
      S.wm = null;
      S.sight = pickWild(S, S.cr.b, false, 300, {});
      S.sight.k = enc;
      if (enc === "net") S.sight.g = "net";
      if (enc === "shy") { S.sight.g = "shy"; S.sight.at = ctx.fast ? 1200 + Math.floor(rngFor(S, 77)() * 1500) : 2500 + Math.floor(rngFor(S, 77)() * 3000); }
      if (ctx.force && ctx.force.shimmer) S.sight.sh = 1;
      mark(S, S.sight.id, 1);
      sight = true;
    } else if (sight) {
      S.wm = null;
      S.sight = pickSighting(S, S.cr.mode === "sight" && (S.cr.why === "sight" || S.cr.why === "victory"), S.cr.why === "victory");
      if (enc === "shy") { S.sight.k = "shy"; S.sight.g = "shy"; S.sight.at = ctx.fast ? 1200 + Math.floor(rngFor(S, 77)() * 1500) : 2500 + Math.floor(rngFor(S, 77)() * 3000); }
      if (ctx.force && ctx.force.shimmer) S.sight.sh = 1;
      mark(S, S.sight.id, 1);
    } else {
      S.sight = null;
      S.wm = {};
      var avoid = {};
      pres.forEach(function (uid, i) {
        var w = pickWild(S, S.cr.b, !!(S.cr && S.cr.rare) || !!S.rareNext, 200 + i * 17, avoid);
        avoid[w.id] = 1;
        if (ctx.force && ctx.force.shimmer) w.sh = 1;
        mark(S, w.id, 1);
        S.wm[uid] = w;
      });
    }
    S.endsAt = ctx.now + fdur(S, ctx, sight ? "sight" : "toss");
    return S;
  }
  /* v5c encounters: a group net or a pair on some wild patches, a skittish
     creature on some sightings. Never in the First Trail. */
  function encounterFor(S, ctx, pres, sight) {
    if (ctx.force && ctx.force.enc) {
      var fe = ctx.force.enc;
      if (fe === "shy" && sight) return "shy";
      if ((fe === "net" || fe === "pair") && !sight && pres.length >= (fe === "pair" ? 2 : 1)) return fe;
      if (fe === "shyp" && !sight) return "shy";
      return "";
    }
    if (S.cfg.m === "first" || !S.cr) return "";
    var r = rngFor(S, 73);
    if (!sight && S.cr.why === "patch" && pres.length >= 2 && r() < 0.45) { var x = r(); return x < 0.4 ? "net" : x < 0.8 ? "pair" : "shy"; }
    if (sight && S.cr.why !== "victory" && r() < 0.35) return "shy";
    return "";
  }
  function catchChance(S, q, wild, item) {
    var info = creature(wild.id) || { rarity: 0 };
    var diff = W.DIFFS[S.cfg.d] || W.DIFFS.standard;
    var cap = info.rarity >= 3 ? 0.5 : info.rarity === 2 ? 0.56 : info.rarity === 1 ? 0.74 : 0.9;
    if (wild.sh) cap *= (W.GLINT_CATCH || 0.62);
    var p = 0.08 + (clamp(q, 0, 100) / 100) * (cap - 0.08);
    if (item === "berry") p += 0.15;
    if (item === "gilded") p += 0.28;
    p += diff.catchBonus;
    if (S.mod === "sharp") p += 0.08;
    if (S.cfg && S.cfg.m === "first") p += 0.2;
    return clamp(p, 0.03, 0.97);
  }
  function addToTeam(S, uid, inst, lines) {
    var p = S.P[uid];
    var max = W.ROSTER_MAX || 4;
    var nm = label(inst);
    if (p.team.length < max) { p.team.push(inst); return "joined"; }
    var weakest = -1;
    for (var i = 0; i < p.team.length; i++) {
      if (p.team[i].pt) continue;
      if (weakest === -1 || score(p.team[i]) < score(p.team[weakest]) || (p.team[i].loan && !p.team[weakest].loan)) weakest = i;
    }
    if (weakest !== -1 && (p.team[weakest].loan || score(inst) > score(p.team[weakest]))) {
      var gone = label(p.team[weakest]);
      p.team[weakest] = inst;
      lines.push(nm + " took " + gone + "'s spot. " + gone + " heads home happy.");
      return "swapped";
    }
    p.c += 2;
    if (p.team[0]) gainXp(p.team[0], 2, p.n, null);
    lines.push("The team is full, so " + nm + " waves and wanders off. +2 coins, +2 XP.");
    return "released";
  }
  /* Funny one-liners the TV reads out over the results grid. # = name. */
  var QUIPS = {
    perfect: ["# landed a PERFECT throw. Show-off.", "# didn't even look. Perfect.", "The crowd goes wild for #!", "# has done this before."],
    ok: ["# made it look easy.", "Got it! # does a little dance.", "# whispers 'welcome to the team'.", "Snack bribery works for #."],
    close: ["SO close, #!", "It wriggled free from #'s throw at the last second.", "# nearly had it. Nearly.", "It winked at # and ran."],
    whiff: ["# threw it at a tree.", "Was that a throw, #?", "# hit themself with the throw.", "The wild creature laughed at #."],
    none: ["# was busy with snacks.", "# forgot to throw. It got bored.", "# was still reading the rules.", "# blinked and it was gone."],
    rebound: ["#'s perfect throw bounced over and helped!", "A lucky bounce off #'s throw!"]
  };
  function quip(r, key, name) { return pick(r, QUIPS[key]).replace("#", name); }
  function tossOf(S, ctx, uid) {
    var inp = ctx.inputs && ctx.inputs[uid];
    if (!(inp && inp.a === S.a && inp.k === "toss")) return null;
    var q = typeof inp.q === "number" ? clamp(Math.round(inp.q), 0, 100) : 0;
    if (ctx.force && typeof ctx.force.quality === "number") q = ctx.force.quality;
    return { q: q, x: inp.x === "berry" || inp.x === "gilded" ? inp.x : "" };
  }
  function useItem(p, x) {
    if (!x || !p || !(p.bag[x] > 0)) return "";
    p.bag[x]--;
    return x;
  }
  function gotOne(S, uid, w, lines) {
    var p = S.P[uid];
    var inst = makeInst(w.id, w.lv, w.sh);
    var how = addToTeam(S, uid, inst, lines);
    p.c += 1;
    p.st.cat++;
    if (w.sh) p.st.sh++;
    if ((creature(w.id) || {}).rarity >= 3) p.st.wan = (p.st.wan || 0) + 1;
    mark(S, w.id, w.sh ? 3 : 2);
    return how;
  }
  function resolveRound(S, ctx) {
    var r = rngFor(S, 21);
    var forced = ctx.force && typeof ctx.force.catch === "boolean" ? ctx.force.catch : null;
    if (S.sight) return resolveSighting(S, ctx, r, forced);
    var res = {};
    var ids = Object.keys(S.wm || {}).filter(function (uid) { return S.P[uid]; });
    var perfect = "";
    ids.forEach(function (uid) {
      var t = tossOf(S, ctx, uid);
      if (t && t.q >= 90 && !perfect) perfect = uid;
    });
    ids.forEach(function (uid) {
      var p = S.P[uid], w = S.wm[uid];
      var t = tossOf(S, ctx, uid);
      var lines = [];
      var o = { ok: 0, id: w.id, sh: w.sh, q: t ? t.q : 0, x: "", miss: t ? 0 : 1, lines: lines };
      if (t) {
        o.x = useItem(p, t.x);
        var ok = r() < catchChance(S, t.q, w, o.x);
        if (forced !== null) ok = forced;
        if (!ok && forced === null && perfect && perfect !== uid && t.q >= 40 && r() < 0.5) {
          ok = true;
          o.rb = perfect;
        }
        if (ok) { o.ok = 1; o.how = gotOne(S, uid, w, lines); }
      }
      var key = !t ? "none" : o.rb ? "rebound" : o.ok ? (t.q >= 90 ? "perfect" : "ok") : t.q >= 60 ? "close" : t.q < 25 ? "whiff" : "close";
      o.j = quip(r, key, key === "rebound" ? S.P[o.rb].n : p.n);
      res[uid] = o;
    });
    S.res = res;
    if (!S.hl) S.hl = {};
    ids.forEach(function (uid) { var o = res[uid]; if (o.ok && (!S.hl.toss || o.q > S.hl.toss.q)) S.hl.toss = { u: uid, q: o.q, id: o.id, sh: o.sh ? 1 : 0 }; });
    S.stage = "result";
    S.rt = ctx.now;
    /* Slow-motion "will it hold?" reveal when anyone tossed at a rare. */
    S.slow = ids.some(function (uid) { return res[uid].q > 0 && ((creature(res[uid].id) || {}).rarity >= 2 || res[uid].sh); }) ? 1 : 0;
    S.rv = S.slow ? dur(ctx, "reveal") : 0;
    S.endsAt = ctx.now + fdur(S, ctx, ids.length > 1 ? "results" : "result") + (S.slow ? dur(ctx, "reveal") : 0);
    return S;
  }
  function finishSight(S, ctx, o) {
    S.sres = o;
    S.stage = "result";
    S.rt = ctx.now;
    S.slow = o.q > 0 || o.ok ? 1 : 0;
    S.rv = S.slow ? dur(ctx, "reveal") : 0;
    S.endsAt = ctx.now + fdur(S, ctx, "results") + (S.slow ? dur(ctx, "reveal") : 0);
    return S;
  }
  function resolveEncounter(S, ctx, r, forced) {
    var w = S.sight;
    var info = creature(w.id) || { name: w.id, rarity: 1 };
    var pres = presentIds(S, ctx);
    var tosses = [];
    pres.forEach(function (uid) {
      var t = tossOf(S, ctx, uid);
      if (t) tosses.push({ u: uid, q: t.q, x: useItem(S.P[uid], t.x) });
    });
    tosses.sort(function (a, b) { return b.q - a.q || S.order.indexOf(a.u) - S.order.indexOf(b.u); });
    var lines = [];
    var o = { k: w.k, ok: 0, u: tosses.length ? tosses[0].u : "", id: w.id, sh: w.sh, q: tosses.length ? tosses[0].q : 0, as: [], ch: 0, n: tosses.length, lines: lines, j: "", got: [] };
    var diff = W.DIFFS[S.cfg.d] || W.DIFFS.standard;
    if (w.k === "net") {
      var sum = 0, held = [];
      tosses.forEach(function (t) { sum += t.q; if (t.q >= 50) held.push(t.u); });
      var avg = pres.length ? sum / pres.length : 0;
      var chance = clamp(0.1 + 0.75 * avg / 100 + (held.length === pres.length && pres.length > 1 ? 0.1 : 0) + diff.catchBonus + (S.mod === "sharp" ? 0.08 : 0), 0.05, 0.92);
      var ok = forced !== null ? forced : r() < chance;
      o.ch = Math.round(chance * 100); o.q = Math.round(avg); o.as = held;
      if (ok && held.length) {
        o.ok = 1;
        held.forEach(function (uid) { gotOne(S, uid, w, lines); });
        o.got = held.slice();
        o.j = "The net holds! " + held.length + " " + info.name + (held.length === 1 ? "" : "s") + " caught at once.";
      } else {
        tosses.forEach(function (t) { S.P[t.u].c += 1; });
        o.j = held.length ? "The net slips! Hold on longer together next time." : "Nobody held the net long enough!";
        lines.push("Everyone who pulled picks up a coin.");
      }
    } else if (w.k === "pair") {
      var a1 = tosses[0], a2 = tosses[1];
      if (!a1 || !a2) {
        tosses.forEach(function (t) { S.P[t.u].c += 1; });
        o.j = "It takes two! Only one throw, and the pair skips away together.";
      } else {
        var ch2 = clamp(catchChance(S, (a1.q + a2.q) / 2, w, a1.x || a2.x) - (a2.q < 40 ? 0.3 : 0), 0.03, 0.9);
        var ok2 = forced !== null ? forced : r() < ch2;
        o.u2 = a2.u; o.q2 = a2.q; o.ch = Math.round(ch2 * 100);
        if (ok2) {
          o.ok = 1;
          gotOne(S, a1.u, w, lines);
          gotOne(S, a2.u, w, lines);
          o.got = [a1.u, a2.u];
          o.j = S.P[a1.u].n + " and " + S.P[a2.u].n + " catch the pair together! One each.";
        } else {
          tosses.forEach(function (t) { S.P[t.u].c += 1; });
          o.j = "The pair bolts! " + (a2.q < 40 ? S.P[a2.u].n + "'s throw was the weak link." : "So close.");
        }
      }
    } else {
      /* shy: a toss with q 0 means that phone touched the screen too early and spooked it */
      var spooked = tosses.filter(function (t) { return t.q <= 0; });
      var good = tosses.filter(function (t) { return t.q > 0; });
      o.sp = spooked.map(function (t) { return t.u; });
      if (!good.length) {
        o.j = spooked.length ? "Spooked! " + info.name + " vanishes into the ferns." : info.name + " tiptoes away. Nobody threw!";
      } else {
        var lead = good[0];
        var helpers = good.slice(1).filter(function (t) { return t.q >= 50; });
        var ch3 = clamp(catchChance(S, lead.q, w, lead.x) + 0.08 * helpers.length - 0.25 * spooked.length, 0.03, 0.92);
        var ok3 = forced !== null ? forced : r() < ch3;
        o.u = lead.u; o.q = lead.q; o.ch = Math.round(ch3 * 100); o.as = helpers.map(function (t) { return t.u; });
        helpers.forEach(function (t) { var hp = S.P[t.u]; hp.st.as = (hp.st.as || 0) + 1; hp.c += ok3 ? 2 : 0; });
        if (ok3) { o.ok = 1; gotOne(S, lead.u, w, lines); o.got = [lead.u]; o.j = "Shhh... " + S.P[lead.u].n + " catches it before it can blink!"; }
        else o.j = spooked.length ? S.P[spooked[0].u].n + " moved too soon and spooked it!" : info.name + " darts off at the last second.";
      }
      good.forEach(function (t) { if (!o.ok) S.P[t.u].c += 1; });
      if (o.ok) lines.push("Assists: +2 coins for each helper.");
    }
    return finishSight(S, ctx, o);
  }
  function resolveSighting(S, ctx, r, forced) {
    var w = S.sight;
    if (w.k) return resolveEncounter(S, ctx, r, forced);
    var info = creature(w.id) || { name: w.id, rarity: 2 };
    var pres = presentIds(S, ctx);
    var tosses = [];
    pres.forEach(function (uid) {
      var t = tossOf(S, ctx, uid);
      if (t) tosses.push({ u: uid, q: t.q, x: useItem(S.P[uid], t.x) });
    });
    tosses.sort(function (a, b) { return b.q - a.q || S.order.indexOf(a.u) - S.order.indexOf(b.u); });
    var lines = [];
    var o = { ok: 0, u: "", id: w.id, sh: w.sh, q: 0, as: [], ch: 0, n: tosses.length, lines: lines, j: "" };
    if (!tosses.length) {
      o.j = info.name + " drifts away. Nobody threw!";
    } else {
      var lead = tosses[0];
      var helpers = tosses.slice(1).filter(function (t) { return t.q >= 50; });
      var chance = catchChance(S, lead.q, w, lead.x) + 0.08 * helpers.length;
      tosses.slice(1).forEach(function (t) { if (t.x) chance += 0.05; });
      chance = clamp(chance, 0.03, 0.92);
      var ok = r() < chance;
      if (forced !== null) ok = forced;
      o.u = lead.u; o.q = lead.q; o.ch = Math.round(chance * 100);
      o.as = helpers.map(function (t) { return t.u; });
      helpers.forEach(function (t) {
        var hp = S.P[t.u];
        hp.st.as = (hp.st.as || 0) + 1;
        hp.c += ok ? 2 : 1;
        var lead2 = hp.team[0];
        if (lead2 && ok) gainXp(lead2, 2, hp.n, null);
      });
      if (ok) {
        o.ok = 1;
        o.how = gotOne(S, lead.u, w, lines);
        o.j = helpers.length ? S.P[lead.u].n + " lands it with " + helpers.length + (helpers.length === 1 ? " assist" : " assists") + "! The room cheers." : S.P[lead.u].n + " catches " + info.name + " all alone!";
        if (helpers.length) lines.push("Assists: +2 coins and +2 XP for each helper.");
      } else {
        tosses.forEach(function (t) { if (!helpers.some(function (h) { return h.u === t.u; })) S.P[t.u].c += 1; });
        o.j = info.name + " slips into the mist... and leaves glittering coins behind.";
        lines.push("Everyone who threw picks up a coin or two.");
      }
    }
    S.sres = o;
    S.stage = "result";
    S.rt = ctx.now;
    S.slow = o.q > 0 || o.ok ? 1 : 0;
    S.rv = S.slow ? dur(ctx, "reveal") : 0;
    S.endsAt = ctx.now + fdur(S, ctx, "results") + (S.slow ? dur(ctx, "reveal") : 0);
    return S;
  }
  function afterCatches(S, ctx) {
    var why = S.cr ? S.cr.why : "open";
    S.cr = null;
    S.turn = "";
    S.wild = null;
    S.wm = null;
    S.sight = null;
    S.res = null;
    S.sres = null;
    if (why === "open") {
      var r = rngFor(S, 31);
      Object.keys(S.P).forEach(function (uid) { if (!S.P[uid].team.length) loan(S, uid, r); });
      if (S.cfg.m === "first") return startCamp(S, ctx);
      return enterFloor(S, ctx);
    }
    if (why === "victory") {
      if (campDue(S)) return startCamp(S, ctx);
      return enterFloor(S, ctx);
    }
    if (why === "hunt") return finishNode(S, ctx);
    return finishNode(S, ctx);
  }

  /* ---------- between halls ----------
     After a hall: the creatures it kept come out (a victory swarm, biased to
     the type that beats the next keeper). Halfway up, this week's featured
     Wanderer shows up instead. On some halls the team then makes camp and
     plays a Camp Game together, with the camp cart open while they wait. */
  function nextHallInfo(S) {
    for (var f = S.map.f; f < S.map.fl.length; f++) if (S.map.fl[f].h) return W.hallInfo(S.map.fl[f].h);
    return null;
  }
  function counterType(typ) {
    var best = "";
    (W.TYPE_ORDER || []).forEach(function (t) { if (!best && W.typeMod(t, typ) > 1) best = t; });
    return best;
  }
  function midHall(S) { return S.cfg.l === 4 ? 2 : 3; }
  function campDue(S) { if (S.cfg.m === "first") return false; return S.cfg.l === 4 ? S.win === 1 : S.win === 2 || S.win === 4; }
  function afterHall(S, ctx) {
    S.hw = null;
    S.map.f++;
    var nh = nextHallInfo(S);
    if (!nh || !presentIds(S, ctx).length) return enterFloor(S, ctx);
    if (S.win === midHall(S) && S.feat) {
      S.cr = null;
      var R = startRound(S, ctx, "victory", "", 1, "sight");
      return R;
    }
    var bias = counterType(nh.typ);
    var R2 = startRound(S, ctx, "victory", bias, 1, "swarm");
    if (R2.cr) R2.cr.nk = nh.n;
    return R2;
  }
  var CART = ["snack", "tonic", "seed", "berry"];
  function startCamp(S, ctx) {
    var r = rngFor(S, 101);
    var games = W.CAMP_GAMES || [{ id: "meter" }];
    var g = games[(S.win + Math.floor(r() * games.length)) % games.length];
    S.a++;
    S.stage = "camp";
    S.camp = { g: g.id, n: S.win, tx: Math.round(20 + r() * 60), ty: Math.round(25 + r() * 45), sd: Math.floor(r() * 1e6), cart: CART.slice() };
    S.cres = null;
    /* Campfire Drums needs the count-in plus four beats, even if the first tap is late. */
    S.endsAt = ctx.now + fdur(S, ctx, "camp") + (g.id === "rhythm" ? (ctx && ctx.fast ? 1800 : 5000) : 0);
    return S;
  }
  function campInput(S, ctx, uid) {
    var inp = ctx.inputs && ctx.inputs[uid];
    if (!(inp && inp.a === S.a && inp.k === "vote")) return null;
    var rawQ = inp.q;
    if (typeof rawQ !== "number") rawQ = parseInt(rawQ, 10);
    if (typeof rawQ !== "number" || rawQ !== rawQ) return null;
    var q = clamp(Math.round(rawQ), 0, 100);
    if (ctx.force && typeof ctx.force.quality === "number") q = ctx.force.quality;
    return { q: q, buy: CART.indexOf(inp.v) !== -1 ? inp.v : "" };
  }
  function resolveCamp(S, ctx) {
    var pres = presentIds(S, ctx);
    var rows = [];
    var lines = [];
    pres.forEach(function (uid) {
      var t = campInput(S, ctx, uid);
      var p = S.P[uid];
      if (t && t.buy) {
        var it = W.ITEMS[t.buy], cost = price(S, t.buy);
        if (it && p.c >= cost) {
          p.c -= cost;
          if (t.buy === "snack") p.team.forEach(function (c) { gainXp(c, 3, p.n, null); });
          else p.bag[t.buy] = (p.bag[t.buy] || 0) + 1;
          lines.push(p.n + " bought a " + it.name + ".");
        }
      }
      rows.push({ u: uid, q: t ? t.q : -1 });
    });
    rows.sort(function (a, b) { return b.q - a.q || S.order.indexOf(a.u) - S.order.indexOf(b.u); });
    var played = rows.filter(function (x) { return x.q >= 0; });
    var prizes = [];
    var topQ = played.length ? played[0].q : -1;
    var tiedTop = [];
    played.forEach(function (row) { if (row.q === topQ) tiedTop.push(row); });
    var secondQ = -1;
    played.forEach(function (row) { if (row.q < topQ && row.q > secondQ) secondQ = row.q; });
    played.forEach(function (row) {
      var p = S.P[row.u];
      var prize = "";
      /* Everyone who plays grows; the podium gets something extra. A solo
         camper wins by score instead of by place. Tied top scores share 1st. */
      p.team.forEach(function (c) { gainXp(c, row.q >= 60 ? 2 : 1, p.n, null); });
      if (played.length > 1 ? row.q === topQ : row.q >= 80) { p.bag.gilded = (p.bag.gilded || 0) + 1; p.c += 2; prize = "gilded"; }
      else if (played.length > 1 ? (tiedTop.length === 1 && row.q === secondQ) : row.q >= 50) { p.bag.berry = (p.bag.berry || 0) + 1; p.c += 1; prize = "berry"; }
      else { p.c += 1; prize = "coin"; }
      prizes.push({ u: row.u, q: row.q, pr: prize });
    });
    if (played.length && played.length === pres.length && played.every(function (x) { return x.q >= 60; })) S.campAll = 1;
    var top = played[0];
    var winLine = "Nobody played. The campfire is sad.";
    if (top && played.length === 1) winLine = "You scored " + top.q + "!";
    else if (top && tiedTop.length > 1) {
      winLine = "It's a tie! " + tiedTop.map(function (row) { return S.P[row.u].n; }).join(" and ") + (tiedTop.length === 2 ? " both scored " : " each scored ") + topQ + ".";
    } else if (top) winLine = S.P[top.u].n + " wins the Camp Game with " + top.q + "!";
    S.cres = {
      g: S.camp ? S.camp.g : "meter", rows: prizes, miss: rows.filter(function (x) { return x.q < 0; }).map(function (x) { return x.u; }),
      j: winLine, tie: tiedTop.length > 1 ? 1 : 0,
      lines: lines.slice(0, 6)
    };
    S.camp = null;
    S.stage = "node";
    S.node = { k: "camp", lines: [S.cres.j].concat(lines.slice(0, 4)) };
    S.cdone = 1;
    S.endsAt = ctx.now + fdur(S, ctx, "campres");
    return S;
  }

  /* ---------- route ---------- */
  function enterFloor(S, ctx) {
    var fl = S.map.fl[S.map.f];
    if (!fl) return finish(S, ctx, "victory");
    S.node = null;
    if (fl.h) return startHall(S, ctx, fl.h);
    if (fl.lin && fl.o && fl.o.length) {
      fl.p = 0;
      return enterNode(S, ctx, fl.o[0]);
    }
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
    /* Clean tie-break: lowest option index wins, so the table can see the rule. */
    void salt;
    return ties[0];
  }
  function heal(c, frac, revive) {
    if (c.cap) return 0;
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
  function grantRelic(S, r) {
    var pool = ["heartstone", "sparkcoil", "wildmark", "trailtome"];
    var have = {};
    (S.rel || []).forEach(function (id) { have[id] = 1; });
    var left = pool.filter(function (id) { return !have[id]; });
    if (!left.length) left = pool;
    var id = left[Math.floor((r ? r() : 0) * left.length)];
    if (!S.rel) S.rel = [];
    if (S.rel.indexOf(id) === -1) S.rel.push(id);
    var info = (W.RELICS && W.RELICS[id]) || { name: id, text: "" };
    if (id === "heartstone") {
      eachInst(S, function (c) {
        c.bh = (c.bh || 0) + (Object.keys(S.P || {}).length >= 5 ? 1 : 2);
        recalc(c);
      });
    }
    if (S.node) S.node.lines.push("Relic Shrine: " + info.name + ". " + info.text + ".");
    S.ev = { t: "relic", txt: "Relic: " + info.name, at: 0 };
    return id;
  }
  function resolveAmbush(S, r) {
    eachInst(S, function (c, uid) {
      if (c.hp > 0) c.hp = Math.max(1, c.hp - Math.max(1, Math.ceil(c.mx * 0.06)));
      gainXp(c, Object.keys(S.P || {}).length >= 5 ? 2 : 4, S.P[uid].n, null, S);
    });
    var lines = ["Risky Ambush: the party takes light chip damage and every creature gains 4 XP."];
    if (r() < 0.55) {
      var id = grantRelic(S, r);
      var info = (W.RELICS && W.RELICS[id]) || { name: id };
      lines.push("The ambush drops a relic: " + info.name + ".");
    } else {
      lines.push("A rare trail mark remains. Rare Hunt odds stay high on the next catch.");
      S.rareNext = 1;
    }
    if (S.node) S.node.lines = lines.concat(S.node.lines || []);
  }
  function enterNode(S, ctx, opt) {
    S.node = { k: opt.k, t: opt.t || "", e: opt.e || "", lines: [] };
    if (opt.k === "patch") return startRound(S, ctx, "patch", opt.t, S.mod === "swarm" ? 2 : 1, "swarm");
    if (opt.k === "sight") return startRound(S, ctx, "sight", "", 1, "sight");
    if (opt.k === "hunt") {
      var huntN = presentIds(S, ctx).length <= 3 ? 2 : 1;
      var hunt = startRound(S, ctx, "hunt", "", huntN, "swarm");
      if (hunt.cr) hunt.cr.rare = 1;
      S.rareNext = 0;
      return hunt;
    }
    if (opt.k === "camp") {
      var big = Object.keys(S.P || {}).length >= 5;
      eachInst(S, function (c) { heal(c, big ? 0.55 : 0.85, big ? 0.4 : 0.75); c.fx = {}; });
      S.tbCarry = Math.min(100, (S.tbCarry || 0) + (big ? 12 : 25));
      S.node.lines.push("Campfire Heal: the team rests. HP returns, KO'd creatures revive, and Team Burst gains 20.");
      S.stage = "node";
      S.endsAt = ctx.now + dur(ctx, "node");
      return S;
    }
    if (opt.k === "relic") {
      grantRelic(S, rngFor(S, 44));
      S.stage = "node";
      S.endsAt = ctx.now + dur(ctx, "node");
      return S;
    }
    if (opt.k === "ambush") {
      resolveAmbush(S, rngFor(S, 45));
      S.stage = "node";
      S.endsAt = ctx.now + dur(ctx, "node");
      return S;
    }
    if (opt.k === "grove") {
      var kind = S.mod === "kind";
      eachInst(S, function (c) { heal(c, kind ? 1 : 0.6, kind ? 1 : 0.5); c.fx = {}; });
      eachInst(S, function (c, uid) { gainXp(c, 1, S.P[uid].n, null, S); });
      S.node.lines.push("The team rests under the old trees. Everyone heals, and resting creatures wake up.");
      S.stage = "node";
      S.endsAt = ctx.now + dur(ctx, "node");
      return S;
    }
    if (opt.k === "trader") {
      S.a++;
      S.node.items = ["berry", "gilded", "tonic", "seed", "snack"];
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
    if (S.cdone) { S.cdone = 0; S.cres = null; return enterFloor(S, ctx); }
    S.map.f++;
    return enterFloor(S, ctx);
  }
  function price(S, id) {
    var it = W.ITEMS[id];
    if (!it) return 99;
    return Math.max(1, it.price - (S && S.mod === "bargain" ? 1 : 0));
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
      var cost = price(S, it.id);
      while (bought < qty && p.c >= cost) {
        p.c -= cost;
        if (it.id === "snack") p.team.forEach(function (c) { gainXp(c, 3, p.n, null); });
        else p.bag[it.id] = (p.bag[it.id] || 0) + 1;
        bought++;
      }
      if (bought) lines.push(p.n + " bought " + (bought > 1 ? bought + " " : "a ") + it.name + (bought > 1 ? "s" : "") + ".");
    });
    if (!lines.length) lines.push("The trader tips their hat. Maybe next time.");
    S.node.lines = lines;
    S.stage = "node";
    S.endsAt = ctx.now + dur(ctx, "node");
    return S;
  }
  function evInfo(id) {
    for (var i = 0; i < W.EVENTS.length; i++) if (W.EVENTS[i].id === id) return W.EVENTS[i];
    return null;
  }
  function resolveEvent(S, ctx, choice, counts) {
    var r = rngFor(S, 41);
    var ev = S.node.e;
    var lines = [];
    var pres = presentIds(S, ctx);
    S.node.c = choice;
    counts = counts || [];
    var uni = pres.length >= 2 && counts[choice] === pres.length;
    S.node.vc = counts;
    S.node.uni = uni ? 1 : 0;
    function each(fn) { pres.forEach(function (uid) { fn(S.P[uid], uid); }); }
    if (uni && ev !== "tracks") { each(function (p) { p.c += 1; }); lines.push("Everyone agreed! +1 coin each for team spirit."); }
    if (ev === "giant") {
      if (choice === 0) { each(function (p) { p.c += 3; }); lines.push("Everyone tiptoes past, and finds coins it dropped. +3 coins each."); }
      else if (r() < 0.6) { eachInst(S, function (c, uid) { gainXp(c, 3, S.P[uid].n, lines, S); }); lines.unshift("The giant yawns, stretches, and shows the team a few tricks. +3 XP for every creature."); }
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
          if (r() < 0.5) { p.bag.gilded = (p.bag.gilded || 0) + 1; lines.push(p.n + " found a Gold lure."); }
          else lines.push(p.n + " found only straw.");
        });
      }
    } else if (ev === "tracks") {
      if (choice === 0) {
        if (pres.length) {
          S.node.lines = ["The whole team follows the tracks to something rare..."];
          return startRound(S, ctx, "event", "", 1, "sight");
        }
      }
      each(function (p) { p.c += 2; });
      lines.push("The team keeps to the path and finds a few coins. +2 each.");
    } else if (ev === "post") {
      if (choice === 0) {
        eachInst(S, function (c, uid) { if (c.hp > 0) { c.hp = Math.max(1, c.hp - Math.ceil(c.mx * 0.15)); gainXp(c, 4, S.P[uid].n, lines, S); } });
        lines.unshift("A hard workout. Every creature takes a few bumps and gains 4 XP.");
      } else { eachInst(S, function (c) { heal(c, 0.25, 0); }); lines.push("A good stretch. Every creature heals a little."); }
    } else if (ev === "bridge") {
      if (choice === 0) {
        if (uni || pres.length === 1) { each(function (p) { p.c += 2; }); eachInst(S, function (c, uid) { gainXp(c, 3, S.P[uid].n, lines, S); }); lines.unshift("Perfectly in step! The bridge barely sways. +2 coins each and +3 XP for every creature."); }
        else { eachInst(S, function (c, uid) { if (c.hp > 0) { c.hp = Math.max(1, c.hp - Math.ceil(c.mx * 0.15)); gainXp(c, 2, S.P[uid].n, lines, S); } }); lines.unshift("Not everyone wanted to cross... the bridge bounces wildly. Creatures get bumped, but gain 2 XP."); }
      } else { eachInst(S, function (c) { heal(c, 0.15, 0); }); lines.push("A long, pretty walk. Every creature heals a little."); }
    } else if (ev === "egg") {
      if (choice === 0) {
        each(function (p) { p.c += 2; });
        var lucky = pres.length ? pick(r, pres) : "";
        if (lucky) { S.P[lucky].bag.seed = (S.P[lucky].bag.seed || 0) + 1; lines.push("The parent swoops down, grateful. +2 coins each, and " + S.P[lucky].n + " gets a Revive."); }
      } else if (pres.length) {
        var who = pick(r, pres);
        var cm = W.CREATURES.filter(function (c) { return c.rarity <= 1; });
        var hatch = wildOf(S, pick(r, cm), r);
        var hl2 = [];
        gotOne(S, who, hatch, hl2);
        lines.push("Everyone huddles around it... it HATCHES! " + (creature(hatch.id) || {}).name + " picks " + S.P[who].n + "!");
        hl2.forEach(function (l) { lines.push(typeof l === "string" ? l : l.txt); });
      }
    } else if (ev === "storm") {
      if (choice === 0) { eachInst(S, function (c) { heal(c, 0.3, 0); }); lines.push("Cozy and dry under the big tree. Every creature heals."); }
      else if (choice === 1) {
        if (pres.length && r() < 0.55) { S.node.lines = ["Something rare is sheltering in the cave too..."]; return startRound(S, ctx, "event", "", 1, "sight"); }
        each(function (p) { p.c += 2; }); lines.push("The cave is empty, but sparkly. +2 coins each.");
      } else { S.spStart = 2; lines.push("Soaked and laughing! The team starts the next hall with 2 spirit."); }
    } else if (ev === "doors") {
      if (choice === 0) {
        if (r() < 0.5) { each(function (p) { p.c += 5; }); lines.push("Treasure! +5 coins each."); }
        else { each(function (p) { p.c = Math.max(0, p.c - 2); }); lines.push("Empty... and the door charges a toll. -2 coins each."); }
      } else { each(function (p, uid) { if (p.team[0]) gainXp(p.team[0], 5, p.n, lines); }); lines.unshift("A quiet library of old battles. Every lead creature gains 5 XP."); }
    } else if (ev === "fire") {
      if (choice === 0) { S.kStart = 1; lines.push("The stories are SO scary that word reaches the next boss. It starts the fight jumpy (dazed)."); }
      else { S.spStart = 2; lines.push("Everyone sings along. The team starts the next hall with 2 spirit."); }
    } else if (ev === "shrooms") {
      if (choice === 0) {
        if (r() < 0.55) { eachInst(S, function (c) { c.bh = (c.bh || 0) + 2; recalc(c); if (c.hp > 0) c.hp = Math.min(c.mx, c.hp + 2); }); lines.push("Delicious! Every creature gets +2 max HP for the run."); }
        else { eachInst(S, function (c) { if (c.hp > 0) c.hp = Math.max(1, c.hp - 3); }); lines.push("Ugh. Tummy aches all round. Everyone loses a little HP."); }
      } else { each(function (p) { p.bag.berry = (p.bag.berry || 0) + 1; }); lines.push("Mushrooms make great bait. A Berry for everyone."); }
    }
    S.node.lines = lines.map(function (l) { return typeof l === "string" ? l : l.txt; }).slice(0, 8);
    S.stage = "node";
    S.endsAt = ctx.now + dur(ctx, "outcome");
    return S;
  }

  /* ---------- halls ---------- */
  /* Keeper lines for the TV speech bubble. # = a player, @ = a creature. */
  function say(S, kind, who, what) {
    var b = S.boss;
    var hall = b ? W.hallInfo(b.n) : null;
    var list = hall && hall.say && hall.say[kind];
    if (!list || !list.length) return "";
    var r = rngFor(S, 131 + (b.tn || 0));
    return pick(r, list).replace("#", who || "friend").replace("@", what || "that one");
  }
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
    /* Groups catch more and land team combos, so group keepers are tougher;
       solo trainers get a gentler keeper. Tuned with the balance sim. */
    var T = W.GRP || { h0: 1.25, hn: 0.14, p0: 1.0, pn: 0.2 };
    var G = { hp: T.h0 + T.hn * np, pw: T.p0 + T.pn * np };
    var soloEase = np === 1 ? (S.cfg.d === "wild" ? 0.8 : S.cfg.d === "standard" ? 0.88 : 1) : G.hp;
    var quickFinal = hall.final && S.cfg.l === 4 ? 0.8 : 1;
    var hp = Math.round((hall.base + hall.per * np) * diff.hp * mul * soloEase * quickFinal * (S.mod === "kind" ? 0.9 : 1));
    eachInst(S, function (c) { c.cd = 0; c.bu = 0; c.fx = {}; });
    Object.keys(S.P).forEach(function (uid) { S.P[uid].hrt = 0; });
    var pw = Math.round(hallPower(S, hall) * (np === 1 ? 0.72 : 0.65 + 0.2 * np) * (mul > 1 ? 3 : 1) * (np > 1 ? G.pw : 1) * (S.mod === "bold" ? 1.2 : 1) * (S.mod === "kind" ? 0.9 : 1));
    /* v5c: big Wild groups that coordinate were winning ~95%; push them toward 70-85%.
       Mostly with keeper power, not hp, so fights get tenser rather than longer. */
    if (S.cfg.d === "wild" && np >= 3 && S.cfg.m !== "first") {
      /* keeper hp multiplier by [players][trail length]; tuned with sim5 at TEAMP 0.7 */
      var WG = W.WG || { 3: { 4: [1.04, 1.08], 6: [1.06, 1.12] }, 4: { 4: [1.06, 1.16], 6: [1.1, 1.22] }, 5: { 4: [1.05, 1.16], 6: [1.1, 1.22] }, 6: { 4: [1.04, 1.16], 6: [1.08, 1.22] } };
      var wr = WG[Math.min(6, np)] || WG[6] || 1;
      var wv = wr[S.cfg.l === 6 ? 6 : 4] || 1;
      /* an entry is an hp multiplier, or [hp, power] multipliers */
      if (typeof wv === "number") wv = [wv, 1];
      hp = Math.round(hp * wv[0]);
      pw = Math.round(pw * wv[1]);
    }
    if (np > 1 && n > 1) pw = Math.round(pw * (V8().pwg || 1));
    /* Two-player tables land fewer combos, so keepers hit a little softer. */
    if (np === 2) pw = Math.max(2, Math.round(pw * (W.PAIR_PW || 0.9)));
    /* 5–6 player Standard tables field more bodies, so the same keeper power
       KOs more creatures per sweep. Ease large-party power on Standard only
       so Wild stays challenging. 2–4p keepers are unchanged. */
    var largeStd = np >= 5 && S.cfg.d === "standard" && S.cfg.m !== "first";
    if (largeStd) {
      var OP = W.OPEN_PW || { 5: 0.80, 6: 1.06 };
      pw = Math.max(2, Math.round(pw * (typeof OP === "number" ? OP : OP[Math.min(6, np)] || 1)));
    }
    /* v9 trail stops change Standard party curves: ease 2p, hold 5–6p in band. */
    if (usesTrail(S) && S.cfg.d === "standard") {
      if (np === 2) { hp = Math.round(hp * 0.98); pw = Math.max(2, Math.round(pw * 0.98)); }
      if (np === 5) { hp = Math.round(hp * 1.03); pw = Math.round(pw * 1.18); }
      if (np >= 6) { hp = Math.round(hp * 1.04); pw = Math.round(pw * 1.24); }
    }
    /* Teaching hall: a single hit never one-shots a fresh catch, even in a big group. */
    if (n === 1) { pw = Math.min(pw, 5); if (np === 1) hp = Math.round(hp * 0.85); }
    /* First Trail: a friendly but meatier keeper so a first game lands near 6 minutes
       at new-player pace (solo has no team-move beat, so its keeper gets a bit more). */
    /* v5g: the secret weak spot (a free x1.5 for one type) is gone; keepers give a little HP back so win rates hold. */
    var OH = W.OPEN_HP || { 1: 0.8, 2: 0.9, 3: 0.94, 4: 0.94, 5: 0.97, 6: 1 };
    var oh = typeof OH === "number" ? OH : OH[Math.min(6, Math.max(1, np))] || 1;
    if (largeStd && W.STD_OPEN_HP && W.STD_OPEN_HP[np]) oh = W.STD_OPEN_HP[np];
    hp = Math.round(hp * oh);
    if (S.cfg.m === "first") { pw = Math.min(pw, np === 1 ? 3 : 4); hp = Math.round(hp * (np === 1 ? 1.75 : 1.6)); }
    /* v8: combos, stagger and Team Burst add team damage, so group keepers get a little more HP (tuned with sim8). */
    hp = Math.round(hp * (V8().hp || 1) * (np > 1 ? V8().hpg || 1 : 1));
    S.boss = { n: n, id: hall.id, name: hall.keeper, typ: hall.typ, hp: hp, mx: hp, pw: pw, ph: 0, fx: {}, chg: 0, tn: 0, tide: 0, np: np };
    /* v8: Guard pips (Stagger Break), combo setup, Phase 2 flag, Team Burst gauge. */
    var gpips = S.cfg.m === "first" || n <= 2 ? 3 : 4;
    S.boss.gd = gpips; S.boss.gm = gpips; S.boss.sl = null; S.boss.p2 = 0; S.boss.sw = 0;
    S.tb = Math.min(100, (S.tbCarry || 0) + (hasRel(S, "sparkcoil") ? (np >= 5 ? 10 : 25) : 0));
    S.tbCarry = 0;
    S.boss.say = say(S, "intro");
    if (!S.mu) S.mu = {};
    S.spirit = Math.min(6, S.spStart || 0);
    S.spStart = 0;
    if (S.kStart) { S.boss.fx.daze = 2; S.kStart = 0; }
    S.clash = null;
    S.a++;
    S.stage = "intro";
    /* Huddle: a planning beat before the first turn. Everyone tapping Ready skips it. */
    S.endsAt = ctx.now + fdur(S, ctx, "intro") + dur(ctx, "huddle");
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
    var teamUp = livingPlayers(S, ctx);
    if (b.fin && b.fin <= 3) { k = "crown"; b.chg = 0; b.fx.stun = 0; }
    else if (b.chg) k = "blast";
    else if (teamUp >= 2 && S.cfg.m === "first" && b.tn === 1) k = "stampede";
    else if (hall.mech === "steal" && !b.cap && !b.capDone && b.tn >= 2 && b.tn % 4 === 3 && grabTarget(S, ctx)) k = "grab";
    else if (teamUp >= 2 && b.tn >= 2 && b.tn % 4 === 2 && !(b.fx.stun > 0)) {
      /* Team moves: telegraphed, and only answered when 2+ players pick the same action. */
      var TM = ["stampede", "shell", "howl", "pincer"];
      k = b.n === 1 ? "stampede" : TM[(Math.floor(b.tn / 4) + b.n) % TM.length];
    } else {
      k = pat[b.tn % pat.length];
      if (r() < 0.22) k = pick(r, pat);
      if (k === "mend" && b.hp > b.mx * 0.7) k = "sweep";
      if ((k === "charge" || k === "ward") && b.tn === 0) k = "swipe";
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
    else if (k === "sweep") {
      /* Large parties field more creatures, so a full-table sweep KOs more
         bodies even when the run still wins. Ease sweep damage at 5–6p. */
      var sweepMul = 0.8;
      if ((b.np || 1) >= 5 && S.cfg.d === "standard" && S.cfg.m !== "first") {
        var OS = W.OPEN_SWEEP || { 5: 0.62, 6: 0.62 };
        sweepMul = typeof OS === "number" ? OS : (OS[Math.min(6, b.np)] || 0.8);
        if (usesTrail(S)) sweepMul *= b.np >= 6 ? 0.74 : 0.76;
      }
      it.n = Math.max(1, Math.round(pw * sweepMul * m));
    }
    else if (k === "blast") it.n = Math.round(pw * 2.6 * m);
    else if (k === "thorns") it.n = Math.max(1, Math.round(pw * 0.5 * m));
    else if (k === "hex") { it.u = targetFor(S, ctx, r); it.n = Math.max(1, Math.round(pw * 0.7 * m)); it.t = b.typ; }
    else if (k === "mend") it.n = Math.round(b.mx * 0.12);
    else if (k === "drain") it.n = Math.max(1, Math.round(pw * 0.7 * m));
    else if (k === "ward") it.n = Math.max(1, Math.round(pw * 0.5 * m));
    /* Team moves hit softer on Wild/Cozy when nobody answers; answering is still the big win. */
    var tf = S.cfg.d === "wild" ? 0.9 : S.cfg.d === "cozy" ? 0.8 : 1;
    if (k === "stampede") { it.n = Math.round(pw * 1.3 * m * tf); it.need = 2; it.act = "guard"; }
    else if (k === "shell") { it.n = Math.max(1, Math.round(pw * 0.5 * m)); it.need = 2; it.act = "strike"; }
    else if (k === "howl") { it.n = Math.max(1, Math.round(pw * 0.6 * m * tf)); it.need = 2; it.act = "cheer"; }
    else if (k === "pincer") {
      var lp = presentIds(S, ctx).filter(function (uid) { return living(S.P[uid].team).length > 0; });
      it.u = pick(r, lp);
      var rest = lp.filter(function (u) { return u !== it.u; });
      it.u2 = rest.length ? pick(r, rest) : "";
      it.n = Math.round(pw * 1.6 * m * tf); it.need = 2; it.act = "guard"; it.only = 1;
    }
    if (k === "crown") {
      var cst = W.CROWN[b.fin - 1];
      var np = presentIds(S, ctx).length;
      it.step = b.fin; it.act = cst.act; it.name = cst.name;
      it.need = Math.max(1, (np <= 1 ? 1 : np <= 3 ? np : np - 1) - (b.fm || 0));
      it.tries = b.fm || 0;
      it.n = b.fin === 2 ? Math.round(pw * 2.2 * tf) : b.fin === 1 ? Math.max(1, Math.round(pw * 0.5)) : 0;
    }
    if (it.need && S.cfg.m === "first") { it.tut = 1; it.n = Math.max(1, Math.round(pw * 0.6)); }
    if (k === "grab") { it.u = grabTarget(S, ctx); it.n = 0; }
    /* 6-player tables take every AoE hit on more bodies. Ease those hits so a
       winning run does not pile up KOs, and leave Crown Quake / swipe as the
       late-run wipe threat. */
    if ((b.np || 1) >= 6 && S.cfg.d === "standard" && S.cfg.m !== "first" && it.n && k !== "crown" && k !== "swipe" && k !== "hex" && k !== "pincer" && k !== "mend" && k !== "charge" && k !== "grab") {
      var OA = W.OPEN_AOE || { 6: 0.77 };
      var aoeMul = typeof OA === "number" ? OA : (OA[6] || 1);
      if (aoeMul !== 1) it.n = Math.max(1, Math.round(it.n * aoeMul));
      if (usesTrail(S)) it.n = Math.max(1, Math.round(it.n * 0.8));
    }
    if (hall.id === "hollow-stair" && b.ph >= 1) {
      var tri = ["ember", "brine", "bramble"];
      it.nt = tri[(tri.indexOf(b.typ) + 1) % 3];
    }
    /* Mirror Pool: at high tide it turns into whatever resists the last big hitter. */
    if (hall.mech === "mirror" && b.ph >= 1 && b.tn % 2 === 1 && b.lt) {
      var res = W.TYPE_ORDER.filter(function (t) { return t !== b.typ && W.typeMod(b.lt, t) < 1; });
      if (res.length) { it.nt = pick(r, res); it.mir = 1; }
    }
    /* v8 Phase 2: the keeper hits a bit harder once it's below half. */
    if (b.p2 && it.n && k !== "mend") { it.n = Math.max(1, Math.round(it.n * (V8().p2 || 1))); it.p2 = 1; }
    b.intent = it;
  }
  /* Steal: the keeper reaches for a player with 2+ creatures still up. */
  function grabTarget(S, ctx) {
    var c = presentIds(S, ctx).filter(function (uid) { return living(S.P[uid].team).length >= 2; });
    if (!c.length) return "";
    return c[(S.boss.tn + c.length) % c.length];
  }
  function freeCap(S, restore) {
    var b = S.boss, cp = b && b.cap;
    if (!cp) return;
    var c = S.P[cp.u] && S.P[cp.u].team[cp.i];
    if (c) { c.cap = 0; delete c.cap; if (restore) c.hp = Math.max(1, cp.hp); }
    b.cap = null;
  }
  function livingPlayers(S, ctx) {
    return presentIds(S, ctx).filter(function (uid) { return living(S.P[uid].team).length > 0; }).length;
  }
  /* v5g: types are open to everyone; nothing is private any more. Kept so
     callers that still wrap state before writing it keep working. */
  function publicState(S) { return S; }
  /* v5g: the room's matchup chart fills in as hits land: mu["ember>bramble"] = 1 strong, 0 normal, -1 weak. */
  function learnMatch(S, atk, def, eff) {
    if (!S.mu) S.mu = {};
    var k = atk + ">" + def;
    if (S.mu.hasOwnProperty(k)) return false;
    S.mu[k] = eff;
    return true;
  }
  function beginTurn(S, ctx) {
    var b = S.boss;
    var hall = W.hallInfo(b.n);
    if (b.intent && b.intent.nt) b.typ = b.intent.nt;
    chooseIntent(S, ctx);
    S.a++;
    S.stage = "battle";
    S.clash = null;
    S.endsAt = ctx.now + dur(ctx, "pick");
    return S;
  }
  var STATUS_BY_TYPE = { ember: "burn", brine: "soak", bramble: "blight", glimmer: "daze", gloam: "lull" };
  var STATUS_NAME = { burn: "burned", soak: "soaked", snare: "stunned", daze: "dazed", hush: "silenced", lull: "asleep", blight: "poisoned" };
  /* ---------- v8 co-op combat: Elemental Combos, Team Burst, Stagger Break, Phase 2 ---------- */
  var V8D = { hpg: 1.2, pwg: 1.2, combo: 0.3, burst: 2.2, cap: 40, stg: 1.5, p2: 1.1, hp: 1, gain: { crit: 20, combo: 25, status: 15, spirit: 15, hit: 10, scheer: 15, sbreak: 10 } };
  function V8() { return W.V8 || V8D; }
  function v8Pct(mul) { return Math.round(((mul || 1) - 1) * 100); }
  function comboBonusPct() { return Math.round(((V8().combo) || 0.3) * 100); }
  function staggerBonusPct() { return v8Pct(V8().stg || 1.5); }
  function burstGain(k, fallback) {
    var g = V8().gain || {};
    return typeof g[k] === "number" ? g[k] : fallback;
  }
  /* setup type > finisher type */
  var ECOMBO = { "brine>glimmer": "CONDUCT!", "bramble>ember": "WILDFIRE!", "gloam>glimmer": "ECLIPSE!", "glimmer>gloam": "ECLIPSE!", "ember>brine": "STEAM BURST!" };
  var STATUS_TYPE = { burn: "ember", blight: "bramble", lull: "gloam" };
  var HEAVY = { blast: 1, pierce: 1, drain: 1, sunflare: 1, eclipse: 1 };
  function setupLive(b) { return b && b.sl && b.sl.t && b.sl.tn >= (b.tn || 0) - 1 ? b.sl : null; }
  function comboOf(b, typ, uid, kind) {
    var sl = setupLive(b), solo = (b.np || 1) <= 1;
    if (sl && (sl.u !== uid || solo)) { var nm = ECOMBO[sl.t + ">" + typ]; if (nm) return { n: nm, k: "elem", f: sl.t, su: sl.u }; }
    var fx = b.fx || {};
    for (var st in STATUS_TYPE) if (STATUS_TYPE.hasOwnProperty(st) && fx[st] > 0 && (HEAVY[kind] || STATUS_TYPE[st] === typ)) return { n: "STATUS COMBO!", k: "status", f: st };
    return null;
  }
  /* What a move would trigger right now (the phone's COMBO badge). */
  function comboPreview(S, uid, typ, kind) {
    var b = S && S.boss;
    if (!b || !typ) return "";
    var c = comboOf(b, typ, uid, kind || "strike");
    return c ? c.n : "";
  }
  /* ---------- v8.2: the team plan forming live (TV move badges, COMBO READY / LOCKED, phone COMBO +N%) ---------- */
  var STATUS_SET = { burn: "ember", blight: "bramble" };
  function leadSlot(p, btyp) {
    if (!p || !p.team) return -1;
    if (typeof p.lead === "number" && p.team[p.lead] && p.team[p.lead].hp > 0 && !p.team[p.lead].cap) return p.lead;
    return living(p.team).length ? bestSlot(p.team, btyp) : -1;
  }
  function slotTyp(p, s) { var c = p && p.team && p.team[s], info = c ? creature(c.id) : null; return info ? info.typ : ""; }
  function moveIndex(inp) { return inp && typeof inp.m === "number" ? inp.m : inp && inp.v === "sig" && typeof inp.q === "number" ? inp.q : 0; }
  /* What a player's pick means for the room: k = strike | guard | cheer | heal | swap | burst | spirit, t = element. */
  function intentOf(S, p, inp) {
    var b = S.boss, li = leadSlot(p, b && b.typ);
    if (li < 0) return { k: inp ? "spirit" : "", sp: 1, v: inp ? inp.v : "" };
    if (!inp) return { k: "", t: slotTyp(p, li), s: li };
    var v = inp.v, s = parseInt(inp.s, 10);
    if (!(p.team[s] && p.team[s].hp > 0 && !p.team[s].cap)) s = li;
    var typ = slotTyp(p, s), c = p.team[s];
    if (v === "guard" || v === "wisp") return { k: "guard", t: typ, s: s };
    if (v === "cheer") return { k: "cheer", t: typ, s: s };
    if (v === "item") return { k: "heal", t: typ, s: s };
    if (v === "swap") return { k: "swap", t: typ, s: s };
    if (v === "burst") return { k: "burst", t: typ, s: s };
    var kind = "strike";
    if (v === "sig" && W.knownMoves) {
      var mv = W.knownMoves(c)[moveIndex(inp)];
      kind = (mv && mv.kind) || "strike";
      if (kind === "mend") return { k: "heal", t: typ, s: s };
      if (kind === "rally") return { k: "cheer", t: typ, s: s };
      if (kind === "shield") return { k: "guard", t: typ, s: s };
    }
    if (v === "bloom" && ["ember", "gloam"].indexOf(typ) === -1) return { k: typ === "glimmer" ? "cheer" : "guard", t: typ, s: s };
    return { k: "strike", t: typ, s: s, kind: kind };
  }
  function comboPlan(S, inputs) {
    var out = { picks: {}, combos: [], ready: {}, bonus: comboBonusPct() };
    var b = S && S.boss;
    if (!b || !S.P) return out;
    var cand = [];
    (S.order || []).forEach(function (u) {
      var p = S.P[u];
      if (!p) return;
      var inp = inputs && inputs[u];
      if (!(inp && inp.a === S.a && inp.k === "act")) inp = null;
      var it = intentOf(S, p, inp);
      out.picks[u] = it;
      if (!it.sp && it.t && (it.k === "strike" || it.k === "")) cand.push({ u: u, t: it.t, lk: it.k === "strike", kind: it.kind || "strike" });
    });
    function has(n, u) { for (var i = 0; i < out.combos.length; i++) if (out.combos[i].n === n && (out.combos[i].b === u || out.combos[i].a === u)) return true; return false; }
    for (var i = 0; i < cand.length; i++) {
      for (var j = i + 1; j < cand.length; j++) {
        var A = cand[i], B = cand[j];
        if (!A.lk && !B.lk) continue;
        var set = A, fin = B, n = ECOMBO[A.t + ">" + B.t];
        if (!n) { n = ECOMBO[B.t + ">" + A.t]; set = B; fin = A; }
        if (!n) continue;
        var lk = A.lk && B.lk;
        out.combos.push({ n: n, a: set.u, b: fin.u, ta: set.t, tb: fin.t, lk: lk ? 1 : 0 });
        if (!lk) { var un = A.lk ? B : A; if (!out.ready[un.u]) out.ready[un.u] = n; }
      }
    }
    /* A teammate's Burn / Poison move sets up a STATUS COMBO for matching-element strikes. */
    cand.forEach(function (X) {
      var st = X.lk && STATUS_SET[X.kind];
      if (!st) return;
      cand.forEach(function (Y) {
        if (Y.u === X.u || Y.t !== st || has("STATUS COMBO!", Y.u)) return;
        out.combos.push({ n: "STATUS COMBO!", a: X.u, b: Y.u, ta: X.t, tb: Y.t, lk: Y.lk ? 1 : 0 });
        if (!Y.lk && !out.ready[Y.u]) out.ready[Y.u] = "STATUS COMBO!";
      });
    });
    /* Last turn's setup or the boss's status still counts. */
    var sl = setupLive(b);
    cand.forEach(function (X) {
      var pv = comboPreview(S, X.u, X.t, X.kind);
      if (!pv || has(pv, X.u)) return;
      out.combos.push({ n: pv, a: pv === "STATUS COMBO!" ? "" : (sl && sl.u) || "", b: X.u, ta: pv === "STATUS COMBO!" ? "" : (sl && sl.t) || "", tb: X.t, lk: X.lk ? 1 : 0 });
      if (!X.lk && !out.ready[X.u]) out.ready[X.u] = pv;
    });
    out.combos.sort(function (x, y) { return y.lk - x.lk; });
    return out;
  }
  /* Resolve order: a planned in-turn pair always lands (setup first, finisher right after). */
  function comboOrder(acts, b, attacking) {
    var atk = acts.filter(function (a) { return attacking(a) && a.info; });
    if (atk.length < 2) return acts;
    var first = [], sl = setupLive(b), solo = (b.np || 1) <= 1;
    if (sl) for (var k = 0; k < atk.length; k++) if ((atk[k].uid !== sl.u || solo) && ECOMBO[sl.t + ">" + atk[k].info.typ]) { first.push(atk[k]); break; }
    var stk = null;
    atk.forEach(function (a) { if (!stk && first.indexOf(a) === -1 && a.act === "sig" && a.mv && STATUS_SET[a.mv.kind]) stk = a; });
    if (stk) first.push(stk);
    var pair = null;
    for (var i = 0; i < atk.length && !pair; i++) {
      for (var j = 0; j < atk.length && !pair; j++) {
        if (i === j || atk[i].uid === atk[j].uid || first.indexOf(atk[i]) !== -1 || first.indexOf(atk[j]) !== -1) continue;
        if (ECOMBO[atk[i].info.typ + ">" + atk[j].info.typ]) pair = [atk[i], atk[j]];
      }
    }
    if (pair) first = first.concat(pair);
    if (!first.length) return acts;
    return first.concat(acts.filter(function (a) { return first.indexOf(a) === -1; }));
  }
  var HEX_NAME = { burn: "Burn", soak: "Soak", blight: "Poison", daze: "Daze", lull: "Sleep" };
  function intentName(it, b) {
    if (!it) return "";
    var tn = b && W.TYPES && W.TYPES[b.typ] ? W.TYPES[b.typ].name : "";
    switch (it.k) {
      case "swipe": return "Heavy " + tn + " Hit";
      case "sweep": return "AoE Slam";
      case "charge": return "Charging Up";
      case "blast": return "Huge Blast";
      case "thorns": return "Thorn Wall";
      case "hex": return (HEX_NAME[STATUS_BY_TYPE[it.t || (b && b.typ)]] || "Status") + " Hex";
      case "mend": return "Regen";
      case "drain": return "Spirit Drain";
      case "ward": return "Ward Up";
      case "stampede": return "Stampede";
      case "shell": return "Shell Up";
      case "howl": return "Howl";
      case "pincer": return "Pincer";
      case "crown": return "Crown Finale";
      case "grab": return "Grab";
    }
    return "Attack";
  }
  function bigIntent(it) {
    if (!it) return false;
    return it.k === "blast" || it.k === "charge" || it.k === "stampede" || it.k === "pincer" || it.k === "grab" || (it.k === "crown" && it.step === 2) || !!(it.p2 && (it.k === "swipe" || it.k === "sweep"));
  }
  var PH_TAG = { heal: "Regen +HP", tide: "High tide", split: "Twin splits off", pw: "Power up", shift: "Shape shift", typ: "Type shift", fin: "Crown Finale" };
  /* Plain words for what the keeper's next phase does, so a heal is never a surprise. */
  function phaseHint(b) {
    if (!b) return "";
    var hall = W.hallInfo(b.n), ph = hall && hall.ph && hall.ph[b.ph];
    if (!ph) return "";
    var tags = [];
    ["heal", "tide", "split", "pw", "shift", "typ", "fin"].forEach(function (k) { if (ph[k]) tags.push(PH_TAG[k]); });
    return Math.round(ph.at * 100) + "% HP: " + (tags.join(" · ") || "Power up");
  }
  function hallsTotal(S) {
    if (S && S.map && S.map.fl) { var n = 0; S.map.fl.forEach(function (f) { if (f.h) n++; }); if (n) return n; }
    return (S && S.cfg && S.cfg.l) || 6;
  }

  function resolveTurn(S, ctx) {
    var b = S.boss;
    var hall = W.hallInfo(b.n);
    var r = rngFor(S, 71);
    var lines = [];
    var hits = [];
    var pres = presentIds(S, ctx);
    var acts = [];
    var spiritGain = 0;
    var koFirst = null, saveBy = null;
    pres.forEach(function (uid) {
      var p = S.P[uid];
      var inp = ctx.inputs && ctx.inputs[uid];
      if (!(inp && inp.a === S.a && inp.k === "act")) inp = null;
      var s = inp ? parseInt(inp.s, 10) : -1;
      var act = inp && ACTS.indexOf(inp.v) !== -1 ? inp.v : "strike";
      var item = inp && (inp.x === "tonic" || inp.x === "seed") ? inp.x : "";
      var live = living(p.team);
      if (typeof p.lead !== "number" || !(p.team[p.lead] && p.team[p.lead].hp > 0)) p.lead = live.length ? bestSlot(p.team, b.typ) : 0;
      if (act === "item" && (!item || !(p.bag[item] > 0))) act = "strike";
      if (act === "item" && item === "seed") {
        if (!(p.team[s] && p.team[s].hp <= 0)) {
          var down = -1;
          for (var i = 0; i < p.team.length; i++) if (p.team[i].hp <= 0 && !p.team[i].cap) { down = i; break; }
          s = down;
        }
        if (s < 0) act = "strike";
      }
      if (act === "swap") {
        var dest = typeof inp.t === "number" ? inp.t : parseInt(inp.t, 10);
        if (!(dest >= 0 && p.team[dest] && p.team[dest].hp > 0 && dest !== p.lead)) dest = s;
        if (dest >= 0 && p.team[dest] && p.team[dest].hp > 0 && dest !== (typeof p.lead === "number" ? p.lead : -1)) {
          var from = p.lead;
          p.lead = dest;
          s = dest;
          var left = p.team[from];
          acts.push({ uid: uid, p: p, act: "swap", c: p.team[dest], s: dest, from: from, info: creature(p.team[dest].id), out: left });
          return;
        }
        act = "strike";
        s = typeof p.lead === "number" ? p.lead : s;
      }
      if (act !== "item" || item !== "seed") {
        if (!(p.team[s] && p.team[s].hp > 0)) s = (typeof p.lead === "number" && p.team[p.lead] && p.team[p.lead].hp > 0) ? p.lead : (live.length ? bestSlot(p.team, b.typ) : -1);
      }
      if (s < 0) {
        /* Spirits: knocked-out trainers play a tap game; q is their score. */
        var sq = inp && inp.v === "spirit" && typeof inp.q === "number" ? clamp(Math.round(inp.q), 0, 100) : -1;
        if (sq >= 0 && ctx.force && typeof ctx.force.spirit === "number") sq = ctx.force.spirit;
        /* v5d: or float a wisp shield over the team. */
        if (inp && inp.v === "wisp") { acts.push({ uid: uid, p: p, act: "wisp", c: null, trainer: 1, q: -1 }); return; }
        /* v8.2: Spirit Cheer (boost a teammate's next Strike + charge TEAM BURST) and Spirit Break (crack a Guard pip). */
        if (inp && inp.v === "scheer") { acts.push({ uid: uid, p: p, act: "cheer", c: null, trainer: 1, q: -1, sc: 1, tq: typeof inp.q === "number" ? inp.q : -1 }); return; }
        if (inp && inp.v === "sbreak") { acts.push({ uid: uid, p: p, act: "sbreak", c: null, trainer: 1, q: -1 }); return; }
        acts.push({ uid: uid, p: p, act: "cheer", c: null, trainer: 1, q: sq });
        return;
      }
      if (act === "spirit") act = "strike";
      if (act === "wisp") act = "guard";
      if (act === "scheer") act = "cheer";
      if (act === "sbreak") act = "strike";
      var c = p.team[s];
      p.lead = s;
      if (c.fx && c.fx.lull > 0 && act !== "item") {
        acts.push({ uid: uid, p: p, act: "lulled", c: c, s: s, info: creature(c.id) });
        return;
      }
      if (c.fx && c.fx.snare > 0 && act !== "item" && act !== "swap") {
        acts.push({ uid: uid, p: p, act: "snared", c: c, s: s });
        return;
      }
      var info = creature(c.id);
      var moves = W.knownMoves ? W.knownMoves(c) : (info && info.move ? [{ lv: 1, name: info.move.name, kind: info.move.kind }] : []);
      var mi = moveIndex(inp);
      if (mi < 0 || mi >= moves.length) mi = 0;
      if (act === "sig" && (c.cd > 0 || (c.fx && c.fx.hush > 0))) act = "strike";
      if (act === "bloom" && (!c.bl || c.bu || (c.fx && c.fx.hush > 0))) act = "strike";
      if (act === "burst" && !((S.tb || 0) >= 100)) act = "strike";
      acts.push({ uid: uid, p: p, act: act, c: c, s: s, info: info, item: item, role: W.role ? W.role(c.id).id : "", mv: moves[mi] || null, mi: mi });
    });
    /* v8 Team Burst: fires when at least half the living players tap it (solo: just you). */
    var tbVoters = acts.filter(function (a) { return a.act === "burst"; });
    var tbNeed = Math.max(1, Math.ceil(livingPlayers(S, ctx) / 2));
    var tbFire = tbVoters.length > 0 && tbVoters.length >= tbNeed;
    if (!tbFire) tbVoters.forEach(function (a) { a.act = "strike"; });
    var V = V8(), tbGain = 0, stgNow = false, stgMul = b.sw > 0 ? V.stg : 1, stDone = false, ecs = [];
    function gainTb(k) { tbGain += (V.gain && V.gain[k]) || 0; }
    function crack(n, who) {
      if (b.sw > 0 || stgNow || !(b.gm > 0)) return 0;
      var was = b.gd || 0;
      b.gd = Math.max(0, was - n);
      if (who && S.P[who] && was > b.gd) { var st0 = S.P[who].st; st0.gbk = (st0.gbk || 0) + (was - b.gd); if (b.gd <= 0) st0.stg = (st0.stg || 0) + 1; }
      if (b.gd <= 0) stgNow = true;
      return was - b.gd;
    }
    if (b.sl && !setupLive(b)) b.sl = null;
    function attacking(a) {
      return a.c && (a.act === "strike" || a.act === "burst" || (a.act === "sig" && ["mend", "rally", "shield"].indexOf(a.info.move.kind) === -1) ||
        (a.act === "bloom" && ["ember", "gloam"].indexOf(a.info.typ) !== -1));
    }
    function guarding(a) { return a.act === "guard" || (a.act === "sig" && a.info.move.kind === "shield"); }
    acts = comboOrder(acts, b, attacking);
    /* v8.2 Spirit Cheer: picks a living teammate (strikers first) whose next Strike gets +20%. */
    var spOut = [];
    acts.forEach(function (a) {
      if (!a.sc) return;
      var mates = acts.filter(function (m) { return m.c && m.c.hp > 0 && m.uid !== a.uid; });
      var ids0 = (S.order || []).filter(function (u) { return S.P[u]; });
      var to = a.tq >= 0 && ids0[a.tq] ? mates.filter(function (m) { return m.uid === ids0[a.tq]; })[0] : null;
      if (!to) mates.forEach(function (m) { if (!to || (attacking(m) && !attacking(to)) || (attacking(m) === attacking(to) && (m.c.pw || 0) > (to.c.pw || 0))) to = m; });
      a.to = to ? to.uid : "";
      if (to) to.p.sb = 1;
      tbGain += (V.gain && V.gain.scheer) || 15;
    });

    var guards = 0, wisps = 0, spirits = 0;
    acts.forEach(function (a) {
      if (a.act === "guard" || a.act === "wisp") guards++;
      if (a.act === "wisp") wisps++;
      if (a.trainer) spirits++;
      if (a.act === "sig" && a.info.move.kind === "shield") guards++;
      if (a.act === "bloom" && (a.info.typ === "brine" || a.info.typ === "bramble")) guards += 2;
      if (a.act === "cheer") spiritGain++;
      if (a.act === "sig" && a.info.move.kind === "rally") spiritGain += 2;
      if (a.act === "bloom" && a.info.typ === "glimmer") spiritGain += 2;
    });
    /* v5d spirit chorus: 2+ knocked-out players acting together lift the team. */
    if (spirits >= 2) spiritGain++;
    var wispCut = wisps ? Math.max(0.7, 1 - 0.12 * wisps) : 1;
    var wall = guards >= 2;
    var thicket = false;
    S.spirit = clamp((S.spirit || 0) + spiritGain, 0, 6);
    if (spiritGain) lines.push({ t: "spirit", txt: "Team spirit rises to " + S.spirit + "!" });
    if (spirits >= 2) lines.push({ t: "spirit", txt: "Spirit chorus! " + spirits + " spirits sing together. Extra team spirit!" });
    if (wisps) lines.push({ t: "wisp", txt: (wisps > 1 ? wisps + " wisps shimmer" : "A wisp shimmers") + " over the team. Everyone takes less damage!" });
    if (wall) lines.push({ t: "wall", txt: "Shield wall! " + guards + " guards cover the team." });

    var strikeTypes = {};
    var fieldedN = 0, attackN = 0;
    acts.forEach(function (a) {
      if (a.c && a.act !== "snared") fieldedN++;
      if (attacking(a)) { attackN++; strikeTypes[a.info.typ] = (strikeTypes[a.info.typ] || 0) + 1; }
    });
    var thorns = b.intent && b.intent.k === "thorns";
    /* Team moves: count players who answered with the asked-for action. */
    var team = b.intent && b.intent.need && (!(b.fx.stun > 0) || b.intent.k === "crown") ? { k: b.intent.k, need: b.intent.need, got: 0, ok: 0 } : null;
    if (team) {
      acts.forEach(function (a) {
        if (team.k === "stampede" && ((a.c && guarding(a)) || a.act === "wisp")) team.got++;
        if (team.k === "crown") {
          var cs = b.intent.step;
          if (cs === 1 && (a.act === "cheer" || (a.act === "sig" && a.info && a.info.move.kind === "rally"))) team.got++;
          if (cs === 2 && ((a.c && guarding(a)) || a.act === "wisp")) team.got++;
          if (cs === 3 && (attacking(a) || (a.trainer && a.q >= 35) || a.act === "sbreak")) team.got++;
        }
        if (team.k === "shell" && attacking(a)) team.got++;
        if (team.k === "howl" && (a.act === "cheer" || (a.act === "sig" && a.info && a.info.move.kind === "rally"))) team.got++;
        if (team.k === "pincer" && a.c && guarding(a) && (a.uid === b.intent.u || a.uid === b.intent.u2)) team.got++;
      });
      team.ok = team.got >= team.need ? 1 : 0;
    }
    var shellMul = 1;
    if (team && team.k === "shell") {
      if (team.ok) { shellMul = 1.3; lines.push({ t: "team", txt: "SHELL CRACKED! " + team.got + " of you struck together. +30% damage!" }); }
      else { shellMul = S.cfg.d === "wild" ? 0.5 : 0.4; if (attackN) lines.push({ t: "team", txt: "The shell holds. It needed 2 strikers at once." }); }
    }
    /* Ward: the keeper braces. Strikes of 2+ different types crack it. */
    var ward = b.intent && b.intent.k === "ward" && !(b.fx.stun > 0);
    var wardMul = 1;
    if (ward) {
      var kinds = Object.keys(strikeTypes).length;
      if (kinds >= 2) lines.push({ t: "ward", txt: "Ward broken! " + kinds + " kinds of strikes crack it open." });
      else { wardMul = 0.3; if (attackN) lines.push({ t: "ward", txt: "The ward holds! Hit it with 2 different types to break it." }); }
    }
    var total = 0;
    var spiritMul = 1 + 0.1 * (S.spirit || 0);
    var comboShown = {};
    if (!S.hl) S.hl = {};
    function teamSave(tm) {
      var g = acts.filter(function (a) { return a.c && (tm.k === "howl" ? a.act === "cheer" : guarding(a)); })[0];
      if (g) S.hl.save = { u: g.uid, txt: tm.k === "howl" ? "led the cheer wall" : tm.k === "pincer" ? "countered the pincer" : "blocked the stampede" };
    }
    var learnFirst = null;
    var downPw = function (p) { var m = 0; p.team.forEach(function (t) { if ((t.pw || 0) > m) m = t.pw; }); return m || 3; };
    acts.forEach(function (a) {
      var p = a.p;
      if (a.act === "snared") { lines.push({ t: "status", u: a.uid, txt: p.n + "'s " + label(a.c) + " is stunned and can't move." }); return; }
      if (a.act === "lulled") { lines.push({ t: "status", u: a.uid, txt: p.n + "'s " + label(a.c) + " is asleep and skips the turn." }); return; }
      if (a.act === "swap") {
        var outn = a.out ? label(a.out) : "the last creature";
        lines.push({ t: "swap", u: a.uid, txt: p.n + " sends out " + label(a.c) + "!" + (a.out && a.out !== a.c ? " " + outn + " steps back." : "") });
        return;
      }
      if (a.trainer) {
        if (a.act === "sbreak") {
          p.st.sbk = (p.st.sbk || 0) + 1; p.st.sas = (p.st.sas || 0) + 1;
          p.hrt = (p.hrt || 0) + 1;
          var gotPip = b.gm > 0 && (b.gd || 0) > 0 && !(b.sw > 0) && !stgNow ? crack(1, a.uid) : 0;
          if (gotPip) {
            spOut.push({ u: a.uid, k: "break", g: 1 });
            lines.push({ t: "spiritbreak", u: a.uid, txt: "SPIRIT BREAK -1 GUARD! " + p.n + "'s spirit cracks " + b.name + "'s guard." + (stgNow ? "" : " " + (b.gd || 0) + " left.") });
          } else {
            var dpb = downPw(p);
            var chipB = Math.max(1, Math.round(dpb * 0.6 * (wardMul < 1 ? 0.5 : 1)));
            total += chipB;
            p.st.spk = (p.st.spk || 0) + chipB;
            hits.push({ u: a.uid, d: chipB, spk: 1 });
            tbGain += (V.gain && V.gain.sbreak) || 10;
            spOut.push({ u: a.uid, k: "break", d: chipB });
            lines.push({ t: "spiritbreak", u: a.uid, txt: "SPIRIT BREAK! " + p.n + "'s spirit hits " + b.name + " for " + chipB + ". TEAM BURST +" + burstGain("sbreak", 10) + "%." });
          }
          return;
        }
        if (a.sc) {
          p.st.sas = (p.st.sas || 0) + 1;
          spOut.push({ u: a.uid, k: "cheer", to: a.to || "" });
          lines.push({ t: "spiritboost", u: a.uid, txt: "SPIRIT BOOST! " + p.n + (a.to ? " cheers on " + S.P[a.to].n + ": next Strike +20%." : " cheers on the team.") + " TEAM BURST +" + burstGain("scheer", 15) + "%." });
        }
        if (a.act === "wisp" || a.q >= 35) gainTb("spirit");
        if (a.act === "wisp") p.st.wisp = (p.st.wisp || 0) + 1;
        else p.st.cheer++;
        p.hrt = (p.hrt || 0) + 1;
        /* A good spark round chips the keeper (always less than a real strike)
           and a great one lifts team spirit. */
        if (a.q >= 35) {
          var dp = downPw(p);
          var chip = Math.max(1, Math.min(Math.max(1, dp - 1), Math.round(dp * 0.9 * a.q / 100 * (wardMul < 1 ? 0.5 : 1))));
          total += chip;
          p.st.spk = (p.st.spk || 0) + chip;
          hits.push({ u: a.uid, d: chip, spk: 1 });
          if (a.q >= 85 && S.spirit < 6) S.spirit++;
          lines.push({ t: "spark", u: a.uid, txt: p.n + "'s spirit sparks zap " + b.name + " for " + chip + (a.q >= 85 ? " and lift team spirit!" : "!") });
        }
        if (p.hrt >= 2) {
          var pickC = null;
          p.team.forEach(function (t) { if (t.hp <= 0 && !t.cap && (!pickC || score(t) > score(pickC))) pickC = t; });
          p.hrt = 0;
          if (pickC) {
            heal(pickC, 0, 0.3);
            lines.push({ t: "revive", u: a.uid, txt: p.n + " cheers so loud that " + label(pickC) + " gets back up!" });
            return;
          }
        }
        lines.push({ t: "cheer", u: a.uid, txt: p.n + (a.act === "wisp" ? " puts up a spirit shield." : " cheers from the sidelines.") + " Heart " + p.hrt + " of 2." });
        return;
      }
      var c = a.c, info = a.info;
      if (a.act === "burst") return;
      if (a.act === "guard") { p.st.guard++; lines.push({ t: "guard", u: a.uid, txt: p.n + "'s " + label(c) + " guards." }); return; }
      if (a.act === "cheer") { p.st.cheer++; lines.push({ t: "cheer", u: a.uid, txt: p.n + "'s " + label(c) + " cheers the team on." }); return; }
      if (a.act === "item") {
        p.bag[a.item]--;
        if (a.item === "tonic") { var hh = heal(c, 0.6, 0); p.st.heal += hh; lines.push({ t: "heal", u: a.uid, txt: p.n + " used a Tonic. " + label(c) + " heals " + hh + "." }); }
        else { heal(c, 0, 0.5); p.st.heal += c.hp; lines.push({ t: "heal", u: a.uid, txt: p.n + " used a Revive. " + label(c) + " is back up!" }); }
        return;
      }
      var kind = "strike", mult = 1, name = "";
      if (a.act === "sig") {
        var mv = a.mv || (info && info.move);
        kind = (mv && mv.kind) || info.move.kind;
        name = (mv && mv.name) || info.move.name;
        c.cd = 3; c.used = 1; c.mv = a.mi;
      }
      if (a.act === "bloom") { var bmv = W.bloomOf ? W.bloomOf(info.id) : W.BLOOM_MOVES[info.typ]; kind = bmv.kind; name = bmv.name; c.bu = 1; }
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
        lines.push({ t: "bloom", u: a.uid, txt: p.n + "'s " + label(c) + " raises " + name + "! The team heals and is shielded." });
        return;
      }
      if (kind === "thicket") { thicket = true; p.st.guard += 2; lines.push({ t: "bloom", u: a.uid, txt: p.n + "'s " + label(c) + " grows " + name + "!" }); return; }
      if (kind === "prism") { b.fx.daze = 2; lines.push({ t: "bloom", u: a.uid, txt: p.n + "'s " + label(c) + " casts " + name + "! " + b.name + " is dazed." }); return; }
      if (kind === "blast") mult = 1.85;
      else if (kind === "drain") mult = 1.35;
      else if (kind === "pierce") mult = 1.35 * (b.chg ? 2 : 1);
      else if (kind === "snare") mult = 0.8;
      else if (kind === "soak") mult = 1;
      else if (kind === "daze") mult = 0.9;
      else if (kind === "burn") mult = 1.05;
      else if (kind === "lull") mult = 0.9;
      else if (kind === "blight") mult = 1;
      else if (kind === "sunflare") mult = 2.55;
      else if (kind === "eclipse") mult = 1.9;
      if (c.fx && c.fx.daze > 0 && r() < 0.4) { lines.push({ t: "miss", u: a.uid, txt: p.n + "'s " + label(c) + " is dazed and misses." }); return; }
      var sBoost = p.sb ? 1.2 : 1;
      if (p.sb) { delete p.sb; a.sb = 1; }
      var tm = W.typeMod(info.typ, b.typ);
      var combo = strikeTypes[info.typ] >= 2 ? 1.2 : 1;
      var crit = r() < 0.04 + (c.sp || 1) * 0.025 + (a.role === "swift" ? 0.05 : 0);
      var soak = b.fx.soak > 0 ? 1.25 : 1;
      var wm = (kind === "pierce" ? Math.max(wardMul, 0.7) : wardMul) * (kind === "pierce" && shellMul < 1 ? 0.7 : shellMul);
      var eff = tm > 1 ? 1 : tm < 1 ? -1 : 0;
      /* v5g: a matchup the room already found hits harder still (players who learn the chart get rewarded). */
      var knewIt = eff > 0 && S.mu && S.mu[info.typ + ">" + b.typ] === 1;
      if (knewIt) wm *= (W.KNOWN_MUL || 1.25);
      var blightHit = c.fx && c.fx.blight > 0 ? 0.8 : 1;
      var cmb = comboOf(b, info.typ, a.uid, kind);
      if (cmb && cmb.k === "status" && stDone) cmb = null;
      var dmg = Math.max(1, Math.round(c.pw * tm * mult * spiritMul * combo * (crit ? 1.5 : 1) * soak * wm * blightHit * (a.role === "bruiser" ? 1.15 : 1) * (cmb ? 1 + V.combo + (hasRel(S, "wildmark") ? (Object.keys(S.P || {}).length >= 5 ? 0.04 : 0.08) : 0) : 1) * stgMul * sBoost));
      total += dmg;
      a.dmg = dmg;
      p.st.dmg += dmg;
      c.dealt = (c.dealt || 0) + dmg;
      var isNew = learnMatch(S, info.typ, b.typ, eff);
      hits.push({ u: a.uid, d: dmg, crit: crit ? 1 : 0, eff: eff, t: info.typ, nw: isNew ? 1 : 0, ec: cmb ? 1 : 0, sb: a.sb ? 1 : 0 });
      if (isNew && eff !== 0) {
        if (eff > 0 && !learnFirst) learnFirst = a;
        lines.push({ t: "learn", u: a.uid, txt: eff > 0 ? "CRIT! " + W.TYPES[info.typ].name + " cuts deep into " + W.TYPES[b.typ].name + "." : "RESIST! " + W.TYPES[b.typ].name + " shrugs off " + W.TYPES[info.typ].name + "." });
      }
      var txt = p.n + "'s " + label(c) + (name ? " uses " + name + "! " : " strikes. ") + dmg + " damage" +
        (tm > 1 ? ", super strong" : tm < 1 ? ", resisted" : "") + (crit ? ", critical!" : "") + ".";
      if (combo > 1 && !comboShown[info.typ]) { comboShown[info.typ] = 1; lines.push({ t: "combo", txt: W.TYPES[info.typ].name + " combo! Same-type strikes hit harder." }); }
      lines.push({ t: "hit", u: a.uid, txt: txt });
      if (crit || eff > 0) { gainTb("crit"); crack(1, a.uid); } else gainTb("hit");
      if (cmb) {
        if (cmb.k === "elem") b.sl = null; else { stDone = true; b.sl = { t: info.typ, u: a.uid, tn: b.tn }; }
        ecs.push({ n: cmb.n, u: a.uid, t: info.typ, f: cmb.f, su: cmb.su || "" });
        S.comboRun = (S.comboRun || 0) + 1;
        if (S.comboRun > (S.comboBest || 0)) S.comboBest = S.comboRun;
        S.ecs = (S.ecs || 0) + 1;
        p.st.ecs = (p.st.ecs || 0) + 1;
        if (cmb.su && cmb.su !== a.uid && S.P[cmb.su]) S.P[cmb.su].st.ecs = (S.P[cmb.su].st.ecs || 0) + 1;
        gainTb("combo"); crack(1, a.uid);
        lines.push({ t: "ecombo", u: a.uid, txt: cmb.n + " " + p.n + "'s " + label(c) + " follows up for +" + Math.round(V.combo * 100) + "% damage." });
      } else b.sl = { t: info.typ, u: a.uid, tn: b.tn };
      if (kind === "drain" || kind === "eclipse") {
        heal(c, kind === "eclipse" ? 0.3 : 0.25, 0);
        if (kind === "eclipse") pres.forEach(function (uid) { S.P[uid].team.forEach(function (t) { if (t.hp > 0) heal(t, 0.15, 0); }); });
      }
      if (kind === "burn") b.fx.burn = 2;
      if (kind === "soak") b.fx.soak = 2;
      if (kind === "daze") b.fx.daze = 2;
      if (kind === "blight") { b.fx.blight = 2; lines.push({ t: "status", txt: b.name + " is poisoned." }); }
      if (kind === "lull" && r() < 0.6) { b.fx.lull = 2; b.fx.stun = 1; lines.push({ t: "status", txt: b.name + " is asleep." }); }
      if (kind === "snare" && r() < 0.6) { b.fx.stun = 1; lines.push({ t: "status", txt: b.name + " is stunned!" }); }
      if (kind === "burn" || kind === "soak" || kind === "daze" || kind === "blight" || ((kind === "lull" || kind === "snare") && b.fx.stun)) gainTb("status");
      if (thorns && kind !== "pierce" && c.hp > 0) {
        var prick = Math.max(1, Math.round(b.pw * 0.4));
        c.hp = Math.max(0, c.hp - prick);
        if (c.hp <= 0) { p.st.ko++; lines.push({ t: "ko", u: a.uid, txt: label(c) + " is KO'd by the thorns." }); }
      }
    });
    /* Duo strike: two different players strike with a matching type pair.
       Only the strongest pair fires each turn. */
    var duoHit = null;
    if (W.duo) {
      var strikers = acts.filter(function (a) { return a.dmg > 0 && a.info && (a.act === "sig" || a.act === "bloom"); });
      for (var di = 0; di < strikers.length; di++) {
        for (var dj = di + 1; dj < strikers.length; dj++) {
          var A = strikers[di], Bq = strikers[dj];
          if (A.uid === Bq.uid) continue;
          var D = W.duo(A.info.typ, Bq.info.typ);
          if (D && (!duoHit || A.dmg + Bq.dmg > duoHit.sum)) duoHit = { a: A, b: Bq, d: D, sum: A.dmg + Bq.dmg };
        }
      }
    }
    if (duoHit) {
      var dbonus = Math.max(2, Math.round(duoHit.sum * 0.3));
      total += dbonus;
      S.duos = (S.duos || 0) + 1;
      var bk = [duoHit.a.uid, duoHit.b.uid].sort().join("|");
      if (!S.bonds) S.bonds = {};
      S.bonds[bk] = (S.bonds[bk] || 0) + 1;
      lines.push({ t: "duo", txt: "DUO: " + duoHit.d.name + "! " + duoHit.a.p.n + "'s " + label(duoHit.a.c) + " and " + duoHit.b.p.n + "'s " + label(duoHit.b.c) + " team up for +" + dbonus + "." });
      hits.push({ u: "", d: dbonus, duo: 1 });
    }
    /* The raid: in the final hall every benched creature chips in. */
    var raid = 0, raidN = 0;
    if (hall.final) {
      acts.forEach(function (a) {
        if (!a.c || a.act === "snared" || a.act === "lulled" || a.act === "swap") return;
        a.p.team.forEach(function (t) {
          if (t === a.c || t.hp <= 0) return;
          var ti = creature(t.id);
          raid += Math.max(1, Math.round((t.pw || 1) * 0.35 * W.typeMod(ti ? ti.typ : "", b.typ) * wardMul));
          raidN++;
        });
      });
      if (raid) {
        total += raid;
        lines.push({ t: "raid", txt: "TEAM RALLY! " + raidN + " benched creature" + (raidN === 1 ? "" : "s") + " join in for +" + raid + "." });
        hits.push({ u: "", d: raid, raid: 1 });
      }
    }
    /* Team combo: every fielded creature attacks together (2+ players). */
    if (fieldedN >= 2 && attackN === fieldedN && total > 0) {
      var bonus = Math.max(2, Math.round(total * 0.25));
      total += bonus;
      S.combos = (S.combos || 0) + 1;
      lines.push({ t: "teamcombo", txt: "TEAM COMBO! Everyone hits at once for +" + bonus + " damage!" });
      hits.push({ u: "", d: bonus, tc: 1 });
    }
    /* v8 Team Burst: everyone who tapped it unleashes together. Ignores RESIST, ward and shell. */
    var tbOut = null;
    if (tbFire) {
      var bsum = 0, bu = [], bids = [];
      tbVoters.forEach(function (a) {
        if (!a.c || a.c.hp <= 0 || !a.info) return;
        var tmb = Math.max(1, W.typeMod(a.info.typ, b.typ));
        var bd = Math.max(2, Math.round(a.c.pw * V.burst * tmb * spiritMul * stgMul));
        bsum += bd; a.dmg = bd; a.p.st.dmg += bd; a.c.dealt = (a.c.dealt || 0) + bd;
        bu.push(a.uid); bids.push(a.c.id);
        hits.push({ u: a.uid, d: bd, tb: 1, t: a.info.typ });
      });
      total += bsum;
      S.tb = 0; S.tbs = (S.tbs || 0) + 1;
      tbOut = { u: bu, ids: bids, d: bsum };
      lines.push({ t: "burst", txt: "TEAM BURST! " + bu.length + (bu.length === 1 ? " creature unleashes" : " creatures unleash") + " it for " + bsum + "!" });
      crack(2, bu[0]);
    } else if (tbVoters.length) lines.push({ t: "burst", txt: "TEAM BURST needs " + tbNeed + " ready. Tap it together!" });
    /* Rescue meter: every point the team deals this turn counts toward freeing the grabbed creature. */
    if (b.cap) {
      b.cap.got += total;
      var cc = S.P[b.cap.u] && S.P[b.cap.u].team[b.cap.i];
      if (b.cap.got >= b.cap.need) {
        lines.push({ t: "team", txt: "RESCUED! The team knocks the oven open and " + S.P[b.cap.u].n + "'s " + (cc ? label(cc) : "creature") + " jumps back out!" });
        var hero = acts.filter(function (a) { return a.dmg > 0; }).sort(function (x, y) { return y.dmg - x.dmg; })[0];
        if (hero) { if (!S.hl) S.hl = {}; S.hl.save = { u: hero.uid, txt: "rescued a grabbed creature" }; }
        freeCap(S, true);
        b.capDone = 1;
      } else if (--b.cap.left <= 0) {
        lines.push({ t: "boss", txt: (cc ? label(cc) : "The grabbed creature") + " is stuck in the oven for the rest of this hall." });
        if (cc) { delete cc.cap; cc.hp = 0; }
        b.cap = null;
        b.capDone = 1;
      }
    }
    /* Split: while the Lantern Twin is up, it soaks hits before the keeper. */
    if (b.tw && b.tw.hp > 0 && total > 0) {
      var soakTw = Math.min(b.tw.hp, total);
      b.tw.hp -= soakTw;
      total -= soakTw;
      if (b.tw.hp <= 0) {
        b.fx.stun = 1;
        lines.push({ t: "team", txt: "TWIN POPPED! The " + b.tw.n + " bursts and " + b.name + " reels!" });
      } else lines.push({ t: "boss", txt: "The " + b.tw.n + " soaks " + soakTw + " damage (" + b.tw.hp + " left). Pop it first!" });
    }
    var phases = hall.ph || [];
    /* v5d: the crown can't fall before the finale, and only the Crown Break ends it. */
    var crownHold = false;
    for (var fi = b.ph; fi < phases.length; fi++) if (phases[fi].fin) crownHold = true;
    if (b.fin && b.fin <= 3) crownHold = true;
    if (crownHold && b.hp - total < 1) { total = Math.max(0, b.hp - 1); if (b.fin && !(b.intent && b.intent.step === 3)) lines.push({ t: "status", txt: "The crown holds! Only everyone together can break it." }); }
    b.hp = Math.max(0, b.hp - total);
    /* v8 Phase 2: the first drop to half HP is a big shared beat. */
    var p2Now = false;
    if (!b.p2 && b.hp > 0 && b.hp <= b.mx * 0.5) { b.p2 = 1; p2Now = true; lines.push({ t: "phase2", txt: "PHASE 2! " + b.name + " powers up. Its attacks hit harder." }); }

    if (b.hp > 0 && b.ph < phases.length && b.hp / b.mx <= phases[b.ph].at) {
      var ph = phases[b.ph];
      b.ph++;
      var phHeal = ph.heal ? Math.max(0, Math.min(b.mx - b.hp, Math.round(b.mx * ph.heal))) : 0;
      lines.push({ t: "phase", txt: ph.text + (phHeal ? " REGEN +" + phHeal + " HP." : "") });
      if (phHeal) b.hp += phHeal;
      if (ph.pw) b.pw += ph.pw;
      if (ph.typ) b.typ = ph.typ;
      if (ph.tide) b.tide = 1;
      if (ph.fin) { b.fin = 1; S.crown = 1; }
      if (ph.split) { var twh = Math.max(4, Math.round(b.mx * 0.12)); b.tw = { hp: twh, mx: twh, n: "Lantern Twin" }; }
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
      if (guarding(a)) amt *= a.role === "guardian" ? 0.35 : 0.5;
      if (wall) amt *= it.k === "blast" ? 0.3 : 0.6;
      amt *= wispCut;
      if (c.fx && c.fx.soak > 0) amt *= 1.3;
      amt = Math.max(1, Math.round(amt));
      /* Teaching hall: the first big blast can't knock out a creature from above 1 HP. */
      if (b.n === 1 && it.k === "blast" && c.hp > 1 && amt >= c.hp) {
        amt = c.hp - 1;
        lines.push({ t: "dodge", u: a.uid, txt: a.p.n + "'s " + label(c) + " hangs on with 1 HP! Guard when it gathers power." });
      }
      c.hp = Math.max(0, c.hp - amt);
      taken += amt;
      hits.push({ u: a.uid, t: amt });
      if (thicket) b.hp = Math.max(0, b.hp - Math.ceil(amt * 0.5));
      if (c.hp <= 0) { a.p.st.ko++; if (!koFirst) koFirst = { w: a.p.n, c: label(c), id: c.id, u: a.uid }; lines.push({ t: "ko", u: a.uid, txt: a.p.n + "'s " + label(c) + " is KO'd!" + (why || "") }); }
      return amt;
    }
    var stgCancel = stgNow && !bossDown && !(team && team.k === "crown") && !(it && it.k === "grab");
    if (stgNow) lines.push({ t: "stagger", txt: "STAGGERED! " + b.name + "'s guard breaks." + (stgCancel ? " Its " + intentName(it, b) + " is canceled." : "") + " +" + staggerBonusPct() + "% DMG next turn!" });
    if (!bossDown) {
      if (b.fx.stun > 0 && !(team && team.k === "crown")) {
        lines.push({ t: "status", txt: b.name + " is stuck and loses its turn." });
        b.fx.stun = 0;
        if (it.k === "blast") b.chg = 0;
      } else if (stgCancel) {
        if (it.k === "blast") b.chg = 0;
      } else if (it.k === "charge") {
        b.chg = 1;
        lines.push({ t: "charge", txt: b.name + " gathers power. Guard together next turn!" });
      } else if (team && team.k === "crown") {
        var cr = W.CROWN[b.intent.step - 1];
        S.hl.fin = S.hl.fin || {};
        if (team.ok) {
          lines.push({ t: "team", txt: cr.ok + " (" + team.got + " of " + team.need + ")" });
          if (b.intent.step === 1) S.spirit = 6;
          if (b.intent.step === 3) { var cb = Math.max(1, b.hp); b.hp = 0; total += cb; hits.push({ u: "", d: cb, tc: 1 }); }
          b.fin = b.intent.step + 1;
          b.fm = 0;
          S.hl.fin["s" + b.intent.step] = team.got;
        } else {
          lines.push({ t: "team", txt: cr.bad + " It needed " + team.need + " and got " + team.got + "." });
          if (b.intent.step === 1) S.spirit = Math.max(0, (S.spirit || 0) - 2);
          if (b.intent.step === 2) fielded().forEach(function (a) { hurt(a, it.n, " (Crown Quake)"); });
          if (b.intent.step === 3) b.hp = Math.min(b.mx, b.hp + Math.round(b.mx * 0.06));
          S.hl.fin.miss = (S.hl.fin.miss || 0) + 1;
          /* Each miss makes the step easier; after 3 the team scrapes through with no bonus. */
          b.fm = (b.fm || 0) + 1;
          if (b.fm >= 3) {
            b.fm = 0;
            if (b.intent.step === 3) { var cw = Math.max(1, b.hp); b.hp = 0; total += cw; hits.push({ u: "", d: cw, tc: 1 }); lines.push({ t: "team", txt: "The crown finally cracks under all those hits!" }); }
            else lines.push({ t: "team", txt: "You scrape through, but without the bonus. Next step!" });
            b.fin = b.intent.step + 1;
          } else lines.push({ t: "status", txt: "Try again! It only needs " + Math.max(1, b.intent.need - 1) + " next time." });
        }
      } else if (team && team.k === "stampede" && team.ok) {
        b.fx.stun = 1;
        lines.push({ t: "team", txt: "TEAM BLOCK! " + team.got + " guards stop the stampede cold. " + b.name + " is dizzy and loses its next turn!" });
        teamSave(team);
      } else if (team && team.k === "howl" && team.ok) {
        S.spirit = Math.min(6, (S.spirit || 0) + 2);
        lines.push({ t: "team", txt: "CHEER WALL! " + team.got + " cheers drown out the howl. Team spirit +2!" });
        teamSave(team);
      } else if (team && team.k === "pincer" && team.ok) {
        var back = Math.max(2, Math.round(b.pw * 2));
        b.hp = Math.max(0, b.hp - back);
        total += back;
        hits.push({ u: "", d: back, tc: 1 });
        lines.push({ t: "team", txt: "PINCER COUNTERED! Both targets guard and " + b.name + " crashes into them for " + back + " damage!" });
        teamSave(team);
      } else if (it.k === "grab") {
        var ga = null;
        fielded().forEach(function (a) { if (a.uid === it.u) ga = a; });
        if (!ga) lines.push({ t: "boss", txt: b.name + " reaches out and grabs only smoke." });
        else if (guarding(ga)) { lines.push({ t: "guard", u: ga.uid, txt: ga.p.n + "'s " + label(ga.c) + " braces and slips out of " + b.name + "'s grip!" }); if (!S.hl) S.hl = {}; S.hl.save = { u: ga.uid, txt: "dodged the grab" }; }
        else {
          b.cap = { u: ga.uid, i: ga.s, hp: ga.c.hp, need: Math.max(4, Math.round(b.mx * 0.1)), got: 0, left: 3, nm: label(ga.c) };
          ga.c.cap = 1;
          ga.c.hp = 0;
          lines.push({ t: "team", u: ga.uid, txt: b.name + " GRABS " + ga.p.n + "'s " + label(ga.c) + " into the oven! Deal " + b.cap.need + " damage in 3 turns to rescue it!" });
        }
      } else if (it.k === "mend") {
        b.hp = Math.min(b.mx, b.hp + it.n);
        lines.push({ t: "boss", txt: b.name + " heals " + it.n + "." });
      } else {
        var targets = fielded();
        if (it.k === "swipe" || it.k === "hex" || it.k === "pincer") {
          var aims = [it.u];
          if (it.u2) aims.push(it.u2);
          aims.forEach(function (aim, ai) {
          var tgt = null;
          targets.forEach(function (a) { if (a.uid === aim) tgt = a; });
          if (!tgt && targets.length && ai === 0) tgt = targets[Math.floor(r() * targets.length)];
          /* Cover: a guarding teammate jumps in front (Guardians first). */
          if (tgt && !guarding(tgt)) {
            var cover = null;
            targets.forEach(function (a) {
              if (a === tgt || !guarding(a) || a.c.hp <= 0) return;
              if (!cover || (a.role === "guardian" && cover.role !== "guardian") || a.c.hp > cover.c.hp) cover = a;
            });
            if (cover) {
              cover.p.st.cov = (cover.p.st.cov || 0) + 1;
              if (!saveBy) saveBy = { u: cover.uid, id: cover.c.id, nm: label(cover.c) };
              lines.push({ t: "cover", u: cover.uid, txt: cover.p.n + "'s " + label(cover.c) + " jumps in front of " + tgt.p.n + "'s " + label(tgt.c) + "!" });
              tgt = cover;
            }
          }
          if (tgt && tgt.c.hp > 0) {
            var dodge = r() < (tgt.c.sp || 1) * 0.03 || (b.fx.daze > 0 && r() < 0.4);
            if (dodge) lines.push({ t: "dodge", u: tgt.uid, txt: tgt.p.n + "'s " + label(tgt.c) + " dodges!" });
            else {
              var d1 = hurt(tgt, it.n);
              lines.push({ t: "boss", u: tgt.uid, txt: b.name + (it.k === "hex" ? " hexes " : it.k === "pincer" ? " pincers " : " swipes at ") + tgt.p.n + "'s " + label(tgt.c) + " for " + d1 + "." });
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
          if (it.k === "howl" && S.spirit > 0) {
            S.spirit = Math.max(0, S.spirit - 3);
            lines.push({ t: "boss", txt: b.name + " howls and the team's spirit sinks. It needed 2 cheers." });
          }
          if (it.k === "drain" && S.spirit > 0) {
            S.spirit = Math.max(0, S.spirit - 2);
            lines.push({ t: "boss", txt: b.name + " drains the team's spirit." });
          }
          targets.forEach(function (a) { hurt(a, it.n); });
          if (targets.length) lines.push({ t: "boss", txt: b.name + (it.k === "blast" ? " unleashes a huge blast" : it.k === "thorns" ? " lashes out with thorns" : it.k === "drain" ? " drains everyone" : it.k === "ward" ? " pushes out from behind its ward" : it.k === "stampede" ? " stampedes over everyone. It needed 2 guards" : it.k === "shell" ? " rolls its shell into the team" : it.k === "howl" ? " howls at everyone" : " sweeps the team") + " (" + it.n + " each" + (wall ? ", blocked by the wall" : "") + ")." });
          if (it.k === "blast") b.chg = 0;
        }
      }
    }
    if (!bossDown && b.hp > 0 && b.tw && b.tw.hp > 0) {
      var tz = fielded().filter(function (a) { return a.c.hp > 0; });
      if (tz.length) {
        var tg = tz[Math.floor(r() * tz.length)];
        var zd = hurt(tg, Math.max(1, Math.round(b.pw * 0.5)));
        lines.push({ t: "boss", u: tg.uid, txt: "The " + b.tw.n + " zaps " + tg.p.n + "'s " + label(tg.c) + " for " + zd + "." });
      }
    }
    if (thicket && b.hp <= 0 && !bossDown) lines.push({ t: "hit", txt: "The thicket's thorns finish off " + b.name + "!" });

    Object.keys(S.P).forEach(function (uid) {
      S.P[uid].team.forEach(function (c) {
        if (!c.fx) c.fx = {};
        if (c.fx.burn > 0 && c.hp > 0) {
          c.hp = Math.max(0, c.hp - 2);
          lines.push({ t: "status", u: uid, txt: label(c) + " is burned for 2." });
          if (c.hp <= 0) { S.P[uid].st.ko++; lines.push({ t: "ko", u: uid, txt: label(c) + " is KO'd by the burn." }); }
        }
        if (c.fx.blight > 0 && c.hp > 0) {
          c.hp = Math.max(0, c.hp - 2);
          lines.push({ t: "status", u: uid, txt: label(c) + " is poisoned for 2." });
          if (c.hp <= 0) { S.P[uid].st.ko++; lines.push({ t: "ko", u: uid, txt: label(c) + " is KO'd by the poison." }); }
        }
        ["burn", "soak", "snare", "daze", "hush", "lull", "blight"].forEach(function (k) { if (c.fx[k] > 0) c.fx[k]--; if (!c.fx[k]) delete c.fx[k]; });
        if (c.cd > 0 && !c.used) c.cd--;
        delete c.used;
      });
    });
    if (b.fx.burn > 0 && b.hp > 0) { b.hp = Math.max(0, b.hp - 3); lines.push({ t: "hit", txt: b.name + " is burned for 3." }); }
    if (b.fx.blight > 0 && b.hp > 0) { b.hp = Math.max(0, b.hp - 2); lines.push({ t: "hit", txt: b.name + " is poisoned for 2." }); }
    if (!ecs.length) S.comboRun = 0;
    if (crownHold && b.hp < 1 && !(b.fin > 3)) b.hp = 1;
    ["burn", "soak", "daze", "lull", "blight"].forEach(function (k) { if (b.fx[k] > 0) b.fx[k]--; });

    /* v8: the stagger window lasts one turn, then the guard comes back. Team Burst charges. */
    if (b.sw > 0) { b.sw = 0; b.gd = b.gm; if (b.hp > 0) lines.push({ t: "status", txt: b.name + " recovers its guard." }); }
    if (stgNow) b.sw = 1;
    var tbWas = S.tb || 0, tbReady = false;
    if (!tbFire) { S.tb = Math.min(100, tbWas + Math.min(V.cap, Math.round(tbGain))); tbReady = tbWas < 100 && S.tb >= 100; }
    if (tbReady && b.hp > 0) lines.push({ t: "burstready", txt: "TEAM BURST READY! Everyone tap TEAM BURST." });
    acts.forEach(function (a) { if (a.c && a.act !== "snared" && a.act !== "lulled") gainXp(a.c, 1, a.p.n, lines, S); });
    b.tn++;
    S.turns = (S.turns || 0) + 1;
    var koWho = koFirst ? koFirst.w : "", koName = koFirst ? koFirst.c : "";
    var top = null;
    hits.forEach(function (h) { if (h.u && h.d && (!top || h.d > top.d)) top = { u: h.u, d: h.d }; });
    if (top && (!S.hl.hit || top.d > S.hl.hit.d)) S.hl.hit = { u: top.u, d: top.d };
    if (top) acts.forEach(function (a) { if (a.uid === top.u && a.info) b.lt = a.info.typ; });
    lines.forEach(function (l) { if (l.t === "cover" && !S.hl.save) S.hl.save = { u: l.u, txt: "jumped in front of a teammate" }; });
    var teamOk = team && team.ok;
    var sayK = b.hp <= 0 ? "lose" : it.k === "crown" && !teamOk ? "crown" : learnFirst ? "weak" : teamOk ? "block" : hasT(lines, "phase") ? "phase" : hasT(lines, "teamcombo") ? "combo" : duoHit ? "duo" :
      koWho ? "ko" : b.hp < b.mx * 0.25 ? "low" : top ? "aim" : total > 0 ? "hit" : "";
    if (sayK === "aim") { koWho = S.P[top.u].n; }
    /* v5d banter: one creature gets a line on the TV each clash. */
    var bt = null, br = r();
    var hitA = null;
    if (top) acts.forEach(function (a) { if (a.uid === top.u && a.c && !hitA) hitA = a; });
    if (saveBy && br < 0.6) bt = { u: saveBy.u, id: saveBy.id, nm: saveBy.nm, k: "save" };
    else if (koFirst && br < 0.45) bt = { u: koFirst.u, id: koFirst.id, nm: koFirst.c, k: "ko" };
    else if (hitA) bt = { u: hitA.uid, id: hitA.c.id, nm: label(hitA.c), k: "hit" };
    else if (koFirst) bt = { u: koFirst.u, id: koFirst.id, nm: koFirst.c, k: "ko" };
    if (bt && W.banter) { var bb = W.banter(bt.id, bt.k, r()); bt.pe = bb.pe; bt.txt = bb.txt; } else bt = null;
    S.clash = { lines: lines.slice(0, 14), bt: bt, dmg: total, taken: taken, hits: hits.slice(0, 16), n: b.tn, k: it.k,
      say: sayK ? say(S, sayK, koWho, koName) : "", duo: duoHit ? duoHit.d.name : "", raid: raid,
      top: top, sk: sayK, team: team, lrn: learnFirst ? learnFirst.uid : "",
      ec: ecs.slice(0, 4), sp: spOut.slice(0, 6), tb: tbOut, tbr: tbReady ? 1 : 0, stg: stgNow ? 1 : 0, p2: p2Now ? 1 : 0, rise: lines.filter(function (l) { return l.t === "rise"; })[0] || null };
    S.stage = "clash";
    S.endsAt = ctx.now + fdur(S, ctx, "clash") + Math.min(3000, Math.max(0, lines.length - 4) * 350) * (ctx.fast ? 0 : 1);
    return S;
  }
  function hasT(lines, t) {
    for (var i = 0; i < lines.length; i++) if (lines[i].t === t) return true;
    return false;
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
    freeCap(S, true);
    b.tw = null;
    var hall = W.hallInfo(b.n);
    var lines = [];
    S.win = (S.win || 0) + 1;
    var coins = 2 + Math.ceil(S.win / 2) + (S.mod === "bold" ? 3 : 0);
    Object.keys(S.P).forEach(function (uid) {
      var p = S.P[uid];
      p.c += coins;
      p.team.forEach(function (c) {
        if (c.hp <= 0) c.hp = Math.max(1, Math.round(c.mx * 0.25));
        else heal(c, 0.25, 0);
        c.fx = {};
        gainXp(c, c.dealt ? 4 : 3, p.n, lines, S);
        delete c.dealt;
      });
    });
    S.clash = null;
    var nh0 = null;
    for (var f0 = S.map.f + 1; f0 < S.map.fl.length; f0++) if (S.map.fl[f0].h) { nh0 = W.hallInfo(S.map.fl[f0].h); break; }
    var hl = S.hl || {};
    S.hl = {};
    S.hw = { rise: lines.filter(function (l) { return l.t === "rise"; })[0] || null, hl: hl, n: b.n, name: hall.keeper, hall: hall.name, coins: coins, lines: lines.map(function (l) { return l.txt; }).slice(0, 10), blooms: lines.filter(function (l) { return l.t === "bloom"; }).length,
      say: say(S, "lose"), nx: nh0 ? nh0.n : 0, fx: nh0 ? (S.win === midHall(S) && S.feat ? "feat" : counterType(nh0.typ)) : "", camp: campDue(S) ? 1 : 0 };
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
    if (how === "defeat" && S.boss) S.recap.say = say(S, "win");
    if (S.cfg.m === "first") S.recap.first = 1;
    /* v8: a real end score, plus combo / burst counts for the recap chips. */
    S.recap.ecs = S.ecs || 0;
    S.recap.tbs = S.tbs || 0;
    S.recap.score = (S.win || 0) * 100 + (how === "victory" ? 100 : 0) + (S.recap.caught || 0) * 15 + (S.combos || 0) * 5 + (S.ecs || 0) * 5 + (S.tbs || 0) * 20;
    S.recap.kos = 0;
    Object.keys(S.P || {}).forEach(function (uid) { S.recap.kos += (S.P[uid].st && S.P[uid].st.ko) || 0; });
    S.recap.rel = (S.rel || []).slice();
    S.recap.comboBest = S.comboBest || S.ecs || 0;
    if (how === "victory" && S.cfg.m !== "first") {
      S.fame = (S.fame || []).concat([{
        at: ctx.now, day: S.day || "", d: S.cfg.d, l: S.cfg.l, mod: S.mod || "", turns: S.turns || 0,
        names: S.order.filter(function (u) { return S.P[u]; }).map(function (u) { return S.P[u].n; }).slice(0, 6),
        stars: S.order.filter(function (u) { return S.P[u] && S.P[u].team[0]; }).map(function (u) {
          var t = S.P[u].team.slice().sort(function (x, y) { return score(y) - score(x); })[0];
          return { id: t.id, sh: t.sh || 0, nk: t.nk || "" };
        }).slice(0, 6)
      }]).slice(-8);
    }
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
    best("cat", "Catch Ace", "# creatures caught");
    best("as", "Wingmate", "# sighting assists");
    best("cov", "Bodyguard", "# times covering a teammate");
    best("spk", "Brightest Spirit", "# spark damage as a Spirit");
    /* v8.2 co-op awards */
    best("ecs", "Combo Starter", "# Elemental Combos");
    best("gbk", "Guard Breaker", "# Guard pips broken");
    best("sas", "Spirit MVP", "# Spirit assists");
    var bestPair = "", bestN = 0;
    Object.keys(S.bonds || {}).forEach(function (k) { if (S.bonds[k] > bestN) { bestN = S.bonds[k]; bestPair = k; } });
    if (bestPair) {
      var two = bestPair.split("|");
      if (S.P[two[0]] && S.P[two[1]]) awards.push({ u: two[0], u2: two[1], title: "Dream Duo", text: S.P[two[0]].n + " & " + S.P[two[1]].n + ": " + bestN + " duo strike" + (bestN === 1 ? "" : "s") });
    }
    var caught = 0, seen = 0;
    Object.keys(S.dex || {}).forEach(function (id) { seen++; if (S.dex[id] >= 2) caught++; });
    return { awards: awards, halls: S.win || 0, turns: S.turns || 0, caught: caught, seen: seen, combos: S.combos || 0, duos: S.duos || 0,
      goals: (S.goals || []).map(function (g) { return { txt: g.txt, done: g.done }; }), ms: Math.max(0, (S.t1 || 0) - (S.t0 || 0)) };
  }

  /* ---------- tick ---------- */
  function huddleReady(S, ctx) {
    var pres = presentIds(S, ctx);
    if (!pres.length) return false;
    for (var i = 0; i < pres.length; i++) {
      var inp = ctx.inputs && ctx.inputs[pres[i]];
      if (!(inp && inp.a === S.a && inp.k === "vote" && inp.v === "ready")) return false;
    }
    return true;
  }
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
    if (applyExtras(S, ctx)) changed = true;
    var now = ctx.now;
    var timeUp = typeof S.endsAt === "number" && S.endsAt > 0 && now >= S.endsAt;
    var st = S.stage;
    var next = null;
    if (st === "open") {
      if (timeUp) {
        var np0 = presentIds(S, ctx).length;
        next = startRound(S, ctx, "open", "", S.cfg.m === "first" ? (np0 <= 1 ? 3 : 2) : 2 + (S.mod === "swarm" ? 1 : 0) + (np0 <= 2 ? 1 : 0), "swarm");
      }
    } else if (st === "catch") {
      var presC = presentIds(S, ctx);
      var need = S.sight ? presC : Object.keys(S.wm || {}).filter(function (u) { return presC.indexOf(u) !== -1; });
      var allIn = need.length > 0 && need.every(function (u) { var i = ctx.inputs && ctx.inputs[u]; return i && i.a === S.a && i.k === "toss"; });
      if (allIn || timeUp || !need.length) next = resolveRound(S, ctx);
    } else if (st === "result") {
      if (timeUp) {
        if (S.cr) { S.cr.left--; S.cr.n++; }
        next = nextRound(S, ctx);
      }
    } else if (st === "map") {
      var fl = S.map && S.map.fl ? S.map.fl[S.map.f] : null;
      if (fl && fl.o && fl.o.length) {
        var t = tally(S, ctx, fl.o.length);
        if (t.all || timeUp) {
          fl.p = winner(S, t.counts, 81);
          fl.v = t.counts;
          next = enterNode(S, ctx, fl.o[fl.p]);
        }
      }
    } else if (st === "node") {
      if (timeUp) next = finishNode(S, ctx);
    } else if (st === "shop") {
      if (timeUp || inputsReady(S, ctx, "buy")) next = resolveShop(S, ctx);
    } else if (st === "event") {
      var evd = evInfo(S.node && S.node.e);
      var t2 = tally(S, ctx, evd ? evd.opts.length : 2);
      if (t2.all || timeUp) next = resolveEvent(S, ctx, winner(S, t2.counts, 91), t2.counts);
    } else if (st === "intro") {
      if (timeUp || huddleReady(S, ctx)) next = beginTurn(S, ctx);
    } else if (st === "battle") {
      if (timeUp || inputsReady(S, ctx, "act")) next = resolveTurn(S, ctx);
      else if ((S.tb || 0) >= 100 && S.tbq !== S.a && presentIds(S, ctx).some(function (u) { var i = ctx.inputs && ctx.inputs[u]; return i && i.a === S.a && i.k === "act" && i.v === "burst"; })) {
        /* v8: once someone taps TEAM BURST, the rest get a short timer to join. */
        S.tbq = S.a;
        S.endsAt = Math.min(S.endsAt || now + 6000, now + (ctx.fast ? 1500 : 6000));
        changed = true;
      }
    } else if (st === "clash") {
      if (timeUp) next = afterClash(S, ctx);
    } else if (st === "hallwin") {
      if (timeUp) next = afterHall(S, ctx);
    } else if (st === "camp") {
      var presK = presentIds(S, ctx);
      var allK = presK.length > 0 && presK.every(function (u) { return !!campInput(S, ctx, u); });
      if (allK) next = resolveCamp(S, ctx);
      else if (timeUp) {
        /* Brief grace so a drum score in flight still lands before "Nobody played". */
        if (!S.campGrace) { S.campGrace = now + (ctx.fast ? 450 : 900); changed = true; }
        else if (now >= S.campGrace) next = resolveCamp(S, ctx);
      }
    }
    if (next) {
      if (next.stage !== "victory" && next.stage !== "defeat") checkGoals(next, ctx);
      return next;
    }
    return changed ? S : null;
  }


  /* Host save / continue. Mid-run only. Party is stored by player name
     so a later phone (new uid) can reclaim its team. */
  var SAVE_SAFE = { open: 1, result: 1, map: 1, shop: 1, event: 1, node: 1, hallwin: 1, camp: 1, intro: 1 };
  function isSaveSafe(stage) { return !!SAVE_SAFE[stage]; }
  function sameName(a, b) { return cname(a).toLowerCase() === cname(b).toLowerCase(); }
  function saveSummary(S) {
    var names = [], caught = 0, log = 0;
    (S.order || []).forEach(function (uid) {
      var p = S.P[uid];
      if (!p) return;
      names.push(p.n);
      caught += (p.st && p.st.cat) || 0;
    });
    Object.keys(S.dex || {}).forEach(function (id) { if ((S.dex[id] || 0) >= 2) log++; });
    if (!log) log = Object.keys(S.dex || {}).length;
    var total = (S.cfg && S.cfg.l) || 6;
    var hall = Math.min(total, (S.win || 0) + 1);
    return {
      hall: hall, halls: total, win: S.win || 0,
      d: (S.cfg && S.cfg.d) || "standard", l: total, m: (S.cfg && S.cfg.m) || "free",
      names: names, log: log, caught: caught
    };
  }
  function reclaimPlayers(S, ctx) {
    var changed = false;
    var taken = {};
    (ctx.players || []).forEach(function (row) {
      if (S.P[row.uid]) { taken[row.uid] = true; return; }
      var hit = null;
      Object.keys(S.P).forEach(function (k) {
        if (hit || taken[k]) return;
        if (sameName(S.P[k].n, row.name)) hit = k;
      });
      if (!hit) return;
      S.P[row.uid] = S.P[hit];
      S.P[row.uid].n = cname(row.name);
      delete S.P[hit];
      var ix = S.order.indexOf(hit);
      if (ix >= 0) S.order[ix] = row.uid;
      else S.order.push(row.uid);
      taken[row.uid] = true;
      changed = true;
    });
    return changed;
  }
  function packSave(S, now) {
    if (!S || !S.stage || S.stage === "lobby" || S.stage === "victory" || S.stage === "defeat") return null;
    var copy = JSON.parse(JSON.stringify(S));
    delete copy.cue;
    if (copy.stage === "battle" || copy.stage === "clash") {
      copy.stage = "intro";
      copy.clash = null;
      if (copy.boss) copy.boss.intent = null;
    }
    copy.endsAt = 0;
    var party = [];
    var P = {}, order = [];
    (copy.order || []).forEach(function (uid, i) {
      var p = copy.P[uid];
      if (!p) return;
      var k = "s" + i;
      P[k] = p;
      order.push(k);
      party.push({ n: p.n, k: k });
    });
    if (!order.length) return null;
    copy.P = P;
    copy.order = order;
    var sum = saveSummary(copy);
    return { v: 1, at: now || 0, stage: copy.stage, sum: sum, s: copy };
  }
  function applySave(blob, ctx) {
    if (!blob || blob.v !== 1 || !blob.s) return null;
    var S;
    try { S = typeof blob.s === "string" ? JSON.parse(blob.s) : JSON.parse(JSON.stringify(blob.s)); }
    catch (e) { return null; }
    if (!S || !S.P || !S.stage || S.stage === "lobby" || S.stage === "victory" || S.stage === "defeat") return null;
    delete S.cue;
    S.a = (S.a || 0) + 1;
    var wait = 0;
    try { wait = dur(ctx, S.stage === "intro" ? "intro" : S.stage) || 0; } catch (e) { wait = 0; }
    S.endsAt = (ctx && ctx.now || 0) + (wait || 20000);
    reclaimPlayers(S, ctx || {});
    syncPlayers(S, ctx || {});
    return S;
  }

  root.WILD_HALLS_ENGINE = {
    tick: tick,
    newRun: newRun,
    packSave: packSave,
    applySave: applySave,
    isSaveSafe: isSaveSafe,
    saveSummary: saveSummary,
    reclaimPlayers: reclaimPlayers,
    mirrorStage: mirrorStage,
    bestSlot: bestSlot,
    counterType: counterType,
    makeInst: makeInst,
    tryRise: tryRise,
    gainXp: gainXp,
    label: label,
    catchChance: catchChance,
    price: price,
    dayKey: dayKey,
    dailyMod: dailyMod,
    presentIds: presentIds,
    living: living,
    STAGES: STAGES,
    GAMES: GAMES,
    STATUS_NAME: STATUS_NAME,
    DUR: DUR,
    FAST: FAST,
    mulberry: mulberry,
    publicState: publicState,
    meterPhase: meterPhase,
    comboPreview: comboPreview,
    comboPlan: comboPlan,
    intentOf: intentOf,
    intentName: intentName,
    bigIntent: bigIntent,
    phaseHint: phaseHint,
    hallsTotal: hallsTotal,
    STATUS_BY_TYPE: STATUS_BY_TYPE,
    ECOMBO: ECOMBO,
    V8D: V8D,
    v8: V8,
    comboBonusPct: comboBonusPct,
    staggerBonusPct: staggerBonusPct,
    burstGain: burstGain,
    usesTrail: usesTrail,
    buildMap: buildMap,
    tally: tally,
    winner: winner,
    hasRel: hasRel,
    grantRelic: grantRelic,
    mergeHof: mergeHof,
    emptyHof: emptyHof
  };

  function emptyHof() {
    return { seen: {}, rare: {}, bestKo: null, bestTurns: null, bestCombo: 0, bestBurst: 0, runs: 0, wins: 0, crowns: 0 };
  }
  function mergeHof(prev, run) {
    var hof = prev && typeof prev === "object" ? JSON.parse(JSON.stringify(prev)) : emptyHof();
    if (!hof.seen) hof.seen = {};
    if (!hof.rare) hof.rare = {};
    run = run || {};
    hof.runs = (hof.runs || 0) + 1;
    if (run.win) hof.wins = (hof.wins || 0) + 1;
    var notes = [];
    Object.keys(run.dex || {}).forEach(function (id) {
      var lv = run.dex[id] || 0;
      if (lv >= 1 && !hof.seen[id]) { hof.seen[id] = 1; notes.push({ k: "seen", id: id }); }
      if (lv >= 3 && !hof.rare[id]) { hof.rare[id] = 1; notes.push({ k: "rare", id: id }); }
    });
    if (run.win && run.crown) {
      hof.crowns = (hof.crowns || 0) + 1;
      if (typeof run.kos === "number" && (hof.bestKo == null || run.kos < hof.bestKo)) {
        hof.bestKo = run.kos;
        notes.push({ k: "ko", n: run.kos });
      }
    }
    if (run.win && typeof run.turns === "number" && (hof.bestTurns == null || run.turns < hof.bestTurns)) {
      hof.bestTurns = run.turns;
      notes.push({ k: "turns", n: run.turns });
    }
    if ((run.comboBest || 0) > (hof.bestCombo || 0)) {
      hof.bestCombo = run.comboBest;
      notes.push({ k: "combo", n: run.comboBest });
    }
    if ((run.tbs || 0) > (hof.bestBurst || 0)) {
      hof.bestBurst = run.tbs;
      notes.push({ k: "burst", n: run.tbs });
    }
    hof.notes = notes;
    return hof;
  }
})(this);
