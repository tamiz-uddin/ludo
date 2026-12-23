'use client';

import { COLORS } from '@ludo/engine';
import { seatName, useOnline } from '../lib/online.ts';
import { PLAYER_STYLE } from '../lib/players.ts';
import { useSecondsLeft } from './useSecondsLeft.ts';

/** Waiting for strangers. The server decides when the game starts. */
export function QuickLobby() {
  const room = useOnline((s) => s.room)!;
  const me = useOnline((s) => s.me);
  const connected = useOnline((s) => s.connected);
  const leave = useOnline((s) => s.leave);
  const seconds = useSecondsLeft(useOnline((s) => s.startsAt));

  let status = 'Waiting for another player to join.';
  if (!connected) status = 'Connection lost. Reconnecting.';
  else if (seconds !== null) status = `Starting in ${seconds} s. Others can still join.`;

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 py-10 sm:py-16">
      <h1 className="text-4xl font-black tracking-tight">Quick match</h1>
      <p role="status" className="mt-3 min-h-6 text-muted">
        {status}
      </p>
      <ul className="mt-7 space-y-2">
        {COLORS.map((color) => {
          const seat = room.seats.find((s) => s.color === color);
          const { hex, symbol, label } = PLAYER_STYLE[color];
          return (
            <li
              key={color}
              className="flex min-h-14 items-center gap-3 rounded-lg border border-line bg-panel px-3"
            >
              <span aria-hidden style={{ color: hex }}>
                {symbol}
              </span>
              <span className="sr-only">{label}:</span>
              <span className={seat ? 'min-w-0 truncate font-semibold' : 'text-muted'}>
                {seat ? seatName(seat) : 'Open seat'}
              </span>
              {color === me && <span className="ml-auto text-sm text-muted">You</span>}
            </li>
          );
        })}
      </ul>
      {room.seats.length < 2 && (
        <p className="mt-6 text-muted">
          Nobody around? Leave, then choose This device to play the computer.
        </p>
      )}
      <button
        type="button"
        onClick={leave}
        className="mt-6 w-full rounded-lg border border-line py-3.5 font-bold"
      >
        Leave
      </button>
    </main>
  );
}
