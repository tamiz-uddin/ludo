# Ludo

A 3D Ludo game for the browser, in development. Local play for two to four people or bots works; online play is planned.

## Packages

- `apps/web`: the Next.js app, with the setup menu, 3D board and local play.
- `packages/ai`: easy, medium and hard bots. Hard looks ahead with expectiminimax.
- `packages/engine`: the rules, as pure functions over JSON state. No UI, network or randomness.

## Commands

    pnpm install
    pnpm dev         # http://localhost:3000
    pnpm test
    pnpm test:e2e    # plays full games in the installed Google Chrome
    pnpm typecheck
    pnpm build

To compare bots over many games: `pnpm --filter @ludo/ai arena hard medium 1000`

In a game, `R` rolls and `1` to `4` move a token.

## Rules

- A six releases a token. A six, a capture or reaching home grants one more roll; these do not stack.
- A third six in a row ends the turn without a move.
- The four start squares and four stars are safe: no captures, and tokens of any colour can share them.
- Reaching home needs an exact roll.
- Play continues until every place is decided.
- Optional: two same-colour tokens on an unsafe square form a block that opponents cannot land on or pass.

Each rule that varies between households is a flag in `packages/engine/src/types.ts`.
