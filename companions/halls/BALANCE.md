# Wild Halls balance lab

This report measures how fair and fun Wild Halls catch-and-gym runs are, then records the tuning that followed. The simulator drives the real engine in `companions/halls/engine.js` and `companions/halls/bestiary.js`. It does not reimplement battle rules.

## How to rerun

```
node tools/halls-balance-sim.js
node tools/halls-engine-test.js
```

Default grid: **3,200 full runs** (40 seeds × 5 party sizes × 4 modes × 4 strategy mixes), seed `1`.

```
node tools/halls-balance-sim.js --runs 40 --seed 1 --json /tmp/halls-balance.json
node tools/halls-balance-sim.js --quick
```

Party sizes are 2 through 6, the co-op sizes the TV game supports. Modes:

| Mode | Config |
| --- | --- |
| First Trail | Standard difficulty, one teaching hall |
| Standard | Full six-hall trail |
| Quick | Four halls (1, 2, 4, 6) |
| Wild | Hard full trail |

## Player strategies

- **random** — picks a living creature and a legal action at random. Throws land in a wide quality band. Map votes are random. This is a table that is barely trying.
- **greedy** — always fields the best type/power matchup, spends signature moves on the highest-damage option, and heals a creature under 30% HP. Throws well. Does not plan team moves.
- **coop** — watches the telegraphed Next move, answers team prompts, taps TEAM BURST when the meter is full, swaps onto a better type, sets up Elemental Combos, and uses Spirit Break / Spirit Cheer when KO'd.
- **mixed** — seats rotate random, greedy, and coop. This is the headline mix for party-size fairness.

Catch, shop, camp, map votes, and gym turns all go through `E.newRun` and `E.tick`. Seeded engine RNG plus a seeded bot RNG make a rerun repeatable.

Combo, stagger, and Team Burst labels on the TV and phones read `E.comboBonusPct()`, `E.staggerBonusPct()`, and `E.burstGain()`. Those helpers use the same `W.V8` values as the engine, so a later tune cannot leave the UI on the old +30% / +50% text.

## What the first 3,200 runs showed

Headline before numbers, seed 1, 40 runs per cell:

| Slice | Win rate | Avg turns | Avg KO |
| --- | --- | --- | --- |
| All runs | 83.9% | 33.3 | 15.87 |
| First Trail | 99.9% | 7.6 | 0.17 |
| Standard | 90.6% | 45.2 | 18.59 |
| Quick | 84.5% | 31.7 | 14.65 |
| Wild | 60.6% | 48.7 | 30.07 |
| random | 55.5% | | |
| greedy | 92.1% | | |
| coop | 99.8% | | |
| mixed | 88.3% | | |

Party-size win rates across the whole grid were 79.2% (2p), 86.9% (3p), 83.6% (4p), 83.8% (5p), 86.1% (6p). Two-player tables were the low end.

The sharper fairness check is **Standard mixed**, 40 runs per party size:

| Party | Before win | Before KO | First tune win | First tune KO | Revised win | Revised KO |
| --- | --- | --- | --- | --- | --- | --- |
| 2p | 87.5% | 10.75 | 80.0% | 13.18 | 80.0% | 9.68 |
| 3p | 97.5% | 11.88 | 82.5% | 22.88 | 87.5% | 16.27 |
| 4p | 97.5% | 20.20 | 77.5% | 34.85 | 85.0% | 25.05 |
| 5p | 97.5% | 23.82 | 87.5% | 44.25 | 85.0% | 35.58 |
| 6p | 97.5% | 23.95 | 85.0% | 39.45 | 85.0% | 34.60 |
| All | 95.5% | 18.12 | 82.5% | 30.92 | 84.5% | 24.24 |

Before tuning, a mixed Standard table of 3–6 players almost never lost. The first keeper pass dropped Standard mixed wins into a tighter band, but stacked HP and power: Standard hall 2 for 4 players went from about 216 HP / 13 power to about 368 / 18, Standard mixed KOs rose from 18.1 to 30.9, and 5-player KOs rose from 23.8 to 44.3. Fights also stretched from 46.2 to 59.6 turns.

The revised pass keeps creature and move tuning, then eases keeper HP and power. Standard hall 2 for 4 players is now 287 HP / 14 power. Standard mixed turns are 56.0. Every party size lands in the 80–88% win band. Average KOs fell from 30.9 to 24.2, closer to the old 18.1, though still above a 20% band because fights remain longer than the original trail and 5–6 player halls still KO more bodies.

### Dead weight and damage kings (before)

Damage per fielded turn, creatures with more than 500 fieldings:

- Lowest: Wishling 3.09, Dawnmote 3.53, Dimsnail 3.74, Foamlet 3.75, Brookbit 3.82, Hushbat 4.15, Gleamfly 4.35, Burrbit 4.41. These commons sat at 2 power, so a strike barely moved a keeper.
- Highest: Kilnbeetle 17.51, Pricklenut 17.33, Cinderroost 16.81, Rillfin 16.14, Ashmane 15.97, Hushowl 15.63.

Support moves (mend, rally, shield) are supposed to deal less damage. The problem was the 2-power commons that also lacked a strong second move: they were fielded because someone caught them, then they chipped.

### Combos (before)

ECLIPSE! landed 17,472 times, WILDFIRE! 14,545, STATUS COMBO! 10,687, STEAM BURST! 9,880, CONDUCT! 8,074. ECLIPSE is legal in both Glimmer→Gloam and Gloam→Glimmer order, so it shows up more. The +30% combo bonus made those follow-ups the default way to melt a hall, which is why 4–6 player tables with mixed types steamrolled Standard.

## Tuning

The catch-then-gym loop, types, status, swap, Team Burst, stagger, Phase 2, and Spirit moves are unchanged.

### Creatures

Commons and their risen forms that sat at 2 power moved to 3 power, with a small HP bump on the frailest bodies (Brookbit, Dawnmote, Gleamfly, Cinderkit, and the matching risen forms). Evolve still raises the ceiling; the first form is no longer a wasted seat.

Pricklenut dropped from 5 power to 4. It was a rare Bruiser with Blast, and it sat at the top of the damage chart next to wanderers.

### Moves

Blast 2.0 → 1.85, Pierce 1.4 → 1.35, Sunflare 2.8 → 2.55, Eclipse 2.0 → 1.9. Drain, Soak, Daze, Burn, Lull, Snare, and Blight got a small bump so status and chip moves are worth a signature turn. Mend, Rally, and Shield still do their support jobs.

### Combos and Team Burst

Elemental combo bonus 30% → 22%. Team Burst multiplier 2.2 → 2.05. Stagger bonus 1.5 → 1.45. Combos still fire. The TV chip and banner now print the live V8 percent (`STATUS COMBO! +22%` in the refreshed screenshots).

### Gyms and party scaling

Hall 1 is back to the original teaching stats (power 2.4, base 11, per 8). Halls 2–6 keep a modest HP and power bump over the original trail, well below the first stacked pass:

| Hall | Original power / base / per | First tune | Revised |
| --- | --- | --- | --- |
| 2 Spray House | 4 / 18 / 22 | 4.7 / 28 / 28 | 4.45 / 24 / 25 |
| 3 Lantern Loft | 5.25 / 20 / 25 | 5.9 / 32 / 31 | 5.6 / 27 / 28 |
| 4 Kiln Hall | 5.25 / 22 / 27 | 5.9 / 34 / 33 | 5.6 / 29 / 30 |
| 5 Hollow Stair | 6.5 / 25 / 30 | 7.1 / 38 / 36 | 6.85 / 33 / 34 |
| 6 Wild Crown | 6.25 / 46 / 52 | 6.7 / 58 / 58 | 6.55 / 60 / 60 |

Standard difficulty HP/power: original 1.00 / 1.10, first tune 1.08 / 1.22, revised 1.04 / 1.16. Wild: original 1.30 / 1.45, first tune 1.16 / 1.28, revised 1.22 / 1.36.

Two-player keepers use `PAIR_PW` 0.9. Larger parties get extra HP through `OPEN_HP` so 5–6 player tables do not sit above the 88% win cap.

### V8, GRP, and OPEN_HP

Original engine defaults, before this lab:

- `GRP`: `{ h0: 1.25, hn: 0.14, p0: 1.0, pn: 0.2 }`
- `OPEN_HP`: `{ 1: 0.8, 2: 0.9, 3: 0.94, 4: 0.94, 5: 0.97, 6: 1 }`
- `V8`: `{ hpg: 1.2, pwg: 1.2, combo: 0.3, burst: 2.2, cap: 40, stg: 1.5, p2: 1.1, hp: 1 }`

First tune on this PR:

- `GRP`: `{ h0: 1.22, hn: 0.12, p0: 1.0, pn: 0.18 }`
- `OPEN_HP`: `{ 1: 0.8, 2: 0.68, 3: 0.9, 4: 0.97, 5: 1, 6: 1.02 }`
- `V8`: `{ hpg: 1.32, pwg: 1.26, combo: 0.22, burst: 2.05, cap: 40, stg: 1.45, p2: 1.12, hp: 1.12 }`

Revised values now in `bestiary.js`:

- `GRP`: `{ h0: 1.24, hn: 0.135, p0: 1.0, pn: 0.175 }`
- `OPEN_HP`: `{ 1: 0.8, 2: 0.78, 3: 0.96, 4: 0.97, 5: 1.22, 6: 1.22 }`
- `V8`: `{ hpg: 1.26, pwg: 1.2, combo: 0.22, burst: 2.05, cap: 40, stg: 1.45, p2: 1.1, hp: 1.02 }`
- `PAIR_PW`: `0.9`

`hpg` and `hp` came down from 1.32 / 1.12 to 1.26 / 1.02. `pwg` is back to the original 1.2. Combo, burst, and stagger stay at the first-tune combat values.

## After: 3,200 runs on the revised numbers

Same seed, same grid.

| Slice | Before win | First tune win | Revised win | Revised turns | Revised KO |
| --- | --- | --- | --- | --- | --- |
| All runs | 83.9% | 74.7% | 77.8% | 38.4 | 18.91 |
| First Trail | 99.9% | 99.9% | 99.9% | 7.9 | 0.12 |
| Standard | 90.6% | 71.6% | 79.4% | 54.0 | 24.85 |
| Quick | 84.5% | 69.9% | 75.5% | 36.6 | 18.18 |
| Wild | 60.6% | 57.5% | 56.4% | 55.0 | 32.47 |
| random | 55.5% | 33.9% | 40.6% | | |
| greedy | 92.1% | 85.5% | 88.1% | | |
| coop | 99.8% | 99.6% | 99.4% | | |
| mixed | 88.3% | 79.9% | 83.0% | | |

Party-size win rates after the revision: 79.8% (2p), 80.0% (3p), 77.7% (4p), 74.8% (5p), 76.6% (6p). The Standard mixed slice is the fairness check that now sits inside 80–88% for every party size.

Gym clear rates after the revision: Burr Gate 99.4%, Spray House 95.0%, Lantern Loft 97.6%, Kiln Hall 98.5%, Hollow Stair 95.4%, Wild Crown 79.4%. Spray House turns are 9.8, down from 10.6 on the first tune and up from 8.1 before any change.

### Creatures after

Lowest damage per fielded turn on the revised grid: Wishling 4.25, Prismouse 4.89, Dawnmote 5.26, Halowl 5.32, Dimsnail 5.50. The old 3.1–3.8 floor is gone. Wishling is still a Rally support, so it stays at the bottom of the damage list on purpose.

Highest: Cinderroost 16.41, Rillfin 16.15, Kilnbeetle 15.93, Duskmantle 15.75, Ashmane 15.11. Pricklenut is 13.61, down from 17.33.

### Combos after

ECLIPSE! 21,995, WILDFIRE! 16,334, STATUS COMBO! 12,260, STEAM BURST! 11,492, CONDUCT! 9,243, TEAM BURST 3,894. ECLIPSE is still the most common named combo because it works in both directions.

## What did not change

First Trail still clears about every time. That is the teaching run. A fully coordinated coop table still wins almost every Standard run: the bots answer every team move and fire every Burst. Mixed tables, the closer stand-in for a living room, now lose often enough that gyms matter, and every Standard mixed party size sits between 80% and 88%.

No hub version bump, no service-worker cache bump, no Firebase deploy, no `database.rules.json` change. The simulator lives in `tools/` so it is not a shipped TV asset.
