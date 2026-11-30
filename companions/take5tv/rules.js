/* Take 5 for TV and phones: the card rules, shared by the host phone, the
   TV, and the tests. ES5 so the TV (Chromium 56+) can load it too.
   104 cards. Bull heads: 55 = 7, multiples of 11 = 5, multiples of 10 = 3,
   multiples of 5 = 2, everything else = 1. Four rows; the 6th card in a
   row takes the row; a card lower than every row end takes a row of the
   player's choice. */
(function (root) {
  "use strict";

  var HAND = 10;
  var ROWS = 4;
  var MAX_IN_ROW = 5;

  function bulls(card) {
    if (card === 55) return 7;
    if (card % 11 === 0) return 5;
    if (card % 10 === 0) return 3;
    if (card % 5 === 0) return 2;
    return 1;
  }

  function deck() {
    var out = [];
    for (var c = 1; c <= 104; c++) out.push(c);
    return out;
  }

  function shuffle(list, rand) {
    var r = rand || Math.random;
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* Deal 10 to each seat and start 4 rows. seats: array of player ids. */
  function deal(seats, rand) {
    var cards = shuffle(deck(), rand);
    var hands = {};
    var at = 0;
    for (var s = 0; s < seats.length; s++) {
      hands[seats[s]] = cards.slice(at, at + HAND).sort(function (a, b) { return a - b; });
      at += HAND;
    }
    var rows = [];
    for (var r = 0; r < ROWS; r++) rows.push([cards[at++]]);
    return { hands: hands, rows: rows };
  }

  function rowBulls(row) {
    var n = 0;
    for (var i = 0; i < (row || []).length; i++) n += bulls(row[i]);
    return n;
  }

  function rowEnd(row) { return row && row.length ? row[row.length - 1] : 0; }

  /* Which row a card goes on: the row whose end is highest but still
     lower than the card. -1 if the card is lower than every row end. */
  function targetRow(rows, card) {
    var best = -1;
    for (var r = 0; r < rows.length; r++) {
      var end = rowEnd(rows[r]);
      if (end < card && (best === -1 || end > rowEnd(rows[best]))) best = r;
    }
    return best;
  }

  /* Auto-pick for a low card when the timer runs out: fewest bulls,
     then fewest cards, then the top row. */
  function cheapestRow(rows) {
    var best = 0;
    for (var r = 1; r < rows.length; r++) {
      var a = rowBulls(rows[r]);
      var b = rowBulls(rows[best]);
      if (a < b || (a === b && rows[r].length < rows[best].length)) best = r;
    }
    return best;
  }

  function copyRows(rows) {
    var out = [];
    for (var r = 0; r < rows.length; r++) out.push((rows[r] || []).slice());
    return out;
  }

  /* Picks: { pid: card }. Returns the lowest card if it needs a row choice. */
  function sortedPlays(picks) {
    var list = [];
    for (var pid in picks) if (picks.hasOwnProperty(pid)) list.push({ p: pid, c: picks[pid] });
    list.sort(function (a, b) { return a.c - b.c; });
    return list;
  }

  function needsChoice(rows, picks) {
    var list = sortedPlays(picks);
    if (!list.length) return null;
    return targetRow(rows, list[0].c) === -1 ? list[0] : null;
  }

  /* Place every pick, lowest first. choice: row index for the low card.
     Returns { rows, plays: [{p, c, r, take, b}], got: { pid: bulls } }. */
  function resolve(rows, picks, choice) {
    var state = copyRows(rows);
    var plays = [];
    var got = {};
    var list = sortedPlays(picks);
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var r = targetRow(state, item.c);
      var take = false;
      var b = 0;
      if (r === -1) {
        r = typeof choice === "number" && choice >= 0 && choice < state.length ? choice : cheapestRow(state);
        take = true;
      } else if (state[r].length >= MAX_IN_ROW) {
        take = true;
      }
      if (take) {
        b = rowBulls(state[r]);
        state[r] = [item.c];
      } else {
        state[r].push(item.c);
      }
      got[item.p] = (got[item.p] || 0) + b;
      plays.push({ p: item.p, c: item.c, r: r, take: take, b: b });
    }
    return { rows: state, plays: plays, got: got };
  }

  /* Rebuild the rows after the first k plays, for the TV animation. */
  function rowsAfter(prev, plays, k) {
    var state = copyRows(prev);
    for (var i = 0; i < k && i < plays.length; i++) {
      var pl = plays[i];
      if (pl.take) state[pl.r] = [pl.c];
      else state[pl.r].push(pl.c);
    }
    return state;
  }

  root.TAKE5_RULES = {
    HAND: HAND,
    ROWS: ROWS,
    MAX_IN_ROW: MAX_IN_ROW,
    bulls: bulls,
    deck: deck,
    shuffle: shuffle,
    deal: deal,
    rowBulls: rowBulls,
    rowEnd: rowEnd,
    targetRow: targetRow,
    cheapestRow: cheapestRow,
    sortedPlays: sortedPlays,
    needsChoice: needsChoice,
    resolve: resolve,
    rowsAfter: rowsAfter
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.TAKE5_RULES;
})(typeof window !== "undefined" ? window : this);
