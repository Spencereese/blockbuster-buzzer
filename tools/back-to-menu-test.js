/* Host "Back to game menu": confirm gate, then lobby-state write.
   node tools/back-to-menu-test.js */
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

function El(tag) {
  this.tagName = String(tag || "div").toUpperCase();
  this.children = [];
  this.attrs = {};
  this.hidden = false;
  this.className = "";
  this.id = "";
  this.textContent = "";
  this.innerHTML = "";
  this.parentNode = null;
  this.style = {};
  this._listeners = {};
}
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === "id") this.id = String(v); };
El.prototype.getAttribute = function (k) {
  if (k === "data-companion") return this.attrs[k] || "";
  return this.attrs[k] == null ? null : this.attrs[k];
};
El.prototype.appendChild = function (child) {
  child.parentNode = this;
  this.children.push(child);
  return child;
};
El.prototype.insertBefore = function (child, ref) {
  child.parentNode = this;
  var i = this.children.indexOf(ref);
  if (i === -1) this.children.push(child);
  else this.children.splice(i, 0, child);
  return child;
};
El.prototype.addEventListener = function (type, fn) {
  (this._listeners[type] || (this._listeners[type] = [])).push(fn);
};
El.prototype.click = function () {
  var list = this._listeners.click || [];
  for (var i = 0; i < list.length; i++) list[i]({ target: this });
};
El.prototype.focus = function () { this._focused = true; };
El.prototype.querySelector = function (sel) {
  return find(this, sel);
};
function find(node, sel) {
  var i, hit;
  if (!node) return null;
  if (sel.charAt(0) === "#" && node.id === sel.slice(1)) return node;
  if (sel.charAt(0) === "." && (" " + node.className + " ").indexOf(" " + sel.slice(1) + " ") !== -1) return node;
  if (sel.indexOf("header.game-bar") === 0 && node.tagName === "HEADER" && (" " + node.className + " ").indexOf(" game-bar ") !== -1) return node;
  if (sel === "main" && node.tagName === "MAIN") return node;
  if (sel.indexOf("button") === 0 && node.tagName === "BUTTON") return node;
  for (i = 0; i < (node.children || []).length; i++) {
    hit = find(node.children[i], sel);
    if (hit) return hit;
  }
  if (node.innerHTML && sel.charAt(0) === "#") {
    var id = sel.slice(1);
    if (node.innerHTML.indexOf('id="' + id + '"') !== -1 && node._built) {
      return find(node._built, sel);
    }
  }
  return null;
}

function parseButtons(layer) {
  /* gn-back sets innerHTML then querySelector. Rebuild a tiny tree. */
  var card = new El("div");
  card.className = "gnb-card";
  var title = new El("h2"); title.id = "gnb-title"; title.textContent = "End this game for everyone?";
  var body = new El("p"); body.textContent = "Everyone goes back to the game menu. Scores from this game will be lost.";
  var err = new El("p"); err.id = "gnb-err";
  var keep = new El("button"); keep.id = "gnb-keep"; keep.className = "btn btn-gold"; keep.textContent = "Keep playing";
  var end = new El("button"); end.id = "gnb-end"; end.className = "btn btn-danger"; end.textContent = "End game";
  card.appendChild(title); card.appendChild(body); card.appendChild(err); card.appendChild(keep); card.appendChild(end);
  layer._built = card;
  layer.children = [card];
  var html = layer.innerHTML;
  Object.defineProperty(layer, "innerHTML", {
    get: function () { return html; },
    set: function (v) {
      html = v;
      layer._built = card;
      layer.children = [card];
    }
  });
}

function makeDoc() {
  var body = new El("body");
  body.className = "companion";
  body.attrs["data-companion"] = "close";
  body.getAttribute = function (k) { return k === "data-companion" ? "close" : null; };
  var head = new El("head");
  var header = new El("header");
  header.className = "game-bar";
  var main = new El("main");
  var html = new El("html");
  html.appendChild(head);
  html.appendChild(body);
  body.appendChild(header);
  body.appendChild(main);
  var doc = {
    body: body,
    head: head,
    documentElement: html,
    readyState: "complete",
    createElement: function (tag) {
      var el = new El(tag);
      if (String(tag).toLowerCase() === "div") {
        var inner = "";
        Object.defineProperty(el, "innerHTML", {
          get: function () { return inner; },
          set: function (v) {
            inner = String(v || "");
            if (inner.indexOf("gnb-keep") !== -1) parseButtons(el);
            if (inner.indexOf("gn-back-open") !== -1) {
              var btn = new El("button");
              btn.id = "gn-back-open";
              btn.className = "gnb-open";
              btn.textContent = "Back to game menu";
              el.children = [btn];
              el.querySelector = function (sel) { return sel === "button" ? btn : find(el, sel); };
            }
          }
        });
      }
      return el;
    },
    getElementById: function (id) { return find(html, "#" + id) || find(body, "#" + id); },
    getElementsByTagName: function () { return []; },
    querySelector: function (sel) { return find(body, sel) || find(html, sel); },
    addEventListener: function () {},
    createTextNode: function (text) { return { text: String(text || "") }; }
  };
  body.parentNode = html;
  return doc;
}

var writes = [];
var doc = makeDoc();
var sandbox = {
  window: {},
  document: doc,
  location: { search: "?room=ABCD", pathname: "/companions/close/index.html", hostname: "example.com", href: "https://example.com/companions/close/index.html?room=ABCD" },
  sessionStorage: { getItem: function () { return null; }, setItem: function () {} },
  navigator: {},
  console: console,
  setTimeout: setTimeout,
  setInterval: function () { return 0; },
  Promise: Promise
};
sandbox.window = sandbox;
sandbox.window.document = doc;
vm.createContext(sandbox);
vm.runInContext(read("gn-back.js"), sandbox);

var Back = sandbox.window.GnBack;
ok(!!Back, "GnBack is on window");

var hostRoom = {
  hostId: "host1",
  tvId: "tv1",
  game: "close",
  players: { host1: { name: "Ada" }, p2: { name: "Bea" } },
  close: { g: { stage: "play" } }
};

Back.configure({
  uid: "host1",
  code: "ABCD",
  room: hostRoom,
  write: function (patch) {
    writes.push(patch);
    return Promise.resolve();
  }
});

ok(Back.shouldShow(), "host in a TV room sees the control");
ok(writes.length === 0, "showing the control does not write");

Back.ask();
ok(Back.asked(), "tapping Back to game menu opens the confirm");
ok(writes.length === 0, "opening confirm does not write");

var layer = doc.querySelector(".gnb-layer") || find(doc.body, ".gnb-layer");
ok(!!layer && layer.hidden === false, "confirm is a full-screen layer");
ok(read("gn-back.js").indexOf("End this game for everyone?") !== -1, "confirm title is exact");
ok(read("gn-back.js").indexOf("Everyone goes back to the game menu. Scores from this game will be lost.") !== -1, "confirm body is exact");
ok(read("gn-back.js").indexOf("Keep playing") !== -1 && read("gn-back.js").indexOf("btn-gold") !== -1, "Keep playing is the prominent default");
ok(read("gn-back.js").indexOf("End game") !== -1 && read("gn-back.js").indexOf("btn-danger") !== -1, "End game uses danger style");

Back.keep();
ok(!Back.asked(), "Keep playing closes the confirm");
ok(writes.length === 0, "Keep playing does not write");

Back.endGame();
ok(writes.length === 0, "End game before confirm does not write");

Back.ask();
ok(writes.length === 0, "second open still has not written");

var done = Back.endGame();
ok(writes.length === 1, "End game after confirm writes once");
ok(writes[0] && writes[0].game === "lobby", "write sets game to lobby");
ok(writes[0] && writes[0].lobby && writes[0].lobby.stage === "lobby", "write restores lobby stage");
ok(writes[0] && writes[0].players == null, "write leaves players and seats alone");
ok(writes[0] && writes[0].hostId == null && writes[0].tvId == null, "write keeps host and TV ids");
ok(writes[0] && writes[0].close == null, "write does not delete the game subtree");

Back.configure({
  uid: "p2",
  room: hostRoom,
  write: function (patch) { writes.push(patch); return Promise.resolve(); }
});
ok(!Back.shouldShow(), "a non-host phone does not see the control");

Back.configure({
  uid: "host1",
  room: { hostId: "host1", game: "close", players: hostRoom.players },
  write: function (patch) { writes.push(patch); return Promise.resolve(); }
});
ok(!Back.shouldShow(), "a phone-only room with no TV does not see the control");

var src = read("gn-back.js");
ok(!/[\u2190-\u21FF\u2300-\u23FF\u25A0-\u27BF\u2900-\u297F\u2B00-\u2BFF\uD83C-\uD83E\uFE0F]/.test(src), "helper copy has no emoji");
ok(!/=>/.test(src) && !/\b(let|const)\s/.test(src) && !/`/.test(src), "helper is ES5");

var pages = [
  "companions/trivia/index.html",
  "companions/wheel/index.html",
  "companions/close/index.html",
  "companions/survey/index.html",
  "companions/charades/index.html",
  "companions/dialin/index.html",
  "companions/doodle/index.html",
  "companions/punchline/index.html",
  "companions/priorities/index.html",
  "companions/wtj/index.html",
  "companions/ridgefire/index.html",
  "companions/blockbuster/index.html",
  "companions/take5tv/index.html",
  "companions/words/index.html",
  "companions/roadtrip/index.html"
];
pages.forEach(function (rel) {
  ok(read(rel).indexOf("gn-back.js") !== -1, rel + " loads the shared helper");
});
["companions/dungeons/index.html", "companions/ringout/index.html", "companions/mole/index.html",
  "companions/halls/index.html", "companions/vault/index.html", "companions/blitz/index.html",
  "companions/wagers/index.html"].forEach(function (rel) {
  ok(read(rel).indexOf("gn-back.js") === -1, rel + " folder was not edited to add the helper");
});

ok(read("companions/ridgefire/app.js").indexOf('hop("lobby"') !== -1, "Ridgefire phones follow back to the lobby list");
ok(read("companions/roadtrip/tv.js").indexOf('d.game === "lobby"') !== -1, "Road Trip TV returns to the picker on lobby");
ok(read("gn-life.js").indexOf("goLobby") !== -1, "GnLife sends phones to the lobby list when the room is a lobby again");
ok(read("sw.js").indexOf("./gn-back.js") !== -1, "service worker caches the helper");
ok(read("database.rules.json").indexOf("lobby|dungeons") !== -1, "rules already allow game lobby");

function finish() {
  console.log(fails ? fails + " failed" : "all ok");
  process.exit(fails ? 1 : 0);
}

if (done && typeof done.then === "function") done.then(finish, finish);
else setTimeout(finish, 20);
