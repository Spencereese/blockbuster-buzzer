/* Shared couch-night helpers: static server, Playwright pages, join/start/quit. */
"use strict";

const fs = require("fs");
const http = require("http");
const path = require("path");
const { ROOT } = require("./discover");

const TV = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const NAMES = ["Alex", "Blair", "Casey", "Drew", "Eden", "Frankie", "Gray", "Harper"];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm"
};

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function startServer() {
  const resolved = path.resolve(ROOT);
  const server = http.createServer(function (req, res) {
    let rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(resolved, "." + rel);
    if (file !== resolved && file.indexOf(resolved + path.sep) !== 0) {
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
      resolve({ server: server, port: server.address().port, base: "http://127.0.0.1:" + server.address().port });
    });
  });
}

function loadPlaywright() {
  try { return require("playwright"); } catch (e) {}
  try { return require(path.join(ROOT, "node_modules", "playwright")); } catch (e2) {}
  throw new Error("Playwright is missing. Run: npm install --no-save playwright firebase-tools");
}

function chromePath() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = [
    "/opt/google/chrome/chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ];
  for (let i = 0; i < candidates.length; i++) if (fs.existsSync(candidates[i])) return candidates[i];
  return "";
}

async function launchBrowser() {
  const pw = loadPlaywright();
  const exe = chromePath();
  const opts = {
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio", "--disable-dev-shm-usage"]
  };
  if (exe) opts.executablePath = exe;
  return pw.chromium.launch(opts);
}

function ignoreConsole(text) {
  const t = String(text || "");
  if (/favicon\.ico/i.test(t)) return true;
  if (/Download the React DevTools/i.test(t)) return true;
  if (/net::ERR_BLOCKED_BY_CLIENT/i.test(t)) return true;
  if (/net::ERR_FAILED|net::ERR_ABORTED/i.test(t)) return true;
  return false;
}

function watchPage(page, bag, label) {
  page.on("pageerror", function (err) {
    bag.pageErrors.push(label + ": " + (err && err.message ? err.message : String(err)));
  });
  page.on("console", function (msg) {
    const text = msg.text();
    if (/permission[_ ]denied/i.test(text)) bag.permission.push(label + ": " + text);
    if (msg.type() === "error" && !ignoreConsole(text)) bag.consoleErrors.push(label + ": " + text);
  });
  page.on("response", function (res) {
    const url = res.url();
    if (res.status() >= 400 && /127\.0\.0\.1|localhost/.test(url) && !/favicon\.ico/.test(url)) {
      bag.consoleErrors.push(label + ": HTTP " + res.status() + " " + url);
    }
  });
}

async function seedGuest(context) {
  await context.addInitScript(function () {
    try {
      localStorage.setItem("gn-login", "guest");
      localStorage.setItem("gn-profile-set", "1");
      localStorage.setItem("gn-display-name", "Alex");
    } catch (e) {}
  });
}

async function newTv(browser, bag) {
  const ctx = await browser.newContext({ viewport: TV });
  await seedGuest(ctx);
  const page = await ctx.newPage();
  watchPage(page, bag, "tv");
  page._cnCtx = ctx;
  return page;
}

async function newPhone(browser, bag, name) {
  const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  await seedGuest(ctx);
  const page = await ctx.newPage();
  watchPage(page, bag, name || "phone");
  page._cnCtx = ctx;
  page._cnName = name || "Alex";
  return page;
}

async function closePages(pages) {
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (!page) continue;
    try { await page.close(); } catch (e) {}
    try { if (page._cnCtx) await page._cnCtx.close(); } catch (e2) {}
  }
}

async function until(label, ms, fn) {
  const t = Date.now();
  let last = "";
  while (Date.now() - t < ms) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) { last = e && e.message ? e.message : String(e); }
    await sleep(200);
  }
  throw new Error("timeout: " + label + (last ? " (" + last + ")" : ""));
}

async function visible(page, sel) {
  const loc = page.locator(sel).first();
  if (!(await loc.count())) return false;
  return loc.isVisible().catch(function () { return false; });
}

async function clickIf(page, sel, timeout) {
  const loc = page.locator(sel).first();
  try {
    await loc.waitFor({ state: "visible", timeout: timeout || 2500 });
    if (await loc.isDisabled().catch(function () { return false; })) return false;
    await loc.click({ timeout: 4000 });
    return true;
  } catch (e) {
    return false;
  }
}

async function fillIf(page, sel, value) {
  const loc = page.locator(sel).first();
  if (!(await loc.count())) return false;
  if (!(await loc.isVisible().catch(function () { return false; }))) return false;
  await loc.fill(String(value));
  return true;
}

function withEmu(url) {
  return url + (url.indexOf("?") === -1 ? "?" : "&") + "emu=1";
}

async function readCode(page) {
  const sels = ["#tv-code", "#tv-code-big", "#pk-room-code", "#tv-room", "#rt-code"];
  for (let i = 0; i < sels.length; i++) {
    const loc = page.locator(sels[i]).first();
    if (!(await loc.count())) continue;
    const text = ((await loc.innerText().catch(function () { return ""; })) || "").toUpperCase().replace(/[^A-Z]/g, "");
    if (/^[A-Z]{4}$/.test(text)) return text;
  }
  return "";
}

async function waitCode(page, ms) {
  return until("room code", ms || 25000, async function () {
    const code = await readCode(page);
    return /^[A-Z]{4}$/.test(code) ? code : "";
  });
}

async function joinGame(page, base, joinPath, code, name) {
  const url = withEmu(base + "/" + joinPath.replace(/^\//, "") + (joinPath.indexOf("?") === -1 ? "?" : "&") + "room=" + code + "&name=" + encodeURIComponent(name));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await sleep(400);
  if (await visible(page, "#name-in")) {
    await page.fill("#name-in", name);
    await clickIf(page, "#name-form button", 4000);
  }
  if (await visible(page, "#join-code")) {
    await fillIf(page, "#join-code", code);
    await page.fill("#join-name", name).catch(function () {});
    if (await visible(page, "#join-av button")) {
      const free = page.locator("#join-av button:not(.is-taken)").first();
      if (await free.count()) await free.click().catch(function () {});
    }
    const submit = page.locator("#join-submit, #join-form button[type=submit]").first();
    await until("join enabled " + name, 12000, async function () {
      if (!(await submit.count())) return false;
      return !(await submit.isDisabled().catch(function () { return true; }));
    }).catch(function () {});
    await submit.click({ timeout: 8000 }).catch(function () {});
  }
  await until("joined " + name, 20000, async function () {
    const err = await page.locator("#error, .error, #join-error").first().innerText().catch(function () { return ""; });
    if (/different game|No room|expired|ended/i.test(err)) throw new Error(name + " could not join: " + err);
    const gate = await visible(page, "#gate");
    const joinForm = await visible(page, "#join-form");
    const nameForm = await visible(page, "#name-form");
    if (gate || joinForm || nameForm) return false;
    return true;
  });
}

async function clickStart(pages) {
  const sels = ["#tv-start", "#rt-start", "#start", "#host-start", "#lobby-start", "#pass-start"];
  for (let p = 0; p < pages.length; p++) {
    for (let s = 0; s < sels.length; s++) {
      const loc = pages[p].locator(sels[s]).first();
      const count = await Promise.race([
        loc.count(),
        new Promise(function (resolve) { setTimeout(function () { resolve(0); }, 5000); })
      ]);
      if (!count) continue;
      const vis = await Promise.race([
        loc.isVisible().catch(function () { return false; }),
        new Promise(function (resolve) { setTimeout(function () { resolve(false); }, 5000); })
      ]);
      if (!vis) continue;
      const disabled = await Promise.race([
        loc.isDisabled().catch(function () { return false; }),
        new Promise(function (resolve) { setTimeout(function () { resolve(true); }, 5000); })
      ]);
      if (disabled) continue;
      await loc.click({ timeout: 4000, force: true, noWaitAfter: true });
      return true;
    }
  }
  return false;
}

async function quitTv(tv, base) {
  if (await clickIf(tv, "#tv-change", 2000)) {
    await sleep(400);
    await clickIf(tv, "button:has-text('Quit game')", 2000);
    await clickIf(tv, "[data-act='quit']", 1500);
    await sleep(600);
    return;
  }
  if (base) await tv.goto(base + "/tv-picker.html?emu=1", { waitUntil: "domcontentloaded" }).catch(function () {});
}

async function phonesNotStranded(phones) {
  const stranded = [];
  for (let i = 0; i < phones.length; i++) {
    const page = phones[i];
    const url = page.url();
    const playLive = (await visible(page, "#play")) || (await visible(page, "#pad")) || (await visible(page, "#btn-atk"));
    const canLeave = (await visible(page, "#player-leave")) ||
      (await visible(page, "#leave")) ||
      (await visible(page, "#play-leave")) ||
      (await visible(page, "a[href*='index.html']")) ||
      (await visible(page, "#gate")) ||
      /index\.html|tv-picker|lobby|menu\.html/.test(url);
    if (playLive && !canLeave) stranded.push(page._cnName || ("phone" + i));
  }
  return stranded;
}

function tvPageFor(game) {
  if (game.tvStart === "hub") return "tv.html?pick=" + game.id;
  if (game.tvStart) return game.tvStart;
  if (game.engine === "trivia" || game.play) return "tv.html?pick=trivia";
  return "";
}

function joinPathFor(game) {
  if (game.engine === "trivia" || game.play) {
    const play = game.play || (game.id === "trivia" ? "" : game.id);
    return "companions/trivia/index.html" + (play ? "?play=" + play : "");
  }
  const href = String(game.href || "").split("?")[0];
  return href;
}

module.exports = {
  TV: TV,
  PHONE: PHONE,
  NAMES: NAMES,
  sleep: sleep,
  startServer: startServer,
  launchBrowser: launchBrowser,
  watchPage: watchPage,
  newTv: newTv,
  newPhone: newPhone,
  closePages: closePages,
  until: until,
  visible: visible,
  clickIf: clickIf,
  fillIf: fillIf,
  withEmu: withEmu,
  waitCode: waitCode,
  joinGame: joinGame,
  clickStart: clickStart,
  quitTv: quitTv,
  phonesNotStranded: phonesNotStranded,
  tvPageFor: tvPageFor,
  joinPathFor: joinPathFor
};
