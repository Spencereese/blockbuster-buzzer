/* Blockbuster TV view. ES5 for Samsung Tizen (Chromium 56+).
   Trivia's tv.js calls BlockbusterTV for the game picker and, when
   the room's game is blockbuster, for the rest of the screens. */
(function (root) {
  "use strict";

  var RING = 2 * Math.PI * 52;
  var METHODS = [
    { id: "word", label: "One Word" },
    { id: "quote", label: "Quote It" },
    { id: "act", label: "Act It" }
  ];
  var lastCtx = null;

  function $(id) { return document.getElementById(id); }

  function pack(room) {
    var P = (root.BB_PACK && root.BB_PACK.genreOf) ? root.BB_PACK : { genres: [], genreOf: function () { return null; } };
    return P;
  }

  function packsOn(bb) {
    var on = (bb && bb.packs) || { base: true };
    if (on.base !== false) on.base = true;
    return on;
  }

  function playMode(bb) {
    var m = bb && bb.mode;
    return m === "returns" || m === "mega" ? m : "base";
  }

  function packLabel(bb) {
    var P = pack();
    if (P.modeLabel) return P.modeLabel(playMode(bb));
    return "Base  ·  1 of each of 8 genres";
  }

  function teamOf(room, pid) {
    var row = room.players && room.players[pid];
    return row && row.team === "blue" ? "blue" : row && row.team === "gold" ? "gold" : "";
  }

  function teamRows(ctx, team) {
    var rows = ctx.playerRows(ctx.room.players);
    var out = [];
    var i;
    for (i = 0; i < rows.length; i++) if (teamOf(ctx.room, rows[i].pid) === team) out.push(rows[i]);
    return out;
  }

  function countTeam(room, team) {
    var n = 0, id, row;
    for (id in (room.players || {})) {
      if (!room.players.hasOwnProperty(id)) continue;
      row = room.players[id] || {};
      if (row.team === team) n++;
    }
    return n;
  }

  function canStart(room) {
    var hostIn = !!(room.hostId && room.players && room.players[room.hostId]);
    return hostIn && countTeam(room, "gold") >= 2 && countTeam(room, "blue") >= 2;
  }

  function paintPicker(room, els, setText) {
    var game = (room && room.game) || "trivia";
    var triviaBtn = $("tv-pick-trivia");
    var bbBtn = $("tv-pick-bb");
    var games = $("tv-games");
    var brand = $("tv-brand-game");
    var lobby = !room || game === "trivia" ? !(room && room.trivia && room.trivia.stage && room.trivia.stage !== "lobby")
      : !(room.blockbuster && room.blockbuster.stage && room.blockbuster.stage !== "lobby");
    if (games) games.style.display = lobby ? "" : "none";
    if (triviaBtn) triviaBtn.className = "tv-btn tv-focus tv-game-pick" + (game !== "blockbuster" ? " is-on" : "");
    if (bbBtn) bbBtn.className = "tv-btn tv-focus tv-game-pick" + (game === "blockbuster" ? " is-on" : "");
    if (brand && setText) setText(brand, game === "blockbuster" ? "Blockbuster" : "TV Trivia");
    try { document.title = game === "blockbuster" ? "Blockbuster · Game Night" : "TV Trivia · Game Night"; } catch (e) {}
  }

  function paintTeams(ctx) {
    var box = $("tv-teams");
    var chips = ctx.els["tv-chips"];
    if (!box) return;
    if (ctx.room.game !== "blockbuster") {
      ctx.show(box, false);
      if (chips) ctx.show(chips, true);
      return;
    }
    var gold = teamRows(ctx, "gold");
    var blue = teamRows(ctx, "blue");
    function list(rows) {
      if (!rows.length) return "<li>Waiting</li>";
      return rows.map(function (row) {
        var host = row.pid === ctx.room.hostId;
        return "<li>" + ctx.esc(row.name) + (host ? " (host)" : "") + "</li>";
      }).join("");
    }
    box.innerHTML =
      '<div class="bb-team is-gold"><p class="bb-team-name">Gold</p><ul class="bb-team-list">' + list(gold) + "</ul></div>" +
      '<div class="bb-team is-blue"><p class="bb-team-name">Blue</p><ul class="bb-team-list">' + list(blue) + "</ul></div>";
    ctx.show(box, true);
    if (chips) ctx.show(chips, false);
  }

  function collection(bb, team) {
    return (bb.collection && bb.collection[team]) || {};
  }

  function genreCount(bb, team, gid) {
    var row = collection(bb, team)[gid] || {};
    var n = 0, k;
    for (k in row) if (row.hasOwnProperty(k) && row[k]) n++;
    return n;
  }

  function playGenres(bb) {
    var P = pack();
    if (P.genresFor) return P.genresFor(playMode(bb));
    return P.genres || [];
  }

  function ticketsNeeded(bb) {
    var P = pack();
    if (P.ticketsNeeded) return P.ticketsNeeded(playMode(bb));
    return 1;
  }

  function hasWon(bb, team) {
    var genres = playGenres(bb);
    var need = ticketsNeeded(bb);
    var i;
    if (!genres.length) return false;
    for (i = 0; i < genres.length; i++) if (genreCount(bb, team, genres[i].id) < need) return false;
    return true;
  }

  function paintRacks(ctx, bb) {
    var box = $("bb-racks");
    if (!box) return;
    var genres = playGenres(bb);
    var need = ticketsNeeded(bb);
    var mode = playMode(bb);
    var compact = genres.length > 8;
    box.className = "bb-racks" + (compact ? " is-mega" : "") + (mode === "returns" ? " is-returns" : "");
    function rack(team, label) {
      var items = genres.map(function (g) {
        var n = genreCount(bb, team, g.id);
        var on = n >= need;
        var partial = n > 0 && !on;
        var style = on ? "background:" + g.color + ";color:" + g.ink : "";
        var name = compact && g.short ? g.short : g.name;
        var count = need > 1 ? " " + Math.min(n, need) + "/" + need : "";
        return '<li class="' + (on ? "is-on" : partial ? "is-partial" : "") + '" style="' + style + '">' + ctx.esc(name + count) + "</li>";
      }).join("");
      return '<div class="bb-rack is-' + team + '"><p class="bb-rack-name">' + label + "</p><ul class=\"bb-tix\">" + items + "</ul></div>";
    }
    box.innerHTML = rack("gold", "Gold") + rack("blue", "Blue");
  }

  function paintLot(ctx, bb) {
    var box = $("bb-lot");
    if (!box) return;
    var stalls = bb.stalls || {};
    var current = bb.current || {};
    function row(team, label) {
      var side = stalls[team] || {};
      var html = METHODS.map(function (m) {
        var stall = side[m.id] || {};
        var live = current.team === team && current.method === m.id;
        var got = !!stall.got;
        var title = stall.got && stall.title ? ctx.esc(stall.title) : "Facedown";
        var genre = "";
        if (stall.got && stall.genre) {
          var g = pack().genreOf(stall.genre);
          genre = '<span class="bb-genre">' + ctx.esc(g ? g.name : stall.genre) + "</span>";
        }
        return '<div class="bb-stall' + (live ? " is-live" : "") + (got ? " is-got" : "") + '"><span class="bb-method">' +
          ctx.esc(m.label) + '</span><span class="bb-title">' + title + "</span>" + genre + "</div>";
      }).join("");
      return '<div class="bb-row is-' + team + '"><p class="bb-row-label">' + label + '</p><div class="bb-stalls">' + html + "</div></div>";
    }
    box.innerHTML = row("gold", "Gold") + row("blue", "Blue");
    if (bb.steal) box.innerHTML += '<p class="bb-steal" id="bb-steal">Steal</p>';
    ctx.show(box, true);
  }

  function timerParts(ctx, timer) {
    var now = ctx.serverNow();
    if (!timer) return { left: 0, running: false };
    if (timer.status === "run" && typeof timer.endsAt === "number") {
      return { left: Math.max(0, timer.endsAt - now), running: true };
    }
    return { left: typeof timer.remainMs === "number" ? timer.remainMs : 0, running: false };
  }

  function paintClock(ctx) {
    var bb = (ctx.room && ctx.room.blockbuster) || {};
    var el = $("bb-clock");
    var num = $("bb-clock-num");
    var ring = $("bb-ring-fg");
    if (!el) return;
    var stage = bb.stage || "lobby";
    var showClock = stage === "h2h" || stage === "movie";
    ctx.show(el, showClock);
    if (!showClock) return;
    var parts = timerParts(ctx, bb.timer);
    var text = parts.left <= 0 ? "Time" : String(Math.ceil(parts.left / 1000));
    ctx.setText(num, text);
    var len = (bb.timer && bb.timer.len) || parts.left || 1;
    var frac = Math.max(0, Math.min(1, parts.left / len));
    if (ring) {
      ring.setAttribute("stroke-dasharray", RING.toFixed(1));
      ring.setAttribute("stroke-dashoffset", (RING * (1 - frac)).toFixed(1));
    }
    el.className = "tv-clock" + (parts.left <= 5000 ? " is-urgent" : "") + (parts.running ? "" : " is-paused");
    if (ctx.show) ctx.show($("bb-paused"), !!bb.paused);
  }

  function paintStartBb(ctx, btn, note) {
    var room = ctx.room;
    var bb = room.blockbuster || {};
    var players = ctx.playerRows(room.players);
    var hostIn = !!(room.hostId && room.players && room.players[room.hostId]);
    var pending = ctx.startAsked && bb.start && bb.start >= ctx.startAsked - 5000;
    var text = "";
    if (!players.length) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (countTeam(room, "gold") < 2 || countTeam(room, "blue") < 2) text = "Need at least two players on each team";
    else if (pending) text = "Starting on the host's phone…";
    if (btn) btn.disabled = !canStart(room) || !!pending;
    if (note) ctx.setText(note, text);
    if (btn && btn.disabled && document.activeElement === btn) {
      try { btn.blur(); } catch (e) {}
    }
    var active = document.activeElement;
    if (btn && !btn.disabled && (!active || active === document.body)) {
      try { btn.focus(); } catch (e2) {}
    }
  }

  function paintLobby(ctx) {
    var room = ctx.room;
    var bb = room.blockbuster || {};
    ctx.screen("tv-lobby");
    ctx.show($("tv-bb"), false);
    ctx.setText(ctx.els["tv-code-big"], ctx.code);
    var url = ctx.joinUrl(ctx.code);
    ctx.setText(ctx.els["tv-link"], url.replace(/^https?:\/\//, ""));
    ctx.drawQr(url);
    var n = ctx.playerRows(room.players).length;
    ctx.setText(ctx.els["tv-count"], n ? n + (n === 1 ? " player in" : " players in") : "Waiting for players");
    ctx.setText(ctx.els["tv-pack"], "Up next: Blockbuster  ·  " + packLabel(bb));
    paintTeams(ctx);
    paintStartBb(ctx, ctx.els["tv-start"], ctx.els["tv-start-note"]);
  }

  function showBb(ctx) {
    var screens = ["tv-entry", "tv-msg", "tv-lobby", "tv-game", "tv-round", "tv-over", "tv-bb"];
    var i;
    for (i = 0; i < screens.length; i++) ctx.show($(screens[i]), screens[i] === "tv-bb");
    ctx.show(ctx.els["tv-change"], true);
  }

  function nameOf(ctx, pid) {
    var row = ctx.room.players && ctx.room.players[pid];
    return row && row.name ? ctx.esc(row.name) : "Someone";
  }

  function paintH2h(ctx, bb) {
    showBb(ctx);
    ctx.setText($("bb-meta"), "Head-to-Head  ·  Round " + (bb.round || 1));
    var band = $("bb-catband");
    ctx.show(band, true);
    ctx.setText(band, "Category");
    ctx.setText($("bb-question"), bb.cat || "Get ready…");
    ctx.show($("bb-lot"), false);
    var face = bb.face || {};
    var gold = nameOf(ctx, face.gold);
    var blue = nameOf(ctx, face.blue);
    var line = gold + " vs " + blue;
    if (bb.challenge) line = "Challenge! The host will decide.";
    else if (bb.turn === "gold") line = gold + " has 15 seconds";
    else if (bb.turn === "blue") line = blue + " has 15 seconds";
    else line = "First to buzz starts the clock";
    ctx.setText($("bb-join-small"), line);
    paintRacks(ctx, bb);
    paintClock(ctx);
  }

  function paintDeal(ctx, bb) {
    showBb(ctx);
    ctx.setText($("bb-meta"), "Dealing  ·  Round " + (bb.round || 1));
    ctx.show($("bb-catband"), false);
    var winner = bb.winner === "blue" ? "Blue" : "Gold";
    ctx.setText($("bb-question"), winner + " won the buzz. The winner keeps 2 of 4, the loser keeps 1 of 2.");
    ctx.show($("bb-lot"), false);
    ctx.setText($("bb-join-small"), "Clue-givers are picking on their phones.");
    paintRacks(ctx, bb);
    ctx.show($("bb-clock"), false);
  }

  function paintPlace(ctx, bb) {
    showBb(ctx);
    ctx.setText($("bb-meta"), "Set the board  ·  Round " + (bb.round || 1));
    ctx.show($("bb-catband"), false);
    ctx.setText($("bb-question"), "One Word, Quote It, Act It.");
    paintLot(ctx, bb);
    ctx.setText($("bb-join-small"), "Clue-givers are placing their movies.");
    paintRacks(ctx, bb);
    ctx.show($("bb-clock"), false);
  }

  function paintMovie(ctx, bb) {
    showBb(ctx);
    var who = bb.active === "blue" ? "Blue" : "Gold";
    ctx.setText($("bb-meta"), (bb.steal ? "Steal  ·  " : "") + who + "  ·  30 seconds");
    ctx.show($("bb-catband"), false);
    var cur = bb.current || {};
    var method = "";
    var i;
    for (i = 0; i < METHODS.length; i++) if (METHODS[i].id === cur.method) method = METHODS[i].label;
    ctx.setText($("bb-question"), method ? method : "Guess out loud");
    paintLot(ctx, bb);
    paintRacks(ctx, bb);
    paintClock(ctx);
    ctx.setText($("bb-join-small"), "Join with code " + ctx.code);
  }

  function paintTrade(ctx, bb) {
    showBb(ctx);
    ctx.setText($("bb-meta"), "Trade");
    ctx.show($("bb-catband"), false);
    ctx.setText($("bb-question"), "A team with three of one genre can trade them for one of the other team's movies.");
    paintLot(ctx, bb);
    paintRacks(ctx, bb);
    ctx.show($("bb-clock"), false);
    ctx.setText($("bb-join-small"), "Or skip on the host phone to keep playing.");
  }

  function paintOver(ctx, bb) {
    var champ = hasWon(bb, "gold") ? "Gold" : hasWon(bb, "blue") ? "Blue" : "";
    ctx.screen("tv-over");
    ctx.show($("tv-bb"), false);
    ctx.setText(ctx.els["tv-winner"], champ ? champ + " wins!" : "Thanks for playing");
    var gold = teamRows(ctx, "gold");
    var blue = teamRows(ctx, "blue");
    var podium = [];
    if (champ === "Gold") podium = gold.concat(blue);
    else if (champ === "Blue") podium = blue.concat(gold);
    else podium = gold.concat(blue);
    if (ctx.els["tv-podium"]) {
      ctx.els["tv-podium"].innerHTML = podium.slice(0, 3).map(function (row, i) {
        return '<li class="tv-score' + (i === 0 ? " is-lead" : "") + '"><span class="tv-rank">' + (i + 1) + "</span>" +
          ctx.avatarHtml(row, "tv-av-chip") + '<span class="tv-who">' + ctx.esc(row.name) + "</span></li>";
      }).join("");
    }
    if (ctx.els["tv-final"]) {
      ctx.els["tv-final"].innerHTML = "";
      ctx.show(ctx.els["tv-final"], false);
    }
    ctx.confetti(true);
    paintStartBb(ctx, ctx.els["tv-again"], null);
  }

  function paintShell(ctx) {
    paintPicker(ctx.room, ctx.els, ctx.setText);
  }

  function render(ctx) {
    if (!ctx || !ctx.room || ctx.room.game !== "blockbuster") return false;
    lastCtx = ctx;
    var bb = ctx.room.blockbuster || {};
    var stage = bb.stage || "lobby";
    ctx.setText(ctx.els["tv-room"], "Room " + ctx.code);
    paintShell(ctx);
    if (stage !== "over" && ctx.confetti) ctx.confetti(false);
    if (stage === "lobby" || !stage) { paintLobby(ctx); return true; }
    if (stage === "over") { paintOver(ctx, bb); return true; }
    if (stage === "h2h") { paintH2h(ctx, bb); return true; }
    if (stage === "deal") { paintDeal(ctx, bb); return true; }
    if (stage === "place") { paintPlace(ctx, bb); return true; }
    if (stage === "movie") { paintMovie(ctx, bb); return true; }
    if (stage === "trade") { paintTrade(ctx, bb); return true; }
    paintLobby(ctx);
    return true;
  }

  function tick() {
    if (lastCtx && lastCtx.room && lastCtx.room.game === "blockbuster") paintClock(lastCtx);
  }

  function bind(api) {
    var trivia = $("tv-pick-trivia");
    var bb = $("tv-pick-bb");
    if (trivia) trivia.addEventListener("click", function () { if (api && api.setGame) api.setGame("trivia"); });
    if (bb) bb.addEventListener("click", function () { if (api && api.setGame) api.setGame("blockbuster"); });
  }

  root.BlockbusterTV = {
    joinPath: "companions/blockbuster/?room=",
    render: render,
    tick: tick,
    bind: bind,
    paintShell: paintShell,
    paintStart: paintStartBb,
    canStart: canStart
  };
})(this);
