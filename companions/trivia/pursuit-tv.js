/* Pursuit on the TV: the board, tokens, the card and everyone's pie.
   ES5 for Samsung Tizen (Chromium 56+): var/function only, SVG built with
   createElementNS. Camera zoom is one CSS transform on the board layer.
   tv.js calls PursuitTV.render(ctx) while trivia/mode is "pursuit".
   Data shape: see the Pursuit section in app.js. */
(function () {
  "use strict";
  var PB = window.PursuitBoard;
  var CATS = window.TRIVIA_CATEGORIES || [];
  var SVGNS = "http://www.w3.org/2000/svg";
  var SIZE = 1000;
  var HOP_MS = 230;
  var ZOOM = 1.25;
  var DIVIDER = "#f4efe6";
  var DIV_W = 3.2;
  var INK = "#120f19";
  var DARK = "#16121f";
  var built = "";
  var pts = [];
  var layers = {};
  var tokenEls = {};
  var shown = {};
  var moving = {};
  var mvSeen = "";
  var toastKey = "";
  var toastTimer = 0;
  var hlKey = "";
  var flyKey = "";
  var hubKey = "";
  var cardKey = "";
  var turnKey = "";
  var dieKey = "";
  var streakKey = "";
  var camKey = "";
  var camHold = "";
  var camTimer = 0;
  var goalShown = "";
  var goalTimer = 0;
  var followId = -1;

  /* Restart a one-shot CSS animation by re-adding its class. */
  function replay(node, base, extra) {
    if (!node) return;
    node.className = base;
    void node.offsetWidth;
    node.className = base + " " + extra;
  }

  function $(id) { return document.getElementById(id); }
  var heardOnce = false;
  function sfx(name, n) { if (heardOnce && window.GnSound && window.GnSound.play) window.GnSound.play(name, n); }
  function catInfo(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return null;
  }
  function el(tag, attrs, parent) {
    var node = document.createElementNS(SVGNS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }
  function setText(node, text) { if (node && node.textContent !== text) node.textContent = text; }
  function show(node, on) {
    if (!node) return;
    if (on) node.removeAttribute("hidden");
    else node.setAttribute("hidden", "");
  }
  function setClass(node, cls) { if (node && node.getAttribute("class") !== cls) node.setAttribute("class", cls); }
  function setTf(node, tf) {
    if (!node) return;
    node.style.webkitTransform = tf;
    node.style.transform = tf;
  }

  function boardOuterR() {
    var g = layers.geom;
    return g ? g.rim + 6 : SIZE * 0.496;
  }

  function fitBoard() {
    var main = document.querySelector(".tv-pu-main");
    var board = $("tv-pu-board");
    var side = document.querySelector(".tv-pu-side");
    var h, w, sideMin, px;
    if (!main || !board) return;
    h = main.clientHeight || 1;
    w = main.clientWidth || 1;
    sideMin = Math.max(280, Math.floor(w * 0.28));
    px = Math.floor(Math.min(h - 2, w - sideMin - 16));
    if (px < 120) px = 120;
    if (board.style.width !== px + "px") {
      board.style.width = px + "px";
      board.style.height = px + "px";
    }
    if (side) side.style.width = "";
  }

  function placeBanner() {
    var banner = $("tv-pu-goal-banner");
    var root = $("tv-pursuit");
    if (!banner || !root || banner.hasAttribute("hidden")) return;
    banner.style.left = "";
    banner.style.top = "";
    banner.style.right = "";
  }

  function hqIconR(tile) {
    return Math.min(62, (tile && tile.span ? tile.span : 100) * 0.58);
  }

  function dieSize(tile) {
    var span = tile && tile.span ? tile.span : 40;
    return Math.min(42, span * 0.78);
  }

  /* Light wedge, dark outline, tip toward the hub, visual centre on the tile. */
  function wedgeIcon(parent, x, y, r, ang) {
    var half = 0.72;
    var back = ang + Math.PI;
    var a1 = back - half;
    var a2 = back + half;
    var reach = (2 * r * Math.sin(half)) / (3 * half);
    var tipX = x + Math.cos(ang) * reach;
    var tipY = y + Math.sin(ang) * reach;
    el("path", {
      "class": "pu-hq-glyph",
      d: "M" + tipX + " " + tipY +
        "L" + (tipX + r * Math.cos(a1)) + " " + (tipY + r * Math.sin(a1)) +
        "A" + r + " " + r + " 0 0 1 " + (tipX + r * Math.cos(a2)) + " " + (tipY + r * Math.sin(a2)) + "Z",
      fill: "#fff8ee",
      stroke: INK,
      "stroke-width": Math.max(2.6, r * 0.07),
      "stroke-linejoin": "round"
    }, parent);
  }

  function dieIcon(parent, x, y, s) {
    var h = s / 2;
    var p = s * 0.22;
    el("rect", {
      x: x - h, y: y - h, width: s, height: s, rx: s * 0.18,
      fill: "#f3efe4", stroke: INK, "stroke-width": Math.max(2.4, s * 0.08)
    }, parent);
    el("circle", { cx: x - p, cy: y - p, r: s * 0.08, fill: INK }, parent);
    el("circle", { cx: x + p, cy: y - p, r: s * 0.08, fill: INK }, parent);
    el("circle", { cx: x, cy: y, r: s * 0.08, fill: INK }, parent);
    el("circle", { cx: x - p, cy: y + p, r: s * 0.08, fill: INK }, parent);
    el("circle", { cx: x + p, cy: y + p, r: s * 0.08, fill: INK }, parent);
  }

  function hubMark(parent, c, r) {
    var k, a0, a1, x0, y0, x1, y1, cat;
    for (k = 0; k < 6; k++) {
      a0 = -Math.PI / 2 + k * Math.PI / 3 - Math.PI / 6 + 0.06;
      a1 = a0 + Math.PI / 3 - 0.12;
      x0 = c + r * Math.cos(a0);
      y0 = c + r * Math.sin(a0);
      x1 = c + r * Math.cos(a1);
      y1 = c + r * Math.sin(a1);
      cat = catInfo(["movies", "geo", "science", "music", "tv", "wild"][k]);
      el("path", {
        d: "M" + c + " " + c + "L" + x0 + " " + y0 + "A" + r + " " + r + " 0 0 1 " + x1 + " " + y1 + "Z",
        fill: cat ? cat.color : "#3a3150"
      }, parent);
    }
    el("circle", { cx: c, cy: c, r: r * 0.34, fill: DARK, stroke: DIVIDER, "stroke-width": 2 }, parent);
  }

  function tileFill(sp) {
    var cat;
    if (sp.kind === "hub") return DARK;
    if (sp.kind === "again") return "#f3efe4";
    cat = catInfo(sp.cat);
    return cat ? cat.color : "#3a3150";
  }

  /* Draw the board once per length; later renders only move tokens and
     highlights. */
  function buildBoard(svg, board, key) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    pts = PB.layout(board, SIZE);
    tokenEls = {};
    shown = {};
    moving = {};
    var G = PB.geom(board, SIZE);
    var c = G.cx;
    var base = el("g", { "class": "pu-base" }, svg);
    var spaces, labels, i, tile, sp, node, cat, lab, nameW, fs, ang;
    var minSpan = 999;
    el("circle", { cx: c, cy: c, r: G.rim + 2, fill: DARK }, base);
    spaces = el("g", { "class": "pu-spaces" }, svg);
    for (i = 0; i < G.tiles.length; i++) {
      tile = G.tiles[i];
      sp = board.spaces[tile.id];
      node = el("path", {
        id: "pu-tile-" + tile.id,
        "class": "pu-tile" + (sp.kind === "hub" ? " pu-hub" : "") + (sp.kind === "hq" ? " is-hq" : ""),
        d: tile.d,
        fill: tileFill(sp),
        stroke: DIVIDER,
        "stroke-width": DIV_W,
        "stroke-linejoin": "round"
      }, spaces);
      if (sp.kind === "hub") node.setAttribute("id", "pu-hub");
      if (tile.span < minSpan) minSpan = tile.span;
    }
    el("circle", { cx: c, cy: c, r: G.rim, fill: "none", stroke: "#f5c518", "stroke-width": 8 }, svg);
    layers.hl = el("g", { "class": "pu-hl" }, svg);
    layers.paths = el("g", { "class": "pu-paths" }, svg);
    layers.icons = el("g", { "class": "pu-icons" }, svg);
    for (i = 0; i < G.tiles.length; i++) {
      tile = G.tiles[i];
      sp = board.spaces[tile.id];
      if (sp.kind === "hq") {
        wedgeIcon(layers.icons, tile.cx, tile.cy, hqIconR(tile), Math.atan2(c - tile.cy, c - tile.cx));
      } else if (sp.kind === "again") {
        dieIcon(layers.icons, tile.cx, tile.cy, dieSize(tile));
      } else if (sp.kind === "hub") {
        layers.hubMark = el("g", { "class": "pu-hub-mark" }, layers.icons);
        hubMark(layers.hubMark, c, G.hub * 0.78);
      }
    }
    labels = el("g", { "class": "pu-labels" }, svg);
    for (i = 0; i < 6; i++) {
      cat = catInfo(board.spaces[board.hqs[i]].cat);
      ang = -Math.PI / 2 + i * Math.PI / 3;
      lab = PB.labelSpot(SIZE, c, G.rIn, cat ? cat.id : "", cat ? cat.name : "", ang);
      fs = lab.fs;
      nameW = cat ? cat.name.length * fs * 0.58 : 0;
      el("rect", {
        x: lab.x - (nameW + lab.swatch + 8) / 2,
        y: lab.y - lab.swatch,
        width: lab.swatch * 2,
        height: lab.swatch * 2,
        rx: 3,
        fill: cat ? cat.color : "#f7f2ea",
        stroke: INK,
        "stroke-width": 1.8
      }, labels);
      node = el("text", {
        x: lab.x - (nameW + lab.swatch + 8) / 2 + lab.swatch * 2 + 6 + nameW / 2,
        y: lab.y + fs * 0.35,
        "text-anchor": "middle",
        "font-size": fs,
        "font-weight": 800,
        fill: "#f7f2ea"
      }, labels);
      node.textContent = cat ? cat.name : "";
    }
    layers.tokens = el("g", { "class": "pu-tokens" }, svg);
    layers.geom = G;
    layers.tiles = G.tiles;
    layers.r = Math.max(12, minSpan * 0.34);
    built = key;
    hlKey = "";
  }

  function tokenRad(board, id, count, active) {
    var tile = layers.tiles && layers.tiles[id];
    return PB.pawnRadius(tile, count || 1, !!active);
  }

  function tokenSpot(board, id, idx, count, pid, turn) {
    var p = pts[id] || pts[board.hub];
    var tile = layers.tiles && layers.tiles[id];
    var hub = board.spaces[id] && board.spaces[id].kind === "hub";
    var rad, ang, ax, ay, step, mid, room, tok, act, hubR;
    if (count <= 1) return { x: p.x, y: p.y };
    if (hub) {
      hubR = layers.geom ? layers.geom.hub : 100;
      tok = tokenRad(board, id, count, false);
      act = tokenRad(board, id, count, true);
      rad = Math.max(tok + 2, hubR - act - 7);
      ang = -Math.PI / 2 + (idx / count) * 2 * Math.PI;
      return { x: p.x + rad * Math.cos(ang), y: p.y + rad * Math.sin(ang) };
    }
    ang = Math.atan2((tile ? tile.cy : p.y) - SIZE / 2, (tile ? tile.cx : p.x) - SIZE / 2);
    if (!tile || tile.stack !== "radial") ang += Math.PI / 2;
    ax = Math.cos(ang);
    ay = Math.sin(ang);
    tok = tokenRad(board, id, count, false);
    act = tokenRad(board, id, count, true);
    room = tile && tile.pack ? tile.pack / 2 - 2 : 40;
    step = Math.max(tok, act) * 2 + 5;
    if (step * (count - 1) / 2 > room) step = room * 2 / (count - 1);
    mid = (count - 1) / 2;
    return { x: p.x + ax * (idx - mid) * step, y: p.y + ay * (idx - mid) * step };
  }

  function placeToken(pid, x, y, bounce) {
    var g = tokenEls[pid];
    if (!g) return;
    var tf = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
    if (g.at === tf) return;
    g.at = tf;
    g.g.style.webkitTransform = tf;
    g.g.style.transform = tf;
    if (bounce) {
      setClass(g.body, "pu-tk");
      void g.body.getBoundingClientRect();
      setClass(g.body, "pu-tk is-hop");
    }
  }

  function hop(board, pid, path, done) {
    var i = 0;
    var key = built;
    moving[pid] = true;
    function next() {
      if (built !== key || !tokenEls[pid]) { moving[pid] = false; return; }
      if (i >= path.length) { moving[pid] = false; done(); return; }
      var p = pts[path[i]];
      if (p) {
        placeToken(pid, p.x, p.y, true);
        followId = path[i];
        setCam(true, [{ x: p.x, y: p.y }]);
        sfx("tick");
      }
      i += 1;
      setTimeout(next, HOP_MS);
    }
    next();
  }

  function paintTokens(board, rows, P, turn, players) {
    var pos = P.pos || {};
    var layer = layers.tokens;
    var keep = {};
    var at = {};
    var order = [];
    rows.forEach(function (row) {
      var id = typeof pos[row.pid] === "number" && PB.valid(board, pos[row.pid]) ? pos[row.pid] : board.hub;
      keep[row.pid] = id;
      if (!at[id]) at[id] = [];
      at[id].push(row.pid);
      order.push(row);
    });
    Object.keys(tokenEls).forEach(function (pid) {
      if (!keep.hasOwnProperty(pid)) {
        layer.removeChild(tokenEls[pid].g);
        delete tokenEls[pid];
        delete shown[pid];
      }
    });
    order.forEach(function (row) {
      var g = tokenEls[row.pid];
      var mine = row.pid === turn;
      var group = (at[keep[row.pid]] || []).length;
      var rad = tokenRad(board, keep[row.pid], group, mine);
      if (!g) {
        var wrap = el("g", { "class": "pu-token is-new" }, layer);
        var body = el("g", { "class": "pu-tk" }, wrap);
        g = {
          g: wrap,
          body: body,
          ring: el("circle", { r: rad + 4.2, fill: "none", stroke: "#ffffff", "stroke-width": 3.4, "class": "pu-turn-ring" }, body),
          dot: el("circle", { r: rad, stroke: INK, "stroke-width": 3.2 }, body)
        };
        g.ini = el("text", { x: 0, y: rad * 0.38, "text-anchor": "middle", "font-size": Math.round(rad * 1.15), "font-weight": 800, fill: "#120f19" }, body);
        tokenEls[row.pid] = g;
        /* First placement jumps straight there; later moves glide. */
        (function (node) { setTimeout(function () { node.setAttribute("class", node.getAttribute("class").replace(" is-new", "")); }, 80); })(wrap);
      }
      g.dot.setAttribute("r", rad);
      g.dot.setAttribute("fill", row.color);
      g.dot.setAttribute("stroke", INK);
      g.dot.setAttribute("stroke-width", mine ? 3.6 : 3);
      g.ring.setAttribute("r", rad + 4.4);
      g.ring.setAttribute("stroke-width", mine ? 4.2 : 3.2);
      g.ring.setAttribute("stroke-opacity", "1");
      setText(g.ini, String(row.name || "?").charAt(0).toUpperCase());
      g.ini.setAttribute("font-size", Math.round(rad * 1.2));
      g.ini.setAttribute("y", rad * 0.4);
      setClass(g.g, "pu-token" + (/ is-new/.test(g.g.getAttribute("class") || "") ? " is-new" : "") + (mine ? " is-turn" : "") + (row.off ? " is-off" : "") + (group > 1 ? " is-stack" : ""));
      g.ring.setAttribute("stroke", "#ffffff");
    });
    if (layers.hubMark) {
      var hubBusy = false;
      Object.keys(keep).forEach(function (pid) { if (keep[pid] === board.hub) hubBusy = true; });
      layers.hubMark.setAttribute("display", hubBusy ? "none" : "inline");
    }
    /* The turn token is drawn last so it sits on top. */
    if (tokenEls[turn] && layer.lastChild !== tokenEls[turn].g) layer.appendChild(tokenEls[turn].g);
    var mv = P.mv && typeof P.mv.p === "string" ? P.mv : null;
    var mvKey = mv ? mv.u + ":" + mv.p + ":" + keep[mv.u] : "";
    Object.keys(keep).forEach(function (pid) {
      if (moving[pid]) return;
      var id = keep[pid];
      var list = at[id];
      var spot = tokenSpot(board, id, list.indexOf(pid), list.length, pid, turn);
      var path = mv && mv.u === pid && mvKey !== mvSeen ? mv.p.split(".").map(Number) : null;
      if (path && path.length && path[path.length - 1] === id && typeof shown[pid] === "number" && shown[pid] !== id) {
        mvSeen = mvKey;
        shown[pid] = id;
        hop(board, pid, path, function () {
          var now = at[id] || [pid];
          var s2 = tokenSpot(board, id, Math.max(0, now.indexOf(pid)), now.length, pid, turn);
          placeToken(pid, s2.x, s2.y);
        });
        return;
      }
      if (mv && mv.u === pid) mvSeen = mvKey;
      shown[pid] = id;
      placeToken(pid, spot.x, spot.y);
    });
    followId = keep[turn];
  }

  function iconPad(id) {
    var tile = layers.tiles && layers.tiles[id];
    var span = tile ? tile.span : 36;
    if (!tile) return 14;
    if (tile.kind === "hq") return hqIconR(tile) + 8;
    if (tile.kind === "again") return dieSize(tile) * 0.72 + 8;
    if (tile.kind === "hub") return (layers.geom ? layers.geom.hub * 0.78 : 78) + 8;
    return 12;
  }

  function drawArrow(layer, x1, y1, x2, y2, color) {
    var ang = Math.atan2(y2 - y1, x2 - x1);
    var back = 22;
    var tipX = x2;
    var tipY = y2;
    el("polygon", {
      points: tipX + "," + tipY + " " + (tipX - back * Math.cos(ang) + 11 * Math.cos(ang + 1.57)) + "," +
        (tipY - back * Math.sin(ang) + 11 * Math.sin(ang + 1.57)) + " " +
        (tipX - back * Math.cos(ang) + 11 * Math.cos(ang - 1.57)) + "," +
        (tipY - back * Math.sin(ang) + 11 * Math.sin(ang - 1.57)),
      fill: color,
      stroke: INK,
      "stroke-width": 2.4
    }, layer);
  }

  function drawPath(layer, ids, color) {
    if (!ids || ids.length < 2) return;
    var d = "";
    var i, p, prev, ang, pad, endX, endY, lastId;
    lastId = ids[ids.length - 1];
    for (i = 0; i < ids.length; i++) {
      p = pts[ids[i]];
      if (!p) continue;
      if (i === ids.length - 1) {
        prev = pts[ids[i - 1]];
        if (!prev) continue;
        ang = Math.atan2(p.y - prev.y, p.x - prev.x);
        pad = iconPad(lastId);
        endX = p.x - Math.cos(ang) * pad;
        endY = p.y - Math.sin(ang) * pad;
        d += (d ? "L" : "M") + endX + " " + endY;
      } else {
        d += (d ? "L" : "M") + p.x + " " + p.y;
      }
    }
    if (!d) return;
    el("path", { d: d, fill: "none", stroke: "#120f19", "stroke-width": 12.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, layer);
    el("path", { d: d, fill: "none", stroke: color, "stroke-width": 6.1, "stroke-linecap": "round", "stroke-linejoin": "round" }, layer);
    prev = pts[ids[ids.length - 2]];
    p = pts[lastId];
    if (prev && p) {
      ang = Math.atan2(p.y - prev.y, p.x - prev.x);
      pad = iconPad(lastId);
      drawArrow(layer, prev.x, prev.y, p.x - Math.cos(ang) * pad, p.y - Math.sin(ang) * pad, color);
    }
  }

  function paintHighlights(board, P, stage, color, cat, turn, have, pos) {
    var marks = stage === "pmove" ? PB.moveMarks(board, P.opts) : { lands: [], paths: [] };
    var ids = marks.lands.slice();
    var hubIds = [];
    var fullPid = "";
    var i, pid, path;
    if (stage === "pcard" && typeof P.sp === "number" && PB.valid(board, P.sp) && ids.indexOf(P.sp) === -1) ids.push(P.sp);
    if (PB.hasAll(have)) {
      fullPid = turn;
    } else {
      for (pid in pos) if (pos.hasOwnProperty(pid) && PB.hasAll((lastTriviaWedges || {})[pid] || {})) { fullPid = pid; break; }
    }
    if (fullPid) {
      path = PB.hubPath(board, typeof pos[fullPid] === "number" ? pos[fullPid] : board.hub);
      hubIds = path;
    }
    var key = ids.join(",") + ":" + color + ":" + (cat || "") + ":" + hubIds.join(".") + ":" + stage;
    if (key === hlKey) return;
    hlKey = key;
    var pathLayer = layers.paths;
    var layer = layers.hl;
    while (pathLayer.firstChild) pathLayer.removeChild(pathLayer.firstChild);
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    if (hubIds.length > 1) drawPath(pathLayer, hubIds, "#f5c518");
    for (i = 0; i < marks.paths.length; i++) {
      var walk = [typeof pos[turn] === "number" ? pos[turn] : board.hub].concat(marks.paths[i].path);
      var land = board.spaces[marks.paths[i].s];
      var info = land ? catInfo(land.cat) : null;
      drawPath(pathLayer, walk, info && info.color ? info.color : (color || "#ffffff"));
    }
    if (ids.length && layers.tiles) {
      layers.tiles.forEach(function (tile) {
        if (ids.indexOf(tile.id) !== -1) return;
        el("path", { d: tile.d, fill: "#0b0912", "fill-opacity": 0.42, stroke: "none" }, layer);
      });
    }
    ids.forEach(function (id) {
      var tile = layers.tiles && layers.tiles[id];
      var sp = board.spaces[id];
      var info = sp ? catInfo(sp.cat) : null;
      var glow = info && info.color ? info.color : (sp && sp.kind === "again" ? "#f5c518" : (color || "#ffffff"));
      if (!tile) return;
      el("path", {
        "class": "pu-spot",
        d: tile.d,
        fill: "none",
        stroke: glow,
        "stroke-width": 14,
        "stroke-linejoin": "round"
      }, layer);
      el("path", {
        d: tile.d,
        fill: "none",
        stroke: "#fff8ee",
        "stroke-width": 5,
        "stroke-linejoin": "round"
      }, layer);
    });
  }

  function optLabel(board, o, have) {
    var sp = board.spaces[o.s];
    if (!sp) return "";
    var cat = catInfo(sp.cat);
    if (sp.kind === "hub") return PB.hasAll(have) ? "the hub for the final" : "the hub";
    if (sp.kind === "again") return "roll again";
    if (sp.kind === "hq") return cat.name + (have[sp.cat] === true ? " HQ" : " HQ wedge");
    return cat.name;
  }

  function piesHtml(ctx, rows, trivia, turn) {
    return rows.map(function (row) {
      var have = (trivia.wedges || {})[row.pid] || {};
      var who = row.members ? row.members.map(function (m) { return m.name; }).join(", ") : "";
      return '<li class="tv-pu-player' + (row.pid === turn ? " is-turn" : "") + (row.off ? " is-off" : "") + (row.members ? " is-team" : "") + '" data-u="' + ctx.esc(row.pid) + '"' +
        (row.members ? ' style="border-left-color:' + row.color + '"' : "") + ">" +
        ctx.avatarHtml(row, "tv-pu-av") + '<span class="tv-pu-name">' + ctx.esc(row.name) +
        (who ? '<span class="tv-pu-members">' + ctx.esc(who) + "</span>" : "") + "</span>" +
        '<span class="tv-pu-pie-wrap">' + PB.pieSvg(have, CATS, "tv-pu-pie") + "</span></li>";
    }).join("");
  }

  function camFrame(side, outerPx, z, cx, cy, points) {
    var tx = side / 2 - (cx / SIZE * side) * z;
    var ty = side / 2 - (cy / SIZE * side) * z;
    var i, p, sx, sy, pad, fitted;
    pad = 18;
    fitted = true;
    for (i = 0; i < points.length; i++) {
      p = points[i];
      sx = (p.x / SIZE * side) * z + tx;
      sy = (p.y / SIZE * side) * z + ty;
      if (sx < pad || sy < pad || sx > side - pad || sy > side - pad) fitted = false;
    }
    return { tx: tx, ty: ty, covered: z <= 1.001, fitted: fitted, outerPx: outerPx };
  }

  function setCam(zoomOn, points) {
    var board = $("tv-pu-board");
    var cam = $("tv-pu-cam");
    var w, h, side, z, i, p, minX, minY, maxX, maxY;
    var cx, cy, frame, tf, span;
    if (!board || !cam) return;
    w = board.clientWidth || 1;
    h = board.clientHeight || 1;
    side = w < h ? w : h;
    if (!zoomOn || !points || !points.length) {
      setTf(cam, "translate(0px,0px) scale(1)");
      camKey = "full";
      return;
    }
    minX = SIZE; minY = SIZE; maxX = 0; maxY = 0;
    for (i = 0; i < points.length; i++) {
      p = points[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    cx = (minX + maxX) / 2;
    cy = (minY + maxY) / 2;
    span = Math.max(maxX - minX, maxY - minY) + 160;
    z = Math.min(ZOOM, (SIZE - 24) / Math.max(span, 1));
    frame = camFrame(side, boardOuterR() / SIZE * side, z, cx, cy, points);
    /* Zoom only when the whole board still fits and every focus tile stays inside. */
    if (z < 1.08 || z > ZOOM || !frame.fitted || boardOuterR() * z > SIZE / 2 - 4) {
      setTf(cam, "translate(0px,0px) scale(1)");
      camKey = "full";
      return;
    }
    tf = "translate(" + Math.round(frame.tx) + "px," + Math.round(frame.ty) + "px) scale(" + z.toFixed(3) + ")";
    setTf(cam, tf);
    camKey = "z:" + Math.round(cx) + ":" + Math.round(cy);
  }

  function aimCam(board, stage, turn, pos, between, lands) {
    var id = typeof pos[turn] === "number" && PB.valid(board, pos[turn]) ? pos[turn] : board.hub;
    var p = pts[id] || pts[board.hub];
    var points = [{ x: p.x, y: p.y }];
    var i, lp, key;
    if (lands) for (i = 0; i < lands.length; i++) {
      lp = pts[lands[i]];
      if (lp) points.push({ x: lp.x, y: lp.y });
    }
    key = (between ? "full:" : "z:") + turn + ":" + stage + ":" + id + ":" + (lands ? lands.join(",") : "");
    if (camHold === key) return;
    camHold = key;
    clearTimeout(camTimer);
    if (between) {
      setCam(false);
      return;
    }
    setCam(true, points);
  }

  /* A wedge just won: a coloured wedge flies from its HQ on the board to
     the winner's pie, which then pops. A transform transition (prefixed)
     keeps it smooth on old TVs; without a pie on screen it is skipped. */
  function flyWedge(board, spId, unit, color) {
    var svg = $("tv-pu-svg");
    var pies = $("tv-pu-pies");
    var li = null;
    var p = pts[spId];
    var sx, sy, box, to, w, dx, dy, ctm, pt;
    if (pies) for (var i = 0; i < pies.children.length; i++) if (pies.children[i].getAttribute("data-u") === unit) li = pies.children[i];
    if (!svg || !li || !p) return;
    if (svg.getScreenCTM && svg.createSVGPoint) {
      ctm = svg.getScreenCTM();
      pt = svg.createSVGPoint();
      pt.x = p.x;
      pt.y = p.y;
      pt = pt.matrixTransform(ctm);
      sx = pt.x;
      sy = pt.y;
    } else {
      box = svg.getBoundingClientRect();
      sx = box.left + p.x / SIZE * box.width;
      sy = box.top + p.y / SIZE * box.height;
    }
    to = li.getBoundingClientRect();
    w = document.createElement("div");
    w.className = "tv-pu-fly";
    w.style.background = color;
    w.style.left = Math.round(sx - 22) + "px";
    w.style.top = Math.round(sy - 22) + "px";
    document.body.appendChild(w);
    dx = Math.round(to.right - 60) - Math.round(sx - 22);
    dy = Math.round(to.top + to.height / 2 - 22) - Math.round(sy - 22);
    setTimeout(function () {
      w.className = "tv-pu-fly is-going";
      var tf = "translate(" + dx + "px," + dy + "px) rotate(360deg) scale(0.8)";
      w.style.webkitTransform = tf;
      w.style.transform = tf;
    }, 40);
    setTimeout(function () {
      if (w.parentNode) w.parentNode.removeChild(w);
      var now = null;
      var list = $("tv-pu-pies");
      if (list) for (var j = 0; j < list.children.length; j++) if (list.children[j].getAttribute("data-u") === unit) now = list.children[j];
      if (!now) return;
      now.className += " is-pop";
      setTimeout(function () { now.className = now.className.replace(/ is-pop/g, ""); }, 700);
    }, 1100);
  }

  function toast(text, color, key) {
    var node = $("tv-pu-toast");
    if (!node || toastKey === key) return;
    toastKey = key;
    setText(node, text);
    node.style.background = color || "#f5c518";
    show(node, true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { show(node, false); }, 4200);
  }

  function nameOf(players, pid) {
    for (var i = 0; i < players.length; i++) if (players[i].pid === pid) return players[i].name;
    return "Someone";
  }

  function anyFull(units, wedges) {
    var i;
    for (i = 0; i < units.length; i++) if (PB.hasAll((wedges || {})[units[i].pid] || {})) return units[i].pid;
    return "";
  }

  function paintGoal(anyFullId, stage, step) {
    var line = $("tv-pu-goal");
    var banner = $("tv-pu-goal-banner");
    var copy = PB.goalCopy(!!anyFullId);
    var startKey;
    setText(line, anyFullId ? copy : "Goal: 6 wedges, then the center.");
    setText(banner, copy);
    startKey = "g:" + (step || 0) + ":" + copy;
    if (stage !== "over" && goalShown !== startKey && (step || 0) <= 1) {
      goalShown = startKey;
      banner.className = "tv-pu-goal-banner";
      show(banner, true);
      show(line, false);
      clearTimeout(goalTimer);
      placeBanner();
      goalTimer = setTimeout(function () {
        banner.className = "tv-pu-goal-banner is-out";
        setTimeout(function () {
          show(banner, false);
          banner.className = "tv-pu-goal-banner";
          show(line, true);
        }, 400);
      }, 3000);
    } else if ((step || 0) > 1) {
      show(banner, false);
      show(line, true);
    } else {
      show(line, banner.hasAttribute("hidden"));
    }
  }

  var lastTriviaWedges = {};

  function render(ctx) {
    if (!PB) return;
    var room = ctx.room;
    var trivia = room.trivia || {};
    var stage = trivia.stage || "lobby";
    var P = trivia.pursuit || {};
    var board = PB.build(P.len);
    var svg = $("tv-pu-svg");
    ctx.screen("tv-pursuit");
    /* Classic Six recolours the spaces, so the board is rebuilt for it. */
    var key = board.len + ":" + (P.cset === "six" ? "six" : "");
    if (built !== key || !svg.firstChild) buildBoard(svg, board, key);
    var players = ctx.playerRows(room.players).map(function (row) {
      return { pid: row.pid, name: row.name, off: row.off, av: row.av, joined: row.joined, color: ctx.avatarColor(row) };
    });
    players.sort(function (a, b) { return (a.joined - b.joined) || (a.pid < b.pid ? -1 : 1); });
    /* Teams share one token and one pie: the units are the teams. */
    var teamN = [2, 3, 4].indexOf(P.teams) !== -1 ? P.teams : 0;
    var units = !teamN ? players : PB.units(players, teamN, P.team || {}).map(function (u, ui) {
      return { pid: u.id, name: u.team.name, off: u.off, av: u.team.av, joined: ui, color: u.team.color, members: u.members };
    });
    var everyone = units.concat(players);
    var turn = trivia.turn;
    var who = nameOf(everyone, turn);
    var have = (trivia.wedges || {})[turn] || {};
    var full = PB.hasAll(have);
    lastTriviaWedges = trivia.wedges || {};
    paintTokens(board, units, P, turn, units);
    var turnColor = "#ffffff";
    for (var uc = 0; uc < units.length; uc++) if (units[uc].pid === turn) turnColor = units[uc].color;
    var boardPx = $("tv-pu-board") ? $("tv-pu-board").clientWidth : 0;
    fitBoard();
    if ($("tv-pu-board") && $("tv-pu-board").clientWidth !== boardPx) camHold = "";
    paintHighlights(board, P, stage, turnColor, trivia.cat, turn, have, P.pos || {});
    var hub = $("pu-hub");
    if (hub) hub.setAttribute("class", (full && (stage === "proll" || stage === "pmove")) || P.fin ? "pu-hub is-hot" : "pu-hub");
    var fullId = anyFull(units, trivia.wedges);
    paintGoal(fullId, stage, trivia.step);
    var last = P.last || null;
    var between = !!(last && last.ok === false && stage === "proll");
    if ((trivia.step || 0) <= 1 && stage === "proll") between = true;
    aimCam(board, stage, turn, P.pos || {}, between, stage === "pmove" ? PB.moveMarks(board, P.opts).lands : null);

    var kicker = "Pursuit \u00b7 " + (board.len === "quick" ? "Quick board" : "Classic board") + (teamN ? " \u00b7 " + teamN + " teams" : "") + (P.cset === "six" ? " \u00b7 Classic Six" : "");
    var title = "";
    var sub = "";
    var die = null;
    var card = false;
    var cardCat = catInfo(trivia.cat);
    var answer = "";
    var cardNote = "";
    var choices = null;
    lastCtx = ctx;
    if (stage === "proll") {
      title = who + "'s turn";
      sub = full ? "Every wedge! Now an exact roll into the hub." : "";
      if (last && last.again) sub = "Roll-again space! " + sub;
      if (last && typeof last.ok === "boolean" && trivia.q) {
        card = true;
        answer = trivia.answer || "";
        cardNote = last.ok ? "Right!" : last.p ? "Not quite" : "Time\u2019s up";
        if (!last.ok) sub = nameOf(everyone, last.u) + (last.p ? " picked " + last.p + ". " : " ran out of time. ") + who + " rolls next.";
        else sub = "Right! " + who + " keeps rolling.";
      }
      if (last && last.skip) sub = nameOf(everyone, last.u) + "'s turn was skipped. " + sub;
      if (last && last.w) {
        var wc = catInfo(last.w);
        toast(nameOf(everyone, last.u) + " earns the " + (wc ? wc.name : "") + " wedge!", wc ? wc.color : null, "w:" + trivia.step);
        if (flyKey !== "w:" + trivia.step) {
          var flyFirst = flyKey === "";
          flyKey = "w:" + trivia.step;
          /* Not on a fresh page load: only when it just happened. */
          if (!flyFirst) {
            var flyU = last.u;
            var flySp = P.sp;
            var flyC = wc ? wc.color : "#f5c518";
            setTimeout(function () { flyWedge(board, flySp, flyU, flyC); }, 60);
            sfx("ding", 2);
          }
        }
      }
    } else if (stage === "pmove") {
      title = who + " rolled";
      die = typeof P.die === "number" ? P.die : null;
      var labels = [];
      for (var i = 0; i < 3; i++) if (P.opts && P.opts[i]) labels.push(optLabel(board, P.opts[i], have));
      sub = labels.length ? labels.join(", ") : "Choosing where to land";
    } else if (stage === "pcard") {
      title = P.fin ? "Final question for " + who + "!" : who + "'s question";
      var lockedIn = false;
      for (var lk in (trivia.locked || {})) if ((trivia.who || {})[lk]) lockedIn = true;
      sub = trivia.paused ? "Paused" : lockedIn ? "Locked in!" : trivia.open ? who + " is answering" : "Time's up";
      card = true;
      choices = trivia.choices || null;
      var sp = board.spaces[P.sp];
      if (sp && sp.kind === "hq" && have[sp.cat] !== true) cardNote = "HQ \u00b7 wedge question";
      if (P.fin) cardNote = "Right wins the game";
    } else if (stage === "pcat") {
      title = P.fin ? who + " made it to the hub!" : who + " is in the hub";
      sub = P.fin ? nameOf(everyone, P.picker) + " picks the final category" : who + " picks any category";
      if (P.fin && !P.picker) {
        /* Everyone else votes on the final category. */
        var voters = 0;
        var voted = 0;
        units.forEach(function (u) {
          if (u.pid === turn) return;
          (u.members || [u]).forEach(function (m) {
            if (m.off) return;
            voters += 1;
            var v = P.fvote && P.fvote[m.pid];
            if (v && v.k === trivia.step) voted += 1;
          });
        });
        sub = "Everyone else votes on the final category · " + voted + " of " + voters + " voted";
      }
      if (P.fin && hubKey !== "hub:" + trivia.step) {
        hubKey = "hub:" + trivia.step;
        toast("Into the hub! One question from winning", "#f5c518", "hub:" + trivia.step);
      }
    }
    if (flyKey === "") flyKey = "seen";
    var turnU = null;
    for (var tu = 0; tu < units.length; tu++) if (units[tu].pid === turn) turnU = units[tu];
    var turnEl = $("tv-pu-turn");
    var turnOn = !!turnU && stage !== "over";
    show(turnEl, turnOn);
    if (turnOn) {
      setText($("tv-pu-turn-tk"), String(turnU.name || "?").charAt(0).toUpperCase());
      setText($("tv-pu-turn-name"), turnU.name + "\u2019s turn");
      turnEl.style.background = turnU.color;
      if (turnKey !== turn) {
        var firstTurn = !turnKey;
        turnKey = turn;
        replay(turnEl, "tv-pu-turn", "is-new");
        if (!between && !firstTurn) {
          setCam(false);
          camHold = "";
          camTimer = setTimeout(function () { aimCam(board, stage, turn, P.pos || {}, false, stage === "pmove" ? PB.moveMarks(board, P.opts).lands : null); }, 700);
        } else if (!between) {
          aimCam(board, stage, turn, P.pos || {}, false, stage === "pmove" ? PB.moveMarks(board, P.opts).lands : null);
        }
      }
    }
    if (stage === "proll") title = full ? "Head for the hub" : last && typeof last.ok === "boolean" ? (last.ok ? "Right! Roll again" : "Next up") : "Time to roll";
    else if (stage === "pmove") title = "Rolled a " + (die === null ? "" : die) + ": pick a space";
    else if (stage === "pcard") title = P.fin ? "Final question!" : "Question time";
    var streak = P.streak && typeof P.streak.n === "number" && P.streak.n >= 3 && P.streak.u === turn ? P.streak.n : 0;
    var streakEl = $("tv-pu-streak");
    show(streakEl, !!streak && !trivia.paused);
    if (streak) setText(streakEl, streak + " in a row");
    if (streak && streakKey !== turn + ":" + streak) { streakKey = turn + ":" + streak; replay(streakEl, "tv-pu-streak", "is-flash"); }
    if (!streak) streakKey = "";
    if (trivia.paused) sub = "Paused";
    setText($("tv-pu-kicker"), kicker);
    setText($("tv-pu-title"), title);
    setText($("tv-pu-sub"), sub);
    var dieEl = $("tv-pu-die");
    show(dieEl, die !== null);
    if (die !== null) setText(dieEl, String(die));
    if (die !== null && dieKey !== trivia.step + ":" + die) { dieKey = trivia.step + ":" + die; replay(dieEl, "tv-pu-die", "is-roll"); }
    var cardEl = $("tv-pu-card");
    show(cardEl, card);
    var puRoot = $("tv-pursuit");
    if (puRoot) {
      setClass(puRoot, "tv-panel tv-pu" + (card ? " is-card" : "") + (card && answer ? " is-reveal" : "") + (cardCat ? " has-cat" : ""));
      if (cardCat) puRoot.style.setProperty("--pu-cat", cardCat.color);
    }
    var ck = !card ? "" : answer ? "a:" + trivia.q + ":" + (last && last.ok) : "q:" + trivia.q;
    if (ck !== cardKey) {
      var wasQ = cardKey === "q:" + trivia.q;
      cardKey = ck;
      if (card && !answer) replay(cardEl, "tv-pu-card", "is-flip");
      else if (card) {
        replay(cardEl, "tv-pu-card", (wasQ ? "" : "is-flip ") + (last && last.ok ? "is-right" : "is-wrong"));
        sfx(last && last.ok ? "correct" : "wrong");
      }
    }
    if (card) {
      var band = $("tv-pu-cat");
      setText(band, (cardCat ? cardCat.name : "") + (cardNote ? "  \u00b7  " + cardNote : ""));
      band.style.background = cardCat ? cardCat.color : "#3a3150";
      band.style.color = cardCat ? cardCat.ink : "#f7f2ea";
      var q = String(trivia.q || "");
      var qEl = $("tv-pu-q");
      setText(qEl, q);
      setClass(qEl, "tv-pu-q" + (q.length > 150 ? " is-long" : q.length > 90 ? " is-mid" : ""));
      var aEl = $("tv-pu-a");
      show(aEl, !!answer);
      setText(aEl, answer ? "Answer: " + answer : "");
    }
    var chEl = $("tv-pu-choices");
    var chHtml = "";
    if (card && choices) {
      for (var ci = 0; ci < 4; ci++) {
        var ct = choices[ci] || choices[String(ci)];
        if (typeof ct === "string") chHtml += '<li class="tv-pu-choice"><b>' + "ABCD".charAt(ci) + "</b> " + ctx.esc(ct) + "</li>";
      }
    }
    if (chEl) {
      if (chEl.__html !== chHtml) { chEl.innerHTML = chHtml; chEl.__html = chHtml; }
      show(chEl, !!chHtml);
    }
    tickTime();
    heardOnce = true;
    var pies = $("tv-pu-pies");
    var html = piesHtml(ctx, units, trivia, turn);
    if (pies.__html !== html) { pies.innerHTML = html; pies.__html = html; }
    setClass(pies, "tv-pu-pies" + (units.length > 4 ? " has-many" : ""));
    placeBanner();
  }

  window.addEventListener("resize", function () {
    fitBoard();
    camHold = "";
    if (lastCtx) render(lastCtx);
  });

  /* The answer clock on the question card. */
  var lastCtx = null;
  function tickTime() {
    var el = $("tv-pu-time");
    if (!el) return;
    var trivia = lastCtx && lastCtx.room && lastCtx.room.trivia;
    var t = trivia && trivia.stage === "pcard" && trivia.open ? trivia.timer : null;
    var left = null;
    if (t && t.status === "run" && typeof t.endsAt === "number" && lastCtx.serverNow) left = Math.max(0, t.endsAt - lastCtx.serverNow());
    else if (t && t.status === "pause" && typeof t.remainMs === "number") left = t.remainMs;
    show(el, left !== null);
    var bar = $("tv-pu-bar");
    show(bar, left !== null);
    if (left !== null && bar) {
      var frac = t.len ? Math.max(0, Math.min(1, left / t.len)) : 1;
      var fill = $("tv-pu-bar-fill");
      var tf = "scaleX(" + frac.toFixed(3) + ")";
      fill.style.webkitTransform = tf;
      fill.style.transform = tf;
      setClass(bar, "tv-pu-bar" + (left <= 5000 ? " is-urgent" : ""));
    }
    if (left !== null) {
      setText(el, String(Math.ceil(left / 1000)));
      setClass(el, "tv-pu-time" + (left <= 5000 ? " is-urgent" : ""));
    }
  }
  setInterval(tickTime, 250);

  window.PursuitTV = { render: render };
})();
