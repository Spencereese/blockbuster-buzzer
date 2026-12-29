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
    ctx.fillStyle = "#2a1c16";
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(240, 180, 41, 0.55)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(eng().CX, eng().CY, sim.radius + 28, 0, Math.PI * 2);
    ctx.stroke();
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
      ctx.strokeStyle = "rgba(255, 244, 220, 0.55)";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(eng().CX, eng().CY, Math.max(20, sim.radius - 10), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function orbWord(kind) {
    if (kind === "heavy") return "HEAVY";
    if (kind === "turbo") return "TURBO";
    return "BLAST";
  }

  function orbInk(kind) {
    if (kind === "heavy") return "#d5d8e0";
    if (kind === "turbo") return "#7af0ff";
    return "#e7c6ff";
  }

  function drawOrb(ctx, orb) {
    var pulse = 1 + Math.sin(orb.t * 6) * 0.08;
    var word = orbWord(orb.kind);
    var bw;
    ctx.save();
    ctx.translate(orb.x, orb.y);
    ctx.scale(pulse, pulse);
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fillStyle = orb.kind === "heavy" ? "rgba(210, 214, 224, 0.28)" : orb.kind === "turbo" ? "rgba(80, 220, 255, 0.32)" : "rgba(210, 140, 255, 0.32)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fillStyle = orb.kind === "heavy" ? "rgba(180, 186, 198, 0.45)" : orb.kind === "turbo" ? "rgba(58, 208, 255, 0.4)" : "rgba(208, 124, 255, 0.42)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    if (orb.kind === "heavy") ctx.fillStyle = "#9aa0ae";
    else if (orb.kind === "turbo") ctx.fillStyle = "#3ad0ff";
    else ctx.fillStyle = "#c56bff";
    ctx.fill();
    ctx.strokeStyle = "#fff6ea";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#1a1020";
    if (orb.kind === "heavy") {
      ctx.fillRect(-11, -2, 22, 11);
      ctx.fillRect(-4, -14, 8, 12);
    } else if (orb.kind === "turbo") {
      ctx.beginPath();
      ctx.moveTo(-2, -14);
      ctx.lineTo(9, -1);
      ctx.lineTo(2, -1);
      ctx.lineTo(5, 14);
      ctx.lineTo(-9, 1);
      ctx.lineTo(-2, 1);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, -2, 8, 0, Math.PI * 2);
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -2, 15, 0.3, 2.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3, 8);
      ctx.lineTo(0, 16);
      ctx.lineTo(3, 8);
      ctx.fill();
    }
    ctx.font = "800 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    bw = ctx.measureText(word).width + 16;
    ctx.fillStyle = "#12080c";
    rr(ctx, -bw / 2, 30, bw, 20, 8);
    ctx.fill();
    ctx.strokeStyle = orbInk(orb.kind);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff6ea";
    ctx.fillText(word, 0, 40);
    ctx.restore();
  }

  function tagBox(a) {
    return {
      l: a.x - a.w / 2,
      r: a.x + a.w / 2,
      t: a.y - a.h / 2,
      b: a.y + a.h / 2
    };
  }

  function tagsHit(a, b) {
    var A = tagBox(a);
    var B = tagBox(b);
    return A.l < B.r + 4 && A.r + 4 > B.l && A.t < B.b + 3 && A.b + 3 > B.t;
  }

  function layoutTags(ctx, players, orbs) {
    var items = [];
    var blocks = [];
    var i, j, pass, p, label, a, b, dx, dy, push, dist, need, block, overlapX, overlapY;
    ctx.font = "800 14px sans-serif";
    for (i = 0; i < players.length; i++) {
      p = players[i];
      label = String(p.name || "");
      items.push({
        p: p,
        x: p.x,
        y: p.y - 50,
        w: ctx.measureText(label).width + 18,
        h: 20,
        label: label
      });
    }
    for (i = 0; i < (orbs || []).length; i++) {
      if (orbs[i].taken) continue;
      blocks.push({ x: orbs[i].x, y: orbs[i].y + 6, r: 62 });
    }
    blocks.push({ x: 210, y: 70, r: 118 });
    blocks.push({ x: 900, y: 58, r: 46 });
    for (pass = 0; pass < 14; pass++) {
      for (i = 0; i < items.length; i++) {
        for (j = i + 1; j < items.length; j++) {
          a = items[i];
          b = items[j];
          if (!tagsHit(a, b)) continue;
          dx = b.x - a.x;
          dy = b.y - a.y;
          overlapX = (a.w + b.w) / 2 + 6 - Math.abs(dx);
          overlapY = (a.h + b.h) / 2 + 4 - Math.abs(dy);
          if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
            a.x -= 14;
            b.x += 14;
            a.y -= 8;
            b.y += 8;
            continue;
          }
          if (overlapY > 0 && (overlapX <= 0 || overlapY <= overlapX || Math.abs(dy) >= Math.abs(dx) * 0.45)) {
            push = Math.max(8, overlapY / 2 + 2);
            if (dy >= 0) { a.y -= push; b.y += push; }
            else { a.y += push; b.y -= push; }
          } else {
            push = Math.max(8, overlapX / 2 + 2);
            if (dx >= 0) { a.x -= push; b.x += push; }
            else { a.x += push; b.x -= push; }
          }
        }
      }
      for (i = 0; i < items.length; i++) {
        a = items[i];
        for (j = 0; j < blocks.length; j++) {
          block = blocks[j];
          dx = a.x - block.x;
          dy = a.y - block.y;
          dist = Math.sqrt(dx * dx + dy * dy);
          need = block.r + Math.max(a.w, a.h) * 0.5;
          if (dist >= need) continue;
          if (dist < 1) {
            dx = a.x - eng().CX;
            dy = a.y - eng().CY;
            dist = Math.sqrt(dx * dx + dy * dy) || 1;
          }
          push = need - dist + 4;
          a.x += dx / dist * push;
          a.y += dy / dist * push;
        }
        if (a.x < 28) a.x = 28;
        if (a.x > W - 28) a.x = W - 28;
        if (a.y < 96) a.y = 96;
        if (a.y > H - 36) a.y = H - 36;
      }
    }
    return items;
  }

  function drawTags(ctx, players, lead, orbs) {
    var items = layoutTags(ctx, players, orbs);
    var i, item;
    for (i = 0; i < items.length; i++) {
      item = items[i];
      ctx.globalAlpha = item.p.alive === false ? 0.4 : 1;
      nameLabel(ctx, item.label, item.x, item.y);
      ctx.globalAlpha = 1;
    }
  }

  function ordinal(n) {
    var v = n % 100;
    if (v >= 11 && v <= 13) return n + "th";
    v = n % 10;
    if (v === 1) return n + "st";
    if (v === 2) return n + "nd";
    if (v === 3) return n + "rd";
    return n + "th";
  }

  function standings(sim) {
    var list = [];
    var i, place;
    for (i = 0; i < sim.players.length; i++) list.push(sim.players[i]);
    list.sort(function (a, b) {
      var d = (b.wins || 0) - (a.wins || 0);
      if (d) return d;
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return 0;
    });
    place = 1;
    for (i = 0; i < list.length; i++) {
      if (i > 0 && (list[i].wins || 0) !== (list[i - 1].wins || 0)) place = i + 1;
      list[i].place = place;
    }
    return list;
  }

  function drawFighter(ctx, p, lead) {
    var col = colorOf(p.color);
    var i, tr, rad;
    if (!p.alive) {
      ctx.globalAlpha = 0.35;
    }
    for (i = 0; i < p.trail.length; i++) {
      tr = p.trail[i];
      rad = tr.dash ? 13 : 10;
      ctx.globalAlpha = (p.alive ? (tr.dash ? 0.42 : 0.18) : 0.08) * ((i + 1) / p.trail.length);
      ctx.fillStyle = col.hex;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, rad, 0, Math.PI * 2);
      ctx.fill();
      if (tr.dash) {
        ctx.globalAlpha = 0.28 * ((i + 1) / p.trail.length);
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 18, 0, Math.PI * 2);
        ctx.fill();
      }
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
    if (p.grace > 0 && p.alive) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 236, 190, 0.18)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 244, 220, 0.85)";
      ctx.lineWidth = 3;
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
    if (lead && lead.id === p.id && p.alive) {
      crown(ctx, p.x, p.y - 20, 0.72);
    }
    ctx.globalAlpha = 1;
  }

  function drawHud(ctx, sim) {
    var i, p, lead, remain, t, pipX, n, w, col;
    n = sim.players.length;
    w = Math.max(420, 48 + n * 78);
    ctx.fillStyle = "rgba(12, 8, 10, 0.88)";
    rr(ctx, 14, 8, w, 128, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(240, 180, 41, 0.7)";
    ctx.lineWidth = 3;
    rr(ctx, 14, 8, w, 128, 16);
    ctx.stroke();
    ctx.fillStyle = "#ffe7b0";
    ctx.font = "800 24px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText((eng().ARENA_NAMES[sim.arena] || "Ring") + "   Round " + sim.round + "/" + (sim.maxRounds || 5), 28, 38);
    lead = eng().leaderOf(sim);
    for (i = 0; i < sim.players.length; i++) {
      p = sim.players[i];
      col = colorOf(p.color);
      pipX = 48 + i * 78;
      ctx.fillStyle = col.hex;
      ctx.beginPath();
      ctx.arc(pipX, 78, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#fff4e8";
      ctx.stroke();
      ctx.fillStyle = "#fff4e8";
      ctx.font = "800 28px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(p.wins), pipX, 122);
    }
    remain = Math.max(0, sim.roundLen - sim.time);
    t = sim.phase === "fight" ? remain / sim.roundLen : 1;
    ctx.strokeStyle = "#3a2a22";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(900, 58, 36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#f0b429";
    ctx.beginPath();
    ctx.arc(900, 58, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
    ctx.stroke();
    ctx.fillStyle = "#fff4e8";
    ctx.font = "800 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sim.phase === "fight" ? String(Math.ceil(remain)) : "", 900, 66);

    ctx.fillStyle = "rgba(12, 8, 10, 0.82)";
    rr(ctx, 16, 492, 268, 36, 10);
    ctx.fill();
    for (i = 0; i < (sim.maxRounds || 5); i++) {
      ctx.beginPath();
      ctx.arc(40 + i * 28, 510, 10, 0, Math.PI * 2);
      ctx.fillStyle = i < sim.round ? "#f0b429" : "#5a4638";
      ctx.fill();
    }
    ctx.fillStyle = "#ffe7b0";
    ctx.font = "800 18px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Best of " + (sim.maxRounds || 5), 184, 516);
    if (sim.phase !== "lobby") {
      var leads = eng().leadersOf(sim);
      if (leads.length === 1) {
        ctx.fillStyle = "#ffe7b0";
        ctx.textAlign = "right";
        ctx.font = "800 18px sans-serif";
        ctx.fillText("Leader: " + leads[0].name, 944, 516);
      } else if (leads.length > 1) {
        ctx.fillStyle = "#ffe7b0";
        ctx.textAlign = "right";
        ctx.font = "800 18px sans-serif";
        var tied = "Tied: " + eng().joinAmp(leads);
        if (tied.length > 28) tied = tied.substring(0, 27) + "...";
        ctx.fillText(tied, 944, 516);
      }
    }
  }

  function findWinner(sim) {
    var i;
    if (!sim || !sim.winner) return null;
    for (i = 0; i < sim.players.length; i++) if (sim.players[i].name === sim.winner) return sim.players[i];
    return null;
  }

  function drawRoundWin(ctx, sim) {
    var win = findWinner(sim);
    var col = win ? colorOf(win.color) : { hex: "#f0b429", dark: "#a36d00", ink: "#2c1c04" };
    var age = Math.max(0, 3.4 - (sim.phaseT || 0));
    var pop = age < 0.28 ? 0.72 + 0.38 * (age / 0.28) : 1;
    var plateW = 560;
    var plateH = 108;
    var label = sim.winner ? sim.winner + " holds the ring" : "Round over";
    if (label.length > 28) label = (sim.winner || "Winner") + " holds the ring";
    ctx.fillStyle = "rgba(8, 4, 6, 0.38)";
    ctx.fillRect(0, 0, W, H);
    if (sim.winFlash > 0) {
      ctx.strokeStyle = "rgba(255, 236, 170, " + Math.min(0.9, sim.winFlash) + ")";
      ctx.lineWidth = 10 + (1 - sim.winFlash) * 18;
      ctx.beginPath();
      ctx.arc(eng().CX, eng().CY, sim.radius + 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (win) {
      ctx.fillStyle = "rgba(255, 236, 170, 0.22)";
      ctx.beginPath();
      ctx.arc(win.x, win.y, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col.hex;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(win.x, win.y, 40, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(eng().CX, eng().CY);
    ctx.scale(pop, pop);
    ctx.fillStyle = col.hex;
    rr(ctx, -plateW / 2, -plateH / 2, plateW, plateH, 18);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#fff4e8";
    ctx.stroke();
    ctx.fillStyle = col.ink;
    ctx.font = "800 32px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (ctx.measureText(label).width > plateW - 36) ctx.font = "800 26px sans-serif";
    ctx.fillText(label, 0, 2);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  function overlay(ctx, sim) {
    var n;
    if (sim.phase === "count") {
      n = Math.ceil(sim.phaseT);
      if (n > 3) n = 3;
      ctx.fillStyle = "rgba(8, 4, 6, 0.28)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff4e8";
      ctx.font = "800 92px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(n > 0 ? String(n) : "GO", eng().CX, eng().CY - 78);
    }
    if (sim.phase === "roundover") drawRoundWin(ctx, sim);
    if (sim.phase === "over") drawVictory(ctx, sim);
    if (sim.flash > 0) {
      ctx.fillStyle = "rgba(255, 244, 220, " + (sim.flash * 0.45) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawVictory(ctx, sim) {
    var rows = standings(sim);
    var rowH = 28;
    var block = 108 + rows.length * rowH + 36;
    var top = Math.max(86, (H - block) / 2);
    var i, row, y, col;
    ctx.fillStyle = "rgba(8, 4, 6, 0.72)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#1a1014";
    rr(ctx, 230, top, 500, block, 18);
    ctx.fill();
    ctx.strokeStyle = "#f0c14a";
    ctx.lineWidth = 3;
    ctx.stroke();
    crown(ctx, eng().CX, top + 24, 1.15);
    ctx.fillStyle = "#ffe7b0";
    ctx.font = "800 36px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.font = (eng().leadersOf(sim).length > 1 ? "800 28px sans-serif" : "800 36px sans-serif");
    ctx.fillText(eng().matchHeadline(sim), eng().CX, top + 78);
    y = top + 108;
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      col = colorOf(row.color);
      ctx.fillStyle = i % 2 === 0 ? "rgba(255, 244, 232, 0.06)" : "rgba(255, 244, 232, 0)";
      ctx.fillRect(250, y - 18, 460, rowH);
      ctx.beginPath();
      ctx.arc(286, y - 4, 7, 0, Math.PI * 2);
      ctx.fillStyle = col.hex;
      ctx.fill();
      ctx.fillStyle = "#ffe7b0";
      ctx.font = "800 18px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(ordinal(row.place), 304, y + 2);
      ctx.fillStyle = "#fff4e8";
      ctx.fillText(row.name, 360, y + 2);
      ctx.textAlign = "right";
      ctx.fillText(String(row.wins || 0), 692, y + 2);
      y += rowH;
    }
    ctx.fillStyle = "#fff4e8";
    ctx.font = "700 16px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Best of " + (sim.maxRounds || 5) + "  ·  Game Night Cup updated", eng().CX, top + block - 16);
  }

  function frame(ctx, sim) {
    var i, lead, spark;
    drawArena(ctx, sim);
    for (i = 0; i < sim.waves.length; i++) {
      if (sim.waves[i].power) {
        ctx.strokeStyle = "rgba(255, 214, 90, " + Math.max(0, sim.waves[i].t * 1.8) + ")";
        ctx.lineWidth = 7;
      } else if (sim.waves[i].dash || sim.waves[i].fall) {
        ctx.strokeStyle = colorOf(sim.waves[i].col || 0).hex;
        ctx.globalAlpha = Math.max(0, sim.waves[i].t * 2.2);
        ctx.lineWidth = sim.waves[i].fall ? 10 : 5;
      } else {
        ctx.strokeStyle = "rgba(220, 180, 255, " + sim.waves[i].t * 1.6 + ")";
        ctx.lineWidth = 4;
      }
      ctx.beginPath();
      ctx.arc(sim.waves[i].x, sim.waves[i].y, sim.waves[i].r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (i = 0; i < sim.orbs.length; i++) if (!sim.orbs[i].taken) drawOrb(ctx, sim.orbs[i]);
    lead = eng().leaderOf(sim);
    for (i = 0; i < sim.players.length; i++) drawFighter(ctx, sim.players[i], lead);
    drawTags(ctx, sim.players, lead, sim.orbs);
    for (i = 0; i < sim.sparks.length; i++) {
      spark = sim.sparks[i];
      ctx.globalAlpha = Math.max(0, spark.t / spark.life);
      if (spark.kind === "banner") {
        ctx.font = "800 22px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#1a1020";
        ctx.strokeText(spark.word || "", spark.x, spark.y);
        ctx.fillStyle = "#fff6ea";
        ctx.fillText(spark.word || "", spark.x, spark.y);
        ctx.textBaseline = "alphabetic";
      } else if (spark.kind === "power" || spark.kind === "cheer") {
        ctx.fillStyle = spark.kind === "cheer" ? "#ffe56a" : "#ffe56a";
        ctx.beginPath();
        ctx.arc(spark.x, spark.y, spark.kind === "cheer" ? 5 : 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (spark.kind === "hit") {
        ctx.fillStyle = "#fff4e8";
        ctx.fillRect(spark.x, spark.y, 4, 4);
        ctx.fillStyle = "#f0b429";
        ctx.fillRect(spark.x + 2, spark.y - 2, 3, 3);
      } else if (spark.kind === "fall" || spark.kind === "splash" || spark.kind === "ko") {
        ctx.fillStyle = spark.kind === "splash" ? "#9fd4ea" : spark.kind === "fall" ? "#ffe7b0" : "#fff4e8";
        ctx.beginPath();
        ctx.arc(spark.x, spark.y, spark.kind === "fall" ? 5 * (spark.t / spark.life) : 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = spark.kind === "boing" ? "#ffe56a" : spark.kind === "meteor" ? "#ff7a2a" : "#fff4e8";
        ctx.fillRect(spark.x, spark.y, 3, 3);
      }
      ctx.globalAlpha = 1;
    }
    overlay(ctx, sim);
    drawHud(ctx, sim);
  }

  function lobby(ctx, roster, t) {
    var i, a, dummy, bodies, fighter;
    dummy = { arena: "stone", radius: 188, time: t, tiles: [], bumps: [], meteors: [], waves: [], orbs: [], sparks: [], players: [], round: 1, roundLen: 24, phase: "lobby", flash: 0 };
    bodies = [];
    drawStone(ctx, dummy);
    for (i = 0; i < roster.length; i++) {
      a = t * 0.6 + i;
      fighter = {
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
        grace: 0,
        trail: [],
        wins: 0
      };
      bodies.push(fighter);
      drawFighter(ctx, fighter);
    }
    drawTags(ctx, bodies, null);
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
