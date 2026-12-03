#!/usr/bin/env node
/* Fill-in-answers helper for custom Trivia sets.
   Lists pending fillRequests, prints a set for the bot to read, and writes
   3 wrong answers back onto items that are missing them. Never rewrites q/a.

   Usage (from the repo root):
     node tools/fill-choices.mjs list
     node tools/fill-choices.mjs show <rid>
     node tools/fill-choices.mjs apply <rid> <choices.json>

   Auth: a project-owner Firebase CLI login, GOOGLE_APPLICATION_CREDENTIALS,
   or FIREBASE_ACCESS_TOKEN. The bot polls `list`; there is no email hook.

   Emulator:
     node tools/fill-choices.mjs --emu http://127.0.0.1:9194 list

   choices.json:
     { "wrong": { "0": ["w1", "w2", "w3"], "4": ["a", "b", "c"] } }
   Indexes match the set's items array. Existing 3-choice items are skipped
   unless --replace is passed.

   `list` prints ids and counts only. `show` prints question text to stdout
   for the bot and should not be pasted into tickets or chats.
*/

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const PROJECT = process.env.FIREBASE_PROJECT || "game-night-hub-sr";
const DB_URL = (process.env.FIREBASE_DB_URL || "https://game-night-hub-sr-default-rtdb.firebaseio.com").replace(/\/$/, "");

const mc = await import(pathToFileURL(join(root, "companions/trivia/mc.js")).href);

function die(msg) {
  console.error(msg);
  process.exit(1);
}

function parseArgs(argv) {
  const out = { emu: process.env.FILL_EMU || "", replace: false, cmd: "", args: [] };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--emu") { out.emu = String(argv[++i] || "").replace(/\/$/, ""); }
    else if (a.startsWith("--emu=")) { out.emu = a.slice(6).replace(/\/$/, ""); }
    else if (a === "--replace") { out.replace = true; }
    else if (a === "--help" || a === "-h") { out.cmd = "help"; }
    else rest.push(a);
  }
  out.cmd = out.cmd || rest.shift() || "help";
  out.args = rest;
  return out;
}

function emuUrl(opts, path) {
  const ns = process.env.FILL_EMU_NS || "game-night-hub-sr-default-rtdb";
  return opts.emu + path + ".json?ns=" + encodeURIComponent(ns);
}
function emuHeaders() {
  return { Authorization: "Bearer owner" };
}
function findFirebase() {
  if (process.env.FIREBASE_BIN) return process.env.FIREBASE_BIN;
  for (const bin of ["firebase", "npx"]) {
    const probe = spawnSync(bin, bin === "npx" ? ["--no-install", "firebase-tools", "--version"] : ["--version"], {
      encoding: "utf8",
      timeout: 20000
    });
    if (probe.status === 0) {
      return bin === "npx" ? ["npx", "--no-install", "firebase-tools"] : ["firebase"];
    }
  }
  return null;
}

let tokenMemo = null;
async function accessToken() {
  if (tokenMemo) return tokenMemo;
  if (process.env.FIREBASE_ACCESS_TOKEN) {
    tokenMemo = process.env.FIREBASE_ACCESS_TOKEN;
    return tokenMemo;
  }
  for (const cmd of [
    ["gcloud", "auth", "application-default", "print-access-token"],
    ["gcloud", "auth", "print-access-token"]
  ]) {
    const r = spawnSync(cmd[0], cmd.slice(1), { encoding: "utf8", timeout: 20000 });
    if (r.status === 0 && r.stdout.trim()) {
      tokenMemo = r.stdout.trim();
      return tokenMemo;
    }
  }
  try {
    const { GoogleAuth } = await import("google-auth-library");
    const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"] });
    const client = await auth.getClient();
    const tok = await client.getAccessToken();
    if (tok && tok.token) {
      tokenMemo = tok.token;
      return tokenMemo;
    }
  } catch (e) {}
  return "";
}

function cli(args) {
  const bin = findFirebase();
  if (!bin) return null;
  const r = spawnSync(bin[0], bin.slice(1).concat(args), { encoding: "utf8", timeout: 60000 });
  if (r.status !== 0) return { error: (r.stderr || r.stdout || "firebase cli failed").trim() };
  return { text: r.stdout };
}

async function dbGet(opts, path) {
  if (opts.emu) {
    const res = await fetch(emuUrl(opts, path), { headers: emuHeaders() });
    if (!res.ok) die("emu GET " + path + " failed: " + res.status);
    return res.json();
  }
  const tok = await accessToken();
  if (tok) {
    const res = await fetch(DB_URL + path + ".json?access_token=" + encodeURIComponent(tok));
    if (!res.ok) die("GET " + path + " failed: " + res.status);
    return res.json();
  }
  const r = cli(["database:get", path, "--project", PROJECT]);
  if (!r || r.error) die("Cannot read " + path + ". " + (r && r.error ? r.error : "Log in with the Firebase CLI or set FIREBASE_ACCESS_TOKEN / GOOGLE_APPLICATION_CREDENTIALS."));
  try { return JSON.parse(r.text); } catch (e) { die("Could not parse CLI output for " + path); }
}

async function dbPut(opts, path, body) {
  if (opts.emu) {
    const res = await fetch(emuUrl(opts, path), {
      method: "PUT",
      headers: Object.assign({ "Content-Type": "application/json" }, emuHeaders()),
      body: JSON.stringify(body)
    });
    if (!res.ok) die("emu PUT " + path + " failed: " + res.status);
    return;
  }
  const tok = await accessToken();
  if (tok) {
    const res = await fetch(DB_URL + path + ".json?access_token=" + encodeURIComponent(tok), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) die("PUT " + path + " failed: " + res.status);
    return;
  }
  const r = cli(["database:set", path, "--project", PROJECT, "--data", JSON.stringify(body), "--confirm"]);
  if (!r || r.error) die("Cannot write " + path + ". " + (r && r.error ? r.error : "Log in with the Firebase CLI or set credentials."));
}

function asItems(raw) {
  if (!raw || typeof raw !== "object") return [];
  if (Array.isArray(raw)) return raw.map((row, i) => ({ i, row }));
  return Object.keys(raw).sort((a, b) => Number(a) - Number(b)).map((k) => ({ i: k, row: raw[k] }));
}

function itemCounts(items) {
  let total = 0, missing = 0;
  items.forEach((it) => {
    if (!it.row || typeof it.row !== "object") return;
    if (!it.row.q || !it.row.a) return;
    total += 1;
    if (!mc.hasChoices({ wrong: it.row.w, a: it.row.a })) missing += 1;
  });
  return { total, missing };
}

function help() {
  console.log(`Usage:
  node tools/fill-choices.mjs list
  node tools/fill-choices.mjs show <rid>
  node tools/fill-choices.mjs apply <rid> <choices.json> [--replace]

  --emu http://127.0.0.1:9194   use the Realtime Database emulator
`);
}

async function loadRequest(opts, rid) {
  if (!/^r[a-z0-9]{6,16}$/.test(rid)) die("Bad request id");
  const req = await dbGet(opts, "/fillRequests/" + rid);
  if (!req || typeof req !== "object") die("Request not found: " + rid);
  return req;
}

async function loadSet(opts, req) {
  const path = String(req.path || "");
  if (!path.startsWith("users/") || path.indexOf("/questionSets/") === -1) die("Bad request path");
  const set = await dbGet(opts, "/" + path);
  if (!set || typeof set !== "object") die("Set not found at " + path);
  return { path, set, items: asItems(set.items) };
}

async function cmdList(opts) {
  const all = (await dbGet(opts, "/fillRequests")) || {};
  const rows = [];
  Object.keys(all).forEach((rid) => {
    const req = all[rid];
    if (!req || req.status !== "pending") return;
    rows.push({ rid, req });
  });
  if (!rows.length) {
    console.log("0 pending");
    return;
  }
  for (const row of rows) {
    let counts = { total: 0, missing: 0 };
    try {
      const loaded = await loadSet(opts, row.req);
      counts = itemCounts(loaded.items);
    } catch (e) {}
    console.log([
      row.rid,
      "uid=" + String(row.req.uid || "").slice(0, 28),
      "set=" + String(row.req.setId || ""),
      "questions=" + counts.total,
      "missing=" + counts.missing,
      "at=" + (row.req.at ? new Date(row.req.at).toISOString() : "")
    ].join("  "));
  }
  console.log(rows.length + " pending");
}

async function cmdShow(opts, rid) {
  const req = await loadRequest(opts, rid);
  const loaded = await loadSet(opts, req);
  const counts = itemCounts(loaded.items);
  console.log("# " + rid + " set=" + req.setId + " questions=" + counts.total + " missing=" + counts.missing);
  loaded.items.forEach((it) => {
    if (!it.row || !it.row.q || !it.row.a) return;
    const have = mc.hasChoices({ wrong: it.row.w, a: it.row.a });
    const out = { i: String(it.i), q: it.row.q, a: it.row.a, missing: !have };
    if (have) out.w = it.row.w;
    console.log(JSON.stringify(out));
  });
}

function readChoices(file) {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const map = raw && raw.wrong && typeof raw.wrong === "object" ? raw.wrong : raw;
  if (!map || typeof map !== "object" || Array.isArray(map) && map.length === 0) die("choices.json needs a { wrong: { index: [w1,w2,w3] } } object");
  return map;
}

async function cmdApply(opts, rid, file) {
  if (!file) die("apply needs a choices.json path");
  const req = await loadRequest(opts, rid);
  const loaded = await loadSet(opts, req);
  const map = readChoices(file);
  let wrote = 0, skipped = 0, bad = 0;
  for (const it of loaded.items) {
    if (!it.row || !it.row.q || !it.row.a) continue;
    const have = mc.hasChoices({ wrong: it.row.w, a: it.row.a });
    const incoming = map[String(it.i)] || (Array.isArray(map) ? map[Number(it.i)] : null);
    if (have && !opts.replace) { skipped += 1; continue; }
    if (!incoming) { skipped += 1; continue; }
    const clean = mc.cleanWrong(incoming, it.row.a);
    if (!clean) { bad += 1; continue; }
    await dbPut(opts, "/" + loaded.path + "/items/" + it.i + "/w", clean);
    wrote += 1;
  }
  const at = Date.now();
  await dbPut(opts, "/users/" + req.uid + "/fillStatus/" + req.setId, { rid: rid, status: "Ready", at: at });
  await dbPut(opts, "/fillRequests/" + rid + "/status", "Ready");
  console.log("wrote=" + wrote + " skipped=" + skipped + " rejected=" + bad + " rid=" + rid + " set=" + req.setId);
}

const opts = parseArgs(process.argv.slice(2));
if (opts.cmd === "help") { help(); process.exit(0); }
if (opts.cmd === "list") await cmdList(opts);
else if (opts.cmd === "show") {
  if (!opts.args[0]) die("show needs a request id");
  await cmdShow(opts, opts.args[0]);
} else if (opts.cmd === "apply") {
  if (!opts.args[0]) die("apply needs a request id");
  await cmdApply(opts, opts.args[0], opts.args[1]);
} else die("Unknown command: " + opts.cmd + " (list | show | apply)");
