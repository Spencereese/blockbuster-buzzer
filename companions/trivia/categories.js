/* Category Wheel categories. Shared by the host phone, player phones and
   the TV (ES5, no build step). Each question in packs.js carries one of
   these ids as its third field. Colors read on the dark TV background;
   every place that shows a color also shows the name. */
/* Avatar colors players pick on their phone (players/{uid}/av = index). */
window.TRIVIA_AVATARS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#38d9a9", "#4dabf7", "#9775fa", "#f783ac"];

/* Reactions players can send to the TV. Keep ids in sync with the rules. */
window.TRIVIA_REACTIONS = [
  { id: "laugh", emoji: "", label: "Laugh" },
  { id: "fire", emoji: "", label: "Fire" },
  { id: "clap", emoji: "", label: "Clap" },
  { id: "wow", emoji: "", label: "Wow" },
  { id: "heart", emoji: "", label: "Love" },
  { id: "party", emoji: "", label: "Party" }
];

/* Drawn reaction marks. Same paths on the phone bar and the TV float. */
window.TRIVIA_REACTION_SVG = function (id) {
  var ink = "#1a1224";
  var common = '<svg class="gn-react" viewBox="0 0 48 48" aria-hidden="true" focusable="false">';
  var paths = {
    laugh: '<circle cx="24" cy="24" r="16" fill="#ffd43b" stroke="' + ink + '" stroke-width="2.5"/>' +
      '<path d="M16 20c1.2-2 2.2-2 3.2 0M28.8 20c1.2-2 2.2-2 3.2 0" fill="none" stroke="' + ink + '" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M16 27c2.4 5 13.6 5 16 0" fill="none" stroke="' + ink + '" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M18 29c2 3 10 3 12 0" fill="#e8590c"/>',
    fire: '<path d="M24 6c2 8-6 10-4 18 1 4 4 6 4 6s-6-2-7-8c-3 3-5 8-5 12 0 7 5 12 12 12s12-5 12-12c0-8-6-12-6-20-2 4-5 6-6 8 0-6 0-12 0-16z" fill="#ff922b" stroke="' + ink + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M24 28c2 3-2 6-1 9 3-1 6-4 6-8 0-3-2-5-5-1z" fill="#ffd43b"/>',
    clap: '<path d="M14 30c-4 1-6 5-4 8 2 2 5 1 7-1l4-6" fill="#ffd0b0" stroke="' + ink + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M18 28l-2-10c-1-3 1-5 3-4s3 3 2 6l1 8" fill="#ffd0b0" stroke="' + ink + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M34 30c4 1 6 5 4 8-2 2-5 1-7-1l-4-6" fill="#ffd0b0" stroke="' + ink + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M30 28l2-10c1-3-1-5-3-4s-3 3-2 6l-1 8" fill="#ffd0b0" stroke="' + ink + '" stroke-width="2.2" stroke-linejoin="round"/>',
    wow: '<circle cx="24" cy="24" r="16" fill="#ffe8a3" stroke="' + ink + '" stroke-width="2.5"/>' +
      '<circle cx="18" cy="22" r="2.4" fill="' + ink + '"/><circle cx="30" cy="22" r="2.4" fill="' + ink + '"/>' +
      '<ellipse cx="24" cy="31" rx="4" ry="5" fill="' + ink + '"/>',
    heart: '<path d="M24 40c-10-7-16-13-16-20 0-5 4-8 8-8 3 0 5 2 8 6 3-4 5-6 8-6 4 0 8 3 8 8 0 7-6 13-16 20z" fill="#ff6b6b" stroke="' + ink + '" stroke-width="2.2" stroke-linejoin="round"/>',
    party: '<path d="M14 34l10-22 10 22z" fill="#9775fa" stroke="' + ink + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M18 30h12" stroke="#ffd43b" stroke-width="2.4" stroke-linecap="round"/>' +
      '<circle cx="34" cy="14" r="2" fill="#ffd43b"/><circle cx="12" cy="16" r="1.6" fill="#69db7c"/><circle cx="38" cy="22" r="1.6" fill="#ff8a5b"/>' +
      '<path d="M16 36c4 4 12 4 16 0" fill="none" stroke="' + ink + '" stroke-width="2.2" stroke-linecap="round"/>'
  };
  return common + (paths[id] || paths.laugh) + "</svg>";
};

/* Eight drawn faces. n picks hair, eyes and mouth. The circle behind
   the svg is the player's color, so the ink stays dark for contrast. */
window.GN_FACE = function (n) {
  var i = Math.abs(n | 0) % 8;
  var ink = "#1a1224";
  var hair = [
    '<path d="M10 30C10 14 18 6 32 6s22 8 22 24v6H10z" fill="' + ink + '"/>',
    '<path d="M12 28c2-14 10-20 20-20 9 0 16 5 18 14-6-2-8 4-14 2-6-4-10 2-16 4-4 1-8-2-8 0z" fill="' + ink + '"/>',
    '<path d="M8 32c2-16 12-24 24-24s22 8 24 24c-6-6-10-2-14 2-6-8-12-8-18-2-6-4-12-6-16 0z" fill="' + ink + '"/>',
    '<path d="M14 22c0-10 8-16 18-16s18 6 18 16v4H14z" fill="' + ink + '"/>',
    '<path d="M9 26h46v6c-8 5-14-3-23-1S18 36 9 32z" fill="' + ink + '"/>',
    '<path d="M16 30V16c0-8 7-12 16-12s16 5 16 14c-5-4-8-2-12 2-5-6-10-6-14 0-3-2-6-2-6 10z" fill="' + ink + '"/>',
    '<path d="M12 24c4-12 12-16 20-16s16 4 20 16c-6-6-10-2-14 2-6-6-12-6-16-2-4-2-8-2-10 0z" fill="' + ink + '"/>',
    '<path d="M10 22c6-12 14-16 22-16s16 4 22 16c-2 6-6 6-8 2-2-8-8-12-14-12s-12 4-14 12c-2 4-6 4-8-2z" fill="' + ink + '"/>'
  ];
  var eyes = [
    '<circle cx="24" cy="36" r="3" fill="' + ink + '"/><circle cx="40" cy="36" r="3" fill="' + ink + '"/>',
    '<circle cx="23" cy="36" r="3.2" fill="' + ink + '"/><circle cx="41" cy="34" r="3.2" fill="' + ink + '"/>',
    '<path d="M20 36h8M36 36h8" stroke="' + ink + '" stroke-width="3" stroke-linecap="round"/>',
    '<circle cx="24" cy="36" r="4" fill="#fff8ee"/><circle cx="40" cy="36" r="4" fill="#fff8ee"/><circle cx="25" cy="36.5" r="2" fill="' + ink + '"/><circle cx="41" cy="36.5" r="2" fill="' + ink + '"/>',
    '<path d="M20 34c2-3 6-3 8 0M36 34c2-3 6-3 8 0" fill="none" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="37" r="1.7" fill="' + ink + '"/><circle cx="40" cy="37" r="1.7" fill="' + ink + '"/>',
    '<circle cx="24" cy="36" r="2.4" fill="' + ink + '"/><circle cx="40" cy="36" r="2.4" fill="' + ink + '"/><path d="M18 31h10" stroke="' + ink + '" stroke-width="2.4" stroke-linecap="round"/>',
    '<circle cx="24" cy="36" r="3.4" fill="#fff8ee"/><circle cx="40" cy="36" r="3.4" fill="#fff8ee"/><circle cx="24" cy="36" r="1.6" fill="' + ink + '"/><circle cx="40" cy="36" r="1.6" fill="' + ink + '"/>',
    '<path d="M20 37c1.4-2.4 4.6-2.4 6 0M38 37c1.4-2.4 4.6-2.4 6 0" fill="none" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/>'
  ];
  var mouth = [
    '<path d="M26 48c2.6 4 9.4 4 12 0" fill="none" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/>',
    '<path d="M24 46c3.2 7 12.8 7 16 0" fill="' + ink + '"/>',
    '<path d="M27 47h10" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/>',
    '<path d="M25 46c3 5 11 5 14 0" fill="none" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/>',
    '<path d="M26 49c3-4 9-4 12 0" fill="none" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/>',
    '<path d="M26 47c2 3 6 4 10 2" fill="none" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/>',
    '<ellipse cx="32" cy="48" rx="4" ry="3" fill="' + ink + '"/>',
    '<path d="M24 46h16" stroke="' + ink + '" stroke-width="2.6" stroke-linecap="round"/>'
  ];
  return '<svg class="gn-face" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + hair[i] + eyes[i] + mouth[i] + "</svg>";
};

window.TRIVIA_CATEGORIES = [
  { id: "movies", name: "Movies", color: "#e8505b", ink: "#ffffff" },
  { id: "geo", name: "Geography", color: "#3f8efc", ink: "#ffffff" },
  { id: "science", name: "Science", color: "#33b864", ink: "#0b1a10" },
  { id: "music", name: "Music", color: "#b36bff", ink: "#ffffff" },
  { id: "tv", name: "TV & Games", color: "#ff8c14", ink: "#1f0f00" },
  { id: "wild", name: "General", color: "#f5c518", ink: "#1f1800" }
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
