/* Home tile art. Original drawings that echo each game's colors and
   motifs (no logos, box art or brand fonts). emblem: 48x48 badge in the
   tile's top-left. motif: a faint large shape behind the tile's right side.
   Wild Halls is drawn by Creature Gyms Dev, so it has no entry here and
   keeps its registry icon. */
(function () {
  function svg(view, body, cls) {
    return '<svg viewBox="' + view + '" aria-hidden="true" focusable="false"' + (cls ? ' class="' + cls + '"' : "") + ">" + body + "</svg>";
  }
  /* Six-wedge pie, wedges separated by thin gaps. */
  function pie(cx, cy, r, colors, gap) {
    var out = "";
    for (var i = 0; i < 6; i++) {
      var a0 = (i * 60 - 90) * Math.PI / 180, a1 = ((i + 1) * 60 - 90) * Math.PI / 180;
      out += '<path d="M' + cx + " " + cy + "L" + (cx + r * Math.cos(a0)).toFixed(2) + " " + (cy + r * Math.sin(a0)).toFixed(2) +
        "A" + r + " " + r + " 0 0 1 " + (cx + r * Math.cos(a1)).toFixed(2) + " " + (cy + r * Math.sin(a1)).toFixed(2) + 'Z" fill="' + colors[i] + '" stroke="' + gap + '" stroke-width="1.6" stroke-linejoin="round"/>';
    }
    return out;
  }
  var PIE = ["#2f7fd8", "#e8508f", "#f5c518", "#8a5a34", "#3aa55d", "#f07f22"];
  function reel(cx, cy, r, fill, hole) {
    var out = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"/>';
    for (var i = 0; i < 5; i++) {
      var a = (i * 72 - 90) * Math.PI / 180;
      out += '<circle cx="' + (cx + r * 0.56 * Math.cos(a)).toFixed(2) + '" cy="' + (cy + r * 0.56 * Math.sin(a)).toFixed(2) + '" r="' + (r * 0.22).toFixed(2) + '" fill="' + hole + '"/>';
    }
    return out + '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.12).toFixed(2) + '" fill="' + hole + '"/>';
  }
  var BULL = "M-6 -2 -10 -8 -4 -5 Q0 -6 4 -5 L10 -8 6 -2 Q6 6 0 7 Q-6 6 -6 -2Z";
  function bull(x, y, s, fill) {
    return '<path transform="translate(' + x + " " + y + ") scale(" + s + ')" d="' + BULL + '" fill="' + fill + '"/>';
  }
  function grid(x0, y0, cell, gap, colors) {
    var out = "";
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
      out += '<rect x="' + (x0 + c * (cell + gap)) + '" y="' + (y0 + r * (cell + gap)) + '" width="' + cell + '" height="' + cell + '" rx="2" fill="' + colors[r * 3 + c] + '"/>';
    }
    return out;
  }
  var AGENTS = ["#d8c9a3", "#c8352e", "#d8c9a3", "#2f6db5", "#d8c9a3", "#c8352e", "#2f6db5", "#1b1b1f", "#d8c9a3"];

  window.HubTileArt = {
    trivia: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#1c1630"/>' + '<circle cx="24" cy="24" r="17" fill="#fff"/>' + pie(24, 24, 15, PIE, "#fff")),
      motif: svg("0 0 100 100", pie(50, 50, 46, PIE, "rgba(0,0,0,0)"))
    },
    blockbuster: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#1a4fb4"/>' + reel(20, 22, 13, "#f5c518", "#1a4fb4") +
        '<path d="M31 41h12v-3a6 6 0 0 0-12 0z" fill="#e23b3b"/><rect x="29.5" y="40.5" width="15" height="3" rx="1.5" fill="#f5c518"/>'),
      motif: svg("0 0 100 100", '<rect x="8" y="30" width="92" height="40" fill="#f5c518"/>' +
        [14, 30, 46, 62, 78, 94].map(function (x) { return '<rect x="' + (x - 3) + '" y="34" width="6" height="5" rx="1" fill="#14306a"/><rect x="' + (x - 3) + '" y="61" width="6" height="5" rx="1" fill="#14306a"/>'; }).join(""))
    },
    take5tv: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#5b2a86"/>' +
        '<rect x="7" y="10" width="20" height="28" rx="3" fill="#fff" transform="rotate(-12 17 24)"/>' +
        '<rect x="20" y="9" width="21" height="30" rx="3" fill="#fff" stroke="#5b2a86" stroke-width="1.2"/>' +
        bull(30.5, 21, 0.85, "#9a0c22") + '<text x="30.5" y="35.5" text-anchor="middle" font-size="8" font-weight="800" font-family="system-ui,sans-serif" fill="#5b2a86">55</text>'),
      motif: svg("0 0 100 100", bull(50, 50, 4, "#9a0c22"))
    },
    words: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#2b2a33"/>' + grid(8, 8, 9.33, 2.67, AGENTS)),
      motif: svg("0 0 100 100", grid(4, 4, 28, 6, AGENTS))
    },
    sneak: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#7a1f2b"/>' +
        '<path d="M14 18h20l-3 22H17z" fill="#fff"/><path d="M18.5 18h3l.6 22h-2.6zm7 0h3l-1 22h-2.6z" fill="#e23b3b"/>' +
        '<circle cx="17" cy="16" r="4" fill="#ffe7a8"/><circle cx="23" cy="13.5" r="4.5" fill="#fff4cf"/><circle cx="29.5" cy="15" r="4.2" fill="#ffe7a8"/><circle cx="33" cy="18" r="3" fill="#fff4cf"/><circle cx="14.5" cy="19" r="2.6" fill="#fff4cf"/>'),
      motif: svg("0 0 100 100", '<path d="M6 30h88v12a8 8 0 0 0 0 16v12H6V58a8 8 0 0 0 0-16z" fill="#ff8a5b"/><path d="M70 30v40" stroke="#1c1829" stroke-width="2" stroke-dasharray="4 4"/>')
    }
  };
})();
