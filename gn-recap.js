/* TV night recap. About 30 seconds, remote: OK or Back skips.
   Monty narrates when the host voice and TV sound are on. */
(function () {
  "use strict";
  var mode = "";
  var ending = false;
  var lines = [];
  var started = 0;
  var dur = 30;
  var timer = 0;
  var offerIx = 0;
  var rootEl, skipBtn;

  function $(id) { return document.getElementById(id); }
  function night() { return window.GNNight || null; }

  function icon(id) {
    var mark = id === "wheel"
      ? '<circle cx="64" cy="64" r="46" fill="none" stroke="#1a1030" stroke-width="10"/><path d="M64 18 L64 64 L104 86" fill="none" stroke="#1a1030" stroke-width="8"/>'
      : id === "road"
        ? '<path fill="#1a1030" d="M58 86 L78 42 L68 36 L48 80 Z"/>'
        : id === "close"
        ? '<rect x="34" y="22" width="12" height="84" rx="3" fill="#1a1030"/><rect x="82" y="22" width="12" height="84" rx="3" fill="#1a1030"/>'
        : id === "doodle"
          ? '<path d="M40 96 L52 96 L100 28 L86 18 Z" fill="#1a1030"/>'
          : id === "punchline"
          ? '<rect x="54" y="22" width="20" height="48" rx="10" fill="#1a1030"/><path d="M40 62c0 16 10 26 24 26s24-10 24-26" fill="none" stroke="#1a1030" stroke-width="8"/>'
          : '<circle cx="64" cy="52" r="22" fill="#1a1030"/><rect x="56" y="84" width="16" height="14" rx="2" fill="#1a1030"/>';
    return '<svg class="gn-recap-art" viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r="62" fill="#f0c14b"/>' + mark + "</svg>";
  }

  function winText(g) {
    var w = g.winners || [];
    var names = window.GNNight && window.GNNight.joinNames ? window.GNNight.joinNames(w) : w.join(" and ");
    if (!w.length) return "No winner.";
    if (w.length === 1) return w[0] + " wins.";
    return names + " tie.";
  }

  function build(recap) {
    var cues = [];
    var n = recap.games.length;
    var open = 3.8, count = 4, cup = 5;
    var each = Math.max(3.2, (30 - open - count - cup) / Math.max(1, n));
    var t = 0;
    cues.push({ t: 0, pose: "hype", text: "That's a wrap.", kicker: "Game Night", title: "That's a wrap.", sub: "", art: "" });
    t = open;
    cues.push({
      t: t, pose: "explain",
      text: n === 1 ? "One game tonight." : n + " games tonight.",
      kicker: "Tonight",
      title: n === 1 ? "One game tonight." : n + " games tonight.",
      sub: recap.games.map(function (g) { return g.title; }).join("  ·  "),
      art: ""
    });
    t += count;
    recap.games.forEach(function (g) {
      var sub = winText(g);
      var extra = g.moment && g.moment.line ? g.moment.line : "";
      cues.push({
        t: t,
        pose: g.moment && g.moment.kind === "bankrupt" ? "roast" : "smirk",
        text: g.title + ". " + sub + (extra ? " " + extra : ""),
        kicker: g.title,
        title: sub,
        sub: extra,
        art: g.id
      });
      t += each;
    });
    if (recap.lead) {
      cues.push({
        t: t, pose: "hype",
        text: recap.lead + (recap.tied ? " lead " : " leads ") + recap.monthName + ".",
        kicker: recap.monthName + " cup",
        title: recap.lead + (recap.tied ? " lead " : " leads ") + recap.monthName + ".",
        rule: night() ? night().pointsHead() : "Cup points per game",
        sub: night() ? night().pointsLine() : "1st place: 5 points · 2nd: 3 · 3rd: 2 · Everyone else who played: 1",
        art: ""
      });
    } else {
      cues.push({
        t: t, pose: "smirk", text: "Same time next week.",
        kicker: "Game Night Cup", title: "Same time next week.",
        rule: night() ? night().pointsHead() : "Cup points per game",
        sub: night() ? night().pointsLine() : "1st place: 5 points · 2nd: 3 · 3rd: 2 · Everyone else who played: 1",
        art: ""
      });
    }
    t += cup;
    return { cues: cues, dur: Math.max(t, 28) };
  }

  function ensure() {
    if (rootEl) return;
    rootEl = document.createElement("div");
    rootEl.id = "gn-recap";
    rootEl.className = "gn-recap";
    rootEl.hidden = true;
    rootEl.setAttribute("role", "dialog");
    rootEl.setAttribute("aria-label", "Night recap");
    skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "gn-recap-skip";
    skipBtn.id = "gn-recap-skip";
    skipBtn.textContent = "Skip";
    skipBtn.addEventListener("click", function () { closeRecap(); });
    rootEl.appendChild(skipBtn);
    document.body.appendChild(rootEl);
    var offer = document.createElement("div");
    offer.id = "gn-offer";
    offer.className = "gn-offer";
    offer.hidden = true;
    offer.setAttribute("role", "dialog");
    offer.setAttribute("aria-label", "End the night");
    offer.innerHTML = '<div class="gn-offer-card"><p class="gn-offer-k">Game Night</p><p class="gn-offer-t" id="gn-offer-t"></p><div class="gn-offer-acts">' +
      '<button type="button" class="gn-offer-b is-go" id="gn-offer-yes">Show recap</button>' +
      '<button type="button" class="gn-offer-b" id="gn-offer-no">Keep playing</button></div></div>';
    document.body.appendChild(offer);
    offer.querySelector("#gn-offer-yes").addEventListener("click", function () { end(); });
    offer.querySelector("#gn-offer-no").addEventListener("click", function () { keep(); });
    var flash = document.createElement("div");
    flash.id = "gn-flash";
    flash.className = "gn-flash";
    flash.hidden = true;
    flash.innerHTML = "<p></p>";
    document.body.appendChild(flash);
  }

  function paintSlide(i) {
    var nodes, n;
    if (!rootEl) return;
    nodes = rootEl.querySelectorAll(".gn-recap-slide");
    for (n = 0; n < nodes.length; n++) {
      if (n === i) nodes[n].className = "gn-recap-slide is-on";
      else nodes[n].className = "gn-recap-slide";
    }
  }

  function tick() {
    var elapsed, i, at;
    if (mode !== "recap") return;
    elapsed = ((window.performance && performance.now) ? performance.now() : Date.now()) - started;
    elapsed = elapsed / 1000;
    at = 0;
    for (i = 0; i < lines.length; i++) if (lines[i].t <= elapsed + 0.05) at = i;
    paintSlide(at);
    if (elapsed >= dur) closeRecap();
    else timer = window.setTimeout(tick, 200);
  }

  function play(recap) {
    var show, html, i, c;
    ensure();
    hideOffer();
    show = build(recap);
    lines = show.cues;
    dur = show.dur;
    html = "";
    for (i = 0; i < lines.length; i++) {
      c = lines[i];
      html += '<div class="gn-recap-slide' + (i ? "" : " is-on") + '"><p class="gn-recap-k">' + esc(c.kicker) + "</p><h2 class=\"gn-recap-h\">" + esc(c.title) + "</h2>" +
        (c.rule ? '<p class="gn-recap-rule">' + esc(c.rule) + "</p>" : "") +
        (c.sub ? '<p class="gn-recap-sub">' + esc(c.sub) + "</p>" : "") + (c.art ? icon(c.art) : "") + "</div>";
    }
    rootEl.innerHTML = html;
    if (!(window.GNHost && window.GNHost.narrate)) rootEl.appendChild(skipBtn);
    rootEl.hidden = false;
    mode = "recap";
    started = (window.performance && performance.now) ? performance.now() : Date.now();
    try { skipBtn.focus(); } catch (e) {}
    if (window.GNHost && window.GNHost.narrate) {
      window.GNHost.narrate({
        kicker: "Tonight",
        dur: dur,
        cues: lines.map(function (row) { return { t: row.t, pose: row.pose, text: row.text }; }),
        onDone: function () { if (mode === "recap") closeRecap(); }
      });
    }
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(tick, 200);
    if (night() && night().publish && window.GnTvLobby && window.GnTvLobby.db && window.GnTvLobby.code()) {
      night().publish(window.GnTvLobby.db(), window.GnTvLobby.code());
    }
  }

  function closeNightRoom() {
    var lobby = window.GnTvLobby;
    var db, code;
    if (window.GNRecap && typeof window.GNRecap.afterClose === "function") {
      try { window.GNRecap.afterClose(); } catch (e) {}
      return;
    }
    if (lobby && typeof lobby.closeNight === "function") {
      lobby.closeNight();
      return;
    }
    db = lobby && lobby.db ? lobby.db() : null;
    code = lobby && lobby.code ? lobby.code() : "";
    if (db && code && /^[A-Z]{4}$/.test(code)) {
      if (window.GnLife && window.GnLife.tvLeft) window.GnLife.tvLeft(code);
      db.ref("rooms/" + code + "/life").update({
        closed: (window.firebase && firebase.database && firebase.database.ServerValue)
          ? firebase.database.ServerValue.TIMESTAMP
          : Date.now(),
        why: "done",
        pause: null
      }).catch(function () {});
    }
  }

  function closeRecap() {
    if (mode !== "recap") return;
    mode = "";
    ending = false;
    if (timer) { window.clearTimeout(timer); timer = 0; }
    if (rootEl) rootEl.hidden = true;
    if (window.GNHost && window.GNHost.dismiss) window.GNHost.dismiss();
    paintBanner();
    closeNightRoom();
  }

  function esc(t) {
    return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function hideOffer() {
    var el = $("gn-offer");
    if (el) el.hidden = true;
    if (mode === "offer") mode = "";
  }

  function showOffer() {
    var el, n, text;
    ensure();
    if (mode === "recap" || mode === "offer") return;
    n = night() ? night().count() : 0;
    text = n === 1 ? "One game in. End the night?" : n + " games in. End the night?";
    $("gn-offer-t").textContent = text;
    el = $("gn-offer");
    el.hidden = false;
    mode = "offer";
    offerIx = 0;
    focusOffer();
  }

  function focusOffer() {
    var btn = $(offerIx ? "gn-offer-no" : "gn-offer-yes");
    if (btn) try { btn.focus(); } catch (e) {}
  }

  function keep() {
    if (night()) night().dismissOffer();
    hideOffer();
    if (window.GnPicker && window.GnPicker.refocus) window.GnPicker.refocus();
  }

  function flash(text) {
    var el;
    ensure();
    el = $("gn-flash");
    el.firstChild.textContent = text;
    el.hidden = false;
    window.setTimeout(function () { if (el) el.hidden = true; }, 2200);
  }

  function end() {
    var recap;
    if (mode === "recap" || ending) return;
    if (!night()) return;
    recap = night().endNight();
    if (!recap) {
      /* Mid-game or a night with no finished games: close cleanly instead of
         claiming nobody has played. A finished game still opens the recap. */
      ending = true;
      closeNightRoom();
      if (typeof window.GNRecap.afterClose === "function") {
        try { window.GNRecap.afterClose(); } catch (e) {}
      }
      ending = false;
      return;
    }
    ending = true;
    play(recap);
  }

  function paintBanner() {
    var el = $("pk-cup");
    var view;
    if (!el || !night()) return;
    view = night().cup();
    if (!view.lead) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = view.lead + (view.tied ? " lead " : " leads ") + view.monthName;
  }

  function refresh() {
    paintBanner();
    if (night() && night().shouldOffer()) showOffer();
  }

  function key(name) {
    if (mode === "recap") {
      if (name === "ok" || name === "back") closeRecap();
      return true;
    }
    if (mode === "offer") {
      if (name === "left" || name === "right" || name === "up" || name === "down") { offerIx = offerIx ? 0 : 1; focusOffer(); }
      else if (name === "ok") { if (offerIx) keep(); else end(); }
      else if (name === "back") keep();
      return true;
    }
    return false;
  }

  function requestEnd() {
    if (mode === "recap") return;
    if (window.GnTvLobby && window.GnTvLobby.setStage) window.GnTvLobby.setStage("lobby");
    end();
  }

  function boot() {
    ensure();
    refresh();
  }

  window.GNRecap = {
    key: key,
    end: end,
    refresh: refresh,
    requestEnd: requestEnd,
    afterClose: null,
    lines: function () { return lines.map(function (row) { return row.text; }); }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
