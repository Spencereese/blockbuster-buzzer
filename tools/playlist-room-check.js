
const E = require("/workspace/playlist-wt/tools/playlist-e2e.js");
const { log, room } = E;
const NS = "game-night-hub-sr-default-rtdb";
async function join(b, code, name) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", isMobile: true, hasTouch: true })).newPage();
  await p.goto(E.B + "companions/lobby/?room=" + code + "&emu=1");
  await p.waitForSelector("#name-in", { timeout: 15000 });
  await p.fill("#name-in", name);
  await p.click("text=JOIN");
  await p.waitForTimeout(3000);
  return p;
}
const names = async (code) => Object.values((await room(code) || {}).players || {}).map(p => p.name + (p.on === false ? "(off)" : "")).join(",");
(async () => {
  const { chromium } = E;
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const tv = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: "block" })).newPage();
  await tv.goto(E.B + "tv-picker.html?emu=1");
  await tv.waitForTimeout(4000);
  const code = new URL(tv.url()).searchParams.get("room");
  const ps = [];
  for (const n of ["Alexandria Rose", "Bartholomew", "Maximiliano"]) ps.push(await join(b, code, n));
  log("room", code, "joined", await names(code));
  // leave and rejoin same phone
  await ps[1].click("a.icon-btn");
  await ps[1].waitForTimeout(800);
  await ps[1].evaluate(() => { const b = document.querySelector('[data-gnl="leave"]'); if (b) b.click(); });
  await ps[1].waitForTimeout(3000);
  log("Bartholomew left", await names(code), ps[1].url());
  await ps[1].goto(E.B + "companions/lobby/?room=" + code + "&emu=1");
  await ps[1].waitForTimeout(3000);
  if (await ps[1].locator("#name-in").isVisible().catch(() => false)) { await ps[1].fill("#name-in", "Bartholomew"); await ps[1].click("text=JOIN"); await ps[1].waitForTimeout(3000); }
  log("rejoined same phone", await names(code), ps[1].url().split("companions/")[1]);
  // rejoin from another device
  await ps[2].click("a.icon-btn");
  await ps[2].waitForTimeout(800);
  await ps[2].evaluate(() => { const b = document.querySelector('[data-gnl="leave"]'); if (b) b.click(); });
  await ps[2].waitForTimeout(3000);
  log("Maximiliano left", await names(code));
  const other = await join(b, code, "Maximiliano");
  log("rejoined from another device", await names(code), other.url().split("companions/")[1]);
  // normal game picking without playlist
  await ps[0].click('[data-game="close"]').catch(e => log("pick close failed"));
  await tv.waitForTimeout(4000);
  let r = await room(code);
  log("normal pick Close Enough", "game", r.game, "playlist", JSON.stringify(r.playlist || null), "tv", tv.url().split("/").slice(-2).join("/"), "host", ps[0].url().split("companions/")[1]);
  // clear room from TV: go back to picker first if needed
  if (!/tv-picker/.test(tv.url())) { await tv.click("#tv-change").catch(() => log("tv back failed")); await tv.waitForTimeout(1500); await tv.evaluate(() => { const b = document.querySelector('[data-gnl="leave"]'); if (b) b.click(); }); await tv.waitForTimeout(4000); }
  log("tv url", tv.url());
  await tv.click("#pk-new").catch(() => log("pk-new click failed"));
  await tv.waitForTimeout(800);
  log("new room confirm", await tv.evaluate(() => [...document.querySelectorAll("button")].filter(e => e.offsetParent).map(e => e.id + ":" + e.innerText.trim().slice(0, 20)).join(" | ")));
  await tv.evaluate(() => { const b = [...document.querySelectorAll("button")].find(e => e.offsetParent && /^(clear|new room|yes|confirm)/i.test(e.innerText.trim()) && e.id !== "pk-new"); if (b) b.click(); });
  await tv.waitForTimeout(5000);
  const code2 = new URL(tv.url()).searchParams.get("room");
  const old = await room(code);
  log("after new room", "old", code, old ? "still exists game " + old.game : "gone", "new", code2);
  const pj = await join(b, code, "Old Room Guest").catch(e => null);
  log("join old code", pj ? pj.url() + " || " + (await E.txt(pj, 160)) : "failed", "old players", old ? await names(code) : "-");
  const pn = await join(b, code2, "New Room Guest");
  log("join new code", await names(code2));
  await b.close();
})().catch(e => console.log("ERR", e.stack));
