/* Punchline: rules engine, shared by the TV (ES5, Chromium 65) and phones.
   Head-to-head comedy prompt battle for 2 to 10 players (3 to 10 is the
   intended table; 2 is a clean demo fallback). Public state is a JSON
   string at rooms/{code}/punchline/g/s. Any connected phone or the TV
   runs tick() in a transaction on rooms/{code}/punchline/g.
   Answers: punchline/a/{answerGid}/{slot}/{uid} = { t }.
   Round 2 uses gid+"b" so its slots do not reuse Round 1 answers.
   The closer stays on gid, slot "c". Rules only allow slots 0-9 or c.
   Head-to-head votes: punchline/v/{uid} = { g, id, k }.
   Closer votes: punchline/f/{uid} = { g, id, gold, silver, bronze }.

   State (S):
     v, gid        version, game id
     o             seated player order at start
     r             round 1, 2, or 3
     ph            intro | write | show | reveal | vote | result | sweep |
                   board | cintro | cwrite | cshow | cvote | creveal | podium
     id            step id (votes carry id)
     at, dl, nx    step start, deadline, next hold
     ms            current round matchups [{ p, a: [uid, uid] }]
     m             current matchup index
     used          prompt indexes already dealt
     cp            closer prompt index
     sc            scores
     res           last result
     e             { id, k } last event
     pz            last pause id already shifted
     fast, fam     test speed, family filter locked at start */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac", "#c0eb75", "#e599f7"];
  var MIN = 2, MAX = 10, ANS_MAX = 90;
  var FALLBACK = "(stage fright)";
  var FAST = 0.14;
  var T = {
    intro: 2800, write: 60000, show: 2600, reveal: 2400, vote: 18000,
    result: 5600, sweep: 4200, board: 2800,
    cintro: 3200, cwrite: 75000, cshow: 3600, cvote: 28000, creveal: 8000
  };
  var PTS = { r1: 100, r2: 200, sweep: 250, gold: 500, silver: 300, bronze: 150 };

  function prompts() { return root.PunchlinePrompts || []; }
  function copyG(g) { var o = {}, k; for (k in g) if (g.hasOwnProperty(k)) o[k] = g[k]; return o; }
  function ev(S, k) { S.e = { id: ((S.e && S.e.id) || 0) + 1, k: k }; }
  function indexOf(list, v) { for (var i = 0; i < list.length; i++) if (list[i] === v) return i; return -1; }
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
  function houseMul() {
    var h = root.GnHouse;
    var m = h && h.mul ? h.mul() : 1;
    return m === 1.5 || m === 2 ? m : 1;
  }
  function familyOn(S) {
    if (S && S.fam === false) return false;
    if (S && S.fam === true) return true;
    var h = root.GnHouse;
    return !h || !h.familyOn || h.familyOn();
  }
  function ms(S, key) {
    var timed = key === "write" || key === "vote" || key === "cwrite" || key === "cvote";
    var n = T[key] || 0;
    if (S && S.fast) n = Math.round(n * FAST);
    if (timed) n = Math.round(n * houseMul());
    return n;
  }
  function cleanAnswer(value) {
    var t = String(value == null ? "" : value).replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    t = t.replace(/^\s+|\s+$/g, "").slice(0, ANS_MAX);
    return t;
  }
  function promptText(ix) {
    var all = prompts();
    var row = all[ix];
    var t = row && row.t ? String(row.t) : "Write the funniest thing you can.";
    t = t.replace(/"{2,}/g, '"');
    t = t.replace(/"{2,}(______)"{2,}/g, '"$1"');
    t = t.replace(/"\s+______/g, '"______');
    t = t.replace(/______\s+"/g, '______"');
    return t;
  }
  /* Round 2 must not read Round 1. Slot keys are only 0-9 or c. */
  function answerGid(S) {
    if (!S || !S.gid) return "";
    return S.r === 2 ? S.gid + "b" : S.gid;
  }
  function rowOk(S, row) {
    if (!row || !row.t) return false;
    if (familyOn(S) && row.family === false) return false;
    return true;
  }
  function collect(S, pred, ignoreUsed) {
    var all = prompts(), out = [], i, row;
    for (i = 0; i < all.length; i++) {
      row = all[i];
      if (!rowOk(S, row)) continue;
      if (pred && !pred(row)) continue;
      if (!ignoreUsed && indexOf(S.used || [], i) !== -1) continue;
      out.push(i);
    }
    return out;
  }
  function drawOne(list, rng) {
    if (!list.length) return -1;
    return list.splice(Math.floor(rng() * list.length), 1)[0];
  }
  /* Family off: about 3 adult prompts for every 1 family prompt.
     Closers are held back for Round 3. */
  function pickPrompts(S, n, rng) {
    var adult = collect(S, function (row) { return row.family === false && !row.closer; }, false);
    var fam = collect(S, function (row) { return row.family !== false && !row.closer; }, false);
    var pick = [], i, want, ix, bag;
    if (familyOn(S)) {
      bag = fam.length >= n ? fam : collect(S, function (row) { return row.family !== false && !row.closer; }, true);
      if (!bag.length) bag = collect(S, null, true);
      pick = shuffle(bag, rng).slice(0, n);
    } else {
      want = n === 1 ? (rng() < 0.75 ? 1 : 0) : Math.round(n * 0.75);
      for (i = 0; i < n; i++) {
        ix = i < want ? drawOne(adult, rng) : drawOne(fam, rng);
        if (ix < 0) ix = drawOne(i < want ? fam : adult, rng);
        if (ix < 0) break;
        pick.push(ix);
      }
      if (pick.length < n) {
        bag = collect(S, function (row) { return !row.closer; }, true);
        if (!bag.length) bag = collect(S, null, true);
        pick = shuffle(bag, rng).slice(0, n);
      }
    }
    S.used = (S.used || []).concat(pick);
    return pick;
  }
  function pickCloser(S, rng) {
    var adult = collect(S, function (row) { return !!row.closer && row.family === false; }, false);
    var fam = collect(S, function (row) { return !!row.closer && row.family !== false; }, false);
    var ix = -1, any;
    if (familyOn(S)) {
      if (!fam.length) fam = collect(S, function (row) { return !!row.closer && row.family !== false; }, true);
      if (fam.length) ix = fam[Math.floor(rng() * fam.length)];
    } else if ((rng() < 0.75 && adult.length) || !fam.length) {
      if (adult.length) ix = adult[Math.floor(rng() * adult.length)];
      else if (fam.length) ix = fam[Math.floor(rng() * fam.length)];
    } else if (fam.length) ix = fam[Math.floor(rng() * fam.length)];
    if (ix < 0) {
      any = collect(S, function (row) { return !!row.closer; }, true);
      if (familyOn(S)) any = collect(S, function (row) { return !!row.closer && row.family !== false; }, true);
      if (any.length) ix = any[Math.floor(rng() * any.length)];
    }
    if (ix < 0) {
      any = collect(S, null, false);
      if (!any.length) any = collect(S, null, true);
      if (any.length) ix = any[Math.floor(rng() * any.length)];
    }
    if (ix < 0) ix = 0;
    S.used = (S.used || []).concat([ix]);
    return ix;
  }
  /* Circle pairing: prompt i is answered by players i and i+1.
     Each player sits in exactly two matchups. Works for 2 players too. */
  function pairRound(order, picks) {
    var n = order.length, out = [], i;
    for (i = 0; i < n; i++) out.push({ p: picks[i], a: [order[i], order[(i + 1) % n]] });
    return out;
  }
  function present(S, order) {
    var out = [], i;
    for (i = 0; i < S.o.length; i++) if (!order || indexOf(order, S.o[i]) !== -1) out.push(S.o[i]);
    return out;
  }
  function slotsFor(S, uid) {
    var out = [], i, m;
    if (!S || !S.ms) return out;
    for (i = 0; i < S.ms.length; i++) {
      m = S.ms[i];
      if (m && m.a && (m.a[0] === uid || m.a[1] === uid)) out.push(i);
    }
    return out;
  }
  function answerAt(book, gid, slot, uid) {
    var g = book && book[gid];
    var row = g && g[slot] && g[slot][uid];
    var t = row && cleanAnswer(row.t);
    return t || "";
  }
  function shownAnswer(book, gid, slot, uid) {
    return answerAt(book, gid, slot, uid) || FALLBACK;
  }
  function wroteAll(S, book, order) {
    var list = present(S, order), i, slots, s;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) {
      slots = slotsFor(S, list[i]);
      for (s = 0; s < slots.length; s++) if (!answerAt(book, answerGid(S), slots[s], list[i])) return false;
    }
    return true;
  }
  function authorsOf(S) {
    var m = S && S.ms && S.ms[S.m];
    return m && m.a ? m.a : [];
  }
  function votersFor(S, roomOrder) {
    var authors = authorsOf(S), list = roomOrder || [], out = [], i, uid;
    for (i = 0; i < list.length; i++) {
      uid = list[i];
      if (indexOf(authors, uid) === -1) out.push(uid);
    }
    /* Two-player demo: both authors wrote both sides, so they still vote. */
    if (!out.length) {
      for (i = 0; i < authors.length; i++) if (indexOf(list, authors[i]) !== -1) out.push(authors[i]);
    }
    return out;
  }
  function voteOf(votes, S, uid) {
    var row = votes && votes[uid];
    if (!row || row.g !== S.gid || row.id !== S.id) return -1;
    if (row.k === 0 || row.k === 1) return row.k;
    return -1;
  }
  function votedCount(S, votes, roomOrder) {
    var list = votersFor(S, roomOrder), n = 0, i;
    for (i = 0; i < list.length; i++) if (voteOf(votes, S, list[i]) !== -1) n += 1;
    return n;
  }
  function allVoted(S, votes, roomOrder) {
    var list = votersFor(S, roomOrder), i;
    if (!list.length) return true;
    for (i = 0; i < list.length; i++) if (voteOf(votes, S, list[i]) === -1) return false;
    return true;
  }
  function tallyMatch(S, votes, roomOrder) {
    var list = votersFor(S, roomOrder), counts = [0, 0], i, k, total = 0;
    for (i = 0; i < list.length; i++) {
      k = voteOf(votes, S, list[i]);
      if (k === 0 || k === 1) { counts[k] += 1; total += 1; }
    }
    return { counts: counts, total: total, voters: list.length };
  }
  function closerVote(finals, S, uid) {
    var row = finals && finals[uid];
    if (!row || row.g !== S.gid || row.id !== S.id) return null;
    if (!row.gold) return null;
    return row;
  }
  function closerVoters(S, roomOrder) {
    var list = roomOrder || [], out = [], i;
    for (i = 0; i < list.length; i++) out.push(list[i]);
    return out;
  }
  function allCloserVoted(S, finals, roomOrder) {
    var list = closerVoters(S, roomOrder), i;
    if (!list.length) return true;
    for (i = 0; i < list.length; i++) if (!closerVote(finals, S, list[i])) return false;
    return true;
  }
  function closerWrote(S, book, order) {
    var list = present(S, order), i;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) if (!answerAt(book, answerGid(S), "c", list[i])) return false;
    return true;
  }
  function addScore(S, uid, n) {
    if (!uid || !n) return;
    S.sc[uid] = (S.sc[uid] || 0) + n;
  }
  function nextStep(S, now) { S.id += 1; S.at = now; S.early = 0; }
  function shiftPause(S, life) {
    var last = life && life.lastPause;
    if (!last || !last.id || S.pz === last.id) return false;
    S.pz = last.id;
    if (typeof last.ms === "number" && last.ms > 0) {
      if (S.dl) S.dl += last.ms;
      if (S.nx) S.nx += last.ms;
      if (S.at) S.at += last.ms;
    }
    return true;
  }

  function newGame(order, now, rng, fast, fam, names) {
    var S = {
      v: 1, gid: gid(rng), o: order.slice(0, MAX), r: 1, ph: "intro",
      id: 1, at: now, ms: [], m: 0, used: [], sc: {}, nm: names || {}, fast: !!fast, fam: fam !== false
    };
    var i;
    for (i = 0; i < S.o.length; i++) S.sc[S.o[i]] = 0;
    S.nx = now + ms(S, "intro");
    ev(S, "intro");
    return S;
  }

  function startWrite(S, now, rng) {
    var picks = pickPrompts(S, S.o.length, rng);
    S.ms = pairRound(S.o, picks);
    S.m = 0;
    S.ph = "write";
    nextStep(S, now);
    S.dl = now + ms(S, "write");
    S.nx = 0;
    ev(S, "write");
  }
  function startShow(S, now) {
    S.ph = "show";
    nextStep(S, now);
    S.nx = now + ms(S, "show");
    S.dl = 0;
    ev(S, "show");
  }
  function startReveal(S, now) {
    S.ph = "reveal";
    nextStep(S, now);
    S.nx = now + ms(S, "reveal");
    ev(S, "reveal");
  }
  function startVote(S, now) {
    S.ph = "vote";
    nextStep(S, now);
    S.dl = now + ms(S, "vote");
    S.nx = 0;
    ev(S, "vote");
  }
  function scoreMatch(S, votes, roomOrder, book) {
    var t = tallyMatch(S, votes, roomOrder);
    var per = S.r === 2 ? PTS.r2 : PTS.r1;
    var authors = authorsOf(S);
    var pts = [t.counts[0] * per, t.counts[1] * per];
    var sweep = t.total > 0 && (t.counts[0] === t.total || t.counts[1] === t.total);
    var win = t.counts[0] === t.counts[1] ? -1 : (t.counts[0] > t.counts[1] ? 0 : 1);
    if (sweep && win !== -1) pts[win] += PTS.sweep;
    addScore(S, authors[0], pts[0]);
    addScore(S, authors[1], pts[1]);
    S.res = {
      kind: "h2h",
      m: S.m,
      p: S.ms[S.m] ? S.ms[S.m].p : 0,
      a: authors.slice(),
      ans: [shownAnswer(book, answerGid(S), S.m, authors[0]), shownAnswer(book, answerGid(S), S.m, authors[1])],
      counts: t.counts,
      total: t.total,
      voters: t.voters,
      pts: pts,
      sweep: sweep,
      win: win,
      pct: [
        t.total ? Math.round(t.counts[0] * 100 / t.total) : 0,
        t.total ? Math.round(t.counts[1] * 100 / t.total) : 0
      ]
    };
    S.ph = "result";
    S.dl = 0;
    S.nx = 0;
  }
  function startResult(S, now, votes, roomOrder, book) {
    scoreMatch(S, votes, roomOrder, book);
    nextStep(S, now);
    S.nx = now + ms(S, "result");
    ev(S, S.res && S.res.sweep ? "sweep" : "result");
  }
  function startSweep(S, now) {
    S.ph = "sweep";
    nextStep(S, now);
    S.nx = now + ms(S, "sweep");
    ev(S, "fanfare");
  }
  function startBoard(S, now) {
    S.ph = "board";
    nextStep(S, now);
    S.nx = now + ms(S, "board");
    S.dl = 0;
    ev(S, "board");
  }
  function startCloserIntro(S, now, rng) {
    var ix = pickCloser(S, rng);
    S.r = 3;
    S.cp = ix;
    S.ms = [];
    S.m = 0;
    S.ph = "cintro";
    nextStep(S, now);
    S.nx = now + ms(S, "cintro");
    S.dl = 0;
    ev(S, "cintro");
  }
  function startCloserWrite(S, now) {
    S.ph = "cwrite";
    nextStep(S, now);
    S.dl = now + ms(S, "cwrite");
    S.nx = 0;
    ev(S, "cwrite");
  }
  function startCloserShow(S, now) {
    S.ph = "cshow";
    nextStep(S, now);
    S.nx = now + ms(S, "cshow");
    S.dl = 0;
    ev(S, "cshow");
  }
  function startCloserVote(S, now) {
    S.ph = "cvote";
    nextStep(S, now);
    S.dl = now + ms(S, "cvote");
    S.nx = 0;
    ev(S, "cvote");
  }
  function scoreCloser(S, finals, roomOrder, book) {
    var list = present(S, roomOrder);
    var voters = closerVoters(S, roomOrder);
    var tally = {}, i, row, voter, ranked, pts, gld, slv, brz;
    for (i = 0; i < list.length; i++) tally[list[i]] = { gold: 0, silver: 0, bronze: 0, pts: 0, ans: shownAnswer(book, answerGid(S), "c", list[i]) };
    for (i = 0; i < voters.length; i++) {
      voter = voters[i];
      row = closerVote(finals, S, voter);
      if (!row) continue;
      gld = row.gold && row.gold !== voter ? row.gold : "";
      slv = row.silver && row.silver !== voter && row.silver !== gld ? row.silver : "";
      brz = row.bronze && row.bronze !== voter && row.bronze !== gld && row.bronze !== slv ? row.bronze : "";
      if (tally[gld]) { tally[gld].gold += 1; tally[gld].pts += PTS.gold; addScore(S, gld, PTS.gold); }
      if (tally[slv]) { tally[slv].silver += 1; tally[slv].pts += PTS.silver; addScore(S, slv, PTS.silver); }
      if (tally[brz]) { tally[brz].bronze += 1; tally[brz].pts += PTS.bronze; addScore(S, brz, PTS.bronze); }
    }
    ranked = list.slice().sort(function (a, b) {
      var pa = tally[a] ? tally[a].pts : 0, pb = tally[b] ? tally[b].pts : 0;
      return (pb - pa) || (a < b ? -1 : 1);
    });
    pts = {};
    for (i = 0; i < ranked.length; i++) pts[ranked[i]] = tally[ranked[i]] ? tally[ranked[i]].pts : 0;
    S.res = { kind: "closer", p: S.cp, tally: tally, ranked: ranked, pts: pts };
    S.ph = "creveal";
  }
  function startCloserReveal(S, now, finals, roomOrder, book) {
    scoreCloser(S, finals, roomOrder, book);
    nextStep(S, now);
    S.nx = now + ms(S, "creveal");
    S.dl = 0;
    ev(S, "creveal");
  }
  function startPodium(S, now) {
    S.ph = "podium";
    nextStep(S, now);
    S.nx = 0;
    S.dl = 0;
    ev(S, "over");
    return true;
  }
  function afterMatch(S, now, rng) {
    if (S.m + 1 < S.ms.length) {
      S.m += 1;
      startShow(S, now);
      return false;
    }
    startBoard(S, now);
    return false;
  }
  function afterBoard(S, now, rng) {
    if (S.r === 1) {
      S.r = 2;
      S.ph = "intro";
      nextStep(S, now);
      S.nx = now + ms(S, "intro");
      ev(S, "intro");
      return false;
    }
    startCloserIntro(S, now, rng);
    return false;
  }

  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var life = opts.life || {};
    if (life.pause || life.closed) return { changed: false, g: g };
    var stage = g.stage || "lobby";
    var S, out, changed = false, over = false, guard = 0, step;
    var rng = opts.rng || Math.random;
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) {
      var order = opts.order || [];
      if (order.length < MIN) return { changed: false, g: g };
      S = newGame(order, now, rng, opts.fast, opts.fam, opts.names);
      if (life.lastPause && life.lastPause.id) S.pz = life.lastPause.id;
      out = copyG(g);
      out.stage = "play";
      out.s = JSON.stringify(S);
      out.a = (typeof g.a === "number" ? g.a : 0) + 1;
      out.start = null;
      return { changed: true, g: out };
    }
    if (stage !== "play" || typeof g.s !== "string") return { changed: false, g: g };
    try { S = JSON.parse(g.s); } catch (e) { return { changed: false, g: g }; }
    if (shiftPause(S, life)) changed = true;
    var book = opts.book || {}, votes = opts.votes || {}, finals = opts.finals || {};
    var seated = opts.order || [];
    var roomOrder = opts.roomOrder || seated;
    var adv = !!opts.adv;
    do {
      step = false;
      if (S.ph === "intro") {
        if (adv || now >= S.nx) { adv = false; startWrite(S, now, rng); step = true; }
      } else if (S.ph === "write") {
        var allW = wroteAll(S, book, seated);
        if (allW && !S.early) { S.early = 1; if (S.dl > now + 800) S.dl = now + 800; step = true; }
        if (now >= S.dl + (S.early ? 0 : 700)) { S.early = 0; startShow(S, now); step = true; }
      } else if (S.ph === "show") {
        if (adv || now >= S.nx) { adv = false; startReveal(S, now); step = true; }
      } else if (S.ph === "reveal") {
        if (adv || now >= S.nx) { adv = false; startVote(S, now); step = true; }
      } else if (S.ph === "vote") {
        var allV = allVoted(S, votes, roomOrder);
        if (allV && !S.early) { S.early = 1; if (S.dl > now + 900) S.dl = now + 900; step = true; }
        if (adv || now >= S.dl) { adv = false; startResult(S, now, votes, roomOrder, book); step = true; }
      } else if (S.ph === "result") {
        if (adv || now >= S.nx) {
          adv = false;
          if (S.res && S.res.sweep) startSweep(S, now);
          else afterMatch(S, now, rng);
          step = true;
        }
      } else if (S.ph === "sweep") {
        if (adv || now >= S.nx) { adv = false; afterMatch(S, now, rng); step = true; }
      } else if (S.ph === "board") {
        if (adv || now >= S.nx) { adv = false; afterBoard(S, now, rng); step = true; }
      } else if (S.ph === "cintro") {
        if (adv || now >= S.nx) { adv = false; startCloserWrite(S, now); step = true; }
      } else if (S.ph === "cwrite") {
        var allC = closerWrote(S, book, seated);
        if (allC && !S.early) { S.early = 1; if (S.dl > now + 800) S.dl = now + 800; step = true; }
        if (now >= S.dl + (S.early ? 0 : 700)) { S.early = 0; startCloserShow(S, now); step = true; }
      } else if (S.ph === "cshow") {
        if (adv || now >= S.nx) { adv = false; startCloserVote(S, now); step = true; }
      } else if (S.ph === "cvote") {
        var allF = allCloserVoted(S, finals, roomOrder);
        if (allF && !S.early) { S.early = 1; if (S.dl > now + 900) S.dl = now + 900; step = true; }
        if (adv || now >= S.dl) { adv = false; startCloserReveal(S, now, finals, roomOrder, book); step = true; }
      } else if (S.ph === "creveal") {
        if (adv || now >= S.nx) { adv = false; over = startPodium(S, now); step = true; }
      }
      if (step) changed = true;
      guard += 1;
    } while (step && !over && guard < 40);
    if (!changed) return { changed: false, g: g };
    out = copyG(g);
    out.s = JSON.stringify(S);
    out.a = (typeof g.a === "number" ? g.a : 0) + 1;
    if (over) out.stage = "over";
    return { changed: true, g: out };
  }

  function ranked(S) {
    var list = (S && S.o) ? S.o.slice() : [];
    list.sort(function (a, b) {
      var pa = (S.sc && S.sc[a]) || 0, pb = (S.sc && S.sc[b]) || 0;
      return (pb - pa) || (a < b ? -1 : 1);
    });
    return list;
  }
  function places(S) {
    var order = ranked(S), out = [], i, pid, score, place = 1, prev = null, counts = {}, n;
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      score = (S && S.sc && S.sc[pid]) || 0;
      if (prev === null || score !== prev) place = i + 1;
      prev = score;
      out.push({ pid: pid, score: score, place: place, tied: false });
    }
    for (i = 0; i < out.length; i++) counts[out[i].place] = (counts[out[i].place] || 0) + 1;
    for (i = 0; i < out.length; i++) {
      n = counts[out[i].place] || 0;
      out[i].tied = n > 1;
    }
    return out;
  }
  function placeLabel(place, tied) {
    var n = place | 0, mod = n % 100, suf = "th";
    if (mod < 11 || mod > 13) {
      if (n % 10 === 1) suf = "st";
      else if (n % 10 === 2) suf = "nd";
      else if (n % 10 === 3) suf = "rd";
    }
    return (tied ? "T-" : "") + n + suf;
  }
  function winnerIds(S) {
    var rows = places(S), top, out = [], i;
    if (!rows.length) return out;
    top = rows[0].score;
    for (i = 0; i < rows.length; i++) if (rows[i].score === top) out.push(rows[i].pid);
    return out;
  }
  function winnerHeadline(S, nameFn) {
    var ids = winnerIds(S), names = [], i, name;
    nameFn = nameFn || function (pid) { return pid; };
    for (i = 0; i < ids.length; i++) {
      name = nameFn(ids[i]) || "Player";
      names.push(name);
    }
    if (!names.length) return "That's a wrap";
    if (names.length === 1) return names[0] + " takes the night";
    if (names.length >= 4) return names.length + "-way tie!";
    if (names.length === 2) return names[0] + " & " + names[1] + " tie!";
    return names[0] + ", " + names[1] + " & " + names[2] + " tie!";
  }

  root.PunchlineEngine = {
    AVATARS: AVATARS, MIN: MIN, MAX: MAX, ANS_MAX: ANS_MAX, FALLBACK: FALLBACK, T: T, PTS: PTS,
    cleanAnswer: cleanAnswer, promptText: promptText, answerGid: answerGid, pairRound: pairRound,
    slotsFor: slotsFor, answerAt: answerAt, shownAnswer: shownAnswer,
    wroteAll: wroteAll, authorsOf: authorsOf, votersFor: votersFor,
    voteOf: voteOf, votedCount: votedCount, allVoted: allVoted, tallyMatch: tallyMatch,
    closerVote: closerVote, allCloserVoted: allCloserVoted, closerWrote: closerWrote,
    present: present, newGame: newGame, tick: tick, ranked: ranked, ms: ms,
    places: places, placeLabel: placeLabel, winnerIds: winnerIds, winnerHeadline: winnerHeadline
  };
})(typeof window !== "undefined" ? window : this);
