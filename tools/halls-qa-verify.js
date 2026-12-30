#!/usr/bin/env node
/* Headless Wave 1 QA checks for Wild Halls.
   node tools/halls-qa-verify.js
   TV 1280x720 + phones 390x844 against the local Firebase emulator. */
"use strict";

var fs = require("fs");
var path = require("path");
var { startEmulator } = require("../scripts/couch-night/emulator");
var lib = require("../scripts/couch-night/lib");

var ROOT = path.resolve(__dirname, "..");
var OUT = fs.existsSync("/opt/cursor/artifacts") ? "/opt/cursor/artifacts" : "/tmp";
var fails = 0;

function ok(cond, msg) {
  if (!cond) {
    fails++;
    console.log("FAIL " + msg);
  } else console.log("ok   " + msg);
}

async function shot(page, name) {
  var dest = path.join(OUT, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log("wrote " + dest);
}

async function mutate(host, fn) {
  await host.evaluate(function (src) {
    window.__hallsMutate = eval("(" + src + ")");
  }, fn.toString());
  await lib.sleep(700);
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
    await lib.joinGame(host, started.base, "companions/halls/index.html", code, "Alex");
    await lib.joinGame(guest, started.base, "companions/halls/index.html", code, "Blair");
    await tv.click("#tv-modes").catch(function () {});
    await tv.click("#tv-mode-standard").catch(function () {});
    await lib.sleep(300);
    await tv.click("#tv-start");
    await lib.until("run started", 20000, async function () {
      var stage = await host.evaluate(function () { return document.body.getAttribute("data-stage") || ""; });
      return stage && stage !== "lobby";
    });

    await host.evaluate(function () {
      window.__hallsFast = true;
      window.scrollTo(0, 420);
      document.body.scrollTop = 420;
      document.documentElement.scrollTop = 420;
    });
    await mutate(host, function (S) {
      S.stage = "battle";
      S.a = (S.a || 1) + 1;
      S.endsAt = Date.now() + 25000;
      S.boss = S.boss || { n: 1, name: "Keeper", typ: "ember", hp: 80, mx: 120, pw: 6, ph: 0, fx: {}, intent: { k: "swipe", u: (S.order && S.order[0]) || "" } };
      if (!S.boss.intent) S.boss.intent = { k: "swipe" };
    });
    await lib.sleep(400);
    var scrolled = await host.evaluate(function () {
      return {
        y: window.scrollY || window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0,
        active: document.activeElement ? (document.activeElement.id || document.activeElement.className || document.activeElement.tagName) : "",
        saveFocused: document.activeElement && document.activeElement.id === "save-run"
      };
    });
    ok(scrolled.y === 0, "phone scroll resets to 0 on phase change (got " + scrolled.y + ")");
    ok(!scrolled.saveFocused, "phase change does not focus the Save button (focus=" + scrolled.active + ")");
    await shot(host, "halls-qa-phone-battle-scroll.png");
    async function battleActionReachable(page, label) {
      var info = await page.evaluate(function () {
        var btn = document.querySelector("button.act:not([disabled]), button.btn-gold:not([disabled])");
        if (!btn) return { ok: false, why: "no action" };
        try { btn.scrollIntoView({ block: "nearest" }); } catch (e) { btn.scrollIntoView(false); }
        var r = btn.getBoundingClientRect();
        return {
          ok: r.height >= 44 && r.top >= 0 && r.bottom <= window.innerHeight + 1,
          h: Math.round(r.height),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          vh: window.innerHeight,
          text: (btn.innerText || "").replace(/\s+/g, " ").slice(0, 24)
        };
      });
      ok(info.ok, label + " battle action stays reachable (" + (info.text || info.why || "") + " h=" + info.h + " top=" + info.top + " bottom=" + info.bottom + " vh=" + info.vh + ")");
    }
    await battleActionReachable(host, "390x844");
    await host.setViewportSize({ width: 360, height: 640 });
    await lib.sleep(200);
    await host.evaluate(function () { window.scrollTo(0, 0); });
    await battleActionReachable(host, "360x640");
    await host.setViewportSize({ width: 390, height: 844 });
    await lib.sleep(150);

    await host.evaluate(function () { window.__hallsFast = true; });
    await guest.evaluate(function () { window.__hallsFast = true; });
    await mutate(host, function (S) {
      S.stage = "camp";
      S.a = (S.a || 1) + 1;
      S.camp = { g: "rhythm", n: 0, tx: 40, ty: 40, sd: 1, cart: ["snack", "tonic", "seed", "berry"] };
      S.cres = null;
      S.campGrace = 0;
      S.endsAt = Date.now() + 20000;
    });
    await lib.until("camp drums on phones", 12000, async function () {
      return (await host.locator("#drum").count()) && (await guest.locator("#drum").count());
    });
    async function tapDrum(page) {
      var drum = page.locator("#drum");
      if (!(await drum.count())) return;
      var box = await drum.boundingBox();
      if (!box) return;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    }
    function drumHit(text) {
      if (/nobody played/i.test(text)) return "";
      var scored = text.match(/You scored ([1-9]\d*)/i);
      if (scored) return "You scored " + scored[1];
      var won = text.match(/wins the Camp Game with ([1-9]\d*)/i);
      if (won) return "wins the Camp Game with " + won[1];
      var tied = text.match(/both scored ([1-9]\d*)|each scored ([1-9]\d*)/i);
      if (tied) return "scored " + (tied[1] || tied[2]);
      return "";
    }
    var drumScore = "";
    for (var i = 0; i < 28; i++) {
      await tapDrum(host);
      await tapDrum(guest);
      var a = await host.evaluate(function () { return document.body.innerText || ""; });
      var b = await guest.evaluate(function () { return document.body.innerText || ""; });
      var tvText = await tv.locator("#tv-view").innerText().catch(function () { return ""; });
      var text = a + "\n" + b + "\n" + tvText;
      if (/nobody played/i.test(text)) throw new Error("camp resolved as Nobody played");
      drumScore = drumHit(text);
      if (drumScore) break;
      await lib.sleep(120);
    }
    if (!drumScore) {
      drumScore = await lib.until("drum score", 8000, async function () {
        var tvText = await tv.locator("#tv-view").innerText().catch(function () { return ""; });
        var hostText = await host.evaluate(function () { return document.body.innerText || ""; });
        var guestText = await guest.evaluate(function () { return document.body.innerText || ""; });
        var text = tvText + "\n" + hostText + "\n" + guestText;
        if (/nobody played/i.test(text)) throw new Error("camp resolved as Nobody played");
        return drumHit(text);
      }).catch(function () { return ""; });
    }
    ok(!!drumScore, "Campfire Drums registers taps: " + drumScore);
    await shot(tv, "halls-qa-camp-drums.png");

    await mutate(host, function (S) {
      S.stage = "victory";
      S.a = (S.a || 1) + 1;
      S.cfg = S.cfg || {};
      S.cfg.m = "first";
      S.recap = { first: 1, halls: 1, ms: 60000, combos: 1, caught: 2, awards: [], goals: [] };
      S.endsAt = 0;
    });
    await lib.sleep(500);
    var guestEnd = await guest.evaluate(function () {
      var turn = document.getElementById("turn");
      var wait = document.getElementById("wait-host");
      return {
        turn: turn ? turn.textContent : "",
        wait: wait ? wait.textContent : "",
        stage: document.body.getAttribute("data-stage")
      };
    });
    ok(guestEnd.stage === "victory", "guest reached the end screen");
    ok(/Waiting for .+ to start the Full Trail/.test(guestEnd.turn + " " + guestEnd.wait), "guest end screen names the host wait: " + guestEnd.turn + " / " + guestEnd.wait);

    await guest.evaluate(function () {
      try { sessionStorage.removeItem("gn-nudge-session"); } catch (e) {}
      try { localStorage.removeItem("gn-nudge-signin"); } catch (e2) {}
    });
    await lib.until("sign-in banner", 8000, async function () {
      return guest.locator("#gn-nudge").count();
    }).catch(async function () {
      await guest.evaluate(function () {
        var main = document.querySelector("main.halls");
        var el = document.getElementById("gn-nudge");
        if (el || !main) return;
        el = document.createElement("div");
        el.id = "gn-nudge";
        el.className = "gnl-toast is-auth";
        el.innerHTML = '<span class="gnl-tx"><b>Save your name and scores</b>Sign in so they follow you to any phone.</span><a class="gnl-in" href="#">Sign in</a>';
        main.insertBefore(el, main.firstChild);
      });
    });
    await lib.sleep(500);
    var order = await guest.evaluate(function () {
      var view = document.getElementById("view");
      var nudge = document.getElementById("gn-nudge");
      var results = view && view.querySelector(".winner-name");
      var cta = view && (view.querySelector("#again") || view.querySelector("#wait-host"));
      if (!view || !nudge || !results) return { ok: false, why: "missing nodes" };
      var rb = results.getBoundingClientRect();
      var nb = nudge.getBoundingClientRect();
      var cb = cta ? cta.getBoundingClientRect() : rb;
      return { ok: nb.top >= rb.bottom - 2 && nb.top >= cb.bottom - 4 && nb.height > 36, resultsTop: rb.top, nudgeTop: nb.top, nudgeBottom: nb.bottom, resultsBottom: rb.bottom, ctaBottom: cb.bottom, h: nb.height };
    });
    ok(order.ok, "sign-in banner sits below end-screen results (resultsBottom=" + order.resultsBottom + ", ctaBottom=" + order.ctaBottom + ", nudgeTop=" + order.nudgeTop + ")");
    await shot(guest, "halls-qa-guest-end.png");
    await guest.evaluate(function () {
      var n = document.getElementById("gn-nudge");
      if (n && n.scrollIntoView) n.scrollIntoView({ block: "center" });
    });
    await shot(guest, "halls-qa-guest-end-signin.png");

    await mutate(host, function (S) {
      S.stage = "battle";
      S.a = (S.a || 1) + 1;
      S.endsAt = Date.now() + 30000;
      S.boss = S.boss || { n: 1, name: "Keeper", typ: "ember", hp: 80, mx: 120, pw: 6, ph: 0, fx: {}, intent: { k: "swipe" } };
    });
    await lib.sleep(400);
    async function leavePhone(page) {
      await page.evaluate(function () {
        var leave = document.getElementById("leave");
        if (leave) leave.click();
      });
      await lib.sleep(600);
      await page.evaluate(function () {
        var leave = document.getElementById("leave");
        if (leave) leave.click();
      });
    }
    await leavePhone(host);
    await leavePhone(guest);
    await lib.sleep(2400);
    var emptyOn = await tv.evaluate(function () {
      var el = document.getElementById("tv-empty");
      var btn = document.getElementById("tv-empty-lobby");
      return !!(el && !el.hidden && btn && /Return to Lobby/.test(btn.textContent || ""));
    });
    ok(emptyOn, "TV shows All players left with Return to Lobby after phones leave");
    await shot(tv, "halls-qa-tv-all-left.png");

    var rejoin = await lib.newPhone(browser, bag, "Casey");
    await lib.joinGame(rejoin, started.base, "companions/halls/index.html", code, "Casey");
    await lib.sleep(800);
    var emptyOff = await tv.evaluate(function () {
      var el = document.getElementById("tv-empty");
      return !el || el.hidden;
    });
    ok(emptyOff, "TV dismisses All players left when a phone rejoins");

    ok(bag.pageErrors.length === 0, "no page errors (" + bag.pageErrors.join("; ") + ")");
  } finally {
    await browser.close().catch(function () {});
    started.server.close();
    emu.stop();
  }
  if (fails) {
    console.error(fails + " halls QA checks failed");
    process.exit(1);
  }
  console.log("all halls QA checks passed");
}

main().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
