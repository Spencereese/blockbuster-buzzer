/* Templates for the Custom tab. Each fills a set: name, emoji, colour and a
   few example questions (answer first, then three wrong ones) to edit or delete. */
export const THEMES = {
  sun: "#ffc928",
  sky: "#3aa0ff",
  berry: "#ff4f87",
  mint: "#27d3a2",
  grape: "#9a6bff",
  coral: "#ff7a50"
};

export const TEMPLATES = [
  {
    id: "kids", name: "Kids party", emoji: "\uD83C\uDF88", color: "berry",
    items: [
      { q: "What colour do you get from mixing blue and yellow?", a: "Green", wrong: ["Purple", "Orange", "Pink"], t: 20 },
      { q: "How many legs does a spider have?", a: "8", wrong: ["6", "4", "10"], t: 20 },
      { q: "Which animal says moo?", a: "Cow", wrong: ["Duck", "Horse", "Sheep"], t: 10 },
      { q: "What do bees make?", a: "Honey", wrong: ["Milk", "Jam", "Butter"], t: 10 },
      { q: "Which one is a fruit?", a: "Banana", wrong: ["Carrot", "Potato", "Broccoli"], t: 10 }
    ]
  },
  {
    id: "family", name: "Family night", emoji: "\uD83C\uDFE0", color: "sky",
    items: [
      { q: "Which planet is closest to the sun?", a: "Mercury", wrong: ["Venus", "Mars", "Earth"], t: 20 },
      { q: "How many days are in a leap year?", a: "366", wrong: ["365", "364", "367"], t: 20 },
      { q: "What is the biggest ocean?", a: "Pacific", wrong: ["Atlantic", "Indian", "Arctic"], t: 20 },
      { q: "Which sport uses a racket and a shuttlecock?", a: "Badminton", wrong: ["Squash", "Golf", "Cricket"], t: 20 },
      { q: "What is the capital of France?", a: "Paris", wrong: ["Rome", "Madrid", "Berlin"], t: 10 }
    ]
  },
  {
    id: "holiday", name: "Holiday", emoji: "\uD83C\uDF84", color: "mint",
    items: [
      { q: "How many reindeer pull Santa's sleigh, not counting Rudolph?", a: "8", wrong: ["6", "9", "12"], t: 20 },
      { q: "Which month is Christmas in?", a: "December", wrong: ["November", "January", "October"], t: 10 },
      { q: "What do you light on Hanukkah?", a: "Candles", wrong: ["Lanterns", "Fireworks", "Torches"], t: 20 },
      { q: "Which fruit is a Thanksgiving pie often made from?", a: "Pumpkin", wrong: ["Lemon", "Kiwi", "Melon"], t: 20 },
      { q: "What colour is a candy cane stripe?", a: "Red", wrong: ["Blue", "Black", "Yellow"], t: 10 }
    ]
  },
  { id: "blank", name: "Blank", emoji: "\u2728", color: "sun", items: [] }
];
