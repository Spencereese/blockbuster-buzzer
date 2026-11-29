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
      "note", or "bull" (otherwise the card shows mark text).
      To add an icon, draw it in hub.js ICONS.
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
   Text on bg/surface needs 4.5:1. accentInk on accent needs 4.5:1.
   Borders (line) need about 3:1 against the surface behind them.
*/
window.HUB = {
  version: "2.1.0",
  feedbackEmail: "spencer-reese21-szdk6e+feedback@mail.grokbot.com",
  companions: [
    {
      id: "buzzer",
      title: "Blockbuster Buzzer",
      blurb: "Full-screen buzzer and timer for head-to-head and the movie round.",
      href: "companions/buzzer/index.html",
      mark: "Buzz",
      icon: "clapper",
      ready: true,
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
        ],
        note: "Short summary for the table. Big Potato and Spin Master do not publish a Blockbuster rules page."
      }
    },
    {
      id: "spontuneous",
      title: "Spontuneous",
      blurb: "Song-round buzzer, countdown, and team scores.",
      href: "companions/spontuneous/index.html",
      mark: "Sing",
      icon: "note",
      ready: true,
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
        ],
        note: "Short summary for the table. Spontuneous Games does not publish a rules page."
      }
    },
    {
      id: "take5",
      title: "Take 5",
      blurb: "6 nimmt! bull-head totals. Lowest score wins.",
      href: "companions/take5/index.html",
      mark: "66",
      icon: "bull",
      ready: true,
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
    }
  ]
};
