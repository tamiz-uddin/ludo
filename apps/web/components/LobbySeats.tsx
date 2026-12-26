import { BOARDS } from '@ludo/engine';
import type { BoardSize, Color } from '@ludo/engine';
import type { RoomView } from '@ludo/protocol';
import type { ReactNode } from 'react';
import { PLAYER_STYLE, TEAMS } from '../lib/players.ts';
import { starFor } from '../lib/stars.ts';
import { Badge } from './Badge.tsx';
import { BoardPreview } from './BoardPreview.tsx';

/** Where each seat goes around the board, clockwise from the player's own, as in the game. */
const PLACES: Readonly<Record<BoardSize, readonly string[]>> = {
  4: [
    'seated:col-start-1 seated:row-start-2',
    'seated:col-start-1 seated:row-start-1',
    'seated:col-start-3 seated:row-start-1',
    'seated:col-start-3 seated:row-start-2',
  ],
  6: [
    'seated:col-start-2 seated:row-start-4',
    'seated:col-start-1 seated:row-start-3',
    'seated:col-start-1 seated:row-start-2',
    'seated:col-start-2 seated:row-start-1',
    'seated:col-start-3 seated:row-start-2',
    'seated:col-start-3 seated:row-start-3',
  ],
};

/**
 * Everyone in a lobby: a list on small screens, with one for each team, and cards around the board
 * where there is room.
 */
export function LobbySeats({
  room,
  me,
  occupant,
  note,
  action,
}: {
  room: RoomView;
  me: Color;
  /** Shown instead of the name, such as a choice of bots. */
  occupant?: (color: Color) => ReactNode;
  note: (color: Color) => string;
  action?: (color: Color) => ReactNode;
}) {
  const { board, seats } = room;
  const { teams } = room.rules;
  const { colors } = BOARDS[board];
  const taken = seats.map((seat) => seat.color);

  function card(color: Color) {
    const seat = seats.find((s) => s.color === color);
    const { label, hex } = PLAYER_STYLE[color];
    const place = (colors.indexOf(color) - colors.indexOf(me) + colors.length) % colors.length;
    const about = note(color);
    return (
      <li
        key={color}
        className={`surface flex min-h-14 items-center gap-2 rounded-xl px-3 py-2 min-[23rem]:gap-3 split:min-h-12 split:py-1.5 seated:relative seated:flex-wrap seated:gap-y-2 seated:self-center seated:overflow-hidden seated:p-3 seated:pt-4 ${PLACES[board][place]}`}
      >
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 hidden h-1 seated:block"
          style={{ background: hex, opacity: seat ? 1 : 0.35 }}
        />
        <Badge color={color} />
        <span className="sr-only">{label}:</span>
        {occupant?.(color) ?? (
          <span
            key={seat ? 'taken' : 'open'}
            className={seat ? 'min-w-0 animate-pop truncate font-semibold seated:flex-1' : 'text-muted'}
          >
            {seat ? seat.name : 'Open seat'}
          </span>
        )}
        <span
          className={`ml-auto shrink-0 text-sm text-muted seated:ml-0 seated:w-full seated:truncate ${about ? '' : teams ? 'hidden seated:block' : 'hidden'}`}
        >
          {teams && (
            <span aria-hidden className="hidden font-semibold text-brass seated:inline">
              Team {TEAMS.findIndex((team) => team.includes(color)) + 1}
              {about && ', '}
            </span>
          )}
          {about}
        </span>
        {action?.(color)}
      </li>
    );
  }

  const list = 'space-y-2 seated:contents';
  return (
    <div
      className={`seated:grid seated:items-center seated:gap-4 ${board === 6 ? 'seated:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)]' : 'seated:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] seated:grid-rows-2'}`}
    >
      {teams ? (
        <div className="space-y-4 split:space-y-2 seated:contents">
          {TEAMS.map((team, i) => (
            <div key={i} className="seated:contents">
              <p aria-hidden className="mb-1.5 text-sm font-semibold text-brass split:mb-1 seated:hidden">
                Team {i + 1}
              </p>
              <ul aria-label={`Team ${i + 1}`} className={list}>
                {team.map(card)}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <ul className={list}>{colors.map(card)}</ul>
      )}
      <div
        className={`hidden aspect-square w-full seated:col-start-2 seated:block ${board === 6 ? 'seated:row-[2/4]' : 'seated:row-[1/3]'}`}
      >
        <BoardPreview
          size={board}
          near={me}
          taken={taken}
          photos={Object.fromEntries(
            seats.map((seat) => [seat.color, `/board/${starFor(seat.color, seat.photos, 0, room.deal).file}`]),
          )}
        />
      </div>
    </div>
  );
}
