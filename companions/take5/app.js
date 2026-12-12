(function () {
  var KEY = "bb-hub-take5";
  var root = document.getElementById("app");
  var state = load();

  function load() {
    var fresh = blank();
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!saved || saved.v !== 1 || !Array.isArray(saved.players)) return fresh;
      saved.limit = clampLimit(saved.limit);
      if (!Array.isArray(saved.rounds)) saved.rounds = [];
      return saved;
    } catch (e) {
      return fresh;
    }
  }

  function blank() {
    return {
      v: 1,
      started: false,
      limit: 66,
      nextId: 3,
      confirmNew: false,
      entry: false,
      players: [
        { id: "p1", name: "Player 1" },
        { id: "p2", name: "Player 2" }
      ],
      rounds: []
    };
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function clearSave() {
    try { localStorage.removeItem(KEY); } catch (e) {}
  }

  function clampLimit(value) {
    var n = parseInt(value, 10);
    if (!n || n < 1) return 66;
    if (n > 999) return 999;
    return n;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function label(player, index) {
    var name = String(player.name || "").trim();
    return name || ("Player " + (index + 1));
  }

  function totals() {
    var map = {};
    state.players.forEach(function (p) { map[p.id] = 0; });
    state.rounds.forEach(function (round) {
      state.players.forEach(function (p) {
        map[p.id] += round.scores[p.id] || 0;
      });
    });
    return map;
  }

  function warnAt() {
    return Math.max(1, state.limit - Math.min(15, Math.floor(state.limit / 2)));
  }

  function joinNames(names) {
    if (names.length <= 1) return names[0] || "";
    if (names.length === 2) return names[0] + " and " + names[1];
    return names.slice(0, -1).join(", ") + ", and " + names[names.length - 1];
  }

  function status(sum) {
    var over = [];
    var close = [];
    var low = Infinity;
    state.players.forEach(function (p, i) {
      var n = sum[p.id];
      if (n < low) low = n;
      if (n >= state.limit) over.push(label(p, i));
      else if (n >= warnAt()) close.push(label(p, i));
    });
    var leaders = state.players.filter(function (p) { return sum[p.id] === low; });
    var anyPoints = state.players.some(function (p) { return sum[p.id] > 0; });
    return { over: over, close: close, leaders: leaders, low: low, showLead: anyPoints && leaders.length < state.players.length };
  }

  function render() {
    if (!state.started) renderSetup();
    else renderPlay();
  }

  function renderSetup() {
    root.innerHTML =
      '<p class="game-sub">Lowest score wins. 2–10 players.</p>' +
      '<label class="limit-field"><span>Game ends at</span><input id="limit" type="number" inputmode="numeric" min="1" max="999" value="' + state.limit + '"></label>' +
      '<h2 class="section-label">Players</h2>' +
      '<div id="roster">' + state.players.map(function (p, i) {
        return '<div class="setup-row"><input class="name" data-name="' + p.id + '" value="' + esc(p.name) + '" maxlength="24" aria-label="Player ' + (i + 1) + ' name">' +
          '<button type="button" class="step" data-remove="' + p.id + '" aria-label="Remove player ' + (i + 1) + '"' + (state.players.length <= 2 ? " disabled" : "") + ">×</button></div>";
      }).join("") + "</div>" +
      '<p class="error" id="setup-error" role="alert"></p>' +
      '<button type="button" class="btn btn-ghost" id="add-player"' + (state.players.length >= 10 ? " disabled" : "") + ">Add player</button>" +
      '<div class="row-actions"><button type="button" class="btn btn-gold" id="start">Start game</button></div>';
  }

  function renderPlay() {
    var sum = totals();
    var info = status(sum);
    var banner = "";
    if (info.over.length) {
      var winners = info.leaders.map(function (p) { return label(p, state.players.indexOf(p)); });
      var win = winners.length === 1
        ? winners[0] + " wins with " + info.low + "."
        : joinNames(winners) + " tie with " + info.low + ".";
      banner = '<div class="banner is-over" role="status"><strong>Game over.</strong> ' + esc(win) + " " + esc(joinNames(info.over)) + " reached " + state.limit + ".</div>";
    } else if (info.close.length) {
      banner = '<div class="banner" role="status"><strong>It\'s close.</strong> ' + esc(joinNames(info.close)) + " " + (info.close.length === 1 ? "is" : "are") + " near " + state.limit + ".</div>";
    }

    var board = state.players.map(function (p, i) {
      var n = sum[p.id];
      var classes = "player";
      if (info.showLead && info.leaders.indexOf(p) !== -1) classes += " is-lead";
      if (n >= state.limit) classes += " is-over";
      else if (n >= warnAt()) classes += " is-hot";
      var badge = "";
      if (n >= state.limit) badge = '<span class="badge badge-hot">Out</span>';
      else if (info.showLead && info.leaders.indexOf(p) !== -1) badge = '<span class="badge">Lead</span>';
      return '<li class="' + classes + '">' + badge +
        '<input class="name" data-name="' + p.id + '" value="' + esc(p.name) + '" maxlength="24" aria-label="Name">' +
        '<span class="pts">' + n + "</span></li>";
    }).join("");

    var actions = info.over.length
      ? '<p class="game-sub">Undo the last round if that score was a mistake, or raise the limit to keep going.</p>'
      : '<button type="button" class="btn btn-gold" id="enter">' + (state.entry ? "Hide round" : "Add round") + "</button>";

    var entry = "";
    if (state.entry && !info.over.length) {
      entry = '<form id="round-form"><h2 class="section-label">Round ' + (state.rounds.length + 1) + " bull heads</h2>" +
        state.players.map(function (p, i) {
          return '<label class="field"><span>' + esc(label(p, i)) + '</span><input data-round="' + p.id + '" type="number" inputmode="numeric" min="0" max="99" value="0"></label>';
        }).join("") +
        '<p class="error" id="round-error" role="alert"></p>' +
        '<button class="btn btn-gold" type="submit">Save round</button></form>';
    }

    var history = state.rounds.slice().reverse().map(function (round, rev) {
      var number = state.rounds.length - rev;
      var bits = state.players.map(function (p, i) {
        return esc(label(p, i)) + " " + (round.scores[p.id] || 0);
      }).join(" · ");
      return "<li><b>Round " + number + "</b> · " + bits + "</li>";
    }).join("");

    var confirm = state.confirmNew
      ? '<div class="row-actions"><button type="button" class="btn btn-ghost" id="cancel-new">Cancel</button><button type="button" class="btn btn-danger" id="confirm-new">Erase</button></div>'
      : '<button type="button" class="text-btn" id="new-game">New game</button>';

    root.innerHTML =
      '<label class="limit-field"><span>Ends at</span><input id="limit" type="number" inputmode="numeric" min="1" max="999" value="' + state.limit + '"></label>' +
      banner +
      '<ul class="board">' + board + "</ul>" +
      actions + entry +
      '<div class="row-actions"><button type="button" class="btn btn-ghost" id="undo"' + (state.rounds.length ? "" : " disabled") + ">Undo last round</button></div>" +
      (history ? '<h2 class="section-label">Rounds</h2><ul class="history">' + history + "</ul>" : "") +
      confirm;
  }

  root.addEventListener("click", function (event) {
    var t = event.target;
    if (t.id === "add-player") {
      readNames();
      if (state.players.length >= 10) return;
      state.players.push({ id: "p" + state.nextId++, name: "Player " + (state.players.length + 1) });
      save();
      render();
    }
    if (t.getAttribute && t.getAttribute("data-remove")) {
      readNames();
      if (state.players.length <= 2) return;
      var id = t.getAttribute("data-remove");
      state.players = state.players.filter(function (p) { return p.id !== id; });
      save();
      render();
    }
    if (t.id === "start") {
      readNames();
      var limitInput = document.getElementById("limit");
      if (limitInput) {
        var startLimit = parseInt(limitInput.value, 10);
        if (startLimit >= 1 && startLimit <= 999) state.limit = startLimit;
      }
      if (state.players.length < 2 || state.players.length > 10) {
        var err = document.getElementById("setup-error");
        if (err) err.textContent = "Use 2–10 players.";
        return;
      }
      state.started = true;
      state.rounds = [];
      save();
      render();
      if (window.HubStats) window.HubStats.bump({ game: "take5", games: 1 });
    }
    if (t.id === "enter") {
      state.entry = !state.entry;
      save();
      render();
    }
    if (t.id === "undo") {
      if (!state.rounds.length) return;
      state.rounds.pop();
      state.entry = false;
      save();
      render();
    }
    if (t.id === "new-game") {
      state.confirmNew = true;
      render();
    }
    if (t.id === "cancel-new") {
      state.confirmNew = false;
      render();
    }
    if (t.id === "confirm-new") {
      state = blank();
      clearSave();
      render();
    }
  });

  root.addEventListener("input", function (event) {
    var t = event.target;
    if (t.getAttribute && t.getAttribute("data-name")) {
      var player = state.players.filter(function (p) { return p.id === t.getAttribute("data-name"); })[0];
      if (player) {
        player.name = t.value.slice(0, 24);
        save();
      }
    }
    if (t.id === "limit") {
      var n = parseInt(t.value, 10);
      if (n >= 1 && n <= 999) {
        state.limit = n;
        save();
      }
    }
  });

  root.addEventListener("change", function (event) {
    if (event.target.id === "limit" && state.started) render();
  });

  root.addEventListener("submit", function (event) {
    if (!event.target || event.target.id !== "round-form") return;
    event.preventDefault();
    var scores = {};
    var invalid = false;
    var any = false;
    state.players.forEach(function (p) {
      var input = event.target.querySelector('[data-round="' + p.id + '"]');
      var raw = input ? String(input.value).trim() : "0";
      if (raw === "") raw = "0";
      if (!/^\d{1,2}$/.test(raw)) invalid = true;
      var n = parseInt(raw, 10);
      if (n > 0) any = true;
      scores[p.id] = n || 0;
    });
    var err = document.getElementById("round-error");
    if (invalid) {
      if (err) err.textContent = "Use whole numbers from 0 to 99.";
      return;
    }
    if (!any) {
      if (err) err.textContent = "Enter the bull heads each player took.";
      return;
    }
    state.rounds.push({ scores: scores });
    state.entry = false;
    save();
    var info = status(totals());
    var patch = { game: "take5", rounds: 1 };
    if (info.over.length && info.leaders.length === 1 && window.HubStats) {
      var winner = info.leaders[0];
      var winnerName = label(winner, state.players.indexOf(winner));
      if (window.HubStats.matchesMe(winnerName)) patch.wins = 1;
    }
    if (window.HubStats) window.HubStats.bump(patch);
    render();
  });

  function readNames() {
    var inputs = root.querySelectorAll("[data-name]");
    for (var i = 0; i < inputs.length; i++) {
      var player = state.players.filter(function (p) { return p.id === inputs[i].getAttribute("data-name"); })[0];
      if (player) player.name = inputs[i].value.slice(0, 24);
    }
  }

  render();
})();
