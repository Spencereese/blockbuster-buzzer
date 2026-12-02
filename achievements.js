/* Achievements page: every achievement, locked and unlocked, by game. */
(function () {
  var A = window.GNAchieve;
  var listEl = document.getElementById("ach-list");
  if (!A || !listEl) return;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function card(a) {
    var got = !!a.unlocked;
    var prog = !got && a.n > 1 ? '<div class="ach-prog" aria-hidden="true"><span style="width:' + Math.round(100 * a.progress / a.n) + '%"></span></div>' : "";
    var tag = got ? '<span class="ach-tick">Unlocked</span>' : a.n > 1 ? '<span class="ach-tick is-lock">' + a.progress + "/" + a.n + "</span>" : '<span class="ach-tick is-lock" aria-label="Locked">\ud83d\udd12</span>';
    return '<li class="ach-card ' + (got ? "is-got" : "is-locked") + '" data-id="' + esc(a.id) + '">' +
      '<span class="ach-medal" aria-hidden="true"><span>' + esc(a.icon) + "</span></span>" +
      '<span class="ach-body"><span class="ach-name">' + esc(a.name) + (a.hard ? ' <span class="ach-hard">Very hard</span>' : "") + '</span><span class="ach-text">' + esc(a.text) + "</span>" + prog + "</span>" + tag + "</li>";
  }

  function paint() {
    var all = A.list();
    var got = all.filter(function (a) { return a.unlocked; }).length;
    document.getElementById("ach-got").textContent = String(got);
    document.getElementById("ach-total").textContent = String(all.length);
    document.getElementById("ach-fill").style.width = Math.round(100 * got / Math.max(1, all.length)) + "%";
    document.getElementById("ach-guest").hidden = !A.isGuest();
    var html = A.order.map(function (g) {
      var rows = all.filter(function (a) { return a.game === g; });
      if (!rows.length) return "";
      var n = rows.filter(function (a) { return a.unlocked; }).length;
      /* Unlocked first inside a group, then the order they are listed in. */
      var sorted = rows.filter(function (a) { return a.unlocked; }).concat(rows.filter(function (a) { return !a.unlocked; }));
      return '<h2 class="section-label">' + esc(A.games[g]) + '<span class="ach-group-count">' + n + "/" + rows.length + "</span></h2>" +
        '<ul class="ach-list">' + sorted.map(card).join("") + "</ul>";
    }).join("");
    if (listEl.__html !== html) { listEl.innerHTML = html; listEl.__html = html; }
  }

  A.quiet(false);
  A.onChange(paint);
  window.addEventListener("gn-auth", paint);
  paint();
})();
