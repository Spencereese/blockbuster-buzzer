# Couch-night harness

Full lineup play-through for Game Night Hub. Discovers games from `registry.js`, so a newly added title fails until it is on the home menu, on the TV picker (when the picker starts it), and has an adapter.

## Commands

Install once (Playwright + Firebase tools; Chrome or Chromium must be installed):

```
npm install --no-save playwright firebase-tools@13.29.1
```

Fast hub-wiring smoke (also run by `node scripts/preflight.js`):

```
node scripts/couch-night/run.js --smoke
```

Full couch-night suite (starts the Firebase Auth and Database emulators on 9099 and 9000):

```
node scripts/couch-night/run.js
```

One game:

```
node scripts/couch-night/run.js --game dungeons
node scripts/couch-night/run.js --game halls
node scripts/couch-night/run.js --game dialin
node scripts/couch-night/run.js --game codenames
node scripts/couch-night/run.js --game spontuneous
```

The suite uses `?emu=1` on localhost. It does not talk to production Firebase.

## Add a game adapter

1. Register the game in `registry.js` and put it on `HOME_GAMES` in `hub.js`. If the TV can start it, add it to `START` in `tv-picker.js` and `HUB.GAMES`.
2. Open `scripts/couch-night/adapters.js` and add an entry whose key is the registry id.
3. Reuse `playStandard` when the game has a TV room, a join form, a Start button, and a short first-round action. Write a `playX(session)` helper for the first round.
4. Cover pass-and-play on the same adapter when the game has it (see Dial In).
5. Run `node scripts/couch-night/run.js --game <id>` until it is green.

A missing adapter fails the suite on purpose. Helpers (dice, timer, score, picker, and the other board tools) get a lighter smoke path automatically from the registry.

Board-game helpers and retired URLs that are not TV room games still get a `--game` adapter: `codenames` (shared key code on two phones), `spontuneous` (timer, scores, and a hosted buzzer room), `sneak` (old URL returns home), and `trivwheel` (old URL opens Trivia Night).

Epstein Dungeons lives in `companions/dungeons/` (Dungeon Dev). Wild Halls lives in `companions/halls/` (Creature Gyms Dev). The harness drives those games; it does not redesign them.
