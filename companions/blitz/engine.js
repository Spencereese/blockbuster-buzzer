/* Letter Blitz engine: letters, categories, answer normalization, scoring,
   challenge votes, shared-rank standings and awards, plus inline SVG art.
   Strict ES5 (Chromium 56+ / TV browsers) + CommonJS export for Node tests.
   Zero emoji. Original drawn art only. */
(function (root) {
  "use strict";

  var ROUNDS = 3;
  var CATS_PER_ROUND = 5;
  var LETTERS = "ABCDEFGHIJKLMNOPRSTW".split("");
  var HEAVY = "SCPBTMRADFGH LW".replace(/ /g, "").split("");
  var FILLER = { a: 1, an: 1, the: 1, of: 1, and: 1, "in": 1, on: 1, to: 1, "for": 1, "with": 1, at: 1, by: 1 };

  var CATEGORIES = [
    "Excuses for being late",
    "Things in a junk drawer",
    "Bad first-date topics",
    "Things you yell at traffic",
    "Snacks you eat straight from the box",
    "Worst superpower",
    "Things at a garage sale",
    "Movie villains",
    "Things that smell terrible",
    "Pizza toppings",
    "Things you hide from guests",
    "Reasons to call in sick",
    "Things found under a couch cushion",
    "Bad names for a pet goldfish",
    "Things you do when nobody is watching",
    "Jobs you would quit on day one",
    "Things that are hard to wrap as a gift",
    "Foods that taste better cold",
    "Reasons your dog is guilty",
    "Things in a grandma's purse",
    "Ways to get out of a boring party",
    "Things you should not say to a barber",
    "Cartoon characters",
    "Things that belong in a haunted house",
    "Breakfast foods",
    "Things you lose at the beach",
    "Reasons to leave a group chat",
    "Things a robot would be bad at",
    "Famous landmarks",
    "Things you bring to a potluck",
    "Bad slogans for a dentist",
    "Things that squeak",
    "Animals you would not want as a roommate",
    "Things in a school locker",
    "Excuses for not doing homework",
    "Things you find in a hotel room",
    "Board games",
    "Things that are funnier at 2 AM",
    "Things you would put on a warning label",
    "Ice cream flavors",
    "Things people collect",
    "Reasons a cat is ignoring you",
    "Things that get stuck in your teeth",
    "Sports",
    "Things you say when you stub your toe",
    "Bad things to hear from your pilot",
    "Things in a magician's hat",
    "Vegetables",
    "Things you do on a long road trip",
    "Things that are overrated",
    "Things you would never eat on a dare",
    "Kitchen gadgets",
    "Things a pirate keeps on the ship",
    "Things that bounce",
    "Reasons to move to a new town",
    "Things you forget at the grocery store",
    "Musical instruments",
    "Things that glow in the dark",
    "Bad gifts for your boss",
    "Things in a camping backpack",
    "Things you should not microwave",
    "Things that are heavier than they look",
    "Things you hear at a family reunion",
    "Things with wheels",
    "Things you would bring to a desert island",
    "Things that make a loud noise",
    "Things in a doctor's waiting room",
    "Things you do when the power goes out",
    "Things that come in pairs",
    "Things you find at the bottom of a pool",
    "Things a villain keeps in a lair",
    "Things that are sticky",
    "Things you order at a diner",
    "Things that live in the ocean",
    "Things you wear on your head",
    "Things that melt",
    "Things in a toy box",
    "Things you shout at a sports game",
    "Things that are hard to open",
    "Things you keep in a wallet",
    "Things that spin",
    "Things you see at a county fair",
    "Things people do in an elevator",
    "Things that belong in a time capsule",
    "Things you use once and toss",
    "Things a snowman would complain about",
    "Things that are better with cheese"
  ];

  function rngOrDefault(rng) {
    return typeof rng === "function" ? rng : Math.random;
  }

  function shuffle(list, rng) {
    var out = list.slice();
    var i, j, t;
    rng = rngOrDefault(rng);
    for (i = out.length - 1; i > 0; i--) {
      j = Math.floor(rng() * (i + 1));
      t = out[i];
      out[i] = out[j];
      out[j] = t;
    }
    return out;
  }

  function letterWeight(letter) {
    return HEAVY.indexOf(letter) !== -1 ? 3 : 1;
  }

  /* Weighted letter draw that never repeats a letter already used this game. */
  function drawLetter(used, rng) {
    var pool = [];
    var total = 0;
    var i, pick;
    rng = rngOrDefault(rng);
    used = used || [];
    for (i = 0; i < LETTERS.length; i++) {
      if (used.indexOf(LETTERS[i]) === -1) {
        pool.push(LETTERS[i]);
        total += letterWeight(LETTERS[i]);
      }
    }
    if (!pool.length) return "";
    pick = rng() * total;
    for (i = 0; i < pool.length; i++) {
      pick -= letterWeight(pool[i]);
      if (pick < 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  /* 5 categories never used earlier in this game. */
  function drawCategories(used, rng, count) {
    var pool = [];
    var i;
    used = used || [];
    count = count || CATS_PER_ROUND;
    for (i = 0; i < CATEGORIES.length; i++) {
      if (used.indexOf(CATEGORIES[i]) === -1) pool.push(CATEGORIES[i]);
    }
    return shuffle(pool, rng).slice(0, count);
  }

  function cleanText(s) {
    s = String(s == null ? "" : s).toLowerCase();
    s = s.replace(/[\u2018\u2019'`]/g, "");
    s = s.replace(/[^a-z0-9]+/g, " ");
    return s.replace(/^\s+|\s+$/g, "").replace(/\s+/g, " ");
  }

  function stripArticle(s) {
    return s.replace(/^(a|an|the)\s+/, "");
  }

  function singular(word) {
    if (word.length > 3 && word.charAt(word.length - 1) === "s" && word.charAt(word.length - 2) !== "s") {
      if (word.length > 4 && word.slice(-3) === "ies") return word.slice(0, -3) + "y";
      return word.slice(0, -1);
    }
    return word;
  }

  /* Trim, lowercase, strip punctuation, drop a leading article, and
     singularize the last word so "The Tacos!" and "taco" match. */
  function normalize(answer) {
    var s = stripArticle(cleanText(answer));
    var words;
    if (!s) return "";
    words = s.split(" ");
    words[words.length - 1] = singular(words[words.length - 1]);
    return words.join(" ");
  }

  function startsWithLetter(answer, letter) {
    var s = stripArticle(cleanText(answer));
    if (!s) return false;
    return s.charAt(0).toUpperCase() === String(letter || "").toUpperCase();
  }

  function isAlliteration(answer, letter) {
    var words = stripArticle(cleanText(answer)).split(" ");
    var L = String(letter || "").toLowerCase();
    var hits = 0;
    var i;
    for (i = 0; i < words.length; i++) {
      if (!words[i] || FILLER[words[i]]) continue;
      if (words[i].charAt(0) === L) hits += 1;
    }
    return hits >= 2;
  }

  function playerIds(players) {
    var ids = [];
    var k;
    for (k in players) {
      if (players.hasOwnProperty(k) && players[k] && players[k].name) ids.push(k);
    }
    ids.sort(function (a, b) {
      var na = String(players[a].name).toLowerCase();
      var nb = String(players[b].name).toLowerCase();
      if (na < nb) return -1;
      if (na > nb) return 1;
      return a < b ? -1 : (a > b ? 1 : 0);
    });
    return ids;
  }

  function normCfg(cfg) {
    cfg = cfg || {};
    var rounds = cfg.r === 2 || cfg.r === 5 ? cfg.r : 3;
    var write = cfg.w === 45 || cfg.w === 90 ? cfg.w : 60;
    return {
      r: rounds,
      w: write,
      ch: cfg.ch === 0 || cfg.ch === false ? 0 : 1,
      al: cfg.al === 0 || cfg.al === false ? 0 : 1
    };
  }

  function createGame(players, rng, cfg) {
    cfg = normCfg(typeof rng === "object" && rng && typeof rng !== "function" && !cfg ? rng : cfg);
    if (typeof rng === "object") rng = null;
    var state = {
      v: 1,
      stage: "play",
      phase: "roll",
      round: 1,
      rounds: cfg.r,
      cfg: cfg,
      letter: "",
      cats: [],
      usedLetters: [],
      usedCats: [],
      players: {},
      answers: {},
      results: [],
      cat: 0,
      vote: null,
      voteSeq: 0,
      roundScores: [],
      history: []
    };
    var ids = playerIds(players || {});
    var i;
    for (i = 0; i < ids.length; i++) {
      state.players[ids[i]] = { name: String(players[ids[i]].name).slice(0, 16), score: 0 };
    }
    startRound(state, rng);
    return state;
  }

  function startRound(state, rng) {
    var letter = drawLetter(state.usedLetters, rng);
    var cats = drawCategories(state.usedCats, rng, CATS_PER_ROUND);
    state.letter = letter;
    state.usedLetters.push(letter);
    state.cats = cats;
    state.usedCats = state.usedCats.concat(cats);
    state.phase = "roll";
    state.answers = {};
    state.results = [];
    state.cat = 0;
    state.vote = null;
    state.roundScores = [];
    return state;
  }

  /* answers: { uid: [a0, a1, a2, a3, a4] } snapshotted when writing ends. */
  function setAnswers(state, answers) {
    var ids = playerIds(state.players);
    var i, j, row;
    state.answers = {};
    for (i = 0; i < ids.length; i++) {
      row = [];
      for (j = 0; j < CATS_PER_ROUND; j++) {
        row.push(answers && answers[ids[i]] && answers[ids[i]][j] != null ? String(answers[ids[i]][j]).slice(0, 40) : "");
      }
      state.answers[ids[i]] = row;
    }
    state.results = [];
    for (j = 0; j < CATS_PER_ROUND; j++) state.results.push(scoreCategory(state, j));
    state.phase = "reveal";
    state.cat = 0;
    return state;
  }

  function scoreCategory(state, catIdx) {
    var ids = playerIds(state.players);
    var rows = [];
    var counts = {};
    var i, uid, text, norm, row;
    for (i = 0; i < ids.length; i++) {
      uid = ids[i];
      text = state.answers[uid] ? String(state.answers[uid][catIdx] || "").replace(/^\s+|\s+$/g, "") : "";
      norm = normalize(text);
      row = { id: uid, name: state.players[uid].name, text: text, norm: norm, status: "", pts: 0, allit: false, by: "" };
      if (!norm) {
        row.status = "blank";
      } else if (!startsWithLetter(text, state.letter)) {
        row.status = "wrong";
      } else {
        row.status = "valid";
        counts[norm] = (counts[norm] || 0) + 1;
      }
      rows.push(row);
    }
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      if (row.status !== "valid") continue;
      if (counts[row.norm] >= 2) {
        row.status = "dupe";
        row.pts = 0;
      } else if ((!state.cfg || state.cfg.al !== 0) && isAlliteration(row.text, state.letter)) {
        row.status = "allit";
        row.allit = true;
        row.pts = 2;
      } else {
        row.status = "unique";
        row.pts = 1;
      }
    }
    return rows;
  }

  function canChallenge(state, targetId) {
    var rows = state.results[state.cat] || [];
    var i;
    if (state.cfg && state.cfg.ch === 0) return false;
    if (state.phase !== "reveal") return false;
    for (i = 0; i < rows.length; i++) {
      if (rows[i].id === targetId) return rows[i].status === "unique" || rows[i].status === "allit";
    }
    return false;
  }

  function openVote(state, targetId, byId) {
    if (!canChallenge(state, targetId)) return false;
    if (targetId === byId) return false;
    state.voteSeq += 1;
    state.vote = {
      id: "v" + state.round + "c" + state.cat + "n" + state.voteSeq,
      target: targetId,
      by: byId || "",
      votes: {},
      result: ""
    };
    state.phase = "vote";
    return true;
  }

  /* votes: { uid: "allow" | "reject" }. Majority REJECT votes the answer out;
     ties and majority ALLOW keep it. */
  function resolveVote(state, votes) {
    var v = state.vote;
    var allow = 0;
    var reject = 0;
    var rows = state.results[state.cat] || [];
    var k, i, row;
    if (!v || state.phase !== "vote") return null;
    votes = votes || {};
    for (k in votes) {
      if (!votes.hasOwnProperty(k)) continue;
      if (!state.players[k] || k === v.target) continue;
      if (votes[k] === "allow") { allow += 1; v.votes[k] = "allow"; }
      else if (votes[k] === "reject") { reject += 1; v.votes[k] = "reject"; }
    }
    v.allow = allow;
    v.reject = reject;
    v.result = reject > allow ? "rejected" : "allowed";
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      if (row.id !== v.target) continue;
      if (v.result === "rejected") {
        row.status = "votedout";
        row.pts = 0;
        row.by = v.by;
      } else {
        row.allowed = true;
      }
    }
    state.phase = "reveal";
    return { result: v.result, allow: allow, reject: reject, target: v.target };
  }

  function categoryPoints(state) {
    var totals = {};
    var ids = playerIds(state.players);
    var c, i, rows;
    for (i = 0; i < ids.length; i++) totals[ids[i]] = 0;
    for (c = 0; c < state.results.length; c++) {
      rows = state.results[c];
      for (i = 0; i < rows.length; i++) totals[rows[i].id] = (totals[rows[i].id] || 0) + rows[i].pts;
    }
    return totals;
  }

  /* Apply the round's points once and move to the round summary. */
  function finishRound(state) {
    var totals = categoryPoints(state);
    var ids = playerIds(state.players);
    var i;
    if (state.roundScores && state.roundScores.length) return state;
    state.roundScores = [];
    for (i = 0; i < ids.length; i++) {
      state.players[ids[i]].score += totals[ids[i]] || 0;
      state.roundScores.push({ id: ids[i], name: state.players[ids[i]].name, delta: totals[ids[i]] || 0, score: state.players[ids[i]].score });
    }
    state.history.push({ round: state.round, letter: state.letter, cats: state.cats.slice(), results: state.results });
    state.phase = "summary";
    state.vote = null;
    return state;
  }

  function standings(state) {
    var ids = playerIds(state.players);
    var rows = [];
    var i, rank;
    for (i = 0; i < ids.length; i++) {
      rows.push({ id: ids[i], name: state.players[ids[i]].name, score: state.players[ids[i]].score });
    }
    rows.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      var na = a.name.toLowerCase(), nb = b.name.toLowerCase();
      return na < nb ? -1 : (na > nb ? 1 : 0);
    });
    for (i = 0; i < rows.length; i++) {
      rank = i + 1;
      if (i > 0 && rows[i].score === rows[i - 1].score) rank = rows[i - 1].rank;
      rows[i].rank = rank;
    }
    for (i = 0; i < rows.length; i++) {
      rows[i].tied = (i > 0 && rows[i - 1].rank === rows[i].rank) || (i < rows.length - 1 && rows[i + 1].rank === rows[i].rank);
    }
    return rows;
  }

  function joinNames(names) {
    if (names.length <= 1) return names.join("");
    if (names.length === 2) return names[0] + " & " + names[1];
    return names.slice(0, -1).join(", ") + " & " + names[names.length - 1];
  }

  function winnerLine(rows) {
    var top = [];
    var i;
    if (!rows.length) return "";
    for (i = 0; i < rows.length; i++) {
      if (rows[i].rank === 1) top.push(rows[i].name);
    }
    if (top.length > 1) return "TIE! " + joinNames(top);
    return top[0] + " Wins";
  }

  function statCounts(state) {
    var stats = {};
    var ids = playerIds(state.players);
    var h, c, i, row;
    for (i = 0; i < ids.length; i++) stats[ids[i]] = { allit: 0, unique: 0, challenges: 0, votedOut: 0 };
    for (h = 0; h < state.history.length; h++) {
      for (c = 0; c < state.history[h].results.length; c++) {
        for (i = 0; i < state.history[h].results[c].length; i++) {
          row = state.history[h].results[c][i];
          if (!stats[row.id]) continue;
          if (row.status === "allit") { stats[row.id].allit += 1; stats[row.id].unique += 1; }
          else if (row.status === "unique" || (row.status === "votedout")) stats[row.id].unique += row.status === "unique" ? 1 : 0;
          if (row.status === "votedout") stats[row.id].votedOut += 1;
          if (row.by && stats[row.by] && row.status === "votedout") stats[row.by].challenges += 1;
        }
      }
    }
    return stats;
  }

  function bestBy(state, stats, key, extra) {
    var ids = playerIds(state.players);
    var best = 0;
    var names = [];
    var i, val;
    for (i = 0; i < ids.length; i++) {
      val = (stats[ids[i]][key] || 0) + (extra ? extra(ids[i]) : 0);
      if (val > best) { best = val; names = [state.players[ids[i]].name]; }
      else if (val === best && val > 0) names.push(state.players[ids[i]].name);
    }
    return best > 0 ? { names: names, val: best } : null;
  }

  function awards(state, locks) {
    var stats = statCounts(state);
    var out = [];
    var a;
    locks = locks || {};
    a = bestBy(state, stats, "allit");
    if (a) out.push({ title: "Alliteration Ace", text: joinNames(a.names) + " \u00b7 " + a.val + (a.val === 1 ? " alliteration" : " alliterations") });
    a = bestBy(state, stats, "unique");
    if (a) out.push({ title: "Unique Mind", text: joinNames(a.names) + " \u00b7 " + a.val + " unique " + (a.val === 1 ? "answer" : "answers") });
    a = bestBy(state, stats, "speed", function (id) { return locks[id] || 0; });
    if (a) out.push({ title: "Speed Demon", text: joinNames(a.names) + " \u00b7 locked in first " + a.val + (a.val === 1 ? " time" : " times") });
    a = bestBy(state, stats, "challenges");
    if (a) out.push({ title: "Crowd Critic", text: joinNames(a.names) + " \u00b7 " + a.val + " winning " + (a.val === 1 ? "challenge" : "challenges") });
    return out;
  }

  function finishGame(state, locks) {
    state.stage = "over";
    state.phase = "over";
    state.standings = standings(state);
    state.awards = awards(state, locks);
    state.winner = winnerLine(state.standings);
    return state;
  }

  /* ---------- Inline SVG art (original, no emoji) ---------- */
  function svgOpen(w, h, label) {
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + label + '" xmlns="http://www.w3.org/2000/svg">';
  }

  var svg = {
    drum: function (letter) {
      var L = String(letter || "?").toUpperCase();
      return svgOpen(200, 200, "Letter drum showing " + L) +
        '<circle cx="100" cy="100" r="94" fill="#1a2030" stroke="#f5b82e" stroke-width="8"/>' +
        '<circle cx="100" cy="100" r="74" fill="#0d111a" stroke="#3a4358" stroke-width="4"/>' +
        '<rect x="92" y="2" width="16" height="22" rx="4" fill="#ff5a5f"/>' +
        '<text x="100" y="136" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="104" fill="#f5b82e">' + L + '</text>' +
        '</svg>';
    },
    dial: function () {
      return svgOpen(64, 64, "Countdown dial") +
        '<circle cx="32" cy="34" r="26" fill="#0d111a" stroke="#f5b82e" stroke-width="5"/>' +
        '<rect x="26" y="2" width="12" height="8" rx="2" fill="#f5b82e"/>' +
        '<path d="M32 34V18" stroke="#ff5a5f" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M32 34l10 6" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>' +
        '</svg>';
    },
    dupe: function () {
      return svgOpen(64, 64, "Duplicate stamp") +
        '<rect x="6" y="18" width="52" height="28" rx="6" fill="#ff5a5f" transform="rotate(-12 32 32)"/>' +
        '<path d="M16 22l32 20M48 22L16 42" stroke="#0d111a" stroke-width="6" stroke-linecap="round"/>' +
        '</svg>';
    },
    star: function () {
      return svgOpen(64, 64, "Alliteration star") +
        '<path d="M32 4l8.4 17.6L60 24.2 45.8 37.6 49.4 57 32 47.6 14.6 57l3.6-19.4L4 24.2l19.6-2.6z" fill="#f5b82e" stroke="#fff1c2" stroke-width="3" stroke-linejoin="round"/>' +
        '</svg>';
    },
    gavel: function () {
      return svgOpen(64, 64, "Challenge gavel") +
        '<rect x="14" y="8" width="34" height="16" rx="4" fill="#f5b82e" transform="rotate(35 31 16)"/>' +
        '<path d="M34 30L54 54" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>' +
        '<rect x="6" y="52" width="30" height="7" rx="3" fill="#ff5a5f"/>' +
        '</svg>';
    },
    crown: function () {
      return svgOpen(80, 56, "Podium crown") +
        '<path d="M8 46L4 14l20 14L40 6l16 22 20-14-4 32z" fill="#f5b82e" stroke="#fff1c2" stroke-width="3" stroke-linejoin="round"/>' +
        '<rect x="8" y="46" width="64" height="7" rx="3" fill="#d99a12"/>' +
        '</svg>';
    }
  };

  var api = {
    ROUNDS: ROUNDS,
    CATS_PER_ROUND: CATS_PER_ROUND,
    LETTERS: LETTERS,
    CATEGORIES: CATEGORIES,
    letterWeight: letterWeight,
    drawLetter: drawLetter,
    drawCategories: drawCategories,
    normalize: normalize,
    startsWithLetter: startsWithLetter,
    isAlliteration: isAlliteration,
    playerIds: playerIds,
    normCfg: normCfg,
    createGame: createGame,
    startRound: startRound,
    setAnswers: setAnswers,
    scoreCategory: scoreCategory,
    canChallenge: canChallenge,
    openVote: openVote,
    resolveVote: resolveVote,
    categoryPoints: categoryPoints,
    finishRound: finishRound,
    standings: standings,
    winnerLine: winnerLine,
    awards: awards,
    finishGame: finishGame,
    joinNames: joinNames,
    svg: svg
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BlitzEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
