/* The Mole drawn marks. Inline SVG only. ES5. */
(function (root) {
  "use strict";
  function svg(cls, body) {
    return '<svg class="mo-ico ' + (cls || "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + body + "</svg>";
  }
  function fedora(cls) {
    return svg(cls,
      '<ellipse cx="32" cy="46" rx="26" ry="6" fill="#1a1408"/>' +
      '<path d="M10 40c4-2 12-4 22-4s18 2 22 4c-2 6-10 8-22 8s-20-2-22-8z" fill="#2a2418"/>' +
      '<path d="M18 38c2-14 8-24 14-24s12 10 14 24" fill="#3a3224"/>' +
      '<rect x="18" y="34" width="28" height="5" rx="2" fill="#f5b841"/>' +
      '<path d="M22 22c4-6 16-6 20 0" fill="none" stroke="#f7f3e8" stroke-width="1.6" opacity=".35"/>');
  }
  function stamp(cls) {
    return svg(cls,
      '<rect x="10" y="14" width="44" height="36" rx="4" fill="#f7f3e8" stroke="#c9a24a" stroke-width="2"/>' +
      '<circle cx="32" cy="32" r="12" fill="none" stroke="#e5484d" stroke-width="3"/>' +
      '<path d="M26 32h12M32 26v12" stroke="#e5484d" stroke-width="2.4" stroke-linecap="round"/>');
  }
  function radar(cls) {
    return svg(cls,
      '<circle cx="32" cy="32" r="22" fill="#121826" stroke="#f5b841" stroke-width="2"/>' +
      '<circle cx="32" cy="32" r="14" fill="none" stroke="#2ecc71" stroke-width="1.6" opacity=".8"/>' +
      '<circle cx="32" cy="32" r="6" fill="none" stroke="#2ecc71" stroke-width="1.6"/>' +
      '<path d="M32 32L50 18" stroke="#f5b841" stroke-width="2.4" stroke-linecap="round"/>' +
      '<circle cx="42" cy="24" r="2.2" fill="#e5484d"/>');
  }
  function glass(cls) {
    return svg(cls,
      '<circle cx="28" cy="28" r="14" fill="none" stroke="#f5b841" stroke-width="4"/>' +
      '<path d="M38 38l14 14" stroke="#f7f3e8" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M22 24c2-4 8-6 12-3" fill="none" stroke="#f7f3e8" stroke-width="2" opacity=".5"/>');
  }
  function eye(cls, open) {
    if (open) {
      return svg(cls,
        '<path d="M6 32c8-12 16-16 26-16s18 4 26 16c-8 12-16 16-26 16S14 44 6 32z" fill="#f7f3e8" stroke="#f5b841" stroke-width="2"/>' +
        '<circle cx="32" cy="32" r="8" fill="#1a1408"/>' +
        '<circle cx="34" cy="30" r="2.4" fill="#f7f3e8"/>');
    }
    return svg(cls,
      '<path d="M8 34c8 8 16 12 24 12s16-4 24-12" fill="none" stroke="#f5b841" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M16 28l-4-6M32 24v-8M48 28l4-6" stroke="#f7f3e8" stroke-width="2.4" stroke-linecap="round"/>');
  }
  function crown(cls) {
    return svg(cls,
      '<path d="M10 44l4-22 10 10 8-16 8 16 10-10 4 22z" fill="#f5b841" stroke="#8a6a18" stroke-width="2"/>' +
      '<rect x="12" y="44" width="40" height="8" rx="2" fill="#c9a24a"/>');
  }
  function shield(cls) {
    return svg(cls,
      '<path d="M32 8l20 8v14c0 14-8 22-20 26C20 52 12 44 12 30V16z" fill="#1b3d2a" stroke="#2ecc71" stroke-width="2.4"/>' +
      '<path d="M24 32l6 6 12-14" fill="none" stroke="#2ecc71" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>');
  }
  function dossier(cls) {
    return svg(cls,
      '<path d="M14 12h28l8 8v32H14z" fill="#f7f3e8" stroke="#c9a24a" stroke-width="2"/>' +
      '<path d="M42 12v8h8" fill="#e8dcb8"/>' +
      '<path d="M20 28h24M20 36h18M20 44h20" stroke="#3a3224" stroke-width="2" stroke-linecap="round"/>');
  }
  function moleCover(cls) {
    return svg(cls,
      '<rect x="8" y="10" width="48" height="44" rx="6" fill="#1a1408" stroke="#e5484d" stroke-width="2.4"/>' +
      '<path d="M16 22h32M16 30h22M16 38h26" stroke="#f5b841" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="44" cy="42" r="8" fill="#e5484d"/>' +
      '<path d="M41 42h6M44 39v6" stroke="#f7f3e8" stroke-width="1.8" stroke-linecap="round"/>');
  }
  function agentMark(cls) {
    return svg(cls,
      '<path d="M32 8l20 8v14c0 14-8 22-20 26C20 52 12 44 12 30V16z" fill="#143024" stroke="#2ecc71" stroke-width="2.4"/>' +
      '<circle cx="32" cy="28" r="7" fill="#f7f3e8"/>' +
      '<path d="M20 46c3-8 8-12 12-12s9 4 12 12" fill="#f7f3e8"/>');
  }
  function partner(cls) {
    return svg(cls,
      '<circle cx="24" cy="26" r="8" fill="#f7f3e8" stroke="#e5484d" stroke-width="2"/>' +
      '<circle cx="40" cy="26" r="8" fill="#f7f3e8" stroke="#e5484d" stroke-width="2"/>' +
      '<path d="M12 48c2-8 7-12 12-12s10 4 12 12M28 48c2-8 7-12 12-12s10 4 12 12" fill="none" stroke="#f5b841" stroke-width="2.2" stroke-linecap="round"/>');
  }
  function tension(cls) {
    return svg(cls,
      '<rect x="6" y="10" width="52" height="44" rx="5" fill="#161c2a" stroke="#e5484d" stroke-width="2.4"/>' +
      '<path d="M12 18h40M12 46h40" stroke="#f5b841" stroke-width="1.8"/>' +
      '<circle cx="32" cy="32" r="10" fill="none" stroke="#e5484d" stroke-width="2.4"/>' +
      '<path d="M32 26v8l5 3" fill="none" stroke="#f7f3e8" stroke-width="2" stroke-linecap="round"/>');
  }
  function lockMark(cls) {
    return svg(cls,
      '<rect x="18" y="28" width="28" height="22" rx="4" fill="#f5b841"/>' +
      '<path d="M24 28v-6a8 8 0 0 1 16 0v6" fill="none" stroke="#f7f3e8" stroke-width="3"/>' +
      '<circle cx="32" cy="39" r="3" fill="#1a1408"/>');
  }
  root.MoleArt = {
    fedora: fedora, stamp: stamp, radar: radar, glass: glass, eye: eye,
    crown: crown, shield: shield, dossier: dossier, moleCover: moleCover,
    agentMark: agentMark, partner: partner, tension: tension, lockMark: lockMark
  };
})(typeof window !== "undefined" ? window : this);
