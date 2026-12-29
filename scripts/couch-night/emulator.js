/* Start the Firebase Auth and Realtime Database emulators the app already expects
   on 127.0.0.1:9099 and :9000. Reuse them if they are already up. */
"use strict";

const fs = require("fs");
const net = require("net");
const path = require("path");
const { spawn } = require("child_process");
const { ROOT } = require("./discover");

function portOpen(port) {
  return new Promise(function (resolve) {
    const sock = net.connect({ host: "127.0.0.1", port: port }, function () {
      sock.end();
      resolve(true);
    });
    sock.on("error", function () { resolve(false); });
  });
}

function firebaseBin() {
  const local = path.join(ROOT, "node_modules", ".bin", "firebase");
  if (fs.existsSync(local)) return local;
  return "firebase";
}

async function waitPorts(ms) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await portOpen(9099) && await portOpen(9000)) return true;
    await new Promise(function (r) { setTimeout(r, 250); });
  }
  return false;
}

async function waitClosed(ms) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (!(await portOpen(9099)) && !(await portOpen(9000))) return true;
    await new Promise(function (r) { setTimeout(r, 250); });
  }
  return false;
}

async function portsStable() {
  if (!(await portOpen(9099) && await portOpen(9000))) return false;
  await new Promise(function (r) { setTimeout(r, 800); });
  return (await portOpen(9099)) && (await portOpen(9000));
}

async function startEmulator() {
  if (await portsStable()) {
    return { reused: true, stop: function () { return Promise.resolve(); } };
  }
  if (await portOpen(9099) || await portOpen(9000)) await waitClosed(15000);
  const bin = firebaseBin();
  const cfg = path.join(ROOT, "firebase.emulator.json");
  const child = spawn(bin, [
    "emulators:start",
    "--only", "auth,database",
    "--project", "game-night-hub-sr",
    "--config", cfg
  ], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    env: Object.assign({}, process.env, { FIREBASE_TOKEN: "" })
  });
  let log = "";
  child.stdout.on("data", function (buf) { log += buf.toString(); });
  child.stderr.on("data", function (buf) { log += buf.toString(); });
  const startedAt = Date.now();
  let ok = false;
  while (Date.now() - startedAt < 60000) {
    if (child.exitCode != null) break;
    if (await portOpen(9099) && await portOpen(9000)) { ok = true; break; }
    await new Promise(function (r) { setTimeout(r, 250); });
  }
  if (!ok) {
    try { child.kill("SIGTERM"); } catch (e) {}
    throw new Error("Firebase emulators did not open 9099/9000.\n" + log.slice(-1200));
  }
  return {
    reused: false,
    stop: function () {
      try { process.kill(-child.pid, "SIGTERM"); } catch (e) {
        try { child.kill("SIGTERM"); } catch (e2) {}
      }
      return waitClosed(15000);
    }
  };
}

module.exports = { startEmulator: startEmulator, portOpen: portOpen };
