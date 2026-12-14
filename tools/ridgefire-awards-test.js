/* Ridgefire scaling, awards, weapon levels, cages, and perks. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(root, "companions/ridgefire/engine.js"), "utf8"), { window: window });
const E = window.RidgeEngine;
let failed = 0;
function ok(cond, msg) {
  if (!cond) { failed++; console.log("FAIL " + msg); }
  else console.log("ok   " + msg);
}

ok(E.SCALE[0].boss === 60 && E.SCALE[0].lives === 4 && E.SCALE[0].cap === 7, "1p scale");
ok(E.SCALE[1].boss === 100 && E.SCALE[1].lives === 5 && E.SCALE[1].cap === 8, "2p scale");
ok(E.SCALE[2].boss === 135 && E.SCALE[2].lives === 6 && E.SCALE[2].cap === 9, "3p scale");
ok(E.SCALE[3].boss === 165 && E.SCALE[3].lives === 7 && E.SCALE[3].cap === 10, "4p scale");
E.SCALE.forEach(function (row) { ok(row.cap >= row.lives + 3, "cap stays above start for " + row.n); });

function roster(n) {
  const S = E.create(3);
  let i;
  for (i = 0; i < n; i++) E.addPlayer(S, "p" + i);
  E.lockScale(S);
  return S;
}
ok(roster(1).lives === 4 && roster(1).maxLives === 7, "lock 1p lives");
ok(roster(4).lives === 7 && roster(4).maxLives === 10, "lock 4p lives");

const boss = roster(4);
boss.cam = boss.bossX - 1;
boss.players[0].x = boss.bossX + 800;
boss.testTough = true;
E.step(boss, {}, 1 / 60);
ok(boss.boss && boss.boss.hp === 165 && boss.boss.max === 165, "4p boss hp");

const turret = roster(4);
turret.players[0].x = 2500;
turret.cam = 2400;
turret.testTough = true;
E.step(turret, {}, 1 / 60);
let thp = 0;
turret.enemies.forEach(function (e) { if (e.kind === "turret") thp = e.hp; });
ok(thp === E.SCALE[3].turret, "4p turret hp " + thp);

const gun = roster(1);
const p = gun.players[0];
E.applyPick(gun, p, "spread");
ok(p.weapon === "spread" && p.lv === 1, "spread starts at 1");
E.applyPick(gun, p, "spread");
E.applyPick(gun, p, "spread");
ok(p.lv === 3, "spread caps at 3");
E.applyPick(gun, p, "spread");
ok(p.lv === 3, "spread stays at 3");
p.cool = 0;
E.step(gun, { p0: { x: 1, y: 0, j: 0, f: 1, jd: 0 } }, 1 / 60);
ok(gun.bullets.length === 9, "lv3 spread fires 9 pellets (" + gun.bullets.length + ")");
E.applyPick(gun, p, "laser");
ok(p.weapon === "laser" && p.lv === 1, "new gun resets to 1");
E.applyPick(gun, p, "laser");
E.applyPick(gun, p, "laser");
E.dropLevel(p);
ok(p.weapon === "laser" && p.lv === 2, "a down drops one level");
E.dropLevel(p);
E.dropLevel(p);
ok(p.weapon === "rifle" && p.lv === 1, "level 1 special drops to the rifle");

const pike = roster(1);
pike.players[0].who = "pike";
const ash = roster(1);
ash.players[0].who = "ash";
ok(E.jumpV(pike.players[0]) < E.jumpV(ash.players[0]), "pike jumps higher");
ok(E.jumpV({ who: "" }) === -760, "base jump stays the reach-test jump");
ok(E.gapFor({ weapon: "rifle", lv: 1, who: "bolt" }) < E.gapFor({ weapon: "rifle", lv: 1, who: "ash" }), "bolt shoots faster");

const awards = E.awardsFor([
  { name: "Sam", slot: 0, who: "ash", stat: { kills: 1, revives: 3, downs: 0, left: 0, secrets: 0, boss: 10, picks: 0, frees: 0 } },
  { name: "Jo", slot: 1, who: "nova", stat: { kills: 5, revives: 0, downs: 1, left: 2, secrets: 2, boss: 40, picks: 0, frees: 1 } }
]);
ok(!awards.solo, "two players are not a solo card");
const titles = awards.awards.map(function (a) { return a.title + ":" + a.name; });
ok(titles.indexOf("Rescuer:Sam") >= 0, "rescuer is the one who revived");
ok(titles.indexOf("Boss Breaker:Jo") >= 0, "boss breaker is the bigger hitter");
ok(titles.indexOf("Treasure Hunter:Jo") >= 0, "treasure hunter found secrets");
ok(titles.indexOf("Liberator:Jo") >= 0, "liberator freed a buddy");
const lone = E.awardsFor([
  { name: "Sam", slot: 0, who: "ash", stat: { kills: 1, revives: 2, downs: 0, left: 0, secrets: 0, boss: 0, picks: 0, frees: 0 } },
  { name: "Jo", slot: 1, who: "nova", stat: { kills: 6, revives: 0, downs: 0, left: 0, secrets: 0, boss: 0, picks: 0, frees: 0 } }
]);
ok(lone.awards.map(function (a) { return a.title + ":" + a.name; }).indexOf("Lone Wolf:Jo") >= 0, "lone wolf killed without reviving");
const solo = E.awardsFor([{ name: "Sam", slot: 0, who: "ash", stat: { kills: 4, revives: 0, secrets: 1, boss: 12, frees: 0, left: 0, downs: 0, picks: 0 } }]);
ok(solo.solo && solo.summary.indexOf("4 dropped") >= 0, "solo summary counts kills");

const cage = roster(1);
cage.players[0].x = 7380;
cage.players[0].y = 100;
const before = cage.lives;
let freed = false;
cage.picks.forEach(function (pk) {
  if (pk.kind === "cage" && Math.abs(pk.x - 7380) < 30) {
    pk.taken = true;
    E.freeBuddy(cage, cage.players[0]);
    freed = true;
  }
});
ok(freed && cage.lives === before + 1 && cage.players[0].stat.frees === 1, "freeing a buddy adds a life");

const weak = roster(1);
const arena = weak.bossX || 0;
weak.boss = { x: arena + 640, y: 190, w: 230, h: 250, hp: 80, max: 80, t: 0, cool: 9, phase: 2, flash: 0, dead: false, step: 0, beam: 0, beamY: 0, intro: 0, slam: 0, weak: 2, hurtT: 0 };
weak.bossLock = true;
weak.cam = arena;
const dishX = weak.boss.x + weak.boss.w * 0.5;
const dishY = weak.boss.y + 40;
weak.bullets.push({ x: dishX, y: dishY, vx: 0, vy: 0, dmg: 1, pierce: false, life: 2, owner: 0, kind: "b" });
const hp0 = weak.boss.hp;
E.step(weak, {}, 1 / 60);
ok(weak.boss.hp <= hp0 - 2, "weak core hits for double (" + weak.boss.hp + ")");

const zoom = roster(2);
zoom.players[0].x = 100;
zoom.players[1].x = 900;
zoom.players[0].down = false;
zoom.players[1].down = false;
zoom.testTough = true;
let i;
for (i = 0; i < 90; i++) E.step(zoom, {}, 1 / 60);
ok(zoom.zoom > 1.05 && zoom.zoom <= 1.22, "spread players zoom out (" + zoom.zoom.toFixed(2) + ")");

console.log(failed ? failed + " failed" : "all award checks passed");
process.exit(failed ? 1 : 0);
