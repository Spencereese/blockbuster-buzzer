/* Game menu kit: icons, a looping animated teaser for each game, and the
   three-picture "how to play" strip. Shared by the phone home (hub.js), the
   phone game menu (menu.html) and the TV picker (tv-picker.js), so ES5 only
   (Chromium 65), no grid or clamp. The animations are in gn-teaser.css and
   only move transform and opacity.

   GnTeaser.html(id)    the animated scene as markup (a .gt box that fills its parent)
   GnTeaser.icon(name)  a 24x24 inline svg (currentColor)
   GnTeaser.steps(id)   [{ icon, label }, x3] for the how-to-play strip
   GnTeaser.meta(id)    { href, players, mins } the menu shows as chips
   Scenes are drawn on a 100 x 50 unit stage; every size below is in those units. */
(function (root) {
  "use strict";

  /* ---------- icons (24x24, filled or stroked with currentColor) ---------- */
  var S = ' fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"';
  var ICONS = {
    play: '<path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z"/>',
    people: '<circle cx="9" cy="8" r="3.3"/><path d="M2.5 19.5c0-3.7 2.9-6.2 6.5-6.2s6.5 2.5 6.5 6.2z"/><circle cx="17.2" cy="9" r="2.6"/><path d="M16.6 13.3c3 .1 5 2.1 5 5.4h-4.1c0-2-.4-3.9-.9-5.4z"/>',
    clock: '<circle cx="12" cy="12" r="8.6"' + S + '/><path d="M12 7v5.2l3.2 2"' + S + '/>',
    help: '<circle cx="12" cy="12" r="9.2"' + S + '/><path d="M9.2 9.5a2.9 2.9 0 1 1 4.4 2.5c-1 .6-1.6 1.2-1.6 2.3"' + S + '/><circle cx="12" cy="17.4" r="1.4"/>',
    back: '<path d="M14.5 5.5 8 12l6.5 6.5"' + S.replace("2.3", "2.8") + '/>',
    heart: '<path d="M12 20.6s-8.2-4.8-8.2-10.8A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 8.2 2.6c0 6-8.2 10.8-8.2 10.8z"/>',
    heartline: '<path d="M12 20.6s-8.2-4.8-8.2-10.8A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 8.2 2.6c0 6-8.2 10.8-8.2 10.8z"' + S + '/>',
    sound: '<path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4z"/><path d="M15.6 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11"' + S + '/>',
    mute: '<path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"' + S + '/>',
    tv: '<rect x="3" y="4.5" width="18" height="12.5" rx="2"' + S + '/><path d="M8 20h8"' + S + '/>',
    spin: '<path d="M20 12a8 8 0 1 1-2.5-5.8"' + S + '/><path d="M20.4 3.6v5.1h-5.1"' + S + '/>',
    letter: '<rect x="3.6" y="3.6" width="16.8" height="16.8" rx="3.6"' + S + '/><path d="M8.4 16.6 12 7.6l3.6 9M9.7 13.7h4.6"' + S + '/>',
    bulb: '<path d="M12 3.2a6 6 0 0 0-3.4 10.9c.6.5.9 1.1.9 1.8v.7h5v-.7c0-.7.3-1.3.9-1.8A6 6 0 0 0 12 3.2z"/><path d="M9.6 19h4.8M10.5 21.2h3"' + S + '/>',
    hash: '<path d="M9.5 4 7.7 20M16.3 4 14.5 20M4.5 9h15.5M4 15h15.5"' + S + '/>',
    target: '<circle cx="12" cy="12" r="8.8"' + S + '/><circle cx="12" cy="12" r="4.6"' + S + '/><circle cx="12" cy="12" r="1.4"/>',
    stop: '<circle cx="12" cy="12" r="8.8"' + S + '/><path d="M5.8 18.2 18.2 5.8"' + S + '/>',
    cards: '<rect x="3.6" y="6.4" width="10.4" height="13.6" rx="2"' + S + ' transform="rotate(-12 8.8 13.2)"/><rect x="10" y="4" width="10.4" height="13.6" rx="2" transform="rotate(10 15.2 10.8)"/>',
    bull: '<path transform="translate(12 12.6) scale(1.65)" d="M-6 -2 -10 -8 -4 -5Q0 -6 4 -5L10 -8 6 -2Q6 6 0 7Q-6 6 -6 -2Z"/>',
    buzzer: '<path d="M3.6 18h16.8v2.6H3.6z"/><path d="M6 18a6 6 0 0 1 12 0z"/><path d="M12 5.2V3M5.6 7.6 4 6M18.4 7.6 20 6"' + S + '/>',
    trophy: '<path d="M7 4h10v5.2a5 5 0 0 1-10 0z"/><path d="M7 5.5H4v1.6a3.6 3.6 0 0 0 3.3 3.6M17 5.5h3v1.6a3.6 3.6 0 0 1-3.3 3.6"' + S + '/><path d="M10.8 14.2h2.4v3h-2.4zM8 20.4c0-1.3 1-2.2 2.3-2.2h3.4c1.3 0 2.3.9 2.3 2.2z"/>',
    film: '<rect x="3.4" y="9.6" width="17.2" height="11" rx="1.8"' + S + '/><path d="M3.4 9.6 4.9 4.6l15.2 1.8-.6 3.2M8 5.1l2 4.5M13 5.7l2 3.9"' + S + '/>',
    speech: '<path d="M4.4 4.6h15.2a1.7 1.7 0 0 1 1.7 1.7v8.6a1.7 1.7 0 0 1-1.7 1.7h-7.7L7 21v-4.4H4.4a1.7 1.7 0 0 1-1.7-1.7V6.3a1.7 1.7 0 0 1 1.7-1.7z"/>',
    door: '<path d="M5 21V10.2a7 7 0 0 1 14 0V21z"' + S + '/><circle cx="15.2" cy="14.4" r="1.2"/>',
    d20: '<path d="M12 2.6 20.4 7.5v9L12 21.4 3.6 16.5v-9z"' + S + '/><path d="M12 7.4l4.2 7.4H7.8zM12 2.6v4.8M3.6 7.5l4.2 7.3M20.4 7.5l-4.2 7.3M7.8 14.8 12 21.4l4.2-6.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
    sword: '<path d="M20.6 3.4v5.1L10.4 18.7l-5.1-5.1z"/><path d="M4.6 15.4l4 4M3 21l3.4-3.4"' + S + '/>',
    shield: '<path d="M12 3 20 6v5.8c0 4.6-3.3 7.9-8 9.6-4.7-1.7-8-5-8-9.6V6z"/>',
    ghost: '<path d="M12 3.4c-4.4 0-7 3.5-7 7.7V20.4l2.3-1.8 2.4 1.8 2.3-1.8 2.3 1.8 2.4-1.8 2.3 1.8V11.1c0-4.2-2.6-7.7-7-7.7z"/><circle cx="9.3" cy="10.8" r="1.5" fill="#000" fill-opacity=".6"/><circle cx="14.7" cy="10.8" r="1.5" fill="#000" fill-opacity=".6"/>',
    fork: '<path d="M12 21v-7.5M12 13.5c0-4.4-6-3.8-6-8M12 13.5c0-4.4 6-3.8 6-8"' + S + '/><path d="M3.6 7l2.4-3.6L8.4 7M15.6 7 18 3.4 20.4 7"' + S.replace("2.3", "2") + '/>'
  };
  function icon(name, cls) {
    return '<svg class="gi gi-' + name + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">' + (ICONS[name] || "") + "</svg>";
  }

  /* ---------- what each menu shows ---------- */
  /* href: what Play opens (the same page the home tile used to open).
     accent / ink / base: the menu's button color, its text, and the page. */
  var META = {
    trivia: { href: "companions/trivia/index.html", accent: "#ffd23f", ink: "#2a1646", base: "#170c26" },
    wheel: { href: "companions/wheel/index.html", accent: "#f5c518", ink: "#2a1646", base: "#130a24" },
    close: { href: "companions/close/index.html", accent: "#ff9f1c", ink: "#2a1608", base: "#0b1b2a" },
    blockbuster: { href: "companions/buzzer/index.html?host=1&tv=1", accent: "#f5c518", ink: "#0a1224", base: "#050814" },
    take5tv: { href: "companions/take5tv/index.html", accent: "#f2c431", ink: "#3a0c14", base: "#34090f" },
    words: { href: "companions/words/index.html", accent: "#f5c518", ink: "#1a2c70", base: "#0a1030" },
    halls: { href: "companions/halls/index.html", accent: "#e8b84a", ink: "#1b2412", base: "#101508" },
    dungeons: { href: "companions/dungeons/index.html", accent: "#f0c14a", ink: "#2a1608", base: "#120a1a", credit: "Caleb" }
  };
  var STEPS = {
    trivia: [["help", "Question"], ["buzzer", "Buzz in"], ["trophy", "Points"]],
    wheel: [["spin", "Spin"], ["letter", "Letter"], ["bulb", "Solve"]],
    close: [["hash", "Guess"], ["target", "Closest"], ["stop", "Don\u2019t go over"]],
    blockbuster: [["film", "Category"], ["buzzer", "Buzz"], ["speech", "Name one"]],
    take5tv: [["cards", "Pick"], ["people", "All reveal"], ["bull", "Dodge bulls"]],
    words: [["people", "Teams"], ["speech", "Clue"], ["bulb", "Guess"]],
    halls: [["ghost", "Catch"], ["fork", "Vote"], ["shield", "Boss"]],
    dungeons: [["door", "Explore"], ["d20", "Roll"], ["sword", "Fight"]]
  };
  function steps(id) {
    var s = STEPS[id] || [], out = [], i;
    for (i = 0; i < s.length; i++) out.push({ icon: s[i][0], label: s[i][1] });
    return out;
  }
  function meta(id) { return META[id] || null; }

  /* ---------- scene helpers ---------- */
  /* A layer: x, y, w in stage units; a = width / height of its drawing. */
  function L(cls, x, y, w, a, inner, extra) {
    return '<div class="gt-l ' + cls + '" style="left:' + x + "%;top:" + (y * 2) + "%;width:" + w + "%;height:" + (w * 2 / a) + "%;" + (extra || "") + '">' + inner + "</div>";
  }
  function svg(view, body) {
    return '<svg viewBox="' + view + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' + body + "</svg>";
  }
  function T(x, y, size, fill, text, extra) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="' + fill + '" text-anchor="middle" font-family="Outfit, Arial Black, Arial, sans-serif" font-weight="800"' + (extra || "") + ">" + text + "</text>";
  }
  function d(n, ms) { return "animation-delay:" + ms + "ms;"; }

  var BG = {
    trivia: "radial-gradient(ellipse at 50% 40%, #7a3a9a 0%, #3a1a5a 55%, #170c26 100%)",
    wheel: "radial-gradient(ellipse at 60% 50%, #5b2a86 0%, #2d1650 55%, #130a24 100%)",
    close: "radial-gradient(ellipse at 50% 55%, #1f7f86 0%, #15485a 55%, #0b1b2a 100%)",
    blockbuster: "radial-gradient(ellipse at 50% 30%, #1a3f86 0%, #0c1c42 55%, #050814 100%)",
    take5tv: "radial-gradient(ellipse at 50% 40%, #ffe98a 0%, #f2c431 60%, #d9a21a 100%)",
    words: "radial-gradient(ellipse at 50% 40%, #2f56c0 0%, #1a2c70 55%, #0a1030 100%)",
    halls: "radial-gradient(ellipse at 50% 55%, #4d7234 0%, #2a3c1c 55%, #101508 100%)",
    dungeons: "radial-gradient(ellipse at 50% 45%, #6a2f94 0%, #331a4c 55%, #120a1a 100%)"
  };

  /* ---------- the scenes ---------- */
  function wedges(cols, cx, cy, r) {
    var out = "", n = cols.length, i, a0, a1;
    for (i = 0; i < n; i++) {
      a0 = (i * 360 / n - 90) * Math.PI / 180; a1 = ((i + 1) * 360 / n - 90) * Math.PI / 180;
      out += '<path d="M' + cx + " " + cy + "L" + (cx + r * Math.cos(a0)).toFixed(2) + " " + (cy + r * Math.sin(a0)).toFixed(2) +
        "A" + r + " " + r + " 0 0 1 " + (cx + r * Math.cos(a1)).toFixed(2) + " " + (cy + r * Math.sin(a1)).toFixed(2) + 'Z" fill="' + cols[i] + '"/>';
    }
    return out;
  }
  function pegs(n, cx, cy, r, fill) {
    var out = "", i, a;
    for (i = 0; i < n; i++) { a = (i * 360 / n) * Math.PI / 180; out += '<circle cx="' + (cx + r * Math.cos(a)).toFixed(2) + '" cy="' + (cy + r * Math.sin(a)).toFixed(2) + '" r="1.7" fill="' + fill + '"/>'; }
    return out;
  }
  function coin(x, y, ms) {
    return L("gt-rise", x, y, 7, 1, svg("0 0 20 20", '<circle cx="10" cy="10" r="9" fill="#f5c518" stroke="#b8860b" stroke-width="1.5"/>' + T(10, 14.6, 12, "#7a4e00", "$")), d(0, ms));
  }

  var SCENES = {
    wheel: function () {
      var cols = ["#e23b3b", "#f5c518", "#2f7fd8", "#15101e", "#3aa55d", "#8b5cf6", "#e8508f", "#f07f22", "#2f7fd8", "#f5c518", "#14b8a6", "#e23b3b"];
      var w = svg("0 0 100 100", '<circle cx="50" cy="50" r="49" fill="#f5c518"/><circle cx="50" cy="50" r="45" fill="#2a1646"/>' + wedges(cols, 50, 50, 43) + pegs(12, 50, 50, 46.5, "#fff3c4") + '<circle cx="50" cy="50" r="9" fill="#2a1646" stroke="#f5c518" stroke-width="3"/>');
      var board = "", r, c, k = 0, txt = ["", "R", "", "A", "T", "", "S", "", "", "E"];
      for (r = 0; r < 2; r++) for (c = 0; c < 5; c++) {
        board += '<rect x="' + (2 + c * 17.6) + '" y="' + (2 + r * 16) + '" width="15" height="13.4" rx="2" fill="#f4f0e4"/>';
        if (txt[k]) board += '<g class="gt-tileon" style="animation-delay:' + (k * 260) + 'ms">' + T(2 + c * 17.6 + 7.5, 2 + r * 16 + 10.6, 10.5, "#2a1646", txt[k]) + "</g>";
        k++;
      }
      return L("gt-wheelspin", 38, 4, 42, 1, w) +
        L("", 55.5, 0.4, 7, 1, svg("0 0 20 20", '<path d="M3 2h14L10 18z" fill="#fff3c4" stroke="#b8860b" stroke-width="1.6" stroke-linejoin="round"/>')) +
        L("gt-floaty", 4, 15, 31, 2.75, svg("0 0 90 32.4", '<rect x="0" y="0" width="90" height="32.4" rx="4" fill="#0e7a46"/>' + board)) +
        coin(80, 32, 0) + coin(86, 30, 900) + coin(76, 36, 1700);
    },
    trivia: function () {
      function card(x, y, bg, shape, ms, fx, rot) {
        return L("gt-fly", x, y, 13, 0.8, svg("0 0 40 50", '<rect x="1" y="1" width="38" height="48" rx="5" fill="#fff"/><rect x="5" y="5" width="30" height="40" rx="3" fill="' + bg + '"/>' + shape), d(0, ms) + "--fx:" + fx + ";--r:" + rot + "deg;");
      }
      var tri = '<path d="M20 14 31 34H9z" fill="#fff"/>', dia = '<path d="M20 12 30 25 20 38 10 25z" fill="#fff"/>', cir = '<circle cx="20" cy="25" r="10" fill="#fff"/>', sq = '<rect x="11" y="16" width="18" height="18" rx="2" fill="#fff"/>';
      return L("gt-bob", 34, 0.5, 26, 1, svg("0 0 100 100", T(50, 82, 98, "#ffd23f", "?", ' stroke="#7a3a9a" stroke-width="5" paint-order="stroke"'))) +
        card(8, 8, "#e21b3c", tri, 0, "-180%", -9) + card(14, 28, "#1368ce", dia, 700, "-180%", 7) +
        card(66, 6, "#26890c", sq, 1400, "180%", 8) + card(72, 27, "#e8b100", cir, 2100, "180%", -7) +
        L("gt-ripple", 39, 31, 22, 1.6, svg("0 0 80 50", '<ellipse cx="40" cy="40" rx="34" ry="8" fill="none" stroke="#ff6b6b" stroke-width="3"/>')) +
        L("gt-press", 41, 30, 18, 1.2, svg("0 0 60 50", '<path d="M4 46h52v-6H4z" fill="#3a1a1a"/><path d="M10 40a20 20 0 0 1 40 0z" fill="#e23b3b"/><path d="M18 33a12 10 0 0 1 12-8" fill="none" stroke="#ff9a9a" stroke-width="3" stroke-linecap="round"/>'));
    },
    close: function () {
      var ruler = "", i;
      for (i = 0; i <= 44; i++) ruler += '<path d="M' + (4 + i * 2) + " " + (i % 5 === 0 ? 4 : 8) + "V14" + '" stroke="' + (i > 34 ? "#ff6b6b" : "#bfe9e4") + '" stroke-width="' + (i % 5 === 0 ? 1.4 : 0.9) + '" opacity=".75"/>';
      function pin(x, col, ms, h) {
        return L("gt-drop", x, 22, 6, 0.5, svg("0 0 30 60", '<path d="M15 24V58" stroke="' + col + '" stroke-width="4" stroke-linecap="round"/><circle cx="15" cy="15" r="13" fill="' + col + '" stroke="#fff" stroke-width="3"/>'), d(0, ms));
      }
      return L("gt-bob", 12, 2, 76, 7, svg("0 0 140 20", T(70, 17, 22, "rgba(255,255,255,.14)", "1,204", ' stroke="#bfe9e4" stroke-width=".9"'))) +
        L("", 4, 31, 92, 7, svg("0 0 100 15", '<rect x="2" y="12.5" width="96" height="1.6" rx=".8" fill="#bfe9e4" opacity=".6"/><rect x="73" y="12.2" width="25" height="2.2" rx="1" fill="#ff6b6b"/>' + ruler.replace(/V14/g, "V13"))) +
        pin(20, "#ff9f1c", 0) + pin(40, "#4aa8ff", 500) + pin(58, "#b685ff", 1000) +
        L("gt-pop", 33, 6, 18, 2.6, svg("0 0 70 28", '<rect x="1" y="1" width="68" height="26" rx="13" fill="#fff"/>' + T(35, 20, 17, "#15485a", "1,200")), d(0, 1500));
    },
    blockbuster: function () {
      var frames = "", i;
      for (i = 0; i < 20; i++) frames += '<rect x="' + (i * 20 + 3) + '" y="6" width="14" height="18" rx="1.5" fill="#2a3b66"/><rect x="' + (i * 20 + 5) + '" y="8" width="10" height="14" fill="' + (i % 3 === 0 ? "#f5c518" : i % 3 === 1 ? "#3a6fd6" : "#d8c9a3") + '" opacity=".55"/>' + '<rect x="' + (i * 20 + 3) + '" y="1.6" width="3" height="2.6" fill="#0b1226"/><rect x="' + (i * 20 + 11) + '" y="1.6" width="3" height="2.6" fill="#0b1226"/><rect x="' + (i * 20 + 3) + '" y="26" width="3" height="2.6" fill="#0b1226"/><rect x="' + (i * 20 + 11) + '" y="26" width="3" height="2.6" fill="#0b1226"/>';
      var beam = function (cls, x, rot) {
        return L(cls, x, 0, 30, 1.5, svg("0 0 60 40", '<defs><linearGradient id="gtb' + x + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6c0" stop-opacity=".55"/><stop offset="1" stop-color="#fff6c0" stop-opacity="0"/></linearGradient></defs><path d="M26 0h8l22 40H4z" fill="url(#gtb' + x + ')"/>'), "--r:" + rot + "deg;");
      };
      var stripe = '<div class="gt-l" style="left:-45%;top:58%;width:190%;height:30%;transform:rotate(-5deg);overflow:hidden"><div class="gt-scroll" style="width:200%;height:100%">' + svg("0 0 400 30", '<rect width="400" height="30" fill="#0b1226"/>' + frames) + "</div></div>";
      return beam("gt-sweep", 8, -10) + beam("gt-sweep gt-sweep2", 62, 10) + stripe +
        L("", 36, 8, 28, 1.25, svg("0 0 70 56", '<rect x="3" y="18" width="64" height="36" rx="3" fill="#15203c" stroke="#f5c518" stroke-width="2.5"/>' + T(35, 44, 15, "#f5c518", "ACTION"))) +
        L("gt-clap", 36, 4.2, 28, 5.5, svg("0 0 70 12", '<rect x="3" y="1" width="64" height="10" rx="2" fill="#f7f0d4"/><path d="M12 1l-6 10M28 1l-6 10M44 1l-6 10M60 1l-6 10" stroke="#15203c" stroke-width="5"/>'), "transform-origin:4% 100%;") +
        L("gt-twinkle", 20, 12, 5, 1, svg("0 0 20 20", '<path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" fill="#ffe56a"/>')) +
        L("gt-twinkle gt-tw2", 72, 16, 4, 1, svg("0 0 20 20", '<path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" fill="#ffe56a"/>'));
    },
    take5tv: function () {
      var nums = [5, 27, 55, 78, 104], hs = [2, 1, 7, 3, 5], xs = [10, 24, 38, 52, 66];
      var out = "", i, j, heads;
      for (i = 0; i < 5; i++) {
        heads = "";
        for (j = 0; j < Math.min(hs[i], 5); j++) heads += '<path transform="translate(' + (10 + j * 9) + ' 70) scale(.6)" d="M-6 -2 -10 -8 -4 -5Q0 -6 4 -5L10 -8 6 -2Q6 6 0 7Q-6 6 -6 -2Z" fill="#c8352e"/>';
        out += L("gt-deal", xs[i], 7, 15, 0.72, svg("0 0 60 84", '<rect x="1.5" y="1.5" width="57" height="81" rx="6" fill="#fffdf8" stroke="#9a0c22" stroke-width="3"/>' + T(30, 44, nums[i] > 99 ? 24 : 30, "#2a120c", nums[i]) + heads), d(0, i * 180) + "--dx:" + ((38 - xs[i]) / 15 * 100) + "%;--r:" + (i * 6 - 12) + "deg;");
      }
      return out + L("gt-wob", 40, 31, 12, 1, svg("0 0 20 20", '<path transform="translate(10 10.5) scale(.95)" d="M-6 -2 -10 -8 -4 -5Q0 -6 4 -5L10 -8 6 -2Q6 6 0 7Q-6 6 -6 -2Z" fill="#9a0c22"/>')) +
        L("gt-wob gt-wob2", 22, 34, 7, 1, svg("0 0 20 20", '<path transform="translate(10 10.5) scale(.95)" d="M-6 -2 -10 -8 -4 -5Q0 -6 4 -5L10 -8 6 -2Q6 6 0 7Q-6 6 -6 -2Z" fill="#c8352e"/>')) +
        L("gt-wob gt-wob3", 70, 34, 7, 1, svg("0 0 20 20", '<path transform="translate(10 10.5) scale(.95)" d="M-6 -2 -10 -8 -4 -5Q0 -6 4 -5L10 -8 6 -2Q6 6 0 7Q-6 6 -6 -2Z" fill="#c8352e"/>'));
    },
    words: function () {
      var letters = ["W", "O", "R", "D", "S"], back = ["?", "!", "?", "!", "?"], out = "", i;
      for (i = 0; i < 5; i++) {
        out += '<div class="gt-l gt-tile" style="left:' + (14 + i * 13.6) + "%;top:" + (12 * 2) + "%;width:12%;height:" + (24) + '%">' +
          '<div class="gt-tf" style="animation-delay:' + (i * 240) + 'ms">' + svg("0 0 40 40", '<rect x="1" y="1" width="38" height="38" rx="6" fill="#f5c518"/>' + T(20, 29, 26, "#1a2c70", letters[i])) + "</div>" +
          '<div class="gt-tb" style="animation-delay:' + (i * 240) + 'ms">' + svg("0 0 40 40", '<rect x="1" y="1" width="38" height="38" rx="6" fill="#e8508f"/>' + T(20, 29, 26, "#fff", back[i])) + "</div></div>";
      }
      return out +
        L("gt-floaty", 12, 33, 22, 2.4, svg("0 0 66 28", '<rect x="1" y="1" width="64" height="26" rx="13" fill="#e23b3b"/><circle cx="16" cy="14" r="6" fill="#fff"/><path d="M5 25c1-6 5-8 11-8s10 2 11 8z" fill="#fff"/>' + T(46, 20, 15, "#fff", "A"))) +
        L("gt-floaty gt-fl2", 66, 33, 22, 2.4, svg("0 0 66 28", '<rect x="1" y="1" width="64" height="26" rx="13" fill="#2f7fd8"/><circle cx="16" cy="14" r="6" fill="#fff"/><path d="M5 25c1-6 5-8 11-8s10 2 11 8z" fill="#fff"/>' + T(46, 20, 15, "#fff", "B"))) +
        L("gt-bob", 43, 31, 14, 1.4, svg("0 0 56 40", '<path d="M4 4h48a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H26l-10 8v-8H8a4 4 0 0 1-4-4z" fill="#fff"/>' + T(30, 25, 22, "#1a2c70", "...")));
    },
    halls: function () {
      function blob(x, col, ms, w) {
        return L("gt-hop", x, 20, w, 1, svg("0 0 24 24", '<path d="M12 3.4c-4.4 0-7 3.5-7 7.7V20.4l2.3-1.8 2.4 1.8 2.3-1.8 2.3 1.8 2.4-1.8 2.3 1.8V11.1c0-4.2-2.6-7.7-7-7.7z" fill="' + col + '"/><circle cx="9.3" cy="10.8" r="1.7" fill="#fff"/><circle cx="14.7" cy="10.8" r="1.7" fill="#fff"/><circle cx="9.5" cy="11" r=".8" fill="#1b2412"/><circle cx="14.9" cy="11" r=".8" fill="#1b2412"/>'), d(0, ms));
      }
      function torch(x, ms) {
        return L("", x, 14, 6, 0.5, svg("0 0 30 60", '<rect x="12" y="26" width="6" height="30" rx="2" fill="#5a3a1a"/>')) +
          L("gt-flame", x, 12, 6, 0.9, svg("0 0 30 34", '<path d="M15 2c6 8 11 12 11 20a11 11 0 0 1-22 0c0-5 3-7 5-11 1 3 2 4 4 4-1-5-1-9 2-13z" fill="#ffb02e"/><path d="M15 16c3 4 5 6 5 10a5 5 0 0 1-10 0c0-3 2-4 5-10z" fill="#fff3a8"/>'), d(0, ms));
      }
      return L("", 30, 3, 40, 0.95, svg("0 0 80 84", '<path d="M6 84V34a34 34 0 0 1 68 0v50H60V36a20 20 0 0 0-40 0v48z" fill="#2c3a1e" stroke="#7b8f5c" stroke-width="2"/>')) +
        L("gt-glow", 36, 8, 28, 1.1, svg("0 0 60 55", '<ellipse cx="30" cy="40" rx="26" ry="30" fill="#ffd979" opacity=".35"/>')) +
        torch(16, 0) + torch(78, 300) + blob(27, "#e8b84a", 0, 15) + blob(44, "#7ad0ff", 260, 17) + blob(62, "#ff8fb1", 520, 14) +
        L("gt-twinkle", 10, 4, 3, 1, svg("0 0 20 20", '<path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" fill="#fff3a8"/>')) +
        L("gt-twinkle gt-tw2", 88, 6, 3, 1, svg("0 0 20 20", '<path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" fill="#fff3a8"/>'));
    },
    dungeons: function () {
      function torch(x, ms) {
        return L("", x, 18, 5, 0.5, svg("0 0 30 60", '<rect x="12" y="24" width="7" height="32" rx="2" fill="#4a3320"/>')) +
          L("gt-flame", x - 0.5, 14.5, 6, 0.9, svg("0 0 30 34", '<path d="M15 2c6 8 11 12 11 20a11 11 0 0 1-22 0c0-5 3-7 5-11 1 3 2 4 4 4-1-5-1-9 2-13z" fill="#ff8a2e"/><path d="M15 16c3 4 5 6 5 10a5 5 0 0 1-10 0c0-3 2-4 5-10z" fill="#ffe9a0"/>'), d(0, ms));
      }
      return L("", 34, 3, 32, 0.9, svg("0 0 64 71", '<defs><linearGradient id="gtdoor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd979"/><stop offset="1" stop-color="#c0561e"/></linearGradient></defs><path d="M4 71V30a28 28 0 0 1 56 0v41z" fill="#1a0f26" stroke="#8a6ab0" stroke-width="2"/><path d="M12 71V31a20 20 0 0 1 40 0v40z" fill="url(#gtdoor)" opacity=".85"/>')) +
        L("gt-glow", 38, 6, 24, 1, svg("0 0 60 60", '<circle cx="30" cy="34" r="28" fill="#ffd979" opacity=".28"/>')) +
        torch(20, 0) + torch(76, 240) +
        L("gt-roll", 42, 22, 16, 1, svg("0 0 24 24", '<path d="M12 2 21 7.2v9.6L12 22 3 16.8V7.2z" fill="#f0c14a" stroke="#fff3c4" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 7.4l4.4 7.8H7.6zM12 2v5.4M3 7.2l4.6 8M21 7.2l-4.6 8M7.6 15.2 12 22l4.4-6.8" fill="none" stroke="#a87a10" stroke-width="1" stroke-linejoin="round"/>' + T(12, 14, 4.6, "#5a3a00", "20"))) +
        L("gt-twinkle", 12, 6, 3, 1, svg("0 0 20 20", '<path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" fill="#ffe7a8"/>')) +
        L("gt-twinkle gt-tw2", 86, 10, 3, 1, svg("0 0 20 20", '<path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" fill="#ffe7a8"/>'));
    }
  };

  function html(id) {
    var make = SCENES[id];
    if (!make) return "";
    return '<div class="gt gt-' + id + '" style="background:' + BG[id] + '" aria-hidden="true"><div class="gt-s">' + make() + "</div></div>";
  }
  function has(id) { return !!SCENES[id]; }

  /* Pause the loops of scenes that are off screen (phones keep eight on one
     page) and when the player asks the system for less motion. */
  function watch(box) {
    var still = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var list = (box || document).querySelectorAll(".gt"), i;
    if (!list.length) return;
    if (!root.IntersectionObserver) { if (still) for (i = 0; i < list.length; i++) list[i].className += " is-still"; return; }
    var io = new root.IntersectionObserver(function (entries) {
      var k, el;
      for (k = 0; k < entries.length; k++) {
        el = entries[k].target;
        var off = still || !entries[k].isIntersecting;
        el.className = el.className.replace(/\s*is-still/g, "") + (off ? " is-still" : "");
      }
    }, { threshold: 0.01 });
    for (i = 0; i < list.length; i++) io.observe(list[i]);
  }

  root.GnTeaser = { html: html, has: has, icon: icon, steps: steps, meta: meta, watch: watch, ids: function () { var o = [], k; for (k in SCENES) if (SCENES.hasOwnProperty(k)) o.push(k); return o; } };
})(window);
