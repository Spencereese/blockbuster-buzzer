/* Tonight's games and the monthly Game Night Cup.
   Local first: the TV (or whichever device ran the games) keeps the ledger
   in localStorage. Signed-in stats cannot hold this — users/$uid/stats
   rejects any extra field — so a signed-in player is not required.
   The TV also mirrors a short snapshot to rooms/{code}/night when that
   write is allowed, so the host phone can show standings and share a card.
   If the write is rejected, the TV recap and cup still work on this device. */
(function (root) {
  "use strict";
  var OPEN_KEY = "gn-night-open";
  var CUP_KEY = "gn-cup-v1";
  var LAST_KEY = "gn-night-last";
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function lsGet(k) {
    try { return root.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { root.localStorage.setItem(k, v); } catch (e) {}
  }
  function blankOpen() {
    return { id: Date.now(), offered: false, games: [], moments: {} };
  }
  function blankCup() {
    return { v: 1, seen: [], months: {} };
  }
  function loadOpen() {
    var raw;
    try { raw = JSON.parse(lsGet(OPEN_KEY) || "null"); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object") return blankOpen();
    if (!Array.isArray(raw.games)) raw.games = [];
    if (!raw.moments || typeof raw.moments !== "object") raw.moments = {};
    raw.offered = !!raw.offered;
    return raw;
  }
  function saveOpen(o) { lsSet(OPEN_KEY, JSON.stringify(o)); }
  function loadCup() {
    var raw;
    try { raw = JSON.parse(lsGet(CUP_KEY) || "null"); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object") return blankCup();
    if (!Array.isArray(raw.seen)) raw.seen = [];
    if (!raw.months || typeof raw.months !== "object") raw.months = {};
    return raw;
  }
  function saveCup(c) { lsSet(CUP_KEY, JSON.stringify(c)); }
  function loadLast() {
    try { return JSON.parse(lsGet(LAST_KEY) || "null"); } catch (e) { return null; }
  }
  function saveLast(r) { lsSet(LAST_KEY, JSON.stringify(r)); }

  function cleanName(v) {
    return String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  }
  function nameKey(name) {
    return cleanName(name).toLowerCase();
  }
  function monthKey(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1);
    if (m.length < 2) m = "0" + m;
    return d.getFullYear() + "-" + m;
  }
  function monthName(key) {
    var p = String(key || "").split("-");
    var n = parseInt(p[1], 10);
    return MONTHS[n - 1] || "";
  }
  function pointsFor(place) {
    if (place === 1) return 5;
    if (place === 2) return 3;
    if (place === 3) return 2;
    return 1;
  }
  function pointsHead() { return "Cup points per game"; }
  function pointsLine() { return "1st place: 5 points · 2nd: 3 · 3rd: 2 · Everyone else who played: 1"; }
  function wrapLines(ctx, text, maxW) {
    var words = String(text || "").split(" ");
    var lines = [];
    var line = "";
    var i, trial;
    for (i = 0; i < words.length; i++) {
      trial = line ? line + " " + words[i] : words[i];
      if (line && ctx.measureText(trial).width > maxW) {
        lines.push(line);
        line = words[i];
      } else line = trial;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }
  function rank(places) {
    var list = [], i, top, place;
    for (i = 0; i < (places || []).length; i++) {
      var name = cleanName(places[i].name);
      if (!name) continue;
      list.push({ name: name, score: Number(places[i].score) || 0 });
    }
    list.sort(function (a, b) { return (b.score - a.score) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    top = list.length ? list[0].score : 0;
    place = 1;
    for (i = 0; i < list.length; i++) {
      if (i > 0 && list[i].score !== list[i - 1].score) place = i + 1;
      if (!(top > 0)) {
        list[i].place = 4;
        list[i].pts = 1;
      } else {
        list[i].place = place;
        list[i].pts = pointsFor(place);
      }
    }
    return list;
  }
  function winnersOf(ranked) {
    var out = [], i;
    for (i = 0; i < ranked.length; i++) if (ranked[i].place === 1) out.push(ranked[i].name);
    return out;
  }
  function comma(n) {
    var s = String(Math.round(Number(n) || 0));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function momentLine(m) {
    if (!m) return "";
    if (m.kind === "buzz") return "Fastest buzz: " + m.name + ", " + seconds(m.ms) + ".";
    if (m.kind === "answer") return "Fastest answer: " + m.name + ", " + seconds(m.ms) + ".";
    if (m.kind === "bankrupt") {
      if (!(m.amt > 0)) return "Worst Bankrupt: " + m.name + " had nothing left.";
      return "Worst Bankrupt: " + m.name + " lost $" + comma(m.amt) + ".";
    }
    if (m.kind === "close") {
      if (!(m.dist > 0)) return "Closest guess: " + m.name + ", dead on.";
      return "Closest guess: " + m.name + ", off by " + comma(m.dist) + ".";
    }
    if (m.kind === "road") return "Most right: " + m.name + ", " + (m.n || 0) + ".";
    if (m.kind === "doodle") {
      var v = m.votes || 0;
      return "Best doodle: " + m.name + (v ? ", " + v + (v === 1 ? " vote." : " votes.") : ".");
    }
    if (m.kind === "punchline") return "Punchline winner: " + m.name + (m.n ? ", " + m.n + "." : ".");
    return m.line || "";
  }
  function joinNames(list) {
    if (!list || !list.length) return "";
    if (list.length === 1) return list[0];
    if (list.length === 2) return list[0] + " and " + list[1];
    return list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  }
  function seconds(ms) {
    var s = (Number(ms) || 0) / 1000;
    if (s < 10) return (Math.round(s * 10) / 10).toFixed(1) + " seconds";
    return Math.round(s) + " seconds";
  }

  function better(cur, next) {
    if (!cur) return true;
    if (cur.kind === "buzz" && next.kind === "answer") return false;
    if (cur.kind === "answer" && next.kind === "buzz") return true;
    if (next.kind === "buzz" || next.kind === "answer") return (Number(next.ms) || 0) < (Number(cur.ms) || 1e9);
    if (next.kind === "bankrupt") return (Number(next.amt) || 0) > (Number(cur.amt) || 0);
    if (next.kind === "close") return (Number(next.dist) || 0) < (Number(cur.dist) || 1e15);
    if (next.kind === "doodle") return (Number(next.votes) || 0) > (Number(cur.votes) || 0);
    if (next.kind === "punchline") return (Number(next.n) || 0) > (Number(cur.n) || 0);
    if (next.kind === "road") return (Number(next.n) || 0) > (Number(cur.n) || 0);
    return true;
  }

  function noteMoment(game, moment) {
    var open, name;
    if (!game || !moment) return;
    name = cleanName(moment.name);
    if (!name) return;
    moment = {
      kind: moment.kind || "",
      name: name,
      ms: Number(moment.ms) || 0,
      amt: Number(moment.amt) || 0,
      dist: Number(moment.dist) || 0,
      votes: Math.round(Number(moment.votes) || 0),
      n: Math.round(Number(moment.n) || 0)
    };
    open = loadOpen();
    if (!better(open.moments[game], moment)) return;
    open.moments[game] = moment;
    saveOpen(open);
  }

  function award(cup, ranked) {
    var mo = monthKey();
    var bag, i, row, k;
    if (!cup.months[mo]) cup.months[mo] = {};
    bag = cup.months[mo];
    for (i = 0; i < ranked.length; i++) {
      row = ranked[i];
      k = nameKey(row.name);
      if (!k) continue;
      if (!bag[k]) bag[k] = { name: row.name, pts: 0, wins: 0, games: 0 };
      bag[k].name = row.name;
      bag[k].pts += row.pts;
      bag[k].games += 1;
      if (row.place === 1) bag[k].wins += 1;
    }
  }

  function finish(entry) {
    var cup, open, ranked, moment, game;
    if (!entry || !entry.key) return false;
    cup = loadCup();
    if (cup.seen.indexOf(entry.key) !== -1) return false;
    open = loadOpen();
    ranked = rank(entry.places || []);
    moment = open.moments[entry.game] || null;
    game = {
      id: entry.game || "",
      title: String(entry.title || entry.game || "Game").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 28),
      at: Date.now(),
      key: String(entry.key).slice(0, 80),
      places: ranked,
      winners: winnersOf(ranked),
      moment: moment ? { kind: moment.kind, name: moment.name, line: momentLine(moment) } : null
    };
    open.games.push(game);
    if (open.games.length > 24) open.games = open.games.slice(-24);
    if (entry.game) delete open.moments[entry.game];
    saveOpen(open);
    award(cup, ranked);
    cup.seen.push(entry.key);
    if (cup.seen.length > 400) cup.seen = cup.seen.slice(-400);
    saveCup(cup);
    return true;
  }

  function cupView() {
    var cup = loadCup();
    var mo = monthKey();
    var bag = cup.months[mo] || {};
    var rows = [];
    var k, top, lead, tied, i;
    for (k in bag) if (Object.prototype.hasOwnProperty.call(bag, k) && bag[k] && bag[k].name) {
      rows.push({ name: bag[k].name, pts: bag[k].pts || 0, wins: bag[k].wins || 0, games: bag[k].games || 0 });
    }
    rows.sort(function (a, b) { return (b.pts - a.pts) || (b.wins - a.wins) || (a.name < b.name ? -1 : 1); });
    top = rows.length ? rows[0].pts : 0;
    lead = [];
    if (top > 0) for (i = 0; i < rows.length; i++) if (rows[i].pts === top) lead.push(rows[i].name);
    tied = lead.length > 1;
    return {
      mo: mo,
      monthName: monthName(mo),
      lead: joinNames(lead),
      tied: tied,
      rows: rows
    };
  }

  function endNight() {
    var open = loadOpen();
    var view, recap;
    if (!open.games.length) return null;
    view = cupView();
    recap = {
      at: Date.now(),
      mo: view.mo,
      monthName: view.monthName,
      lead: view.lead,
      tied: view.tied,
      games: open.games.slice(),
      rows: view.rows
    };
    saveLast(recap);
    saveOpen(blankOpen());
    return recap;
  }

  function dismissOffer() {
    var open = loadOpen();
    open.offered = true;
    saveOpen(open);
  }

  function clip(s, n) {
    s = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) : s;
  }

  function publicSnapshot() {
    var view = cupView();
    var open = loadOpen();
    var last = loadLast();
    var games = (open.games && open.games.length) ? open.games : (last && last.games) || [];
    var g = {}, r = {}, i, row, win;
    games = games.slice(-8);
    for (i = 0; i < games.length; i++) {
      win = (games[i].winners || []).join(" & ");
      g["g" + i] = {
        id: clip(games[i].id, 16),
        title: clip(games[i].title, 28),
        win: clip(win, 40),
        moment: clip(games[i].moment && games[i].moment.line, 90)
      };
    }
    for (i = 0; i < view.rows.length && i < 12; i++) {
      row = view.rows[i];
      r["r" + i] = { n: clip(row.name, 16), p: row.pts, w: row.wins };
    }
    return {
      v: 1,
      at: Date.now(),
      mo: view.mo,
      month: view.monthName,
      lead: clip(view.lead, 40),
      tied: view.tied ? 1 : 0,
      closed: last && (!open.games || !open.games.length) ? 1 : 0,
      games: g,
      rows: r
    };
  }

  var pubTimer = 0;
  var pending = null;
  var syncErr = "";
  /* Last snapshot written per room, without "at". The lobby calls publish on
     every room update, and its own night write is a room update, so without
     this an idle lobby rewrote night about every 350 ms. */
  var lastPub = {};
  function pubKey(payload) {
    var o = {}, k;
    for (k in payload) if (Object.prototype.hasOwnProperty.call(payload, k) && k !== "at") o[k] = payload[k];
    return JSON.stringify(o);
  }
  function publish(db, roomCode) {
    if (!db || !/^[A-Z]{4}$/.test(roomCode || "")) return;
    pending = { db: db, code: roomCode };
    if (pubTimer) return;
    pubTimer = root.setTimeout(function () {
      var p = pending, payload;
      pubTimer = 0;
      pending = null;
      if (!p || !p.db || !p.db.ref) return;
      payload = publicSnapshot();
      var key = pubKey(payload);
      if (lastPub[p.code] === key) return;
      lastPub[p.code] = key;
      try {
        p.db.ref("rooms/" + p.code + "/night").update(payload).then(function () { syncErr = ""; }, function (err) {
          syncErr = (err && (err.code || err.message)) || "denied";
          if (lastPub[p.code] === key) delete lastPub[p.code];
        });
      } catch (e) { syncErr = "denied"; delete lastPub[p.code]; }
    }, 350);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function mark(ctx, id, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#f0c14b";
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a1030";
    if (id === "wheel") {
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#1a1030";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(9, 12);
      ctx.lineTo(-9, 12);
      ctx.closePath();
      ctx.fill();
    } else if (id === "road") {
      ctx.beginPath();
      ctx.moveTo(-4, 16);
      ctx.lineTo(16, -8);
      ctx.lineTo(6, -14);
      ctx.lineTo(-14, 10);
      ctx.closePath();
      ctx.fill();
    } else if (id === "close") {
      ctx.fillRect(-16, -22, 8, 44);
      ctx.fillRect(8, -22, 8, 44);
    } else if (id === "doodle") {
      ctx.beginPath();
      ctx.moveTo(-6, 20);
      ctx.lineTo(4, 20);
      ctx.lineTo(18, -16);
      ctx.lineTo(8, -22);
      ctx.closePath();
      ctx.fill();
    } else if (id === "punchline") {
      ctx.beginPath();
      ctx.rect(-8, -22, 16, 28);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 14, 10, 0, Math.PI);
      ctx.strokeStyle = "#1a1030";
      ctx.lineWidth = 5;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, -4, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-4, 14, 8, 8);
    }
    ctx.restore();
  }

  function paintCard(recap) {
    var canvas = root.document.createElement("canvas");
    var ctx, games, y, i, g, line, win, pointLines, block, foot, py;
    recap = recap || loadLast() || { games: [], rows: [], monthName: "", lead: "" };
    var rowsN = Math.min((recap.games || []).length, 6);
    var measure = root.document.createElement("canvas").getContext("2d");
    measure.font = "600 28px Outfit, Helvetica, Arial, sans-serif";
    pointLines = wrapLines(measure, pointsLine(), 900);
    block = 64 + pointLines.length * 40;
    canvas.width = 1080;
    canvas.height = 300 + rowsN * 148 + 150 + block;
    ctx = canvas.getContext("2d");
    ctx.fillStyle = "#14101c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f0c14b";
    ctx.fillRect(0, 0, 1080, 18);
    ctx.fillStyle = "#f0c14b";
    ctx.font = "700 28px Outfit, Helvetica, Arial, sans-serif";
    ctx.fillText("GAME NIGHT", 72, 100);
    ctx.fillStyle = "#f7f2ea";
    ctx.font = "800 88px Outfit, Helvetica, Arial, sans-serif";
    ctx.fillText("Tonight", 68, 196);
    ctx.fillStyle = "#d9d0c2";
    ctx.font = "600 32px Outfit, Helvetica, Arial, sans-serif";
    ctx.fillText(whenText(recap.at), 72, 252);
    games = recap.games || [];
    y = 330;
    for (i = 0; i < games.length && i < 6; i++) {
      g = games[i];
      roundRect(ctx, 64, y, 952, 132, 22);
      ctx.fillStyle = "#221c30";
      ctx.fill();
      mark(ctx, g.id, 128, y + 66);
      ctx.fillStyle = "#f7f2ea";
      ctx.font = "800 36px Outfit, Helvetica, Arial, sans-serif";
      ctx.fillText(clip(g.title, 28), 184, y + 48);
      win = (g.winners || []).length ? (g.winners.length > 1 ? joinNames(g.winners) + " tie" : g.winners[0] + " wins") : "No winner";
      ctx.fillStyle = "#f0c14b";
      ctx.font = "700 28px Outfit, Helvetica, Arial, sans-serif";
      ctx.fillText(clip(win, 36), 184, y + 86);
      if (g.moment && g.moment.line) {
        ctx.fillStyle = "#d9d0c2";
        ctx.font = "600 24px Outfit, Helvetica, Arial, sans-serif";
        ctx.fillText(clip(g.moment.line, 52), 184, y + 118);
      }
      y += 148;
    }
    foot = canvas.height - 70 - block;
    ctx.fillStyle = "#f0c14b";
    ctx.fillRect(64, foot - 36, 952, 4);
    ctx.fillStyle = "#f7f2ea";
    ctx.font = "800 32px Outfit, Helvetica, Arial, sans-serif";
    line = recap.lead ? (recap.lead + (recap.tied ? " lead " : " leads ") + (recap.monthName || "") + ".") : "Game Night Cup";
    ctx.fillText(clip(line, 42), 72, foot);
    ctx.fillStyle = "#f0c14b";
    ctx.font = "800 22px Outfit, Helvetica, Arial, sans-serif";
    ctx.fillText(pointsHead().toUpperCase(), 72, foot + 52);
    ctx.fillStyle = "#f7f2ea";
    ctx.font = "600 28px Outfit, Helvetica, Arial, sans-serif";
    py = foot + 96;
    for (i = 0; i < pointLines.length; i++) {
      ctx.fillText(pointLines[i], 72, py);
      py += 40;
    }
    return canvas;
  }
  function whenText(at) {
    var d = at ? new Date(at) : new Date();
    var mon = MONTHS[d.getMonth()] || "";
    return mon + " " + d.getDate();
  }

  root.GNNight = {
    noteMoment: noteMoment,
    finish: finish,
    endNight: endNight,
    dismissOffer: dismissOffer,
    shouldOffer: function () {
      var open = loadOpen();
      return open.games.length >= 3 && !open.offered;
    },
    games: function () { return loadOpen().games.slice(); },
    count: function () { return loadOpen().games.length; },
    cup: cupView,
    last: loadLast,
    snapshot: publicSnapshot,
    publish: publish,
    syncError: function () { return syncErr; },
    momentLine: momentLine,
    paintCard: paintCard,
    png: function (recap) { return paintCard(recap).toDataURL("image/png"); },
    joinNames: joinNames,
    pointsHead: pointsHead,
    pointsLine: pointsLine
  };
})(typeof window !== "undefined" ? window : this);
