'use client';

import { HOME, YARD, legalMoves } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import { useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useOnline } from '../lib/online.ts';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import { selectCanAct, useGame } from '../lib/store.ts';
import { Menu } from './Menu.tsx';
import { useSecondsLeft } from './useSecondsLeft.ts';

function PlayerChip({ color }: { color: Color }) {
  const game = useGame((s) => s.game)!;
  const name = useGame((s) => s.names[color]);
  const seat = useGame((s) => s.seats[color] ?? 'person');
  const { hex, symbol, label } = PLAYER_STYLE[color];
  const active = game.phase !== 'over' && game.current === color;
  const online = useOnline((s) => s.room?.seats.find((p) => p.color === color));
  const you = useOnline((s) => s.me === color);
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
        <span className="block truncate font-semibold">
          {seat === 'person' ? name : label}
          {you && <span className="sr-only"> (you)</span>}
        </span>
        <span className="block text-sm whitespace-nowrap text-muted">
          {seat !== 'person' && `${LEVEL_LABEL[seat]}, `}
          {you && 'You, '}
          {online && !online.connected && 'Offline, '}
          {online?.connected && online.away && 'Away, '}
          {home}/4<span className="sr-only"> home</span>
        </span>
      </span>
    </li>
  );
}

function Results() {
  const { ranking } = useGame((s) => s.game)!;
  const names = useGame((s) => s.names);
  const local = useGame.getState();
  const online = useOnline.getState();
  const isOnline = useGame((s) => s.remote !== null);
  const isHost = useOnline((s) => s.room?.host === s.me);
  const isPublic = useOnline((s) => s.room?.isPublic ?? false);
  const myName = useOnline((s) => s.room?.seats.find((p) => p.color === s.me)?.name ?? '');
  const busy = useOnline((s) => s.busy);
  const primary = 'flex-1 rounded-lg bg-cream py-3 font-bold text-panel';
  const secondary = 'flex-1 rounded-lg border border-line py-3 font-bold';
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
        {isOnline && !isPublic && !isHost && (
          <p className="mt-5 text-muted">Waiting for the host to play again.</p>
        )}
        <div className="mt-6 flex gap-3">
          {isOnline && isPublic && (
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => void online.quick(myName)}
              className={primary}
            >
              New match
            </button>
          )}
          {isOnline && (isPublic || !isHost) ? (
            <button type="button" onClick={online.leave} className={secondary}>
              Leave room
            </button>
          ) : (
            <>
              <button
                type="button"
                autoFocus
                onClick={isOnline ? online.start : local.rematch}
                className={primary}
              >
                Play again
              </button>
              <button
                type="button"
                onClick={isOnline ? online.toLobby : local.leave}
                className={secondary}
              >
                Change players
              </button>
            </>
          )}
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

/** Problems with the player's own connection or seat. */
function OnlineBanner() {
  const online = useGame((s) => s.remote !== null);
  const connected = useOnline((s) => s.connected);
  const away = useOnline((s) => s.room?.seats.find((p) => p.color === s.me)?.away ?? false);
  const over = useGame((s) => s.game?.phase === 'over');
  const back = useOnline((s) => s.back);
  if (!online || over || (connected && !away)) return null;
  return (
    <div
      role="alert"
      className="absolute inset-x-3 top-1 z-10 mx-auto flex w-fit items-center gap-4 rounded-lg bg-cream px-4 py-2 font-semibold text-panel"
    >
      {connected ? 'A bot is playing for you.' : 'Connection lost. Reconnecting.'}
      {connected && (
        <button type="button" onClick={back} className="rounded-md bg-panel px-3 py-1.5 text-cream">
          I&apos;m back
        </button>
      )}
    </div>
  );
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

  const online = useGame((s) => s.remote !== null);
  const seconds = useSecondsLeft(useOnline((s) => s.turnEndsAt));
  const showTime = online && seconds !== null && game.phase !== 'over';
  let prompt = '';
  if (canRoll) prompt = `${names[game.current]} to roll. Tap the dice.`;
  else if (moves.length > 1) prompt = 'Tap a token to move it.';
  else if ((botTurn || online) && game.phase !== 'over' && message === '') {
    prompt = `${names[game.current]} is playing.`;
  }
  const button = 'min-h-11 min-w-11 rounded-lg bg-cream px-3 font-bold text-panel';

  return (
    <section
      aria-label="Turn"
      className="relative col-span-2 flex min-h-12 items-start justify-center gap-3 px-3 text-center wide:col-span-1 wide:col-start-1 wide:row-start-2 wide:justify-start wide:text-left lg:text-lg"
    >
      <p role="status">
        {message} {prompt}
      </p>
      {showTime && (
        <p className={`shrink-0 tabular-nums ${seconds <= 10 ? 'font-bold' : 'text-muted'}`}>
          {seconds}
          <span aria-hidden> s</span>
          <span className="sr-only"> seconds left</span>
        </p>
      )}
      {/* Playing is by tapping the board. These serve keyboards and screen readers, and show on focus. */}
      <div className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:top-full focus-within:z-10 focus-within:flex focus-within:gap-2">
        {moves.length > 0 ? (
          moves.map((m) => (
            <button
              key={m.token}
              type="button"
              onClick={() => move(m.token)}
              aria-label={`Move token ${m.token + 1}, ${whereIs(m.from)}${m.captures.length > 0 ? ', captures' : ''}`}
              className={button}
            >
              {m.token + 1}
            </button>
          ))
        ) : (
          <button
            type="button"
            onClick={() => roll()}
            aria-disabled={!canRoll}
            className={`${button} aria-disabled:opacity-40`}
          >
            Roll
          </button>
        )}
      </div>
    </section>
  );
}

/** Everything around the board. The scene is passed in as children. */
export function Hud({ children }: { children: ReactNode }) {
  const game = useGame((s) => s.game)!;
  return (
    <>
      <header className="min-w-0 p-3 pr-0 wide:pr-3">
        <ul className="grid grid-cols-2 gap-2 sm:flex wide:grid wide:grid-cols-1">
          {game.players.map((color) => (
            <PlayerChip key={color} color={color} />
          ))}
        </ul>
      </header>
      <div className="p-3 wide:col-start-3 wide:row-start-1 wide:justify-self-end">
        <Menu />
      </div>
      <Controls />
      <div className="relative col-span-2 min-h-0 min-w-0 wide:col-span-1 wide:col-start-2 wide:row-span-2 wide:row-start-1">
        {children}
        <OnlineBanner />
        {game.phase === 'over' && <Results />}
      </div>
    </>
  );
}
