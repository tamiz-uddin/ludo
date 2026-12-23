'use client';

import { HOME, YARD, legalMoves } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import { useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useOnline } from '../lib/online.ts';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import { starFor } from '../lib/stars.ts';
import { selectCanAct, useGame } from '../lib/store.ts';
import { Badge } from './Badge.tsx';
import { Menu } from './Menu.tsx';
import { useAutoPlay } from './useAutoPlay.ts';
import { useSecondsLeft } from './useSecondsLeft.ts';

function PlayerChip({ color }: { color: Color }) {
  const game = useGame((s) => s.game)!;
  const name = useGame((s) => s.names[color]);
  const seat = useGame((s) => s.seats[color] ?? 'person');
  const { hex } = PLAYER_STYLE[color];
  const active = game.phase !== 'over' && game.current === color;
  const online = useOnline((s) => s.room?.seats.find((p) => p.color === color));
  const you = useOnline((s) => s.me === color);
  const region = useGame((s) => starFor(color, s.genders[color], game.captures[color], s.deal).region);
  const home = game.tokens[color].filter((p) => p === HOME).length;
  const notes = [
    seat !== 'person' && LEVEL_LABEL[seat],
    you && 'You',
    online && !online.connected && 'Offline',
    online?.connected && online.away && 'Away',
  ].filter((note) => typeof note === 'string');
  return (
    <li
      aria-current={active || undefined}
      className="surface relative flex min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2"
    >
      {/* Lights up on this player's turn. Fading a layer is smoother than changing its shadow. */}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-0 rounded-xl transition-opacity duration-300 ${active ? '' : 'opacity-0'}`}
        style={{ boxShadow: `inset 0 0 0 2px ${hex}, 0 0 22px -2px ${hex}` }}
      />
      <Badge
        color={color}
        className={`size-9 transition-transform duration-300 ease-spring ${active ? 'scale-110' : ''}`}
      />
      <span className="min-w-0 leading-tight">
        <span className="block truncate font-semibold">
          {name}
          {you && <span className="sr-only"> (you)</span>}
        </span>
        <span className="block text-xs whitespace-nowrap text-muted">
          {[...notes, region].join(', ')}
          <span className="sr-only">, </span>
          <span className="sr-only">{home}/4 home</span>
        </span>
        <span aria-hidden className="mt-1 flex gap-1">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`size-2 rounded-full transition-all duration-500 ease-spring ${i < home ? 'scale-125' : 'bg-white/20'}`}
              style={i < home ? { background: hex, boxShadow: `0 0 6px ${hex}` } : undefined}
            />
          ))}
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
  const mySeat = useOnline((s) => s.room?.seats.find((p) => p.color === s.me));
  const busy = useOnline((s) => s.busy);
  const primary = 'key flex-1 py-3';
  const secondary = 'key-quiet flex-1 py-3';
  return (
    <section
      aria-labelledby="results-title"
      className="fixed inset-0 z-30 grid animate-fade place-items-center bg-[#081a19]/55 p-5 [animation-delay:700ms]"
    >
      <div className="surface w-full max-w-sm animate-pop rounded-3xl p-6 [animation-delay:900ms]">
        <h2 id="results-title" className="text-3xl font-black">
          {names[ranking[0]!]} wins
        </h2>
        <ol className="mt-4 space-y-2">
          {ranking.map((color, i) => (
            <li
              key={color}
              className={`flex animate-rise items-center gap-3 rounded-xl px-3 py-2 ${i === 0 ? 'bg-brass/15 text-lg font-bold' : 'bg-white/5'}`}
              style={{ animationDelay: `${1050 + i * 110}ms` }}
            >
              <span className={`w-4 ${i === 0 ? 'text-brass' : 'text-muted'}`}>{i + 1}</span>
              <Badge color={color} />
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
              onClick={() => mySeat && void online.quick(mySeat.name, mySeat.gender)}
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
      className="absolute inset-x-3 top-1 z-10 mx-auto flex w-fit animate-unfold items-center gap-4 rounded-xl bg-cream px-4 py-2 font-semibold text-panel shadow-xl"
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
  const onlineEndsAt = useOnline((s) => s.turnEndsAt);
  const autoPlayAt = useAutoPlay();
  const seconds = useSecondsLeft(online ? onlineEndsAt : autoPlayAt);
  const showTime = seconds !== null && game.phase !== 'over';
  let prompt = '';
  if (canRoll) prompt = `${names[game.current]} to roll. Tap the dice.`;
  else if (moves.length > 1) prompt = 'Tap a token to move it.';
  else if ((botTurn || online) && game.phase !== 'over' && message === '') {
    prompt = `${names[game.current]} is playing.`;
  }
  const button = 'key min-h-11 min-w-11 px-3';

  return (
    <section
      aria-label="Turn"
      className="relative col-span-2 flex min-h-12 items-start justify-center gap-3 px-3 text-center wide:col-span-1 wide:col-start-1 wide:row-start-2 wide:justify-start wide:text-left lg:text-lg"
    >
      <p role="status">
        <span key={`${message}${prompt}`} className="block animate-rise">
          {message} {prompt && <span className="text-muted">{prompt}</span>}
        </span>
      </p>
      {showTime && (
        <p className={`shrink-0 tabular-nums ${seconds <= 5 ? 'font-bold' : 'text-muted'}`}>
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
        {/* Fade the sides, so the board's shadow does not end at a hard edge. */}
        <div className="h-full wide:mask-x-from-97%">{children}</div>
        <OnlineBanner />
        {game.phase === 'over' && <Results />}
      </div>
    </>
  );
}
