/* Sneak Preview: one phone, passed around. The round is a chain of
   pitches. Each pitcher gets a private word and a short clock. */
(function () {
  var KEY = "bb-hub-sneak";
  var MIN = 3;
  var MAX = 10;
  var PREMISES = window.SNEAK_PREMISES || [];
  var WORDS = window.SNEAK_WORDS || [];
  var state = load();
  var timerId = 0;
  var rafId = 0;
  var deadline = 0;
  var running = false;
  var lastCue = 0;
  var resetArmed = false;

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function load() {
    var fresh = { v: 1, seconds: 30, nextId: 1, players: [], screen: "setup", bagP: [], bagW: [], round: null };
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!saved || !Array.isArray(saved.players)) return fresh;
      if ([20, 30, 45].indexOf(saved.seconds) === -1) saved.seconds = 30;
      if (!Array.isArray(saved.bagP)) saved.bagP = [];
      if (!Array.isArray(saved.bagW)) saved.bagW = [];
      if (!saved.nextId) saved.nextId = saved.players.length + 1;
      if (!saved.round || saved.players.length < MIN) saved.screen = "setup";
      if (saved.screen === "turn") saved.screen = "pass";
      return saved;
    } catch (e) {
      return fresh;
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    return list;
  }

  /* Draw without repeats until the whole list has been used. */
  function draw(bagKey, source) {
    if (!state[bagKey].length) {
      state[bagKey] = shuffle(source.map(function (_, i) { return i; }));
    }
    return source[state[bagKey].pop()];
  }

  function player(id) {
    for (var i = 0; i < state.players.length; i++) {
      if (state.players[i].id === id) return state.players[i];
    }
    return null;
  }

  function laps(count) {
    return Math.max(1, Math.round(10 / count));
  }

  /* ---------- screens ---------- */

  var SCREENS = ["setup", "premise", "pass", "turn", "wrap"];

  function show(name) {
    state.screen = name;
    SCREENS.forEach(function (s) { $(s).hidden = s !== name; });
    save();
    window.scrollTo(0, 0);
    if (name === "setup") paintSetup();
    if (name === "premise") paintPremise();
    if (name === "pass") paintPass();
    if (name === "turn") paintTurn();
    if (name === "wrap") paintWrap();
  }

  function paintSetup() {
    var n = state.players.length;
    $("cast-count").textContent = n ? "· " + n : "";
    $("cast").innerHTML = state.players.map(function (p) {
      return '<li class="score">' +
        '<input class="name" data-id="' + p.id + '" aria-label="Name" value="' + esc(p.name) + '" maxlength="16">' +
        '<span class="pts">' + p.score + "</span>" +
        '<button type="button" class="step" data-remove="' + p.id + '" aria-label="Remove ' + esc(p.name) + '">×</button>' +
        "</li>";
    }).join("");
    $("add-form").hidden = n >= MAX;
    $("reset-scores").hidden = !state.players.some(function (p) { return p.score; });
    var buttons = document.querySelectorAll("#seconds button");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed", String(Number(buttons[i].getAttribute("data-seconds")) === state.seconds));
    }
    $("setup-error").textContent = "";
  }

  function paintPremise() {
    var r = state.round;
    $("premise-text").textContent = r.premise;
    var first = player(r.order[0]);
    $("premise-sub").textContent = "Read it out loud. " + (first ? first.name : "The first pitcher") +
      " starts the story. " + r.order.length + " lines this feature.";
  }

  function paintPass() {
    var r = state.round;
    var p = player(r.order[r.turn]);
    $("pass-progress").textContent = "Line " + (r.turn + 1) + " of " + r.order.length;
    $("pass-name").textContent = p ? p.name : "";
    $("reveal").textContent = p ? "I'm " + p.name + ", show my word" : "Show my word";
  }

  function paintTurn() {
    var r = state.round;
    var p = player(r.order[r.turn]);
    var entry = r.log[r.turn];
    $("turn-progress").textContent = (p ? p.name : "") + " · line " + (r.turn + 1) + " of " + r.order.length;
    $("secret-word").textContent = entry.word;
    $("peek-text").textContent = r.premise;
    $("catcher").hidden = true;
    $("outcomes").hidden = false;
    $("side-outcomes").hidden = false;
    paintTicker();
  }

  function paintTicker() {
    $("ticker").innerHTML = state.players.slice().sort(function (a, b) {
      return b.score - a.score;
    }).map(function (p) {
      return "<li><span>" + esc(p.name) + "</span><b>" + p.score + "</b></li>";
    }).join("");
  }

  function paintWrap() {
    var r = state.round;
    var ranked = state.players.slice().sort(function (a, b) { return b.score - a.score; });
    var top = ranked.length ? ranked[0].score : 0;
    var leaders = ranked.filter(function (p) { return p.score === top; });
    $("wrap-winner").textContent = top === 0 ? "Nobody scored. Tough crowd."
      : leaders.length > 1 ? "Tie for top billing: " + leaders.map(function (p) { return p.name; }).join(" & ")
      : leaders[0].name + " gets top billing";
    $("board").innerHTML = ranked.map(function (p) {
      var gain = r && r.gain[p.id] ? '<span class="gain">+' + r.gain[p.id] + "</span>" : "";
      return '<li class="player' + (p.score === top && top > 0 ? " is-lead" : "") + '">' +
        '<span class="name-static">' + esc(p.name) + "</span>" + gain +
        '<span class="pts">' + p.score + "</span></li>";
    }).join("");
    var labels = { snuck: "snuck it in", caught: "caught", flub: "didn't say it" };
    $("recap").innerHTML = r ? r.log.filter(function (e) { return e.result; }).map(function (e) {
      var p = player(e.pid);
      var by = e.result === "caught" && player(e.by) ? " by " + esc(player(e.by).name) : "";
      return "<li><b>" + esc(e.word) + "</b> · " + esc(p ? p.name : "?") + " " + labels[e.result] + by + "</li>";
    }).join("") : "";
  }

  /* ---------- round flow ---------- */

  function newRound() {
    var ids = state.players.map(function (p) { return p.id; });
    var start = Math.floor(Math.random() * ids.length);
    var lap = ids.slice(start).concat(ids.slice(0, start));
    var order = [];
    for (var i = 0; i < laps(ids.length); i++) order = order.concat(lap);
    state.round = {
      premise: draw("bagP", PREMISES),
      order: order,
      turn: 0,
      log: [],
      gain: {}
    };
    show("premise");
  }

  function award(id, pts) {
    var p = player(id);
    if (!p) return;
    p.score += pts;
    state.round.gain[id] = (state.round.gain[id] || 0) + pts;
  }

  function reveal() {
    var r = state.round;
    if (!r.log[r.turn]) r.log[r.turn] = { pid: r.order[r.turn], word: draw("bagW", WORDS), result: "" };
    show("turn");
    startClock(state.seconds * 1000);
  }

  function endTurn(result, by) {
    var r = state.round;
    var entry = r.log[r.turn];
    entry.result = result;
    if (by) entry.by = by;
    stopClock();
    clearAlarm();
    r.turn += 1;
    if (r.turn >= r.order.length) show("wrap");
    else show("pass");
  }

  /* ---------- clock ---------- */

  function format(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }

  function paintTime(ms) {
    $("time").textContent = format(ms);
    $("time").classList.toggle("is-urgent", running && ms <= 5000 && ms > 0);
  }

  function startClock(ms) {
    stopClock();
    clearAlarm();
    lastCue = 0;
    state.pausedMs = 0;
    running = true;
    deadline = performance.now() + ms;
    timerId = setTimeout(timeUp, ms);
    $("pause").textContent = "Pause";
    $("pause").hidden = false;
    tick();
  }

  function stopClock() {
    running = false;
    clearTimeout(timerId);
    cancelAnimationFrame(rafId);
  }

  function tick() {
    if (!running) return;
    var left = Math.max(0, deadline - performance.now());
    paintTime(left);
    var hub = window.HubSound;
    var sec = Math.ceil(left / 1000);
    if (hub && sec > 0 && sec <= 3 && sec !== lastCue) {
      lastCue = sec;
      if (!hub.play([{ freq: 660, dur: 0.05 }])) hub.vibrate(25);
    }
    if (left > 0) rafId = requestAnimationFrame(tick);
  }

  function timeUp() {
    stopClock();
    state.pausedMs = 0;
    paintTime(0);
    $("pause").hidden = true;
    $("alarm").hidden = false;
    document.body.classList.add("is-alarm");
    var hub = window.HubSound;
    if (hub) {
      if (hub.play([{ freq: 523, dur: 0.12 }, { freq: 392, at: 0.14, dur: 0.22 }])) hub.vibrate([30, 20, 40]);
      else { hub.vibrate([90, 50, 160]); hub.flash(); }
    }
  }

  function clearAlarm() {
    $("alarm").hidden = true;
    document.body.classList.remove("is-alarm");
  }

  function togglePause() {
    if (running) {
      var left = Math.max(0, deadline - performance.now());
      stopClock();
      state.pausedMs = left;
      paintTime(left);
      $("pause").textContent = "Resume";
    } else if (state.pausedMs > 0) {
      startClock(state.pausedMs);
      state.pausedMs = 0;
    }
  }

  /* ---------- events ---------- */

  $("add-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var input = $("name");
    var names = input.value.split(",").map(function (s) {
      return s.replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
    }).filter(Boolean);
    names.forEach(function (name) {
      if (state.players.length >= MAX) return;
      state.players.push({ id: "p" + state.nextId++, name: name, score: 0 });
    });
    input.value = "";
    save();
    paintSetup();
    if (state.players.length < MAX) input.focus();
  });

  $("cast").addEventListener("click", function (event) {
    var button = event.target.closest("[data-remove]");
    if (!button) return;
    var id = button.getAttribute("data-remove");
    state.players = state.players.filter(function (p) { return p.id !== id; });
    state.round = null;
    save();
    paintSetup();
  });

  $("cast").addEventListener("input", function (event) {
    var input = event.target.closest("input[data-id]");
    if (!input) return;
    var p = player(input.getAttribute("data-id"));
    if (!p) return;
    p.name = input.value.slice(0, 16);
    save();
  });

  $("seconds").addEventListener("click", function (event) {
    var button = event.target.closest("[data-seconds]");
    if (!button) return;
    state.seconds = Number(button.getAttribute("data-seconds"));
    save();
    paintSetup();
  });

  $("start").addEventListener("click", function () {
    var named = state.players.filter(function (p) { return p.name.trim(); });
    if (named.length < MIN) {
      $("setup-error").textContent = "Add at least " + MIN + " players.";
      return;
    }
    state.players = named;
    newRound();
  });

  $("reset-scores").addEventListener("click", function () {
    var button = $("reset-scores");
    if (!resetArmed) {
      resetArmed = true;
      button.textContent = "Tap again to reset";
      setTimeout(function () { resetArmed = false; button.textContent = "Reset scores"; }, 2000);
      return;
    }
    resetArmed = false;
    button.textContent = "Reset scores";
    state.players.forEach(function (p) { p.score = 0; });
    state.round = null;
    save();
    paintSetup();
  });

  $("reroll").addEventListener("click", function () {
    state.round.premise = draw("bagP", PREMISES);
    save();
    paintPremise();
  });

  $("to-first").addEventListener("click", function () { show("pass"); });
  $("reveal").addEventListener("click", reveal);
  $("pause").addEventListener("click", togglePause);

  $("turn").addEventListener("click", function (event) {
    var button = event.target.closest("[data-out]");
    if (!button) return;
    var out = button.getAttribute("data-out");
    var pid = state.round.order[state.round.turn];
    if (out === "snuck") { award(pid, 1); endTurn("snuck"); }
    if (out === "flub") endTurn("flub");
    if (out === "wrong") {
      award(pid, 1);
      save();
      paintTicker();
      button.classList.add("is-bumped");
      setTimeout(function () { button.classList.remove("is-bumped"); }, 300);
    }
    if (out === "caught") {
      $("catcher-list").innerHTML = state.players.filter(function (p) { return p.id !== pid; }).map(function (p) {
        return '<button type="button" class="btn btn-ghost" data-catch="' + p.id + '">' + esc(p.name) + "</button>";
      }).join("");
      $("outcomes").hidden = true;
      $("side-outcomes").hidden = true;
      $("catcher").hidden = false;
      if (running) togglePause();
      $("pause").hidden = true;
    }
  });

  $("catcher-list").addEventListener("click", function (event) {
    var button = event.target.closest("[data-catch]");
    if (!button) return;
    var id = button.getAttribute("data-catch");
    award(id, 2);
    endTurn("caught", id);
  });

  $("catcher-cancel").addEventListener("click", function () {
    $("catcher").hidden = true;
    $("outcomes").hidden = false;
    $("side-outcomes").hidden = false;
    if (!running && state.pausedMs > 0) {
      $("pause").hidden = false;
      togglePause();
    }
  });

  $("next-feature").addEventListener("click", newRound);
  $("edit-cast").addEventListener("click", function () { state.round = null; show("setup"); });

  document.addEventListener("visibilitychange", function () {
    if (!running) return;
    var left = deadline - performance.now();
    clearTimeout(timerId);
    if (left <= 0) timeUp();
    else timerId = setTimeout(timeUp, left);
  });

  show(state.screen || "setup");
})();
