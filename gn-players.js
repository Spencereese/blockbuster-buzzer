/* Shared player seats for Game Night rooms.
   Same-name takeover, live presence, and lobby lists.

   A phone that joins with a name matching an offline or stale row takes
   that seat (score, avatar, team, join order). A clearly online match is
   refused. Lobby lists hide rows that have been offline or unseen for
   about two minutes, and keep a brief blip so a lock screen does not
   drop someone mid-round.

   ES5: TV pages run on older Chromium. */
(function (root) {
  var STALE_MS = 120000;

  function isObj(v) { return v && typeof v === "object"; }

  function nameKey(name) {
    return String(name == null ? "" : name).replace(/^\s+|\s+$/g, "").toLowerCase();
  }

  /* Clearly online: not marked off, and last-seen is fresh when present.
     A legacy row with no presence fields still counts as online. */
  function clearlyOnline(row, now) {
    if (!isObj(row)) return false;
    if (row.on === false) return false;
    if (typeof row.seen === "number") return now - row.seen <= STALE_MS;
    return true;
  }

  /* Lobby lists keep a brief offline blip, then hide after STALE_MS. */
  function listed(row, now) {
    var offAt;
    if (!isObj(row) || !row.name) return false;
    if (row.on === false) {
      offAt = typeof row.offAt === "number" ? row.offAt : (typeof row.seen === "number" ? row.seen : 0);
      if (!offAt) return false;
      return now - offAt <= STALE_MS;
    }
    if (typeof row.seen === "number" && now - row.seen > STALE_MS) return false;
    return true;
  }

  function canTakeover(row, now) {
    return isObj(row) && !!row.name && !clearlyOnline(row, now);
  }

  function copySeat(row) {
    var seat = {};
    var k;
    if (!isObj(row)) return seat;
    for (k in row) {
      if (!row.hasOwnProperty(k)) continue;
      if (k === "on" || k === "offAt" || k === "seen" || k === "was") continue;
      seat[k] = row[k];
    }
    return seat;
  }

  /* kind: self | fresh | takeover | taken */
  function plan(players, name, uid, now) {
    var key = nameKey(name);
    var id, row, oldId = "", clash = "";
    players = players || {};
    if (uid && isObj(players[uid]) && players[uid].name) {
      return { kind: "self", oldId: "", seat: null };
    }
    if (!key) return { kind: "fresh", oldId: "", seat: null };
    for (id in players) {
      if (!players.hasOwnProperty(id) || id === uid) continue;
      row = players[id];
      if (!isObj(row) || nameKey(row.name) !== key) continue;
      if (clearlyOnline(row, now)) clash = id;
      else oldId = id;
    }
    if (clash) return { kind: "taken", oldId: clash, seat: null };
    if (oldId) return { kind: "takeover", oldId: oldId, seat: copySeat(players[oldId]) };
    return { kind: "fresh", oldId: "", seat: null };
  }

  function visible(players, now) {
    var out = [];
    var id, row;
    players = players || {};
    for (id in players) {
      if (!players.hasOwnProperty(id)) continue;
      row = players[id];
      if (!listed(row, now)) continue;
      if (row.name === "Driver") continue;
      out.push({
        id: id,
        name: String(row.name),
        icon: row.icon || "",
        joined: typeof row.joined === "number" ? row.joined : 0,
        row: row
      });
    }
    out.sort(function (a, b) {
      return (a.joined - b.joined) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
    return out;
  }

  function canRemove(uid, hostId, pid, tvRoom) {
    return !!(tvRoom && uid && hostId === uid && pid && pid !== uid);
  }

  var JOIN_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  var TV_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

  /* Trim, ignore case, drop spaces. Map 0/O and 1/I when the alphabet
     includes those letters; drop them when it does not. */
  function normalizeCode(value, alphabet) {
    var abc = alphabet || JOIN_ALPHABET;
    var s = String(value == null ? "" : value).replace(/^\s+|\s+$/g, "").toUpperCase();
    var out = "";
    var i, ch;
    s = s.replace(/\s+/g, "");
    if (abc.indexOf("O") !== -1) s = s.replace(/0/g, "O");
    else s = s.replace(/[0O]/g, "");
    if (abc.indexOf("I") !== -1) s = s.replace(/1/g, "I");
    else s = s.replace(/[1I]/g, "");
    for (i = 0; i < s.length && out.length < 4; i++) {
      ch = s.charAt(i);
      if (abc.indexOf(ch) !== -1) out += ch;
    }
    return out;
  }

  function errText(err) {
    if (!err) return "";
    return String(err.code || err.message || err || "");
  }

  function isTransient(err) {
    var t = errText(err).toLowerCase();
    if (!t) return true;
    if (/permission|denied|invalid|expired|not.?found|taken/.test(t)) return false;
    /* Firebase's sign-up limit: retrying only adds more attempts. */
    if (/too.?many/.test(t)) return false;
    return /network|offline|unavailable|timeout|timed out|disconnect|auth\/network|auth\/too-many|internal|busy|try again|failed to fetch|client is offline/.test(t) || t === "error";
  }

  function retryWait(attempt) {
    var n = typeof attempt === "number" && attempt > 0 ? attempt : 0;
    return 350 * (n + 1);
  }

  function retryMessage(attempt, kind) {
    if (kind === "create") return "Opening a room. Trying again.";
    if (kind === "auth") return "Still connecting. Trying again.";
    return "Joining the room. Trying again.";
  }

  function shouldRetry(attempt, max, err) {
    var limit = typeof max === "number" ? max : 4;
    if (attempt >= limit) return false;
    return isTransient(err);
  }

  root.GnPlayers = {
    STALE_MS: STALE_MS,
    JOIN_ALPHABET: JOIN_ALPHABET,
    TV_ALPHABET: TV_ALPHABET,
    nameKey: nameKey,
    clearlyOnline: clearlyOnline,
    listed: listed,
    canTakeover: canTakeover,
    plan: plan,
    visible: visible,
    canRemove: canRemove,
    normalizeCode: normalizeCode,
    isTransient: isTransient,
    retryWait: retryWait,
    retryMessage: retryMessage,
    shouldRetry: shouldRetry
  };
})(typeof window !== "undefined" ? window : this);
