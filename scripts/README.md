# Preflight

`node scripts/preflight.js` is the release check for Game Night Hub. It finishes in a few seconds and does not install anything. `npm run preflight` is the same command.

```
node scripts/preflight.js
node scripts/preflight.js --smoke
node scripts/preflight.js --self-test
```

`--smoke` starts a local static server and loads `index.html`, `tv-picker.html`, and the menu games in headless Chrome at 390×844 and 1280×720. It fails on an uncaught page error or a 404 for a same-origin file. Screenshots and a contact sheet go to a temp directory (override with `--smoke-out <dir>`). Chrome or Chromium has to be installed (`CHROME_PATH` if it is not on `PATH`). The fast command does not need a browser.

`--self-test` builds tiny fixtures and checks that a broken asset list, version, registry entry, path, join route, and syntax error each fail. The default run includes this too.

The default run also shells `node scripts/couch-night/run.js --smoke`. That headless Chrome pass opens the home menu and the TV picker and fails if a registry game is missing from either list. The full couch-night play-through is `node scripts/couch-night/run.js` (see `scripts/couch-night/README.md`).

## What it checks

- `tools/menu-kit-test.js`, `tools/check-packs.js`, `tools/close-fmt-test.js`, `tools/close-hilo-test.js`, and `tools/check-syntax.js` (their exit codes).
- Every runtime file under the site root and `companions/` is listed in `sw.js` `ASSETS`, and every `ASSETS` entry exists. A missing precache entry breaks offline use. A precache entry that 404s makes the service worker install fail.
- `HUB.version` is `major.minor.patch` and `CACHE` is `blockbuster-hub-vN`. Compared with `origin/main`, one of them must not change without the other.
- Registry companions have unique ids and the fields the hub reads (`title`, `blurb`, `href`, `mark`, `theme`). `href` points at a real file. `theme.scheme` is `dark` or `light`, `theme.themeColor` is hex, and solid text pairs (`ink` on `bg` / `surface`, `title` on `bg`, `accentInk` on `accent`, overlay text) are at least 4.5:1 when both colors are hex. `companions/<id>/index.html` sets `data-companion` to that id.
- Local `<script src>`, `<link href>`, image paths, and CSS `url()` targets exist. Root-absolute paths (`/file`) fail because the site is served under `/blockbuster-buzzer/`.
- Ids that join rooms (`HUB.GAMES`, the TV game lists, quick-host `INIT`, `ROOT_GAMES`, and companion pages with a join form) agree. Each `HUB.GAMES` id has an `index.html`.
- `node --check` on JS, and `JSON.parse` on JSON (including `database.rules.json`; the file is only read). `tools/check-syntax.js` also parses every `.js` / `.mjs` file as a module when it has `import` or `export`, because `node --check file.js` misses those early errors.

## Left out on purpose

These exist on `main` and are not precached. New files are not exempt.

- `sw.js` — the browser fetches the worker by URL. It is not part of `cache.addAll`.
- `companions/sneak/index.html` — a redirect back to the hub, not a game.
- `companions/ridgefire/spike.js`, `spike-phone.html`, `spike-tv.html` — lag probes, not shipped pages.
- `companions/room` has a join form but is not in `HUB.GAMES`. Unknown codes stay off the buzzer screen; `HUB.hop` returns nothing for a game it does not list.
- `companions/lobby` is in `HUB.GAMES` and sets `data-companion="lobby"`, but it is a join shell, not a registry card.

Wild Halls and Epstein Dungeons are checked with everything else. On `main` their files are in `ASSETS`, their pages set `data-companion`, and both ids are in `HUB.GAMES`.
