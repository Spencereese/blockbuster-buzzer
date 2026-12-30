
// Real playlist play-through on the emulator: 1 TV + 3 phones, UI clicks only.
const { chromium } = require("/workspace/gn-tools/node_modules/playwright");
const B = process.env.PL_BASE || "http://127.0.0.1:8765/";
const NS = "game-night-hub-sr-default-rtdb";
const SHOTS = "/workspace/playlist-shots/";
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
async function room(code) { return (await fetch("http://127.0.0.1:9000/rooms/" + code + ".json?ns=" + NS + "&access_token=owner")).json(); }
const txt = (p, n) => p.evaluate((n) => document.body.innerText.replace(/\s+/g, " ").slice(0, n || 220), n).catch(() => "ERR");
const vis = (p) => p.evaluate(() => [...document.querySelectorAll("button,input,textarea,[role=button]")].filter(e => e.offsetParent && !e.disabled && !e.closest(".gnp-phone-bar") && !/data-react/.test([...e.attributes].map(a=>a.name).join())).map(e => (e.tagName + "#" + e.id + [...e.attributes].filter(a => a.name.startsWith("data-")).map(a => "[" + a.name + "=" + a.value.slice(0,8) + "]").join("") + ":" + (e.innerText || e.value || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 24))).join(" | ")).catch(() => "ERR");
async function clickIf(p, sel) { const l = p.locator(sel).first(); try { if (await l.count() && await l.isVisible() && await l.isEnabled()) { await l.click({ timeout: 2000 }); return true; } } catch (e) {} return false; }
function pline(r) { const p = r.playlist || {}; return "game=" + r.game + " pl=" + p.phase + " idx=" + p.index + " id=" + p.gameId + " played=" + p.played + " seq=" + p.seq; }

async function setup(names, vp) {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const tv = await (await b.newContext({ viewport: vp || { width: 1920, height: 1080 }, serviceWorkers: "block" })).newPage();
  await tv.goto(B + "tv-picker.html?emu=1");
  await tv.waitForTimeout(4000);
  const code = new URL(tv.url()).searchParams.get("room");
  const pages = [];
  for (const n of names) {
    const ph = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", isMobile: true, hasTouch: true })).newPage();
    await ph.goto(B + "companions/lobby/?room=" + code + "&emu=1");
    await ph.waitForSelector("#name-in");
    await ph.fill("#name-in", n);
    await ph.click("text=JOIN");
    await ph.waitForTimeout(2500);
    pages.push(ph);
  }
  log("room", code, "players", names.join(", "));
  return { b, tv, code, pages };
}
async function seedRng(host, seed) {
  await host.evaluate((seed) => { let s = seed >>> 0; Math.random = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }, seed);
}
async function openPicker(host, seed, length) {
  await seedRng(host, seed);
  await host.click("#playlist-btn");
  await host.waitForTimeout(800);
  if (length) { await clickIf(host, '[data-gnp="length"][data-len="' + length + '"]'); await host.waitForTimeout(500); }
  const lineup = await host.evaluate(() => [...document.querySelectorAll(".gnp-ph-item b")].map(e => e.textContent).join(", "));
  log("lineup", lineup);
  return lineup;
}

// ---- game players: each returns true when the game reached its own end ----
async function closeSettings(host) {
  await clickIf(host, "#gear"); await host.waitForTimeout(500);
  await clickIf(host, '[data-cfg-rounds="5"]'); await clickIf(host, '[data-cfg-tw="0"]');
  await host.waitForTimeout(400);
  await clickIf(host, "#sheet-close"); await host.waitForTimeout(300);
}
async function playClose(pages, code, tv) {
  const host = pages[0];
  await closeSettings(host);
  log("close cfg", JSON.stringify((await room(code)).close.cfg));
  log("close start", await clickIf(host, "#start"));
  for (let step = 0; step < 240; step++) {
    const r = await room(code);
    const st = r.close && r.close.g && r.close.g.stage;
    if (st === "over") { log("close reached stage over by UI"); return true; }
    for (const [i, p] of pages.entries()) {
      const lock = p.locator("#lock");
      if (await lock.count() && await lock.isVisible().catch(()=>false)) {
        if (!(await lock.isEnabled())) {
          for (const d of String(20 + i * 3 + step % 7).split("")) await clickIf(p, '[data-k="' + d + '"]');
          for (let k = 0; k < 3 && !(await lock.isEnabled()); k++) await clickIf(p, '[data-k="5"]');
        }
        if (await lock.isEnabled()) await clickIf(p, "#lock");
      }
      // host advances reveals
      await p.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find(e => e.offsetParent && !e.disabled && /^(next|reveal|next round|continue)/i.test(e.innerText.trim()) && !e.closest(".gnp-phone-bar"));
        if (b) b.click();
      }).catch(()=>{});
    }
    if (step % 15 === 0) log("close step", step, st, (await vis(host)).slice(0, 300));
    await host.waitForTimeout(700);
  }
  return false;
}
async function triviaSettings(host, count) {
  await clickIf(host, "#settings-open"); await host.waitForTimeout(600);
  const ok = await clickIf(host, '[data-count="' + count + '"]');
  await host.waitForTimeout(300);
  await clickIf(host, "#settings-done"); await host.waitForTimeout(300);
  return ok;
}
async function playTrivia(pages, code, tv, label) {
  const host = pages[0];
  log(label, "settings count", await triviaSettings(host, 5) || await triviaSettings(host, 10));
  for (const p of pages) { for (const c of ["movies", "geo", "science"]) { await clickIf(p, '[data-cv="' + c + '"]'); await p.waitForTimeout(150); } }
  log(label, "mode", (await room(code)).trivia.mode, "start", await clickIf(host, "#start"));
  let last = "";
  for (let step = 0; step < 400; step++) {
    const r = await room(code);
    const t = r.trivia || {};
    const sig = t.stage + "/" + t.n + "/" + t.mode;
    if (sig !== last) { log(label, "stage", sig, pline(r)); last = sig; }
    if (t.stage === "over") { log(label, "reached stage over by UI"); return true; }
    if (r.playlist && r.playlist.phase !== "playing") { log(label, "playlist left playing", pline(r)); return t.stage === "over"; }
    for (const [i, p] of pages.entries()) {
      await p.evaluate((i) => {
        const ok = (e) => e.offsetParent && !e.disabled && !e.closest(".gnp-phone-bar") && !e.closest(".gnp-phone-modal");
        const btns = [...document.querySelectorAll("button")].filter(ok);
        // Most Likely To / Fib Hunt votes
        const votes = btns.filter(e => e.hasAttribute("data-vote") || e.hasAttribute("data-fv") || e.hasAttribute("data-pick"));
        if (votes.length) { votes[i % votes.length].click(); return; }
        // quiz answers
        const ans = btns.filter(e => e.hasAttribute("data-ans") || e.hasAttribute("data-choice") || /\b(answer|choice|opt)\b/.test(e.className));
        if (ans.length) { ans[(i + 1) % ans.length].click(); return; }
      }, i).catch(()=>{});
      // fib write
      const ta = p.locator("textarea:visible, input[type=text]:visible").first();
      if (await ta.count().catch(()=>0)) {
        try { if (!(await ta.inputValue())) { await ta.fill("A silly guess " + i); } } catch (e) {}
        await p.evaluate(() => { const b = [...document.querySelectorAll("button")].find(e => e.offsetParent && !e.disabled && /send|submit|lock/i.test(e.innerText) && !e.closest(".gnp-phone-bar")); if (b) b.click(); }).catch(()=>{});
      }
    }
    // host advances
    await host.evaluate(() => {
      const b = document.getElementById("advance");
      if (b && b.offsetParent && !b.disabled) b.click();
    }).catch(()=>{});
    if (step % 20 === 0) log(label, "host", (await vis(host)).slice(0, 300));
    await host.waitForTimeout(900);
  }
  return false;
}

require("/workspace/playlist-wt/companions/survey/packs.js");
const PACKS = require("/workspace/playlist-wt/companions/survey/packs.js").SurveyPacks.packs;
const ALLQ = [];
for (const k of Object.keys(PACKS)) { const qs = PACKS[k] && PACKS[k].qs; if (Array.isArray(qs)) ALLQ.push(...qs); }
function answersFor(prompt) { const q = ALLQ.find(q => q.q === prompt); return q ? q.a.map(a => a.t) : []; }

async function playSurvey(pages, code, tv) {
  const host = pages[0];
  await clickIf(host, "#gear"); await host.waitForTimeout(500);
  await clickIf(host, '[data-cfg-rounds="3"]'); await clickIf(host, '[data-cfg-fm="0"]');
  await host.waitForTimeout(300);
  log("survey cfg", JSON.stringify((await room(code)).survey.cfg));
  await clickIf(host, "#sheet-close"); await host.waitForTimeout(300);
  log("survey start", await clickIf(host, "#start"));
  const used = {};
  let last = "";
  for (let step = 0; step < 300; step++) {
    const r = await room(code);
    const g = r.survey && r.survey.g || {};
    let S = {}; try { S = JSON.parse(g.s || "{}"); } catch (e) {}
    const sig = (g.stage || "lobby") + "/" + S.ph + "/" + S.r;
    if (sig !== last) { log("survey", sig, pline(r)); last = sig; }
    if (g.stage === "over" || S.ph === "over") { log("survey reached over by UI"); return true; }
    if (r.playlist && r.playlist.phase !== "playing") { log("survey playlist left playing", pline(r)); return false; }
    for (const [i, p] of pages.entries()) {
      await clickIf(p, "#buzz");
      const inp = p.locator("#ans");
      if (await inp.count() && await inp.isVisible().catch(()=>false)) {
        const prompt = await p.evaluate(() => { const m = document.body.innerText.match(/(Name|Tell me|What|Why|How|Give)[^\n]*[\?]?/); return m ? m[0].trim() : ""; });
        const ans = answersFor(prompt);
        const key = prompt;
        used[key] = used[key] || 0;
        const pick = ans.length ? ans[Math.min(used[key], ans.length - 1)] : "something";
        try {
          await inp.fill(pick);
          if (await clickIf(p, "#ans-send")) { used[key]++; log("survey P" + i, S.ph, "answered", JSON.stringify(pick), "for", JSON.stringify(prompt)); }
        } catch (e) {}
      }
      // host next buttons
      await p.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find(e => e.offsetParent && !e.disabled && /^(next|continue|next round)/i.test(e.innerText.trim()) && !e.closest(".gnp-phone-bar"));
        if (b) b.click();
      }).catch(()=>{});
    }
    if (step % 20 === 0) log("survey host", (await vis(host)).slice(0, 300), "||", await txt(host, 200));
    await host.waitForTimeout(800);
  }
  return false;
}


async function playCharades(pages, code, tv) {
  const host = pages[0];
  await clickIf(host, "#gear"); await host.waitForTimeout(500);
  await clickIf(host, '[data-cfg-rounds="2"]'); await clickIf(host, '[data-cfg-secs="30"]');
  await host.waitForTimeout(400);
  await clickIf(host, "#sheet-close"); await host.waitForTimeout(400);
  log("charades cfg", JSON.stringify((await room(code)).charades.cfg), "start", await clickIf(host, "#start"));
  let last = "";
  for (let step = 0; step < 300; step++) {
    const r = await room(code);
    const g = (r.charades && r.charades.g) || {};
    let S = {}; try { S = JSON.parse(g.s || "{}"); } catch (e) {}
    const sig = g.stage + "/" + S.ph + "/" + S.r;
    if (sig !== last) { log("charades", sig, pline(r)); last = sig; }
    if (g.stage === "over") { log("charades reached over by UI"); return true; }
    if (r.playlist && r.playlist.phase !== "playing") { log("charades playlist left playing", pline(r)); return false; }
    for (const p of pages) {
      await clickIf(p, "#go");
      await clickIf(p, "#got");
      await clickIf(p, "#next");
    }
    await host.waitForTimeout(700);
  }
  return false;
}

module.exports = { playCharades, playSurvey, chromium, B, room, txt, vis, clickIf, setup, seedRng, openPicker, playClose, playTrivia, pline, log, SHOTS };
