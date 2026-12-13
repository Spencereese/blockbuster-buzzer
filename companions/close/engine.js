/* Close Enough: rules engine, shared by the TV (ES5, Chromium 65) and phones.
   State lives as a JSON string at rooms/{code}/close/g/s. Any connected
   phone or the TV runs tick() in a transaction on rooms/{code}/close/g, so
   the host's phone being backgrounded never blocks a step (same pattern as
   Wheel of Misfortune). Phones lock answers at close/in/{uid} with q = the
   current step id; fake-tip cards go to close/sab/{uid}.

   State (S):
     v, gid        version, game id
     o             player order (uids)
     n, r, plan    rounds, current round (1-based), round types
     rt            this round's type: guess | range | hilo | show
     pk, tw, sp    pack, twists on, speed factor (tests only)
     ph            intro | tell | guess | reveal | board | over
     id            step id (players' inputs carry q = id)
     at, dl, nx    step start, lock deadline, next step time
     q             the question: { t, k, a, u, dec, parts, teller, pi }
     sc            scores    st  higher/lower streaks
     su            fake-tip card used, by uid
     tips          { uid: { t: text, f: by (fake only) } } for this step
     sb            fake tips sent this step [{ by, to, dir }]
     fin           Showcase finalists
     res           last reveal results
     e             { id, k } last event (TV sounds)
     pz            last pause id already shifted */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
  var MAXV = 999999999999;
  /* Intro is a short round card. Reveal plus the scores beat stay
     inside about 6–7s (8s for the Showcase). Answering clocks are the
     only countdowns; these holds are not. */
  var T = { intro: 3200, tell: 60000, guess: 45000, range: 55000, hilo: 25000, show: 75000 };
  var REV = { guess: 4200, range: 4200, hilo: 3600, show: 6000, skip: 2200 };
  /* After the last lock, a short beat so the flip into the reveal
     doesn't cut the round off. A last-second lock still closes on the
     original deadline. Long enough to register, not a second countdown. */
  var EARLY_BEAT = 800;
  /* After the clock hits zero, wait so a lock that left the phone at
     the buzzer can land before the answer is scored. */
  var LOCK_GRACE = 700;
  var BOARD = { guess: 2000, range: 2000, hilo: 1600, show: 1800, skip: 0 };
  var HILO_LINKS = 4;
  /* Showcase is a finale, not the whole match: a perfect one (800) is less
     than one exact guess (1,000). A huge range scores 0, not a free hit. */
  var PTS = { win: 500, exact: 500, second: 200, allOver: 200, teller: 100, rBest: 600, rHit: 200, rPin: 800, hilo: 100, show: 600, perfect: 200, showOver: 200, pred: 150 };
  var NAMES = { guess: "Closest Without Going Over", range: "Range Bet", hilo: "Higher or Lower", show: "The Showcase" };

  function P() { return root.CloseEnoughPacks; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(v);
    if (!(n >= 0) || !isFinite(n)) return null;
    n = Math.round(n);
    return n > MAXV ? MAXV : n;
  }
  /* Never use String(number) alone: |n| >= 1e21 becomes "1.2e+21".
     Accepts numbers or strings (commas, signs, exponent form). No BigInt.
     Integers group with commas unless plain (years: 1969, not 1,969).
     A fractional part is kept; trailing zeros on a .0 value are dropped. */
  function repeatChars(ch, n) {
    var out = "", i;
    for (i = 0; i < n; i++) out += ch;
    return out;
  }
  function expandSci(s) {
    var m = /^([+-]?)(\d+)(?:\.(\d*))?[eE]([+-]?\d+)$/.exec(s);
    if (!m) return s;
    var sign = m[1], intp = m[2], frac = m[3] || "", exp = parseInt(m[4], 10);
    var digits = intp + frac;
    var dec = intp.length + exp;
    if (dec <= 0) return sign + "0." + repeatChars("0", -dec) + digits;
    if (dec >= digits.length) return sign + digits + repeatChars("0", dec - digits.length);
    return sign + digits.slice(0, dec) + "." + digits.slice(dec);
  }
  function groupInt(s) {
    var out = "";
    while (s.length > 3) { out = "," + s.slice(-3) + out; s = s.slice(0, -3); }
    return s + out;
  }
  function parseDec(n) {
    var s, i;
    if (n == null || n === "") return null;
    if (typeof n === "number") {
      if (!isFinite(n)) return null;
      s = expandSci(String(n));
    } else {
      s = String(n).replace(/,/g, "").replace(/\s/g, "");
      if (!s) return null;
      s = expandSci(s);
    }
    var neg = s.charAt(0) === "-";
    if (neg || s.charAt(0) === "+") s = s.slice(1);
    if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
    var dot = s.indexOf(".");
    var intp = dot === -1 ? s : s.slice(0, dot);
    var frac = dot === -1 ? "" : s.slice(dot + 1);
    intp = intp.replace(/^0+(?=\d)/, "");
    frac = frac.replace(/0+$/, "");
    if (intp === "") intp = "0";
    if (intp === "0" && frac === "" && neg) neg = false;
    return { neg: neg, int: intp, frac: frac };
  }
  function addOne(s) {
    var i, d, out = "", carry = 1;
    for (i = s.length - 1; i >= 0; i--) {
      d = s.charCodeAt(i) - 48 + carry;
      if (d >= 10) { d -= 10; carry = 1; } else carry = 0;
      out = String(d) + out;
    }
    return carry ? "1" + out : out;
  }
  /* 1,000,000 up through just under 1,000 quintillion (1e21): "480 million",
     "1.2 billion". At most two decimals, trailing zeros dropped. Rounding
     that hits 1,000 of a scale steps up (999.995 million -> 1 billion).
     1e21 and above stay in full digits. */
  var SCALES = ["million", "billion", "trillion", "quadrillion", "quintillion"];
  function wordAmt(intp, frac) {
    if (intp.length <= 6 || intp.length >= 22) return null;
    var idx = Math.floor((intp.length - 7) / 3);
    if (idx < 0 || idx > 4) return null;
    var cut = (idx + 2) * 3;
    var head = intp.slice(0, intp.length - cut);
    var tail = intp.slice(intp.length - cut) + (frac || "");
    while (tail.length < 3) tail += "0";
    var dec = parseInt(tail.charAt(0) + tail.charAt(1), 10);
    if (tail.charAt(2) >= "5") dec += 1;
    if (dec >= 100) { dec = 0; head = addOne(head); }
    if (head.length > 3) {
      if (idx >= 4) return null;
      idx += 1;
      head = "1";
      dec = 0;
    }
    var body = head;
    if (dec > 0) {
      var ds = (dec < 10 ? "0" : "") + dec;
      if (ds.charAt(1) === "0") ds = ds.charAt(0);
      body += "." + ds;
    }
    return body + " " + SCALES[idx];
  }
  /* plain: years print as 1969, not 1,969. From a million up, "480 million". */
  function fmt(n, plain) {
    var p = parseDec(n);
    if (!p) return "";
    if (!plain) {
      var w = wordAmt(p.int, p.frac);
      if (w) return (p.neg ? "-" : "") + w;
    }
    var body = plain ? p.int : groupInt(p.int);
    if (p.frac) body += "." + p.frac;
    return (p.neg ? "-" : "") + body;
  }
  /* A believable round number with two significant digits. */
  function nice(n) {
    if (n < 10) return Math.max(1, Math.round(n));
    var p = Math.pow(10, Math.floor(Math.log(n) / Math.LN10) - 1);
    return Math.round(n / p) * p;
  }
  function isYear(text) { return /\bwhat year\b/i.test(text || ""); }
  function withUnit(n, u, plain) {
    var t = fmt(n, plain);
    if (!u) return t;
    if (u === "%" || u.charAt(0) === "\u00b0") return t + u;
    return t + " " + u;
  }
  function shuffle(list, rng) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function rid(rng) { return Math.floor(rng() * 2176782336).toString(36); }

  /* ---------- packs ---------- */

  var FACT_PACKS = ["animals", "space", "food", "history", "body", "movies", "sports", "everyday", "weird"];
  function factPool(pack) {
    var packs = P().packs;
    var list = [];
    var ids = pack && packs[pack] && packs[pack].qs ? [pack] : FACT_PACKS;
    for (var i = 0; i < ids.length; i++) list = list.concat(packs[ids[i]].qs);
    return list;
  }
  function factById(id) {
    var packs = P().packs;
    for (var i = 0; i < FACT_PACKS.length; i++) {
      var qs = packs[FACT_PACKS[i]].qs;
      for (var j = 0; j < qs.length; j++) if (qs[j].id === id) return qs[j];
    }
    return null;
  }
  function pickFact(S, rng, filter) {
    var pool = factPool(S.pk === "family" ? "" : S.pk);
    var used = S.used || [];
    var avoid = S.avoid || [];
    var fresh = [], ok = [], i;
    for (i = 0; i < pool.length; i++) {
      if (filter && !filter(pool[i])) continue;
      if (used.indexOf(pool[i].id) !== -1) continue;
      ok.push(pool[i]);
      if (avoid.indexOf(pool[i].id) === -1) fresh.push(pool[i]);
    }
    var from = fresh.length ? fresh : ok.length ? ok : pool;
    var q = from[Math.floor(rng() * from.length)];
    S.used = used.concat([q.id]);
    return q;
  }

  /* ---------- round plan ---------- */

  function plan(rounds, tw) {
    var out = [];
    for (var i = 1; i <= rounds; i++) {
      if (!tw) { out.push("guess"); continue; }
      if (i === rounds) out.push("show");
      else if (i === 3 || i === 7 || i === 11) out.push("range");
      else if (i === 5 || i === 9 || i === 13) out.push("hilo");
      else out.push("guess");
    }
    return out;
  }
  function cleanCfg(cfg) {
    cfg = cfg || {};
    var order = P().order;
    var pack = order.indexOf(cfg.pack) !== -1 ? cfg.pack : "mix";
    var rounds = clamp(Math.round(Number(cfg.rounds) || 8), 3, 15);
    return { pack: pack, rounds: rounds, tw: cfg.tw !== false, fast: !!cfg.fast };
  }

  /* ---------- scoring (pure, exported for tests) ---------- */

  /* Closest without going over. rows: [{ p, v }]. */
  function scoreGuess(a, rows) {
    var out = [], under = [], i, best = -1, second = -1, r;
    for (i = 0; i < rows.length; i++) {
      r = { p: rows[i].p, v: rows[i].v, over: rows[i].v > a, pts: 0, win: false, exact: rows[i].v === a, off: rows[i].v - a };
      out.push(r);
      if (!r.over) under.push(r.v);
    }
    var allOver = out.length > 0 && !under.length;
    if (under.length) {
      for (i = 0; i < under.length; i++) if (under[i] > best) best = under[i];
      for (i = 0; i < under.length; i++) if (under[i] < best && under[i] > second) second = under[i];
      for (i = 0; i < out.length; i++) {
        r = out[i];
        if (r.over) continue;
        if (r.v === best) { r.win = true; r.pts = PTS.win + (r.exact ? PTS.exact : 0); }
        else if (out.length >= 3 && r.v === second) { r.second = true; r.pts = PTS.second; }
      }
    } else if (allOver) {
      var low = Infinity;
      for (i = 0; i < out.length; i++) if (out[i].v < low) low = out[i].v;
      for (i = 0; i < out.length; i++) if (out[i].v === low) { out[i].win = true; out[i].closest = true; out[i].pts = PTS.allOver; }
    }
    return { rows: out, allOver: allOver };
  }

  /* Widest range that can still score. A span of 1 to 99,999 is over
     this for every real answer, so it pays nothing. */
  function rangeCap(a, year) {
    a = a > 0 ? a : 0;
    if (year) return 100;
    if (a < 20) return Math.max(8, a * 3);
    return Math.max(20, nice(a) * 2);
  }
  /* 1 at a pinpoint width, 0 at the cap. Squared so a sloppy range
     falls off fast instead of collecting a flat bonus. */
  function rangeFactor(a, width, year) {
    var cap = rangeCap(a, year);
    if (!(width >= 0) || width >= cap) return 0;
    var t = 1 - width / cap;
    return t * t;
  }
  /* Range bets. rows: [{ p, lo, hi }]. Only a tight range that holds the
     answer scores. The tightest of those wins; a pinpoint scores the most.
     year: true for "what year" questions (a shorter cap). */
  function scoreRange(a, rows, year) {
    var out = [], i, r, w = Infinity;
    for (i = 0; i < rows.length; i++) {
      var lo = Math.min(rows[i].lo, rows[i].hi), hi = Math.max(rows[i].lo, rows[i].hi);
      r = { p: rows[i].p, lo: lo, hi: hi, hit: lo <= a && a <= hi, pts: 0, width: hi - lo, wide: false };
      out.push(r);
      if (r.hit && r.width < w) w = r.width;
    }
    for (i = 0; i < out.length; i++) {
      r = out[i];
      if (!r.hit) continue;
      var pay = rangeFactor(a, r.width, year);
      if (pay <= 0) { r.wide = true; continue; }
      if (r.width === 0) { r.pin = true; r.best = true; r.pts = PTS.rPin; continue; }
      var pts = Math.round((r.width === w ? PTS.rBest : PTS.rHit) * pay);
      if (pts < 50) continue;
      if (r.width === w) r.best = true;
      r.pts = pts;
    }
    return { rows: out };
  }

  /* Higher/Lower link. picks: [{ p, hl }]; streaks carried in st. */
  function scoreHilo(dec, a, picks, st, everyone) {
    var right = a > dec ? "hi" : "lo";
    var out = [], i, by = {};
    for (i = 0; i < picks.length; i++) by[picks[i].p] = picks[i].hl;
    for (i = 0; i < everyone.length; i++) {
      var p = everyone[i];
      var hl = by[p] || "";
      var ok = hl === right;
      var streak = ok ? (st[p] || 0) + 1 : 0;
      st[p] = streak;
      out.push({ p: p, hl: hl, ok: ok, streak: streak, pts: ok ? PTS.hilo * streak : 0 });
    }
    return { rows: out, right: right };
  }

  /* Showcase: finalists' totals, closest without going over. */
  function scoreShow(answers, rows, preds) {
    var A = 0, i, r;
    for (i = 0; i < answers.length; i++) A += answers[i];
    var out = [], best = -1, under = 0;
    for (i = 0; i < rows.length; i++) {
      var tot = 0;
      for (var j = 0; j < rows[i].vals.length; j++) tot += rows[i].vals[j] || 0;
      r = { p: rows[i].p, vals: rows[i].vals, tot: tot, over: tot > A, pts: 0, win: false };
      out.push(r);
      if (!r.over) { under += 1; if (tot > best) best = tot; }
    }
    var winners = [];
    if (under) {
      for (i = 0; i < out.length; i++) {
        r = out[i];
        if (!r.over && r.tot === best) {
          r.win = true;
          r.perfect = A - r.tot <= A * 0.1;
          r.pts = PTS.show + (r.perfect ? PTS.perfect : 0);
          winners.push(r.p);
        }
      }
    } else if (out.length) {
      var low = Infinity;
      for (i = 0; i < out.length; i++) if (out[i].tot < low) low = out[i].tot;
      for (i = 0; i < out.length; i++) if (out[i].tot === low) { out[i].win = true; out[i].closest = true; out[i].pts = PTS.showOver; winners.push(out[i].p); }
    }
    var pr = [];
    for (i = 0; i < (preds || []).length; i++) {
      var hit = winners.indexOf(preds[i].pick) !== -1;
      pr.push({ p: preds[i].p, pick: preds[i].pick, ok: hit, pts: hit ? PTS.pred : 0 });
    }
    return { rows: out, total: A, preds: pr, winners: winners };
  }

  /* ---------- tips ---------- */

  /* Years get tips a few decades wide, not "more than 1,200". */
  function yearStep(a, rng) { return Math.max(5, Math.round((8 + rng() * 30) / 5) * 5); }
  function trueTip(a, rng, y) {
    var k = Math.floor(rng() * 3);
    if (y) {
      var ylo = Math.max(0, a - yearStep(a, rng)), yhi = a + yearStep(a, rng);
      if (a <= 1) k = 1;
      return k === 0 ? "It's after " + ylo + "." : k === 1 ? "It's before " + yhi + "." : "It's between " + ylo + " and " + yhi + ".";
    }
    var lo = nice(a * (0.45 + rng() * 0.3));
    var hi = nice(a * (1.4 + rng() * 0.8));
    if (lo >= a) lo = a > 1 ? a - 1 : 0;
    if (hi <= a) hi = a + 1;
    if (a <= 1) k = 1;
    if (k === 0) return "It's more than " + fmt(lo) + ".";
    if (k === 1) return "It's less than " + fmt(hi) + ".";
    return "It's between " + fmt(lo) + " and " + fmt(hi) + ".";
  }
  /* A fake tip that is false: "push high" says it's more than a number
     above the answer; "push low" says it's less than one at or below it. */
  function fakeTip(a, dir, rng, y) {
    if (y) return dir === "lo" ? "It's before " + Math.max(1, a - yearStep(a, rng)) + "." : "It's after " + (a + yearStep(a, rng)) + ".";
    if (dir === "lo") {
      var y = nice(a * (0.35 + rng() * 0.3));
      if (y > a) y = a;
      if (y < 1) y = 1;
      return "It's less than " + fmt(y) + ".";
    }
    var x = nice(a * (1.5 + rng() * 1.0));
    if (x <= a) x = a + 1;
    return "It's more than " + fmt(x) + ".";
  }

  /* ---------- game flow ---------- */

  function present(S, order) {
    var out = [];
    for (var i = 0; i < S.o.length; i++) if (!order || order.indexOf(S.o[i]) !== -1) out.push(S.o[i]);
    return out;
  }
  function ms(S, key) { return Math.round((T[key] || 0) * (S.sp || 1)); }
  function rev(S, key) { return Math.round((REV[key] || 0) * (S.sp || 1)); }
  function boardMs(S, key) { return Math.round((BOARD[key] || 0) * (S.sp || 1)); }
  function shouldBoard(S) {
    if (!S.res || S.res.kind === "skip") return false;
    if (S.rt === "hilo" && S.link + 1 < HILO_LINKS) return false;
    return boardMs(S, S.rt) > 0;
  }
  function afterReveal(S, now, order, rng) {
    if (S.rt === "hilo" && S.link + 1 < HILO_LINKS && S.res && S.res.kind === "hilo") {
      S.link += 1;
      S.res = null;
      openGuess(S, now, order, rng);
      return false;
    }
    if (S.r >= S.n) {
      S.ph = "over";
      S.res = null;
      ev(S, "over", now);
      return true;
    }
    beginRound(S, now, order);
    return false;
  }
  function ev(S, k, now, extra) {
    var e = { id: ((S.e && S.e.id) || 0) + 1, k: k, at: now };
    if (extra) for (var x in extra) if (extra.hasOwnProperty(x)) e[x] = extra[x];
    S.e = e;
  }

  function finalists(S, order) {
    var list = present(S, order).slice();
    list.sort(function (a, b) { return ((S.sc[b] || 0) - (S.sc[a] || 0)) || (S.o.indexOf(a) - S.o.indexOf(b)); });
    return list.slice(0, 2);
  }

  function beginRound(S, now, order) {
    S.r += 1;
    S.rt = S.plan[S.r - 1] || "guess";
    if (S.rt === "show" && present(S, order).length < 2) S.rt = "guess";
    S.ph = "intro";
    S.at = now;
    S.nx = now + ms(S, "intro");
    S.dl = 0;
    S.link = 0;
    S.q = null;
    S.tips = {};
    S.sb = [];
    S.res = null;
    if (S.rt === "hilo") S.st = {};
    if (S.rt === "show") S.fin = finalists(S, order);
    ev(S, "round", now, { r: S.r, rt: S.rt });
  }

  function giveTrueTip(S, order, rng) {
    if (!S.tw || S.rt === "hilo" || S.rt === "show") return;
    var list = eligible(S, order);
    if (list.length < 2) return;
    var p = list[Math.floor(rng() * list.length)];
    S.tips = {};
    S.tips[p] = { t: trueTip(S.q.a, rng, S.q.y) };
  }

  function openGuess(S, now, order, rng) {
    S.ph = "guess";
    S.id += 1;
    S.at = now;
    S.dl = now + ms(S, S.rt);
    S.early = 0;
    S.tips = {};
    S.sb = [];
    ev(S, "open", now);
    if (S.q && S.q.fam) { giveTrueTip(S, order, rng); return; }
    var q;
    if (S.rt === "show") {
      var first = pickFact(S, rng, function (f) { return f.a >= 5 && f.a <= 50000 && f.u && !isYear(f.q); });
      var parts = [first];
      for (var i = 0; i < 2; i++) {
        parts.push(pickFact(S, rng, function (f) { return f.u && !isYear(f.q) && f.a >= first.a / 12 && f.a <= first.a * 12 && f.a >= 3; }));
      }
      S.q = { t: "show", parts: [] };
      for (var j = 0; j < parts.length; j++) S.q.parts.push({ k: parts[j].id, q: parts[j].q, a: parts[j].a, u: parts[j].u });
      S.q.a = parts[0].a + parts[1].a + parts[2].a;
      return;
    }
    q = pickFact(S, rng, S.rt === "hilo" ? function (f) { return f.a >= 3 && !isYear(f.q); } : null);
    S.q = { t: S.rt, k: q.id, text: q.q, a: q.a, u: q.u };
    if (isYear(q.q)) S.q.y = 1;
    if (S.rt === "hilo") {
      var f = rng() < 0.5 ? 0.4 + rng() * 0.4 : 1.3 + rng() * 1.2;
      var dec = nice(q.a * f);
      if (dec === q.a) dec = q.a + (rng() < 0.5 ? -1 : 1) * Math.max(1, nice(q.a * 0.3));
      if (dec < 0) dec = q.a + 1;
      S.q.dec = dec;
      S.q.link = S.link + 1;
    }
    giveTrueTip(S, order, rng);
  }

  function openStep(S, now, order, rng) {
    if (S.pk === "family" && (S.rt === "guess" || S.rt === "range")) {
      var list = present(S, order);
      if (list.length >= 2) {
        var teller = list[(S.ti || 0) % list.length];
        S.ti = (S.ti || 0) + 1;
        S.ph = "tell";
        S.id += 1;
        S.at = now;
        S.dl = now + ms(S, "tell");
        S.q = { t: S.rt, fam: 1, teller: teller };
        S.tips = {};
        S.sb = [];
        ev(S, "tell", now);
        return;
      }
    }
    openGuess(S, now, order, rng);
  }

  /* Who must lock in this step. */
  function eligible(S, order) {
    var list = present(S, order);
    if (S.ph === "tell") return S.q && list.indexOf(S.q.teller) !== -1 ? [S.q.teller] : [];
    if (S.q && S.q.fam) {
      var out = [];
      for (var i = 0; i < list.length; i++) if (list[i] !== S.q.teller) out.push(list[i]);
      return out;
    }
    return list;
  }
  function role(S, pid) {
    if (!S) return "";
    if (S.ph === "tell") return S.q && S.q.teller === pid ? "tell" : "wait";
    if (S.q && S.q.fam && S.q.teller === pid) return "teller";
    if (S.rt === "show") return S.fin && S.fin.indexOf(pid) !== -1 ? "final" : "pred";
    return S.rt;
  }
  /* A valid locked input for this step, or null. */
  function inputOf(S, ins, pid) {
    var x = ins && ins[pid];
    if (!x || x.q !== S.id) return null;
    var r = role(S, pid);
    if (r === "tell") { var t = num(x.tell); return t === null ? null : { tell: t, pi: typeof x.pi === "number" ? x.pi : 0 }; }
    if (r === "guess") { var v = num(x.v); return v === null ? null : { v: v }; }
    if (r === "range") {
      var lo = num(x.lo), hi = num(x.hi);
      if (lo === null || hi === null) return null;
      return { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
    }
    if (r === "hilo") return x.hl === "hi" || x.hl === "lo" ? { hl: x.hl } : null;
    if (r === "final") {
      var a = num(x.p1), b = num(x.p2), c = num(x.p3);
      if (a === null || b === null || c === null) return null;
      return { vals: [a, b, c] };
    }
    if (r === "pred") return typeof x.pick === "string" && S.fin && S.fin.indexOf(x.pick) !== -1 ? { pick: x.pick } : null;
    return null;
  }
  function locked(S, ins, pid) { return !!inputOf(S, ins, pid); }

  function applySabs(S, sabs, order, rng) {
    if (!S.tw || !sabs || S.ph !== "guess" || (S.rt !== "guess" && S.rt !== "range")) return false;
    var changed = false;
    var list = eligible(S, order);
    for (var by in sabs) {
      if (!sabs.hasOwnProperty(by)) continue;
      var s = sabs[by];
      if (!s || s.q !== S.id || (S.su && S.su[by]) || S.o.indexOf(by) === -1) continue;
      if (s.to === by || list.indexOf(s.to) === -1) continue;
      var dir = s.dir === "lo" ? "lo" : "hi";
      S.su = S.su || {};
      S.su[by] = 1;
      S.tips[s.to] = { t: fakeTip(S.q.a, dir, rng, S.q.y), f: by };
      S.sb.push({ by: by, to: s.to, dir: dir });
      changed = true;
    }
    return changed;
  }

  function add(S, pid, pts) { if (pts) S.sc[pid] = (S.sc[pid] || 0) + pts; }

  function reveal(S, ins, now, order) {
    var list = eligible(S, order);
    var i, x, rows = [], res;
    if (S.rt === "guess" || S.rt === "range") {
      for (i = 0; i < list.length; i++) {
        x = inputOf(S, ins, list[i]);
        if (!x) continue;
        if (S.rt === "guess") rows.push({ p: list[i], v: x.v });
        else rows.push({ p: list[i], lo: x.lo, hi: x.hi });
      }
      res = S.rt === "guess" ? scoreGuess(S.q.a, rows) : scoreRange(S.q.a, rows, !!(S.q && S.q.y));
      res.kind = S.rt;
      res.missed = [];
      for (i = 0; i < list.length; i++) if (!inputOf(S, ins, list[i])) res.missed.push(list[i]);
      for (i = 0; i < res.rows.length; i++) add(S, res.rows[i].p, res.rows[i].pts);
      if (S.q.fam) {
        var stumped = 0;
        for (i = 0; i < res.rows.length; i++) {
          if (S.rt === "guess" ? res.rows[i].over : !res.rows[i].hit) stumped += 1;
        }
        res.teller = { p: S.q.teller, n: stumped, pts: stumped * PTS.teller };
        add(S, S.q.teller, stumped * PTS.teller);
      }
    } else if (S.rt === "hilo") {
      var picks = [];
      for (i = 0; i < list.length; i++) { x = inputOf(S, ins, list[i]); if (x) picks.push({ p: list[i], hl: x.hl }); }
      S.st = S.st || {};
      res = scoreHilo(S.q.dec, S.q.a, picks, S.st, list);
      res.kind = "hilo";
      for (i = 0; i < res.rows.length; i++) add(S, res.rows[i].p, res.rows[i].pts);
    } else {
      var fr = [], pr = [];
      for (i = 0; i < list.length; i++) {
        x = inputOf(S, ins, list[i]);
        if (!x) continue;
        if (x.vals) fr.push({ p: list[i], vals: x.vals });
        else if (x.pick) pr.push({ p: list[i], pick: x.pick });
      }
      var answers = [];
      for (i = 0; i < S.q.parts.length; i++) answers.push(S.q.parts[i].a);
      res = scoreShow(answers, fr, pr);
      res.kind = "show";
      res.fin = S.fin.slice();
      for (i = 0; i < res.rows.length; i++) add(S, res.rows[i].p, res.rows[i].pts);
      for (i = 0; i < res.preds.length; i++) add(S, res.preds[i].p, res.preds[i].pts);
    }
    res.a = S.q.a;
    res.sb = (S.sb || []).slice();
    S.res = res;
    S.ph = "reveal";
    S.at = now;
    S.nx = now + rev(S, S.rt);
    var exact = false;
    for (i = 0; i < (res.rows || []).length; i++) if (res.rows[i].exact || res.rows[i].pin || res.rows[i].perfect) exact = true;
    ev(S, exact ? "exact" : "reveal", now);
  }

  function winners(S) {
    var best = -1, out = [], i;
    for (i = 0; i < S.o.length; i++) best = Math.max(best, S.sc[S.o[i]] || 0);
    for (i = 0; i < S.o.length; i++) if ((S.sc[S.o[i]] || 0) === best) out.push(S.o[i]);
    return out;
  }
  function ranked(S) {
    var list = S.o.slice();
    list.sort(function (a, b) { return ((S.sc[b] || 0) - (S.sc[a] || 0)) || (S.o.indexOf(a) - S.o.indexOf(b)); });
    return list;
  }

  function newGame(order, cfg, now, rng, avoid) {
    rng = rng || Math.random;
    cfg = cleanCfg(cfg);
    var S = {
      v: 1, gid: rid(rng), o: order.slice(), n: cfg.rounds, r: 0, plan: plan(cfg.rounds, cfg.tw),
      pk: cfg.pack, tw: cfg.tw, sp: cfg.fast ? 0.3 : 1, sc: {}, st: {}, su: {}, used: [], avoid: (avoid || []).slice(-60),
      ti: Math.floor(rng() * Math.max(1, order.length)), id: 0, e: { id: 0, k: "" }, ph: "intro", tips: {}, sb: [], fin: []
    };
    for (var i = 0; i < order.length; i++) S.sc[order[i]] = 0;
    beginRound(S, now, order);
    ev(S, "start", now);
    return S;
  }

  function addLate(S, order) {
    var changed = false;
    for (var i = 0; i < order.length; i++) {
      if (S.o.indexOf(order[i]) === -1) { S.o.push(order[i]); S.sc[order[i]] = S.sc[order[i]] || 0; changed = true; }
    }
    return changed;
  }

  /* Move timers on by a finished pause, once per pause. Runs on any
     device, so a resume never waits for the host. */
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

  function copyG(g) {
    var out = {};
    for (var k in g) if (g.hasOwnProperty(k)) out[k] = g[k];
    return out;
  }

  function lateJoin(S, order) {
    for (var i = 0; i < order.length; i++) if (S.o.indexOf(order[i]) === -1) return true;
    return false;
  }
  /* A fake tip the engine would actually apply. An invalid card must not
     keep a transaction firing every tick. */
  function sabPending(S, sabs, order) {
    if (!S.tw || !sabs || S.ph !== "guess" || (S.rt !== "guess" && S.rt !== "range")) return false;
    var list = eligible(S, order);
    var by, s;
    for (by in sabs) {
      if (!sabs.hasOwnProperty(by)) continue;
      s = sabs[by];
      if (!s || s.q !== S.id || (S.su && S.su[by]) || S.o.indexOf(by) === -1) continue;
      if (s.to === by || list.indexOf(s.to) === -1) continue;
      return true;
    }
    return false;
  }
  function allLocked(S, ins, order) {
    var list = eligible(S, order);
    if (!list.length) return false;
    for (var i = 0; i < list.length; i++) if (!locked(S, ins, list[i])) return false;
    return true;
  }
  /* True only when tick() would write. Callers use this to skip idle
     transactions on rooms/{code}/close/g. */
  function stepDue(g, now, opts) {
    opts = opts || {};
    if (!g) return false;
    var life = opts.life || {};
    if (life.pause || life.closed) return false;
    var order = opts.order || [];
    var stage = g.stage || "lobby";
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) return order.length > 0;
    if (stage !== "play" || typeof g.s !== "string") return false;
    var S;
    try { S = JSON.parse(g.s); } catch (e) { return false; }
    if (life.lastPause && life.lastPause.id && S.pz !== life.lastPause.id) return true;
    var ins = opts.ins || {};
    if (S.ph === "intro" || S.ph === "board") return now >= (S.nx || 0) || lateJoin(S, order);
    if (S.ph === "tell") {
      if (now >= S.dl) return true;
      if (!S.q || order.indexOf(S.q.teller) === -1) return true;
      return !!inputOf(S, ins, S.q.teller);
    }
    if (S.ph === "guess") {
      if (now >= S.dl + (S.early ? 0 : LOCK_GRACE)) return true;
      if (!S.early && allLocked(S, ins, order)) return true;
      return sabPending(S, opts.sabs, order);
    }
    if (S.ph === "reveal") return now >= (S.nx || 0);
    return false;
  }

  /* One due step on rooms/{code}/close/g. opts: order, ins, sabs, cfg,
     life, rng, avoid. Returns { changed, g }. */
  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var order = opts.order || [];
    var rng = opts.rng || Math.random;
    var life = opts.life || {};
    if (life.pause || life.closed) return { changed: false, g: g };
    var stage = g.stage || "lobby";
    var S, out, changed = false;
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) {
      if (!order.length) return { changed: false, g: g };
      S = newGame(order, opts.cfg, now, rng, opts.avoid);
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
    var ins = opts.ins || {};
    var over = false;
    var due = !!opts.adv || false;
    if (S.ph === "intro") {
      if (addLate(S, order)) changed = true;
      if (due || now >= S.nx) { openStep(S, now, order, rng); changed = true; }
    } else if (S.ph === "tell") {
      var t = inputOf(S, ins, S.q.teller);
      var prompts = P().packs.family.prompts;
      if (t) {
        S.q.a = t.tell;
        S.q.pi = clamp(t.pi, 0, prompts.length - 1);
        S.q.text = prompts[S.q.pi];
        if (isYear(S.q.text)) S.q.y = 1;
        S.q.u = "";
        openGuess(S, now, order, rng);
        changed = true;
      } else if (now >= S.dl || order.indexOf(S.q.teller) === -1) {
        S.res = { kind: "skip", p: S.q.teller };
        S.ph = "reveal";
        S.at = now;
        S.nx = now + rev(S, "skip");
        ev(S, "skip", now);
        changed = true;
      }
    } else if (S.ph === "guess") {
      if (applySabs(S, opts.sabs, order, rng)) changed = true;
      var list = eligible(S, order);
      var all = list.length > 0;
      for (var i = 0; i < list.length; i++) if (!locked(S, ins, list[i])) { all = false; break; }
      if (all && !S.early) {
        S.early = 1;
        if (S.dl > now + EARLY_BEAT) S.dl = now + EARLY_BEAT;
        ev(S, "all", now);
        changed = true;
      }
      /* Grace after the deadline so a last-second lock reaches every device. */
      if (now >= S.dl + (S.early ? 0 : LOCK_GRACE)) { reveal(S, ins, now, order); changed = true; }
    } else if (S.ph === "reveal") {
      if (due || now >= S.nx) {
        if (shouldBoard(S)) {
          S.ph = "board";
          S.at = now;
          S.nx = now + boardMs(S, S.rt);
          ev(S, "board", now);
        } else {
          over = afterReveal(S, now, order, rng);
        }
        changed = true;
      }
    } else if (S.ph === "board") {
      if (addLate(S, order)) changed = true;
      if (due || now >= S.nx) {
        over = afterReveal(S, now, order, rng);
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

  root.CloseEngine = {
    AVATARS: AVATARS, T: T, REV: REV, BOARD: BOARD, PTS: PTS, NAMES: NAMES, HILO_LINKS: HILO_LINKS, MAXV: MAXV,
    fmt: fmt, parseDec: parseDec, isYear: isYear, nice: nice, withUnit: withUnit, num: num, clamp: clamp, plan: plan, cleanCfg: cleanCfg,
    scoreGuess: scoreGuess, scoreRange: scoreRange, scoreHilo: scoreHilo, scoreShow: scoreShow,
    trueTip: trueTip, fakeTip: fakeTip, newGame: newGame, tick: tick, eligible: eligible, role: role,
    inputOf: inputOf, locked: locked, winners: winners, ranked: ranked, factById: factById, factPool: factPool,
    stepDue: stepDue
  };
})(typeof window !== "undefined" ? window : this);
