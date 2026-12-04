#!/usr/bin/env node
/* Trivia My Questions cloud backup tests.
   Run from the repo root (firebase-tools + @firebase/rules-unit-testing):
     firebase emulators:exec --only database --project demo-gn-trivia \
       --config firebase.emulator.json \
       "node tools/trivia-custom-backup-test.mjs"
*/

import { copyFileSync, readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from "@firebase/rules-unit-testing";
import { ref, get, set, update } from "firebase/database";

const root = fileURLToPath(new URL("..", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "gn-custom-sync-"));
const modPath = join(tmp, "custom-sync.mjs");
copyFileSync(join(root, "companions/trivia/custom-sync.js"), modPath);
const sync = await import(pathToFileURL(modPath).href);

const rules = readFileSync(join(root, "database.rules.json"), "utf8");
const failures = [];
let passed = 0;

function ok(name, cond, detail) {
  if (arguments.length < 2) cond = true;
  if (cond) {
    passed += 1;
    console.log("ok  - " + name);
  } else {
    failures.push(name + (detail ? ": " + detail : ""));
    console.error("FAIL- " + name + (detail ? ": " + detail : ""));
  }
}

function eq(name, a, b) {
  const left = JSON.stringify(a);
  const right = JSON.stringify(b);
  ok(name, left === right, "got " + left + " expected " + right);
}

/* ---------- unit: merge, paths, upload/restore ---------- */
{
  eq("normalize keeps q/a/cat and optional id",
    sync.normalizeList([{ q: "  Who? ", a: "Me", cat: "movies", id: "abc" }, { q: "", a: "x" }]),
    [{ q: "Who?", a: "Me", cat: "movies", id: "abc" }]);

  eq("empty local restores from cloud",
    sync.mergeLists([], [{ q: "Q1", a: "A1", cat: "wild" }]),
    [{ q: "Q1", a: "A1", cat: "wild" }]);

  eq("empty cloud never wipes local",
    sync.mergeLists([{ q: "Keep", a: "Me", cat: "wild" }], []),
    [{ q: "Keep", a: "Me", cat: "wild" }]);

  eq("merge by question text keeps local answer",
    sync.mergeLists(
      [{ q: "Capital of France?", a: "Paris", cat: "geo" }],
      [{ q: "Capital of France?", a: "Lyon", cat: "geo" }]
    ),
    [{ q: "Capital of France?", a: "Paris", cat: "geo" }]);

  eq("merge by id keeps local, appends cloud-only",
    sync.mergeLists(
      [{ id: "1", q: "One", a: "A", cat: "wild" }],
      [{ id: "1", q: "One", a: "B", cat: "wild" }, { id: "2", q: "Two", a: "C", cat: "movies" }]
    ),
    [{ q: "One", a: "A", cat: "wild", id: "1" }, { q: "Two", a: "C", cat: "movies", id: "2" }]);

  eq("same text with and without id does not duplicate",
    sync.mergeLists(
      [{ q: "Hello", a: "World", cat: "wild" }],
      [{ id: "x", q: "Hello", a: "World", cat: "wild" }]
    ),
    [{ q: "Hello", a: "World", cat: "wild" }]);

  eq("cap at 200", sync.normalizeList(Array.from({ length: 210 }, (_, i) => ({ q: "Q" + i, a: "A" + i, cat: "wild" }))).length, 200);

  eq("signed-in primary is users/{uid}/triviaCustom",
    sync.primaryPath({ uid: "alice", isAnonymous: false }, "aaaaaaaaaaaaaaaa"),
    "users/alice/triviaCustom");

  eq("guest primary is guests/{guestId}/triviaCustom",
    sync.primaryPath({ uid: "anon1", isAnonymous: true }, "aaaaaaaaaaaaaaaa"),
    "guests/aaaaaaaaaaaaaaaa/triviaCustom");

  eq("signed-in still reads the guest path",
    sync.readPaths({ uid: "alice", isAnonymous: false }, "aaaaaaaaaaaaaaaa"),
    ["users/alice/triviaCustom", "guests/aaaaaaaaaaaaaaaa/triviaCustom"]);
}

async function memorySync(opts) {
  const store = { local: opts.local || [], cloud: Object.assign({}, opts.cloud || {}) };
  const result = await sync.syncCustom({
    user: opts.user,
    guestId: opts.guestId,
    now: 1700000000000,
    getLocal: function () { return store.local; },
    setLocal: function (list) { store.local = list; },
    getCloud: async function (path) { return store.cloud[path] || null; },
    setCloud: async function (path, payload) { store.cloud[path] = payload; }
  });
  return { store, result };
}

{
  const populated = [{ q: "From Deb", a: "Answer", cat: "wild" }, { q: "Second", a: "Yes", cat: "movies" }];
  const guest = await memorySync({
    user: { uid: "anon1", isAnonymous: true },
    guestId: "bbbbbbbbbbbbbbbb",
    local: populated
  });
  eq("populated local uploads to the guest path",
    sync.itemsFromSnap(guest.store.cloud["guests/bbbbbbbbbbbbbbbb/triviaCustom"]),
    sync.normalizeList(populated));
  ok("guest upload flagged", guest.result.uploaded === true);
  eq("guest path used", guest.result.path, "guests/bbbbbbbbbbbbbbbb/triviaCustom");

  const restored = await memorySync({
    user: { uid: "anon1", isAnonymous: true },
    guestId: "bbbbbbbbbbbbbbbb",
    local: [],
    cloud: guest.store.cloud
  });
  eq("cleared local restores from guest cloud", restored.store.local, sync.normalizeList(populated));
  ok("restore does not need to re-upload the same list", restored.result.uploaded === false);

  const signed = await memorySync({
    user: { uid: "alice", isAnonymous: false },
    guestId: "cccccccccccccccc",
    local: populated
  });
  eq("signed-in local uploads to users/{uid}/triviaCustom",
    sync.itemsFromSnap(signed.store.cloud["users/alice/triviaCustom"]),
    sync.normalizeList(populated));
  eq("signed-in path used", signed.result.path, "users/alice/triviaCustom");

  const noLoss = await memorySync({
    user: { uid: "alice", isAnonymous: false },
    guestId: "cccccccccccccccc",
    local: populated,
    cloud: { "users/alice/triviaCustom": { v: 1, items: [] } }
  });
  eq("empty cloud does not delete local", noLoss.store.local, sync.normalizeList(populated));
  ok("non-empty local is written back over empty cloud", noLoss.result.uploaded === true);

  const migrated = await memorySync({
    user: { uid: "alice", isAnonymous: false },
    guestId: "bbbbbbbbbbbbbbbb",
    local: [],
    cloud: guest.store.cloud
  });
  eq("signing in restores the guest copy into users/{uid}",
    sync.itemsFromSnap(migrated.store.cloud["users/alice/triviaCustom"]),
    sync.normalizeList(populated));
  eq("signing in also restores local", migrated.store.local, sync.normalizeList(populated));
}

/* ---------- RTDB rules in the emulator ---------- */
const testEnv = await initializeTestEnvironment({
  projectId: "demo-gn-trivia",
  database: { host: "127.0.0.1", port: 9100, rules }
});

function dbFor(uid) {
  return testEnv.authenticatedContext(uid).database();
}

const validItems = [
  { q: "Who wrote this?", a: "Deb", cat: "wild" },
  { q: "Year?", a: "2026", cat: "movies", id: "y2026" }
];
const validPayload = { v: 1, updatedAt: 1700000000000, items: validItems };
const guestId = "dddddddddddddddd";

try {
  await testEnv.clearDatabase();
  const alice = dbFor("alice");
  const bob = dbFor("bob");
  const noone = testEnv.unauthenticatedContext().database();

  await assertSucceeds(set(ref(alice, "users/alice/triviaCustom"), validPayload));
  ok("signed-in owner can write users/{uid}/triviaCustom");

  const snap = await assertSucceeds(get(ref(alice, "users/alice/triviaCustom")));
  ok("signed-in owner can read their triviaCustom", snap.exists() && snap.val().items && Object.keys(snap.val().items).length === 2);

  await assertFails(get(ref(bob, "users/alice/triviaCustom")));
  ok("another user cannot read users/{uid}/triviaCustom");

  await assertFails(set(ref(bob, "users/alice/triviaCustom"), validPayload));
  ok("another user cannot write users/{uid}/triviaCustom");

  await assertFails(set(ref(noone, "users/alice/triviaCustom"), validPayload));
  ok("signed-out client cannot write users/{uid}/triviaCustom");

  const tooMany = validItems.concat(Array.from({ length: 199 }, (_, i) => ({ q: "Q" + i, a: "A" + i, cat: "wild" })));
  ok("201 items is over the cap", tooMany.length === 201);
  await assertFails(set(ref(alice, "users/alice/triviaCustom"), { v: 1, updatedAt: 1, items: tooMany }));
  ok("rules reject more than 200 items");

  await assertFails(set(ref(alice, "users/alice/triviaCustom"), {
    v: 1, updatedAt: 1, items: [{ q: "x".repeat(301), a: "A", cat: "wild" }]
  }));
  ok("rules reject a question longer than 300 characters");

  await assertFails(set(ref(alice, "users/alice/triviaCustom"), { v: 1, updatedAt: 1, extra: true, items: validItems }));
  ok("rules reject unknown triviaCustom fields");

  await assertSucceeds(set(ref(alice, "users/alice/triviaCustom"), { v: 1, updatedAt: 1 }));
  ok("empty list (no items) is allowed so a deliberate clear can sync");

  await assertSucceeds(update(ref(alice, "guests/" + guestId), { owner: "alice", triviaCustom: validPayload }));
  ok("guest owner can write guests/{guestId}/triviaCustom");

  await assertSucceeds(get(ref(alice, "guests/" + guestId + "/triviaCustom")));
  ok("guest owner can read guests/{guestId}/triviaCustom");

  await assertFails(get(ref(bob, "guests/" + guestId + "/triviaCustom")));
  ok("another user cannot read guests/{guestId}");

  await assertFails(update(ref(bob, "guests/" + guestId), { owner: "bob", triviaCustom: validPayload }));
  ok("another user cannot take over guests/{guestId}");

  await assertFails(update(ref(alice, "guests/not-a-guest-id"), { owner: "alice", triviaCustom: validPayload }));
  ok("rules reject a guest id that is not 16 hex characters");

  await assertFails(set(ref(noone, "guests/" + guestId), { owner: "alice", triviaCustom: validPayload }));
  ok("signed-out client cannot write guests/{guestId}");

  /* End-to-end against the emulator: upload, clear local, restore. */
  await testEnv.clearDatabase();
  const aliceDb = dbFor("alice");
  async function getCloud(path) {
    const s = await get(ref(aliceDb, path));
    return s.exists() ? s.val() : null;
  }
  async function setCloud(path, payload, who) {
    if (path.indexOf("guests/") === 0) {
      const rootPath = path.replace(/\/triviaCustom$/, "");
      await update(ref(aliceDb, rootPath), { owner: who && who.uid, triviaCustom: payload });
    } else {
      await set(ref(aliceDb, path), payload);
    }
  }

  let local = [{ q: "Live one", a: "Yes", cat: "science" }];
  const up = await sync.syncCustom({
    user: { uid: "alice", isAnonymous: false },
    guestId: "eeeeeeeeeeeeeeee",
    getLocal: function () { return local; },
    setLocal: function (list) { local = list; },
    getCloud, setCloud
  });
  ok("emulator upload reported", up.uploaded === true);
  const afterUpload = await get(ref(aliceDb, "users/alice/triviaCustom/items"));
  const count = afterUpload.exists() ? Object.keys(afterUpload.val()).length : 0;
  ok("emulator shallow item count is 1 after upload", count === 1, "count=" + count);

  local = [];
  const down = await sync.syncCustom({
    user: { uid: "alice", isAnonymous: false },
    guestId: "eeeeeeeeeeeeeeee",
    getLocal: function () { return local; },
    setLocal: function (list) { local = list; },
    getCloud, setCloud
  });
  eq("emulator restore after clearing local", local, [{ q: "Live one", a: "Yes", cat: "science" }]);
  ok("emulator restore does not report data loss", down.localChanged === true && local.length === 1);
} finally {
  await testEnv.cleanup();
}

console.log("");
console.log(passed + " passed, " + failures.length + " failed");
if (failures.length) {
  process.exitCode = 1;
}
