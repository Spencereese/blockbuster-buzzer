/* Static and demo screens for ?demo=dial|clue|reveal. No room, no network.
   The phone app leaves these alone when this file paints them. */
(function () {
  "use strict";
  var q = "";
  try { q = new URLSearchParams(location.search).get("demo") || ""; } catch (e) { q = ""; }
  if (q !== "dial" && q !== "clue" && q !== "reveal") return;
  var E = window.DialInEngine;
  if (!E) return;
  window.DIAL_SHOT = q;

  var gate = document.getElementById("gate");
  var play = document.getElementById("play");
  var view = document.getElementById("view");
  if (gate) gate.hidden = true;
  if (play) play.hidden = false;

  var spec = { L: "Cold", R: "Hot" };
  var target = 28;
  var needle = q === "dial" ? 62 : target;
  var showZones = q !== "dial";

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function frame(open) {
    var clue = q === "dial" ? '<p class="di-clue">Soup</p>' : "";
    var actions = "";
    if (q === "clue") {
      actions = '<div class="di-actions"><input class="di-clue-in" id="clue" maxlength="40" placeholder="Type your clue" autocomplete="off"><button type="button" class="btn btn-gold di-go" id="ready">Clue Ready</button></div>';
    } else if (q === "dial") {
      actions = '<div class="di-actions"><button type="button" class="btn btn-gold di-lock" id="lock">Lock in</button></div>';
    } else {
      actions = '<ul class="di-results"><li class="is-bull"><i style="background:#4dabf7"></i><span>Sam</span><b class="di-delta">+4</b></li><li class="is-miss"><i style="background:#f783ac"></i><span>Alex</span><b class="di-delta">+0</b></li></ul>';
    }
    var shades = q === "reveal" ? '<div class="di-shade di-shade-l"></div><div class="di-shade di-shade-r"></div>' : "";
    return '<div class="di-play"><div class="di-poles"><p class="di-pole">' + esc(spec.L) + '</p><p class="di-pole">' + esc(spec.R) + '</p></div>' +
      clue + '<div class="di-stage' + (open ? " is-open" : "") + '" id="stage"><div class="di-svg-slot" id="slot"></div>' + shades + "</div>" + actions + "</div>";
  }
  function paint(progress) {
    var t = progress == null ? 1 : progress;
    view.innerHTML = frame(t > 0.08);
    var slot = document.getElementById("slot");
    var marks = [];
    var needles = [];
    if (q === "reveal") {
      needles = [{ pos: 50 + (30 - 50) * t, color: "#4dabf7" }, { pos: 50 + (78 - 50) * t, color: "#f783ac" }];
      if (t > 0.72) marks = [{ pos: 30, color: "#4dabf7", label: "Sam" }, { pos: 78, color: "#f783ac", label: "Alex" }];
    }
    var n = q === "reveal" ? 50 + (target - 50) * t : needle;
    slot.innerHTML = E.dialSvg({ needle: n, showZones: q === "reveal" ? t > 0.18 : showZones, target: target, markers: marks, needles: needles });
    var rows = view.querySelector(".di-results");
    if (rows && t > 0.62) rows.className += " is-in";
  }
  if (q === "reveal") {
    var started = Date.now();
    paint(0);
    var step = function () {
      var t = Math.min(1, (Date.now() - started) / 1100);
      var stage = document.getElementById("stage");
      var slot = document.getElementById("slot");
      if (!slot) { paint(t); }
      else {
        if (stage && t > 0.08) stage.className = "di-stage is-open";
        var needles = [{ pos: 50 + (30 - 50) * t, color: "#4dabf7" }, { pos: 50 + (78 - 50) * t, color: "#f783ac" }];
        var marks = t > 0.72 ? [{ pos: 30, color: "#4dabf7", label: "Sam" }, { pos: 78, color: "#f783ac", label: "Alex" }] : [];
        slot.innerHTML = E.dialSvg({ needle: 50 + (target - 50) * t, showZones: t > 0.18, target: target, markers: marks, needles: needles });
        var rows = view.querySelector(".di-results");
        if (rows && t > 0.62) rows.className = "di-results is-in";
      }
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  } else paint(1);

  function posFrom(svg, ev) {
    var r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return needle;
    var vb = svg.viewBox.baseVal;
    var x = ((ev.clientX - r.left) / r.width) * vb.width;
    var y = ((ev.clientY - r.top) / r.height) * vb.height;
    var deg = Math.atan2((vb.height - 26) - y, x - vb.width / 2) * 180 / Math.PI;
    return E.posFromDeg(deg);
  }
  if (q === "dial") {
    view.addEventListener("pointerdown", function (ev) {
      var svg = view.querySelector(".di-svg");
      if (!svg || !ev.target.closest || !ev.target.closest(".di-svg")) return;
      ev.preventDefault();
      document.documentElement.classList.add("di-lock");
      try { view.setPointerCapture(ev.pointerId); } catch (e) {}
      var move = function (e) {
        var live = view.querySelector(".di-svg") || svg;
        needle = posFrom(live, e);
        var slot = document.getElementById("slot");
        if (slot) slot.innerHTML = E.dialSvg({ needle: needle, showZones: false, target: null });
      };
      var up = function () {
        document.documentElement.classList.remove("di-lock");
        view.removeEventListener("pointermove", move);
        view.removeEventListener("pointerup", up);
      };
      move(ev);
      view.addEventListener("pointermove", move);
      view.addEventListener("pointerup", up);
    });
  }
})();
