/* Phone host to TV, then back to the TV room.
   node tools/phone-tv-handoff-test.js
   Needs Playwright, Chrome, and the local Firebase emulators. */
"use strict";

const { startEmulator } = require("../scripts/couch-night/emulator");
const lib = require("../scripts/couch-night/lib");

function fail(msg) {
  throw new Error(msg);
}

async function roomCode(page, sel) {
  const text = ((await page.locator(sel).innerText().catch(function () { return ""; })) || "").toUpperCase().replace(/[^A-Z]/g, "");
  return /^[A-Z]{4}$/.test(text) ? text : "";
}

async function main() {
  const emu = await startEmulator();
  const started = await lib.startServer();
  const browser = await lib.launchBrowser();
  const bag = { consoleErrors: [], pageErrors: [], permission: [] };
  const tv = await lib.newTv(browser, bag);
  const host = await lib.newPhone(browser, bag, "Alex");
  const guest = await lib.newPhone(browser, bag, "Blair");
  let code = 1;
  try {
    await tv.goto(lib.withEmu(started.base + "/tv-picker.html"), { waitUntil: "domcontentloaded" });
    const tvLobby = await lib.until("tv picker code", 30000, async function () {
      return roomCode(tv, "#pk-room-code");
    });

    await host.goto(lib.withEmu(started.base + "/companions/wheel/index.html"), { waitUntil: "domcontentloaded" });
    const phoneRoom = await lib.until("phone host room", 25000, async function () {
      return roomCode(host, "#room-code");
    });
    if (phoneRoom === tvLobby) fail("phone host reused the TV lobby instead of opening its own room");

    await lib.until("show on tv", 10000, async function () {
      const text = await host.locator("body").innerText();
      return /Show on TV/.test(text) && text.indexOf(phoneRoom) !== -1;
    });

    await tv.locator("#pk-cd").click();
    await lib.until("tv code entry", 8000, async function () { return lib.visible(tv, "#pk-enter-code"); });
    await tv.fill("#pk-enter-code", phoneRoom);
    await lib.until("tv followed phone game", 20000, async function () {
      if (!/wheel\/tv\.html/.test(tv.url())) return false;
      const shown = await roomCode(tv, "#tv-code-big");
      return shown === phoneRoom;
    });

    await guest.goto(lib.withEmu(started.base + "/companions/wheel/index.html?room=" + phoneRoom + "&name=Blair"), { waitUntil: "domcontentloaded" });
    await lib.until("guest joined phone room", 20000, async function () {
      const text = await guest.locator("body").innerText().catch(function () { return ""; });
      return /Blair/.test(text) && /Waiting for/.test(text);
    });

    await lib.clickIf(tv, "#tv-change", 8000);
    const nextLobby = await lib.until("tv back on picker", 25000, async function () {
      if (!/tv-picker\.html/.test(tv.url())) return "";
      return roomCode(tv, "#pk-room-code");
    });

    await lib.until("host sees picker controls", 25000, async function () {
      if (!/companions\/lobby/.test(host.url())) return false;
      const games = await host.locator("#games .lb-game").count();
      const pad = await lib.visible(host, "#pad");
      return games > 0 && pad;
    });
    await lib.until("guest sees lobby wait", 25000, async function () {
      if (!/companions\/lobby/.test(guest.url())) return false;
      const wait = await lib.visible(guest, "#wait");
      const room = await lib.visible(guest, "#room");
      return wait && room;
    });
    const hostLobby = await roomCode(host, "#code");
    if (hostLobby !== nextLobby) fail("host phone did not land in the TV room " + nextLobby + " (got " + hostLobby + ")");

    const problems = bag.pageErrors.concat(bag.consoleErrors, bag.permission);
    if (problems.length) fail(problems.slice(0, 6).join(" | "));
    console.log("ok   phone host showed a Show on TV code");
    console.log("ok   TV followed the phone-hosted game");
    console.log("ok   phones rejoined the TV room with picker controls");
    console.log("all ok");
    code = 0;
  } catch (err) {
    console.error("FAIL " + (err && err.message ? err.message : err));
    code = 1;
  } finally {
    await lib.closePages([tv, host, guest]);
    await browser.close().catch(function () {});
    await new Promise(function (resolve) { started.server.close(resolve); });
    emu.stop();
  }
  process.exit(code);
}

if (require.main === module) main();
