/* Firebase Auth for Game Night.
   Everyone still starts as an anonymous guest. Google and Apple link that
   guest with linkWithPopup. Installed iOS (standalone / fullscreen) falls
   back to redirect, because popups fail there. If the provider account
   already exists, we sign in to it and the stats module merges this
   phone's guest ledger into that account.

   Apple is fully wired and hidden until APPLE_SIGNIN_ENABLED is true.
   The Apple Developer key and the Firebase Apple provider are not ready. */
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  linkWithPopup,
  linkWithRedirect,
  getRedirectResult,
  signInWithCredential,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  OAuthProvider
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getDatabase, ref, set, onValue } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

export const APPLE_SIGNIN_ENABLED = false;

export const firebaseConfig = {
  apiKey: "AIzaSyA7pkTqVFu1QOGf8DPSHQKsWDIPeUm38kY",
  authDomain: "game-night-hub-sr.firebaseapp.com",
  databaseURL: "https://game-night-hub-sr-default-rtdb.firebaseio.com",
  projectId: "game-night-hub-sr",
  appId: "1:364430667607:web:3ca3a4ee880d5a86519812",
  messagingSenderId: "364430667607"
};

const NAME_KEY = "gn-display-name";

export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);

let signingOut = false;
const listeners = [];

export function cleanName(value) {
  return String(value || "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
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

function preferRedirect() {
  const ua = navigator.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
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

async function keepLocalName() {
  const user = auth.currentUser;
  if (!user) return;
  const local = readLocalName();
  const remote = cleanName(user.displayName || "");
  if (local && local !== remote) {
    try { await updateProfile(user, { displayName: local }); } catch (e) {}
    return;
  }
  if (!local && remote) writeLocalName(remote);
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
  const provider = which === "apple" ? appleProvider() : googleProvider();
  try {
    if (preferRedirect()) await linkWithRedirect(user, provider);
    else await linkWithPopup(user, provider);
  } catch (error) {
    const code = error && error.code;
    if (isExistingAccount(error)) await adoptExisting(error);
    else if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      await linkWithRedirect(auth.currentUser || user, provider);
    } else throw error;
  }
  await keepLocalName();
  notify();
  return snapshot();
}

export async function signOutGuest() {
  if (window.HubStats && window.HubStats.prepareReset) window.HubStats.prepareReset();
  signingOut = true;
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

getRedirectResult(auth).then(function () {
  return keepLocalName();
}).catch(function (error) {
  if (isExistingAccount(error)) return adoptExisting(error);
  return null;
}).then(function () {
  notify();
}).catch(function () {});

onAuthStateChanged(auth, function (user) {
  if (!user) {
    if (!signingOut) signInAnonymously(auth).catch(function () {});
    notify();
    return;
  }
  const local = readLocalName();
  const remote = cleanName(user.displayName || "");
  if (local && local !== remote) updateProfile(user, { displayName: local }).catch(function () {});
  else if (!local && remote) writeLocalName(remote);
  notify();
  if (window.HubStats && window.HubStats.onAuth) window.HubStats.onAuth(user);
});

window.HubAuth = {
  APPLE_SIGNIN_ENABLED: APPLE_SIGNIN_ENABLED,
  displayName: displayName,
  setDisplayName: setDisplayName,
  onUser: onUser,
  link: linkProvider,
  signOut: signOutGuest,
  ensureUser: ensureUser,
  snapshot: snapshot,
  auth: auth,
  db: db
};
