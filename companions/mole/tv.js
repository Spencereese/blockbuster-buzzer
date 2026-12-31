/* The Mole: the TV view.
   ES5 on purpose (old TV Chromium 65, Fire TV WebView 66): var/function
   only, Firebase 8 namespaced SDK. The TV runs due game steps so a
   backgrounded host never stalls play. Opening this page with no room
   makes one (rooms/{code}/tvId). */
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
  var TWELVE_HOURS = 12 * 60 * 60 * 1000;
  var GAME = "mole";
  var ROOT_GAMES = { trivia: 1, blockbuster: 1, take5tv: 1, words: 1, halls: 1, wheel: 1, close: 1, lobby: 1, doodle: 1, wtj: 1, charades: 1, punchline: 1, mole: 1 };
  var E = window.MoleEngine;
  var ART = window.MoleArt || {};

  function $(id) { return document.getElementById(id); }
  var els = {};
  ["tv-room", "tv-mute", "tv-full", "tv-change", "tv-msg", "tv-msg-text", "tv-lobby", "tv-code-big", "tv-count",
    "tv-chips", "tv-qr", "tv-start", "tv-start-note", "tv-game", "mo-round", "mo-kind", "mo-stage", "mo-timer", "mo-timer-bar", "mo-board", "tv-over",
    "mo-over-stage", "tv-again", "tv-again-note", "tv-bots", "tv-rules", "tv-speaker", "tv-vote",
    "mo-timer-num", "tv-hub", "tv-settings", "tv-settings-panel", "tv-settings-close", "tv-set-pill",
    "tv-rules-live", "tv-bots-set", "tv-unmask", "tv-steal"
  ].forEach(function (id) { els[id] = $(id); });

  var db = null;
  var offset = 0;
  var code = "";
  var roomRef = null;
  var room = null;
  var S = null;
  var sRaw = "";
  var uid = "";
  var creating = false;
  var sawGame = false;
  var lobbyWait = 0;
  var LOBBY_WAIT_MS = 4000;
  var qrFor = "";
  var startAsked = 0;
  var foreignTv = false;
  var ROOM_KEY = "gn-mole-tv-room";
  var cfg = { rounds: 3, clues: "typed", timer: 120, two: true, bots: false, unmask: true, steal: true };
  var SETTINGS_OPEN = false;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function setHtml(el, html) { if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function show(el, on) { if (!el) return; if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", ""); }
  function param(name) {
    var match = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : "";
  }
  function normalizeCode(value) { return String(value || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function cleanName(value) {
    var name = String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ");
    name = name.replace(/^\s+|\s+$/g, "").slice(0, 16);
    return name || "Player";
  }
  function serverNow() { return Date.now() + offset; }

  function useEmulator() {
    var host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    try {
      if (param("emu") === "1") sessionStorage.setItem("gn-emu", "1");
      return sessionStorage.getItem("gn-emu") === "1";
    } catch (e) { return param("emu") === "1"; }
  }
  var EMU = useEmulator();
  var VIA = (function () {
    var v = String(param("via") || "").toLowerCase();
    return v === "cast" || v === "airplay" || v === "firetv" || v === "browser" ? v : "";
  })();
  var NOINPUT = VIA === "cast" || VIA === "airplay";
  var BRIDGE = window.GNBridge || null;
  if (VIA) document.body.className += " via-" + VIA + (NOINPUT ? " is-noinput" : "");
  function viaQuery() { return VIA ? "&via=" + VIA : ""; }
  function emuQuery() { return EMU ? "&emu=1" : ""; }
  function fastQuery() { return param("fast") === "1" ? "&fast=1" : ""; }
  function baseDir() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); }
  function joinUrl(roomCode) { return baseDir() + "?room=" + roomCode + emuQuery() + fastQuery(); }

  var SCREENS = ["tv-msg", "tv-lobby", "tv-game", "tv-over"];
  function screen(id) {
    for (var i = 0; i < SCREENS.length; i++) show(els[SCREENS[i]], SCREENS[i] === id);
    show(els["tv-change"], !NOINPUT);
  }
  function message(text) {
    setText(els["tv-msg-text"], text);
    show(els["tv-hub"], !!foreignTv);
    screen("tv-msg");
  }

  function drawQr(text) {
    var box = els["tv-qr"];
    if (!box || typeof window.qrcode !== "function" || qrFor === text) return;
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount(), quiet = 4, total = count + quiet * 2, d = "";
    for (var r = 0; r < count; r++) for (var c = 0; c < count; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" focusable="false" aria-hidden="true">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
    box.setAttribute("data-url", text);
    qrFor = text;
  }

  function node() { return (room && room.mole) || {}; }
  function gNode() { return node().g || {}; }
  function clues() { return node().c || {}; }
  function votes() { return node().v || {}; }
  function ready() { return node().in || {}; }
  function guesses() { return node().k || {}; }
  function localOpts() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem("gn-mole-opts") || "null"); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object") raw = {};
    return {
      unmask: raw.unmask !== 0 && raw.unmask !== false,
      steal: raw.steal !== 0 && raw.steal !== false
    };
  }
  function saveLocalOpts(next) {
    try { localStorage.setItem("gn-mole-opts", JSON.stringify({ unmask: next.unmask ? 1 : 0, steal: next.steal ? 1 : 0 })); } catch (e) {}
  }
  function readCfg() {
    var raw = node().cfg || {};
    var loc = localOpts();
    cfg = E.cleanCfg({
      rounds: raw.rounds, clues: raw.clues, timer: raw.timer,
      two: raw.two !== 0 && raw.two !== false, bots: raw.bots === 1 || raw.bots === true,
      unmask: loc.unmask, steal: loc.steal,
      fast: fastMode()
    });
    return cfg;
  }
  function players() {
    var out = [];
    var list = (room && room.players) || {};
    Object.keys(list).forEach(function (pid) {
      var row = list[pid] || {};
      if (!row.name) return;
      out.push({ pid: pid, name: cleanName(row.name), joined: typeof row.joined === "number" ? row.joined : 0,
        av: typeof row.av === "number" && row.av >= 0 && row.av < E.AVATARS.length ? row.av : 0, off: row.on === false });
    });
    out.sort(function (a, b) { return (a.joined - b.joined) || (a.pid < b.pid ? -1 : 1); });
    return out;
  }
  function joinOrder() { var l = players(), o = []; for (var i = 0; i < l.length; i++) o.push(l[i].pid); return o; }
  function nameMap() {
    var out = {}, list = (room && room.players) || {}, pid;
    for (pid in list) if (list.hasOwnProperty(pid) && list[pid] && list[pid].name) out[pid] = cleanName(list[pid].name);
    return out;
  }
  function stillHere(row, now) {
    if (!row || row.on !== false) return true;
    if (typeof row.offAt !== "number") return true;
    return !(window.GnHost && window.GnHost.isGone(row, now));
  }
  function liveOrder() {
    var now = serverNow(), out = [], i, pid, row;
    var list = joinOrder();
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      row = room && room.players && room.players[pid];
      if (!stillHere(row, now)) continue;
      out.push(pid);
    }
    return out;
  }
  function seatedOrder() { return S ? E.present(S, liveOrder()) : liveOrder(); }
  function nameOf(pid) {
    var row = room && room.players && room.players[pid];
    if (row && row.name) return cleanName(row.name);
    if (S && S.nm && S.nm[pid]) return S.nm[pid];
    if (E.isBot(pid)) return E.nameOfBot(pid);
    return "Someone";
  }
  function avOf(pid) {
    if (E.isBot(pid)) return E.AVATARS[(parseInt(String(pid).replace("bot-", ""), 10) + 4) % E.AVATARS.length];
    var row = room && room.players && room.players[pid];
    var av = row && typeof row.av === "number" ? row.av : 0;
    return E.AVATARS[av] || E.AVATARS[0];
  }
  function parseState() {
    var raw = gNode().s;
    if (typeof raw !== "string" || !raw) { S = null; sRaw = ""; return; }
    if (raw === sRaw) return;
    try { S = JSON.parse(raw); sRaw = raw; } catch (e) { S = null; sRaw = ""; }
  }
  function fastMode() { return (EMU && param("fast") === "1") || param("fast") === "1"; }
  function sfx() { return window.MoleSound || null; }

  var tickBusy = false;
  function isTvOwner() {
    return !!(room && uid && room.tvId === uid);
  }
  function tickGame(extra) {
    extra = extra || {};
    if (!roomRef || tickBusy || !room || foreignTv) return;
    if (room.tvId && room.tvId !== uid) return;
    if (window.GnLife && window.GnLife.paused()) return;
    if (room.life && room.life.closed) return;
    var g = gNode();
    var st = g.stage || "lobby";
    if (st !== "play" && !(typeof g.start === "number")) return;
    tickBusy = true;
    var now = serverNow();
    var n = node();
    var c = readCfg();
    c.fast = fastMode();
    var opts = {
      order: liveOrder(), roomOrder: liveOrder(), clues: n.c || {}, votes: n.v || {},
      ready: n.in || {}, guesses: n.k || {}, life: room.life || {}, names: nameMap(),
      cfg: c, adv: !!extra.adv, callVote: !!extra.callVote, nextSpeaker: !!extra.nextSpeaker
    };
    roomRef.child("mole/g").transaction(function (cur) {
      if (!cur) return;
      var res = E.tick(cur, now, opts);
      if (!res.changed) return;
      return res.g;
    }, function () { tickBusy = false; }, false);
  }

  var heardId = -1;
  var lastBeep = 0;
  var lastVoteN = -1;
  function sounds() {
    var snd = sfx();
    var house = window.GnSound;
    if (house && house.muted && house.muted()) { if (snd) snd.mute(true); }
    else if (snd) snd.mute(false);
    if (!S) return;
    var e = S.e || {};
    if (e.id && e.id !== heardId) {
      var first = heardId === -1;
      heardId = e.id;
      if (!first && snd) {
        if (e.k === "brief") snd.brief();
        else if (e.k === "clue" || e.k === "spoken") snd.lock();
        else if (e.k === "vote") { snd.tension(); }
        else if (e.k === "flip" || e.k === "split") {
          snd.tension();
          setTimeout(function () { if (sfx()) sfx().reveal(); }, 700);
          setTimeout(function () { if (sfx() && sfx().stamp) sfx().stamp(); }, 1280);
        }
        else if (e.k === "steal") snd.steal();
        else if (e.k === "escape") snd.escape();
        else if (e.k === "agents" || e.k === "stealwin") snd.reveal();
        else if (e.k === "over") snd.win();
      }
    }
    if ((S.ph === "clue" || S.ph === "talk" || S.ph === "vote" || S.ph === "steal" || S.ph === "spoken" || S.ph === "brief") && S.dl) {
      var left = Math.ceil((S.dl - serverNow()) / 1000);
      if (left > 0 && left <= 5 && left !== lastBeep) { lastBeep = left; if (snd) snd.tick(); }
    }
    if (S.ph === "vote") {
      var n = E.votedCount(S, votes(), liveOrder());
      if (lastVoteN !== -1 && n > lastVoteN && snd) snd.vote();
      lastVoteN = n;
    } else lastVoteN = -1;
  }

  function gridHtml(hit, dim) {
    var html = '<div class="mo-grid' + (dim ? " is-dim" : "") + '">', i, word;
    var grid = (S && S.grid) || [];
    for (i = 0; i < grid.length; i++) {
      word = grid[i];
      html += '<div class="mo-cell' + (hit && word === S.word ? " is-hit" : "") + (dim ? " is-pulse" : "") + '">' + esc(word) + "</div>";
    }
    return html + "</div>";
  }
  function voteTallyHtml() {
    var list = seatedOrder(), html = '<ul class="mo-tally">', i, pid, target, counts = (S.tally && S.tally.counts) || {};
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      target = E.voteSnapOf ? E.voteSnapOf(S, votes(), pid) : E.voteOf(S, votes(), pid);
      html += "<li><b>" + esc(nameOf(pid)) + "</b> accused " + esc(target ? nameOf(target) : "nobody") + "</li>";
    }
    html += "</ul><ul class=\"mo-tally mo-tally-counts\">";
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      html += "<li>" + esc(nameOf(pid)) + " · " + (counts[pid] || 0) + "</li>";
    }
    return html + "</ul>";
  }
  function tagsHtml(pid) {
    var tags = E.tagsOf ? E.tagsOf(S, pid) : [], html = "", i;
    if (!tags.length) return "";
    html = '<span class="mo-tags">';
    for (i = 0; i < tags.length; i++) html += "<i>" + esc(tags[i]) + "</i>";
    return html + "</span>";
  }
  function leftSec() {
    if (!S || !S.dl) return 0;
    return Math.max(0, Math.ceil((S.dl - serverNow()) / 1000));
  }
  function clueCards() {
    var list = seatedOrder(), html = '<div class="mo-clues">', i, pid, t;
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      t = E.clueOf(S, clues(), pid) || "...";
      html += '<div class="mo-clue"><b>' + esc(t) + "</b><span>" + esc(nameOf(pid)) + "</span></div>";
    }
    return html + "</div>";
  }
  function boardHtml() {
    var order = S ? E.ranked(S) : seatedOrder();
    var html = "", i, pid, locked = false;
    if (!S) order = liveOrder();
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      locked = false;
      if (S && S.ph === "clue") locked = !!E.clueOf(S, clues(), pid);
      if (S && S.ph === "vote") locked = !!E.voteOf(S, votes(), pid);
      if (S && S.ph === "brief") locked = E.readyOf(S, ready(), pid);
      html += '<li class="' + (locked ? "is-in" : "") + '"><i class="mo-dot" style="background:' + avOf(pid) + '"></i>' + esc(nameOf(pid));
      if (S && S.sc && S.ph !== "brief") html += " " + ((S.sc[pid] || 0));
      html += "</li>";
    }
    return html;
  }
  function rankMap() {
    var rows = E.rankRows ? E.rankRows(S) : [], map = {}, i;
    for (i = 0; i < rows.length; i++) map[rows[i].pid] = rows[i];
    return map;
  }
  function podiumHtml() {
    var rows = S && E.rankRows ? E.rankRows(S) : [];
    var html = '<div class="mo-podium"><div class="mo-hero-cup">' + (ART.crown ? ART.crown("mo-crown") : "") + "</div>";
    html += "<h2>Game Night Cup</h2><div class=\"mo-steps\">";
    var order = [1, 0, 2], i, row, pid, slot;
    for (i = 0; i < order.length; i++) {
      slot = order[i];
      row = rows[slot];
      if (!row) continue;
      pid = row.pid;
      html += '<div class="mo-step mo-step-' + (slot + 1) + '">';
      if (slot === 0 && ART.crown) html += ART.crown("mo-crown");
      html += '<i style="background:' + avOf(pid) + '"></i>';
      html += "<b>" + esc(nameOf(pid)) + "</b>";
      html += "<em>" + row.score + "</em>";
      html += '<div class="mo-block mo-block-' + (slot + 1) + (row.tied ? " is-tied" : "") + '">' + esc(row.label) + "</div></div>";
    }
    html += '</div><ol class="mo-rest">';
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      pid = row.pid;
      html += "<li><span class=\"mo-rank-badge\">" + esc(row.label) + "</span> " + esc(nameOf(pid)) + " · " + row.score + "</li>";
    }
    return html + "</ol></div>";
  }
  function scoreHtml() {
    var order = S ? E.ranked(S) : [], html = '<div class="mo-scoreboard">', i, pid, d, ranks = rankMap(), row, total;
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      d = (S.delta && S.delta[pid]) || 0;
      if (!(d > 0)) d = 0;
      total = (S.sc && S.sc[pid]) || 0;
      row = ranks[pid];
      html += '<div class="mo-score-row"><span class="mo-rank-badge">' + esc(row && row.label ? row.label : String(i + 1)) + "</span>";
      html += '<i class="mo-dot" style="background:' + avOf(pid) + '"></i>';
      html += "<b>" + esc(nameOf(pid)) + "</b>";
      html += '<em>' + total + "</em>";
      if (d > 0) html += '<span class="mo-gain">+' + d + "</span>";
      html += tagsHtml(pid);
      html += "</div>";
    }
    return html + "</div>";
  }
  function sealCardsHtml() {
    var list = seatedOrder(), html = '<div class="mo-seals">', i, pid, readyNow;
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      readyNow = E.readyOf(S, ready(), pid);
      html += '<div class="mo-seal' + (readyNow ? " is-ready" : "") + '"><i style="background:' + avOf(pid) + '"></i>';
      html += "<b>" + esc(nameOf(pid)) + "</b>";
      html += '<span class="mo-ready-stamp">' + (readyNow ? "READY" : "SEALED") + "</span></div>";
    }
    return html + "</div>";
  }

  function renderGame() {
    var html = '<div class="mo-center">';
    var kind = "";
    var left, who;
    if (S.ph === "brief") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = "Briefing";
      html += '<div class="mo-folder"><p class="mo-folder-tab">Briefing</p>';
      html += '<p class="mo-kicker-tv">Check your phones</p><p class="mo-prompt-tv">Roles are dealt. Keep your card covered.</p>';
      html += sealCardsHtml();
      html += '<p class="mo-waitline">' + readyLine() + "</p></div>";
    } else if (S.ph === "clue") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = S.catName || "Category";
      html += gridHtml(false);
      html += '<div class="mo-prompt-card">' + esc(S.prompt || "") + "</div>";
      html += '<p class="mo-waitline">' + clueWait() + "</p>";
    } else if (S.ph === "spoken") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = S.catName || "Spoken clues";
      who = S.o[S.speaker] || "";
      html += '<p class="mo-prompt-tv">' + esc(nameOf(who)) + " speaks</p>";
      html += gridHtml(false);
      html += '<div class="mo-prompt-card">' + esc(S.prompt || "") + "</div>";
    } else if (S.ph === "show" || S.ph === "talk") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = S.ph === "talk" ? "Discuss" : (S.catName || "Clues");
      html += gridHtml(false);
      html += clueCards();
      if (S.ph === "talk") {
        left = leftSec();
        html += '<p class="mo-count' + (left <= 5 ? " is-low" : "") + '" id="mo-talk-count">' + left + "s</p>";
        html += '<p class="mo-waitline">Talk it out, then call the vote.</p>';
      }
    } else if (S.ph === "vote") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = "Vote";
      html += '<p class="mo-kicker-tv">Who is the Mole?</p>';
      html += clueCards();
      html += gridHtml(false).replace('class="mo-grid"', 'class="mo-grid is-vote"');
      html += '<p class="mo-waitline">Votes locked: ' + E.votedCount(S, votes(), liveOrder()) + " / " + seatedOrder().length + "</p>";
    } else if (S.ph === "flip") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = "Reveal";
      html += '<div class="mo-reveal mo-reveal-stage' + (S.unmask === false ? " is-quick" : "") + '">';
      html += '<p class="mo-suspense">The votes are in. Unsealing the dossier…</p>';
      if (S.split) {
        html += '<div class="mo-flip is-split"><div class="mo-flip-inner">';
        html += '<div class="mo-flip-face mo-flip-back"><em>CLASSIFIED</em><b>Split dossier</b></div>';
        html += '<div class="mo-flip-face mo-flip-front"><b>No majority</b><span class="mo-rubber is-split">SPLIT VOTE</span></div>';
        html += "</div></div>";
        html += '<p class="mo-banner is-bad mo-outcome">Split Vote! No one caught. The Mole escapes!</p>';
      } else {
        html += '<p class="mo-kicker-tv">The room accused</p>';
        html += '<div class="mo-reveal-gap"></div>';
        html += '<div class="mo-flip"><div class="mo-flip-inner">';
        html += '<div class="mo-flip-face mo-flip-back"><em>CLASSIFIED</em><b>Suspect dossier</b><span>Eyes only</span></div>';
        html += '<div class="mo-flip-face mo-flip-front' + (S.caughtMole ? " is-mole" : " is-agent") + '"><b>' +
          esc(nameOf(S.suspect)) + '</b><span class="mo-rubber ' + (S.caughtMole ? "is-mole" : "is-agent") + '">' +
          (S.caughtMole ? "THE MOLE" : "AGENT") + "</span></div>";
        html += "</div></div>";
        html += '<p class="mo-banner mo-outcome ' + (S.caughtMole ? "is-good" : "is-bad") + '">' +
          (S.caughtMole ? "Caught! " + esc(nameOf(S.suspect)) + " is the Mole." : esc(nameOf(S.suspect)) + " is an Agent. The Mole is still hidden.") + "</p>";
      }
      html += voteTallyHtml();
      html += "</div>";
    } else if (S.ph === "steal") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = "Last chance";
      left = leftSec();
      html += '<div class="mo-steal-frame">';
      html += '<div class="mo-stamp-wrap">' + (ART.tension ? ART.tension("mo-stamp") : "") + "</div>";
      html += '<p class="mo-banner">MOLE\'S LAST-CHANCE STEAL</p>';
      html += '<p class="mo-count' + (left <= 5 ? " is-low" : "") + '" id="mo-steal-count">' + left + "s</p>";
      html += '<p class="mo-prompt-tv">' + esc(nameOf(S.caught)) + " has " + left + "s to tap the secret word.</p>";
      html += gridHtml(false, true);
      html += "</div>";
    } else if (S.ph === "result") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = "Result";
      if (S.res && S.res.kind === "steal") html += '<p class="mo-banner">MOLE STEALS THE ROUND</p>';
      else if (S.res && S.res.kind === "agents") html += '<p class="mo-banner is-good">AGENTS WIN THE ROUND</p>';
      else if (S.res && S.res.kind === "split") html += '<p class="mo-banner is-bad">Split Vote! No one caught. The Mole escapes!</p>';
      else html += '<p class="mo-banner is-bad">The Mole escapes!</p>';
      html += '<p class="mo-prompt-tv">Secret word: ' + esc(S.word || "") + "</p>";
      html += gridHtml(true);
      html += '<p class="mo-waitline">Mole: ' + moleNames() + "</p>";
      html += scoreHtml();
    } else if (S.ph === "board") {
      setText(els["mo-round"], "Round " + S.r + " / " + S.rounds);
      kind = "Scores";
      html += '<div class="mo-folder"><p class="mo-folder-tab">Scoreboard</p>' + scoreHtml() + "</div>";
    } else {
      html += '<p class="mo-prompt-tv">The Mole</p>';
    }
    html += "</div>";
    setText(els["mo-kind"], kind);
    setHtml(els["mo-stage"], html);
    setHtml(els["mo-board"], boardHtml());
    if (els["tv-game"]) {
      if (S.ph === "board" || S.ph === "result") els["tv-game"].className = "tv-panel mo-game is-scorephase";
      else els["tv-game"].className = "tv-panel mo-game";
    }
    renderTimer();
    paintHost();
  }
  function moleNames() {
    var i, out = [];
    if (!S || !S.moles) return "";
    for (i = 0; i < S.moles.length; i++) out.push(nameOf(S.moles[i]));
    return out.join(", ");
  }
  function readyLine() {
    var list = seatedOrder(), n = 0, i;
    for (i = 0; i < list.length; i++) if (!E.readyOf(S, ready(), list[i])) n += 1;
    return n ? n + " still reading the dossier" : "Everyone is ready";
  }
  function clueWait() {
    var list = seatedOrder(), n = 0, i;
    for (i = 0; i < list.length; i++) if (!E.clueOf(S, clues(), list[i])) n += 1;
    return n ? n + " still writing a clue" : "Every clue is in";
  }
  function renderTimer() {
    var on = S && S.dl && (S.ph === "brief" || S.ph === "clue" || S.ph === "talk" || S.ph === "vote" || S.ph === "steal" || S.ph === "spoken");
    var auto = S && S.nx && S.at && (S.ph === "show" || S.ph === "flip" || S.ph === "result");
    var left, stealEl, talkEl;
    if (on || auto) els["mo-timer"].className = "mo-timer is-on"; else els["mo-timer"].className = "mo-timer";
    if (els["mo-timer-num"]) {
      if (on) {
        left = leftSec();
        setText(els["mo-timer-num"], left + "s");
        els["mo-timer-num"].className = "mo-timer-num is-on" + (left <= 5 ? " is-low" : "");
      } else {
        setText(els["mo-timer-num"], "");
        els["mo-timer-num"].className = "mo-timer-num";
      }
    }
    stealEl = $("mo-steal-count");
    talkEl = $("mo-talk-count");
    if (stealEl && S && S.ph === "steal") {
      left = leftSec();
      setText(stealEl, left + "s");
      stealEl.className = "mo-count" + (left <= 5 ? " is-low" : "");
    }
    if (talkEl && S && S.ph === "talk") {
      left = leftSec();
      setText(talkEl, left + "s");
      talkEl.className = "mo-count" + (left <= 5 ? " is-low" : "");
    }
    if (!on && !auto) return;
    var pct, len;
    if (on) {
      len = Math.max(1, S.ph === "clue" ? E.ms(S, "clue") : E.ms(S, S.ph === "brief" ? "brief" : S.ph));
      pct = Math.max(0, Math.min(100, (S.dl - serverNow()) / len * 100));
      if ((S.dl - serverNow()) <= 5000) els["mo-timer"].className = "mo-timer is-on is-low";
    } else {
      len = Math.max(1, S.nx - S.at);
      pct = Math.max(0, Math.min(100, (S.nx - serverNow()) / len * 100));
    }
    els["mo-timer-bar"].style.width = pct.toFixed(1) + "%";
  }
  function paintHost() {
    var mine = isTvOwner() && !foreignTv;
    show(els["tv-speaker"], mine && S && S.ph === "spoken");
    show(els["tv-vote"], mine && S && (S.ph === "talk" || S.ph === "spoken" || S.ph === "show"));
  }

  function paintRules() {
    var c = readCfg();
    var html = "";
    html += '<button type="button" class="tv-btn tv-small tv-focus mo-rule" id="rule-rounds">Rounds: ' + c.rounds + "</button>";
    html += '<button type="button" class="tv-btn tv-small tv-focus mo-rule" id="rule-clues">Clues: ' + (c.clues === "spoken" ? "Spoken" : "Typed") + "</button>";
    html += '<button type="button" class="tv-btn tv-small tv-focus mo-rule" id="rule-timer">Timer: ' + c.timer + "s</button>";
    html += '<button type="button" class="tv-btn tv-small tv-focus mo-rule" id="rule-two">Two Moles: ' + (c.two ? "On" : "Off") + "</button>";
    setHtml(els["tv-rules-live"] || els["tv-rules"], html);
    bindRules();
    paintBotBtn(els["tv-bots"], c);
    paintBotBtn(els["tv-bots-set"], c);
    paintTwist(els["tv-unmask"], c.unmask !== false, "Dramatic unmasking");
    paintTwist(els["tv-steal"], c.steal !== false, "Last-chance steal");
    paintSetPill(c);
    show(els["tv-settings-panel"], SETTINGS_OPEN);
  }
  function paintBotBtn(el, c) {
    if (!el) return;
    el.textContent = c.bots ? "AI Bots: On" : "AI Bots: Off";
    el.setAttribute("aria-pressed", c.bots ? "true" : "false");
    el.className = "tv-btn tv-focus mo-bots" + (c.bots ? " is-on" : "");
  }
  function paintTwist(el, on, label) {
    if (!el) return;
    el.textContent = label + (on ? ": On" : ": Off");
    el.setAttribute("aria-pressed", on ? "true" : "false");
    el.className = "tv-btn tv-focus tv-twist" + (on ? " is-on" : "");
  }
  function paintSetPill(c) {
    var bits = [];
    if (c.rounds !== 3) bits.push(c.rounds + " rounds");
    if (c.clues === "spoken") bits.push("Spoken");
    if (c.timer !== 120) bits.push(c.timer + "s");
    if (!c.two) bits.push("One Mole");
    if (c.bots) bits.push("Bots on");
    if (c.unmask === false) bits.push("Quick reveal");
    if (c.steal === false) bits.push("No steal");
    if (els["tv-set-pill"]) {
      setText(els["tv-set-pill"], bits.join(" · "));
      show(els["tv-set-pill"], bits.length > 0);
    }
  }
  function writeCfg(next) {
    if (!roomRef || !isTvOwner()) return;
    var c = E.cleanCfg(next);
    saveLocalOpts(c);
    roomRef.child("mole/cfg").set({
      rounds: c.rounds, clues: c.clues, timer: c.timer, two: c.two ? 1 : 0, bots: c.bots ? 1 : 0
    }).catch(function () {});
  }
  function bindRules() {
    var r = $("rule-rounds"), cl = $("rule-clues"), t = $("rule-timer"), two = $("rule-two");
    if (r) r.onclick = function () { var c = readCfg(); c.rounds = c.rounds === 3 ? 5 : 3; writeCfg(c); };
    if (cl) cl.onclick = function () { var c = readCfg(); c.clues = c.clues === "typed" ? "spoken" : "typed"; writeCfg(c); };
    if (t) t.onclick = function () {
      var c = readCfg();
      c.timer = c.timer === 90 ? 120 : c.timer === 120 ? 180 : 90;
      writeCfg(c);
    };
    if (two) two.onclick = function () { var c = readCfg(); c.two = !c.two; writeCfg(c); };
  }

  function seatCount() {
    var c = readCfg();
    return E.fillBots(liveOrder(), c.bots).length;
  }
  function renderLobby() {
    var ids = liveOrder();
    var list = players().filter(function (p) { return ids.indexOf(p.pid) !== -1; });
    var c = readCfg();
    var seats = E.fillBots(ids, c.bots);
    setText(els["tv-code-big"], code);
    drawQr(joinUrl(code));
    setText(els["tv-count"], list.length ? list.length + (list.length === 1 ? " player" : " players") + " in" + (c.bots && seats.length > list.length ? " + bots" : "") : "Waiting for players");
    var chips = "", i;
    for (i = 0; i < list.length; i++) {
      chips += '<li class="tv-chip"><i style="background:' + E.AVATARS[list[i].av] + '"></i>' + esc(list[i].name) +
        (room.hostId === list[i].pid ? " · host" : "") + "</li>";
    }
    if (c.bots) {
      for (i = 0; i < seats.length; i++) {
        if (!E.isBot(seats[i])) continue;
        chips += '<li class="tv-chip"><i style="background:' + avOf(seats[i]) + '"></i>' + esc(E.nameOfBot(seats[i])) + " · bot</li>";
      }
    }
    setHtml(els["tv-chips"], chips);
    paintRules();
    paintStart(els["tv-start"], els["tv-start-note"]);
  }
  function startNote() {
    var g = gNode();
    var pending = startAsked && g.start && g.start >= startAsked - 5000;
    var n = seatCount();
    var humans = liveOrder().length;
    if (!humans && !readCfg().bots) return "Scan the code to join";
    if (n < E.MIN) return "Need " + E.MIN + " or more players";
    if (n > E.MAX) return "Up to " + E.MAX + " players";
    if (pending) return "Starting…";
    return NOINPUT ? "The host starts from their phone" : "";
  }
  function paintStart(btn, note) {
    var g = gNode();
    var pending = startAsked && g.start && g.start >= startAsked - 5000;
    var n = seatCount();
    btn.disabled = n < E.MIN || n > E.MAX || !!pending;
    setText(note, startNote());
    if (btn.disabled && document.activeElement === btn) { try { btn.blur(); } catch (e) {} }
    var active = document.activeElement;
    if (!btn.disabled && (!active || active === document.body) && !NOINPUT) { try { btn.focus(); } catch (e2) {} }
  }
  function renderOver() {
    setHtml(els["mo-over-stage"], podiumHtml());
    paintStart(els["tv-again"], els["tv-again-note"]);
  }

  function noteNight(stage) {
    var places, order, i, pid, key, topName, topScore;
    if (!window.GNNight || !S || stage !== "over") return;
    order = E.ranked(S);
    places = [];
    for (i = 0; i < order.length; i++) {
      pid = order[i];
      places.push({ name: nameOf(pid), score: (S.sc && S.sc[pid]) || 0 });
    }
    if (places.length) {
      topName = places[0].name;
      topScore = places[0].score;
      window.GNNight.noteMoment("mole", { kind: "mole", name: topName, n: topScore, line: "The Mole winner: " + topName + ", " + topScore + "." });
    }
    key = "mole:" + code + ":" + (S.gid || 0);
    if (window.GNNight.finish({ game: "mole", title: "The Mole", key: key, places: places }) && db) window.GNNight.publish(db, code);
  }

  var paintKey = "";
  function showForeignTv() {
    foreignTv = true;
    message("This room is hosted on another TV");
    show(els["tv-hub"], true);
    show(els["tv-change"], false);
  }
  function render(force) {
    if (!room) return;
    if (foreignTv) return;
    parseState();
    if (force) tickGame();
    sounds();
    var stage = gNode().stage || "lobby";
    var stamp = stage + "|" + (S ? S.id + ":" + S.ph + ":" + S.speaker + ":" + JSON.stringify(S.sc || {}) : "") + "|" +
      JSON.stringify(clues()[S && S.gid] || {}) + "|" + JSON.stringify(votes()) + "|" + JSON.stringify(ready()) + "|" + liveOrder().join(",") + "|" + JSON.stringify(node().cfg || {});
    if (!force && stamp === paintKey && stage === "play") { renderTimer(); paintHost(); return; }
    paintKey = stamp;
    setText(els["tv-room"], "Room " + code);
    if ((stage === "play" || stage === "over") && !S) stage = "lobby";
    if (stage === "play" && S) { renderGame(); screen("tv-game"); }
    else if (stage === "over" && S) { renderOver(); screen("tv-over"); }
    else { renderLobby(); screen("tv-lobby"); }
    tellShell(false);
    noteNight(stage);
  }

  function askStart() {
    if (!roomRef || !room) return;
    if (seatCount() < E.MIN || seatCount() > E.MAX) return;
    startAsked = serverNow();
    roomRef.child("mole/g/start").set(firebase.database.ServerValue.TIMESTAMP).catch(function () {
      startAsked = 0;
      setText(els["tv-start-note"], "Couldn't start. Try again.");
    });
    render();
  }

  var LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  function randomCode() { var out = ""; for (var i = 0; i < 4; i++) out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); return out; }
  function savedRoom() { try { return normalizeCode(localStorage.getItem(ROOM_KEY)); } catch (e) { return ""; } }
  function saveRoom(value) { try { localStorage.setItem(ROOM_KEY, value); } catch (e) {} }
  function expired(data) { return typeof data.createdAt === "number" && data.createdAt < serverNow() - TWELVE_HOURS; }

  function createRoom(tries) {
    if (creating && !tries) return;
    creating = true;
    tries = tries || 0;
    if (tries > 8) {
      creating = false;
      message("Couldn't open a room. Check the TV's internet" + (VIA ? ". Trying again…" : ", then reload."));
      if (VIA) setTimeout(function () { if (!code || !room) createRoom(0); }, 10000);
      return;
    }
    message("Opening a room…");
    var next = randomCode();
    db.ref("rooms/" + next).transaction(function (current) {
      if (current !== null) return undefined;
      return { createdAt: firebase.database.ServerValue.TIMESTAMP, tvId: uid, game: GAME,
        mole: { g: { stage: "lobby" }, cfg: { rounds: 3, clues: "typed", timer: 120, two: 1, bots: 0 } } };
    }, function (error, committed) {
      if (error || !committed) { createRoom(tries + 1); return; }
      creating = false;
      saveRoom(next);
      var prev = window.GnLife ? window.GnLife.tvTakePrev() : "";
      if (prev && prev !== next) db.ref("rooms/" + prev + "/life").update({ next: next, nextGame: GAME }).catch(function () {});
      watch(next);
    }, false);
  }
  function openRoom() {
    var last = VIA ? savedRoom() : "";
    if (last.length !== 4) { createRoom(0); return; }
    message("Opening a room…");
    db.ref("rooms/" + last).once("value", function (snap) {
      var data = snap.val();
      if (data && data.tvId === uid && data.game === GAME && !expired(data) && !(data.life && data.life.closed) && !(data.mole && data.mole.g && data.mole.g.stage === "over")) watch(last);
      else createRoom(0);
    }, function () { createRoom(0); });
  }
  function goHubMenu() {
    var q = [];
    if (code) q.push("room=" + code);
    if (EMU) q.push("emu=1");
    if (VIA) q.push("via=" + VIA);
    location.replace("../../tv-picker.html" + (q.length ? "?" + q.join("&") : ""));
  }
  function clearLobbyWait() {
    if (lobbyWait) {
      clearTimeout(lobbyWait);
      lobbyWait = 0;
    }
  }
  /* Lobby wins once this TV has seen the game. If the page opened first,
     wait briefly for the launch write, then leave if the room stays lobby.
     Do not write the game back: a returned lobby must stay a lobby. */
  function onLobby() {
    if (sawGame) {
      clearLobbyWait();
      goHubMenu();
      return;
    }
    if (!lobbyWait) {
      lobbyWait = setTimeout(function () {
        lobbyWait = 0;
        goHubMenu();
      }, LOBBY_WAIT_MS);
    }
  }
  function stageNow() { return gNode().stage || "lobby"; }
  function lifeCtx() {
    var st = stageNow();
    return {
      side: "tv", code: code, uid: uid, game: GAME, stage: st,
      inGame: st === "play", over: st === "over", isHost: false, now: serverNow,
      write: function (patch) { return roomRef ? roomRef.update(patch) : null; },
      onQuit: function () { leaveRoom("quit"); }
    };
  }
  var leaving = false;
  function leaveRoom(why) {
    if (leaving) return;
    leaving = true;
    var from = code, ref = roomRef, done = false;
    var go = function () { if (done) return; done = true; if (from && window.GnLife) window.GnLife.tvLeft(from); leaveNow(); };
    if (ref && room && !(room.life && room.life.closed)) {
      ref.child("life").update({ closed: serverNow(), why: why || (stageNow() === "over" ? "done" : "menu"), pause: null }).then(go, go);
      setTimeout(go, 2500);
    } else go();
  }
  function leave() {
    if (window.GnLife && room && window.GnLife.back()) return;
    leaveRoom("");
  }
  function leaveNow() {
    if (roomRef) roomRef.off();
    roomRef = null; room = null; S = null; sRaw = ""; code = ""; qrFor = "";
    setText(els["tv-room"], "");
    goHubMenu();
  }
  function toRootTv(roomCode) { location.replace("../../tv.html?room=" + roomCode + emuQuery() + viaQuery()); }

  function watch(next) {
    if (roomRef) roomRef.off();
    code = next; room = null; S = null; sRaw = "";
    sawGame = false;
    clearLobbyWait();
    try { history.replaceState(null, "", location.pathname + "?room=" + code + emuQuery() + viaQuery() + fastQuery()); } catch (e) {}
    message("Finding room " + code + "…");
    roomRef = db.ref("rooms/" + code);
    roomRef.on("value", function (snap) {
      if (!snap.exists()) { room = null; deadRoom("No room " + code + "."); return; }
      var data = snap.val() || {};
      if (expired(data)) { deadRoom("Room " + code + " has expired."); return; }
      if (data.game === "lobby") {
        if (data.tvId && data.tvId !== uid && !sawGame) { goHubMenu(); return; }
        onLobby();
        return;
      }
      if (data.game !== GAME) {
        if (ROOT_GAMES[data.game]) { toRootTv(code); return; }
        deadRoom("Room " + code + " is a different game.");
        return;
      }
      sawGame = true;
      clearLobbyWait();
      clearTimeout(deadTimer);
      if (followGo(data)) return;
      if (data.tvId && data.tvId !== uid) { showForeignTv(); return; }
      foreignTv = false;
      room = data;
      if (window.GnHouse) window.GnHouse.adopt(data.house);
      if (data.life && data.life.closed) {
        if (NOINPUT) { if (window.GnLife) window.GnLife.tvLeft(code); deadRoom("That game ended."); return; }
        leaveRoom("");
        return;
      }
      render(true);
      if (window.GnLife) window.GnLife.sync(room, lifeCtx());
    }, function () { message("Lost the connection. Check the TV's internet."); });
  }
  var deadTimer = 0;
  function deadRoom(text) {
    clearTimeout(deadTimer);
    if (!VIA) { message(text + " Press Back for the menu."); return; }
    message(text + " Opening a new room…");
    var from = code;
    deadTimer = setTimeout(function () {
      if (code !== from) return;
      if (roomRef) roomRef.off();
      roomRef = null; room = null;
      createRoom(0);
    }, 3000);
  }
  var bridgeSent = "";
  function tellShell(force) {
    if (!BRIDGE || !code || !room) return;
    var stage = stageNow();
    var key = code + "|" + GAME + "|" + stage;
    if (!force && key === bridgeSent) return;
    bridgeSent = key;
    BRIDGE.send("tv-room", { code: code, url: joinUrl(code), game: GAME, stage: stage, via: VIA || "browser" });
  }
  if (BRIDGE) BRIDGE.on("hello", function () { tellShell(true); });

  var going = "";
  function followGo(data) {
    var next = data && data.go;
    if (!next || !uid || data.tvId !== uid || next === code || going === next) return false;
    if (!/^[A-Z]{4}$/.test(next)) return false;
    going = next;
    var from = code;
    db.ref("rooms/" + next).once("value", function (snap) {
      var target = snap.val();
      going = "";
      if (from !== code) return;
      var ok = target && target.tvId === uid && !expired(target) && !(target.life && target.life.closed) && (target.game === GAME || ROOT_GAMES[target.game]);
      if (roomRef) roomRef.child("go").remove().catch(function () {});
      if (!ok) return;
      if (target.game !== GAME) { toRootTv(next); return; }
      saveRoom(next);
      watch(next);
    }, function () { going = ""; });
    return false;
  }

  function focusables() {
    var list = document.querySelectorAll(".tv-focus");
    var out = [];
    for (var i = 0; i < list.length; i++) if ((list[i].offsetWidth || list[i].offsetHeight) && !list[i].disabled) out.push(list[i]);
    return out;
  }
  document.addEventListener("keydown", function (event) {
    var kc = event.keyCode;
    var key = event.key || "";
    var isBack = kc === 461 || kc === 10009 || kc === 27 || key === "Escape" || key === "GoBack" || key === "BrowserBack" || kc === 8;
    if (isBack && !event.defaultPrevented) {
      if (SETTINGS_OPEN) {
        event.preventDefault();
        SETTINGS_OPEN = false;
        paintRules();
        return;
      }
      var lifeOpen = document.getElementById("gn-life") && !document.getElementById("gn-life").hidden;
      if (!lifeOpen && !(stageNow() === "play")) { event.preventDefault(); leave(); }
      return;
    }
    var back = key === "ArrowUp" || key === "ArrowLeft" || kc === 37 || kc === 38;
    var fwd = key === "ArrowDown" || key === "ArrowRight" || kc === 39 || kc === 40;
    if (!back && !fwd) return;
    var list = focusables();
    if (!list.length) return;
    var at = list.indexOf(document.activeElement);
    var next = at === -1 ? 0 : (at + (fwd ? 1 : -1) + list.length) % list.length;
    list[next].focus();
    event.preventDefault();
  });
  els["tv-change"].addEventListener("click", leave);
  if (els["tv-hub"]) els["tv-hub"].addEventListener("click", function () {
    location.replace("../../tv-picker.html");
  });
  els["tv-start"].addEventListener("click", askStart);
  els["tv-again"].addEventListener("click", askStart);
  function toggleBots() {
    var c = readCfg();
    c.bots = !c.bots;
    writeCfg(c);
  }
  if (els["tv-bots"]) els["tv-bots"].addEventListener("click", toggleBots);
  if (els["tv-bots-set"]) els["tv-bots-set"].addEventListener("click", toggleBots);
  if (els["tv-settings"]) els["tv-settings"].addEventListener("click", function () { SETTINGS_OPEN = true; paintRules(); });
  if (els["tv-settings-close"]) els["tv-settings-close"].addEventListener("click", function () { SETTINGS_OPEN = false; paintRules(); });
  if (els["tv-unmask"]) els["tv-unmask"].addEventListener("click", function () { var c = readCfg(); c.unmask = !c.unmask; saveLocalOpts(c); paintRules(); });
  if (els["tv-steal"]) els["tv-steal"].addEventListener("click", function () { var c = readCfg(); c.steal = !c.steal; saveLocalOpts(c); paintRules(); });
  els["tv-vote"].addEventListener("click", function () { tickGame({ callVote: true }); });
  els["tv-speaker"].addEventListener("click", function () { tickGame({ nextSpeaker: true }); });
  els["tv-full"].addEventListener("click", function () {
    var root = document.documentElement, doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen(); else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    try { if (root.requestFullscreen) root.requestFullscreen(); else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen(); } catch (e) {}
  });
  window.addEventListener("resize", function () { qrFor = ""; if (room) render(); });
  document.addEventListener("pointerdown", function () { if (sfx()) sfx().unlock(); });
  setInterval(function () { if (room && !foreignTv) { tickGame(); sounds(); if (S && stageNow() === "play") renderTimer(); } }, 500);
  setInterval(function () { if (room && !foreignTv) render(false); }, 2000);

  function watchNet() {
    var note = document.createElement("p");
    note.className = "tv-net is-hidden";
    note.id = "tv-net";
    note.setAttribute("role", "status");
    note.appendChild(document.createTextNode("Reconnecting…"));
    document.body.appendChild(note);
    var ever = false, timer = 0;
    db.ref(".info/connected").on("value", function (snap) {
      var on = snap.val() === true;
      clearTimeout(timer);
      if (on) { ever = true; note.className = "tv-net is-hidden"; return; }
      if (!ever) return;
      timer = setTimeout(function () { note.className = "tv-net"; }, 1500);
    });
  }

  function boot() {
    if (!window.firebase || !E) { message("Couldn't load. Check the TV's internet, then reload."); return; }
    var app = firebase.initializeApp(CONFIG);
    var auth = firebase.auth(app);
    db = firebase.database(app);
    if (EMU) {
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      db.useEmulator("127.0.0.1", 9000);
    }
    db.ref(".info/serverTimeOffset").on("value", function (snap) { var v = snap.val(); offset = typeof v === "number" ? v : 0; });
    watchNet();
    if (window.GnSound) { window.GnSound.music(true); window.GnSound.paint(); }
    var first = normalizeCode(param("room") || param("code"));
    message(first.length === 4 ? "Connecting…" : "Opening a room…");
    var started = false;
    auth.onAuthStateChanged(function (user) {
      if (!user || started) return;
      started = true;
      uid = user.uid;
      if (first.length === 4) watch(first);
      else openRoom();
    });
    auth.signInAnonymously().catch(function () { if (!started) message("Couldn't connect. Check the TV's internet, then reload."); });
  }
  boot();
})();
