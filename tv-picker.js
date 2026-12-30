/* TV game picker preview (ES5, Chromium 56+). Reads the game list from
   registry.js. Layout: a hero for the focused game over its looping teaser
   (gn-teaser.js), then rows of art cards (Recent, Favorites, All games).
   Remote: arrows move, OK on a game opens its console menu (Play, Favorite,
   How to play, Back; Back closes it), OK on a pill presses it, Back clears
   the filters (then leaves), F or Yellow toggles the favorite. A finger or
   mouse drag slides the same rows (touch events and pointer events: some
   car touchscreens send one, some the other). A drag past 10px is not a
   click. Recent games and favorites live in localStorage ("gn-tvpick").
   Navigation is by zone and column (not on-screen position) because the
   rows slide with transforms. */
(function () {
  var HUB = window.HUB || { companions: [], GAMES: [] };

  /* Games the TV can start, and how. "hub" = tv.html?pick=<id> (creates the
     room there); others open their own TV page, which creates its room. */
  var START = {
    trivia: "hub", blockbuster: "hub", take5tv: "hub", words: "hub",
    quiz: "hub", pursuit: "hub", likely: "hub", fibhunt: "hub",
    wheel: "companions/wheel/tv.html", close: "companions/close/tv.html", charades: "companions/charades/tv.html", dialin: "companions/dialin/tv.html", doodle: "companions/doodle/tv.html", punchline: "companions/punchline/tv.html", priorities: "companions/priorities/tv.html", wtj: "companions/wtj/tv.html", ridgefire: "companions/ridgefire/tv.html", halls: "halls.html", dungeons: "companions/dungeons/tv.html", ringout: "companions/ringout/tv.html",
    roadtrip: "companions/roadtrip/tv.html",
    vault: "companions/vault/tv.html",
    blitz: "companions/blitz/tv.html",
    wagers: "companions/wagers/tv.html",
    mole: "companions/mole/tv.html",
    survey: "companions/survey/tv.html"
  };
  var SHELVES = [
    { id: "trivia", title: "Trivia" },
    { id: "party", title: "Party" },
    { id: "drawing", title: "Drawing" },
    { id: "action", title: "Action" },
    { id: "word", title: "Word" },
    { id: "strategy", title: "Strategy" }
  ];
  var FALLBACK = { players: [2, 8], mins: 20 };
  var PLAYERS = [0, 2, 3, 4, 5, 6, 7, 8];
  var TIMES = [0, 15, 30, 45];
  var KEY = "gn-tvpick";

  function $(id) { return document.getElementById(id); }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  function esc(t) {
    return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function indexOf(list, v) {
    for (var i = 0; i < list.length; i++) if (list[i] === v) return i;
    return -1;
  }

  /* ---------- games, from the registry ---------- */
  var games = [];
  var byId = {};
  /* Art kept outside picker-art/, by game id. */
  var ART = {
    dungeons: { card: "companions/dungeons/picker/card.jpg", back: "companions/dungeons/picker/back.jpg" },
    ringout: { card: "companions/ringout/picker/card.jpg", back: "companions/ringout/picker/back.jpg" }
  };
  (function () {
    var order = HUB.GAMES && HUB.GAMES.length ? HUB.GAMES : [];
    var i, j, c, g;
    for (i = 0; i < order.length; i++) {
      /* Category Wheel (trivwheel) left the menu in 2.122.0. "wheel" is
         Wheel of Misfortune and still belongs here. */
      if (order[i] === "trivwheel" || !START[order[i]]) continue;
      c = null;
      for (j = 0; j < HUB.companions.length; j++) if (HUB.companions[j].id === order[i]) c = HUB.companions[j];
      if (!c || c.id !== order[i] || c.menu === false || c.title === "Category Wheel") continue;
      g = {
        id: c.id,
        title: c.title,
        blurb: c.blurb || "",
        min: c.players ? c.players[0] : FALLBACK.players[0],
        max: c.players ? c.players[1] : FALLBACK.players[1],
        mins: c.mins || FALLBACK.mins,
        tone: toneOf(c),
        card: ART[c.id] ? ART[c.id].card : "picker-art/" + c.id + "-card.jpg",
        back: ART[c.id] ? ART[c.id].back : "picker-art/" + c.id + "-back.jpg"
      };
      games.push(g);
      byId[g.id] = g;
    }
  })();

  /* ---------- saved state ---------- */
  var state = { fav: [], recent: [] };
  function clean(list) {
    var out = [];
    if (!list || !list.length) return out;
    for (var i = 0; i < list.length; i++) if (byId[list[i]] && indexOf(out, list[i]) === -1) out.push(list[i]);
    return out;
  }
  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (raw) {
        var d = JSON.parse(raw);
        state.fav = clean(d.fav);
        state.recent = clean(d.recent);
        return;
      }
    } catch (e) {}
    if (param("demo") === "1") {
      state.recent = clean(["close", "trivia", "wheel"]);
      state.fav = clean(["trivia", "blockbuster", "close"]);
    }
  }
  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function isFav(id) { return indexOf(state.fav, id) !== -1; }
  function toggleFav(id) {
    var at = indexOf(state.fav, id);
    if (at === -1) state.fav.unshift(id);
    else state.fav.splice(at, 1);
    save();
  }
  function pushRecent(id) {
    var at = indexOf(state.recent, id);
    if (at !== -1) state.recent.splice(at, 1);
    state.recent.unshift(id);
    if (state.recent.length > 6) state.recent.length = 6;
    save();
  }

  /* 0 playlist, 1 players, 2 time, 3 sound, 4 house rules, 5 end night, 6 new room.
     Code is 7, and Cast/AirPlay hides it. Keep-awake is 8 when gn-wake.js mounts the chip. */
  function topMax() {
    var max = window.GnTvLobby && window.GnTvLobby.noInput ? 6 : 7;
    if (document.getElementById("pk-awake")) max = 8;
    return max;
  }
  function topEl(c) {
    if (c === 8) return document.getElementById("pk-awake");
    if (c === 7) return els.cd;
    if (c === 6) return els.fresh;
    if (c === 5) return els.end;
    if (c === 4) return els.rules;
    if (c === 3) return els.snd;
    if (c === 2) return els.tm;
    if (c === 1) return els.pl;
    return els.playlist;
  }

  /* ---------- filters ---------- */
  var filter = { players: 0, time: 0 };
  function failsPlayers(g) { return filter.players && (filter.players < g.min || filter.players > g.max); }
  function failsTime(g) { return filter.time && g.mins > filter.time; }
  function fits(g) { return !failsPlayers(g) && !failsTime(g); }
  function filtered() { return filter.players !== 0 || filter.time !== 0; }
  function cycle(list, v) { var i = indexOf(list, v); return list[(i + 1) % list.length]; }

  /* ---------- rows + focus model ---------- */
  var els = {};
  var rows = [];          /* [{ key, title, ids }] */
  var zone = 2, col = 0;  /* zone 0 = top pills (players, time, sound), 1 = hero favorite, 2+ = rows */
  var focusHome = false;  /* first paint and back-from-cache: All games, not Recent */
  var cols = {};          /* remembered column per row key */
  var current = games.length ? games[0].id : "";
  var STEP = 18.4;        /* card width + margin, in vw */
  var ROW = 14.2;         /* one row's height, in vw */
  var VISIBLE = 4;        /* cards that fit after the left margin */
  var DRAG_PX = 10;       /* past this, a press is a drag and must not click */

  function gameShelf(id) {
    var i;
    for (i = 0; i < HUB.companions.length; i++) if (HUB.companions[i].id === id) return HUB.companions[i].shelf || "";
    return "";
  }
  function orderShelf(ids) {
    var yes = [], no = [], i, g;
    for (i = 0; i < ids.length; i++) {
      g = byId[ids[i]];
      (g && fits(g) ? yes : no).push(ids[i]);
    }
    return yes.concat(no);
  }
  function shelfRows() {
    var shelves = [
      { id: "trivia", title: "Trivia" },
      { id: "party", title: "Party" },
      { id: "drawing", title: "Drawing" },
      { id: "action", title: "Action" },
      { id: "word", title: "Word" },
      { id: "strategy", title: "Strategy" }
    ];
    var hub = (typeof HUB !== "undefined" && HUB) || (window && window.HUB) || { companions: [] };
    var list = typeof games !== "undefined" ? games : [];
    var out = [], s, i, j, ids, shelf;
    for (s = 0; s < shelves.length; s++) {
      ids = [];
      for (i = 0; i < list.length; i++) {
        shelf = "";
        for (j = 0; j < hub.companions.length; j++) if (hub.companions[j].id === list[i].id) shelf = hub.companions[j].shelf || "";
        if (shelf === shelves[s].id) ids.push(list[i].id);
      }
      if (ids.length) out.push({ key: shelves[s].id, title: shelves[s].title, ids: ids, shelf: shelves[s].id });
    }
    return out;
  }
  function allOrder() {
    var yes = [], no = [];
    for (var i = 0; i < games.length; i++) (fits(games[i]) ? yes : no).push(games[i].id);
    return yes.concat(no);
  }
  function buildRows() {
    rows = [];
    var rec = clean(state.recent), fav = clean(state.fav), shelves, i;
    if (rec.length) rows.push({ key: "rec", title: "Recent", ids: rec });
    if (fav.length) rows.push({ key: "fav", title: "Favorites", ids: fav });
    shelves = shelfRows();
    for (i = 0; i < shelves.length; i++) {
      rows.push({ key: shelves[i].key, title: shelves[i].title, ids: orderShelf(shelves[i].ids) });
    }
    if (!shelves.length) rows.push({ key: "all", title: "All games", ids: allOrder() });
  }
  /* Recent and Favorites shift around. Shelf rows stay in catalog order, so
     a remote always starts on the first shelf and ArrowRight is predictable. */
  function allZone() {
    var i;
    for (i = 0; i < rows.length; i++) if (rows[i].key !== "rec" && rows[i].key !== "fav") return i + 2;
    return 2;
  }
  function rowOffset(n, c) { return Math.max(0, Math.min(c - 1, n - VISIBLE)); }

  function toneOf(c) {
    var t = (c && c.theme) || {};
    if (t.cardBg) return t.cardBg;
    if (t.markFrom && t.markTo) return "linear-gradient(160deg," + t.markFrom + " 0%," + t.markTo + " 100%)";
    if (t.bg) return t.bg;
    return "linear-gradient(160deg,#5c3d78 0%,#1c1829 100%)";
  }
  function toneStyle(g) {
    var bg = String(g && g.tone || "").replace(/["'<>]/g, "");
    return bg ? ' style="background:' + bg + '"' : "";
  }
  function addClass(el, name) {
    if (!el || !name) return;
    if ((" " + el.className + " ").indexOf(" " + name + " ") === -1) el.className += (el.className ? " " : "") + name;
  }
  /* The picture stays hidden until it actually decodes. A 404, an HTML
     body, or a drop on a flaky link never paints the broken-image icon:
     the drawn title card stays up instead. */
  function missImg(img) {
    if (!img || img.getAttribute("data-miss") === "1") return;
    img.setAttribute("data-miss", "1");
    img.onload = null;
    img.onerror = null;
    img.removeAttribute("src");
    addClass(img.parentNode, "is-miss");
  }
  function armOne(img) {
    var src;
    if (!img || img.getAttribute("data-armed") === "1") return;
    img.setAttribute("data-armed", "1");
    src = img.getAttribute("data-src") || "";
    if (!src) { missImg(img); return; }
    img.onload = function () {
      if (!img.naturalWidth) { missImg(img); return; }
      addClass(img.parentNode, "is-ready");
    };
    img.onerror = function () { missImg(img); };
    img.src = src;
  }
  var armIO = null;
  /* Card art waits until the room code is up, then only the cards near
     the screen load. The rest wait until they scroll into view. */
  function armImages(root) {
    var list = (root || document).querySelectorAll("img[data-src]"), i;
    if (!window.IntersectionObserver) {
      var n = Math.min(list.length, 4), rest = [];
      for (i = 0; i < n; i++) armOne(list[i]);
      for (i = n; i < list.length; i++) rest.push(list[i]);
      window.setTimeout(function () { var j; for (j = 0; j < rest.length; j++) armOne(rest[j]); }, 4000);
      return;
    }
    if (!armIO) {
      armIO = new IntersectionObserver(function (entries) {
        var k, img;
        for (k = 0; k < entries.length; k++) {
          if (!entries[k].isIntersecting) continue;
          img = entries[k].target;
          armIO.unobserve(img);
          armOne(img);
        }
      }, { rootMargin: "40px" });
    }
    for (i = 0; i < list.length; i++) {
      if (list[i].getAttribute("data-armed") === "1") continue;
      armIO.observe(list[i]);
    }
  }
  function armSoon(root, delay) {
    window.setTimeout(function () { armImages(root); }, delay || 0);
  }
  function card(id, key, i) {
    var g = byId[id];
    return '<button type="button" class="pk-f pk-card' + (fits(g) ? "" : " is-off") + '" data-id="' + id + '" data-key="' + key + ":" + id +
      '" data-col="' + i + '" aria-label="' + esc(g.title) + '"><img alt="" data-src="' + g.card + '">' +
      '<span class="pk-fallback"' + toneStyle(g) + "><i></i><b>" + esc(g.title) + "</b></span>" +
      (isFav(id) ? '<span class="pk-heart" aria-hidden="true">\u2665</span>' : "") + "</button>";
  }
  function render() {
    buildRows();
    var html = "", r, i;
    for (r = 0; r < rows.length; r++) {
      html += '<section class="pk-row" data-row="' + r + '"><h2 class="pk-row-h">' + rows[r].title + '</h2><div class="pk-track">';
      for (i = 0; i < rows[r].ids.length; i++) html += card(rows[r].ids[i], rows[r].key, i);
      html += "</div></section>";
    }
    els.rowsIn.innerHTML = html;
    armSoon(els.rowsIn, 900);
    if (focusHome) {
      focusHome = false;
      zone = allZone();
      col = 0;
      current = "";
    }
    els.pl.innerHTML = "Players <b>" + (filter.players || "Any") + "</b>";
    els.tm.innerHTML = "Time <b>" + (filter.time ? filter.time + " min" : "Any") + "</b>";
    els.pl.className = "pk-f pk-pill" + (filter.players ? " is-set" : "");
    els.tm.className = "pk-f pk-pill" + (filter.time ? " is-set" : "");
    paintSound();
    var n = 0;
    for (i = 0; i < games.length; i++) if (fits(games[i])) n++;
    els.count.textContent = filtered() ? n + " of " + games.length + " fit \u00B7 Back clears" : "";
    if (zone - 2 >= rows.length) zone = rows.length + 1;
    /* Filters reorder a shelf: stay on the same game, not the same slot. */
    if (zone >= 2 && current) { var at = indexOf(rows[zone - 2].ids, current); if (at !== -1) col = at; }
    place();
    showHero(current, true);
  }

  /* Slide rows and tracks so the focused card is on screen, then focus it. */
  function place() {
    var r = Math.max(0, zone - 2), list = els.rowsIn.childNodes, i;
    els.rowsIn.style.webkitTransform = els.rowsIn.style.transform = "translateY(" + (-r * ROW) + "vw)";
    for (i = 0; i < list.length; i++) {
      var ids = rows[i].ids, c = i === zone - 2 ? col : (cols[rows[i].key] || 0);
      var t = list[i].lastChild, off = rowOffset(ids.length, Math.min(c, ids.length - 1));
      t.style.webkitTransform = t.style.transform = "translateX(" + (-off * STEP) + "vw)";
      list[i].className = "pk-row" + (i === zone - 2 ? " is-cur" : (i < zone - 2 ? " is-above" : ""));
    }
    var el;
    if (zone === 0) el = topEl(col);
    else if (zone === 1) el = els.fav;
    else {
      var row = rows[zone - 2];
      col = Math.max(0, Math.min(col, row.ids.length - 1));
      cols[row.key] = col;
      el = list[zone - 2].lastChild.childNodes[col];
    }
    if (mode === "menu") el = null;
    if (el && document.activeElement !== el) {
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    }
    unscroll();
    if (zone >= 2) showHero(rows[zone - 2].ids[col]);
  }
  /* Focus can scroll overflow boxes even with transforms; keep them at 0. */
  function unscroll() {
    els.rows.scrollTop = 0; els.rows.scrollLeft = 0;
    document.body.scrollTop = 0; document.documentElement.scrollTop = 0;
    var t = document.querySelectorAll(".pk-row"), i;
    for (i = 0; i < t.length; i++) { t[i].scrollLeft = 0; t[i].lastChild.scrollLeft = 0; }
  }

  function move(dir) {
    if (zone === 0) {
      if (dir === "left") {
        col = Math.max(0, col - 1);
        if (col === 7 && window.GnTvLobby && window.GnTvLobby.noInput) col = 6;
      } else if (dir === "right") {
        col = Math.min(topMax(), col + 1);
        if (col === 7 && window.GnTvLobby && window.GnTvLobby.noInput) col = Math.min(topMax(), 8);
      }
      else if (dir === "down") { zone = 1; col = 0; }
    } else if (zone === 1) {
      if (dir === "up") { zone = 0; col = 0; }
      else if (dir === "down") { zone = 2; col = cols[rows[0].key] || 0; }
    } else {
      var r = zone - 2, n = rows[r].ids.length;
      if (dir === "left" && col > 0) col--;
      else if (dir === "right" && col < n - 1) col++;
      else if (dir === "up" || dir === "down") {
        var slot = col - rowOffset(n, col);
        if (dir === "up" && r === 0) { cols[rows[r].key] = col; zone = 1; col = 0; }
        else if (dir === "up" || r < rows.length - 1) {
          cols[rows[r].key] = col;
          var nr = r + (dir === "up" ? -1 : 1), nn = rows[nr].ids.length;
          zone = nr + 2;
          col = Math.min(nn - 1, rowOffset(nn, cols[rows[nr].key] || 0) + slot);
        }
      }
    }
    place();
  }

  /* ---------- hero + backdrop ---------- */
  var bgOn = "a", bgShown = "";
  function showHero(id, force) {
    var g = byId[id];
    if (!g) return;
    var changed = id !== current;
    current = id;
    if (changed || force) {
      if (changed) {
        els.hero.className = "pk-hero is-swap";
        void els.hero.offsetWidth;
        els.hero.className = "pk-hero";
      }
      els.title.textContent = g.title;
      els.meta.innerHTML = '<span class="pk-chip' + (failsPlayers(g) ? " is-bad" : "") + '">' + icon("people") + g.min + "\u2013" + g.max + "</span>" +
        '<span class="pk-chip' + (failsTime(g) ? " is-bad" : "") + '">' + icon("clock") + g.mins + "</span>";
      var f = isFav(id);
      els.fav.className = "pk-f pk-pill pk-fav" + (f ? " is-on" : "");
      els.fav.innerHTML = icon(f ? "heart" : "heartline");
      els.fav.setAttribute("aria-label", f ? "Favorite" : "Not a favorite");
      els.fav.setAttribute("aria-pressed", f ? "true" : "false");
    }
    if (bgShown !== id) {
      bgShown = id;
      var next = bgOn === "a" ? els.bgB : els.bgA, prev = bgOn === "a" ? els.bgA : els.bgB;
      var teaser = window.GnTeaser && window.GnTeaser.has(id) ? window.GnTeaser.html(id) : "";
      bgOn = bgOn === "a" ? "b" : "a";
      next.innerHTML = '<img class="pk-backimg" alt="" data-src="' + g.back + '">' +
        '<span class="pk-backfall"' + toneStyle(g) + "><i></i><b>" + esc(g.title) + "</b></span>" + teaser;
      next.className = "pk-bg is-on" + (teaser ? "" : " needs-fall");
      armSoon(next, 1400);
      prev.className = "pk-bg";
      if (prev.innerHTML && !(window.setTimeout === undefined)) window.setTimeout(function () { if (prev.className.indexOf("is-on") === -1) prev.innerHTML = ""; }, 520);
    }
  }

  /* ---------- actions ---------- */
  function activate() {
    if (zone === 0) {
      if (col === 8) { if (window.GNWake && window.GNWake.toggle) window.GNWake.toggle(); return; }
      if (col === 7) { if (window.GnTvLobby) window.GnTvLobby.openEnter(); return; }
      if (col === 6) { if (window.GnTvLobby && window.GnTvLobby.newRoom) window.GnTvLobby.newRoom(true); return; }
      if (col === 5) { if (window.GNRecap) window.GNRecap.end(); return; }
      if (col === 4) { if (window.GnHouse) window.GnHouse.openTv(); return; }
      if (col === 3) { if (window.GnSound) window.GnSound.toggle(); paintSound(); return; }
      if (col === 0) { if (window.GnPlaylist && window.GnPlaylist.openTv) window.GnPlaylist.openTv(); return; }
      if (col === 1) filter.players = cycle(PLAYERS, filter.players);
      else filter.time = cycle(TIMES, filter.time);
      render();
    } else if (zone === 1) favorite();
    else openMenu(rows[zone - 2].ids[col]);
  }
  function favorite() {
    var key = zone >= 2 ? rows[zone - 2].key : "";
    toggleFav(current);
    render();
    /* Stay on the same game. In the Favorites row it may have moved or gone. */
    if (key === "fav") {
      var r = indexOf(rowKeys(), "fav");
      if (r === -1) { zone = 2 + indexOf(rowKeys(), "all"); col = indexOf(rows[zone - 2].ids, current); }
      else { var at = indexOf(rows[r].ids, current); zone = r + 2; col = at === -1 ? Math.min(col, rows[r].ids.length - 1) : at; }
    } else if (zone >= 2) {
      var k = indexOf(rowKeys(), key);
      zone = k + 2; col = indexOf(rows[k].ids, current);
    }
    place();
  }
  function rowKeys() { var o = [], i; for (i = 0; i < rows.length; i++) o.push(rows[i].key); return o; }
  /* Back clears the filters. With none set this is the top menu, so the
     key is left alone: the TV browser or the Fire TV app handles it (exit). */
  function back(ev) {
    /* Up in the pills or the hero: Back drops to the games first. */
    if (!filtered() && zone < 2 && rows.length) { zone = 2; col = 0; place(); return true; }
    if (!filtered()) return false;
    filter.players = 0;
    filter.time = 0;
    render();
    return true;
  }
  function paintSound() {
    var off = !!(window.GnSound && window.GnSound.muted());
    els.snd.innerHTML = "Sound <b>" + (off ? "Off" : "On") + "</b>";
    els.snd.setAttribute("aria-pressed", off ? "true" : "false");
  }
  /* Same as tv.js: ?emu=1 sticks for the tab, ?via= names the shell. */
  function emuOn() {
    try {
      if (param("emu") === "1") window.sessionStorage.setItem("gn-emu", "1");
      return window.sessionStorage.getItem("gn-emu") === "1";
    } catch (e) { return param("emu") === "1"; }
  }
  function extraQuery() {
    var q = "";
    if (emuOn()) q += "&emu=1";
    var via = param("via").toLowerCase();
    if (via === "cast" || via === "airplay" || via === "firetv" || via === "browser") q += "&via=" + via;
    return q;
  }

  var fsTried = false;
  function tryFullscreen() {
    if (fsTried) return;
    fsTried = true;
    var root = document.documentElement;
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) return;
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) {}
  }

  /* One key path for the remote and for the host phone's lobby remote
     (tv-lobby.js passes lobby/key here). */
  function key(name) {
    if (window.GnPlaylist && window.GnPlaylist.tvKey(name)) return true;
    if (window.GNRecap && window.GNRecap.key(name)) return true;
    if (window.GnHouse && window.GnHouse.tvKey(name)) return true;
    if (window.GnTvLobby && window.GnTvLobby.entering()) { if (name === "back") window.GnTvLobby.closeEnter(); return true; }
    if (mode === "menu") {
      if (name === "up" || name === "down") { menuMove(name === "up" ? -1 : 1); return true; }
      if (name === "ok") { menuAct(); return true; }
      if (name === "back") { closeMenu(); return true; }
      return true;
    }
    if (name === "left" || name === "right" || name === "up" || name === "down") { move(name); tick(); return true; }
    if (name === "ok") { activate(); return true; }
    if (name === "back") return back();
    return false;
  }
  window.GnPicker = {
    key: key,
    play: function (id) { if (byId[id]) { focusGame(id); play(id); } },
    refocus: function () { if (mode === "menu") menuPlace(); else place(); }
  };
  function focusGame(id) {
    var r, at;
    for (r = 0; r < rows.length; r++) {
      if (rows[r].key === "rec" || rows[r].key === "fav") continue;
      at = indexOf(rows[r].ids, id);
      if (at !== -1) {
        zone = r + 2;
        col = at;
        place();
        return;
      }
    }
  }
  document.addEventListener("keydown", function (ev) {
    var k = ev.key || "", kc = ev.keyCode, used = true;
    tryFullscreen();
    if (k === "ArrowLeft" || kc === 37) key("left");
    else if (k === "ArrowRight" || kc === 39) key("right");
    else if (k === "ArrowUp" || kc === 38) key("up");
    else if (k === "ArrowDown" || kc === 40) key("down");
    else if (k === "Enter" || kc === 13) key("ok");
    else if (k === "Escape" || k === "Backspace" || k === "GoBack" || kc === 27 || kc === 8 || kc === 10009 || kc === 461 || kc === 4) used = key("back");
    else if (k === "f" || k === "F" || k === "h" || k === "H" || kc === 405 || kc === 406) { favorite(); if (mode === "menu") { els.menu.innerHTML = menuHtml(); menuPlace(); } }
    else used = false;
    if (used) ev.preventDefault();
  });
  /* Mouse or touch: pointing at something moves the focus model there. */
  function zoneOf(el) {
    if (el === els.playlist) return [0, 0];
    if (el === els.pl) return [0, 1];
    if (el === els.tm) return [0, 2];
    if (el === els.snd) return [0, 3];
    if (el === els.rules) return [0, 4];
    if (el === els.end) return [0, 5];
    if (el === els.cd) return [0, 7];
    if (el === els.fresh) return [0, 6];
    if (el === els.fav) return [1, 0];
    var sec = el.parentNode && el.parentNode.parentNode;
    if (sec && sec.getAttribute && sec.getAttribute("data-row") !== null) return [2 + parseInt(sec.getAttribute("data-row"), 10), parseInt(el.getAttribute("data-col"), 10)];
    return null;
  }
  /* Set when a drag already moved the row, so the click that follows the
     finger-up cannot open the card the finger happened to land on. */
  var swallowClick = false;
  var swallowAt = 0;
  var swallowGen = 0;
  document.addEventListener("click", function (ev) {
    if (swallowClick) {
      swallowClick = false;
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    tryFullscreen();
    var el = ev.target;
    if (mode === "menu") {
      while (el && el !== document && !(el.getAttribute && el.getAttribute("data-m"))) el = el.parentNode;
      if (el && el !== document) { mi = indexOf(MENU, el.getAttribute("data-m")); menuPlace(); menuAct(); }
      else closeMenu();
      return;
    }
    while (el && el !== document && !(el.className && String(el.className).indexOf("pk-f") !== -1)) el = el.parentNode;
    var z = el && el !== document ? zoneOf(el) : null;
    if (!z) return;
    zone = z[0]; col = z[1];
    place();
    activate();
  });
  document.addEventListener("scroll", unscroll, true);

  /* ---------- touch and pointer drag ---------- */
  /* The tracks are moved with translate, and unscroll() forces every scroll
     offset back to 0, so overflow scrolling cannot be the carousel. A finger
     (touchstart/move/end) or a mouse/pen (pointerdown/move/up) writes the
     same translate. Both can fire for one real touch; each event carries an
     absolute point, so applying both does not double the slide. */
  var drag = null;
  function viewW() { return window.innerWidth || document.documentElement.clientWidth || 1; }
  function vwToPx(vw) { return vw / 100 * viewW(); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function trackEl(i) {
    var list = els.rowsIn.childNodes;
    return list[i] ? list[i].lastChild : null;
  }
  function setX(el, px) {
    if (!el) return;
    el.style.webkitTransform = el.style.transform = "translateX(" + px + "px)";
  }
  function setY(px) {
    els.rowsIn.style.webkitTransform = els.rowsIn.style.transform = "translateY(" + px + "px)";
  }
  function dragClass(on) {
    if (!els.rows) return;
    var c = String(els.rows.className || "").replace(/\s*is-drag/g, "");
    els.rows.className = on ? c + " is-drag" : c;
  }
  function rowIndexAt(y) {
    var list = els.rowsIn.childNodes, i, rect, best = 0, bestD = 1e9, mid, d;
    if (!list.length) return 0;
    for (i = 0; i < list.length && i < rows.length; i++) {
      rect = list[i].getBoundingClientRect();
      if (y >= rect.top && y <= rect.bottom) return i;
      mid = (rect.top + rect.bottom) / 2;
      d = y > mid ? y - mid : mid - y;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
  function armSwallow() {
    swallowClick = true;
    swallowAt = Date.now();
    var gen = ++swallowGen;
    window.setTimeout(function () { if (gen === swallowGen) swallowClick = false; }, 1500);
  }
  function releaseSwallow() {
    if (swallowClick && Date.now() - swallowAt > 80) swallowClick = false;
  }
  /* Current translate, in px, so a drag starts where the row is on screen
     (including mid-animation) instead of jumping to the resting slot. */
  function readShift(el, axis) {
    var t, m, p, n;
    if (!el || !window.getComputedStyle) return 0;
    t = window.getComputedStyle(el);
    t = (t.transform && t.transform !== "none") ? t.transform : (t.webkitTransform || "");
    if (!t || t === "none") return 0;
    m = /matrix3d\(([^)]+)\)/.exec(t);
    if (m) {
      p = m[1].split(",");
      n = parseFloat(axis === "y" ? p[13] : p[12]);
      return n || 0;
    }
    m = /matrix\(([^)]+)\)/.exec(t);
    if (!m) return 0;
    p = m[1].split(",");
    n = parseFloat(axis === "y" ? p[5] : p[4]);
    return n || 0;
  }
  function startDrag(x, y, pointerId, touchId) {
    var ri, onThis, rowCol, n, basePx, basePy;
    if (drag || mode !== "browse" || going || !rows.length) return;
    ri = rowIndexAt(y);
    if (!rows[ri] || !rows[ri].ids.length) return;
    onThis = zone >= 2 && zone - 2 === ri;
    rowCol = onThis ? col : (cols[rows[ri].key] || 0);
    n = rows[ri].ids.length;
    rowCol = clamp(rowCol, 0, n - 1);
    basePx = readShift(trackEl(ri), "x");
    basePy = readShift(els.rowsIn, "y");
    drag = {
      pointerId: pointerId,
      touchId: touchId,
      x0: x,
      y0: y,
      lastX: x,
      lastY: y,
      moved: false,
      axis: "",
      row: ri,
      rowCol: rowCol,
      zone0: zone,
      col0: col,
      row0: Math.max(0, zone - 2),
      basePx: basePx,
      basePy: basePy,
      xPx: basePx,
      yPx: basePy
    };
  }
  function applyDrag(x, y) {
    var dx, dy, n, minPx, xPx, yPx, maxY;
    if (!drag) return;
    drag.lastX = x;
    drag.lastY = y;
    dx = x - drag.x0;
    dy = y - drag.y0;
    if (!drag.moved) {
      if (dx * dx + dy * dy <= DRAG_PX * DRAG_PX) return;
      drag.moved = true;
      drag.axis = (dx < 0 ? -dx : dx) >= (dy < 0 ? -dy : dy) ? "x" : "y";
      dragClass(true);
      if (els.rows) void els.rows.offsetWidth;
    }
    if (drag.axis === "x") {
      n = rows[drag.row].ids.length;
      minPx = -rowOffset(n, Math.max(0, n - 1)) * vwToPx(STEP);
      xPx = drag.basePx + dx;
      if (xPx > 0) xPx = 0;
      if (xPx < minPx) xPx = minPx;
      drag.xPx = xPx;
      setX(trackEl(drag.row), xPx);
    } else {
      maxY = -(rows.length - 1) * vwToPx(ROW);
      yPx = drag.basePy + dy;
      if (yPx > 0) yPx = 0;
      if (yPx < maxY) yPx = maxY;
      drag.yPx = yPx;
      setY(yPx);
    }
  }
  function endDrag(x, y, ev, swallow) {
    var d, stepPx, rowPx, delta, n, deltaR, nr;
    if (!drag) return;
    if (typeof x === "number" && typeof y === "number") applyDrag(x, y);
    d = drag;
    drag = null;
    if (d.moved && ev && ev.preventDefault) { try { ev.preventDefault(); } catch (e1) {} }
    if (!d.moved) { dragClass(false); return; }
    if (swallow !== false) armSwallow();
    stepPx = vwToPx(STEP);
    rowPx = vwToPx(ROW);
    if (d.axis === "x") {
      n = rows[d.row].ids.length;
      delta = stepPx ? Math.round(-(d.xPx - d.basePx) / stepPx) : 0;
      zone = d.row + 2;
      col = clamp(d.rowCol + delta, 0, n - 1);
    } else if (d.axis === "y") {
      deltaR = rowPx ? Math.round(-(d.yPx - d.basePy) / rowPx) : 0;
      nr = clamp(d.row0 + deltaR, 0, rows.length - 1);
      if ((d.zone0 < 2 && nr === d.row0) || nr + 2 === d.zone0) {
        zone = d.zone0;
        col = d.col0;
      } else {
        zone = nr + 2;
        col = cols[rows[nr].key] || 0;
      }
    }
    dragClass(false);
    if (els.rows) void els.rows.offsetWidth;
    place();
    if (zone !== d.zone0 || col !== d.col0) tick();
  }
  function inRows(node) {
    while (node && node !== document) {
      if (node === els.rows) return true;
      node = node.parentNode;
    }
    return false;
  }
  /* After a real touch, ignore the compatibility mouse events browsers
     synthesize on finger-up. A mouse-only drag (no touch events) is not blocked. */
  var touchUntil = 0;
  function noteTouch() { touchUntil = Date.now() + 600; }
  function onPointerDown(ev) {
    if (ev.button && ev.button !== 0) return;
    if (!drag && ev.pointerType !== "touch" && Date.now() < touchUntil) return;
    releaseSwallow();
    if (drag && drag.pointerId != null && ev.pointerId !== drag.pointerId) endDrag(drag.lastX, drag.lastY, null, false);
    if (drag) {
      if (drag.pointerId == null) drag.pointerId = ev.pointerId;
      return;
    }
    if (!inRows(ev.target)) return;
    startDrag(ev.clientX, ev.clientY, ev.pointerId, null);
  }
  function onPointerMove(ev) {
    if (!drag) return;
    if (drag.pointerId == null) drag.pointerId = ev.pointerId;
    if (ev.pointerId !== drag.pointerId) return;
    applyDrag(ev.clientX, ev.clientY);
    if (drag && drag.moved && ev.preventDefault) ev.preventDefault();
  }
  function onPointerUp(ev) {
    if (!drag || drag.pointerId == null || ev.pointerId !== drag.pointerId) return;
    endDrag(ev.clientX, ev.clientY, ev);
  }
  function touchPoint(list, id) {
    var i;
    if (!list) return null;
    for (i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  }
  function onTouchStart(ev) {
    var t;
    noteTouch();
    releaseSwallow();
    if (!ev.touches || !ev.touches.length) return;
    t = ev.touches[0];
    if (!inRows(ev.target)) {
      if (drag) endDrag(drag.lastX, drag.lastY, null, false);
      return;
    }
    if (drag) {
      if (drag.touchId == null) drag.touchId = t.identifier;
      return;
    }
    startDrag(t.clientX, t.clientY, null, t.identifier);
  }
  function onTouchMove(ev) {
    var t;
    if (!drag) return;
    if (drag.touchId == null) {
      t = ev.touches && ev.touches.length ? ev.touches[0] : null;
      if (!t) return;
      drag.touchId = t.identifier;
    } else t = touchPoint(ev.touches, drag.touchId);
    if (!t) return;
    noteTouch();
    applyDrag(t.clientX, t.clientY);
    if (drag && drag.moved && ev.cancelable) ev.preventDefault();
  }
  function onTouchEnd(ev) {
    var t, still;
    if (!drag || drag.touchId == null) return;
    still = touchPoint(ev.touches, drag.touchId);
    if (still) return;
    noteTouch();
    t = touchPoint(ev.changedTouches, drag.touchId);
    endDrag(t ? t.clientX : drag.lastX, t ? t.clientY : drag.lastY, ev);
  }
  function bindDrag() {
    if (!els.rows) return;
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerUp);
    document.addEventListener("touchstart", onTouchStart);
    try { document.addEventListener("touchmove", onTouchMove, { passive: false }); }
    catch (e2) { document.addEventListener("touchmove", onTouchMove); }
    document.addEventListener("touchend", onTouchEnd);
    document.addEventListener("touchcancel", onTouchEnd);
    els.rows.addEventListener("dragstart", function (ev) { ev.preventDefault(); });
    window.addEventListener("blur", function () {
      if (drag) endDrag(drag.lastX, drag.lastY, null, false);
    });
  }

  /* ---------- the game menu (OK on a game) ---------- */
  var MENU = ["play", "fav", "how", "back"];
  var LABEL = { play: "Play", fav: "Favorite", how: "How to play", back: "Back" };
  var mode = "browse";    /* "browse" or "menu" */
  var mi = 0;             /* focused menu item */
  function icon(name) { return window.GnTeaser ? window.GnTeaser.icon(name) : ""; }
  function tick() { if (window.GnSound) window.GnSound.play("tick"); }
  function menuHtml() {
    var meta = window.GnTeaser && window.GnTeaser.meta(current), out = "", i, k, ic;
    for (i = 0; i < MENU.length; i++) {
      k = MENU[i];
      ic = k === "fav" ? (isFav(current) ? "heart" : "heartline") : k === "how" ? "help" : k;
      out += '<li><button type="button" class="pk-m pk-m-' + k + '" data-m="' + k + '"' +
        (k === "play" && meta ? ' style="--a:' + meta.accent + ";--ai:" + meta.ink + '"' : "") + '><span class="pk-m-i">' + icon(ic) + "</span>" + LABEL[k] + "</button></li>";
    }
    return out;
  }
  function howHtml() {
    var st = window.GnTeaser ? window.GnTeaser.steps(current) : [], out = "", i;
    for (i = 0; i < st.length; i++) {
      out += (i ? '<span class="pk-how-a">' + icon("back") + "</span>" : "") +
        '<span class="pk-how-s"><span class="pk-how-p">' + st[i].pic + "</span><b>" + st[i].label + "</b></span>";
    }
    return out;
  }
  function openMenu(id) {
    if (!byId[id] || going) return;
    current = id;
    showHero(id, true);
    mode = "menu";
    mi = 0;
    els.menu.innerHTML = menuHtml();
    els.how.innerHTML = howHtml();
    els.menu.hidden = false;
    document.body.className = "pk is-menu" + (document.body.className.indexOf("is-noinput") !== -1 ? " is-noinput" : "");
    tick();
    menuPlace();
  }
  function closeMenu() {
    if (mode !== "menu") return;
    mode = "browse";
    els.menu.hidden = true;
    els.how.hidden = true;
    document.body.className = document.body.className.replace(/\s*is-menu/g, "");
    place();
  }
  function menuMove(d) {
    var n = Math.max(0, Math.min(MENU.length - 1, mi + d));
    if (n === mi) return;
    mi = n;
    tick();
    menuPlace();
  }
  function menuPlace() {
    var items = els.menu.querySelectorAll(".pk-m"), i;
    for (i = 0; i < items.length; i++) items[i].className = items[i].className.replace(/\s*is-on/g, "") + (i === mi ? " is-on" : "");
    var el = items[mi];
    if (el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
    var showHow = MENU[mi] === "how";
    els.how.hidden = !showHow;
    if (showHow) { els.how.className = "pk-how"; void els.how.offsetWidth; els.how.className = "pk-how is-in"; }
    unscroll();
  }
  function menuAct() {
    var k = MENU[mi];
    if (k === "play") play(current);
    else if (k === "fav") {
      favorite();
      els.menu.innerHTML = menuHtml();
      menuPlace();
    } else if (k === "how") { els.how.className = "pk-how"; void els.how.offsetWidth; els.how.className = "pk-how is-in"; }
    else closeMenu();
  }

  /* ---------- start a game ---------- */
  var going = false;
  function play(id) {
    var g = byId[id];
    if (!g || going) return;
    going = true;
    pushRecent(id);
    els.go.hidden = false;
    /* The picker's room becomes this game: same code, phones follow. */
    if (window.GnTvLobby && window.GnTvLobby.ready() && window.GnTvLobby.start(id)) return;
    var q = extraQuery().replace(/^&/, "");
    var url = START[id] === "hub" ? "tv.html?pick=" + id + (q ? "&" + q : "") : START[id] + (q ? "?" + q : "");
    window.setTimeout(function () { location.replace(url); }, 180);
  }
  window.addEventListener("pageshow", function (ev) {
    if (!ev.persisted) return;
    going = false; els.go.hidden = true; load(); cols = {}; focusHome = true; if (mode === "menu") closeMenu(); render();
    if (window.GNRecap) window.GNRecap.refresh();
  });

  /* ---------- boot ---------- */
  function boot() {
    var names = { rows: "pk-rows", rowsIn: "pk-rows-in", playlist: "pk-playlist", pl: "pk-pl", tm: "pk-tm", snd: "pk-snd", rules: "pk-rules", end: "pk-end", count: "pk-count", hero: "pk-hero",
      title: "pk-title", meta: "pk-meta", fav: "pk-fav", bgA: "pk-bg-a", bgB: "pk-bg-b",
      go: "pk-go", cd: "pk-cd", fresh: "pk-new", menu: "pk-menu", how: "pk-how", okI: "pk-ok-i" };
    for (var n in names) if (names.hasOwnProperty(n)) els[n] = $(names[n]);
    load();
    current = "";
    focusHome = true;
    els.okI.innerHTML = icon("play");
    render();
    /* Same ambient music as the old menu; keys and clicks unlock audio. */
    if (window.GnSound) {
      if (window.GnSound.theme) window.GnSound.theme("lobby");
      window.GnSound.music(true);
    }
    if (window.GNRecap) window.GNRecap.refresh();
    bindDrag();
  }
  boot();
})();
