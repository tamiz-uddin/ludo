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
  const genders = useGame((s) => s.genders);
  const deal = useGame((s) => s.deal);
  const { file, region } = starFor(color, genders[color], game.captures[color], deal);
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
      className="surface relative flex min-w-0 items-center gap-2.5 rounded-xl p-2 sm:gap-3 sm:pr-3"
    >
      {/* Lights up on this player's turn. Fading a layer is smoother than changing its shadow. */}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-0 rounded-xl transition-opacity duration-300 ${active ? '' : 'opacity-0'}`}
        style={{ boxShadow: `inset 0 0 0 2px ${hex}, 0 0 22px -2px ${hex}` }}
      />
      <span className="relative shrink-0">
        {/* Already loaded for the board. The key makes a new star pop in. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={file}
          src={`/board/${file}`}
          alt=""
          width={48}
          height={48}
          draggable={false}
          className="size-10 animate-pop rounded-lg object-cover sm:size-12 short:size-10"
          style={{ boxShadow: `0 0 0 2px ${hex}` }}
        />
        <Badge color={color} className="absolute -right-1.5 -bottom-1.5 size-5 rounded-md" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-semibold">
          {name}
          {you && <span className="sr-only"> (you)</span>}
        </span>
        <span className="block text-xs text-muted short:truncate">
          {[...notes, region].join(', ')}
          <span className="sr-only">, </span>
          <span className="sr-only">{home}/4 home</span>
        </span>
        <span aria-hidden className="mt-1.5 flex gap-1 short:mt-1">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-1.5 max-w-6 flex-1 rounded-full transition-colors duration-500 ${i < home ? '' : 'bg-white/15'}`}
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
  const watching = useOnline((s) => s.watching);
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
          {isOnline && isPublic && !watching && (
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
              {watching ? 'Stop watching' : 'Leave room'}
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

/** The full circle. Longer turns, set on the server, stay full until this much is left. */
const RING_SECONDS = 10;

/** Time left to play, as a number in a ring that empties. */
function Countdown({ seconds, hex }: { seconds: number; hex: string }) {
  const urgent = seconds <= 3;
  return (
    <p className="relative grid size-11 shrink-0 place-items-center tabular-nums">
      <svg aria-hidden viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" fill="none">
        <circle cx="22" cy="22" r="19" strokeWidth="4" className="stroke-white/12" />
        <circle
          cx="22"
          cy="22"
          r="19"
          strokeWidth="4"
          strokeLinecap="round"
          pathLength={RING_SECONDS}
          strokeDasharray={`${Math.min(seconds, RING_SECONDS)} ${RING_SECONDS * 2}`}
          stroke={urgent ? 'var(--color-cream)' : hex}
          className="transition-[stroke-dasharray,stroke] duration-1000 ease-linear"
        />
      </svg>
      <span key={urgent ? seconds : 'calm'} className={`font-bold ${urgent ? 'animate-pop text-lg' : ''}`}>
        {seconds}
      </span>
      <span className="sr-only"> seconds left</span>
    </p>
  );
}

/** How many people are watching, for the players as well as the viewers. */
function Viewers() {
  const watching = useOnline((s) => s.watching);
  const viewers = useOnline((s) => s.room?.viewers ?? 0);
  if (viewers === 0) return null;
  return (
    <p className="mt-2 text-right text-sm text-muted">
      {watching && <span className="block font-semibold text-brass">Watching</span>}
      <span className="block tabular-nums">
        {viewers} {viewers === 1 ? 'viewer' : 'viewers'}
      </span>
    </p>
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
  const watching = useOnline((s) => s.watching);
  const onlineEndsAt = useOnline((s) => s.turnEndsAt);
  const autoPlayAt = useAutoPlay();
  const seconds = useSecondsLeft(online ? onlineEndsAt : autoPlayAt);
  const showTime = seconds !== null && game.phase !== 'over';
  let prompt = '';
  let hint = '';
  if (canRoll) {
    prompt = `${names[game.current]} to roll.`;
    hint = 'Tap the dice.';
  } else if (moves.length > 1) hint = 'Tap a token to move it.';
  else if ((botTurn || online) && game.phase !== 'over' && message === '') {
    prompt = `${names[game.current]} is playing.`;
  }
  const button = 'key min-h-11 min-w-11 px-3';

  return (
    <section
      aria-label="Turn"
      className="relative col-span-2 flex min-h-14 items-center justify-center gap-3 px-3 wide:col-span-1 wide:col-start-1 wide:row-start-2 wide:items-start wide:short:col-start-3 wide:short:items-end wide:short:pb-3"
    >
      <div className="flex min-w-0 items-center gap-3 wide:surface wide:min-h-16 wide:w-full wide:rounded-xl wide:px-3 wide:py-2.5 wide:short:flex-col wide:short:text-center">
        {showTime && <Countdown seconds={seconds} hex={PLAYER_STYLE[game.current].hex} />}
        <p role="status" className="min-w-0 leading-snug">
          <span key={`${message}${prompt}${hint}`} className="block animate-rise">
            {[message, prompt].filter(Boolean).join(' ')}{' '}
            {hint && <span className="text-muted wide:block wide:text-sm">{hint}</span>}
          </span>
        </p>
      </div>
      {/* Playing is by tapping the board. These serve keyboards and screen readers, and show on focus. */}
      {!watching && (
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
      )}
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
        <Viewers />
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
