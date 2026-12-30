(function () {
  var list = document.getElementById("companion-list");
  var gameList = document.getElementById("game-list");
  var assist = document.getElementById("assist-open");
  var version = document.getElementById("hub-version");
  if ((!list && !gameList && !assist) || !window.HUB) return;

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
    dial: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M3.5 17.5a8.5 8.5 0 0 1 17 0"/><path fill="currentColor" d="M12.2 17.2 17.4 7.6l1.6 1.1-4.6 9.2a1.7 1.7 0 1 1-2.2-.7z"/><circle cx="12" cy="17.4" r="1.7" fill="currentColor"/></svg>',
    pick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2 13.8 8.2 20 9.4l-4.6 3.6 1.6 6.2L12 16.2 6.9 19.2l1.7-6.2L4 9.4l6.2-1.2z"/></svg>'
  };

  /* Home: just the games. A tile opens that game's lobby on this phone
     (a room code + QR; the TV button there puts it on a TV). Board-game
     tools open instantly with no room, except the Blockbuster buzzer,
     which phones join. One code per room, so there's no "how are you
     playing" question up front. players / occasion are tags for later
     filters; last played per game is kept in "gn-last-played". */
  var HOME_GAMES = [
    { id: "trivia", players: [2, 8], occasion: ["party", "family", "couples"], href: "companions/trivia/index.html", blurb: "Pick a trivia game. Each one plays its own way." },
    { id: "roadtrip", players: [1, 8], occasion: ["family"], href: "companions/roadtrip/index.html", blurb: "The car reads it. Tap your answer." },
    { id: "quiz", players: [2, 8], occasion: ["party", "family"], href: "companions/quiz/index.html", blurb: "Everyone answers on their phone. Fastest right answer scores most." },
    { id: "pursuit", players: [2, 8], occasion: ["party", "family"], href: "companions/pursuit/index.html", blurb: "Roll and move. Answer to win wedges, then race to the hub." },
    { id: "likely", players: [2, 12], occasion: ["party"], href: "companions/likely/index.html", blurb: "Vote for who fits. Matching the room scores." },
    { id: "fibhunt", players: [2, 10], occasion: ["party"], href: "companions/fibhunt/index.html", blurb: "Write a fake answer, then find the real one." },
    { id: "wheel", players: [2, 8], occasion: ["family", "party", "couples"], href: "companions/wheel/index.html", blurb: "Spin, call letters, and solve the puzzle. Watch out for Misfortune." },
    { id: "close", players: [2, 10], occasion: ["family", "party", "couples"], href: "companions/close/index.html", blurb: "Guess the weird number. Closest without going over wins." },
    { id: "survey", players: [2, 10], occasion: ["family", "party"], href: "companions/survey/index.html", blurb: "Buzz in, fill the board, steal the bank." },
    { id: "charades", players: [2, 12], occasion: ["family", "party"], href: "companions/charades/index.html", blurb: "Act the clue. No talking. Your team guesses." },
    { id: "doodle", players: [3, 10], occasion: ["party", "family"], href: "companions/doodle/index.html", blurb: "Write it, draw it, guess it. See how it goes wrong." },
    { id: "punchline", players: [3, 10], occasion: ["party", "family"], href: "companions/punchline/index.html", blurb: "Write the funnier line. The room votes." },
    { id: "priorities", players: [3, 10], occasion: ["party", "family"], href: "companions/priorities/index.html", blurb: "Rank five items. Guess the VIP." },
    { id: "dialin", players: [2, 10], occasion: ["party", "family", "couples"], href: "companions/dialin/index.html", blurb: "Spectrum clues. Slide the dial." },
    { id: "mole", players: [3, 10], occasion: ["party", "family"], href: "companions/mole/index.html", blurb: "One secret word. One hidden mole. Blend in or catch the bluff." },
    { id: "wtj", players: [4, 10], occasion: ["party", "family"], href: "companions/wtj/index.html", blurb: "Secret roles. Blend in, or spot who doesn't fit." },
    { id: "ridgefire", players: [1, 4], occasion: ["party", "family"], href: "companions/ridgefire/index.html", blurb: "Co-op run-and-gun. Hold your phone sideways." },
    { id: "blockbuster", players: [2, 12], occasion: ["party", "family"], href: "companions/blockbuster/index.html", blurb: "Teams buzz movie titles, then clue the cards they win." },
    { id: "take5tv", players: [2, 10], occasion: ["family", "party", "couples"], href: "companions/take5tv/index.html", blurb: "Lay cards in rows on the TV. Lowest score wins." },
    { id: "blitz", players: [2, 10], occasion: ["party", "family"], href: "companions/blitz/index.html", blurb: "Roll a letter, beat the clock, cancel duplicates." },
    { id: "vault", players: [2, 10], occasion: ["party", "family"], href: "companions/vault/index.html", blurb: "Push your luck across 5 vaults. Bail before the second trap." },
    { id: "wagers", players: [3, 10], occasion: ["party", "family"], href: "companions/wagers/index.html", blurb: "Guess the number, then bet the felt." },
    { id: "words", players: [4, 12], occasion: ["party"], href: "companions/words/index.html", blurb: "Find your team's words from one-word clues." },
    { id: "halls", players: [1, 6], occasion: ["family", "couples"], href: "companions/halls/index.html", blurb: "Catch creatures, pick a route, and beat the keepers together." },
    { id: "dungeons", players: [1, 8], occasion: ["family", "party"], href: "companions/dungeons/index.html", blurb: "Move together, swing, and clear the rooms.", badge: "Needs a TV \u00B7 Created by Caleb" },
    { id: "ringout", players: [2, 8], occasion: ["party", "family"], href: "companions/ringout/index.html", blurb: "Dash, bump, and knock rivals out of the ring." }
  ];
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

  function style(game) {
    var css = window.HubTheme ? window.HubTheme.cardStyle(game.theme) : "";
    return css ? ' style="' + css + '"' : "";
  }

  function tileHtml(game, way) {
    if (window.GnTeaser && window.GnTeaser.has(game.id)) return menuTile(game, way);
    var art = (window.HubTileArt || {})[game.id];
    if (art && art.emblem) return drawnTile(game, way, art);
    var mark = '<span class="mark" aria-hidden="true">' + (icons[game.icon] || esc(game.mark || game.title.slice(0, 2))) + "</span>";
    return '<div class="card-row tile" data-companion="' + esc(game.id) + '"' + style(game) + ">" +
      '<a class="card" href="' + esc(way.href) + '">' + mark +
      '<span class="card-copy"><span class="card-title">' + esc(game.title) + "</span>" +
      '<span class="card-blurb">' + esc(way.blurb || game.blurb) + "</span></span></a></div>";
  }

  /* Full-width tile for a game whose art is a drawing, not a looping teaser. */
  function drawnTile(game, way, art) {
    var p = game.players || [2, 8];
    return '<div class="card-row tile has-art gn-draw" data-companion="' + esc(game.id) + '"' + style(game) + ">" +
      (art.motif ? '<span class="tile-motif" aria-hidden="true">' + art.motif + "</span>" : "") +
      '<a class="card" href="' + esc(way.href) + '">' +
      '<span class="tile-emblem" aria-hidden="true">' + art.emblem + "</span>" +
      '<span class="card-copy"><span class="card-title">' + esc(game.title) + "</span>" +
      '<span class="card-blurb">' + esc(way.blurb || game.blurb || "") + "</span>" +
      '<span class="gn-draw-meta">' + p[0] + "\u2013" + p[1] + " players</span></span></a></div>";
  }

  /* Console-style card: the game's looping teaser, its name, and icon chips
     (players, minutes). A tap opens that game's menu (menu.html). */
  function menuTile(game, way) {
    var T = window.GnTeaser, p = game.players || [2, 8], m = game.mins || 20, mt = T.meta(game.id) || {};
    /* A row with note: true shows its blurb as a small badge on the art.
       Every TV-only game (registry needsTv) shows "Needs a TV" the same way. */
    var note = way && way.badge ? way.badge : "";
    if (!note && way && way.note) note = way.blurb || game.blurb || "";
    if (!note && game.needsTv) note = "Needs a TV";
    var blurb = way.blurb || game.blurb || "";
    return '<div class="card-row tile gm-card" data-companion="' + esc(game.id) + '" style="--gm-accent:' + (mt.accent || "#f5c518") + ";--gm-ink:" + (mt.ink || "#1a1020") + '">' +
      '<a class="card" href="menu.html?g=' + esc(game.id) + '">' +
      '<span class="gm-art" aria-hidden="true">' + T.html(game.id, "card") + "</span>" +
      '<span class="gm-shade" aria-hidden="true"></span>' +
      '<span class="gm-info"><span class="card-title gm-title">' + esc(game.title) + "</span>" +
      (blurb ? '<span class="gm-blurb">' + esc(blurb) + "</span>" : "") +
      '<span class="gm-chips"><span class="gm-chip">' + T.icon("people") + p[0] + "\u2013" + p[1] + "</span>" +
      '<span class="gm-chip">' + T.icon("clock") + m + "</span></span></span>" +
      (note ? '<span class="gm-note">' + esc(note) + "</span>" : "") +
      '<span class="gm-go" aria-hidden="true">' + T.icon("play") + "</span></a></div>";
  }

  function onMenu(kind) {
    return window.HUB.companions.filter(function (game) {
      if (game.menu === false || game.ready === false) return false;
      return (game.category === "game" ? "game" : "companion") === kind;
    });
  }

  onMenu("game").forEach(function (game) { byId[game.id] = game; });
  /* iPhone app, not casting: games that lean on a shared screen sit in a
     "Best with a TV" group under the others (cast-mode.js). */
  function grouped() {
    var C = window.GnCastMode;
    return !!(C && C.inApp() && !C.active());
  }
  var TV_LABEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5v-10zm2 .5v9h14V6H5zm3 13h8v1.6H8V19z"/></svg>';
  /* Same order as the TV picker (HUB.GAMES). Split trivia modes sit
     right after Trivia Night; they are not separate room types. */
  var AFTER_TRIVIA = { roadtrip: 0.15, quiz: 0.2, pursuit: 0.4, likely: 0.6, fibhunt: 0.8 };
  function byHubOrder(rows) {
    var rank = {}, list = (window.HUB && window.HUB.GAMES) || [], i;
    for (i = 0; i < list.length; i++) rank[list[i]] = i;
    function at(id) {
      if (Object.prototype.hasOwnProperty.call(AFTER_TRIVIA, id)) return AFTER_TRIVIA[id];
      if (Object.prototype.hasOwnProperty.call(rank, id)) return rank[id];
      return 1000;
    }
    return rows.slice().sort(function (a, b) { return at(a.id) - at(b.id); });
  }
  var SHELVES = [
    { id: "all", label: "All" },
    { id: "trivia", label: "Trivia" },
    { id: "party", label: "Party" },
    { id: "drawing", label: "Drawing" },
    { id: "action", label: "Action" },
    { id: "word", label: "Word" },
    { id: "strategy", label: "Strategy" }
  ];
  var SHELF_KEY = "gn-home-shelf";
  var shelfBar = document.getElementById("hub-shelves");
  function savedShelf() {
    try { return localStorage.getItem(SHELF_KEY) || "all"; } catch (e) { return "all"; }
  }
  function renderGames() {
    if (!gameList) return;
    var rows = byHubOrder(HOME_GAMES.filter(function (row) { return byId[row.id]; }));
    var have = {};
    rows.forEach(function (row) {
      var shelf = byId[row.id] && byId[row.id].shelf;
      if (shelf) have[shelf] = true;
    });
    var chips = SHELVES.filter(function (s) { return s.id === "all" || have[s.id]; });
    var current = savedShelf();
    if (!chips.some(function (s) { return s.id === current; })) current = "all";
    if (shelfBar) {
      shelfBar.innerHTML = chips.map(function (s) {
        var on = s.id === current;
        return '<button type="button" class="hub-shelf" role="radio" data-shelf="' + esc(s.id) + '" aria-checked="' + (on ? "true" : "false") + '">' + esc(s.label) + "</button>";
      }).join("");
      var picked = shelfBar.querySelector('[aria-checked="true"]');
      if (picked && picked.scrollIntoView) {
        try { picked.scrollIntoView({ inline: "nearest", block: "nearest" }); } catch (e) {}
      }
    }
    if (current !== "all") {
      rows = rows.filter(function (row) { return byId[row.id] && byId[row.id].shelf === current; });
    }
    var C = window.GnCastMode;
    if (!grouped()) {
      gameList.innerHTML = rows.map(function (row) { return tileHtml(byId[row.id], row); }).join("");
    } else {
      var main = rows.filter(function (row) { return !C.bestWithTv(row.id); });
      var best = rows.filter(function (row) { return C.bestWithTv(row.id); });
      gameList.innerHTML = main.map(function (row) { return tileHtml(byId[row.id], row); }).join("") +
        (best.length ? '<p class="hub-group" id="hub-best-tv">' + TV_LABEL + "Best with a TV</p>" +
          best.map(function (row) { return tileHtml(byId[row.id], row); }).join("") : "");
    }
    if (window.GnTeaser) window.GnTeaser.watch(gameList);
  }
  renderGames();
  if (shelfBar) shelfBar.addEventListener("click", function (event) {
    var btn = event.target.closest ? event.target.closest("[data-shelf]") : null;
    if (!btn) return;
    try { localStorage.setItem(SHELF_KEY, btn.getAttribute("data-shelf") || "all"); } catch (e) {}
    renderGames();
  });
  if (window.GnCastMode) window.GnCastMode.on(renderGames);
  if (list) list.hidden = true;
  if (gameList) gameList.addEventListener("click", function (event) {
    var tile = event.target.closest ? event.target.closest(".tile") : null;
    if (tile && event.target.closest("a")) markPlayed(tile.getAttribute("data-companion"));
  });
  window.HubHome = { games: HOME_GAMES, lastPlayed: lastPlayed, shelf: savedShelf };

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
      joinName.hidden = !!known && !joinName.matches(":focus");
    };
    fillName();
    window.addEventListener("gn-auth", fillName);
    function normJoin(v) {
      if (window.GnPlayers && window.GnPlayers.normalizeCode) return window.GnPlayers.normalizeCode(v, window.GnPlayers.JOIN_ALPHABET);
      return String(v || "").toUpperCase().replace(/0/g, "O").replace(/1/g, "I").replace(/[^A-Z]/g, "").slice(0, 4);
    }
    joinCode.addEventListener("input", function () {
      var next = normJoin(joinCode.value);
      if (joinCode.value !== next) joinCode.value = next;
      if (joinError) joinError.textContent = "";
    });
    joinForm.addEventListener("submit", function (event) {
      event.preventDefault();
      if (joinBusy) return;
      var code = normJoin(joinCode.value);
      var name = joinName.value.replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
      joinCode.value = code;
      if (joinError) joinError.textContent = "";
      if (code.length !== 4) {
        sayJoin("Enter the 4-letter code on the TV", joinCode);
        return;
      }
      if (!name) {
        joinName.hidden = false;
        badField(joinName);
        return;
      }
      joinBusy = true;
      var btn = joinForm.querySelector("button");
      if (btn) btn.disabled = true;
      function attempt(n) {
        lookupRoom(code).then(function (open) {
          if (!open) {
            sayJoin("No room with that code", joinCode);
            joinBusy = false;
            if (btn && document.body.contains(btn)) btn.disabled = false;
            return;
          }
          location.href = joinHref(code, name);
        }).catch(function (err) {
          var P = window.GnPlayers;
          if (P && P.shouldRetry && P.shouldRetry(n, 4, err || { message: "network" })) {
            sayJoin(P.retryMessage(n, "join"), joinCode);
            setTimeout(function () { attempt(n + 1); }, P.retryWait(n));
            return;
          }
          sayJoin(/too.?many/i.test(String(err && (err.code || err.message) || "")) ? "Too many sign-ins from this network. Wait a few minutes and try again." : "Couldn't join. Check your internet and try again.", joinCode);
          joinBusy = false;
          if (btn && document.body.contains(btn)) btn.disabled = false;
        });
      }
      attempt(0);
    });
    showReturnedCode();
  }

  var joinBusy = false;
  function sayJoin(message, field) {
    if (joinError) joinError.textContent = message || "";
    if (field) badField(field);
  }
  function joinHref(code, name) {
    return "companions/room/index.html?room=" + code + "&name=" + encodeURIComponent(name);
  }
  /* A room we can sit down in: it exists, it is not closed, and it is not past 12 hours. */
  function roomIsOpen(data) {
    if (!data) return false;
    if (data.life && data.life.closed) return false;
    if (typeof data.createdAt === "number" && data.createdAt > 0 && data.createdAt < Date.now() - 12 * 60 * 60 * 1000) return false;
    return true;
  }
  function lookupRoom(code) {
    return Promise.all([
      import("./auth.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js")
    ]).then(function (mods) {
      return mods[0].ensureUser().then(function () {
        return mods[1].get(mods[1].ref(mods[0].db, "rooms/" + code));
      });
    }).then(function (snap) {
      if (!snap || !snap.exists()) return false;
      return roomIsOpen(snap.val() || {});
    });
  }
  /* The room page sends a bad code back here instead of staying on Buzzer Room. */
  function showReturnedCode() {
    try {
      var q = new URLSearchParams(location.search);
      if (q.get("badcode") !== "1") return;
      var code = (window.GnPlayers && window.GnPlayers.normalizeCode)
        ? window.GnPlayers.normalizeCode(q.get("code") || "", window.GnPlayers.JOIN_ALPHABET)
        : String(q.get("code") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
      if (code) joinCode.value = code;
      sayJoin("No room with that code", joinCode);
      q.delete("badcode");
      q.delete("code");
      var qs = q.toString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    } catch (e) {}
  }

  /* A missing field shakes, glows, and takes focus. The join box also sets a short line. */
  function badField(input) {
    input.classList.remove("is-bad");
    void input.offsetWidth;
    input.classList.add("is-bad");
    try { input.focus(); } catch (e) {}
    var clear = function () { input.classList.remove("is-bad"); input.removeEventListener("input", clear); };
    input.addEventListener("input", clear);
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
