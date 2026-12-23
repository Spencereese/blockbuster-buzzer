/* Discover every game the hub offers from registry.js, hub.js, and tv-picker.js.
   A newly added registry game is covered automatically: missing adapters fail. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "../..");

function loadHub() {
  const sandbox = { window: {}, document: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "registry.js"), "utf8"), sandbox, { filename: "registry.js" });
  return sandbox.window.HUB;
}

function parseHomeGames() {
  const src = fs.readFileSync(path.join(ROOT, "hub.js"), "utf8");
  const m = /var HOME_GAMES = \[([\s\S]*?)\];/.exec(src);
  if (!m) return [];
  const ids = [];
  const re = /\{\s*id:\s*"([^"]+)"/g;
  let hit;
  while ((hit = re.exec(m[1]))) ids.push(hit[1]);
  return ids;
}

function parseTvStart() {
  const src = fs.readFileSync(path.join(ROOT, "tv-picker.js"), "utf8");
  const m = /var START = \{([\s\S]*?)\};/.exec(src);
  if (!m) return {};
  const start = {};
  const re = /([a-z][a-z0-9]*)\s*:\s*"([^"]+)"/g;
  let hit;
  while ((hit = re.exec(m[1]))) start[hit[1]] = hit[2];
  return start;
}

function byId(hub, id) {
  const list = (hub && hub.companions) || [];
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

function discover() {
  const hub = loadHub();
  if (!hub || !Array.isArray(hub.companions)) throw new Error("registry.js did not set HUB.companions");
  const homeIds = parseHomeGames();
  const start = parseTvStart();
  const games = [];
  hub.companions.forEach(function (game) {
    if (!game || game.ready === false || game.menu === false) return;
    if (game.category !== "game") return;
    games.push({
      id: game.id,
      title: game.title,
      href: game.href,
      play: game.play || "",
      engine: game.engine || "",
      players: game.players || [2, 8],
      needsTv: !!game.needsTv,
      onHomeList: homeIds.indexOf(game.id) !== -1,
      onTvPicker: !!start[game.id],
      tvStart: start[game.id] || ""
    });
  });
  const helpers = [];
  hub.companions.forEach(function (game) {
    if (!game || game.ready === false) return;
    if (game.category === "game") return;
    if (game.id === "room" || game.id === "lobby") return;
    helpers.push({
      id: game.id,
      title: game.title,
      href: game.href,
      menu: game.menu !== false
    });
  });
  return {
    version: hub.version,
    games: games,
    helpers: helpers,
    homeIds: homeIds,
    tvStart: start,
    hubGames: hub.GAMES || []
  };
}

module.exports = { ROOT: ROOT, loadHub: loadHub, discover: discover, byId: byId, parseHomeGames: parseHomeGames, parseTvStart: parseTvStart };
