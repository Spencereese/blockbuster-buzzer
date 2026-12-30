/* Game Night Playlist Mode.
   Strict ES5 (Chromium 65 / Tizen / LG webOS / Fire TV / mobile Safari).
   Runs on tv-picker.html, companions/lobby/, and every TV/phone game page
   (loaded dynamically by gn-life.js, just like gn-back.js).

   State lives at rooms/{code}/playlist so TV reloads, phone reloads, and
   rejoins resume at the right place. Every state transition uses an
   idempotent transaction on rooms/{code}/playlist checking seq + phase so
   two clients acting at once cannot skip two games. */
(function (root) {
  "use strict";
  if (root.GnPlaylist) return;

  var INTRO_MS = 6000;
  var BETWEEN_MS = 15000;

  var LENGTHS = [
    { key: "1h", label: "1 Hour", targetMin: 60, sub: "About 4 to 5 games" },
    { key: "2h", label: "2 Hours", targetMin: 120, sub: "About 8 to 9 games" },
    { key: "evening", label: "Whole Evening", targetMin: 180, sub: "About 12+ games" }
  ];

  /* Included TV games with real duration estimates from default rounds/timers,
     player ranges from registry.js, type for back-to-back variety, opener /
     finisher suitability, and ONE short how-to-play line. */
  var CATALOG = [
    { id: "close", title: "Close Enough", min: 2, max: 10, estMin: 12, type: "estimate", opener: true, finisher: true, line: "Guess the number. Closest without going over wins." },
    { id: "quiz", title: "Quiz", min: 2, max: 8, estMin: 10, type: "trivia", opener: true, finisher: false, line: "Answer fast on your phone. Fastest right answer scores most." },
    { id: "likely", title: "Most Likely To", min: 2, max: 12, estMin: 8, type: "social", opener: true, finisher: false, line: "Vote for who fits best. Match the room to score." },
    { id: "dialin", title: "Dial In", min: 2, max: 10, estMin: 10, type: "social", opener: true, finisher: false, line: "Give a clue on the spectrum. Slide the dial close." },
    { id: "priorities", title: "Priorities", min: 3, max: 10, estMin: 10, type: "social", opener: true, finisher: false, line: "Rank five items and match the VIP's order." },
    { id: "blitz", title: "Letter Blitz", min: 2, max: 10, estMin: 10, type: "word", opener: true, finisher: false, line: "Write fast answers for the letter. Unique answers score." },
    { id: "ringout", title: "Ring Out", min: 2, max: 8, estMin: 8, type: "action", opener: true, finisher: false, line: "Dash and bump rivals out of the ring." },
    { id: "take5tv", title: "Take 5", min: 2, max: 10, estMin: 12, type: "strategy", opener: true, finisher: false, line: "Play a card each turn. Avoid taking the sixth card." },
    { id: "wheel", title: "Wheel of Misfortune", min: 2, max: 8, estMin: 15, type: "word", opener: false, finisher: true, line: "Spin, call letters, and solve the puzzle." },
    { id: "survey", title: "Survey Showdown", min: 2, max: 10, estMin: 15, type: "trivia", opener: false, finisher: true, line: "Buzz in, guess the top answers, and steal the bank." },
    { id: "fibhunt", title: "Fib Hunt", min: 2, max: 10, estMin: 12, type: "bluff", opener: false, finisher: true, line: "Write a fake answer, then spot the real one." },
    { id: "punchline", title: "Punchline", min: 3, max: 10, estMin: 12, type: "humor", opener: false, finisher: true, line: "Write the funniest line. The room votes for the winner." },
    { id: "doodle", title: "Doodle Relay", min: 3, max: 10, estMin: 14, type: "drawing", opener: false, finisher: true, line: "Write it, draw it, guess it, and watch it go sideways." },
    { id: "charades", title: "Charades", min: 2, max: 12, estMin: 12, type: "active", opener: false, finisher: true, line: "Act out the clue with no talking. Guess fast." },
    { id: "wagers", title: "Bet the Board", min: 3, max: 10, estMin: 14, type: "estimate", opener: false, finisher: true, line: "Guess the number, then bet on the closest answer." },
    { id: "mole", title: "The Mole", min: 3, max: 10, estMin: 12, type: "bluff", opener: false, finisher: true, line: "Give a clue for the secret word, or bluff as the Mole." },
    { id: "wtj", title: "Who's the Jew?", min: 4, max: 10, estMin: 12, type: "bluff", opener: false, finisher: true, line: "Blend in with the room, or spot who doesn't fit." },
    { id: "words", title: "Secret Words", min: 4, max: 8, estMin: 15, type: "word", opener: false, finisher: true, line: "Give one-word clues to find your team's words first." },
    { id: "pursuit", title: "Pursuit", min: 2, max: 8, estMin: 20, type: "trivia", opener: false, finisher: true, line: "Roll, move, and win wedges, then race to the center." },
    { id: "blockbuster", title: "Blockbuster", min: 2, max: 8, estMin: 18, type: "active", opener: false, finisher: true, line: "Buzz movie titles, then clue the cards you win." }
  ];

  var BY_ID = {};
  (function () {
    for (var i = 0; i < CATALOG.length; i++) BY_ID[CATALOG[i].id] = CATALOG[i];
  })();

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function lengthInfo(key) {
    for (var i = 0; i < LENGTHS.length; i++) if (LENGTHS[i].key === key) return LENGTHS[i];
    return LENGTHS[0];
  }

  function gameInfo(id) {
    return BY_ID[id] || null;
  }

  function parseItems(str) {
    if (!str || typeof str !== "string") return [];
    var parts = str.split(","), out = [], i, id;
    for (i = 0; i < parts.length; i++) {
      id = parts[i].replace(/[^a-z0-9]/g, "");
      if (id && BY_ID[id]) out.push(id);
    }
    return out;
  }

  function eligibleFor(playerCount) {
    var n = typeof playerCount === "number" && playerCount >= 2 ? Math.floor(playerCount) : 4;
    var out = [], i, g;
    for (i = 0; i < CATALOG.length; i++) {
      g = CATALOG[i];
      if (n >= g.min && n <= g.max) out.push(g);
    }
    return out;
  }

  function shuffled(arr, rng) {
    var out = arr.slice(), i, j, tmp;
    rng = rng || Math.random;
    for (i = out.length - 1; i > 0; i--) {
      j = Math.floor(rng() * (i + 1));
      tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function sumMin(ids) {
    var s = 0, i, g;
    for (i = 0; i < ids.length; i++) {
      g = BY_ID[ids[i]];
      if (g) s += g.estMin;
    }
    return s;
  }

  /* Build an ordered lineup:
     - Only games suited to playerCount
     - Quick easy opener first
     - Varied types back to back
     - Strong finisher last
     - No repeats until the entire eligible pool is exhausted */
  function buildLineup(playerCount, lengthKey, opts) {
    opts = opts || {};
    var rng = opts.rng || Math.random;
    var len = lengthInfo(lengthKey);
    var target = len.targetMin;
    var pool = eligibleFor(playerCount);
    if (!pool.length) pool = CATALOG.slice();

    var openers = [], finishers = [], i;
    for (i = 0; i < pool.length; i++) {
      if (pool[i].opener) openers.push(pool[i]);
      if (pool[i].finisher) finishers.push(pool[i]);
    }
    if (!openers.length) openers = pool.slice();
    if (!finishers.length) finishers = pool.slice();

    var picked = [];
    var used = {};
    var total = 0;

    function markUsed(g) {
      picked.push(g);
      used[g.id] = (used[g.id] || 0) + 1;
      total += g.estMin;
    }

    function unusedCount() {
      var c = 0, k;
      for (k = 0; k < pool.length; k++) if (!used[pool[k].id]) c++;
      return c;
    }

    function resetCycleIfExhausted() {
      if (unusedCount() === 0) used = {};
    }

    /* 1. Pick quick easy opener */
    var openCand = shuffled(openers, rng);
    markUsed(openCand[0]);

    /* 2. Reserve a strong finisher (distinct from opener if possible) */
    var finCand = shuffled(finishers, rng);
    var finisher = null;
    for (i = 0; i < finCand.length; i++) {
      if (!used[finCand[i].id]) { finisher = finCand[i]; break; }
    }
    if (!finisher) finisher = finCand[0];

    /* 3. Fill middle games until total + finisher.estMin is near target */
    var guard = 0;
    while (total + finisher.estMin < target - 4 && guard < 40) {
      guard++;
      resetCycleIfExhausted();
      var prevType = picked[picked.length - 1].type;
      var best = null;
      var cands = shuffled(pool, rng);
      var pass;
      /* Pass 0: unused, not reserved finisher, different type
         Pass 1: unused, not reserved finisher, any type
         Pass 2: unused, any game (including finisher if pool tiny), different type
         Pass 3: any game, different type */
      for (pass = 0; pass < 4 && !best; pass++) {
        for (i = 0; i < cands.length; i++) {
          var g = cands[i];
          var isFin = g.id === finisher.id && unusedCount() > 1;
          var isUsed = !!used[g.id];
          var samePrev = g.type === prevType;
          if (pass === 0 && !isUsed && !isFin && !samePrev) { best = g; break; }
          if (pass === 1 && !isUsed && !isFin) { best = g; break; }
          if (pass === 2 && !isUsed && !samePrev) { best = g; break; }
          if (pass === 3 && !samePrev) { best = g; break; }
        }
      }
      if (!best) best = cands[0];
      /* Stop before overshooting target badly if we already have >= 2 games before finisher */
      if (picked.length >= 2 && (total + best.estMin + finisher.estMin) - target > target - (total + finisher.estMin) + 4) {
        break;
      }
      markUsed(best);
    }

    /* 4. Append finisher (avoid same type as last middle game if another finisher exists) */
    if (picked.length && finisher.type === picked[picked.length - 1].type) {
      var altFin = shuffled(finishers, rng);
      for (i = 0; i < altFin.length; i++) {
        if (!used[altFin[i].id] && altFin[i].type !== picked[picked.length - 1].type) {
          finisher = altFin[i];
          break;
        }
      }
    }
    /* Avoid immediate repeat of the very last game */
    if (picked.length && finisher.id === picked[picked.length - 1].id && pool.length > 1) {
      for (i = 0; i < pool.length; i++) {
        if (pool[i].id !== picked[picked.length - 1].id) { finisher = pool[i]; break; }
      }
    }
    markUsed(finisher);

    var ids = [];
    var games = [];
    for (i = 0; i < picked.length; i++) {
      ids.push(picked[i].id);
      games.push(picked[i]);
    }
    return {
      length: len.key,
      label: len.label,
      targetMin: target,
      totalMin: total,
      items: ids,
      games: games
    };
  }

  /* Pick a replacement game for slot at swapIndex */
  function pickSwapGame(items, swapIndex, playerCount, rng) {
    var pool = eligibleFor(playerCount);
    if (!pool.length) pool = CATALOG.slice();
    var currentId = items[swapIndex] || "";
    var prevType = swapIndex > 0 && BY_ID[items[swapIndex - 1]] ? BY_ID[items[swapIndex - 1]].type : "";
    var nextType = swapIndex + 1 < items.length && BY_ID[items[swapIndex + 1]] ? BY_ID[items[swapIndex + 1]].type : "";
    var inList = {}, i;
    for (i = 0; i < items.length; i++) inList[items[i]] = true;

    var cands = shuffled(pool, rng);
    var pass;
    for (pass = 0; pass < 4; pass++) {
      for (i = 0; i < cands.length; i++) {
        var g = cands[i];
        if (g.id === currentId) continue;
        var clash = (prevType && g.type === prevType) || (nextType && g.type === nextType);
        if (pass === 0 && !inList[g.id] && !clash) return g.id;
        if (pass === 1 && !inList[g.id]) return g.id;
        if (pass === 2 && !clash) return g.id;
        if (pass === 3) return g.id;
      }
    }
    return currentId;
  }

  /* Pick one extra game to append when evening still has time left */
  function pickExtraGame(items, playerCount, rng) {
    var pool = eligibleFor(playerCount);
    if (!pool.length) pool = CATALOG.slice();
    var inList = {}, i;
    for (i = 0; i < items.length; i++) inList[items[i]] = true;
    var lastId = items.length ? items[items.length - 1] : "";
    var lastType = lastId && BY_ID[lastId] ? BY_ID[lastId].type : "";
    var cands = shuffled(pool, rng);
    var pass;
    for (pass = 0; pass < 3; pass++) {
      for (i = 0; i < cands.length; i++) {
        var g = cands[i];
        if (g.id === lastId) continue;
        if (pass === 0 && !inList[g.id] && g.type !== lastType) return g.id;
        if (pass === 1 && !inList[g.id]) return g.id;
        if (pass === 2 && g.type !== lastType) return g.id;
      }
    }
    return cands[0] ? cands[0].id : "";
  }

  /* ---------- Room game routing & seeds (same shapes as tv-lobby.js) ---------- */
  function roomGame(id) {
    if (id === "quiz" || id === "pursuit" || id === "likely" || id === "fibhunt") return "trivia";
    return id;
  }

  function triviaSeed(mode, pack) {
    return { phase: "locked", round: 1, trivia: { mode: mode, stage: "lobby", n: 0, attempt: 0, open: false, pts: 1, pack: pack } };
  }

  function seedFor(id) {
    if (id === "quiz") return triviaSeed("answer", "Quiz");
    if (id === "pursuit") return triviaSeed("pursuit", "Pursuit");
    if (id === "likely") return triviaSeed("vote", "Most Likely To");
    if (id === "fibhunt") return triviaSeed("fib", "Fib Hunt");
    if (id === "blockbuster") return { phase: "locked", round: 1, blockbuster: { stage: "lobby" } };
    if (id === "take5tv") return { phase: "locked", round: 1, take5tv: { stage: "lobby" } };
    if (id === "words") return { phase: "locked", round: 1, words: { stage: "lobby" } };
    if (id === "wheel") return { wheel: { stage: "lobby" } };
    if (id === "close") return { close: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 8, tw: true } } };
    if (id === "charades") return { charades: { g: { stage: "lobby" }, cfg: { mode: "ffa", secs: 60, rounds: 3 } } };
    if (id === "dialin") return { dialin: { g: { stage: "lobby" }, cfg: { mode: "ffa", rounds: 6, pack: "mix" } } };
    if (id === "doodle") return { doodle: { g: { stage: "lobby" } } };
    if (id === "punchline") return { punchline: { g: { stage: "lobby" } } };
    if (id === "priorities") return { priorities: { g: { stage: "lobby" }, cfg: { pack: "mix", laps: 1 } } };
    if (id === "wtj") return { wtj: { g: { stage: "lobby" }, cfg: { jews: 1, prompts: 2, turn: 45 } } };
    if (id === "survey") return { survey: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 3, mul: true, fm: true } } };
    if (id === "ringout") return { ringout: { stage: "lobby", bots: 0 } };
    if (id === "mole") return { mole: { g: { stage: "lobby" }, cfg: { rounds: 3, clues: "typed", timer: 120, two: 1, bots: 0 } } };
    if (id === "blitz") return { blitz: { stage: "lobby" } };
    if (id === "wagers") return { wagers: { stage: "lobby" } };
    return null;
  }

  /* ---------- Finish detection for every included game ---------- */
  function isGameOver(room, gameId, lifeOver) {
    if (lifeOver) return true;
    if (!room || typeof room !== "object") return false;
    var rg = gameId ? roomGame(gameId) : (room.game || "");
    if (rg === "trivia") return !!(room.trivia && room.trivia.stage === "over");
    if (rg === "wheel") return !!(room.wheel && room.wheel.stage === "over");
    if (rg === "close") return !!(room.close && room.close.g && room.close.g.stage === "over");
    if (rg === "survey") return !!(room.survey && room.survey.g && room.survey.g.stage === "over");
    if (rg === "charades") return !!(room.charades && room.charades.g && room.charades.g.stage === "over");
    if (rg === "dialin") return !!(room.dialin && room.dialin.g && room.dialin.g.stage === "over");
    if (rg === "doodle") return !!(room.doodle && room.doodle.g && room.doodle.g.stage === "over");
    if (rg === "punchline") return !!(room.punchline && room.punchline.g && room.punchline.g.stage === "over");
    if (rg === "priorities") return !!(room.priorities && room.priorities.g && room.priorities.g.stage === "over");
    if (rg === "wtj") return !!(room.wtj && room.wtj.g && room.wtj.g.stage === "over");
    if (rg === "blockbuster") return !!(room.blockbuster && room.blockbuster.stage === "over");
    if (rg === "take5tv") return !!(room.take5tv && room.take5tv.stage === "over");
    if (rg === "words") return !!(room.words && room.words.stage === "over");
    if (rg === "mole") return !!(room.mole && room.mole.g && room.mole.g.stage === "over");
    if (rg === "blitz") return !!(room.blitz && room.blitz.stage === "over");
    if (rg === "wagers") return !!(room.wagers && room.wagers.stage === "over");
    if (rg === "ringout") return !!(room.ringout && room.ringout.stage === "over");
    return false;
  }

  /* ---------- Pure idempotent state transitions (for transactions & tests) ---------- */
  function clonePl(p) {
    if (!p || typeof p !== "object") return null;
    return {
      active: !!p.active,
      length: String(p.length || "1h"),
      targetMin: Number(p.targetMin) || 60,
      phase: String(p.phase || "intro"),
      index: Number(p.index) || 0,
      seq: Number(p.seq) || 0,
      startedAt: Number(p.startedAt) || 0,
      phaseAt: Number(p.phaseAt) || 0,
      gameId: String(p.gameId || ""),
      nextId: String(p.nextId || ""),
      played: Number(p.played) || 0,
      items: String(p.items || "")
    };
  }

  function createState(lineup, nowMs) {
    var items = (lineup && lineup.items && lineup.items.length) ? lineup.items.slice() : ["close", "wheel", "fibhunt"];
    var t = typeof nowMs === "number" ? nowMs : Date.now();
    return {
      active: true,
      length: (lineup && lineup.length) || "1h",
      targetMin: (lineup && lineup.targetMin) || 60,
      phase: "intro",
      index: 0,
      seq: 1,
      startedAt: t,
      phaseAt: t,
      gameId: items[0],
      nextId: items[1] || "",
      played: 0,
      items: items.join(",")
    };
  }

  /* intro -> playing */
  function reduceLaunch(cur, expectedSeq, nowMs) {
    if (!cur || !cur.active || cur.phase !== "intro" || cur.seq !== expectedSeq) return undefined;
    var next = clonePl(cur);
    next.phase = "playing";
    next.phaseAt = nowMs;
    next.seq = cur.seq + 1;
    return next;
  }

  /* playing -> between (applies time-budget adjustment without cutting off any game) */
  function reduceFinish(cur, expectedSeq, nowMs, playerCount, rng) {
    if (!cur || !cur.active || cur.phase !== "playing" || cur.seq !== expectedSeq) return undefined;
    var next = clonePl(cur);
    var items = parseItems(next.items);
    next.played = (next.played || 0) + 1;
    next.phase = "between";
    next.phaseAt = nowMs;
    next.seq = cur.seq + 1;

    var elapsedMin = next.startedAt > 0 ? Math.max(0, (nowMs - next.startedAt) / 60000) : 0;
    var remainMin = next.targetMin - elapsedMin;

    /* Running over? Trim trailing games, or end after this game if >10m over */
    if (remainMin <= -10) {
      items = items.slice(0, next.index + 1);
    } else {
      while (items.length - 1 > next.index + 1 && sumMin(items.slice(next.index + 1)) > remainMin + 15) {
        items.pop();
      }
      /* Time left at the end of the list? Add one more suitable game */
      if (next.index >= items.length - 1 && remainMin >= 20) {
        var extra = pickExtraGame(items, playerCount, rng);
        if (extra) items.push(extra);
      }
    }

    next.items = items.join(",");
    next.nextId = items[next.index + 1] || "";
    return next;
  }

  /* between -> next intro OR done */
  function reduceAdvance(cur, expectedSeq, nowMs) {
    if (!cur || !cur.active || cur.phase !== "between" || cur.seq !== expectedSeq) return undefined;
    var next = clonePl(cur);
    var items = parseItems(next.items);
    var nextIdx = next.index + 1;
    next.seq = cur.seq + 1;
    next.phaseAt = nowMs;
    if (nextIdx < items.length) {
      next.index = nextIdx;
      next.gameId = items[nextIdx];
      next.nextId = items[nextIdx + 1] || "";
      next.phase = "intro";
    } else {
      next.active = false;
      next.phase = "done";
      next.nextId = "";
    }
    return next;
  }

  /* Skip current game (from intro, playing, or between) */
  function reduceSkip(cur, expectedSeq, nowMs) {
    if (!cur || !cur.active || cur.seq !== expectedSeq) return undefined;
    var next = clonePl(cur);
    var items = parseItems(next.items);
    var nextIdx = next.index + 1;
    next.seq = cur.seq + 1;
    next.phaseAt = nowMs;
    if (nextIdx < items.length) {
      next.index = nextIdx;
      next.gameId = items[nextIdx];
      next.nextId = items[nextIdx + 1] || "";
      next.phase = "intro";
    } else {
      next.active = false;
      next.phase = "done";
      next.nextId = "";
    }
    return next;
  }

  /* Swap the next game (or current game if still in intro) */
  function reduceSwapNext(cur, expectedSeq, playerCount, rng) {
    if (!cur || !cur.active || cur.seq !== expectedSeq) return undefined;
    var next = clonePl(cur);
    var items = parseItems(next.items);
    var slot = next.phase === "intro" ? next.index : next.index + 1;
    if (slot < 0 || slot >= items.length) return undefined;
    var rep = pickSwapGame(items, slot, playerCount, rng);
    if (!rep || rep === items[slot]) return undefined;
    items[slot] = rep;
    next.items = items.join(",");
    next.gameId = items[next.index] || next.gameId;
    next.nextId = items[next.index + 1] || "";
    next.seq = cur.seq + 1;
    return next;
  }

  /* Stop playlist -> back to normal game choosing */
  function reduceStop(cur, expectedSeq, nowMs) {
    if (!cur || (!cur.active && cur.phase !== "done")) return undefined;
    if (typeof expectedSeq === "number" && cur.seq !== expectedSeq) return undefined;
    return null;
  }

  /* ---------- UI + Live Room Runtime ---------- */
  if (typeof document === "undefined") {
    root.GnPlaylist = {
      INTRO_MS: INTRO_MS,
      BETWEEN_MS: BETWEEN_MS,
      LENGTHS: LENGTHS,
      CATALOG: CATALOG,
      gameInfo: gameInfo,
      lengthInfo: lengthInfo,
      parseItems: parseItems,
      eligibleFor: eligibleFor,
      buildLineup: buildLineup,
      pickSwapGame: pickSwapGame,
      pickExtraGame: pickExtraGame,
      roomGame: roomGame,
      seedFor: seedFor,
      isGameOver: isGameOver,
      createState: createState,
      reduceLaunch: reduceLaunch,
      reduceFinish: reduceFinish,
      reduceAdvance: reduceAdvance,
      reduceSkip: reduceSkip,
      reduceSwapNext: reduceSwapNext,
      reduceStop: reduceStop
    };
    if (typeof module !== "undefined" && module.exports) module.exports = root.GnPlaylist;
    return;
  }

  var cssLoaded = false;
  function rootHref(file) {
    var scripts = document.getElementsByTagName("script"), i, src, clean;
    for (i = 0; i < scripts.length; i++) {
      src = scripts[i].getAttribute("src") || "";
      clean = src.split("?")[0];
      if (/(?:^|\/)gn-(?:playlist|life)\.js$/.test(clean)) {
        return clean.replace(/[^\/]+$/, file);
      }
    }
    return /\/companions\/[^\/]+\//.test(location.pathname || "") ? "../../" + file : file;
  }

  function ensureCss() {
    if (cssLoaded || document.getElementById("gn-playlist-css")) { cssLoaded = true; return; }
    cssLoaded = true;
    var link = document.createElement("link");
    link.id = "gn-playlist-css";
    link.rel = "stylesheet";
    link.href = rootHref("gn-playlist.css");
    document.head.appendChild(link);
  }

  function cardArt(id) {
    if (id === "ringout") return rootHref("companions/ringout/picker/card.jpg");
    if (id === "dungeons") return rootHref("companions/dungeons/picker/card.jpg");
    return rootHref("picker-art/" + id + "-card.jpg");
  }

  function iconSvg(kind) {
    if (kind === "list") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 6h11M4 12h11M4 18h7"/><path fill="currentColor" d="M16 14.5l5 3-5 3z"/></svg>';
    if (kind === "skip") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 5.5v13l9.5-6.5L5 5.5zM16.5 5.5h2.5v13h-2.5z"/></svg>';
    if (kind === "swap") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M4 8h13l-3-3M20 16H7l3 3"/></svg>';
    if (kind === "stop") return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>';
    if (kind === "play") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5.5v13l11-6.5z"/></svg>';
    if (kind === "trophy") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v5M8 19h8"/></svg>';
    return "";
  }

  function playerCountOf(room, nowMs) {
    if (!room || !room.players) return 0;
    if (root.GnPlayers && root.GnPlayers.visible) {
      return root.GnPlayers.visible(room.players, nowMs).length;
    }
    var n = 0, k, p = room.players;
    for (k in p) if (Object.prototype.hasOwnProperty.call(p, k) && p[k] && p[k].name && p[k].name !== "Driver") n++;
    return n;
  }

  /* ---------- Firebase access (compat v8 on TV, or modular adapter passed by lobby) ---------- */
  var state = {
    side: "",        /* "tv" | "phone" */
    code: "",
    uid: "",
    room: null,
    game: "",
    over: false,
    isHost: false,
    now: function () { return Date.now(); },
    txPlaylist: null,   /* function(fn, done) */
    patchRoom: null,    /* function(patch) -> Promise */
    onStartGame: null   /* optional tv-lobby start hook */
  };

  function compatDb() {
    try {
      if (root.firebase && firebase.apps && firebase.apps.length) return firebase.database();
    } catch (e) {}
    return null;
  }

  function runPlTx(reducer, onCommitted) {
    if (!state.code) return;
    if (state.txPlaylist) {
      state.txPlaylist(reducer, onCommitted);
      return;
    }
    if (root.GnBack && root.GnBack.txPlaylist) {
      if (root.GnBack.txPlaylist(state.code, reducer, onCommitted)) return;
    }
    var db = compatDb();
    if (db) {
      db.ref("rooms/" + state.code + "/playlist").transaction(function (cur) {
        return reducer(cur);
      }, function (err, committed, snap) {
        if (!err && committed && onCommitted) onCommitted(snap ? snap.val() : null);
      }, false);
      return;
    }
    if (state.patchRoom) {
      var cur = state.room ? state.room.playlist : null;
      var next = reducer(cur);
      if (next !== undefined) {
        Promise.resolve(state.patchRoom({ playlist: next })).then(function () {
          if (onCommitted) onCommitted(next);
        }, function () {});
      }
    }
  }

  function writeRoom(patch) {
    if (!state.code || !patch) return Promise.resolve();
    if (state.patchRoom) return Promise.resolve(state.patchRoom(patch));
    var db = compatDb();
    if (!db) return Promise.resolve();
    return db.ref("rooms/" + state.code).update(patch);
  }

  function canControl() {
    if (!state.room || (state.room.life && state.room.life.closed)) return false;
    if (state.side === "tv") return true;
    return !!(state.uid && state.room.hostId === state.uid);
  }

  function canDriveTimer() {
    if (!state.room || (state.room.life && state.room.life.closed)) return false;
    if (state.side === "tv") return true;
    /* No TV on room? Host phone drives the countdown */
    return !state.room.tvId && !!(state.uid && state.room.hostId === state.uid);
  }

  /* ---------- Actions ---------- */
  function startPlaylist(lineup) {
    if (!state.code || !canControl()) return;
    var pl = createState(lineup, state.now());
    writeRoom({ playlist: pl }).catch(function () {});
  }

  function launchCurrent(pl) {
    if (!pl || !pl.active || pl.phase !== "intro") return;
    var seq = pl.seq;
    var targetId = pl.gameId;
    var seed = seedFor(targetId);
    if (!seed) return;
    runPlTx(function (cur) {
      return reduceLaunch(cur, seq, state.now());
    }, function () {
      var patch = {};
      for (var k in seed) if (Object.prototype.hasOwnProperty.call(seed, k)) patch[k] = seed[k];
      patch.game = roomGame(targetId);
      patch.lobby = null;
      writeRoom(patch).catch(function () {});
    });
  }

  function markFinished(pl) {
    if (!pl || !pl.active || pl.phase !== "playing") return;
    var seq = pl.seq;
    var pCount = playerCountOf(state.room, state.now());
    runPlTx(function (cur) {
      return reduceFinish(cur, seq, state.now(), pCount);
    });
  }

  function advanceNext(pl) {
    if (!pl || !pl.active || pl.phase !== "between") return;
    var seq = pl.seq;
    runPlTx(function (cur) {
      return reduceAdvance(cur, seq, state.now());
    }, function () {
      var patch = { game: "lobby", lobby: { stage: "lobby" } };
      if (state.room && state.room.life && state.room.life.pause) patch["life/pause"] = null;
      writeRoom(patch).catch(function () {});
    });
  }

  function skipGame() {
    var pl = state.room && state.room.playlist;
    if (!pl || !pl.active || !canControl()) return;
    var seq = pl.seq;
    var needLobby = state.room.game && state.room.game !== "lobby";
    runPlTx(function (cur) {
      return reduceSkip(cur, seq, state.now());
    }, function () {
      if (needLobby) {
        var patch = { game: "lobby", lobby: { stage: "lobby" } };
        if (state.room && state.room.life && state.room.life.pause) patch["life/pause"] = null;
        writeRoom(patch).catch(function () {});
      }
    });
  }

  function swapNext(onDone) {
    var pl = state.room && state.room.playlist;
    if (!pl || !pl.active || !canControl()) return;
    var seq = pl.seq;
    var pCount = playerCountOf(state.room, state.now());
    runPlTx(function (cur) {
      return reduceSwapNext(cur, seq, pCount);
    }, function (val) {
      if (onDone) onDone(val);
    });
  }

  function stopPlaylist() {
    var pl = state.room && state.room.playlist;
    if (!pl || !canControl()) return;
    var seq = pl.seq;
    var needLobby = state.room && state.room.game && state.room.game !== "lobby";
    runPlTx(function (cur) {
      return reduceStop(cur, seq, state.now());
    }, function () {
      if (needLobby) {
        var patch = { game: "lobby", lobby: { stage: "lobby" } };
        if (state.room && state.room.life && state.room.life.pause) patch["life/pause"] = null;
        writeRoom(patch).catch(function () {});
      }
    });
  }

  function clearDone() {
    var pl = state.room && state.room.playlist;
    if (!pl || !canControl()) return;
    writeRoom({ playlist: null }).catch(function () {});
  }

  /* ---------- Tick driver (countdowns + finish detection) ---------- */
  var tickTimer = 0;
  var finishSentSeq = -1;
  var launchSentSeq = -1;
  var advanceSentSeq = -1;

  function checkAuto() {
    var room = state.room;
    var pl = room && room.playlist;
    if (!room || !pl || (room.life && room.life.closed)) return;
    var t = state.now();

    /* Detect game finish on TV (or host phone when no TV) */
    if (pl.active && pl.phase === "playing" && canDriveTimer()) {
      if (room.game && room.game !== "lobby" && isGameOver(room, pl.gameId, state.over)) {
        if (finishSentSeq !== pl.seq) {
          finishSentSeq = pl.seq;
          markFinished(pl);
        }
      }
    }

    /* Intro 6s countdown */
    if (pl.active && pl.phase === "intro" && canDriveTimer()) {
      var introLeft = INTRO_MS - Math.max(0, t - (pl.phaseAt || t));
      if (introLeft <= 0 && launchSentSeq !== pl.seq) {
        launchSentSeq = pl.seq;
        launchCurrent(pl);
      }
    }

    /* Between-games 15s countdown */
    if (pl.active && pl.phase === "between" && canDriveTimer()) {
      var betweenLeft = BETWEEN_MS - Math.max(0, t - (pl.phaseAt || t));
      if (betweenLeft <= 0 && advanceSentSeq !== pl.seq) {
        advanceSentSeq = pl.seq;
        advanceNext(pl);
      }
    }
  }

  function startTicker() {
    if (tickTimer) return;
    tickTimer = setInterval(function () {
      checkAuto();
      paintCountdownOnly();
    }, 250);
  }

  /* ---------- UI Layer Management ---------- */
  var tvPickerOpen = false;
  var tvLenIdx = 0;
  var tvFocusZone = "len"; /* "len" | "acts" */
  var tvActIdx = 0;        /* 0 Start, 1 Shuffle, 2 Back */
  var draftLineup = null;
  var draftCount = -1;
  var draftLen = "";

  var confirmKind = "";    /* "" | "skip" | "stop" */
  var swapFlashText = "";
  var swapFlashUntil = 0;

  var tvLayer = null;
  var tvBanner = null;
  var phoneBar = null;
  var phoneModal = null;
  var phoneLobbyOverlay = null;
  var lastTvSig = "";
  var lastPhoneSig = "";
  var lastOverlaySig = "";

  function ensureDraft(lenKey) {
    var count = playerCountOf(state.room, state.now());
    var eff = count >= 2 ? count : 4;
    if (!draftLineup || draftLen !== lenKey || draftCount !== eff) {
      draftLen = lenKey;
      draftCount = eff;
      draftLineup = buildLineup(eff, lenKey);
    }
    return draftLineup;
  }

  function reshuffleDraft() {
    var count = playerCountOf(state.room, state.now());
    var eff = count >= 2 ? count : 4;
    draftCount = eff;
    draftLineup = buildLineup(eff, draftLen || "1h");
    return draftLineup;
  }

  function swapDraftSlot(idx) {
    if (!draftLineup || !draftLineup.items || idx < 0 || idx >= draftLineup.items.length) return;
    var rep = pickSwapGame(draftLineup.items, idx, draftCount);
    if (!rep) return;
    draftLineup.items[idx] = rep;
    draftLineup.games[idx] = gameInfo(rep);
    draftLineup.totalMin = sumMin(draftLineup.items);
  }

  function paintCountdownOnly() {
    var room = state.room;
    var pl = room && room.playlist;
    if (!pl || !pl.active) return;
    var t = state.now();
    var left, pct, el, barEl;
    if (pl.phase === "intro") {
      left = Math.max(0, Math.ceil((INTRO_MS - Math.max(0, t - (pl.phaseAt || t))) / 1000));
      pct = Math.max(0, Math.min(100, ((t - (pl.phaseAt || t)) / INTRO_MS) * 100));
      el = document.getElementById("gnp-intro-sec");
      if (el) el.textContent = left > 0 ? "Starting in " + left + "s" : "Starting…";
      barEl = document.getElementById("gnp-intro-fill");
      if (barEl) barEl.style.width = pct.toFixed(1) + "%";
    } else if (pl.phase === "between") {
      left = Math.max(0, Math.ceil((BETWEEN_MS - Math.max(0, t - (pl.phaseAt || t))) / 1000));
      el = document.getElementById("gnp-upnext-sec");
      if (el) el.textContent = left + "s";
      el = document.getElementById("gnp-bar-sec");
      if (el) el.textContent = left + "s";
    }
  }

  /* ---------- TV Screens (Picker, Intro, Up Next Banner, Finish) ---------- */
  function ensureTvLayer() {
    ensureCss();
    if (!tvLayer) {
      tvLayer = document.createElement("div");
      tvLayer.id = "gnp-tv-layer";
      tvLayer.className = "gnp-tv-layer";
      tvLayer.hidden = true;
      tvLayer.addEventListener("click", onTvClick);
      document.body.appendChild(tvLayer);
    }
    return tvLayer;
  }

  function ensureTvBanner() {
    ensureCss();
    if (!tvBanner) {
      tvBanner = document.createElement("div");
      tvBanner.id = "gnp-tv-banner";
      tvBanner.className = "gnp-tv-banner";
      tvBanner.hidden = true;
      document.body.appendChild(tvBanner);
    }
    return tvBanner;
  }

  function onTvClick(ev) {
    var t = ev.target;
    while (t && t !== tvLayer && !(t.getAttribute && t.getAttribute("data-gnp"))) t = t.parentNode;
    if (!t || t === tvLayer) return;
    var act = t.getAttribute("data-gnp");
    if (act === "len") {
      tvLenIdx = parseInt(t.getAttribute("data-i"), 10) || 0;
      ensureDraft(LENGTHS[tvLenIdx].key);
      renderTv(true);
    } else if (act === "start") {
      var lu = ensureDraft(LENGTHS[tvLenIdx].key);
      tvPickerOpen = false;
      startPlaylist(lu);
      renderTv(true);
    } else if (act === "shuffle") {
      reshuffleDraft();
      renderTv(true);
    } else if (act === "close") {
      closeTv();
    } else if (act === "launch-now") {
      launchCurrent(state.room && state.room.playlist);
    } else if (act === "done-again") {
      clearDone();
      openTv();
    } else if (act === "done-recap") {
      clearDone();
      renderTv(true);
      if (root.GNRecap && root.GNRecap.end) root.GNRecap.end();
    } else if (act === "done-back") {
      clearDone();
      renderTv(true);
    }
  }

  function openTv() {
    if (state.side !== "tv") return;
    tvPickerOpen = true;
    tvFocusZone = "len";
    tvActIdx = 0;
    ensureDraft(LENGTHS[tvLenIdx].key);
    renderTv(true);
  }

  function closeTv() {
    tvPickerOpen = false;
    if (tvLayer) tvLayer.hidden = true;
    if (root.GnPicker && root.GnPicker.refocus) root.GnPicker.refocus();
  }

  function tvKey(name) {
    var pl = state.room && state.room.playlist;
    /* Intro screen: OK launches now */
    if (pl && pl.active && pl.phase === "intro" && state.game === "lobby") {
      if (name === "ok") { launchCurrent(pl); return true; }
      return true;
    }
    /* Finish screen */
    if (pl && !pl.active && pl.phase === "done" && state.game === "lobby") {
      if (name === "ok" || name === "back") { clearDone(); renderTv(true); return true; }
      return true;
    }
    /* TV Playlist Setup overlay */
    if (!tvPickerOpen) return false;
    if (name === "back") { closeTv(); return true; }
    if (tvFocusZone === "len") {
      if (name === "left") { tvLenIdx = Math.max(0, tvLenIdx - 1); ensureDraft(LENGTHS[tvLenIdx].key); renderTv(true); return true; }
      if (name === "right") { tvLenIdx = Math.min(LENGTHS.length - 1, tvLenIdx + 1); ensureDraft(LENGTHS[tvLenIdx].key); renderTv(true); return true; }
      if (name === "down" || name === "ok") { tvFocusZone = "acts"; tvActIdx = 0; renderTv(true); return true; }
    } else {
      if (name === "up") { tvFocusZone = "len"; renderTv(true); return true; }
      if (name === "left") { tvActIdx = Math.max(0, tvActIdx - 1); renderTv(true); return true; }
      if (name === "right") { tvActIdx = Math.min(2, tvActIdx + 1); renderTv(true); return true; }
      if (name === "ok") {
        if (tvActIdx === 0) {
          var lu = ensureDraft(LENGTHS[tvLenIdx].key);
          tvPickerOpen = false;
          startPlaylist(lu);
          renderTv(true);
        } else if (tvActIdx === 1) {
          reshuffleDraft();
          renderTv(true);
        } else {
          closeTv();
        }
        return true;
      }
    }
    return true;
  }

  function renderTv(force) {
    if (state.side !== "tv") return;
    var room = state.room;
    var pl = room && room.playlist;
    var closed = !!(room && room.life && room.life.closed);
    var banner = ensureTvBanner();

    /* Between-games TV banner (shown over game's own results screen!) */
    if (!closed && pl && pl.active && pl.phase === "between" && state.game !== "lobby") {
      var nextG = pl.nextId ? gameInfo(pl.nextId) : null;
      var left = Math.max(0, Math.ceil((BETWEEN_MS - Math.max(0, state.now() - (pl.phaseAt || state.now()))) / 1000));
      var bSig = "between|" + pl.seq + "|" + (pl.nextId || "");
      if (force || banner.getAttribute("data-sig") !== bSig) {
        banner.setAttribute("data-sig", bSig);
        banner.innerHTML =
          '<span class="gnp-tv-b-ico">' + iconSvg("list") + '</span>' +
          '<span class="gnp-tv-b-txt">' +
            (nextG ? 'Up next: <b>' + esc(nextG.title) + '</b>' : '<b>Playlist wrap-up</b>') +
          '</span>' +
          '<span class="gnp-tv-b-sec" id="gnp-upnext-sec">' + left + 's</span>';
      }
      banner.hidden = false;
      if (tvLayer) tvLayer.hidden = true;
      return;
    }
    banner.hidden = true;

    /* TV overlays only live on tv-picker (lobby) */
    if (state.game !== "lobby") {
      if (tvLayer) tvLayer.hidden = true;
      return;
    }

    var layer = ensureTvLayer();
    var pCount = playerCountOf(room, state.now());

    /* 1. Intro Screen */
    if (!closed && pl && pl.active && pl.phase === "intro") {
      var items = parseItems(pl.items);
      var g = gameInfo(pl.gameId) || CATALOG[0];
      var num = (pl.index || 0) + 1;
      var total = items.length || 1;
      var introSig = "intro|" + pl.seq + "|" + g.id + "|" + num + "|" + total;
      if (force || lastTvSig !== introSig) {
        lastTvSig = introSig;
        var sec = Math.max(0, Math.ceil((INTRO_MS - Math.max(0, state.now() - (pl.phaseAt || state.now()))) / 1000));
        layer.innerHTML =
          '<div class="gnp-tv-intro">' +
            '<div class="gnp-tv-badge">' + iconSvg("list") + '<span>Game ' + num + ' of ' + total + '</span></div>' +
            '<div class="gnp-tv-art-wrap">' +
              '<img class="gnp-tv-art" src="' + esc(cardArt(g.id)) + '" alt="" onerror="this.style.display=\'none\'">' +
              '<div class="gnp-tv-art-fall">' + esc(g.title) + '</div>' +
            '</div>' +
            '<h1 class="gnp-tv-title">' + esc(g.title) + '</h1>' +
            '<p class="gnp-tv-line">' + esc(g.line) + '</p>' +
            '<div class="gnp-tv-prog"><div class="gnp-tv-prog-fill" id="gnp-intro-fill"></div></div>' +
            '<p class="gnp-tv-sec" id="gnp-intro-sec">Starting in ' + sec + 's</p>' +
          '</div>';
      }
      layer.hidden = false;
      paintCountdownOnly();
      return;
    }

    /* 2. Playlist Finish Screen */
    if (!closed && pl && !pl.active && pl.phase === "done") {
      var doneSig = "done|" + pl.seq + "|" + (pl.played || 0);
      if (force || lastTvSig !== doneSig) {
        lastTvSig = doneSig;
        var cup = root.GNNight && root.GNNight.cup ? root.GNNight.cup() : null;
        var hasGames = root.GNNight && root.GNNight.count ? root.GNNight.count() > 0 : false;
        var leadHtml = "";
        if (cup && cup.lead) {
          leadHtml = '<p class="gnp-tv-cup">' + iconSvg("trophy") + '<span>' + esc(cup.lead) + (cup.tied ? ' lead ' : ' leads ') + esc(cup.monthName || 'the Cup') + '</span></p>';
        }
        var rowsHtml = "";
        if (cup && cup.rows && cup.rows.length) {
          rowsHtml = '<ul class="gnp-tv-stand">';
          for (var r = 0; r < Math.min(cup.rows.length, 5); r++) {
            rowsHtml += '<li><b>' + (r + 1) + '. ' + esc(cup.rows[r].name) + '</b><span>' + cup.rows[r].pts + ' pts</span></li>';
          }
          rowsHtml += '</ul>';
        }
        layer.innerHTML =
          '<div class="gnp-tv-done">' +
            '<div class="gnp-tv-badge">' + iconSvg("trophy") + '<span>Playlist Complete</span></div>' +
            '<h1 class="gnp-tv-title">What a night!</h1>' +
            '<p class="gnp-tv-line">' + (pl.played || 0) + (pl.played === 1 ? ' game played' : ' games played') + '</p>' +
            leadHtml + rowsHtml +
            '<div class="gnp-tv-acts">' +
              (hasGames ? '<button type="button" class="gnp-btn gnp-btn-gold" data-gnp="done-recap">Watch Recap</button>' : '') +
              '<button type="button" class="gnp-btn ' + (hasGames ? 'gnp-btn-ghost' : 'gnp-btn-gold') + '" data-gnp="done-again">New Playlist</button>' +
              '<button type="button" class="gnp-btn gnp-btn-ghost" data-gnp="done-back">Back to Games</button>' +
            '</div>' +
          '</div>';
      }
      layer.hidden = false;
      return;
    }

    /* 3. TV Playlist Setup Overlay */
    if (tvPickerOpen) {
      var lu = ensureDraft(LENGTHS[tvLenIdx].key);
      var setupSig = "setup|" + tvLenIdx + "|" + tvFocusZone + "|" + tvActIdx + "|" + lu.items.join(",") + "|" + pCount;
      if (force || lastTvSig !== setupSig) {
        lastTvSig = setupSig;
        var lenBtns = "", i;
        for (i = 0; i < LENGTHS.length; i++) {
          var on = i === tvLenIdx;
          var foc = tvFocusZone === "len" && on;
          lenBtns += '<button type="button" class="gnp-len' + (on ? ' is-on' : '') + (foc ? ' is-focus' : '') + '" data-gnp="len" data-i="' + i + '">' +
            '<b>' + esc(LENGTHS[i].label) + '</b><span>' + esc(LENGTHS[i].sub) + '</span></button>';
        }
        var cards = "";
        for (i = 0; i < lu.games.length; i++) {
          var gm = lu.games[i];
          cards += '<li class="gnp-line-item"><span class="gnp-line-num">' + (i + 1) + '</span>' +
            '<span class="gnp-line-name">' + esc(gm.title) + '</span>' +
            '<span class="gnp-line-min">about ' + gm.estMin + ' min</span></li>';
        }
        layer.innerHTML =
          '<div class="gnp-tv-setup">' +
            '<div class="gnp-tv-head">' +
              '<h1 class="gnp-tv-h1">' + iconSvg("list") + '<span>Game Night Playlist</span></h1>' +
              '<p class="gnp-tv-sub">' + (pCount >= 2 ? pCount + ' players in room' : 'Ready for your group') + ' · about ' + lu.totalMin + ' min total</p>' +
            '</div>' +
            '<div class="gnp-lens">' + lenBtns + '</div>' +
            '<ol class="gnp-lineup">' + cards + '</ol>' +
            '<div class="gnp-tv-acts">' +
              '<button type="button" class="gnp-btn gnp-btn-gold' + (tvFocusZone === "acts" && tvActIdx === 0 ? ' is-focus' : '') + '" data-gnp="start">' + iconSvg("play") + '<span>Start Playlist</span></button>' +
              '<button type="button" class="gnp-btn gnp-btn-ghost' + (tvFocusZone === "acts" && tvActIdx === 1 ? ' is-focus' : '') + '" data-gnp="shuffle">' + iconSvg("swap") + '<span>Shuffle</span></button>' +
              '<button type="button" class="gnp-btn gnp-btn-ghost' + (tvFocusZone === "acts" && tvActIdx === 2 ? ' is-focus' : '') + '" data-gnp="close">Back</button>' +
            '</div>' +
          '</div>';
      }
      layer.hidden = false;
      return;
    }

    lastTvSig = "";
    layer.hidden = true;
  }

  /* ---------- Phone UI (Lobby Picker, Intro/Done view, Host Control Bar during games) ---------- */
  var phonePickerOpen = false;
  var phoneLenKey = "1h";

  function ensurePhoneBar() {
    ensureCss();
    if (!phoneBar) {
      phoneBar = document.createElement("div");
      phoneBar.id = "gnp-phone-bar";
      phoneBar.className = "gnp-phone-bar";
      phoneBar.hidden = true;
      phoneBar.addEventListener("click", onPhoneClick);
      document.body.appendChild(phoneBar);
    }
    return phoneBar;
  }

  function ensurePhoneModal() {
    ensureCss();
    if (!phoneModal) {
      phoneModal = document.createElement("div");
      phoneModal.id = "gnp-phone-modal";
      phoneModal.className = "gnp-phone-modal";
      phoneModal.hidden = true;
      phoneModal.addEventListener("click", onPhoneClick);
      document.body.appendChild(phoneModal);
    }
    return phoneModal;
  }

  function ensurePhoneLobbyOverlay() {
    ensureCss();
    if (!phoneLobbyOverlay) {
      phoneLobbyOverlay = document.createElement("div");
      phoneLobbyOverlay.id = "gnp-phone-overlay";
      phoneLobbyOverlay.className = "gnp-phone-overlay";
      phoneLobbyOverlay.hidden = true;
      phoneLobbyOverlay.addEventListener("click", onPhoneClick);
      document.body.appendChild(phoneLobbyOverlay);
    }
    return phoneLobbyOverlay;
  }

  function onPhoneClick(ev) {
    var t = ev.target;
    while (t && t !== document.body && !(t.getAttribute && t.getAttribute("data-gnp"))) t = t.parentNode;
    if (!t || t === document.body) return;
    var act = t.getAttribute("data-gnp");
    var pl = state.room && state.room.playlist;

    if (act === "open-picker") {
      phonePickerOpen = true;
      ensureDraft(phoneLenKey);
      renderPhone(true);
    } else if (act === "close-picker") {
      phonePickerOpen = false;
      renderPhone(true);
    } else if (act === "pick-len") {
      phoneLenKey = t.getAttribute("data-len") || "1h";
      ensureDraft(phoneLenKey);
      renderPhone(true);
    } else if (act === "draft-swap") {
      var idx = parseInt(t.getAttribute("data-i"), 10);
      swapDraftSlot(idx);
      renderPhone(true);
    } else if (act === "draft-shuffle") {
      reshuffleDraft();
      renderPhone(true);
    } else if (act === "start-playlist") {
      var lu = ensureDraft(phoneLenKey);
      phonePickerOpen = false;
      startPlaylist(lu);
      renderPhone(true);
    } else if (act === "launch-now") {
      launchCurrent(pl);
    } else if (act === "next-now") {
      advanceNext(pl);
    } else if (act === "ask-skip") {
      if (pl && pl.phase === "playing" && state.game !== "lobby") {
        confirmKind = "skip";
        renderPhone(true);
      } else {
        skipGame();
      }
    } else if (act === "confirm-skip") {
      confirmKind = "";
      skipGame();
      renderPhone(true);
    } else if (act === "swap-next") {
      swapNext(function (val) {
        if (val) {
          var swappedId = val.phase === "intro" ? val.gameId : val.nextId;
          var sg = gameInfo(swappedId);
          swapFlashText = sg ? ("Swapped to " + sg.title) : "Swapped!";
          swapFlashUntil = Date.now() + 2600;
          renderPhone(true);
        }
      });
    } else if (act === "ask-stop") {
      confirmKind = "stop";
      renderPhone(true);
    } else if (act === "confirm-stop") {
      confirmKind = "";
      stopPlaylist();
      renderPhone(true);
    } else if (act === "cancel-modal") {
      confirmKind = "";
      renderPhone(true);
    } else if (act === "done-again") {
      clearDone();
      phonePickerOpen = true;
      ensureDraft(phoneLenKey);
      renderPhone(true);
    } else if (act === "done-back") {
      clearDone();
      renderPhone(true);
    }
  }

  function renderPhone(force) {
    if (state.side !== "phone") return;
    var room = state.room;
    var pl = room && room.playlist;
    var closed = !!(room && room.life && room.life.closed);
    var host = !!(room && state.uid && room.hostId === state.uid);
    var bar = ensurePhoneBar();
    var modal = ensurePhoneModal();
    var overlay = ensurePhoneLobbyOverlay();

    /* Confirmation modal (Skip in progress / Stop playlist) */
    if (!closed && host && pl && pl.active && confirmKind) {
      var curG = gameInfo(pl.gameId);
      var nxtG = pl.nextId ? gameInfo(pl.nextId) : null;
      var mHtml = "";
      if (confirmKind === "skip") {
        mHtml =
          '<div class="gnp-modal-card">' +
            '<h2>Skip ' + esc(curG ? curG.title : 'this game') + '?</h2>' +
            '<p>' + (nxtG ? 'Up next: ' + esc(nxtG.title) : 'This is the last game in the playlist.') + '</p>' +
            '<div class="gnp-modal-acts">' +
              '<button type="button" class="gnp-btn gnp-btn-danger" data-gnp="confirm-skip">Skip game</button>' +
              '<button type="button" class="gnp-btn gnp-btn-ghost" data-gnp="cancel-modal">Keep playing</button>' +
            '</div>' +
          '</div>';
      } else {
        mHtml =
          '<div class="gnp-modal-card">' +
            '<h2>Stop playlist?</h2>' +
            '<p>You\'ll go back to picking games yourself.</p>' +
            '<div class="gnp-modal-acts">' +
              '<button type="button" class="gnp-btn gnp-btn-danger" data-gnp="confirm-stop">Stop playlist</button>' +
              '<button type="button" class="gnp-btn gnp-btn-ghost" data-gnp="cancel-modal">Keep going</button>' +
            '</div>' +
          '</div>';
      }
      if (modal.getAttribute("data-kind") !== confirmKind) {
        modal.setAttribute("data-kind", confirmKind);
        modal.innerHTML = mHtml;
      }
      modal.hidden = false;
    } else {
      modal.removeAttribute("data-kind");
      modal.hidden = true;
    }

    /* Phone Lobby Overlays: Setup Picker, Intro screen (all phones), Finish screen */
    if (!closed && state.game === "lobby") {
      if (pl && pl.active && pl.phase === "intro") {
        var g = gameInfo(pl.gameId) || CATALOG[0];
        var items = parseItems(pl.items);
        var num = (pl.index || 0) + 1;
        var flash = Date.now() < swapFlashUntil ? swapFlashText : "";
        var ovSig = "intro|" + pl.seq + "|" + g.id + "|" + num + "|" + items.length + "|" + (host ? 1 : 0) + "|" + flash;
        if (force || lastOverlaySig !== ovSig) {
          lastOverlaySig = ovSig;
          overlay.innerHTML =
          '<div class="gnp-ph-intro">' +
            '<span class="gnp-ph-pill">' + iconSvg("list") + ' Game ' + num + ' of ' + items.length + '</span>' +
            '<div class="gnp-ph-art"><img src="' + esc(cardArt(g.id)) + '" alt="" onerror="this.style.display=\'none\'"><span>' + esc(g.title) + '</span></div>' +
            '<h1 class="gnp-ph-title">' + esc(g.title) + '</h1>' +
            '<p class="gnp-ph-line">' + esc(g.line) + '</p>' +
            '<p class="gnp-ph-sec" id="gnp-intro-sec">Starting…</p>' +
            (flash ? '<p class="gnp-ph-flash">' + esc(flash) + '</p>' : '') +
            (host ? (
              '<div class="gnp-ph-acts">' +
                '<button type="button" class="gnp-btn gnp-btn-gold" data-gnp="launch-now">' + iconSvg("play") + ' Start now</button>' +
                '<div class="gnp-ph-row">' +
                  '<button type="button" class="gnp-btn gnp-btn-ghost" data-gnp="swap-next">' + iconSvg("swap") + ' Swap</button>' +
                  '<button type="button" class="gnp-btn gnp-btn-ghost" data-gnp="ask-skip">' + iconSvg("skip") + ' Skip</button>' +
                  '<button type="button" class="gnp-btn gnp-btn-ghost" data-gnp="ask-stop">' + iconSvg("stop") + ' Stop</button>' +
                '</div>' +
              '</div>'
            ) : '<p class="gnp-ph-wait">Stay ready — opening on your phone…</p>') +
          '</div>';
        }
        overlay.hidden = false;
        bar.hidden = true;
        paintCountdownOnly();
        return;
      }

      if (pl && !pl.active && pl.phase === "done") {
        var doneOvSig = "done|" + pl.seq + "|" + (pl.played || 0) + "|" + (host ? 1 : 0);
        if (force || lastOverlaySig !== doneOvSig) {
          lastOverlaySig = doneOvSig;
          overlay.innerHTML =
          '<div class="gnp-ph-done">' +
            '<span class="gnp-ph-pill">' + iconSvg("trophy") + ' Playlist Complete</span>' +
            '<h1 class="gnp-ph-title">What a night!</h1>' +
            '<p class="gnp-ph-line">' + (pl.played || 0) + (pl.played === 1 ? ' game played' : ' games played') + '</p>' +
            (host ? (
              '<div class="gnp-ph-acts">' +
                '<button type="button" class="gnp-btn gnp-btn-gold" data-gnp="done-again">New Playlist</button>' +
                '<button type="button" class="gnp-btn gnp-btn-ghost" data-gnp="done-back">Back to Games</button>' +
              '</div>'
            ) : '<p class="gnp-ph-wait">Host picks what\'s next</p>') +
          '</div>';
        }
        overlay.hidden = false;
        bar.hidden = true;
        return;
      }

      if (host && phonePickerOpen) {
        var lu = ensureDraft(phoneLenKey);
        var pCount = playerCountOf(room, state.now());
        var pickOvSig = "pick|" + phoneLenKey + "|" + pCount + "|" + lu.items.join(",");
        if (force || lastOverlaySig !== pickOvSig) {
          lastOverlaySig = pickOvSig;
        var lBtns = "", i;
        for (i = 0; i < LENGTHS.length; i++) {
          var L = LENGTHS[i];
          lBtns += '<button type="button" class="gnp-ph-len' + (L.key === phoneLenKey ? ' is-on' : '') + '" data-gnp="pick-len" data-len="' + L.key + '">' + esc(L.label) + '</button>';
        }
        var rows = "";
        for (i = 0; i < lu.games.length; i++) {
          var gm = lu.games[i];
          rows += '<li class="gnp-ph-item">' +
            '<span class="gnp-ph-num">' + (i + 1) + '</span>' +
            '<span class="gnp-ph-info"><b>' + esc(gm.title) + '</b><small>about ' + gm.estMin + ' min</small></span>' +
            '<button type="button" class="gnp-ph-swap" data-gnp="draft-swap" data-i="' + i + '" aria-label="Swap ' + esc(gm.title) + '">' + iconSvg("swap") + '</button>' +
          '</li>';
        }
        overlay.innerHTML =
          '<div class="gnp-ph-setup">' +
            '<div class="gnp-ph-top">' +
              '<h1>Playlist</h1>' +
              '<button type="button" class="gnp-ph-x" data-gnp="close-picker" aria-label="Close">Close</button>' +
            '</div>' +
            '<div class="gnp-ph-lens">' + lBtns + '</div>' +
            '<p class="gnp-ph-meta">' + (pCount >= 2 ? pCount + ' players' : '4+ players') + ' · about ' + lu.totalMin + ' min</p>' +
            '<button type="button" class="gnp-btn gnp-btn-gold gnp-ph-go" data-gnp="start-playlist">' + iconSvg("play") + ' Start Playlist</button>' +
            '<ol class="gnp-ph-list">' + rows + '</ol>' +
            '<button type="button" class="gnp-btn gnp-btn-ghost gnp-ph-shuf" data-gnp="draft-shuffle">' + iconSvg("swap") + ' Shuffle Lineup</button>' +
          '</div>';
        }
        overlay.hidden = false;
        bar.hidden = true;
        return;
      }

      lastOverlaySig = "";
      overlay.hidden = true;
      bar.hidden = true;
      return;
    }

    /* In-game Host Phone Control Bar (Skip, Swap next, Stop — plus Next now during between) */
    overlay.hidden = true;
    if (!closed && host && pl && pl.active && (pl.phase === "playing" || pl.phase === "between")) {
      var items2 = parseItems(pl.items);
      var num2 = (pl.index || 0) + 1;
      var nxt = pl.nextId ? gameInfo(pl.nextId) : null;
      var flash2 = Date.now() < swapFlashUntil ? swapFlashText : "";
      var bSig2 = pl.seq + "|" + pl.phase + "|" + (pl.nextId || "") + "|" + flash2;
      if (force || lastPhoneSig !== bSig2) {
        lastPhoneSig = bSig2;
        var sec2 = pl.phase === "between"
          ? Math.max(0, Math.ceil((BETWEEN_MS - Math.max(0, state.now() - (pl.phaseAt || state.now()))) / 1000))
          : 0;
        bar.innerHTML =
          '<div class="gnp-bar-top">' +
            '<span class="gnp-bar-tag">' + iconSvg("list") + ' Game ' + num2 + '/' + items2.length + '</span>' +
            '<span class="gnp-bar-next">' +
              (flash2 ? '<b>' + esc(flash2) + '</b>'
                : (nxt ? 'Up next: <b>' + esc(nxt.title) + '</b>' : '<b>Last game</b>')) +
              (pl.phase === "between" ? ' · <span id="gnp-bar-sec">' + sec2 + 's</span>' : '') +
            '</span>' +
          '</div>' +
          '<div class="gnp-bar-acts">' +
            (pl.phase === "between"
              ? '<button type="button" class="gnp-b gnp-b-gold" data-gnp="next-now">' + iconSvg("play") + ' Next now</button>'
              : '<button type="button" class="gnp-b" data-gnp="ask-skip">' + iconSvg("skip") + ' Skip</button>') +
            (nxt ? '<button type="button" class="gnp-b" data-gnp="swap-next">' + iconSvg("swap") + ' Swap next</button>' : '') +
            '<button type="button" class="gnp-b gnp-b-stop" data-gnp="ask-stop">' + iconSvg("stop") + ' Stop</button>' +
          '</div>';
      }
      bar.hidden = false;
      document.body.className = document.body.className.indexOf("has-gnp-bar") === -1
        ? (document.body.className + " has-gnp-bar").replace(/^s+/, "")
        : document.body.className;
      return;
    }

    lastPhoneSig = "";
    bar.hidden = true;
    document.body.className = document.body.className.replace(/has-gnp-bar/g, "").replace(/s+/g, " ").replace(/^s+|s+$/g, "");
  }

  /* ---------- Sync entry point (called by gn-life.js, tv-lobby.js, lobby/app.js) ---------- */
  function sync(room, ctx) {
    ctx = ctx || {};
    state.room = room || null;
    if (ctx.side) state.side = ctx.side;
    if (ctx.code) state.code = ctx.code;
    if (ctx.uid) state.uid = ctx.uid;
    if (ctx.game) state.game = ctx.game;
    state.over = !!ctx.over;
    state.isHost = !!ctx.isHost;
    if (ctx.now) state.now = ctx.now;
    if (ctx.txPlaylist) state.txPlaylist = ctx.txPlaylist;
    if (ctx.patchRoom) state.patchRoom = ctx.patchRoom;
    else if (ctx.write && !state.patchRoom) state.patchRoom = ctx.write;

    if (!room || !room.playlist) {
      finishSentSeq = -1;
      launchSentSeq = -1;
      advanceSentSeq = -1;
      confirmKind = "";
    }

    startTicker();
    checkAuto();
    if (state.side === "tv") renderTv(false);
    else if (state.side === "phone") renderPhone(false);
  }

  function openPhonePicker() {
    phonePickerOpen = true;
    ensureDraft(phoneLenKey);
    renderPhone(true);
  }

  function active(room) {
    var r = room || state.room;
    return !!(r && r.playlist && r.playlist.active);
  }

  root.GnPlaylist = {
    INTRO_MS: INTRO_MS,
    BETWEEN_MS: BETWEEN_MS,
    LENGTHS: LENGTHS,
    CATALOG: CATALOG,
    gameInfo: gameInfo,
    lengthInfo: lengthInfo,
    parseItems: parseItems,
    eligibleFor: eligibleFor,
    buildLineup: buildLineup,
    pickSwapGame: pickSwapGame,
    pickExtraGame: pickExtraGame,
    roomGame: roomGame,
    seedFor: seedFor,
    isGameOver: isGameOver,
    createState: createState,
    reduceLaunch: reduceLaunch,
    reduceFinish: reduceFinish,
    reduceAdvance: reduceAdvance,
    reduceSkip: reduceSkip,
    reduceSwapNext: reduceSwapNext,
    reduceStop: reduceStop,
    sync: sync,
    active: active,
    openTv: openTv,
    closeTv: closeTv,
    tvKey: tvKey,
    openPhonePicker: openPhonePicker,
    startPlaylist: startPlaylist,
    skipGame: skipGame,
    swapNext: swapNext,
    stopPlaylist: stopPlaylist
  };
})(typeof window !== "undefined" ? window : global);
