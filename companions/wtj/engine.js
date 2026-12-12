/* Who's the Jew?: rules engine, shared by the TV (ES5, Chromium 65) and phones.
   Hidden-role party game for 4 to 10 players. The host picks how many players
   are secretly Jewish (1 or 2). Role cards live in secret/{code}/wtj/r/{uid}
   and votes in secret/{code}/wtj/v/{uid}; only that player (plus the host who
   dealt) can read them. At the reveal the dealer (host phone, or the TV when
   there is no phone host) copies them into the public state.
   Public state is a JSON string at rooms/{code}/wtj/g/s. Any connected phone
   or the TV runs tick() in a transaction on rooms/{code}/wtj/g.

   State (S):
     v, gid        version, game id (keys the secret role/vote rows)
     o             player order (uids, join order at the start)
     jc            secret Jewish players (1 or 2)
     np            prompt rounds (2 or 3)
     ts            seconds per turn
     pr            prompt indexes for this game
     pi, ti        current prompt round, current turn within it
     st            uid who starts this prompt round
     ph            deal | talk | vote | reveal | final
     id            step id (inputs carry q = id)
     at, dl        step start, step deadline
     seen          { uid: 1 } peeked at their card (deal)
     res           reveal: { jews: [], votes: { uid: [targets] }, tally: {}, caught: [], pts: {}, base: {} }
     sc            running scores across games in this room
     gn            games played in this room
     e             { id, k } last event (sounds)
     pz            last pause id already shifted */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
  var MIN_PLAYERS = 4;
  var MAX_PLAYERS = 10;
  var T = { deal: 45000, vote: 45000, revealEach: 2600, revealTail: 9000 };
  var FAST = 0.2;
  var PTS = { vote: 100, survive: 200 };
  var JEW_OPTS = [1, 2];
  var PROMPT_OPTS = [2, 3];
  var TURN_OPTS = [30, 45, 60];

  function prompts() { return root.WtjPrompts || []; }
  function cleanCfg(c) {
    c = c || {};
    var jews = JEW_OPTS.indexOf(c.jews) !== -1 ? c.jews : 1;
    var np = PROMPT_OPTS.indexOf(c.prompts) !== -1 ? c.prompts : 2;
    var turn = TURN_OPTS.indexOf(c.turn) !== -1 ? c.turn : 45;
    return { jews: jews, prompts: np, turn: turn, fast: c.fast === true };
  }
  function ms(S, v) { return Math.round(v * (S && S.fast ? FAST : 1)); }
  function copyG(g) { var o = {}, k; for (k in g) if (g.hasOwnProperty(k)) o[k] = g[k]; return o; }
  function ev(S, k) { S.e = { id: ((S.e && S.e.id) || 0) + 1, k: k }; }
  function shuffle(list, rng) {
    var a = list.slice(), i, j, t;
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function gid(rng) {
    var s = "", abc = "abcdefghijkmnpqrstuvwxyz23456789", i;
    for (i = 0; i < 8; i++) s += abc.charAt(Math.floor(rng() * abc.length));
    return s;
  }
  function indexOf(list, v) { for (var i = 0; i < list.length; i++) if (list[i] === v) return i; return -1; }

  /* Players still seated, in game order. */
  function seated(S, order) {
    var out = [], i;
    for (i = 0; i < S.o.length; i++) if (indexOf(order, S.o[i]) !== -1) out.push(S.o[i]);
    return out;
  }

  /* Turn order for prompt round pi: starts at S.st, then around the table. */
  function turnOrder(S, order) {
    var list = seated(S, order);
    var start = indexOf(list, S.st);
    if (start < 0) start = 0;
    return list.slice(start).concat(list.slice(0, start));
  }
  function speaker(S, order) {
    var t = turnOrder(S, order);
    return t.length ? t[S.ti % t.length] : "";
  }

  function pickPrompts(n, rng, avoid) {
    var all = prompts(), pool = [], i;
    for (i = 0; i < all.length; i++) if (indexOf(avoid || [], i) === -1) pool.push(i);
    if (pool.length < n) { pool = []; for (i = 0; i < all.length; i++) pool.push(i); }
    return shuffle(pool, rng).slice(0, n);
  }

  /* Roles for a new game: jc random players are Jewish. */
  function deal(order, jc, rng) {
    var picks = shuffle(order, rng).slice(0, jc), out = {}, i;
    for (i = 0; i < order.length; i++) out[order[i]] = indexOf(picks, order[i]) !== -1;
    return out;
  }

  function newGame(order, cfg, now, rng, prev, gameId) {
    cfg = cleanCfg(cfg);
    var avoid = prev && prev.pr ? prev.pr : [];
    var S = {
      v: 1, gid: gameId || gid(rng), o: order.slice(0, MAX_PLAYERS), jc: cfg.jews, np: cfg.prompts, ts: cfg.turn, fast: cfg.fast,
      pr: pickPrompts(cfg.prompts, rng, avoid), pi: 0, ti: 0, id: 1,
      ph: "deal", at: now, seen: {}, sc: (prev && prev.sc) || {}, gn: ((prev && prev.gn) || 0) + 1
    };
    S.st = S.o.length ? S.o[Math.floor(rng() * S.o.length)] : "";
    S.dl = now + ms(S, T.deal);
    ev(S, "deal");
    return S;
  }

  function input(ins, uid, S, k) {
    var r = ins && ins[uid];
    return !!(r && r.q === S.id && (!k || r.k === k));
  }
  function allSeen(S, order, ins) {
    var list = seated(S, order), i;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) if (!(S.seen && S.seen[list[i]]) && !input(ins, list[i], S, "seen")) return false;
    return true;
  }
  function allVoted(S, order, voted) {
    var list = seated(S, order), i;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) if (!(voted && voted[list[i]] && voted[list[i]].g === S.gid)) return false;
    return true;
  }
  function nextStep(S, now) { S.id += 1; S.at = now; }

  function startTalk(S, now) {
    S.ph = "talk";
    nextStep(S, now);
    S.dl = now + ms(S, S.ts * 1000);
    ev(S, "talk");
  }
  function startVote(S, now) {
    S.ph = "vote";
    nextStep(S, now);
    S.dl = now + ms(S, T.vote);
    ev(S, "vote");
  }
  /* Next speaker, next prompt round, or the vote. */
  function advanceTurn(S, now, order) {
    var t = turnOrder(S, order);
    if (S.ti + 1 < t.length) {
      S.ti += 1;
      nextStep(S, now);
      S.dl = now + ms(S, S.ts * 1000);
      ev(S, "turn");
      return;
    }
    if (S.pi + 1 < S.pr.length) {
      S.pi += 1;
      S.ti = 0;
      /* Hand the first turn of the next prompt to the next player around. */
      var list = seated(S, order), at = indexOf(list, S.st);
      if (list.length) S.st = list[(at + 1 + list.length) % list.length];
      nextStep(S, now);
      S.dl = now + ms(S, S.ts * 1000);
      ev(S, "prompt");
      return;
    }
    startVote(S, now);
  }

  /* Vote list from a stored row: [a] or [a, b]. */
  function picksOf(row) {
    var out = [];
    if (!row) return out;
    if (typeof row.a === "string" && row.a) out.push(row.a);
    if (typeof row.b === "string" && row.b && row.b !== row.a) out.push(row.b);
    return out;
  }

  /* Scoring.
     roles: { uid: true } for Jewish (merged from secret + published rows).
     votes: { uid: [targets] }.
     Caught: the jc players with the most votes. A tie at the cut means the
     tied players are not caught (a split vote lets them slip away). */
  function score(S, roles, votes, order) {
    var list = seated(S, order), jews = [], tally = {}, i, j, v;
    for (i = 0; i < S.o.length; i++) if (roles[S.o[i]] === true) jews.push(S.o[i]);
    for (i = 0; i < S.o.length; i++) tally[S.o[i]] = 0;
    var clean = {};
    for (i = 0; i < S.o.length; i++) {
      v = votes[S.o[i]] || [];
      clean[S.o[i]] = [];
      for (j = 0; j < v.length && clean[S.o[i]].length < S.jc; j++) {
        if (v[j] !== S.o[i] && indexOf(S.o, v[j]) !== -1 && indexOf(clean[S.o[i]], v[j]) === -1) {
          clean[S.o[i]].push(v[j]);
          tally[v[j]] = (tally[v[j]] || 0) + 1;
        }
      }
    }
    var ranked = S.o.slice().sort(function (a, b) { return (tally[b] || 0) - (tally[a] || 0); });
    var caught = [];
    /* The cut is the vote count of the first player outside the top jc.
       Anyone strictly above it is caught; a tie across the cut saves the
       tied players (a split vote lets them slip away). */
    var cut = ranked.length > S.jc ? (tally[ranked[S.jc]] || 0) : -1;
    for (i = 0; i < ranked.length && i < S.jc; i++) {
      if ((tally[ranked[i]] || 0) > cut && (tally[ranked[i]] || 0) > 0) caught.push(ranked[i]);
    }
    var pts = {}, base = {};
    for (i = 0; i < S.o.length; i++) { pts[S.o[i]] = 0; base[S.o[i]] = (S.sc && S.sc[S.o[i]]) || 0; }
    for (i = 0; i < S.o.length; i++) {
      var p = clean[S.o[i]];
      for (j = 0; j < p.length; j++) if (indexOf(jews, p[j]) !== -1) pts[S.o[i]] += PTS.vote;
    }
    for (i = 0; i < jews.length; i++) if (indexOf(caught, jews[i]) === -1) pts[jews[i]] += PTS.survive;
    var sc = {};
    for (i = 0; i < S.o.length; i++) sc[S.o[i]] = base[S.o[i]] + pts[S.o[i]];
    S.res = { jews: jews, votes: clean, tally: tally, caught: caught, pts: pts, base: base, n: list.length };
    S.sc = sc;
  }

  function revealMs(S) {
    return ms(S, T.revealEach * (S.o.length + 1) + T.revealTail);
  }

  function shiftPause(S, life) {
    var lp = life && life.lastPause;
    if (!lp || !lp.id || S.pz === lp.id) return false;
    var d = (typeof lp.end === "number" && typeof lp.start === "number") ? lp.end - lp.start : 0;
    S.pz = lp.id;
    if (d > 0) { if (S.dl) S.dl += d; if (S.at) S.at += d; }
    return true;
  }

  /* opts: order, ins (public wtj/in), adv (wtj/adv step id), cfg, life,
     roles ({uid: bool}) and votes ({uid: [targets]}) when known,
     dealer (true if this device may start a game: it dealt the roles),
     rng, now. */
  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var order = opts.order || [];
    var rng = opts.rng || Math.random;
    var life = opts.life || {};
    if (life.pause || life.closed) return { changed: false, g: g };
    var stage = g.stage || "lobby";
    var S, out, changed = false, over = false;
    var prev = null;
    if (typeof g.s === "string" && g.s) { try { prev = JSON.parse(g.s); } catch (e) { prev = null; } }
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) {
      if (!opts.dealer || order.length < MIN_PLAYERS) return { changed: false, g: g };
      S = newGame(order, opts.cfg, now, rng, stage === "over" ? prev : null, (typeof g.deal === "string" && g.deal) || opts.gid);
      if (life.lastPause && life.lastPause.id) S.pz = life.lastPause.id;
      out = copyG(g);
      out.stage = "play";
      out.s = JSON.stringify(S);
      out.a = (typeof g.a === "number" ? g.a : 0) + 1;
      out.start = null;
      out.short = null;
      return { changed: true, g: out };
    }
    if (stage === "play" && order.length > 0 && order.length < MIN_PLAYERS) {
      out = copyG(g);
      out.stage = "lobby";
      out.short = 1;
      out.s = "";
      out.a = (typeof g.a === "number" ? g.a : 0) + 1;
      return { changed: true, g: out };
    }
    if (stage !== "play" || !prev) return { changed: false, g: g };
    S = prev;
    if (shiftPause(S, life)) changed = true;
    var ins = opts.ins || {};
    var adv = typeof opts.adv === "number" && opts.adv === S.id;
    var i, list;
    if (S.ph === "deal") {
      list = seated(S, order);
      var seen = S.seen || {};
      for (i = 0; i < list.length; i++) if (!seen[list[i]] && input(ins, list[i], S, "seen")) { seen[list[i]] = 1; changed = true; }
      S.seen = seen;
      if (adv || now >= S.dl || allSeen(S, order, ins)) { startTalk(S, now); changed = true; }
    } else if (S.ph === "talk") {
      var who = speaker(S, order);
      if (!who || adv || now >= S.dl || input(ins, who, S, "done")) { advanceTurn(S, now, order); changed = true; }
    } else if (S.ph === "vote") {
      var voted = opts.voted || {};
      if (adv || now >= S.dl + 700 || allVoted(S, order, voted)) {
        S.ph = "reveal";
        nextStep(S, now);
        S.dl = 0;
        ev(S, "reveal");
        changed = true;
      }
    }
    if (S.ph === "reveal") {
      if (!S.res && opts.roles) {
        score(S, opts.roles, opts.votes || {}, order);
        S.dl = now + revealMs(S);
        changed = true;
      }
      if (S.res && (adv || now >= S.dl)) {
        S.ph = "final";
        nextStep(S, now);
        ev(S, "over");
        over = true;
        changed = true;
      }
    }
    if (!changed) return { changed: false, g: g };
    out = copyG(g);
    out.s = JSON.stringify(S);
    out.a = (typeof g.a === "number" ? g.a : 0) + 1;
    if (over) out.stage = "over";
    return { changed: true, g: out };
  }

  function ranked(S) {
    return (S.o || []).slice().sort(function (a, b) { return ((S.sc || {})[b] || 0) - ((S.sc || {})[a] || 0); });
  }
  function winners(S) {
    var r = ranked(S), top = r.length ? ((S.sc || {})[r[0]] || 0) : 0, out = [], i;
    for (i = 0; i < r.length; i++) if (((S.sc || {})[r[i]] || 0) === top) out.push(r[i]);
    return out;
  }

  root.WtjEngine = {
    AVATARS: AVATARS, MIN_PLAYERS: MIN_PLAYERS, MAX_PLAYERS: MAX_PLAYERS, T: T, PTS: PTS,
    JEW_OPTS: JEW_OPTS, PROMPT_OPTS: PROMPT_OPTS, TURN_OPTS: TURN_OPTS,
    cleanCfg: cleanCfg, newGame: newGame, deal: deal, tick: tick, seated: seated, turnOrder: turnOrder,
    speaker: speaker, picksOf: picksOf, score: score, ranked: ranked, winners: winners, revealMs: revealMs, ms: ms
  };
})(typeof window !== "undefined" ? window : this);
