'use client';

import { BOARDS } from '@ludo/engine';
import type { BoardSize, Color } from '@ludo/engine';
import type { LiveMatch, OpenRoom, RoomList } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { watchRooms } from '../lib/online.ts';
import { PLAYER_STYLE } from '../lib/players.ts';

function Row({
  title,
  board,
  colors,
  detail,
  children,
}: {
  title: string;
  board: BoardSize;
  /** Seats that are taken. */
  colors: readonly Color[];
  detail: string;
  children: ReactNode;
}) {
  return (
    <li className="field flex items-center gap-3 rounded-xl py-2 pr-2 pl-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{title}</p>
        <p className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden className="flex gap-1">
            {BOARDS[board].colors.map((color) => (
              <span
                key={color}
                className="size-2.5 rounded-full border border-line"
                style={
                  colors.includes(color) ? { background: PLAYER_STYLE[color].hex } : undefined
                }
              />
            ))}
          </span>
          {detail}
        </p>
      </div>
      {children}
    </li>
  );
}

const BUTTON = 'key-quiet min-h-11 shrink-0 px-4 py-2';

/** Rooms strangers can join and matches they can watch, kept up to date while on screen. */
export function PublicRooms({
  canJoin,
  canWatch,
  onJoin,
  onWatch,
}: {
  canJoin: boolean;
  canWatch: boolean;
  onJoin: (room: OpenRoom) => void;
  onWatch: (match: LiveMatch) => void;
}) {
  const [rooms, setRooms] = useState<RoomList | null | undefined>(undefined);
  useEffect(() => watchRooms(setRooms), []);

  return (
    <section aria-labelledby="public-rooms" className="border-t border-line pt-5">
      <h2 id="public-rooms" className="mb-2 font-semibold">
        Open rooms and live matches
      </h2>
      {rooms && rooms.open.length + rooms.live.length > 0 ? (
        <ul tabIndex={0} className="max-h-96 space-y-2 overflow-y-auto">
          {rooms.open.map((room) => (
            <Row
              key={room.code}
              title={room.hostName}
              board={room.board}
              colors={room.taken}
              detail={`${room.teams ? '2 vs 2, ' : ''}${room.taken.length} of ${room.board} seats taken${room.quick ? ', starts by itself' : ''}`}
            >
              <button
                type="button"
                disabled={!canJoin}
                onClick={() => onJoin(room)}
                className={BUTTON}
              >
                Join<span className="sr-only"> {room.hostName}</span>
              </button>
            </Row>
          ))}
          {rooms.live.map((match) => {
            const names = match.players.map((p) => p.name).join(', ');
            const viewers = `${match.viewers} ${match.viewers === 1 ? 'viewer' : 'viewers'}`;
            return (
              <Row
                key={match.code}
                title={names}
                board={match.board}
                colors={match.players.map((p) => p.color)}
                detail={[
                  match.teams ? '2 vs 2, playing now' : 'Playing now',
                  match.viewers > 0 && viewers,
                ]
                  .filter(Boolean)
                  .join(', ')}
              >
                <button
                  type="button"
                  disabled={!canWatch}
                  onClick={() => onWatch(match)}
                  className={BUTTON}
                >
                  Watch<span className="sr-only"> {names}</span>
                </button>
              </Row>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          {rooms === undefined && 'Looking for rooms.'}
          {rooms === null && "Can't reach the game server. Trying again."}
          {rooms && 'None right now. New ones appear here by themselves.'}
        </p>
      )}
    </section>
  );
}
