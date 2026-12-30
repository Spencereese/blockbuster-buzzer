/* Registers the service worker and reloads once when an update takes control.
   A session flag stops a second reload in the same handoff. After that reload
   a short "Updated" toast is shown. */
(function () {
  var KEY = "bb-hub-sw-reload";
  var current = document.currentScript;
  var swUrl = current && current.src ? new URL("sw.js", current.src).href : "sw.js";

  function injectToastStyle() {
    if (document.getElementById("bb-toast-style")) return;
    var style = document.createElement("style");
    style.id = "bb-toast-style";
    style.textContent = "#update-toast{position:fixed;left:50%;bottom:calc(18px + var(--safe-bottom, env(safe-area-inset-bottom, 0px)));transform:translateX(-50%);z-index:80;background:var(--accent);color:var(--accent-ink);font:800 13px/1 var(--display);letter-spacing:.14em;text-transform:uppercase;padding:12px 18px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.35)}";
    document.head.appendChild(style);
  }

  function showUpdated() {
    function mount() {
      if (!document.body || document.getElementById("update-toast")) return;
      injectToastStyle();
      var el = document.createElement("div");
      el.id = "update-toast";
      el.setAttribute("role", "status");
      el.textContent = "Updated";
      document.body.appendChild(el);
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 2200);
    }
    if (document.body) mount();
    else document.addEventListener("DOMContentLoaded", mount);
  }

  function stripUpdateParam() {
    try {
      var url = new URL(location.href);
      if (url.searchParams.get("__bb") !== "1") return false;
      url.searchParams.delete("__bb");
      var qs = url.searchParams.toString();
      history.replaceState(null, "", url.pathname + (qs ? "?" + qs : "") + url.hash);
      return true;
    } catch (e) {
      return false;
    }
  }

  if (stripUpdateParam() || sessionStorage.getItem(KEY) === "reload") {
    sessionStorage.setItem(KEY, "done");
    showUpdated();
    setTimeout(function () {
      if (sessionStorage.getItem(KEY) === "done") sessionStorage.removeItem(KEY);
    }, 4000);
  }

  if (!("serviceWorker" in navigator)) return;

  var hadController = !!navigator.serviceWorker.controller;
  var reloading = false;

  function authReturnPending() {
    var hash = location.hash || "";
    var search = location.search || "";
    return /[#?&](id_token|error|code)=/.test(hash) || /[?&](id_token|error|code)=/.test(search);
  }

  function reloadOnce() {
    var flag = sessionStorage.getItem(KEY);
    if (reloading || flag === "reload" || flag === "done") return;
    if (authReturnPending()) return;
    reloading = true;
    sessionStorage.setItem(KEY, "reload");
    location.reload();
  }

  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (!hadController) {
      hadController = true;
      return;
    }
    reloadOnce();
  });

  navigator.serviceWorker.addEventListener("message", function (event) {
    var data = event.data || {};
    if (data.type === "ping" && event.ports && event.ports[0]) {
      event.ports[0].postMessage("pong");
    }
  });

  window.addEventListener("load", function () {
    var opts = { updateViaCache: "none" };
    navigator.serviceWorker.register(swUrl, opts).then(function (reg) {
      reg.update();
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") reg.update();
      });
    }).catch(function () {
      navigator.serviceWorker.register(swUrl).catch(function () {});
    });
  });
})();
