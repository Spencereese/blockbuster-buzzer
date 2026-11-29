/* Opens the ? button. A rules.url opens in a new tab. A summary
   fills the rules dialog, creating one if the page doesn't have it. */
(function () {
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function game() {
    var id = document.body && document.body.getAttribute("data-companion");
    if (!id || !window.HUB) return null;
    if (window.HubTheme && window.HubTheme.find) return window.HubTheme.find(id);
    var list = window.HUB.companions || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function dialog() {
    var el = document.getElementById("rules-dialog");
    if (el) return el;
    el = document.createElement("dialog");
    el.id = "rules-dialog";
    el.setAttribute("aria-labelledby", "rules-heading");
    el.innerHTML = '<form method="dialog"><h2 id="rules-heading"></h2><ol id="rules-body"></ol><p id="rules-note" class="rules-note" hidden></p><button class="btn btn-gold" value="close">Close</button></form>';
    document.body.appendChild(el);
    el.addEventListener("click", function (event) {
      if (event.target === el && el.close) el.close();
    });
    return el;
  }

  function open() {
    var found = game();
    if (!found) return;
    var rules = found.rules || {};
    if (rules.url) {
      window.open(rules.url, "_blank", "noopener,noreferrer");
      return;
    }
    var box = dialog();
    var heading = document.getElementById("rules-heading");
    var body = document.getElementById("rules-body");
    var note = document.getElementById("rules-note");
    if (heading) heading.textContent = found.title;
    var lines = rules.summary || ["No rules yet."];
    if (body) {
      body.innerHTML = lines.map(function (line) {
        return "<li>" + esc(line) + "</li>";
      }).join("");
    }
    if (note) {
      if (rules.note) {
        note.hidden = false;
        note.textContent = rules.note;
      } else {
        note.hidden = true;
        note.textContent = "";
      }
    }
    if (typeof box.showModal === "function") box.showModal();
    else box.setAttribute("open", "");
  }

  function bind() {
    var button = document.getElementById("open-rules");
    if (!button || button.dataset.bound) return;
    button.dataset.bound = "1";
    button.addEventListener("click", open);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
