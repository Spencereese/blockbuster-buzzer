/* Blockbuster companion registry.
   Add a game:
   1. Create companions/<id>/index.html (and its script).
   2. Link Menu to ../../index.html and Feedback to
      ../../feedback.html?companion=<id>
   3. Append an entry here. Paths are relative to the site root
      so the app works under /blockbuster-buzzer/.
   4. Add every new file to ASSETS in sw.js and bump CACHE
      (see the comment at the top of sw.js). Also bump version below.
   rules:
   - url: publisher rules page or PDF. The card "?" opens it in a new tab.
   - summary: short lines used when url is omitted.
   - note: one line shown under an in-app summary.
*/
window.HUB = {
  version: "2.0.0",
  feedbackEmail: "spencer-reese21-szdk6e+feedback@mail.grokbot.com",
  companions: [
    {
      id: "buzzer",
      title: "Blockbuster Buzzer",
      blurb: "Full-screen buzzer and timer for head-to-head and the movie round.",
      href: "companions/buzzer/index.html",
      mark: "Buzz",
      ready: true,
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
      ready: true,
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
      ready: true,
      rules: {
        url: "https://blog.amigo-spiele.de/content/ap/rule/04910-GB-AmigoRule.pdf",
        source: "AMIGO"
      }
    }
  ]
};
