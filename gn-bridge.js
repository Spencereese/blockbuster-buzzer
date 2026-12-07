/* Game Night shell bridge. ES5 on purpose (it runs on old TV browsers).

   The website is the source of truth. Native shells (iPhone app, Fire TV
   app, Vega app) and the Cast receiver just load the live pages, so this
   bridge only feature-detects a shell and passes small JSON messages.
   With no shell it does nothing, so the web never depends on a store
   release and older app versions never break.

   Shells, checked in this order:
     ios      window.webkit.messageHandlers.gn   (WKScriptMessageHandler "gn")
     android  window.GNAndroid.postMessage       (Fire OS @JavascriptInterface)
     vega     window.ReactNativeWebView          (Vega / React Native WebView)
     cast     tv.html?via=cast inside cast-receiver.html (parent window)
     none     plain browser

   Outbound:  GNBridge.send(type, data)  -> true if a shell took it
              iOS gets the object; Android and Vega get a JSON string.
   Inbound:   native code calls GNBridge.receive({ type: "...", ... })
              (an object or a JSON string). The Cast receiver posts
              { gn: 1, type, ... } from the parent window (same origin only).
   Listen:    GNBridge.on(type, fn) ; fn(message)

   Messages in use (keep them tiny and versioned by type name):
     TV page -> shell:   "tv-room"  { code, url, game, stage, via }
     phone   -> shell:   "hosting"  { code, game }
     shell   -> phone:   "tv-room"  { code }   (AirPlay screen's own code; the
                                                phone pairs it like a typed code)
     shell   -> TV page: "hello"    {}         (asks the TV to resend tv-room)
   Cast mode (iPhone app home, cast-mode.js):
     phone   -> shell:   "cast-open" {}        (home Cast button: show the Cast / AirPlay sheet)
     phone   -> shell:   "cast-state-please" {} (page loaded: resend cast-state)
     shell   -> phone:   "cast-state" { on: "1"|"0", via, code }
                                               (a TV is on; code = the TV picker's lobby room) */
(function () {
  "use strict";
  if (window.GNBridge) return;

  var VIAS = { cast: 1, airplay: 1, firetv: 1, browser: 1 };
  var listeners = {};

  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search || "");
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }

  var via = String(param("via") || "").toLowerCase();
  if (!VIAS[via]) via = "";

  function inCastFrame() {
    try { return via === "cast" && window.parent && window.parent !== window; } catch (e) { return false; }
  }

  function detect() {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.gn &&
          typeof window.webkit.messageHandlers.gn.postMessage === "function") return "ios";
    } catch (e) {}
    try { if (window.GNAndroid && typeof window.GNAndroid.postMessage === "function") return "android"; } catch (e2) {}
    try { if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function") return "vega"; } catch (e3) {}
    if (inCastFrame()) return "cast";
    return "none";
  }

  function copy(type, data) {
    var out = { type: String(type) };
    if (data) for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k) && k !== "type") out[k] = data[k];
    return out;
  }

  function send(type, data) {
    var shell = detect();
    var msg = copy(type, data);
    try {
      if (shell === "ios") { window.webkit.messageHandlers.gn.postMessage(msg); return true; }
      if (shell === "android") { window.GNAndroid.postMessage(JSON.stringify(msg)); return true; }
      if (shell === "vega") { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); return true; }
      if (shell === "cast") { msg.gn = 1; window.parent.postMessage(msg, location.origin); return true; }
    } catch (e) {}
    return false;
  }

  function receive(raw) {
    var msg = raw;
    if (typeof raw === "string") {
      try { msg = JSON.parse(raw); } catch (e) { return false; }
    }
    if (!msg || typeof msg.type !== "string") return false;
    var list = listeners[msg.type] || [];
    for (var i = 0; i < list.length; i++) {
      try { list[i](msg); } catch (e2) {}
    }
    return list.length > 0;
  }

  function on(type, fn) {
    if (typeof fn !== "function") return;
    (listeners[type] = listeners[type] || []).push(fn);
  }

  /* The Cast receiver page relays sender messages in from the parent. */
  if (window.addEventListener) {
    window.addEventListener("message", function (event) {
      if (!inCastFrame() || event.source !== window.parent || event.origin !== location.origin) return;
      var data = event.data;
      if (!data || data.gn !== 1 || typeof data.type !== "string") return;
      receive(data);
    });
  }

  window.GNBridge = {
    via: via,
    shell: detect,
    has: function () { return detect() !== "none"; },
    send: send,
    receive: receive,
    on: on
  };
})();
