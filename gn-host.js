/* One host per room. rooms/{code}/hostId is the only place the host lives.
   Every screen (phones, web TVs, the Roku channel) draws the host from that
   one field and nothing else, and presence only ever greys a name; it never
   moves the host.

   Who can change hostId, and how (companions/hostsync.js does the writes):
     join      no host, or the host's seat is gone: first phone in claims it.
               Never replaces a host who is still in the room.
     explicit  a player taps "Host instead" twice. A compare-and-set against
               the host they were looking at, so two taps never fight.
     handoff   the host leaves: hostId moves to successor() in one
               transaction, or goes empty and the successor claims it.
   Nothing else writes hostId, and nothing takes it over by itself. A phone
   that is only asleep or on another screen keeps the seat; if its owner is
   truly gone, a player taps "I'm hosting" (one tap, host shown as gone).

   Presence: players/{uid}/on is true while the phone is connected. When the
   connection drops the server also stamps players/{uid}/offAt. A name is
   greyed ("gone") only after GONE_MS with no reconnect, so a lock screen, an
   app switch or a page hop never flickers the room.

   ES5 on purpose: this runs on Chromium 65 TVs. The Roku channel keeps the
   same rules in shared.brs (isGone). */
(function (root) {
  var GONE_MS = 20000;

  function isObj(v) { return v && typeof v === "object"; }

  /* A seated player whose phone has been off the network for GONE_MS. A row
     with on === false and no offAt came from an older phone: gone at once. */
  function isGone(row, now) {
    if (!isObj(row) || row.on !== false) return false;
    if (typeof row.offAt !== "number") return true;
    return now - row.offAt > GONE_MS;
  }

  function seated(room, pid) {
    return !!(room && isObj(room.players) && isObj(room.players[pid]));
  }

  /* The host as every screen sees it: the id in hostId, and whether that
     person still has a seat. */
  function host(room) {
    var id = room && typeof room.hostId === "string" ? room.hostId : "";
    return { id: id, seat: !!id && seated(room, id) };
  }

  /* No host to follow: hostId empty, or the host's seat was removed. */
  function hostAbsent(room) {
    var h = host(room);
    return !h.id || !h.seat;
  }

  /* People who can take over, in the one fixed order: earliest joined first,
     uid breaks ties. Gone players and the host themself are skipped. */
  function order(room, now, skip) {
    var players = (room && room.players) || {};
    var out = [];
    for (var pid in players) {
      if (!players.hasOwnProperty(pid) || pid === skip || !isObj(players[pid])) continue;
      if (typeof players[pid].name !== "string") continue;
      if (isGone(players[pid], now)) continue;
      out.push({ id: pid, joined: typeof players[pid].joined === "number" ? players[pid].joined : 0 });
    }
    out.sort(function (a, b) { return a.joined - b.joined || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    return out.map(function (x) { return x.id; });
  }

  function successor(room, now, skip) {
    var list = order(room, now, skip === undefined ? (host(room).id || "") : skip);
    return list.length ? list[0] : "";
  }

  /* ms until the next seat tips over into "gone", or 0 if none will. Screens
     use it to redraw once at that moment, since no database event arrives. */
  function nextExpiry(room, now) {
    var players = (room && room.players) || {};
    var best = 0;
    for (var pid in players) {
      if (!players.hasOwnProperty(pid)) continue;
      var row = players[pid];
      if (!isObj(row) || row.on !== false || typeof row.offAt !== "number") continue;
      var left = row.offAt + GONE_MS - now;
      if (left > 0 && (!best || left < best)) best = left;
    }
    return best ? best + 50 : 0;
  }

  root.GnHost = {
    GONE_MS: GONE_MS,
    isGone: isGone, host: host, hostAbsent: hostAbsent, order: order,
    successor: successor, nextExpiry: nextExpiry
  };
})(typeof window !== "undefined" ? window : this);
