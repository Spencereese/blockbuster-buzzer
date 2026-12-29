/* Charades: rules engine, shared by the TV (ES5, Chromium 65) and phones.
   State lives as a JSON string at rooms/{code}/charades/g/s. Any connected
   phone or the TV runs tick() in a transaction on rooms/{code}/charades/g,
   so a backgrounded host never blocks a step (same pattern as Close Enough).
   The actor sends got, skip, and flip. The actor or the host may start
   a turn or leave review (Jackbox-style advance, not a score call):
     start  ready -> a 3-2-1 beat, then act (the clock starts)
     got    the prompt was guessed: +1, next prompt
     skip   next prompt, no point
     flip   review: toggle one prompt between got and missed (actor only)
     next   review -> next turn (or game over)

   State (S):
     v, gid        version, game id
     o             player order at the start (uids)
     mode          teams | ffa
     secs          seconds per turn (30, 60, 90)
     r, n          current round (1-based), rounds (turns per side)
     turns         [{ a: actor uid, s: side }]   side: gold | blue | uid
     ti            current turn index
     ph            ready | count | act | review | over
     at, dl, nx    phase start, turn deadline, review auto-next time
     cats          enabled packs
     deck, di      prompts this game, next deck index
     cur           the prompt on the actor's phone ("" outside act)
     log           this turn's prompts [{ w, ok }]
     sc            scores by side
     res           last finished turn { ti, a, s, log, pts }
     e             { id, k } last event (sounds, flashes)
     pz            last pause id already shifted */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
  var TEAM_COLORS = { gold: "#f2b632", blue: "#1a4a9c" };
  /* Ink that stays at least 4.5:1 on that fill. Light gold needs dark type. */
  function chipInk(hex) {
    var h = String(hex || "").replace("#", "");
    var i, c, L;
    function lin(n) { n = n / 255; return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); }
    if (h.length !== 6) return "#14110e";
    L = 0;
    for (i = 0; i < 3; i++) {
      c = parseInt(h.substr(i * 2, 2), 16);
      if (isNaN(c)) return "#14110e";
      L += (i === 0 ? 0.2126 : i === 1 ? 0.7152 : 0.0722) * lin(c);
    }
    return L > 0.18 ? "#14110e" : "#ffffff";
  }
  var SECS = [30, 60, 90];
  var ROUNDS = [2, 3, 4];
  var REVIEW_MS = 15000;
  var COUNT_MS = 3000;

  function P() { return root.CharadesPacks; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function copy(o) { var out = {}, k; for (k in o) if (o.hasOwnProperty(k)) out[k] = o[k]; return out; }
  function rid(rng) { return Math.floor(rng() * 2176782336).toString(36); }
  function shuffle(list, rng) {
    var a = list.slice(), i, j, t;
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* ---------- settings ---------- */
  function cleanCfg(cfg) {
    cfg = cfg || {};
    var cats = [], all = P().CATS.concat(["custom"]), i, list = cfg.cats;
    if (typeof list === "string") list = list.split(",");
    if (Array.isArray(list)) {
      for (i = 0; i < all.length; i++) if (list.indexOf(all[i]) !== -1) cats.push(all[i]);
    }
    if (!cats.length && !Array.isArray(list)) cats = P().CATS.slice();
    return {
      mode: cfg.mode === "teams" ? "teams" : "ffa",
      secs: SECS.indexOf(Number(cfg.secs)) !== -1 ? Number(cfg.secs) : 60,
      rounds: ROUNDS.indexOf(Number(cfg.rounds)) !== -1 ? Number(cfg.rounds) : 3,
      cats: cats
    };
  }

  function pool(cats, custom) {
    var out = [], seen = {}, i, j, list, w;
    for (i = 0; i < cats.length; i++) {
      list = cats[i] === "custom" ? P().clean(custom || []) : (P().packs[cats[i]] || []);
      for (j = 0; j < list.length; j++) {
        w = list[j];
        if (seen[w.toLowerCase()]) continue;
        if (root.GnHouse && root.GnHouse.allow && !root.GnHouse.allow("charades", w)) continue;
        seen[w.toLowerCase()] = 1;
        out.push(w);
      }
    }
    return out;
  }

  /* ---------- teams ---------- */
  /* teams: { uid: gold|blue } as written on players. Unpicked players get
     the smaller team, in join order. */
  function assignTeams(order, teams) {
    var out = {}, n = { gold: 0, blue: 0 }, i, t;
    teams = teams || {};
    for (i = 0; i < order.length; i++) {
      t = teams[order[i]];
      if (t === "gold" || t === "blue") { out[order[i]] = t; n[t]++; }
    }
    for (i = 0; i < order.length; i++) {
      if (out[order[i]]) continue;
      t = n.gold <= n.blue ? "gold" : "blue";
      out[order[i]] = t;
      n[t]++;
    }
    return out;
  }
  function teamOk(order, teams) {
    var t = assignTeams(order, teams), n = { gold: 0, blue: 0 }, i;
    for (i = 0; i < order.length; i++) n[t[order[i]]]++;
    return n.gold > 0 && n.blue > 0;
  }

  function planTurns(order, mode, teams, rounds) {
    var turns = [], r, i, sides, k, members, next = {};
    if (mode === "teams") {
      sides = ["gold", "blue"];
      members = { gold: [], blue: [] };
      for (i = 0; i < order.length; i++) members[teams[order[i]]].push(order[i]);
      /* A side with nobody can't act: leave it out. */
      sides = sides.filter(function (s) { return members[s].length > 0; });
    } else {
      sides = order.slice();
      members = {};
      for (i = 0; i < order.length; i++) members[order[i]] = [order[i]];
    }
    for (r = 0; r < rounds; r++) {
      for (k = 0; k < sides.length; k++) {
        var s = sides[k];
        var at = next[s] || 0;
        turns.push({ a: members[s][at % members[s].length], s: s });
        next[s] = at + 1;
      }
    }
    return turns;
  }

  /* ---------- prompts ---------- */
  function draw(S, rng) {
    if (!S.deck || !S.deck.length) { S.cur = ""; return; }
    if (S.di >= S.deck.length) { S.deck = shuffle(S.deck, rng); S.di = 0; }
    S.cur = S.deck[S.di++];
  }

  function houseMul() {
    var h = root.GnHouse;
    var m = h && h.mul ? h.mul() : 1;
    return m === 1.5 || m === 2 ? m : 1;
  }
  function scaledSecs(secs) { return Math.max(1, Math.round(Number(secs) * houseMul())); }
  function ev(S, k) { S.e = { id: ((S.e && S.e.id) || 0) + 1, k: k }; }

  function turn(S) { return S.turns && S.turns[S.ti] ? S.turns[S.ti] : null; }
  function actor(S) { var t = turn(S); return t ? t.a : ""; }
  function side(S) { var t = turn(S); return t ? t.s : ""; }

  function points(log) {
    var n = 0, i;
    for (i = 0; i < (log || []).length; i++) if (log[i].ok) n++;
    return n;
  }

  function openReady(S, now) {
    S.ph = "ready";
    S.at = now;
    S.dl = 0;
    S.nx = 0;
    S.cur = "";
    S.log = [];
    ev(S, "ready");
  }

  function endTurn(S, now) {
    var t = turn(S);
    S.cur = "";
    S.res = { ti: S.ti, a: t ? t.a : "", s: t ? t.s : "", log: S.log || [], pts: points(S.log) };
    S.ph = "review";
    S.at = now;
    S.dl = 0;
    S.nx = now + REVIEW_MS;
    ev(S, "time");
  }

  /* Leave review: bank the turn's points, go to the next turn. */
  function leaveReview(S, now) {
    var res = S.res || {};
    if (res.s) S.sc[res.s] = (S.sc[res.s] || 0) + points(res.log);
    if (S.ti + 1 >= S.turns.length) {
      S.ph = "over";
      ev(S, "over");
      return true;
    }
    S.ti++;
    var prev = Math.floor((S.ti - 1) / S.sides), cur = Math.floor(S.ti / S.sides);
    S.r = cur + 1;
    openReady(S, now);
    if (cur > prev) ev(S, "round");
    return false;
  }

  function newGame(order, cfg, teams, custom, now, rng) {
    rng = rng || Math.random;
    cfg = cleanCfg(cfg);
    var tm = cfg.mode === "teams" ? assignTeams(order, teams) : {};
    var S = {
      v: 1, gid: rid(rng), o: order.slice(), mode: cfg.mode, secs: scaledSecs(cfg.secs), n: cfg.rounds, r: 1,
      tm: tm, cats: cfg.cats.slice(), ti: 0, sc: {}, log: [], cur: "", e: { id: 0, k: "" }
    };
    S.turns = planTurns(order, cfg.mode, tm, cfg.rounds);
    S.sides = cfg.mode === "teams" ? 2 : Math.max(1, order.length);
    var i, s;
    for (i = 0; i < S.turns.length; i++) { s = S.turns[i].s; if (typeof S.sc[s] !== "number") S.sc[s] = 0; }
    S.deck = shuffle(pool(cfg.cats, custom), rng);
    S.di = 0;
    openReady(S, now);
    return S;
  }

  function canStart(order, cfg, teams, custom) {
    cfg = cleanCfg(cfg);
    if (order.length < 2) return false;
    if (cfg.mode === "teams" && !teamOk(order, teams)) return false;
    if (!pool(cfg.cats, custom).length) return false;
    return true;
  }

  /* Move timers on by a finished pause, once per pause. */
  function shiftPause(S, life) {
    var lp = life && life.lastPause;
    if (!lp || !lp.id || S.pz === lp.id) return false;
    S.pz = lp.id;
    var by = typeof lp.ms === "number" && lp.ms > 0 ? lp.ms : 0;
    if (!by) return true;
    if (S.dl && S.dl > lp.at) S.dl += by;
    if (S.nx && S.nx > lp.at) S.nx += by;
    return true;
  }

  function isActorOrHost(S, opts, by) {
    return !!by && (by === actor(S) || by === opts.host);
  }

  /* The actor is still in the live order. No order means nobody has left. */
  function actorHere(S, order) {
    var a = actor(S);
    if (!a || !order) return true;
    return order.indexOf(a) !== -1;
  }
  /* Drop turns whose actor has left so they stop coming up. A turn already
     in progress is closed out (points they earned still count) and skipped. */
  function skipLeft(S, now, order) {
    var guard = 0, over = false, moved = false;
    if (!order || !order.length) return { over: false, moved: false };
    while (!over && S.ph !== "over" && !actorHere(S, order) && guard < 60) {
      guard += 1;
      moved = true;
      if (S.ph === "review") { over = leaveReview(S, now); continue; }
      if (S.ph === "act" || S.ph === "count") {
        endTurn(S, now);
        over = leaveReview(S, now);
        continue;
      }
      if (S.ti + 1 >= S.turns.length) {
        S.ph = "over";
        ev(S, "over");
        over = true;
      } else {
        S.ti += 1;
        var prevR = Math.floor((S.ti - 1) / S.sides), curR = Math.floor(S.ti / S.sides);
        S.r = curR + 1;
        openReady(S, now);
        if (curR > prevR) ev(S, "round");
      }
    }
    return { over: over, moved: moved };
  }

  /* One due step, or one move. opts: order, cfg, teams, custom, life, host,
     move { k, by, i }, rng. Returns { changed, g }. */
  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var order = opts.order || [];
    var rng = opts.rng || Math.random;
    var life = opts.life || {};
    var move = opts.move || null;
    if (life.pause || life.closed) return { changed: false, g: g };
    var stage = g.stage || "lobby";
    var S, out, changed = false, over = false;
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) {
      if (order.length < 2) return { changed: false, g: g };
      S = newGame(order, opts.cfg, opts.teams, opts.custom, now, rng);
      if (life.lastPause && life.lastPause.id) S.pz = life.lastPause.id;
      out = copy(g);
      out.stage = "play";
      out.s = JSON.stringify(S);
      out.a = (typeof g.a === "number" ? g.a : 0) + 1;
      out.start = null;
      return { changed: true, g: out };
    }
    if (stage !== "play" || typeof g.s !== "string") return { changed: false, g: g };
    try { S = JSON.parse(g.s); } catch (e) { return { changed: false, g: g }; }
    if (shiftPause(S, life)) changed = true;
    var skipped = skipLeft(S, now, order);
    if (skipped.moved) changed = true;
    if (skipped.over) over = true;

    if (!over && S.ph === "ready") {
      if (move && move.k === "start" && isActorOrHost(S, opts, move.by)) {
        S.ph = "count";
        S.at = now;
        S.nx = now + COUNT_MS;
        S.dl = 0;
        ev(S, "count");
        changed = true;
      }
    } else if (!over && S.ph === "count") {
      if (now >= S.nx) {
        S.ph = "act";
        S.at = now;
        S.dl = now + S.secs * 1000;
        S.log = [];
        draw(S, rng);
        ev(S, "go");
        changed = true;
      }
    } else if (!over && S.ph === "act") {
      if (now >= S.dl) {
        endTurn(S, now);
        changed = true;
      } else if (move && (move.k === "got" || move.k === "skip") && move.by === actor(S)) {
        S.log.push({ w: S.cur, ok: move.k === "got" ? 1 : 0 });
        draw(S, rng);
        ev(S, move.k);
        changed = true;
      } else if (move && move.k === "end" && isActorOrHost(S, opts, move.by)) {
        endTurn(S, now);
        changed = true;
      }
    } else if (!over && S.ph === "review") {
      if (move && move.k === "flip" && move.by === actor(S) && S.res && S.res.log[move.i]) {
        S.res.log[move.i].ok = S.res.log[move.i].ok ? 0 : 1;
        S.res.pts = points(S.res.log);
        changed = true;
      } else if ((move && move.k === "next" && isActorOrHost(S, opts, move.by)) || now >= S.nx) {
        over = leaveReview(S, now);
        changed = true;
      }
    }
    /* A step can land on someone who already left. Skip them before saving
       so the TV never deals them a turn. */
    if (!over) {
      var again = skipLeft(S, now, order);
      if (again.moved) changed = true;
      if (again.over) over = true;
    }
    if (!changed) return { changed: false, g: g };
    out = copy(g);
    out.s = JSON.stringify(S);
    out.a = (typeof g.a === "number" ? g.a : 0) + 1;
    if (over) out.stage = "over";
    return { changed: true, g: out };
  }

  /* Sides in score order: [{ s, pts }] */
  function ranked(S) {
    var list = [], seen = {}, i, s;
    for (i = 0; i < S.turns.length; i++) {
      s = S.turns[i].s;
      if (seen[s]) continue;
      seen[s] = 1;
      list.push({ s: s, pts: (S.sc && S.sc[s]) || 0, k: i });
    }
    list.sort(function (a, b) { return (b.pts - a.pts) || (a.k - b.k); });
    return list;
  }
  function winners(S) {
    var list = ranked(S), out = [], i;
    if (!list.length) return out;
    for (i = 0; i < list.length; i++) if (list[i].pts === list[0].pts) out.push(list[i].s);
    return out;
  }
  /* The side a player scores for. */
  function sideOf(S, pid) {
    if (!S) return "";
    if (S.mode === "teams") return (S.tm && S.tm[pid]) || "";
    return pid;
  }

  root.CharadesEngine = {
    AVATARS: AVATARS, TEAM_COLORS: TEAM_COLORS, chipInk: chipInk, SECS: SECS, ROUNDS: ROUNDS, REVIEW_MS: REVIEW_MS, COUNT_MS: COUNT_MS,
    cleanCfg: cleanCfg, pool: pool, assignTeams: assignTeams, teamOk: teamOk, planTurns: planTurns,
    newGame: newGame, canStart: canStart, tick: tick, turn: turn, actor: actor, side: side,
    points: points, ranked: ranked, winners: winners, sideOf: sideOf
  };
})(typeof window !== "undefined" ? window : this);
