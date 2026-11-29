(function () {
  function science(s) {
    var c = Math.max(0, s.compass), g = Math.max(0, s.gear), t = Math.max(0, s.tablet);
    return c * c + g * g + t * t + 7 * Math.min(c, g, t);
  }
  function coinPoints(s) {
    return Math.floor(Math.max(0, s.coins) / 3);
  }
  window.SevenWonders = { science: science, coinPoints: coinPoints };

  window.HubSheet.mount({
    key: "bb-hub-sevenwonders",
    game: "sevenwonders",
    min: 2,
    max: 7,
    start: 3,
    rows: [
      { id: "military", label: "Military", dot: "#d6453d", neg: true },
      { id: "coins", label: "Coins", hint: "3 coins = 1 pt", dot: "#e6b422", sub: function (s, raw) { return raw === "" ? "" : "= " + coinPoints(s); } },
      { id: "wonder", label: "Wonder", dot: "#a07a52" },
      { id: "civilian", label: "Civilian", dot: "#3a7fd5" },
      { id: "commerce", label: "Commerce", dot: "#f2c230" },
      { id: "guild", label: "Guild", dot: "#8a52c8" },
      { id: "compass", label: "Compass", hint: "count", dot: "#3aa65c", group: true },
      { id: "gear", label: "Gear", hint: "count", dot: "#3aa65c", group: true },
      { id: "tablet", label: "Tablet", hint: "count", dot: "#3aa65c", group: true },
      { id: "science", label: "Science", hint: "auto", dot: "#3aa65c", calc: science }
    ],
    total: function (s) {
      return s.military + coinPoints(s) + s.wonder + s.civilian + s.commerce + s.guild + science(s);
    },
    tiebreakFrom: "coins",
    tiebreakWhy: "coins"
  });
})();
