(function () {
  var KEY = "gn-score";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("add"), nameEl = $("name"), list = $("list"), reset = $("reset");
  if (!form || !list) return;

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (p) { return p && p.name; }).map(function (p) {
        return { name: String(p.name).slice(0, 16), score: Number(p.score) || 0 };
      });
    } catch (e) { return []; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(players)); } catch (e) {} }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  var players = load();
  function paint() {
    list.innerHTML = players.map(function (p, i) {
      return '<li data-i="' + i + '"><span class="sc-name">' + esc(p.name) + '</span>' +
        '<button type="button" class="sc-step" data-d="-1" aria-label="Minus">−</button>' +
        '<input class="sc-val" type="number" inputmode="numeric" value="' + p.score + '" aria-label="' + esc(p.name) + ' score">' +
        '<button type="button" class="sc-step" data-d="1" aria-label="Plus">+</button></li>';
    }).join("");
  }
  function bump(i, d) {
    if (!players[i]) return;
    players[i].score = (Number(players[i].score) || 0) + d;
    save(); paint();
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = String(nameEl.value || "").replace(/\s+/g, " ").trim().slice(0, 16);
    if (!name) { nameEl.focus(); return; }
    players.push({ name: name, score: 0 });
    nameEl.value = "";
    save(); paint();
  });
  list.addEventListener("click", function (e) {
    var b = e.target.closest("[data-d]");
    if (!b) return;
    var li = b.closest("li");
    bump(Number(li.getAttribute("data-i")), Number(b.getAttribute("data-d")));
  });
  list.addEventListener("change", function (e) {
    if (!e.target.classList.contains("sc-val")) return;
    var i = Number(e.target.closest("li").getAttribute("data-i"));
    if (!players[i]) return;
    var n = parseInt(e.target.value, 10);
    players[i].score = isFinite(n) ? n : 0;
    save(); paint();
  });
  reset.addEventListener("click", function () {
    players.forEach(function (p) { p.score = 0; });
    save(); paint();
  });
  paint();
})();
