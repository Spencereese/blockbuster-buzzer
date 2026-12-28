/* Mobile Solve checks for Wheel of Misfortune.
   node tools/wheel-solve-mobile-test.js
   Needs Playwright, Chrome, and the local Firebase emulators. */
"use strict";

const { startEmulator } = require("../scripts/couch-night/emulator");
const lib = require("../scripts/couch-night/lib");

function fail(msg) {
  throw new Error(msg);
}

async function readWheel(page, code) {
  return page.evaluate((room) => new Promise((resolve) => {
    if (!window.firebase || !firebase.apps || !firebase.apps.length) { resolve(null); return; }
    firebase.database().ref("rooms/" + room + "/wheel").once("value", (snap) => {
      resolve(snap.val() || null);
    }, () => resolve(null));
  }), code);
}

async function parseState(page, code) {
  const wheel = await readWheel(page, code);
  if (!wheel || typeof wheel.s !== "string") return null;
  try { return JSON.parse(wheel.s); } catch (e) { return null; }
}

async function solverPhone(phones) {
  for (let i = 0; i < phones.length; i++) {
    if (await lib.visible(phones[i], "#act-solve")) return phones[i];
  }
  return null;
}

async function setupGame(session, opts) {
  const tv = session.tv;
  await tv.goto(lib.withEmu(session.base + "/companions/wheel/tv.html"), { waitUntil: "domcontentloaded" });
  const code = await lib.waitCode(tv, 30000);
  session.code = code;
  session.phones = [];
  for (let i = 0; i < 2; i++) {
    const phone = await lib.newPhone(session.browser, session.bag, lib.NAMES[i]);
    session.phones.push(phone);
    await lib.joinGame(phone, session.base, "companions/wheel/index.html", code, lib.NAMES[i]);
  }
  const host = session.phones[0];
  await lib.until("wheel opts", 20000, async () => host.locator("[data-opt='n'][data-val='2']").count());
  await host.locator("[data-opt='n'][data-val='2']").click();
  await host.locator("[data-opt='timer'][data-val='30']").click();
  await host.locator("[data-opt='bonus'][data-val='0']").click();
  await host.locator("[data-opt='speed'][data-val='0']").click();
  await host.locator("[data-opt='toss'][data-val='" + (opts.toss ? "1" : "0") + "']").click();
  await lib.sleep(400);
  await lib.until("wheel start", 15000, async () => {
    const b = host.locator("#start");
    return (await b.count()) && (await b.isEnabled()) ? true : 0;
  });
  await host.locator("#start").click();
  return code;
}

async function testFocusAndTimer(session) {
  const code = await setupGame(session, { toss: false });
  const phone = await lib.until("solve button", 25000, async () => solverPhone(session.phones));
  await phone.locator("#act-solve").click();
  await lib.until("solve input", 8000, async () => lib.visible(phone, "#solve-text"));
  await phone.locator("#solve-text").click();
  await phone.evaluate(() => {
    const el = document.getElementById("solve-text");
    window.__solveEl = el;
    window.__focusOuts = 0;
    el.addEventListener("focusout", () => { window.__focusOuts += 1; });
  });
  await session.tv.evaluate((room) => {
    window.__roomUpdates = 0;
    firebase.database().ref("rooms/" + room).on("value", () => { window.__roomUpdates += 1; });
  }, code);
  await phone.keyboard.type("HELLO PUZZLE");
  const typed = await phone.locator("#solve-text").inputValue();
  if (typed.replace(/[^A-Z ]/g, "") !== "HELLO PUZZLE") fail("typed text missing: " + typed);

  const before = await session.tv.evaluate(() => window.__roomUpdates || 0);
  await lib.until("firebase room updates", 16000, async () => {
    const n = await session.tv.evaluate(() => window.__roomUpdates || 0);
    return n >= before + 2 ? n : 0;
  });
  const updates = await session.tv.evaluate(() => window.__roomUpdates || 0);
  const focus = await phone.evaluate(() => ({
    same: document.getElementById("solve-text") === window.__solveEl,
    outs: window.__focusOuts || 0,
    value: (document.getElementById("solve-text") || {}).value || ""
  }));
  focus.updates = updates;
  if (!focus.same) fail("Solve input was replaced after Firebase updates");
  if (focus.outs !== 0) fail("Solve input fired " + focus.outs + " focusout events");
  if (focus.value.replace(/[^A-Z ]/gi, "").toUpperCase().indexOf("HELLO") === -1) fail("typed text lost after updates: " + focus.value);

  const opened = Date.now();
  await lib.sleep(32000);
  const still = await phone.evaluate(() => ({
    same: document.getElementById("solve-text") === window.__solveEl,
    visible: !!(document.getElementById("solve-text") && document.getElementById("solve-text").offsetParent !== null),
    value: (document.getElementById("solve-text") || {}).value || "",
    cancel: !!document.getElementById("cancel")
  }));
  const state = await parseState(session.tv, code);
  if (!still.same || !still.visible || !still.cancel) fail("30s turn timer booted the player out of Solve");
  if (still.value.replace(/[^A-Z ]/gi, "").toUpperCase().indexOf("HELLO") === -1) fail("typed Solve text wiped by the turn timer");
  if (!state || state.ph !== "turn") fail("turn ended while Solve was open: " + (state && state.ph));
  if (state.e && state.e.k === "time") fail("turn clock expired during Solve");
  console.log("ok   focus stayed put across " + focus.updates + " room updates; Solve still open after " + Math.round((Date.now() - opened) / 1000) + "s");
}

async function testTossClose(session) {
  await lib.closePages(session.phones.concat([session.tv]));
  session.tv = await lib.newTv(session.browser, session.bag);
  const code = await setupGame(session, { toss: true });
  const phone = await lib.until("toss buzz", 25000, async () => solverPhone(session.phones));
  await phone.locator("#act-solve").click();
  await lib.until("toss solve input", 8000, async () => lib.visible(phone, "#solve-text"));
  await phone.locator("#solve-text").click();
  await phone.keyboard.type("STALE DRAFT");
  await lib.until("toss-up ends", 20000, async () => {
    const state = await parseState(session.tv, code);
    return state && state.ph !== "toss" ? state.ph : "";
  });
  await lib.sleep(400);
  const after = await phone.evaluate(() => {
    const input = document.getElementById("solve-text");
    return {
      open: !!(input && input.offsetParent !== null),
      value: input ? input.value : "",
      buzz: !!document.getElementById("solve-go")
    };
  });
  if (after.open || after.buzz) fail("Toss-up Solve box stayed open after the toss-up ended");
  if (after.value) fail("Toss-up left a stale draft: " + after.value);
  const again = await solverPhone(session.phones);
  if (again) {
    await again.locator("#act-solve").click();
    if (await lib.visible(again, "#solve-text")) {
      const draft = await again.locator("#solve-text").inputValue();
      if (draft) fail("Solve draft was not cleared after Toss-up: " + draft);
      console.log("ok   Toss-up closed Solve and cleared the draft");
      return;
    }
  }
  console.log("ok   Toss-up closed Solve and cleared the draft");
}

async function main() {
  const emu = await startEmulator();
  const started = await lib.startServer();
  const browser = await lib.launchBrowser();
  const bag = { consoleErrors: [], pageErrors: [], permission: [] };
  const session = {
    base: started.base,
    browser: browser,
    bag: bag,
    tv: await lib.newTv(browser, bag),
    phones: []
  };
  let code = 1;
  try {
    await testFocusAndTimer(session);
    await testTossClose(session);
    const problems = bag.pageErrors.concat(bag.consoleErrors, bag.permission);
    if (problems.length) fail(problems.slice(0, 6).join(" | "));
    console.log("all ok");
    code = 0;
  } catch (err) {
    console.error("FAIL " + (err && err.message ? err.message : err));
    code = 1;
  } finally {
    await lib.closePages([session.tv].concat(session.phones));
    await browser.close().catch(function () {});
    await new Promise(function (resolve) { started.server.close(resolve); });
    emu.stop();
  }
  process.exit(code);
}

if (require.main === module) main();
