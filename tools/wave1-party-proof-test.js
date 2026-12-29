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
  ok(triviaTv.indexOf('trivia.mode === "pursuit" ? "Wedge: " : "Category: "') !== -1, "Quiz reveal says Category, Pursuit still says Wedge");
  ok(triviaApp.indexOf("function acceptedFake(") !== -1, "Bluff vote marks a fake only from an accepted submission");
  ok(triviaApp.indexOf("!(t.fdone || {})[uid]") !== -1, "Bluff vote ignores a rejected or unsaved fake draft");
  ok(triviaApp.indexOf("Waiting for others...") !== -1, "Fib Hunt waiting screen says Waiting for others");
  ok(triviaApp.indexOf('mode === "fib") return mode') !== -1 || triviaApp.indexOf('mode === "fib"') !== -1, "Fib Hunt branding reads the room mode");
  ok(triviaTv.indexOf('brand = "Fib Hunt"') !== -1, "Trivia TV brands standalone Fib Hunt");
  ok(triviaTv.indexOf("claimPhoneTv") !== -1, "Trivia TV claims an empty tvId on a phone-hosted room");
  ok(rules.indexOf("!data.child('tvId').exists() && newData.child('tvId').val() === auth.uid") !== -1,
    "rules let a TV claim an empty tvId on a phone-hosted room");
}

async function emulatorChecks() {
  if (!(await portOpen(9099)) || !(await portOpen(9000))) {
    console.log("skip emulator life writes (auth/database emulator not running)");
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
}

(async function () {
  sourceChecks();
  await emulatorChecks();
  if (fails.length) {
    console.log(fails.length + " failed");
    process.exit(1);
  }
  console.log("all ok");
})().catch(function (err) {
  console.error(err);
  process.exit(1);
});
