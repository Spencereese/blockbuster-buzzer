/* Checks the game menu kit without a browser: node tools/menu-kit-test.js
   - every game the home and the TV picker list has a teaser, 3 short steps and a Play link
   - the Play links match the home's old tile links (hub.js HOME_GAMES)
   - the TV files stay ES5 (no arrow functions, let/const, template strings, classes) */
var fs = require("fs"), path = require("path"), fails = 0;
function ok(c, m) { if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); }
var root = path.join(__dirname, "..");
global.window = global; global.document = {};
require(path.join(root, "registry.js"));
require(path.join(root, "gn-glyphs.js"));
require(path.join(root, "gn-teaser.js"));
var T = window.GnTeaser;
var hub = fs.readFileSync(path.join(root, "hub.js"), "utf8");
var START = ["trivia", "wheel", "close", "survey", "charades", "dialin", "doodle", "punchline", "wtj", "blockbuster", "take5tv", "words", "halls", "dungeons", "ringout"];
START.forEach(function (id) {
  var g = window.HUB.companions.filter(function (c) { return c.id === id; })[0];
  ok(g && g.menu !== false, id + " is a menu game");
  ok(T.has(id) && T.html(id).indexOf("gt-" + id) !== -1, id + " has a teaser");
  var st = T.steps(id);
  ok(st.length === 3 && st.every(function (s) { return s.label.length <= 14 && s.pic.indexOf("<svg") === 0 && s.pic.length > 300; }), id + " has 3 short steps with drawn pictures");
  var m = T.meta(id), re = new RegExp('id: "' + id + '"[^}]*href: "([^"]+)"');
  var hubHref = (re.exec(hub) || [])[1];
  ok(m && m.href === hubHref, id + " Play link matches the home tile link (" + (m && m.href) + ")");
});
["tv-picker.js", "gn-teaser.js"].forEach(function (f) {
  var src = fs.readFileSync(path.join(root, f), "utf8");
  ok(!/=>/.test(src) && !/\b(let|const)\s/.test(src) && !/`/.test(src) && !/\bclass\s+\w+/.test(src), f + " is ES5");
});
/* no emoji or pictograph characters anywhere in the menu art or code */
var EMO = /[\u2190-\u21FF\u2300-\u23FF\u25A0-\u27BF\u2900-\u297F\u2B00-\u2BFF\uD83C-\uD83E\uFE0F]/;
["gn-teaser.js", "menu.js", "tv-picker.js", "hub.js", "menu.html", "tv-picker.html", "gn-menu.css", "gn-teaser.css"].forEach(function (f) {
  ok(!EMO.test(fs.readFileSync(path.join(root, f), "utf8")), f + " has no emoji glyphs");
});
START.forEach(function (id) {
  ["tv", "card", "stage"].forEach(function (c) { ok(!EMO.test(T.html(id, c === "tv" ? "" : c)), id + " " + c + " scene has no emoji glyphs"); });
  T.steps(id).forEach(function (s) { ok(!EMO.test(s.pic + s.label), id + " step \"" + s.label + "\" has no emoji glyphs"); });
});
console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
