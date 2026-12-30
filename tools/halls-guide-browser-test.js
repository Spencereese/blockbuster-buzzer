#!/usr/bin/env node
/* Field Guide browser checks: past nights, detail restore, banner, Back.
   node tools/halls-guide-browser-test.js */
"use strict";
var path = require("path");
var { startEmulator } = require("../scripts/couch-night/emulator");
var lib = require("../scripts/couch-night/lib");

var fails = 0;
function ok(cond, msg) {
  if (!cond) { fails++; console.log("FAIL " + msg); }
  else console.log("ok   " + msg);
}
function localDay() {
  var d = new Date();
  if (d.getHours() < 6) d.setDate(d.getDate() - 1);
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
}
async function stageOf(page) {
  return page.evaluate(function () { return document.body.getAttribute("data-stage") || ""; });
}
async function newPhone(browser, size, seed) {
  var ctx = await browser.newContext({ viewport: size || { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript(function (payload) {
    try {
      localStorage.setItem("gn-login", "guest");
      localStorage.setItem("gn-profile-set", "1");
      if (payload && payload.journal && !localStorage.getItem("gn-halls-journal-v1")) localStorage.setItem("gn-halls-journal-v1", JSON.stringify(payload.journal));
      if (payload && payload.past && !localStorage.getItem("gn-halls-journal-past-v1")) localStorage.setItem("gn-halls-journal-past-v1", JSON.stringify(payload.past));
    } catch (e) {}
  }, seed || null);
  return ctx.newPage();
}
async function openGuide(page) {
  var hidden = await page.locator("#dex").evaluate(function (el) { return el.hidden; }).catch(function () { return true; });
  if (hidden) await page.evaluate(function () { var b = document.getElementById("dex-toggle"); if (b) b.click(); });
  await lib.until("guide open", 8000, async function () { return page.locator("#dex:not([hidden]) .fg").count(); });
}
async function closeGuide(page) {
  var hidden = await page.locator("#dex").evaluate(function (el) { return el.hidden; }).catch(function () { return true; });
  if (!hidden) await page.evaluate(function () { var b = document.getElementById("fg-close") || document.getElementById("dex-toggle"); if (b) b.click(); });
}
async function actCatch(page) {
  for (var n = 0; n < 24; n++) {
    var done = await page.evaluate(function () {
      var view = document.getElementById("view");
      if (view && /Thrown!|Locked in:/.test(view.textContent || "")) return true;
      var d = document.getElementById("toss") || document.getElementById("aim-lock") || document.getElementById("drum") || document.querySelector("button.big-btn, button.aim-lock, button.trail-stop, button.act, button.huddle-go, button.opt");
      if (d) d.click();
      return false;
    }).catch(function () { return false; });
    if (done) return;
    await lib.sleep(160);
  }
}
async function inRoom(page) {
  return page.evaluate(function () {
    var play = document.getElementById("play");
    return !!(play && !play.hidden && document.body.getAttribute("data-stage"));
  });
}

async function main() {
  var emu = await startEmulator();
  var started = await lib.startServer();
  var browser = await lib.launchBrowser();
  var day = localDay();
  try {
    var bag = { consoleErrors: [], pageErrors: [], permission: [] };
    var tv = await lib.newTv(browser, bag);
    await tv.goto(started.base + "/halls.html?emu=1", { waitUntil: "domcontentloaded" });
    var code = await lib.waitCode(tv, 30000);
    ok(/^[A-Z]{4}$/.test(code), "room " + code);

    var host = await newPhone(browser, { width: 390, height: 844 }, {
      journal: { c: { glowgrub: 2, foamlet: 2 } },
      past: { day: day, c: { glowgrub: 2, foamlet: 2 } }
    });
    var guest = await newPhone(browser, { width: 360, height: 640 }, {
      journal: { c: { glowgrub: 2 } },
      past: { day: day, c: { glowgrub: 2 } }
    });
    await lib.joinGame(host, started.base, "companions/halls/index.html", code, "Host");
    await lib.joinGame(guest, started.base, "companions/halls/index.html", code, "Guest");
    await host.evaluate(function () {
      window.__hallsFast = true;
      window.__hallsCatch = true;
      window.__hallsQuality = 92;
    });
    await guest.evaluate(function () {
      window.__hallsFast = true;
      window.__hallsCatch = true;
      window.__hallsQuality = 92;
    });

    for (var i = 0; i < 3; i++) {
      await openGuide(host);
      await closeGuide(host);
    }
    await openGuide(host);
    await host.evaluate(function () {
      var cell = document.querySelector(".fg-cell");
      if (cell) cell.click();
    });
    await lib.until("lobby detail", 4000, async function () { return host.locator("#fg-detail").count(); });
    await closeGuide(host);
    var histAfter = await host.evaluate(function () { return history.state && history.state.wh; });
    ok(histAfter === "room", "open, detail, and close return history to the room");
    await openGuide(host);
    var lobbyText = await host.locator("#dex").innerText();
    ok(/This phone, past nights:\s*2 caught/.test(lobbyText), "lobby past nights stay at the saved baseline");
    ok(/This room:\s*0 caught/.test(lobbyText), "lobby room count starts empty");
    await closeGuide(host);

    await openGuide(host);
    var scrollBefore = await host.evaluate(function () {
      var grid = document.querySelector(".fg-grid");
      if (grid) grid.scrollTop = 48;
      return grid ? grid.scrollTop : 0;
    });
    ok(scrollBefore > 0, "guide list can scroll before the turn");
    await host.evaluate(function () {
      var filter = document.querySelector("[data-fg-typ='brine']");
      if (filter) filter.click();
      var cell = document.querySelector(".fg-cell");
      if (cell) cell.click();
    });
    await tv.click("#tv-start");
    await lib.until("catch", 30000, async function () { return (await stageOf(host)) === "catch"; });
    var late = await newPhone(browser, { width: 390, height: 844 }, null);
    await lib.joinGame(late, started.base, "companions/halls/index.html", code, "Late");
    await late.evaluate(function () {
      window.__hallsFast = true;
      window.__hallsCatch = true;
      window.__hallsQuality = 92;
    });
    await lib.until("late seated", 10000, async function () {
      return late.evaluate(function () {
        var view = document.getElementById("view");
        return !!(view && (view.textContent || "").length > 20);
      });
    });
    await lib.sleep(600);
    await lib.sleep(200);
    var detailBefore = await host.locator("#fg-detail").getAttribute("data-fg-id").catch(function () { return ""; });
    ok(!!detailBefore, "detail open before the turn");
    var yielded = await lib.until("guide yielded", 8000, async function () {
      return host.evaluate(function () {
        var dex = document.getElementById("dex");
        var cue = document.getElementById("guide-cue");
        var turn = document.getElementById("turn");
        if (!dex || !dex.hidden) return "";
        var stageLine = turn && !turn.hidden ? (turn.textContent || "") : "";
        var extra = cue && !cue.hidden ? (cue.textContent || "") : "";
        if (/Your turn/.test(stageLine) && /Your turn/.test(extra)) return "both";
        if (/Your turn/.test(stageLine) || /Your turn/.test(extra)) return stageLine || extra;
        return "";
      });
    }).catch(function () { return ""; });
    ok(/Your turn/.test(yielded) && yielded !== "both", "Your turn shows once when the guide yields");
    ok(await host.evaluate(function () {
      var cue = document.getElementById("guide-cue");
      var turn = document.getElementById("turn");
      var stageLine = turn && !turn.hidden && /Your turn/.test(turn.textContent || "");
      var extra = cue && !cue.hidden;
      return stageLine && !extra;
    }), "the stage line is the cue, and the extra Your turn bar stays hidden");
    await actCatch(host);
    await lib.until("acted", 12000, async function () {
      return host.evaluate(function () {
        var cue = document.getElementById("guide-cue");
        var view = document.getElementById("view");
        return cue && cue.hidden && !document.body.classList.contains("needs-act") && document.body.getAttribute("data-stage") === "catch" && view && /Thrown!/.test(view.textContent || "");
      });
    });
    ok(await host.evaluate(function () {
      var cue = document.getElementById("guide-cue");
      var turn = document.getElementById("turn");
      var stageTurn = turn && !turn.hidden && /Your turn/.test(turn.textContent || "");
      return cue && cue.hidden && !stageTurn;
    }), "Your turn hides after this phone acts");
    var thrown = await host.evaluate(function () {
      var view = document.getElementById("view");
      return document.body.getAttribute("data-stage") === "catch" && view && /Thrown!/.test(view.textContent || "");
    });
    ok(thrown, "banner hide is checked later in the same catch, after the throw");
    await actCatch(guest);

    async function lateCatchState() {
      return late.evaluate(function () {
        var cue = document.getElementById("guide-cue");
        var turn = document.getElementById("turn");
        var view = document.getElementById("view");
        var text = view ? (view.textContent || "") : "";
        var stageLine = turn && !turn.hidden ? (turn.textContent || "") : "";
        var extra = cue && !cue.hidden ? (cue.textContent || "") : "";
        return {
          stage: document.body.getAttribute("data-stage") || "",
          cue: extra || stageLine,
          both: /Your turn/.test(stageLine) && /Your turn/.test(extra),
          waiting: /next round|Cheer the team/i.test(text),
          throwing: !!(document.getElementById("toss") || document.getElementById("aim-lock") || document.getElementById("drum") || document.getElementById("mini")),
          thrown: /Thrown!/.test(text)
        };
      });
    }
    var lateState = await lateCatchState();
    if (!lateState.waiting && !lateState.throwing && !lateState.thrown) {
      await lib.until("later catch", 25000, async function () {
        if (await host.evaluate(function () { return document.body.classList.contains("needs-act"); })) await actCatch(host);
        if (await guest.evaluate(function () { return document.body.classList.contains("needs-act"); })) await actCatch(guest);
        lateState = await lateCatchState();
        return lateState.stage === "catch" && (lateState.waiting || lateState.throwing || lateState.thrown);
      }).catch(function () { return false; });
      lateState = await lateCatchState();
    }
    if (lateState.waiting) {
      ok(!/Your turn/.test(lateState.cue), "a late joiner with no throw does not see Your turn");
      await openGuide(late);
      ok(await late.locator("#dex:not([hidden]) .fg").count(), "a late joiner with no throw can open the guide");
      await closeGuide(late);
    } else if (lateState.throwing || lateState.thrown || /Your turn/.test(lateState.cue)) {
      if (lateState.throwing) ok(/Your turn/.test(lateState.cue) && !lateState.both, "a late joiner who must throw still sees one Your turn cue");
      else ok(!/Your turn/.test(lateState.cue || ""), "a late joiner who already threw is not still told Your turn");
      await actCatch(late);
    } else {
      ok(false, "late joiner catch state was visible");
    }

    await lib.until("browse", 90000, async function () {
      if (await host.evaluate(function () { return document.body.classList.contains("needs-act"); })) await actCatch(host);
      if (await guest.evaluate(function () { return document.body.classList.contains("needs-act"); })) await actCatch(guest);
      if (await late.evaluate(function () { return document.body.classList.contains("needs-act"); }).catch(function () { return false; })) await actCatch(late);
      var st = await stageOf(host);
      var idle = !await host.evaluate(function () { return document.body.classList.contains("needs-act"); });
      return idle && st && st !== "catch" && st !== "battle" && st !== "camp" && st !== "intro" && st !== "lobby";
    });
    await lib.until("idle before reopen", 15000, async function () {
      return host.evaluate(function () { return !document.body.classList.contains("needs-act"); });
    });
    await openGuide(host);
    var detailAfter = await host.locator("#fg-detail").getAttribute("data-fg-id").catch(function () { return ""; });
    ok(detailAfter === detailBefore, "reopen after the turn restores the same detail");
    await lib.until("idle for list restore", 15000, async function () {
      if (await host.evaluate(function () { return document.body.classList.contains("needs-act"); })) return false;
      var open = await host.locator("#dex").evaluate(function (el) { return !el.hidden; }).catch(function () { return false; });
      if (!open) await openGuide(host);
      return host.locator("#dex:not([hidden]) .fg").count();
    });
    await host.evaluate(function () {
      var back = document.getElementById("fg-back");
      if (back) back.click();
    });
    var filterOn = await host.locator("[data-fg-typ='brine'].is-on").count();
    ok(filterOn === 1, "reopen after the turn restores the type filter");
    await host.evaluate(function () {
      var all = document.querySelector("[data-fg-typ='']");
      if (all) all.click();
    });
    var scrollAfter = await host.evaluate(function () {
      var grid = document.querySelector(".fg-grid");
      return grid ? grid.scrollTop : 0;
    });
    ok(scrollAfter === scrollBefore, "reopen after the turn restores the list scroll");
    await closeGuide(host);
    await openGuide(host);
    ok(!(await host.locator("#fg-detail").count()), "a deliberate Close returns to the list");
    await host.evaluate(function () {
      var filter = document.querySelector("[data-fg-typ='brine']");
      if (filter) filter.click();
      var cell = document.querySelector(".fg-cell");
      if (cell) cell.click();
    });
    var afterText = await host.locator("#dex").innerText();
    var roomCaught = (afterText.match(/This room:\s*(\d+) caught/) || [])[1];
    var pastCaught = (afterText.match(/This phone, past nights:\s*(\d+) caught/) || [])[1];
    ok(pastCaught === "2", "past nights still show only the baseline catch");
    ok(roomCaught && pastCaught && roomCaught !== pastCaught, "tonight's room count differs from past nights");
    await host.reload({ waitUntil: "domcontentloaded" });
    await lib.until("rejoined", 15000, async function () { return inRoom(host); });
    await host.evaluate(function () {
      window.__hallsFast = true;
      window.__hallsCatch = true;
      window.__hallsQuality = 92;
    });
    await lib.until("browse after reload", 20000, async function () {
      if (await host.evaluate(function () { return document.body.classList.contains("needs-act"); })) {
        await actCatch(host);
        await host.evaluate(function () {
          var b = document.querySelector("button.trail-stop, button.opt, button.act, button.huddle-go");
          if (b) b.click();
        }).catch(function () {});
      }
      return host.evaluate(function () { return !document.body.classList.contains("needs-act"); });
    });
    await openGuide(host);
    var reloadText = await host.locator("#dex").innerText();
    ok(/This phone, past nights:\s*2 caught/.test(reloadText), "refresh keeps past nights separate from tonight");
    var savedPast = await host.evaluate(function () {
      try { return JSON.parse(localStorage.getItem("gn-halls-journal-past-v1") || "null"); } catch (e) { return null; }
    });
    var liveJournal = await host.evaluate(function () {
      try { return JSON.parse(localStorage.getItem("gn-halls-journal-v1") || "null"); } catch (e) { return null; }
    });
    var pastN = savedPast && savedPast.c ? Object.keys(savedPast.c).filter(function (id) { return savedPast.c[id] >= 2; }).length : -1;
    var liveN = liveJournal && liveJournal.c ? Object.keys(liveJournal.c).filter(function (id) { return liveJournal.c[id] >= 2; }).length : -1;
    ok(pastN === 2, "saved past baseline stays at the pre-night catches");
    ok(liveN > pastN, "tonight's catches stay in the live journal only");
    await closeGuide(host);
    async function playPhone(page) {
      var st = await stageOf(page).catch(function () { return ""; });
      if (st === "catch" || st === "camp") await actCatch(page);
      await page.evaluate(function () {
        if (!document.body.classList.contains("needs-act")) return;
        var b = document.querySelector("button.trail-stop, button.opt, button.act, button.huddle-go, #toss, #aim-lock, #drum");
        if (b) b.click();
      }).catch(function () {});
    }
    var ended = await lib.until("first run end", 150000, async function () {
      await playPhone(host);
      await playPhone(guest);
      await playPhone(late);
      var st = await stageOf(host);
      return st === "victory" || st === "defeat";
    }).catch(function () { return false; });
    if (!ended) {
      var stuck = await stageOf(host).catch(function () { return ""; });
      console.log("first run still at " + stuck);
    }
    ok(!!ended, "the first run can finish so a second run can start");
    if (ended) {
      await host.evaluate(function () {
        var b = document.getElementById("again") || document.querySelector("[data-do='again'], [data-do='full']");
        if (b) b.click();
      });
      await tv.click("#tv-start").catch(function () {});
      var restarted = await lib.until("second run start", 20000, async function () {
        var st = await stageOf(host);
        return st === "open" || st === "catch" || st === "lobby";
      }).catch(function () { return false; });
      if ((await stageOf(host)) === "lobby") {
        await host.evaluate(function () {
          var b = document.getElementById("again") || document.querySelector("[data-do='full'], [data-do='again']");
          if (b) b.click();
        }).catch(function () {});
        await tv.click("#tv-start").catch(function () {});
      }
      restarted = await lib.until("second run underway", 20000, async function () {
        var st = await stageOf(host);
        return st && st !== "lobby" && st !== "victory" && st !== "defeat";
      }).catch(function () { return false; });
      ok(!!restarted, "a second run starts in the same room");
      await lib.until("second run idle", 20000, async function () {
        await playPhone(host);
        await playPhone(guest);
        await playPhone(late);
        return host.evaluate(function () { return !document.body.classList.contains("needs-act"); });
      }).catch(function () { return false; });
      await openGuide(host);
      var secondText = await host.locator("#dex").innerText();
      ok(/This phone, past nights:\s*2 caught/.test(secondText), "a second run in the same room still shows only past-night catches");
      var liveAfter = await host.evaluate(function () {
        try { return JSON.parse(localStorage.getItem("gn-halls-journal-v1") || "null"); } catch (e) { return null; }
      });
      var liveAfterN = liveAfter && liveAfter.c ? Object.keys(liveAfter.c).filter(function (id) { return liveAfter.c[id] >= 2; }).length : -1;
      ok(liveAfterN > 2, "the live journal still holds tonight's catches during the second run");
      await closeGuide(host);
    }

    for (var t = 0; t < 2; t++) {
      await lib.until("next need", 25000, async function () {
        var st = await stageOf(host);
        if (st === "map" || st === "shop" || st === "event" || st === "intro" || st === "battle" || st === "camp") {
          return host.evaluate(function () { return document.body.classList.contains("needs-act"); });
        }
        if (st === "catch") return true;
        return false;
      }).catch(function () { return false; });
      var canBrowse = await host.evaluate(function () { return !document.body.classList.contains("needs-act"); });
      if (canBrowse) await openGuide(host);
      await lib.until("yield or act", 8000, async function () {
        return host.evaluate(function () {
          var cue = document.getElementById("guide-cue");
          return document.body.classList.contains("needs-act") || (cue && !cue.hidden);
        });
      }).catch(function () { return false; });
      await host.evaluate(function () {
        var b = document.querySelector("button.trail-stop, button.opt, button.act, button.huddle-go, #toss, #aim-lock, #drum");
        if (b) b.click();
      }).catch(function () {});
      await guest.evaluate(function () {
        var b = document.querySelector("button.trail-stop, button.opt, button.act, button.huddle-go, #toss, #aim-lock, #drum");
        if (b) b.click();
      }).catch(function () {});
      await lib.sleep(500);
    }
    for (var k = 0; k < 3; k++) {
      var idle = await host.evaluate(function () { return !document.body.classList.contains("needs-act"); });
      if (idle) {
        await openGuide(host);
        await closeGuide(host);
      }
    }
    var histEnd = await host.evaluate(function () { return history.state && history.state.wh; });
    ok(histEnd === "room" || histEnd == null, "repeated guide use and turn closes return history to the room");

    await lib.until("idle for back", 15000, async function () {
      return host.evaluate(function () { return !document.body.classList.contains("needs-act"); });
    });
    await openGuide(host);
    await host.evaluate(function () {
      var cell = document.querySelector(".fg-cell");
      if (cell) cell.click();
    });
    await lib.until("detail before back", 4000, async function () { return host.locator("#fg-detail").count(); });
    await host.goBack();
    await lib.sleep(300);
    ok(await host.locator("#dex:not([hidden]) .fg-grid").count(), "Back from a creature returns to the guide list");
    await host.goBack();
    await lib.sleep(300);
    ok(await host.locator("#dex").evaluate(function (el) { return el.hidden; }), "the next Back closes the guide");
    ok(await inRoom(host), "Back that closes the guide stays in the room");
    var sheetAfterGuide = await host.locator(".gnl-ask").count();
    if (sheetAfterGuide) await host.locator("[data-gnl='keep']").click().catch(function () {});
    await host.evaluate(function () {
      window.__backKind = "none";
      window.addEventListener("popstate", function () {
        window.__backKind = (history.state && history.state.wh) || "";
      }, { once: true });
    });
    await host.goBack();
    await lib.sleep(400);
    var backKind = await host.evaluate(function () { return window.__backKind; });
    ok(backKind !== "guide" && backKind !== "detail", "Back does not land on a leftover guide entry");
    ok(await inRoom(host), "first Back after guide use stays in the room");
    var sheet = await host.locator(".gnl-ask, [data-gnl='keep']").count();
    if (sheet) await host.locator("[data-gnl='keep']").click().catch(function () {});
    await host.goBack();
    await lib.sleep(400);
    ok(await inRoom(host), "a second Back still stays in the room");
    await host.goBack();
    await lib.sleep(400);
    ok(await inRoom(host), "a third Back still stays in the room");

    if (fails) {
      console.log(fails + " failed");
      process.exitCode = 1;
    } else console.log("halls guide browser checks passed");
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    await browser.close().catch(function () {});
    started.server.close();
    if (emu && emu.stop) await emu.stop();
  }
}
main();
