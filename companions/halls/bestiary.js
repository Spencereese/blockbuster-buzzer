/* Wild Halls data: types, creatures, keepers, items and route events.
   ES5 so the TV page (Samsung Tizen, old Chromium) can load it.
   Everything here is original: names, types, art recipes and moves.

   Types: a triangle (Ember beats Bramble, Bramble beats Brine, Brine beats
   Ember) plus the Glimmer / Gloam pair, which are each strong against the
   other and neutral to the triangle.

   Creature art recipe (dna), drawn by art.js:
     b body, f top feature, t tail, e eyes, m mouth, k markings,
     c [main, accent, light], ch rosy cheeks. */
(function (root) {
  "use strict";

  var TYPES = {
    ember: { id: "ember", name: "Ember", beats: ["bramble"], color: "#e8743a", ink: "#2a1408", soft: "#ffd2a8" },
    brine: { id: "brine", name: "Brine", beats: ["ember"], color: "#3a8ad4", ink: "#071422", soft: "#bfe2ff" },
    bramble: { id: "bramble", name: "Bramble", beats: ["brine"], color: "#4a9a3a", ink: "#0e1a0a", soft: "#cdeab8" },
    glimmer: { id: "glimmer", name: "Glimmer", beats: ["gloam"], color: "#f0d264", ink: "#2a2208", soft: "#fff4c8" },
    gloam: { id: "gloam", name: "Gloam", beats: ["glimmer"], color: "#8a5ac8", ink: "#f4eaff", soft: "#ddccf4" }
  };
  var TYPE_ORDER = ["ember", "brine", "bramble", "glimmer", "gloam"];

  /* kind: what the signature move does (engine.js). */
  var MOVE_KINDS = {
    blast: "Heavy hit",
    drain: "Hit and heal itself",
    burn: "Hit and burn the boss",
    pierce: "Hit through thorns, double on a charging boss",
    snare: "Light hit, may stop the boss's next move",
    soak: "Hit, the boss takes more damage for 2 turns",
    daze: "Hit, the boss may miss for 2 turns",
    mend: "Heal or revive the most hurt teammate",
    rally: "Fire up the team (+2 spirit)",
    shield: "Guard the whole team this turn",
    lull: "Hit, may put the foe to sleep",
    blight: "Hit and poison: weaker attacks, damage each turn"
  };

  /* Unlocked when a creature blooms (level 4). Once per hall. */
  var BLOOM_MOVES = {
    ember: { name: "Sunflare", kind: "sunflare", text: "A huge burst of heat" },
    brine: { name: "Tidewall", kind: "tidewall", text: "Heals the team and shields them" },
    bramble: { name: "Thicket Wall", kind: "thicket", text: "Shields the team, thorns hit the boss back" },
    glimmer: { name: "Prism Veil", kind: "prism", text: "Dazes the boss, +2 spirit" },
    gloam: { name: "Eclipse", kind: "eclipse", text: "Big draining hit, heals the team" }
  };

  function C(id, name, typ, hp, pow, spd, rarity, move, kind, dna, blurb, bl) {
    var o = { id: id, name: name, typ: typ, hp: hp, pow: pow, spd: spd, rarity: rarity,
      move: { name: move, kind: kind }, dna: dna, blurb: blurb };
    /* v5c: some creatures carry their own named bloom (same effect family as their type). */
    if (bl) o.bl = bl;
    return o;
  }

  var CREATURES = [
    C("cinderkit", "Cinderkit", "ember", 12, 3, 4, 0, "Spark Pounce", "burn",
      { b: "round", f: "ears", t: "flame", e: "big", m: "smile", k: "belly", c: ["#e8743a", "#ffd25a", "#ffe2b8"], ch: 1 },
      "A warm spark that likes coat pockets."),
    C("glowgrub", "Glowgrub", "ember", 12, 3, 2, 0, "Lantern Flicker", "daze",
      { b: "bug", f: "antenna", t: "none", e: "dot", m: "o", k: "stripes", c: ["#f0a03a", "#ffe07a", "#fff0c0"] },
      "Lights the path with a soft orange blink."),
    C("coalhop", "Coalhop", "ember", 13, 3, 2, 0, "Hot Coal Hop", "blast",
      { b: "block", f: "flame", t: "none", e: "sleepy", m: "flat", k: "spots", c: ["#5a4a48", "#ff8a3a", "#8a7470"] },
      "Bounces when the hearth is stirred."),
    C("flintling", "Flintling", "ember", 11, 3, 5, 0, "Flint Snap", "pierce",
      { b: "tall", f: "crystal", t: "flame", e: "wide", m: "fang", k: "stripes", c: ["#c8603a", "#f4e0c0", "#f8d8b0"] },
      "One sharp click and a tiny flame jumps."),
    C("sunpeck", "Sunpeck", "ember", 13, 3, 5, 1, "Dawn Peck", "rally",
      { b: "bird", f: "crest", t: "fluffy", e: "dot", m: "beak", k: "belly", c: ["#f2b33a", "#e8603a", "#fff2c8"] },
      "Greets the morning from a fence post."),
    C("kilnbeetle", "Kilnbeetle", "ember", 16, 4, 2, 1, "Oven Ram", "blast",
      { b: "bug", f: "horns", t: "none", e: "mask", m: "fang", k: "rings", c: ["#a8402a", "#f0b040", "#e8a070"] },
      "Carries a little oven on its back."),
    C("pyrelight", "Pyrelight", "ember", 14, 4, 3, 1, "Pyre Glow", "burn",
      { b: "wisp", f: "flame", t: "none", e: "one", m: "o", k: "none", c: ["#f08a2a", "#ffe27a", "#ffd8a0"] },
      "A walking lantern with a steady glow."),
    C("hatchhearth", "Hatchhearth", "ember", 19, 4, 1, 2, "Hearthward", "shield",
      { b: "block", f: "chimney", t: "none", e: "sleepy", m: "smile", k: "belly", c: ["#b8583a", "#ffb84a", "#f0d0a8"], ch: 1 },
      "Keeps a whole room warm by sitting still."),
    C("ashmane", "Ashmane", "ember", 17, 5, 4, 2, "Cinder Storm", "burn",
      { b: "long", f: "mane", t: "flame", e: "wide", m: "fang", k: "stripes", c: ["#7a3a2a", "#ff7a2a", "#c8a080"] },
      "Its mane smolders when it is proud of you."),

    C("brookbit", "Brookbit", "brine", 12, 3, 3, 0, "Brook Splash", "soak",
      { b: "drop", f: "none", t: "none", e: "big", m: "smile", k: "belly", c: ["#4a9ae0", "#bfe6ff", "#d8f0ff"], ch: 1 },
      "A drop with legs, always late for the river."),
    C("foamlet", "Foamlet", "brine", 12, 3, 3, 0, "Froth Pop", "daze",
      { b: "round", f: "bubbles", t: "fluffy", e: "sleepy", m: "o", k: "spots", c: ["#8ac8f0", "#ffffff", "#e8f6ff"] },
      "Pops when it laughs, then puts itself back."),
    C("kelpling", "Kelpling", "brine", 12, 3, 4, 0, "Kelp Lash", "snare",
      { b: "fish", f: "fin", t: "fishtail", e: "dot", m: "smile", k: "stripes", c: ["#3aa0a8", "#5ac85a", "#c8f0e8"] },
      "Wears a scarf of lake grass."),
    C("dewdropper", "Dewdropper", "brine", 12, 3, 2, 0, "Morning Dew", "mend",
      { b: "mush", f: "none", t: "none", e: "big", m: "o", k: "spots", c: ["#3a7ad0", "#d8f0ff", "#e0f0ff"] },
      "Leaves a tidy trail of morning dew."),
    C("pearlskip", "Pearlskip", "brine", 14, 3, 5, 1, "Skipping Stone", "pierce",
      { b: "round", f: "shell", t: "curl", e: "wide", m: "smile", k: "none", c: ["#6ab8d8", "#f4f0e8", "#e8f8ff"] },
      "Skips stones, then skips itself."),
    C("rillfin", "Rillfin", "brine", 16, 4, 4, 1, "Riptide Rush", "blast",
      { b: "fish", f: "crest", t: "fishtail", e: "mask", m: "fang", k: "rings", c: ["#2a6ab8", "#7ad8f0", "#c0e8ff"] },
      "Swims uphill if the story is good."),
    C("currentail", "Currentail", "brine", 15, 4, 5, 1, "Undercurrent", "drain",
      { b: "long", f: "fin", t: "curl", e: "dot", m: "smile", k: "stripes", c: ["#3a8ad4", "#a8e0ff", "#d0ecff"] },
      "Its tail is a little river of its own."),
    C("mistback", "Mistback", "brine", 18, 4, 2, 2, "Fog Bank", "shield",
      { b: "wisp", f: "hood", t: "none", e: "sleepy", m: "flat", k: "none", c: ["#9ab8d8", "#e8f4ff", "#f0f8ff"] },
      "Arrives as fog, leaves as rain."),
    C("gullywhirl", "Gullywhirl", "brine", 17, 5, 5, 2, "Whirlpool Dive", "soak",
      { b: "bird", f: "crest", t: "fishtail", e: "wide", m: "beak", k: "belly", c: ["#3a6aa0", "#ffffff", "#e0ecf8"] },
      "Dives into puddles like they are oceans."),

    C("thornlet", "Thornlet", "bramble", 12, 3, 3, 0, "Prickle Poke", "pierce",
      { b: "round", f: "sprout", t: "none", e: "dot", m: "smile", k: "spikes", c: ["#5aa04a", "#d8c060", "#d0e8b0"], ch: 1 },
      "Small, prickly, and surprisingly polite."),
    C("burrbit", "Burrbit", "bramble", 12, 3, 3, 0, "Cling Burr", "snare",
      { b: "round", f: "spikes", t: "none", e: "big", m: "fang", k: "none", c: ["#8a6a3a", "#c8a060", "#e8d4a8"] },
      "Gets stuck to sleeves on purpose."),
    C("fernlet", "Fernlet", "bramble", 12, 3, 3, 0, "Unfurl", "mend",
      { b: "tall", f: "frond", t: "leaf", e: "sleepy", m: "smile", k: "belly", c: ["#4ab05a", "#a8e07a", "#d8f0c0"] },
      "Unfurls when someone tells a secret."),
    C("ivywhisp", "Ivywhisp", "bramble", 12, 3, 5, 0, "Ivy Twirl", "daze",
      { b: "wisp", f: "sprout", t: "leaf", e: "big", m: "o", k: "stripes", c: ["#6ac87a", "#2a7a3a", "#d8f8d8"] },
      "A breeze with leaves for hands."),
    C("mosskin", "Mosskin", "bramble", 15, 3, 1, 1, "Moss Cushion", "shield",
      { b: "block", f: "frond", t: "none", e: "sleepy", m: "flat", k: "spots", c: ["#6a8a3a", "#a8c860", "#c8d8a0"] },
      "Soft to sit on, stubborn in a fight."),
    C("rootling", "Rootling", "bramble", 16, 4, 2, 1, "Root Grip", "snare",
      { b: "pear", f: "sprout", t: "none", e: "wide", m: "smile", k: "rings", c: ["#8a5a3a", "#6ab04a", "#d8b890"] },
      "Holds the ground so others can stand."),
    C("brushbit", "Brushbit", "bramble", 15, 4, 4, 1, "Thicket Charge", "blast",
      { b: "long", f: "frond", t: "leaf", e: "dot", m: "fang", k: "stripes", c: ["#3a7a3a", "#8ac85a", "#b8d8a0"] },
      "A walking thicket, one step at a time."),
    C("pricklenut", "Pricklenut", "bramble", 18, 4, 2, 2, "Nutcracker", "blast",
      { b: "pear", f: "cap", t: "none", e: "mask", m: "fang", k: "none", c: ["#b07a3a", "#6a4a2a", "#e8c890"] },
      "Tough shell, kinder than it looks."),
    C("oakhob", "Oakhob", "bramble", 20, 4, 2, 2, "Heartwood", "mend",
      { b: "block", f: "antlers", t: "leaf", e: "wide", m: "smile", k: "rings", c: ["#7a5a3a", "#5aa04a", "#c8a878"] },
      "An old stump that decided to go for a walk."),

    C("dawnmote", "Dawnmote", "glimmer", 12, 3, 4, 0, "First Light", "daze",
      { b: "round", f: "bulb", t: "none", e: "big", m: "smile", k: "stars", c: ["#f6e08a", "#ffffff", "#fff8d8"], ch: 1 },
      "Wakes up before everyone and hums about it."),
    C("gleamfly", "Gleamfly", "glimmer", 11, 3, 5, 0, "Glint Dart", "pierce",
      { b: "bug", f: "wings", t: "none", e: "dot", m: "o", k: "rings", c: ["#f0d060", "#c8f0ff", "#fff4c0"] },
      "Writes its name in the air, badly."),
    C("prismouse", "Prismouse", "glimmer", 11, 3, 5, 0, "Prism Squeak", "rally",
      { b: "round", f: "roundears", t: "curl", e: "wide", m: "smile", k: "stars", c: ["#e8e0f8", "#ffd0f0", "#ffffff"] },
      "Leaves little rainbows where it naps."),
    C("halowl", "Halowl", "glimmer", 14, 3, 3, 1, "Halo Hoot", "mend",
      { b: "bird", f: "halo", t: "fluffy", e: "wide", m: "beak", k: "belly", c: ["#e8d8a0", "#fff4c8", "#fffbe8"] },
      "Hoots once, and the room feels better."),
    C("candlemoth", "Candlemoth", "glimmer", 14, 4, 4, 1, "Wax Wing", "burn",
      { b: "bug", f: "antenna", t: "none", e: "dot", m: "o", k: "stripes", w: 1, c: ["#f0e0b0", "#ffb04a", "#fff4dc"] },
      "Circles any lamp left on after bedtime."),
    C("sparkfawn", "Sparkfawn", "glimmer", 15, 4, 5, 1, "Starlit Leap", "blast",
      { b: "long", f: "antlers", t: "fluffy", e: "big", m: "smile", k: "spots", c: ["#e8c070", "#ffffff", "#fff0d0"] },
      "Its spots twinkle when it runs."),
    C("sunveil", "Sunveil", "glimmer", 18, 5, 3, 2, "Veil of Noon", "shield",
      { b: "wisp", f: "halo", t: "wisp", e: "sleepy", m: "smile", k: "stars", c: ["#fff0a0", "#ffd860", "#fffbe0"] },
      "Drifts by at midday, and shadows step aside."),
    C("wishling", "Wishling", "glimmer", 12, 3, 4, 0, "Wish Spark", "rally",
      { b: "pear", f: "halo", t: "curl", e: "big", m: "smile", k: "stars", c: ["#f8e6a0", "#ffb8e0", "#fffaf0"] },
      "Grants tiny wishes, mostly about snacks.", { name: "Shooting Star", text: "Dazes the boss, +2 spirit" }),
    C("auroray", "Auroray", "glimmer", 18, 5, 4, 2, "Sky Ribbon", "daze",
      { b: "fish", f: "crest", t: "fin", e: "wide", m: "smile", k: "stripes", c: ["#7ae0c0", "#f0e070", "#e0fff4"] },
      "Swims the night sky in green and gold ribbons.", { name: "Aurora Curtain", text: "Dazes the boss, +2 spirit" }),

    C("duskmite", "Duskmite", "gloam", 12, 3, 4, 0, "Dusk Nip", "drain",
      { b: "bug", f: "antenna", t: "none", e: "one", m: "fang", k: "spots", c: ["#6a4a9a", "#c8a0ff", "#9a80c0"] },
      "Comes out the minute the porch light goes off."),
    C("hushbat", "Hushbat", "gloam", 12, 3, 5, 0, "Quiet Wing", "daze",
      { b: "round", f: "batwings", t: "none", e: "sleepy", m: "fang", k: "belly", c: ["#4a3a7a", "#a080d0", "#8a7ab0"] },
      "Shushes thunder. Thunder listens."),
    C("murkpaw", "Murkpaw", "gloam", 13, 3, 4, 0, "Murk Swipe", "pierce",
      { b: "long", f: "ears", t: "curl", e: "wide", m: "smile", k: "stripes", c: ["#3a3a6a", "#8a7ad8", "#6a6a9a"] },
      "Pads around the edge of every campfire story."),
    C("shadewick", "Shadewick", "gloam", 14, 4, 2, 1, "Shade Flicker", "burn",
      { b: "tall", f: "flame", t: "none", e: "one", m: "o", k: "rings", c: ["#5a4a8a", "#c890ff", "#a898c8"] },
      "A candle whose flame burns violet and cool."),
    C("moonmoth", "Moonmoth", "gloam", 15, 4, 4, 1, "Moonbeam Dust", "snare",
      { b: "bug", f: "wings", t: "none", e: "big", m: "o", k: "stars", c: ["#7a6ac0", "#f0e8a0", "#c8c0f0"] },
      "Dusts the windowsill with silver."),
    C("nightloom", "Nightloom", "gloam", 19, 5, 3, 2, "Loom of Night", "drain",
      { b: "wisp", f: "hood", t: "wisp", e: "mask", m: "flat", k: "stars", c: ["#2a2050", "#9a6aff", "#5a4a8a"] },
      "Weaves the dark into blankets for the sleepy."),
    C("dimsnail", "Dimsnail", "gloam", 13, 3, 2, 0, "Slow Shadow", "snare",
      { b: "mush", f: "antenna", t: "none", e: "sleepy", m: "smile", k: "rings", c: ["#4a3a6a", "#b890e8", "#8a7aa8"] },
      "Carries a pocket of midnight in its shell.", { name: "Midnight Shell", text: "Big draining hit, heals the team" }),
    C("lullabear", "Lullabear", "gloam", 17, 4, 2, 1, "Lullaby", "daze",
      { b: "round", f: "roundears", t: "fluffy", e: "sleepy", m: "o", k: "belly", c: ["#5a4a8a", "#d8c0ff", "#a898d0"] },
      "Hums the whole cave to sleep, then naps first.", { name: "Deep Dream", text: "Big draining hit, heals the team" }),
    C("hushowl", "Hushowl", "gloam", 19, 5, 4, 2, "Moonhunt", "pierce",
      { b: "bird", f: "hood", t: "fluffy", e: "mask", m: "beak", k: "stars", c: ["#2a2a5a", "#c8b0ff", "#6a6aa0"] },
      "Glides between moonbeams without a sound.", { name: "New Moon", text: "Big draining hit, heals the team" }),

    /* Wanderers (rarity 3): never in the tall grass. One turns up in a
       sighting, and the whole room chases it together. */
    C("cinderroost", "Cinderroost", "ember", 22, 6, 4, 3, "Ember Gale", "burn",
      { b: "bird", f: "crest", t: "flame", e: "wide", m: "beak", k: "stripes", au: 1, c: ["#c8402a", "#ffcf4a", "#ffe0b0"] },
      "Roosts on chimneys. The whole street sleeps warmer."),
    C("mistcoil", "Mistcoil", "brine", 23, 5, 5, 3, "Fog Bank", "soak",
      { b: "long", f: "fin", t: "curl", e: "sleepy", m: "smile", k: "rings", au: 1, c: ["#4a9ac8", "#e8f4ff", "#c8e4f8"] },
      "Rolls in with the morning fog and leaves dew drawings."),
    C("elderbark", "Elderbark", "bramble", 26, 5, 2, 3, "Old Growth", "shield",
      { b: "block", f: "antlers", t: "leaf", e: "sleepy", m: "flat", k: "rings", au: 1, c: ["#6a5a3a", "#8ac85a", "#c8b890"] },
      "Older than the trail. It remembers every footstep."),
    C("lanternwhale", "Lanternwhale", "glimmer", 24, 5, 3, 3, "Lighthouse Song", "rally",
      { b: "fish", f: "bulb", t: "fin", e: "big", m: "smile", k: "stars", au: 1, c: ["#f0d264", "#ffffff", "#fff6d0"] },
      "Swims through the night sky, humming low."),
    C("duskmantle", "Duskmantle", "gloam", 22, 6, 5, 3, "Long Night", "drain",
      { b: "wisp", f: "hood", t: "wisp", e: "one", m: "fang", k: "stars", au: 1, c: ["#3a2a6a", "#ff9ae0", "#7a6aaa"] },
      "Pulls the evening over the hills like a blanket."),
    /* v6: risen forms. These don't wander the trail on their own; a common
       creature rises into one at level 5. Original forms, original names. */
    C("cinderpaw", "Cinderpaw", "ember", 15, 3, 4, 0, "Cinder Rush", "burn",
      { b: "tall", f: "ears", t: "flame", e: "wide", m: "fang", k: "stripes", c: ["#d45a28", "#ffc44a", "#ffe0b0"], ch: 1 },
      "The pocket spark grew paws, and a bolder flame."),
    C("glowmoth", "Glowmoth", "ember", 15, 3, 3, 0, "Lantern Veil", "daze",
      { b: "bug", f: "antenna", t: "fluffy", e: "dot", m: "o", k: "stars", c: ["#e08028", "#ffe89a", "#fff6d8"] },
      "Its blink became a wide, warm glow."),
    C("coalfurn", "Coalfurn", "ember", 16, 3, 2, 0, "Furnace Hop", "blast",
      { b: "block", f: "flame", t: "none", e: "sleepy", m: "flat", k: "rings", c: ["#4a3a38", "#ff7a2a", "#a08070"] },
      "The little coal found a fire worth keeping."),
    C("flintfang", "Flintfang", "ember", 14, 3, 5, 0, "Spark Bite", "pierce",
      { b: "tall", f: "crystal", t: "flame", e: "wide", m: "fang", k: "stripes", c: ["#b84828", "#f8d8a8", "#f0c090"] },
      "One snap, and the air itself clicks alight."),
    C("brookdale", "Brookdale", "brine", 15, 3, 4, 0, "Brook Surge", "soak",
      { b: "fish", f: "fin", t: "fin", e: "big", m: "smile", k: "rings", c: ["#2a7ab8", "#b8e8ff", "#e0f4ff"] },
      "The trickle learned how to be a current."),
    C("foamcrest", "Foamcrest", "brine", 15, 3, 5, 0, "Foam Crash", "blast",
      { b: "round", f: "crest", t: "fishtail", e: "wide", m: "smile", k: "spots", c: ["#3a88c8", "#f0f8ff", "#c8e8f8"] },
      "A walking whitecap with a proud little curl."),
    C("kelpguard", "Kelpguard", "brine", 15, 3, 3, 0, "Kelp Bind", "snare",
      { b: "long", f: "leaf", t: "leaf", e: "sleepy", m: "flat", k: "stripes", c: ["#2a6a68", "#68c8a0", "#d0f0e0"] },
      "It stands in the shallows and holds the line."),
    C("dewlance", "Dewlance", "brine", 15, 3, 5, 0, "Dew Point", "pierce",
      { b: "tall", f: "crystal", t: "curl", e: "dot", m: "flat", k: "none", c: ["#4aa0d0", "#e8f8ff", "#c0e0f0"] },
      "A drop of dew drawn out into a needle."),
    C("thornwick", "Thornwick", "bramble", 15, 3, 3, 0, "Thorn Lash", "pierce",
      { b: "tall", f: "horns", t: "leaf", e: "wide", m: "fang", k: "stripes", c: ["#3a6a2a", "#c8e070", "#b8c890"] },
      "The seedling grew a proper set of barbs."),
    C("burrback", "Burrback", "bramble", 15, 3, 2, 0, "Burr Roll", "blast",
      { b: "block", f: "horns", t: "none", e: "dot", m: "flat", k: "spots", c: ["#5a6a38", "#c0d070", "#d8d8a8"] },
      "It rolls in and everything comes along for the ride."),
    C("ferncrown", "Ferncrown", "bramble", 15, 3, 3, 0, "Frond Wall", "shield",
      { b: "round", f: "leaf", t: "leaf", e: "sleepy", m: "smile", k: "rings", c: ["#3a7a3a", "#b8e090", "#e0f0c8"] },
      "A quiet fern that learned to shade its friends."),
    C("ivycrown", "Ivycrown", "bramble", 15, 3, 4, 0, "Ivy Bind", "snare",
      { b: "wisp", f: "leaf", t: "curl", e: "dot", m: "o", k: "stripes", c: ["#2a5a2a", "#80c860", "#d0e8b8"] },
      "The whisper grew long enough to hold a door."),
    C("dawnlance", "Dawnlance", "glimmer", 15, 3, 5, 0, "Morning Lance", "pierce",
      { b: "tall", f: "crest", t: "fluffy", e: "wide", m: "flat", k: "stars", c: ["#f0c84a", "#fff6d0", "#ffe8a0"] },
      "Morning, sharpened to a point."),
    C("gleamwing", "Gleamwing", "glimmer", 15, 3, 5, 0, "Gleam Dust", "daze",
      { b: "bird", f: "antenna", t: "fluffy", e: "dot", m: "beak", k: "stars", c: ["#f0d878", "#ffffff", "#fff8d8"] },
      "The spark grew wings and a trail of gold."),
    C("prismhorn", "Prismhorn", "glimmer", 14, 3, 3, 0, "Prism Rush", "blast",
      { b: "block", f: "horns", t: "fluffy", e: "wide", m: "fang", k: "rings", c: ["#e8c04a", "#fff0c0", "#f8e8a8"] },
      "Light pools in its horns, then leaps."),
    C("wishkeeper", "Wishkeeper", "glimmer", 15, 3, 4, 0, "Kept Wish", "rally",
      { b: "round", f: "bulb", t: "wisp", e: "big", m: "smile", k: "stars", c: ["#f4d070", "#fff8e0", "#ffe8b8"], ch: 1 },
      "It holds a little hope the way a lantern holds a flame."),
    C("duskveil", "Duskveil", "gloam", 15, 3, 5, 0, "Veil Drop", "lull",
      { b: "wisp", f: "hood", t: "wisp", e: "one", m: "flat", k: "stars", c: ["#3a2a58", "#b8a0e0", "#7060a0"] },
      "Evening, pulled over the eyes like a curtain."),
    C("hushwing", "Hushwing", "gloam", 15, 3, 5, 0, "Quiet Hunt", "pierce",
      { b: "bird", f: "hood", t: "fluffy", e: "mask", m: "beak", k: "none", c: ["#2a2a48", "#c0b0e8", "#686890"] },
      "It flies so softly the night forgets it passed."),
    C("murkfang", "Murkfang", "gloam", 16, 3, 3, 0, "Murk Bite", "drain",
      { b: "tall", f: "ears", t: "fluffy", e: "wide", m: "fang", k: "spots", c: ["#3a2a50", "#8a70b8", "#706088"] },
      "The little shadow grew a confident grin."),
    C("dimshell", "Dimshell", "gloam", 16, 3, 2, 0, "Gloom Plate", "shield",
      { b: "block", f: "none", t: "none", e: "sleepy", m: "flat", k: "rings", c: ["#3a3a58", "#9a90c0", "#7878a0"] },
      "A walking dusk that lets friends rest behind it.")
  ];

  /* Keepers. pat: intent pattern per phase. ph: phase thresholds (share of
     max HP) and what happens when one is crossed. */
  var HALLS = [
    { n: 1, id: "burr-gate", name: "Burr Gate", keeper: "Old Burr", typ: "bramble", power: 2.4, base: 11, per: 8,
      line: "A hedge with a door in it, and a boss who has all day.",
      trick: "A gentle first boss. Watch the Next move line: on a Thorns turn, strikers get pricked, so Guard or Cheer instead.",
      pat: [["swipe", "sweep", "swipe", "thorns"], ["thorns", "charge", "swipe", "sweep"]],
      ph: [{ at: 0.5, heal: 0.1, text: "Old Burr regrows its hedge and heals!" }],
      say: { aim: ["#! That one went right through my hedge.", "Ow! #, I will remember your face.", "#, was that really necessary?"], block: ["You all held together. Like roots. Annoying."], weak: ["Ow! That one went straight through my bark."],
        intro: ["Hm? Visitors. Wipe your paws.", "I have stood here four hundred years. I can wait for you.", "Knock first. Then I knock back."],
        hit: ["Ow. Rude.", "That tickled my bark.", "Hm. You have been practicing."], ko: ["Rest now, little one.", "Take a nap, @."],
        combo: ["All of you at once?! Manners!", "That was... a lot of you."], duo: ["Two of you working together? Sneaky."],
        phase: ["Hedges grow back. Mine grow back angry."], low: ["My leaves... are falling...", "Fine, FINE, you are strong."],
        lose: ["The gate is open. Go on, then.", "Good. Come back and tell me stories."], win: ["Come back when you have grown some roots."] },
      dna: { b: "block", f: "antlers", t: "leaf", e: "sleepy", m: "flat", k: "rings", c: ["#6a5a3a", "#5a9a3a", "#b8a070"] } },
    { n: 2, id: "spray-house", name: "Spray House", keeper: "The Spraywarden", typ: "brine", power: 4.45, base: 24, per: 25, mech: "mirror",
      line: "The floor is a shallow pool. Watch your step, and your throw.",
      trick: "Tides: high tide every other turn makes its hits 30% stronger. At high tide it turns into whatever resists your best hitter, so swap creatures!",
      pat: [["swipe", "hex", "sweep", "swipe"], ["sweep", "ward", "hex", "charge", "swipe", "mend"]],
      ph: [{ at: 0.5, tide: 1, text: "The tide rushes in and stays high!" }],
      say: { aim: ["#! You splashed ME?", "Nice shot, #. Now I need a towel.", "#, you are banned from this pool."], block: ["A wall of you? My wave just... stopped."], weak: ["Hey! That is my ticklish side!"],
        intro: ["Shoes off. Floor's wet. Always.", "Welcome to Spray House. You will get splashed."],
        hit: ["Hey! I just mopped!", "Ugh, cold water down my back."], ko: ["Slipped! Mind the puddles, @."],
        combo: ["A whole wave of you!"], duo: ["Oh, that's a nice pairing. Annoying, but nice."],
        phase: ["HIGH TIDE! Everybody swim!"], low: ["I'm... leaking..."],
        lose: ["You're soaked and you won. Respect."], win: ["Dry off and try again."] },
      dna: { b: "tall", f: "crest", t: "fishtail", e: "mask", m: "flat", k: "stripes", c: ["#2a5a98", "#8ad0f0", "#c0e0f8"] } },
    { n: 3, id: "lantern-loft", name: "Lantern Loft", keeper: "The Lampwright", typ: "glimmer", power: 5.6, base: 27, per: 28,
      line: "A loft full of lanterns that brighten when you hesitate.",
      trick: "Daze: dazed creatures may miss. At half health it splits: pop the Lantern Twin first and the boss reels.",
      pat: [["hex", "swipe", "sweep", "swipe"], ["charge", "hex", "ward", "sweep", "charge", "swipe"]],
      ph: [{ at: 0.5, pw: 1, split: 1, text: "Every lamp in the loft blazes, and a Lantern Twin splits off!" }], mech: "split",
      say: { aim: ["#! My wick! You singed my wick!", "Bright idea, #. Too bright.", "#, I am dimming you on purpose now."], block: ["You stood together and my glare bounced off."], weak: ["Ugh. That burns brighter than I do."],
        intro: ["Look into the light. No, really, look.", "Every lamp here is a little bit judgmental."],
        hit: ["You smudged my glass!", "My wick! My beautiful wick!"], ko: ["Lights out for @."],
        combo: ["Too bright! Too many!"], duo: ["You two shine nicely together."],
        phase: ["ALL LAMPS: BLAZE!"], low: ["Flicker... flicker..."],
        lose: ["You outshone me. Take the stairs up."], win: ["The dark is cozy. Stay a while."] },
      dna: { b: "tall", f: "bulb", t: "wisp", e: "one", m: "smile", k: "stars", c: ["#e8c860", "#fff4c0", "#fff8e0"] } },
    { n: 4, id: "kiln-hall", name: "Kiln Hall", keeper: "The Kilnkeeper", typ: "ember", power: 5.6, base: 29, per: 30, mech: "steal",
      line: "A warm, bright oven of a room with a stubborn boss.",
      trick: "Burn: burned creatures lose HP each turn. It grabs creatures into its oven: Guard when it reaches for you, or hit it hard together to rescue them.",
      pat: [["hex", "swipe", "sweep", "charge"], ["charge", "ward", "hex", "sweep", "swipe"]],
      ph: [{ at: 0.5, pw: 2, text: "The Kilnkeeper stokes the fire! Its power rises." }],
      say: { aim: ["#, that cracked my glaze!", "Hot hit, #. Hotter than me? Never.", "#! I was cooling down, you know."], block: ["Shoulder to shoulder? The heat slid right off."], weak: ["Gah! That is exactly where I crack!"],
        intro: ["Ah, fresh clay. Let's fire you up.", "It's toasty in here. Toasty for ME."],
        hit: ["You cracked my pot!", "Hot hot hot! That one stung."], ko: ["@ is well done."],
        combo: ["A full team firing at once! Proper kiln work."], duo: ["Steam! Who taught you that?"],
        phase: ["STOKE THE FIRE!"], low: ["My embers are going grey..."],
        lose: ["You held the heat. Go on up."], win: ["Back to the oven with you."] },
      dna: { b: "block", f: "flame", t: "flame", e: "mask", m: "fang", k: "rings", c: ["#8a3020", "#ffa030", "#e09060"] } },
    { n: 5, id: "hollow-stair", name: "Hollow Stair", keeper: "The Hushmother", typ: "gloam", power: 6.85, base: 33, per: 34,
      line: "A stairway that goes down longer than it should.",
      trick: "Hush: she drains your spirit and silences moves. Later she changes type each turn.",
      pat: [["drain", "hex", "swipe", "sweep"], ["drain", "ward", "swipe", "charge", "sweep", "hex"]],
      ph: [{ at: 0.5, shift: 1, text: "The Hushmother flickers between shapes!" }],
      say: { aim: ["#. Shh. That was loud.", "#, you woke the stair.", "A hit like that, #, echoes for days."], block: ["Together you are... very hard to hush."], weak: ["...that one. That one I felt."],
        intro: ["Shh. The stair is sleeping.", "Hush now. Every step down is a little quieter."],
        hit: ["Too loud.", "That echoes."], ko: ["Sleep, @. Shh."],
        combo: ["So much noise from so many."], duo: ["A duet. How... loud."],
        phase: ["I am many shapes. Guess which."], low: ["The quiet is breaking..."],
        lose: ["Fine. Be loud. Climb."], win: ["Sleep... sleep..."] },
      dna: { b: "wisp", f: "hood", t: "wisp", e: "sleepy", m: "flat", k: "stars", c: ["#3a2a6a", "#a07ae0", "#6a5a9a"] } },
    { n: 6, id: "wild-crown", name: "The Wild Crown", keeper: "The Wildheart", typ: "ember", power: 6.55, base: 60, per: 60, final: 1,
      line: "The top of the world, where every wild thing comes from.",
      trick: "THE RAID: every creature you caught fights here. Benched creatures chip in each turn. Three forms: it changes type at two-thirds and one-third health. Then the CROWN FINALE: rally, brace and break it all together.",
      pat: [["swipe", "sweep", "hex", "charge"], ["sweep", "hex", "ward", "swipe", "charge", "drain"], ["charge", "ward", "sweep", "thorns", "swipe", "mend"]],
      ph: [{ at: 0.66, typ: "brine", heal: 0.1, text: "The Wildheart turns to the tide!" },
        { at: 0.33, typ: "bramble", pw: 1, text: "The Wildheart takes root for its last stand!" },
        { at: 0.2, fin: 1, text: "CROWN FINALE! The Wildheart's crown blazes. It can only be broken by everyone together!" }],
      say: { aim: ["#! Good. Show me more of that!", "There it is, #. That is the spark I wanted.", "#, you hit like a whole hall."], block: ["Yes! Stand together! That is the point of all of this!"], weak: ["You found my soft spot. I am almost proud."],
        intro: ["Every wild thing you caught came from me. Show me what you made of them.", "So. You climbed all the way up. Let's see your whole crew."],
        hit: ["Ha! Again!", "Now THAT is a wild hit."], ko: ["@ fought well. Rest."],
        combo: ["THE WHOLE ROOM! Yes!"], duo: ["Partners! That's what the wild is for."],
        phase: ["The tide is mine too!", "Roots! Deep roots! Last stand!", "My crown! Come and take it, ALL of you!"],
        crown: ["Louder! I want to hear every one of you!", "Brace yourselves. This is my whole heart!", "Together, or not at all!"], low: ["You are... wilder than me..."],
        lose: ["The crown is yours. Look after them.", "Go home and tell everyone how wild you were."], win: ["Not yet. Catch more friends and come back."] },
      dna: { b: "round", f: "mane", t: "fluffy", e: "wide", m: "fang", k: "rings", c: ["#c84a6a", "#ffd25a", "#f0d0e0"] } }
  ];

  var ITEMS = {
    berry: { id: "berry", name: "Berry", price: 3, text: "Better catch odds on your next throw." },
    gilded: { id: "gilded", name: "Gold lure", price: 6, text: "Much better catch odds on one throw." },
    tonic: { id: "tonic", name: "Tonic", price: 4, text: "In a fight: restore a lot of HP." },
    seed: { id: "seed", name: "Revive", price: 5, text: "In a fight: revive a KO'd creature." },
    snack: { id: "snack", name: "Trail snack", price: 3, text: "Eat it now: +3 XP for every creature on your team." }
  };

  var NODES = {
    patch: { name: "Wild patch", text: "Everyone gets a throw at a wild creature." },
    grove: { name: "Rest grove", text: "Heal the whole team and wake resting creatures." },
    trader: { name: "Trader", text: "Spend coins on berries, lures, tonics and revives." },
    event: { name: "Mystery", text: "Something odd on the trail. The team decides." },
    sight: { name: "Rare sighting", text: "A Legendary was spotted. The whole room chases it together." },
    hunt: { name: "Rare Hunt", text: "Short catch burst. Rare creatures show up more often.", risk: "Low risk", reward: "Rare catch" },
    camp: { name: "Campfire Heal", text: "Restore HP, revive KO'd creatures, and charge a little Team Burst.", risk: "Safe", reward: "Heal + Burst" },
    relic: { name: "Relic Shrine", text: "Claim a run relic: more HP, opening Burst, stronger combos, or bonus XP.", risk: "Safe", reward: "Run relic" },
    ambush: { name: "Risky Ambush", text: "Take light chip damage for heavy XP and a relic or rare reward.", risk: "Chip damage", reward: "XP + relic" }
  };

  var RELICS = {
    heartstone: { id: "heartstone", name: "Heartstone", text: "Team max HP +2" },
    sparkcoil: { id: "sparkcoil", name: "Spark Coil", text: "Halls open with Team Burst +25" },
    wildmark: { id: "wildmark", name: "Wild Mark", text: "Elemental Combos hit harder" },
    trailtome: { id: "trailtome", name: "Trail Tome", text: "Bonus XP on every gain" }
  };

  /* Trainer colors, handed out in join order. */
  var COLORS = [
    { id: "gold", name: "Gold", hex: "#f2c14a" }, { id: "sky", name: "Sky", hex: "#5ab4f0" },
    { id: "rose", name: "Rose", hex: "#f07a9a" }, { id: "mint", name: "Mint", hex: "#6ad8a0" },
    { id: "plum", name: "Plum", hex: "#b48aff" }, { id: "coral", name: "Coral", hex: "#ff8a5a" }
  ];

  /* One run modifier per run (the daily trail always gets the same one). */
  var MODS = [
    { id: "swarm", name: "Swarm Season", text: "An extra catch round at the start, and wild patches swarm twice." },
    { id: "shimmer", name: "Rare Moon", text: "Rare creatures show up three times as often." },
    { id: "bold", name: "Tough Bosses", text: "Bosses hit harder, but every hall pays 3 extra coins." },
    { id: "kind", name: "Kind Trail", text: "Groves heal everything and bosses start a little weaker." },
    { id: "sharp", name: "Easy Catches", text: "Every throw catches more easily." },
    { id: "bargain", name: "Bargain Cart", text: "The trader knocks 1 coin off everything." },
    { id: "wander", name: "Featured Weather", text: "An extra featured sighting on the trail." }
  ];
  var MOD_BY = {};
  for (var mi = 0; mi < MODS.length; mi++) MOD_BY[MODS[mi].id] = MODS[mi];

  /* Battle role from base stats: Guardian (tough, covers teammates when it
     guards), Bruiser (hits hard), Swift (dodges and lands more crits). */
  var ROLES = {
    guardian: { id: "guardian", name: "Guardian", text: "Guarding covers your teammates" },
    bruiser: { id: "bruiser", name: "Bruiser", text: "Strikes hit 15% harder" },
    swift: { id: "swift", name: "Swift", text: "Dodges and crits more" }
  };

  /* Route events. Each has two choices; the engine applies the outcome. */
  var EVENTS = [
    { id: "giant", title: "A sleepy giant", text: "A huge mossy creature is snoring across the trail.",
      opts: ["Tiptoe past", "Wake it gently"] },
    { id: "pool", title: "A wishing pool", text: "Coins glitter at the bottom of a clear little pool.",
      opts: ["Toss a coin each", "Drink from it"] },
    { id: "cart", title: "A stuck cart", text: "A trader's cart is stuck in the mud. Nobody's around.",
      opts: ["Help push it out", "Peek under the cover"] },
    { id: "tracks", title: "Strange tracks", text: "Big glowing footprints lead off into the ferns.",
      opts: ["Follow them", "Leave them be"] },
    { id: "post", title: "A training post", text: "An old sparring post, worn smooth by many paws.",
      opts: ["Spar hard", "Stretch and rest"] },
    { id: "shrooms", title: "Glowing mushrooms", text: "A ring of mushrooms pulses softly in the shade.",
      opts: ["Share a snack", "Pick some for bait"] },
    { id: "bridge", title: "A wobbly rope bridge", text: "It sways over a misty gap. It only holds steady if everyone crosses together.",
      opts: ["Cross together", "Take the long way"] },
    { id: "egg", title: "A lost egg", text: "A warm, speckled egg sits all alone in the grass.",
      opts: ["Carry it to its nest", "Keep it warm together"] },
    { id: "storm", title: "A sudden storm", text: "Thunder rolls in fast. Where does the team go?",
      opts: ["Shelter under the big tree", "Run for the cave", "Dance in the rain"] },
    { id: "doors", title: "Two glowing doors", text: "One door shines gold, one shines silver. Only one opens.",
      opts: ["The gold door", "The silver door"] },
    { id: "fire", title: "Campfire stories", text: "The team makes camp. What kind of night is it?",
      opts: ["Scary stories", "Sing a song"] }
  ];

  /* Duo strikes: two different players strike in the same turn with these
     two types and the pair fires a named team-up for bonus damage. */
  var DUOS = {
    "brine|ember": { name: "Steam Burst", text: "Water meets fire: a cloud of hot steam." },
    "bramble|ember": { name: "Wildfire", text: "Sparks catch the brambles." },
    "bramble|brine": { name: "Bloomtide", text: "Water feeds the vines." },
    "gloam|glimmer": { name: "Twilight", text: "Light and shadow at once." },
    "ember|glimmer": { name: "Sunspark", text: "A spark and a shine, blinding." },
    "brine|glimmer": { name: "Rainbow Spray", text: "Light through the spray." },
    "bramble|glimmer": { name: "Sunbloom", text: "The vines reach for the light." },
    "ember|gloam": { name: "Smoke Veil", text: "Smoke in the dark." },
    "brine|gloam": { name: "Deep Current", text: "A cold pull from below." },
    "bramble|gloam": { name: "Night Thorns", text: "Thorns you cannot see." }
  };
  function duo(a, b) {
    if (!a || !b || a === b) return null;
    return DUOS[a < b ? a + "|" + b : b + "|" + a] || null;
  }

  /* Room goals: three per run, shared by everyone. k is the counter, n the
     target (np = players at the start). */
  var GOALS = [
    { id: "catch", k: "cat", n: function (np) { return 3 * np + 2; }, text: function (n) { return "Catch " + n + " creatures as a room"; } },
    { id: "combo", k: "combos", n: function () { return 3; }, text: function (n) { return "Land " + n + " Team Combos"; } },
    { id: "duo", k: "duos", n: function () { return 3; }, text: function (n) { return "Fire " + n + " Duo strikes"; } },
    { id: "wander", k: "wan", n: function () { return 1; }, text: function () { return "Catch a Legendary"; } },
    { id: "cover", k: "cov", n: function () { return 3; }, text: function (n) { return "Cover a teammate " + n + " times"; } },
    { id: "bloom", k: "bloom", n: function (np) { return np >= 3 ? 3 : 2; }, text: function (n) { return "Get " + n + " creatures to level 4"; } },
    { id: "camp", k: "camp", n: function () { return 1; }, text: function () { return "Everyone scores 60+ in a Camp Game"; } },
    { id: "shimmer", k: "sh", n: function () { return 1; }, text: function () { return "Catch a rare creature"; } }
  ];
  /* Camp Games between halls: everyone plays the same little game at once. */
  var CAMP_GAMES = [
    { id: "meter", name: "Berry Drop", text: "Stop the berry in the gold zone." },
    { id: "rhythm", name: "Campfire Drums", text: "Tap along with the campfire beat." },
    { id: "aim", name: "Lantern Throw", text: "Lock both lines on the lantern." }
  ];
  /* The featured Wanderer changes every week (same for every room). */
  function featured(now) {
    var wan = wanderers();
    if (!wan.length) return null;
    var week = Math.floor(((now || 0) - 6 * 3600000 - 4 * 86400000) / (7 * 86400000));
    return wan[((week % wan.length) + wan.length) % wan.length];
  }

  /* v5: knocked-out trainers become Spirits and play a quick tap game each turn. */
  var SPIRIT = { name: "Spirit Sparks", text: "Your creatures are resting. Tap the sparks to zap the boss and build a heart." };
  /* v5d: a knocked-out player can float a wisp shield over the team instead. */
  var WISP = { name: "Wisp guard", text: "Float in front of the team: everyone takes less damage, and it counts as a guard for team blocks." };
  /* v5d: the hall 6 finale, three team steps. */
  var CROWN = [
    { act: "cheer", name: "Crown Rally", text: "EVERYONE cheer! Spirits count too.", ok: "CROWN RALLY! Every voice at once. Team spirit maxes out!", bad: "The rally falls apart. Team spirit drops." },
    { act: "guard", name: "Crown Brace", text: "EVERYONE guard! Spirits: Wisp guard.", ok: "CROWN BRACE! The whole team holds against the Crown Quake!", bad: "CROWN QUAKE! It hits everyone hard." },
    { act: "strike", name: "Crown Break", text: "EVERYONE attack together! Spirits: tap sparks.", ok: "CROWN BREAK! Everyone strikes as one and shatters the Wild Crown!", bad: "Not together enough. The crown flares and heals." }
  ];
  /* v5d: creature personalities and their banter (original lines). */
  var PERSONAS = {
    brave: { name: "Brave", hit: ["Is that all? Again!", "Stand behind me, friends!", "I was made for this!"], ko: ["I'll be back... braver.", "Tell them I didn't flinch."], cat: ["Finally, a real team!", "Point me at a boss."], save: ["Nobody touches my friends!"] },
    shy: { name: "Shy", hit: ["Oh! Did... did I do that?", "Sorry! Sorry! (not sorry)", "Um. Hi. Pow."], ko: ["I'll just... lie down here.", "That was a lot of people."], cat: ["Okay. You seem nice.", "Can I sit in the pocket?"], save: ["I-I got you!"] },
    goofy: { name: "Goofy", hit: ["BONK!", "Did you see my face? I made a face.", "Boop! Big boop!"], ko: ["I meant to do that.", "Nap time! Wake me for snacks."], cat: ["Wheee, new friends!", "Do you have snacks? You look like snacks people."], save: ["Shield hug!"] },
    sleepy: { name: "Sleepy", hit: ["...zzz... oh, I hit it?", "Mmm. Five more hits.", "Yawn-punch!"], ko: ["Finally, a nap.", "Wake me after the boss."], cat: ["You woke me. Fine. I'm in.", "Is there a bed on the team?"], save: ["Mm. Blocked. Back to sleep."] },
    proud: { name: "Proud", hit: ["Obviously.", "Write that one down.", "Applause is welcome."], ko: ["I let it win. Barely.", "This is beneath me. Literally."], cat: ["You chose wisely.", "I accept your offer."], save: ["You're welcome, as always."] },
    grumpy: { name: "Grumpy", hit: ["Hmph. Stay down.", "That's for waking me up.", "Ugh. Fine. Hit."], ko: ["Great. Just great.", "I'm not mad. I'm resting angrily."], cat: ["I'm only here for the berries.", "Don't expect a hug."], save: ["Get behind me. Don't make it weird."] }
  };
  var PERSONA_ORDER = ["brave", "shy", "goofy", "sleepy", "proud", "grumpy"];
  function personaOf(id) {
    var h = 0;
    id = String(id || "");
    for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
    return PERSONA_ORDER[h % PERSONA_ORDER.length];
  }
  function banter(id, kind, pick) {
    var pe = personaOf(id);
    var list = PERSONAS[pe][kind] || PERSONAS[pe].hit;
    var i = Math.floor((pick || 0) * list.length);
    return { pe: pe, txt: list[Math.min(list.length - 1, Math.max(0, i))] };
  }
  /* v5: the short (~6 minute) First Trail for new rooms and new players. */
  var FIRST = { name: "First Trail", text: "A short first game (about 6 minutes): two quick catch rounds, a minigame, a team huddle, and one friendly boss." };
  var DIFFS = {
    cozy: { id: "cozy", name: "Cozy", hp: 0.75, pw: 0.8, catchBonus: 0.08, shimmer: 18 },
    standard: { id: "standard", name: "Standard", hp: 1.04, pw: 1.16, catchBonus: 0, shimmer: 14 },
    wild: { id: "wild", name: "Wild", hp: 1.22, pw: 1.36, catchBonus: -0.05, shimmer: 10 }
  };

  function typeInfo(id) { return TYPES[id] || TYPES.ember; }
  function role(id) {
    var c = byId[id];
    if (!c) return ROLES.bruiser;
    var g = c.hp / 15, b = c.pow / 3.6, w = c.spd / 4.2;
    if (g >= b && g >= w) return ROLES.guardian;
    if (w > b) return ROLES.swift;
    return ROLES.bruiser;
  }
  function mod(id) { return MOD_BY[id] || null; }
  function wanderers() {
    var out = [];
    for (var k = 0; k < CREATURES.length; k++) if (CREATURES[k].rarity === 3) out.push(CREATURES[k]);
    return out;
  }

  var byId = {};
  for (var i = 0; i < CREATURES.length; i++) byId[CREATURES[i].id] = CREATURES[i];
  function creature(id) { return byId[id] || null; }

  function hallInfo(n) {
    for (var j = 0; j < HALLS.length; j++) if (HALLS[j].n === n) return HALLS[j];
    return HALLS[0];
  }

  function typeMod(atk, def) {
    var a = TYPES[atk];
    var d = TYPES[def];
    if (!a || !d) return 1;
    if (a.beats.indexOf(d.id) !== -1) return 1.5;
    if (d.beats.indexOf(a.id) !== -1 && (a.id === "ember" || a.id === "brine" || a.id === "bramble")) return 0.7;
    return 1;
  }

  function commons() {
    var out = [];
    for (var k = 0; k < CREATURES.length; k++) if (CREATURES[k].rarity === 0 && !CREATURES[k].from) out.push(CREATURES[k]);
    return out;
  }

  /* v6: a common creature rises into a new form at level 5. */
  var RISE = {
    cinderkit: "cinderpaw", glowgrub: "glowmoth", coalhop: "coalfurn", flintling: "flintfang",
    brookbit: "brookdale", foamlet: "foamcrest", kelpling: "kelpguard", dewdropper: "dewlance",
    thornlet: "thornwick", burrbit: "burrback", fernlet: "ferncrown", ivywhisp: "ivycrown",
    dawnmote: "dawnlance", gleamfly: "gleamwing", prismouse: "prismhorn", wishling: "wishkeeper",
    duskmite: "duskveil", hushbat: "hushwing", murkpaw: "murkfang", dimsnail: "dimshell"
  };
  var FROM = {};
  Object.keys(RISE).forEach(function (id) {
    var nxt = RISE[id];
    if (byId[nxt]) byId[nxt].from = id;
  });
  function riseOf(id) { return RISE[id] || ""; }
  function originOf(id) {
    var c = byId[id];
    return (c && c.from) || id;
  }

  /* Learnsets: signature at 1, a second move at 3, risen form adds one at 5. */
  var LEARN = {
    cinderkit: [{ lv: 1, name: "Spark Pounce", kind: "burn" }, { lv: 3, name: "Pocket Ember", kind: "blast" }],
    cinderpaw: [{ lv: 5, name: "Cinder Rush", kind: "burn" }],
    glowgrub: [{ lv: 1, name: "Lantern Flicker", kind: "daze" }, { lv: 3, name: "Soft Glow", kind: "rally" }],
    glowmoth: [{ lv: 5, name: "Lantern Veil", kind: "daze" }],
    coalhop: [{ lv: 1, name: "Hot Coal Hop", kind: "blast" }, { lv: 3, name: "Hearth Kick", kind: "burn" }],
    coalfurn: [{ lv: 5, name: "Furnace Hop", kind: "blast" }],
    flintling: [{ lv: 1, name: "Flint Snap", kind: "pierce" }, { lv: 3, name: "Spark Flick", kind: "burn" }],
    flintfang: [{ lv: 5, name: "Spark Bite", kind: "pierce" }],
    brookbit: [{ lv: 1, name: "Brook Splash", kind: "soak" }, { lv: 3, name: "Rill Nudge", kind: "mend" }],
    brookdale: [{ lv: 5, name: "Brook Surge", kind: "soak" }],
    foamlet: [{ lv: 1, name: "Froth Pop", kind: "daze" }, { lv: 3, name: "Suds Rush", kind: "soak" }],
    foamcrest: [{ lv: 5, name: "Foam Crash", kind: "blast" }],
    kelpling: [{ lv: 1, name: "Kelp Lash", kind: "snare" }, { lv: 3, name: "Salt Mend", kind: "mend" }],
    kelpguard: [{ lv: 5, name: "Kelp Bind", kind: "snare" }],
    dewdropper: [{ lv: 1, name: "Morning Dew", kind: "mend" }, { lv: 3, name: "Bead Shot", kind: "pierce" }],
    dewlance: [{ lv: 5, name: "Dew Point", kind: "pierce" }],
    thornlet: [{ lv: 1, name: "Prickle Poke", kind: "pierce" }, { lv: 3, name: "Blight Tip", kind: "blight" }],
    thornwick: [{ lv: 5, name: "Thorn Lash", kind: "pierce" }],
    burrbit: [{ lv: 1, name: "Cling Burr", kind: "snare" }, { lv: 3, name: "Stick Tight", kind: "blight" }],
    burrback: [{ lv: 5, name: "Burr Roll", kind: "blast" }],
    fernlet: [{ lv: 1, name: "Unfurl", kind: "mend" }, { lv: 3, name: "Frond Fan", kind: "shield" }],
    ferncrown: [{ lv: 5, name: "Frond Wall", kind: "shield" }],
    ivywhisp: [{ lv: 1, name: "Ivy Twirl", kind: "daze" }, { lv: 3, name: "Leaf Drain", kind: "drain" }],
    ivycrown: [{ lv: 5, name: "Ivy Bind", kind: "snare" }],
    dawnmote: [{ lv: 1, name: "First Light", kind: "daze" }, { lv: 3, name: "Warm Beam", kind: "rally" }],
    dawnlance: [{ lv: 5, name: "Morning Lance", kind: "pierce" }],
    gleamfly: [{ lv: 1, name: "Glint Dart", kind: "pierce" }, { lv: 3, name: "Gold Loop", kind: "rally" }],
    gleamwing: [{ lv: 5, name: "Gleam Dust", kind: "daze" }],
    prismouse: [{ lv: 1, name: "Prism Squeak", kind: "rally" }, { lv: 3, name: "Color Flash", kind: "daze" }],
    prismhorn: [{ lv: 5, name: "Prism Rush", kind: "blast" }],
    wishling: [{ lv: 1, name: "Wish Spark", kind: "rally" }, { lv: 3, name: "Hope Mend", kind: "mend" }],
    wishkeeper: [{ lv: 5, name: "Kept Wish", kind: "rally" }],
    duskmite: [{ lv: 1, name: "Dusk Nip", kind: "drain" }, { lv: 3, name: "Dusk Dust", kind: "lull" }],
    duskveil: [{ lv: 5, name: "Veil Drop", kind: "lull" }],
    hushbat: [{ lv: 1, name: "Quiet Wing", kind: "daze" }, { lv: 3, name: "Quiet Lull", kind: "lull" }],
    hushwing: [{ lv: 5, name: "Quiet Hunt", kind: "pierce" }],
    murkpaw: [{ lv: 1, name: "Murk Swipe", kind: "pierce" }, { lv: 3, name: "Shade Lull", kind: "lull" }],
    murkfang: [{ lv: 5, name: "Murk Bite", kind: "drain" }],
    dimsnail: [{ lv: 1, name: "Slow Shadow", kind: "snare" }, { lv: 3, name: "Gloom Mend", kind: "mend" }],
    dimshell: [{ lv: 5, name: "Gloom Plate", kind: "shield" }]
  };
  function movesOf(id, lv) {
    var out = [], seen = {};
    function add(list) {
      (list || []).forEach(function (m) {
        if ((lv == null || m.lv <= lv) && !seen[m.name]) { seen[m.name] = 1; out.push({ lv: m.lv, name: m.name, kind: m.kind }); }
      });
    }
    var c = byId[id];
    if (c && c.from) add(LEARN[c.from]);
    add(LEARN[id]);
    if (!out.length && c && c.move) out.push({ lv: 1, name: c.move.name, kind: c.move.kind });
    out.sort(function (a, b) { return a.lv - b.lv; });
    return out;
  }
  function knownMoves(c) {
    return movesOf(c && c.id, (c && c.lv) || 1);
  }

  /* v5c catch encounters (the engine picks one sometimes instead of a plain toss). */
  var ENCOUNTERS = {
    net: { name: "Group Net", text: "A whole school! Everyone HOLD the net together. The more of you hold on, the better." },
    shy: { name: "Skittish!", text: "It spooks easily. Hands OFF your phones until NOW, then tap fast." },
    pair: { name: "A pair!", text: "Two of them, and they only go together. The two best throws both need to land." }
  };
  function bloomOf(id) {
    var c = byId[id];
    var base = BLOOM_MOVES[(c && c.typ) || "ember"];
    if (!c || !c.bl) return base;
    return { name: c.bl.name, kind: base.kind, text: c.bl.text || base.text };
  }
  function hallsFor(len) {
    return len === 4 ? [1, 2, 4, 6] : [1, 2, 3, 4, 5, 6];
  }

  root.WILD_HALLS = {
    TYPES: TYPES,
    TYPE_ORDER: TYPE_ORDER,
    MOVE_KINDS: MOVE_KINDS,
    BLOOM_MOVES: BLOOM_MOVES,
    CREATURES: CREATURES,
    HALLS: HALLS,
    ITEMS: ITEMS,
    NODES: NODES,
    RELICS: RELICS,
    EVENTS: EVENTS,
    ENCOUNTERS: ENCOUNTERS,
    bloomOf: bloomOf,
    RISE: RISE,
    RISE_LV: 5,
    riseOf: riseOf,
    originOf: originOf,
    movesOf: movesOf,
    knownMoves: knownMoves,
    LEARN: LEARN,
    GLINT_CATCH: 0.62,
    DIFFS: DIFFS,
    SPIRIT: SPIRIT,
    WISP: WISP,
    CROWN: CROWN,
    PERSONAS: PERSONAS,
    personaOf: personaOf,
    banter: banter,
    FIRST: FIRST,
    COLORS: COLORS,
    MODS: MODS,
    ROLES: ROLES,
    role: role,
    mod: mod,
    wanderers: wanderers,
    typeInfo: typeInfo,
    creature: creature,
    hallInfo: hallInfo,
    hallsFor: hallsFor,
    typeMod: typeMod,
    commons: commons,
    DUOS: DUOS,
    duo: duo,
    GOALS: GOALS,
    CAMP_GAMES: CAMP_GAMES,
    featured: featured,
    ROSTER_MAX: 4,
    BLOOM_LV: 4,
    MAX_LV: 6,
    XP_AT: [0, 3, 7, 12, 18, 25],
    /* Balance lab: group HP/power, 2-player ease, Wild party curve, combo/burst. */
    GRP: { h0: 1.24, hn: 0.135, p0: 1.0, pn: 0.175 },
    PAIR_PW: 0.9,
    OPEN_HP: { 1: 0.8, 2: 0.78, 3: 0.96, 4: 0.97, 5: 1.22, 6: 1.22 },
    /* Standard 5–6p: PR #159 raised OPEN_HP to 1.22 to hold win rates, which
       stretched fights and spiked KOs. Ease HP/power/sweeps on Standard only
       so Wild stays on the original large-party curve. */
    STD_OPEN_HP: { 5: 1.08, 6: 1.22 },
    OPEN_PW: { 5: 0.80, 6: 1.06 },
    OPEN_SWEEP: { 5: 0.62, 6: 0.62 },
    OPEN_AOE: { 6: 0.77 },
    WG: { 3: { 4: [1.04, 1.08], 6: [1.06, 1.12] }, 4: { 4: [1.06, 1.16], 6: [1.12, 1.24] }, 5: { 4: [1.05, 1.16], 6: [1.12, 1.24] }, 6: { 4: [1.02, 1.16], 6: [1.1, 1.22] } },
    V8: { hpg: 1.26, pwg: 1.2, combo: 0.22, burst: 2.05, cap: 40, stg: 1.45, p2: 1.1, hp: 1.02, gain: { crit: 20, combo: 25, status: 15, spirit: 15, hit: 10, scheer: 15, sbreak: 10 } }
  };
})(this);
