(function () {
  window.HubSheet.mount({
    key: "bb-hub-wingspan",
    game: "wingspan",
    min: 1,
    max: 5,
    start: 2,
    rows: [
      { id: "birds", label: "Birds", dot: "#5fb7a8" },
      { id: "bonus", label: "Bonus cards", dot: "#d9a441" },
      { id: "goals", label: "Round goals", dot: "#6f8fd8" },
      { id: "eggs", label: "Eggs", dot: "#efe2c4" },
      { id: "food", label: "Cached food", dot: "#c96f4a" },
      { id: "tucked", label: "Tucked cards", dot: "#9a86c8" }
    ],
    total: function (s) {
      return s.birds + s.bonus + s.goals + s.eggs + s.food + s.tucked;
    },
    tiebreak: { id: "unused", label: "Unused food", hint: "tiebreak only", dot: "#7a7088", why: "unused food" }
  });
})();
