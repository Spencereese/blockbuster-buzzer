/* Codenames spymaster key.
   A 4-character code seeds the card, so a second phone that types the
   same code shows the same key. The starting team has 9 agents, the other
   team 8, plus 7 bystanders and 1 assassin. The cover stays up on load so
   the phone can be passed around without showing the key. */
(function () {
  var KEY = "bb-hub-codenames";
  var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var root = document.getElementById("app");
  var code = loadCode();
  var view = "cover";
  var asking = "";
  var peeking = false;

  function validCode(value) {
    return typeof value === "string" && new RegExp("^[" + ALPHABET + "]{4}$").test(value);
  }

  function loadCode() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && validCode(saved.code)) return saved.code;
    } catch (e) {}
    var fresh = newCode();
    store(fresh);
    return fresh;
  }

  function store(value) {
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, code: value })); } catch (e) {}
  }

  function newCode(avoid) {
    var out = "";
    do {
      out = "";
      var bytes = new Uint8Array(4);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
      else for (var j = 0; j < 4; j++) bytes[j] = Math.floor(Math.random() * 256);
      for (var i = 0; i < 4; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
    } while (out === avoid);
    return out;
  }

  function seedOf(value) {
    var h = 2166136261;
    for (var i = 0; i < value.length; i++) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rng(seed) {
    var a = seed || 1;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function deal(value) {
    var rand = rng(seedOf("codenames:" + value));
    var start = rand() < 0.5 ? "red" : "blue";
    var other = start === "red" ? "blue" : "red";
    var cards = [];
    var i;
    for (i = 0; i < 9; i++) cards.push(start);
    for (i = 0; i < 8; i++) cards.push(other);
    for (i = 0; i < 7; i++) cards.push("bystander");
    cards.push("assassin");
    for (i = cards.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = cards[i];
      cards[i] = cards[j];
      cards[j] = tmp;
    }
    return { start: start, other: other, cards: cards };
  }

  window.CodenamesKey = { deal: deal, current: function () { return code; } };

  var NAMES = { red: "Red agent", blue: "Blue agent", bystander: "Bystander", assassin: "Assassin" };
  var lock = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5a5 5 0 0 0-5 5V10H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7.5a5 5 0 0 0-5-5zm-3 5a3 3 0 1 1 6 0V10H9V7.5z"/></svg>';

  function coverHtml() {
    return '<section class="cn-cover" id="cover" aria-label="Key hidden">' +
      '<div class="cn-lock">' + lock + "</div>" +
      '<p class="kicker">Spymasters only</p>' +
      '<h2 class="cn-cover-title">Key hidden</h2>' +
      '<p class="game-sub">Pass the phone face down. Press and hold here to peek.</p>' +
      "</section>" +
      '<button type="button" class="btn btn-gold" id="reveal">Reveal key</button>';
  }

  function keyHtml() {
    var key = deal(code);
    var cells = key.cards.map(function (kind, i) {
      return '<span class="cn-cell is-' + kind + '" role="img" aria-label="Row ' + (Math.floor(i / 5) + 1) + ", column " + (i % 5 + 1) + ": " + NAMES[kind] + '"></span>';
    }).join("");
    var startName = key.start === "red" ? "Red" : "Blue";
    var otherName = key.other === "red" ? "Red" : "Blue";
    var actions;
    if (asking === "new") {
      actions = '<p class="game-sub cn-ask">Replace this key? Both spymasters will need the new one.</p>' +
        '<div class="row-actions"><button type="button" class="btn btn-ghost" id="cancel">Cancel</button><button type="button" class="btn btn-danger" id="new-yes">New key</button></div>';
    } else if (asking === "code") {
      actions = '<form class="cn-code-form" id="code-form" autocomplete="off">' +
        '<input id="code-input" type="text" maxlength="4" autocapitalize="characters" spellcheck="false" placeholder="CODE" aria-label="Key code from the other phone">' +
        '<button class="btn btn-gold" type="submit">Show</button></form>' +
        '<p class="error" id="code-error" role="alert"></p>' +
        '<button type="button" class="text-btn" id="cancel">Cancel</button>';
    } else {
      actions = '<div class="row-actions"><button type="button" class="btn btn-ghost" id="hide">Hide</button><button type="button" class="btn btn-ghost" id="new">New key</button></div>' +
        '<button type="button" class="text-btn" id="use-code">Use a code from another phone</button>';
    }
    return '<div class="cn-head">' +
      '<span class="cn-start is-' + key.start + '">' + startName + " goes first</span>" +
      '<span class="cn-code">Code <b>' + code + "</b></span></div>" +
      '<div class="cn-card is-' + key.start + '" id="key-card"><div class="cn-grid">' + cells + "</div></div>" +
      '<p class="cn-legend"><span><i class="is-' + key.start + '"></i>' + startName + " 9</span><span><i class=\"is-" + key.other + '"></i>' + otherName + " 8</span>" +
      '<span><i class="is-bystander"></i>Bystander 7</span><span><i class="is-assassin"></i>Assassin 1</span></p>' +
      (peeking ? '<p class="fine">Let go to hide.</p>' : actions);
  }

  function render() {
    root.innerHTML = view === "key" || peeking ? keyHtml() : coverHtml();
    root.classList.toggle("is-peek", peeking);
    if (asking === "code") {
      var input = document.getElementById("code-input");
      if (input) input.focus();
    }
  }

  function endPeek() {
    if (!peeking) return;
    peeking = false;
    render();
  }

  root.addEventListener("pointerdown", function (event) {
    if (view !== "cover" || !event.target.closest || !event.target.closest("#cover")) return;
    event.preventDefault();
    peeking = true;
    render();
  });
  window.addEventListener("pointerup", endPeek);
  window.addEventListener("pointercancel", endPeek);
  window.addEventListener("blur", endPeek);
  root.addEventListener("contextmenu", function (event) {
    if (view === "cover" || peeking) event.preventDefault();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && view === "key") {
      view = "cover";
      asking = "";
      render();
    }
  });

  root.addEventListener("click", function (event) {
    var t = event.target.closest ? event.target.closest("button") : null;
    if (!t) return;
    if (t.id === "reveal") view = "key";
    if (t.id === "hide") { view = "cover"; asking = ""; }
    if (t.id === "new") asking = "new";
    if (t.id === "use-code") asking = "code";
    if (t.id === "cancel") asking = "";
    if (t.id === "new-yes") {
      code = newCode(code);
      store(code);
      asking = "";
    }
    if (t.type !== "submit") render();
  });

  root.addEventListener("input", function (event) {
    if (event.target.id !== "code-input") return;
    var t = event.target;
    var next = t.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    if (t.value !== next) t.value = next;
  });

  root.addEventListener("submit", function (event) {
    if (event.target.id !== "code-form") return;
    event.preventDefault();
    var value = document.getElementById("code-input").value.toUpperCase();
    if (!validCode(value)) {
      document.getElementById("code-error").textContent = "Codes are 4 letters and numbers, like " + code + ".";
      return;
    }
    code = value;
    store(code);
    asking = "";
    render();
  });

  render();
})();
