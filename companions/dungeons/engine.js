/* Epstein Dungeons simulation. ES5 on purpose (TV Chromium 65).
   Cartoon co-op only: hits flash, monsters poof into smoke, nobody bleeds.
   The TV owns this state. Phones only send a stick and two buttons. */
(function (root) {
  "use strict";

  var W = 960;
  var H = 540;

  function create() {
    return {
      phase: "lobby",
      level: 0,
      time: 0,
      phaseT: 0,
      downT: 0,
      shake: 0,
      grace: 0,
      seq: 1,
      theme: "moss",
      players: [],
      foes: [],
      shots: [],
      fx: []
    };
  }

  function makePlayer(row, index, level) {
    var x0 = level >= 3 ? 230 : 420;
    return {
      id: row.id,
      name: row.name || "Player",
      color: row.color || 0,
      x: x0,
      y: 270 + index * 58 - 29,
      face: 0,
      hp: 120,
      maxHp: 120,
      down: false,
      revive: 0,
      flash: 0,
      atkT: 0,
      abT: 0,
      atkCd: 0,
      abCd: 0,
      iframes: 1.1
    };
  }

  function reposition(state) {
    var i, p, n = state.players.length;
    var x0 = state.level >= 3 ? 230 : 400;
    for (i = 0; i < n; i++) {
      p = state.players[i];
      p.x = x0;
      p.y = 270 + (i - (n - 1) / 2) * 62;
      p.iframes = 0.7;
      if (!p.down && p.hp < p.maxHp) {
        p.hp += 28;
        if (p.hp > p.maxHp) p.hp = p.maxHp;
      }
    }
  }

  function spawnRing(state, kind, n, hp, speed, r) {
    var i, a;
    for (i = 0; i < n; i++) {
      a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      state.foes.push({
        id: state.seq++,
        kind: kind,
        x: 480 + Math.cos(a) * 230,
        y: 280 + Math.sin(a) * 168,
        hp: hp,
        maxHp: hp,
        r: r,
        speed: speed,
        flash: 0,
        hurt: 0,
        t: i * 0.4,
        wind: 0,
        lunge: 0,
        lx: 0,
        ly: 0
      });
    }
  }

  function spawnBoss(state) {
    state.foes.push({
      id: state.seq++,
      kind: "boss",
      x: 730,
      y: 270,
      hp: 620,
      maxHp: 620,
      r: 48,
      speed: 54,
      flash: 0,
      hurt: 0,
      t: 0,
      mode: 0,
      modeT: 0.6,
      puff: 0,
      dying: 0,
      spin: 0,
      swing: 0,
      pulse: 0
    });
  }

  function spawnLevel(state) {
    state.foes = [];
    state.shots = [];
    var themes = ["moss", "cave", "crypt", "throne"];
    state.theme = themes[state.level] || "moss";
    if (state.level <= 0) spawnRing(state, "slime", 4, 32, 68, 20);
    else if (state.level === 1) spawnRing(state, "bat", 5, 22, 128, 16);
    else if (state.level === 2) spawnRing(state, "bone", 4, 42, 52, 18);
    else spawnBoss(state);
  }

  function burst(state, x, y, n, speed, life, kind) {
    var i, a;
    for (i = 0; i < n; i++) {
      a = (i / n) * Math.PI * 2;
      state.fx.push({
        k: kind,
        x: x,
        y: y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        t: 0,
        life: life,
        r: 12,
        c: i % 5
      });
    }
  }

  function poof(state, x, y) {
    var i;
    for (i = 0; i < 6; i++) {
      state.fx.push({
        k: "smoke",
        x: x + (i - 2.5) * 12,
        y: y + (i % 3) * 8 - 8,
        t: 0,
        life: 0.55,
        r: 16 + i * 2
      });
    }
    burst(state, x, y - 8, 6, 110, 0.55, "star");
  }

  function start(state, roster) {
    var i;
    state.phase = "ready";
    state.level = 0;
    state.time = 0;
    state.phaseT = 0;
    state.downT = 0;
    state.shake = 0;
    state.grace = 0;
    state.players = [];
    state.foes = [];
    state.shots = [];
    state.fx = [];
    state.theme = "moss";
    state.seq = 1;
    for (i = 0; i < roster.length; i++) state.players.push(makePlayer(roster[i], i, 0));
    reposition(state);
  }

  function syncPlayers(state, roster) {
    var i, j, row, found, next = [];
    if (!state) return;
    for (i = 0; i < state.players.length; i++) {
      found = null;
      for (j = 0; j < roster.length; j++) {
        if (roster[j].id === state.players[i].id) found = roster[j];
      }
      if (!found) continue;
      state.players[i].name = found.name;
      state.players[i].color = found.color;
      next.push(state.players[i]);
    }
    state.players = next;
    if (state.phase === "lobby" || state.phase === "victory" || state.phase === "defeat") return;
    for (i = 0; i < roster.length; i++) {
      row = roster[i];
      found = false;
      for (j = 0; j < state.players.length; j++) {
        if (state.players[j].id === row.id) found = true;
      }
      if (!found) state.players.push(makePlayer(row, state.players.length, state.level));
    }
  }

  function decayFx(state, dt) {
    var i, f, live = [];
    for (i = 0; i < state.fx.length; i++) {
      f = state.fx[i];
      f.t += dt;
      if (f.vx) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.k === "conf") f.vy += 90 * dt;
      }
      if (f.t < f.life) live.push(f);
    }
    if (live.length > 90) live = live.slice(live.length - 90);
    state.fx = live;
  }

  function clampBody(p, r) {
    if (p.x < 52 + r) p.x = 52 + r;
    if (p.x > W - 52 - r) p.x = W - 52 - r;
    if (p.y < 72 + r) p.y = 72 + r;
    if (p.y > H - 46 - r) p.y = H - 46 - r;
  }

  function separate(list, minDist) {
    var i, j, a, b, dx, dy, d, push;
    for (i = 0; i < list.length; i++) {
      for (j = i + 1; j < list.length; j++) {
        a = list[i];
        b = list[j];
        dx = b.x - a.x;
        dy = b.y - a.y;
        d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        if (d >= minDist) continue;
        push = (minDist - d) / 2;
        a.x -= dx / d * push;
        a.y -= dy / d * push;
        b.x += dx / d * push;
        b.y += dy / d * push;
      }
    }
  }

  function nearest(state, x, y) {
    var i, p, best = null, bestD = 1e12, dx, dy, d;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.down) continue;
      dx = p.x - x;
      dy = p.y - y;
      d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function hurtPlayer(state, p, n, ev) {
    if (!p || p.down || p.iframes > 0 || state.grace > 0) return;
    p.hp -= n;
    p.flash = 0.16;
    p.iframes = 0.78;
    state.shake = 8;
    state.fx.push({ k: "num", x: p.x, y: p.y - 36, n: n, t: 0, life: 0.7, bad: 1 });
    ev.push("hurt");
    if (p.hp <= 0) {
      p.hp = 0;
      p.down = true;
      p.revive = 0;
      ev.push("down");
      poof(state, p.x, p.y);
    }
  }

  function hurtFoe(state, f, n, ev) {
    if (!f || f.hp <= 0) return;
    f.hp -= n;
    f.flash = 0.22;
    f.hurt = 0.12;
    state.fx.push({ k: "num", x: f.x, y: f.y - (f.kind === "boss" ? 100 : 40), n: n, t: 0, life: 0.62, bad: 0 });
    ev.push("hit");
    if (f.hp > 0) return;
    f.hp = 0;
    if (f.kind === "boss") {
      f.dying = 1.4;
      f.spin = 0;
      f.puff = 0;
      ev.push("cackle");
      return;
    }
    poof(state, f.x, f.y);
    ev.push("poof");
  }

  function reviveNow(state, p, ev) {
    p.down = false;
    p.revive = 0;
    p.hp = 70;
    p.iframes = 1.3;
    p.flash = 0.25;
    burst(state, p.x, p.y, 8, 90, 0.5, "star");
    ev.push("revive");
  }

  function doAttack(state, p, omni, ev) {
    var i, f, dx, dy, dist, ang, diff, reach, dmg;
    dmg = omni ? 16 : 22;
    reach = omni ? 74 : 84;
    p.atkCd = omni ? 0.32 : 0.4;
    p.atkT = 0.18;
    ev.push("swing");
    state.fx.push({
      k: "slash",
      x: p.x,
      y: p.y,
      face: p.face,
      omni: omni ? 1 : 0,
      t: 0,
      life: 0.18,
      c: p.color
    });
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      dx = f.x - p.x;
      dy = f.y - p.y;
      dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > reach + f.r) continue;
      if (!omni && dist > f.r + 28) {
        ang = Math.atan2(dy, dx);
        diff = ang - p.face;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (diff > 1.65 || diff < -1.65) continue;
      }
      hurtFoe(state, f, f.kind === "boss" ? dmg : dmg + 2, ev);
    }
  }

  function doAbility(state, p, ev) {
    var i, f, o, dx, dy;
    p.abCd = 3.2;
    p.abT = 0.48;
    p.hp += 18;
    if (p.hp > p.maxHp) p.hp = p.maxHp;
    state.fx.push({ k: "ring", x: p.x, y: p.y, t: 0, life: 0.45, c: p.color });
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      dx = f.x - p.x;
      dy = f.y - p.y;
      if (dx * dx + dy * dy < (118 + f.r) * (118 + f.r)) hurtFoe(state, f, f.kind === "boss" ? 28 : 34, ev);
    }
    for (i = 0; i < state.players.length; i++) {
      o = state.players[i];
      if (o === p || !o.down) continue;
      dx = o.x - p.x;
      dy = o.y - p.y;
      if (dx * dx + dy * dy < 130 * 130) reviveNow(state, o, ev);
    }
    ev.push("ability");
  }

  function movePlayers(state, dt, controls, fighting, ev) {
    var i, p, c, x, y, mag, omni;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      c = controls && controls[p.id] ? controls[p.id] : null;
      x = c ? c.x : 0;
      y = c ? c.y : 0;
      if (x > 1) x = 1;
      if (x < -1) x = -1;
      if (y > 1) y = 1;
      if (y < -1) y = -1;
      mag = Math.sqrt(x * x + y * y);
      p.flash -= dt;
      p.atkT -= dt;
      p.abT -= dt;
      p.atkCd -= dt;
      p.abCd -= dt;
      p.iframes -= dt;
      if (p.down) continue;
      if (mag > 1) {
        x /= mag;
        y /= mag;
        mag = 1;
      }
      if (mag > 0.18) {
        p.face = Math.atan2(y, x);
        p.x += x * 230 * dt;
        p.y += y * 230 * dt;
      }
      if (!fighting || !c) continue;
      omni = mag <= 0.18;
      if (c.atk && p.atkCd <= 0) doAttack(state, p, omni, ev);
      if (c.ab && p.abCd <= 0) doAbility(state, p, ev);
    }
  }

  function shootPuff(state, f, ang) {
    state.shots.push({
      k: "puff",
      x: f.x + Math.cos(ang) * 36,
      y: f.y + Math.sin(ang) * 16 + 10,
      vx: Math.cos(ang) * 165,
      vy: Math.sin(ang) * 165,
      t: 0,
      life: 1.7,
      hit: {}
    });
  }

  function updateBoss(state, f, p, dt, ev) {
    var dx, dy, d, i, pl, dir, aim;
    f.puff -= dt;
    if (f.puff < 0) f.puff = 0;
    if (f.dying > 0) {
      f.dying -= dt;
      return;
    }
    f.spin -= dt;
    if (f.spin < 0) f.spin = 0;
    f.swing -= dt;
    f.modeT += dt;
    if (p && f.spin <= 0 && f.puff <= 0) {
      dx = p.x - f.x;
      dy = p.y - f.y;
      d = Math.sqrt(dx * dx + dy * dy) || 1;
      dir = 0;
      if (d > 100) dir = 1;
      else if (d < 68) dir = -1;
      f.x += dx / d * f.speed * dir * dt;
      f.y += dy / d * f.speed * dir * dt;
      f.x += Math.cos(state.time * 1.3) * 20 * dt;
      f.y += Math.sin(state.time * 1.6) * 14 * dt;
      f.face = Math.atan2(dy, dx);
      if (d < f.r + 8 && f.swing <= 0) {
        hurtPlayer(state, p, 6, ev);
        f.swing = 1.1;
      }
    }
    if (f.spin > 0) {
      f.pulse -= dt;
      if (f.pulse <= 0) {
        f.pulse = 0.48;
        for (i = 0; i < state.players.length; i++) {
          pl = state.players[i];
          dx = pl.x - f.x;
          dy = pl.y - f.y;
          if (dx * dx + dy * dy < 86 * 86) hurtPlayer(state, pl, 8, ev);
        }
        state.fx.push({ k: "ring", x: f.x, y: f.y, t: 0, life: 0.28, c: 4 });
      }
    }
    if (f.modeT > 2.8) {
      f.modeT = 0;
      f.mode = (f.mode + 1) % 3;
      aim = 0;
      if (p) aim = Math.atan2(p.y - f.y, p.x - f.x);
      if (f.mode === 1 && p) {
        f.puff = 0.85;
        shootPuff(state, f, aim);
        ev.push("cackle");
      }
      if (f.mode === 2) {
        f.spin = 1.05;
        f.pulse = 0.15;
        shootPuff(state, f, aim - 0.55);
        shootPuff(state, f, aim + 0.55);
        ev.push("cackle");
      }
    }
  }

  function updateSmall(state, f, p, dt, ev) {
    var dx, dy, d, sp;
    if (!p) return;
    dx = p.x - f.x;
    dy = p.y - f.y;
    d = Math.sqrt(dx * dx + dy * dy) || 1;
    sp = f.speed;
    if (f.kind === "bone") {
      if (f.lunge > 0) {
        f.lunge -= dt;
        f.x += f.lx * 260 * dt;
        f.y += f.ly * 260 * dt;
      } else if (d < 150) {
        f.wind += dt;
        if (f.wind >= 0.7) {
          f.lunge = 0.24;
          f.lx = dx / d;
          f.ly = dy / d;
          f.wind = -0.85;
        }
      } else if (f.wind < 0) f.wind += dt;
      else f.wind = 0;
      if (f.lunge <= 0 && f.wind < 0.7) {
        f.x += dx / d * sp * dt;
        f.y += dy / d * sp * dt;
      }
    } else {
      if (f.kind === "bat") {
        dx += Math.sin(state.time * 4 + f.t) * 36;
        dy += Math.cos(state.time * 3 + f.t) * 18;
        d = Math.sqrt(dx * dx + dy * dy) || 1;
      }
      f.x += dx / d * sp * dt;
      f.y += dy / d * sp * dt;
    }
    dx = p.x - f.x;
    dy = p.y - f.y;
    d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (d < f.r + 22) {
      var touch = f.kind === "bat" ? 7 : f.kind === "bone" ? 11 : 8;
      hurtPlayer(state, p, touch, ev);
    }
  }

  function updateFoes(state, dt, ev) {
    var i, f, p, live = [];
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      f.t += dt;
      f.flash -= dt;
      f.hurt -= dt;
      p = nearest(state, f.x, f.y);
      if (f.kind === "boss") updateBoss(state, f, p, dt, ev);
      else updateSmall(state, f, p, dt, ev);
      clampBody(f, f.r);
      if (f.hp > 0 || (f.kind === "boss" && f.dying > 0)) live.push(f);
      else if (f.kind === "boss") {
        poof(state, f.x, f.y);
        burst(state, f.x, f.y - 10, 12, 140, 0.8, "star");
        ev.push("poof");
      }
    }
    state.foes = live;
  }

  function updateShots(state, dt, ev) {
    var i, j, s, p, dx, dy, rad, dmg, live = [];
    for (i = 0; i < state.shots.length; i++) {
      s = state.shots[i];
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 64 || s.x > W - 64) s.vx *= -1;
      if (s.y < 80 || s.y > H - 50) s.vy *= -1;
      for (j = 0; j < state.players.length; j++) {
        p = state.players[j];
        if (p.down || s.hit[p.id]) continue;
        dx = p.x - s.x;
        dy = p.y - s.y;
        rad = s.k === "puff" ? 22 : 34;
        dmg = s.k === "puff" ? 8 : 10;
        if (dx * dx + dy * dy < rad * rad) {
          s.hit[p.id] = 1;
          hurtPlayer(state, p, dmg, ev);
        }
      }
      if (s.t < s.life) live.push(s);
    }
    state.shots = live;
  }

  function reviveTick(state, dt, ev) {
    var i, j, a, b, dx, dy, near;
    for (i = 0; i < state.players.length; i++) {
      a = state.players[i];
      if (!a.down) {
        a.revive = 0;
        continue;
      }
      near = false;
      for (j = 0; j < state.players.length; j++) {
        b = state.players[j];
        if (b === a || b.down) continue;
        dx = b.x - a.x;
        dy = b.y - a.y;
        if (dx * dx + dy * dy < 74 * 74) near = true;
      }
      if (near) a.revive += dt / 1.45;
      else a.revive -= dt * 0.4;
      if (a.revive < 0) a.revive = 0;
      if (a.revive >= 1) reviveNow(state, a, ev);
    }
  }

  function advance(state, ev) {
    state.level += 1;
    spawnLevel(state);
    reposition(state);
    state.grace = 0.7;
    if (state.level >= 3) {
      state.phase = "bossintro";
      state.phaseT = 0;
      burst(state, 730, 200, 8, 40, 0.6, "star");
      ev.push("boss");
    } else {
      state.phase = "fight";
      state.phaseT = 0;
      ev.push("go");
    }
  }

  function celebrate(state) {
    var i, c;
    var cols = [0, 1, 2, 3, 4];
    for (i = 0; i < 36; i++) {
      c = cols[i % cols.length];
      state.fx.push({
        k: "conf",
        x: 80 + (i * 47) % 800,
        y: -20 - (i % 6) * 16,
        vx: (i % 5) * 16 - 32,
        vy: 40 + (i % 4) * 28,
        t: 0,
        life: 2.6,
        c: c,
        r: 6
      });
    }
  }

  function step(state, dt, controls) {
    var ev = [];
    var i, up;
    if (!state || state.phase === "lobby") return ev;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    state.time += dt;
    state.phaseT += dt;
    if (state.grace > 0) state.grace -= dt;
    state.shake -= dt * 22;
    if (state.shake < 0) state.shake = 0;
    decayFx(state, dt);

    if (state.phase === "ready") {
      movePlayers(state, dt, controls, false, ev);
      separate(state.players, 40);
      for (i = 0; i < state.players.length; i++) clampBody(state.players[i], 18);
      if (state.phaseT >= 3) {
        spawnLevel(state);
        reposition(state);
        state.phase = "fight";
        state.phaseT = 0;
        state.grace = 0.8;
        ev.push("go");
      }
      return ev;
    }
    if (state.phase === "bossintro") {
      movePlayers(state, dt, controls, false, ev);
      separate(state.players, 40);
      for (i = 0; i < state.players.length; i++) clampBody(state.players[i], 18);
      if (state.phaseT >= 3.5) {
        state.phase = "fight";
        state.phaseT = 0;
        state.grace = 0.6;
      }
      return ev;
    }
    if (state.phase === "clear") {
      movePlayers(state, dt, controls, false, ev);
      separate(state.players, 40);
      for (i = 0; i < state.players.length; i++) clampBody(state.players[i], 18);
      if (state.phaseT >= 1.65) advance(state, ev);
      return ev;
    }
    if (state.phase === "victory" || state.phase === "defeat") return ev;

    movePlayers(state, dt, controls, true, ev);
    updateFoes(state, dt, ev);
    updateShots(state, dt, ev);
    reviveTick(state, dt, ev);
    separate(state.players, 38);
    separate(state.foes, 34);
    for (i = 0; i < state.players.length; i++) clampBody(state.players[i], 18);

    if (!state.foes.length && state.phase === "fight") {
      if (state.level >= 3) {
        state.phase = "victory";
        state.phaseT = 0;
        celebrate(state);
        ev.push("win");
      } else {
        state.phase = "clear";
        state.phaseT = 0;
        burst(state, 480, 270, 16, 150, 0.75, "star");
        ev.push("clear");
      }
      return ev;
    }

    up = 0;
    for (i = 0; i < state.players.length; i++) if (!state.players[i].down) up++;
    if (!up) {
      state.downT += dt;
      if (state.downT > 2.3) {
        state.phase = "defeat";
        state.phaseT = 0;
        ev.push("lose");
      }
    } else state.downT = 0;
    return ev;
  }

  root.DungeonEngine = {
    W: W,
    H: H,
    create: create,
    start: start,
    syncPlayers: syncPlayers,
    step: step
  };
})(window);
