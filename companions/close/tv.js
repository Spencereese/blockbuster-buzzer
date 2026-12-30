/* Close Enough: the TV view.
   ES5 on purpose (old TV Chromium 65, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV shows the question, the timer,
   who has locked in, and the animated reveal. It also runs due game steps
   (engine.js tick in a transaction) so a backgrounded host never stalls
   play. Opening this page with no room makes one (rooms/{code}/tvId).
   ?via=cast|airplay|firetv|browser works like the other TV pages. */
(function () {
  "use strict";

  /* Keep in sync with firebaseConfig in auth.js. */
  var CONFIG = {
    apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
    authDomain: "game-night-hub-sr.firebaseapp.com",
    databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
    projectId: "game-night-hub-sr",
    appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
    messagingSenderId: "364430667607"
  };
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var GAME = "close";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, wheel: 1, charades: 1, doodle: 1, punchline: 1, wtj: 1, dialin: 1, lobby: 1 };
  var E = window.CloseEngine;
  var PK = window.CloseEnoughPacks;
  var ROUND_OPTS = [5, 8, 10, 12];

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-lobby", "tv-code-big", "tv-count",
    "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-gear", "ce-gear", "ce-opt-pack", "ce-opt-rounds", "ce-opt-tw",
    "ce-cfg", "tv-game", "ce-round", "ce-clock", "ce-type", "ce-stage", "ce-timer", "ce-timer-bar", "ce-board", "tv-over",
    "ce-winner", "ce-final", "tv-again", "tv-again-note", "ce-confetti", "tv-next", "tv-home",
    "ce-over-show"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var S = null;
  var sRaw = "";
  var uid = "";
  var creating = false;
  var qrFor = "";
  var startAsked = 0;
  var ROOM_KEY = "gn-close-tv-room";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setHtml(el, html) { if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function show(el, on) { if (!el) return; if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", ""); }
  function hasClass(el, c) { return (" " + el.className + " ").indexOf(" " + c + " ") !== -1; }
  function addClass(el, c) { if (el && !hasClass(el, c)) el.className += " " + c; }
  function delClass(el, c) { if (el && hasClass(el, c)) el.className = (" " + el.className + " ").replace(" " + c + " ", " ").replace(/^\s+|\s+$/g, ""); }
  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "").slice(0, 16);
    return name || "Player";
  }
  function serverNow() { return Date.now() + offset; }

  function useEmulator() {
    var host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) { return param("emu") === "1"; }
  }
  var EMU = useEmulator();
  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  if (VIA) document.body.className += " via-" + VIA + (NOINPUT ? " is-noinput" : "");
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }
  function emuQuery() { return EMU ? "&emu=1" : ""; }
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function joinUrl(roomCode) { return baseDir() + "?room=" + roomCode + emuQuery(); }

  var SCREENS = ["tv-msg", "tv-lobby", "tv-game", "tv-over"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], !NOINPUT);
  }
  function message(text) { setText(els["tv-msg-text"], text); show(els["tv-home"], false); screen("tv-msg"); }

  /* Inline SVG QR, not canvas (blank canvas QR on Fire TV WebView 66). */
  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function" || qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount(), quiet = 4, total = count + quiet * 2, d = "";
    for (var r = 0; r < count; r++) for (var c = 0; c < count; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    box.setAttribute("data-url", text);
    qrFor = text;
  }

  /* ---------- data ---------- */

  function node() { return (room && room.close) || {}; }
  function gNode() { return node().g || {}; }
  function cfg() { return E.cleanCfg(node().cfg); }
  function players() {
    var out = [];
    var list = (room && room.players) || {};
    Object.keys(list).forEach(function (pid) {
      var row = list[pid] || {};
      if (!row.name) return;
      out.push({ pid: pid, name: cleanName(row.name), joined: typeof row.joined === "number" ? row.joined : 0,
        av: typeof row.av === "number" && row.av >= 0 && row.av < E.AVATARS.length ? row.av : 0, off: row.on === false });
    });
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.pid < b.pid ? -1 : 1); });
    return out;
  }
  function joinOrder() { var l = players(), o = []; for (var i = 0; i < l.length; i++) o.push(l[i].pid); return o; }
  function nameOf(pid) { var row = room && room.players && room.players[pid]; return row && row.name ? cleanName(row.name) : "Someone"; }
  function avOf(pid) {
    var list = players(), i, seen = {}, clash = false;
    for (i = 0; i < list.length; i++) {
      if (seen[list[i].av]) clash = true;
      seen[list[i].av] = true;
    }
    if (clash) {
      for (i = 0; i < list.length; i++) if (list[i].pid === pid) return E.AVATARS[i % E.AVATARS.length];
    }
    var row = room && room.players && room.players[pid];
    var av = row && typeof row.av === "number" ? row.av : 0;
    return E.AVATARS[av] || E.AVATARS[0];
  }
  function parseState() {
    var raw = gNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }

  /* Any device runs due steps; the TV is one of them.
     Transactions only run when a step is actually due, so a quiet
     round does not write rooms/{code}/close/g every half second. */
  var tickBusy = false;
  var previewing = false;
  function tickOpts() {
    var n = node();
    return { order: joinOrder(), ins: n["in"] || {}, sabs: n.sab || {}, cfg: n.cfg, life: room.life || {} };
  }
  function tickClose() {
    if (previewing || !roomRef || tickBusy || !room) return;
    if (window.GnLife && window.GnLife.paused()) return;
    if (room.life && room.life.closed) return;
    var g = gNode();
    var opts = tickOpts();
    if (!E.stepDue(g, serverNow(), opts)) return;
    tickBusy = true;
    var now = serverNow();
    roomRef.child("close/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, now, opts);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }

  /* ---------- sound ---------- */

  var heardId = -1;
  var lastBeep = 0;
  function sounds() {
    var snd = window.GnSound;
    if (!snd || !S) return;
    var e = S.e || {};
    if (e.id && e.id !== heardId) {
      var first = heardId === -1;
      heardId = e.id;
      if (!first) {
        if (e.k === "round" || e.k === "start") {
          snd.play("ding", 2);
          if (snd.nextBed) snd.nextBed();
        }
        else if (e.k === "open" || e.k === "tell") snd.play("timer");
        else if (e.k === "all") snd.play("correct");
        else if (e.k === "over") snd.play("fanfare");
        else if (e.k === "skip") snd.play("miss");
      }
    }
    if ((S.ph === "guess" || S.ph === "tell") && S.dl) {
      var left = Math.ceil((S.dl - serverNow()) / 1000);
      if (left > 0 && left <= 5 && left !== lastBeep) { lastBeep = left; snd.play("tick"); }
    }
  }

  /* ---------- render ---------- */

  var paintKey = "";
  function lockSig() {
    if (!S || (S.ph !== "guess" && S.ph !== "tell")) return "";
    var ins = node()["in"] || {};
    var ids = [];
    for (var p in ins) if (ins.hasOwnProperty(p) && ins[p] && ins[p].q === S.id) ids.push(p);
    ids.sort();
    return ids.join(",");
  }
  function render(force) {
    if (!room) return;
    parseState();
    noteMonty();
    sounds();
    var stage = gNode().stage || "lobby";
    var g = gNode();
    var list = players();
    var presence = "";
    for (var pi = 0; pi < list.length; pi++) presence += list[pi].pid + (list[pi].off ? "0" : "1");
    var stamp = (g.a || 0) + "|" + stage + "|" + (S && S.ph) + "|" + (S && S.id) + "|" + (S && S.link) + "|" + presence + "|" + lockSig() + "|" + (room.hostId || "") + "|" + cfg().pack + "|" + cfg().rounds + "|" + cfg().tw;
    if (!force && stamp === paintKey && stage === "play") { renderTimer(); paintNext(); return; }
    paintKey = stamp;
    setText(els["tv-room"], "Room " + code);
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    confetti(stage === "over" && !!S);
    tellShell(false);
    noteCloseNight(stage);
  }

  function noteCloseNight(stage) {
    var res, rows, i, r, dist, best, places, order, key;
    if (!window.GNNight || !S || S.kind === "road") return;
    res = S.res;
    rows = res && res.rows || [];
    best = null;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (typeof r.off === "number" && !r.over) dist = Math.abs(r.off);
      else if (typeof r.tot === "number" && typeof res.total === "number" && !r.over) dist = Math.abs(res.total - r.tot);
      else continue;
      if (!best || dist < best.dist) best = { dist: dist, name: nameOf(r.p) };
    }
    if (best) window.GNNight.noteMoment("close", { kind: "close", name: best.name, dist: best.dist });
    if (stage !== "over") return;
    order = E.ranked(S);
    places = [];
    for (i = 0; i < order.length; i++) places.push({ name: nameOf(order[i]), score: (S.sc || {})[order[i]] || 0 });
    key = "close:" + code + ":" + (gNode().a || 0) + ":" + (S.n || 0);
    if (window.GNNight.finish({ game: "close", title: "Close Enough", key: key, places: places }) && db) window.GNNight.publish(db, code);
  }

  function cfgLine(c) {
    return "<b>" + esc(PK.names[c.pack]) + "</b> \u00b7 " + c.rounds + " rounds \u00b7 Twists " + (c.tw ? "on" : "off");
  }
  function renderLobby() {
    var list = players().filter(function (p) {
      var row = room && room.players && room.players[p.pid];
      return !window.GnPlayers || !row || window.GnPlayers.listed(row, serverNow());
    });
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" : "Waiting for players");
    var chips = "";
    for (var i = 0; i < list.length; i++) {
      chips += '<li class="tv-chip"><i style="background:' + E.AVATARS[list[i].av] + '"></i>' + esc(list[i].name) +
        (room.hostId === list[i].pid ? " \u00b7 host" : "") + "</li>";
    }
    setHtml(els["tv-chips"], chips);
    var c = cfg();
    setHtml(els["ce-cfg"], cfgLine(c));
    setText(els["ce-opt-pack"], "Pack: " + PK.names[c.pack]);
    setText(els["ce-opt-rounds"], "Rounds: " + c.rounds);
    setText(els["ce-opt-tw"], "Twists: " + (c.tw ? "On" : "Off"));
    paintStart(list, els["tv-start"], els["tv-start-note"]);
  }
  function paintStart(list, btn, note) {
    var g = gNode();
    var pending = startAsked && g.start && g.start >= startAsked - 5000;
    var text = "";
    if (!list.length) text = "Scan the code to join";
    else if (list.length < 2) text = "Need 2 or more players";
    else if (pending) text = "Starting\u2026";
    else text = NOINPUT ? "The host starts from their phone" : "";
    btn.disabled = list.length < 2 || !!pending;
    setText(note, text);
    if (btn.disabled && document.activeElement === btn) { try { btn.blur(); } catch (e) {} }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body) && !NOINPUT) { try { btn.focus(); } catch (e2) {} }
  }

  function paintNext() {
    var btn = els["tv-next"];
    if (!btn) return;
    var on = !NOINPUT && S && (S.ph === "intro" || S.ph === "reveal" || S.ph === "board") && stageNow() === "play";
    show(btn, on);
  }
  function askAdvance() {
    if (!roomRef || !S) return;
    var now = serverNow();
    if (previewing) return;
    var opts = { order: joinOrder(), ins: node()["in"] || {}, sabs: node().sab || {}, cfg: cfg(), life: (room && room.life) || {}, rng: Math.random, adv: true };
    tickBusy = true;
    roomRef.child("close/g").transaction(function (cur) {
      if (!cur) return cur;
      var res = E.tick(cur, now, opts);
      return res.changed ? res.g : undefined;
    }, function () { tickBusy = false; render(true); }, false);
  }

  var BLURB = {
    guess: "Lock a number. An exact hit pays extra.",
    range: "Set a low and a high. The tightest range that holds the answer wins.",
    hilo: "Higher or lower than the number up here. A streak pays more.",
    show: ""
  };
  function typeName() {
    if (!S) return "";
    if (S.q && S.q.fam && S.rt === "guess") return "Your Family";
    var n = E.NAMES[S.rt] || "";
    if (S.rt === "hilo" && S.ph !== "intro") n += " \u00b7 " + (S.link + 1) + " of " + E.HILO_LINKS;
    return n;
  }

  var stageKey = "";
  function renderGame() {
    setText(els["ce-round"], (S.rt === "show" ? "Final round" : "Round " + S.r + " of " + S.n));
    setText(els["ce-type"], S.ph === "intro" ? "" : typeName());
    var key = S.r + "|" + S.ph + "|" + S.id + "|" + S.link;
    if (key !== stageKey) {
      var prev = stageKey;
      var keep = S.ph === "board" && prev === [S.r, "reveal", S.id, S.link].join("|") && $("ce-rv");
      stageKey = key;
      if (keep) {
        addClass(els["ce-stage"], "is-board");
        addClass($("ce-say"), "is-in");
        addClass($("ce-ans"), "is-in");
        finishReveal(S.res);
      } else {
        delClass(els["ce-stage"], "is-board");
        clearReveal();
        var html = "";
        if (S.ph === "intro") html = introHtml();
        else if (S.ph === "tell") html = tellHtml();
        else if (S.ph === "guess") { html = questionHtml(); if (window.GnHouse && S.q) window.GnHouse.say(S.rt === "show" && S.q.parts ? S.q.parts.map(function (part) { return part.q; }).join(". ") : (S.q.text || "")); }
        else if (S.ph === "reveal" || S.ph === "board") html = '<div class="ce-reveal" id="ce-rv"></div>';
        els["ce-stage"].innerHTML = html;
        if (S.ph === "reveal" || S.ph === "board") runReveal();
        if (S.ph === "board") addClass(els["ce-stage"], "is-board");
      }
    }
    renderTimer();
    renderBoard();
    paintNext();
  }

  function introHtml() {
    var name = E.NAMES[S.rt];
    var blurb = BLURB[S.rt];
    if (S.pk === "family" && (S.rt === "guess" || S.rt === "range")) {
      if (S.rt === "guess") name = "Your Family";
      blurb = "One of you answers a question about yourself. Everyone else " + (S.rt === "range" ? "bets a range." : "guesses. Closest without going over.");
    }
    if (S.rt === "show") {
      var f = S.fin || [];
      blurb = esc(nameOf(f[0])) + " and " + esc(nameOf(f[1])) + " each guess three numbers. Closest total without going over wins big." +
        (S.o.length > 2 ? " Everyone else: back a finalist." : "");
      return '<div class="ce-intro"><p class="ce-rn">Final round</p><h2>' + esc(name) + "</h2><p>" + blurb + "</p></div>";
    }
    return '<div class="ce-intro"><p class="ce-rn">Round ' + S.r + "</p><h2>" + esc(name) + "</h2><p>" + esc(blurb) + "</p></div>";
  }
  function tellHtml() {
    return '<div class="ce-card ce-tell"><p class="ce-k">Your Family</p><p class="ce-q">' + esc(nameOf(S.q.teller)) +
      " is picking a question about themselves\u2026</p><p class=\"ce-u\">They type a true number on their phone. No peeking.</p></div>";
  }
  function questionHtml() {
    var q = S.q || {};
    if (S.rt === "show") {
      var f = S.fin || [];
      var parts = "";
      for (var i = 0; i < q.parts.length; i++) parts += '<li><i>' + (i + 1) + "</i><span>" + esc(q.parts[i].q) + "</span><b></b></li>";
      return '<div class="ce-card"><p class="ce-k">The Showcase</p><p class="ce-vs">' + esc(nameOf(f[0])) + "<em>vs</em>" + esc(nameOf(f[1])) +
        '</p><ol class="ce-parts">' + parts + '</ol><p class="ce-u">Your total is what counts. Don\'t go over.</p></div>';
    }
    var kicker = q.fam ? esc(nameOf(q.teller)) + " asks" : esc(E.NAMES[S.rt]);
    var text = q.text || "";
    var extra = "";
    if (S.rt === "hilo") extra = '<p class="ce-hl">Higher or lower than</p><p><span class="ce-dec">' + esc(E.hiloLabel(q)) + "</span></p>";
    else if (S.rt === "range") extra = '<p class="ce-u">Set a low and a high on your phone' + (q.u ? " (" + esc(q.u) + ")" : "") + ".</p>";
    else if (q.u) extra = '<p class="ce-u">Answer in ' + esc(q.u) + "</p>";
    return '<div class="ce-card"><p class="ce-k">' + kicker + '</p><p class="ce-q">' + esc(text) + "</p>" + extra + "</div>";
  }

  /* The bar tracks server time every frame. A long CSS transition drifts
     when the TV sleeps or the server offset arrives late. */
  var timerOn = false;
  function timerEnd() {
    if (!S || S.early) return 0;
    /* The bar is the answer clock only. A hold between questions used
       to run the same bar and restart it for scores, then the round card. */
    if ((S.ph === "guess" || S.ph === "tell") && S.dl) return S.dl;
    return 0;
  }
  function requestFrame(fn) {
    if (window.requestAnimationFrame) return window.requestAnimationFrame(fn);
    return setTimeout(fn, 100);
  }
  function renderTimer() {
    if (timerOn) return;
    timerOn = true;
    var step = function () {
      var box = els["ce-timer"], bar = els["ce-timer-bar"];
      var end = box && bar && S && stageNow() === "play" ? timerEnd() : 0;
      var clock = els["ce-clock"];
      if (!end) {
        timerOn = false;
        if (box) { delClass(box, "is-on"); delClass(box, "is-low"); }
        if (clock) { clock.textContent = ""; delClass(clock, "is-low"); }
        return;
      }
      addClass(box, "is-on");
      var now = serverNow();
      var left = Math.max(0, end - now);
      if (clock) {
        var guessing = S && (S.ph === "guess" || S.ph === "tell") && !S.early && left > 900;
        if (!guessing) { clock.textContent = ""; delClass(clock, "is-low"); }
        else {
          var secs = String(Math.ceil(left / 1000));
          if (clock.textContent !== secs) clock.textContent = secs;
          if (left <= 5000) addClass(clock, "is-low");
          else delClass(clock, "is-low");
        }
      }
      var startAt = S.at || now;
      var span = Math.max(1, end - startAt);
      var frac = Math.max(0, Math.min(1, left / span));
      if (left <= 5000 && (S.ph === "guess" || S.ph === "tell")) addClass(box, "is-low");
      else delClass(box, "is-low");
      var next = "scaleX(" + frac.toFixed(4) + ")";
      if (bar.__t !== next) {
        bar.style.webkitTransition = "none";
        bar.style.transition = "none";
        bar.style.webkitTransform = next;
        bar.style.transform = next;
        bar.__t = next;
      }
      if (left > 40) requestFrame(step);
      else {
        timerOn = false;
        if (clock) { clock.textContent = ""; delClass(clock, "is-low"); }
      }
    };
    requestFrame(step);
  }

  function renderBoard() {
    var n = node();
    var ins = n["in"] || {};
    var order = joinOrder();
    var need = (S.ph === "guess" || S.ph === "tell") ? E.eligible(S, order) : [];
    var html = "";
    for (var i = 0; i < S.o.length; i++) {
      var pid = S.o[i];
      var here = order.indexOf(pid) !== -1;
      var off = !here || (room.players[pid] && room.players[pid].on === false);
      var waiting = need.indexOf(pid) !== -1;
      var lk = waiting && E.locked(S, ins, pid);
      var cls = (lk ? "is-locked" : "") + (off ? " is-off" : "") + (S.rt === "show" && S.fin && S.fin.indexOf(pid) !== -1 ? " is-fin" : "");
      var status = "";
      if (waiting) status = '<span class="ce-lock' + (lk ? " is-on" : "") + '"></span>';
      if (S.ph === "tell" && S.q && S.q.teller === pid) status = '<span class="ce-lock' + (lk ? " is-on" : " is-think") + '"></span>';
      if ((S.ph === "reveal" || S.ph === "board") && isClosest(pid)) cls += " is-closest";
      html += '<li class="' + cls + '" data-pid="' + esc(pid) + '"><span class="ce-dot" style="background:' + avOf(pid) + '"></span>' +
        esc(nameOf(pid)) + "<b>" + E.fmt((S.sc || {})[pid] || 0) + "</b>" + status + "</li>";
    }
    setHtml(els["ce-board"], html);
  }

  /* ---------- reveal animation ---------- */

  var revTimers = [];
  function later(fn, ms) { revTimers.push(setTimeout(fn, Math.max(0, ms))); }
  function clearReveal() { for (var i = 0; i < revTimers.length; i++) clearTimeout(revTimers[i]); revTimers = []; }

  function scaleFor(values) {
    var lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < values.length; i++) { if (values[i] < lo) lo = values[i]; if (values[i] > hi) hi = values[i]; }
    if (hi === lo) { lo = Math.max(0, lo - Math.max(1, lo * 0.5)); hi = hi + Math.max(1, hi * 0.5); }
    var useLog = lo >= 0 && hi / (lo + 1) > 30;
    var L = function (v) { return Math.log(v + 1); };
    return function (v) {
      var f = useLog ? (L(v) - L(lo)) / (L(hi) - L(lo)) : (v - lo) / (hi - lo);
      return 0.06 + 0.88 * Math.max(0, Math.min(1, f));
    };
  }
  /* Close guesses share one row and step sideways, so labels never stack
     up over the question or the TV header. */
  function levels(items) {
    var sorted = items.slice().sort(function (a, b) { return a.pos - b.pos; });
    var cluster = [], i, k, base, mid;
    function flush() {
      if (!cluster.length) return;
      mid = (cluster.length - 1) / 2;
      for (k = 0; k < cluster.length; k++) {
        base = (k - mid) * 8;
        if (cluster[0].pos < 0.28) base = k * 8;
        else if (cluster[cluster.length - 1].pos > 0.72) base = (k - (cluster.length - 1)) * 8;
        cluster[k].lv = 0;
        cluster[k].nudge = base;
      }
      cluster = [];
    }
    for (i = 0; i < sorted.length; i++) {
      if (cluster.length && sorted[i].pos - cluster[cluster.length - 1].pos > 0.22) flush();
      cluster.push(sorted[i]);
    }
    flush();
  }
  function pct(f) { return (f * 100).toFixed(2) + "%"; }

  function sayHtml(res) {
    var lines = [], i, r, win = [];
    var unit = S.q && S.q.u;
    for (i = 0; i < (res.rows || []).length; i++) if (res.rows[i].win || res.rows[i].best) win.push(res.rows[i]);
    if (res.kind === "guess") {
      if (!res.rows.length) lines.push("Nobody locked in!");
      else if (res.allOver) lines.push("Everyone went over! " + esc(nameOf(win[0].p)) + " was closest: +" + E.PTS.allOver);
      else {
        var ex = false; for (i = 0; i < win.length; i++) if (win[i].exact) ex = true;
        var names = []; for (i = 0; i < win.length; i++) names.push(esc(nameOf(win[i].p)));
        lines.push(ex ? "DEAD ON! " + names.join(" & ") + " +" + E.fmt(E.PTS.win + E.PTS.exact) : names.join(" & ") + " " + (names.length > 1 ? "win" : "wins") + " +" + E.PTS.win);
      }
    } else if (res.kind === "range") {
      var wide = false;
      for (i = 0; i < (res.rows || []).length; i++) if (res.rows[i].wide) wide = true;
      if (!win.length) lines.push(wide ? "Too wide to score." : "Nobody caught it!");
      else {
        var nm = []; for (i = 0; i < win.length; i++) nm.push(esc(nameOf(win[i].p)));
        lines.push((win[0].pin ? "PINPOINT! " : "Tightest range: ") + nm.join(" & ") + " +" + E.fmt(win[0].pts));
      }
    } else if (res.kind === "show") {
      if (!res.winners.length) lines.push("No Showcase winner!");
      else {
        r = null; for (i = 0; i < res.rows.length; i++) if (res.rows[i].win) r = res.rows[i];
        lines.push((r.perfect ? "PERFECT SHOWCASE! " : r.closest ? "Both went over! " : "") + esc(nameOf(r.p)) + " +" + E.fmt(r.pts));
      }
      var pr = []; for (i = 0; i < res.preds.length; i++) if (res.preds[i].ok) pr.push(esc(nameOf(res.preds[i].p)));
      if (pr.length) lines.push("<small>Backed the winner: " + pr.join(", ") + " +" + E.PTS.pred + "</small>");
    }
    if (res.teller && res.teller.pts) lines.push("<small>" + esc(nameOf(res.teller.p)) + " stumped " + res.teller.n + ": +" + res.teller.pts + "</small>");
    var sb = res.sb || [];
    for (i = 0; i < sb.length; i++) lines.push("<small>Fake tip! " + esc(nameOf(sb[i].by)) + " slipped " + esc(nameOf(sb[i].to)) + " a bad hint.</small>");
    if (res.missed && res.missed.length) {
      var ms = []; for (i = 0; i < res.missed.length; i++) ms.push(esc(nameOf(res.missed[i])));
      lines.push("<small>No answer: " + ms.join(", ") + "</small>");
    }
    var first = lines.shift() || "";
    return first + lines.join("");
  }

  /* A guess or answer for this question (years without commas). */
  function nf(n) { return E.fmt(n, !!(S && S.q && S.q.y)); }
  function questionLine() {
    var q = S.q || {};
    if (S.rt === "show") return "Showcase total";
    if (q.fam) return esc(nameOf(q.teller)) + ": \u201c" + esc(q.text) + "\u201d";
    return esc(q.text || "");
  }
  function ico(name) {
    var p = "fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"";
    var d = name === "up" ? "M6 14l6-7 6 7" : name === "down" ? "M6 10l6 7 6-7" : name === "ok" ? "M5 12.5l4.5 4.5L19 7" : "M7 7l10 10M17 7L7 17";
    return "<svg class=\"ce-ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path " + p + " d=\"" + d + "\"/></svg>";
  }
  function pinSvg(color) {
    return "<svg class=\"ce-pin\" viewBox=\"0 0 24 32\" aria-hidden=\"true\" style=\"color:" + color + "\">" +
      "<path fill=\"currentColor\" d=\"M12 1.2C7.2 1.2 3.6 4.8 3.6 9.6 3.6 16 12 30.2 12 30.2S20.4 16 20.4 9.6C20.4 4.8 16.8 1.2 12 1.2z\"/>" +
      "<circle cx=\"12\" cy=\"9.6\" r=\"3.1\" fill=\"#0e2233\"/></svg>";
  }
  function rulerSvg() {
    return "<svg class=\"ce-ruler\" viewBox=\"0 0 1000 40\" preserveAspectRatio=\"none\" focusable=\"false\" aria-hidden=\"true\">" +
      "<rect x=\"0\" y=\"16\" width=\"1000\" height=\"8\" fill=\"#1c4d5e\"/>" +
      "<rect id=\"ce-safe\" x=\"0\" y=\"16\" width=\"0\" height=\"8\" fill=\"#2ec4b6\"/>" +
      "<rect id=\"ce-hot\" x=\"0\" y=\"16\" width=\"0\" height=\"8\" fill=\"#ef476f\"/>" +
      "<path fill=\"none\" stroke=\"#d5e6ea\" stroke-width=\"2\" vector-effect=\"non-scaling-stroke\" d=\"M2 4v32M250 10v20M500 4v32M750 10v20M998 4v32\"/>" +
      "</svg>";
  }
  function breakHtml(res) {
    var rows = res.rows || [];
    if (!rows.length || res.kind === "hilo" || res.kind === "skip") return "";
    var html = "", i, r, cls, pts;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      pts = r.pts || 0;
      cls = isWinRow(r) ? "is-win" : (r.over && !r.win ? "is-over" : (pts ? "is-pt" : ""));
      html += "<span class=\"" + cls + "\">" + esc(nameOf(r.p)) + "<b>" + (pts ? "+" + E.fmt(pts) : "0") + "</b></span>";
    }
    return "<p class=\"ce-break\" id=\"ce-break\">" + html + "</p>";
  }
  function paintZones(pos) {
    var safe = $("ce-safe"), hot = $("ce-hot");
    var u = Math.max(0, Math.min(1000, Math.round(pos * 1000)));
    if (safe) safe.setAttribute("width", String(u));
    if (hot) { hot.setAttribute("x", String(u)); hot.setAttribute("width", String(Math.max(0, 1000 - u))); }
  }

  function runReveal() {
    var res = S.res;
    var box = $("ce-rv");
    if (!res || !box) return;
    var since = serverNow() - (S.at || serverNow());
    var snd = window.GnSound;
    if (res.kind === "skip") {
      box.innerHTML = '<div class="ce-intro"><h2>Skipped</h2><p>' + esc(nameOf(res.p)) + " didn't pick a number in time.</p></div>";
      return;
    }
    if (res.kind === "hilo") { revealHilo(box, res, since); return; }
    if (res.kind === "show") { revealShow(box, res, since); return; }
    var items = [], i, r, vals = [res.a];
    var rows = res.rows || [];
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (res.kind === "range") { vals.push(r.lo); vals.push(r.hi); }
      else vals.push(r.v);
    }
    var sc = scaleFor(vals);
    var html = '<p class="ce-rq">' + questionLine() + "</p>";
    if (res.kind === "range") {
      for (i = 0; i < rows.length; i++) items.push({ i: i, pos: 0, r: rows[i], label: "" });
    } else {
      for (i = 0; i < rows.length; i++) items.push({ i: i, pos: sc(rows[i].v), r: rows[i], label: nf(rows[i].v) });
      levels(items);
    }
    html += '<div class="ce-line" id="ce-line">' + rulerSvg();
    if (res.kind === "range") {
      for (i = 0; i < rows.length; i++) {
        r = rows[i];
        var a = sc(r.lo), b = sc(r.hi);
        var rl = nf(r.lo) + "\u2013" + nf(r.hi);
        var edge = b > 0.78 ? " is-edge-r" : a < 0.22 ? " is-edge-l" : "";
        html += '<div class="ce-range" id="ce-rg' + i + '" style="left:' + pct(a) + ";width:0;top:" + (-(2.8 + i * 2.6)).toFixed(1) + "rem;background:" + avOf(r.p) + '" data-l="' + pct(a) + '" data-w="' + pct(Math.max(0.006, b - a)) + '">' +
          '<span class="ce-rtag' + edge + '">' + esc(nameOf(r.p)) + " <b>" + (r.lo === r.hi ? nf(r.lo) : rl) + "</b></span></div>";
      }
    } else {
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        html += '<div class="ce-mark lv' + it.lv + '" id="ce-mk' + i + '" style="left:' + (it.pos < 0.5 ? "0%" : "100%") + '" data-to="' + pct(it.pos) + '">' +
          '<span class="ce-stem"></span>' + pinSvg(avOf(it.r.p)) +
          '<span class="ce-tag" style="margin-left:' + (it.nudge || 0) + 'rem">' + esc(nameOf(it.r.p)) + "<b>" + it.label + "</b></span></div>";
      }
    }
    var aPos = sc(res.a);
    html += '<div class="ce-ans" id="ce-ans" style="left:' + pct(aPos) + '"><span class="ce-bar"></span><span class="ce-val"><small>Real answer</small><b id="ce-anum"></b></span></div>';
    html += "</div>";
    html += breakHtml(res);
    html += '<p class="ce-say" id="ce-say">' + sayHtml(res) + "</p>";
    delClass(box, "is-show");
    box.innerHTML = html;

    /* Land guesses, then the answer, then the points. Ten players still
       finish inside the reveal hold so auto-advance does not cut the winner. */
    var t0 = 220;
    var step = 200;
    var nRows = res.kind === "range" ? rows.length : items.length;
    var tAns = t0 + nRows * step + 220;
    var countMs = 560;
    var tWin = tAns + countMs + 160;
    var sp = S.sp || 1;
    var skip = since > tWin * sp + 400;
    if (skip) addClass(box, "is-snap");
    var at = function (ms) { return skip ? 0 : ms * sp - since; };
    var unit = S.q && S.q.u;
    var plain = !!(S.q && S.q.y);
    for (i = 0; i < nRows; i++) (function (k) {
      later(function () {
        if (res.kind === "range") {
          var rg = $("ce-rg" + k);
          if (rg) { rg.style.width = rg.getAttribute("data-w"); }
        } else {
          var mk = $("ce-mk" + k);
          if (mk) { mk.style.left = mk.getAttribute("data-to"); addClass(mk, "is-in"); }
        }
        if (!skip && snd) snd.play("tick");
      }, at(t0 + k * step));
    })(i);
    later(function () {
      addClass($("ce-ans"), "is-in");
      paintZones(aPos);
      if (!skip && snd) snd.play("buzz");
      countUp($("ce-anum"), res.a, unit, plain, skip ? 0 : countMs * sp);
    }, at(tAns));
    later(function () {
      finishReveal(res);
      paintZones(aPos);
      addClass($("ce-say"), "is-in");
      addClass($("ce-break"), "is-in");
      if (!skip && snd) snd.play(anyWin(res) ? (/DEAD ON|PINPOINT|PERFECT/.test(sayHtml(res)) ? "fanfare" : "correct") : "miss");
    }, at(tWin));
  }

  function anyWin(res) {
    var rows = (res && res.rows) || [], i;
    for (i = 0; i < rows.length; i++) if (isWinRow(rows[i])) return true;
    return false;
  }
  function isWinRow(r) {
    return !!(r && (r.win || r.exact || r.pin || r.perfect || r.best || r.closest));
  }
  function isClosest(pid) {
    var res = S && S.res, i;
    if (!res || !res.rows) return false;
    for (i = 0; i < res.rows.length; i++) if (res.rows[i].p === pid && isWinRow(res.rows[i])) return true;
    return false;
  }
  function finishReveal(res) {
    if (!res) return;
    var rows = res.rows || [], k, mk, rg;
    if (res.kind === "range") {
      for (k = 0; k < rows.length; k++) {
        rg = $("ce-rg" + k);
        if (rg) {
          rg.style.opacity = rows[k].hit ? (rows[k].best ? "1" : "0.8") : "0.3";
          if (rows[k].best) addClass(rg, "is-best");
        }
      }
    } else if (res.kind !== "hilo" && res.kind !== "skip") {
      for (k = 0; k < rows.length; k++) {
        mk = $("ce-mk" + k);
        if (!mk) continue;
        if (rows[k].over && !rows[k].win) addClass(mk, "is-over");
        if (isWinRow(rows[k])) addClass(mk, "is-win");
      }
    }
    var anum = $("ce-anum");
    if (anum && S && S.q) {
      var showParts = res.kind === "show";
      anum.textContent = E.withUnit(res.a, showParts ? "" : S.q.u, !showParts && S.q.y);
    }
    addClass($("ce-break"), "is-in");
    var ans = $("ce-ans");
    if (ans && ans.style.left) paintZones(parseFloat(ans.style.left) / 100);
  }
  function countUp(el, target, unit, plain, dur) {
    if (!el) return;
    var finalText = E.withUnit(target, unit, plain);
    if (!dur || dur < 40) { el.textContent = finalText; return; }
    var start = Date.now();
    var from = 0;
    var safe = typeof target === "number" && isFinite(target) && Math.abs(target) <= 1e15;
    function frame() {
      var t = Math.min(1, (Date.now() - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      if (!safe) { el.textContent = finalText; return; }
      el.textContent = E.withUnit(Math.round(from + (target - from) * eased), unit, plain);
      if (t < 1) {
        if (window.requestAnimationFrame) requestAnimationFrame(frame);
        else setTimeout(frame, 16);
      } else el.textContent = finalText;
    }
    frame();
  }

  /* Showcase: real answer for each part, then every finalist's guess,
     closest without going over first. The sheet stays up for the
     longer reveal hold, then stays on the over screen so a couch can read it. */
  function showOff(tot, real) {
    if (tot === real) return "Dead on";
    if (tot > real) return E.fmt(tot - real) + " over";
    return E.fmt(real - tot) + " under";
  }
  function revealShow(box, res, since) {
    var parts = (S.q && S.q.parts) || [];
    var raw = res.rows || [];
    var people = [], seen = {}, i, j, src, fin, found;
    for (i = 0; i < raw.length; i++) {
      src = raw[i];
      people.push({
        p: src.p, vals: src.vals || [], tot: src.tot, over: !!src.over, pts: src.pts || 0,
        win: isWinRow(src), missing: 0, i: i
      });
      seen[src.p] = 1;
    }
    fin = S.fin || [];
    for (i = 0; i < fin.length; i++) {
      if (seen[fin[i]]) continue;
      people.push({ p: fin[i], vals: [], tot: null, over: false, pts: 0, win: false, missing: 1, i: 100 + i });
    }
    people.sort(function (a, b) {
      if (a.missing !== b.missing) return a.missing ? 1 : -1;
      if (a.over !== b.over) return a.over ? 1 : -1;
      if (a.tot !== b.tot) return a.over ? a.tot - b.tot : b.tot - a.tot;
      return a.i - b.i;
    });
    var real = typeof res.total === "number" ? res.total : res.a;
    var html = '<div class="ce-showbox" id="ce-showbox"><div class="ce-sr ce-sh"><span class="ce-sq">The Showcase</span><span class="ce-sn">Real</span>';
    for (i = 0; i < people.length; i++) {
      html += '<span class="ce-sn' + (people[i].win ? " is-win" : "") + '"><i style="background:' + avOf(people[i].p) + '"></i>' + esc(nameOf(people[i].p)) + "</span>";
    }
    html += "</div>";
    for (i = 0; i < parts.length; i++) {
      html += '<div class="ce-sr"><span class="ce-sq"><i>' + (i + 1) + "</i>" + esc(parts[i].q) + "</span>";
      html += '<b class="ce-sn ce-realnum" id="ce-pa' + i + '">' + esc(E.fmt(parts[i].a)) + "</b>";
      for (j = 0; j < people.length; j++) {
        var g = people[j].missing ? null : people[j].vals[i];
        var hit = g != null && g === parts[i].a;
        html += '<b class="ce-sn ce-playnum' + (hit ? " is-hit" : "") + '">' + (g == null ? "\u2014" : esc(E.fmt(g))) + "</b>";
      }
      html += "</div>";
    }
    html += '<div class="ce-sr is-tot"><span class="ce-sq">Total</span><b class="ce-sn ce-realnum" id="ce-anum">' + esc(E.fmt(real)) + "</b>";
    for (j = 0; j < people.length; j++) {
      var p = people[j];
      var note = p.missing ? "No answer" : showOff(p.tot, real);
      if (!p.missing) note += " \u00b7 " + (p.pts ? "+" + E.fmt(p.pts) : "0");
      html += '<b class="ce-sn ce-playnum' + (p.win ? " is-win" : "") + (p.over ? " is-over" : "") + '"><em>' + (p.missing ? "\u2014" : esc(E.fmt(p.tot))) + "</em><small>" + esc(note) + "</small></b>";
    }
    html += '</div><p class="ce-say" id="ce-say">' + sayHtml(res) + "</p></div>";
    addClass(box, "is-show");
    box.innerHTML = html;
    var snd = window.GnSound;
    var skip = since > 1700;
    if (skip) addClass(box, "is-snap");
    var at = function (ms) { return skip ? 0 : ms - since; };
    for (i = 0; i < parts.length; i++) (function (k) {
      later(function () { addClass($("ce-pa" + k), "is-in"); if (!skip && snd) snd.play("ding"); }, at(160 + k * 280));
    })(i);
    later(function () {
      addClass($("ce-anum"), "is-in");
      if (!skip && snd) snd.play("buzz");
    }, at(160 + parts.length * 280));
    later(function () {
      addClass($("ce-showbox"), "is-players");
      if (!skip && snd) snd.play("tick");
    }, at(160 + parts.length * 280 + 420));
    later(function () {
      addClass($("ce-showbox"), "is-done");
      addClass($("ce-say"), "is-in");
      if (!skip && snd) snd.play(anyWin(res) ? (/PERFECT/.test(sayHtml(res)) ? "fanfare" : "correct") : "miss");
    }, at(160 + parts.length * 280 + 780));
  }

  function revealHilo(box, res, since) {
    var right = res.right === "hi";
    var picks = "";
    for (var i = 0; i < res.rows.length; i++) {
      var r = res.rows[i];
      picks += '<li class="' + (r.ok ? "is-ok" : "is-no") + '"><span class="ce-dot" style="background:' + avOf(r.p) + '"></span>' + esc(nameOf(r.p)) + " " +
        (r.hl === "hi" ? ico("up") : r.hl === "lo" ? ico("down") : "") + (r.ok ? " " + ico("ok") + " +" + r.pts : " " + ico("no")) + (r.streak > 1 ? "<em>x" + r.streak + "</em>" : "") + "</li>";
    }
    box.innerHTML = '<div class="ce-hilo" id="ce-hl"><p class="ce-rq">' + esc(S.q.text) + '</p><div class="ce-pair"><div class="ce-num"><small>The TV said</small>' + esc(E.hiloLabel(S.q)) +
      '</div><div class="ce-arrow">' + (right ? "Higher " + ico("up") : "Lower " + ico("down")) + '</div><div class="ce-num is-ans"><small>Real answer</small><b id="ce-anum"></b>' +
      '</div></div><ul class="ce-picks">' + picks + "</ul></div>";
    var snd = window.GnSound;
    later(function () {
      addClass($("ce-hl"), "is-in");
      countUp($("ce-anum"), res.a, S.q.u, !!(S.q && S.q.y), since > 900 ? 0 : 700);
      if (since < 900 && snd) snd.play("buzz");
    }, since > 900 ? 0 : 360 - since);
  }

  var overShowKey = "";
  function showcaseOver() {
    return !!(S && S.res && S.res.kind === "show" && S.q && S.q.parts && S.q.parts.length);
  }
  function paintOverShow() {
    var mount = els["ce-over-show"];
    var on = showcaseOver();
    if (on) addClass(els["tv-over"], "has-show");
    else delClass(els["tv-over"], "has-show");
    if (!mount) return;
    if (!on) {
      overShowKey = "";
      show(mount, false);
      setHtml(mount, "");
      return;
    }
    show(mount, true);
    var key = (S.gid || "") + "|" + (S.id || 0) + "|" + (S.res.total || 0) + "|" + ((S.res.rows && S.res.rows.length) || 0);
    if (key === overShowKey && $("ce-showbox") && mount.contains && mount.contains($("ce-showbox"))) return;
    overShowKey = key;
    /* Drop the play-stage copy so getElementById finds this sheet. */
    if (els["ce-stage"]) els["ce-stage"].innerHTML = "";
    stageKey = "";
    revealShow(mount, S.res, 99999);
    addClass(mount, "is-show");
    addClass(mount, "is-snap");
    addClass($("ce-showbox"), "is-players");
    addClass($("ce-showbox"), "is-done");
    addClass($("ce-say"), "is-in");
  }
  function renderOver() {
    var win = E.winners(S);
    var names = [];
    for (var i = 0; i < win.length; i++) names.push(nameOf(win[i]));
    setText(els["ce-winner"], names.length > 1 ? names.join(" & ") + " tie!" : (names[0] || "Nobody") + " wins!");
    var order = E.ranked(S);
    var html = "";
    for (var j = 0; j < order.length; j++) {
      var pid = order[j];
      html += "<li" + (win.indexOf(pid) !== -1 ? ' class="is-win"' : "") + "><span>" + (j + 1) + ". " + esc(nameOf(pid)) + "</span><em>" + E.fmt((S.sc || {})[pid] || 0) + "</em></li>";
    }
    setHtml(els["ce-final"], html);
    paintOverShow();
    paintStart(players(), els["tv-again"], els["tv-again-note"]);
  }

  var confettiOn = false;
  function confetti(on) {
    if (on === confettiOn) return;
    confettiOn = on;
    var box = els["ce-confetti"];
    if (!on) { box.innerHTML = ""; return; }
    var colors = ["#ff9f1c", "#2ec4b6", "#ffd166", "#ef476f", "#ffffff"];
    var html = "";
    for (var i = 0; i < 40; i++) {
      var d = ((i * 0.23) % 3.6).toFixed(2);
      html += '<i style="left:' + ((i * 37) % 100) + "%;background:" + colors[i % colors.length] + ";-webkit-animation-delay:" + d + "s;animation-delay:" + d + 's"></i>';
    }
    box.innerHTML = html;
  }

  /* ---------- lobby actions ---------- */

  function askStart() {
    if (previewing || !roomRef || !room) return;
    startAsked = serverNow();
    roomRef.child("close/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }
  function setCfg(patch) {
    if (previewing || !roomRef) return;
    var c = cfg();
    var next = { pack: c.pack, rounds: c.rounds, tw: c.tw };
    for (var k in patch) if (patch.hasOwnProperty(k)) next[k] = patch[k];
    roomRef.child("close/cfg").set(next).catch(function () {});
  }

  /* ---------- room ---------- */

  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function randomCode() { var out = ""; for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return out; }
  function savedRoom() { try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; } }
  function saveRoom(value) { try { localStorage.setItem(ROOM_KEY, value); } catch (e) {} }
  function expired(data) { return typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS; }

  function createRoom(tries) {
    if (creating && !tries) return;
    creating = true;
    tries = tries || 0;
    if (tries > 8) {
      creating = false;
      message("Couldn't open a room. Check the TV's internet" + (VIA ? ". Trying again\u2026" : ", then reload."));
      if (VIA) setTimeout(function () { if (!code || !room) createRoom(0); }, 10000);
      return;
    }
    message("Opening a room\u2026");
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (current) {
      if (current !== null) return undefined;
      return { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: GAME,
        close: { g: { stage: "lobby" }, cfg: { pack: "mix", rounds: 8, tw: true } } };
    }, function (error, committed) {
      if (error || !committed) { createRoom(tries + 1); return; }
      creating = false;
      saveRoom(next);
      var prev = window.GnLife ? window.GnLife.tvTakePrev() : "";
      if (prev && prev !== next) db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: GAME }).catch(function () {});
      watch(next);
    }, false);
  }
  function openRoom() {
    var last = VIA ? savedRoom() : "";
    if (last.length !== 4) { createRoom(0); return; }
    message("Opening a room\u2026");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed) && !(data.close && data.close.g && data.close.g.stage === "over")) watch(last);
      else createRoom(0);
    }, function () { createRoom(0); });
  }
  function goHubMenu() {
    var q = [];
    if (code) q.push("room=" + code);
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    location.replace("../../tv-picker.html" + (q.length ? "?" + q.join("&") : ""));
  }
  function stageNow() { return gNode().stage || "lobby"; }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: GAME, stage: st,
      inGame: st === "play", over: st === "over", isHost: false, now: serverNow,
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leaveRoom("quit"); }
    };
  }
  var leaving = false;
  function leaveRoom(why) {
    if (leaving) return;
    leaving = true;
    var from = code, ref = roomRef, done = false;
    var go = function () { if (done) return; done = true; if (from && window.GnLife) window.GnLife.tvLeft(from); leaveNow(); };
    if (ref && room && !(room.life && room.life.closed)) {
      ref.child("life").update({ closed: serverNow(), why: why || (stageNow() === "over" ? "done" : "menu"), pause: null }).then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }
  function leaveNow() {
    if (roomRef) roomRef.off();
    roomRef = null; room = null; S = null; sRaw = ""; code = ""; qrFor = "";
    setText(els["tv-room"], "");
    confetti(false);
    goHubMenu();
  }
  function toRootTv(roomCode) { location.replace("../../tv.html?room=" + roomCode + emuQuery() + viaQuery()); }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next; room = null; S = null; sRaw = "";
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery()); } catch (e) {}
    message("Finding room " + code + "\u2026");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; deadRoom("No room with that code."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game === "lobby") { goHubMenu(); return; }
      if (data.game !== GAME) {
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      clearTimeout(deadTimer);
      if (followGo(data)) return;
      room = data;
      if (window.GnHouse) window.GnHouse.adopt(data.house);
      if (data.life && data.life.closed) {
        if (NOINPUT) { if (window.GnLife) window.GnLife.tvLeft(code); deadRoom("That game ended."); return; }
        leaveRoom("");
        return;
      }
      tickClose();
      render(false);
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
    }, function () { message("Lost the connection. Check the TV's internet."); });
  }
  var deadTimer = 0;
  function deadRoom(text) {
    clearTimeout(deadTimer);
    if (!VIA) { message(text); show(els["tv-home"], true); return; }
    message(text + " Opening a new room\u2026");
    var from = code;
    deadTimer = setTimeout(function () {
      if (code !== from) return;
      if (roomRef) roomRef.off();
      roomRef = null; room = null;
      createRoom(0);
    }, 3000);
  }
  var bridgeSent = "";
  function tellShell(force) {
    if (!BRIDGE || !code || !room) return;
    var stage = stageNow();
    var key = code + "|" + GAME + "|" + stage;
    if (!force && key === bridgeSent) return;
    bridgeSent = key;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: GAME, stage: stage, via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { tellShell(true); });

  var going = "";
  function followGo(data) {
    var next = data && data.go;
    if (!next || !uid || data.tvId !== uid || next === code || going === next) return false;
    if (!/^[A-Z]{4}$/.test(next)) return false;
    going = next;
    var from = code;
    db.ref("rooms/" + next).once("value", function (snap) {
      var target = snap.val();
      going = "";
      if (from !== code) return;
      var ok = target && target.tvId === uid && !expired(target) && !(target.life && target.life.closed) && (target.game === GAME || ROOT_GAMES[target.game]);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game !== GAME) { toRootTv(next); return; }
      saveRoom(next);
      watch(next);
    }, function () { going = ""; });
    return false;
  }

  /* ---------- remote control ---------- */

  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) if ((list[i].offsetWidth || list[i].offsetHeight) && !list[i].disabled) out.push(list[i]);
    return out;
  }
  document.addEventListener("keydown", function (event) {
    var kc = event.keyCode;
    var key = event.key || "";
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack" || kc === 8;
    var monty = document.querySelector(".gnv.is-live");
    if (isBack && monty && !monty.hidden) return;
    if (isBack && !event.defaultPrevented) {
      var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
      if (!lifeOpen && !(stageNow() === "play")) { event.preventDefault(); leave(); }
      return;
    }
    var back = key === "ArrowUp" || key === "ArrowLeft" || kc === 37 || kc === 38;
    var fwd = key === "ArrowDown" || key === "ArrowRight" || kc === 39 || kc === 40;
    if (!back && !fwd) return;
    var list = focusables();
    if (!list.length) return;
    var at = list.indexOf(document.activeElement);
    var next = at === -1 ? 0 : (at + (fwd ? 1 : -1) + list.length) % list.length;
    list[next].focus();
    event.preventDefault();
  });
  els["tv-change"].addEventListener("click", leave);
  if (els["tv-home"]) els["tv-home"].addEventListener("click", goHubMenu);
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
  els["tv-gear"].addEventListener("click", function () {
    var open = els["ce-gear"].hasAttribute("hidden");
    show(els["ce-gear"], open);
    els["tv-gear"].setAttribute("aria-expanded", open ? "true" : "false");
    if (open) { try { els["ce-opt-pack"].focus(); } catch (e) {} }
  });
  els["ce-opt-pack"].addEventListener("click", function () {
    var o = PK.order, c = cfg();
    setCfg({ pack: o[(o.indexOf(c.pack) + 1) % o.length] });
  });
  els["ce-opt-rounds"].addEventListener("click", function () {
    var c = cfg(), at = ROUND_OPTS.indexOf(c.rounds);
    setCfg({ rounds: ROUND_OPTS[(at + 1) % ROUND_OPTS.length] });
  });
  els["ce-opt-tw"].addEventListener("click", function () { setCfg({ tw: !cfg().tw }); });
  if (els["tv-next"]) els["tv-next"].addEventListener("click", function () { askAdvance(); });
  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement, doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen(); else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try { if (root.requestFullscreen) root.requestFullscreen(); else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen(); } catch (e) {}
  });
  window.addEventListener("resize", function () { qrFor = ""; if (room) render(); });
  setInterval(function () {
    if (room && !previewing) { tickClose(); sounds(); if (S && stageNow() === "play") renderTimer(); }
    if (room) noteMonty();
  }, 250);
  setInterval(function () { if (room) render(false); }, 2000);

  function watchNet() {
    var note = document.createElement("p");
    note.className = "tv-net is-hidden";
    note.id = "tv-net";
    note.setAttribute("role", "status");
    note.appendChild(document.createTextNode("Reconnecting\u2026"));
    document.body.appendChild(note);
    var ever = false, timer = 0;
    db.ref(".info/connected").on("value", function (snap) {
      var on = snap.val() === true;
      clearTimeout(timer);
      if (on) { ever = true; note.className = "tv-net is-hidden"; return; }
      if (!ever) return;
      timer = setTimeout(function () { note.className = "tv-net"; }, 1500);
    });
  }

  function bootPreview() {
    previewing = true;
    code = "PLAY";
    var now = Date.now();
    var mode = param("preview");
    if (mode === "hilo") {
      var pool = E.factPool("food"), fact = null, hi;
      for (hi = 0; hi < pool.length; hi++) if (pool[hi].id === "fd13") fact = pool[hi];
      var dec = E.hiloAnchor(fact, function () { return 0.2; });
      var hiloState = {
        v: 1, o: ["a", "b", "c", "d"], n: 8, r: 5, rt: "hilo", ph: "guess", id: 6,
        pk: "food", tw: true, sp: 1, sc: { a: 400, b: 200, c: 300, d: 100 },
        link: 0, st: {},
        q: { t: "hilo", k: fact.id, text: fact.q, a: fact.a, u: fact.u, dec: dec, link: 1 },
        at: now, dl: now + 20000, nx: 0, e: { id: 1, k: "open" }, tips: {}, sb: []
      };
      room = {
        hostId: "a",
        players: {
          a: { name: "Sam", av: 0, joined: 1 },
          b: { name: "Jo", av: 3, joined: 2 },
          c: { name: "Alex", av: 5, joined: 3 },
          d: { name: "Riley", av: 6, joined: 4 }
        },
        close: { g: { stage: "play", a: 6, s: JSON.stringify(hiloState) }, cfg: { pack: "food", rounds: 8, tw: true } }
      };
      render(true);
      return;
    }
    if (mode === "sim") {
      var order = ["a", "b"];
      var ins = {};
      var gaps = [];
      var mark = 0;
      var g = { stage: "lobby", start: Date.now() };
      var simPlayers = {
        a: { name: "Sam", av: 0, joined: 1 },
        b: { name: "Jo", av: 3, joined: 2 }
      };
      var simCfg = { pack: "animals", rounds: 4, tw: false };
      function simPublish(next) {
        var closeNode = { g: next, cfg: simCfg };
        closeNode["in"] = ins;
        g = next;
        room = { hostId: "a", players: simPlayers, close: closeNode };
        code = "PLAY";
        render(true);
      }
      function simOpts() {
        return { order: order, ins: ins, sabs: {}, cfg: simCfg, rng: function () { return 0.17; } };
      }
      function simStep() {
        var now = Date.now();
        var cur = null;
        var prev = "";
        var res, nxt, timer, nxtBtn;
        try { cur = g.s ? JSON.parse(g.s) : null; } catch (e) { cur = null; }
        prev = cur ? cur.ph : "";
        if (cur && cur.ph === "guess" && cur.q && cur.id && (!ins.a || ins.a.q !== cur.id)) {
          ins.a = { q: cur.id, v: Math.max(0, (cur.q.a || 1) - 2) };
          ins.b = { q: cur.id, v: (cur.q.a || 1) + 4 };
        }
        res = E.tick(g, now, simOpts());
        if (!res.changed) return;
        try { nxt = JSON.parse(res.g.s); } catch (e2) { nxt = null; }
        if (nxt && nxt.ph === "reveal" && prev !== "reveal") mark = now;
        if (nxt && prev === "intro" && nxt.ph === "guess" && mark) {
          gaps.push(now - mark);
          mark = 0;
        }
        simPublish(res.g);
        timer = document.getElementById("ce-timer");
        nxtBtn = document.getElementById("tv-next");
        window.__closeSim = {
          gaps: gaps.slice(),
          ph: nxt ? nxt.ph : "",
          round: nxt ? nxt.r : 0,
          timerOn: !!(timer && (" " + timer.className + " ").indexOf(" is-on ") !== -1),
          nextOn: !!(nxtBtn && !nxtBtn.hasAttribute("hidden"))
        };
      }
      var first = E.tick(g, Date.now(), simOpts());
      if (first.changed) simPublish(first.g);
      window.__closeSim = { gaps: [], ph: "intro", round: 1, timerOn: false, nextOn: true };
      setInterval(simStep, 80);
      return;
    }
    if (mode === "show" || mode === "over") {
      var showRes = E.scoreShow(
        [4, 14000, 206],
        [{ p: "a", vals: [4, 12000, 200] }, { p: "b", vals: [8, 20000, 300] }],
        [{ p: "c", pick: "a" }]
      );
      showRes.kind = "show";
      showRes.a = 14210;
      showRes.fin = ["a", "b"];
      var over = mode === "over";
      var showState = {
        v: 1, gid: "preview", o: ["a", "b", "c"], n: 8, r: 8, rt: "show", ph: over ? "over" : "reveal", id: 9, fin: ["a", "b"],
        pk: "mix", tw: true, sp: 1, sc: { a: 2550, b: 900, c: 550 },
        q: { t: "show", a: 14210, parts: [
          { q: "How many compartments does a cow's stomach have?", a: 4, u: "compartments" },
          { q: "About how many teeth does a garden snail have?", a: 14000, u: "teeth" },
          { q: "How many bones are in the adult human body?", a: 206, u: "bones" }
        ] },
        res: showRes, at: now - 20000, nx: now + 8000, dl: 0, link: 0, e: { id: 0, k: "" }, tips: {}, sb: []
      };
      room = {
        hostId: "a",
        players: {
          a: { name: "Sam", av: 0, joined: 1 },
          b: { name: "Jo", av: 3, joined: 2 },
          c: { name: "Alex", av: 5, joined: 3 }
        },
        close: { g: { stage: over ? "over" : "play", a: 4, s: JSON.stringify(showState) }, cfg: { pack: "mix", rounds: 8, tw: true } }
      };
      render(true);
      return;
    }
    var res = E.scoreGuess(14000, [
      { p: "a", v: 12000 },
      { p: "b", v: 9000 },
      { p: "c", v: 22000 },
      { p: "d", v: 13500 }
    ]);
    res.kind = "guess";
    res.a = 14000;
    res.missed = [];
    res.sb = [];
    var state = {
      v: 1, o: ["a", "b", "c", "d"], n: 8, r: 3, rt: "guess", ph: "reveal", id: 4,
      pk: "animals", tw: true, sp: 1, sc: { a: 700, b: 400, c: 300, d: 1200 },
      q: { t: "guess", k: "an02", text: "About how many teeth does a garden snail have?", a: 14000, u: "teeth" },
      res: res, at: now - 20000, nx: now + 8000, dl: 0, link: 0, e: { id: 0, k: "" }, tips: {}, sb: []
    };
    room = {
      hostId: "a",
      players: {
        a: { name: "Sam", av: 0, joined: 1 },
        b: { name: "Jo", av: 3, joined: 2 },
        c: { name: "Alex", av: 5, joined: 3 },
        d: { name: "Riley", av: 6, joined: 4 }
      },
      close: { g: { stage: "play", a: 3, s: JSON.stringify(state) }, cfg: { pack: "animals", rounds: 8, tw: true } }
    };
    render(true);
  }
  /* Monty on the TV only. Lobby to Round 1 plays the intro once.
     A reload that opens mid-round does not. The Showcase and a guess
     clock hitting zero each sting once. */
  function noteMonty() {
    var stage, round1, finalId, timeUp;
    if (!room || !window.GNHost || !window.GNHost.cue) return;
    stage = gNode().stage || "lobby";
    round1 = false;
    finalId = "";
    timeUp = "";
    if (stage === "play" && S) {
      round1 = S.r === 1;
      if (S.rt === "show") finalId = "finale:" + (S.n || S.r || 1);
      if ((S.ph === "guess" || S.ph === "tell") && typeof S.dl === "number" && S.dl > 0 && serverNow() >= S.dl) {
        timeUp = "dl:" + (S.id || 0) + ":" + S.dl;
      }
    }
    window.GNHost.cue({
      game: "close",
      lobby: stage === "lobby",
      round1: round1,
      final: finalId,
      timeUp: timeUp
    });
  }

  function montyPreviewMode() {
    var host = location.hostname;
    var mode;
    if (host !== "localhost" && host !== "127.0.0.1") return "";
    mode = param("preview");
    if (mode === "host" || mode === "mid") return mode;
    return "";
  }
  function montyPlayers() {
    return {
      a: { name: "Sam", av: 0, joined: 1 },
      b: { name: "Jo", av: 3, joined: 2 }
    };
  }
  var montyBeat = 0;
  var montyState = null;
  function writeClose(stage, mutate) {
    var next;
    if (!montyState) montyState = E.newGame(["a", "b"], { pack: "mix", rounds: 8, tw: true }, serverNow());
    next = JSON.parse(JSON.stringify(montyState));
    if (mutate) mutate(next);
    montyState = next;
    room = {
      hostId: "a",
      players: montyPlayers(),
      close: { g: { stage: stage, a: Date.now(), s: stage === "lobby" ? "" : JSON.stringify(next) }, cfg: { pack: "mix", rounds: 8, tw: true } }
    };
    code = "PLAY";
    render(true);
  }
  function bootMonty(mode) {
    previewing = true;
    if (!E || !PK) { message("Couldn't load."); return; }
    window.__montyPreview = {
      lobby: function () { writeClose("lobby"); },
      round1: function () {
        writeClose("play", function (s) {
          s.r = 1;
          s.rt = "guess";
          s.ph = "intro";
          s.dl = 0;
        });
      },
      finalRound: function () {
        writeClose("play", function (s) {
          s.r = s.n;
          s.rt = "show";
          s.ph = "intro";
          s.fin = ["a", "b"];
          s.dl = 0;
          s.q = null;
        });
      },
      timesUp: function () {
        if (!montyBeat) montyBeat = serverNow() - 800;
        writeClose("play", function (s) {
          s.r = 2;
          s.rt = "guess";
          s.ph = "guess";
          s.id = 3;
          s.dl = montyBeat;
          s.at = montyBeat - 20000;
          s.q = { t: "guess", text: "How many moons does Mars have?", a: 2, u: "moons" };
        });
      }
    };
    if (mode === "mid") window.__montyPreview.round1();
    else window.__montyPreview.lobby();
  }

  function boot() {
    var mode = montyPreviewMode();
    if (mode) { bootMonty(mode); return; }
    if (param("preview") && E && PK) { bootPreview(); return; }
    if (!window.firebase || !E || !PK) { message("Couldn't load. Check the TV's internet, then reload."); return; }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) { var v = snap.val(); offset = typeof v === "number" ? v : 0; });
    watchNet();
    if (window.GnSound) { window.GnSound.music(true); window.GnSound.paint(); }
    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting\u2026" : "Opening a room\u2026");
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else openRoom();
    });
    auth.signInAnonymously().catch(function () { if (!started) message("Couldn't connect. Check the TV's internet, then reload."); });
  }
  boot();
})();
