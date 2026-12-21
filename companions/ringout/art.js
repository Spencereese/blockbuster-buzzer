/* Ring Out drawing. ES5, canvas only. Drawn shapes, no emoji. */
(function (root) {
  "use strict";

  var E = null;
  var COLORS = [
    { hex: "#ff4d4d", dark: "#9d1c1c", ink: "#3a0909" },
    { hex: "#3aa0ff", dark: "#0d4f8f", ink: "#04182c" },
    { hex: "#3dce6e", dark: "#0d6a32", ink: "#04210f" },
    { hex: "#ffc83d", dark: "#a36d00", ink: "#2c1c04" },
    { hex: "#c084fc", dark: "#6d21a8", ink: "#1e0830" },
    { hex: "#ff8a2a", dark: "#a34800", ink: "#2a1204" },
    { hex: "#2ad4d4", dark: "#0c6a6a", ink: "#042222" },
    { hex: "#ff6aa8", dark: "#a11d58", ink: "#2a0816" }
  ];
  var W = 960;
  var H = 540;

  function eng() {
    if (!E) E = root.RingEngine;
    return E;
  }
  function colorOf(i) {
    var n = COLORS.length;
    var k = i % n;
    if (k < 0) k += n;
    return COLORS[k];
  }
  function rr(ctx, x, y, w, h, r) {
    if (r < 0) r = 0;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function nameLabel(ctx, text, x, y) {
    var label = String(text || "");
    var w, h;
    ctx.font = "800 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    w = ctx.measureText(label).width + 14;
    h = 20;
    ctx.fillStyle = "#12080c";
    rr(ctx, x - w / 2, y - h / 2, w, h, 8);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#12080c";
    ctx.strokeText(label, x, y);
    ctx.fillStyle = "#fff6ea";
    ctx.fillText(label, x, y);
    ctx.textBaseline = "alphabetic";
  }

  function crown(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(-16, 8);
    ctx.lineTo(-18, -6);
    ctx.lineTo(-8, 1);
    ctx.lineTo(0, -12);
    ctx.lineTo(8, 1);
    ctx.lineTo(18, -6);
    ctx.lineTo(16, 8);
    ctx.closePath();
    ctx.fillStyle = "#f0c14a";
    ctx.fill();
    ctx.strokeStyle = "#7a4e08";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#fff3c4";
    ctx.fillRect(-14, 7, 28, 4);
    ctx.restore();
  }

  function drawStone(ctx, sim) {
    var i, a, crack;
    ctx.fillStyle = "#1a1014";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#3a2a22";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#6a5344";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c4b49a";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#8a7058";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    crack = Math.max(0, 1 - sim.radius / 198);
    ctx.strokeStyle = "rgba(90, 40, 28, " + (0.25 + crack * 0.7) + ")";
    ctx.lineWidth = 2;
    for (i = 0; i < 10; i++) {
      a = i / 10 * Math.PI * 2 + sim.time * 0.05;
      ctx.beginPath();
      ctx.moveTo(eng().CX + Math.cos(a) * (sim.radius - 8), eng().CY + Math.sin(a) * (sim.radius - 8));
      ctx.lineTo(eng().CX + Math.cos(a + 0.08) * (sim.radius + 16 + crack * 18), eng().CY + Math.sin(a + 0.08) * (sim.radius + 16 + crack * 18));
      ctx.stroke();
    }
  }

  function drawIce(ctx, sim) {
    var i, x;
    ctx.fillStyle = "#071820";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#9fd4ea";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d7f3ff";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius - 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2;
    for (i = 0; i < 7; i++) {
      x = eng().CX - sim.radius + 24 + i * 28;
      ctx.beginPath();
      ctx.moveTo(x, eng().CY - sim.radius * 0.5);
      ctx.quadraticCurveTo(x + 18, eng().CY, x - 8, eng().CY + sim.radius * 0.55);
      ctx.stroke();
    }
    ctx.strokeStyle = "#7eb8d4";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawTiles(ctx, sim) {
    var i, t, drop;
    ctx.fillStyle = "#07060c";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#1a1220";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 30, 0, Math.PI * 2);
    ctx.fill();
    for (i = 0; i < sim.tiles.length; i++) {
      t = sim.tiles[i];
      if (t.gone) continue;
      drop = t.drop;
      ctx.save();
      ctx.translate(t.x + (t.shake ? Math.sin(sim.time * 40 + i) * 2 : 0), t.y + drop * 18);
      ctx.globalAlpha = 1 - drop * 0.7;
      ctx.fillStyle = drop > 0.4 ? "#6a4030" : "#b9a48a";
      ctx.beginPath();
      ctx.moveTo(0, -t.s);
      ctx.lineTo(t.s * 0.86, -t.s * 0.4);
      ctx.lineTo(t.s * 0.86, t.s * 0.4);
      ctx.lineTo(0, t.s);
      ctx.lineTo(-t.s * 0.86, t.s * 0.4);
      ctx.lineTo(-t.s * 0.86, -t.s * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#5a4634";
      ctx.lineWidth = 2;
      ctx.stroke();
      if (drop > 0.2) {
        ctx.strokeStyle = "#2a1810";
        ctx.beginPath();
        ctx.moveTo(-6, -4);
        ctx.lineTo(4, 8);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawPinball(ctx, sim) {
    var i, b;
    ctx.fillStyle = "#120818";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#2a1840";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3d2460";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f0c14a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius, 0, Math.PI * 2);
    ctx.stroke();
    for (i = 0; i < sim.bumps.length; i++) {
      b = sim.bumps[i];
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 6 + b.glow * 10, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 210, 80, " + (0.18 + b.glow) + ")";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = "#ff5a7a";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x - 4, b.y - 4, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffe7a8";
      ctx.fill();
    }
  }

  function drawLava(ctx, sim) {
    var i, m, pulse;
    ctx.fillStyle = "#1a0806";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#6a180c";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c43a12";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a2418";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ff7a2a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius, 0, Math.PI * 2);
    ctx.stroke();
    for (i = 0; i < 8; i++) {
      pulse = 0.4 + 0.3 * Math.sin(sim.time * 3 + i);
      ctx.fillStyle = "rgba(255, 120, 40, " + pulse + ")";
      ctx.beginPath();
      ctx.arc(eng().CX + Math.cos(i) * (sim.radius + 22), eng().CY + Math.sin(i * 1.3) * (sim.radius + 18), 7, 0, Math.PI * 2);
      ctx.fill();
    }
    for (i = 0; i < sim.meteors.length; i++) {
      m = sim.meteors[i];
      if (m.warn > 0) {
        ctx.strokeStyle = "rgba(255, 70, 50, " + (0.45 + 0.4 * Math.sin(sim.time * 14)) + ")";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 28 + (1.15 - m.warn) * 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 60, 40, 0.18)";
        ctx.fill();
      } else {
        ctx.fillStyle = "#ffb347";
        ctx.beginPath();
        ctx.arc(m.x, m.y, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawArena(ctx, sim) {
    if (sim.arena === "ice") drawIce(ctx, sim);
    else if (sim.arena === "tiles") drawTiles(ctx, sim);
    else if (sim.arena === "pinball") drawPinball(ctx, sim);
    else if (sim.arena === "lava") drawLava(ctx, sim);
    else drawStone(ctx, sim);
    if (sim.arena !== "tiles") {
      ctx.strokeStyle = "rgba(255, 244, 220, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(eng().CX, eng().CY, Math.max(20, sim.radius - 10), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawOrb(ctx, orb) {
    var pulse = 1 + Math.sin(orb.t * 6) * 0.08;
    ctx.save();
    ctx.translate(orb.x, orb.y);
    ctx.scale(pulse, pulse);
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    if (orb.kind === "heavy") ctx.fillStyle = "#8a8f9c";
    else if (orb.kind === "turbo") ctx.fillStyle = "#3ad0ff";
    else ctx.fillStyle = "#d07cff";
    ctx.fill();
    ctx.strokeStyle = "#fff6ea";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#1a1020";
    if (orb.kind === "heavy") {
      ctx.fillRect(-8, -2, 16, 8);
      ctx.fillRect(-3, -10, 6, 8);
    } else if (orb.kind === "turbo") {
      ctx.beginPath();
      ctx.moveTo(-2, -10);
      ctx.lineTo(6, -1);
      ctx.lineTo(1, -1);
      ctx.lineTo(4, 10);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-1, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0.2, 2.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFighter(ctx, p, lead) {
    var col = colorOf(p.color);
    var i, tr;
    if (!p.alive) {
      ctx.globalAlpha = 0.35;
    }
    for (i = 0; i < p.trail.length; i++) {
      tr = p.trail[i];
      ctx.globalAlpha = (p.alive ? 0.18 : 0.08) * (i / p.trail.length);
      ctx.fillStyle = col.hex;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = p.alive ? 1 : 0.35;
    if (p.power === "heavy") {
      ctx.strokeStyle = "#c9ced8";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 30, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.power === "turbo") {
      ctx.strokeStyle = "#7af0ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 28, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.power === "shock") {
      ctx.strokeStyle = "#e0b0ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 28 + Math.sin(Date.now() / 80) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.charge > 0.98 && p.alive) {
      ctx.strokeStyle = "rgba(255, 230, 140, 0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y + 3, 22, 0, Math.PI * 2);
    ctx.fillStyle = col.dark;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
    ctx.fillStyle = p.flash > 0 ? "#fff6ea" : col.hex;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(p.face) * 8, p.y + Math.sin(p.face) * 8, 6, 0, Math.PI * 2);
    ctx.fillStyle = col.ink;
    ctx.fill();
    nameLabel(ctx, p.name, p.x, p.y - 34);
    if (lead && lead.id === p.id && p.alive) crown(ctx, p.x, p.y - 52, 1);
    ctx.globalAlpha = 1;
  }

  function drawHud(ctx, sim) {
    var i, p, x, lead, remain, t;
    ctx.fillStyle = "rgba(12, 8, 10, 0.72)";
    rr(ctx, 16, 12, 280, 78, 12);
    ctx.fill();
    ctx.fillStyle = "#ffe7b0";
    ctx.font = "800 16px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText((eng().ARENA_NAMES[sim.arena] || "Ring") + "  Round " + sim.round + "/5", 28, 36);
    lead = eng().leaderOf(sim);
    for (i = 0; i < sim.players.length; i++) {
      p = sim.players[i];
      ctx.fillStyle = colorOf(p.color).hex;
      ctx.beginPath();
      ctx.arc(34 + i * 32, 62, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff4e8";
      ctx.font = "700 12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(p.wins), 34 + i * 32, 80);
    }
    remain = Math.max(0, sim.roundLen - sim.time);
    t = sim.phase === "fight" ? remain / sim.roundLen : 1;
    ctx.strokeStyle = "#3a2a22";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(900, 52, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#f0b429";
    ctx.beginPath();
    ctx.arc(900, 52, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
    ctx.stroke();
    ctx.fillStyle = "#fff4e8";
    ctx.font = "800 16px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sim.phase === "fight" ? String(Math.ceil(remain)) : "", 900, 58);

    ctx.fillStyle = "rgba(12, 8, 10, 0.7)";
    rr(ctx, 16, 500, 220, 28, 8);
    ctx.fill();
    for (i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(36 + i * 22, 514, 7, 0, Math.PI * 2);
      ctx.fillStyle = i < sim.round ? "#f0b429" : "#5a4638";
      ctx.fill();
    }
    ctx.fillStyle = "#ffe7b0";
    ctx.font = "700 13px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Best of 5", 150, 519);
    if (lead && sim.phase !== "lobby") {
      ctx.fillStyle = "#ffe7b0";
      ctx.textAlign = "right";
      ctx.fillText("Leader: " + lead.name, 944, 519);
    }
  }

  function overlay(ctx, sim) {
    var n;
    if (sim.phase === "count") {
      n = Math.ceil(sim.phaseT);
      if (n > 3) n = 3;
      ctx.fillStyle = "rgba(8, 4, 6, 0.35)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff4e8";
      ctx.font = "800 92px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(n > 0 ? String(n) : "GO", eng().CX, eng().CY + 28);
    }
    if (sim.phase === "roundover") {
      ctx.fillStyle = "rgba(8, 4, 6, 0.45)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffe7b0";
      ctx.font = "800 42px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(sim.winner ? sim.winner + " holds the ring" : "Round over", eng().CX, eng().CY);
    }
    if (sim.phase === "over") {
      ctx.fillStyle = "rgba(8, 4, 6, 0.62)";
      ctx.fillRect(0, 0, W, H);
      crown(ctx, eng().CX, eng().CY - 70, 2.2);
      ctx.fillStyle = "#ffe7b0";
      ctx.font = "800 46px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText((sim.matchWinner || "Winner") + " wins", eng().CX, eng().CY + 10);
      ctx.fillStyle = "#fff4e8";
      ctx.font = "700 20px sans-serif";
      ctx.fillText("Best of 5  ·  Game Night Cup updated", eng().CX, eng().CY + 48);
    }
    if (sim.flash > 0) {
      ctx.fillStyle = "rgba(255, 244, 220, " + (sim.flash * 0.45) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function frame(ctx, sim) {
    var i, lead;
    drawArena(ctx, sim);
    for (i = 0; i < sim.waves.length; i++) {
      ctx.strokeStyle = "rgba(220, 180, 255, " + sim.waves[i].t * 1.6 + ")";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sim.waves[i].x, sim.waves[i].y, sim.waves[i].r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (i = 0; i < sim.orbs.length; i++) if (!sim.orbs[i].taken) drawOrb(ctx, sim.orbs[i]);
    lead = eng().leaderOf(sim);
    for (i = 0; i < sim.players.length; i++) drawFighter(ctx, sim.players[i], lead);
    for (i = 0; i < sim.sparks.length; i++) {
      ctx.globalAlpha = Math.max(0, sim.sparks[i].t / sim.sparks[i].life);
      ctx.fillStyle = sim.sparks[i].kind === "boing" ? "#ffe56a" : sim.sparks[i].kind === "meteor" ? "#ff7a2a" : "#fff4e8";
      ctx.fillRect(sim.sparks[i].x, sim.sparks[i].y, 3, 3);
      ctx.globalAlpha = 1;
    }
    overlay(ctx, sim);
    drawHud(ctx, sim);
  }

  function lobby(ctx, roster, t) {
    var i, a, dummy;
    dummy = { arena: "stone", radius: 188, time: t, tiles: [], bumps: [], meteors: [], waves: [], orbs: [], sparks: [], players: [], round: 1, roundLen: 24, phase: "lobby", flash: 0 };
    drawStone(ctx, dummy);
    ctx.fillStyle = "#ffe7b0";
    ctx.font = "800 28px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Ring Out", eng().CX, 78);
    for (i = 0; i < roster.length; i++) {
      a = t * 0.6 + i;
      drawFighter(ctx, {
        id: roster[i].id,
        name: roster[i].name,
        color: roster[i].color,
        x: eng().CX + Math.cos(a) * 90,
        y: eng().CY + Math.sin(a) * 70,
        face: a,
        alive: true,
        charge: 1,
        power: "",
        flash: 0,
        trail: [],
        wins: 0
      }, null);
    }
  }

  function bust(ctx, av) {
    var col = colorOf(av);
    ctx.clearRect(0, 0, 168, 168);
    ctx.fillStyle = col.dark;
    ctx.beginPath();
    ctx.arc(84, 92, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.hex;
    ctx.beginPath();
    ctx.arc(84, 84, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.ink;
    ctx.beginPath();
    ctx.arc(100, 84, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  root.RingArt = {
    COLORS: COLORS,
    colorOf: colorOf,
    W: W,
    H: H,
    frame: frame,
    lobby: lobby,
    bust: bust,
    crown: crown
  };
})(window);
