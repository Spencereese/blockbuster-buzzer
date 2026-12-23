# Game Night

Table companions in one phone app: the Blockbuster buzzer, a Spontuneous timer, a Take 5 / 6 nimmt! score pad, a dice tray, and a name picker. The menu, settings, and feedback share a game-night look. Each game brings its own colors from `theme` in `registry.js`.

Live app (after this is merged to `main`): https://spencereese.github.io/blockbuster-buzzer/

Open that link on a phone, then add it to the home screen for a full-screen app.

## Add a companion

Each game is a folder plus one entry in `registry.js`.

1. Create `companions/<id>/index.html`.
2. Use the shared header: a home icon linking to `../../index.html`, the game title, a `?` button (`id="open-rules"`), and a feedback icon linking to `../../feedback.html?companion=<id>`. Load `../../chrome.js` so `?` opens the rules.
3. Put `data-companion="<id>"` on `<body>`, then load `../../registry.js` and `../../theme.js` before the rest of the page.
4. Append an entry in `registry.js` (`title`, `blurb`, `href`, `mark`, `theme`, and `rules`). `icon` can be `clapper`, `note`, `bull`, `buzz`, `die`, or `pick`. `theme.motif` can be `film`, `stage`, `bull`, or `table`. Set `menu: false` to keep a companion off the home list while its route still works. Keep the home-card blurb to one short line.
5. Put `rules.url` when the publisher has a rules page or PDF. Otherwise put `rules.summary` (short lines) and `rules.note`.
6. Add the new files to `ASSETS` in `sw.js`. Text on the theme background needs 4.5:1 contrast. `accentInk` on `accent` needs 4.5:1.

Paths stay relative so the site works under `/blockbuster-buzzer/`.

## Feedback

Feedback opens the phone's email app. The note goes to the address in `registry.js`. Feedback itself is not stored on a server. The subject looks like `[Feedback][Bug] first words of the message`, and the body includes the companion, page, and app version.

The gear on the home screen sets buzzer, countdown, and dice volume, or quiet mode (vibration and a screen flash, no tone). That choice is saved on the phone. It does not turn down music playing through a speaker.

## Host and join

Blockbuster and Spontuneous have a **Host** button in the header. It opens a lobby with a 4-letter room code and the players who have joined. **Start** begins the round: buzz order, the shared countdown, and scores. Leaving the lobby returns to the one-phone screen.

Other people tap **Join** on the home menu and enter that code and a name. They land in that game's colors. Older room links still work, including `companions/room/index.html?room=CODE`.

Buzz order comes from Firebase Realtime Database server timestamps, not the device clock. The host can lock the buzzers and reset the next round. Scores are on a shared board (add, subtract, undo).

The shared countdown is 10, 30, or 60 seconds, or a custom length. `endsAt` is the server clock (`Date.now` plus `.info/serverTimeOffset`). The last five seconds flash and vibrate, with a buzz at zero. Quiet mode skips the tone. The host can pause or cancel.

Room records store a `createdAt` and a `game` (`buzzer` or `spontuneous`). When a host creates another room, rooms older than 12 hours are deleted. The web config for Anonymous Auth and Realtime Database lives in `companions/room/app.js`.

## Picker

Picker remembers the last list of names on the phone. Who goes first, Split into teams (2–4), and Tiebreak (checked names) each use `crypto.getRandomValues`.

## Dice

Dice is a general tray: d4, d6, d8, d10, d12, d20, and d100, several dice at once, a modifier, and typed notation such as `2d6` or `4d8+3`. A single d20 can use advantage or disadvantage. Each face uses `crypto.getRandomValues`. Recent rolls stay in `localStorage` until cleared. The roll sound follows the same volume and quiet setting as the buzzers.

## Accounts and stats

Everyone still opens the app as a guest. The round icon by the gear on the home screen opens Profile, where the display name is edited. That name is the one Join fills in. Stats live on the Profile page. Sign-in is offered only there, on the Stats screen, and it can be dismissed for the visit.

Stats are stored on the phone first, then copied to the Firebase account when the phone is online. Google and Apple both link the guest account. Apple stays switched off until `APPLE_SIGNIN_ENABLED` in `auth.js` is `true`.

## Wild Halls

A co-op party game for 2 to 6 players. On the TV\'s browser, open `halls.html`. It opens a room with a code and a QR code. Phones join; the first one in hosts and also plays (if the host drops, another phone takes over). Catch 40 original creatures with phone minigames, vote on a branching route, and beat up to six hall keepers. The host phone runs the game engine (`companions/halls/engine.js`) and writes one state blob; the TV and other phones only show it. Creature art is drawn in code (`companions/halls/art.js`).

## Wheel of Misfortune

A Wheel of Fortune-style party game for 2 to 8 players, 3 rounds. Host from the phone (Show on TV or Cast pairs a TV), or open `companions/wheel/tv.html` on the TV's browser for a room code and QR code. Spin for cash, call consonants, buy vowels for $250 and solve. Besides Bankrupt and Lose a Turn, three Misfortune wedges shake things up: Swap Meet, Gift Card and Spoiler. Like Wild Halls, the host phone runs the rules (`companions/wheel/engine.js`, ES5 so the TV can draw the board and wheel too) and writes one state blob to `rooms/{code}/wheel/s`; other phones send moves to `wheel/in/{uid}`. The puzzle bank is `companions/wheel/puzzles.js`. When a phone pairs a wheel room to `tv.html` (Cast receiver, AirPlay, Fire TV), `tv.html` hands off to the wheel TV page and keeps `?via`.

## Close Enough

A weird-numbers game for 2 to 10 players. The TV asks a number question (how many teeth does a snail have?). Everyone locks a hidden guess on their phone before the timer runs out, and the closest guess without going over wins. Twists (on by default, toggle in the gear): Range Bet rounds, Higher or Lower chains, a one-per-game fake-tip card, and a Showcase finale for the top two. Packs live in `companions/close/packs.js` with a source note for each fact; the Your Family pack has players answer about themselves. Open `companions/close/tv.html` on the TV, or pick it from the TV menu. The rules are in `companions/close/engine.js` (ES5). There is no host loop: the TV or any phone advances `rooms/{code}/close/g` in a transaction, so a phone going to sleep never stalls the game. Guesses go to `close/in/{uid}` and fake tips to `close/sab/{uid}`.

## Shipping an update

Installed phones keep a cached copy. On every release:

1. Change `CACHE` in `sw.js` to a new name (`blockbuster-hub-v10` → `blockbuster-hub-v11`). Do not reuse a name.
2. Add any new files to `ASSETS` in `sw.js`.
3. Bump `version` in `registry.js` so feedback mail shows the new version.

The new service worker deletes older caches, calls `skipWaiting` and `clients.claim`, and the page reloads once. HTML is fetched network-first, so the first open after a deploy picks up the new shell. A short "Updated" toast confirms the reload.

## Preflight

Before a merge, run `node scripts/preflight.js` (or `npm run preflight`). It runs `node tools/menu-kit-test.js`, `node tools/check-packs.js`, `node tools/close-fmt-test.js`, `node tools/close-hilo-test.js`, and `node tools/check-syntax.js`, then checks `sw.js` `ASSETS`, `HUB.version` together with `CACHE`, registry fields and contrast, HTML paths, join routing, and JavaScript syntax.

`node scripts/preflight.js --smoke` also loads the home page, the TV picker, and the menu games in headless Chrome at phone size (390×844) and TV size (1280×720). Chrome is only needed for `--smoke`. See `scripts/README.md`.

The default preflight also runs the couch-night hub-wiring smoke (`node scripts/couch-night/run.js --smoke`). That pass fails if a registry game is missing from the home menu or the TV picker. The full couch-night suite is `node scripts/couch-night/run.js`. It starts the local Firebase emulators, opens a TV room for every game, joins phones, plays a round, and quits. Add a game adapter in `scripts/couch-night/adapters.js`. See `scripts/couch-night/README.md`.

## Game menus

The home and the TV picker work like a console game menu. Each game has a looping animated teaser and a three-picture "how to play" strip, with almost no words. The teasers are the TV picker art (`tools/picker-art/art.html`) redrawn as layered SVG scenes in `gn-teaser.js` (same gradients, rays, glows, cards and gold), and `gn-teaser.css` animates the layers with transform and opacity only. Lettering is outlines from `gn-glyphs.js` (`python3 tools/gen-glyphs.py`), so no fonts load. The how-to pictures are small drawn stickers in each game's colors. There are no emoji glyphs anywhere; `node tools/menu-kit-test.js` checks that.

- **Phone home** (`index.html`, `hub.js`, `gn-menu.css`): one big teaser card per game with players and minutes as icon chips. A tap opens `menu.html?g=<id>`.
- **Phone game menu** (`menu.html`, `menu.js`): the teaser, then a big icon list: Play, How to play (three pictures), Sound (Quiet mode) and Back. Play opens the same page the home tile used to open. Touch, or arrows, Enter and Escape on a keyboard. Every move ticks, and Quiet mode silences it.
- **TV picker** (`tv-picker.html`, `tv-picker.js`): the focused game's teaser plays behind the hero. OK on a game opens its menu: Play, Favorite, How to play (the pictures show while it is focused) and Back. The remote and the host phone's lobby remote use the same key path. `GnPicker.play(id)` still starts a game directly.

To add a game to the menus, add a scene, a crop, steps and a META entry in `gn-teaser.js`, then run `node tools/menu-kit-test.js`.
