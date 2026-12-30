/* Take 5 TV view. ES5 for Samsung Tizen (Chromium 56+): var/function only,
   no grid, flex gap or clamp() in the CSS. Trivia's tv.js hands the room to
   Take5TV.render when the room's game is take5tv. The placement animation
   is worked out from the clock (nextAt), so a TV that reloads mid-turn
   lands on the same step as everyone else. */
(function (root) {
  "use strict";

  var R = root.TAKE5_RULES;
  var GAME = "take5tv";
  var RING = 2 * Math.PI * 52;
  /* Keep these in step with companions/take5tv/app.js. */
  var REVEAL_MS = 1600;
  var STEP_MS = 900;
  var HOLD_MS = 2200;
  var lastCtx = null;

  function $(id) { return document.getElementById(id); }
  function t5(room) { return (room && room[GAME]) || {}; }

  function numList(obj) {
    var out = [];
    if (!obj) return out;
    for (var k in obj) if (obj.hasOwnProperty(k) && typeof obj[k] === "number") out.push(obj[k]);
    return out;
  }
  function rowsOf(obj) {
    var out = [];
    for (var r = 0; r < R.ROWS; r++) out.push(obj && obj[r] ? numList(obj[r]) : []);
    return out;
  }
  function playsOf(obj) {
    var out = [];
    if (!obj) return out;
    for (var i = 0; i < 10; i++) {
      var p = obj[i];
      if (p && typeof p.c === "number" && typeof p.r === "number") out.push(p);
    }
    return out;
  }

  function seatRows(ctx) {
    var seats = t5(ctx.room).seats || {};
    var rows = ctx.playerRows(ctx.room.players);
    var out = [];
    for (var i = 0; i < rows.length; i++) if (seats[rows[i].pid] === true) out.push(rows[i]);
    out.sort(function (a, b) { return a.joined - b.joined; });
    return out;
  }

  function nameOf(ctx, pid) {
    var row = ctx.room.players && ctx.room.players[pid];
    return row && row.name ? String(row.name).slice(0, 16) : "Player";
  }

  function bullIcons(card) {
    var out = "";
    var n = R.bulls(card);
    for (var i = 0; i < n; i++) out += '<i class="t5-bull"></i>';
    return out;
  }

  function cardHtml(card, cls) {
    return '<span class="t5c b' + R.bulls(card) + (cls ? " " + cls : "") + '"><span class="t5c-heads">' +
      bullIcons(card) + '</span><span class="t5c-num">' + card + "</span></span>";
  }

  /* ---------- lobby / picker ---------- */

  function countPlayers(room) {
    var n = 0, id, row;
    for (id in (room.players || {})) {
      if (!room.players.hasOwnProperty(id)) continue;
      row = room.players[id];
      if (window.GnHost && window.GnHost.isGone(row, Date.now())) continue;
      n++;
    }
    return n;
  }

  function hostHere(room) {
    var row = room.hostId && room.players && room.players[room.hostId];
    if (!row) return false;
    if (window.GnHost && window.GnHost.isGone(row, Date.now())) return false;
    return true;
  }

  function canStart(room) {
    return hostHere(room) && countPlayers(room) >= 2;
  }

  function paintStart(ctx, btn, note) {
    var room = ctx.room;
    var s = t5(room);
    var n = countPlayers(room);
    var hostIn = hostHere(room);
    var pending = hostIn && ctx.startAsked && s.start && s.start >= ctx.startAsked - 5000 && ctx.serverNow() - s.start < 10000;
    var text = "";
    if (!n) text = "Waiting for players to join";
    else if (!hostIn) text = "Waiting for a host";
    else if (n < 2) text = "Need at least 2 players";
    else if (n > 10) text = "The first 10 players get seats";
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
    var s = t5(room);
    ctx.screen("tv-lobby");
    ctx.show($("tv-t5"), false);
    ctx.setText(ctx.els["tv-code-big"], ctx.code);
    var url = ctx.joinUrl(ctx.code);
    ctx.setText(ctx.els["tv-link"], url.replace(/^https?:\/\//, ""));
    ctx.drawQr(url);
    var rows = ctx.playerRows(room.players).filter(function (row) {
      var seat = room.players && room.players[row.pid];
      if (window.GnPlayers && seat && !window.GnPlayers.listed(seat, ctx.serverNow ? ctx.serverNow() : Date.now())) return false;
      return !row.off;
    }).sort(function (a, b) { return a.joined - b.joined; });
    ctx.setText(ctx.els["tv-count"], rows.length ? rows.length + (rows.length === 1 ? " player in" : " players in") : "Waiting for players");
    var chips = ctx.els["tv-chips"];
    if (chips) {
      var html = rows.map(function (row) {
        var host = row.pid === room.hostId;
        return '<li class="tv-chip' + (host ? " is-host" : "") + '">' + ctx.avatarHtml(row, "tv-av-chip") + ctx.esc(row.name) +
          (host ? ' <span class="tv-host-tag">host</span>' : "") + "</li>";
      }).join("");
      if (chips.getAttribute("data-t5") !== html) { chips.innerHTML = html; chips.setAttribute("data-t5", html); }
      ctx.show(chips, true);
    }
    ctx.show($("tv-teams"), false);
    ctx.show(ctx.els["tv-cvote"], false);
    var lobbyEl = ctx.els["tv-lobby"];
    if (lobbyEl && lobbyEl.className !== "tv-panel tv-lobby is-t5") lobbyEl.className = "tv-panel tv-lobby is-t5";
    var target = typeof s.target === "number" ? s.target : 66;
    var secs = typeof s.secs === "number" ? s.secs : 30;
    ctx.setText(ctx.els["tv-pack"], "Up next: Take 5  ·  play to " + target + " bulls  ·  " + secs + "-second turns");
    paintStart(ctx, ctx.els["tv-start"], ctx.els["tv-start-note"]);
  }

  /* ---------- game screen ---------- */

  function showT5(ctx) {
    var screens = ["tv-entry", "tv-msg", "tv-lobby", "tv-game", "tv-round", "tv-over", "tv-bb", "tv-t5"];
    for (var i = 0; i < screens.length; i++) ctx.show($(screens[i]), screens[i] === "tv-t5");
    ctx.show(ctx.els["tv-change"], true);
  }

  function rowsHtml(rows, mark) {
    var out = "";
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var cls = "t5-row";
      if (mark && mark.taking === r) cls += " is-taking";
      if (mark && mark.choosing) cls += " is-choosing";
      if (row.length >= R.MAX_IN_ROW) cls += " is-full";
      var cards = "";
      for (var i = 0; i < R.MAX_IN_ROW + 1; i++) {
        if (i < row.length) {
          cards += cardHtml(row[i], mark && mark.newRow === r && i === row.length - 1 ? "is-new" : "");
        } else {
          cards += '<span class="t5c is-slot' + (i === R.MAX_IN_ROW ? " is-six" : "") + '">' + (i === R.MAX_IN_ROW ? "6th takes" : "") + "</span>";
        }
      }
      out += '<li class="' + cls + '"><span class="t5-row-n">' + (r + 1) + '</span><span class="t5-row-cards">' + cards +
        '</span><span class="t5-row-b">' + R.rowBulls(row) + '<i class="t5-bull"></i></span></li>';
    }
    return out;
  }

  function paintHtml(el, html) {
    if (el && el.getAttribute("data-html") !== html) {
      el.innerHTML = html;
      el.setAttribute("data-html", html);
    }
  }

  function timerLeft(ctx, timer) {
    if (!timer || typeof timer.endsAt !== "number") return 0;
    return Math.max(0, timer.endsAt - ctx.serverNow());
  }

  function paintClock(ctx) {
    var s = t5(ctx.room);
    var el = $("t5-clock");
    if (!el) return;
    var on = (s.stage === "pick" || s.stage === "row") && !!s.timer;
    ctx.show(el, on);
    if (!on) return;
    var left = timerLeft(ctx, s.timer);
    ctx.setText($("t5-clock-num"), left <= 0 ? "0" : String(Math.ceil(left / 1000)));
    var len = s.timer.len || 1;
    var frac = Math.max(0, Math.min(1, left / len));
    var ring = $("t5-ring-fg");
    if (ring) {
      ring.setAttribute("stroke-dasharray", RING.toFixed(1));
      ring.setAttribute("stroke-dashoffset", (RING * (1 - frac)).toFixed(1));
    }
    el.className = "tv-clock" + (left <= 5000 ? " is-urgent" : "");
  }

  /* Placement steps: a row take shows first, then the card lands. */
  function buildSteps(plays) {
    var steps = [];
    for (var i = 0; i < plays.length; i++) {
      if (plays[i].take) steps.push({ i: i, mode: "take" });
      steps.push({ i: i, mode: "put" });
    }
    return steps;
  }

  function placeState(ctx, s) {
    var plays = playsOf(s.plays);
    var steps = buildSteps(plays);
    var total = REVEAL_MS + steps.length * STEP_MS + HOLD_MS;
    var start = (typeof s.nextAt === "number" ? s.nextAt : ctx.serverNow()) - total;
    var elapsed = ctx.serverNow() - start;
    var idx = elapsed < REVEAL_MS ? -1 : Math.floor((elapsed - REVEAL_MS) / STEP_MS);
    if (idx >= steps.length) idx = steps.length;
    return { plays: plays, steps: steps, idx: idx };
  }

  /* Bulls on the board lag the database until the animation reaches them. */
  function shownBulls(ctx, s, pid) {
    var b = (s.bulls || {})[pid] || 0;
    if (s.stage !== "place") return b;
    var st = placeState(ctx, s);
    for (var k = 0; k < st.steps.length; k++) {
      var step = st.steps[k];
      var pl = st.plays[step.i];
      if (step.mode === "take" && pl.p === pid && k > st.idx) b -= pl.b || 0;
    }
    return b;
  }

  function paintScores(ctx, s) {
    var rows = seatRows(ctx);
    var list = rows.map(function (row) { return { row: row, b: shownBulls(ctx, s, row.pid) }; });
    list.sort(function (a, b) { return (a.b - b.b) || (a.row.joined - b.row.joined); });
    var low = list.length ? list[0].b : 0;
    var high = 0;
    for (var i = 0; i < list.length; i++) if (list[i].b > high) high = list[i].b;
    var target = typeof s.target === "number" ? s.target : 66;
    var html = list.map(function (item) {
      var got = (s.got || {})[item.row.pid] || 0;
      var lead = item.b === low && high > low;
      var pct = Math.min(100, Math.round((item.b / target) * 100));
      return '<li class="tv-score t5-score' + (lead ? " is-lead" : "") + '">' + ctx.avatarHtml(item.row) +
        '<span class="tv-who">' + ctx.esc(item.row.name) + '<span class="t5-meter"><span style="width:' + pct + '%"></span></span></span>' +
        (s.stage === "scored" && got ? '<span class="t5-got">+' + got + "</span>" : "") +
        '<span class="tv-pts">' + item.b + "</span></li>";
    }).join("");
    paintHtml($("t5-score"), html);
    ctx.setText($("t5-target"), "First to " + target + " ends it. Lowest wins.");
  }

  function laneItems(ctx, s) {
    var shown = s.shown || {};
    var players = (ctx.room && ctx.room.players) || {};
    var items = [];
    for (var pid in shown) if (shown.hasOwnProperty(pid) && typeof shown[pid] === "number" && players[pid]) items.push({ p: pid, c: shown[pid] });
    items.sort(function (a, b) { return a.c - b.c; });
    return items;
  }

  /* The revealed cards flip in once; later steps only change classes so
     the flip doesn't replay. */
  function paintLane(ctx, s, st) {
    var lane = $("t5-lane");
    var items = laneItems(ctx, s);
    var auto = s.auto || {};
    var html = items.map(function (it, i) {
      return '<li class="t5-lane-card" style="-webkit-animation-delay:' + (i * 0.12) + "s;animation-delay:" + (i * 0.12) + 's">' +
        cardHtml(it.c) + '<span class="t5-lane-name">' + ctx.esc(nameOf(ctx, it.p)) + (auto[it.p] ? " (auto)" : "") + "</span></li>";
    }).join("");
    paintHtml(lane, html);
    var applied = 0;
    var cur = -1;
    if (st) {
      for (var k = 0; k <= st.idx && k < st.steps.length; k++) if (st.steps[k].mode === "put") applied = st.steps[k].i + 1;
      cur = st.idx >= 0 && st.idx < st.steps.length ? st.steps[st.idx].i : -1;
    }
    var kids = lane.children;
    for (var j = 0; j < kids.length && j < items.length; j++) {
      var cls = "t5-lane-card";
      if (st && j < applied && j !== cur) cls += " is-used";
      if (j === cur || (s.stage === "row" && items[j].p === s.chooser)) cls += " is-live";
      if (kids[j].className !== cls) kids[j].className = cls;
    }
  }

  function lockedHtml(ctx, s) {
    var locked = s.locked || {};
    return seatRows(ctx).map(function (row) {
      var on = locked[row.pid] === true;
      var mark = row.off ? "Left" : (on ? "Locked" : "Picking");
      return '<li class="t5-lock' + (on ? " is-on" : "") + (row.off ? " is-left" : "") + '">' + ctx.avatarHtml(row, "tv-av-chip") + ctx.esc(row.name) +
        '<span class="t5-lock-mark">' + mark + "</span></li>";
    }).join("");
  }

  function paintGame(ctx) {
    var s = t5(ctx.room);
    var stage = s.stage;
    showT5(ctx);
    ctx.setText($("t5-meta"), "Hand " + (s.hand || 1) + "  ·  Turn " + (s.turn || 1) + " of " + R.HAND);
    ctx.setText($("t5-join-small"), "Room " + ctx.code);
    var lane = $("t5-lane");
    var rowsEl = $("t5-rows");
    var line = "";
    var rows = rowsOf(s.rows);
    ctx.show($("t5-sum"), false);
    ctx.show(rowsEl, true);
    ctx.show(lane, true);
    if (stage === "pick") {
      var waiting = 0;
      var seats = seatRows(ctx);
      for (var i = 0; i < seats.length; i++) if (!seats[i].off && !(s.locked || {})[seats[i].pid]) waiting++;
      line = waiting ? "Pick a card on your phone and lock it in." : "Everyone's locked in…";
      lane.className = "t5-lane is-locks";
      paintHtml(lane, lockedHtml(ctx, s));
      paintHtml(rowsEl, rowsHtml(rows, null));
    } else if (stage === "row") {
      var shown = s.shown || {};
      var card = shown[s.chooser];
      line = nameOf(ctx, s.chooser) + (card ? " played " + card + ", lower than every row." : " is picking a row.") + " " + nameOf(ctx, s.chooser) + " picks a row to take.";
      lane.className = "t5-lane is-choose";
      paintLane(ctx, s, null);
      paintHtml(rowsEl, rowsHtml(rows, { choosing: true }));
    } else if (stage === "place") {
      var st = placeState(ctx, s);
      var prev = rowsOf(s.prev);
      var mark = null;
      var view = prev;
      if (st.idx < 0) {
        line = "Cards are in. Lowest goes first.";
      } else if (st.idx >= st.steps.length) {
        view = rows;
        var took = [];
        for (var p = 0; p < st.plays.length; p++) if (st.plays[p].take) took.push(nameOf(ctx, st.plays[p].p) + " +" + st.plays[p].b);
        line = took.length ? "Bulls this turn: " + took.join(", ") : "No bulls this turn.";
      } else {
        var step = st.steps[st.idx];
        var pl = st.plays[step.i];
        if (step.mode === "take") {
          view = R.rowsAfter(prev, st.plays, step.i);
          mark = { taking: pl.r };
          line = nameOf(ctx, pl.p) + " takes row " + (pl.r + 1) + "  ·  +" + pl.b + (pl.b === 1 ? " bull" : " bulls");
        } else {
          view = R.rowsAfter(prev, st.plays, step.i + 1);
          mark = { newRow: pl.r };
          line = nameOf(ctx, pl.p) + " plays " + pl.c + (pl.take ? " and starts row " + (pl.r + 1) : "");
        }
      }
      lane.className = "t5-lane";
      paintLane(ctx, s, st);
      paintHtml(rowsEl, rowsHtml(view, mark));
    } else if (stage === "scored") {
      ctx.setText($("t5-meta"), "Hand " + (s.hand || 1) + " done");
      line = "Next hand starts in a moment.";
      lane.className = "t5-lane";
      paintHtml(lane, "");
      ctx.show(lane, false);
      ctx.show(rowsEl, false);
      var sum = $("t5-sum");
      var list = seatRows(ctx).map(function (row) { return { row: row, got: (s.got || {})[row.pid] || 0 }; });
      list.sort(function (a, b) { return (a.got - b.got) || (a.row.joined - b.row.joined); });
      paintHtml(sum, '<p class="tv-kicker">Bulls this hand</p><ol class="t5-sum-list">' + list.map(function (it) {
        return "<li>" + ctx.avatarHtml(it.row, "tv-av-chip") + '<span class="tv-who">' + ctx.esc(it.row.name) + '</span><span class="t5-sum-b">+' + it.got + "</span></li>";
      }).join("") + "</ol>");
      ctx.show(sum, true);
    }
    ctx.setText($("t5-line"), line);
    paintScores(ctx, s);
    paintClock(ctx);
  }

  function paintOver(ctx) {
    var s = t5(ctx.room);
    ctx.screen("tv-over");
    ctx.show($("tv-t5"), false);
    var overEl = ctx.els["tv-over"];
    if (overEl && overEl.className !== "tv-panel tv-over is-t5") overEl.className = "tv-panel tv-over is-t5";
    var rows = seatRows(ctx);
    var bulls = s.bulls || {};
    rows.sort(function (a, b) { return ((bulls[a.pid] || 0) - (bulls[b.pid] || 0)) || (a.joined - b.joined); });
    var low = rows.length ? (bulls[rows[0].pid] || 0) : 0;
    var winners = rows.filter(function (row) { return (bulls[row.pid] || 0) === low; }).map(function (row) { return row.name; });
    ctx.setText(ctx.els["tv-winner"], winners.length ? winners.join(" & ") + (winners.length === 1 ? " wins!" : " tie!") : "Thanks for playing");
    var scoreOf = function (row) { var b = bulls[row.pid] || 0; return b + (b === 1 ? " bull" : " bulls"); };
    if (ctx.els["tv-podium"] && ctx.podiumHtml) paintHtml(ctx.els["tv-podium"], ctx.podiumHtml(rows, scoreOf));
    var fin = ctx.els["tv-final"];
    if (fin) {
      paintHtml(fin, rows.slice(3).map(function (row, i) {
        return '<li class="t5-rest">' + (i + 4) + ". " + ctx.esc(row.name) + "<b>" + (bulls[row.pid] || 0) + "</b></li>";
      }).join(""));
      ctx.show(fin, rows.length > 3);
    }
    ctx.confetti(true);
    paintStart(ctx, ctx.els["tv-again"], null);
  }

  /* Called on every TV render: drop Take 5 layout classes when another game is up. */
  function paintShell(ctx) {
    if (!ctx || !ctx.room || ctx.room.game === GAME) return;
    var lobbyEl = ctx.els["tv-lobby"];
    var overEl = ctx.els["tv-over"];
    if (lobbyEl && lobbyEl.className.indexOf("is-t5") !== -1) lobbyEl.className = "tv-panel tv-lobby";
    if (overEl && overEl.className.indexOf("is-t5") !== -1) overEl.className = "tv-panel tv-over";
    var chips = ctx.els["tv-chips"];
    if (chips) chips.removeAttribute("data-t5");
  }

  function render(ctx) {
    if (!ctx || !ctx.room || ctx.room.game !== GAME) return false;
    lastCtx = ctx;
    var s = t5(ctx.room);
    var stage = s.stage || "lobby";
    ctx.setText(ctx.els["tv-room"], "Room " + ctx.code);
    if (stage !== "over" && ctx.confetti) ctx.confetti(false);
    if (stage === "over") { paintOver(ctx); return true; }
    if (stage === "pick" || stage === "row" || stage === "place" || stage === "scored") { paintGame(ctx); return true; }
    paintLobby(ctx);
    return true;
  }

  function tick() {
    if (!lastCtx || !lastCtx.room || lastCtx.room.game !== GAME) return;
    var s = t5(lastCtx.room);
    if (s.stage === "place") paintGame(lastCtx);
    else if (s.stage === "pick" || s.stage === "row") paintClock(lastCtx);
  }

  function bind(api) {
    var btn = $("tv-pick-t5");
    if (btn) btn.addEventListener("click", function () { if (api && api.setGame) api.setGame(GAME); });
  }

  root.Take5TV = {
    joinPath: "companions/take5tv/?room=",
    render: render,
    paintShell: paintShell,
    tick: tick,
    bind: bind,
    canStart: canStart
  };
})(this);
