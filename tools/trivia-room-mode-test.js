/* TV picker pick must stay the game the host starts.
   node tools/trivia-room-mode-test.js

   The TV picker seeds trivia.mode for Quiz, Pursuit, Most Likely To and Fib
   Hunt. The host phone must adopt that mode before its lobby sync writes
   trivia/mode, or the phone's saved (or default Quiz) preference replaces
   the pick. Fib Hunt picked on the TV used to open as Trivia Night. */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const fails = [];

function ok(cond, msg) {
  if (cond) console.log("ok   " + msg);
  else { fails.push(msg); console.log("FAIL " + msg); }
}

const app = fs.readFileSync(path.join(ROOT, "companions/trivia/app.js"), "utf8");
const lobby = fs.readFileSync(path.join(ROOT, "tv-lobby.js"), "utf8");

function body(src, name) {
  const at = src.indexOf(name);
  if (at === -1) return "";
  let depth = 0;
  const i = src.indexOf("{", at);
  for (let j = i; j < src.length; j += 1) {
    if (src[j] === "{") depth += 1;
    else if (src[j] === "}") { depth -= 1; if (depth === 0) return src.slice(i, j + 1); }
  }
  return "";
}

ok(/if \(id === "fibhunt"\) return triviaSeed\("fib", "Fib Hunt"\);/.test(lobby), "TV picker seeds Fib Hunt as trivia.mode fib");
ok(/if \(id === "likely"\) return triviaSeed\("vote", "Most Likely To"\);/.test(lobby), "TV picker seeds Most Likely To as trivia.mode vote");
ok(/if \(id === "pursuit"\) return triviaSeed\("pursuit", "Pursuit"\);/.test(lobby), "TV picker seeds Pursuit as trivia.mode pursuit");

const watch = body(app, "function watchRoom(");
ok(watch.length > 0, "watchRoom exists");
const adoptAt = watch.indexOf("adoptRoomMode();");
const roleAt = watch.indexOf("showRole();");
ok(adoptAt !== -1 && roleAt !== -1 && adoptAt < roleAt, "room updates adopt the room mode before the host role sync");

const join = body(app, "async function joinRoom(");
ok(join.length > 0, "joinRoom exists");
const jAdopt = join.indexOf("adoptRoomMode();");
const jRole = join.indexOf("showRole();");
ok(jAdopt !== -1 && jRole !== -1 && jAdopt < jRole, "joining adopts the room mode before the host role sync");

const adopt = body(app, "function adoptRoomMode(");
ok(/mode === "vote" \|\| mode === "fib" \|\| mode === "pursuit"/.test(adopt), "adoptRoomMode follows fib, vote and pursuit");
ok(/if \(PLAY_LOCK\) return;/.test(adopt), "a home tile's own ?play= lock still wins");

if (fails.length) { console.log(fails.length + " failed"); process.exit(1); }
console.log("all passed");
