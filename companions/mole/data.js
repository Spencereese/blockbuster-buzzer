/* The Mole content library. ES5. Family-friendly categories, 4x4 grids,
   interrogation prompts, and AI clue pools. */
(function (root) {
  "use strict";

  var CATS = [
    { id: "landmarks", name: "World Landmarks", items: ["Eiffel Tower", "Great Wall", "Colosseum", "Statue of Liberty", "Taj Mahal", "Big Ben", "Pyramids", "Sydney Opera", "Christ Redeemer", "Mount Rushmore", "Stonehenge", "Golden Gate", "Petra", "Machu Picchu", "Niagara Falls", "Grand Canyon"] },
    { id: "fastfood", name: "Fast Food", items: ["Burger", "Fries", "Taco", "Hot Dog", "Nuggets", "Milkshake", "Onion Rings", "Burrito", "Pizza Slice", "Chicken Wing", "Corn Dog", "Soft Serve", "Nachos", "Fish Sandwich", "Breakfast Muffin", "Apple Pie"] },
    { id: "movies", name: "Classic Movies", items: ["Wizard of Oz", "Toy Story", "Lion King", "Finding Nemo", "Star Wars", "Jurassic Park", "Home Alone", "E.T.", "Frozen", "Shrek", "Aladdin", "Back to Future", "Ghostbusters", "Mary Poppins", "Sound of Music", "Willy Wonka"] },
    { id: "heroes", name: "Superheroes", items: ["Superman", "Batman", "Wonder Woman", "Spider-Man", "Iron Man", "Captain America", "Hulk", "Thor", "Black Panther", "Flash", "Aquaman", "Wolverine", "Robin", "Hawkeye", "Ant-Man", "Doctor Strange"] },
    { id: "vacation", name: "Vacation Spots", items: ["Hawaii", "Paris", "Disney World", "Grand Canyon", "Yellowstone", "New York", "London", "Tokyo", "Rome", "Beach Resort", "Ski Lodge", "Cruise Ship", "National Park", "Dude Ranch", "Lake Cabin", "Theme Park"] },
    { id: "sports", name: "Sports", items: ["Soccer", "Basketball", "Baseball", "Football", "Tennis", "Golf", "Hockey", "Swimming", "Gymnastics", "Volleyball", "Bowling", "Skiing", "Skateboarding", "Martial Arts", "Track", "Cycling"] },
    { id: "animals", name: "Animals", items: ["Elephant", "Penguin", "Dolphin", "Tiger", "Kangaroo", "Owl", "Panda", "Giraffe", "Octopus", "Wolf", "Eagle", "Frog", "Horse", "Turtle", "Fox", "Whale"] },
    { id: "games", name: "Video Games", items: ["Mario", "Zelda", "Minecraft", "Pokemon", "Sonic", "Tetris", "Pac-Man", "Donkey Kong", "Kirby", "Animal Crossing", "Splatoon", "Fortnite", "Roblox", "Among Us", "Rocket League", "Street Fighter"] },
    { id: "jobs", name: "Jobs", items: ["Doctor", "Teacher", "Firefighter", "Chef", "Pilot", "Farmer", "Artist", "Scientist", "Police Officer", "Nurse", "Builder", "Librarian", "Veterinarian", "Musician", "Astronaut", "Mail Carrier"] },
    { id: "pizza", name: "Pizza Toppings", items: ["Pepperoni", "Mushroom", "Olive", "Onion", "Sausage", "Pepper", "Pineapple", "Ham", "Bacon", "Spinach", "Tomato", "Jalapeno", "Chicken", "Anchovy", "Basil", "Extra Cheese"] },
    { id: "desserts", name: "Desserts", items: ["Ice Cream", "Brownie", "Cookie", "Cake", "Pie", "Cupcake", "Donut", "Pudding", "Cheesecake", "Sundae", "Churro", "Macaron", "Fudge", "Tiramisu", "Cobbler", "Milkshake"] },
    { id: "school", name: "School Subjects", items: ["Math", "Science", "History", "English", "Art", "Music", "Gym", "Geography", "Drama", "Spanish", "Computers", "Reading", "Writing", "Band", "Health", "Civics"] },
    { id: "vehicles", name: "Vehicles", items: ["Car", "Bus", "Train", "Airplane", "Boat", "Bicycle", "Motorcycle", "Helicopter", "Submarine", "Tractor", "Fire Truck", "Ambulance", "Scooter", "Canoe", "Hot Air Balloon", "Rocket"] },
    { id: "myth", name: "Mythical Creatures", items: ["Dragon", "Unicorn", "Phoenix", "Griffin", "Mermaid", "Pegasus", "Cyclops", "Fairy", "Goblin", "Kraken", "Yeti", "Minotaur", "Centaur", "Hydra", "Sphinx", "Werewolf"] },
    { id: "board", name: "Board Games", items: ["Chess", "Checkers", "Monopoly", "Scrabble", "Clue", "Sorry", "Uno", "Connect Four", "Battleship", "Candy Land", "Risk", "Trouble", "Life", "Guess Who", "Jenga", "Operation"] },
    { id: "music", name: "Instruments", items: ["Piano", "Guitar", "Drums", "Violin", "Flute", "Trumpet", "Saxophone", "Cello", "Harp", "Clarinet", "Trombone", "Ukulele", "Banjo", "Harmonica", "Xylophone", "Tambourine"] },
    { id: "breakfast", name: "Breakfast Foods", items: ["Pancakes", "Waffles", "Cereal", "Oatmeal", "Eggs", "Bacon", "Toast", "Bagel", "Yogurt", "Fruit Bowl", "Muffin", "Granola", "French Toast", "Hash Browns", "Smoothie", "Breakfast Burrito"] },
    { id: "holidays", name: "Holidays", items: ["New Year", "Valentine", "Easter", "July Fourth", "Halloween", "Thanksgiving", "Christmas", "Hanukkah", "Birthday", "Mother Day", "Father Day", "Earth Day", "Pi Day", "April Fools", "Labor Day", "Memorial Day"] },
    { id: "house", name: "Household Objects", items: ["Lamp", "Sofa", "Toaster", "Vacuum", "Mirror", "Clock", "Pillow", "Blanket", "Remote", "Kettle", "Broom", "Mug", "Toothbrush", "Umbrella", "Key", "Flashlight"] },
    { id: "tv", name: "TV Shows", items: ["Sesame Street", "SpongeBob", "Bluey", "Pokemon", "Avatar", "Gravity Falls", "Phineas Ferb", "Arthur", "Magic School", "Wild Kratts", "Odd Squad", "Storybots", "Garfield", "Scooby-Doo", "Looney Tunes", "Muppets"] },
    { id: "hobbies", name: "Hobbies", items: ["Drawing", "Reading", "Gardening", "Cooking", "Hiking", "Photography", "Knitting", "Collecting", "Dancing", "Fishing", "Camping", "Puzzles", "Bird Watching", "Model Trains", "Origami", "Board Games"] },
    { id: "worlds", name: "Fictional Worlds", items: ["Hogwarts", "Narnia", "Middle Earth", "Gotham", "Bikini Bottom", "Neverland", "Wonderland", "Oz", "Wakanda", "Asgard", "Hyrule", "Mushroom Kingdom", "Hundred Acre", "Jurassic Park", "Atlantis", "Camelot"] },
    { id: "space", name: "Outer Space", items: ["Moon", "Mars", "Saturn", "Jupiter", "Sun", "Comet", "Asteroid", "Galaxy", "Black Hole", "Space Station", "Rocket", "Astronaut", "Telescope", "Meteor", "Nebula", "Milky Way"] },
    { id: "nature", name: "Weather and Nature", items: ["Rainbow", "Thunder", "Snow", "Tornado", "Hurricane", "Fog", "Hail", "Sunshine", "Cloud", "River", "Forest", "Desert", "Volcano", "Waterfall", "Meadow", "Ocean Wave"] }
  ];

  var PROMPTS = [
    "How much would this cost?",
    "Would you take your grandma there?",
    "What does it smell like?",
    "Describe it in one word.",
    "Is it louder than a library?",
    "Would a kid pick this first?",
    "What color comes to mind?",
    "Could you fit it in a backpack?",
    "Is it more day or night?",
    "Would you find it indoors?",
    "How famous is it, one to ten?",
    "Does it move on its own?",
    "What sound does it make?",
    "Would you want it at a party?",
    "Is it older than your parents?",
    "Could you draw it in ten seconds?",
    "Is it sweet, salty, or neither?",
    "Would you need a ticket?",
    "How heavy does it feel?",
    "Is it friendly or fierce?",
    "Would it survive a rainstorm?",
    "What time of year fits it?",
    "Is it rare or everywhere?",
    "Would a detective notice it?",
    "Does it belong in a museum?",
    "Could two people share it?",
    "Is it quiet or busy?",
    "Would you pack it for a trip?",
    "Does it need batteries?",
    "How would a spy use it?",
    "Is it bigger than a dog?",
    "Would you recognize it in the dark?"
  ];

  var AGENT_CLUES = {
    landmarks: ["famous tower", "stone wonder", "tourist photo", "old monument", "city icon", "world trip"],
    fastfood: ["drive thru", "salty snack", "paper wrap", "quick lunch", "combo meal", "crispy bite"],
    movies: ["big screen", "family night", "theme song", "hero tale", "classic film", "popcorn pick"],
    heroes: ["cape hero", "secret base", "comic star", "city saver", "mask wearer", "power suit"],
    vacation: ["travel bag", "photo stop", "sunny trip", "map pin", "holiday week", "family trip"],
    sports: ["team game", "fast feet", "score board", "coach call", "final match", "crowd cheer"],
    animals: ["wild friend", "fur coat", "zoo star", "night eyes", "soft paws", "nature walk"],
    games: ["pixel quest", "jump button", "high score", "boss fight", "coin grab", "level up"],
    jobs: ["daily work", "helping hands", "uniform day", "skill trade", "town helper", "busy shift"],
    pizza: ["melty bite", "round pie", "savory top", "oven bake", "slice night", "cheese pull"],
    desserts: ["sweet treat", "after dinner", "sugar rush", "party plate", "cold scoop", "bake sale"],
    school: ["class bell", "homework", "quiz day", "notebook", "teacher desk", "study hall"],
    vehicles: ["fast wheels", "long trip", "engine hum", "road ready", "travel ride", "fuel stop"],
    myth: ["story beast", "old legend", "magic tale", "night myth", "storybook", "campfire yarn"],
    board: ["table game", "dice roll", "family night", "turn order", "game night", "score pad"],
    music: ["band room", "song maker", "stage sound", "practice hour", "melody line", "concert night"],
    breakfast: ["morning plate", "early meal", "kitchen smell", "school day", "warm bowl", "sunrise bite"],
    holidays: ["calendar day", "family meal", "party lights", "gift wrap", "special date", "year marker"],
    house: ["home item", "daily use", "shelf find", "room helper", "kitchen tool", "living room"],
    tv: ["couch show", "theme song", "cartoon hour", "remote click", "episode night", "screen pal"],
    hobbies: ["free time", "weekend fun", "skill craft", "calm hobby", "after school", "make stuff"],
    worlds: ["story map", "magic land", "book realm", "hero home", "far away", "tale setting"],
    space: ["night sky", "far orbit", "star field", "dark void", "launch day", "telescope view"],
    nature: ["outdoor day", "sky change", "wild place", "fresh air", "season shift", "trail walk"]
  };

  var MOLE_CLUES = [
    "hard to say", "kind of big", "pretty common", "depends really", "you know it",
    "seen it once", "maybe famous", "sort of neat", "could be fun", "not too rare",
    "around a lot", "easy to spot", "people like it", "classic choice", "fairly normal",
    "comes to mind", "heard of it", "fits the list", "safe guess", "middle ground"
  ];

  function cats() { return CATS; }
  function prompts() { return PROMPTS; }
  function catById(id) {
    var i;
    for (i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return CATS[0];
  }
  function agentClues(catId) {
    return AGENT_CLUES[catId] || AGENT_CLUES.landmarks;
  }

  root.MoleData = {
    CATS: CATS,
    PROMPTS: PROMPTS,
    AGENT_CLUES: AGENT_CLUES,
    MOLE_CLUES: MOLE_CLUES,
    cats: cats,
    prompts: prompts,
    catById: catById,
    agentClues: agentClues
  };
})(typeof window !== "undefined" ? window : this);
