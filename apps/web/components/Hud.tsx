'use client';

import { HOME, YARD, legalMoves } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import { selectCanAct, useGame } from '../lib/store.ts';

function PlayerChip({ color }: { color: Color }) {
  const game = useGame((s) => s.game)!;
  const name = useGame((s) => s.names[color]);
  const seat = useGame((s) => s.seats[color] ?? 'person');
  const { hex, symbol, label } = PLAYER_STYLE[color];
  const active = game.phase !== 'over' && game.current === color;
  const home = game.tokens[color].filter((p) => p === HOME).length;
  return (
    <li
      aria-current={active || undefined}
      className="flex min-w-0 items-center gap-2 rounded-lg border-2 bg-panel px-3 py-1.5"
      style={{ borderColor: active ? hex : 'transparent' }}
    >
      <span aria-hidden style={{ color: hex }}>
        {symbol}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate font-semibold">{seat === 'person' ? name : label}</span>
        <span className="block text-sm whitespace-nowrap text-muted">
          {seat !== 'person' && `${LEVEL_LABEL[seat]}, `}
          {home}/4<span className="sr-only"> home</span>
        </span>
      </span>
    </li>
  );
}

function LeaveButton() {
  const leave = useGame((s) => s.leave);
  const [asking, setAsking] = useState(false);
  const style = 'rounded-lg bg-panel px-3 py-2 text-sm font-semibold';
  if (!asking) {
    return (
      <button type="button" className={style} onClick={() => setAsking(true)}>
        Leave
      </button>
    );
  }
  return (
    <div className="flex gap-2">
      <button type="button" className={style} onClick={leave}>
        End this game
      </button>
      <button type="button" autoFocus className={style} onClick={() => setAsking(false)}>
        Keep playing
      </button>
    </div>
  );
}

function Results() {
  const { ranking } = useGame((s) => s.game)!;
  const names = useGame((s) => s.names);
  const rematch = useGame((s) => s.rematch);
  const leave = useGame((s) => s.leave);
  return (
    <section
      aria-labelledby="results-title"
      className="absolute inset-0 grid place-items-center bg-table/70 p-5"
    >
      <div className="w-full max-w-sm rounded-2xl bg-panel p-6">
        <h2 id="results-title" className="text-3xl font-black">
          {names[ranking[0]!]} wins
        </h2>
        <ol className="mt-4 space-y-2">
          {ranking.map((color, i) => (
            <li key={color} className="flex items-center gap-3">
              <span className="w-4 text-muted">{i + 1}</span>
              <span aria-hidden style={{ color: PLAYER_STYLE[color].hex }}>
                {PLAYER_STYLE[color].symbol}
              </span>
              {names[color]}
            </li>
          ))}
        </ol>
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            autoFocus
            onClick={rematch}
            className="flex-1 rounded-lg bg-cream py-3 font-bold text-panel"
          >
            Play again
          </button>
          <button
            type="button"
            onClick={leave}
            className="flex-1 rounded-lg border border-line py-3 font-bold"
          >
            Change players
          </button>
        </div>
      </div>
    </section>
  );
}

function whereIs(progress: number): string {
  if (progress === YARD) return 'in the yard';
  if (progress > 50) return 'in the home column';
  return `on step ${progress + 1}`;
}

function Controls() {
  const game = useGame((s) => s.game)!;
  const canAct = useGame(selectCanAct);
  const seat = useGame((s) => (s.game ? s.seats[s.game.current] : undefined));
  const names = useGame((s) => s.names);
  const message = useGame((s) => s.message);
  const roll = useGame((s) => s.roll);
  const move = useGame((s) => s.move);

  const moves = useMemo(() => (canAct ? legalMoves(game) : []), [game, canAct]);
  const canRoll = canAct && game.phase === 'roll';
  const botTurn = game.phase !== 'over' && seat !== undefined && seat !== 'person';

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === 'r') roll();
      if (/^[1-4]$/.test(event.key)) move(Number(event.key) - 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [roll, move]);

  const { hex } = PLAYER_STYLE[game.current];
  let prompt = '';
  if (canRoll) prompt = `${names[game.current]} to roll.`;
  else if (moves.length > 0) prompt = 'Choose a token.';
  else if (botTurn && message === '') prompt = `${names[game.current]} is playing.`;

  return (
    <footer className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 bg-panel px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <p role="status" className="min-h-6 w-full text-center sm:w-auto sm:min-w-72 sm:text-left">
        {message} {prompt}
      </p>
      <div className="flex min-h-12 items-center gap-2">
        {moves.length > 0 ? (
          moves.map((m) => (
            <button
              key={m.token}
              type="button"
              onClick={() => move(m.token)}
              aria-label={`Move token ${m.token + 1}, ${whereIs(m.from)}${m.captures.length > 0 ? ', captures' : ''}`}
              className="size-12 rounded-lg border-2 text-lg font-bold"
              style={{ borderColor: hex }}
            >
              {m.token + 1}
            </button>
          ))
        ) : (
          <button
            type="button"
            onClick={() => roll()}
            aria-disabled={!canRoll}
            className="h-12 rounded-lg bg-cream px-8 text-lg font-bold text-panel aria-disabled:opacity-40"
          >
            Roll
          </button>
        )}
      </div>
    </footer>
  );
}

/** Everything around the board. The scene is passed in as children. */
export function Hud({ children }: { children: ReactNode }) {
  const game = useGame((s) => s.game)!;
  return (
    <>
      <header className="flex items-start justify-between gap-3 p-3">
        <ul className="grid min-w-0 grid-cols-2 gap-2 sm:flex">
          {game.players.map((color) => (
            <PlayerChip key={color} color={color} />
          ))}
        </ul>
        <LeaveButton />
      </header>
      <div className="relative min-h-0 flex-1">
        {children}
        {game.phase === 'over' && <Results />}
      </div>
      <Controls />
    </>
  );
}
