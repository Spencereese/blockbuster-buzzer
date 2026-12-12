/* Voice host checks, no browser: node tools/host-test.js
   Real MP3s, the GNHost API, ES5, caption contrast, and the audition page.
   Room-host handoff in gn-host.js (window.GnHost) must stay untouched. */
var fs = require("fs");
var path = require("path");
var child = require("child_process");
var fails = 0;
function ok(c, m) { if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); }

var root = path.join(__dirname, "..");
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
function exists(rel) { try { return fs.statSync(path.join(root, rel)).isFile(); } catch (e) { return false; } }

var CLIPS = [
  { id: "trivia", file: "assets/host/trivia-intro.mp3", kind: "intro", min: 10, max: 14, minB: 40000, maxB: 90000 },
  { id: "wheel", file: "assets/host/wheel-intro.mp3", kind: "intro", min: 10, max: 14, minB: 40000, maxB: 90000 },
  { id: "close", file: "assets/host/close-intro.mp3", kind: "intro", min: 10, max: 14, minB: 40000, maxB: 90000 },
  { id: "times-up", file: "assets/host/times-up.mp3", kind: "sting", min: 1.5, max: 2.6, minB: 4000, maxB: 30000 },
  { id: "final-round", file: "assets/host/final-round.mp3", kind: "sting", min: 1.5, max: 2.6, minB: 4000, maxB: 30000 }
];

CLIPS.forEach(function (clip) {
  ok(exists(clip.file), clip.file + " exists");
  if (!exists(clip.file)) return;
  var buf = fs.readFileSync(path.join(root, clip.file));
  var bytes = buf.length;
  ok(bytes >= clip.minB && bytes <= clip.maxB, clip.file + " is " + bytes + " bytes");
  var id3 = buf.slice(0, 3).toString("ascii") === "ID3";
  var sync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  ok(id3 || sync, clip.file + " has an MP3 header");
  var probe = child.spawnSync("ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", clip.file
  ], { cwd: root, encoding: "utf8" });
  var dur = parseFloat(probe.stdout);
  ok(probe.status === 0 && dur >= clip.min && dur <= clip.max, clip.file + " duration " + dur.toFixed(2) + "s");
  var decoded = child.spawnSync("ffmpeg", ["-v", "error", "-i", clip.file, "-f", "null", "-"], { cwd: root, encoding: "utf8" });
  ok(decoded.status === 0 && !decoded.stderr, clip.file + " decodes cleanly");
  var vol = child.spawnSync("ffmpeg", ["-i", clip.file, "-af", "volumedetect", "-f", "null", "-"], { cwd: root, encoding: "utf8" });
  var mean = /mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(vol.stderr || "");
  var db = mean ? parseFloat(mean[1]) : -99;
  ok(db > -35 && db < -3, clip.file + " mean volume " + db + " dB (not silence)");
});

var hostSrc = read("gn-host.js");
ok(hostSrc.indexOf("root.GnHost") !== -1 && hostSrc.indexOf("isGone") !== -1, "gn-host.js still exports room-host GnHost");
ok(hostSrc.indexOf("GNHost") === -1, "gn-host.js is not the voice host");

var src = read("gn-voice.js");
ok(!/=>/.test(src) && !/\b(let|const)\s/.test(src) && !/`/.test(src) && !/\bclass\s+\w+/.test(src), "gn-voice.js is ES5");
ok(src.indexOf("gn_host_voice") !== -1, "voice preference key is gn_host_voice");
ok(src.indexOf('"Enter"') !== -1 && src.indexOf('"Escape"') !== -1 && src.indexOf('" "') !== -1, "Skip listens for Enter, Space, and Escape");
ok(src.indexOf("AnalyserNode") !== -1 || src.indexOf("createAnalyser") !== -1, "lip sync uses an analyser");
ok(src.indexOf("Unmute host") !== -1, "autoplay block has an Unmute host control");

var EMO = /[\u2190-\u21FF\u2300-\u23FF\u25A0-\u27BF\u2900-\u297F\u2B00-\u2BFF\uD83C-\uD83E\uFE0F]/;
["gn-voice.js", "gn-voice.css", "host-preview.html", "tools/host-test.js"].forEach(function (f) {
  ok(!EMO.test(read(f)), f + " has no emoji glyphs");
});

var store = {};
global.window = global;
global.localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function (k, v) { store[k] = String(v); }
};
require(path.join(root, "gn-host.js"));
require(path.join(root, "gn-voice.js"));
ok(typeof global.GnHost.isGone === "function" && typeof global.GnHost.successor === "function", "GnHost room API still loads");
ok(global.GNHost && typeof global.GNHost.intro === "function" && typeof global.GNHost.sting === "function", "GNHost.intro and GNHost.sting exist");
ok(typeof global.GNHost.isEnabled === "function" && typeof global.GNHost.setEnabled === "function", "GNHost voice toggle exists");
ok(typeof global.GNHost.pose === "function", "GNHost.pose exists for the audition");
ok(global.GNHost.isEnabled() === true, "voice defaults on");
global.GNHost.setEnabled(false);
ok(store.gn_host_voice === "0" && global.GNHost.isEnabled() === false, "setEnabled(false) persists gn_host_voice=0");
global.GNHost.setEnabled(true);
ok(store.gn_host_voice === "1" && global.GNHost.isEnabled() === true, "setEnabled(true) persists gn_host_voice=1");

var cat = global.GNHost.catalog();
var byId = {};
cat.forEach(function (row) { byId[row.id] = row; });
var POSES = { idle: 1, smirk: 1, explain: 1, hype: 1, roast: 1 };
CLIPS.forEach(function (clip) {
  var row = byId[clip.id];
  ok(!!row && row.kind === clip.kind && row.file === path.posix.basename(clip.file), clip.id + " is catalogued");
  if (!row) return;
  ok(row.cues && row.cues.length >= 1, clip.id + " has captions");
  (row.cues || []).forEach(function (cue) {
    ok(POSES[cue.pose] === 1 && cue.text && cue.t >= 0, clip.id + " cue " + cue.t + " " + cue.pose);
  });
});
["idle", "smirk", "explain", "hype", "roast"].forEach(function (pose) {
  ok(global.GNHost.poseLine(pose).length > 8, "pose line for " + pose);
});

var css = read("gn-voice.css");
function cssVar(name) {
  var m = new RegExp(name + ":\\s*(#[0-9a-fA-F]{6})").exec(css);
  return m && m[1];
}
function lin(c) { c = c / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function lum(hex) {
  var r = lin(parseInt(hex.slice(1, 3), 16));
  var g = lin(parseInt(hex.slice(3, 5), 16));
  var b = lin(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  var hi = Math.max(lum(a), lum(b));
  var lo = Math.min(lum(a), lum(b));
  return (hi + 0.05) / (lo + 0.05);
}
var plate = cssVar("--gnv-plate");
var ink = cssVar("--gnv-ink");
var gold = cssVar("--gnv-gold");
var skip = cssVar("--gnv-skip");
var skipInk = cssVar("--gnv-skip-ink");
ok(plate && ink && contrast(ink, plate) >= 4.5, "caption " + ink + " on " + plate + " is " + (plate && ink ? contrast(ink, plate).toFixed(2) : "?") + ":1");
ok(gold && plate && contrast(gold, plate) >= 4.5, "kicker " + gold + " on " + plate + " passes 4.5:1");
ok(skip && skipInk && contrast(skipInk, skip) >= 4.5, "Skip " + skipInk + " on " + skip + " passes 4.5:1");
["gnv-enter", "gnv-bob", "gnv-blink", "data-pose=\"smirk\"", "data-pose=\"explain\"", "data-pose=\"hype\"", "data-pose=\"roast\"", "gnv-maw"].forEach(function (bit) {
  ok(css.indexOf(bit) !== -1, "css has " + bit);
});

var page = read("host-preview.html");
ok(page.indexOf("gn-voice.js") !== -1 && page.indexOf("gn-voice.css") !== -1, "audition page loads the module");
["trivia", "wheel", "close", "times-up", "final-round", "idle", "smirk", "explain", "hype", "roast"].forEach(function (id) {
  ok(page.indexOf(id) !== -1, "audition page offers " + id);
});
ok(page.indexOf("voice-toggle") !== -1 && page.indexOf("Skip") !== -1, "audition page has the voice toggle and Skip");
ok(page.indexOf("data-intro") !== -1 && page.indexOf("data-sting") !== -1 && page.indexOf("data-pose") !== -1, "audition controls are wired");

var syntax = child.spawnSync(process.execPath, ["--check", "gn-voice.js"], { cwd: root, encoding: "utf8" });
ok(syntax.status === 0, "gn-voice.js passes node --check");
var pageSyntax = child.spawnSync(process.execPath, ["--check", "tools/host-test.js"], { cwd: root, encoding: "utf8" });
ok(pageSyntax.status === 0, "host-test.js passes node --check");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
