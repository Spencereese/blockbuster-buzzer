/* Firebase Auth for Game Night.
   Everyone still starts as an anonymous guest. Google and Apple link that
   guest with linkWithPopup on desktop and Android. If the provider account
   already exists, we sign in to it and the stats module merges this
   phone's guest ledger into that account.

   Apple is gated by APPLE_SIGNIN_ENABLED.

   Apple is always a single-use sign-in (signInWithPopup, or signInWithCredential
   with the raw nonce on the home-screen app), never link-then-retry. Apple's
   id_token carries a nonce claim, and Firebase can't hand the raw nonce back
   in the "already linked" error, so retrying with the credential taken from
   that error fails with auth/missing-or-invalid-nonce. A signed-in player adds
   Apple, Google or email from the profile (addProvider), which links on the
   same uid.

   Installed iOS apps can't use Firebase's redirect for Apple: the result is
   saved on game-night-hub-sr.firebaseapp.com, and Safari partitions that
   storage when getRedirectResult reads it back from github.io, so the
   sign-in "works" at Apple or Google but never lands here. So we talk to
   the provider directly and come back to profile.html on our own origin
   with an id_token in the URL fragment, then hand it to Firebase with
   linkWithCredential:
   - Apple, in the home-screen app: response_mode=fragment, no scopes,
     hashed nonce. The return URL is listed on the Apple Services ID.
   - Google, on any iPhone/iPad: OAuth id_token flow with the Firebase
     Web client, nonce checked here. The return URL must be an authorized
     redirect URI on that client in Google Cloud. */
import "./auth-direct.js";
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  linkWithPopup,
  getRedirectResult,
  signInWithPopup,
  signInWithCredential,
  linkWithCredential,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  OAuthProvider,
  EmailAuthProvider,
  connectAuthEmulator
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getDatabase, ref, set, get, update, onValue, connectDatabaseEmulator } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import { ICONS, validIcon, getIcon, saveIcon, guestId } from "./gn-icons.js";

export { ICONS, validIcon, guestId };

export const APPLE_SIGNIN_ENABLED = true;

export const firebaseConfig = {
  apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
  authDomain: "game-night-hub-sr.firebaseapp.com",
  databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
  projectId: "game-night-hub-sr",
  appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
  messagingSenderId: "364430667607"
};

const NAME_KEY = "gn-display-name";
const LOGIN_KEY = "gn-login";
const SETUP_KEY = "gn-profile-set";
const GO_HOME_KEY = "gn-welcome-go";
const APPLE_CLIENT_ID = "io.github.spencereese.gamenight.web";
const APPLE_RETURN_URL = "https://spencereese.github.io/blockbuster-buzzer/profile.html";
const APPLE_PENDING_KEY = "gn-apple-pending";
const REDIRECT_PENDING_KEY = "gn-redirect-pending";
const PENDING_LINK_KEY = "gn-pending-link";
const RETURN_VIEW_KEY = "gn-return-view";
const RECOVER_KEY = "gn-auth-recover";
const PENDING_MS = (window.GnAuthDirect && window.GnAuthDirect.PENDING_MS) || 20000;
const APPLE_FAIL_MSG = (window.GnAuthDirect && window.GnAuthDirect.FAIL_MSG) ||
  "Apple sign-in didn't finish. Try again, or play as a guest.";
let lastError = null;
let pendingWatch = 0;

export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);

/* Test-only: ?emu=1 on localhost points this tab at the local Firebase
   emulators. Ignored on any other host, so production never uses it. */
export const EMULATOR = (function () {
  try {
    const host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    if (new URLSearchParams(location.search).get("emu") === "1") sessionStorage.setItem("gn-emu", "1");
    return sessionStorage.getItem("gn-emu") === "1";
  } catch (e) {
    return false;
  }
})();
/* Email and password sign-in. The Email/Password provider is on for
   game-night-hub-sr (passwordless email link stays off). */
export const EMAIL_SIGNIN_ENABLED = true;
if (EMULATOR) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectDatabaseEmulator(db, "127.0.0.1", 9000);
}

let signingOut = false;
const listeners = [];

export function cleanName(value) {
  return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}

/* "Spencer Reese" -> "Spencer". Not for an email-looking display name. */
export function firstName(full) {
  const text = cleanName(full);
  if (!text || text.indexOf("@") !== -1) return "";
  return cleanName(text.split(" ")[0]);
}

/* The name the provider gave us: the profile's own, else any linked provider's
   (a freshly linked guest can have only the second). */
export function accountName(user) {
  if (!user || user.isAnonymous) return "";
  const own = cleanName(user.displayName || "");
  if (own) return own;
  const data = user.providerData || [];
  for (let i = 0; i < data.length; i += 1) {
    const name = cleanName(data[i] && data[i].displayName || "");
    if (name) return name;
  }
  return "";
}

/* How this phone got past the welcome screen: "account", "guest", or "". */
export function loginChoice() {
  try {
    const v = localStorage.getItem(LOGIN_KEY) || "";
    return v === "account" || v === "guest" ? v : "";
  } catch (e) { return ""; }
}

export function setLoginChoice(value) {
  try {
    if (value) localStorage.setItem(LOGIN_KEY, value);
    else localStorage.removeItem(LOGIN_KEY);
  } catch (e) {}
}

export function profileSet() {
  try { return localStorage.getItem(SETUP_KEY) === "1"; } catch (e) { return false; }
}

export function setProfileSet(on) {
  try {
    if (on) localStorage.setItem(SETUP_KEY, "1");
    else localStorage.removeItem(SETUP_KEY);
  } catch (e) {}
}

/* Who to attach stats and achievements to: the account when signed in,
   otherwise this device's guest id. */
export function profileKey() {
  const user = auth.currentUser;
  if (user && !user.isAnonymous) return "uid:" + user.uid;
  return "guest:" + guestId();
}

export function myIcon() {
  return getIcon();
}

/* Keys for a players/{uid} record: { icon } when this player picked one. */
export function iconField() {
  const icon = getIcon();
  return icon ? { icon: icon } : {};
}

export function setMyIcon(value) {
  const icon = saveIcon(value);
  pushProfile();
  return icon;
}

/* The signed-in player's profile lives at users/{uid}/profile = { name, icon }.
   Guests keep theirs only on this device. A saved profile fills in whatever
   this phone is missing; what this phone has fills in whatever the profile is
   missing. A permission error (rules not deployed yet) is fine: local wins. */
let profileSync = { uid: "", promise: null };
let pushTimer = 0;

export function syncProfile(preferRemote) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return Promise.resolve(false);
  if (profileSync.uid === user.uid && profileSync.promise) return profileSync.promise;
  const uid = user.uid;
  const run = (async function () {
    let remote = null;
    try {
      const snap = await get(ref(db, "users/" + uid + "/profile"));
      remote = snap.exists() ? snap.val() : null;
    } catch (e) {
      return false;
    }
    remote = remote && typeof remote === "object" ? remote : {};
    const remoteName = cleanName(remote.name || "");
    const remoteIcon = validIcon(remote.icon || "");
    /* Fresh sign-in: what the account saved beats what this phone had as a guest. */
    if (remoteName && (preferRemote || !readLocalName())) writeLocalName(remoteName);
    if (remoteIcon && (preferRemote || !getIcon())) saveIcon(remoteIcon);
    const name = readLocalName();
    const icon = getIcon();
    const patch = {};
    if (name && name !== remoteName) patch.name = name;
    if (icon && icon !== remoteIcon) patch.icon = icon;
    if (Object.keys(patch).length) {
      try { await update(ref(db, "users/" + uid + "/profile"), patch); } catch (e) {}
    }
    notify();
    return true;
  })();
  profileSync = { uid: uid, promise: run };
  return run;
}

export function pushProfile() {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(function () {
    const patch = {};
    const name = readLocalName();
    const icon = getIcon();
    if (name) patch.name = name;
    if (icon) patch.icon = icon;
    if (Object.keys(patch).length) update(ref(db, "users/" + user.uid + "/profile"), patch).catch(function () {});
  }, 300);
}

function readLocalName() {
  try { return cleanName(localStorage.getItem(NAME_KEY) || ""); }
  catch (e) { return ""; }
}

function writeLocalName(name) {
  try {
    if (name) localStorage.setItem(NAME_KEY, name);
    else localStorage.removeItem(NAME_KEY);
  } catch (e) {}
}

export function displayName() {
  return readLocalName();
}

export function setDisplayName(name) {
  const next = cleanName(name);
  writeLocalName(next);
  const user = auth.currentUser;
  let pending = Promise.resolve();
  if (user && cleanName(user.displayName || "") !== next && next) {
    pending = updateProfile(user, { displayName: next }).catch(function () {});
  }
  notify();
  pushProfile();
  return pending;
}

function providerId(user) {
  if (!user || user.isAnonymous) return "";
  const data = user.providerData || [];
  for (let i = 0; i < data.length; i += 1) {
    if (data[i] && (data[i].providerId === "google.com" || data[i].providerId === "apple.com")) {
      return data[i].providerId;
    }
  }
  return data[0] && data[0].providerId || "";
}

function providerIds(user) {
  if (!user || user.isAnonymous) return [];
  return (user.providerData || []).map(function (p) { return p && p.providerId; }).filter(Boolean);
}

function emailOf(user) {
  const data = user && !user.isAnonymous ? user.providerData || [] : [];
  for (let i = 0; i < data.length; i += 1) {
    if (data[i] && data[i].providerId === "password" && data[i].email) return data[i].email;
  }
  return "";
}

export function snapshot() {
  const user = auth.currentUser;
  return {
    uid: user ? user.uid : "",
    anonymous: !user || !!user.isAnonymous,
    displayName: displayName(),
    icon: getIcon(),
    key: profileKey(),
    photoURL: user && !user.isAnonymous && user.photoURL ? user.photoURL : "",
    provider: providerId(user),
    providers: providerIds(user),
    email: emailOf(user)
  };
}

function notify() {
  const snap = snapshot();
  listeners.forEach(function (fn) {
    try { fn(snap); } catch (e) {}
  });
  try { window.dispatchEvent(new CustomEvent("gn-auth", { detail: snap })); } catch (e) {}
}

export function onUser(fn) {
  listeners.push(fn);
  try { fn(snapshot()); } catch (e) {}
  return function () {
    const at = listeners.indexOf(fn);
    if (at !== -1) listeners.splice(at, 1);
  };
}

export function currentUser() {
  return auth.currentUser;
}

export function ensureUser() {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  /* Wait for Firebase to restore a saved account first. Signing in
     anonymously before that finishes replaces a signed-in player with a
     brand-new guest. */
  const restored = typeof auth.authStateReady === "function" ? auth.authStateReady().catch(function () {}) : Promise.resolve();
  return restored.then(function () {
    return auth.currentUser || startAnonymous();
  });
}
let anonPending = null;
function startAnonymous() {
  if (anonPending) return anonPending;
  anonPending = startAnonymousOnce().then(function (u) { anonPending = null; return u; }, function (e) { anonPending = null; throw e; });
  return anonPending;
}
function startAnonymousOnce() {
  return new Promise(function (resolve, reject) {
    let settled = false;
    const unsub = onAuthStateChanged(auth, function (user) {
      if (!user || settled) return;
      settled = true;
      unsub();
      resolve(user);
    }, function (error) {
      if (settled) return;
      settled = true;
      try { unsub(); } catch (e) {}
      reject(error);
    });
    signInAnonymously(auth).catch(function (error) {
      setTimeout(function () {
        if (settled) return;
        if (auth.currentUser) {
          settled = true;
          try { unsub(); } catch (e) {}
          resolve(auth.currentUser);
          return;
        }
        settled = true;
        try { unsub(); } catch (e) {}
        reject(error);
      }, 1200);
    });
  });
}

function isIOS() {
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function preferRedirect() {
  const ios = isIOS();
  const standalone = navigator.standalone === true ||
    (window.matchMedia && (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches
    ));
  return ios && standalone;
}

function googleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

function appleProvider() {
  const provider = new OAuthProvider("apple.com");
  provider.addScope("email");
  provider.addScope("name");
  return provider;
}

function credentialFrom(error) {
  return GoogleAuthProvider.credentialFromError(error) || OAuthProvider.credentialFromError(error);
}

function isExistingAccount(error) {
  const code = error && error.code;
  return code === "auth/credential-already-in-use" ||
    code === "auth/email-already-in-use" ||
    code === "auth/account-exists-with-different-credential";
}

/* This email already belongs to an account that signs in another way. The
   provider's credential is kept until the player signs in with the other
   method, then it is linked to that account instead of making a second one. */
function isDifferentCredential(error) {
  return !!error && error.code === "auth/account-exists-with-different-credential";
}

function savePendingLink(error) {
  const credential = credentialFrom(error);
  if (!credential || typeof credential.toJSON !== "function") return;
  try { localStorage.setItem(PENDING_LINK_KEY, JSON.stringify({ at: Date.now(), credential: credential.toJSON() })); } catch (e) {}
}

async function applyPendingLink(user) {
  let saved = null;
  try {
    const raw = localStorage.getItem(PENDING_LINK_KEY);
    if (!raw) return;
    localStorage.removeItem(PENDING_LINK_KEY);
    saved = JSON.parse(raw);
  } catch (e) { return; }
  if (!saved || !saved.credential || Date.now() - saved.at > 15 * 60 * 1000) return;
  if (!user || user.isAnonymous || providerIds(user).indexOf(saved.credential.providerId) !== -1) return;
  try {
    await linkWithCredential(user, OAuthProvider.credentialFromJSON(saved.credential));
    notify();
  } catch (e) {}
}

function armMerge() {
  if (window.HubStats && window.HubStats.armMerge) window.HubStats.armMerge();
}

function disarmMerge() {
  try { sessionStorage.removeItem("gn-stats-merge"); } catch (e) {}
}

async function adoptExisting(error) {
  if (isDifferentCredential(error)) {
    savePendingLink(error);
    throw error;
  }
  const credential = credentialFrom(error);
  if (!credential) throw error;
  armMerge();
  try {
    await signInWithCredential(auth, credential);
  } catch (e) {
    disarmMerge();
    throw e;
  }
}

function randomHex(bytes) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return Array.from(data, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}

const GOOGLE_CLIENT_ID = "364430667607-io5pgvk0spe2nfab31bdrqjfde848i8m.apps.googleusercontent.com";

function directError(which, code, message) {
  const error = new Error(message);
  error.code = "auth/" + which + "-" + code;
  return error;
}

/* Leave for Apple or Google. Returns a promise that never settles: the page
   navigates away and finishDirect() picks the answer up on profile.html. */
async function startDirect(which, mode) {
  const rawNonce = randomHex(32);
  const state = randomHex(16);
  try {
    localStorage.setItem(APPLE_PENDING_KEY, JSON.stringify({ which: which, mode: mode || "", state: state, nonce: rawNonce, at: Date.now() }));
    if (mode === "link") localStorage.setItem(RETURN_VIEW_KEY, "profile");
  } catch (e) {
    const error = new Error("Storage is blocked.");
    error.code = "auth/web-storage-unsupported";
    throw error;
  }
  let url;
  if (which === "google") {
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: APPLE_RETURN_URL,
      response_type: "id_token",
      scope: "openid email profile",
      prompt: "select_account",
      state: state,
      nonce: rawNonce
    }).toString();
  } else {
    url = "https://appleid.apple.com/auth/authorize?" + new URLSearchParams({
      client_id: APPLE_CLIENT_ID,
      redirect_uri: APPLE_RETURN_URL,
      response_type: "code id_token",
      response_mode: "fragment",
      state: state,
      nonce: await sha256Hex(rawNonce)
    }).toString();
  }
  location.assign(url);
  return new Promise(function () {});
}

function peekPending() {
  try {
    const raw = localStorage.getItem(APPLE_PENDING_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (!data) return null;
    if (!data.which) data.which = "apple";
    return data;
  } catch (e) { return null; }
}

function clearPending() {
  try { localStorage.removeItem(APPLE_PENDING_KEY); } catch (e) {}
}

function pendingTooOld(pending) {
  return !pending || Date.now() - pending.at > 15 * 60 * 1000;
}

function parseDirectReturn() {
  if (window.GnAuthDirect && window.GnAuthDirect.parseReturn) {
    return window.GnAuthDirect.parseReturn(location.hash, location.search);
  }
  const hash = location.hash || "";
  const search = location.search || "";
  const raw = (hash.charAt(0) === "#" ? hash.slice(1) : hash) || (search.charAt(0) === "?" ? search.slice(1) : search);
  const params = new URLSearchParams(raw);
  const error = params.get("error") || "";
  const idToken = params.get("id_token") || "";
  return {
    present: !!(error || idToken || params.get("code")),
    error: error,
    idToken: idToken,
    state: params.get("state") || "",
    cancelled: error === "user_cancelled_authorize" || error === "access_denied",
    missingToken: !error && !idToken && !!(params.get("code") || params.get("state"))
  };
}

function unfinishedError(which) {
  return directError(which || "apple", "unfinished", APPLE_FAIL_MSG);
}

function saveRecover(message) {
  try { sessionStorage.setItem(RECOVER_KEY, message || APPLE_FAIL_MSG); } catch (e) {}
}

function goWelcome(message) {
  saveRecover(message);
  try { localStorage.removeItem(GO_HOME_KEY); } catch (e) {}
  const here = location.pathname.split("/").pop() || "";
  if (here === "index.html" || here === "") {
    try { window.dispatchEvent(new CustomEvent("gn-auth-recover", { detail: message || APPLE_FAIL_MSG })); } catch (e) {}
    return;
  }
  location.replace("index.html?welcome=1");
}

function onProfilePage() {
  const here = (location.pathname.split("/").pop() || "").toLowerCase();
  return here === "profile.html";
}

function abandonPending(pending) {
  const which = pending && pending.which || "apple";
  clearPending();
  const error = unfinishedError(which);
  reportError(error);
  if (onProfilePage()) {
    try { history.replaceState(null, "", location.pathname + location.search + "#stats"); } catch (e) {}
    return;
  }
  if (loginChoice() && profileSet()) return;
  goWelcome(APPLE_FAIL_MSG);
}

function watchPending() {
  clearTimeout(pendingWatch);
  const pending = peekPending();
  if (!pending) return;
  const parsed = parseDirectReturn();
  if (parsed.present) return;
  const wait = Math.max(0, PENDING_MS - (Date.now() - pending.at));
  pendingWatch = setTimeout(function () {
    const still = peekPending();
    if (!still) return;
    if (parseDirectReturn().present) return;
    abandonPending(still);
  }, wait);
}

function tokenNonce(idToken) {
  try {
    const part = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part + "===".slice((part.length + 3) % 4))).nonce || "";
  } catch (e) { return ""; }
}

function directCredential(which, idToken, rawNonce) {
  /* Both id_tokens carry the nonce we sent, so Firebase needs the raw nonce
     with them. GoogleAuthProvider.credential() has no place for it. */
  return new OAuthProvider(which === "google" ? "google.com" : "apple.com").credential({ idToken: idToken, rawNonce: rawNonce });
}

/* Back from Apple (#code=..&id_token=..&state=..) or Google
   (#state=..&id_token=..), or #error=... from either. Query returns
   are accepted too, in case a hop rewrote the fragment. */
async function finishDirect() {
  const parsed = parseDirectReturn();
  if (!parsed.present) return false;
  const pending = peekPending();
  const which = pending ? pending.which : "apple";
  const cleanUrl = location.pathname + location.search + (pending && pending.mode === "link" ? "" : "#stats");
  function dropReturn() {
    clearPending();
    try { history.replaceState(null, "", cleanUrl); } catch (e) {}
  }
  if (parsed.error) {
    dropReturn();
    let fromWelcome = false;
    try {
      fromWelcome = localStorage.getItem(GO_HOME_KEY) === "1";
      localStorage.removeItem(GO_HOME_KEY);
    } catch (e) {}
    if (parsed.cancelled) {
      /* Backed out of Apple/Google: land on a usable screen. */
      if (fromWelcome) location.replace("index.html?welcome=1");
      return true;
    }
    throw unfinishedError(which);
  }
  const idToken = parsed.idToken;
  if (!pending || pendingTooOld(pending) || !idToken || parsed.state !== pending.state) {
    dropReturn();
    throw unfinishedError(which);
  }
  if (which === "google" && tokenNonce(idToken) !== pending.nonce) {
    dropReturn();
    throw unfinishedError(which);
  }
  const credential = directCredential(which, idToken, pending.nonce);
  await ensureUser();
  const user = auth.currentUser;
  if (pending.mode === "link" && user && !user.isAnonymous) {
    /* Adding a sign-in method to the signed-in account: same uid. */
    await linkWithCredential(user, credential);
  } else if (!user || user.isAnonymous) {
    /* One use of the token, with the raw nonce this page made. Linking first
       and retrying after an "already linked" error would reuse a token the
       backend has already seen. */
    armMerge();
    try {
      await signInWithCredential(auth, credential);
    } catch (error) {
      disarmMerge();
      if (isDifferentCredential(error)) savePendingLink(error);
      throw error;
    }
  } else {
    await signInWithCredential(auth, credential);
  }
  dropReturn();
  await keepLocalName();
  /* Signed in from the welcome screen: carry on to Home instead of Stats. */
  try {
    if (localStorage.getItem(GO_HOME_KEY) === "1") {
      localStorage.removeItem(GO_HOME_KEY);
      location.replace("index.html");
    }
  } catch (e) {}
  return true;
}

export function takeLastError() {
  const error = lastError;
  lastError = null;
  return error;
}

function reportError(error) {
  lastError = error || null;
  try { window.dispatchEvent(new CustomEvent("gn-auth-error", { detail: error })); } catch (e) {}
}

/* After any sign-in: saved profile first (it is what the player chose), then
   the provider's first name for whatever is still blank, then push the result
   up so the next phone gets it. Apple only sends the name on a first sign-in,
   so this is where it is saved. */
async function adoptAccount(user) {
  profileSync = { uid: "", promise: null };
  try { await syncProfile(true); } catch (e) {}
  if (!readLocalName()) {
    const first = firstName(accountName(user));
    if (first) {
      writeLocalName(first);
      notify();
    }
  }
  pushProfile();
}

async function keepLocalName() {
  const user = auth.currentUser;
  if (!user) return;
  if (!user.isAnonymous) setLoginChoice("account");
  const local = readLocalName();
  if (local && local !== cleanName(user.displayName || "")) {
    try { await updateProfile(user, { displayName: local }); } catch (e) {}
  }
  if (!user.isAnonymous) await adoptAccount(user);
}

function appleOff() {
  const error = new Error("Apple sign-in isn't turned on yet.");
  error.code = "auth/apple-disabled";
  return error;
}

function isPopupTrouble(code) {
  return code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment";
}

/* Apple, signing in. One use of the Apple token: signInWithPopup on desktop,
   Android and iPhone Safari tabs; straight to Apple and back on the
   home-screen app. No nonce is made here for the popup: Firebase handles it. */
async function signInApple() {
  if (preferRedirect()) return startDirect("apple", "signin");
  armMerge();
  try {
    await signInWithPopup(auth, appleProvider());
  } catch (error) {
    disarmMerge();
    if (isPopupTrouble(error && error.code)) return startDirect("apple", "signin");
    if (isDifferentCredential(error)) savePendingLink(error);
    throw error;
  }
  await keepLocalName();
  notify();
  return snapshot();
}

/* Sign in with Google or Apple (and, for a guest, keep this phone's stats). */
export async function linkProvider(which) {
  if (which === "apple" && !APPLE_SIGNIN_ENABLED) throw appleOff();
  await ensureUser();
  const user = auth.currentUser;
  if (!user) throw new Error("No guest session.");
  if (!user.isAnonymous) {
    notify();
    return snapshot();
  }
  if (which === "apple") return signInApple();
  /* Google goes direct on any iPhone/iPad (tab or home screen). */
  if (which === "google" && isIOS()) return startDirect("google");
  try {
    await linkWithPopup(user, googleProvider());
  } catch (error) {
    if (isPopupTrouble(error && error.code)) return startDirect("google");
    if (isExistingAccount(error)) await adoptExisting(error);
    else throw error;
  }
  await keepLocalName();
  notify();
  return snapshot();
}

/* Signed in: add Google, Apple or email to this same account (same uid). */
export async function addProvider(which) {
  if (which === "apple" && !APPLE_SIGNIN_ENABLED) throw appleOff();
  await ensureUser();
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return linkProvider(which);
  const id = which === "apple" ? "apple.com" : "google.com";
  if (providerIds(user).indexOf(id) !== -1) return snapshot();
  const direct = which === "google" ? isIOS() : preferRedirect();
  if (direct) return startDirect(which, "link");
  try {
    await linkWithPopup(user, which === "apple" ? appleProvider() : googleProvider());
  } catch (error) {
    if (isPopupTrouble(error && error.code)) return startDirect(which, "link");
    throw error;
  }
  await keepLocalName();
  notify();
  return snapshot();
}

function cleanEmail(email) {
  return String(email || "").trim();
}

/* Email and password. A guest who creates an account keeps their uid. */
export async function emailCreate(email, password) {
  await ensureUser();
  const user = auth.currentUser;
  if (!user) throw new Error("No guest session.");
  await linkWithCredential(user, EmailAuthProvider.credential(cleanEmail(email), String(password || "")));
  await keepLocalName();
  notify();
  return snapshot();
}

export async function emailSignIn(email, password) {
  await ensureUser();
  const guest = !!(auth.currentUser && auth.currentUser.isAnonymous);
  if (guest) armMerge();
  try {
    await signInWithEmailAndPassword(auth, cleanEmail(email), String(password || ""));
  } catch (error) {
    if (guest) disarmMerge();
    throw error;
  }
  await keepLocalName();
  notify();
  return snapshot();
}

export function emailReset(email) {
  return sendPasswordResetEmail(auth, cleanEmail(email));
}

/* Short, plain text for a sign-in error. "" means say nothing (they backed out). */
export function signInMessage(error) {
  const code = String(error && error.code || "").replace(/^auth\//, "");
  if (code === "popup-closed-by-user" || code === "cancelled-popup-request") return "";
  if (!navigator.onLine || code === "network-request-failed") return "You're offline.";
  const known = {
    "invalid-email": "Check the email.",
    "missing-email": "Enter your email.",
    "missing-password": "Enter a password.",
    "invalid-credential": "Wrong email or password.",
    "wrong-password": "Wrong email or password.",
    "user-not-found": "Wrong email or password.",
    "email-already-in-use": "That email already has an account.",
    "weak-password": "Use 6 or more characters.",
    "too-many-requests": "Too many tries. Wait a bit.",
    "operation-not-allowed": "That sign-in isn't turned on yet.",
    "credential-already-in-use": "That one is on another account.",
    "account-exists-with-different-credential": "That email has an account. Sign in with it first.",
    "requires-recent-login": "Sign in again first.",
    "provider-already-linked": ""
  };
  if (Object.prototype.hasOwnProperty.call(known, code)) return known[code];
  if (code === "redirect-lost") return "Sign-in didn't come back to the app. Try again.";
  if (code === "apple-unfinished" || code === "google-unfinished" ||
      code === "apple-state-mismatch" || code === "google-state-mismatch" ||
      code === "apple-nonce-mismatch" || code === "google-nonce-mismatch") {
    return APPLE_FAIL_MSG;
  }
  if (code.indexOf("apple-") === 0 || code.indexOf("google-") === 0) return APPLE_FAIL_MSG;
  return "Couldn't sign in. Try again." + (code ? " (" + code + ")" : "");
}

export function takeRecoverMessage() {
  try {
    const text = sessionStorage.getItem(RECOVER_KEY) || "";
    sessionStorage.removeItem(RECOVER_KEY);
    return text;
  } catch (e) { return ""; }
}

export function pendingSignIn() {
  return peekPending();
}

export function clearPendingSignIn() {
  clearPending();
  clearTimeout(pendingWatch);
}

export async function signOutGuest() {
  if (window.HubStats && window.HubStats.prepareReset) window.HubStats.prepareReset();
  signingOut = true;
  setLoginChoice("");
  profileSync = { uid: "", promise: null };
  try {
    await signOut(auth);
    await signInAnonymously(auth);
  } finally {
    signingOut = false;
  }
  notify();
  return snapshot();
}

export function pushDevice(uid, deviceId, payload) {
  return set(ref(db, "users/" + uid + "/stats/devices/" + deviceId), payload);
}

export function watchDevices(uid, fn) {
  return onValue(ref(db, "users/" + uid + "/stats/devices"), function (snap) {
    fn(snap.val() || {});
  }, function () {
    fn(null);
  });
}

function takeRedirectPending() {
  try {
    const which = sessionStorage.getItem(REDIRECT_PENDING_KEY);
    sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    return which || "";
  } catch (e) { return ""; }
}

(async function settleReturn() {
  try {
    if (await finishDirect()) return;
  } catch (error) {
    reportError(error);
    if (!onProfilePage()) goWelcome(signInMessage(error) || APPLE_FAIL_MSG);
    return;
  }
  watchPending();
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") watchPending();
  });
  window.addEventListener("focus", watchPending);
  window.addEventListener("pageshow", watchPending);
  const pending = takeRedirectPending();
  try {
    const result = await getRedirectResult(auth);
    if (result) await keepLocalName();
    else if (pending && (!auth.currentUser || auth.currentUser.isAnonymous)) {
      /* Came back from a redirect but Firebase never saw the result. */
      const error = new Error("Sign-in didn't come back to the app.");
      error.code = "auth/redirect-lost";
      reportError(error);
    }
  } catch (error) {
    if (isExistingAccount(error)) {
      try { await adoptExisting(error); } catch (e) { reportError(e); }
    } else reportError(error);
  }
})().catch(function (error) { reportError(error); }).then(function () { notify(); });

onAuthStateChanged(auth, function (user) {
  if (!user) {
    if (!signingOut) startAnonymous().catch(function () {});
    notify();
    return;
  }
  const local = readLocalName();
  const remote = accountName(user);
  if (local && local !== cleanName(user.displayName || "")) updateProfile(user, { displayName: local }).catch(function () {});
  if (!user.isAnonymous) {
    if (loginChoice() !== "account") setLoginChoice("account");
    if (local) syncProfile();
    else adoptAccount(user).catch(function () {});
    applyPendingLink(user);
  } else if (!local && remote) writeLocalName(firstName(remote));
  notify();
  if (window.HubStats && window.HubStats.onAuth) window.HubStats.onAuth(user);
});

window.HubAuth = {
  APPLE_SIGNIN_ENABLED: APPLE_SIGNIN_ENABLED,
  displayName: displayName,
  setDisplayName: setDisplayName,
  icon: myIcon,
  setIcon: setMyIcon,
  guestId: guestId,
  profileKey: profileKey,
  onUser: onUser,
  link: linkProvider,
  add: addProvider,
  emailCreate: emailCreate,
  emailSignIn: emailSignIn,
  emailReset: emailReset,
  signInMessage: signInMessage,
  signOut: signOutGuest,
  ensureUser: ensureUser,
  takeLastError: takeLastError,
  takeRecoverMessage: takeRecoverMessage,
  pendingSignIn: pendingSignIn,
  clearPendingSignIn: clearPendingSignIn,
  snapshot: snapshot,
  auth: auth,
  db: db
};
