/* Chunky pixel soldiers for looks E and F.
   Native texels are about 46px tall and painted at 2x, so they stand
   roughly one and a half times the old scout. Feet at local y = 0.
   Light from the upper left. Far limbs are a darker shade. */
(function (root) {
  "use strict";

  var DRAW = 2;
  var INK = "#140e0c";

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

  var SKIN = ramp("#8a5840", "#c48868", "#e4b090", "#f6d2b4");
  var BEARD = ramp("#2a1812", "#4a3024", "#6a4834", "#6a4834");
  var BOOT_E = ramp("#101114", "#2a2e34", "#3e444c", "#6a727c");
  var BOOT_F = ramp("#2a180e", "#4a301c", "#6a4830", "#8a6844");
  var GEAR = ramp("#12161c", "#2a3038", "#4a545e", "#8a949e");
  var METAL = ramp("#1a1e22", "#32383e", "#5a6268", "#a8b0b4");
  var WOOD = ramp("#3a2414", "#6a4428", "#8a5c38", "#b48458");
  var BRASS = "#e0b050";
  var GLASS = "#d7e6ea";
  var EYE = "#1c140e";

  /* Six-frame run. Knee/ankle offsets are from the hip, +y downward.
     Near leg is toward the camera. */
  var GAIT = [
    { nk: [7, 8], na: [12, 16], fk: [-8, 9], fa: [-13, 16], bob: 1, lean: 3 },
    { nk: [5, 6], na: [8, 14], fk: [-6, 8], fa: [-10, 12], bob: 0, lean: 3 },
    { nk: [3, 3], na: [5, 7], fk: [-2, 10], fa: [-4, 16], bob: -1, lean: 2 },
    { nk: [-7, 8], na: [-12, 16], fk: [8, 8], fa: [12, 16], bob: 1, lean: 3 },
    { nk: [-5, 6], na: [-8, 13], fk: [6, 7], fa: [9, 16], bob: 0, lean: 3 },
    { nk: [-2, 3], na: [-4, 7], fk: [3, 9], fa: [4, 16], bob: -1, lean: 2 }
  ];

  function whoId(who) {
    if (who.id === "ash" || who.id === "bolt" || who.id === "nova" || who.id === "pike") return who.id;
    if (who.helm === 1) return "bolt";
    if (who.helm === 2) return "nova";
    if (who.helm === 3) return "pike";
    return "ash";
  }

  function Buf() { this.m = {}; }
  Buf.prototype.set = function (x, y, mat) {
    if (!mat) return;
    this.m[(x | 0) + "," + (y | 0)] = mat;
  };
  Buf.prototype.get = function (x, y) { return this.m[(x | 0) + "," + (y | 0)] || ""; };
  Buf.prototype.fill = function (x, y, w, h, mat) {
    var ix, iy;
    for (iy = 0; iy < h; iy++) for (ix = 0; ix < w; ix++) this.set(x + ix, y + iy, mat);
  };
  Buf.prototype.blob = function (x, y, r, mat) {
    var ix, iy;
    for (iy = -r; iy <= r; iy++) for (ix = -r; ix <= r; ix++) {
      if (ix * ix + iy * iy <= r * r + r) this.set(x + ix, y + iy, mat);
    }
  };
  Buf.prototype.bone = function (x0, y0, x1, y1, r, mat) {
    var steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1;
    var i, t;
    for (i = 0; i <= steps; i++) {
      t = i / steps;
      this.blob(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), r, mat);
    }
  };

  function tone(mat, edge, team, style) {
    var tab;
    if (mat === "team") {
      tab = { deep: shade(team, -70), shadow: shade(team, -36), mid: team, light: shade(team, 42) };
    } else if (mat === "cloth" || mat === "clothFar") {
      tab = style === "e"
        ? ramp("#6a4c30", "#8a6844", "#c4a06c", "#e4c898")
        : ramp("#243614", "#3a5018", "#4e6828", "#7a9444");
      if (mat === "clothFar") tab = { deep: tab.deep, shadow: tab.deep, mid: tab.shadow, light: tab.mid };
    } else if (mat === "skin" || mat === "skinFar") {
      tab = SKIN;
      if (mat === "skinFar") tab = { deep: SKIN.deep, shadow: SKIN.deep, mid: SKIN.shadow, light: SKIN.mid };
    } else if (mat === "gear" || mat === "gearFar") {
      tab = GEAR;
      if (mat === "gearFar") tab = { deep: GEAR.deep, shadow: GEAR.deep, mid: GEAR.shadow, light: GEAR.mid };
    } else if (mat === "boot") tab = style === "e" ? BOOT_E : BOOT_F;
    else if (mat === "metal") tab = METAL;
    else if (mat === "wood") tab = WOOD;
    else if (mat === "beard") tab = BEARD;
    else if (mat === "brass") return BRASS;
    else if (mat === "glass") return GLASS;
    else if (mat === "eye") return EYE;
    else if (mat === "flash") return "#fff4c8";
    else if (mat === "flash2") return "#ff8a28";
    else if (mat === "hit") return "#e23a32";
    else return "#f0f";
    if (edge < 0) return tab.light;
    if (edge > 0) return tab.shadow;
    return tab.mid;
  }

  function resolve(buf, team, style) {
    var key, keys = [], i, parts, x, y, mat, edge, px, py, k;
    for (key in buf.m) if (buf.m.hasOwnProperty(key)) keys.push(key);
    var color = {};
    for (i = 0; i < keys.length; i++) {
      parts = keys[i].split(",");
      x = +parts[0]; y = +parts[1];
      mat = buf.m[keys[i]];
      if (mat === "flash" || mat === "flash2" || mat === "eye" || mat === "glass" || mat === "brass" || mat === "hit") edge = 0;
      else {
        var up = !buf.get(x, y - 1), lf = !buf.get(x - 1, y);
        var dn = !buf.get(x, y + 1), rt = !buf.get(x + 1, y);
        edge = (up || lf) ? -1 : ((dn || rt) ? 1 : 0);
      }
      color[keys[i]] = tone(mat, edge, team, style);
    }
    var extra = [];
    for (i = 0; i < keys.length; i++) {
      parts = keys[i].split(",");
      x = +parts[0]; y = +parts[1];
      mat = buf.m[keys[i]];
      if (mat === "flash" || mat === "flash2" || mat === "hit") continue;
      var nbs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (k = 0; k < 4; k++) {
        px = x + nbs[k][0]; py = y + nbs[k][1];
        if (!buf.get(px, py)) extra.push(px + "," + py);
      }
    }
    for (i = 0; i < extra.length; i++) if (!color[extra[i]]) color[extra[i]] = INK;
    return color;
  }

  function boot(buf, x, y, air) {
    buf.fill(x - 3, y - 1, 8, 3, "boot");
    buf.fill(x - 4, y + 2, 10, 2, "boot");
    buf.set(x - 2, y, "boot");
    buf.set(x + 3, y - 1, "boot");
    if (!air) buf.fill(x - 4, y + 3, 10, 1, "boot");
  }

  function leg(buf, hip, knee, ankle, far, pads) {
    var mat = far ? "clothFar" : "cloth";
    buf.bone(hip[0], hip[1], knee[0], knee[1], far ? 2 : 3, mat);
    buf.bone(knee[0], knee[1], ankle[0], ankle[1], far ? 2 : 2, mat);
    buf.blob(knee[0], knee[1], far ? 2 : 3, mat);
    if (pads) buf.blob(knee[0] + (far ? -1 : 1), knee[1], 2, "gear");
    boot(buf, ankle[0] - 1, ankle[1], ankle[1] < -6);
  }

  function arm(buf, a, b, c, mat, glove) {
    buf.bone(a[0], a[1], b[0], b[1], 2, mat);
    buf.bone(b[0], b[1], c[0], c[1], 2, mat);
    buf.blob(c[0], c[1], 2, glove);
  }

  function torso(buf, x, top, style) {
    var row, w, x0, h = 16;
    for (row = 0; row < h; row++) {
      w = 16 - Math.round(row * 3 / h);
      x0 = x - (w >> 1) + (row > 10 ? 1 : 0);
      buf.fill(x0, top + row, w, 1, "cloth");
    }
    if (style === "e") {
      buf.fill(x - 6, top + 1, 13, 12, "gear");
      buf.fill(x - 4, top + 3, 9, 8, "team");
      buf.fill(x - 5, top + 8, 4, 4, "gear");
      buf.fill(x + 2, top + 8, 4, 4, "gear");
      buf.fill(x - 5, top + 8, 4, 1, "gear");
      buf.fill(x + 2, top + 8, 4, 1, "gear");
      buf.fill(x - 7, top, 4, 4, "gear");
      buf.fill(x + 4, top, 4, 4, "gear");
    } else {
      buf.fill(x - 4, top + 3, 9, 7, "team");
      var i;
      for (i = 0; i < 8; i++) {
        buf.set(x - 5 + i, top + 2 + i, "cloth");
        buf.set(x - 4 + i, top + 2 + i, "brass");
        buf.set(x + 4 - i, top + 2 + i, "cloth");
        buf.set(x + 3 - i, top + 2 + i, "brass");
      }
    }
    buf.fill(x - 5, top + 14, 11, 2, "gear");
  }

  function head(buf, cx, cy, id, style) {
    var x, y;
    for (y = 0; y <= 6; y++) {
      var w = y > 4 ? 3 : 4;
      for (x = -w; x <= w; x++) buf.set(cx + x, cy + y, "skin");
    }
    buf.set(cx + 3, cy + 2, "eye");
    buf.set(cx + 4, cy + 2, "eye");
    buf.set(cx + 4, cy + 1, "glass");
    buf.set(cx + 5, cy + 3, "skin");
    if (id === "ash") {
      for (x = -1; x <= 5; x++) buf.set(cx + x, cy + 5, "beard");
      buf.fill(cx, cy + 6, 5, 2, "beard");
      buf.set(cx + 2, cy + 4, "beard");
    }
    if (id === "ash" || (style === "f" && id !== "nova")) {
      buf.fill(cx - 5, cy - 7, 11, 7, "team");
      buf.fill(cx - 12, cy - 4, 7, 2, "team");
      buf.set(cx - 13, cy - 6, "team");
      buf.set(cx - 12, cy - 5, "team");
    }
    if (id === "bolt") {
      buf.fill(cx + 1, cy - 2, 5, 4, "gear");
      buf.fill(cx + 7, cy - 2, 5, 4, "gear");
      buf.fill(cx + 2, cy - 1, 3, 2, "glass");
      buf.fill(cx + 8, cy - 1, 3, 2, "glass");
      buf.fill(cx - 4, cy - 1, 16, 1, "gear");
    }
    if (id === "nova") {
      buf.fill(cx - 11, cy - 1, 22, 3, "team");
      buf.fill(cx - 4, cy - 8, 9, 7, "team");
      buf.fill(cx - 7, cy + 1, 3, 4, "gear");
      buf.set(cx - 5, cy + 3, "gear");
      buf.set(cx - 4, cy + 4, "gear");
      buf.set(cx + 2, cy + 4, "gear");
      buf.set(cx + 4, cy + 4, "gear");
    }
    if (id !== "ash" && id !== "nova" && !(style === "f" && id === "pike")) {
      buf.fill(cx - 5, cy - 9, 11, 8, "team");
      buf.set(cx - 3, cy - 8, "team");
      buf.set(cx - 2, cy - 9, "team");
    }
    if (style === "e" && id !== "nova") {
      buf.fill(cx + 3, cy - 10, 6, 4, "gear");
      buf.set(cx + 5, cy - 9, "glass");
      buf.set(cx + 4, cy - 8, "gear");
    }
    if (id === "pike") {
      buf.fill(cx - 16, cy - 2, 8, 11, "gear");
      buf.fill(cx - 15, cy - 1, 6, 3, "team");
      buf.fill(cx - 14, cy - 12, 2, 11, "gear");
      buf.fill(cx - 14, cy - 13, 3, 2, "team");
    }
  }

  function rifle(buf, ox, oy, style, angle, recoil) {
    var dots = [];
    function dot(x, y, mat) { dots.push([x, y, mat]); }
    var i, x, y, p, mx, my, best = -1;
    if (style === "e") {
      for (i = 0; i <= 7; i++) { dot(i, -1, "gear"); dot(i, 0, "gear"); dot(i, 1, "gear"); }
      for (i = 6; i <= 14; i++) { dot(i, -3, "metal"); dot(i, -2, "metal"); dot(i, -1, "metal"); dot(i, 0, "gear"); }
      for (i = 8; i <= 11; i++) { dot(i, 1, "gear"); dot(i, 2, "gear"); dot(i, 3, "gear"); dot(i, 4, "gear"); }
      for (i = 14; i <= 22; i++) { dot(i, -2, "metal"); dot(i, -1, "metal"); }
      for (i = 22; i <= 28; i++) { dot(i, -3, "gear"); dot(i, -2, "metal"); dot(i, -1, "metal"); dot(i, 0, "gear"); }
      dot(12, -4, "metal"); dot(13, -4, "metal");
    } else {
      for (i = 0; i <= 8; i++) { dot(i, -1, "wood"); dot(i, 0, "wood"); dot(i, 1, "wood"); }
      for (i = 7; i <= 15; i++) { dot(i, -3, "metal"); dot(i, -2, "metal"); dot(i, -1, "metal"); }
      for (i = 9; i <= 14; i++) { dot(i, -6, "metal"); dot(i, -5, "metal"); }
      dot(9, -4, "metal"); dot(14, -4, "metal");
      for (i = 10; i <= 13; i++) { dot(i, 1, "metal"); dot(i, 2, "metal"); dot(i, 3, "metal"); dot(i, 4, "metal"); dot(i, 5, "metal"); }
      for (i = 15; i <= 30; i++) { dot(i, -2, "metal"); dot(i, -1, "metal"); }
      dot(26, -4, "metal"); dot(26, -3, "metal");
      dot(30, -2, "metal");
    }
    mx = ox; my = oy;
    for (i = 0; i < dots.length; i++) {
      x = dots[i][0] - (recoil ? 2 : 0);
      y = dots[i][1] - Math.round(dots[i][0] * angle);
      p = [ox + x, oy + y];
      buf.set(p[0], p[1], dots[i][2]);
      if (dots[i][0] > best) { best = dots[i][0]; mx = p[0]; my = p[1]; }
    }
    return [mx, my];
  }

  function hands(buf, grip, support, glove) {
    buf.blob(grip[0], grip[1], 2, glove);
    buf.blob(support[0], support[1], 2, glove);
  }

  function poseOf(p, t) {
    var hurt = p.inv > 0 && p.inv < 1.25;
    var shoot = (p.cool || 0) > 0.08;
    if (p.crouch) return { kind: "prone", hurt: hurt, shoot: shoot };
    if (!p.onGround && !p.down) return { kind: "air", hurt: hurt, shoot: shoot };
    if (Math.abs(p.vx || 0) > 15) {
      var f = Math.floor(Math.abs(p.run || 0) / 0.62) % 6;
      if (f < 0) f += 6;
      return { kind: "run", frame: f, hurt: hurt, shoot: shoot };
    }
    return { kind: "idle", frame: Math.floor((t || 0) * 1.5) % 2, hurt: hurt, shoot: shoot };
  }

  function build(style, who, info) {
    var buf = new Buf();
    var id = whoId(who);
    var glove = style === "e" ? "gear" : "skin";
    var armMat = style === "e" ? "cloth" : "skin";
    var armFar = style === "e" ? "clothFar" : "skinFar";
    var bob = 0, lean = 0, g, hipY, top, hx;
    var angle = 0, recoil = info.shoot && !info.hurt;

    if (info.kind === "prone") {
      buf.bone(-22, -6, -12, -7, 2, "clothFar");
      buf.bone(-12, -7, -4, -8, 3, "cloth");
      boot(buf, -24, -5, false);
      boot(buf, -16, -6, false);
      var row, w, x0;
      for (row = 0; row < 8; row++) {
        w = 18;
        buf.fill(-6, -12 + row, w, 1, "cloth");
      }
      if (style === "e") buf.fill(-2, -11, 10, 5, "team");
      else {
        buf.fill(-2, -11, 10, 5, "team");
        buf.fill(-4, -8, 12, 1, "brass");
      }
      buf.bone(-2, -8, 2, -3, 2, armFar);
      buf.bone(2, -3, 10, -6, 2, armFar);
      buf.bone(2, -9, 6, -3, 2, armMat);
      buf.bone(6, -3, 12, -6, 2, armMat);
      hands(buf, [8, -6], [14, -6], glove);
      head(buf, 14, -12, id, style);
      var pm = rifle(buf, 16, -7, style, 0, recoil);
      if (info.shoot) {
        buf.set(pm[0] + 2, pm[1], "flash");
        buf.set(pm[0] + 3, pm[1], "flash2");
        buf.set(pm[0] + 2, pm[1] - 1, "flash2");
        buf.set(pm[0] + 2, pm[1] + 1, "flash");
      }
      return buf;
    }

    if (info.kind === "run") {
      g = GAIT[info.frame];
      bob = g.bob;
      lean = info.hurt ? -6 : g.lean;
    } else if (info.kind === "air") {
      g = { nk: [6, 2], na: [3, 8], fk: [-5, 2], fa: [-7, 8], bob: -1, lean: info.hurt ? -6 : 1 };
      angle = 0.32;
    } else {
      g = { nk: [4, 8], na: [5, 16], fk: [-5, 8], fa: [-6, 16], bob: info.frame ? -1 : 0, lean: 0 };
      if (info.hurt) { lean = -6; angle = -0.2; g = { nk: [-2, 7], na: [-8, 16], fk: [3, 8], fa: [8, 14], bob: 1, lean: -6 }; }
    }
    if (recoil) { lean -= 1; }
    hipY = -20 + bob;
    top = -36 + bob;
    hx = lean;

    var fHip = [hx - 3, hipY];
    var nHip = [hx + 2, hipY];
    leg(buf, fHip, [hx + g.fk[0], hipY + g.fk[1]], [hx + g.fa[0], hipY + g.fa[1]], true, style === "e");
    var support = [hx + 16 - (recoil ? 2 : 0), top + 12 + bob];
    var farEl = [hx + 2, top + 14];
    arm(buf, [hx - 6, top + 4], farEl, support, armFar, glove);
    torso(buf, hx + 1, top, style);
    leg(buf, nHip, [hx + g.nk[0], hipY + g.nk[1]], [hx + g.na[0], hipY + g.na[1]], false, style === "e");
    var grip = [hx + 8 - (recoil ? 2 : 0), top + 11];
    var nearEl = [hx + 9, top + 8];
    arm(buf, [hx + 6, top + 3], nearEl, grip, armMat, glove);
    if (style === "e") buf.fill(hx - 8, top, 5, 5, "gear");
    head(buf, hx + 3, top - 2, id, style);
    hands(buf, grip, support, glove);
    var muzzle = rifle(buf, hx + 2 - (recoil ? 2 : 0), top + 8, style, angle, 0);
    hands(buf, grip, support, glove);
    if (info.shoot) {
      var fx = muzzle[0] + 2, fy = muzzle[1] - Math.round(8 * angle);
      buf.set(fx, fy, "flash");
      buf.set(fx + 1, fy, "flash");
      buf.set(fx + 2, fy, "flash2");
      buf.set(fx, fy - 1, "flash2");
      buf.set(fx, fy + 1, "flash");
      buf.set(fx + 1, fy - 1, "flash2");
    }
    if (info.hurt) {
      buf.set(hx + 10, top + 6, "hit");
      buf.set(hx + 11, top + 5, "hit");
      buf.set(hx + 9, top + 7, "hit");
      buf.set(hx + 12, top + 6, "flash");
    }
    return buf;
  }

  function paint(c, buf, team, style) {
    var color = resolve(buf, team, style);
    var key, parts, x, y, col;
    c.imageSmoothingEnabled = false;
    for (key in color) if (color.hasOwnProperty(key)) {
      parts = key.split(",");
      x = +parts[0]; y = +parts[1];
      col = color[key];
      c.fillStyle = col;
      c.fillRect(x * DRAW, y * DRAW, DRAW, DRAW);
    }
  }

  function draw(c, p, who, t, style) {
    paint(c, build(style, who, poseOf(p, t)), who.color || "#ff6a3d", style);
  }

  function cardSvg(look, helm, color) {
    var who = { helm: helm, color: color, id: whoId({ helm: helm }) };
    var colors = resolve(build(look, who, { kind: "idle", frame: 0, hurt: false, shoot: false }), color, look);
    var key, parts, x, y, body = "";
    for (key in colors) if (colors.hasOwnProperty(key)) {
      parts = key.split(",");
      x = +parts[0]; y = +parts[1];
      body += '<rect x="' + (70 + x * 2) + '" y="' + (150 + y * 2) + '" width="2" height="2" fill="' + colors[key] + '"/>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200"><ellipse cx="74" cy="156" rx="28" ry="4" fill="rgba(0,0,0,0.45)"/>' + body + "</svg>";
  }

  function measure(style, id, color) {
    var buf = build(style, { id: id, color: color, helm: 0 }, { kind: "idle", frame: 0, hurt: false, shoot: false });
    var key, n = 0, team = 0, minY = 0, maxY = 0, y;
    for (key in buf.m) if (buf.m.hasOwnProperty(key)) {
      n++;
      if (buf.m[key] === "team") team++;
      y = +key.split(",")[1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { total: n, team: team, pct: Math.round(100 * team / n), h: (maxY - minY + 1) * DRAW };
  }

  var bank = root.RidgeSoldierLooks || { blurb: {}, title: {}, cardSvg: function () { return ""; } };
  var prev = bank.cardSvg;
  function stand(style) { return function (c, p, who, t) { draw(c, p, who, t, style); }; }
  bank.e = { stand: stand("e"), prone: stand("e"), headroom: 46, pixel: 1 };
  bank.f = { stand: stand("f"), prone: stand("f"), headroom: 48, pixel: 1 };
  delete bank.g;
  bank.cardSvg = function (look, helm, color) {
    if (look === "e" || look === "f") return cardSvg(look, helm, color);
    return prev ? prev(look, helm, color) : "";
  };
  bank.blurb.e = "Tan multicam special forces in gray-black plate, NVG helmets, and short carbines.";
  bank.blurb.f = "Olive 80s commandos with bare arms, bandanas, crossed ammo belts, and M16s.";
  bank.title.e = "E · Special forces";
  bank.title.f = "F · Classic commandos";
  bank.measure = measure;
  root.RidgeSoldierLooks = bank;
})(window);
