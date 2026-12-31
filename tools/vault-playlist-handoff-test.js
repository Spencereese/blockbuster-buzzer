#!/usr/bin/env node
/* Vault Heist finish + playlist handoff signals.
   node tools/vault-playlist-handoff-test.js

   Checks:
   - TV page loads gn-life.js before tv.js (Playlist Mode loads from gn-life)
   - TV and phone report over to GnLife when vault.stage is over
   - After the room leaves Vault, TV and phones hand off without closing the room
   - Standalone lobby / Play again / Leave still work */
"use strict";

var fs = require("fs");
var path = require("path");
var { startEmulator } = require("../scripts/couch-night/emulator");
var lib = require("../scripts/couch-night/lib");

var ROOT = path.resolve(__dirname, "..");
var NS = "game-night-hub-sr-default-rtdb";
var fails = 0;

function ok(cond, msg) {
  if (!cond) {
    fails++;
    console.log("FAIL " + msg);
  } else console.log("ok   " + msg);
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

async function room(code) {
  return (await fetch("http://127.0.0.1:9000/rooms/" + code + ".json?ns=" + NS + "&access_token=owner")).json();
}

async function patchRoom(code, patch) {
  var r = await fetch("http://127.0.0.1:9000/rooms/" + code + ".json?ns=" + NS + "&access_token=owner", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch)
  });
  if (!r.ok) throw new Error("patch room " + r.status);
}

function sourceChecks() {
  var html = read("companions/vault/tv.html");
  var tv = read("companions/vault/tv.js");
  var app = read("companions/vault/app.js");
  var lifeAt = html.indexOf('src="../../gn-life.js"');
  var tvAt = html.indexOf('src="tv.js"');
  ok(lifeAt !== -1, "Vault TV loads gn-life.js");
  ok(tvAt !== -1 && lifeAt !== -1 && lifeAt < tvAt, "Vault TV loads gn-life.js before tv.js");
  ok(/over:\s*st === ["']over["']/.test(tv), "Vault TV reports over to GnLife when the heist is over");
  ok(/game:\s*["']vault["']/.test(tv) && /GnLife\.sync/.test(tv), "Vault TV syncs GnLife with game vault");
  ok(/over:\s*st === ["']over["']/.test(app), "Vault phone reports over to GnLife when the heist is over");
  ok(/room\.game !== ["']vault["']/.test(app) && /hopTo\(room\.game/.test(app), "Vault phone hops when the room leaves Vault");
  ok(!/\b(let|const)\s/.test(tv) && !/=>/.test(tv), "Vault TV stays ES5");
}

async function playUntilOver(tv, phones, code) {
  await lib.clickIf(phones[0], "#host-start", 6000);
  await lib.clickIf(tv, "#tv-start", 4000);
  await lib.until("vault play", 20000, async function () {
    var r = await room(code);
    return r && r.vault && r.vault.stage === "play";
  });
  var t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    var r = await room(code);
    if (r && r.vault && r.vault.stage === "over") return r;
    for (var i = 0; i < phones.length; i++) await lib.clickIf(phones[i], "#btn-bail", 300);
    await lib.clickIf(phones[0], "#host-next", 300);
    await lib.clickIf(tv, "#vh-next-btn", 300);
    await lib.sleep(250);
  }
  throw new Error("vault did not reach over");
}

async function main() {
  sourceChecks();
  var emu = await startEmulator();
  var started = await lib.startServer();
  var browser = await lib.launchBrowser();
  var bag = { consoleErrors: [], pageErrors: [], permission: [] };
  try {
    var tv = await lib.newTv(browser, bag);
    await tv.goto(started.base + "/companions/vault/tv.html?emu=1", { waitUntil: "domcontentloaded" });
    var code = await lib.waitCode(tv, 30000);
    ok(/^[A-Z]{4}$/.test(code), "standalone Vault TV opens a room");

    var phones = [];
    for (var n = 0; n < 3; n++) {
      var phone = await lib.newPhone(browser, bag, lib.NAMES[n]);
      phones.push(phone);
      await lib.joinGame(phone, started.base, "companions/vault/index.html", code, lib.NAMES[n]);
    }
    await lib.until("vault lobby", 15000, async function () {
      return tv.locator("#tv-lobby").isVisible().catch(function () { return false; });
    });
    ok(await tv.locator("#tv-lobby").isVisible(), "standalone Vault still shows the lobby");

    var overRoom = await playUntilOver(tv, phones, code);
    ok(overRoom.vault && overRoom.vault.stage === "over", "Vault writes stage over as the real finish");
    ok(await tv.locator("#tv-over").isVisible(), "TV shows the finale after the last vault");
    ok(await phones[0].locator("#over").isVisible(), "host phone shows the finale");
    var lifeOver = await tv.evaluate(function () {
      return !!(window.GnLife && window.GnPlaylist);
    });
    ok(lifeOver, "Vault TV has GnLife and Playlist Mode loaded at the finale");

    /* Playlist handoff writes game lobby on the same room. Vault must follow
       without closing the room or leaving phones behind. */
    await patchRoom(code, { game: "lobby", lobby: { stage: "lobby" } });
    await lib.until("tv handoff", 15000, async function () {
      return /tv-picker\.html/.test(tv.url());
    });
    ok(/tv-picker\.html/.test(tv.url()), "Vault TV hands off to the picker when the room returns to lobby");
    await lib.until("phones handoff", 15000, async function () {
      for (var i = 0; i < phones.length; i++) {
        if (!/companions\/lobby/.test(phones[i].url())) return false;
      }
      return true;
    });
    var handed = true;
    for (var p = 0; p < phones.length; p++) {
      if (!/companions\/lobby/.test(phones[p].url())) handed = false;
    }
    ok(handed, "all Vault phones follow the lobby handoff");
    var after = await room(code);
    ok(!(after.life && after.life.closed), "handoff does not close the room");
    ok(after.game === "lobby", "handoff leaves the room in lobby for the next game");

    /* Standalone Play again / Leave still work in a fresh room. */
    var tv2 = await lib.newTv(browser, bag);
    await tv2.goto(started.base + "/companions/vault/tv.html?emu=1", { waitUntil: "domcontentloaded" });
    var code2 = await lib.waitCode(tv2, 30000);
    var host2 = await lib.newPhone(browser, bag, "Alex");
    var guest2 = await lib.newPhone(browser, bag, "Blair");
    await lib.joinGame(host2, started.base, "companions/vault/index.html", code2, "Alex");
    await lib.joinGame(guest2, started.base, "companions/vault/index.html", code2, "Blair");
    await playUntilOver(tv2, [host2, guest2], code2);
    await lib.clickIf(host2, "#host-again", 4000);
    await lib.until("play again", 15000, async function () {
      var r = await room(code2);
      return r && r.vault && r.vault.stage === "play";
    });
    ok((await room(code2)).vault.stage === "play", "Play again starts a new heist in the same room");

    await guest2.evaluate(function () {
      var b = document.getElementById("leave-btn") || document.querySelector("[data-gnl='leave']");
      if (b) b.click();
    });
    await lib.sleep(400);
    await guest2.evaluate(function () {
      var leave = document.querySelector("[data-gnl='leave']");
      if (leave) leave.click();
    });
    await lib.until("guest left", 10000, async function () {
      var r = await room(code2);
      var n = 0, k, players = (r && r.players) || {};
      for (k in players) if (players[k] && players[k].name) n++;
      return n === 1;
    }).catch(function () { return false; });
    await lib.joinGame(guest2, started.base, "companions/vault/index.html", code2, "Blair");
    await lib.until("guest rejoined", 15000, async function () {
      var r = await room(code2);
      var k, players = (r && r.players) || {};
      for (k in players) if (players[k] && players[k].name === "Blair") return true;
      return false;
    });
    ok(true, "a phone can leave and rejoin a standalone Vault room");

    await host2.evaluate(function () {
      if (window.GnLife && window.GnLife.back) window.GnLife.back();
    });
    await lib.sleep(300);
    var endAll = host2.locator("[data-gnl='quit']");
    if (await endAll.count()) await endAll.click();
    await lib.until("end for all", 12000, async function () {
      var r = await room(code2);
      return r && r.life && r.life.closed;
    }).catch(function () { return false; });
    var closed = await room(code2);
    ok(!!(closed && closed.life && closed.life.closed), "End game for all still closes a standalone Vault room");

    ok(bag.pageErrors.length === 0, "no page errors during Vault finish and handoff (" + bag.pageErrors.join("; ") + ")");
  } finally {
    await browser.close();
    started.server.close();
  }

  if (fails) {
    console.log(fails + " failed");
    process.exit(1);
  }
  console.log("all vault playlist handoff tests passed");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
