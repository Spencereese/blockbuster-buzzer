/* Google Cast Web Sender: the "Cast" button next to "Show on TV".

   Works in Chrome on Android and desktop (the Cast Web Sender SDK does
   not run on iPhone browsers; the iPhone app will carry its own Cast
   button). Tapping Cast opens Chrome's device picker and launches our
   Custom Web Receiver (cast-receiver.html), which shows the normal TV page.
   That TV page opens its own room and the receiver sends its code back
   here as { type: "tv-room", code }. The caller then pairs it exactly like
   a typed TV code (quickhost.js pairTv), so rules and TV logic are
   unchanged.

   CAST_APP_ID is the Custom Receiver "Game Night" registered in the Cast
   SDK Developer Console on Spencer's personal Google account (receiver URL
   .../cast-receiver.html). Until it's published there, it only launches on
   Cast devices registered as test devices in that console. Same ID goes in
   ios/project.yml (GN_CAST_APP_ID). A non-ID value hides the button. A
   localStorage "gn-cast-app-id" value overrides it on one device (testing). */

export const CAST_APP_ID = "1FD547EE";
/* Keep in sync with NAMESPACE in cast-receiver.html. */
export const NAMESPACE = "urn:x-cast:io.github.spencereese.gamenight";
const SDK = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";

function appId() {
  let id = CAST_APP_ID;
  try {
    const own = localStorage.getItem("gn-cast-app-id");
    if (own && /^[A-Z0-9]{6,12}$/.test(own)) id = own;
  } catch (e) {}
  return /^[A-Z0-9]{6,12}$/.test(id) ? id : "";
}

/* Chrome on Android or desktop only. iOS browsers all lack the SDK. */
export function castPossible() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return false;
  if (!window.chrome || !/Chrome\//.test(ua) || /Edg\/|OPR\//.test(ua)) return false;
  return !!appId();
}

let ready = null;
/* Resolves true once the SDK is loaded and set up, false if it can't be. */
export function castReady() {
  if (ready) return ready;
  ready = new Promise((resolve) => {
    if (!castPossible()) { resolve(false); return; }
    const done = (ok) => {
      if (!ok || !window.cast || !window.cast.framework || !window.chrome || !window.chrome.cast) { resolve(false); return; }
      try {
        window.cast.framework.CastContext.getInstance().setOptions({
          receiverApplicationId: appId(),
          autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
        });
        resolve(true);
      } catch (e) { resolve(false); }
    };
    if (window.cast && window.cast.framework) { done(true); return; }
    const prev = window.__onGCastApiAvailable;
    window.__onGCastApiAvailable = (ok) => {
      if (typeof prev === "function") { try { prev(ok); } catch (e) {} }
      done(ok);
    };
    const s = document.createElement("script");
    s.src = SDK;
    s.async = true;
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
    setTimeout(() => resolve(false), 15000);
  });
  return ready;
}

/* Start (or reuse) a Cast session and wait for the TV's room code. */
export async function castForCode(timeoutMs = 30000) {
  if (!(await castReady())) throw new Error("Cast isn't available in this browser.");
  const ctx = window.cast.framework.CastContext.getInstance();
  let session = ctx.getCurrentSession();
  if (!session) {
    try { await ctx.requestSession(); } catch (e) {
      if (e === "cancel" || (e && e.code === "cancel")) throw Object.assign(new Error(""), { cancelled: true });
      throw new Error("Couldn't start casting. Try again.");
    }
    session = ctx.getCurrentSession();
  }
  if (!session) throw new Error("Couldn't start casting. Try again.");
  return new Promise((resolve, reject) => {
    let settled = false;
    const listener = (ns, raw) => {
      let msg = raw;
      if (typeof raw === "string") { try { msg = JSON.parse(raw); } catch (e) { msg = null; } }
      if (!msg || msg.type !== "tv-room" || !/^[A-Z]{4}$/.test(msg.code || "") || settled) return;
      settled = true;
      try { session.removeMessageListener(NAMESPACE, listener); } catch (e) {}
      resolve(msg.code);
    };
    session.addMessageListener(NAMESPACE, listener);
    const hello = () => { if (!settled) Promise.resolve(session.sendMessage(NAMESPACE, { type: "hello" })).catch(() => {}); };
    hello();
    const again = setInterval(hello, 3000);
    setTimeout(() => {
      clearInterval(again);
      if (settled) return;
      settled = true;
      try { session.removeMessageListener(NAMESPACE, listener); } catch (e) {}
      reject(new Error("The TV didn't answer. Try Cast again."));
    }, timeoutMs);
    const stop = setInterval(() => { if (settled) { clearInterval(again); clearInterval(stop); } }, 500);
  });
}
