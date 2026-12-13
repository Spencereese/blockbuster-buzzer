/* Ridgefire: game simulation. The TV runs it (authoritative). ES5 only.
   World units: the view is 960 x 540. y grows downward.
   Players: run, jump, aim in 8 directions, fire. Hold down on the ground to
   lay flat. Shared lives. A hit knocks a player down; a teammate standing
   close revives them. If everyone is down, one shared life is spent and
   everyone gets back up on solid ground at the last safe spot. */
(function (root) {
  "use strict";

  var VIEW_W = 960, VIEW_H = 540;
  var GRAVITY = 1900;
  var RUN = 250;
  var JUMP_V = -760;
  var MAX_FALL = 1100;
  var PW = 30, PH = 54;          /* player box */
  var PRONE_H = 18;              /* lay flat: about a third of standing height */
  var CROUCH_H = PRONE_H;
  var FIRE_GAP = { rifle: 0.17, spread: 0.3, laser: 0.11 };
  var BULLET_SPEED = 780;
  var START_LIVES = 5;
  var REVIVE_RANGE = 64;
  var REVIVE_TIME = 1.6;
  var COLORS = ["#ff6a3d", "#36c5f0", "#9be15d", "#ffd23f"];

  /* ---------- level: coastal radar ridge at night ---------- */
  /* grounds: [x, width, top]. plats: [x, y, w] one-way platforms.
     spawns: enemies. picks: weapon pods. */
  var LEVEL_END = 12460;
  var BOSS_X = 11620;             /* camera locks here for the boss */
  var GROUNDS = [
    [0, 1700, 440],
    [1800, 1300, 440],
    [3220, 900, 400],
    [4240, 1500, 440],
    [5860, 1300, 440],
    [7280, 900, 400],
    [8300, 1500, 440],
    [9920, 3140, 440]
  ];
  var PLATS = [
    [700, 330, 200],
    [1150, 250, 180],
    [2050, 330, 220],
    [2500, 240, 200],
    [3380, 290, 180],
    [3700, 200, 160],
    [4500, 330, 220],
    [5000, 250, 200],
    [5450, 330, 160],
    [6050, 330, 220],
    [6500, 240, 200],
    [7400, 290, 180],
    [7760, 200, 160],
    [8560, 330, 220],
    [9060, 250, 200],
    [9510, 330, 160],
    [10160, 320, 220],
    [10660, 230, 200],
    [11110, 320, 180],
    [11700, 290, 190],
    [11930, 215, 170]
  ];
  var SPAWNS = [
    [900, "grunt", 440], [1300, "runner", 440],
    [2150, "grunt", 440], [2300, "turret", 330], [2700, "drone", 200],
    [3300, "runner", 400], [3550, "grunt", 400], [3760, "turret", 200],
    [4400, "grunt", 440], [4700, "drone", 220], [5100, "turret", 250], [5400, "runner", 440],
    [6150, "grunt", 440], [6300, "turret", 330], [6700, "drone", 200],
    [7360, "runner", 400], [7610, "grunt", 400], [7820, "turret", 200],
    [8460, "grunt", 440], [8760, "drone", 220], [9160, "turret", 250], [9460, "runner", 440],
    [10110, "grunt", 440], [10360, "drone", 180], [10710, "turret", 230], [11060, "runner", 440], [11310, "grunt", 440]
  ];
  var PICKS = [
    [1500, 380, "spread"],
    [3450, 240, "laser"],
    [5200, 200, "spread"],
    [6700, 200, "laser"],
    [9260, 200, "spread"],
    [10760, 180, "laser"]
  ];
  var CHECKPOINTS = [0, 3100, 5740, 9800];

  function groundTopAt(x) {
    var g = groundSegAt(x);
    return g ? g[2] : null;
  }

  function groundSegAt(x) {
    for (var i = 0; i < GROUNDS.length; i++) {
      var g = GROUNDS[i];
      if (x >= g[0] && x <= g[0] + g[1]) return g;
    }
    return null;
  }

  /* Feet on one solid span, inset from both lips so a respawn is not on a pit edge. */
  var SAFE_PAD = 40;
  function standIsSafe(x) {
    if (!(x >= 0)) return false;
    var mid = groundSegAt(x + PW / 2);
    if (!mid) return false;
    var left = x - SAFE_PAD;
    var right = x + PW + SAFE_PAD;
    return left >= mid[0] && right <= mid[0] + mid[1];
  }

  function nearestSafeX(prefer) {
    var x = typeof prefer === "number" ? prefer : 80;
    if (standIsSafe(x)) return x;
    var step = 4, d;
    for (d = step; x - d >= 0; d += step) if (standIsSafe(x - d)) return x - d;
    for (d = step; x + d < LEVEL_END - PW; d += step) if (standIsSafe(x + d)) return x + d;
    return 80;
  }

  function placeSafe(p, prefer) {
    var x = nearestSafeX(prefer);
    var g = groundSegAt(x + PW / 2);
    p.x = x;
    p.y = (g ? g[2] : 440) - PH;
    p.vx = 0;
    p.vy = 0;
    p.onGround = true;
    p.crouch = false;
    p.safeX = x;
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* aim index: 0 E, 1 NE, 2 N, 3 NW, 4 W, 5 SW, 6 S, 7 SE */
  var AIM = [[1, 0], [0.7071, -0.7071], [0, -1], [-0.7071, -0.7071], [-1, 0], [-0.7071, 0.7071], [0, 1], [0.7071, 0.7071]];

  function aimFrom(sx, sy, face) {
    if (!sx && !sy) return face < 0 ? 4 : 0;
    if (sx > 0 && !sy) return 0;
    if (sx > 0 && sy < 0) return 1;
    if (!sx && sy < 0) return 2;
    if (sx < 0 && sy < 0) return 3;
    if (sx < 0 && !sy) return 4;
    if (sx < 0 && sy > 0) return 5;
    if (!sx && sy > 0) return 6;
    return 7;
  }

  function newPlayer(uid, slot) {
    return {
      uid: uid, slot: slot, x: 120 + slot * 50, y: 440 - PH, vx: 0, vy: 0,
      face: 1, aim: 0, onGround: true, crouch: false,
      down: false, gone: false, revive: 0, inv: 2.0,
      weapon: "rifle", cool: 0, run: 0, flash: 0,
      lastJd: 0, score: 0, active: true,
      safeX: 120 + slot * 50, pipeT: 0
    };
  }

  function create(seed) {
    var S = {
      t: 0, cam: 0, stage: "play",
      lives: START_LIVES,
      players: [],
      bullets: [],
      ebullets: [],
      enemies: [],
      picks: PICKS.map(function (p) { return { x: p[0], y: p[1], kind: p[2], taken: false, bob: Math.random() * 6 }; }),
      spawned: {},
      parts: [],
      boss: null, bossLock: false,
      checkpoint: 0,
      pipes: [],
      wipeT: 0,
      events: [],
      result: "",
      rng: seed || 12345
    };
    return S;
  }
  function rand(S) { S.rng = (S.rng * 1103515245 + 12345) & 0x7fffffff; return S.rng / 0x7fffffff; }

  function ev(S, k, x, y, extra) { S.events.push({ k: k, x: x, y: y, e: extra }); }

  function addPlayer(S, uid) {
    var i;
    for (i = 0; i < S.players.length; i++) if (S.players[i].uid === uid) { S.players[i].active = true; return S.players[i]; }
    if (S.players.length >= 4) return null;
    var used = {}, slot = 0;
    for (i = 0; i < S.players.length; i++) used[S.players[i].slot] = 1;
    while (used[slot]) slot++;
    var p = newPlayer(uid, slot);
    p.x = S.cam + 120 + slot * 40;
    if (!standIsSafe(p.x)) placeSafe(p, p.x);
    else {
      var top = groundTopAt(p.x + PW / 2);
      p.y = (top == null ? 440 : top) - PH;
      p.safeX = p.x;
    }
    S.players.push(p);
    return p;
  }
  function removePlayer(S, uid) {
    for (var i = 0; i < S.players.length; i++) if (S.players[i].uid === uid) { S.players.splice(i, 1); return; }
  }

  /* ---------- collisions ---------- */
  function landOn(p, prevBottom, nx, ny, dt) {
    /* one-way platforms: land when falling onto the top */
    var i, pl;
    if (p.vy >= 0) {
      for (i = 0; i < PLATS.length; i++) {
        pl = PLATS[i];
        if (nx + PW > pl[0] + 4 && nx < pl[0] + pl[2] - 4 && prevBottom <= pl[1] + 2 && ny + PH >= pl[1]) return pl[1];
      }
      var g = groundTopAt(nx + PW / 2);
      if (g != null && prevBottom <= g + 2 && ny + PH >= g) return g;
      /* edge: check feet corners so a player doesn't fall when half off */
      var g2 = groundTopAt(nx + 4);
      if (g2 != null && prevBottom <= g2 + 2 && ny + PH >= g2) return g2;
    }
    return null;
  }

  function solidGroundUnder(x) { return groundTopAt(x) != null; }

  /* ---------- enemies ---------- */
  function makeEnemy(kind, x, y) {
    var e = { kind: kind, x: x, y: y, vx: 0, vy: 0, hp: 2, t: 0, cool: 1 + Math.random(), flash: 0, dead: false, face: -1 };
    if (kind === "grunt") { e.w = 34; e.h = 52; e.hp = 2; e.y = y - e.h; }
    if (kind === "runner") { e.w = 36; e.h = 40; e.hp = 1; e.y = y - e.h; }
    if (kind === "turret") { e.w = 48; e.h = 40; e.hp = 5; e.y = y - e.h; }
    if (kind === "drone") { e.w = 46; e.h = 30; e.hp = 3; e.baseY = y; }
    return e;
  }

  function nearestPlayer(S, x) {
    var best = null, bd = 1e9, i, p, d;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (p.down || p.gone || !p.active) continue;
      d = Math.abs(p.x - x);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function shootAt(S, x, y, tx, ty, speed, kind) {
    var dx = tx - x, dy = ty - y, l = Math.sqrt(dx * dx + dy * dy) || 1;
    S.ebullets.push({ x: x, y: y, vx: dx / l * speed, vy: dy / l * speed, kind: kind || "orb", life: 4 });
  }

  function burst(S, x, y, color, n, power) {
    for (var i = 0; i < n; i++) {
      var a = rand(S) * Math.PI * 2, s = (0.3 + rand(S)) * (power || 220);
      S.parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.35 + rand(S) * 0.35, max: 0.7, c: color, r: 3 + rand(S) * 5 });
    }
  }

  function hitPlayer(S, p) {
    if (p.inv > 0 || p.down || p.gone) return;
    if (S.testTough) return; /* test harness only */
    p.down = true;
    p.revive = 0;
    p.vy = -300;
    p.vx = -p.face * 80;
    ev(S, "down", p.x, p.y, p.slot);
    burst(S, p.x + PW / 2, p.y + PH / 2, COLORS[p.slot], 10, 260);
  }

  function overlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  /* Hurt box. Prone is the lower third so a shot at standing height passes over. */
  function hurtBox(p) {
    var ph = p.crouch ? PRONE_H : PH;
    var top = p.y + (PH - ph);
    return { x: p.x + 5, y: top + 4, w: PW - 10, h: ph - 6 };
  }

  /* Down on a pipe mouth enters it. The live ridge has none; a mouth still
     wins over lying flat when one is under the player. */
  function tryPipe(S, p, sy, dt) {
    var pipes = S.pipes, i, pp, box;
    if (!pipes || !pipes.length || sy <= 0 || !p.onGround) {
      p.pipeT = 0;
      return false;
    }
    for (i = 0; i < pipes.length; i++) {
      pp = pipes[i];
      if (!pp || pp.dir !== "down") continue;
      box = { x: pp.x, y: pp.y, w: pp.w || 56, h: pp.h || 64 };
      if (!overlap(p.x + 4, p.y + 8, PW - 8, PH - 8, box.x, box.y, box.w, box.h)) continue;
      p.pipeT = (p.pipeT || 0) + dt;
      p.vx = 0;
      p.crouch = false;
      if (p.pipeT > 0.22) {
        p.pipeT = 0;
        if (typeof pp.tx === "number") {
          p.x = pp.tx;
          var gt = groundTopAt(p.x + PW / 2);
          p.y = gt == null ? (typeof pp.ty === "number" ? pp.ty : p.y) : gt - PH;
          p.vy = 0;
          p.onGround = gt != null;
          if (standIsSafe(p.x)) p.safeX = p.x;
        }
        ev(S, "pipe", p.x, p.y, pp.to || "");
      }
      return true;
    }
    p.pipeT = 0;
    return false;
  }

  function parkDowned(p) {
    var back = p.safeX != null ? p.safeX : p.x;
    placeSafe(p, back);
    p.down = true;
    p.onGround = true;
  }

  /* ---------- boss: the ridge radar walker ---------- */
  function makeBoss() {
    return { x: BOSS_X + 700, y: 440 - 250, w: 230, h: 250, hp: 48, max: 48, t: 0, cool: 2, phase: 1, flash: 0, dead: false, step: 0, beam: 0, beamY: 0, intro: 2.2 };
  }

  /* ---------- step ---------- */
  function step(S, inputs, dt) {
    if (S.stage !== "play") return;
    if (dt > 0.05) dt = 0.05;
    S.t += dt;
    var i, j, p, e, b;

    /* players */
    var standing = 0, anyActive = 0;
    for (i = 0; i < S.players.length; i++) {
      p = S.players[i];
      if (!p.active) continue;
      anyActive++;
      var inp = inputs[p.uid] || { x: 0, y: 0, j: 0, jd: 0 };
      if (p.inv > 0) p.inv -= dt;
      if (p.flash > 0) p.flash -= dt;
      if (p.cool > 0) p.cool -= dt;

      if (p.down) {
        /* knocked down: falls and lies there */
        p.vy += GRAVITY * dt;
        var pb = p.y + PH;
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        p.vx *= 0.9;
        var lt = landOn(p, pb, p.x, p.y, dt);
        if (lt != null) { p.y = lt - PH; p.vy = 0; }
        if (p.y > VIEW_H + 80) parkDowned(p);
        /* revive by a standing teammate nearby */
        var helper = false;
        for (j = 0; j < S.players.length; j++) {
          var q = S.players[j];
          if (q === p || q.down || !q.active) continue;
          if (Math.abs(q.x - p.x) < REVIVE_RANGE && Math.abs(q.y - p.y) < REVIVE_RANGE + 20) helper = true;
        }
        if (helper) p.revive += dt; else p.revive = Math.max(0, p.revive - dt * 0.5);
        if (p.revive >= REVIVE_TIME) {
          p.down = false; p.revive = 0; p.inv = 2.5;
          ev(S, "revive", p.x, p.y, p.slot);
        }
        continue;
      }
      standing++;

      var sx = inp.x | 0, sy = inp.y | 0;
      /* A pipe mouth wins over lying flat. */
      if (tryPipe(S, p, sy, dt)) {
        if (sx) p.face = sx;
        p.crouch = false;
        p.vx = 0;
        continue;
      }
      p.crouch = sy > 0 && p.onGround;
      if (sx) p.face = sx;
      if (p.crouch) {
        /* Contra prone: no walking, gun stays low and level. */
        p.aim = p.face < 0 ? 4 : 0;
        p.vx = 0;
      } else {
        p.aim = aimFrom(sx, sy, p.face);
        p.vx = sx * RUN;
      }
      if (sx && p.onGround && !p.crouch) p.run += dt * 12; else if (!sx) p.run = 0;

      /* jump: on a new jump-down edge while grounded */
      var jd = inp.jd || 0;
      if (jd !== p.lastJd) {
        if (jd > p.lastJd && p.onGround) {
          p.vy = JUMP_V;
          p.onGround = false;
          ev(S, "jump", p.x, p.y + PH, p.slot);
        }
        p.lastJd = jd;
      }
      /* variable jump: releasing jump early cuts the rise */
      if (!inp.j && p.vy < -260) p.vy = -260;

      p.vy += GRAVITY * dt;
      if (p.vy > MAX_FALL) p.vy = MAX_FALL;
      var prevBottom = p.y + PH;
      p.x += p.vx * dt;
      /* keep inside camera and level */
      var leftWall = S.cam + 6, rightWall = S.bossLock ? BOSS_X + VIEW_W - PW - 6 : LEVEL_END - PW;
      /* the boss blocks the way: nobody walks through or behind it */
      if (S.bossLock && S.boss && !S.boss.dead) rightWall = Math.min(rightWall, S.boss.x - PW + 4);
      var unclamped = p.x;
      p.x = clamp(p.x, leftWall, rightWall);
      /* The camera wall must not shove a player off a lip into a pit. */
      if (p.x > unclamped && !standIsSafe(p.x) && (standIsSafe(unclamped) || p.inv > 0)) p.x = unclamped;
      p.y += p.vy * dt;
      var top = landOn(p, prevBottom, p.x, p.y, dt);
      if (top != null) { p.y = top - PH; p.vy = 0; p.onGround = true; }
      else if (p.vy !== 0) p.onGround = false;
      else {
        /* walked off an edge? */
        var g = groundTopAt(p.x + PW / 2);
        var onPlat = false;
        for (j = 0; j < PLATS.length; j++) {
          var pl = PLATS[j];
          if (p.x + PW > pl[0] + 4 && p.x < pl[0] + pl[2] - 4 && Math.abs(p.y + PH - pl[1]) < 2) onPlat = true;
        }
        if (!onPlat && (g == null || Math.abs(p.y + PH - g) > 2)) p.onGround = false;
      }
      if (p.onGround && standIsSafe(p.x)) p.safeX = p.x;
      /* fell in a pit. Respawn grace puts you back on solid ground instead of spending another life. */
      if (p.y > VIEW_H + 60) {
        var back = p.safeX != null ? p.safeX : (CHECKPOINTS[S.checkpoint] || 0);
        if (p.inv > 0) {
          placeSafe(p, back);
          p.down = false;
          continue;
        }
        placeSafe(p, back);
        p.down = true;
        p.revive = 0;
        ev(S, "down", p.x, p.y, p.slot);
        continue;
      }

      /* fire */
      if (inp.f && p.cool <= 0) {
        fire(S, p);
        p.cool = FIRE_GAP[p.weapon] || 0.17;
      }
    }

    /* all down: spend a shared life */
    if (anyActive && standing === 0) {
      S.wipeT += dt;
      if (S.wipeT > 1.6) {
        S.wipeT = 0;
        S.lives--;
        if (S.lives <= 0) {
          S.lives = 0;
          S.stage = "over"; S.result = "lose";
          ev(S, "lose", 0, 0);
        } else {
          var cx = CHECKPOINTS[S.checkpoint] || 0;
          var anchor = nearestSafeX(S.bossLock ? BOSS_X + 120 : cx);
          var taken = [];
          var minX = 1e9;
          for (i = 0; i < S.players.length; i++) {
            p = S.players[i];
            if (!p.active) continue;
            var prefer = (p.safeX != null && standIsSafe(p.safeX)) ? p.safeX : anchor;
            var sxn = nearestSafeX(prefer);
            var nudge = 0, k;
            while (nudge < 6) {
              var clash = false;
              for (k = 0; k < taken.length; k++) if (Math.abs(taken[k] - sxn) < 28) clash = true;
              if (!clash) break;
              var alt = nearestSafeX(sxn + 40);
              if (!standIsSafe(alt) || alt <= sxn) break;
              sxn = alt;
              nudge++;
            }
            taken.push(sxn);
            placeSafe(p, sxn);
            p.down = false;
            p.revive = 0;
            p.inv = 2;
            p.crouch = false;
            if (p.weapon !== "rifle") p.weapon = "rifle";
            if (p.x < minX) minX = p.x;
          }
          /* Pull the camera back if it was sitting over the pit we just left. */
          if (!S.bossLock && minX < 1e9) {
            var backCam = Math.max(0, minX - 220);
            if (S.cam > backCam) S.cam = backCam;
          }
          ev(S, "respawn", 0, 0);
        }
      }
    } else S.wipeT = 0;

    /* camera */
    if (!S.bossLock) {
      var lead = -1e9;
      for (i = 0; i < S.players.length; i++) { p = S.players[i]; if (p.active && !p.down && p.x > lead) lead = p.x; }
      if (lead < -1e8) for (i = 0; i < S.players.length; i++) { p = S.players[i]; if (p.active && p.x > lead) lead = p.x; }
      if (lead > -1e8) {
        var want = lead - VIEW_W * 0.38;
        if (want > S.cam) S.cam += Math.min(want - S.cam, 420 * dt);
      }
      S.cam = clamp(S.cam, 0, BOSS_X);
      if (S.cam >= BOSS_X - 1) {
        S.bossLock = true;
        S.cam = BOSS_X;
        S.boss = makeBoss();
        ev(S, "boss", 0, 0);
      }
      for (i = 0; i < CHECKPOINTS.length; i++) if (S.cam >= CHECKPOINTS[i] && i > S.checkpoint) S.checkpoint = i;
    }

    /* spawn enemies as the camera reaches them */
    for (i = 0; i < SPAWNS.length; i++) {
      if (S.spawned[i]) continue;
      var sp = SPAWNS[i];
      if (sp[0] < S.cam + VIEW_W + 80 && sp[0] > S.cam - 100) {
        S.spawned[i] = 1;
        S.enemies.push(makeEnemy(sp[1], sp[0], sp[2]));
      }
    }

    /* enemies */
    for (i = S.enemies.length - 1; i >= 0; i--) {
      e = S.enemies[i];
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      var tgt = nearestPlayer(S, e.x);
      if (e.kind === "grunt" || e.kind === "runner") {
        var spd = e.kind === "runner" ? 170 : 70;
        if (tgt) e.face = tgt.x < e.x ? -1 : 1;
        var nx = e.x + e.face * spd * dt;
        if (groundTopAt(nx + e.w / 2) != null) e.x = nx;
        var gy = groundTopAt(e.x + e.w / 2);
        if (gy != null) e.y = gy - e.h;
        e.cool -= dt;
        if (e.kind === "grunt" && tgt && e.cool <= 0 && Math.abs(tgt.x - e.x) < 700) {
          e.cool = 2.2 + rand(S) * 1.2;
          shootAt(S, e.x + e.w / 2 + e.face * 20, e.y + 18, tgt.x + PW / 2, tgt.y + 22, 330);
        }
      } else if (e.kind === "turret") {
        e.cool -= dt;
        if (tgt && e.cool <= 0) {
          e.cool = 2.4 + rand(S);
          shootAt(S, e.x + e.w / 2, e.y + 10, tgt.x + PW / 2, tgt.y + 20, 300);
        }
      } else if (e.kind === "drone") {
        e.x -= 60 * dt;
        e.y = e.baseY + Math.sin(e.t * 2.2) * 26;
        e.cool -= dt;
        if (tgt && e.cool <= 0 && Math.abs(tgt.x - e.x) < 500) {
          e.cool = 2.6 + rand(S);
          S.ebullets.push({ x: e.x + e.w / 2, y: e.y + e.h, vx: 0, vy: 260, kind: "bomb", life: 4 });
        }
      }
      if (e.x < S.cam - 200) { S.enemies.splice(i, 1); continue; }
      /* touch a player */
      for (j = 0; j < S.players.length; j++) {
        p = S.players[j];
        if (!p.active) continue;
        var hb = hurtBox(p);
        if (overlap(hb.x, hb.y, hb.w, hb.h, e.x, e.y, e.w, e.h)) hitPlayer(S, p);
      }
    }

    /* boss */
    if (S.boss && !S.boss.dead) stepBoss(S, dt);

    /* player bullets */
    for (i = S.bullets.length - 1; i >= 0; i--) {
      b = S.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      var gone = b.life <= 0 || b.x < S.cam - 40 || b.x > S.cam + VIEW_W + 40 || b.y < -40 || b.y > VIEW_H + 40;
      if (!gone) {
        var gt2 = groundTopAt(b.x);
        if (gt2 != null && b.y > gt2 && b.vy > 0) gone = true;
      }
      for (j = 0; !gone && j < S.enemies.length; j++) {
        e = S.enemies[j];
        if (b.hit && b.hit[j]) continue;
        if (overlap(b.x - 4, b.y - 4, 8, 8, e.x, e.y, e.w, e.h)) {
          e.hp -= b.dmg; e.flash = 0.08;
          burst(S, b.x, b.y, "#fff1b0", 3, 120);
          if (e.hp <= 0) {
            burst(S, e.x + e.w / 2, e.y + e.h / 2, "#ffb347", 14, 300);
            ev(S, "boom", e.x, e.y);
            if (S.players[b.owner]) S.players[b.owner].score += 100;
            S.enemies.splice(j, 1);
          }
          if (!b.pierce) gone = true;
        }
      }
      var bo = S.boss;
      if (!gone && bo && !bo.dead && bo.intro <= 0) {
        /* weak point: the radar dish core */
        var cx2 = bo.x + bo.w * 0.5, cy2 = bo.y + 40;
        if (overlap(b.x - 4, b.y - 4, 8, 8, cx2 - 62, cy2 - 80, 124, 160)) {
          /* the core only takes one hit every 0.2 s, so a full squad can't melt it */
          if (!(bo.hurtT > 0)) { bo.hp -= b.dmg; bo.hurtT = 0.2; }
          bo.flash = 0.08;
          burst(S, b.x, b.y, "#9ff3ff", 3, 120);
          if (bo.hp <= 0) {
            bo.dead = true;
            for (var k = 0; k < 6; k++) burst(S, bo.x + rand(S) * bo.w, bo.y + rand(S) * bo.h, k % 2 ? "#ffb347" : "#fff1b0", 16, 380);
            ev(S, "bossdead", 0, 0);
            S.winT = 3.2;
          }
          if (!b.pierce) gone = true;
        } else if (overlap(b.x - 4, b.y - 4, 8, 8, bo.x, bo.y + 120, bo.w, bo.h - 120)) {
          burst(S, b.x, b.y, "#8899bb", 2, 80);
          if (!b.pierce) gone = true;
        }
      }
      if (gone) S.bullets.splice(i, 1);
    }
    if (S.boss && S.boss.dead) {
      S.winT -= dt;
      if (rand(S) < dt * 8) burst(S, S.boss.x + rand(S) * S.boss.w, S.boss.y + rand(S) * S.boss.h, "#ffb347", 8, 300);
      if (S.winT <= 0 && S.stage === "play") { S.stage = "over"; S.result = "win"; ev(S, "win", 0, 0); }
    }

    /* enemy bullets */
    for (i = S.ebullets.length - 1; i >= 0; i--) {
      b = S.ebullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      var eg = groundTopAt(b.x);
      var kill = b.life <= 0 || b.x < S.cam - 40 || b.x > S.cam + VIEW_W + 40 || b.y > VIEW_H + 20 || (eg != null && b.y > eg && b.vy > 0);
      for (j = 0; !kill && j < S.players.length; j++) {
        p = S.players[j];
        if (!p.active || p.down) continue;
        var hb2 = hurtBox(p);
        if (overlap(b.x - 6, b.y - 6, 12, 12, hb2.x, hb2.y, hb2.w, hb2.h)) { hitPlayer(S, p); kill = true; }
      }
      if (kill) S.ebullets.splice(i, 1);
    }

    /* pickups */
    for (i = 0; i < S.picks.length; i++) {
      var pk = S.picks[i];
      if (pk.taken) continue;
      pk.bob += dt * 3;
      for (j = 0; j < S.players.length; j++) {
        p = S.players[j];
        if (!p.active || p.down) continue;
        if (overlap(p.x, p.y, PW, PH, pk.x - 18, pk.y - 18, 36, 36)) {
          pk.taken = true;
          p.weapon = pk.kind;
          ev(S, "pick", pk.x, pk.y, pk.kind);
          burst(S, pk.x, pk.y, "#ffe58a", 8, 200);
        }
      }
    }

    /* particles */
    for (i = S.parts.length - 1; i >= 0; i--) {
      var pt = S.parts[i];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += 500 * dt;
      if (pt.life <= 0) S.parts.splice(i, 1);
    }
  }

  function fire(S, p) {
    var a = AIM[p.aim];
    var ph = p.crouch ? PRONE_H : PH;
    var ox = p.x + PW / 2 + a[0] * 30;
    var oy = p.y + (PH - ph) + 20 + a[1] * 26;
    if (p.crouch) {
      a = p.face < 0 ? AIM[4] : AIM[0];
      ox = p.x + PW / 2 + a[0] * 34;
      oy = p.y + PH - 8;
    }
    var idx = S.players.indexOf(p);
    function shot(dx, dy, dmg, pierce, kind) {
      S.bullets.push({ x: ox, y: oy, vx: dx * BULLET_SPEED, vy: dy * BULLET_SPEED, dmg: dmg, pierce: pierce, life: 1.4, owner: idx, kind: kind || "b" });
    }
    if (p.weapon === "spread") {
      var base = Math.atan2(a[1], a[0]);
      for (var s = -2; s <= 2; s++) shot(Math.cos(base + s * 0.2), Math.sin(base + s * 0.2), 1, false, "s");
    } else if (p.weapon === "laser") {
      shot(a[0], a[1], 1, true, "l");
    } else shot(a[0], a[1], 1, false, "b");
    ev(S, "shot", ox, oy, p.weapon);
  }

  function stepBoss(S, dt) {
    var bo = S.boss;
    bo.t += dt;
    if (bo.flash > 0) bo.flash -= dt;
    if (bo.hurtT > 0) bo.hurtT -= dt;
    if (bo.intro > 0) {
      bo.intro -= dt;
      /* walk in from the right edge of the arena */
      bo.x = BOSS_X + VIEW_W - 40 - bo.w + (bo.intro / 2.2) * 200;
      return;
    }
    bo.phase = bo.hp < bo.max * 0.45 ? 2 : 1;
    /* walk back and forth in the right half */
    bo.step += dt;
    var target = BOSS_X + 640 + Math.sin(bo.step * 0.5) * 60;
    bo.x += (target - bo.x) * Math.min(1, dt * 1.5);
    bo.cool -= dt;
    var tgt = nearestPlayer(S, bo.x);
    if (bo.beam > 0) {
      bo.beam -= dt;
    }
    if (tgt && bo.cool <= 0) {
      var roll = rand(S);
      if (bo.phase === 2 && roll < 0.35) {
        /* sweeping beam from the dish */
        bo.beam = 1.4;
        /* beam at standing-chest height over the ground: lay flat under it */
        var bg = groundTopAt(tgt.x + PW / 2);
        bo.beamY = (bg == null ? 440 : bg) - 46;
        bo.cool = 4.0;
        ev(S, "beam", 0, 0);
      } else if (roll < 0.7) {
        /* aimed shot, plus one high shot in phase 2 */
        for (var s = 0; s <= (bo.phase === 2 ? 1 : 0); s++) {
          var ang = Math.atan2(tgt.y + 20 - (bo.y + 150), tgt.x - bo.x) - s * 0.35;
          S.ebullets.push({ x: bo.x + 30, y: bo.y + 150, vx: Math.cos(ang) * 250, vy: Math.sin(ang) * 250, kind: "orb", life: 4 });
        }
        bo.cool = bo.phase === 2 ? 2.4 : 3.0;
      } else {
        /* lob a shell */
        S.ebullets.push({ x: bo.x + 60, y: bo.y + 60, vx: -260, vy: -420, kind: "shell", life: 5, grav: 520 });
        bo.cool = 3.2;
      }
    }
    /* shell gravity */
    var i, b;
    for (i = 0; i < S.ebullets.length; i++) { b = S.ebullets[i]; if (b.grav) b.vy += b.grav * dt; }
    /* beam hits players: the beam box vs the player's current box (prone is flat) */
    if (bo.beam > 0 && bo.beam < 1.0) {
      for (i = 0; i < S.players.length; i++) {
        var p = S.players[i];
        if (!p.active || p.down) continue;
        var hb3 = hurtBox(p);
        if (p.x < bo.x + 40 && hb3.y < bo.beamY + 6 && hb3.y + hb3.h > bo.beamY - 6) hitPlayer(S, p);
      }
    }
    /* touch boss */
    for (i = 0; i < S.players.length; i++) {
      var q = S.players[i];
      if (!q.active) continue;
      var hq = hurtBox(q);
      if (overlap(hq.x, hq.y, hq.w, hq.h, bo.x + 20, bo.y + 80, bo.w - 20, bo.h - 80)) hitPlayer(S, q);
    }
  }

  root.RidgeEngine = {
    VIEW_W: VIEW_W, VIEW_H: VIEW_H, COLORS: COLORS, PH: PH, PW: PW, CROUCH_H: CROUCH_H,
    LEVEL_END: LEVEL_END, BOSS_X: BOSS_X, GROUNDS: GROUNDS, PLATS: PLATS,
    create: create, step: step, addPlayer: addPlayer, removePlayer: removePlayer,
    groundTopAt: groundTopAt, aimFrom: aimFrom, AIM: AIM, START_LIVES: START_LIVES
  };
})(window);
