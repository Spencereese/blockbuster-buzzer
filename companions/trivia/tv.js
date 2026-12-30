/* TV Trivia: the TV view.
   Written in ES5 on purpose. Samsung Tizen TV browsers run old Chromium
   (Tizen 4 is about Chromium 56), so: var/function only, no arrows,
   template strings, optional chaining, or modules. Firebase is the
   namespaced 8.x SDK, which is ES5. Data shape: see app.js.
   Opening tv.html with no room creates one (the TV is rooms/{code}/tvId).
   Phones join; the first one in (or whoever taps I'm hosting) is the host.
   The TV's Start button writes trivia/start; the host's phone, which holds
   the questions and answers, sees it and starts the game. */
(function () {
  "use strict";

  /* Monty lives on the TV only. tv.html (Trivia and Take 5) is at the
     site root and loads this file from companions/trivia/. A URL built as
     this script's address plus ../../ walks out of the site folder and
     404s at the domain root. Stay next to tv.html. */
  function loadGnVoice() {
    var nodes, i, clean, src, s;
    if (window.GNHost || document.getElementById("gn-voice-js")) return;
    src = "gn-voice.js";
    nodes = document.getElementsByTagName("script");
    for (i = nodes.length - 1; i >= 0; i--) {
      clean = String(nodes[i].src || "").split("?")[0];
      if (/\/companions\/trivia\/tv\.js$/.test(clean)) {
        src = clean.replace(/\/companions\/trivia\/tv\.js$/, "/gn-voice.js");
        break;
      }
    }
    s = document.createElement("script");
    s.id = "gn-voice-js";
    s.async = false;
    s.src = src;
    (document.head || document.documentElement).appendChild(s);
  }
  loadGnVoice();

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

  function $(id) { return document.getElementById(id); }

  var els = {};
  ["tv-room", "tv-full", "tv-change", "tv-change-room", "tv-entry", "tv-form", "tv-code", "tv-msg", "tv-msg-text",
    "tv-brand-game", "tv-lobby", "tv-code-big", "tv-link", "tv-count", "tv-chips", "tv-pack", "tv-qr",
    "tv-game", "tv-meta", "tv-clock", "tv-question", "tv-answer", "tv-buzz-kicker",
    "tv-buzz-name", "tv-buzz-rest", "tv-scores", "tv-join-small", "tv-over", "tv-winner", "tv-final",
    "tv-catband", "tv-wheel", "tv-new", "tv-start", "tv-start-note", "tv-again", "tv-over-menu", "tv-over-new",
    "tv-ring-fg", "tv-clock-num", "tv-order", "tv-paused", "tv-round", "tv-round-card", "tv-round-num",
    "tv-round-title", "tv-round-sub", "tv-podium", "tv-confetti", "tv-react-layer",
    "tv-choices", "tv-locked", "tv-wlocked", "tv-tally", "tv-cvote", "tv-t5", "tv-words", "tv-pursuit", "tv-over-note"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var clockTimer = 0;
  var qrFor = "";
  var uid = "";
  var creating = false;
  var startAsked = 0;
  var ROOM_KEY = "gn-tv-room";
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

  var CATS = window.TRIVIA_CATEGORIES || [];
  var AVATARS = window.TRIVIA_AVATARS || ["#ff8a5b"];
  var REACTIONS = window.TRIVIA_REACTIONS || [];
  var RING = 2 * Math.PI * 52;
  var lastScores = {};
  var bumpAt = {};
  var seenBuzz = {};
  var answerShown = "";
  var roundShown = "";
  var confettiOn = false;
  var reactSince = 0;
  var reactSeen = {};
  var reactRef = null;
  var reactLane = 0;
  var flashShown = "";
  var lastWedges = null;
  var wedgeAt = {};
  var wedgeNote = { n: -1, text: "" };
  var wedgeBase = { n: -1, w: {} };
  function catInfo(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return null;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function show(el, on) {
    if (!el) return;
    if (on) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }

  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }

  function normalizeCode(value) {
    return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  }

  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "").slice(0, 16);
    return name || "Player";
  }

  /* Test-only emulator switch, honored on localhost only. */
  function useEmulator() {
    var host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) {
      return param("emu") === "1";
    }
  }
  var EMU = useEmulator();

  /* ?via=cast|airplay|firetv|browser: a shell (Cast receiver, the iPhone
     app's AirPlay screen, the Fire TV app) or a plain browser opened this
     page. It must run with no input: open a room on its own, show the big
     code and QR, and recover from a dead room without anyone pressing a
     button. cast and airplay have no remote at all, so their buttons hide
     and the host starts from their phone. firetv keeps the D-pad flow. */
  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  if (VIA) {
    var bodyCls = " via-" + VIA + (NOINPUT ? " is-noinput" : "");
    if ((" " + document.body.className + " ").indexOf(" via-" + VIA + " ") === -1) document.body.className += bodyCls;
  }
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }

  function baseDir() {
    return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
  }

  function joinUrl(roomCode) {
    var path = "companions/trivia/?room=";
    if (room && room.game === "blockbuster" && window.BlockbusterTV && window.BlockbusterTV.joinPath) {
      path = window.BlockbusterTV.joinPath;
    }
    if (room && room.game === "take5tv" && window.Take5TV && window.Take5TV.joinPath) {
      path = window.Take5TV.joinPath;
    }
    if (room && room.game === "words" && window.WordsTV) path = window.WordsTV.joinPath;
    if (room && room.game === "trivia" && standaloneFib(room.trivia)) path = "companions/trivia/?play=fib&room=";
    return baseDir() + path + roomCode + (EMU ? "&emu=1" : "");
  }

  function serverNow() { return Date.now() + offset; }

  /* ---------- screens ---------- */

  var SCREENS = ["tv-entry", "tv-msg", "tv-lobby", "tv-game", "tv-round", "tv-over", "tv-bb", "tv-t5", "tv-words", "tv-pursuit"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    document.body.className = document.body.className.replace(/\s*is-pu-tv/g, "") + (id === "tv-pursuit" ? " is-pu-tv" : "");
    var changing = els["tv-change-room"] && !els["tv-change-room"].hidden;
    show(els["tv-change"], id !== "tv-entry" && !(id === "tv-msg" && changing));
    if (id === "tv-entry") {
      setTimeout(function () { try { els["tv-code"].focus(); } catch (e) {} }, 0);
    }
  }

  function message(text) {
    setText(els["tv-msg-text"], text);
    show(els["tv-change-room"], false);
    screen("tv-msg");
  }

  /* ---------- QR ---------- */

  /* Inline SVG, not canvas: the canvas QR came out blank on Android TV
     WebView 66 (Fire TV class). One <path> scales with CSS, so no
     devicePixelRatio or backing-size maths, and it draws in every browser
     back to Chrome 56. */
  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function") return;
    if (qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount();
    var quiet = 4;
    var total = count + quiet * 2;
    var d = "";
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
      }
    }
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    box.setAttribute("data-url", text);
    qrFor = text;
  }

  /* ---------- data helpers ---------- */

  function playerRows(players) {
    var rows = [];
    Object.keys(players || {}).forEach(function (pid) {
      var row = players[pid] || {};
      rows.push({
        pid: pid,
        name: cleanName(row.name),
        score: typeof row.score === "number" ? row.score : 0,
        joined: typeof row.joined === "number" ? row.joined : 0,
        av: typeof row.av === "number" && row.av >= 0 && row.av < AVATARS.length ? row.av : -1,
        off: !!(window.GnHost && window.GnHost.isGone(row, serverNow()))
      });
    });
    rows.sort(function (a, b) {
      return (b.score - a.score) || (a.joined - b.joined) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    return rows;
  }

  function buzzRows(trivia) {
    var rows = [];
    var buzzes = (trivia && trivia.buzzes) || {};
    Object.keys(buzzes).forEach(function (pid) {
      var row = buzzes[pid];
      if (!row || typeof row.at !== "number" || row.a !== trivia.attempt) return;
      rows.push({ pid: pid, name: cleanName(row.name), at: row.at });
    });
    rows.sort(function (a, b) { return (a.at - b.at) || (a.pid < b.pid ? -1 : 1); });
    return rows;
  }

  function wedgeCount(trivia, pid) {
    var mine = (trivia.wedges || {})[pid] || {};
    var n = 0;
    for (var i = 0; i < CATS.length; i++) if (mine[CATS[i].id] === true) n++;
    return n;
  }

  function wedgeHtml(rows, trivia, limit) {
    if (!rows.length) return '<li class="tv-empty">No players yet</li>';
    rows = rows.slice().sort(function (a, b) {
      return (wedgeCount(trivia, b.pid) - wedgeCount(trivia, a.pid)) || (a.joined - b.joined);
    });
    return rows.slice(0, limit).map(function (row) {
      var mine = (trivia.wedges || {})[row.pid] || {};
      var dots = CATS.map(function (c) {
        var on = mine[c.id] === true;
        return '<span class="tv-dot' + (on ? " is-on" : "") + '" style="border-color:' + c.color + (on ? ";background:" + c.color : "") + '"></span>';
      }).join("");
      return '<li class="tv-score tv-wscore' + (row.pid === trivia.turn ? " is-turn" : "") + (row.off ? " is-off" : "") + '"><span class="tv-who">' + esc(row.name) +
        '</span><span class="tv-dots">' + dots + "</span></li>";
    }).join("");
  }

  function rawAvatarColor(row) {
    if (row.av >= 0 && row.av < AVATARS.length) return AVATARS[row.av];
    var h = 0;
    var id = row.pid || row.name || "?";
    for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
    return AVATARS[h % AVATARS.length];
  }

  /* Same first letter (Tim, Tina, Tom) gets a longer mark, and a color
     already used by someone earlier in the room moves along the palette. */
  function avatarMark(row) {
    var rows = room && room.players ? playerRows(room.players) : [row];
    function parts(name) {
      return String(name || "?").replace(/^\s+|\s+$/g, "").split(/\s+/).filter(function (w) { return w; });
    }
    function count(fn) {
      var mine = fn(parts(row.name));
      var n = 0;
      for (var i = 0; i < rows.length; i++) if (fn(parts(rows[i].name)).toLowerCase() === mine.toLowerCase()) n++;
      return n;
    }
    var first = parts(row.name)[0] || "?";
    if (count(function (p) { return (p[0] || "?").charAt(0); }) <= 1) return first.charAt(0).toUpperCase();
    var last = parts(row.name);
    if (last.length > 1 && count(function (p) {
      return (p[0] || "?").charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : "");
    }) <= 1) return (first.charAt(0) + last[last.length - 1].charAt(0)).toUpperCase();
    var len;
    for (len = 2; len <= Math.min(3, first.length); len++) {
      if (count(function (p) { return (p[0] || "").slice(0, len); }) <= 1) {
        var s = first.slice(0, len);
        return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
      }
    }
    return first.slice(0, 3).charAt(0).toUpperCase() + first.slice(1, 3).toLowerCase();
  }

  function avatarColor(row) {
    var rows = room && room.players ? playerRows(room.players) : [row];
    var assigned = {};
    var i, j, color;
    for (i = 0; i < rows.length; i++) {
      var used = {};
      for (j = 0; j < i; j++) used[assigned[rows[j].pid]] = true;
      color = rawAvatarColor(rows[i]);
      if (used[color]) {
        for (j = 0; j < AVATARS.length; j++) if (!used[AVATARS[j]]) { color = AVATARS[j]; break; }
      }
      assigned[rows[i].pid] = color;
      if (rows[i].pid === row.pid) return color;
    }
    return rawAvatarColor(row);
  }

  /* Letter chips ("Tes") collide when names share a prefix. Trivia and
     Take 5 draw a face instead, and the full name sits beside it. */
  function drawnFaces() {
    return !!(room && (room.game === "trivia" || room.game === "take5tv") && window.GN_FACE);
  }
  function faceIndex(row) {
    var n = typeof row.av === "number" && row.av >= 0 ? row.av : 0;
    var id = String(row.pid || row.name || "");
    var i;
    for (i = 0; i < id.length; i++) n = (n * 33 + id.charCodeAt(i)) % 997;
    return Math.abs(n) % 8;
  }
  function avatarHtml(row, cls) {
    var extra = cls ? " " + cls : "";
    var color = avatarColor(row);
    if (drawnFaces()) {
      return '<span class="tv-av tv-av-face' + extra + '" style="background:' + color + '">' + window.GN_FACE(faceIndex(row)) + "</span>";
    }
    var mark = avatarMark(row);
    var long = mark.length > 1 ? " is-long" : "";
    return '<span class="tv-av' + long + extra + '" style="background:' + color + '">' + esc(mark) + "</span>";
  }

  var CROWN = '<svg class="tv-crown" viewBox="0 0 24 24" aria-label="Leader"><path d="M2 8.5l5.2 4L12 5l4.8 7.5L22 8.5 19.6 19H4.4z" fill="#ffc83d" stroke="#8a5a00" stroke-width="1"/></svg>';
  var GHOST = '<svg class="tv-ghost-ico" viewBox="0 0 24 24" aria-label="ghost"><path d="M6 11c0-4 2.8-7 6-7s6 3 6 7v8l-2-1.5L14 19l-2-1.5L10 19l-2-1.5L6 19z" fill="#f7f2ea" stroke="#1a1224" stroke-width="1.4"/><circle cx="10" cy="11" r="1.1" fill="#1a1224"/><circle cx="14" cy="11" r="1.1" fill="#1a1224"/></svg>';

  var countFrom = {};
  /* Count a bumped score up from its old total in ten quick steps. Only the
     text changes, so the list's saved HTML (and FLIP) are untouched. */
  function countUp(list) {
    var items = list.querySelectorAll(".tv-pts.is-up[data-to]");
    for (var i = 0; i < items.length; i++) {
      (function (node) {
        if (node.__counting) return;
        node.__counting = true;
        var from = Number(node.getAttribute("data-from")) || 0;
        var to = Number(node.getAttribute("data-to")) || 0;
        var step = 0;
        node.textContent = String(from);
        function tick() {
          step += 1;
          node.textContent = String(step >= 10 ? to : Math.round(from + (to - from) * step / 10));
          if (step < 10) setTimeout(tick, 55);
        }
        setTimeout(tick, 55);
      })(items[i]);
    }
  }

  function scoresHtml(rows, limit) {
    if (!rows.length) return '<li class="tv-empty">No players yet</li>';
    var top = rows[0].score;
    return rows.slice(0, limit).map(function (row, i) {
      var lead = row.score === top && top > 0;
      if (typeof lastScores[row.pid] === "number" && row.score > lastScores[row.pid]) { bumpAt[row.pid] = Date.now(); countFrom[row.pid] = lastScores[row.pid]; }
      var up = Date.now() - (bumpAt[row.pid] || 0) < 900;
      var trivia = (room && room.trivia) || {};
      var face = trivia.mix ? wedgeRingHtml(row, trivia) : avatarHtml(row);
      return '<li class="tv-score' + (lead ? " is-lead" : "") + (trivia.mix ? " has-ring" : "") + (row.off ? " is-off" : "") + '" data-pid="' + esc(row.pid) + '"><span class="tv-rank">' + (i + 1) + "</span>" +
        face + '<span class="tv-who">' + esc(row.name) + (lead ? CROWN : "") + ((trivia.ghost || {})[row.pid] ? " " + GHOST : "") + '</span><span class="tv-pts' + (up ? " is-up" : "") + '"' + (up && typeof countFrom[row.pid] === "number" ? ' data-from="' + countFrom[row.pid] + '" data-to="' + row.score + '"' : "") + ">" + row.score + "</span></li>";
    }).join("");
  }

  /* Category mix: categories in play, in the TRIVIA_CATEGORIES order. */
  function catsInPlay(trivia) {
    var cats = trivia.cats || {};
    return CATS.filter(function (c) { return cats[c.id] === true; });
  }

  /* Wedge ring: one arc per category in play around the avatar, lit once
     that player has earned it. Plain SVG stroke dashes (fine on Tizen). */
  function wedgeRingHtml(row, trivia) {
    var cats = catsInPlay(trivia);
    var mine = (trivia.wedges || {})[row.pid] || {};
    var r = 17;
    var c = 2 * Math.PI * r;
    var k = cats.length || 1;
    var gap = k > 1 ? 2.2 : 0;
    var seg = c / k - gap;
    var arcs = cats.map(function (cat, i) {
      var on = mine[cat.id] === true;
      var fresh = on && Date.now() - (wedgeAt[row.pid + ":" + cat.id] || 0) < 1600;
      var off = c / 4 - i * (c / k) - gap / 2;
      return '<circle class="tv-arc' + (on ? " is-on" : "") + (fresh ? " is-new" : "") + '" cx="20" cy="20" r="' + r + '" stroke="' + cat.color +
        '" stroke-dasharray="' + seg.toFixed(2) + " " + (c - seg).toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '"></circle>';
    }).join("");
    var have = cats.filter(function (cat) { return mine[cat.id] === true; }).map(function (cat) { return cat.name; });
    return '<span class="tv-ringwrap" aria-label="' + esc(have.length ? "Wedges: " + have.join(", ") : "No wedges yet") + '">' +
      '<svg class="tv-wring" viewBox="0 0 40 40" aria-hidden="true">' + arcs + "</svg>" + avatarHtml(row, "tv-av-ring") + "</span>";
  }

  /* Remember when each wedge first appeared so the ring can pop it, and
     note who earned one on this question for the reveal line. */
  function trackWedges(trivia, players) {
    var now = trivia.wedges || {};
    if (lastWedges) {
      for (var i = 0; i < players.length; i++) {
        var pid = players[i].pid;
        var had = lastWedges[pid] || {};
        var mine = now[pid] || {};
        for (var j = 0; j < CATS.length; j++) {
          var id = CATS[j].id;
          if (mine[id] === true && had[id] !== true) {
            wedgeAt[pid + ":" + id] = Date.now();
          }
        }
      }
    }
    lastWedges = JSON.parse(JSON.stringify(now));
    /* The reveal line lists every wedge won on this question, measured
       against the wedges held while it was being asked. */
    if (trivia.stage !== "reveal") {
      wedgeBase = { n: trivia.n, w: lastWedges };
      return;
    }
    if (wedgeBase.n !== trivia.n) return;
    var won = [];
    for (var a = 0; a < players.length; a++) {
      var before = wedgeBase.w[players[a].pid] || {};
      var after = now[players[a].pid] || {};
      for (var b = 0; b < CATS.length; b++) {
        if (after[CATS[b].id] === true && before[CATS[b].id] !== true) won.push(players[a].name + " won " + CATS[b].name);
      }
    }
    wedgeNote = { n: trivia.n, text: won.join("  \u00b7  ") };
  }

  /* Re-sort with animation (FLIP): remember where each row was, swap the
     markup, then slide rows from their old spot to the new one. */
  function flipHtml(list, html) {
    if (list.getAttribute("data-html") === html) return;
    var before = {};
    var items = list.querySelectorAll("[data-pid]");
    for (var i = 0; i < items.length; i++) before[items[i].getAttribute("data-pid")] = items[i].getBoundingClientRect().top;
    list.innerHTML = html;
    list.setAttribute("data-html", html);
    var moved = [];
    items = list.querySelectorAll("[data-pid]");
    for (var j = 0; j < items.length; j++) {
      var el = items[j];
      var old = before[el.getAttribute("data-pid")];
      if (typeof old !== "number") continue;
      var dy = old - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      el.style.webkitTransition = "none";
      el.style.transition = "none";
      el.style.webkitTransform = "translateY(" + dy + "px)";
      el.style.transform = "translateY(" + dy + "px)";
      moved.push(el);
    }
    if (!moved.length) return;
    void list.offsetHeight;
    for (var k = 0; k < moved.length; k++) {
      moved[k].style.webkitTransition = "";
      moved[k].style.transition = "";
      moved[k].style.webkitTransform = "";
      moved[k].style.transform = "";
      moved[k].className += " is-moving";
    }
  }

  function rememberScores(rows) {
    lastScores = {};
    for (var i = 0; i < rows.length; i++) lastScores[rows[i].pid] = rows[i].score;
  }

  function orderHtml(rows, attempt) {
    return rows.slice(0, 5).map(function (row, i) {
      /* Keep the light-up class for the length of its animation so a quick
         re-render (the host closing buzzers) doesn't cut it off. */
      var key = attempt + ":" + row.pid;
      if (!seenBuzz[key]) seenBuzz[key] = Date.now();
      var fresh = Date.now() - seenBuzz[key] < 900;
      var player = room && room.players && room.players[row.pid];
      var av = { pid: row.pid, name: row.name, av: player && typeof player.av === "number" && player.av >= 0 && player.av < AVATARS.length ? player.av : -1 };
      return '<li class="tv-order-row' + (i === 0 ? " is-first" : "") + (fresh ? " is-new" : "") + '"><span class="tv-order-place">' + (i + 1) +
        "</span>" + avatarHtml(av, "tv-av-order") + '<span class="tv-order-name">' + esc(row.name) + "</span>" +
        (i ? '<span class="tv-order-gap">+' + Math.max(0, Math.round(row.at - rows[0].at)) + " ms</span>" : "") + "</li>";
    }).join("");
  }

  /* Restart a CSS animation by toggling its class. */
  function replay(el, cls) {
    el.className = el.className.replace(new RegExp("\\s*" + cls, "g"), "");
    void el.offsetWidth;
    el.className += " " + cls;
  }

  function podiumHtml(rows, scoreOf) {
    var top = rows.slice(0, 3);
    var order = top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top;
    return order.map(function (row) {
      var place = top.indexOf(row) + 1;
      return '<li class="tv-step tv-step-' + place + '">' + avatarHtml(row, "tv-av-big") +
        '<span class="tv-step-name">' + esc(row.name) + (place === 1 ? CROWN : "") + "</span>" +
        '<span class="tv-step-block"><span class="tv-step-place">' + place + '</span><span class="tv-step-pts">' + scoreOf(row) + "</span></span></li>";
    }).join("");
  }

  function confetti(on) {
    var box = els["tv-confetti"];
    if (on === confettiOn) return;
    confettiOn = on;
    if (!on) {
      box.innerHTML = "";
      return;
    }
    var colors = ["#ff8a5b", "#ffd43b", "#69db7c", "#4dabf7", "#9775fa", "#f783ac", "#ffffff"];
    var html = "";
    for (var i = 0; i < 70; i++) {
      html += '<i style="left:' + (Math.random() * 100).toFixed(1) + "%;background:" + colors[i % colors.length] +
        ";-webkit-animation-delay:" + (Math.random() * 3).toFixed(2) + "s;animation-delay:" + (Math.random() * 3).toFixed(2) +
        "s;-webkit-animation-duration:" + (3 + Math.random() * 3).toFixed(2) + "s;animation-duration:" + (3 + Math.random() * 3).toFixed(2) + 's"></i>';
    }
    box.innerHTML = html;
  }

  /* ---------- reactions ---------- */
  var lastRoomSig = "";
  function roomSigNoReact(d) {
    var had = d.hasOwnProperty("reactions"), keep = d.reactions, out;
    if (had) delete d.reactions;
    try { out = JSON.stringify(d); } catch (e) { out = String(Date.now()) + Math.random(); }
    if (had) d.reactions = keep;
    return out;
  }

  function reactionInfo(id) {
    for (var i = 0; i < REACTIONS.length; i++) if (REACTIONS[i].id === id) return REACTIONS[i];
    return null;
  }

  function floatReaction(snap) {
    var value = snap.val();
    if (!value || typeof value.at !== "number") return;
    var key = snap.key + ":" + value.at;
    if (reactSeen[key] || value.at < reactSince) return;
    reactSeen[key] = true;
    var info = reactionInfo(value.e);
    if (!info) return;
    var layer = els["tv-react-layer"];
    if (layer.childNodes.length >= 14) return;
    var who = room && room.players && room.players[snap.key];
    if (!who) return;
    /* Keep bursts on the left or right edge, never over the board. */
    reactLane = (reactLane + 1) % 4;
    var el = document.createElement("div");
    el.className = "tv-react";
    if (reactLane < 2) el.style.left = (1.2 + reactLane * 3.4) + "%";
    else el.style.left = (90.2 + (reactLane - 2) * 3.4) + "%";
    var icon = window.TRIVIA_REACTION_SVG ? window.TRIVIA_REACTION_SVG(info.id) : "";
    el.innerHTML = '<span class="tv-react-emoji">' + icon + '</span><span class="tv-react-name">' + esc(cleanName(who && who.name)) + "</span>";
    layer.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3600);
  }

  function watchReactions(ref) {
    if (reactRef) reactRef.off();
    reactSince = serverNow() - 1500;
    reactRef = ref.child("reactions");
    reactRef.on("child_added", floatReaction);
    reactRef.on("child_changed", floatReaction);
  }

  function clockParts(timer) {
    if (!timer || (timer.status !== "run" && timer.status !== "pause")) return null;
    var left = timer.status === "run" ? timer.endsAt - serverNow() : timer.remainMs;
    if (typeof left !== "number" || isNaN(left)) return null;
    return { left: Math.max(0, left), running: timer.status === "run" };
  }

  function formatClock(ms) {
    var sec = Math.ceil(ms / 1000);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  /* If the host's phone sleeps, the TV calls time so buzzing stops. The host
     tidies up (pauses the clock, moves on) when it wakes. */
  var tvxKey = "";
  var tvxTries = 0;
  var tvxAt = 0;
  function tvTimesUp(trivia, parts) {
    var t = trivia.timer;
    if (!room || room.game !== "trivia" || !uid || room.tvId !== uid || room.hostId === uid) return;
    if (window.GnLife && window.GnLife.frozen()) return;
    if (!parts.running || trivia.open !== true || typeof t.endsAt !== "number") return;
    if (serverNow() < t.endsAt + 1200) return;
    var key = trivia.n + ":" + t.endsAt;
    if (tvxKey !== key) {
      tvxKey = key;
      tvxTries = 0;
      tvxAt = 0;
    }
    var at = Date.now();
    if (tvxTries >= 5 || at - tvxAt < 2000) return;
    tvxTries += 1;
    tvxAt = at;
    roomRef.child("trivia").update({ open: false, tvx: t.endsAt }).catch(function () {});
  }

  function paintClock() {
    if (room && room.game === "trivia") noteMonty();
    if (window.BlockbusterTV && window.BlockbusterTV.tick) window.BlockbusterTV.tick();
    if (window.Take5TV && window.Take5TV.tick) window.Take5TV.tick();
    var trivia = room && room.trivia;
    var el = els["tv-clock"];
    var parts = trivia && (trivia.stage === "question" || (trivia.bluff && (trivia.stage === "fwrite" || trivia.stage === "fvote"))) ? clockParts(trivia.timer) : null;
    if (!parts) {
      show(el, false);
      return;
    }
    show(el, true);
    tvTimesUp(trivia, parts);
    var text = parts.left <= 0 ? "Time" : String(Math.ceil(parts.left / 1000));
    setText(els["tv-clock-num"], text);
    var len = trivia.timer.len || parts.left || 1;
    var frac = Math.max(0, Math.min(1, parts.left / len));
    els["tv-ring-fg"].setAttribute("stroke-dasharray", RING.toFixed(1));
    els["tv-ring-fg"].setAttribute("stroke-dashoffset", (RING * (1 - frac)).toFixed(1));
    el.className = "tv-clock" + (parts.left <= 5000 ? " is-urgent" : "") + (parts.running ? "" : " is-paused");
  }

  function startClock() {
    if (clockTimer) return;
    clockTimer = setInterval(function () {
      paintClock();
      if (typeof tvSfx === "function") tvSfx();
    }, 200);
  }

  /* ---------- render ---------- */

  /* ---------- Answer on phone + Final wager ---------- */

  var CHOICE_LETTERS = ["A", "B", "C", "D"];
  var lockSeen = {};

  /* Avatars for every player, lit once they've locked in. Nothing about
     what they picked is shown until the reveal. */
  function lockedHtml(players, locked, key) {
    return players.map(function (row) {
      var on = !!(locked && locked[row.pid]);
      var k = key + ":" + row.pid;
      if (on && !lockSeen[k]) lockSeen[k] = Date.now();
      var fresh = on && Date.now() - lockSeen[k] < 900;
      return '<li class="tv-lock' + (on ? " is-locked" : "") + (fresh ? " is-new" : "") + '">' + avatarHtml(row, "tv-av-lock") +
        '<span class="tv-lock-name">' + esc(row.name) + "</span></li>";
    }).join("");
  }

  function countLocked(players, locked) {
    var n = 0;
    for (var i = 0; i < players.length; i++) if (locked && locked[players[i].pid]) n++;
    return n;
  }

  function paintHtml(el, html) {
    if (el.getAttribute("data-html") === html) return;
    el.innerHTML = html;
    el.setAttribute("data-html", html);
  }

  var CHOICE_SHAPES = "\u25B2\u25C6\u25CF\u25A0";
  function choicesHtml(trivia, stage, players) {
    var list = trivia.choices || {};
    var reveal = stage === "reveal" && typeof trivia.ci === "number";
    var results = trivia.results || {};
    var html = "";
    for (var i = 0; i < 4; i++) {
      var text = list[i] || list[String(i)];
      if (typeof text !== "string") continue;
      var cls = "tv-choice k-c" + i;
      var who = "";
      if (reveal) {
        cls += i === trivia.ci ? " is-right" : " is-wrong";
        for (var j = 0; j < players.length; j++) {
          var r = results[players[j].pid];
          if (r && r.p === i) who += avatarHtml(players[j], "tv-av-pick");
        }
      }
      html += '<li class="' + cls + '"><span class="tv-choice-letter">' + CHOICE_SHAPES.charAt(i) + '</span><span class="tv-choice-text">' + esc(text) + "</span>" +
        (who ? '<span class="tv-choice-who is-badge">' + who + "</span>" : "") + "</li>";
    }
    return html;
  }

  var TIERS = ["", "Easy", "Medium", "Hard"];
  function diffTag(trivia) { return trivia.d === 1 || trivia.d === 2 || trivia.d === 3 ? "  \u00b7  " + TIERS[trivia.d] : ""; }
  /* The Screw: "Sam screwed Alex!" while it's live. */
  function screwLine(trivia, players) {
    var s = trivia.screw || {};
    var out = "";
    for (var by in s) {
      if (!s.hasOwnProperty(by) || !s[by] || s[by].n !== trivia.n) continue;
      var a = "Someone";
      var b = "someone";
      for (var i = 0; i < players.length; i++) {
        if (players[i].pid === by) a = players[i].name;
        if (players[i].pid === s[by].t) b = players[i].name;
      }
      out = "\ud83d\udca5 " + a + " screwed " + b + "!";
    }
    return out;
  }
  function partyName(trivia) { return trivia.bluff ? "Bluff round" : partyTitle(trivia.mode); }

  function signed(n) { return (n > 0 ? "+" : n < 0 ? "\u2212" : "+") + Math.abs(n); }

  function resultsHtml(trivia, players) {
    var results = trivia.results || {};
    var rows = players.filter(function (row) { return results[row.pid]; });
    rows.sort(function (a, b) { return (results[b.pid].pts - results[a.pid].pts) || (a.joined - b.joined); });
    return rows.map(function (row) {
      var r = results[row.pid];
      var total = (r.pts || 0) + (r.k || 0) + (r.b || 0);
      var tags = "";
      if (r.s >= 2) tags += '<span class="tv-lock-tag is-streak">\ud83d\udd25' + r.s + "</span>";
      if (typeof r.k === "number" && r.k) tags += '<span class="tv-lock-tag">\ud83d\udca5' + signed(r.k) + "</span>";
      if (r.g) tags += '<span class="tv-lock-tag">' + GHOST + "</span>";
      if (r.b) tags += '<span class="tv-lock-tag">survived</span>';
      return '<li class="tv-lock is-locked' + (r.ok ? " is-right" : " is-miss") + '">' + avatarHtml(row, "tv-av-lock") +
        '<span class="tv-lock-name">' + esc(row.name) + '</span><span class="tv-lock-pts">' + (r.ok || total ? signed(total) : "0") + "</span>" + tags + "</li>";
    }).join("");
  }

  /* ---------- Party modes: Most likely to (vote) and Fib Hunt (fib) ---------- */
  var OPT_LETTERS = "ABCDEFGHIJKL";
  function isParty(mode) { return mode === "vote" || mode === "fib"; }

  /* Lobby: each category with the room's picks so far (avatars of who picked). */
  function cvoteHtml(trivia, players) {
    var votes = trivia.cvote || {};
    var rows = CATS.map(function (c) {
      var who = players.filter(function (row) { return votes[row.pid] && votes[row.pid][c.id] === true; });
      return { c: c, who: who };
    });
    return rows.map(function (r) {
      return '<li class="tv-cv' + (r.who.length ? " is-picked" : "") + '" style="border-color:' + r.c.color + (r.who.length ? ";background:" + r.c.color + ";color:" + r.c.ink : "") + '">' +
        '<span class="tv-cv-name">' + esc(r.c.name) + "</span>" +
        (r.who.length ? '<span class="tv-cv-n">' + r.who.length + "</span>" : "") + "</li>";
    }).join("");
  }
  function partyTitle(mode) { return mode === "fib" ? "Fib Hunt" : "Most Likely To"; }
  function standaloneFib(trivia) { return !!(trivia && trivia.mode === "fib" && !trivia.bluff); }

  function namesLine(list, none) {
    if (!list.length) return none;
    return list.length > 2 ? list.length + " players" : list.join(" & ");
  }

  /* Vote tally: one bar per player who got votes, voters' avatars beside it. */
  function tallyHtml(trivia, players) {
    var tally = trivia.tally || {};
    var results = trivia.results || {};
    var rows = players.filter(function (row) { return tally[row.pid] > 0; });
    rows.sort(function (a, b) { return (tally[b.pid] - tally[a.pid]) || (a.joined - b.joined); });
    var top = rows.length ? tally[rows[0].pid] : 0;
    return rows.slice(0, 6).map(function (row, i) {
      var votes = tally[row.pid];
      var who = "";
      for (var j = 0; j < players.length; j++) {
        var r = results[players[j].pid];
        if (r && r.p === row.pid) who += avatarHtml(players[j], "tv-av-pick");
      }
      var pct = Math.max(10, Math.round(100 * votes / top));
      var delay = (0.15 * i).toFixed(2) + "s";
      return '<li class="tv-tally-row' + (votes === top ? " is-top" : "") + '">' +
        '<span class="tv-tally-cell tv-tally-av">' + avatarHtml(row, "tv-av-lock") + "</span>" +
        '<span class="tv-tally-cell tv-tally-name">' + esc(row.name) + (votes === top ? " " + CROWN : "") + "</span>" +
        '<span class="tv-tally-cell tv-tally-track"><span class="tv-tally-bar" style="width:' + pct + "%;-webkit-animation-delay:" + delay + ";animation-delay:" + delay + '"></span></span>' +
        '<span class="tv-tally-cell tv-tally-num">' + votes + "</span>" +
        '<span class="tv-tally-cell tv-tally-who">' + who + "</span></li>";
    }).join("");
  }

  /* Fib Hunt choices: every fake plus the truth. At the reveal, the truth
     lights up and each fake shows whose it was and who fell for it. */
  function optsHtml(trivia, stage, players) {
    var opts = trivia.opts || {};
    var reveal = stage === "freveal" && typeof trivia.ri === "number";
    var results = trivia.results || {};
    var fauth = trivia.fauth || {};
    var html = "";
    for (var i = 0; i < 12; i++) {
      var text = opts[i];
      if (typeof text !== "string") continue;
      var cls = "tv-choice";
      var who = "";
      var by = "";
      if (reveal) {
        cls += i === trivia.ri ? " is-right" : " is-wrong";
        var faces = [];
        for (var j = 0; j < players.length; j++) {
          var r = results[players[j].pid];
          if (r && r.p === i) faces.push(players[j]);
        }
        /* A crowd of pickers: a few round faces, then +N for the rest. */
        var faceCap = faces.length > 3 ? 2 : faces.length;
        for (var fj = 0; fj < faceCap; fj++) who += avatarHtml(faces[fj], "tv-av-pick");
        if (faces.length > faceCap) who += '<span class="tv-choice-more">+' + (faces.length - faceCap) + "</span>";
        if (i === trivia.ri) {
          by = "The truth";
        } else {
          var names = [];
          for (var k = 0; k < players.length; k++) if (fauth[i] && fauth[i][players[k].pid]) names.push(players[k].name);
          by = names.length ? names.join(" & ") + "\u2019s fake" : "House fake";
          if (who) cls += " has-fooled";
        }
      }
      html += '<li class="' + cls + '"><span class="tv-choice-letter">' + OPT_LETTERS.charAt(i) + '</span><span class="tv-choice-text">' + esc(text) + "</span>" +
        (by ? '<span class="tv-choice-by"><span class="tv-choice-by-text">' + esc(by) + "</span>" + (who ? '<span class="tv-choice-who">' + who + "</span>" : "") + "</span>" : "") + "</li>";
    }
    return html;
  }

  function countOpts(trivia) {
    var n = 0;
    var opts = trivia.opts || {};
    for (var i = 0; i < 12; i++) if (typeof opts[i] === "string") n++;
    return n;
  }

  function renderParty(trivia, stage, players) {
    show(els["tv-wheel"], false);
    show(els["tv-answer"], false);
    show(els["tv-order"], false);
    show(els["tv-buzz-rest"], false);
    show(els["tv-paused"], false);
    paintHtml(els["tv-order"], "");
    var n = typeof trivia.n === "number" ? trivia.n : 0;
    var total = typeof trivia.total === "number" ? trivia.total : 0;
    var how = stage === "vote" ? "Voting" : stage === "fwrite" ? "Writing fakes" : stage === "fvote" ? "Spot the truth" : stage === "vreveal" ? "The votes are in" : "The reveal";
    setText(els["tv-meta"], partyName(trivia) + "  \u00b7  " + (trivia.bluff ? "" : (n + 1) + (total ? " of " + total : "") + "  \u00b7  ") + how);
    flipHtml(els["tv-scores"], scoresHtml(players, 8));
    countUp(els["tv-scores"]);
    rememberScores(players);

    var fib = trivia.mode === "fib";
    var hasOpts = fib && (stage === "fvote" || stage === "freveal") && !!trivia.opts;
    var many = hasOpts && countOpts(trivia) > 4;
    var q = els["tv-question"];
    var text = String(trivia.q || "");
    setText(q, text);
    q.className = "tv-question" + (text.length > 160 ? " is-long" : text.length > 90 ? " is-mid" : "") + (hasOpts ? " has-choices" : "") +
      (many ? " has-many" : "") + (stage === "vreveal" ? " has-tally" : "") + (fib ? " is-fib" : " is-prompt");

    var list = els["tv-choices"];
    show(list, hasOpts);
    if (hasOpts) {
      paintHtml(list, optsHtml(trivia, stage, players));
      list.className = list.className.replace(/\s*is-many/g, "") + (many ? " is-many" : "");
      if (stage === "freveal" && answerShown !== "f" + n) {
        answerShown = "f" + n;
        replay(list, "is-revealing");
      }
    } else {
      paintHtml(list, "");
      list.className = "tv-choices";
    }

    var tl = els["tv-tally"];
    show(tl, stage === "vreveal");
    if (stage === "vreveal") {
      paintHtml(tl, tallyHtml(trivia, players));
      if (answerShown !== "v" + n) {
        answerShown = "v" + n;
        replay(tl, "is-revealing");
      }
    } else {
      paintHtml(tl, "");
    }

    var kicker = "";
    var name = "";
    var lockList = els["tv-locked"];
    var res = trivia.results || {};
    if (stage === "vreveal") {
      var tally = trivia.tally || {};
      var top = 0;
      for (var t = 0; t < players.length; t++) if ((tally[players[t].pid] || 0) > top) top = tally[players[t].pid];
      var tops = players.filter(function (row) { return top > 0 && tally[row.pid] === top; }).map(function (row) { return row.name; });
      kicker = tops.length > 1 ? "It's a tie" : "Most likely";
      name = namesLine(tops, "No votes");
      paintHtml(lockList, resultsHtml(trivia, players));
    } else if (stage === "freveal") {
      var found = players.filter(function (row) { return res[row.pid] && res[row.pid].ok; }).map(function (row) { return row.name; });
      kicker = "Found the truth";
      name = namesLine(found, "Nobody found it");
      paintHtml(lockList, resultsHtml(trivia, players));
    } else {
      var flags = stage === "vote" ? trivia.voted : stage === "fwrite" ? trivia.fdone : trivia.fvoted;
      var done = countLocked(players, flags);
      kicker = !trivia.open ? (stage === "fwrite" ? "Fakes are in" : "Votes are in") : stage === "vote" ? "Voting" : stage === "fwrite" ? "Writing fakes" : "Spot the truth";
      name = done + " of " + players.length + (stage === "fwrite" ? " fakes in" : " voted");
      paintHtml(lockList, lockedHtml(players, flags, stage + trivia.attempt));
    }
    show(lockList, true);
    lockList.className = lockList.className.replace(/\s*has-crowd/g, "") + (players.length > 4 ? " has-crowd" : "");
    /* Lots on screen (many fakes, a long tally): fold the big line into the kicker. */
    var compact = hasOpts || (stage === "vreveal" && countTally(trivia) > 3);
    setText(els["tv-buzz-kicker"], compact ? kicker + "  \u00b7  " + name : kicker);
    setText(els["tv-buzz-name"], compact ? "" : name);
    show(els["tv-buzz-name"], !compact);
    setText(els["tv-buzz-rest"], "");
    els["tv-buzz-name"].className = "tv-buzz-name tv-lock-count";
    paintClock();
  }

  function countTally(trivia) {
    var n = 0;
    var tally = trivia.tally || {};
    for (var k in tally) if (tally.hasOwnProperty(k) && tally[k] > 0) n++;
    return n;
  }

  function couchNames(on) {
    var cls = document.body.className.replace(/\s*is-couch\b/g, "");
    document.body.className = on ? (cls + " is-couch") : cls;
  }
  /* Fastest buzz (or the host's fastest answer) and the final places. */
  function noteTriviaNight(trivia, stage, players) {
    var qAt, buzzes, pid, row, ms, nm, extra, places, i, key;
    if (!window.GNNight || !room || room.game !== "trivia") return;
    qAt = trivia.qAt;
    buzzes = trivia.buzzes || {};
    if (qAt) {
      for (pid in buzzes) if (Object.prototype.hasOwnProperty.call(buzzes, pid)) {
        row = buzzes[pid];
        if (!row || typeof row.at !== "number") continue;
        ms = row.at - qAt;
        if (ms < 40 || ms > 60000) continue;
        nm = row.name || (room.players && room.players[pid] && room.players[pid].name) || "";
        window.GNNight.noteMoment("trivia", { kind: "buzz", name: nm, ms: ms });
      }
    }
    extra = room.night || {};
    if (extra.buzzName && typeof extra.buzzMs === "number") {
      window.GNNight.noteMoment("trivia", { kind: "answer", name: extra.buzzName, ms: extra.buzzMs });
    }
    if (stage !== "over") return;
    places = [];
    for (i = 0; i < players.length; i++) if (players[i].name) places.push({ name: players[i].name, score: players[i].score });
    key = "trivia:" + code + ":" + (trivia.attempt || 0) + ":" + (trivia.total || places.length);
    if (window.GNNight.finish({ game: "trivia", title: standaloneFib(trivia) ? "Fib Hunt" : "Trivia Night", key: key, places: places }) && db) window.GNNight.publish(db, code);
  }

  function render() {
    if (!room) return;
    noteMonty();
    couchNames(room.game === "trivia" || room.game === "take5tv");
    if (window.BlockbusterTV && window.BlockbusterTV.paintShell) {
      window.BlockbusterTV.paintShell({ room: room, els: els, setText: setText, show: show });
    }
    if (window.Take5TV && window.Take5TV.paintShell) window.Take5TV.paintShell({ room: room, els: els });
    if (window.WordsTV) window.WordsTV.paintShell({ room: room, els: els, setText: setText, show: show });
    if (room.game === "words" && window.WordsTV) {
      window.WordsTV.render({
        room: room, code: code, els: els, serverNow: serverNow, joinUrl: joinUrl,
        drawQr: drawQr, playerRows: playerRows, avatarHtml: avatarHtml, esc: esc,
        setText: setText, show: show, screen: screen, confetti: confetti,
        startAsked: startAsked
      });
      return;
    }
    if (room.game === "blockbuster" && window.BlockbusterTV && window.BlockbusterTV.render) {
      window.BlockbusterTV.render({
        room: room, code: code, els: els, serverNow: serverNow, joinUrl: joinUrl,
        drawQr: drawQr, playerRows: playerRows, avatarHtml: avatarHtml, esc: esc,
        setText: setText, show: show, screen: screen, confetti: confetti,
        startAsked: startAsked
      });
      return;
    }
    if (room.game === "take5tv" && window.Take5TV && window.Take5TV.render) {
      window.Take5TV.render({
        room: room, code: code, els: els, serverNow: serverNow, joinUrl: joinUrl,
        drawQr: drawQr, playerRows: playerRows, avatarHtml: avatarHtml, esc: esc,
        setText: setText, show: show, screen: screen, confetti: confetti,
        podiumHtml: podiumHtml, startAsked: startAsked
      });
      return;
    }
    var trivia = room.trivia || {};
    var stage = trivia.stage || "lobby";
    var players = playerRows(room.players);
    if (stage === "lobby" && window.GnPlayers) {
      players = players.filter(function (row) {
        var seat = room.players && room.players[row.pid];
        return !seat || window.GnPlayers.listed(seat, serverNow());
      });
    }
    noteTriviaNight(trivia, stage, players);
    var puInfo = trivia.mode === "pursuit" ? trivia.pursuit || {} : {};
    /* Classic Six renames and recolours the categories for a Pursuit game. */
    if (window.TRIVIA_USE_SET) window.TRIVIA_USE_SET(puInfo.cset === "six" || trivia.six === true ? "six" : "");
    var puTeams = window.PursuitBoard && [2, 3, 4].indexOf(puInfo.teams) !== -1 ? window.PursuitBoard.TEAMS.slice(0, puInfo.teams) : [];
    show(els["tv-over-note"], false);
    setText(els["tv-room"], "Room " + code);
    if (els["tv-brand-game"] && room) {
      var titles = { trivia: "Trivia Night", blockbuster: "Blockbuster", take5tv: "Take 5", words: "Secret Words" };
      var brand = titles[room.game] || "";
      if (room.game === "trivia" && standaloneFib(trivia)) brand = "Fib Hunt";
      else if (room.game === "trivia" && trivia.mode === "pursuit") brand = "Pursuit";
      else if (room.game === "trivia" && trivia.mode === "vote") brand = "Most Likely To";
      else if (room.game === "trivia" && trivia.mode === "answer") brand = "Quiz";
      setText(els["tv-brand-game"], brand);
      try { document.title = (brand || "Game Night") + " · Game Night"; } catch (eTitle) {}
    }
    setText(els["tv-join-small"], "Join with code " + code);
    if (stage !== "over") confetti(false);
    if (stage !== "question" && stage !== "reveal" && stage !== "vreveal" && stage !== "freveal") answerShown = "";

    if (stage === "lobby") {
      screen("tv-lobby");
      setText(els["tv-code-big"], code);
      var url = joinUrl(code);
      setText(els["tv-link"], "Scan to join");
      drawQr(url);
      setText(els["tv-count"], players.length ? players.length + (players.length === 1 ? " player in" : " players in") : "Waiting for players");
      els["tv-chips"].innerHTML = players.map(function (row) {
        var host = row.pid === room.hostId;
        var pick = room.players[row.pid] && room.players[row.pid].team;
        var tm = null;
        for (var ti = 0; ti < puTeams.length; ti++) if (puTeams[ti].key === pick) tm = puTeams[ti];
        return '<li class="tv-chip' + (host ? " is-host" : "") + (row.off ? " is-off" : "") + (tm ? " has-team" : "") + '"' + (tm ? ' style="border-color:' + tm.color + '"' : "") + ">" + avatarHtml(row, "tv-av-chip") + esc(row.name) + (tm ? ' <span class="tv-host-tag" style="color:' + tm.color + '">' + esc(tm.short) + "</span>" : "") + (host ? ' <span class="tv-host-tag">host</span>' : "") + "</li>";
      }).join("");
      var diffName = { easy: "Easy", mixed: "Standard", standard: "Standard", hard: "Hard" }[trivia.diff] || "";
      var finName = { ghost: "Ghost final", double: "Double final", wager: "Final wager" }[trivia.finale] || (trivia.wager ? "Final wager" : "");
      /* Lobby line: the game and pack in plain words, e.g. "Movie Night quiz · Easy". */
      var quizName = trivia.pack && trivia.pack !== "Quiz" && trivia.pack !== "TV Trivia" && trivia.pack !== "Trivia Night" ? trivia.pack + " quiz" : "Quiz";
      var modeName = isParty(trivia.mode) ? partyTitle(trivia.mode) : trivia.mode === "wedges" ? "Wheel" + (diffName ? " \u00b7 " + diffName : "") : trivia.mode === "pursuit" ? (trivia.pack || "Pursuit") + (diffName ? " \u00b7 " + diffName : "") : quizName + (diffName ? " \u00b7 " + diffName : "") + (finName ? " \u00b7 " + finName : "");
      var mixing = !!trivia.mix && trivia.mode !== "wedges" && !isParty(trivia.mode);
      setText(els["tv-pack"], modeName ? modeName + (mixing ? "  \u00b7  pick your categories on your phone" : puTeams.length ? "  \u00b7  pick a team on your phone" : "") : "");
      paintHtml(els["tv-cvote"], mixing ? cvoteHtml(trivia, players) : "");
      show(els["tv-cvote"], mixing);
      var lobbyEl = els["tv-lobby"];
      var lobbyCls = "tv-panel tv-lobby" + (mixing ? " has-cvote" : "");
      if (lobbyEl.className !== lobbyCls) lobbyEl.className = lobbyCls;
      paintStart(players, els["tv-start"], els["tv-start-note"]);
      paintGamePick();
      return;
    }

    if (stage === "over" && trivia.mode === "pursuit") {
      screen("tv-over");
      var puChamp = null;
      var puRows = players;
      if (puTeams.length && window.PursuitBoard) {
        puRows = window.PursuitBoard.units(players, puInfo.teams, puInfo.team || {}).map(function (u, ui) {
          return { pid: u.id, name: u.team.name, av: u.team.av, joined: ui, score: 0, off: u.off };
        });
      }
      for (var pc = 0; pc < puRows.length; pc++) if (puRows[pc].pid === (puTeams.length ? puInfo.wteam : trivia.wwin)) puChamp = puRows[pc];
      setText(els["tv-winner"], puChamp ? puChamp.name + " wins the Pursuit!" : "Thanks for playing");
      els["tv-winner"].className = "tv-winner" + (puChamp && (puChamp.name.length > 9 || puTeams.length) ? " is-long" : "");
      var puBest = puInfo.best && typeof puInfo.best.n === "number" && puInfo.best.n >= 2 ? puInfo.best : null;
      if (puBest) {
        var bestName = "Someone";
        for (var pb = 0; pb < puRows.length; pb++) if (puRows[pb].pid === puBest.u) bestName = puRows[pb].name;
        setText(els["tv-over-note"], "Longest streak: " + bestName + ", " + puBest.n + " in a row");
        show(els["tv-over-note"], true);
      }
      var byPie = puRows.slice().sort(function (a, b) {
        return ((b === puChamp) - (a === puChamp)) || (wedgeCount(trivia, b.pid) - wedgeCount(trivia, a.pid)) || (a.joined - b.joined);
      });
      els["tv-podium"].innerHTML = podiumHtml(byPie, function (row) { return wedgeCount(trivia, row.pid) + (wedgeCount(trivia, row.pid) === 1 ? " wedge" : " wedges"); });
      els["tv-final"].innerHTML = wedgeHtml(byPie.slice(3), trivia, 7);
      show(els["tv-final"], byPie.length > 3);
      confetti(!!puChamp);
      paintStart(players, els["tv-again"], null);
      return;
    }

    if (trivia.mode === "pursuit" && window.PursuitTV && stage !== "lobby") {
      window.PursuitTV.render({
        room: room, screen: screen, playerRows: playerRows, avatarHtml: avatarHtml,
        avatarColor: avatarColor, esc: esc, serverNow: serverNow
      });
      return;
    }

    if (stage === "over" && trivia.wwin && room.players && room.players[trivia.wwin]) {
      screen("tv-over");
      var champRow = null;
      for (var c2 = 0; c2 < players.length; c2++) if (players[c2].pid === trivia.wwin) champRow = players[c2];
      setText(els["tv-winner"], champRow.name + " wins every wedge!");
      els["tv-winner"].className = "tv-winner is-long";
      var byWin = [champRow].concat(players.filter(function (row) { return row !== champRow; }));
      els["tv-podium"].innerHTML = podiumHtml(byWin, function (row) { return row.score + (row.score === 1 ? " pt" : " pts"); });
      els["tv-final"].innerHTML = byWin.length > 3 ? scoresHtml(byWin.slice(3), 7) : "";
      show(els["tv-final"], byWin.length > 3);
      confetti(true);
      paintStart(players, els["tv-again"], null);
      return;
    }

    if (stage === "over" && trivia.mode === "wedges") {
      screen("tv-over");
      var champ = null;
      for (var w = 0; w < players.length; w++) if (wedgeCount(trivia, players[w].pid) >= CATS.length) champ = players[w];
      setText(els["tv-winner"], champ ? champ.name + " wins!" : "Thanks for playing");
      els["tv-winner"].className = "tv-winner";
      var byWedges = players.slice().sort(function (a, b) { return (wedgeCount(trivia, b.pid) - wedgeCount(trivia, a.pid)) || (a.joined - b.joined); });
      els["tv-podium"].innerHTML = podiumHtml(byWedges, function (row) { return wedgeCount(trivia, row.pid) + (wedgeCount(trivia, row.pid) === 1 ? " wedge" : " wedges"); });
      els["tv-final"].innerHTML = wedgeHtml(byWedges.slice(3), trivia, 7);
      show(els["tv-final"], byWedges.length > 3);
      confetti(true);
      paintStart(players, els["tv-again"], null);
      return;
    }

    if (stage === "over") {
      screen("tv-over");
      var top = players.length ? players[0].score : 0;
      var winners = players.filter(function (row) { return row.score === top; });
      var line = !players.length ? "Thanks for playing" :
        winners.length > 1 ? "Tie: " + winners.map(function (w) { return w.name; }).join(" & ") :
        winners[0].name + " wins!";
      setText(els["tv-winner"], line);
      els["tv-winner"].className = "tv-winner";
      els["tv-podium"].innerHTML = podiumHtml(players, function (row) { return row.score + (row.score === 1 ? " pt" : " pts"); });
      els["tv-final"].innerHTML = players.length > 3 ? scoresHtml(players.slice(3), 7) : "";
      show(els["tv-final"], players.length > 3);
      confetti(true);
      paintStart(players, els["tv-again"], null);
      return;
    }

    var wl = els["tv-wlocked"];
    if (stage === "wager") {
      screen("tv-round");
      var fcat = catInfo(trivia.cat);
      setText(els["tv-round-num"], "Final Wager");
      setText(els["tv-round-title"], fcat ? fcat.name : "Final question");
      els["tv-round-title"].className = "tv-round-title";
      var nLocked = countLocked(players, trivia.wlocked);
      setText(els["tv-round-sub"], nLocked + " of " + players.length + " bets locked");
      paintHtml(wl, lockedHtml(players, trivia.wlocked, "w" + trivia.attempt));
      show(wl, true);
      if (roundShown !== "wager:" + trivia.attempt) {
        roundShown = "wager:" + trivia.attempt;
        replay(els["tv-round-card"], "is-in");
      }
      rememberScores(players);
      return;
    }
    show(wl, false);

    if (stage === "round") {
      screen("tv-round");
      var rnd = typeof trivia.rnd === "number" ? trivia.rnd : 1;
      var rcat = trivia.rkind === "mini" ? catInfo(trivia.rcat) : null;
      setText(els["tv-round-num"], trivia.rkind === "mini" ? "Mini-round " + rnd : trivia.rkind === "mix" ? "Category mix" : trivia.rkind === "bluff" ? "Twist" : trivia.rkind === "ghost" ? "Ghost finale" : "Round " + rnd);
      var rtitle = trivia.rtitle || trivia.pack || "Trivia";
      setText(els["tv-round-title"], rtitle);
      /* Long titles (three picked categories, custom packs) drop a size so
         they fit in two lines inside the safe area. */
      els["tv-round-title"].className = "tv-round-title" + (rtitle.length > 22 ? " is-long" : rtitle.length > 14 ? " is-mid" : "");
      var card = els["tv-round-card"];
      card.style.borderColor = rcat ? rcat.color : "";
      card.style.boxShadow = rcat ? "0 0 3rem " + rcat.color : "";
      var first = (typeof trivia.n === "number" ? trivia.n : 0) + 1;
      if (isParty(trivia.mode)) setText(els["tv-round-sub"], (trivia.total ? trivia.total + " prompts" : ""));
      else if (trivia.rkind === "mini") setText(els["tv-round-sub"], "Three " + (rcat ? rcat.name : "") + " questions  \u00b7  Question " + first + " of " + trivia.total);
      else if (trivia.rkind === "mix") setText(els["tv-round-sub"], (trivia.total ? trivia.total + " questions, all mixed up" : ""));
      else if (trivia.rkind === "bluff") setText(els["tv-round-sub"], "Fool your friends");
      else if (trivia.rkind === "ghost") setText(els["tv-round-sub"], "Double points");
      else setText(els["tv-round-sub"], (trivia.total ? "Question " + first + " of " + trivia.total : ""));
      var key = rnd + ":" + first;
      if (roundShown !== key) {
        roundShown = key;
        replay(els["tv-round-card"], "is-in");
      }
      rememberScores(players);
      return;
    }

    screen("tv-game");
    if (els["tv-game"]) els["tv-game"].className = "tv-panel tv-game" + (stage === "reveal" ? " is-reveal" : "");
    show(els["tv-paused"], !!trivia.paused && stage === "question");
    var band = els["tv-catband"];
    var cat = catInfo(trivia.cat);
    if (cat && (stage === "question" || stage === "reveal")) {
      setText(band, cat.name);
      band.style.background = cat.color;
      band.style.color = cat.ink;
      show(band, true);
      var flashKey = trivia.mode + ":" + trivia.n + ":" + trivia.cat;
      if (stage === "question" && flashShown !== flashKey) {
        flashShown = flashKey;
        replay(band, "is-flash");
      }
    } else {
      show(band, false);
    }
    if (trivia.mode === "wedges") {
      renderWedges(trivia, stage, players);
      return;
    }
    if (isParty(trivia.mode)) {
      renderParty(trivia, stage, players);
      return;
    }
    show(els["tv-tally"], false);
    show(els["tv-buzz-name"], true);
    show(els["tv-wheel"], false);
    var n = typeof trivia.n === "number" ? trivia.n : 0;
    var board = els["tv-scores"];
    var total = typeof trivia.total === "number" ? trivia.total : 0;
    var phone = trivia.ask === "phone";
    setText(els["tv-meta"], trivia.final ? "Final question  \u00b7  Wagers are in" : (trivia.pack && !phone ? trivia.pack + "  ·  " : "") +
      (stage === "intro" ? total + " questions" : "Question " + (n + 1) + (total ? " of " + total : "")) + diffTag(trivia) +
      (trivia.gf ? "  \u00b7  Ghost final" : trivia.x2 ? "  \u00b7  Double points" : ""));
    if (trivia.mix) trackWedges(trivia, players); else lastWedges = null;
    flipHtml(board, scoresHtml(players, 8));
    rememberScores(players);
    var wedgeLine = trivia.mix && stage === "reveal" && wedgeNote.n === n ? wedgeNote.text : "";

    var q = els["tv-question"];
    if (stage === "intro") {
      setText(q, "Get ready!");
      q.className = "tv-question is-intro";
    } else {
      var text = String(trivia.q || "");
      setText(q, text);
      if (stage === "question" && text && window.GnHouse) window.GnHouse.say(text);
      q.className = "tv-question" + (text.length > 160 ? " is-long" : text.length > 90 ? " is-mid" : "") + (phone && trivia.choices ? " has-choices" : "");
    }

    var choiceList = els["tv-choices"];
    var hasChoices = phone && !!trivia.choices && (stage === "question" || stage === "reveal");
    show(choiceList, hasChoices);
    if (hasChoices) {
      choiceList.className = choiceList.className.replace(/\s*is-many/g, "");
      paintHtml(choiceList, choicesHtml(trivia, stage, players));
      if (stage === "reveal" && answerShown !== "c" + n) {
        answerShown = "c" + n;
        replay(choiceList, "is-revealing");
      }
    } else {
      paintHtml(choiceList, "");
      choiceList.className = "tv-choices";
    }
    var answer = els["tv-answer"];
    if (stage === "reveal" && trivia.answer && !hasChoices) {
      setText(answer, trivia.answer);
      show(answer, true);
      var shownKey = n + ":" + trivia.answer;
      if (answerShown !== shownKey) {
        answerShown = shownKey;
        replay(answer, "is-revealing");
      }
    } else {
      show(answer, false);
    }

    var kicker = "";
    var name = "";
    var rest = "";
    var result = trivia.result;
    var rows = buzzRows(trivia);
    var resultHere = result && result.n === n;
    var lockList = els["tv-locked"];
    if (phone && (stage === "question" || stage === "reveal")) {
      var lockedN = countLocked(players, trivia.locked);
      var gotIt = [];
      var res = trivia.results || {};
      for (var g = 0; g < players.length; g++) if (res[players[g].pid] && res[players[g].pid].ok) gotIt.push(players[g].name);
      if (stage === "reveal") {
        kicker = trivia.final ? "Final answer" : "Got it";
        name = gotIt.length ? (gotIt.length > 2 ? gotIt.length + " players" : gotIt.join(" & ")) : "Nobody got it";
        paintHtml(lockList, resultsHtml(trivia, players));
      } else {
        kicker = trivia.paused ? "Paused" : trivia.open ? "Answering" : "Answers are in";
        name = lockedN + " of " + players.length + " locked in";
        paintHtml(lockList, lockedHtml(players, trivia.locked, "q" + trivia.attempt));
      }
      var screwed = stage === "question" ? screwLine(trivia, players) : "";
      show(lockList, true);
      show(els["tv-order"], false);
      show(els["tv-buzz-rest"], !!(wedgeLine || screwed));
      setText(els["tv-buzz-kicker"], kicker);
      setText(els["tv-buzz-name"], name);
      setText(els["tv-buzz-rest"], screwed || (wedgeLine ? ((trivia.mode === "pursuit" ? "Wedge: " : "") + wedgeLine) : ""));
      els["tv-buzz-name"].className = "tv-buzz-name tv-lock-count";
      paintHtml(els["tv-order"], "");
      paintClock();
      return;
    }
    show(lockList, false);
    show(els["tv-order"], true);
    show(els["tv-buzz-rest"], true);
    if (stage === "intro") {
      kicker = "Grab your phones";
      name = "Buzz when you know";
    } else if (stage === "reveal") {
      if (resultHere && result.ok) {
        kicker = "Correct";
        name = cleanName(result.name) + " +" + (result.pts || 1);
      } else {
        kicker = "Answer";
        name = "Nobody got it";
      }
    } else if (trivia.paused) {
      kicker = "Paused";
      name = "Hold on";
    } else if (rows.length) {
      kicker = "Buzzed first";
      name = rows[0].name;
    } else if (trivia.open) {
      kicker = resultHere && result.ok === false ? cleanName(result.name) + " missed it" : "Buzzers open";
      name = resultHere && result.ok === false ? "Buzzers open" : "";
      if (!name) name = "Buzz in!";
    } else {
      var parts = clockParts(trivia.timer);
      kicker = "Buzzers closed";
      name = parts && parts.left <= 0 ? "Time's up" : "Hold on";
    }
    if (wedgeLine) rest = (trivia.mode === "pursuit" ? "Wedge: " : "") + wedgeLine;
    setText(els["tv-buzz-kicker"], kicker);
    setText(els["tv-buzz-name"], name);
    setText(els["tv-buzz-rest"], rest);
    els["tv-buzz-name"].className = "tv-buzz-name" + (rows.length && stage === "question" ? " is-first" : "");
    var orderList = els["tv-order"];
    var orderMarkup = stage === "question" && rows.length ? orderHtml(rows, trivia.attempt) : "";
    if (orderList.getAttribute("data-html") !== orderMarkup) {
      orderList.innerHTML = orderMarkup;
      orderList.setAttribute("data-html", orderMarkup);
    }
    paintClock();
  }

  function renderWedges(trivia, stage, players) {
    show(els["tv-tally"], false);
    show(els["tv-buzz-name"], true);
    show(els["tv-locked"], false);
    show(els["tv-choices"], false);
    show(els["tv-buzz-rest"], true);
    var turnName = "";
    for (var i = 0; i < players.length; i++) if (players[i].pid === trivia.turn) turnName = players[i].name;
    var cat = catInfo(trivia.cat);
    var result = trivia.result && trivia.result.n === trivia.n ? trivia.result : null;
    setText(els["tv-meta"], "Wheel  ·  " + (turnName ? turnName + "'s turn" : "") + (stage === "question" || stage === "reveal" ? diffTag(trivia) : ""));
    els["tv-order"].innerHTML = "";
    els["tv-order"].setAttribute("data-html", "");
    els["tv-scores"].innerHTML = wedgeHtml(players, trivia, 8);
    var q = els["tv-question"];
    var wheel = els["tv-wheel"];
    var mine = (trivia.wedges || {})[trivia.turn] || {};
    var answer = els["tv-answer"];
    var kicker = "";
    var name = "";
    if (stage === "pick") {
      setText(q, turnName + ", pick a category");
      q.className = "tv-question is-pick";
      wheel.innerHTML = CATS.map(function (c) {
        var won = mine[c.id] === true;
        return '<li class="tv-wedge' + (won ? " is-won" : "") + '" style="border-color:' + c.color + (won ? "" : ";background:" + c.color + ";color:" + c.ink) + '">' +
          esc(c.name) + (won ? '<span class="tv-have">won</span>' : "") + "</li>";
      }).join("");
      show(wheel, true);
      show(answer, false);
      kicker = "On your phone";
      name = "Tap a color";
    } else {
      show(wheel, false);
      var text = String(trivia.q || "");
      setText(q, text);
      var wChoices = trivia.ask === "phone" && !!trivia.choices;
      q.className = "tv-question" + (text.length > 160 ? " is-long" : text.length > 90 ? " is-mid" : "") + (wChoices ? " has-choices" : "");
      var wList = els["tv-choices"];
      show(wList, wChoices);
      if (wChoices) {
        wList.className = "tv-choices";
        paintHtml(wList, choicesHtml(trivia, stage, players));
        if (stage === "reveal" && answerShown !== "c" + trivia.n) {
          answerShown = "c" + trivia.n;
          replay(wList, "is-revealing");
        }
      } else {
        paintHtml(wList, "");
      }
      if (stage === "reveal" && trivia.answer && !wChoices) {
        setText(answer, trivia.answer);
        show(answer, true);
        var wKey = trivia.n + ":" + trivia.answer;
        if (answerShown !== wKey) {
          answerShown = wKey;
          replay(answer, "is-revealing");
        }
      } else {
        show(answer, false);
      }
      if (stage === "reveal") {
        if (result && result.ok) {
          kicker = "Correct";
          name = result.pts && cat ? cleanName(result.name) + " wins " + cat.name : cleanName(result.name) + " already had it";
        } else {
          kicker = "Not this time";
          name = "Next turn";
        }
      } else {
        var wLocked = !!(trivia.locked || {})[trivia.turn];
        kicker = trivia.paused ? "Paused" : wLocked ? "Locked in" : trivia.open ? "Answering" : "Time's up";
        name = turnName;
      }
    }
    setText(els["tv-buzz-kicker"], kicker);
    setText(els["tv-buzz-name"], name);
    setText(els["tv-buzz-rest"], "");
    els["tv-buzz-name"].className = "tv-buzz-name" + (stage === "question" ? " is-first" : "");
    paintClock();
  }

  /* Start lives on the TV too. It only asks: the host's phone holds the
     deck, sees trivia/start and runs the game. */
  function paintStart(players, btn, note) {
    var trivia = (room && room.trivia) || {};
    var hostIn = !!(room && room.hostId && room.players && room.players[room.hostId]);
    var pending = startAsked && trivia.start && trivia.start >= startAsked - 5000;
    var text = "";
    if (!players.length) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (pending) text = "Starting on the host's phone…";
    btn.disabled = !players.length || !hostIn || !!pending;
    if (note) setText(note, text);
    if (btn.disabled && document.activeElement === btn) {
      try { btn.blur(); } catch (e) {}
    }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body)) {
      try { btn.focus(); } catch (e2) {}
    }
  }

  function paintGamePick() {
    var pick = $("tv-pick-trivia");
    var fib = !!(room && room.game === "trivia" && standaloneFib(room.trivia || {}));
    if (!pick) return;
    setText(pick, fib ? "Fib Hunt" : "Trivia Night");
    pick.className = "tv-btn tv-focus tv-game-pick" + (!room || room.game === "trivia" ? " is-on" : "");
  }

  function askStart() {
    if (!roomRef || !room) return;
    startAsked = serverNow();
    var startPath = (room.game === "blockbuster" || room.game === "take5tv" || room.game === "words") ? room.game + "/start" : "trivia/start";
    roomRef.child(startPath).set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }

  /* ---------- room ---------- */

  function randomCode() {
    var out = "";
    for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    return out;
  }

  function savedRoom() {
    try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; }
  }

  function saveRoom(value) {
    try { localStorage.setItem(ROOM_KEY, value); } catch (e) {}
  }

  /* Make a fresh room owned by this TV. A transaction only claims a free
     code, so two TVs can never end up in the same room. */
  var pendingGame = "trivia";
  function createRoom(tries, game) {
    if (game) pendingGame = game;
    if (creating && !tries) return;
    creating = true;
    tries = tries || 0;
    if (tries > 8) {
      creating = false;
      message("Couldn't open a room. Check the TV's internet" + (VIA ? ". Trying again…" : ", then reload."));
      if (VIA) setTimeout(function () { if (!code || !room) createRoom(0); }, 10000);
      return;
    }
    message("Opening a room…");
    var kind = pendingGame || "trivia";
    var playMode = { quiz: "answer", pursuit: "pursuit", likely: "vote", fibhunt: "fib" };
    var playPack = { quiz: "Quiz", pursuit: "Pursuit", likely: "Most Likely To", fibhunt: "Fib Hunt" };
    var roomKind = playMode[kind] ? "trivia" : kind;
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (current) {
      if (current !== null) return undefined;
      var seed = {
        createdAt: firebase.database.ServerValue.TIMESTAMP,
        tvId: uid,
        phase: "locked",
        round: 1,
        game: roomKind
      };
      if (roomKind === "blockbuster") seed.blockbuster = { stage: "lobby" };
      else if (roomKind === "take5tv") seed.take5tv = { stage: "lobby" };
      else if (roomKind === "words") seed.words = { stage: "lobby" };
      else seed.trivia = { mode: playMode[kind] || "buzz", stage: "lobby", n: 0, attempt: 0, open: false, pts: 1, pack: playPack[kind] || "Movie Night" };
      return seed;
    }, function (error, committed) {
      if (error || !committed) {
        createRoom(tries + 1);
        return;
      }
      creating = false;
      saveRoom(next);
      if (window.GnLife) { window.GnLife.tvTrack(next); window.GnLife.tvSweep(db, uid, next); }
      var prev = window.GnLife ? window.GnLife.tvTakePrev() : "";
      if (prev && prev !== next) db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: kind }).catch(function () {});
      watch(next);
    }, false);
  }

  /* Reopen this TV's last room if it is still alive, else make a new one. */
  function openRoom() {
    var last = savedRoom();
    if (last.length !== 4) {
      createRoom(0);
      return;
    }
    message("Opening a room…");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      var alive = data && data.tvId === uid && (data.game === "trivia" || data.game === "blockbuster" || data.game === "take5tv" || data.game === "words") &&
        !(typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) &&
        !(data.life && data.life.closed) && !((data[data.game] || {}).stage === "over");
      if (alive) watch(last);
      else createRoom(0);
    }, function () {
      createRoom(0);
    });
  }

  /* Back: mid-game asks Pause or Quit (gn-life.js). From a lobby or after
     game over it ends this room, and the next game the TV opens calls the
     phones over. */
  function gameStage(data) {
    var d = data || room;
    if (!d) return "";
    var node = d[d.game === "trivia" || !d.game ? "trivia" : d.game] || {};
    return node.stage || "lobby";
  }
  function midGame(data) {
    var st = gameStage(data);
    return !!st && st !== "lobby" && st !== "over";
  }
  function lifeCtx() {
    return {
      side: "tv",
      code: code,
      uid: uid,
      game: room ? room.game : "",
      stage: gameStage(),
      inGame: midGame(),
      over: gameStage() === "over",
      isHost: false,
      now: serverNow,
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leaveRoom("quit"); }
    };
  }
  var leavingRoom = false;
  function leaveRoom(why) {
    if (leavingRoom) return;
    leavingRoom = true;
    var from = code;
    var ref = roomRef;
    var closed = room && room.life && room.life.closed;
    var done = false;
    var go = function () {
      if (done) return;
      done = true;
      if (from && window.GnLife) window.GnLife.tvLeft(from);
      if (reactRef) reactRef.off();
      reactRef = null;
      confetti(false);
      showMenu();
    };
    if (from && ref && !closed) {
      var sendClose = function () {
        ref.child("life").update({
          closed: firebase.database.ServerValue.TIMESTAMP,
          why: why || (gameStage() === "over" ? "done" : "menu"),
          pause: null
        }).then(go, go);
      };
      /* Phone-hosted rooms open as tv.html?room=CODE with no tvId yet.
         Claim the empty TV seat first so Back can close /life. */
      if (room && !room.tvId && uid && room.hostId && !(room.players && room.players[uid])) {
        claimPhoneTv(room, sendClose);
      } else sendClose();
      setTimeout(go, 2500);
    } else go();
  }
  /* Trivia: one short tip per mode, once per TV, and ? to see it again. */
  function tvTips() {
    var help = document.getElementById("tv-help");
    var on = !!(room && room.game === "trivia" && window.TriviaTips && window.TriviaTips.keyFor(room.trivia || {}, ""));
    if (help && help.hidden === on) help.hidden = !on;
    if (on) window.TriviaTips.show(room.trivia || {}, "", { tv: true });
  }
  (function () {
    var help = document.getElementById("tv-help");
    if (help) help.addEventListener("click", function () {
      if (room && window.TriviaTips) window.TriviaTips.again(room.trivia || {}, "", { tv: true });
    });
  })();
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }

  /* A name greys only after GnHost.GONE_MS off the network. No database event
     arrives at that moment, so redraw once when the next one tips over. */
  var expiryTimer = 0;
  function redrawAtExpiry() {
    clearTimeout(expiryTimer);
    var wait = window.GnHost ? window.GnHost.nextExpiry(room, serverNow()) : 0;
    if (wait) expiryTimer = setTimeout(function () { if (room) { render(); redrawAtExpiry(); } }, wait);
  }

  /* A phone-hosted room opened with tv.html?room=CODE has a host and no tvId.
     The TV showing it claims that empty seat so Back can write /life.
     Try once per room. A denied write must not retry on every snapshot. */
  var tvClaim = { room: "", tries: 0, pending: false, denied: false };
  function claimDenied(err) {
    var msg = String((err && (err.code || err.message)) || err || "");
    return /permission/i.test(msg);
  }
  function claimPhoneTv(data, done) {
    var finish = typeof done === "function" ? done : function () {};
    if (!uid || !roomRef || !data || !data.hostId) {
      finish(false);
      return;
    }
    if (data.tvId) {
      finish(data.tvId === uid);
      return;
    }
    if (data.players && data.players[uid]) {
      finish(false);
      return;
    }
    if (tvClaim.room !== code) tvClaim = { room: code, tries: 0, pending: false, denied: false };
    if (tvClaim.denied || tvClaim.tries >= 1) {
      finish(false);
      return;
    }
    if (tvClaim.pending) {
      if (typeof done === "function") {
        var waited = 0;
        var tick = setInterval(function () {
          waited += 1;
          if (!tvClaim.pending || waited > 40) {
            clearInterval(tick);
            finish(!tvClaim.denied);
          }
        }, 50);
      }
      return;
    }
    tvClaim.tries += 1;
    tvClaim.pending = true;
    roomRef.child("tvId").set(uid).then(function () {
      tvClaim.pending = false;
      finish(true);
    }, function (err) {
      tvClaim.pending = false;
      if (claimDenied(err)) tvClaim.denied = true;
      finish(false);
    });
  }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    room = null;
    try { history.replaceState(null, "", location.pathname + "?room=" + code + (EMU ? "&emu=1" : "") + viaQuery()); } catch (e) {}
    message("Finding room " + code + "…");
    roomRef = db.ref("rooms/" + code);
    watchReactions(roomRef);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) {
        room = null;
        deadRoom("No room with that code.");
        return;
      }
      var data = snap.val() || {};
      /* A reaction alone changes nothing on screen here (it floats on its
         own listener), so skip the full repaint that froze the TV. */
      var sigNow = roomSigNoReact(data);
      if (sigNow === lastRoomSig && room) { room = data; return; }
      lastRoomSig = sigNow;
      if (typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS) {
        deadRoom("Room " + code + " has expired.");
        return;
      }
      if (data.game === "lobby") { toPicker(code); return; }
      if (data.game === "wheel") { toWheel(code); return; }
      if (data.game === "halls") { toHalls(code); return; }
      if (data.game === "close") { toClose(code); return; }
      if (data.game === "charades") { toCharades(code); return; }
      if (data.game === "doodle") { toDoodle(code); return; }
      if (data.game === "punchline") { toPunchline(code); return; }
      if (data.game === "priorities") { toPriorities(code); return; }
      if (data.game === "wtj") { toWtj(code); return; }
      if (data.game === "dialin") { toDialin(code); return; }
      if (data.game !== "trivia" && data.game !== "blockbuster" && data.game !== "take5tv" && data.game !== "words") {
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      clearTimeout(deadTimer);
      if (followGo(data)) return;
      if (data.life && data.life.closed) {
        /* Ended (Quit on a phone, or this TV left it): back to the menu. */
        room = data;
        if (window.GnLife) window.GnLife.tvLeft(code);
        if (VIA && NOINPUT) { deadRoom("That game ended."); return; }
        leaveRoom("");
        return;
      }
      room = data;
      if (window.GnHouse) window.GnHouse.adopt(data.house);
      claimPhoneTv(data);
      render();
      redrawAtExpiry();
      tvSfx();
      tellShell(false);
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
      tvTips();
    }, function () {
      message("Lost the connection. Check the TV's internet.");
    });
  }

  /* Wheel of Misfortune has its own TV page. Same TV, same sign-in (same
     origin), and ?via carries over, so the Cast receiver frame, AirPlay and
     Fire TV just follow it there. */
  function toWheel(roomCode) {
    location.replace(baseDir() + "companions/wheel/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  /* A lobby room (one code, no game yet) shows on the picker. */
  function toPicker(roomCode) {
    location.replace(baseDir() + "tv-picker.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toClose(roomCode) {
    location.replace(baseDir() + "companions/close/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toCharades(roomCode) {
    location.replace(baseDir() + "companions/charades/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toDoodle(roomCode) {
    location.replace(baseDir() + "companions/doodle/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toPunchline(roomCode) {
    location.replace(baseDir() + "companions/punchline/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toPriorities(roomCode) {
    location.replace(baseDir() + "companions/priorities/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toWtj(roomCode) {
    location.replace(baseDir() + "companions/wtj/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toDialin(roomCode) {
    location.replace(baseDir() + "companions/dialin/tv.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }
  function toHalls(roomCode) {
    location.replace(baseDir() + "halls.html?room=" + roomCode + (EMU ? "&emu=1" : "") + viaQuery());
  }

  /* A room that ended or never existed. With a remote, the viewer presses
     Change room. With ?via (no input), open a fresh room after a moment. */
  var deadTimer = 0;
  function deadRoom(text) {
    clearTimeout(deadTimer);
    if (!VIA) {
      show(els["tv-change-room"], true);
      setText(els["tv-msg-text"], text + " Press Change room to pick a game.");
      screen("tv-msg");
      setTimeout(function () { try { els["tv-change-room"].focus(); } catch (e) {} }, 0);
      return;
    }
    show(els["tv-change-room"], false);
    message(text + " Opening a new room…");
    var from = code;
    deadTimer = setTimeout(function () {
      if (code !== from) return;
      if (roomRef) roomRef.off();
      roomRef = null;
      room = null;
      createRoom(0);
    }, 3000);
  }

  /* Tell a shell (Cast receiver, iPhone app, Fire TV app) which room this
     TV shows, so it can pair the host's phone or show its own join UI. */
  var bridgeSent = "";
  function tellShell(force) {
    if (!BRIDGE || !code || !room) return;
    var stage = (room[room.game] && room[room.game].stage) || "";
    var key = code + "|" + room.game + "|" + stage;
    if (!force && key === bridgeSent) return;
    bridgeSent = key;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: room.game, stage: stage, via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { tellShell(true); });

  /* A host phone typed this TV's code: it points rooms/{tv code}/go at its
     own room and names this TV as that room's tvId. Move over to it. */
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
      var ok = target && target.tvId === uid && !(target.life && target.life.closed) &&
        (target.game === "trivia" || target.game === "blockbuster" || target.game === "take5tv" || target.game === "words" || target.game === "wheel" || target.game === "halls" || target.game === "close" || target.game === "charades" || target.game === "doodle" || target.game === "punchline" || target.game === "priorities" || target.game === "wtj" || target.game === "dialin" || target.game === "lobby") &&
        !(typeof target.createdAt === "number" && target.createdAt < serverNow() - TWELVE_HOURS);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game === "lobby") { toPicker(next); return; }
      if (target.game === "wheel") { toWheel(next); return; }
      if (target.game === "halls") { toHalls(next); return; }
      if (target.game === "close") { toClose(next); return; }
      if (target.game === "charades") { toCharades(next); return; }
      if (target.game === "doodle") { toDoodle(next); return; }
      if (target.game === "punchline") { toPunchline(next); return; }
      if (target.game === "priorities") { toPriorities(next); return; }
      if (target.game === "wtj") { toWtj(next); return; }
      if (target.game === "dialin") { toDialin(next); return; }
      saveRoom(next);
      watch(next);
    }, function () {
      going = "";
    });
    return false;
  }

  /* ---------- remote control ---------- */

  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if ((el.offsetWidth || el.offsetHeight) && !el.disabled) out.push(el);
    }
    return out;
  }

  /* Remote Back: same as the on-screen Back button (mid-game, gn-life.js asks Pause or Quit first). */
  document.addEventListener("keydown", function (event) {
    var key = event.key || "";
    var kc = event.keyCode;
    if (event.defaultPrevented || !(kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack")) return;
    var monty = document.querySelector(".gnv.is-live");
    if (monty && !monty.hidden) return;
    event.preventDefault();
    leave();
  });

  document.addEventListener("keydown", function (event) {
    var key = event.key || "";
    var kc = event.keyCode;
    var left = key === "ArrowLeft" || kc === 37;
    var right = key === "ArrowRight" || kc === 39;
    var up = key === "ArrowUp" || kc === 38;
    var down = key === "ArrowDown" || kc === 40;
    if (!left && !right && !up && !down) return;
    var active = document.activeElement;
    if (active && active.tagName === "INPUT" && (left || right) && active.value) return;
    var list = focusables();
    if (!list.length) return;
    var at = list.indexOf(active);
    var fwd = right || down;
    var next = at === -1 ? 0 : (at + (fwd ? 1 : -1) + list.length) % list.length;
    list[next].focus();
    event.preventDefault();
  });

  els["tv-code"].addEventListener("input", function () {
    var next = normalizeCode(els["tv-code"].value);
    if (els["tv-code"].value !== next) els["tv-code"].value = next;
  });

  els["tv-form"].addEventListener("submit", function (event) {
    event.preventDefault();
    var next = normalizeCode(els["tv-code"].value);
    if (next.length !== 4) {
      els["tv-code"].focus();
      return;
    }
    try { els["tv-code"].blur(); } catch (e) {}
    watch(next);
  });

  els["tv-change"].addEventListener("click", leave);
  if (els["tv-change-room"]) els["tv-change-room"].addEventListener("click", function () {
    clearTimeout(deadTimer);
    if (roomRef) { try { roomRef.off(); } catch (e) {} }
    roomRef = null;
    room = null;
    code = "";
    showMenu();
  });
  els["tv-new"].addEventListener("click", function () { createRoom(0); });
  function setGame(next) {
    if (!roomRef || !room) return;
    var triviaStage = room.trivia && room.trivia.stage;
    var bbStage = room.blockbuster && room.blockbuster.stage;
    var t5Stage = room.take5tv && room.take5tv.stage;
    if (triviaStage && triviaStage !== "lobby") return;
    if (bbStage && bbStage !== "lobby") return;
    if (t5Stage && t5Stage !== "lobby" && t5Stage !== "over") return;
    var wStage = room.words && room.words.stage;
    if (wStage && wStage !== "lobby" && wStage !== "over") return;
    if (next === "words") {
      roomRef.update({ game: "words", "words/stage": "lobby" }).catch(function () {});
    } else if (next === "take5tv") {
      roomRef.update({ game: "take5tv", "take5tv/stage": "lobby" }).catch(function () {});
    } else if (next === "blockbuster") {
      roomRef.update({ game: "blockbuster", "blockbuster/stage": "lobby" }).catch(function () {});
    } else {
      roomRef.update({ game: "trivia" }).catch(function () {});
    }
  }
  if (window.BlockbusterTV && window.BlockbusterTV.bind) window.BlockbusterTV.bind({ setGame: setGame });
  if (window.Take5TV && window.Take5TV.bind) window.Take5TV.bind({ setGame: setGame });
  if (window.WordsTV) window.WordsTV.bind({ setGame: setGame });

  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
  /* End screen: New game goes back to the Trivia page with the same room; Menu closes the room. */
  els["tv-over-menu"].addEventListener("click", function () { leaveRoom("quit"); });
  els["tv-over-new"].addEventListener("click", function () {
    if (roomRef) roomRef.child("trivia/lobby").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {});
  });

  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement;
    var doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try {
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) {}
  });

  window.addEventListener("resize", function () {
    qrFor = "";
    if (room) render();
  });


  function pageQuery() {
    var q = [];
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    return q.length ? "?" + q.join("&") : "";
  }

  /* The game menu is tv-picker.html. Anything that used to show the old
     menu (Back from a lobby, ?menu=1) goes there instead. */
  function showMenu() {
    if (window.GnLife) window.GnLife.reset();
    if (reactRef) { reactRef.off(); reactRef = null; }
    if (roomRef) roomRef.off();
    roomRef = null;
    room = null;
    code = "";
    qrFor = "";
    message("Opening the game menu\u2026");
    location.replace(baseDir() + "tv-picker.html" + pageQuery());
  }

  function startPickedGame(id) {
    if (id === "wheel") {
      location.assign(baseDir() + "companions/wheel/tv.html" + pageQuery());
      return;
    }
    if (id === "close") {
      location.assign(baseDir() + "companions/close/tv.html" + pageQuery());
      return;
    }
    if (id === "charades") {
      location.assign(baseDir() + "companions/charades/tv.html" + pageQuery());
      return;
    }
    if (id === "halls") {
      location.assign(baseDir() + "halls.html" + pageQuery());
      return;
    }
    createRoom(0, id);
  }

  /* ---------- boot ---------- */

  /* Small corner hint while the TV's connection is down (after 1.5 s, so a
     blip doesn't flash it). Firebase reconnects on its own. */
  function watchNet() {
    var note = document.createElement("p");
    note.className = "tv-net is-hidden";
    note.id = "tv-net";
    note.setAttribute("role", "status");
    note.appendChild(document.createTextNode("Reconnecting\u2026"));
    document.body.appendChild(note);
    var ever = false;
    var timer = 0;
    db.ref(".info/connected").on("value", function (snap) {
      var on = snap.val() === true;
      clearTimeout(timer);
      if (on) {
        ever = true;
        note.className = "tv-net is-hidden";
        return;
      }
      if (!ever) return;
      timer = setTimeout(function () { note.className = "tv-net"; }, 1500);
    });
  }


  /* Shared TV sounds (gn-sound.js). Cheap cues only; Halls is not touched. */
  var heardBuzz = "";
  var heardStage = "";
  var heardClock = 0;
  function tvSfx() {
    var sound = window.GnSound;
    if (!sound || !room) return;
    var trivia = room.trivia || {};
    var stage = trivia.stage || "";
    var buzzes = trivia.buzzes || {};
    var ids = Object.keys(buzzes);
    var top = ids.length ? ids.sort(function (a, b) { return (buzzes[a].at || 0) - (buzzes[b].at || 0); })[0] : "";
    var key = top && buzzes[top] ? top + ":" + (buzzes[top].at || 0) : "";
    if (key && key !== heardBuzz) { heardBuzz = key; sound.play("buzz"); }
    if (stage && stage !== heardStage) {
      heardStage = stage;
      if (stage === "reveal" || stage === "freveal" || stage === "vreveal") sound.play("correct");
      if (stage === "timeup") sound.play("timeup");
    }
    var parts, left;
    if (trivia.timer && trivia.timer.status === "run" && typeof trivia.timer.endsAt === "number") {
      left = Math.ceil((trivia.timer.endsAt - (typeof serverNow === "function" ? serverNow() : Date.now())) / 1000);
      if (left <= 5 && left >= 1 && left !== heardClock) { heardClock = left; sound.play("timer"); }
      if (left <= 0 && heardClock !== -1) { heardClock = -1; sound.play("timeup"); }
    } else if (trivia.timer && trivia.timer.status === "pause" && trivia.timer.remainMs === 0 && heardClock > 0) {
      heardClock = -1;
      sound.play("timeup");
    }
  }

  /* Monty: once when this TV sees lobby become Round 1. A reload that
     opens already in the round does not replay. Final-round and time's-up
     each fire once per beat. Player phones never load this. */
  var montyHold = null;
  var montySent = false;
  function noteMonty() {
    var trivia, stage, n, rnd, finale, timeUp, timer, left, info;
    if (!room || room.game !== "trivia") {
      if (montyHold && window.GNHost && window.GNHost.dismiss) {
        var live = document.querySelector(".gnv.is-live");
        if (live && !live.hidden) window.GNHost.dismiss();
      }
      montyHold = null;
      return;
    }
    trivia = room.trivia || {};
    stage = trivia.stage || "lobby";
    n = typeof trivia.n === "number" ? trivia.n : 0;
    rnd = typeof trivia.rnd === "number" ? trivia.rnd : 1;
    finale = stage === "wager" || trivia.rkind === "ghost" || trivia.gf || trivia.final || trivia.x2;
    timeUp = "";
    timer = trivia.timer;
    if (!finale && timer && (stage === "question" || stage === "fwrite" || stage === "fvote") && (timer.status === "run" || timer.status === "pause")) {
      left = timer.status === "run" ? timer.endsAt - serverNow() : timer.remainMs;
      if (typeof left === "number" && left <= 0) timeUp = "q:" + n + ":" + (timer.endsAt || 0) + ":" + (timer.remainMs || 0);
    }
    info = {
      game: "trivia",
      lobby: stage === "lobby",
      round1: stage !== "lobby" && stage !== "over" && !finale && n === 0 && rnd <= 1,
      final: finale ? "finale:" + (trivia.attempt || 0) : "",
      timeUp: timeUp
    };
    montyHold = info;
    if (!(window.GNHost && window.GNHost.cue)) return;
    window.GNHost.cue(info);
    montySent = true;
  }
  function watchMonty() {
    if (!(window.GNHost && window.GNHost.cue)) { setTimeout(watchMonty, 30); return; }
    if (!montySent && montyHold) window.GNHost.cue(montyHold);
    montySent = true;
  }
  watchMonty();

  function montyPreviewMode() {
    var host = location.hostname;
    var mode;
    if (host !== "localhost" && host !== "127.0.0.1") return "";
    mode = param("preview");
    if (mode === "host" || mode === "mid") return mode;
    return "";
  }
  function montyPlayers() {
    return { a: { name: "Sam", av: 0, joined: 1, score: 0 } };
  }
  var montyBeat = 0;
  function bootMonty(mode) {
    code = "PLAY";
    room = { game: "trivia", hostId: "a", players: montyPlayers(), trivia: { stage: "lobby", mode: "answer", attempt: 1, pack: "Quiz" } };
    window.__montyPreview = {
      lobby: function () {
        room.trivia = { stage: "lobby", mode: "answer", attempt: (room.trivia && room.trivia.attempt) || 1, pack: "Quiz" };
        render();
      },
      round1: function () {
        room.trivia = { stage: "round", mode: "answer", attempt: 2, rnd: 1, n: 0, rtitle: "Opening round", pack: "Quiz", total: 10, rkind: "mix" };
        render();
      },
      finalRound: function () {
        room.trivia = { stage: "wager", mode: "answer", attempt: 2, rnd: 5, n: 9, rtitle: "Final question", pack: "Quiz" };
        render();
      },
      timesUp: function () {
        if (!montyBeat) montyBeat = serverNow() - 800;
        room.trivia = {
          stage: "question", mode: "answer", attempt: 2, rnd: 2, n: 3, q: "What is two plus two?",
          pack: "Quiz", total: 10, open: false,
          timer: { status: "run", endsAt: montyBeat, remainMs: 0, len: 20000 }
        };
        render();
      }
    };
    if (mode === "mid") window.__montyPreview.round1();
    else render();
  }

  function boot() {
    if (montyPreviewMode()) { bootMonty(montyPreviewMode()); return; }
    if (window.GnSound) { window.GnSound.lofi("companions/trivia/lofi.mp3"); window.GnSound.music(true); }

    if (!window.firebase) {
      message("Couldn't load. Check the TV's internet, then reload.");
      return;
    }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) {
      var value = snap.val();
      offset = typeof value === "number" ? value : 0;
    });
    watchNet();
    startClock();
    var first = normalizeCode(param("room") || param("code"));
    var wantMenu = param("menu") === "1";
    /* ?pick=<game>: opened by tv-picker.html. Open a fresh room for that game. */
    var pick = param("pick");
    if (pick !== "trivia" && pick !== "blockbuster" && pick !== "take5tv" && pick !== "words" && pick !== "quiz" && pick !== "pursuit" && pick !== "likely" && pick !== "fibhunt") pick = "";
    message(first.length === 4 ? "Connecting…" : (NOINPUT && !wantMenu ? "Opening a room…" : (pick ? "Opening a room…" : "Opening the game menu…")));
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else if (pick) startPickedGame(pick);
      else if (NOINPUT && !wantMenu) openRoom();
      else showMenu();
    });
    auth.signInAnonymously().catch(function () {
      if (!started) message("Couldn't connect. Check the TV's internet, then reload.");
    });
  }

  boot();
})();
