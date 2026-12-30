# Contributing

Thanks for helping. This is a small game with strict tests; most changes are
welcome if they keep the rules honest and the tests green.

## Setting up

You need Node.js 22.18 or newer and pnpm (the exact version is pinned in
`packageManager` in the root `package.json`; `corepack enable` picks it up).

    pnpm install --frozen-lockfile
    pnpm dev          # http://localhost:3000

## Before you open a pull request

    pnpm lint           # Biome, conservative correctness rules
    pnpm format:check   # Biome formatter, config and JSON files only for now
    pnpm typecheck
    pnpm test:fast      # everything except the slow suites below
    pnpm build

Test tiers:

- `pnpm test:fast` — the pull-request suite. Run this for every change.
- `pnpm test:slow` — bot-strength and engine-simulation suites. Run these when
  you touch rules, dice, bots or the neural network. Nightly CI runs them.
- `pnpm test` — everything.
- `pnpm test:protocol` — just the protocol package.
- `pnpm coverage` — the full suite with a coverage report (no thresholds yet).
- `pnpm test:e2e` — browser tests. They use your installed Google Chrome and
  the graphics card; on a machine without one, `E2E_SOFTWARE=1 pnpm test:e2e`
  draws in software and takes much longer. WebKit and Firefox run only the
  `@smoke` tests: `pnpm --filter @ludo/web exec playwright test --project=webkit`.

Code style follows the existing files: single quotes, semicolons, two-space
indent, comments that explain why. The Biome formatter is not yet adopted for
the whole tree (turning it on would reformat most files), so please match the
style around your change instead of reformatting files you did not touch.
`.editorconfig` covers the basics.

## Rules, dice and bots

`packages/engine` is pure: no UI, network or randomness of its own. If you
change the rules, the dice odds or the network, mirror the change in
`packages/ai/gpu` (the Python/JAX copy) and check the two agree:

    cd packages/ai
    node scripts/cases.ts /tmp/cases.json
    python gpu/check.py /tmp/cases.json

The Python copy has only the classic rules, because no expert has been trained
for the master and quick modes. Mirror `captureToGoHome`, `headStart` and
`oneHomeWins` there before training one.

Dice changes must keep the disclosure in the README true: lively dice are
disclosed to players, can be turned off, and no face may exceed a 45% chance.

## Photos and sounds

Only add a photo or sound you have the right to share.

- Board photos live in `apps/web/public/board`, about 640 pixels square, and
  are listed in `apps/web/lib/photos.ts`. Every photo you did not take needs
  its author, licence, licence URL and source page in that list, so `/credits`
  can show them. Prefer Creative Commons licences that allow commercial use
  and modification (CC BY or CC BY-SA), and check the licence on the source
  page, not just in a search result.
- Do not add a photo whose origin or licence you cannot name. A few older
  files are already in that state and are listed as unknown in the README;
  please do not add more.
- Sounds follow the same rule: name the author and licence, or synthesise the
  sound in code (`apps/web/lib/funny.ts`) instead.

By contributing code you agree it is licensed under the MIT licence in
`LICENSE`. Photos and sounds keep their own licences.

## Reporting bugs and security problems

Use the issue templates for bugs and ideas. For security problems, please use
GitHub's private vulnerability reporting instead of a public issue — see
`SECURITY.md`. Never include room codes, seat secrets, leaderboard ids or
other people's chat messages in an issue or pull request.
