/* Lifetime stats, saved on the phone first.
   Offline play still counts. When a guest session is online the ledger
   syncs to users/$uid/stats/devices/$deviceId. Signing in to an account
   that already exists merges this phone's ledger into that account.
   Signing out starts a fresh ledger so the next person on the phone
   does not inherit the previous account. */
(function () {
  var KEY = "gn-stats-v1";
  var DEVICE_KEY = "gn-device-id";
  var OWNER_KEY = "gn-stats-owner";
  var GAME_FIELDS = {
    buzzer: ["rounds", "timeouts"],
    spontuneous: ["rounds", "timeouts"],
    take5: ["games", "rounds", "wins"],
    dice: ["rolls"],
    picker: ["picks"],
    room: ["rounds"],
    halls: ["runs", "wins"],
    wheel: ["games", "wins", "solves"]
  };

  function empty() {
    return {
      v: 1,
      firstPlayed: "",
      nights: [],
      hosted: 0,
      buzzFirst: 0,
      buzzStreak: 0,
      buzzBest: 0,
      fastestMs: 0,
      dice: 0,
      nat20: 0,
      nat1: 0,
      bestRoll: 0,
      picked: 0,
      games: {
        buzzer: { rounds: 0, timeouts: 0 },
        spontuneous: { rounds: 0, timeouts: 0 },
        take5: { games: 0, rounds: 0, wins: 0 },
        dice: { rolls: 0 },
        picker: { picks: 0 },
        room: { rounds: 0 },
        halls: { runs: 0, wins: 0 },
        wheel: { games: 0, wins: 0, solves: 0 }
      }
    };
  }

  function clampCount(value) {
    var n = Math.round(Number(value));
    if (!(n > 0)) return 0;
    if (n > 10000000) return 10000000;
    return n;
  }

  function isDay(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  function normalize(raw) {
    var next = empty();
    if (!raw || typeof raw !== "object") return next;
    if (isDay(raw.firstPlayed)) next.firstPlayed = raw.firstPlayed;
    var nights = [];
    if (Array.isArray(raw.nights)) nights = raw.nights.filter(isDay);
    else if (raw.nights && typeof raw.nights === "object") nights = Object.keys(raw.nights).filter(isDay);
    nights.sort();
    if (nights.length > 2000) nights = nights.slice(nights.length - 2000);
    next.nights = nights;
    ["hosted", "buzzFirst", "buzzStreak", "buzzBest", "fastestMs", "dice", "nat20", "nat1", "bestRoll", "picked"].forEach(function (key) {
      next[key] = clampCount(raw[key]);
    });
    if (next.fastestMs && (next.fastestMs < 40 || next.fastestMs > 60000)) next.fastestMs = 0;
    if (next.bestRoll > 99999) next.bestRoll = 99999;
    Object.keys(GAME_FIELDS).forEach(function (game) {
      var src = raw.games && raw.games[game] || {};
      GAME_FIELDS[game].forEach(function (field) {
        next.games[game][field] = clampCount(src[field]);
      });
    });
    return next;
  }

  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY) || "null")); }
    catch (e) { return empty(); }
  }

  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function mintId() {
    var alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
    var bytes = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    var id = "";
    for (var j = 0; j < bytes.length; j += 1) id += alphabet[bytes[j] % alphabet.length];
    return id;
  }

  function deviceId() {
    try {
      var current = localStorage.getItem(DEVICE_KEY) || "";
      if (/^[a-z0-9]{16}$/.test(current)) return current;
      var next = mintId();
      localStorage.setItem(DEVICE_KEY, next);
      return next;
    } catch (e) {
      return "localdevice0001";
    }
  }

  function today() {
    var d = new Date();
    var month = String(d.getMonth() + 1);
    var day = String(d.getDate());
    if (month.length < 2) month = "0" + month;
    if (day.length < 2) day = "0" + day;
    return d.getFullYear() + "-" + month + "-" + day;
  }

  function touchNight(state) {
    var day = today();
    if (!state.firstPlayed || state.firstPlayed > day) state.firstPlayed = day;
    if (state.nights.indexOf(day) === -1) {
      state.nights.push(day);
      state.nights.sort();
      if (state.nights.length > 2000) state.nights = state.nights.slice(state.nights.length - 2000);
    }
  }

  function localName() {
    if (window.HubAuth && window.HubAuth.displayName) return window.HubAuth.displayName();
    try { return String(localStorage.getItem("gn-display-name") || "").replace(/\s+/g, " ").trim(); }
    catch (e) { return ""; }
  }

  function sameName(a, b) {
    var left = String(a || "").replace(/\s+/g, " ").trim().toLowerCase();
    var right = String(b || "").replace(/\s+/g, " ").trim().toLowerCase();
    return !!left && left === right;
  }

  var state = load();
  var listeners = [];
  var syncTimer = 0;
  var epoch = 1;
  var authMod = null;
  var cloudDevices = null;
  var cloudUid = "";
  var cloudUnsub = null;

  function toCloud(source) {
    var nights = {};
    source.nights.forEach(function (day) { nights[day] = 1; });
    var payload = {
      v: 1,
      hosted: source.hosted,
      buzzFirst: source.buzzFirst,
      buzzStreak: source.buzzStreak,
      buzzBest: source.buzzBest,
      fastestMs: source.fastestMs,
      dice: source.dice,
      nat20: source.nat20,
      nat1: source.nat1,
      bestRoll: source.bestRoll,
      picked: source.picked,
      games: {
        buzzer: { rounds: source.games.buzzer.rounds, timeouts: source.games.buzzer.timeouts },
        spontuneous: { rounds: source.games.spontuneous.rounds, timeouts: source.games.spontuneous.timeouts },
        take5: { games: source.games.take5.games, rounds: source.games.take5.rounds, wins: source.games.take5.wins },
        dice: { rolls: source.games.dice.rolls },
        picker: { picks: source.games.picker.picks },
        room: { rounds: source.games.room.rounds },
        halls: { runs: source.games.halls.runs, wins: source.games.halls.wins },
        wheel: { games: source.games.wheel.games, wins: source.games.wheel.wins, solves: source.games.wheel.solves }
      }
    };
    if (source.firstPlayed) payload.firstPlayed = source.firstPlayed;
    if (source.nights.length) payload.nights = nights;
    return payload;
  }

  function nightsOf(node) {
    if (!node) return [];
    if (Array.isArray(node.nights)) return node.nights.filter(isDay);
    if (node.nights && typeof node.nights === "object") return Object.keys(node.nights).filter(isDay);
    return [];
  }

  function mergeNodes(nodes) {
    var view = empty();
    nodes.forEach(function (node) {
      if (!node) return;
      var nights = nightsOf(node);
      nights.forEach(function (day) {
        if (view.nights.indexOf(day) === -1) view.nights.push(day);
      });
      if (isDay(node.firstPlayed) && (!view.firstPlayed || node.firstPlayed < view.firstPlayed)) {
        view.firstPlayed = node.firstPlayed;
      }
      ["hosted", "buzzFirst", "dice", "nat20", "nat1", "picked"].forEach(function (key) {
        view[key] = clampCount(view[key] + clampCount(node[key]));
      });
      view.buzzBest = Math.max(view.buzzBest, clampCount(node.buzzBest));
      var fast = clampCount(node.fastestMs);
      if (fast >= 40 && fast <= 60000 && (!view.fastestMs || fast < view.fastestMs)) view.fastestMs = fast;
      var best = clampCount(node.bestRoll);
      if (best > view.bestRoll && best <= 99999) view.bestRoll = best;
      Object.keys(GAME_FIELDS).forEach(function (game) {
        var src = node.games && node.games[game] || {};
        GAME_FIELDS[game].forEach(function (field) {
          view.games[game][field] = clampCount(view.games[game][field] + clampCount(src[field]));
        });
      });
    });
    view.nights.sort();
    if (!view.firstPlayed && view.nights.length) view.firstPlayed = view.nights[0];
    return view;
  }

  function present() {
    var localCloud = toCloud(state);
    if (!cloudDevices) return mergeNodes([localCloud]);
    var nodes = [];
    var seen = false;
    var mine = deviceId();
    Object.keys(cloudDevices).forEach(function (id) {
      if (id === mine) {
        nodes.push(localCloud);
        seen = true;
      } else if (cloudDevices[id]) nodes.push(cloudDevices[id]);
    });
    if (!seen) nodes.push(localCloud);
    return mergeNodes(nodes);
  }

  function emit() {
    var view = present();
    listeners.forEach(function (fn) {
      try { fn(view); } catch (e) {}
    });
  }

  function authReady() {
    if (authMod) return Promise.resolve(authMod);
    return import("./auth.js").then(function (mod) {
      authMod = mod;
      return mod;
    });
  }

  function push() {
    if (!navigator.onLine) return;
    var gen = epoch;
    var payload = toCloud(state);
    var id = deviceId();
    authReady().then(function (mod) {
      if (gen !== epoch) return null;
      var user = mod.currentUser && mod.currentUser();
      if (!user) return null;
      return mod.pushDevice(user.uid, id, payload);
    }).catch(function () {});
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(push, 600);
  }

  function watchCloud(uid) {
    if (!uid || cloudUid === uid && cloudUnsub) return;
    cloudUid = uid;
    if (cloudUnsub) {
      try { cloudUnsub(); } catch (e) {}
      cloudUnsub = null;
    }
    authReady().then(function (mod) {
      if (cloudUid !== uid || !mod.watchDevices) return;
      cloudUnsub = mod.watchDevices(uid, function (devices) {
        if (cloudUid !== uid) return;
        cloudDevices = devices;
        emit();
      });
    }).catch(function () {});
  }

  function freshLedger() {
    epoch += 1;
    state = empty();
    save(state);
    cloudDevices = null;
    try { localStorage.setItem(DEVICE_KEY, mintId()); } catch (e) {}
  }

  function onAuth(user) {
    if (!user) return;
    var merge = false;
    var reset = false;
    try {
      merge = sessionStorage.getItem("gn-stats-merge") === "1";
      reset = sessionStorage.getItem("gn-stats-reset") === "1";
    } catch (e) {}
    var owner = "";
    try { owner = localStorage.getItem(OWNER_KEY) || ""; } catch (e) {}
    if (merge) {
      try { sessionStorage.removeItem("gn-stats-merge"); } catch (e) {}
      try { localStorage.setItem(OWNER_KEY, user.uid); } catch (e) {}
      watchCloud(user.uid);
      scheduleSync();
      return;
    }
    if (reset || (owner && owner !== user.uid)) {
      try { sessionStorage.removeItem("gn-stats-reset"); } catch (e) {}
      freshLedger();
      try { localStorage.setItem(OWNER_KEY, user.uid); } catch (e) {}
      watchCloud(user.uid);
      emit();
      scheduleSync();
      return;
    }
    try { localStorage.setItem(OWNER_KEY, user.uid); } catch (e) {}
    watchCloud(user.uid);
    scheduleSync();
  }

  function bump(patch) {
    patch = patch || {};
    touchNight(state);
    if (patch.hosted) state.hosted = clampCount(state.hosted + patch.hosted);
    if (patch.dice) state.dice = clampCount(state.dice + patch.dice);
    if (patch.nat20) state.nat20 = clampCount(state.nat20 + patch.nat20);
    if (patch.nat1) state.nat1 = clampCount(state.nat1 + patch.nat1);
    if (patch.picked) state.picked = clampCount(state.picked + patch.picked);
    if (patch.buzzBreak) state.buzzStreak = 0;
    if (patch.buzzFirst) {
      state.buzzFirst = clampCount(state.buzzFirst + patch.buzzFirst);
      state.buzzStreak = clampCount(state.buzzStreak + patch.buzzFirst);
      if (state.buzzStreak > state.buzzBest) state.buzzBest = state.buzzStreak;
    }
    if (patch.fastestMs) {
      var ms = Math.round(Number(patch.fastestMs));
      if (ms >= 40 && ms <= 60000 && (!state.fastestMs || ms < state.fastestMs)) state.fastestMs = ms;
    }
    if (patch.bestRoll) {
      var roll = Math.round(Number(patch.bestRoll));
      if (roll > state.bestRoll && roll <= 99999) state.bestRoll = roll;
    }
    if (patch.game && GAME_FIELDS[patch.game]) {
      GAME_FIELDS[patch.game].forEach(function (field) {
        if (patch[field]) state.games[patch.game][field] = clampCount(state.games[patch.game][field] + patch[field]);
      });
    }
    save(state);
    emit();
    scheduleSync();
    return present();
  }

  var lastBuzz = null;

  function buzzerSignal() {
    var root = document.getElementById("root");
    if (!root) return "";
    var text = root.innerText || "";
    if (text.indexOf("Time's up. Last answer wins") !== -1) return "h2h-expired";
    if (text.indexOf("Buzz to give the other team 15 seconds") !== -1) return "h2h-running";
    if (text.indexOf("Name a movie, then buzz") !== -1) return "h2h-idle";
    if (text.indexOf("Time's up. Tap to start a fresh 30") !== -1) return "act-expired";
    if (text.indexOf("One Word") === -1) return "";
    var labeled = root.querySelectorAll("[aria-label]");
    for (var i = 0; i < labeled.length; i += 1) {
      var label = labeled[i].getAttribute("aria-label") || "";
      if (label === "Pause") return "act-running";
      if (label === "Go" || label === "Resume") return "act-paused";
    }
    if (text.indexOf("Paused") !== -1) return "act-paused";
    return "act-idle";
  }

  function noteBuzzer(signal) {
    if (!signal || signal === lastBuzz) return;
    var prev = lastBuzz;
    lastBuzz = signal;
    if (prev == null) return;
    if (signal === "h2h-running" || (signal === "act-running" && prev !== "act-paused")) {
      bump({ game: "buzzer", rounds: 1 });
      return;
    }
    if ((signal === "h2h-expired" && prev === "h2h-running") || (signal === "act-expired" && prev === "act-running")) {
      bump({ game: "buzzer", timeouts: 1 });
    }
  }

  function watchBuzzer() {
    var root = document.getElementById("root");
    if (!root || root.dataset.statsWatch) return;
    root.dataset.statsWatch = "1";
    var pending = 0;
    var observer = new MutationObserver(function () {
      if (pending) return;
      pending = requestAnimationFrame(function () {
        pending = 0;
        noteBuzzer(buzzerSignal());
      });
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-label"] });
    noteBuzzer(buzzerSignal());
  }

  window.HubStats = {
    bump: bump,
    present: present,
    local: function () { return normalize(state); },
    onChange: function (fn) {
      listeners.push(fn);
      return function () {
        var at = listeners.indexOf(fn);
        if (at !== -1) listeners.splice(at, 1);
      };
    },
    onAuth: onAuth,
    armMerge: function () {
      try {
        sessionStorage.setItem("gn-stats-merge", "1");
        sessionStorage.removeItem("gn-stats-reset");
      } catch (e) {}
    },
    prepareReset: function () {
      try { sessionStorage.setItem("gn-stats-reset", "1"); } catch (e) {}
    },
    matchesMe: function (name) { return sameName(name, localName()); },
    sameName: sameName
  };

  function boot() {
    if (document.body && document.body.getAttribute("data-companion") === "buzzer") watchBuzzer();
    window.addEventListener("online", scheduleSync);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") scheduleSync();
    });
    if (window.__GN_AUTH_PREVIEW) return;
    scheduleSync();
  }

  if (document.body) boot();
  else document.addEventListener("DOMContentLoaded", boot);
})();
