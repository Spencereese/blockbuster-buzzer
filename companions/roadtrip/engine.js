/* Road Trip rules. ES5, shared by the car screen and the phones.
   State is a JSON string at rooms/{code}/close/g/s, on a room whose game
   stays "close" so the existing database rules can hold it.
   Phases are "ask" and "show" on purpose: Close Enough's own engine only
   advances intro, tell, guess, reveal, and board, so a Close Enough
   client that sees this room does not rewrite it.
   Any connected phone or the TV runs tick() in a transaction, so a
   dropped signal resumes from the same blob. */
(function (root) {
  "use strict";
  var ASK_MS = 28000;
  var SHOW_MS = 5000;
  var ROUNDS = 8;

  function pack() {
    var list = root.ROAD_PACK;
    return list && list.length ? list : [];
  }
  function familyOk(item) {
    var h = root.GnHouse;
    if (!h || !h.allow) return true;
    return h.allow("road", item && item.q, item);
  }
  function askMs() {
    var h = root.GnHouse;
    return h && h.scaleMs ? h.scaleMs(ASK_MS) : ASK_MS;
  }
  function parse(g) {
    if (!g || typeof g.s !== "string" || !g.s) return null;
    try { return JSON.parse(g.s); } catch (e) { return null; }
  }
  function clone(list) {
    var out = [], i;
    for (i = 0; i < list.length; i++) out.push(list[i]);
    return out;
  }
  function shuffle(list, rnd) {
    var a = clone(list), i, j, t;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(rnd() * (i + 1));
      t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }
  function itemAt(S) {
    var items = pack();
    if (!S || !S.ord || !items.length) return null;
    var qi = S.ord[S.n - 1];
    if (typeof qi !== "number") return null;
    return items[qi] || null;
  }
  function choicesOf(item, rnd) {
    var raw = [item.a, item.w[0], item.w[1], item.w[2]];
    var order = shuffle([0, 1, 2, 3], rnd);
    var ch = [], ci = 0, i;
    for (i = 0; i < 4; i++) {
      ch.push(raw[order[i]]);
      if (order[i] === 0) ci = i;
    }
    return { ch: ch, ci: ci, qt: item.q };
  }
  function answered(ins, id, order) {
    var n = 0, i, row;
    ins = ins || {};
    for (i = 0; i < order.length; i++) {
      row = ins[order[i]];
      if (row && row.q === id && typeof row.v === "number") n++;
    }
    return n;
  }
  function scoreStep(S, ins) {
    var sc = {}, k, uid, row, ok, res = [];
    for (k in (S.sc || {})) if (Object.prototype.hasOwnProperty.call(S.sc, k)) sc[k] = S.sc[k];
    ins = ins || {};
    for (uid in ins) if (Object.prototype.hasOwnProperty.call(ins, uid)) {
      row = ins[uid];
      if (!row || row.q !== S.id || typeof row.v !== "number") continue;
      ok = row.v === S.ci;
      if (ok) sc[uid] = (sc[uid] || 0) + 100;
      res.push({ u: uid, v: row.v, ok: ok ? 1 : 0 });
    }
    return { sc: sc, res: res };
  }
  function bump(S, k) {
    S.e = { id: ((S.e && S.e.id) || 0) + 1, k: k };
  }
  function write(g, S, stage) {
    return {
      changed: true,
      g: { stage: stage, s: JSON.stringify(S), a: (typeof g.a === "number" ? g.a : 0) + 1 }
    };
  }
  function stepDue(g, now, opts) {
    opts = opts || {};
    var S = parse(g);
    if (!g || !S || S.kind !== "road") return false;
    if ((g.stage || "lobby") !== "play") return false;
    var order = opts.order || [];
    if (S.ph === "ask") {
      if (S.dl && now >= S.dl) return true;
      if (order.length && answered(opts.ins, S.id, order) >= order.length) return true;
      return false;
    }
    if (S.ph === "show") return !!(S.nx && now >= S.nx);
    return false;
  }
  function openAsk(S, now, rnd) {
    var item = itemAt(S);
    var built;
    if (!item) return false;
    built = choicesOf(item, rnd);
    S.ph = "ask";
    S.qt = built.qt;
    S.ch = built.ch;
    S.ci = built.ci;
    S.res = null;
    S.dl = now + askMs();
    S.nx = 0;
    bump(S, "ask");
    return true;
  }
  function tick(g, now, opts) {
    opts = opts || {};
    if (!g) return { changed: false, g: g };
    var rnd = opts.rng || Math.random;
    var S = parse(g);
    var stage = g.stage || "lobby";
    var items, ord, i, scored;
    if (!S || S.kind !== "road") return { changed: false, g: g };
    if ((stage === "lobby" || stage === "over") && opts.adv) {
      items = pack();
      if (!items.length) return { changed: false, g: g };
      ord = [];
      for (i = 0; i < items.length; i++) if (familyOk(items[i])) ord.push(i);
      if (!ord.length) for (i = 0; i < items.length; i++) ord.push(i);
      ord = shuffle(ord, rnd);
      if (ord.length > ROUNDS) ord.length = ROUNDS;
      S = { kind: "road", v: 1, ph: "ask", n: 1, rounds: ord.length, id: 1, ord: ord, sc: {} };
      if (!openAsk(S, now, rnd)) return { changed: false, g: g };
      S.e = { id: 1, k: "ask" };
      return write(g, S, "play");
    }
    if (stage !== "play") return { changed: false, g: g };
    if (!stepDue(g, now, opts)) return { changed: false, g: g };
    if (S.ph === "ask") {
      scored = scoreStep(S, opts.ins);
      S.ph = "show";
      S.sc = scored.sc;
      S.res = scored.res;
      S.dl = 0;
      S.nx = now + SHOW_MS;
      bump(S, "show");
      return write(g, S, "play");
    }
    if (S.ph === "show") {
      if (S.n >= S.rounds) {
        S.ph = "over";
        S.nx = 0;
        bump(S, "over");
        return write(g, S, "over");
      }
      S.n += 1;
      S.id += 1;
      if (!openAsk(S, now, rnd)) return { changed: false, g: g };
      return write(g, S, "play");
    }
    return { changed: false, g: g };
  }
  function speakLine(S) {
    var letters = ["A", "B", "C", "D"];
    var bits = [], i;
    if (!S || !S.qt) return "";
    bits.push("Question " + S.n + ". " + S.qt);
    for (i = 0; i < (S.ch || []).length && i < 4; i++) bits.push(letters[i] + ". " + S.ch[i]);
    return bits.join(" ").replace(/([.!?])\./g, "$1");
  }

  root.RoadEngine = {
    ASK_MS: ASK_MS,
    SHOW_MS: SHOW_MS,
    parse: parse,
    stepDue: stepDue,
    tick: tick,
    speakLine: speakLine
  };
})(typeof window !== "undefined" ? window : this);
