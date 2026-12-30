/* Wild Halls art: original creature illustrations drawn as inline SVG from
   each creature's recipe (dna in bestiary.js). ES5 so the TV can load it.
   One consistent style: chunky dark outline, flat fills, a soft highlight,
   big eyes. Idle motion is SMIL (blink, halo spin, sparkles) plus a CSS bob
   on the wrapper, both fine on old Tizen Chromium and iPhone Safari.

   WILD_HALLS.art(id, opts) -> "<svg ...>"
     opts.bloom   draw the bloomed look (petal halo, bloom crest)
     opts.shimmer the rare shimmering palette with sparkles
     opts.still   no SMIL animation (small icons, long lists)
     opts.sil     dark silhouette (unseen bestiary entry)
   WILD_HALLS.keeperArt(n, opts), nodeIcon(kind), typeIcon(typ) */
(function (root) {
  "use strict";
  var W = root.WILD_HALLS || (root.WILD_HALLS = {});
  var INK = "#22180f";

  /* ---------- color helpers ---------- */
  function hexToRgb(hex) {
    var h = String(hex || "#888888").replace("#", "");
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    function p(v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? "0" : "") + v.toString(16); }
    return "#" + p(r) + p(g) + p(b);
  }
  function shade(hex, amt) {
    var c = hexToRgb(hex);
    var t = amt < 0 ? 0 : 255;
    var f = Math.abs(amt);
    return rgbToHex(c[0] + (t - c[0]) * f, c[1] + (t - c[1]) * f, c[2] + (t - c[2]) * f);
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToHex(h, s, l) {
    function hue(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var r, g, b;
    if (s === 0) { r = g = b = l; } else {
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      var p = 2 * l - q;
      r = hue(p, q, h + 1 / 3); g = hue(p, q, h); b = hue(p, q, h - 1 / 3);
    }
    return rgbToHex(r * 255, g * 255, b * 255);
  }
  function shimmerColor(hex) {
    var c = hexToRgb(hex);
    var hsl = rgbToHsl(c[0], c[1], c[2]);
    var h = (hsl[0] + 0.42) % 1;
    return hslToHex(h, Math.min(1, hsl[1] * 0.85 + 0.15), Math.min(0.86, hsl[2] * 0.92 + 0.08));
  }

  /* ---------- svg helpers ---------- */
  function n(v) { return Math.round(v * 10) / 10; }
  function path(d, fill, extra) {
    return '<path d="' + d + '" fill="' + fill + '" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"' + (extra || "") + "/>";
  }
  function line(d, color, width, extra) {
    return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + (width || 3) + '" stroke-linecap="round" stroke-linejoin="round"' + (extra || "") + "/>";
  }
  function circle(cx, cy, r, fill, stroke, extra) {
    return '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r) + '" fill="' + fill + '"' +
      (stroke ? ' stroke="' + INK + '" stroke-width="3"' : "") + (extra || "") + "/>";
  }
  function ellipse(cx, cy, rx, ry, fill, stroke, extra) {
    return '<ellipse cx="' + n(cx) + '" cy="' + n(cy) + '" rx="' + n(rx) + '" ry="' + n(ry) + '" fill="' + fill + '"' +
      (stroke ? ' stroke="' + INK + '" stroke-width="3"' : "") + (extra || "") + "/>";
  }
  function star4(cx, cy, r, fill, extra) {
    var s = r * 0.32;
    return '<path d="M' + n(cx) + " " + n(cy - r) + " Q" + n(cx + s) + " " + n(cy - s) + " " + n(cx + r) + " " + n(cy) +
      " Q" + n(cx + s) + " " + n(cy + s) + " " + n(cx) + " " + n(cy + r) + " Q" + n(cx - s) + " " + n(cy + s) + " " +
      n(cx - r) + " " + n(cy) + " Q" + n(cx - s) + " " + n(cy - s) + " " + n(cx) + " " + n(cy - r) + 'Z" fill="' + fill + '"' + (extra || "") + "/>";
  }

  /* ---------- bodies ---------- */
  var BODIES = {
    round: { d: "M60 30 C84 30 94 48 94 68 C94 90 80 102 60 102 C40 102 26 90 26 68 C26 48 36 30 60 30Z",
      eye: [60, 62, 13], top: [60, 32], tail: [90, 82], feet: [[46, 101], [74, 101]], belly: [60, 85, 20, 12], mouth: [60, 75], c: [60, 68, 34] },
    pear: { d: "M60 34 C76 34 82 48 84 60 C92 72 96 86 88 96 C80 104 40 104 32 96 C24 86 28 72 36 60 C38 48 44 34 60 34Z",
      eye: [60, 58, 11], top: [60, 36], tail: [88, 86], feet: [[44, 101], [76, 101]], belly: [60, 86, 21, 11], mouth: [60, 70], c: [60, 72, 34] },
    tall: { d: "M60 22 C80 22 88 44 88 64 C88 88 78 104 60 104 C42 104 32 88 32 64 C32 44 40 22 60 22Z",
      eye: [60, 50, 11], top: [60, 24], tail: [86, 84], feet: [[48, 103], [72, 103]], belly: [60, 80, 15, 17], mouth: [60, 63], c: [60, 64, 32] },
    long: { d: "M28 62 C28 44 44 38 58 40 C70 41 80 46 90 50 C102 56 104 74 96 84 C88 92 66 94 50 92 C34 90 28 78 28 62Z",
      eye: [45, 58, 8], top: [46, 41], tail: [99, 66], feet: [[40, 92], [56, 94], [78, 94], [92, 88]], belly: [64, 82, 22, 8], mouth: [44, 70], c: [64, 66, 36] },
    drop: { d: "M60 18 C66 34 90 52 90 74 C90 92 76 104 60 104 C44 104 30 92 30 74 C30 52 54 34 60 18Z",
      eye: [60, 70, 12], top: [60, 24], tail: [88, 88], feet: [[48, 103], [72, 103]], belly: [60, 89, 17, 10], mouth: [60, 82], c: [60, 74, 30] },
    bug: { d: "M50 38 C64 38 74 48 74 62 C74 77 64 86 50 86 C36 86 26 77 26 62 C26 48 36 38 50 38Z",
      eye: [50, 58, 10], top: [50, 40], tail: [102, 74], feet: [], belly: [80, 78, 13, 9], mouth: [50, 72], c: [62, 66, 34], bug: 1 },
    fish: { d: "M22 64 C30 42 66 34 86 56 L104 42 C108 56 106 72 104 86 L86 72 C66 94 30 88 22 64Z",
      eye: [46, 58, 10], top: [60, 44], tail: [0, 0], feet: [], belly: [52, 74, 20, 7], mouth: [40, 70], c: [62, 64, 36], float: 1 },
    bird: { d: "M60 32 C82 32 94 50 94 70 C94 90 80 101 60 101 C40 101 26 90 26 70 C26 50 38 32 60 32Z",
      eye: [60, 60, 12], top: [60, 34], tail: [92, 86], feet: [], belly: [60, 85, 18, 12], mouth: [60, 71], c: [60, 68, 34], bird: 1 },
    block: { d: "M34 38 Q34 30 42 30 L78 30 Q86 30 86 38 L88 92 Q88 101 79 101 L41 101 Q32 101 32 92Z",
      eye: [60, 58, 12], top: [60, 31], tail: [88, 84], feet: [[46, 102], [74, 102]], belly: [60, 85, 18, 10], mouth: [60, 72], c: [60, 66, 32] },
    mush: { d: "M40 60 L80 60 C83 80 83 96 76 102 L44 102 C37 96 37 80 40 60Z",
      eye: [60, 76, 10], top: [60, 32], tail: [84, 90], feet: [[48, 104], [72, 104]], belly: [60, 94, 12, 6], mouth: [60, 88], c: [60, 70, 34], mush: 1 },
    wisp: { d: "M60 24 C82 24 92 42 92 62 L92 92 L84 86 L76 94 L68 86 L60 94 L52 86 L44 94 L36 86 L28 92 L28 62 C28 42 38 24 60 24Z",
      eye: [60, 54, 12], top: [60, 25], tail: [90, 80], feet: [], belly: [60, 72, 16, 11], mouth: [60, 66], c: [60, 60, 32], float: 1 }
  };

  /* ---------- parts ---------- */
  function flameShape(x, y, h, w, fill, inner) {
    var d = "M" + n(x) + " " + n(y - h) + " C" + n(x + w * 0.7) + " " + n(y - h * 0.55) + " " + n(x + w) + " " + n(y - h * 0.15) + " " +
      n(x + w * 0.55) + " " + n(y + h * 0.18) + " L" + n(x - w * 0.55) + " " + n(y + h * 0.18) + " C" + n(x - w) + " " + n(y - h * 0.15) + " " +
      n(x - w * 0.5) + " " + n(y - h * 0.45) + " " + n(x) + " " + n(y - h) + "Z";
    var out = path(d, fill);
    if (inner) {
      var d2 = "M" + n(x) + " " + n(y - h * 0.55) + " C" + n(x + w * 0.4) + " " + n(y - h * 0.3) + " " + n(x + w * 0.45) + " " + n(y) + " " +
        n(x + w * 0.25) + " " + n(y + h * 0.12) + " L" + n(x - w * 0.25) + " " + n(y + h * 0.12) + " C" + n(x - w * 0.45) + " " + n(y) + " " +
        n(x - w * 0.3) + " " + n(y - h * 0.25) + " " + n(x) + " " + n(y - h * 0.55) + "Z";
      out += '<path d="' + d2 + '" fill="' + inner + '"/>';
    }
    return out;
  }
  function leafShape(x1, y1, x2, y2, fill) {
    var mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    var dx = x2 - x1, dy = y2 - y1;
    var ox = -dy * 0.35, oy = dx * 0.35;
    return path("M" + n(x1) + " " + n(y1) + " Q" + n(mx + ox) + " " + n(my + oy) + " " + n(x2) + " " + n(y2) +
      " Q" + n(mx - ox) + " " + n(my - oy) + " " + n(x1) + " " + n(y1) + "Z", fill) +
      line("M" + n(x1) + " " + n(y1) + " L" + n(mx + dx * 0.2) + " " + n(my + dy * 0.2), shade(fill, -0.35), 1.6);
  }

  function featureBack(f, B, P, an) {
    var tx = B.top[0], ty = B.top[1];
    var out = "";
    if (f === "ears") {
      out += path("M" + (tx - 24) + " " + (ty + 14) + " L" + (tx - 19) + " " + (ty - 16) + " L" + (tx - 5) + " " + (ty + 4) + "Z", P.main);
      out += path("M" + (tx + 24) + " " + (ty + 14) + " L" + (tx + 19) + " " + (ty - 16) + " L" + (tx + 5) + " " + (ty + 4) + "Z", P.main);
      out += '<path d="M' + (tx - 19) + " " + (ty + 8) + " L" + (tx - 17) + " " + (ty - 7) + " L" + (tx - 10) + " " + (ty + 3) + 'Z" fill="' + P.acc + '"/>';
      out += '<path d="M' + (tx + 19) + " " + (ty + 8) + " L" + (tx + 17) + " " + (ty - 7) + " L" + (tx + 10) + " " + (ty + 3) + 'Z" fill="' + P.acc + '"/>';
    } else if (f === "roundears") {
      out += circle(tx - 20, ty + 2, 12, P.main, 1) + circle(tx + 20, ty + 2, 12, P.main, 1);
      out += circle(tx - 20, ty + 3, 6, P.acc) + circle(tx + 20, ty + 3, 6, P.acc);
    } else if (f === "batwings") {
      out += path("M" + (tx - 18) + " " + (ty + 30) + " C" + (tx - 40) + " " + (ty + 10) + " " + (tx - 56) + " " + (ty + 20) + " " + (tx - 58) + " " + (ty + 40) +
        " L" + (tx - 48) + " " + (ty + 36) + " L" + (tx - 44) + " " + (ty + 48) + " L" + (tx - 34) + " " + (ty + 42) + " L" + (tx - 28) + " " + (ty + 54) + "Z", P.acc);
      out += path("M" + (tx + 18) + " " + (ty + 30) + " C" + (tx + 40) + " " + (ty + 10) + " " + (tx + 56) + " " + (ty + 20) + " " + (tx + 58) + " " + (ty + 40) +
        " L" + (tx + 48) + " " + (ty + 36) + " L" + (tx + 44) + " " + (ty + 48) + " L" + (tx + 34) + " " + (ty + 42) + " L" + (tx + 28) + " " + (ty + 54) + "Z", P.acc);
      out += path("M" + (tx - 20) + " " + (ty + 12) + " L" + (tx - 16) + " " + (ty - 14) + " L" + (tx - 4) + " " + (ty + 4) + "Z", P.main);
      out += path("M" + (tx + 20) + " " + (ty + 12) + " L" + (tx + 16) + " " + (ty - 14) + " L" + (tx + 4) + " " + (ty + 4) + "Z", P.main);
    } else if (f === "flame") {
      out += flameShape(tx, ty + 6, 30, 15, P.acc, P.light);
    } else if (f === "frond") {
      out += leafShape(tx, ty + 8, tx - 24, ty - 18, P.acc);
      out += leafShape(tx, ty + 8, tx + 24, ty - 18, P.acc);
      out += leafShape(tx, ty + 8, tx, ty - 26, shade(P.acc, 0.15));
    } else if (f === "crystal") {
      out += path("M" + (tx - 6) + " " + (ty + 8) + " L" + (tx - 12) + " " + (ty - 10) + " L" + (tx - 4) + " " + (ty - 22) + " L" + (tx + 2) + " " + (ty - 8) + "Z", P.acc);
      out += path("M" + (tx + 4) + " " + (ty + 8) + " L" + (tx + 6) + " " + (ty - 14) + " L" + (tx + 14) + " " + (ty - 4) + " L" + (tx + 12) + " " + (ty + 8) + "Z", P.light);
    } else if (f === "horns") {
      out += path("M" + (tx - 12) + " " + (ty + 6) + " C" + (tx - 26) + " " + (ty - 2) + " " + (tx - 28) + " " + (ty - 16) + " " + (tx - 20) + " " + (ty - 24) +
        " C" + (tx - 18) + " " + (ty - 12) + " " + (tx - 10) + " " + (ty - 6) + " " + (tx - 2) + " " + (ty + 2) + "Z", P.acc);
      out += path("M" + (tx + 12) + " " + (ty + 6) + " C" + (tx + 26) + " " + (ty - 2) + " " + (tx + 28) + " " + (ty - 16) + " " + (tx + 20) + " " + (ty - 24) +
        " C" + (tx + 18) + " " + (ty - 12) + " " + (tx + 10) + " " + (ty - 6) + " " + (tx + 2) + " " + (ty + 2) + "Z", P.acc);
    } else if (f === "antlers") {
      var a = shade(P.acc, -0.15);
      out += line("M" + (tx - 8) + " " + (ty + 6) + " L" + (tx - 18) + " " + (ty - 14) + " L" + (tx - 28) + " " + (ty - 20) + " M" + (tx - 18) + " " + (ty - 14) + " L" + (tx - 16) + " " + (ty - 28) + " M" + (tx - 13) + " " + (ty - 4) + " L" + (tx - 24) + " " + (ty - 4), INK, 9);
      out += line("M" + (tx + 8) + " " + (ty + 6) + " L" + (tx + 18) + " " + (ty - 14) + " L" + (tx + 28) + " " + (ty - 20) + " M" + (tx + 18) + " " + (ty - 14) + " L" + (tx + 16) + " " + (ty - 28) + " M" + (tx + 13) + " " + (ty - 4) + " L" + (tx + 24) + " " + (ty - 4), INK, 9);
      out += line("M" + (tx - 8) + " " + (ty + 6) + " L" + (tx - 18) + " " + (ty - 14) + " L" + (tx - 28) + " " + (ty - 20) + " M" + (tx - 18) + " " + (ty - 14) + " L" + (tx - 16) + " " + (ty - 28) + " M" + (tx - 13) + " " + (ty - 4) + " L" + (tx - 24) + " " + (ty - 4), a, 4);
      out += line("M" + (tx + 8) + " " + (ty + 6) + " L" + (tx + 18) + " " + (ty - 14) + " L" + (tx + 28) + " " + (ty - 20) + " M" + (tx + 18) + " " + (ty - 14) + " L" + (tx + 16) + " " + (ty - 28) + " M" + (tx + 13) + " " + (ty - 4) + " L" + (tx + 24) + " " + (ty - 4), a, 4);
    } else if (f === "antenna") {
      out += line("M" + (tx - 6) + " " + (ty + 4) + " Q" + (tx - 12) + " " + (ty - 14) + " " + (tx - 20) + " " + (ty - 20), INK, 3);
      out += line("M" + (tx + 6) + " " + (ty + 4) + " Q" + (tx + 12) + " " + (ty - 14) + " " + (tx + 20) + " " + (ty - 20), INK, 3);
      out += circle(tx - 20, ty - 20, 5, P.acc, 1) + circle(tx + 20, ty - 20, 5, P.acc, 1);
    } else if (f === "bulb") {
      out += line("M" + tx + " " + (ty + 4) + " Q" + (tx + 4) + " " + (ty - 14) + " " + (tx + 16) + " " + (ty - 20), INK, 3);
      out += circle(tx + 18, ty - 22, 12, P.light, 0, ' opacity="0.45"') + circle(tx + 18, ty - 22, 7, P.acc, 1);
      if (an) out += '<circle cx="' + (tx + 18) + '" cy="' + (ty - 22) + '" r="12" fill="' + P.light + '" opacity="0.3"><animate attributeName="r" values="9;14;9" dur="2.2s" repeatCount="indefinite"/></circle>';
    } else if (f === "fin") {
      out += path("M" + (tx - 14) + " " + (ty + 8) + " Q" + (tx - 4) + " " + (ty - 22) + " " + (tx + 14) + " " + (ty - 14) + " Q" + (tx + 8) + " " + (ty) + " " + (tx + 12) + " " + (ty + 10) + "Z", P.acc);
    } else if (f === "crest") {
      out += path("M" + (tx - 4) + " " + (ty + 6) + " L" + (tx - 16) + " " + (ty - 18) + " L" + (tx - 2) + " " + (ty - 4) + "Z", P.acc);
      out += path("M" + (tx) + " " + (ty + 6) + " L" + (tx + 2) + " " + (ty - 24) + " L" + (tx + 8) + " " + (ty - 2) + "Z", P.acc);
      out += path("M" + (tx + 4) + " " + (ty + 6) + " L" + (tx + 18) + " " + (ty - 16) + " L" + (tx + 12) + " " + (ty + 2) + "Z", P.acc);
    } else if (f === "mane") {
      var cx = B.eye[0], cy = B.eye[1] + 2;
      for (var i = 0; i < 9; i++) {
        var ang = Math.PI * (0.95 + i * 0.137);
        out += circle(cx + Math.cos(ang) * 28, cy + Math.sin(ang) * 26 + 2, 11, P.acc, 1);
      }
    } else if (f === "chimney") {
      out += path("M" + (tx + 8) + " " + (ty + 4) + " L" + (tx + 8) + " " + (ty - 14) + " L" + (tx + 20) + " " + (ty - 14) + " L" + (tx + 20) + " " + (ty + 4) + "Z", shade(P.main, -0.2));
      out += circle(tx + 18, ty - 22, 5, "#e8e0d8", 0, ' opacity="0.8"') + circle(tx + 24, ty - 30, 6, "#e8e0d8", 0, ' opacity="0.6"');
      if (an) out += '<circle cx="' + (tx + 28) + '" cy="' + (ty - 36) + '" r="5" fill="#e8e0d8" opacity="0.5"><animate attributeName="cy" values="' + (ty - 30) + ";" + (ty - 46) + '" dur="2.6s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.6;0" dur="2.6s" repeatCount="indefinite"/></circle>';
    } else if (f === "spikes") {
      var c = B.c;
      var pts = "";
      for (var s = 0; s < 22; s++) {
        var ang2 = (s / 22) * Math.PI * 2;
        var rr = s % 2 ? c[2] - 2 : c[2] + 9;
        pts += (s ? " L" : "M") + n(c[0] + Math.cos(ang2) * rr) + " " + n(c[1] + Math.sin(ang2) * rr);
      }
      out += path(pts + "Z", P.acc);
    } else if (f === "wings") {
      out += ellipse(B.c[0] + 4, B.c[1] - 24, 14, 26, P.light, 1, ' opacity="0.85" transform="rotate(-35 ' + (B.c[0] + 4) + " " + (B.c[1] - 24) + ')"');
      out += ellipse(B.c[0] + 22, B.c[1] - 20, 13, 24, P.light, 1, ' opacity="0.85" transform="rotate(30 ' + (B.c[0] + 22) + " " + (B.c[1] - 20) + ')"');
    }
    return out;
  }

  function featureFront(f, B, P, an) {
    var tx = B.top[0], ty = B.top[1];
    var out = "";
    if (f === "sprout") {
      out += line("M" + tx + " " + (ty + 2) + " L" + tx + " " + (ty - 10), INK, 3);
      out += leafShape(tx, ty - 9, tx - 16, ty - 20, P.acc);
      out += leafShape(tx, ty - 9, tx + 16, ty - 22, P.acc);
    } else if (f === "bubbles") {
      out += circle(tx - 10, ty - 6, 6, "#ffffff", 0, ' stroke="' + INK + '" stroke-width="2" opacity="0.9"');
      out += circle(tx + 6, ty - 14, 8, "#ffffff", 0, ' stroke="' + INK + '" stroke-width="2" opacity="0.9"');
      out += circle(tx + 14, ty - 2, 4, "#ffffff", 0, ' stroke="' + INK + '" stroke-width="2" opacity="0.9"');
    } else if (f === "shell") {
      var sx = B.c[0] + 24, sy = B.c[1] + 4;
      out += circle(sx, sy, 15, P.acc, 1);
      out += line("M" + sx + " " + sy + " m-2 0 a3 3 0 1 1 4 3 a7 7 0 1 1 -9 -7 a11 11 0 1 1 12 13", shade(P.acc, -0.4), 2);
    } else if (f === "hood") {
      out += path("M" + (tx - 30) + " " + (ty + 34) + " C" + (tx - 34) + " " + (ty + 4) + " " + (tx - 22) + " " + (ty - 8) + " " + tx + " " + (ty - 8) +
        " C" + (tx + 22) + " " + (ty - 8) + " " + (tx + 34) + " " + (ty + 4) + " " + (tx + 30) + " " + (ty + 34) +
        " C" + (tx + 24) + " " + (ty + 16) + " " + (tx + 12) + " " + (ty + 8) + " " + tx + " " + (ty + 8) +
        " C" + (tx - 12) + " " + (ty + 8) + " " + (tx - 24) + " " + (ty + 16) + " " + (tx - 30) + " " + (ty + 34) + "Z", P.acc);
    } else if (f === "halo") {
      out += ellipse(tx, ty - 12, 18, 6, "none", 0, ' stroke="' + INK + '" stroke-width="7"');
      out += ellipse(tx, ty - 12, 18, 6, "none", 0, ' stroke="#ffe27a" stroke-width="3.5"');
      if (an) out += '<ellipse cx="' + tx + '" cy="' + (ty - 12) + '" rx="18" ry="6" fill="none" stroke="#fff6c0" stroke-width="2" opacity="0.6"><animate attributeName="opacity" values="0.2;0.9;0.2" dur="2.4s" repeatCount="indefinite"/></ellipse>';
    } else if (f === "cap") {
      out += path("M" + (tx - 30) + " " + (ty + 18) + " C" + (tx - 30) + " " + (ty - 6) + " " + (tx + 30) + " " + (ty - 6) + " " + (tx + 30) + " " + (ty + 18) +
        " C" + (tx + 16) + " " + (ty + 24) + " " + (tx - 16) + " " + (ty + 24) + " " + (tx - 30) + " " + (ty + 18) + "Z", P.acc);
      out += line("M" + (tx - 20) + " " + (ty + 4) + " L" + (tx - 8) + " " + (ty + 18) + " M" + (tx - 6) + " " + ty + " L" + (tx + 8) + " " + (ty + 18) +
        " M" + (tx + 8) + " " + ty + " L" + (tx + 20) + " " + (ty + 14), shade(P.acc, 0.3), 2);
      out += line("M" + tx + " " + (ty - 2) + " L" + (tx + 4) + " " + (ty - 10), INK, 4);
    }
    return out;
  }

  function tailPart(t, B, P) {
    var x = B.tail[0], y = B.tail[1];
    if (t === "flame") return flameShape(x + 6, y - 8, 26, 11, P.acc, P.light);
    if (t === "leaf") return leafShape(x - 6, y, x + 20, y - 22, P.acc);
    if (t === "fishtail") return path("M" + (x - 8) + " " + y + " L" + (x + 14) + " " + (y - 16) + " L" + (x + 8) + " " + y + " L" + (x + 14) + " " + (y + 14) + "Z", P.acc);
    if (t === "curl") return line("M" + (x - 8) + " " + y + " C" + (x + 14) + " " + (y + 2) + " " + (x + 18) + " " + (y - 18) + " " + (x + 6) + " " + (y - 20) +
      " C" + (x - 2) + " " + (y - 20) + " " + (x) + " " + (y - 10) + " " + (x + 6) + " " + (y - 12), INK, 9) +
      line("M" + (x - 8) + " " + y + " C" + (x + 14) + " " + (y + 2) + " " + (x + 18) + " " + (y - 18) + " " + (x + 6) + " " + (y - 20) +
      " C" + (x - 2) + " " + (y - 20) + " " + (x) + " " + (y - 10) + " " + (x + 6) + " " + (y - 12), P.main, 4);
    if (t === "fluffy") return circle(x + 4, y - 2, 9, P.light, 1) + circle(x + 12, y - 10, 8, P.light, 1) + circle(x + 14, y + 2, 7, P.light, 1);
    if (t === "wisp") return path("M" + (x - 10) + " " + (y - 6) + " C" + (x + 6) + " " + (y - 4) + " " + (x + 16) + " " + (y + 4) + " " + (x + 22) + " " + (y - 10) +
      " C" + (x + 20) + " " + (y + 8) + " " + (x + 6) + " " + (y + 12) + " " + (x - 8) + " " + (y + 8) + "Z", P.acc);
    return "";
  }

  function eyesPart(e, B, P, an, delay) {
    var ex = B.eye[0], ey = B.eye[1], dx = B.eye[2];
    var out = "";
    var lids = [];
    function blinkLid(x, y, r) { lids.push(ellipse(x, y, r + 1, r + 1, P.main)); }
    if (e === "dot") {
      out += circle(ex - dx, ey, 4.6, INK) + circle(ex + dx, ey, 4.6, INK);
      out += circle(ex - dx + 1.5, ey - 1.6, 1.6, "#fff") + circle(ex + dx + 1.5, ey - 1.6, 1.6, "#fff");
      blinkLid(ex - dx, ey, 5); blinkLid(ex + dx, ey, 5);
    } else if (e === "big") {
      out += circle(ex - dx, ey, 7.5, "#fff", 1) + circle(ex + dx, ey, 7.5, "#fff", 1);
      out += circle(ex - dx + 1, ey + 1, 4.6, INK) + circle(ex + dx + 1, ey + 1, 4.6, INK);
      out += circle(ex - dx + 2.6, ey - 1.2, 1.8, "#fff") + circle(ex + dx + 2.6, ey - 1.2, 1.8, "#fff");
      blinkLid(ex - dx, ey, 8.5); blinkLid(ex + dx, ey, 8.5);
    } else if (e === "sleepy") {
      out += line("M" + (ex - dx - 6) + " " + ey + " Q" + (ex - dx) + " " + (ey + 5) + " " + (ex - dx + 6) + " " + ey, INK, 3);
      out += line("M" + (ex + dx - 6) + " " + ey + " Q" + (ex + dx) + " " + (ey + 5) + " " + (ex + dx + 6) + " " + ey, INK, 3);
    } else if (e === "wide") {
      out += circle(ex - dx, ey, 8.5, "#fff", 1) + circle(ex + dx, ey, 8.5, "#fff", 1);
      out += circle(ex - dx, ey, 3.2, INK) + circle(ex + dx, ey, 3.2, INK);
      out += circle(ex - dx + 1.2, ey - 1.2, 1.1, "#fff") + circle(ex + dx + 1.2, ey - 1.2, 1.1, "#fff");
      blinkLid(ex - dx, ey, 9.5); blinkLid(ex + dx, ey, 9.5);
    } else if (e === "one") {
      out += circle(ex, ey, 11, "#fff", 1) + circle(ex + 1, ey + 1, 6, INK) + circle(ex + 3.4, ey - 2, 2.4, "#fff");
      blinkLid(ex, ey, 12);
    } else if (e === "mask") {
      out += path("M" + (ex - dx - 12) + " " + (ey - 2) + " Q" + ex + " " + (ey - 12) + " " + (ex + dx + 12) + " " + (ey - 2) +
        " Q" + (ex + dx + 10) + " " + (ey + 10) + " " + ex + " " + (ey + 6) + " Q" + (ex - dx - 10) + " " + (ey + 10) + " " + (ex - dx - 12) + " " + (ey - 2) + "Z", shade(P.main, -0.55));
      out += circle(ex - dx, ey, 5.6, "#fff") + circle(ex + dx, ey, 5.6, "#fff");
      out += circle(ex - dx + 0.8, ey + 0.6, 2.8, INK) + circle(ex + dx + 0.8, ey + 0.6, 2.8, INK);
    }
    if (an && lids.length) {
      out += '<g opacity="0">' + lids.join("") +
        '<animate attributeName="opacity" values="0;0;1;0" keyTimes="0;0.93;0.965;1" dur="4.6s" begin="' + delay + 's" repeatCount="indefinite"/></g>';
    }
    return out;
  }

  function mouthPart(m, B, P) {
    var x = B.mouth[0], y = B.mouth[1];
    if (m === "smile") return line("M" + (x - 6) + " " + y + " Q" + x + " " + (y + 6) + " " + (x + 6) + " " + y, INK, 2.8);
    if (m === "fang") return line("M" + (x - 7) + " " + y + " Q" + x + " " + (y + 6) + " " + (x + 7) + " " + y, INK, 2.8) +
      '<path d="M' + (x - 4) + " " + (y + 2) + " L" + (x - 2) + " " + (y + 7) + " L" + (x) + " " + (y + 3) + 'Z" fill="#fff" stroke="' + INK + '" stroke-width="1.4" stroke-linejoin="round"/>';
    if (m === "o") return ellipse(x, y + 1, 3.4, 4, shade(P.main, -0.6));
    if (m === "beak") return path("M" + (x - 7) + " " + (y - 3) + " L" + (x + 7) + " " + (y - 3) + " L" + x + " " + (y + 7) + "Z", "#f2a83a");
    if (m === "flat") return line("M" + (x - 5) + " " + (y + 1) + " L" + (x + 5) + " " + (y + 1), INK, 2.8);
    return "";
  }

  function marksPart(k, B, P) {
    var c = B.c, out = "";
    var dark = shade(P.main, -0.28);
    if (k === "belly") out += ellipse(B.belly[0], B.belly[1], B.belly[2], B.belly[3], P.light);
    else if (k === "spots") {
      out += circle(c[0] - c[2] * 0.55, c[1] + 6, 4.5, P.acc, 0, ' opacity="0.9"');
      out += circle(c[0] + c[2] * 0.6, c[1] + 2, 5.5, P.acc, 0, ' opacity="0.9"');
      out += circle(c[0] + c[2] * 0.35, c[1] + c[2] * 0.6, 3.5, P.acc, 0, ' opacity="0.9"');
    } else if (k === "stripes") {
      var tx = B.top[0], ty = B.top[1];
      out += line("M" + (tx - 9) + " " + (ty + 2) + " Q" + (tx - 7) + " " + (ty + 8) + " " + (tx - 10) + " " + (ty + 12), dark, 3.2);
      out += line("M" + tx + " " + (ty + 1) + " L" + tx + " " + (ty + 11), dark, 3.2);
      out += line("M" + (tx + 9) + " " + (ty + 2) + " Q" + (tx + 7) + " " + (ty + 8) + " " + (tx + 10) + " " + (ty + 12), dark, 3.2);
    } else if (k === "rings") {
      out += line("M" + (B.belly[0] - B.belly[2]) + " " + (B.belly[1] - 2) + " Q" + B.belly[0] + " " + (B.belly[1] + 6) + " " + (B.belly[0] + B.belly[2]) + " " + (B.belly[1] - 2), P.light, 3);
      out += line("M" + (B.belly[0] - B.belly[2] * 0.75) + " " + (B.belly[1] + 6) + " Q" + B.belly[0] + " " + (B.belly[1] + 13) + " " + (B.belly[0] + B.belly[2] * 0.75) + " " + (B.belly[1] + 6), P.light, 3);
    } else if (k === "stars") {
      out += star4(c[0] - c[2] * 0.55, c[1] + 10, 5, P.light);
      out += star4(c[0] + c[2] * 0.55, c[1] + 4, 4, P.light);
      out += star4(c[0] + c[2] * 0.2, c[1] + c[2] * 0.62, 3.4, P.light);
    } else if (k === "spikes") {
      var tx2 = B.top[0], ty2 = B.top[1];
      out += path("M" + (tx2 - 14) + " " + (ty2 + 6) + " L" + (tx2 - 10) + " " + (ty2 - 4) + " L" + (tx2 - 6) + " " + (ty2 + 4) + "Z", P.acc);
      out += path("M" + (tx2 + 14) + " " + (ty2 + 6) + " L" + (tx2 + 10) + " " + (ty2 - 4) + " L" + (tx2 + 6) + " " + (ty2 + 4) + "Z", P.acc);
    }
    return out;
  }

  function feetPart(B, P) {
    var out = "";
    var f = shade(P.main, -0.2);
    if (B.bug) {
      var xs = [36, 52, 70, 86];
      for (var i = 0; i < xs.length; i++) out += line("M" + xs[i] + " " + (i < 2 ? 82 : 86) + " L" + (xs[i] + (i % 2 ? 4 : -4)) + " 102", INK, 3.5);
      return out;
    }
    if (B.bird) {
      out += line("M52 98 L50 106 M50 106 L45 108 M50 106 L54 108", "#d88a2a", 3);
      out += line("M68 98 L70 106 M70 106 L65 108 M70 106 L75 108", "#d88a2a", 3);
      return out;
    }
    for (var j = 0; j < B.feet.length; j++) out += ellipse(B.feet[j][0], B.feet[j][1], 8, 5, f, 1);
    return out;
  }

  function bugBack(B, P) {
    var out = ellipse(80, 72, 25, 20, P.acc, 1);
    out += line("M72 54 Q78 72 72 90 M86 54 Q92 72 86 90", shade(P.acc, -0.3), 2.5);
    return out;
  }

  function birdWings(B, P) {
    return path("M28 66 C14 70 12 86 22 92 C26 84 30 78 34 74Z", P.acc) +
      path("M92 66 C106 70 108 86 98 92 C94 84 90 78 86 74Z", P.acc);
  }

  function mushCap(B, P) {
    return path("M20 60 C20 26 100 26 100 60 C100 68 20 68 20 60Z", P.main) +
      circle(40, 44, 5, P.light, 0, ' opacity="0.9"') + circle(62, 36, 6, P.light, 0, ' opacity="0.9"') + circle(82, 48, 4.5, P.light, 0, ' opacity="0.9"');
  }

  function palette(dna, opts) {
    var c = dna.c || ["#888888", "#cccccc", "#eeeeee"];
    var P = { main: c[0], acc: c[1], light: c[2] };
    if (opts && opts.shimmer) {
      P = { main: shimmerColor(c[0]), acc: shimmerColor(c[1]), light: shade(shimmerColor(c[2]), 0.3) };
    }
    if (opts && opts.sil) P = { main: "#2a3568", acc: "#1c2448", light: "#3a4a88" };
    return P;
  }

  var counter = 0;
  function draw(dna, typ, opts) {
    opts = opts || {};
    var B = BODIES[dna.b] || BODIES.round;
    var P = palette(dna, opts);
    var an = !opts.still && !opts.sil;
    var delay = ((counter++ % 7) * 0.6).toFixed(1);
    var T = W.TYPES && W.TYPES[typ] ? W.TYPES[typ] : { color: "#e8b84a", soft: "#fff0c0" };
    var out = '<svg class="wh-svg' + (opts.bloom ? " is-bloom" : "") + (opts.shimmer ? " is-shimmer" : "") +
      '" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">';
    out += ellipse(60, 108, B.float ? 22 : 30, 4.5, "#000", 0, ' opacity="0.28"');
    if (opts.bloom && !opts.sil) {
      out += circle(60, 64, 50, T.color, 0, ' opacity="0.22"');
      var petals = "";
      for (var i = 0; i < 10; i++) {
        var a = i * 36;
        petals += '<ellipse cx="60" cy="16" rx="8" ry="15" fill="' + T.soft + '" stroke="' + INK + '" stroke-width="2" opacity="0.9" transform="rotate(' + a + ' 60 64)"/>';
      }
      out += '<g>' + petals + (an ? '<animateTransform attributeName="transform" type="rotate" from="0 60 64" to="360 60 64" dur="30s" repeatCount="indefinite"/>' : "") + "</g>";
    }
    if (opts.keeper && !opts.sil) {
      out += path("M22 104 C18 70 30 44 60 40 C90 44 102 70 98 104Z", shade(T.color, -0.45));
      out += line("M30 100 C30 76 40 56 60 52 C80 56 90 76 90 100", shade(T.color, -0.2), 3);
    }
    if (dna.au && !opts.sil) {
      /* Wanderer aura: a slow dashed ring with three orbiting motes. */
      var ring = '<circle cx="60" cy="64" r="50" fill="none" stroke="' + T.color + '" stroke-width="3" stroke-dasharray="6 9" opacity="0.8"/>';
      ring += circle(60, 14, 4.5, T.soft, 1) + circle(103, 89, 3.5, T.soft, 1) + circle(17, 89, 3.5, T.soft, 1);
      out += circle(60, 64, 46, T.soft, 0, ' opacity="0.18"');
      out += '<g>' + ring + (an ? '<animateTransform attributeName="transform" type="rotate" from="0 60 64" to="360 60 64" dur="14s" repeatCount="indefinite"/>' : "") + "</g>";
    }
    var bodyG = "";
    if (B.bug) bodyG += bugBack(B, P);
    if (B.mush) bodyG += "";
    bodyG += tailPart(dna.t, B, P);
    if (dna.w && dna.f !== "wings") bodyG += featureBack("wings", B, P, an);
    bodyG += featureBack(dna.f, B, P, an);
    if (B.bird) bodyG += birdWings(B, P);
    bodyG += feetPart(B, P);
    bodyG += path(B.d, B.mush ? P.light : P.main);
    if (!opts.sil) {
      /* v4: soft form shading clipped to the body so creatures read as round, not flat. */
      var cid = "whb-" + (dna.b || "round");
      bodyG += '<clipPath id="' + cid + '"><path d="' + B.d + '"/></clipPath><g clip-path="url(#' + cid + ')">' +
        ellipse(B.c[0] + B.c[2] * 0.5, B.c[1] + B.c[2] * 0.65, B.c[2] * 1.05, B.c[2] * 0.75, shade(B.mush ? P.light : P.main, -0.4), 0, ' opacity="0.3"') +
        ellipse(B.c[0] - B.c[2] * 0.2, B.c[1] - B.c[2] * 0.9, B.c[2] * 0.9, B.c[2] * 0.35, "#ffffff", 0, ' opacity="0.12"') + "</g>" +
        '<path d="' + B.d + '" fill="none" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>';
    }
    if (B.mush) bodyG += mushCap(B, P);
    if (!opts.sil) {
      bodyG += ellipse(B.c[0] - B.c[2] * 0.42, B.c[1] - B.c[2] * 0.5, B.c[2] * 0.22, B.c[2] * 0.13, "#ffffff", 0, ' opacity="0.35" transform="rotate(-30 ' + n(B.c[0] - B.c[2] * 0.42) + " " + n(B.c[1] - B.c[2] * 0.5) + ')"');
      bodyG += marksPart(dna.k, B, P);
      bodyG += featureFront(dna.f, B, P, an);
      if (dna.ch) {
        bodyG += ellipse(B.eye[0] - B.eye[2] - 6, B.eye[1] + 9, 5, 3, "#ff8a9a", 0, ' opacity="0.6"');
        bodyG += ellipse(B.eye[0] + B.eye[2] + 6, B.eye[1] + 9, 5, 3, "#ff8a9a", 0, ' opacity="0.6"');
      }
      bodyG += eyesPart(dna.e, B, P, an, delay);
      bodyG += mouthPart(dna.m, B, P);
    } else {
      bodyG += featureFront(dna.f, B, P, false);
      bodyG += '<text x="60" y="76" text-anchor="middle" font-size="30" font-weight="700" fill="#4a5640" font-family="sans-serif">?</text>';
    }
    if (opts.keeper && !opts.sil && !opts.fin) {
      /* v4: each keeper wears its own prop instead of a shared crown. */
      var px = B.top[0], py = B.top[1];
      if (typ === "ember") {
        bodyG += path("M" + (px - 12) + " " + (py - 2) + " C" + (px - 16) + " " + (py - 16) + " " + (px - 6) + " " + (py - 20) + " " + (px - 4) + " " + (py - 30) +
          " C" + (px + 2) + " " + (py - 22) + " " + (px + 14) + " " + (py - 20) + " " + (px + 12) + " " + (py - 2) + "Z", "#f08a3a") +
          path("M" + (px - 5) + " " + (py - 3) + " C" + (px - 6) + " " + (py - 10) + " " + (px - 1) + " " + (py - 14) + " " + px + " " + (py - 18) + " C" + (px + 3) + " " + (py - 12) + " " + (px + 6) + " " + (py - 9) + " " + (px + 5) + " " + (py - 3) + "Z", "#ffe27a");
      } else if (typ === "brine") {
        bodyG += path("M" + (px - 18) + " " + (py - 2) + " C" + (px - 16) + " " + (py - 26) + " " + (px + 16) + " " + (py - 26) + " " + (px + 18) + " " + (py - 2) + "Z", "#bfe2ff") +
          line("M" + px + " " + (py - 2) + " L" + px + " " + (py - 20) + " M" + (px - 9) + " " + (py - 3) + " L" + (px - 6) + " " + (py - 17) + " M" + (px + 9) + " " + (py - 3) + " L" + (px + 6) + " " + (py - 17), INK, 2);
      } else if (typ === "bramble") {
        bodyG += path("M" + (px - 4) + " " + (py - 2) + " C" + (px - 22) + " " + (py - 6) + " " + (px - 22) + " " + (py - 22) + " " + (px - 8) + " " + (py - 24) + " C" + (px - 6) + " " + (py - 14) + " " + (px - 4) + " " + (py - 8) + " " + (px - 4) + " " + (py - 2) + "Z", "#6ac85a") +
          path("M" + (px + 4) + " " + (py - 2) + " C" + (px + 22) + " " + (py - 6) + " " + (px + 22) + " " + (py - 22) + " " + (px + 8) + " " + (py - 24) + " C" + (px + 6) + " " + (py - 14) + " " + (px + 4) + " " + (py - 8) + " " + (px + 4) + " " + (py - 2) + "Z", "#4a9a3a") +
          circle(px, py - 6, 4, "#ff7a8a", 1);
      } else if (typ === "gloam") {
        bodyG += path("M" + (px - 18) + " " + (py) + " L" + px + " " + (py - 30) + " L" + (px + 18) + " " + py + "Z", "#3a2a5a") +
          path("M" + (px + 2) + " " + (py - 22) + " C" + (px - 6) + " " + (py - 20) + " " + (px - 6) + " " + (py - 8) + " " + (px + 2) + " " + (py - 6) + " C" + (px - 2) + " " + (py - 10) + " " + (px - 2) + " " + (py - 18) + " " + (px + 2) + " " + (py - 22) + "Z", "#ffe27a");
      } else {
        bodyG += ellipse(px, py - 16, 18, 6, "none", 0, ' stroke="#ffe27a" stroke-width="4"') + star4(px, py - 16, 6, "#fff3a0", ' stroke="' + INK + '" stroke-width="1.5"');
      }
    }
    if (opts.keeper && !opts.sil && opts.fin) {
      var tx = B.top[0], ty = B.top[1];
      bodyG += path("M" + (tx - 16) + " " + (ty - 6) + " L" + (tx - 18) + " " + (ty - 24) + " L" + (tx - 8) + " " + (ty - 14) + " L" + tx + " " + (ty - 28) +
        " L" + (tx + 8) + " " + (ty - 14) + " L" + (tx + 18) + " " + (ty - 24) + " L" + (tx + 16) + " " + (ty - 6) + "Z", "#f2c14a");
      bodyG += circle(tx, ty - 12, 2.6, T.color);
    }
    if (opts.bloom && !opts.sil) {
      bodyG += '<g transform="translate(92 14)">' + circle(8, 8, 10, T.color, 1) + typeGlyph(typ, 8, 8, 6.5, T.ink || INK) + "</g>";
    }
    out += '<g class="wh-body">' + bodyG + "</g>";
    if (opts.shimmer && !opts.sil) {
      var spots = [[18, 26, 6], [100, 40, 5], [24, 88, 4.5], [98, 92, 6]];
      for (var s = 0; s < spots.length; s++) {
        out += star4(spots[s][0], spots[s][1], spots[s][2], "#fff3a0", ' stroke="' + INK + '" stroke-width="1"' +
          (an ? "" : ""));
        if (an) out += '<g opacity="0">' + star4(spots[s][0], spots[s][1], spots[s][2] + 2, "#ffffff") +
          '<animate attributeName="opacity" values="0;1;0" dur="1.8s" begin="' + (s * 0.45) + 's" repeatCount="indefinite"/></g>';
      }
    }
    out += "</svg>";
    return out;
  }

  function typeGlyph(typ, x, y, r, color) {
    var s = r / 10;
    function T(px, py) { return n(x + px * s) + " " + n(y + py * s); }
    if (typ === "ember") return '<path d="M' + T(0, -10) + " C" + T(7, -4) + " " + T(9, 2) + " " + T(5, 8) + " L" + T(-5, 8) + " C" + T(-9, 2) + " " + T(-6, -3) + " " + T(0, -10) + 'Z" fill="' + color + '"/>';
    if (typ === "brine") return '<path d="M' + T(0, -10) + " C" + T(4, -3) + " " + T(8, 1) + " " + T(8, 4) + " C" + T(8, 9) + " " + T(4, 10) + " " + T(0, 10) + " C" + T(-4, 10) + " " + T(-8, 9) + " " + T(-8, 4) + " C" + T(-8, 1) + " " + T(-4, -3) + " " + T(0, -10) + 'Z" fill="' + color + '"/>';
    if (typ === "bramble") return '<path d="M' + T(-8, 9) + " C" + T(-9, -2) + " " + T(-2, -9) + " " + T(9, -9) + " C" + T(9, 2) + " " + T(2, 9) + " " + T(-8, 9) + 'Z" fill="' + color + '"/>';
    if (typ === "glimmer") return star4(x, y, r, color);
    if (typ === "gloam") return '<path d="M' + T(3, -9) + " A" + n(9.5 * s) + " " + n(9.5 * s) + " 0 1 0 " + T(9, 4) + " A" + n(7 * s) + " " + n(7 * s) + " 0 1 1 " + T(3, -9) + 'Z" fill="' + color + '"/>';
    return circle(x, y, r * 0.6, color);
  }

  function art(id, opts) {
    var c = W.creature ? W.creature(id) : null;
    if (!c) return draw({ b: "round", e: "dot", m: "o", c: ["#6a6a6a", "#9a9a9a", "#cacaca"] }, "", opts);
    return draw(c.dna, c.typ, opts);
  }

  function keeperArt(nHall, typ, opts) {
    var h = W.hallInfo ? W.hallInfo(nHall) : null;
    if (!h) return "";
    var dna = h.dna;
    var t = typ || h.typ;
    if (h.final && typ && W.TYPES[typ]) {
      var T = W.TYPES[typ];
      dna = { b: dna.b, f: dna.f, t: dna.t, e: dna.e, m: dna.m, k: dna.k, c: [shade(T.color, -0.1), "#ffd25a", T.soft] };
    }
    var o = { keeper: 1, still: opts && opts.still, fin: !!h.final };
    return draw(dna, t, o);
  }

  function typeIcon(typ) {
    var T = W.TYPES && W.TYPES[typ];
    if (!T) return "";
    return '<svg class="wh-typ" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + circle(12, 12, 11, T.color, 0) +
      typeGlyph(typ, 12, 12.5, 7, T.ink) + "</svg>";
  }

  function nodeIcon(kind) {
    var o = '<svg class="wh-node-ico" viewBox="0 0 64 64" aria-hidden="true" focusable="false">';
    if (kind === "patch") {
      o += path("M6 54 C10 40 14 34 18 30 C18 40 20 46 22 54Z", "#5aa04a") + path("M18 54 C22 34 28 26 34 20 C32 34 34 44 36 54Z", "#6ac85a") +
        path("M32 54 C38 38 44 30 52 26 C48 38 48 46 50 54Z", "#4a9a3a") + path("M44 54 C48 46 54 42 60 40 C58 46 58 50 58 54Z", "#5aa04a");
      o += circle(30, 44, 3, "#fff", 0) + circle(38, 44, 3, "#fff", 0) + circle(30.6, 44.4, 1.6, INK) + circle(38.6, 44.4, 1.6, INK);
    } else if (kind === "grove") {
      o += path("M28 56 L28 40 L36 40 L36 56Z", "#8a5a3a") + circle(32, 26, 18, "#4a9a3a", 1) + circle(22, 32, 10, "#5aa04a", 1) + circle(42, 32, 10, "#5aa04a", 1);
      o += '<path d="M32 34 C26 28 22 24 26 20 C29 17 32 20 32 22 C32 20 35 17 38 20 C42 24 38 28 32 34Z" fill="#ff7a8a" stroke="' + INK + '" stroke-width="2"/>';
    } else if (kind === "trader") {
      o += path("M14 26 L50 26 L54 56 L10 56Z", "#b07a3a") + line("M24 26 C24 14 40 14 40 26", INK, 4);
      o += circle(32, 42, 9, "#f2c14a", 1) + '<text x="32" y="47" text-anchor="middle" font-size="13" font-weight="800" fill="' + INK + '" font-family="sans-serif">c</text>';
    } else if (kind === "event") {
      o += path("M22 18 L42 18 L46 50 L18 50Z", "#3a2a4a") + path("M20 14 L44 14 L44 20 L20 20Z", "#8a6a3a") + path("M18 50 L46 50 L46 56 L18 56Z", "#8a6a3a");
      o += circle(32, 34, 10, "#ffe27a", 0, ' opacity="0.9"');
      o += '<text x="32" y="40" text-anchor="middle" font-size="17" font-weight="800" fill="' + INK + '" font-family="sans-serif">?</text>';
    } else if (kind === "hall") {
      o += path("M8 58 L8 26 C8 10 56 10 56 26 L56 58Z", "#6a5a4a") + path("M20 58 L20 34 C20 22 44 22 44 34 L44 58Z", "#1a140e");
      o += path("M26 8 L32 2 L38 8 L36 14 L28 14Z", "#f2c14a");
    } else if (kind === "sight") {
      o += path("M4 32 C14 16 50 16 60 32 C50 48 14 48 4 32Z", "#f4efe2") + circle(32, 32, 11, "#5ab4f0", 1) + circle(32, 32, 5, INK, 0);
      o += circle(35, 29, 2, "#fff", 0) + star4(54, 10, 6, "#fff3a0") + star4(10, 52, 4.5, "#fff3a0");
    } else if (kind === "camp") {
      o += line("M12 46 L52 56", "#6a4028", 6) + line("M12 56 L52 46", "#8a5a3a", 6);
      o += path("M32 8 C42 22 46 30 44 40 C42 48 22 48 20 40 C18 30 24 24 32 8Z", "#f08a3a") + path("M32 22 C38 30 38 36 36 40 C34 44 30 44 28 40 C26 36 28 30 32 22Z", "#ffe27a");
      o += star4(10, 16, 4, "#fff3a0") + star4(54, 14, 5, "#fff3a0");
    } else if (kind === "start") {
      o += path("M14 56 L32 10 L50 56Z", "#6a8a5a") + path("M26 26 L32 10 L38 26 L34 24 L32 28 L30 24Z", "#f4efe2");
    } else if (kind === "hunt") {
      o += path("M8 40 C16 18 48 18 56 40 C48 52 16 52 8 40Z", "#f4efe2") + circle(32, 38, 10, "#5ab4f0", 1) + circle(32, 38, 4, INK, 0);
      o += star4(50, 14, 6, "#ffe18a") + star4(14, 16, 4, "#ffe18a");
    } else if (kind === "relic") {
      o += path("M32 8 L52 24 L44 56 L20 56 L12 24Z", "#c8a050") + path("M32 16 L44 26 L38 48 L26 48 L20 26Z", "#ffe18a");
      o += circle(32, 32, 5, "#fff6c8", 1);
    } else if (kind === "ambush") {
      o += path("M10 50 L22 18 L32 34 L42 14 L54 50Z", "#6a3030") + path("M18 50 L32 28 L46 50Z", "#c45a2a");
      o += circle(24, 40, 2.4, "#ffe18a", 0) + circle(40, 40, 2.4, "#ffe18a", 0);
    }
    return o + "</svg>";
  }

  W.art = art;
  W.keeperArt = keeperArt;
  W.typeIcon = typeIcon;
  W.nodeIcon = nodeIcon;
  W.shade = shade;
})(this);
