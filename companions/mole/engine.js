/* The Mole: rules engine, shared by the TV (ES5, Chromium 65) and phones.
   Hidden-role party game for 3 to 10 players. Public state is a JSON
   string at rooms/{code}/mole/g/s. Any connected phone or the TV runs
   tick() in a transaction on rooms/{code}/mole/g.
   Clues: mole/c/{gid}/{uid} = { t }
   Votes: mole/v/{uid} = { g, id, t }
   Ready: mole/in/{uid} = { g, id, k }
   Steal: mole/k/{uid} = { g, id, w }

   State (S):
     v, gid, o, r, rounds, ph, id, at, dl, nx
     cat, grid, word, moles, two, cluesMode, timer
     prompt, speaker, used, sc, nm, bots, ready, res, delta
     e, pz, fast, cfg */
(function (root) {
  "use strict";

  var AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac", "#c0eb75", "#e599f7"];
  var MIN = 3, MAX = 10, CLUE_MAX = 28;
  var FAST = 0.16;
  var BOT_NAMES = ["Ace", "Vera", "Knox", "Ivy"];
  var T = {
    brief: 9000, show: 2200, talk: 30000, vote: 28000, flip: 5200,
    steal: 15000, result: 6200, board: 4200, spoken: 18000
  };
  var ROUND_OPTS = [3, 5];
  var TIMER_OPTS = [90, 120, 180];
  var MODE_OPTS = ["typed", "spoken"];

  function data() { return root.MoleData || { CATS: [], PROMPTS: [], MOLE_CLUES: [], agentClues: function () { return []; } }; }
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
  function cleanCfg(c) {
    c = c || {};
    var rounds = ROUND_OPTS.indexOf(c.rounds) !== -1 ? c.rounds : 3;
    var timer = TIMER_OPTS.indexOf(c.timer) !== -1 ? c.timer : 120;
    var clues = MODE_OPTS.indexOf(c.clues) !== -1 ? c.clues : "typed";
    var two = c.two !== 0 && c.two !== false;
    var bots = c.bots === 1 || c.bots === true;
    var unmask = c.unmask !== 0 && c.unmask !== false;
    var steal = c.steal !== 0 && c.steal !== false;
    return { rounds: rounds, timer: timer, clues: clues, two: two, bots: bots, unmask: unmask, steal: steal, fast: c.fast === true };
  }
  function ms(S, key) {
    var n = T[key] || 0;
    if (key === "clue") n = ((S && S.timer) || 120) * 1000;
    if (S && S.fast && key !== "flip") n = Math.round(n * FAST);
    if (key === "clue" || key === "talk" || key === "vote" || key === "steal" || key === "spoken") n = Math.round(n * houseMul());
    return n;
  }
  function cleanClue(value) {
    var t = String(value == null ? "" : value).replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    t = t.replace(/^\s+|\s+$/g, "").slice(0, CLUE_MAX);
    return t;
  }
  function normWord(value) {
    return String(value == null ? "" : value).toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/^\s+|\s+$/g, "");
  }
  function wordCount(t) {
    var p = cleanClue(t).split(" "), n = 0, i;
    for (i = 0; i < p.length; i++) if (p[i]) n += 1;
    return n;
  }
  function leaksWord(clue, word) {
    var c = normWord(clue), w = normWord(word);
    if (!c || !w) return false;
    if (c === w) return true;
    if ((" " + c + " ").indexOf(" " + w + " ") !== -1) return true;
    return false;
  }
  function clueOk(clue, word, isMole) {
    var t = cleanClue(clue);
    var n = wordCount(t);
    if (!t || n < 1 || n > 3) return false;
    if (!isMole && leaksWord(t, word)) return false;
    return true;
  }
  function isBot(uid) { return String(uid || "").indexOf("bot-") === 0; }
  function present(S, order) {
    var out = [], i;
    if (!S || !S.o) return out;
    for (i = 0; i < S.o.length; i++) {
      if (isBot(S.o[i]) || !order || indexOf(order, S.o[i]) !== -1) out.push(S.o[i]);
    }
    return out;
  }
  function humansOf(order) {
    var out = [], i;
    for (i = 0; i < (order || []).length; i++) if (!isBot(order[i])) out.push(order[i]);
    return out;
  }
  function fillBots(humans, botsOn) {
    var list = (humans || []).slice(0, MAX), n, need;
    if (!botsOn) return list;
    need = list.length < 3 ? 4 - list.length : (list.length < 4 ? 1 : 0);
    if (need < 0) need = 0;
    if (need > 4) need = 4;
    for (n = 0; n < need && list.length < MAX; n++) list.push("bot-" + n);
    return list;
  }
  function nameOfBot(uid) {
    var n = parseInt(String(uid).replace("bot-", ""), 10);
    return BOT_NAMES[n] || "Agent";
  }
  function isMole(S, uid) { return !!(S && S.moles && indexOf(S.moles, uid) !== -1); }
  function moleCount(players, twoOn) {
    if (twoOn && players >= 7) return 2;
    return 1;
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
  function pickCategory(S, rng) {
    var cats = data().CATS || [], bag = [], i;
    for (i = 0; i < cats.length; i++) if (indexOf(S.used || [], cats[i].id) === -1) bag.push(cats[i]);
    if (!bag.length) {
      S.used = [];
      bag = cats.slice();
    }
    return bag[Math.floor(rng() * bag.length)] || cats[0];
  }
  function dealRound(S, rng) {
    var cat = pickCategory(S, rng);
    var items = shuffle((cat && cat.items) || [], rng).slice(0, 16);
    var n = moleCount(S.o.length, S.two);
    var bag = shuffle(S.o, rng);
    var i, prompts = data().PROMPTS || [];
    while (items.length < 16) items.push("Mystery");
    S.cat = cat ? cat.id : "landmarks";
    S.catName = cat ? cat.name : "World Landmarks";
    S.grid = items;
    S.word = items[Math.floor(rng() * items.length)];
    S.moles = bag.slice(0, n);
    S.used = (S.used || []).concat([S.cat]);
    S.prompt = prompts.length ? prompts[Math.floor(rng() * prompts.length)] : "Describe it in one word.";
    S.speaker = 0;
    S.ready = {};
    S.botc = {};
    S.botv = {};
    S.botk = "";
    S.res = null;
    S.delta = {};
    S.tags = {};
    S.vsnap = {};
    for (i = 0; i < S.o.length; i++) {
      S.delta[S.o[i]] = 0;
      S.tags[S.o[i]] = [];
    }
  }
  function clueOf(S, clues, uid) {
    if (isBot(uid)) return cleanClue(S.botc && S.botc[uid]);
    var row = clues && clues[S.gid] && clues[S.gid][uid];
    return row ? cleanClue(row.t) : "";
  }
  function allClued(S, clues, order) {
    var list = present(S, order), i;
    if (S.cluesMode === "spoken") return true;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) if (!clueOf(S, clues, list[i])) return false;
    return true;
  }
  function readyOf(S, ready, uid) {
    if (isBot(uid)) return true;
    var row = ready && ready[uid];
    return !!(row && row.g === S.gid && row.id === S.id && row.k === "ready");
  }
  function allReady(S, ready, order) {
    var list = present(S, order), i;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) if (!readyOf(S, ready, list[i])) return false;
    return true;
  }
  function voteOf(S, votes, uid) {
    if (isBot(uid)) return (S.botv && S.botv[uid]) || "";
    var row = votes && votes[uid];
    if (!row || row.g !== S.gid) return "";
    /* Vote rows keep the step id from the vote phase. Later phases bump
       S.id, so scoring and the reveal tally match on gid (one vote per
       round) and, while still voting, also on the current step id. */
    if (S.ph === "vote" && row.id !== S.id) return "";
    return row.t || "";
  }
  function voteSnapOf(S, votes, uid) {
    if (S && S.vsnap && Object.prototype.hasOwnProperty.call(S.vsnap, uid)) return S.vsnap[uid] || "";
    return voteOf(S, votes, uid);
  }
  function snapVotes(S, votes, order) {
    var list = present(S, order), i, out = {};
    for (i = 0; i < list.length; i++) out[list[i]] = voteOf(S, votes, list[i]);
    S.vsnap = out;
    return out;
  }
  function allVoted(S, votes, order) {
    var list = present(S, order), i, t;
    if (!list.length) return false;
    for (i = 0; i < list.length; i++) {
      t = voteOf(S, votes, list[i]);
      if (!t || t === list[i]) return false;
    }
    return true;
  }
  function votedCount(S, votes, order) {
    var list = present(S, order), n = 0, i;
    for (i = 0; i < list.length; i++) if (voteOf(S, votes, list[i])) n += 1;
    return n;
  }
  function tallyVotes(S, votes, order) {
    var list = present(S, order), counts = {}, i, t, top = 0, leaders = [];
    for (i = 0; i < list.length; i++) counts[list[i]] = 0;
    for (i = 0; i < list.length; i++) {
      t = voteOf(S, votes, list[i]);
      if (t && counts.hasOwnProperty(t) && t !== list[i]) counts[t] += 1;
    }
    for (i = 0; i < list.length; i++) if (counts[list[i]] > top) top = counts[list[i]];
    for (i = 0; i < list.length; i++) if (top > 0 && counts[list[i]] === top) leaders.push(list[i]);
    return { counts: counts, top: top, leaders: leaders, split: leaders.length !== 1 };
  }
  function guessOf(S, guesses, uid) {
    if (isBot(uid)) return S.botk || "";
    var row = guesses && guesses[uid];
    if (!row || row.g !== S.gid || row.id !== S.id) return "";
    return row.w || "";
  }
  function addScore(S, uid, n) {
    if (!uid || !n) return;
    S.sc[uid] = (S.sc[uid] || 0) + n;
    S.delta[uid] = (S.delta[uid] || 0) + n;
  }
  function addTag(S, uid, text) {
    if (!uid || !text) return;
    S.tags = S.tags || {};
    S.tags[uid] = S.tags[uid] || [];
    S.tags[uid].push(text);
  }
  function clearRoundScore(S) {
    var i;
    S.delta = {};
    S.tags = {};
    for (i = 0; i < S.o.length; i++) {
      S.delta[S.o[i]] = 0;
      S.tags[S.o[i]] = [];
    }
  }
  function pickBotClue(S, uid, rng) {
    var pool, i, word = S.word, pick;
    if (isMole(S, uid)) {
      pool = data().MOLE_CLUES || ["hard to say"];
      pick = pool[Math.floor(rng() * pool.length)];
      return cleanClue(pick);
    }
    pool = data().agentClues ? data().agentClues(S.cat) : ["nice clue"];
    for (i = 0; i < 8; i++) {
      pick = pool[Math.floor(rng() * pool.length)];
      if (clueOk(pick, word, false)) return cleanClue(pick);
    }
    return "solid hint";
  }
  function pickBotVote(S, uid, rng) {
    var others = [], i, list = S.o;
    for (i = 0; i < list.length; i++) if (list[i] !== uid) others.push(list[i]);
    if (!others.length) return "";
    if (isMole(S, uid)) {
      var agents = [];
      for (i = 0; i < others.length; i++) if (!isMole(S, others[i])) agents.push(others[i]);
      if (agents.length) return agents[Math.floor(rng() * agents.length)];
    } else if (S.moles && S.moles.length && rng() < 0.45) {
      return S.moles[Math.floor(rng() * S.moles.length)];
    }
    return others[Math.floor(rng() * others.length)];
  }
  function fillBotsNow(S, rng, phase) {
    var i, uid;
    if (!S || !S.o) return;
    for (i = 0; i < S.o.length; i++) {
      uid = S.o[i];
      if (!isBot(uid)) continue;
      if (phase === "clue" && S.cluesMode !== "spoken" && !(S.botc && S.botc[uid])) {
        S.botc = S.botc || {};
        S.botc[uid] = pickBotClue(S, uid, rng);
      }
      if (phase === "vote" && !(S.botv && S.botv[uid])) {
        S.botv = S.botv || {};
        S.botv[uid] = pickBotVote(S, uid, rng);
      }
      if (phase === "steal" && S.caught && uid === S.caught && !S.botk) {
        S.botk = rng() < 0.35 ? S.word : S.grid[Math.floor(rng() * S.grid.length)];
      }
    }
  }

  function newGame(order, now, rng, cfg, names) {
    var c = cleanCfg(cfg);
    var seated = fillBots(humansOf(order), c.bots);
    var S = {
      v: 1, gid: gid(rng), o: seated, r: 1, rounds: c.rounds, ph: "brief",
      id: 1, at: now, used: [], sc: {}, nm: names || {}, fast: !!c.fast,
      two: c.two, cluesMode: c.clues, timer: c.timer, bots: c.bots, unmask: c.unmask, stealOn: c.steal, cfg: c
    };
    var i;
    for (i = 0; i < S.o.length; i++) {
      S.sc[S.o[i]] = 0;
      if (isBot(S.o[i])) S.nm[S.o[i]] = nameOfBot(S.o[i]);
    }
    dealRound(S, rng);
    S.dl = now + ms(S, "brief");
    S.nx = 0;
    ev(S, "brief");
    return S;
  }

  function startClue(S, now) {
    S.ph = S.cluesMode === "spoken" ? "spoken" : "clue";
    nextStep(S, now);
    S.dl = now + ms(S, S.ph === "spoken" ? "spoken" : "clue");
    S.nx = 0;
    S.speaker = 0;
    ev(S, S.ph);
  }
  function startShow(S, now) {
    S.ph = "show";
    nextStep(S, now);
    S.nx = now + ms(S, "show");
    S.dl = 0;
    ev(S, "show");
  }
  function startTalk(S, now) {
    S.ph = "talk";
    nextStep(S, now);
    S.dl = now + ms(S, "talk");
    S.nx = 0;
    ev(S, "talk");
  }
  function startVote(S, now) {
    S.ph = "vote";
    nextStep(S, now);
    S.dl = now + ms(S, "vote");
    S.nx = 0;
    ev(S, "vote");
  }
  function startFlip(S, now, votes, order) {
    var t = tallyVotes(S, votes, order);
    snapVotes(S, votes, order);
    S.tally = t;
    S.split = !!t.split;
    S.suspect = t.split ? "" : t.leaders[0];
    S.caughtMole = !t.split && isMole(S, S.suspect);
    S.ph = "flip";
    nextStep(S, now);
    S.nx = now + (S.unmask === false ? Math.round(ms(S, "flip") * 0.35) : ms(S, "flip"));
    S.dl = 0;
    ev(S, t.split ? "split" : "flip");
  }
  function startSteal(S, now) {
    S.caught = S.suspect;
    S.ph = "steal";
    nextStep(S, now);
    S.dl = now + ms(S, "steal");
    S.nx = 0;
    S.botk = "";
    ev(S, "steal");
  }
  function scoreEscape(S, why) {
    var i, uid;
    clearRoundScore(S);
    for (i = 0; i < S.moles.length; i++) {
      uid = S.moles[i];
      addScore(S, uid, 2);
      addTag(S, uid, "+2 Mole escaped");
    }
    S.res = { kind: why || "escape", moles: S.moles.slice(), word: S.word, suspect: S.suspect || "", split: !!S.split };
  }
  function scoreSteal(S, ok) {
    var i, uid, votes = S._votes || {};
    var caught = S.caught || S.suspect || "";
    clearRoundScore(S);
    if (ok) {
      for (i = 0; i < S.moles.length; i++) {
        uid = S.moles[i];
        addScore(S, uid, 1);
        addTag(S, uid, "+1 Mole stole the round");
      }
      S.res = { kind: "steal", moles: S.moles.slice(), word: S.word, suspect: S.suspect, guess: S.guess || "" };
    } else {
      for (i = 0; i < S.o.length; i++) {
        uid = S.o[i];
        if (isMole(S, uid)) continue;
        addScore(S, uid, 2);
        addTag(S, uid, "+2 Agents win");
        if (caught && voteSnapOf(S, votes, uid) === caught) {
          addScore(S, uid, 1);
          addTag(S, uid, "+1 Spotted the Mole");
        }
      }
      S.res = { kind: "agents", moles: S.moles.slice(), word: S.word, suspect: S.suspect, guess: S.guess || "" };
    }
  }
  function startResult(S, now) {
    S.ph = "result";
    nextStep(S, now);
    S.nx = now + ms(S, "result");
    S.dl = 0;
    ev(S, S.res && S.res.kind === "agents" ? "agents" : (S.res && S.res.kind === "steal" ? "stealwin" : "escape"));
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
  function afterResult(S, now, rng) {
    if (S.r >= S.rounds) return startPodium(S, now);
    startBoard(S, now);
    return false;
  }
  function afterBoard(S, now, rng) {
    S.r += 1;
    S.gid = gid(rng);
    dealRound(S, rng);
    S.ph = "brief";
    nextStep(S, now);
    S.dl = now + ms(S, "brief");
    S.nx = 0;
    ev(S, "brief");
    return false;
  }
  function nextSpeaker(S, now) {
    var n = S.o.length;
    if (S.speaker + 1 >= n) {
      startVote(S, now);
      return;
    }
    S.speaker += 1;
    nextStep(S, now);
    S.dl = now + ms(S, "spoken");
    ev(S, "spoken");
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
      var humans = humansOf(opts.order || []);
      var cfg = cleanCfg(opts.cfg || {});
      var seated = fillBots(humans, cfg.bots);
      if (seated.length < MIN) return { changed: false, g: g };
      S = newGame(opts.order || [], now, rng, cfg, opts.names);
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
    var clues = opts.clues || {}, votes = opts.votes || {}, ready = opts.ready || {}, guesses = opts.guesses || {};
    var seatedNow = opts.order || [];
    var roomOrder = opts.roomOrder || seatedNow;
    var adv = !!opts.adv;
    var callVote = !!opts.callVote;
    var nextSp = !!opts.nextSpeaker;
    S._votes = votes;
    S._order = present(S, roomOrder);
    do {
      step = false;
      fillBotsNow(S, rng, S.ph);
      if (S.ph === "brief") {
        if (allReady(S, ready, roomOrder) && !S.early) { S.early = 1; if (S.dl > now + 700) S.dl = now + 700; step = true; }
        if (adv || now >= S.dl) { adv = false; startClue(S, now); step = true; }
      } else if (S.ph === "clue") {
        fillBotsNow(S, rng, "clue");
        var allC = allClued(S, clues, roomOrder);
        if (allC && !S.early) { S.early = 1; if (S.dl > now + 800) S.dl = now + 800; step = true; }
        if (callVote || now >= S.dl + (S.early ? 0 : 400)) { callVote = false; startShow(S, now); step = true; }
      } else if (S.ph === "spoken") {
        if (nextSp) { nextSp = false; nextSpeaker(S, now); step = true; }
        else if (callVote) { callVote = false; startVote(S, now); step = true; }
        else if (now >= S.dl) { nextSpeaker(S, now); step = true; }
      } else if (S.ph === "show") {
        if (adv || now >= S.nx) { adv = false; startTalk(S, now); step = true; }
      } else if (S.ph === "talk") {
        if (callVote || adv || now >= S.dl) { callVote = false; adv = false; startVote(S, now); step = true; }
      } else if (S.ph === "vote") {
        fillBotsNow(S, rng, "vote");
        var allV = allVoted(S, votes, roomOrder);
        if (allV && !S.early) { S.early = 1; if (S.dl > now + 800) S.dl = now + 800; step = true; }
        if (adv || now >= S.dl || allV) { adv = false; startFlip(S, now, votes, roomOrder); step = true; }
      } else if (S.ph === "flip") {
        if (adv || now >= S.nx) {
          adv = false;
          if (S.caughtMole && S.stealOn !== false) startSteal(S, now);
          else if (S.caughtMole) {
            S.guess = "";
            scoreSteal(S, false);
            startResult(S, now);
          } else {
            scoreEscape(S, S.split ? "split" : "escape");
            startResult(S, now);
          }
          step = true;
        }
      } else if (S.ph === "steal") {
        fillBotsNow(S, rng, "steal");
        var guess = guessOf(S, guesses, S.caught);
        if (guess) {
          S.guess = guess;
          scoreSteal(S, normWord(guess) === normWord(S.word));
          startResult(S, now);
          step = true;
        } else if (now >= S.dl) {
          S.guess = "";
          scoreSteal(S, false);
          startResult(S, now);
          step = true;
        }
      } else if (S.ph === "result") {
        if (adv || now >= S.nx) { adv = false; over = afterResult(S, now, rng); step = true; }
      } else if (S.ph === "board") {
        if (adv || now >= S.nx) { adv = false; afterBoard(S, now, rng); step = true; }
      }
      if (step) changed = true;
      guard += 1;
    } while (step && !over && guard < 40);
    delete S._votes;
    delete S._order;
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
  function placeWord(n) {
    var m = n % 100, d = n % 10;
    if (m >= 11 && m <= 13) return n + "th";
    if (d === 1) return n + "st";
    if (d === 2) return n + "nd";
    if (d === 3) return n + "rd";
    return n + "th";
  }
  function rankRows(S) {
    var order = ranked(S), rows = [], i, pid, score, place, ties, j, other;
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      score = (S.sc && S.sc[pid]) || 0;
      place = 1;
      ties = 0;
      for (j = 0; j < order.length; j++) {
        other = (S.sc && S.sc[order[j]]) || 0;
        if (other > score) place += 1;
        if (other === score) ties += 1;
      }
      rows.push({
        pid: pid,
        score: score,
        place: place,
        tied: ties > 1,
        label: (ties > 1 ? "T-" : "") + placeWord(place)
      });
    }
    return rows;
  }
  function tagsOf(S, uid) {
    return (S && S.tags && S.tags[uid]) ? S.tags[uid] : [];
  }
  function topScore(S) {
    var list = ranked(S), best = 0, i, n;
    for (i = 0; i < list.length; i++) {
      n = (S.sc && S.sc[list[i]]) || 0;
      if (n > best) best = n;
    }
    return best;
  }
  function partnerName(S, uid) {
    var i, other;
    if (!S || !S.moles || S.moles.length < 2) return "";
    for (i = 0; i < S.moles.length; i++) {
      other = S.moles[i];
      if (other !== uid) return (S.nm && S.nm[other]) || "Partner";
    }
    return "";
  }

  root.MoleEngine = {
    AVATARS: AVATARS, MIN: MIN, MAX: MAX, CLUE_MAX: CLUE_MAX, T: T,
    ROUND_OPTS: ROUND_OPTS, TIMER_OPTS: TIMER_OPTS, MODE_OPTS: MODE_OPTS,
    cleanCfg: cleanCfg, cleanClue: cleanClue, clueOk: clueOk, leaksWord: leaksWord,
    isBot: isBot, isMole: isMole, present: present, fillBots: fillBots, humansOf: humansOf,
    clueOf: clueOf, allClued: allClued, voteOf: voteOf, voteSnapOf: voteSnapOf, allVoted: allVoted, votedCount: votedCount,
    tallyVotes: tallyVotes, readyOf: readyOf, allReady: allReady, guessOf: guessOf,
    newGame: newGame, tick: tick, ranked: ranked, rankRows: rankRows, tagsOf: tagsOf, topScore: topScore, partnerName: partnerName,
    ms: ms, nameOfBot: nameOfBot, moleCount: moleCount
  };
})(typeof window !== "undefined" ? window : this);
