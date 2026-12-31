/* Ring Out, Crypt Quest, and The Mole TVs follow a room back to the lobby.
   node tools/tv-lobby-return-test.js */
"use strict";

var fs = require("fs");
var path = require("path");

var root = path.join(__dirname, "..");
var fails = 0;
function ok(cond, msg) {
  if (!cond) { fails++; console.log("FAIL " + msg); }
  else console.log("ok   " + msg);
}
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }

function checkTv(rel, game) {
  var src = read(rel);
  ok(src.indexOf('data.game === "lobby"') !== -1, rel + " routes game lobby");
  ok(src.indexOf("function goHubMenu()") !== -1, rel + " has goHubMenu");
  ok(src.indexOf('q.push("room=" + code)') !== -1, rel + " keeps the room code on the picker");
  ok(src.indexOf('q.push("emu=1")') !== -1, rel + " keeps emu=1");
  ok(src.indexOf('q.push("via=" + VIA)') !== -1, rel + " keeps via");
  ok(src.indexOf("LOBBY_WAIT_MS") !== -1, rel + " waits briefly if the TV opened before the game write");
  ok(src.indexOf("sawGame") !== -1, rel + " leaves at once after it has already seen the game");
  ok(!/\b(let|const)\s/.test(src) && !/=>/.test(src), rel + " stays ES5");
  ok(src.indexOf('game: "' + game + '"') === -1 || src.indexOf("createRoom") !== -1, rel + " still creates its own room");
}

checkTv("companions/ringout/tv.js", "ringout");
checkTv("companions/dungeons/tv.js", "dungeons");
checkTv("companions/mole/tv.js", "mole");

var mole = read("companions/mole/tv.js");
ok(mole.indexOf("data.tvId === uid") === -1 || mole.indexOf('game: GAME,\n            lobby: null') === -1, "Mole TV lobby branch no longer writes the game back");
ok(!/if \(data\.game === "lobby"\) \{\s*if \(data\.tvId === uid\) \{\s*roomRef\.update/.test(mole), "Mole TV does not reclaim a lobby room");
ok(read("companions/ringout/tv.js").indexOf("roomRef.update({\n            game: GAME") === -1, "Ring Out TV has no lobby write-back");
ok(read("companions/dungeons/tv.js").indexOf("roomRef.update({\n            game: GAME") === -1, "Crypt Quest TV has no lobby write-back");

ok(read("companions/ringout/tv.js").indexOf("STALE_GRACE_MS") !== -1, "Ring Out TV waits before deleting a disconnected player");
ok(read("companions/ringout/app.js").indexOf("function restoreSeat()") !== -1, "Ring Out phone restores a missing seat");
ok(read("registry.js").indexOf('version: "2.142.70"') !== -1, "HUB.version is 2.142.70");
ok(read("sw.js").indexOf('var CACHE = "blockbuster-hub-v257"') !== -1, "CACHE is blockbuster-hub-v257");

if (fails) { console.error(fails + " failed"); process.exit(1); }
console.log("all ok");
