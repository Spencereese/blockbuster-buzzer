/* Pursuit legal-move highlight and wedge tracker.
   node tools/pursuit-tv-test.js */
"use strict";

var fs = require("fs");
var path = require("path");
var root = path.resolve(__dirname, "..");
global.window = global;
require(path.join(root, "companions/trivia/categories.js"));
require(path.join(root, "companions/trivia/pursuit-board.js"));

var PB = window.PursuitBoard;
var CATS = window.TRIVIA_CATEGORIES;
var fails = 0;

function ok(c, m, x) {
  if (c) console.log("  ok   " + m);
  else {
    fails++;
    console.log("  FAIL " + m + (x !== undefined ? " -- " + JSON.stringify(x) : ""));
  }
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

console.log("legal moves");
var board = PB.build("classic");
var from = 2;
var roll = 4;
var have = {};
var opts = PB.options(board, from, roll, have, 3, 7);
ok(opts.length >= 1 && opts.length <= 3, "a roll offers up to 3 landing choices", opts.length);
var packed = {};
opts.forEach(function (o, i) { packed[i] = { s: o.s, p: o.p.join(".") }; });
var marks = PB.moveMarks(board, packed);
ok(marks.lands.length === opts.length, "highlight lists every legal landing space");
opts.forEach(function (o, i) {
  ok(marks.lands[i] === o.s, "landing " + i + " matches the chosen space");
  ok(marks.paths[i].path.length === roll, "path " + i + " walks exactly the roll");
  ok(marks.paths[i].path[marks.paths[i].path.length - 1] === o.s, "path " + i + " ends on the landing space");
  var at = from;
  var legal = true;
  marks.paths[i].path.forEach(function (step) {
    if (board.adj[at].indexOf(step) === -1) legal = false;
    at = step;
  });
  ok(legal, "path " + i + " only steps to neighbouring spaces");
});
var reach = PB.reach(board, from, roll);
marks.lands.forEach(function (id) {
  ok(!!reach[id], "highlighted space " + id + " is reachable in " + roll);
});

console.log("wedge tracker");
var empty = PB.pieSlots({}, CATS);
ok(empty.length === 6, "tracker always has 6 wedge slots");
ok(empty.every(function (s) { return s.on === false; }), "empty tracker leaves every slot unfilled");
var some = { movies: true, geo: true, science: true, music: true };
var slots = PB.pieSlots(some, CATS);
ok(slots.filter(function (s) { return s.on; }).length === 4, "four held wedges fill four slots");
ok(slots[0].on && slots[0].color === CATS[0].color, "Movies slot uses the Movies color");
ok(slots[4].on === false && slots[4].id === "tv", "missing TV wedge stays empty");
var pie = PB.pieSvg(some, CATS, "tv-pu-pie");
ok(pie.indexOf(CATS[0].color) !== -1 && pie.indexOf(CATS[3].color) !== -1, "pie SVG paints held wedges in category colors");
ok(pie.indexOf('fill="#1a1524"') !== -1, "empty pie slices use a dark fill");
ok(pie.indexOf(CATS[4].color) === -1 && pie.indexOf(CATS[5].color) === -1, "empty pie slices have no category color");
ok(pie.indexOf('stroke="#8d869c"') !== -1, "empty pie slices use a thin neutral divider");
ok((pie.match(/<path /g) || []).length === 6, "pie SVG draws 6 wedge slices");
ok(PB.goalCopy(false) === "Collect all 6 wedges, then reach the center.", "start goal names the 6 wedges and the center");
ok(PB.goalCopy(true) === "Head to the center to win.", "full pie changes the goal to the center");
var hub = PB.hubPath(board, 0);
ok(hub[0] === 0 && hub[hub.length - 1] === board.hub, "path to the center starts at the HQ and ends in the hub");

console.log("TV and phone wiring");
var tv = read("companions/trivia/pursuit-tv.js");
var html = read("tv.html");
var css = read("companions/trivia/tv.css");
var app = read("companions/trivia/app.js");
var phoneCss = read("companions/trivia/trivia.css");
ok(!/=>/.test(tv) && !/\b(let|const)\s/.test(tv) && !/`/.test(tv) && !/\bclass\s+\w+/.test(tv), "pursuit-tv.js stays ES5");
ok(!/=>/.test(read("companions/trivia/pursuit-board.js")), "pursuit-board.js stays ES5");
ok(tv.indexOf("PB.moveMarks") !== -1 && tv.indexOf("drawPath") !== -1, "TV draws arrows for legal move paths");
ok(tv.indexOf("pu-spot") !== -1, "TV glows legal landing spaces");
ok(tv.indexOf("tv-pu-cam") !== -1 && tv.indexOf("setCam") !== -1, "TV camera zooms with one board-layer transform");
ok(tv.indexOf("pieSvg") !== -1 && html.indexOf("tv-pu-pies") !== -1, "TV wedge tracker stays on screen");
ok(html.indexOf("tv-pu-goal") !== -1 && tv.indexOf("goalCopy") !== -1, "TV shows the objective line");
ok(tv.indexOf("pu-hq-glyph") !== -1 && tv.indexOf("wedgeIcon") !== -1, "HQ spaces draw a wedge icon");
ok(app.indexOf("function puAutoAgain") !== -1, "Roll Again still auto-rolls");
ok(app.indexOf("p-fbreak") !== -1 && app.indexOf("h-fbreak") !== -1, "Pursuit still hides a leftover Fib breakdown");
ok(phoneCss.indexOf("grid-template-columns: 1fr 1fr") !== -1, "phone answers stay a 2x2 grid");
ok(app.indexOf('name: "Roll again"') !== -1, "phone move labels stay plain text");
ok(/\.t-pu-opt\s*\{[^}]*min-height:\s*88px/.test(phoneCss), "phone move choices use big tap targets");
ok(css.indexOf(".tv-pu-cam") !== -1, "TV CSS styles the camera layer");
ok(!/\.tv-pu-board\s*\{[^}]*border-radius:\s*50%/.test(css), "board viewport is not a circular mask");
ok(typeof PB.geom === "function", "shared tile geometry is exported");
ok(tv.indexOf("PB.geom") !== -1, "TV draws tiles from the shared geometry");

function distToSeg(px, py, ax, ay, bx, by) {
  var dx = bx - ax, dy = by - ay;
  var l2 = dx * dx + dy * dy;
  var t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  var x = ax + t * dx, y = ay + t * dy;
  return Math.sqrt((px - x) * (px - x) + (py - y) * (py - y));
}
function onBoundary(poly, x, y, eps) {
  var i, a, b;
  for (i = 0; i < poly.length; i++) {
    a = poly[i];
    b = poly[(i + 1) % poly.length];
    if (distToSeg(x, y, a[0], a[1], b[0], b[1]) <= eps) return true;
  }
  return false;
}
function inPoly(poly, x, y) {
  var inside = false;
  var i, j, xi, yi, xj, yj;
  for (i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    xi = poly[i][0]; yi = poly[i][1]; xj = poly[j][0]; yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-12) + xi)) inside = !inside;
  }
  return inside;
}
function strictlyIn(poly, x, y, eps) {
  return inPoly(poly, x, y) && !onBoundary(poly, x, y, eps);
}
function tileSamples(tile) {
  var pts = [{ x: tile.cx, y: tile.cy }];
  var i, a, b, mx, my, cx, cy;
  cx = tile.cx;
  cy = tile.cy;
  for (i = 0; i < tile.poly.length; i++) {
    a = tile.poly[i];
    b = tile.poly[(i + 1) % tile.poly.length];
    mx = (a[0] + b[0]) / 2;
    my = (a[1] + b[1]) / 2;
    pts.push({ x: cx + (mx - cx) * 0.55, y: cy + (my - cy) * 0.55 });
    pts.push({ x: cx + (a[0] - cx) * 0.45, y: cy + (a[1] - cy) * 0.45 });
  }
  return pts;
}
function checkBoard(len) {
  var board = PB.build(len);
  var g = PB.geom(board, 1000);
  var layout = PB.layout(board, 1000);
  var i, j, t, s, samples, hit, p;
  console.log(len + " geometry");
  ok(g.tiles.length === board.size, len + " geometry has one tile per space", g.tiles.length);
  ok(layout.length === board.size, len + " layout returns one center per space");
  for (i = 0; i < g.tiles.length; i++) {
    t = g.tiles[i];
    ok(Math.abs(layout[i].x - Math.round(t.cx * 10) / 10) < 0.011 && Math.abs(layout[i].y - Math.round(t.cy * 10) / 10) < 0.011, len + " layout center " + i + " matches the tile");
    ok(inPoly(t.poly, t.cx, t.cy) || onBoundary(t.poly, t.cx, t.cy, 0.4), len + " center " + i + " sits inside its tile");
    hit = false;
    for (j = 0; j < t.poly.length; j++) {
      p = t.poly[j];
      if (p[0] < 1 || p[1] < 1 || p[0] > 999 || p[1] > 999) hit = true;
    }
    ok(!hit, len + " tile " + i + " sits inside the board");
  }
  hit = false;
  for (i = 0; i < g.tiles.length; i++) {
    samples = tileSamples(g.tiles[i]);
    for (s = 0; s < samples.length; s++) {
      if (s > 0 && !strictlyIn(g.tiles[i].poly, samples[s].x, samples[s].y, 0.2)) continue;
      for (j = 0; j < g.tiles.length; j++) {
        if (i === j) continue;
        if (strictlyIn(g.tiles[j].poly, samples[s].x, samples[s].y, 0.55)) hit = true;
      }
    }
  }
  ok(!hit, len + " tiles do not overlap except on shared edges");
}
checkBoard("classic");
checkBoard("quick");
console.log("token size");
ok(typeof PB.pawnRadius === "function", "pawn size comes from the shared board helper");
(function () {
  var classic = PB.build("classic");
  var g = PB.geom(classic, 1000);
  var boardPx = 941;
  var i, tile, rad, px, small = 999;
  for (i = 0; i < g.tiles.length; i++) {
    tile = g.tiles[i];
    if (tile.kind === "hub") continue;
    rad = PB.pawnRadius(tile, 1, false);
    px = rad * 2 * boardPx / 1000;
    if (px < small) small = px;
  }
  ok(small >= 48, "normal tokens are at least 48px at 1080p on classic", Math.round(small * 10) / 10);
})();
ok(!/2\.142\.\d+/.test(read("tools/pursuit-tv-test.js")), "this test does not pin a version string");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
