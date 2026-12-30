/* Bet the Board rules engine. Strict ES5 for TV browsers.
   Public snapshot lives at rooms/{code}/wagers/s.
   Guesses: rooms/{code}/wagers/gss/{uid}
   Bets:    rooms/{code}/wagers/bet/{uid} */
(function (root) {
  "use strict";

  var AVATARS = [
    "#f5c518", "#38d39f", "#ff6b6b", "#5ca8ff",
    "#c084fc", "#fb923c", "#2dd4bf", "#f472b6",
    "#a3e635", "#fbbf24"
  ];
  var CHIP = 100;
  var BONUS = 300;
  var MAX_GUESS = 1e12;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function parseGuess(raw) {
    var s, n;
    if (raw == null || raw === "") return null;
    if (typeof raw === "number") {
      if (!isFinite(raw) || raw < 0 || raw > MAX_GUESS) return null;
      return raw;
    }
    s = String(raw).replace(/,/g, "").replace(/^\s+|\s+$/g, "");
    if (!s) return null;
    if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
    n = parseFloat(s);
    if (!isFinite(n) || n < 0 || n > MAX_GUESS) return null;
    return n;
  }

  function formatNum(n) {
    var s, neg, intp, frac, out;
    if (n == null || !isFinite(n)) return "";
    s = String(n);
    if (s.indexOf("e") !== -1 || s.indexOf("E") !== -1) s = n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
    neg = n < 0;
    if (neg) s = s.slice(1);
    intp = s;
    frac = "";
    if (s.indexOf(".") !== -1) {
      intp = s.split(".")[0];
      frac = s.split(".")[1] || "";
    }
    out = "";
    while (intp.length > 3) {
      out = "," + intp.slice(-3) + out;
      intp = intp.slice(0, -3);
    }
    out = intp + out;
    if (frac) out += "." + frac;
    return (neg ? "-" : "") + out;
  }

  function normCfg(cfg) {
    cfg = cfg || {};
    var rounds = cfg.rounds === 5 || cfg.rounds === 9 ? cfg.rounds : 7;
    var t = cfg.t === 30 || cfg.t === 60 ? cfg.t : 45;
    return {
      rounds: rounds,
      t: t,
      dd: cfg.dd === 0 || cfg.dd === false ? 0 : 1,
      bonus: cfg.bonus === 0 || cfg.bonus === false ? 0 : 1
    };
  }

  function uidList(map) {
    var ids = [];
    var k;
    for (k in map) {
      if (map.hasOwnProperty(k)) ids.push(k);
    }
    ids.sort();
    return ids;
  }

  function buildSlots(guesses) {
    var uniq = [];
    var byVal = {};
    var ids = uidList(guesses || {});
    var i, uid, val, key, slot, n, centers, dist, odds, slots;
    for (i = 0; i < ids.length; i++) {
      uid = ids[i];
      val = parseGuess(guesses[uid]);
      if (val == null) continue;
      key = String(val);
      if (!byVal[key]) {
        byVal[key] = { val: val, uids: [] };
        uniq.push(byVal[key]);
      }
      byVal[key].uids.push(uid);
    }
    uniq.sort(function (a, b) { return a.val - b.val; });
    n = uniq.length;
    slots = [{ id: "sta", kind: "sta", val: null, uids: [], odds: 6, label: "Smaller than all" }];
    if (!n) return slots;
    if (n % 2 === 1) centers = [(n - 1) / 2];
    else centers = [n / 2 - 1, n / 2];
    for (i = 0; i < n; i++) {
      dist = Math.abs(i - centers[0]);
      if (centers.length > 1) dist = Math.min(dist, Math.abs(i - centers[1]));
      odds = clamp(2 + dist, 2, 5);
      slot = {
        id: "g" + i,
        kind: "guess",
        val: uniq[i].val,
        uids: uniq[i].uids.slice(),
        odds: odds,
        label: formatNum(uniq[i].val)
      };
      slots.push(slot);
    }
    return slots;
  }

  function winningSlotId(slots, answer) {
    var best = null;
    var i, s;
    answer = parseGuess(answer);
    if (answer == null) return "sta";
    for (i = 0; i < (slots || []).length; i++) {
      s = slots[i];
      if (s.kind !== "guess") continue;
      if (s.val <= answer && (best == null || s.val > best.val)) best = s;
    }
    return best ? best.id : "sta";
  }

  function slotById(slots, id) {
    var i;
    for (i = 0; i < (slots || []).length; i++) {
      if (slots[i].id === id) return slots[i];
    }
    return null;
  }

  function createGame(playersMap, questions, cfg, rng) {
    cfg = normCfg(cfg);
    var ids = [];
    var k, i, uid, src, qs, pick, bag;
    for (k in playersMap) {
      if (playersMap.hasOwnProperty(k) && playersMap[k] && playersMap[k].name) ids.push(k);
    }
    ids.sort();
    var players = {};
    for (i = 0; i < ids.length; i++) {
      uid = ids[i];
      src = playersMap[uid];
      players[uid] = {
        uid: uid,
        name: String(src.name).slice(0, 16),
        color: AVATARS[i % AVATARS.length],
        bank: 0,
        lastGain: 0
      };
    }
    qs = (questions || []).slice();
    bag = [];
    rng = typeof rng === "function" ? rng : Math.random;
    while (qs.length && bag.length < cfg.rounds) {
      pick = Math.floor(rng() * qs.length);
      bag.push(qs.splice(pick, 1)[0]);
    }
    while (bag.length < cfg.rounds && questions && questions.length) {
      bag.push(questions[bag.length % questions.length]);
    }
    return {
      v: 1,
      stage: "play",
      phase: "intro",
      round: 1,
      rounds: cfg.rounds,
      cfg: cfg,
      order: ids,
      players: players,
      qs: bag,
      q: bag[0] || { q: "", a: 0, unit: "", note: "" },
      guesses: {},
      bets: {},
      slots: [],
      winId: "",
      bonusUids: [],
      final: cfg.rounds === 1,
      results: null
    };
  }

  function beginGuess(state) {
    state.phase = "guess";
    state.guesses = {};
    state.bets = {};
    state.slots = [];
    state.winId = "";
    state.bonusUids = [];
    state.results = null;
    state.q = state.qs[state.round - 1] || state.q;
    state.final = state.round === state.rounds;
    return state;
  }

  function lockGuess(state, uid, raw) {
    var n = parseGuess(raw);
    if (!state || state.phase !== "guess") return false;
    if (!state.players[uid] || n == null) return false;
    state.guesses[uid] = n;
    return true;
  }

  function allGuessed(state) {
    var i;
    if (!state || !state.order.length) return false;
    for (i = 0; i < state.order.length; i++) {
      if (state.guesses[state.order[i]] == null) return false;
    }
    return true;
  }

  function openBoard(state) {
    var i, uid;
    for (i = 0; i < state.order.length; i++) {
      uid = state.order[i];
      if (state.guesses[uid] == null) state.guesses[uid] = 0;
    }
    state.slots = buildSlots(state.guesses);
    state.phase = "bet";
    state.bets = {};
    return state;
  }

  function canDouble(state) {
    return !!(state && state.final && state.cfg && state.cfg.dd);
  }

  function lockBet(state, uid, rec) {
    var p, extra, s0, s1;
    if (!state || state.phase !== "bet" || !state.players[uid] || !rec) return false;
    s0 = rec.s0;
    s1 = rec.s1;
    if (!slotById(state.slots, s0) || !slotById(state.slots, s1)) return false;
    extra = 0;
    p = state.players[uid];
    if (canDouble(state)) {
      extra = Math.floor(Number(rec.extra) || 0);
      if (extra < 0) extra = 0;
      if (extra > p.bank + (state.bets[uid] ? state.bets[uid].extra : 0)) {
        extra = p.bank + (state.bets[uid] ? state.bets[uid].extra : 0);
      }
    }
    if (state.bets[uid] && state.bets[uid].extra) p.bank += state.bets[uid].extra;
    p.bank -= extra;
    state.bets[uid] = { s0: s0, s1: s1, extra: extra };
    return true;
  }

  function allBet(state) {
    var i;
    if (!state || !state.order.length) return false;
    for (i = 0; i < state.order.length; i++) {
      if (!state.bets[state.order[i]]) return false;
    }
    return true;
  }

  function fillMissingBets(state) {
    var i, uid, fallback;
    fallback = state.slots && state.slots.length > 1 ? state.slots[1].id : "sta";
    for (i = 0; i < state.order.length; i++) {
      uid = state.order[i];
      if (!state.bets[uid]) state.bets[uid] = { s0: fallback, s1: fallback, extra: 0 };
    }
  }

  function reveal(state) {
    var winId, win, i, uid, p, bet, gain, odds, authors, chips, pay;
    fillMissingBets(state);
    winId = winningSlotId(state.slots, state.q.a);
    win = slotById(state.slots, winId);
    odds = win ? win.odds : 6;
    authors = win && win.kind === "guess" ? win.uids.slice() : [];
    state.winId = winId;
    state.bonusUids = [];
    state.results = { winId: winId, odds: odds, rows: [] };
    for (i = 0; i < state.order.length; i++) {
      uid = state.order[i];
      p = state.players[uid];
      bet = state.bets[uid] || { s0: "", s1: "", extra: 0 };
      gain = 0;
      chips = 0;
      if (bet.s0 === winId) chips += 1;
      if (bet.s1 === winId) chips += 1;
      pay = chips * CHIP * odds;
      gain += pay;
      if (bet.extra > 0 && (bet.s0 === winId || bet.s1 === winId)) {
        /* Extra is split evenly across the two chosen slots. A stacked
           double-down puts the whole extra on the one slot. */
        if (bet.s0 === bet.s1) {
          if (bet.s0 === winId) gain += bet.extra + bet.extra * odds;
        } else {
          if (bet.s0 === winId) gain += (bet.extra / 2) + (bet.extra / 2) * odds;
          if (bet.s1 === winId) gain += (bet.extra / 2) + (bet.extra / 2) * odds;
        }
      } else if (bet.extra > 0 && bet.s0 !== winId && bet.s1 !== winId) {
        /* already deducted at lock */
      } else if (bet.extra > 0) {
        /* split miss already handled by the half branches above */
      }
      if (state.cfg.bonus && authors.indexOf(uid) !== -1) {
        gain += BONUS;
        state.bonusUids.push(uid);
      }
      p.bank += gain;
      p.lastGain = gain;
      state.results.rows.push({ uid: uid, gain: gain, chips: chips, extra: bet.extra });
    }
    state.phase = "reveal";
    return state;
  }

  function nextRound(state) {
    if (!state) return state;
    if (state.round >= state.rounds) {
      state.stage = "over";
      state.phase = "over";
      return state;
    }
    state.round += 1;
    state.final = state.round === state.rounds;
    beginGuess(state);
    return state;
  }

  function standings(state) {
    var list = [];
    var i, uid, p, rank, prev;
    for (i = 0; i < state.order.length; i++) {
      uid = state.order[i];
      p = state.players[uid];
      list.push({ uid: uid, name: p.name, color: p.color, bank: p.bank });
    }
    list.sort(function (a, b) {
      if (b.bank !== a.bank) return b.bank - a.bank;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
    rank = 1;
    prev = null;
    for (i = 0; i < list.length; i++) {
      if (prev != null && list[i].bank < prev) rank = i + 1;
      list[i].rank = rank;
      list[i].tied = false;
      prev = list[i].bank;
    }
    for (i = 0; i < list.length; i++) {
      if (i > 0 && list[i].bank === list[i - 1].bank) {
        list[i].tied = true;
        list[i - 1].tied = true;
      }
    }
    return list;
  }

  function publicSnapshot(state, deadline, timerSec) {
    var players = {};
    var i, uid, p;
    for (i = 0; i < state.order.length; i++) {
      uid = state.order[i];
      p = state.players[uid];
      players[uid] = {
        uid: p.uid,
        name: p.name,
        color: p.color,
        bank: p.bank,
        lastGain: p.lastGain
      };
    }
    return {
      v: state.v,
      stage: state.stage,
      phase: state.phase,
      round: state.round,
      rounds: state.rounds,
      cfg: state.cfg,
      order: state.order,
      players: players,
      q: state.phase === "guess" || state.phase === "intro"
        ? { q: state.q.q, unit: state.q.unit || "" }
        : { q: state.q.q, unit: state.q.unit || "", a: state.q.a, note: state.q.note || "" },
      slots: state.slots,
      winId: state.winId,
      bonusUids: state.bonusUids,
      final: state.final,
      results: state.results,
      standings: state.stage === "over" ? standings(state) : [],
      deadline: deadline || 0,
      timerSec: timerSec || 0,
      lockedGuess: uidList(state.guesses),
      lockedBet: uidList(state.bets),
      bets: state.phase === "bet" || state.phase === "reveal" || state.stage === "over" ? state.bets : {}
    };
  }

  var api = {
    AVATARS: AVATARS,
    CHIP: CHIP,
    BONUS: BONUS,
    parseGuess: parseGuess,
    formatNum: formatNum,
    normCfg: normCfg,
    buildSlots: buildSlots,
    winningSlotId: winningSlotId,
    slotById: slotById,
    createGame: createGame,
    beginGuess: beginGuess,
    lockGuess: lockGuess,
    allGuessed: allGuessed,
    openBoard: openBoard,
    canDouble: canDouble,
    lockBet: lockBet,
    allBet: allBet,
    reveal: reveal,
    nextRound: nextRound,
    standings: standings,
    publicSnapshot: publicSnapshot
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.WagersEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
