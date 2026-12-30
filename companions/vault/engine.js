/* Vault Heist game engine and noir-gold inline SVG artwork.
   Strict ES5 (Chromium 56+ / TV browsers) + CommonJS export for Node tests.
   Zero emoji. Original drawn noir-gold art only. */
(function (root) {
  "use strict";

  var LOOT_VALUES = [1, 2, 3, 4, 5, 5, 7, 7, 9, 11, 11, 13, 14, 15, 17];

  var TRAPS = [
    { id: "laser", name: "Laser Grid", shortName: "LASER" },
    { id: "hound", name: "Guard Hound", shortName: "HOUND" },
    { id: "alarm", name: "Vault Alarm", shortName: "ALARM" },
    { id: "gas", name: "Knockout Gas", shortName: "GAS" },
    { id: "shutter", name: "Steel Shutter", shortName: "SHUTTER" }
  ];

  var RELICS = [
    { id: "crown", name: "Golden Crown", val: 5 },
    { id: "idol", name: "Ruby Idol", val: 7 },
    { id: "mask", name: "Obsidian Mask", val: 8 },
    { id: "goblet", name: "Emerald Goblet", val: 10 },
    { id: "key", name: "Sapphire Key", val: 12 }
  ];

  var REACTIONS = {
    greedy: "GREEDY!",
    run: "RUN!",
    noway: "NO WAY!",
    clutch: "CLUTCH!"
  };

  var AVATARS = [
    "#e8b84a", "#38d39f", "#ff6b6b", "#5ca8ff",
    "#c084fc", "#fb923c", "#2dd4bf", "#f472b6",
    "#a3e635", "#fbbf24"
  ];

  function trapById(id) {
    var i;
    for (i = 0; i < TRAPS.length; i++) {
      if (TRAPS[i].id === id) return TRAPS[i];
    }
    return TRAPS[0];
  }

  function relicById(id) {
    var i;
    for (i = 0; i < RELICS.length; i++) {
      if (RELICS[i].id === id) return RELICS[i];
    }
    return RELICS[0];
  }

  function shuffle(list, rng) {
    var a = list.slice();
    var rand = typeof rng === "function" ? rng : Math.random;
    var i, j, t;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(rand() * (i + 1));
      t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function buildBaseDeck() {
    var deck = [];
    var i, c;
    for (i = 0; i < LOOT_VALUES.length; i++) {
      deck.push({ kind: "loot", val: LOOT_VALUES[i] });
    }
    for (i = 0; i < TRAPS.length; i++) {
      for (c = 0; c < 3; c++) {
        deck.push({ kind: "trap", trap: TRAPS[i].id, name: TRAPS[i].name });
      }
    }
    return deck;
  }

  function normCfg(cfg) {
    cfg = cfg || {};
    var vaults = cfg.v === 3 ? 3 : 5;
    return {
      v: vaults,
      relics: cfg.relics === 0 || cfg.relics === false ? 0 : 1,
      t: cfg.t === 10 || cfg.t === 15 ? cfg.t : 12
    };
  }

  /* Unscaled choice window. First decision of vault 1 is longer so a new
     crew can read STAY and BAIL. Every later window keeps the old length. */
  var FIRST_CHOICE_SEC = 20;

  function laterChoiceSeconds(state, cfg) {
    cfg = normCfg(cfg || (state && state.cfg));
    var base = cfg.t;
    if (state && state.seenTraps && state.seenTraps.length >= 2) base = Math.max(8, base - 2);
    return base;
  }

  function isFirstVaultChoice(state) {
    return !!(state && state.vault === 1 && state.step === 1);
  }

  function choiceSeconds(state, cfg) {
    var later = laterChoiceSeconds(state, cfg);
    if (!isFirstVaultChoice(state)) return later;
    return Math.max(FIRST_CHOICE_SEC, later + 8);
  }

  /* Create a new vault game from a room players map { uid: { name, av } }. */
  function createGame(playersMap, rng, cfg) {
    cfg = normCfg(cfg);
    var ids = [];
    var k;
    for (k in playersMap) {
      if (playersMap.hasOwnProperty(k) && playersMap[k] && playersMap[k].name) {
        ids.push(k);
      }
    }
    ids.sort();
    var players = {};
    var i, uid, src;
    for (i = 0; i < ids.length; i++) {
      uid = ids[i];
      src = playersMap[uid];
      players[uid] = {
        uid: uid,
        name: String(src.name).slice(0, 16),
        color: AVATARS[i % AVATARS.length],
        bank: 0,
        bag: 0,
        inVault: true,
        relics: 0,
        soloRelics: 0,
        busts: 0,
        cleanVaults: 0,
        maxBag: 0,
        deepest: 0,
        lastChoice: "",
        lastGain: 0,
        lastSoloRelic: 0
      };
    }
    var state = {
      v: 1,
      stage: "play",
      phase: "flip",
      vault: 1,
      maxVaults: cfg.v,
      cfg: cfg,
      step: 0,
      turn: 0,
      order: ids,
      players: players,
      deck: [],
      removedTraps: [],
      unclaimedDeckRelics: [],
      floorLoot: 0,
      floorRelics: [],
      seenTraps: [],
      lastCard: null,
      lastReveal: null,
      lastVaultSummary: null,
      awards: [],
      standings: [],
      bustedTrap: ""
    };
    return startVault(state, rng);
  }

  /* Relics already flipped onto the floor but never claimed by a solo bailer
     are lost when the vault ends. Only relics still unrevealed in the deck
     carry over (recordUnrevealedRelics). */
  function floorRelicNames(state) {
    var out = [];
    var i;
    for (i = 0; i < state.floorRelics.length; i++) {
      out.push(state.floorRelics[i].name);
    }
    return out;
  }

  function startVault(state, rng) {
    var deck = buildBaseDeck();
    /* Remove one copy per previously busted trap */
    var i, j, rem, removed;
    for (i = 0; i < state.removedTraps.length; i++) {
      rem = state.removedTraps[i];
      removed = false;
      for (j = 0; j < deck.length; j++) {
        if (!removed && deck[j].kind === "trap" && deck[j].trap === rem) {
          deck.splice(j, 1);
          removed = true;
        }
      }
    }
    /* Keep unrevealed relics from earlier vaults in the deck */
    for (i = 0; i < state.unclaimedDeckRelics.length; i++) {
      deck.push(state.unclaimedDeckRelics[i]);
    }
    /* Relics stay on by default. Settings can turn them off. */
    if (!state.cfg || state.cfg.relics !== 0) {
      var relic = RELICS[(state.vault - 1) % RELICS.length];
      deck.push({ kind: "relic", id: relic.id, name: relic.name, val: relic.val });
    }

    state.deck = shuffle(deck, rng);
    state.floorLoot = 0;
    state.floorRelics = [];
    state.seenTraps = [];
    state.step = 0;
    state.lastCard = null;
    state.lastReveal = null;
    state.lastVaultSummary = null;
    state.bustedTrap = "";
    state.phase = "flip";

    for (i = 0; i < state.order.length; i++) {
      var p = state.players[state.order[i]];
      if (p) {
        p.bag = 0;
        p.inVault = true;
        p.lastChoice = "";
        p.lastGain = 0;
        p.lastSoloRelic = 0;
      }
    }
    return state;
  }

  function activeIds(state) {
    var out = [];
    var i, uid;
    for (i = 0; i < state.order.length; i++) {
      uid = state.order[i];
      if (state.players[uid] && state.players[uid].inVault) out.push(uid);
    }
    return out;
  }

  function flipNextCard(state) {
    var active = activeIds(state);
    if (!active.length || !state.deck.length) {
      return finishVault(state, false);
    }
    var card = state.deck.pop();
    state.step += 1;
    state.turn += 1;
    state.lastReveal = null;
    var i, p;

    for (i = 0; i < state.order.length; i++) {
      p = state.players[state.order[i]];
      if (p) {
        p.lastChoice = "";
        p.lastGain = 0;
        p.lastSoloRelic = 0;
      }
    }

    if (card.kind === "loot") {
      var share = Math.floor(card.val / active.length);
      var rem = card.val % active.length;
      for (i = 0; i < active.length; i++) {
        p = state.players[active[i]];
        p.bag += share;
        if (p.bag > p.maxBag) p.maxBag = p.bag;
        if (state.step > p.deepest) p.deepest = state.step;
      }
      state.floorLoot += rem;
      state.lastCard = {
        kind: "loot",
        val: card.val,
        share: share,
        rem: rem,
        activeCount: active.length
      };
      state.phase = "choose";
      return { event: "loot", card: state.lastCard };
    }

    if (card.kind === "relic") {
      state.floorRelics.push({ id: card.id, name: card.name, val: card.val });
      for (i = 0; i < active.length; i++) {
        p = state.players[active[i]];
        if (state.step > p.deepest) p.deepest = state.step;
      }
      state.lastCard = {
        kind: "relic",
        id: card.id,
        name: card.name,
        val: card.val
      };
      state.phase = "choose";
      return { event: "relic", card: state.lastCard };
    }

    /* Trap card */
    var seen = state.seenTraps.indexOf(card.trap) !== -1;
    if (!seen) {
      state.seenTraps.push(card.trap);
      for (i = 0; i < active.length; i++) {
        p = state.players[active[i]];
        if (state.step > p.deepest) p.deepest = state.step;
      }
      state.lastCard = {
        kind: "trap",
        trap: card.trap,
        name: card.name,
        bust: false
      };
      state.phase = "choose";
      return { event: "warn", card: state.lastCard };
    }

    /* Second matching trap -> BUST! */
    var bustedNames = [];
    var lostTotal = 0;
    for (i = 0; i < active.length; i++) {
      p = state.players[active[i]];
      lostTotal += p.bag;
      bustedNames.push({ uid: p.uid, name: p.name, lost: p.bag, color: p.color });
      p.bag = 0;
      p.inVault = false;
      p.busts += 1;
      p.lastChoice = "bust";
    }
    state.removedTraps.push(card.trap);
    state.bustedTrap = card.trap;
    state.lastCard = {
      kind: "trap",
      trap: card.trap,
      name: card.name,
      bust: true,
      busted: bustedNames,
      lostTotal: lostTotal
    };
    state.phase = "bust";
    recordUnrevealedRelics(state);
    state.lastVaultSummary = {
      vault: state.vault,
      busted: true,
      trapName: card.name,
      trapId: card.trap,
      lostTotal: lostTotal,
      bustedNames: bustedNames,
      lostRelics: floorRelicNames(state)
    };
    return { event: "bust", card: state.lastCard };
  }

  function recordUnrevealedRelics(state) {
    var rem = [];
    var i;
    for (i = 0; i < state.deck.length; i++) {
      if (state.deck[i].kind === "relic") rem.push(state.deck[i]);
    }
    state.unclaimedDeckRelics = rem;
  }

  function resolveChoices(state, choicesMap) {
    var active = activeIds(state);
    var bailers = [];
    var stayers = [];
    var i, uid, choice, p;
    choicesMap = choicesMap || {};

    for (i = 0; i < active.length; i++) {
      uid = active[i];
      choice = choicesMap[uid] === "bail" ? "bail" : "stay";
      if (choice === "bail") bailers.push(uid);
      else stayers.push(uid);
    }

    var floorShare = 0;
    var soloRelicVal = 0;
    var soloRelicNames = [];
    var soloRelicUid = "";

    if (bailers.length > 0) {
      floorShare = Math.floor(state.floorLoot / bailers.length);
      state.floorLoot = state.floorLoot % bailers.length;

      if (bailers.length === 1 && state.floorRelics.length > 0) {
        soloRelicUid = bailers[0];
        for (i = 0; i < state.floorRelics.length; i++) {
          soloRelicVal += state.floorRelics[i].val;
          soloRelicNames.push(state.floorRelics[i].name);
        }
        state.floorRelics = [];
      }

      for (i = 0; i < bailers.length; i++) {
        uid = bailers[i];
        p = state.players[uid];
        var relicBonus = (uid === soloRelicUid) ? soloRelicVal : 0;
        var gain = p.bag + floorShare + relicBonus;
        p.bank += gain;
        p.bag = 0;
        p.inVault = false;
        p.cleanVaults += 1;
        p.lastChoice = "bail";
        p.lastGain = gain;
        p.lastSoloRelic = relicBonus;
        if (relicBonus > 0) {
          p.relics += soloRelicNames.length;
          p.soloRelics += soloRelicNames.length;
        }
      }
    }

    for (i = 0; i < stayers.length; i++) {
      p = state.players[stayers[i]];
      p.lastChoice = "stay";
      p.lastGain = 0;
      p.lastSoloRelic = 0;
    }

    state.lastReveal = {
      bailers: bailers,
      stayers: stayers,
      floorShare: floorShare,
      soloRelicUid: soloRelicUid,
      soloRelicVal: soloRelicVal,
      soloRelicNames: soloRelicNames
    };
    state.phase = "reveal";

    if (stayers.length === 0) {
      recordUnrevealedRelics(state);
      state.lastVaultSummary = {
        vault: state.vault,
        busted: false,
        trapName: "",
        trapId: "",
        lostTotal: 0,
        bustedNames: [],
        lostRelics: floorRelicNames(state)
      };
    }

    return state.lastReveal;
  }

  function finishVault(state, busted) {
    recordUnrevealedRelics(state);
    state.phase = "vaultEnd";
    if (!state.lastVaultSummary) {
      state.lastVaultSummary = {
        vault: state.vault,
        busted: !!busted,
        trapName: "",
        trapId: "",
        lostTotal: 0,
        bustedNames: [],
        lostRelics: floorRelicNames(state)
      };
    }
    if (!state.lastVaultSummary.lostRelics) {
      state.lastVaultSummary.lostRelics = floorRelicNames(state);
    }
    return { event: "vaultEnd" };
  }

  function advanceAfterVault(state, rng) {
    if (state.vault >= state.maxVaults) {
      state.stage = "over";
      state.phase = "over";
      state.standings = computeStandings(state);
      state.awards = computeAwards(state, state.standings);
      return { event: "over" };
    }
    state.vault += 1;
    startVault(state, rng);
    return { event: "nextVault", vault: state.vault };
  }

  function computeStandings(state) {
    var list = [];
    var i, p;
    for (i = 0; i < state.order.length; i++) {
      p = state.players[state.order[i]];
      if (p) {
        list.push({
          uid: p.uid,
          name: p.name,
          color: p.color,
          bank: p.bank,
          relics: p.relics,
          soloRelics: p.soloRelics,
          busts: p.busts,
          cleanVaults: p.cleanVaults,
          maxBag: p.maxBag
        });
      }
    }
    list.sort(function (a, b) {
      if (b.bank !== a.bank) return b.bank - a.bank;
      if (b.relics !== a.relics) return b.relics - a.relics;
      if (b.cleanVaults !== a.cleanVaults) return b.cleanVaults - a.cleanVaults;
      return a.name.localeCompare(b.name);
    });
    /* Shared competition ranking by banked loot: equal bank = tie (1, 1, 3). */
    for (i = 0; i < list.length; i++) {
      if (i > 0 && list[i].bank === list[i - 1].bank) {
        list[i].rank = list[i - 1].rank;
      } else {
        list[i].rank = i + 1;
      }
      list[i].tied = (i > 0 && list[i].bank === list[i - 1].bank) ||
        (i + 1 < list.length && list[i + 1].bank === list[i].bank);
    }
    return list;
  }

  /* Names of everyone sharing the top banked total. */
  function topTiedNames(standings) {
    var out = [];
    var i;
    if (!standings || !standings.length) return out;
    for (i = 0; i < standings.length; i++) {
      if (standings[i].bank === standings[0].bank) out.push(standings[i].name);
    }
    return out;
  }

  function joinNames(names) {
    if (names.length <= 1) return names.join("");
    return names.slice(0, names.length - 1).join(", ") + " & " + names[names.length - 1];
  }

  /* "Ruby Idol lost" / "Ruby Idol & Golden Crown lost" + fate note. */
  function lostRelicNote(names) {
    if (!names || !names.length) return "";
    return joinNames(names) + " lost - revealed relics left behind do not return";
  }

  function computeAwards(state, standings) {
    var awards = [];
    if (!standings || !standings.length) return awards;
    var top = standings[0];
    awards.push({
      id: "mastermind",
      title: "Mastermind",
      winner: top.name,
      detail: "$" + top.bank + "M banked"
    });

    /* Solo Relic Hunter */
    var bestRelic = null;
    var bestClean = null;
    var bestGreed = null;
    var i, p;
    for (i = 0; i < standings.length; i++) {
      p = standings[i];
      if (p.soloRelics > 0 && (!bestRelic || p.soloRelics > bestRelic.soloRelics)) {
        bestRelic = p;
      }
      if (!bestClean || p.cleanVaults > bestClean.cleanVaults || (p.cleanVaults === bestClean.cleanVaults && p.busts < bestClean.busts)) {
        bestClean = p;
      }
      if (!bestGreed || p.maxBag > bestGreed.maxBag || (p.maxBag === bestGreed.maxBag && p.busts > bestGreed.busts)) {
        bestGreed = p;
      }
    }

    if (bestRelic) {
      awards.push({
        id: "relic",
        title: "Solo Relic Hunter",
        winner: bestRelic.name,
        detail: bestRelic.soloRelics + (bestRelic.soloRelics === 1 ? " relic" : " relics")
      });
    }
    if (bestClean && bestClean.cleanVaults > 0) {
      awards.push({
        id: "clean",
        title: "Clean Getaway",
        winner: bestClean.name,
        detail: bestClean.cleanVaults + "/5 escaped"
      });
    }
    if (bestGreed && bestGreed.maxBag > 0) {
      awards.push({
        id: "greed",
        title: "High Roller",
        winner: bestGreed.name,
        detail: "$" + bestGreed.maxBag + "M peak bag"
      });
    }
    return awards;
  }

  /* Compact public snapshot written to Firebase rooms/{code}/vault/s (no secret deck order). */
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
        bag: p.bag,
        inVault: p.inVault,
        relics: p.relics,
        busts: p.busts,
        lastChoice: p.lastChoice,
        lastGain: p.lastGain,
        lastSoloRelic: p.lastSoloRelic
      };
    }
    var nextRelic = RELICS[(state.vault - 1) % RELICS.length];
    return {
      v: state.v,
      stage: state.stage,
      phase: state.phase,
      vault: state.vault,
      maxVaults: state.maxVaults,
      step: state.step,
      turn: state.turn,
      order: state.order,
      players: players,
      floorLoot: state.floorLoot,
      floorRelics: state.floorRelics,
      seenTraps: state.seenTraps,
      removedTraps: state.removedTraps,
      lastCard: state.lastCard,
      lastReveal: state.lastReveal,
      lastVaultSummary: state.lastVaultSummary,
      awards: state.awards,
      standings: state.standings,
      bustedTrap: state.bustedTrap,
      deckLeft: state.deck.length,
      nextRelic: nextRelic,
      deadline: deadline || 0,
      timerSec: timerSec || 12
    };
  }

  /* ---------- Drawn Noir-Gold Inline SVGs (zero emoji) ---------- */
  function svgVaultDoor() {
    return '<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
      '<defs><radialGradient id="vd-g" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#2c3344"/><stop offset="100%" stop-color="#0d0f14"/></radialGradient></defs>' +
      '<rect x="6" y="6" width="108" height="108" rx="18" fill="url(#vd-g)" stroke="#e8b84a" stroke-width="5"/>' +
      '<circle cx="60" cy="60" r="38" fill="#171b24" stroke="#e8b84a" stroke-width="4"/>' +
      '<circle cx="60" cy="60" r="24" fill="none" stroke="#b98a2b" stroke-width="3" stroke-dasharray="6 5"/>' +
      '<line x1="60" y1="28" x2="60" y2="92" stroke="#e8b84a" stroke-width="5" stroke-linecap="round"/>' +
      '<line x1="28" y1="60" x2="92" y2="60" stroke="#e8b84a" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="60" cy="60" r="10" fill="#e8b84a" stroke="#0d0f14" stroke-width="3"/>' +
      '<rect x="96" y="34" width="10" height="12" rx="2" fill="#e8b84a"/>' +
      '<rect x="96" y="74" width="10" height="12" rx="2" fill="#e8b84a"/>' +
      '</svg>';
  }

  function svgLoot(val) {
    if (val >= 11) {
      /* Cut emerald & diamond haul */
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<polygon points="60,8 96,34 80,90 40,90 24,34" fill="#133d30" stroke="#38d39f" stroke-width="4"/>' +
        '<polygon points="60,8 96,34 60,42 24,34" fill="#38d39f"/>' +
        '<polygon points="60,42 96,34 80,90 60,90" fill="#209e75"/>' +
        '<polygon points="60,42 24,34 40,90 60,90" fill="#2ab88a"/>' +
        '<polygon points="60,18 76,34 60,40 44,34" fill="#c7ffe9" opacity="0.8"/>' +
        '<circle cx="22" cy="18" r="3" fill="#e8b84a"/>' +
        '<circle cx="100" cy="20" r="4" fill="#e8b84a"/>' +
        '</svg>';
    }
    /* Stacked burnished gold bullion bars */
    return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
      '<polygon points="18,82 28,56 60,56 50,82" fill="#b98a2b" stroke="#f7dc88" stroke-width="2.5"/>' +
      '<polygon points="56,82 66,56 102,56 92,82" fill="#d9a638" stroke="#f7dc88" stroke-width="2.5"/>' +
      '<polygon points="36,56 48,26 84,26 72,56" fill="#e8b84a" stroke="#fff2c2" stroke-width="3"/>' +
      '<polygon points="48,26 84,26 78,36 44,36" fill="#ffe699"/>' +
      '<line x1="22" y1="22" x2="30" y2="22" stroke="#ffe699" stroke-width="3" stroke-linecap="round"/>' +
      '<line x1="26" y1="18" x2="26" y2="26" stroke="#ffe699" stroke-width="3" stroke-linecap="round"/>' +
      '<line x1="94" y1="28" x2="104" y2="28" stroke="#ffe699" stroke-width="3" stroke-linecap="round"/>' +
      '<line x1="99" y1="23" x2="99" y2="33" stroke="#ffe699" stroke-width="3" stroke-linecap="round"/>' +
      '</svg>';
  }

  function svgRelic(id) {
    if (id === "crown") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<path d="M18 76 L26 30 L46 52 L60 18 L74 52 L94 30 L102 76 Z" fill="#e8b84a" stroke="#fff0b8" stroke-width="3.5" stroke-linejoin="round"/>' +
        '<rect x="18" y="74" width="84" height="12" rx="4" fill="#b98a2b" stroke="#fff0b8" stroke-width="2.5"/>' +
        '<circle cx="60" cy="56" r="6" fill="#ff4d5a"/>' +
        '<circle cx="38" cy="60" r="4.5" fill="#38d39f"/>' +
        '<circle cx="82" cy="60" r="4.5" fill="#38d39f"/>' +
        '</svg>';
    }
    if (id === "idol") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<path d="M40 86 L46 44 L36 30 L60 12 L84 30 L74 44 L80 86 Z" fill="#e8b84a" stroke="#fff0b8" stroke-width="3.5" stroke-linejoin="round"/>' +
        '<polygon points="60,24 72,38 60,54 48,38" fill="#ff4d5a" stroke="#ffc2c7" stroke-width="2"/>' +
        '<rect x="32" y="82" width="56" height="10" rx="3" fill="#b98a2b"/>' +
        '</svg>';
    }
    if (id === "mask") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<path d="M28 22 Q60 8 92 22 L86 72 Q60 94 34 72 Z" fill="#232836" stroke="#e8b84a" stroke-width="4"/>' +
        '<polygon points="38,44 52,40 50,52 38,50" fill="#e8b84a"/>' +
        '<polygon points="82,44 68,40 70,52 82,50" fill="#e8b84a"/>' +
        '<path d="M46 68 L60 74 L74 68" fill="none" stroke="#e8b84a" stroke-width="3.5" stroke-linecap="round"/>' +
        '<polygon points="60,22 65,32 60,38 55,32" fill="#38d39f"/>' +
        '</svg>';
    }
    if (id === "goblet") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<path d="M32 16 H88 L80 50 Q60 66 40 50 Z" fill="#e8b84a" stroke="#fff0b8" stroke-width="3.5" stroke-linejoin="round"/>' +
        '<rect x="54" y="56" width="12" height="24" fill="#d9a638"/>' +
        '<rect x="36" y="78" width="48" height="10" rx="4" fill="#b98a2b" stroke="#fff0b8" stroke-width="2"/>' +
        '<polygon points="60,24 68,36 60,46 52,36" fill="#38d39f"/>' +
        '</svg>';
    }
    /* Sapphire Key */
    return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
      '<circle cx="40" cy="50" r="22" fill="#1b2b4a" stroke="#e8b84a" stroke-width="5"/>' +
      '<polygon points="40,36 50,50 40,64 30,50" fill="#5ca8ff"/>' +
      '<rect x="60" y="45" width="46" height="10" rx="3" fill="#e8b84a"/>' +
      '<rect x="82" y="55" width="8" height="14" rx="2" fill="#e8b84a"/>' +
      '<rect x="96" y="55" width="8" height="18" rx="2" fill="#e8b84a"/>' +
      '</svg>';
  }

  function svgTrap(id) {
    if (id === "laser") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<rect x="8" y="8" width="104" height="84" rx="10" fill="#1a0d12" stroke="#ff4d5a" stroke-width="3"/>' +
        '<line x1="12" y1="24" x2="108" y2="76" stroke="#ff4d5a" stroke-width="4"/>' +
        '<line x1="12" y1="76" x2="108" y2="24" stroke="#ff4d5a" stroke-width="4"/>' +
        '<line x1="12" y1="50" x2="108" y2="50" stroke="#ff8a93" stroke-width="3"/>' +
        '<circle cx="60" cy="50" r="7" fill="#fff"/>' +
        '<circle cx="14" cy="24" r="4" fill="#ff4d5a"/><circle cx="106" cy="24" r="4" fill="#ff4d5a"/>' +
        '<circle cx="14" cy="76" r="4" fill="#ff4d5a"/><circle cx="106" cy="76" r="4" fill="#ff4d5a"/>' +
        '</svg>';
    }
    if (id === "hound") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<path d="M26 78 L34 32 L46 18 L52 34 L68 34 L74 18 L86 32 L94 78 L60 90 Z" fill="#2b1720" stroke="#ff4d5a" stroke-width="3.5" stroke-linejoin="round"/>' +
        '<polygon points="40,48 52,44 50,54" fill="#ff4d5a"/>' +
        '<polygon points="80,48 68,44 70,54" fill="#ff4d5a"/>' +
        '<path d="M44 68 L52 74 L60 68 L68 74 L76 68" fill="none" stroke="#f4efe6" stroke-width="3.5" stroke-linecap="round"/>' +
        '</svg>';
    }
    if (id === "alarm") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<path d="M36 74 V50 A24 24 0 0 1 84 50 V74 Z" fill="#ff4d5a" stroke="#ffc2c7" stroke-width="3"/>' +
        '<rect x="26" y="72" width="68" height="14" rx="4" fill="#2a3040" stroke="#e8b84a" stroke-width="2.5"/>' +
        '<line x1="60" y1="10" x2="60" y2="20" stroke="#ff8a93" stroke-width="4" stroke-linecap="round"/>' +
        '<line x1="22" y1="30" x2="31" y2="36" stroke="#ff8a93" stroke-width="4" stroke-linecap="round"/>' +
        '<line x1="98" y1="30" x2="89" y2="36" stroke="#ff8a93" stroke-width="4" stroke-linecap="round"/>' +
        '<line x1="16" y1="54" x2="26" y2="54" stroke="#ff8a93" stroke-width="4" stroke-linecap="round"/>' +
        '<line x1="104" y1="54" x2="94" y2="54" stroke="#ff8a93" stroke-width="4" stroke-linecap="round"/>' +
        '</svg>';
    }
    if (id === "gas") {
      return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
        '<circle cx="44" cy="54" r="22" fill="#2b3d2c" stroke="#8ce079" stroke-width="3"/>' +
        '<circle cx="72" cy="46" r="24" fill="#233324" stroke="#8ce079" stroke-width="3"/>' +
        '<circle cx="60" cy="64" r="20" fill="#1b291c" stroke="#ff4d5a" stroke-width="3"/>' +
        '<path d="M52 58 L68 70 M68 58 L52 70" stroke="#ff4d5a" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="38" cy="30" r="6" fill="#8ce079" opacity="0.7"/>' +
        '<circle cx="86" cy="24" r="5" fill="#8ce079" opacity="0.7"/>' +
        '</svg>';
    }
    /* Steel Shutter */
    return '<svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">' +
      '<rect x="14" y="10" width="92" height="80" rx="6" fill="#1b202c" stroke="#ff4d5a" stroke-width="3.5"/>' +
      '<rect x="20" y="18" width="80" height="12" fill="#323a4d"/>' +
      '<rect x="20" y="34" width="80" height="12" fill="#293040"/>' +
      '<rect x="20" y="50" width="80" height="12" fill="#323a4d"/>' +
      '<path d="M22 76 L34 66 L46 76 L58 66 L70 76 L82 66 L94 76" fill="none" stroke="#ff4d5a" stroke-width="4" stroke-linejoin="round"/>' +
      '</svg>';
  }

  function svgGetawayVan() {
    return '<svg viewBox="0 0 64 40" aria-hidden="true" focusable="false">' +
      '<path d="M6 28 V14 Q6 10 10 10 H38 L52 18 H58 Q60 18 60 21 V28 Z" fill="#e8b84a" stroke="#0d0f14" stroke-width="2"/>' +
      '<polygon points="38,13 48,18 38,18" fill="#0d0f14"/>' +
      '<rect x="12" y="14" width="20" height="6" rx="1" fill="#0d0f14"/>' +
      '<circle cx="18" cy="29" r="5" fill="#171b24" stroke="#f4efe6" stroke-width="2"/>' +
      '<circle cx="48" cy="29" r="5" fill="#171b24" stroke="#f4efe6" stroke-width="2"/>' +
      '<line x1="1" y1="20" x2="6" y2="20" stroke="#38d39f" stroke-width="2.5" stroke-linecap="round"/>' +
      '<line x1="2" y1="25" x2="6" y2="25" stroke="#38d39f" stroke-width="2" stroke-linecap="round"/>' +
      '</svg>';
  }

  var api = {
    LOOT_VALUES: LOOT_VALUES,
    TRAPS: TRAPS,
    RELICS: RELICS,
    REACTIONS: REACTIONS,
    AVATARS: AVATARS,
    trapById: trapById,
    relicById: relicById,
    normCfg: normCfg,
    laterChoiceSeconds: laterChoiceSeconds,
    isFirstVaultChoice: isFirstVaultChoice,
    choiceSeconds: choiceSeconds,
    FIRST_CHOICE_SEC: FIRST_CHOICE_SEC,
    createGame: createGame,
    startVault: startVault,
    activeIds: activeIds,
    flipNextCard: flipNextCard,
    resolveChoices: resolveChoices,
    finishVault: finishVault,
    advanceAfterVault: advanceAfterVault,
    computeStandings: computeStandings,
    topTiedNames: topTiedNames,
    joinNames: joinNames,
    lostRelicNote: lostRelicNote,
    computeAwards: computeAwards,
    publicSnapshot: publicSnapshot,
    svg: {
      vaultDoor: svgVaultDoor,
      loot: svgLoot,
      relic: svgRelic,
      trap: svgTrap,
      getawayVan: svgGetawayVan
    }
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.VaultEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
