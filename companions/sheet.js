/* Shared end-of-game score sheet (7 Wonders, Wingspan).
   One column per player, one row per category. Input rows are typed in;
   calc rows (science, coin points) are worked out from the inputs.
   The sheet saves to localStorage on every keystroke.
   HubSheet.mount(config):
     key        localStorage key
     game       stats id (only used to note a game night)
     min, max   player limits
     rows       [{ id, label, dot, hint, neg, calc(score) }]
                calc rows have no input. neg allows negative numbers.
     total(s)   points for one player's scores
     tiebreak   { id, label, why } input row that is not part of the total
     tiebreakFrom, tiebreakWhy  break ties on an existing row instead
     lede       one line above the sheet
     expansions [{ id, label }] chip toggles. A row with expand: id
                only shows when that chip is on. calc(s, ctx) may use
                ctx.all, ctx.expand, and ctx.playerId. Old saves with
                no expansions field still load. */
(function () {
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function num(value) {
    var n = parseInt(value, 10);
    return isFinite(n) ? n : 0;
  }

  function mount(cfg) {
    var root = document.getElementById("app");
    var expandItems = cfg.expansions || [];
    var tieKey = cfg.tiebreak ? cfg.tiebreak.id : (cfg.tiebreakFrom || "");
    var tieWhy = cfg.tiebreak ? cfg.tiebreak.why : (cfg.tiebreakWhy || "");
    var state = load();
    var confirm = "";

    function defaultExpansions() {
      var ex = {};
      expandItems.forEach(function (item) { ex[item.id] = false; });
      return ex;
    }

    function isOn(id) {
      return !!(state.expansions && state.expansions[id]);
    }

    function visibleRows() {
      return cfg.rows.filter(function (r) { return !r.expand || isOn(r.expand); });
    }

    function inputs() {
      var list = visibleRows().filter(function (r) { return !r.calc; });
      if (cfg.tiebreak) list = list.concat([cfg.tiebreak]);
      return list;
    }

    function blank(old) {
      var players = [];
      var start = old && old.players && old.players.length ? old.players : null;
      if (start) {
        players = start.map(function (p) { return { id: p.id, name: p.name }; });
      } else {
        for (var i = 0; i < cfg.start; i++) players.push({ id: "p" + (i + 1), name: "" });
      }
      var next = {
        v: 1,
        nextId: old && old.nextId || cfg.start + 1,
        players: players,
        scores: {},
        finished: false,
        expansions: old && old.expansions ? old.expansions : defaultExpansions()
      };
      players.forEach(function (p) { next.scores[p.id] = {}; });
      return next;
    }

    function load() {
      try {
        var saved = JSON.parse(localStorage.getItem(cfg.key) || "null");
        if (saved && saved.v === 1 && Array.isArray(saved.players) && saved.players.length >= cfg.min && saved.players.length <= cfg.max) {
          saved.scores = saved.scores || {};
          saved.players.forEach(function (p) { if (!saved.scores[p.id]) saved.scores[p.id] = {}; });
          var ex = defaultExpansions();
          if (saved.expansions && typeof saved.expansions === "object") {
            expandItems.forEach(function (item) {
              if (typeof saved.expansions[item.id] === "boolean") ex[item.id] = saved.expansions[item.id];
            });
          }
          saved.expansions = ex;
          return saved;
        }
      } catch (e) {}
      return blank(null);
    }

    function save() {
      try { localStorage.setItem(cfg.key, JSON.stringify(state)); } catch (e) {}
    }

    function label(p, i) {
      var name = String(p.name || "").trim();
      return name || ("Player " + (i + 1));
    }

    function scoreOf(p) {
      var raw = state.scores[p.id] || {};
      var s = {};
      inputs().forEach(function (r) { s[r.id] = num(raw[r.id]); });
      return s;
    }

    function ctxFor(playerId) {
      var all = {};
      state.players.forEach(function (p) { all[p.id] = scoreOf(p); });
      return { all: all, expand: state.expansions || {}, playerId: playerId || "" };
    }

    function anyScore() {
      return state.players.some(function (p) {
        var raw = state.scores[p.id] || {};
        return inputs().some(function (r) { return String(raw[r.id] == null ? "" : raw[r.id]).trim() !== ""; });
      });
    }

    function result() {
      var rows = state.players.map(function (p, i) {
        var ctx = ctxFor(p.id);
        var s = ctx.all[p.id];
        return { p: p, i: i, total: cfg.total(s, ctx), tie: tieKey ? s[tieKey] : 0 };
      });
      if (state.players.length < 2 || !anyScore()) return { rows: rows, winners: [] };
      var best = Math.max.apply(null, rows.map(function (r) { return r.total; }));
      var top = rows.filter(function (r) { return r.total === best; });
      var byTie = top;
      if (top.length > 1 && tieKey) {
        var most = Math.max.apply(null, top.map(function (r) { return r.tie; }));
        byTie = top.filter(function (r) { return r.tie === most; });
      }
      return { rows: rows, winners: byTie, tied: top.length > 1, best: best };
    }

    function bannerHtml(res) {
      if (!res.winners.length) return "";
      var names = res.winners.map(function (r) { return esc(label(r.p, r.i)); });
      var lead = state.finished ? "<strong>Final.</strong> " : "<strong>Leading.</strong> ";
      if (res.winners.length === 1 && !res.tied) {
        return lead + names[0] + (state.finished ? " wins with " : " has ") + res.best + ".";
      }
      if (res.winners.length === 1) {
        return lead + "Tie at " + res.best + ". " + names[0] + (state.finished ? " wins" : " leads") + " on " + tieWhy + ".";
      }
      return lead + names.join(" and ") + " tie at " + res.best + ".";
    }

    function cell(p, r) {
      var raw = (state.scores[p.id] || {})[r.id];
      var value = raw == null ? "" : esc(raw);
      var mode = r.neg ? "" : ' inputmode="numeric" pattern="[0-9]*"';
      var extra = r.sub ? '<span class="sheet-sub" data-sub="' + r.id + '" data-p="' + p.id + '"></span>' : "";
      return '<td><input type="number"' + mode + ' data-p="' + p.id + '" data-r="' + r.id + '" value="' + value + '"' +
        (r.neg ? "" : ' min="0"') + ' max="999" aria-label="' + esc(r.label) + '" placeholder="0">' + extra + "</td>";
    }

    function rowHead(r) {
      return '<th scope="row"><span class="sheet-dot" style="background:' + r.dot + '"></span><span class="sheet-label">' + esc(r.label) +
        (r.hint ? "<small>" + esc(r.hint) + "</small>" : "") + "</span></th>";
    }

    function render() {
      var head = '<tr><th class="sheet-corner" scope="col"><span class="sr-only">Category</span></th>' + state.players.map(function (p, i) {
        return '<th scope="col" data-col="' + p.id + '"><input class="sheet-name" type="text" data-name="' + p.id + '" maxlength="16" value="' + esc(p.name) +
          '" placeholder="P' + (i + 1) + '" aria-label="Player ' + (i + 1) + ' name" autocomplete="off"></th>';
      }).join("") + "</tr>";
      var body = visibleRows().map(function (r) {
        var cls = r.calc ? ' class="is-calc"' : (r.group ? ' class="is-group"' : "");
        return "<tr" + cls + ">" + rowHead(r) + state.players.map(function (p) {
          if (r.calc) return '<td><output data-calc="' + r.id + '" data-p="' + p.id + '">0</output></td>';
          return cell(p, r);
        }).join("") + "</tr>";
      }).join("");
      var foot = '<tr class="sheet-total"><th scope="row">Total</th>' + state.players.map(function (p) {
        return '<td data-col="' + p.id + '"><output data-total="' + p.id + '">0</output></td>';
      }).join("") + "</tr>";
      var tie = "";
      if (cfg.tiebreak) {
        tie = '<tr class="sheet-tie">' + rowHead(cfg.tiebreak) + state.players.map(function (p) { return cell(p, cfg.tiebreak); }).join("") + "</tr>";
      }
      var n = state.players.length;
      var actions;
      if (confirm === "reset") {
        actions = '<p class="game-sub sheet-ask">Clear every score? Names stay.</p><div class="row-actions"><button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button><button type="button" class="btn btn-danger" data-act="reset-yes">Clear</button></div>';
      } else if (confirm === "remove") {
        actions = '<p class="game-sub sheet-ask">Remove ' + esc(label(state.players[n - 1], n - 1)) + ' and their scores?</p><div class="row-actions"><button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button><button type="button" class="btn btn-danger" data-act="remove-yes">Remove</button></div>';
      } else {
        actions = (state.finished
          ? '<button type="button" class="btn btn-ghost" data-act="finish" disabled>Finished</button>'
          : '<button type="button" class="btn btn-gold" data-act="finish">Finish game</button>') +
          '<div class="row-actions"><button type="button" class="btn btn-ghost" data-act="add"' + (n >= cfg.max ? " disabled" : "") + '>Add player</button>' +
          '<button type="button" class="btn btn-ghost" data-act="remove"' + (n <= cfg.min ? " disabled" : "") + ">Remove</button></div>" +
          '<button type="button" class="text-btn" data-act="reset">Reset scores</button>';
      }
      var chips = "";
      if (expandItems.length) {
        chips = '<div class="sheet-expand" role="group" aria-label="Expansions"><span class="sheet-expand-label">Expansions</span><div class="sheet-chips">' +
          expandItems.map(function (item) {
            var on = isOn(item.id);
            return '<button type="button" class="sheet-chip" data-expand="' + esc(item.id) + '" aria-pressed="' + (on ? "true" : "false") + '">' + esc(item.label) + "</button>";
          }).join("") + "</div></div>";
      }
      root.innerHTML =
        (cfg.lede ? '<p class="game-sub">' + esc(cfg.lede) + "</p>" : "") +
        chips +
        '<div class="sheet-scroll"><table class="sheet" style="--cols:' + n + '"><thead>' + head + "</thead><tbody>" + body + "</tbody><tfoot>" + foot + tie + "</tfoot></table></div>" +
        '<div class="banner sheet-banner" id="sheet-banner" role="status" aria-live="polite"></div>' +
        actions;
      update();
    }

    function update() {
      var res = result();
      var winIds = res.winners.map(function (r) { return r.p.id; });
      state.players.forEach(function (p) {
        var ctx = ctxFor(p.id);
        var s = ctx.all[p.id];
        visibleRows().forEach(function (r) {
          if (r.calc) {
            var out = root.querySelector('[data-calc="' + r.id + '"][data-p="' + p.id + '"]');
            if (out) out.textContent = r.calc(s, ctx);
          }
          if (r.sub) {
            var sub = root.querySelector('[data-sub="' + r.id + '"][data-p="' + p.id + '"]');
            if (sub) sub.textContent = r.sub(s, String((state.scores[p.id] || {})[r.id] == null ? "" : state.scores[p.id][r.id]).trim());
          }
        });
        var total = root.querySelector('[data-total="' + p.id + '"]');
        if (total) total.textContent = cfg.total(s, ctx);
        root.querySelectorAll('[data-col="' + p.id + '"]').forEach(function (el) {
          el.classList.toggle("is-win", winIds.indexOf(p.id) !== -1);
        });
      });
      var banner = document.getElementById("sheet-banner");
      if (banner) {
        var html = bannerHtml(res);
        banner.innerHTML = html;
        banner.hidden = !html;
      }
    }

    root.addEventListener("input", function (event) {
      var t = event.target;
      if (t.hasAttribute("data-name")) {
        var player = state.players.filter(function (p) { return p.id === t.getAttribute("data-name"); })[0];
        if (player) player.name = t.value.slice(0, 16);
        save();
        update();
        return;
      }
      var pid = t.getAttribute("data-p");
      var rid = t.getAttribute("data-r");
      if (!pid || !rid) return;
      var clean = String(t.value).replace(/[^\d-]/g, "").slice(0, 4);
      if (!state.scores[pid]) state.scores[pid] = {};
      state.scores[pid][rid] = clean;
      save();
      update();
    });

    root.addEventListener("focusin", function (event) {
      var t = event.target;
      if (t.tagName === "INPUT" && t.type === "number" && t.select) {
        setTimeout(function () { try { t.select(); } catch (e) {} }, 0);
      }
    });

    root.addEventListener("click", function (event) {
      var chip = event.target.closest ? event.target.closest("[data-expand]") : null;
      if (chip && !chip.disabled && state.expansions) {
        var expand = chip.getAttribute("data-expand");
        state.expansions[expand] = !state.expansions[expand];
        save();
        render();
        return;
      }
      var btn = event.target.closest ? event.target.closest("[data-act]") : null;
      if (!btn || btn.disabled) return;
      var act = btn.getAttribute("data-act");
      if (act === "finish") {
        var wasFinished = state.finished;
        state.finished = true;
        save();
        if (!wasFinished && window.HubStats && anyScore()) window.HubStats.bump({ game: cfg.game });
      }
      if (act === "add" && state.players.length < cfg.max) {
        var id = "p" + state.nextId++;
        state.players.push({ id: id, name: "" });
        state.scores[id] = {};
        save();
      }
      if (act === "remove") confirm = "remove";
      if (act === "reset") confirm = "reset";
      if (act === "cancel") confirm = "";
      if (act === "remove-yes" && state.players.length > cfg.min) {
        var gone = state.players.pop();
        delete state.scores[gone.id];
        confirm = "";
        save();
      }
      if (act === "reset-yes") {
        state = blank(state);
        confirm = "";
        save();
      }
      render();
    });

    render();
    return { state: function () { return state; } };
  }

  window.HubSheet = { mount: mount };
})();
