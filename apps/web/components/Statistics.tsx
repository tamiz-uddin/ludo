'use client';

import type { Chances } from '@ludo/ai';
import { boardOf, dieChances } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { estimate } from '../lib/bots.ts';
import { PLAYER_STYLE, TEAMS } from '../lib/players.ts';
import { useGame } from '../lib/store.ts';
import { Badge } from './Badge.tsx';
import { Modal } from './Modal.tsx';

const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

/** A whole percentage, but never a certain 0 or 100 while the game is still on. */
function percent(chance: number): string {
  if (chance < 0.01) return '<1%';
  if (chance > 0.99) return '>99%';
  return `${Math.round(chance * 100)}%`;
}

/**
 * Everyone's chances now. Keeps the last answer until the next is ready, so
 * nothing flickers, and says when the figures on screen are stale.
 */
function useChances(game: GameState): { chances: Chances | null; stale: boolean; ready: boolean } {
  const [result, setResult] = useState<{ forGame: GameState; chances: Chances | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void estimate(game).then((next) => {
      if (!cancelled) setResult({ forGame: game, chances: next });
    });
    return () => {
      cancelled = true;
    };
  }, [game]);
  return { chances: result?.chances ?? null, stale: result !== null && result.forGame !== game, ready: result !== null };
}

/** How far a player's tokens have come, from 0 to 1. */
function progressOf(game: GameState, color: Color): number {
  const tokens = game.tokens[color];
  // From the yard, at -1, to home.
  const steps = boardOf(game).home + 1;
  if (game.rules.oneHomeWins) return (Math.max(...tokens) + 1) / steps;
  return tokens.reduce((sum, progress) => sum + progress + 1, 0) / (tokens.length * steps);
}

/** The place a player finished in, or null while they are still playing. */
function placeOf({ rules, ranking, phase }: GameState, color: Color): string | null {
  const at = ranking.indexOf(color);
  if (rules.teams) return phase === 'over' ? (at < 2 ? 'Won' : 'Lost') : null;
  if (at < 0) return phase === 'over' ? 'Lost' : null;
  return PLACES[at]!;
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

function Player({ game, color, chance }: { game: GameState; color: Color; chance?: number }) {
  const name = useGame((s) => s.names[color]);
  const { hex } = PLAYER_STYLE[color];
  const place = placeOf(game, color);
  const team = TEAMS.findIndex((pair) => pair.includes(color)) + 1;
  const rolls = game.rolls[color];
  const sixes = game.sixes[color];
  const active = game.phase !== 'over' && game.current === color;
  return (
    <li
      aria-current={active || undefined}
      className="field rounded-xl p-3"
      style={active ? { boxShadow: `inset 0 0 0 2px ${hex}` } : undefined}
    >
      <div className="flex items-center gap-2.5">
        <Badge color={color} className="size-7 rounded-md" />
        <p className="min-w-0 flex-1 truncate font-semibold">
          {name}
          {game.rules.teams && <span className="ml-2 text-sm font-normal text-muted">Team {team}</span>}
        </p>
        <p className="text-xl font-black tabular-nums">
          {place ?? (chance === undefined ? '' : percent(chance))}
        </p>
      </div>
      {place === null && chance !== undefined && (
        <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-white/12">
          <div
            className="h-full origin-left rounded-r-sm transition-transform duration-500 ease-glide"
            style={{ background: hex, transform: `scaleX(${chance})` }}
          />
        </div>
      )}
      <dl className="mt-2.5 grid grid-cols-5 gap-2">
        <Figure label="Progress">{Math.round(progressOf(game, color) * 100)}%</Figure>
        <Figure label="Rolls">{rolls}</Figure>
        <Figure label="Sixes">
          {sixes}
          {rolls > 0 && (
            <span className="ml-1 text-xs font-normal text-muted">
              {Math.round((sixes / rolls) * 100)}%
            </span>
          )}
        </Figure>
        <Figure label="Captures">{game.captures[color]}</Figure>
        <Figure label="Lost">{game.lost[color]}</Figure>
      </dl>
    </li>
  );
}

function Panel() {
  const game = useGame((s) => s.game)!;
  const { chances, stale, ready } = useChances(game);
  const over = game.phase === 'over';
  const someoneWon = !game.rules.teams && game.ranking.length > 0;
  return (
    <>
      <p className="mb-3 text-sm text-muted">
        {over
          ? 'The final result.'
          : chances &&
            `The large figure is ${
              someoneWon ? 'the chance to finish next' : 'the chance to win'
            }, estimated by the Expert bot.${game.rules.teams ? ' Partners win together.' : ''}`}{' '}
        Lost counts tokens sent back to the yard.
      </p>
      {!over && chances === null && (
        <p role="status" className="mb-3 text-sm text-muted">
          {ready ? 'There is no estimate of the chances for this game.' : 'Estimating chances…'}
        </p>
      )}
      {!over && stale && chances !== null && (
        <p role="status" className="mb-3 text-sm text-brass">
          Updating chances for the latest move…
        </p>
      )}
      {!over && game.rules.livelyDice && game.phase === 'roll' && (
        <p className="mb-3 text-sm text-muted">
          Lively dice: {useGame.getState().names[game.current]}&rsquo;s chance of rolling a six
          right now is{' '}
          <span className="font-semibold text-cream">
            {Math.round((dieChances(game)[5] ?? 1 / 6) * 100)}%
          </span>{' '}
          (even dice would be 17%).
        </p>
      )}
      <ul className="space-y-2">
        {(over ? game.ranking.concat(game.players.filter((c) => !game.ranking.includes(c))) : game.players).map(
          (color) => (
            <Player
              key={color}
              game={game}
              color={color}
              {...(chances?.[color] === undefined ? {} : { chance: chances[color] })}
            />
          ),
        )}
      </ul>
    </>
  );
}

/** A button that shows how the match is going. Without children it is an icon, or a word if there is room. */
export function Statistics({ className, children }: { className: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children ?? (
          <>
            <span className="sr-only sm:not-sr-only">Stats</span>
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 stroke-current stroke-2 sm:hidden" strokeLinecap="round">
              <path d="M4 16v-5M10 16V4M16 16V8" />
            </svg>
          </>
        )}
      </button>
      {open && (
        <Modal title="Match statistics" onClose={() => setOpen(false)}>
          <Panel />
        </Modal>
      )}
    </>
  );
}
