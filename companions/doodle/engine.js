/* Doodle Relay: rules engine + stroke codec, shared by the TV (ES5,
   Chromium 65) and phones.
   A telephone-style draw-and-guess. N players, N chains. Step r (0..N-1):
   player i works on chain (i - r) mod N; even steps are words, odd steps
   are drawings. After step N-1 every chain has gone around the group.
   Then the TV reveals each chain step by step and players vote a favorite.

   State lives as a JSON string at rooms/{code}/doodle/g/s. Any connected
   phone or the TV runs tick() in a transaction on rooms/{code}/doodle/g.
   Entries (words / drawings) live at rooms/{code}/doodle/b/{chain}/{step}
   = { by, w } or { by, d }. Favorite votes: doodle/v/{uid} = { g, c, k }.

   State (S):
     v, gid      version, game id (entries and votes carry g = gid)
     o           player order = chain owners (chain c was started by o[c])
     n           steps per chain (= o.length)
     r           current step while ph = "play" (0..n-1)
     ph          play | reveal | vote | finale | over
     c, k        reveal: chain c, steps 0..k shown; vote: chain c
     id          step id
     at, dl, nx  phase start, deadline, next phase time
     sp          speed factor (tests only) */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac", "#c0eb75", "#e599f7"];
  var MIN = 3, MAX = 10;
  /* Drawing colors (index = the digit stored in a stroke). */
  var INKS = ["#23202b", "#e03131", "#1c7ed6", "#2f9e44", "#f59f00", "#9c36b5"];
  var T = { word: 60000, draw: 100000, step: 4500, chainEnd: 2500, vote: 15000 };
  var WORD_MAX = 40;

  function mod(a, n) { return ((a % n) + n) % n; }
  function kindOf(step) { return step % 2 === 0 ? "word" : "draw"; }
  /* Which chain player i works on at step r. */
  function chainFor(i, r, n) { return mod(i - r, n); }
  function indexOf(list, v) { for (var i = 0; i < list.length; i++) if (list[i] === v) return i; return -1; }

  /* ---------- stroke codec ----------
     Strokes are on a 400 x 300 grid. A drawing string is strokes joined by
     ";". A stroke is "<color><width>:<points>"; points are x,y pairs in
     base-36, 2 chars each, the first absolute, the rest deltas of -648..647
     (stored + 648). Example: "02:5k3a0001-2". */
  var GW = 400, GH = 300;
  var B36 = "0123456789abcdefghijklmnopqrstuvwxyz";
  function enc2(v) { v = Math.round(v); if (v < 0) v = 0; if (v > 1295) v = 1295; return B36.charAt(Math.floor(v / 36)) + B36.charAt(v % 36); }
  function dec2(s) { var a = B36.indexOf(s.charAt(0)), b = B36.indexOf(s.charAt(1)); if (a < 0 || b < 0) return NaN; return a * 36 + b; }

  /* Ramer-Douglas-Peucker on a flat [x0,y0,x1,y1,...] list. */
  function rdp(p, eps) {
    var n = p.length / 2;
    if (n < 3) return p.slice();
    var keep = [], i;
    for (i = 0; i < n; i++) keep.push(false);
    keep[0] = keep[n - 1] = true;
    var stack = [[0, n - 1]];
    while (stack.length) {
      var seg = stack.pop(), a = seg[0], b = seg[1];
      var ax = p[a * 2], ay = p[a * 2 + 1], bx = p[b * 2], by = p[b * 2 + 1];
      var dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy);
      var best = -1, bd = eps;
      for (i = a + 1; i < b; i++) {
        var px = p[i * 2], py = p[i * 2 + 1], d;
        if (len === 0) { dx = px - ax; dy = py - ay; d = Math.sqrt(dx * dx + dy * dy); }
        else d = Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
        if (d > bd) { bd = d; best = i; }
      }
      if (best !== -1) { keep[best] = true; stack.push([a, best]); stack.push([best, b]); }
    }
    var out = [];
    for (i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
    return out;
  }

  /* strokes: [{ c: colorIndex, w: width 1..5, p: [x,y,...] in 0..400 / 0..300 }] */
  function encode(strokes) {
    var out = [], s, i, j, pts, str, px, py, x, y;
    for (i = 0; i < strokes.length; i++) {
      s = strokes[i];
      pts = rdp(s.p, 0.9);
      if (!pts.length) continue;
      str = String(Math.max(0, Math.min(5, s.c | 0))) + String(Math.max(1, Math.min(5, s.w | 0))) + ":";
      px = 0; py = 0;
      for (j = 0; j < pts.length; j += 2) {
        x = Math.max(0, Math.min(GW, Math.round(pts[j])));
        y = Math.max(0, Math.min(GH, Math.round(pts[j + 1])));
        if (j === 0) str += enc2(x) + enc2(y);
        else {
          if (x === px && y === py) continue;
          str += enc2(x - px + 648) + enc2(y - py + 648);
        }
        px = x; py = y;
      }
      out.push(str);
    }
    return out.join(";");
  }
  function decode(str) {
    var out = [];
    if (typeof str !== "string" || !str) return out;
    var parts = str.split(";"), i, j;
    for (i = 0; i < parts.length; i++) {
      var m = /^([0-5])([1-5]):([0-9a-z]+)$/.exec(parts[i]);
      if (!m || m[3].length < 4 || m[3].length % 4) continue;
      var p = [], x = 0, y = 0, a, b;
      for (j = 0; j < m[3].length; j += 4) {
        a = dec2(m[3].substr(j, 2)); b = dec2(m[3].substr(j + 2, 2));
        if (isNaN(a) || isNaN(b)) break;
        if (j === 0) { x = a; y = b; } else { x += a - 648; y += b - 648; }
        p.push(x, y);
      }
      out.push({ c: parseInt(m[1], 10), w: parseInt(m[2], 10), p: p });
    }
    return out;
  }
  /* SVG markup for a drawing (viewBox 0 0 400 300). Works on Chromium 65. */
  function svg(str, cls) {
    var strokes = decode(str), s = "", i, j, d, st;
    for (i = 0; i < strokes.length; i++) {
      st = strokes[i];
      if (st.p.length === 2) {
        s += '<circle cx="' + st.p[0] + '" cy="' + st.p[1] + '" r="' + (st.w * 1.6) + '" fill="' + INKS[st.c] + '"/>';
        continue;
      }
      d = "";
      for (j = 0; j < st.p.length; j += 2) d += (j ? "L" : "M") + st.p[j] + " " + st.p[j + 1];
      s += '<path d="' + d + '" fill="none" stroke="' + INKS[st.c] + '" stroke-width="' + (st.w * 3.2) + '" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    return '<svg class="dr-svg' + (cls ? " " + cls : "") + '" viewBox="0 0 ' + GW + " " + GH + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' + s + "</svg>";
  }
  function drawOn(canvas, str, strokes) {
    var ctx = canvas.getContext("2d");
    var w = canvas.width, h = canvas.height, k = w / GW;
    ctx.clearRect(0, 0, w, h);
    var list = strokes || decode(str), i, j, st;
    for (i = 0; i < list.length; i++) {
      st = list[i];
      ctx.strokeStyle = ctx.fillStyle = INKS[st.c] || INKS[0];
      ctx.lineWidth = st.w * 3.2 * k;
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      if (st.p.length === 2) { ctx.beginPath(); ctx.arc(st.p[0] * k, st.p[1] * k, st.w * 1.6 * k, 0, Math.PI * 2); ctx.fill(); continue; }
      ctx.beginPath();
      for (j = 0; j < st.p.length; j += 2) { if (j) ctx.lineTo(st.p[j] * k, st.p[j + 1] * k); else ctx.moveTo(st.p[j] * k, st.p[j + 1] * k); }
      ctx.stroke();
    }
  }

  /* ---------- entries ---------- */
  function cleanWord(t) {
    t = String(t == null ? "" : t).replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ");
    t = t.replace(/^\s+|\s+$/g, "");
    return t.slice(0, WORD_MAX);
  }
  /* book: doodle/b. Entry { by, w } or { by, d } or { by } (blank). */
  function entryAt(book, gid, c, k) {
    var g = book && book[gid];
    var e = g && g[c] && g[c][k];
    return e && typeof e === "object" ? e : null;
  }

  /* ---------- game ---------- */
  function sp(S) { return S && typeof S.sp === "number" && S.sp > 0 ? S.sp : 1; }
  function ms(S, key) { return Math.round(T[key] * sp(S)); }
  function rid(rng) { return Math.floor((rng || Math.random)() * 1e9).toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
  function ev(S, k) { S.e = { id: ((S.e && S.e.id) || 0) + 1, k: k }; }

  function newGame(order, now, rng, fast) {
    var o = order.slice(0, MAX);
    var S = { v: 1, gid: rid(rng), o: o, n: o.length, r: 0, ph: "play", c: 0, k: 0, id: 1, at: now, sp: fast ? 0.12 : 1, e: { id: 0, k: "" } };
    S.dl = now + ms(S, "word");
    ev(S, "start");
    return S;
  }

  /* Players in S.o who have an entry for the current step. */
  function doneList(S, book) {
    var out = [], i, c;
    for (i = 0; i < S.o.length; i++) {
      c = chainFor(i, S.r, S.n);
      if (entryAt(book, S.gid, c, S.r)) out.push(S.o[i]);
    }
    return out;
  }
  function votedList(S, votes) {
    var out = [], i, v;
    for (i = 0; i < S.o.length; i++) {
      v = votes && votes[S.o[i]];
      if (v && v.g === S.gid && v.c === S.c && typeof v.k === "number") out.push(S.o[i]);
    }
    return out;
  }
  /* Vote tally for chain c: counts per step. */
  function tally(S, votes, c) {
    var counts = [], i, v;
    for (i = 0; i < S.n; i++) counts.push(0);
    for (var uid in votes) if (votes.hasOwnProperty(uid)) {
      v = votes[uid];
      if (v && v.g === S.gid && v.c === c && typeof v.k === "number" && v.k >= 0 && v.k < S.n) counts[v.k] += 1;
    }
    return counts;
  }
  /* Favorites across all chains: [{ c, k, n }] sorted by votes. */
  function favorites(S, votes) {
    var out = [], c, k, t;
    for (c = 0; c < S.n; c++) {
      t = tally(S, votes, c);
      for (k = 0; k < S.n; k++) if (t[k] > 0) out.push({ c: c, k: k, n: t[k] });
    }
    out.sort(function (a, b) { return (b.n - a.n) || (a.c - b.c) || (a.k - b.k); });
    return out;
  }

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
  function copyG(g) { var out = {}, k; for (k in g) if (g.hasOwnProperty(k)) out[k] = g[k]; return out; }

  function startReveal(S, now) {
    S.ph = "reveal"; S.c = 0; S.k = 0; S.at = now; S.nx = now + ms(S, "step"); S.dl = 0; S.id += 1;
    ev(S, "reveal");
  }
  function nextAfterChain(S, now) {
    if (S.c + 1 < S.n) { S.c += 1; S.ph = "reveal"; S.k = 0; S.at = now; S.nx = now + ms(S, "step"); S.id += 1; ev(S, "chain"); return false; }
    S.ph = "over"; S.at = now; S.id += 1; ev(S, "over");
    return true;
  }

  /* One due step on rooms/{code}/doodle/g. opts: order, book, votes, life,
     rng, adv (host/TV pressed Next), fast. */
  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var life = opts.life || {};
    if (life.pause || life.closed) return { changed: false, g: g };
    var stage = g.stage || "lobby";
    var S, out, changed = false, over = false, i, guard = 0;
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && g.start > now - 60000) {
      var order = opts.order || [];
      if (order.length < MIN) return { changed: false, g: g };
      S = newGame(order, now, opts.rng, opts.fast);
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
    var book = opts.book || {}, votes = opts.votes || {};
    var adv = !!opts.adv;
    /* Loop so one tick can catch up several due reveal steps. */
    do {
      var step = false;
      if (S.ph === "play") {
        var all = doneList(S, book).length >= S.o.length;
        if (all && !S.early) { S.early = 1; if (S.dl > now + 900) S.dl = now + 900; step = true; }
        if (now >= S.dl + (S.early ? 0 : 700)) {
          S.early = 0;
          if (S.r + 1 < S.n) {
            S.r += 1; S.id += 1; S.at = now;
            S.dl = now + ms(S, kindOf(S.r));
            ev(S, "turn");
          } else startReveal(S, now);
          step = true;
        }
      } else if (S.ph === "reveal") {
        if (adv || now >= S.nx) {
          adv = false;
          if (S.k + 1 < S.n) { S.k += 1; S.at = now; S.nx = now + ms(S, "step"); S.id += 1; ev(S, "step"); }
          else { S.ph = "vote"; S.at = now; S.dl = now + ms(S, "vote"); S.id += 1; ev(S, "vote"); }
          step = true;
        }
      } else if (S.ph === "vote") {
        var voted = votedList(S, votes).length >= S.o.length;
        if (voted && !S.early) { S.early = 1; if (S.dl > now + 1500) S.dl = now + 1500; step = true; }
        if (adv || now >= S.dl) { adv = false; S.early = 0; S.ph = "finale"; S.at = now; S.nx = now + ms(S, "vote") * 0.6; S.id += 1; ev(S, "finale"); step = true; }
      } else if (S.ph === "finale") {
        if (adv || now >= S.nx) { adv = false; over = nextAfterChain(S, now); step = true; }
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

  root.DoodleEngine = {
    AVATARS: AVATARS, INKS: INKS, MIN: MIN, MAX: MAX, T: T, WORD_MAX: WORD_MAX, GW: GW, GH: GH,
    kindOf: kindOf, chainFor: chainFor, indexOf: indexOf, mod: mod,
    encode: encode, decode: decode, svg: svg, drawOn: drawOn, rdp: rdp,
    cleanWord: cleanWord, entryAt: entryAt, newGame: newGame, tick: tick,
    doneList: doneList, votedList: votedList, tally: tally, favorites: favorites
  };
})(typeof window !== "undefined" ? window : this);
