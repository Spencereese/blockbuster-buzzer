#!/usr/bin/env node
/* Wild Halls Camp Games: play area and action stay on a 360x640 phone
   without scrolling, once it is that phone's turn.
   node tools/halls-camp-fit-test.js */
"use strict";

var { startEmulator } = require("../scripts/couch-night/emulator");
var lib = require("../scripts/couch-night/lib");

var fails = 0;
function ok(cond, msg) {
  if (!cond) {
    fails++;
    console.log("FAIL " + msg);
  } else console.log("ok   " + msg);
}

async function mutate(host, fn) {
  await host.evaluate(function (src) {
    window.__hallsMutate = eval("(" + src + ")");
  }, fn.toString());
  await lib.sleep(700);
}

async function setCamp(host, game) {
  await mutate(host, new Function("S",
    "S.stage='camp'; S.a=(S.a||1)+1; S.camp={g:'" + game + "', n:0, tx:42, ty:40, sd:1, cart:['snack','tonic','seed','berry']};" +
      "S.cres=null; S.campGrace=0; S.endsAt=Date.now()+180000;"
  ));
}

function layout(page) {
  return page.evaluate(function () {
    try { window.scrollTo(0, 0); } catch (e) {}
    var vh = window.innerHeight;
    var stage = document.body.getAttribute("data-stage") || "";
    var needs = document.body.classList.contains("needs-act");
    function box(el) {
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return {
        top: r.top, bottom: r.bottom, height: r.height, width: r.width,
        inView: r.height > 0 && r.top >= -1 && r.bottom <= vh + 1
      };
    }
    var btn = document.getElementById("toss") || document.getElementById("drum") || document.getElementById("aim-lock");
    var play = document.getElementById("mini") || document.querySelector(".meter-track, .drum, .aim");
    var track = document.querySelector(".meter-track, .drum, .aim");
    return {
      vh: vh,
      scrollY: window.scrollY || 0,
      stage: stage,
      needs: needs,
      btn: box(btn),
      play: box(play),
      track: box(track),
      btnH: btn ? btn.getBoundingClientRect().height : 0
    };
  });
}

async function main() {
  var emu = await startEmulator();
  var started = await lib.startServer();
  var browser = await lib.launchBrowser();
  var bag = { consoleErrors: [], pageErrors: [], permission: [] };
  try {
    var tv = await lib.newTv(browser, bag);
    await tv.goto(started.base + "/halls.html?emu=1", { waitUntil: "domcontentloaded" });
    var code = await lib.waitCode(tv, 30000);
    ok(/^[A-Z]{4}$/.test(code), "TV opened a halls room");

    var host = await lib.newPhone(browser, bag, "Alex");
    var guest = await lib.newPhone(browser, bag, "Blair");
    await host.setViewportSize({ width: 360, height: 640 });
    await guest.setViewportSize({ width: 360, height: 640 });
    await lib.joinGame(host, started.base, "companions/halls/index.html", code, "Alex");
    await lib.joinGame(guest, started.base, "companions/halls/index.html", code, "Blair");
    await lib.clickIf(host, "#join-host", 2000);
    await lib.sleep(600);
    await lib.clickStart([tv, host, guest]);
    await lib.until("run started", 20000, async function () {
      var st = await host.evaluate(function () { return document.body.getAttribute("data-stage") || ""; });
      return st && st !== "lobby";
    });

    var games = [
      { id: "meter", btn: "#toss", name: "Berry Drop" },
      { id: "rhythm", btn: "#drum", name: "Campfire Drums" },
      { id: "aim", btn: "#aim-lock", name: "Lantern Throw" }
    ];
    for (var i = 0; i < games.length; i++) {
      var g = games[i];
      await setCamp(host, g.id);
      await lib.until(g.name + " ready", 12000, async function () {
        var hostReady = await host.locator(g.btn).count();
        var guestReady = await guest.locator(g.btn).count();
        if (hostReady && guestReady) return true;
        await setCamp(host, g.id);
        return false;
      });
      await lib.sleep(250);
      var small = await layout(guest);
      ok(small.stage === "camp" && small.needs, g.name + " is the guest phone's turn at 360x640");
      ok(small.scrollY === 0, g.name + " stays at the top of a 360x640 phone (scrollY=" + small.scrollY + ")");
      ok(small.play && small.play.inView, g.name + " play area is fully on screen at 360x640 without scrolling");
      ok(small.track && small.track.inView, g.name + " action field is fully on screen at 360x640 without scrolling");
      ok(small.btn && small.btn.inView, g.name + " action button is fully on screen at 360x640 without scrolling");
      ok(small.btnH >= 44, g.name + " action button stays at least 44px tall at 360x640 (got " + Math.round(small.btnH) + ")");

      await guest.setViewportSize({ width: 390, height: 844 });
      await lib.until(g.name + " 390 viewport", 4000, async function () {
        return guest.evaluate(function () { return window.innerHeight === 844 && window.innerWidth === 390; });
      });
      var tall = await layout(guest);
      ok(tall.vh === 844, g.name + " 390x844 viewport is active");
      ok(tall.btnH >= 44, g.name + " action button stays at least 44px tall at 390x844");
      await guest.setViewportSize({ width: 360, height: 640 });
    }

    /* Field Guide still yields when a camp turn starts. */
    await setCamp(host, "meter");
    await lib.until("berry again", 10000, async function () { return guest.locator("#toss").count(); });
    await guest.evaluate(function () {
      var b = document.getElementById("dex-toggle");
      if (b) b.click();
    });
    await lib.sleep(200);
    await setCamp(host, "rhythm");
    await lib.until("guide yields for camp", 8000, async function () {
      return guest.evaluate(function () {
        var dex = document.getElementById("dex");
        return document.body.classList.contains("needs-act") && dex && dex.hidden;
      });
    });
    var cue = await guest.evaluate(function () {
      var turn = document.getElementById("turn");
      var guide = document.getElementById("guide-cue");
      var turnOn = turn && !turn.hidden && /Your turn/.test(turn.textContent || "");
      var cueOn = guide && !guide.hidden && /Your turn/.test(guide.textContent || "");
      return { turnOn: turnOn, cueOn: cueOn, needs: document.body.classList.contains("needs-act") };
    });
    ok(cue.needs && (cue.turnOn || cue.cueOn), "camp turn still shows a Your turn cue after the Field Guide closes");
    ok(bag.pageErrors.length === 0, "no page errors during camp fit checks (" + bag.pageErrors.join("; ") + ")");
  } finally {
    await browser.close();
    started.server.close();
  }

  if (fails) {
    console.log(fails + " failed");
    process.exit(1);
  }
  console.log("all halls camp fit tests passed");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
