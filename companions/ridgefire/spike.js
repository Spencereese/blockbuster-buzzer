/* Ridgefire lag spike harness (test only, not linked from any menu).
   spike-tv.html?emu=1 opens a room and shows its code + QR.
   spike-phone.html?room=ABCD&emu=1 joins as a controller.
   The phone's PRESS sends a measured press; the TV flashes on the next
   painted frame and acks. Both sides log RTT and input-to-screen estimates.
   ?force=rtdb makes the phone skip WebRTC (fallback path). ES5. */
(function () {
  "use strict";
  var CONFIG = {
    apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
    authDomain: "game-night-hub-sr.firebaseapp.com",
    databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
    projectId: "game-night-hub-sr",
    appId: "1:364430667607:web:3ca3a4ee880d5a86519812"
  };
  function param(n) { var m = new RegExp("[?&]" + n + "=([^&#]*)").exec(location.search); return m ? decodeURIComponent(m[1]) : ""; }
  var EMU = (location.hostname === "localhost" || location.hostname === "127.0.0.1") && param("emu") === "1";
  var isTv = /spike-tv/.test(location.pathname);
  var app = firebase.initializeApp(CONFIG);
  var auth = firebase.auth(app), db = firebase.database(app);
  if (EMU) {
    auth.useEmulator("http://127.0.0.1:" + (param("aport") || "9851"), { disableWarnings: true });
    db.useEmulator("127.0.0.1", parseInt(param("dport") || "9751", 10));
  }
  var adb = RidgeLink.compatDb(db);
  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function rnd() { var s = ""; for (var i = 0; i < 4; i++) s += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return s; }
  function pct(arr, p) {
    if (!arr.length) return NaN;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    return a[Math.min(a.length - 1, Math.floor(p * a.length))];
  }
  function f1(x) { return isNaN(x) ? "-" : (Math.round(x * 10) / 10).toFixed(1); }

  auth.signInAnonymously();
  auth.onAuthStateChanged(function (user) {
    if (!user) return;
    if (isTv) tvMain(user.uid); else phoneMain(user.uid);
  });

  /* ---------------- TV ---------------- */
  function tvMain(uid) {
    var code = param("room").toUpperCase();
    function ready(c) {
      code = c;
      document.getElementById("code").textContent = c;
      var url = location.href.replace(/spike-tv\.html.*$/, "spike-phone.html") + "?room=" + c + (EMU ? "&emu=1&aport=" + (param("aport") || "9851") + "&dport=" + (param("dport") || "9751") : "");
      if (window.qrcode) {
        var qr = window.qrcode(0, "M"); qr.addData(url); qr.make();
        document.getElementById("qr").innerHTML = qr.createSvgTag(4, 0);
      }
      var flash = document.getElementById("flash");
      var log = document.getElementById("log");
      var rows = [];
      var link = RidgeLink.tv({
        db: adb, code: c,
        onMeasure: function (pid, m, via, tr, done) {
          /* paint the flash, then read the time right after the frame is committed */
          flash.className = "on";
          requestAnimationFrame(function () {
            setTimeout(function () {
              var tp = RidgeLink.now();
              done(tp);
              rows.push({ via: via, tr: tr, tp: tp });
              setTimeout(function () { flash.className = ""; }, 180);
            }, 0);
          });
        },
        onButton: function (pid, m, via) {
          if (m.d) { flash.className = "on"; setTimeout(function () { flash.className = ""; }, 150); }
        }
      });
      window.__ridgeSpike = { link: link, rows: rows, code: c };
      setInterval(function () {
        var peers = [];
        var k;
        for (k in link.inputs) peers.push(k.slice(0, 4) + ":" + (link.peerState(k) || "?"));
        log.textContent = "presses seen: " + rows.length + "\nphones: " + peers.join("  ");
      }, 500);
    }
    if (code.length === 4) { ready(code); return; }
    var next = rnd();
    db.ref("rooms/" + next).transaction(function (cur) {
      if (cur !== null) return undefined;
      return { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: "ridgefire", ridgefire: { g: { stage: "lobby" } } };
    }, function (err, ok) { if (ok) ready(next); else tvMain(uid); });
  }

  /* ---------------- phone ---------------- */
  function phoneMain(uid) {
    var code = param("room").toUpperCase();
    db.ref("rooms/" + code + "/players/" + uid).set({ name: "Spike " + uid.slice(0, 3), score: 0, joined: firebase.database.ServerValue.TIMESTAMP, av: 0 }).then(function () { phoneGo(uid, code); }, function () { phoneGo(uid, code); });
  }
  function phoneGo(uid, code) {
    var info = document.getElementById("info");
    var lag = document.getElementById("lag");
    var press = document.getElementById("press");
    var results = [];
    var rtts = [];
    var mode = "connecting";
    var link = RidgeLink.phone({
      db: adb, code: code, uid: uid,
      forceRtdb: param("force") === "rtdb",
      onEvent: function (ev, m) { if (ev === "mode") { mode = m; lag.setAttribute("class", m === "rtdb" ? "on" : ""); paint(); } },
      onAck: function (a) {
        var t5 = RidgeLink.now();
        var r = { via: a.via, pressToTv: null, pressToPaint: null, pressToAck: t5 - a.t1, offset: lastOffset };
        if (lastOffset !== null) {
          r.pressToTv = (a.tr - lastOffset) - a.t1;
          r.pressToPaint = (a.tp - lastOffset) - a.t1;
        }
        r.tvPaintLag = a.tp - a.tr;
        results.push(r);
        paint();
      }
    });
    var lastOffset = null;
    function doPing() {
      link.ping(function (p) { lastOffset = p.offset; rtts.push(p.rtt); paint(); });
    }
    setInterval(doPing, 1000);
    function col(name) { var o = []; for (var i = 0; i < results.length; i++) if (results[i][name] !== null && typeof results[i][name] === "number") o.push(results[i][name]); return o; }
    function paint() {
      var pt = col("pressToPaint"), rt = col("pressToTv"), pa = col("pressToAck");
      info.textContent = "room " + code + "  link " + mode + "\n" +
        "rtt ms  n=" + rtts.length + " med " + f1(pct(rtts, 0.5)) + " p95 " + f1(pct(rtts, 0.95)) + "\n" +
        "presses n=" + results.length + "\n" +
        "press->TV recv  med " + f1(pct(rt, 0.5)) + " p95 " + f1(pct(rt, 0.95)) + "\n" +
        "press->TV paint med " + f1(pct(pt, 0.5)) + " p95 " + f1(pct(pt, 0.95)) + "\n" +
        "press->ack      med " + f1(pct(pa, 0.5)) + " p95 " + f1(pct(pa, 0.95));
    }
    function down(ev) {
      ev.preventDefault();
      press.className = "on";
      link.measure();
    }
    function up() { press.className = ""; }
    press.addEventListener("pointerdown", down);
    press.addEventListener("pointerup", up);
    press.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
    window.__ridgeSpike = { link: link, results: results, rtts: rtts, press: function () { link.measure(); }, mode: function () { return link.mode(); } };
    paint();
  }
})();
