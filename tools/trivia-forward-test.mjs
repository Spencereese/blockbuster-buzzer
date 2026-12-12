#!/usr/bin/env node
/* Host forward-button decisions for TV Trivia.
   Run from the repo root: node tools/trivia-forward-test.mjs */

import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "gn-forward-"));
const modPath = join(tmp, "forward.mjs");
copyFileSync(join(root, "companions/trivia/forward.js"), modPath);
const mod = await import(pathToFileURL(modPath).href);

const failures = [];
let passed = 0;
function ok(name, cond) {
  if (cond) {
    passed += 1;
    console.log("ok  - " + name);
  } else {
    failures.push(name);
    console.error("FAIL- " + name);
  }
}

ok("open question reveals, and the label is not Next", mod.isRevealStep("answer", "question") && mod.forwardLabel({ mode: "answer", stage: "question", n: 2, total: 10 }) === "Reveal answer");
ok("reveal step advances with Next question", !mod.isRevealStep("answer", "reveal") && mod.forwardLabel({ mode: "answer", stage: "reveal", n: 2, total: 10 }) === "Next question");
ok("round card says show question, not next", mod.forwardLabel({ mode: "answer", stage: "round", n: 5, total: 10 }) === "Show question 6");
ok("last reveal says final scores", mod.forwardLabel({ mode: "answer", stage: "reveal", n: 9, total: 10 }) === "Final scores");
ok("wager step is named", mod.forwardLabel({ mode: "answer", stage: "reveal", n: 7, total: 10, nextWager: true }) === "Final wager");
ok("wedges question is Reveal answer", mod.forwardLabel({ mode: "wedges", stage: "question", n: 0, total: 6 }) === "Reveal answer");
ok("wedges reveal is Next turn", mod.forwardLabel({ mode: "wedges", stage: "reveal", n: 0, total: 6 }) === "Next turn");
ok("party vote is not labeled Next", mod.forwardLabel({ mode: "vote", stage: "vote", n: 0, total: 8 }) === "Reveal votes");
ok("labels never say Reveal now", ["question", "reveal", "round"].every((stage) => mod.forwardLabel({ mode: "answer", stage: stage, n: 1, total: 10 }) !== "Reveal now"));

ok("a tap on Next skips the round card", mod.skipsRoundCard(true, "reveal", "round"));
ok("waiting still plays the round card", !mod.skipsRoundCard(false, "reveal", "round"));
ok("a tap does not skip a real question", !mod.skipsRoundCard(true, "reveal", "question"));

ok("forward button shows on a question and a reveal", mod.showForward("answer", "question") && mod.showForward("answer", "reveal"));
ok("forward button hides while picking a wedge category", !mod.showForward("wedges", "pick"));
ok("pursuit does not use the quiz forward button", !mod.showForward("pursuit", "pcard"));

if (failures.length) {
  console.error(failures.length + " failed");
  process.exit(1);
}
console.log(passed + " passed");
