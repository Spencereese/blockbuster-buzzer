/* Ridgefire soldier drafts. Not used until SOLDIER_LOOK in art.js
   is "a", "b", "c", or "d" and this file is loaded after art.js.
   Phone cards switch when window.SOLDIER_LOOK is the same id and this
   file is loaded before the phone app. Preview: looks.html.
   Ash helm 0 is low and round, Bolt helm 1 points up, Nova helm 2 is
   wide, Pike helm 3 is tall. Stats do not change. */
(function (root) {
  "use strict";

  var INK = "#100c14";
  var SKIN = "#f1c9a0";
  var PANTS = "#1a2030";
  var BOOT = "#0e1118";

  function shade(hex, amt) {
    var n = parseInt(String(hex).slice(1), 16);
    var r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt));
    var g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
    var b = Math.max(0, Math.min(255, (n & 255) + amt));
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  function rr(c, x, y, w, h, rad) { root.RidgeArt.roundRect(c, x, y, w, h, rad); }
  function helmOf(who) { return (who && typeof who.helm === "number") ? who.helm : 0; }
  function aimOf(p) {
    var list = root.RidgeEngine && root.RidgeEngine.AIM;
    var a = (list && list[p.aim]) || [1, 0];
    var face = p.face < 0 ? -1 : 1;
    return [a[0] * face, a[1]];
  }
  function motion(p, t) {
    var run = p.run || 0;
    var swing = (p.onGround && !p.down) ? Math.sin(run) * 7 : 0;
    var moving = Math.abs(swing) > 2;
    var bob = 0;
    if (p.onGround && !p.down && !moving && Math.sin((t || 0) * 3.1 + (p.slot || 0)) > 0) bob = -1;
    var flap = Math.sin((t || 0) * 9 + run * 2);
    if (moving || !p.onGround) flap *= 5;
    else flap *= 2.4;
    return {
      swing: swing, air: !p.onGround && !p.down, bob: bob, flap: flap,
      flash: (p.cool || 0) > 0.09, moving: moving
    };
  }
  function rail(p, fallback) {
    if (p.weapon === "laser") return "#6ff0ff";
    if (p.weapon === "spread") return "#ffb347";
    return fallback;
  }
  function legs(c, rig, pants, boot, thick) {
    var yb = rig.bob || 0;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.strokeStyle = pants;
    c.lineWidth = thick || 8;
    if (rig.air) {
      c.beginPath(); c.moveTo(-5, -22 + yb); c.lineTo(-11, -13 + yb); c.lineTo(-3, -5 + yb); c.stroke();
      c.beginPath(); c.moveTo(5, -22 + yb); c.lineTo(11, -12 + yb); c.lineTo(3, -4 + yb); c.stroke();
      c.fillStyle = boot;
      c.fillRect(-9, -7 + yb, 11, 5);
      c.fillRect(1, -6 + yb, 11, 5);
      return;
    }
    var s = rig.swing;
    c.beginPath(); c.moveTo(-4, -20 + yb); c.lineTo(-7 + s, -2); c.stroke();
    c.beginPath(); c.moveTo(4, -20 + yb); c.lineTo(7 - s, -2); c.stroke();
    c.fillStyle = boot;
    c.fillRect(-15 + s, -6, 15, 6);
    c.fillRect(-1 - s, -6, 15, 6);
  }
  function blast(c, x, y, kind) {
    if (kind === "star") {
      c.fillStyle = "#fff6c8";
      c.beginPath();
      c.moveTo(x, y - 7); c.lineTo(x + 2, y - 2); c.lineTo(x + 8, y); c.lineTo(x + 2, y + 2);
      c.lineTo(x, y + 7); c.lineTo(x - 2, y + 2); c.lineTo(x - 8, y); c.lineTo(x - 2, y - 2);
      c.closePath(); c.fill();
      c.fillStyle = "#ff9a2e";
      c.beginPath(); c.arc(x, y, 2.2, 0, Math.PI * 2); c.fill();
      return;
    }
    c.fillStyle = kind === "neon" ? "#f4fbff" : "#fff3c4";
    c.beginPath(); c.arc(x, y, kind === "neon" ? 4 : 5, 0, Math.PI * 2); c.fill();
    c.fillStyle = kind === "neon" ? "#7ef0ff" : "#ff9a32";
    c.beginPath(); c.arc(x, y, 2.4, 0, Math.PI * 2); c.fill();
  }
  function visor(c, x, y, w, h, lite) {
    c.fillStyle = "#041018";
    c.fillRect(x, y, w, h);
    c.save();
    c.shadowColor = lite;
    c.shadowBlur = 6;
    c.fillStyle = "#f7fbff";
    c.fillRect(x + 1, y + 1, w - 2, Math.max(1, h - 2));
    c.restore();
  }

  /* ---------- A. Modern commando ---------- */
  function helmA(c, helm, col, dark, lite) {
    if (helm === 0) {
      c.fillStyle = SKIN;
      c.beginPath(); c.arc(2, -47, 8, 0, Math.PI * 2); c.fill();
      c.fillStyle = dark;
      c.beginPath(); c.arc(1, -50, 10, Math.PI * 1.02, Math.PI * 1.98); c.fill();
      c.fillRect(-10, -50, 22, 4);
      visor(c, 3, -48, 8, 3, lite);
      return;
    }
    c.fillStyle = dark;
    c.beginPath(); c.arc(1, -47, 10, 0, Math.PI * 2); c.fill();
    c.fillStyle = col;
    c.beginPath(); c.arc(1, -49, 10, Math.PI, 0); c.fill();
    if (helm === 1) {
      c.strokeStyle = col; c.lineWidth = 3; c.lineCap = "round";
      c.beginPath(); c.moveTo(-5, -54); c.lineTo(-13, -66); c.stroke();
      c.fillStyle = lite;
      c.beginPath(); c.arc(-13, -66, 2.6, 0, Math.PI * 2); c.fill();
      visor(c, -2, -48, 13, 4, lite);
    } else if (helm === 2) {
      c.fillStyle = INK;
      c.fillRect(-22, -53, 44, 7);
      c.fillStyle = col;
      c.fillRect(-20, -52, 40, 4);
      c.fillStyle = dark;
      c.fillRect(6, -62, 12, 9);
      c.fillStyle = lite;
      c.fillRect(8, -60, 8, 3);
      visor(c, 0, -47, 12, 3, lite);
    } else {
      visor(c, -2, -48, 13, 4, lite);
    }
  }
  function packPike(c, col, lite) {
    c.fillStyle = "#232a3c";
    rr(c, -21, -42, 10, 18, 2); c.fill();
    c.fillStyle = col;
    c.fillRect(-19, -36, 6, 3);
    c.strokeStyle = col; c.lineWidth = 3; c.lineCap = "round";
    c.beginPath(); c.moveTo(-16, -42); c.lineTo(-20, -65); c.stroke();
    c.fillStyle = lite;
    c.beginPath(); c.arc(-20, -65, 3, 0, Math.PI * 2); c.fill();
  }
  function gunA(c, p, col, lite, rig, sx, sy, reach) {
    var a = aimOf(p), ax = a[0], ay = a[1];
    c.strokeStyle = "#243044"; c.lineWidth = 6; c.lineCap = "round";
    c.beginPath(); c.moveTo(sx - 4, sy + 2); c.lineTo(sx + ax * 9, sy + ay * 9); c.stroke();
    c.strokeStyle = "#46506a"; c.lineWidth = 5;
    c.beginPath(); c.moveTo(sx + ax * 6, sy + ay * 6); c.lineTo(sx + ax * reach, sy + ay * reach); c.stroke();
    c.strokeStyle = rail(p, lite); c.lineWidth = 2;
    c.beginPath();
    c.moveTo(sx + ax * 12, sy + ay * 12 - ay * 0 - 3);
    c.lineTo(sx + ax * (reach - 6), sy + ay * (reach - 6) - 3);
    c.stroke();
    c.strokeStyle = col; c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(sx + ax * 13, sy + ay * 13);
    c.lineTo(sx + ax * 13 + 1, sy + ay * 13 + 7);
    c.stroke();
    var tx = sx + ax * reach, ty = sy + ay * reach;
    var px = -ay, py = ax;
    c.strokeStyle = "#e7eefc"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(tx + px * 2.2, ty + py * 2.2); c.lineTo(tx - px * 2.2, ty - py * 2.2); c.stroke();
    c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx + ax * 5, ty + ay * 5); c.stroke();
    if (rig.flash) blast(c, tx + ax * 9, ty + ay * 9, "hot");
  }
  function standA(c, p, who, t) {
    var col = who.color, dark = shade(col, -72), lite = shade(col, 55);
    var helm = helmOf(who), rig = motion(p, t);
    c.translate(0, rig.bob);
    if (helm === 3) packPike(c, col, lite);
    if (helm === 0) {
      c.fillStyle = "#232a3c";
      c.fillRect(-16, -30, 6, 8);
      c.fillStyle = col;
      c.fillRect(-15, -28, 4, 2);
    }
    legs(c, rig, PANTS, BOOT, 8);
    c.fillStyle = INK;
    rr(c, -13, -43, 26, 26, 5); c.fill();
    c.fillStyle = col;
    rr(c, -12, -42, 24, 24, 4); c.fill();
    c.fillStyle = dark;
    c.fillRect(-12, -33, 24, 5);
    c.fillRect(-9, -41, 4, 12);
    c.fillStyle = lite;
    c.fillRect(-12, -29, 24, 2);
    helmA(c, helm, col, dark, lite);
    gunA(c, p, col, lite, rig, 6, -32, 30);
  }
  function proneA(c, p, who, t) {
    var col = who.color, dark = shade(col, -72), lite = shade(col, 55);
    var helm = helmOf(who), rig = motion(p, t);
    c.fillStyle = BOOT;
    c.fillRect(-26, -7, 12, 5);
    c.strokeStyle = PANTS; c.lineWidth = 6; c.lineCap = "round";
    c.beginPath(); c.moveTo(-16, -8); c.lineTo(2, -9); c.stroke();
    if (helm === 3) {
      c.fillStyle = "#232a3c";
      c.fillRect(-4, -16, 8, 8);
      c.strokeStyle = col; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-2, -16); c.lineTo(-4, -24); c.stroke();
      c.fillStyle = lite;
      c.beginPath(); c.arc(-4, -24, 2, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = col;
    rr(c, 0, -16, 26, 12, 3); c.fill();
    c.fillStyle = dark;
    c.fillRect(0, -10, 26, 3);
    c.fillStyle = lite;
    c.fillRect(0, -13, 26, 2);
    if (helm === 2) {
      c.fillStyle = col;
      c.fillRect(14, -20, 22, 4);
    }
    c.fillStyle = helm === 0 ? SKIN : dark;
    c.beginPath(); c.arc(24, -11, 6, 0, Math.PI * 2); c.fill();
    if (helm === 1) {
      c.strokeStyle = col; c.lineWidth = 2;
      c.beginPath(); c.moveTo(20, -16); c.lineTo(16, -23); c.stroke();
    }
    c.fillStyle = "#041018";
    c.fillRect(24, -12, 6, 2);
    c.fillStyle = lite;
    c.fillRect(25, -11.5, 4, 1);
    gunA(c, { aim: 0, face: 1, weapon: p.weapon, cool: p.cool }, col, lite, rig, 28, -8, 16);
  }

  /* ---------- B. 80s action hero ---------- */
  function tails(c, x, y, col, flap, n, len) {
    var i, o;
    c.strokeStyle = col;
    c.lineWidth = 3.5;
    c.lineCap = "round";
    for (i = 0; i < n; i++) {
      o = (i - (n - 1) / 2) * 5;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x - len * 0.45, y + 6 + flap + o, x - len, y + 10 - flap * 0.5 + o);
      c.stroke();
    }
  }
  function plate(c, x, y, w, h, r, fill) {
    c.fillStyle = INK;
    rr(c, x - 2, y - 2, w + 4, h + 4, r + 1); c.fill();
    c.fillStyle = fill;
    rr(c, x, y, w, h, r); c.fill();
  }
  function helmB(c, helm, col, dark, flap) {
    if (helm === 2) {
      c.fillStyle = "#3a2418";
      c.beginPath(); c.ellipse(-8, -50, 10, 12, -0.4, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(10, -52, 9, 11, 0.3, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(1, -46, 9, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = SKIN;
    c.beginPath(); c.arc(2, -46, 9, 0, Math.PI * 2); c.fill();
    c.strokeStyle = INK; c.lineWidth = 2;
    c.stroke();
    if (helm === 3) {
      c.fillStyle = INK;
      c.fillRect(-8, -66, 10, 16);
      c.fillStyle = col;
      c.fillRect(-6, -64, 6, 14);
      c.fillStyle = "#1a120c";
      c.fillRect(1, -48, 11, 4);
      c.fillStyle = liteSafe(col);
      c.fillRect(2, -47, 8, 1.5);
    } else if (helm === 1) {
      c.strokeStyle = INK; c.lineWidth = 3;
      c.beginPath(); c.arc(-2, -56, 5, Math.PI, 0); c.stroke();
      c.beginPath(); c.arc(6, -56, 5, Math.PI, 0); c.stroke();
      c.strokeStyle = col; c.lineWidth = 2;
      c.beginPath(); c.arc(-2, -56, 3.2, Math.PI, 0); c.stroke();
      c.beginPath(); c.arc(6, -56, 3.2, Math.PI, 0); c.stroke();
    } else if (helm === 2) {
      c.fillStyle = col;
      c.fillRect(-6, -46, 16, 5);
      c.fillStyle = INK;
      c.fillRect(2, -44, 8, 2);
    }
    c.fillStyle = col;
    if (helm !== 2) c.fillRect(-8, -54, 18, 5);
    c.fillStyle = dark;
    c.fillRect(-7, -53, 16, 2);
  }
  function liteSafe(col) { return shade(col, 40); }
  function gunB(c, p, rig, sx, sy, reach) {
    var a = aimOf(p), ax = a[0], ay = a[1];
    c.strokeStyle = SKIN; c.lineWidth = 7; c.lineCap = "round";
    c.beginPath(); c.moveTo(sx - 2, sy + 4); c.lineTo(sx + ax * 10, sy + ay * 10); c.stroke();
    c.strokeStyle = INK; c.lineWidth = 9;
    c.beginPath(); c.moveTo(sx + ax * 8, sy + ay * 8); c.lineTo(sx + ax * reach, sy + ay * reach); c.stroke();
    c.strokeStyle = "#3a342c"; c.lineWidth = 6;
    c.beginPath(); c.moveTo(sx + ax * 8, sy + ay * 8); c.lineTo(sx + ax * reach, sy + ay * reach); c.stroke();
    c.strokeStyle = "#8a5a32"; c.lineWidth = 5;
    c.beginPath(); c.moveTo(sx + ax * 6, sy + ay * 6 + 3); c.lineTo(sx + ax * 14, sy + ay * 14 + 3); c.stroke();
    c.strokeStyle = rail(p, "#d7c4a4"); c.lineWidth = 2;
    c.beginPath(); c.moveTo(sx + ax * 14, sy + ay * 14 - 3); c.lineTo(sx + ax * (reach - 2), sy + ay * (reach - 2) - 3); c.stroke();
    if (rig.flash) {
      var tx = sx + ax * (reach + 6), ty = sy + ay * (reach + 6);
      blast(c, tx, ty, "star");
    }
  }
  function standB(c, p, who, t) {
    var col = who.color, dark = shade(col, -55);
    var helm = helmOf(who), rig = motion(p, t);
    var lean = rig.moving ? 1 : 0;
    c.translate(0, rig.bob);
    if (helm === 0) tails(c, -4, -50, col, rig.flap, 2, 18);
    else if (helm === 1) tails(c, -6, -48, col, rig.flap, 1, 16);
    c.strokeStyle = INK; c.lineWidth = 12; c.lineCap = "round";
    c.beginPath(); c.moveTo(-6, -34); c.lineTo(-16, -24); c.lineTo(-7, -16); c.stroke();
    c.strokeStyle = SKIN; c.lineWidth = 8;
    c.beginPath(); c.moveTo(-6, -34); c.lineTo(-16, -24); c.lineTo(-7, -16); c.stroke();
    c.fillStyle = SKIN;
    c.beginPath(); c.arc(-16, -24, 5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
    legs(c, rig, "#241c30", BOOT, 8);
    plate(c, -12 + lean, -38, 24, 20, 4, col);
    c.fillStyle = dark;
    c.fillRect(-12 + lean, -24, 24, 4);
    c.fillStyle = SKIN;
    c.fillRect(-10 + lean, -40, 20, 5);
    helmB(c, helm, col, dark, rig.flap);
    gunB(c, p, rig, 6 + lean, -30, 32);
  }
  function proneB(c, p, who, t) {
    var col = who.color, rig = motion(p, t), helm = helmOf(who);
    c.fillStyle = BOOT; c.fillRect(-28, -7, 14, 5);
    c.strokeStyle = "#241c30"; c.lineWidth = 7; c.lineCap = "round";
    c.beginPath(); c.moveTo(-16, -8); c.lineTo(4, -8); c.stroke();
    tails(c, 6, -12, col, rig.flap * 0.6, helm === 0 ? 2 : 1, 14);
    plate(c, 2, -16, 24, 11, 3, col);
    c.fillStyle = SKIN;
    c.beginPath(); c.arc(26, -11, 6.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
    c.fillStyle = col;
    c.fillRect(18, -16, 14, 4);
    if (helm === 1) {
      c.strokeStyle = col; c.lineWidth = 2;
      c.beginPath(); c.arc(22, -16, 4, Math.PI, 0); c.stroke();
    } else if (helm === 3) {
      c.fillStyle = col; c.fillRect(20, -24, 6, 10);
    } else if (helm === 2) {
      c.fillStyle = "#3a2418";
      c.beginPath(); c.ellipse(18, -14, 7, 5, 0, 0, Math.PI * 2); c.fill();
    }
    gunB(c, { aim: 0, face: 1, weapon: p.weapon, cool: p.cool }, rig, 30, -8, 14);
  }

  /* ---------- C. Sci-fi power armor ---------- */
  function pads(c, helm, col, dark) {
    c.fillStyle = INK;
    if (helm === 1) {
      c.beginPath(); c.moveTo(-20, -30); c.lineTo(-8, -48); c.lineTo(2, -30); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(2, -30); c.lineTo(14, -50); c.lineTo(22, -30); c.closePath(); c.fill();
      c.fillStyle = col;
      c.beginPath(); c.moveTo(-17, -31); c.lineTo(-8, -45); c.lineTo(0, -31); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(5, -31); c.lineTo(14, -47); c.lineTo(19, -31); c.closePath(); c.fill();
    } else if (helm === 2) {
      c.fillRect(-26, -46, 52, 10);
      c.fillStyle = col;
      c.fillRect(-24, -44, 48, 6);
      c.fillStyle = dark;
      c.fillRect(-24, -40, 48, 2);
    } else {
      rr(c, -24, -44, 18, 14, 4); c.fill();
      rr(c, 6, -44, 18, 14, 4); c.fill();
      c.fillStyle = col;
      rr(c, -22, -42, 14, 10, 3); c.fill();
      rr(c, 8, -42, 14, 10, 3); c.fill();
    }
  }
  function jet(c, rig, col, lite) {
    c.fillStyle = "#121722";
    rr(c, -24, -36, 10, 14, 2); c.fill();
    c.fillStyle = "#314056";
    c.fillRect(-22, -26, 6, 4);
    if (rig.air) {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(-22, -22); c.lineTo(-16, -22); c.lineTo(-19, -6); c.closePath(); c.fill();
      c.fillStyle = "#fff6d0";
      c.beginPath(); c.moveTo(-21, -22); c.lineTo(-17, -22); c.lineTo(-19, -12); c.closePath(); c.fill();
    } else {
      c.fillStyle = lite;
      c.fillRect(-21, -25, 4, 3);
    }
  }
  function helmC(c, helm, col, dark, lite) {
    c.fillStyle = dark;
    c.beginPath(); c.arc(1, -46, 10, 0, Math.PI * 2); c.fill();
    c.fillStyle = col;
    c.beginPath(); c.arc(1, -48, 10, Math.PI, 0); c.fill();
    if (helm === 1) {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(-2, -52); c.lineTo(2, -66); c.lineTo(8, -52); c.closePath(); c.fill();
      visor(c, -4, -47, 15, 4, lite);
    } else if (helm === 2) {
      visor(c, -6, -47, 18, 4, lite);
    } else if (helm === 3) {
      c.fillStyle = col;
      c.fillRect(-3, -66, 6, 16);
      c.fillStyle = lite;
      c.beginPath(); c.arc(0, -66, 3.2, 0, Math.PI * 2); c.fill();
      visor(c, -3, -47, 14, 4, lite);
    } else {
      visor(c, -2, -47, 12, 4, lite);
    }
  }
  function gunC(c, p, col, lite, rig, sx, sy, reach) {
    var a = aimOf(p), ax = a[0], ay = a[1];
    c.strokeStyle = INK; c.lineWidth = 8; c.lineCap = "round";
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + ax * reach, sy + ay * reach); c.stroke();
    c.strokeStyle = col; c.lineWidth = 5;
    c.beginPath(); c.moveTo(sx + ax * 4, sy + ay * 4); c.lineTo(sx + ax * reach, sy + ay * reach); c.stroke();
    c.strokeStyle = rail(p, lite); c.lineWidth = 2;
    c.beginPath(); c.moveTo(sx + ax * 8, sy + ay * 8 - 2); c.lineTo(sx + ax * (reach - 4), sy + ay * (reach - 4) - 2); c.stroke();
    var tx = sx + ax * reach, ty = sy + ay * reach;
    c.fillStyle = "#d5deee";
    c.beginPath(); c.arc(tx, ty, 3, 0, Math.PI * 2); c.fill();
    if (rig.flash) blast(c, tx + ax * 8, ty + ay * 8, "hot");
  }
  function standC(c, p, who, t) {
    var col = who.color, dark = shade(col, -65), lite = shade(col, 60);
    var helm = helmOf(who), rig = motion(p, t);
    c.translate(0, rig.bob);
    jet(c, rig, col, lite);
    if (helm === 3) {
      c.fillStyle = "#1c2434";
      rr(c, -18, -28, 10, 14, 2); c.fill();
    }
    pads(c, helm, col, dark);
    legs(c, rig, "#121722", BOOT, 9);
    c.fillStyle = INK;
    rr(c, -12, -40, 24, 22, 4); c.fill();
    c.fillStyle = col;
    rr(c, -10, -38, 20, 16, 3); c.fill();
    c.fillStyle = dark;
    c.fillRect(-10, -28, 20, 4);
    c.fillStyle = "#d7deea";
    c.fillRect(-2, -36, 4, 8);
    helmC(c, helm, col, dark, lite);
    gunC(c, p, col, lite, rig, 8, -30, 28);
  }
  function proneC(c, p, who, t) {
    var col = who.color, dark = shade(col, -65), lite = shade(col, 60);
    var helm = helmOf(who), rig = motion(p, t);
    c.fillStyle = "#1c2434";
    c.fillRect(-8, -14, 8, 8);
    c.fillStyle = rig.flash ? lite : shade(col, -10);
    c.fillRect(-6, -8, 4, 4);
    c.fillStyle = BOOT; c.fillRect(-26, -7, 12, 5);
    c.strokeStyle = "#121722"; c.lineWidth = 7; c.lineCap = "round";
    c.beginPath(); c.moveTo(-16, -8); c.lineTo(0, -8); c.stroke();
    c.fillStyle = dark;
    if (helm === 2) c.fillRect(2, -18, 28, 6);
    else c.fillRect(4, -16, 10, 8);
    c.fillStyle = col;
    rr(c, 6, -15, 22, 11, 3); c.fill();
    c.fillStyle = dark;
    c.beginPath(); c.arc(28, -10, 6, 0, Math.PI * 2); c.fill();
    visor(c, 26, -11, 8, 3, lite);
    if (helm === 3) {
      c.fillStyle = col;
      c.fillRect(24, -22, 3, 10);
    } else if (helm === 1) {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(24, -14); c.lineTo(28, -22); c.lineTo(32, -14); c.closePath(); c.fill();
    }
    gunC(c, { aim: 0, face: 1, weapon: p.weapon, cool: p.cool }, col, lite, rig, 32, -8, 14);
  }

  /* ---------- D. Cyber-ninja ---------- */
  function ribbon(c, x0, y0, cx, cy, x1, y1, col, w) {
    c.lineCap = "round";
    c.lineJoin = "round";
    c.strokeStyle = INK;
    c.lineWidth = w + 3;
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke();
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke();
  }
  function scarf(c, col, lite, rig, helm) {
    var len = helm === 0 ? 16 : (helm === 2 ? 22 : 26);
    var f = rig.flap * 0.45;
    if (rig.moving || rig.air) len += 8;
    ribbon(c, -3, -38, -len * 0.45, -30 + f, -len, -22 + f, col, helm === 0 ? 4 : 5);
    if (helm !== 0) ribbon(c, -4, -34, -len * 0.35, -24 + f, -len + 2, -16 - f * 0.2, lite, 2.5);
    if (helm === 2 || helm === 3) ribbon(c, -2, -44, -12, -50 + f, -len + 4, -42 + f, col, 4);
  }
  function helmD(c, helm, col, dark, lite) {
    if (helm === 2) {
      c.fillStyle = dark;
      c.beginPath(); c.ellipse(0, -46, 16, 12, 0, Math.PI, 0); c.fill();
      c.fillRect(-16, -46, 32, 6);
    }
    c.fillStyle = helm === 0 ? SKIN : "#16141c";
    c.beginPath(); c.arc(1, -46, 9, 0, Math.PI * 2); c.fill();
    if (helm === 0) {
      c.fillStyle = "#16141c";
      c.beginPath(); c.arc(2, -44, 9, 0.1, Math.PI - 0.1); c.fill();
      visor(c, 2, -46, 9, 3, lite);
    } else if (helm === 1) {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(0, -50); c.lineTo(4, -64); c.lineTo(10, -48); c.closePath(); c.fill();
      visor(c, -3, -47, 14, 3, lite);
    } else if (helm === 3) {
      c.fillStyle = col;
      c.fillRect(-6, -66, 8, 18);
      c.fillStyle = lite;
      c.fillRect(-5, -64, 3, 8);
      visor(c, -1, -47, 12, 3, lite);
    } else {
      visor(c, -4, -47, 14, 3, lite);
    }
  }
  function gunD(c, p, col, lite, rig, sx, sy, reach) {
    var a = aimOf(p), ax = a[0], ay = a[1];
    c.strokeStyle = "#1a1e2a"; c.lineWidth = 5; c.lineCap = "round";
    c.beginPath(); c.moveTo(sx - 2, sy + 3); c.lineTo(sx + ax * 8, sy + ay * 8); c.stroke();
    c.strokeStyle = "#12141c"; c.lineWidth = 4;
    c.beginPath(); c.moveTo(sx + ax * 6, sy + ay * 6); c.lineTo(sx + ax * reach, sy + ay * reach); c.stroke();
    c.strokeStyle = rail(p, lite); c.lineWidth = 2;
    c.beginPath(); c.moveTo(sx + ax * 8, sy + ay * 8); c.lineTo(sx + ax * (reach - 1), sy + ay * (reach - 1)); c.stroke();
    if (rig.flash) blast(c, sx + ax * (reach + 6), sy + ay * (reach + 6), "neon");
  }
  function standD(c, p, who, t) {
    var col = who.color, dark = shade(col, -60), lite = shade(col, 70);
    var helm = helmOf(who), rig = motion(p, t);
    c.translate(0, rig.bob);
    scarf(c, col, lite, rig, helm);
    legs(c, rig, "#141722", BOOT, 7);
    c.fillStyle = INK;
    rr(c, -12, -42, 24, 24, 5); c.fill();
    c.fillStyle = col;
    rr(c, -11, -41, 22, 22, 4); c.fill();
    c.fillStyle = dark;
    c.fillRect(-11, -30, 22, 4);
    c.fillStyle = lite;
    c.fillRect(8, -40, 2, 16);
    helmD(c, helm, col, dark, lite);
    gunD(c, p, col, lite, rig, 5, -32, 28);
  }
  function proneD(c, p, who, t) {
    var col = who.color, lite = shade(col, 70), rig = motion(p, t), helm = helmOf(who);
    var len = 14 + (helm === 3 ? 8 : 0);
    ribbon(c, 2, -11, -6, -8 + rig.flap * 0.3, -len, -5 + rig.flap * 0.4, col, 4);
    c.fillStyle = BOOT; c.fillRect(-24, -6, 10, 4);
    c.strokeStyle = "#141722"; c.lineWidth = 5; c.lineCap = "round";
    c.beginPath(); c.moveTo(-14, -7); c.lineTo(2, -8); c.stroke();
    c.fillStyle = col;
    rr(c, 2, -15, 24, 11, 3); c.fill();
    c.fillStyle = lite;
    c.fillRect(20, -14, 2, 8);
    c.fillStyle = "#16141c";
    c.beginPath(); c.arc(26, -10, 6, 0, Math.PI * 2); c.fill();
    visor(c, 24, -11, 8, 2, lite);
    if (helm === 1 || helm === 3) {
      c.fillStyle = col;
      c.fillRect(22, helm === 3 ? -22 : -18, 4, helm === 3 ? 10 : 6);
    } else if (helm === 2) {
      c.fillStyle = shade(col, -50);
      c.fillRect(16, -16, 16, 4);
    }
    gunD(c, { aim: 0, face: 1, weapon: p.weapon, cool: p.cool }, col, lite, rig, 30, -8, 14);
  }

  /* ---------- phone / TV select cards (vector, same read as the sprite) ---------- */
  function svgOpen() {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200" aria-hidden="true">';
  }
  function cardA(helm, color) {
    var dark = shade(color, -72), lite = shade(color, 55);
    var head = "";
    if (helm === 0) {
      head = '<circle cx="78" cy="70" r="18" fill="' + SKIN + '"/>' +
        '<path d="M60 74 A20 18 0 0 1 100 74 Z" fill="' + dark + '"/>' +
        '<rect x="86" y="66" width="16" height="6" rx="1" fill="#041018"/>' +
        '<rect x="88" y="67" width="12" height="3" fill="' + lite + '"/>' +
        '<rect x="40" y="102" width="12" height="16" rx="2" fill="#232a3c"/>';
    } else if (helm === 1) {
      head = '<circle cx="78" cy="70" r="20" fill="' + dark + '"/>' +
        '<path d="M58 72 A22 20 0 0 1 100 72 Z" fill="' + color + '"/>' +
        '<path d="M70 58 L52 28" stroke="' + color + '" stroke-width="6" stroke-linecap="round"/>' +
        '<circle cx="50" cy="26" r="6" fill="' + lite + '"/>' +
        '<rect x="78" y="64" width="26" height="8" rx="1" fill="#041018"/>' +
        '<rect x="80" y="66" width="22" height="4" fill="' + lite + '"/>';
    } else if (helm === 2) {
      head = '<circle cx="78" cy="72" r="18" fill="' + dark + '"/>' +
        '<rect x="24" y="60" width="112" height="12" rx="3" fill="' + INK + '"/>' +
        '<rect x="28" y="62" width="104" height="7" rx="2" fill="' + color + '"/>' +
        '<rect x="96" y="40" width="24" height="20" rx="2" fill="' + dark + '"/>' +
        '<rect x="100" y="44" width="16" height="8" fill="' + lite + '"/>' +
        '<rect x="84" y="68" width="22" height="6" fill="#041018"/>' +
        '<rect x="86" y="69" width="18" height="3" fill="' + lite + '"/>';
    } else {
      head = '<rect x="36" y="96" width="22" height="40" rx="3" fill="#232a3c"/>' +
        '<rect x="40" y="108" width="14" height="6" fill="' + color + '"/>' +
        '<path d="M46 96 L38 28" stroke="' + color + '" stroke-width="6" stroke-linecap="round"/>' +
        '<circle cx="36" cy="26" r="7" fill="' + lite + '"/>' +
        '<circle cx="78" cy="70" r="20" fill="' + dark + '"/>' +
        '<path d="M58 72 A22 20 0 0 1 100 72 Z" fill="' + color + '"/>' +
        '<rect x="78" y="64" width="26" height="8" fill="#041018"/>' +
        '<rect x="80" y="66" width="22" height="4" fill="' + lite + '"/>';
    }
    return svgOpen() +
      '<ellipse cx="76" cy="192" rx="42" ry="6" fill="rgba(0,0,0,0.45)"/>' +
      '<path d="M58 126 L46 176" stroke="' + PANTS + '" stroke-width="16" stroke-linecap="round"/>' +
      '<path d="M98 126 L112 176" stroke="' + PANTS + '" stroke-width="16" stroke-linecap="round"/>' +
      '<rect x="30" y="168" width="32" height="14" rx="3" fill="' + BOOT + '"/>' +
      '<rect x="96" y="168" width="32" height="14" rx="3" fill="' + BOOT + '"/>' +
      '<rect x="46" y="86" width="56" height="48" rx="8" fill="' + INK + '"/>' +
      '<rect x="50" y="90" width="48" height="40" rx="6" fill="' + color + '"/>' +
      '<rect x="50" y="112" width="48" height="10" fill="' + dark + '"/>' +
      '<rect x="58" y="94" width="8" height="22" rx="2" fill="' + dark + '"/>' +
      '<rect x="50" y="108" width="48" height="4" fill="' + lite + '"/>' +
      head +
      '<path d="M78 108 L112 112" stroke="#243044" stroke-width="10" stroke-linecap="round"/>' +
      '<path d="M100 112 L150 112" stroke="#46506a" stroke-width="8" stroke-linecap="round"/>' +
      '<path d="M112 104 L142 104" stroke="' + lite + '" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M108 114 L112 128" stroke="' + color + '" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M146 104 L154 112 L146 120" fill="none" stroke="#e7eefc" stroke-width="3" stroke-linejoin="round"/>' +
      "</svg>";
  }
  function cardB(helm, color) {
    var dark = shade(color, -55);
    var head = '<circle cx="80" cy="72" r="20" fill="' + SKIN + '" stroke="' + INK + '" stroke-width="4"/>';
    var extra = "";
    if (helm === 0) {
      extra = '<path d="M64 78 C40 90 28 70 18 96" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round"/>' +
        '<path d="M66 84 C36 108 30 92 16 112" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round"/>' +
        '<rect x="58" y="58" width="40" height="10" rx="2" fill="' + color + '"/>';
    } else if (helm === 1) {
      extra = '<path d="M62 58 A12 10 0 0 1 86 58" fill="none" stroke="' + INK + '" stroke-width="6"/>' +
        '<path d="M86 58 A12 10 0 0 1 110 58" fill="none" stroke="' + INK + '" stroke-width="6"/>' +
        '<path d="M66 58 A8 6 0 0 1 82 58" fill="none" stroke="' + color + '" stroke-width="4"/>' +
        '<path d="M90 58 A8 6 0 0 1 106 58" fill="none" stroke="' + color + '" stroke-width="4"/>' +
        '<path d="M60 80 C36 96 28 84 18 100" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round"/>' +
        '<rect x="60" y="64" width="36" height="8" fill="' + color + '"/>';
    } else if (helm === 2) {
      head = '<ellipse cx="52" cy="64" rx="22" ry="26" fill="#3a2418"/>' +
        '<ellipse cx="108" cy="60" rx="20" ry="24" fill="#3a2418"/>' +
        '<circle cx="80" cy="74" r="20" fill="' + SKIN + '" stroke="' + INK + '" stroke-width="4"/>';
      extra = '<rect x="62" y="78" width="36" height="12" rx="2" fill="' + color + '"/>' +
        '<rect x="78" y="82" width="16" height="4" fill="' + INK + '"/>';
    } else {
      extra = '<rect x="62" y="28" width="16" height="36" rx="3" fill="' + INK + '"/>' +
        '<rect x="66" y="32" width="8" height="28" fill="' + color + '"/>' +
        '<rect x="78" y="68" width="24" height="8" fill="#1a120c"/>' +
        '<rect x="80" y="70" width="18" height="3" fill="' + liteSafe(color) + '"/>' +
        '<rect x="58" y="58" width="28" height="8" fill="' + color + '"/>';
    }
    return svgOpen() +
      '<ellipse cx="76" cy="192" rx="44" ry="6" fill="rgba(0,0,0,0.45)"/>' +
      '<path d="M48 112 C28 132 22 150 34 168" fill="none" stroke="' + INK + '" stroke-width="16" stroke-linecap="round"/>' +
      '<path d="M48 112 C28 132 22 150 34 168" fill="none" stroke="' + SKIN + '" stroke-width="10" stroke-linecap="round"/>' +
      '<path d="M58 128 L44 176" stroke="#241c30" stroke-width="16" stroke-linecap="round"/>' +
      '<path d="M100 128 L114 176" stroke="#241c30" stroke-width="16" stroke-linecap="round"/>' +
      '<rect x="28" y="168" width="34" height="14" rx="3" fill="' + BOOT + '" stroke="' + INK + '" stroke-width="3"/>' +
      '<rect x="96" y="168" width="34" height="14" rx="3" fill="' + BOOT + '" stroke="' + INK + '" stroke-width="3"/>' +
      '<rect x="44" y="88" width="60" height="46" rx="8" fill="' + INK + '"/>' +
      '<rect x="50" y="94" width="48" height="34" rx="6" fill="' + color + '"/>' +
      '<rect x="50" y="116" width="48" height="8" fill="' + dark + '"/>' +
      '<rect x="52" y="84" width="44" height="12" rx="4" fill="' + SKIN + '"/>' +
      head + extra +
      '<path d="M86 108 L118 114" stroke="' + SKIN + '" stroke-width="12" stroke-linecap="round"/>' +
      '<path d="M108 114 L154 114" stroke="' + INK + '" stroke-width="14" stroke-linecap="round"/>' +
      '<path d="M108 114 L150 114" stroke="#3a342c" stroke-width="8" stroke-linecap="round"/>' +
      '<path d="M100 122 L124 122" stroke="#8a5a32" stroke-width="7" stroke-linecap="round"/>' +
      "</svg>";
  }
  function cardC(helm, color) {
    var dark = shade(color, -65), lite = shade(color, 60);
    var padsSvg = "";
    var crest = "";
    if (helm === 1) {
      padsSvg = '<path d="M28 108 L52 62 L78 108 Z" fill="' + INK + '"/>' +
        '<path d="M78 108 L108 56 L132 108 Z" fill="' + INK + '"/>' +
        '<path d="M36 106 L54 70 L74 106 Z" fill="' + color + '"/>' +
        '<path d="M84 106 L108 64 L124 106 Z" fill="' + color + '"/>';
      crest = '<path d="M70 58 L80 28 L92 58 Z" fill="' + color + '"/>';
    } else if (helm === 2) {
      padsSvg = '<rect x="16" y="78" width="128" height="22" rx="4" fill="' + INK + '"/>' +
        '<rect x="20" y="82" width="120" height="12" fill="' + color + '"/>';
    } else {
      padsSvg = '<rect x="22" y="78" width="40" height="32" rx="8" fill="' + INK + '"/>' +
        '<rect x="98" y="78" width="40" height="32" rx="8" fill="' + INK + '"/>' +
        '<rect x="26" y="82" width="32" height="22" rx="6" fill="' + color + '"/>' +
        '<rect x="102" y="82" width="32" height="22" rx="6" fill="' + color + '"/>';
      if (helm === 3) crest = '<rect x="72" y="22" width="12" height="40" rx="2" fill="' + color + '"/><circle cx="78" cy="20" r="7" fill="' + lite + '"/>';
    }
    var vis = '<rect x="82" y="64" width="' + (helm === 2 ? 36 : 28) + '" height="8" rx="1" fill="#041018"/>' +
      '<rect x="84" y="66" width="' + (helm === 2 ? 32 : 24) + '" height="4" fill="' + lite + '"/>';
    return svgOpen() +
      '<ellipse cx="76" cy="192" rx="46" ry="6" fill="rgba(0,0,0,0.45)"/>' +
      '<rect x="30" y="96" width="16" height="28" rx="3" fill="#1c2434"/>' +
      '<rect x="34" y="118" width="8" height="16" fill="' + lite + '"/>' +
      '<path d="M56 128 L42 176" stroke="#121722" stroke-width="18" stroke-linecap="round"/>' +
      '<path d="M102 128 L118 176" stroke="#121722" stroke-width="18" stroke-linecap="round"/>' +
      '<rect x="26" y="168" width="34" height="14" rx="3" fill="' + BOOT + '"/>' +
      '<rect x="100" y="168" width="34" height="14" rx="3" fill="' + BOOT + '"/>' +
      padsSvg +
      '<rect x="50" y="92" width="52" height="44" rx="8" fill="' + INK + '"/>' +
      '<rect x="56" y="98" width="40" height="30" rx="5" fill="' + color + '"/>' +
      '<rect x="56" y="116" width="40" height="8" fill="' + dark + '"/>' +
      '<rect x="72" y="102" width="8" height="16" fill="#d7deea"/>' +
      '<circle cx="78" cy="70" r="20" fill="' + dark + '"/>' +
      '<path d="M58 72 A22 18 0 0 1 100 72 Z" fill="' + color + '"/>' +
      crest + vis +
      '<path d="M96 112 L152 112" stroke="' + INK + '" stroke-width="12" stroke-linecap="round"/>' +
      '<path d="M100 112 L148 112" stroke="' + color + '" stroke-width="7" stroke-linecap="round"/>' +
      '<circle cx="150" cy="112" r="6" fill="#d5deee"/>' +
      "</svg>";
  }
  function cardD(helm, color) {
    var dark = shade(color, -60), lite = shade(color, 70);
    function rib(d, w, stroke) {
      return '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="' + (w + 5) + '" stroke-linecap="round"/>' +
        '<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + w + '" stroke-linecap="round"/>';
    }
    var scarfSvg = rib("M72 108 C48 118 28 112 12 128", 8, color);
    var head = "";
    if (helm === 0) {
      head = '<circle cx="80" cy="70" r="18" fill="' + SKIN + '"/>' +
        '<path d="M62 74 A18 16 0 0 0 98 78 L98 88 L62 86 Z" fill="#16141c"/>' +
        '<rect x="86" y="66" width="16" height="6" fill="' + lite + '"/>';
      scarfSvg = rib("M70 104 C46 116 30 108 14 126", 8, color);
    } else if (helm === 1) {
      head = '<circle cx="80" cy="72" r="20" fill="#16141c"/>' +
        '<path d="M76 60 L86 28 L100 64 Z" fill="' + color + '"/>' +
        '<rect x="74" y="66" width="30" height="6" fill="' + lite + '"/>';
      scarfSvg = rib("M68 100 C36 112 16 100 4 122", 9, color) + rib("M66 112 C40 128 24 120 10 140", 5, lite);
    } else if (helm === 2) {
      head = '<path d="M40 78 C40 40 120 40 120 78 Z" fill="' + dark + '"/>' +
        '<circle cx="80" cy="74" r="18" fill="#16141c"/>' +
        '<rect x="64" y="68" width="32" height="6" fill="' + lite + '"/>';
      scarfSvg = rib("M64 96 C36 88 16 100 6 84", 7, color) + rib("M70 108 C40 120 18 112 4 130", 8, color);
    } else {
      head = '<rect x="64" y="18" width="16" height="44" rx="3" fill="' + color + '"/>' +
        '<rect x="66" y="24" width="6" height="22" fill="' + lite + '"/>' +
        '<circle cx="80" cy="72" r="20" fill="#16141c"/>' +
        '<rect x="76" y="66" width="26" height="6" fill="' + lite + '"/>';
      scarfSvg = rib("M66 104 C32 118 12 104 2 126", 9, color) + rib("M64 116 C36 136 20 128 8 148", 5, lite);
    }
    return svgOpen() +
      '<ellipse cx="76" cy="192" rx="40" ry="6" fill="rgba(0,0,0,0.45)"/>' +
      scarfSvg +
      '<path d="M58 128 L48 176" stroke="#141722" stroke-width="14" stroke-linecap="round"/>' +
      '<path d="M98 128 L108 176" stroke="#141722" stroke-width="14" stroke-linecap="round"/>' +
      '<rect x="34" y="168" width="30" height="12" rx="3" fill="' + BOOT + '"/>' +
      '<rect x="94" y="168" width="30" height="12" rx="3" fill="' + BOOT + '"/>' +
      '<rect x="48" y="88" width="52" height="48" rx="10" fill="' + INK + '"/>' +
      '<rect x="52" y="92" width="44" height="40" rx="8" fill="' + color + '"/>' +
      '<rect x="52" y="116" width="44" height="8" fill="' + dark + '"/>' +
      '<rect x="90" y="96" width="4" height="28" fill="' + lite + '"/>' +
      head +
      '<path d="M96 112 L148 112" stroke="#12141c" stroke-width="7" stroke-linecap="round"/>' +
      '<path d="M104 112 L146 112" stroke="' + lite + '" stroke-width="3" stroke-linecap="round"/>' +
      "</svg>";
  }
  function cardSvg(look, helm, color) {
    if (look === "a") return cardA(helm, color);
    if (look === "b") return cardB(helm, color);
    if (look === "c") return cardC(helm, color);
    if (look === "d") return cardD(helm, color);
    return "";
  }

  root.RidgeSoldierLooks = {
    a: { stand: standA, prone: proneA },
    b: { stand: standB, prone: proneB },
    c: { stand: standC, prone: proneC },
    d: { stand: standD, prone: proneD },
    cardSvg: cardSvg,
    blurb: {
      current: "Flat team-color jackets, open faces, and a different helmet crest on each soldier.",
      a: "Modern commandos in team-color vests, visor helmets, a glowing chest stripe, and a rifle with a muzzle flash.",
      b: "80s action heroes with bandanas, bare arms, tank tops, and thick black outlines.",
      c: "Sci-fi armor with chunky shoulder pads, a glowing visor, and a jetpack nub that flares in the air.",
      d: "Cyber-ninjas in masks, with neon piping and team-color scarves that trail when they move."
    },
    title: {
      current: "Current scout",
      a: "A · Modern commando",
      b: "B · 80s action hero",
      c: "C · Sci-fi power armor",
      d: "D · Cyber-ninja"
    }
  };
})(window);
