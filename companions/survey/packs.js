/* Survey Showdown: survey question packs. ES5 (the TV loads this too).
   Original Family Feud-style prompts. Each answer has a display label,
   survey points, and accepted synonyms / stems / short forms. */
(function (root) {
  "use strict";

  function A(t, p, s) { return { t: t, p: p, s: s }; }
  function Q(id, q, a) { return { id: id, q: q, a: a }; }

  var classic = [
    Q("cl01", "Name something people forget to pack on a trip", [
      A("Toothbrush", 32, ["toothbrush", "tooth brush", "brush", "toothpaste", "dental"]),
      A("Phone charger", 24, ["charger", "phone charger", "cable", "cord"]),
      A("Socks", 16, ["socks", "sock", "underwear", "undies"]),
      A("Passport", 12, ["passport", "id", "license", "visa"]),
      A("Medications", 8, ["meds", "medicine", "pills", "medication"]),
      A("Snacks", 6, ["snacks", "snack", "food"])
    ]),
    Q("cl02", "Name a reason someone is late to work", [
      A("Traffic", 38, ["traffic", "jam", "highway"]),
      A("Overslept", 24, ["overslept", "slept in", "alarm", "late sleep"]),
      A("Car trouble", 14, ["car trouble", "flat tire", "dead battery", "car"]),
      A("Kids", 10, ["kids", "children", "school drop"]),
      A("Weather", 8, ["weather", "snow", "rain", "storm"]),
      A("Forgot something", 5, ["forgot", "went back"])
    ]),
    Q("cl03", "Name something you do when you cannot sleep", [
      A("Scroll phone", 30, ["phone", "scroll", "tiktok", "social media"]),
      A("Watch TV", 22, ["tv", "television", "netflix", "show"]),
      A("Read", 16, ["read", "book", "kindle"]),
      A("Count sheep", 12, ["sheep", "count sheep"]),
      A("Snack", 10, ["snack", "eat", "food"]),
      A("Toss and turn", 8, ["toss", "turn", "stare"])
    ]),
    Q("cl04", "Name a job that gets messy", [
      A("Chef", 28, ["chef", "cook", "kitchen"]),
      A("Mechanic", 22, ["mechanic", "auto", "garage"]),
      A("Farmer", 16, ["farmer", "farm"]),
      A("Painter", 12, ["painter", "paint"]),
      A("Plumber", 10, ["plumber", "plumbing"]),
      A("Butcher", 8, ["butcher", "meat"])
    ]),
    Q("cl05", "Name something people shout at a sports game", [
      A("Defense", 26, ["defense", "defence", "d"]),
      A("Go team", 20, ["go", "lets go", "come on"]),
      A("Ref you stink", 16, ["ref", "referee", "blind"]),
      A("Charge", 14, ["charge"]),
      A("MVP", 12, ["mvp"]),
      A("We want a goal", 8, ["goal", "touchdown", "homer"])
    ]),
    Q("cl06", "Name a place people hate waiting in line", [
      A("DMV", 34, ["dmv", "license", "motor vehicle"]),
      A("Airport", 22, ["airport", "security", "tsa"]),
      A("Grocery store", 16, ["grocery", "checkout", "store"]),
      A("Theme park", 12, ["theme park", "disney", "rides"]),
      A("Post office", 8, ["post office", "mail"]),
      A("Bank", 6, ["bank"])
    ]),
    Q("cl07", "Name something you find under a couch cushion", [
      A("Coins", 36, ["coins", "change", "quarters", "money"]),
      A("Remote", 22, ["remote", "clicker"]),
      A("Crumbs", 16, ["crumbs", "chips", "food"]),
      A("Toys", 10, ["toys", "lego"]),
      A("Hair ties", 8, ["hair tie", "scrunchie"]),
      A("Lost socks", 6, ["socks", "sock"])
    ]),
    Q("cl08", "Name a gift people pretend to like", [
      A("Ugly sweater", 28, ["sweater", "ugly sweater", "jumper"]),
      A("Fruitcake", 22, ["fruitcake", "fruit cake"]),
      A("Socks", 16, ["socks", "sock"]),
      A("Gift card", 12, ["gift card", "card"]),
      A("Cologne", 10, ["cologne", "perfume"]),
      A("Tie", 8, ["tie", "necktie"])
    ]),
    Q("cl09", "Name something people do in an elevator", [
      A("Stare at numbers", 30, ["numbers", "stare", "floor"]),
      A("Check phone", 24, ["phone", "text", "scroll"]),
      A("Awkward silence", 16, ["silence", "quiet", "awkward"]),
      A("Small talk", 12, ["small talk", "chat", "weather"]),
      A("Fix hair", 10, ["hair", "mirror"]),
      A("Hold breath", 6, ["breath", "fart"])
    ]),
    Q("cl10", "Name a movie snack", [
      A("Popcorn", 48, ["popcorn", "pop corn"]),
      A("Candy", 18, ["candy", "chocolate", "sweets"]),
      A("Soda", 12, ["soda", "pop", "drink", "coke"]),
      A("Nachos", 10, ["nachos", "chips"]),
      A("Hot dog", 6, ["hot dog", "hotdog"]),
      A("Ice cream", 5, ["ice cream", "icecream"])
    ]),
    Q("cl11", "Name something you lose at the beach", [
      A("Sunglasses", 28, ["sunglasses", "sunnies", "glasses"]),
      A("Flip flops", 22, ["flip flops", "sandals", "flops"]),
      A("Keys", 16, ["keys", "key"]),
      A("Towel", 12, ["towel"]),
      A("Phone", 10, ["phone"]),
      A("Kids", 8, ["kids", "child"])
    ]),
    Q("cl12", "Name a reason to call in sick", [
      A("Flu", 30, ["flu", "sick", "fever"]),
      A("Stomach bug", 20, ["stomach", "tummy", "nausea"]),
      A("Mental health day", 16, ["mental", "stress", "burnout"]),
      A("Migraine", 12, ["migraine", "headache"]),
      A("Food poisoning", 10, ["poisoning", "bad food"]),
      A("Allergies", 8, ["allergies", "allergy"])
    ]),
    Q("cl13", "Name something people collect", [
      A("Stamps", 24, ["stamps", "stamp"]),
      A("Coins", 20, ["coins", "coin"]),
      A("Cards", 16, ["cards", "pokemon", "baseball cards"]),
      A("Shoes", 14, ["shoes", "sneakers"]),
      A("Figurines", 12, ["figurines", "figures", "funko"]),
      A("Comics", 10, ["comics", "comic"])
    ]),
    Q("cl14", "Name a sound that wakes you up", [
      A("Alarm", 40, ["alarm", "clock", "alarm clock"]),
      A("Kids", 18, ["kids", "baby", "children"]),
      A("Dog barking", 14, ["dog", "bark", "barking"]),
      A("Traffic", 10, ["traffic", "cars", "horn"]),
      A("Phone", 8, ["phone", "text", "notification"]),
      A("Thunder", 6, ["thunder", "storm"])
    ]),
    Q("cl15", "Name something in a junk drawer", [
      A("Batteries", 26, ["batteries", "battery"]),
      A("Tape", 18, ["tape", "duct tape"]),
      A("Rubber bands", 14, ["rubber bands", "bands"]),
      A("Takeout menus", 12, ["menus", "menu", "takeout"]),
      A("Keys", 10, ["keys", "key"]),
      A("Old cables", 8, ["cables", "cords", "chargers"]),
      A("Pens", 6, ["pens", "pen"])
    ]),
    Q("cl16", "Name a holiday people overspend on", [
      A("Christmas", 42, ["christmas", "xmas"]),
      A("Valentine's Day", 18, ["valentine", "valentines"]),
      A("Halloween", 12, ["halloween"]),
      A("Easter", 10, ["easter"]),
      A("Birthday", 8, ["birthday"]),
      A("New Year", 6, ["new year", "nye"])
    ]),
    Q("cl17", "Name something you do in a waiting room", [
      A("Phone", 36, ["phone", "scroll", "text"]),
      A("Magazines", 18, ["magazine", "magazines", "read"]),
      A("People watch", 14, ["people watch", "stare"]),
      A("Fidget", 12, ["fidget", "tap"]),
      A("Talk", 10, ["talk", "chat"]),
      A("Nap", 6, ["nap", "sleep"])
    ]),
    Q("cl18", "Name a chore nobody wants", [
      A("Dishes", 28, ["dishes", "dishwasher"]),
      A("Laundry", 22, ["laundry", "clothes"]),
      A("Bathroom", 16, ["bathroom", "toilet", "scrub"]),
      A("Trash", 12, ["trash", "garbage"]),
      A("Vacuum", 10, ["vacuum", "hoover"]),
      A("Yard work", 8, ["yard", "mow", "lawn"])
    ]),
    Q("cl19", "Name something people buy at a gas station", [
      A("Gas", 40, ["gas", "fuel", "petrol"]),
      A("Snacks", 20, ["snacks", "chips", "candy"]),
      A("Coffee", 14, ["coffee"]),
      A("Lottery ticket", 10, ["lottery", "lotto", "scratch"]),
      A("Soda", 8, ["soda", "drink"]),
      A("Cigarettes", 5, ["cigarettes", "smokes"])
    ]),
    Q("cl20", "Name a famous board game", [
      A("Monopoly", 32, ["monopoly"]),
      A("Scrabble", 18, ["scrabble"]),
      A("Chess", 14, ["chess"]),
      A("Clue", 12, ["clue", "cluedo"]),
      A("Sorry", 10, ["sorry"]),
      A("Risk", 8, ["risk"]),
      A("Candy Land", 5, ["candy land", "candyland"])
    ]),
    Q("cl21", "Name something you take to a picnic", [
      A("Blanket", 26, ["blanket", "sheet"]),
      A("Sandwiches", 20, ["sandwich", "sandwiches"]),
      A("Drinks", 16, ["drinks", "soda", "water"]),
      A("Chips", 12, ["chips", "crisps"]),
      A("Fruit", 10, ["fruit", "watermelon"]),
      A("Bug spray", 8, ["bug spray", "spray", "repellent"]),
      A("Frisbee", 6, ["frisbee"])
    ]),
    Q("cl22", "Name a reason a dog barks", [
      A("Stranger", 28, ["stranger", "visitor", "someone"]),
      A("Doorbell", 22, ["doorbell", "bell", "knock"]),
      A("Squirrel", 16, ["squirrel", "animal"]),
      A("Hungry", 12, ["hungry", "food"]),
      A("Lonely", 10, ["lonely", "alone"]),
      A("Mailman", 8, ["mailman", "mail", "delivery"])
    ])
  ];

  var everyday = [
    Q("ev01", "Name something people do first thing in the morning", [
      A("Check phone", 34, ["phone", "scroll", "check phone"]),
      A("Coffee", 22, ["coffee", "caffeine"]),
      A("Shower", 16, ["shower", "bath"]),
      A("Brush teeth", 12, ["brush", "teeth", "toothbrush"]),
      A("Hit snooze", 8, ["snooze", "alarm"]),
      A("Breakfast", 6, ["breakfast", "eat"])
    ]),
    Q("ev02", "Name a thing people always lose", [
      A("Keys", 36, ["keys", "key"]),
      A("Phone", 22, ["phone", "cell"]),
      A("Remote", 16, ["remote", "clicker"]),
      A("Wallet", 10, ["wallet", "purse"]),
      A("Glasses", 8, ["glasses", "sunglasses"]),
      A("Socks", 6, ["socks", "sock"])
    ]),
    Q("ev03", "Name something you keep in a car", [
      A("Phone charger", 24, ["charger", "cable"]),
      A("Sunglasses", 18, ["sunglasses", "glasses"]),
      A("Napkins", 14, ["napkins", "tissues"]),
      A("Water bottle", 12, ["water", "bottle"]),
      A("Snacks", 10, ["snacks", "food"]),
      A("Umbrella", 8, ["umbrella"]),
      A("Registration", 6, ["registration", "insurance"])
    ]),
    Q("ev04", "Name a smell that means dinner is ready", [
      A("Garlic", 26, ["garlic"]),
      A("Bacon", 22, ["bacon"]),
      A("Pizza", 16, ["pizza"]),
      A("Onions", 12, ["onions", "onion"]),
      A("Fresh bread", 10, ["bread", "baking"]),
      A("Grill smoke", 8, ["grill", "bbq", "smoke"])
    ]),
    Q("ev05", "Name something people do when the Wi-Fi drops", [
      A("Restart router", 30, ["router", "restart", "reboot"]),
      A("Yell", 18, ["yell", "scream", "curse"]),
      A("Use data", 16, ["data", "hotspot", "cellular"]),
      A("Check cables", 12, ["cables", "modem"]),
      A("Call provider", 10, ["call", "provider", "isp"]),
      A("Go outside", 8, ["outside", "leave"])
    ]),
    Q("ev06", "Name a store people wander without a list", [
      A("Target", 28, ["target"]),
      A("Costco", 22, ["costco"]),
      A("Walmart", 16, ["walmart"]),
      A("IKEA", 12, ["ikea"]),
      A("Bookstore", 10, ["bookstore", "books"]),
      A("Home Depot", 8, ["home depot", "hardware"])
    ]),
    Q("ev07", "Name something you do when a song you love comes on", [
      A("Turn it up", 32, ["turn up", "volume", "louder"]),
      A("Sing along", 24, ["sing", "sing along"]),
      A("Dance", 16, ["dance", "groove"]),
      A("Shazam it", 10, ["shazam", "name that song"]),
      A("Drum the wheel", 8, ["drum", "wheel", "tap"]),
      A("Text a friend", 6, ["text", "share"])
    ]),
    Q("ev08", "Name a reason people check their phone at dinner", [
      A("Notification", 30, ["notification", "ping", "alert"]),
      A("Habit", 22, ["habit", "bored"]),
      A("Work", 16, ["work", "email", "boss"]),
      A("News", 12, ["news"]),
      A("Recipe", 8, ["recipe", "google"]),
      A("Photo of food", 6, ["photo", "picture"])
    ]),
    Q("ev09", "Name something people forget on the roof of a car", [
      A("Coffee cup", 28, ["coffee", "cup", "mug"]),
      A("Phone", 22, ["phone"]),
      A("Keys", 16, ["keys"]),
      A("Pizza", 12, ["pizza"]),
      A("Purse", 10, ["purse", "bag"]),
      A("Sunglasses", 8, ["sunglasses"])
    ]),
    Q("ev10", "Name a thing that beeps in a house", [
      A("Microwave", 26, ["microwave"]),
      A("Smoke alarm", 22, ["smoke alarm", "alarm", "detector"]),
      A("Washer", 16, ["washer", "dryer", "laundry"]),
      A("Oven", 12, ["oven", "timer"]),
      A("Phone", 10, ["phone"]),
      A("Truck backing up", 8, ["truck", "backup"])
    ]),
    Q("ev11", "Name something people hide when company comes", [
      A("Laundry", 28, ["laundry", "clothes"]),
      A("Dishes", 22, ["dishes"]),
      A("Trash", 14, ["trash", "garbage"]),
      A("Toys", 12, ["toys"]),
      A("Pet mess", 10, ["pet", "litter", "hair"]),
      A("Takeout boxes", 8, ["takeout", "boxes"])
    ]),
    Q("ev12", "Name a reason to leave a party early", [
      A("Tired", 30, ["tired", "sleepy"]),
      A("Babysitter", 18, ["babysitter", "sitter", "kids"]),
      A("Work tomorrow", 16, ["work", "early"]),
      A("Awkward vibe", 12, ["awkward", "bored"]),
      A("Headache", 10, ["headache", "sick"]),
      A("Long drive", 8, ["drive", "commute"])
    ]),
    Q("ev13", "Name something you do while on hold", [
      A("Put on speaker", 28, ["speaker", "speakerphone"]),
      A("Do chores", 20, ["chores", "clean"]),
      A("Scroll phone", 16, ["phone", "scroll"]),
      A("Pace", 12, ["pace", "walk"]),
      A("Mute and yell", 10, ["mute", "yell"]),
      A("Hang up", 8, ["hang up", "give up"])
    ]),
    Q("ev14", "Name a thing people photograph on vacation", [
      A("Landmarks", 26, ["landmark", "monument"]),
      A("Food", 20, ["food", "meal"]),
      A("Sunset", 16, ["sunset", "sunrise"]),
      A("Selfie", 14, ["selfie", "selfies"]),
      A("Beach", 10, ["beach", "ocean"]),
      A("Hotel room", 8, ["hotel", "room"])
    ]),
    Q("ev15", "Name something people do in a grocery aisle too long", [
      A("Compare prices", 26, ["prices", "compare", "sale"]),
      A("Read labels", 20, ["labels", "ingredients"]),
      A("Text someone", 16, ["text", "call"]),
      A("Sample snacks", 12, ["sample", "taste"]),
      A("Block the aisle", 10, ["block", "cart"]),
      A("Forget why they came", 8, ["forget", "blank"])
    ]),
    Q("ev16", "Name a household item that always runs out", [
      A("Toilet paper", 32, ["toilet paper", "tp", "tissue"]),
      A("Milk", 20, ["milk"]),
      A("Coffee", 14, ["coffee"]),
      A("Trash bags", 12, ["trash bags", "bags"]),
      A("Batteries", 10, ["batteries", "battery"]),
      A("Eggs", 8, ["eggs", "egg"])
    ]),
    Q("ev17", "Name something people say when they drop food", [
      A("Five second rule", 34, ["five second", "5 second", "five seconds"]),
      A("Oops", 18, ["oops", "whoops"]),
      A("Still good", 14, ["still good", "fine"]),
      A("Darn", 12, ["darn", "dang"]),
      A("The dog can have it", 10, ["dog"]),
      A("I meant to do that", 6, ["meant to"])
    ]),
    Q("ev18", "Name a place people take a first date", [
      A("Dinner", 32, ["dinner", "restaurant"]),
      A("Movies", 22, ["movies", "movie", "cinema"]),
      A("Coffee", 16, ["coffee", "cafe"]),
      A("Walk", 12, ["walk", "park"]),
      A("Mini golf", 8, ["mini golf", "golf"]),
      A("Drinks", 6, ["drinks", "bar"])
    ]),
    Q("ev19", "Name something you hear at a family reunion", [
      A("You got so big", 28, ["so big", "grown"]),
      A("Who is that", 18, ["who is that", "who"]),
      A("Remember when", 16, ["remember"]),
      A("Have more food", 14, ["more food", "eat"]),
      A("Family gossip", 10, ["gossip"]),
      A("Take a picture", 8, ["picture", "photo"])
    ]),
    Q("ev20", "Name a thing people do when a commercial comes on", [
      A("Change channel", 28, ["channel", "change", "flip"]),
      A("Phone", 22, ["phone", "scroll"]),
      A("Bathroom", 16, ["bathroom", "restroom"]),
      A("Snack run", 12, ["snack", "kitchen"]),
      A("Mute", 10, ["mute"]),
      A("Talk", 6, ["talk", "chat"])
    ]),
    Q("ev21", "Name something people keep meaning to fix", [
      A("Leaky faucet", 24, ["faucet", "leak", "drip"]),
      A("Squeaky door", 18, ["door", "squeak"]),
      A("Phone screen", 16, ["screen", "cracked"]),
      A("Fence", 12, ["fence"]),
      A("Car noise", 10, ["car", "noise"]),
      A("Wobbly chair", 8, ["chair", "wobbly"]),
      A("Paint", 6, ["paint", "wall"])
    ]),
    Q("ev22", "Name a reason the group chat blows up", [
      A("Meme", 26, ["meme", "gif"]),
      A("Plans", 20, ["plans", "weekend"]),
      A("Gossip", 16, ["gossip", "drama"]),
      A("Wrong chat", 12, ["wrong chat", "oops"]),
      A("Baby photos", 10, ["baby", "photos"]),
      A("Sports", 8, ["sports", "game"])
    ])
  ];

  var food = [
    Q("fd01", "Name a pizza topping people fight about", [
      A("Pineapple", 40, ["pineapple", "hawaiian"]),
      A("Anchovies", 22, ["anchovies", "anchovy"]),
      A("Mushrooms", 12, ["mushrooms", "mushroom"]),
      A("Olives", 10, ["olives", "olive"]),
      A("Peppers", 8, ["peppers", "pepper"]),
      A("Extra cheese", 6, ["cheese"])
    ]),
    Q("fd02", "Name a food people eat in the car", [
      A("Fries", 28, ["fries", "french fries"]),
      A("Burger", 20, ["burger", "hamburger"]),
      A("Tacos", 16, ["tacos", "taco"]),
      A("Donut", 12, ["donut", "doughnut"]),
      A("Coffee", 10, ["coffee"]),
      A("Chips", 8, ["chips"]),
      A("Apple", 4, ["apple", "fruit"])
    ]),
    Q("fd03", "Name a breakfast food kids actually eat", [
      A("Cereal", 30, ["cereal"]),
      A("Pancakes", 22, ["pancakes", "pancake", "waffles"]),
      A("Toast", 14, ["toast"]),
      A("Eggs", 12, ["eggs", "egg"]),
      A("Yogurt", 10, ["yogurt"]),
      A("Fruit", 8, ["fruit", "banana"])
    ]),
    Q("fd04", "Name something people put on a hot dog", [
      A("Ketchup", 28, ["ketchup", "catsup"]),
      A("Mustard", 24, ["mustard"]),
      A("Relish", 14, ["relish"]),
      A("Onions", 12, ["onions", "onion"]),
      A("Chili", 10, ["chili"]),
      A("Cheese", 6, ["cheese"]),
      A("Sauerkraut", 4, ["sauerkraut", "kraut"])
    ]),
    Q("fd05", "Name a midnight snack", [
      A("Cereal", 24, ["cereal"]),
      A("Ice cream", 20, ["ice cream", "icecream"]),
      A("Chips", 16, ["chips"]),
      A("Leftovers", 14, ["leftovers", "leftover"]),
      A("Cookies", 12, ["cookies", "cookie"]),
      A("Cheese", 8, ["cheese"]),
      A("Toast", 4, ["toast"])
    ]),
    Q("fd06", "Name a food that is better leftover", [
      A("Pizza", 32, ["pizza"]),
      A("Chinese takeout", 20, ["chinese", "takeout", "lo mein"]),
      A("Chili", 14, ["chili"]),
      A("Fried rice", 12, ["fried rice", "rice"]),
      A("Pasta", 10, ["pasta", "spaghetti"]),
      A("Soup", 8, ["soup"])
    ]),
    Q("fd07", "Name a condiment people put on everything", [
      A("Ketchup", 30, ["ketchup"]),
      A("Hot sauce", 22, ["hot sauce", "sriracha", "tabasco"]),
      A("Ranch", 16, ["ranch"]),
      A("Mayo", 12, ["mayo", "mayonnaise"]),
      A("Soy sauce", 8, ["soy", "soy sauce"]),
      A("Butter", 6, ["butter"])
    ]),
    Q("fd08", "Name a fruit people pack for lunch", [
      A("Apple", 30, ["apple"]),
      A("Banana", 24, ["banana"]),
      A("Grapes", 16, ["grapes", "grape"]),
      A("Orange", 12, ["orange", "clementine"]),
      A("Berries", 8, ["berries", "strawberry"]),
      A("Pear", 6, ["pear"])
    ]),
    Q("fd09", "Name something people order at a diner", [
      A("Burger", 26, ["burger"]),
      A("Pancakes", 20, ["pancakes", "pancake"]),
      A("Eggs", 16, ["eggs"]),
      A("Fries", 12, ["fries"]),
      A("Milkshake", 10, ["milkshake", "shake"]),
      A("Coffee", 8, ["coffee"]),
      A("Pie", 6, ["pie"])
    ]),
    Q("fd10", "Name a food that stains clothes", [
      A("Ketchup", 26, ["ketchup"]),
      A("Spaghetti sauce", 20, ["sauce", "marinara", "spaghetti"]),
      A("Berries", 14, ["berries", "blueberry"]),
      A("Mustard", 12, ["mustard"]),
      A("Wine", 10, ["wine"]),
      A("Chocolate", 8, ["chocolate"]),
      A("Curry", 6, ["curry"])
    ]),
    Q("fd11", "Name a drink people order at a coffee shop", [
      A("Latte", 28, ["latte"]),
      A("Black coffee", 20, ["coffee", "black coffee", "americano"]),
      A("Cappuccino", 14, ["cappuccino", "cap"]),
      A("Iced coffee", 12, ["iced", "cold brew"]),
      A("Tea", 10, ["tea", "chai"]),
      A("Hot chocolate", 8, ["hot chocolate", "cocoa"]),
      A("Mocha", 6, ["mocha"])
    ]),
    Q("fd12", "Name something people grill in summer", [
      A("Burgers", 32, ["burgers", "burger", "hamburgers"]),
      A("Hot dogs", 22, ["hot dogs", "hotdogs", "dogs"]),
      A("Steak", 14, ["steak"]),
      A("Chicken", 12, ["chicken"]),
      A("Corn", 8, ["corn"]),
      A("Veggies", 6, ["veggies", "vegetables", "kabobs"])
    ]),
    Q("fd13", "Name a candy people grab at the movies", [
      A("Chocolate", 26, ["chocolate", "hershey"]),
      A("Gummies", 18, ["gummies", "gummy", "bears"]),
      A("Sour candy", 14, ["sour", "sour patch"]),
      A("Mints", 12, ["mints", "mint"]),
      A("Caramel", 10, ["caramel"]),
      A("Licorice", 8, ["licorice"]),
      A("Nuts", 6, ["nuts", "peanuts"])
    ]),
    Q("fd14", "Name a food people eat with their hands", [
      A("Pizza", 26, ["pizza"]),
      A("Burger", 20, ["burger"]),
      A("Tacos", 16, ["tacos", "taco"]),
      A("Fries", 12, ["fries"]),
      A("Sandwich", 10, ["sandwich"]),
      A("Wings", 8, ["wings", "chicken wings"]),
      A("Apple", 4, ["apple"])
    ]),
    Q("fd15", "Name something people put in a smoothie", [
      A("Banana", 28, ["banana"]),
      A("Berries", 22, ["berries", "strawberry", "blueberry"]),
      A("Spinach", 14, ["spinach", "greens", "kale"]),
      A("Yogurt", 12, ["yogurt"]),
      A("Protein powder", 10, ["protein", "powder"]),
      A("Peanut butter", 8, ["peanut butter", "pb"]),
      A("Milk", 4, ["milk", "almond milk"])
    ]),
    Q("fd16", "Name a soup people want when they are sick", [
      A("Chicken noodle", 42, ["chicken noodle", "chicken soup", "noodle"]),
      A("Tomato", 18, ["tomato"]),
      A("Miso", 10, ["miso"]),
      A("Pho", 8, ["pho"]),
      A("Vegetable", 8, ["vegetable", "veggie"]),
      A("Broth", 6, ["broth", "bone broth"])
    ]),
    Q("fd17", "Name a food that is messy to eat", [
      A("Ribs", 24, ["ribs", "rib"]),
      A("Tacos", 18, ["tacos", "taco"]),
      A("Wings", 16, ["wings"]),
      A("Ice cream cone", 12, ["cone", "ice cream"]),
      A("Spaghetti", 10, ["spaghetti", "pasta"]),
      A("Burger", 8, ["burger"]),
      A("Pomegranate", 6, ["pomegranate"])
    ]),
    Q("fd18", "Name something people bake for a bake sale", [
      A("Brownies", 26, ["brownies", "brownie"]),
      A("Cookies", 24, ["cookies", "cookie"]),
      A("Cupcakes", 18, ["cupcakes", "cupcake"]),
      A("Rice Krispie treats", 10, ["rice krispie", "krispie"]),
      A("Banana bread", 8, ["banana bread"]),
      A("Pie", 6, ["pie"]),
      A("Muffins", 4, ["muffins", "muffin"])
    ]),
    Q("fd19", "Name a topping for ice cream", [
      A("Sprinkles", 26, ["sprinkles", "jimmies"]),
      A("Hot fudge", 20, ["fudge", "hot fudge", "chocolate"]),
      A("Whipped cream", 16, ["whipped cream", "whip"]),
      A("Cherry", 12, ["cherry"]),
      A("Nuts", 10, ["nuts", "peanuts"]),
      A("Caramel", 8, ["caramel"]),
      A("Cookie bits", 4, ["cookie", "oreo"])
    ]),
    Q("fd20", "Name a food people fight over the last piece of", [
      A("Pizza", 30, ["pizza"]),
      A("Cake", 18, ["cake"]),
      A("Garlic bread", 14, ["garlic bread", "bread"]),
      A("Fries", 12, ["fries"]),
      A("Pie", 10, ["pie"]),
      A("Wings", 8, ["wings"]),
      A("Cookie", 4, ["cookie"])
    ])
  ];

  var family = [
    Q("fm01", "Name something kids hide from their parents", [
      A("Report card", 28, ["report card", "grades"]),
      A("Candy", 20, ["candy", "sweets"]),
      A("Broken toy", 14, ["broken", "toy"]),
      A("Phone", 12, ["phone"]),
      A("Messy room", 10, ["room", "mess"]),
      A("Vegetables", 8, ["vegetables", "veggies", "broccoli"]),
      A("Diary", 6, ["diary", "journal"])
    ]),
    Q("fm02", "Name a thing parents say on a road trip", [
      A("Are we there yet", 32, ["there yet", "are we there"]),
      A("Do not make me turn around", 20, ["turn around", "turn this car"]),
      A("Stop fighting", 16, ["stop fighting", "quit it"]),
      A("Bathroom break", 12, ["bathroom", "potty"]),
      A("Look out the window", 8, ["window"]),
      A("Who wants a snack", 6, ["snack"])
    ]),
    Q("fm03", "Name something families argue about at dinner", [
      A("Phones", 26, ["phones", "phone"]),
      A("Vegetables", 20, ["vegetables", "veggies", "broccoli"]),
      A("Chores", 16, ["chores"]),
      A("Bedtime", 12, ["bedtime", "bed"]),
      A("Politics", 10, ["politics"]),
      A("Who does dishes", 8, ["dishes"]),
      A("Seconds", 4, ["seconds", "more food"])
    ]),
    Q("fm04", "Name a game families play on game night", [
      A("Cards", 22, ["cards", "uno"]),
      A("Charades", 18, ["charades"]),
      A("Trivia", 16, ["trivia"]),
      A("Board game", 14, ["board game", "monopoly"]),
      A("Pictionary", 10, ["pictionary", "drawing"]),
      A("Video games", 8, ["video games", "nintendo"]),
      A("Hide and seek", 6, ["hide and seek"])
    ]),
    Q("fm05", "Name something a toddler puts in their mouth", [
      A("Toys", 26, ["toys", "toy"]),
      A("Crayons", 18, ["crayons", "crayon"]),
      A("Remote", 14, ["remote"]),
      A("Dirt", 12, ["dirt", "mud"]),
      A("Keys", 10, ["keys"]),
      A("Shoes", 8, ["shoes", "shoe"]),
      A("Pet food", 6, ["pet food", "kibble"])
    ]),
    Q("fm06", "Name a reason kids wake parents at night", [
      A("Bad dream", 28, ["dream", "nightmare", "bad dream"]),
      A("Thirsty", 18, ["thirsty", "water"]),
      A("Sick", 16, ["sick", "throw up"]),
      A("Scared", 12, ["scared", "afraid"]),
      A("Hungry", 10, ["hungry"]),
      A("Bathroom", 8, ["bathroom", "potty"]),
      A("Monster", 4, ["monster"])
    ]),
    Q("fm07", "Name something grandparents always have", [
      A("Candy", 30, ["candy", "sweets"]),
      A("Cookies", 18, ["cookies", "cookie"]),
      A("Old photos", 14, ["photos", "pictures"]),
      A("Hard candy dish", 12, ["dish", "mints"]),
      A("Advice", 10, ["advice"]),
      A("Blankets", 8, ["blankets", "afghan"]),
      A("Cash", 4, ["cash", "money"])
    ]),
    Q("fm08", "Name a school supply kids lose", [
      A("Pencil", 28, ["pencil", "pencils"]),
      A("Eraser", 18, ["eraser"]),
      A("Lunchbox", 14, ["lunchbox", "lunch"]),
      A("Homework", 12, ["homework"]),
      A("Jacket", 10, ["jacket", "coat"]),
      A("Water bottle", 8, ["water bottle", "bottle"]),
      A("Glue stick", 6, ["glue"])
    ]),
    Q("fm09", "Name something families do on a rainy day", [
      A("Movies", 26, ["movies", "movie", "tv"]),
      A("Board games", 20, ["board games", "games"]),
      A("Bake", 14, ["bake", "cookies"]),
      A("Puzzles", 12, ["puzzle", "puzzles"]),
      A("Nap", 10, ["nap", "sleep"]),
      A("Clean", 8, ["clean"]),
      A("Read", 6, ["read", "books"])
    ]),
    Q("fm10", "Name a pet trick people try to teach", [
      A("Sit", 36, ["sit"]),
      A("Shake", 18, ["shake", "paw"]),
      A("Fetch", 16, ["fetch"]),
      A("Roll over", 12, ["roll over", "roll"]),
      A("Stay", 8, ["stay"]),
      A("Speak", 6, ["speak", "bark"])
    ]),
    Q("fm11", "Name something kids collect", [
      A("Stickers", 24, ["stickers", "sticker"]),
      A("Cards", 20, ["cards", "pokemon"]),
      A("Rocks", 14, ["rocks", "rock"]),
      A("Toys", 12, ["toys"]),
      A("Shells", 10, ["shells", "shell"]),
      A("Stuffed animals", 8, ["stuffed", "plush"]),
      A("Coins", 6, ["coins"])
    ]),
    Q("fm12", "Name a place families go on Saturday", [
      A("Park", 24, ["park"]),
      A("Grocery store", 18, ["grocery", "store"]),
      A("Sports game", 16, ["sports", "soccer", "game"]),
      A("Mall", 12, ["mall"]),
      A("Movies", 10, ["movies"]),
      A("Grandparents", 8, ["grandparents", "grandma"]),
      A("Library", 6, ["library"])
    ]),
    Q("fm13", "Name something siblings fight over", [
      A("Remote", 26, ["remote", "tv"]),
      A("Front seat", 20, ["front seat", "shotgun"]),
      A("Toys", 14, ["toys"]),
      A("Bathroom", 12, ["bathroom"]),
      A("Snacks", 10, ["snacks"]),
      A("Charger", 8, ["charger"]),
      A("Who started it", 6, ["started it"])
    ]),
    Q("fm14", "Name a holiday tradition", [
      A("Tree", 24, ["tree", "christmas tree"]),
      A("Big dinner", 20, ["dinner", "feast"]),
      A("Presents", 16, ["presents", "gifts"]),
      A("Matching pajamas", 12, ["pajamas", "pjs"]),
      A("Photos", 10, ["photos", "pictures"]),
      A("Cookies for Santa", 8, ["santa", "cookies"]),
      A("Fireworks", 6, ["fireworks"])
    ]),
    Q("fm15", "Name something parents pack for a day out", [
      A("Snacks", 28, ["snacks", "snack"]),
      A("Wipes", 18, ["wipes"]),
      A("Water", 14, ["water"]),
      A("Sunscreen", 12, ["sunscreen", "sunblock"]),
      A("Change of clothes", 10, ["clothes", "outfit"]),
      A("Toys", 8, ["toys"]),
      A("Bandages", 6, ["bandages", "bandaid"])
    ]),
    Q("fm16", "Name a cartoon character kids love", [
      A("Mickey Mouse", 24, ["mickey", "mickey mouse"]),
      A("SpongeBob", 20, ["spongebob", "sponge bob"]),
      A("Bluey", 16, ["bluey"]),
      A("Pikachu", 12, ["pikachu", "pokemon"]),
      A("Elsa", 10, ["elsa", "frozen"]),
      A("Spider-Man", 8, ["spiderman", "spider man"]),
      A("Peppa Pig", 6, ["peppa", "peppa pig"])
    ]),
    Q("fm17", "Name something families do on a snow day", [
      A("Sled", 26, ["sled", "sledding"]),
      A("Hot cocoa", 20, ["cocoa", "hot chocolate"]),
      A("Snowman", 16, ["snowman"]),
      A("Movies", 12, ["movies", "tv"]),
      A("Snowball fight", 10, ["snowball", "fight"]),
      A("Stay in pajamas", 8, ["pajamas", "pjs"]),
      A("Board games", 4, ["games"])
    ]),
    Q("fm18", "Name a chore kids get paid for", [
      A("Dishes", 24, ["dishes"]),
      A("Mow lawn", 18, ["mow", "lawn", "yard"]),
      A("Trash", 14, ["trash", "garbage"]),
      A("Laundry", 12, ["laundry"]),
      A("Vacuum", 10, ["vacuum"]),
      A("Walk dog", 8, ["dog", "walk dog"]),
      A("Clean room", 6, ["room"])
    ]),
    Q("fm19", "Name something you find in a kid backpack", [
      A("Crumpled homework", 26, ["homework", "papers"]),
      A("Snacks", 18, ["snacks", "crumbs"]),
      A("Toys", 14, ["toys"]),
      A("Permission slip", 12, ["permission", "slip"]),
      A("Water bottle", 10, ["water", "bottle"]),
      A("Rocks", 8, ["rocks"]),
      A("Lost library book", 6, ["library", "book"])
    ]),
    Q("fm20", "Name a family photo pose", [
      A("Say cheese", 30, ["cheese", "say cheese"]),
      A("Matching outfits", 18, ["matching", "outfits"]),
      A("Awkward smile", 14, ["smile", "awkward"]),
      A("Silly faces", 12, ["silly", "faces"]),
      A("Group hug", 10, ["hug"]),
      A("Someone blinking", 8, ["blink", "eyes closed"]),
      A("Pet in the shot", 4, ["pet", "dog"])
    ])
  ];

  var chaos = [
    Q("ch01", "Name something that always happens at a wedding", [
      A("Someone cries", 26, ["cries", "cry", "tears"]),
      A("Bad dancing", 18, ["dancing", "dance"]),
      A("Cake smash", 14, ["cake"]),
      A("Drunk uncle speech", 12, ["speech", "toast", "uncle"]),
      A("Bouquet toss", 10, ["bouquet"]),
      A("Kids run wild", 8, ["kids"]),
      A("Chicken dance", 6, ["chicken dance"])
    ]),
    Q("ch02", "Name a thing that goes wrong at a birthday party", [
      A("Cake falls", 22, ["cake"]),
      A("Balloon pops", 18, ["balloon"]),
      A("Kid meltdown", 16, ["meltdown", "tantrum"]),
      A("Forgot candles", 12, ["candles", "candle"]),
      A("Rain", 10, ["rain"]),
      A("No-show guests", 8, ["no show", "cancel"]),
      A("Pinata miss", 6, ["pinata"])
    ]),
    Q("ch03", "Name something people yell in a haunted house", [
      A("Nope", 24, ["nope", "no"]),
      A("Run", 20, ["run"]),
      A("Mom", 14, ["mom", "mommy"]),
      A("I quit", 12, ["quit"]),
      A("Do not touch me", 10, ["touch"]),
      A("Is that real", 8, ["real"]),
      A("Turn back", 6, ["back"])
    ]),
    Q("ch04", "Name a bad karaoke song choice", [
      A("Bohemian Rhapsody", 26, ["bohemian", "rhapsody", "queen"]),
      A("Rap song", 18, ["rap"]),
      A("Opera", 14, ["opera"]),
      A("Song they do not know", 12, ["unknown", "never heard"]),
      A("Disney ballad", 10, ["disney"]),
      A("National anthem", 8, ["anthem"]),
      A("Death metal", 6, ["metal"])
    ]),
    Q("ch05", "Name something that ruins a camping trip", [
      A("Rain", 28, ["rain"]),
      A("Bugs", 20, ["bugs", "mosquitoes"]),
      A("Forgot tent poles", 14, ["tent", "poles"]),
      A("Bears", 12, ["bears", "bear"]),
      A("No firewood", 8, ["firewood", "wood"]),
      A("Snoring", 8, ["snoring", "snore"]),
      A("Cold", 6, ["cold"])
    ]),
    Q("ch06", "Name a thing people do when the power goes out", [
      A("Find flashlight", 26, ["flashlight", "torch"]),
      A("Light candles", 20, ["candles", "candle"]),
      A("Check phone", 16, ["phone"]),
      A("Panic", 12, ["panic"]),
      A("Board games", 8, ["games"]),
      A("Go to bed", 8, ["bed", "sleep"]),
      A("Eat ice cream", 6, ["ice cream"])
    ]),
    Q("ch07", "Name something embarrassing that happens on a video call", [
      A("Forgot mute", 28, ["mute", "unmuted"]),
      A("Kid walks in", 18, ["kid", "child"]),
      A("Pet cameo", 14, ["pet", "cat", "dog"]),
      A("Bad hair", 12, ["hair"]),
      A("Frozen screen", 10, ["frozen", "lag"]),
      A("Wrong filter", 8, ["filter"]),
      A("Pajamas", 6, ["pajamas", "pjs"])
    ]),
    Q("ch08", "Name a reason a group costume fails", [
      A("Someone bails", 26, ["bails", "cancel"]),
      A("Wrong size", 18, ["size"]),
      A("Too hot", 14, ["hot"]),
      A("Nobody gets it", 12, ["nobody gets", "confusing"]),
      A("Rips", 10, ["rips", "tear"]),
      A("Looks cheap", 8, ["cheap"]),
      A("Rain", 6, ["rain"])
    ]),
    Q("ch09", "Name something people do when they win a game", [
      A("Cheer", 28, ["cheer", "yell"]),
      A("Dance", 20, ["dance"]),
      A("Trash talk", 14, ["trash talk", "brag"]),
      A("High five", 12, ["high five"]),
      A("Rematch", 10, ["rematch"]),
      A("Post it", 8, ["post", "photo"]),
      A("Humble shrug", 4, ["shrug"])
    ]),
    Q("ch10", "Name a thing that happens at a surprise party", [
      A("Someone yells surprise", 28, ["surprise"]),
      A("Guest of honor cries", 18, ["cries", "cry"]),
      A("They already knew", 14, ["knew", "spoiled"]),
      A("Wrong house", 10, ["wrong house"]),
      A("Late arrival", 10, ["late"]),
      A("Cake", 8, ["cake"]),
      A("Hide in dark", 6, ["dark", "hide"])
    ]),
    Q("ch11", "Name something people blame on the dog", [
      A("Fart", 30, ["fart", "gas"]),
      A("Mess", 20, ["mess"]),
      A("Missing food", 16, ["food", "ate"]),
      A("Broken item", 12, ["broken"]),
      A("Mud", 8, ["mud"]),
      A("Noise", 6, ["noise", "bark"]),
      A("Smell", 4, ["smell"])
    ]),
    Q("ch12", "Name a way people try to look busy at work", [
      A("Type loudly", 24, ["type", "typing"]),
      A("Walk with papers", 18, ["papers", "walk"]),
      A("Stare at screen", 16, ["screen", "monitor"]),
      A("Nod in meetings", 12, ["nod", "meeting"]),
      A("Carry coffee", 10, ["coffee"]),
      A("Say circling back", 8, ["circling", "circle back"]),
      A("Fake phone call", 6, ["phone"])
    ]),
    Q("ch13", "Name something that always happens at the airport", [
      A("Delayed flight", 28, ["delay", "delayed"]),
      A("Lost bag", 18, ["bag", "luggage"]),
      A("Long security", 16, ["security", "tsa"]),
      A("Overpriced food", 12, ["food", "expensive"]),
      A("Gate change", 10, ["gate"]),
      A("Crying baby", 8, ["baby"]),
      A("Middle seat", 4, ["middle seat"])
    ]),
    Q("ch14", "Name a thing people do when they lock their keys in the car", [
      A("Call someone", 26, ["call", "spouse"]),
      A("Call locksmith", 22, ["locksmith"]),
      A("Try the other door", 14, ["door", "handle"]),
      A("Panic", 12, ["panic"]),
      A("Coat hanger", 8, ["hanger", "wire"]),
      A("Walk home", 8, ["walk"]),
      A("Laugh then cry", 6, ["laugh", "cry"])
    ]),
    Q("ch15", "Name something people say after a bad haircut", [
      A("It will grow out", 32, ["grow out", "grow"]),
      A("I like it", 16, ["like it", "fine"]),
      A("Hat time", 14, ["hat"]),
      A("Never going back", 12, ["never"]),
      A("Who did this", 8, ["who"]),
      A("It is edgy", 8, ["edgy"]),
      A("Need a redo", 6, ["redo"])
    ]),
    Q("ch16", "Name a reason the smoke alarm goes off", [
      A("Burnt toast", 32, ["toast", "burnt"]),
      A("Cooking smoke", 22, ["cooking", "smoke"]),
      A("Low battery", 14, ["battery"]),
      A("Shower steam", 10, ["steam", "shower"]),
      A("Candles", 8, ["candles"]),
      A("Fireplace", 6, ["fireplace"]),
      A("Kids cooking", 4, ["kids"])
    ]),
    Q("ch17", "Name something people do at a red light", [
      A("Check phone", 30, ["phone"]),
      A("Sing", 16, ["sing"]),
      A("Fix hair", 14, ["hair"]),
      A("Look at other drivers", 12, ["drivers", "stare"]),
      A("Change song", 10, ["song", "radio"]),
      A("Snack", 8, ["snack"]),
      A("Honk if late", 6, ["honk"])
    ]),
    Q("ch18", "Name a thing that makes a group photo take forever", [
      A("Someone blinks", 26, ["blink", "eyes"]),
      A("Missing person", 18, ["missing", "where is"]),
      A("Height order", 14, ["height", "tall"]),
      A("Pet runs off", 12, ["pet", "dog"]),
      A("Bad lighting", 10, ["lighting", "sun"]),
      A("Phone dies", 8, ["phone", "battery"]),
      A("One more", 6, ["one more"])
    ]),
    Q("ch19", "Name something people hide in a hotel room", [
      A("Snacks", 22, ["snacks"]),
      A("Towels they want", 18, ["towels", "towel"]),
      A("Mess", 14, ["mess"]),
      A("Do not disturb sign", 12, ["disturb", "sign"]),
      A("Leftovers", 10, ["leftovers"]),
      A("Wet clothes", 8, ["clothes"]),
      A("Mini fridge stash", 8, ["fridge", "minibar"])
    ]),
    Q("ch20", "Name a way a board game night turns chaotic", [
      A("Flipped board", 24, ["flipped", "flip", "table"]),
      A("Rules fight", 20, ["rules", "fight"]),
      A("Sore loser", 16, ["sore loser", "loser"]),
      A("Missing pieces", 12, ["pieces", "missing"]),
      A("Cheating", 10, ["cheat", "cheating"]),
      A("Snacks everywhere", 8, ["snacks"]),
      A("Too competitive", 6, ["competitive"])
    ])
  ];

  function mixAll() {
    return classic.concat(everyday, food, family, chaos);
  }

  root.SurveyPacks = {
    names: {
      mix: "Mix",
      classic: "Classic",
      everyday: "Everyday",
      food: "Food",
      family: "Family",
      chaos: "Chaos"
    },
    order: ["mix", "classic", "everyday", "food", "family", "chaos"],
    packs: {
      mix: { qs: mixAll() },
      classic: { qs: classic },
      everyday: { qs: everyday },
      food: { qs: food },
      family: { qs: family },
      chaos: { qs: chaos }
    }
  };
})(typeof window !== "undefined" ? window : this);
