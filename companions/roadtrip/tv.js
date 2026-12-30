/* Road Trip car screen. ES5. The room stays game "close" and the
   round lives at close/g. Phones answer at close/in/{uid}. */
(function () {
  "use strict";
  var CONFIG = {
    apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
    authDomain: "game-night-hub-sr.firebaseapp.com",
    databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
    projectId: "game-night-hub-sr",
    appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
    messagingSenderId: "364430667607"
  };
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  var E = window.RoadEngine;
  var db = null, uid = "", offset = 0, code = "", roomRef = null, room = null;
  var tickBusy = false, spoken = "", sawLink = false, listening = false;

  function $(id) { return document.getElementById(id); }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  function emu() {
    var h = location.hostname;
    if (h !== "localhost" && h !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) { return param("emu") === "1"; }
  }
  var EMU = emu();
  function now() { return Date.now() + offset; }
  function esc(t) {
    return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function gNode() { return (room && room.close && room.close.g) || {}; }
  function state() { return E.parse(gNode()); }
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^/]*$/, ""); }
  function joinUrl(c) { return baseDir() + "?room=" + c + (EMU ? "&emu=1" : ""); }
  function randomCode() {
    var o = "", i, bytes = null;
    if (window.crypto && crypto.getRandomValues) bytes = new Uint8Array(4), crypto.getRandomValues(bytes);
    for (i = 0; i < 4; i++) o += LETTERS.charAt((bytes ? bytes[i] : Math.floor(Math.random() * LETTERS.length)) % LETTERS.length);
    return o;
  }
  function players() {
    var p = (room && room.players) || {}, out = [], k;
    for (k in p) if (Object.prototype.hasOwnProperty.call(p, k) && p[k] && p[k].name && p[k].name !== "Driver") {
      if (window.GnPlayers && !window.GnPlayers.listed(p[k], now())) continue;
      out.push({ id: k, name: String(p[k].name), joined: p[k].joined || 0 });
    }
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.id < b.id ? -1 : 1); });
    return out;
  }
  function order() {
    var list = players(), ids = [], i;
    for (i = 0; i < list.length; i++) ids.push(list[i].id);
    return ids;
  }
  function dropDrivers(done) {
    var p = (room && room.players) || {}, k, left = 0, finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (done) done();
    }
    if (!roomRef) { finish(); return; }
    for (k in p) {
      if (!Object.prototype.hasOwnProperty.call(p, k) || !p[k] || p[k].name !== "Driver") continue;
      left++;
      roomRef.child("players/" + k).remove(function () {
        left--;
        if (left <= 0) finish();
      });
    }
    if (!left) finish();
    setTimeout(finish, 1200);
  }
  function nameOf(id) {
    var list = players(), i;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return "Player";
  }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }
  function text(id, v) { var el = $(id); if (el) el.textContent = v; }
  function paintCode() {
    var chip = $("rt-chip");
    var qr = $("rt-qr");
    text("rt-code", code || "");
    if (chip) {
      chip.textContent = code ? "Room " + code : "";
      chip.hidden = !code;
    }
    if (!code) {
      if (qr) { qr.hidden = true; qr.innerHTML = ""; }
      return;
    }
    drawQr(joinUrl(code));
    if (qr) qr.hidden = false;
  }

  function drawQr(value) {
    var box = $("rt-qr");
    if (!box || typeof window.qrcode !== "function") return;
    var qr = window.qrcode(0, "M");
    qr.addData(value);
    qr.make();
    var n = qr.getModuleCount(), quiet = 2, total = n + quiet * 2, d = "", r, c;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" shape-rendering="crispEdges" aria-hidden="true"><rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#0b0a10"/></svg>';
  }

  function scoreHtml(S) {
    var list = players(), sc = (S && S.sc) || {}, html = "", i, pts;
    if (!list.length) return "";
    for (i = 0; i < list.length; i++) {
      pts = sc[list[i].id] || 0;
      html += '<div class="rt-score"><b>' + pts + "</b><span>" + esc(list[i].name) + "</span></div>";
    }
    return html;
  }

  function locks(S) {
    var ins = (room && room.close && room.close["in"]) || {};
    var list = players(), n = 0, i, row;
    for (i = 0; i < list.length; i++) {
      row = ins[list[i].id];
      if (row && row.q === S.id && typeof row.v === "number") n++;
    }
    return n + " of " + list.length + " in";
  }

  function boardHtml(S) {
    var letters = ["A", "B", "C", "D"];
    var html = '<p class="rt-q">' + esc(S.qt || "") + "</p><ul class=\"rt-ch\">";
    var i, cls;
    for (i = 0; i < (S.ch || []).length; i++) {
      cls = "";
      if (S.ph === "show" && i === S.ci) cls = " is-right";
      html += '<li class="' + cls + '">' + letters[i] + ". " + esc(S.ch[i]) + "</li>";
    }
    html += "</ul>";
    if (S.ph === "ask") html += '<p class="rt-locks">' + esc(locks(S)) + "</p>";
    return html;
  }

  function leftSec(S) {
    if (!S || S.ph !== "ask" || !S.dl) return "";
    var s = Math.ceil((S.dl - now()) / 1000);
    if (s < 0) s = 0;
    return String(s);
  }

  function noteRoadNight(S, list) {
    var places, i, pts, bestN, bestName, key;
    if (!window.GNNight || !S) return;
    places = [];
    bestN = -1;
    bestName = "";
    list = list.slice().sort(function (a, b) {
      return ((S.sc && S.sc[b.id]) || 0) - ((S.sc && S.sc[a.id]) || 0);
    });
    for (i = 0; i < list.length; i++) {
      pts = (S.sc && S.sc[list[i].id]) || 0;
      places.push({ name: list[i].name, score: pts });
      if (pts > bestN) { bestN = pts; bestName = list[i].name; }
    }
    if (bestName && bestN > 0) window.GNNight.noteMoment("road", { kind: "road", name: bestName, n: Math.round(bestN / 100) });
    key = "road:" + code + ":" + (gNode().a || 0);
    if (window.GNNight.finish({ game: "road", title: "Road Trip", key: key, places: places }) && db) window.GNNight.publish(db, code);
  }

  function render() {
    var S = state();
    var stage = gNode().stage || "lobby";
    var list = players();
    var parked = document.body.className.indexOf("is-parked") !== -1;
    paintCode();
    if (stage === "over" && S) {
      show("rt-lobby", false);
      show("rt-play", false);
      show("rt-over", true);
      show("rt-park", false);
      var best = -1, who = "", i, pts;
      for (i = 0; i < list.length; i++) {
        pts = (S.sc && S.sc[list[i].id]) || 0;
        if (pts > best) { best = pts; who = list[i].name; }
      }
      text("rt-win", who ? who + " wins" : "Game over");
      $("rt-final").innerHTML = scoreHtml(S);
      noteRoadNight(S, list);
      return;
    }
    if (stage === "play" && S && (S.ph === "ask" || S.ph === "show")) {
      show("rt-lobby", false);
      show("rt-play", true);
      show("rt-over", false);
      show("rt-park", true);
      if (S.ph === "ask" && spoken !== String(S.id)) listening = true;
      text("rt-qnum", "Question " + S.n);
      text("rt-listen", (S.ph === "ask" && listening && !parked) ? "Listen" : "");
      text("rt-clock", S.ph === "ask" ? leftSec(S) : "");
      $("rt-scores").innerHTML = scoreHtml(S);
      $("rt-board").innerHTML = boardHtml(S);
      speakAsk(S);
      return;
    }
    show("rt-lobby", true);
    show("rt-play", false);
    show("rt-over", false);
    show("rt-park", false);
    text("rt-wait", list.length ? list.length + (list.length === 1 ? " phone in" : " phones in") : "Waiting for phones");
    text("rt-note", voiceOn() ? "The car reads each question. Tap answers on a phone." : "Turn sound on to hear the questions.");
    var whoHtml = "", w;
    for (w = 0; w < list.length; w++) whoHtml += "<li>" + esc(list[w].name) + "</li>";
    $("rt-who").innerHTML = whoHtml;
    $("rt-start").disabled = list.length < 1;
  }

  function speakAsk(S) {
    var key, line;
    if (!S || S.ph !== "ask") { listening = false; return; }
    key = String(S.id);
    if (spoken === key) return;
    spoken = key;
    line = E.speakLine(S);
    listening = true;
    if (!(window.GNHost && window.GNHost.speak)) { listening = false; return; }
    window.GNHost.speak(line, {
      bare: true,
      onDone: function () {
        if (spoken === key) listening = false;
        var live = state();
        if (live && String(live.id) === key) render();
      }
    });
  }

  function opts() {
    var node = (room && room.close) || {};
    return { order: order(), ins: node["in"] || {}, adv: false, rng: Math.random };
  }
  function tick(extra) {
    if (!roomRef || !room || tickBusy || !E) return;
    var o = opts();
    if (extra && extra.adv) o.adv = true;
    if (!o.adv && !E.stepDue(gNode(), now(), o)) return;
    tickBusy = true;
    var at = now();
    roomRef.child("close/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, at, o);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }

  function voiceOn() {
    try {
      if (localStorage.getItem("gn_host_voice") === "0") return false;
      var saved = JSON.parse(localStorage.getItem("bb-hub-settings") || "null");
      if (saved && saved.quiet) return false;
    } catch (e) {}
    return !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  }
  function warmPacks() {
    var files = ["pack.js", "../trivia/packs.js", "../trivia/packs-plus.js", "../trivia/packs-six.js", "../trivia/party-packs.js", "../close/packs.js"];
    var i;
    for (i = 0; i < files.length; i++) { try { fetch(files[i]).catch(function () {}); } catch (e) {} }
  }

  function seed() {
    return {
      createdAt: firebase.database.ServerValue.TIMESTAMP,
      tvId: uid,
      game: "close",
      close: {
        g: { stage: "lobby", s: JSON.stringify({ kind: "road", v: 1, ph: "wait", rounds: 8, id: 0, sc: {} }), a: 0 },
        cfg: { pack: "mix", rounds: 8, tw: true }
      }
    };
  }
  function claim(tries) {
    tries = tries || 0;
    if (tries > 6) return;
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (cur) {
      if (cur !== null) return undefined;
      return seed();
    }, function (err, ok) {
      if (err || !ok) { claim(tries + 1); return; }
      try { history.replaceState(null, "", location.pathname + "?room=" + next + (EMU ? "&emu=1" : "")); } catch (e) {}
      watch(next);
    }, false);
  }
  function watch(next) {
    if (roomRef) roomRef.off();
    code = next;
    paintCode();
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      var d = snap.val();
      if (!d) return;
      if (d.tvId && d.tvId !== uid) {
        paintCode();
        return;
      }
      room = d;
      if (window.GnHouse) window.GnHouse.adopt(d.house);
      if (d.game === "lobby") {
        location.replace("../../tv-picker.html?room=" + code + (EMU ? "&emu=1" : ""));
        return;
      }
      if (d.game && d.game !== "close") return;
      render();
    });
  }
  function unlockVoice() {
    var synth = window.speechSynthesis;
    if (!synth || typeof window.SpeechSynthesisUtterance !== "function") return;
    try { if (synth.resume) synth.resume(); } catch (e) {}
    try {
      var u = new window.SpeechSynthesisUtterance("Road trip.");
      u.volume = 0.01;
      synth.speak(u);
    } catch (e2) {}
  }
  function boot() {
    warmPacks();
    var park = $("rt-park");
    try { if (localStorage.getItem("gn-road-park") === "1") document.body.className += " is-parked"; } catch (e) {}
    if (park && document.body.className.indexOf("is-parked") !== -1) park.setAttribute("aria-pressed", "true");
    if (park) park.addEventListener("click", function () {
      var on = park.getAttribute("aria-pressed") !== "true";
      park.setAttribute("aria-pressed", on ? "true" : "false");
      document.body.className = on ? "is-parked" : "";
      try { localStorage.setItem("gn-road-park", on ? "1" : "0"); } catch (err) {}
      render();
    });
    $("rt-menu").addEventListener("click", function () {
      if (!roomRef) { location.href = "../../tv-picker.html"; return; }
      dropDrivers(function () {
        roomRef.update({ game: "lobby", lobby: { stage: "lobby" } }).then(function () {
          location.href = "../../tv-picker.html?room=" + code + (EMU ? "&emu=1" : "");
        }, function () { location.href = "../../tv-picker.html"; });
      });
    });
    $("rt-start").addEventListener("click", function () {
      unlockVoice();
      tick({ adv: true });
    });
    var bootCode = String(param("room") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    if (bootCode.length === 4) {
      code = bootCode;
      paintCode();
    }
    setInterval(function () {
      var S = state();
      if (S && S.ph === "ask") text("rt-clock", leftSec(S));
      tick();
    }, 400);
    if (!window.firebase) return;
    var app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (s) { var v = s.val(); offset = typeof v === "number" ? v : 0; });
    db.ref(".info/connected").on("value", function (s) {
      var on = s.val() === true;
      var el = $("rt-signal");
      if (on) sawLink = true;
      if (el) el.hidden = on || !sawLink;
      if (on) tick();
    });
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      var first = String(param("room") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
      if (first.length === 4) {
        code = first;
        paintCode();
        watch(first);
      } else claim(0);
    });
    auth.signInAnonymously().catch(function () {});
  }
  boot();
})();
