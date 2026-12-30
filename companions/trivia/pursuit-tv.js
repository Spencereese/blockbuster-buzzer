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
  var ZOOM = 1.72;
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

  function spaceR(board) {
    var spacing = 2 * Math.PI * SIZE * 0.392 / board.ring;
    return Math.min(40, spacing * 0.46);
  }

  function boardOuterR() {
    var r = layers.r || spaceR({ ring: 42 });
    return SIZE * 0.392 + r + 26;
  }

  function fitBoard() {
    var main = document.querySelector(".tv-pu-main");
    var board = $("tv-pu-board");
    var side = document.querySelector(".tv-pu-side");
    var h, w, sideW, px;
    if (!main || !board) return;
    h = main.clientHeight || 1;
    w = main.clientWidth || 1;
    sideW = side ? side.offsetWidth : 0;
    px = Math.floor(Math.min(h, w - sideW - 24));
    if (px < 120) px = 120;
    if (board.style.width !== px + "px") {
      board.style.width = px + "px";
      board.style.height = px + "px";
    }
  }

  function placeBanner() {
    var banner = $("tv-pu-goal-banner");
    var board = $("tv-pu-board");
    var root = $("tv-pursuit");
    var b, r, left, top;
    if (!banner || !board || !root || banner.hasAttribute("hidden")) return;
    b = board.getBoundingClientRect();
    r = root.getBoundingClientRect();
    left = Math.round(b.left - r.left + b.width / 2 - banner.offsetWidth / 2);
    top = Math.round(b.top - r.top + b.height / 2 - banner.offsetHeight / 2);
    banner.style.left = left + "px";
    banner.style.top = top + "px";
  }

  function wedgeIcon(parent, x, y, r, fill) {
    var g1 = -Math.PI / 2 - Math.PI / 5;
    var g2 = -Math.PI / 2 + Math.PI / 5;
    var gy = y + r * 0.42;
    el("path", {
      "class": "pu-hq-glyph",
      d: "M" + x + " " + gy + "L" + (x + r * Math.cos(g1)) + " " + (gy + r * Math.sin(g1)) +
        "A" + r + " " + r + " 0 0 1 " + (x + r * Math.cos(g2)) + " " + (gy + r * Math.sin(g2)) + "Z",
      fill: fill,
      stroke: "#120f19",
      "stroke-width": 3
    }, parent);
  }

  /* Draw the board once per length; later renders only move tokens and
     highlights. */
  function buildBoard(svg, board, key) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    pts = PB.layout(board, SIZE);
    tokenEls = {};
    shown = {};
    moving = {};
    var c = SIZE / 2;
    var r = spaceR(board);
    var sq = Math.min(58, (SIZE * 0.392 - SIZE * 0.078) / (board.spoke + 1) * 0.74);
    var base = el("g", { "class": "pu-base" }, svg);
    el("circle", { cx: c, cy: c, r: SIZE * 0.392 + r + 22, fill: "#120e1c", stroke: "#f5c518", "stroke-width": 8 }, base);
    el("circle", { cx: c, cy: c, r: SIZE * 0.392 + r + 10, fill: "none", stroke: "#5a4d78", "stroke-width": 4 }, base);
    el("circle", { cx: c, cy: c, r: SIZE * 0.392, fill: "none", stroke: "#3a3150", "stroke-width": r * 2 + 16 }, base);
    var wedgeR = SIZE * 0.392 - r - 10;
    for (var w = 0; w < 6; w++) {
      var wq = pts[board.hqs[w]];
      var wc = catInfo(board.spaces[board.hqs[w]].cat);
      var wa = Math.atan2(wq.y - c, wq.x - c);
      var a1 = wa - Math.PI / 6;
      var a2 = wa + Math.PI / 6;
      el("path", { "class": "pu-sector", d: "M" + c + " " + c + "L" + (c + wedgeR * Math.cos(a1)) + " " + (c + wedgeR * Math.sin(a1)) +
        "A" + wedgeR + " " + wedgeR + " 0 0 1 " + (c + wedgeR * Math.cos(a2)) + " " + (c + wedgeR * Math.sin(a2)) + "Z",
        fill: wc ? wc.color : "#3a3150", "fill-opacity": 0.34 }, base);
    }
    el("circle", { cx: c, cy: c, r: SIZE * 0.392 + r + 6, fill: "none", stroke: "#f5c518", "stroke-opacity": 0.45, "stroke-width": 4 }, base);
    for (var k = 0; k < 6; k++) {
      var hq = pts[board.hqs[k]];
      el("line", { x1: hq.x, y1: hq.y, x2: c, y2: c, stroke: "#3a3150", "stroke-width": sq + 18, "stroke-linecap": "round" }, base);
    }
    var spaces = el("g", { "class": "pu-spaces" }, svg);
    for (var i = 0; i < board.size; i++) {
      var sp = board.spaces[i];
      var p = pts[i];
      var cat = catInfo(sp.cat);
      if (sp.kind === "hub") {
        var hubG = el("g", { id: "pu-hub", "class": "pu-hub" }, spaces);
        var hr = SIZE * 0.085;
        el("circle", { cx: p.x, cy: p.y, r: hr + 8, fill: "#f5c518" }, hubG);
        for (var hk = 0; hk < 6; hk++) {
          var hq2 = pts[board.hqs[hk]];
          var hc = catInfo(board.spaces[board.hqs[hk]].cat);
          var ha = Math.atan2(hq2.y - p.y, hq2.x - p.x);
          var h1 = ha - Math.PI / 6 + 0.04;
          var h2 = ha + Math.PI / 6 - 0.04;
          el("path", { d: "M" + p.x + " " + p.y + "L" + (p.x + hr * Math.cos(h1)) + " " + (p.y + hr * Math.sin(h1)) +
            "A" + hr + " " + hr + " 0 0 1 " + (p.x + hr * Math.cos(h2)) + " " + (p.y + hr * Math.sin(h2)) + "Z", fill: hc ? hc.color : "#3a3150" }, hubG);
        }
        el("circle", { cx: p.x, cy: p.y, r: hr * 0.56, fill: "#f7f2ea", stroke: "#120f19", "stroke-width": 3 }, hubG);
        var ht = el("text", { id: "pu-hub-label", x: p.x, y: p.y + 10, "text-anchor": "middle", "font-size": 28, "font-weight": 800, fill: "#17141f" }, spaces);
        ht.textContent = "HUB";
      } else if (sp.kind === "hq") {
        var hqr = r * 1.85;
        el("circle", { cx: p.x, cy: p.y, r: hqr + 10, fill: "none", stroke: "#f7f2ea", "stroke-width": 5 }, spaces);
        el("circle", { cx: p.x, cy: p.y, r: hqr, fill: cat.color, stroke: "#120f19", "stroke-width": 5 }, spaces);
        wedgeIcon(spaces, p.x, p.y - 8, hqr * 0.52, cat.ink);
        var lt = el("text", {
          x: p.x, y: p.y + hqr * 0.62, "text-anchor": "middle", "font-size": 18, "font-weight": 800,
          fill: cat.ink
        }, spaces);
        lt.textContent = cat.name.length > 10 ? cat.name.split(" ")[0] : cat.name;
      } else if (sp.kind === "again") {
        el("circle", { cx: p.x, cy: p.y, r: r * 1.05, fill: "#120f19", stroke: "#f7f2ea", "stroke-width": 5 }, spaces);
        var a = r * 0.48;
        el("path", { d: "M" + (p.x - a) + " " + (p.y - a * 0.2) + "A" + a + " " + a + " 0 1 0 " + (p.x + a * 0.3) + " " + (p.y - a * 0.95), fill: "none", stroke: "#f7f2ea", "stroke-width": r * 0.16, "stroke-linecap": "round" }, spaces);
        el("path", { d: "M" + (p.x + a * 0.05) + " " + (p.y - a * 1.45) + "L" + (p.x + a * 0.75) + " " + (p.y - a * 0.95) + "L" + (p.x - a * 0.05) + " " + (p.y - a * 0.45) + "Z", fill: "#f7f2ea" }, spaces);
      } else if (i < board.ring) {
        el("circle", { cx: p.x, cy: p.y, r: r * 0.92, fill: cat.color, stroke: "#120f19", "stroke-width": 4 }, spaces);
      } else {
        el("rect", { x: p.x - sq / 2, y: p.y - sq / 2, width: sq, height: sq, rx: sq * 0.22, fill: cat.color, stroke: "#120f19", "stroke-width": 4 }, spaces);
      }
    }
    layers.paths = el("g", { "class": "pu-paths" }, svg);
    layers.hl = el("g", { "class": "pu-hl" }, svg);
    layers.tokens = el("g", { "class": "pu-tokens" }, svg);
    layers.r = r;
    built = key;
    hlKey = "";
  }

  function tokenSpot(board, id, idx, count, pid, turn) {
    var p = pts[id] || pts[board.hub];
    var hub = board.spaces[id] && board.spaces[id].kind === "hub";
    var rad, ang;
    if (count <= 1) return { x: p.x, y: p.y };
    if (pid === turn) return { x: p.x, y: p.y };
    rad = hub ? SIZE * 0.062 : layers.r * 0.95;
    ang = -Math.PI / 2 + (idx / count) * 2 * Math.PI + 0.35;
    return { x: p.x + rad * Math.cos(ang), y: p.y + rad * Math.sin(ang) };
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
    /* The HUB label steps aside while tokens sit on it. */
    var label = $("pu-hub-label");
    if (label) label.setAttribute("opacity", at[board.hub] ? "0" : "1");
    Object.keys(tokenEls).forEach(function (pid) {
      if (!keep.hasOwnProperty(pid)) {
        layer.removeChild(tokenEls[pid].g);
        delete tokenEls[pid];
        delete shown[pid];
      }
    });
    var tr = Math.max(20, layers.r * 0.72);
    order.forEach(function (row) {
      var g = tokenEls[row.pid];
      var mine = row.pid === turn;
      var rad = mine ? tr * 1.28 : tr;
      if (!g) {
        var wrap = el("g", { "class": "pu-token is-new" }, layer);
        var halo = el("circle", { r: rad + 24, "class": "pu-halo" }, wrap);
        var body = el("g", { "class": "pu-tk" }, wrap);
        el("ellipse", { cx: 0, cy: rad * 0.55, rx: rad * 1.05, ry: rad * 0.55, fill: "#000000", "fill-opacity": 0.4 }, body);
        g = {
          g: wrap,
          body: body,
          halo: halo,
          ring: el("circle", { r: rad + 10, fill: "none", stroke: "#ffffff", "stroke-width": 6, "class": "pu-turn-ring" }, body),
          pulse: el("circle", { r: rad + 18, fill: "none", stroke: "#ffe066", "stroke-width": 5, "class": "pu-pulse-ring" }, body),
          dot: el("circle", { r: rad, stroke: "#f7f2ea", "stroke-width": 5 }, body)
        };
        el("circle", { cx: -rad * 0.32, cy: -rad * 0.36, r: rad * 0.34, fill: "#ffffff", "fill-opacity": 0.35 }, body);
        g.ini = el("text", { x: 0, y: rad * 0.36, "text-anchor": "middle", "font-size": Math.round(rad * 1.05), "font-weight": 800, fill: "#120f19" }, body);
        tokenEls[row.pid] = g;
        /* First placement jumps straight there; later moves glide. */
        (function (node) { setTimeout(function () { node.setAttribute("class", node.getAttribute("class").replace(" is-new", "")); }, 80); })(wrap);
      }
      g.dot.setAttribute("r", rad);
      g.dot.setAttribute("fill", row.color);
      g.halo.setAttribute("fill", row.color);
      g.halo.setAttribute("r", rad + 24);
      g.ring.setAttribute("r", rad + 10);
      g.pulse.setAttribute("r", rad + 18);
      g.pulse.setAttribute("stroke-opacity", mine ? "1" : "0");
      setText(g.ini, String(row.name || "?").charAt(0).toUpperCase());
      g.ini.setAttribute("font-size", Math.round(rad * 1.05));
      setClass(g.g, "pu-token" + (/ is-new/.test(g.g.getAttribute("class") || "") ? " is-new" : "") + (mine ? " is-turn" : "") + (row.off ? " is-off" : "") + ((at[keep[row.pid]] || []).length > 1 ? " is-stack" : ""));
      g.ring.setAttribute("stroke-opacity", mine ? "1" : "0.85");
      if (!mine) g.ring.setAttribute("stroke", "#f7f2ea");
      else g.ring.setAttribute("stroke", "#ffffff");
    });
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

  function drawArrow(layer, x1, y1, x2, y2, color) {
    var ang = Math.atan2(y2 - y1, x2 - x1);
    var len = 18;
    var a1 = ang + 2.6;
    var a2 = ang - 2.6;
    el("polygon", {
      points: x2 + "," + y2 + " " + (x2 + len * Math.cos(a1)) + "," + (y2 + len * Math.sin(a1)) + " " +
        (x2 + len * Math.cos(a2)) + "," + (y2 + len * Math.sin(a2)),
      fill: color,
      stroke: "#120f19",
      "stroke-width": 2
    }, layer);
  }

  function drawPath(layer, ids, color) {
    if (!ids || ids.length < 2) return;
    var d = "";
    var i, p, prev;
    for (i = 0; i < ids.length; i++) {
      p = pts[ids[i]];
      if (!p) continue;
      d += (d ? "L" : "M") + p.x + " " + p.y;
    }
    if (!d) return;
    el("path", { d: d, fill: "none", stroke: "#120f19", "stroke-width": 16, "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-opacity": 0.55 }, layer);
    el("path", { d: d, fill: "none", stroke: color, "stroke-width": 9, "stroke-linecap": "round", "stroke-linejoin": "round" }, layer);
    prev = pts[ids[ids.length - 2]];
    p = pts[ids[ids.length - 1]];
    if (prev && p) drawArrow(layer, prev.x, prev.y, p.x, p.y, color);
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
    ids.forEach(function (id) {
      var p = pts[id];
      var sp = board.spaces[id];
      var info = catInfo(sp.cat);
      var glow = info && info.color ? info.color : (sp.kind === "again" ? "#f5c518" : (color || "#ffffff"));
      var rr = sp.kind === "hub" ? SIZE * 0.085 + 18 : sp.kind === "hq" ? layers.r * 1.85 + 16 : layers.r + 12;
      var sg = el("g", { "class": "pu-spot-g" }, layer);
      sg.style.webkitTransform = "translate(" + Math.round(p.x) + "px," + Math.round(p.y) + "px)";
      sg.style.transform = "translate(" + Math.round(p.x) + "px," + Math.round(p.y) + "px)";
      var inner = el("g", { "class": "pu-spot" }, sg);
      el("circle", { r: rr + 20, fill: glow, "fill-opacity": 0.55 }, inner);
      el("circle", { r: rr + 6, fill: "none", stroke: glow, "stroke-width": 16 }, inner);
      el("circle", { r: rr, fill: "none", stroke: "#ffffff", "stroke-width": 6 }, inner);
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
    var bcx, bcy, maxD, dx, dy, dist, i, p, sx, sy, pd, lim, push;
    var rad = ((layers.r || 36) + 22) / SIZE * side * z;
    var worst = 0, wx = 0, wy = 0, covered;
    lim = side / 2 - rad - 2;
    if (lim < 8) lim = 8;
    bcx = (side / 2) * z + tx;
    bcy = (side / 2) * z + ty;
    maxD = outerPx * z - (side / 2);
    if (maxD < 0) maxD = 0;
    dx = bcx - side / 2;
    dy = bcy - side / 2;
    dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > maxD && dist > 0) {
      tx += dx * (maxD / dist - 1);
      ty += dy * (maxD / dist - 1);
    }
    for (i = 0; i < points.length; i++) {
      p = points[i];
      sx = (p.x / SIZE * side) * z + tx - side / 2;
      sy = (p.y / SIZE * side) * z + ty - side / 2;
      pd = Math.sqrt(sx * sx + sy * sy);
      if (pd - lim > worst) {
        worst = pd - lim;
        wx = sx;
        wy = sy;
        push = pd;
      }
    }
    if (worst > 0 && push > 0) {
      tx -= wx / push * worst;
      ty -= wy / push * worst;
    }
    worst = 0;
    for (i = 0; i < points.length; i++) {
      p = points[i];
      sx = (p.x / SIZE * side) * z + tx - side / 2;
      sy = (p.y / SIZE * side) * z + ty - side / 2;
      pd = Math.sqrt(sx * sx + sy * sy);
      if (pd - lim > worst) worst = pd - lim;
    }
    bcx = (side / 2) * z + tx;
    bcy = (side / 2) * z + ty;
    dx = bcx - side / 2;
    dy = bcy - side / 2;
    dist = Math.sqrt(dx * dx + dy * dy);
    covered = dist <= maxD + 1;
    return { tx: tx, ty: ty, covered: covered, fitted: worst <= 2 };
  }

  function setCam(zoomOn, points) {
    var board = $("tv-pu-board");
    var cam = $("tv-pu-cam");
    var w, h, side, outerPx, zFill, z, i, p, minX, minY, maxX, maxY;
    var cx, cy, frame, tf, sx, sy, step;
    if (!board || !cam) return;
    w = board.clientWidth || 1;
    h = board.clientHeight || 1;
    side = w < h ? w : h;
    outerPx = boardOuterR() / SIZE * side;
    zFill = ((side / 2) - 4) / outerPx;
    if (!zoomOn) {
      frame = camFrame(side, outerPx, zFill, SIZE / 2, SIZE / 2, [{ x: SIZE / 2, y: SIZE / 2 }]);
      setTf(cam, "translate(" + Math.round(frame.tx) + "px," + Math.round(frame.ty) + "px) scale(" + zFill.toFixed(3) + ")");
      camKey = "full";
      return;
    }
    if (!points || !points.length) points = [{ x: SIZE / 2, y: SIZE / 2 }];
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
    z = ZOOM;
    sx = (maxX - minX) / 2 + 90;
    sy = (maxY - minY) / 2 + 90;
    if (sx > 1) z = Math.min(z, ((side / 2) - 28) / (sx / SIZE * side));
    if (sy > 1) z = Math.min(z, ((side / 2) - 28) / (sy / SIZE * side));
    if (z < zFill + 0.2) z = zFill + 0.2;
    frame = camFrame(side, outerPx, z, cx, cy, points);
    for (step = 0; step < 16 && (!frame.covered || !frame.fitted) && z > zFill + 0.18; step++) {
      z = Math.max(zFill + 0.18, z - 0.04);
      frame = camFrame(side, outerPx, z, cx, cy, points);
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
      clearTimeout(goalTimer);
      placeBanner();
      goalTimer = setTimeout(function () {
        banner.className = "tv-pu-goal-banner is-out";
        setTimeout(function () { show(banner, false); banner.className = "tv-pu-goal-banner"; }, 400);
      }, 3000);
    } else if ((step || 0) > 1) {
      show(banner, false);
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
    setClass(pies, "tv-pu-pies");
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
