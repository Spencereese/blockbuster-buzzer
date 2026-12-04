(function () {
  var KEY = "bb-hub-dice";
  var notationInput = document.getElementById("notation");
  var errorEl = document.getElementById("error");
  var totalEl = document.getElementById("dice-total");
  var breakEl = document.getElementById("dice-break");
  var trayEl = document.getElementById("die-tray");
  var rollBtn = document.getElementById("roll");
  var rerollBtn = document.getElementById("reroll");
  var historyEl = document.getElementById("history");
  var modeNote = document.getElementById("mode-note");
  var modReadout = document.getElementById("mod-readout");
  var mode = "normal";
  var lastSpec = null;
  var history = loadHistory();
  var rollToken = 0;
  var rolling = false;
  var clearArmed = false;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function setError(message) {
    errorEl.textContent = message || "";
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function rollDie(sides) {
    var max = Math.floor(0x100000000 / sides) * sides;
    var buf = new Uint32Array(1);
    var n = max;
    while (n >= max) {
      crypto.getRandomValues(buf);
      n = buf[0];
    }
    return (n % sides) + 1;
  }

  function parseNotation(input) {
    var text = String(input || "").toLowerCase().replace(/\s+/g, "");
    if (!text) return { error: "Add dice, like 2d6 or d20." };
    if (!/^[0-9d+-]+$/.test(text)) return { error: "Type a roll like 2d6+3 or 4d8+3." };
    var parts = text.match(/[+-]?[^+-]+/g);
    if (!parts || !parts.length) return { error: "Type a roll like 2d6+3 or 4d8+3." };
    var groups = [];
    var modifier = 0;
    for (var i = 0; i < parts.length; i++) {
      var body = parts[i];
      var sign = 1;
      if (body.charAt(0) === "+") body = body.slice(1);
      else if (body.charAt(0) === "-") {
        sign = -1;
        body = body.slice(1);
      }
      if (!body) return { error: "Type a roll like 2d6+3 or 4d8+3." };
      var die = body.match(/^(\d*)d(\d+)$/);
      if (die) {
        if (sign < 0) return { error: "Put the minus on the modifier, like 2d6-1." };
        var count = die[1] ? parseInt(die[1], 10) : 1;
        var sides = parseInt(die[2], 10);
        if (!(count >= 1) || count > 20) return { error: "Use 1 to 20 of each die." };
        if (!(sides >= 2) || sides > 100) return { error: "Dice go from d2 to d100." };
        groups.push({ count: count, sides: sides });
      } else if (/^\d+$/.test(body)) {
        modifier += sign * parseInt(body, 10);
      } else {
        return { error: "Type a roll like 2d6+3 or 4d8+3." };
      }
    }
    if (!groups.length) return { error: "Add at least one die." };
    var totalDice = 0;
    for (var g = 0; g < groups.length; g++) totalDice += groups[g].count;
    if (totalDice > 40) return { error: "Use up to 40 dice at a time." };
    if (Math.abs(modifier) > 999) return { error: "Keep the modifier between -999 and 999." };
    return { groups: groups, modifier: modifier };
  }

  function formatSpec(spec) {
    var text = spec.groups.map(function (group) {
      return group.count + "d" + group.sides;
    }).join("+");
    if (spec.modifier > 0) text += "+" + spec.modifier;
    else if (spec.modifier < 0) text += String(spec.modifier);
    return text;
  }

  function formatMod(n) {
    if (n > 0) return "+" + n;
    return String(n);
  }

  function isSingleD20(spec) {
    return !!(spec && spec.groups.length === 1 && spec.groups[0].count === 1 && spec.groups[0].sides === 20);
  }

  function activeMode(spec) {
    return isSingleD20(spec) ? mode : "normal";
  }

  function loadHistory() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!saved || !Array.isArray(saved.rolls)) return [];
      return saved.rolls.filter(function (row) {
        return row && typeof row.notation === "string" && typeof row.total === "number";
      }).slice(0, 20);
    } catch (e) {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, rolls: history.slice(0, 20) }));
    } catch (e) {}
  }

  function currentSpec() {
    return parseNotation(notationInput.value);
  }

  function paintKeys(spec) {
    var used = {};
    if (spec && spec.groups) {
      spec.groups.forEach(function (group) { used[group.sides] = true; });
    }
    var buttons = document.querySelectorAll("#die-keys button");
    for (var i = 0; i < buttons.length; i++) {
      var sides = buttons[i].getAttribute("data-sides");
      buttons[i].setAttribute("aria-pressed", used[sides] ? "true" : "false");
    }
  }

  function paintModes(spec) {
    var single = isSingleD20(spec);
    var buttons = document.querySelectorAll("#modes button");
    for (var i = 0; i < buttons.length; i++) {
      var id = buttons[i].getAttribute("data-mode");
      buttons[i].disabled = !single && id !== "normal";
      buttons[i].setAttribute("aria-pressed", (single ? id === mode : id === "normal") ? "true" : "false");
    }
    if (single && mode === "advantage") modeNote.textContent = "Keeps the higher die.";
    else if (single && mode === "disadvantage") modeNote.textContent = "Keeps the lower die.";
    else modeNote.textContent = "";
    modReadout.textContent = spec && !spec.error ? formatMod(spec.modifier) : "+0";
  }

  function paintHistory() {
    if (!history.length) {
      historyEl.innerHTML = '<li><span class="roll-note">No rolls yet.</span></li>';
      return;
    }
    historyEl.innerHTML = history.map(function (row) {
      var modeBit = row.mode === "advantage" ? " adv" : row.mode === "disadvantage" ? " dis" : "";
      return '<li><span><b>' + esc(row.notation) + modeBit + '</b><br><span class="roll-note">' +
        esc(row.detail || "") + '</span></span><span class="roll-total">' + row.total + "</span></li>";
    }).join("");
  }

  function chip(value, extra, caption) {
    return '<span class="die-chip' + (extra ? " " + extra : "") + '">' + value +
      (caption ? "<small>" + caption + "</small>" : "") + "</span>";
  }

  function paintResult(result, tumbling) {
    totalEl.textContent = tumbling ? "…" : String(result.total);
    totalEl.classList.toggle("is-empty", false);
    breakEl.textContent = tumbling ? "Rolling" : result.detail;
    var html = "";
    result.faces.forEach(function (face) {
      var extra = tumbling ? "is-rolling" : "";
      if (!tumbling && face.dropped) extra = "is-dropped";
      if (!tumbling && face.kept && result.mode !== "normal") extra = "is-kept";
      html += chip(face.value, extra, tumbling ? "" : "d" + face.sides);
    });
    if (!tumbling && result.modifier) html += chip(formatMod(result.modifier), "is-mod", "mod");
    trayEl.innerHTML = html;
    trayEl.setAttribute("aria-busy", tumbling ? "true" : "false");
  }

  function throwSpec(spec, useMode) {
    var faces = [];
    spec.groups.forEach(function (group) {
      var count = group.count;
      if (useMode !== "normal" && group.sides === 20 && group.count === 1 && spec.groups.length === 1) count = 2;
      for (var i = 0; i < count; i++) {
        faces.push({ sides: group.sides, value: rollDie(group.sides), kept: false, dropped: false });
      }
    });
    if (useMode === "advantage" || useMode === "disadvantage") {
      var best = 0;
      for (var j = 1; j < faces.length; j++) {
        if (useMode === "advantage" ? faces[j].value > faces[best].value : faces[j].value < faces[best].value) best = j;
      }
      faces.forEach(function (face, index) {
        face.kept = index === best;
        face.dropped = index !== best;
      });
    }
    var sum = 0;
    if (useMode === "normal") {
      faces.forEach(function (face) { sum += face.value; });
    } else {
      faces.forEach(function (face) { if (face.kept) sum += face.value; });
    }
    var total = sum + spec.modifier;
    var bits = faces.map(function (face) {
      if (useMode === "normal") return String(face.value);
      return face.value + (face.kept ? " kept" : " dropped");
    });
    if (spec.modifier) bits.push(formatMod(spec.modifier));
    var detail = bits.join(", ");
    return {
      notation: formatSpec(spec),
      modifier: spec.modifier,
      mode: useMode,
      faces: faces,
      total: total,
      detail: detail
    };
  }

  function rollSound(count) {
    var hub = window.HubSound;
    if (!hub) return;
    var notes = [];
    var n = Math.max(1, Math.min(count, 5));
    for (var i = 0; i < n; i++) notes.push({ freq: 210 + i * 48, at: i * 0.045, dur: 0.07 });
    notes.push({ freq: 620, at: n * 0.045 + 0.02, dur: 0.16 });
    if (hub.play(notes)) hub.vibrate(12);
    else {
      hub.vibrate([18, 24, 18]);
      hub.flash();
    }
  }

  function finishRoll(result) {
    paintResult(result, false);
    lastSpec = { notation: result.notation, mode: result.mode };
    if (totalEl && totalEl.scrollIntoView) totalEl.scrollIntoView({ block: "nearest" });
    rerollBtn.disabled = false;
    history.unshift({
      notation: result.notation,
      total: result.total,
      detail: result.detail,
      mode: result.mode
    });
    if (history.length > 20) history.length = 20;
    saveHistory();
    paintHistory();
    if (window.GNAchieve) {
      window.GNAchieve.event("dice", "roll", {
        maxed: result.faces.length >= 4 && result.faces.every(function (face) { return face.value === face.sides; }) &&
          result.faces.reduce(function (sum, face) { return sum + face.sides; }, 0) >= 24
      });
    }
    if (window.HubStats) {
      var faces = 0;
      var nat20 = 0;
      var nat1 = 0;
      result.faces.forEach(function (face) {
        faces += 1;
        if (face.sides === 20 && face.value === 20) nat20 += 1;
        if (face.sides === 20 && face.value === 1) nat1 += 1;
      });
      window.HubStats.bump({
        game: "dice",
        rolls: 1,
        dice: faces,
        nat20: nat20,
        nat1: nat1,
        bestRoll: result.total
      });
    }
  }

  function roll(spec, useMode) {
    if (rolling) return;
    var result = throwSpec(spec, useMode);
    var token = ++rollToken;
    rolling = true;
    rollBtn.disabled = true;
    rerollBtn.disabled = true;
    setError("");
    notationInput.value = result.notation;
    rollSound(result.faces.length);
    if (reducedMotion()) {
      finishRoll(result);
      rolling = false;
      rollBtn.disabled = false;
      return;
    }
    var ticks = 0;
    paintResult(result, true);
    var timer = setInterval(function () {
      if (token !== rollToken) {
        clearInterval(timer);
        return;
      }
      ticks += 1;
      var flicker = result.faces.map(function (face) {
        return { sides: face.sides, value: rollDie(face.sides), kept: false, dropped: false };
      });
      paintResult({ total: result.total, detail: "Rolling", modifier: 0, mode: "normal", faces: flicker }, true);
      if (ticks >= 8) {
        clearInterval(timer);
        if (token !== rollToken) return;
        finishRoll(result);
        rolling = false;
        rollBtn.disabled = false;
      }
    }, 70);
  }

  function beginRoll() {
    var spec = currentSpec();
    if (spec.error) {
      setError(spec.error);
      paintKeys(null);
      paintModes(null);
      return;
    }
    setError("");
    notationInput.value = formatSpec(spec);
    paintKeys(spec);
    paintModes(spec);
    roll(spec, activeMode(spec));
  }

  function addDie(sides) {
    var spec = currentSpec();
    if (spec.error) spec = { groups: [], modifier: 0 };
    var last = spec.groups[spec.groups.length - 1];
    if (last && last.sides === sides) {
      if (last.count >= 20) {
        setError("Use 1 to 20 of each die.");
        return;
      }
      last.count += 1;
    } else {
      spec.groups.push({ count: 1, sides: sides });
    }
    var dice = 0;
    spec.groups.forEach(function (group) { dice += group.count; });
    if (dice > 40) {
      setError("Use up to 40 dice at a time.");
      return;
    }
    if (!isSingleD20(spec)) mode = "normal";
    notationInput.value = formatSpec(spec);
    setError("");
    paintKeys(spec);
    paintModes(spec);
  }

  function shiftModifier(delta) {
    var spec = currentSpec();
    if (spec.error) {
      setError(spec.error);
      return;
    }
    var next = spec.modifier + delta;
    if (next > 999 || next < -999) return;
    spec.modifier = next;
    notationInput.value = formatSpec(spec);
    setError("");
    paintKeys(spec);
    paintModes(spec);
  }

  document.getElementById("die-keys").addEventListener("click", function (event) {
    var button = event.target.closest("[data-sides]");
    if (!button) return;
    addDie(parseInt(button.getAttribute("data-sides"), 10));
  });

  notationInput.addEventListener("input", function () {
    var spec = currentSpec();
    if (!notationInput.value.trim()) {
      setError("");
      paintKeys(null);
      paintModes(null);
      return;
    }
    if (spec.error) {
      setError(spec.error);
      paintKeys(null);
      return;
    }
    if (!isSingleD20(spec)) mode = "normal";
    setError("");
    paintKeys(spec);
    paintModes(spec);
  });

  document.getElementById("modes").addEventListener("click", function (event) {
    var button = event.target.closest("[data-mode]");
    if (!button || button.disabled) return;
    var spec = currentSpec();
    if (!isSingleD20(spec)) return;
    mode = button.getAttribute("data-mode");
    paintModes(spec);
  });

  document.getElementById("mod-minus").addEventListener("click", function () { shiftModifier(-1); });
  document.getElementById("mod-plus").addEventListener("click", function () { shiftModifier(1); });
  rollBtn.addEventListener("click", beginRoll);
  notationInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter") beginRoll();
  });

  rerollBtn.addEventListener("click", function () {
    if (!lastSpec) return;
    var spec = parseNotation(lastSpec.notation);
    if (spec.error) return;
    mode = lastSpec.mode === "advantage" || lastSpec.mode === "disadvantage" ? lastSpec.mode : "normal";
    if (!isSingleD20(spec)) mode = "normal";
    notationInput.value = formatSpec(spec);
    paintKeys(spec);
    paintModes(spec);
    roll(spec, activeMode(spec));
  });

  document.getElementById("clear-dice").addEventListener("click", function () {
    notationInput.value = "";
    mode = "normal";
    setError("");
    paintKeys(null);
    paintModes(null);
    notationInput.focus();
  });

  document.getElementById("clear-history").addEventListener("click", function () {
    var button = document.getElementById("clear-history");
    if (!history.length) return;
    if (!clearArmed) {
      clearArmed = true;
      button.textContent = "Tap again to clear";
      setTimeout(function () {
        clearArmed = false;
        button.textContent = "Clear history";
      }, 2000);
      return;
    }
    clearArmed = false;
    button.textContent = "Clear history";
    history = [];
    saveHistory();
    paintHistory();
  });

  paintKeys(null);
  paintModes(null);
  paintHistory();
})();
