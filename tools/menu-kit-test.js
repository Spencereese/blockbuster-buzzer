/* Checks the game menu kit without a browser: node tools/menu-kit-test.js
   - every game the home and the TV picker list has a teaser, 3 short steps and a Play link
   - the Play links match the home's old tile links (hub.js HOME_GAMES)
   - the TV files stay ES5 (no arrow functions, let/const, template strings, classes) */
var fs = require("fs"), path = require("path"), fails = 0;
function ok(c, m) { if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); }
var root = path.join(__dirname, "..");
global.window = global; global.document = {};
require(path.join(root, "registry.js"));
require(path.join(root, "gn-teaser.js"));
var T = window.GnTeaser;
var hub = fs.readFileSync(path.join(root, "hub.js"), "utf8");
var START = ["trivia", "wheel", "close", "blockbuster", "take5tv", "words", "halls", "dungeons"];
START.forEach(function (id) {
  var g = window.HUB.companions.filter(function (c) { return c.id === id; })[0];
  ok(g && g.menu !== false, id + " is a menu game");
  ok(T.has(id) && T.html(id).indexOf("gt-" + id) !== -1, id + " has a teaser");
  var st = T.steps(id);
  ok(st.length === 3 && st.every(function (s) { return s.label.length <= 14 && T.icon(s.icon).length > 120; }), id + " has 3 short steps with icons");
  var m = T.meta(id), re = new RegExp('id: "' + id + '"[^}]*href: "([^"]+)"');
  var hubHref = (re.exec(hub) || [])[1];
  ok(m && m.href === hubHref, id + " Play link matches the home tile link (" + (m && m.href) + ")");
});
["tv-picker.js", "gn-teaser.js"].forEach(function (f) {
  var src = fs.readFileSync(path.join(root, f), "utf8");
  ok(!/=>/.test(src) && !/\b(let|const)\s/.test(src) && !/`/.test(src) && !/\bclass\s+\w+/.test(src), f + " is ES5");
});
console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
