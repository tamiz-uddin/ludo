'use client';

import { LEVELS } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import { COLORS } from '@ludo/engine';
import { useState } from 'react';
import { useOnline } from '../lib/online.ts';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import { Badge } from './Badge.tsx';

function CopyLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/?room=${code}`;
  // Browsers only offer the clipboard on secure pages, so fall back to showing the link.
  if (!navigator.clipboard) return <p className="text-sm break-all select-all">{link}</p>;
  return (
    <button
      type="button"
      className="key-quiet px-4 py-2"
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
    <main className="mx-auto min-h-dvh max-w-md animate-rise px-5 py-10 sm:py-16">
      <h1 className="text-muted">Room code</h1>
      <p className="font-mono text-6xl font-black tracking-widest text-brass">{room.code}</p>
      <div className="mt-4">
        <CopyLink code={room.code} />
      </div>

      <h2 className="mt-9 mb-3 font-semibold">Players</h2>
      <ul className="space-y-2">
        {COLORS.map((color) => {
          const seat = room.seats.find((s) => s.color === color);
          const { label } = PLAYER_STYLE[color];
          const isBot = seat !== undefined && seat.bot !== null;
          return (
            <li
              key={color}
              className="surface flex min-h-14 items-center gap-3 rounded-xl px-3 py-2"
            >
              <Badge color={color} />
              <span className="sr-only">{label}:</span>
              {isHost && (!seat || isBot) ? (
                <select
                  aria-label={`${label} seat`}
                  value={seat?.bot ?? 'open'}
                  onChange={(e) =>
                    setBot(color, e.target.value === 'open' ? null : (e.target.value as Level))
                  }
                  className="field px-3 py-2"
                >
                  <option value="open">Open seat</option>
                  {LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {LEVEL_LABEL[level]} bot
                    </option>
                  ))}
                </select>
              ) : (
                <span
                  key={seat ? 'taken' : 'open'}
                  className={seat ? 'min-w-0 animate-pop truncate font-semibold' : 'text-muted'}
                >
                  {seat ? seat.name : 'Open seat'}
                </span>
              )}
              <span className="ml-auto shrink-0 text-sm text-muted">
                {[
                  color === me && 'You',
                  seat?.bot && (isHost ? seat.name : `${LEVEL_LABEL[seat.bot]} bot`),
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
              : !isHost && `Waiting for ${host ? host.name : 'the host'} to start.`)}
      </p>
      <div className="mt-3 flex gap-3">
        {isHost && (
          <button
            type="button"
            disabled={room.seats.length < 2 || !connected}
            onClick={start}
            className="key flex-1 py-3.5 text-lg"
          >
            Start game
          </button>
        )}
        <button
          type="button"
          onClick={leave}
          className="key-quiet px-5 py-3.5"
        >
          Leave room
        </button>
      </div>
    </main>
  );
}
