(function () {
  var KEY = "gn-picker";
  var nameInput = document.getElementById("name");
  var list = document.getElementById("names");
  var errorEl = document.getElementById("error");
  var resultEl = document.getElementById("result");
  var teamsEl = document.getElementById("teams");
  var state = load();
  var busy = false;
  var clearArmed = false;
  var timer = 0;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function load() {
    var fresh = { v: 1, teams: 2, people: [] };
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!saved || !Array.isArray(saved.people)) return fresh;
      saved.v = 1;
      saved.teams = saved.teams === 3 || saved.teams === 4 ? saved.teams : 2;
      saved.people = saved.people.filter(function (p) {
        return p && typeof p.name === "string" && p.name.trim();
      }).slice(0, 20).map(function (p) {
        return { name: p.name.trim().slice(0, 24), on: !!p.on };
      });
      return saved;
    } catch (e) {
      return fresh;
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function randInt(n) {
    if (!(n > 0)) return 0;
    var max = Math.floor(0x100000000 / n) * n;
    var buf = new Uint32Array(1);
    var x = max;
    while (x >= max) {
      crypto.getRandomValues(buf);
      x = buf[0];
    }
    return x % n;
  }

  function shuffle(items) {
    var arr = items.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = randInt(i + 1);
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function setError(message) {
    errorEl.textContent = message || "";
  }

  function paintTeams() {
    var buttons = document.querySelectorAll("#team-count button");
    for (var i = 0; i < buttons.length; i++) {
      var n = parseInt(buttons[i].getAttribute("data-teams"), 10);
      buttons[i].setAttribute("aria-pressed", n === state.teams ? "true" : "false");
    }
  }

  function render() {
    list.innerHTML = state.people.map(function (person, index) {
      return '<li class="setup-row picker-name" data-i="' + index + '">' +
        '<input type="checkbox" data-check="' + index + '"' + (person.on ? " checked" : "") +
        ' aria-label="Include ' + esc(person.name) + ' in tiebreak">' +
        '<input class="name" data-edit="' + index + '" value="' + esc(person.name) + '" maxlength="24" aria-label="Name">' +
        '<button type="button" class="step" data-remove="' + index + '" aria-label="Remove ' + esc(person.name) + '">×</button></li>';
    }).join("");
    paintTeams();
  }

  function mark(index) {
    var rows = list.querySelectorAll(".picker-name");
    for (var i = 0; i < rows.length; i++) rows[i].classList.toggle("is-on", i === index);
  }

  function clearResult() {
    resultEl.textContent = "";
    teamsEl.innerHTML = "";
    mark(-1);
  }

  function reduced() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function spin(done) {
    var count = state.people.length;
    if (reduced() || count < 2) {
      done();
      return;
    }
    var step = 0;
    var steps = 12;
    clearInterval(timer);
    timer = setInterval(function () {
      mark(step % count);
      step += 1;
      if (step >= steps) {
        clearInterval(timer);
        done();
      }
    }, 70);
  }

  function namesFrom(value) {
    return String(value || "").split(/[\n,]/).map(function (part) {
      return part.replace(/\s+/g, " ").trim().slice(0, 24);
    }).filter(Boolean);
  }

  document.getElementById("add-form").addEventListener("submit", function (event) {
    event.preventDefault();
    if (busy) return;
    var adding = namesFrom(nameInput.value);
    if (!adding.length) return;
    if (state.people.length + adding.length > 20) {
      setError("20 names max.");
      return;
    }
    adding.forEach(function (name) {
      state.people.push({ name: name, on: false });
    });
    nameInput.value = "";
    setError("");
    clearResult();
    save();
    render();
    nameInput.focus();
  });

  list.addEventListener("click", function (event) {
    var button = event.target.closest("[data-remove]");
    if (!button || busy) return;
    var index = parseInt(button.getAttribute("data-remove"), 10);
    state.people.splice(index, 1);
    setError("");
    clearResult();
    save();
    render();
  });

  list.addEventListener("input", function (event) {
    var input = event.target.closest("[data-edit]");
    if (!input) return;
    var person = state.people[parseInt(input.getAttribute("data-edit"), 10)];
    if (!person) return;
    person.name = input.value.replace(/\s+/g, " ").trim().slice(0, 24) || input.value.slice(0, 24);
    save();
  });

  list.addEventListener("change", function (event) {
    var box = event.target.closest("[data-check]");
    if (!box) return;
    var person = state.people[parseInt(box.getAttribute("data-check"), 10)];
    if (!person) return;
    person.on = box.checked;
    save();
  });

  document.getElementById("team-count").addEventListener("click", function (event) {
    var button = event.target.closest("[data-teams]");
    if (!button || busy) return;
    state.teams = parseInt(button.getAttribute("data-teams"), 10);
    save();
    paintTeams();
  });

  function named() {
    var rows = [];
    state.people.forEach(function (person, index) {
      var name = person.name.trim();
      if (name) rows.push({ name: name, index: index, on: person.on });
    });
    return rows;
  }

  function needTwo() {
    var ready = named().length >= 2;
    if (!ready) setError("Add at least two names.");
    return ready;
  }

  document.getElementById("first").addEventListener("click", function () {
    if (busy || !needTwo()) return;
    if (!window.crypto || !crypto.getRandomValues) {
      setError("This phone can't pick at random.");
      return;
    }
    busy = true;
    setError("");
    teamsEl.innerHTML = "";
    var pool = named();
    spin(function () {
      var pick = pool[randInt(pool.length)];
      mark(pick.index);
      resultEl.textContent = pick.name;
      busy = false;
      if (window.HubStats) window.HubStats.bump({
        game: "picker",
        picks: 1,
        picked: window.HubStats.matchesMe(pick.name) ? 1 : 0
      });
    });
  });

  document.getElementById("split").addEventListener("click", function () {
    if (busy || !needTwo()) return;
    if (!window.crypto || !crypto.getRandomValues) {
      setError("This phone can't pick at random.");
      return;
    }
    var pool = named();
    if (pool.length < state.teams) {
      setError("Need at least one name per team.");
      return;
    }
    busy = true;
    setError("");
    spin(function () {
      var dealt = shuffle(pool.map(function (p) { return p.name; }));
      var teams = [];
      for (var t = 0; t < state.teams; t++) teams.push([]);
      dealt.forEach(function (name, i) { teams[i % state.teams].push(name); });
      mark(-1);
      resultEl.textContent = "";
      teamsEl.innerHTML = teams.map(function (team, i) {
        return '<section class="picker-team"><b>Team ' + (i + 1) + "</b>" + esc(team.join(", ")) + "</section>";
      }).join("");
      busy = false;
      if (window.HubStats) window.HubStats.bump({ game: "picker", picks: 1 });
    });
  });

  document.getElementById("tie").addEventListener("click", function () {
    if (busy) return;
    var picked = named().filter(function (person) { return person.on; });
    if (picked.length < 2) {
      setError("Select at least two names.");
      return;
    }
    if (!window.crypto || !crypto.getRandomValues) {
      setError("This phone can't pick at random.");
      return;
    }
    busy = true;
    setError("");
    teamsEl.innerHTML = "";
    var step = 0;
    function land() {
      var pick = picked[randInt(picked.length)];
      mark(pick.index);
      resultEl.textContent = pick.name;
      busy = false;
      if (window.HubStats) window.HubStats.bump({
        game: "picker",
        picks: 1,
        picked: window.HubStats.matchesMe(pick.name) ? 1 : 0
      });
    }
    if (reduced()) {
      land();
      return;
    }
    clearInterval(timer);
    timer = setInterval(function () {
      mark(picked[step % picked.length].index);
      step += 1;
      if (step >= 12) {
        clearInterval(timer);
        land();
      }
    }, 70);
  });

  document.getElementById("clear").addEventListener("click", function () {
    var button = document.getElementById("clear");
    if (!state.people.length || busy) return;
    if (!clearArmed) {
      clearArmed = true;
      button.textContent = "Tap again to clear";
      setTimeout(function () {
        clearArmed = false;
        button.textContent = "Clear names";
      }, 2000);
      return;
    }
    clearArmed = false;
    button.textContent = "Clear names";
    state.people = [];
    setError("");
    clearResult();
    save();
    render();
  });

  render();
})();
