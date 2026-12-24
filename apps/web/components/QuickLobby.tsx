'use client';

import { BOARDS } from '@ludo/engine';
import { useOnline } from '../lib/online.ts';
import { PLAYER_STYLE } from '../lib/players.ts';
import { Badge } from './Badge.tsx';
import { InviteLink } from './InviteLink.tsx';
import { SeatList } from './SeatList.tsx';
import { useSecondsLeft } from './useSecondsLeft.ts';

/** Waiting for strangers. The server decides when the game starts. */
export function QuickLobby() {
  const room = useOnline((s) => s.room)!;
  const me = useOnline((s) => s.me);
  const connected = useOnline((s) => s.connected);
  const leave = useOnline((s) => s.leave);
  const seconds = useSecondsLeft(useOnline((s) => s.startsAt));

  const { teams } = room.rules;

  let status = 'Waiting for another player to join.';
  if (!connected) status = 'Connection lost. Reconnecting.';
  else if (seconds !== null) {
    status = `Starting in ${seconds} s. `;
    status += teams ? 'Bots take the empty seats.' : 'Others can still join.';
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md animate-rise px-5 py-10 sm:py-16">
      <h1 className="text-4xl font-black tracking-tight">Quick match{teams && ', 2 vs 2'}{room.board === 6 && ', 6 players'}</h1>
      <p role="status" className="mt-3 min-h-6 text-muted">
        {status}
      </p>
      <div className="mt-7">
        <SeatList teams={teams} colors={BOARDS[room.board].colors}>
          {(color) => {
            const seat = room.seats.find((s) => s.color === color);
            const { label } = PLAYER_STYLE[color];
            return (
              <li
                className={`surface flex min-h-14 items-center gap-3 rounded-xl px-3 ${seat ? '' : 'animate-wait'}`}
              >
                <Badge color={color} />
                <span className="sr-only">{label}:</span>
                <span
                  key={seat ? 'taken' : 'open'}
                  className={seat ? 'min-w-0 animate-pop truncate font-semibold' : 'text-muted'}
                >
                  {seat ? seat.name : 'Open seat'}
                </span>
                {color === me && <span className="ml-auto text-sm text-muted">You</span>}
              </li>
            );
          }}
        </SeatList>
      </div>
      {room.seats.length < room.board && (
        <div className="mt-6">
          <InviteLink code={room.code} />
        </div>
      )}
      {room.seats.length < 2 && (
        <p className="mt-6 text-muted">
          Nobody around? Leave, then choose This device to play the computer.
        </p>
      )}
      <button
        type="button"
        onClick={leave}
        className="key-quiet mt-6 w-full py-3.5"
      >
        Leave
      </button>
    </main>
  );
}
