/* Ridgefire link: phone-to-TV controller input.
   ES5 on purpose (old TV Chromium 65): var/function, no Promise APIs.
   Works with the Firebase 8 namespaced SDK (TV) and the modular SDK (phone)
   through a tiny adapter.

   Path (all under the room): rooms/{code}/ridgefire/
     sig/{uid}/offer   { n, sdp }       phone -> TV   (WebRTC signaling)
     sig/{uid}/answer  { n, sdp }       TV -> phone
     in/{uid}          { x, y, j, f, c, n, t }   RTDB fallback input
     tv                { st, lives, ... }  small TV -> phone state (RTDB)

   WebRTC: one RTCPeerConnection per phone, TV answers. Two data channels:
     "stick"  unordered, maxRetransmits 0  (stick state, ~30 Hz, 5-byte binary)
     "btn"    reliable, ordered            (button edges, pings, JSON)
   STUN: Google's public STUN only (free). No TURN.
   If the data channels are not open 6 s after signaling starts, or the
   connection fails, the phone falls back to writing input to RTDB and shows
   a lag icon (no text). It keeps retrying WebRTC in the background.

   Stick state is a direction: x, y in {-1, 0, 1} (8 directions + neutral).
   Buttons: j = jump, f = fire. */
(function (root) {
  "use strict";

  var ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
  var STICK_HZ_MS = 33;
  var FALLBACK_MS = 6000;
  var RETRY_MS = 12000;
  var RTC = root.RTCPeerConnection || root.webkitRTCPeerConnection;

  function now() { return root.performance && root.performance.now ? root.performance.now() : Date.now(); }

  /* ---------- Firebase adapters ---------- */
  /* v8 compat: db.ref(path) */
  function compatDb(db) {
    return {
      set: function (p, v) { return db.ref(p).set(v); },
      update: function (p, v) { return db.ref(p).update(v); },
      remove: function (p) { return db.ref(p).remove(); },
      on: function (p, cb) { var r = db.ref(p); r.on("value", function (s) { cb(s.val()); }); return function () { r.off("value"); }; },
      onChild: function (p, cb) {
        var r = db.ref(p);
        var h = r.on("child_added", function (s) { cb(s.key, s.val()); });
        r.on("child_changed", function (s) { cb(s.key, s.val()); });
        return function () { r.off(); };
      },
      serverTime: function () { return root.firebase.database.ServerValue.TIMESTAMP; },
      onDisconnectRemove: function (p) { try { db.ref(p).onDisconnect().remove(); } catch (e) {} }
    };
  }

  /* ---------- binary stick packet: [1, seq, x+1, y+1, buttons] ---------- */
  function packStick(seq, x, y, b) {
    var a = new Uint8Array(5);
    a[0] = 1; a[1] = seq & 255; a[2] = (x | 0) + 1; a[3] = (y | 0) + 1; a[4] = b & 255;
    return a.buffer;
  }
  function unpack(data) {
    if (typeof data === "string") { try { return JSON.parse(data); } catch (e) { return null; } }
    var a = new Uint8Array(data);
    if (a.length >= 5 && a[0] === 1) return { k: "s", q: a[1], x: a[2] - 1, y: a[3] - 1, b: a[4] };
    return null;
  }
  function toBytes(data, cb) {
    if (typeof Blob !== "undefined" && data instanceof Blob) {
      var fr = new FileReader();
      fr.onload = function () { cb(fr.result); };
      fr.readAsArrayBuffer(data);
      return;
    }
    cb(data);
  }

  function supported() { return !!RTC; }

  /* ======================= PHONE SIDE ======================= */
  function phone(opts) {
    var db = opts.db, code = opts.code, uid = opts.uid;
    var base = "rooms/" + code + "/ridgefire";
    var pc = null, stick = null, btn = null;
    var mode = "connecting"; /* connecting | webrtc | rtdb */
    var seq = 0, gen = 0, closed = false;
    var stickState = { x: 0, y: 0 };
    var held = { j: 0, f: 0 };
    var stickTimer = 0, fallbackTimer = 0, retryTimer = 0, lastStickSent = "";
    var offs = [];
    var stats = { rtt: [], mode: mode };
    var pending = {};
    var pingId = 0;

    function emit(ev, data) { if (opts.onEvent) opts.onEvent(ev, data); }
    function setMode(m) {
      if (mode === m) return;
      mode = m; stats.mode = m;
      emit("mode", m);
    }

    function sendStick(force) {
      var b = (held.j ? 1 : 0) | (held.f ? 2 : 0);
      var key = stickState.x + "," + stickState.y + "," + b;
      if (!force && key === lastStickSent) return;
      lastStickSent = key;
      seq = (seq + 1) & 255;
      if (stick && stick.readyState === "open") {
        try { stick.send(packStick(seq, stickState.x, stickState.y, b)); } catch (e) {}
      }
      if (mode === "rtdb") {
        var o = { x: stickState.x, y: stickState.y, j: held.j, f: held.f, n: seq };
        db.set(base + "/in/" + uid, o).catch(function () {});
      }
    }

    function sendBtn(edge) {
      var msg = JSON.stringify(edge);
      if (btn && btn.readyState === "open" && mode === "webrtc") {
        try { btn.send(msg); return; } catch (e) {}
      }
      /* Fallback: bump an edge counter the TV watches. */
      if (mode === "rtdb") {
        var o = {};
        o[edge.b + (edge.d ? "d" : "u")] = edge.c;
        o.x = stickState.x; o.y = stickState.y; o.j = held.j; o.f = held.f;
        db.update(base + "/in/" + uid, o).catch(function () {});
      }
    }

    /* one counter per edge kind (jd, ju, fd, fu) so the RTDB fallback never
       counts another button's edge as a jump */
    var edgeCount = { jd: 0, ju: 0, fd: 0, fu: 0 };
    function button(name, down) {
      var t = now();
      held[name] = down ? 1 : 0;
      var key = name + (down ? "d" : "u");
      edgeCount[key] = (edgeCount[key] || 0) + 1;
      sendBtn({ k: "b", b: name, d: down ? 1 : 0, c: edgeCount[key], t: t });
      if (down && navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
      return t;
    }
    function setStick(x, y) {
      x = x > 0.4 ? 1 : x < -0.4 ? -1 : 0;
      y = y > 0.4 ? 1 : y < -0.4 ? -1 : 0;
      if (x === stickState.x && y === stickState.y) return;
      stickState.x = x; stickState.y = y;
      sendStick(true);
    }

    function onBtnMessage(m) {
      if (!m) return;
      if (m.k === "o") { /* ping reply */
        var t4 = now(), p = pending[m.id];
        if (!p) return;
        delete pending[m.id];
        var rtt = (t4 - p.t1) - (m.t3 - m.t2);
        var offset = ((m.t2 - p.t1) + (m.t3 - t4)) / 2; /* tv clock - phone clock */
        stats.rtt.push(rtt);
        if (p.cb) p.cb({ rtt: rtt, offset: offset });
      } else if (m.k === "a") {
        if (opts.onAck) opts.onAck(m);
      } else if (m.k === "h") {
        if (navigator.vibrate && m.v) { try { navigator.vibrate(m.v); } catch (e) {} }
        if (opts.onHaptic) opts.onHaptic(m.v);
      } else if (m.k === "g") {
        if (opts.onGear) opts.onGear(m);
      } else if (m.k === "act") {
        if (opts.onAct) opts.onAct(m);
      } else if (m.k === "end") {
        if (opts.onEnd) opts.onEnd(m);
      }
    }

    var measureId = 0;
    function measure() {
      measureId++;
      var t1 = now();
      var msg = { k: "m", id: measureId, t1: t1 };
      if (btn && btn.readyState === "open" && mode === "webrtc") { try { btn.send(JSON.stringify(msg)); } catch (e) {} }
      else db.set(base + "/spm/" + uid, msg).catch(function () {});
      return t1;
    }

    function ping(cb) {
      pingId++;
      var id = pingId, t1 = now();
      pending[id] = { t1: t1, cb: cb };
      var msg = JSON.stringify({ k: "p", id: id, t1: t1 });
      if (btn && btn.readyState === "open" && mode === "webrtc") { try { btn.send(msg); } catch (e) {} return id; }
      db.set(base + "/sp/" + uid + "/p", { id: id, t1: t1 }).catch(function () {});
      return id;
    }

    function closePc() {
      if (stick) { try { stick.close(); } catch (e) {} }
      if (btn) { try { btn.close(); } catch (e) {} }
      if (pc) { try { pc.close(); } catch (e) {} }
      pc = stick = btn = null;
    }

    function channelOpen() {
      return stick && stick.readyState === "open" && btn && btn.readyState === "open";
    }

    function startWebRtc() {
      if (closed || !RTC) return;
      closePc();
      gen++;
      var myGen = gen;
      pc = new RTC(ICE);
      stick = pc.createDataChannel("stick", { ordered: false, maxRetransmits: 0 });
      btn = pc.createDataChannel("btn", { ordered: true });
      try { stick.binaryType = "arraybuffer"; } catch (e) {}
      function opened() {
        if (myGen !== gen) return;
        if (channelOpen()) {
          clearTimeout(fallbackTimer);
          setMode("webrtc");
          sendStick(true);
        }
      }
      stick.onopen = opened;
      btn.onopen = opened;
      btn.onmessage = function (ev) { toBytes(ev.data, function (d) { onBtnMessage(unpack(d)); }); };
      function lost() {
        if (myGen !== gen || closed) return;
        if (mode === "webrtc") { setMode("rtdb"); scheduleRetry(); }
      }
      pc.onconnectionstatechange = function () {
        var s = pc && pc.connectionState;
        if (s === "failed" || s === "disconnected" || s === "closed") lost();
      };
      pc.oniceconnectionstatechange = function () {
        var s = pc && pc.iceConnectionState;
        if (s === "failed" || s === "closed") lost();
      };
      pc.createOffer().then(function (offer) {
        return pc.setLocalDescription(offer);
      }).then(function () {
        waitIce(pc, function () {
          if (myGen !== gen || closed || !pc) return;
          db.set(base + "/sig/" + uid + "/offer", { n: myGen, sdp: pc.localDescription.sdp }).catch(function () {});
        });
      }).catch(function () {});
      /* answer from TV */
      var off = db.on(base + "/sig/" + uid + "/answer", function (v) {
        if (!v || v.n !== myGen || !pc || pc.signalingState !== "have-local-offer") return;
        pc.setRemoteDescription({ type: "answer", sdp: v.sdp }).catch(function () {});
      });
      offs.push(off);
      clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(function () {
        if (!channelOpen() && mode !== "rtdb") { setMode("rtdb"); scheduleRetry(); }
      }, FALLBACK_MS);
    }

    function scheduleRetry() {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(function () { if (!closed && mode === "rtdb") startWebRtc(); }, RETRY_MS);
    }

    /* RTDB pong for the fallback ping */
    offs.push(db.on(base + "/sp/" + uid + "/o", function (v) {
      if (!v || (btn && btn.readyState === "open" && mode === "webrtc")) return;
      onBtnMessage({ k: "o", id: v.id, t2: v.t2, t3: v.t3 });
    }));
    offs.push(db.on(base + "/sp/" + uid + "/a", function (v) {
      if (!v || (btn && btn.readyState === "open" && mode === "webrtc")) return;
      if (opts.onAck) opts.onAck(v);
    }));
    /* small state from the TV (stage, lives, weapon) */
    offs.push(db.on(base + "/tv", function (v) { if (opts.onTv) opts.onTv(v || {}); }));

    stickTimer = setInterval(function () { sendStick(true); }, STICK_HZ_MS);
    db.onDisconnectRemove(base + "/in/" + uid);
    db.onDisconnectRemove(base + "/sig/" + uid);

    if (opts.forceRtdb || !RTC) {
      setMode("rtdb");
    } else {
      startWebRtc();
    }

    return {
      stick: setStick,
      button: button,
      ping: ping,
      measure: measure,
      mode: function () { return mode; },
      now: now,
      supported: !!RTC,
      close: function () {
        closed = true;
        clearInterval(stickTimer); clearTimeout(fallbackTimer); clearTimeout(retryTimer);
        for (var i = 0; i < offs.length; i++) offs[i]();
        closePc();
      }
    };
  }

  function waitIce(pc, cb) {
    if (pc.iceGatheringState === "complete") { cb(); return; }
    var done = false;
    var timer = setTimeout(finish, 1500);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      cb();
    }
    function check() { if (pc.iceGatheringState === "complete") finish(); }
    pc.addEventListener("icegatheringstatechange", check);
  }

  /* ======================= TV SIDE ======================= */
  function tv(opts) {
    var db = opts.db, code = opts.code;
    var base = "rooms/" + code + "/ridgefire";
    var peers = {}; /* uid -> { pc, stick, btn, gen, via } */
    var inputs = {}; /* uid -> { x, y, j, f, jd, ju, fd, fu, via, at } */
    var offs = [];
    var closed = false;

    function input(uid) {
      if (!inputs[uid]) inputs[uid] = { x: 0, y: 0, j: 0, f: 0, jd: 0, ju: 0, fd: 0, fu: 0, via: "", at: 0, lastQ: -1 };
      return inputs[uid];
    }

    function deliverStick(uid, m, via) {
      var s = input(uid);
      /* drop stale unordered packets */
      if (typeof m.q === "number" && s.lastQ >= 0) {
        var d = (m.q - s.lastQ + 256) & 255;
        if (d === 0 || d > 128) return;
      }
      if (typeof m.q === "number") s.lastQ = m.q;
      s.x = m.x | 0; s.y = m.y | 0;
      if (via === "webrtc" || !s.via) s.via = via;
      s.at = now();
    }

    function deliverBtn(uid, m, via) {
      var s = input(uid);
      if (m.b === "j") { if (m.d) { s.j = 1; s.jd++; } else { s.j = 0; s.ju++; } }
      if (m.b === "f") { if (m.d) { s.f = 1; s.fd++; } else { s.f = 0; s.fu++; } }
      s.via = via;
      s.at = now();
      if (opts.onButton) opts.onButton(uid, m, via, now());
    }

    function reply(uid, obj) {
      var p = peers[uid];
      if (p && p.btn && p.btn.readyState === "open") { try { p.btn.send(JSON.stringify(obj)); return; } catch (e) {} }
      var copy = {}, key;
      for (key in obj) if (obj.hasOwnProperty(key) && key !== "k" && obj[key] !== undefined) copy[key] = obj[key];
      db.set(base + "/sp/" + uid + "/" + obj.k, copy).catch(function () {});
    }

    function handleBtnChannel(uid, m, via) {
      if (!m) return;
      if (m.k === "b") { deliverBtn(uid, m, via); return; }
      if (m.k === "p") {
        var t2 = now();
        reply(uid, { k: "o", id: m.id, t1: m.t1, t2: t2, t3: now() });
        return;
      }
      if (m.k === "m") { /* spike: a measured press */
        var tr = now();
        if (opts.onMeasure) opts.onMeasure(uid, m, via, tr, function (tp) {
          reply(uid, { k: "a", id: m.id, t1: m.t1, tr: tr, tp: tp, via: via });
        });
        return;
      }
    }

    function haptic(uid, pattern) {
      var p = peers[uid];
      if (p && p.btn && p.btn.readyState === "open") { try { p.btn.send(JSON.stringify({ k: "h", v: pattern })); } catch (e) {} }
    }
    function tell(uid, obj) {
      var p = peers[uid];
      if (p && p.btn && p.btn.readyState === "open") { try { p.btn.send(JSON.stringify(obj)); } catch (e) {} }
    }

    function answer(uid, offer) {
      if (!RTC || closed) return;
      var old = peers[uid];
      if (old && old.gen === offer.n) return;
      if (old && old.pc) { try { old.pc.close(); } catch (e) {} }
      var p = { gen: offer.n, pc: new RTC(ICE), stick: null, btn: null };
      peers[uid] = p;
      p.pc.ondatachannel = function (ev) {
        var ch = ev.channel;
        try { ch.binaryType = "arraybuffer"; } catch (e) {}
        if (ch.label === "stick") p.stick = ch; else p.btn = ch;
        ch.onmessage = function (e) {
          toBytes(e.data, function (d) {
            var m = unpack(d);
            if (!m) return;
            if (m.k === "s") deliverStick(uid, m, "webrtc");
            else handleBtnChannel(uid, m, "webrtc");
          });
        };
        ch.onopen = function () { if (opts.onPeer) opts.onPeer(uid, "open"); };
        ch.onclose = function () { if (opts.onPeer) opts.onPeer(uid, "closed"); };
      };
      p.pc.setRemoteDescription({ type: "offer", sdp: offer.sdp }).then(function () {
        return p.pc.createAnswer();
      }).then(function (a) {
        return p.pc.setLocalDescription(a);
      }).then(function () {
        waitIce(p.pc, function () {
          if (peers[uid] !== p) return;
          db.set(base + "/sig/" + uid + "/answer", { n: offer.n, sdp: p.pc.localDescription.sdp }).catch(function () {});
        });
      }).catch(function () {});
    }

    offs.push(db.onChild(base + "/sig", function (uid, v) {
      if (v && v.offer && v.offer.sdp) answer(uid, v.offer);
    }));

    /* RTDB fallback input */
    var rtdbSeen = {};
    offs.push(db.onChild(base + "/in", function (uid, v) {
      var s = input(uid);
      var p = peers[uid];
      var live = p && p.stick && p.stick.readyState === "open";
      if (!v) return;
      var prev = rtdbSeen[uid] || { jd: 0, ju: 0, fd: 0, fu: 0 };
      rtdbSeen[uid] = { jd: v.jd || 0, ju: v.ju || 0, fd: v.fd || 0, fu: v.fu || 0 };
      if (live) return; /* WebRTC is carrying this phone */
      s.x = v.x | 0; s.y = v.y | 0;
      s.j = v.j ? 1 : 0; s.f = v.f ? 1 : 0;
      var k;
      for (k = prev.jd; k < (v.jd || 0); k++) { s.jd++; if (opts.onButton) opts.onButton(uid, { k: "b", b: "j", d: 1 }, "rtdb", now()); }
      for (k = prev.ju; k < (v.ju || 0); k++) s.ju++;
      for (k = prev.fd; k < (v.fd || 0); k++) { s.fd++; if (opts.onButton) opts.onButton(uid, { k: "b", b: "f", d: 1 }, "rtdb", now()); }
      for (k = prev.fu; k < (v.fu || 0); k++) s.fu++;
      s.via = "rtdb";
      s.at = now();
    }));
    offs.push(db.onChild(base + "/sp", function (uid, v) {
      if (!v || !v.p) return;
      var p = peers[uid];
      if (p && p.btn && p.btn.readyState === "open") return;
      if (v.p.id === lastPing[uid]) return;
      lastPing[uid] = v.p.id;
      var t2 = now();
      db.set(base + "/sp/" + uid + "/o", { id: v.p.id, t1: v.p.t1, t2: t2, t3: now() }).catch(function () {});
    }));
    var lastPing = {};
    var lastM = {};
    offs.push(db.onChild(base + "/spm", function (uid, v) {
      if (!v || v.id === lastM[uid]) return;
      lastM[uid] = v.id;
      handleBtnChannel(uid, { k: "m", id: v.id, t1: v.t1 }, "rtdb");
    }));

    return {
      inputs: inputs,
      input: input,
      haptic: haptic,
      tell: tell,
      peerState: function (uid) {
        var p = peers[uid];
        if (p && p.stick && p.stick.readyState === "open") return "webrtc";
        return inputs[uid] && inputs[uid].via === "rtdb" ? "rtdb" : "";
      },
      drop: function (uid) {
        var p = peers[uid];
        if (p && p.pc) { try { p.pc.close(); } catch (e) {} }
        delete peers[uid];
        delete inputs[uid];
      },
      close: function () {
        closed = true;
        for (var i = 0; i < offs.length; i++) offs[i]();
        var k;
        for (k in peers) if (peers[k].pc) { try { peers[k].pc.close(); } catch (e) {} }
      }
    };
  }

  root.RidgeLink = { phone: phone, tv: tv, compatDb: compatDb, supported: supported, now: now };
})(window);
