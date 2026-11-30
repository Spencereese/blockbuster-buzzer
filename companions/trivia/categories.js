/* Category Wheel categories. Shared by the host phone, player phones and
   the TV (ES5, no build step). Each question in packs.js carries one of
   these ids as its third field. Colors read on the dark TV background;
   every place that shows a color also shows the name. */
/* Avatar colors players pick on their phone (players/{uid}/av = index). */
window.TRIVIA_AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];

/* Reactions players can send to the TV. Keep ids in sync with the rules. */
window.TRIVIA_REACTIONS = [
  { id: "laugh", emoji: "\ud83d\ude02", label: "Laugh" },
  { id: "fire", emoji: "\ud83d\udd25", label: "Fire" },
  { id: "clap", emoji: "\ud83d\udc4f", label: "Clap" },
  { id: "wow", emoji: "\ud83d\ude2e", label: "Wow" },
  { id: "heart", emoji: "\u2764\ufe0f", label: "Love" },
  { id: "party", emoji: "\ud83c\udf89", label: "Party" }
];

window.TRIVIA_CATEGORIES = [
  { id: "movies", name: "Movies", color: "#e8505b", ink: "#ffffff" },
  { id: "geo", name: "Geography", color: "#3f8efc", ink: "#ffffff" },
  { id: "science", name: "Science", color: "#33b864", ink: "#0b1a10" },
  { id: "music", name: "Music", color: "#b36bff", ink: "#ffffff" },
  { id: "tv", name: "TV & Games", color: "#ff8c14", ink: "#1f0f00" },
  { id: "wild", name: "Wild Card", color: "#f5c518", ink: "#1f1800" }
];

/* Classic Six (Pursuit option): the same six slots renamed and recoloured
   to the traditional set. Phones and the TV call TRIVIA_USE_SET with the
   room's trivia/pursuit/cset on every render; it edits the shared category
   objects in place so every screen picks the names up. ES5. */
window.TRIVIA_SETS = {
  six: {
    movies: { name: "Entertainment", color: "#f06bb4", ink: "#2a0a1c" },
    geo: { name: "Geography", color: "#3f8efc", ink: "#ffffff" },
    science: { name: "Science & Nature", color: "#33b864", ink: "#0b1a10" },
    music: { name: "Arts & Literature", color: "#a0663a", ink: "#ffffff" },
    tv: { name: "Sports & Leisure", color: "#ff8c14", ink: "#1f0f00" },
    wild: { name: "History", color: "#f5c518", ink: "#1f1800" }
  }
};
(function () {
  var cats = window.TRIVIA_CATEGORIES;
  var base = cats.map(function (c) { return { name: c.name, color: c.color, ink: c.ink }; });
  var current = "";
  window.TRIVIA_USE_SET = function (set) {
    var skin = set && window.TRIVIA_SETS[set] ? window.TRIVIA_SETS[set] : null;
    var key = skin ? set : "";
    if (key === current) return false;
    current = key;
    for (var i = 0; i < cats.length; i++) {
      var s = skin ? skin[cats[i].id] : base[i];
      cats[i].name = s.name;
      cats[i].color = s.color;
      cats[i].ink = s.ink;
    }
    return true;
  };
})();
