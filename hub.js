(function () {
  var list = document.getElementById("companion-list");
  var version = document.getElementById("hub-version");
  var dialog = document.getElementById("rules-dialog");
  var heading = document.getElementById("rules-heading");
  var body = document.getElementById("rules-body");
  var note = document.getElementById("rules-note");
  if (!list || !window.HUB) return;

  if (version) version.textContent = "Version " + window.HUB.version;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function find(id) {
    var companions = window.HUB.companions;
    for (var i = 0; i < companions.length; i++) {
      if (companions[i].id === id) return companions[i];
    }
    return null;
  }

  list.innerHTML = window.HUB.companions.map(function (game) {
    var mark = esc(game.mark || game.title.slice(0, 2));
    var copy = '<span class="mark" aria-hidden="true">' + mark + "</span>" +
      '<span class="card-copy"><span class="card-title">' + esc(game.title) + "</span>" +
      '<span class="card-blurb">' + esc(game.blurb) + "</span></span>";
    var card = game.ready === false
      ? '<div class="card" aria-disabled="true">' + copy + "</div>"
      : '<a class="card" href="' + esc(game.href) + '">' + copy + "</a>";
    var rules = rulesControl(game);
    return '<div class="card-row">' + card + rules + "</div>";
  }).join("");

  function rulesControl(game) {
    var label = "How to play " + game.title;
    var rules = game.rules || {};
    if (rules.url) {
      return '<a class="rules-btn" href="' + esc(rules.url) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(label) + ', opens in a new tab">?</a>';
    }
    return '<button type="button" class="rules-btn" data-rules="' + esc(game.id) + '" aria-label="' + esc(label) + '">?</button>';
  }

  list.addEventListener("click", function (event) {
    var button = event.target.closest("[data-rules]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    var game = find(button.getAttribute("data-rules"));
    if (!game || !dialog) return;
    var rules = game.rules || {};
    heading.textContent = game.title;
    var lines = rules.summary || ["No rules yet."];
    body.innerHTML = lines.map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    if (rules.note) {
      note.hidden = false;
      note.textContent = rules.note;
    } else {
      note.hidden = true;
      note.textContent = "";
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  });
})();
