/* Pursuit board: spaces, moves and reachable landing spots. Pure ES5 with
   no DOM, shared by the TV (Tizen, Chromium 56+), the phones and the tests.

   The board: a ring with 6 category HQs, a spoke from each HQ into the hub,
   and roll-again spaces on the ring. Everyone starts in the hub.
     Space ids: ring 0..R-1 (HQ k at k*seg), then spoke k space j at
     R + k*spoke + j (j = 0 is next to the HQ), then the hub.
   A move is the exact roll along a path that never visits a space twice
   (no doubling back). Landing on the hub needs an exact count. */
(function (root) {
  "use strict";
  var CAT_IDS = ["movies", "geo", "science", "music", "tv", "wild"];
  var LENS = {
    quick: { seg: 4, spoke: 3, ring: ["c2", "again", "c4"] },
    classic: { seg: 7, spoke: 5, ring: ["c2", "again", "c4", "c3", "again", "c5"] }
  };
  var SPOKE_OFF = [1, 3, 5, 2, 4];
  var cache = {};

  function lenId(len) { return LENS.hasOwnProperty(len) ? len : "classic"; }

  function build(len) {
    len = lenId(len);
    if (cache[len]) return cache[len];
    var L = LENS[len];
    var R = L.seg * 6;
    var S = L.spoke;
    var spaces = [];
    var i, k, j;
    for (i = 0; i < R; i++) {
      var seg = Math.floor(i / L.seg);
      var off = i % L.seg;
      if (off === 0) {
        spaces.push({ id: i, kind: "hq", cat: CAT_IDS[seg], k: seg });
      } else {
        var p = L.ring[off - 1];
        if (p === "again") spaces.push({ id: i, kind: "again", cat: null });
        else spaces.push({ id: i, kind: "cat", cat: CAT_IDS[(seg + Number(p.charAt(1))) % 6] });
      }
    }
    for (k = 0; k < 6; k++) {
      for (j = 0; j < S; j++) spaces.push({ id: R + k * S + j, kind: "cat", cat: CAT_IDS[(k + SPOKE_OFF[j]) % 6], k: k, j: j });
    }
    var hub = R + 6 * S;
    spaces.push({ id: hub, kind: "hub", cat: null });
    var adj = [];
    for (i = 0; i <= hub; i++) adj.push([]);
    function link(a, b) { adj[a].push(b); adj[b].push(a); }
    for (i = 0; i < R; i++) link(i, (i + 1) % R);
    for (k = 0; k < 6; k++) {
      link(k * L.seg, R + k * S);
      for (j = 0; j + 1 < S; j++) link(R + k * S + j, R + k * S + j + 1);
      link(R + k * S + S - 1, hub);
    }
    var dist = [];
    for (i = 0; i <= hub; i++) dist.push(bfs(adj, i));
    var hqs = [];
    for (k = 0; k < 6; k++) hqs.push(k * L.seg);
    var board = { len: len, ring: R, seg: L.seg, spoke: S, hub: hub, spaces: spaces, adj: adj, dist: dist, hqs: hqs, size: hub + 1 };
    cache[len] = board;
    return board;
  }

  function bfs(adj, from) {
    var d = [];
    for (var i = 0; i < adj.length; i++) d.push(-1);
    d[from] = 0;
    var queue = [from];
    while (queue.length) {
      var at = queue.shift();
      for (var n = 0; n < adj[at].length; n++) {
        var nx = adj[at][n];
        if (d[nx] === -1) { d[nx] = d[at] + 1; queue.push(nx); }
      }
    }
    return d;
  }

  function valid(board, id) { return typeof id === "number" && id % 1 === 0 && id >= 0 && id < board.size; }

  /* Every space you can land on with exactly `roll` steps, with one path
     each (the path lists the spaces stepped on, ending on the landing). */
  function reach(board, from, roll) {
    var out = {};
    if (!valid(board, from) || !(roll >= 1 && roll <= 6)) return out;
    var seen = {};
    seen[from] = true;
    var path = [];
    function go(at, left) {
      if (left === 0) {
        if (!out.hasOwnProperty(at)) out[at] = path.slice();
        return;
      }
      var next = board.adj[at];
      for (var i = 0; i < next.length; i++) {
        var nx = next[i];
        if (seen[nx]) continue;
        seen[nx] = true;
        path.push(nx);
        go(nx, left - 1);
        path.pop();
        seen[nx] = false;
      }
    }
    go(from, roll);
    return out;
  }

  function mixer(id, seed) {
    var h = (id * 131 + (seed % 100003) * 977 + 7) % 65521;
    for (var i = 0; i < 3; i++) h = (h * h + 12345 + seed % 997) % 65521;
    return h;
  }

  function hasAll(have) {
    for (var i = 0; i < CAT_IDS.length; i++) if (!have || have[CAT_IDS[i]] !== true) return false;
    return true;
  }

  /* What landing on a space means for a player holding `have` wedges. */
  function outcome(board, id, have) {
    var sp = board.spaces[id];
    if (sp.kind === "hub") return { key: "hub", kind: "hub", cat: null, fin: hasAll(have) };
    if (sp.kind === "again") return { key: "again", kind: "again", cat: null };
    if (sp.kind === "hq" && !(have && have[sp.cat] === true)) return { key: "hq:" + sp.cat, kind: "hq", cat: sp.cat, wedge: true };
    return { key: "cat:" + sp.cat, kind: sp.kind, cat: sp.cat };
  }

  /* Up to 3 landing choices that differ in what they give you, best first:
     the final (hub with every wedge), a wedge you still need, roll again,
     the hub (your pick of category), then categories, nearest to your goal. */
  function options(board, from, roll, have, max, seed) {
    max = max || 3;
    seed = typeof seed === "number" ? seed : 0;
    var ends = reach(board, from, roll);
    var full = hasAll(have);
    var goals = [];
    if (full) goals.push(board.hub);
    else for (var g = 0; g < board.hqs.length; g++) if (!(have && have[board.spaces[board.hqs[g]].cat] === true)) goals.push(board.hqs[g]);
    var list = [];
    Object.keys(ends).forEach(function (key) {
      var id = Number(key);
      var o = outcome(board, id, have);
      var tier = o.kind === "hub" ? (o.fin ? 0 : 3) : o.kind === "hq" && o.wedge ? 1 : o.kind === "again" ? 2 : 4;
      var d = 99;
      for (var i = 0; i < goals.length; i++) d = Math.min(d, board.dist[id][goals[i]]);
      list.push({ s: id, p: ends[key], key: o.key, kind: o.kind, cat: o.cat, wedge: !!o.wedge, fin: !!o.fin, tier: tier, d: d, mix: mixer(id, seed) });
    });
    /* Equal choices are shuffled by the seed so no direction is favoured. */
    list.sort(function (a, b) { return (a.tier - b.tier) || (a.d - b.d) || (a.mix - b.mix) || (a.s - b.s); });
    var seen = {};
    var out = [];
    for (var n = 0; n < list.length && out.length < max; n++) {
      if (seen[list[n].key]) continue;
      seen[list[n].key] = true;
      out.push(list[n]);
    }
    return out;
  }

  /* Shared tile geometry for the TV, tokens and tests.
     Ring tiles are annular sectors that share radial edges. Each HQ is
     16 degrees, centered on its spoke; the rest of the 60-degree segment
     is split equally among the other ring tiles. Spoke tiles are equal
     rectangles from the HQ chord to the hub flat. The hub is a hexagon
     whose flats meet the spoke ends. */
  var geomCache = {};
  var HQ_HALF = 8 * Math.PI / 180;

  function rnd(n) { return Math.round(n * 100) / 100; }

  function xy(c, r, a) {
    return { x: c + r * Math.cos(a), y: c + r * Math.sin(a) };
  }

  function pushPt(poly, p) {
    var last = poly.length ? poly[poly.length - 1] : null;
    if (last && Math.abs(last[0] - p.x) < 0.001 && Math.abs(last[1] - p.y) < 0.001) return;
    poly.push([p.x, p.y]);
  }

  function pushArc(poly, c, r, a0, a1) {
    var span = Math.abs(a1 - a0);
    var n = Math.max(4, Math.ceil(span / (Math.PI / 90)));
    var i, a;
    for (i = 0; i <= n; i++) {
      a = a0 + (a1 - a0) * i / n;
      pushPt(poly, xy(c, r, a));
    }
  }

  function pathAnnulus(c, rOut, rIn, a0, a1) {
    var o0 = xy(c, rOut, a0);
    var o1 = xy(c, rOut, a1);
    var i1 = xy(c, rIn, a1);
    var i0 = xy(c, rIn, a0);
    return "M" + rnd(o0.x) + " " + rnd(o0.y) +
      "A" + rnd(rOut) + " " + rnd(rOut) + " 0 0 1 " + rnd(o1.x) + " " + rnd(o1.y) +
      "L" + rnd(i1.x) + " " + rnd(i1.y) +
      "A" + rnd(rIn) + " " + rnd(rIn) + " 0 0 0 " + rnd(i0.x) + " " + rnd(i0.y) +
      "Z";
  }

  function pathHq(c, rOut, rIn, a0, a1, chordR, c0, c1) {
    var o0 = xy(c, rOut, a0);
    var i1 = xy(c, rIn, a1);
    var ch1 = xy(c, chordR, c1);
    var ch0 = xy(c, chordR, c0);
    var i0 = xy(c, rIn, a0);
    return "M" + rnd(o0.x) + " " + rnd(o0.y) +
      "A" + rnd(rOut) + " " + rnd(rOut) + " 0 0 1 " + rnd(xy(c, rOut, a1).x) + " " + rnd(xy(c, rOut, a1).y) +
      "L" + rnd(i1.x) + " " + rnd(i1.y) +
      "A" + rnd(rIn) + " " + rnd(rIn) + " 0 0 0 " + rnd(ch1.x) + " " + rnd(ch1.y) +
      "L" + rnd(ch0.x) + " " + rnd(ch0.y) +
      "A" + rnd(rIn) + " " + rnd(rIn) + " 0 0 0 " + rnd(i0.x) + " " + rnd(i0.y) +
      "Z";
  }

  function pathPoly(pts) {
    var d = "";
    var i;
    for (i = 0; i < pts.length; i++) d += (i ? "L" : "M") + rnd(pts[i][0]) + " " + rnd(pts[i][1]);
    return d + "Z";
  }

  function ringAngles(board, i) {
    var seg = Math.floor(i / board.seg);
    var off = i % board.seg;
    var hq = -Math.PI / 2 + seg * Math.PI / 3;
    var nNorm = board.seg - 1;
    var span = ((Math.PI / 3) - 2 * HQ_HALF) / nNorm;
    if (off === 0) return { a0: hq - HQ_HALF, a1: hq + HQ_HALF, mid: hq, hq: true };
    return {
      a0: hq + HQ_HALF + (off - 1) * span,
      a1: hq + HQ_HALF + off * span,
      mid: hq + HQ_HALF + (off - 0.5) * span,
      hq: false
    };
  }

  /* Category name sits just inside the ring, beside its own HQ, in the
     empty sector. The anchor is the group centre. The box stays clear of
     the ring, the spokes and the hub. */
  function labelSpot(size, c, rIn, cat, name, a) {
    var text = String(name || "");
    var fs = text.length > 14 ? 17 : (text.length > 9 ? 21 : 25);
    var swatch = Math.max(12, size * 0.014);
    var boxW = text.length * fs * 0.6 + swatch * 2 + 6;
    var boxH = fs * 1.2;
    var hub = size * 0.1;
    var halfSpoke = size * 0.035;
    var pass, rad, ang, x, y, ok, k, i, px, py, pr, pa, da, sa, shrink;
    var corners;
    x = c;
    y = c;
    ang = a;
    rad = rIn - boxH;
    for (shrink = 0; shrink < 4; shrink++) {
      boxW = text.length * fs * 0.6 + swatch * 2 + 6;
      boxH = fs * 1.2;
      ok = false;
      for (pass = 0; pass < 28; pass++) {
        rad = rIn - boxH * 0.62 - 14 - pass * 3.4;
        if (rad < hub + 42) break;
        ang = a + HQ_HALF + 0.03 + (boxW * 0.52) / rad;
        x = c + rad * Math.cos(ang);
        y = c + rad * Math.sin(ang);
        corners = [
          [x - boxW / 2, y - boxH / 2], [x + boxW / 2, y - boxH / 2],
          [x - boxW / 2, y + boxH / 2], [x + boxW / 2, y + boxH / 2],
          [x, y - boxH / 2], [x, y + boxH / 2],
          [x - boxW / 2, y], [x + boxW / 2, y]
        ];
        ok = true;
        for (k = 0; k < corners.length && ok; k++) {
          px = corners[k][0] - c;
          py = corners[k][1] - c;
          pr = Math.sqrt(px * px + py * py);
          if (pr > rIn - 10 || pr < hub + 20) ok = false;
          pa = Math.atan2(py, px);
          for (i = 0; i < 6 && ok; i++) {
            sa = -Math.PI / 2 + i * Math.PI / 3;
            da = Math.atan2(Math.sin(pa - sa), Math.cos(pa - sa));
            if (Math.abs(da) * pr < halfSpoke + 8) ok = false;
          }
        }
        if (ok) break;
      }
      if (ok) break;
      fs -= 1;
    }
    return {
      cat: cat,
      name: name,
      x: x,
      y: y,
      ang: ang,
      fs: fs,
      swatch: swatch,
      boxW: boxW,
      boxH: boxH
    };
  }

  /* Pawn radius in board units. A lone pawn nearly fills the tile.
     Shared tiles shrink only as far as the tile needs.
     The active pawn is about 1.3x and may sit slightly past the tile. */
  function pawnRadius(tile, count, active) {
    var rad, room;
    count = count || 1;
    if (!tile) return 16;
    if (tile.kind === "hub") {
      if (count <= 1) rad = 27;
      else if (count <= 6) rad = 21.6;
      else rad = 17.6;
      if (active) rad = count <= 1 ? rad * 1.3 : Math.min(rad * 1.3, rad + 4.4);
      return rad;
    }
    rad = tile.fit || ((tile.span || 36) * 0.46);
    /* HQ tiles have room to spare: keep a waiting pawn the usual size, so
       it never looks bigger than the player whose turn it is. */
    if (tile.kind === "hq") rad = Math.min(rad, 27);
    if (count > 1) {
      room = tile.pack || (tile.span || 36);
      if (count * rad * 2.2 > room) rad = room / (count * 2.2);
    }
    if (active) {
      rad *= 1.3;
      if (tile.kind === "hq") rad = Math.min(rad, (tile.fit || rad) + 7);
    }
    return rad;
  }

  function geom(board, size) {
    var key = board.len + ":" + size;
    var c, rOut, rIn, hub, spokeW, halfW, chordR, spokeLen, rim;
    var tiles, labels, i, k, j, ang, a, midR, poly, d, tile;
    var ux, uy, nx, ny, r0, r1, corners, vR, hex, sp;
    if (geomCache[key]) return geomCache[key];
    size = size || 1000;
    c = size / 2;
    rOut = size * 0.480;
    rIn = size * 0.375;
    hub = size * 0.100;
    spokeW = size * 0.070;
    halfW = spokeW / 2;
    chordR = Math.sqrt(rIn * rIn - halfW * halfW);
    spokeLen = (chordR - hub) / board.spoke;
    rim = rOut + size * 0.012;
    tiles = [];
    labels = [];
    midR = (rOut + rIn) / 2;
    for (i = 0; i < board.ring; i++) {
      sp = board.spaces[i];
      ang = ringAngles(board, i);
      poly = [];
      if (ang.hq) {
        var chordHalf = Math.atan(halfW / chordR);
        var c0 = ang.mid - chordHalf;
        var c1 = ang.mid + chordHalf;
        pushArc(poly, c, rOut, ang.a0, ang.a1);
        pushArc(poly, c, rIn, ang.a1, c1);
        pushPt(poly, xy(c, chordR, c1));
        pushPt(poly, xy(c, chordR, c0));
        pushArc(poly, c, rIn, c0, ang.a0);
        d = pathHq(c, rOut, rIn, ang.a0, ang.a1, chordR, c0, c1);
      } else {
        pushArc(poly, c, rOut, ang.a0, ang.a1);
        pushArc(poly, c, rIn, ang.a1, ang.a0);
        d = pathAnnulus(c, rOut, rIn, ang.a0, ang.a1);
      }
      tiles.push({
        id: i,
        kind: sp.kind,
        cat: sp.cat,
        cx: c + midR * Math.cos(ang.mid),
        cy: c + midR * Math.sin(ang.mid),
        d: d,
        poly: poly,
        span: Math.min(rOut - rIn, rIn * (ang.a1 - ang.a0)),
        a0: ang.a0,
        a1: ang.a1,
        fit: ang.hq
          ? (rOut - rIn) / 2 - 5
          : Math.min(midR * Math.sin((ang.a1 - ang.a0) / 2) - 1.5, (rOut - rIn) / 2 - 4),
        pack: ang.hq ? midR * (ang.a1 - ang.a0) - 12 : (rOut - rIn - 10),
        stack: ang.hq ? "tangent" : "radial"
      });
    }
    for (k = 0; k < 6; k++) {
      a = -Math.PI / 2 + k * Math.PI / 3;
      ux = Math.cos(a);
      uy = Math.sin(a);
      nx = -uy;
      ny = ux;
      for (j = 0; j < board.spoke; j++) {
        r1 = chordR - j * spokeLen;
        r0 = chordR - (j + 1) * spokeLen;
        corners = [
          [c + ux * r1 + nx * halfW, c + uy * r1 + ny * halfW],
          [c + ux * r1 - nx * halfW, c + uy * r1 - ny * halfW],
          [c + ux * r0 - nx * halfW, c + uy * r0 - ny * halfW],
          [c + ux * r0 + nx * halfW, c + uy * r0 + ny * halfW]
        ];
        sp = board.spaces[board.ring + k * board.spoke + j];
        tiles.push({
          id: sp.id,
          kind: sp.kind,
          cat: sp.cat,
          cx: c + ux * (r0 + r1) / 2,
          cy: c + uy * (r0 + r1) / 2,
          d: pathPoly(corners),
          poly: corners,
          span: Math.min(spokeW, r1 - r0),
          fit: Math.min(spokeW, r1 - r0) / 2 - 1.6,
          pack: spokeW - 8,
          stack: "tangent"
        });
      }
      labels.push(labelSpot(size, c, rIn, board.spaces[board.hqs[k]].cat, board.spaces[board.hqs[k]].cat, a));
    }
    vR = hub / Math.cos(Math.PI / 6);
    hex = [];
    for (k = 0; k < 6; k++) {
      a = -Math.PI / 2 + Math.PI / 6 + k * Math.PI / 3;
      hex.push([c + vR * Math.cos(a), c + vR * Math.sin(a)]);
    }
    tiles.push({
      id: board.hub,
      kind: "hub",
      cat: null,
      cx: c,
      cy: c,
      d: pathPoly(hex),
      poly: hex,
      span: hub * 1.15,
      fit: 27,
      pack: hub * 1.7,
      stack: "ring"
    });
    tile = {
      size: size,
      cx: c,
      cy: c,
      rOut: rOut,
      rIn: rIn,
      hub: hub,
      spokeW: spokeW,
      chordR: chordR,
      rim: rim,
      tiles: tiles,
      labels: labels
    };
    geomCache[key] = tile;
    return tile;
  }

  /* Board drawing positions in a size x size box (TV SVG). */
  function layout(board, size) {
    var g = geom(board, size);
    var pts = [];
    var i, t;
    for (i = 0; i < g.tiles.length; i++) {
      t = g.tiles[i];
      pts.push({ x: Math.round(t.cx * 10) / 10, y: Math.round(t.cy * 10) / 10 });
    }
    return pts;
  }

  /* A pie of 6 wedges as SVG markup; cats = [{id, color}]. */
  function pieSvg(have, cats, cls) {
    var parts = [];
    for (var i = 0; i < 6; i++) {
      var a0 = -Math.PI / 2 + (i / 6) * 2 * Math.PI;
      var a1 = -Math.PI / 2 + ((i + 1) / 6) * 2 * Math.PI;
      var x0 = (50 + 44 * Math.cos(a0)).toFixed(2), y0 = (50 + 44 * Math.sin(a0)).toFixed(2);
      var x1 = (50 + 44 * Math.cos(a1)).toFixed(2), y1 = (50 + 44 * Math.sin(a1)).toFixed(2);
      var cat = cats[i] || { id: "", color: "#555" };
      var on = !!(have && have[cat.id] === true);
      parts.push('<path d="M50 50L' + x0 + " " + y0 + "A44 44 0 0 1 " + x1 + " " + y1 + 'Z" fill="' + (on ? cat.color : "#1a1524") + '" stroke="' + (on ? cat.color : "#8d869c") + '" stroke-width="' + (on ? "2.2" : "1.3") + '"/>');
    }
    return '<svg class="' + (cls || "pu-pie") + '" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#0c0a12" stroke="#f7f2ea" stroke-width="3.5"/><circle cx="50" cy="50" r="45.5" fill="#16121f"/>' + parts.join("") + '<circle cx="50" cy="50" r="11" fill="#f7f2ea" stroke="#0c0a12" stroke-width="2"/></svg>';
  }

  function countHave(have) {
    var n = 0;
    for (var i = 0; i < CAT_IDS.length; i++) if (have && have[CAT_IDS[i]] === true) n++;
    return n;
  }

  function parsePath(p) {
    var out = [];
    var parts, i, n;
    if (typeof p !== "string" || !p) return out;
    parts = p.split(".");
    for (i = 0; i < parts.length; i++) {
      n = Number(parts[i]);
      if (n === n) out.push(n);
    }
    return out;
  }

  /* Landing spots and the walked path for each legal choice after a roll. */
  function moveMarks(board, opts) {
    var lands = [];
    var paths = [];
    var i, o, path;
    if (!opts) return { lands: lands, paths: paths };
    for (i = 0; i < 3; i++) {
      o = opts[i] || opts[String(i)];
      if (!o || !valid(board, o.s)) continue;
      path = typeof o.p === "string" ? parsePath(o.p) : (o.p && o.p.slice ? o.p.slice() : []);
      lands.push(o.s);
      paths.push({ s: o.s, path: path, i: i });
    }
    return { lands: lands, paths: paths };
  }

  function shortestPath(board, from, to) {
    var prev = [];
    var seen = [];
    var queue, at, n, nx, path, i;
    if (!valid(board, from) || !valid(board, to)) return [];
    if (from === to) return [from];
    for (i = 0; i < board.size; i++) {
      prev.push(-1);
      seen.push(false);
    }
    seen[from] = true;
    queue = [from];
    while (queue.length) {
      at = queue.shift();
      for (n = 0; n < board.adj[at].length; n++) {
        nx = board.adj[at][n];
        if (seen[nx]) continue;
        seen[nx] = true;
        prev[nx] = at;
        if (nx === to) {
          path = [to];
          while (path[0] !== from) path.unshift(prev[path[0]]);
          return path;
        }
        queue.push(nx);
      }
    }
    return [];
  }

  function hubPath(board, from) {
    return shortestPath(board, from, board.hub);
  }

  /* Six tracker slots in category order. on is true when that wedge is held. */
  function pieSlots(have, cats) {
    var slots = [];
    var i, cat;
    cats = cats || [];
    for (i = 0; i < 6; i++) {
      cat = cats[i] || { id: CAT_IDS[i], color: "#555555", name: CAT_IDS[i] };
      slots.push({
        id: cat.id,
        name: cat.name || cat.id,
        color: cat.color,
        on: !!(have && have[cat.id] === true)
      });
    }
    return slots;
  }

  function goalCopy(anyFull) {
    return anyFull ? "Head to the center to win." : "Collect all 6 wedges, then reach the center.";
  }


  /* Teams (Pursuit): up to 4, sharing one token and one pie. key is what a
     player writes to players/{uid}/team in the lobby; id is the turn/unit id.
     av is the matching avatar colour index (categories.js TRIVIA_AVATARS). */
  var TEAMS = [
    { id: "team-red", key: "red", name: "Red team", short: "Red", color: "#ff6b6b", av: 0 },
    { id: "team-blue", key: "blue", name: "Blue team", short: "Blue", color: "#4dabf7", av: 5 },
    { id: "team-green", key: "green", name: "Green team", short: "Green", color: "#69db7c", av: 3 },
    { id: "team-gold", key: "gold", name: "Gold team", short: "Gold", color: "#ffd43b", av: 2 }
  ];
  function team(id) {
    for (var i = 0; i < TEAMS.length; i++) if (TEAMS[i].id === id || TEAMS[i].key === id) return TEAMS[i];
    return null;
  }
  /* The units that take turns: teams with members (n = team count) or the
     players themselves. rows: [{pid, name, off}] in seat order; teamOf:
     {pid: team id}. */
  function units(rows, n, teamOf) {
    var out = [];
    if (!n) {
      for (var i = 0; i < rows.length; i++) out.push({ id: rows[i].pid, name: rows[i].name, team: null, members: [rows[i]], off: !!rows[i].off });
      return out;
    }
    for (var t = 0; t < Math.min(n, TEAMS.length); t++) {
      var members = [];
      for (var j = 0; j < rows.length; j++) if (teamOf && teamOf[rows[j].pid] === TEAMS[t].id) members.push(rows[j]);
      if (!members.length) continue;
      var off = true;
      for (var m = 0; m < members.length; m++) if (!members[m].off) off = false;
      out.push({ id: TEAMS[t].id, name: TEAMS[t].name, team: TEAMS[t], members: members, off: off });
    }
    return out;
  }
  /* Final-category vote: the most votes wins; a tie goes to whoever is
     next in order (order = voter pids, starting with the next player). */
  function tally(votes, k, order) {
    var count = {};
    var best = 0;
    for (var i = 0; i < order.length; i++) {
      var v = votes && votes[order[i]];
      if (!v || v.k !== k || CAT_IDS.indexOf(v.cat) === -1) continue;
      count[v.cat] = (count[v.cat] || 0) + 1;
      if (count[v.cat] > best) best = count[v.cat];
    }
    for (var o = 0; o < order.length; o++) {
      var w = votes && votes[order[o]];
      if (w && w.k === k && count[w.cat] === best) return w.cat;
    }
    return "";
  }

  var api = {
    CAT_IDS: CAT_IDS,
    LENS: ["quick", "classic"],
    lenId: lenId,
    build: build,
    reach: reach,
    options: options,
    outcome: outcome,
    hasAll: hasAll,
    countHave: countHave,
    parsePath: parsePath,
    moveMarks: moveMarks,
    shortestPath: shortestPath,
    hubPath: hubPath,
    pieSlots: pieSlots,
    goalCopy: goalCopy,
    layout: layout,
    geom: geom,
    pawnRadius: pawnRadius,
    labelSpot: labelSpot,
    pieSvg: pieSvg,
    valid: valid,
    TEAMS: TEAMS,
    team: team,
    units: units,
    tally: tally
  };
  root.PursuitBoard = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
