/* Per-game couch-night adapters. Add a game by exporting another id here.
   The runner discovers games from registry.js and fails if an adapter is missing. */
"use strict";

const fs = require("fs");
const path = require("path");
const { ROOT } = require("./discover");
const lib = require("./lib");

function minPlayers(game, fallback) {
  const n = game.players && game.players[0] ? game.players[0] : fallback;
  return Math.max(1, n || fallback || 2);
}

function phoneCount(game, aim) {
  const min = minPlayers(game, 2);
  const max = game.players && game.players[1] ? game.players[1] : 8;
  let n = Math.max(aim || 4, min);
  if (n > max) n = max;
  if (n < min) n = min;
  return n;
}

async function openTvRoom(session, game, extra) {
  const page = session.tv;
  let rel = lib.tvPageFor(game);
  if (!rel) throw new Error(game.id + " has no TV start path");
  rel = lib.withEmu(rel);
  if (extra) rel += (rel.indexOf("?") === -1 ? "?" : "&") + extra;
  await page.goto(session.base + "/" + rel, { waitUntil: "domcontentloaded" });
  const code = await lib.waitCode(page, 30000);
  session.code = code;
  return code;
}

async function joinPhones(session, game, count) {
  const join = lib.joinPathFor(game);
  session.phones = [];
  for (let i = 0; i < count; i++) {
    const phone = await lib.newPhone(session.browser, session.bag, lib.NAMES[i]);
    session.phones.push(phone);
    await lib.joinGame(phone, session.base, join, session.code, lib.NAMES[i]);
  }
}

async function startRound(session) {
  await lib.sleep(600);
  const started = await lib.clickStart([session.tv].concat(session.phones));
  if (!started) {
    await lib.until("start control", 15000, async function () {
      return lib.clickStart([session.tv].concat(session.phones));
    });
  }
  await lib.sleep(800);
}

async function quitAndCheck(session) {
  await lib.quitTv(session.tv, session.base);
  await lib.sleep(800);
  await lib.until("phones leave after quit", 12000, async function () {
    const stranded = await lib.phonesNotStranded(session.phones);
    return stranded.length ? false : true;
  }).catch(async function () {
    const stranded = await lib.phonesNotStranded(session.phones);
    if (stranded.length) throw new Error("phones stranded after quit: " + stranded.join(", "));
  });
  const stranded = await lib.phonesNotStranded(session.phones);
  if (stranded.length) throw new Error("phones stranded after quit: " + stranded.join(", "));
}

async function playTriviaLike(session, game) {
  const mode = game.play || (game.id === "quiz" ? "quiz" : game.id === "trivia" ? "answer" : game.id);
  if (game.id === "trivia" || game.id === "quiz") {
    for (let i = 0; i < session.phones.length; i++) {
      await lib.clickIf(session.phones[i], 'button.t-choice[data-choice="0"]', 8000);
    }
  } else if (mode === "pursuit" || game.id === "pursuit") {
    await lib.clickIf(session.phones[0], '[data-pu="roll"]', 8000);
    await lib.clickIf(session.phones[0], '[data-pu="dest"]', 4000);
    await lib.clickIf(session.phones[0], 'button.t-choice[data-choice="0"]', 4000);
  } else if (mode === "likely" || mode === "vote" || game.id === "likely") {
    for (let i = 0; i < session.phones.length; i++) {
      await lib.clickIf(session.phones[i], "button.t-choice.t-vote", 8000);
    }
  } else if (mode === "fib" || game.id === "fibhunt") {
    for (let i = 0; i < session.phones.length; i++) {
      await lib.fillIf(session.phones[i], "#p-fib input, #fib-in, input[name=fib]", "made up " + i);
      await lib.clickIf(session.phones[i], "#p-fib button, button:has-text('Send fake')", 3000);
    }
    await lib.sleep(1500);
    for (let i = 0; i < session.phones.length; i++) {
      await lib.clickIf(session.phones[i], "button.t-choice[data-opt]", 6000);
    }
  }
  await lib.clickIf(session.phones[0], "#advance", 4000);
  await lib.sleep(800);
}

async function playSurvey(session) {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    for (let i = 0; i < session.phones.length; i++) {
      const phone = session.phones[i];
      await lib.clickIf(phone, "#buzz", 400);
      if (await lib.visible(phone, "#ans")) {
        const prompt = ((await session.tv.locator("#sv-prompt").innerText().catch(function () { return ""; })) || "").trim();
        let guess = "toothbrush";
        try {
          const packs = await session.tv.evaluate(function () { return window.SurveyPacks; });
          const all = [];
          Object.keys((packs && packs.packs) || {}).forEach(function (id) {
            ((packs.packs[id] && packs.packs[id].qs) || []).forEach(function (q) { all.push(q); });
          });
          const hit = all.filter(function (q) { return q.q === prompt; })[0];
          if (hit && hit.a && hit.a[0]) guess = hit.a[0].t;
        } catch (e) {}
        await phone.fill("#ans", guess).catch(function () {});
        await lib.clickIf(phone, "#ans-send", 800);
      }
      await lib.clickIf(phone, "#pick-play", 400);
    }
    const phase = ((await session.tv.locator("#sv-phase").innerText().catch(function () { return ""; })) || "");
    if (/answer|steal|reveal|Fast Money|Board/i.test(phase)) break;
    await lib.sleep(400);
  }
}

async function playClose(session) {
  for (let i = 0; i < session.phones.length; i++) {
    const phone = session.phones[i];
    await lib.until("close pad", 15000, async function () { return lib.visible(phone, ".ce-key, #lock"); });
    await lib.clickIf(phone, '.ce-key[data-k="1"]', 2000);
    await lib.clickIf(phone, '.ce-key[data-k="0"]', 2000);
    await lib.clickIf(phone, "#lock", 3000);
  }
  await lib.clickIf(session.tv, "#tv-next", 8000);
}

async function playWheel(session) {
  const host = session.phones[0];
  await lib.clickIf(host, "#act-spin", 10000);
  await lib.sleep(1200);
  await lib.clickIf(host, "button.wl-letter, #act-letter, button[data-letter]", 4000);
}

async function playCharades(session) {
  await lib.clickIf(session.phones[0], "#go", 8000);
  await lib.sleep(600);
  await lib.clickIf(session.phones[0], "#got", 4000);
}

async function playDialin(session) {
  const giver = session.phones[0];
  await lib.clickIf(giver, "#ready", 10000);
  for (let i = 1; i < session.phones.length; i++) {
    const svg = session.phones[i].locator(".di-svg").first();
    if (await svg.count()) {
      const box = await svg.boundingBox();
      if (box) await session.phones[i].mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.45);
    }
    await lib.clickIf(session.phones[i], "#lock, #ready, button:has-text('Lock')", 3000);
  }
  await lib.clickIf(giver, "#next", 6000);
}

async function playDialinPass(session) {
  const phone = await lib.newPhone(session.browser, session.bag, "Pat");
  session.extraPages = session.extraPages || [];
  session.extraPages.push(phone);
  await phone.goto(lib.withEmu(session.base + "/companions/dialin/index.html?join=1"), { waitUntil: "domcontentloaded" });
  await lib.until("dialin pass gate", 12000, async function () {
    return (await lib.visible(phone, "#pass-gate")) || (await lib.visible(phone, "#pass"));
  });
  if (!(await lib.clickIf(phone, "#pass-gate", 3000))) await lib.clickIf(phone, "#pass", 3000);
  await lib.until("dialin pass start", 8000, async function () { return lib.visible(phone, "#pass-start"); });
  const nameInputs = phone.locator("input[data-name]");
  const nameCount = await nameInputs.count();
  for (let i = 0; i < nameCount; i++) await nameInputs.nth(i).fill(lib.NAMES[i] || ("P" + i));
  await lib.clickIf(phone, "#pass-start", 4000);
  let advanced = false;
  for (let step = 0; step < 16; step++) {
    if (await lib.visible(phone, "#uncover")) await lib.clickIf(phone, "#uncover", 2000);
    if (await lib.visible(phone, "#ready")) await lib.clickIf(phone, "#ready", 2000);
    const svg = phone.locator(".di-svg").first();
    if (await svg.count() && await svg.isVisible().catch(function () { return false; })) {
      const box = await svg.boundingBox();
      if (box) {
        await phone.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.55);
        await phone.mouse.down();
        await phone.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.4);
        await phone.mouse.up();
      }
      await lib.clickIf(phone, "#lock", 2000);
    }
    if (await lib.visible(phone, "#next")) {
      await lib.clickIf(phone, "#next", 2000);
      advanced = true;
      break;
    }
    await lib.sleep(350);
  }
  if (!advanced) throw new Error("Dial In pass-and-play did not reach Next");
}

async function playDoodle(session) {
  for (let i = 0; i < session.phones.length; i++) {
    await lib.fillIf(session.phones[i], "#word", "cat " + i);
    await lib.clickIf(session.phones[i], "#submit", 4000);
  }
  await lib.sleep(1500);
  for (let i = 0; i < session.phones.length; i++) {
    const canvas = session.phones[i].locator("#pad");
    if (await canvas.count() && await canvas.isVisible().catch(function () { return false; })) {
      const box = await canvas.boundingBox();
      if (box) {
        await session.phones[i].mouse.move(box.x + 20, box.y + 20);
        await session.phones[i].mouse.down();
        await session.phones[i].mouse.move(box.x + 80, box.y + 90);
        await session.phones[i].mouse.up();
      }
      await lib.clickIf(session.phones[i], "#submit, #done", 3000);
    }
  }
}

async function playPriorities(session) {
  await lib.until("priorities rank", 25000, async function () {
    for (let i = 0; i < session.phones.length; i++) {
      if (await lib.visible(session.phones[i], "#lock")) return true;
    }
    return false;
  });
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "#lock", 6000);
  }
  await lib.sleep(1200);
  await lib.clickIf(session.tv, "#tv-reveal", 2000);
}

async function playPunchline(session) {
  for (let i = 0; i < session.phones.length; i++) {
    await lib.fillIf(session.phones[i], "#ans0", "line a " + i);
    await lib.fillIf(session.phones[i], "#ans1", "line b " + i);
    await lib.clickIf(session.phones[i], "#lock", 4000);
  }
}

async function playMole(session) {
  const clues = ["river", "stone", "cloud", "maple", "cedar", "amber"];
  for (let i = 0; i < session.phones.length; i++) {
    await lib.fillIf(session.phones[i], "#clue", clues[i] || ("clue" + i));
    await lib.clickIf(session.phones[i], "#send-clue", 5000);
  }
  await lib.sleep(1200);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "button.mo-pick", 6000);
  }
}

async function playWtj(session) {
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "#done", 4000);
  }
  await lib.sleep(800);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "button.wj-cand", 5000);
    await lib.clickIf(session.phones[i], "#lockvote", 3000);
  }
}

async function playRidgefire(session) {
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "#cast button[data-who]", 4000);
  }
  await startRound(session);
  await lib.sleep(800);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "#btn-fire", 3000);
    await lib.clickIf(session.phones[i], "#btn-jump", 2000);
  }
}

async function playBlockbuster(session) {
  const half = Math.ceil(session.phones.length / 2);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], 'button[data-team="' + (i < half ? "gold" : "blue") + '"]', 4000);
  }
  await startRound(session);
  await lib.sleep(800);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "#bb-buzz", 3000);
  }
}

async function playTake5(session) {
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "button.t5-card", 10000);
  }
}

async function playWords(session) {
  const half = Math.ceil(session.phones.length / 2);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], 'button[data-team="' + (i < half ? "gold" : "blue") + '"]', 3000);
    await lib.clickIf(session.phones[i], "button:has-text(\"I'll give clues\"), #clue-giver", 2000);
  }
  await startRound(session);
  for (let i = 0; i < session.phones.length; i++) {
    if (await lib.visible(session.phones[i], "#clue-word")) {
      await session.phones[i].fill("#clue-word", "ocean");
      await lib.clickIf(session.phones[i], 'button.wd-num[data-n="1"]', 2000);
      await lib.clickIf(session.phones[i], "#send-clue", 3000);
    }
  }
}

async function playVault(session) {
  await lib.clickIf(session.phones[0], "#host-start", 6000);
  await lib.sleep(1500);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "#btn-stay", 8000);
  }
}

async function playWagers(session) {
  await lib.clickIf(session.phones[0], "#host-start", 6000);
  await lib.sleep(800);
  for (let round = 0; round < 12; round++) {
    const over = await session.tv.locator("#tv-over").isVisible().catch(function () { return false; });
    if (over) break;
    await lib.until("wagers guess or over " + round, 20000, async function () {
      if (await session.tv.locator("#tv-over").isVisible().catch(function () { return false; })) return true;
      return session.phones[0].locator("#guess-input").isVisible().catch(function () { return false; });
    });
    if (await session.tv.locator("#tv-over").isVisible().catch(function () { return false; })) break;
    for (let i = 0; i < session.phones.length; i++) {
      const input = session.phones[i].locator("#guess-input");
      if (await input.isVisible().catch(function () { return false; })) {
        await input.fill(String(10 + i * 7));
        await lib.clickIf(session.phones[i], "#guess-lock", 3000);
      }
    }
    await lib.until("wagers bet " + round, 20000, async function () {
      return session.phones[0].locator("#bet-slots .wg-slot").first().isVisible().catch(function () { return false; });
    });
    for (let i = 0; i < session.phones.length; i++) {
      const slots = session.phones[i].locator("#bet-slots .wg-slot");
      const n = await slots.count();
      if (n) {
        await slots.nth(Math.min(1, n - 1)).click({ timeout: 3000 }).catch(function () {});
        await slots.nth(Math.min(1, n - 1)).click({ timeout: 3000 }).catch(function () {});
        await lib.clickIf(session.phones[i], "#bet-lock", 3000);
      }
    }
    await lib.until("wagers reveal " + round, 20000, async function () {
      if (await session.tv.locator("#tv-over").isVisible().catch(function () { return false; })) return true;
      return session.tv.locator("#wg-reveal").isVisible().catch(function () { return false; });
    });
    await lib.clickIf(session.tv, "#tv-next", 2000);
    await lib.clickIf(session.phones[0], "#host-next", 2000);
    await lib.sleep(400);
  }
  await lib.until("wagers finale", 25000, async function () {
    return session.tv.locator("#tv-over").isVisible().catch(function () { return false; });
  });
}

async function playBlitz(session) {
  await lib.clickIf(session.phones[0], "#host-start", 6000);
  await lib.sleep(1200);
  const letter = ((await session.tv.locator("body").innerText()) || "A").match(/\b([A-Z])\b/);
  const ch = letter ? letter[1] : "A";
  for (let i = 0; i < session.phones.length; i++) {
    const inputs = session.phones[i].locator("#p-rows input, #answer-form input");
    const n = await inputs.count();
    for (let k = 0; k < n; k++) await inputs.nth(k).fill(ch + "word" + i + k);
    await lib.clickIf(session.phones[i], "#btn-lock", 3000);
  }
}

async function playRoadtrip(session) {
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "button.rt-choice", 10000);
  }
}

async function playRingout(session) {
  await lib.sleep(1500);
  for (let i = 0; i < session.phones.length; i++) {
    const stick = session.phones[i].locator("#stick");
    if (await stick.count()) {
      const box = await stick.boundingBox();
      if (box) {
        await session.phones[i].mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await session.phones[i].mouse.down();
        await session.phones[i].mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
        await lib.sleep(100);
        await session.phones[i].mouse.move(box.x + box.width * 0.8 + 1, box.y + box.height / 2);
        await session.phones[i].mouse.up();
      }
    }
    await lib.clickIf(session.phones[i], "#btn-dash", 2000);
  }
}

async function hallsHint(phone) {
  await lib.clickIf(phone, "button.wh-hint-ok", 1500);
}

async function playHalls(session) {
  await lib.clickIf(session.phones[0], "#join-host", 2000);
  await startRound(session);
  await lib.sleep(1200);
  for (let i = 0; i < session.phones.length; i++) await hallsHint(session.phones[i]);
  await lib.sleep(800);
  for (let i = 0; i < session.phones.length; i++) {
    await lib.clickIf(session.phones[i], "#mini, button.wh-throw, canvas", 2000);
    await hallsHint(session.phones[i]);
  }
}

function dungeonFeatures() {
  const engine = fs.readFileSync(path.join(ROOT, "companions/dungeons/engine.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "companions/dungeons/index.html"), "utf8");
  return {
    classes: html.indexOf("join-cls") !== -1,
    crates: /kind === "crate"|prop\(state, "crate"/.test(engine),
    chests: /kind === "chest"|prop\(state, "chest"/.test(engine),
    boons: /boons/.test(engine) && /boots/.test(engine),
    phases: /bossPhaseOf|stats\.phases/.test(engine),
    power: /powerT/.test(engine)
  };
}

async function stickHold(phone, nx, ny) {
  const stick = phone.locator("#stick");
  if (!(await stick.count())) return;
  const box = await stick.boundingBox();
  if (!box) return;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const mag = Math.sqrt(nx * nx + ny * ny) || 1;
  const reach = box.width * 0.32;
  const tx = cx + (nx / mag) * reach;
  const ty = cy + (ny / mag) * reach;
  await phone.mouse.move(cx, cy);
  await phone.mouse.down();
  await phone.mouse.move(tx, ty);
  /* The phone drops stick writes that land inside 80ms, and it only sends on pointer events. */
  await lib.sleep(100);
  await phone.mouse.move(tx + 1, ty);
}

async function stickRelease(phone) {
  await phone.mouse.up().catch(function () {});
}

async function tapAttack(phone) {
  await phone.locator("#btn-atk").dispatchEvent("pointerdown").catch(function () {});
  await phone.locator("#btn-atk").dispatchEvent("pointerup").catch(function () {});
}

async function tapAbility(phone) {
  await phone.locator("#btn-ab").dispatchEvent("pointerdown").catch(function () {});
}

async function dungeonState(tv) {
  try {
    return await tv.evaluate(function () {
      if (typeof window.__DUNGEON === "function") return window.__DUNGEON();
      return { phase: "no-hook", href: location.href };
    });
  } catch (e) {
    return { phase: "eval-error", error: e && e.message ? e.message : String(e) };
  }
}

async function driveDungeonFloor(session, feat) {
  const t0 = Date.now();
  while (Date.now() - t0 < 50000) {
    const st = await dungeonState(session.tv);
    if (st && (st.phase === "clear" || st.phase === "bossintro" || st.phase === "victory")) return st;
    const foe = st && st.foeList && st.foeList[0] ? st.foeList[0] : { x: 520, y: 270 };
    for (let i = 0; i < session.phones.length; i++) {
      const me = st && st.players && st.players[i] ? st.players[i] : null;
      const tx = me ? foe.x - me.x : 40;
      const ty = me ? foe.y - me.y : 0;
      await stickHold(session.phones[i], tx, ty);
      await tapAttack(session.phones[i]);
      if (i === 0) await tapAbility(session.phones[i]);
    }
    if ((feat.crates || feat.chests) && st && st.propList && st.propList[0] && st.players && st.players[0]) {
      await stickHold(session.phones[0], st.propList[0].x - st.players[0].x, st.propList[0].y - st.players[0].y);
      await tapAttack(session.phones[0]);
    }
    if (st && st.dropList && st.dropList[0] && st.players && st.players[1]) {
      await stickHold(session.phones[1], st.dropList[0].x - st.players[1].x, st.dropList[0].y - st.players[1].y);
    }
    await lib.sleep(220);
  }
  for (let i = 0; i < session.phones.length; i++) await stickRelease(session.phones[i]);
  return dungeonState(session.tv);
}

async function playDungeons(session) {
  const feat = dungeonFeatures();
  session.notes = session.notes || [];
  const home = session.homePhone;
  if (home) {
    const tile = home.locator('#game-list [data-companion="dungeons"]');
    const text = await tile.innerText().catch(function () { return ""; });
    if (text.indexOf("Created by Caleb") === -1) throw new Error("home tile missing Created by Caleb");
  }
  await session.tv.goto(lib.withEmu(session.base + "/companions/dungeons/tv.html") + "&debug=1", { waitUntil: "domcontentloaded" });
  const credit = await session.tv.locator(".dg-credit").innerText().catch(function () { return ""; });
  if (credit.indexOf("Created by Caleb") === -1) throw new Error("TV title screen missing Created by Caleb");
  session.code = await lib.waitCode(session.tv, 30000);

  const classes = ["Knight", "Mage", "Rogue", "Cleric"];
  session.phones = [];
  for (let i = 0; i < 4; i++) {
    const phone = await lib.newPhone(session.browser, session.bag, lib.NAMES[i]);
    session.phones.push(phone);
    await phone.goto(lib.withEmu(session.base + "/companions/dungeons/index.html") + "&room=" + session.code, { waitUntil: "domcontentloaded" });
    await lib.until("dungeon gate " + i, 12000, async function () { return lib.visible(phone, "#gate, #join-name"); });
    const phoneCredit = await phone.locator(".dg-credit-phone").innerText().catch(function () { return ""; });
    if (phoneCredit && phoneCredit.indexOf("Created by Caleb") === -1) throw new Error("phone title missing Created by Caleb");
    await phone.fill("#join-name", lib.NAMES[i]);
    if (feat.classes) {
      const btn = phone.locator('#join-cls button[aria-label="' + classes[i] + '"], #join-cls button:has-text("' + classes[i] + '")').first();
      if (await btn.count()) await btn.click();
      else session.notes.push("class picker present but " + classes[i] + " was not found");
    } else {
      if (i === 0) session.notes.push("classes Knight/Mage/Rogue/Cleric are not in this dungeon build");
    }
    const submit = phone.locator("#join-submit");
    await lib.until("dungeon join " + i, 12000, async function () { return !(await submit.isDisabled().catch(function () { return true; })); });
    await submit.click();
    await lib.until("dungeon pad " + i, 15000, async function () { return lib.visible(phone, "#play, #stick"); });
  }

  await lib.clickIf(session.tv, "#tv-start", 8000);
  await lib.until("dungeon fight", 20000, async function () {
    const st = await Promise.race([
      dungeonState(session.tv),
      new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 4000); })
    ]);
    return st && (st.phase === "ready" || st.phase === "fight");
  });

  /* Co-op revive on floor 1, before the room is cleared: phone 0 walks into a foe and does not attack. */
  const reviveUntil = Date.now() + 40000;
  let downed = false;
  while (Date.now() < reviveUntil) {
    const st = await dungeonState(session.tv);
    const me = st && st.players && st.players[0] ? st.players[0] : null;
    const foe = st && st.foeList && st.foeList[0] ? st.foeList[0] : { x: 480, y: 270 };
    if (me && st && (st.phase === "fight" || st.phase === "ready")) await stickHold(session.phones[0], foe.x - me.x, foe.y - me.y);
    if (st && st.players && st.players.some(function (p) { return p.down; })) { downed = true; break; }
    if (st && st.phase !== "fight" && st.phase !== "ready") break;
    await lib.sleep(200);
  }
  await stickRelease(session.phones[0]);
  if (downed) {
    const park = Date.now() + 10000;
    let revived = false;
    while (Date.now() < park) {
      const stNow = await dungeonState(session.tv);
      const down = stNow && stNow.players ? stNow.players.filter(function (p) { return p.down; })[0] : null;
      const helper = stNow && stNow.players ? stNow.players[1] : null;
      if (down && helper) await stickHold(session.phones[1], down.x - helper.x, down.y - helper.y);
      const st = await dungeonState(session.tv);
      if (st && st.players && st.players.every(function (p) { return !p.down; })) { revived = true; break; }
      await lib.sleep(200);
    }
    await stickRelease(session.phones[1]);
    if (!revived) throw new Error("downed hero was not revived");
  } else {
    session.notes.push("co-op revive: no hero went down during the idle window; revive ring was not exercised");
  }

  /* Drive stick, Attack, Ability on floor 1. */
  await driveDungeonFloor(session, feat);

  /* Clear remaining floors, claim boons, take the exit, then the boss. */
  const endUntil = Date.now() + 180000;
  const seenBoss = {};
  let opens = 0;
  let picks = 0;
  let boonStuck = false;
  while (Date.now() < endUntil) {
    const st = await dungeonState(session.tv);
    if (st && st.bossPhase) seenBoss[st.bossPhase] = true;
    if (st && typeof st.opens === "number") opens = st.opens;
    if (st && typeof st.picks === "number") picks = st.picks;
    if (st && st.phase === "clear" && st.players && st.players.some(function (p) { return p.boonLv === st.level; })) boonStuck = true;
    if (st && st.phase === "victory") break;
    if (st && st.phase === "defeat") throw new Error("dungeons party wiped before victory");
    if (st && st.phase === "clear") {
      const boonAge = Date.now() - (session.clearAt || (session.clearAt = Date.now()));
      for (let i = 0; i < session.phones.length; i++) {
        const me = st.players && st.players[i] ? st.players[i] : null;
        if (!me || me.down) continue;
        const claimed = me.boonLv === st.level;
        const seekBoon = !claimed && boonAge < 8000 && st.boonList && st.boonList[i % st.boonList.length];
        const goal = seekBoon ? st.boonList[i % st.boonList.length] : { x: 480, y: 150 };
        await stickHold(session.phones[i], goal.x - me.x, goal.y - me.y);
      }
    } else {
      session.clearAt = 0;
      for (let i = 0; i < session.phones.length; i++) {
        const me = st && st.players && st.players[i] ? st.players[i] : null;
        let tx = st && st.level >= 3 ? 700 : 520;
        let ty = 270;
        if (st && st.propList && st.propList[0] && i === 0) {
          tx = st.propList[0].x;
          ty = st.propList[0].y;
        } else if (st && st.dropList && st.dropList[0] && i === 1) {
          tx = st.dropList[0].x;
          ty = st.dropList[0].y;
        } else if (st && st.foeList && st.foeList[0]) {
          tx = st.foeList[0].x;
          ty = st.foeList[0].y;
        }
        await stickHold(session.phones[i], me ? tx - me.x : 30, me ? ty - me.y : 0);
        await tapAttack(session.phones[i]);
        await tapAbility(session.phones[i]);
      }
    }
    await lib.sleep(220);
  }
  const end = await dungeonState(session.tv);
  if (!end || end.phase !== "victory") throw new Error("dungeons did not reach victory (phase " + (end && end.phase) + ")");
  if (feat.classes) {
    for (let i = 0; i < session.phones.length; i++) {
      const label = await session.phones[i].locator("#st-hero").innerText().catch(function () { return ""; });
      if (label && label.indexOf(classes[i]) === -1) throw new Error(lib.NAMES[i] + " did not keep class " + classes[i]);
    }
  }
  if (feat.boons && !boonStuck) throw new Error("boon pedestals did not stick on any hero");
  if (feat.phases && !(seenBoss[1] && seenBoss[2] && seenBoss[3])) {
    throw new Error("boss phases seen: " + Object.keys(seenBoss).join(","));
  }
  if ((feat.crates || feat.chests) && opens < 1) throw new Error("no crate or chest was opened");
  if (feat.power && picks < 1) session.notes.push("power-up drops were not picked up");
  if (!feat.classes) session.notes.push("classes Knight/Mage/Rogue/Cleric are not in this dungeon build");
  if (!feat.boons) session.notes.push("boon pedestals are not in this dungeon build");
  if (!feat.phases) session.notes.push("3-phase boss is not in this dungeon build");
  if (!feat.crates) session.notes.push("crates, chests, and power-ups are not in this dungeon build");

  const tvText = await session.tv.locator("body").innerText();
  if (/Connecting|Couldn't|permission/i.test(tvText) && !(await session.tv.locator("#tv-again").isVisible().catch(function () { return false; }))) {
    throw new Error("dungeon TV showed status text during play");
  }
}

async function smokeHelper(session, helper) {
  const phone = await lib.newPhone(session.browser, session.bag, "Helper");
  session.extraPages = session.extraPages || [];
  session.extraPages.push(phone);
  const href = String(helper.href || "").split("#")[0];
  await phone.goto(session.base + "/" + href, { waitUntil: "domcontentloaded" });
  await lib.sleep(400);
  if (helper.id === "dice") {
    await lib.clickIf(phone, 'button[data-sides="6"]', 3000);
    await lib.clickIf(phone, "#roll", 3000);
  } else if (helper.id === "timer") {
    await lib.clickIf(phone, 'button[data-sec="15"]', 3000);
    await lib.clickIf(phone, "#go", 3000);
  } else if (helper.id === "score") {
    await phone.fill("#name", "Alex");
    await lib.clickIf(phone, "#add button, button:has-text('Add')", 3000);
  } else if (helper.id === "picker") {
    await phone.fill("#name", "Alex");
    await lib.clickIf(phone, "#add-form button", 3000);
    await phone.fill("#name", "Blair");
    await lib.clickIf(phone, "#add-form button", 3000);
    await lib.clickIf(phone, "#first", 3000);
  } else if (helper.id === "buzzer") {
    await lib.clickIf(phone, "#buzz, button:has-text('Buzz')", 3000);
  } else {
    await lib.clickIf(phone, "button.btn-gold, button", 2000);
  }
}

async function hostTriviaMode(session, game, count) {
  const join = lib.joinPathFor(game);
  const host = await lib.newPhone(session.browser, session.bag, lib.NAMES[0]);
  session.phones = [host];
  await host.goto(lib.withEmu(session.base + "/" + join), { waitUntil: "domcontentloaded" });
  session.code = await lib.until("quiz host room", 25000, async function () {
    const text = ((await host.locator("#room-code").innerText().catch(function () { return ""; })) || "").toUpperCase().replace(/[^A-Z]/g, "");
    return /^[A-Z]{4}$/.test(text) ? text : "";
  });
  for (let i = 1; i < count; i++) {
    const phone = await lib.newPhone(session.browser, session.bag, lib.NAMES[i]);
    session.phones.push(phone);
    await lib.joinGame(phone, session.base, join, session.code, lib.NAMES[i]);
  }
  await session.tv.goto(session.base + "/tv-picker.html?emu=1", { waitUntil: "domcontentloaded" });
  await lib.waitCode(session.tv, 30000);
  await lib.until("picker ready", 15000, async function () {
    return session.tv.evaluate(function () { return !!(window.GnTvLobby && window.GnTvLobby.openEnter); });
  });
  await session.tv.click("#pk-cd");
  await lib.until("picker code entry", 8000, async function () { return lib.visible(session.tv, "#pk-enter-code"); });
  await session.tv.fill("#pk-enter-code", session.code);
  await lib.until("tv paired " + game.id, 20000, async function () {
    const url = session.tv.url();
    if (!/tv\.html/.test(url)) return false;
    const shown = ((await session.tv.locator("#tv-code-big").innerText().catch(function () { return ""; })) || "").toUpperCase().replace(/[^A-Z]/g, "");
    return shown === session.code;
  });
}

async function playStandard(session, game, playFn) {
  const n = phoneCount(game, game.id === "ridgefire" ? 2 : 4);
  if (game.engine === "trivia" && game.play) await hostTriviaMode(session, game, n);
  else {
    await openTvRoom(session, game, game.id === "mole" ? "fast=1" : "");
    await joinPhones(session, game, n);
  }
  await lib.sleep(600);
  if (game.id !== "ridgefire" && game.id !== "blockbuster" && game.id !== "words" && game.id !== "vault" && game.id !== "blitz" && game.id !== "wagers" && game.id !== "halls") {
    await lib.until(game.id + " start enabled", 20000, async function () {
      if (await lib.clickStart(session.phones.concat([session.tv]))) return true;
      return false;
    });
    await lib.sleep(800);
  }
  if (playFn) await playFn(session, game);
  await quitAndCheck(session);
}

async function noSideScroll(page, label) {
  const over = await page.evaluate(function () {
    const doc = document.documentElement;
    return Math.max(doc.scrollWidth, document.body.scrollWidth) - doc.clientWidth;
  });
  if (over > 1) throw new Error(label + " overflows horizontally by " + over + "px");
}

async function playCodenames(session) {
  const host = await lib.newPhone(session.browser, session.bag, "Alex");
  const guest = await lib.newPhone(session.browser, session.bag, "Blair");
  session.phones = [host, guest];
  await host.goto(session.base + "/assist.html", { waitUntil: "domcontentloaded" });
  await lib.until("assist codenames", 12000, async function () {
    const text = await host.locator("#games").innerText().catch(function () { return ""; });
    return /Codenames/.test(text);
  });
  await host.goto(session.base + "/companions/codenames/index.html", { waitUntil: "domcontentloaded" });
  await lib.until("codenames cover", 12000, async function () { return lib.visible(host, "#cover"); });
  await noSideScroll(host, "codenames cover");
  await lib.clickIf(host, "#reveal", 4000);
  await lib.until("codenames key", 8000, async function () { return lib.visible(host, "#key-card"); });
  await noSideScroll(host, "codenames key");
  const code = ((await host.locator(".cn-code b").innerText()) || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error("codenames key code missing");
  const grid = await host.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll(".cn-cell"), function (el) { return el.className; }).join("|");
  });
  if (grid.split("|").length !== 25) throw new Error("codenames key did not show 25 cells");
  await lib.clickIf(host, "#use-code", 3000);
  await lib.until("codenames code form", 5000, async function () { return lib.visible(host, "#code-input"); });
  await noSideScroll(host, "codenames code form");
  await host.fill("#code-input", "!!!!");
  await lib.clickIf(host, "#code-form button", 3000);
  const bad = await host.locator("#code-error").innerText().catch(function () { return ""; });
  if (!/4 letters/.test(bad)) throw new Error("codenames did not reject a bad code");
  await lib.clickIf(host, "#cancel", 3000);
  await lib.clickIf(host, "#hide", 3000);

  await guest.goto(session.base + "/companions/codenames/index.html", { waitUntil: "domcontentloaded" });
  await lib.clickIf(guest, "#reveal", 4000);
  await lib.clickIf(guest, "#use-code", 3000);
  await lib.until("guest code form", 5000, async function () { return lib.visible(guest, "#code-input"); });
  await guest.fill("#code-input", code);
  await lib.clickIf(guest, "#code-form button", 3000);
  await lib.until("guest key", 8000, async function () { return lib.visible(guest, "#key-card"); });
  const code2 = ((await guest.locator(".cn-code b").innerText()) || "").trim().toUpperCase();
  const grid2 = await guest.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll(".cn-cell"), function (el) { return el.className; }).join("|");
  });
  if (code2 !== code) throw new Error("second phone did not keep the shared key code");
  if (grid2 !== grid) throw new Error("second phone showed a different key for the same code");
  await noSideScroll(guest, "codenames shared key");
}

async function playSpontuneous(session) {
  const host = await lib.newPhone(session.browser, session.bag, "Alex");
  const guest = await lib.newPhone(session.browser, session.bag, "Blair");
  session.phones = [host, guest];
  await host.goto(session.base + "/assist.html", { waitUntil: "domcontentloaded" });
  await lib.until("assist spontuneous", 12000, async function () {
    const text = await host.locator("#games").innerText().catch(function () { return ""; });
    return /Spontuneous/.test(text);
  });
  await host.goto(lib.withEmu(session.base + "/companions/spontuneous/index.html"), { waitUntil: "domcontentloaded" });
  await lib.until("spontuneous timer", 12000, async function () { return lib.visible(host, "#toggle"); });
  await noSideScroll(host, "spontuneous phone");
  await lib.clickIf(host, "#toggle", 3000);
  await lib.clickIf(host, "#buzz", 3000);
  await lib.clickIf(host, '#scores [data-act="plus"]', 3000);
  const localScore = await host.locator("#scores [data-pts]").first().innerText();
  if (String(localScore).trim() !== "1") throw new Error("spontuneous local score did not increment");
  await lib.clickIf(host, "#reset", 2000);

  await lib.clickIf(host, "#host-room", 4000);
  session.code = await lib.until("spontuneous room", 25000, async function () {
    const text = ((await host.locator("#room-code").innerText().catch(function () { return ""; })) || "").toUpperCase().replace(/[^A-Z]/g, "");
    return /^[A-Z]{4}$/.test(text) ? text : "";
  });
  await noSideScroll(host, "spontuneous host lobby");
  await guest.goto(lib.withEmu(session.base + "/companions/spontuneous/index.html") + "&room=" + session.code + "&name=Blair", { waitUntil: "domcontentloaded" });
  await lib.until("spontuneous guest lobby", 20000, async function () {
    const text = await guest.locator("body").innerText().catch(function () { return ""; });
    return /Wait for the host|IN THE LOBBY|JOINED/i.test(text);
  });
  await noSideScroll(guest, "spontuneous guest lobby");
  if (!(await lib.clickIf(host, "#lobby-start", 8000))) throw new Error("spontuneous host could not start");
  await lib.until("spontuneous guest buzz", 15000, async function () { return lib.visible(guest, "#room-buzz-btn"); });
  await lib.clickIf(host, "#fair-go", 4000);
  if (!(await lib.clickIf(guest, "#room-buzz-btn", 6000))) throw new Error("spontuneous guest could not buzz");
  await lib.until("spontuneous first buzz", 10000, async function () {
    const text = await host.locator("#winner-name, #order").first().innerText().catch(function () { return ""; });
    const body = await host.locator("#room-slot").innerText().catch(function () { return ""; });
    return /Blair/i.test(text + " " + body);
  });
  const plus = host.locator('#players .step[data-d="1"]').first();
  await plus.click({ timeout: 5000 });
  await lib.until("spontuneous room score", 8000, async function () {
    const score = await host.locator("#players .score").first().getAttribute("data-score").catch(function () { return ""; });
    const blair = await host.locator('#players .score').filter({ hasText: "Blair" }).getAttribute("data-score").catch(function () { return ""; });
    return blair === "1" || score === "1";
  });
  await lib.clickIf(host, "#arm", 3000);
}

async function playSneak(session) {
  const phone = await lib.newPhone(session.browser, session.bag, "Alex");
  session.phones = [phone];
  await phone.goto(lib.withEmu(session.base + "/companions/sneak/index.html"), { waitUntil: "domcontentloaded" });
  await lib.until("sneak redirect home", 12000, async function () {
    return /\/index\.html/.test(phone.url()) && (await phone.locator("#game-list [data-companion]").count()) > 0;
  });
  if (phone.url().indexOf("emu=1") === -1) throw new Error("sneak redirect dropped emu=1");
  await noSideScroll(phone, "sneak home");
}

async function playTrivwheel(session) {
  const phone = await lib.newPhone(session.browser, session.bag, "Alex");
  session.phones = [phone];
  await phone.goto(lib.withEmu(session.base + "/companions/trivwheel/index.html") + "&play=wheel", { waitUntil: "domcontentloaded" });
  await lib.until("trivwheel trivia", 20000, async function () {
    if (!/companions\/trivia\/index\.html/.test(phone.url())) return false;
    const text = await phone.locator("body").innerText().catch(function () { return ""; });
    return /ROOM CODE|START GAME/i.test(text);
  });
  if (/play=wheel/.test(phone.url())) throw new Error("trivwheel left play=wheel on the trivia URL");
  await noSideScroll(phone, "trivwheel trivia");
}

function extraGames() {
  return [
    { id: "codenames", title: "Codenames Key", href: "companions/codenames/index.html", extra: true, assist: true, onTvPicker: false },
    { id: "sneak", title: "Sneak Preview", href: "companions/sneak/index.html", extra: true, assist: false, onTvPicker: false },
    { id: "spontuneous", title: "Spontuneous", href: "companions/spontuneous/index.html", extra: true, assist: true, onTvPicker: false },
    { id: "trivwheel", title: "Category Wheel", href: "companions/trivwheel/index.html", extra: true, assist: false, onTvPicker: false }
  ];
}

const adapters = {
  trivia: { play: function (s, g) { return playStandard(s, g, playTriviaLike); } },
  quiz: { play: function (s, g) { return playStandard(s, g, playTriviaLike); } },
  pursuit: { play: function (s, g) { return playStandard(s, g, playTriviaLike); } },
  likely: { play: function (s, g) { return playStandard(s, g, playTriviaLike); } },
  fibhunt: { play: function (s, g) { return playStandard(s, g, playTriviaLike); } },
  roadtrip: { play: function (s, g) { return playStandard(s, g, playRoadtrip); } },
  wheel: { play: function (s, g) { return playStandard(s, g, playWheel); } },
  close: { play: function (s, g) { return playStandard(s, g, playClose); } },
  survey: { play: function (s, g) { return playStandard(s, g, playSurvey); } },
  charades: { play: function (s, g) { return playStandard(s, g, playCharades); } },
  dialin: {
    play: async function (s, g) {
      await playStandard(s, g, playDialin);
      await playDialinPass(s);
    }
  },
  doodle: { play: function (s, g) { return playStandard(s, g, playDoodle); } },
  punchline: { play: function (s, g) { return playStandard(s, g, playPunchline); } },
  priorities: { play: function (s, g) { return playStandard(s, g, playPriorities); } },
  mole: { play: function (s, g) { return playStandard(s, g, playMole); } },
  wtj: { play: function (s, g) { return playStandard(s, g, playWtj); } },
  ridgefire: { play: function (s, g) { return playStandard(s, g, playRidgefire); } },
  blockbuster: { play: function (s, g) { return playStandard(s, g, playBlockbuster); } },
  take5tv: { play: function (s, g) { return playStandard(s, g, playTake5); } },
  words: { play: function (s, g) { return playStandard(s, g, playWords); } },
  halls: { play: function (s, g) { return playStandard(s, g, playHalls); } },
  dungeons: {
    play: async function (s) {
      await playDungeons(s);
      await quitAndCheck(s);
    }
  },
  ringout: { play: function (s, g) { return playStandard(s, g, playRingout); } },
  vault: { play: function (s, g) { return playStandard(s, g, playVault); } },
  blitz: { play: function (s, g) { return playStandard(s, g, playBlitz); } },
  wagers: { play: function (s, g) { return playStandard(s, g, playWagers); } },
  codenames: { play: function (s) { return playCodenames(s); } },
  sneak: { play: function (s) { return playSneak(s); } },
  spontuneous: { play: function (s) { return playSpontuneous(s); } },
  trivwheel: { play: function (s) { return playTrivwheel(s); } }
};

function helperAdapters() {
  return { smoke: smokeHelper };
}

module.exports = { adapters: adapters, helperAdapters: helperAdapters, dungeonFeatures: dungeonFeatures, phoneCount: phoneCount, extraGames: extraGames };
