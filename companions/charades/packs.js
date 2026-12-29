/* Charades prompt packs. Family-friendly and party-silly, nothing mean.
   Shared by the phone and the TV (ES5, Chromium 65).
   The host's own pack lives in the room at rooms/{code}/charades/custom
   as one prompt per line. */
(function (root) {
  "use strict";

  var CATS = ["movies", "actions", "animals", "people"];
  var NAMES = { movies: "Movies", actions: "Actions", animals: "Animals", people: "Famous people", custom: "Your pack" };

  var PACKS = {
    movies: [
      "Titanic", "Jaws", "Frozen", "The Lion King", "Jurassic Park", "Star Wars", "Toy Story", "Finding Nemo",
      "Ghostbusters", "Home Alone", "The Wizard of Oz", "King Kong", "E.T.", "Shrek", "Harry Potter", "Spider-Man",
      "Batman", "Superman", "Indiana Jones", "Back to the Future", "The Little Mermaid", "Aladdin", "Moana",
      "Up", "Ratatouille", "Cars", "Monsters, Inc.", "The Incredibles", "Kung Fu Panda", "Madagascar",
      "Happy Feet", "Grease", "Rocky", "Top Gun", "Jumanji", "Mary Poppins", "Peter Pan", "Cinderella",
      "Snow White", "Beauty and the Beast", "Pirates of the Caribbean", "Godzilla", "Twister", "Elf",
      "The Grinch", "Despicable Me", "Minions", "The Sound of Music", "Singin' in the Rain", "Honey, I Shrunk the Kids",
      "Night at the Museum", "101 Dalmatians", "Babe", "Free Willy", "Stuart Little", "Ice Age", "Wall-E",
      "Inside Out", "Zootopia", "Trolls", "Men in Black", "The Mask", "Hook", "Groundhog Day", "Big",
      "The Princess Bride", "Paddington", "Coco", "Encanto", "Barbie", "Wicked", "Dune"
    ],
    actions: [
      "Brushing your teeth", "Walking a dog", "Fishing", "Riding a horse", "Swimming", "Ice skating",
      "Playing the drums", "Playing guitar", "Conducting an orchestra", "Juggling", "Blowing up a balloon",
      "Changing a diaper", "Taking a selfie", "Texting with your thumbs", "Sneezing", "Yawning",
      "Sleepwalking", "Tightrope walking", "Rock climbing", "Surfing", "Skiing", "Bowling",
      "Playing tennis", "Shooting a basketball", "Hitting a home run", "Scoring a goal", "Doing karate",
      "Doing yoga", "Lifting weights", "Jumping rope", "Hula hooping", "Moonwalking", "Ballet dancing",
      "Square dancing", "Line dancing", "Milking a cow", "Planting a flower", "Mowing the lawn",
      "Painting a wall", "Hammering a nail", "Washing dishes", "Flipping pancakes", "Eating spaghetti",
      "Eating corn on the cob", "Opening a jar", "Blowing out birthday candles", "Wrapping a present",
      "Building a snowman", "Making a snow angel", "Catching a butterfly", "Swatting a fly",
      "Walking on hot sand", "Stepping on a Lego", "Getting stuck in quicksand", "Rowing a boat",
      "Flying a kite", "Playing hopscotch", "Doing the robot", "Doing the floss", "Riding a roller coaster",
      "Pumping gas", "Directing traffic", "Digging for treasure", "Shushing someone", "Tickling someone",
      "Slipping on a banana peel", "Getting an electric shock", "Arm wrestling", "Playing air guitar"
    ],
    animals: [
      "Elephant", "Giraffe", "Kangaroo", "Penguin", "Monkey", "Gorilla", "Snake", "Crocodile",
      "Lion", "Tiger", "Bear", "Polar bear", "Rabbit", "Squirrel", "Frog", "Turtle",
      "Owl", "Flamingo", "Peacock", "Ostrich", "Chicken", "Rooster", "Duck", "Pig",
      "Cow", "Horse", "Sheep", "Goat", "Cat", "Dog", "Shark", "Octopus",
      "Jellyfish", "Crab", "Lobster", "Dolphin", "Whale", "Seal", "Walrus", "Sloth",
      "Koala", "Panda", "Zebra", "Hippo", "Rhino", "Camel", "Llama", "Moose",
      "Deer", "Skunk", "Raccoon", "Beaver", "Hedgehog", "Bat", "Bee", "Butterfly",
      "Spider", "Scorpion", "Worm", "Snail", "Turkey", "Parrot", "Woodpecker", "Hummingbird"
    ],
    people: [
      "Elvis Presley", "Michael Jackson", "Beyonce", "Taylor Swift", "Albert Einstein", "Santa Claus",
      "Abraham Lincoln", "George Washington", "The Queen of England", "Shakespeare", "Leonardo da Vinci",
      "Cleopatra", "Julius Caesar", "Mozart", "Beethoven", "Charlie Chaplin", "Marilyn Monroe",
      "Michael Jordan", "Serena Williams", "Muhammad Ali", "Babe Ruth", "Tiger Woods", "Simone Biles",
      "Neil Armstrong", "Amelia Earhart", "Harry Houdini", "Thomas Edison", "Benjamin Franklin",
      "The Tooth Fairy", "The Easter Bunny", "Frankenstein's monster", "Dracula", "A pirate",
      "A cowboy", "A ninja", "A superhero", "A mime", "A clown", "A magician", "A rock star",
      "Gordon Ramsay", "Mr. Bean", "The Hulk", "Wonder Woman", "Darth Vader", "Yoda",
      "Sherlock Holmes", "Robin Hood", "Tarzan", "Popeye", "Bugs Bunny",
      "SpongeBob", "Mickey Mouse", "Shrek", "Elsa", "Harry Potter", "Dora the Explorer", "Bigfoot",
      "Oprah Winfrey", "LeBron James", "Frida Kahlo", "Bob Ross", "Steve Irwin", "Dolly Parton",
      "Keanu Reeves", "Zendaya", "The Rock", "Billie Eilish"
    ]
  };

  function clean(list) {
    var out = [], seen = {}, i, w;
    for (i = 0; i < (list || []).length; i++) {
      w = String(list[i] == null ? "" : list[i]).replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
      w = w.replace(/^\s+|\s+$/g, "").slice(0, 40);
      if (!w || seen[w.toLowerCase()]) continue;
      seen[w.toLowerCase()] = 1;
      out.push(w);
      if (out.length >= 60) break;
    }
    return out;
  }
  /* Custom pack: a newline string in the room, or an array. */
  function parseCustom(v) {
    if (Array.isArray(v)) return clean(v);
    if (typeof v !== "string") return [];
    return clean(v.split(/\r?\n/));
  }

  root.CharadesPacks = { CATS: CATS, NAMES: NAMES, packs: PACKS, clean: clean, parseCustom: parseCustom };
})(typeof window !== "undefined" ? window : this);
