/* Ridgefire: drawn art for the TV (canvas 2D). ES5 only, no emoji, original
   shapes in the old TV-picker style: chunky flat shapes, night blues, warm
   lights. Background layers are painted once into offscreen canvases and
   blitted, so weak TVs only move images. */
(function (root) {
  "use strict";
  var E = root.RidgeEngine;
  var W = 960, H = 540;

  function mk(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }
  function seeded(n) { var s = n; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  /* ---------- background layers ---------- */
  var sky = null, far = null, mid = null, farW = 1920, midW = 1920;

  function buildSky() {
    sky = mk(W, H);
    var c = sky.getContext("2d");
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#050a22");
    g.addColorStop(0.45, "#0d1d4a");
    g.addColorStop(0.75, "#1b2f63");
    g.addColorStop(1, "#243a6e");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    var r = seeded(7), i;
    for (i = 0; i < 90; i++) {
      var x = r() * W, y = r() * 300, s = r() * 1.6 + 0.4;
      c.globalAlpha = 0.35 + r() * 0.6;
      c.fillStyle = "#fff7dc";
      c.fillRect(x, y, s, s);
    }
    c.globalAlpha = 1;
    /* moon */
    c.fillStyle = "#fff2c4";
    c.beginPath(); c.arc(760, 96, 40, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#0d1d4a";
    c.beginPath(); c.arc(744, 86, 36, 0, Math.PI * 2); c.fill();
    /* moon glow */
    var mg = c.createRadialGradient(760, 96, 30, 760, 96, 150);
    mg.addColorStop(0, "rgba(255,242,196,0.22)");
    mg.addColorStop(1, "rgba(255,242,196,0)");
    c.fillStyle = mg;
    c.fillRect(600, 0, 320, 260);
  }

  /* distant headlands and a lighthouse */
  function buildFar() {
    far = mk(farW, H);
    var c = far.getContext("2d");
    c.fillStyle = "#132453";
    c.beginPath();
    c.moveTo(0, 330);
    var r = seeded(3), x = 0;
    while (x < farW) {
      var w = 120 + r() * 220, h = 40 + r() * 90;
      c.lineTo(x + w * 0.5, 330 - h);
      c.lineTo(x + w, 330 - h * 0.3);
      x += w;
    }
    c.lineTo(farW, 420); c.lineTo(0, 420);
    c.closePath(); c.fill();
    /* lighthouse */
    var lx = 1380;
    c.fillStyle = "#1b2f63";
    c.beginPath(); c.moveTo(lx - 16, 300); c.lineTo(lx - 10, 190); c.lineTo(lx + 10, 190); c.lineTo(lx + 16, 300); c.closePath(); c.fill();
    c.fillStyle = "#d8453e";
    c.fillRect(lx - 13, 230, 26, 14);
    c.fillStyle = "#ffe7a3";
    c.fillRect(lx - 9, 180, 18, 12);
    c.fillStyle = "#2a1a08";
    c.fillRect(lx - 12, 172, 24, 8);
  }

  /* mid layer: sea and nearer cliffs */
  function buildMid() {
    mid = mk(midW, H);
    var c = mid.getContext("2d");
    var g = c.createLinearGradient(0, 350, 0, H);
    g.addColorStop(0, "#163a6b");
    g.addColorStop(1, "#0a1f45");
    c.fillStyle = g;
    c.fillRect(0, 352, midW, H - 352);
    /* moon path on the water */
    c.fillStyle = "rgba(255,236,180,0.13)";
    var i;
    for (i = 0; i < 14; i++) c.fillRect(1320 + (i % 3) * 12 - i * 2, 360 + i * 12, 70 - i * 2, 3);
    /* wave lines */
    c.strokeStyle = "rgba(160,210,255,0.18)";
    c.lineWidth = 2;
    var r = seeded(11);
    for (i = 0; i < 40; i++) {
      var x = r() * midW, y = 365 + r() * 160, w = 20 + r() * 50;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 4, x + w, y); c.stroke();
    }
  }

  function init() {
    if (sky) return;
    buildSky(); buildFar(); buildMid();
  }

  function blitLoop(c, img, offset, w) {
    var o = ((offset % w) + w) % w;
    c.drawImage(img, -o, 0);
    if (o > 0) c.drawImage(img, w - o, 0);
  }

  /* ---------- terrain ---------- */
  function groundsOf(S) { return (S && S.grounds) ? S.grounds : E.GROUNDS; }
  function platsOf(S) { return (S && S.plats) ? S.plats : E.PLATS; }

  function drawTerrain(c, S) {
    var cam = S.cam, i, g, G = groundsOf(S);
    for (i = 0; i < G.length; i++) {
      g = G[i];
      var x = g[0] - cam;
      var view = W * (S.zoom || 1);
      var vH = H * (S.zoom || 1);
      if (x > view || x + g[1] < 0) continue;
      /* cliff body */
      var body = c.createLinearGradient(0, g[2], 0, H);
      body.addColorStop(0, "#3b3550");
      body.addColorStop(0.25, "#2a263d");
      body.addColorStop(1, "#15131f");
      c.fillStyle = body;
      c.fillRect(x, g[2], g[1], vH - g[2]);
      /* grassy ridge top */
      c.fillStyle = "#3f6b4a";
      c.fillRect(x, g[2], g[1], 10);
      c.fillStyle = "#5a9463";
      c.fillRect(x, g[2], g[1], 4);
      /* rock strata */
      c.fillStyle = "rgba(255,255,255,0.035)";
      var k;
      for (k = 0; k < g[1]; k += 90) c.fillRect(x + k + 20, g[2] + 34, 40, 6);
      /* cliff edge faces at gaps */
      c.fillStyle = "#0d0c14";
      c.fillRect(x, g[2], 6, vH - g[2]);
      c.fillRect(x + g[1] - 6, g[2], 6, vH - g[2]);
    }
    /* platforms: steel walkways */
    var P = platsOf(S);
    for (i = 0; i < P.length; i++) {
      var p = P[i], px = p[0] - cam;
      if (px > W * (S.zoom || 1) || px + p[2] < 0) continue;
      c.fillStyle = "#5b6478";
      c.fillRect(px, p[1], p[2], 12);
      c.fillStyle = "#8b95aa";
      c.fillRect(px, p[1], p[2], 3);
      c.fillStyle = "#2e3444";
      for (k = 10; k < p[2]; k += 40) c.fillRect(px + k, p[1] + 12, 6, 26);
    }
  }

  /* radar station props on the ridge */
  function drawProps(c, S, t) {
    var cam = S.cam;
    var spots = (S && S.props && S.props.length) ? S.props : [520, 2380, 3900, 5300, 6400];
    for (var i = 0; i < spots.length; i++) {
      var x = spots[i] - cam;
      if (x < -160 || x > W * (S.zoom || 1) + 160) continue;
      var top = E.groundTopAt(spots[i], S);
      if (top == null) continue;
      /* mast */
      c.fillStyle = "#6b7388";
      c.fillRect(x - 4, top - 150, 8, 150);
      c.fillRect(x - 30, top - 110, 60, 5);
      /* dish */
      c.save();
      c.translate(x, top - 160);
      c.rotate(Math.sin(t * 0.6 + i) * 0.5);
      c.fillStyle = "#c9d2e3";
      c.beginPath(); c.arc(0, 0, 34, Math.PI * 0.15, Math.PI * 0.85, true); c.lineTo(0, 8); c.closePath(); c.fill();
      c.fillStyle = "#8d97ad";
      c.beginPath(); c.arc(0, 0, 34, Math.PI * 0.2, Math.PI * 0.8, true); c.lineTo(0, 2); c.closePath(); c.fill();
      c.strokeStyle = "#c9d2e3"; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, -4); c.lineTo(0, -26); c.stroke();
      c.restore();
      /* blinking light */
      if (Math.sin(t * 3 + i * 2) > 0.2) {
        c.fillStyle = "#ff4d4d";
        c.beginPath(); c.arc(x, top - 196, 4, 0, Math.PI * 2); c.fill();
      }
    }
  }

  /* ---------- characters ---------- */
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.max(0, Math.min(255, r + amt)); g = Math.max(0, Math.min(255, g + amt)); b = Math.max(0, Math.min(255, b + amt));
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  /* Costume switch. "current" is the live scout drawn below.
     Drafts live in looks.js and register on RidgeSoldierLooks.
     Dev preview (not linked from the game): looks.html
     To adopt a draft later: set SOLDIER_LOOK to "a"–"d" or pixel looks "e", "f", "g"
     and load looks.js after this file. Phone cards read window.SOLDIER_LOOK. */
  var SOLDIER_LOOK = "current";
  function lookId() {
    var id = root.SOLDIER_LOOK || SOLDIER_LOOK || "current";
    if (id !== "current" && (!root.RidgeSoldierLooks || !root.RidgeSoldierLooks[id])) return "current";
    return id;
  }
  function soldierStyle() {
    var id = lookId();
    if (id === "current") return null;
    var bank = root.RidgeSoldierLooks;
    return (bank && bank[id] && bank[id].stand && bank[id].prone) ? bank[id] : null;
  }

  /* Flat on the ground, gun forward. Origin is the feet, facing right. */
  function drawProne(c, p, t) {
    var style = soldierStyle();
    if (style) { style.prone(c, p, look(p), t || 0); return; }
    var col = look(p).color;
    var dark = shade(col, -60);
    c.fillStyle = "#1a1d2b";
    c.fillRect(-22, -6, 11, 5);
    c.fillRect(-16, -6, 8, 5);
    c.strokeStyle = "#2b3147";
    c.lineWidth = 6;
    c.lineCap = "round";
    c.beginPath(); c.moveTo(-18, -7); c.lineTo(0, -8); c.stroke();
    c.fillStyle = col;
    roundRect(c, -4, -15, 24, 11, 4);
    c.fill();
    c.fillStyle = dark;
    c.fillRect(-4, -9, 24, 3);
    c.fillStyle = "#f1c9a0";
    c.beginPath(); c.arc(20, -10, 6.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = dark;
    c.beginPath(); c.arc(19, -12, 7, Math.PI, Math.PI * 2); c.fill();
    c.fillRect(11, -13, 16, 3);
    c.fillStyle = "#1b2238";
    c.fillRect(20, -12, 6, 2.5);
    c.strokeStyle = "#f1c9a0";
    c.lineWidth = 5;
    c.beginPath(); c.moveTo(8, -8); c.lineTo(16, -8); c.stroke();
    c.strokeStyle = "#3a3f52";
    c.lineWidth = 5;
    c.beginPath(); c.moveTo(14, -8); c.lineTo(36, -8); c.stroke();
    c.strokeStyle = p.weapon === "laser" ? "#6ff0ff" : p.weapon === "spread" ? "#ffb347" : "#707890";
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(20, -11); c.lineTo(34, -11); c.stroke();
  }

  function look(p) {
    var list = E.CAST || [], i;
    for (i = 0; i < list.length; i++) if (list[i].id === p.who) return list[i];
    return { id: "", name: "", color: E.COLORS[p.slot] || "#ff6a3d", helm: p.slot || 0 };
  }

  function drawHelm(c, helm, col, dark) {
    c.fillStyle = dark;
    if (helm === 1) {
      c.beginPath(); c.moveTo(-8, -46); c.lineTo(0, -64); c.lineTo(8, -46); c.closePath(); c.fill();
      c.fillRect(-13, -48, 26, 5);
    } else if (helm === 2) {
      c.beginPath(); c.arc(0, -46, 11, Math.PI, Math.PI * 2); c.fill();
      c.fillRect(-16, -47, 32, 4);
    } else if (helm === 3) {
      c.fillRect(-7, -62, 14, 16);
      c.fillRect(-12, -48, 24, 5);
    } else {
      c.beginPath(); c.arc(0, -48, 10, Math.PI, Math.PI * 2); c.fill();
      c.fillRect(-12, -49, 24, 3);
    }
    c.fillStyle = "#1b2238";
    c.fillRect(2, -48, helm === 2 ? 10 : 8, 3);
    c.fillStyle = col;
  }

  /* A ridge scout. Drawn facing right in a 30 x 54 box; flipped by face. */
  function drawPlayer(c, p, t) {
    if (p.out) return;
    var who = look(p);
    var col = who.color;
    var dark = shade(col, -60);
    c.save();
    c.translate(p.x + E.PW / 2, p.y + E.PH);
    if (p.inv > 0 && !p.down && Math.floor(t * 14) % 2 === 0) c.globalAlpha = 0.45;
    if (p.face < 0) c.scale(-1, 1);
    if (p.down) {
      /* lying on the back */
      c.translate(0, -17);
      c.rotate(-Math.PI / 2);
      c.translate(-E.PH / 2 + 6, -E.PW / 2);
    } else if (p.crouch) {
      drawProne(c, p, t);
      c.restore();
      if (p.mark === false) return;
      c.fillStyle = col;
      c.beginPath();
      var tip = p.y + E.PH - E.CROUCH_H - 6;
      c.moveTo(p.x + E.PW / 2 - 5, tip); c.lineTo(p.x + E.PW / 2 + 5, tip); c.lineTo(p.x + E.PW / 2, tip + 7);
      c.closePath(); c.fill();
      return;
    }
    var style = soldierStyle();
    if (style) {
      style.stand(c, p, who, t || 0);
      c.restore();
      drawPlayerTags(c, p, t, col);
      return;
    }
    var crouch = 0;
    var swing = p.onGround ? Math.sin(p.run) * 7 : 0;
    /* legs */
    c.fillStyle = "#2b3147";
    c.strokeStyle = "#2b3147";
    c.lineWidth = 8; c.lineCap = "round";
    c.beginPath(); c.moveTo(-4, -20 + crouch * 0.6); c.lineTo(-6 + swing, -2); c.stroke();
    c.beginPath(); c.moveTo(4, -20 + crouch * 0.6); c.lineTo(6 - swing, -2); c.stroke();
    /* boots */
    c.fillStyle = "#1a1d2b";
    c.fillRect(-12 + swing, -5, 13, 5);
    c.fillRect(0 - swing, -5, 13, 5);
    /* torso */
    c.fillStyle = col;
    roundRect(c, -11, -40 + crouch, 22, 22 - crouch * 0.4, 6);
    c.fill();
    c.fillStyle = dark;
    c.fillRect(-11, -24 + crouch * 0.6, 22, 4);
    /* head */
    c.fillStyle = "#f1c9a0";
    c.beginPath(); c.arc(1, -46, 9, 0, Math.PI * 2); c.fill();
    drawHelm(c, who.helm, col, dark);

    /* arm + gun along aim */
    var a = E.AIM[p.aim];
    var ax = a[0] * (p.face < 0 ? -1 : 1), ay = a[1];
    var sx = 2, sy = -30 + crouch;
    c.strokeStyle = "#f1c9a0";
    c.lineWidth = 6;
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + ax * 12, sy + ay * 12); c.stroke();
    c.strokeStyle = "#3a3f52";
    c.lineWidth = 6;
    c.beginPath(); c.moveTo(sx + ax * 8, sy + ay * 8); c.lineTo(sx + ax * 30, sy + ay * 30); c.stroke();
    c.strokeStyle = p.weapon === "laser" ? "#6ff0ff" : p.weapon === "spread" ? "#ffb347" : "#707890";
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(sx + ax * 14, sy + ay * 14 - 3); c.lineTo(sx + ax * 28, sy + ay * 28 - 3); c.stroke();
    c.restore();
    drawPlayerTags(c, p, t, col);
  }

  function drawPlayerTags(c, p, t, col) {
    if (p.shield > 0 && !p.down) {
      var sx2 = p.x + E.PW / 2, sy2 = p.y + E.PH / 2;
      c.strokeStyle = "rgba(126,231,255," + (0.45 + 0.25 * Math.sin(t * 8)) + ")";
      c.lineWidth = 3;
      c.beginPath(); c.arc(sx2, sy2, 34, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = "rgba(200,250,255,0.7)"; c.lineWidth = 1.5;
      c.beginPath(); c.arc(sx2, sy2, 28, 0, Math.PI * 2); c.stroke();
    }
    if (p.bub) {
      var bx = p.x + E.PW / 2, by = p.y + E.PH / 2;
      c.fillStyle = "rgba(170, 220, 255, 0.28)";
      c.beginPath(); c.arc(bx, by, 28, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "rgba(220, 245, 255, 0.85)";
      c.lineWidth = 3;
      c.beginPath(); c.arc(bx, by, 28, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = "rgba(255,255,255,0.45)";
      c.lineWidth = 2;
      c.beginPath(); c.arc(bx - 8, by - 8, 8, 0.2, 2.2); c.stroke();
    }
    /* color and name so you can tell who you are */
    if (!p.down && !p.bub && p.mark !== false) {
      var lift = 0, sty = soldierStyle();
      if (sty && sty.headroom) lift = sty.headroom;
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(p.x + E.PW / 2 - 6, p.y - 16 - lift); c.lineTo(p.x + E.PW / 2 + 6, p.y - 16 - lift); c.lineTo(p.x + E.PW / 2, p.y - 8 - lift);
      c.closePath(); c.fill();
      if (p.name) {
        c.font = "bold 11px sans-serif";
        c.textAlign = "center";
        c.fillStyle = "#fff6e8";
        c.fillText(String(p.name).slice(0, 10), p.x + E.PW / 2, p.y - 20 - lift);
      }
    } else if (p.down) {
      /* countdown ring: bright while a friend can still save the life */
      var cx = p.x + E.PW / 2, cy = p.y + E.PH - 16;
      var total = 7, tdown = p.downT || 0, left = Math.max(0, 1 - tdown / total);
      c.strokeStyle = "rgba(255,255,255,0.28)"; c.lineWidth = 4;
      c.beginPath(); c.arc(cx, cy, 22, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = tdown < 5 ? col : "#8a93a8"; c.lineWidth = 5;
      c.beginPath(); c.arc(cx, cy, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); c.stroke();
    }
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function drawEnemy(c, e, t) {
    c.save();
    var flash = e.flash > 0;
    if (e.kind === "grunt") {
      c.translate(e.x + e.w / 2, e.y + e.h);
      if (e.face > 0) c.scale(-1, 1);
      c.fillStyle = flash ? "#fff" : "#6d5a8e";
      c.fillRect(-8, -18, 6, 18); c.fillRect(2, -18, 6, 18);
      roundRect(c, -13, -40, 26, 24, 6); c.fill();
      c.fillStyle = flash ? "#fff" : "#4a3c66";
      c.beginPath(); c.arc(0, -45, 9, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#ff5a5a";
      c.fillRect(-8, -47, 5, 3);
      c.strokeStyle = "#2b2f40"; c.lineWidth = 5;
      c.beginPath(); c.moveTo(-4, -30); c.lineTo(-26, -28); c.stroke();
    } else if (e.kind === "runner") {
      c.translate(e.x + e.w / 2, e.y + e.h);
      if (e.face > 0) c.scale(-1, 1);
      var leg = Math.sin(e.t * 14) * 6;
      c.strokeStyle = flash ? "#fff" : "#8a4a3a"; c.lineWidth = 5; c.lineCap = "round";
      c.beginPath(); c.moveTo(-3, -14); c.lineTo(-8 + leg, 0); c.stroke();
      c.beginPath(); c.moveTo(3, -14); c.lineTo(8 - leg, 0); c.stroke();
      c.fillStyle = flash ? "#fff" : "#b5623f";
      c.beginPath(); c.ellipse(0, -22, 18, 11, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#ffd23f";
      c.beginPath(); c.arc(-12, -24, 3, 0, Math.PI * 2); c.fill();
    } else if (e.kind === "turret") {
      c.translate(e.x + e.w / 2, e.y + e.h);
      c.fillStyle = flash ? "#fff" : "#4c566e";
      c.beginPath(); c.moveTo(-24, 0); c.lineTo(-16, -22); c.lineTo(16, -22); c.lineTo(24, 0); c.closePath(); c.fill();
      c.fillStyle = flash ? "#fff" : "#7c879f";
      c.beginPath(); c.arc(0, -26, 15, Math.PI, 0); c.fill();
      c.strokeStyle = "#2b3147"; c.lineWidth = 6;
      c.beginPath(); c.moveTo(-6, -28); c.lineTo(-30, -24); c.stroke();
      c.fillStyle = "#ff5a5a";
      c.beginPath(); c.arc(0, -30, 3, 0, Math.PI * 2); c.fill();
    } else if (e.kind === "drone") {
      c.translate(e.x + e.w / 2, e.y + e.h / 2);
      c.fillStyle = "rgba(200,220,255,0.35)";
      var spin = (t * 30) % 1;
      c.fillRect(-30 + spin * 6, -16, 22, 3);
      c.fillRect(8 - spin * 6, -16, 22, 3);
      c.fillStyle = flash ? "#fff" : "#5a6a8e";
      c.beginPath(); c.ellipse(0, 0, 22, 12, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#ff5a5a";
      c.beginPath(); c.arc(-6, 0, 4, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  function drawBoss(c, bo, cam, t) {
    var x = bo.x - cam;
    c.save();
    c.translate(x, bo.y);
    var flash = bo.flash > 0;
    /* legs */
    var step = Math.sin(bo.step * 3) * 8;
    c.strokeStyle = flash ? "#fff" : "#3a4258"; c.lineWidth = 18; c.lineCap = "round";
    c.beginPath(); c.moveTo(70, 180); c.lineTo(50 + step, 250); c.stroke();
    c.beginPath(); c.moveTo(160, 180); c.lineTo(180 - step, 250); c.stroke();
    c.fillStyle = flash ? "#fff" : "#232838";
    c.fillRect(24 + step, 242, 56, 10);
    c.fillRect(154 - step, 242, 56, 10);
    /* body */
    c.fillStyle = flash ? "#fff" : "#4a5570";
    roundRect(c, 20, 100, 190, 90, 18); c.fill();
    c.fillStyle = flash ? "#fff" : "#364058";
    roundRect(c, 40, 118, 150, 30, 8); c.fill();
    /* hazard stripes */
    c.fillStyle = "#e8b23a";
    var k;
    for (k = 0; k < 6; k++) { c.save(); c.beginPath(); c.rect(48 + k * 24, 120, 10, 26); c.clip(); c.fillRect(40 + k * 24, 118, 30, 30); c.restore(); }
    /* radar dish on top (weak point), on a neck */
    c.fillStyle = flash ? "#fff" : "#5b6786";
    c.fillRect(bo.w * 0.5 - 11, 56, 22, 54);
    c.save();
    c.translate(bo.w * 0.5, 58);
    c.rotate(Math.sin(t * 0.8) * 0.35 - 0.3);
    c.fillStyle = flash ? "#fff" : "#b9c4da";
    c.beginPath(); c.arc(0, 0, 58, Math.PI * 1.1, Math.PI * 1.9); c.lineTo(0, 10); c.closePath(); c.fill();
    c.fillStyle = flash ? "#fff" : "#7f8ba6";
    c.beginPath(); c.arc(0, 0, 44, Math.PI * 1.15, Math.PI * 1.85); c.lineTo(0, 4); c.closePath(); c.fill();
    var pulse = 0.6 + 0.4 * Math.sin(t * 6);
    c.fillStyle = "rgba(120,240,255," + pulse.toFixed(2) + ")";
    c.beginPath(); c.arc(-26, -26, 12, 0, Math.PI * 2); c.fill();
    c.restore();
    /* side cannon */
    c.fillStyle = flash ? "#fff" : "#2b3147";
    c.fillRect(-20, 140, 50, 14);
    /* eye */
    c.fillStyle = bo.phase === 2 ? "#ff4d4d" : "#ffd23f";
    c.beginPath(); c.arc(60, 165, 7, 0, Math.PI * 2); c.fill();
    if (bo.weak > 0) {
      var glow = 0.45 + 0.55 * Math.abs(Math.sin(t * 10));
      c.fillStyle = "rgba(255, 220, 90, " + glow.toFixed(2) + ")";
      c.beginPath(); c.arc(bo.w * 0.5, 70, 16, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#fff6e8"; c.lineWidth = 3;
      c.beginPath(); c.arc(bo.w * 0.5, 70, 22, 0, Math.PI * 2); c.stroke();
    }
    c.restore();

    if (bo.beam > 0) {
      var by = bo.beamY;
      var on = bo.beam < 1.0;
      c.save();
      c.globalAlpha = on ? 0.9 : 0.35;
      c.fillStyle = on ? "#ff5a6e" : "#ffb3bd";
      c.fillRect(0, by - (on ? 7 : 2), x + 30, on ? 14 : 4);
      if (on) { c.fillStyle = "#fff"; c.fillRect(0, by - 2, x + 30, 4); }
      c.restore();
    }
  }

  function drawBullets(c, S) {
    var i, b;
    for (i = 0; i < S.bullets.length; i++) {
      b = S.bullets[i];
      var x = b.x - S.cam, y = b.y;
      if (b.kind === "l") {
        var l = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        c.strokeStyle = "#7df3ff"; c.lineWidth = 2 + (b.dmg || 1) * 2; c.lineCap = "round";
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - b.vx / l * 34, y - b.vy / l * 34); c.stroke();
        c.strokeStyle = "#fff"; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - b.vx / l * 34, y - b.vy / l * 34); c.stroke();
      } else {
        c.fillStyle = b.kind === "s" ? "#ffc25a" : "#fff3b0";
        c.beginPath(); c.arc(x, y, b.kind === "s" ? 4 : 3.5, 0, Math.PI * 2); c.fill();
      }
    }
    for (i = 0; i < S.ebullets.length; i++) {
      b = S.ebullets[i];
      x = b.x - S.cam; y = b.y;
      if (b.kind === "shell") {
        c.fillStyle = "#3a3f52";
        c.beginPath(); c.ellipse(x, y, 9, 6, Math.atan2(b.vy, b.vx), 0, Math.PI * 2); c.fill();
        c.fillStyle = "#ff8a3d";
        c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill();
      } else if (b.kind === "bomb") {
        c.fillStyle = "#2c3142";
        c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#ff5a5a";
        c.fillRect(x - 2, y - 10, 4, 4);
      } else if (b.kind === "wave") {
        c.strokeStyle = "rgba(255,180,90,0.85)"; c.lineWidth = 6; c.lineCap = "round";
        c.beginPath(); c.moveTo(x - 10, y); c.quadraticCurveTo(x, y - 16, x + 10, y); c.stroke();
        c.strokeStyle = "rgba(255,240,200,0.7)"; c.lineWidth = 2;
        c.beginPath(); c.moveTo(x - 8, y); c.quadraticCurveTo(x, y - 10, x + 8, y); c.stroke();
      } else {
        c.fillStyle = "#ff6f91";
        c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#ffd1dc";
        c.beginPath(); c.arc(x - 1.5, y - 1.5, 2.5, 0, Math.PI * 2); c.fill();
      }
    }
  }

  function drawCage(c, x, y) {
    c.fillStyle = "#1a1d2b";
    c.fillRect(x - 16, y - 28, 32, 36);
    c.strokeStyle = "#d7deef";
    c.lineWidth = 2;
    var i;
    for (i = -12; i <= 12; i += 8) {
      c.beginPath(); c.moveTo(x + i, y - 28); c.lineTo(x + i, y + 8); c.stroke();
    }
    c.strokeRect(x - 16, y - 28, 32, 36);
    c.fillStyle = "#ff6a3d";
    c.fillRect(x - 6, y - 10, 12, 10);
    c.fillStyle = "#f1c9a0";
    c.beginPath(); c.arc(x, y - 14, 5, 0, Math.PI * 2); c.fill();
  }
  function drawPicks(c, S) {
    for (var i = 0; i < S.picks.length; i++) {
      var p = S.picks[i];
      if (p.taken) continue;
      var x = p.x - S.cam, y = p.y + Math.sin(p.bob) * 6;
      if (x < -80 || x > W * (S.zoom || 1) + 80) continue;
      if (p.kind === "cage") { drawCage(c, x, y); continue; }
      /* pod: a little supply capsule with a parachute */
      c.strokeStyle = "rgba(255,255,255,0.5)"; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(x - 14, y - 16); c.lineTo(x - 22, y - 40); c.moveTo(x + 14, y - 16); c.lineTo(x + 22, y - 40); c.stroke();
      c.fillStyle = "#f4ead2";
      c.beginPath(); c.arc(x, y - 40, 24, Math.PI, 0); c.closePath(); c.fill();
      c.fillStyle = "#e2574c";
      c.beginPath(); c.arc(x, y - 40, 24, Math.PI, Math.PI * 1.33); c.lineTo(x, y - 40); c.closePath(); c.fill();
      c.beginPath(); c.arc(x, y - 40, 24, Math.PI * 1.66, Math.PI * 2); c.lineTo(x, y - 40); c.closePath(); c.fill();
      c.fillStyle = "#2a3147";
      roundRect(c, x - 17, y - 17, 34, 34, 8); c.fill();
      c.strokeStyle = "#ffd23f"; c.lineWidth = 3;
      roundRect(c, x - 17, y - 17, 34, 34, 8); c.stroke();
      if (p.kind === "spread") {
        c.strokeStyle = "#ffb347"; c.lineWidth = 3; c.lineCap = "round";
        c.beginPath(); c.moveTo(x - 8, y + 8); c.lineTo(x + 6, y - 6); c.stroke();
        c.beginPath(); c.moveTo(x - 8, y + 2); c.lineTo(x + 2, y - 8); c.stroke();
        c.beginPath(); c.moveTo(x - 2, y + 8); c.lineTo(x + 8, y - 2); c.stroke();
      } else if (p.kind === "shield") {
        c.strokeStyle = "#7ee7ff"; c.lineWidth = 3;
        c.beginPath(); c.arc(x, y, 10, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.stroke();
      } else if (p.kind === "life") {
        helmet(c, x, y, 0.85, "#f4ead2");
      } else {
        c.strokeStyle = "#6ff0ff"; c.lineWidth = 4; c.lineCap = "round";
        c.beginPath(); c.moveTo(x + 3, y - 10); c.lineTo(x - 5, y + 1); c.lineTo(x + 3, y + 1); c.lineTo(x - 3, y + 10); c.stroke();
      }
    }
  }

  function drawParts(c, S) {
    for (var i = 0; i < S.parts.length; i++) {
      var p = S.parts[i];
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.fillStyle = p.c;
      c.beginPath(); c.arc(p.x - S.cam, p.y, p.r * (p.life / p.max + 0.3), 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
  }

  /* ---------- HUD: drawn icons only ---------- */
  function helmet(c, x, y, s, col) {
    c.save();
    c.translate(x, y); c.scale(s, s);
    c.fillStyle = col;
    c.beginPath(); c.arc(0, 0, 10, Math.PI, 0); c.fill();
    c.fillRect(-13, -1, 26, 4);
    c.fillStyle = "#1b2238";
    c.fillRect(-6, -6, 12, 3);
    c.restore();
  }
  function drawHud(c, S, links) {
    var i;
    /* shared lives */
    var cap = S.maxLives || E.MAX_LIVES || E.START_LIVES;
    var show = Math.max(cap, S.lives);
    if (show > 10) show = 10;
    for (i = 0; i < show; i++) helmet(c, 30 + i * 30, 34, 1, i < S.lives ? "#f4ead2" : "rgba(244,234,210,0.18)");
    /* players: color dot + weapon */
    var n = 0;
    for (i = 0; i < S.players.length; i++) {
      var p = S.players[i];
      if (!p.active) continue;
      var x = 26 + n * 64, y = 66;
      c.fillStyle = E.COLORS[p.slot];
      c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill();
      if (p.down) {
        c.strokeStyle = "#0b1024"; c.lineWidth = 3;
        c.beginPath(); c.moveTo(x - 6, y - 6); c.lineTo(x + 6, y + 6); c.moveTo(x + 6, y - 6); c.lineTo(x - 6, y + 6); c.stroke();
      }
      weaponIcon(c, x + 26, y, p.weapon);
      var lv = p.lv || 1, dot;
      for (dot = 0; dot < 3; dot++) {
        c.fillStyle = dot < lv ? "#ffd27a" : "rgba(255,210,122,0.25)";
        c.beginPath(); c.arc(x + 46, y - 6 + dot * 6, 2.2, 0, Math.PI * 2); c.fill();
      }
      var via = links && links[p.uid];
      if (via === "rtdb") lagIcon(c, x, y + 26, 0.5);
      n++;
    }
    /* boss health */
    if (S.boss && !S.boss.dead && S.boss.intro <= 0) {
      var bw = 360, bx = W / 2 - bw / 2, by = 22;
      c.fillStyle = "rgba(8,12,30,0.7)";
      roundRect(c, bx - 4, by - 4, bw + 8, 18, 9); c.fill();
      c.fillStyle = "#ff5a5a";
      var f = Math.max(0, S.boss.hp / S.boss.max);
      if (f > 0) { roundRect(c, bx, by, bw * f, 10, 5); c.fill(); }
    }
  }
  function weaponIcon(c, x, y, kind) {
    c.save();
    c.translate(x, y);
    if (kind === "spread") {
      c.strokeStyle = "#ffb347"; c.lineWidth = 3; c.lineCap = "round";
      c.beginPath(); c.moveTo(-8, 6); c.lineTo(8, -6); c.stroke();
      c.beginPath(); c.moveTo(-8, 0); c.lineTo(6, -8); c.stroke();
      c.beginPath(); c.moveTo(-4, 8); c.lineTo(8, 0); c.stroke();
    } else if (kind === "laser") {
      c.strokeStyle = "#6ff0ff"; c.lineWidth = 4; c.lineCap = "round";
      c.beginPath(); c.moveTo(3, -9); c.lineTo(-5, 1); c.lineTo(3, 1); c.lineTo(-3, 9); c.stroke();
    } else {
      c.fillStyle = "#c9d2e3";
      c.fillRect(-10, -3, 18, 5);
      c.fillRect(-6, 2, 5, 6);
    }
    c.restore();
  }
  /* lag icon: a gauge with a slash (no text) */
  function lagIcon(c, x, y, s) {
    c.save();
    c.translate(x, y); c.scale(s, s);
    c.strokeStyle = "#ff7a7a"; c.lineWidth = 4; c.lineCap = "round";
    c.beginPath(); c.arc(0, 4, 14, Math.PI, 0); c.stroke();
    c.beginPath(); c.moveTo(0, 4); c.lineTo(8, -6); c.stroke();
    c.beginPath(); c.moveTo(-14, -14); c.lineTo(14, 14); c.stroke();
    c.restore();
  }

  /* ---------- frame ---------- */

  function drawVault(c, S) {
    /* solid bunker walls, so the night sky does not show through */
    c.fillStyle = "#12141c";
    c.fillRect(0, 0, W, H);
    var i;
    c.fillStyle = "#2a2436";
    for (i = -40; i < W + 80; i += 48) {
      var ox = ((i - (S.cam % 48)) | 0);
      c.fillRect(ox, 0, 46, 70);
      c.fillRect(ox, H - 28, 46, 28);
    }
    c.fillStyle = "rgba(255, 180, 90, 0.05)";
    c.fillRect(0, 80, W, H - 120);
  }

  function drawBlocks(c, S) {
    if (!S.blocks) return;
    var i, b, x, y;
    for (i = 0; i < S.blocks.length; i++) {
      b = S.blocks[i];
      if (b.gone) continue;
      x = b.x - S.cam; y = b.y;
      if (x > W || x + b.w < 0) continue;
      if (b.kind === "prize") {
        c.fillStyle = b.used ? "#6b7388" : "#e2b13a";
        c.fillRect(x, y, b.w, b.h);
        c.fillStyle = b.used ? "#9aa3b5" : "#ffe58a";
        c.fillRect(x + 3, y + 3, b.w - 6, 5);
        if (!b.used) {
          c.strokeStyle = "#6a3d12"; c.lineWidth = 3; c.lineCap = "round";
          /* a drawn gem mark, not a letter */
          c.beginPath(); c.moveTo(x + 16, y + 8); c.lineTo(x + 24, y + 16); c.lineTo(x + 16, y + 24); c.lineTo(x + 8, y + 16); c.closePath(); c.stroke();
        }
      } else if (b.kind === "metal") {
        c.fillStyle = "#6b7388";
        c.fillRect(x, y, b.w, b.h);
        c.fillStyle = "#9aa3b5";
        c.fillRect(x + 3, y + 3, b.w - 6, 4);
        c.fillStyle = "#3e4454";
        c.fillRect(x + 8, y + 12, b.w - 16, 8);
      } else {
        c.fillStyle = "#b56a3a";
        c.fillRect(x, y, b.w, b.h);
        c.fillStyle = "#d08952";
        c.fillRect(x + 2, y + 2, b.w - 4, 4);
        c.strokeStyle = "#6a3518"; c.lineWidth = 2;
        c.beginPath(); c.moveTo(x, y + 16); c.lineTo(x + b.w, y + 16); c.moveTo(x + 16, y); c.lineTo(x + 16, y + b.h); c.stroke();
      }
      c.strokeStyle = "rgba(0,0,0,0.35)"; c.lineWidth = 2;
      c.strokeRect(x + 1, y + 1, b.w - 2, b.h - 2);
    }
  }

  function drawPipes(c, S) {
    if (!S.pipes) return;
    var i, p, x, y;
    for (i = 0; i < S.pipes.length; i++) {
      p = S.pipes[i];
      x = p.x - S.cam; y = p.y;
      if (x > W + 40 || x < -80) continue;
      /* body */
      c.fillStyle = "#1e6a42";
      c.fillRect(x + 6, y + 16, 44, 48);
      c.fillStyle = "#2f8f5b";
      c.fillRect(x + 10, y + 16, 10, 48);
      c.fillStyle = "#165233";
      c.fillRect(x + 38, y + 16, 8, 48);
      /* lip */
      var lipY = p.dir === "up" ? y + 48 : y;
      c.fillStyle = "#247a4c";
      c.fillRect(x, lipY, 56, 18);
      c.fillStyle = "#3aaa6c";
      c.fillRect(x + 4, lipY + 2, 14, 14);
      c.fillStyle = "#1a5a38";
      c.fillRect(x + 40, lipY + 2, 12, 14);
      /* dark opening */
      c.fillStyle = "#0b2416";
      if (p.dir === "down") c.fillRect(x + 8, y + 4, 40, 10);
      else c.fillRect(x + 8, y + 50, 40, 10);
      /* a high pipe is easy to miss against the sky */
      if (p.y < 140 && p.dir === "down") {
        c.strokeStyle = "#d6ff8a";
        c.lineWidth = 3;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(x + 14, y - 16);
        c.lineTo(x + 28, y - 4);
        c.lineTo(x + 42, y - 16);
        c.stroke();
        c.fillStyle = "#e8ffb0";
        c.beginPath(); c.arc(x + 28, y - 26, 4, 0, Math.PI * 2); c.fill();
      }
    }
  }

  function drawDoors(c, S) {
    if (!S.doors) return;
    var i, d, x, y;
    for (i = 0; i < S.doors.length; i++) {
      d = S.doors[i];
      x = d.x - S.cam; y = d.y;
      if (x > W + 40 || x < -80) continue;
      c.fillStyle = "#1a1624";
      c.beginPath();
      c.moveTo(x, y + 80);
      c.lineTo(x, y + 22);
      c.quadraticCurveTo(x + 26, y - 8, x + 52, y + 22);
      c.lineTo(x + 52, y + 80);
      c.closePath(); c.fill();
      c.fillStyle = "#3a2e18";
      c.fillRect(x + 6, y + 24, 40, 56);
      c.strokeStyle = "#c9a45c"; c.lineWidth = 3;
      c.strokeRect(x + 8, y + 26, 36, 52);
      c.fillStyle = "#e2b13a";
      c.beginPath(); c.arc(x + 36, y + 52, 4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#ffe7a8";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x + 18, y - 8);
      c.lineTo(x + 26, y - 18);
      c.lineTo(x + 34, y - 8);
      c.stroke();
    }
  }

  function draw(c, S, t, links) {
    init();
    var zoom = S.zoom || 1;
    c.save();
    if (zoom > 1.001) c.scale(1 / zoom, 1 / zoom);
    if (S.theme === "vault") drawVault(c, S);
    else {
      c.drawImage(sky, 0, 0, W * (S.zoom || 1), H * (S.zoom || 1));
      blitLoop(c, far, S.cam * 0.15, farW);
      blitLoop(c, mid, S.cam * 0.35, midW);
      drawProps(c, S, t);
    }
    drawTerrain(c, S);
    drawGaps(c, S, t);
    drawDoors(c, S);
    drawBlocks(c, S);
    drawPicks(c, S);
    var i;
    for (i = 0; i < S.enemies.length; i++) {
      var e = S.enemies[i];
      c.save(); c.translate(-S.cam, 0); drawEnemy(c, e, t); c.restore();
    }
    if (S.boss) drawBoss(c, S.boss, S.cam, t);
    for (i = 0; i < S.players.length; i++) {
      var p = S.players[i];
      if (!p.active) continue;
      c.save(); c.translate(-S.cam, 0); drawPlayer(c, p, t); c.restore();
    }
    drawPipes(c, S);
    drawBullets(c, S);
    drawParts(c, S);
    if (S.transit > 0) {
      c.fillStyle = "rgba(0,0,0," + (1 - Math.abs(S.transit - 0.22) / 0.22) + ")";
      c.fillRect(0, 0, W, H);
    }
    c.restore();
    if (!S.attract) {
      drawHud(c, S, links);
      drawBanner(c, S);
    }
  }
  function drawBanner(c, S) {
    if (!S.banner || S.banner.until <= S.t) return;
    var text = String(S.banner.text || "");
    c.save();
    c.font = "bold 34px sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    var w = Math.min(860, c.measureText(text).width + 56);
    c.fillStyle = "#070d22";
    roundRect(c, 480 - w / 2, 86, w, 64, 16);
    c.fill();
    c.strokeStyle = "#ffd27a";
    c.lineWidth = 3;
    roundRect(c, 480 - w / 2, 86, w, 64, 16);
    c.stroke();
    c.fillStyle = "#fff6e8";
    c.fillText(text, 480, 118);
    c.restore();
  }
  function cam0() { return 0; }

  function drawGaps(c, S, t) {
    if (S.theme === "vault") return;
    var i, G = groundsOf(S), cam = S.cam;
    for (i = 0; i < G.length - 1; i++) {
      var a = G[i], b = G[i + 1];
      var x0 = a[0] + a[1] - cam, x1 = b[0] - cam;
      if (x1 < 0 || x0 > W) continue;
      var top = Math.max(a[2], b[2]) + 30;
      var g = c.createLinearGradient(0, top, 0, H);
      g.addColorStop(0, "#1a4a80");
      g.addColorStop(1, "#0a2448");
      c.fillStyle = g;
      c.fillRect(x0, top, x1 - x0, H - top);
      c.strokeStyle = "rgba(200,230,255,0.45)"; c.lineWidth = 2;
      c.beginPath();
      for (var x = x0; x <= x1; x += 8) {
        var y = top + Math.sin(x * 0.08 + t * 3) * 3;
        if (x === x0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
  }

  root.RidgeArt = {
    draw: draw, drawPlayer: drawPlayer, lagIcon: lagIcon, helmet: helmet,
    weaponIcon: weaponIcon, roundRect: roundRect, lookId: lookId, shade: shade
  };
})(window);
