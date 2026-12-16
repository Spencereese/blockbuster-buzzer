/* Road Trip questions. Short enough to read aloud in the car.
   Same shape as a Trivia Night row: question, answer, three wrong answers.
   The room stores the shuffled choices. This file is precached so a
   dead zone does not end the round. */
(function (root) {
  "use strict";
  root.ROAD_PACK = [
    { q: "What is the largest planet in our solar system?", a: "Jupiter", w: ["Saturn", "Neptune", "Earth"] },
    { q: "How many continents are there?", a: "Seven", w: ["Five", "Six", "Eight"] },
    { q: "What is the capital of Australia?", a: "Canberra", w: ["Sydney", "Melbourne", "Perth"] },
    { q: "Which planet is known as the Red Planet?", a: "Mars", w: ["Venus", "Jupiter", "Mercury"] },
    { q: "What is the tallest mountain above sea level?", a: "Mount Everest", w: ["K2", "Kilimanjaro", "Mont Blanc"] },
    { q: "How many players does one soccer team have on the field?", a: "11", w: ["10", "9", "12"] },
    { q: "What is the main language spoken in Brazil?", a: "Portuguese", w: ["Spanish", "French", "English"] },
    { q: "How many hearts does an octopus have?", a: "Three", w: ["One", "Two", "Eight"] },
    { q: "Who wrote Romeo and Juliet?", a: "William Shakespeare", w: ["Charles Dickens", "Jane Austen", "Mark Twain"] },
    { q: "What is the capital of Canada?", a: "Ottawa", w: ["Toronto", "Montreal", "Vancouver"] },
    { q: "In what year did people first walk on the Moon?", a: "1969", w: ["1959", "1965", "1972"] },
    { q: "What is the hardest natural substance on Earth?", a: "Diamond", w: ["Quartz", "Granite", "Steel"] },
    { q: "Which ocean is the largest?", a: "The Pacific", w: ["The Atlantic", "The Indian", "The Arctic"] },
    { q: "How many sides does a hexagon have?", a: "Six", w: ["Five", "Seven", "Eight"] },
    { q: "How many wheels does a typical car have?", a: "Four", w: ["Three", "Two", "Six"] },
    { q: "What is the fastest land animal?", a: "The cheetah", w: ["The lion", "The horse", "The antelope"] },
    { q: "What do bees collect from flowers to make honey?", a: "Nectar", w: ["Leaves", "Bark", "Sand"] },
    { q: "How many strings does a standard guitar have?", a: "Six", w: ["Four", "Five", "Eight"] },
    { q: "What is the chemical symbol for water?", a: "H2O", w: ["O2", "CO2", "NaCl"] },
    { q: "Which country is home to the kangaroo?", a: "Australia", w: ["Brazil", "Kenya", "India"] }
  ];
})(typeof window !== "undefined" ? window : this);
