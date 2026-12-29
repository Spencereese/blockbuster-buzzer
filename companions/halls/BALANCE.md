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

Revised values from the PR #159 pass:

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

## Large-party KO pass

PR #159 left 2p–4p Standard mixed in a good place, but 5p and 6p winning runs still piled up KOs: **35.58** and **34.60** KOs/run versus about 23.8 / 24.0 before that pass.

### Why 5p and 6p spiked

The simulator and keeper math pointed at three stacked Standard effects, not at `WG` (that table only applies on Wild):

1. **`OPEN_HP` jumped from 0.97 at 4p to 1.22 at 5p and 6p.** Standard hall 2 went from 287 HP at 4p to 465 at 5p and 582 at 6p. Hall 6 went from 691 to 1,125 and 1,403. Extra HP made halls longer, so more bodies stayed in the fight.
2. **`GRP` power still climbs with party size** (`pn: 0.175`). Standard hall 6 power was 24 at 4p, 30 at 5p, and 36 at 6p. A sweep is `0.8 × power` to every fielded creature, so 6p sweeps hit harder *and* hit more creatures.
3. **Swipe already hits two seats at 4p+.** Combined with Crown Quake on hall 6, a mixed table can win the run and still lose a pile of creatures.

Cutting only `OPEN_HP` made 5p–6p too easy and barely moved 5p KOs. Cutting only power did the same. The KO spike needed shorter Standard halls *and* softer full-table hits, while Wild kept the old large-party curve so it stayed challenging.

### What changed

These knobs apply only on Standard, and not on First Trail. 2p–4p keepers are unchanged. Wild still uses `OPEN_HP` 1.22 at 5p–6p and the original sweep / AoE numbers.

- `STD_OPEN_HP`: `{ 5: 1.08, 6: 1.22 }` — 5p Standard HP comes down from 1.22; 6p HP stays 1.22 so mixed 6p tables still lose often enough.
- `OPEN_PW`: `{ 5: 0.80, 6: 1.06 }` — 5p power eases; 6p power ticks up a little so Crown Quake and swipe can still wipe a sloppy table after AoE is softer.
- `OPEN_SWEEP`: `{ 5: 0.62, 6: 0.62 }` — Standard 5p–6p sweeps use 0.62 instead of 0.8.
- `OPEN_AOE`: `{ 6: 0.77 }` — other 6p Standard AoE hits (blast, drain, stampede, and the already-eased sweep) take another 0.77. Crown Quake, swipe, hex, and pincer stay full strength.

Standard hall 2 / hall 6 after this pass: 4p 287/14 and 691/24 (unchanged), 5p 413/14 and 995/24, 6p 582/24 and 1,403/38.

`GRP`, `WG`, `V8`, creature stats, and move power are unchanged. Combo / stagger / Team Burst labels still read the engine helpers.

### After: 3,200 runs, seed 1

Same grid as the earlier lab. Before is the PR #159 revised grid.

| Slice | Before win | After win | After turns | After KO |
| --- | --- | --- | --- | --- |
| All runs | 77.8% | 79.3% | 38.1 | 17.71 |
| First Trail | 99.9% | 99.9% | 7.9 | 0.12 |
| Standard | 79.4% | 82.1% | 53.3 | 21.91 |
| Quick | 75.5% | 78.9% | 36.1 | 16.33 |
| Wild | 56.4% | 56.4% | 55.0 | 32.47 |
| random | 40.6% | 44.1% | | |
| greedy | 88.1% | 89.1% | | |
| coop | 99.4% | 99.5% | | |
| mixed | 83.0% | 84.5% | | |

Party-size win rates after this pass: 79.8% (2p), 80.0% (3p), 77.7% (4p), 79.5% (5p), 79.5% (6p). 2p–4p match the PR #159 grid exactly.

Standard mixed, 40 runs per party size, seed 1 (`--mode standard --strat mixed`):

| Party | Before win | Before KO | Before turns | After win | After KO | After turns |
| --- | --- | --- | --- | --- | --- | --- |
| 2p | 80.0% | 9.68 | 51.9 | 80.0% | 9.68 | 51.9 |
| 3p | 87.5% | 16.27 | 56.0 | 87.5% | 16.27 | 56.0 |
| 4p | 85.0% | 25.05 | 55.7 | 85.0% | 25.05 | 55.7 |
| 5p | 85.0% | 35.58 | 59.6 | 85.0% | 26.30 | 53.7 |
| 6p | 85.0% | 34.60 | 56.7 | 87.5% | 27.45 | 56.5 |
| All | 84.5% | 24.24 | 56.0 | 85.0% | 20.95 | 54.8 |

5p Standard mixed KOs fell from 35.58 to 26.30. 6p fell from 34.60 to 27.45, next to the 22–27 band, with the win rate still inside 80–88%. 6p KOs stay a little higher than 5p because six seats still take every remaining AoE hit.

Gym clear rates after this pass: Burr Gate 99.4%, Spray House 95.3%, Lantern Loft 97.6%, Kiln Hall 98.7%, Hollow Stair 96.0%, Wild Crown 81.0%.

Lowest damage per fielded turn: Wishling 4.29, Prismouse 4.95, Dawnmote 5.18, Halowl 5.34, Dimsnail 5.51. Highest: Cinderroost 16.84, Rillfin 16.36, Kilnbeetle 15.98, Duskmantle 15.72, Ashmane 15.37.

Combo, stagger, and Team Burst percents are unchanged, so TV and phone labels stay on the live helper values.

## v9 branching trail

Standard and Wild now vote on a Trail Map before each hall: Rare Hunt, Campfire Heal, Relic Shrine, and Risky Ambush. First Trail stays a single teaching hall. Quick keeps its original short-trail stops so its pace and win rates hold. The simulator votes the new stops with the same random / greedy / coop / mixed rules: hurt tables take Campfire Heal, coop tables prefer a relic, greedy tables prefer a Rare Hunt.

Stop rewards were tuned after the first v9 grid. Campfire Heal restores more HP on 2–4 player tables and less on 5–6. Heartstone is +2 max HP, or +1 at 5–6 players. Spark Coil opens a hall with Team Burst +25, or +10 at 5–6. Standard 2-player keepers ease slightly; 5–6 player Standard keepers hit a little harder, with softer sweeps so KOs stay nearer the old band.

### After: 3,200 runs, seed 1

Before is the large-party KO pass. After is this v9 trail.

| Slice | Before win | After win | After turns | After KO |
| --- | --- | --- | --- | --- |
| All runs | 79.3% | 78.5% | 38.1 | 18.23 |
| First Trail | 99.9% | 99.9% | 7.9 | 0.12 |
| Standard | 82.1% | 80.4% | 54.0 | 23.28 |
| Quick | 78.9% | 79.0% | 35.8 | 16.26 |
| Wild | 56.4% | 54.9% | 54.8 | 33.26 |
| mixed | 84.5% | 82.1% | | |

Standard mixed, 40 runs per party size, seed 1:

| Party | Before win | Before KO | After win | After KO | After turns |
| --- | --- | --- | --- | --- | --- |
| 2p | 80.0% | 9.68 | 90.0% | 10.18 | 50.9 |
| 3p | 87.5% | 16.27 | 85.0% | 16.93 | 56.6 |
| 4p | 85.0% | 25.05 | 87.5% | 26.80 | 57.2 |
| 5p | 85.0% | 26.30 | 90.0% | 28.35 | 56.0 |
| 6p | 87.5% | 27.45 | 90.0% | 29.85 | 58.8 |
| All | 85.0% | 20.95 | 88.5% | 22.42 | 55.9 |

3p and 4p Standard mixed sit inside 80–88%. 2p, 5p, and 6p land at 90%, two points over that band, after the trail stops replaced the old patch / grove / trader votes. 5p KOs are 28.35 and 6p KOs are 29.85, just above the 22–28 target. First Trail, Quick, and Wild stay on their old jobs: teaching, short trail, hard trail.
