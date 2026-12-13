/* Wild Halls title screen: original logo + a living background.
   ES5, safe on Chromium 65. ?lite=1 or old Chrome or reduced motion
   cuts the wanderers and motes. */
(function (root) {
  var CREW = ["cinderkit", "brookbit", "thornlet", "pyrelight", "foamlet", "glowgrub"];
  var started = null;

  function flags() {
    var lite = false, reduced = false, old = false;
    try { lite = /[?&]lite=1/.test(String(location.search || "")); } catch (e) {}
    try {
      var m = /Chrome\/(\d+)/.exec(navigator.userAgent || "");
      if (m && +m[1] > 0 && +m[1] < 70) { old = true; lite = true; }
    } catch (e2) {}
    try { reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e3) {}
    if (root.HJ && (HJ.lite || HJ.tier === "lite" || HJ.tier === "old")) lite = true;
    if (root.HJ && HJ.reduced) reduced = true;
    return { lite: lite, reduced: reduced, old: old };
  }

  function logoHtml() {
    return '<div class="wh-logo" aria-label="Wild Halls">' +
      '<svg class="wh-logo-mark" viewBox="0 0 80 80" aria-hidden="true" focusable="false">' +
        '<defs><radialGradient id="whLantern" cx="50%" cy="42%" r="50%">' +
          '<stop offset="0%" stop-color="#fff4c0"/><stop offset="45%" stop-color="#e8b84a"/><stop offset="100%" stop-color="#e8b84a" stop-opacity="0"/>' +
        '</radialGradient></defs>' +
        '<ellipse cx="40" cy="70" rx="26" ry="6" fill="#0c0e0a" opacity="0.55"/>' +
        '<path d="M10 72 L10 36 C10 16 70 16 70 36 L70 72" fill="#2a3220" stroke="#e8b84a" stroke-width="2"/>' +
        '<path d="M22 72 L22 42 C22 28 58 28 58 42 L58 72" fill="#141810"/>' +
        '<path d="M36 8 L40 2 L44 8 L42 16 L38 16Z" fill="#e8b84a"/>' +
        '<line x1="40" y1="16" x2="40" y2="28" stroke="#e8b84a" stroke-width="2"/>' +
        '<circle cx="40" cy="40" r="18" fill="url(#whLantern)" opacity="0.9"/>' +
        '<path d="M32 28 L48 28 L50 46 L40 54 L30 46Z" fill="#ffe18a" stroke="#2a1e08" stroke-width="1.6"/>' +
        '<path d="M34 34 L46 34 L46 42 L40 46 L34 42Z" fill="#fff6c8"/>' +
      '</svg>' +
      '<div class="wh-logo-words"><span class="wh-logo-wild">WILD</span><span class="wh-logo-halls">HALLS</span></div>' +
    '</div>';
  }

  function trees(kind) {
    if (kind === "far") {
      return '<svg class="wh-title-trees" viewBox="0 0 800 200" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
        '<path d="M0 200 L0 140 C40 80 70 90 90 200 Z" fill="#1a2414"/>' +
        '<path d="M80 200 C120 70 160 60 200 200 Z" fill="#162010"/>' +
        '<path d="M190 200 C240 50 300 40 340 200 Z" fill="#1a2414"/>' +
        '<path d="M330 200 C380 90 430 80 470 200 Z" fill="#121a0e"/>' +
        '<path d="M460 200 C520 40 590 50 640 200 Z" fill="#1a2414"/>' +
        '<path d="M630 200 C680 80 740 70 800 200 L800 200 Z" fill="#162010"/>' +
        '</svg>';
    }
    return '<svg class="wh-title-trees is-mid" viewBox="0 0 800 240" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<path d="M-20 240 C40 90 90 80 140 240 Z" fill="#0e160c"/>' +
      '<path d="M120 240 C180 40 250 30 310 240 Z" fill="#121c10"/>' +
      '<path d="M300 240 C360 70 420 60 480 240 Z" fill="#0c140a"/>' +
      '<path d="M470 240 C540 20 620 40 690 240 Z" fill="#121c10"/>' +
      '<path d="M680 240 C740 80 800 70 840 240 Z" fill="#0e160c"/>' +
      '</svg>';
  }

  function sceneHtml() {
    var f = flags();
    var nMotes = f.reduced ? 0 : f.lite ? 6 : 16;
    var nCrew = f.reduced ? 0 : f.lite ? 3 : 6;
    var html = '<div class="wh-title-scene' + (f.lite ? " is-lite" : "") + (f.reduced ? " is-still" : "") + '" aria-hidden="true">';
    html += '<div class="wh-title-sky"></div>';
    html += '<div class="wh-title-far">' + trees("far") + '</div>';
    html += '<div class="wh-title-mid">' + trees("mid") + '</div>';
    html += '<div class="wh-title-glow"></div>';
    html += '<div class="wh-title-shafts"><span></span><span></span><span></span></div>';
    html += '<div class="wh-title-ground"></div>';
    html += '<div class="wh-title-motes">';
    var i, left, delay, dur;
    for (i = 0; i < nMotes; i++) {
      left = 4 + (i * 6) % 92;
      delay = (i * 0.55).toFixed(2);
      dur = (7 + (i % 5)).toFixed(1);
      html += '<span class="wh-mote" style="left:' + left + "%;-webkit-animation-delay:" + delay + "s;animation-delay:" + delay + "s;-webkit-animation-duration:" + dur + "s;animation-duration:" + dur + 's"></span>';
    }
    html += '</div><div class="wh-title-crew">';
    var artFn = root.WILD_HALLS && root.WILD_HALLS.art;
    for (i = 0; i < nCrew; i++) {
      var id = CREW[i % CREW.length];
      var art = artFn ? artFn(id, { still: f.reduced || f.lite }) : "";
      html += '<div class="wh-wander wh-wander-' + i + '" data-id="' + id + '">' + art + "</div>";
    }
    html += "</div></div>";
    return html;
  }

  function mount(box) {
    if (!box) return null;
    var scene = box.querySelector(".wh-title-scene");
    if (!scene) {
      var wrap = document.createElement("div");
      wrap.innerHTML = sceneHtml();
      scene = wrap.firstChild;
      if (box.firstChild) box.insertBefore(scene, box.firstChild);
      else box.appendChild(scene);
    }
    started = box;
    return scene;
  }

  function start(box) { return mount(box || started); }
  function stop() { started = null; }

  var MODE_KEY = "gn-halls-mode-v1";
  var MODES = [
    { id: "first", name: "First Trail", blurb: "A short run to learn the game.", mins: 6, diff: 1, len: 1, cfg: { d: "standard", l: 6, m: "first" } },
    { id: "standard", name: "Standard", blurb: "The full trail. Six halls.", mins: 22, diff: 2, len: 3, cfg: { d: "standard", l: 6, m: "free" } },
    { id: "quick", name: "Quick", blurb: "A shorter trail. Four halls.", mins: 12, diff: 2, len: 1, cfg: { d: "standard", l: 4, m: "free" } },
    { id: "wild", name: "Wild", blurb: "A hard full trail. Bring your best.", mins: 22, diff: 3, len: 3, cfg: { d: "wild", l: 6, m: "free" } }
  ];
  var TIPS = [
    "A strong hit is a CRIT. A weak one is a RESIST.",
    "Watch the type chart fill in as you fight.",
    "Swap your lead mid-battle if you need a better matchup.",
    "Throw in the sweet spot to catch a wild creature.",
    "Guard together to block a team move.",
    "Rare variants are tougher to catch.",
    "Clear halls to earn a Wild Crown.",
    "The First Trail is a short way to learn the game."
  ];
  function modeIcon(id) {
    if (id === "first") return '<svg class="wh-mode-ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="22" r="10" fill="#ffe18a" stroke="#2a1e08" stroke-width="1.6"/><path d="M20 16h8l1 10h-10z" fill="#fff6c8"/><path d="M24 6l2 6h-4z" fill="#e8b84a"/><path d="M10 40h28" stroke="#e8b84a" stroke-width="2" stroke-linecap="round"/></svg>';
    if (id === "quick") return '<svg class="wh-mode-ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="14" fill="none" stroke="#e8b84a" stroke-width="2.4"/><path d="M24 14v11l7 4" fill="none" stroke="#ffe18a" stroke-width="2.4" stroke-linecap="round"/></svg>';
    if (id === "wild") return '<svg class="wh-mode-ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M16 36c0-8 4-12 6-18 2 6 3 8 8 8 0 4 2 8-2 14" fill="#c45a2a" stroke="#2a1e08" stroke-width="1.4"/><path d="M22 36c1-6 6-9 8-16 4 6 6 10 2 16" fill="#e8b84a"/></svg>';
    return '<svg class="wh-mode-ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M8 36L24 10l16 26z" fill="#1a2414" stroke="#e8b84a" stroke-width="2"/><path d="M16 36l8-14 8 14z" fill="#2a3220"/><circle cx="24" cy="28" r="2.2" fill="#ffe18a"/></svg>';
  }
  function pips(n, max) {
    var html = '<span class="wh-pips">', i;
    for (i = 1; i <= (max || 3); i++) html += '<i class="' + (i <= n ? "is-on" : "") + '"></i>';
    return html + "</span>";
  }
  function normCfg(cfg) {
    cfg = cfg || {};
    return {
      d: cfg.d === "cozy" || cfg.d === "wild" ? cfg.d : "standard",
      l: cfg.l === 4 ? 4 : 6,
      m: cfg.m === "daily" ? "daily" : cfg.m === "first" ? "first" : "free"
    };
  }
  function modeOf(cfg) {
    var c = normCfg(cfg), i, m;
    for (i = 0; i < MODES.length; i++) {
      m = MODES[i];
      if (m.cfg.d === c.d && m.cfg.l === c.l && m.cfg.m === c.m) return m;
    }
    return null;
  }
  function modeLabel(cfg) {
    var m = modeOf(cfg);
    if (m) return m.name + " · ~" + m.mins + "m";
    var c = normCfg(cfg);
    /* First Trail ignores difficulty and length, so the label says First Trail whenever Start will run it. */
    if (c.m === "first") return "First Trail · ~6m";
    var parts = [];
    if (c.m === "daily") parts.push("Daily");
    if (c.d === "cozy") parts.push("Cozy");
    else if (c.d === "wild") parts.push("Wild");
    if (c.l === 4) parts.push("Quick");
    return parts.length ? "Custom · " + parts.join(" · ") : "Standard · ~22m";
  }
  function readMode() {
    try {
      var id = String(localStorage.getItem(MODE_KEY) || "");
      var i;
      for (i = 0; i < MODES.length; i++) if (MODES[i].id === id) return MODES[i];
    } catch (e) {}
    return null;
  }
  function writeMode(id) {
    try { localStorage.setItem(MODE_KEY, id); } catch (e) {}
  }
  function tipAt(now) {
    var i = Math.floor(((now || Date.now()) / 7000)) % TIPS.length;
    return TIPS[i];
  }
  function tipHtml(now) {
    return '<p class="wh-title-tip" id="title-tip">' + tipAt(now) + "</p>";
  }
  function ver() {
    try { if (root.HUB && HUB.version) return String(HUB.version); } catch (e) {}
    return "";
  }
  function verHtml() {
    var v = ver();
    return v ? '<p class="wh-title-ver">v' + v + "</p>" : "";
  }

  root.HallsTitle = {
    logoHtml: logoHtml,
    sceneHtml: sceneHtml,
    mount: mount,
    start: start,
    stop: stop,
    flags: flags,
    MODES: MODES,
    TIPS: TIPS,
    modeIcon: modeIcon,
    pips: pips,
    modeOf: modeOf,
    modeLabel: modeLabel,
    readMode: readMode,
    writeMode: writeMode,
    tipAt: tipAt,
    tipHtml: tipHtml,
    ver: ver,
    verHtml: verHtml,
    normCfg: normCfg
  };
})(this);
