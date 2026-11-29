(function () {
  var HABITATS = ["nectarForest", "nectarGrass", "nectarWet"];

  // Official Oceania rule: in each habitat, most spent nectar scores 5
  // and second scores 2. You need at least 1 nectar to qualify. Ties add
  // those place points and divide evenly, rounded down, and the next
  // place is not awarded. Two tied for first get 3 each; two tied for
  // second get 1 each.
  function habitatPoints(counts) {
    var points = {};
    counts.forEach(function (c) { points[c.id] = 0; });
    var qualified = counts.filter(function (c) { return c.n >= 1; });
    if (!qualified.length) return points;

    function share(n, first, second) {
      var pool = 0;
      var places = [first, second];
      for (var i = 0; i < n; i++) pool += places[i] || 0;
      return Math.floor(pool / n);
    }

    qualified.sort(function (a, b) { return b.n - a.n; });
    var firstN = qualified[0].n;
    var first = qualified.filter(function (c) { return c.n === firstN; });
    var firstPts = share(first.length, 5, 2);
    first.forEach(function (c) { points[c.id] = firstPts; });
    if (first.length > 1) return points;

    var rest = qualified.filter(function (c) { return c.n !== firstN; });
    if (!rest.length) return points;
    var secondN = rest[0].n;
    var second = rest.filter(function (c) { return c.n === secondN; });
    var secondPts = share(second.length, 2, 0);
    second.forEach(function (c) { points[c.id] = secondPts; });
    return points;
  }

  function nectarFor(playerId, all) {
    var total = 0;
    HABITATS.forEach(function (key) {
      var counts = Object.keys(all).map(function (id) {
        return { id: id, n: all[id][key] || 0 };
      });
      total += habitatPoints(counts)[playerId] || 0;
    });
    return total;
  }

  window.WingspanScore = { habitatPoints: habitatPoints, nectarFor: nectarFor };

  window.HubSheet.mount({
    key: "bb-hub-wingspan",
    game: "wingspan",
    min: 1,
    max: 5,
    start: 2,
    expansions: [
      { id: "oceania", label: "Oceania" },
      { id: "asia", label: "Asia" },
      { id: "americas", label: "Americas" }
    ],
    rows: [
      { id: "birds", label: "Birds", dot: "#5fb7a8" },
      { id: "bonus", label: "Bonus cards", dot: "#d9a441" },
      { id: "goals", label: "Round goals", dot: "#6f8fd8" },
      { id: "eggs", label: "Eggs", dot: "#efe2c4" },
      { id: "food", label: "Cached food", dot: "#c96f4a" },
      { id: "tucked", label: "Tucked cards", dot: "#9a86c8" },
      { id: "nectarForest", label: "Forest", hint: "nectar", group: true, expand: "oceania", dot: "#3f8f5b" },
      { id: "nectarGrass", label: "Grassland", hint: "nectar", group: true, expand: "oceania", dot: "#c4b45a" },
      { id: "nectarWet", label: "Wetland", hint: "nectar", group: true, expand: "oceania", dot: "#4a8eb5" },
      { id: "nectar", label: "Nectar", hint: "5 / 2 auto", expand: "oceania", dot: "#e8a33c", calc: function (s, ctx) {
        return nectarFor(ctx.playerId, ctx.all);
      } },
      { id: "duet", label: "Duet map", hint: "largest group", expand: "asia", dot: "#c45a6a" },
      { id: "hummingbirds", label: "Hummingbirds", hint: "5 tracks; start −3", expand: "americas", dot: "#d46a8c", neg: true }
    ],
    total: function (s, ctx) {
      var t = s.birds + s.bonus + s.goals + s.eggs + s.food + s.tucked;
      var on = ctx && ctx.expand || {};
      if (on.oceania) t += nectarFor(ctx.playerId || "", ctx.all || {});
      if (on.asia) t += s.duet || 0;
      if (on.americas) t += s.hummingbirds || 0;
      return t;
    },
    tiebreak: { id: "unused", label: "Unused food", hint: "tiebreak only", dot: "#7a7088", why: "unused food" }
  });
})();
