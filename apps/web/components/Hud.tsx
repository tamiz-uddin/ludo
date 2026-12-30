'use client';

import { YARD, boardOf, canGoHome, legalMoves, moverOf, partnerOf } from '@ludo/engine';
import type { Board, Color } from '@ludo/engine';
import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { isBlocked } from '../lib/chat.ts';
import { useOnline } from '../lib/online.ts';
import { LEVEL_LABEL, PLAYER_STYLE, TEAMS } from '../lib/players.ts';
import { starFor } from '../lib/stars.ts';
import { selectLow, useSettings } from '../lib/settings.ts';
import { botFor, selectCanAct, useGame } from '../lib/store.ts';
import { TROPHY } from '../lib/trophy.ts';
import { Badge } from './Badge.tsx';
import { ChatBubble, ChatButton } from './Chat.tsx';
import { Menu } from './Menu.tsx';
import { Statistics } from './Statistics.tsx';
import { useAutoPlay } from './useAutoPlay.ts';
import { useSecondsLeft } from './useSecondsLeft.ts';

/** The player looking at this screen, or null if several share it or they are only watching. */
function selectViewer({ remote, seats }: ReturnType<typeof useGame.getState>): Color | null {
  if (remote) return remote.me;
  const people = (Object.keys(seats) as Color[]).filter((color) => seats[color] === 'person');
  return people.length === 1 ? people[0]! : null;
}

/** What to say about a player's side in a team game. */
function sideNote(color: Color, viewer: Color | null): string | false {
  if (viewer === null) return `Team ${TEAMS.findIndex((team) => team.includes(color)) + 1}`;
  return color === partnerOf(viewer) && 'Partner';
}

/** More than four players only just fit, so small screens leave out the second line. */
function PlayerChip({ color, crowded }: { color: Color; crowded: boolean }) {
  const game = useGame((s) => s.game)!;
  const name = useGame((s) => s.names[color]);
  const seat = useGame((s) => s.seats[color] ?? 'person');
  const { hex } = PLAYER_STYLE[color];
  const active = game.phase !== 'over' && game.current === color;
  const online = useOnline((s) => s.room?.seats.find((p) => p.color === color));
  const resting = useGame((s) => s.away.includes(color));
  const you = useOnline((s) => s.me === color);
  const photoPrefs = useGame((s) => s.photoPrefs);
  const deal = useGame((s) => s.deal);
  const { file, region } = starFor(color, photoPrefs[color], game.captures[color], deal);
  const viewer = useGame(selectViewer);
  const home = game.tokens[color].filter((p) => p === boardOf(game).home).length;
  const needed = game.rules.oneHomeWins ? 1 : game.rules.tokensToFinish;
  const side = game.rules.teams && sideNote(color, viewer);
  const absence =
    (online && !online.connected && 'Offline') ||
    ((resting || (online?.connected && online.away)) && 'Away');
  const notes = [
    // There is only room for one of these on a phone.
    side || (seat !== 'person' && LEVEL_LABEL[seat]),
    you && 'You',
    absence,
    !canGoHome(game, color) && 'Needs a capture',
  ].filter((note) => typeof note === 'string');
  return (
    <li
      aria-current={active || undefined}
      className={`surface relative flex min-w-0 items-center rounded-xl md:gap-3 md:pr-3 ${crowded ? 'gap-2 p-1 md:p-2 snug:gap-2 snug:p-1' : 'gap-2.5 p-1.5 sm:p-2 md:max-w-60 md:flex-1 wide:max-w-none'}`}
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
          // Offline, a photo may not have been saved yet.
          onError={(event) => (event.currentTarget.style.visibility = 'hidden')}
          className={`animate-pop rounded-lg object-cover md:size-12 ${crowded ? 'size-9 snug:size-8' : 'size-9 min-[23rem]:size-10 short:size-10'}`}
          style={{ boxShadow: `0 0 0 2px ${hex}` }}
        />
        <Badge color={color} className="absolute -right-1.5 -bottom-1.5 size-5 rounded-md" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className={`flex items-baseline gap-1.5 font-semibold ${crowded ? 'max-md:text-sm snug:text-sm' : ''}`}>
          <span className="truncate">
            {name}
            {you && <span className="sr-only"> (you)</span>}
          </span>
          {crowded && absence && (
            <span aria-hidden className="shrink-0 text-xs font-normal text-muted md:hidden snug:inline">
              {absence}
            </span>
          )}
        </span>
        <span
          className={`text-xs text-muted ${crowded ? 'sr-only md:not-sr-only md:block md:truncate snug:sr-only' : 'block truncate md:whitespace-normal snug:truncate'}`}
        >
          {notes.join(', ')}
          {/* Upright phones have room for one or the other. */}
          <span className={notes.length > 0 ? 'max-md:portrait:sr-only' : ''}>
            {notes.length > 0 && ', '}
            {region}
          </span>
          <span className="sr-only">, </span>
          <span className="sr-only">{home}/{needed} home</span>
        </span>
        <span aria-hidden className="mt-1.5 flex gap-1 short:mt-1">
          {Array.from({ length: needed }, (_, i) => (
            <span
              key={i}
              className={`h-1.5 max-w-6 flex-1 rounded-full transition-colors duration-500 ${i < home ? '' : 'bg-white/15'}`}
              style={i < home ? { background: hex, boxShadow: `0 0 6px ${hex}` } : undefined}
            />
          ))}
        </span>
      </span>
      {!isBlocked(name) && <ChatBubble color={color} />}
    </li>
  );
}

function Trophy() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-full">
      <defs>
        <linearGradient id="trophy" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3cf" />
          <stop offset="0.5" stopColor="#f0cb7c" />
          <stop offset="1" stopColor="#c08a35" />
        </linearGradient>
      </defs>
      <path
        d={TROPHY.handles}
        fill="none"
        stroke="url(#trophy)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d={TROPHY.cup} fill="url(#trophy)" />
    </svg>
  );
}


/**
 * Keeps Tab inside a dialog that covers the board. Escape never dismisses
 * these dialogs (the game is over, or paused for everyone); it moves focus
 * to the safest action instead, when there is one.
 */
function useDialogTrap<T extends HTMLElement>(escapeFocusSelector?: string) {
  const box = useRef<T>(null);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const root = box.current;
      if (!root) return;
      if (event.key === 'Escape' && escapeFocusSelector) {
        root.querySelector<HTMLElement>(escapeFocusSelector)?.focus();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [
        ...root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!root.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [escapeFocusSelector]);
  return box;
}

function Results() {
  const { ranking, captures, rules } = useGame((s) => s.game)!;
  const photoPrefs = useGame((s) => s.photoPrefs);
  const deal = useGame((s) => s.deal);
  const photo = (color: Color) =>
    `/board/${starFor(color, photoPrefs[color], captures[color], deal).file}`;
  /** How many players share each place. */
  const share = rules.teams ? 2 : 1;
  const winners = ranking.slice(0, share);
  const names = useGame((s) => s.names);
  const local = useGame.getState();
  const online = useOnline.getState();
  const isOnline = useGame((s) => s.remote !== null);
  const isHost = useOnline((s) => s.room?.host === s.me);
  const isPublic = useOnline((s) => s.room?.isPublic ?? false);
  const watching = useOnline((s) => s.watching);
  const mySeat = useOnline((s) => s.room?.seats.find((p) => p.color === s.me));
  const board = useOnline((s) => s.room?.board ?? 4);
  const busy = useOnline((s) => s.busy);
  const primary = 'key min-h-11 flex-1 py-3';
  const secondary = 'key-quiet min-h-11 flex-1 py-3';
  // Escape focuses the main next step; it cannot close the results.
  const box = useDialogTrap<HTMLElement>('[data-results-primary]');
  return (
    <section
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-title"
      className="fixed inset-0 z-30 grid animate-fade place-items-center overflow-y-auto bg-[#081a19]/70 p-5 [animation-delay:700ms]"
    >
      <div className="surface w-full max-w-sm animate-pop rounded-3xl p-6 [animation-delay:900ms] short:flex short:max-w-2xl short:items-center short:gap-6 short:p-4">
        <div className="text-center short:w-52 short:shrink-0">
          <div className={`relative mx-auto ${rules.teams ? 'h-32 w-60 short:h-24 short:w-44' : 'size-36 short:size-28'}`}>
            <span
              aria-hidden
              className="absolute -inset-8 rounded-full bg-[radial-gradient(closest-side,rgb(224_180_95/0.5),transparent)]"
            />
            {winners.map((color, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={color}
                src={photo(color)}
                alt=""
                width={144}
                height={144}
                draggable={false}
                onError={(event) => (event.currentTarget.style.visibility = 'hidden')}
                className={`absolute inset-y-0 aspect-square bg-brass/30 h-full w-auto rounded-full object-cover shadow-[0_0_0_4px_#e0b45f,0_0_0_7px_#0b2523,0_14px_30px_-8px_rgb(0_0_0/0.8)] ${i === 0 ? 'left-0' : 'right-0'}`}
              />
            ))}
            <span className="absolute -right-3 -bottom-2 size-15 animate-deal drop-shadow-lg [animation-delay:1150ms] short:size-12">
              <Trophy />
            </span>
          </div>
          <h2
            id="results-title"
            className="mt-5 text-3xl font-black [overflow-wrap:anywhere] short:mt-3 short:text-2xl"
          >
            {winners.map((color) => names[color]).join(' and ')} {rules.teams ? 'win' : 'wins'}
          </h2>
        </div>
        <div className="min-w-0 flex-1">
          <ol className="mt-5 space-y-2 short:mt-0">
            {ranking.map((color, i) => (
              <li
                key={color}
                className={`flex animate-rise items-center gap-3 rounded-xl px-3 py-2 short:py-1.5 ${i < share ? 'bg-brass/15 font-bold' : 'bg-white/5'}`}
                style={{ animationDelay: `${1050 + i * 110}ms` }}
              >
                <span className={`w-4 ${i < share ? 'text-brass' : 'text-muted'}`}>
                  {Math.floor(i / share) + 1}
                </span>
                <Badge color={color} />
                <span className="min-w-0 flex-1 truncate">{names[color]}</span>
                <span className="shrink-0 text-sm font-normal text-muted tabular-nums">
                  {captures[color]} {captures[color] === 1 ? 'capture' : 'captures'}
                </span>
              </li>
            ))}
          </ol>
          <Statistics className="mt-2 min-h-11 w-full py-2 text-sm text-muted underline underline-offset-4 hover:text-cream">
            Match statistics
          </Statistics>
          <ChatButton className="key-quiet mt-1 min-h-11 w-full py-2.5" />
          {isOnline && !isPublic && !isHost && (
            <p className="mt-2 text-muted">Waiting for the host to play again.</p>
          )}
          <div className="mt-3 flex gap-3 short:mt-1">
            {isOnline && isPublic && !watching && (
              <button
                type="button"
                autoFocus
                data-results-primary
                disabled={busy}
                onClick={() => mySeat && void online.quick(mySeat.name, mySeat.photos, { board, teams: rules.teams })}
                className={primary}
              >
                New match
              </button>
            )}
            {isOnline && (isPublic || !isHost) ? (
              <button type="button" data-results-primary onClick={online.leave} className={secondary}>
                {watching ? 'Stop watching' : 'Leave room'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  autoFocus
                  data-results-primary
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
      </div>
    </section>
  );
}

/** Covers the board while the room's creator has stopped the game. */
function Paused() {
  const until = useOnline((s) => s.pausedUntil);
  const connected = useOnline((s) => s.connected);
  const isHost = useOnline((s) => s.room?.host === s.me);
  const host = useOnline((s) => s.room?.seats.find((p) => p.color === s.room?.host)?.name);
  const seconds = useSecondsLeft(until);
  // Escape focuses Resume for the host; guests cannot dismiss a pause.
  const box = useDialogTrap<HTMLDivElement>('[data-paused-resume]');
  if (seconds === null) return null;
  const left = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div className="absolute inset-0 z-10 grid animate-fade place-items-center bg-[radial-gradient(closest-side,rgb(8_26_25/0.8)_55%,transparent)] p-4">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label="Game paused"
        className="surface w-full max-w-72 animate-pop rounded-2xl p-5 text-center short:p-3"
      >
        <div role="status">
          <h2 className="text-2xl font-black">Game paused</h2>
          <p className="mt-1 text-muted">
            {isHost ? 'Everyone is waiting for you.' : `Waiting for ${host ?? 'the host'} to resume.`}
          </p>
        </div>
        <p className="mt-1 text-sm text-muted tabular-nums">It carries on by itself in {left}.</p>
        {isHost && (
          <button
            type="button"
            autoFocus
            data-paused-resume
            disabled={!connected}
            onClick={() => useOnline.getState().setPaused(false)}
            className="key mt-4 min-h-11 w-full py-3 short:mt-2 short:py-2"
          >
            Resume
          </button>
        )}
      </div>
    </div>
  );
}

function whereIs(progress: number, board: Board): string {
  if (progress === YARD) return 'in the yard';
  if (progress > board.lastRing) return 'in the home column';
  return `on step ${progress + 1}`;
}

/** Says when a player here is not in control, because of a bot or a lost connection. */
function ControlBanner() {
  const online = useGame((s) => s.remote !== null);
  const connected = useOnline((s) => s.connected);
  const away = useOnline((s) => s.room?.seats.find((p) => p.color === s.me)?.away ?? false);
  const over = useGame((s) => s.game?.phase === 'over');
  const resting = useGame((s) => s.away);
  const names = useGame((s) => s.names);
  const alone = useGame((s) => selectViewer(s) !== null);
  if (over || (online ? connected && !away : resting.length === 0)) return null;
  const forWhom = online || alone ? 'you' : resting.map((color) => names[color]).join(' and ');
  const canReturn = !online || connected;
  function back() {
    if (online) useOnline.getState().back();
    else for (const color of resting) useGame.getState().setAway(color, false);
  }
  return (
    <div
      role="alert"
      className="absolute inset-x-3 top-1 z-10 mx-auto flex w-fit animate-unfold items-center gap-4 rounded-xl bg-cream px-4 py-2 font-semibold text-panel shadow-xl"
    >
      {canReturn ? `A bot is playing for ${forWhom}.` : 'Connection lost. Reconnecting.'}
      {canReturn && (
        <button type="button" onClick={back} className="min-h-11 rounded-md bg-panel px-3 py-1.5 text-cream">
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

const TURN =
  'surface flex min-w-0 items-center gap-3 rounded-xl px-3 py-1.5 wide:min-h-16 wide:w-full wide:py-2.5 wide:max-lg:gap-2 wide:max-lg:px-2 wide:max-lg:text-sm wide:short:flex-col wide:short:gap-1.5 wide:short:px-1 wide:short:text-center';

function Controls() {
  const game = useGame((s) => s.game)!;
  const canAct = useGame(selectCanAct);
  const bot = useGame((s) => s.game && botFor(s, s.game.current));
  const names = useGame((s) => s.names);
  const message = useGame((s) => s.message);
  const roll = useGame((s) => s.roll);
  const move = useGame((s) => s.move);

  // A pair moves as one, so it needs only one button.
  const moves = useMemo(
    () => (canAct ? legalMoves(game).filter((m) => m.pairedWith === null || m.token < m.pairedWith) : []),
    [game, canAct],
  );
  const canRoll = canAct && game.phase === 'roll';
  const botTurn = game.phase !== 'over' && bot !== null;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      // Typing, choosing, pressing a focused control, or using a dialog must
      // never roll or move: R, 1-4 and Space belong to that control then.
      const target = event.target as Element | null;
      if (
        target?.closest?.(
          'input, select, textarea, button, a, [contenteditable="true"], dialog, [role="dialog"]',
        ) ||
        document.querySelector('dialog[open]')
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'r') roll();
      if (event.key === ' ') {
        event.preventDefault(); // It would scroll the page.
        roll();
      }
      if (/^[1-4]$/.test(event.key)) move(Number(event.key) - 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [roll, move]);

  const online = useGame((s) => s.remote !== null);
  const watching = useOnline((s) => s.watching);
  const paused = useOnline((s) => s.pausedUntil !== null);
  const onlineEndsAt = useOnline((s) => s.turnEndsAt);
  const autoPlayAt = useAutoPlay();
  const seconds = useSecondsLeft(online ? onlineEndsAt : autoPlayAt);
  const showTime = seconds !== null && game.phase !== 'over';
  let prompt = '';
  let hint = '';
  if (canRoll) {
    const mover = moverOf(game);
    const forWhom = mover === game.current ? '' : ` for ${names[mover]}`;
    prompt = `${names[game.current]} to roll${forWhom}.`;
    hint = 'Tap the dice.';
  } else if (moves.length > 1) hint = 'Tap a token to move it.';
  else if ((botTurn || online) && !paused && game.phase !== 'over' && message === '') {
    prompt = `${names[game.current]} is playing.`;
  }
  // Between turns there is nothing to say, so the empty panel goes too.
  const quiet = !showTime && !message && !prompt && !hint;
  const button = 'key min-h-11 min-w-11 px-3';

  return (
    <section
      aria-label="Turn"
      // The board can be zoomed in behind this, so touches pass through to it.
      className="pointer-events-none relative z-10 col-[1/3] row-start-4 flex min-h-14 items-center justify-center gap-3 px-3 wide:col-[1/2] wide:row-start-2 wide:items-start wide:short:col-[3/4] wide:short:items-end wide:short:min-h-0 wide:short:px-1.5 wide:short:pb-3"
    >
      <div
        // The results take over once the game ends.
        className={game.phase === 'over' ? 'sr-only' : `${TURN} ${quiet ? (paused ? 'opacity-0' : 'not-wide:opacity-0') : ''}`}
      >
        {showTime && <Countdown seconds={seconds} hex={PLAYER_STYLE[game.current].hex} />}
        {game.rules.livelyDice && game.phase !== 'over' && (
          <span className="shrink-0 rounded-full bg-brass/20 px-2 py-1 text-xs font-semibold text-brass">
            Lively dice
          </span>
        )}
        <p role="status" className="min-w-0 leading-snug">
          <span key={`${message}${prompt}${hint}`} className="block animate-rise">
            {[message, prompt].filter(Boolean).join(' ')}{' '}
            {hint && <span className="text-muted wide:block wide:text-sm">{hint}</span>}
          </span>
        </p>
      </div>
      {/* Playing is by tapping the board. These serve keyboards and screen readers, and show on focus. */}
      {!watching && (
        <div className="pointer-events-auto sr-only focus-within:not-sr-only focus-within:absolute focus-within:bottom-full focus-within:z-10 wide:focus-within:top-full wide:focus-within:bottom-auto wide:short:focus-within:top-auto wide:short:focus-within:bottom-full focus-within:flex focus-within:gap-2">
          {moves.length > 0 ? (
            moves.map((m) => (
              <button
                key={m.token}
                type="button"
                onClick={() => move(m.token)}
                aria-label={`Move ${m.pairedWith === null ? `token ${m.token + 1}` : `tokens ${m.token + 1} and ${m.pairedWith + 1} together`}, ${whereIs(m.from, boardOf(game))}${m.captures.length > 0 ? ', captures' : ''}`}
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

const HEADER_BUTTON =
  'surface mt-2 grid min-h-11 min-w-11 place-items-center rounded-xl text-sm font-semibold transition-transform active:scale-95 sm:w-full sm:px-4';

/** Everything around the board. The scene is passed in as children. */
export function Hud({ children }: { children: ReactNode }) {
  const game = useGame((s) => s.game)!;
  const low = useSettings(selectLow);
  const crowded = game.players.length > 4;
  return (
    <>
      <header className="col-start-1 row-start-1 min-w-0 p-3 pr-0 wide:pr-3">
        <ul
          className={`grid grid-cols-2 wide:grid wide:grid-cols-1 ${crowded ? 'gap-1.5 md:grid-cols-3 md:gap-2 snug:gap-1' : 'gap-2 md:flex'}`}
        >
          {game.players.map((color) => (
            <PlayerChip key={color} color={color} crowded={crowded} />
          ))}
        </ul>
      </header>
      <div className="col-start-2 row-start-1 p-3 wide:col-start-3 wide:justify-self-end">
        <Menu />
        <Statistics className={HEADER_BUTTON} />
        <ChatButton className={HEADER_BUTTON} />
        <Viewers />
      </div>
      <Controls />
      {/*
        On an upright phone the board has all the space below the players, so it can be zoomed in
        without being cut off. The padding is the height of the turn panel, and keeps the board
        centred above it.
      */}
      <div className="relative col-[1/3] row-[2/6] min-h-0 min-w-0 pb-14 wide:col-[2/3] wide:row-[1/3] wide:pb-0">
        {/*
          Fade the edges, so the board's shadow and falling pieces do not end at a hard line. It costs
          an extra pass over every frame, so slow devices go without.
        */}
        <div
          className={`h-full ${low ? '' : 'mask-y-from-96% wide:mask-x-from-97% wide:mask-y-from-100%'}`}
        >
          {children}
        </div>
        <Paused />
        <ControlBanner />
        {game.phase === 'over' && <Results />}
      </div>
    </>
  );
}
