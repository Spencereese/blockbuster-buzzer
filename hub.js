(function () {
  var list = document.getElementById("companion-list");
  var gameList = document.getElementById("game-list");
  var version = document.getElementById("hub-version");
  if ((!list && !gameList) || !window.HUB) return;

  if (version) version.textContent = "Version " + window.HUB.version;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  var icons = {
    clapper: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 7.5 5.2 4h2.4L4.8 7.5H2zm4.6 0 3.2-3.5h2.4L9.4 7.5H6.6zm4.8 0L14.6 4h2.4l-2.8 3.5h-2.8zm4.8 0L19.4 4H22l-2.2 3.5h-3.6zM3 9h18v9.2A1.8 1.8 0 0 1 19.2 20H4.8A1.8 1.8 0 0 1 3 18.2V9z"/></svg>',
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>',
    bull: '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M18 33 8 12l9 4 6 14-5 3zm28 0 10-21-9 4-6 14 5 3zM32 28c-7.6 0-13 6.6-13 15 0 8.6 5.6 15 13 15s13-6.4 13-15c0-8.4-5.4-15-13-15zm-6 14.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6zm12 0a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z"/></svg>',
    buzz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zm0 3.2a5.3 5.3 0 1 1 0 10.6 5.3 5.3 0 0 1 0-10.6z"/></svg>',
    die: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.2" cy="8.2" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="15.8" cy="15.8" r="1.5" fill="currentColor"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 3h5v5H3zm6.5 0h5v5h-5zM16 3h5v5h-5zM3 9.5h5v5H3zm6.5 0h5v5h-5zm6.5 0h5v5h-5zM3 16h5v5H3zm6.5 0h5v5h-5zm6.5 0h5v5h-5z" opacity=".55"/><path fill="currentColor" d="M3 3h5v5H3zm13 6.5h5v5h-5zM9.5 16h5v5h-5z"/></svg>',
    pyramid: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3 22 20H2L12 3zm0 4.2L9.6 11.4h4.8L12 7.2zm-3.6 6.2-1.9 3.3h11l-1.9-3.3H8.4z"/></svg>',
    bird: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.5 4.5a3 3 0 0 1 3 2.6l2.6.9-2.6 1.1c-.3 4.6-3.6 8.4-8.5 8.9l-1.6 3.5H7l1.2-3.6C5.3 17.4 3 15.4 2 12.5c2.4 1.2 4.8 1.5 7 .9-2-1-3.3-2.7-3.8-4.9 2.2 1.6 4.4 2.4 6.6 2.3l.7-2.8a3 3 0 0 1 3-3.5zm.4 2.1a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z"/></svg>',
    tv: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5v-10zm2 .5v9h14V6H5zm3 13h8v1.6H8V19z"/><path fill="currentColor" d="M10.6 8.2h2.2c1.5 0 2.4.8 2.4 2 0 .9-.5 1.4-1.3 1.8l-.3.2v.8h-1.8v-1.6l.8-.4c.5-.2.7-.4.7-.7 0-.3-.3-.5-.7-.5h-2v-1.6zm1.2 5.4h1.8V15h-1.8z"/></svg>',
    hall: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 20V11l8-7 8 7v9h-5.2v-6.2H9.2V20H4zm7.2-1.6h1.6V14h3.4v4.4H18V11.3L12 6.1l-6 5.2V20h1.8V14h3.4v4.4z"/></svg>',
    wheel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zm0 2.2a7.3 7.3 0 1 1 0 14.6 7.3 7.3 0 0 1 0-14.6z"/><path fill="currentColor" d="M11 4.5h2v15h-2zM4.5 11h15v2h-15zM6.3 7.7l1.4-1.4 10 10-1.4 1.4zM16.3 6.3l1.4 1.4-10 10-1.4-1.4z"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/></svg>',
    gauge: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 4a10 10 0 0 0-10 10c0 1.4.3 2.7.8 3.9l1.9-.8A8 8 0 1 1 20 14c0 1.1-.2 2.1-.6 3.1l1.9.8A10 10 0 0 0 12 4z"/><path fill="currentColor" d="M11 14.5 16.6 8.4l1 1-5.2 6.4a1.6 1.6 0 1 1-1.4-1.3z"/></svg>',
    pick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2 13.8 8.2 20 9.4l-4.6 3.6 1.6 6.2L12 16.2 6.9 19.2l1.7-6.2L4 9.4l6.2-1.2z"/></svg>'
  };

  /* Home: tabs by how you play tonight. Each tab lists only the games
     that play that way, and each tile opens straight into that way of
     playing, so nothing asks twice. One row per game; add a game here
     and give it a `ways` entry per tab it supports.
       board: real board / real cards (helper or basics buzzer)
       phone: phones only, no TV and no board
       tv:    host on this phone with "Show on TV" already open (?tv=1)
     A tab with no games is hidden (Phones only, for now) and a remembered
     hidden tab falls back to Got the board.
     players / occasion are tags for later filters. Last tab is kept in
     localStorage "gn-home-tab"; last played per game in "gn-last-played". */
  var TABS = [
    { id: "board", label: "Got the board", sub: "Real cards", note: "Tap a game for its buzzer, score pad or key card." },
    { id: "phone", label: "Phones only", sub: "No board", note: "Pass one phone around. No TV needed." },
    { id: "tv", label: "On the TV", sub: "Big screen", note: "Tap a game, then type the code the TV shows." }
  ];
  var HOME_GAMES = [
    { id: "trivia", players: [1, 12], occasion: ["party", "family", "couples"], ways: {
      tv: { href: "companions/trivia/index.html?tv=1", blurb: "Pursuit, buzzer race and more." } } },
    { id: "blockbuster", players: [2, 12], occasion: ["party", "family"], ways: {
      board: { href: "companions/buzzer/index.html?host=1", blurb: "Buzzer and 15-second timer." },
      tv: { href: "companions/buzzer/index.html?host=1&tv=1", blurb: "No board. The app runs it." } } },
    { id: "take5tv", players: [2, 10], occasion: ["family", "party", "couples"], ways: {
      board: { href: "companions/take5/index.html", blurb: "Score pad." },
      tv: { href: "companions/take5tv/index.html?tv=1", blurb: "No cards needed." } } },
    { id: "words", players: [4, 12], occasion: ["party"], ways: {
      board: { href: "companions/codenames/index.html", blurb: "Key card for Codenames." },
      tv: { href: "companions/words/index.html?tv=1", blurb: "Team word clues." } } },
    { id: "halls", players: [1, 6], occasion: ["family", "couples"], ways: {
      tv: { href: "companions/halls/index.html?tv=1", blurb: "Co-op creature run." } } },
    { id: "wheel", players: [2, 8], occasion: ["family", "party", "couples"], ways: {
      tv: { href: "companions/wheel/index.html?tv=1", blurb: "Spin, solve, and dodge Misfortune." } } },
    { id: "close", players: [2, 10], occasion: ["family", "party", "couples"], ways: {
      tv: { href: "companions/close/index.html?tv=1", blurb: "Weird numbers. Don't go over." } } }
  ];
  var TAB_KEY = "gn-home-tab";
  var byId = {};

  function lastPlayed() {
    try { return JSON.parse(localStorage.getItem("gn-last-played") || "{}") || {}; } catch (e) { return {}; }
  }

  function markPlayed(id) {
    try {
      var seen = lastPlayed();
      seen[id] = Date.now();
      localStorage.setItem("gn-last-played", JSON.stringify(seen));
    } catch (e) {}
  }

  function hasGames(tab) {
    return HOME_GAMES.some(function (row) { return byId[row.id] && row.ways[tab.id]; });
  }

  function savedTab() {
    var tab = "";
    try { tab = localStorage.getItem(TAB_KEY) || ""; } catch (e) {}
    for (var i = 0; i < SHOWN.length; i++) if (SHOWN[i].id === tab) return tab;
    return "board";
  }

  function style(game) {
    var css = window.HubTheme ? window.HubTheme.cardStyle(game.theme) : "";
    return css ? ' style="' + css + '"' : "";
  }

  function tileHtml(game, way, tab) {
    var art = (window.HubTileArt || {})[game.id];
    var mark = art
      ? '<span class="tile-emblem" aria-hidden="true">' + art.emblem + "</span>"
      : '<span class="mark" aria-hidden="true">' + (icons[game.icon] || esc(game.mark || game.title.slice(0, 2))) + "</span>";
    return '<div class="card-row tile' + (art ? " has-art" : "") + '" data-companion="' + esc(game.id) + '" data-way="' + esc(tab) + '"' + style(game) + ">" +
      (art && art.motif ? '<span class="tile-motif" aria-hidden="true">' + art.motif + "</span>" : "") +
      '<a class="card" href="' + esc(way.href) + '">' + mark +
      '<span class="card-copy"><span class="card-title">' + esc(game.title) + "</span>" +
      '<span class="card-blurb">' + esc(way.blurb || game.blurb) + "</span></span></a></div>";
  }

  function chipHtml(game) {
    var icon = icons[game.icon] ? '<span class="chip-icon" aria-hidden="true">' + icons[game.icon] + "</span>" : "";
    return '<a class="helper-chip" data-companion="' + esc(game.id) + '" href="' + esc(game.href) + '">' + icon + esc(game.title) + "</a>";
  }

  function onMenu(kind) {
    return window.HUB.companions.filter(function (game) {
      if (game.menu === false || game.ready === false) return false;
      return (game.category === "game" ? "game" : "companion") === kind;
    });
  }

  onMenu("game").forEach(function (game) { byId[game.id] = game; });
  var SHOWN = TABS.filter(hasGames);
  var tabsEl = document.getElementById("home-tabs");
  var noteEl = document.getElementById("home-tab-note");
  var helpers = onMenu("companion").map(chipHtml).join("");

  function showTab(tab) {
    if (tabsEl) {
      var buttons = tabsEl.querySelectorAll("[data-tab]");
      for (var i = 0; i < buttons.length; i++) {
        var on = buttons[i].getAttribute("data-tab") === tab;
        buttons[i].setAttribute("aria-selected", on ? "true" : "false");
        buttons[i].tabIndex = on ? 0 : -1;
      }
    }
    var info = SHOWN.filter(function (t) { return t.id === tab; })[0] || SHOWN[0];
    if (noteEl) noteEl.textContent = info.note;
    if (gameList) {
      gameList.innerHTML = HOME_GAMES.filter(function (row) { return byId[row.id] && row.ways[tab]; }).map(function (row) {
        return tileHtml(byId[row.id], row.ways[tab], tab);
      }).join("");
      gameList.setAttribute("aria-labelledby", "home-tab-" + tab);
    }
    if (list) {
      var showHelpers = tab === "board" && !!helpers;
      list.innerHTML = showHelpers ? helpers : "";
      list.hidden = !showHelpers;
      var heading = list.previousElementSibling;
      if (heading && heading.classList.contains("section-label")) heading.hidden = !showHelpers;
    }
  }

  if (tabsEl) {
    tabsEl.innerHTML = SHOWN.map(function (t) {
      return '<button type="button" role="tab" class="home-tab" id="home-tab-' + t.id + '" data-tab="' + t.id + '" aria-controls="game-list">' +
        "<b>" + esc(t.label) + "</b><span>" + esc(t.sub) + "</span></button>";
    }).join("");
    tabsEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-tab]") : null;
      if (!btn) return;
      var tab = btn.getAttribute("data-tab");
      try { localStorage.setItem(TAB_KEY, tab); } catch (e) {}
      showTab(tab);
    });
    tabsEl.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      var ids = SHOWN.map(function (t) { return t.id; });
      var at = ids.indexOf(savedTabNow());
      var next = ids[(at + (event.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length];
      try { localStorage.setItem(TAB_KEY, next); } catch (e) {}
      showTab(next);
      var el = document.getElementById("home-tab-" + next);
      if (el) el.focus();
    });
  }
  function savedTabNow() {
    var sel = tabsEl && tabsEl.querySelector('[aria-selected="true"]');
    return sel ? sel.getAttribute("data-tab") : savedTab();
  }
  showTab(savedTab());
  if (gameList) gameList.addEventListener("click", function (event) {
    var tile = event.target.closest ? event.target.closest(".tile") : null;
    if (tile && event.target.closest("a")) markPlayed(tile.getAttribute("data-companion"));
  });
  window.HubHome = { tabs: SHOWN, allTabs: TABS, games: HOME_GAMES, show: showTab, lastPlayed: lastPlayed };

  var joinForm = document.getElementById("home-join");
  var joinCode = document.getElementById("home-join-code");
  var joinName = document.getElementById("home-join-name");
  var joinError = document.getElementById("home-join-error");
  if (joinForm && joinCode && joinName) {
    var fillName = function () {
      if (joinName.value) return;
      var known = savedName();
      if (window.HubAuth && window.HubAuth.displayName) known = window.HubAuth.displayName() || known;
      if (known) joinName.value = known;
    };
    fillName();
    window.addEventListener("gn-auth", fillName);
    joinCode.addEventListener("input", function () {
      var next = joinCode.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
      if (joinCode.value !== next) joinCode.value = next;
      if (joinError) joinError.textContent = "";
    });
    joinForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var code = joinCode.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
      var name = joinName.value.replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
      joinCode.value = code;
      if (code.length !== 4) {
        if (joinError) joinError.textContent = "Enter the 4-letter room code.";
        joinCode.focus();
        return;
      }
      if (!name) {
        if (joinError) joinError.textContent = "Add a name.";
        joinName.focus();
        return;
      }
      location.href = "companions/room/index.html?room=" + code + "&name=" + encodeURIComponent(name);
    });
  }

  function savedName() {
    try {
      return String(localStorage.getItem("gn-display-name") || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
    } catch (e) {
      return "";
    }
  }

  function initials(name) {
    var parts = String(name || "").split(" ").filter(Boolean);
    if (!parts.length) return "";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  var person = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12.2a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM5.2 19.2c.6-2.8 3.2-4.4 6.8-4.4s6.2 1.6 6.8 4.4c.1.6-.3 1-1 1H6.2c-.7 0-1.1-.4-1-1z"/></svg>';

  function savedIcon() {
    try {
      var v = String(localStorage.getItem("gn-icon") || "");
      return v && v.length <= 4 ? v : "";
    } catch (e) {
      return "";
    }
  }

  function paintAccount(name) {
    var mark = document.getElementById("account-mark");
    if (!mark) return;
    var icon = savedIcon();
    var letters = initials(name);
    mark.classList.toggle("is-icon", !!icon);
    if (icon) mark.textContent = icon;
    else if (letters) mark.textContent = letters;
    else mark.innerHTML = person;
  }

  paintAccount(savedName());
  window.addEventListener("gn-auth", function (event) {
    var detail = event.detail || {};
    paintAccount(detail.displayName || savedName());
  });
  window.addEventListener("gn-icon", function () { paintAccount(savedName()); });
})();
