/* Game Night companion registry.
   Add a game:
   1. Create companions/<id>/index.html (and its script).
   2. Link Menu to ../../index.html and Feedback to
      ../../feedback.html?companion=<id>
   3. Put data-companion="<id>" on <body>, then load
      ../../registry.js and ../../theme.js before the rest of the page.
   4. Append an entry here. Paths are relative to the site root
      so the app works under /blockbuster-buzzer/.
   5. Give it a theme object (CSS colors, no semicolons). The menu
      card and the game page both read it. Optional motif is
      "film", "stage", or "bull". Optional icon is "clapper",
      "note", "bull", "buzz", "die", "pick", "grid", "pyramid", "bird", "tv", "hall", "wheel", "gauge", or "dial" (otherwise the card shows mark text).
      To add an icon, draw it in hub.js.
      Optional players: [min, max] and mins (typical minutes) feed the
      TV picker preview (tv-picker.html).
      Optional needsTv: true when a phone cannot start the game.
      The home tile shows "Needs a TV" and the menu button says "Enter TV code".
      Set menu: false to keep a companion off the home list. Its route,
      theme, feedback id, and stats id still work.
      One tile per game: a helper for the same game played with real
      cards gets menu: false, and the home tabs (HOME_GAMES in hub.js)
      link to it from the game's "Got the board" tile.
      Set category to "game" for something that plays without a board,
      or "companion" for a helper used with a physical game. Games are
      tiles on the home screen; companions are the small helper chips.
      shelf is the home filter (trivia, party, drawing, action, word,
      strategy). Add it; do not reuse category for that.
      play is an optional mode key. Trivia Night modes are their own
      tiles, but the room stays game "trivia" and the page opens
      companions/trivia/index.html?play=<play>.
   6. Add every new file to ASSETS in sw.js and bump CACHE
      (see the comment at the top of sw.js). Also bump version below.
   rules:
   - url: publisher rules page or PDF. The card "?" opens it in a new tab.
   - summary: short lines used when url is omitted.
   - note: one line shown under an in-app summary.
   theme fields:
   bg, bgGlow, bgDeep, surface, surface2, ink, inkDim,
   accent, accentHi, accentInk, line, danger, dangerHi,
   bar, barInk, glow, markFrom, markTo, markInk, title,
   focus, hot, overBg, overInk, bannerBg, themeColor,
   scheme ("dark" or "light"), motif, cardBg.
   motif can be "film", "stage", "bull", or "table".
   Text on bg/surface needs 4.5:1. accentInk on accent needs 4.5:1.
   Borders (line) need about 3:1 against the surface behind them.
*/
window.HUB = {
  version: "2.142.53",
  feedbackEmail: "spencer-reese21-szdk6e+feedback@mail.grokbot.com",
  companions: [
    {
      id: "buzzer",
      title: "Blockbuster Buzzer",
      blurb: "Buzzer and timer.",
      href: "companions/buzzer/index.html",
      mark: "Buzz",
      icon: "clapper",
      ready: true,
      category: "companion",
      shelf: "party",
      menu: false,
      theme: {
        bg: "#050814",
        bgGlow: "#14306a",
        bgDeep: "#03060e",
        surface: "#121c32",
        surface2: "#0a1224",
        ink: "#f7f0d4",
        inkDim: "#9aa6c0",
        accent: "#f5c518",
        accentHi: "#ffe56a",
        accentInk: "#0a1224",
        line: "rgba(245, 197, 24, 0.55)",
        danger: "#e23b3b",
        dangerHi: "#ff8a7a",
        bar: "rgba(5, 8, 20, 0.94)",
        barInk: "#f5c518",
        glow: "rgba(245, 197, 24, 0.35)",
        markFrom: "#1a62d6",
        markTo: "#071022",
        markInk: "#f5c518",
        title: "#f5c518",
        focus: "#ffe56a",
        hot: "#ffe56a",
        overBg: "#5a1820",
        overInk: "#f7f0d4",
        bannerBg: "rgba(10, 18, 36, 0.8)",
        themeColor: "#050814",
        scheme: "dark",
        motif: "film",
        cardBg: "linear-gradient(165deg, #14306a 0%, #121c32 52%, #0c1630 100%)"
      },
      rules: {
        summary: [
          "Two teams. One player from each sits at the buzzer.",
          "Flip a category. Name a fitting movie and hit the buzzer. The other player has 15 seconds to answer back.",
          "Trade answers until someone runs out of time. A sequel of a movie already named does not count.",
          "The winner keeps three movie cards and hands three to the other player.",
          "Each card is guessed in 30 seconds by one word, a quote, or acting it out.",
          "First team to collect all eight genres wins."
        ]
      }
    },
    {
      id: "room",
      title: "Buzzer Room",
      blurb: "Host a room, share a 4-letter code, see who hit first.",
      href: "companions/room/index.html",
      mark: "Room",
      icon: "buzz",
      ready: true,
      menu: false,
      category: "companion",
      shelf: "party",
      theme: {
        bg: "#140814",
        bgGlow: "#5a1848",
        bgDeep: "#07030a",
        surface: "#241028",
        surface2: "#1a0c1c",
        ink: "#fff6ea",
        inkDim: "#e4cfc0",
        accent: "#f5c518",
        accentHi: "#ffe56a",
        accentInk: "#1a1008",
        line: "rgba(245, 197, 24, 0.75)",
        danger: "#ff5d6c",
        dangerHi: "#ffd0d4",
        bar: "rgba(12, 6, 14, 0.94)",
        barInk: "#f5c518",
        glow: "rgba(245, 197, 24, 0.35)",
        markFrom: "#6e1830",
        markTo: "#1a0812",
        markInk: "#fff6ea",
        title: "#ffe56a",
        focus: "#ffe56a",
        hot: "#ffe56a",
        overBg: "#4a1020",
        overInk: "#fff6ea",
        bannerBg: "rgba(28, 10, 24, 0.92)",
        themeColor: "#140814",
        scheme: "dark",
        motif: "film",
        cardBg: "linear-gradient(160deg, #5a1848 0%, #241028 55%, #140814 100%)"
      },
      rules: {
        summary: [
          "On Blockbuster or Spontuneous, tap Host. The lobby shows a 4-letter room code.",
          "Everyone else taps Join on the home menu, enters that code and a name, and joins.",
          "The host taps Start. Players hit the big button. The fastest buzz wins, timed to the millisecond.",
          "The host can lock the buzzers, then reset for the next round.",
          "Scores are on a shared board. The host can add or subtract a point, and undo the last change.",
          "A room expires 12 hours after it was opened.",
          "The host can start, pause, or cancel a shared countdown. The last five seconds flash for everyone."
        ]
      }
    },
    {
      id: "trivia",
      title: "Trivia Night",
      blurb: "Pick a trivia game. Each one plays its own way.",
      players: [2, 8],
      mins: 20,
      href: "companions/trivia/index.html",
      mark: "TV",
      icon: "tv",
      ready: true,
      category: "game",
      shelf: "trivia",
      theme: {
        scheme: "dark",
        themeColor: "#17141f",
        markFrom: "#ffb087",
        markTo: "#7a3a9a",
        markInk: "#fff8f0",
        cardBg: "linear-gradient(160deg, #5c3d78 0%, #262233 55%, #1c1829 100%)"
      },
      rules: {
        summary: [
          "Pick Trivia Night on the TV, or open Quiz, Pursuit, Most Likely To, or Fib Hunt on their own. Scan the QR code to join. The first phone in hosts and still plays.",
          "Quiz: everyone locks in an answer on their phone before the clock runs out. Fast answers and streaks score more.",
          "Twists: last place gets the Screw (a rival gets 6 seconds), Bluff rounds (write a fake, spot the truth: +600, +300 per player fooled) and a final: Ghost (double points, miss once for half points, survive for +1000), Double or Wager (bet up to your score).",
          "Pursuit: the board game. Roll, move and answer on your phone. Win a wedge at each HQ, then roll into the hub for the final.",
          "Most Likely To: vote for who fits best, yourself included. Vote with the room for +50.",
          "Fib Hunt: write a fake answer, then find the real one. +100 for the truth, +50 per player you fool.",
          "Pause or quit from the TV's Back button or the phone's back arrow. The host can flip a wrong call and undo it."
        ]
      }
    },
    {
      id: "quiz",
      title: "Quiz",
      blurb: "Everyone answers on their phone. Fastest right answer scores most.",
      players: [2, 8],
      mins: 20,
      href: "companions/quiz/index.html",
      mark: "Qz",
      icon: "tv",
      ready: true,
      category: "game",
      shelf: "trivia",
      play: "quiz",
      engine: "trivia",
      theme: {
        bg: "#12182c",
        surface: "#1c2744",
        ink: "#f4f7ff",
        title: "#d6e6ff",
        accent: "#7ec8ff",
        accentInk: "#071018",
        overBg: "#3a1830",
        overInk: "#fff6ea",
        scheme: "dark",
        themeColor: "#12182c",
        markFrom: "#7ec8ff",
        markTo: "#1c2744",
        markInk: "#071018",
        cardBg: "linear-gradient(160deg, #24527a 0%, #1a2744 55%, #101820 100%)"
      },
      rules: {
        summary: [
          "Everyone answers on their phone before the clock runs out.",
          "A right answer scores more the faster it comes in. A streak adds more.",
          "Last place can hand someone the Screw: that player gets only a few seconds.",
          "Some rounds are bluffs: write a fake answer and spot the real one.",
          "The last question is a finale. Ghost, double, or wager, from the settings."
        ]
      }
    },
    {
      id: "pursuit",
      title: "Pursuit",
      blurb: "Roll and move. Answer to win wedges, then race to the hub.",
      players: [2, 8],
      mins: 30,
      href: "companions/pursuit/index.html",
      mark: "Pu",
      icon: "grid",
      ready: true,
      category: "game",
      shelf: "trivia",
      play: "pursuit",
      engine: "trivia",
      theme: {
        bg: "#102018",
        surface: "#1a3024",
        ink: "#f3fff6",
        title: "#d4ffe4",
        accent: "#7dcea0",
        accentInk: "#071610",
        overBg: "#3a1818",
        overInk: "#fff6ea",
        scheme: "dark",
        themeColor: "#102018",
        markFrom: "#7dcea0",
        markTo: "#1a3024",
        markInk: "#071610",
        cardBg: "linear-gradient(160deg, #1f6b45 0%, #163528 55%, #0c1c14 100%)"
      },
      rules: {
        summary: [
          "Roll, then pick a space you can reach.",
          "Land on a category HQ and answer on your phone to win its wedge.",
          "With every wedge, roll into the hub and answer the final.",
          "Play on your own or in teams. Quick board or classic, from settings."
        ]
      }
    },
    {
      id: "likely",
      title: "Most Likely To",
      blurb: "Vote for who fits. Matching the room scores.",
      players: [2, 12],
      mins: 15,
      href: "companions/likely/index.html",
      mark: "Lk",
      icon: "pick",
      ready: true,
      category: "game",
      shelf: "trivia",
      play: "likely",
      engine: "trivia",
      theme: {
        bg: "#2a1420",
        surface: "#3a1c2c",
        ink: "#fff4f8",
        title: "#ffd6e6",
        accent: "#ff8fb8",
        accentInk: "#2a1018",
        overBg: "#3a1830",
        overInk: "#fff6ea",
        scheme: "dark",
        themeColor: "#2a1420",
        markFrom: "#ff8fb8",
        markTo: "#3a1c2c",
        markInk: "#2a1018",
        cardBg: "linear-gradient(160deg, #8a3060 0%, #3a1c2c 55%, #1a0c14 100%)"
      },
      rules: {
        summary: [
          "The TV shows who is most likely to do something.",
          "Everyone votes, yourself included.",
          "Vote with the room and you score."
        ]
      }
    },
    {
      id: "fibhunt",
      title: "Fib Hunt",
      blurb: "Write a fake answer, then find the real one.",
      players: [2, 10],
      mins: 15,
      href: "companions/fibhunt/index.html",
      mark: "Fb",
      icon: "note",
      ready: true,
      category: "game",
      shelf: "trivia",
      play: "fib",
      engine: "trivia",
      theme: {
        bg: "#102226",
        surface: "#16343a",
        ink: "#f2fffc",
        title: "#d2fff4",
        accent: "#5ee0c5",
        accentInk: "#06201c",
        overBg: "#3a1830",
        overInk: "#fff6ea",
        scheme: "dark",
        themeColor: "#102226",
        markFrom: "#5ee0c5",
        markTo: "#16343a",
        markInk: "#06201c",
        cardBg: "linear-gradient(160deg, #0e6e68 0%, #16343a 55%, #0a181c 100%)"
      },
      rules: {
        summary: [
          "The TV shows a true fact with a blank.",
          "Everyone writes a fake answer that could pass.",
          "Then everyone picks the real one from the pile.",
          "The truth scores. Each player you fool scores too."
        ]
      }
    },

    {
      id: "halls",
      title: "Wild Halls",
      blurb: "Catch creatures, pick a route, and beat the keepers together.",
      players: [2, 8],
      mins: 30,
      href: "companions/halls/index.html",
      mark: "Hall",
      icon: "hall",
      ready: true,
      category: "game",
      shelf: "action",
      needsTv: true,
      theme: {
        bg: "#141810",
        bgGlow: "#3d5a28",
        bgDeep: "#0c0e0a",
        surface: "#1e2618",
        surface2: "#161c12",
        ink: "#f4efe2",
        inkDim: "#c4bba6",
        accent: "#e8b84a",
        accentHi: "#ffe18a",
        accentInk: "#2a1e08",
        line: "rgba(232, 184, 74, 0.55)",
        danger: "#e04a3a",
        dangerHi: "#ff8a7a",
        bar: "rgba(12, 14, 10, 0.94)",
        barInk: "#e8b84a",
        glow: "rgba(232, 184, 74, 0.35)",
        markFrom: "#e8b84a",
        markTo: "#3d5a28",
        markInk: "#2a1e08",
        title: "#efe4c8",
        focus: "#ffe18a",
        hot: "#ffe18a",
        overBg: "#5a1820",
        overInk: "#f4efe2",
        bannerBg: "rgba(20, 24, 16, 0.92)",
        themeColor: "#141810",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #3d5a28 0%, #1e2618 55%, #141810 100%)"
      },
      rules: {
        summary: [
          "On the TV's web browser, open Wild Halls on the TV. It opens a room with a code and a QR code.",
          "Everyone scans the QR code, or taps Join and types the code. The first phone in hosts and plays too. Pick Cozy, Standard, or Wild, and a Quick or Full run, then press Start.",
          "Toss charms to catch creatures. Each wild creature brings a short game on your phone: stop the meter, tap the beat, or lock onto the target. Berries and gilded charms help.",
          "Vote on the route: wild patches, rest groves, the trader, or a mystery. Then face each hall's keeper. Watch the keeper's next move on the TV.",
          "On your turn, pick a creature, then Strike, use its signature move, Guard, Cheer, or use an item. Creatures level up and bloom at level 4. Ember beats Bramble, Bramble beats Brine, Brine beats Ember; Glimmer and Gloam beat each other.",
          "Beat the final keeper to win. If every creature is down, the run ends. A room expires 12 hours after it was opened."
        ]
      }
    },
    {
      id: "blockbuster",
      title: "Blockbuster",
      blurb: "Teams buzz movie titles, then clue the cards they win.",
      players: [2, 8],
      mins: 30,
      href: "companions/buzzer/index.html?host=1",
      mark: "BB",
      icon: "clapper",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#050814",
        bgGlow: "#14306a",
        bgDeep: "#03060e",
        surface: "#121c32",
        surface2: "#0a1224",
        ink: "#f7f0d4",
        inkDim: "#9aa6c0",
        accent: "#f5c518",
        accentHi: "#ffe56a",
        accentInk: "#0a1224",
        line: "rgba(245, 197, 24, 0.55)",
        danger: "#e23b3b",
        dangerHi: "#ff8a7a",
        bar: "rgba(5, 8, 20, 0.94)",
        barInk: "#f5c518",
        glow: "rgba(245, 197, 24, 0.35)",
        markFrom: "#1a62d6",
        markTo: "#071022",
        markInk: "#f5c518",
        title: "#f5c518",
        focus: "#ffe56a",
        hot: "#ffe56a",
        overBg: "#5a1820",
        overInk: "#f7f0d4",
        bannerBg: "rgba(10, 18, 36, 0.8)",
        themeColor: "#050814",
        scheme: "dark",
        motif: "film",
        cardBg: "linear-gradient(165deg, #14306a 0%, #121c32 52%, #0c1630 100%)"
      },
      rules: {
        summary: [
          "On the TV, open Game Night's tv.html. It opens a room with a code and a QR code. In the lobby, pick Blockbuster.",
          "Everyone joins and taps Gold or Blue. You need at least two people on each team. The first phone in hosts, and the host plays too.",
          "The host can turn on Returns in the lobby and pick Returns or Mega game. Returns uses 4 genres (Heart Warmers, From Another World, Not for Kids, Remakes & Reboots); first to 2 movies in each wins. Mega game uses all 12 genres; first to 1 of each wins. Returns off is the original 8-genre game.",
          "Head-to-head: the TV shows a category. Two players shout titles and buzz. Each buzz gives the other player 15 seconds. Last valid title wins. Anyone can challenge. No sequels of a title already named. If nobody buzzes, the host skips the category.",
          "The winner draws 4 movies, keeps 2, and gives 2 to the other team. The loser draws 2, keeps 1, and gives 1 to the winner's team.",
          "Each team assigns its 3 movies to One Word, Quote It, and Act It. The winning team has 30 seconds. The clue-giver taps Got it when someone guesses. Finish early and you can steal leftovers. Then the other team gets 30 seconds.",
          "After both turns, a team with three movies in one genre can trade them for one of the other team's movies, once per team.",
          "The first team to fill the ticket rack for the chosen game wins as soon as they do: 1 of each of 8 genres in the base game, 2 of each of 4 in Returns, or 1 of each of 12 in Mega game."
        ]
      }
    },
    {
      id: "take5tv",
      title: "Take 5",
      blurb: "Lay cards in rows on the TV. Lowest score wins.",
      players: [2, 10],
      mins: 20,
      href: "companions/take5tv/index.html",
      mark: "66",
      icon: "bull",
      ready: true,
      category: "game",
      shelf: "strategy",
      theme: {
        bg: "#f2c431",
        bgGlow: "#ffe98a",
        bgDeep: "#f2c431",
        surface: "#fffdf8",
        surface2: "#fff8ea",
        ink: "#2a120c",
        inkDim: "#5c2a12",
        accent: "#9a0c22",
        accentHi: "#ffd7a8",
        accentInk: "#fff8ee",
        line: "rgba(154, 12, 34, 0.72)",
        danger: "#9a0c22",
        dangerHi: "#9a0c22",
        bar: "#ffe98a",
        barInk: "#9a0c22",
        glow: "rgba(154, 12, 34, 0.22)",
        markFrom: "#fff6e4",
        markTo: "#ffe08a",
        markInk: "#9a0c22",
        title: "#9a0c22",
        focus: "#2a120c",
        hot: "#9a3412",
        overBg: "#9a0c22",
        overInk: "#fff8ee",
        bannerBg: "#fff6dd",
        themeColor: "#f2c431",
        scheme: "light",
        motif: "bull",
        cardBg: "linear-gradient(180deg, #ffe98a 0%, #f2c431 100%)"
      },
      rules: {
        summary: [
          "On the TV, open Game Night's tv.html and pick Take 5 in the lobby. Everyone scans the QR code. 2–10 players; the first phone in hosts and still plays.",
          "The host picks the target (66 bulls by default) and the turn timer. Each phone gets a secret hand of 10 cards; the TV starts 4 rows with one card each.",
          "Every turn, everyone picks a card and locks it in. When all are in (or time runs out and the game picks a random card for you), the TV reveals them and places them lowest first.",
          "A card goes on the row whose last card is the highest one still below it. The 6th card in a row takes the 5 before it: you collect their bulls and your card starts the row.",
          "If your card is lower than every row, you pick a row to take on your phone. If time runs out, you take the row with the fewest bulls.",
          "After 10 turns, a new hand is dealt. When someone reaches the target at the end of a hand, the game ends. Fewest bulls wins."
        ]
      }
    },
    {
      id: "words",
      title: "Secret Words",
      blurb: "Find your team's words from one-word clues.",
      players: [4, 8],
      mins: 20,
      href: "companions/words/index.html",
      mark: "Words",
      icon: "grid",
      ready: true,
      category: "game",
      shelf: "word",
      theme: {
        scheme: "dark",
        themeColor: "#17141f",
        markFrom: "#f5c518",
        markTo: "#2f6fe0",
        markInk: "#17141f",
        cardBg: "linear-gradient(160deg, #5a4a12 0%, #262233 52%, #1d2a4a 100%)"
      },
      rules: {
        summary: [
          "On the TV, open Game Night's tv.html. In the lobby, pick Secret Words.",
          "Everyone joins and taps Gold or Blue. You need at least two people on each team. Each team picks a clue-giver; tap I'll give clues on your phone.",
          "The TV shows 25 words. Only the clue-givers see the secret key on their phones: 9 words for the team that starts, 8 for the other, 7 bystanders, and 1 trap word.",
          "On your turn, the clue-giver types a one-word clue and a number. Teammates tap words to suggest them, and the captain confirms each guess.",
          "You can guess up to the number plus one. A bystander or the other team's word ends your turn. You can also end it yourself.",
          "Find all your words first to win. Hit the trap word and you lose right away. The host can turn on a turn timer. Wins add up across games."
        ]
      }
    },
    {
      id: "wheel",
      title: "Wheel of Misfortune",
      blurb: "Spin, call letters, and solve the puzzle. Watch out for Misfortune.",
      players: [2, 8],
      mins: 25,
      href: "companions/wheel/index.html",
      mark: "Spin",
      icon: "wheel",
      ready: true,
      category: "game",
      shelf: "word",
      theme: {
        bg: "#071428",
        bgGlow: "#163a72",
        bgDeep: "#040a14",
        surface: "#10243f",
        surface2: "#0c1c32",
        ink: "#f4f0e6",
        inkDim: "#c5d0e0",
        accent: "#e8b923",
        accentHi: "#ffe27a",
        accentInk: "#1a1208",
        line: "rgba(232, 185, 35, 0.55)",
        danger: "#e23b3b",
        dangerHi: "#ff8a7a",
        bar: "rgba(4, 10, 20, 0.94)",
        barInk: "#e8b923",
        glow: "rgba(232, 185, 35, 0.35)",
        markFrom: "#1d4f91",
        markTo: "#071428",
        markInk: "#ffe9a8",
        title: "#ffe9a8",
        focus: "#ffe27a",
        hot: "#ffe27a",
        overBg: "#5a1820",
        overInk: "#f7f2ea",
        bannerBg: "rgba(7, 20, 40, 0.92)",
        themeColor: "#071428",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #1d4f91 0%, #0f2a52 52%, #071428 100%)"
      },
      rules: {
        summary: [
          "Open Wheel of Misfortune on your phone to host. Tap Show on TV (or Cast) and type the code the TV shows, or open companions/wheel/tv.html on the TV and scan its QR code. Everyone else scans or taps Join.",
          "On your turn: Spin, Buy a vowel for $250, or Solve. Land on cash and call a consonant: each one on the board pays the wedge value. A letter that isn't there passes the turn.",
          "Bankrupt wipes your round money. Lose a Turn passes the wheel. Gift hands $300 to last place. Spoiler shows one free letter. Free Spin saves a miss or a Bankrupt. Mystery is $800 or half your round money.",
          "Solve to bank your round money (at least $500). A wrong solve passes the turn. The host picks the rounds, the puzzle pack, and the timer. The last round pays double, and last place spins first. Highest total wins.",
          "The host can throw out a puzzle, remove a player who left, or reset the game."
        ]
      }
    },
    {
      id: "close",
      title: "Close Enough",
      blurb: "Guess the weird number. Closest without going over wins.",
      players: [2, 10],
      mins: 15,
      href: "companions/close/index.html",
      mark: "#?",
      icon: "gauge",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#0e2233",
        bgGlow: "#1f6f78",
        bgDeep: "#07131d",
        surface: "#14324a",
        surface2: "#0f2638",
        ink: "#f6f1e7",
        inkDim: "#b9cfd4",
        accent: "#ff9f1c",
        accentHi: "#ffc46b",
        accentInk: "#0e2233",
        line: "rgba(255, 159, 28, 0.55)",
        danger: "#ef476f",
        dangerHi: "#ff9fb2",
        bar: "rgba(7, 19, 29, 0.94)",
        barInk: "#ff9f1c",
        glow: "rgba(255, 159, 28, 0.35)",
        markFrom: "#2ec4b6",
        markTo: "#1f6f78",
        markInk: "#ffe3b0",
        title: "#ffe3b0",
        focus: "#ffc46b",
        hot: "#ffc46b",
        overBg: "#5a1830",
        overInk: "#f6f1e7",
        bannerBg: "rgba(14, 34, 51, 0.92)",
        themeColor: "#0e2233",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #c2410c 0%, #1f6f78 55%, #0e2233 100%)"
      },
      rules: {
        summary: [
          "The TV asks a number question. Lock a guess on your phone before the time runs out.",
          "Closest without going over wins. An exact guess pays extra.",
          "Range Bet: set a low and a high. Only a tight range that holds the answer scores.",
          "Higher or Lower is four quick calls. A streak pays more.",
          "One fake tip per game. The last round is a short finale for the top two."
        ]
      }
    },
    {
      id: "dialin",
      title: "Dial In",
      blurb: "Spectrum clues. Slide the dial.",
      players: [2, 10],
      mins: 15,
      href: "companions/dialin/index.html",
      mark: "Dial",
      icon: "dial",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#12161f",
        bgGlow: "#3a2a68",
        bgDeep: "#0b0e14",
        surface: "#1c2230",
        surface2: "#161b27",
        ink: "#f6f1e6",
        inkDim: "#c8c2b4",
        accent: "#f0b429",
        accentHi: "#ffe08a",
        accentInk: "#1a1408",
        line: "rgba(240, 180, 41, 0.6)",
        danger: "#e85d4c",
        dangerHi: "#ffb4a8",
        bar: "rgba(11, 14, 20, 0.94)",
        barInk: "#f0b429",
        glow: "rgba(240, 180, 41, 0.35)",
        markFrom: "#5b4bdb",
        markTo: "#1a1440",
        markInk: "#ffe08a",
        title: "#ffe08a",
        focus: "#ffe08a",
        hot: "#ff7a59",
        overBg: "#4a2030",
        overInk: "#f6f1e6",
        bannerBg: "rgba(18, 22, 31, 0.92)",
        themeColor: "#12161f",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #5b4bdb 0%, #2a2148 52%, #12161f 100%)"
      },
      rules: {
        summary: [
          "Two opposite poles show on the dial, like Cold and Hot.",
          "One player is the Clue Giver. Only their phone shows the hidden target wedge: bullseye 4, inner ring 3, outer ring 2.",
          "They say a short clue, or type it and tap Clue Ready.",
          "Everyone else slides the needle to where they think the target sits, then locks it in.",
          "The TV opens the curtain: the zones, every marker, and who hit the bullseye.",
          "On one phone, pass it around: peek, hide the screen, hand it over, slide, then reveal.",
          "The Clue Giver rotates. Most points after the rounds wins."
        ]
      }
    },
    {
      id: "charades",
      title: "Charades",
      blurb: "Act the clue. No talking. Your team guesses.",
      players: [2, 12],
      mins: 20,
      href: "companions/charades/index.html",
      mark: "Act",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#3a0d2e",
        bgGlow: "#8a2266",
        bgDeep: "#24081d",
        surface: "#4a1640",
        surface2: "#350d2c",
        ink: "#fff3f9",
        inkDim: "#e2b6ce",
        accent: "#ffd54a",
        accentHi: "#ffe58a",
        accentInk: "#3a0d2e",
        line: "rgba(255, 213, 74, 0.55)",
        danger: "#ff5a6e",
        dangerHi: "#ff9aa6",
        bar: "rgba(36, 8, 29, 0.94)",
        barInk: "#ffd54a",
        glow: "rgba(255, 213, 74, 0.35)",
        markFrom: "#c42a78",
        markTo: "#3a0d2e",
        markInk: "#ffd6ea",
        title: "#ffd6ea",
        focus: "#ffe58a",
        hot: "#ffe58a",
        overBg: "#5a1830",
        overInk: "#fff3f9",
        bannerBg: "rgba(58, 13, 46, 0.92)",
        themeColor: "#3a0d2e",
        scheme: "dark",
        motif: "stage",
        cardBg: "linear-gradient(160deg, #c42a78 0%, #6a1850 55%, #3a0d2e 100%)"
      },
      rules: {
        summary: [
          "Play in two teams or free-for-all. Take turns being the actor.",
          "The actor's phone shows a secret prompt. Act it out with no talking, sounds, or pointing at things. Everyone else guesses out loud.",
          "Got it: tap Got it (or tip the phone down from your forehead) for a point and the next prompt. Skip moves on with no point.",
          "When the timer ring runs out, the TV shows the turn's prompts. Tap one to fix a mistake, then Next.",
          "Each side gets the same number of turns. The most points wins."
        ]
      }
    },
    {
      id: "doodle",
      title: "Doodle Relay",
      blurb: "Write it, draw it, guess it. See how it goes wrong.",
      players: [3, 10],
      mins: 20,
      href: "companions/doodle/index.html",
      mark: "Draw",
      ready: true,
      category: "game",
      shelf: "drawing",
      theme: {
        bg: "#1d0f33",
        bgGlow: "#5b2a86",
        bgDeep: "#120922",
        surface: "#2c1a4a",
        surface2: "#22133a",
        ink: "#fff6e8",
        inkDim: "#cbbbe0",
        accent: "#ffd23f",
        accentHi: "#ffe58a",
        accentInk: "#2a1a08",
        line: "rgba(255, 210, 63, 0.55)",
        danger: "#ff6b9d",
        dangerHi: "#ffb3cd",
        bar: "rgba(18, 9, 34, 0.94)",
        barInk: "#ffd23f",
        glow: "rgba(255, 210, 63, 0.35)",
        markFrom: "#ff6b9d",
        markTo: "#5b2a86",
        markInk: "#fff6e8",
        title: "#ffe58a",
        focus: "#ffe58a",
        hot: "#ffe58a",
        overBg: "#5a1840",
        overInk: "#fff6e8",
        bannerBg: "rgba(29, 15, 51, 0.92)",
        themeColor: "#1d0f33",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #7c4dcc 0%, #3a1d63 55%, #1d0f33 100%)"
      },
      rules: {
        summary: [
          "3 to 10 players. Everyone writes a secret word or phrase on their phone.",
          "Each step, every chain passes to the next player. If you get words, draw them. If you get a drawing, write what you think it is.",
          "Keep going until every chain has gone around the group.",
          "The TV reveals each chain one step at a time. Everyone votes for their favorite step with a star.",
          "At the end, the TV shows the crowd's favorite moments."
        ]
      }
    },
    {
      id: "mole",
      title: "The Mole",
      blurb: "One secret word. One hidden mole. Blend in or catch the bluff.",
      players: [3, 10],
      mins: 10,
      href: "companions/mole/index.html",
      mark: "Spy",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#0d111a",
        bgGlow: "#1a2438",
        bgDeep: "#080b12",
        surface: "#161c2a",
        surface2: "#10151f",
        ink: "#f7f3e8",
        inkDim: "#d9d0bc",
        accent: "#f5b841",
        accentHi: "#ffd27a",
        accentInk: "#1a1408",
        line: "rgba(245, 184, 65, 0.55)",
        danger: "#e5484d",
        dangerHi: "#ff8a8e",
        bar: "rgba(13, 17, 26, 0.94)",
        barInk: "#f5b841",
        glow: "rgba(245, 184, 65, 0.35)",
        markFrom: "#f5b841",
        markTo: "#1a2438",
        markInk: "#1a1408",
        title: "#f5b841",
        focus: "#f7f3e8",
        hot: "#f7f3e8",
        overBg: "#3a1820",
        overInk: "#f7f3e8",
        bannerBg: "rgba(13, 17, 26, 0.92)",
        themeColor: "#0d111a",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #1a2438 0%, #161c2a 55%, #0d111a 100%)"
      },
      rules: {
        summary: [
          "3 to 10 players. Open The Mole on the TV, or host from a phone. Everyone scans the QR code.",
          "Agents see the secret word on a 4 by 4 grid. The Mole only sees the grid and must blend in.",
          "Each player gives a short clue. Then the room votes. A split vote lets the Mole escape.",
          "If the Mole is caught, they get 15 seconds to guess the secret word and steal the round.",
          "Play 3 or 5 rounds. Highest score wins the Game Night Cup points."
        ]
      }
    },
    {
      id: "priorities",
      title: "Priorities",
      blurb: "Rank five items. Guess the VIP.",
      players: [3, 10],
      mins: 12,
      href: "companions/priorities/index.html",
      mark: "Rank",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#0c1a1c",
        bgGlow: "#1a4a52",
        bgDeep: "#071012",
        surface: "#143034",
        surface2: "#0f2428",
        ink: "#f4f0e4",
        inkDim: "#c5d4d0",
        accent: "#e8b84a",
        accentHi: "#ffe7a8",
        accentInk: "#1a1408",
        line: "rgba(232, 184, 74, 0.6)",
        danger: "#e07a6a",
        dangerHi: "#ffb4a8",
        bar: "rgba(7, 16, 18, 0.94)",
        barInk: "#e8b84a",
        glow: "rgba(232, 184, 74, 0.35)",
        markFrom: "#1a6a62",
        markTo: "#0c1a1c",
        markInk: "#ffe7a8",
        title: "#ffe7a8",
        focus: "#ffe7a8",
        hot: "#7ad0c8",
        overBg: "#1a3a38",
        overInk: "#f4f0e4",
        bannerBg: "rgba(12, 26, 28, 0.92)",
        themeColor: "#0c1a1c",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #1a6a62 0%, #143034 55%, #0c1a1c 100%)"
      },
      rules: {
        summary: [
          "3 to 10 players. One player is the VIP each round. The VIP rotates.",
          "Five items appear. The VIP ranks them from 1 Love It to 5 Hate It.",
          "Everyone else guesses that same order on their phone, then locks in.",
          "Each exact slot is 1 point. A 5 of 5 is a Perfect sweep.",
          "The host can run one or two rounds per player. Highest score wins."
        ]
      }
    },
    {
      id: "punchline",
      title: "Punchline",
      blurb: "Write the funnier line. The room votes.",
      players: [3, 10],
      mins: 12,
      href: "companions/punchline/index.html",
      mark: "PL",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#16080e",
        bgGlow: "#6a1830",
        bgDeep: "#0c0408",
        surface: "#2a1018",
        surface2: "#1e0c14",
        ink: "#fff6ea",
        inkDim: "#e4c4b0",
        accent: "#f0b429",
        accentHi: "#ffd56a",
        accentInk: "#2a1608",
        line: "rgba(240, 180, 41, 0.55)",
        danger: "#ff7a6a",
        dangerHi: "#ffb3a8",
        bar: "rgba(12, 4, 8, 0.94)",
        barInk: "#f0b429",
        glow: "rgba(240, 180, 41, 0.35)",
        markFrom: "#f0b429",
        markTo: "#6a1830",
        markInk: "#2a1608",
        title: "#ffe7a8",
        focus: "#ffe7a8",
        hot: "#ffe7a8",
        overBg: "#5a1830",
        overInk: "#fff6ea",
        bannerBg: "rgba(22, 8, 14, 0.92)",
        themeColor: "#16080e",
        scheme: "dark",
        motif: "stage",
        cardBg: "linear-gradient(160deg, #6a1830 0%, #2a1018 55%, #16080e 100%)"
      },
      rules: {
        summary: [
          "3 to 10 players. Open Punchline on the TV, or host from a phone. Everyone scans the QR code. The first phone in hosts and still plays.",
          "Rounds 1 and 2: each player gets two prompts and writes a short punchline for each. Every prompt is a head-to-head between two players.",
          "The TV shows one matchup at a time. Everyone else votes for the funnier answer. Authors wait while their lines are up.",
          "Each vote scores. A unanimous vote is a Clean Sweep and pays a bonus.",
          "Round 3, the Closer: everyone gets the same prompt. Vote gold, silver, and bronze for double points. Highest score wins."
        ]
      }
    },
    {
      id: "wtj",
      title: "Who's the Jew?",
      blurb: "Secret roles. Blend in, or spot who doesn't fit.",
      players: [4, 10],
      mins: 15,
      href: "companions/wtj/index.html",
      mark: "?",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#0b1430",
        bgGlow: "#1d3a8a",
        bgDeep: "#060b1c",
        surface: "#16244a",
        surface2: "#101b3a",
        ink: "#f7f0dc",
        inkDim: "#b9c3e0",
        accent: "#f2c14e",
        accentHi: "#ffe7a3",
        accentInk: "#14204a",
        line: "rgba(242, 193, 78, 0.55)",
        danger: "#ef476f",
        dangerHi: "#ff9fb2",
        bar: "rgba(6, 11, 28, 0.94)",
        barInk: "#f2c14e",
        glow: "rgba(242, 193, 78, 0.35)",
        markFrom: "#2a4aa8",
        markTo: "#0e1c4a",
        markInk: "#ffe7a3",
        title: "#ffe7a3",
        focus: "#ffe7a3",
        hot: "#ffe7a3",
        overBg: "#3a3114",
        overInk: "#f7f0dc",
        bannerBg: "rgba(11, 20, 48, 0.92)",
        themeColor: "#0b1430",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #2a4aa8 0%, #1d3a8a 55%, #0b1430 100%)"
      },
      rules: {
        summary: [
          "4 to 10 players. The host picks whether 1 or 2 players are secretly Jewish. Everyone peeks at their own card on their phone: Jewish, or Not Jewish.",
          "Prompts go around the table, like \u201cDescribe your ideal holiday dinner\u201d or \u201cWhat\u2019s your mom\u2019s favorite guilt line?\u201d. The TV shows the prompt, whose turn it is and the timer. Answer out loud.",
          "The Jewish players try to blend in. Everyone else tries to spot them.",
          "After the prompt rounds, everyone votes on their phone for who they think is Jewish. Votes stay hidden until the reveal.",
          "The TV flips every card. The players with the most votes are caught, but a tie at the cut lets them slip away.",
          "Points: 100 for each Jewish player you voted for. A Jewish player who is not caught gets 200."
        ]
      }
    },
    {
      id: "ridgefire",
      title: "Ridgefire",
      blurb: "Co-op run-and-gun. Hold your phone sideways.",
      players: [1, 4],
      mins: 5,
      href: "companions/ridgefire/index.html",
      mark: "RF",
      ready: true,
      category: "game",
      shelf: "action",
      theme: {
        bg: "#070d22",
        bgGlow: "#1b2f63",
        bgDeep: "#04081a",
        surface: "#14234d",
        surface2: "#0e1a3c",
        ink: "#fff6e8",
        inkDim: "#b9c3e0",
        accent: "#ff9f43",
        accentHi: "#ffd9a3",
        accentInk: "#2a1608",
        line: "rgba(255, 176, 82, 0.55)",
        danger: "#f04a3a",
        dangerHi: "#ff9a7a",
        bar: "rgba(4, 8, 26, 0.94)",
        barInk: "#ff9f43",
        glow: "rgba(255, 159, 67, 0.35)",
        markFrom: "#ff6a3d",
        markTo: "#1b2f63",
        markInk: "#fff6e8",
        title: "#ffd9a3",
        focus: "#ffd9a3",
        hot: "#ffd9a3",
        overBg: "#3a1f14",
        overInk: "#fff6e8",
        bannerBg: "rgba(7, 13, 34, 0.92)",
        themeColor: "#070d22",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #1b2f63 0%, #0d1d4a 55%, #070d22 100%)"
      },
      rules: {
        summary: [
          "1 to 4 players on the TV. Each phone is a controller: turn it sideways.",
          "The stick runs and aims. Hold down to lay flat, or to go in a pipe. Hold up at a door. Jump and Fire are on the right.",
          "Lay flat and a straight shot goes over you. You can still fire. Pick a soldier before you start. Walk back for a friend before the ring ends.",
          "Cross the coastal radar ridge at night. Grab the same gun again to level it up. Free a caged buddy for a life.",
          "A hit knocks you down. Touch them before the ring ends and the team keeps that life.",
          "If the ring runs out, the team loses one shared life. An empty pool with nobody left standing ends the run.",
          "The ridge radar walker waits at the end. Shoot its glowing dish to win."
        ]
      }
    },
    {
      id: "spontuneous",
      title: "Spontuneous",
      blurb: "Buzzer, timer, and scores.",
      href: "companions/spontuneous/index.html",
      mark: "Sing",
      icon: "note",
      ready: true,
      category: "companion",
      shelf: "party",
      theme: {
        bg: "#ff8c14",
        bgGlow: "#ffe36b",
        bgDeep: "#ff8c14",
        surface: "#fff7e6",
        surface2: "#fffdf8",
        ink: "#2a1208",
        inkDim: "#5a240c",
        accent: "#6e0e46",
        accentHi: "#ffe36b",
        accentInk: "#fffaf6",
        line: "rgba(42, 18, 8, 0.6)",
        danger: "#6e0c22",
        dangerHi: "#6e0c22",
        bar: "#ffd54a",
        barInk: "#6e0e46",
        glow: "rgba(110, 14, 70, 0.28)",
        markFrom: "#ffe56a",
        markTo: "#ff5c9a",
        markInk: "#2a1208",
        title: "#6e0e46",
        focus: "#2a1208",
        hot: "#9a3412",
        overBg: "#6e0c22",
        overInk: "#fffaf6",
        bannerBg: "#fff3d4",
        themeColor: "#ff8c14",
        scheme: "light",
        motif: "stage",
        cardBg: "linear-gradient(155deg, #ffe36b 0%, #ffb01a 46%, #ff8c14 100%)"
      },
      rules: {
        summary: [
          "Each player writes a few trigger words, each taken from a song they can sing.",
          "The Tunesmith reads one word and starts the timer. The boxed game uses 15 seconds.",
          "Everyone else races to sing any five-word bit of a song that contains that word.",
          "The first person to start singing before time runs out rolls and moves ahead.",
          "If nobody does, the Tunesmith must sing five words with their own word. Success moves them forward. A miss moves them back.",
          "The turn passes to the left. A music-note space means draw a card and do the challenge.",
          "First player to reach the end and finish the final challenge wins."
        ]
      }
    },
    {
      id: "take5",
      title: "Take 5",
      blurb: "Score pad for the card game. Lowest score wins.",
      href: "companions/take5/index.html",
      mark: "66",
      icon: "bull",
      ready: true,
      category: "companion",
      shelf: "strategy",
      menu: false,
      theme: {
        bg: "#f2c431",
        bgGlow: "#ffe98a",
        bgDeep: "#f2c431",
        surface: "#fffdf8",
        surface2: "#fff8ea",
        ink: "#2a120c",
        inkDim: "#5c2a12",
        accent: "#9a0c22",
        accentHi: "#ffd7a8",
        accentInk: "#fff8ee",
        line: "rgba(154, 12, 34, 0.72)",
        danger: "#9a0c22",
        dangerHi: "#9a0c22",
        bar: "#ffe98a",
        barInk: "#9a0c22",
        glow: "rgba(154, 12, 34, 0.22)",
        markFrom: "#fff6e4",
        markTo: "#ffe08a",
        markInk: "#9a0c22",
        title: "#9a0c22",
        focus: "#2a120c",
        hot: "#9a3412",
        overBg: "#9a0c22",
        overInk: "#fff8ee",
        bannerBg: "#fff6dd",
        themeColor: "#f2c431",
        scheme: "light",
        motif: "bull",
        cardBg: "linear-gradient(180deg, #ffe98a 0%, #f2c431 100%)"
      },
      rules: {
        url: "https://blog.amigo-spiele.de/content/ap/rule/04910-GB-AmigoRule.pdf",
        source: "AMIGO"
      }
    },
    {
      id: "codenames",
      title: "Codenames Key",
      blurb: "A random key card for the spymasters.",
      href: "companions/codenames/index.html",
      mark: "Key",
      icon: "grid",
      ready: true,
      category: "companion",
      shelf: "word",
      menu: false,
      theme: {
        scheme: "dark",
        themeColor: "#17141f",
        markFrom: "#e0483e",
        markTo: "#2f6fc4",
        markInk: "#fff8f0",
        cardBg: "linear-gradient(160deg, #6a2438 0%, #262233 52%, #1d2a4a 100%)"
      },
      rules: {
        summary: [
          "Only the two spymasters look at the key. Pass the phone with the cover up.",
          "Hold the cover to peek, or tap Reveal to keep the key open.",
          "The border color is the team that goes first. That team has 9 agents, the other has 8.",
          "Tan squares are bystanders. The black square is the assassin.",
          "Each key has a 4-character code. Type it on a second phone to show the same key.",
          "New key asks first, then deals a fresh card."
        ]
      }
    },
    {
      id: "sevenwonders",
      title: "7 Wonders",
      blurb: "Score sheet with science math.",
      href: "companions/sevenwonders/index.html",
      mark: "7W",
      icon: "pyramid",
      ready: true,
      category: "companion",
      shelf: "strategy",
      theme: {
        scheme: "dark",
        themeColor: "#17141f",
        markFrom: "#f0b45a",
        markTo: "#9a5a1c",
        markInk: "#fff8f0",
        cardBg: "linear-gradient(160deg, #6b4a24 0%, #262233 55%, #1c1829 100%)"
      },
      rules: {
        summary: [
          "Enter each player's points at the end of age III.",
          "Military can be negative. Type the total of your tokens.",
          "Coins: type how many coins you have. Every 3 coins is 1 point.",
          "Science: type how many compasses, gears, and tablets you have. The sheet scores each symbol count squared, plus 7 for every full set of all three.",
          "Most points wins. A tie goes to the player with the most coins."
        ]
      }
    },
    {
      id: "wingspan",
      title: "Wingspan",
      blurb: "End-of-game score sheet.",
      href: "companions/wingspan/index.html",
      mark: "Wing",
      icon: "bird",
      ready: true,
      category: "companion",
      shelf: "strategy",
      theme: {
        scheme: "dark",
        themeColor: "#17141f",
        markFrom: "#7fd1c4",
        markTo: "#2a7a72",
        markInk: "#fff8f0",
        cardBg: "linear-gradient(160deg, #1f5a5c 0%, #262233 55%, #1c1829 100%)"
      },
      rules: {
        summary: [
          "At the end of round 4, enter each player's points.",
          "Birds, bonus cards, and end-of-round goals use the points they earned. Eggs, cached food, and tucked cards are 1 point each.",
          "Turn on an expansion to add its extra scoring. Europe and Asia Flock don't add a new row; their goals still go under Round goals.",
          "Oceania: type spent nectar in each habitat. Most nectar scores 5, second scores 2. Ties split those points and round down. You need at least 1 nectar in that habitat to score.",
          "Asia Duet: type 1 point for each token in your largest group connected by lines on the Duet map.",
          "Americas: add the five hummingbird track scores. Tokens still on start are −3 each.",
          "Most points wins. A tie goes to the player with the most unused food tokens."
        ]
      }
    },
    {
      id: "dice",
      title: "Dice",
      blurb: "Roll any dice.",
      href: "companions/dice/index.html",
      mark: "d20",
      icon: "die",
      ready: true,
      category: "companion",
      shelf: "party",
      theme: {
        bg: "#123d2e",
        bgGlow: "#1f7a52",
        bgDeep: "#08281c",
        surface: "#1a5340",
        surface2: "#0f3d2c",
        ink: "#f6f1e6",
        inkDim: "#d7e2d4",
        accent: "#f2c14b",
        accentHi: "#ffe7a8",
        accentInk: "#24180a",
        line: "#e7c98a",
        danger: "#ff8f86",
        dangerHi: "#ffd2cb",
        bar: "#4a2e18",
        barInk: "#f6e7c4",
        glow: "rgba(242, 193, 75, 0.35)",
        markFrom: "#f4e7c8",
        markTo: "#d7b56a",
        markInk: "#24180a",
        title: "#ffe7a8",
        focus: "#ffe7a8",
        hot: "#ffe7a8",
        overBg: "#6e1e24",
        overInk: "#fff6f4",
        bannerBg: "rgba(8, 40, 28, 0.9)",
        themeColor: "#123d2e",
        scheme: "dark",
        motif: "table",
        cardBg: "linear-gradient(160deg, #1f6a48 0%, #123d2e 58%, #3d2918 100%)"
      },
      rules: {
        summary: [
          "Tap d4, d6, d8, d10, d12, d20, or d100. Tap the same die again to add another, or tap a different one to add it.",
          "You can also type a roll: 2d6, 4d8+3, or 2d6+1d4-1. The + and − buttons change the modifier.",
          "Roll shows every die and the total. Reroll throws that same roll again.",
          "On a single d20, Advantage keeps the higher of two dice and Disadvantage keeps the lower. The modifier is added after.",
          "Recent rolls stay on this phone until you clear them."
        ]
      }
    },
    {
      id: "picker",
      title: "Picker",
      blurb: "First, teams, or a tiebreak.",
      href: "companions/picker/index.html",
      mark: "Pick",
      icon: "pick",
      ready: true,
      category: "companion",
      shelf: "party",
      theme: {
        bg: "#141821",
        bgGlow: "#314863",
        bgDeep: "#0c1016",
        surface: "#1d2633",
        surface2: "#17202c",
        ink: "#f4f7fb",
        inkDim: "#c9d4e0",
        accent: "#8fd4ff",
        accentHi: "#e5f6ff",
        accentInk: "#062033",
        line: "#7eb6d6",
        danger: "#ff8f86",
        dangerHi: "#ffd0cb",
        bar: "#10151c",
        barInk: "#8fd4ff",
        glow: "rgba(143, 212, 255, 0.35)",
        markFrom: "#e5f6ff",
        markTo: "#6ec0e4",
        markInk: "#062033",
        title: "#dff3ff",
        focus: "#e5f6ff",
        hot: "#e5f6ff",
        overBg: "#6e2430",
        overInk: "#fff6f6",
        bannerBg: "rgba(16, 21, 28, 0.92)",
        themeColor: "#141821",
        scheme: "dark",
        cardBg: "linear-gradient(155deg, #2a4560 0%, #1d2633 55%, #15202c 100%)"
      },
      rules: {
        summary: [
          "Type a name and tap Add. A comma adds several at once. Names stay on this phone.",
          "Who goes first picks one name.",
          "Split deals everyone into 2, 3, or 4 teams.",
          "Select two or more names, then Tiebreak picks one of them."
        ]
      }
    },
    {
      id: "dungeons",
      title: "Crypt Quest",
      blurb: "Needs a TV. Created by Caleb",
      players: [1, 8],
      mins: 15,
      href: "companions/dungeons/index.html",
      mark: "CQ",
      ready: true,
      category: "game",
      shelf: "action",
      needsTv: true,
      theme: {
        bg: "#140c1c",
        bgGlow: "#5b2a86",
        bgDeep: "#0c0612",
        surface: "#241430",
        surface2: "#1a0e24",
        ink: "#fff6ea",
        inkDim: "#d9cbb8",
        accent: "#f0c14a",
        accentHi: "#ffe7a8",
        accentInk: "#2a1a06",
        line: "rgba(240, 193, 74, 0.55)",
        danger: "#e23b4a",
        dangerHi: "#ff8a96",
        bar: "rgba(12, 6, 18, 0.94)",
        barInk: "#f0c14a",
        glow: "rgba(240, 193, 74, 0.35)",
        markFrom: "#f0c14a",
        markTo: "#5b2a86",
        markInk: "#2a1a06",
        title: "#ffe7a8",
        focus: "#ffe7a8",
        hot: "#ffe7a8",
        overBg: "#4a1830",
        overInk: "#fff6ea",
        bannerBg: "rgba(20, 12, 28, 0.92)",
        themeColor: "#140c1c",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #6a3a12 0%, #3a2060 48%, #140c1c 100%)"
      },
      rules: {
        summary: [
          "Needs a TV. Open Crypt Quest on the TV first. It shows a room code and a QR code. Phones join that code; they cannot start a room.",
          "Start stays off until a phone is in the room. A 3-2-1 countdown plays, then the monsters move.",
          "Pick a hero: Knight, Mage, Rogue, Cleric, Ranger, or Berserker. You can switch heroes between runs. Move with the stick. Attack and Ability match that hero.",
          "Clear the rooms of cartoon monsters. They poof into smoke. Crates and chests pop into hearts, boots, and stars. The last room is a big floating cartoon head named Lord Grimskull.",
          "Hearts show how you're doing. In a group, a fallen friend becomes a ghost. Stand in the ring to bring them back. Alone, losing your hearts ends the run.",
          "A room expires 12 hours after it was opened."
        ]
      }
    },
    {
      id: "ringout",
      title: "Ring Out",
      blurb: "Dash, bump, and knock rivals out of the ring.",
      players: [2, 8],
      mins: 8,
      href: "companions/ringout/index.html",
      mark: "RO",
      ready: true,
      category: "game",
      shelf: "action",
      needsTv: true,
      theme: {
        bg: "#12080c",
        bgGlow: "#8a2430",
        bgDeep: "#0a0507",
        surface: "#241018",
        surface2: "#1a0c10",
        ink: "#fff4e8",
        inkDim: "#d8c4b4",
        accent: "#f0b429",
        accentHi: "#ffe08a",
        accentInk: "#2a1608",
        line: "rgba(240, 180, 41, 0.55)",
        danger: "#e23b3b",
        dangerHi: "#ff8a7a",
        bar: "rgba(10, 5, 7, 0.94)",
        barInk: "#f0b429",
        glow: "rgba(240, 180, 41, 0.35)",
        markFrom: "#f0b429",
        markTo: "#8a2430",
        markInk: "#2a1608",
        title: "#ffe7b0",
        focus: "#ffe7b0",
        hot: "#ffe7b0",
        overBg: "#4a1820",
        overInk: "#fff4e8",
        bannerBg: "rgba(18, 8, 12, 0.92)",
        themeColor: "#12080c",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #8a2430 0%, #3a1820 55%, #12080c 100%)"
      },
      rules: {
        summary: [
          "Needs a TV. Open Ring Out on the TV first. It shows a room code and a QR code. Phones join that code; they cannot start a room.",
          "Steer with the thumb stick. Tap DASH to ram rivals. Knock them out of the shrinking ring.",
          "Best of 5 short rounds. Five arenas rotate: stone, ice, crumbling tiles, pinball bumpers, and meteor lava.",
          "Walk over glowing orbs for Heavy Weight, Turbo Dash, or Shockwave. The leader wears a crown.",
          "Turn on AI Bots on the TV if you want to play with one or two phones. A room expires 12 hours after it was opened."
        ]
      }
    },
    {
      id: "roadtrip",
      title: "Road Trip",
      blurb: "The car reads it. Tap your answer.",
      players: [1, 8],
      mins: 15,
      href: "companions/roadtrip/index.html",
      mark: "Go",
      icon: "tv",
      ready: true,
      needsTv: true,
      category: "game",
      shelf: "trivia",
      theme: {
        bg: "#0c1220",
        surface: "#172033",
        ink: "#f4f7ff",
        title: "#ffe56a",
        accent: "#ffe56a",
        accentInk: "#1a1408",
        overBg: "#1a1408",
        overInk: "#fff6ea",
        scheme: "dark",
        themeColor: "#0c1220",
        markFrom: "#ffb020",
        markTo: "#142033",
        markInk: "#1a1408",
        cardBg: "linear-gradient(160deg, #24365c 0%, #121a2c 55%, #0c1220 100%)"
      },
      rules: {
        summary: [
          "Open Road Trip on the car screen. It shows a room code and a QR code.",
          "Phones join that code. The car reads each question out loud.",
          "Everyone taps an answer. The driver says theirs, and one passenger taps Answer for the driver.",
          "While the car is moving, the screen shows scores. Parked shows the question.",
          "A right answer is 100 points. The high score at the end wins."
        ]
      }
    },
    {
      id: "vault",
      title: "Vault Heist",
      blurb: "Push your luck across 5 vaults. Split the gold, bail before a second trap, and steal relics solo.",
      players: [2, 10],
      mins: 12,
      href: "companions/vault/index.html",
      mark: "VH",
      icon: "tv",
      ready: true,
      needsTv: true,
      category: "game",
      shelf: "strategy",
      theme: {
        bg: "#0d0f14",
        bgGlow: "#262012",
        bgDeep: "#07080b",
        surface: "#171b24",
        surface2: "#10131b",
        ink: "#f4efe6",
        inkDim: "#b7c0d1",
        accent: "#e8b84a",
        accentHi: "#ffe399",
        accentInk: "#0d0f14",
        line: "rgba(232, 184, 74, 0.45)",
        danger: "#ff4d5a",
        dangerHi: "#ff8a93",
        bar: "rgba(13, 15, 20, 0.94)",
        barInk: "#e8b84a",
        glow: "rgba(232, 184, 74, 0.35)",
        markFrom: "#e8b84a",
        markTo: "#8a6214",
        markInk: "#0d0f14",
        title: "#ffe399",
        themeColor: "#0d0f14",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #252015 0%, #141822 58%, #0d0f14 100%)"
      },
      rules: {
        summary: [
          "Crack 5 high-security vaults. Each step flips a Loot, Relic, or Trap card on the TV.",
          "Loot splits evenly among everyone still inside; leftovers drop to the Vault Floor.",
          "Secretly tap STAY or BAIL on your phone. Bailers bank their bag plus an equal split of floor loot.",
          "Relics are claimed only if a single player bails alone.",
          "Hit a second matching trap in the same vault and everyone still inside busts and loses their unbanked bag."
        ]
      }
    },
    {
      id: "blitz",
      title: "Letter Blitz",
      blurb: "Roll a letter, beat the clock, cancel duplicates.",
      players: [2, 10],
      mins: 10,
      href: "companions/blitz/index.html",
      mark: "LB",
      icon: "tv",
      ready: true,
      needsTv: true,
      category: "game",
      shelf: "word",
      theme: {
        bg: "#0d111a",
        bgGlow: "#2a2412",
        bgDeep: "#070a10",
        surface: "#182033",
        surface2: "#131a2a",
        ink: "#ffffff",
        inkDim: "#c9d2e3",
        accent: "#f5b82e",
        accentHi: "#ffe08a",
        accentInk: "#0d111a",
        line: "rgba(245, 184, 46, 0.45)",
        danger: "#ff5a5f",
        dangerHi: "#ff8a8e",
        bar: "rgba(13, 17, 26, 0.94)",
        barInk: "#f5b82e",
        glow: "rgba(245, 184, 46, 0.35)",
        markFrom: "#f5b82e",
        markTo: "#b97f0c",
        markInk: "#0d111a",
        title: "#ffe08a",
        themeColor: "#0d111a",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #2a2412 0%, #182033 58%, #0d111a 100%)"
      },
      rules: {
        summary: [
          "3 rounds. Each round the TV rolls a letter and shows 5 categories.",
          "Write one answer per category on your phone in 60 seconds. Every answer must start with the letter.",
          "A unique answer scores +1. An alliteration like Spicy Salsa scores +2.",
          "If two or more players write the same answer, it is a DUPE and scores 0.",
          "Think an answer is sketchy? Tap Challenge and the room votes ALLOW or REJECT."
        ]
      }
    },
    {
      id: "survey",
      title: "Survey Showdown",
      blurb: "Buzz in, fill the board, steal the bank.",
      players: [2, 10],
      mins: 20,
      href: "companions/survey/index.html",
      mark: "100",
      icon: "tv",
      ready: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#071433",
        bgGlow: "#1a3f8a",
        bgDeep: "#040b1c",
        surface: "#10244f",
        surface2: "#0c1c40",
        ink: "#f7f1d8",
        inkDim: "#d5def0",
        accent: "#f0c14a",
        accentHi: "#ffe08a",
        accentInk: "#1a1408",
        line: "rgba(240, 193, 74, 0.6)",
        danger: "#e23b3b",
        dangerHi: "#ff8a7a",
        bar: "rgba(7, 20, 51, 0.94)",
        barInk: "#f0c14a",
        glow: "rgba(240, 193, 74, 0.35)",
        markFrom: "#1a3f8a",
        markTo: "#0c2a62",
        markInk: "#ffe08a",
        title: "#ffe08a",
        focus: "#ffe08a",
        hot: "#ffe08a",
        overBg: "#5a1830",
        overInk: "#f7f1d8",
        bannerBg: "rgba(7, 20, 51, 0.92)",
        themeColor: "#071433",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #f0c14a 0%, #1a3f8a 55%, #071433 100%)"
      },
      rules: {
        summary: [
          "Two teams. Gold vs Blue. Tap a name in the lobby to switch sides.",
          "Face-off: buzz in and type an answer. The top survey answer wins control.",
          "The controlling team fills the board. Three misses and the other team can steal.",
          "Answers are auto-judged. The host only starts and advances the show.",
          "Fast Money: five quick prompts. Hit 200 for the jackpot."
        ]
      }
    },
    {
      id: "wagers",
      title: "Bet the Board",
      blurb: "Guess the number, then bet the felt. Closest without going over wins.",
      players: [3, 10],
      mins: 15,
      href: "companions/wagers/index.html",
      mark: "BB",
      icon: "tv",
      ready: true,
      needsTv: true,
      category: "game",
      shelf: "party",
      theme: {
        bg: "#071428",
        bgGlow: "#0a4d2c",
        bgDeep: "#040c18",
        surface: "#0c2340",
        surface2: "#0a1c33",
        ink: "#fff6dc",
        inkDim: "#d7e4f5",
        accent: "#f5c518",
        accentHi: "#ffe58a",
        accentInk: "#1a1408",
        line: "rgba(245, 197, 24, 0.5)",
        danger: "#ff6b6b",
        dangerHi: "#ffb4b4",
        bar: "rgba(7, 20, 40, 0.94)",
        barInk: "#f5c518",
        glow: "rgba(245, 197, 24, 0.35)",
        markFrom: "#f5c518",
        markTo: "#0a4d2c",
        markInk: "#1a1408",
        title: "#ffe58a",
        themeColor: "#071428",
        scheme: "dark",
        cardBg: "linear-gradient(160deg, #0a4d2c 0%, #0c2340 58%, #071428 100%)"
      },
      rules: {
        summary: [
          "Each round the TV asks a number question. Secretly lock your guess on your phone.",
          "Guesses line up low to high on the casino felt. Matching guesses share a slot.",
          "Place two chips. Center slots pay 2:1; outer slots pay more. Smaller than all pays 6:1.",
          "The winning guess is the closest without going over. If every guess went over, Smaller than all wins.",
          "Writers of the winning guess earn a Closest Guess Bonus. The final round can Double-Down your stack."
        ]
      }
    },
    {
      id: "timer",
      title: "Timer",
      blurb: "A countdown.",
      href: "companions/timer/index.html",
      mark: "1:00",
      icon: "clock",
      ready: true,
      category: "companion",
      shelf: "party",
      menu: false,
      theme: {
        bg: "#1a1630",
        accent: "#ffb45a",
        accentHi: "#ffe0b0",
        accentInk: "#2a1608",
        themeColor: "#1a1630",
        scheme: "dark",
        title: "#ffe0b0"
      }
    },
    {
      id: "score",
      title: "Score",
      blurb: "Keep a tally.",
      href: "companions/score/index.html",
      mark: "+1",
      icon: "score",
      ready: true,
      category: "companion",
      shelf: "party",
      menu: false,
      theme: {
        bg: "#14241c",
        accent: "#7be0a8",
        accentHi: "#d6ffe8",
        accentInk: "#0b1c14",
        themeColor: "#14241c",
        scheme: "dark",
        title: "#d6ffe8"
      }
    }
  ]
};

/* Join routing: send a typed code to the matching companion, never a
   fallback buzzer screen. Used by the home Join box (via the room page)
   and by every game's own join field.
   Order is the home list and the TV picker. Helpers that are not tiles
   stay at the end. */
window.HUB.GAMES = ["trivia", "roadtrip", "quiz", "pursuit", "likely", "fibhunt", "wheel", "close", "survey", "charades", "dialin", "doodle", "punchline", "priorities", "mole", "wtj", "ridgefire", "blockbuster", "take5tv", "vault", "blitz", "wagers", "words", "halls", "dungeons", "ringout", "buzzer", "spontuneous", "lobby"];
window.HUB.hop = function (game, href, code, name, emu) {
  var list = window.HUB.GAMES;
  if (!game || list.indexOf(game) === -1) return "";
  var here = (document.body && document.body.getAttribute("data-companion")) || "";
  if (here === game) return "";
  try {
    var url = new URL(href);
    var path = url.pathname;
    var cut = path.lastIndexOf("/companions/");
    var root = cut === -1 ? path.replace(/[^/]+$/, "") : path.slice(0, cut + 1);
    url.pathname = root + "companions/" + game + "/index.html";
    url.search = "";
    url.hash = "";
    if (code) url.searchParams.set("room", code);
    if (name) url.searchParams.set("name", name);
    if (emu) url.searchParams.set("emu", "1");
    return url.href;
  } catch (e) { return ""; }
};
