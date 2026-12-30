/* House rules for a Game Night room. window.GnHouse.
   One panel on the TV picker and the host phone. Games read the same
   object: family filter, timer multiplier, read-aloud, unique names, kick.

   Stored at rooms/{code}/house. The room write rule already allows the
   host and the TV to add a child there (no $other deny on the room),
   so database.rules.json stays as it is. A modified client could still
   write that child; honest phones and the TV obey the host.

   Device defaults live in localStorage "gn-house" (not the kick list).
   ES5: TV pages run on older Chromium. */
(function (root) {
  var KEY = "gn-house";
  var TIMERS = [1, 1.5, 2];
  var TIMER_NAME = { 1: "Normal", 1.5: "Relaxed", 2: "Extra" };
  /* Obviously adult lines that shipped without a flag. Games that already
     mark an item (mature, flag "m"/"adult", kids:false, genre "notkids")
     are skipped too. The word list is narrow on purpose. */
  var ADULT = /\b(strip\s*clubs?|porn(?:ography)?|nudes?|naked|orgasm|sex\s*toy|one[- ]night[- ]stand|hook[- ]?up|whiskey|vodka|tequila|beer\s*pong)\b/i;
  var LINES = {
    trivia: [
      "which movie features the quote frankly my dear i don't give a damn",
      "in the sopranos what is the name of the strip club tony runs from"
    ],
    close: [
      "how old was i at my first kiss"
    ]
  };

  var state = null;
  var hooks = null;
  var openMode = "";
  var focus = 0;
  var rows = [];
  var err = "";
  var said = "";
  var readTimer = 0;
  var saving = 0;

  function defaults() {
    return { v: 1, family: true, timer: 1, read: false, unique: true, kick: {} };
  }

  function timerOf(v) {
    if (v === 2 || v === "2" || v === "extra") return 2;
    if (v === 1.5 || v === "1.5" || v === "relaxed") return 1.5;
    return 1;
  }

  function normalize(raw) {
    var kick = {};
    var src, k;
    raw = raw && typeof raw === "object" ? raw : {};
    src = raw.kick;
    if (src && typeof src === "object") {
      for (k in src) if (src.hasOwnProperty(k) && src[k]) kick[k] = String(src[k] === true ? k : src[k]).slice(0, 16);
    }
    return {
      v: 1,
      family: raw.family !== false && raw.family !== 0,
      timer: timerOf(raw.timer),
      read: raw.read === true || raw.read === 1,
      unique: raw.unique !== false && raw.unique !== 0,
      kick: kick
    };
  }

  function loadLocal() {
    try {
      var raw = JSON.parse(root.localStorage.getItem(KEY) || "null");
      if (!raw || typeof raw !== "object") return defaults();
      var next = normalize(raw);
      next.kick = {};
      return next;
    } catch (e) {
      return defaults();
    }
  }

  function saveLocal(next) {
    try {
      root.localStorage.setItem(KEY, JSON.stringify({
        v: 1, family: !!next.family, timer: timerOf(next.timer), read: !!next.read, unique: next.unique !== false
      }));
    } catch (e) {}
  }

  state = loadLocal();

  function rules() { return state; }
  function adopt(house) {
    if (!house || typeof house !== "object") return state;
    state = normalize(house);
    return state;
  }
  function forRoom() {
    var next = loadLocal();
    next.kick = {};
    return next;
  }
  function mul() { return timerOf(state.timer); }
  function scaleMs(ms) {
    var n = Math.round(Number(ms) * mul());
    return n >= 0 ? n : 0;
  }
  function scaleSec(sec) {
    var n = Number(sec);
    if (!(n > 0)) return 0;
    return Math.max(1, Math.round(n * mul()));
  }
  function familyOn() { return state.family !== false; }

  function normText(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/^\s+|\s+$/g, "");
  }
  function nameKey(name) {
    return String(name || "").toLowerCase().replace(/[\u0000-\u001f.#$[\]/]/g, "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 16);
  }

  function flagged(game, text, item) {
    var n, list, i;
    if (item && (item.mature === true || item.mature === 1 || item.flag === "m" || item.flag === "adult" || item.kids === false)) return true;
    if (item && item.genre === "notkids") return true;
    if (ADULT.test(String(text || ""))) return true;
    n = normText(text);
    if (!n) return false;
    list = LINES[game] || [];
    for (i = 0; i < list.length; i++) {
      if (n.indexOf(list[i]) !== -1) return true;
    }
    return false;
  }
  function allow(game, text, item) {
    if (!familyOn()) return true;
    return !flagged(game, text, item);
  }

  /* "" ok, "taken", or "kicked". uid may keep its own name. */
  function blockJoin(name, players, uid, house) {
    var key, id, row;
    if (house && typeof house === "object") adopt(house);
    key = nameKey(name);
    if (!key) return "taken";
    if (state.kick && state.kick[key]) return "kicked";
    if (state.unique === false) return "";
    players = players || {};
    for (id in players) {
      if (!players.hasOwnProperty(id) || id === uid) continue;
      row = players[id];
      if (row && row.name && nameKey(row.name) === key) return "taken";
    }
    return "";
  }

  function esc(t) {
    return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function ico(kind) {
    var p = "";
    if (kind === "house") p = '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 11.5 12 4l8 7.5V20H4z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M10 20v-6h4v6"/>';
    else if (kind === "clock") p = '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 8v5l3 2"/>';
    else if (kind === "voice") p = '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 10v4h3l5 4V6L7 10z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a6.5 6.5 0 0 1 0 10"/>';
    else if (kind === "people") p = '<circle cx="9" cy="9" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="9.5" r="1.8" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4.5 18c.6-2.4 2.4-3.6 4.5-3.6S13 15.6 13.6 18M13 18c.3-1.6 1.4-2.6 3-2.6 1.4 0 2.4.8 2.9 2.2"/>';
    else if (kind === "door") p = '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M6 4h8v16H6z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M14 12h5M17 10l2 2-2 2"/><circle cx="12.2" cy="12" r="0.8" fill="currentColor"/>';
    else p = '<rect x="5" y="3" width="14" height="18" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M8 8h8M8 12h8M8 16h5"/>';
    return '<svg class="gnr-ico" viewBox="0 0 24 24" aria-hidden="true">' + p + "</svg>";
  }

  function ensureCss() {
    if (!root.document || document.getElementById("gn-house-css")) return;
    var link = document.createElement("link");
    var scripts = document.getElementsByTagName("script");
    var i, src, href;
    href = "gn-house.css";
    for (i = 0; i < scripts.length; i++) {
      src = scripts[i].getAttribute("src") || "";
      if (/gn-house\.js(\?|$)/.test(src)) {
        href = src.replace(/gn-house\.js(\?.*)?$/, "gn-house.css");
        break;
      }
    }
    link.id = "gn-house-css";
    link.rel = "stylesheet";
    link.href = href;
    (document.head || document.documentElement).appendChild(link);
  }

  function people(room) {
    var out = [];
    var p = (room && room.players) || {};
    var id;
    for (id in p) {
      if (p.hasOwnProperty(id) && p[id] && p[id].name) {
        if (root.GnPlayers && root.GnPlayers.listed && !root.GnPlayers.listed(p[id], Date.now())) continue;
        out.push({ id: id, name: String(p[id].name), joined: p[id].joined || 0, host: !!(room && room.hostId === id) });
      }
    }
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.id < b.id ? -1 : 1); });
    return out;
  }

  /* Same order and colors as the room chips on the TV and the lobby. */
  function seatColor(i) {
    var colors = ["#ff8a5b", "#7ad0ff", "#c9a6ff", "#ffd166", "#7be0a8", "#ff8fb1", "#9bb4ff", "#f4a261"];
    return colors[i % colors.length];
  }
  function buildRows() {
    var room = hooks && hooks.room ? hooks.room() : null;
    var list = [{ k: "family" }, { k: "timer" }, { k: "read" }, { k: "unique" }];
    var who = people(room);
    var kick = state.kick || {};
    var counts = {};
    var seq = {};
    var i, key;
    for (i = 0; i < who.length; i++) {
      key = nameKey(who[i].name);
      counts[key] = (counts[key] || 0) + 1;
    }
    for (i = 0; i < who.length; i++) {
      if (who[i].host) continue;
      key = nameKey(who[i].name);
      seq[key] = (seq[key] || 0) + 1;
      list.push({ k: "kick", pid: who[i].id, name: who[i].name, n: seq[key], many: counts[key] > 1, color: seatColor(i) });
    }
    for (key in kick) if (kick.hasOwnProperty(key) && kick[key]) list.push({ k: "invite", key: key, name: String(kick[key]) });
    list.push({ k: "back" });
    rows = list;
    if (focus > rows.length - 1) focus = rows.length - 1;
    if (focus < 0) focus = 0;
  }

  function rowHtml(row, i) {
    var on = i === focus ? " is-on" : "";
    var sub, val, picks, t, set;
    if (row.k === "family") {
      val = state.family ? "On" : "Off";
      return '<button type="button" class="gnr-row' + on + '" data-i="' + i + '">' + ico("house") +
        '<span class="gnr-lab">Family filter</span><span class="gnr-val">' + val + '</span><span class="gnr-sub">Skip mature questions</span></button>';
    }
    if (row.k === "timer") {
      picks = "";
      for (t = 0; t < TIMERS.length; t++) {
        set = state.timer === TIMERS[t] ? " is-set" : "";
        picks += '<button type="button" class="gnr-pick' + set + '" data-timer="' + TIMERS[t] + '">' + TIMER_NAME[TIMERS[t]] + "</button>";
      }
      return '<div class="gnr-row' + on + '" data-i="' + i + '" tabindex="0">' + ico("clock") +
        '<span class="gnr-lab">Timers</span><span class="gnr-sub">Longer turns and answers</span><span class="gnr-picks">' + picks + "</span></div>";
    }
    if (row.k === "read") {
      val = state.read ? "On" : "Off";
      return '<button type="button" class="gnr-row' + on + '" data-i="' + i + '">' + ico("voice") +
        '<span class="gnr-lab">Read aloud</span><span class="gnr-val">' + val + '</span><span class="gnr-sub">The host reads prompts</span></button>';
    }
    if (row.k === "unique") {
      val = state.unique ? "On" : "Off";
      return '<button type="button" class="gnr-row' + on + '" data-i="' + i + '">' + ico("people") +
        '<span class="gnr-lab">No duplicate names</span><span class="gnr-val">' + val + "</span></button>";
    }
    if (row.k === "kick") {
      return '<button type="button" class="gnr-row' + on + '" data-i="' + i + '">' + ico("door") +
        '<i class="gnr-dot" style="background:' + row.color + '"></i>' +
        '<span class="gnr-lab">Remove ' + esc(row.name) + (row.many ? " (" + row.n + ")" : "") + "</span></button>";
    }
    if (row.k === "invite") {
      return '<button type="button" class="gnr-row' + on + '" data-i="' + i + '">' + ico("people") +
        '<span class="gnr-lab">Invite ' + esc(row.name) + " back</span></button>";
    }
    return '<button type="button" class="gnr-row' + on + '" data-i="' + i + '"><span class="gnr-lab">Back</span></button>';
  }

  function paint() {
    var rootEl = document.getElementById("gnr");
    var box, html, i;
    if (!rootEl) return;
    buildRows();
    box = rootEl.querySelector(".gnr-body");
    html = "";
    for (i = 0; i < rows.length; i++) html += rowHtml(rows[i], i);
    if (box) box.innerHTML = html;
    var note = rootEl.querySelector(".gnr-err");
    if (note) note.textContent = err || "";
    var cur = box && box.querySelector(".gnr-row.is-on");
    if (cur && openMode === "tv") {
      try { cur.focus(); } catch (e) {}
    }
  }

  function fail(msg) { err = msg || "Couldn't save rules."; paint(); }

  function kickSame(a, b) {
    var k;
    a = a || {};
    b = b || {};
    for (k in a) if (a.hasOwnProperty(k) && a[k] !== b[k]) return false;
    for (k in b) if (b.hasOwnProperty(k) && a[k] !== b[k]) return false;
    return true;
  }

  function persist(next, part) {
    var prev = state;
    var patchOut = { v: 1 };
    var k;
    state = normalize(next);
    saveLocal(state);
    err = "";
    paint();
    if (!hooks) return;
    if (part && typeof part === "object") {
      for (k in part) if (part.hasOwnProperty(k)) patchOut[k] = state[k];
    } else {
      if (!prev || prev.family !== state.family) patchOut.family = state.family;
      if (!prev || prev.timer !== state.timer) patchOut.timer = state.timer;
      if (!prev || prev.read !== state.read) patchOut.read = state.read;
      if (!prev || prev.unique !== state.unique) patchOut.unique = state.unique;
      if (!prev || !kickSame(prev.kick, state.kick)) patchOut.kick = state.kick;
    }
    saving += 1;
    function done() { saving = Math.max(0, saving - 1); }
    if (hooks.savePatch) {
      hooks.savePatch(patchOut).then(done, function () { done(); fail("Couldn't save rules."); });
      return;
    }
    if (!hooks.save) { done(); return; }
    hooks.save(state).then(done, function () { done(); fail("Couldn't save rules."); });
  }

  function patch(part) {
    var next = normalize(state);
    var k;
    for (k in part) if (part.hasOwnProperty(k)) next[k] = part[k];
    persist(next, part);
  }

  function nudgeTimer(dir) {
    var i = 0;
    var at = 0;
    for (i = 0; i < TIMERS.length; i++) if (TIMERS[i] === state.timer) at = i;
    at = (at + dir + TIMERS.length) % TIMERS.length;
    patch({ timer: TIMERS[at] });
  }

  function kick(row) {
    var key = nameKey(row.name);
    var next;
    if (!key || !hooks || !hooks.drop) return;
    next = normalize(state);
    next.kick[key] = String(row.name).slice(0, 16);
    state = next;
    saveLocal(state);
    saving += 1;
    var saveKick = hooks.savePatch
      ? hooks.savePatch({ kick: state.kick, v: 1 })
      : hooks.save(state);
    saveKick.then(function () {
      saving = Math.max(0, saving - 1);
      return hooks.drop(row.pid);
    }).then(function () { err = ""; paint(); }, function () { saving = Math.max(0, saving - 1); fail("Couldn't remove that player."); });
  }

  function invite(row) {
    var next = normalize(state);
    delete next.kick[row.key];
    persist(next);
  }

  function act(row) {
    if (!row) return;
    if (row.k === "family") patch({ family: !state.family });
    else if (row.k === "timer") nudgeTimer(1);
    else if (row.k === "read") patch({ read: !state.read });
    else if (row.k === "unique") patch({ unique: !state.unique });
    else if (row.k === "kick") kick(row);
    else if (row.k === "invite") invite(row);
    else if (row.k === "back") close();
  }

  function shell() {
    ensureCss();
    var el = document.getElementById("gnr");
    if (el) return el;
    el = document.createElement("div");
    el.id = "gnr";
    el.className = "gnr";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "House rules");
    el.innerHTML = '<div class="gnr-card"><h2>' + ico("rules") + "House rules</h2><div class=\"gnr-body\"></div><p class=\"gnr-err\" role=\"status\"></p></div>";
    el.addEventListener("click", function (ev) {
      var t = ev.target;
      var timer, rowEl, idx;
      if (ev.stopPropagation) ev.stopPropagation();
      while (t && t !== el && !(t.getAttribute && (t.getAttribute("data-timer") || t.getAttribute("data-i") != null))) t = t.parentNode;
      if (!t || t === el) { if (ev.target === el) close(); return; }
      timer = t.getAttribute && t.getAttribute("data-timer");
      if (timer) { patch({ timer: timerOf(timer) }); return; }
      rowEl = t;
      idx = parseInt(rowEl.getAttribute("data-i"), 10);
      if (idx >= 0) { focus = idx; act(rows[idx]); }
    });
    document.body.appendChild(el);
    return el;
  }

  function open(mode) {
    var el;
    if (!document.body) return;
    openMode = mode;
    focus = 0;
    err = "";
    el = shell();
    el.className = "gnr gnr-" + (mode === "tv" ? "tv" : "phone");
    el.hidden = false;
    paint();
  }
  function close() {
    var el = document.getElementById("gnr");
    openMode = "";
    if (el) el.hidden = true;
    if (hooks && hooks.refocus) hooks.refocus();
  }
  function isOpen() { return !!openMode; }

  function tvKey(name) {
    if (openMode !== "tv") return false;
    if (name === "up") focus = Math.max(0, focus - 1);
    else if (name === "down") focus = Math.min(rows.length - 1, focus + 1);
    else if (name === "left" && rows[focus] && rows[focus].k === "timer") nudgeTimer(-1);
    else if (name === "right" && rows[focus] && rows[focus].k === "timer") nudgeTimer(1);
    else if (name === "ok") act(rows[focus]);
    else if (name === "back") close();
    if (openMode === "tv") paint();
    return true;
  }

  function onRoom(room) {
    if (saving) {
      if (openMode) paint();
      return;
    }
    if (room && room.house) adopt(room.house);
    if (openMode) paint();
  }

  function attachTv(api) { hooks = api || {}; }
  function mountPhone(api) {
    var btn;
    hooks = api || hooks || {};
    ensureCss();
    if (!api || !api.anchor) return;
    btn = document.getElementById("gnr-open");
    if (!api.host) {
      if (btn) btn.hidden = true;
      if (openMode === "phone") close();
      return;
    }
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.id = "gnr-open";
      btn.className = "gnr-open";
      btn.innerHTML = ico("rules") + "House rules";
      btn.addEventListener("click", function (ev) {
        if (ev.preventDefault) ev.preventDefault();
        if (ev.stopPropagation) ev.stopPropagation();
        open("phone");
      });
      if (api.anchor.firstChild) api.anchor.insertBefore(btn, api.anchor.firstChild);
      else api.anchor.appendChild(btn);
    }
    btn.hidden = false;
  }

  function showKicked(name) {
    var el, who;
    ensureCss();
    if (!document.body) return;
    el = document.getElementById("gn-kicked");
    if (!el) {
      el = document.createElement("div");
      el.id = "gn-kicked";
      el.setAttribute("role", "alertdialog");
      el.setAttribute("aria-label", "Removed from the room");
      document.body.appendChild(el);
    }
    who = String(name || "You");
    el.innerHTML = '<div class="gnk-card">' + ico("door").replace("gnr-ico", "gnk-ico") +
      "<h2>Removed</h2><p>" + esc(who) + " is out of this room. That name stays out until the host invites them back.</p></div>";
    el.hidden = false;
  }
  function hideKicked() {
    var el = document.getElementById("gn-kicked");
    if (el) el.hidden = true;
  }
  function kickedShown() {
    var el = document.getElementById("gn-kicked");
    return !!(el && !el.hidden);
  }

  function showReading() {
    var el;
    ensureCss();
    if (!document.body) return;
    el = document.getElementById("gn-reading");
    if (!el) {
      el = document.createElement("div");
      el.id = "gn-reading";
      el.setAttribute("role", "status");
      el.innerHTML = ico("voice") + "Reading";
      document.body.appendChild(el);
    }
    el.hidden = false;
    clearTimeout(readTimer);
    readTimer = setTimeout(function () { if (el) el.hidden = true; }, 8000);
  }

  /* The voice host reads a prompt. Clips exist only for intros, so a
     question uses speechSynthesis. The TV still shows "Reading". */
  function say(text) {
    var line, u;
    line = String(text || "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    if (!line) return;
    if (!state.read) { said = ""; return; }
    if (line === said) return;
    said = line;
    showReading();
    try {
      if (!root.speechSynthesis || !root.SpeechSynthesisUtterance) return;
      root.speechSynthesis.cancel();
      u = new root.SpeechSynthesisUtterance(line);
      u.lang = "en-US";
      u.rate = 1;
      root.speechSynthesis.speak(u);
    } catch (e) {}
  }

  root.GnHouse = {
    defaults: defaults,
    rules: rules,
    adopt: adopt,
    forRoom: forRoom,
    mul: mul,
    scaleMs: scaleMs,
    scaleSec: scaleSec,
    family: familyOn,
    allow: allow,
    blockJoin: blockJoin,
    nameKey: nameKey,
    say: say,
    showKicked: showKicked,
    hideKicked: hideKicked,
    kickedShown: kickedShown,
    attachTv: attachTv,
    mountPhone: mountPhone,
    openTv: function () { open("tv"); },
    openPhone: function () { open("phone"); },
    close: close,
    isOpen: isOpen,
    tvKey: tvKey,
    onRoom: onRoom,
    timerName: function () { return TIMER_NAME[timerOf(state.timer)] || "Normal"; }
  };
})(typeof window !== "undefined" ? window : this);
