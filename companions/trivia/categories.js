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
