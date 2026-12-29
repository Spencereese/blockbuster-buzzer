/* Fast hub-wiring smoke: every registry game is on the home menu, every TV
   picker game is on the picker, and a newly added game without those lists fails. */
"use strict";

const { discover } = require("./discover");
const { startEmulator } = require("./emulator");
const lib = require("./lib");

async function smoke(opts) {
  const found = discover();
  const problems = [];
  found.games.forEach(function (game) {
    if (!game.onHomeList) problems.push(game.id + " is in registry.js but missing from HOME_GAMES in hub.js");
  });
  Object.keys(found.tvStart).forEach(function (id) {
    const game = found.games.filter(function (g) { return g.id === id; })[0];
    if (!game && id !== "trivia") {
      /* trivia modes are home tiles; picker lists the TV-startable ids */
    }
    if (found.hubGames.indexOf(id) === -1) problems.push(id + " is on the TV picker START map but missing from HUB.GAMES");
  });
  found.games.forEach(function (game) {
    if (game.engine === "trivia" || game.play) return;
    if (!game.onTvPicker) problems.push(game.id + " is a hub game but missing from the TV picker START map");
  });

  const bag = { consoleErrors: [], pageErrors: [], permission: [] };
  const emu = await startEmulator();
  const started = await lib.startServer();
  const browser = await lib.launchBrowser();
  const phone = await lib.newPhone(browser, bag, "home");
  const tv = await lib.newTv(browser, bag);
  try {
    await phone.goto(started.base + "/index.html", { waitUntil: "domcontentloaded" });
    await lib.until("home tiles", 15000, async function () {
      return (await phone.locator("#game-list .tile, #game-list [data-companion]").count()) > 0;
    });
    for (let i = 0; i < found.games.length; i++) {
      const game = found.games[i];
      const tile = phone.locator('#game-list [data-companion="' + game.id + '"]');
      if (!(await tile.count())) problems.push(game.id + " is not visible on the home menu");
    }
    await tv.goto(started.base + "/tv-picker.html?emu=1", { waitUntil: "domcontentloaded" });
    await lib.until("tv picker cards", 20000, async function () {
      return (await tv.locator(".pk-card[data-id]").count()) > 0;
    });
    Object.keys(found.tvStart).forEach(function (id) {
      /* checked below after locator */
    });
    const tvIds = Object.keys(found.tvStart);
    for (let i = 0; i < tvIds.length; i++) {
      const id = tvIds[i];
      const card = tv.locator('.pk-card[data-id="' + id + '"]');
      if (!(await card.count())) problems.push(id + " is not visible on the TV picker");
    }
    if (opts && opts.checkBadge) {
      const dung = phone.locator('#game-list [data-companion="dungeons"]');
      if (await dung.count()) {
        const text = await dung.innerText();
        if (text.indexOf("Created by Caleb") === -1) problems.push("Epstein Dungeons home tile is missing Created by Caleb");
      }
    }
  } finally {
    await lib.closePages([phone, tv]);
    await browser.close();
    await new Promise(function (resolve) { started.server.close(resolve); });
    await emu.stop();
  }
  bag.consoleErrors.concat(bag.pageErrors, bag.permission).forEach(function (item) {
    problems.push(item);
  });
  return { problems: problems, games: found.games.map(function (g) { return g.id; }) };
}

module.exports = { smoke: smoke };
