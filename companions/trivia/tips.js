/* TV Trivia one-time tips (ES5; TV and phones). Each mode explains itself
   once per device in a small popup (gn-life.js GnLife.tip), instead of
   instruction text that stays on screen. The ? button shows the current
   one again. */
(function () {
  var LIST = {
    answer: ["Quiz", "Lock in your answer before the clock runs out. Fast answers and streaks score more."],
    wedges: ["Category wheel", "Take turns picking a category. Answer right to win its wedge. First to all 6 wins."],
    pursuit: ["Pursuit", "Roll, move and answer on your phone. Win a wedge at each HQ, then roll into the hub for the final."],
    vote: ["Most Likely To", "Vote for who fits best, yourself included. Vote with the room for +50."],
    fib: ["Fib Hunt", "Write a fake answer, then find the real one. +100 for the truth, +50 per player you fool."],
    bluff: ["Bluff", "Write a fake answer, then spot the truth. +600 for the truth, +300 per player you fool."],
    ghost: ["Ghost final", "Double points. Miss once and you're a ghost: half points from then on. Survive for +1000."],
    double: ["Double final", "The last question counts double."],
    wager: ["Final wager", "Bet up to your score. Right adds it, wrong takes it away."],
    screw: ["The Screw", "You're in last, so you get the Screw: give a rival just 6 seconds to answer."],
    buzz: ["Buzz in", "Buzz when you know it. The first buzz answers out loud."]
  };
  function keyFor(t, uid) {
    t = t || {};
    var st = t.stage || "lobby";
    if (st === "lobby" || st === "over") return "";
    if (uid && t.tok && t.tok[uid]) return "screw";
    if (st === "wager") return "wager";
    if (t.bluff || t.rkind === "bluff" || (t.mode === "answer" && (st === "fwrite" || st === "fvote"))) return "bluff";
    if (t.gf || t.rkind === "ghost") return "ghost";
    if (t.x2) return "double";
    if (t.mode === "wedges" || t.mode === "pursuit" || t.mode === "vote" || t.mode === "fib" || t.mode === "answer" || t.mode === "buzz") return t.mode;
    return "";
  }
  window.TriviaTips = {
    list: LIST,
    keyFor: keyFor,
    /* Show this state's tip if this device hasn't seen it. */
    show: function (t, uid, opts) {
      var k = keyFor(t, uid);
      if (!k || !LIST[k] || !window.GnLife) return false;
      return window.GnLife.tip("trivia-" + k, LIST[k][0], LIST[k][1], opts);
    },
    /* The ? button: the current mode's tip again. */
    again: function (t, uid, opts) {
      var k = keyFor(t, uid) || (t && t.mode) || "answer";
      if (!LIST[k] || !window.GnLife) return false;
      var o = {};
      for (var p in (opts || {})) if (opts.hasOwnProperty(p)) o[p] = opts[p];
      o.force = true;
      return window.GnLife.tip("trivia-" + k, LIST[k][0], LIST[k][1], o);
    }
  };
})();
