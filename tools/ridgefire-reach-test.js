/* Reachability for Ridgefire. A pickup or prize block the player cannot
   touch with a full running jump, a fall, or a step from ground, bricks,
   platforms, or pipe tops fails this check. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(root, "companions/ridgefire/engine.js"), "utf8"), { window: window });
const E = window.RidgeEngine;
const DT = 1 / 60;
const PH = E.PH;
const PW = E.PW;

function surfaces(zone) {
  const out = [];
  zone.grounds.forEach(function (g, i) {
    out.push({ id: "g" + i, x0: g[0], x1: g[0] + g[1], top: g[2] });
  });
  zone.plats.forEach(function (p, i) {
    out.push({ id: "p" + i, x0: p[0], x1: p[0] + p[2], top: p[1] });
  });
  (zone.blocks || []).forEach(function (b, i) {
    out.push({ id: "b" + i, x0: b[0], x1: b[0] + 32, top: b[1] });
  });
  (zone.pipes || []).forEach(function (pp, i) {
    if (pp.dir !== "down") return;
    out.push({ id: "pipe" + i, x0: pp.x, x1: pp.x + 56, top: pp.y });
  });
  return out;
}

function onSurface(feet, x, list) {
  let best = null;
  list.forEach(function (s) {
    if (Math.abs(feet - s.top) > 3) return;
    if (x + PW > s.x0 + 4 && x < s.x1 - 4) {
      if (!best || s.top < best.top) best = s;
    }
  });
  return best;
}

function probe(zoneName, standX, standTop, dir, jump) {
  const S = E.create(1);
  E.addPlayer(S, "p1");
  if (zoneName !== "main") E.enterZone(S, zoneName, standX, standTop - PH);
  const p = S.players[0];
  let i;
  for (i = 0; i < 400; i++) S.spawned[i] = 1;
  S.testTough = true;
  S.enemies = [];
  p.x = standX;
  p.y = standTop - PH;
  p.vx = 0;
  p.vy = 0;
  p.onGround = true;
  p.down = false;
  p.inv = 9;
  p.crouch = false;
  p.lastJd = 0;
  S.cam = Math.max(0, standX - 400);
  S.bossLock = true;
  const hits = [];
  let airborne = false;
  for (i = 0; i < 80; i++) {
    const input = {};
    input.p1 = { x: dir, y: 0, j: jump ? 1 : 0, f: 0, jd: jump ? 1 : 0 };
    E.step(S, input, DT);
    if (!p.onGround) airborne = true;
    if (airborne && p.onGround && i > 2) {
      hits.push({ x: p.x, top: Math.round(p.y + PH) });
      break;
    }
    if (p.y > 700) break;
  }
  return hits;
}

function reachableTops(zoneName, zone) {
  const surfs = surfaces(zone);
  const seen = {};
  const queue = [];
  function add(x, top) {
    const s = onSurface(top, x, surfs);
    if (!s) return;
    const key = s.id + ":" + Math.round(x / 24);
    if (seen[key]) return;
    seen[key] = 1;
    seen[s.id] = 1;
    queue.push({ x: x, top: s.top });
  }
  const start = zoneName === "main" ? 140 : 100;
  const g = zone.grounds[0];
  add(start, g[2]);
  let guard = 0;
  while (queue.length && guard < 4000) {
    guard++;
    const spot = queue.shift();
    const dirs = [-1, 0, 1];
    let d;
    for (d = 0; d < dirs.length; d++) {
      const landed = probe(zoneName, spot.x, spot.top, dirs[d], true).concat(probe(zoneName, spot.x, spot.top, dirs[d], false));
      let h;
      for (h = 0; h < landed.length; h++) add(landed[h].x, landed[h].top);
    }
  }
  return { seen: seen, surfs: surfs };
}

function playerHits(px, feet, ax, ay, aw, ah) {
  const top = feet - PH;
  return px < ax + aw && px + PW > ax && top < ay + ah && top + PH > ay;
}

function arcTouches(zoneName, standX, standTop, dir, jump, box) {
  const S = E.create(2);
  E.addPlayer(S, "p1");
  if (zoneName !== "main") E.enterZone(S, zoneName, standX, standTop - PH);
  const p = S.players[0];
  let i;
  for (i = 0; i < 400; i++) S.spawned[i] = 1;
  S.testTough = true;
  S.enemies = [];
  p.x = standX;
  p.y = standTop - PH;
  p.vx = 0;
  p.vy = 0;
  p.onGround = true;
  p.down = false;
  p.inv = 9;
  p.lastJd = 0;
  S.cam = Math.max(0, standX - 400);
  S.bossLock = true;
  for (i = 0; i < 75; i++) {
    const input = {};
    input.p1 = { x: dir, y: 0, j: jump ? 1 : 0, f: 0, jd: jump ? 1 : 0 };
    if (playerHits(p.x, p.y + PH, box.x, box.y, box.w, box.h)) return true;
    E.step(S, input, DT);
  }
  return playerHits(p.x, p.y + PH, box.x, box.y, box.w, box.h);
}

function spotsFor(reach, surfs) {
  const spots = [];
  surfs.forEach(function (s) {
    if (!reach.seen[s.id]) return;
    const left = s.x0 + 2;
    const right = s.x1 - PW - 2;
    if (right < left) {
      spots.push({ x: s.x0, top: s.top });
      return;
    }
    let x;
    for (x = left; x <= right; x += 36) spots.push({ x: x, top: s.top });
    spots.push({ x: right, top: s.top });
  });
  return spots;
}

function canTouch(zoneName, spots, box) {
  let i, d;
  for (i = 0; i < spots.length; i++) {
    for (d = -1; d <= 1; d++) {
      if (arcTouches(zoneName, spots[i].x, spots[i].top, d, true, box)) return true;
      if (arcTouches(zoneName, spots[i].x, spots[i].top, d, false, box)) return true;
    }
  }
  return false;
}

function audit(zoneName, zone) {
  const reach = reachableTops(zoneName, zone);
  const spots = spotsFor(reach, reach.surfs);
  const bad = [];
  (zone.picks || []).forEach(function (pk) {
    const box = { x: pk[0] - 18, y: pk[1] - 18, w: 36, h: 36, label: "pick " + pk[2] + " @ " + pk[0] + "," + pk[1] };
    if (!canTouch(zoneName, spots, box)) bad.push(zoneName + " " + box.label);
  });
  (zone.blocks || []).forEach(function (b) {
    if (!b[3]) return;
    const box = { x: b[0] + 4, y: b[1] - 36, w: 24, h: 28, label: "block " + b[3] + " @ " + b[0] + "," + b[1] };
    if (!canTouch(zoneName, spots, box)) bad.push(zoneName + " " + box.label);
  });
  reach.surfs.forEach(function (s) {
    if (s.id.charAt(0) === "p" && !reach.seen[s.id]) bad.push(zoneName + " platform " + s.id + " y=" + s.top + " x=" + s.x0);
  });
  return bad;
}

const zones = E.ZONES;
const names = Object.keys(zones);
let failed = [];
names.forEach(function (name) {
  const bad = audit(name, zones[name]);
  failed = failed.concat(bad);
  if (!bad.length) console.log("ok   " + name);
  else bad.forEach(function (line) { console.log("FAIL " + line); });
});
if (failed.length) {
  console.log(failed.length + " unreachable");
  process.exit(1);
}
console.log("all reachable");
