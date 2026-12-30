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

  /* Twelve-wedge game-show wheel with a gold rim. */
  var WHEEL = ["#e23b3b", "#f5c518", "#2f7fd8", "#0b0a0e", "#3aa55d", "#8b5cf6", "#e8508f", "#f07f22", "#2f7fd8", "#f5c518", "#14b8a6", "#e23b3b"];
  function wheel(cx, cy, r) {
    var out = '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r + 2) + '" fill="#f5c518"/>';
    for (var i = 0; i < 12; i++) {
      var a0 = (i * 30 - 90) * Math.PI / 180, a1 = ((i + 1) * 30 - 90) * Math.PI / 180;
      out += '<path d="M' + cx + " " + cy + "L" + (cx + r * Math.cos(a0)).toFixed(2) + " " + (cy + r * Math.sin(a0)).toFixed(2) +
        "A" + r + " " + r + " 0 0 1 " + (cx + r * Math.cos(a1)).toFixed(2) + " " + (cy + r * Math.sin(a1)).toFixed(2) + 'Z" fill="' + WHEEL[i] + '"/>';
    }
    return out + '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.2).toFixed(2) + '" fill="#1a1030" stroke="#f5c518" stroke-width="1.5"/>';
  }

  /* Semicircular spectrum: cool to hot, with a gold needle and a bullseye wedge. */
  function dialArt(cx, cy, r) {
    var sw = (r * 0.34).toFixed(1);
    var mid = (r * 0.78).toFixed(1);
    function pt(deg, rad) {
      var a = deg * Math.PI / 180;
      return [(cx + rad * Math.cos(a)).toFixed(1), (cy - rad * Math.sin(a)).toFixed(1)];
    }
    var L = pt(180, mid), R = pt(0, mid), tip = pt(118, r * 0.62);
    var w0 = pt(128, r * 0.96), w1 = pt(100, r * 0.96), w2 = pt(100, r * 0.6), w3 = pt(128, r * 0.6);
    return '<path d="M' + L[0] + " " + L[1] + "A" + mid + " " + mid + " 0 0 1 " + R[0] + " " + R[1] + '" fill="none" stroke="#3ecfb8" stroke-width="' + sw + '"/>' +
      '<path d="M' + pt(90, mid)[0] + " " + pt(90, mid)[1] + "A" + mid + " " + mid + " 0 0 1 " + R[0] + " " + R[1] + '" fill="none" stroke="#ff7a59" stroke-width="' + sw + '"/>' +
      '<path d="M' + w0[0] + " " + w0[1] + "A" + (r * 0.96).toFixed(1) + " " + (r * 0.96).toFixed(1) + " 0 0 1 " + w1[0] + " " + w1[1] + "L" + w2[0] + " " + w2[1] + "A" + (r * 0.6).toFixed(1) + " " + (r * 0.6).toFixed(1) + " 0 0 0 " + w3[0] + " " + w3[1] + 'Z" fill="#ffe08a"/>' +
      '<path d="M' + cx + " " + cy + "L" + tip[0] + " " + tip[1] + '" stroke="#1a1408" stroke-width="' + (r * 0.12).toFixed(1) + '" stroke-linecap="round"/>' +
      '<path d="M' + cx + " " + cy + "L" + tip[0] + " " + tip[1] + '" stroke="#f0b429" stroke-width="' + (r * 0.07).toFixed(1) + '" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.12).toFixed(1) + '" fill="#f0b429" stroke="#1a1408" stroke-width="1.4"/>';
  }

  /* A game-show price dial: number line arc with a needle. */
  function dial(cx, cy, r) {
    var out = '<path d="M' + (cx - r) + " " + cy + "A" + r + " " + r + " 0 0 1 " + (cx + r) + " " + cy + '" fill="none" stroke="#2ec4b6" stroke-width="' + (r * 0.28).toFixed(1) + '"/>';
    out += '<path d="M' + (cx + r * 0.5).toFixed(2) + " " + (cy - r * 0.866).toFixed(2) + "A" + r + " " + r + " 0 0 1 " + (cx + r) + " " + cy + '" fill="none" stroke="#ef476f" stroke-width="' + (r * 0.28).toFixed(1) + '"/>';
    out += '<path d="M' + cx + " " + cy + "L" + (cx + r * 0.42).toFixed(2) + " " + (cy - r * 0.8).toFixed(2) + '" stroke="#ff9f1c" stroke-width="' + (r * 0.12).toFixed(1) + '" stroke-linecap="round"/>';
    return out + '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.14).toFixed(2) + '" fill="#ffe3b0"/>';
  }

  window.HubTileArt = {
    close: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#0e2233"/>' + dial(24, 31, 16) +
        '<text x="24" y="44" text-anchor="middle" font-size="8" font-weight="800" font-family="system-ui,sans-serif" fill="#ffe3b0">#?</text>'),
      motif: svg("0 0 100 100", dial(50, 70, 44))
    },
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
    wheel: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#1a1030"/>' + wheel(24, 25, 17) +
        '<path d="M20 4h8l-4 7z" fill="#fff" stroke="#1a1030" stroke-width="1"/>'),
      motif: svg("0 0 100 100", wheel(50, 50, 46))
    },
    quiz: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#12182c"/>' +
        '<rect x="10" y="8" width="22" height="32" rx="4" fill="#f4f7ff"/>' +
        '<rect x="14" y="13" width="14" height="3" rx="1.5" fill="#24527a"/>' +
        '<rect x="14" y="19" width="10" height="3" rx="1.5" fill="#7ec8ff"/>' +
        '<path d="M16 28h6l-1 4h-4z" fill="#1a6b4a"/>' +
        '<circle cx="34" cy="32" r="8" fill="#7ec8ff"/>' +
        '<path d="M31 32.2l2.1 2.2 4.2-4.6" fill="none" stroke="#071018" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
      motif: svg("0 0 100 100", '<rect x="18" y="8" width="48" height="70" rx="8" fill="#f4f7ff"/>' +
        '<rect x="26" y="20" width="32" height="6" rx="3" fill="#24527a"/>' +
        '<rect x="26" y="32" width="22" height="6" rx="3" fill="#7ec8ff"/>' +
        '<circle cx="72" cy="68" r="18" fill="#7ec8ff"/>' +
        '<path d="M64 68l5 5 10-11" fill="none" stroke="#071018" stroke-width="4" stroke-linecap="round"/>')
    },
    pursuit: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#102018"/>' +
        '<circle cx="24" cy="24" r="15" fill="none" stroke="#7dcea0" stroke-width="3"/>' +
        '<circle cx="24" cy="9" r="3.2" fill="#ffc14d"/>' +
        '<circle cx="37" cy="18" r="3.2" fill="#7ec8ff"/>' +
        '<circle cx="34" cy="33" r="3.2" fill="#ff8fb8"/>' +
        '<circle cx="14" cy="33" r="3.2" fill="#f07f22"/>' +
        '<circle cx="11" cy="18" r="3.2" fill="#e8508f"/>' +
        '<circle cx="24" cy="24" r="4" fill="#f3fff6"/>' +
        '<path d="M24 24 L33 16" stroke="#ffc14d" stroke-width="2" stroke-linecap="round"/>'),
      motif: svg("0 0 100 100", '<circle cx="50" cy="50" r="36" fill="none" stroke="#7dcea0" stroke-width="8"/>' +
        '<circle cx="50" cy="14" r="8" fill="#ffc14d"/><circle cx="82" cy="38" r="8" fill="#7ec8ff"/>' +
        '<circle cx="74" cy="76" r="8" fill="#ff8fb8"/><circle cx="26" cy="76" r="8" fill="#f07f22"/>' +
        '<circle cx="18" cy="38" r="8" fill="#e8508f"/><circle cx="50" cy="50" r="10" fill="#f3fff6"/>')
    },
    likely: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#2a1420"/>' +
        '<circle cx="14" cy="22" r="6" fill="#ffd6e6"/>' +
        '<circle cx="34" cy="22" r="6" fill="#ffd6e6"/>' +
        '<circle cx="24" cy="18" r="8" fill="#ff8fb8" stroke="#fff4f8" stroke-width="2"/>' +
        '<path d="M8 38c1.2-5 4-8 8-8h4c1.4 0 2.6.4 3.6 1" fill="none" stroke="#ffd6e6" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M24 36c2-6 5-9 9-9h3c4 0 7 3 8 8" fill="none" stroke="#ffd6e6" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M16 40c1.5-6 4.5-9 8-9s6.5 3 8 9" fill="none" stroke="#ff8fb8" stroke-width="3.4" stroke-linecap="round"/>'),
      motif: svg("0 0 100 100", '<circle cx="28" cy="40" r="14" fill="#ffd6e6"/><circle cx="72" cy="40" r="14" fill="#ffd6e6"/>' +
        '<circle cx="50" cy="32" r="18" fill="#ff8fb8"/>' +
        '<path d="M18 78c3-14 10-22 20-22h6c6 0 12 4 16 12" fill="none" stroke="#ffd6e6" stroke-width="8" stroke-linecap="round"/>' +
        '<path d="M36 84c4-16 10-24 18-24s14 8 18 24" fill="none" stroke="#ff8fb8" stroke-width="8" stroke-linecap="round"/>')
    },
    fibhunt: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#102226"/>' +
        '<rect x="8" y="12" width="18" height="26" rx="3" fill="#f2fffc" transform="rotate(-10 17 25)"/>' +
        '<rect x="20" y="10" width="18" height="26" rx="3" fill="#d2fff4" stroke="#5ee0c5" stroke-width="1.5"/>' +
        '<path d="M25 20h8M25 25h6" stroke="#0e6e68" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M26 31l2 2 4-4.5" fill="none" stroke="#0e6e68" stroke-width="2" stroke-linecap="round"/>'),
      motif: svg("0 0 100 100", '<rect x="12" y="18" width="42" height="62" rx="6" fill="#f2fffc" transform="rotate(-12 33 49)"/>' +
        '<rect x="42" y="16" width="44" height="64" rx="6" fill="#d2fff4" stroke="#5ee0c5" stroke-width="3"/>' +
        '<path d="M54 36h22M54 48h16M54 64l6 6 12-14" fill="none" stroke="#0e6e68" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>')
    },
    blitz: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#0d111a"/>' +
        '<circle cx="24" cy="25" r="17" fill="#1a2030" stroke="#f5b82e" stroke-width="2.6"/>' +
        '<path d="M19 14h10v3l-3 1v12l3 1v3H19v-3l3-1V18l-3-1z" fill="#f5b82e"/>'),
      motif: svg("0 0 100 100", '<circle cx="50" cy="52" r="38" fill="#1a2030" stroke="#f5b82e" stroke-width="6"/>' +
        '<rect x="43" y="6" width="14" height="12" rx="3" fill="#ff5a5f"/>' +
        '<path d="M38 30h24v7l-7 2v26l7 2v7H38v-7l7-2V39l-7-2z" fill="#f5b82e"/>')
    },
    vault: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#0d0f14"/>' +
        '<rect x="6" y="6" width="36" height="36" rx="8" fill="#171b24" stroke="#e8b84a" stroke-width="2.5"/>' +
        '<circle cx="24" cy="24" r="11" fill="none" stroke="#e8b84a" stroke-width="2.6"/>' +
        '<path d="M24 14v20M14 24h20" stroke="#e8b84a" stroke-width="2.6" stroke-linecap="round"/>' +
        '<circle cx="24" cy="24" r="4" fill="#38d39f"/>'),
      motif: svg("0 0 100 100", '<rect x="12" y="12" width="76" height="76" rx="16" fill="#171b24" stroke="#e8b84a" stroke-width="6"/>' +
        '<circle cx="50" cy="50" r="24" fill="none" stroke="#e8b84a" stroke-width="6"/>' +
        '<path d="M50 28v44M28 50h44" stroke="#e8b84a" stroke-width="6" stroke-linecap="round"/>' +
        '<circle cx="50" cy="50" r="9" fill="#38d39f"/>')
    },
    wagers: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#071428"/>' +
        '<rect x="6" y="10" width="36" height="28" rx="6" fill="#0a4d2c" stroke="#f5c518" stroke-width="2.4"/>' +
        '<circle cx="18" cy="24" r="6" fill="#f5c518"/><circle cx="30" cy="24" r="6" fill="#fff6dc"/>'),
      motif: svg("0 0 100 100", '<rect x="10" y="18" width="80" height="64" rx="12" fill="#0a4d2c" stroke="#f5c518" stroke-width="6"/>' +
        '<circle cx="36" cy="50" r="14" fill="#f5c518"/><circle cx="64" cy="50" r="14" fill="#fff6dc"/>')
    },
    dialin: {
      emblem: svg("0 0 48 48", '<rect width="48" height="48" rx="12" fill="#12161f"/>' + dialArt(24, 34, 18)),
      motif: svg("0 0 100 100", dialArt(50, 78, 46))
    }
  };
})();
