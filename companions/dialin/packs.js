/* Dial In spectrum packs. Each pair is two opposite poles.
   ids are stable. The engine shuffles and does not repeat a pair
   until the whole chosen pool has been used. */
(function (root) {
  "use strict";

  var PACKS = {
    classics: {
      name: "Party Classics",
      pairs: [
        ["Cold", "Hot"],
        ["Underrated", "Overrated"],
        ["Harmless", "Dangerous"],
        ["Bad Gift", "Great Gift"],
        ["Guilty Pleasure", "Genuine Masterpiece"],
        ["Boring", "Thrilling"],
        ["Easy", "Hard"],
        ["Quiet", "Loud"],
        ["Cheap", "Fancy"],
        ["Failure", "Triumph"],
        ["Lame", "Cool"],
        ["Ugly", "Beautiful"],
        ["Useless", "Essential"],
        ["Safe", "Risky"],
        ["Weak", "Strong"],
        ["Slow", "Fast"],
        ["Plain", "Extra"],
        ["Forgettable", "Iconic"],
        ["Amateur", "Expert"],
        ["Casual", "Formal"],
        ["Mild", "Extreme"],
        ["Tiny", "Huge"],
        ["Old", "Brand New"],
        ["Awkward", "Smooth"],
        ["Serious", "Silly"],
        ["Basic", "Elite"],
        ["Worst", "Best"],
        ["Dry", "Juicy"],
        ["Messy", "Tidy"],
        ["Shy", "Bold"]
      ]
    },
    pop: {
      name: "Pop Culture",
      pairs: [
        ["Flop", "Smash Hit"],
        ["Unknown", "Household Name"],
        ["One-Hit Wonder", "Legend"],
        ["Cringe", "Iconic"],
        ["Dated", "Timeless"],
        ["Box Office Bomb", "Blockbuster"],
        ["Sidekick", "Main Character"],
        ["Villain", "Hero"],
        ["Filler Episode", "Series Best"],
        ["Fan Fiction", "Canon"],
        ["Reboot", "The Original"],
        ["Streaming", "Theatrical"],
        ["Indie Darling", "Studio Giant"],
        ["Meme", "Masterwork"],
        ["B-List", "A-List"],
        ["Opening Act", "Headliner"],
        ["Spoiler", "Safe to Share"],
        ["Cartoon", "Prestige Drama"],
        ["Guilty Binge", "Must Watch"],
        ["Karaoke Dare", "Anthem"],
        ["Niche", "Mainstream"],
        ["Washed Up", "Still Going"],
        ["Skip the Sequel", "Better Than the First"],
        ["Deep Cut", "Radio Hit"],
        ["Background Extra", "Scene Stealer"],
        ["Overhyped", "Slept On"],
        ["Spoiler Bait", "Safe Recap"],
        ["One Season Wonder", "Long Runner"]
      ]
    },
    food: {
      name: "Food and Drink",
      pairs: [
        ["Snack", "Full Meal"],
        ["Bland", "Spicy"],
        ["Gross", "Delicious"],
        ["Gas Station", "Tasting Menu"],
        ["Breakfast", "Dessert"],
        ["Healthy", "Indulgent"],
        ["Room Temp", "Piping Hot"],
        ["Soggy", "Crispy"],
        ["Acquired Taste", "Instant Love"],
        ["Kid Food", "Grown-Up Plate"],
        ["Takeout", "Homemade"],
        ["Cheap Eat", "Splurge"],
        ["Burnt", "Just Right"],
        ["Mild", "Face Melting"],
        ["Thirst Quencher", "Nightcap"],
        ["Appetizer", "The Main"],
        ["Frozen", "Fresh"],
        ["Mystery Meat", "Signature Dish"],
        ["Diet Food", "Comfort Food"],
        ["Bitter", "Sweet"],
        ["Watery", "Rich"],
        ["Weeknight", "Special Occasion"],
        ["Food Court", "White Tablecloth"],
        ["Sip", "Gulp"],
        ["Leftovers", "Fresh Plate"],
        ["Drive Thru", "Chef Table"]
      ]
    },
    chaos: {
      name: "Chaotic Hot Takes",
      pairs: [
        ["Would Never", "Absolutely Would"],
        ["Red Flag", "Green Flag"],
        ["Illegal", "Totally Fine"],
        ["Cursed", "Blessed"],
        ["Unhinged", "Reasonable"],
        ["Dealbreaker", "Cute Quirk"],
        ["Nightmare", "Dream"],
        ["Toxic", "Wholesome"],
        ["Chaos", "Order"],
        ["Taboo", "Dinner Talk"],
        ["Regret", "No Regrets"],
        ["Social Suicide", "Power Move"],
        ["Unforgivable", "Whatever"],
        ["Conspiracy", "Obvious"],
        ["Cringe Text", "Smooth Text"],
        ["Bad Idea", "Genius"],
        ["Villain Arc", "Character Growth"],
        ["Too Much", "Not Enough"],
        ["Haunted", "Cozy"],
        ["Should Be Illegal", "Should Be Required"],
        ["Morally Wrong", "Morally Right"],
        ["Career Ending", "Career Making"],
        ["Unspeakable", "Say It Louder"],
        ["Cursed Object", "Treasure"],
        ["Group Chat Leak", "Inside Joke"],
        ["Soft Launch", "Hard Launch"]
      ]
    },
    life: {
      name: "Everyday Life",
      pairs: [
        ["Monday", "Friday"],
        ["Chore", "Hobby"],
        ["Late", "Early"],
        ["Lost", "Found"],
        ["Rude", "Polite"],
        ["Stressful", "Relaxing"],
        ["Indoor", "Outdoor"],
        ["Alone", "With People"],
        ["Broke", "Flush"],
        ["Messy", "Spotless"],
        ["Needs a Nap", "Wide Awake"],
        ["Errand", "Adventure"],
        ["Stuck", "Free"],
        ["Forget It", "Remember Forever"],
        ["Bad Day", "Best Day"],
        ["Crowded", "Empty"],
        ["Rush Hour", "Open Road"],
        ["Buried Inbox", "Inbox Zero"],
        ["Snooze", "Up and At It"],
        ["Left on Read", "Instant Reply"],
        ["Plan It", "Wing It"],
        ["Homebody", "Out All Night"],
        ["Useful", "Clutter"],
        ["Rainy", "Sunny"],
        ["Work", "Play"],
        ["Noisy Neighbor", "Dream Neighbor"],
        ["Unread Texts", "Caught Up"],
        ["Sunday Scaries", "Friday Feeling"]
      ]
    }
  };

  var ORDER = ["classics", "pop", "food", "chaos", "life"];

  function rows(id) {
    var pack = PACKS[id];
    if (!pack) return [];
    var out = [], i, p;
    for (i = 0; i < pack.pairs.length; i++) {
      p = pack.pairs[i];
      out.push({ id: id + "-" + (i + 1), cat: id, L: p[0], R: p[1] });
    }
    return out;
  }

  function all() {
    var out = [], i;
    for (i = 0; i < ORDER.length; i++) out = out.concat(rows(ORDER[i]));
    return out;
  }

  root.DialInPacks = {
    PACKS: PACKS,
    ORDER: ORDER,
    rows: rows,
    all: all,
    count: function () { return all().length; }
  };
})(typeof window !== "undefined" ? window : global);
