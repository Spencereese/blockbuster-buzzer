
const E = require("/workspace/playlist-wt/tools/playlist-e2e.js");
const { log, room } = E;
const NAMES = ["Alexandria Rose", "Bartholomew Montgomery", "Maximiliano Fernandez", "Konstantinos Papadopoulos", "Wilhelmina Featherstone", "Bartholomew Jr", "Maximiliano", "Genevieve"];
async function shot(p, name) { await p.screenshot({ path: E.SHOTS + name }); log("shot", name); }
async function sizes(p) {
  return p.evaluate(() => {
    const roots = [...document.querySelectorAll(".gnp-tv-layer, .gnp-phone-overlay, #gnp-phone-overlay, .gnp-phone-bar")]
      .filter(e => !e.hidden);
    const visRoots = roots.filter(e => !e.hidden && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden");
    const els = [];
    for (const root of visRoots) {
      for (const e of root.querySelectorAll("*")) {
        const text = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        if (!text) continue;
        const cs = getComputedStyle(e);
        if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        els.push(e);
      }
    }
    let min = null, minEl = "";
    for (const e of els) {
      const f = parseFloat(getComputedStyle(e).fontSize);
      if (min === null || f < min) { min = f; minEl = (e.className || e.tagName) + ":" + e.textContent.trim().slice(0, 28); }
    }
    const cut = els.filter(e => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < -1 || r.left < -1; }).map(e => e.textContent.trim().slice(0, 20));
    return { n: els.length, min: min === null ? null : Math.round(min * 10) / 10, minEl, cut: cut.join(","), roots: visRoots.map(e => e.className).join("|") };
  });
}
async function where(tv, pages, code, label) {
  const r = await room(code);
  const tvPath = new URL(tv.url()).pathname;
  log(label, E.pline(r), "TV", tvPath);
  for (const [i, p] of pages.entries()) log("   P" + i, new URL(p.url()).pathname);
}
async function run(vp, tag) {
  const { b, tv, code, pages } = await E.setup(NAMES, vp);
  const host = pages[0];
  await E.seedRng(host, 674);
  await tv.click("#pk-playlist"); await tv.waitForTimeout(1000);
  await host.click("#playlist-btn"); await host.waitForTimeout(1000);
  await shot(tv, "tv-length-picker-" + tag + ".png");
  await shot(host, "phone-length-picker-" + tag + ".png");
  log(tag, "picker sizes tv", JSON.stringify(await sizes(tv)));
  log(tag, "picker sizes phone", JSON.stringify(await sizes(host)));
  log(tag, "picker text tv", await tv.evaluate(() => { const l = document.querySelector(".gnp-tv-layer"); return l && !l.hidden ? l.innerText.replace(/\s+/g, " ").slice(0, 180) : "closed"; }));
  // Whole Evening on the TV panel, by remote
  await tv.keyboard.press("ArrowRight"); await tv.waitForTimeout(250);
  await tv.keyboard.press("ArrowRight"); await tv.waitForTimeout(250);
  await tv.keyboard.press("Enter"); await tv.waitForTimeout(900);
  const evening = await tv.evaluate(() => { const s = document.querySelector(".gnp-len.is-on"); return s ? s.innerText.replace(/\s+/g, " ") : ""; });
  log(tag, "evening control on tv", evening);
  await E.clickIf(host, '[data-gnp="pick-len"][data-len="evening"]'); await host.waitForTimeout(1200);
  log(tag, "evening lineup", await tv.evaluate(() => [...document.querySelectorAll(".gnp-line-name")].map(e => e.textContent).join(", ")));
  await shot(tv, "tv-evening-picker-" + tag + ".png");
  log(tag, "evening sizes tv", JSON.stringify(await sizes(tv)));
  log(tag, "evening sizes phone", JSON.stringify(await sizes(host)));
  log(tag, "evening text tv", await tv.evaluate(() => { const l = document.querySelector(".gnp-tv-layer"); return l && !l.hidden ? l.innerText.replace(/\s+/g, " ").slice(0, 220) : "closed"; }));
  await E.clickIf(host, '[data-gnp="pick-len"][data-len="1h"]'); await host.waitForTimeout(1000);
  await host.click('[data-gnp="start-playlist"]');
  await tv.waitForTimeout(2000);
  await shot(tv, "tv-intro-" + tag + ".png");
  await shot(host, "phone-intro-" + tag + ".png");
  log(tag, "intro sizes tv", JSON.stringify(await sizes(tv)));
  log(tag, "intro sizes phone", JSON.stringify(await sizes(host)));
  await tv.waitForTimeout(7000);
  await shot(host, "phone-host-controls-" + tag + ".png");
  // skip through to done
  for (let k = 0; k < 10; k++) {
    const r = await room(code);
    if (!r.playlist || !r.playlist.active || r.playlist.phase === "done") break;
    await E.clickIf(host, '[data-gnp="ask-skip"]'); await host.waitForTimeout(500);
    await E.clickIf(host, '[data-gnp="confirm-skip"]'); await host.waitForTimeout(1500);
    await E.clickIf(host, '[data-gnp="launch-now"]'); await tv.waitForTimeout(7500);
    await where(tv, pages, code, tag + " skip " + k);
  }
  await tv.waitForTimeout(1500);
  await where(tv, pages, code, tag + " end");
  await shot(tv, "tv-finish-" + tag + ".png");
  await shot(host, "phone-finish-" + tag + ".png");
  await pages[1].screenshot({ path: E.SHOTS + "phone-finish-guest-" + tag + ".png" });
  log(tag, "finish sizes tv", JSON.stringify(await sizes(tv)));
  log(tag, "finish sizes phone", JSON.stringify(await sizes(host)));
  await b.close();
}
(async () => {
  await run({ width: 1920, height: 1080 }, "1080");
  await run({ width: 1280, height: 720 }, "720");
})().catch(e => console.log("ERR", e.stack));
