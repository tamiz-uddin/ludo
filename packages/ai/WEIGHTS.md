# Expert weights: provenance

The expert bot's trained weights live beside this file, packed as one signed
byte per weight with one scale per network section (`scripts/pack.ts` writes
them, `src/expert.ts` reads and validates them):

| Weights | File | Board | Games | Weights |
| --- | --- | --- | --- | --- |
| solo | `src/expert-weights.ts` | 4 | Solo games on the board for four | 34,560 |
| team | `src/team-weights.ts` | 4 | 2v2 team games | 34,560 |
| six | `src/six-weights.ts` | 6 | Games on the board for six | 70,592 |

Each kind of game has its own weights because mixing them makes the expert
weaker at all of them. The network shape is in `src/network.ts` (64 then 32
hidden units); the board-for-six network also takes the game length as an
input.

## Where these weights came from

- **Source commit:** `1b89f8e` ("feat: train the expert on a GPU, for the new
  pairs and dice"). These are the weights as of that commit; they were trained
  for the current pair/block rules and lively dice.
- **Training method:** self-play. The network estimates each player's chance
  of winning; games are played out choosing the move with the best estimate,
  and the estimates along the way are corrected towards the result, blended
  with what the network expected (lambda 0.8). Two trainers implement the same
  method and produce interchangeable weight files:
  - `scripts/train.ts` — TypeScript worker threads sharing one set of weights,
    learning rate decaying over the run (defaults 0.005 to 0.0005).
  - `gpu/train.py` — the same rules, network and training in Python with JAX
    for a GPU machine (about 70 times as many games), using Adam and a slow
    average of the weights. `gpu/check.py` checks it agrees with the
    TypeScript engine and network before training.
  Training games mostly use the usual rules, with some rule variations, player
  counts and (for six) game lengths mixed in, so the expert can play those too.
- **Reported strength:** the commit that introduced these weights reports the
  new expert beating the previous expert in about **71%** of 2/4-player games,
  **75%** of team games and **57%** of six-player games. The sample sizes and
  exact match conditions behind those numbers were not recorded.

## Not recorded (unknown)

The following were not written down when these weights were trained, so they
are unknown rather than guessed:

- Training dates, duration, and hardware for each set of weights.
- Random seeds, number of games or positions trained on, and learning rates
  actually used.
- Whether each set came from the TypeScript trainer, the GPU trainer, or
  continued training across both.
- Arena sample sizes and conditions for the percentages above.

When retraining, add the date, seed, games played, trainer and settings, and
the arena result with its sample size here, so the next set of weights does
not have the same gaps.
