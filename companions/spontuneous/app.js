(function () {
  var KEY = "bb-hub-spontuneous";
  var state = load();
  var timerId = 0;
  var rafId = 0;
  var resetArmed = false;
  var lastCue = 0;

  var timeEl = document.getElementById("time");
  var alarmEl = document.getElementById("alarm");
  var toggleBtn = document.getElementById("toggle");
  var secondsInput = document.getElementById("seconds");
  var scoreList = document.getElementById("scores");

  function load() {
    var fresh = { v: 1, seconds: 15, nextId: 3, players: [
      { id: "p1", name: "Team 1", score: 0 },
      { id: "p2", name: "Team 2", score: 0 }
    ] };
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!saved || !Array.isArray(saved.players) || !saved.players.length) return fresh;
      saved.seconds = clampSeconds(saved.seconds);
      if (!saved.nextId) saved.nextId = saved.players.length + 1;
      saved.running = false;
      saved.remainMs = null;
      saved.ended = false;
      return saved;
    } catch (e) {
      return fresh;
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 1,
        seconds: state.seconds,
        nextId: state.nextId,
        players: state.players
      }));
    } catch (e) {}
  }

  function clampSeconds(value) {
    var n = parseInt(value, 10);
    if (!n || n < 1) return 15;
    if (n > 180) return 180;
    return n;
  }

  function format(ms) {
    var s = Math.ceil(ms / 1000);
    if (s < 0) s = 0;
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }

  function sound() {
    return window.HubSound;
  }

  function buzz() {
    var hub = sound();
    if (!hub) return;
    if (hub.play([{ freq: 880, dur: 0.09 }, { freq: 1175, at: 0.1, dur: 0.11 }])) hub.vibrate(20);
    else {
      hub.vibrate([40, 30, 70]);
      hub.flash();
    }
  }

  function alarm() {
    var hub = sound();
    if (!hub) return;
    if (hub.play([
      { freq: 988, dur: 0.1 },
      { freq: 1318, at: 0.12, dur: 0.1 },
      { freq: 988, at: 0.24, dur: 0.14 }
    ])) hub.vibrate([30, 20, 40]);
    else {
      hub.vibrate([90, 50, 140, 50, 200]);
      hub.flash();
      setTimeout(hub.flash, 180);
      setTimeout(hub.flash, 360);
    }
  }

  function quietCue(left) {
    var hub = sound();
    if (!hub || !hub.quiet()) return;
    var sec = Math.ceil(left / 1000);
    if (sec > 0 && sec <= 5 && sec !== lastCue) {
      lastCue = sec;
      hub.vibrate(30);
      hub.flash();
    }
  }

  function fullMs() {
    return state.seconds * 1000;
  }

  function paintTime(ms) {
    timeEl.textContent = format(ms);
    timeEl.classList.toggle("is-urgent", state.running && ms <= 5000 && ms > 0);
  }

  function paintToggle() {
    if (state.running) toggleBtn.textContent = "Pause";
    else if (state.remainMs != null && state.remainMs < fullMs() - 40 && !state.ended) toggleBtn.textContent = "Resume";
    else toggleBtn.textContent = "Start";
  }

  function paintPresets() {
    var buttons = document.querySelectorAll("#presets button");
    for (var i = 0; i < buttons.length; i++) {
      var n = parseInt(buttons[i].getAttribute("data-seconds"), 10);
      buttons[i].setAttribute("aria-pressed", n === state.seconds ? "true" : "false");
    }
    secondsInput.value = String(state.seconds);
  }

  function paintScores() {
    scoreList.innerHTML = state.players.map(function (player, index) {
      return '<li class="score">' +
        '<input class="name" data-id="' + player.id + '" aria-label="Name ' + (index + 1) + '" value="' + escapeAttr(player.name) + '" maxlength="24">' +
        '<button type="button" class="step" data-act="minus" data-id="' + player.id + '" aria-label="Minus for ' + escapeAttr(player.name || "team") + '">−</button>' +
        '<span class="pts" data-pts="' + player.id + '">' + player.score + "</span>" +
        '<button type="button" class="step" data-act="plus" data-id="' + player.id + '" aria-label="Plus for ' + escapeAttr(player.name || "team") + '">+</button>' +
        '<button type="button" class="step" data-act="remove" data-id="' + player.id + '" aria-label="Remove ' + escapeAttr(player.name || "team") + '"' + (state.players.length < 2 ? " disabled" : "") + ">×</button>" +
        "</li>";
    }).join("");
  }

  function escapeAttr(value) {
    return String(value || "").replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function stopClock() {
    clearTimeout(timerId);
    cancelAnimationFrame(rafId);
  }

  function tick() {
    if (!state.running) return;
    var left = Math.max(0, state.deadline - performance.now());
    paintTime(left);
    quietCue(left);
    if (left <= 0) return;
    rafId = requestAnimationFrame(tick);
  }

  function finish() {
    if (state.ended) return;
    state.running = false;
    state.ended = true;
    state.remainMs = 0;
    stopClock();
    paintTime(0);
    paintToggle();
    alarmEl.hidden = false;
    document.body.classList.add("is-alarm");
    alarm();
    if (window.HubStats) window.HubStats.bump({ game: "spontuneous", timeouts: 1 });
  }

  function start() {
    var fresh = !(state.remainMs != null && state.remainMs < fullMs() - 40 && !state.ended);
    lastCue = 0;
    state.ended = false;
    alarmEl.hidden = true;
    document.body.classList.remove("is-alarm");
    var ms = state.remainMs == null || state.remainMs <= 0 ? fullMs() : state.remainMs;
    state.running = true;
    state.deadline = performance.now() + ms;
    stopClock();
    timerId = setTimeout(finish, ms);
    tick();
    paintToggle();
    if (fresh && window.HubStats) window.HubStats.bump({ game: "spontuneous", rounds: 1 });
  }

  function pause() {
    var left = Math.max(0, state.deadline - performance.now());
    state.running = false;
    state.remainMs = left;
    stopClock();
    paintTime(left);
    paintToggle();
  }

  function resetTimer() {
    state.running = false;
    state.ended = false;
    state.remainMs = fullMs();
    stopClock();
    alarmEl.hidden = true;
    document.body.classList.remove("is-alarm");
    paintTime(state.remainMs);
    paintToggle();
  }

  function setSeconds(n) {
    state.seconds = clampSeconds(n);
    save();
    paintPresets();
    if (!state.running) {
      state.remainMs = fullMs();
      state.ended = false;
      alarmEl.hidden = true;
      paintTime(state.remainMs);
      paintToggle();
    }
  }

  var gearBtn = document.getElementById("gear");
  var presetsEl = document.getElementById("presets");
  if (gearBtn && presetsEl) {
    gearBtn.addEventListener("click", function () {
      var open = presetsEl.hidden;
      presetsEl.hidden = !open;
      gearBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  document.getElementById("presets").addEventListener("click", function (event) {
    var button = event.target.closest("[data-seconds]");
    if (!button) return;
    if (state.running) pause();
    setSeconds(button.getAttribute("data-seconds"));
  });

  secondsInput.addEventListener("change", function () {
    if (state.running) pause();
    setSeconds(secondsInput.value);
  });

  toggleBtn.addEventListener("click", function () {
    if (state.running) pause();
    else start();
  });

  document.getElementById("reset").addEventListener("click", resetTimer);

  document.getElementById("buzz").addEventListener("click", function () {
    buzz();
  });

  scoreList.addEventListener("click", function (event) {
    var button = event.target.closest("[data-act]");
    if (!button) return;
    var id = button.getAttribute("data-id");
    var player = state.players.filter(function (p) { return p.id === id; })[0];
    if (!player) return;
    var act = button.getAttribute("data-act");
    if (act === "plus") player.score += 1;
    if (act === "minus") player.score = Math.max(0, player.score - 1);
    if (act === "remove") {
      if (state.players.length < 2) return;
      state.players = state.players.filter(function (p) { return p.id !== id; });
      save();
      paintScores();
      return;
    }
    save();
    var pts = scoreList.querySelector('[data-pts="' + id + '"]');
    if (pts) pts.textContent = String(player.score);
  });

  scoreList.addEventListener("input", function (event) {
    var input = event.target.closest("[data-id]");
    if (!input || input.className.indexOf("name") === -1) return;
    var player = state.players.filter(function (p) { return p.id === input.getAttribute("data-id"); })[0];
    if (!player) return;
    player.name = input.value.slice(0, 24);
    save();
  });

  document.getElementById("add-team").addEventListener("click", function () {
    if (state.players.length >= 8) return;
    state.players.push({ id: "p" + state.nextId++, name: "Team " + (state.players.length + 1), score: 0 });
    save();
    paintScores();
    document.getElementById("add-team").disabled = state.players.length >= 8;
  });

  document.getElementById("reset-scores").addEventListener("click", function () {
    var button = document.getElementById("reset-scores");
    if (!resetArmed) {
      resetArmed = true;
      button.textContent = "Tap again to reset";
      setTimeout(function () {
        resetArmed = false;
        button.textContent = "Reset scores";
      }, 2000);
      return;
    }
    resetArmed = false;
    button.textContent = "Reset scores";
    state.players.forEach(function (p) { p.score = 0; });
    save();
    paintScores();
  });

  document.addEventListener("visibilitychange", function () {
    if (!state.running) return;
    var left = state.deadline - performance.now();
    if (left <= 0) finish();
    else {
      clearTimeout(timerId);
      timerId = setTimeout(finish, left);
    }
  });

  state.remainMs = fullMs();
  paintPresets();
  paintTime(state.remainMs);
  paintToggle();
  paintScores();
})();
