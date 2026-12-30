/* Survey Showdown: rules engine, shared by the TV (ES5, Chromium 65) and phones.
   State lives as a JSON string at rooms/{code}/survey/g/s. Any connected
   phone or the TV runs tick() in a transaction. Phones write moves to
   survey/in/{uid} with q = the current step id. Answers are auto-judged. */
(function (root) {
  "use strict";

  var T = { intro: 2800, face: 15000, ans: 20000, pick: 12000, steal: 20000, reveal: 4200, round: 2800, fm: 45000, fmintro: 3200, hold: 1600 };
  var ARTICLES = { a: 1, an: 1, the: 1 };

  function P() { return root.SurveyPacks; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function copyG(g) {
    var out = {}, k;
    for (k in g) if (g.hasOwnProperty(k)) out[k] = g[k];
    return out;
  }
  function rid(rng) {
    var s = "", i, n;
    rng = rng || Math.random;
    for (i = 0; i < 8; i++) { n = Math.floor(rng() * 36); s += (n < 10 ? String(n) : String.fromCharCode(87 + n)); }
    return s;
  }
  function ev(S, k, now) {
    S.e = { id: ((S.e && S.e.id) || 0) + 1, k: k, at: now };
  }
  function scale(S, ms) {
    var sp = S && S.sp ? S.sp : 1;
    return Math.max(200, Math.round(ms * sp));
  }

  function norm(v) {
    var s = String(v || "").toLowerCase();
    s = s.replace(/&/g, " and ");
    s = s.replace(/[^a-z0-9 ]+/g, " ");
    s = s.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    var parts = s.split(" "), out = [], i, w;
    for (i = 0; i < parts.length; i++) {
      w = parts[i];
      if (!w || ARTICLES[w]) continue;
      if (w.length > 3 && w.charAt(w.length - 1) === "s" && w.charAt(w.length - 2) !== "s") w = w.slice(0, -1);
      out.push(w);
    }
    return out.join(" ");
  }

  function lev(a, b) {
    a = String(a || ""); b = String(b || "");
    var al = a.length, bl = b.length, i, j, prev, cur, cost, tmp;
    if (!al) return bl;
    if (!bl) return al;
    prev = [];
    for (j = 0; j <= bl; j++) prev[j] = j;
    for (i = 1; i <= al; i++) {
      cur = [i];
      for (j = 1; j <= bl; j++) {
        cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        tmp = prev[j] + 1;
        if (cur[j - 1] + 1 < tmp) tmp = cur[j - 1] + 1;
        if (prev[j - 1] + cost < tmp) tmp = prev[j - 1] + cost;
        cur[j] = tmp;
      }
      prev = cur;
    }
    return prev[bl];
  }

  function closeEnough(a, b) {
    a = String(a || ""); b = String(b || "");
    if (!a || !b) return false;
    if (a === b) return true;
    var d = lev(a, b);
    var n = a.length > b.length ? a.length : b.length;
    if (n <= 5) return d <= 1;
    return d <= 2;
  }

  function tokens(s) { return String(s || "").split(" ").filter(function (w) { return !!w; }); }

  function phraseHit(guess, phrase) {
    var g = " " + guess + " ";
    var p = " " + phrase + " ";
    if (!phrase) return false;
    if (g.indexOf(p) !== -1) return true;
    if (closeEnough(guess, phrase)) return true;
    var gt = tokens(guess), pt = tokens(phrase), i, j, hit;
    if (pt.length === 1) {
      for (i = 0; i < gt.length; i++) if (closeEnough(gt[i], pt[0])) return true;
    } else {
      hit = 0;
      for (i = 0; i < pt.length; i++) {
        for (j = 0; j < gt.length; j++) if (closeEnough(gt[j], pt[i])) { hit += 1; break; }
      }
      if (hit === pt.length) return true;
    }
    return false;
  }

  function answersOf(q) {
    if (!q) return [];
    if (q.a && q.a.length) return q.a;
    return [];
  }

  function match(guess, q, skipOpen) {
    var n = norm(guess);
    var list = answersOf(q);
    var i, j, row, keys, key, best = null;
    if (!n) return { hit: false, idx: -1, pts: 0, label: "" };
    for (i = 0; i < list.length; i++) {
      row = list[i];
      if (skipOpen && row.open) continue;
      keys = [row.t].concat(row.s || []);
      for (j = 0; j < keys.length; j++) {
        key = norm(keys[j]);
        if (!key) continue;
        if (phraseHit(n, key) || phraseHit(key, n)) {
          if (!best || i < best.idx) best = { hit: true, idx: i, pts: row.p || 0, label: row.t };
          break;
        }
      }
    }
    return best || { hit: false, idx: -1, pts: 0, label: "" };
  }

  function cleanCfg(cfg) {
    cfg = cfg || {};
    var pack = String(cfg.pack || "mix");
    var packs = P() && P().packs ? P().packs : {};
    if (!packs[pack]) pack = "mix";
    var rounds = cfg.rounds === 5 ? 5 : 3;
    return {
      pack: pack,
      rounds: rounds,
      mul: cfg.mul !== false,
      fm: cfg.fm !== false,
      fast: !!cfg.fast
    };
  }

  function balanceTeams(order, picks) {
    picks = picks || {};
    var gold = [], blue = [], i, pid, side, nG, nB;
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      side = picks[pid];
      if (side === "gold") gold.push(pid);
      else if (side === "blue") blue.push(pid);
    }
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      if (picks[pid] === "gold" || picks[pid] === "blue") continue;
      nG = gold.length; nB = blue.length;
      if (nG <= nB) gold.push(pid); else blue.push(pid);
    }
    if (!gold.length && blue.length > 1) gold.push(blue.pop());
    if (!blue.length && gold.length > 1) blue.push(gold.pop());
    return { gold: gold, blue: blue };
  }

  function picksFrom(players) {
    var out = {}, pid, row;
    players = players || {};
    for (pid in players) if (players.hasOwnProperty(pid)) {
      row = players[pid] || {};
      if (row.team === "gold" || row.team === "blue") out[pid] = row.team;
    }
    return out;
  }

  function pool(cfg, avoid) {
    var packs = P() && P().packs ? P().packs : {};
    var pack = packs[cfg.pack] || packs.mix || { qs: [] };
    var qs = pack.qs || [], out = [], i, used = {};
    avoid = avoid || [];
    for (i = 0; i < avoid.length; i++) used[avoid[i]] = 1;
    for (i = 0; i < qs.length; i++) if (!used[qs[i].id]) out.push(qs[i]);
    return out.length ? out : qs.slice();
  }

  function cloneQ(src) {
    var a = [], i, row;
    for (i = 0; i < (src.a || []).length; i++) {
      row = src.a[i];
      a.push({ t: row.t, p: row.p, s: (row.s || []).slice(), open: 0 });
    }
    return { id: src.id, t: src.q, a: a };
  }

  function pickQ(S, rng, fm) {
    var list = pool({ pack: S.pk }, S.used);
    var i, q;
    if (!list.length) return null;
    i = Math.floor((rng || Math.random)() * list.length);
    q = cloneQ(list[i]);
    S.used.push(q.id);
    if (fm) return q;
    S.q = q;
    S.bd = q.a;
    return q;
  }

  function teamOf(S, uid) {
    if (!S || !S.tm) return "";
    if (S.tm.gold.indexOf(uid) !== -1) return "gold";
    if (S.tm.blue.indexOf(uid) !== -1) return "blue";
    return "";
  }
  function other(team) { return team === "gold" ? "blue" : "gold"; }
  function nextOn(list, at) {
    if (!list || !list.length) return "";
    return list[at % list.length];
  }

  function inputOf(S, ins, uid) {
    var row = ins && ins[uid];
    if (!row || row.q !== S.id) return null;
    return row;
  }

  function mulFor(S) {
    if (!S.mul) return 1;
    if (S.n === 5) {
      if (S.r === 4) return 2;
      if (S.r === 5) return 3;
      return 1;
    }
    return S.r;
  }

  function beginRound(S, now, rng) {
    S.r += 1;
    S.strikes = 0;
    S.bank = 0;
    S.stolen = 0;
    S.ctl = "";
    S.turn = "";
    S.miss = "";
    S.last = null;
    pickQ(S, rng, false);
    S.fo = {
      g: nextOn(S.tm.gold, S.rot.gold),
      b: nextOn(S.tm.blue, S.rot.blue),
      w: "",
      first: "",
      firstIdx: -1,
      firstPts: 0
    };
    S.rot.gold += 1;
    S.rot.blue += 1;
    S.ph = "intro";
    S.id += 1;
    S.at = now;
    S.dl = 0;
    S.nx = now + scale(S, T.intro);
    ev(S, "round", now);
  }

  function openFace(S, now) {
    S.ph = "face";
    S.id += 1;
    S.at = now;
    S.dl = now + scale(S, T.face);
    S.nx = 0;
    ev(S, "face", now);
  }

  function openAns(S, now, ph) {
    S.ph = ph;
    S.id += 1;
    S.at = now;
    S.dl = now + scale(S, T.ans);
    S.nx = 0;
  }

  function openPick(S, now, winner) {
    S.ctl = teamOf(S, winner);
    S.pickBy = winner;
    S.ph = "pick";
    S.id += 1;
    S.at = now;
    S.dl = now + scale(S, T.pick);
    S.nx = 0;
    ev(S, "winface", now);
  }

  function startBoard(S, now, play) {
    if (!play) S.ctl = other(S.ctl);
    S.turnAt = 0;
    S.turn = nextOn(S.tm[S.ctl], S.turnAt);
    S.ph = "board";
    S.id += 1;
    S.at = now;
    S.dl = now + scale(S, T.ans);
    S.nx = 0;
    ev(S, "board", now);
  }

  function bumpTurn(S) {
    S.turnAt = (S.turnAt || 0) + 1;
    S.turn = nextOn(S.tm[S.ctl], S.turnAt);
  }

  function allOpen(S) {
    var i;
    for (i = 0; i < S.bd.length; i++) if (!S.bd[i].open) return false;
    return true;
  }

  function applyHit(S, hit, now, who) {
    var row = S.bd[hit.idx];
    if (!row || row.open) return false;
    row.open = 1;
    row.by = who || "";
    S.bank += (row.p || 0) * mulFor(S);
    S.last = { hit: 1, label: row.t, pts: (row.p || 0) * mulFor(S), who: who || "" };
    ev(S, "hit", now);
    return true;
  }

  function award(S, team) {
    S.sc[team] = (S.sc[team] || 0) + (S.bank || 0);
  }

  function openReveal(S, now) {
    var i;
    for (i = 0; i < S.bd.length; i++) S.bd[i].open = 1;
    S.ph = "reveal";
    S.id += 1;
    S.at = now;
    S.dl = 0;
    S.nx = now + scale(S, T.reveal);
    ev(S, "reveal", now);
  }

  function afterRound(S, now, rng) {
    if (S.r >= S.n) {
      if (S.fmOn && S.sc.gold !== S.sc.blue) return beginFm(S, now, rng);
      S.ph = "over";
      S.win = S.sc.gold === S.sc.blue ? "tie" : (S.sc.gold > S.sc.blue ? "gold" : "blue");
      ev(S, "over", now);
      return true;
    }
    beginRound(S, now, rng);
    return false;
  }

  function beginFm(S, now, rng) {
    var team = S.sc.gold > S.sc.blue ? "gold" : "blue";
    var list = S.tm[team] || [];
    var qs = [], i;
    S.fmTeam = team;
    S.fmWho = list.slice(0, list.length > 1 ? 2 : 1);
    S.fmP = 0;
    S.fmI = 0;
    S.fmAns = [[], []];
    S.fmRows = [];
    S.fmTot = 0;
    for (i = 0; i < 5; i++) qs.push(pickQ(S, rng, true));
    S.fmQ = qs;
    S.ph = "fmintro";
    S.id += 1;
    S.at = now;
    S.nx = now + scale(S, T.fmintro);
    S.dl = 0;
    ev(S, "fm", now);
    return false;
  }

  function openFmPlay(S, now) {
    S.ph = "fmplay";
    S.id += 1;
    S.at = now;
    S.dl = now + scale(S, T.fm);
    S.nx = 0;
    S.fmI = 0;
  }

  function scoreFast(a1, a2, qs) {
    var rows = [], total = 0, i, h1, h2, dup, pts;
    a1 = a1 || []; a2 = a2 || []; qs = qs || [];
    for (i = 0; i < 5; i++) {
      h1 = match(a1[i] || "", qs[i] || { a: [] });
      h2 = match(a2[i] || "", qs[i] || { a: [] });
      dup = !!(h1.hit && h2.hit && h1.idx === h2.idx);
      pts = (h1.hit ? h1.pts : 0) + (h2.hit && !dup ? h2.pts : 0);
      total += pts;
      rows.push({
        q: qs[i] && qs[i].t,
        a1: a1[i] || "",
        a2: a2[i] || "",
        l1: h1.hit ? h1.label : "",
        l2: h2.hit ? h2.label : "",
        p1: h1.hit ? h1.pts : 0,
        p2: h2.hit && !dup ? h2.pts : 0,
        dup: dup,
        pts: pts
      });
    }
    return { rows: rows, total: total, jackpot: total >= 200 };
  }

  function finishFm(S, now) {
    var scored = scoreFast(S.fmAns[0], S.fmAns[1], S.fmQ);
    S.fmRows = scored.rows;
    S.fmTot = scored.total;
    S.fmWin = scored.jackpot ? 1 : 0;
    if (scored.jackpot) S.sc[S.fmTeam] = (S.sc[S.fmTeam] || 0) + 200;
    S.ph = "fmreveal";
    S.id += 1;
    S.at = now;
    S.nx = now + scale(S, T.reveal + 2000);
    ev(S, scored.jackpot ? "jackpot" : "fmtally", now);
  }

  function newGame(order, cfg, now, rng, players) {
    rng = rng || Math.random;
    cfg = cleanCfg(cfg);
    var tm = balanceTeams(order, picksFrom(players));
    var S = {
      v: 1, gid: rid(rng), o: order.slice(), tm: tm, n: cfg.rounds, r: 0,
      mul: cfg.mul, fmOn: cfg.fm, pk: cfg.pack, sp: cfg.fast ? 0.28 : 1,
      sc: { gold: 0, blue: 0 }, used: [], rot: { gold: 0, blue: 0 },
      id: 0, e: { id: 0, k: "" }, ph: "intro", bank: 0, strikes: 0
    };
    beginRound(S, now, rng);
    ev(S, "start", now);
    return S;
  }

  function firstBuzz(S, ins) {
    var a = inputOf(S, ins, S.fo.g);
    var b = inputOf(S, ins, S.fo.b);
    var aOk = a && a.k === "buzz";
    var bOk = b && b.k === "buzz";
    if (aOk && bOk) {
      if ((a.at || 0) && (b.at || 0)) return (a.at <= b.at) ? S.fo.g : S.fo.b;
      return S.fo.g;
    }
    if (aOk) return S.fo.g;
    if (bOk) return S.fo.b;
    return "";
  }

  function stepDue(g, now, opts) {
    opts = opts || {};
    if (!g) return false;
    var life = opts.life || {};
    if (life.pause || life.closed) return false;
    var order = opts.order || [];
    var stage = g.stage || "lobby";
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) return order.length >= 2;
    if (stage !== "play" || typeof g.s !== "string") return false;
    var S;
    try { S = JSON.parse(g.s); } catch (e) { return false; }
    var ins = opts.ins || {};
    if (S.ph === "intro" || S.ph === "reveal" || S.ph === "fmintro" || S.ph === "fmreveal" || S.ph === "hold") return now >= (S.nx || 0);
    if (S.ph === "face") {
      if (now >= S.dl) return true;
      return !!firstBuzz(S, ins);
    }
    if (S.ph === "face1" || S.ph === "face2" || S.ph === "board" || S.ph === "steal") {
      if (now >= S.dl) return true;
      var who = S.ph === "board" ? S.turn : (S.ph === "steal" ? S.stealWho : (S.ph === "face1" ? S.fo.w : (S.fo.w === S.fo.g ? S.fo.b : S.fo.g)));
      var row = inputOf(S, ins, who);
      return !!(row && row.k === "ans" && row.v);
    }
    if (S.ph === "pick") {
      if (now >= S.dl) return true;
      var p = inputOf(S, ins, S.pickBy);
      return !!(p && (p.k === "play" || p.k === "pass"));
    }
    if (S.ph === "fmplay") {
      if (now >= S.dl) return true;
      var uid = S.fmWho[S.fmP];
      var fm = inputOf(S, ins, uid);
      return !!(fm && fm.k === "ans" && fm.v);
    }
    return false;
  }

  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var order = opts.order || [];
    var rng = opts.rng || Math.random;
    var life = opts.life || {};
    if (life.pause || life.closed) return { changed: false, g: g };
    var stage = g.stage || "lobby";
    var S, out, changed = false, over = false;
    var cfg = cleanCfg(opts.cfg);
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) {
      if (order.length < 2) return { changed: false, g: g };
      S = newGame(order, cfg, now, rng, opts.players);
      if (cfg.fast) S.sp = 0.28;
      out = copyG(g);
      out.stage = "play";
      out.s = JSON.stringify(S);
      out.a = (typeof g.a === "number" ? g.a : 0) + 1;
      out.start = null;
      return { changed: true, g: out };
    }
    if (stage !== "play" || typeof g.s !== "string") return { changed: false, g: g };
    try { S = JSON.parse(g.s); } catch (e) { return { changed: false, g: g }; }
    var ins = opts.ins || {};
    var who, row, hit, buzz, foe;

    if (S.ph === "intro") {
      if (now >= S.nx) { openFace(S, now); changed = true; }
    } else if (S.ph === "face") {
      buzz = firstBuzz(S, ins);
      if (buzz) {
        S.fo.w = buzz;
        openAns(S, now, "face1");
        ev(S, "buzz", now);
        changed = true;
      } else if (now >= S.dl) {
        S.fo.w = S.fo.g;
        openAns(S, now, "face1");
        changed = true;
      }
    } else if (S.ph === "face1") {
      who = S.fo.w;
      row = inputOf(S, ins, who);
      if (row && row.k === "ans" && row.v) {
        hit = match(row.v, S.q, true);
        S.fo.first = row.v;
        S.fo.firstIdx = hit.hit ? hit.idx : -1;
        S.fo.firstPts = hit.hit ? hit.pts : 0;
        if (hit.hit) applyHit(S, hit, now, who);
        else { S.last = { hit: 0, who: who, guess: row.v }; ev(S, "miss", now); }
        if (hit.hit && hit.idx === 0) openPick(S, now, who);
        else openAns(S, now, "face2");
        changed = true;
      } else if (now >= S.dl) {
        S.fo.firstIdx = -1;
        S.fo.firstPts = 0;
        openAns(S, now, "face2");
        changed = true;
      }
    } else if (S.ph === "face2") {
      foe = S.fo.w === S.fo.g ? S.fo.b : S.fo.g;
      row = inputOf(S, ins, foe);
      if ((row && row.k === "ans" && row.v) || now >= S.dl) {
        hit = row && row.v ? match(row.v, S.q, true) : { hit: false, idx: -1, pts: 0 };
        if (hit.hit) applyHit(S, hit, now, foe);
        else if (row && row.v) { S.last = { hit: 0, who: foe, guess: row.v }; ev(S, "miss", now); }
        if (hit.hit && (S.fo.firstIdx < 0 || hit.idx < S.fo.firstIdx)) openPick(S, now, foe);
        else if (S.fo.firstIdx >= 0) openPick(S, now, S.fo.w);
        else {
          S.ctl = teamOf(S, S.fo.g) || "gold";
          startBoard(S, now, true);
        }
        changed = true;
      }
    } else if (S.ph === "pick") {
      row = inputOf(S, ins, S.pickBy);
      if (row && (row.k === "play" || row.k === "pass")) {
        startBoard(S, now, row.k === "play");
        changed = true;
      } else if (now >= S.dl) {
        startBoard(S, now, true);
        changed = true;
      }
    } else if (S.ph === "board") {
      who = S.turn;
      row = inputOf(S, ins, who);
      if ((row && row.k === "ans" && row.v) || now >= S.dl) {
        hit = row && row.v ? match(row.v, { a: S.bd }, true) : { hit: false };
        if (hit.hit) {
          applyHit(S, hit, now, who);
          if (allOpen(S)) {
            award(S, S.ctl);
            openReveal(S, now);
          } else {
            bumpTurn(S);
            S.id += 1;
            S.at = now;
            S.dl = now + scale(S, T.ans);
          }
        } else {
          S.strikes += 1;
          S.last = { hit: 0, who: who, guess: (row && row.v) || "" };
          ev(S, "strike", now);
          if (S.strikes >= 3) {
            S.ph = "steal";
            S.stealWho = nextOn(S.tm[other(S.ctl)], 0);
            S.id += 1;
            S.at = now;
            S.dl = now + scale(S, T.steal);
            ev(S, "steal", now);
          } else {
            bumpTurn(S);
            S.id += 1;
            S.at = now;
            S.dl = now + scale(S, T.ans);
          }
        }
        changed = true;
      }
    } else if (S.ph === "steal") {
      who = S.stealWho;
      row = inputOf(S, ins, who);
      if ((row && row.k === "ans" && row.v) || now >= S.dl) {
        hit = row && row.v ? match(row.v, { a: S.bd }, true) : { hit: false };
        if (hit.hit) {
          applyHit(S, hit, now, who);
          S.stolen = 1;
          award(S, other(S.ctl));
          ev(S, "stolen", now);
        } else {
          award(S, S.ctl);
          ev(S, "held", now);
        }
        openReveal(S, now);
        changed = true;
      }
    } else if (S.ph === "reveal") {
      if (now >= S.nx) {
        over = afterRound(S, now, rng);
        changed = true;
      }
    } else if (S.ph === "fmintro") {
      if (now >= S.nx) { openFmPlay(S, now); changed = true; }
    } else if (S.ph === "fmplay") {
      who = S.fmWho[S.fmP];
      row = inputOf(S, ins, who);
      if (row && row.k === "ans" && row.v) {
        S.fmAns[S.fmP][S.fmI] = String(row.v).slice(0, 40);
        S.fmI += 1;
        S.id += 1;
        if (S.fmI >= 5) {
          if (S.fmP + 1 < S.fmWho.length) {
            S.fmP += 1;
            S.fmI = 0;
            S.dl = now + scale(S, T.fm);
          } else finishFm(S, now);
        }
        changed = true;
      } else if (now >= S.dl) {
        while (S.fmAns[S.fmP].length < 5) S.fmAns[S.fmP].push("");
        if (S.fmP + 1 < S.fmWho.length) {
          S.fmP += 1;
          S.fmI = 0;
          S.id += 1;
          S.dl = now + scale(S, T.fm);
        } else finishFm(S, now);
        changed = true;
      }
    } else if (S.ph === "fmreveal") {
      if (now >= S.nx) {
        S.ph = "over";
        S.win = S.fmTeam;
        ev(S, "over", now);
        over = true;
        changed = true;
      }
    }

    if (!changed) return { changed: false, g: g };
    out = copyG(g);
    out.s = JSON.stringify(S);
    out.a = (typeof g.a === "number" ? g.a : 0) + 1;
    if (over || S.ph === "over") out.stage = "over";
    return { changed: true, g: out };
  }

  root.SurveyEngine = {
    T: T, norm: norm, lev: lev, closeEnough: closeEnough, match: match,
    cleanCfg: cleanCfg, balanceTeams: balanceTeams, newGame: newGame,
    tick: tick, stepDue: stepDue, inputOf: inputOf, teamOf: teamOf,
    scoreFast: scoreFast, mulFor: mulFor
  };
})(typeof window !== "undefined" ? window : this);
