/* Wave 1 Party-Proof checks: TV life quit writes, Bluff real-answer reject,
   Secret Words clue validation copy.
   node tools/wave1-party-proof-test.js */
"use strict";

const fs = require("fs");
const path = require("path");
const net = require("net");

const ROOT = path.resolve(__dirname, "..");
const fails = [];

function ok(cond, msg) {
  if (cond) console.log("ok   " + msg);
  else {
    fails.push(msg);
    console.log("FAIL " + msg);
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function portOpen(port) {
  return new Promise(function (resolve) {
    const sock = net.connect({ host: "127.0.0.1", port: port }, function () {
      sock.end();
      resolve(true);
    });
    sock.on("error", function () { resolve(false); });
  });
}

async function anon() {
  const r = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ returnSecureToken: true })
  });
  return r.json();
}

async function db(method, loc, token, data) {
  const r = await fetch("http://127.0.0.1:9000/" + loc + ".json?ns=game-night-hub-sr-default-rtdb&auth=" + token, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const text = await r.text();
  let body = text;
  try { body = JSON.parse(text); } catch (e) {}
  return { status: r.status, body: body };
}

function sourceChecks() {
  const rules = read("database.rules.json");
  const life = read("gn-life.js");
  const triviaTv = read("companions/trivia/tv.js");
  const triviaApp = read("companions/trivia/app.js");
  const words = read("companions/words/app.js");
  const recap = read("gn-recap.js");
  const tips = read("companions/trivia/tips.js");
  const wheelTv = read("companions/wheel/tv.js");
  const triviaCss = read("companions/trivia/tv.css");
  const tvHtml = read("tv.html");

  ok(rules.indexOf("newData.val() === now") !== -1, "life.closed accepts a server timestamp");
  ok(rules.indexOf("newData.val() !== root.child('secret').child($code).child('real').child($n).child('k').val()") !== -1,
    "rules reject a fake that matches the real answer");
  ok(life.indexOf("ServerValue.TIMESTAMP") !== -1, "GnLife writes closed with a server timestamp");
  ok(life.indexOf("p.then(go, go)") !== -1, "GnLife quit waits for the life write");
  ok(!/\b(let|const)\s/.test(life) && !/=>/.test(life), "gn-life.js stays ES5");
  ok(triviaTv.indexOf("ServerValue.TIMESTAMP") !== -1, "Trivia/Blockbuster TV close uses a server timestamp");
  ok(triviaTv.indexOf(".then(go, go)") !== -1, "Trivia/Blockbuster TV waits for the life write before leaving");
  ok(!/\b(let|const)\s/.test(triviaTv) && !/=>/.test(triviaTv), "trivia tv.js stays ES5");
  ok(triviaApp.indexOf("That's the real answer — write a fake!") !== -1, "Bluff rejects the real answer with inline copy");
  ok(triviaApp.indexOf("Write a fake answer first.") !== -1, "Bluff rejects an empty fake with inline copy");
  ok(triviaApp.indexOf('patch["rooms/" + code + "/trivia/fhit/" + pid] = true') === -1,
    "Bluff no longer awards a hit for submitting the real answer");
  ok(words.indexOf("Write a clue first.") !== -1, "Secret Words names an empty clue");
  ok(words.indexOf("One word only. No spaces.") !== -1, "Secret Words names a spaced clue");
  ok(words.indexOf("That word is on the board.") !== -1, "Secret Words names a board word");
  ok(words.indexOf('id="clue-err"') !== -1, "Secret Words shows the clue error by the input");
  ok(recap.indexOf('flash("Play a game first.")') === -1, "End Night no longer says Play a game first");
  ok(tips.indexOf('bluff: ["Bluff"') !== -1, "Bluff tip is titled Bluff");
  ok(wheelTv.indexOf('stage !== "play"') !== -1, "Wheel TV hides End Night during play");
  ok(triviaTv.indexOf('trivia.mode === "pursuit" ? "Wedge: " : "Category: "') === -1,
    "Quiz reveal does not mash a player name into the Category line");
  ok(triviaTv.indexOf('" won "') !== -1 || triviaTv.indexOf("' won '") !== -1, "Quiz reveal names who won a category");
  ok(triviaApp.indexOf("function acceptedFake(") !== -1, "Bluff vote marks a fake only from an accepted submission");
  ok(triviaApp.indexOf("!(t.fdone || {})[uid]") !== -1, "Bluff vote ignores a rejected or unsaved fake draft");
  ok(triviaApp.indexOf("Waiting for others...") !== -1, "Fib Hunt waiting screen says Waiting for others");
  ok(triviaApp.indexOf('mode === "fib") return mode') !== -1 || triviaApp.indexOf('mode === "fib"') !== -1, "Fib Hunt branding reads the room mode");
  ok(triviaTv.indexOf('brand = "Fib Hunt"') !== -1, "Trivia TV brands standalone Fib Hunt");
  ok(triviaTv.indexOf("!trivia.bluff") !== -1 || triviaTv.indexOf("!trivia.bluff &&") !== -1,
    "Regular Trivia Night keeps Trivia Night during Bluff rounds");
  ok(triviaTv.indexOf("claimPhoneTv") !== -1, "Trivia TV claims an empty tvId on a phone-hosted room");
  ok(/claimPhoneTv[\s\S]{0,700}(denied|PERMISSION_DENIED|tries)/.test(triviaTv),
    "tvId claim stops after a denial instead of retrying every snapshot");
  ok(triviaTv.indexOf('setText(pick, "Fib Hunt")') !== -1 || triviaTv.indexOf("Fib Hunt") !== -1 && triviaTv.indexOf("tv-pick-trivia") !== -1,
    "Fib Hunt lobby highlights Fib Hunt on the mode list");
  ok(triviaCss.indexOf(".tv-chip") !== -1 && /\.tv-chip\s*\{[^}]*color:\s*#f7f2ea/.test(triviaCss),
    "Fib Hunt TV lobby player names use a high-contrast chip color");
  ok(/\.tv-over:not\(\[hidden\]\)\s*\{[^}]*padding-top:/.test(triviaCss),
    "Final Scores has top padding so names do not clip at 1280x720");
  ok(tvHtml.indexOf('id="tv-pick-trivia"') !== -1, "TV lobby still has a mode list");
  ok(/"tvId":\s*\{[\s\S]{0,400}"\.write"/.test(rules),
    "tvId has its own write rule so a TV can claim only that field");
  ok(rules.indexOf("data.val() === ''") !== -1 || rules.indexOf('data.val() === ""') !== -1,
    "rules let a TV claim tvId when it is missing or empty");
}

async function ownerDb(method, loc, data) {
  const r = await fetch("http://127.0.0.1:9000/" + loc + ".json?ns=game-night-hub-sr-default-rtdb", {
    method: method,
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const text = await r.text();
  let body = text;
  try { body = JSON.parse(text); } catch (e) {}
  return { status: r.status, body: body };
}

async function ensureEmulator() {
  if ((await portOpen(9099)) && (await portOpen(9000))) return { reused: true };
  const emu = require("../scripts/couch-night/emulator");
  return emu.startEmulator();
}

async function emulatorChecks() {
  await ensureEmulator();
  if (!(await portOpen(9099)) || !(await portOpen(9000))) {
    ok(false, "Firebase auth/database emulator is running for the phone-hosted Fib Hunt TV claim");
    return;
  }
  const tv = await anon();
  const phone = await anon();
  const guest = await anon();
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) code += letters.charAt(Math.floor(Math.random() * letters.length));
  let res = await db("PUT", "rooms/" + code, tv.idToken, {
    createdAt: Date.now(),
    tvId: tv.localId,
    phase: "locked",
    round: 1,
    game: "blockbuster",
    blockbuster: { stage: "lobby" }
  });
  ok(res.status === 200, "TV can open a Blockbuster room");
  res = await db("PUT", "rooms/" + code + "/players/" + phone.localId, phone.idToken, { name: "Alex", joined: Date.now(), score: 0 });
  ok(res.status === 200, "host phone can join");
  res = await db("PUT", "rooms/" + code + "/hostId", phone.idToken, phone.localId);
  ok(res.status === 200, "host phone can claim host");
  res = await db("PUT", "rooms/" + code + "/players/" + guest.localId, guest.idToken, { name: "Blair", joined: Date.now(), score: 0 });
  ok(res.status === 200, "guest phone can join");
  res = await db("PUT", "rooms/" + code + "/blockbuster/stage", phone.idToken, "h2h");
  ok(res.status === 200, "host can start Blockbuster");

  res = await db("PATCH", "rooms/" + code + "/life", tv.idToken, {
    closed: { ".sv": "timestamp" },
    why: "quit",
    pause: null
  });
  ok(res.status === 200, "TV Quit can write /rooms/" + code + "/life without PERMISSION_DENIED");
  res = await db("GET", "rooms/" + code + "/life", tv.idToken);
  ok(res.body && typeof res.body.closed === "number" && res.body.why === "quit", "life.closed landed after TV Quit");

  res = await db("PATCH", "rooms/" + code + "/life", guest.idToken, { closed: Date.now(), why: "quit" });
  ok(res.status === 401, "a guest phone cannot close the room");

  const fibHost = await anon();
  const fibGuest = await anon();
  const fibTv = await anon();
  let fibCode = "";
  for (let i = 0; i < 4; i++) fibCode += letters.charAt(Math.floor(Math.random() * letters.length));
  res = await db("PUT", "rooms/" + fibCode, fibHost.idToken, {
    createdAt: Date.now(),
    hostId: fibHost.localId,
    game: "trivia",
    phase: "locked",
    round: 1,
    trivia: { mode: "fib", stage: "over", n: 0, attempt: 1, open: false, pts: 1, pack: "Fib Hunt" },
    players: { [fibHost.localId]: { name: "Host", joined: Date.now(), score: 0 } }
  });
  ok(res.status === 200, "host phone can open a Fib Hunt room");
  res = await db("PUT", "rooms/" + fibCode + "/players/" + fibGuest.localId, fibGuest.idToken, { name: "Guest", joined: Date.now(), score: 0 });
  ok(res.status === 200, "guest phone can join phone-hosted Fib Hunt");
  res = await db("PUT", "rooms/" + fibCode + "/tvId", fibGuest.idToken, fibGuest.localId);
  ok(res.status === 401, "a seated guest cannot claim tvId");
  res = await db("PATCH", "rooms/" + fibCode + "/life", fibTv.idToken, {
    closed: { ".sv": "timestamp" },
    why: "done",
    pause: null
  });
  ok(res.status === 401, "TV Back cannot close /life before it owns tvId");
  res = await db("PUT", "rooms/" + fibCode + "/tvId", fibTv.idToken, fibTv.localId);
  ok(res.status === 200, "TV can claim an empty tvId on a phone-hosted Fib Hunt room");
  res = await db("PATCH", "rooms/" + fibCode + "/life", fibTv.idToken, {
    closed: { ".sv": "timestamp" },
    why: "done",
    pause: null
  });
  ok(res.status === 200, "phone-hosted Fib Hunt TV Back can write /rooms/" + fibCode + "/life without PERMISSION_DENIED");
  res = await db("GET", "rooms/" + fibCode + "/life", fibTv.idToken);
  ok(res.body && typeof res.body.closed === "number" && res.body.why === "done", "life.closed landed after phone-hosted Fib Hunt TV Back");

  const emptyHost = await anon();
  const emptyTv = await anon();
  let emptyCode = "";
  for (let i = 0; i < 4; i++) emptyCode += letters.charAt(Math.floor(Math.random() * letters.length));
  res = await db("PUT", "rooms/" + emptyCode, emptyHost.idToken, {
    createdAt: Date.now(),
    hostId: emptyHost.localId,
    game: "trivia",
    trivia: { mode: "fib", stage: "over", n: 0, attempt: 1, open: false, pts: 1, pack: "Fib Hunt" },
    players: { [emptyHost.localId]: { name: "Host", joined: Date.now(), score: 0 } }
  });
  ok(res.status === 200, "host phone can open a Fib Hunt room for an empty tvId claim");
  res = await ownerDb("PUT", "rooms/" + emptyCode + "/tvId", "");
  ok(res.status === 200, "emulator can seed an empty tvId on a phone-hosted room");
  res = await db("PUT", "rooms/" + emptyCode + "/tvId", emptyTv.idToken, emptyTv.localId);
  ok(res.status === 200, "TV can claim tvId when the phone-hosted room stored tvId as empty");
  res = await db("PATCH", "rooms/" + emptyCode + "/life", emptyTv.idToken, {
    closed: { ".sv": "timestamp" },
    why: "done",
    pause: null
  });
  ok(res.status === 200, "TV Back can close /life after claiming an empty tvId");
}

async function browserChecks() {
  let lib;
  try { lib = require("../scripts/couch-night/lib"); } catch (e) {
    ok(false, "Playwright helpers load for the phone-hosted Fib Hunt TV Back browser check");
    return;
  }
  const srv = await lib.startServer();
  const browser = await lib.launchBrowser();
  const bag = { consoleErrors: [], pageErrors: [], permission: [] };
  const host = await lib.newPhone(browser, bag, "Host");
  const guest = await lib.newPhone(browser, bag, "Guest");
  const tv = await lib.newTv(browser, bag);
  try {
    await host.goto(lib.withEmu(srv.base + "/companions/trivia/index.html?play=fib"), { waitUntil: "domcontentloaded" });
    const code = await lib.until("phone host room code", 25000, async function () {
      const text = ((await host.locator("#room-code").innerText().catch(function () { return ""; })) || "").toUpperCase().replace(/[^A-Z]/g, "");
      return /^[A-Z]{4}$/.test(text) ? text : "";
    });
    ok(/^[A-Z]{4}$/.test(code), "phone host opened a Fib Hunt room " + code);
    await lib.joinGame(guest, srv.base, "companions/trivia/index.html?play=fib", code, "Guest");
    await lib.until("guest seated in Fib Hunt", 15000, async function () {
      if (await lib.visible(guest, "#join-submit")) {
        await guest.locator("#join-submit").click({ timeout: 3000 }).catch(function () {});
      }
      const snap = await ownerDb("GET", "rooms/" + code + "/players");
      return snap.body && Object.keys(snap.body).length >= 2;
    });
    const seated = await ownerDb("GET", "rooms/" + code);
    ok(seated.body && seated.body.hostId && !seated.body.tvId, "phone-hosted Fib Hunt room has a host and no tvId yet");
    ok(seated.body && seated.body.players && Object.keys(seated.body.players).length >= 2, "guest phone joined the phone-hosted Fib Hunt room");
    await ownerDb("PATCH", "rooms/" + code + "/trivia", { stage: "over", n: 4, total: 5, mode: "fib" });
    await tv.goto(lib.withEmu(srv.base + "/tv.html?room=" + code), { waitUntil: "domcontentloaded" });
    await lib.until("tv final scores", 20000, async function () {
      return tv.locator("#tv-over").isVisible().catch(function () { return false; });
    });
    await lib.until("tv claimed tvId", 8000, async function () {
      const snap = await ownerDb("GET", "rooms/" + code + "/tvId");
      return typeof snap.body === "string" && snap.body.length > 8;
    });
    const claimed = await ownerDb("GET", "rooms/" + code);
    ok(claimed.body && claimed.body.tvId && claimed.body.tvId !== claimed.body.hostId,
      "separate TV auth UID claimed tvId on the phone-hosted Fib Hunt room");
    ok(bag.permission.length === 0, "tvId claim logged 0 PERMISSION_DENIED warnings (got " + bag.permission.length + ")");
    await tv.locator("#tv-change").click({ timeout: 5000 });
    await lib.until("life closed after TV Back", 8000, async function () {
      const snap = await ownerDb("GET", "rooms/" + code + "/life");
      return snap.body && typeof snap.body.closed === "number";
    });
    const life = await ownerDb("GET", "rooms/" + code + "/life");
    ok(life.body && typeof life.body.closed === "number", "TV Back wrote /rooms/" + code + "/life");
    async function phoneLeftFinal(page, roomCode) {
      const url = page.url();
      if (url.indexOf("room=" + roomCode) === -1) return true;
      if (await page.locator("#gn-life").isVisible().catch(function () { return false; })) return true;
      const text = await page.locator("body").innerText().catch(function () { return ""; });
      return /Game over|Thanks for playing|Game ended|Back to the menu|Waiting for the TV/i.test(text);
    }
    await lib.until("phones leave Final Scores", 10000, async function () {
      return (await phoneLeftFinal(host, code)) && (await phoneLeftFinal(guest, code));
    });
    ok(await phoneLeftFinal(host, code), "host phone left Final Scores after TV Back");
    ok(await phoneLeftFinal(guest, code), "guest phone left Final Scores after TV Back");
    ok(bag.permission.length === 0, "TV Back logged 0 PERMISSION_DENIED warnings (got " + bag.permission.length + ")");
  } catch (err) {
    ok(false, "phone-hosted Fib Hunt TV Back browser flow: " + (err && err.message ? err.message : String(err)));
  } finally {
    await lib.closePages([host, guest, tv]);
    await browser.close().catch(function () {});
    await new Promise(function (resolve) { srv.server.close(resolve); });
  }
}

(async function () {
  sourceChecks();
  await emulatorChecks();
  await browserChecks();
  if (fails.length) {
    console.log(fails.length + " failed");
    process.exit(1);
  }
  console.log("all ok");
  process.exit(0);
})().catch(function (err) {
  console.error(err);
  process.exit(1);
});
