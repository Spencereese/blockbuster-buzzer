/* Same-name takeover, lobby presence, and host remove.
   Run from the repo root: node tools/lobby-players-test.js */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var root = path.join(__dirname, "..");
var fails = 0;
function ok(cond, msg) {
  if (!cond) { fails++; console.log("FAIL " + msg); }
  else console.log("ok   " + msg);
}
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }

var src = "";
try { src = read("gn-players.js"); } catch (e) { src = ""; }
ok(!!src, "gn-players.js exists");

var sandbox = { window: {}, console: console };
if (src) vm.runInNewContext(src, sandbox);
var P = sandbox.window.GnPlayers;
ok(!!P, "GnPlayers is on window");

var NOW = 1e12;
var STALE = 120000;

if (P) {
  ok(P.STALE_MS === STALE, "stale window is about 2 minutes");

  ok(P.nameKey("  Ada  ") === "ada", "names match after trim and case fold");
  ok(P.nameKey("ADA") === P.nameKey("ada"), "name match is case-insensitive");

  var online = { name: "Ada", on: true, seen: NOW - 5000, joined: NOW - 60000 };
  var brief = { name: "Ada", on: false, offAt: NOW - 20000, seen: NOW - 25000, joined: NOW - 60000 };
  var staleOff = { name: "Ada", on: false, offAt: NOW - STALE - 1000, seen: NOW - STALE - 2000, joined: NOW - 600000 };
  var staleSeen = { name: "Ada", on: true, seen: NOW - STALE - 1000, joined: NOW - 600000 };
  var legacy = { name: "Ada", joined: NOW - 1000 };

  ok(P.clearlyOnline(online, NOW), "fresh last-seen counts as clearly online");
  ok(!P.clearlyOnline(brief, NOW), "a brief offline blip is not clearly online");
  ok(!P.clearlyOnline(staleOff, NOW), "offline more than 2 minutes is not clearly online");
  ok(!P.clearlyOnline(staleSeen, NOW), "stale last-seen is not clearly online");
  ok(P.clearlyOnline(legacy, NOW), "a legacy row with no presence still counts as online");

  ok(P.listed(online, NOW), "online rows stay on lobby lists");
  ok(P.listed(brief, NOW), "a brief blip stays on lobby lists");
  ok(!P.listed(staleOff, NOW), "offline more than 2 minutes is hidden from lobby lists");
  ok(!P.listed(staleSeen, NOW), "stale last-seen is hidden from lobby lists");
  ok(P.listed(legacy, NOW), "legacy rows stay listed until presence says otherwise");

  var players = {
    old: { name: "Ada", on: false, offAt: NOW - 5000, score: 7, av: 2, team: "gold", joined: 10, icon: "ab" },
    bee: { name: "Bea", on: true, seen: NOW - 1000, joined: 20 }
  };
  var take = P.plan(players, " ada ", "new", NOW);
  ok(take.kind === "takeover" && take.oldId === "old", "offline same name is a takeover");
  ok(take.seat && take.seat.score === 7 && take.seat.av === 2 && take.seat.team === "gold", "takeover keeps score, avatar, and team");
  ok(take.seat.joined === 10, "takeover keeps the original join order");

  var live = {
    old: { name: "Ada", on: true, seen: NOW - 2000, joined: 10 }
  };
  var taken = P.plan(live, "Ada", "new", NOW);
  ok(taken.kind === "taken", "clearly online same name is taken");

  var mine = P.plan({ me: { name: "Ada", on: true, seen: NOW, joined: 1 } }, "Ada", "me", NOW);
  ok(mine.kind === "self", "rejoining my own uid is not a name clash");

  var fresh = P.plan(players, "Cy", "new", NOW);
  ok(fresh.kind === "fresh", "a new name joins as a new seat");

  var stalePlayers = {
    old: { name: "Ada", on: true, seen: NOW - STALE - 5, score: 3, joined: 4 }
  };
  var staleTake = P.plan(stalePlayers, "Ada", "new", NOW);
  ok(staleTake.kind === "takeover" && staleTake.oldId === "old", "stale last-seen same name is a takeover");

  var vis = P.visible({
    a: online,
    b: staleOff,
    c: { name: "Driver", on: true, seen: NOW }
  }, NOW);
  ok(vis.length === 1 && vis[0].id === "a", "visible() drops stale rows and Driver");

  ok(P.canRemove("host", "host", "guest", true), "host on a TV lobby can remove another player");
  ok(!P.canRemove("host", "host", "host", true), "host cannot remove themself");
  ok(!P.canRemove("guest", "host", "other", true), "a guest cannot remove a player");
  ok(!P.canRemove("host", "host", "guest", false), "remove is only on a TV-room lobby");
}

var lobby = read("companions/lobby/app.js");
ok(/GnPlayers|claimSeat/.test(lobby), "phone lobby uses the shared players helper");
ok(/That name is taken/.test(lobby), "phone lobby still says the name is taken");
ok(/markOnline/.test(lobby), "phone lobby writes live presence");
ok(/canRemove|data-remove|Remove /.test(lobby), "host lobby has a remove control");
ok(/confirm\(/.test(lobby), "host remove asks to confirm");

var tv = read("tv-lobby.js");
ok(/GnPlayers/.test(tv), "TV lobby uses GnPlayers");
ok(/listed|visible/.test(tv), "TV lobby hides stale player rows");

var hostsync = read("companions/hostsync.js");
ok(/claimSeat/.test(hostsync), "shared join helper exposes claimSeat");
ok(/seen/.test(hostsync), "presence writes last-seen");
ok(/onDisconnect/.test(hostsync), "presence still uses onDisconnect");

var rules = read("database.rules.json");
ok(/"seen"/.test(rules), "rules allow a last-seen field");

var registry = read("registry.js");
var sw = read("sw.js");
ok(/version:\s*"2\.142\.41"/.test(registry), "HUB.version is 2.142.41");
ok(/var CACHE = "blockbuster-hub-v228"/.test(sw), "CACHE is blockbuster-hub-v228");
ok(/"\.\/gn-players\.js"/.test(sw), "sw.js precaches gn-players.js");

if (P) {
  ok(P.normalizeCode(" abcd ") === "ABCD", "typed codes trim spaces and ignore case");
  ok(P.normalizeCode("ab-cd") === "ABCD", "typed codes drop punctuation");
  ok(P.normalizeCode("ab0d", P.JOIN_ALPHABET) === "ABOD", "0 maps to O when the join alphabet includes O");
  ok(P.normalizeCode("ab1d", P.JOIN_ALPHABET) === "ABID", "1 maps to I when the join alphabet includes I");
  ok(P.normalizeCode("ABOD", P.TV_ALPHABET) === "ABD", "O is dropped when the TV alphabet excludes O");
  ok(P.normalizeCode("AB0D", P.TV_ALPHABET) === "ABD", "0 is dropped when the TV alphabet excludes O");
  ok(P.normalizeCode("ABID", P.TV_ALPHABET) === "ABD", "I is dropped when the TV alphabet excludes I");
  ok(P.normalizeCode("AB1D", P.TV_ALPHABET) === "ABD", "1 is dropped when the TV alphabet excludes I");

  ok(P.isTransient({ code: "auth/network-request-failed" }), "auth network errors are transient");
  ok(P.isTransient({ message: "Client is offline" }), "offline Firebase errors are transient");
  ok(!P.isTransient({ message: "PERMISSION_DENIED" }), "permission errors are not retried as transient");
  ok(P.retryWait(0) > 0 && P.retryWait(2) > P.retryWait(0), "retry wait grows with the attempt");
  ok(/Trying again/.test(P.retryMessage(1, "join")), "retry message is plain and visible");
  ok(P.shouldRetry(0, 4, { code: "unavailable" }), "first transient failure retries");
  ok(!P.shouldRetry(4, 4, { code: "unavailable" }), "retries stop at the limit");
  ok(!P.shouldRetry(0, 4, { message: "PERMISSION_DENIED" }), "hard failures do not retry");
}

ok(/normalizeCode/.test(lobby) && /retry|Trying again|withRetry/.test(lobby), "phone lobby retries join and normalizes the code");
ok(/reattach|players\[uid\]|saved/.test(lobby), "phone lobby reattaches a returning seat");
ok(/\?room=/.test(tv) && /retry|create\(/.test(tv), "TV lobby retries room create");
ok(/never|blank|Opening|keep/.test(tv) || /if \(!code\)/.test(tv), "TV lobby paint still handles a missing code");
ok(/create\(tries \+ 1\)/.test(tv) || /create\(tries\+1\)/.test(tv), "TV create retries with another attempt");

var hub = read("hub.js");
ok(/normalizeCode|GnPlayers/.test(hub), "home join uses shared code normalize");

var picker = read("tv-picker.html");
var pickerJs = read("tv-picker.js");
ok(/id="pk-new"/.test(picker) && /New room/.test(picker), "TV home has a New room control");
ok(/new=1/.test(picker) || /param\("new"\)/.test(picker), "TV picker honors ?new=1");
ok(/newRoom/.test(tv) && /skipAdopt/.test(tv), "TV new room skips seat adoption");
ok(/life\.closed|why: \"new\"/.test(tv), "TV new room closes the old room");
ok(/listed/.test(tv) && /adoptPrevRoom/.test(tv), "adoptPrevRoom skips stale departed players");
ok(/data-pid/.test(tv) && /Remove /.test(tv), "TV lobby player chips offer Remove");
ok(/fresh: \"pk-new\"/.test(pickerJs) && /newRoom/.test(pickerJs), "New room is on the remote pill row");

if (fails) { console.error(fails + " failed"); process.exit(1); }
console.log("all ok");
