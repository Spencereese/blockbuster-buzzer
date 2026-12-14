/* Pixel-art soldiers for looks E, F, and G. One game pixel is one texel.
   Light comes from the upper left. Feet sit on local y = 0, facing right.
   Loaded after looks.js. Not used until SOLDIER_LOOK is e, f, or g. */
(function (root) {
  "use strict";

  var INK = "#100e0c";
  var EYE = "#1a120e";
  var CATCH = "#f6f1e6";

  function shade(hex, amt) {
    var n = parseInt(String(hex).slice(1), 16);
    var r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt));
    var g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
    var b = Math.max(0, Math.min(255, (n & 255) + amt));
    function h(v) { var s = v.toString(16); return s.length < 2 ? "0" + s : s; }
    return "#" + h(r) + h(g) + h(b);
  }

  function ramp(deep, shadow, mid, light) {
    return { deep: deep, shadow: shadow, mid: mid, light: light };
  }

  var SKIN = ramp("#7a5340", "#a67858", "#c49674", "#e6c2a4");
  var BOOT = ramp("#12100e", "#2a241e", "#4a4038", "#6e6256");
  var METAL = ramp("#161a1e", "#2c323a", "#4a525c", "#8c949e");
  var MAG = ramp("#1a1612", "#322c24", "#524838", "#746454");
  var STOCK = ramp("#1a1c18", "#2c3028", "#444c40", "#646c5c");
  var PAD = ramp("#2a3028", "#444c40", "#626c5c", "#8c9684");
  var GLOVE = ramp("#16181c", "#2a3038", "#46505a", "#6e7882");
  var BEARD = ramp("#2a1c16", "#3e2a22", "#5a4034", "#5a4034");
  var HAIR = ramp("#241610", "#3a241c", "#5a3828", "#5a3828");
  var BRASS = ramp("#6a5018", "#8a6828", "#c4a04a", "#e4c878");
  var GLASS = ramp("#061016", "#0c2430", "#163848", "#b7d4e2");

  var KIT = {
    e: {
      camo: 1, plate: 1, pads: 1, rifle: "sup", lid: "ops",
      cloth: ramp("#24301c", "#3c4a30", "#5c6a40", "#8c9460"),
      carrier: ramp("#3a2c20", "#5c4634", "#7c6248", "#a88868"),
      helm: ramp("#242c20", "#3a4634", "#586850", "#7c8c70")
    },
    f: {
      camo: 0, plate: 0, pads: 0, rifle: "m16", lid: "nam", bandolier: 1,
      cloth: ramp("#1c2814", "#31401e", "#4e6230", "#74944a"),
      carrier: ramp("#3a3018", "#5a4828", "#7a6438", "#a48858"),
      helm: ramp("#1c2814", "#31401e", "#4a5c2c", "#6e8444")
    },
    g: {
      camo: 0, plate: 1, pads: 1, rifle: "optic", lid: "night",
      cloth: ramp("#10141a", "#1c2632", "#314052", "#5a7088"),
      carrier: ramp("#141a22", "#243240", "#3a4e64", "#7090a8"),
      helm: ramp("#0c1016", "#1a222c", "#2e3c4c", "#5a6c7c")
    }
  };

  var CAMO = [
    "mmllmmss",
    "mllsmmmm",
    "ssmmmmlm",
    "mmsmmmmm",
    "mmmmssml",
    "lmmmmsmm",
    "mmssmmml",
    "smmmlmsm"
  ];

  /* Six-frame run. Ankles and knees are offsets from the hip x. y is absolute-ish
     added to the hip: more negative y is higher off the ground. */
  var GAIT = [
    { bx: -11, by: 30, bkx: -7, bky: 16, fx: 10, fy: 30, fkx: 6, fky: 16, bob: 1, sw: 2 },
    { bx: -7, by: 26, bkx: -8, bky: 14, fx: 7, fy: 30, fkx: 8, fky: 18, bob: 0, sw: 1 },
    { bx: -2, by: 22, bkx: -4, bky: 12, fx: 2, fy: 24, fkx: 3, fky: 14, bob: -1, sw: 0 },
    { bx: 9, by: 30, bkx: 5, bky: 16, fx: -10, fy: 30, fkx: -6, fky: 15, bob: 1, sw: -2 },
    { bx: 6, by: 28, bkx: 7, bky: 18, fx: -6, fy: 24, fkx: -7, fky: 12, bob: 0, sw: -1 },
    { bx: 1, by: 24, bkx: 2, bky: 14, fx: -2, fy: 20, fkx: -3, fky: 10, bob: -1, sw: -1 }
  ];

  function Buf() { this.m = {}; }
  Buf.prototype.set = function (x, y, mat) {
    if (!mat) return;
    this.m[(x | 0) + "," + (y | 0)] = mat;
  };
  Buf.prototype.get = function (x, y) {
    return this.m[(x | 0) + "," + (y | 0)] || "";
  };
  Buf.prototype.fill = function (x, y, w, h, mat) {
    var ix, iy;
    for (iy = 0; iy < h; iy++) for (ix = 0; ix < w; ix++) this.set(x + ix, y + iy, mat);
  };

  function fillPoly(buf, pts, mat) {
    var i, y, minY = 1e9, maxY = -1e9, xs, a, b, t, x0, x1, x;
    for (i = 0; i < pts.length; i++) {
      if (pts[i][1] < minY) minY = pts[i][1];
      if (pts[i][1] > maxY) maxY = pts[i][1];
    }
    minY = Math.ceil(minY);
    maxY = Math.floor(maxY);
    for (y = minY; y <= maxY; y++) {
      xs = [];
      for (i = 0; i < pts.length; i++) {
        a = pts[i];
        b = pts[(i + 1) % pts.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          t = (y - a[1]) / (b[1] - a[1]);
          xs.push(a[0] + (b[0] - a[0]) * t);
        }
      }
      xs.sort(function (p, q) { return p - q; });
      for (i = 0; i + 1 < xs.length; i += 2) {
        x0 = Math.ceil(xs[i]);
        x1 = Math.floor(xs[i + 1]);
        for (x = x0; x <= x1; x++) buf.set(x, y, mat);
      }
    }
  }

  function limb(buf, x0, y0, x1, y1, w0, w1, mat) {
    var dx = x1 - x0, dy = y1 - y0;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var px = -dy / len, py = dx / len;
    fillPoly(buf, [
      [x0 + px * w0, y0 + py * w0],
      [x0 - px * w0, y0 - py * w0],
      [x1 - px * w1, y1 - py * w1],
      [x1 + px * w1, y1 + py * w1]
    ], mat);
    buf.set(x0, y0, mat);
    buf.set(x1, y1, mat);
  }

  function boot(buf, x, y) {
    buf.fill(x - 1, y, 8, 2, "boot");
    buf.fill(x, y - 3, 6, 3, "boot");
    buf.set(x + 5, y - 2, "bootL");
    buf.set(x + 1, y - 2, "bootD");
    buf.set(x + 2, y - 1, "bootD");
    buf.fill(x - 1, y + 2, 8, 1, "bootD");
  }

  function pad(buf, x, y) {
    buf.fill(x - 1, y - 1, 5, 4, "pad");
    buf.set(x, y - 1, "padL");
    buf.set(x + 1, y - 1, "padL");
  }

  function rot(dx, dy, dir) {
    var c, s;
    if (dir === 0) return [dx, dy];
    if (dir === 1) { c = 0.7071; s = -0.7071; }
    else if (dir === 2) { c = 0; s = -1; }
    else { c = 0.7071; s = 0.7071; }
    return [Math.round(dx * c - dy * s), Math.round(dx * s + dy * c)];
  }

  function aimDir(p) {
    var list = root.RidgeEngine && root.RidgeEngine.AIM;
    var a = (list && list[p.aim]) || [1, 0];
    var face = p.face < 0 ? -1 : 1;
    var ax = a[0] * face, ay = a[1];
    if (ay < -0.55 && ax < 0.45) return 2;
    if (ay < -0.25) return 1;
    if (ay > 0.25) return 3;
    return 0;
  }

  function rifleDots(kind) {
    var d = [], i;
    function dot(x, y, mat) { d.push([x, y, mat]); }
    for (i = -15; i <= -7; i++) { dot(i, -3, "stock"); dot(i, -2, "stock"); dot(i, -1, "stock"); }
    dot(-15, -4, "stock"); dot(-14, -4, "stockL");
    for (i = -6; i <= 7; i++) {
      dot(i, -5, "metalL");
      dot(i, -4, "metal");
      dot(i, -3, "metal");
      dot(i, -2, "metal");
    }
    dot(-1, -3, "metalD"); dot(0, -3, "metalD"); dot(1, -3, "metalD");
    for (i = 0; i <= 5; i++) { dot(-2, i, "mag"); dot(-1, i, "mag"); dot(0, i, "mag"); }
    dot(-2, 5, "magD"); dot(-1, 5, "magD"); dot(0, 5, "magD");
    for (i = 0; i <= 5; i++) { dot(-6, i, "stock"); dot(-5, i, "stock"); }
    dot(-6, 2, "metalD");
    if (kind === "m16") {
      for (i = 8; i <= 26; i++) { dot(i, -4, "metalL"); dot(i, -3, "metal"); }
      dot(7, -6, "metal"); dot(8, -6, "metal"); dot(7, -7, "metalL");
      dot(8, -7, "metal"); dot(9, -6, "metal");
      dot(10, -6, "metal"); dot(11, -6, "metal");
      dot(22, -5, "metal"); dot(22, -6, "metalL");
      dot(26, -4, "metalL"); dot(26, -2, "metalD");
    } else if (kind === "optic") {
      for (i = 8; i <= 20; i++) { dot(i, -4, "metalL"); dot(i, -3, "metal"); }
      for (i = 2; i <= 8; i++) { dot(i, -7, "metal"); dot(i, -6, "glass"); }
      dot(2, -8, "metalL"); dot(8, -8, "metal");
      for (i = 20; i <= 24; i++) { dot(i, -4, "metalL"); dot(i, -3, "metal"); dot(i, -2, "metalD"); }
      dot(24, -5, "metalL"); dot(23, -5, "metal");
    } else {
      for (i = 8; i <= 18; i++) { dot(i, -4, "metalL"); dot(i, -3, "metal"); }
      for (i = 18; i <= 30; i++) {
        dot(i, -5, "metalD"); dot(i, -4, "metal"); dot(i, -3, "metal"); dot(i, -2, "metalD");
      }
      dot(19, -6, "metalL"); dot(20, -6, "metal");
      for (i = 27; i <= 30; i++) dot(i, -4, "metalL");
    }
    return d;
  }

  function poseInfo(p, t) {
    var hurt = p.inv > 0 && p.inv < 1.25;
    var shoot = !hurt && (p.cool || 0) > 0.08;
    if (p.crouch) return { kind: "prone", hurt: hurt, shoot: (p.cool || 0) > 0.08 };
    if (!p.onGround && !p.down) {
      return { kind: "air", rise: (p.vy == null || p.vy < 0), hurt: hurt, shoot: shoot };
    }
    if (Math.abs(p.vx || 0) > 15) {
      var f = Math.floor(Math.abs(p.run || 0) / 0.62) % 6;
      if (f < 0) f += 6;
      return { kind: "run", frame: f, hurt: hurt, shoot: shoot };
    }
    return { kind: "idle", frame: Math.floor((t || 0) * 1.5) % 2, hurt: hurt, shoot: shoot };
  }

  function gearOf(style, who) {
    var h = who.helm || 0;
    return {
      beard: h === 0 || (style === "f" && h === 3),
      rolled: h === 0,
      goggles: h === 1 && style !== "g",
      hair: h === 2,
      pack: h === 3,
      nvg: style === "e" && h === 2,
      bandana: style === "f" && h === 1,
      boonie: style === "f" && (h === 0 || h === 2),
      wide: style === "f" && h === 2,
      visor: style === "g" && h === 1,
      headset: style === "g" && h === 2,
      shut: false
    };
  }

  function clothMat() { return "cloth"; }

  function leg(buf, hip, knee, ankle, pads) {
    limb(buf, hip[0], hip[1], knee[0], knee[1], 3.1, 2.4, clothMat());
    limb(buf, knee[0], knee[1], ankle[0], ankle[1], 2.2, 1.7, clothMat());
    if (pads) pad(buf, knee[0] - 1, knee[1] - 1);
    boot(buf, ankle[0], ankle[1]);
  }

  function arm(buf, a, b, c, rolled) {
    limb(buf, a[0], a[1], b[0], b[1], 2.1, 1.7, clothMat());
    limb(buf, b[0], b[1], c[0], c[1], 1.6, 1.4, rolled ? "skin" : clothMat());
    buf.fill(c[0] - 1, c[1] - 1, 4, 3, "glove");
  }

  function torso(buf, x, y, kit) {
    fillPoly(buf, [
      [x - 7, y], [x + 8, y], [x + 7, y + 16], [x - 6, y + 16]
    ], clothMat());
    buf.fill(x - 5, y + 14, 12, 2, "belt");
    buf.set(x + 3, y + 14, "metalL");
    buf.set(x + 4, y + 14, "metal");
    buf.fill(x - 4, y + 1, 1, 13, "belt");
    buf.fill(x + 5, y + 1, 1, 13, "belt");
    if (kit.plate) {
      buf.fill(x - 1, y + 2, 8, 11, "carrier");
      buf.fill(x, y + 3, 3, 4, "pouch");
      buf.fill(x + 4, y + 3, 3, 4, "pouch");
      buf.fill(x, y + 3, 3, 1, "pouchD");
      buf.fill(x + 4, y + 3, 3, 1, "pouchD");
      buf.set(x + 1, y + 5, "metalD");
      buf.set(x + 5, y + 5, "metalD");
    } else {
      buf.fill(x + 1, y + 6, 4, 4, "pouch");
      buf.fill(x + 1, y + 6, 4, 1, "pouchD");
    }
    if (kit.bandolier) {
      var i;
      for (i = 0; i < 6; i++) {
        buf.set(x - 2 + i, y + 2 + i, "brass");
        buf.set(x - 1 + i, y + 2 + i, "brassD");
      }
    }
  }

  function head(buf, cx, cy, gear) {
    var x, y;
    for (y = -1; y <= 6; y++) {
      var w = y < 1 ? 4 : (y > 4 ? 3 : 4);
      for (x = -w; x <= w; x++) buf.set(cx + x, cy + y, "skin");
    }
    buf.set(cx - 5, cy + 2, "skin");
    buf.set(cx - 5, cy + 3, "skinD");
    buf.set(cx - 4, cy + 3, "skin");
    if (!gear.shut) {
      buf.set(cx + 2, cy + 1, "eye");
      buf.set(cx + 3, cy + 1, "eye");
      buf.set(cx + 2, cy, "catch");
    } else {
      buf.set(cx + 2, cy + 1, "skinD");
      buf.set(cx + 3, cy + 1, "skinD");
    }
    buf.set(cx + 1, cy, "skinD");
    buf.set(cx + 3, cy, "skinD");
    buf.set(cx + 5, cy + 2, "skinL");
    buf.set(cx + 5, cy + 3, "skin");
    buf.set(cx + 3, cy + 4, "skinD");
    buf.set(cx + 4, cy + 4, "skinD");
    if (gear.beard) {
      for (x = 0; x <= 5; x++) buf.set(cx + x, cy + 5, "beard");
      buf.set(cx + 3, cy + 6, "beard");
      buf.set(cx + 4, cy + 6, "beard");
      buf.set(cx + 2, cy + 4, "beard");
    }
    if (gear.hair) {
      buf.set(cx - 4, cy + 4, "hair");
      buf.set(cx - 5, cy + 5, "hair");
      buf.set(cx - 4, cy + 5, "hair");
      buf.set(cx - 3, cy + 6, "hair");
      buf.set(cx - 3, cy + 3, "hair");
    }
  }

  function helmet(buf, cx, cy, style, gear) {
    var x, y, brim;
    if (gear.boonie) {
      brim = gear.wide ? 9 : 7;
      for (x = -brim; x <= brim; x++) buf.set(cx + x, cy, "helm");
      for (x = -brim; x <= brim; x++) buf.set(cx + x, cy + 1, "helmD");
      for (y = -6; y <= -1; y++) {
        var ww = 3 + ((y + 6) > 3 ? 0 : 1);
        for (x = -ww; x <= ww; x++) buf.set(cx + x, cy + y, "helm");
      }
      buf.set(cx - 2, cy - 5, "helmL");
      buf.set(cx - 1, cy - 5, "helmL");
      buf.set(cx, cy - 6, "helmL");
      for (x = -3; x <= 3; x++) buf.set(cx + x, cy - 1, "team");
      return;
    }
    if (gear.bandana) {
      for (x = -4; x <= 5; x++) buf.set(cx + x, cy - 1, "team");
      for (x = -4; x <= 5; x++) buf.set(cx + x, cy, "teamD");
      buf.set(cx - 6, cy + 1, "team");
      buf.set(cx - 8, cy + 3, "team");
      buf.set(cx - 9, cy + 4, "teamD");
      buf.set(cx - 7, cy + 2, "team");
      for (y = -5; y <= -1; y++) buf.set(cx, cy + y, "hair");
      buf.set(cx - 1, cy - 4, "hair");
      buf.set(cx + 1, cy - 4, "hair");
      return;
    }
    for (y = -8; y <= -1; y++) {
      var rad = y < -6 ? 3 : 5;
      if (style === "g" && y < -6) rad = 4;
      for (x = -rad; x <= rad + 1; x++) buf.set(cx + x, cy + y, "helm");
    }
    buf.set(cx - 3, cy - 7, "helmL");
    buf.set(cx - 2, cy - 7, "helmL");
    buf.set(cx - 2, cy - 8, "helmL");
    buf.set(cx - 1, cy - 8, "helmL");
    buf.set(cx + 4, cy - 2, "helmD");
    buf.set(cx + 5, cy - 2, "helmD");
    buf.set(cx + 5, cy - 3, "helmD");
    for (x = -2; x <= 4; x++) buf.set(cx + x, cy - 2, "team");
    buf.set(cx - 4, cy, "helmD");
    buf.set(cx - 3, cy + 1, "helmD");
    buf.set(cx - 3, cy + 2, "belt");
    if (style === "e") {
      buf.set(cx + 5, cy - 6, "metal");
      buf.set(cx + 6, cy - 6, "metal");
      buf.set(cx + 6, cy - 5, "metalD");
      buf.set(cx + 4, cy - 4, "metalD");
      if (gear.nvg) {
        buf.fill(cx + 4, cy - 3, 6, 5, "metal");
        buf.fill(cx + 5, cy - 2, 4, 2, "glass");
        buf.set(cx + 5, cy - 2, "glassL");
        buf.set(cx + 8, cy - 4, "metalL");
      }
    }
    if (style === "g") {
      buf.fill(cx + 1, cy - 1, 5, 2, gear.visor ? "glass" : "helmD");
      if (gear.visor) buf.set(cx + 2, cy - 1, "glassL");
      buf.set(cx + 6, cy - 5, "metal");
      buf.set(cx + 6, cy - 4, "metalD");
      if (gear.headset) {
        buf.fill(cx - 6, cy - 3, 2, 4, "metal");
        buf.set(cx - 5, cy + 1, "metalD");
        buf.set(cx - 4, cy + 2, "metalD");
        buf.set(cx + 6, cy + 2, "metal");
      }
    }
    if (gear.goggles) {
      buf.set(cx + 1, cy - 4, "glass");
      buf.set(cx + 2, cy - 4, "glassL");
      buf.set(cx + 4, cy - 4, "glass");
      buf.set(cx + 5, cy - 4, "glassL");
      buf.set(cx, cy - 4, "belt");
      buf.set(cx + 3, cy - 4, "belt");
      buf.set(cx + 6, cy - 4, "belt");
    }
    if (gear.pack && style !== "f") {
      buf.set(cx + 2, cy - 10, "metalD");
      buf.set(cx + 2, cy - 9, "metal");
    }
  }

  function pack(buf, x, y) {
    buf.fill(x, y, 7, 10, "carrier");
    buf.fill(x + 1, y + 1, 5, 2, "metalD");
    buf.set(x + 3, y - 1, "metal");
    buf.set(x + 3, y - 2, "metal");
    buf.set(x + 3, y - 3, "metal");
    buf.set(x + 3, y - 4, "metalL");
    buf.set(x + 3, y - 5, "team");
    buf.set(x + 2, y + 5, "pouchD");
    buf.set(x + 4, y + 5, "pouchD");
  }

  function putRifle(buf, handX, handY, dir, kind, recoil) {
    var dots = rifleDots(kind);
    var i, p, mx = handX, my = handY;
    var kick = recoil ? rot(2, 0, dir) : [0, 0];
    for (i = 0; i < dots.length; i++) {
      p = rot(dots[i][0], dots[i][1], dir);
      var px = handX + p[0] - kick[0], py = handY + p[1] - kick[1];
      buf.set(px, py, dots[i][2]);
      if (dots[i][0] > 24 || (kind === "m16" && dots[i][0] > 22) || (kind === "optic" && dots[i][0] > 20)) {
        mx = px; my = py;
      }
    }
    var grip = rot(-5, 2, dir);
    buf.fill(handX + grip[0] - kick[0], handY + grip[1] - kick[1], 3, 3, "glove");
    var support = rot(12, -3, dir);
    buf.fill(handX + support[0] - kick[0] - 1, handY + support[1] - kick[1] - 1, 3, 3, "glove");
    return [mx, my];
  }

  function band(buf, x, y) {
    buf.fill(x, y, 4, 3, "team");
    buf.fill(x, y + 2, 4, 1, "teamD");
  }

  function build(style, who, info, p) {
    var kit = KIT[style];
    var gear = gearOf(style, who);
    var buf = new Buf();
    var bob = 0, shoot = info.shoot, recoil = shoot ? 1 : 0;
    if (info.hurt) { gear.shut = true; bob = 1; }
    if (info.kind === "prone") {
      limb(buf, 0, -8, -8, -7, 2.6, 2, clothMat());
      limb(buf, -8, -7, -16, -6, 1.8, 1.5, clothMat());
      boot(buf, -18, -6);
      buf.fill(-2, -13, 16, 7, clothMat());
      if (kit.plate) buf.fill(2, -12, 8, 5, "carrier");
      if (kit.bandolier) {
        var bi;
        for (bi = 0; bi < 5; bi++) buf.set(bi, -11, "brass");
      }
      if (gear.pack) pack(buf, -8, -16);
      head(buf, 16, -12, gear);
      helmet(buf, 16, -12, style, gear);
      band(buf, 4, -11);
      var muzzle = putRifle(buf, 22 - (recoil ? 2 : 0), -9, 0, kit.rifle, 0);
      if (shoot) flash(buf, muzzle[0] + 2, muzzle[1]);
      return buf;
    }

    var g, hipY, shY;
    if (info.kind === "run") g = GAIT[info.frame];
    else if (info.kind === "air" && info.rise) g = { bx: -6, by: 18, bkx: -8, bky: 8, fx: 7, fy: 16, fkx: 6, fky: 8, bob: -2, sw: 2 };
    else if (info.kind === "air") g = { bx: -3, by: 22, bkx: -4, bky: 12, fx: 9, fy: 20, fkx: 5, fky: 12, bob: 0, sw: 1 };
    else g = { bx: -5, by: 30, bkx: -4, bky: 16, fx: 5, fy: 30, fkx: 4, fky: 16, bob: info.frame ? -1 : 0, sw: 0 };
    bob += g.bob + (info.hurt ? 1 : 0);
    if (shoot) bob += 0;
    hipY = -36 + bob;
    shY = -50 + bob;
    var hx = info.hurt ? -4 : (shoot ? -1 : 0);

    var bHip = [hx - 1, hipY], fHip = [hx + 1, hipY];
    var bKnee = [hx + g.bkx, hipY + g.bky];
    var bAnk = [hx + g.bx, hipY + g.by];
    var fKnee = [hx + g.fkx, hipY + g.fky];
    var fAnk = [hx + g.fx, hipY + g.fy];
    if (info.kind !== "air") {
      if (g.by >= 30) bAnk[1] = -5;
      if (g.fy >= 30) fAnk[1] = -5;
    }

    leg(buf, bHip, bKnee, bAnk, kit.pads && info.kind !== "air");
    var farHand = [hx - 8, shY + 10 + g.sw * 2];
    var farEl = [hx - 6, shY + 6 + g.sw];
    arm(buf, [hx - 2, shY + 2], farEl, farHand, gear.rolled);

    torso(buf, hx, shY, kit);
    buf.fill(hx - 1, shY - 2, 4, 3, "skin");

    if (gear.pack) pack(buf, hx - 14, shY + 2);

    head(buf, hx + 2, shY - 6, gear);
    helmet(buf, hx + 2, shY - 6, style, gear);

    var dir = aimDir(p);
    var grip = [hx + 11 - (recoil ? 2 : 0), shY + 8];
    if (dir === 1) grip = [hx + 8, shY + 4];
    if (dir === 2) grip = [hx + 4, shY + 2];
    if (dir === 3) grip = [hx + 10, shY + 12];
    var el = [hx + 4, shY + 6];
    arm(buf, [hx + 3, shY + 2], el, grip, gear.rolled);
    band(buf, hx + 1, shY + 3);
    buf.fill(hx + 6, shY + 1, 3, 3, "team");

    var muzzle = putRifle(buf, grip[0], grip[1], dir, kit.rifle, recoil);
    if (info.hurt) {
      buf.set(hx + 10, shY + 6, "hit");
      buf.set(hx + 11, shY + 5, "hit");
      buf.set(hx + 9, shY + 7, "hit2");
      buf.set(hx + 12, shY + 6, "hit2");
      buf.set(hx + 10, shY + 8, "hit");
    }
    if (shoot) {
      var fwd = rot(3, 0, dir);
      flash(buf, muzzle[0] + fwd[0], muzzle[1] + fwd[1]);
    }
    return buf;
  }

  function flash(buf, x, y) {
    buf.set(x, y, "flash");
    buf.set(x + 1, y, "flash");
    buf.set(x + 2, y, "flash2");
    buf.set(x - 1, y, "flash2");
    buf.set(x, y - 1, "flash");
    buf.set(x, y + 1, "flash2");
    buf.set(x + 1, y - 1, "flash2");
    buf.set(x + 1, y + 1, "flash");
    buf.set(x + 3, y, "flash2");
  }

  function toneOf(mat, edge, x, y, kit, team) {
    var tab, ch;
    if (mat === "flash") return "#fff6d2";
    if (mat === "flash2") return "#ff9a32";
    if (mat === "hit") return "#ff4a3a";
    if (mat === "hit2") return "#fff1c4";
    if (mat === "eye") return EYE;
    if (mat === "catch") return CATCH;
    if (mat === "team") tab = { deep: shade(team, -70), shadow: shade(team, -40), mid: team, light: shade(team, 48) };
    else if (mat === "teamD") return shade(team, -55);
    else if (mat === "cloth") {
      if (edge < 0) return kit.cloth.light;
      if (edge > 0) return kit.cloth.deep;
      if (!kit.camo) return kit.cloth.mid;
      ch = CAMO[((y % 8) + 8) % 8].charAt(((x % 8) + 8) % 8);
      if (ch === "l") return kit.cloth.light;
      if (ch === "s") return kit.cloth.shadow;
      return kit.cloth.mid;
    } else if (mat === "skin") tab = SKIN;
    else if (mat === "skinL") return SKIN.light;
    else if (mat === "skinD") return SKIN.shadow;
    else if (mat === "boot") tab = BOOT;
    else if (mat === "bootL") return BOOT.light;
    else if (mat === "bootD") return BOOT.deep;
    else if (mat === "metal") tab = METAL;
    else if (mat === "metalL") return METAL.light;
    else if (mat === "metalD") return METAL.deep;
    else if (mat === "mag") tab = MAG;
    else if (mat === "magD") return MAG.deep;
    else if (mat === "stock") tab = STOCK;
    else if (mat === "stockL") return STOCK.light;
    else if (mat === "helm") tab = kit.helm;
    else if (mat === "helmL") return kit.helm.light;
    else if (mat === "helmD") return kit.helm.deep;
    else if (mat === "carrier" || mat === "pouch") tab = kit.carrier;
    else if (mat === "pouchD") return kit.carrier.deep;
    else if (mat === "belt") return "#1a1814";
    else if (mat === "pad") tab = PAD;
    else if (mat === "padL") return PAD.light;
    else if (mat === "glove") tab = GLOVE;
    else if (mat === "beard") tab = BEARD;
    else if (mat === "hair") tab = HAIR;
    else if (mat === "brass") return BRASS.mid;
    else if (mat === "brassD") return BRASS.shadow;
    else if (mat === "glass") return GLASS.mid;
    else if (mat === "glassL") return GLASS.light;
    else tab = SKIN;
    if (!tab) return "#f00";
    if (edge < 0) return tab.light;
    if (edge > 0) return tab.shadow;
    return tab.mid;
  }

  function resolveColors(buf, kit, team) {
    var key, parts, x, y, mat, edge, i, k, px, py;
    var keys = [];
    for (key in buf.m) if (buf.m.hasOwnProperty(key)) keys.push(key);
    var color = {};
    for (i = 0; i < keys.length; i++) {
      parts = keys[i].split(",");
      x = +parts[0]; y = +parts[1];
      mat = buf.m[keys[i]];
      if (mat === "flash" || mat === "flash2" || mat === "eye" || mat === "catch" || mat === "hit" || mat === "hit2" || mat.indexOf("L") > 0 || (mat.indexOf("D") > 0 && mat !== "teamD")) {
        edge = 0;
      } else {
        var up = !buf.get(x, y - 1), lf = !buf.get(x - 1, y);
        var dn = !buf.get(x, y + 1), rt = !buf.get(x + 1, y);
        edge = (up || lf) ? -1 : ((dn || rt) ? 1 : 0);
      }
      color[keys[i]] = toneOf(mat, edge, x, y, kit, team);
    }
    var extra = [];
    for (i = 0; i < keys.length; i++) {
      parts = keys[i].split(",");
      x = +parts[0]; y = +parts[1];
      mat = buf.m[keys[i]];
      if (mat === "flash" || mat === "flash2" || mat === "hit" || mat === "hit2") continue;
      var nbs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (k = 0; k < 4; k++) {
        px = x + nbs[k][0]; py = y + nbs[k][1];
        if (!buf.get(px, py)) extra.push(px + "," + py);
      }
    }
    for (i = 0; i < extra.length; i++) if (!color[extra[i]]) color[extra[i]] = INK;
    return color;
  }

  function paint(c, buf, kit, team) {
    var key, parts, x, y, col, runs, i, k, row, list;
    var color = resolveColors(buf, kit, team);
    runs = {};
    for (key in color) if (color.hasOwnProperty(key)) {
      parts = key.split(",");
      x = +parts[0]; y = +parts[1];
      col = color[key];
      row = runs[y] || (runs[y] = []);
      row.push({ x: x, col: col });
    }
    c.imageSmoothingEnabled = false;
    for (y in runs) if (runs.hasOwnProperty(y)) {
      list = runs[y];
      list.sort(function (a, b) { return a.x - b.x; });
      i = 0;
      while (i < list.length) {
        x = list[i].x; col = list[i].col; k = 1;
        while (i + k < list.length && list[i + k].col === col && list[i + k].x === x + k) k++;
        c.fillStyle = col;
        c.fillRect(x, +y, k, 1);
        i += k;
      }
    }
  }

  function draw(c, p, who, t, style) {
    var info = poseInfo(p, t);
    var buf = build(style, who, info, p);
    paint(c, buf, KIT[style], who.color || "#ff6a3d");
  }

  function stand(style) {
    return function (c, p, who, t) { draw(c, p, who, t, style); };
  }
  function prone(style) {
    return function (c, p, who, t) { draw(c, p, who, t, style); };
  }

  function cardSvg(look, helm, color) {
    if (look !== "e" && look !== "f" && look !== "g") return "";
    var who = { helm: helm, color: color, id: helm === 1 ? "bolt" : helm === 2 ? "nova" : helm === 3 ? "pike" : "ash" };
    var buf = build(look, who, { kind: "idle", frame: 0, hurt: false, shoot: false }, { aim: 0, face: 1, onGround: true, vx: 0, run: 0, cool: 0, inv: 0 });
    var colors = resolveColors(buf, KIT[look], color);
    var key, parts, x, y;
    var body = "";
    for (key in colors) if (colors.hasOwnProperty(key)) {
      parts = key.split(",");
      x = +parts[0]; y = +parts[1];
      body += '<rect x="' + (78 + x * 2) + '" y="' + (168 + y * 2) + '" width="2" height="2" fill="' + colors[key] + '"/>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200" aria-hidden="true">' +
      '<ellipse cx="78" cy="174" rx="36" ry="5" fill="rgba(0,0,0,0.45)"/>' + body + "</svg>";
  }

  var bank = root.RidgeSoldierLooks || { blurb: {}, title: {}, cardSvg: function () { return ""; } };
  var prevCard = bank.cardSvg;
  bank.e = { stand: stand("e"), prone: prone("e"), headroom: 20, pixel: 1 };
  bank.f = { stand: stand("f"), prone: prone("f"), headroom: 22, pixel: 1 };
  bank.g = { stand: stand("g"), prone: prone("g"), headroom: 20, pixel: 1 };
  bank.cardSvg = function (look, helm, color) {
    if (look === "e" || look === "f" || look === "g") return cardSvg(look, helm, color);
    return prevCard ? prevCard(look, helm, color) : "";
  };
  bank.blurb.e = "Modern special forces in multicam, plate carriers, ops-core helmets, and suppressed rifles.";
  bank.blurb.f = "Olive-drab commandos with boonie hats or bandanas, ammo belts, and M16-style rifles.";
  bank.blurb.g = "Near-future night soldiers in dark fatigues, visored helmets, and rifles with optics.";
  bank.title.e = "E · Special forces";
  bank.title.f = "F · Classic commandos";
  bank.title.g = "G · Night fighters";
  root.RidgeSoldierLooks = bank;
})(window);
