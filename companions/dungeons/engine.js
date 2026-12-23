/* Epstein Dungeons simulation. ES5 on purpose (TV Chromium 65).
   Cartoon co-op only: hits flash, monsters poof into smoke, nobody bleeds.
   The TV owns this state. Phones send a stick, Attack, Ability, and a hero. */
(function (root) {
  "use strict";

  var W = 960;
  var H = 540;
  var STATS = [
    { hp: 130, speed: 200, atkCd: 0.46, abCd: 4.0, range: 104, dmg: 28 },
    { hp: 124, speed: 198, atkCd: 0.32, abCd: 4.4, range: 360, dmg: 24 },
    { hp: 108, speed: 252, atkCd: 0.2, abCd: 3.2, range: 72, dmg: 13 },
    { hp: 122, speed: 190, atkCd: 0.5, abCd: 4.8, range: 96, dmg: 26 }
  ];

  function create() {
    return {
      phase: "lobby",
      level: 0,
      time: 0,
      phaseT: 0,
      downT: 0,
      shake: 0,
      grace: 0,
      hold: 0,
      seq: 1,
      combo: 0,
      comboT: 0,
      glow: 0,
      theme: "crypt",
      players: [],
      foes: [],
      shots: [],
      props: [],
      drops: [],
      hazards: [],
      zones: [],
      boons: [],
      fx: [],
      stats: { opens: 0, picks: 0, revives: 0, phases: {} }
    };
  }

  function stat(cls) {
    var n = cls || 0;
    if (n < 0 || n > 3) n = 0;
    return STATS[n];
  }

  function makePlayer(row, index, level) {
    var s = stat(row.cls);
    var x0 = level >= 3 ? 220 : 200;
    return {
      id: row.id,
      name: row.name || "Player",
      color: row.color || 0,
      cls: row.cls || 0,
      x: x0,
      y: 270 + index * 58 - 29,
      face: 0,
      hp: s.hp,
      maxHp: s.hp,
      pips: 5,
      heart: Math.round(s.hp / 5),
      kills: 0,
      saves: 0,
      swift: 0,
      relic: 0,
      boonLv: -1,
      down: false,
      revive: 0,
      haste: 0,
      flash: 0,
      atkT: 0,
      abT: 0,
      atkCd: 0,
      abCd: 0,
      atkMax: s.atkCd,
      abMax: s.abCd,
      speed: s.speed,
      range: s.range,
      dmg: s.dmg,
      iframes: 1.1,
      dashT: 0,
      dashX: 0,
      dashY: 0,
      kx: 0,
      ky: 0,
      sq: 1,
      speedT: 0,
      powerT: 0,
      trail: 0,
      score: 0
    };
  }

  function applyClass(p, cls) {
    var s = stat(cls);
    var ratio = p.maxHp ? p.hp / p.maxHp : 1;
    p.cls = cls || 0;
    p.maxHp = s.hp;
    p.hp = Math.round(s.hp * ratio);
    if (p.hp < 1 && !p.down) p.hp = 1;
    p.atkMax = s.atkCd;
    p.abMax = s.abCd;
    p.speed = s.speed;
    p.range = s.range;
    p.dmg = s.dmg;
  }

  function reposition(state) {
    var i, p, n = state.players.length;
    var x0 = state.level >= 3 ? 210 : 190;
    for (i = 0; i < n; i++) {
      p = state.players[i];
      p.x = x0;
      p.y = 270 + (i - (n - 1) / 2) * 64;
      p.iframes = 0.8;
      p.kx = 0;
      p.ky = 0;
    }
  }

  function minPlayerDist(state, x, y) {
    var i, p, dx, dy, d, best = 1e9;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      dx = p.x - x;
      dy = p.y - y;
      d = Math.sqrt(dx * dx + dy * dy);
      if (d < best) best = d;
    }
    return best;
  }

  function spawnPoint(state, preferX, preferY) {
    var bestX = preferX;
    var bestY = preferY;
    var best = minPlayerDist(state, preferX, preferY);
    var i, a, x, y, d;
    for (i = 0; i < 18; i++) {
      a = (i / 18) * Math.PI * 2 + 0.4;
      x = 500 + Math.cos(a) * (210 + (i % 3) * 36);
      y = 280 + Math.sin(a) * (130 + (i % 3) * 22);
      if (x < 120) x = 120;
      if (x > 860) x = 860;
      if (y < 110) y = 110;
      if (y > 460) y = 460;
      d = minPlayerDist(state, x, y);
      if (d > best) {
        best = d;
        bestX = x;
        bestY = y;
      }
    }
    return { x: bestX, y: bestY, d: best };
  }

  function foe(state, kind, x, y, hp, speed, r) {
    state.foes.push({
      id: state.seq++,
      kind: kind,
      x: x,
      y: y,
      hp: hp,
      maxHp: hp,
      r: r,
      speed: speed,
      flash: 0,
      hurt: 0,
      t: state.foes.length * 0.37,
      wind: 0,
      lunge: 0,
      lx: 0,
      ly: 0,
      cool: 0.4 + state.foes.length * 0.2,
      mx: x,
      my: y,
      stun: 0,
      kx: 0,
      ky: 0,
      sq: 1,
      born: 0
    });
  }

  function ringSpawn(state, kind, n, hp, speed, r) {
    var i, spot, f, ang, x, y;
    spot = spawnPoint(state, 780, 270);
    for (i = 0; i < n; i++) {
      ang = -1 + (n <= 1 ? 0 : i / (n - 1)) * 2;
      x = spot.x + Math.cos(ang) * 78;
      y = spot.y + Math.sin(ang) * 64;
      if (x < 140) x = 140;
      if (x > 840) x = 840;
      if (y < 120) y = 120;
      if (y > 450) y = 450;
      if (minPlayerDist(state, x, y) < 150) {
        spot = spawnPoint(state, x, y);
        x = spot.x;
        y = spot.y;
      }
      foe(state, kind, x, y, hp, speed, r);
      f = state.foes[state.foes.length - 1];
      f.born = 0.75;
    }
  }

  function prop(state, kind, x, y) {
    state.props.push({ id: state.seq++, kind: kind, x: x, y: y, hp: 1, r: kind === "chest" ? 18 : 16 });
  }

  function hazard(state, kind, x, y, r) {
    state.hazards.push({
      kind: kind,
      x: x,
      y: y,
      r: r,
      t: kind === "grate" ? 1.2 : 0.4,
      period: kind === "grate" ? 2.9 : 2.5,
      hotDur: kind === "grate" ? 0.42 : 0.5,
      mode: "idle"
    });
  }

  function spawnBoss(state) {
    var n = state.players.length || 1;
    var hp = 440 + (n - 1) * 150;
    state.foes.push({
      id: state.seq++,
      kind: "boss",
      x: 700,
      y: 250,
      hp: hp,
      maxHp: hp,
      r: 52,
      speed: 62,
      flash: 0,
      hurt: 0,
      t: 0,
      phase: 1,
      modeT: 0.4,
      puff: 0,
      dying: 0,
      spin: 0,
      swing: 0,
      stun: 0,
      slamT: 0,
      slamR: 0,
      slamBig: 0,
      summoned: 0,
      kx: 0,
      ky: 0,
      sq: 1,
      wind: 0
    });
    state.stats.phases[1] = 1;
  }

  function spawnLevel(state) {
    state.foes = [];
    state.shots = [];
    state.props = [];
    state.drops = [];
    state.hazards = [];
    state.zones = [];
    state.boons = [];
    var themes = ["crypt", "sewer", "lava", "hall"];
    state.theme = themes[state.level] || "crypt";
    if (!state.stats.floors) state.stats.floors = {};
    state.stats.floors[state.level] = state.theme;
    if (state.level <= 0) {
      ringSpawn(state, "bone", 3, 48, 46, 18);
      prop(state, "crate", 300, 168);
      prop(state, "barrel", 318, 300);
      prop(state, "crate", 300, 400);
      prop(state, "chest", 230, 270);
      prop(state, "chest", 800, 150);
    } else if (state.level === 1) {
      ringSpawn(state, "slime", 4, 34, 62, 18);
      prop(state, "crate", 280, 200);
      prop(state, "chest", 240, 360);
      hazard(state, "puddle", 470, 150, 36);
      hazard(state, "puddle", 820, 400, 42);
    } else if (state.level === 2) {
      ringSpawn(state, "bat", 4, 30, 100, 16);
      prop(state, "barrel", 270, 180);
      prop(state, "chest", 250, 390);
      hazard(state, "grate", 520, 120, 34);
      hazard(state, "grate", 800, 430, 34);
    } else {
      spawnBoss(state);
      prop(state, "urn", 140, 150);
      prop(state, "urn", 140, 400);
    }
  }

  function burst(state, x, y, n, speed, life, kind) {
    var i, a;
    for (i = 0; i < n; i++) {
      a = (i / n) * Math.PI * 2 + (kind === "coin" ? 0.2 : 0);
      state.fx.push({
        k: kind,
        x: x,
        y: y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - (kind === "coin" ? 40 : 0),
        t: 0,
        life: life,
        r: kind === "coin" ? 7 : 12,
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

  function floatNum(state, x, y, n, bad, heal) {
    var i, f, spread, badN, healN;
    badN = bad ? 1 : 0;
    healN = heal ? 1 : 0;
    for (i = 0; i < state.fx.length; i++) {
      f = state.fx[i];
      if (f.k !== "num" || f.bad !== badN || f.heal !== healN || f.t > 0.12) continue;
      if (Math.abs(f.x - x) < 42 && Math.abs(f.y - y) < 50) {
        f.n += n;
        f.t = 0;
        f.life = 0.46;
        return;
      }
    }
    spread = (state.seq % 7) - 3;
    state.seq += 1;
    state.fx.push({
      k: "num",
      x: x + spread * 16,
      y: y,
      vx: spread * 10,
      vy: -24,
      n: n,
      t: 0,
      life: 0.46,
      bad: badN,
      heal: healN
    });
  }

  function checkpoint(state, ev) {
    var i, p, before, got;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.down) continue;
      before = p.hp;
      p.hp += 34;
      if (p.hp > p.maxHp) p.hp = p.maxHp;
      got = p.hp - before;
      p.flash = 0.2;
      state.fx.push({ k: "heartpop", x: p.x, y: p.y - 36, t: 0, life: 0.85 });
      burst(state, p.x, p.y - 10, 8, 90, 0.55, "star");
      if (got > 0) floatNum(state, p.x, p.y - 48, got, 0, 1);
      ev.push("heal");
    }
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
    state.hold = 0;
    state.combo = 0;
    state.comboT = 0;
    state.glow = 0;
    state.players = [];
    state.foes = [];
    state.shots = [];
    state.props = [];
    state.drops = [];
    state.hazards = [];
    state.zones = [];
    state.fx = [];
    state.theme = "crypt";
    state.seq = 1;
    state.stats = { opens: 0, picks: 0, revives: 0, phases: {} };
    for (i = 0; i < roster.length; i++) state.players.push(makePlayer(roster[i], i, 0));
    reposition(state);
  }

  function syncPlayers(state, roster) {
    var i, j, row, found, next = [];
    var locked;
    if (!state) return;
    locked = state.phase === "fight" || state.phase === "clear" || state.phase === "bossintro" || state.phase === "ready";
    for (i = 0; i < state.players.length; i++) {
      found = null;
      for (j = 0; j < roster.length; j++) {
        if (roster[j].id === state.players[i].id) found = roster[j];
      }
      if (!found) continue;
      state.players[i].name = found.name;
      state.players[i].color = found.color;
      if (!locked && typeof found.cls === "number" && found.cls !== state.players[i].cls) {
        applyClass(state.players[i], found.cls);
      }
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
        if (f.k === "conf" || f.k === "coin") f.vy += 140 * dt;
      }
      if (f.t < f.life) live.push(f);
    }
    if (live.length > 140) live = live.slice(live.length - 140);
    state.fx = live;
  }

  function clampBody(p, r) {
    if (p.x < 56 + r) p.x = 56 + r;
    if (p.x > W - 56 - r) p.x = W - 56 - r;
    if (p.y < 78 + r) p.y = 78 + r;
    if (p.y > H - 52 - r) p.y = H - 52 - r;
  }

  function separate(list, minDist) {
    var i, j, a, b, dx, dy, d, push;
    for (i = 0; i < list.length; i++) {
      for (j = i + 1; j < list.length; j++) {
        a = list[i];
        b = list[j];
        if (a.down || b.down || a.born > 0 || b.born > 0) continue;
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

  function livingCount(state) {
    var i, n = 0;
    for (i = 0; i < state.players.length; i++) if (!state.players[i].down) n++;
    return n;
  }

  function knock(ent, sx, sy, power) {
    var dx = ent.x - sx;
    var dy = ent.y - sy;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    ent.kx = (ent.kx || 0) + dx / d * power;
    ent.ky = (ent.ky || 0) + dy / d * power;
  }

  function dmgOf(p, base) {
    var n = base;
    if (p && p.relic > 0) n = Math.round(n * (1 + p.relic * 0.28));
    if (p && p.powerT > 0) n = Math.round(n * 1.7);
    return n;
  }

  function noteCombo(state, x, y, ev) {
    if (state.comboT > 0) state.combo += 1;
    else state.combo = 1;
    state.comboT = 1.7;
    state.glow = 0.45;
    if (state.combo >= 3 && state.combo % 3 === 0) {
      burst(state, x, y, 8, 160, 0.7, "coin");
      burst(state, x, y - 10, 6, 90, 0.5, "star");
      ev.push("combo");
    }
  }

  function hurtPlayer(state, p, n, ev, sx, sy) {
    if (!p || p.down || p.iframes > 0 || state.grace > 0) return;
    if (p.dashT > 0 && (p.cls === 0)) return;
    p.hp -= n;
    p.flash = 0.18;
    p.iframes = 0.95;
    p.sq = 0.72;
    state.shake = state.shake < 9 ? 9 : state.shake;
    state.hold = 0.04;
    if (typeof sx === "number") knock(p, sx, sy, 210);
    floatNum(state, p.x, p.y - 36, n, 1, 0);
    ev.push("hurt");
    if (p.hp > 0) return;
    p.hp = 0;
    p.down = true;
    p.revive = 0;
    p.dashT = 0;
    poof(state, p.x, p.y);
    ev.push("down");
    if (state.players.length < 2) {
      state.phase = "defeat";
      state.phaseT = 0;
      ev.push("lose");
    }
  }

  function hurtFoe(state, f, n, ev, attacker) {
    if (!f || f.hp <= 0 || f.dying > 0 || f.born > 0) return;
    f.hp -= n;
    f.flash = 0.16;
    f.hurt = 0.12;
    f.sq = 0.74;
    state.hold = f.kind === "boss" ? 0.045 : 0.028;
    if (attacker) {
      attacker.score += n;
      knock(f, attacker.x, attacker.y, f.kind === "boss" ? 40 : 160);
    }
    floatNum(state, f.x, f.y - (f.kind === "boss" ? 96 : 40), n, 0, 0);
    ev.push("hit");
    noteCombo(state, f.x, f.y, ev);
    if (f.hp > 0) return;
    f.hp = 0;
    if (attacker) attacker.kills = (attacker.kills || 0) + 1;
    if (f.kind === "boss") {
      f.dying = 1.35;
      f.spin = 0;
      f.puff = 0;
      f.stun = 0;
      f.slamT = 0;
      ev.push("cackle");
      return;
    }
    poof(state, f.x, f.y);
    ev.push("poof");
  }

  function healPlayer(state, p, n, ev) {
    var got;
    if (!p || p.down) return;
    got = n;
    if (p.hp + got > p.maxHp) got = p.maxHp - p.hp;
    if (got <= 0) return;
    p.hp += got;
    p.sq = 1.12;
    floatNum(state, p.x, p.y - 28, got, 0, 1);
    ev.push("heal");
  }

  function reviveNow(state, p, ev) {
    p.down = false;
    p.revive = 0;
    p.haste = 0;
    p.hp = Math.round(p.maxHp * 0.5);
    if (p.hp < 1) p.hp = 1;
    p.iframes = 1.35;
    p.flash = 0.28;
    burst(state, p.x, p.y, 10, 120, 0.6, "star");
    burst(state, p.x, p.y - 8, 6, 80, 0.5, "coin");
    state.stats.revives += 1;
    ev.push("revive");
  }

  function breakProp(state, pr, ev) {
    var kind, roll;
    pr.hp = 0;
    state.stats.opens += 1;
    if (pr.kind === "chest") {
      roll = state.level % 3;
      kind = roll === 0 ? "heart" : roll === 1 ? "boots" : "star";
      ev.push("chest");
    } else {
      roll = (pr.id || 1) % 3;
      kind = roll === 0 ? "heart" : roll === 1 ? "boots" : "star";
      ev.push("crate");
    }
    poof(state, pr.x, pr.y);
    burst(state, pr.x, pr.y - 6, 5, 80, 0.4, "star");
    state.drops.push({ id: state.seq++, kind: kind, x: pr.x, y: pr.y - 4, t: 0, life: 14 });
  }

  function hitProps(state, x, y, reach, ev) {
    var i, pr, dx, dy;
    for (i = 0; i < state.props.length; i++) {
      pr = state.props[i];
      if (pr.hp <= 0) continue;
      dx = pr.x - x;
      dy = pr.y - y;
      if (dx * dx + dy * dy < (reach + pr.r) * (reach + pr.r)) breakProp(state, pr, ev);
    }
  }

  function slashFx(state, p, life, wide) {
    state.fx.push({
      k: "slash",
      x: p.x,
      y: p.y,
      face: p.face,
      omni: 0,
      wide: wide ? 1 : 0,
      cls: p.cls,
      t: 0,
      life: life,
      c: p.color
    });
  }

  function doAttack(state, p, ev) {
    var i, f, dx, dy, dist, ang, diff, reach, dmg, arc;
    p.atkCd = p.atkMax;
    p.atkT = 0.16;
    p.sq = 1.14;
    reach = p.cls === 1 ? 46 : p.range;
    arc = p.cls === 0 ? 1.35 : p.cls === 3 ? 1.15 : 0.9;
    if (p.cls === 1) {
      dx = Math.cos(p.face);
      dy = Math.sin(p.face);
      state.shots.push({
        team: "p",
        k: "bolt",
        x: p.x + dx * 28,
        y: p.y + dy * 18,
        vx: dx * 460,
        vy: dy * 460,
        t: 0,
        life: 0.85,
        dmg: dmgOf(p, p.dmg),
        pierce: 1,
        r: 12,
        hit: {},
        c: p.color,
        owner: p.id
      });
      ev.push("bolt");
      return;
    }
    dmg = dmgOf(p, p.dmg);
    if (p.cls === 2) ev.push("dagger");
    else if (p.cls === 3) ev.push("mace");
    else ev.push("swing");
    slashFx(state, p, 0.16, p.cls === 0 || p.cls === 3);
    if (p.cls === 2) {
      state.fx.push({
        k: "slash",
        x: p.x,
        y: p.y,
        face: p.face + 0.7,
        omni: 0,
        wide: 0,
        cls: 2,
        t: 0,
        life: 0.14,
        c: p.color
      });
    }
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      dx = f.x - p.x;
      dy = f.y - p.y;
      dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > reach + f.r) continue;
      if (dist > f.r + 26) {
        ang = Math.atan2(dy, dx);
        diff = ang - p.face;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (diff > arc || diff < -arc) continue;
      }
      hurtFoe(state, f, f.kind === "boss" ? dmg : dmg + 2, ev, p);
      if (p.cls === 3) knock(f, p.x, p.y, 220);
    }
    hitProps(state, p.x + Math.cos(p.face) * 36, p.y + Math.sin(p.face) * 24, p.cls === 0 ? 56 : 40, ev);
  }

  function doAbility(state, p, ev) {
    var i, f, o, dx, dy, d, ang;
    p.abCd = p.abMax;
    p.abT = 0.42;
    p.sq = 1.16;
    if (p.cls === 0) {
      ang = p.face || 0;
      p.dashT = 0.26;
      p.dashX = Math.cos(ang);
      p.dashY = Math.sin(ang);
      p.iframes = 0.32;
      p.dashHit = {};
      ev.push("dash");
      state.fx.push({ k: "ring", x: p.x, y: p.y, t: 0, life: 0.28, c: p.color, tint: "steel" });
      return;
    }
    if (p.cls === 1) {
      ev.push("nova");
      state.fx.push({ k: "ring", x: p.x, y: p.y, t: 0, life: 0.48, c: 1, tint: "frost" });
      for (i = 0; i < state.foes.length; i++) {
        f = state.foes[i];
        dx = f.x - p.x;
        dy = f.y - p.y;
        if (dx * dx + dy * dy < (128 + f.r) * (128 + f.r)) {
          hurtFoe(state, f, dmgOf(p, f.kind === "boss" ? 18 : 24), ev, p);
          if (f.hp > 0 && f.kind !== "boss") f.stun = 1.15;
          else if (f.hp > 0 && f.kind === "boss") f.stun = f.stun < 0.35 ? 0.35 : f.stun;
        }
      }
      return;
    }
    if (p.cls === 2) {
      ang = p.face || 0;
      state.zones.push({ k: "smoke", x: p.x, y: p.y, r: 74, t: 0, life: 0.42, dmg: dmgOf(p, 16), hit: {}, owner: p.id });
      burst(state, p.x, p.y, 7, 70, 0.4, "smoke");
      p.dashT = 0.16;
      p.dashX = Math.cos(ang);
      p.dashY = Math.sin(ang);
      p.iframes = 0.22;
      p.dashHit = {};
      ev.push("blink");
      return;
    }
    ev.push("heal");
    state.fx.push({ k: "ring", x: p.x, y: p.y, t: 0, life: 0.5, c: 3, tint: "gold" });
    healPlayer(state, p, 16, ev);
    p.score += 8;
    for (i = 0; i < state.players.length; i++) {
      o = state.players[i];
      if (o === p) continue;
      dx = o.x - p.x;
      dy = o.y - p.y;
      d = dx * dx + dy * dy;
      if (d > 156 * 156) continue;
      if (o.down) {
        o.revive += 0.48;
        o.haste = 1.5;
        if (o.revive >= 1) reviveNow(state, o, ev);
      } else healPlayer(state, o, 24, ev);
    }
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      dx = f.x - p.x;
      dy = f.y - p.y;
      if (dx * dx + dy * dy < (110 + f.r) * (110 + f.r)) {
        knock(f, p.x, p.y, 180);
        hurtFoe(state, f, 8, ev, p);
      }
    }
  }

  function movePlayers(state, dt, controls, fighting, ev) {
    var i, p, c, x, y, mag, spd;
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
      p.haste -= dt;
      p.speedT -= dt;
      p.powerT -= dt;
      p.trail -= dt;
      if (p.sq < 1) p.sq += dt * 3.2;
      else if (p.sq > 1) p.sq -= dt * 3.2;
      if (p.sq > 0.98 && p.sq < 1.02) p.sq = 1;
      p.kx *= Math.max(0, 1 - dt * 7);
      p.ky *= Math.max(0, 1 - dt * 7);
      if (p.down) continue;
      if (mag > 1) {
        x /= mag;
        y /= mag;
        mag = 1;
      }
      if (p.dashT > 0) {
        p.dashT -= dt;
        spd = p.cls === 2 ? 720 : 540;
        p.x += p.dashX * spd * dt;
        p.y += p.dashY * spd * dt;
        p.face = Math.atan2(p.dashY, p.dashX);
        if (p.cls === 0) dashHit(state, p, ev);
      } else if (mag > 0.16) {
        p.face = Math.atan2(y, x);
        spd = p.speed * (1 + (p.swift || 0) * 0.22) * (p.speedT > 0 ? 1.48 : 1);
        p.x += x * spd * dt;
        p.y += y * spd * dt;
        if ((p.speedT > 0 || p.swift > 0) && p.trail <= 0) {
          p.trail = 0.06;
          state.fx.push({ k: "trail", x: p.x, y: p.y, t: 0, life: 0.28, c: p.color });
        }
      }
      p.x += p.kx * dt;
      p.y += p.ky * dt;
      if (!fighting || !c || p.dashT > 0) continue;
      if (c.atk && p.atkCd <= 0) doAttack(state, p, ev);
      if (c.ab && p.abCd <= 0) doAbility(state, p, ev);
    }
  }

  function dashHit(state, p, ev) {
    var i, f, dx, dy;
    if (!p.dashHit) p.dashHit = {};
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      if (p.dashHit[f.id]) continue;
      dx = f.x - p.x;
      dy = f.y - p.y;
      if (dx * dx + dy * dy < (36 + f.r) * (36 + f.r)) {
        p.dashHit[f.id] = 1;
        hurtFoe(state, f, dmgOf(p, 18), ev, p);
        knock(f, p.x, p.y, 320);
      }
    }
    hitProps(state, p.x, p.y, 28, ev);
  }

  function shootPuff(state, f, ang, speed) {
    state.shots.push({
      team: "f",
      k: "puff",
      x: f.x + Math.cos(ang) * 34,
      y: f.y + 18 + Math.sin(ang) * 10,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      t: 0,
      life: 1.8,
      dmg: 5,
      r: 16,
      hit: {}
    });
  }

  function fan(state, f, aim, count, spread, speed, ev) {
    var i, a;
    f.puff = 0.72;
    f.spin = 0.35;
    for (i = 0; i < count; i++) {
      a = aim;
      if (count > 1) a = aim - spread / 2 + spread * (i / (count - 1));
      shootPuff(state, f, a, speed);
    }
    ev.push("cackle");
  }

  function bossPhaseOf(f) {
    var r = f.maxHp ? f.hp / f.maxHp : 1;
    if (r > 0.66) return 1;
    if (r > 0.33) return 2;
    return 3;
  }

  function summonImps(state, f) {
    foe(state, "imp", f.x - 110, f.y + 50, 30, 78, 15);
    foe(state, "imp", f.x + 110, f.y + 30, 30, 78, 15);
    state.foes[state.foes.length - 1].born = 0.7;
    state.foes[state.foes.length - 2].born = 0.7;
  }

  function fireSlam(state, f, ev) {
    var i, p, dx, dy, rad;
    rad = f.slamR || 120;
    state.fx.push({ k: "shock", x: f.x, y: f.y, t: 0, life: 0.5, r: rad });
    state.shake = 14;
    state.hold = 0.05;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.down) continue;
      dx = p.x - f.x;
      dy = p.y - f.y;
      if (dx * dx + dy * dy < rad * rad) hurtPlayer(state, p, f.slamBig ? 9 : 8, ev, f.x, f.y);
    }
    ev.push("slam");
    if (f.slamBig) {
      f.stun = 2.05;
      f.spin = 0;
      f.puff = 0;
      ev.push("cackle");
    }
    f.slamT = 0;
    f.slamBig = 0;
  }

  function updateBoss(state, f, p, dt, ev) {
    var dx, dy, d, dir, aim, phase, tx, ty;
    f.puff -= dt;
    if (f.puff < 0) f.puff = 0;
    if (f.dying > 0) {
      f.dying -= dt;
      return;
    }
    phase = bossPhaseOf(f);
    if (phase !== f.phase) {
      f.phase = phase;
      state.stats.phases[phase] = 1;
      ev.push("phase");
      ev.push("cackle");
      burst(state, f.x, f.y - 20, 8, 100, 0.45, "star");
      if (phase === 2 && !f.summoned) {
        f.summoned = 1;
        summonImps(state, f);
      }
      if (phase === 3) f.modeT = 1.5;
    }
    f.spin -= dt;
    if (f.spin < 0) f.spin = 0;
    f.swing -= dt;
    f.stun -= dt;
    if (f.stun < 0) f.stun = 0;
    f.sq += (1 - f.sq) * Math.min(1, dt * 6);
    if (f.stun > 0) {
      f.modeT = 0;
      return;
    }
    aim = p ? Math.atan2(p.y - f.y, p.x - f.x) : 0;
    if (f.slamT > 0) {
      f.slamT -= dt;
      f.sq = 1.18;
      if (f.slamT <= 0) fireSlam(state, f, ev);
      return;
    }
    f.modeT += dt;
    if (phase === 1) {
      tx = 640 + Math.sin(state.time * 0.9) * 170;
      ty = 250 + Math.cos(state.time * 0.72) * 78;
      dx = tx - f.x;
      dy = ty - f.y;
      d = Math.sqrt(dx * dx + dy * dy) || 1;
      f.x += dx / d * f.speed * dt;
      f.y += dy / d * f.speed * dt;
      if (f.modeT > 2.55) {
        f.modeT = 0;
        fan(state, f, aim, 5, 0.95, 175, ev);
      }
    } else if (phase === 2) {
      if (p) {
        dx = p.x - f.x;
        dy = p.y - f.y;
        d = Math.sqrt(dx * dx + dy * dy) || 1;
        dir = d > 150 ? 1 : d < 100 ? -0.6 : 0;
        f.x += dx / d * f.speed * dir * dt;
        f.y += dy / d * f.speed * dir * dt;
      }
      if (f.modeT > 2.2) {
        f.modeT = 0;
        f.slamT = 1.15;
        f.slamR = 108;
        f.slamBig = 0;
        f.sq = 1.2;
      }
    } else {
      if (p) {
        dx = p.x - f.x;
        dy = p.y - f.y;
        d = Math.sqrt(dx * dx + dy * dy) || 1;
        dir = d > 120 ? 1 : 0.15;
        f.x += dx / d * (f.speed + 18) * dir * dt;
        f.y += dy / d * (f.speed + 18) * dir * dt;
      }
      if (f.modeT > 1.55 && f.modeT < 1.7 && f.puff <= 0) {
        fan(state, f, aim, 5, 1.35, 155, ev);
      }
      if (f.modeT > 1.7) {
        f.modeT = 0;
        f.slamT = 1.2;
        f.slamR = 124;
        f.slamBig = 1;
        f.sq = 1.24;
      }
    }
    if (p && f.swing <= 0) {
      dx = p.x - f.x;
      dy = p.y - f.y;
      d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d < f.r + 6) {
        hurtPlayer(state, p, 6, ev, f.x, f.y);
        f.swing = 1.25;
      }
    }
  }

  function updateSmall(state, f, p, dt, ev) {
    var dx, dy, d;
    f.stun -= dt;
    if (f.stun < 0) f.stun = 0;
    f.kx *= Math.max(0, 1 - dt * 6);
    f.ky *= Math.max(0, 1 - dt * 6);
    f.x += (f.kx || 0) * dt;
    f.y += (f.ky || 0) * dt;
    if (f.sq < 1) f.sq += dt * 4;
    if (!p || f.stun > 0) return;
    dx = p.x - f.x;
    dy = p.y - f.y;
    d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (f.kind === "bone" || f.kind === "imp") {
      if (f.lunge > 0) {
        f.lunge -= dt;
        f.x += f.lx * (f.kind === "imp" ? 300 : 250) * dt;
        f.y += f.ly * (f.kind === "imp" ? 300 : 250) * dt;
        if (d < f.r + 20) hurtPlayer(state, p, f.kind === "imp" ? 8 : 10, ev, f.x, f.y);
      } else if (d < (f.kind === "imp" ? 130 : 156)) {
        f.wind += dt;
        f.sq = 1.12;
        if (f.wind >= (f.kind === "imp" ? 0.42 : 0.62)) {
          f.lunge = 0.22;
          f.lx = dx / d;
          f.ly = dy / d;
          f.wind = -0.7;
        }
      } else {
        if (f.wind < 0) f.wind += dt;
        else f.wind = 0;
        f.x += dx / d * f.speed * dt;
        f.y += dy / d * f.speed * dt;
      }
      return;
    }
    if (f.kind === "slime") {
      if (f.lunge > 0) {
        f.lunge -= dt;
        if (d < f.r + 22) hurtPlayer(state, p, 9, ev, f.x, f.y);
      } else if (d < 86) {
        f.wind += dt;
        f.sq = 1.2;
        if (f.wind >= 0.55) {
          f.lunge = 0.18;
          f.wind = -0.85;
          f.x += dx / d * 26;
          f.y += dy / d * 26;
        }
      } else {
        if (f.wind < 0) f.wind += dt;
        else f.wind = 0;
        f.x += dx / d * f.speed * dt;
        f.y += dy / d * f.speed * dt;
      }
      return;
    }
    if (f.kind === "bat") {
      f.cool -= dt;
      if (f.lunge > 0) {
        f.lunge -= dt;
        f.x += f.lx * 280 * dt;
        f.y += f.ly * 280 * dt;
        if (d < f.r + 18) hurtPlayer(state, p, 8, ev, f.x, f.y);
      } else if (f.wind > 0) {
        f.wind -= dt;
        if (f.wind <= 0) {
          dx = f.mx - f.x;
          dy = f.my - f.y;
          d = Math.sqrt(dx * dx + dy * dy) || 1;
          f.lunge = 0.26;
          f.lx = dx / d;
          f.ly = dy / d;
        }
      } else if (f.cool <= 0) {
        f.wind = 0.5;
        f.mx = p.x;
        f.my = p.y;
        f.cool = 2.3;
      } else {
        dx += Math.sin(state.time * 4 + f.t) * 30;
        dy += Math.cos(state.time * 3 + f.t) * 16;
        d = Math.sqrt(dx * dx + dy * dy) || 1;
        f.x += dx / d * f.speed * 0.72 * dt;
        f.y += dy / d * f.speed * 0.72 * dt;
      }
    }
  }

  function updateFoes(state, dt, ev) {
    var i, f, p, live = [];
    var bossGone = 0;
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      f.t += dt;
      f.flash -= dt;
      f.hurt -= dt;
      if (f.born > 0) {
        f.born -= dt;
        if (f.born > 0) {
          if (f.hp > 0) live.push(f);
          continue;
        }
        f.born = 0;
        var spot = spawnPoint(state, f.x, f.y);
        if (spot.d < 150) {
          f.x = spot.x;
          f.y = spot.y;
        }
      }
      p = nearest(state, f.x, f.y);
      if (f.kind === "boss") updateBoss(state, f, p, dt, ev);
      else updateSmall(state, f, p, dt, ev);
      clampBody(f, f.r * 0.4);
      if (f.hp > 0 || (f.kind === "boss" && f.dying > 0)) live.push(f);
      else if (f.kind === "boss") {
        poof(state, f.x, f.y);
        burst(state, f.x, f.y - 10, 14, 150, 0.85, "star");
        burst(state, f.x, f.y, 10, 120, 0.8, "coin");
        ev.push("poof");
        bossGone = 1;
      }
    }
    if (bossGone) {
      for (i = 0; i < live.length; i++) poof(state, live[i].x, live[i].y);
      live = [];
    }
    state.foes = live;
  }

  function updateShots(state, dt, ev) {
    var i, j, s, p, f, dx, dy, live = [], owner;
    for (i = 0; i < state.shots.length; i++) {
      s = state.shots[i];
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.team === "p") {
        for (j = 0; j < state.foes.length; j++) {
          f = state.foes[j];
          if (f.born > 0 || s.hit[f.id]) continue;
          dx = f.x - s.x;
          dy = f.y - s.y;
          if (dx * dx + dy * dy < (s.r + f.r) * (s.r + f.r)) {
            s.hit[f.id] = 1;
            owner = null;
            for (p = 0; p < state.players.length; p++) if (state.players[p].id === s.owner) owner = state.players[p];
            hurtFoe(state, f, s.dmg, ev, owner);
            if (!s.pierce) s.t = s.life;
          }
        }
        hitProps(state, s.x, s.y, 18, ev);
      } else {
        if (s.x < 70 || s.x > W - 70) s.vx *= -1;
        if (s.y < 86 || s.y > H - 56) s.vy *= -1;
        for (j = 0; j < state.players.length; j++) {
          p = state.players[j];
          if (p.down || s.hit[p.id]) continue;
          dx = p.x - s.x;
          dy = p.y - s.y;
          if (dx * dx + dy * dy < (s.r + 14) * (s.r + 14)) {
            s.hit[p.id] = 1;
            hurtPlayer(state, p, s.dmg || 7, ev, s.x, s.y);
          }
        }
      }
      if (s.t < s.life && s.x > -40 && s.x < W + 40 && s.y > -40 && s.y < H + 40) live.push(s);
    }
    state.shots = live;
  }

  function updateZones(state, dt, ev) {
    var i, j, z, f, dx, dy, live = [], owner, p;
    for (i = 0; i < state.zones.length; i++) {
      z = state.zones[i];
      z.t += dt;
      for (j = 0; j < state.foes.length; j++) {
        f = state.foes[j];
        if (z.hit[f.id]) continue;
        dx = f.x - z.x;
        dy = f.y - z.y;
        if (dx * dx + dy * dy < (z.r + f.r) * (z.r + f.r)) {
          z.hit[f.id] = 1;
          owner = null;
          for (p = 0; p < state.players.length; p++) if (state.players[p].id === z.owner) owner = state.players[p];
          hurtFoe(state, f, z.dmg, ev, owner);
        }
      }
      if (z.t < z.life) live.push(z);
    }
    state.zones = live;
  }

  function updateHazards(state, dt, ev) {
    var i, h, u, warnAt, p, dx, dy, j;
    for (i = 0; i < state.hazards.length; i++) {
      h = state.hazards[i];
      h.t += dt;
      u = h.t % h.period;
      warnAt = h.period - h.hotDur - 0.7;
      if (u > h.period - h.hotDur) h.mode = "hot";
      else if (u > warnAt) h.mode = "warn";
      else h.mode = "idle";
      if (h.mode !== "hot") continue;
      for (j = 0; j < state.players.length; j++) {
        p = state.players[j];
        if (p.down) continue;
        dx = p.x - h.x;
        dy = p.y - h.y;
        if (dx * dx + dy * dy < (h.r - 4) * (h.r - 4)) hurtPlayer(state, p, 6, ev, h.x, h.y);
      }
    }
  }

  function updateDrops(state, dt, ev) {
    var i, j, d, p, dx, dy, live = [];
    for (i = 0; i < state.drops.length; i++) {
      d = state.drops[i];
      d.t += dt;
      var taken = 0;
      for (j = 0; j < state.players.length; j++) {
        p = state.players[j];
        if (p.down) continue;
        dx = p.x - d.x;
        dy = p.y - d.y;
        if (dx * dx + dy * dy < 32 * 32) {
          taken = 1;
          if (d.kind === "heart") healPlayer(state, p, 36, ev);
          else if (d.kind === "boots") p.speedT = 5.2;
          else {
            p.powerT = 6;
            p.sq = 1.2;
          }
          p.score += 6;
          burst(state, d.x, d.y, 6, 90, 0.4, "star");
          state.stats.picks += 1;
          ev.push("pickup");
          break;
        }
      }
      if (!taken && d.t < d.life) live.push(d);
    }
    state.drops = live;
    var props = [];
    for (i = 0; i < state.props.length; i++) if (state.props[i].hp > 0) props.push(state.props[i]);
    state.props = props;
  }

  function reviveTick(state, dt, ev) {
    var i, j, a, b, dx, dy, near, rate;
    if (state.players.length < 2) return;
    for (i = 0; i < state.players.length; i++) {
      a = state.players[i];
      if (!a.down) {
        a.revive = 0;
        continue;
      }
      near = 0;
      for (j = 0; j < state.players.length; j++) {
        b = state.players[j];
        if (b === a || b.down) continue;
        dx = b.x - a.x;
        dy = b.y - a.y;
        if (dx * dx + dy * dy < 78 * 78) near = 1;
      }
      if (near) {
        rate = a.haste > 0 ? 1 / 0.7 : 1 / 1.5;
        a.revive += dt * rate;
      } else a.revive -= dt * 0.35;
      if (a.revive < 0) a.revive = 0;
      if (a.revive > 1) a.revive = 1;
      if (a.revive >= 1) {
        var saver = null;
        var saverD = 1e9;
        var sd;
        for (j = 0; j < state.players.length; j++) {
          b = state.players[j];
          if (b === a || b.down) continue;
          dx = b.x - a.x;
          dy = b.y - a.y;
          sd = Math.sqrt(dx * dx + dy * dy);
          if (sd < 78 && sd < saverD) {
            saverD = sd;
            saver = b;
          }
        }
        if (saver) saver.saves = (saver.saves || 0) + 1;
        reviveNow(state, a, ev);
      }
    }
  }

  function spawnBoons(state) {
    var kinds = ["boots", "power", "heart"];
    var xs = [190, 480, 770];
    var i;
    state.boons = [];
    for (i = 0; i < 3; i++) {
      state.boons.push({ kind: kinds[i], x: xs[i], y: 430 });
    }
  }

  function claimBoons(state, ev) {
    var i, j, b, p, dx, dy;
    if (!state.boons) return;
    for (i = 0; i < state.boons.length; i++) {
      b = state.boons[i];
      for (j = 0; j < state.players.length; j++) {
        p = state.players[j];
        if (p.down || p.boonLv === state.level) continue;
        dx = p.x - b.x;
        dy = p.y - b.y;
        if (dx * dx + dy * dy > 42 * 42) continue;
        p.boonLv = state.level;
        if (b.kind === "boots") p.swift = (p.swift || 0) + 1;
        else if (b.kind === "power") p.relic = (p.relic || 0) + 1;
        else {
          if (!p.heart) p.heart = Math.round(p.maxHp / (p.pips || 5));
          p.pips = (p.pips || 5) + 1;
          p.maxHp += p.heart;
          p.hp += p.heart;
          if (p.hp > p.maxHp) p.hp = p.maxHp;
          floatNum(state, p.x, p.y - 46, p.heart, 0, 1);
          ev.push("heal");
        }
        state.fx.push({ k: "heartpop", x: b.x, y: b.y - 28, t: 0, life: 0.7 });
        burst(state, b.x, b.y - 10, 8, 110, 0.5, "star");
        ev.push("boon");
      }
    }
  }

  function doorTouched(state) {
    var i, p;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.down) continue;
      if (p.y < 188 && p.x > 414 && p.x < 546) return 1;
    }
    return 0;
  }

  function advance(state, ev) {
    state.level += 1;
    reposition(state);
    spawnLevel(state);
    state.grace = 0.75;
    if (state.level >= 3) {
      state.phase = "bossintro";
      state.phaseT = 0;
      burst(state, 700, 200, 8, 40, 0.6, "star");
      ev.push("boss");
    } else {
      state.phase = "fight";
      state.phaseT = 0;
      ev.push("go");
    }
  }

  function mvpIndex(state) {
    var i, best = 0, score = -1;
    for (i = 0; i < state.players.length; i++) {
      if ((state.players[i].score || 0) > score) {
        score = state.players[i].score || 0;
        best = i;
      }
    }
    return best;
  }

  function celebrate(state) {
    var i, c;
    var cols = [0, 1, 2, 3, 4];
    state.mvp = mvpIndex(state);
    for (i = 0; i < 40; i++) {
      c = cols[i % cols.length];
      state.fx.push({
        k: "conf",
        x: 70 + (i * 43) % 820,
        y: 30 + (i % 8) * 48,
        vx: (i % 5) * 18 - 36,
        vy: 36 + (i % 4) * 24,
        t: 0,
        life: 2.8,
        c: c,
        r: 6
      });
    }
    burst(state, 480, 180, 12, 140, 1.1, "coin");
  }

  function endIfEmpty(state, ev) {
    if (state.players.length) return 0;
    if (state.phase === "victory" || state.phase === "defeat" || state.phase === "lobby") return 0;
    state.phase = "defeat";
    state.phaseT = 0;
    ev.push("lose");
    return 1;
  }

  function step(state, dt, controls) {
    var ev = [];
    var i, up, skip;
    if (!state || state.phase === "lobby") return ev;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    if (state.hold > 0) {
      skip = state.hold < dt ? state.hold : dt;
      state.hold -= skip;
      dt -= skip;
      decayFx(state, skip * 0.4);
      if (dt <= 0) return ev;
    }
    state.time += dt;
    state.phaseT += dt;
    if (state.grace > 0) state.grace -= dt;
    state.shake -= dt * 18;
    if (state.shake < 0) state.shake = 0;
    state.comboT -= dt;
    if (state.comboT <= 0) {
      state.comboT = 0;
      state.combo = 0;
    }
    state.glow -= dt;
    if (state.glow < 0) state.glow = 0;
    decayFx(state, dt);
    if (state.phase === "victory" || state.phase === "defeat") return ev;
    if (endIfEmpty(state, ev)) return ev;

    if (state.phase === "ready") {
      movePlayers(state, dt, controls, false, ev);
      separate(state.players, 42);
      for (i = 0; i < state.players.length; i++) clampBody(state.players[i], 18);
      if (state.phaseT >= 3) {
        reposition(state);
        spawnLevel(state);
        state.phase = "fight";
        state.phaseT = 0;
        state.grace = 0.85;
        ev.push("go");
      }
      return ev;
    }
    if (state.phase === "bossintro") {
      movePlayers(state, dt, controls, false, ev);
      separate(state.players, 42);
      for (i = 0; i < state.players.length; i++) clampBody(state.players[i], 18);
      if (state.phaseT >= 3.2) {
        state.phase = "fight";
        state.phaseT = 0;
        state.grace = 0.7;
      }
      return ev;
    }
    if (state.phase === "clear") {
      movePlayers(state, dt, controls, false, ev);
      claimBoons(state, ev);
      separate(state.players, 42);
      for (i = 0; i < state.players.length; i++) clampBody(state.players[i], 18);
      if (state.phaseT > 0.55 && doorTouched(state)) advance(state, ev);
      return ev;
    }

    movePlayers(state, dt, controls, true, ev);
    updateFoes(state, dt, ev);
    updateShots(state, dt, ev);
    updateZones(state, dt, ev);
    updateHazards(state, dt, ev);
    updateDrops(state, dt, ev);
    reviveTick(state, dt, ev);
    separate(state.players, 40);
    separate(state.foes, 36);
    for (i = 0; i < state.players.length; i++) if (!state.players[i].down) clampBody(state.players[i], 18);

    if (state.phase === "defeat") return ev;
    if (!state.foes.length && state.phase === "fight") {
      if (state.level >= 3) {
        state.phase = "victory";
        state.phaseT = 0;
        state.mvp = mvpIndex(state);
        celebrate(state);
        ev.push("win");
      } else {
        state.phase = "clear";
        state.phaseT = 0;
        checkpoint(state, ev);
        spawnBoons(state);
        burst(state, 480, 270, 14, 140, 0.7, "star");
        ev.push("clear");
      }
      return ev;
    }

    up = livingCount(state);
    if (!up) {
      state.downT += dt;
      if (state.downT > 1.05) {
        state.phase = "defeat";
        state.phaseT = 0;
        ev.push("lose");
      }
    } else state.downT = 0;
    return ev;
  }

  function dist(ax, ay, bx, by) {
    var dx = ax - bx;
    var dy = ay - by;
    return Math.sqrt(dx * dx + dy * dy) || 1;
  }

  function steer(c, px, py, tx, ty, stop) {
    var dx = tx - px;
    var dy = ty - py;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (d <= stop) return d;
    c.x = dx / d;
    c.y = dy / d;
    return d;
  }

  function bot(state) {
    var out = {};
    var i, j, p, c, f, best, bestD, d, ghost, ghostD, boss, pr, drop, h;
    var dx, dy, reviver, revD, rd;
    if (!state) return out;
    boss = null;
    for (i = 0; i < state.foes.length; i++) {
      if (state.foes[i].kind === "boss" && state.foes[i].hp > 0) boss = state.foes[i];
    }
    reviver = "";
    revD = 1e12;
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      if (p.down) continue;
      for (j = 0; j < state.players.length; j++) {
        if (!state.players[j].down || state.players[j] === p) continue;
        rd = dist(p.x, p.y, state.players[j].x, state.players[j].y);
        if (p.cls === 3) rd *= 0.45;
        if (rd < revD) {
          revD = rd;
          reviver = p.id;
        }
      }
    }
    for (i = 0; i < state.players.length; i++) {
      p = state.players[i];
      c = { x: 0, y: 0, atk: 0, ab: 0 };
      out[p.id] = c;
      if (p.down) continue;
      if (state.phase === "clear") {
        if (p.boonLv !== state.level && state.boons && state.boons.length) {
          var pedestal = state.boons[i % state.boons.length];
          steer(c, p.x, p.y, pedestal.x, pedestal.y, 16);
        } else steer(c, p.x, p.y, 480, 150, 8);
        continue;
      }
      if (boss && boss.slamT > 0.02) {
        d = dist(p.x, p.y, boss.x, boss.y);
        if (d < boss.slamR + 30) {
          c.x = (p.x - boss.x) / d;
          c.y = (p.y - boss.y) / d;
          if (p.cls === 0 || p.cls === 2) c.ab = 1;
          continue;
        }
      }
      for (j = 0; j < state.hazards.length; j++) {
        h = state.hazards[j];
        if (h.mode === "idle") continue;
        d = dist(p.x, p.y, h.x, h.y);
        if (d < h.r + 18) {
          c.x = (p.x - h.x) / d;
          c.y = (p.y - h.y) / d;
          break;
        }
      }
      if (c.x || c.y) continue;
      if (p.id === reviver) {
        ghost = null;
        ghostD = 1e12;
        for (j = 0; j < state.players.length; j++) {
          if (!state.players[j].down) continue;
          d = dist(p.x, p.y, state.players[j].x, state.players[j].y);
          if (d < ghostD) {
            ghostD = d;
            ghost = state.players[j];
          }
        }
        if (ghost) {
          d = steer(c, p.x, p.y, ghost.x, ghost.y, 36);
          if (p.cls === 3 && d < 150 && p.abCd <= 0) c.ab = 1;
          continue;
        }
      }
      if (state.phaseT < 2.4 || state.level >= 3) {
        pr = null;
        bestD = 170;
        for (j = 0; j < state.props.length; j++) {
          d = dist(p.x, p.y, state.props[j].x, state.props[j].y);
          if (d < bestD) {
            bestD = d;
            pr = state.props[j];
          }
        }
        if (pr && (state.phaseT < 2.2 || bestD < 88)) {
          d = steer(c, p.x, p.y, pr.x, pr.y, 28);
          if (d < p.range * 0.7 || d < 56) c.atk = 1;
          continue;
        }
      }
      drop = null;
      bestD = 130;
      for (j = 0; j < state.drops.length; j++) {
        d = dist(p.x, p.y, state.drops[j].x, state.drops[j].y);
        if (d < bestD) {
          bestD = d;
          drop = state.drops[j];
        }
      }
      if (drop) {
        steer(c, p.x, p.y, drop.x, drop.y, 8);
        continue;
      }
      best = null;
      bestD = 1e12;
      for (j = 0; j < state.foes.length; j++) {
        f = state.foes[j];
        if (f.hp <= 0) continue;
        if (f.wind > 0.2) {
          d = dist(p.x, p.y, f.x, f.y);
          if (d < 100) {
            c.x = (p.x - f.x) / d;
            c.y = (p.y - f.y) / d;
            best = null;
            break;
          }
        }
        d = dist(p.x, p.y, f.x, f.y);
        if (f.kind === "boss") d -= 40;
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
      if (c.x || c.y) continue;
      if (!best) continue;
      d = steer(c, p.x, p.y, best.x, best.y, p.cls === 1 ? 150 : 48);
      if (p.cls === 1) {
        if (d < 340) c.atk = 1;
        if (d < 160 && p.abCd <= 0) c.ab = 1;
      } else {
        if (d < p.range) c.atk = 1;
        if (p.cls === 0 && d < 170 && d > 50 && p.abCd <= 0) c.ab = 1;
        if (p.cls === 2 && d < 210 && d > 60 && p.abCd <= 0) c.ab = 1;
        if (p.cls === 3 && p.hp < p.maxHp * 0.72 && p.abCd <= 0) c.ab = 1;
      }
      if (boss && boss.stun > 0.2 && p.cls !== 1) {
        steer(c, p.x, p.y, boss.x, boss.y, 46);
        c.atk = 1;
      }
    }
    return out;
  }

  root.DungeonEngine = {
    W: W,
    H: H,
    STATS: STATS,
    create: create,
    start: start,
    syncPlayers: syncPlayers,
    step: step,
    bot: bot
  };
})(window);
