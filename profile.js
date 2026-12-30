/* Profile and Stats. Sign-in is offered only on Stats, and only as a
   small card the player can dismiss for this visit. */
(function () {
  var preview = window.__GN_AUTH_PREVIEW || null;
  var appleOn = true;
  var emailOn = false;
  var live = {
    anonymous: true,
    displayName: "",
    photoURL: "",
    provider: ""
  };
  var profileView = document.getElementById("profile-view");
  var statsView = document.getElementById("stats-view");
  var title = document.getElementById("screen-title");
  var barBack = document.getElementById("bar-back");
  var nameInput = document.getElementById("display-name");
  var avatar = document.getElementById("avatar");
  var accountState = document.getElementById("account-state");
  var signOutBtn = document.getElementById("sign-out");
  var welcomeLink = document.getElementById("open-welcome");
  var iconDialog = document.getElementById("icon-dialog");
  var signinCard = document.getElementById("signin-card");
  var signinError = document.getElementById("signin-error");
  var signApple = document.getElementById("sign-apple");
  var methods = document.getElementById("methods");
  var methodsError = document.getElementById("methods-error");
  var methodEmail = document.getElementById("method-email");
  var emailBox = document.getElementById("email-box");
  var signEmail = document.getElementById("sign-email");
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
    if (id === "password") return "Email";
    return "";
  }

  function show(which) {
    var stats = which === "stats";
    profileView.hidden = stats;
    statsView.hidden = !stats;
    title.textContent = stats ? "Stats" : "Profile";
    document.title = (stats ? "Stats" : "Profile") + " · Game Night";
    if (barBack) {
      barBack.setAttribute("aria-label", stats ? "Profile" : "Home");
      barBack.setAttribute("href", stats ? "#profile" : "index.html");
    }
    if (stats) renderStats();
  }

  function storedIcon() {
    try {
      var v = String(localStorage.getItem("gn-icon") || "");
      return v && v.length <= 4 ? v : "";
    } catch (e) { return ""; }
  }

  function paintAvatar(name, photo) {
    avatar.textContent = "";
    var icon = storedIcon();
    avatar.classList.toggle("is-icon", !!icon);
    if (icon) {
      avatar.textContent = icon;
      return;
    }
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
    if (welcomeLink) welcomeLink.hidden = !!signed;
    renderMethods(!!signed);
  }

  /* Sign-in methods on the signed-in account: what's linked, and Add for the rest. */
  function renderMethods(signed) {
    methods.hidden = !signed;
    if (!signed) {
      methodEmail.hidden = true;
      methodEmail.innerHTML = "";
      return;
    }
    var have = live.providers || [];
    Array.prototype.forEach.call(methods.querySelectorAll(".method"), function (row) {
      var id = row.getAttribute("data-method");
      var on = have.indexOf(id) !== -1;
      if (id === "apple.com") row.hidden = !appleOn;
      if (id === "password") row.hidden = !emailOn && !on;
      row.querySelector("b").textContent = on ? (id === "password" && live.email ? live.email : "\u2713") : "";
      row.querySelector("button").hidden = on;
    });
  }

  function addMethod(which) {
    methodsError.textContent = "";
    if (which === "email") {
      methodEmail.hidden = false;
      import("./gn-email.js").then(function (mod) {
        mod.mountEmailForm(methodEmail, {
          add: true,
          onDone: function () {
            methodEmail.hidden = true;
            methodEmail.innerHTML = "";
          }
        }).focus();
      }).catch(function () {});
      return;
    }
    var buttons = methods.querySelectorAll("button");
    for (var i = 0; i < buttons.length; i += 1) buttons[i].disabled = true;
    import("./auth.js").then(function (mod) {
      return mod.addProvider(which).catch(function (error) {
        methodsError.textContent = mod.signInMessage(error);
      });
    }).catch(function () {}).then(function () {
      for (var i = 0; i < buttons.length; i += 1) buttons[i].disabled = false;
    });
  }

  function favorite(view) {
    var games = view.games || {};
    var scores = [
      ["buzzer", games.buzzer && games.buzzer.rounds || 0],
      ["spontuneous", games.spontuneous && games.spontuneous.rounds || 0],
      ["take5", Math.max(games.take5 && games.take5.games || 0, games.take5 && games.take5.rounds || 0)],
      ["dice", games.dice && games.dice.rolls || 0],
      ["picker", games.picker && games.picker.picks || 0],
      ["room", games.room && games.room.rounds || 0],
      ["halls", games.halls && games.halls.runs || 0],
      ["wheel", games.wheel && games.wheel.games || 0]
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

  function tile(item) {
    var cell = document.createElement("div");
    cell.className = "stat-tile" + (item.span ? " is-wide" : "");
    var strong = document.createElement("b");
    if (item.word) strong.className = "is-word";
    strong.textContent = item.value;
    var caption = document.createElement("span");
    caption.textContent = item.label;
    cell.appendChild(strong);
    cell.appendChild(caption);
    return cell;
  }

  function layoutTiles(items) {
    var halves = [];
    var textSpans = [];
    var tailSpans = [];
    items.forEach(function (item) {
      if (item.span && item.word) textSpans.push(item);
      else if (item.span) tailSpans.push(item);
      else halves.push(item);
    });
    if (halves.length % 2 === 1) {
      var last = halves.pop();
      last.span = true;
      tailSpans.push(last);
    }
    var ordered = [];
    if (halves.length >= 2) {
      ordered.push(halves.shift(), halves.shift());
    }
    textSpans.forEach(function (item) { ordered.push(item); });
    halves.forEach(function (item) { ordered.push(item); });
    tailSpans.forEach(function (item) { ordered.push(item); });
    return ordered;
  }

  function renderStats() {
    var view = window.HubStats ? window.HubStats.present() : null;
    var guest = live.anonymous !== false;
    var showCard = guest && !dismissed();
    signinCard.hidden = !showCard;
    if (signApple) signApple.hidden = !appleOn;
    signEmail.hidden = !emailOn;
    reopen.hidden = !guest || showCard;
    var appleStuck = document.getElementById("apple-stuck");
    if (appleStuck) {
      var standalone = navigator.standalone === true ||
        (window.matchMedia && (window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches));
      appleStuck.hidden = !appleOn || !standalone;
    }
    if (!view) return;
    var played = (view.nights && view.nights.length) || view.hosted || view.buzzFirst || view.dice || view.picked;
    empty.hidden = !!played;
    grid.innerHTML = "";
    if (played) {
      var fav = favorite(view);
      var tiles = [];
      function add(label, value, span, word) {
        if (value == null || value === "" || value === 0) return;
        tiles.push({ label: label, value: String(value), span: !!span, word: !!word });
      }
      if (view.nights.length) add("Nights out", view.nights.length, false, false);
      if (view.hosted) add("Lobbies hosted", view.hosted, false, false);
      if (fav) add("House favorite", fav, true, true);
      if (view.firstPlayed) add("First night", prettyDay(view.firstPlayed), true, true);
      if (view.fastestMs) add("Quickest trigger finger", view.fastestMs + " ms", false, false);
      if (view.buzzFirst) add("First to the buzzer", view.buzzFirst, false, false);
      if (view.buzzBest) add("Hot streak", view.buzzBest, false, false);
      if (view.nat20) add("Nat 20s", view.nat20, false, false);
      if (view.nat1) add("Nat 1s", view.nat1, false, false);
      if (view.dice) add("Dice let fly", view.dice, false, false);
      if (view.bestRoll) add("Luckiest toss", view.bestRoll, false, false);
      if (view.picked) add("Picked by Picker", view.picked, false, false);
      layoutTiles(tiles).forEach(function (item) {
        grid.appendChild(tile(item));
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
    if (g.halls && g.halls.runs) lines.push(["Wild Halls", g.halls.runs + (g.halls.runs === 1 ? " run" : " runs") + " \u00b7 " + g.halls.wins + " wins"]);
    if (g.wheel && g.wheel.games) lines.push(["Wheel of Misfortune", g.wheel.games + (g.wheel.games === 1 ? " game" : " games") + " \u00b7 " + g.wheel.wins + " wins \u00b7 " + g.wheel.solves + " solves"]);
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

  /* Apple's return lands on #id_token=... or #error=...; treat it as Stats. */
  function startView() {
    var hash = location.hash || "";
    try {
      var back = localStorage.getItem("gn-return-view");
      if (back) {
        localStorage.removeItem("gn-return-view");
        if (/[#&](id_token|error)=/.test(hash)) return back;
      }
    } catch (e) {}
    return hash === "#stats" || /[#&](id_token|error)=/.test(hash) ? "stats" : "profile";
  }

  function showError(error) {
    var code = error && error.code || "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
    if (!signinError) return;
    var text = window.HubAuth && window.HubAuth.signInMessage ? window.HubAuth.signInMessage(error) : "Couldn't sign in. Try again.";
    if (!text) text = "Apple sign-in didn't finish. Try again, or play as a guest.";
    if (!profileView.hidden && !methods.hidden) {
      methodsError.textContent = text;
      return;
    }
    show("stats");
    signinError.textContent = text;
    try { sessionStorage.removeItem("gn-signin-hide"); } catch (e) {}
    renderStats();
  }

  function playAsGuest() {
    try { localStorage.setItem("gn-login", "guest"); } catch (e) {}
    if (window.HubAuth && window.HubAuth.clearPendingSignIn) window.HubAuth.clearPendingSignIn();
    location.href = "index.html";
  }

  window.addEventListener("gn-auth-error", function (event) { showError(event.detail); });

  function signIn(which) {
    if (signinError) signinError.textContent = "";
    var buttons = signinCard.querySelectorAll("button");
    for (var i = 0; i < buttons.length; i += 1) buttons[i].disabled = true;
    import("./auth.js").then(function (mod) {
      return mod.linkProvider(which);
    }).then(function () {
      if (signinError) signinError.textContent = "";
    }).catch(function (error) {
      showError(error);
    }).then(function () {
      for (var i = 0; i < buttons.length; i += 1) buttons[i].disabled = false;
    });
  }

  document.getElementById("open-stats").addEventListener("click", function () {
    location.hash = "stats";
    show("stats");
  });
  if (barBack) barBack.addEventListener("click", function (event) {
    if (statsView.hidden) return;
    event.preventDefault();
    history.pushState(null, "", location.pathname + location.search);
    show("profile");
  });
  /* Tap the picture to pick an icon. */
  avatar.addEventListener("click", function () {
    import("./gn-icons.js").then(function (icons) {
      var picker = icons.mountPicker(document.getElementById("icon-grid"), icons.getIcon(), function (icon) {
        icons.saveIcon(icon);
        renderProfile();
        import("./auth.js").then(function (mod) { mod.setMyIcon(icon); }).catch(function () {});
      });
      picker.set(icons.getIcon());
      if (iconDialog.showModal) iconDialog.showModal();
      else iconDialog.setAttribute("open", "");
    }).catch(function () {});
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
  var altBtn = document.getElementById("signin-alt");
  if (altBtn) altBtn.addEventListener("click", function () {
    var google = document.getElementById("sign-google");
    if (google) google.focus();
  });
  var guestBtn = document.getElementById("profile-guest");
  if (guestBtn) guestBtn.addEventListener("click", playAsGuest);
  var guestMain = document.getElementById("profile-guest-main");
  if (guestMain) guestMain.addEventListener("click", playAsGuest);
  document.getElementById("sign-email").addEventListener("click", function () {
    emailBox.hidden = false;
    import("./gn-email.js").then(function (mod) {
      mod.mountEmailForm(emailBox, { onDone: function () { emailBox.hidden = true; emailBox.innerHTML = ""; renderStats(); } }).focus();
    }).catch(function () {});
  });
  Array.prototype.forEach.call(methods.querySelectorAll("[data-add]"), function (btn) {
    btn.addEventListener("click", function () { addMethod(btn.getAttribute("data-add")); });
  });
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
    show(startView());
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
    emailOn = !!preview.email;
    show(startView());
    render();
    return;
  }

  live.displayName = storedName();
  show(startView());
  render();
  import("./auth.js").then(function (mod) {
    appleOn = !!mod.APPLE_SIGNIN_ENABLED;
    emailOn = !!mod.EMAIL_SIGNIN_ENABLED;
    render();
    if (mod.takeLastError) {
      var early = mod.takeLastError();
      if (early) showError(early);
    }
    if (mod.takeRecoverMessage) {
      var recovered = mod.takeRecoverMessage();
      if (recovered) showError({ code: "auth/apple-unfinished", message: recovered });
    }
    var hash = location.hash || "";
    if (/[#&]error=/.test(hash) || /[?&]error=/.test(location.search || "")) {
      show("stats");
      try { sessionStorage.removeItem("gn-signin-hide"); } catch (e) {}
      renderStats();
    }
    mod.onUser(function (snap) {
      live = snap;
      render();
    });
  }).catch(function () {});
})();
