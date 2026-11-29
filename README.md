# Game Night

Table companions in one phone app: the Blockbuster buzzer, a Spontuneous timer, a Take 5 / 6 nimmt! score pad, and a dice tray. The menu, settings, and feedback share a game-night look. Each game brings its own colors from `theme` in `registry.js`.

Live app (after this is merged to `main`): https://spencereese.github.io/blockbuster-buzzer/

Open that link on a phone, then add it to the home screen for a full-screen app.

## Add a companion

Each game is a folder plus one entry in `registry.js`.

1. Create `companions/<id>/index.html`.
2. Link **Menu** to `../../index.html` and **Feedback** to `../../feedback.html?companion=<id>`.
3. Put `data-companion="<id>"` on `<body>`, then load `../../registry.js` and `../../theme.js` before the rest of the page.
4. Append an entry in `registry.js` (`title`, `blurb`, `href`, `mark`, `theme`, and `rules`). `icon` can be `clapper`, `note`, `bull`, `buzz`, or `die`. `theme.motif` can be `film`, `stage`, `bull`, or `table`. Set `menu: false` to keep a companion off the home list while its route still works.
5. Put `rules.url` when the publisher has a rules page or PDF. Otherwise put `rules.summary` (short lines) and `rules.note`.
6. Add the new files to `ASSETS` in `sw.js`. Text on the theme background needs 4.5:1 contrast. `accentInk` on `accent` needs 4.5:1.

Paths stay relative so the site works under `/blockbuster-buzzer/`.

## Feedback

Feedback opens the phone's email app. The note goes to the address in `registry.js`. Feedback itself is not stored on a server. The subject looks like `[Feedback][Bug] first words of the message`, and the body includes the companion, page, and app version.

The gear on the home screen sets buzzer, countdown, and dice volume, or quiet mode (vibration and a screen flash, no tone). That choice is saved on the phone. It does not turn down music playing through a speaker.

## Play with phones

Blockbuster and Spontuneous each have **Play with phones**. That opens the buzzer-room host and join flow in the game's own colors: navy and gold for Blockbuster, orange and yellow with berry controls for Spontuneous. The room stores `game` as `buzzer` or `spontuneous`. A player who joins, including from the old room link, sees that theme.

On Spontuneous the countdown and the team scores stay on the page with the phone controls. Hide collapses the phone panel to a one-line status so the timer is easy to reach. The one-phone buzz button on each game is unchanged.

The home menu no longer shows a Buzzer Room card. `companions/room/index.html` still opens for old links, including `?game=buzzer` or `?game=spontuneous`.

Buzz order comes from Firebase Realtime Database server timestamps, not the phone's clock. The host screen shows who was first, the order, the millisecond gaps, the joined players, and a shared scoreboard (add, subtract, undo). Lock holds the buzzers. Reset arms the next round.

Room records store a `createdAt` and a `game`. When the host phone creates another room, it deletes rooms older than 12 hours. The web config for Anonymous Auth and Realtime Database lives in `companions/room/app.js`.

## Dice

Dice is a general tray: d4, d6, d8, d10, d12, d20, and d100, several dice at once, a modifier, and typed notation such as `2d6` or `4d8+3`. A single d20 can use advantage or disadvantage. Each face uses `crypto.getRandomValues`. Recent rolls stay in `localStorage` until cleared. The roll sound follows the same volume and quiet setting as the buzzers.

## Shipping an update

Installed phones keep a cached copy. On every release:

1. Change `CACHE` in `sw.js` to a new name (`blockbuster-hub-v5` → `blockbuster-hub-v6`). Do not reuse a name.
2. Add any new files to `ASSETS` in `sw.js`.
3. Bump `version` in `registry.js` so feedback mail shows the new version.

The new service worker deletes older caches, calls `skipWaiting` and `clients.claim`, and the page reloads once. HTML is fetched network-first, so the first open after a deploy picks up the new shell. A short "Updated" toast confirms the reload.
