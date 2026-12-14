/* Special-forces soldiers. Painted at 2px per texel, so a standing
   soldier is about 96px tall (the old scout was 54). Feet at local y = 0.
   Light from the upper left. Far limbs are darker. */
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
  var BOOT = ramp("#101114", "#2a2e34", "#3e444c", "#6a727c");
  var GEAR = ramp("#12161c", "#2a3038", "#4a545e", "#8a949e");
  var METAL = ramp("#1a1e22", "#32383e", "#5a6268", "#a8b0b4");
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

  function tone(mat, edge, team) {
    var tab;
    if (mat === "team") {
      tab = { deep: shade(team, -70), shadow: shade(team, -36), mid: team, light: shade(team, 42) };
    } else if (mat === "cloth" || mat === "clothFar") {
      tab = ramp("#6a4c30", "#8a6844", "#c4a06c", "#e4c898");
      if (mat === "clothFar") tab = { deep: tab.deep, shadow: tab.deep, mid: tab.shadow, light: tab.mid };
    } else if (mat === "skin" || mat === "skinFar") {
      tab = SKIN;
      if (mat === "skinFar") tab = { deep: SKIN.deep, shadow: SKIN.deep, mid: SKIN.shadow, light: SKIN.mid };
    } else if (mat === "gear" || mat === "gearFar") {
      tab = GEAR;
      if (mat === "gearFar") tab = { deep: GEAR.deep, shadow: GEAR.deep, mid: GEAR.shadow, light: GEAR.mid };
    } else if (mat === "boot") tab = BOOT;
    else if (mat === "metal") tab = METAL;
    else if (mat === "beard") tab = BEARD;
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

  function resolve(buf, team) {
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
      color[keys[i]] = tone(mat, edge, team);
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

  function torso(buf, x, top) {
    var row, w, x0, h = 16;
    for (row = 0; row < h; row++) {
      w = 16 - Math.round(row * 3 / h);
      x0 = x - (w >> 1) + (row > 10 ? 1 : 0);
      buf.fill(x0, top + row, w, 1, "cloth");
    }
    buf.fill(x - 6, top + 1, 13, 12, "gear");
    buf.fill(x - 4, top + 3, 9, 8, "team");
    buf.fill(x - 5, top + 8, 4, 4, "gear");
    buf.fill(x + 2, top + 8, 4, 4, "gear");
    buf.fill(x - 5, top + 8, 4, 1, "gear");
    buf.fill(x + 2, top + 8, 4, 1, "gear");
    buf.fill(x - 7, top, 4, 4, "gear");
    buf.fill(x + 4, top, 4, 4, "gear");
    buf.fill(x - 5, top + 14, 11, 2, "gear");
  }

  function head(buf, cx, cy, id) {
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
    if (id === "ash") {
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
    if (id === "bolt" || id === "pike") {
      buf.fill(cx - 5, cy - 9, 11, 8, "team");
      buf.set(cx - 3, cy - 8, "team");
      buf.set(cx - 2, cy - 9, "team");
    }
    if (id !== "nova") {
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

  function rifle(buf, ox, oy, angle, recoil) {
    var dots = [];
    function dot(x, y, mat) { dots.push([x, y, mat]); }
    var i, x, y, p, mx, my, best = -1;
    for (i = 0; i <= 7; i++) { dot(i, -1, "gear"); dot(i, 0, "gear"); dot(i, 1, "gear"); }
    for (i = 6; i <= 14; i++) { dot(i, -3, "metal"); dot(i, -2, "metal"); dot(i, -1, "metal"); dot(i, 0, "gear"); }
    for (i = 8; i <= 11; i++) { dot(i, 1, "gear"); dot(i, 2, "gear"); dot(i, 3, "gear"); dot(i, 4, "gear"); }
    for (i = 14; i <= 22; i++) { dot(i, -2, "metal"); dot(i, -1, "metal"); }
    for (i = 22; i <= 28; i++) { dot(i, -3, "gear"); dot(i, -2, "metal"); dot(i, -1, "metal"); dot(i, 0, "gear"); }
    dot(12, -4, "metal"); dot(13, -4, "metal");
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
    if (p.down) return { kind: "prone", hurt: true, shoot: false };
    if (p.crouch) return { kind: "prone", hurt: hurt, shoot: shoot };
    if (!p.onGround && !p.down) return { kind: "air", hurt: hurt, shoot: shoot };
    if (Math.abs(p.vx || 0) > 15) {
      var f = Math.floor(Math.abs(p.run || 0) / 0.62) % 6;
      if (f < 0) f += 6;
      return { kind: "run", frame: f, hurt: hurt, shoot: shoot };
    }
    return { kind: "idle", frame: Math.floor((t || 0) * 1.5) % 2, hurt: hurt, shoot: shoot };
  }

  function build(who, info) {
    var buf = new Buf();
    var id = whoId(who);
    var glove = "gear";
    var armMat = "cloth";
    var armFar = "clothFar";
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
      buf.fill(-2, -11, 10, 5, "team");
      buf.bone(-2, -8, 2, -3, 2, armFar);
      buf.bone(2, -3, 10, -6, 2, armFar);
      buf.bone(2, -9, 6, -3, 2, armMat);
      buf.bone(6, -3, 12, -6, 2, armMat);
      hands(buf, [8, -6], [14, -6], glove);
      head(buf, 14, -12, id);
      var pm = rifle(buf, 16, -7, 0, recoil);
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
    leg(buf, fHip, [hx + g.fk[0], hipY + g.fk[1]], [hx + g.fa[0], hipY + g.fa[1]], true, true);
    var support = [hx + 16 - (recoil ? 2 : 0), top + 12 + bob];
    var farEl = [hx + 2, top + 14];
    arm(buf, [hx - 6, top + 4], farEl, support, armFar, glove);
    torso(buf, hx + 1, top);
    leg(buf, nHip, [hx + g.nk[0], hipY + g.nk[1]], [hx + g.na[0], hipY + g.na[1]], false, true);
    var grip = [hx + 8 - (recoil ? 2 : 0), top + 11];
    var nearEl = [hx + 9, top + 8];
    arm(buf, [hx + 6, top + 3], nearEl, grip, armMat, glove);
    buf.fill(hx - 8, top, 5, 5, "gear");
    head(buf, hx + 3, top - 2, id);
    hands(buf, grip, support, glove);
    var muzzle = rifle(buf, hx + 2 - (recoil ? 2 : 0), top + 8, angle, 0);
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

  function paint(c, buf, team) {
    var color = resolve(buf, team);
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

  function draw(c, p, who, t) {
    paint(c, build(who, poseOf(p, t)), who.color || "#ff6a3d");
  }

  /* One user unit per texel. Callers scale by an integer so each texel
     lands on a whole number of CSS pixels. */
  function cardSvg(id, color) {
    var who = { id: id, color: color, helm: id === "bolt" ? 1 : id === "nova" ? 2 : id === "pike" ? 3 : 0 };
    var colors = resolve(build(who, { kind: "idle", frame: 0, hurt: false, shoot: false }), color);
    var key, parts, x, y, minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (key in colors) if (colors.hasOwnProperty(key)) {
      parts = key.split(",");
      x = +parts[0]; y = +parts[1];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    var pad = 1, body = "";
    for (key in colors) if (colors.hasOwnProperty(key)) {
      parts = key.split(",");
      x = +parts[0]; y = +parts[1];
      body += '<rect x="' + (x - minX + pad) + '" y="' + (y - minY + pad) + '" width="1" height="1" fill="' + colors[key] + '"/>';
    }
    var vw = maxX - minX + 1 + pad * 2;
    var vh = maxY - minY + 1 + pad * 2;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + vw + ' ' + vh + '" width="' + vw + '" height="' + vh + '" shape-rendering="crispEdges">' + body + "</svg>";
  }

  function viewSize(svg) {
    var vb = String(svg.getAttribute("viewBox") || "").replace(/,/g, " ").split(/\s+/);
    return { w: +vb[2] || 0, h: +vb[3] || 0 };
  }

  /* Same integer scale for every svg, the largest that fits the box. */
  function fitGroup(list, maxH, maxW) {
    var i, z, tall = 0, wide = 0, s, w, h;
    if (!list || !list.length || maxH < 8 || maxW < 8) return 0;
    for (i = 0; i < list.length; i++) {
      z = viewSize(list[i]);
      if (z.h > tall) tall = z.h;
      if (z.w > wide) wide = z.w;
    }
    if (!tall || !wide) return 0;
    s = Math.floor(Math.min(maxH / tall, maxW / wide));
    if (s < 1) s = 1;
    for (i = 0; i < list.length; i++) {
      z = viewSize(list[i]);
      w = z.w * s;
      h = z.h * s;
      list[i].setAttribute("width", w);
      list[i].setAttribute("height", h);
      list[i].style.width = w + "px";
      list[i].style.height = h + "px";
    }
    return s;
  }

  root.RidgePixels = { draw: draw, cardSvg: cardSvg, fitGroup: fitGroup };
})(window);
