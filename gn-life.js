/* Game Night room lifecycle, shared by every TV page and phone page.
   ES5 only (TV pages run on Chromium 65 / WebView 66).

   rooms/{code}/life:
     closed:    server ms when the game and its lobby ended (TV Back,
                Quit, or leaving after game over). A closed room is never
                reused as a lobby. Phones show Play again (a fresh room)
                or Back to Game Night.
     why:       "quit" | "done" | "menu"
     next:      the TV's next room. Phones in this closed room follow it
                (name carried over, the old host first so it stays host).
     nextGame:  that room's game
     pause:     { at, by, name } while someone has paused the game
     lastPause: { id, at, ms, end } the last finished pause
     shift:     lastPause.id once the host moved the game's timers on by ms

   Pages call GnLife.sync(room, ctx) on every room snapshot. ctx:
     side "tv" | "phone", code, uid, game, stage, inGame, over, isHost,
     name, anon (phone, not signed in), write(patch) -> promise (patch
     paths are relative to rooms/{code}), now() -> server ms,
     onQuit() (TV: go to the menu), node (game key whose timers to shift),
     shift(lastPause, room) -> patch (optional, replaces the generic shift),
     hostPause(pause, room) (optional, host only: run the game's own pause).
   GnLife.frozen() is true while paused (and briefly while the host's
   timer shift is pending); expiry timers and ticks check it. */
(function () {
  if (window.GnLife) return;

  /* Chrome logs a console error if vibrate runs before a tap or key.
     Wrap the native call so every page that loads gn-life stays quiet. */
  var gestured = false;
  function markGesture() { gestured = true; }
  function vibe(pattern) {
    if (!gestured) return false;
    try {
      if (!navigator.vibrate) return false;
      return navigator.vibrate(pattern);
    } catch (e) { return false; }
  }
  try {
    if (navigator.vibrate && !navigator.vibrate._gnWrapped) {
      var rawVibe = navigator.vibrate.bind(navigator);
      var wrapped = function (pattern) {
        if (!gestured) return false;
        try { return rawVibe(pattern); } catch (e) { return false; }
      };
      wrapped._gnWrapped = true;
      navigator.vibrate = wrapped;
    }
  } catch (eWrap) {}
  document.addEventListener("pointerdown", markGesture, true);
  document.addEventListener("touchstart", markGesture, true);
  document.addEventListener("keydown", markGesture, true);
  document.addEventListener("mousedown", markGesture, true);

  var FOLDERS = { trivia: "trivia", wheel: "wheel", close: "close", survey: "survey", charades: "charades", dialin: "dialin", doodle: "doodle", punchline: "punchline", priorities: "priorities", mole: "mole", wtj: "wtj", ridgefire: "ridgefire", blockbuster: "blockbuster", take5tv: "take5tv", words: "words", halls: "halls", dungeons: "dungeons", ringout: "ringout", vault: "vault", blitz: "blitz", wagers: "wagers", buzzer: "room", room: "room", lobby: "lobby" };
  var room = null;
  var ctx = null;
  var styled = false;
  var layer = null;
  var view = "";
  var sheetOpen = false;
  var following = "";
  var shifting = "";
  var trapArmed = false;
  var lastFocus = null;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function life() { return (room && room.life) || {}; }
  function now() { return ctx && ctx.now ? ctx.now() : Date.now(); }
  function isTv() { return !!(ctx && ctx.side === "tv"); }
  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  var LAST_KEY = "gn-last-room";
  function currentKey() {
    try { if (window.HubAuth && window.HubAuth.profileKey) return String(window.HubAuth.profileKey() || ""); } catch (e) {}
    return "";
  }
  function inRoom() {
    return !!(ctx && !isTv() && ctx.code && /^[A-Z]{4}$/.test(ctx.code) && !life().closed);
  }
  function remember() {
    if (!inRoom() || ctx.over) return;
    var rec = { code: ctx.code, game: ctx.game || "", profileKey: currentKey() || (ctx.profileKey || "") };
    store(LAST_KEY, JSON.stringify(rec));
  }
  function forgetIf(code) {
    try {
      var raw = load(LAST_KEY);
      if (!raw) return;
      if (!code) { store(LAST_KEY, null); return; }
      var rec = JSON.parse(raw);
      if (rec && rec.code === code) store(LAST_KEY, null);
    } catch (e) {}
  }
  function sstore(k, v) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} }
  function sload(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function write(patch) {
    if (!ctx || !ctx.write) return null;
    try {
      var p = ctx.write(patch);
      if (p && p.then) p.then(null, function (e) { if (window.console) console.warn("GnLife write", e); });
      return p;
    } catch (e) { return null; }
  }
  function closedAt() {
    try { if (ctx && typeof ctx.stamp === "function") return ctx.stamp(); } catch (e) {}
    try {
      if (window.firebase && firebase.database && firebase.database.ServerValue) {
        return firebase.database.ServerValue.TIMESTAMP;
      }
    } catch (e2) {}
    return now();
  }
  function rid() { return Math.random().toString(36).slice(2, 10); }

  function css() {
    if (styled) return;
    styled = true;
    var s = document.createElement("style");
    s.textContent =
      ".gnl{position:fixed;top:0;left:0;right:0;bottom:0;z-index:9000;display:-webkit-box;display:-webkit-flex;display:flex;-webkit-box-align:center;-webkit-align-items:center;align-items:center;-webkit-box-pack:center;-webkit-justify-content:center;justify-content:center;background:rgba(8,6,14,.72);}" +
      ".gnl[hidden]{display:none}" +
      ".gnl-card{background:#1f1a2b;color:#f7f0e6;border:1px solid rgba(255,255,255,.14);border-radius:20px;padding:22px 20px;width:86%;max-width:360px;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.5);font-family:inherit}" +
      ".gnl-card h2{margin:0 0 6px;font-size:24px;line-height:1.15}" +
      ".gnl-card p{margin:0 0 16px;opacity:.85;font-size:15px;line-height:1.35}" +
      ".gnl-card .btn{margin-top:10px}" +
      ".gnl-card .gnl-b{display:block;width:100%;margin-top:10px}" +
      ".gnl-wait{display:inline-block;width:10px;height:10px;border-radius:50%;background:currentColor;margin:0 4px 0 0;-webkit-animation:gnlp 1s infinite alternate;animation:gnlp 1s infinite alternate}" +
      "@-webkit-keyframes gnlp{from{opacity:.25}to{opacity:1}}@keyframes gnlp{from{opacity:.25}to{opacity:1}}" +
      ".gnl.is-tv .gnl-card{max-width:none;width:auto;min-width:34rem;padding:2.6rem 3.4rem;border-radius:1.6rem}" +
      ".gnl.is-tv h2{font-size:3.4rem;margin-bottom:.6rem}.gnl.is-tv p{font-size:1.6rem;margin-bottom:1.6rem}" +
      ".gnl.is-tv .gnl-row .tv-btn{margin:0 .6rem;min-width:12rem}" +
      ".gnl-row{display:-webkit-box;display:-webkit-flex;display:flex;-webkit-box-pack:center;-webkit-justify-content:center;justify-content:center;-webkit-flex-wrap:wrap;flex-wrap:wrap}" +
      ".gnl-toast{position:fixed;left:12px;right:12px;bottom:14px;z-index:8900;background:#241e33;color:#f7f0e6;border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:12px 12px 12px 16px;box-shadow:0 10px 30px rgba(0,0,0,.45);display:-webkit-box;display:-webkit-flex;display:flex;-webkit-box-align:center;-webkit-align-items:center;align-items:center;font-size:14px;line-height:1.3;max-width:460px;margin:0 auto;-webkit-transform:translateY(0);transform:translateY(0);-webkit-transition:opacity .3s,-webkit-transform .3s;transition:opacity .3s,transform .3s}" +
      ".gnl-toast.is-gone{opacity:0;-webkit-transform:translateY(20px);transform:translateY(20px);pointer-events:none}" +
      ".gnl-toast .gnl-tx{-webkit-box-flex:1;-webkit-flex:1;flex:1;margin-right:8px}" +
      ".gnl-toast b{display:block;font-size:15px;margin-bottom:2px}" +
      ".gnl-toast a,.gnl-toast button.gnl-go{white-space:nowrap;background:#ff8a5b;color:#2a140e;border:0;border-radius:999px;padding:8px 14px;font-weight:800;text-decoration:none;font-size:14px;margin-right:6px}" +
      ".gnl-toast button.gnl-x{background:transparent;border:0;color:inherit;opacity:.7;font-size:22px;line-height:1;padding:4px 6px;cursor:pointer}" +
      ".gnl-toast.is-top{bottom:auto;top:76px;top:calc(76px + env(safe-area-inset-top, 0px))}" +
      ".gnl-toast.is-top.is-gone{-webkit-transform:translateY(-20px);transform:translateY(-20px)}" +
      /* Sign-in nudge sits in normal flow under the game bar, so it cannot cover a bottom reaction row or a fixed end-screen button. */
      ".gnl-toast.is-auth{position:relative;left:auto;right:auto;top:auto;bottom:auto;z-index:1;width:100%;max-width:460px;margin:8px auto 10px;box-sizing:border-box;padding:6px 6px 6px 12px}" +
      ".gnl-toast.is-auth[data-pad]{width:auto;margin-left:12px;margin-right:12px}" +
      ".gnl-toast.is-auth[data-notch]{margin-top:8px;margin-top:calc(8px + env(safe-area-inset-top, 0px))}" +
      ".gnl-toast.is-auth.is-gone{-webkit-transform:translateY(-12px);transform:translateY(-12px)}" +
      ".gnl-toast.is-auth .gnl-tx{min-width:0;overflow-wrap:anywhere}" +
      ".gnl-toast.is-auth a{min-width:44px;min-height:44px;box-sizing:border-box;display:-webkit-box;display:-webkit-flex;display:flex;-webkit-box-align:center;-webkit-align-items:center;align-items:center;-webkit-box-pack:center;-webkit-justify-content:center;justify-content:center;padding:0 14px;-webkit-flex-shrink:0;flex-shrink:0}" +
      ".gnl-toast.is-auth button.gnl-x{opacity:1;color:#f7f0e6;width:44px;height:44px;min-width:44px;min-height:44px;padding:0;margin:0;font-size:28px;line-height:1;-webkit-flex-shrink:0;flex-shrink:0;border-radius:12px;display:-webkit-box;display:-webkit-flex;display:flex;-webkit-box-align:center;-webkit-align-items:center;align-items:center;-webkit-box-pack:center;-webkit-justify-content:center;justify-content:center}" +
      ".gnl-toast.is-auth a:focus,.gnl-toast.is-auth button.gnl-x:focus{outline:2px solid #ffd0b0;outline-offset:-3px}" +
      /* Left of the score column (the right 30%). A right-side toast sat on the scores. */
      ".gnl-toast.is-tv{top:11vh;right:auto;bottom:auto;left:23vw;width:30vw;max-width:32vw;font-size:1.2rem;padding:.8rem 1rem;border-radius:1.2rem}" +
      ".gnl-toast.is-tv b{font-size:1.6rem}" +
      ".gnl-ask{margin:0 0 18px;font-size:22px;line-height:1.1;font-weight:800;letter-spacing:.02em}" +
      ".gnl-stay{display:block;width:100%;min-height:56px;font-size:20px;font-weight:800;margin-top:4px}" +
      ".gnl-crown{position:fixed;top:0;left:0;right:0;bottom:0;z-index:9100;display:-webkit-box;display:-webkit-flex;display:flex;-webkit-box-align:center;-webkit-align-items:center;align-items:center;-webkit-box-pack:center;-webkit-justify-content:center;justify-content:center;pointer-events:none;background:rgba(8,6,14,.55);-webkit-animation:gnlcf 2.4s ease both;animation:gnlcf 2.4s ease both}" +
      ".gnl-crown svg{width:46vw;max-width:220px;height:auto;-webkit-animation:gnlcp 2.4s cubic-bezier(.2,1.4,.4,1) both;animation:gnlcp 2.4s cubic-bezier(.2,1.4,.4,1) both;-webkit-filter:drop-shadow(0 8px 24px rgba(255,200,40,.55));filter:drop-shadow(0 8px 24px rgba(255,200,40,.55))}" +
      ".gnl-crown b{position:absolute;margin-top:150px;font-size:26px;font-weight:800;letter-spacing:.06em;color:#ffe07a;text-transform:uppercase;-webkit-animation:gnlcp 2.4s ease both;animation:gnlcp 2.4s ease both}" +
      "@-webkit-keyframes gnlcf{0%{opacity:0}12%{opacity:1}80%{opacity:1}100%{opacity:0}}@keyframes gnlcf{0%{opacity:0}12%{opacity:1}80%{opacity:1}100%{opacity:0}}" +
      "@-webkit-keyframes gnlcp{0%{-webkit-transform:scale(.2) rotate(-14deg);transform:scale(.2) rotate(-14deg)}30%{-webkit-transform:scale(1.15) rotate(4deg);transform:scale(1.15) rotate(4deg)}45%{-webkit-transform:scale(1) rotate(0);transform:scale(1) rotate(0)}100%{-webkit-transform:scale(1);transform:scale(1)}}" +
      "@keyframes gnlcp{0%{-webkit-transform:scale(.2) rotate(-14deg);transform:scale(.2) rotate(-14deg)}30%{-webkit-transform:scale(1.15) rotate(4deg);transform:scale(1.15) rotate(4deg)}45%{-webkit-transform:scale(1) rotate(0);transform:scale(1) rotate(0)}100%{-webkit-transform:scale(1);transform:scale(1)}}" +
      ".gnl-go{display:block;width:auto;min-width:42%;margin:16px auto 0;min-height:36px;font-size:14px;font-weight:700;padding:8px 16px;opacity:.75;background:transparent;border:1px solid rgba(255,255,255,.28);color:inherit;border-radius:999px}";
    (document.head || document.documentElement).appendChild(s);
  }

  function ensureLayer() {
    css();
    if (layer && layer.parentNode) return layer;
    layer = document.createElement("div");
    layer.className = "gnl" + (isTv() ? " is-tv" : "");
    layer.id = "gn-life";
    layer.setAttribute("role", "dialog");
    layer.setAttribute("aria-modal", "true");
    layer.hidden = true;
    document.body.appendChild(layer);
    layer.addEventListener("click", function (ev) {
      var t = ev.target;
      while (t && t !== layer && !(t.getAttribute && t.getAttribute("data-gnl"))) t = t.parentNode;
      if (!t || t === layer) return;
      act(t.getAttribute("data-gnl"));
    });
    return layer;
  }

  function btn(actName, label, gold) {
    if (isTv()) return '<button type="button" class="tv-btn tv-focus' + (gold ? " tv-gold" : "") + '" data-gnl="' + actName + '">' + esc(label) + "</button>";
    return '<button type="button" class="btn gnl-b ' + (gold ? "btn-gold" : "btn-ghost") + '" data-gnl="' + actName + '">' + esc(label) + "</button>";
  }
  function paint(id, html) {
    var el = ensureLayer();
    if (view === id && el.getAttribute("data-html") === html) return;
    var wasOpen = !el.hidden;
    if (!wasOpen) lastFocus = document.activeElement;
    view = id;
    el.setAttribute("data-html", html);
    el.setAttribute("data-view", id);
    el.innerHTML = '<div class="gnl-card">' + html + "</div>";
    el.hidden = false;
    var first = el.querySelector("[data-gnl]");
    if (first && (isTv() || !wasOpen)) { try { first.focus(); } catch (e) {} }
  }
  function hide() {
    if (!layer || layer.hidden) { view = ""; return; }
    layer.hidden = true;
    layer.innerHTML = "";
    layer.setAttribute("data-html", "");
    view = "";
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }

  function canRun() { return !!(ctx && (isTv() || ctx.isHost)); }
  function canPauseNow() { return !!(ctx && ctx.inGame && !life().closed); }

  /* ---------- actions ---------- */

  function pause() {
    if (!canPauseNow() || life().pause) return;
    write({ "life/pause": { at: now(), by: ctx.uid || "tv", name: isTv() ? "TV" : String(ctx.name || "Someone").slice(0, 16) } });
  }
  function resume() {
    var L = life();
    var p = L.pause;
    if (!p) return;
    var t = now();
    var ms = Math.max(0, t - (p.at || t));
    var at = p.at || t;
    var lp = L.lastPause;
    if (lp && lp.id && L.shift !== lp.id) { ms += lp.ms || 0; at = Math.min(at, lp.at || at); }
    write({ "life/pause": null, "life/lastPause": { id: rid(), at: at, ms: ms, end: t } });
  }
  function quit() {
    if (!canRun()) return;
    var c = ctx;
    var gone = false;
    var go = function () {
      if (gone) return;
      gone = true;
      if (c && c.onQuit) c.onQuit("quit");
    };
    var p = close("quit");
    if (p && p.then) {
      p.then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function close(why) {
    if (!ctx || life().closed) return null;
    return write({ "life/closed": closedAt(), "life/why": why || "done", "life/pause": null });
  }

  function act(name) {
    if (name === "pause") { sheetOpen = false; pause(); render(); }
    else if (name === "resume") resume();
    else if (name === "quit") { sheetOpen = false; quit(); }
    else if (name === "keep") { sheetOpen = false; render(); }
    else if (name === "leave") { sheetOpen = false; leaveMe(); }
    else if (name === "home") leaveMe();
    else if (name === "again") playAgain();
  }
  function homeUrl() {
    if (ctx && ctx.home) return ctx.home;
    var link = document.querySelector('.game-bar-start a[href$="index.html"]');
    return link ? link.href : "../../index.html";
  }
  var refreshLeft = false;
  function forgetRefresh() {
    refreshLeft = true;
    sstore("gn-join-refresh", null);
  }
  function rememberRefresh() {
    var mine, game;
    if (refreshLeft || !ctx || isTv() || !ctx.uid) return;
    game = document.body && document.body.getAttribute("data-companion");
    if (!game || game === "lobby") return;
    mine = room && room.players && room.players[ctx.uid];
    if (!room || life().closed || !mine || !mine.name || (room.house && room.house.kick && kickedNow(mine.name))) {
      sstore("gn-join-refresh", null);
      return;
    }
    sstore("gn-join-refresh", JSON.stringify({ code: ctx.code, game: game, name: mine.name }));
  }
  function kickedNow(name) {
    var kick = room.house.kick, k;
    for (k in kick) {
      if (Object.prototype.hasOwnProperty.call(kick, k) && kick[k] &&
          String(kick[k] === true ? k : kick[k]).toLowerCase() === String(name).toLowerCase()) return true;
    }
    return false;
  }
  function leaveMe() {
    var before = sload("gn-join-refresh");
    forgetRefresh();
    var r = ctx && ctx.onLeave ? ctx.onLeave() : undefined;
    if (r === false) { refreshLeft = false; sstore("gn-join-refresh", before); return; }
    if (r && typeof r.then === "function") {
      var done = false, go = function () { if (done) return; done = true; leaveNow(); };
      r.then(go, go);
      setTimeout(go, 3500);
      return;
    }
    leaveNow();
  }

  /* ---------- render ---------- */

  function render() {
    if (!ctx) return;
    var L = life();
    if (L.closed) { sheetOpen = false; renderClosed(L); return; }
    if (L.pause) { sheetOpen = false; renderPaused(L.pause); return; }
    if (sheetOpen && (isTv() ? ctx.inGame : inRoom())) { renderSheet(); return; }
    sheetOpen = false;
    hide();
  }
  function renderPaused(p) {
    var who = p.by === (ctx.uid || "tv") && !isTv() ? "You paused the game." : (p.name ? esc(p.name) + " paused the game." : "The game is paused.");
    var html = "<h2>Paused</h2><p>" + who + "</p>";
    if (isTv()) html += '<div class="gnl-row">' + btn("resume", "Resume", true) + (canRun() ? btn("quit", "Quit game") : "") + "</div>";
    else html += btn("resume", "Resume", true) + (canRun() ? btn("quit", "Quit game") : btn("leave", "Leave game"));
    paint("paused", html);
  }
  function renderSheet() {
    var html;
    if (isTv()) {
      html = "<h2>Leave the game?</h2><p>Pause to take a break, or quit to end it for everyone.</p>" +
        '<div class="gnl-row">' + btn("pause", "Pause", true) + btn("quit", "Quit game") + btn("keep", "Keep playing") + "</div>";
    } else {
      html = '<p class="gnl-ask">Leave?</p>' +
        (ctx.isHost && ctx.leaveNote ? "<p>" + esc(ctx.leaveNote) + "</p>" : "") +
        '<button type="button" class="btn btn-gold gnl-b gnl-stay" data-gnl="keep">Stay</button>' +
        '<button type="button" class="btn gnl-go" data-gnl="leave">Leave</button>' +
        (ctx.isHost && ctx.hostQuit ? '<button type="button" class="btn gnl-go" data-gnl="quit">End game for all</button>' : "");
    }
    paint("sheet", html);
  }
  function renderClosed(L) {
    if (isTv()) { hide(); return; }
    if (L.next && /^[A-Z]{4}$/.test(L.next)) { follow(L.next, L.nextGame); return; }
    var title = L.why === "quit" ? "Game ended" : L.why === "menu" ? "Back to the menu" : "Game over";
    var line = L.why === "quit" ? "The game was ended for everyone." : L.why === "menu" ? "This lobby closed." : "Thanks for playing!";
    var tv = !!(room && room.tvId);
    var html = "<h2>" + title + "</h2><p>" + line + "</p>";
    if (tv && now() - (L.closed || 0) < 30 * 60 * 1000) html += '<p><span class="gnl-wait"></span>Waiting for the TV to pick the next game…</p>';
    html += btn("again", "Play again", true) + btn("home", "Back to Game Night");
    paint("closed", html);
  }

  /* Fresh lobby in this mode. Forget the closed room so quick-host and
     resume do not pull it back in. */
  function playAgain() {
    var game = (ctx && ctx.game) || "";
    if (game) {
      store("gn-qh-" + game, null);
      store("gn-player-" + game, null);
      if (game === "trivia") {
        store("gn-qh-trivia-answer", null);
        store("gn-qh-trivia-pursuit", null);
        store("gn-qh-trivia-vote", null);
        store("gn-qh-trivia-fib", null);
        store("gn-player-trivia-answer", null);
        store("gn-player-trivia-pursuit", null);
        store("gn-player-trivia-vote", null);
        store("gn-player-trivia-fib", null);
      }
      store("gn-host-code-" + game, null);
      if (game === "room" || game === "buzzer" || game === "spontuneous") {
        store("gn-player", null);
        store("gn-host-code", null);
      }
    }
    allowLeave = true;
    var folder = FOLDERS[game] || FOLDERS[(ctx && ctx.game)] || "room";
    var here = location.pathname.replace(/[^\/]*$/, "");
    var url = here.replace(/companions\/[^\/]+\/$/, "companions/" + folder + "/") + "index.html";
    var q = [];
    if (/[?&]emu=1/.test(location.search) || sload("gn-emu") === "1") q.push("emu=1");
    location.replace(url + (q.length ? "?" + q.join("&") : ""));
  }

  /* Follow the TV to its next room: same name, old host goes first so it
     keeps hosting. */
  function follow(next, game) {
    if (following === next) return;
    following = next;
    paint("follow", "<h2>Next game</h2><p><span class=\"gnl-wait\"></span>Joining the next game…</p>");
    var folder = FOLDERS[game] || FOLDERS[ctx.game] || "room";
    var go = function () {
      var url;
      if (ctx.followUrl) url = ctx.followUrl(next, game);
      else {
        var here = location.pathname.replace(/[^\/]*$/, "");
        url = here.replace(/companions\/[^\/]+\/$/, "companions/" + folder + "/") + "index.html?room=" + next;
        if (ctx.name) url += "&name=" + encodeURIComponent(ctx.name);
        if (ctx.isHost) url += "&host=1";
        if (/[?&]emu=1/.test(location.search) || sload("gn-emu") === "1") url += "&emu=1";
      }
      allowLeave = true;
      location.replace(url);
    };
    setTimeout(go, ctx.isHost ? 150 : 1400);
  }

  /* ---------- the host moves timers on by the paused time ---------- */

  var SHIFT_KEYS = { endsAt: 1, tend: 1, deadline: 1, nextAt: 1, due: 1 };
  function genericShift(lp) {
    var patch = {};
    var keys = ctx.node != null ? [ctx.node] : [];
    function walk(obj, path, depth) {
      if (!obj || typeof obj !== "object" || depth > 4) return;
      for (var k in obj) {
        if (!obj.hasOwnProperty(k)) continue;
        var v = obj[k];
        if (SHIFT_KEYS[k] && typeof v === "number" && v > lp.at && (!obj.status || obj.status === "run")) {
          patch[path + "/" + k] = v + lp.ms;
        } else if (v && typeof v === "object") walk(v, path + "/" + k, depth + 1);
      }
    }
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] === "") walk(room, "", 0);
      else walk(room[keys[i]], keys[i], 0);
    }
    var out = {};
    for (var p in patch) if (patch.hasOwnProperty(p)) out[p.charAt(0) === "/" ? p.slice(1) : p] = patch[p];
    return out;
  }
  /* The host's own game pause (trivia, blockbuster) runs too, once. */
  var hostPausedAt = 0;
  function maybeHostPause() {
    var p = life().pause;
    if (!p || !ctx || isTv() || !ctx.isHost || !ctx.hostPause || hostPausedAt === p.at) return;
    hostPausedAt = p.at;
    try { ctx.hostPause(p, room); } catch (e) {}
  }
  function maybeShift() {
    var L = life();
    var lp = L.lastPause;
    if (!ctx || !ctx.isHost || isTv() || L.pause || !lp || !lp.id || L.shift === lp.id || shifting === lp.id) return;
    shifting = lp.id;
    var patch = ctx.shift ? ctx.shift(lp, room) : genericShift(lp);
    patch = patch || {};
    patch["life/shift"] = lp.id;
    write(patch);
  }

  /* ---------- sign-in nudge: rare, small, never blocks ----------
     The banner lives in normal document flow at the top of the phone
     page (under the game bar, below the notch when there is no bar).
     A fixed bottom toast covered reaction rows and end-screen buttons. */

  var NUDGE_KEY = "gn-nudge-signin";
  var NUDGE_SESSION = "gn-nudge-session";
  var nudged = false;
  function nudgeState() {
    try { return JSON.parse(load(NUDGE_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function placeNudge(el) {
    var main = document.querySelector("main");
    if (main) {
      /* Dial In's finale trophy sits at the top of main; park the card after it. */
      if (document.body && document.body.getAttribute("data-companion") === "dialin") {
        main.appendChild(el);
        return;
      }
      if (main.firstChild) main.insertBefore(el, main.firstChild);
      else main.appendChild(el);
      return;
    }
    el.setAttribute("data-pad", "1");
    var bar = document.querySelector(".game-bar");
    var body = document.body || document.documentElement;
    if (bar && bar.parentNode) {
      bar.parentNode.insertBefore(el, bar.nextSibling);
      return;
    }
    el.setAttribute("data-notch", "1");
    if (body.firstChild) body.insertBefore(el, body.firstChild);
    else body.appendChild(el);
  }
  function maybeNudge() {
    if (nudged || isTv() || !ctx.over || !ctx.anon) return;
    if (sload(NUDGE_SESSION) === "1") return;
    var st = nudgeState();
    var t = Date.now();
    if (st.no && t - st.no < 60 * 864e5) return;
    if (st.shown && t - st.shown < 7 * 864e5) return;
    nudged = true;
    setTimeout(function () {
      if (!ctx || !ctx.over || life().closed) return;
      showNudge();
    }, 2500);
  }
  function showNudge() {
    css();
    var st = nudgeState();
    st.shown = Date.now();
    store(NUDGE_KEY, JSON.stringify(st));
    var el = document.createElement("div");
    el.className = "gnl-toast is-auth is-gone";
    el.id = "gn-nudge";
    el.setAttribute("role", "status");
    var profile = (ctx && ctx.profile) || homeUrl().replace(/index\.html.*$/, "profile.html");
    el.innerHTML = '<span class="gnl-tx"><b>Save your name and scores</b>Sign in so they follow you to any phone.</span>' +
      '<a class="gnl-in" href="' + esc(profile) + '" data-n="go">Sign in</a><button type="button" class="gnl-x" data-n="no" aria-label="Dismiss">\u00d7</button>';
    placeNudge(el);
    var dismissed = false;
    var hideTimer = 0;
    var gone = function () {
      dismissed = true;
      clearTimeout(hideTimer);
      if (el.className.indexOf("is-gone") === -1) el.className += " is-gone";
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
    };
    setTimeout(function () { if (!dismissed) el.className = "gnl-toast is-auth"; }, 30);
    el.addEventListener("click", function (ev) {
      var t = ev.target;
      var n = "";
      while (t && t !== el) {
        if (t.getAttribute && t.getAttribute("data-n")) { n = t.getAttribute("data-n"); break; }
        t = t.parentNode;
      }
      if (n === "no") {
        sstore(NUDGE_SESSION, "1");
        var s = nudgeState();
        s.no = Date.now();
        store(NUDGE_KEY, JSON.stringify(s));
        gone();
      }
      if (n === "go") allowLeave = true;
    });
    hideTimer = setTimeout(gone, 14000);
  }

  /* ---------- one-time tips ---------- */

  var tipTimer = 0;
  function markTip(on) {
    if (!document.body) return;
    var cls = document.body.className || "";
    if (on) {
      if (cls.indexOf("gn-tip-live") === -1) document.body.className = (cls + " gn-tip-live").replace(/^\s+/, "");
    } else if (cls.indexOf("gn-tip-live") !== -1) {
      document.body.className = cls.replace(/\bgn-tip-live\b/g, "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    }
  }
  function tip(id, title, text, opts) {
    opts = opts || {};
    var key = "gn-tip-" + id;
    if (!opts.force && load(key)) return false;
    store(key, String(Date.now()));
    css();
    var old = document.getElementById("gn-tip");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement("div");
    el.className = "gnl-toast is-gone" + (opts.tv ? " is-tv" : opts.bottom ? "" : " is-top");
    el.id = "gn-tip";
    el.setAttribute("role", "status");
    el.setAttribute("data-tip", id);
    el.innerHTML = '<span class="gnl-tx"><b>' + esc(title) + "</b>" + esc(text) + "</span>" +
      (opts.tv ? "" : '<button type="button" class="gnl-x" aria-label="Got it">\u00d7</button>');
    document.body.appendChild(el);
    if (opts.tv) markTip(true);
    setTimeout(function () { el.className = el.className.replace(" is-gone", ""); }, 30);
    var gone = function () {
      el.className += " is-gone";
      if (opts.tv) markTip(false);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
    };
    el.addEventListener("click", gone);
    clearTimeout(tipTimer);
    tipTimer = setTimeout(gone, opts.ms || 9000);
    return true;
  }

  /* Clear a tip early, e.g. when the game shows its own toast where the tip sits. */
  function hideTip() {
    var el = document.getElementById("gn-tip");
    clearTimeout(tipTimer);
    markTip(false);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  /* ---------- phone Home link and back button ---------- */

  var allowLeave = false;
  function wantsSheet() { return !!(inRoom() && !allowLeave); }
  function isHubHome(a) {
    if (!a || a.tagName !== "A") return false;
    try {
      var u = new URL(a.getAttribute("href") || a.href, location.href);
      var path = u.pathname || "";
      if (path.indexOf("/companions/") !== -1) return false;
      return /index\.html$/i.test(path) || /\/$/.test(path) || /\/blockbuster-buzzer\/?$/.test(path);
    } catch (e) { return false; }
  }
  document.addEventListener("click", function (ev) {
    var a = ev.target;
    while (a && a !== document && a.tagName !== "A") a = a.parentNode;
    if (!a || a === document || !isHubHome(a)) return;
    if (!wantsSheet()) {
      if (ctx && !isTv() && ctx.over && ctx.isHost && !(room && room.tvId) && !life().closed) close("done");
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    openSheet();
  }, true);
  function armTrap() {
    if (trapArmed || isTv() || !window.history || !history.pushState) return;
    trapArmed = true;
    try { history.pushState({ gnLife: 1 }, "", location.href); } catch (e) { trapArmed = false; }
  }
  window.addEventListener("popstate", function () {
    if (!trapArmed) return;
    trapArmed = false;
    if (wantsSheet()) { openSheet(); armTrap(); return; }
    try { history.back(); } catch (e) {}
  });
  function openSheet() {
    if (!ctx || life().closed) return false;
    if (isTv() && !ctx.inGame) return false;
    if (!isTv() && !inRoom()) return false;
    if (life().pause) { render(); return true; }
    sheetOpen = true;
    render();
    return true;
  }

  /* TV remote: arrows stay inside the dialog; Back opens or closes it. */
  function isBackKey(ev) {
    var k = ev.keyCode;
    if (k === 461 || k === 10009 || k === 27 || ev.key === "Escape" || ev.key === "GoBack" || ev.key === "BrowserBack") return true;
    if (k === 8) { var t = ev.target; return !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")); }
    return false;
  }
  window.addEventListener("keydown", function (ev) {
    if (!ctx || !isTv()) return;
    var open = layer && !layer.hidden;
    if (isBackKey(ev)) {
      if (open && view === "sheet") { sheetOpen = false; render(); ev.preventDefault(); ev.stopPropagation(); return; }
      if (!open && ctx.inGame && !life().closed) { openSheet(); ev.preventDefault(); ev.stopPropagation(); }
      return;
    }
    if (!open) return;
    var kc = ev.keyCode;
    var dir = kc === 37 || kc === 38 ? -1 : kc === 39 || kc === 40 ? 1 : 0;
    if (!dir) return;
    var list = layer.querySelectorAll("[data-gnl]");
    if (!list.length) return;
    var at = -1;
    for (var i = 0; i < list.length; i++) if (list[i] === document.activeElement) at = i;
    var next = at === -1 ? 0 : (at + dir + list.length) % list.length;
    try { list[next].focus(); } catch (e) {}
    ev.preventDefault();
    ev.stopPropagation();
  }, true);

  /* TV rooms nobody used: the TV remembers the rooms it opened and, once they
     are 20 minutes old, deletes the ones that ended or never got a player.
     (secret/ belongs to the host phone, so only rooms/ and beats/ go.) */
  function tvTrack(code) {
    if (!code) return;
    var list = [];
    try { list = JSON.parse(load("gn-tv-rooms") || "[]"); } catch (e) { list = []; }
    if (!list || !list.push) list = [];
    for (var i = list.length - 1; i >= 0; i--) if (list[i].c === code) list.splice(i, 1);
    list.push({ c: code, t: Date.now() });
    store("gn-tv-rooms", JSON.stringify(list.slice(-30)));
  }
  function tvSweep(db, uid, keep) {
    var list = [];
    try { list = JSON.parse(load("gn-tv-rooms") || "[]"); } catch (e) { list = []; }
    if (!list || !list.length || !db || !uid) return;
    var t = Date.now(), young = [], old = [], i;
    for (i = 0; i < list.length; i++) (list[i].c === keep || t - list[i].t < 20 * 60 * 1000 ? young : old).push(list[i]);
    store("gn-tv-rooms", JSON.stringify(young));
    old.forEach(function (e) {
      db.ref("rooms/" + e.c).once("value", function (snap) {
        var d = snap.val();
        if (!d) return;
        if (d.tvId !== uid) return;
        var n = d.players ? Object.keys(d.players).length : 0;
        var over = typeof d.createdAt === "number" && d.createdAt < t - 12 * 60 * 60 * 1000;
        if (n === 0 || over || (d.life && d.life.closed)) {
          db.ref("rooms/" + e.c).remove().then(function () { return db.ref("beats/" + e.c).remove(); }).catch(function () {});
        } else {
          tvTrack(e.c);
        }
      }, function () {});
    });
  }

  /* Host moved to this phone mid-game: a crown pops on screen. */
  function crown(label) {
    css();
    var old = document.getElementById("gn-crown");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement("div");
    el.id = "gn-crown";
    el.className = "gnl-crown";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", "You're the host now");
    el.innerHTML = '<svg viewBox="0 0 34 22" aria-hidden="true"><path fill="#ffd43b" stroke="#1a1422" stroke-width="1.5" stroke-linejoin="round" d="M2 20 4 5l8 7 5-10 5 10 8-7 2 15z"/><circle cx="4" cy="5" r="1.8" fill="#fff3bf"/><circle cx="17" cy="2.4" r="1.8" fill="#fff3bf"/><circle cx="30" cy="5" r="1.8" fill="#fff3bf"/></svg>' + (label ? "<b>" + esc(label) + "</b>" : "");
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2500);
  }
  /* Leave for the hub after the page has cleaned up its seat. */
  function leaveNow() {
    forgetRefresh();
    allowLeave = true;
    location.href = homeUrl();
  }
  function goLobby() {
    var next, name, q;
    allowLeave = true;
    next = (ctx && ctx.code) || urlRoom();
    name = (ctx && ctx.name) || "";
    q = [];
    if (next) q.push("room=" + next);
    if (name) q.push("name=" + encodeURIComponent(name));
    if (ctx && ctx.isHost) q.push("host=1");
    try {
      if (/[?&]emu=1/.test(location.search) || sload("gn-emu") === "1") q.push("emu=1");
    } catch (e) {}
    location.replace(location.pathname.replace(/[^\/]*$/, "").replace(/companions\/[^\/]+\/$/, "companions/lobby/") + "index.html" + (q.length ? "?" + q.join("&") : ""));
  }

  /* ---------- TV presence ----------
     A TV page (body.tv, or the TV picker) writes rooms/{code}/tvSeen every
     10 s while it shows that room (the room code is in the page URL). When
     the TV leaves the page the writes stop. Phones treat a lobby whose
     tvSeen is older than 45 s as "no TV": they can't join it and the home
     Resume chip hides it. Rooms without tvSeen (older rooms, the Roku
     channel) are left alone. Nothing is written to life, so a TV that comes
     back (reload, sleep) picks its room up again and the phones follow. */
  var TV_BEAT_MS = 10000;
  var TV_STALE_MS = 45000;
  var tvBeatOn = false;
  function isTvPage() {
    try {
      if (document.body && /(^|\s)tv(\s|$)/.test(document.body.className || "")) return true;
      return /\/tv-picker\.html$/i.test(location.pathname || "");
    } catch (e) { return false; }
  }
  function urlRoom() {
    var m = /[?&](?:room|code)=([^&#]*)/.exec(location.search || "");
    var c = m ? decodeURIComponent(m[1].replace(/\+/g, " ")).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4) : "";
    return c.length === 4 ? c : "";
  }
  function compat() {
    try {
      if (!window.firebase || !firebase.apps || !firebase.apps.length) return null;
      return { db: firebase.database(), auth: firebase.auth(), ts: firebase.database.ServerValue.TIMESTAMP };
    } catch (e) { return null; }
  }
  function tvBeat() {
    var c = urlRoom();
    var fb = compat();
    if (!c || !fb) return;
    var user = fb.auth.currentUser;
    if (!user) return;
    var uid = user.uid;
    fb.db.ref("rooms/" + c).once("value", function (snap) {
      var d = snap.val();
      if (!d || d.tvId !== uid || (d.life && d.life.closed)) return;
      fb.db.ref("rooms/" + c + "/tvSeen").set(fb.ts).catch(function () {});
    }, function () {});
  }
  function startTvBeat() {
    if (tvBeatOn || !isTvPage()) return;
    tvBeatOn = true;
    tvBeat();
    setInterval(tvBeat, TV_BEAT_MS);
    /* The TV pages put ?room= in the URL after they open a room (often a
       second or two after load). Beat as soon as that happens. */
    var h = window.history;
    if (h && h.replaceState) {
      var origReplace = h.replaceState, origPush = h.pushState;
      h.replaceState = function () { var r = origReplace.apply(this, arguments); setTimeout(tvBeat, 0); return r; };
      if (origPush) h.pushState = function () { var r = origPush.apply(this, arguments); setTimeout(tvBeat, 0); return r; };
    }
    /* Back on this page from the back/forward cache: beat right away. */
    window.addEventListener("pageshow", function () { tvBeat(); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) tvBeat(); });
  }
  /* Phone side. nowFn returns server ms. Only lobby rooms: a game in
     progress on the phones carries on even if the TV screen goes away. */
  function tvAway(d, nowFn) {
    if (!d || !d.tvId || d.game !== "lobby") return false;
    if (typeof d.tvSeen !== "number") return false;
    var t = nowFn ? nowFn() : Date.now();
    return d.tvSeen < t - TV_STALE_MS;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startTvBeat);
  else startTvBeat();

  /* ---------- public ---------- */

  function sync(data, c) {
    room = data || null;
    ctx = c || ctx;
    if (!ctx) return;
    /* The room is a lobby again (TV Back, host Back to menu, or Playlist
       advancing to the next intro). Follow it to the lobby/picker, same code. */
    if (!isTv() && room && room.game === "lobby" && ctx.game && ctx.game !== "lobby") {
      goLobby();
      return;
    }
    if (isTv() && room && room.game === "lobby" && ctx.game && ctx.game !== "lobby") {
      var tq = ["room=" + encodeURIComponent(ctx.code || "")];
      try {
        if (/[?&]emu=1/.test(location.search) || sload("gn-emu") === "1") tq.push("emu=1");
        var vm = /[?&]via=([a-z]+)/i.exec(location.search || "");
        if (vm) tq.push("via=" + encodeURIComponent(vm[1].toLowerCase()));
      } catch (eTv) {}
      var baseTv = location.pathname.replace(/[^\/]*$/, "").replace(/companions\/[^\/]+\/$/, "");
      location.replace(baseTv + "tv-picker.html" + (tq.length ? "?" + tq.join("&") : ""));
      return;
    }
    if (inRoom()) armTrap();
    if (inRoom() && !ctx.over) remember();
    else if (!isTv() && ctx.code && (life().closed || ctx.over)) forgetIf(ctx.code);
    maybeHostPause();
    maybeShift();
    if (!isTv() && ctx.over && !life().closed) maybeNudge();
    if (window.GnPlaylist && window.GnPlaylist.sync) window.GnPlaylist.sync(room, ctx);
    render();
  }

  function syncAndRemember(data, c) {
    sync(data, c);
    rememberRefresh();
  }

  window.GnLife = {
    sync: syncAndRemember,
    frozen: function () {
      var L = life();
      if (L.pause) return true;
      var lp = L.lastPause;
      if (lp && lp.id && L.shift !== lp.id && now() - (lp.end || 0) < 20000 && room && room.hostId) return true;
      return false;
    },
    paused: function () { return !!life().pause; },
    closed: function () { return !!life().closed; },
    /* TV Back / phone Home. True when the dialog took over (stay put). */
    back: function () {
      if (!ctx) return false;
      if (life().closed) return false;
      if (isTv() && ctx.inGame) return openSheet();
      if (!isTv() && inRoom()) return openSheet();
      return false;
    },
    pause: pause,
    resume: resume,
    close: close,
    /* The TV remembers the room it left, so its next room can call the
       phones over. */
    tvLeft: function (code) { if (code) sstore("gn-tv-prev", code); },
    vibe: vibe,
    tvTakePrev: function () { var v = sload("gn-tv-prev") || ""; sstore("gn-tv-prev", null); return /^[A-Z]{4}$/.test(v) ? v : ""; },
    crown: crown,
    tvTrack: tvTrack,
    tvSweep: tvSweep,
    tvAway: tvAway,
    tvBeat: tvBeat,
    leaveNow: leaveNow,
    tip: tip,
    hideTip: hideTip,
    seenTip: function (id) { return !!load("gn-tip-" + id); },
    reset: function () { sstore("gn-join-refresh", null); room = null; ctx = null; following = ""; sheetOpen = false; nudged = false; hide(); },
    _shiftPatch: function (lp) { return genericShift(lp); }
  };

  /* Phone game pages: host "Back to game menu". TV pages skip it. */
  (function loadBack() {
    var s, nodes, i, src, clean;
    if (window.GnBack || document.getElementById("gn-back-js")) return;
    if (isTvPage()) return;
    src = "gn-back.js";
    nodes = document.getElementsByTagName("script");
    for (i = nodes.length - 1; i >= 0; i--) {
      clean = String(nodes[i].src || "").split("?")[0];
      if (/\/gn-life\.js$/.test(clean)) {
        src = clean.replace(/gn-life\.js$/, "gn-back.js");
        break;
      }
    }
    s = document.createElement("script");
    s.id = "gn-back-js";
    s.src = src;
    (document.head || document.documentElement).appendChild(s);
  })();

  /* Playlist mode overlay / host bar on TV and phone game pages. */
  (function loadPlaylist() {
    var s, nodes, i, src, clean;
    if (window.GnPlaylist || document.getElementById("gn-playlist-js")) return;
    src = "gn-playlist.js";
    nodes = document.getElementsByTagName("script");
    for (i = nodes.length - 1; i >= 0; i--) {
      clean = String(nodes[i].src || "").split("?")[0];
      if (/\/gn-life\.js$/.test(clean)) {
        src = clean.replace(/gn-life\.js$/, "gn-playlist.js");
        break;
      }
    }
    s = document.createElement("script");
    s.id = "gn-playlist-js";
    s.src = src;
    s.onload = function () {
      if (window.GnPlaylist && window.GnPlaylist.sync && room && ctx) window.GnPlaylist.sync(room, ctx);
    };
    (document.head || document.documentElement).appendChild(s);
  })();
})();
