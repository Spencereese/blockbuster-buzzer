/* Feedback send, offline queue, and the public feedbackLatest ping.
   Run from the repo root: node tools/feedback-test.js */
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

function makeStorage(seed) {
  var data = seed ? JSON.parse(JSON.stringify(seed)) : {};
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) { data[k] = String(v); },
    removeItem: function (k) { delete data[k]; }
  };
}

function jsonResponse(okFlag, status, body) {
  return {
    ok: okFlag,
    status: status,
    json: function () { return Promise.resolve(body); }
  };
}

function loadFeedback(fetchImpl, storage) {
  var listeners = {};
  var sandbox = {
    console: console,
    Promise: Promise,
    JSON: JSON,
    URLSearchParams: URLSearchParams,
    setTimeout: function () { return 0; },
    clearTimeout: function () {},
    location: { search: "", pathname: "/feedback.html" },
    localStorage: storage || makeStorage(),
    fetch: fetchImpl,
    document: {
      readyState: "loading",
      getElementById: function () { return null; }
    }
  };
  sandbox.window = sandbox;
  sandbox.window.HUB = { version: "2.142.51", companions: [] };
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.fetch = fetchImpl;
  sandbox.window.matchMedia = function () { return { matches: false }; };
  sandbox.window.navigator = {};
  sandbox.window.addEventListener = function (type, fn) { listeners[type] = fn; };
  sandbox.addEventListener = sandbox.window.addEventListener;
  vm.runInNewContext(read("feedback.js"), sandbox);
  return { api: sandbox.window.HUB_FEEDBACK, sandbox: sandbox, listeners: listeners };
}

function loadPwa(fetchImpl, storage, pathname) {
  var listeners = {};
  var sandbox = {
    console: console,
    Promise: Promise,
    JSON: JSON,
    URL: URL,
    setTimeout: function (fn) { fn(); return 0; },
    location: {
      href: "https://example.test/index.html",
      pathname: pathname || "/index.html",
      search: "",
      hash: "",
      reload: function () {}
    },
    history: { replaceState: function () {} },
    sessionStorage: makeStorage(),
    localStorage: storage || makeStorage(),
    fetch: fetchImpl,
    navigator: {},
    document: {
      currentScript: null,
      body: null,
      getElementById: function () { return null; },
      addEventListener: function () {},
      createElement: function () { return { setAttribute: function () {}, style: {} }; }
    }
  };
  sandbox.window = sandbox;
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.fetch = fetchImpl;
  sandbox.window.addEventListener = function (type, fn) { listeners[type] = fn; };
  sandbox.addEventListener = sandbox.window.addEventListener;
  vm.runInNewContext(read("pwa.js"), sandbox);
  return { sandbox: sandbox, listeners: listeners };
}

var feedbackSrc = read("feedback.js");
var pwaSrc = read("pwa.js");
var html = read("feedback.html");
var rules = JSON.parse(read("database.rules.json"));

ok(!/=>/.test(feedbackSrc) && !/\b(let|const)\s/.test(feedbackSrc) && !/`/.test(feedbackSrc) && !/\bclass\s+\w+/.test(feedbackSrc), "feedback.js is ES5");
ok(!/=>/.test(pwaSrc) && !/\b(let|const)\s/.test(pwaSrc) && !/`/.test(pwaSrc) && !/\bclass\s+\w+/.test(pwaSrc), "pwa.js is ES5");
ok(html.indexOf("mailto:") === -1, "feedback.html has no mailto");
ok(html.indexOf('id="feedback-form"') !== -1, "feedback.html sends from a form");
ok(/wanted = params\(\)\.get\("type"\)/.test(feedbackSrc) && /kindById\(wanted\) \? wanted : "bug"/.test(feedbackSrc), "Feedback defaults to Bug");

var built = loadFeedback(function () { return Promise.resolve(jsonResponse(true, 200, { name: "-Nabcdefghijklmnopqrst" })); });
ok(!!built.api && typeof built.api.buildSubmission === "function", "HUB_FEEDBACK.buildSubmission is exported");
ok(typeof built.api.post === "function", "HUB_FEEDBACK.post is exported");
ok(typeof built.api.buildLatest === "function", "HUB_FEEDBACK.buildLatest is exported");

var submission = built.api.buildSubmission({
  kind: "bug",
  message: "The lobby froze after join",
  name: "Ada",
  companionLabel: "Home menu",
  page: "index.html",
  version: "2.142.51",
  display: "browser"
});
ok(submission.record && submission.record.kind === "bug", "a Bug submission keeps kind bug");
ok(submission.record && submission.record.subject.indexOf("[Feedback][Bug]") === 0, "subject uses the Bug label");
ok(submission.record && submission.record.subject.length <= 180, "record subject stays within 180 chars");
ok(submission.record && submission.record.body.length <= 2400, "record body stays within 2400 chars");
ok(submission.record && submission.record.at && submission.record.at[".sv"] === "timestamp", "record at uses the server timestamp");

var longSubject = built.api.buildLatest("-Nabcdefghijklmnopqrst", {
  subject: new Array(140).join("s"),
  body: new Array(4100).join("b")
});
ok(longSubject.subject.length === 120, "latest subject is capped at 120 chars");
ok(longSubject.body.length === 4000, "latest body is capped at 4000 chars");
ok(longSubject.id === "-Nabcdefghijklmnopqrst", "latest id is the push id");
ok(longSubject.at && longSubject.at[".sv"] === "timestamp", "latest at uses the server timestamp");
ok(Object.keys(longSubject).sort().join(",") === "at,body,id,subject", "latest payload has only at, id, subject, body");

var calls = [];
var PUSH_ID = "-Nabcdefghijklmnopqrst";
function trackingFetch(url, opts) {
  calls.push({ url: String(url), method: opts && opts.method, body: opts && opts.body });
  if (String(url).indexOf("/feedback.json") !== -1 && opts && opts.method === "POST") {
    return Promise.resolve(jsonResponse(true, 200, { name: PUSH_ID }));
  }
  if (String(url).indexOf("/feedbackLatest.json") !== -1 && opts && opts.method === "PUT") {
    return Promise.resolve(jsonResponse(true, 200, null));
  }
  return Promise.resolve(jsonResponse(false, 500, null));
}

var sender = loadFeedback(trackingFetch);
sender.api.post(submission.record).then(function (outcome) {
  ok(outcome === "sent", "a successful POST reports sent");
  ok(calls.length === 2, "a successful send writes feedback then feedbackLatest");
  ok(calls[0] && calls[0].method === "POST" && /\/feedback\.json$/.test(calls[0].url), "the private record is pushed to feedback");
  ok(calls[1] && calls[1].method === "PUT" && /\/feedbackLatest\.json$/.test(calls[1].url), "feedbackLatest is overwritten, not pushed");
  var latest = calls[1] ? JSON.parse(calls[1].body) : {};
  ok(latest.id === PUSH_ID, "feedbackLatest.id is the push id from the POST");
  ok(latest.subject === submission.record.subject, "feedbackLatest.subject matches the validated subject");
  ok(latest.body === submission.record.body, "feedbackLatest.body matches the validated body");
  ok(latest.at && latest.at[".sv"] === "timestamp", "feedbackLatest.at uses the server timestamp");
  ok(Object.keys(latest).sort().join(",") === "at,body,id,subject", "feedbackLatest write has no extra children");

  var rejectCalls = [];
  var rejector = loadFeedback(function (url, opts) {
    rejectCalls.push({ url: String(url), method: opts && opts.method });
    return Promise.resolve(jsonResponse(false, 400, { error: "Permission denied" }));
  });
  return rejector.api.post(submission.record).then(function (rejected) {
    ok(rejected === "rejected", "a 400 from feedback is rejected");
    ok(rejectCalls.length === 1 && rejectCalls[0].method === "POST", "a rejected send does not write feedbackLatest");

    var queueStore = makeStorage();
    var queued = {
      kind: "bug",
      message: "Queued while offline",
      subject: "[Feedback][Bug] Queued while offline",
      body: "Queued while offline",
      companion: "Home menu",
      page: "index.html",
      version: "2.142.51",
      display: "browser",
      at: { ".sv": "timestamp" }
    };
    queueStore.setItem("bb-feedback-queue", JSON.stringify([queued]));
    var queueCalls = [];
    var flusher = loadFeedback(function (url, opts) {
      queueCalls.push({ url: String(url), method: opts && opts.method, body: opts && opts.body });
      if (String(url).indexOf("/feedback.json") !== -1) {
        return Promise.resolve(jsonResponse(true, 200, { name: PUSH_ID }));
      }
      return Promise.resolve(jsonResponse(true, 200, null));
    }, queueStore);
    return flusher.api.flushQueue().then(function () {
      ok(queueCalls.length === 2, "flushing the offline queue also writes feedbackLatest");
      ok(queueCalls[1] && queueCalls[1].method === "PUT", "queue flush overwrites feedbackLatest");
      var queuedLatest = queueCalls[1] ? JSON.parse(queueCalls[1].body) : {};
      ok(queuedLatest.id === PUSH_ID && queuedLatest.subject === queued.subject, "queue flush copies the queued subject and push id");
      ok(!queueStore.getItem("bb-feedback-queue"), "a successful queue flush clears the stored record");

      var pwaStore = makeStorage();
      pwaStore.setItem("bb-feedback-queue", JSON.stringify([queued]));
      var pwaCalls = [];
      var pwa = loadPwa(function (url, opts) {
        pwaCalls.push({ url: String(url), method: opts && opts.method, body: opts && opts.body });
        if (String(url).indexOf("/feedback.json") !== -1) {
          return Promise.resolve(jsonResponse(true, 200, { name: PUSH_ID }));
        }
        return Promise.resolve(jsonResponse(true, 200, null));
      }, pwaStore, "/index.html");
      ok(typeof pwa.listeners.online === "function", "pwa.js retries the feedback queue when back online");
      pwa.listeners.online();
      return Promise.resolve().then(function () { return Promise.resolve(); }).then(function () { return Promise.resolve(); }).then(function () {
        ok(pwaCalls.length === 2, "pwa.js flush writes feedback then feedbackLatest");
        ok(pwaCalls[0] && pwaCalls[0].method === "POST", "pwa.js still pushes the private feedback record");
        ok(pwaCalls[1] && pwaCalls[1].method === "PUT" && /\/feedbackLatest\.json$/.test(pwaCalls[1].url), "pwa.js overwrites feedbackLatest after a successful send");
        var pwaLatest = pwaCalls[1] ? JSON.parse(pwaCalls[1].body) : {};
        ok(pwaLatest.id === PUSH_ID && pwaLatest.subject === queued.subject && pwaLatest.body === queued.body, "pwa.js latest ping uses the queued subject, body, and push id");

        var skip = loadPwa(function () {
          throw new Error("feedback.html should not flush from pwa.js");
        }, pwaStore, "/feedback.html");
        ok(!skip.listeners.online, "pwa.js leaves feedback.html queue handling to feedback.js");

        var fb = rules.rules.feedback;
        var latestRules = rules.rules.feedbackLatest;
        ok(fb && fb[".read"] === false, "feedback stays unreadable");
        ok(fb && fb.$id && typeof fb.$id[".write"] === "string" && fb.$id[".write"].indexOf("!data.exists()") !== -1, "feedback stays create-only");
        ok(latestRules && latestRules[".read"] === true, "feedbackLatest is publicly readable");
        ok(latestRules && latestRules[".write"] === true, "feedbackLatest is writable by anyone");
        ok(latestRules && latestRules[".validate"] === "newData.hasChildren(['at', 'id', 'subject', 'body'])", "feedbackLatest requires at, id, subject, and body");
        ok(latestRules && latestRules.subject[".validate"] === "newData.isString() && newData.val().length <= 120", "feedbackLatest.subject is a string of at most 120 chars");
        ok(latestRules && latestRules.body[".validate"] === "newData.isString() && newData.val().length <= 4000", "feedbackLatest.body is a string of at most 4000 chars");
        ok(latestRules && latestRules.id[".validate"] === "newData.isString() && newData.val().length <= 40", "feedbackLatest.id is a string of at most 40 chars");
        ok(latestRules && latestRules.at[".validate"] === "newData.isNumber()", "feedbackLatest.at is a number");
        ok(latestRules && latestRules.$other && latestRules.$other[".validate"] === false, "feedbackLatest rejects any other child");

        console.log(fails ? fails + " failed" : "all ok");
        process.exit(fails ? 1 : 0);
      });
    });
  });
}).catch(function (err) {
  console.log("FAIL " + (err && err.stack ? err.stack : err));
  process.exit(1);
});
