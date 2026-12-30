/* Home Resume card: if this phone left a room that is still going,
   show the game icon and code so one tap sits you back down. */
import { db, profileKey, ensureUser, EMULATOR } from "./auth.js";
import { ref, get, onValue } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

(function () {
  var LAST_KEY = "gn-last-room";
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var FOLDERS = { trivia: "trivia", wheel: "wheel", close: "close", survey: "survey", charades: "charades", doodle: "doodle", punchline: "punchline", priorities: "priorities", wtj: "wtj", ridgefire: "ridgefire", blockbuster: "blockbuster", take5tv: "take5tv", vault: "vault", blitz: "blitz", wagers: "wagers", words: "words", halls: "halls", dungeons: "dungeons", ringout: "ringout", buzzer: "room", room: "room", lobby: "lobby", spontuneous: "spontuneous" };
  var box = document.getElementById("home-resume");
  if (!box) return;
  var unwatch = null;
  var myUid = "";

  function load() {
    try { return JSON.parse(localStorage.getItem(LAST_KEY) || "null"); } catch (e) { return null; }
  }
  function clear() {
    try { localStorage.removeItem(LAST_KEY); } catch (e) {}
    hide();
  }
  function hide() {
    document.body.classList.remove("has-resume");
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
    /* Left the room (Leave removes your seat) or the game is over: nothing to resume. */
    if (myUid && data.players && !data.players[myUid]) {
      /* App kill can mint a new anonymous uid. Keep the resume card when
         this phone's saved name still matches a seat. */
      var savedName = "";
      try { savedName = String((JSON.parse(localStorage.getItem("gn-player-lobby") || "null") || {}).name || localStorage.getItem("gn-display-name") || ""); } catch (e) { savedName = ""; }
      savedName = savedName.replace(/^\s+|\s+$/g, "").toLowerCase();
      var match = false, pid, row;
      if (savedName) {
        for (pid in data.players) {
          if (!data.players.hasOwnProperty(pid)) continue;
          row = data.players[pid];
          if (row && row.name && String(row.name).replace(/^\s+|\s+$/g, "").toLowerCase() === savedName) { match = true; break; }
        }
      }
      if (!match) return true;
    }
    if (data.trivia && data.trivia.stage === "over") return true;
    /* A TV lobby whose TV left the page (no tvSeen for 45 s). */
    if (tvAway(data)) return true;
    return false;
  }
  var TV_STALE_MS = 45000;
  function tvAway(d) {
    if (!d || !d.tvId || d.game !== "lobby") return false;
    if (typeof d.tvSeen !== "number") return false;
    return d.tvSeen < Date.now() - TV_STALE_MS;
  }
  function titleFor(game) {
    if (game === "lobby") return "Game Night TV";
    var list = (window.HUB && window.HUB.companions) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === game) return list[i].title || list[i].name || "";
    return "";
  }
  function iconFor(game) {
    var art = (window.HubTileArt || {})[game];
    if (art && art.emblem) return '<span class="tile-emblem" aria-hidden="true">' + art.emblem + "</span>";
    var list = (window.HUB && window.HUB.companions) || [];
    var row = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === game) row = list[i];
    if (row && window.HubHome) { /* icons live in hub.js closure; fall through */ }
    if (!(row && row.mark)) return '<span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path fill="currentColor" d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5v-10zm2 .5v9h14V6H5zm3 13h8v1.6H8V19z"/></svg></span>';
    var mark = row.mark;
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
    var title = titleFor(game);
    box.setAttribute("aria-label", "Back to " + (title || "your game") + ", room " + rec.code);
    box.innerHTML = (art && art.motif ? '<span class="tile-motif" aria-hidden="true">' + art.motif + "</span>" : "") +
      iconFor(game) +
      '<span class="resume-text"><span class="resume-name">' + String(title || "Your game").replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      }) + '</span><span class="resume-code">' + rec.code + "</span></span>" +
      '<span class="resume-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/></svg></span>';
    document.body.classList.add("has-resume");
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
  var lastData = null;
  function consider(rec, data) {
    lastData = data;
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
    ensureUser().then(function (user) {
      myUid = (user && user.uid) || "";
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

  /* tvSeen stops changing when the TV leaves, so re-check on a timer. */
  setInterval(function () {
    if (box.hidden) return;
    var rec = load();
    if (!rec) return;
    consider(rec, lastData);
  }, 5000);

  start();
})();
