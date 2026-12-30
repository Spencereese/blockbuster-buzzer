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
ok(!/2\.142\.\d+/.test(read("tools/pursuit-tv-test.js")), "this test does not pin a version string");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
