/* Profile and Stats. Sign-in is offered only on Stats, and only as a
   small card the player can dismiss for this visit. */
(function () {
  var preview = window.__GN_AUTH_PREVIEW || null;
  var appleOn = false;
  var live = {
    anonymous: true,
    displayName: "",
    photoURL: "",
    provider: ""
  };
  var profileView = document.getElementById("profile-view");
  var statsView = document.getElementById("stats-view");
  var title = document.getElementById("screen-title");
  var nameInput = document.getElementById("display-name");
  var avatar = document.getElementById("avatar");
  var accountState = document.getElementById("account-state");
  var signOutBtn = document.getElementById("sign-out");
  var signinCard = document.getElementById("signin-card");
  var signinError = document.getElementById("signin-error");
  var signApple = document.getElementById("sign-apple");
  var reopen = document.getElementById("signin-reopen");
  var grid = document.getElementById("stats-grid");
  var games = document.getElementById("stats-games");
  var gamesLabel = document.getElementById("stats-games-label");
  var empty = document.getElementById("stats-empty");

  function clean(value) {
    return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  }

  function storedName() {
    try { return clean(localStorage.getItem("gn-display-name") || ""); }
    catch (e) { return ""; }
  }

  function initials(name) {
    var parts = String(name || "").split(" ").filter(Boolean);
    if (!parts.length) return "";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function prettyDay(iso) {
    var parts = String(iso || "").split("-");
    if (parts.length !== 3) return "";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var month = months[Number(parts[1]) - 1];
    if (!month) return "";
    return month + " " + Number(parts[2]) + ", " + parts[0];
  }

  function dismissed() {
    try { return sessionStorage.getItem("gn-signin-hide") === "1"; }
    catch (e) { return false; }
  }

  function providerLabel(id) {
    if (id === "google.com") return "Google";
    if (id === "apple.com") return "Apple";
    return "";
  }

  function show(which) {
    var stats = which === "stats";
    profileView.hidden = stats;
    statsView.hidden = !stats;
    title.textContent = stats ? "Stats" : "Profile";
    document.title = (stats ? "Stats" : "Profile") + " · Game Night";
    if (stats) renderStats();
  }

  function paintAvatar(name, photo) {
    avatar.textContent = "";
    if (photo) {
      var img = document.createElement("img");
      img.alt = "";
      img.src = photo;
      img.referrerPolicy = "no-referrer";
      avatar.appendChild(img);
      return;
    }
    var letters = initials(name);
    if (!letters) {
      avatar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12.2a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM5.2 19.2c.6-2.8 3.2-4.4 6.8-4.4s6.2 1.6 6.8 4.4c.1.6-.3 1-1 1H6.2c-.7 0-1.1-.4-1-1z"/></svg>';
      return;
    }
    avatar.textContent = letters;
  }

  function renderProfile() {
    var name = clean(live.displayName) || storedName();
    paintAvatar(name, live.anonymous ? "" : live.photoURL);
    if (document.activeElement !== nameInput) nameInput.value = name;
    var signed = !live.anonymous && live.provider;
    var label = providerLabel(live.provider);
    accountState.textContent = signed && label ? "Signed in with " + label : "Guest";
    signOutBtn.hidden = !signed;
  }

  function favorite(view) {
    var games = view.games || {};
    var scores = [
      ["buzzer", games.buzzer && games.buzzer.rounds || 0],
      ["spontuneous", games.spontuneous && games.spontuneous.rounds || 0],
      ["take5", Math.max(games.take5 && games.take5.games || 0, games.take5 && games.take5.rounds || 0)],
      ["dice", games.dice && games.dice.rolls || 0],
      ["picker", games.picker && games.picker.picks || 0],
      ["room", games.room && games.room.rounds || 0]
    ];
    var best = 0;
    var id = "";
    scores.forEach(function (row) {
      if (row[1] > best) {
        best = row[1];
        id = row[0];
      }
    });
    return {
      buzzer: "Blockbuster",
      spontuneous: "Spontuneous",
      take5: "Take 5",
      dice: "Dice",
      picker: "Picker",
      room: "Buzzer rooms"
    }[id] || "";
  }

  function tile(label, value, wide, word) {
    var cell = document.createElement("div");
    cell.className = "stat-tile" + (wide ? " is-wide" : "");
    var strong = document.createElement("b");
    if (word) strong.className = "is-word";
    strong.textContent = value;
    var caption = document.createElement("span");
    caption.textContent = label;
    cell.appendChild(strong);
    cell.appendChild(caption);
    return cell;
  }

  function renderStats() {
    var view = window.HubStats ? window.HubStats.present() : null;
    var guest = live.anonymous !== false;
    var showCard = guest && !dismissed();
    signinCard.hidden = !showCard;
    if (signApple) signApple.hidden = !appleOn;
    reopen.hidden = !guest || showCard;
    if (!view) return;
    var played = (view.nights && view.nights.length) || view.hosted || view.buzzFirst || view.dice || view.picked;
    empty.hidden = !!played;
    grid.innerHTML = "";
    if (played) {
      var fav = favorite(view);
      var tiles = [
        ["Nights out", String(view.nights.length), false, false],
        ["House favorite", fav || "—", true, true],
        ["First night", prettyDay(view.firstPlayed) || "—", true, true]
      ];
      if (view.fastestMs) tiles.push(["Quickest trigger finger", view.fastestMs + " ms", true, false]);
      if (view.buzzFirst) tiles.push(["First to the buzzer", String(view.buzzFirst), false, false]);
      if (view.buzzBest) tiles.push(["Hot streak", String(view.buzzBest), false, false]);
      if (view.nat20) tiles.push(["Nat 20s", String(view.nat20), false, false]);
      if (view.nat1) tiles.push(["Nat 1s", String(view.nat1), false, false]);
      if (view.dice) tiles.push(["Dice let fly", String(view.dice), false, false]);
      if (view.bestRoll) tiles.push(["Luckiest toss", String(view.bestRoll), false, false]);
      if (view.picked) tiles.push(["Got the nod", String(view.picked), false, false]);
      if (view.hosted) tiles.push(["Lobbies hosted", String(view.hosted), false, false]);
      tiles.forEach(function (row) {
        grid.appendChild(tile(row[0], row[1], row[2], row[3]));
      });
    }
    var lines = [];
    var g = view.games;
    if (g.buzzer.rounds || g.buzzer.timeouts) {
      lines.push(["Blockbuster", g.buzzer.rounds + " rounds · " + g.buzzer.timeouts + " timeouts"]);
    }
    if (g.spontuneous.rounds || g.spontuneous.timeouts) {
      lines.push(["Spontuneous", g.spontuneous.rounds + " rounds · " + g.spontuneous.timeouts + " timers out"]);
    }
    if (g.take5.games || g.take5.rounds || g.take5.wins) {
      lines.push(["Take 5", g.take5.games + " games · " + g.take5.rounds + " rounds · " + g.take5.wins + " wins"]);
    }
    if (g.dice.rolls) lines.push(["Dice", g.dice.rolls + " rolls"]);
    if (g.picker.picks) lines.push(["Picker", g.picker.picks + " picks"]);
    if (g.room.rounds) lines.push(["Buzzer rooms", g.room.rounds + " rounds"]);
    games.innerHTML = "";
    gamesLabel.hidden = !lines.length;
    lines.forEach(function (row) {
      var item = document.createElement("div");
      item.className = "game-stat";
      var name = document.createElement("b");
      name.textContent = row[0];
      var detail = document.createElement("span");
      detail.textContent = row[1];
      item.appendChild(name);
      item.appendChild(detail);
      games.appendChild(item);
    });
  }

  function render() {
    renderProfile();
    if (!statsView.hidden) renderStats();
  }

  function saveName() {
    var next = clean(nameInput.value);
    nameInput.value = next;
    try {
      if (next) localStorage.setItem("gn-display-name", next);
      else localStorage.removeItem("gn-display-name");
    } catch (e) {}
    live.displayName = next;
    if (window.HubAuth && window.HubAuth.setDisplayName) window.HubAuth.setDisplayName(next);
    renderProfile();
  }

  function signIn(which) {
    if (signinError) signinError.textContent = "";
    var buttons = signinCard.querySelectorAll("button");
    for (var i = 0; i < buttons.length; i += 1) buttons[i].disabled = true;
    import("./auth.js").then(function (mod) {
      return mod.linkProvider(which);
    }).then(function () {
      if (signinError) signinError.textContent = "";
    }).catch(function (error) {
      var code = error && error.code;
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
      if (signinError) {
        signinError.textContent = !navigator.onLine ? "You're offline." : "Couldn't sign in. Try again.";
      }
    }).then(function () {
      for (var i = 0; i < buttons.length; i += 1) buttons[i].disabled = false;
    });
  }

  document.getElementById("open-stats").addEventListener("click", function () {
    location.hash = "stats";
    show("stats");
  });
  document.getElementById("back-profile").addEventListener("click", function () {
    history.pushState(null, "", location.pathname + location.search);
    show("profile");
  });
  nameInput.addEventListener("change", saveName);
  nameInput.addEventListener("blur", saveName);
  signOutBtn.addEventListener("click", function () {
    signOutBtn.disabled = true;
    import("./auth.js").then(function (mod) {
      return mod.signOutGuest();
    }).catch(function () {}).then(function () {
      signOutBtn.disabled = false;
    });
  });
  document.getElementById("sign-google").addEventListener("click", function () { signIn("google"); });
  signApple.addEventListener("click", function () { signIn("apple"); });
  document.getElementById("not-now").addEventListener("click", function () {
    try { sessionStorage.setItem("gn-signin-hide", "1"); } catch (e) {}
    if (signinError) signinError.textContent = "";
    renderStats();
  });
  reopen.addEventListener("click", function () {
    try { sessionStorage.removeItem("gn-signin-hide"); } catch (e) {}
    renderStats();
  });
  window.addEventListener("hashchange", function () {
    show(location.hash === "#stats" ? "stats" : "profile");
  });
  if (window.HubStats) window.HubStats.onChange(function () {
    if (!statsView.hidden) renderStats();
  });

  if (preview) {
    live = {
      anonymous: preview.anonymous !== false,
      displayName: clean(preview.displayName || ""),
      photoURL: preview.photoURL || "",
      provider: preview.provider || ""
    };
    appleOn = !!preview.apple;
    show(location.hash === "#stats" ? "stats" : "profile");
    render();
    return;
  }

  live.displayName = storedName();
  show(location.hash === "#stats" ? "stats" : "profile");
  render();
  import("./auth.js").then(function (mod) {
    appleOn = !!mod.APPLE_SIGNIN_ENABLED;
    mod.onUser(function (snap) {
      live = snap;
      render();
    });
  }).catch(function () {});
})();
