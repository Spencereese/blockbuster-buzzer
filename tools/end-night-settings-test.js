/* End Night closes the room, and rapid lobby setting taps keep every field.
   node tools/end-night-settings-test.js */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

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

function loadEngine() {
  const sandbox = { window: {}, console: console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("companions/wheel/puzzles.js"), sandbox);
  vm.runInContext(read("companions/wheel/engine.js"), sandbox);
  return sandbox.window.WheelEngine || sandbox.WheelEngine;
}

function oldSetOpt(E, cur, group, val) {
  const next = { n: cur.n, pack: cur.pack, timer: cur.timer };
  if (group === "toss" || group === "bonus" || group === "free") next[group] = String(val) === "0" ? 0 : 1;
  return E.normalizeOpt(next);
}

function newSetOpt(E, cur, group, val) {
  const next = {
    n: cur.n, pack: cur.pack, timer: cur.timer,
    free: cur.free, mystery: cur.mystery, toss: cur.toss, speed: cur.speed, bonus: cur.bonus
  };
  if (group === "toss" || group === "bonus" || group === "free") next[group] = String(val) === "0" ? 0 : 1;
  return E.normalizeOpt(next);
}

function main() {
  const recap = read("gn-recap.js");
  const lobbyTv = read("tv-lobby.js");
  const lobbyPhone = read("companions/lobby/app.js");
  const house = read("gn-house.js");
  const wheelApp = read("companions/wheel/app.js");
  const wheelTv = read("companions/wheel/tv.js");
  const wheelCss = read("companions/wheel/tv.css");
  const wake = read("gn-wake.js");
  const life = read("gn-life.js");
  const sw = read("sw.js");
  const registry = read("registry.js");

  ok(/version:\s*"2\.142\.6"/.test(registry), "HUB.version is 2.142.6");
  ok(/var CACHE = "blockbuster-hub-v193"/.test(sw), "CACHE is blockbuster-hub-v193");

  ok(recap.indexOf("closeNightRoom") !== -1, "recap closes the night room");
  ok(/function closeRecap\(\) \{[\s\S]*closeNightRoom\(\);/.test(recap), "skip or finish of the recap closes the room");
  ok(lobbyTv.indexOf("closeNight:") !== -1, "TV lobby exposes closeNight");
  ok(/life"\)\.update\(\{[\s\S]*closed:/.test(lobbyTv), "closeNight writes life.closed");
  ok(wheelTv.indexOf('leaveRoom("done")') !== -1, "Wheel TV leaves the closed room after End night");
  ok(wheelTv.indexOf("afterClose") !== -1, "Wheel TV wires recap afterClose");

  ok(house.indexOf("savePatch") !== -1, "house rules can patch one field");
  ok(house.indexOf("saving") !== -1, "house rules ignore stale snapshots while a save is in flight");
  ok(lobbyPhone.indexOf('update(ref(db, "rooms/" + code + "/house")') !== -1, "phone lobby patches house fields");
  ok(lobbyTv.indexOf('"/house").update(') !== -1, "TV lobby patches house fields");

  ok(wheelApp.indexOf("free: cur.free, mystery: cur.mystery, toss: cur.toss, speed: cur.speed, bonus: cur.bonus") !== -1,
    "Wheel setOpt copies every lobby flag");
  ok(wheelApp.indexOf("optWrite = optWrite.then(writeOpt, writeOpt)") !== -1, "Wheel setting writes are queued");
  ok(wheelApp.indexOf("canWriteMove") !== -1, "Wheel phone guards move writes");

  ok(wheelCss.indexOf(".wl-turn-row .wl-turn") !== -1, "bonus name has its own slot");
  ok(/\.wl-turn-row \{[\s\S]*display: -webkit-flex/.test(wheelCss), "turn row is a flex row");
  ok(/\.wl-ring \{[\s\S]*position: relative/.test(wheelCss), "countdown ring is not absolutely over the name");

  ok(wake.indexOf('var KEY = "gn-tv-awake"') !== -1, "keep-awake preference is stored");
  ok(wake.indexOf("var wanted = false") !== -1, "keep-awake starts off");
  ok(wake.indexOf("Awake on") !== -1 && wake.indexOf("Awake off") !== -1, "TV bar shows ON/OFF copy");
  ok(!/[\u{1F300}-\u{1FAFF}]/u.test(wake), "keep-awake UI has no emoji");
  ok(!/\b(let|const)\s/.test(wake) && !/=>/.test(wake), "gn-wake.js stays ES5");
  ok(!/\b(let|const)\s/.test(recap) && !/=>/.test(recap), "gn-recap.js stays ES5");
  ok(!/\b(let|const)\s/.test(life) && !/=>/.test(life), "gn-life.js stays ES5");
  ok(life.indexOf("if (!gestured) return false") !== -1, "vibrate waits for a gesture");

  const E = loadEngine();
  ok(!!E && typeof E.normalizeOpt === "function", "wheel engine loads");
  let cur = E.normalizeOpt({ toss: 1, bonus: 0, free: 0, mystery: 1, speed: 0, n: 3, pack: "mix", timer: 30 });
  const stale = oldSetOpt(E, cur, "toss", 0);
  ok(stale.toss === 0 && stale.bonus === 1, "old whole-object rebuild flipped Bonus back on");
  cur = newSetOpt(E, cur, "toss", 0);
  cur = newSetOpt(E, cur, "bonus", 1);
  cur = newSetOpt(E, cur, "free", 1);
  ok(cur.toss === 0 && cur.bonus === 1 && cur.free === 1 && cur.mystery === 1 && cur.speed === 0,
    "rapid per-field toggles keep Toss-up, Bonus, and Free spin");

  if (fails.length) {
    console.log(fails.length + " failed");
    process.exit(1);
  }
  console.log("end night and settings test passed");
}

main();
