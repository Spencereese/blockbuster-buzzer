/* Cartoon drawing for Crypt Quest. ES5, canvas only.
   The boss is Lord Grimskull, a floating cartoon skull with horns, a spiked
   crown, and a smug grin. Saturday-morning villain, nothing graphic.
   Heroes read by silhouette: helmet, pointed hat, hood, halo, cap, or horns. */
(function (root) {
  "use strict";

  var COLORS = [
    { hex: "#ff4b4b", dark: "#9d1c1c", ink: "#3a0909" },
    { hex: "#3aa0ff", dark: "#0d4f8f", ink: "#04182c" },
    { hex: "#3dce6e", dark: "#0d6a32", ink: "#04210f" },
    { hex: "#ffc83d", dark: "#a36d00", ink: "#2c1c04" },
    { hex: "#c084fc", dark: "#6d21a8", ink: "#1e0830" },
    { hex: "#ff8a2a", dark: "#a34800", ink: "#2a1204" },
    { hex: "#2ad4d4", dark: "#0c6a6a", ink: "#042222" },
    { hex: "#ff6aa8", dark: "#a11d58", ink: "#2a0816" }
  ];
  var CLASSES = [
    { name: "Knight", accent: "#d5deee" },
    { name: "Mage", accent: "#8ec5ff" },
    { name: "Rogue", accent: "#5ee08a" },
    { name: "Cleric", accent: "#ffd56a" },
    { name: "Ranger", accent: "#9be07a" },
    { name: "Berserker", accent: "#ff8a4a" }
  ];
  var BOON_COL = {
    chain: "#8fd4ff", frost: "#b9f3ff", boom: "#ffe56a", vamp: "#ff5a6a",
    split: "#c084fc", fire: "#ff8a3d", giant: "#f0c14a", bash: "#d5deee",
    boots: "#5ee08a", power: "#ffe56a", heart: "#ff5a6a", crit: "#ffd56a"
  };
  var W = 960;
  var H = 540;

  function colorOf(i) {
    var n = COLORS.length;
    var k = ((i || 0) % n);
    if (k < 0) k += n;
    return COLORS[k];
  }

  function clsOf(i) {
    var n = i || 0;
    if (n < 0 || n > 5) n = 0;
    return n;
  }

  function rr(ctx, x, y, w, h, r) {
    if (r < 0) r = 0;
    if (w < r * 2) r = w / 2;
    if (h < r * 2) r = h / 2;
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

  function star(ctx, x, y, r, fill) {
    var i, a, b;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    for (i = 0; i < 5; i++) {
      a = -Math.PI / 2 + i * (Math.PI * 2 / 5);
      b = a + Math.PI / 5;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(b) * r * 0.42, Math.sin(b) * r * 0.42);
    }
    ctx.closePath();
    ctx.fillStyle = fill || "#ffe56a";
    ctx.fill();
    ctx.restore();
  }

  function heart(ctx, x, y, s, fill, empty) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(0, 0.35);
    ctx.bezierCurveTo(-0.2, -0.25, -1.05, -0.15, -1.05, 0.45);
    ctx.bezierCurveTo(-1.05, 0.95, -0.45, 1.25, 0, 1.7);
    ctx.bezierCurveTo(0.45, 1.25, 1.05, 0.95, 1.05, 0.45);
    ctx.bezierCurveTo(1.05, -0.15, 0.2, -0.25, 0, 0.35);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (empty) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = "#1a1020";
      ctx.fill();
    }
    ctx.restore();
  }

  function hash(n) {
    n = (n * 1103515245 + 12345) & 0x7fffffff;
    return n;
  }

  function floorColors(theme) {
    if (theme === "sewer") return { a: "#2c6a62", b: "#1f4e49", wall: "#102826", trim: "#8dffb0", ink: "#0c1c1a" };
    if (theme === "lava") return { a: "#6a3024", b: "#431810", wall: "#1c0c08", trim: "#ff8a3d", ink: "#140806" };
    if (theme === "hall") return { a: "#5a2c78", b: "#3c1858", wall: "#1a0c28", trim: "#f0c14a", ink: "#120818" };
    return { a: "#6e5644", b: "#4c3a2e", wall: "#2a1c14", trim: "#e7c27a", ink: "#1a100c" };
  }

  function drawWallRelic(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.ellipse(0, 2, 16, 11, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#2a1814";
    ctx.beginPath();
    ctx.arc(0, 2, 7, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.beginPath();
    ctx.arc(-2.6, 1, 1.3, 0, 6.3);
    ctx.arc(2.6, 1, 1.3, 0, 6.3);
    ctx.fill();
    ctx.restore();
  }

  function torch(ctx, x, y, flick) {
    ctx.fillStyle = "#5a3a22";
    ctx.fillRect(x - 3, y, 6, 22);
    ctx.fillStyle = "rgba(255, 170, 40, " + (0.28 * flick) + ")";
    ctx.beginPath();
    ctx.arc(x, y, 22 * flick, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#ffb703";
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 6, 10 * flick, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    ctx.ellipse(x, y - 4, 3, 5 * flick, 0, 0, 6.3);
    ctx.fill();
  }

  function drawWorld(ctx, theme, time) {
    var pal = floorColors(theme);
    var cols = 16;
    var rows = 9;
    var tw = W / cols;
    var th = H / rows;
    var r, c, n, flick, i;
    ctx.fillStyle = pal.b;
    ctx.fillRect(0, 0, W, H);
    for (r = 1; r < rows - 1; r++) {
      for (c = 1; c < cols - 1; c++) {
        n = hash(r * 31 + c * 17 + (theme === "sewer" ? 3 : theme === "lava" ? 5 : theme === "hall" ? 7 : 1));
        ctx.fillStyle = (n % 3 === 0) ? pal.a : pal.b;
        ctx.fillRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
        if (theme === "crypt" && n % 5 === 0) {
          ctx.fillStyle = "rgba(0,0,0,0.15)";
          ctx.fillRect(c * tw + 8, r * th + 6, tw - 16, 3);
        }
        if (theme === "lava" && n % 4 === 0) {
          ctx.strokeStyle = "rgba(255, 120, 40, 0.45)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(c * tw + 8, r * th + 8);
          ctx.lineTo(c * tw + tw * 0.6, r * th + th * 0.7);
          ctx.stroke();
        }
      }
    }
    ctx.fillStyle = pal.wall;
    ctx.fillRect(0, 0, W, 52);
    ctx.fillRect(0, H - 36, W, 36);
    ctx.fillRect(0, 0, 40, H);
    ctx.fillRect(W - 40, 0, 40, H);
    ctx.fillStyle = pal.trim;
    ctx.fillRect(0, 48, W, 5);
    ctx.fillRect(0, H - 38, W, 4);
    if (theme === "hall") {
      ctx.fillStyle = "#6a2848";
      ctx.fillRect(W / 2 - 54, 58, 108, H - 98);
      ctx.fillStyle = pal.trim;
      ctx.fillRect(W / 2 - 60, 58, 8, H - 98);
      ctx.fillRect(W / 2 + 52, 58, 8, H - 98);
      ctx.fillStyle = "#f7e27a";
      for (i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(W / 2, 86 + i * 70, 5, 0, 6.3);
        ctx.fill();
      }
      ctx.fillStyle = "#2a1240";
      ctx.fillRect(70, 70, 26, 150);
      ctx.fillRect(W - 96, 70, 26, 150);
      ctx.fillStyle = pal.trim;
      ctx.fillRect(66, 64, 34, 8);
      ctx.fillRect(W - 100, 64, 34, 8);
    }
    if (theme === "sewer") {
      ctx.fillStyle = "#163833";
      ctx.fillRect(48, 70, 18, H - 120);
      ctx.fillRect(W - 66, 70, 18, H - 120);
      ctx.fillStyle = "#8aa";
      ctx.fillRect(46, 120, 22, 8);
      ctx.fillRect(W - 68, 200, 22, 8);
      ctx.fillStyle = "rgba(150, 255, 190, 0.35)";
      for (i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(58, 150 + ((time * 40 + i * 50) % 220), 4, 0, 6.3);
        ctx.fill();
      }
    }
    if (theme === "lava") {
      ctx.fillStyle = "#2a120e";
      ctx.fillRect(60, 70, 70, 16);
      ctx.fillRect(W - 130, H - 70, 70, 16);
      drawWallRelic(ctx, 200, 26);
      drawWallRelic(ctx, 480, 22);
      drawWallRelic(ctx, 760, 26);
    }
    if (theme === "crypt") {
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(120, 58, 28, 8);
      ctx.fillRect(W - 148, 58, 28, 8);
    }
    flick = 0.75 + Math.sin(time * 9) * 0.2;
    torch(ctx, 78, 86, flick);
    torch(ctx, W - 78, 86, flick * 0.9);
    if (theme !== "sewer") {
      torch(ctx, 78, H - 70, 1.05 - flick * 0.2);
      torch(ctx, W - 78, H - 70, flick);
    }
  }

  function face(ctx, smile) {
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(-5, -2, 1.7, 0, 6.3);
    ctx.arc(5, -2, 1.7, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-4.4, -2.6, 0.6, 0, 6.3);
    ctx.arc(5.6, -2.6, 0.6, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (smile) ctx.arc(0, 2, 5, 0.15, Math.PI - 0.15);
    else ctx.arc(0, 6, 4, Math.PI + 0.3, -0.3);
    ctx.stroke();
  }

  function drawCrown(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = "#f0c14a";
    ctx.beginPath();
    ctx.moveTo(-18, 10);
    ctx.lineTo(-18, -4);
    ctx.lineTo(-9, 4);
    ctx.lineTo(0, -16);
    ctx.lineTo(9, 4);
    ctx.lineTo(18, -4);
    ctx.lineTo(18, 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#6a4010";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#ff5a6a";
    ctx.beginPath();
    ctx.arc(0, -6, 2.4, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#8ec5ff";
    ctx.beginPath();
    ctx.arc(-10, 0, 2, 0, 6.3);
    ctx.arc(10, 0, 2, 0, 6.3);
    ctx.fill();
    ctx.restore();
  }

  function drawGhostBody(ctx, time) {
    var wob = Math.sin(time * 5) * 3;
    ctx.fillStyle = "rgba(140, 255, 220, 0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "rgba(170, 255, 230, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 22, 20, 6, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "rgba(244, 255, 252, 0.94)";
    ctx.beginPath();
    ctx.moveTo(-16, 8);
    ctx.quadraticCurveTo(-18, -20, 0, -24);
    ctx.quadraticCurveTo(18, -20, 16, 8);
    ctx.quadraticCurveTo(10, 18 + wob, 6, 8);
    ctx.quadraticCurveTo(2, 20 - wob, -2, 8);
    ctx.quadraticCurveTo(-8, 18 + wob, -16, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a4038";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#1a4038";
    ctx.beginPath();
    ctx.ellipse(-5, -6, 3.2, 4, 0, 0, 6.3);
    ctx.ellipse(5, -6, 3.2, 4, 0, 0, 6.3);
    ctx.fill();
  }

  function drawHero(ctx, p, time, skipName) {
    var col = colorOf(p.color);
    var bob = Math.sin(time * 6 + (p._bob || 0)) * (p.down ? 6 : 2.4);
    var sc = p.scale || 1;
    var sq = p.sq || 1;
    var cls = clsOf(p.cls);
    var accent = CLASSES[cls].accent;
    var swing = p.atkT > 0 ? (0.16 - p.atkT) * 8 : 0;
    ctx.save();
    ctx.translate(p.x, p.y + (p._yoff || 0) + bob);
    if (p.powerT > 0 || p.relic > 0) {
      ctx.strokeStyle = "rgba(255, 214, 80, 0.9)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 30 + Math.sin(time * 10) * 2, 0, 6.3);
      ctx.stroke();
      star(ctx, 22, -22, 6, "#ffe56a");
    }
    if (p.kit) {
      var bk = ["chain", "frost", "boom", "vamp", "split", "fire", "giant", "bash", "boots", "power", "heart", "crit"];
      var bi, shown = 0;
      for (bi = 0; bi < bk.length; bi++) {
        if (!p.kit[bk[bi]]) continue;
        ctx.fillStyle = BOON_COL[bk[bi]] || "#ffe56a";
        ctx.beginPath();
        ctx.arc(-22 + shown * 8, -34, 3.4, 0, 6.3);
        ctx.fill();
        shown += 1;
        if (shown >= 6) break;
      }
    }
    if (p.down) {
      ctx.globalAlpha = 0.95;
      ctx.translate(0, -16);
      drawGhostBody(ctx, time);
      ctx.restore();
    } else {
      if (Math.cos(p.face || 0) < 0) ctx.scale(-1, 1);
      ctx.scale(sc * (2 - sq), sc * sq);
      if (p.dashT > 0) ctx.scale(1.18, 0.86);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(0, 22, 16, 6, 0, 0, 6.3);
      ctx.fill();
      if (cls === 0) drawKnight(ctx, col, accent, swing);
      else if (cls === 1) drawMage(ctx, col, accent, swing, time);
      else if (cls === 2) drawRogue(ctx, col, accent, swing);
      else if (cls === 3) drawCleric(ctx, col, accent, swing, time);
      else if (cls === 4) drawRanger(ctx, col, accent, swing);
      else drawBerserker(ctx, col, accent, swing);
      if (p.flash > 0) {
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(0, -4, 26, 0, 6.3);
        ctx.fill();
      }
      ctx.restore();
    }
    if (!skipName && p.name) {
      var label = String(p.name);
      if (label.length > 12) label = label.substring(0, 11) + "...";
      ctx.font = "700 14px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#140c18";
      ctx.fillStyle = "#fff6ea";
      ctx.strokeText(label, p.x, p.y + 40);
      ctx.fillText(label, p.x, p.y + 40);
    }
    if (p.mvp) {
      var hop = Math.sin(time * 4) * 5;
      drawCrown(ctx, p.x, p.y - 72 + hop, 1.7);
    }
  }

  function skinHead(ctx) {
    ctx.fillStyle = "#ffe1c4";
    ctx.beginPath();
    ctx.arc(0, -16, 12, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,120,140,0.45)";
    ctx.beginPath();
    ctx.ellipse(-7, -12, 3, 2, 0, 0, 6.3);
    ctx.ellipse(7, -12, 3, 2, 0, 0, 6.3);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -16);
    face(ctx, true);
    ctx.restore();
  }

  function drawKnight(ctx, col, accent, swing) {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-22, 16);
    ctx.lineTo(-28, -2);
    ctx.lineTo(-8, -6);
    ctx.lineTo(-6, 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = col.hex;
    ctx.beginPath();
    ctx.arc(-16, 4, 5, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = col.hex;
    rr(ctx, -14, -2, 28, 24, 8);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-12, 6, 24, 4);
    skinHead(ctx);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, -18, 13, Math.PI, 0);
    ctx.lineTo(13, -12);
    ctx.lineTo(-13, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1a2430";
    ctx.fillRect(-9, -16, 18, 3);
    ctx.strokeStyle = "#f7f4ee";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(12, 8);
    ctx.lineTo(34 + swing, 6);
    ctx.stroke();
    ctx.fillStyle = "#f7f4ee";
    ctx.beginPath();
    ctx.moveTo(30 + swing, 0);
    ctx.lineTo(42 + swing, 6);
    ctx.lineTo(30 + swing, 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawMage(ctx, col, accent, swing, time) {
    ctx.fillStyle = col.dark;
    ctx.beginPath();
    ctx.moveTo(-16, -2);
    ctx.lineTo(16, -2);
    ctx.lineTo(22, 22);
    ctx.lineTo(-22, 22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-14, 14, 28, 4);
    skinHead(ctx);
    ctx.fillStyle = "#3a2a86";
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.lineTo(0, -48);
    ctx.lineTo(14, -22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    star(ctx, 0, -34, 4, "#ffe56a");
    ctx.strokeStyle = "#6a4a22";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, 4);
    ctx.lineTo(26 + swing, -18 - swing * 0.4);
    ctx.stroke();
    ctx.fillStyle = "#b9f3ff";
    ctx.beginPath();
    ctx.arc(28 + swing, -22 - swing * 0.4, 6 + Math.sin(time * 8) * 1, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.stroke();
  }

  function drawRogue(ctx, col, accent, swing) {
    ctx.fillStyle = "#141820";
    ctx.beginPath();
    ctx.moveTo(-16, -6);
    ctx.quadraticCurveTo(0, -40, 16, -6);
    ctx.lineTo(14, 8);
    ctx.lineTo(-14, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = col.hex;
    rr(ctx, -11, 0, 22, 22, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-8, 8, 16, 3);
    ctx.fillStyle = "#ffe1c4";
    ctx.beginPath();
    ctx.arc(0, -10, 8, 0, 6.3);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(0, -10);
    face(ctx, true);
    ctx.restore();
    ctx.fillStyle = "#f4f7fb";
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, 6);
    ctx.lineTo(24 + swing, -8 - swing);
    ctx.lineTo(22 + swing, -2);
    ctx.lineTo(12, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, 8);
    ctx.lineTo(-26 - swing, -4);
    ctx.lineTo(-22 - swing, 2);
    ctx.lineTo(-8, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawCleric(ctx, col, accent, swing, time) {
    ctx.fillStyle = col.dark;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(18, 0);
    ctx.lineTo(20, 22);
    ctx.lineTo(-20, 22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-16, 16, 32, 4);
    ctx.beginPath();
    ctx.arc(0, 6, 5, 0, 6.3);
    ctx.fill();
    skinHead(ctx);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -36, 12, 4, 0, 0, 6.3);
    ctx.stroke();
    ctx.globalAlpha = 0.35 + Math.sin(time * 4) * 0.1;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(0, -36, 12, 4, 0, 0, 6.3);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#6a4a22";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(12, 6);
    ctx.lineTo(24 + swing, -8 - swing);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(26 + swing, -12 - swing, 7, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawRanger(ctx, col, accent, swing) {
    ctx.fillStyle = "#2d5a32";
    ctx.beginPath();
    ctx.moveTo(-16, -2);
    ctx.lineTo(16, -2);
    ctx.lineTo(18, 22);
    ctx.lineTo(-18, 22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = col.hex;
    rr(ctx, -12, 0, 24, 20, 8);
    ctx.fill();
    ctx.stroke();
    skinHead(ctx);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-16, -18);
    ctx.quadraticCurveTo(0, -40, 18, -16);
    ctx.lineTo(10, -14);
    ctx.quadraticCurveTo(0, -28, -10, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#6a4a22";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(18, 2, 16, -1.1, 1.1);
    ctx.stroke();
    ctx.strokeStyle = "#f4f1ea";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(18, -14);
    ctx.lineTo(34 + swing, 2);
    ctx.stroke();
  }

  function drawBerserker(ctx, col, accent, swing) {
    ctx.fillStyle = col.dark;
    rr(ctx, -16, -2, 32, 24, 8);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = col.hex;
    ctx.fillRect(-10, 6, 20, 5);
    skinHead(ctx);
    ctx.fillStyle = "#5a2010";
    ctx.beginPath();
    ctx.moveTo(-14, -20);
    ctx.lineTo(-8, -34);
    ctx.lineTo(0, -22);
    ctx.lineTo(8, -36);
    ctx.lineTo(14, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(14, 4);
    ctx.lineTo(28 + swing, -18);
    ctx.lineTo(40 + swing, -8);
    ctx.lineTo(22, 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function telegraph(ctx, x, y, r, hot) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(x, y + 6, r * 0.92, r * 0.42, 0, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = hot ? "rgba(255, 70, 50, 0.95)" : "rgba(255, 196, 60, 0.95)";
    ctx.lineWidth = hot ? 5 : 3;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, r * 0.92, r * 0.42, 0, 0, 6.3);
    ctx.stroke();
    ctx.fillStyle = hot ? "rgba(255, 80, 40, 0.22)" : "rgba(255, 190, 60, 0.16)";
    ctx.fill();
    ctx.restore();
  }

  function drawSpawn(ctx, f, time) {
    var u = 1 - (f.born > 0 ? f.born / 0.75 : 0);
    if (u < 0) u = 0;
    telegraph(ctx, f.x, f.y, (f.r || 16) + 8 + u * 10, u > 0.62);
    ctx.save();
    ctx.globalAlpha = 0.35 + u * 0.45;
    ctx.strokeStyle = "#ffe7a8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 6 + Math.sin(time * 14) * 2, 0, 6.3);
    ctx.stroke();
    ctx.restore();
  }

  function drawSlime(ctx, f, time) {
    var squash = (f.sq || 1) + Math.sin(time * 5 + f.t) * 0.08;
    var shake = f.wind > 0 ? Math.sin(time * 42) * 3 : 0;
    ctx.save();
    ctx.translate(f.x + shake, f.y);
    ctx.scale(1.15 / squash, squash);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 16, 16, 5, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = f.stun > 0 ? "#b7fff6" : "#7CFF6B";
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 16, 0, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#14520f";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.ellipse(-6, -6, 6, 3, -0.5, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#14300f";
    ctx.beginPath();
    ctx.arc(-6, -1, 2.2, 0, 6.3);
    ctx.arc(6, -1, 2.2, 0, 6.3);
    ctx.fill();
    if (f.flash > 0) {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 16, 0, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBat(ctx, f, time) {
    var flap = Math.sin(time * 14 + f.t) * 10;
    var shake = f.wind > 0 ? Math.sin(time * 40) * 2 : 0;
    ctx.save();
    ctx.translate(f.x + shake, f.y);
    ctx.fillStyle = f.stun > 0 ? "#d7e7ff" : "#8a6bff";
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.quadraticCurveTo(-26, -18 - flap, -34, 2);
    ctx.lineTo(-6, 0);
    ctx.moveTo(6, 0);
    ctx.quadraticCurveTo(26, -18 - flap, 34, 2);
    ctx.lineTo(6, 0);
    ctx.fill();
    ctx.strokeStyle = "#2a1860";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#2a1860";
    ctx.beginPath();
    ctx.ellipse(0, 2, 10, 8, 0, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-3, 0, 2.4, 0, 6.3);
    ctx.arc(3, 0, 2.4, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(-3, 0, 1.1, 0, 6.3);
    ctx.arc(3, 0, 1.1, 0, 6.3);
    ctx.fill();
    if (f.flash > 0) {
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBone(ctx, f, time) {
    var step = Math.sin(time * 6 + f.t) * 3;
    var shake = f.wind > 0 ? Math.sin(time * 46) * 3.5 : 0;
    ctx.save();
    ctx.translate(f.x + shake, f.y);
    if (f.sq && f.sq !== 1) ctx.scale(2 - f.sq, f.sq);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 20, 12, 4, 0, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#f4efe4";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.lineTo(-8 + step, 16);
    ctx.moveTo(6, 4);
    ctx.lineTo(8 - step, 16);
    ctx.moveTo(-8, -2);
    ctx.lineTo(-16, 8);
    ctx.moveTo(8, -2);
    ctx.lineTo(16, 6);
    ctx.stroke();
    ctx.fillStyle = f.stun > 0 ? "#d7f6ff" : "#f7f1e4";
    ctx.beginPath();
    ctx.arc(0, -8, 13, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(-4, -9, 2.2, 0, 6.3);
    ctx.arc(4, -9, 2.2, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#ff5a7a";
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 10);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    if (f.flash > 0) {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, -4, 16, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawImp(ctx, f, time) {
    var shake = f.wind > 0 ? Math.sin(time * 48) * 3 : 0;
    ctx.save();
    ctx.translate(f.x + shake, f.y);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 16, 12, 4, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = f.stun > 0 ? "#d5e8ff" : "#ff7a3a";
    ctx.beginPath();
    ctx.arc(0, 2, 14, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#ffe1c4";
    ctx.beginPath();
    ctx.arc(0, -6, 8, 0, 6.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ff7a3a";
    ctx.beginPath();
    ctx.moveTo(-8, -10);
    ctx.lineTo(-12, -20);
    ctx.lineTo(-2, -12);
    ctx.moveTo(8, -10);
    ctx.lineTo(12, -20);
    ctx.lineTo(2, -12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(-3, -6, 1.5, 0, 6.3);
    ctx.arc(3, -6, 1.5, 0, 6.3);
    ctx.fill();
    if (f.flash > 0) {
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  function eye(ctx, x, look) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 12, 1, 24, 12);
    ctx.clip();
    ctx.fillStyle = "#fffaf4";
    ctx.beginPath();
    ctx.ellipse(x, 0, 10, 7, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#1a120c";
    ctx.beginPath();
    ctx.arc(x + look, 3, 2.8, 0, 6.3);
    ctx.fill();
    ctx.restore();
  }

  function facePath(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -46);
    ctx.bezierCurveTo(34, -48, 40, -10, 32, 16);
    ctx.bezierCurveTo(28, 36, 14, 52, 0, 56);
    ctx.bezierCurveTo(-14, 52, -28, 36, -32, 16);
    ctx.bezierCurveTo(-40, -10, -34, -48, 0, -46);
    ctx.closePath();
  }

  function drawMini(ctx, f, time) {
    var bob = Math.sin(time * 4 + f.t) * 3;
    var magma = f.kind === "magma";
    var ratio;
    ctx.save();
    ctx.translate(f.x, f.y + bob);
    if (f.sq && f.sq !== 1) ctx.scale(2 - f.sq, f.sq);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 28, 26, 7, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = magma ? "#ff6a2a" : "#3d8a4a";
    ctx.beginPath();
    ctx.ellipse(0, 4, 28, 22, 0, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = magma ? "#ffd56a" : "#d8ffc4";
    ctx.beginPath();
    ctx.ellipse(10, -6, 12, 10, 0, 0, 6.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(8, -8, 2.2, 0, 6.3);
    ctx.arc(16, -6, 2.2, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = magma ? "#6a1808" : "#1a4020";
    ctx.fillRect(-18, 8, 22, 6);
    if (f.slamT > 0 || f.fanT > 0) {
      ctx.strokeStyle = "rgba(255, 210, 80, 0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 36 + Math.sin(time * 12) * 3, 0, 6.3);
      ctx.stroke();
    }
    if (f.flash > 0) {
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(0, 4, 28, 22, 0, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
    ratio = f.maxHp ? f.hp / f.maxHp : 0;
    ctx.fillStyle = "#1a1020";
    rr(ctx, f.x - 28, f.y - 52, 56, 8, 4);
    ctx.fill();
    ctx.fillStyle = magma ? "#ff8a3d" : "#7CFF6B";
    rr(ctx, f.x - 26, f.y - 50, Math.max(6, 52 * ratio), 4, 2);
    ctx.fill();
  }

  function drawBoss(ctx, f, time, tilt) {
    var shrink = 1;
    var squash = f.sq || 1;
    var spin = 0;
    var bob = Math.sin(time * 2.4) * 8;
    var brow = Math.sin(time * 6.5) * 3;
    var puff = f.puff > 0;
    var cackle = (f.spin > 0 && !puff) || (f.phase === 3 && puff);
    var dying = f.dying > 0;
    var phase = f.phase || 1;
    var aura, i, a, c0, c1, c2;
    if (dying) {
      shrink = f.dying / 1.35;
      if (shrink < 0.12) shrink = 0.12;
      squash = 0.45 + 0.55 * shrink;
      spin = (1.35 - f.dying) * 10;
      bob *= shrink;
    } else if (f.spin > 0 && f.stun <= 0) spin = time * 6;
    if (puff) brow += 7;
    if (cackle) brow += 4;
    if (phase === 2) brow += 3;
    if (phase === 3) brow += 8 + Math.sin(time * 9) * 4;
    if (f.stun > 0) brow -= 4;
    if (phase === 2) {
      c0 = "rgba(255, 186, 70, 0.55)";
      c1 = "rgba(255, 90, 20, 0.32)";
      c2 = "rgba(255, 70, 10, 0)";
    } else if (phase === 3) {
      c0 = "rgba(255, 244, 140, 0.7)";
      c1 = "rgba(255, 210, 40, 0.34)";
      c2 = "rgba(120, 220, 255, 0)";
    } else {
      c0 = "rgba(255, 214, 90, 0.42)";
      c1 = "rgba(150, 70, 210, 0.28)";
      c2 = "rgba(150, 70, 210, 0)";
    }
    ctx.save();
    ctx.translate(f.x, f.y + bob);
    ctx.rotate((tilt || 0) + spin);
    ctx.scale(shrink, shrink * squash);
    aura = ctx.createRadialGradient(0, 6, 10, 0, 8, 118);
    aura.addColorStop(0, c0);
    aura.addColorStop(0.55, c1);
    aura.addColorStop(1, c2);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 8, 112, 0, 6.3);
    ctx.fill();
    if (phase === 3 && f.stun <= 0) {
      ctx.strokeStyle = "rgba(255, 250, 180, 0.8)";
      ctx.lineWidth = 2;
      for (i = 0; i < 4; i++) {
        a = time * 5 + i * 1.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 70, Math.sin(a) * 50);
        ctx.lineTo(Math.cos(a) * 100, Math.sin(a) * 72);
        ctx.stroke();
      }
    }
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 78, 36, 8, 0, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.fillStyle = "#d8c7a4";
    ctx.fillRect(-12, 42, 24, 14);
    ctx.strokeRect(-12, 42, 24, 14);
    ctx.fillStyle = "#3a1848";
    ctx.beginPath();
    ctx.moveTo(-10, 50);
    ctx.lineTo(-34, 78);
    ctx.lineTo(-2, 58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, 50);
    ctx.lineTo(34, 78);
    ctx.lineTo(2, 58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f0c14a";
    ctx.beginPath();
    ctx.moveTo(-7, 52);
    ctx.lineTo(0, 66);
    ctx.lineTo(7, 52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f4efe4";
    ctx.beginPath();
    ctx.moveTo(0, -50);
    ctx.bezierCurveTo(36, -50, 42, -8, 34, 18);
    ctx.bezierCurveTo(28, 40, 14, 54, 0, 56);
    ctx.bezierCurveTo(-14, 54, -28, 40, -34, 18);
    ctx.bezierCurveTo(-42, -8, -36, -50, 0, -50);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#efe6d2";
    ctx.beginPath();
    ctx.moveTo(-28, -28);
    ctx.lineTo(-46, -62);
    ctx.lineTo(-16, -40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, -28);
    ctx.lineTo(46, -62);
    ctx.lineTo(16, -40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f0c14a";
    ctx.beginPath();
    ctx.moveTo(-22, -42);
    ctx.lineTo(-16, -62);
    ctx.lineTo(-8, -44);
    ctx.lineTo(0, -68);
    ctx.lineTo(8, -44);
    ctx.lineTo(16, -62);
    ctx.lineTo(22, -42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.ellipse(-16, 0, 11, 13, 0, 0, 6.3);
    ctx.ellipse(16, 0, 11, 13, 0, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#5a3a18";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-28, -16 + brow * 0.3);
    ctx.quadraticCurveTo(-16, -26 + brow * 0.3, -6, -14);
    ctx.moveTo(28, -16 + brow * 0.3);
    ctx.quadraticCurveTo(16, -26 + brow * 0.3, 6, -14);
    ctx.stroke();
    ctx.lineCap = "butt";
    if (f.stun > 0 && !dying) {
      ctx.strokeStyle = "#ffe56a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-16, 2, 6, time * 8, time * 8 + 4);
      ctx.arc(16, 2, 6, -time * 8, -time * 8 + 4);
      ctx.stroke();
    } else if (cackle || dying) {
      ctx.fillStyle = phase === 3 ? "#ffef8a" : "#9dffb0";
      ctx.beginPath();
      ctx.arc(-16, 1, 4.5, 0, 6.3);
      ctx.arc(16, 1, 4.5, 0, 6.3);
      ctx.fill();
    } else {
      ctx.fillStyle = phase === 3 ? "#ffe56a" : "#7CFF6B";
      ctx.beginPath();
      ctx.arc(-15, 2, 4.2, 0, 6.3);
      ctx.arc(17, 1, 4.2, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = "#1a1020";
      ctx.beginPath();
      ctx.arc(-14, 3, 1.8, 0, 6.3);
      ctx.arc(18, 2, 1.8, 0, 6.3);
      ctx.fill();
    }
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(-6, 20);
    ctx.lineTo(6, 20);
    ctx.closePath();
    ctx.fill();
    if (phase >= 2 && !dying) {
      var drip = (time * 26) % 16;
      ctx.fillStyle = "#c084fc";
      ctx.beginPath();
      ctx.arc(24, 8 + drip, 3, 0, 6.3);
      ctx.fill();
      if (phase === 3 && f.stun <= 0) {
        var puffI, puffY;
        for (puffI = 0; puffI < 3; puffI++) {
          puffY = (time * 32 + puffI * 12) % 34;
          ctx.globalAlpha = 0.85 * (1 - puffY / 34);
          ctx.fillStyle = "#f7fbff";
          ctx.beginPath();
          ctx.arc(-22 + puffI * 18, -6 - puffY, 5 + puffI, 0, 6.3);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    if (puff) {
      ctx.fillStyle = "rgba(255, 150, 160, 0.8)";
      ctx.beginPath();
      ctx.ellipse(-24, 22, 12, 10, 0, 0, 6.3);
      ctx.ellipse(24, 22, 12, 10, 0, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = "#4a2030";
      ctx.beginPath();
      ctx.ellipse(0, 30, 12, 14, 0, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      ctx.fillStyle = "#4a2030";
      ctx.beginPath();
      ctx.moveTo(-28, 24);
      ctx.quadraticCurveTo(0, 58, 28, 22);
      ctx.quadraticCurveTo(0, 34, -28, 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#fff8ee";
      for (i = 0; i < 6; i++) ctx.fillRect(-22 + i * 7, 28, 5, 9);
    }
    if (f.flash > 0) {
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = "#fff";
      facePath(ctx);
      ctx.fill();
    }
    ctx.restore();
    if (f.stun > 0 && !dying) {
      var si, sa;
      for (si = 0; si < 4; si++) {
        sa = time * 4.2 + si * 1.57;
        star(ctx, f.x + Math.cos(sa) * 92, f.y - 8 + Math.sin(sa) * 34, 9, "#ffe56a");
      }
    }
  }

  function drawShot(ctx, s, time) {
    var ang;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.k === "arrow") {
      ang = Math.atan2(s.vy || 0, s.vx || 1);
      ctx.rotate(ang);
      ctx.strokeStyle = "#6a4a22";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
      ctx.fillStyle = "#f4f1ea";
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(8, 4);
      ctx.lineTo(8, -4);
      ctx.closePath();
      ctx.fill();
    } else if (s.k === "blade") {
      ctx.rotate(time * 14);
      ctx.fillStyle = "#ffe56a";
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-8, 5);
      ctx.lineTo(-8, -5);
      ctx.closePath();
      ctx.fill();
    } else if (s.k === "bolt") {
      ang = Math.atan2(s.vy || 0, s.vx || 1);
      ctx.rotate(ang);
      ctx.fillStyle = "#e7f6ff";
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-8, 6);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, -6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#3aa0ff";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (s.k === "puff") {
      ctx.rotate(Math.sin(time * 9) * 0.25);
      ctx.fillStyle = "#ffe7a8";
      ctx.beginPath();
      ctx.arc(-8, 2, 10, 0, 6.3);
      ctx.arc(7, -2, 12, 0, 6.3);
      ctx.arc(2, 8, 9, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = "#6a4010";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = "#3a2010";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(2, 2, 4, 0.3, Math.PI - 0.2);
      ctx.stroke();
    } else {
      ctx.rotate(time * 8);
      star(ctx, 0, 0, 8, "#ffe56a");
    }
    ctx.restore();
  }

  function drawProp(ctx, pr, time) {
    var bob = Math.sin(time * 3 + pr.x) * 1;
    ctx.save();
    ctx.translate(pr.x, pr.y + bob);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 16, 16, 5, 0, 0, 6.3);
    ctx.fill();
    if (pr.kind === "chest") {
      ctx.fillStyle = "#f0c14a";
      rr(ctx, -20, -4, 40, 22, 4);
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#8a4b16";
      ctx.beginPath();
      ctx.moveTo(-20, -4);
      ctx.lineTo(-16, -16);
      ctx.lineTo(16, -16);
      ctx.lineTo(20, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#6a3010";
      ctx.fillRect(-20, -6, 40, 5);
      ctx.fillStyle = "#fff3c4";
      ctx.beginPath();
      ctx.arc(0, 6, 4, 0, 6.3);
      ctx.fill();
      ctx.stroke();
    } else if (pr.kind === "barrel") {
      ctx.fillStyle = "#a56b32";
      rr(ctx, -14, -16, 28, 32, 8);
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = "#5a3010";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-14, -6);
      ctx.lineTo(14, -6);
      ctx.moveTo(-14, 8);
      ctx.lineTo(14, 8);
      ctx.stroke();
    } else if (pr.kind === "vault") {
      ctx.fillStyle = pr.locked ? "#5a4a28" : "#f0c14a";
      rr(ctx, -22, -8, 44, 26, 5);
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = pr.locked ? "#2a2010" : "#8a4b16";
      ctx.fillRect(-22, -10, 44, 8);
      ctx.fillStyle = pr.locked ? "#c0c4cc" : "#fff3c4";
      ctx.beginPath();
      ctx.arc(0, 6, 5, 0, 6.3);
      ctx.fill();
      if (pr.locked) {
        ctx.strokeStyle = "#d5deee";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -2, 8, Math.PI, 0);
        ctx.stroke();
      }
    } else if (pr.kind === "switch") {
      ctx.fillStyle = "#8a8f9a";
      ctx.beginPath();
      ctx.ellipse(0, 4, 16, 10, 0, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = "#f0c14a";
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (pr.kind === "shrine") {
      ctx.fillStyle = "#4a2868";
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(16, 12);
      ctx.lineTo(-16, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      star(ctx, 0, -6, 8, "#c084fc");
      ctx.fillStyle = "rgba(192, 132, 252, " + (0.35 + Math.sin(time * 5) * 0.15) + ")";
      ctx.beginPath();
      ctx.arc(0, -6, 16, 0, 6.3);
      ctx.fill();
    } else if (pr.kind === "urn") {
      ctx.fillStyle = "#6a3a86";
      ctx.beginPath();
      ctx.moveTo(-10, 14);
      ctx.quadraticCurveTo(-16, -4, -8, -12);
      ctx.lineTo(8, -12);
      ctx.quadraticCurveTo(16, -4, 10, 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#f0c14a";
      ctx.fillRect(-8, -14, 16, 4);
    } else {
      ctx.fillStyle = "#c4894a";
      rr(ctx, -15, -14, 30, 28, 3);
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = "#6a3e16";
      ctx.beginPath();
      ctx.moveTo(-10, -8);
      ctx.lineTo(10, 8);
      ctx.moveTo(10, -8);
      ctx.lineTo(-10, 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDrop(ctx, d, time) {
    var bob = Math.sin(time * 6 + d.x) * 4;
    ctx.save();
    ctx.translate(d.x, d.y + bob);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 16, 10, 4, 0, 0, 6.3);
    ctx.fill();
    if (d.kind === "heart") heart(ctx, 0, -8, 10, "#ff5a6a", false);
    else if (d.kind === "boots") {
      ctx.fillStyle = "#5ee08a";
      rr(ctx, -12, -4, 10, 14, 3);
      rr(ctx, 2, -8, 10, 16, 3);
      ctx.fill();
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      star(ctx, 0, 0, 12, "#ffe56a");
      ctx.strokeStyle = "#a36d00";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, 6.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHazard(ctx, h, time) {
    var pulse = 0.65 + Math.sin(time * 8) * 0.35;
    ctx.save();
    ctx.translate(h.x, h.y);
    if (h.kind === "spike") {
      ctx.fillStyle = "#3a3030";
      ctx.beginPath();
      ctx.ellipse(0, 4, h.r, h.r * 0.55, 0, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = h.mode === "hot" ? "#f4f1ea" : "#9aa0aa";
      ctx.beginPath();
      ctx.moveTo(-10, 6);
      ctx.lineTo(-4, h.mode === "hot" ? -16 : -4);
      ctx.lineTo(2, 6);
      ctx.moveTo(2, 6);
      ctx.lineTo(8, h.mode === "hot" ? -18 : -5);
      ctx.lineTo(14, 6);
      ctx.fill();
      if (h.mode === "warn") {
        ctx.strokeStyle = "rgba(255, 220, 80, " + pulse + ")";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, h.r + 6, (h.r + 6) * 0.6, 0, 0, 6.3);
        ctx.stroke();
      }
    } else if (h.kind === "vent") {
      ctx.fillStyle = "#2a120e";
      ctx.beginPath();
      ctx.ellipse(0, 0, h.r, h.r * 0.7, 0, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = h.mode === "hot" ? "#ff8a3d" : "#8a4030";
      ctx.lineWidth = 3;
      ctx.stroke();
      if (h.mode !== "idle") {
        ctx.fillStyle = "rgba(255, 120, 30, " + (h.mode === "hot" ? 0.85 : 0.35) + ")";
        ctx.beginPath();
        ctx.ellipse(0, -6, h.r * 0.55, 14 * pulse, 0, 0, 6.3);
        ctx.fill();
      }
    } else if (h.kind === "puddle") {
      ctx.fillStyle = h.mode === "hot" ? "rgba(90, 255, 120, 0.55)" : "rgba(40, 160, 110, 0.45)";
      ctx.beginPath();
      ctx.ellipse(0, 0, h.r, h.r * 0.62, 0, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = h.mode === "warn" ? "rgba(255, 220, 80, 0.95)" : "rgba(180, 255, 200, 0.7)";
      ctx.lineWidth = h.mode === "idle" ? 2 : 4;
      ctx.stroke();
      ctx.fillStyle = "rgba(220, 255, 230, 0.8)";
      ctx.beginPath();
      ctx.arc(-6, -2, 3 + pulse, 0, 6.3);
      ctx.arc(8, 2, 2 + pulse * 0.6, 0, 6.3);
      ctx.fill();
    } else {
      ctx.fillStyle = "#2a2428";
      ctx.beginPath();
      ctx.ellipse(0, 0, h.r, h.r * 0.7, 0, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = "#9aa";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-h.r + 6, -6);
      ctx.lineTo(h.r - 6, -6);
      ctx.moveTo(-h.r + 6, 0);
      ctx.lineTo(h.r - 6, 0);
      ctx.moveTo(-h.r + 6, 6);
      ctx.lineTo(h.r - 6, 6);
      ctx.stroke();
      if (h.mode === "hot") {
        ctx.fillStyle = "rgba(255, 120, 30, 0.85)";
        ctx.beginPath();
        ctx.ellipse(0, -4, h.r * 0.7, 16 * pulse, 0, 0, 6.3);
        ctx.fill();
        ctx.fillStyle = "#ffe56a";
        ctx.beginPath();
        ctx.ellipse(0, -8, h.r * 0.35, 8, 0, 0, 6.3);
        ctx.fill();
      } else if (h.mode === "warn") {
        ctx.strokeStyle = "rgba(255, 140, 40, " + pulse + ")";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, h.r + 6, (h.r + 6) * 0.7, 0, 0, 6.3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawReviveRing(ctx, p, time) {
    var pulse = 1 + Math.sin(time * 5) * 0.04;
    ctx.save();
    ctx.strokeStyle = "rgba(120, 255, 200, 0.45)";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(p.x, p.y + 10, 70 * pulse, 0, 6.3);
    ctx.stroke();
    ctx.strokeStyle = "rgba(190, 255, 220, 0.95)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y + 10, 74, 0, 6.3);
    ctx.stroke();
    ctx.strokeStyle = "#ffe56a";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(p.x, p.y + 10, 74, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.revive || 0));
    ctx.stroke();
    ctx.restore();
  }

  function drawFx(ctx, f) {
    var a = 1 - f.t / (f.life || 0.01);
    var cols = ["#ffe56a", "#ff6aa8", "#7CFF6B", "#8fd4ff", "#fff"];
    var col;
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a < 0 ? 0 : a;
    if (f.k === "smoke") {
      ctx.fillStyle = "#6e6a78";
      ctx.beginPath();
      ctx.arc(f.x, f.y - f.t * 24, (f.r || 16) * (0.6 + f.t * 1.4), 0, 6.3);
      ctx.fill();
    } else if (f.k === "star") {
      star(ctx, f.x, f.y, 7 + f.t * 8, "#ffe56a");
    } else if (f.k === "conf") {
      ctx.fillStyle = cols[f.c % cols.length];
      ctx.fillRect(f.x, f.y, 8, 12);
    } else if (f.k === "coin") {
      ctx.fillStyle = "#f0c14a";
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, 7, 7, 0, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = "#6a4010";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fff3c4";
      ctx.fillRect(f.x - 1, f.y - 3, 2, 6);
    } else if (f.k === "heartpop") {
      ctx.globalAlpha = a;
      heart(ctx, f.x + 8, f.y - f.t * 26, 9, "#7CFF6B", false);
      ctx.font = "800 22px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#d8ffc4";
      ctx.strokeStyle = "#143018";
      ctx.lineWidth = 4;
      ctx.strokeText("+", f.x - 14, f.y - f.t * 26);
      ctx.fillText("+", f.x - 14, f.y - f.t * 26);
    } else if (f.k === "num") {
      var fade = a * a;
      ctx.globalAlpha = fade;
      ctx.font = "800 22px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#1a0c14";
      ctx.fillStyle = f.heal ? "#7CFF6B" : f.bad ? "#fff" : "#ffe56a";
      var word = (f.heal ? "+" : "") + String(f.n);
      ctx.strokeText(word, f.x, f.y - f.t * 36);
      ctx.fillText(word, f.x, f.y - f.t * 36);
    } else if (f.k === "slash") {
      ctx.strokeStyle = f.cls === 1 ? "#b9f3ff" : f.cls === 2 ? "#e8fff0" : f.cls === 3 ? "#ffd56a" : "#fff6d0";
      ctx.lineWidth = f.wide ? 8 : 5;
      ctx.beginPath();
      if (f.omni) ctx.arc(f.x, f.y, 36, 0, 6.3);
      else ctx.arc(f.x, f.y, f.wide ? 48 : 36, f.face - (f.wide ? 1.2 : 0.85), f.face + (f.wide ? 1.2 : 0.85));
      ctx.stroke();
    } else if (f.k === "ring") {
      col = f.tint === "frost" ? "#b9f3ff" : f.tint === "gold" ? "#ffd56a" : f.tint === "steel" ? "#d5deee" : colorOf(f.c || 0).hex;
      ctx.strokeStyle = col;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 18 + f.t / f.life * 100, 0, 6.3);
      ctx.stroke();
    } else if (f.k === "shock") {
      ctx.strokeStyle = "#ffb15a";
      ctx.lineWidth = 8 * a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, (f.r || 80) * (0.3 + f.t / f.life), 0, 6.3);
      ctx.stroke();
    } else if (f.k === "chain") {
      ctx.strokeStyle = "#8fd4ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x2, f.y2);
      ctx.stroke();
      star(ctx, f.x2, f.y2, 7, "#e7f6ff");
    } else if (f.k === "trail") {
      col = colorOf(f.c || 0);
      ctx.fillStyle = col.hex;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 8 * a, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHearts(ctx, x, y, hp, maxHp, parts) {
    var i, got = maxHp ? hp / maxHp : 0, fill, half, gap, sc;
    if (!parts || parts < 1) parts = 5;
    gap = parts > 5 ? 13 : 16;
    sc = parts > 5 ? 5 : 6;
    for (i = 0; i < parts; i++) {
      fill = got >= (i + 1) / parts;
      half = !fill && got > i / parts;
      heart(ctx, x + i * gap, y, sc, fill || half ? "#ff5a6a" : "#3a2a38", !(fill || half));
    }
  }

  function drawNames(ctx, players, phase) {
    var i, p, label, ny, nx, k, u, used = [], bump, tries;
    ctx.font = "700 14px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 4;
    for (i = 0; i < players.length; i++) {
      p = players[i];
      if (!p.name) continue;
      label = String(p.name);
      if (label.length > 12) label = label.substring(0, 11) + "...";
      nx = p.x;
      ny = p.down ? p.y - 54 : (p.y > H - 86 ? p.y - 54 : p.y + 44);
      tries = 0;
      bump = 1;
      while (tries < 8) {
        bump = 0;
        for (k = 0; k < used.length; k++) {
          u = used[k];
          if (Math.abs(u.x - nx) < 62 && Math.abs(u.y - ny) < 18) {
            ny += p.down ? -18 : 18;
            if (tries % 2 === 1) nx += (i % 2 === 0 ? -22 : 22);
            bump = 1;
          }
        }
        if (!bump) break;
        tries += 1;
      }
      if (nx < 48) nx = 48;
      if (nx > W - 48) nx = W - 48;
      if (ny > H - 18) ny = H - 18;
      if (phase === "clear") {
        if (ny < 128) ny = 128;
      } else if (ny < 64) ny = 64;
      used.push({ x: nx, y: ny });
      ctx.strokeStyle = "#140c18";
      ctx.fillStyle = "#fff6ea";
      ctx.strokeText(label, nx, ny);
      ctx.fillText(label, nx, ny);
    }
  }

  function drawHud(ctx, state) {
    var i, p, label, boss = null, ratio, bar, hudH, slot, kit, bk, bi, shown;
    for (i = 0; i < state.foes.length; i++) if (state.foes[i].kind === "boss" && state.foes[i].hp > 0) boss = state.foes[i];
    hudH = boss ? 96 : 52;
    ctx.fillStyle = boss ? "#120814" : "rgba(12, 6, 20, 0.72)";
    ctx.fillRect(0, 0, W, hudH);
    slot = state.players.length > 6 ? 112 : state.players.length > 4 ? 150 : 150;
    if (state.players.length > 6) slot = 112;
    for (i = 0; i < state.players.length && i < 8; i++) {
      p = state.players[i];
      label = String(p.name || "");
      if (label.length > 8) label = label.substring(0, 7) + "...";
      ctx.fillStyle = colorOf(p.color).hex;
      ctx.beginPath();
      ctx.arc(16 + i * slot, 16, 6, 0, 6.3);
      ctx.fill();
      ctx.font = "700 12px Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#fff6ea";
      ctx.fillText(label, 26 + i * slot, 20);
      drawHearts(ctx, 20 + i * slot, 32, p.down ? 0 : p.hp, p.maxHp, p.pips || 5);
      kit = p.kit;
      if (kit) {
        bk = ["chain", "frost", "boom", "vamp", "split", "fire", "giant", "bash", "boots", "power", "heart", "crit"];
        shown = 0;
        for (bi = 0; bi < bk.length; bi++) {
          if (!kit[bk[bi]]) continue;
          ctx.fillStyle = BOON_COL[bk[bi]] || "#ffe56a";
          ctx.beginPath();
          ctx.arc(22 + i * slot + shown * 8, 46, 3, 0, 6.3);
          ctx.fill();
          shown += 1;
          if (shown >= 6) break;
        }
      }
    }
    if (boss) {
      ratio = boss.maxHp ? boss.hp / boss.maxHp : 0;
      if (ratio < 0) ratio = 0;
      if (ratio > 1) ratio = 1;
      ctx.fillStyle = "#241028";
      rr(ctx, 492, 10, 436, 46, 14);
      ctx.fill();
      ctx.fillStyle = "#1a1020";
      rr(ctx, 504, 16, 412, 26, 10);
      ctx.fill();
      bar = boss.phase === 3 ? "#ffe14a" : boss.phase === 2 ? "#ff7a2a" : "#c084fc";
      ctx.fillStyle = bar;
      rr(ctx, 508, 20, Math.max(14, 404 * ratio), 18, 8);
      ctx.fill();
      ctx.font = "800 18px Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffe7a8";
      ctx.fillText("GRIMSKULL", 508, 78);
    }
    for (i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(W / 2 - 30 + i * 22, H - 78, 6, 0, 6.3);
      ctx.fillStyle = i < (state.level % 4) ? "#ffe7a8" : i === (state.level % 4) ? "#f0c14a" : "#3a2a44";
      ctx.fill();
    }
    if (state.loop > 1) {
      ctx.font = "800 16px Arial, sans-serif";
      ctx.textAlign = "right";
      ctx.fillStyle = "#ffe7a8";
      ctx.fillText(String(state.loop), W - 18, H - 72);
    }
  }

  function drawExitCue(ctx, time) {
    var bob = Math.sin(time * 6) * 5;
    ctx.save();
    ctx.translate(480, 152 + bob);
    ctx.fillStyle = "#ffe56a";
    ctx.strokeStyle = "#6a4010";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(16, 2);
    ctx.lineTo(6, 2);
    ctx.lineTo(6, 16);
    ctx.lineTo(-6, 16);
    ctx.lineTo(-6, 2);
    ctx.lineTo(-16, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawBoon(ctx, b, time) {
    var bob = Math.sin(time * 4 + b.x * 0.01) * 6;
    var glow = 0.45 + Math.sin(time * 5) * 0.2;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.fillStyle = "rgba(255, 220, 90, " + glow + ")";
    ctx.beginPath();
    ctx.ellipse(0, 10, 46, 18, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#4a341c";
    rr(ctx, -26, -28, 52, 40, 8);
    ctx.fill();
    ctx.strokeStyle = "#f0c14a";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#f0c14a";
    ctx.fillRect(-26, -8, 52, 5);
    ctx.save();
    ctx.translate(0, -58 + bob);
    ctx.scale(1.35, 1.35);
    drawBoonIcon(ctx, b.kind);
    ctx.restore();
    ctx.restore();
  }

  function drawBoonIcon(ctx, kind) {
    if (kind === "boots") {
      ctx.fillStyle = "#5ee08a";
      rr(ctx, -16, 0, 14, 18, 4);
      rr(ctx, 2, -6, 14, 20, 4);
      ctx.fill();
      ctx.strokeStyle = "#14520f";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (kind === "power") {
      star(ctx, 0, 4, 16, "#ffe56a");
    } else if (kind === "heart") {
      heart(ctx, -2, -2, 12, "#ff5a6a", false);
      ctx.fillStyle = "#fff6ea";
      ctx.fillRect(-2, 2, 5, 14);
      ctx.fillRect(-7, 6, 14, 5);
    } else if (kind === "chain") {
      ctx.strokeStyle = "#8fd4ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-6, 4, 8, 0.4, 5.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(8, 4, 8, 3.6, 2.6);
      ctx.stroke();
    } else if (kind === "frost") {
      ctx.strokeStyle = "#b9f3ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 14);
      ctx.moveTo(-12, 2);
      ctx.lineTo(12, 2);
      ctx.moveTo(-8, -8);
      ctx.lineTo(8, 10);
      ctx.moveTo(8, -8);
      ctx.lineTo(-8, 10);
      ctx.stroke();
    } else if (kind === "boom") {
      ctx.strokeStyle = "#ffe56a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 4, 12, 0.4, 5.2);
      ctx.stroke();
      ctx.fillStyle = "#ffe56a";
      ctx.beginPath();
      ctx.moveTo(10, -2);
      ctx.lineTo(16, 6);
      ctx.lineTo(6, 6);
      ctx.fill();
    } else if (kind === "vamp") {
      heart(ctx, -2, -2, 11, "#ff5a6a", false);
      ctx.fillStyle = "#7CFF6B";
      ctx.beginPath();
      ctx.arc(10, 10, 4, 0, 6.3);
      ctx.fill();
    } else if (kind === "split") {
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(-12, -8);
      ctx.moveTo(0, 12);
      ctx.lineTo(0, -12);
      ctx.moveTo(0, 12);
      ctx.lineTo(12, -8);
      ctx.stroke();
    } else if (kind === "fire") {
      ctx.fillStyle = "#ff8a3d";
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(12, 0, 0, 14);
      ctx.quadraticCurveTo(-12, 0, 0, -14);
      ctx.fill();
    } else if (kind === "giant") {
      ctx.strokeStyle = "#f0c14a";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 4, 14, 0.4, 2.6);
      ctx.stroke();
    } else if (kind === "bash") {
      ctx.fillStyle = "#d5deee";
      rr(ctx, -12, -8, 24, 22, 6);
      ctx.fill();
    } else if (kind === "crit") {
      star(ctx, 0, 2, 14, "#ffd56a");
      ctx.fillStyle = "#ff5a6a";
      ctx.beginPath();
      ctx.arc(0, 2, 3, 0, 6.3);
      ctx.fill();
    } else {
      star(ctx, 0, 4, 16, "#ffe56a");
    }
  }

  function drawBadges(ctx, players) {
    var i, p, y;
    ctx.font = "800 13px Arial, sans-serif";
    ctx.textAlign = "left";
    ctx.lineWidth = 3;
    for (i = 0; i < players.length; i++) {
      p = players[i];
      y = p.y + 62;
      ctx.save();
      ctx.translate(p.x - 30, y);
      ctx.strokeStyle = "#f4f1ea";
      ctx.fillStyle = "#f4f1ea";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(2, 12);
      ctx.lineTo(2, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2, -4);
      ctx.lineTo(6, 2);
      ctx.lineTo(-2, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "#140c18";
      ctx.fillStyle = "#fff6ea";
      ctx.strokeText(String(p.kills || 0), p.x - 12, y + 4);
      ctx.fillText(String(p.kills || 0), p.x - 12, y + 4);
      heart(ctx, p.x + 10, y - 12, 5, "#ff5a6a", false);
      ctx.strokeText(String(p.saves || 0), p.x + 20, y + 4);
      ctx.fillText(String(p.saves || 0), p.x + 20, y + 4);
    }
  }

  function drawDoor(ctx, open) {
    var gap = open ? 36 : 0;
    ctx.fillStyle = "#3d2914";
    rr(ctx, 392, 108, 176, 250, 16);
    ctx.fill();
    ctx.fillStyle = open ? "rgba(255, 226, 150, 0.85)" : "#120c08";
    ctx.beginPath();
    ctx.moveTo(414, 340);
    ctx.lineTo(414, 190);
    ctx.quadraticCurveTo(480, 128, 546, 190);
    ctx.lineTo(546, 340);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#8a5a2b";
    if (!open) {
      ctx.fillRect(418, 188, 60, 152);
      ctx.fillRect(482, 188, 60, 152);
      ctx.strokeStyle = "#3d2914";
      ctx.lineWidth = 3;
      ctx.strokeRect(418, 188, 60, 152);
      ctx.strokeRect(482, 188, 60, 152);
      ctx.fillStyle = "#f0c14a";
      ctx.beginPath();
      ctx.arc(470, 268, 4, 0, 6.3);
      ctx.arc(490, 268, 4, 0, 6.3);
      ctx.fill();
    } else {
      ctx.fillRect(360 - gap, 188, 40, 152);
      ctx.fillRect(560 + gap, 188, 40, 152);
    }
  }

  function overlayName(ctx, state) {
    var word = "GRIMSKULL";
    var i, delay, u, bounce, gap, start;
    gap = 44;
    start = 480 - ((word.length - 1) * gap) / 2;
    ctx.save();
    ctx.font = "800 48px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    for (i = 0; i < word.length; i++) {
      delay = 0.2 + i * 0.12;
      if (state.phaseT < delay) continue;
      u = state.phaseT - delay;
      bounce = Math.sin(Math.min(u, 1) * Math.PI) * -26;
      ctx.strokeText(word.charAt(i), start + i * gap, 168 + bounce);
      ctx.fillText(word.charAt(i), start + i * gap, 168 + bounce);
    }
    ctx.restore();
  }

  function drawBoard(ctx, board, x, y) {
    var rows = [];
    var i, h, chill, classic, night, endless;
    if (!board) return;
    chill = board.chillMs ? Math.round(board.chillMs / 1000) : 0;
    classic = board.classicMs ? Math.round(board.classicMs / 1000) : 0;
    night = board.nightmareMs ? Math.round(board.nightmareMs / 1000) : 0;
    endless = board.endlessFloor || 0;
    if (chill) rows.push({ label: "CHILL", value: chill + "s", col: "#8dffb0" });
    if (classic) rows.push({ label: "CLASSIC", value: classic + "s", col: "#ffe56a" });
    if (night) rows.push({ label: "NIGHTMARE", value: night + "s", col: "#ff8a4a" });
    if (endless) rows.push({ label: "ENDLESS", value: String(endless), col: "#c084fc" });
    if (!rows.length) return;
    h = 16 + rows.length * 22;
    ctx.save();
    ctx.fillStyle = "rgba(16, 8, 28, 0.82)";
    rr(ctx, x, y, 214, h, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(240, 193, 74, 0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = "800 14px Arial, sans-serif";
    ctx.textAlign = "left";
    for (i = 0; i < rows.length; i++) {
      ctx.fillStyle = rows[i].col;
      ctx.fillText(rows[i].label, x + 14, y + 24 + i * 22);
      ctx.fillStyle = "#ffe7a8";
      ctx.textAlign = "right";
      ctx.fillText(rows[i].value, x + 200, y + 24 + i * 22);
      ctx.textAlign = "left";
    }
    ctx.restore();
  }

  function drawVictory(ctx, state) {
    var g = ctx.createRadialGradient(480, 200, 20, 480, 220, 420);
    var i, p, n, slot, x, label, mvp;
    g.addColorStop(0, "rgba(255, 220, 120, 0.35)");
    g.addColorStop(1, "rgba(255, 220, 120, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.font = "800 64px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText("You win", W / 2, 128);
    ctx.fillText("You win", W / 2, 128);
    drawBoard(ctx, state.board, 722, 70);
    n = state.players ? state.players.length : 0;
    if (n > 8) n = 8;
    slot = n > 6 ? 88 : n > 4 ? 108 : 120;
    mvp = typeof state.mvp === "number" ? state.mvp : -1;
    for (i = 0; i < n; i++) {
      p = state.players[i];
      x = W / 2 + (i - (n - 1) / 2) * slot;
      drawHero(ctx, {
        x: x,
        y: 292,
        color: p.color || 0,
        cls: p.cls || 0,
        name: "",
        down: false,
        flash: 0,
        atkT: 0,
        abT: 0,
        revive: 0,
        face: 0.2,
        scale: 1.05,
        mvp: i === mvp ? 1 : 0,
        _bob: i
      }, state.time || 0, true);
      label = String(p.name || "");
      if (label.length > 8) label = label.substring(0, 7) + "...";
      ctx.font = "700 14px Arial, sans-serif";
      ctx.fillStyle = "#fff6ea";
      ctx.fillText(label, x, 338);
    }
    ctx.font = "800 22px Arial, sans-serif";
    ctx.fillStyle = "#ffe7a8";
    ctx.fillText(String(Math.round((state.runT || 0))) + "s", W / 2, 378);
  }

  function drawClear(ctx) {
    ctx.save();
    ctx.fillStyle = "rgba(12, 6, 20, 0.88)";
    rr(ctx, W / 2 - 118, 58, 236, 58, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(240, 193, 74, 0.85)";
    ctx.lineWidth = 3;
    rr(ctx, W / 2 - 118, 58, 236, 58, 16);
    ctx.stroke();
    ctx.font = "800 42px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText("Clear", W / 2, 88);
    ctx.fillText("Clear", W / 2, 88);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  function drawReady(ctx, state) {
    var n = 3 - Math.floor(state.phaseT);
    if (n < 1) n = 1;
    ctx.fillStyle = "rgba(8, 4, 16, 0.28)";
    ctx.fillRect(0, 0, W, H);
    ctx.font = "800 168px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText(String(n), W / 2, 320);
    ctx.fillText(String(n), W / 2, 320);
  }

  function drawDefeat(ctx, state) {
    var i, p, n, floor, slot, x, y, kills, saves, mvp, label;
    state = state || { players: [], level: 0, loop: 1, stats: {} };
    drawWorld(ctx, state.theme || "crypt", state.time || 0);
    ctx.fillStyle = "#140c1c";
    ctx.fillRect(-48, -48, W + 96, H + 96);
    ctx.fillStyle = "rgba(20, 12, 28, 0.28)";
    ctx.fillRect(-48, -48, W + 96, H + 96);
    ctx.fillStyle = "#2a1c14";
    rr(ctx, 78, 58, 804, 424, 22);
    ctx.fill();
    ctx.strokeStyle = "#e7c27a";
    ctx.lineWidth = 4;
    rr(ctx, 78, 58, 804, 424, 22);
    ctx.stroke();
    ctx.fillStyle = "#3d2914";
    rr(ctx, 96, 76, 768, 388, 16);
    ctx.fill();
    ctx.save();
    ctx.translate(480, 128);
    heart(ctx, -28, 0, 26, "#ff5a6a", false);
    ctx.translate(36, 10);
    ctx.rotate(0.55);
    heart(ctx, 0, 0, 20, "#ff8a96", true);
    ctx.restore();
    ctx.font = "800 64px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#3a1020";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText("Game over", W / 2, 214);
    ctx.fillText("Game over", W / 2, 214);
    floor = ((state.loop || 1) - 1) * 4 + (state.level || 0) + 1;
    ctx.font = "800 22px Arial, sans-serif";
    ctx.fillStyle = "#ffe7a8";
    ctx.fillText("Floor " + floor, W / 2, 248);
    n = state.players ? state.players.length : 0;
    if (n > 8) n = 8;
    slot = n > 6 ? 88 : n > 4 ? 108 : 128;
    mvp = typeof state.mvp === "number" ? state.mvp : -1;
    kills = 0;
    saves = state.stats && typeof state.stats.revives === "number" ? state.stats.revives : 0;
    for (i = 0; i < n; i++) {
      p = state.players[i];
      kills += p.kills || 0;
      x = W / 2 + (i - (n - 1) / 2) * slot;
      y = 318;
      drawHero(ctx, {
        x: x,
        y: y,
        color: p.color || 0,
        cls: p.cls || 0,
        name: "",
        down: true,
        flash: 0,
        atkT: 0,
        abT: 0,
        revive: 0,
        face: 0.2,
        scale: 0.92,
        mvp: i === mvp ? 1 : 0
      }, state.time || 0, true);
      label = String(p.name || "");
      if (label.length > 8) label = label.substring(0, 7) + "...";
      ctx.font = "700 14px Arial, sans-serif";
      ctx.fillStyle = "#fff6ea";
      ctx.fillText(label, x, y + 36);
      ctx.font = "700 13px Arial, sans-serif";
      ctx.fillStyle = "#ffe7a8";
      ctx.fillText(String(p.kills || 0) + " KO", x, y + 54);
    }
    ctx.font = "800 18px Arial, sans-serif";
    ctx.fillStyle = "#ffe7a8";
    ctx.fillText(kills + " KO   " + saves + " revives", W / 2, 448);
  }

  function findBoss(state) {
    var i;
    for (i = 0; i < state.foes.length; i++) if (state.foes[i].kind === "boss") return state.foes[i];
    return null;
  }

  function frame(ctx, state) {
    var i, f, sprites, s, boss, tilt, hero, bobExtra, back;
    drawWorld(ctx, state.theme, state.time);
    if (state.glow > 0) {
      ctx.fillStyle = "rgba(255, 210, 80, " + (0.16 * Math.min(1, state.glow / 0.45)) + ")";
      ctx.fillRect(0, 0, W, H);
    }
    boss = findBoss(state);
    if (boss && state.theme === "hall" && boss.hp > 0) {
      var wash = boss.phase === 3 ? "rgba(255, 220, 60, 0.08)" : boss.phase === 2 ? "rgba(255, 100, 30, 0.08)" : "rgba(160, 80, 220, 0.08)";
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, W, H);
    }
    if (state.phase === "clear") {
      drawDoor(ctx, state.phaseT > 0.35);
      if (state.boons) {
        for (i = 0; i < state.boons.length; i++) drawBoon(ctx, state.boons[i], state.time);
      }
    }
    if (state.hazards) {
      for (i = 0; i < state.hazards.length; i++) drawHazard(ctx, state.hazards[i], state.time);
    }
    if (state.players.length > 1) {
      for (i = 0; i < state.players.length; i++) {
        if (state.players[i].down) drawReviveRing(ctx, state.players[i], state.time);
      }
    }
    if (state.props) {
      for (i = 0; i < state.props.length; i++) drawProp(ctx, state.props[i], state.time);
    }
    if (state.drops) {
      for (i = 0; i < state.drops.length; i++) drawDrop(ctx, state.drops[i], state.time);
    }
    for (i = 0; i < state.fx.length; i++) {
      back = state.fx[i].k;
      if (back === "smoke" || back === "star" || back === "trail") drawFx(ctx, state.fx[i]);
    }
    if (state.zones) {
      for (i = 0; i < state.zones.length; i++) {
        ctx.fillStyle = state.zones[i].k === "fire" ? "rgba(255, 120, 40, 0.38)" : "rgba(80, 80, 90, 0.35)";
        ctx.beginPath();
        ctx.arc(state.zones[i].x, state.zones[i].y, state.zones[i].r, 0, 6.3);
        ctx.fill();
      }
    }
    for (i = 0; i < state.foes.length; i++) {
      if (state.foes[i].born > 0) drawSpawn(ctx, state.foes[i], state.time);
    }
    for (i = 0; i < state.fx.length; i++) {
      if (state.fx[i].k === "shock") drawFx(ctx, state.fx[i]);
    }
    sprites = [];
    var ghosts = [];
    for (i = 0; i < state.players.length; i++) {
      if (state.players[i].down) ghosts.push(i);
      else sprites.push({ k: "p", i: i, y: state.players[i].y });
    }
    for (i = 0; i < state.foes.length; i++) {
      if (state.phase === "bossintro" && state.foes[i].kind === "boss") continue;
      f = state.foes[i];
      if (f.born > 0) continue;
      if (f.wind > 0 && f.kind !== "boss" && !f.mini) telegraph(ctx, f.kind === "bat" ? f.mx : f.x, f.kind === "bat" ? f.my : f.y + 8, f.r + 22, f.wind > 0.35);
      if ((f.kind === "boss" || f.mini) && f.slamT > 0) telegraph(ctx, f.x, f.y, f.slamR || 120, f.slamT < 0.45);
      if ((f.kind === "boss" || f.mini) && f.fanT > 0) {
        ctx.save();
        ctx.strokeStyle = f.fanT < 0.3 ? "rgba(255, 70, 50, 0.95)" : "rgba(255, 196, 60, 0.9)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.arc(f.x, f.y, 150, (f.aim || 0) - 0.55, (f.aim || 0) + 0.55);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      sprites.push({ k: "f", i: i, y: state.foes[i].y });
    }
    sprites.sort(function (a, b) { return a.y - b.y; });
    var mvp = state.phase === "victory" && typeof state.mvp === "number" ? state.mvp : -1;
    for (i = 0; i < sprites.length; i++) {
      s = sprites[i];
      if (s.k === "p") {
        if (state.phase === "victory") continue;
        hero = state.players[s.i];
        bobExtra = 0;
        hero._yoff = bobExtra;
        hero._bob = s.i;
        hero.mvp = s.i === mvp ? 1 : 0;
        drawHero(ctx, hero, state.time, true);
      } else {
        f = state.foes[s.i];
        if (f.kind === "slime") drawSlime(ctx, f, state.time);
        else if (f.kind === "bat") drawBat(ctx, f, state.time);
        else if (f.kind === "bone") drawBone(ctx, f, state.time);
        else if (f.kind === "imp") drawImp(ctx, f, state.time);
        else if (f.mini) drawMini(ctx, f, state.time);
        else drawBoss(ctx, f, state.time, 0);
      }
    }
    var slamOn = 0;
    for (i = 0; i < state.foes.length; i++) {
      if (state.foes[i].kind === "boss" && state.foes[i].slamT > 0 && state.foes[i].hp > 0) slamOn = 1;
    }
    if (slamOn) {
      for (i = 0; i < state.players.length; i++) {
        if (state.players[i].down) continue;
        hero = state.players[i];
        hero._yoff = 0;
        hero._bob = i;
        hero.mvp = 0;
        drawHero(ctx, hero, state.time, true);
      }
    }
    if (state.phase !== "victory") {
      for (i = 0; i < ghosts.length; i++) {
        hero = state.players[ghosts[i]];
        hero._yoff = 0;
        hero._bob = ghosts[i];
        hero.mvp = 0;
        drawHero(ctx, hero, state.time, true);
      }
    }
    for (i = 0; i < state.shots.length; i++) drawShot(ctx, state.shots[i], state.time);
    for (i = 0; i < state.fx.length; i++) {
      back = state.fx[i].k;
      if (back !== "smoke" && back !== "star" && back !== "trail" && back !== "shock") drawFx(ctx, state.fx[i]);
    }
    if (state.phase !== "victory") drawNames(ctx, state.players, state.phase);
    if (state.phase === "clear" && state.phaseT > 0.2) drawExitCue(ctx, state.time);
    if (state.phase === "bossintro") {
      boss = findBoss(state);
      var g = ctx.createRadialGradient(700, 250, 30, 700, 250, 360);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.72)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (boss) {
        tilt = Math.sin(state.phaseT * 2.2) * 0.1;
        ctx.save();
        ctx.translate(480, 268);
        ctx.scale(1.45, 1.45);
        ctx.translate(-boss.x, -boss.y);
        drawBoss(ctx, boss, state.time, tilt);
        ctx.restore();
      }
    }
    if (state.phase === "ready") drawReady(ctx, state);
    if (state.phase === "victory") drawVictory(ctx, state);
    if (state.phase === "defeat") drawDefeat(ctx, state);
    if (state.phase !== "ready" && state.phase !== "defeat" && state.phase !== "victory") drawHud(ctx, state);
    if (state.phase === "clear") drawClear(ctx);
    if (state.phase === "bossintro") overlayName(ctx, state);
    if (state.phase === "fight" && state.phaseT < 2.4) overlayMini(ctx, state);
  }

  function overlayMini(ctx, state) {
    var i, f, word = "";
    if (!state || !state.foes) return;
    for (i = 0; i < state.foes.length; i++) {
      f = state.foes[i];
      if (f.mini && f.hp > 0) word = f.kind === "magma" ? "MAGMA" : "GATOR";
    }
    if (!word) return;
    ctx.save();
    ctx.font = "800 42px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText(word, W / 2, 128);
    ctx.fillText(word, W / 2, 128);
    ctx.restore();
  }

  function lobby(ctx, roster, time, extra) {
    var i, p, gap, cols, col, row, x, y;
    drawWorld(ctx, "crypt", time);
    drawDoor(ctx, false);
    cols = roster.length > 4 ? 4 : Math.max(1, roster.length);
    gap = roster.length > 6 ? 92 : 108;
    for (i = 0; i < roster.length; i++) {
      p = roster[i];
      col = i % cols;
      row = Math.floor(i / cols);
      x = 560 + (col - (Math.min(cols, roster.length) - 1) / 2) * gap;
      y = roster.length > 4 ? 332 + row * 96 : 392;
      ctx.fillStyle = "rgba(16, 8, 28, 0.72)";
      rr(ctx, x - 46, y + 28, 92, 28, 12);
      ctx.fill();
      ctx.strokeStyle = "rgba(240, 193, 74, 0.55)";
      ctx.lineWidth = 2;
      rr(ctx, x - 46, y + 28, 92, 28, 12);
      ctx.stroke();
      drawHero(ctx, {
        x: x,
        y: y,
        color: p.color || 0,
        cls: p.cls || 0,
        name: p.name,
        down: false,
        flash: 0,
        atkT: 0,
        abT: 0,
        revive: 0,
        face: 0.4,
        _bob: i,
        scale: roster.length > 6 ? 1.08 : 1.32
      }, time, true);
      ctx.font = "800 13px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff6ea";
      ctx.fillText(String(p.name || "").substring(0, 10), x, y + 42);
      ctx.textBaseline = "alphabetic";
    }
    if (extra && extra.board) drawBoard(ctx, extra.board, 722, 78);
  }

  function bust(ctx, color, time, down, cls) {
    var w = ctx.canvas.width;
    var h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);
    drawHero(ctx, {
      x: w / 2,
      y: h * 0.62,
      color: color,
      cls: cls || 0,
      name: "",
      down: !!down,
      flash: 0,
      atkT: 0,
      abT: 0,
      revive: 0,
      face: 0.2,
      scale: Math.min(w, h) / 92
    }, time, true);
  }

  function icon(ctx, cls, color) {
    var w = ctx.canvas.width;
    var h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);
    drawHero(ctx, {
      x: w / 2,
      y: h * 0.68,
      color: typeof color === "number" ? color : cls,
      cls: cls || 0,
      name: "",
      down: false,
      flash: 0,
      atkT: 0,
      face: 0.3,
      scale: Math.min(w, h) / 86
    }, 0, true);
  }

  function head(ctx, time, flash) {
    var w = ctx.canvas.width;
    var h = ctx.canvas.height;
    var cx = w / 2;
    var cy = h / 2 + 20;
    ctx.fillStyle = "#140c1c";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(3.15, 3.15);
    ctx.translate(-cx, -cy);
    drawBoss(ctx, {
      x: cx,
      y: cy,
      flash: flash ? 0.2 : 0,
      puff: 0,
      spin: 0,
      dying: 0,
      stun: 0,
      phase: 1,
      sq: 1,
      t: time || 0
    }, time || 0, 0);
    ctx.restore();
  }

  root.DungeonArt = {
    COLORS: COLORS,
    CLASSES: CLASSES,
    colorOf: colorOf,
    W: W,
    H: H,
    frame: frame,
    lobby: lobby,
    drawBoard: drawBoard,
    bust: bust,
    icon: icon,
    heart: heart,
    head: head
  };
})(window);
