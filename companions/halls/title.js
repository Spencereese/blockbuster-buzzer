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

  root.HallsTitle = {
    logoHtml: logoHtml,
    sceneHtml: sceneHtml,
    mount: mount,
    start: start,
    stop: stop,
    flags: flags
  };
})(this);
