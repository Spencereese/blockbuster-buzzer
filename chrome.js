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

  function roomModuleUrl() {
    var scripts = document.getElementsByTagName("script");
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].getAttribute("src") || "";
      if (src.indexOf("chrome.js") !== -1) {
        return new URL("companions/room/app.js", new URL(src, location.href)).href;
      }
    }
    return new URL("companions/room/app.js", location.href).href;
  }

  function bindHost() {
    var btn = document.getElementById("host-room");
    var slot = document.getElementById("room-slot");
    if (!btn || !slot || btn.dataset.bound) return;
    btn.dataset.bound = "1";
    var game = document.body.getAttribute("data-companion");
    var starting = false;
    var opened = false;

    function paint(openRoom) {
      btn.setAttribute("aria-expanded", openRoom ? "true" : "false");
    }

    /* Hosting shows on the button as the room code (e.g. "DDMA"). */
    function onStatus(st) {
      var label = st && st.role === "host" && /^[A-Z]{4}$/.test(st.code || "") ? st.code : "Host";
      if (btn.textContent !== label) btn.textContent = label;
      btn.setAttribute("aria-label", label === "Host" ? "Host a room" : "Room " + label + ". Open the lobby");
    }

    function openRoom(extra, quiet) {
      if (!quiet) {
        slot.hidden = false;
        paint(true);
      }
      if (opened || starting) return;
      starting = true;
      if (!quiet) slot.innerHTML = '<p class="connect">Opening…</p>';
      import(roomModuleUrl()).then(function (mod) {
        mod.startBuzzerRoom(Object.assign({
          game: game,
          embedded: "overlay",
          root: slot,
          onStatus: onStatus
        }, extra || {}));
        opened = true;
        var back = document.getElementById("room-close");
        if (back && !quiet) back.focus();
      }).catch(function () {
        slot.innerHTML = '<p class="error">Couldn\'t open the lobby. Check your connection.</p>';
      }).then(function () {
        starting = false;
      });
    }

    btn.addEventListener("click", function () {
      openRoom({ autoHost: true });
    });

    try {
      var params = new URLSearchParams(location.search);
      var code = String(params.get("room") || params.get("code") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
      if (code.length === 4) {
        openRoom({ joinCode: code, joinName: params.get("name") || "" });
      } else if (params.get("host") === "1") {
        /* Opened from the Games list: the basics, already hosting a room.
           The button shows the code; tap it for the lobby. */
        /* ?tv=1 (home "On the TV" tab): open the lobby so the TV step shows. */
        openRoom({ autoHost: true }, params.get("tv") !== "1");
      }
    } catch (e) {}
  }

  function boot() {
    bind();
    bindHost();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
