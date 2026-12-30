/* Apple/Google direct-return parsing, stale pending timeout, and the
   service worker not serving a cached profile.html for the sign-in return.
   Run from the repo root: node tools/apple-return-test.js */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var root = path.join(__dirname, "..");
var fails = 0;
function ok(cond, msg) {
  if (!cond) { fails++; console.log("FAIL " + msg); }
  else console.log("ok   " + msg);
}
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }

var src = "";
try { src = read("auth-direct.js"); } catch (e) { src = ""; }
ok(!!src, "auth-direct.js exists");

var sandbox = { window: {}, console: console, URLSearchParams: URLSearchParams };
if (src) vm.runInNewContext(src, sandbox);
var D = sandbox.window.GnAuthDirect;
ok(!!D, "GnAuthDirect is on window");

if (D) {
  var cancelled = D.parseReturn("#error=user_cancelled_authorize&state=abc", "");
  ok(cancelled && cancelled.present, "cancelled hash is a provider return");
  ok(cancelled && cancelled.error === "user_cancelled_authorize", "user_cancelled_authorize is parsed from the fragment");
  ok(cancelled && cancelled.cancelled, "user_cancelled_authorize counts as cancelled");
  ok(cancelled && !cancelled.idToken, "cancelled return has no id_token");

  var denied = D.parseReturn("#error=access_denied", "");
  ok(denied && denied.error === "access_denied" && denied.cancelled, "access_denied counts as cancelled");

  var appleErr = D.parseReturn("#error=invalid_request&state=abc", "");
  ok(appleErr && appleErr.present && appleErr.error === "invalid_request", "other Apple errors are parsed");
  ok(appleErr && !appleErr.cancelled, "invalid_request is not treated as a cancel");

  var noToken = D.parseReturn("#code=abcd&state=abc", "");
  ok(noToken && noToken.present, "a fragment with code and state is a return");
  ok(noToken && !noToken.idToken, "a return with no id_token is detected");
  ok(noToken && noToken.missingToken, "missing id_token is flagged");

  var good = D.parseReturn("#code=abcd&id_token=tok123&state=abc", "");
  ok(good && good.present && good.idToken === "tok123" && good.state === "abc", "id_token and state are read from the fragment");
  ok(good && !good.error && !good.missingToken, "a complete Apple return is not an error");

  var queryErr = D.parseReturn("", "?error=user_cancelled_authorize");
  ok(queryErr && queryErr.present && queryErr.cancelled, "error query params are parsed when the fragment is empty");

  var none = D.parseReturn("#stats", "");
  ok(none && !none.present, "a normal Stats hash is not a provider return");

  var now = 1e12;
  ok(D.PENDING_MS === 20000, "pending timeout is about 20 seconds");
  ok(!D.pendingStale({ at: now - 5000 }, now), "a 5s-old pending sign-in is still live");
  ok(D.pendingStale({ at: now - 20000 }, now), "a pending sign-in is stale at 20 seconds");
  ok(D.pendingStale({ at: now - 45000 }, now), "an older pending sign-in is stale");
  ok(D.pendingStale(null, now), "missing pending is treated as stale");
  ok(D.FAIL_MSG === "Apple sign-in didn't finish. Try again, or play as a guest.", "stale pending uses the plain Apple error");
}

var auth = read("auth.js");
ok(auth.indexOf("readPending()") === -1 || /function peekPending/.test(auth), "auth.js can peek pending without consuming it");
ok(/peekPending|pendingStale|GnAuthDirect/.test(auth), "auth.js uses the direct-return helpers");
ok(auth.indexOf("20 * 1000") !== -1 || auth.indexOf("20000") !== -1 || /PENDING_MS/.test(auth), "auth.js arms the short pending timeout");

var welcome = read("welcome.js");
ok(welcome.indexOf("Back to Game Night") !== -1, "welcome offers Back to Game Night");
ok(welcome.indexOf("Play as guest") !== -1, "welcome still offers Play as guest");
ok(welcome.indexOf("If Apple's page gets stuck, close it and reopen Game Night.") !== -1, "welcome notes a stuck Apple page");
ok(welcome.indexOf("Having trouble? Use Google or email") !== -1, "welcome links to Google or email");
ok(welcome.indexOf("Apple sign-in didn't finish. Try again, or play as a guest.") !== -1, "welcome shows the unfinished Apple error");

var profileHtml = read("profile.html");
var profileJs = read("profile.js");
ok(profileHtml.indexOf("Back to Game Night") !== -1 || profileJs.indexOf("Back to Game Night") !== -1, "profile offers Back to Game Night");
ok(profileHtml.indexOf("Play as guest") !== -1 || profileJs.indexOf("Play as guest") !== -1, "profile offers Play as guest");
ok(/Home/.test(profileHtml), "profile keeps a Home control");

var sw = read("sw.js");
ok(/profile\.html/.test(sw), "sw.js treats profile.html as a special navigation");
ok(sw.indexOf("url.hash") !== -1 || sw.indexOf("hash") !== -1, "sw.js navigation fallback keeps the hash");

function loadSw(fetchImpl, cacheStore) {
  var listeners = {};
  var store = cacheStore || {};
  var cache = {
    match: function (req, opts) {
      var key = typeof req === "string" ? req : req.url;
      if (store[key]) return Promise.resolve(store[key]);
      if (opts && opts.ignoreSearch) {
        var bare = key.split("?")[0];
        var found = null;
        Object.keys(store).forEach(function (k) {
          if (k.split("?")[0] === bare || k === "./" + bare.split("/").pop()) found = store[k];
        });
        return Promise.resolve(found || undefined);
      }
      return Promise.resolve(undefined);
    },
    put: function (req, res) {
      var key = typeof req === "string" ? req : req.url;
      store[key] = res;
      return Promise.resolve();
    },
    add: function () { return Promise.resolve(); },
    addAll: function () { return Promise.resolve(); }
  };
  var selfObj = {
    addEventListener: function (type, fn) { listeners[type] = fn; },
    skipWaiting: function () {},
    clients: { claim: function () { return Promise.resolve(); }, matchAll: function () { return Promise.resolve([]); } }
  };
  var context = {
    self: selfObj,
    caches: {
      open: function () { return Promise.resolve(cache); },
      keys: function () { return Promise.resolve([]); },
      delete: function () { return Promise.resolve(true); }
    },
    fetch: fetchImpl,
    location: { origin: "https://spencereese.github.io" },
    URL: URL,
    Promise: Promise,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    console: console
  };
  vm.runInNewContext(sw, context);
  return { listeners: listeners, store: store };
}

function fakeResponse(body, status) {
  return {
    status: status || 200,
    headers: { get: function () { return "text/html"; } },
    clone: function () { return fakeResponse(body, status); },
    text: function () { return Promise.resolve(body); },
    body: body
  };
}

function fakeRequest(url) {
  return {
    method: "GET",
    url: url,
    mode: "navigate",
    headers: { get: function (name) { return name === "accept" ? "text/html" : ""; } }
  };
}

(async function swTests() {
  var stale = fakeResponse("STALE PROFILE");
  var fresh = fakeResponse("FRESH PROFILE");
  var netCalls = 0;
  var loaded = loadSw(function () {
    netCalls += 1;
    return Promise.resolve(fresh);
  }, {
    "https://spencereese.github.io/blockbuster-buzzer/profile.html": stale,
    "./profile.html": stale
  });
  ok(typeof loaded.listeners.fetch === "function", "sw.js registers a fetch handler");

  if (loaded.listeners.fetch) {
    var responded = null;
    loaded.listeners.fetch({
      request: fakeRequest("https://spencereese.github.io/blockbuster-buzzer/profile.html"),
      respondWith: function (p) { responded = p; }
    });
    var got = responded ? await responded : null;
    var text = got && got.text ? await got.text() : (got && got.body) || "";
    ok(netCalls === 1, "Apple return navigation hits the network");
    ok(text === "FRESH PROFILE", "Apple return is not served from a stale cached profile.html");

    var fallbackStore = { "./index.html": fakeResponse("HOME SHELL") };
    var offline = loadSw(function () { return Promise.reject(new Error("offline")); }, fallbackStore);
    var offlineResponded = null;
    offline.listeners.fetch({
      request: fakeRequest("https://spencereese.github.io/blockbuster-buzzer/profile.html"),
      respondWith: function (p) { offlineResponded = p; }
    });
    var offlineGot = null;
    try { offlineGot = offlineResponded ? await offlineResponded : null; } catch (e) { offlineGot = null; }
    var offlineText = "";
    if (offlineGot && offlineGot.text) offlineText = await offlineGot.text();
    else if (offlineGot && offlineGot.body) offlineText = offlineGot.body;
    ok(offlineText !== "HOME SHELL", "offline profile.html fallback does not serve index.html");
  }

  var navSrc = sw;
  ok(/hash/.test(navSrc) && /navigateStale|client\.navigate/.test(navSrc), "stale-client navigation keeps the URL hash");

  if (fails) {
    console.log(fails + " failed");
    process.exit(1);
  }
  console.log("all ok");
})().catch(function (err) {
  console.log("FAIL " + (err && err.stack ? err.stack : err));
  process.exit(1);
});
