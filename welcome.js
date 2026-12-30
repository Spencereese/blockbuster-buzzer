/* First-open welcome on Home. Two short steps:
     1. Continue with Apple / Google, or Play as guest.
     2. Name and icon (the name is filled in from the account when it has one).
   It never shows again once both are done. Profile -> "Sign in or switch" opens
   it again with ?welcome=1. Guests keep everything on this phone. */
import {
  auth, firstName, accountName, cleanName, loginChoice, setLoginChoice, profileSet, setProfileSet,
  syncProfile, setDisplayName, setMyIcon, myIcon, APPLE_SIGNIN_ENABLED, linkProvider, signInMessage, EMAIL_SIGNIN_ENABLED,
  takeRecoverMessage, pendingSignIn, clearPendingSignIn
} from "./auth.js";
import { mountEmailForm } from "./gn-email.js";
import { mountPicker, randomIcon } from "./gn-icons.js";

const GO_HOME_KEY = "gn-welcome-go";
const root = document.documentElement;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const forced = /[?&]welcome=1(&|$)/.test(location.search);

const APPLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.365 12.99c-.026-2.73 2.23-4.04 2.33-4.1-1.27-1.86-3.25-2.11-3.95-2.14-1.68-.17-3.28 1-4.13 1-.86 0-2.18-.98-3.59-.95-1.85.03-3.55 1.07-4.5 2.73-1.92 3.33-.49 8.26 1.38 10.96.91 1.32 2 2.8 3.43 2.75 1.37-.06 1.89-.89 3.55-.89 1.65 0 2.13.89 3.58.86 1.48-.02 2.42-1.34 3.32-2.67 1.05-1.53 1.48-3.02 1.5-3.1-.03-.01-2.88-1.1-2.92-4.37zm-2.485-7.47c.74-.9 1.24-2.15 1.1-3.4-1.07.04-2.36.71-3.13 1.61-.69.79-1.29 2.07-1.13 3.29 1.19.09 2.41-.61 3.16-1.5z"/></svg>';
const GOOGLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.68-.06-1.33-.17-1.96H12v3.7h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.9-1.74 2.99-4.3 2.99-7.26z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.61-2.43l-3.23-2.5c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.58A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.41 13.91a6 6 0 0 1 0-3.82V7.51H3.07a10 10 0 0 0 0 8.98l3.34-2.58z"/><path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.82 1.5l2.86-2.86A9.6 9.6 0 0 0 12 2 10 10 0 0 0 3.07 7.51l3.34 2.58C7.2 7.74 9.4 5.98 12 5.98z"/></svg>';

let box = null;
let finished = false;

function ready() {
  root.classList.remove("gn-wp");
}

function finish() {
  finished = true;
  if (box) box.remove();
  box = null;
  document.body.classList.remove("welcome-open");
  if (forced) { try { history.replaceState(null, "", location.pathname); } catch (e) {} }
  ready();
  window.dispatchEvent(new CustomEvent("gn-icon", { detail: myIcon() }));
}

function open() {
  box = document.createElement("div");
  box.className = "welcome";
  box.id = "welcome";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "welcome-title");
  document.body.appendChild(box);
  document.body.classList.add("welcome-open");
  ready();
  return box;
}

function signedIn() {
  return !!(auth.currentUser && !auth.currentUser.isAnonymous);
}

function errorText(error) {
  return signInMessage(error);
}

function homeScreenApp() {
  return navigator.standalone === true ||
    (window.matchMedia && (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches
    ));
}

function playAsGuest() {
  clearPendingSignIn();
  try { localStorage.removeItem(GO_HOME_KEY); } catch (e) {}
  setLoginChoice("guest");
  stepSetup();
}

/* Back only makes sense when this phone already played: a returning visit
   or Profile's "Sign in or switch" (?welcome=1). */
function hadSession() {
  if (forced) return true;
  try { return !!(loginChoice() || localStorage.getItem("gn-profile-set")); } catch (e) { return false; }
}

function stepLogin(message) {
  const el = open();
  const priorSession = hadSession();
  const appleNote = APPLE_SIGNIN_ENABLED && homeScreenApp()
    ? "<p class=\"fine wl-note\">If Apple's page gets stuck, close it and reopen Game Night.</p>"
    : "";
  el.innerHTML =
    '<div class="wl-body">' +
      '<img class="wl-logo" src="icon-192.png" alt="" width="96" height="96">' +
      '<h1 id="welcome-title" class="wl-title">Game Night</h1>' +
      '<div class="wl-actions">' +
        '<button type="button" class="btn btn-gold" id="wl-guest">Play as guest</button>' +
        (APPLE_SIGNIN_ENABLED ? '<button type="button" class="btn btn-apple" data-sign="apple">' + APPLE + "Continue with Apple</button>" : "") +
        appleNote +
        '<button type="button" class="btn btn-google" data-sign="google">' + GOOGLE + "Continue with Google</button>" +
        (EMAIL_SIGNIN_ENABLED ? '<button type="button" class="btn btn-ghost" id="wl-email">Continue with email</button>' : "") +
        (priorSession ? '<a class="btn btn-ghost" id="wl-home" href="index.html">Back to Game Night</a>' : "") +
        '<button type="button" class="text-btn" id="wl-alt">Having trouble? Use Google or email</button>' +
      "</div>" +
      '<div id="wl-email-box" hidden></div>' +
      '<p class="error" id="wl-error" role="alert"></p>' +
    "</div>";
  const buttons = el.querySelectorAll("button");
  const err = el.querySelector("#wl-error");
  function lock(on) {
    for (let i = 0; i < buttons.length; i += 1) {
      if (buttons[i].id === "wl-guest" || buttons[i].id === "wl-alt") continue;
      buttons[i].disabled = on;
    }
  }
  if (message) err.textContent = message;
  window.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
    try { localStorage.removeItem(GO_HOME_KEY); } catch (e) {}
    lock(false);
  });
  window.addEventListener("gn-auth-recover", function (event) {
    err.textContent = event.detail || "Apple sign-in didn't finish. Try again, or play as a guest.";
    lock(false);
  });
  window.addEventListener("gn-auth-error", function (event) {
    const text = errorText(event.detail);
    if (text) err.textContent = text;
    lock(false);
  });
  const home = el.querySelector("#wl-home");
  if (home) home.addEventListener("click", function (event) {
    event.preventDefault();
    playAsGuest();
  });
  el.querySelector("#wl-alt").addEventListener("click", function () {
    const google = el.querySelector('[data-sign="google"]');
    if (google) google.focus();
    const emailBtn = el.querySelector("#wl-email");
    if (emailBtn) emailBtn.focus();
  });
  const emailBtn = el.querySelector("#wl-email");
  if (emailBtn) emailBtn.addEventListener("click", function () {
    const actions = el.querySelector(".wl-actions");
    const host = el.querySelector("#wl-email-box");
    err.textContent = "";
    actions.hidden = true;
    host.hidden = false;
    const form = mountEmailForm(host, { onDone: function () { afterAccount(); } });
    const back = document.createElement("button");
    back.type = "button";
    back.className = "text-btn";
    back.textContent = "Back";
    back.addEventListener("click", function () {
      host.hidden = true;
      host.innerHTML = "";
      actions.hidden = false;
    });
    host.appendChild(back);
    form.focus();
  });
  el.querySelector("#wl-guest").addEventListener("click", function () {
    playAsGuest();
  });
  Array.prototype.forEach.call(el.querySelectorAll("[data-sign]"), function (btn) {
    btn.addEventListener("click", async function () {
      err.textContent = "";
      lock(true);
      try { localStorage.setItem(GO_HOME_KEY, "1"); } catch (e) {}
      try {
        /* On an installed iPhone this leaves for Apple/Google and comes back
           through profile.html, which sends us home when it's done. */
        await linkProvider(btn.getAttribute("data-sign"));
        try { localStorage.removeItem(GO_HOME_KEY); } catch (e) {}
        await afterAccount();
      } catch (error) {
        try { localStorage.removeItem(GO_HOME_KEY); } catch (e) {}
        err.textContent = errorText(error);
        lock(false);
      }
    });
  });
}

/* Signed in: pull the saved profile, then ask only for what's missing. */
async function afterAccount() {
  setLoginChoice("account");
  await Promise.race([syncProfile(), wait(2500)]).catch(function () {});
  if (box) { box.remove(); box = null; }
  if (!forced && cleanName(localStorage.getItem("gn-display-name") || "") && myIcon()) {
    setProfileSet(true);
    finish();
    return;
  }
  stepSetup();
}

function stepSetup() {
  if (box) { box.remove(); box = null; }
  const el = open();
  const known = cleanName(localStorage.getItem("gn-display-name") || "") ||
    firstName(accountName(auth.currentUser));
  let icon = myIcon() || randomIcon();
  el.innerHTML =
    '<div class="wl-body wl-setup">' +
      '<h1 id="welcome-title" class="wl-title">Who\u2019s playing?</h1>' +
      '<div class="wl-me" id="wl-me" aria-hidden="true"></div>' +
      '<label class="sr-only" for="wl-name">Your name</label>' +
      '<input id="wl-name" class="wl-name" type="text" maxlength="16" autocomplete="nickname" placeholder="Your name">' +
      '<div id="wl-icons"></div>' +
      '<button type="button" class="btn btn-gold" id="wl-go">Let\u2019s go</button>' +
    "</div>";
  const me = el.querySelector("#wl-me");
  const input = el.querySelector("#wl-name");
  input.value = known;
  me.textContent = icon;
  mountPicker(el.querySelector("#wl-icons"), icon, function (next) {
    icon = next;
    me.textContent = icon;
  });
  const go = el.querySelector("#wl-go");
  let err = el.querySelector("#wl-error");
  if (!err) {
    err = document.createElement("p");
    err.className = "error";
    err.id = "wl-error";
    err.setAttribute("role", "alert");
    go.parentNode.insertBefore(err, go);
  }
  go.addEventListener("click", function () {
    const name = cleanName(input.value);
    if (!name) {
      err.textContent = "Add your name.";
      try { input.focus(); } catch (e) {}
      return;
    }
    go.disabled = true;
    err.textContent = "";
    setMyIcon(icon);
    setDisplayName(name);
    setProfileSet(true);
    finish();
  });
  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter") { event.preventDefault(); go.click(); }
  });
  if (!known) setTimeout(function () { try { input.focus(); } catch (e) {} }, 50);
}

async function start() {
  const done = !forced && loginChoice() && profileSet();
  if (done) { ready(); return; }
  /* Let a saved session load first so a signed-in phone never sees Login. */
  try {
    await Promise.race([auth.authStateReady ? auth.authStateReady() : Promise.resolve(), wait(2000)]);
  } catch (e) {}
  if (finished) return;
  if (signedIn()) {
    await afterAccount();
    return;
  }
  if (!forced && loginChoice() === "guest") {
    stepSetup();
    return;
  }
  let recover = "";
  try { recover = takeRecoverMessage(); } catch (e) { recover = ""; }
  const pending = pendingSignIn();
  if (pending && window.GnAuthDirect && window.GnAuthDirect.pendingStale(pending, Date.now())) {
    clearPendingSignIn();
    recover = recover || "Apple sign-in didn't finish. Try again, or play as a guest.";
  }
  stepLogin(recover);
}

start().catch(function () { ready(); });
setTimeout(ready, 4000);
