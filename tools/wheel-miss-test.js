/* Missed-letter callout, buzzer, and phone vibrate for Wheel of Misfortune.
   node tools/wheel-miss-test.js */
var path = require("path");
var fails = 0;
function ok(c, m) { if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); }

global.window = global;
require(path.join(__dirname, "..", "companions", "wheel", "puzzles.js"));
require(path.join(__dirname, "..", "companions", "wheel", "engine.js"));
var E = window.WheelEngine;
var newGame = E.newGame;
E.newGame = function (order, pz, now, sec, opt) {
  opt = opt || {};
  if (opt.toss == null) opt.toss = 0;
  if (opt.bonus == null) opt.bonus = 0;
  if (opt.speed == null) opt.speed = 0;
  return newGame(order, pz, now, sec, opt);
};

function missState(letter) {
  var s = E.newGame(["p1", "p2"], [0, 0, 0], 1);
  var spun = E.act(s, "p1", "spin", { w: 0, ms: 2200 }, 20);
  if (!spun.ok) return null;
  s = E.land(spun.state, 3000);
  var moved = E.act(s, "p1", "letter", letter, 4000);
  return moved.ok ? moved.state : null;
}

var missed = missState("Q");
ok(missed && missed.e && missed.e.k === "miss" && missed.e.l === "Q", "a Q that is not on the board is a miss");
var call = E.missCallout("q");
ok(call.title === "No Q's" && call.sub === "No Q in the puzzle \u2014 next player!", "miss callout names the letter");
var line = E.describe(missed.e, function (id) { return id === "p1" ? "Sam" : "Alex"; });
ok(line.tone === "bad" && line.text === call.sub, "miss banner is the bad callout");

var s = E.newGame(["p1", "p2"], [0, 0, 0], 1);
s.rb.p1 = 500;
var spunV = E.act(s, "p1", "spin", { w: 0, ms: 2200 }, 20);
s = E.land(spunV.state, 3000);
/* Put the turn back so a vowel can be bought, then pick a vowel that is absent. */
s.ph = "turn";
var vowel = E.act(s, "p1", "vowel", "U", 4000);
ok(vowel.ok && vowel.state.e.k === "vmiss", "a missing vowel is a vmiss");
var vline = E.describe(vowel.state.e, function () { return "Sam"; });
ok(vline.tone === "bad" && vline.text.indexOf("No U in the puzzle") === 0, "vowel miss uses the same callout");

var hit = missState("T");
ok(hit && hit.e.k === "hit" && E.describe(hit.e, function () { return "Sam"; }).tone === "good", "a letter that hits stays a good chime line");

function FakeCtx() {
  this.state = "running";
  this.currentTime = 0;
  this.destination = {};
  this.made = [];
}
FakeCtx.prototype.resume = function () { this.state = "running"; return Promise.resolve(); };
FakeCtx.prototype.createBuffer = function () { return {}; };
FakeCtx.prototype.createBufferSource = function () {
  return { buffer: null, connect: function () {}, start: function () {}, noteOn: function () {} };
};
FakeCtx.prototype.createGain = function () {
  return {
    gain: { setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} },
    connect: function () {}
  };
};
FakeCtx.prototype.createOscillator = function () {
  var osc = {
    type: "",
    freqs: [],
    ramps: [],
    frequency: {
      setValueAtTime: function (v, t) { osc.freqs.push([v, t]); },
      exponentialRampToValueAtTime: function (v, t) { osc.ramps.push([v, t]); }
    },
    connect: function () {},
    start: function (t) { osc.started = t; },
    stop: function () {},
    noteOn: function (t) { osc.started = t; },
    noteOff: function () {}
  };
  this.made.push(osc);
  return osc;
};

var ctx = null;
window.AudioContext = function () { ctx = new FakeCtx(); return ctx; };
window.WheelSound = { muted: function () { return false; }, ready: function () { return false; } };
window.HubSound = { quiet: function () { return false; } };

ok(window.WheelTone.event({ k: "miss", l: "Q", id: 1 }) === false, "a miss stays silent until a tap unlocks audio");
ok(ctx === null, "unlock does not open an audio context by itself");
ok(window.WheelTone.unlock() === true && ctx && ctx.state === "running", "a tap unlocks and resumes the audio context");
ok(window.WheelTone.event({ k: "miss", l: "Q", id: 2 }) === true, "an unlocked miss plays");
var starts = ctx.made.map(function (osc) { return osc.started; }).filter(function (t) { return typeof t === "number"; });
ok(starts.some(function (t) { return t < 0.05; }) && starts.some(function (t) { return t >= 0.25; }), "the miss is two beats, ehh-ehh");
var missCount = ctx.made.length;
ok(window.WheelTone.event({ k: "hit", l: "T", n: 1, id: 3 }) === true, "a hit plays");
var hitFreqs = [];
ctx.made.slice(missCount).forEach(function (osc) {
  osc.freqs.forEach(function (pair) { hitFreqs.push(pair[0]); });
});
ok(hitFreqs.some(function (f) { return f >= 1200; }) && hitFreqs.every(function (f) { return f >= 800; }), "the hit is a high ding, not the buzzer");

window.WheelSound = { muted: function () { return true; } };
var before = ctx.made.length;
ok(window.WheelTone.event({ k: "miss", l: "Z", id: 4 }) === false && ctx.made.length === before, "Sound off plays nothing");
window.WheelSound = { muted: function () { return false; } };
window.HubSound = { quiet: function () { return true; } };
ok(window.WheelTone.event({ k: "miss", l: "Z", id: 5 }) === false && ctx.made.length === before, "Quiet mode plays nothing");

var vibes = [];
function stubNav(ua, plat, touches, vibrate) {
  function set(name, value) {
    try {
      Object.defineProperty(navigator, name, { configurable: true, get: function () { return value; } });
    } catch (e) {}
  }
  set("userAgent", ua);
  set("platform", plat);
  set("maxTouchPoints", touches);
  navigator.vibrate = vibrate;
}
stubNav("Mozilla/5.0 (X11; Linux x86_64)", "Linux", 0, function (pattern) { vibes.push(pattern); return true; });
ok(window.WheelVibe.miss() === true && vibes.length === 1 && vibes[0].length >= 3, "a supported phone gets a short miss buzz");

vibes = [];
stubNav("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "iPhone", 5, function (pattern) { vibes.push(pattern); return true; });
ok(window.WheelVibe.miss() === false && vibes.length === 0, "iPhone Safari is not asked to vibrate");

stubNav("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", "MacIntel", 5, function (pattern) { vibes.push(pattern); return true; });
ok(window.WheelVibe.miss() === false && vibes.length === 0, "iPadOS is not asked to vibrate");

stubNav("Mozilla/5.0", "Linux", 0, function () { throw new Error("nope"); });
var threw = false;
try { ok(window.WheelVibe.miss() === false, "a vibrate throw is swallowed"); }
catch (e) { threw = true; ok(false, "vibrate threw out of the wrapper"); }
ok(!threw, "vibrate errors stay inside the wrapper");

stubNav("Mozilla/5.0", "Linux", 0, undefined);
ok(window.WheelVibe.miss() === false, "a browser without vibrate is skipped");

console.log(fails ? fails + " failed" : "all ok");
process.exit(fails ? 1 : 0);
