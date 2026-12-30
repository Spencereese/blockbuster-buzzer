/* Headless check that the TV picker carousel follows a finger and a mouse,
   and that a drag does not launch a game. A still tap, a click, and the
   remote keys still do.
   node tools/picker-drag-test.js
   CHROME_PATH can point at Chrome. Screenshot: /opt/cursor/artifacts/tv-picker-1200x800.png */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const SHOT = "/opt/cursor/artifacts/tv-picker-1200x800.png";
const fails = [];

function ok(cond, msg, extra) {
  if (cond) console.log("ok   " + msg);
  else {
    fails.push(msg);
    console.log("FAIL " + msg + (extra !== undefined ? " " + JSON.stringify(extra) : ""));
  }
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function findBrowser() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = [
    "/usr/local/bin/google-chrome",
    "/opt/google/chrome/chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome"
  ];
  for (let i = 0; i < candidates.length; i++) if (fs.existsSync(candidates[i])) return candidates[i];
  return "";
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg"
};

function startServer() {
  const server = http.createServer(function (req, res) {
    let rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(ROOT, "." + rel);
    if (file !== ROOT && file.indexOf(ROOT + path.sep) !== 0) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.setHeader("Content-Type", MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(function (resolve, reject) {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", function () {
      resolve({ server: server, port: server.address().port });
    });
  });
}

const STATE = `(function () {
  function parts(t) {
    var m = /matrix\\(([^)]+)\\)/.exec(t || "");
    if (!m) return { x: 0, y: 0 };
    var p = m[1].split(",");
    return { x: parseFloat(p[4]) || 0, y: parseFloat(p[5]) || 0 };
  }
  var cur = document.querySelector(".pk-row.is-cur");
  var track = cur ? cur.querySelector(".pk-track") : document.querySelector(".pk-track");
  var rowsIn = document.getElementById("pk-rows-in");
  var ae = document.activeElement;
  var menu = document.getElementById("pk-menu");
  var go = document.getElementById("pk-go");
  var tp = parts(track ? getComputedStyle(track).transform : "");
  var yp = parts(rowsIn ? getComputedStyle(rowsIn).transform : "");
  var play = document.querySelector(".pk-m-play");
  return {
    ok: document.querySelectorAll(".pk-row.is-cur .pk-card").length >= 5 && document.getElementById("pk-title").textContent.length > 0,
    w: window.innerWidth,
    h: window.innerHeight,
    title: document.getElementById("pk-title").textContent,
    menuHidden: !!(menu && menu.hidden),
    menuOpen: document.body.className.indexOf("is-menu") !== -1,
    play: play ? play.textContent : "",
    goHidden: !!(go && go.hidden),
    path: location.pathname,
    col: ae && ae.getAttribute ? (ae.getAttribute("data-col") || "") : "",
    id: ae && ae.getAttribute ? (ae.getAttribute("data-id") || "") : "",
    row: cur ? cur.getAttribute("data-row") : "",
    rows: document.querySelectorAll(".pk-row").length,
    tx: Math.round(tp.x * 10) / 10,
    ty: Math.round(yp.y * 10) / 10,
    players: document.getElementById("pk-pl").textContent.replace(/\\s+/g, " ")
  };
})()`;

const POINT = `(function () {
  var cur = document.querySelector(".pk-row.is-cur");
  if (!cur) return null;
  var cards = cur.querySelectorAll(".pk-card");
  var card = cards[Math.min(4, cards.length - 1)];
  var first = cards[0].getBoundingClientRect();
  var r = card.getBoundingClientRect();
  return {
    x: Math.round(r.left + r.width / 2),
    y: Math.round(r.top + r.height / 2),
    x0: Math.round(first.left + first.width / 2),
    y0: Math.round(first.top + first.height / 2),
    n: cards.length
  };
})()`;

function pngSize(file) {
  const buf = fs.readFileSync(file);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

async function main() {
  const browser = findBrowser();
  if (!browser) {
    console.log("FAIL no Chrome/Chromium binary");
    process.exit(1);
  }
  const started = await startServer();
  const origin = "http://127.0.0.1:" + started.port;
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), "picker-drag-"));
  const chrome = spawn(browser, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--remote-debugging-port=0",
    "--user-data-dir=" + udd,
    "about:blank"
  ], { detached: true, stdio: "ignore" });
  function stopChrome() {
    try { process.kill(-chrome.pid, "SIGKILL"); } catch (e) {
      try { chrome.kill("SIGKILL"); } catch (e2) {}
    }
  }

  let send = null;
  let sessionId = "";
  const bucket = { errors: [], loaded: false };

  try {
    let dbg = 0;
    for (let i = 0; i < 50; i++) {
      await sleep(100);
      const marker = path.join(udd, "DevToolsActivePort");
      if (fs.existsSync(marker)) {
        dbg = Number(fs.readFileSync(marker, "utf8").split("\n")[0]);
        break;
      }
    }
    if (!dbg) throw new Error("Chrome did not open a DevTools port");
    const version = await fetch("http://127.0.0.1:" + dbg + "/json/version").then(function (res) { return res.json(); });
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise(function (resolve, reject) {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });
    let nextId = 0;
    const pending = new Map();
    ws.addEventListener("message", function (ev) {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const waiter = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(waiter.timer);
        if (msg.error) waiter.reject(new Error(msg.error.message || "CDP error"));
        else waiter.resolve(msg.result || {});
        return;
      }
      if (msg.method === "Runtime.exceptionThrown") {
        const details = (msg.params && msg.params.exceptionDetails) || {};
        const desc = (details.exception && details.exception.description) || details.text || "uncaught exception";
        bucket.errors.push(String(desc).split("\n")[0]);
      }
      if (msg.method === "Page.loadEventFired") bucket.loaded = true;
    });
    send = function (method, params) {
      const id = ++nextId;
      return new Promise(function (resolve, reject) {
        const timer = setTimeout(function () {
          pending.delete(id);
          reject(new Error(method + " timed out"));
        }, 20000);
        pending.set(id, { resolve: resolve, reject: reject, timer: timer });
        const message = { id: id, method: method, params: params || {} };
        if (sessionId) message.sessionId = sessionId;
        ws.send(JSON.stringify(message));
      });
    };

    const created = await send("Target.createTarget", { url: "about:blank" });
    const attached = await send("Target.attachToTarget", { targetId: created.targetId, flatten: true });
    sessionId = attached.sessionId;
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Network.enable");

    async function evaluate(expr) {
      const result = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (result.exceptionDetails) {
        const details = result.exceptionDetails;
        throw new Error((details.exception && details.exception.description) || details.text || "eval failed");
      }
      return result.result ? result.result.value : undefined;
    }
    async function setView(w, h, mobile) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: w, height: h, deviceScaleFactor: 1, mobile: mobile
      });
      await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    }
    async function open(rel) {
      try { await evaluate("localStorage.clear(); true"); } catch (e) {}
      bucket.loaded = false;
      bucket.errors = [];
      await send("Page.navigate", { url: origin + "/" + rel });
      const t0 = Date.now();
      while (!bucket.loaded && Date.now() - t0 < 15000) await sleep(40);
      if (!bucket.loaded) throw new Error("load timed out for " + rel);
      let state = null;
      const t1 = Date.now();
      while (Date.now() - t1 < 8000) {
        state = await evaluate(STATE);
        if (state && state.ok) break;
        await sleep(40);
      }
      if (!state || !state.ok) throw new Error("picker did not render " + rel + " " + JSON.stringify(state));
      await sleep(450);
      return evaluate(STATE);
    }
    async function shot(file) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const img = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(file, Buffer.from(img.data, "base64"));
    }
    async function mouse(type, x, y) {
      const params = { type: type, x: x, y: y, button: "left", clickCount: 1 };
      if (type === "mouseMoved") params.buttons = 1;
      await send("Input.dispatchMouseEvent", params);
    }
    async function touch(type, x, y) {
      const point = { x: x, y: y, radiusX: 1, radiusY: 1, force: 1, id: 1 };
      await send("Input.dispatchTouchEvent", { type: type, touchPoints: type === "touchEnd" ? [] : [point] });
    }
    async function key(name, code) {
      await send("Input.dispatchKeyEvent", {
        type: "keyDown", key: name, code: name, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code
      });
      await send("Input.dispatchKeyEvent", {
        type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code
      });
    }
    function stillHere(state, label) {
      ok(state.path.indexOf("tv-picker.html") !== -1, label + " stays on the picker", state.path);
      ok(state.goHidden, label + " does not start a game", state);
    }

    await setView(1200, 800, true);
    let state = await open("tv-picker.html");
    ok(state.w === 1200 && state.h === 800, "layout viewport is 1200x800", state);
    await shot(SHOT);
    const dim = pngSize(SHOT);
    ok(dim.w === 1200 && dim.h === 800, "screenshot is 1200x800", dim);

    async function slide(kind, dist, axis) {
      const pt = await evaluate(POINT);
      if (!pt) throw new Error("no card to drag");
      const x0 = axis === "y" ? pt.x0 : pt.x;
      const y0 = axis === "y" ? pt.y0 : pt.y;
      const steps = 8;
      const samples = [];
      if (kind === "touch") await touch("touchStart", x0, y0);
      else await mouse("mousePressed", x0, y0);
      for (let s = 1; s <= steps; s++) {
        const x = axis === "y" ? x0 : x0 - Math.round(dist * s / steps);
        const y = axis === "y" ? y0 + Math.round(dist * s / steps) : y0;
        if (kind === "touch") await touch("touchMove", x, y);
        else await mouse("mouseMoved", x, y);
        await sleep(16);
        const now = await evaluate(STATE);
        samples.push(axis === "y" ? now.ty : now.tx);
      }
      if (kind === "touch") await touch("touchEnd", axis === "y" ? x0 : x0 - dist, axis === "y" ? y0 + dist : y0);
      else await mouse("mouseReleased", axis === "y" ? x0 : x0 - dist, axis === "y" ? y0 + dist : y0);
      await sleep(450);
      const end = await evaluate(STATE);
      return { pt: pt, samples: samples, end: end, x0: x0, y0: y0 };
    }

    async function horizontal(kind, width) {
      const before = await evaluate(STATE);
      ok(before.col === "0" && before.menuHidden && !before.menuOpen, width + " " + kind + " starts on the first card", before);
      const dist = 300;
      const run = await slide(kind, dist, "x");
      const samples = run.samples;
      let smooth = samples.length === 8 && samples[0] < -20;
      for (let i = 1; i < samples.length; i++) if (!(samples[i] < samples[i - 1] - 15)) smooth = false;
      const ratio = Math.abs(samples[samples.length - 1]) / dist;
      ok(smooth, width + " " + kind + " drag moves the track at every step", samples);
      ok(ratio > 0.75 && ratio < 1.25, width + " " + kind + " drag tracks the finger 1:1 (not double)", { ratio: ratio, samples: samples });
      const step = before.w * 18.4 / 100;
      const moved = Math.round(dist / step);
      const off = Math.max(0, Math.min(moved - 1, run.pt.n - 4));
      const expect = -off * step;
      ok(Math.abs(run.end.tx - expect) < 16, width + " " + kind + " snaps to a card", { tx: run.end.tx, expect: Math.round(expect), col: run.end.col, moved: moved });
      ok(run.end.col === String(moved), width + " " + kind + " focus follows the drag", run.end);
      ok(run.end.menuHidden && !run.end.menuOpen, width + " " + kind + " drag does not open the game menu", run.end);
      stillHere(run.end, width + " " + kind + " drag");
      ok(!bucket.errors.length, width + " " + kind + " drag has no uncaught error", bucket.errors.slice(0, 3));
    }

    await horizontal("touch", "1200");
    state = await open("tv-picker.html");
    await horizontal("mouse", "1200");

    state = await open("tv-picker.html");
    {
      const pt = await evaluate(POINT);
      await mouse("mousePressed", pt.x0, pt.y0);
      await mouse("mouseMoved", pt.x0 + 6, pt.y0);
      await mouse("mouseReleased", pt.x0 + 6, pt.y0);
      await sleep(200);
      const tapped = await evaluate(STATE);
      ok(tapped.menuOpen && tapped.play.indexOf("Play") !== -1, "a 6px move still opens the game menu", tapped);
      stillHere(tapped, "6px tap");
      await key("Backspace", 8);
      await sleep(120);
      const closed = await evaluate(STATE);
      ok(!closed.menuOpen && closed.menuHidden, "Back closes the game menu", closed);
    }

    state = await open("tv-picker.html");
    {
      const pt = await evaluate(POINT);
      await mouse("mousePressed", pt.x0, pt.y0);
      await mouse("mouseMoved", pt.x0 - 40, pt.y0);
      const mid = await evaluate(STATE);
      await mouse("mouseReleased", pt.x0 - 40, pt.y0);
      await sleep(400);
      const end = await evaluate(STATE);
      ok(mid.tx < -25 && mid.tx > -70, "a short drag follows the pointer before it snaps back", mid);
      ok(Math.abs(end.tx) < 12 && end.col === "0", "a short drag snaps back to the same card", end);
      ok(end.menuHidden && !end.menuOpen, "a short drag does not open the game", end);
    }

    state = await open("tv-picker.html");
    {
      await key("ArrowRight", 39);
      await key("ArrowRight", 39);
      await sleep(420);
      const right = await evaluate(STATE);
      ok(right.col === "2", "ArrowRight moves two cards", right);
      ok(right.tx < -100, "ArrowRight still slides the track", right);
      await key("Enter", 13);
      await sleep(80);
      const menu = await evaluate(STATE);
      ok(menu.menuOpen && menu.play.indexOf("Play") !== -1, "Enter opens the focused game", menu);
      stillHere(menu, "Enter");
      await key("Backspace", 8);
      await sleep(120);
      const back = await evaluate(STATE);
      ok(!back.menuOpen && back.menuHidden, "Back leaves the game menu", back);
      await key("ArrowLeft", 37);
      await key("ArrowLeft", 37);
      await sleep(420);
      const home = await evaluate(STATE);
      ok(home.col === "0" && Math.abs(home.tx) < 12, "ArrowLeft returns to the first card", home);
    }

    state = await open("tv-picker.html");
    {
      const box = await evaluate(`(function () {
        var r = document.getElementById("pk-pl").getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), t: document.getElementById("pk-pl").textContent };
      })()`);
      await mouse("mousePressed", box.x, box.y);
      await mouse("mouseReleased", box.x, box.y);
      await sleep(80);
      const pill = await evaluate(STATE);
      ok(pill.players.indexOf("2") !== -1 && pill.menuHidden, "a click on Players still cycles the filter", pill);
      stillHere(pill, "pill click");
    }

    state = await open("tv-picker.html?demo=1");
    {
      ok(state.rows >= 3 && state.row === "2", "demo shows Recent, Favorites, and shelf rows", state);
      const dist = 220;
      const run = await slide("touch", dist, "y");
      let smooth = run.samples.length === 8 && run.samples[0] > state.ty + 10;
      for (let i = 1; i < run.samples.length; i++) if (!(run.samples[i] > run.samples[i - 1] + 8)) smooth = false;
      ok(smooth, "vertical touch drag moves the rows smoothly", { from: state.ty, samples: run.samples });
      const ratio = (run.samples[run.samples.length - 1] - state.ty) / dist;
      ok(ratio > 0.75 && ratio < 1.25, "vertical touch drag tracks the finger 1:1", { ratio: ratio, samples: run.samples });
      ok(run.end.row === "1" && run.end.menuHidden, "vertical drag changes row and does not open a game", run.end);
      stillHere(run.end, "vertical drag");
    }

    await setView(1280, 720, false);
    state = await open("tv-picker.html");
    ok(state.w === 1280 && state.h === 720, "layout viewport is 1280x720", state);
    await horizontal("touch", "1280");
    state = await open("tv-picker.html");
    await horizontal("mouse", "1280");
    state = await open("tv-picker.html");
    {
      const pt = await evaluate(POINT);
      await touch("touchStart", pt.x0, pt.y0);
      await touch("touchEnd", pt.x0, pt.y0);
      await sleep(250);
      const tapped = await evaluate(STATE);
      ok(tapped.menuOpen && tapped.play.indexOf("Play") !== -1, "a clean tap at 1280x720 opens the game menu", tapped);
      stillHere(tapped, "1280 tap");
    }

    ok(!bucket.errors.length, "no uncaught page errors", bucket.errors.slice(0, 4));
    try { ws.close(); } catch (e) {}
  } finally {
    stopChrome();
    await new Promise(function (resolve) { started.server.close(resolve); });
    fs.rmSync(udd, { recursive: true, force: true });
  }

  console.log(fails.length ? fails.length + " failed" : "all ok");
  process.exit(fails.length ? 1 : 0);
}

main().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
