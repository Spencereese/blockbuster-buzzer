<cursor_untrusted_data_1337 source="CallDynamicTool">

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
      "note", "bull", "buzz", "die", "pick", "grid", "pyramid", "bird", "tv", "hall", "wheel", or "gauge" (otherwise the card shows mark text).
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
  version: "2.106.0",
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
[... lines 92-1019 omitted (928 lines, 35449 bytes; the full text is 1083 lines, 41344 bytes). Full text: /cursor/stores/user/grok-bot/agents/bc24c4c8-9bd7-46cf-8168-8ed7dfd12a6c/assets/01M9R5P58VMR6EBF1XNGK5DNS6.txt. To see more, Read that file with offset 92 and limit 928, or Read /cursor/stores/user/grok-bot/agents/bc24c4c8-9bd7-46cf-8168-8ed7dfd12a6c/assets/01M9R5P58VMR6EBF1XNGK5DNS6.txt#find=<text> to find where a string appears; grep -n on it with Shell also works; fetch only the part you need, in the same step as your next tool call if you can. ...]
      mark: "1:00",
      icon: "clock",
      ready: true,
      category: "companion",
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
window.HUB.GAMES = ["trivia", "wheel", "close", "charades", "doodle", "wtj", "ridgefire", "blockbuster", "take5tv", "words", "halls", "dungeons", "buzzer", "spontuneous", "lobby"];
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


</cursor_untrusted_data_1337>