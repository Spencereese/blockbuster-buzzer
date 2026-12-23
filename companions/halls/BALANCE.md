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

| Party | Before win | After win |
| --- | --- | --- |
| 2p | 87.5% | 80.0% |
| 3p | 97.5% | 82.5% |
| 4p | 97.5% | 77.5% |
| 5p | 97.5% | 87.5% |
| 6p | 97.5% | 85.0% |

Before tuning, a mixed Standard table of 3–6 players almost never lost. Two-player tables were 10 points behind. Halls 2–5 cleared at 96–99%. A coordinated table won 99.8% of all runs.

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

Elemental combo bonus 30% → 22%. Team Burst multiplier 2.2 → 2.05. Stagger bonus 1.5 → 1.45. Combos still fire and still show on the TV (`CONDUCT! +22%` in the post-tune screenshots). They no longer erase a gym by themselves.

### Gyms and party scaling

Halls 2–6 gained HP and a little power so a mixed table has to actually fight. Hall 1 stays a teaching gym (power still capped). Standard difficulty HP/power went from 1.00 / 1.10 to 1.08 / 1.22. Wild came down from 1.30 / 1.45 to 1.16 / 1.28 after the gym HP bump, so Wild stayed hard without becoming a wipe.

Two-player keepers now use 68% of the usual HP (`OPEN_HP`) and 90% power (`PAIR_PW`), because a pair lands far fewer combos. Wild party multipliers for 4–6 players were eased, and 3-player Wild now gets a small bump so 3p is not the easy Wild table.

## After: 3,200 runs on the tuned numbers

Same seed, same grid.

| Slice | Before win | After win | After turns | After KO |
| --- | --- | --- | --- | --- |
| All runs | 83.9% | 74.7% | 38.3 | 20.41 |
| First Trail | 99.9% | 99.9% | 8.6 | 0.13 |
| Standard | 90.6% | 71.6% | 53.6 | 28.04 |
| Quick | 84.5% | 69.9% | 37.1 | 20.29 |
| Wild | 60.6% | 57.5% | 53.9 | 33.18 |
| random | 55.5% | 33.9% | | |
| greedy | 92.1% | 85.5% | | |
| coop | 99.8% | 99.6% | | |
| mixed | 88.3% | 79.9% | | |

Party-size win rates after tuning: 73.3% (2p), 73.4% (3p), 74.5% (4p), 76.1% (5p), 76.3% (6p). The spread across the full grid is 3 points, down from 7.7.

Standard mixed party spread is 77.5–87.5%, down from 87.5–97.5%. Two-player Standard mixed is 80.0%, in line with the rest of the table.

Gym clear rates after tuning: Burr Gate 99.3%, Spray House 90.6%, Lantern Loft 96.1%, Kiln Hall 97.5%, Hollow Stair 95.0%, Wild Crown 80.4%. Spray House and the Crown are the real checks. Fights last longer (Spray House 8.1 → 10.6 turns).

### Creatures after

Lowest damage per fielded turn: Wishling 4.24, Prismouse 4.96, Dawnmote 5.11, Halowl 5.28, Dimsnail 5.56. The old 3.1–3.8 floor is gone. Wishling is still a Rally support, so it stays at the bottom of the damage list on purpose.

Highest: Cinderroost 16.39, Duskmantle 15.76, Rillfin 15.58, Kilnbeetle 15.53, Ashmane 15.18, Hushowl 15.18. Pricklenut fell from 17.33 to 13.07.

### Combos after

ECLIPSE! 21,825, WILDFIRE! 16,204, STATUS COMBO! 12,415, STEAM BURST! 11,588, CONDUCT! 9,149, TEAM BURST 4,102. Counts rose because fights last longer, not because combos hit harder. ECLIPSE is still the most common named combo because it works in both directions.

## What did not change

First Trail still clears about every time. That is the teaching run. A fully coordinated coop table still wins almost every Standard run: the bots answer every team move and fire every Burst. Mixed tables, the closer stand-in for a living room, now lose often enough that gyms matter. Random-only tables drop to 33.9%; a table that never guards or swaps should struggle.

No hub version bump, no service-worker cache bump, no Firebase deploy, no `database.rules.json` change. The simulator lives in `tools/` so it is not a shipped TV asset.
