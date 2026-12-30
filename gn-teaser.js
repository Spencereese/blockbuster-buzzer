/* Game menu kit: UI icons, a looping animated teaser for each game, and the
   three-picture "how to play" strip. Shared by the phone home (hub.js), the
   phone game menu (menu.js) and the TV picker (tv-picker.js), so ES5 only
   (Chromium 65), no grid or clamp.

   The art follows the TV picker art (picker-art/, source tools/picker-art/art.html):
   the same 1600 x 900 scenes with the same gradients, rays, glows, cards and
   gold, drawn as SVG, split into layers so only transform and opacity move
   (gn-teaser.css). Lettering is outlines from gn-glyphs.js, so no fonts load.

   GnTeaser.html(id, ctx)  the scene as markup (a .gt box that fills its parent).
                           ctx: "tv" (whole scene, default), "card" (wide strip),
                           "stage" (phone menu header)
   GnTeaser.icon(name)     a 24x24 UI icon (currentColor)
   GnTeaser.steps(id)      [{ pic, label }, x3]: pic is a 96x96 drawn sticker
   GnTeaser.meta(id)       { href, accent, ink, base }
   GnTeaser.watch(box)     pause scenes that are off screen */
(function (root) {
  "use strict";

  /* ---------- UI icons (24x24, currentColor): chunky and round ---------- */
  var S = ' fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
  var ICONS = {
    play: '<path d="M7.6 4.6v14.8a1.2 1.2 0 0 0 1.8 1l11.3-7.4a1.2 1.2 0 0 0 0-2L9.4 3.6a1.2 1.2 0 0 0-1.8 1z"/>',
    people: '<circle cx="9" cy="8" r="3.6"/><path d="M2.4 20c0-4 3-6.6 6.6-6.6s6.6 2.6 6.6 6.6z"/><circle cx="17.4" cy="9" r="2.8"/><path d="M16.8 13.6c3.2.1 5.2 2.2 5.2 5.6h-4.2c0-2.2-.4-4-1-5.6z"/>',
    clock: '<circle cx="12" cy="12" r="8.8"' + S + '/><path d="M12 6.8v5.4l3.4 2.2"' + S + '/>',
    help: '<mask id="gi-hm" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><path d="M9 9.6a3 3 0 1 1 4.6 2.5c-1 .6-1.6 1.2-1.6 2.3" fill="none" stroke="#000" stroke-width="2.8" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.6" fill="#000"/></mask><circle cx="12" cy="12" r="10" mask="url(#gi-hm)"/>',
    back: '<path d="M14.6 5 7.6 12l7 7"' + S.replace('3"', '3.4"') + '/>',
    heart: '<path d="M12 21s-8.6-5-8.6-11.3A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 8.6 2.7C20.6 16 12 21 12 21z"/>',
    heartline: '<path d="M12 21s-8.6-5-8.6-11.3A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 8.6 2.7C20.6 16 12 21 12 21z"' + S + '/>',
    sound: '<path d="M3.5 9.4h3.8L12.6 4.6v14.8l-5.3-4.8H3.5z"/><path d="M16 8.8a4.6 4.6 0 0 1 0 6.4M18.6 6a8.4 8.4 0 0 1 0 12"' + S + '/>',
    mute: '<path d="M3.5 9.4h3.8L12.6 4.6v14.8l-5.3-4.8H3.5z"/><path d="M16 9.4l5 5.2M21 9.4l-5 5.2"' + S + '/>'
  };
  function icon(name, cls) {
    return '<svg class="gi gi-' + name + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">' + (ICONS[name] || "") + "</svg>";
  }

  /* ---------- lettering from outlines ---------- */
  var GL = root.GnGlyphs || {};
  /* Text as paths. font: titan, russo, bungee, archivo, anton. o: x, y (baseline),
     a ("m" middle, "e" end), stroke, sw, rot. Returns an svg <g>. */
  function txt(font, str, size, fill, o) {
    o = o || {};
    var f = GL[font] || {}, k = size / 1000, w = 0, d = "", i, g;
    for (i = 0; i < str.length; i++) {
      g = f[str.charAt(i)];
      if (!g) { w += 300; continue; }
      d += '<path transform="translate(' + w + ' 0)" d="' + g[1] + '"/>';
      w += g[0];
    }
    var x = (o.x || 0) - (o.a === "m" ? w * k / 2 : o.a === "e" ? w * k : 0);
    var st = o.stroke ? ' stroke="' + o.stroke + '" stroke-width="' + ((o.sw || 4) / k) + '" stroke-linejoin="round" paint-order="stroke"' : "";
    return '<g transform="' + (o.rot ? "rotate(" + o.rot + " " + (o.x || 0) + " " + (o.y || 0) + ") " : "") + "translate(" + x + " " + (o.y || 0) + ") scale(" + k + ')" fill="' + fill + '"' + st + (o.op ? ' opacity="' + o.op + '"' : "") + ">" + d + "</g>";
  }

  /* ---------- scene plumbing ---------- */
  var cur = "";
  function u(n) { return "gt-" + cur + "-" + n; }
  function rad(n, stops, a) { var s = "", i; for (i = 0; i < stops.length; i++) s += '<stop offset="' + stops[i][0] + '" stop-color="' + stops[i][1] + '"' + (stops[i][2] != null ? ' stop-opacity="' + stops[i][2] + '"' : "") + "/>"; return '<radialGradient id="' + u(n) + '" ' + (a || "") + ">" + s + "</radialGradient>"; }
  function lin(n, stops, a) { var s = "", i; for (i = 0; i < stops.length; i++) s += '<stop offset="' + stops[i][0] + '" stop-color="' + stops[i][1] + '"' + (stops[i][2] != null ? ' stop-opacity="' + stops[i][2] + '"' : "") + "/>"; return '<linearGradient id="' + u(n) + '" ' + (a || 'x1="0" y1="0" x2="0" y2="1"') + ">" + s + "</linearGradient>"; }
  function f(n) { return "url(#" + u(n) + ")"; }
  /* A layer: x, y, w, h in scene units (1600 x 900); body is drawn in its own w x h box. */
  function lay(cls, x, y, w, h, body, style, defs) {
    return '<div class="gt-l ' + cls + '" style="left:' + (x / 16) + "%;top:" + (y / 9) + "%;width:" + (w / 16) + "%;height:" + (h / 9) + "%;" + (style || "") + '"><svg viewBox="0 0 ' + w + " " + h + '" aria-hidden="true" focusable="false">' + (defs ? "<defs>" + defs + "</defs>" : "") + body + "</svg></div>";
  }
  function d0(ms) { return "animation-delay:" + ms + "ms;"; }
  function rays(cx, cy, n, col) {
    var s = "", i, a0, a1;
    for (i = 0; i < n; i += 2) {
      a0 = i / n * Math.PI * 2; a1 = (i + 1) / n * Math.PI * 2;
      s += '<path d="M' + cx + " " + cy + "L" + (cx + Math.cos(a0) * 2000).toFixed(0) + " " + (cy + Math.sin(a0) * 2000).toFixed(0) + "L" + (cx + Math.cos(a1) * 2000).toFixed(0) + " " + (cy + Math.sin(a1) * 2000).toFixed(0) + 'Z" fill="' + col + '"/>';
    }
    return s;
  }
  function glow(n, cx, cy, r, col, op) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + f(n) + '"/>'; }
  var VIG = function () { return rad("vig", [[0.6, "#000", 0], [1, "#000", 0.55]], 'cx="50%" cy="45%" r="75%"'); };
  function vig() { return '<rect width="1600" height="900" fill="' + f("vig") + '"/>'; }
  function spark(x, y, s, col, ms) {
    return lay("gt-twinkle", x - s, y - s, s * 2, s * 2, '<path d="M' + s + " 0L" + (s * 1.25) + " " + (s * 0.75) + " " + (s * 2) + " " + s + " " + (s * 1.25) + " " + (s * 1.25) + " " + s + " " + (s * 2) + " " + (s * 0.75) + " " + (s * 1.25) + " 0 " + s + " " + (s * 0.75) + " " + (s * 0.75) + 'Z" fill="' + col + '"/>', d0(ms));
  }

  /* Shared drawn pieces for Doodle Relay (also used in tools/picker-art/art.html). */
  function drPaper(x, y, w, h, rot, body) {
    return '<g transform="translate(' + x + " " + y + ") rotate(" + rot + ')">' +
      '<rect x="' + (-w / 2 + 8) + '" y="' + (-h / 2 + 12) + '" width="' + w + '" height="' + h + '" rx="18" fill="#000" opacity=".3"/>' +
      '<rect x="' + (-w / 2) + '" y="' + (-h / 2) + '" width="' + w + '" height="' + h + '" rx="18" fill="#fff8ec" stroke="#e7d6b8" stroke-width="4"/>' +
      '<rect x="' + (-w / 2 + 14) + '" y="' + (-h / 2 - 14) + '" width="90" height="30" rx="6" fill="#ffd23f" opacity=".9" transform="rotate(-4)"/>' + body + "</g>";
  }
  function drLines(cx, cy, w, col) {
    return '<path d="M' + (cx - w / 2) + " " + cy + "h" + w + "M" + (cx - w / 2) + " " + (cy + 34) + "h" + (w * 0.62) + '" stroke="' + col + '" stroke-width="16" stroke-linecap="round"/>';
  }
  function drCat(cx, cy, s) {
    return '<g transform="translate(' + cx + " " + cy + ") scale(" + s + ')" fill="none" stroke="#7c4dcc" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M-78 -20C-84 -80 -40 -104 0 -104C40 -104 84 -80 78 -20C74 40 44 74 0 74C-44 74 -74 40 -78 -20Z"/>' +
      '<path d="M-72 -66L-84 -140L-28 -100M72 -66L84 -140L28 -100"/>' +
      '<circle cx="-30" cy="-26" r="7" fill="#7c4dcc"/><circle cx="30" cy="-26" r="7" fill="#7c4dcc"/>' +
      '<path d="M-12 8L0 18L12 8M0 18v12M0 30c-8 12 -22 10 -28 2M0 30c8 12 22 10 28 2"/>' +
      '<path d="M-70 6l-56 -14M-70 26l-58 10M70 6l56 -14M70 26l58 10"/></g>';
  }
  function drPencil(x, y, rot, s) {
    return '<g transform="translate(' + x + " " + y + ") rotate(" + rot + ") scale(" + s + ')">' +
      '<rect x="-26" y="-190" width="52" height="40" rx="10" fill="#f28ca6"/>' +
      '<rect x="-28" y="-152" width="56" height="20" fill="#c9ced8"/>' +
      '<rect x="-26" y="-132" width="52" height="210" fill="#ffd23f"/><rect x="-8" y="-132" width="10" height="210" fill="#f2b71a"/>' +
      '<path d="M-26 78h52L0 140z" fill="#f3d2a0"/><path d="M-9 116L0 140l9-24z" fill="#2a2233"/></g>';
  }
  function drArrow(d) {
    return '<path d="' + d + '" fill="none" stroke="#ffd23f" stroke-width="12" stroke-linecap="round" stroke-dasharray="2 26"/>';
  }

  var STAGE_BASE = { survey: "#071433", blitz: "#0d111a", trivia: "#14062e", roadtrip: "#0c1220", wheel: "#1a0626", close: "#062b35", blockbuster: "#040922", take5tv: "#f08a00", vault: "#0d0f14", words: "#0f1e4a", halls: "#0a1c11", dungeons: "#140c1c", ringout: "#12080c", charades: "#3a0d2e", doodle: "#1d0f33", punchline: "#16080e", priorities: "#0c1a1c", mole: "#0d111a", wtj: "#070e2a", ridgefire: "#070d22", dialin: "#12161f", wagers: "#071428" };

  /* ---------- the scenes (1600 x 900, subject on the right like the TV art) ---------- */
  /* ---------- Ridgefire: coastal radar ridge at night (drawn) ---------- */
  function rfStars() {
    var s = "", i, x = 97, y = 31;
    for (i = 0; i < 70; i++) {
      x = (x * 7919 + 104729) % 1600; y = (y * 6151 + 31337) % 470;
      s += '<circle cx="' + x + '" cy="' + y + '" r="' + (i % 5 === 0 ? 2.6 : 1.6) + '" fill="#fff7dc" opacity="' + (0.35 + (i % 4) * 0.16).toFixed(2) + '"/>';
    }
    return s;
  }
  function rfMoon(x, y, r) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + (r * 3) + '" fill="#fff2c4" opacity="0.08"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + (r * 1.8) + '" fill="#fff2c4" opacity="0.12"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fff2c4"/>' +
      '<circle cx="' + (x - r * 0.4) + '" cy="' + (y - r * 0.25) + '" r="' + (r * 0.88) + '" fill="#0b1740"/>';
  }
  function rfSea(y) {
    var s = '<rect x="0" y="' + y + '" width="1600" height="' + (900 - y) + '" fill="#0a1f4d"/>' +
      '<path d="M' + 1120 + ' ' + y + 'L1060 900H1380L1260 ' + y + 'Z" fill="#fff2c4" opacity="0.10"/>';
    var i;
    for (i = 0; i < 9; i++) s += '<path d="M' + (40 + i * 190) + ' ' + (y + 30 + (i % 3) * 36) + 'q22 -10 44 0t44 0" stroke="#3d64a8" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.7"/>';
    return s;
  }
  function rfHeadlands() {
    return '<path d="M0 520L140 440L300 470L470 400L650 450L820 420L1000 470L1180 430L1360 470L1600 410V640H0Z" fill="#132453"/>' +
      '<g transform="translate(250 330)"><path d="M-20 120L-12 0H12L20 120Z" fill="#e8e3d2"/><rect x="-15" y="30" width="30" height="16" fill="#d8453e"/><rect x="-15" y="76" width="30" height="16" fill="#d8453e"/>' +
      '<rect x="-17" y="-16" width="34" height="18" rx="3" fill="#2a1a08"/><rect x="-9" y="-12" width="18" height="10" fill="#ffe7a3"/><path d="M-34 -12L-250 -70V46Z" fill="#ffe7a3" opacity="0.10"/><path d="M34 -12L250 -70V46Z" fill="#ffe7a3" opacity="0.12"/></g>';
  }
  function rfRidge(top) {
    return '<path d="M0 ' + (top + 40) + 'C260 ' + (top - 30) + ' 520 ' + (top + 10) + ' 800 ' + (top - 10) + 'C1080 ' + (top - 30) + ' 1340 ' + (top + 20) + ' 1600 ' + (top - 20) + 'V900H0Z" fill="#2a263d"/>' +
      '<path d="M0 ' + (top + 40) + 'C260 ' + (top - 30) + ' 520 ' + (top + 10) + ' 800 ' + (top - 10) + 'C1080 ' + (top - 30) + ' 1340 ' + (top + 20) + ' 1600 ' + (top - 20) + 'L1600 ' + (top - 4) + 'C1340 ' + (top + 36) + ' 1080 ' + (top - 14) + ' 800 ' + (top + 6) + 'C520 ' + (top + 26) + ' 260 ' + (top - 14) + ' 0 ' + (top + 56) + 'Z" fill="#4f8a5c"/>';
  }
  function rfMast(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')" stroke="#1a2246" fill="#1a2246">' +
      '<path d="M-26 0L-8 -190H8L26 0" stroke-width="7" fill="none"/><path d="M-20 -60H20M-16 -120H16" stroke-width="5"/>' +
      '<path d="M-40 -200A40 34 0 0 1 40 -200Z" fill="#2a3666" stroke="none"/><circle cx="0" cy="-206" r="6" fill="#ff5a5a" stroke="none"/></g>';
  }
  /* Ridge scout, feet at (0,0), faces right. ~60 wide, 120 tall. col = suit. */
  function rfScout(x, y, s, col, dark, aim) {
    var gun = aim === "up" ? '<g transform="rotate(-45 4 -66)">' : '<g>';
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<ellipse cx="0" cy="2" rx="34" ry="7" fill="#000" opacity="0.3"/>' +
      '<path d="M-8 -40L-14 -6" stroke="#2b3147" stroke-width="14" stroke-linecap="round"/><path d="M8 -40L14 -6" stroke="#2b3147" stroke-width="14" stroke-linecap="round"/>' +
      '<rect x="-26" y="-8" width="22" height="9" rx="3" fill="#1a1d2b"/><rect x="4" y="-8" width="22" height="9" rx="3" fill="#1a1d2b"/>' +
      '<rect x="-21" y="-82" width="42" height="44" rx="11" fill="' + col + '"/><rect x="-21" y="-48" width="42" height="8" fill="' + dark + '"/>' +
      '<circle cx="2" cy="-94" r="17" fill="#f1c9a0"/>' +
      '<path d="M-19 -97A19 19 0 0 1 19 -97L21 -93H-21Z" fill="' + dark + '"/>' +
      '<rect x="6" y="-97" width="14" height="5" rx="2" fill="#1b2238"/>' +
      gun + '<path d="M4 -66L26 -66" stroke="#f1c9a0" stroke-width="11" stroke-linecap="round"/>' +
      '<rect x="18" y="-73" width="46" height="12" rx="4" fill="#3a3f52"/><rect x="26" y="-82" width="14" height="10" rx="2" fill="#3a3f52"/><rect x="22" y="-58" width="10" height="14" rx="3" fill="#2b3147"/>' +
      '<rect x="44" y="-71" width="22" height="3" fill="#ffb347"/></g></g>';
  }
  function rfMuzzle(x, y, s, rot) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + (rot || 0) + ') scale(' + s + ')">' +
      '<path d="M0 0L26 -16L20 -4L46 0L20 6L26 18Z" fill="#ffd23f"/><path d="M4 0L20 -8L16 -2L30 0L16 3L20 9Z" fill="#fff6c8"/></g>';
  }
  function rfDrone(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<rect x="-60" y="-30" width="40" height="5" rx="2" fill="#c8dcff" opacity="0.35"/><rect x="20" y="-30" width="40" height="5" rx="2" fill="#c8dcff" opacity="0.35"/>' +
      '<ellipse cx="0" cy="0" rx="40" ry="21" fill="#5a6a8e"/><ellipse cx="0" cy="-6" rx="26" ry="10" fill="#7c8cb0"/>' +
      '<circle cx="-12" cy="2" r="7" fill="#ff5a5a"/><circle cx="-14" cy="0" r="2.5" fill="#ffd1dc"/></g>';
  }
  /* The ridge radar walker boss, feet at (0,0). ~330 wide, 380 tall. */
  function rfBoss(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<ellipse cx="0" cy="4" rx="170" ry="18" fill="#000" opacity="0.35"/>' +
      '<path d="M-60 -110L-90 -16" stroke="#3a4258" stroke-width="30" stroke-linecap="round"/><path d="M60 -110L90 -16" stroke="#3a4258" stroke-width="30" stroke-linecap="round"/>' +
      '<rect x="-130" y="-20" width="80" height="20" rx="6" fill="#232838"/><rect x="50" y="-20" width="80" height="20" rx="6" fill="#232838"/>' +
      '<rect x="-140" y="-250" width="280" height="150" rx="30" fill="#4a5570"/><rect x="-112" y="-222" width="224" height="48" rx="12" fill="#364058"/>' +
      '<g fill="#e8b23a"><path d="M-104 -222h16l-8 48h-16z"/><path d="M-68 -222h16l-8 48h-16z"/><path d="M-32 -222h16l-8 48h-16z"/><path d="M4 -222h16l-8 48h-16z"/><path d="M40 -222h16l-8 48h-16z"/><path d="M76 -222h16l-8 48h-16z"/></g>' +
      '<rect x="-200" y="-160" width="70" height="24" rx="6" fill="#2b3147"/>' +
      '<circle cx="-70" cy="-140" r="11" fill="#ff4d4d"/><circle cx="-74" cy="-144" r="4" fill="#ffc0c0"/>' +
      '<rect x="-14" y="-290" width="28" height="50" rx="6" fill="#364058"/>' +
      '<g transform="translate(0 -300) rotate(-22)">' +
      '<path d="M-92 0A92 76 0 0 1 92 0L0 16Z" fill="#b9c4da"/><path d="M-68 0A68 54 0 0 1 68 0L0 8Z" fill="#7f8ba6"/>' +
      '<path d="M0 -76V-120" stroke="#b9c4da" stroke-width="7"/><circle cx="0" cy="-44" r="18" fill="#78f0ff"/><circle cx="0" cy="-44" r="34" fill="#78f0ff" opacity="0.25"/></g></g>';
  }
  function rfBeam(x1, x2, y) {
    return '<rect x="' + x1 + '" y="' + (y - 7) + '" width="' + (x2 - x1) + '" height="14" rx="7" fill="#ff5a6e" opacity="0.9"/><rect x="' + x1 + '" y="' + (y - 2) + '" width="' + (x2 - x1) + '" height="4" fill="#fff"/>';
  }
  function rfPod(x, y, s, kind) {
    var c = kind === "laser" ? "#6ff0ff" : "#ffb347";
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<path d="M-44 -30A44 40 0 0 1 44 -30Z" fill="#f4ead2"/><path d="M-44 -30L-18 10M0 -34V12M44 -30L18 10" stroke="#c9b58a" stroke-width="3"/>' +
      '<rect x="-20" y="10" width="40" height="30" rx="6" fill="' + c + '" stroke="#2b3147" stroke-width="4"/>' +
      (kind === "laser" ? '<path d="M-10 25H10" stroke="#0b3c49" stroke-width="6" stroke-linecap="round"/>' : '<path d="M-9 31L0 18L9 31M-9 22L0 9L9 22" stroke="#5a2a08" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>') + '</g>';
  }
  function rfBullets(x, y, dx, dy, n, col) {
    var s = "", i;
    for (i = 1; i <= n; i++) s += '<circle cx="' + (x + dx * i) + '" cy="' + (y + dy * i) + '" r="' + (7 - i * 0.8).toFixed(1) + '" fill="' + col + '"/>';
    return s;
  }

  var SCENES = {
    trivia: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(1150, 380, 28, "rgba(255,255,255,0.045)") + '<circle cx="1150" cy="380" r="430" fill="' + f("gl") + '"/>' + vig(),
        "", rad("bg", [[0, "#8d3cf0"], [0.45, "#3d1288"], [1, "#14062e"]], 'cx="72%" cy="40%" r="80%"') + rad("gl", [[0, "#ffc93c", 0.55], [1, "#ffc93c", 0]]) + VIG());
      out += lay("gt-float", 1380, 80, 260, 260, txt("titan", "?", 190, "#ff5fa2", { x: 130, y: 200, a: "m", rot: 18, op: 0.7 }));
      out += lay("gt-float gt-f2", 740, 120, 260, 260, txt("titan", "?", 150, "#3ee0ff", { x: 130, y: 200, a: "m", rot: -20, op: 0.7 }));
      out += lay("gt-float gt-f3", 1320, 660, 220, 220, txt("titan", "?", 130, "#3ee0ff", { x: 110, y: 170, a: "m", rot: 12, op: 0.6 }));
      out += lay("gt-bob", 930, 110, 440, 560,
        txt("titan", "?", 560, "#1a0a3a", { x: 232, y: 524, a: "m", rot: 8, op: 0.45 }) + txt("titan", "?", 560, f("qg"), { x: 220, y: 500, a: "m", rot: 8 }), "",
        lin("qg", [[0, "#fff09a"], [0.5, "#ffc93c"], [1, "#e89a00"]]));
      out += lay("", 1160, 700, 340, 160, '<ellipse cx="170" cy="100" rx="150" ry="42" fill="#2a0b4d"/><rect x="20" y="62" width="300" height="38" fill="#3a1166"/><ellipse cx="170" cy="62" rx="150" ry="42" fill="#4d1a80"/>');
      out += lay("gt-ripple", 1210, 640, 240, 90, '<ellipse cx="120" cy="45" rx="100" ry="26" fill="none" stroke="#ff9a8a" stroke-width="6"/>');
      out += lay("gt-press", 1210, 636, 240, 110, '<ellipse cx="120" cy="64" rx="112" ry="34" fill="#6b0f1c"/><ellipse cx="120" cy="52" rx="112" ry="34" fill="' + f("bt") + '"/><ellipse cx="90" cy="40" rx="40" ry="10" fill="#fff" opacity="0.45"/>', "", rad("bt", [[0, "#ff8a7a"], [0.5, "#e5243b"], [1, "#8f0f20"]], 'cx="40%" cy="30%" r="70%"'));
      return out;
    },

    wheel: function () {
      var cx = 526, cy = 526, R = 470, cols = ["#e8508f", "#f5c518", "#2f7fd8", "#3aa55d", "#ff7a1a", "#7a3a9a", "#e8508f", "#f5c518", "#2f7fd8", "#3aa55d", "#ff7a1a", "#1c1030"];
      var s = "", i, a0, a1, bulbs = "", bulbsB = "";
      for (i = 0; i < 12; i++) {
        a0 = (i / 12) * Math.PI * 2 - 0.2; a1 = ((i + 1) / 12) * Math.PI * 2 - 0.2;
        s += '<path d="M' + cx + " " + cy + "L" + (cx + Math.cos(a0) * R).toFixed(1) + " " + (cy + Math.sin(a0) * R).toFixed(1) + "A" + R + " " + R + " 0 0 1 " + (cx + Math.cos(a1) * R).toFixed(1) + " " + (cy + Math.sin(a1) * R).toFixed(1) + 'Z" fill="' + cols[i] + '" stroke="#1a0826" stroke-width="6"/>';
      }
      for (i = 0; i < 36; i++) { a0 = i / 36 * Math.PI * 2; (i % 2 ? bulbsB : bulbs); var b = '<circle cx="' + (cx + Math.cos(a0) * (R + 26)).toFixed(1) + '" cy="' + (cy + Math.sin(a0) * (R + 26)).toFixed(1) + '" r="10" fill="' + (i % 2 ? "#fff6c8" : "#ffd54a") + '"/>'; if (i % 2) bulbsB += b; else bulbs += b; }
      var X = 1460 - cx, Y = 450 - cy;
      var out = lay("", 0, 0, 1600, 900, '<rect width="1600" height="900" fill="' + f("bg") + '"/><circle cx="1460" cy="450" r="640" fill="' + f("gl") + '"/>' + vig(), "",
        rad("bg", [[0, "#6d1b8a"], [1, "#1a0626"]], 'cx="70%" cy="50%" r="80%"') + rad("gl", [[0, "#ff5fa2", 0.4], [1, "#ff5fa2", 0]]) + VIG());
      out += lay("", X, Y, 1052, 1052, '<circle cx="526" cy="526" r="' + (R + 46) + '" fill="#2a0a3a" stroke="#f5c518" stroke-width="10"/>');
      out += lay("gt-wheelspin", X, Y, 1052, 1052, s + '<circle cx="526" cy="526" r="70" fill="#1a0826" stroke="#f5c518" stroke-width="10"/>');
      out += lay("gt-bulbs", X, Y, 1052, 1052, bulbs);
      out += lay("gt-bulbs gt-bulbs2", X, Y, 1052, 1052, bulbsB);
      out += lay("gt-tick", 800, 405, 170, 90, '<path d="M0 8L160 45L0 82Z" fill="#000" opacity=".35" transform="translate(5 9)"/><path d="M0 8L160 45L0 82Z" fill="#fff" stroke="#f5c518" stroke-width="5" stroke-linejoin="round"/>', "transform-origin:95% 50%;");
      var coin = function (x, y, ms) { return lay("gt-rise", x, y, 130, 130, '<circle cx="65" cy="65" r="56" fill="#b8860b"/><circle cx="65" cy="62" r="54" fill="' + f("cg") + '"/>' + txt("titan", "$", 80, "#8a5a00", { x: 65, y: 92, a: "m" }), d0(ms), lin("cg", [[0, "#fff09a"], [1, "#e8a800"]])); };
      out += coin(560, 600, 0) + coin(700, 640, 1100) + coin(460, 480, 2000);
      return out;
    },

    survey: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(800, 420, 24, "rgba(255,255,255,0.04)") + '<circle cx="800" cy="380" r="420" fill="' + f("gl") + '"/>' + vig(),
        "", rad("bg", [[0, "#1a3f8a"], [0.5, "#0c2a62"], [1, "#071433"]], 'cx="50%" cy="38%" r="80%"') + rad("gl", [[0, "#f0c14a", 0.35], [1, "#f0c14a", 0]]) + VIG());
      out += lay("", 280, 160, 1040, 560, '<rect x="20" y="20" width="1000" height="520" rx="28" fill="#0c1c40" stroke="#f0c14a" stroke-width="10"/>');
      function slot(x, y, n, open) {
        return '<g transform="translate(' + x + " " + y + ')"><rect width="460" height="70" rx="10" fill="' + (open ? "#10244f" : "#c9a24a") + '" stroke="#f3d98a" stroke-width="4"/>' + txt("russo", String(n), 28, open ? "#f0c14a" : "#1a1408", { x: 28, y: 46 }) + (open ? txt("archivo", "ANSWER", 22, "#f7f1d8", { x: 80, y: 46 }) : "") + "</g>";
      }
      out += lay("gt-bob", 340, 220, 920, 420, slot(0, 0, 1, true) + slot(460, 0, 2, false) + slot(0, 90, 3, true) + slot(460, 90, 4, false) + slot(0, 180, 5, false) + slot(460, 180, 6, false));
      out += lay("gt-press", 700, 40, 200, 90, '<rect x="10" y="10" width="180" height="70" rx="16" fill="#1a1408" stroke="#f0c14a" stroke-width="5"/>' + txt("titan", "100", 42, "#ffe08a", { x: 100, y: 62, a: "m" }));
      out += lay("gt-float", 80, 620, 220, 180, '<rect x="20" y="20" width="180" height="140" rx="18" fill="#3a2a08" stroke="#f0c14a" stroke-width="6"/>' + txt("russo", "GOLD", 28, "#ffe08a", { x: 110, y: 100, a: "m" }));
      out += lay("gt-float gt-f2", 1300, 620, 220, 180, '<rect x="20" y="20" width="180" height="140" rx="18" fill="#0c2a62" stroke="#7eb0ff" stroke-width="6"/>' + txt("russo", "BLUE", 28, "#d6e6ff", { x: 110, y: 100, a: "m" }));
      return out;
    },

    close: function () {
      var ticks = "", i;
      for (i = 0; i <= 24; i++) ticks += '<rect x="' + (i * 36) + '" y="' + (i % 4 ? 30 : 10) + '" width="6" height="' + (i % 4 ? 40 : 80) + '" fill="#e6fffb" opacity="0.7"/>';
      function pin(x, cy, r, col, stick, ms) {
        var top = cy - r - 8;
        return lay("gt-drop", x - 60, top, 120, 575 - top + 8,
          '<path d="M60 ' + (r + 8 + 10) + "V" + (575 - top) + '" stroke="#000" stroke-opacity=".28" stroke-width="12" stroke-linecap="round" transform="translate(5 6)"/>' +
          '<path d="M60 ' + (r + 8) + "V" + (575 - top) + '" stroke="' + col + '" stroke-width="12" stroke-linecap="round"/><circle cx="60" cy="' + (r + 8) + '" r="' + r + '" fill="' + col + '"/><circle cx="' + (60 - r * 0.3) + '" cy="' + (r + 8 - r * 0.3) + '" r="' + (r * 0.32) + '" fill="#fff" opacity=".35"/>', d0(ms));
      }
      var out = lay("", 0, 0, 1600, 900, '<rect width="1600" height="900" fill="' + f("bg") + '"/><circle cx="1300" cy="300" r="420" fill="' + f("gl") + '"/>' + vig(), "",
        lin("bg", [[0, "#062b35"], [0.6, "#0b5a62"], [1, "#073640"]], 'x1="0" y1="0" x2="1" y2="1"') + rad("gl", [[0, "#ff9f1c", 0.5], [1, "#ff9f1c", 0]]) + VIG());
      out += lay("gt-pulse", 760, 120, 820, 360, txt("russo", "1,234", 330, "none", { x: 800, y: 300, a: "e", stroke: "#e6fffb", sw: 5, op: 0.2 }));
      out += lay("", 700, 520, 900, 190, '<rect x="0" y="55" width="870" height="12" rx="6" fill="#2ec4b6"/><rect x="630" y="55" width="240" height="12" rx="6" fill="#ef476f"/>' + ticks.replace(/y="30"/g, 'y="36"') + txt("russo", "OVER", 44, "#ef476f", { x: 750, y: 150, a: "m" }));
      out += pin(900, 450, 34, "#ffa94d", 120, 0) + pin(1080, 480, 30, "#4dabf7", 90, 450) + pin(1270, 400, 42, "#ffd54a", 170, 900) + pin(1420, 470, 30, "#f783ac", 100, 1350);
      out += lay("gt-pop", 1170, 215, 210, 150, '<rect x="5" y="19" width="200" height="100" rx="22" fill="#000" opacity=".25" transform="translate(0 8)"/><rect x="5" y="15" width="200" height="100" rx="22" fill="#fff"/><path d="M92 114l13 22 13-22z" fill="#fff"/>' + txt("russo", "1,200", 56, "#0b3c49", { x: 105, y: 85, a: "m" }), d0(1500) + "transform-origin:50% 90%;");
      return out;
    },

    blockbuster: function () {
      var holes = "", frames = "", i;
      for (i = 0; i < 32; i++) holes += '<rect x="' + (i * 90) + '" y="14" width="44" height="34" rx="6" fill="#26345e"/><rect x="' + (i * 90) + '" y="182" width="44" height="34" rx="6" fill="#26345e"/>';
      for (i = 0; i < 11; i++) {
        frames += '<rect x="' + (60 + i * 270) + '" y="62" width="240" height="106" rx="6" fill="#1b2a55"/>';
        var m = i % 3, cx = 60 + i * 270 + 120;
        frames += m === 0 ? '<circle cx="' + cx + '" cy="115" r="30" fill="#f5c518" opacity=".85"/>' : m === 1 ? '<path d="M' + (cx - 15) + " 85l30 30-30 30z" + '" fill="#f5c518" opacity=".85"/>' : '<rect x="' + (cx - 30) + '" y="95" width="60" height="40" rx="6" fill="#f5c518" opacity=".85"/>';
      }
      var stars = "", S = [[700, 120], [980, 90], [1300, 150], [1520, 70], [860, 260], [1450, 300], [620, 60]];
      for (i = 0; i < S.length; i++) stars += '<circle cx="' + S[i][0] + '" cy="' + S[i][1] + '" r="' + (3 + i % 3) + '" fill="#fff" opacity="0.8"/>';
      var out = lay("", 0, 0, 1600, 900, '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + stars + vig(), "", lin("bg", [[0, "#040922"], [1, "#10255e"]]) + VIG());
      out += lay("gt-beam", 0, 0, 1600, 900, '<path d="M980 900L760 0H900L1060 900Z" fill="' + f("bm") + '"/><path d="M1300 900L1420 0H1560L1380 900Z" fill="' + f("bm") + '"/>', "", lin("bm", [[0, "#fff6c8", 0.55], [1, "#fff6c8", 0]], 'x1="0" y1="1" x2="0" y2="0"'));
      out += lay("gt-beam gt-beam2", 0, 0, 1600, 900, '<path d="M1140 900L1180 0H1260L1210 900Z" fill="' + f("bm") + '" opacity=".6"/>', "", lin("bm", [[0, "#fff6c8", 0.55], [1, "#fff6c8", 0]], 'x1="0" y1="1" x2="0" y2="0"'));
      /* film strip: a rotated window, the reel scrolls inside it (period 810 units) */
      out += '<div class="gt-l" style="left:' + (560 / 16) + "%;top:" + (470 / 9) + "%;width:" + (2200 / 16) + "%;height:" + (230 / 9) + '%;transform:rotate(-14deg);transform-origin:0 0"><div class="gt-reel" style="width:' + (3000 / 2200 * 100) + '%;height:100%"><svg viewBox="0 0 3000 230" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect width="3000" height="230" fill="#0b0f1e"/>' + holes + frames + "</svg></div></div>";
      out += lay("", 1280, 290, 300, 250, '<g transform="translate(20 70) rotate(-8 130 95)"><rect x="0" y="48" width="260" height="150" rx="10" fill="#000" opacity=".3" transform="translate(6 10)"/><rect x="0" y="40" width="260" height="150" rx="10" fill="#151b2e" stroke="#f5c518" stroke-width="8"/></g>');
      out += lay("gt-clap", 1280, 290, 300, 250, '<g transform="translate(20 70) rotate(-8 130 95)"><g class="gt-arm"><path d="M0 40L30 -20H260L230 40Z" fill="' + f("gold") + '"/><path d="M60 -20L90 40M120 -20L150 40M180 -20L210 40" stroke="#151b2e" stroke-width="22"/></g></g>', "transform-origin:7% 44%;", lin("gold", [[0, "#ffe680"], [0.55, "#ffc21a"], [1, "#e08e00"]]));
      out += spark(1100, 210, 26, "#ffe680", 0) + spark(900, 160, 18, "#fff6c8", 800) + spark(1480, 600, 20, "#ffe680", 1500);
      return out;
    },

    take5tv: function () {
      var dots = "", x, y;
      for (y = 20; y < 900; y += 40) for (x = (y / 40 % 2) * 20; x < 1600; x += 40) dots += '<circle cx="' + x + '" cy="' + y + '" r="5"/>';
      var BULL = '<path d="M-40 -110c-30 -10 -40 -40 -30 -60c10 30 40 30 70 30c30 0 60 0 70 -30c10 20 0 50 -30 60c0 30 -20 50 -40 50s-40 -20 -40 -50z" transform="scale(0.8) translate(0 -20)"/>';
      function card(cx, cy, rot, n, red, ms) {
        var ink = red ? "#fffaf0" : "#b0102a";
        return lay("gt-deal", cx - 170, cy - 220, 340, 440,
          '<g transform="translate(170 220) rotate(' + rot + ')"><rect x="-120" y="-170" width="240" height="340" rx="22" fill="#000" opacity=".28" transform="translate(8 14)"/><rect x="-120" y="-170" width="240" height="340" rx="22" fill="' + (red ? "#b0102a" : "#fffaf0") + '" stroke="#b0102a" stroke-width="8"/>' +
          '<g fill="' + ink + '" opacity=".9">' + BULL + "</g>" + txt("bungee", n, n.length > 1 ? 120 : 150, ink, { x: 0, y: 110, a: "m" }) + "</g>",
          d0(ms));
      }
      var out = lay("", 0, 0, 1600, 900, '<rect width="1600" height="900" fill="' + f("bg") + '"/><g fill="#b0102a" opacity="0.07">' + dots + "</g>" + vig(), "", lin("bg", [[0, "#ffd84a"], [1, "#f08a00"]], 'x1="0" y1="0" x2="1" y2="1"') + VIG());
      out += card(850, 470, -18, "5", false, 0) + card(1030, 440, -4, "11", false, 200) + card(1210, 470, 10, "23", false, 400) + card(1360, 570, 24, "66", true, 600);
      return out;
    },

    words: function () {
      var W = ["MOON", "SPY", "APPLE", "TRAIN", "GHOST", "ROBOT", "PIANO", "SHARK", "CROWN", "LASER", "OCEAN", "CAKE", "KNIGHT", "HONEY", "COMET", "BRIDGE", "TIGER", "MAGIC", "ROCKET", "DRAGON"];
      var C = ["#f4ead2", "#2f6fe0", "#f4ead2", "#e0384a", "#f4ead2", "#f4ead2", "#e0384a", "#2f6fe0", "#f4ead2", "#2f6fe0", "#e0384a", "#f4ead2", "#f4ead2", "#2f6fe0", "#f4ead2", "#1c1a24", "#e0384a", "#f4ead2", "#2f6fe0", "#f4ead2"];
      function tile(i, dx, dy) {
        var dark = C[i] !== "#f4ead2", sz = W[i].length > 5 ? 30 : 36;
        return '<g transform="translate(' + dx + " " + dy + ')"><rect width="230" height="130" rx="14" fill="#000" opacity=".25" transform="translate(4 8)"/><rect width="230" height="130" rx="14" fill="' + C[i] + '"/>' + txt("archivo", W[i], sz, dark ? "#fff" : "#2a2633", { x: 115, y: 78, a: "m" }) + "</g>";
      }
      var grid = "", i, flips = "", FL = [6, 8, 11, 14];
      for (i = 0; i < 20; i++) grid += tile(i, (i % 5) * 250, Math.floor(i / 5) * 150);
      var alt = ["#e0384a", "#2f6fe0", "#2f6fe0", "#e0384a"];
      for (i = 0; i < FL.length; i++) {
        var n = FL[i], px = (n % 5) * 250, py = Math.floor(n / 5) * 150;
        flips += '<div class="gt-l" style="left:' + (px / 1250 * 100) + "%;top:" + (py / 600 * 100) + "%;width:" + (230 / 1250 * 100) + "%;height:" + (130 / 600 * 100) + '%"><div class="gt-tf" style="' + d0(i * 700) + '"><svg viewBox="0 0 230 130" aria-hidden="true" focusable="false"><rect width="230" height="130" rx="14" fill="' + C[n] + '"/>' + txt("archivo", W[n], W[n].length > 5 ? 30 : 36, C[n] === "#f4ead2" ? "#2a2633" : "#fff", { x: 115, y: 78, a: "m" }) + '</svg></div><div class="gt-tb" style="' + d0(i * 700) + '"><svg viewBox="0 0 230 130" aria-hidden="true" focusable="false"><rect width="230" height="130" rx="14" fill="' + alt[i] + '"/>' + txt("archivo", W[n], W[n].length > 5 ? 30 : 36, "#fff", { x: 115, y: 78, a: "m" }) + "</svg></div></div>";
      }
      var out = lay("", 0, 0, 1600, 900, '<rect width="1600" height="900" fill="' + f("bg") + '"/><circle cx="1200" cy="380" r="420" fill="' + f("gl") + '"/>' + vig(), "",
        lin("bg", [[0, "#0f1e4a"], [0.55, "#1a2e6e"], [1, "#5a1424"]], 'x1="0" y1="0" x2="1" y2="0"') + rad("gl", [[0, "#3b7bff", 0.45], [1, "#3b7bff", 0]]) + VIG());
      out += '<div class="gt-l gt-grid" style="left:' + (680 / 16) + "%;top:" + (150 / 9) + "%;width:" + (1250 / 16) + "%;height:" + (600 / 9) + '%;transform:rotate(-12deg) skewX(-6deg);transform-origin:0 0"><svg viewBox="0 0 1250 600" aria-hidden="true" focusable="false">' + grid + "</svg>" + flips + "</div>";
      return out;
    },

    halls: function () {
      var leaves = "", fl = "", i, L = [[60, 120, -30, 1.3], [180, 40, 20, 1], [1540, 860, 150, 1.4], [1420, 900, 200, 1.1], [30, 880, 60, 1.2], [1580, 120, 120, 1]];
      for (i = 0; i < L.length; i++) leaves += '<g transform="translate(' + L[i][0] + " " + L[i][1] + ") rotate(" + L[i][2] + ") scale(" + L[i][3] + ')"><path d="M0 0C60-70 160-70 230 0C160 70 60 70 0 0Z" fill="#2f7d3a"/><path d="M0 0L230 0" stroke="#1b4d22" stroke-width="6"/></g>';
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/><circle cx="1150" cy="420" r="420" fill="' + f("gl") + '"/>' +
        '<g transform="translate(1150 0)"><path d="M-330 900V430A330 330 0 0 1 330 430V900Z" fill="#4b5a3a"/><path d="M-280 900V440A280 280 0 0 1 280 440V900Z" fill="#6b7a52"/><path d="M-230 900V450A230 230 0 0 1 230 450V900Z" fill="' + f("door") + '"/>' +
        '<g fill="#3d4a2e"><rect x="-330" y="560" width="50" height="34"/><rect x="280" y="620" width="50" height="34"/><rect x="-330" y="720" width="50" height="34"/><rect x="280" y="480" width="50" height="34"/></g></g>' + vig(), "",
        lin("bg", [[0, "#0c2416"], [0.6, "#174a29"], [1, "#0a1c11"]], 'x1="0" y1="0" x2="1" y2="1"') + lin("door", [[0, "#05110a"], [1, "#0d2414"]]) + rad("gl", [[0, "#e8b84a", 0.5], [1, "#e8b84a", 0]]) + VIG());
      out += lay("gt-eyes", 1010, 520, 280, 180,
        '<circle cx="88" cy="90" r="90" fill="' + f("eg") + '"/><circle cx="192" cy="90" r="90" fill="' + f("eg") + '"/>' +
        '<ellipse cx="88" cy="90" rx="34" ry="24" fill="#ffd34d"/><ellipse cx="192" cy="90" rx="34" ry="24" fill="#ffd34d"/>' +
        '<g class="gt-pupils"><ellipse cx="94" cy="92" rx="12" ry="18" fill="#05110a"/><ellipse cx="206" cy="92" rx="12" ry="18" fill="#05110a"/></g>', "", rad("eg", [[0, "#ffd34d", 0.4], [1, "#ffd34d", 0]]));
      var F = [[820, 300], [900, 520], [1480, 380], [1260, 160], [980, 760], [1530, 620], [760, 640]];
      for (i = 0; i < F.length; i++) out += lay("gt-fly", F[i][0] - 40, F[i][1] - 40, 80, 80, '<circle cx="40" cy="40" r="38" fill="' + f("ff") + '"/><circle cx="40" cy="40" r="6" fill="#fff3c4"/>', d0(i * 450), rad("ff", [[0, "#ffe28a", 0.6], [1, "#ffe28a", 0]]));
      out += lay("gt-sway", 0, 0, 1600, 900, leaves, "transform-origin:50% 100%;");
      return out;
    },

    dungeons: function () {
      var i, st = "", S = [[160, 120, 4], [330, 280, 3], [520, 90, 3], [700, 200, 4], [220, 560, 3], [440, 700, 4], [820, 620, 3], [1500, 140, 4], [1380, 760, 3], [980, 80, 3], [60, 420, 3], [1560, 520, 4]];
      for (i = 0; i < S.length; i++) st += '<circle cx="' + S[i][0] + '" cy="' + S[i][1] + '" r="' + S[i][2] + '" fill="#ffe7a8" opacity=".8"/>';
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + st + '<circle cx="1150" cy="450" r="430" fill="' + f("gl") + '"/>' +
        '<g transform="translate(1150 0)"><path d="M-300 900V400A300 300 0 0 1 300 400V900Z" fill="#4a3166" stroke="#f0c14a" stroke-width="8"/><path d="M-240 900V410A240 240 0 0 1 240 410V900Z" fill="#241430"/><path d="M-240 900V410A240 240 0 0 1 240 410V900Z" fill="' + f("door") + '"/>' +
        '<g fill="#3a2652"><rect x="-300" y="540" width="46" height="32"/><rect x="254" y="610" width="46" height="32"/><rect x="-300" y="700" width="46" height="32"/><rect x="254" y="470" width="46" height="32"/></g><path d="M-340 900H340" stroke="#f0c14a" stroke-width="8"/></g>' + vig(), "",
        lin("bg", [[0, "#2c1228"], [0.55, "#2a1550"], [1, "#120a2a"]], 'x1="0" y1="0" x2="1" y2="1"') + lin("door", [[0, "#1a0f26"], [1, "#e07a2a", 0.85]]) + rad("gl", [[0, "#f0c14a", 0.4], [1, "#f0c14a", 0]]) + VIG());
      out += lay("gt-glow", 940, 330, 420, 520, '<ellipse cx="210" cy="300" rx="190" ry="230" fill="' + f("dg") + '"/>', "", rad("dg", [[0, "#ffd979", 0.6], [1, "#ffd979", 0]]));
      var torch = function (x, ms) {
        return lay("", x - 20, 500, 40, 220, '<rect x="10" y="40" width="22" height="180" rx="6" fill="#5a3a20"/><rect x="4" y="30" width="34" height="22" rx="4" fill="#8a6a3a"/>') +
          lay("gt-flame", x - 36, 400, 72, 110, '<path d="M36 2c20 28 34 42 34 68a34 34 0 0 1-68 0c0-16 10-24 16-36 4 10 8 14 14 14-4-16-4-30 4-46z" fill="' + f("fl") + '"/><path d="M36 50c10 14 16 20 16 32a16 16 0 0 1-32 0c0-10 6-14 16-32z" fill="#fff3a8"/>', d0(ms), lin("fl", [[0, "#ffd34d"], [1, "#ff6a1e"]]));
      };
      out += torch(720, 0) + torch(1580, 250);
      out += lay("gt-roll", 1040, 560, 220, 220,
        '<path d="M110 8L204 62V158L110 212L16 158V62Z" fill="#000" opacity=".3" transform="translate(6 10)"/><path d="M110 8L204 62V158L110 212L16 158V62Z" fill="' + f("dg1") + '" stroke="#fff3c4" stroke-width="4" stroke-linejoin="round"/>' +
        '<path d="M110 52L158 138H62Z" fill="#ffe680" opacity=".85"/><path d="M110 8V52M16 62L62 138M204 62L158 138M62 138L110 212L158 138" fill="none" stroke="#a87a10" stroke-width="4" stroke-linejoin="round"/>' + txt("archivo", "20", 36, "#6a4600", { x: 110, y: 118, a: "m" }), "",
        lin("dg1", [[0, "#ffe680"], [0.5, "#f0c14a"], [1, "#c8891a"]]));
      out += spark(560, 360, 22, "#ffe680", 0) + spark(1500, 300, 18, "#fff3c4", 900) + spark(380, 640, 16, "#ffe680", 1600);
      return out;
    },
    ringout: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/><circle cx="1120" cy="460" r="340" fill="' + f("gl") + '"/>' +
        '<circle cx="1120" cy="470" r="250" fill="#6a5344"/><circle cx="1120" cy="470" r="214" fill="#c4b49a"/>' +
        '<circle cx="1120" cy="470" r="130" fill="none" stroke="#8a7058" stroke-width="8"/>' + vig(), "",
        lin("bg", [[0, "#3a1418"], [0.55, "#1a0c10"], [1, "#12080c"]], 'x1="0" y1="0" x2="1" y2="1"') + rad("gl", [[0, "#f0b429", 0.35], [1, "#f0b429", 0]]) + VIG());
      function fighter(x, y, col, dark) {
        return '<g transform="translate(' + x + " " + y + ')"><ellipse cx="0" cy="18" rx="46" ry="16" fill="#000" opacity=".28"/>' +
          '<circle cy="8" r="42" fill="' + dark + '"/><circle r="42" fill="' + col + '"/><circle cx="14" cy="4" r="10" fill="#1a1020"/></g>';
      }
      out += lay("gt-bob", 980, 430, 120, 120, fighter(60, 60, "#ff4d4d", "#9d1c1c"), d0(0));
      out += lay("gt-bob", 1180, 390, 120, 120, fighter(60, 60, "#3aa0ff", "#0d4f8f"), d0(400));
      out += lay("gt-float", 1088, 300, 90, 70, '<path d="M8 48L4 18L28 32L45 8L62 32L86 18L82 48Z" fill="#f0c14a" stroke="#7a4e08" stroke-width="3"/><rect x="12" y="46" width="66" height="10" fill="#fff3c4"/>');
      out += lay("gt-pulse", 1040, 560, 70, 70, '<circle cx="35" cy="35" r="26" fill="#8a8f9c" stroke="#fff4e8" stroke-width="4"/><rect x="22" y="32" width="26" height="12" fill="#1a1020"/><rect x="31" y="20" width="8" height="12" fill="#1a1020"/>');
      out += spark(860, 300, 18, "#ffe08a", 0) + spark(1420, 280, 16, "#fff4e8", 800) + spark(1500, 620, 14, "#ff8a2a", 1400);
      return out;
    },
    charades: function () {
      var stripes = "", y;
      for (y = -118; y <= -10; y += 27) stripes += '<path d="M-80 ' + y + 'H80" stroke="#3a0d2e" stroke-width="11"/>';
      var actor = '<g>' +
        '<path d="M-34 -40L-58 150" stroke="#241023" stroke-width="40" stroke-linecap="round"/>' +
        '<path d="M34 -40L66 150" stroke="#241023" stroke-width="40" stroke-linecap="round"/>' +
        '<ellipse cx="-72" cy="156" rx="34" ry="14" fill="#241023"/><ellipse cx="82" cy="156" rx="34" ry="14" fill="#241023"/>' +
        '<path d="M-62 -236C-62 -262 62 -262 62 -236L54 -30L-54 -30Z" fill="#fbf3e4"/>' +
        '<g clip-path="url(#' + u("torso") + ')">' + stripes + '</g>' +
        '<path d="M-52 -226C-130 -250 -150 -330 -118 -392" fill="none" stroke="#fbf3e4" stroke-width="34" stroke-linecap="round"/>' +
        '<path d="M52 -226C120 -214 176 -250 206 -300" fill="none" stroke="#fbf3e4" stroke-width="34" stroke-linecap="round"/>' +
        '<circle cx="-114" cy="-402" r="22" fill="#fbf3e4"/><circle cx="212" cy="-310" r="22" fill="#fbf3e4"/>' +
        '<circle cx="0" cy="-318" r="64" fill="#fbf3e4"/>' +
        '<circle cx="-14" cy="-300" r="6" fill="#3a0d2e"/><circle cx="26" cy="-300" r="6" fill="#3a0d2e"/>' +
        '<path d="M-8 -276C4 -266 20 -266 30 -278" fill="none" stroke="#3a0d2e" stroke-width="6" stroke-linecap="round"/>' +
        '<path d="M-70 -356C-66 -404 70 -410 78 -366C60 -350 -40 -344 -70 -356Z" fill="#c4213f"/>' +
        '<circle cx="8" cy="-404" r="9" fill="#c4213f"/>' +
        '</g>';
      var card = '<g transform="rotate(-10)"><rect x="-104" y="-62" width="208" height="124" rx="16" fill="#000" opacity=".25" transform="translate(4 8)"/><rect x="-104" y="-62" width="208" height="124" rx="16" fill="#fff8ec" stroke="#e0b86a" stroke-width="6"/>' +
        txt("titan", "?", 86, "#3a0d2e", { x: 0, y: 30, a: "m" }) + '</g>';
      function curtain(side) {
        var g = "", k;
        if (side === "l") {
          for (k = 0; k < 5; k++) g += '<path d="M' + (10 + k * 40) + ' 0C' + (k * 40 + 40) + ' 300 ' + (k * 40 - 10) + ' 620 ' + (k * 40 + 20) + ' 900" fill="none" stroke="#5a0a22" stroke-width="12" opacity="0.5"/>';
          return '<g clip-path="url(#' + u("cl") + ')"><path d="M0 0H230C210 260 150 520 40 760C20 700 6 640 0 560Z" fill="' + f("cur") + '"/>' + g + '</g>';
        }
        for (k = 0; k < 5; k++) g += '<path d="M' + (110 + k * 40) + ' 0C' + (k * 40 + 90) + ' 300 ' + (k * 40 + 130) + ' 620 ' + (k * 40 + 100) + ' 900" fill="none" stroke="#5a0a22" stroke-width="12" opacity="0.5"/>';
        return '<g clip-path="url(#' + u("cr") + ')"><path d="M1370 0H1600V560C1594 640 1580 700 1560 760C1450 520 1390 260 1370 0Z" fill="' + f("cur") + '"/>' + g + '</g>';
      }
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' +
        '<path d="M1120 -40L760 900H1480Z" fill="#ffd54a" opacity="0.14"/>' +
        '<ellipse cx="1120" cy="800" rx="420" ry="60" fill="#ffd54a" opacity="0.18"/>' + vig(), "",
        lin("bg", [[0, "#5a1446"], [0.6, "#3a0d2e"], [1, "#24081d"]]) +
        lin("cur", [[0, "#c42a4a"], [0.5, "#8e1533"], [1, "#b32444"]], 'x1="0" y1="0" x2="1" y2="0"') +
        lin("ring", [[0, "#fff09a"], [1, "#e8a800"]], 'x1="0" y1="0" x2="1" y2="1"') +
        '<clipPath id="' + u("cl") + '"><path d="M0 0H230C210 260 150 520 40 760C20 700 6 640 0 560Z"/></clipPath>' +
        '<clipPath id="' + u("cr") + '"><path d="M1370 0H1600V560C1594 640 1580 700 1560 760C1450 520 1390 260 1370 0Z"/></clipPath>' +
        '<clipPath id="' + u("torso") + '"><path d="M-62 -236C-62 -262 62 -262 62 -236L54 -30L-54 -30Z"/></clipPath>' + VIG());
      out += lay("gt-tick", 1050, 200, 480, 480,
        '<circle cx="240" cy="240" r="190" fill="#2a0a22" opacity="0.55"/><circle cx="240" cy="240" r="190" fill="none" stroke="#5a3a10" stroke-width="38"/>' +
        '<circle cx="240" cy="240" r="190" fill="none" stroke="' + f("ring") + '" stroke-width="30"/>' +
        '<path d="M240 50A190 190 0 0 1 420 300" fill="none" stroke="#7a5410" stroke-width="30" opacity="0.75"/>' +
        '<rect x="220" y="2" width="40" height="36" rx="8" fill="' + f("ring") + '"/><rect x="232" y="26" width="16" height="20" fill="#7a5410"/>', "transform-origin:50% 8%;");
      out += lay("gt-sway", 810, 140, 600, 760, '<g transform="translate(300 520)">' + actor + '</g>', "transform-origin:50% 90%;");
      out += lay("gt-float", 780, 24, 420, 400, '<g transform="translate(210 202)">' + card + '</g>');
      out += lay("", 0, 0, 1600, 900, curtain("l") + curtain("r") + '<rect x="0" y="0" width="1600" height="56" fill="#7a1028"/><path d="M0 56H1600" stroke="#ffd54a" stroke-width="8"/>');
      return out;
    },
    punchline: function () {
      function mic(x, y, s) {
        return '<g transform="translate(' + x + " " + y + ") scale(" + s + ')">' +
          '<rect x="-28" y="-90" width="56" height="100" rx="28" fill="#f0b429" stroke="#7a5410" stroke-width="6"/>' +
          '<path d="M-48 10c0 36 20 58 48 58s48-22 48-58" fill="none" stroke="#ffe7a8" stroke-width="10" stroke-linecap="round"/>' +
          '<path d="M0 68v28M-28 104h56" fill="none" stroke="#ffe7a8" stroke-width="10" stroke-linecap="round"/></g>';
      }
      function card(x, y, rot, line) {
        return '<g transform="translate(' + x + " " + y + ") rotate(" + rot + ')">' +
          '<rect x="-150" y="-90" width="300" height="180" rx="22" fill="#000" opacity=".3" transform="translate(8 10)"/>' +
          '<rect x="-150" y="-90" width="300" height="180" rx="22" fill="#fff6ea" stroke="#f0b429" stroke-width="8"/>' +
          '<path d="M-110 -20h220M-110 20h140" stroke="' + line + '" stroke-width="14" stroke-linecap="round"/></g>';
      }
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(1180, 380, 26, "rgba(255,255,255,0.045)") + '<circle cx="1180" cy="380" r="420" fill="' + f("gl") + '"/>' + vig(), "",
        rad("bg", [[0, "#6a1830"], [0.5, "#2a1018"], [1, "#16080e"]], 'cx="72%" cy="42%" r="80%"') + rad("gl", [[0, "#f0b429", 0.32], [1, "#f0b429", 0]]) + VIG());
      out += lay("", 620, 40, 980, 820,
        '<path d="M40 40h80c-18 160-18 520 0 740H40z" fill="#6a1830"/><path d="M860 40h80v740H860c18-220 18-580 0-740z" fill="#6a1830"/>' +
        card(280, 280, -8, "#6a1830") + card(620, 520, 7, "#1a6a62") + mic(470, 430, 1.35));
      out += spark(700, 140, 22, "#ffe7a8", 0) + spark(1480, 680, 18, "#5ee0d0", 800) + spark(640, 760, 16, "#ffe7a8", 1500);
      return out;
    },
    doodle: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(1150, 430, 26, "rgba(255,255,255,0.04)") + '<circle cx="1150" cy="430" r="440" fill="' + f("gl") + '"/>' + vig(), "",
        rad("bg", [[0, "#7c4dcc"], [0.5, "#3a1d63"], [1, "#1d0f33"]], 'cx="72%" cy="45%" r="80%"') + rad("gl", [[0, "#ff6b9d", 0.35], [1, "#ff6b9d", 0]]) + VIG());
      out += lay("", 600, 80, 1000, 760,
        drArrow("M150 560C260 640 420 640 520 560") + drArrow("M560 250C660 170 800 170 880 240") +
        drPaper(210, 250, 300, 360, -8, drLines(0, -30, 190, "#ff6b9d")) +
        drPaper(540, 470, 320, 380, 4, drCat(0, 10, 1)) +
        drPaper(800, 230, 300, 360, 8, drLines(0, -30, 190, "#1c7ed6")));
      out += lay("gt-bob", 1080, 300, 330, 420, drPencil(165, 210, 32, 1.25), "transform-origin:50% 80%;");
      out += spark(700, 150, 22, "#ffe58a", 0) + spark(1500, 700, 18, "#ffb3cd", 900) + spark(640, 760, 16, "#ffe58a", 1700);
      return out;
    },
    wtj: function () {
      function star(cx, cy, R) {
        var d = "", t, i, a;
        for (t = 0; t < 2; t++) for (i = 0; i < 3; i++) {
          a = -Math.PI / 2 + t * Math.PI / 3 + i * 2 * Math.PI / 3;
          d += (i ? "L" : "M") + (cx + Math.cos(a) * R).toFixed(1) + " " + (cy + Math.sin(a) * R).toFixed(1);
        }
        return d + "Z";
      }
      /* One role card in a 260 x 370 box. face: back | jew | not */
      function card(face) {
        var g = '<rect x="14" y="18" width="240" height="340" rx="22" fill="#000" opacity=".32"/>' +
          '<rect x="4" y="4" width="240" height="340" rx="22" fill="#fff8e8" stroke="#d9c59a" stroke-width="5"/>';
        if (face === "back") {
          g += '<rect x="18" y="18" width="212" height="312" rx="14" fill="' + f("wjb") + '"/>';
          var dots = "", r, c;
          for (r = 0; r < 6; r++) for (c = 0; c < 4; c++) dots += '<path d="' + star(44 + c * 54 + (r % 2) * 27 - 13, 44 + r * 52, 13) + '" fill="none" stroke="#f2c14e" stroke-width="2.5" opacity=".55"/>';
          g += dots + '<circle cx="124" cy="174" r="64" fill="#0e1c4a" stroke="#f2c14e" stroke-width="6"/><path d="' + star(124, 174, 46) + '" fill="' + f("wjg") + '" stroke="#fff1a8" stroke-width="3" stroke-linejoin="round"/>';
        } else {
          g += '<rect x="18" y="18" width="212" height="312" rx="14" fill="none" stroke="#f2c14e" stroke-width="6"/>' +
            '<circle cx="124" cy="144" r="82" fill="#1d3a8a"/><path d="' + star(124, 144, 62) + '" fill="' + f("wjg") + '" stroke="#fff1a8" stroke-width="3" stroke-linejoin="round"/>' +
            txt("archivo", "JEWISH", 46, "#1d3a8a", { x: 124, y: 300, a: "m" });
        }
        return g;
      }
      function placed(x, y, rot) { return ' transform="translate(' + x + " " + y + ") rotate(" + rot + " 130 185) translate(-130 -185)" + '"'; }
      function flame(x, y, ms) {
        return lay("gt-flame", x - 40, y - 90, 80, 100, '<path d="M40 4c22 30 30 44 30 64a30 30 0 0 1-60 0c0-20 8-34 30-64z" fill="#ffb12e"/><path d="M40 28c10 16 14 24 14 34a14 14 0 0 1-28 0c0-10 4-18 14-34z" fill="#fff3a8"/>', "transform-origin:50% 90%;" + d0(ms));
      }
      function candle(x, y) {
        return '<path d="M' + (x - 40) + " " + y + 'h80l-12 26h-56z" fill="#c9a24a"/><rect x="' + (x - 14) + '" y="' + (y - 20) + '" width="28" height="22" fill="#c9a24a"/>' +
          '<rect x="' + (x - 16) + '" y="' + (y - 170) + '" width="32" height="152" rx="8" fill="#fff4dc"/><path d="M' + (x - 16) + " " + (y - 40) + 'h32" stroke="#e6d3a8" stroke-width="4"/>';
      }
      var defs = lin("wjb", [[0, "#2a4aa8"], [1, "#0e1c4a"]], 'x1="0" y1="0" x2="1" y2="1"') + lin("wjg", [[0, "#fff1a8"], [0.5, "#f2c14e"], [1, "#c98a12"]]);
      var out = lay("", 0, 0, 1600, 900, '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(1180, 400, 28, "rgba(255,255,255,0.045)") + vig(), "",
        rad("bg", [[0, "#2a4aa8"], [0.5, "#142a6e"], [1, "#070e2a"]], 'cx="72%" cy="42%" r="80%"') + VIG());
      out += lay("gt-glow", 850, 70, 660, 660, '<circle cx="330" cy="330" r="330" fill="' + f("gl") + '"/>', "", rad("gl", [[0, "#f2c14e", 0.32], [1, "#f2c14e", 0]]));
      out += lay("", 0, 0, 1600, 900,
        '<ellipse cx="1160" cy="800" rx="520" ry="120" fill="#5a3418"/><ellipse cx="1160" cy="780" rx="520" ry="120" fill="#8a5428"/><ellipse cx="1160" cy="770" rx="470" ry="100" fill="#a8693a" opacity=".7"/>' +
        candle(760, 760) + candle(1520, 760) +
        '<g' + placed(800, 255, -20) + '>' + card("back") + "</g>" +
        '<g' + placed(1290, 265, 20) + '>' + card("back") + "</g>" +
        '<g transform="translate(870 690) scale(0.9)"><ellipse cx="0" cy="10" rx="150" ry="56" fill="#000" opacity=".25"/><ellipse cx="0" cy="0" rx="150" ry="58" fill="#d9923b"/><ellipse cx="0" cy="-8" rx="146" ry="50" fill="#f0b458"/>' +
        '<path d="M-120 -10c30 -40 60 30 90 -10s60 30 90 -10s60 30 80 -6" fill="none" stroke="#b8742a" stroke-width="9" stroke-linecap="round"/><g fill="#fff3c4"><circle cx="-60" cy="-26" r="4"/><circle cx="-10" cy="-34" r="4"/><circle cx="40" cy="-24" r="4"/><circle cx="80" cy="-32" r="4"/></g></g>', "", defs);
      /* the middle card flips from face down to the Jewish card and back */
      out += '<div class="gt-l" style="left:' + (1040 / 16) + "%;top:" + (215 / 9) + "%;width:" + (260 / 16) + "%;height:" + (370 / 9) + '%"><div class="gt-tf"><svg viewBox="0 0 260 370" aria-hidden="true" focusable="false"><defs>' + defs + "</defs>" + card("back") + '</svg></div><div class="gt-tb"><svg viewBox="0 0 260 370" aria-hidden="true" focusable="false"><defs>' + defs + "</defs>" + card("jew") + "</svg></div></div>";
      out += flame(760, 590, 0) + flame(1520, 590, -350);
      out += lay("gt-float", 1260, 110, 400, 400,
        '<path d="M196 196L308 308" stroke="#3a2a14" stroke-width="40" stroke-linecap="round"/><path d="M196 196L308 308" stroke="#8a5a2a" stroke-width="26" stroke-linecap="round"/>' +
        '<circle cx="118" cy="118" r="118" fill="#bfe6ff" opacity=".28"/><circle cx="118" cy="118" r="118" fill="none" stroke="#f2c14e" stroke-width="22"/>' +
        '<path d="M56 78a74 74 0 0 1 50 -46" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity=".7"/>');
      out += spark(900, 180, 22, "#fff3c4", 0) + spark(1490, 620, 18, "#ffe7a3", 900);
      return out;
    },
    ridgefire: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("rfsky") + '"/>' + rfStars() + rfMoon(1190, 170, 70) +
        rfHeadlands() + rfSea(540) + rfRidge(660) + rfMast(640, 672, 0.9), "",
        '<linearGradient id="' + u("rfsky") + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050a22"/><stop offset="0.5" stop-color="#0d1d4a"/><stop offset="1" stop-color="#1b2f63"/></linearGradient>');
      out += lay("gt-float", 1050, 180, 500, 560, '<g transform="translate(250 520)">' + rfBoss(0, 0, 1.15) + '</g>', "transform-origin:50% 90%;");
      out += lay("", 0, 0, 1600, 900, rfBeam(560, 1100, 600) + rfPod(760, 330, 1.1, "spread"));
      out += lay("gt-bob", 900, 220, 160, 120, '<g transform="translate(80 70)">' + rfDrone(0, 0, 1.3) + '</g>');
      out += lay("", 0, 0, 1600, 900,
        '<g>' + rfScout(700, 690, 2.0, "#ff6a3d", "#b83a18") + rfScout(560, 700, 1.9, "#36c5f0", "#1678a0") + '</g>' +
        rfMuzzle(830, 556, 1.6, 0) + rfBullets(860, 556, 60, 0, 4, "#fff3b0"));
      return out;
    },
    vault: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("vhbg") + '"/>' +
        '<circle cx="1120" cy="450" r="340" fill="#e8b84a" opacity="0.12"/>' +
        '<line x1="680" y1="160" x2="1520" y2="740" stroke="#ff4d5a" stroke-width="5" opacity="0.55"/>' +
        '<line x1="1520" y1="210" x2="720" y2="760" stroke="#ff4d5a" stroke-width="4" opacity="0.45"/>', "",
        '<radialGradient id="' + u("vhbg") + '" cx="70%" cy="45%" r="75%"><stop offset="0" stop-color="#252014"/><stop offset="0.55" stop-color="#131720"/><stop offset="1" stop-color="#0d0f14"/></radialGradient>');
      out += lay("gt-f1", 860, 160, 520, 520,
        '<rect x="20" y="20" width="480" height="480" rx="64" fill="#171b24" stroke="#e8b84a" stroke-width="18"/>' +
        '<circle cx="260" cy="260" r="160" fill="#0d0f14" stroke="#e8b84a" stroke-width="14"/>' +
        '<line x1="260" y1="120" x2="260" y2="400" stroke="#e8b84a" stroke-width="18" stroke-linecap="round"/>' +
        '<line x1="120" y1="260" x2="400" y2="260" stroke="#e8b84a" stroke-width="18" stroke-linecap="round"/>' +
        '<circle cx="260" cy="260" r="42" fill="#e8b84a" stroke="#0d0f14" stroke-width="10"/>', "0 0 520 520");
      out += lay("gt-f2", 680, 540, 320, 220,
        '<polygon points="30,190 60,120 155,120 125,190" fill="#b98a2b" stroke="#ffe399" stroke-width="6"/>' +
        '<polygon points="145,190 175,120 275,120 245,190" fill="#d9a638" stroke="#ffe399" stroke-width="6"/>' +
        '<polygon points="85,120 118,45 218,45 185,120" fill="#e8b84a" stroke="#fff4cc" stroke-width="7"/>' +
        '<polygon points="240,20 295,60 270,135 215,135 190,60" fill="#38d39f" stroke="#c7ffe9" stroke-width="5"/>', "0 0 320 220");
      return out;
    },
    blitz: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("lbbg") + '"/>' +
        '<circle cx="1120" cy="440" r="340" fill="#f5b82e" opacity="0.10"/>' +
        '<rect x="640" y="660" width="900" height="14" rx="7" fill="#2dd4bf" opacity="0.55"/>',
        "",
        '<radialGradient id="' + u("lbbg") + '" cx="70%" cy="45%" r="75%"><stop offset="0" stop-color="#232a3d"/><stop offset="0.55" stop-color="#151b2a"/><stop offset="1" stop-color="#0d111a"/></radialGradient>');
      out += lay("gt-f1", 880, 150, 500, 500,
        '<circle cx="250" cy="250" r="232" fill="#1a2030" stroke="#f5b82e" stroke-width="20"/>' +
        '<circle cx="250" cy="250" r="180" fill="#0d111a" stroke="#3a4358" stroke-width="10"/>' +
        '<rect x="228" y="4" width="44" height="52" rx="10" fill="#ff5a5f"/>' +
        txt("anton", "B", 250, "#f5b82e", { x: 250, y: 340, a: "m" }), "0 0 500 500");
      out += lay("gt-f2", 640, 520, 330, 260,
        '<rect x="20" y="20" width="290" height="220" rx="22" fill="#ffffff" stroke="#0d111a" stroke-width="8"/>' +
        '<path d="M60 80h210M60 130h170M60 180h190" stroke="#1c2436" stroke-width="14" stroke-linecap="round"/>' +
        '<path d="M40 150L300 110" stroke="#ff5a5f" stroke-width="18" stroke-linecap="round"/>', "0 0 330 260");
      return out;
    },
    roadtrip: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(1180, 280, 24, "rgba(255,255,255,0.05)") +
        '<circle cx="250" cy="160" r="70" fill="#fff2c4"/><circle cx="220" cy="145" r="58" fill="#0c1220"/>' +
        '<path d="M0 640 H1600 L1600 900 H0 Z" fill="#1a1408"/>' +
        '<path d="M700 640 L900 900 H700 L500 640 Z" fill="#ffe56a"/>' +
        vig(), "",
        rad("bg", [[0, "#24365c"], [0.5, "#142033"], [1, "#0c1220"]], 'cx="70%" cy="40%" r="80%"') + VIG());
      out += lay("gt-bob", 860, 380, 640, 280,
        '<ellipse cx="320" cy="230" rx="250" ry="24" fill="#000" opacity=".35"/>' +
        '<path d="M70 150 C90 70 180 40 260 40 H400 C470 40 520 90 550 150 H590 V190 H50 V150 Z" fill="#ffb020"/>' +
        '<path d="M230 52 H390 C440 52 480 100 500 140 H210 C220 90 200 52 230 52 Z" fill="#9fd7ff"/>' +
        '<circle cx="160" cy="196" r="42" fill="#1a1408"/><circle cx="160" cy="196" r="16" fill="#d5d8e6"/>' +
        '<circle cx="470" cy="196" r="42" fill="#1a1408"/><circle cx="470" cy="196" r="16" fill="#d5d8e6"/>');
      out += lay("gt-float", 1080, 80, 280, 200, txt("titan", "?", 160, "#ffe56a", { x: 140, y: 160, a: "m", rot: 8 }));
      return out;
    },
    mole: function () {
      function cell(x, y, on) {
        return '<rect x="' + x + '" y="' + y + '" width="78" height="52" rx="8" fill="' + (on ? "#f5b841" : "#f7f3e8") + '" stroke="#c9a24a" stroke-width="4"/>';
      }
      var grid = "", r, c;
      for (r = 0; r < 4; r++) for (c = 0; c < 4; c++) grid += cell(40 + c * 90, 40 + r * 64, r === 1 && c === 2);
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(1180, 400, 24, "rgba(255,255,255,0.04)") +
        '<circle cx="1180" cy="400" r="420" fill="' + f("gl") + '"/>' + vig(), "",
        rad("bg", [[0, "#1a2438"], [0.5, "#121826"], [1, "#0d111a"]], 'cx="72%" cy="42%" r="80%"') +
        rad("gl", [[0, "#f5b841", 0.28], [1, "#f5b841", 0]]) + VIG());
      out += lay("gt-tick", 980, 80, 420, 420,
        '<circle cx="210" cy="210" r="180" fill="#121826" stroke="#f5b841" stroke-width="10"/>' +
        '<circle cx="210" cy="210" r="110" fill="none" stroke="#2ecc71" stroke-width="6" opacity="0.8"/>' +
        '<circle cx="210" cy="210" r="48" fill="none" stroke="#2ecc71" stroke-width="6"/>' +
        '<path d="M210 210L340 90" stroke="#f5b841" stroke-width="10" stroke-linecap="round"/>' +
        '<circle cx="300" cy="140" r="10" fill="#e5484d"/>', "transform-origin:50% 50%;");
      out += lay("gt-float", 700, 220, 460, 420,
        '<rect x="30" y="20" width="400" height="360" rx="22" fill="#000" opacity=".28" transform="translate(10 12)"/>' +
        '<rect x="30" y="20" width="400" height="360" rx="22" fill="#f7f3e8" stroke="#f5b841" stroke-width="8"/>' + grid);
      out += lay("gt-bob", 1180, 430, 280, 280,
        '<ellipse cx="140" cy="210" rx="110" ry="22" fill="#1a1408"/>' +
        '<path d="M40 190c16-8 50-16 100-16s84 8 100 16c-8 24-44 34-100 34s-92-10-100-34z" fill="#2a2418"/>' +
        '<path d="M78 184c8-70 28-112 62-112s54 42 62 112" fill="#3a3224"/>' +
        '<rect x="78" y="164" width="124" height="18" rx="6" fill="#f5b841"/>');
      out += spark(760, 140, 20, "#f5b841", 0) + spark(1480, 680, 16, "#2ecc71", 800);
      return out;
    },
    dialin: function () {
      function polar(x, y, r, deg) {
        var a = deg * Math.PI / 180;
        return [(x + Math.cos(a) * r).toFixed(1), (y - Math.sin(a) * r).toFixed(1)];
      }
      function arc(x, y, r, d0, d1) {
        var a = polar(x, y, r, d0), b = polar(x, y, r, d1);
        return "M" + a[0] + " " + a[1] + "A" + r + " " + r + " 0 0 1 " + b[0] + " " + b[1];
      }
      function wedge(x, y, d0, d1, fill) {
        var ro = 500, ri = 360;
        var a = polar(x, y, ro, d0), b = polar(x, y, ro, d1), c = polar(x, y, ri, d1), d = polar(x, y, ri, d0);
        return '<path d="M' + a[0] + " " + a[1] + "A" + ro + " " + ro + " 0 0 1 " + b[0] + " " + b[1] + "L" + c[0] + " " + c[1] + "A" + ri + " " + ri + " 0 0 0 " + d[0] + " " + d[1] + 'Z" fill="' + fill + '"/>';
      }
      var cx = 1180, cy = 820, tip = polar(cx, cy, 300, 118);
      var track = '<path d="' + arc(cx, cy, 430, 180, 0) + '" fill="none" stroke="#243044" stroke-width="160"/>' +
        '<path d="' + arc(cx, cy, 430, 180, 92) + '" fill="none" stroke="#3ecfb8" stroke-width="128"/>' +
        '<path d="' + arc(cx, cy, 430, 88, 0) + '" fill="none" stroke="#ff7a59" stroke-width="128"/>';
      var zones = wedge(cx, cy, 155, 62, "#7aa2ff") + wedge(cx, cy, 140, 92, "#3ecfb8") + wedge(cx, cy, 126, 108, "#ffe08a");
      var needle = '<path d="M' + cx + " " + cy + "L" + tip[0] + " " + tip[1] + '" stroke="#1a1408" stroke-width="28" stroke-linecap="round"/>' +
        '<path d="M' + cx + " " + cy + "L" + tip[0] + " " + tip[1] + '" stroke="#f0b429" stroke-width="16" stroke-linecap="round"/>' +
        '<circle cx="' + tip[0] + '" cy="' + tip[1] + '" r="24" fill="#f6f1e6" stroke="#1a1408" stroke-width="6"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="30" fill="#f0b429" stroke="#1a1408" stroke-width="6"/>' +
        '<circle cx="' + (cx - 8) + '" cy="' + (cy - 8) + '" r="8" fill="#fff6d0"/>';
      var out = lay("", 0, 0, 1600, 900, '<rect width="1600" height="900" fill="' + f("bg") + '"/><circle cx="1180" cy="500" r="440" fill="' + f("gl") + '"/>' + vig(), "",
        rad("bg", [[0, "#5b4bdb"], [0.5, "#2a2148"], [1, "#12161f"]], 'cx="74%" cy="42%" r="78%"') + rad("gl", [[0, "#f0b429", 0.38], [1, "#f0b429", 0]]) + VIG());
      out += lay("", 0, 0, 1600, 900, track);
      out += lay("gt-pulse", 0, 0, 1600, 900, zones);
      out += lay("gt-beam", 0, 0, 1600, 900, needle, "transform-origin:73.75% 91.11%;");
      return out;
    },
    wagers: function () {
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("wgbg") + '"/>' +
        '<circle cx="1180" cy="430" r="340" fill="#f5c518" opacity="0.12"/>', "",
        rad("wgbg", [[0, "#0a4d2c"], [0.5, "#0c2340"], [1, "#071428"]], 'cx="72%" cy="42%" r="80%"'));
      out += lay("gt-float", 760, 180, 720, 520,
        '<rect x="20" y="40" width="680" height="420" rx="28" fill="#0a4d2c" stroke="#f5c518" stroke-width="16"/>' +
        '<rect x="70" y="120" width="140" height="240" rx="16" fill="#0d6a3c" stroke="#ffe58a" stroke-width="6"/>' +
        '<rect x="230" y="120" width="140" height="240" rx="16" fill="#0d6a3c" stroke="#ffe58a" stroke-width="6"/>' +
        '<rect x="390" y="120" width="140" height="240" rx="16" fill="#c9a227" stroke="#fff1b0" stroke-width="6"/>' +
        '<rect x="550" y="120" width="140" height="240" rx="16" fill="#0d6a3c" stroke="#ffe58a" stroke-width="6"/>' +
        '<circle cx="140" cy="400" r="22" fill="#f5c518"/><circle cx="300" cy="400" r="22" fill="#fff6dc"/>' +
        '<circle cx="460" cy="400" r="22" fill="#5ca8ff"/><circle cx="620" cy="400" r="22" fill="#ff6b6b"/>');
      return out;
    },
    priorities: function () {
      function row(y, n, fill, ink) {
        return '<g transform="translate(0 ' + y + ')">' +
          '<rect x="0" y="0" width="520" height="88" rx="18" fill="' + fill + '"/>' +
          '<circle cx="48" cy="44" r="26" fill="#e8b84a"/>' +
          '<text x="48" y="54" text-anchor="middle" font-size="28" font-weight="800" font-family="sans-serif" fill="#1a1408">' + n + "</text>" +
          '<rect x="92" y="32" width="280" height="24" rx="8" fill="' + ink + '"/></g>';
      }
      var out = lay("", 0, 0, 1600, 900,
        '<rect width="1600" height="900" fill="' + f("bg") + '"/>' + rays(1180, 400, 24, "rgba(255,255,255,0.045)") + '<circle cx="1180" cy="400" r="420" fill="' + f("gl") + '"/>' + vig(), "",
        rad("bg", [[0, "#1a6a62"], [0.5, "#143034"], [1, "#0c1a1c"]], 'cx="72%" cy="42%" r="80%"') + rad("gl", [[0, "#e8b84a", 0.32], [1, "#e8b84a", 0]]) + VIG());
      out += lay("gt-float", 820, 120, 620, 640,
        row(0, "1", "#f4f0e4", "#1a6a62") + row(110, "2", "#d8fff8", "#1a4a52") + row(220, "3", "#f4f0e4", "#1a6a62") +
        row(330, "4", "#ffe7a8", "#7a5410") + row(440, "5", "#f4c4bc", "#6a2418"));
      out += spark(760, 140, 20, "#e8b84a", 0) + spark(1480, 680, 16, "#7ad0c8", 800);
      return out;
    }
  };

  /* ---------- crops: which part of the scene shows where ---------- */
  /* [x, y, w] in scene units; the height follows the box (card 2.56:1, stage 1.6:1) */
  var CROP = {
    trivia: { card: [400, 120, 1200], stage: [560, 60, 1040] },
    roadtrip: { card: [520, 180, 1000], stage: [480, 80, 1080] },
    wheel: { card: [820, 250, 1000], stage: [760, 160, 1000] },
    close: { card: [640, 220, 960], stage: [620, 120, 980] },
    survey: { card: [520, 120, 1040], stage: [500, 40, 1080] },
    blockbuster: { card: [620, 170, 980], stage: [560, 60, 1040] },
    take5tv: { card: [600, 170, 1000], stage: [600, 110, 1000] },
    words: { card: [640, 30, 960], stage: [620, 0, 980] },
    halls: { card: [660, 330, 940], stage: [600, 100, 1000] },
    dungeons: { card: [600, 260, 1000], stage: [600, 120, 1000] },
    ringout: { card: [620, 180, 980], stage: [600, 80, 1000] },
    charades: { card: [560, 40, 1040], stage: [560, 0, 1040] },
    doodle: { card: [640, 120, 960], stage: [620, 60, 980] },
    punchline: { card: [640, 140, 960], stage: [620, 40, 980] },
    priorities: { card: [640, 140, 960], stage: [620, 40, 980] },
    mole: { card: [640, 140, 960], stage: [620, 40, 980] },
    ridgefire: { card: [520, 140, 1040], stage: [500, 40, 1080] },
    vault: { card: [560, 100, 1020], stage: [520, 20, 1060] },
    blitz: { card: [560, 100, 1020], stage: [520, 20, 1060] },
    wagers: { card: [560, 100, 1020], stage: [520, 20, 1060] },
    wtj: { card: [640, 180, 960], stage: [620, 0, 980] },
    dialin: { card: [700, 240, 900], stage: [660, 180, 940] }
  };

  /* ---------- how-to-play stickers (96 x 96, drawn like the scenes) ---------- */
  var BACK = { survey: ["#1a3f8a", "#071433"], blitz: ["#2a2412", "#0d111a"], trivia: ["#8d3cf0", "#3d1288"], roadtrip: ["#24365c", "#0c1220"], wheel: ["#7a2a9a", "#1a0626"], close: ["#12787f", "#062b35"], blockbuster: ["#1a3f86", "#040922"], take5tv: ["#ffd84a", "#f08a00"], vault: ["#2c2414", "#0d0f14"], words: ["#2f56c0", "#0f1e4a"], halls: ["#2a6a3a", "#0a1c11"], dungeons: ["#6a2f94", "#140c1c"], ringout: ["#8a2430", "#12080c"], charades: ["#8a2266", "#3a0d2e"], doodle: ["#7c4dcc", "#1d0f33"], punchline: ["#6a1830", "#16080e"], priorities: ["#1a6a62", "#0c1a1c"], mole: ["#1a2438", "#0d111a"], wtj: ["#2a4aa8", "#0b1430"], ridgefire: ["#1b2f63", "#070d22"], dialin: ["#5b4bdb", "#12161f"], wagers: ["#0a4d2c", "#071428"] };
  function sticker(id, n, body, defs) {
    var b = BACK[id.replace(/p\d$/, "")];
    return '<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false"><defs><linearGradient id="gts-' + id + n + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + b[0] + '"/><stop offset="1" stop-color="' + b[1] + '"/></linearGradient>' + (defs || "") + '</defs><rect width="96" height="96" rx="22" fill="url(#gts-' + id + n + ')"/><rect x="2" y="2" width="92" height="92" rx="20" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>' + body + "</svg>";
  }
  function G(id, n, a, st) { return '<linearGradient id="' + id + n + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + st + '"/></linearGradient>'; }
  var goldG = function (id, n) { return G(id, n, "#fff09a", "#e89a00"); };
  function buzzerPic(id) {
    var n = "b";
    return sticker(id, n, '<ellipse cx="48" cy="70" rx="32" ry="10" fill="#2a0b4d"/><rect x="16" y="58" width="64" height="12" fill="#3a1166"/><ellipse cx="48" cy="58" rx="32" ry="10" fill="#4d1a80"/><ellipse cx="48" cy="54" rx="24" ry="9" fill="#6b0f1c"/><ellipse cx="48" cy="49" rx="24" ry="9" fill="url(#bz' + id + n + ')"/><ellipse cx="40" cy="45" rx="9" ry="2.6" fill="#fff" opacity=".5"/><path d="M48 26v8M30 32l5 6M66 32l-5 6" stroke="#ffd54a" stroke-width="4" stroke-linecap="round"/>',
      '<radialGradient id="bz' + id + n + '" cx="40%" cy="30%" r="70%"><stop offset="0" stop-color="#ff8a7a"/><stop offset=".5" stop-color="#e5243b"/><stop offset="1" stop-color="#8f0f20"/></radialGradient>');
  }
  function starPath(cx, cy, R, r) { var d = "", i, a; for (i = 0; i < 10; i++) { a = -Math.PI / 2 + i * Math.PI / 5; d += (i ? "L" : "M") + (cx + Math.cos(a) * (i % 2 ? r : R)).toFixed(1) + " " + (cy + Math.sin(a) * (i % 2 ? r : R)).toFixed(1); } return d + "Z"; }
  var BULLP = '<path d="M-40 -110c-30 -10 -40 -40 -30 -60c10 30 40 30 70 30c30 0 60 0 70 -30c10 20 0 50 -30 60c0 30 -20 50 -40 50s-40 -20 -40 -50z"/>';
  function cardPic(x, y, rot, n, red, s) {
    var ink = red ? "#fffaf0" : "#b0102a";
    return '<g transform="translate(' + x + " " + y + ") rotate(" + rot + ") scale(" + s + ')"><rect x="-120" y="-170" width="240" height="340" rx="22" fill="#000" opacity=".28" transform="translate(8 14)"/><rect x="-120" y="-170" width="240" height="340" rx="22" fill="' + (red ? "#b0102a" : "#fffaf0") + '" stroke="#b0102a" stroke-width="10"/><g fill="' + ink + '" transform="scale(.8) translate(0 -20)">' + BULLP + "</g>" + (n ? txt("bungee", n, n.length > 1 ? 120 : 150, ink, { x: 0, y: 110, a: "m" }) : "") + "</g>";
  }
  function eyesPic(x, y, s, col) { return '<g transform="translate(' + x + " " + y + ") scale(" + s + ')"><ellipse cx="-22" cy="0" rx="14" ry="10" fill="' + col + '"/><ellipse cx="22" cy="0" rx="14" ry="10" fill="' + col + '"/><ellipse cx="-20" cy="1" rx="5" ry="8" fill="#05110a"/><ellipse cx="24" cy="1" rx="5" ry="8" fill="#05110a"/></g>'; }
  function tilePic(x, y, w, h, rot, fill, word, ink, sz) { return '<g transform="translate(' + x + " " + y + ") rotate(" + rot + ')"><rect x="' + (-w / 2) + '" y="' + (-h / 2) + '" width="' + w + '" height="' + h + '" rx="7" fill="#000" opacity=".28" transform="translate(2 4)"/><rect x="' + (-w / 2) + '" y="' + (-h / 2) + '" width="' + w + '" height="' + h + '" rx="7" fill="' + fill + '"/>' + (word ? txt("archivo", word, sz || 15, ink, { x: 0, y: (sz || 15) * 0.36, a: "m" }) : "") + "</g>"; }

  var STEPS = {
    trivia: [
      ["Question", function (id) { return sticker(id, 1, txt("titan", "?", 70, "#1a0a3a", { x: 51, y: 77, a: "m", op: 0.4 }) + txt("titan", "?", 70, "url(#qg" + id + ")", { x: 48, y: 72, a: "m" }) + txt("titan", "?", 24, "#3ee0ff", { x: 20, y: 36, a: "m", rot: -20 }) + txt("titan", "?", 22, "#ff5fa2", { x: 76, y: 30, a: "m", rot: 18 }), goldG("qg", id)); }],
      ["Buzz in", buzzerPic],
      ["Points", function (id) { return sticker(id, 3, '<path d="' + starPath(51, 53, 34, 15) + '" fill="#000" opacity=".3"/><path d="' + starPath(48, 50, 34, 15) + '" fill="url(#sg' + id + ')" stroke="#fff3c4" stroke-width="2.5" stroke-linejoin="round"/><circle cx="20" cy="22" r="4" fill="#fff3c4"/><circle cx="78" cy="74" r="3.4" fill="#3ee0ff"/>', goldG("sg", id)); }]
    ],
    roadtrip: [
      ["Listen", function (id) { return sticker(id, 1, '<rect x="28" y="22" width="18" height="36" rx="4" fill="#ffe56a"/><path d="M52 30c10 6 10 30 0 36" fill="none" stroke="#ffe56a" stroke-width="6" stroke-linecap="round"/><path d="M62 22c16 10 16 42 0 52" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><rect x="32" y="58" width="10" height="16" fill="#ffe56a"/><path d="M24 74h26" stroke="#fff" stroke-width="6" stroke-linecap="round"/>'); }],
      ["Tap yours", function (id) { return sticker(id, 2, '<rect x="16" y="22" width="64" height="52" rx="12" fill="#1c2438" stroke="#ffe56a" stroke-width="4"/><rect x="24" y="32" width="48" height="10" rx="3" fill="#ffe56a"/><rect x="24" y="48" width="32" height="8" rx="3" fill="#f4f7ff"/><circle cx="48" cy="78" r="8" fill="#ffe56a"/>'); }],
      ["Big scores", function (id) { return sticker(id, 3, '<rect x="14" y="28" width="30" height="40" rx="6" fill="#1c2438"/><rect x="52" y="18" width="30" height="50" rx="6" fill="#ffe56a"/>' + txt("russo", "2", 22, "#fff", { x: 29, y: 56, a: "m" }) + txt("russo", "5", 22, "#1a1408", { x: 67, y: 52, a: "m" })); }]
    ],
    wheel: [
      ["Spin", function (id) {
        var c = ["#e8508f", "#f5c518", "#2f7fd8", "#3aa55d", "#ff7a1a", "#7a3a9a"], s = "", i, a0, a1;
        for (i = 0; i < 6; i++) { a0 = i / 6 * Math.PI * 2 - 0.2; a1 = (i + 1) / 6 * Math.PI * 2 - 0.2; s += '<path d="M48 54L' + (48 + Math.cos(a0) * 30).toFixed(1) + " " + (54 + Math.sin(a0) * 30).toFixed(1) + "A30 30 0 0 1 " + (48 + Math.cos(a1) * 30).toFixed(1) + " " + (54 + Math.sin(a1) * 30).toFixed(1) + 'Z" fill="' + c[i] + '" stroke="#1a0826" stroke-width="2"/>'; }
        return sticker(id, 1, '<circle cx="48" cy="54" r="35" fill="#2a0a3a" stroke="#f5c518" stroke-width="4"/>' + s + '<circle cx="48" cy="54" r="7" fill="#1a0826" stroke="#f5c518" stroke-width="3"/><path d="M40 12h16L48 28z" fill="#fff"/>');
      }],
      ["Letter", function (id) { return sticker(id, 2, tilePic(48, 50, 50, 58, -5, "#f4ead2", "", "") + txt("archivo", "A", 44, "#2a0a3a", { x: 48, y: 66, a: "m", rot: -5 })); }],
      ["Solve", function (id) { return sticker(id, 3, tilePic(23, 58, 26, 32, -6, "#f4ead2", "W", "#2a0a3a", 20) + tilePic(48, 56, 26, 32, 0, "#f4ead2", "I", "#2a0a3a", 20) + tilePic(73, 58, 26, 32, 6, "#f4ead2", "N", "#2a0a3a", 20) + '<path d="' + starPath(48, 24, 14, 6) + '" fill="url(#sg' + id + ')" stroke="#fff3c4" stroke-width="1.6" stroke-linejoin="round"/>', goldG("sg", id)); }]
    ],
    survey: [
      ["Buzz in", buzzerPic],
      ["Answer", function (id) { return sticker(id, 2, '<rect x="12" y="28" width="72" height="40" rx="8" fill="#10244f" stroke="#f0c14a" stroke-width="3"/>' + txt("archivo", "TOP", 18, "#ffe08a", { x: 48, y: 54, a: "m" })); }],
      ["Steal", function (id) { return sticker(id, 3, '<path d="M28 28 L68 68 M68 28 L28 68" fill="none" stroke="#ff8a7a" stroke-width="10" stroke-linecap="round"/>'); }]
    ],
    close: [
      ["Guess", function (id) { return sticker(id, 1, '<rect x="11" y="31" width="74" height="38" rx="12" fill="#000" opacity=".28" transform="translate(2 4)"/><rect x="11" y="31" width="74" height="38" rx="12" fill="#fff"/>' + txt("russo", "1,200", 26, "#0b3c49", { x: 48, y: 59, a: "m" })); }],
      ["Closest", function (id) { return sticker(id, 2, '<rect x="10" y="66" width="76" height="6" rx="3" fill="#2ec4b6"/><path d="M18 62v14M32 64v10M48 62v14M64 64v10M78 62v14" stroke="#e6fffb" stroke-width="2.4" opacity=".7"/><path d="M48 42v26" stroke="#ffd54a" stroke-width="6" stroke-linecap="round"/><circle cx="48" cy="34" r="16" fill="#ffd54a"/><circle cx="43" cy="29" r="5" fill="#fff" opacity=".4"/><path d="M26 56v12" stroke="#ffa94d" stroke-width="4" stroke-linecap="round"/><circle cx="26" cy="52" r="7" fill="#ffa94d"/><path d="M70 58v10" stroke="#4dabf7" stroke-width="4" stroke-linecap="round"/><circle cx="70" cy="54" r="6" fill="#4dabf7"/>'); }],
      ["Don\u2019t go over", function (id) { return sticker(id, 3, '<rect x="10" y="60" width="44" height="6" rx="3" fill="#2ec4b6"/><rect x="54" y="60" width="32" height="6" rx="3" fill="#ef476f"/><path d="M72 58v-6" stroke="#f783ac" stroke-width="5" stroke-linecap="round"/><circle cx="72" cy="42" r="12" fill="#f783ac"/><path d="M34 58v-8" stroke="#ffd54a" stroke-width="5" stroke-linecap="round"/><circle cx="34" cy="42" r="11" fill="#ffd54a"/>' + txt("russo", "OVER", 17, "#ef476f", { x: 70, y: 86, a: "m" })); }]
    ],
    blockbuster: [
      ["Category", function (id) { return sticker(id, 1, '<g transform="rotate(-8 48 50)"><rect x="12" y="26" width="72" height="46" rx="6" fill="#0b0f1e" stroke="#f5c518" stroke-width="3"/><rect x="24" y="33" width="48" height="32" rx="3" fill="#1b2a55"/><circle cx="48" cy="49" r="9" fill="#f5c518"/><g fill="#26345e"><rect x="15" y="31" width="5" height="6" rx="1"/><rect x="15" y="42" width="5" height="6" rx="1"/><rect x="15" y="53" width="5" height="6" rx="1"/><rect x="76" y="31" width="5" height="6" rx="1"/><rect x="76" y="42" width="5" height="6" rx="1"/><rect x="76" y="53" width="5" height="6" rx="1"/></g></g>'); }],
      ["Buzz", buzzerPic],
      ["Name one", function (id) { return sticker(id, 3, '<g transform="rotate(-8 48 52)"><rect x="14" y="40" width="68" height="40" rx="6" fill="#000" opacity=".3" transform="translate(3 5)"/><rect x="14" y="36" width="68" height="40" rx="6" fill="#151b2e" stroke="#f5c518" stroke-width="3.5"/><path d="M14 36l8-17h60l-8 17z" fill="url(#cg' + id + ')"/><path d="M32 19l-8 17M50 19l-8 17M68 19l-8 17" stroke="#151b2e" stroke-width="7"/></g>', G("cg", id, "#ffe680", "#e08e00")); }]
    ],
    take5tv: [
      ["Pick", function (id) { return sticker(id, 1, cardPic(48, 50, -6, "5", false, 0.2)); }],
      ["All reveal", function (id) { return sticker(id, 2, cardPic(26, 52, -16, "", false, 0.17) + cardPic(48, 48, 0, "11", false, 0.17) + cardPic(70, 52, 16, "", false, 0.17)); }],
      ["Dodge bulls", function (id) { return sticker(id, 3, cardPic(48, 50, 8, "66", true, 0.2)); }]
    ],
    words: [
      ["Teams", function (id) { return sticker(id, 1, tilePic(32, 52, 38, 28, -10, "#e0384a", "", "") + tilePic(64, 46, 38, 28, 8, "#2f6fe0", "", "") + '<circle cx="31" cy="50" r="5" fill="#fff"/><path d="M21 64c2-8 18-8 20 0z" fill="#fff"/><circle cx="65" cy="44" r="5" fill="#fff"/><path d="M55 58c2-8 18-8 20 0z" fill="#fff"/>'); }],
      ["Clue", function (id) { return sticker(id, 2, tilePic(48, 44, 66, 38, -4, "#f4ead2", "SPY", "#2a2633", 22) + '<path d="M38 60l-6 14 16-9z" fill="#f4ead2"/>'); }],
      ["Guess", function (id) { return sticker(id, 3, tilePic(48, 48, 62, 44, 4, "#f4ead2", "", "") + '<path d="M30 48l12 12 24-26" fill="none" stroke="url(#ck' + id + ')" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" transform="rotate(4 48 48)"/>', G("ck", id, "#6bdc7a", "#1f9a3a")); }]
    ],
    halls: [
      ["Catch", function (id) { return sticker(id, 1, '<path d="M14 90V50a34 34 0 0 1 68 0v40z" fill="#4b5a3a"/><path d="M22 90V52a26 26 0 0 1 52 0v38z" fill="#6b7a52"/><path d="M29 90V54a19 19 0 0 1 38 0v36z" fill="#05110a"/>' + eyesPic(48, 66, 0.9, "#ffd34d")); }],
      ["Vote", function (id) { return sticker(id, 2, '<path d="M48 82V54M48 54c0-10-18-10-20-26M48 54c0-10 18-10 20-26" fill="none" stroke="#e8b84a" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 36l10-16 10 16zM58 36l10-16 10 16z" fill="#f4efe2"/>'); }],
      ["Boss", function (id) { return sticker(id, 3, '<path d="M22 44l-6-24 20 14zM74 44l6-24-20 14z" fill="#3d4a2e"/><ellipse cx="48" cy="58" rx="30" ry="26" fill="#05110a" stroke="#6b7a52" stroke-width="4"/>' + eyesPic(48, 56, 0.95, "#ff8a2e") + '<path d="M32 74h32" stroke="#6b7a52" stroke-width="4" stroke-linecap="round"/>'); }]
    ],
    dungeons: [
      ["Explore", function (id) { return sticker(id, 1, '<path d="M20 90V46a28 28 0 0 1 56 0v44z" fill="#4a3166" stroke="#f0c14a" stroke-width="3.5"/><path d="M28 90V48a20 20 0 0 1 40 0v42z" fill="url(#dr' + id + ')"/><path d="M12 90h72" stroke="#f0c14a" stroke-width="3.5"/>', G("dr", id, "#1a0f26", "#e07a2a")); }],
      ["Roll", function (id) { return sticker(id, 2, '<path d="M48 10L82 30V66L48 86L14 66V30Z" fill="#000" opacity=".3" transform="translate(3 4)"/><path d="M48 10L82 30V66L48 86L14 66V30Z" fill="url(#dd' + id + ')" stroke="#fff3c4" stroke-width="2.5" stroke-linejoin="round"/><path d="M48 28L66 60H30Z" fill="#ffe680" opacity=".85"/><path d="M48 10v18M14 30l16 30M82 30L66 60M30 60l18 26 18-26" fill="none" stroke="#a87a10" stroke-width="2" stroke-linejoin="round"/>' + txt("archivo", "20", 15, "#6a4600", { x: 48, y: 52, a: "m" }), G("dd", id, "#ffe680", "#c8891a")); }],
      ["Fight", function (id) { return sticker(id, 3, '<g transform="rotate(45 48 48)"><path d="M48 8l7 10v44H41V18z" fill="#000" opacity=".28" transform="translate(3 3)"/><path d="M48 8l7 10v44H41V18z" fill="url(#bl' + id + ')"/><path d="M48 12v50" stroke="#fff" stroke-width="2" opacity=".6"/><rect x="30" y="62" width="36" height="8" rx="4" fill="#f0c14a"/><rect x="43.5" y="70" width="9" height="18" rx="3" fill="#6a3a1a"/></g><path d="M20 24l4 6 6 4-6 4-4 6-4-6-6-4 6-4z" fill="#ffe680"/>', G("bl", id, "#f2f4fa", "#8a94b0")); }]
    ],
    ringout: [
      ["Steer", function (id) { return sticker(id, 1, '<circle cx="48" cy="50" r="30" fill="#2a1418" stroke="#f0b429" stroke-width="4"/><circle cx="48" cy="50" r="14" fill="#ff4d4d" stroke="#fff4e8" stroke-width="3"/>'); }],
      ["Dash", function (id) { return sticker(id, 2, '<circle cx="48" cy="50" r="28" fill="#ff4d4d" stroke="#fff4e8" stroke-width="4"/><path d="M34 50h22l-6-8m6 8l-6 8" fill="none" stroke="#fff4e8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M58 38l12 12-12 12" fill="none" stroke="#ffe08a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'); }],
      ["Ring out", function (id) { return sticker(id, 3, '<circle cx="48" cy="54" r="28" fill="#c4b49a" stroke="#6a5344" stroke-width="5"/><circle cx="62" cy="40" r="12" fill="#3aa0ff"/><path d="M18 28L8 18M22 22L16 10" stroke="#ffe08a" stroke-width="4" stroke-linecap="round"/>'); }]
    ],
    charades: [
      ["Act it out", function (id) { return sticker(id, 1, '<circle cx="48" cy="40" r="15" fill="#fbf3e4"/><path d="M30 88V66c0-10 8-16 18-16s18 6 18 16v22z" fill="#fbf3e4"/><path d="M30 70h36M30 78h36" stroke="#3a0d2e" stroke-width="4"/><path d="M32 58C20 50 18 36 26 24" fill="none" stroke="#fbf3e4" stroke-width="8" stroke-linecap="round"/><path d="M64 58c12-4 20-12 24-22" fill="none" stroke="#fbf3e4" stroke-width="8" stroke-linecap="round"/><path d="M32 28C34 16 62 14 66 26c-6 4-26 6-34 2z" fill="#c4213f"/>'); }],
      ["Got it", function (id) { return sticker(id, 2, '<circle cx="48" cy="48" r="32" fill="#000" opacity=".25" transform="translate(2 4)"/><circle cx="48" cy="48" r="32" fill="url(#ck' + id + ')"/>' +
'<path d="M33 49l11 11 20-23" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>', G("ck", id, "#6bdc7a", "#1f9a3a")); }],
      ["Beat the clock", function (id) { return sticker(id, 3, '<circle cx="48" cy="52" r="32" fill="#2a0a22"/><circle cx="48" cy="52" r="32" fill="none" stroke="#5a3a10" stroke-width="9"/><circle cx="48" cy="52" r="32" fill="none" stroke="url(#rg' + id + ')" stroke-width="7"/><path d="M48 20a32 32 0 0 1 30 42" fill="none" stroke="#7a5410" stroke-width="7"/>' +
'<rect x="42" y="10" width="12" height="10" rx="3" fill="url(#rg' + id + ')"/>' + txt("russo", "60", 26, "#fff3f9", { x: 48, y: 61, a: "m" }), G("rg", id, "#fff09a", "#e8a800")); }]
    ],
    punchline: [
      ["Write", function (id) { return sticker(id, 1, '<rect x="16" y="18" width="64" height="52" rx="8" fill="#fff6ea"/><path d="M26 34h44M26 48h28" stroke="#6a1830" stroke-width="5" stroke-linecap="round"/><rect x="38" y="62" width="20" height="16" rx="4" fill="#f0b429"/>'); }],
      ["Vote", function (id) { return sticker(id, 2, '<rect x="10" y="22" width="34" height="52" rx="8" fill="#fff6ea"/><rect x="52" y="22" width="34" height="52" rx="8" fill="#fff6ea"/><path d="M18 40h18M60 40h18" stroke="#6a1830" stroke-width="4" stroke-linecap="round"/><circle cx="48" cy="78" r="8" fill="#5ee0d0"/>'); }],
      ["Reveal", function (id) { return sticker(id, 3, '<rect x="14" y="28" width="68" height="44" rx="8" fill="#fff6ea"/><path d="M24 46h48" stroke="#6a1830" stroke-width="5" stroke-linecap="round"/><path d="' + starPath(48, 18, 12, 5) + '" fill="#f0b429"/>'); }]
    ],
    priorities: [
      ["See five", function (id) { return sticker(id, 1, '<rect x="18" y="16" width="60" height="14" rx="4" fill="#f4f0e4"/><rect x="18" y="36" width="60" height="14" rx="4" fill="#d8fff8"/><rect x="18" y="56" width="60" height="14" rx="4" fill="#ffe7a8"/><circle cx="28" cy="23" r="5" fill="#e8b84a"/><circle cx="28" cy="43" r="5" fill="#e8b84a"/><circle cx="28" cy="63" r="5" fill="#e8b84a"/>'); }],
      ["Rank them", function (id) { return sticker(id, 2, '<rect x="16" y="18" width="64" height="60" rx="8" fill="#f4f0e4"/><path d="M28 34h40M28 48h32M28 62h24" stroke="#1a6a62" stroke-width="5" stroke-linecap="round"/><path d="M68 28v12M68 40l-6-6M68 40l6-6" fill="none" stroke="#e8b84a" stroke-width="3" stroke-linecap="round"/>'); }],
      ["Lock in", function (id) { return sticker(id, 3, '<rect x="22" y="28" width="52" height="40" rx="8" fill="#e8b84a"/><path d="M34 48l8 8 16-18" fill="none" stroke="#1a1408" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'); }]
    ],
    mole: [
      ["Peek", function (id) { return sticker(id, 1, '<rect x="18" y="16" width="60" height="64" rx="8" fill="#f7f3e8"/><path d="M28 34h40M28 48h28" stroke="#1a2438" stroke-width="5" stroke-linecap="round"/><circle cx="48" cy="68" r="8" fill="#f5b841"/>'); }],
      ["Clue", function (id) { return sticker(id, 2, '<rect x="12" y="20" width="72" height="56" rx="8" fill="#f7f3e8"/><path d="M22 38h52M22 52h34" stroke="#1a2438" stroke-width="5" stroke-linecap="round"/><circle cx="70" cy="28" r="8" fill="#2ecc71"/>'); }],
      ["Vote", function (id) { return sticker(id, 3, '<circle cx="48" cy="48" r="28" fill="#f7f3e8"/><circle cx="48" cy="48" r="16" fill="none" stroke="#e5484d" stroke-width="6"/><circle cx="48" cy="48" r="6" fill="#e5484d"/>'); }]
    ],
    doodle: [
      ["Write", function (id) { return sticker(id, 1, '<g transform="rotate(-6 48 50)"><rect x="16" y="18" width="62" height="62" rx="6" fill="#000" opacity=".3" transform="translate(2 3)"/><rect x="16" y="18" width="62" height="62" rx="6" fill="#fff8ec"/><path d="M26 36h42M26 48h30" stroke="#ff6b9d" stroke-width="5" stroke-linecap="round"/></g>' + '<g transform="translate(66 62) rotate(40) scale(.17)">' + drPencil(0, 0, 0, 1) + "</g>"); }],
      ["Draw", function (id) { return sticker(id, 2, '<g transform="rotate(5 48 50)"><rect x="14" y="16" width="66" height="66" rx="6" fill="#000" opacity=".3" transform="translate(2 3)"/><rect x="14" y="16" width="66" height="66" rx="6" fill="#fff8ec"/></g>' + drCat(46, 54, 0.26)); }],
      ["Reveal", function (id) { return sticker(id, 3, '<rect x="8" y="30" width="26" height="34" rx="4" fill="#fff8ec" transform="rotate(-8 21 47)"/><rect x="36" y="26" width="26" height="40" rx="4" fill="#fff8ec"/><rect x="64" y="30" width="26" height="34" rx="4" fill="#fff8ec" transform="rotate(8 77 47)"/>' + drCat(49, 48, 0.1) + '<path d="' + starPath(48, 18, 13, 6) + '" fill="#ffd23f" stroke="#b8860b" stroke-width="1.6" stroke-linejoin="round"/>'); }]
    ],
    wtj: [
      ["Peek", function (id) { return sticker(id, 1, '<g transform="rotate(-10 40 50)"><rect x="16" y="18" width="46" height="64" rx="6" fill="#000" opacity=".3" transform="translate(3 4)"/><rect x="16" y="18" width="46" height="64" rx="6" fill="#fff8e8"/><rect x="20" y="22" width="38" height="56" rx="4" fill="url(#wb' + id + ')"/><path d="' + wjs(39, 50, 12) + '" fill="url(#wg' + id + ')"/></g><path d="M50 56c0-6 10-6 10 0v14c6-4 12 0 12 6c0 8-6 14-16 14c-10 0-16-6-16-14V62c0-4 4-6 7-4z" fill="#f2c89a" stroke="#b8845a" stroke-width="2" stroke-linejoin="round"/>', lin2("wb", id, "#2a4aa8", "#0e1c4a") + goldG("wg", id)); }],
      ["Talk", function (id) { return sticker(id, 2, '<path d="M14 22h50a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8H36l-12 10v-10h-10a8 8 0 0 1-8-8V30a8 8 0 0 1 8-8z" fill="#000" opacity=".3" transform="translate(2 3)"/><path d="M14 22h50a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8H36l-12 10v-10h-10a8 8 0 0 1-8-8V30a8 8 0 0 1 8-8z" fill="#fff8e8"/>' + txt("titan", "?", 28, "#1d3a8a", { x: 39, y: 52, a: "m" }) + '<g transform="rotate(10 66 62)"><rect x="52" y="40" width="30" height="42" rx="4" fill="#fff8e8" stroke="#d9c59a" stroke-width="2"/><rect x="55" y="43" width="24" height="36" rx="3" fill="url(#wb' + id + ')"/><path d="' + wjs(67, 61, 8) + '" fill="url(#wg' + id + ')"/></g>', lin2("wb", id, "#2a4aa8", "#0e1c4a") + goldG("wg", id)); }],
      ["Reveal", function (id) { return sticker(id, 3, '<g transform="rotate(-14 30 52)"><rect x="16" y="26" width="32" height="46" rx="4" fill="#fff8e8" stroke="#d9c59a" stroke-width="2"/><rect x="19" y="29" width="26" height="40" rx="3" fill="url(#wb' + id + ')"/><path d="' + wjs(32, 49, 8) + '" fill="url(#wg' + id + ')"/></g><g transform="rotate(12 70 52)"><rect x="54" y="26" width="32" height="46" rx="4" fill="#fff8e8" stroke="#d9c59a" stroke-width="2"/><rect x="57" y="29" width="26" height="40" rx="3" fill="url(#wb' + id + ')"/><path d="' + wjs(70, 49, 8) + '" fill="url(#wg' + id + ')"/></g><g transform="translate(0 -4)"><rect x="30" y="14" width="36" height="52" rx="5" fill="#000" opacity=".3" transform="translate(2 3)"/><rect x="30" y="14" width="36" height="52" rx="5" fill="#fff8e8" stroke="#f2c14e" stroke-width="2.5"/><circle cx="48" cy="36" r="13" fill="#1d3a8a"/><path d="' + wjs(48, 36, 10) + '" fill="url(#wg' + id + ')"/>' + txt("archivo", "JEWISH", 9, "#1d3a8a", { x: 48, y: 60, a: "m" }) + '</g>', lin2("wb", id, "#2a4aa8", "#0e1c4a") + goldG("wg", id)); }]
    ],
    vault: [
      ["Flip & split", function (id) { return sticker(id, 1, '<polygon points="22,68 32,48 54,48 44,68" fill="#b98a2b" stroke="#ffe399" stroke-width="2"/><polygon points="48,68 58,48 80,48 70,68" fill="#d9a638" stroke="#ffe399" stroke-width="2"/><polygon points="34,48 44,26 66,26 56,48" fill="#e8b84a" stroke="#fff4cc" stroke-width="2.5"/>'); }],
      ["Stay or bail", function (id) { return sticker(id, 2, '<rect x="14" y="28" width="31" height="40" rx="8" fill="#122921" stroke="#38d39f" stroke-width="3"/><rect x="51" y="28" width="31" height="40" rx="8" fill="#e8b84a" stroke="#fff4cc" stroke-width="3"/>' + txt("archivo", "STAY", 10, "#38d39f", { x: 29.5, y: 52, a: "m" }) + txt("archivo", "BAIL", 10, "#0d0f14", { x: 66.5, y: 52, a: "m" })); }],
      ["Dodge traps", function (id) { return sticker(id, 3, '<line x1="16" y1="24" x2="80" y2="72" stroke="#ff4d5a" stroke-width="5" stroke-linecap="round"/><line x1="16" y1="72" x2="80" y2="24" stroke="#ff4d5a" stroke-width="5" stroke-linecap="round"/><circle cx="48" cy="48" r="10" fill="#ff4d5a" stroke="#fff" stroke-width="2.5"/>'); }]
    ],
    wagers: [
      ["Guess", function (id) { return sticker(id, 1, '<rect x="16" y="22" width="64" height="52" rx="8" fill="#0c2340" stroke="#f5c518" stroke-width="3"/>' + txt("anton", "42", 28, "#ffe58a", { x: 48, y: 56, a: "m" })); }],
      ["Bet", function (id) { return sticker(id, 2, '<rect x="12" y="28" width="72" height="40" rx="8" fill="#0a4d2c" stroke="#f5c518" stroke-width="3"/><circle cx="34" cy="48" r="10" fill="#f5c518"/><circle cx="62" cy="48" r="10" fill="#fff6dc"/>'); }],
      ["Cash in", function (id) { return sticker(id, 3, '<rect x="18" y="24" width="60" height="48" rx="8" fill="#c9a227"/><path d="M32 48l10 10 22-24" fill="none" stroke="#1a1408" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'); }]
    ],
    blitz: [
      ["Roll a letter", function (id) { return sticker(id, 1, '<circle cx="48" cy="50" r="32" fill="#1a2030" stroke="#f5b82e" stroke-width="4"/>' + txt("anton", "B", 40, "#f5b82e", { x: 48, y: 64, a: "m" })); }],
      ["Beat the clock", function (id) { return sticker(id, 2, '<circle cx="48" cy="52" r="30" fill="#0d111a" stroke="#f5b82e" stroke-width="4"/><rect x="42" y="12" width="12" height="8" rx="2" fill="#f5b82e"/><path d="M48 52V30" stroke="#ff5a5f" stroke-width="5" stroke-linecap="round"/><path d="M48 52l12 7" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>'); }],
      ["Cancel dupes", function (id) { return sticker(id, 3, '<rect x="16" y="18" width="64" height="60" rx="6" fill="#ffffff"/><path d="M26 34h44M26 48h34M26 62h40" stroke="#1c2436" stroke-width="4" stroke-linecap="round"/><path d="M18 70L78 26" stroke="#ff5a5f" stroke-width="6" stroke-linecap="round"/>'); }]
    ],
    ridgefire: [
      ["Hold sideways", function (id) { return sticker(id, 1, '<g transform="rotate(-90 48 50)"><rect x="30" y="12" width="36" height="70" rx="7" fill="#000" opacity=".3" transform="translate(2 3)"/><rect x="30" y="12" width="36" height="70" rx="7" fill="#1b2238" stroke="#c9ced8" stroke-width="2.5"/><rect x="34" y="19" width="28" height="54" rx="3" fill="#142a5a"/><circle cx="44" cy="46" r="6" fill="#ff9f43"/><circle cx="55" cy="40" r="3.5" fill="#2aa6e0"/><circle cx="57" cy="52" r="4.5" fill="#f04a3a"/></g>' + '<path d="M22 80A34 34 0 0 0 74 80" fill="none" stroke="#ffd27a" stroke-width="5" stroke-linecap="round"/><path d="M72 70l6 12-13 2z" fill="#ffd27a"/>'); }],
      ["Run and shoot", function (id) { return sticker(id, 2, '<ellipse cx="40" cy="82" rx="26" ry="5" fill="#000" opacity=".3"/>' + '<g transform="translate(0 4)">' + rfScout(36, 78, 0.62, "#ff6a3d", "#b83a18") + '</g>' + rfMuzzle(70, 33, 0.55, 0) + rfBullets(76, 33, 8, 0, 2, "#fff3b0")); }],
      ["Beat the boss", function (id) { return sticker(id, 3, '<g transform="translate(50 84)">' + rfBoss(0, 0, 0.2) + '</g>' + '<circle cx="50" cy="30" r="14" fill="none" stroke="#ff5a6e" stroke-width="3"/><circle cx="50" cy="30" r="5" fill="#ff5a6e"/><path d="M50 8v8M50 44v8M28 30h8M64 30h8" stroke="#ff5a6e" stroke-width="3" stroke-linecap="round"/>'); }]
    ],
    dialin: [
      ["Peek the wedge", function (id) {
        return sticker(id, 1, '<path d="M14 74A34 34 0 0 1 82 74" fill="none" stroke="#243044" stroke-width="16" stroke-linecap="butt"/><path d="M14 74A34 34 0 0 1 48 40" fill="none" stroke="#3ecfb8" stroke-width="12"/><path d="M48 40A34 34 0 0 1 82 74" fill="none" stroke="#ff7a59" stroke-width="12"/><path d="M28 70A22 22 0 0 1 58 48L52 58A12 12 0 0 0 36 70Z" fill="#7aa2ff"/><path d="M36 68A16 16 0 0 1 54 52L50 60A8 8 0 0 0 40 68Z" fill="#3ecfb8"/><path d="M42 66A10 10 0 0 1 50 56L48 62A4 4 0 0 0 44 66Z" fill="#ffe08a"/><path d="M48 74L62 46" stroke="#1a1408" stroke-width="6" stroke-linecap="round"/><path d="M48 74L62 46" stroke="#f0b429" stroke-width="3" stroke-linecap="round"/><circle cx="48" cy="74" r="5" fill="#f0b429" stroke="#1a1408" stroke-width="2"/>');
      }],
      ["Give a clue", function (id) {
        return sticker(id, 2, '<rect x="16" y="28" width="64" height="40" rx="12" fill="#000" opacity=".28" transform="translate(2 4)"/><rect x="16" y="28" width="64" height="40" rx="12" fill="#f6f1e6"/><path d="M40 68l8 12 8-12z" fill="#f6f1e6"/><path d="M28 42h28M28 52h18" stroke="#5b4bdb" stroke-width="4" stroke-linecap="round"/><circle cx="70" cy="30" r="10" fill="#f0b429"/><path d="M66 30h8M70 26v8" stroke="#1a1408" stroke-width="2.4" stroke-linecap="round"/>');
      }],
      ["Slide to score", function (id) {
        return sticker(id, 3, '<path d="M12 72A36 36 0 0 1 84 72" fill="none" stroke="#243044" stroke-width="14"/><path d="M18 70A30 30 0 0 1 48 42" fill="none" stroke="#3ecfb8" stroke-width="8"/><path d="M48 42A30 30 0 0 1 78 70" fill="none" stroke="#ff7a59" stroke-width="8"/><path d="M48 72L30 40" stroke="#f0b429" stroke-width="5" stroke-linecap="round"/><circle cx="30" cy="40" r="6" fill="#4dabf7" stroke="#12161f" stroke-width="2"/><circle cx="62" cy="46" r="5" fill="#f783ac" stroke="#12161f" stroke-width="2"/><circle cx="48" cy="72" r="5" fill="#f0b429" stroke="#1a1408" stroke-width="2"/><path d="M40 58A8 8 0 0 1 52 52L50 58A4 4 0 0 0 44 62Z" fill="#ffe08a"/>');
      }]
    ]
  };
  /* Who's the Jew? sticker helpers: a Star of David path and a back gradient. */
  function wjs(cx, cy, R) {
    var d = "", t, i, a;
    for (t = 0; t < 2; t++) for (i = 0; i < 3; i++) {
      a = -Math.PI / 2 + t * Math.PI / 3 + i * 2 * Math.PI / 3;
      d += (i ? "L" : "M") + (cx + Math.cos(a) * R).toFixed(1) + " " + (cy + Math.sin(a) * R).toFixed(1);
    }
    return d + "Z";
  }
  function lin2(id, n, a, b) { return '<linearGradient id="' + id + n + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>'; }

  function steps(id) {
    var s = STEPS[id] || [], out = [], i;
    for (i = 0; i < s.length; i++) out.push({ pic: s[i][1](id + "p" + i), label: s[i][0] });
    return out;
  }

  /* ---------- what each menu shows ---------- */
  /* href: what Play opens (the same page the home tile used to open).
     accent / ink / base: the menu's button color, its text, and the page. */
  var META = {
    trivia: { href: "companions/trivia/index.html", accent: "#ffc93c", ink: "#2a1646", base: "#14062e" },
    roadtrip: { href: "companions/roadtrip/index.html", accent: "#ffe56a", ink: "#1a1408", base: "#0c1220" },
    wheel: { href: "companions/wheel/index.html", accent: "#f5c518", ink: "#2a1646", base: "#1a0626" },
    close: { href: "companions/close/index.html", accent: "#ff9f1c", ink: "#2a1608", base: "#062b35" },
    survey: { href: "companions/survey/index.html", accent: "#f0c14a", ink: "#1a1408", base: "#071433" },
    blockbuster: { href: "companions/blockbuster/index.html", accent: "#f5c518", ink: "#0a1224", base: "#040922" },
    take5tv: { href: "companions/take5tv/index.html", accent: "#ffd84a", ink: "#7a0a1c", base: "#5a0c18" },
    words: { href: "companions/words/index.html", accent: "#ffd54a", ink: "#1a2c70", base: "#0f1e4a" },
    halls: { href: "companions/halls/index.html", accent: "#e8b84a", ink: "#1b2412", base: "#0a1c11" },
    dungeons: { href: "companions/dungeons/index.html", accent: "#f0c14a", ink: "#2a1608", base: "#140c1c", credit: "Caleb" },
    ringout: { href: "companions/ringout/index.html", accent: "#f0b429", ink: "#2a1608", base: "#12080c" },
    charades: { href: "companions/charades/index.html", accent: "#ffd54a", ink: "#3a0d2e", base: "#3a0d2e" },
    doodle: { href: "companions/doodle/index.html", accent: "#ffd23f", ink: "#2a1a08", base: "#1d0f33" },
    punchline: { href: "companions/punchline/index.html", accent: "#f0b429", ink: "#2a1608", base: "#16080e" },
    priorities: { href: "companions/priorities/index.html", accent: "#e8b84a", ink: "#1a1408", base: "#0c1a1c" },
    mole: { href: "companions/mole/index.html", accent: "#f5b841", ink: "#1a1408", base: "#0d111a" },
    wtj: { href: "companions/wtj/index.html", accent: "#f2c14e", ink: "#14204a", base: "#0b1430" },
    ridgefire: { href: "companions/ridgefire/index.html", accent: "#ff9f43", ink: "#2a1608", base: "#070d22" },
    vault: { href: "companions/vault/index.html", accent: "#e8b84a", ink: "#0d0f14", base: "#0d0f14" },
    dialin: { href: "companions/dialin/index.html", accent: "#f0b429", ink: "#1a1408", base: "#12161f" },
    blitz: { href: "companions/blitz/index.html", accent: "#f5b82e", ink: "#0d111a", base: "#0d111a" },
    wagers: { href: "companions/wagers/index.html", accent: "#f5c518", ink: "#1a1408", base: "#071428" }
  };
  function meta(id) { return META[id] || null; }
  function has(id) { return !!SCENES[id]; }

  function html(id, ctx) {
    var make = SCENES[id];
    if (!make) return "";
    cur = id;
    var c = ctx && CROP[id] && CROP[id][ctx], st;
    if (c) {
      st = "left:" + (-c[0] / c[2] * 100) + "%;width:" + (1600 / c[2] * 100) + "%;padding-top:" + (900 / c[2] * 100) + "%;margin-top:" + (-c[1] / c[2] * 100) + "%;top:0";
    } else st = "left:0;top:0;width:100%;padding-top:56.25%;margin-top:0";
    return '<div class="gt gt-' + id + '" style="background:' + STAGE_BASE[id] + '" aria-hidden="true"><div class="gt-s' + (c ? "" : " gt-s-tv") + '" style="' + st + '">' + make() + "</div></div>";
  }

  /* Pause the loops of scenes that are off screen (phones keep eight on one
     page) and when the player asks the system for less motion. */
  function watch(box) {
    var still = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var list = (box || document).querySelectorAll(".gt"), i;
    if (!list.length) return;
    if (!root.IntersectionObserver) { if (still) for (i = 0; i < list.length; i++) list[i].className += " is-still"; return; }
    var io = new root.IntersectionObserver(function (entries) {
      var k, el, off;
      for (k = 0; k < entries.length; k++) {
        el = entries[k].target;
        off = still || !entries[k].isIntersecting;
        el.className = el.className.replace(/\s*is-still/g, "") + (off ? " is-still" : "");
      }
    }, { threshold: 0.01 });
    for (i = 0; i < list.length; i++) io.observe(list[i]);
  }

  root.GnTeaser = { html: html, has: has, icon: icon, steps: steps, meta: meta, watch: watch, ids: function () { var o = [], k; for (k in SCENES) if (SCENES.hasOwnProperty(k)) o.push(k); return o; } };
})(window);
