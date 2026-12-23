/* Secret Words, TV view. ES5 for Samsung Tizen (Chromium 56+).
   Trivia's tv.js hands the room to WordsTV when room.game is "words".
   The TV never sees the key; it only paints public words/grid and words/rev. */
(function (root) {
  "use strict";

  var RING = 2 * Math.PI * 52;
  var TEAM = { gold: "Gold", blue: "Blue" };
  var lastCtx = null;
  var seenRev = {};
  var seenRound = -1;
  var built = false;
  var askedAt = 0;
  var askedRound = 0;

  function $(id) { return document.getElementById(id); }
  function other(t) { return t === "blue" ? "gold" : "blue"; }
  function wd(room) { return (room && room.words) || {}; }

  function countTeam(room, team) {
    var n = 0, id;
    for (id in (room.players || {})) {
      if (room.players.hasOwnProperty(id) && room.players[id] && room.players[id].team === team) n++;
    }
    return n;
  }

  function countActive(room, team, now) {
    var n = 0, id, row;
    now = now || Date.now();
    for (id in (room.players || {})) {
      if (!room.players.hasOwnProperty(id)) continue;
      row = room.players[id];
      if (!row || row.team !== team) continue;
      if (window.GnHost && window.GnHost.isGone(row, now)) continue;
      n++;
    }
    return n;
  }
  function canStart(room) {
    var hostIn = !!(room.hostId && room.players && room.players[room.hostId]);
    return hostIn && countActive(room, "gold") >= 2 && countActive(room, "blue") >= 2;
  }

  /* Total words per team: the team that goes first has 9, the other 8. */
  function leftFor(w, team) {
    var total = w.first === team ? 9 : 8;
    var rev = w.rev || {}, k, found = 0;
    for (k in rev) if (rev.hasOwnProperty(k) && rev[k] === team) found++;
    return total - found;
  }

  function paintPicker(room, setText) {
    var game = room && room.game;
    var btn = $("tv-pick-words");
    if (btn) btn.className = "tv-btn tv-focus tv-game-pick" + (game === "words" ? " is-on" : "");
    if (game !== "words") {
      var sec = $("tv-words");
      if (sec && !sec.hidden) sec.hidden = true;
      if (room && game !== "blockbuster") {
        var teams = $("tv-teams"), chips = $("tv-chips");
        if (teams && !teams.hidden) { teams.hidden = true; if (chips) chips.hidden = false; }
      }
      return;
    }
    var t = $("tv-pick-trivia"), b = $("tv-pick-bb");
    if (t) t.className = "tv-btn tv-focus tv-game-pick";
    if (b) b.className = "tv-btn tv-focus tv-game-pick";
    var brand = $("tv-brand-game");
    if (brand && setText) setText(brand, "Secret Words");
    try { document.title = "Secret Words · Game Night"; } catch (e) {}
  }

  function paintShell(ctx) { paintPicker(ctx.room, ctx.setText); }

  function teamRows(ctx, team) {
    var rows = ctx.playerRows(ctx.room.players), out = [], i, row;
    for (i = 0; i < rows.length; i++) {
      row = ctx.room.players[rows[i].pid] || {};
      if (row.team === team) out.push(rows[i]);
    }
    return out;
  }

  function paintTeams(ctx) {
    var box = $("tv-teams");
    var chips = ctx.els["tv-chips"];
    if (!box) return;
    var w = wd(ctx.room);
    var givers = w.givers || {};
    function list(team) {
      var rows = teamRows(ctx, team);
      if (!rows.length) return "<li>Waiting</li>";
      return rows.map(function (row) {
        var tags = [];
        if (givers[team] === row.pid) tags.push("clues");
        if (row.pid === ctx.room.hostId) tags.push("host");
        return "<li>" + ctx.esc(row.name) + (tags.length ? " (" + tags.join(", ") + ")" : "") + "</li>";
      }).join("");
    }
    box.innerHTML =
      '<div class="bb-team is-gold"><p class="bb-team-name">Gold</p><ul class="bb-team-list">' + list("gold") + "</ul></div>" +
      '<div class="bb-team is-blue"><p class="bb-team-name">Blue</p><ul class="bb-team-list">' + list("blue") + "</ul></div>";
    ctx.show(box, true);
    if (chips) ctx.show(chips, false);
  }

  function winsText(w) {
    var wins = w.wins || {};
    return "Wins  Gold " + (wins.gold || 0) + "  ·  Blue " + (wins.blue || 0);
  }

  function paintStart(ctx, btn, note) {
    var room = ctx.room;
    var w = wd(room);
    var players = ctx.playerRows(room.players);
    var hostIn = !!(room.hostId && room.players && room.players[room.hostId]);
    /* "Starting…" only until the game this TV asked for begins. */
    if (ctx.startAsked !== askedAt) { askedAt = ctx.startAsked; askedRound = w.round || 0; }
    var pending = ctx.startAsked && w.start && w.start >= ctx.startAsked - 5000 && (w.round || 0) === askedRound &&
      ctx.serverNow() - ctx.startAsked < 15000;
    var text = "";
    if (!players.length) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (countActive(room, "gold", ctx.serverNow()) < 2 || countActive(room, "blue", ctx.serverNow()) < 2) text = "Need at least two players on each team";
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
    var w = wd(room);
    ctx.screen("tv-lobby");
    var lobbyEl = ctx.els["tv-lobby"];
    if (lobbyEl && lobbyEl.className !== "tv-panel tv-lobby has-teams") lobbyEl.className = "tv-panel tv-lobby has-teams";
    ctx.setText(ctx.els["tv-code-big"], ctx.code);
    var url = ctx.joinUrl(ctx.code);
    ctx.setText(ctx.els["tv-link"], "Scan to join");
    var games = $("tv-games");
    if (games) games.style.display = "none";
    ctx.drawQr(url);
    var n = ctx.playerRows(room.players).length;
    ctx.setText(ctx.els["tv-count"], n ? n + (n === 1 ? " player in" : " players in") : "Waiting for players");
    var timer = w.tlen ? w.tlen + "s turns" : "No timer";
    ctx.setText(ctx.els["tv-pack"], "Secret Words  ·  " + timer + "  ·  Pick a team");
    ctx.show(ctx.els["tv-cvote"], false);
    paintTeams(ctx);
    paintStart(ctx, ctx.els["tv-start"], ctx.els["tv-start-note"]);
  }

  function build() {
    var sec = $("tv-words");
    if (!sec || built) return;
    var rows = "", r, c, i;
    for (r = 0; r < 5; r++) {
      rows += "<tr>";
      for (c = 0; c < 5; c++) {
        i = r * 5 + c;
        rows += '<td><div class="wd-card" id="wd-c' + i + '"><span class="wd-word" id="wd-w' + i + '"></span><span class="wd-dots" id="wd-d' + i + '"></span></div></td>';
      }
      rows += "</tr>";
    }
    sec.innerHTML =
      '<table class="wd-bar"><tr>' +
        '<td class="wd-side"><p class="wd-left is-gold" id="wd-left-gold"></p></td>' +
        '<td class="wd-mid"><p class="wd-kicker" id="wd-kicker"></p><p class="wd-clue" id="wd-clue"></p></td>' +
        '<td class="wd-side wd-right"><p class="wd-left is-blue" id="wd-left-blue"></p></td>' +
        '<td class="wd-time"><div class="tv-clock" id="wd-clock" hidden>' +
          '<svg class="tv-ring" viewBox="0 0 120 120" aria-hidden="true"><circle class="tv-ring-bg" cx="60" cy="60" r="52"></circle><circle class="tv-ring-fg" id="wd-ring-fg" cx="60" cy="60" r="52"></circle></svg>' +
          '<span class="tv-clock-num" id="wd-clock-num"></span></div></td>' +
      "</tr></table>" +
      '<table class="wd-grid" id="wd-grid">' + rows + "</table>" +
      '<table class="wd-foot"><tr><td class="wd-last" id="wd-last"></td><td class="wd-wins" id="wd-wins"></td></tr></table>';
    built = true;
  }

  /* Shrink a word until it fits its card on one line. Anything still too
     wide at the smallest size (only very long custom words) wraps to two. */
  function fit(el) {
    var text = el.textContent || "";
    var size = text.length >= 9 ? 1.65 : text.length >= 8 ? 1.85 : 2.15;
    el.className = "wd-word";
    el.style.fontSize = size + "rem";
    var room = el.parentNode.clientWidth - 28;
    while (el.scrollWidth > room && size > 1.2) {
      size = Math.max(1.2, +(size - 0.08).toFixed(2));
      el.style.fontSize = size.toFixed(2) + "rem";
    }
    if (el.scrollWidth > room) el.className = "wd-word is-wrap";
  }

  function showWords(ctx) {
    var screens = ["tv-entry", "tv-msg", "tv-lobby", "tv-game", "tv-round", "tv-over", "tv-bb", "tv-words"];
    for (var i = 0; i < screens.length; i++) ctx.show($(screens[i]), screens[i] === "tv-words");
    ctx.show(ctx.els["tv-change"], true);
  }

  function suggCounts(ctx, w) {
    var out = {}, sugg = w.sugg || {}, pid, i;
    for (pid in sugg) {
      if (!sugg.hasOwnProperty(pid)) continue;
      var row = ctx.room.players && ctx.room.players[pid];
      if (!row || row.team !== w.turn) continue;
      i = sugg[pid];
      if (typeof i === "number") out[i] = (out[i] || 0) + 1;
    }
    return out;
  }

  var COLOR_NAME = { gold: "Gold's word", blue: "Blue's word", n: "Bystander", x: "The trap word" };

  function paintGame(ctx, w) {
    build();
    showWords(ctx);
    if (w.round !== seenRound) { seenRev = {}; seenRound = w.round; }
    var grid = w.grid || {}, rev = w.rev || {}, counts = suggCounts(ctx, w);
    var i, card, word, dots, cls, c, text;
    for (i = 0; i < 25; i++) {
      card = $("wd-c" + i); word = $("wd-w" + i); dots = $("wd-d" + i);
      if (!card) continue;
      c = rev[i] || "";
      cls = "wd-card" + (c ? " is-rev is-" + c : "");
      if (c && !seenRev[i]) { cls += " is-flip"; seenRev[i] = true; }
      else if (c && card.className.indexOf("is-flip") !== -1) cls += " is-flip";
      if (card.className !== cls) card.className = cls;
      text = String(grid[i] || "").toUpperCase();
      if (word.getAttribute("data-w") !== text) {
        word.textContent = text;
        word.setAttribute("data-w", text);
        fit(word);
      }
      var n = !c && w.stage === "guess" ? (counts[i] || 0) : 0;
      dots.textContent = n ? new Array(n + 1).join("\u25cf") : "";
      dots.className = "wd-dots is-" + (w.turn || "gold");
    }
    var turn = w.turn || "gold";
    ctx.setText($("wd-left-gold"), "Gold  " + leftFor(w, "gold") + " left");
    ctx.setText($("wd-left-blue"), "Blue  " + leftFor(w, "blue") + " left");
    $("wd-left-gold").className = "wd-left is-gold" + (turn === "gold" ? " is-turn" : "");
    $("wd-left-blue").className = "wd-left is-blue" + (turn === "blue" ? " is-turn" : "");
    var clue = w.clue && w.clue.team === turn ? w.clue : null;
    var kicker = $("wd-kicker"), clueEl = $("wd-clue");
    if (countActive(ctx.room, turn, ctx.serverNow()) < 2) {
      ctx.setText(kicker, TEAM[turn] + " needs another player");
      ctx.setText(clueEl, "Wait, or skip this turn");
      clueEl.className = "wd-clue is-wait";
    } else if (w.stage === "guess" && clue) {
      ctx.setText(kicker, TEAM[turn] + "'s clue  ·  " + (w.left || 0) + (w.left === 1 ? " guess left" : " guesses left"));
      ctx.setText(clueEl, String(clue.w).toUpperCase() + "  ·  " + clue.n);
      clueEl.className = "wd-clue is-" + turn;
    } else {
      ctx.setText(kicker, TEAM[turn] + "'s turn");
      ctx.setText(clueEl, "Clue-giver is thinking…");
      clueEl.className = "wd-clue is-wait";
    }
    var last = w.last, line = "";
    if (last) {
      if (last.c === "pass") line = TEAM[last.team] + " passed.";
      else if (last.c === "time") line = TEAM[last.team] + " ran out of time.";
      else line = String(last.w || "").toUpperCase() + ": " + COLOR_NAME[last.c] + (last.c !== last.team && last.c !== "x" ? ". Turn over." : ".");
    }
    ctx.setText($("wd-last"), line);
    ctx.setText($("wd-wins"), winsText(w) + "  ·  Room " + ctx.code);
    paintClock(ctx);
  }

  function paintClock(ctx) {
    var w = wd(ctx.room);
    var el = $("wd-clock"), num = $("wd-clock-num"), ring = $("wd-ring-fg");
    if (!el) return;
    var on = !!w.tlen && typeof w.tend === "number" && (w.stage === "clue" || w.stage === "guess");
    ctx.show(el, on);
    if (!on) return;
    var len = w.tlen * 1000;
    var left = Math.max(0, w.tend - ctx.serverNow());
    var shown = left <= 0 ? "0" : String(Math.ceil(left / 1000));
    ctx.setText(num, shown);
    var frac = Math.max(0, Math.min(1, left / len));
    if (ring) {
      ring.setAttribute("stroke-dasharray", RING.toFixed(1));
      ring.setAttribute("stroke-dashoffset", (RING * (1 - frac)).toFixed(1));
    }
    el.className = "tv-clock" + (left <= 10000 ? " is-urgent" : "") + (shown.length >= 3 ? " is-wide" : "");
  }

  function paintOver(ctx, w) {
    ctx.screen("tv-over");
    ctx.show($("tv-words"), false);
    var champ = w.winner === "blue" ? "blue" : "gold";
    var title = TEAM[champ] + " wins!";
    if (w.why === "assassin") title = TEAM[other(champ)] + " hit the trap word. " + title;
    ctx.setText(ctx.els["tv-winner"], title);
    ctx.els["tv-winner"].className = "tv-winner" + (title.length > 16 ? " is-long" : "");
    var podium = teamRows(ctx, champ).concat(teamRows(ctx, other(champ)));
    if (ctx.els["tv-podium"]) {
      ctx.els["tv-podium"].innerHTML = podium.slice(0, 3).map(function (row, i) {
        return '<li class="tv-score' + (i === 0 ? " is-lead" : "") + '"><span class="tv-rank">' + (i + 1) + "</span>" +
          ctx.avatarHtml(row, "tv-av-chip") + '<span class="tv-who">' + ctx.esc(row.name) + "</span></li>";
      }).join("");
    }
    if (ctx.els["tv-final"]) {
      ctx.els["tv-final"].innerHTML = '<li class="tv-score wd-tally"><span class="tv-who">' + ctx.esc(winsText(w)) + "</span></li>";
      ctx.show(ctx.els["tv-final"], true);
    }
    ctx.confetti(true);
    paintStart(ctx, ctx.els["tv-again"], null);
  }

  function render(ctx) {
    if (!ctx || !ctx.room || ctx.room.game !== "words") return false;
    lastCtx = ctx;
    var w = wd(ctx.room);
    var stage = w.stage || "lobby";
    ctx.setText(ctx.els["tv-room"], "Room " + ctx.code);
    paintShell(ctx);
    if (stage !== "over" && ctx.confetti) ctx.confetti(false);
    if (stage === "clue" || stage === "guess") paintGame(ctx, w);
    else if (stage === "over") paintOver(ctx, w);
    else { ctx.show($("tv-words"), false); paintLobby(ctx); }
    return true;
  }

  function tick() {
    if (!lastCtx || !lastCtx.room || lastCtx.room.game !== "words") return;
    paintClock(lastCtx);
    var stage = wd(lastCtx.room).stage || "lobby";
    if (stage === "lobby") paintStart(lastCtx, lastCtx.els["tv-start"], lastCtx.els["tv-start-note"]);
    if (stage === "over") paintStart(lastCtx, lastCtx.els["tv-again"], null);
  }

  /* Refit long words when the TV window changes size. */
  if (root.addEventListener) {
    root.addEventListener("resize", function () {
      var i, el;
      for (i = 0; i < 25; i++) {
        el = $("wd-w" + i);
        if (el && el.offsetWidth) fit(el);
      }
    });
  }

  /* Own 4 Hz tick: trivia's clock loop stops early outside a trivia question. */
  setInterval(tick, 250);

  function bind(api) {
    var btn = $("tv-pick-words");
    if (btn) btn.addEventListener("click", function () { if (api && api.setGame) api.setGame("words"); });
  }

  root.WordsTV = {
    joinPath: "companions/words/?room=",
    render: render,
    tick: tick,
    bind: bind,
    paintShell: paintShell,
    canStart: canStart
  };
})(this);
