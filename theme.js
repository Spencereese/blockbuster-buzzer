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
