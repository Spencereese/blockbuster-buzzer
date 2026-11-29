# Game Night

Table companions in one phone app: the Blockbuster buzzer, a Spontuneous timer, and a Take 5 / 6 nimmt! score pad. The menu, settings, and feedback share a game-night look. Each game brings its own colors from `theme` in `registry.js`.

Live app (after this is merged to `main`): https://spencereese.github.io/blockbuster-buzzer/

Open that link on a phone, then add it to the home screen for a full-screen app.

## Add a companion

Each game is a folder plus one entry in `registry.js`.

1. Create `companions/<id>/index.html`.
2. Link **Menu** to `../../index.html` and **Feedback** to `../../feedback.html?companion=<id>`.
3. Put `data-companion="<id>"` on `<body>`, then load `../../registry.js` and `../../theme.js` before the rest of the page.
4. Append an entry in `registry.js` (`title`, `blurb`, `href`, `mark`, `theme`, and `rules`). `icon` can be `clapper`, `note`, or `bull`. `theme.motif` can be `film`, `stage`, or `bull`.
5. Put `rules.url` when the publisher has a rules page or PDF. Otherwise put `rules.summary` (short lines) and `rules.note`.
6. Add the new files to `ASSETS` in `sw.js`. Text on the theme background needs 4.5:1 contrast. `accentInk` on `accent` needs 4.5:1.

Paths stay relative so the site works under `/blockbuster-buzzer/`.

## Feedback

Feedback opens the phone's email app. The note goes to the address in `registry.js`. Feedback itself is not stored on a server. The subject looks like `[Feedback][Bug] first words of the message`, and the body includes the companion, page, and app version.

The gear on the home screen sets buzzer and countdown volume, or quiet mode (vibration and a screen flash, no tone). That choice is saved on the phone. It does not turn down music playing through a speaker.

## Buzzer Room

Buzzer Room is the phones-as-buzzers companion. The host opens a room and gets a 4-letter code. Each player joins with that code and a name. Buzz order comes from Firebase Realtime Database server timestamps, not the phone's clock. The host screen shows who was first, the order, the millisecond gaps, the joined players, and a shared scoreboard (add, subtract, undo). Lock holds the buzzers. Reset arms the next round.

The Blockbuster buzzer card is unchanged and still runs on one phone.

Room records store a `createdAt`. When the host phone creates another room, it deletes rooms older than 12 hours. The web config for Anonymous Auth and Realtime Database lives in `companions/room/app.js`.

## Shipping an update

Installed phones keep a cached copy. On every release:

   1. Change `CACHE` in `sw.js` to a new name (`blockbuster-hub-v4` → `blockbuster-hub-v5`). Do not reuse a name.
2. Add any new files to `ASSETS` in `sw.js`.
3. Bump `version` in `registry.js` so feedback mail shows the new version.

The new service worker deletes older caches, calls `skipWaiting` and `clients.claim`, and the page reloads once. HTML is fetched network-first, so the first open after a deploy picks up the new shell. A short "Updated" toast confirms the reload.
