/* TV game picker preview (ES5, Chromium 56+). Reads the game list from
   registry.js. Layout: a hero for the focused game over its looping teaser
   (gn-teaser.js), then rows of art cards (Recent, Favorites, All games).
   Remote: arrows move, OK on a game opens its console menu (Play, Favorite,
   How to play, Back; Back closes it), OK on a pill presses it, Back clears
   the filters (then leaves), F or Yellow toggles the favorite. Recent games and favorites live in localStorage
   ("gn-tvpick"). Navigation is by zone and column (not on-screen position)
   because the rows slide with transforms. */
(function () {
  var HUB = window.HUB || { companions: [], GAMES: [] };

  /* Games the TV can start, and how. "hub" = tv.html?pick=<id> (creates the
     room there); others open their own TV page, which creates its room. */
  var START = {
    trivia: "hub", blockbuster: "hub", take5tv: "hub", words: "hub",
    wheel: "companions/wheel/tv.html", close: "companions/close/tv.html", charades: "companions/charades/tv.html", doodle: "companions/doodle/tv.html", wtj: "companions/wtj/tv.html", ridgefire: "companions/ridgefire/tv.html", halls: "halls.html", dungeons: "companions/dungeons/tv.html"
  };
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
    dungeons: { card: "companions/dungeons/picker/card.jpg", back: "companions/dungeons/picker/back.jpg" }
  };
  (function () {
    var order = HUB.GAMES && HUB.GAMES.length ? HUB.GAMES : [];
    var i, j, c, g;
    for (i = 0; i < order.length; i++) {
      if (!START[order[i]]) continue;
      for (j = 0; j < HUB.companions.length; j++) if (HUB.companions[j].id === order[i]) c = HUB.companions[j];
      if (!c || c.id !== order[i] || c.menu === false) continue;
      g = {
        id: c.id,
        title: c.title,
        blurb: c.blurb || "",
        min: c.players ? c.players[0] : FALLBACK.players[0],
        max: c.players ? c.players[1] : FALLBACK.players[1],
        mins: c.mins || FALLBACK.mins,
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

  function topMax() { return window.GnTvLobby && window.GnTvLobby.noInput ? 2 : 3; }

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
  var VISIBLE = 4;        /* cards that fit after the left margin */

  function allOrder() {
    var yes = [], no = [];
    for (var i = 0; i < games.length; i++) (fits(games[i]) ? yes : no).push(games[i].id);
    return yes.concat(no);
  }
  function buildRows() {
    rows = [];
    var rec = clean(state.recent), fav = clean(state.fav);
    if (rec.length) rows.push({ key: "rec", title: "Recent", ids: rec });
    if (fav.length) rows.push({ key: "fav", title: "Favorites", ids: fav });
    rows.push({ key: "all", title: "All games", ids: allOrder() });
  }
  /* Recent and Favorites shift around. All games stays in catalog order, so
     a remote always starts there (first card) and ArrowRight is predictable. */
  function allZone() {
    var i;
    for (i = 0; i < rows.length; i++) if (rows[i].key === "all") return i + 2;
    return 2;
  }
  function rowOffset(n, c) { return Math.max(0, Math.min(c - 1, n - VISIBLE)); }

  function card(id, key, i) {
    var g = byId[id];
    return '<button type="button" class="pk-f pk-card' + (fits(g) ? "" : " is-off") + '" data-id="' + id + '" data-key="' + key + ":" + id +
      '" data-col="' + i + '" aria-label="' + esc(g.title) + '"><img src="' + g.card + '" alt="">' +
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
    /* Filters reorder All games: stay on the same game, not the same slot. */
    if (zone >= 2 && current) { var at = indexOf(rows[zone - 2].ids, current); if (at !== -1) col = at; }
    place();
    showHero(current, true);
  }

  /* Slide rows and tracks so the focused card is on screen, then focus it. */
  function place() {
    var r = Math.max(0, zone - 2), list = els.rowsIn.childNodes, i;
    els.rowsIn.style.webkitTransform = els.rowsIn.style.transform = "translateY(" + (-r * 14.2) + "vw)";
    for (i = 0; i < list.length; i++) {
      var ids = rows[i].ids, c = i === zone - 2 ? col : (cols[rows[i].key] || 0);
      var t = list[i].lastChild, off = rowOffset(ids.length, Math.min(c, ids.length - 1));
      t.style.webkitTransform = t.style.transform = "translateX(" + (-off * STEP) + "vw)";
      list[i].className = "pk-row" + (i === zone - 2 ? " is-cur" : (i < zone - 2 ? " is-above" : ""));
    }
    var el;
    if (zone === 0) el = col === 3 ? els.cd : col === 2 ? els.snd : (col ? els.tm : els.pl);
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
      if (dir === "left") col = Math.max(0, col - 1);
      else if (dir === "right") col = Math.min(topMax(), col + 1);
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
      bgOn = bgOn === "a" ? "b" : "a";
      next.innerHTML = window.GnTeaser ? window.GnTeaser.html(id) : "";
      next.className = "pk-bg is-on";
      prev.className = "pk-bg";
      if (prev.innerHTML && !(window.setTimeout === undefined)) window.setTimeout(function () { if (prev.className.indexOf("is-on") === -1) prev.innerHTML = ""; }, 520);
    }
  }

  /* ---------- actions ---------- */
  function activate() {
    if (zone === 0) {
      if (col === 3) { if (window.GnTvLobby) window.GnTvLobby.openEnter(); return; }
      if (col === 2) { if (window.GnSound) window.GnSound.toggle(); paintSound(); return; }
      if (col === 0) filter.players = cycle(PLAYERS, filter.players);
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
    var r = indexOf(rowKeys(), "all");
    if (r === -1) return;
    zone = r + 2;
    col = Math.max(0, indexOf(rows[r].ids, id));
    place();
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
    if (el === els.pl) return [0, 0];
    if (el === els.tm) return [0, 1];
    if (el === els.snd) return [0, 2];
    if (el === els.cd) return [0, 3];
    if (el === els.fav) return [1, 0];
    var sec = el.parentNode && el.parentNode.parentNode;
    if (sec && sec.getAttribute && sec.getAttribute("data-row") !== null) return [2 + parseInt(sec.getAttribute("data-row"), 10), parseInt(el.getAttribute("data-col"), 10)];
    return null;
  }
  document.addEventListener("click", function (ev) {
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
  });

  /* ---------- boot ---------- */
  function boot() {
    var names = { rows: "pk-rows", rowsIn: "pk-rows-in", pl: "pk-pl", tm: "pk-tm", snd: "pk-snd", count: "pk-count", hero: "pk-hero",
      title: "pk-title", meta: "pk-meta", fav: "pk-fav", bgA: "pk-bg-a", bgB: "pk-bg-b",
      go: "pk-go", cd: "pk-cd", menu: "pk-menu", how: "pk-how", okI: "pk-ok-i" };
    for (var n in names) if (names.hasOwnProperty(n)) els[n] = $(names[n]);
    load();
    current = "";
    focusHome = true;
    els.okI.innerHTML = icon("play");
    render();
    /* Same ambient music as the old menu; keys and clicks unlock audio. */
    if (window.GnSound) window.GnSound.music(true);
  }
  boot();
})();
