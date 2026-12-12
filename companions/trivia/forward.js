/* Host forward button: one control, two honest actions.
   While a question is still unanswered the tap reveals.
   Once the answer is up, the tap advances. An explicit advance
   skips the round card, which only plays if the host waits. */

export function isRevealStep(mode, stage) {
  if (mode === "pursuit") return false;
  if (mode === "vote" || mode === "fib") return stage === "vote" || stage === "fwrite" || stage === "fvote";
  return stage === "question";
}

export function showForward(mode, stage) {
  if (!mode || mode === "pursuit" || stage === "lobby" || stage === "over") return false;
  if (mode === "wedges") return stage === "question" || stage === "reveal";
  if (mode === "vote" || mode === "fib") return true;
  return stage === "question" || stage === "reveal" || stage === "round" || stage === "intro" || stage === "wager";
}

export function forwardLabel(info) {
  const stage = info.stage;
  const n = typeof info.n === "number" ? info.n : 0;
  const total = typeof info.total === "number" ? info.total : 0;
  if (info.mode === "vote" || info.mode === "fib") {
    if (stage === "vote") return "Reveal votes";
    if (stage === "fwrite") return "Show the answers";
    if (stage === "fvote") return "Reveal the truth";
    if (stage === "round") return "Show first prompt";
    if (n + 1 >= total) return "Final scores";
    return info.bluff ? "Next question" : "Next prompt";
  }
  if (info.mode === "wedges") {
    if (stage === "question") return "Reveal answer";
    return info.wedgeOver ? "Final scores" : "Next turn";
  }
  if (stage === "question") return "Reveal answer";
  if (stage === "wager") return "Show final question";
  if (stage === "intro" || stage === "round") return "Show question " + (n + 1);
  if (n + 1 >= total || info.gameOver) return "Final scores";
  if (info.nextWager) return "Final wager";
  return "Next question";
}

/* A host tap on Next should land on the next question, not the round card.
   The card still plays on its own when nobody taps. */
export function skipsRoundCard(manual, fromStage, nextStage) {
  return !!manual && fromStage === "reveal" && nextStage === "round";
}
