/* Game Night phone HUD, shared by every game page.
   A slim row of chips (round, score, turn, timer ring, ...) plus short
   toasts. When a TV is connected the phone is a lean controller: the page
   gets html.gn-tv and hud.css hides what the TV already shows. With no TV
   (phone-only play) the chips still show but the full screens stay.

   GnHud.set({ tv: bool, ingame: bool, stage: "question" (optional, for CSS), chips: [chip, ...] })
     chip: { id, icon, text, label, tone, dot, ring: { endsAt, total, now() } }
       icon  one of ICONS below (optional)
       tone  "me" | "gold" | "blue" | "good" | "bad" | "low" (optional)
       dot   css color for a player/team dot (optional)
       ring  a countdown ring; text is filled in by the ring itself
       label full name for screen readers
   GnHud.toast(text, { tone, icon, ms })
   GnHud.tv() is true while a TV is connected. */
(function () {
  if (window.GnHud) return;

  var P = {
    flag: "M6 3v18M6 4h11l-2.5 4L17 12H6",
    coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v10m-2.5-7.5c0-1 1.2-1.5 2.5-1.5s2.5.6 2.5 1.6-1.2 1.4-2.5 1.4-2.5.5-2.5 1.5S10.7 16 12 16s2.5-.5 2.5-1.5",
    bank: "M4 10 12 4l8 6M6 10v8m4-8v8m4-8v8m4-8v8M4 20h16",
    bolt: "M13 3 6 13h5l-1 8 7-10h-5z",
    bull: "M5 5c0 3 2 4.5 4 5m10-5c0 3-2 4.5-4 5M8 10c-1 5 1 9 4 9s5-4 4-9H8zM10.5 15h.01M13.5 15h.01",
    key: "M14 10a4 4 0 1 0-1.5 3.1L20 20.5V17h3M10 9h.01",
    clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 4v4l3 2",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    mute: "M11 5 6 9H3v6h3l5 4zM16 9l5 6m0-6-5 6",
    crown: "M4 18h16M5 18 4 8l5 4 3-7 3 7 5-4-1 10",
    users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-6 8c0-3 3-5 6-5s6 2 6 5M17 11a2.5 2.5 0 1 0 0-5M16 14c3 0 5 2 5 5",
    check: "M5 12.5 10 17.5 19 7",
    cross: "M6 6l12 12M18 6 6 18",
    star: "M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6L12 16.7 6.7 19.6l1.1-6L3.4 9.4l6-.8z",
    skip: "M5 5l9 7-9 7zM17 5v14",
    shuffle: "M4 7h4l8 10h4M4 17h4l3-4M13 11l3-4h4M17 4l3 3-3 3M17 14l3 3-3 3",
    redo: "M20 11a8 8 0 1 0-2.3 6M20 5v6h-6",
    user_x: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm-6 9c0-3 3-5.5 6-5.5s6 2.5 6 5.5M17 8l5 5m0-5-5 5",
    pause: "M8 5v14M16 5v14",
    play: "M7 4l13 8-13 8z",
    spin: "M12 3a9 9 0 1 0 9 9M12 7v5l3 2M21 3v5h-5",
    tag: "M3 12V4h8l10 10-8 8zM7.5 8h.01",
    target: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 3h.01",
    q: "M9.2 9a3 3 0 1 1 4.4 2.6c-1 .6-1.6 1.2-1.6 2.4M12 17.5h.01",
    ghost: "M6 20V10a6 6 0 0 1 12 0v10l-2.4-2-2.1 2-1.5-2-1.5 2-2.1-2zM10 10h.01M14 10h.01",
    dice: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"
  };
  var root = null;
  var tvOn = false;
  var chipSig = "";
  var rings = [];
  var tick = 0;
  var toastEl = null;
  var toastTimer = 0;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function icon(name) {
    var d = P[name];
    if (!d) return "";
    return '<svg class="gn-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function bar() { return document.querySelector(".game-bar"); }
  function mount() {
    if (root && root.isConnected !== false && document.body.contains(root)) return root;
    var b = bar();
    if (!b) return null;
    root = document.createElement("div");
    root.className = "gn-hud";
    root.id = "gn-hud";
    root.setAttribute("role", "status");
    root.setAttribute("aria-live", "polite");
    root.hidden = true;
    var title = b.querySelector(".game-bar-title");
    if (title && title.parentNode === b) b.insertBefore(root, title.nextSibling);
    else b.appendChild(root);
    return root;
  }
  function ringHtml(c) {
    var r = c.ring;
    var R = 11;
    var C = 2 * Math.PI * R;
    return '<span class="gn-ring" data-ring="' + rings.length + '"><svg viewBox="0 0 28 28" aria-hidden="true"><circle class="gn-ring-bg" cx="14" cy="14" r="' + R + '"/><circle class="gn-ring-fg" cx="14" cy="14" r="' + R + '" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="0"/></svg><b></b></span>';
  }
  function chipHtml(c) {
    var cls = "gn-chip" + (c.tone ? " is-" + c.tone : "") + (c.ring ? " has-ring" : "") + (c.id ? " k-" + c.id : "");
    var inner = "";
    if (c.ring) { inner += ringHtml(c); rings.push(c.ring); }
    else {
      if (c.dot) inner += '<i class="gn-dot" style="background:' + esc(c.dot) + '"></i>';
      if (c.icon) inner += icon(c.icon);
      if (c.text != null && c.text !== "") inner += "<b>" + esc(c.text) + "</b>";
    }
    return '<span class="' + cls + '"' + (c.label ? ' aria-label="' + esc(c.label) + '" title="' + esc(c.label) + '"' : "") + ">" + inner + "</span>";
  }
  function paintRings() {
    if (!root) return;
    var els = root.querySelectorAll(".gn-ring");
    for (var i = 0; i < els.length; i++) {
      var r = rings[parseInt(els[i].getAttribute("data-ring"), 10)];
      if (!r) continue;
      var now = r.now ? r.now() : Date.now();
      var left = Math.max(0, (r.endsAt - now) / 1000);
      var total = r.total || Math.max(left, 1);
      var frac = Math.max(0, Math.min(1, left / total));
      var fg = els[i].querySelector(".gn-ring-fg");
      var C = 2 * Math.PI * 11;
      if (fg) fg.setAttribute("stroke-dashoffset", (C * (1 - frac)).toFixed(1));
      var n = Math.ceil(left);
      var b = els[i].querySelector("b");
      if (b && b.textContent !== String(n)) b.textContent = String(n);
      var chip = els[i].parentNode;
      var low = left <= 5;
      if (chip && (chip.className.indexOf("is-low") !== -1) !== low) {
        chip.className = chip.className.replace(/ ?is-low/, "") + (low ? " is-low" : "");
      }
    }
  }
  function ensureTick() {
    if (tick || !rings.length) return;
    tick = window.setInterval(function () {
      if (!rings.length) { window.clearInterval(tick); tick = 0; return; }
      paintRings();
    }, 250);
  }

  function setTv(on) {
    on = !!on;
    var de = document.documentElement;
    if (on === tvOn && de.classList.contains("gn-tv") === on) return;
    tvOn = on;
    de.classList.toggle("gn-tv", on);
  }

  var api = {
    tv: function () { return tvOn; },
    set: function (st) {
      st = st || {};
      var de = document.documentElement;
      setTv(st.tv);
      de.classList.toggle("gn-ingame", !!st.ingame);
      if (st.stage) de.setAttribute("data-gn-stage", st.stage); else de.removeAttribute("data-gn-stage");
      var el = mount();
      if (!el) return;
      var chips = st.chips || [];
      var sig = JSON.stringify(chips.map(function (c) { return [c.id, c.icon, c.text, c.tone, c.dot, c.label, c.ring && c.ring.endsAt, c.ring && c.ring.total]; })) + (st.ingame ? "1" : "0");
      if (sig !== chipSig) {
        chipSig = sig;
        rings = [];
        el.innerHTML = chips.map(chipHtml).join("");
        el.hidden = !chips.length;
      }
      de.classList.toggle("gn-hud-on", !!chips.length);
      paintRings();
      ensureTick();
    },
    clear: function () { api.set({ tv: tvOn, ingame: false, chips: [] }); },
    icon: icon,
    toast: function (text, opts) {
      opts = opts || {};
      if (!text) return;
      if (!toastEl) {
        toastEl = document.createElement("div");
        toastEl.className = "gn-toast";
        toastEl.setAttribute("role", "status");
        toastEl.setAttribute("aria-live", "polite");
        document.body.appendChild(toastEl);
      }
      toastEl.className = "gn-toast" + (opts.tone ? " is-" + opts.tone : "");
      toastEl.innerHTML = (opts.icon ? icon(opts.icon) : "") + "<span>" + esc(text) + "</span>";
      void toastEl.offsetWidth;
      toastEl.className += " is-on";
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () { if (toastEl) toastEl.className = toastEl.className.replace(" is-on", ""); }, opts.ms || 2600);
    }
  };
  window.GnHud = api;
})();

/* QR landing: a phone that opens a game page with ?room=CODE (the TV's QR)
   gets a bare join screen: game name, the code (already filled), your name
   (remembered from last time), one big Join. No header, no explanations, no
   colour or host options (the first phone in becomes host by itself). */
(function () {
  var root = document.documentElement;
  if (!/[?&]room=[A-Za-z0-9]{4}/.test(location.search)) return;
  var NAME_KEY = "gn-name";
  root.className += " gn-land";
  function remembered() { try { return localStorage.getItem(NAME_KEY) || ""; } catch (e) { return ""; } }
  function setup() {
    var gate = document.getElementById("gate");
    var form = document.getElementById("join-form");
    var code = document.getElementById("join-code");
    var nameIn = document.getElementById("join-name");
    if (!gate || !form || !code || !nameIn) return;
    var game = (document.title.split(/\s[\u00b7|-]\s/)[0] || "Game Night").replace(/^TV\s+/, "").replace(/\s+TV$/, "");
    var head = document.createElement("div");
    head.className = "gn-land-head";
    head.innerHTML = '<p class="gn-land-kicker">Join</p><h1 class="gn-land-title"></h1>';
    head.lastChild.textContent = game;
    gate.insertBefore(head, gate.firstChild);
    /* Name from last time, in case the game page had nothing saved. */
    function fill() {
      if (!nameIn.value && remembered()) {
        nameIn.value = remembered();
        try { nameIn.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
      }
    }
    form.addEventListener("submit", function () {
      var v = (nameIn.value || "").replace(/^\s+|\s+$/g, "");
      if (v) { try { localStorage.setItem(NAME_KEY, v); } catch (e) {} }
    }, true);
    function sync() {
      var on = !gate.hidden;
      root.className = root.className.replace(/\sgn-gate\b/g, "") + (on ? " gn-gate" : "");
      if (on) {
        fill();
        if (!nameIn.value) { try { nameIn.focus(); } catch (e) {} }
      }
    }
    sync();
    if (window.MutationObserver) new MutationObserver(sync).observe(gate, { attributes: true, attributeFilter: ["hidden"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup); else setup();
})();
