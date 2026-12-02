/* TV game picker preview (ES5, Chromium 56+). Reads the game list from
   registry.js. Remote: arrows move, OK plays or presses, Back clears the
   filters (then leaves), F or Yellow toggles the favorite. Recent games and
   favorites live in localStorage ("gn-tvpick"). */
(function () {
  var HUB = window.HUB || { companions: [], GAMES: [] };

  /* Games the TV can start, and how. "hub" = tv.html?pick=<id> (creates the
     room there); others open their own TV page, which creates its room. */
  var START = {
    trivia: "hub", blockbuster: "hub", take5tv: "hub", words: "hub",
    wheel: "companions/wheel/tv.html", close: "companions/close/tv.html", halls: "halls.html"
  };
  var EMOJI = { trivia: "\uD83E\uDDE0", halls: "\uD83C\uDFF0", blockbuster: "\uD83C\uDFAC", take5tv: "\uD83D\uDC02", words: "\uD83D\uDD24", wheel: "\uD83C\uDFA1", close: "\uD83C\uDFAF" };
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
  (function () {
    var order = HUB.GAMES && HUB.GAMES.length ? HUB.GAMES : [];
    var i, j, c, g;
    for (i = 0; i < order.length; i++) {
      if (!START[order[i]]) continue;
      for (j = 0; j < HUB.companions.length; j++) if (HUB.companions[j].id === order[i]) c = HUB.companions[j];
      if (!c || c.id !== order[i] || c.menu === false) continue;
      var t = c.theme || {};
      g = {
        id: c.id,
        title: c.title,
        blurb: c.blurb || "",
        min: c.players ? c.players[0] : FALLBACK.players[0],
        max: c.players ? c.players[1] : FALLBACK.players[1],
        mins: c.mins || FALLBACK.mins,
        art: t.cardBg || ("linear-gradient(160deg," + (t.markFrom || "#5c3d78") + "," + (t.markTo || "#1c1829") + ")"),
        emoji: EMOJI[c.id] || "\uD83C\uDFB2"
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

  /* ---------- filters ---------- */
  var filter = { players: 0, time: 0 };
  function failsPlayers(g) { return filter.players && (filter.players < g.min || filter.players > g.max); }
  function failsTime(g) { return filter.time && g.mins > filter.time; }
  function fits(g) { return !failsPlayers(g) && !failsTime(g); }
  function filtered() { return filter.players !== 0 || filter.time !== 0; }

  /* ---------- rendering ---------- */
  var els = {};
  var current = games.length ? games[0].id : "";
  var lastKey = "";

  function tile(g, zone, small) {
    var cls = "pk-f pk-tile" + (small ? " pk-sm" : "") + (isFav(g.id) ? " is-fav" : "") + (fits(g) ? "" : " is-off");
    return '<button type="button" class="' + cls + '" data-id="' + g.id + '" data-key="' + zone + ":" + g.id + '">' +
      '<span class="pk-art" style="background:' + esc(g.art) + '"><span class="pk-emo" aria-hidden="true">' + g.emoji + "</span>" +
      '<span class="pk-heart" aria-hidden="true">' + (isFav(g.id) ? "\u2665" : "\u2661") + "</span></span>" +
      '<span class="pk-name">' + esc(g.title) + "</span>" +
      '<span class="pk-facts">' + g.min + "\u2013" + g.max + " \u00B7 " + g.mins + " min</span></button>";
  }
  function shelf(listIds, zone) {
    var html = "";
    for (var i = 0; i < listIds.length && i < 3; i++) html += tile(byId[listIds[i]], zone, true);
    return html;
  }
  function chips(values, picked, zone, label) {
    var html = "";
    for (var i = 0; i < values.length; i++) {
      var v = values[i];
      html += '<button type="button" class="pk-f pk-chip' + (v === picked ? " is-on" : "") + '" data-key="' + zone + ":" + v +
        '" data-' + zone + '="' + v + '" aria-pressed="' + (v === picked ? "true" : "false") + '">' + label(v) + "</button>";
    }
    return html;
  }
  function gridOrder() {
    var yes = [], no = [];
    for (var i = 0; i < games.length; i++) (fits(games[i]) ? yes : no).push(games[i]);
    return yes.concat(no);
  }

  function render() {
    var keep = document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute("data-key") : "";
    var rec = clean(state.recent), fav = clean(state.fav);
    els.recent.hidden = !rec.length;
    els.favs.hidden = !fav.length;
    els.shelves.style.display = rec.length || fav.length ? "" : "none";
    els.recentTiles.innerHTML = shelf(rec, "rec");
    els.favsTiles.innerHTML = shelf(fav, "fav");
    els.pl.innerHTML = chips(PLAYERS, filter.players, "pl", function (v) { return v ? String(v) : "Any"; });
    els.tm.innerHTML = chips(TIMES, filter.time, "tm", function (v) { return v ? v + " min" : "Any"; });
    var order = gridOrder(), html = "";
    for (var i = 0; i < order.length; i++) html += tile(order[i], "grid", false);
    els.grid.innerHTML = html;
    var n = 0;
    for (i = 0; i < games.length; i++) if (fits(games[i])) n++;
    els.count.textContent = filtered() ? n + " of " + games.length + " fit" : "";
    renderHint();
    updatePane(current);
    if (keep) {
      var back = document.querySelector('[data-key="' + keep + '"]') ||
        (keep.indexOf(":") > 0 && document.querySelector('[data-key="grid:' + keep.split(":")[1] + '"]'));
      if (back) back.focus();
    }
  }
  function renderHint() {
    els.hint.innerHTML = '<span><b class="pk-ok">OK</b>Play</span><span><b>F</b>Favorite</span><span><b>Back</b>' +
      (filtered() ? "Clear filters" : "Exit") + "</span>";
  }

  function updatePane(id) {
    var g = byId[id];
    if (!g) return;
    current = id;
    els.paneArt.style.background = g.art;
    els.paneEmo.textContent = g.emoji;
    els.paneTitle.textContent = g.title;
    els.paneBlurb.textContent = g.blurb;
    els.panePl.textContent = g.min + "\u2013" + g.max + " players";
    els.paneTm.textContent = "About " + g.mins + " min";
    var notes = [];
    if (failsPlayers(g)) notes.push("Needs " + g.min + "\u2013" + g.max + " players");
    if (failsTime(g)) notes.push("Over " + filter.time + " min");
    els.paneNote.textContent = notes.join(" \u00B7 ");
    var f = isFav(id);
    els.fav.className = "pk-fav pk-f" + (f ? " is-on" : "");
    els.fav.textContent = f ? "\u2665 Favorite" : "\u2661 Add to favorites";
    els.fav.setAttribute("aria-pressed", f ? "true" : "false");
  }

  /* ---------- focus + keys ---------- */
  function focusables() {
    var list = document.querySelectorAll(".pk-f"), out = [];
    for (var i = 0; i < list.length; i++) if (list[i].offsetWidth) out.push(list[i]);
    return out;
  }
  function center(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function move(dir) {
    var cur = document.activeElement;
    var list = focusables();
    if (!cur || cur.className.indexOf("pk-f") === -1) {
      var first = document.querySelector(".pk-tile");
      if (first) first.focus();
      return;
    }
    if (cur === els.fav && dir === "left" && lastKey) {
      var back = document.querySelector('[data-key="' + lastKey + '"]');
      if (back && back.offsetWidth) { back.focus(); return; }
    }
    var c = center(cur), best = null, bestScore = 1e9;
    var rowH = cur.getBoundingClientRect().height;
    var sideways = dir === "left" || dir === "right";
    for (var i = 0; i < list.length; i++) {
      if (list[i] === cur || list[i] === els.fav) continue;
      var p = center(list[i]);
      var dx = p.x - c.x, dy = p.y - c.y, main, off;
      if (dir === "left") { main = -dx; off = Math.abs(dy); }
      else if (dir === "right") { main = dx; off = Math.abs(dy); }
      else if (dir === "up") { main = -dy; off = Math.abs(dx); }
      else { main = dy; off = Math.abs(dx); }
      if (main < 4) continue;
      if (sideways && off > rowH * 0.6) continue;
      var score = main + off * 3;
      if (score < bestScore) { bestScore = score; best = list[i]; }
    }
    if (best) best.focus();
    else if (dir === "right" && cur !== els.fav) els.fav.focus();
  }
  function ensureVisible(el) {
    var box = els.left;
    var top = el.offsetTop, bottom = top + el.offsetHeight;
    var p = el.offsetParent;
    while (p && p !== box) { top += p.offsetTop; bottom += p.offsetTop; p = p.offsetParent; }
    var pad = 24;
    if (top - pad < box.scrollTop) box.scrollTop = Math.max(0, top - pad);
    else if (bottom + pad > box.scrollTop + box.clientHeight) box.scrollTop = bottom + pad - box.clientHeight;
  }

  document.addEventListener("focusin", function (ev) {
    var el = ev.target;
    if (!el || !el.getAttribute) return;
    var id = el.getAttribute("data-id");
    if (id) { lastKey = el.getAttribute("data-key"); updatePane(id); }
    if (el !== els.fav) ensureVisible(el);
  });

  function activate(el) {
    if (!el || !el.getAttribute) return;
    var id = el.getAttribute("data-id");
    if (id) { play(id); return; }
    if (el === els.fav) { toggleFav(current); render(); return; }
    var pl = el.getAttribute("data-pl"), tm = el.getAttribute("data-tm");
    if (pl !== null) filter.players = parseInt(pl, 10) || 0;
    else if (tm !== null) filter.time = parseInt(tm, 10) || 0;
    else return;
    render();
  }
  function back() {
    if (filtered()) {
      filter.players = 0;
      filter.time = 0;
      render();
      var t = document.querySelector('[data-key="grid:' + current + '"]');
      if (t) t.focus();
      return;
    }
    location.href = "tv.html?menu=1" + extraQuery();
  }
  function extraQuery() {
    var q = "";
    if (param("emu") === "1") q += "&emu=1";
    var via = param("via");
    if (via) q += "&via=" + encodeURIComponent(via);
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

  document.addEventListener("keydown", function (ev) {
    var k = ev.key || "", kc = ev.keyCode, used = true;
    tryFullscreen();
    if (k === "ArrowLeft" || kc === 37) move("left");
    else if (k === "ArrowRight" || kc === 39) move("right");
    else if (k === "ArrowUp" || kc === 38) move("up");
    else if (k === "ArrowDown" || kc === 40) move("down");
    else if (k === "Enter" || kc === 13) activate(document.activeElement);
    else if (k === "Escape" || k === "Backspace" || k === "GoBack" || kc === 27 || kc === 8 || kc === 10009 || kc === 461 || kc === 4) back();
    else if (k === "f" || k === "F" || k === "h" || k === "H" || kc === 405 || kc === 406) { toggleFav(current); render(); }
    else used = false;
    if (used) ev.preventDefault();
  });
  document.addEventListener("click", function (ev) {
    tryFullscreen();
    var el = ev.target;
    while (el && el !== document && !(el.className && String(el.className).indexOf("pk-f") !== -1)) el = el.parentNode;
    if (el && el !== document) { if (el.focus) el.focus(); activate(el); }
  });

  /* ---------- start a game ---------- */
  var going = false;
  function play(id) {
    var g = byId[id];
    if (!g || going) return;
    going = true;
    pushRecent(id);
    els.goText.textContent = "Opening " + g.title + "\u2026";
    els.go.hidden = false;
    var q = extraQuery().replace(/^&/, "");
    var url = START[id] === "hub" ? "tv.html?pick=" + id + (q ? "&" + q : "") : START[id] + (q ? "?" + q : "");
    window.setTimeout(function () { location.assign(url); }, 180);
  }
  window.addEventListener("pageshow", function () { going = false; els.go.hidden = true; load(); render(); });

  /* ---------- boot ---------- */
  function boot() {
    var names = { left: "pk-left", shelves: "pk-shelves", recent: "pk-recent", favs: "pk-favs", recentTiles: "pk-recent-tiles", favsTiles: "pk-favs-tiles",
      pl: "pk-pl", tm: "pk-tm", grid: "pk-grid", count: "pk-count", hint: "pk-hint", paneArt: "pk-pane-art", paneEmo: "pk-pane-emo",
      paneTitle: "pk-pane-title", paneBlurb: "pk-pane-blurb", panePl: "pk-pane-pl", paneTm: "pk-pane-tm", paneNote: "pk-pane-note", fav: "pk-fav",
      go: "pk-go", goText: "pk-go-text" };
    for (var n in names) if (names.hasOwnProperty(n)) els[n] = $(names[n]);
    load();
    render();
    var first = document.querySelector(".pk-shelf:not([hidden]) .pk-tile") || document.querySelector(".pk-grid .pk-tile");
    if (first) first.focus();
  }
  boot();
})();
