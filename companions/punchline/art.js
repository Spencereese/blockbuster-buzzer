/* Punchline drawn marks. SVG only, no emoji. ES5. */
(function (root) {
  "use strict";
  function mic(cls) {
    return '<svg class="pl-ico ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<rect x="24" y="6" width="16" height="28" rx="8" fill="#f0b429" stroke="#7a5410" stroke-width="2.5"/>' +
      '<path d="M18 30c0 10 6 16 14 16s14-6 14-16" fill="none" stroke="#ffe7a8" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M32 46v8M24 56h16" fill="none" stroke="#ffe7a8" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M28 12h8" stroke="#fff6ea" stroke-width="2" stroke-linecap="round" opacity=".7"/></svg>';
  }
  function bulb(cls) {
    return '<svg class="pl-ico ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<circle cx="32" cy="28" r="16" fill="#ffe7a8" stroke="#f0b429" stroke-width="3"/>' +
      '<path d="M26 44h12v6H26z" fill="#c9a24a"/>' +
      '<path d="M28 52h8" stroke="#7a5410" stroke-width="2"/>' +
      '<path d="M32 8v-4M14 16l-4-3M50 16l4-3" stroke="#5ee0d0" stroke-width="2.4" stroke-linecap="round"/></svg>';
  }
  function trophy(cls) {
    return '<svg class="pl-ico ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<path d="M18 10h28v10c0 12-6 20-14 20s-14-8-14-20V10z" fill="#f0b429" stroke="#7a5410" stroke-width="2.4"/>' +
      '<path d="M18 16H10c0 10 6 14 10 14M46 16h8c0 10-6 14-10 14" fill="none" stroke="#f0b429" stroke-width="3"/>' +
      '<rect x="28" y="40" width="8" height="8" fill="#c9a24a"/>' +
      '<rect x="20" y="48" width="24" height="6" rx="2" fill="#f0b429"/></svg>';
  }
  function curtain(side) {
    var left = side === "l";
    return '<svg class="pl-curtain pl-curtain-' + side + '" viewBox="0 0 120 400" aria-hidden="true" focusable="false" preserveAspectRatio="none">' +
      '<path d="' + (left ? "M0 0h120c-20 80-20 240 0 400H0z" : "M120 0H0c20 80 20 240 0 400h120z") + '" fill="#6a1830"/>' +
      '<path d="' + (left ? "M20 0c-8 90-8 230 0 400" : "M100 0c8 90 8 230 0 400") + '" fill="none" stroke="#8a2440" stroke-width="10" opacity=".7"/>' +
      '<path d="' + (left ? "M48 0c-6 90-6 230 0 400" : "M72 0c6 90 6 230 0 400") + '" fill="none" stroke="#4a1020" stroke-width="8" opacity=".55"/></svg>';
  }
  function medal(kind, cls) {
    var fill = kind === "silver" ? "#d9e2ef" : kind === "bronze" ? "#e0a070" : "#f0b429";
    var ink = kind === "silver" ? "#3a4454" : kind === "bronze" ? "#6a3418" : "#7a5410";
    var label = kind === "silver" ? "2" : kind === "bronze" ? "3" : "1";
    return '<svg class="pl-medal ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<path d="M22 6h8l2 14h-8zM34 6h8l-2 14h-8z" fill="' + fill + '" stroke="' + ink + '" stroke-width="2"/>' +
      '<circle cx="32" cy="40" r="16" fill="' + fill + '" stroke="' + ink + '" stroke-width="2.6"/>' +
      '<circle cx="32" cy="40" r="10" fill="none" stroke="' + ink + '" stroke-width="2"/>' +
      '<text x="32" y="45" text-anchor="middle" font-size="14" font-weight="800" font-family="sans-serif" fill="' + ink + '">' + label + "</text></svg>";
  }
  root.PunchlineArt = { mic: mic, bulb: bulb, trophy: trophy, curtain: curtain, medal: medal };
})(typeof window !== "undefined" ? window : this);
