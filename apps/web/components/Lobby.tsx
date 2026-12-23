'use client';

import { LEVELS } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import { COLORS } from '@ludo/engine';
import { useState } from 'react';
import { seatName, useOnline } from '../lib/online.ts';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';

function CopyLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/?room=${code}`;
  // Browsers only offer the clipboard on secure pages, so fall back to showing the link.
  if (!navigator.clipboard) return <p className="text-sm break-all select-all">{link}</p>;
  return (
    <button
      type="button"
      className="rounded-lg border border-line px-4 py-2 font-semibold"
      onClick={() => {
        navigator.clipboard.writeText(link).then(
          () => setCopied(true),
          () => setCopied(false),
        );
      }}
    >
      {copied ? 'Link copied' : 'Copy invite link'}
    </button>
  );
}

export function Lobby() {
  const room = useOnline((s) => s.room)!;
  const me = useOnline((s) => s.me);
  const connected = useOnline((s) => s.connected);
  const notice = useOnline((s) => s.notice);
  const { setBot, start, leave } = useOnline.getState();
  const isHost = room.host === me;
  const host = room.seats.find((s) => s.color === room.host);

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 py-10 sm:py-16">
      <h1 className="text-muted">Room code</h1>
      <p className="font-mono text-6xl font-black tracking-widest">{room.code}</p>
      <div className="mt-4">
        <CopyLink code={room.code} />
      </div>

      <h2 className="mt-9 mb-3 font-semibold">Players</h2>
      <ul className="space-y-2">
        {COLORS.map((color) => {
          const seat = room.seats.find((s) => s.color === color);
          const { label, hex, symbol } = PLAYER_STYLE[color];
          const isBot = seat !== undefined && seat.bot !== null;
          return (
            <li
              key={color}
              className="flex min-h-14 items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2"
            >
              <span aria-hidden style={{ color: hex }}>
                {symbol}
              </span>
              <span className="sr-only">{label}:</span>
              {isHost && (!seat || isBot) ? (
                <select
                  aria-label={`${label} seat`}
                  value={seat?.bot ?? 'open'}
                  onChange={(e) =>
                    setBot(color, e.target.value === 'open' ? null : (e.target.value as Level))
                  }
                  className="rounded-md bg-table px-2 py-2"
                >
                  <option value="open">Open seat</option>
                  {LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {LEVEL_LABEL[level]} bot
                    </option>
                  ))}
                </select>
              ) : (
                <span className={seat ? 'min-w-0 truncate font-semibold' : 'text-muted'}>
                  {seat ? seatName(seat) : 'Open seat'}
                </span>
              )}
              <span className="ml-auto shrink-0 text-sm text-muted">
                {[
                  color === me && 'You',
                  seat && color === room.host && 'Host',
                  seat && !seat.connected && 'Offline',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </li>
          );
        })}
      </ul>

      <p role="status" className="mt-6 min-h-6 text-muted">
        {!connected
          ? 'Connection lost. Reconnecting.'
          : notice ||
            (room.seats.length < 2
              ? 'You need at least two players.'
              : !isHost && `Waiting for ${host ? seatName(host) : 'the host'} to start.`)}
      </p>
      <div className="mt-3 flex gap-3">
        {isHost && (
          <button
            type="button"
            disabled={room.seats.length < 2 || !connected}
            onClick={start}
            className="flex-1 rounded-lg bg-cream py-3.5 text-lg font-bold text-panel disabled:opacity-40"
          >
            Start game
          </button>
        )}
        <button
          type="button"
          onClick={leave}
          className="rounded-lg border border-line px-5 py-3.5 font-bold"
        >
          Leave room
        </button>
      </div>
    </main>
  );
}
