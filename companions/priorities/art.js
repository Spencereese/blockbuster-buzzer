/* Priorities drawn marks. SVG only, no emoji. ES5. */
(function (root) {
  "use strict";
  function stack(cls) {
    return '<svg class="pr-ico ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<rect x="10" y="8" width="44" height="10" rx="3" fill="#e8b84a"/>' +
      '<rect x="10" y="22" width="44" height="10" rx="3" fill="#7ad0c8"/>' +
      '<rect x="10" y="36" width="44" height="10" rx="3" fill="#f4f0e4"/>' +
      '<rect x="10" y="50" width="44" height="8" rx="3" fill="#c45c4a"/>' +
      '<circle cx="16" cy="13" r="2.2" fill="#1a1408"/><circle cx="16" cy="27" r="2.2" fill="#0c1a1c"/>' +
      '<circle cx="16" cy="41" r="2.2" fill="#0c1a1c"/><circle cx="16" cy="54" r="2.2" fill="#fff6ea"/></svg>';
  }
  function crown(cls) {
    return '<svg class="pr-ico ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<path d="M8 44 L14 18 L26 32 L32 12 L38 32 L50 18 L56 44 Z" fill="#e8b84a" stroke="#7a5410" stroke-width="2.4"/>' +
      '<rect x="10" y="44" width="44" height="8" rx="2" fill="#c9a24a"/></svg>';
  }
  function trophy(cls) {
    return '<svg class="pr-ico ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<path d="M18 10h28v10c0 12-6 20-14 20s-14-8-14-20V10z" fill="#e8b84a" stroke="#7a5410" stroke-width="2.4"/>' +
      '<path d="M18 16H10c0 10 6 14 10 14M46 16h8c0 10-6 14-10 14" fill="none" stroke="#e8b84a" stroke-width="3"/>' +
      '<rect x="28" y="40" width="8" height="8" fill="#c9a24a"/>' +
      '<rect x="20" y="48" width="24" height="6" rx="2" fill="#e8b84a"/></svg>';
  }
  root.PrioritiesArt = { stack: stack, crown: crown, trophy: trophy };
})(typeof window !== "undefined" ? window : this);
