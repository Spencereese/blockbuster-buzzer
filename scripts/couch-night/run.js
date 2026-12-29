#!/usr/bin/env node
/* Couch-night harness for Game Night Hub.
   node scripts/couch-night/run.js
   node scripts/couch-night/run.js --smoke
   node scripts/couch-night/run.js --game dungeons
   node scripts/couch-night/run.js --game dialin
*/
"use strict";

const { discover } = require("./discover");
const { startEmulator } = require("./emulator");
const { smoke } = require("./smoke");
const { swCheck } = require("./sw-check");
const { adapters, helperAdapters, extraGames } = require("./adapters");
const lib = require("./lib");

function parseArgs(argv) {
  const out = { smoke: false, game: "", helpers: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--smoke") out.smoke = true;
    else if (argv[i] === "--game") out.game = argv[++i] || "";
    else if (argv[i] === "--no-helpers") out.helpers = false;
    else if (argv[i] === "--help" || argv[i] === "-h") out.help = true;
  }
  return out;
}

function bagEmpty() {
  return { consoleErrors: [], pageErrors: [], permission: [] };
}

function bagProblems(bag) {
  return bag.pageErrors.concat(bag.consoleErrors, bag.permission);
}

async function runGame(foundGame, sessionBase) {
  const adapter = adapters[foundGame.id];
  if (!adapter) throw new Error("no couch-night adapter for " + foundGame.id + ". Add one in scripts/couch-night/adapters.js");
  const bag = bagEmpty();
  const browser = sessionBase.browser;
  const tv = await lib.newTv(browser, bag);
  const session = {
    base: sessionBase.base,
    browser: browser,
    bag: bag,
    tv: tv,
    phones: [],
    extraPages: [],
    notes: [],
    homePhone: sessionBase.homePhone
  };
  const started = Date.now();
  try {
    if (foundGame.extra) {
      await session.homePhone.goto(session.base + (foundGame.assist ? "/assist.html" : "/index.html"), { waitUntil: "domcontentloaded" });
      if (foundGame.assist) {
        await lib.until("assist " + foundGame.id, 12000, async function () {
          const text = await session.homePhone.locator("#games").innerText().catch(function () { return ""; });
          return text.toLowerCase().indexOf(String(foundGame.title || foundGame.id).toLowerCase().split(" ")[0]) !== -1;
        });
      } else {
        await lib.until("home extras", 12000, async function () {
          return session.homePhone.locator("#game-list [data-companion]").count();
        });
      }
    } else if (foundGame.id !== "dungeons") {
      await session.homePhone.goto(session.base + "/index.html", { waitUntil: "domcontentloaded" });
      await lib.until("home " + foundGame.id, 12000, async function () {
        return session.homePhone.locator('#game-list [data-companion="' + foundGame.id + '"]').count();
      });
      if (foundGame.onTvPicker) {
        const pick = await lib.newTv(browser, bag);
        await pick.goto(session.base + "/tv-picker.html?emu=1", { waitUntil: "domcontentloaded" });
        await lib.until("picker " + foundGame.id, 15000, async function () {
          return pick.locator('.pk-card[data-id="' + foundGame.id + '"]').count();
        });
        await pick.close().catch(function () {});
        if (pick._cnCtx) await pick._cnCtx.close().catch(function () {});
      }
    } else {
      await session.homePhone.goto(session.base + "/index.html", { waitUntil: "domcontentloaded" });
      await lib.until("home dungeons", 12000, async function () {
        return session.homePhone.locator('#game-list [data-companion="dungeons"]').count();
      });
      const tileText = await session.homePhone.locator('#game-list [data-companion="dungeons"]').innerText();
      if (tileText.indexOf("Created by Caleb") === -1) throw new Error("home tile missing Created by Caleb");
      const pick = await lib.newTv(browser, bag);
      await pick.goto(session.base + "/tv-picker.html?emu=1", { waitUntil: "domcontentloaded" });
      await lib.until("picker dungeons", 15000, async function () {
        return pick.locator('.pk-card[data-id="dungeons"]').count();
      });
      await pick.close().catch(function () {});
      if (pick._cnCtx) await pick._cnCtx.close().catch(function () {});
    }
    if (session.homePhone) {
      await session.homePhone.close().catch(function () {});
      if (session.homePhone._cnCtx) await session.homePhone._cnCtx.close().catch(function () {});
      session.homePhone = null;
    }
    let timer = null;
    try {
      await Promise.race([
        adapter.play(session, foundGame),
        new Promise(function (_, reject) {
          timer = setTimeout(function () { reject(new Error(foundGame.id + " adapter timed out")); }, foundGame.id === "dungeons" ? 240000 : 180000);
        })
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    const extra = bagProblems(bag);
    if (extra.length) throw new Error(extra.slice(0, 8).join(" | "));
    return { id: foundGame.id, ok: true, ms: Date.now() - started, notes: session.notes };
  } catch (err) {
    return {
      id: foundGame.id,
      ok: false,
      ms: Date.now() - started,
      error: err && err.message ? err.message : String(err),
      notes: session.notes,
      bag: bagProblems(bag)
    };
  } finally {
    await lib.closePages([tv, session.homePhone].concat(session.phones, session.extraPages));
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/couch-night/run.js [--smoke] [--game id] [--no-helpers]");
    return 0;
  }
  const t0 = Date.now();
  if (args.smoke) {
    const result = await smoke({ checkBadge: true });
    result.problems.forEach(function (p) { console.log("FAIL " + p); });
    console.log(result.problems.length ? result.problems.length + " failed" : "smoke ok (" + result.games.join(", ") + ")");
    return result.problems.length ? 1 : 0;
  }

  const emu = await startEmulator();
  const started = await lib.startServer();
  let browser = await lib.launchBrowser();
  const found = discover();
  const fails = [];
  const notes = [];
  try {
    const smokeResult = await smoke({ checkBadge: true });
    smokeResult.problems.forEach(function (p) { fails.push("smoke: " + p); console.log("FAIL smoke " + p); });
    if (!smokeResult.problems.length) console.log("ok   smoke home and TV picker");

    const bag = bagEmpty();
    const swProblems = await swCheck(browser, started.base, bag);
    swProblems.concat(bagProblems(bag)).forEach(function (p) { fails.push("sw: " + p); console.log("FAIL sw " + p); });
    if (!swProblems.length) console.log("ok   service worker cache");

    let games = found.games.concat(extraGames());
    if (args.game) games = games.filter(function (g) { return g.id === args.game; });
    if (args.game && !games.length) {
      fails.push("unknown game " + args.game);
      console.log("FAIL unknown game " + args.game);
    }
    for (let i = 0; i < games.length; i++) {
      await browser.close().catch(function () {});
      browser = await lib.launchBrowser();
      const homePhone = await lib.newPhone(browser, bagEmpty(), "Home");
      let result = await runGame(games[i], { base: started.base, browser: browser, homePhone: homePhone });
      if (!result.ok) {
        await browser.close().catch(function () {});
        browser = await lib.launchBrowser();
        const retryHome = await lib.newPhone(browser, bagEmpty(), "Home");
        result = await runGame(games[i], { base: started.base, browser: browser, homePhone: retryHome });
      }
      if (result.ok) {
        console.log("ok   " + result.id + " (" + (result.ms / 1000).toFixed(1) + "s)");
        (result.notes || []).forEach(function (n) { notes.push(result.id + ": " + n); });
      } else {
        fails.push(result.id + ": " + result.error);
        console.log("FAIL " + result.id + ": " + result.error);
        (result.bag || []).forEach(function (p) { console.log("  " + p); });
      }
    }

    if (args.helpers && !args.game) {
      const helperBag = bagEmpty();
      const session = { base: started.base, browser: browser, bag: helperBag, extraPages: [] };
      for (let i = 0; i < found.helpers.length; i++) {
        try {
          await helperAdapters().smoke(session, found.helpers[i]);
          console.log("ok   helper " + found.helpers[i].id);
        } catch (e) {
          fails.push("helper " + found.helpers[i].id + ": " + e.message);
          console.log("FAIL helper " + found.helpers[i].id + ": " + e.message);
        }
      }
      bagProblems(helperBag).forEach(function (p) { fails.push(p); console.log("FAIL " + p); });
      await lib.closePages(session.extraPages);
    }
  } finally {
    await browser.close();
    await new Promise(function (resolve) { started.server.close(resolve); });
    await emu.stop();
  }
  const seconds = ((Date.now() - t0) / 1000).toFixed(1);
  notes.forEach(function (n) { console.log("note " + n); });
  console.log(fails.length ? fails.length + " failed (" + seconds + "s)" : "all ok (" + seconds + "s)");
  return fails.length ? 1 : 0;
}

if (require.main === module) {
  main().then(function (code) { process.exit(code); }).catch(function (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}

module.exports = { main: main };
