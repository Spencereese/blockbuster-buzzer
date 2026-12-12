/* Who's the Jew?: drawn card art (ES5, shared by phones and the TV).
   Same flat, chunky drawn style as the TV picker art: cream cards, a navy
   patterned back, a gold Star of David on the Jewish card. No emoji. */
(function (root) {
  "use strict";
  var seq = 0;
  function starPath(cx, cy, R) {
    var d = "", i, a, t;
    for (t = 0; t < 2; t++) {
      for (i = 0; i < 3; i++) {
        a = (-Math.PI / 2 + t * Math.PI / 3) + i * 2 * Math.PI / 3;
        d += (i ? "L" : "M") + (cx + Math.cos(a) * R).toFixed(1) + " " + (cy + Math.sin(a) * R).toFixed(1);
      }
      d += "Z";
    }
    return d;
  }
  function star(cx, cy, R, fill, stroke, sw) {
    return '<path d="' + starPath(cx, cy, R) + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 4) + '" stroke-linejoin="round"' : "") + "/>";
  }
  /* Card in a 240 x 340 box. face: "back" | "jew" | "not". */
  function card(face, label) {
    seq += 1;
    var id = "wjc" + seq;
    var defs = '<defs>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a4aa8"/><stop offset="1" stop-color="#0e1c4a"/></linearGradient>' +
      '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1a8"/><stop offset=".5" stop-color="#f2c14e"/><stop offset="1" stop-color="#c98a12"/></linearGradient>' +
      '<pattern id="' + id + 'p" width="40" height="40" patternUnits="userSpaceOnUse">' + star(20, 20, 11, "none", "#f2c14e", 2.2) + "</pattern>" +
      "</defs>";
    var body = '<rect x="8" y="12" width="224" height="324" rx="22" fill="#000" opacity=".35"/>' +
      '<rect x="4" y="4" width="224" height="324" rx="22" fill="#fff8e8" stroke="#d9c59a" stroke-width="4"/>';
    if (face === "back") {
      body += '<rect x="16" y="16" width="200" height="300" rx="14" fill="url(#' + id + 'b)"/>' +
        '<rect x="16" y="16" width="200" height="300" rx="14" fill="url(#' + id + 'p)" opacity=".55"/>' +
        '<circle cx="116" cy="166" r="62" fill="#0e1c4a" stroke="#f2c14e" stroke-width="5"/>' +
        star(116, 166, 44, "url(#" + id + "g)", "#fff1a8", 2);
      if (label === "peek") {
        body += '<rect x="38" y="270" width="156" height="32" rx="16" fill="#0e1c4a"/>' +
          '<text x="116" y="292" text-anchor="middle" font-family="Avenir Next Condensed, Arial Narrow, Impact, sans-serif" font-weight="800" font-size="18" fill="#fff8e8">Hold to peek</text>';
      }
    } else if (face === "jew") {
      body += '<rect x="16" y="16" width="200" height="300" rx="14" fill="none" stroke="#f2c14e" stroke-width="5"/>' +
        '<circle cx="116" cy="140" r="78" fill="#1d3a8a"/>' +
        star(116, 140, 58, "url(#" + id + "g)", "#fff1a8", 2.5) +
        '<text x="116" y="278" text-anchor="middle" font-family="Avenir Next Condensed, Arial Narrow, Impact, sans-serif" font-weight="800" font-size="40" fill="#1d3a8a" textLength="148" lengthAdjust="spacing">' + (label || "JEWISH") + "</text>";
    } else {
      body += '<rect x="16" y="16" width="200" height="300" rx="14" fill="none" stroke="#c9d3ea" stroke-width="5"/>' +
        '<circle cx="116" cy="140" r="78" fill="#e8ecf6"/>' +
        '<circle cx="116" cy="112" r="28" fill="#8d9cc4"/><path d="M66 196c6-40 94-40 100 0z" fill="#8d9cc4"/>' +
        '<text x="116" y="268" text-anchor="middle" font-family="Avenir Next Condensed, Arial Narrow, Impact, sans-serif" font-weight="800" font-size="32" fill="#3a4a78">NOT</text>' +
        '<text x="116" y="308" text-anchor="middle" font-family="Avenir Next Condensed, Arial Narrow, Impact, sans-serif" font-weight="800" font-size="32" fill="#3a4a78" textLength="148" lengthAdjust="spacing">JEWISH</text>';
    }
    return '<svg viewBox="0 0 240 340" aria-hidden="true" focusable="false">' + defs + body + "</svg>";
  }
  root.WtjArt = { card: card, star: star, starPath: starPath };
})(typeof window !== "undefined" ? window : this);
