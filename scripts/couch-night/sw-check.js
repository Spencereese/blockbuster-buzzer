/* Catch a stale service-worker cache hiding a newly shipped game.
   HTML is network-first, but hub.js is cache-first. If CACHE is reused after
   hub.js changes, installed phones keep the old home list. */
"use strict";

const fs = require("fs");
const path = require("path");
const { ROOT, discover } = require("./discover");
const lib = require("./lib");

function parseCache(sw) {
  const m = /(?:var|let|const)\s+CACHE\s*=\s*"([^"]+)"/.exec(sw);
  return m ? m[1] : "";
}

function assetsIncludeGames(sw, games) {
  const missing = [];
  games.forEach(function (game) {
    const href = String(game.href || "").split("?")[0];
    if (href && sw.indexOf("./" + href) === -1 && sw.indexOf('"./' + href + '"') === -1) {
      missing.push(game.id + " page " + href + " is not in sw.js ASSETS");
    }
  });
  if (sw.indexOf("./hub.js") === -1) missing.push("hub.js is not in sw.js ASSETS");
  if (sw.indexOf("./registry.js") === -1) missing.push("registry.js is not in sw.js ASSETS");
  return missing;
}

async function swCheck(browser, base, bag) {
  const problems = [];
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const found = discover();
  problems.push.apply(problems, assetsIncludeGames(sw, found.games));
  if (sw.indexOf("networkFirst") === -1) problems.push("sw.js no longer network-firsts HTML, so a stale shell could hide a game");
  if (sw.indexOf("cacheFirst") === -1) problems.push("sw.js has no cacheFirst path to audit");

  const ctx = await browser.newContext({ viewport: lib.PHONE });
  const page = await ctx.newPage();
  lib.watchPage(page, bag, "sw");
  try {
    await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
    await lib.until("service worker", 15000, async function () {
      return page.evaluate(async function () {
        if (!navigator.serviceWorker) return false;
        const reg = await navigator.serviceWorker.getRegistration();
        return !!(reg && (reg.active || reg.installing || reg.waiting));
      });
    });
    await page.evaluate(async function () {
      await navigator.serviceWorker.ready;
    });
    const cacheName = parseCache(sw);
    const cachedHub = await page.evaluate(async function (name) {
      const cache = await caches.open(name);
      const hit = await cache.match("./hub.js") || await cache.match("hub.js") || await cache.match(location.origin + "/hub.js");
      if (!hit) return "";
      return hit.text();
    }, cacheName);
    if (cachedHub) {
      found.games.forEach(function (game) {
        if (cachedHub.indexOf('id: "' + game.id + '"') === -1) {
          problems.push("cached hub.js is missing " + game.id + "; a stale CACHE name would hide a newly shipped game");
        }
      });
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await lib.until("home after sw", 12000, async function () {
      return (await page.locator("#game-list [data-companion]").count()) > 0;
    });
    for (let i = 0; i < found.games.length; i++) {
      const id = found.games[i].id;
      if (!(await page.locator('#game-list [data-companion="' + id + '"]').count())) {
        problems.push(id + " disappeared from home after the service worker took control");
      }
    }
  } catch (e) {
    problems.push("service worker check failed: " + (e && e.message ? e.message : e));
  } finally {
    await page.close();
    await ctx.close();
  }
  return problems;
}

module.exports = { swCheck: swCheck };
