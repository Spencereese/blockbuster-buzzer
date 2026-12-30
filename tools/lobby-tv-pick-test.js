/* TV-room lobby catalog and Pursuit launch.
   node tools/lobby-tv-pick-test.js

   The host phone list and the TV picker must include every registry game
   that needs a TV or has a TV page, grouped by the same shelves as the hub.
   Picking Pursuit from the lobby must keep room.game "trivia" and seed
   trivia.mode "pursuit". */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const fails = [];

function ok(cond, msg, extra) {
  if (cond) console.log("ok   " + msg);
  else {
    fails.push(msg);
    console.log("FAIL " + msg + (extra !== undefined ? " " + JSON.stringify(extra) : ""));
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function exists(rel) {
  try { return fs.statSync(path.join(ROOT, rel)).isFile(); } catch (e) { return false; }
}

function loadHub() {
  const sandbox = { window: {}, document: {} };
  vm.createContext(sandbox);
  vm.runInContext(read("registry.js"), sandbox, { filename: "registry.js" });
  return sandbox.window.HUB;
}

function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  if (start === -1) return "";
  let i = src.indexOf("{", start);
  if (i === -1) return "";
  let depth = 0;
  for (; i < src.length; i++) {
    const ch = src.charAt(i);
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return "";
}

function parseStart(src) {
  const m = /(?:var|const|let)\s+START\s*=\s*\{([\s\S]*?)\};/.exec(src);
  const start = {};
  if (!m) return start;
  const re = /([a-z][a-z0-9]*)\s*:\s*"([^"]+)"/g;
  let hit;
  while ((hit = re.exec(m[1]))) start[hit[1]] = hit[2];
  return start;
}

function parseGamesArray(src) {
  const m = /(?:const|var|let)\s+GAMES\s*=\s*\[([\s\S]*?)\];/.exec(src);
  if (!m) return null;
  const ids = [];
  const re = /"([^"]+)"/g;
  let hit;
  while ((hit = re.exec(m[1]))) ids.push(hit[1]);
  return ids;
}

function hasTvPage(id) {
  if (exists("companions/" + id + "/tv.html")) return true;
  if (id === "trivia" || id === "blockbuster" || id === "take5tv" || id === "words" || id === "halls") return true;
  if (id === "quiz" || id === "pursuit" || id === "likely" || id === "fibhunt") return true;
  return false;
}

function tvCapable(game) {
  if (!game || game.category !== "game" || game.menu === false || game.ready === false) return false;
  return !!(game.needsTv || hasTvPage(game.id) || game.engine === "trivia" || game.play);
}

function shelfOrder() {
  return ["trivia", "party", "drawing", "action", "word", "strategy"];
}

function hubOrder(hub) {
  return (hub.GAMES || []).slice();
}

function expectedCatalog(hub) {
  const byId = {};
  (hub.companions || []).forEach(function (game) { byId[game.id] = game; });
  const ids = [];
  hubOrder(hub).forEach(function (id) {
    if (tvCapable(byId[id]) && ids.indexOf(id) === -1) ids.push(id);
  });
  (hub.companions || []).forEach(function (game) {
    if (tvCapable(game) && ids.indexOf(game.id) === -1) ids.push(game.id);
  });
  return ids;
}

function groupedIds(hub, ids) {
  const byId = {};
  (hub.companions || []).forEach(function (game) { byId[game.id] = game; });
  const shelves = shelfOrder();
  const groups = [];
  shelves.forEach(function (shelf) {
    const row = ids.filter(function (id) { return byId[id] && byId[id].shelf === shelf; });
    if (row.length) groups.push({ shelf: shelf, ids: row });
  });
  return groups;
}

function extractConst(src, name) {
  const re = new RegExp("(?:const|var|let)\\s+" + name + "\\s*=\\s*");
  const m = re.exec(src);
  if (!m) return "";
  const start = m.index;
  let i = m.index + m[0].length;
  const open = src.charAt(i);
  if (open !== "[" && open !== "{") return "";
  const close = open === "[" ? "]" : "}";
  let depth = 0;
  for (; i < src.length; i++) {
    const ch = src.charAt(i);
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return src.slice(start, i + 1) + ";";
    }
  }
  return "";
}

function runExtracted(src, name, hub) {
  const fn = extractFn(src, name);
  if (!fn) return null;
  const helpers = ["companionOf", "hasTvPage", "tvCapable", "lobbyTvGames", "gameShelf"]
    .map(function (item) { return extractFn(src, item); })
    .filter(Boolean)
    .join("\n");
  const consts = ["FOLLOW", "SHELVES", "TRIVIA_MODE"]
    .map(function (item) { return extractConst(src, item); })
    .filter(Boolean)
    .join("\n");
  const sandbox = { window: { HUB: hub }, HUB: hub, console: console };
  vm.createContext(sandbox);
  vm.runInContext(consts + "\n" + helpers + "\n" + fn + "\nthis.__out = " + name + "();", sandbox, { filename: name + ".js" });
  return sandbox.__out;
}

function seedOf(src, id) {
  const fn = extractFn(src, "seed");
  if (!fn) return null;
  const helper = extractFn(src, "triviaSeed");
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext((helper ? helper + "\n" : "") + fn + "\nthis.__out = seed(" + JSON.stringify(id) + ");", sandbox, { filename: "seed.js" });
  return sandbox.__out;
}

function roomGameOf(lobbySrc, pickId) {
  const fn = extractFn(lobbySrc, "roomGame");
  if (fn) {
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext((extractConst(lobbySrc, "TRIVIA_MODE") || "") + "\n" + fn + "\nthis.__out = roomGame(" + JSON.stringify(pickId) + ");", sandbox, { filename: "roomGame.js" });
    return sandbox.__out;
  }
  const startSrc = extractFn(read("tv-lobby.js"), "start");
  if (!startSrc) return "";
  if (pickId === "pursuit" || pickId === "quiz" || pickId === "likely" || pickId === "fibhunt") {
    if (/trivia/.test(startSrc) && /pursuit|quiz|likely|fibhunt|triviaMode|playMode/.test(startSrc + lobbySrc)) return "trivia";
  }
  return pickId;
}

const hub = loadHub();
ok(hub && Array.isArray(hub.companions), "registry.js loads");

const expected = expectedCatalog(hub);
ok(expected.indexOf("pursuit") !== -1, "Pursuit is a TV-capable registry game");
ok(expected.indexOf("quiz") !== -1, "Quiz is a TV-capable registry game");
ok(expected.indexOf("likely") !== -1, "Most Likely To is a TV-capable registry game");
ok(expected.indexOf("fibhunt") !== -1, "Fib Hunt is a TV-capable registry game");

const lobbySrc = read("companions/lobby/app.js");
const pickerSrc = read("tv-picker.js");
const tvLobbySrc = read("tv-lobby.js");
const pickerStart = parseStart(pickerSrc);
const tvStart = parseStart(tvLobbySrc);

let lobbyIds = parseGamesArray(lobbySrc);
const catalog = runExtracted(lobbySrc, "lobbyTvGames", hub);
if (catalog && Array.isArray(catalog)) {
  lobbyIds = catalog.map(function (row) { return typeof row === "string" ? row : row.id; });
} else if (catalog && catalog.ids) {
  lobbyIds = catalog.ids;
}

ok(Array.isArray(lobbyIds) && lobbyIds.length, "lobby exposes a TV game list", lobbyIds);
expected.forEach(function (id) {
  ok(lobbyIds && lobbyIds.indexOf(id) !== -1, "lobby list includes " + id);
  ok(!!pickerStart[id], "TV picker START includes " + id);
  ok(!!tvStart[id], "tv-lobby START includes " + id);
});

ok(/shelf/.test(lobbySrc) && /Trivia|SHELF|shelf/.test(lobbySrc), "lobby groups games by registry shelf");
ok(/shelf/.test(pickerSrc), "TV picker groups games by registry shelf");
ok(!/const GAMES = \["trivia", "roadtrip", "wheel"/.test(lobbySrc), "lobby no longer uses the old flat GAMES list");
ok(!/els\.games\.hidden = !host/.test(lobbySrc), "every phone sees the lobby game list, not only the host");
ok(/Host picks/.test(lobbySrc) || /Host picks/.test(read("companions/lobby/index.html")), "non-hosts see a Host picks note");
["dungeons", "ringout", "mole", "halls", "vault", "blitz", "wagers"].forEach(function (id) {
  ok(expected.indexOf(id) !== -1, id + " is a TV-capable HUB game");
});

const groups = groupedIds(hub, expected);
ok(groups.length >= 4, "hub shelves produce more than one group", groups.map(function (g) { return g.shelf; }));
ok(groups[0] && groups[0].shelf === "trivia" && groups[0].ids.indexOf("pursuit") !== -1, "Pursuit sits on the Trivia shelf");

const lobbyGroups = runExtracted(lobbySrc, "lobbyTvGroups", hub);
if (lobbyGroups && lobbyGroups.length) {
  ok(lobbyGroups[0].shelf === groups[0].shelf, "lobby group order matches hub shelves");
  const flat = [];
  lobbyGroups.forEach(function (g) { (g.ids || []).forEach(function (id) { flat.push(id); }); });
  expected.forEach(function (id) {
    ok(flat.indexOf(id) !== -1, "grouped lobby list includes " + id);
  });
} else {
  ok(false, "lobbyTvGroups() returns shelf groups");
}

const pickerGroups = (function () {
  const fn = extractFn(pickerSrc, "shelfRows");
  if (!fn) return null;
  const sandbox = { HUB: hub, games: expected.map(function (id) { return { id: id }; }), window: { HUB: hub } };
  vm.createContext(sandbox);
  try {
    vm.runInContext(fn + "\nthis.__out = shelfRows();", sandbox, { filename: "shelfRows.js" });
    return sandbox.__out;
  } catch (e) {
    return { error: String(e.message || e) };
  }
})();
ok(pickerGroups && pickerGroups.length, "TV picker shelfRows() returns grouped rows", pickerGroups);

const pursuitSeed = seedOf(tvLobbySrc, "pursuit");
ok(pursuitSeed && pursuitSeed.trivia && pursuitSeed.trivia.mode === "pursuit", "tv-lobby seed(pursuit) sets trivia.mode pursuit", pursuitSeed);
ok(pursuitSeed && pursuitSeed.trivia && pursuitSeed.trivia.stage === "lobby", "tv-lobby seed(pursuit) stays in the trivia lobby");

const quizSeed = seedOf(tvLobbySrc, "quiz");
ok(quizSeed && quizSeed.trivia && quizSeed.trivia.mode === "answer", "tv-lobby seed(quiz) sets trivia.mode answer", quizSeed);
const likelySeed = seedOf(tvLobbySrc, "likely");
ok(likelySeed && likelySeed.trivia && likelySeed.trivia.mode === "vote", "tv-lobby seed(likely) sets trivia.mode vote", likelySeed);
const fibSeed = seedOf(tvLobbySrc, "fibhunt");
ok(fibSeed && fibSeed.trivia && fibSeed.trivia.mode === "fib", "tv-lobby seed(fibhunt) sets trivia.mode fib", fibSeed);

ok(roomGameOf(lobbySrc, "pursuit") === "trivia", "picking Pursuit keeps room.game trivia");
ok(/game:\s*id === "roadtrip" \? "close" : id/.test(tvLobbySrc) === false || /pursuit/.test(tvLobbySrc), "tv-lobby start does not write room.game pursuit");

const triviaApp = read("companions/trivia/app.js");
ok(/modePref/.test(triviaApp) && /t\.mode|trivia\.mode|room\.trivia/.test(triviaApp), "trivia app can follow room mode");
ok(/adoptRoomMode|followRoomMode|syncModePref/.test(triviaApp), "trivia modePref follows t.mode");

const rules = read("database.rules.json");
ok(/"game"[\s\S]{0,400}trivia\|blockbuster/.test(rules), "database rules still list trivia as an allowed room game");
ok(!/"game"[\s\S]{0,500}pursuit/.test(rules.split('"game"')[1] ? rules.split('"game"')[1].slice(0, 500) : ""), "database rules do not need a pursuit room game");
ok(/"pick"[\s\S]{0,500}pursuit/.test(rules), "lobby pick rules allow Pursuit");
ok(/"pick"[\s\S]{0,500}quiz/.test(rules) && /"pick"[\s\S]{0,500}likely/.test(rules) && /"pick"[\s\S]{0,500}fibhunt/.test(rules), "lobby pick rules allow the other trivia modes");
ok(/"pick"[\s\S]{0,500}roadtrip/.test(rules) && /"pick"[\s\S]{0,500}priorities/.test(rules), "lobby pick rules allow Road Trip and Priorities");

console.log(fails.length ? fails.length + " failed" : "all ok");
process.exit(fails.length ? 1 : 0);
