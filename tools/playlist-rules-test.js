/* Playlist rules check against the Firebase database emulator only.
   node tools/playlist-rules-test.js
   Needs the database + auth emulators (firebase.emulator.json, project demo-playlist). */
"use strict";
var DB = "http://127.0.0.1:9000";
var AUTH = "http://127.0.0.1:9099";
var NS = process.env.PL_NS || "demo-playlist";
var fails = 0;
function ok(c, m) { if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); }

async function anon() {
  var r = await fetch(AUTH + "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ returnSecureToken: true }) });
  var j = await r.json();
  return { uid: j.localId, tok: j.idToken };
}
function url(path, who) {
  return DB + "/" + path + ".json?ns=" + NS + (who ? "&auth=" + who.tok : "");
}
var VERBOSE = !!process.env.PL_VERBOSE;
async function put(path, val, who) {
  var r = await fetch(url(path, who), { method: "PUT", body: JSON.stringify(val) });
  if (VERBOSE && r.status !== 200) console.log("   PUT", path, r.status, await r.text());
  return r.status;
}
async function patch(path, val, who) {
  var r = await fetch(url(path, who), { method: "PATCH", body: JSON.stringify(val) });
  return r.status;
}
async function del(path, who) {
  var r = await fetch(url(path, who), { method: "DELETE" });
  if (VERBOSE && r.status !== 200) console.log("   DEL", path, r.status);
  return r.status;
}
async function get(path) {
  var r = await fetch(DB + "/" + path + ".json?ns=" + NS + "&access_token=owner");
  return r.json();
}
function pl(seq, phase, extra) {
  var o = { active: phase !== "done", length: "1h", targetMin: 60, phase: phase || "intro", index: 0, seq: seq, startedAt: 1, phaseAt: 1, gameId: "close", nextId: "quiz", played: 0, items: "close,quiz,likely" };
  for (var k in (extra || {})) o[k] = extra[k];
  return o;
}
var codes = "ABCDEFGHJKLMNPQRSTUVWXYZ";
function code() { var s = ""; for (var i = 0; i < 4; i++) s += codes[Math.floor(Math.random() * codes.length)]; return s; }

(async function () {
  var host = await anon(), tv = await anon(), p2 = await anon(), stranger = await anon();
  var c = code();
  var room = { hostId: host.uid, createdAt: Date.now(), game: "lobby", lobby: { stage: "lobby" }, players: {} };
  var hostSeat = { name: "Host", seen: Date.now() };
  var p2Seat = { name: "Pat", seen: Date.now() };
  ok((await put("rooms/" + c, room, host)) === 200, "room created by host");
  ok((await put("rooms/" + c + "/tvId", tv.uid, tv)) === 200, "TV claims tvId");
  ok((await put("rooms/" + c + "/players/" + host.uid, hostSeat, host)) === 200, "host joins");
  ok((await put("rooms/" + c + "/players/" + p2.uid, p2Seat, p2)) === 200, "player joins");

  ok((await put("rooms/" + c + "/playlist", pl(1), host)) === 200, "host can start a playlist (seq 1)");
  ok((await del("rooms/" + c + "/playlist", host)) === 200, "host can delete playlist");
  ok((await put("rooms/" + c + "/playlist", pl(1), tv)) === 200, "TV can start a playlist (seq 1)");
  ok((await put("rooms/" + c + "/playlist", pl(2, "playing"), tv)) === 200, "TV can step seq 1 -> 2");
  ok((await put("rooms/" + c + "/playlist", pl(3, "between"), host)) === 200, "host can step seq 2 -> 3");

  ok((await put("rooms/" + c + "/playlist", pl(3, "between"))) === 401, "unauthenticated write refused");
  ok((await put("rooms/" + c + "/playlist", pl(4, "intro"), p2)) === 401, "non-host player cannot write playlist");
  ok((await put("rooms/" + c + "/playlist", pl(4, "intro"), stranger)) === 401, "stranger cannot write playlist");
  ok((await patch("rooms/" + c, { playlist: pl(4, "intro") }, p2)) === 401, "non-host player cannot write playlist via room update");
  ok((await del("rooms/" + c + "/playlist", p2)) === 401, "non-host player cannot delete playlist");
  ok((await del("rooms/" + c + "/playlist", stranger)) === 401, "stranger cannot delete playlist");
  ok((await patch("rooms/" + c, { playlist: null }, p2)) === 401, "non-host player cannot delete playlist via room update");
  var still = await get("rooms/" + c + "/playlist");
  ok(still && still.seq === 3, "playlist unchanged after refused writes (seq 3)");

  ok((await put("rooms/" + c + "/playlist", pl(5, "intro"), host)) === 401, "skipped seq (3 -> 5) refused");
  ok((await put("rooms/" + c + "/playlist", pl(3, "intro"), host)) === 401, "repeated seq (3 -> 3) refused");
  ok((await put("rooms/" + c + "/playlist", pl(2, "intro"), host)) === 401, "older seq (3 -> 2) refused");

  /* Two clients send the same step at once */
  var both = await Promise.all([
    patch("rooms/" + c, { playlist: pl(4, "intro", { index: 1, gameId: "quiz" }), game: "lobby" }, tv),
    patch("rooms/" + c, { playlist: pl(4, "intro", { index: 1, gameId: "quiz" }), game: "lobby" }, host)
  ]);
  var after = await get("rooms/" + c + "/playlist");
  ok(both.filter(function (s) { return s === 200; }).length === 1 && after.seq === 4, "two clients sending the same step: exactly one accepted, seq 4 (" + both.join(",") + ")");

  ok((await put("rooms/" + c + "/playlist", pl(5, "done", { active: false }), host)) === 200, "step to done");
  ok((await put("rooms/" + c + "/playlist", pl(6, "intro"), host)) === 200, "New Playlist over a finished one with seq + 1");
  ok((await del("rooms/" + c + "/playlist", tv)) === 200, "TV can stop (delete) playlist");
  ok((await put("rooms/" + c + "/playlist", pl(2), host)) === 401, "brand-new playlist must start at seq 1");
  ok((await put("rooms/" + c + "/playlist", pl(1), host)) === 200, "brand-new playlist at seq 1 accepted");
  ok((await put("rooms/" + c + "/playlist", pl(2, "intro", { bogus: 1 }), host)) === 401, "unknown playlist field refused");
  ok((await put("rooms/" + c + "/playlist", pl(2, "weird"), host)) === 401, "unknown phase refused");

  /* Host handover: new host can write */
  var c2 = code();
  var room2 = { hostId: p2.uid, createdAt: Date.now(), game: "lobby", lobby: { stage: "lobby" } };
  await put("rooms/" + c2, room2, p2);
  await put("rooms/" + c2 + "/tvId", tv.uid, tv);
  ok((await put("rooms/" + c2 + "/playlist", pl(1), p2)) === 200, "new host after handover can start playlist");

  /* Old room without playlist behaves as before */
  var c3 = code();
  var room3 = { hostId: host.uid, createdAt: Date.now(), game: "lobby", lobby: { stage: "lobby" }, players: {} };
  ok((await put("rooms/" + c3, room3, host)) === 200, "old-style room created");
  await put("rooms/" + c3 + "/tvId", tv.uid, tv);
  await put("rooms/" + c3 + "/players/" + p2.uid, { name: "Pat", seen: Date.now() }, p2);
  ok((await patch("rooms/" + c3 + "/players/" + p2.uid, { seen: Date.now() }, p2)) === 200, "player heartbeat in room without playlist");
  ok((await patch("rooms/" + c3, { game: "close", lobby: null, close: { g: { stage: "lobby" } } }, host)) === 200, "host starts a game in room without playlist");
  ok((await patch("rooms/" + c3, { game: "lobby", lobby: { stage: "lobby" } }, tv)) === 200, "TV returns to lobby in room without playlist");
  ok((await del("rooms/" + c3, tv)) === 200, "TV can clear a room without playlist");

  /* Clearing a room that has a playlist (TV) */
  ok((await patch("rooms/" + c + "/players/" + p2.uid, { seen: Date.now() }, p2)) === 200, "non-host player heartbeat still works while a playlist exists");
  ok((await patch("rooms/" + c + "/playlist", { phase: "done" }, p2)) === 401, "non-host player cannot change playlist fields");
  ok((await del("rooms/" + c, tv)) === 200, "TV can clear a room that has a playlist");
  ok((await del("rooms/" + c2, tv)) === 200, "TV can clear second room");


  /* Real launch write (playlist + seed + game) for every included game, as the TV sends it. */
  var PLG = require('../gn-playlist.js');
  PLG = PLG && PLG.CATALOG ? PLG : (global.GnPlaylist || PLG);
  var ids = PLG.CATALOG.map(function (g) { return g.id; });
  ok(ids.length === 21, 'catalog has 21 included games (' + ids.length + ')');
  for (var li = 0; li < ids.length; li++) {
    var gid = ids[li];
    var cL = code();
    await put('rooms/' + cL, { hostId: host.uid, createdAt: Date.now(), game: 'lobby', lobby: { stage: 'lobby' } }, host);
    await put('rooms/' + cL + '/tvId', tv.uid, tv);
    var intro = pl(1, 'intro', { gameId: gid, nextId: '', items: gid });
    var st0 = await put('rooms/' + cL + '/playlist', intro, host);
    var seed = PLG.seedFor(gid);
    var body = { playlist: pl(2, 'playing', { gameId: gid, nextId: '', items: gid }), lobby: null, game: PLG.roomGame(gid) };
    for (var sk in seed) body[sk] = seed[sk];
    var stL = await patch('rooms/' + cL, body, tv);
    var after = await get('rooms/' + cL);
    ok(st0 === 200 && stL === 200 && after.playlist && after.playlist.phase === 'playing' && after.game === PLG.roomGame(gid), 'TV launch write accepted for ' + gid + ' (start ' + st0 + ', launch ' + stL + ', game ' + after.game + ')');
    await del('rooms/' + cL, tv);
  }
  /* The old Charades seed (no cats) is refused, which is what stuck the intro. */
  var cC = code();
  await put('rooms/' + cC, { hostId: host.uid, createdAt: Date.now(), game: 'lobby', lobby: { stage: 'lobby' } }, host);
  await put('rooms/' + cC + '/tvId', tv.uid, tv);
  await put('rooms/' + cC + '/playlist', pl(1, 'intro', { gameId: 'charades', items: 'charades', nextId: '' }), host);
  var badSt = await patch('rooms/' + cC, { playlist: pl(2, 'playing', { gameId: 'charades', items: 'charades', nextId: '' }), lobby: null, game: 'charades', charades: { g: { stage: 'lobby' }, cfg: { mode: 'ffa', secs: 60, rounds: 3 } } }, tv);
  ok(badSt === 401, 'charades launch without cfg.cats is refused (' + badSt + ')');
  await del('rooms/' + cC, tv);

  /* Vault settings: only the host phone and the TV may save them. */
  var norm = require('../companions/vault/engine.js').normCfg;
  var normalized = norm({ v: 3, t: 15, relics: 0, extra: 1 });
  var exact = normalized && Object.keys(normalized).sort().join(',') === 'relics,t,v' &&
    normalized.v === 3 && normalized.t === 15 && normalized.relics === 0;
  var defaults = norm({});
  ok(!!exact && defaults.v === 5 && defaults.t === 12 && defaults.relics === 1, 'Vault normCfg writes only numeric v, t and relics');
  var cV = code();
  var baseV = 'rooms/' + cV;
  await put(baseV, { hostId: host.uid, createdAt: Date.now(), game: 'vault', vault: { stage: 'lobby' }, players: {} }, host);
  await put(baseV + '/tvId', tv.uid, tv);
  await put(baseV + '/players/' + host.uid, hostSeat, host);
  await put(baseV + '/players/' + p2.uid, p2Seat, p2);
  var cfgPath = baseV + '/vault/cfg';
  var good = { v: 3, t: 10, relics: 0 };
  ok((await put(cfgPath, good, host)) === 200, 'host can save Vault settings');
  ok((await put(cfgPath, { v: 5, t: 12, relics: 1 }, tv)) === 200, 'TV can save Vault settings');
  ok((await put(cfgPath, { v: 3, t: 15, relics: 0 }, tv)) === 200, 'TV can save 15-second Vault settings');
  var savedV = JSON.stringify(await get(cfgPath));
  ok((await put(cfgPath, good, p2)) === 401, 'guest cannot save Vault settings');
  ok((await put(cfgPath, good, stranger)) === 401, 'stranger cannot save Vault settings');
  ok((await put(cfgPath, good)) === 401, 'unauthenticated user cannot save Vault settings');
  ok((await patch(baseV, { 'vault/cfg': good }, p2)) === 401, 'guest cannot save Vault settings via room update');
  ok((await put(cfgPath + '/relics', 1, p2)) === 401, 'guest cannot change one Vault setting');
  var badCfgs = [
    { v: 4, t: 12, relics: 1 }, { v: '3', t: 12, relics: 1 },
    { v: 3, t: 11, relics: 1 }, { v: 3, t: '12', relics: 1 },
    { v: 3, t: 12, relics: 2 }, { v: 3, t: 12, relics: false },
    { t: 12, relics: 1 }, { v: 3, relics: 1 }, { v: 3, t: 12 },
    'bad', { v: 3, t: 12, relics: 1, extra: 1 }
  ];
  for (var bi = 0; bi < badCfgs.length; bi++) {
    ok((await put(cfgPath, badCfgs[bi], bi % 2 ? tv : host)) === 401, 'invalid Vault settings refused: ' + JSON.stringify(badCfgs[bi]));
  }
  ok((await put(cfgPath + '/extra', 1, host)) === 401, 'extra Vault settings key refused');
  ok(JSON.stringify(await get(cfgPath)) === savedV, 'Vault settings unchanged after refused writes');
  await del(baseV, tv);

  console.log(fails ? "RULES FAILURES: " + fails : "RULES ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
