/* Category Wheel categories. Shared by the host phone, player phones and
   the TV (ES5, no build step). Each question in packs.js carries one of
   these ids as its third field. Colors read on the dark TV background;
   every place that shows a color also shows the name. */
window.TRIVIA_CATEGORIES = [
  { id: "movies", name: "Movies", color: "#e8505b", ink: "#ffffff" },
  { id: "geo", name: "Geography", color: "#3f8efc", ink: "#ffffff" },
  { id: "science", name: "Science", color: "#33b864", ink: "#0b1a10" },
  { id: "music", name: "Music", color: "#b36bff", ink: "#ffffff" },
  { id: "tv", name: "TV & Games", color: "#ff8c14", ink: "#1f0f00" },
  { id: "wild", name: "Wild Card", color: "#f5c518", ink: "#1f1800" }
];
