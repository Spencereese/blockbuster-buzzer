# Blockbuster

Game companions for the Hollywood party table: the Blockbuster buzzer, a Spontuneous timer, and a Take 5 / 6 nimmt! score pad.

Live app (after this is merged to `main`): https://spencereese.github.io/blockbuster-buzzer/

Open that link on a phone, then add it to the home screen for a full-screen app.

## Add a companion

Each game is a folder plus one entry in `registry.js`.

1. Create `companions/<id>/index.html`.
2. Link **Menu** to `../../index.html` and **Feedback** to `../../feedback.html?companion=<id>`.
3. Append an entry in `registry.js` (`title`, `blurb`, `href`, `mark`, and `rules`).
4. Put `rules.url` when the publisher has a rules page or PDF. Otherwise put `rules.summary` (short lines) and `rules.note`.
5. Add the new files to `ASSETS` in `sw.js`.

Paths stay relative so the site works under `/blockbuster-buzzer/`.

## Feedback

Feedback opens the phone's email app. The note goes to the address in `registry.js`. There is no server and no API key. The subject looks like `[Feedback][Bug] first words of the message`, and the body includes the companion, page, and app version.

The gear on the home screen sets buzzer and countdown volume, or quiet mode (vibration and a screen flash, no tone). That choice is saved on the phone. It does not turn down music playing through a speaker.

## Shipping an update

Installed phones keep a cached copy. On every release:

1. Change `CACHE` in `sw.js` to a new name (`blockbuster-hub-v2` → `blockbuster-hub-v3`). Do not reuse a name.
2. Add any new files to `ASSETS` in `sw.js`.
3. Bump `version` in `registry.js` so feedback mail shows the new version.

The new service worker deletes older caches, calls `skipWaiting` and `clients.claim`, and the page reloads once. HTML is fetched network-first, so the first open after a deploy picks up the new shell. A short "Updated" toast confirms the reload.
