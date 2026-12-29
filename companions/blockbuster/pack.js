/* Original Blockbuster content for the TV-plus-phones game.
   Titles and category prompts were written for Game Night. They are not
   copied from the published board game's cards.
   Head-to-head categories (and movies) live in packs. The Base pack is
   always on. Extra packs can be toggled in the lobby; add them to PACKS. */
(function (root) {
  "use strict";
  var BASE_GENRES = [
    { id: "family", name: 'Family', short: "Family", color: "#3d9cf0", ink: "#071018" },
    { id: "animation", name: 'Animation', short: "Animation", color: "#f5a623", ink: "#1a1000" },
    { id: "horror", name: 'Horror', short: "Horror", color: "#c43c3c", ink: "#fff5f5" },
    { id: "scifi", name: 'Sci-Fi & Fantasy', short: "Sci-Fi", color: "#6d5ef0", ink: "#ffffff" },
    { id: "action", name: 'Action', short: "Action", color: "#e85d04", ink: "#1a0a00" },
    { id: "drama", name: 'Drama', short: "Drama", color: "#5c7c8a", ink: "#ffffff" },
    { id: "comedy", name: 'Comedy', short: "Comedy", color: "#f5c518", ink: "#1a1400" },
    { id: "classics", name: 'All Time Classics', short: "Classics", color: "#d4af77", ink: "#1a1208" }
  ];
  var RETURNS_GENRES = [
    { id: "heart", name: 'Heart Warmers', short: "Heart", color: "#f08aaa", ink: "#1a0810" },
    { id: "world", name: 'From Another World', short: "World", color: "#5ec8c8", ink: "#041414" },
    { id: "notkids", name: 'Not for Kids', short: "Not Kids", color: "#8b3dff", ink: "#ffffff" },
    { id: "remakes", name: 'Remakes & Reboots', short: "Remakes", color: "#e8a15a", ink: "#1a0e00" }
  ];
  var GENRES = BASE_GENRES.concat(RETURNS_GENRES);
  var CATEGORIES = [
    'Movies with a talking animal',
    'Movies set on a train',
    'Movies with a wedding',
    'Movies about high school',
    'Movies with a heist',
    'Movies set at Christmas',
    'Movies that take place mostly in one house',
    'Movies with a courtroom scene',
    'Movies about sports',
    'Movies with a road trip',
    'Movies set in New York City',
    'Movies about cooking or food',
    'Movies set in space',
    'Movies with a chase through a city',
    'Movies based on a comic book',
    'Movies with a time loop',
    'Movies set at the beach',
    'Movies about siblings',
    'Movies set in London',
    'Movies about a contest or competition',
    'Movies with a surprise ending',
    'Movies set in the desert',
    'Movies about journalism',
    'Movies set on an island',
    'Movies with a famous dance scene',
    'Movies set in the future',
    'Movies about friendship',
    'Movies about music',
    'Movies set in a school',
    'Movies about spies',
    'Movies set underwater',
    'Movies set in the 1980s',
    'Movies with a famous monologue',
    'Movies set on a ship',
    'Movies about underdogs',
    'Movies set in a small town',
    'Movies about a first job',
    'Movies set in a museum',
    'Movies with a costume party or masquerade',
    'Movies about inventors or scientists',
    'Movies set during a holiday other than Christmas',
    'Movies with a talking inanimate object',
    'Movies about parents and kids',
    'Movies set in a city at night',
    'Movies with a famous car',
    'Movies about a journey home',
    'Movies set in the woods',
    'Movies with a talking computer or AI',
    'Movies about a team working together',
    'Movies set in two or more time periods',
    'Movies with a talking animal sidekick',
    'Movies set at a summer camp',
    'Movies about a mistaken identity',
    'Movies with a famous car chase',
  ];
  var MOVIES = [
    { id: "m001", title: 'Finding Nemo', genre: "family" },
    { id: "m002", title: 'Home Alone', genre: "family" },
    { id: "m003", title: 'The Goonies', genre: "family" },
    { id: "m004", title: 'Mrs. Doubtfire', genre: "family" },
    { id: "m005", title: 'Hook', genre: "family" },
    { id: "m006", title: 'Jumanji', genre: "family" },
    { id: "m007", title: 'The Princess Bride', genre: "family" },
    { id: "m008", title: 'Paddington', genre: "family" },
    { id: "m009", title: 'Elf', genre: "family" },
    { id: "m010", title: 'The Wizard of Oz', genre: "family" },
    { id: "m011", title: 'Willy Wonka and the Chocolate Factory', genre: "family" },
    { id: "m012", title: 'E.T. the Extra-Terrestrial', genre: "family" },
    { id: "m013", title: 'The Sound of Music', genre: "family" },
    { id: "m014", title: 'Mary Poppins', genre: "family" },
    { id: "m015", title: 'National Treasure', genre: "family" },
    { id: "m016", title: 'Night at the Museum', genre: "family" },
    { id: "m017", title: 'The Karate Kid', genre: "family" },
    { id: "m018", title: 'A Christmas Story', genre: "family" },
    { id: "m019", title: 'The Parent Trap', genre: "family" },
    { id: "m020", title: 'Toy Story', genre: "animation" },
    { id: "m021", title: 'Spirited Away', genre: "animation" },
    { id: "m022", title: 'The Lion King', genre: "animation" },
    { id: "m023", title: 'Spider-Man: Into the Spider-Verse', genre: "animation" },
    { id: "m024", title: 'The Incredibles', genre: "animation" },
    { id: "m025", title: 'How to Train Your Dragon', genre: "animation" },
    { id: "m026", title: 'Frozen', genre: "animation" },
    { id: "m027", title: 'Shrek', genre: "animation" },
    { id: "m028", title: 'Up', genre: "animation" },
    { id: "m029", title: 'Coco', genre: "animation" },
    { id: "m030", title: 'Moana', genre: "animation" },
    { id: "m031", title: 'WALL-E', genre: "animation" },
    { id: "m032", title: 'Zootopia', genre: "animation" },
    { id: "m033", title: 'Inside Out', genre: "animation" },
    { id: "m034", title: 'Beauty and the Beast', genre: "animation" },
    { id: "m035", title: 'The Nightmare Before Christmas', genre: "animation" },
    { id: "m036", title: 'Coraline', genre: "animation" },
    { id: "m037", title: 'Kung Fu Panda', genre: "animation" },
    { id: "m038", title: 'Puss in Boots: The Last Wish', genre: "animation" },
    { id: "m039", title: 'Jaws', genre: "horror" },
    { id: "m040", title: 'The Exorcist', genre: "horror" },
    { id: "m041", title: 'Halloween', genre: "horror" },
    { id: "m042", title: 'Get Out', genre: "horror" },
    { id: "m043", title: 'The Silence of the Lambs', genre: "horror" },
    { id: "m044", title: 'A Quiet Place', genre: "horror" },
    { id: "m045", title: 'The Shining', genre: "horror" },
    { id: "m046", title: 'Psycho', genre: "horror" },
    { id: "m047", title: 'Alien', genre: "horror" },
    { id: "m048", title: 'The Witch', genre: "horror" },
    { id: "m049", title: 'Hereditary', genre: "horror" },
    { id: "m050", title: 'It', genre: "horror" },
    { id: "m051", title: 'The Conjuring', genre: "horror" },
    { id: "m052", title: 'Nope', genre: "horror" },
    { id: "m053", title: 'Scream', genre: "horror" },
    { id: "m054", title: 'The Babadook', genre: "horror" },
    { id: "m055", title: 'Midsommar', genre: "horror" },
    { id: "m056", title: 'The Sixth Sense', genre: "horror" },
    { id: "m057", title: "Don't Breathe", genre: "horror" },
    { id: "m058", title: 'Back to the Future', genre: "scifi" },
    { id: "m059", title: 'Jurassic Park', genre: "scifi" },
    { id: "m060", title: 'The Lord of the Rings: The Fellowship of the Ring', genre: "scifi" },
    { id: "m061", title: "Harry Potter and the Sorcerer's Stone", genre: "scifi" },
    { id: "m062", title: 'Star Wars: A New Hope', genre: "scifi" },
    { id: "m063", title: 'Interstellar', genre: "scifi" },
    { id: "m064", title: 'The Matrix', genre: "scifi" },
    { id: "m065", title: 'Avatar', genre: "scifi" },
    { id: "m066", title: 'Inception', genre: "scifi" },
    { id: "m067", title: 'Dune', genre: "scifi" },
    { id: "m068", title: 'Guardians of the Galaxy', genre: "scifi" },
    { id: "m069", title: 'The Hunger Games', genre: "scifi" },
    { id: "m070", title: 'Black Panther', genre: "scifi" },
    { id: "m071", title: 'The Terminator', genre: "scifi" },
    { id: "m072", title: 'Blade Runner', genre: "scifi" },
    { id: "m073", title: 'Arrival', genre: "scifi" },
    { id: "m074", title: "Pan's Labyrinth", genre: "scifi" },
    { id: "m075", title: 'Stardust', genre: "scifi" },
    { id: "m076", title: 'Wonder Woman', genre: "scifi" },
    { id: "m077", title: 'Die Hard', genre: "action" },
    { id: "m078", title: 'Raiders of the Lost Ark', genre: "action" },
    { id: "m079", title: 'Mad Max: Fury Road', genre: "action" },
    { id: "m080", title: 'John Wick', genre: "action" },
    { id: "m081", title: 'Mission: Impossible', genre: "action" },
    { id: "m082", title: 'The Dark Knight', genre: "action" },
    { id: "m083", title: 'Gladiator', genre: "action" },
    { id: "m084", title: 'Top Gun: Maverick', genre: "action" },
    { id: "m085", title: 'Speed', genre: "action" },
    { id: "m086", title: 'The Bourne Identity', genre: "action" },
    { id: "m087", title: 'Casino Royale', genre: "action" },
    { id: "m088", title: 'Skyfall', genre: "action" },
    { id: "m089", title: 'Braveheart', genre: "action" },
    { id: "m090", title: 'The Avengers', genre: "action" },
    { id: "m091", title: 'Lethal Weapon', genre: "action" },
    { id: "m092", title: 'Crouching Tiger, Hidden Dragon', genre: "action" },
    { id: "m093", title: 'Kill Bill', genre: "action" },
    { id: "m094", title: 'Edge of Tomorrow', genre: "action" },
    { id: "m095", title: 'The Raid', genre: "action" },
    { id: "m096", title: 'Forrest Gump', genre: "drama" },
    { id: "m097", title: 'Titanic', genre: "drama" },
    { id: "m098", title: 'The Shawshank Redemption', genre: "drama" },
    { id: "m099", title: "Schindler's List", genre: "drama" },
    { id: "m100", title: 'The Godfather', genre: "drama" },
    { id: "m101", title: 'Good Will Hunting', genre: "drama" },
    { id: "m102", title: 'A Beautiful Mind', genre: "drama" },
    { id: "m103", title: 'The Social Network', genre: "drama" },
    { id: "m104", title: 'Little Women', genre: "drama" },
    { id: "m105", title: 'Moonlight', genre: "drama" },
    { id: "m106", title: '12 Years a Slave', genre: "drama" },
    { id: "m107", title: 'Whiplash', genre: "drama" },
    { id: "m108", title: 'La La Land', genre: "drama" },
    { id: "m109", title: 'The Pursuit of Happyness', genre: "drama" },
    { id: "m110", title: 'Dead Poets Society', genre: "drama" },
    { id: "m111", title: 'Rain Man', genre: "drama" },
    { id: "m112", title: 'Erin Brockovich', genre: "drama" },
    { id: "m113", title: 'A Star Is Born', genre: "drama" },
    { id: "m114", title: 'The Help', genre: "drama" },
    { id: "m115", title: 'Groundhog Day', genre: "comedy" },
    { id: "m116", title: 'Superbad', genre: "comedy" },
    { id: "m117", title: 'Bridesmaids', genre: "comedy" },
    { id: "m118", title: 'The Grand Budapest Hotel', genre: "comedy" },
    { id: "m119", title: 'Anchorman', genre: "comedy" },
    { id: "m120", title: 'Mean Girls', genre: "comedy" },
    { id: "m121", title: 'Booksmart', genre: "comedy" },
    { id: "m122", title: 'Dumb and Dumber', genre: "comedy" },
    { id: "m123", title: 'Tropic Thunder', genre: "comedy" },
    { id: "m124", title: 'The Hangover', genre: "comedy" },
    { id: "m125", title: 'Knives Out', genre: "comedy" },
    { id: "m126", title: 'Crazy Rich Asians', genre: "comedy" },
    { id: "m127", title: '21 Jump Street', genre: "comedy" },
    { id: "m128", title: 'Game Night', genre: "comedy" },
    { id: "m129", title: 'The Big Lebowski', genre: "comedy" },
    { id: "m130", title: 'Clueless', genre: "comedy" },
    { id: "m131", title: "Ferris Bueller's Day Off", genre: "comedy" },
    { id: "m132", title: 'Airplane!', genre: "comedy" },
    { id: "m133", title: 'Monty Python and the Holy Grail', genre: "comedy" },
    { id: "m134", title: 'Casablanca', genre: "classics" },
    { id: "m135", title: 'Gone with the Wind', genre: "classics" },
    { id: "m136", title: 'Citizen Kane', genre: "classics" },
    { id: "m137", title: "Singin' in the Rain", genre: "classics" },
    { id: "m138", title: "It's a Wonderful Life", genre: "classics" },
    { id: "m139", title: 'Rear Window', genre: "classics" },
    { id: "m140", title: 'Some Like It Hot', genre: "classics" },
    { id: "m141", title: '2001: A Space Odyssey', genre: "classics" },
    { id: "m142", title: 'The Graduate', genre: "classics" },
    { id: "m143", title: 'Lawrence of Arabia', genre: "classics" },
    { id: "m144", title: 'West Side Story', genre: "classics" },
    { id: "m145", title: 'To Kill a Mockingbird', genre: "classics" },
    { id: "m146", title: 'Roman Holiday', genre: "classics" },
    { id: "m147", title: 'The African Queen', genre: "classics" },
    { id: "m148", title: "Breakfast at Tiffany's", genre: "classics" },
    { id: "m149", title: 'North by Northwest', genre: "classics" },
    { id: "m150", title: 'The Apartment', genre: "classics" },
    { id: "m151", title: 'On the Waterfront', genre: "classics" },
    { id: "m152", title: '12 Angry Men', genre: "classics" },
    { id: "m153", title: 'Matilda', genre: "family" },
    { id: "m154", title: 'The Mitchells vs. the Machines', genre: "animation" },
    { id: "m155", title: 'The Ring', genre: "horror" },
    { id: "m156", title: 'The Martian', genre: "scifi" },
    { id: "m157", title: 'Indiana Jones and the Last Crusade', genre: "action" },
    { id: "m158", title: 'The Devil Wears Prada', genre: "drama" },
    { id: "m159", title: 'The Nice Guys', genre: "comedy" },
    { id: "m160", title: 'Ben-Hur', genre: "classics" }
  ];

  function byId(id) {
    var all = MOVIES;
    if (typeof RETURNS_MOVIES !== "undefined") all = MOVIES.concat(RETURNS_MOVIES);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function genreOf(id) {
    for (var i = 0; i < GENRES.length; i++) if (GENRES[i].id === id) return GENRES[i];
    return null;
  }
  function shuffle(list, rand) {
    var out = list.slice();
    var i, j, t, r = rand || Math.random;
    for (i = out.length - 1; i > 0; i--) {
      j = Math.floor(r() * (i + 1));
      t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  var RETURNS_CATEGORIES = [
    'Movies with a superhero team',
    'Movies set on another planet',
    'Movies with a musical number you can sing along to',
    'Movies about found family',
    'Movies with a ticking clock or tight deadline',
    'Movies set in the 1990s',
    'Movies about growing up',
    'Movies that jump between two worlds',
    'Movies about one last job',
    'Movies set at a wedding weekend',
    'Movies about a small-town mystery',
    'Movies with a robot who has feelings',
    'Movies set mostly in a car',
    'Movies about siblings on a quest',
    'Movies set after the world has changed',
    'Movies with a famous pop song on the soundtrack',
    'Movies about a team assembled for one mission',
    'Movies set in a theme park or carnival',
    'Movies about a second chance',
    'Movies with a masked or secret hero',
    'Movies set in a snowed-in place',
    'Movies about going viral or getting famous overnight',
    'Movies with a talking sidekick who steals the show',
    'Movies set at sea in modern times',
    'Movies about a family trying to start over',
    'Movies with a big tournament or final match',
    'Movies set in a school for unusual students',
    'Movies about time getting tangled',
    'Movies with a heist planned by amateurs',
    'Movies about friends who have grown apart',
  ];
  var RETURNS_MOVIES = [
    { id: "r001", title: 'Paddington 2', genre: "heart" },
    { id: "r002", title: 'Wonka', genre: "heart" },
    { id: "r003", title: 'Jungle Cruise', genre: "world" },
    { id: "r004", title: 'Sonic the Hedgehog', genre: "heart" },
    { id: "r005", title: 'The Christmas Chronicles', genre: "heart" },
    { id: "r006", title: 'Dolittle', genre: "heart" },
    { id: "r007", title: 'Cruella', genre: "remakes" },
    { id: "r008", title: 'The Little Mermaid (2023)', genre: "remakes" },
    { id: "r009", title: 'Ghostbusters: Afterlife', genre: "world" },
    { id: "r010", title: 'A Beautiful Day in the Neighborhood', genre: "heart" },
    { id: "r011", title: 'Encanto', genre: "heart" },
    { id: "r012", title: 'Turning Red', genre: "heart" },
    { id: "r013", title: 'Luca', genre: "heart" },
    { id: "r014", title: 'Soul', genre: "heart" },
    { id: "r015", title: 'Spider-Man: Across the Spider-Verse', genre: "world" },
    { id: "r016", title: 'The Super Mario Bros. Movie', genre: "heart" },
    { id: "r017", title: 'Elemental', genre: "heart" },
    { id: "r018", title: 'Raya and the Last Dragon', genre: "world" },
    { id: "r019", title: 'The Bad Guys', genre: "heart" },
    { id: "r020", title: 'Teenage Mutant Ninja Turtles: Mutant Mayhem', genre: "world" },
    { id: "r021", title: 'Talk to Me', genre: "notkids" },
    { id: "r022", title: 'Barbarian', genre: "notkids" },
    { id: "r023", title: 'X', genre: "notkids" },
    { id: "r024", title: 'Smile', genre: "notkids" },
    { id: "r025", title: 'The Invisible Man (2020)', genre: "remakes" },
    { id: "r026", title: 'Us', genre: "world" },
    { id: "r027", title: 'A Quiet Place Part II', genre: "notkids" },
    { id: "r028", title: 'Ready or Not', genre: "notkids" },
    { id: "r029", title: 'Longlegs', genre: "notkids" },
    { id: "r030", title: 'It Chapter Two', genre: "remakes" },
    { id: "r031", title: 'Everything Everywhere All at Once', genre: "world" },
    { id: "r032", title: 'Dune: Part Two', genre: "world" },
    { id: "r033", title: 'Tenet', genre: "world" },
    { id: "r034", title: 'Avatar: The Way of Water', genre: "world" },
    { id: "r035", title: 'Guardians of the Galaxy Vol. 3', genre: "world" },
    { id: "r036", title: 'Spider-Man: No Way Home', genre: "world" },
    { id: "r037", title: 'The Creator', genre: "world" },
    { id: "r038", title: 'Doctor Strange in the Multiverse of Madness', genre: "world" },
    { id: "r039", title: 'The Marvels', genre: "world" },
    { id: "r040", title: 'Poor Things', genre: "world" },
    { id: "r041", title: 'John Wick: Chapter 4', genre: "notkids" },
    { id: "r042", title: 'The Batman', genre: "remakes" },
    { id: "r043", title: 'Bullet Train', genre: "notkids" },
    { id: "r044", title: 'No Time to Die', genre: "notkids" },
    { id: "r045", title: 'Furiosa: A Mad Max Saga', genre: "remakes" },
    { id: "r046", title: 'The Fall Guy', genre: "remakes" },
    { id: "r047", title: 'The Woman King', genre: "notkids" },
    { id: "r048", title: 'RRR', genre: "notkids" },
    { id: "r049", title: 'Extraction', genre: "notkids" },
    { id: "r050", title: 'Mission: Impossible – Dead Reckoning', genre: "notkids" },
    { id: "r051", title: 'Oppenheimer', genre: "notkids" },
    { id: "r052", title: 'Parasite', genre: "notkids" },
    { id: "r053", title: 'CODA', genre: "heart" },
    { id: "r054", title: 'Nomadland', genre: "heart" },
    { id: "r055", title: 'Past Lives', genre: "heart" },
    { id: "r056", title: 'Killers of the Flower Moon', genre: "notkids" },
    { id: "r057", title: 'The Father', genre: "heart" },
    { id: "r058", title: 'King Richard', genre: "heart" },
    { id: "r059", title: 'Anatomy of a Fall', genre: "notkids" },
    { id: "r060", title: 'The Zone of Interest', genre: "notkids" },
    { id: "r061", title: 'Barbie', genre: "world" },
    { id: "r062", title: 'Glass Onion', genre: "remakes" },
    { id: "r063", title: 'Palm Springs', genre: "world" },
    { id: "r064", title: 'Free Guy', genre: "world" },
    { id: "r065", title: 'Jojo Rabbit', genre: "heart" },
    { id: "r066", title: 'The Lost City', genre: "heart" },
    { id: "r067", title: 'Bottoms', genre: "notkids" },
    { id: "r068", title: 'The Unbearable Weight of Massive Talent', genre: "notkids" },
    { id: "r069", title: 'Anyone But You', genre: "heart" },
    { id: "r070", title: 'Hit Man', genre: "notkids" },
    { id: "r071", title: 'West Side Story (2021)', genre: "remakes" },
    { id: "r072", title: 'The Lion King (2019)', genre: "remakes" },
    { id: "r073", title: 'Beauty and the Beast (2017)', genre: "remakes" },
    { id: "r074", title: 'Aladdin (2019)', genre: "remakes" },
    { id: "r075", title: 'Ghostbusters (2016)', genre: "remakes" },
    { id: "r076", title: "Ocean's Eight", genre: "remakes" },
    { id: "r077", title: 'The Color Purple (2023)', genre: "remakes" },
    { id: "r078", title: 'Mean Girls (2024)', genre: "remakes" },
    { id: "r079", title: 'Wicked', genre: "world" },
    { id: "r080", title: 'Mulan (2020)', genre: "remakes" }
  ];

  var PACKS = [
    { id: "base", title: "Base", locked: true, categories: CATEGORIES, movies: MOVIES },
    { id: "returns", title: "Returns", locked: false, categories: RETURNS_CATEGORIES, movies: RETURNS_MOVIES }
  ];

  function modeOf(on, mode) {
    if (mode === "returns" || mode === "mega") return mode;
    if (on && (on.mode === "returns" || on.mode === "mega")) return on.mode;
    return "base";
  }

  function packOn(on, id, mode) {
    var m = modeOf(on, mode);
    if (m === "returns") return id === "returns";
    if (m === "mega") return id === "base" || id === "returns";
    if (id === "base") return true;
    return false;
  }

  function activePacks(on, mode) {
    var out = [];
    for (var i = 0; i < PACKS.length; i++) if (packOn(on, PACKS[i].id, mode)) out.push(PACKS[i]);
    return out;
  }

  function mergeList(on, key, mode) {
    var seen = {};
    var out = [];
    var packs = activePacks(on, mode);
    for (var i = 0; i < packs.length; i++) {
      var list = packs[i][key] || [];
      for (var j = 0; j < list.length; j++) {
        var item = list[j];
        var id = typeof item === "string" ? item : item.id;
        if (seen[id]) continue;
        seen[id] = true;
        out.push(item);
      }
    }
    return out;
  }

  function categoriesFor(on, mode) { return mergeList(on, "categories", mode); }
  function moviesFor(on, mode) {
    var list = mergeList(on, "movies", mode);
    var out, i;
    if (!(root.GnHouse && root.GnHouse.family && root.GnHouse.family())) return list;
    out = [];
    for (i = 0; i < list.length; i++) if (!list[i] || list[i].genre !== "notkids") out.push(list[i]);
    return out;
  }

  function genresFor(mode) {
    var list = mode === "returns" ? RETURNS_GENRES : mode === "mega" ? GENRES : BASE_GENRES;
    var out, i;
    if (!(root.GnHouse && root.GnHouse.family && root.GnHouse.family())) return list;
    out = [];
    for (i = 0; i < list.length; i++) if (list[i].id !== "notkids") out.push(list[i]);
    return out;
  }

  function ticketsNeeded(mode) { return mode === "returns" ? 2 : 1; }

  function modeLabel(mode) {
    if (mode === "returns") return "Returns  ·  2 of each of 4 genres";
    if (mode === "mega") return "Mega game  ·  1 of each of 12 genres";
    return "Base  ·  1 of each of 8 genres";
  }

  root.BB_PACK = {
    genres: GENRES,
    baseGenres: BASE_GENRES,
    returnsGenres: RETURNS_GENRES,
    packs: PACKS,
    categories: CATEGORIES,
    movies: MOVIES,
    returnsMovies: RETURNS_MOVIES,
    byId: byId,
    genreOf: genreOf,
    shuffle: shuffle,
    modeOf: modeOf,
    activePacks: activePacks,
    categoriesFor: categoriesFor,
    moviesFor: moviesFor,
    genresFor: genresFor,
    ticketsNeeded: ticketsNeeded,
    modeLabel: modeLabel
  };
})(typeof window !== "undefined" ? window : this);
