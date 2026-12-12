/* Phone game menu (menu.html?g=<id>). Touch, or arrows + Enter + Escape on a
   keyboard. Every move ticks (HubSound honors Quiet mode). */
(function () {
  var T = window.GnTeaser, HUB = window.HUB;
  var m = /[?&]g=([a-z0-9]+)/.exec(location.search), id = m ? m[1] : "";
  var game = null, i;
  if (HUB) for (i = 0; i < HUB.companions.length; i++) if (HUB.companions[i].id === id) game = HUB.companions[i];
  var meta = T && T.meta(id);
  if (!game || !meta || !T.has(id)) { location.replace("index.html"); return; }

  var root = document.getElementById("gmenu");
  var rs = document.documentElement.style;
  rs.setProperty("--gm-accent", meta.accent);
  rs.setProperty("--gm-ink", meta.ink);
  rs.setProperty("--gm-base", meta.base);
  rs.background = meta.base;
  var theme = document.querySelector('meta[name="theme-color"]');
  if (theme) theme.setAttribute("content", meta.base);
  document.title = game.title + " \u00B7 Game Night";

  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var p = game.players || [2, 8], mins = game.mins || 20, steps = T.steps(id), stepHtml = "";
  for (i = 0; i < steps.length; i++) {
    stepHtml += (i ? '<span class="gmenu-arrow">' + T.icon("back") + "</span>" : "") +
      '<span class="gmenu-step"><span class="pic">' + steps[i].pic + "</span><b>" + esc(steps[i].label) + "</b></span>";
  }
  function item(key, cls, ico, label, tail) {
    return '<li><button type="button" class="gmenu-item ' + cls + '" data-key="' + key + '"><span class="ico">' + T.icon(ico) + '</span><span class="lab">' + label + "</span>" +
      (tail || '<span class="gmenu-pt">' + T.icon("play") + "</span>") + "</button></li>";
  }
  /* Needs-a-TV games open a room-code form unless a TV is already connected. */
  function playNeedsCode() {
    var C = window.GnCastMode;
    return !!game.needsTv && !(C && C.active());
  }
  function paintPlay() {
    var btn = root.querySelector('[data-key="play"]');
    if (!btn) return;
    var code = playNeedsCode();
    var lab = btn.querySelector(".lab");
    if (lab) lab.textContent = code ? "Enter TV code" : "Play";
    btn.className = btn.className.replace(/\s*is-code/g, "") + (code ? " is-code" : "");
  }
  /* Sound shows its state as a switch (lit and right = on) and in its label. */
  function sw(on) { return '<span class="gm-switch' + (on ? " is-on" : "") + '" aria-hidden="true"><i></i></span>'; }
  var quiet = !!(window.HubSound && window.HubSound.quiet());
  root.innerHTML =
    '<div class="gmenu-stage">' + T.html(id, "stage") + "</div>" +
    '<div class="gmenu-head"><h1 class="gmenu-title">' + esc(game.title) + "</h1>" +
    '<div class="gmenu-chips"><span class="gm-chip">' + T.icon("people") + p[0] + "\u2013" + p[1] + "</span>" +
    '<span class="gm-chip">' + T.icon("clock") + mins + "</span>" +
    (meta.credit ? '<span class="gm-chip">by ' + esc(meta.credit) + "</span>" : "") + "</div></div>" +
    '<ul class="gmenu-list">' +
    item("play", "is-play" + (playNeedsCode() ? " is-code" : ""), "play", playNeedsCode() ? "Enter TV code" : "Play") +
    item("how", "", "help", "How to play") +
    '<li class="gmenu-how" id="gmenu-how"><div class="gmenu-steps">' + stepHtml + "</div></li>" +
    item("snd", quiet ? "is-off" : "", quiet ? "mute" : "sound", quiet ? "Sound off" : "Sound on", sw(!quiet)) +
    item("back", "", "back", "Back") +
    "</ul>";
  /* The how-to panel is not a menu item; it opens under its row. */
  var how = document.getElementById("gmenu-how");
  var btns = root.querySelectorAll(".gmenu-item"), keys = [], at = 0;
  for (i = 0; i < btns.length; i++) keys.push(btns[i].getAttribute("data-key"));
  T.watch(root);

  function tick() {
    if (!window.HubSound) return;
    window.HubSound.play([{ freq: 880, dur: 0.045 }]);
    window.HubSound.vibrate(6);
  }
  function focus(n, quietly) {
    var k;
    at = Math.max(0, Math.min(btns.length - 1, n));
    for (k = 0; k < btns.length; k++) btns[k].className = btns[k].className.replace(/\s*is-focus/g, "") + (k === at ? " is-focus" : "");
    if (btns[at].focus) { try { btns[at].focus({ preventScroll: true }); } catch (e) { btns[at].focus(); } }
    if (!quietly) tick();
  }
  function markPlayed() {
    try {
      var seen = JSON.parse(localStorage.getItem("gn-last-played") || "{}") || {};
      seen[id] = Date.now();
      localStorage.setItem("gn-last-played", JSON.stringify(seen));
    } catch (e) {}
  }
  function go(url) {
    var b = btns[at];
    b.className += " is-hit";
    window.setTimeout(function () { location.href = url; }, 110);
  }
  function setSound(btn) {
    if (!window.HubSound) return;
    var s = window.HubSound.load();
    window.HubSound.save({ volume: s.volume, quiet: !s.quiet });
    var off = window.HubSound.quiet();
    btn.className = "gmenu-item" + (off ? " is-off" : "") + " is-focus";
    btn.querySelector(".ico").innerHTML = T.icon(off ? "mute" : "sound");
    var swEl = btn.querySelector(".gm-switch");
    if (swEl) swEl.className = "gm-switch" + (off ? "" : " is-on");
    var lab = btn.querySelector(".lab");
    if (lab) lab.textContent = off ? "Sound off" : "Sound on";
    btn.setAttribute("aria-pressed", off ? "false" : "true");
    if (!off) tick();
  }
  function activate() {
    var key = keys[at];
    if (key === "play") {
      markPlayed();
      /* Cast mode: the TV starts this game in its lobby room; this phone
         follows room.game to the controller (cast-mode.js). */
      var C = window.GnCastMode;
      if (C && C.active() && C.pick(id)) { btns[at].className += " is-hit"; return; }
      var href = meta.href;
      if (playNeedsCode() && href.indexOf("join=1") === -1) href += (href.indexOf("?") === -1 ? "?" : "&") + "join=1";
      go(href);
    }
    else if (key === "how") how.className = how.className.indexOf("is-open") === -1 ? "gmenu-how is-open" : "gmenu-how";
    else if (key === "snd") setSound(btns[at]);
    else if (key === "back") go("index.html");
  }
  root.addEventListener("click", function (ev) {
    var el = ev.target;
    while (el && el !== root && !(el.getAttribute && el.getAttribute("data-key"))) el = el.parentNode;
    if (!el || el === root) return;
    var n = 0;
    for (var k = 0; k < keys.length; k++) if (keys[k] === el.getAttribute("data-key")) n = k;
    focus(n);
    activate();
  });
  document.addEventListener("keydown", function (ev) {
    var k = ev.key, used = true;
    if (k === "ArrowDown") focus(at + 1);
    else if (k === "ArrowUp") focus(at - 1);
    else if (k === "Enter" || k === " ") { if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-key")) { ev.preventDefault(); activate(); } else used = false; }
    else if (k === "Escape" || k === "Backspace") { at = keys.length - 1; activate(); }
    else used = false;
    if (used && k !== "Enter" && k !== " ") ev.preventDefault();
  });
  focus(0, true);
  if (window.GnCastMode && window.GnCastMode.on) window.GnCastMode.on(paintPlay);
  /* Back from a game returns here: focus Play again. */
  window.addEventListener("pageshow", function (ev) {
    if (ev.persisted) { for (var k = 0; k < btns.length; k++) btns[k].className = btns[k].className.replace(/\s*is-hit/g, ""); focus(0, true); }
  });
})();
