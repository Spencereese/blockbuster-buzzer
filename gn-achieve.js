/* Game Night achievements. Phones only (the TV never earns anything).
   Games call GNAchieve.event(game, name, info) at real moments:
     "done" at the end of a game: { won, host, key }
     anything else is a game-specific moment, see ACH below.
   Progress lives in localStorage under the signed-in account's uid, or a
   stable guest id when nobody is signed in. A guest who signs in later is
   merged into the account (no login UI lives here: auth.js tells us via
   the "gn-auth" event, or the login screen can call GNAchieve.link(uid)).
   Signed-in progress also syncs to users/{uid}/achievements. */
(function (root) {
  "use strict";
  var NS = "gn-ach:";
  var GUEST_KEY = "gn-ach-guest";
  var OWNER_KEY = "gn-ach-owner";
  var DB_MOD = "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

  var GAMES = {
    hub: "Game Night",
    wheel: "Wheel of Misfortune",
    trivia: "Trivia Night",
    close: "Close Enough",
    blockbuster: "Blockbuster",
    buzzer: "Buzzer",
    take5tv: "Take 5",
    words: "Secret Words",
    halls: "Wild Halls",
    dice: "Dice"
  };
  var ORDER = ["hub", "wheel", "trivia", "close", "blockbuster", "buzzer", "take5tv", "words", "halls", "dice"];

  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function size(obj) { var n = 0, k; for (k in obj) if (has(obj, k)) n += 1; return n; }

  /* id, game, name, text, icon, plus one trigger:
       ev: "game.event" (+ n: how many times, test(info) -> true or an amount)
       check(store, sum): derived from the saved sets (hub-wide)
       stat(view): derived from HubStats totals (Buzzer, Dice) */
  var ACH = [
    { id: "game-on", game: "hub", name: "Game On", text: "Finish your first game.", icon: "\ud83c\udfae", check: function (s) { return size(s.p) >= 1; } },
    { id: "first-win", game: "hub", name: "Winner Winner", text: "Win a game.", icon: "\ud83c\udfc6", check: function (s) { return size(s.w) >= 1; } },
    { id: "variety", game: "hub", name: "Variety Pack", text: "Finish 5 different games.", icon: "\ud83c\udfb2", check: function (s) { return size(s.p) >= 5; } },
    { id: "triple-crown", game: "hub", name: "Triple Crown", text: "Win 3 different games.", icon: "\ud83d\udc51", check: function (s) { return size(s.w) >= 3; } },
    { id: "regular", game: "hub", name: "Regular", text: "Play on 3 different days.", icon: "\ud83d\udcc5", check: function (s) { return s.d.length >= 3; } },
    { id: "host-most", game: "hub", name: "Host with the Most", text: "Finish a game you hosted.", icon: "\ud83c\udfa4", ev: "*.done", test: function (i) { return !!i.host; } },
    { id: "collector", game: "hub", name: "Collector", text: "Unlock 10 achievements.", icon: "\u2b50", check: function (s, sum) { return sum >= 10; } },

    { id: "wheel-solve", game: "wheel", name: "Solved It", text: "Solve a puzzle.", icon: "\ud83e\udde9", ev: "wheel.solve" },
    { id: "wheel-jackpot", game: "wheel", name: "Big Spender", text: "Land on the $1,000 wedge.", icon: "\ud83d\udcb0", ev: "wheel.cash", test: function (i) { return i.amt >= 1000; } },
    { id: "wheel-broke", game: "wheel", name: "Bankruptcy Club", text: "Go bankrupt. It happens.", icon: "\ud83d\udca5", ev: "wheel.bankrupt" },
    { id: "wheel-sweep", game: "wheel", name: "Clean Sweep", text: "Solve every puzzle in a game.", icon: "\ud83e\uddf9", ev: "wheel.done", test: function (i) { return i.sweep; } },
    { id: "wheel-win", game: "wheel", name: "Wheel Champ", text: "Win a Wheel game.", icon: "\ud83c\udfa1", ev: "wheel.done", test: function (i) { return i.won; } },
    { id: "wheel-mind", game: "wheel", hard: true, name: "Mind Reader", text: "Solve a puzzle with 2 or fewer letters called.", icon: "\ud83d\udd2e", ev: "wheel.solve", test: function (i) { return i.rev <= 2; } },

    { id: "trivia-right", game: "trivia", name: "Quiz Whiz", text: "Get 10 answers right.", icon: "\ud83e\udde0", ev: "trivia.right", n: 10 },
    { id: "trivia-streak", game: "trivia", name: "On Fire", text: "Get 3 right in a row.", icon: "\ud83d\udd25", ev: "trivia.streak", test: function (i) { return i.n >= 3; } },
    { id: "trivia-bet", game: "trivia", name: "High Roller", text: "Win a final wager.", icon: "\ud83c\udfb0", ev: "trivia.bet" },
    { id: "trivia-ghost", game: "trivia", name: "Ghost Buster", text: "Survive the Ghost final.", icon: "\ud83d\udc7b", ev: "trivia.survive" },
    { id: "trivia-win", game: "trivia", name: "Trivia Champ", text: "Win a trivia game.", icon: "\ud83c\udf93", ev: "trivia.done", test: function (i) { return i.won; } },
    { id: "trivia-pie", game: "trivia", name: "Full Pie", text: "Collect every wedge and win.", icon: "\ud83e\udd67", ev: "trivia.done", test: function (i) { return i.won && i.pie; } },
    { id: "trivia-perfect", game: "trivia", hard: true, name: "Flawless Quiz", text: "Get every question right in a 10+ question game.", icon: "\ud83d\udcaf", ev: "trivia.perfect" },

    { id: "close-dead", game: "close", name: "Dead On", text: "Guess the exact number.", icon: "\ud83c\udfaf", ev: "close.exact" },
    { id: "close-pin", game: "close", name: "Pinpoint", text: "Land a zero-width range.", icon: "\ud83d\udccd", ev: "close.pin" },
    { id: "close-streak", game: "close", name: "Higher, Lower, Hotter", text: "Get 3 Higher or Lower in a row.", icon: "\ud83d\udcc8", ev: "close.streak", test: function (i) { return i.n >= 3; } },
    { id: "close-perfect", game: "close", name: "Perfect Showcase", text: "Nail the Showcase within 10%.", icon: "\ud83d\udecd\ufe0f", ev: "close.perfect" },
    { id: "close-win", game: "close", name: "Close Enough!", text: "Win a Close Enough game.", icon: "\ud83e\udd47", ev: "close.done", test: function (i) { return i.won; } },
    { id: "close-sharp", game: "close", hard: true, name: "Dead Eye", text: "Two exact guesses in one game.", icon: "\ud83d\udc41\ufe0f", ev: "close.sharp" },

    { id: "bb-duel", game: "blockbuster", name: "Face-Off Winner", text: "Win a head-to-head face-off.", icon: "\ud83e\udd4a", ev: "blockbuster.duel" },
    { id: "bb-got", game: "blockbuster", name: "Clue Master", text: "Get your team to guess a movie.", icon: "\ud83c\udfac", ev: "blockbuster.got" },
    { id: "bb-trade", game: "blockbuster", name: "Wheeler Dealer", text: "Make a trade.", icon: "\ud83e\udd1d", ev: "blockbuster.trade" },
    { id: "bb-win", game: "blockbuster", name: "Blockbuster!", text: "Win a Blockbuster game.", icon: "\ud83c\udf7f", ev: "blockbuster.done", test: function (i) { return i.won; } },
    { id: "bb-shutout", game: "blockbuster", hard: true, name: "Shutout", text: "Win without the other team landing a single movie.", icon: "\ud83e\uddf1", ev: "blockbuster.done", test: function (i) { return i.won && i.shutout; } },

    { id: "buzz-first", game: "buzzer", name: "First!", text: "Be first to the buzzer.", icon: "\ud83d\udd14", stat: function (v) { return v.buzzFirst >= 1; } },
    { id: "buzz-streak", game: "buzzer", name: "Buzz Streak", text: "Buzz first 3 times in a row.", icon: "\u26a1", stat: function (v) { return v.buzzBest >= 3; } },
    { id: "buzz-quick", game: "buzzer", name: "Quick Draw", text: "Buzz in under 300 ms.", icon: "\ud83e\udd20", stat: function (v) { return v.fastestMs > 0 && v.fastestMs < 300; } },
    { id: "buzz-ten", game: "buzzer", hard: true, name: "Untouchable", text: "Buzz first 10 times in a row.", icon: "\ud83e\udd77", stat: function (v) { return v.buzzBest >= 10; } },

    { id: "t5-win", game: "take5tv", name: "Low Score Wins", text: "Win a Take 5 game.", icon: "\ud83d\udc02", ev: "take5tv.done", test: function (i) { return i.won; } },
    { id: "t5-ouch", game: "take5tv", name: "Ouch!", text: "Take 10 or more bulls in one hand.", icon: "\ud83e\ude79", ev: "take5tv.hand", test: function (i) { return i.got >= 10; } },
    { id: "t5-clean", game: "take5tv", name: "Squeaky Clean", text: "Win with under 10 bulls.", icon: "\u2728", ev: "take5tv.done", test: function (i) { return i.won && i.bulls < 10; } },
    { id: "t5-vet", game: "take5tv", name: "Bull Rider", text: "Finish 5 Take 5 games.", icon: "\ud83e\udd20", ev: "take5tv.done", n: 5 },
    { id: "t5-spotless", game: "take5tv", hard: true, name: "Spotless", text: "Win without taking a single bull (3+ hands).", icon: "\ud83e\uddfc", ev: "take5tv.done", test: function (i) { return i.won && i.bulls === 0 && i.hands >= 3; } },

    { id: "words-win", game: "words", name: "Word Nerds", text: "Win a Secret Words game.", icon: "\ud83d\udcda", ev: "words.done", test: function (i) { return i.won; } },
    { id: "words-spy", game: "words", name: "Master Spy", text: "Win as the clue-giver.", icon: "\ud83d\udd75\ufe0f", ev: "words.done", test: function (i) { return i.won && i.giver; } },
    { id: "words-trap", game: "words", name: "Trap Door", text: "Your team hits the trap word.", icon: "\ud83d\udc80", ev: "words.done", test: function (i) { return i.trap; } },
    { id: "words-run", game: "words", name: "Hat Trick", text: "As captain, find 3 words in one turn.", icon: "\ud83c\udfa9", ev: "words.run", test: function (i) { return i.n >= 3; } },
    { id: "words-mind", game: "words", hard: true, name: "Telepathy", text: "As captain, find 5 words in one turn.", icon: "\ud83d\udd78\ufe0f", ev: "words.run", test: function (i) { return i.n >= 5; } },

    { id: "halls-trail", game: "halls", name: "First Trail", text: "Finish the First Trail.", icon: "\ud83e\udd7e", ev: "halls.done", test: function (i) { return i.first && i.won; } },
    { id: "halls-crown", game: "halls", name: "Wild Crown", text: "Win a Wild Halls run.", icon: "\ud83d\udc51", ev: "halls.done", test: function (i) { return i.won && !i.first; } },
    { id: "halls-catch", game: "halls", name: "Gotta Catch Some", text: "Catch 5 creatures in one run.", icon: "\ud83e\udeb6", ev: "halls.done", test: function (i) { return i.caught >= 5; } },
    { id: "halls-shimmer", game: "halls", name: "Shimmer Spotter", text: "Catch a shimmer.", icon: "\u2728", ev: "halls.done", test: function (i) { return i.shimmer >= 1; } },
    { id: "halls-iron", game: "halls", hard: true, name: "Iron Team", text: "Win a Wild-difficulty run with no KOs.", icon: "\ud83d\udee1\ufe0f", ev: "halls.done", test: function (i) { return i.won && !i.first && i.diff === "wild" && i.ko === 0; } },

    { id: "dice-20", game: "dice", name: "Natural 20", text: "Roll a natural 20.", icon: "\ud83c\udfb2", stat: function (v) { return v.nat20 >= 1; } },
    { id: "dice-1", game: "dice", name: "Critical Fail", text: "Roll a natural 1.", icon: "\ud83e\udd21", stat: function (v) { return v.nat1 >= 1; } },
    { id: "dice-max", game: "dice", hard: true, name: "Maxed Out", text: "Roll 4+ dice that all land on their top face (at least 24 in all).", icon: "\ud83c\udfb0", ev: "dice.roll", test: function (i) { return !!i.maxed; } },
  ];
  var BY_ID = {};
  ACH.forEach(function (a) { BY_ID[a.id] = a; if (a.n === undefined) a.n = 1; });

  /* ---------- storage ---------- */

  function mint() {
    var chars = "abcdefghijklmnopqrstuvwxyz0123456789", out = "", i;
    var bytes = new Uint8Array(12);
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(bytes);
    else for (i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    for (i = 0; i < bytes.length; i++) out += chars.charAt(bytes[i] % chars.length);
    return out;
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  /* Same stable guest id as gn-icons.js guestId() / HubAuth.profileKey(): 16 hex
     in "gn-guest-id". Made here if nothing has made it yet, same format. */
  function guestId() {
    var id = lsGet("gn-guest-id") || "";
    if (/^[a-f0-9]{16}$/.test(id)) return id;
    var bytes = [], i;
    try {
      var a = new Uint8Array(8); crypto.getRandomValues(a);
      for (i = 0; i < 8; i++) bytes.push((a[i] < 16 ? "0" : "") + a[i].toString(16));
    } catch (e) {
      for (i = 0; i < 8; i++) { var n = Math.floor(Math.random() * 256); bytes.push((n < 16 ? "0" : "") + n.toString(16)); }
    }
    id = bytes.join("");
    lsSet("gn-guest-id", id);
    return id;
  }
  function day() {
    var d = new Date(), m = String(d.getMonth() + 1), dd = String(d.getDate());
    return d.getFullYear() + "-" + (m.length < 2 ? "0" + m : m) + "-" + (dd.length < 2 ? "0" + dd : dd);
  }
  function blank() { return { v: 1, u: {}, c: {}, p: {}, w: {}, d: [], k: [] }; }
  function clean(raw) {
    var s = blank(), k;
    if (!raw || typeof raw !== "object") return s;
    for (k in (raw.u || {})) if (has(raw.u, k) && BY_ID[k] && raw.u[k] > 0) s.u[k] = Number(raw.u[k]);
    for (k in (raw.c || {})) if (has(raw.c, k) && BY_ID[k] && raw.c[k] > 0) s.c[k] = Math.min(100000, Math.round(Number(raw.c[k])));
    for (k in (raw.p || {})) if (has(raw.p, k) && /^[a-z0-9]{2,20}$/.test(k)) s.p[k] = 1;
    for (k in (raw.w || {})) if (has(raw.w, k) && /^[a-z0-9]{2,20}$/.test(k)) s.w[k] = 1;
    var days = Array.isArray(raw.d) ? raw.d : (raw.d && typeof raw.d === "object" ? Object.keys(raw.d) : []);
    s.d = days.filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }).sort().slice(-400);
    s.k = Array.isArray(raw.k) ? raw.k.filter(function (x) { return typeof x === "string"; }).slice(-60) : [];
    return s;
  }
  function read(owner) {
    try { return clean(JSON.parse(lsGet(NS + owner) || "null")); } catch (e) { return blank(); }
  }
  function write(owner, s) { lsSet(NS + owner, JSON.stringify(s)); }

  /* Fold b into a. Counters add for a guest merge (separate plays) and
     take the larger value for a cloud copy (the same plays). */
  function fold(a, b, add) {
    var k;
    for (k in b.u) if (has(b.u, k) && (!a.u[k] || b.u[k] < a.u[k])) a.u[k] = b.u[k];
    for (k in b.c) if (has(b.c, k)) a.c[k] = Math.min(100000, add ? (a.c[k] || 0) + b.c[k] : Math.max(a.c[k] || 0, b.c[k]));
    for (k in b.p) if (has(b.p, k)) a.p[k] = 1;
    for (k in b.w) if (has(b.w, k)) a.w[k] = 1;
    b.d.forEach(function (x) { if (a.d.indexOf(x) === -1) a.d.push(x); });
    a.d.sort();
    a.d = a.d.slice(-400);
    b.k.forEach(function (x) { if (a.k.indexOf(x) === -1) a.k.push(x); });
    a.k = a.k.slice(-60);
    for (k in a.c) if (has(a.c, k) && a.u[k]) delete a.c[k];
    return a;
  }

  /* ---------- state ---------- */

  var owner = lsGet(OWNER_KEY) || ("g:" + guestId());
  if (!/^[gu]:[A-Za-z0-9_-]{6,128}$/.test(owner)) owner = "g:" + guestId();
  if (owner.charAt(0) === "g" && owner !== "g:" + guestId()) owner = "g:" + guestId();
  var store = read(owner);
  var unlockFns = [];
  var changeFns = [];
  var queue = [];
  var quiet = false;

  function count() { return size(store.u); }
  function emitChange() { changeFns.slice().forEach(function (fn) { try { fn(); } catch (e) {} }); }

  /* Re-check derived achievements and counters after any change. */
  function sweep(list) {
    var fresh = [], again = true, guard = 0;
    while (again && guard < 5) {
      again = false;
      guard += 1;
      ACH.forEach(function (a) {
        if (store.u[a.id] || !a.check) return;
        if (a.check(store, count())) { store.u[a.id] = Date.now(); fresh.push(a); again = true; }
      });
    }
    return fresh;
  }
  function announce(list) {
    if (!list.length) return;
    write(owner, store);
    schedulePush();
    list.forEach(function (a) {
      unlockFns.slice().forEach(function (fn) { try { fn(a); } catch (e) {} });
      if (!quiet) { queue.push(a); showNext(); }
    });
    emitChange();
  }

  function unlockOne(id) {
    store = read(owner);
    var a = BY_ID[id];
    if (!a || store.u[id]) return [];
    store.u[id] = Date.now();
    delete store.c[id];
    return [a].concat(sweep());
  }

  function event(game, name, info) {
    info = info || {};
    refreshOwner();
    store = read(owner);
    if (info.key) {
      var key = game + "." + name + ":" + info.key;
      if (store.k.indexOf(key) !== -1) return [];
      store.k.push(key);
      store.k = store.k.slice(-60);
    }
    var fresh = [];
    var evName = game + "." + name;
    if (name === "done") {
      store.p[game] = 1;
      if (info.won) store.w[game] = 1;
    }
    if (name === "done" || info.played) {
      var t = day();
      if (store.d.indexOf(t) === -1) { store.d.push(t); store.d.sort(); store.d = store.d.slice(-400); }
    }
    ACH.forEach(function (a) {
      if (store.u[a.id] || !a.ev) return;
      if (a.ev !== evName && !(a.ev === "*.done" && name === "done")) return;
      var amt = a.test ? a.test(info) : true;
      if (amt === true) amt = 1;
      if (!(amt > 0)) return;
      if (a.n <= 1) { store.u[a.id] = Date.now(); fresh.push(a); return; }
      store.c[a.id] = (store.c[a.id] || 0) + amt;
      if (store.c[a.id] >= a.n) { store.u[a.id] = Date.now(); delete store.c[a.id]; fresh.push(a); }
    });
    fresh = fresh.concat(sweep());
    write(owner, store);
    if (fresh.length) announce(fresh);
    else { schedulePush(); emitChange(); }
    return fresh;
  }

  function fromStats(view) {
    if (!view) return;
    store = read(owner);
    var fresh = [];
    ACH.forEach(function (a) {
      if (store.u[a.id] || !a.stat) return;
      var ok = false;
      try { ok = !!a.stat(view); } catch (e) {}
      if (ok) { store.u[a.id] = Date.now(); fresh.push(a); }
    });
    if (fresh.length) announce(fresh.concat(sweep()));
  }

  /* ---------- who is playing ---------- */

  var lastAuth = "";
  function refreshOwner() {
    var snap = null;
    try { snap = root.HubAuth && root.HubAuth.snapshot ? root.HubAuth.snapshot() : null; } catch (e) {}
    if (!snap || !snap.uid) return;
    if (!snap.anonymous) link(snap.uid);
    else if (owner.charAt(0) === "u") unlink();
  }

  function setOwner(next) {
    owner = next;
    lsSet(OWNER_KEY, owner);
    store = read(owner);
  }

  /* Signed in as uid: fold this phone's guest progress into the account. */
  function link(uid) {
    if (!uid || typeof uid !== "string") return;
    var target = "u:" + uid;
    if (owner === target) { cloudWatch(uid); return; }
    var acct = read(target);
    /* Only a guest folds in. Going straight from one account to another
       keeps them apart. */
    if (owner.charAt(0) === "g") {
      fold(acct, store, true);
      lsDel(NS + owner);
    }
    setOwner(target);
    store = acct;
    var fresh = sweep();
    write(owner, store);
    if (fresh.length) announce(fresh);
    emitChange();
    cloudWatch(uid);
  }

  /* Signed out: the next person on this phone starts as a new guest. */
  function unlink() {
    cloudStop();
    lsDel("gn-guest-id"); /* next person: a new guest id everywhere */
    setOwner("g:" + guestId());
    emitChange();
  }

  function onAuthEvent() { refreshOwner(); }
  if (root.addEventListener) root.addEventListener("gn-auth", onAuthEvent);

  /* ---------- cloud copy (signed in only) ---------- */

  var cloud = { uid: "", ref: null, mod: null, off: null, last: null, timer: 0, tries: 0 };
  function dynImport(url) {
    try { return (new Function("u", "return import(u)"))(url); }
    catch (e) { return Promise.reject(e); }
  }
  function cloudStop() {
    if (cloud.off) { try { cloud.off(); } catch (e) {} }
    clearTimeout(cloud.timer);
    cloud.uid = ""; cloud.ref = null; cloud.mod = null; cloud.off = null; cloud.last = null;
  }
  function cloudWatch(uid) {
    if (cloud.uid === uid && (cloud.off || cloud.tries)) return;
    cloudStop();
    cloud.uid = uid;
    cloud.tries = 1;
    var db = root.HubAuth && root.HubAuth.db;
    if (!db || !navigator.onLine) { cloud.tries = 0; setTimeout(function () { if (owner === "u:" + uid) cloudWatch(uid); }, 4000); return; }
    dynImport(DB_MOD).then(function (m) {
      if (cloud.uid !== uid) return;
      cloud.mod = m;
      cloud.ref = m.ref(db, "users/" + uid + "/achievements");
      cloud.off = m.onValue(cloud.ref, function (snap) {
        if (cloud.uid !== uid || owner !== "u:" + uid) return;
        var v = snap.val() || {};
        cloud.last = v;
        var before = count();
        fold(store, clean(v), false);
        var fresh = sweep();
        write(owner, store);
        if (count() !== before || fresh.length) emitChange();
        if (fresh.length) announce(fresh);
        schedulePush();
      }, function () {});
    }).catch(function () { cloud.tries = 0; });
  }
  function schedulePush() {
    if (!cloud.ref || owner !== "u:" + cloud.uid) return;
    clearTimeout(cloud.timer);
    cloud.timer = setTimeout(push, 500);
  }
  function push() {
    if (!cloud.ref || !cloud.mod || !cloud.last || !navigator.onLine) return;
    var last = cloud.last, patch = {}, any = false, k;
    function put(path, value) { patch[path] = value; any = true; }
    for (k in store.u) if (has(store.u, k) && !(last.u && last.u[k])) put("u/" + k, store.u[k]);
    for (k in store.c) if (has(store.c, k) && store.c[k] > ((last.c && last.c[k]) || 0)) put("c/" + k, store.c[k]);
    for (k in store.p) if (has(store.p, k) && !(last.p && last.p[k])) put("p/" + k, 1);
    for (k in store.w) if (has(store.w, k) && !(last.w && last.w[k])) put("w/" + k, 1);
    store.d.forEach(function (x) { if (!(last.d && last.d[x])) put("d/" + x, 1); });
    if (!any) return;
    cloud.mod.update(cloud.ref, patch).catch(function () {});
  }

  /* ---------- toast ---------- */

  var toastEl = null;
  var showing = false;
  function css() {
    if (document.getElementById("gn-ach-css")) return;
    var s = document.createElement("style");
    s.id = "gn-ach-css";
    s.textContent =
      ".gn-ach-toast{position:fixed;left:50%;top:calc(var(--safe-top,0px) + 10px);z-index:99999;display:flex;align-items:center;gap:10px;max-width:min(92vw,360px);padding:8px 16px 8px 8px;border-radius:999px;background:var(--bar,rgba(18,14,26,.96));color:var(--ink,#f7f2ea);border:1.5px solid var(--line,rgba(255,176,140,.7));box-shadow:0 6px 24px rgba(0,0,0,.45),0 0 18px var(--glow,rgba(255,138,91,.3));transform:translate(-50%,-140%);opacity:0;transition:transform .35s cubic-bezier(.2,1.2,.4,1),opacity .25s;pointer-events:none;font-family:var(--body,system-ui,sans-serif)}" +
      ".gn-ach-toast.is-in{transform:translate(-50%,0);opacity:1}" +
      ".gn-ach-medal{flex:0 0 auto;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-size:21px;line-height:1;background:linear-gradient(145deg,var(--accent-hi,#ffd0b0),var(--accent,#ff8a5b));box-shadow:inset 0 0 0 2px rgba(255,255,255,.35)}" +
      ".gn-ach-text{min-width:0;display:flex;flex-direction:column}" +
      ".gn-ach-kick{white-space:nowrap;font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--accent-hi,#ffd0b0);font-weight:700}" +
      ".gn-ach-name{font-size:15px;font-weight:800;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      "@media (prefers-reduced-motion:reduce){.gn-ach-toast{transition:opacity .2s}}";
    (document.head || document.documentElement).appendChild(s);
  }
  function chime() {
    var snd = root.GnSound;
    try {
      if (snd && snd.play && !snd.muted()) snd.play("achieve");
    } catch (e) {}
  }
  function showNext() {
    if (showing || !queue.length || !document.body) return;
    var a = queue.shift();
    showing = true;
    css();
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "gn-ach-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.innerHTML = "";
    var medal = document.createElement("span"); medal.className = "gn-ach-medal"; medal.textContent = a.icon;
    var box = document.createElement("span"); box.className = "gn-ach-text";
    var kick = document.createElement("span"); kick.className = "gn-ach-kick"; kick.textContent = "Achievement unlocked";
    var nm = document.createElement("span"); nm.className = "gn-ach-name"; nm.textContent = a.name;
    box.appendChild(kick); box.appendChild(nm);
    toastEl.appendChild(medal); toastEl.appendChild(box);
    toastEl.setAttribute("data-id", a.id);
    void toastEl.offsetWidth;
    toastEl.className = "gn-ach-toast is-in";
    chime();
    try { if (window.GnLife && window.GnLife.vibe) window.GnLife.vibe([20, 40, 20]); } catch (e) {}
    setTimeout(function () {
      if (toastEl) toastEl.className = "gn-ach-toast";
      setTimeout(function () { showing = false; showNext(); }, 450);
    }, 2800);
  }

  /* ---------- public ---------- */

  function list() {
    return ACH.map(function (a) {
      var got = store.u[a.id] || 0;
      return { id: a.id, game: a.game, hard: !!a.hard, gameName: GAMES[a.game], name: a.name, text: a.text, icon: a.icon, n: a.n, progress: got ? a.n : Math.min(a.n, store.c[a.id] || 0), unlocked: got };
    });
  }

  root.GNAchieve = {
    event: event,
    unlock: function (id) { var f = unlockOne(id); write(owner, store); announce(f); return f.length > 0; },
    list: list,
    games: GAMES,
    order: ORDER,
    total: function () { return ACH.length; },
    count: count,
    isGuest: function () { return owner.charAt(0) === "g"; },
    owner: function () { return owner; },
    guestId: guestId,
    link: link,
    unlink: unlink,
    onUnlock: function (fn) { unlockFns.push(fn); },
    onChange: function (fn) { changeFns.push(fn); },
    quiet: function (on) { quiet = !!on; }
  };

  /* ---------- boot ---------- */

  function sibling(file) {
    var tags = document.getElementsByTagName("script"), i, src;
    for (i = 0; i < tags.length; i++) {
      src = tags[i].getAttribute("src") || "";
      if (/gn-achieve\.js(\?|$)/.test(src)) return src.replace(/gn-achieve\.js(\?.*)?$/, file);
    }
    return "";
  }
  function boot() {
    if (!root.GnSound && !document.getElementById("gn-ach-snd")) {
      var url = sibling("gn-sound.js");
      if (url) {
        var s = document.createElement("script");
        s.id = "gn-ach-snd";
        s.src = url;
        (document.head || document.documentElement).appendChild(s);
      }
    }
    if (root.HubStats && root.HubStats.onChange) {
      root.HubStats.onChange(fromStats);
      try { fromStats(root.HubStats.present()); } catch (e) {}
    }
    refreshOwner();
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      refreshOwner();
      if (tries > 20 || (root.HubAuth && root.HubAuth.snapshot && root.HubAuth.snapshot().uid)) clearInterval(timer);
    }, 1000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(this);
