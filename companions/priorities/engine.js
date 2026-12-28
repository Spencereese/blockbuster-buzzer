/* Priorities: competitive ranking. Shared by the TV (ES5) and phones.
   Public state is a JSON string at rooms/{code}/priorities/g/s.
   Rankings: priorities/r/{gid}/{uid} = { g, id, o, k }.
   o is a 5-digit permutation of item slots 0-4, #1 first.
   k is "lock" once the player locks in. Drafts may write o before lock.
   VIP order stays out of public state until the reveal.
   Any phone or the TV runs tick() in a transaction on priorities/g. */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac", "#c0eb75", "#e599f7"];
  var MIN = 3, MAX = 10;
  var FAST = 0.16;
  var T = { intro: 2600, rank: 90000, slot: 2400, score: 5200, board: 2800 };
  var SLOT_LABEL = ["Love It", "Like It", "Okay", "Meh", "Hate It"];
  var DEFAULT_ORDER = "01234";

  function packs() { return root.PrioritiesPacks || { pool: function () { return []; }, NAMES: {} }; }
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
  function ms(S, key) {
    var n = T[key] || 0;
    if (S && S.fast) n = Math.round(n * FAST);
    if (key === "rank") n = Math.round(n * houseMul());
    return n;
  }
  function parseOrder(raw) {
    var s = String(raw == null ? "" : raw), seen = {}, o = [], i, n;
    if (s.length !== 5) return null;
    for (i = 0; i < 5; i++) {
      n = s.charCodeAt(i) - 48;
      if (n < 0 || n > 4 || seen[n]) return null;
      seen[n] = 1;
      o.push(n);
    }
    return o;
  }
  function orderKey(list) {
    var s = "", i;
    if (!list || list.length !== 5) return "";
    for (i = 0; i < 5; i++) s += String(list[i]);
    return parseOrder(s) ? s : "";
  }
  function present(S, order) {
    var out = [], i;
    for (i = 0; i < S.o.length; i++) if (!order || indexOf(order, S.o[i]) !== -1) out.push(S.o[i]);
    return out;
  }
  function vipOf(S) {
    if (!S || !S.o || !S.o.length) return "";
    return S.o[(S.r - 1) % S.o.length];
  }
  function guessersOf(S, roomOrder) {
    var vip = vipOf(S), list = present(S, roomOrder), out = [], i;
    for (i = 0; i < list.length; i++) if (list[i] !== vip) out.push(list[i]);
    return out;
  }
  function rankRow(book, S, uid) {
    var g = book && S && S.gid && book[S.gid];
    var row = g && g[uid];
    if (!row || row.g !== S.gid || row.id !== S.id) return null;
    if (!parseOrder(row.o)) return null;
    return row;
  }
  function locked(book, S, uid) {
    var row = rankRow(book, S, uid);
    return !!(row && row.k === "lock");
  }
  function allLocked(S, book, roomOrder) {
    var list = present(S, roomOrder), i;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) if (!locked(book, S, list[i])) return false;
    return true;
  }
  function lockedCount(S, book, roomOrder) {
    var list = present(S, roomOrder), n = 0, i;
    for (i = 0; i < list.length; i++) if (locked(book, S, list[i])) n += 1;
    return n;
  }
  function orderOf(book, S, uid) {
    var row = rankRow(book, S, uid);
    return row ? parseOrder(row.o) : parseOrder(DEFAULT_ORDER);
  }
  function itemText(S, slot) {
    var P = packs();
    var pool = P.pool(S && S.pack);
    var ix = S && S.items ? S.items[slot] : -1;
    return (ix >= 0 && pool[ix]) ? pool[ix] : "Mystery item";
  }
  function dealItems(S, rng) {
    var P = packs();
    var pool = P.pool(S.pack);
    var bag = [], i, pick;
    for (i = 0; i < pool.length; i++) if (indexOf(S.used || [], S.pack + ":" + i) === -1) bag.push(i);
    if (bag.length < 5) {
      S.used = [];
      bag = [];
      for (i = 0; i < pool.length; i++) bag.push(i);
    }
    bag = shuffle(bag, rng);
    pick = bag.slice(0, 5);
    S.items = pick;
    for (i = 0; i < pick.length; i++) S.used = (S.used || []).concat([S.pack + ":" + pick[i]]);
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
  function newGame(order, now, rng, fast, names, cfg) {
    var S = {
      v: 1, gid: gid(rng), o: order.slice(0, MAX), r: 1, ph: "intro",
      id: 1, at: now, items: [], used: [], sc: {}, hits: {}, vipHits: {}, vipN: {},
      nm: names || {}, fast: !!fast, pack: (cfg && cfg.pack) || "mix",
      laps: (cfg && cfg.laps === 2) ? 2 : 1
    };
    var i;
    S.n = S.o.length * S.laps;
    for (i = 0; i < S.o.length; i++) {
      S.sc[S.o[i]] = 0;
      S.hits[S.o[i]] = 0;
      S.vipHits[S.o[i]] = 0;
      S.vipN[S.o[i]] = 0;
    }
    S.nx = now + ms(S, "intro");
    ev(S, "intro");
    return S;
  }
  function startRank(S, now, rng) {
    dealItems(S, rng);
    S.ph = "rank";
    S.slot = 4;
    S.res = null;
    nextStep(S, now);
    S.dl = now + ms(S, "rank");
    S.nx = 0;
    ev(S, "rank");
  }
  function scoreRound(S, book, roomOrder) {
    var vip = vipOf(S);
    var truth = orderOf(book, S, vip);
    var list = guessersOf(S, roomOrder);
    var guesses = {}, pts = {}, hits = {}, perfect = [], i, j, uid, guess, n, mark;
    for (i = 0; i < list.length; i++) {
      uid = list[i];
      guess = orderOf(book, S, uid);
      guesses[uid] = orderKey(guess);
      n = 0;
      mark = [];
      for (j = 0; j < 5; j++) {
        if (guess[j] === truth[j]) { n += 1; mark.push(1); }
        else mark.push(0);
      }
      pts[uid] = n;
      hits[uid] = mark;
      addScore(S, uid, n);
      S.hits[uid] = (S.hits[uid] || 0) + n;
      if (n === 5) perfect.push(uid);
    }
    S.vipHits[vip] = (S.vipHits[vip] || 0) + (function () {
      var t = 0, k;
      for (k = 0; k < list.length; k++) t += pts[list[k]] || 0;
      return t;
    })();
    S.vipN[vip] = (S.vipN[vip] || 0) + list.length;
    S.res = {
      vip: vip,
      order: orderKey(truth),
      guesses: guesses,
      pts: pts,
      hits: hits,
      perfect: perfect
    };
  }
  function startReveal(S, now, book, roomOrder) {
    scoreRound(S, book, roomOrder);
    S.ph = "reveal";
    S.slot = 4;
    nextStep(S, now);
    S.nx = now + ms(S, "slot");
    S.dl = 0;
    ev(S, "reveal");
  }
  function nextReveal(S, now) {
    if (S.slot > 0) {
      S.slot -= 1;
      nextStep(S, now);
      S.nx = now + ms(S, "slot");
      ev(S, "slot");
      return false;
    }
    S.ph = "score";
    nextStep(S, now);
    S.nx = now + ms(S, "score");
    ev(S, S.res && S.res.perfect && S.res.perfect.length ? "perfect" : "score");
    return false;
  }
  function startBoard(S, now) {
    S.ph = "board";
    nextStep(S, now);
    S.nx = now + ms(S, "board");
    S.dl = 0;
    ev(S, "board");
  }
  function startPodium(S, now) {
    S.ph = "podium";
    nextStep(S, now);
    S.nx = 0;
    S.dl = 0;
    ev(S, "over");
    return true;
  }
  function afterBoard(S, now, rng) {
    if (S.r < S.n) {
      S.r += 1;
      S.ph = "intro";
      S.res = null;
      nextStep(S, now);
      S.nx = now + ms(S, "intro");
      ev(S, "intro");
      return false;
    }
    return startPodium(S, now);
  }

  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var life = opts.life || {};
    if (life.pause || life.closed) return { changed: false, g: g };
    var stage = g.stage || "lobby";
    var S, out, changed = false, over = false, guard = 0, step;
    var rng = opts.rng || Math.random;
    var cfg = opts.cfg || {};
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) {
      var order = opts.order || [];
      if (order.length < MIN) return { changed: false, g: g };
      S = newGame(order, now, rng, opts.fast, opts.names, cfg);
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
    var book = opts.book || {};
    var seated = opts.order || [];
    var roomOrder = opts.roomOrder || seated;
    var adv = !!opts.adv;
    do {
      step = false;
      if (S.ph === "intro") {
        if (adv || now >= S.nx) { adv = false; startRank(S, now, rng); step = true; }
      } else if (S.ph === "rank") {
        var all = allLocked(S, book, seated);
        if (all && !S.early) { S.early = 1; if (S.dl > now + 700) S.dl = now + 700; step = true; }
        if (adv || now >= S.dl + (S.early ? 0 : 600)) { adv = false; startReveal(S, now, book, seated); step = true; }
      } else if (S.ph === "reveal") {
        if (adv || now >= S.nx) { adv = false; nextReveal(S, now); step = true; }
      } else if (S.ph === "score") {
        if (adv || now >= S.nx) { adv = false; startBoard(S, now); step = true; }
      } else if (S.ph === "board") {
        if (adv || now >= S.nx) { adv = false; over = afterBoard(S, now, rng); step = true; }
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
    if (names.length === 2) return names[0] + " and " + names[1] + " tie!";
    return names[0] + ", " + names[1] + " and " + names[2] + " tie!";
  }
  function awards(S) {
    var out = [], i, pid, best = -1, worst = 1e9, readers = [], myst = [], avg;
    if (!S) return out;
    for (i = 0; i < S.o.length; i++) {
      pid = S.o[i];
      if ((S.hits[pid] || 0) > best) best = S.hits[pid] || 0;
    }
    for (i = 0; i < S.o.length; i++) {
      pid = S.o[i];
      if ((S.hits[pid] || 0) === best && best > 0) readers.push(pid);
    }
    if (readers.length) out.push({ id: "reader", title: "Mind Reader", pids: readers, n: best });
    for (i = 0; i < S.o.length; i++) {
      pid = S.o[i];
      if (!(S.vipN[pid] > 0)) continue;
      avg = (S.vipHits[pid] || 0) / S.vipN[pid];
      if (avg < worst) worst = avg;
    }
    for (i = 0; i < S.o.length; i++) {
      pid = S.o[i];
      if (!(S.vipN[pid] > 0)) continue;
      avg = (S.vipHits[pid] || 0) / S.vipN[pid];
      if (Math.abs(avg - worst) < 0.001) myst.push(pid);
    }
    if (myst.length) out.push({ id: "mystery", title: "Total Mystery", pids: myst, n: Math.round(worst * 10) / 10 });
    return out;
  }

  root.PrioritiesEngine = {
    AVATARS: AVATARS, MIN: MIN, MAX: MAX, T: T, SLOT_LABEL: SLOT_LABEL, DEFAULT_ORDER: DEFAULT_ORDER,
    parseOrder: parseOrder, orderKey: orderKey, present: present, vipOf: vipOf, guessersOf: guessersOf,
    rankRow: rankRow, locked: locked, allLocked: allLocked, lockedCount: lockedCount, orderOf: orderOf,
    itemText: itemText, newGame: newGame, tick: tick, ranked: ranked, ms: ms,
    places: places, placeLabel: placeLabel, winnerIds: winnerIds, winnerHeadline: winnerHeadline, awards: awards
  };
})(typeof window !== "undefined" ? window : this);
