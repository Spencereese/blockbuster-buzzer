
const E = require("/workspace/playlist-wt/tools/playlist-e2e.js");
const { log, room } = E;
const NAMES = ["Alexandria Rose", "Bartholomew", "Maximiliano"];
async function skipTo(host, tv, code, id) {
  for (let k = 0; k < 8; k++) {
    const r = await room(code);
    if (r.playlist.gameId === id && r.playlist.phase === "playing") return true;
    await E.clickIf(host, '[data-gnp="ask-skip"]'); await host.waitForTimeout(500);
    await E.clickIf(host, '[data-gnp="confirm-skip"]'); await host.waitForTimeout(1500);
    await E.clickIf(host, '[data-gnp="launch-now"]'); await tv.waitForTimeout(8000);
  }
  return false;
}
async function bar(p) { return p.evaluate(() => [...document.querySelectorAll(".gnp-phone-bar [data-gnp]")].map(e => e.getAttribute("data-gnp") + ":" + e.innerText.trim()).join(" | ")).catch(() => "ERR"); }
async function banner(tv) { return tv.evaluate(() => { const b = document.querySelector(".gnp-tv-banner, .gnp-tv-next, [class*=gnp-tv]"); return b ? b.className + " :: " + b.innerText.replace(/\s+/g, " ") : "none"; }).catch(() => "ERR"); }

async function launches() {
  for (const target of ["ringout", "mole", "blitz", "wagers"]) {
    const { b, tv, code, pages } = await E.setup(NAMES);
    const host = pages[0];
    await E.openPicker(host, 674);
    await host.click('[data-gnp="start-playlist"]');
    await tv.waitForTimeout(9000);
    let found = false;
    for (let k = 0; k < 6 && !found; k++) {
      let r = await room(code);
      if (r.playlist.items.split(",").includes(target)) { found = await skipTo(host, tv, code, target); break; }
      // swap next until target appears
      const before = r.playlist.items;
      await E.clickIf(host, '[data-gnp="swap-next"]'); await host.waitForTimeout(1200);
      r = await room(code);
      log(target, "swap", before, "->", r.playlist.items);
      if (k === 5) break;
    }
    await tv.waitForTimeout(1500);
    const r = await room(code);
    log("LAUNCH", target, "found", found, E.pline(r), "items", r.playlist.items);
    log("   TV", tv.url().split("/").slice(-2).join("/"), "banner:", await banner(tv), "||", await E.txt(tv, 160));
    for (const [i, p] of pages.entries()) log("   P" + i, p.url().split("companions/")[1], "bar:", await bar(p));
    await tv.screenshot({ path: E.SHOTS + "probe-launch-" + target + "-tv.png" });
    await host.screenshot({ path: E.SHOTS + "probe-launch-" + target + "-host.png" });
    await b.close();
  }
}

async function controls() {
  const { b, tv, code, pages } = await E.setup(NAMES);
  const host = pages[0];
  await E.openPicker(host, 674);
  await host.click('[data-gnp="start-playlist"]');
  await tv.waitForTimeout(2500);
  log("intro", E.pline(await room(code)));
  // TV reload right after launch
  await tv.waitForTimeout(6000);
  log("launched", E.pline(await room(code)));
  await tv.reload(); await tv.waitForTimeout(4000);
  log("TV reload after launch", E.pline(await room(code)), tv.url().split("/").slice(-2).join("/"), await E.txt(tv, 120));
  // swap next
  let r = await room(code);
  const before = r.playlist.items;
  await E.clickIf(host, '[data-gnp="swap-next"]'); await host.waitForTimeout(1500);
  r = await room(code);
  log("swap next", before, "->", r.playlist.items, E.pline(r));
  // skip
  await E.clickIf(host, '[data-gnp="ask-skip"]'); await host.waitForTimeout(500);
  await E.clickIf(host, '[data-gnp="confirm-skip"]'); await tv.waitForTimeout(2000);
  log("skip", E.pline(await room(code)));
  await E.clickIf(host, '[data-gnp="launch-now"]'); await tv.waitForTimeout(8000);
  log("after skip launch", E.pline(await room(code)), "host", host.url().split("companions/")[1]);
  // late joiner
  const late = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", isMobile: true, hasTouch: true })).newPage();
  await late.goto(E.B + "companions/lobby/?room=" + code + "&emu=1");
  await late.waitForSelector("#name-in");
  await late.fill("#name-in", "Late Larry");
  await late.click("text=JOIN");
  await late.waitForTimeout(5000);
  r = await room(code);
  log("late joiner", late.url().split("companions/")[1], "players", Object.values(r.players || {}).map(p => p.name).join(","), "bar:", await bar(late));
  // stop
  await E.clickIf(host, '[data-gnp="ask-stop"]'); await host.waitForTimeout(700);
  log("stop modal", await host.evaluate(() => { const m = document.querySelector(".gnp-phone-modal"); return m && !m.hidden ? m.innerText.replace(/\s+/g, " ") + " :: " + [...m.querySelectorAll("[data-gnp]")].map(e => e.getAttribute("data-gnp")).join(",") : "none"; }));
  await host.screenshot({ path: E.SHOTS + "probe-stop-confirm.png" });
  await E.clickIf(host, '[data-gnp="confirm-stop"]'); await tv.waitForTimeout(3000);
  r = await room(code);
  log("after stop", E.pline(r), "playlist", JSON.stringify(r.playlist || null), "host", host.url().split("companions/")[1], "tv", tv.url().split("/").slice(-2).join("/"));
  await b.close();
}
(async () => {
  const which = process.argv[2] || "all";
  if (which !== "controls") await launches();
  if (which !== "launches") await controls();
})().catch(e => console.log("ERR", e.stack));
