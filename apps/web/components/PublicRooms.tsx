'use client';

import { COLORS } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import type { LiveMatch, OpenRoom, RoomList } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { watchRooms } from '../lib/online.ts';
import { PLAYER_STYLE } from '../lib/players.ts';

function Row({
  title,
  colors,
  detail,
  children,
}: {
  title: string;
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
            {COLORS.map((color) => (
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

const LIST = 'max-h-80 space-y-2 overflow-y-auto';
const BUTTON = 'key-quiet shrink-0 px-4 py-2';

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
    <>
      <section aria-labelledby="open-rooms" className="border-t border-line pt-6">
        <h2 id="open-rooms" className="mb-2 font-semibold">
          Open rooms
        </h2>
        {rooms && rooms.open.length > 0 ? (
          <ul className={LIST}>
            {rooms.open.map((room) => (
              <Row
                key={room.code}
                title={room.hostName}
                colors={room.taken}
                detail={`${room.taken.length} of ${COLORS.length} seats taken${room.quick ? ', starts by itself' : ''}`}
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
          </ul>
        ) : (
          <p className="text-sm text-muted">
            {rooms === undefined && 'Looking for rooms.'}
            {rooms === null && "Can't reach the game server. Trying again."}
            {rooms && 'No open rooms right now. Start a quick match, or create a room below.'}
          </p>
        )}
      </section>

      {rooms && (
        <section aria-labelledby="live-matches" className="border-t border-line pt-6">
          <h2 id="live-matches" className="mb-2 font-semibold">
            Live matches
          </h2>
          {rooms.live.length > 0 ? (
            <ul className={LIST}>
              {rooms.live.map((match) => {
                const names = match.players.map((p) => p.name).join(', ');
                return (
                  <Row
                    key={match.code}
                    title={names}
                    colors={match.players.map((p) => p.color)}
                    detail={
                      match.viewers === 0
                        ? 'Playing now'
                        : `${match.viewers} ${match.viewers === 1 ? 'viewer' : 'viewers'}`
                    }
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
            <p className="text-sm text-muted">No public matches are being played right now.</p>
          )}
        </section>
      )}
    </>
  );
}
