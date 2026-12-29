# Proposed Realtime Database rules for Epstein Dungeons

Do not deploy this file. It is a review note for `database.rules.json`.
Production rules reject a `dungeons` child (`$other` is false) and reject
`game: "dungeons"` (the `game` regex does not list it). The game cannot
open a room on the live project until these two edits ship.

No change is required on `hostId` or `tvId`. A game value other than the
ones those rules special-case already takes the existing permissive branch
(the same path `lobby` and `buzzer` use).

## 1. Allow the game name

In `rooms/$code/game` add `dungeons` to the regex:

```
/^(trivia|blockbuster|buzzer|spontuneous|room|halls|take5tv|words|wheel|close|lobby|dungeons)$/
```

## 2. Add this child next to the other game nodes, before `$other`

```
"dungeons": {
  "stage": {
    ".validate": "(newData.parent().parent().child('tvId').val() === auth.uid || newData.parent().parent().child('hostId').val() === auth.uid) && newData.isString() && newData.val().matches(/^(lobby|play|over)$/)"
  },
  "s": {
    ".validate": "(newData.parent().parent().child('tvId').val() === auth.uid || newData.parent().parent().child('hostId').val() === auth.uid) && newData.isString() && newData.val().length <= 12000"
  },
  "in": {
    "$uid": {
      ".validate": "$uid === auth.uid && newData.hasChildren(['x', 'y', 'a', 'b']) && newData.parent().parent().parent().child('players').child($uid).child('name').exists()",
      "x": { ".validate": "newData.isNumber() && newData.val() >= -100 && newData.val() <= 100" },
      "y": { ".validate": "newData.isNumber() && newData.val() >= -100 && newData.val() <= 100" },
      "a": { ".validate": "newData.isNumber() && newData.val() % 1 == 0 && newData.val() >= 0 && newData.val() <= 10000000" },
      "b": { ".validate": "newData.isNumber() && newData.val() % 1 == 0 && newData.val() >= 0 && newData.val() <= 10000000" },
      "$other": { ".validate": false }
    }
  },
  "$other": { ".validate": false }
}
```

`stage` is `lobby`, `play`, or `over`. `s` is a small JSON snapshot the TV
writes so phones can draw hearts. `in/{uid}` is that player's stick
(`x`, `y` from -100 to 100) and button counters (`a` attack, `b` ability).

## Optional, only if the TV picker should hand this room off

`rooms/$code/life/nextGame` would also need `dungeons` in its regex.
This version does not write `nextGame`.

## 3. Persistent TV leaderboard

`dungeonsBoard` sits at the database root, beside `fillRequests`.
Any signed-in TV may read it. Writes must keep the four numeric fields
and may only improve a record: faster Classic / Nightmare / Chill clear
times, or a higher Endless floor. Deploy this with `database.rules.json`.
