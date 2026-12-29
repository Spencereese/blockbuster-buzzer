/* Ring Out simulation. ES5 on purpose (TV Chromium 65).
   Top-down bumper-sumo: steer, dash, knock rivals out of a shrinking ring.
   The TV owns this state. Phones only send a stick and a dash counter. */
(function (root) {
  "use strict";

  var W = 960;
  var H = 540;
  var CX = 480;
  var CY = 292;
  var PR = 22;
  var START_R = 198;
  var MIN_R = 78;
  var ROUND_SEC = 24;
  var BEST = 3;
  var MAX_ROUNDS = 5;
  var ARENA_IDS = ["stone", "ice", "tiles", "pinball", "lava"];
  var ARENA_NAMES = {
    stone: "Classic Stone Ring",
    ice: "Slippery Ice",
    tiles: "Crumbling Tiles",
    pinball: "Pinball Bumpers",
    lava: "Meteor Lava"
  };
  var POWERS = ["heavy", "turbo", "shock"];

  function clamp(v, a, b) {
    if (v < a) return a;
    if (v > b) return b;
    return v;
  }
  function hypot(x, y) { return Math.sqrt(x * x + y * y); }
  function angTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

  function create() {
    return {
      phase: "lobby",
      phaseT: 0,
      time: 0,
      round: 0,
      winsNeed: BEST,
      maxRounds: MAX_ROUNDS,
      funArenas: true,
      orbsOn: true,
      arena: "stone",
      radius: START_R,
      roundLen: ROUND_SEC,
      shake: 0,
      hitstop: 0,
      slow: 0,
      flash: 0,
      seq: 1,
      winner: "",
      matchWinner: "",
      matchTie: "",
      winFlash: 0,
      lastKo: "",
      players: [],
      orbs: [],
      sparks: [],
      bumps: [],
      tiles: [],
      meteors: [],
      waves: [],
      trail: []
    };
  }

  function makePlayer(row, index, n) {
    var a = -Math.PI / 2 + (index / Math.max(1, n)) * Math.PI * 2;
    var rad = 92;
    return {
      id: row.id,
      name: row.name || "Player",
      color: typeof row.color === "number" ? row.color : index,
      bot: !!row.bot,
      x: CX + Math.cos(a) * rad,
      y: CY + Math.sin(a) * rad,
      vx: 0,
      vy: 0,
      face: a + Math.PI,
      mass: 1,
      dashCd: 0,
      dashMax: row.bot ? 4.15 : 1.35,
      dashT: 0,
      charge: 1,
      power: "",
      powerT: 0,
      alive: true,
      wins: 0,
      kos: 0,
      flash: 0,
      grace: 0,
      lived: 0,
      sx: 0,
      sy: 0,
      wobble: Math.random() * 6.2832,
      shockReady: false,
      trail: []
    };
  }

  function seedArena(state) {
    var i, a, n, ring, col, row;
    state.bumps = [];
    state.tiles = [];
    state.meteors = [];
    state.waves = [];
    state.orbs = [];
    if (state.arena === "pinball") {
      for (i = 0; i < 5; i++) {
        a = -Math.PI / 2 + i * (Math.PI * 2 / 5);
        state.bumps.push({
          x: CX + Math.cos(a) * 78,
          y: CY + Math.sin(a) * 78,
          r: 16,
          glow: 0
        });
      }
    }
    if (state.arena === "tiles") {
      n = 0;
      for (ring = 0; ring < 3; ring++) {
        for (i = 0; i < 10 + ring * 4; i++) {
          a = i / (10 + ring * 4) * Math.PI * 2;
          state.tiles.push({
            x: CX + Math.cos(a) * (70 + ring * 42),
            y: CY + Math.sin(a) * (70 + ring * 42),
            s: 22 - ring * 2,
            drop: 0,
            gone: false,
            shake: 0,
            delay: 4 + ring * 5 + (i % 3)
          });
          n += 1;
        }
      }
      for (row = 0; row < 3; row++) {
        for (col = 0; col < 3; col++) {
          state.tiles.push({
            x: CX - 28 + col * 28,
            y: CY - 28 + row * 28,
            s: 24,
            drop: 0,
            gone: false,
            shake: 0,
            delay: 99
          });
        }
      }
    }
  }

  function start(state, roster, opts) {
    var i, n, row, bots, names;
    opts = opts || {};
    state.players = [];
    n = roster.length;
    for (i = 0; i < n; i++) state.players.push(makePlayer(roster[i], i, n));
    bots = opts.bots ? 1 : 0;
    if (bots && n < 4) {
      names = ["Brick", "Dash", "Nova", "Puck"];
      while (state.players.length < 4 && state.players.length < 8) {
        row = {
          id: "bot-" + state.players.length,
          name: names[state.players.length % names.length],
          color: state.players.length,
          bot: true
        };
        state.players.push(makePlayer(row, state.players.length, 4));
      }
    }
    state.round = 0;
    state.matchWinner = "";
    state.matchTie = "";
    state.winner = "";
    state.winFlash = 0;
    state.roundLen = opts.roundLen || ROUND_SEC;
    state.funArenas = opts.arenas !== false && opts.arenas !== 0;
    state.orbsOn = opts.orbs !== false && opts.orbs !== 0;
    if (opts.best === 5 || opts.rounds === 5) {
      state.winsNeed = 3;
      state.maxRounds = 5;
    } else if (opts.best === 3 || opts.rounds === 3) {
      state.winsNeed = 2;
      state.maxRounds = 3;
    } else {
      state.winsNeed = BEST;
      state.maxRounds = MAX_ROUNDS;
    }
    beginRound(state);
  }

  function beginRound(state) {
    var i, n, p, a;
    state.round += 1;
    state.arena = state.funArenas === false ? "stone" : ARENA_IDS[(state.round - 1) % ARENA_IDS.length];
    state.radius = START_R;
    state.time = 0;
    state.phase = "count";
    state.phaseT = 3.2;
    state.winner = "";
    state.lastKo = "";
    state.sparks = [];
    state.shake = 0;
    state.hitstop = 0;
    state.slow = 0;
    state.flash = 0;
    seedArena(state);
    n = state.players.length;
    for (i = 0; i < n; i++) {
      p = state.players[i];
      a = -Math.PI / 2 + (i / Math.max(1, n)) * Math.PI * 2;
      p.x = CX + Math.cos(a) * 92;
      p.y = CY + Math.sin(a) * 92;
      p.vx = 0;
      p.vy = 0;
      p.face = a + Math.PI;
      p.mass = 1;
      p.dashCd = 0;
      p.dashMax = p.bot ? 4.15 : 1.35;
      p.dashT = 0;
      p.charge = 1;
      p.power = "";
      p.powerT = 0;
      p.alive = true;
      p.flash = 0;
      p.grace = 0;
      p.sx = 0;
      p.sy = 0;
      p.shockReady = false;
      p.trail = [];
    }
  }

  function syncPlayers(state, roster) {
    var i, j, row, found, p;
    if (!state || state.phase === "lobby") return;
    for (i = 0; i < roster.length; i++) {
      row = roster[i];
      found = false;
      for (j = 0; j < state.players.length; j++) {
        if (state.players[j].id === row.id) {
          state.players[j].name = row.name;
          if (typeof row.color === "number") state.players[j].color = row.color;
          found = true;
          break;
        }
      }
      if (!found && state.phase === "count") {
        state.players.push(makePlayer(row, state.players.length, Math.max(roster.length, state.players.length + 1)));
      }
    }
  }

  function orbWord(kind) {
    if (kind === "heavy") return "HEAVY";
    if (kind === "turbo") return "TURBO";
    return "BLAST";
  }

  function liveOrbs(state) {
    var i, n = 0;
    for (i = 0; i < state.orbs.length; i++) if (!state.orbs[i].taken) n += 1;
    return n;
  }

  function spawnOrb(state, opening) {
    var a, rad, kind, x, y, tries, i, p, dx, dy, ok;
    kind = POWERS[Math.floor(Math.random() * POWERS.length)];
    x = CX;
    y = CY + 6;
    if (!opening) {
      for (tries = 0; tries < 8; tries++) {
        a = Math.random() * Math.PI * 2;
        rad = 36 + Math.random() * Math.max(20, state.radius * 0.38);
        x = CX + Math.cos(a) * rad;
        y = CY + Math.sin(a) * rad;
        ok = true;
        for (i = 0; i < state.players.length; i++) {
          p = state.players[i];
          if (!p.alive) continue;
          dx = p.x - x;
          dy = p.y - y;
          if (dx * dx + dy * dy < 80 * 80) ok = false;
        }
        if (ok) break;
      }
    }
    state.orbs.push({
      kind: kind,
      x: x,
      y: y,
      t: 0,
      taken: false
    });
  }

  function burst(state, x, y, n, spd, life, kind) {
    var i, a;
    for (i = 0; i < n; i++) {
      a = Math.random() * Math.PI * 2;
      state.sparks.push({
        x: x,
        y: y,
        vx: Math.cos(a) * spd * (0.4 + Math.random()),
        vy: Math.sin(a) * spd * (0.4 + Math.random()),
        t: life,
        life: life,
        kind: kind || "spark"
      });
    }
  }

  function applyPower(state, p, kind, ev) {
    p.power = kind;
    p.powerT = 8;
    burst(state, p.x, p.y, 34, 280, 0.62, "power");
    state.waves.push({ x: p.x, y: p.y, r: 16, t: 0.55, power: 1 });
    state.sparks.push({
      x: p.x,
      y: p.y - 18,
      vx: 0,
      vy: -36,
      t: 0.7,
      life: 0.7,
      kind: "banner",
      word: orbWord(kind)
    });
    state.shake = Math.max(state.shake, 8);
    if (kind === "heavy") {
      p.mass = 2.35;
      ev.push("power");
    } else if (kind === "turbo") {
      p.dashMax = p.bot ? 2.85 : 0.55;
      ev.push("power");
    } else if (kind === "shock") {
      shockwave(state, p, ev);
    }
  }

  function shockwave(state, p, ev) {
    var i, o, dx, dy, d, f;
    state.waves.push({ x: p.x, y: p.y, r: 12, t: 0.45 });
    for (i = 0; i < state.players.length; i++) {
      o = state.players[i];
      if (!o.alive || o.id === p.id) continue;
      dx = o.x - p.x;
      dy = o.y - p.y;
      d = hypot(dx, dy) || 1;
      if (d < 150) {
        f = (1 - d / 150) * 420 / o.mass;
        if (o.grace > 0) f *= 0.2;
        o.vx += dx / d * f;
        o.vy += dy / d * f;
      }
    }
    burst(state, p.x, p.y, 18, 220, 0.4, "shock");
    state.shake = Math.max(state.shake, 10);
    ev.push("shock");
    p.shockReady = false;
  }

  function tryDash(state, p, ev) {
    var spd, nx, ny;
    if (!p.alive || p.dashCd > 0) return;
    nx = Math.cos(p.face);
    ny = Math.sin(p.face);
    spd = p.power === "turbo" ? 520 : 390;
    p.vx += nx * spd;
    p.vy += ny * spd;
    p.dashT = 0.16;
    p.dashCd = p.dashMax;
    p.charge = 0;
    burst(state, p.x, p.y, 10, 160, 0.32, "dash");
    state.waves.push({ x: p.x, y: p.y, r: 10, t: 0.22, dash: 1, col: p.color });
    ev.push("dash");
    if (p.shockReady || p.power === "shock") shockwave(state, p, ev);
  }

  function collide(state, a, b, ev) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var d = hypot(dx, dy) || 0.001;
    var min = PR * 2;
    var nx, ny, overlap, rvx, rvy, rel, impulse, ma, mb;
    if (d >= min) return;
    nx = dx / d;
    ny = dy / d;
    overlap = min - d;
    ma = a.mass;
    mb = b.mass;
    a.x -= nx * overlap * (mb / (ma + mb));
    a.y -= ny * overlap * (mb / (ma + mb));
    b.x += nx * overlap * (ma / (ma + mb));
    b.y += ny * overlap * (ma / (ma + mb));
    rvx = b.vx - a.vx;
    rvy = b.vy - a.vy;
    rel = rvx * nx + rvy * ny;
    if (rel > 0) return;
    impulse = -(1.55) * rel / (1 / ma + 1 / mb);
    if (a.dashT > 0) impulse *= 1.45 * a.mass;
    if (b.dashT > 0) impulse *= 1.45 * b.mass;
    if (a.power === "heavy") impulse *= 1.35;
    if (b.power === "heavy") impulse *= 1.35;
    a.vx -= nx * impulse / ma * (a.grace > 0 ? 0.2 : 1);
    a.vy -= ny * impulse / ma * (a.grace > 0 ? 0.2 : 1);
    b.vx += nx * impulse / mb * (b.grace > 0 ? 0.2 : 1);
    b.vy += ny * impulse / mb * (b.grace > 0 ? 0.2 : 1);
    a.flash = 0.22;
    b.flash = 0.22;
    burst(state, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(rel) > 180 ? 28 : 16, Math.abs(rel) > 180 ? 320 : 230, 0.38, "hit");
    if (Math.abs(rel) > 140 || a.dashT > 0 || b.dashT > 0) {
      state.hitstop = 0.08;
      state.shake = Math.max(state.shake, 12 + Math.min(16, Math.abs(rel) / 24));
    } else {
      state.shake = Math.max(state.shake, 7 + Math.min(10, Math.abs(rel) / 40));
    }
    ev.push("hit");
  }

  function bumperHit(state, p, bump, ev) {
    var dx = p.x - bump.x;
    var dy = p.y - bump.y;
    var d = hypot(dx, dy) || 0.001;
    var min = PR + bump.r;
    var nx, ny, spd;
    if (d >= min) return;
    nx = dx / d;
    ny = dy / d;
    p.x = bump.x + nx * min;
    p.y = bump.y + ny * min;
    spd = hypot(p.vx, p.vy);
    if (p.grace > 0) {
      p.vx = nx * 70;
      p.vy = ny * 70;
    } else {
      p.vx = nx * Math.max(280, spd * 1.25);
      p.vy = ny * Math.max(280, spd * 1.25);
    }
    bump.glow = 0.28;
    burst(state, bump.x, bump.y, 10, 180, 0.25, "boing");
    state.shake = Math.max(state.shake, 5);
    ev.push("boing");
  }

  function tileUnder(state, p) {
    var i, t, dx, dy;
    if (state.arena !== "tiles") return true;
    for (i = 0; i < state.tiles.length; i++) {
      t = state.tiles[i];
      if (t.gone) continue;
      dx = p.x - t.x;
      dy = p.y - t.y;
      if (dx * dx + dy * dy < (t.s + 8) * (t.s + 8)) return true;
    }
    return hypot(p.x - CX, p.y - CY) < 58;
  }

  function knockOut(state, p, ev) {
    if (!p.alive) return;
    p.alive = false;
    p.vx = 0;
    p.vy = 0;
    state.lastKo = p.name;
    state.slow = 0.7;
    state.flash = 0.5;
    state.hitstop = Math.max(state.hitstop, 0.09);
    state.shake = Math.max(state.shake, 18);
    burst(state, p.x, p.y, 36, 320, 0.78, state.arena === "lava" ? "lava" : (state.arena === "ice" ? "splash" : "ko"));
    burst(state, p.x, p.y, 18, 140, 0.85, "fall");
    state.waves.push({ x: p.x, y: p.y, r: 10, t: 0.62, fall: 1, col: p.color });
    state.waves.push({ x: p.x, y: p.y, r: 18, t: 0.5, fall: 1, col: p.color });
    ev.push(state.arena === "ice" ? "splash" : "ko");
  }

  function living(state) {
    var i, n = 0, last = null;
    for (i = 0; i < state.players.length; i++) {
      if (state.players[i].alive) {
        n += 1;
        last = state.players[i];
      }
    }
    return { n: n, last: last };
  }

  function bestPlayer(state) {
    var i, best = null;
    for (i = 0; i < state.players.length; i++) {
      if (!best || state.players[i].wins > best.wins) best = state.players[i];
    }
    return best;
  }

  function topWins(state) {
    var i, most = 0;
    for (i = 0; i < state.players.length; i++) {
      if ((state.players[i].wins || 0) > most) most = state.players[i].wins || 0;
    }
    return most;
  }

  function leadersOf(state) {
    var i, most = topWins(state), out = [];
    if (!(most > 0)) return out;
    for (i = 0; i < state.players.length; i++) {
      if ((state.players[i].wins || 0) === most) out.push(state.players[i]);
    }
    out.sort(function (a, b) {
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return 0;
    });
    return out;
  }

  function joinAmp(list) {
    var names = [];
    var i;
    for (i = 0; i < list.length; i++) names.push(list[i].name || list[i]);
    if (!names.length) return "";
    if (names.length === 1) return names[0];
    if (names.length === 2) return names[0] + " & " + names[1];
    return names.slice(0, -1).join(", ") + " & " + names[names.length - 1];
  }

  function matchHeadline(state) {
    var leads = leadersOf(state);
    if (leads.length > 1) return "Tie for 1st: " + joinAmp(leads);
    if (leads.length === 1) return leads[0].name + " wins";
    if (state && state.matchWinner) return state.matchWinner + " wins";
    return "Match over";
  }

  function phoneHeadline(state, mineName) {
    var leads = leadersOf(state);
    var i;
    if (leads.length > 1) {
      for (i = 0; i < leads.length; i++) if (mineName && leads[i].name === mineName) return "Tied for 1st!";
      return "Tie for 1st: " + joinAmp(leads);
    }
    if (leads.length === 1 && mineName && leads[0].name === mineName) return "You won!";
    if (leads.length === 1) return leads[0].name + " wins";
    return "Match over";
  }

  function settleMatch(state) {
    var leads = leadersOf(state);
    if (leads.length > 1) {
      state.matchWinner = "";
      state.matchTie = joinAmp(leads);
    } else if (leads.length === 1) {
      state.matchWinner = leads[0].name;
      state.matchTie = "";
    } else {
      state.matchWinner = "";
      state.matchTie = "";
    }
  }

  function leaderOf(state) {
    var i, p, top = -1, n = 0, lead = null;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.wins > top) {
        top = p.wins;
        n = 1;
        lead = p;
      } else if (p.wins === top) n += 1;
    }
    if (!(top > 0) || n !== 1) return null;
    return lead;
  }

  function botInput(state, p) {
    var i, o, best = null, bestD = 1e9, dx, dy, d;
    var edge, ang, tx, ty, mag, jitter, canDash;
    if (!p.alive) return { x: 0, y: 0, dash: false };
    edge = hypot(p.x - CX, p.y - CY);
    jitter = Math.sin(state.time * 1.05 + (p.wobble || 0)) * 0.92;
    if (edge > state.radius - 32) {
      dx = CX - p.x;
      dy = CY - p.y;
    } else {
      for (i = 0; i < state.players.length; i++) {
        o = state.players[i];
        if (!o.alive || o.id === p.id) continue;
        d = hypot(o.x - p.x, o.y - p.y);
        if (d < bestD) { bestD = d; best = o; }
      }
      if (best) {
        dx = best.x - p.x;
        dy = best.y - p.y;
        if (state.time < 4) jitter += bestD < 130 ? 0.45 : 0.2;
      } else {
        dx = CX - p.x;
        dy = CY - p.y;
      }
    }
    mag = hypot(dx, dy) || 1;
    ang = Math.atan2(dy, dx) + jitter;
    tx = Math.cos(ang);
    ty = Math.sin(ang);
    canDash = state.time >= 3.1 && p.grace <= 0 && p.dashCd <= 0;
    return {
      x: tx,
      y: ty,
      dash: canDash && ((best && bestD < 84 && bestD > 62) || edge > state.radius - 20)
    };
  }

  function stepSparks(state, dt) {
    var i, s;
    for (i = state.sparks.length - 1; i >= 0; i--) {
      s = state.sparks[i];
      s.t -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.92;
      s.vy *= 0.92;
      if (s.t <= 0) state.sparks.splice(i, 1);
    }
    for (i = state.waves.length - 1; i >= 0; i--) {
      state.waves[i].t -= dt;
      state.waves[i].r += 280 * dt;
      if (state.waves[i].t <= 0) state.waves.splice(i, 1);
    }
  }

  function stepMeteors(state, dt, ev) {
    var i, m, p, dx, dy, d, kick;
    if (state.arena !== "lava") return;
    if (state.time > 3 && state.meteors.length < 1 && Math.random() < dt * 0.55) {
      state.meteors.push({
        x: CX + (Math.random() - 0.5) * state.radius * 1.4,
        y: CY + (Math.random() - 0.5) * state.radius * 1.4,
        warn: 1.15,
        boom: 0
      });
      ev.push("warn");
    }
    for (i = state.meteors.length - 1; i >= 0; i--) {
      m = state.meteors[i];
      if (m.warn > 0) {
        m.warn -= dt;
        if (m.warn <= 0) {
          m.boom = 0.4;
          state.shake = Math.max(state.shake, 14);
          burst(state, m.x, m.y, 20, 240, 0.45, "meteor");
          ev.push("meteor");
          for (p = 0; p < state.players.length; p++) {
            if (!state.players[p].alive) continue;
            dx = state.players[p].x - m.x;
            dy = state.players[p].y - m.y;
            d = hypot(dx, dy) || 1;
            if (d < 120) {
              kick = (1 - d / 120) * 380 / state.players[p].mass;
              if (state.players[p].grace > 0) kick *= 0.2;
              state.players[p].vx += dx / d * kick;
              state.players[p].vy += dy / d * kick;
            }
          }
        }
      } else {
        m.boom -= dt;
        if (m.boom <= 0) state.meteors.splice(i, 1);
      }
    }
  }

  function stepTiles(state, dt) {
    var i, t;
    if (state.arena !== "tiles") return;
    for (i = 0; i < state.tiles.length; i++) {
      t = state.tiles[i];
      if (t.gone) continue;
      if (state.time > t.delay) {
        t.shake = 1;
        t.drop += dt;
        if (t.drop > 1.1) t.gone = true;
      }
    }
  }

  function endRound(state, winner, ev) {
    var lead, most, tied, i;
    state.phase = "roundover";
    state.phaseT = 3.4;
    state.winner = winner ? winner.name : "";
    state.winFlash = 1;
    if (winner) {
      winner.wins += 1;
      burst(state, winner.x, winner.y, 28, 260, 0.7, "cheer");
    }
    ev.push("round");
    lead = bestPlayer(state);
    most = topWins(state);
    tied = 0;
    for (i = 0; i < state.players.length; i++) if (state.players[i].wins === most) tied += 1;
    if ((lead && lead.wins >= (state.winsNeed || BEST)) || state.round >= (state.maxRounds || MAX_ROUNDS)) {
      if (tied === 1 || state.round >= (state.maxRounds || MAX_ROUNDS)) settleMatch(state);
    }
  }

  function stepFight(state, dt, controls, ev) {
    var i, j, p, inp, ax, ay, fric, acc, dist, live, closest, closeD, d, spd;
    var shrink;
    state.time += dt;
    shrink = clamp(state.time / state.roundLen, 0, 1);
    state.radius = START_R - (START_R - MIN_R) * shrink;
    if (state.arena === "stone" && shrink > 0.45) state.radius -= 4 * (shrink - 0.45);
    fric = state.arena === "ice" ? 0.985 : 0.90;
    acc = state.arena === "ice" ? 520 : 780;

    if (state.orbsOn !== false && state.time > 6 && liveOrbs(state) < 1 && Math.random() < dt * 0.4) spawnOrb(state, false);
    if (state.orbsOn !== false && state.time > 12 && liveOrbs(state) < 2 && Math.random() < dt * 0.22) spawnOrb(state, false);

    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (!p.alive) continue;
      p.lived += dt;
      if (p.grace > 0) p.grace -= dt;
      if (p.bot) inp = botInput(state, p);
      else inp = (controls && controls[p.id]) || { x: 0, y: 0, dash: false };
      ax = clamp(inp.x || 0, -1, 1);
      ay = clamp(inp.y || 0, -1, 1);
      if (p.bot) {
        p.sx += (ax - p.sx) * Math.min(1, dt * 1.35);
        p.sy += (ay - p.sy) * Math.min(1, dt * 1.35);
        ax = p.sx;
        ay = p.sy;
      }
      if (ax * ax + ay * ay > 0.04) p.face = Math.atan2(ay, ax);
      p.vx += ax * (p.bot ? acc * 0.46 : acc) * dt;
      p.vy += ay * (p.bot ? acc * 0.46 : acc) * dt;
      if (inp.dash && !(p.bot && state.time < 3.1)) tryDash(state, p, ev);
      p.vx *= Math.pow(fric, dt * 60);
      p.vy *= Math.pow(fric, dt * 60);
      if (p.bot && state.time < 2.5) {
        spd = hypot(p.vx, p.vy);
        if (spd > 90) {
          p.vx *= 90 / spd;
          p.vy *= 90 / spd;
        }
      }
      if (p.grace > 0) {
        spd = hypot(p.vx, p.vy);
        if (spd > 130) {
          p.vx *= 130 / spd;
          p.vy *= 130 / spd;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.dashCd < 0) p.dashCd = 0;
      p.charge = 1 - clamp(p.dashCd / p.dashMax, 0, 1);
      if (p.dashT > 0) p.dashT -= dt;
      if (p.flash > 0) p.flash -= dt;
      if (p.powerT > 0) {
        p.powerT -= dt;
        if (p.powerT <= 0) {
          p.power = "";
          p.mass = 1;
          p.dashMax = p.bot ? 4.15 : 1.35;
        }
      }
      p.trail.push({ x: p.x, y: p.y, dash: p.dashT > 0 ? 1 : 0 });
      if (p.trail.length > (p.dashT > 0 ? 16 : 10)) p.trail.shift();
    }

    for (i = 0; i < state.players.length; i++) {
      for (j = i + 1; j < state.players.length; j++) {
        if (state.players[i].alive && state.players[j].alive) collide(state, state.players[i], state.players[j], ev);
      }
    }
    if (state.arena === "pinball") {
      for (i = 0; i < state.bumps.length; i++) {
        state.bumps[i].glow = Math.max(0, state.bumps[i].glow - dt);
        for (j = 0; j < state.players.length; j++) {
          if (state.players[j].alive) bumperHit(state, state.players[j], state.bumps[i], ev);
        }
      }
    }

    for (i = 0; i < state.orbs.length; i++) {
      if (state.orbs[i].taken) continue;
      state.orbs[i].t += dt;
      claimOrb(state, state.orbs[i], ev);
    }

    stepTiles(state, dt);
    stepMeteors(state, dt, ev);

    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (!p.alive) continue;
      dist = hypot(p.x - CX, p.y - CY);
      if (p.grace > 0) {
        if (dist > state.radius - 16) {
          p.x = CX + (p.x - CX) / (dist || 1) * (state.radius - 18);
          p.y = CY + (p.y - CY) / (dist || 1) * (state.radius - 18);
          p.vx *= 0.45;
          p.vy *= 0.45;
        }
        continue;
      }
      if (dist > state.radius - 4) knockOut(state, p, ev);
      else if (state.arena === "tiles" && !tileUnder(state, p) && state.time > 5) knockOut(state, p, ev);
    }

    live = living(state);
    if (live.n <= 1) {
      endRound(state, live.last, ev);
      return;
    }
    if (state.time >= state.roundLen) {
      closest = null;
      closeD = 1e9;
      for (i = 0; i < state.players.length; i++) {
        p = state.players[i];
        if (!p.alive) continue;
        d = hypot(p.x - CX, p.y - CY);
        if (d < closeD) { closeD = d; closest = p; }
      }
      endRound(state, closest, ev);
    }
  }

  function step(state, dt, controls) {
    var ev = [];
    var live, lead, i, most, tied;
    if (!state) return ev;
    if (dt > 0.05) dt = 0.05;
    if (state.hitstop > 0) {
      state.hitstop -= dt;
      dt *= 0.12;
    }
    if (state.slow > 0) {
      state.slow -= dt;
      dt *= 0.38;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 22);
    if (state.flash > 0) state.flash -= dt;
    if (state.winFlash > 0) state.winFlash = Math.max(0, state.winFlash - dt * 0.85);
    stepSparks(state, dt);

    if (state.phase === "count") {
      state.phaseT -= dt;
      if (state.phaseT <= 0) {
        state.phase = "fight";
        state.phaseT = 0;
        for (i = 0; i < state.players.length; i++) state.players[i].grace = 1.5;
        if (state.orbsOn !== false && !liveOrbs(state)) spawnOrb(state, true);
        ev.push("go");
      }
      return ev;
    }
    if (state.phase === "fight") {
      stepFight(state, dt, controls, ev);
      return ev;
    }
    if (state.phase === "roundover") {
      state.phaseT -= dt;
      if (state.phaseT <= 0) {
        if (state.matchWinner || state.matchTie) {
          state.phase = "over";
          ev.push("win");
        } else {
          most = 0;
          tied = 0;
          lead = bestPlayer(state);
          for (i = 0; i < state.players.length; i++) if (state.players[i].wins > most) most = state.players[i].wins;
          for (i = 0; i < state.players.length; i++) if (state.players[i].wins === most) tied += 1;
          if (lead && lead.wins >= (state.winsNeed || BEST) && tied === 1) {
            settleMatch(state);
            state.phase = "over";
            ev.push("win");
          } else beginRound(state);
        }
      }
      return ev;
    }
    return ev;
  }

  function claimOrb(state, orb, ev) {
    var j, p, d, human = null, bot = null, bestH = 1e9, bestB = 1e9;
    for (j = 0; j < state.players.length; j++) {
      p = state.players[j];
      if (!p.alive) continue;
      d = hypot(p.x - orb.x, p.y - orb.y);
      if (d >= PR + 30) continue;
      if (p.bot) {
        if (state.time < 8.4) continue;
        if (d < bestB) { bestB = d; bot = p; }
      } else if (d < bestH) {
        bestH = d;
        human = p;
      }
    }
    p = human || bot;
    if (!p) return;
    orb.taken = true;
    applyPower(state, p, orb.kind, ev);
  }

  function nightLine(state) {
    var leads = leadersOf(state);
    var humans = [];
    var bots = [];
    var i, p, top = 0, best = [], label;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.bot) bots.push(p);
      else humans.push(p);
    }
    if (!bots.length || !leads.length) return "";
    for (i = 0; i < leads.length; i++) if (!leads[i].bot) return "";
    if (leads.length === 1) label = leads[0].name + " (bot) won Ring Out.";
    else {
      label = "";
      for (i = 0; i < leads.length; i++) {
        if (i) label += i === leads.length - 1 ? " & " : ", ";
        label += leads[i].name + " (bot)";
      }
      label += " won Ring Out.";
    }
    for (i = 0; i < humans.length; i++) if ((humans[i].wins || 0) > top) top = humans[i].wins || 0;
    for (i = 0; i < humans.length; i++) if ((humans[i].wins || 0) === top) best.push(humans[i]);
    best.sort(function (a, b) {
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return 0;
    });
    if (!best.length) return label;
    if (best.length === 1) return label + " Best human: " + best[0].name + ".";
    return label + " Best human: " + joinAmp(best) + " (tie).";
  }

  function places(state) {
    var humans = [];
    var bots = [];
    var out = [];
    var i, p, top, best, botTop, leads;
    leads = leadersOf(state);
    botTop = 0;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.bot) {
        bots.push({ name: String(p.name || "Bot") + " (bot)", score: p.wins || 0, lived: p.lived || 0 });
        if ((p.wins || 0) > botTop) botTop = p.wins || 0;
      } else {
        humans.push({ name: p.name, score: p.wins || 0, lived: p.lived || 0 });
      }
    }
    top = 0;
    for (i = 0; i < humans.length; i++) if (humans[i].score > top) top = humans[i].score;
    if (humans.length && !(top > 0) && !(botTop > 0)) {
      best = humans[0];
      for (i = 1; i < humans.length; i++) {
        if (humans[i].lived > best.lived || (humans[i].lived === best.lived && humans[i].name < best.name)) best = humans[i];
      }
      best.score = 1;
    }
    if (leads.length && leads[0].bot && botTop > 0) {
      for (i = 0; i < bots.length; i++) {
        if (bots[i].score === botTop) out.push({ name: bots[i].name, score: bots[i].score + 20 });
      }
    }
    for (i = 0; i < humans.length; i++) out.push({ name: humans[i].name, score: humans[i].score });
    if (!out.length) {
      for (i = 0; i < bots.length; i++) out.push({ name: bots[i].name, score: bots[i].score });
    }
    return out;
  }

  root.RingEngine = {
    W: W,
    H: H,
    CX: CX,
    CY: CY,
    PR: PR,
    ARENA_IDS: ARENA_IDS,
    ARENA_NAMES: ARENA_NAMES,
    create: create,
    start: start,
    syncPlayers: syncPlayers,
    step: step,
    leaderOf: leaderOf,
    leadersOf: leadersOf,
    living: living,
    places: places,
    matchHeadline: matchHeadline,
    phoneHeadline: phoneHeadline,
    nightLine: nightLine,
    joinAmp: joinAmp
  };
})(window);
