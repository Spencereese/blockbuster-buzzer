/* Wild Halls Field Guide helpers.
   ES5. Reads creature data from WILD_HALLS at runtime; no duplicated roster.
   Group status comes from room state (S.dex / teams). Personal history is
   a separate journal object and is never mixed into group status. */
(function (root) {
  "use strict";

  var INPUT_STAGES = ["catch", "map", "shop", "event", "camp", "intro", "battle"];

  function creatures(W) {
    return (W && W.CREATURES) ? W.CREATURES : [];
  }

  function creatureIds(W) {
    var list = creatures(W);
    var out = [];
    for (var i = 0; i < list.length; i++) out.push(list[i].id);
    return out;
  }

  function typeOf(W, c) {
    var id = c && c.typ;
    var t = W && W.TYPES && id ? W.TYPES[id] : null;
    return t || { id: id || "", name: id || "", color: "#3ee0ff", ink: "#071422" };
  }

  function groupLevel(S, id) {
    if (!S || !S.dex || !id) return 0;
    var n = S.dex[id];
    return typeof n === "number" ? n : 0;
  }

  function personalLevel(journal, id) {
    if (!journal || !journal.c || !id) return 0;
    var n = journal.c[id];
    return typeof n === "number" ? n : 0;
  }

  function groupWord(lv, c) {
    if (lv >= 3) return "Rare";
    if (lv >= 2) return (c && c.from) ? "Evolved" : "Caught";
    if (lv >= 1) return "Seen";
    return "Not found";
  }

  function personalWord(lv, c) {
    if (lv >= 3) return "Rare";
    if (lv >= 2) return (c && c.from) ? "Evolved" : "Caught";
    if (lv >= 1) return "Seen";
    return "Not found";
  }

  function holders(S, id) {
    var out = [];
    if (!S || !S.P || !id) return out;
    var order = S.order && S.order.length ? S.order : Object.keys(S.P);
    for (var i = 0; i < order.length; i++) {
      var uid = order[i];
      var p = S.P[uid];
      if (!p) continue;
      var team = p.team || [];
      for (var s = 0; s < team.length; s++) {
        var inst = team[s];
        if (inst && inst.id === id) {
          out.push({
            uid: uid,
            name: p.n || "Player",
            slot: s,
            lv: inst.lv || 1,
            sh: !!inst.sh,
            nk: inst.nk || ""
          });
        }
      }
    }
    return out;
  }

  function matchups(W, typ) {
    var strong = [];
    var weak = [];
    var order = (W && W.TYPE_ORDER) || [];
    if (!W || !W.typeMod || !typ) return { strong: strong, weak: weak };
    for (var i = 0; i < order.length; i++) {
      var other = order[i];
      if (other === typ) continue;
      if (W.typeMod(typ, other) > 1) strong.push(other);
      if (W.typeMod(other, typ) > 1) weak.push(other);
    }
    return { strong: strong, weak: weak };
  }

  function evoLine(W, id) {
    if (!W || !id) return [];
    var origin = W.originOf ? W.originOf(id) : id;
    var risen = W.riseOf ? W.riseOf(origin) : "";
    var line = [origin];
    if (risen && risen !== origin) line.push(risen);
    return line;
  }

  function movePlain(W, c) {
    if (!c || !c.move) return { name: "", kind: "", text: "" };
    var kind = c.move.kind || "";
    var text = (W && W.MOVE_KINDS && W.MOVE_KINDS[kind]) || "";
    return { name: c.move.name || "", kind: kind, text: text };
  }

  function counts(W, S) {
    var list = creatures(W);
    var caught = 0, seen = 0, rare = 0, evolved = 0;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var lv = groupLevel(S, c.id);
      if (lv >= 1) seen++;
      if (lv >= 2) caught++;
      if (lv >= 3) rare++;
      if (c.from && lv >= 2) evolved++;
    }
    return { total: list.length, caught: caught, seen: seen, rare: rare, evolved: evolved };
  }

  function personalCounts(W, journal) {
    var list = creatures(W);
    var caught = 0, seen = 0;
    for (var i = 0; i < list.length; i++) {
      var lv = personalLevel(journal, list[i].id);
      if (lv >= 1) seen++;
      if (lv >= 2) caught++;
    }
    return { total: list.length, caught: caught, seen: seen };
  }

  function filterList(W, S, filters) {
    var list = creatures(W);
    var typ = filters && filters.typ ? filters.typ : "";
    var caught = filters && filters.caught ? filters.caught : "";
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (typ && c.typ !== typ) continue;
      var lv = groupLevel(S, c.id);
      if (caught === "caught" && lv < 2) continue;
      if (caught === "open" && lv >= 2) continue;
      out.push(c);
    }
    return out;
  }

  function needsAct(info) {
    info = info || {};
    if (!info.hasPlayer) return false;
    if (info.present === false) return false;
    if (info.hasInput) return false;
    var stage = info.stage || "";
    /* Catch stays open until the toss is sent. Aim, rhythm, net, and shy
       games all take more than one tap before that write. */
    if (stage === "catch") return !!info.hasWild && !info.sentToss;
    if (stage === "camp") return info.canInput !== false && !info.sentCamp;
    /* Relic and other node results take no vote. Map, shop, event, huddle,
       and battle accept one input from every seated present player, including
       a knocked-out trainer's spirit move and a shop Skip. A later vote change
       is optional once that first input is in. */
    if (stage === "map" || stage === "shop" || stage === "event" || stage === "intro" || stage === "battle") return info.canInput !== false;
    return false;
  }

  /* A game night lasts until 6:00 AM local time, so a run that crosses
     midnight keeps the same past-night baseline. */
  var NIGHT_CUTOFF_HOUR = 6;
  function localDay(now) {
    var d = now ? new Date(now) : new Date();
    if (d.getHours() < NIGHT_CUTOFF_HOUR) d.setDate(d.getDate() - 1);
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }

  function copyCounts(src) {
    var out = {};
    var c = src && typeof src === "object" ? src : {};
    Object.keys(c).forEach(function (id) {
      if (typeof c[id] === "number") out[id] = c[id];
    });
    return out;
  }

  /* Past nights are the journal as it stood when this game night began.
     Tonight's finds keep writing into the live journal for later nights, but
     they are not shown as past history. A saved baseline from this night wins,
     so refresh, rejoin, and a second run still see the same past nights.
     holdSameRoom keeps that baseline if the 6:00 AM cutoff passes while this
     phone is still in the same room. */
  function pastBaseline(saved, live, day, holdSameRoom) {
    day = day || localDay();
    if (saved && saved.c && typeof saved.c === "object" && (saved.day === day || holdSameRoom)) {
      return { day: saved.day || day, c: copyCounts(saved.c) };
    }
    return { day: day, c: copyCounts(live && live.c) };
  }

  function revealName(groupLv) {
    return groupLv >= 1;
  }

  root.WILD_HALLS_GUIDE = {
    INPUT_STAGES: INPUT_STAGES,
    creatures: creatures,
    creatureIds: creatureIds,
    typeOf: typeOf,
    groupLevel: groupLevel,
    personalLevel: personalLevel,
    groupWord: groupWord,
    personalWord: personalWord,
    holders: holders,
    matchups: matchups,
    evoLine: evoLine,
    movePlain: movePlain,
    counts: counts,
    personalCounts: personalCounts,
    filterList: filterList,
    needsAct: needsAct,
    revealName: revealName,
    localDay: localDay,
    pastBaseline: pastBaseline
  };
})(this);
