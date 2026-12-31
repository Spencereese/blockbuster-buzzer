/* Applies a companion theme from window.HUB as CSS variables on <html>.
   Companion pages set data-companion on <body> and load registry.js, then
   this file, before the rest of the body so the first paint is themed.
   The hub menu calls HubTheme.cardStyle() so each card previews its game.
   A new game only needs a theme object in registry.js. Motifs (film, stage,
   bull, table) are optional decorations in hub.css. Missing fields keep the
   game-night defaults from :root. */
(function () {
  var FIELDS = {
    bg: "--bg",
    bgGlow: "--bg-glow",
    bgDeep: "--bg-deep",
    surface: "--surface",
    surface2: "--surface-2",
    ink: "--ink",
    inkDim: "--ink-dim",
    accent: "--accent",
    accentHi: "--accent-hi",
    accentInk: "--accent-ink",
    line: "--line",
    danger: "--danger",
    dangerHi: "--danger-hi",
    bar: "--bar",
    barInk: "--bar-ink",
    glow: "--glow",
    markFrom: "--mark-from",
    markTo: "--mark-to",
    markInk: "--mark-ink",
    title: "--title",
    focus: "--focus",
    hot: "--hot",
    overBg: "--over-bg",
    overInk: "--over-ink",
    bannerBg: "--banner-bg"
  };

  var CARD = {
    cardBg: "--card-bg",
    surface: "--card-surface",
    surface2: "--card-surface-2",
    ink: "--card-ink",
    inkDim: "--card-ink-dim",
    title: "--card-title",
    accent: "--card-accent",
    line: "--card-line",
    markFrom: "--card-mark-from",
    markTo: "--card-mark-to",
    markInk: "--card-mark-ink",
    glow: "--card-glow",
    focus: "--card-focus"
  };

  function find(id) {
    var list = (window.HUB && window.HUB.companions) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function paint(theme, el, map) {
    if (!theme || !el) return;
    Object.keys(map).forEach(function (key) {
      var value = theme[key];
      if (value == null || value === "") return;
      el.style.setProperty(map[key], String(value));
    });
  }

  function apply(game) {
    if (!game || !game.theme) return;
    var theme = game.theme;
    var root = document.documentElement;
    paint(theme, root, FIELDS);
    if (theme.scheme) {
      root.style.colorScheme = theme.scheme;
      root.setAttribute("data-scheme", theme.scheme);
    }
    if (theme.motif) root.setAttribute("data-motif", theme.motif);
    else root.removeAttribute("data-motif");
    root.setAttribute("data-theme", game.id);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && theme.themeColor) meta.setAttribute("content", theme.themeColor);
    var schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta && theme.scheme) schemeMeta.setAttribute("content", theme.scheme);
  }

  function cardStyle(theme) {
    if (!theme) return "";
    var bits = [];
    Object.keys(CARD).forEach(function (key) {
      var value = theme[key];
      if (value == null || value === "") return;
      bits.push(CARD[key] + ":" + value);
    });
    return bits.join(";");
  }

  function boot() {
    var id = document.body && document.body.getAttribute("data-companion");
    if (!id) return;
    apply(find(id));
  }

  window.HubTheme = { apply: apply, find: find, cardStyle: cardStyle };

  if (document.body) boot();
  else document.addEventListener("DOMContentLoaded", boot);
})();

/* Phone pages in Playlist Mode: cover the join form while the game joins
   by itself, and carry the saved name through a refresh. Runs before the
   rest of the body is parsed, so the form never paints first. */
(function () {
  "use strict";
  var body = document.body;
  var game = body && body.getAttribute("data-companion");
  var games = {
    close: 1, trivia: 1, dialin: 1, priorities: 1, blitz: 1, ringout: 1,
    take5tv: 1, wheel: 1, survey: 1, punchline: 1, doodle: 1, charades: 1,
    wagers: 1, mole: 1, wtj: 1, words: 1, blockbuster: 1, vault: 1
  };
  if (!game || !games[game] || /(^|\s)tv(\s|$)/.test(body.className || "")) return;
  if (/\/tv\.html$/i.test(location.pathname)) return;
  if (!window.URLSearchParams) return;
  var KEY = "gn-join-refresh";
  var params = new URLSearchParams(location.search);
  var code = String(params.get("room") || params.get("code") || "").toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return;

  function read(storage, key) {
    try { return JSON.parse(window[storage].getItem(key) || "null"); } catch (e) { return null; }
  }
  function clean(v) { return typeof v === "string" ? v.replace(/^\s+|\s+$/g, "") : ""; }
  var name = clean(params.get("name"));
  var reload = false;
  try {
    var nav = window.performance && performance.getEntriesByType ? performance.getEntriesByType("navigation") : null;
    if (nav && nav.length) reload = nav[0].type === "reload";
    else if (window.performance && performance.navigation) reload = performance.navigation.type === 1;
  } catch (e) {}

  if (reload && !name) {
    var last = read("sessionStorage", KEY);
    if (last && last.code === code && last.game === game && clean(last.name)) {
      try {
        var u = new URL(location.href);
        u.searchParams.set("name", clean(last.name));
        history.replaceState(history.state, "", u.pathname + u.search + u.hash);
        name = clean(last.name);
      } catch (e) {}
    }
  }

  if (!name) {
    var keys = { take5tv: ["gn-player-t5"], blitz: ["blitz-session", "gn-last-room"], vault: ["vh-session", "gn-last-room"] };
    var list = keys[game] || ["gn-player-" + game];
    if (game === "trivia") {
      var map = { quiz: "answer", answer: "answer", pursuit: "pursuit", likely: "vote", vote: "vote", fib: "fib" };
      var locked = map[params.get("play")];
      if (locked) list = ["gn-player-trivia-" + locked];
    }
    for (var i = 0; i < list.length && !name; i++) {
      var rec = read("localStorage", list[i]);
      if (rec && String(rec.code || "").toUpperCase() === code && (!rec.game || rec.game === game)) name = clean(rec.name);
    }
  }
  if (!name && (game === "blitz" || game === "vault" || game === "wagers")) {
    try { name = clean(localStorage.getItem("gn-display-name")); } catch (e) {}
  }
  if (!name) return;

  var style = document.createElement("style");
  style.textContent =
    "#gn-joining{position:fixed;top:0;right:0;bottom:0;left:0;z-index:85;display:flex;align-items:center;justify-content:center;" +
    "padding:20px;box-sizing:border-box;background:#16141f;color:#fff;font:700 22px/1.3 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;text-align:center;}";
  document.head.appendChild(style);
  var cover = document.createElement("div");
  cover.id = "gn-joining";
  cover.setAttribute("role", "status");
  cover.textContent = "Joining...";
  body.appendChild(cover);

  var observer = null;
  var timer = null;
  function done() {
    if (observer) observer.disconnect();
    if (timer) clearTimeout(timer);
    observer = null;
    if (cover.parentNode) cover.parentNode.removeChild(cover);
    if (style.parentNode) style.parentNode.removeChild(style);
  }
  function check() {
    if (!cover.parentNode) return;
    var gate = document.getElementById("gate");
    var error = document.getElementById("error");
    var kicked = document.getElementById("gn-kicked");
    if (error && clean(error.textContent)) { done(); return; }
    if (kicked && !kicked.hidden) { done(); return; }
    if (!gate) return;
    if (gate.hidden) {
      var ids = ["play", "lobby", "player", "host", "setup"];
      for (var j = 0; j < ids.length; j++) {
        var el = document.getElementById(ids[j]);
        if (el && !el.hidden && el.getClientRects().length) { done(); return; }
      }
    }
  }
  if (window.MutationObserver) {
    observer = new MutationObserver(check);
    observer.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "style"], characterData: true });
  }
  document.addEventListener("DOMContentLoaded", check);
  window.addEventListener("pageshow", function (e) { if (e.persisted) done(); });
  timer = setTimeout(done, 12000);
})();
