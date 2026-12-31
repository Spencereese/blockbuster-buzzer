#!/usr/bin/env node
/* Headless Wild Halls v9 preview shots.
   node tools/halls-preview.js
   Writes PNGs under /opt/cursor/artifacts when that folder exists, else /tmp. */
"use strict";

var fs = require("fs");
var path = require("path");
var http = require("http");
var { startEmulator } = require("../scripts/couch-night/emulator");
var lib = require("../scripts/couch-night/lib");

var ROOT = path.resolve(__dirname, "..");
var OUT = fs.existsSync("/opt/cursor/artifacts") ? "/opt/cursor/artifacts" : "/tmp";

function mime(file) {
  if (/\.html$/.test(file)) return "text/html";
  if (/\.js$/.test(file)) return "text/javascript";
  if (/\.css$/.test(file)) return "text/css";
  if (/\.png$/.test(file)) return "image/png";
  if (/\.jpg$/.test(file)) return "image/jpeg";
  if (/\.svg$/.test(file)) return "image/svg+xml";
  if (/\.webmanifest$/.test(file)) return "application/manifest+json";
  return "application/octet-stream";
}

function startServer() {
  return new Promise(function (resolve) {
    var server = http.createServer(function (req, res) {
      var url = decodeURIComponent((req.url || "/").split("?")[0]);
      if (url === "/") url = "/index.html";
      var rel = url.replace(/^\//, "");
      var file = path.join(ROOT, rel);
      if (file.indexOf(ROOT) !== 0) { res.writeHead(403); res.end(); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
      fs.readFile(file, function (err, buf) {
        if (err) { res.writeHead(404); res.end("missing"); return; }
        res.writeHead(200, { "Content-Type": mime(file) });
        res.end(buf);
      });
    });
    server.listen(0, "127.0.0.1", function () {
      resolve({ server: server, base: "http://127.0.0.1:" + server.address().port });
    });
  });
}

async function shot(page, name) {
  var dest = path.join(OUT, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log("wrote " + dest);
}

async function main() {
  var playwright = require("playwright");
  var emu = await startEmulator();
  var started = await lib.startServer();
  var browser = await lib.launchBrowser();
  try {
    var bag = { consoleErrors: [], pageErrors: [], permission: [] };
    var tv = await lib.newTv(browser, bag);
    await tv.goto(started.base + "/halls.html?emu=1", { waitUntil: "domcontentloaded" });
    await tv.waitForSelector("#tv-code-big", { timeout: 30000 });
    await tv.waitForTimeout(800);
    await shot(tv, "halls-v9-title-1280x720.png");

    var code = ((await tv.locator("#tv-code-big").innerText()) || "").replace(/[^A-Z]/g, "");
    if (!/^[A-Z]{4}$/.test(code)) throw new Error("no room code");

    var phones = [];
    for (var i = 0; i < 4; i++) {
      var phone = await lib.newPhone(browser, bag, "P" + (i + 1));
      await lib.joinGame(phone, started.base, "companions/halls/index.html", code, "P" + (i + 1));
      phones.push(phone);
    }

    await tv.click("#tv-opts");
    await tv.click("#tv-settings-modes [data-mode='standard']");
    await tv.click("#tv-opts-back").catch(function () {});
    await tv.waitForTimeout(400);
    await tv.click("#tv-start");
    await tv.waitForTimeout(1200);

    var host = phones[0];
    await host.evaluate(function () { window.__hallsFast = true; window.__hallsCatch = true; window.__hallsQuality = 90; });

    var t0 = Date.now();
    while (Date.now() - t0 < 90000) {
      var stage = await tv.evaluate(function () {
        try { return JSON.parse((window.S && window.S.stage) ? "null" : "null"); } catch (e) { return ""; }
      });
      var meta = await tv.locator("#tv-meta").innerText().catch(function () { return ""; });
      var view = await tv.locator("#tv-view").innerText().catch(function () { return ""; });
      if (/Vote the next stop|Trail Map/.test(view)) break;
      for (var p = 0; p < phones.length; p++) {
        await phones[p].evaluate(function () {
          var hint = document.querySelector("button.wh-hint-ok");
          if (hint) hint.click();
          var toss = document.querySelector("#mini, button.wh-throw, canvas");
          if (toss) toss.click();
        }).catch(function () {});
      }
      await tv.waitForTimeout(400);
      void stage; void meta;
    }

    var viewNow = await tv.locator("#tv-view").innerText();
    if (!/Vote the next stop|Trail Map/.test(viewNow)) {
      await host.evaluate(function () {
        window.__hallsMutate = function (S) {
          S.stage = "map";
          S.a = (S.a || 1) + 1;
          S.endsAt = Date.now() + 20000;
          if (!S.map) S.map = { f: 0, fl: [] };
          S.map.f = 0;
          S.map.fl[0] = { o: [{ k: "hunt" }, { k: "camp" }, { k: "relic" }], p: -1 };
          if (!S.map.fl[1]) S.map.fl[1] = { h: 1 };
        };
      });
      await tv.waitForTimeout(800);
    }

    await phones[0].click("button.trail-stop, button.opt").catch(function () {});
    await phones[1].click("button.trail-stop, button.opt").catch(function () {});
    await tv.waitForTimeout(500);
    await shot(tv, "halls-v9-trail-tv.png");
    await shot(phones[0], "halls-v9-trail-phone.png");

    await host.evaluate(function () {
      window.__hallsMutate = function (S) {
        S.stage = "clash";
        S.a = (S.a || 1) + 1;
        S.endsAt = Date.now() + 8000;
        S.boss = S.boss || { n: 3, name: "Keeper", typ: "ember", hp: 80, mx: 160, pw: 8, ph: 1, fx: { burn: 2 }, p2: 1, gd: 1, gm: 3 };
        S.boss.p2 = 1;
        S.boss.fx = { burn: 2, blight: 2 };
        var uid = (S.order && S.order[0]) || Object.keys(S.P || {})[0];
        if (uid && S.P[uid] && S.P[uid].team[0]) {
          S.P[uid].team[0].fx = { burn: 2, lull: 1 };
        }
        S.clash = {
          lines: [{ t: "phase2", txt: "PHASE 2!" }, { t: "hit", txt: "Hit" }],
          hits: [{ u: uid, d: 18, crit: 1, eff: 1, t: "ember" }, { u: uid, d: 12, t: "brine" }],
          dmg: 30, taken: 8, n: 3, k: "swipe", p2: 1, ec: [{ n: "WILDFIRE!", t: "ember" }]
        };
      };
    });
    await tv.waitForTimeout(900);
    await shot(tv, "halls-v9-battle-vfx.png");

    await tv.evaluate(function () {
      try {
        localStorage.setItem("gn-halls-hof-v1", JSON.stringify({
          seen: { cinderkit: 1, brookbit: 1 }, rare: { brookbit: 1 },
          bestKo: 11, bestTurns: 42, bestCombo: 4, bestBurst: 3, runs: 6, wins: 3, crowns: 1
        }));
      } catch (e) {}
    });
    await tv.evaluate(function () {
      var lobby = document.getElementById("tv-lobby");
      var game = document.getElementById("tv-game");
      if (lobby) lobby.hidden = false;
      if (game) game.hidden = true;
      var b = document.getElementById("tv-album-open");
      if (b) b.click();
    });
    await tv.waitForTimeout(400);
    await tv.evaluate(function () {
      var rec = document.getElementById("tv-hof-rec");
      if (rec) rec.click();
    });
    await tv.waitForTimeout(300);
    await shot(tv, "halls-v9-hof-log.png");
  } finally {
    await browser.close().catch(function () {});
    started.server.close();
    emu.stop();
  }
}

main().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
