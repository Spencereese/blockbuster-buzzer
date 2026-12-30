/* Release cache.
   On every deploy that should reach installed phones:
   1. Change CACHE to a new name (blockbuster-hub-v10 -> v11). Do not reuse a name.
   2. Add any new files to ASSETS.
   3. Bump version in registry.js so feedback mail shows it.
   Activate deletes every other cache. skipWaiting + clients.claim let the
   new worker take the open page, which reloads once. HTML is network-first
   so the first open after a deploy gets the new shell. */
var CACHE = "blockbuster-hub-v254";
var ASSETS = [
  "./gn-playlist.js",
  "./gn-playlist.css",
  "./index.html",
  "./hub.css",
  "./hub.js",
  "./cast-mode.js",
  "./tile-art.js",
  "./gn-glyphs.js",
  "./gn-teaser.js",
  "./gn-teaser.css",
  "./gn-menu.css",
  "./menu.html",
  "./menu.js",
  "./registry.js",
  "./theme.js",
  "./feedback.html",
  "./feedback.js",
  "./assist.html",
  "./assist.css",
  "./assist.js",
  "./pwa.js",
  "./settings.js",
  "./chrome.js",
  "./auth.js",
  "./auth-direct.js",
  "./gn-email.js",
  "./gn-icons.js",
  "./welcome.js",
  "./resume.js",
  "./stats.js",
  "./profile.html",
  "./profile.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
  "./favicon-32.png",
  "./companions/buzzer/index.html",
  "./companions/buzzer/app.js",
  "./companions/spontuneous/index.html",
  "./companions/spontuneous/app.js",
  "./companions/take5/index.html",
  "./companions/take5/app.js",
  "./companions/take5/take5.css",
  "./companions/room/index.html",
  "./companions/room/room.css",
  "./companions/room/app.js",
  "./companions/lobby/index.html",
  "./companions/lobby/lobby.css",
  "./companions/lobby/app.js",
  "./companions/quickhost.js",
  "./companions/dice/index.html",
  "./companions/dice/dice.css",
  "./companions/dice/app.js",
  "./companions/picker/index.html",
  "./companions/picker/app.js",
  "./companions/timer/index.html",
  "./companions/timer/timer.css",
  "./companions/timer/app.js",
  "./companions/score/index.html",
  "./companions/score/score.css",
  "./companions/score/app.js",
  "./companions/sheet.js",
  "./companions/codenames/index.html",
  "./companions/codenames/codenames.css",
  "./companions/codenames/app.js",
  "./companions/codenames/words.js",
  "./companions/sevenwonders/index.html",
  "./companions/sevenwonders/app.js",
  "./companions/wingspan/index.html",
  "./companions/wingspan/app.js",
  "./tv.html",
  "./tv-picker.html",
  "./tv-picker.css",
  "./tv-picker.js",
  "./tv-lobby.js",
  "./fonts/outfit-500.woff2",
  "./fonts/outfit-800.woff2",
  "./picker-art/trivia-card.jpg",
  "./picker-art/trivia-back.jpg",
  "./picker-art/halls-card.jpg",
  "./picker-art/halls-back.jpg",
  "./picker-art/blockbuster-card.jpg",
  "./picker-art/blockbuster-back.jpg",
  "./picker-art/take5tv-card.jpg",
  "./picker-art/take5tv-back.jpg",
  "./picker-art/words-card.jpg",
  "./picker-art/words-back.jpg",
  "./picker-art/wheel-card.jpg",
  "./picker-art/wheel-back.jpg",
  "./picker-art/close-card.jpg",
  "./picker-art/close-back.jpg",
  "./picker-art/charades-card.jpg",
  "./picker-art/charades-back.jpg",
  "./picker-art/dialin-card.jpg",
  "./picker-art/dialin-back.jpg",
  "./picker-art/doodle-card.jpg",
  "./picker-art/doodle-back.jpg",
  "./picker-art/punchline-card.jpg",
  "./picker-art/punchline-back.jpg",
  "./picker-art/priorities-card.jpg",
  "./picker-art/priorities-back.jpg",
  "./picker-art/mole-card.jpg",
  "./picker-art/mole-back.jpg",
  "./picker-art/wtj-card.jpg",
  "./picker-art/wtj-back.jpg",
  "./picker-art/ridgefire-card.jpg",
  "./picker-art/ridgefire-back.jpg",
  "./picker-art/quiz-card.jpg",
  "./picker-art/quiz-back.jpg",
  "./picker-art/pursuit-card.jpg",
  "./picker-art/pursuit-back.jpg",
  "./picker-art/likely-card.jpg",
  "./picker-art/likely-back.jpg",
  "./picker-art/fibhunt-card.jpg",
  "./picker-art/fibhunt-back.jpg",
  "./picker-art/buzzer-card.jpg",
  "./picker-art/buzzer-back.jpg",
  "./picker-art/spontuneous-card.jpg",
  "./picker-art/spontuneous-back.jpg",
  "./picker-art/lobby-card.jpg",
  "./picker-art/lobby-back.jpg",
  "./picker-art/dungeons-card.jpg",
  "./picker-art/dungeons-back.jpg",
  "./gn-bridge.js",
  "./gn-wake.js",
  "./gn-sound.js",
  "./gn-achieve.js",
  "./achievements.html",
  "./achievements.js",
  "./achievements.css",
  "./companions/trivia/tips.js",
  "./gn-life.js",
  "./gn-back.js",
  "./gn-host.js",
  "./gn-players.js",
  "./companions/hostsync.js",
  "./gn-wake.mp4",
  "./gn-wake.webm",
  "./cast-receiver.html",
  "./companions/cast-sender.js",
  "./companions/trivia/index.html",
  "./companions/quiz/index.html",
  "./companions/trivwheel/index.html",
  "./companions/pursuit/index.html",
  "./companions/likely/index.html",
  "./companions/fibhunt/index.html",
  "./companions/trivia/custom-sync.js",
  "./companions/trivia/app.js",
  "./companions/trivia/forward.js",
  "./companions/trivia/sets.js",
  "./companions/trivia/kit.js",
  "./companions/trivia/custom.css",
  "./companions/trivia/lofi.mp3",
  "./companions/trivia/mc.js",
  "./companions/trivia/trivia.css",
  "./companions/trivia/packs.js",
  "./companions/trivia/packs-plus.js",
  "./companions/trivia/packs-six.js",
  "./companions/trivia/party-packs.js",
  "./companions/trivia/tv.js",
  "./companions/trivia/tv.css",
  "./companions/trivia/qrcode.min.js",
  "./companions/trivia/categories.js",
  "./companions/trivia/pursuit-board.js",
  "./companions/trivia/pursuit-tv.js",
  "./halls.html",
  "./companions/halls/index.html",
  "./companions/halls/app.js",
  "./companions/halls/halls.css",
  "./companions/halls/bestiary.js",
  "./companions/halls/guide.js",
  "./companions/halls/art.js",
  "./companions/halls/engine.js",
  "./companions/halls/tv.js",
  "./companions/halls/tv.css",
  "./companions/halls/juice.js",
  "./companions/halls/music.js",
  "./companions/halls/title.js",
  "./companions/halls/qrcode.min.js",
  "./companions/wheel/index.html",
  "./companions/wheel/app.js",
  "./companions/wheel/wheel.css",
  "./companions/wheel/engine.js",
  "./companions/wheel/puzzles.js",
  "./companions/wheel/tv.html",
  "./companions/wheel/tv.js",
  "./companions/wheel/tv.css",
  "./companions/close/index.html",
  "./companions/close/app.js",
  "./companions/close/close.css",
  "./companions/close/engine.js",
  "./companions/close/packs.js",
  "./companions/close/tv.html",
  "./companions/close/tv.js",
  "./companions/close/tv.css",
  "./companions/survey/index.html",
  "./companions/survey/app.js",
  "./companions/survey/survey.css",
  "./companions/survey/engine.js",
  "./companions/survey/packs.js",
  "./companions/survey/tv.html",
  "./companions/survey/tv.js",
  "./companions/survey/tv.css",
  "./companions/charades/index.html",
  "./companions/charades/app.js",
  "./companions/charades/charades.css",
  "./companions/charades/engine.js",
  "./companions/charades/packs.js",
  "./companions/charades/tv.html",
  "./companions/charades/tv.js",
  "./companions/charades/tv.css",
  "./companions/dialin/index.html",
  "./companions/dialin/app.js",
  "./companions/dialin/dialin.css",
  "./companions/dialin/engine.js",
  "./companions/dialin/packs.js",
  "./companions/dialin/shot.js",
  "./companions/dialin/tv.html",
  "./companions/dialin/tv.js",
  "./companions/dialin/tv.css",
  "./companions/doodle/index.html",
  "./companions/doodle/app.js",
  "./companions/doodle/doodle.css",
  "./companions/doodle/engine.js",
  "./companions/doodle/tv.html",
  "./companions/doodle/tv.js",
  "./companions/doodle/tv.css",
  "./companions/punchline/index.html",
  "./companions/punchline/app.js",
  "./companions/punchline/punchline.css",
  "./companions/punchline/engine.js",
  "./companions/punchline/prompts.js",
  "./companions/punchline/sound.js",
  "./companions/punchline/art.js",
  "./companions/punchline/tv.html",
  "./companions/punchline/tv.js",
  "./companions/punchline/tv.css",
  "./companions/priorities/index.html",
  "./companions/priorities/app.js",
  "./companions/priorities/priorities.css",
  "./companions/priorities/engine.js",
  "./companions/priorities/packs.js",
  "./companions/priorities/sound.js",
  "./companions/priorities/art.js",
  "./companions/priorities/tv.html",
  "./companions/priorities/tv.js",
  "./companions/priorities/tv.css",
  "./companions/mole/index.html",
  "./companions/mole/app.js",
  "./companions/mole/mole.css",
  "./companions/mole/engine.js",
  "./companions/mole/data.js",
  "./companions/mole/sound.js",
  "./companions/mole/art.js",
  "./companions/mole/tv.html",
  "./companions/mole/tv.js",
  "./companions/mole/tv.css",
  "./companions/wtj/index.html",
  "./companions/wtj/app.js",
  "./companions/wtj/wtj.css",
  "./companions/wtj/engine.js",
  "./companions/wtj/prompts.js",
  "./companions/wtj/art.js",
  "./companions/wtj/tv.html",
  "./companions/wtj/tv.js",
  "./companions/wtj/tv.css",
  "./companions/ridgefire/index.html",
  "./companions/ridgefire/app.js",
  "./companions/ridgefire/ridgefire.css",
  "./companions/ridgefire/link.js",
  "./companions/ridgefire/engine.js",
  "./companions/ridgefire/art.js",
  "./companions/ridgefire/pixels.js",
  "./companions/ridgefire/tv.html",
  "./companions/ridgefire/tv.js",
  "./companions/ridgefire/tv.css",
  "./companions/blockbuster/index.html",
  "./companions/blockbuster/app.js",
  "./companions/blockbuster/blockbuster.css",
  "./companions/blockbuster/pack.js",
  "./companions/blockbuster/tv.js",
  "./companions/blockbuster/tv.css",
  "./companions/take5tv/index.html",
  "./companions/take5tv/app.js",
  "./companions/take5tv/rules.js",
  "./companions/take5tv/take5.css",
  "./companions/take5tv/tv.js",
  "./companions/take5tv/tv.css",
  "./companions/words/index.html",
  "./companions/words/app.js",
  "./companions/words/words.css",
  "./companions/words/list.js",
  "./companions/words/tv.js",
  "./companions/words/tv.css",
  "./companions/dungeons/index.html",
  "./companions/dungeons/app.js",
  "./companions/dungeons/phone.css",
  "./companions/dungeons/tv.html",
  "./companions/dungeons/tv.js",
  "./companions/dungeons/tv.css",
  "./companions/dungeons/engine.js",
  "./companions/dungeons/art.js",
  "./companions/dungeons/sound.js",
  "./companions/dungeons/proposed-rules.md",
  "./companions/dungeons/picker/card.jpg",
  "./companions/dungeons/picker/back.jpg",
  "./companions/ringout/index.html",
  "./companions/ringout/app.js",
  "./companions/ringout/phone.css",
  "./companions/ringout/tv.html",
  "./companions/ringout/tv.js",
  "./companions/ringout/tv.css",
  "./companions/ringout/engine.js",
  "./companions/ringout/art.js",
  "./companions/ringout/sound.js",
  "./companions/ringout/picker/card.jpg",
  "./companions/ringout/picker/back.jpg",
  "./gn-voice.js",
  "./gn-voice.css",
  "./gn-house.js",
  "./gn-house.css",
  "./gn-night.js",
  "./gn-recap.js",
  "./gn-recap.css",
  "./cup.html",
  "./cup.js",
  "./cup.css",
  "./host-preview.html",
  "./assets/host/trivia-intro.mp3",
  "./assets/host/wheel-intro.mp3",
  "./assets/host/close-intro.mp3",
  "./assets/host/times-up.mp3",
  "./assets/host/final-round.mp3",
  "./assets/host/goofy-barker/close-intro.mp3",
  "./assets/host/goofy-barker/final-round.mp3",
  "./assets/host/goofy-barker/times-up.mp3",
  "./assets/host/goofy-barker/trivia-intro.mp3",
  "./assets/host/goofy-barker/wheel-intro.mp3",
  "./assets/host/monty-radio/close-intro.mp3",
  "./assets/host/monty-radio/final-round.mp3",
  "./assets/host/monty-radio/times-up.mp3",
  "./assets/host/monty-radio/trivia-intro.mp3",
  "./assets/host/monty-radio/wheel-intro.mp3",
  "./assets/host/posh-ham/close-intro.mp3",
  "./assets/host/posh-ham/final-round.mp3",
  "./assets/host/posh-ham/times-up.mp3",
  "./assets/host/posh-ham/trivia-intro.mp3",
  "./assets/host/posh-ham/wheel-intro.mp3",
  "./assets/host/radio-demon/close-intro.mp3",
  "./assets/host/radio-demon/final-round.mp3",
  "./assets/host/radio-demon/times-up.mp3",
  "./assets/host/radio-demon/trivia-intro.mp3",
  "./assets/host/radio-demon/wheel-intro.mp3",
  "./assets/host/squeaky-gremlin/close-intro.mp3",
  "./assets/host/squeaky-gremlin/final-round.mp3",
  "./assets/host/squeaky-gremlin/times-up.mp3",
  "./assets/host/squeaky-gremlin/trivia-intro.mp3",
  "./assets/host/squeaky-gremlin/wheel-intro.mp3",
  "./companions/roadtrip/index.html",
  "./companions/roadtrip/app.js",
  "./companions/roadtrip/road.css",
  "./companions/roadtrip/tv.html",
  "./companions/roadtrip/tv.js",
  "./companions/roadtrip/tv.css",
  "./companions/roadtrip/engine.js",
  "./companions/roadtrip/pack.js",
  "./picker-art/roadtrip-card.jpg",
  "./picker-art/roadtrip-back.jpg",
  "./companions/vault/index.html",
  "./companions/vault/app.js",
  "./companions/vault/vault.css",
  "./companions/vault/engine.js",
  "./companions/vault/tv.html",
  "./companions/vault/tv.js",
  "./companions/vault/tv.css",
  "./picker-art/vault-card.jpg",
  "./picker-art/vault-back.jpg",
  "./companions/blitz/index.html",
  "./companions/blitz/app.js",
  "./companions/blitz/blitz.css",
  "./companions/blitz/engine.js",
  "./companions/blitz/tv.html",
  "./companions/blitz/tv.js",
  "./companions/blitz/tv.css",
  "./picker-art/blitz-card.jpg",
  "./picker-art/blitz-back.jpg",
  "./picker-art/survey-card.jpg",
  "./picker-art/survey-back.jpg",
  "./companions/wagers/index.html",
  "./companions/wagers/app.js",
  "./companions/wagers/wagers.css",
  "./companions/wagers/engine.js",
  "./companions/wagers/pack.js",
  "./companions/wagers/tv.html",
  "./companions/wagers/tv.js",
  "./companions/wagers/tv.css",
  "./picker-art/wagers-card.jpg",
  "./picker-art/wagers-back.jpg"
];
/* Installed first so one online visit can open the hub, the TV picker,
   and the local games with no signal. The rest of ASSETS fills in after
   activate, including the question packs Road Trip reads aloud. */
var SHELL = [
  "./index.html",
  "./hub.css",
  "./hub.js",
  "./registry.js",
  "./theme.js",
  "./tile-art.js",
  "./gn-glyphs.js",
  "./gn-teaser.js",
  "./gn-teaser.css",
  "./gn-menu.css",
  "./menu.html",
  "./menu.js",
  "./pwa.js",
  "./settings.js",
  "./chrome.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./favicon-32.png",
  "./apple-touch-icon.png",
  "./tv-picker.html",
  "./tv-picker.css",
  "./tv-picker.js",
  "./tv-lobby.js",
  "./companions/trivia/qrcode.min.js",
  "./gn-bridge.js",
  "./gn-wake.js",
  "./gn-sound.js",
  "./gn-life.js",
  "./gn-back.js",
  "./fonts/outfit-500.woff2",
  "./fonts/outfit-800.woff2",
  "./companions/timer/index.html",
  "./companions/timer/timer.css",
  "./companions/timer/app.js",
  "./companions/score/index.html",
  "./companions/score/score.css",
  "./companions/score/app.js",
  "./companions/dice/index.html",
  "./companions/dice/dice.css",
  "./companions/dice/app.js",
  "./companions/buzzer/index.html",
  "./companions/buzzer/app.js",
  "./companions/room/room.css",
  "./gn-host.js",
  "./gn-players.js",
  "./stats.js",
  "./gn-achieve.js",
  "./companions/roadtrip/index.html",
  "./companions/roadtrip/app.js",
  "./companions/roadtrip/road.css",
  "./companions/roadtrip/tv.html",
  "./companions/roadtrip/tv.js",
  "./companions/roadtrip/tv.css",
  "./companions/roadtrip/engine.js",
  "./companions/roadtrip/pack.js",
  "./companions/trivia/packs.js",
  "./companions/trivia/packs-plus.js",
  "./companions/trivia/packs-six.js",
  "./companions/trivia/party-packs.js",
  "./companions/close/packs.js"
];

function cacheRest(cache) {
  var pending = [], seen = {}, i, url;
  for (i = 0; i < SHELL.length; i++) seen[SHELL[i]] = 1;
  for (i = 0; i < ASSETS.length; i++) {
    url = ASSETS[i];
    if (!seen[url]) pending.push(url);
  }
  var n = 0, lanes = 3;
  function step() {
    if (n >= pending.length) return Promise.resolve();
    var next = pending[n++];
    return cache.add(next).catch(function () {}).then(step);
  }
  var jobs = [];
  for (i = 0; i < lanes; i++) jobs.push(step());
  return Promise.all(jobs);
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(activate());
  caches.open(CACHE).then(cacheRest).catch(function () {});
});

function ping(client) {
  return new Promise(function (resolve) {
    var done = false;
    var channel = new MessageChannel();
    var timer = setTimeout(function () {
      if (!done) resolve(false);
    }, 500);
    channel.port1.onmessage = function () {
      done = true;
      clearTimeout(timer);
      resolve(true);
    };
    try {
      client.postMessage({ type: "ping" }, [channel.port2]);
    } catch (e) {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

function navigateStale(client) {
  if (!client.navigate) return Promise.resolve();
  try {
    var url = new URL(client.url);
    if (url.searchParams.get("__bb") === "1") return Promise.resolve();
    var hash = url.hash || "";
    url.searchParams.set("__bb", "1");
    var href = url.href;
    if (hash && href.indexOf("#") === -1) href += hash;
    return client.navigate(href).catch(function () {});
  } catch (e) {
    return Promise.resolve();
  }
}

function activate() {
  return caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) {
      return key !== CACHE;
    }).map(function (key) {
      return caches.delete(key);
    }));
  }).then(function () {
    return self.clients.matchAll({ type: "window", includeUncontrolled: true });
  }).then(function (clients) {
    return Promise.all(clients.map(function (client) {
      return ping(client).then(function (alive) {
        return alive ? null : client;
      });
    }));
  }).then(function (stale) {
    return self.clients.claim().then(function () {
      return Promise.all(stale.filter(Boolean).map(navigateStale));
    });
  });
}

function isHtml(request) {
  if (request.mode === "navigate") return true;
  var accept = request.headers.get("accept") || "";
  return accept.indexOf("text/html") !== -1;
}

/* Firebase, Google, Apple auth, and Google Cast traffic must hit the network.
   The Cast sender SDK (www.gstatic.com/cv/js/sender/...) and the CAF
   receiver SDK (www.gstatic.com/cast/sdk/...) are covered by gstatic.com;
   Cast device and console traffic by google.com and googleapis.com. Only
   same-origin GETs are ever cached (see the fetch handler).
   Never cache gstatic, googleapis, firebaseio, accounts.google.com,
   or Apple sign-in responses, including the long-poll fallback.
   WebSockets are not fetch events. */
function isFirebaseRequest(url) {
  var host = url.hostname;
  return host === "gstatic.com" || endsWith(host, ".gstatic.com") ||
    host === "googleapis.com" || endsWith(host, ".googleapis.com") ||
    host === "google.com" || endsWith(host, ".google.com") ||
    host === "googleusercontent.com" || endsWith(host, ".googleusercontent.com") ||
    host === "apple.com" || endsWith(host, ".apple.com") ||
    host === "icloud.com" || endsWith(host, ".icloud.com") ||
    host === "firebaseio.com" || endsWith(host, ".firebaseio.com") ||
    host === "firebaseapp.com" || endsWith(host, ".firebaseapp.com") ||
    host === "firebase.com" || endsWith(host, ".firebase.com") ||
    endsWith(host, ".cloudfunctions.net");
}

function endsWith(value, suffix) {
  return value.length >= suffix.length && value.slice(value.length - suffix.length) === suffix;
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (isFirebaseRequest(url)) return;
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith("/sw.js")) return;

  if (isHtml(request)) {
    event.respondWith(networkFirst(request));
    return;
  }
  /* Pictures: a good cache hit, else a good network image. Never hand the
     page an HTML error, a 404, or an opaque body. If both miss, reject so
     the picker's onerror title card can show. */
  if (isImageRequest(url)) {
    event.respondWith(imageFetch(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

function isImageRequest(url) {
  return /\.(?:png|jpe?g|gif|webp|svg|avif|ico)$/i.test(url.pathname);
}

function usableImage(response) {
  var type;
  if (!response) return false;
  if (response.type === "opaque" || response.type === "opaqueredirect") return false;
  if (response.status !== 200) return false;
  type = (response.headers.get("content-type") || "").toLowerCase();
  if (type.indexOf("text/html") !== -1 || type.indexOf("text/plain") !== -1) return false;
  if (type.indexOf("application/json") !== -1 || type.indexOf("application/xhtml") !== -1) return false;
  return type.indexOf("image/") === 0 || type.indexOf("application/octet-stream") === 0;
}

function imageFetch(request) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (hit) {
      var goodHit = usableImage(hit) ? hit : null;
      var network = fetch(request).then(function (response) {
        if (!usableImage(response)) return null;
        if (!request.headers.get("range")) cache.put(request, response.clone()).catch(function () {});
        return response;
      }).catch(function () { return null; });
      if (goodHit) return goodHit;
      return network.then(function (response) {
        if (response) return response;
        if (usableImage(hit)) return hit;
        return Promise.reject(new Error("image"));
      });
    });
  });
}

function isProfilePage(url) {
  return /\/profile\.html$/.test(url.pathname);
}

function networkFirst(request) {
  var url = new URL(request.url);
  var profile = isProfilePage(url);
  return caches.open(CACHE).then(function (cache) {
    return fetch(request).then(function (response) {
      /* Keep the Apple/Google return on a fresh profile.html. Do not store
         that navigation response; a later return must not pick up a stale copy. */
      if (!profile && response && response.status === 200 && !request.headers.get("range")) {
        cache.put(request, response.clone());
      }
      return response;
    }).catch(function () {
      return cache.match(request, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (profile) return cache.match("./profile.html");
        return cache.match("./index.html");
      });
    });
  });
}

function cacheFirst(request) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (hit) {
      var network = fetch(request).then(function (response) {
        if (response && response.status === 200 && !request.headers.get("range")) cache.put(request, response.clone());
        return response;
      }).catch(function () {
        return hit;
      });
      return hit || network;
    });
  });
}
