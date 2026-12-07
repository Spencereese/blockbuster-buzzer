/* Cartoon drawing for Epstein Dungeons. ES5, canvas only.
   The boss is a made-up dungeon lord: huge top hat, cape, cane, rosy
   round face. No real person, no realistic portrait. */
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
  var W = 960;
  var H = 540;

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
    if (theme === "cave") return { a: "#3a3454", b: "#2c2744", wall: "#221c33", trim: "#8d7cff" };
    if (theme === "crypt") return { a: "#5c5144", b: "#4a4036", wall: "#322922", trim: "#e7d3a1" };
    if (theme === "throne") return { a: "#4a2044", b: "#391636", wall: "#240e22", trim: "#f0c14a" };
    return { a: "#3e5a34", b: "#314a28", wall: "#241c14", trim: "#d7a441" };
  }

  function drawWorld(ctx, theme, time) {
    var pal = floorColors(theme);
    var cols = 16;
    var rows = 9;
    var tw = W / cols;
    var th = H / rows;
    var r, c, n, flick;
    ctx.fillStyle = pal.b;
    ctx.fillRect(0, 0, W, H);
    for (r = 1; r < rows - 1; r++) {
      for (c = 1; c < cols - 1; c++) {
        n = hash(r * 31 + c * 17 + (theme === "cave" ? 3 : theme === "crypt" ? 5 : theme === "throne" ? 7 : 1));
        ctx.fillStyle = (n % 3 === 0) ? pal.a : pal.b;
        ctx.fillRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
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
    if (theme === "throne") {
      ctx.fillStyle = "#8e2438";
      ctx.fillRect(W / 2 - 70, 56, 140, H - 96);
      ctx.fillStyle = "#f0c14a";
      ctx.fillRect(W / 2 - 76, 56, 8, H - 96);
      ctx.fillRect(W / 2 + 68, 56, 8, H - 96);
    }
    if (theme === "cave") {
      ctx.fillStyle = "#6a5cff";
      ctx.beginPath();
      ctx.moveTo(120, H - 36);
      ctx.lineTo(150, H - 110);
      ctx.lineTo(176, H - 36);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(790, H - 36);
      ctx.lineTo(830, H - 130);
      ctx.lineTo(860, H - 36);
      ctx.fill();
    }
    if (theme === "crypt") {
      ctx.fillStyle = "#efe6d2";
      ctx.beginPath();
      ctx.arc(150, 150, 16, 0, 6.3);
      ctx.arc(800, 160, 14, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = "#2a241c";
      ctx.beginPath();
      ctx.arc(144, 146, 3, 0, 6.3);
      ctx.arc(156, 146, 3, 0, 6.3);
      ctx.arc(794, 156, 2.5, 0, 6.3);
      ctx.arc(806, 156, 2.5, 0, 6.3);
      ctx.fill();
      ctx.strokeStyle = "#e23b6a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(138, 166);
      ctx.lineTo(162, 166);
      ctx.moveTo(150, 160);
      ctx.lineTo(150, 174);
      ctx.moveTo(788, 174);
      ctx.lineTo(812, 174);
      ctx.stroke();
    }
    flick = 0.75 + Math.sin(time * 9) * 0.2;
    torch(ctx, 78, 78, flick);
    torch(ctx, W - 78, 78, flick * 0.9);
    torch(ctx, 78, H - 78, 1.05 - flick * 0.2);
    torch(ctx, W - 78, H - 78, flick);
  }

  function torch(ctx, x, y, flick) {
    ctx.fillStyle = "#5a3a22";
    ctx.fillRect(x - 3, y, 6, 22);
    ctx.fillStyle = "rgba(255, 170, 40, " + (0.25 * flick) + ")";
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

  function hat(ctx, kind) {
    ctx.save();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 2;
    if (kind === 1) {
      ctx.fillStyle = "#d7dde8";
      ctx.beginPath();
      ctx.arc(0, -4, 13, Math.PI, 0);
      ctx.lineTo(13, 2);
      ctx.lineTo(-13, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (kind === 2) {
      ctx.fillStyle = "#5b3fd6";
      ctx.beginPath();
      ctx.moveTo(-11, -2);
      ctx.lineTo(0, -28);
      ctx.lineTo(11, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      star(ctx, 0, -22, 5, "#ffe56a");
    } else if (kind === 3) {
      ctx.fillStyle = "#f4f4f4";
      ctx.beginPath();
      ctx.moveTo(-12, -2);
      ctx.lineTo(-7, -18);
      ctx.lineTo(-2, -2);
      ctx.moveTo(2, -2);
      ctx.lineTo(7, -18);
      ctx.lineTo(12, -2);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 4) {
      ctx.fillStyle = "#ffd1ec";
      ctx.beginPath();
      ctx.arc(0, -10, 6, 0, 6.3);
      ctx.arc(-6, -4, 5, 0, 6.3);
      ctx.arc(6, -4, 5, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = "#ffd23a";
      ctx.beginPath();
      ctx.arc(0, -6, 3, 0, 6.3);
      ctx.fill();
    } else if (kind === 5) {
      ctx.fillStyle = "#ffe56a";
      ctx.beginPath();
      ctx.ellipse(-7, -6, 7, 4, -0.5, 0, 6.3);
      ctx.ellipse(7, -6, 7, 4, 0.5, 0, 6.3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ff4b4b";
      ctx.beginPath();
      ctx.arc(0, -6, 3, 0, 6.3);
      ctx.fill();
    } else if (kind === 6) {
      ctx.fillStyle = "#1c2430";
      rr(ctx, -13, -8, 26, 8, 3);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 7) {
      ctx.fillStyle = "#7d5cff";
      ctx.beginPath();
      ctx.moveTo(-2, -4);
      ctx.quadraticCurveTo(14, -26, 6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = "#c0392b";
      rr(ctx, -12, -6, 24, 7, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f7f7f7";
      ctx.beginPath();
      ctx.moveTo(-2, -6);
      ctx.quadraticCurveTo(0, -24, 5, -6);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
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
    if (smile) {
      ctx.arc(0, 2, 5, 0.15, Math.PI - 0.15);
    } else {
      ctx.arc(0, 6, 4, Math.PI + 0.3, -0.3);
    }
    ctx.stroke();
  }

  function drawHero(ctx, p, time, skipName) {
    var col = colorOf(p.color);
    var bob = Math.sin(time * 6 + (p.bob || 0)) * (p.down ? 5 : 2.5);
    var sc = p.scale || 1;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.scale(sc, sc);
    if (p.down) ctx.globalAlpha = 0.72;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 20, 16, 6, 0, 0, 6.3);
    ctx.fill();
    if (p.abT > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.abT / 0.48);
      ctx.strokeStyle = col.hex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, (1 - p.abT / 0.48) * 78 + 10, 0, 6.3);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = col.dark;
    ctx.beginPath();
    ctx.moveTo(-8, 2);
    ctx.lineTo(-20, 16);
    ctx.lineTo(8, 10);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = col.hex;
    ctx.beginPath();
    ctx.arc(0, 2, 15, 0, 6.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffe1c4";
    ctx.beginPath();
    ctx.arc(0, -16, 12, 0, 6.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,120,140,0.45)";
    ctx.beginPath();
    ctx.ellipse(-7, -12, 3, 2, 0, 0, 6.3);
    ctx.ellipse(7, -12, 3, 2, 0, 0, 6.3);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -16);
    face(ctx, !p.down);
    ctx.restore();
    ctx.save();
    ctx.translate(0, -16);
    hat(ctx, (p.color || 0) % 8);
    ctx.restore();
    ctx.strokeStyle = col.ink;
    ctx.fillStyle = "#f4f1ea";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(10, 4);
    ctx.lineTo(24, -8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(22, -14);
    ctx.lineTo(30, -6);
    ctx.lineTo(18, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (p.down) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#9dffc8";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -4, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.revive || 0));
      ctx.stroke();
    }
    if (p.flash > 0) {
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, -6, 24, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
    if (!skipName && p.name) {
      var label = String(p.name);
      if (label.length > 12) label = label.substring(0, 11) + "...";
      ctx.font = "700 14px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#140c18";
      ctx.fillStyle = "#fff6ea";
      ctx.strokeText(label, p.x, p.y + 36);
      ctx.fillText(label, p.x, p.y + 36);
    }
  }

  function drawSlime(ctx, f, time) {
    var squash = 1 + Math.sin(time * 5 + f.t) * 0.12;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(1.15 / squash, squash);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 16, 16, 5, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#7CFF6B";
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
    ctx.beginPath();
    ctx.arc(0, 6, 5, 0.2, Math.PI - 0.2);
    ctx.stroke();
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
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.fillStyle = "#8a6bff";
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
    ctx.lineWidth = 2;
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
    ctx.save();
    ctx.translate(f.x, f.y);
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
    ctx.fillStyle = "#f7f1e4";
    ctx.beginPath();
    ctx.arc(0, -8, 13, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-4, -9, 3, 0, 6.3);
    ctx.arc(4, -9, 3, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(-4, -9, 1.4, 0, 6.3);
    ctx.arc(4, -9, 1.4, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -4, 4, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.fillStyle = "#ff5a7a";
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 10);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (f.flash > 0) {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, -4, 16, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBoss(ctx, f, time, tilt) {
    var spin = f.spin > 0 ? time * 10 : 0;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(spin);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(0, 48, 28, 8, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#5b2a86";
    ctx.beginPath();
    ctx.moveTo(-16, -10);
    ctx.lineTo(-48, 36);
    ctx.lineTo(20, 20);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#3b1460";
    rr(ctx, -22, -8, 44, 40, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f0c14a";
    ctx.beginPath();
    ctx.arc(0, 2, 3, 0, 6.3);
    ctx.arc(0, 14, 3, 0, 6.3);
    ctx.arc(0, 26, 3, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#f2c14a";
    ctx.beginPath();
    ctx.ellipse(-16, 42, 10, 6, 0, 0, 6.3);
    ctx.ellipse(16, 42, 10, 6, 0, 0, 6.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffe1c4";
    ctx.beginPath();
    ctx.arc(0, -28, 20, 0, 6.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,120,140,0.55)";
    ctx.beginPath();
    ctx.ellipse(-10, -22, 5, 3, 0, 0, 6.3);
    ctx.ellipse(10, -22, 5, 3, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(-7, -30, 2.3, 0, 6.3);
    ctx.arc(6, -30, 2.3, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -20, 8, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.fillStyle = "#6a3a1a";
    ctx.beginPath();
    ctx.moveTo(-16, -18);
    ctx.quadraticCurveTo(-20, -8, -4, -14);
    ctx.quadraticCurveTo(0, -6, 4, -14);
    ctx.quadraticCurveTo(20, -8, 16, -18);
    ctx.quadraticCurveTo(0, -12, -16, -18);
    ctx.fill();
    ctx.strokeStyle = "#f0c14a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(8, -30, 8, 0, 6.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(14, -24);
    ctx.lineTo(18, -14);
    ctx.stroke();
    if (!(f.hat > 0)) {
      ctx.save();
      ctx.translate(0, -28);
      ctx.rotate(tilt || 0);
      ctx.fillStyle = "#161616";
      ctx.fillRect(-16, -46, 32, 30);
      ctx.fillRect(-26, -18, 52, 8);
      ctx.strokeStyle = "#1a1020";
      ctx.lineWidth = 3;
      ctx.strokeRect(-16, -46, 32, 30);
      ctx.fillStyle = "#f0c14a";
      ctx.fillRect(-16, -22, 32, 5);
      star(ctx, 0, -40, 7, "#ffe56a");
      ctx.restore();
    } else {
      ctx.strokeStyle = "#6a3a1a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -46, 8, Math.PI, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = "#f0c14a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(24, 8);
    ctx.lineTo(46, 40);
    ctx.stroke();
    star(ctx, 24, 4, 8, "#ffe56a");
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(22, 6, 6, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "#1a1020";
    ctx.lineWidth = 2;
    ctx.stroke();
    if (f.flash > 0) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHatShot(ctx, s, time) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(time * 8);
    ctx.fillStyle = "#161616";
    ctx.fillRect(-10, -16, 20, 18);
    ctx.fillRect(-16, 0, 32, 6);
    ctx.strokeStyle = "#f0c14a";
    ctx.lineWidth = 2;
    ctx.strokeRect(-10, -16, 20, 18);
    star(ctx, 0, -8, 5, "#ffe56a");
    ctx.restore();
  }

  function drawFx(ctx, f) {
    var a = 1 - f.t / f.life;
    var cols = ["#ffe56a", "#ff6aa8", "#7CFF6B", "#8fd4ff", "#fff"];
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a < 0 ? 0 : a;
    if (f.k === "smoke") {
      ctx.fillStyle = "#6e6a78";
      ctx.beginPath();
      ctx.arc(f.x, f.y - f.t * 24, f.r * (0.6 + f.t * 1.4), 0, 6.3);
      ctx.fill();
    } else if (f.k === "star") {
      star(ctx, f.x, f.y, 7 + f.t * 8, "#ffe56a");
    } else if (f.k === "conf") {
      ctx.fillStyle = cols[f.c % cols.length];
      ctx.fillRect(f.x, f.y, 8, 12);
    } else if (f.k === "num") {
      ctx.globalAlpha = a;
      ctx.font = "800 22px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#1a0c14";
      ctx.fillStyle = f.bad ? "#fff" : "#ffe56a";
      ctx.strokeText(String(f.n), f.x, f.y - f.t * 36);
      ctx.fillText(String(f.n), f.x, f.y - f.t * 36);
    } else if (f.k === "slash") {
      ctx.strokeStyle = "#fff6d0";
      ctx.lineWidth = 5;
      ctx.beginPath();
      if (f.omni) ctx.arc(f.x, f.y, 36, 0, 6.3);
      else ctx.arc(f.x, f.y, 40, f.face - 1, f.face + 1);
      ctx.stroke();
    } else if (f.k === "ring") {
      var col = colorOf(f.c || 0);
      ctx.strokeStyle = col.hex;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 20 + f.t / f.life * 90, 0, 6.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHearts(ctx, x, y, hp, maxHp) {
    var i, parts = 5, got = maxHp ? hp / maxHp : 0;
    for (i = 0; i < parts; i++) {
      var fill = got >= (i + 1) / parts;
      var half = !fill && got > i / parts;
      heart(ctx, x + i * 16, y, 6, fill || half ? "#ff5a6a" : "#3a2a38", !(fill || half));
    }
  }

  function drawHud(ctx, state) {
    var i, p, label, boss = null;
    ctx.fillStyle = "rgba(12, 6, 20, 0.55)";
    ctx.fillRect(0, 0, W, 46);
    for (i = 0; i < state.players.length && i < 6; i++) {
      p = state.players[i];
      label = String(p.name || "");
      if (label.length > 10) label = label.substring(0, 9) + "...";
      ctx.fillStyle = colorOf(p.color).hex;
      ctx.beginPath();
      ctx.arc(18 + i * 150, 16, 6, 0, 6.3);
      ctx.fill();
      ctx.font = "700 12px Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#fff6ea";
      ctx.fillText(label, 28 + i * 150, 20);
      drawHearts(ctx, 22 + i * 150, 30, p.down ? 0 : p.hp, p.maxHp);
    }
    for (i = 0; i < state.foes.length; i++) if (state.foes[i].kind === "boss") boss = state.foes[i];
    if (boss) {
      var ratio = boss.maxHp ? boss.hp / boss.maxHp : 0;
      if (ratio < 0) ratio = 0;
      ctx.fillStyle = "#1a1020";
      rr(ctx, 680, 10, 250, 22, 8);
      ctx.fill();
      ctx.fillStyle = "#e23b4a";
      rr(ctx, 684, 14, 242 * ratio, 14, 6);
      ctx.fill();
      ctx.font = "800 11px Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffe7a8";
      ctx.fillText("EPSTEIN", 684, 42);
    }
    for (i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(W / 2 - 30 + i * 20, H - 18, 5, 0, 6.3);
      ctx.fillStyle = i < state.level ? "#ffe7a8" : i === state.level ? "#f0c14a" : "#3a2a44";
      ctx.fill();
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
    var word = "EPSTEIN";
    var i, delay, u, bounce;
    ctx.save();
    ctx.font = "800 54px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    for (i = 0; i < word.length; i++) {
      delay = 0.2 + i * 0.14;
      if (state.phaseT < delay) continue;
      u = state.phaseT - delay;
      bounce = Math.sin(Math.min(u, 1) * Math.PI) * -26;
      ctx.strokeText(word.charAt(i), 480 - 160 + i * 52, 118 + bounce);
      ctx.fillText(word.charAt(i), 480 - 160 + i * 52, 118 + bounce);
    }
    ctx.restore();
  }

  function drawVictory(ctx, state) {
    var g = ctx.createRadialGradient(480, 220, 20, 480, 240, 420);
    g.addColorStop(0, "rgba(255, 220, 120, 0.35)");
    g.addColorStop(1, "rgba(255, 220, 120, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(480, 250);
    ctx.scale(1.75, 1.75);
    ctx.fillStyle = "#f0c14a";
    ctx.beginPath();
    ctx.moveTo(-34, -28);
    ctx.lineTo(-22, -52);
    ctx.lineTo(-8, -30);
    ctx.lineTo(0, -60);
    ctx.lineTo(8, -30);
    ctx.lineTo(22, -52);
    ctx.lineTo(34, -28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#6a4010";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#ffe7a8";
    rr(ctx, -26, -28, 52, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff6d8";
    ctx.beginPath();
    ctx.moveTo(-22, -8);
    ctx.lineTo(22, -8);
    ctx.lineTo(16, 28);
    ctx.lineTo(-16, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-30, 26, 60, 8);
    ctx.strokeRect(-30, 26, 60, 8);
    star(ctx, 0, 8, 8, "#fff");
    ctx.restore();
    ctx.font = "800 72px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText("You win", W / 2, 448);
    ctx.fillText("You win", W / 2, 448);
  }

  function drawClear(ctx) {
    ctx.font = "800 54px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#2a1408";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText("Clear", W / 2, 108);
    ctx.fillText("Clear", W / 2, 108);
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

  function drawDefeat(ctx) {
    ctx.fillStyle = "rgba(10, 4, 14, 0.86)";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(480, 150);
    heart(ctx, -28, 0, 26, "#ff5a6a", false);
    ctx.translate(36, 10);
    ctx.rotate(0.55);
    heart(ctx, 0, 0, 20, "#ff8a96", true);
    ctx.restore();
    ctx.font = "800 78px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#3a1020";
    ctx.fillStyle = "#ffe7a8";
    ctx.strokeText("Game over", W / 2, 300);
    ctx.fillText("Game over", W / 2, 300);
  }

  function frame(ctx, state) {
    var i, f, order, sprites, s, boss, tilt;
    drawWorld(ctx, state.theme, state.time);
    if (state.phase === "clear") drawDoor(ctx, state.phaseT > 0.35);
    for (i = 0; i < state.fx.length; i++) {
      if (state.fx[i].k === "smoke" || state.fx[i].k === "star") drawFx(ctx, state.fx[i]);
    }
    sprites = [];
    for (i = 0; i < state.players.length; i++) sprites.push({ k: "p", i: i, y: state.players[i].y });
    for (i = 0; i < state.foes.length; i++) {
      if (state.phase === "bossintro" && state.foes[i].kind === "boss") continue;
      sprites.push({ k: "f", i: i, y: state.foes[i].y });
    }
    sprites.sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < sprites.length; i++) {
      s = sprites[i];
      if (s.k === "p") {
        var hero = state.players[s.i];
        var bobExtra = 0;
        if (state.phase === "victory") bobExtra = Math.abs(Math.sin(state.time * 8 + s.i)) * -14;
        drawHero(ctx, {
          x: hero.x,
          y: hero.y + bobExtra,
          color: hero.color,
          name: hero.name,
          down: hero.down,
          flash: hero.flash,
          atkT: hero.atkT,
          abT: hero.abT,
          revive: hero.revive,
          bob: s.i
        }, state.time, false);
      } else {
        f = state.foes[s.i];
        if (f.kind === "slime") drawSlime(ctx, f, state.time);
        else if (f.kind === "bat") drawBat(ctx, f, state.time);
        else if (f.kind === "bone") drawBone(ctx, f, state.time);
        else drawBoss(ctx, f, state.time, 0);
      }
    }
    for (i = 0; i < state.shots.length; i++) drawHatShot(ctx, state.shots[i], state.time);
    for (i = 0; i < state.fx.length; i++) {
      if (state.fx[i].k !== "smoke" && state.fx[i].k !== "star") drawFx(ctx, state.fx[i]);
    }
    if (state.phase === "bossintro") {
      boss = null;
      for (i = 0; i < state.foes.length; i++) if (state.foes[i].kind === "boss") boss = state.foes[i];
      var g = ctx.createRadialGradient(730, 250, 30, 730, 250, 340);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.72)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (boss) {
        tilt = Math.sin(state.phaseT * 2.2) * 0.18;
        drawBoss(ctx, boss, state.time, tilt);
      }
      overlayName(ctx, state);
    }
    if (state.phase === "ready") drawReady(ctx, state);
    if (state.phase === "clear") drawClear(ctx);
    if (state.phase === "victory") drawVictory(ctx, state);
    if (state.phase === "defeat") drawDefeat(ctx);
    drawHud(ctx, state);
  }

  function lobby(ctx, roster, time) {
    var i, p;
    drawWorld(ctx, "moss", time);
    drawDoor(ctx, false);
    for (i = 0; i < roster.length; i++) {
      p = roster[i];
      drawHero(ctx, {
        x: 480 + (i - (roster.length - 1) / 2) * 70,
        y: 390,
        color: p.color || 0,
        name: p.name,
        down: false,
        flash: 0,
        atkT: 0,
        abT: 0,
        revive: 0,
        bob: i,
        scale: 1.35
      }, time, false);
    }
  }

  function bust(ctx, color, time, down) {
    var w = ctx.canvas.width;
    var h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);
    drawHero(ctx, {
      x: w / 2,
      y: h * 0.62,
      color: color,
      name: "",
      down: !!down,
      flash: 0,
      atkT: 0,
      abT: 0,
      revive: 0,
      scale: Math.min(w, h) / 90
    }, time, true);
  }

  root.DungeonArt = {
    COLORS: COLORS,
    colorOf: colorOf,
    W: W,
    H: H,
    frame: frame,
    lobby: lobby,
    bust: bust,
    heart: heart
  };
})(window);
