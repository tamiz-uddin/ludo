'use client';

import { LEVELS } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import { BOARDS } from '@ludo/engine';
import { useOnline } from '../lib/online.ts';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import { Badge } from './Badge.tsx';
import { InviteLink } from './InviteLink.tsx';
import { SeatList } from './SeatList.tsx';

export function Lobby() {
  const room = useOnline((s) => s.room)!;
  const me = useOnline((s) => s.me);
  const connected = useOnline((s) => s.connected);
  const notice = useOnline((s) => s.notice);
  const { setBot, setListed, start, takeSeat, leave } = useOnline.getState();
  const { teams, tokensToFinish } = room.rules;
  const forSix = room.board === 6;
  const isHost = room.host === me;
  const host = room.seats.find((s) => s.color === room.host);

  return (
    <main className="mx-auto min-h-dvh max-w-md animate-rise px-5 py-10 sm:py-16">
      <h1 className="text-muted">Room code</h1>
      <p className="font-mono text-6xl font-black tracking-widest text-brass">{room.code}</p>
      <div className="mt-4">
        <InviteLink code={room.code} />
      </div>

      {isHost ? (
        <label className="mt-6 flex cursor-pointer items-center justify-between gap-3">
          Show in open rooms, so anyone can join or watch
          <input
            type="checkbox"
            className="switch"
            checked={room.listed}
            disabled={!connected}
            onChange={(e) => setListed(e.target.checked)}
          />
        </label>
      ) : (
        room.listed && <p className="mt-6 text-muted">Anyone can join or watch this room.</p>
      )}

      <h2 className="mt-9 mb-3 font-semibold">Players</h2>
      <SeatList teams={teams} colors={BOARDS[room.board].colors}>
        {(color) => {
          const seat = room.seats.find((s) => s.color === color);
          const { label } = PLAYER_STYLE[color];
          const isBot = seat !== undefined && seat.bot !== null;
          return (
            <li className="surface flex min-h-14 items-center gap-3 rounded-xl px-3 py-2">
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
              {teams && color !== me && (!seat || isBot || isHost) && (
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => takeSeat(color)}
                  aria-label={`${seat && !isBot ? 'Swap' : 'Sit here'}, ${label}`}
                  className="key-quiet shrink-0 px-3 py-2 text-sm"
                >
                  {seat && !isBot ? 'Swap' : 'Sit here'}
                </button>
              )}
            </li>
          );
        }}
      </SeatList>
      {forSix && (
        <p className="mt-3 text-sm text-muted">
          Two to six can play. Everyone has {tokensToFinish === 4 ? 'four' : 'two'} tokens, and the
          first to bring them all home wins.
        </p>
      )}
      {teams && (
        <p className="mt-3 text-sm text-muted">
          Change seats to choose your partner. Bots take any seats left empty.
        </p>
      )}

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
