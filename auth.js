/* Firebase Auth for Game Night.
   Everyone still starts as an anonymous guest. Google and Apple link that
   guest with linkWithPopup on desktop and Android. If the provider account
   already exists, we sign in to it and the stats module merges this
   phone's guest ledger into that account.

   Apple is gated by APPLE_SIGNIN_ENABLED.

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
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  linkWithPopup,
  getRedirectResult,
  signInWithCredential,
  linkWithCredential,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  OAuthProvider,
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
let lastError = null;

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

export function snapshot() {
  const user = auth.currentUser;
  return {
    uid: user ? user.uid : "",
    anonymous: !user || !!user.isAnonymous,
    displayName: displayName(),
    icon: getIcon(),
    key: profileKey(),
    photoURL: user && !user.isAnonymous && user.photoURL ? user.photoURL : "",
    provider: providerId(user)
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
function startAnonymous() {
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

async function adoptExisting(error) {
  const credential = credentialFrom(error);
  if (!credential) throw error;
  if (window.HubStats && window.HubStats.armMerge) window.HubStats.armMerge();
  await signInWithCredential(auth, credential);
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
async function startDirect(which) {
  const rawNonce = randomHex(32);
  const state = randomHex(16);
  try {
    localStorage.setItem(APPLE_PENDING_KEY, JSON.stringify({ which: which, state: state, nonce: rawNonce, at: Date.now() }));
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

function readPending() {
  try {
    const raw = localStorage.getItem(APPLE_PENDING_KEY);
    localStorage.removeItem(APPLE_PENDING_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (!data || Date.now() - data.at > 15 * 60 * 1000) return null;
    if (!data.which) data.which = "apple";
    return data;
  } catch (e) { return null; }
}

function tokenNonce(idToken) {
  try {
    const part = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part + "===".slice((part.length + 3) % 4))).nonce || "";
  } catch (e) { return ""; }
}

function directCredential(which, idToken, rawNonce) {
  if (which === "google") return GoogleAuthProvider.credential(idToken);
  return new OAuthProvider("apple.com").credential({ idToken: idToken, rawNonce: rawNonce });
}

/* Back from Apple (#code=..&id_token=..&state=..) or Google
   (#state=..&id_token=..), or #error=... from either. */
async function finishDirect() {
  const hash = location.hash || "";
  if (!/[#&](id_token|error)=/.test(hash)) return false;
  const params = new URLSearchParams(hash.slice(1));
  try { history.replaceState(null, "", location.pathname + location.search + "#stats"); } catch (e) {}
  const pending = readPending();
  const which = pending ? pending.which : "apple";
  const providerError = params.get("error");
  if (providerError) {
    let fromWelcome = false;
    try {
      fromWelcome = localStorage.getItem(GO_HOME_KEY) === "1";
      localStorage.removeItem(GO_HOME_KEY);
    } catch (e) {}
    if (providerError === "user_cancelled_authorize" || providerError === "access_denied") {
      /* Backed out of Apple/Google from the welcome screen: back to it. */
      if (fromWelcome) location.replace("index.html");
      return true;
    }
    throw directError(which, providerError, "Sign-in said: " + providerError);
  }
  const idToken = params.get("id_token");
  if (!pending || !idToken || params.get("state") !== pending.state) {
    throw directError(which, "state-mismatch", "Sign-in came back without a matching request.");
  }
  if (which === "google" && tokenNonce(idToken) !== pending.nonce) {
    throw directError(which, "nonce-mismatch", "Google sign-in came back with the wrong nonce.");
  }
  const credential = directCredential(which, idToken, pending.nonce);
  await ensureUser();
  const user = auth.currentUser;
  if (user && user.isAnonymous) {
    try {
      await linkWithCredential(user, credential);
    } catch (error) {
      if (!isExistingAccount(error)) throw error;
      const again = (which === "google" ? GoogleAuthProvider : OAuthProvider).credentialFromError(error) ||
        directCredential(which, idToken, pending.nonce);
      if (window.HubStats && window.HubStats.armMerge) window.HubStats.armMerge();
      await signInWithCredential(auth, again);
    }
  } else {
    await signInWithCredential(auth, credential);
  }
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

export async function linkProvider(which) {
  if (which === "apple" && !APPLE_SIGNIN_ENABLED) {
    const error = new Error("Apple sign-in isn't turned on yet.");
    error.code = "auth/apple-disabled";
    throw error;
  }
  await ensureUser();
  const user = auth.currentUser;
  if (!user) throw new Error("No guest session.");
  if (!user.isAnonymous) {
    notify();
    return snapshot();
  }
  /* Google goes direct on any iPhone/iPad (tab or home screen); Apple goes
     direct in the home-screen app and uses the popup in a Safari tab. */
  if (which === "google" && isIOS()) return startDirect("google");
  if (which === "apple" && preferRedirect()) return startDirect("apple");
  const provider = which === "apple" ? appleProvider() : googleProvider();
  try {
    await linkWithPopup(user, provider);
  } catch (error) {
    const code = error && error.code;
    if (isExistingAccount(error)) await adoptExisting(error);
    else if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      return startDirect(which);
    } else throw error;
  }
  await keepLocalName();
  notify();
  return snapshot();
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
    return;
  }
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
    if (!signingOut) signInAnonymously(auth).catch(function () {});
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
  signOut: signOutGuest,
  ensureUser: ensureUser,
  takeLastError: takeLastError,
  snapshot: snapshot,
  auth: auth,
  db: db
};
