/* TV 1280x720 plus three phones. Play Trivia, Close Enough, and Wheel,
   end the night, and check the recap, the card PNG, the cup banner, and
   phone standings.
   node tools/night-recap-test.js
   CHROME_PATH can point at Chrome. */
"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const pw = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const OUT = "/opt/cursor/artifacts";
const CHROME = process.env.CHROME_PATH || "/opt/google/chrome/chrome";
const NAMES = ["Caleb", "Mia", "Noah"];
const fails = [];

function ok(cond, msg, extra) {
  if (cond) console.log("ok   " + msg);
  else {
    fails.push(msg);
    console.log("FAIL " + msg + (extra !== undefined ? " " + JSON.stringify(extra).slice(0, 400) : ""));
  }
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function startServer() {
  const MIME = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json",
    ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
    ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".webmanifest": "application/manifest+json"
  };
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(ROOT, "." + rel);
    if (file !== ROOT && file.indexOf(ROOT + path.sep) !== 0) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end("not found"); return; }
    res.setHeader("Content-Type", MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function until(label, ms, fn) {
  const t = Date.now();
  let last = "";
  let logged = 0;
  while (Date.now() - t < ms) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) { last = e.message || String(e); }
    const sec = Math.floor((Date.now() - t) / 1000);
    if (sec >= logged + 15) { logged = sec; console.log("  ..." + label + " " + sec + "s"); }
    await sleep(350);
  }
  throw new Error("timeout: " + label + (last ? " (" + last + ")" : ""));
}

async function shot(page, name) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, name);
  await page.screenshot({ path: file });
  console.log("shot " + file);
  return file;
}

async function main() {
  const { server, port } = await startServer();
  const base = "http://127.0.0.1:" + port + "/";
  const browser = await pw.chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"]
  });
  const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const phoneCtx = [];
  for (let i = 0; i < 3; i++) phoneCtx.push(await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }));
  const tv = await tvCtx.newPage();
  const phones = [];
  for (let i = 0; i < 3; i++) phones.push(await phoneCtx[i].newPage());
  const pages = [tv].concat(phones);
  pages.forEach((p) => {
    p.on("pageerror", (err) => console.log("pageerror " + p.url().slice(0, 80) + " " + err.message));
  });

  try {
    await tv.goto(base + "tv-picker.html", { waitUntil: "domcontentloaded" });
    const code = await until("room code", 30000, async () => {
      const t = await tv.locator("#pk-room-code").innerText().catch(() => "");
      return /^[A-Z]{4}$/.test((t || "").trim()) ? t.trim() : "";
    });
    console.log("room " + code);
    ok(true, "TV opened a room " + code);

    await phones[0].goto(base + "companions/lobby/?room=" + code + "&name=" + NAMES[0], { waitUntil: "domcontentloaded" });
    await until("Caleb hosts", 30000, async () => phones[0].locator("#end-night").isVisible().catch(() => false));
    for (let i = 1; i < 3; i++) {
      await phones[i].goto(base + "companions/lobby/?room=" + code + "&name=" + NAMES[i], { waitUntil: "domcontentloaded" });
    }
    await until("three players", 30000, async () => {
      const n = await tv.locator("#pk-room-who li").count();
      return n >= 3 ? n : 0;
    });
    ok(true, "three phones joined");
    await until("host games", 20000, async () => phones[0].locator("[data-game='trivia']").isVisible().catch(() => false));

    await playTrivia(phones, tv);
    await backToPicker(tv, phones);
    await playClose(phones, tv);
    await backToPicker(tv, phones);
    await playWheel(phones, tv);
    await backToPicker(tv, phones);

    const games = await tv.evaluate(() => (window.GNNight ? window.GNNight.count() : 0));
    ok(games >= 3, "night recorded " + games + " games", games);

    const offer = await tv.locator("#gn-offer").isVisible().catch(() => false);
    ok(offer, "recap offered after a few games");

    await (await hostPage(phones)).locator("#end-night").click();
    await until("recap", 20000, async () => {
      const on = await tv.locator("#gn-recap").isVisible().catch(() => false);
      return on ? true : 0;
    });
    const lines = await tv.evaluate(() => (window.GNRecap ? window.GNRecap.lines() : []));
    console.log("lines " + JSON.stringify(lines));
    const blob = lines.join(" ");
    ok(/Trivia Night/.test(blob), "recap names Trivia");
    ok(/Close Enough/.test(blob), "recap names Close Enough");
    ok(/Wheel of Misfortune/.test(blob), "recap names Wheel");
    ok(/wins|tie|No winner/.test(blob), "recap names a result");
    ok(/Fastest|Closest|Bankrupt|leads /.test(blob), "recap has a standout or the cup");
    ok(!/ and \w+ and /.test(blob), "ties are listed with a comma");
    await sleep(9000);
    await shot(tv, "recap-tv.png");

    var skip = tv.locator("#gn-recap-skip");
    if (await skip.count() && await skip.isVisible().catch(() => false)) await skip.click();
    else await tv.locator(".gnv-skip").click();
    await until("host gone", 8000, async () => {
      const live = await tv.locator(".gnv.is-live").count();
      return live ? 0 : true;
    }).catch(() => {});
    await until("banner", 15000, async () => {
      const t = await tv.locator("#pk-cup").innerText().catch(() => "");
      return /leads /.test(t) ? t : "";
    }).then((t) => ok(true, "cup banner: " + t)).catch((e) => ok(false, e.message));
    const chips = await tv.locator(".pk-filters").innerText();
    ok(/Players/.test(chips) && /Time/.test(chips) && /Sound/.test(chips) && /Rules/.test(chips) && /End night/.test(chips) && /Code/.test(chips), "picker chips: " + chips.replace(/\s+/g, " "));
    await shot(tv, "cup-banner.png");

    const lobby = await tv.evaluate(() => (window.GnTvLobby && window.GnTvLobby.code()) || "");
    await phones[0].goto(base + "cup.html?room=" + lobby, { waitUntil: "domcontentloaded" });
    await until("standings", 20000, async () => phones[0].locator("#cup-rows li").count());
    const standings = await phones[0].locator("#cup-rows").innerText();
    console.log("standings\n" + standings);
    ok(/Caleb|Mia|Noah/.test(standings), "phone standings list a player");
    ok(/\d+/.test(standings), "phone standings show points");
    const cardOn = await until("recap card", 15000, async () => {
      const hidden = await phones[0].locator("#cup-card").getAttribute("hidden");
      const src = await phones[0].locator("#cup-card").getAttribute("src");
      return hidden === null && src && src.indexOf("data:image/png") === 0 ? src : "";
    }).catch(() => "");
    ok(!!cardOn, "phone built a recap card PNG");
    if (cardOn) {
      const buf = Buffer.from(cardOn.split(",")[1], "base64");
      const png = path.join(OUT, "recap-card.png");
      fs.writeFileSync(png, buf);
      ok(buf[0] === 0x89 && buf[1] === 0x50, "PNG magic bytes", buf.slice(0, 4));
      console.log("png " + png + " " + buf.length + " bytes");
    }
    await shot(phones[0], "cup-standings.png");
    const downloadP = phones[0].waitForEvent("download", { timeout: 8000 }).catch(() => null);
    await phones[0].locator("#cup-share").click();
    const dl = await downloadP;
    ok(!!dl || !!cardOn, "share fell back to a PNG download or the card was ready");
    if (dl) console.log("download " + dl.suggestedFilename());
  } catch (err) {
    ok(false, err && err.stack ? err.stack.split("\n")[0] : String(err));
    try { await shot(tv, "recap-fail-tv.png"); } catch (e) {}
    try { await shot(phones[0], "recap-fail-phone.png"); } catch (e) {}
  } finally {
    await browser.close();
    server.close();
  }
  if (fails.length) {
    console.log(fails.length + " failed");
    process.exit(1);
  }
  console.log("night recap test passed");
}

async function hostPage(phones) {
  for (const p of phones) {
    if (await p.locator("#end-night").isVisible().catch(() => false)) return p;
    if (await p.locator("[data-game='trivia']").isVisible().catch(() => false)) return p;
  }
  return phones[0];
}

async function backToPicker(tv, phones) {
  const over = await tv.evaluate(() => {
    const el = document.getElementById("tv-over");
    return !!(el && !el.hidden);
  }).catch(() => false);
  if (!over) console.log("back: TV not on an over screen, url " + tv.url());
  const back = tv.locator("#tv-change");
  if (await back.count()) await back.click({ force: true });
  else await tv.keyboard.press("Escape");
  await until("picker", 20000, async () => tv.url().indexOf("tv-picker.html") !== -1 ? true : 0);
  const code = await until("new code", 25000, async () => tv.evaluate(() => {
    var live = window.GnTvLobby && window.GnTvLobby.ready && window.GnTvLobby.ready() && window.GnTvLobby.code();
    var shown = (document.getElementById("pk-room-code") || {}).textContent || "";
    shown = String(shown).replace(/\s+/g, "");
    return /^[A-Z]{4}$/.test(live) && live === shown ? live : "";
  }));
  await until("phones home", 25000, async () => {
    let n = 0;
    for (const p of phones) if (p.url().indexOf("lobby") !== -1 && p.url().indexOf(code) !== -1) n += 1;
    if (n >= 2) return n;
    return 0;
  }).catch(async () => {
    console.log("phones did not follow, opening " + code);
    for (let i = 0; i < phones.length; i++) {
      const base = tv.url().replace(/tv-picker\.html.*$/, "");
      await phones[i].goto(base + "companions/lobby/?room=" + code + "&name=" + NAMES[i]);
    }
  });
  await until("host ready", 20000, async () => {
    for (const p of phones) if (await p.locator("[data-game='wheel']").isVisible().catch(() => false)) return true;
    return 0;
  });
  console.log("back on picker " + code);
}

async function playTrivia(phones, tv) {
  console.log("trivia");
  const host = await hostPage(phones);
  await host.locator("[data-game='trivia']").click();
  await until("trivia phone", 25000, async () => host.url().indexOf("/trivia/") !== -1 ? true : 0);
  await until("trivia start", 25000, async () => {
    const b = host.locator("#start");
    if (!(await b.count())) return 0;
    return (await b.isEnabled()) ? true : 0;
  });
  await host.locator("#settings-open").click();
  await host.locator("[data-count='10']").click();
  await host.locator("[data-finale='double']").click();
  const twists = host.locator("#twists-opt");
  if (await twists.isChecked()) await twists.click();
  await host.locator("#settings-done").click();
  await host.locator("#start").click();
  await until("trivia over", 240000, async () => {
    if (await host.locator("#end-actions").isVisible().catch(() => false)) return true;
    for (const p of phones) {
      const choice = p.locator("[data-choice]").first();
      if (await choice.count() && await choice.isVisible().catch(() => false)) await choice.click().catch(() => {});
    }
    return 0;
  });
  await until("trivia tv over", 20000, async () => tv.evaluate(() => {
    const el = document.getElementById("tv-over");
    return el && !el.hidden;
  }));
  console.log("trivia done");
}

async function playClose(phones, tv) {
  console.log("close");
  const host = await hostPage(phones);
  await host.locator("[data-game='close']").click();
  await until("close phone", 25000, async () => host.url().indexOf("/close/") !== -1 ? true : 0);
  await until("close gear", 25000, async () => host.locator("#gear").count());
  await host.locator("#gear").click();
  await until("close settings", 10000, async () => host.locator("[data-cfg-rounds='5']").count());
  await host.locator("[data-cfg-rounds='5']").click();
  await host.locator("[data-cfg-tw='0']").click();
  await host.locator("#sheet-close").click();
  await until("close start", 15000, async () => {
    const b = host.locator("#start");
    return (await b.count()) && (await b.isEnabled()) ? true : 0;
  });
  await host.locator("#start").click();
  const digits = ["1", "2", "5"];
  await until("close over", 180000, async () => {
    for (let i = 0; i < phones.length; i++) {
      const key = phones[i].locator("[data-k='" + digits[i] + "']").first();
      if (await key.count()) {
        await key.click().catch(() => {});
        await key.click().catch(() => {});
        const lock = phones[i].locator("#lock");
        if (await lock.count() && await lock.isEnabled()) await lock.click().catch(() => {});
      }
      const next = phones[i].locator("#ce-next");
      if (await next.count()) await next.click().catch(() => {});
    }
    const again = await host.locator("#again").count();
    return again ? true : 0;
  });
  await until("close tv over", 20000, async () => tv.evaluate(() => {
    const el = document.getElementById("tv-over");
    return el && !el.hidden;
  }));
  console.log("close done");
}

async function playWheel(phones, tv) {
  console.log("wheel");
  const host = await hostPage(phones);
  await host.locator("[data-game='wheel']").click();
  await until("wheel phone", 25000, async () => host.url().indexOf("/wheel/") !== -1 ? true : 0);
  await until("wheel settings", 25000, async () => host.locator("#gear").count());
  await host.locator("#gear").click();
  await until("wheel opts", 25000, async () => host.locator("[data-opt='n'][data-val='2']").count());
  await host.locator("[data-opt='n'][data-val='2']").click();
  await host.locator("[data-opt='timer'][data-val='0']").click();
  await host.locator("[data-opt='bonus'][data-val='0']").click();
  await host.locator("[data-opt='toss'][data-val='0']").click();
  await host.locator("#gear-done").click();
  await sleep(400);
  await until("wheel start", 15000, async () => {
    const b = host.locator("#start");
    return (await b.count()) && (await b.isEnabled()) ? true : 0;
  });
  await host.locator("#start").click();
  let loggedPuzzle = false;
  await until("wheel over", 180000, async () => {
    const answer = await tv.evaluate(() => new Promise((resolve) => {
      const m = /[?&]room=([A-Z]{4})/.exec(location.search);
      const packs = window.WHEEL_PUZZLES || [];
      if (!m || !window.firebase || !firebase.apps || !firebase.apps.length) { resolve(""); return; }
      firebase.database().ref("rooms/" + m[1] + "/wheel/s").once("value", (s) => {
        let state = null;
        try { state = JSON.parse(s.val() || "null"); } catch (e) { state = null; }
        const idx = state && state.pz ? state.pz[(state.r || 1) - 1] : -1;
        const row = packs[idx];
        resolve(row && row[1] ? String(row[1]) : "");
      }, () => resolve(""));
    }));
    if (!loggedPuzzle && answer) { loggedPuzzle = true; console.log("puzzle " + answer); }
    for (const p of phones) {
      const box = p.locator("#solve-text");
      if (await box.count() && answer) {
        await box.fill(answer);
        await p.locator("#solve-go").click().catch(() => {});
      } else if (await p.locator("#act-solve").count()) {
        await p.locator("#act-solve").click().catch(() => {});
      }
      if (await p.locator("#act-next").count()) await p.locator("#act-next").click().catch(() => {});
    }
    return tv.evaluate(() => {
      const el = document.getElementById("tv-over");
      return el && !el.hidden;
    });
  });
  console.log("wheel done");
}

main();
