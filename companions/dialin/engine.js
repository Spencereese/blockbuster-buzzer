/* Dial In: spectrum guessing. Shared by the TV (ES5) and phones.
   Public state is a JSON string at rooms/{code}/dialin/g/s.
   The target stays in dialin/g/hid until the reveal, and the TV writes
   dialin/g/tvSeen to the step id once that step is on screen.
   Any phone or the TV runs tick() in a transaction on dialin/g.

   Spectrum: 0 is the left pole, 100 is the right pole. The arc does not
   wrap; values outside 0..100 clamp, and angles under the horizon clamp
   to the nearer pole. Scoring uses straight distance, never the long way
   around, because the poles are opposites.

   Bands (half-width on the 0..100 line, inclusive):
     bullseye  3.5   4 pts
     inner     9     3 pts
     outer    18     2 pts
     else            0 pts */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];
  var BANDS = [
    { id: "bull", w: 3.5, pts: 4, name: "Bullseye", fill: "#ffe08a" },
    { id: "inner", w: 9, pts: 3, name: "Inner", fill: "#3ecfb8" },
    { id: "outer", w: 18, pts: 2, name: "Outer", fill: "#7aa2ff" }
  ];
  var ROUNDS = [4, 6, 8, 10];
  var CLUE_MAX = 40;

  function P() { return root.DialInPacks; }
  function clamp(v, lo, hi) {
    v = typeof v === "number" ? v : parseFloat(v);
    if (v !== v || v === Infinity || v === -Infinity) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }
  function wrap(v, mod) {
    v = typeof v === "number" ? v : parseFloat(v);
    mod = typeof mod === "number" ? mod : parseFloat(mod);
    if (!(mod > 0) || v !== v) return 0;
    var r = v % mod;
    if (r < 0) r += mod;
    return r;
  }
  function clampPos(v) { return clamp(v, 0, 100); }
  function wrapDeg(deg) { return wrap(deg, 360); }

  /* 180 = left pole, 90 = top, 0 = right pole. Angles under the horizon
     clamp to the nearer pole (a tie stays on the left). */
  function posFromDeg(deg) {
    var d = wrapDeg(deg);
    if (d > 180) d = (d - 180) <= (360 - d) ? 180 : 0;
    return (180 - d) / 180 * 100;
  }
  function degFromPos(pos) { return 180 - clampPos(pos) / 100 * 180; }

  function score(target, guess) {
    var t = clampPos(target), g = clampPos(guess), d = Math.abs(t - g), i, b;
    for (i = 0; i < BANDS.length; i++) {
      b = BANDS[i];
      if (d <= b.w + 1e-9) return { band: b.id, pts: b.pts, name: b.name, d: d, off: g - t };
    }
    return { band: "miss", pts: 0, name: "Miss", d: d, off: g - t };
  }

  /* Visual wedges, clipped to the dial. They do not wrap past a pole. */
  function wedge(target) {
    var t = clampPos(target), out = [], i, b;
    for (i = BANDS.length - 1; i >= 0; i--) {
      b = BANDS[i];
      out.push({ id: b.id, pts: b.pts, name: b.name, fill: b.fill, lo: clampPos(t - b.w), hi: clampPos(t + b.w) });
    }
    return out;
  }

  function giverFor(order, round) {
    if (!order || !order.length) return "";
    var r = round | 0;
    if (r < 1) r = 1;
    return order[(r - 1) % order.length];
  }
  function nextGiver(order, current) {
    if (!order || !order.length) return "";
    var i = order.indexOf(current);
    if (i < 0) return order[0];
    return order[(i + 1) % order.length];
  }

  function cleanCfg(cfg) {
    cfg = cfg || {};
    var order = P() ? P().ORDER.concat(["mix"]) : ["mix"];
    var pack = order.indexOf(cfg.pack) !== -1 ? cfg.pack : "mix";
    var rounds = ROUNDS.indexOf(Number(cfg.rounds)) !== -1 ? Number(cfg.rounds) : 6;
    return { pack: pack, rounds: rounds, mode: cfg.mode === "teams" ? "teams" : "ffa" };
  }

  function pool(pack) {
    var packs = P();
    if (!packs) return [];
    if (!pack || pack === "mix") return packs.all();
    return packs.rows(pack);
  }
  function rid(rng) { return Math.floor(rng() * 2176782336).toString(36); }
  function shuffle(list, rng) {
    var a = list.slice(), i, j, t;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(rng() * (i + 1));
      t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pickSpec(S, rng) {
    var all = pool(S.pk), used = S.used || [], fresh = [], i;
    for (i = 0; i < all.length; i++) if (used.indexOf(all[i].id) === -1) fresh.push(all[i]);
    var from = fresh.length ? fresh : all;
    if (!fresh.length) S.used = [];
    var row = shuffle(from, rng)[0];
    S.used = (S.used || []).concat([row.id]);
    return { id: row.id, L: row.L, R: row.R, cat: row.cat };
  }

  function sideOf(uid, teams) {
    teams = teams || {};
    return teams[uid] === "blue" ? "blue" : "gold";
  }
  function guesserKeys(S, teams) {
    var out = [], i, other, has = false;
    if (!S || !S.o) return out;
    if (S.mode !== "teams") {
      for (i = 0; i < S.o.length; i++) if (S.o[i] !== S.giver) out.push(S.o[i]);
      return out;
    }
    other = sideOf(S.giver, teams) === "gold" ? "blue" : "gold";
    for (i = 0; i < S.o.length; i++) if (S.o[i] !== S.giver && sideOf(S.o[i], teams) === other) has = true;
    if (!has) {
      for (i = 0; i < S.o.length; i++) if (S.o[i] !== S.giver) out.push(S.o[i]);
      return out;
    }
    return [other];
  }
  function canLock(S, uid, teams) {
    var keys = guesserKeys(S, teams), i;
    if (S.mode !== "teams") return keys.indexOf(uid) !== -1 ? uid : "";
    if (uid === S.giver) return "";
    var side = sideOf(uid, teams);
    for (i = 0; i < keys.length; i++) if (keys[i] === side || keys[i] === uid) return keys[i];
    return "";
  }
  function allLocked(S, teams) {
    var keys = guesserKeys(S, teams), i;
    if (!keys.length) return false;
    for (i = 0; i < keys.length; i++) if (typeof (S.locks || {})[keys[i]] !== "number") return false;
    return true;
  }

  function begin(order, cfg, rng) {
    cfg = cleanCfg(cfg);
    rng = rng || Math.random;
    var S = {
      v: 1,
      gid: rid(rng),
      o: order.slice(),
      mode: cfg.mode,
      n: cfg.rounds,
      pk: cfg.pack,
      r: 0,
      ph: "peek",
      id: "",
      giver: "",
      spec: null,
      target: null,
      clue: "",
      locks: {},
      sc: {},
      res: null,
      used: [],
      e: { id: 0, k: "" }
    };
    var i;
    for (i = 0; i < order.length; i++) S.sc[order[i]] = 0;
    openRound(S, rng);
    return S;
  }

  function openRound(S, rng) {
    S.r += 1;
    if (S.r > S.n) { S.ph = "over"; S.res = null; return S; }
    S.giver = giverFor(S.o, S.r);
    S.spec = pickSpec(S, rng);
    /* Keep the bullseye on the dial. The outer band may still clip a pole. */
    S.target = Math.round(clampPos(8 + rng() * 84) * 10) / 10;
    S.clue = "";
    S.locks = {};
    S.res = null;
    S.ph = "peek";
    S.id = rid(rng);
    S.e = { id: (S.e && S.e.id || 0) + 1, k: "peek" };
    return S;
  }

  function reveal(S, teams) {
    var keys = guesserKeys(S, teams), rows = [], i, k, row, sc = S.sc || {};
    for (i = 0; i < keys.length; i++) {
      k = keys[i];
      if (typeof (S.locks || {})[k] !== "number") continue;
      row = score(S.target, S.locks[k]);
      row.p = k;
      row.v = S.locks[k];
      rows.push(row);
      if (S.mode === "teams" && (k === "gold" || k === "blue")) {
        var j;
        for (j = 0; j < S.o.length; j++) if (sideOf(S.o[j], teams) === k) sc[S.o[j]] = (sc[S.o[j]] || 0) + row.pts;
      } else sc[k] = (sc[k] || 0) + row.pts;
    }
    rows.sort(function (a, b) { return b.pts - a.pts || a.d - b.d; });
    S.sc = sc;
    S.res = rows;
    S.ph = "reveal";
    S.e = { id: (S.e && S.e.id || 0) + 1, k: "reveal" };
    return S;
  }

  function cleanClue(text) {
    return String(text == null ? "" : text).replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, CLUE_MAX);
  }

  /* Apply one move. Returns true when the phase or locks changed. */
  function act(S, move, opts) {
    if (!S || !move || S.ph === "over") return false;
    opts = opts || {};
    var rng = opts.rng || Math.random;
    var teams = opts.teams || {};
    var by = move.by || "";
    var host = opts.host || "";
    var giverOk = by === S.giver || (host && by === host);
    if (S.ph === "peek" && (move.k === "clue" || move.k === "ready") && giverOk) {
      if (move.k === "clue") S.clue = cleanClue(move.text);
      S.ph = "guess";
      S.e = { id: S.e.id + 1, k: "guess" };
      return true;
    }
    if (S.ph === "guess" && move.k === "lock") {
      var key = canLock(S, by, teams);
      if (!key) return false;
      var v = clampPos(move.v);
      if ((S.locks || {})[key] === v) return false;
      S.locks[key] = v;
      S.e = { id: S.e.id + 1, k: "lock" };
      if (allLocked(S, teams)) reveal(S, teams);
      return true;
    }
    if (S.ph === "guess" && move.k === "reveal" && giverOk) {
      reveal(S, teams);
      return true;
    }
    if (S.ph === "reveal" && move.k === "next" && giverOk) {
      openRound(S, rng);
      return true;
    }
    return false;
  }

  function publish(S) {
    if (!S) return "";
    var o = {
      v: S.v, gid: S.gid, o: S.o, mode: S.mode, n: S.n, pk: S.pk, r: S.r,
      ph: S.ph, id: S.id, giver: S.giver, spec: S.spec, clue: S.clue,
      locks: S.locks, sc: S.sc, res: S.res, used: S.used || [], e: S.e
    };
    if (S.ph === "reveal" || S.ph === "over") o.target = S.target;
    return JSON.stringify(o);
  }
  function stash(S) {
    if (!S || S.target == null || S.ph === "over") return "";
    return JSON.stringify({ id: S.id, t: S.target });
  }
  /* Fill the target for the clue giver, and for everyone once it is public. */
  function open(S, hid, who) {
    if (!S) return S;
    if (S.target != null) return S;
    if (S.ph === "reveal" || S.ph === "over") return S;
    if (!hid || hid.id !== S.id || typeof hid.t !== "number") return S;
    if (who && who !== S.giver) return S;
    var copy = JSON.parse(JSON.stringify(S));
    copy.target = hid.t;
    return copy;
  }

  function tick(g, now, opts) {
    g = g || {};
    opts = opts || {};
    var life = opts.life || {};
    if (life.pause || life.closed) return { g: g, changed: false };
    g = JSON.parse(JSON.stringify(g));
    var rng = opts.rng || Math.random;
    var order = opts.order || [];
    var cfg = cleanCfg(opts.cfg);
    var S = null;
    var changed = false;
    if (typeof g.s === "string" && g.s) {
      try { S = JSON.parse(g.s); } catch (e) { S = null; }
    }
    var hid = null;
    if (typeof g.hid === "string" && g.hid) {
      try { hid = JSON.parse(g.hid); } catch (e2) { hid = null; }
    }
    if (S && (S.target == null) && hid && hid.id === S.id) S.target = hid.t;

    var stage = g.stage || "lobby";
    if ((stage === "lobby" || stage === "over") && typeof g.start === "number" && order.length >= 2) {
      S = begin(order, cfg, rng);
      if (cfg.mode === "teams") {
        var tmap = opts.teams || {}, i;
        for (i = 0; i < S.o.length; i++) S.sc[S.o[i]] = S.sc[S.o[i]] || 0;
      }
      g.stage = "play";
      g.start = null;
      g.s = publish(S);
      g.hid = stash(S);
      return { g: g, changed: true, S: S };
    }
    if (stage !== "play" || !S) return { g: g, changed: false, S: S };
    if (opts.move && act(S, opts.move, opts)) changed = true;
    if (S.ph === "over") g.stage = "over";
    if (changed) {
      g.s = publish(S);
      g.hid = S.ph === "over" ? "" : stash(S);
    }
    return { g: g, changed: changed, S: S };
  }

  function ranked(S) {
    var sc = (S && S.sc) || {}, keys = (S && S.o) ? S.o.slice() : [], rows = [], k;
    for (k = 0; k < keys.length; k++) rows.push({ p: keys[k], pts: sc[keys[k]] || 0 });
    rows.sort(function (a, b) { return b.pts - a.pts; });
    return rows;
  }
  /* Team points are copied onto each member of that side. */
  function rankedTeams(S, teams) {
    if (!S || S.mode !== "teams") return ranked(S);
    function total(side) {
      var n = 0, i, seen = false;
      for (i = 0; i < S.o.length; i++) {
        if (sideOf(S.o[i], teams) !== side) continue;
        if (!seen) { n = S.sc[S.o[i]] || 0; seen = true; }
      }
      return n;
    }
    var rows = [{ p: "gold", pts: total("gold") }, { p: "blue", pts: total("blue") }];
    rows.sort(function (a, b) { return b.pts - a.pts; });
    return rows;
  }

  /* ---------- drawn dial ---------- */

  function pt(cx, cy, r, pos) {
    var rad = degFromPos(pos) * Math.PI / 180;
    return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
  }
  function n1(v) { return (Math.round(v * 10) / 10).toFixed(1); }
  function arc(cx, cy, r, p0, p1) {
    var a = pt(cx, cy, r, p0), b = pt(cx, cy, r, p1);
    return "M" + n1(a.x) + " " + n1(a.y) + "A" + n1(r) + " " + n1(r) + " 0 0 1 " + n1(b.x) + " " + n1(b.y);
  }
  function wedgePath(cx, cy, r0, r1, p0, p1) {
    if (!(p1 > p0)) return "";
    var a0 = pt(cx, cy, r1, p0), a1 = pt(cx, cy, r1, p1);
    var b1 = pt(cx, cy, r0, p1), b0 = pt(cx, cy, r0, p0);
    return "M" + n1(a0.x) + " " + n1(a0.y) + "A" + n1(r1) + " " + n1(r1) + " 0 0 1 " + n1(a1.x) + " " + n1(a1.y) +
      "L" + n1(b1.x) + " " + n1(b1.y) + "A" + n1(r0) + " " + n1(r0) + " 0 0 0 " + n1(b0.x) + " " + n1(b0.y) + "Z";
  }

  function dialSvg(o) {
    o = o || {};
    var W = o.w || 360, H = o.h || 228;
    var cx = W / 2, cy = H - 26;
    var Ro = Math.min(cx - 18, cy - 8);
    var Ri = Ro * 0.68;
    var Rm = (Ro + Ri) / 2;
    var sw = Ro - Ri;
    var s = "";
    s += '<path d="' + arc(cx, cy, Rm, 0, 100) + '" fill="none" stroke="#243044" stroke-width="' + n1(sw) + '" stroke-linecap="butt"/>';
    s += '<path d="' + arc(cx, cy, Rm, 0, 100) + '" fill="none" stroke="url(#di-track)" stroke-width="' + n1(sw - 8) + '" stroke-linecap="butt" opacity="0.95"/>';
    if (o.showZones && typeof o.target === "number") {
      var zones = wedge(o.target), i;
      for (i = 0; i < zones.length; i++) {
        s += '<path d="' + wedgePath(cx, cy, Ri + 2, Ro - 2, zones[i].lo, zones[i].hi) + '" fill="' + zones[i].fill + '" opacity="' + (zones[i].id === "bull" ? "1" : "0.92") + '"/>';
      }
    }
    var tick, p, a, b;
    for (tick = 0; tick <= 10; tick++) {
      p = tick * 10;
      a = pt(cx, cy, Ro + 2, p);
      b = pt(cx, cy, Ro + (tick % 5 ? 8 : 14), p);
      s += '<line x1="' + n1(a.x) + '" y1="' + n1(a.y) + '" x2="' + n1(b.x) + '" y2="' + n1(b.y) + '" stroke="#f6f1e6" stroke-opacity="0.55" stroke-width="' + (tick % 5 ? 2 : 3) + '" stroke-linecap="round"/>';
    }
    var marks = o.markers || [];
    var placed = [];
    for (i = 0; i < marks.length; i++) {
      if (typeof marks[i].pos !== "number") continue;
      a = pt(cx, cy, Ro + 22, marks[i].pos);
      s += '<circle cx="' + n1(a.x) + '" cy="' + n1(a.y) + '" r="9" fill="' + (marks[i].color || "#f6f1e6") + '" stroke="#12161f" stroke-width="3"/>';
      if (marks[i].label) placed.push({ x: a.x, y: a.y, pos: marks[i].pos, label: String(marks[i].label) });
    }
    placed.sort(function (a, b) { return a.pos - b.pos; });
    var lane = 0, prev = -999;
    for (i = 0; i < placed.length; i++) {
      if (placed[i].pos - prev < 14) lane = (lane + 1) % 3;
      else lane = 0;
      prev = placed[i].pos;
      var ly = placed[i].y - 16 - lane * 16;
      var anchor = placed[i].pos < 8 ? "start" : placed[i].pos > 92 ? "end" : "middle";
      var lx = placed[i].pos < 8 ? Math.max(8, placed[i].x - 6) : placed[i].pos > 92 ? Math.min(W - 8, placed[i].x + 6) : placed[i].x;
      var lab = placed[i].label.length > 10 ? placed[i].label.slice(0, 9) + "..." : placed[i].label;
      s += '<text x="' + n1(lx) + '" y="' + n1(ly) + '" text-anchor="' + anchor + '" font-size="15" font-weight="800" font-family="sans-serif" fill="#f6f1e6" stroke="#12161f" stroke-width="3" paint-order="stroke">' + lab.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</text>";
    }
    var needles = o.needles || [];
    var n, ncol, ntip, nmid;
    for (n = 0; n < needles.length; n++) {
      if (typeof needles[n].pos !== "number") continue;
      ncol = needles[n].color || "#f6f1e6";
      ntip = pt(cx, cy, Ri - 8, needles[n].pos);
      s += '<line x1="' + n1(cx) + '" y1="' + n1(cy) + '" x2="' + n1(ntip.x) + '" y2="' + n1(ntip.y) + '" stroke="#12161f" stroke-width="8" stroke-linecap="round"/>';
      s += '<line x1="' + n1(cx) + '" y1="' + n1(cy) + '" x2="' + n1(ntip.x) + '" y2="' + n1(ntip.y) + '" stroke="' + ncol + '" stroke-width="4.5" stroke-linecap="round"/>';
    }
    if (typeof o.needle === "number") {
      var tip = pt(cx, cy, Ri - 4, o.needle);
      var mid = pt(cx, cy, (Ri - 4) * 0.55, o.needle);
      s += '<line x1="' + n1(cx) + '" y1="' + n1(cy) + '" x2="' + n1(tip.x) + '" y2="' + n1(tip.y) + '" stroke="#1a1408" stroke-width="14" stroke-linecap="round"/>';
      s += '<line x1="' + n1(cx) + '" y1="' + n1(cy) + '" x2="' + n1(tip.x) + '" y2="' + n1(tip.y) + '" stroke="#f0b429" stroke-width="8" stroke-linecap="round"/>';
      s += '<circle cx="' + n1(mid.x) + '" cy="' + n1(mid.y) + '" r="5" fill="#fff6d0"/>';
      s += '<circle cx="' + n1(tip.x) + '" cy="' + n1(tip.y) + '" r="13" fill="#f6f1e6" stroke="#1a1408" stroke-width="3"/>';
      s += '<circle cx="' + n1(tip.x - 3) + '" cy="' + n1(tip.y - 3) + '" r="4" fill="#fff" opacity="0.85"/>';
    }
    s += '<circle cx="' + n1(cx) + '" cy="' + n1(cy) + '" r="16" fill="#1a1408"/>';
    s += '<circle cx="' + n1(cx) + '" cy="' + n1(cy) + '" r="11" fill="#f0b429"/>';
    s += '<circle cx="' + n1(cx - 3) + '" cy="' + n1(cy - 3) + '" r="3.5" fill="#fff6d0"/>';
    var label = typeof o.needle === "number" ? String(Math.round(clampPos(o.needle))) : "50";
    return '<svg class="di-svg" viewBox="0 0 ' + W + " " + H + '" role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + label + '" aria-label="Dial">' +
      "<defs><linearGradient id=\"di-track\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"0\">" +
      '<stop offset="0" stop-color="#3ecfb8"/><stop offset="0.5" stop-color="#f0b429"/><stop offset="1" stop-color="#ff7a59"/>' +
      "</linearGradient></defs>" + s + "</svg>";
  }

  root.DialInEngine = {
    AVATARS: AVATARS,
    BANDS: BANDS,
    ROUNDS: ROUNDS,
    CLUE_MAX: CLUE_MAX,
    clamp: clamp,
    wrap: wrap,
    clampPos: clampPos,
    wrapDeg: wrapDeg,
    posFromDeg: posFromDeg,
    degFromPos: degFromPos,
    score: score,
    wedge: wedge,
    giverFor: giverFor,
    nextGiver: nextGiver,
    cleanCfg: cleanCfg,
    guesserKeys: guesserKeys,
    canLock: canLock,
    allLocked: allLocked,
    begin: begin,
    act: act,
    reveal: reveal,
    publish: publish,
    stash: stash,
    open: open,
    tick: tick,
    ranked: ranked,
    rankedTeams: rankedTeams,
    cleanClue: cleanClue,
    dialSvg: dialSvg,
    pt: pt
  };
})(typeof window !== "undefined" ? window : global);
