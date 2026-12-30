(function () {
  var KINDS = [
    { id: "bug", label: "Bug" },
    { id: "suggestion", label: "Suggestion" },
    { id: "new-game", label: "New game" }
  ];
  var DB_URL = "https://game-night-hub-sr-default-rtdb.firebaseio.com/feedback.json";
  var LATEST_URL = "https://game-night-hub-sr-default-rtdb.firebaseio.com/feedbackLatest.json";
  var QUEUE_KEY = "bb-feedback-queue";
  var QUEUE_MAX = 20;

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

  function clip(text, max) {
    text = String(text || "");
    return text.length > max ? text.slice(0, max) : text;
  }

  /* Builds the record stored at feedback/{pushId}. The subject and body
     lines match the old feedback email so it can be forwarded as mail. */
  function buildSubmission(input) {
    var kind = kindById(input.kind);
    if (!kind) return { error: "Pick Bug, Suggestion, or New game." };
    var message = String(input.message || "").replace(/\r\n/g, "\n").trim();
    if (!message) return { error: "Add a short message." };
    message = clip(message, 1000);
    var name = clip(String(input.name || "").replace(/\s+/g, " ").trim(), 80);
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
    var record = {
      kind: kind.id,
      message: message,
      subject: clip(subject, 180),
      body: clip(lines.join("\n"), 2400),
      companion: clip(input.companionLabel, 80),
      page: clip(input.page, 160),
      version: clip(input.version, 32),
      display: input.display === "standalone" ? "standalone" : "browser",
      at: { ".sv": "timestamp" }
    };
    if (name) record.name = name;
    return { record: record, subject: subject };
  }

  function readQueue() {
    try {
      var raw = window.localStorage.getItem(QUEUE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return list && typeof list.length === "number" ? list : [];
    } catch (e) {
      return [];
    }
  }

  function writeQueue(list) {
    try {
      if (list.length) window.localStorage.setItem(QUEUE_KEY, JSON.stringify(list.slice(-QUEUE_MAX)));
      else window.localStorage.removeItem(QUEUE_KEY);
    } catch (e) {}
  }

  function enqueue(record) {
    var list = readQueue();
    list.push(record);
    writeQueue(list);
  }

  /* Public ping so a watcher can notice a new submission without reading
     the private feedback list. Overwrites feedbackLatest. */
  function buildLatest(id, record) {
    return {
      at: { ".sv": "timestamp" },
      id: clip(id, 40),
      subject: clip(record && record.subject, 120),
      body: clip(record && record.body, 4000)
    };
  }

  function putLatest(id, record) {
    if (!window.fetch || !id) return Promise.resolve();
    return fetch(LATEST_URL, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildLatest(id, record))
    }).then(function () {}).catch(function () {});
  }

  /* Resolves "sent", "rejected" (the database refused it) or "failed" (network). */
  function post(record) {
    if (!window.fetch) return Promise.resolve("failed");
    return fetch(DB_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record)
    }).then(function (response) {
      if (response.ok) {
        var parsed = response.json ? response.json() : Promise.resolve(null);
        return parsed.then(function (data) {
          var id = data && data.name ? String(data.name) : "";
          return putLatest(id, record).then(function () {
            return "sent";
          });
        }).catch(function () {
          return "sent";
        });
      }
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) return "rejected";
      return "failed";
    }).catch(function () {
      return "failed";
    });
  }

  var flushing = false;
  function flushQueue() {
    if (flushing) return Promise.resolve();
    var list = readQueue();
    if (!list.length) return Promise.resolve();
    flushing = true;
    var record = list[0];
    return post(record).then(function (result) {
      if (result === "failed") {
        flushing = false;
        return;
      }
      var now = readQueue();
      for (var i = 0; i < now.length; i++) {
        if (JSON.stringify(now[i]) === JSON.stringify(record)) {
          now.splice(i, 1);
          break;
        }
      }
      writeQueue(now);
      flushing = false;
      if (now.length) return flushQueue();
    });
  }

  window.HUB_FEEDBACK = {
    buildSubmission: buildSubmission,
    buildLatest: buildLatest,
    firstWords: firstWords,
    KINDS: KINDS,
    post: post,
    flushQueue: flushQueue,
    readQueue: readQueue
  };

  /* Retry anything saved while offline, on every app open. */
  function startFlush() {
    setTimeout(flushQueue, 1500);
  }
  if (document.readyState === "complete") startFlush();
  else window.addEventListener("load", startFlush);
  window.addEventListener("online", function () { flushQueue(); });

  var about = document.getElementById("feedback-about");
  var kindBox = document.getElementById("kinds");
  var message = document.getElementById("message");
  var name = document.getElementById("name");
  var send = document.getElementById("send");
  var error = document.getElementById("error");
  var sent = document.getElementById("sent");
  if (!kindBox || !message || !send) return;

  var info = context();
  var wanted = params().get("type") || "";
  var selected = kindById(wanted) ? wanted : "bug";
  var prefill = params().get("message") || params().get("q") || "";
  if (prefill && message && !message.value) message.value = prefill;
  if (about) {
    about.textContent = "About " + info.label + " \u00b7 v" + window.HUB.version;
  }

  function paintKinds() {
    var buttons = kindBox.querySelectorAll("[data-kind]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-checked", buttons[i].getAttribute("data-kind") === selected ? "true" : "false");
    }
  }

  kindBox.innerHTML = KINDS.map(function (kind) {
    return '<button type="button" role="radio" aria-checked="false" data-kind="' + kind.id + '">' + kind.label + "</button>";
  }).join("");
  paintKinds();

  kindBox.addEventListener("click", function (event) {
    var button = event.target.closest("[data-kind]");
    if (!button) return;
    selected = button.getAttribute("data-kind");
    paintKinds();
    if (error) error.textContent = "";
  });

  function current() {
    return buildSubmission({
      kind: selected,
      message: message.value,
      name: name ? name.value : "",
      companionLabel: info.label,
      page: info.page,
      version: window.HUB.version,
      display: displayMode()
    });
  }

  var sentTimer = null;
  function showSent() {
    if (!sent) return;
    sent.textContent = "Sent";
    sent.className = "sent is-on";
    if (sentTimer) clearTimeout(sentTimer);
    sentTimer = setTimeout(function () {
      sent.className = "sent";
    }, 2200);
  }

  function resetForm() {
    message.value = "";
    if (name) name.value = "";
    selected = "bug";
    paintKinds();
    if (error) error.textContent = "";
  }

  var busy = false;
  function submit(event) {
    if (event) event.preventDefault();
    if (busy) return;
    var result = current();
    if (!result.record) {
      if (error) error.textContent = result.error || "Add a message first.";
      return;
    }
    busy = true;
    send.disabled = true;
    var record = result.record;
    post(record).then(function (outcome) {
      busy = false;
      send.disabled = false;
      if (outcome === "rejected") {
        if (error) error.textContent = "Could not send. Try again.";
        return;
      }
      if (outcome === "failed") enqueue(record);
      resetForm();
      showSent();
    });
  }

  var form = document.getElementById("feedback-form");
  if (form) form.addEventListener("submit", submit);
})();
