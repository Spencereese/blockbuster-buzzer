(function () {
  var KINDS = [
    { id: "bug", label: "Bug" },
    { id: "suggestion", label: "Suggestion" },
    { id: "new-game", label: "New game" }
  ];

  function params() {
    return new URLSearchParams(location.search);
  }

  function findCompanion(id) {
    var list = (window.HUB && window.HUB.companions) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function context() {
    var id = params().get("companion") || "home";
    var game = findCompanion(id);
    if (id === "home" || !game) {
      return { id: id === "home" ? "home" : id, label: id === "home" ? "Home menu" : id, page: "index.html" };
    }
    return { id: game.id, label: game.title, page: game.href };
  }

  function firstWords(text) {
    var words = String(text || "").replace(/\s+/g, " ").trim().split(" ").slice(0, 6).join(" ");
    if (words.length > 60) words = words.slice(0, 60).trim();
    return words || "note";
  }

  function displayMode() {
    var standalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
    if (standalone || window.navigator.standalone) return "standalone";
    return "browser";
  }

  function kindById(id) {
    for (var i = 0; i < KINDS.length; i++) {
      if (KINDS[i].id === id) return KINDS[i];
    }
    return null;
  }

  function buildMailto(input) {
    var kind = kindById(input.kind);
    if (!kind) return { error: "Pick Bug, Suggestion, or New game." };
    var message = String(input.message || "").replace(/\r\n/g, "\n").trim();
    if (!message) return { error: "Add a short message." };
    var name = String(input.name || "").replace(/\s+/g, " ").trim();
    var subject = "[Feedback][" + kind.label + "] " + firstWords(message);
    var lines = [
      message,
      "",
      "Name: " + (name || "(not given)"),
      "Kind: " + kind.label,
      "Companion: " + input.companionLabel,
      "Page: " + input.page,
      "Version: " + input.version,
      "Display: " + input.display
    ];
    var email = window.HUB.feedbackEmail;
    var href = "mailto:" + email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(lines.join("\n"));
    if (href.length > 1800) return { error: "Shorten the message a little so the email app can open it." };
    return { href: href, subject: subject };
  }

  window.HUB_FEEDBACK = { buildMailto: buildMailto, firstWords: firstWords, KINDS: KINDS };

  var about = document.getElementById("feedback-about");
  var kindBox = document.getElementById("kinds");
  var message = document.getElementById("message");
  var name = document.getElementById("name");
  var send = document.getElementById("send");
  var error = document.getElementById("error");
  if (!kindBox || !message || !send) return;

  var info = context();
  var selected = params().get("type") || "";
  var prefill = params().get("message") || params().get("q") || "";
  if (prefill && message && !message.value) message.value = prefill;
  if (about) {
    about.textContent = "About " + info.label + " · v" + window.HUB.version;
  }

  kindBox.innerHTML = KINDS.map(function (kind) {
    var on = kind.id === selected ? "true" : "false";
    return '<button type="button" role="radio" aria-checked="' + on + '" data-kind="' + kind.id + '">' + kind.label + "</button>";
  }).join("");

  kindBox.addEventListener("click", function (event) {
    var button = event.target.closest("[data-kind]");
    if (!button) return;
    selected = button.getAttribute("data-kind");
    var buttons = kindBox.querySelectorAll("[data-kind]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-checked", buttons[i] === button ? "true" : "false");
    }
    refresh();
  });

  function current() {
    return buildMailto({
      kind: selected,
      message: message.value,
      name: name ? name.value : "",
      companionLabel: info.label,
      page: info.page,
      version: window.HUB.version,
      display: displayMode()
    });
  }

  function refresh() {
    var result = current();
    if (result.href) {
      send.href = result.href;
      if (error) error.textContent = "";
    } else {
      send.href = "#feedback";
    }
  }

  message.addEventListener("input", refresh);
  if (name) name.addEventListener("input", refresh);
  refresh();

  send.addEventListener("click", function (event) {
    var result = current();
    if (!result.href) {
      event.preventDefault();
      if (error) error.textContent = result.error || "Add a message first.";
      return;
    }
    send.href = result.href;
  });
})();
