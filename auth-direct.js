/* Parse Apple/Google fragment returns and decide when a pending
   home-screen sign-in is stale. Loaded as a classic script so tools/
   can exercise it without Firebase. */
(function (root) {
  var PENDING_MS = 20000;
  var FAIL_MSG = "Apple sign-in didn't finish. Try again, or play as a guest.";

  function decode(value) {
    try { return decodeURIComponent(String(value || "").replace(/\+/g, " ")); }
    catch (e) { return String(value || ""); }
  }

  function paramsFrom(hash, search) {
    var h = String(hash || "");
    if (h.charAt(0) === "#") h = h.slice(1);
    var q = String(search || "");
    if (q.charAt(0) === "?") q = q.slice(1);
    var raw = h || q;
    var out = {};
    if (!raw) return out;
    raw.split("&").forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf("=");
      var key = decode(eq === -1 ? pair : pair.slice(0, eq));
      var val = decode(eq === -1 ? "" : pair.slice(eq + 1));
      if (key && out[key] == null) out[key] = val;
    });
    return out;
  }

  function parseReturn(hash, search) {
    var params = paramsFrom(hash, search);
    var error = params.error || "";
    var idToken = params.id_token || "";
    var state = params.state || "";
    var code = params.code || "";
    var blob = String(hash || "") + String(search || "");
    var present = !!(error || idToken || code);
    if (!present && /(?:^|[?#&])(id_token|error|code)=/.test(blob)) present = true;
    var cancelled = error === "user_cancelled_authorize" || error === "access_denied";
    return {
      present: present,
      error: error,
      idToken: idToken,
      state: state,
      code: code,
      cancelled: cancelled,
      missingToken: present && !error && !idToken
    };
  }

  function pendingStale(pending, now) {
    if (!pending || typeof pending.at !== "number") return true;
    var t = typeof now === "number" ? now : Date.now();
    return t - pending.at >= PENDING_MS;
  }

  root.GnAuthDirect = {
    PENDING_MS: PENDING_MS,
    FAIL_MSG: FAIL_MSG,
    parseReturn: parseReturn,
    pendingStale: pendingStale
  };
})(typeof window !== "undefined" ? window : this);
