/* Home Resume card: if this phone left a room that is still going,
   show the game icon and code so one tap sits you back down. */
import { db, profileKey, ensureUser, EMULATOR } from "./auth.js";
import { ref, get, onValue } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

(function () {
  var LAST_KEY = "gn-last-room";
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var FOLDERS = { trivia: "trivia", wheel: "wheel", close: "close", blockbuster: "blockbuster", take5tv: "take5tv", words: "words", halls: "halls", dungeons: "dungeons", buzzer: "room", room: "room", lobby: "lobby", spontuneous: "spontuneous" };
  var box = document.getElementById("home-resume");
  if (!box) return;
  var unwatch = null;

  function load() {
    try { return JSON.parse(localStorage.getItem(LAST_KEY) || "null"); } catch (e) { return null; }
  }
  function clear() {
    try { localStorage.removeItem(LAST_KEY); } catch (e) {}
    hide();
  }
  function hide() {
    box.hidden = true;
    box.innerHTML = "";
    box.removeAttribute("href");
    if (unwatch) { unwatch(); unwatch = null; }
  }
  function expired(createdAt) {
    return typeof createdAt === "number" && createdAt > 0 && createdAt < Date.now() - TWELVE_HOURS;
  }
  function ended(data) {
    if (!data) return true;
    if (data.life && data.life.closed) return true;
    if (expired(data.createdAt)) return true;
    return false;
  }
  function iconFor(game) {
    var art = (window.HubTileArt || {})[game];
    if (art && art.emblem) return '<span class="tile-emblem" aria-hidden="true">' + art.emblem + "</span>";
    var list = (window.HUB && window.HUB.companions) || [];
    var row = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === game) row = list[i];
    if (row && window.HubHome) { /* icons live in hub.js closure; fall through */ }
    var mark = (row && row.mark) ? row.mark : (game || "?").slice(0, 4);
    return '<span class="mark" aria-hidden="true">' + String(mark).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    }) + "</span>";
  }
  function hrefFor(rec) {
    var folder = FOLDERS[rec.game] || rec.game;
    if (!folder) return "";
    var url = "companions/" + folder + "/index.html?room=" + encodeURIComponent(rec.code);
    if (EMULATOR) url += "&emu=1";
    return url;
  }
  function paint(rec, data) {
    var game = rec.game || (data && data.game) || "";
    rec.game = game;
    var href = hrefFor(rec);
    if (!href) { hide(); return; }
    var art = (window.HubTileArt || {})[game];
    box.className = "resume-card card-row tile" + (art ? " has-art" : "");
    box.hidden = false;
    box.href = href;
    box.setAttribute("aria-label", rec.code);
    box.innerHTML = (art && art.motif ? '<span class="tile-motif" aria-hidden="true">' + art.motif + "</span>" : "") +
      iconFor(game) +
      '<span class="resume-code">' + rec.code + "</span>";
    var theme = window.HUB && window.HUB.companions && window.HubTheme;
    if (theme) {
      var row = null;
      var list = window.HUB.companions;
      for (var i = 0; i < list.length; i++) if (list[i].id === game) row = list[i];
      if (row && row.theme) {
        var css = window.HubTheme.cardStyle(row.theme);
        if (css) box.setAttribute("style", css);
      }
    }
  }
  function consider(rec, data) {
    if (!rec || !/^[A-Z]{4}$/.test(rec.code || "")) { hide(); return; }
    if (ended(data)) { clear(); return; }
    var game = rec.game || (data && data.game) || "";
    if (data && data.game && rec.game && data.game !== rec.game && data.game !== "lobby") {
      rec.game = data.game;
    }
    if (!game && data && data.game) rec.game = data.game;
    paint(rec, data);
  }

  function start() {
    var rec = load();
    if (!rec || !/^[A-Z]{4}$/.test(rec.code || "")) { hide(); return; }
    var mine = "";
    try { mine = profileKey() || ""; } catch (e) { mine = ""; }
    if (rec.profileKey && mine && rec.profileKey !== mine) { hide(); return; }
    ensureUser().then(function () {
      rec = load();
      if (!rec) { hide(); return; }
      try { mine = profileKey() || mine; } catch (e) {}
      if (rec.profileKey && mine && rec.profileKey !== mine) { hide(); return; }
      var r = ref(db, "rooms/" + rec.code);
      get(r).then(function (snap) {
        if (!snap.exists()) { clear(); return; }
        consider(rec, snap.val());
        if (unwatch) unwatch();
        unwatch = onValue(r, function (s) {
          if (!s.exists()) { clear(); return; }
          consider(load() || rec, s.val());
        }, function () { hide(); });
      }).catch(function () { hide(); });
    }).catch(function () { hide(); });
  }

  start();
})();
