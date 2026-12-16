/* House rules: TV 1280x720 plus three phones.
   Needs the Firebase emulators on 127.0.0.1:9099 and :9000, and Playwright.
   node tools/house-rules-test.js
   Screenshots: /opt/cursor/artifacts/house-rules-*.png */
"use strict";

const fs = require("fs");
const http = require("http");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const OUT = "/opt/cursor/artifacts";
const fails = [];

function ok(cond, msg) {
  if (cond) console.log("ok   " + msg);
  else {
    fails.push(msg);
    console.log("FAIL " + msg);
  }
}

function startServer() {
  const mime = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
    ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg",
    ".webmanifest": "application/manifest+json"
  };
  const server = http.createServer(function (req, res) {
    let rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(ROOT, "." + rel);
    if (file !== ROOT && file.indexOf(ROOT + path.sep) !== 0) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end("not found"); return; }
    res.setHeader("Content-Type", mime[path.extname(file).toLowerCase()] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(function (resolve, reject) {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", function () { resolve({ server: server, port: server.address().port }); });
  });
}

function watch(page, name) {
  page.on("pageerror", function (err) { console.log("pageerror " + name + " " + err.message); });
  page.on("console", function (msg) {
    if (msg.type() === "error") console.log("console " + name + " " + msg.text());
  });
}

async function joinPhone(page, base, code, name) {
  await page.goto(base + "/companions/lobby/?room=" + code + "&emu=1", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#name-in", { timeout: 20000 });
  await page.fill("#name-in", name);
  await page.locator("#name-form button").click();
}

async function main() {
  const { chromium } = require("/tmp/pw/node_modules/playwright");
  fs.mkdirSync(OUT, { recursive: true });
  const { server, port } = await startServer();
  const base = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required"]
  });
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const phones = [];
  for (let i = 0; i < 3; i++) phones.push(await browser.newPage({ viewport: { width: 390, height: 844 } }));
  watch(tv, "tv");
  phones.forEach(function (p, i) { watch(p, "p" + i); });
  const host = phones[0];
  const blair = phones[1];
  const casey = phones[2];

  try {
    await tv.goto(base + "/tv-picker.html?emu=1", { waitUntil: "domcontentloaded" });
    await tv.waitForFunction(function () {
      var el = document.getElementById("pk-room-code");
      return el && /^[A-Z]{4}$/.test(el.textContent || "");
    }, null, { timeout: 25000 });
    const code = await tv.locator("#pk-room-code").innerText();
    console.log("room " + code);
    ok(/^[A-Z]{4}$/.test(code), "TV opened a room");

    await joinPhone(host, base, code, "Alex");
    await host.waitForSelector("#gnr-open", { timeout: 20000 });
    ok(true, "host phone joined");
    await joinPhone(blair, base, code, "Blair");
    await blair.waitForSelector("#who .is-me", { timeout: 15000 });
    ok(true, "Blair joined");

    await joinPhone(casey, base, code, "Blair");
    await casey.waitForFunction(function () {
      var el = document.getElementById("error");
      return el && /taken/i.test(el.textContent || "");
    }, null, { timeout: 10000 });
    ok(true, "duplicate name blocked while the rule is on");

    await host.click("#gnr-open");
    await host.waitForSelector("#gnr:not([hidden])");
    await host.locator("#gnr .gnr-row", { hasText: "No duplicate names" }).click();
    await host.waitForFunction(function () {
      var rows = document.querySelectorAll("#gnr .gnr-row");
      for (var i = 0; i < rows.length; i++) if (/No duplicate names/.test(rows[i].textContent) && /Off/.test(rows[i].textContent)) return true;
      return false;
    });
    await casey.locator("#name-form button").click();
    await casey.waitForSelector("#who .is-me", { timeout: 15000 });
    ok(true, "duplicate name allowed after the rule is off");

    await host.screenshot({ path: path.join(OUT, "house-rules-phone.png") });
    ok(fs.existsSync(path.join(OUT, "house-rules-phone.png")), "phone panel screenshot");

    await tv.locator("#pk-rules").waitFor();
    await tv.keyboard.press("ArrowUp");
    await tv.keyboard.press("ArrowUp");
    await tv.keyboard.press("ArrowRight");
    await tv.keyboard.press("ArrowRight");
    await tv.keyboard.press("ArrowRight");
    await tv.keyboard.press("Enter");
    await tv.waitForSelector("#gnr:not([hidden])", { timeout: 8000 });
    ok(true, "TV remote opened House rules");
    const fam = tv.locator("#gnr .gnr-row", { hasText: "Family filter" });
    await fam.click();
    await tv.waitForFunction(function () {
      var rows = document.querySelectorAll("#gnr .gnr-row");
      for (var i = 0; i < rows.length; i++) if (/Family filter/.test(rows[i].textContent) && /Off/.test(rows[i].textContent)) return true;
      return false;
    });
    await fam.click();
    await tv.locator("#gnr [data-timer='1.5']").click();
    await tv.locator("#gnr .gnr-row", { hasText: "Read aloud" }).click();
    await tv.locator("#gnr .gnr-row", { hasText: "No duplicate names" }).click();
    await tv.waitForFunction(function () {
      return document.body.innerText.indexOf("Relaxed") !== -1 && document.body.innerText.indexOf("Read aloud") !== -1;
    });
    await tv.screenshot({ path: path.join(OUT, "house-rules-tv.png") });
    ok(true, "TV panel screenshot");

    await tv.locator("#gnr .gnr-row", { hasText: "Remove Blair" }).first().click();
    await blair.waitForSelector("#gn-kicked:not([hidden])", { timeout: 10000 });
    const kickedText = await blair.locator("#gn-kicked").innerText();
    ok(/Removed/.test(kickedText) && /invite/i.test(kickedText), "kicked player sees the removed screen");
    await blair.screenshot({ path: path.join(OUT, "house-rules-kicked.png") });

    await tv.locator("#gnr .gnr-row", { hasText: "Invite Blair back" }).click();
    /* The other Blair is still seated and unique names are back on, so the
       invited phone is allowed to try and then stopped on the duplicate. */
    await blair.waitForFunction(function () {
      var err = document.getElementById("error");
      var me = document.querySelector("#who .is-me");
      var meShown = me && !me.closest("[hidden]");
      return (err && /taken/i.test(err.textContent || "")) || meShown;
    }, null, { timeout: 15000 });
    ok(true, "invite cleared the ban and unique names still applies");
    await tv.keyboard.press("Escape");

    await playClose(tv, host);
    await backToLobby(tv, host, code, base);
    await playWheel(tv, host);
    await backToLobby(tv, host, code, base);
    await playCharades(tv, host);
    await backToLobby(tv, host, code, base);
    await playTrivia(tv, host);
  } catch (err) {
    console.log("ERR " + (err && err.stack || err));
    fails.push(String(err && err.message || err));
    try { await tv.screenshot({ path: path.join(OUT, "house-rules-fail-tv.png") }); } catch (e) {}
    try { await host.screenshot({ path: path.join(OUT, "house-rules-fail-host.png") }); } catch (e2) {}
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fails.length ? "FAILED " + fails.length : "all ok");
  process.exit(fails.length ? 1 : 0);
}

async function backToLobby(tv, host, code, base) {
  await tv.evaluate(function () {
    var roomCode = new URLSearchParams(location.search).get("room");
    return firebase.database().ref("rooms/" + roomCode).update({ game: "lobby", lobby: { stage: "lobby" } });
  }).catch(function () {});
  await tv.goto(base + "/tv-picker.html?room=" + code + "&emu=1", { waitUntil: "domcontentloaded" }).catch(function () {});
  await host.goto(base + "/companions/lobby/?room=" + code + "&name=Alex&emu=1", { waitUntil: "domcontentloaded" });
  await host.waitForSelector("#code", { timeout: 20000 });
  await tv.waitForFunction(function () { return window.GnTvLobby && window.GnTvLobby.ready(); }, null, { timeout: 20000 });
}

async function tvStart(tv, id) {
  await tv.waitForFunction(function () { return window.GnTvLobby && window.GnTvLobby.ready(); }, null, { timeout: 20000 });
  const started = await tv.evaluate(function (game) { return window.GnTvLobby.start(game); }, id);
  ok(started, "TV started " + id);
}
async function playClose(tv, host) {
  await tvStart(tv, "close");
  await tv.waitForURL(/close\/tv\.html/, { timeout: 20000 });
  await host.waitForURL(/close\/index\.html/, { timeout: 20000 });
  await host.waitForSelector("#start", { timeout: 20000 });
  await host.click("#start");
  await tv.waitForFunction(function () {
    var el = document.getElementById("ce-clock");
    var n = parseInt(el && el.textContent, 10);
    return n >= 60;
  }, null, { timeout: 20000 });
  const clock = parseInt(await tv.locator("#ce-clock").innerText(), 10);
  ok(clock >= 60 && clock <= 70, "Close Enough relaxed clock is " + clock + "s");
  await tv.waitForSelector("#gn-reading:not([hidden])", { timeout: 8000 });
  ok(true, "Close Enough read-aloud is on");
  const q = await tv.locator(".ce-q").innerText();
  const allowed = await tv.evaluate(function (text) { return window.GnHouse.allow("close", text); }, q);
  ok(allowed, "Close Enough question passed the family filter");
  await tv.screenshot({ path: path.join(OUT, "house-rules-timer.png") });
}

async function playWheel(tv, host) {
  await tvStart(tv, "wheel");
  await tv.waitForURL(/wheel\/tv\.html/, { timeout: 20000 });
  await host.waitForURL(/wheel\/index\.html/, { timeout: 20000 });
  await host.waitForSelector("#start", { timeout: 20000 });
  const plant = function () {
    window.WHEEL_PUZZLES = [
      ["Phrase", "A PIECE OF CAKE", "e"],
      ["Phrase", "STRIP CLUB NIGHT", "e"]
    ];
  };
  await tv.evaluate(plant);
  await host.evaluate(plant);
  await host.click("#start");
  await tv.waitForFunction(function () {
    var el = document.getElementById("wl-secs");
    var n = parseInt(el && el.textContent, 10);
    return n >= 40;
  }, null, { timeout: 20000 });
  const secs = parseInt(await tv.locator("#wl-secs").innerText(), 10);
  ok(secs >= 40 && secs <= 46, "Wheel relaxed turn is " + secs + "s");
  const clean = await tv.evaluate(function () {
    var raw = (firebase.database().ref && null);
    var roomCode = new URLSearchParams(location.search).get("room");
    return firebase.database().ref("rooms/" + roomCode + "/wheel/s").once("value").then(function (s) {
      var state = JSON.parse(s.val() || "{}");
      var bank = window.WHEEL_PUZZLES || [];
      var bad = (state.pz || []).some(function (i) { return bank[i] && /STRIP CLUB/.test(bank[i][1]); });
      return !bad && window.GnHouse && window.GnHouse.allow("wheel", "A PIECE OF CAKE") && !window.GnHouse.allow("wheel", "STRIP CLUB NIGHT");
    });
  });
  ok(clean, "Wheel skipped the mature puzzle");
  await tv.waitForSelector("#gn-reading:not([hidden])", { timeout: 8000 });
  ok(true, "Wheel read the category aloud");
}

async function playCharades(tv, host) {
  await tvStart(tv, "charades");
  await tv.waitForURL(/charades\/tv\.html/, { timeout: 20000 });
  await host.waitForURL(/charades\/index\.html/, { timeout: 20000 });
  await tv.evaluate(function () {
    var code = new URLSearchParams(location.search).get("room");
    return firebase.database().ref("rooms/" + code + "/charades").update({
      custom: "Brushing your teeth\nstrip club",
      cfg: { mode: "ffa", secs: 60, rounds: 1, cats: "custom" }
    });
  });
  await host.waitForSelector("#start:not([disabled])", { timeout: 15000 });
  await host.click("#start");
  await host.waitForSelector("#go", { timeout: 10000 });
  await host.click("#go");
  await host.waitForSelector("#ch-prompt", { timeout: 10000 });
  const prompt = await host.locator("#ch-prompt").innerText();
  const secs = parseInt(await host.locator("#ch-secs").innerText(), 10);
  ok(prompt.toLowerCase() === "brushing your teeth", "Charades hid the mature prompt (" + prompt + ")");
  ok(secs >= 80 && secs <= 90, "Charades relaxed turn is " + secs + "s");
  const deck = await tv.evaluate(function () {
    var code = new URLSearchParams(location.search).get("room");
    return firebase.database().ref("rooms/" + code + "/charades/g/s").once("value").then(function (s) {
      var state = JSON.parse(s.val() || "{}");
      return state.deck || [];
    });
  });
  ok(deck.indexOf("strip club") === -1 && deck.indexOf("Brushing your teeth") !== -1, "Charades deck dropped the mature line");
}

async function playTrivia(tv, host) {
  await tvStart(tv, "trivia");
  await tv.waitForURL(/tv\.html/, { timeout: 20000 });
  await host.waitForURL(/trivia\/index\.html/, { timeout: 20000 });
  await host.waitForSelector("#start", { timeout: 20000 });
  const filtered = await host.evaluate(function () {
    return window.GnHouse && !window.GnHouse.allow("trivia", "In The Sopranos, what is the name of the strip club Tony runs from?") &&
      window.GnHouse.allow("trivia", "Who directed Jaws (1975)?");
  });
  ok(filtered, "Trivia family filter flags the strip-club question");
  await host.click("#start");
  await tv.waitForFunction(function () {
    var el = document.getElementById("tv-clock-num");
    var n = parseInt(el && el.textContent, 10);
    return n >= 26;
  }, null, { timeout: 25000 });
  const n = parseInt(await tv.locator("#tv-clock-num").innerText(), 10);
  ok(n >= 26 && n <= 32, "Trivia relaxed answer clock is " + n + "s");
  const q = await tv.locator("#tv-question").innerText();
  const allowed = await tv.evaluate(function (text) { return window.GnHouse.allow("trivia", text); }, q);
  ok(allowed && !/strip club/i.test(q), "Trivia asked a family-safe question");
  await tv.waitForSelector("#gn-reading:not([hidden])", { timeout: 8000 });
  ok(true, "Trivia read the question aloud");
}

main();
