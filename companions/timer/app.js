(function () {
  var KEY = "gn-timer-sec";
  var PRESETS = [15, 30, 60, 90, 180, 300];
  var $ = function (id) { return document.getElementById(id); };
  var timeEl = $("time"), presets = $("presets"), go = $("go"), reset = $("reset");
  if (!timeEl || !presets || !go) return;

  function load() {
    try { var n = parseInt(localStorage.getItem(KEY), 10); if (n > 0 && n <= 36000) return n; } catch (e) {}
    return 60;
  }
  function save(n) { try { localStorage.setItem(KEY, String(n)); } catch (e) {} }

  var total = load();
  var left = total;
  var running = false;
  var endAt = 0;
  var tick = 0;

  function fmt(sec) {
    sec = Math.max(0, Math.ceil(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  function paint() {
    timeEl.textContent = fmt(left);
    timeEl.classList.toggle("is-low", running && left <= 10 && left > 0);
    go.textContent = running ? "Pause" : (left > 0 && left < total ? "Resume" : "Start");
    var pressed = PRESETS.indexOf(total) !== -1 && left === total && !running;
    [].forEach.call(presets.querySelectorAll("[data-sec]"), function (b) {
      b.setAttribute("aria-pressed", pressed && Number(b.getAttribute("data-sec")) === total ? "true" : "false");
    });
  }
  function setTotal(n) {
    n = Math.max(1, Math.min(36000, Math.round(n)));
    total = n;
    left = n;
    running = false;
    clearInterval(tick);
    save(n);
    paint();
  }
  function remain() { return Math.max(0, (endAt - Date.now()) / 1000); }
  function done() {
    running = false;
    left = 0;
    clearInterval(tick);
    paint();
    var sound = window.HubSound;
    if (sound) {
      if (sound.quiet && sound.quiet()) { sound.flash(); sound.vibrate([200, 80, 200, 80, 400]); }
      else {
        sound.play([{ freq: 880, dur: 0.16, at: 0 }, { freq: 660, dur: 0.2, at: 0.18 }, { freq: 990, dur: 0.28, at: 0.4 }]);
        sound.vibrate([200, 80, 200, 80, 400]);
      }
    }
  }
  function start() {
    if (left <= 0) left = total;
    endAt = Date.now() + left * 1000;
    running = true;
    clearInterval(tick);
    tick = setInterval(function () {
      left = remain();
      if (left <= 0) done();
      else paint();
    }, 100);
    paint();
  }
  function pause() {
    left = remain();
    running = false;
    clearInterval(tick);
    paint();
  }

  presets.addEventListener("click", function (e) {
    var b = e.target.closest("[data-sec]");
    if (b) setTotal(Number(b.getAttribute("data-sec")));
  });
  $("minus").addEventListener("click", function () { setTotal((running ? remain() : left) - 10); });
  $("plus").addEventListener("click", function () { setTotal((running ? remain() : left) + 10); });
  go.addEventListener("click", function () { if (running) pause(); else start(); });
  reset.addEventListener("click", function () { setTotal(total); });
  paint();
})();
