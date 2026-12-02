/* Board game assist: basics up top, search the games, request one if it's missing. */
(function () {
  var BASIC_IDS = ["dice", "timer", "score", "picker"];
  var GAME_ORDER = ["buzzer", "take5", "codenames", "spontuneous", "sevenwonders", "wingspan"];
  var SKIP = { room: 1 };
  var HREF = { buzzer: "companions/buzzer/index.html?host=1" };
  var AKA = {
    dice: ["die", "d6", "d20", "roll"],
    timer: ["clock", "countdown", "time"],
    score: ["scores", "points", "tracker", "pad"],
    picker: ["pick", "first", "teams", "tiebreak"],
    buzzer: ["blockbuster", "buzz", "blockbuster buzzer"],
    take5: ["take five", "6nimmt", "6 nimmt", "six nimmt"],
    codenames: ["key", "key card", "code names", "codenames key"],
    spontuneous: ["spontaneous", "song", "sing"],
    sevenwonders: ["seven wonders", "7wonders", "7 wonder"],
    wingspan: ["bird", "birds"]
  };
  var ICONS = {
    clapper: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 7.5 5.2 4h2.4L4.8 7.5H2zm4.6 0 3.2-3.5h2.4L9.4 7.5H6.6zm4.8 0L14.6 4h2.4l-2.8 3.5h-2.8zm4.8 0L19.4 4H22l-2.2 3.5h-3.6zM3 9h18v9.2A1.8 1.8 0 0 1 19.2 20H4.8A1.8 1.8 0 0 1 3 18.2V9z"/></svg>',
    die: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.2" cy="8.2" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="15.8" cy="15.8" r="1.5" fill="currentColor"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 7.5V12l3.2 2.2"/></svg>',
    score: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v14L16 16.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5zm2 4v1.8h10V8.5H7zm0 4v1.8h7V12.5H7z"/></svg>',
    pick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2 13.8 8.2 20 9.4l-4.6 3.6 1.6 6.2L12 16.2 6.9 19.2l1.7-6.2L4 9.4l6.2-1.2z"/></svg>',
    buzz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zm0 3.2a5.3 5.3 0 1 1 0 10.6 5.3 5.3 0 0 1 0-10.6z"/></svg>',
    bull: '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M18 33 8 12l9 4 6 14-5 3zm28 0 10-21-9 4-6 14 5 3zM32 28c-7.6 0-13 6.6-13 15 0 8.6 5.6 15 13 15s13-6.4 13-15c0-8.4-5.4-15-13-15zm-6 14.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6zm12 0a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 3h5v5H3zm6.5 0h5v5h-5zM16 3h5v5h-5zM3 9.5h5v5H3zm6.5 0h5v5h-5zm6.5 0h5v5h-5zM3 16h5v5H3zm6.5 0h5v5h-5zm6.5 0h5v5h-5z" opacity=".55"/><path fill="currentColor" d="M3 3h5v5H3zm13 6.5h5v5h-5zM9.5 16h5v5h-5z"/></svg>',
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>',
    pyramid: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3 22 20H2L12 3zm0 4.2L9.6 11.4h4.8L12 7.2zm-3.6 6.2-1.9 3.3h11l-1.9-3.3H8.4z"/></svg>',
    bird: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.5 4.5a3 3 0 0 1 3 2.6l2.6.9-2.6 1.1c-.3 4.6-3.6 8.4-8.5 8.9l-1.6 3.5H7l1.2-3.6C5.3 17.4 3 15.4 2 12.5c2.4 1.2 4.8 1.5 7 .9-2-1-3.3-2.7-3.8-4.9 2.2 1.6 4.4 2.4 6.6 2.3l.7-2.8a3 3 0 0 1 3-3.5zm.4 2.1a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z"/></svg>'
  };

  var $ = function (id) { return document.getElementById(id); };
  var qEl = $("assist-q"), basicsEl = $("basics"), gamesEl = $("games");
  var basicsBox = $("assist-basics"), gamesBox = $("assist-games"), request = $("request");
  if (!qEl || !basicsEl || !gamesEl || !request || !window.HUB) return;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function fold(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); }
  function lastPlayed() {
    try { return JSON.parse(localStorage.getItem("gn-last-played") || "{}") || {}; } catch (e) { return {}; }
  }
  function markPlayed(id) {
    try {
      var seen = lastPlayed();
      seen[id] = Date.now();
      localStorage.setItem("gn-last-played", JSON.stringify(seen));
    } catch (e) {}
  }

  var byId = {};
  (window.HUB.companions || []).forEach(function (g) { byId[g.id] = g; });

  function item(id) {
    var g = byId[id];
    if (!g || g.ready === false) return null;
    return {
      id: id,
      title: ({ buzzer: "Blockbuster", codenames: "Codenames" }[id] || g.title),
      href: HREF[id] || g.href,
      icon: g.icon || "",
      hay: fold([g.title, g.id].concat(AKA[id] || []).join(" "))
    };
  }
  function basics() {
    return BASIC_IDS.map(item).filter(Boolean);
  }
  function games() {
    var seen = {}, out = [], i, g, it;
    GAME_ORDER.forEach(function (id) {
      it = item(id);
      if (it) { out.push(it); seen[id] = 1; }
    });
    (window.HUB.companions || []).forEach(function (g) {
      if (seen[g.id] || SKIP[g.id] || BASIC_IDS.indexOf(g.id) !== -1) return;
      if (g.ready === false || g.category === "game") return;
      it = item(g.id);
      if (it) out.push(it);
    });
    var played = lastPlayed();
    out.sort(function (a, b) {
      var pa = played[a.id] || 0, pb = played[b.id] || 0;
      if (pa !== pb) return pb - pa;
      var ia = GAME_ORDER.indexOf(a.id), ib = GAME_ORDER.indexOf(b.id);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a.title < b.title ? -1 : 1;
    });
    return out;
  }
  function hit(it, q) { return !q || it.hay.indexOf(q) !== -1; }
  function icon(it) {
    return ICONS[it.icon] || ICONS[it.id] || '<span>' + esc((it.title || "?").charAt(0)) + "</span>";
  }

  function requestHref(q, empty) {
    var url = new URL("feedback.html", location.href);
    url.search = "";
    url.searchParams.set("type", "new-game");
    url.searchParams.set("companion", "home");
    if (empty && q) url.searchParams.set("message", q);
    return url.pathname + url.search;
  }

  function paint() {
    var raw = String(qEl.value || "").trim();
    var q = fold(raw);
    var b = basics().filter(function (it) { return hit(it, q); });
    var g = games().filter(function (it) { return hit(it, q); });
    var empty = !!q && !b.length && !g.length;
    basicsBox.hidden = !b.length;
    gamesBox.hidden = !g.length;
    basicsEl.innerHTML = b.map(function (it) {
      return '<a class="assist-basic" data-id="' + esc(it.id) + '" href="' + esc(it.href) + '">' + icon(it) + esc(it.title) + "</a>";
    }).join("");
    gamesEl.innerHTML = g.map(function (it) {
      return '<li><a data-id="' + esc(it.id) + '" href="' + esc(it.href) + '"><span class="assist-ico">' + icon(it) + "</span>" + esc(it.title) + "</a></li>";
    }).join("");
    request.classList.toggle("is-empty", empty);
    request.href = requestHref(raw, empty);
  }

  qEl.addEventListener("input", paint);
  document.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("[data-id]") : null;
    if (a) markPlayed(a.getAttribute("data-id"));
  });
  paint();
})();
