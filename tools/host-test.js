/* Voice host checks, no browser: node tools/host-test.js
   Real MP3s, the GNHost API, ES5, caption contrast, and the audition page.
   Room-host handoff in gn-host.js (window.GnHost) must stay untouched. */
var fs = require("fs");
var path = require("path");
var child = require("child_process");
var crypto = require("crypto");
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

var VOICES = [
  { id: "goofy-barker", label: "Game-Show Ham" },
  { id: "radio-demon", label: "Radio Demon" },
  { id: "squeaky-gremlin", label: "Squeaky Sidekick" },
  { id: "posh-ham", label: "Theatrical Ham" }
];
var VOICE_FILES = ["trivia-intro.mp3", "wheel-intro.mp3", "close-intro.mp3", "times-up.mp3", "final-round.mp3"];

function sha(rel) {
  return crypto.createHash("sha256").update(fs.readFileSync(path.join(root, rel))).digest("hex");
}

VOICES.forEach(function (voice) {
  VOICE_FILES.forEach(function (file) {
    var rel = "assets/host/" + voice.id + "/" + file;
    var intro = file.indexOf("intro") !== -1;
    ok(exists(rel), rel + " exists");
    if (!exists(rel)) return;
    var buf = fs.readFileSync(path.join(root, rel));
    ok(buf.length >= 8000 && buf.length <= 78000, rel + " is " + buf.length + " bytes");
    var id3 = buf.slice(0, 3).toString("ascii") === "ID3";
    var sync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
    ok(id3 || sync, rel + " has an MP3 header");
    var spec = child.spawnSync("ffprobe", [
      "-v", "error", "-select_streams", "a:0",
      "-show_entries", "stream=sample_rate,channels",
      "-of", "csv=p=0", rel
    ], { cwd: root, encoding: "utf8" });
    ok(spec.status === 0 && spec.stdout.indexOf("24000") !== -1 && /(?:^|,)1(?:\n|$)/.test(spec.stdout), rel + " is 24 kHz mono (" + spec.stdout.trim() + ")");
    var probe = child.spawnSync("ffprobe", [
      "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", rel
    ], { cwd: root, encoding: "utf8" });
    var dur = parseFloat(probe.stdout);
    var durOk = intro ? dur >= 8 && dur <= 14 : dur >= 1.4 && dur <= 2.8;
    ok(probe.status === 0 && durOk, rel + " duration " + (dur ? dur.toFixed(2) : "?") + "s");
    var decoded = child.spawnSync("ffmpeg", ["-v", "error", "-i", rel, "-f", "null", "-"], { cwd: root, encoding: "utf8" });
    ok(decoded.status === 0 && !decoded.stderr, rel + " decodes cleanly");
    var vol = child.spawnSync("ffmpeg", ["-i", rel, "-af", "volumedetect", "-f", "null", "-"], { cwd: root, encoding: "utf8" });
    var mean = /mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(vol.stderr || "");
    var db = mean ? parseFloat(mean[1]) : -99;
    ok(db > -35 && db < -3, rel + " mean volume " + db + " dB");
  });
});
VOICE_FILES.forEach(function (file) {
  ok(sha("assets/host/" + file) === sha("assets/host/goofy-barker/" + file), "root " + file + " matches goofy-barker");
});

/* ElevenLabs Monty is 44.1 kHz and longer than the 24 kHz ham packs. */
var MONTY = { id: "monty-radio", label: "Monty — Radio Showman" };
var MONTY_DUR = {
  "trivia-intro.mp3": [12, 15],
  "wheel-intro.mp3": [12, 15],
  "close-intro.mp3": [11, 15],
  "times-up.mp3": [1.5, 2.6],
  "final-round.mp3": [1.5, 2.6]
};
VOICE_FILES.forEach(function (file) {
  var rel = "assets/host/monty-radio/" + file;
  var intro = file.indexOf("intro") !== -1;
  ok(exists(rel), rel + " exists");
  if (!exists(rel)) return;
  var buf = fs.readFileSync(path.join(root, rel));
  var minB = intro ? 100000 : 8000;
  var maxB = intro ? 300000 : 80000;
  ok(buf.length >= minB && buf.length <= maxB, rel + " is " + buf.length + " bytes");
  var id3 = buf.slice(0, 3).toString("ascii") === "ID3";
  var sync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  ok(id3 || sync, rel + " has an MP3 header");
  var spec = child.spawnSync("ffprobe", [
    "-v", "error", "-select_streams", "a:0",
    "-show_entries", "stream=sample_rate,channels",
    "-of", "csv=p=0", rel
  ], { cwd: root, encoding: "utf8" });
  ok(spec.status === 0 && spec.stdout.indexOf("44100") !== -1 && /(?:^|,)1(?:\n|$)/.test(spec.stdout), rel + " is 44.1 kHz mono (" + spec.stdout.trim() + ")");
  var probe = child.spawnSync("ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", rel
  ], { cwd: root, encoding: "utf8" });
  var dur = parseFloat(probe.stdout);
  var bounds = MONTY_DUR[file];
  ok(probe.status === 0 && dur >= bounds[0] && dur <= bounds[1], rel + " duration " + (dur ? dur.toFixed(2) : "?") + "s");
  var decoded = child.spawnSync("ffmpeg", ["-v", "error", "-i", rel, "-f", "null", "-"], { cwd: root, encoding: "utf8" });
  ok(decoded.status === 0 && !decoded.stderr, rel + " decodes cleanly");
  var vol = child.spawnSync("ffmpeg", ["-i", rel, "-af", "volumedetect", "-f", "null", "-"], { cwd: root, encoding: "utf8" });
  var mean = /mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(vol.stderr || "");
  var db = mean ? parseFloat(mean[1]) : -99;
  ok(db > -35 && db < -3, rel + " mean volume " + db + " dB");
});

var hostSrc = read("gn-host.js");
ok(hostSrc.indexOf("root.GnHost") !== -1 && hostSrc.indexOf("isGone") !== -1, "gn-host.js still exports room-host GnHost");
ok(hostSrc.indexOf("GNHost") === -1, "gn-host.js is not the voice host");

var src = read("gn-voice.js");
ok(!/=>/.test(src) && !/\b(let|const)\s/.test(src) && !/`/.test(src) && !/\bclass\s+\w+/.test(src), "gn-voice.js is ES5");
ok(src.indexOf("gn_host_voice") !== -1, "voice preference key is gn_host_voice");
ok(src.indexOf("gn_host_voice_id") !== -1, "voice id key is gn_host_voice_id");
ok(src.indexOf("assets/host/") !== -1, "clips resolve under assets/host");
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
ok(global.GNHost.isEnabled() === false, "voice defaults off");
global.GNHost.setEnabled(false);
ok(store.gn_host_voice === "0" && global.GNHost.isEnabled() === false, "setEnabled(false) persists gn_host_voice=0");
global.GNHost.setEnabled(true);
ok(store.gn_host_voice === "1" && global.GNHost.isEnabled() === true, "setEnabled(true) persists gn_host_voice=1");

ok(global.GNHost.voices && global.GNHost.voices.length === 5, "GNHost.voices lists five voices");
var voiceLabels = {};
(global.GNHost.voices || []).forEach(function (v) { voiceLabels[v.id] = v.label; });
VOICES.concat([MONTY]).forEach(function (voice) {
  ok(voiceLabels[voice.id] === voice.label, "voice " + voice.id + " is labeled " + voice.label);
});
ok(typeof global.GNHost.getVoice === "function" && typeof global.GNHost.setVoice === "function", "GNHost.getVoice and setVoice exist");
ok(global.GNHost.getVoice() === "monty-radio", "voice defaults to monty-radio");
store.gn_host_voice_id = "goofy-barker";
delete store.gn_host_voice_migrated;
ok(global.GNHost.getVoice() === "monty-radio" && store.gn_host_voice_id === "monty-radio", "stored goofy-barker default moves to monty-radio");
global.GNHost.setVoice("squeaky-gremlin");
ok(store.gn_host_voice_id === "squeaky-gremlin" && global.GNHost.getVoice() === "squeaky-gremlin", "setVoice persists gn_host_voice_id");
global.GNHost.setVoice("not-a-voice");
ok(global.GNHost.getVoice() === "squeaky-gremlin", "unknown voice id is ignored");
global.GNHost.setVoice("radio-demon");
ok(global.GNHost.getVoice() === "radio-demon", "setVoice(radio-demon) switches the active voice");
global.GNHost.setVoice("goofy-barker");
ok(store.gn_host_voice_id === "goofy-barker" && global.GNHost.getVoice() === "goofy-barker", "explicit Game-Show Ham still sticks");
global.GNHost.setVoice("monty-radio");
ok(store.gn_host_voice_id === "monty-radio" && global.GNHost.getVoice() === "monty-radio", "setVoice returns to monty-radio");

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
ok(page.indexOf("data-voice") !== -1 && page.indexOf(">Voice<") !== -1, "audition page has a Voice row");
VOICES.concat([MONTY]).forEach(function (voice) {
  ok(page.indexOf('data-voice="' + voice.id + '"') !== -1 && page.indexOf(voice.label) !== -1, "audition page offers " + voice.label);
});
ok(page.indexOf('data-voice="monty-radio" aria-pressed="true"') !== -1, "audition page starts on Monty — Radio Showman");
ok(contrast("#fff8ef", "#241833") >= 4.5, "unselected chip contrast");
ok(contrast("#1a1030", "#f5c518") >= 4.5, "selected chip contrast");

var syntax = child.spawnSync(process.execPath, ["--check", "gn-voice.js"], { cwd: root, encoding: "utf8" });
ok(syntax.status === 0, "gn-voice.js passes node --check");
var pageSyntax = child.spawnSync(process.execPath, ["--check", "tools/host-test.js"], { cwd: root, encoding: "utf8" });
ok(pageSyntax.status === 0, "host-test.js passes node --check");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
