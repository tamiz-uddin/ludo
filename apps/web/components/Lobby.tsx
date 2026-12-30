'use client';

import { LEVELS } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import type { Color } from '@ludo/engine';
import { useOnline } from '../lib/online.ts';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import { ChatButton } from './Chat.tsx';
import { InviteLink } from './InviteLink.tsx';
import { LobbyLayout } from './LobbyLayout.tsx';
import { LobbySeats } from './LobbySeats.tsx';
import { rulesDescription } from './RulesFields.tsx';

export function Lobby() {
  const room = useOnline((s) => s.room)!;
  const me = useOnline((s) => s.me)!;
  const connected = useOnline((s) => s.connected);
  const notice = useOnline((s) => s.notice);
  const { setBot, setListed, start, takeSeat, leave } = useOnline.getState();
  const { teams, tokensToFinish, oneHomeWins } = room.rules;
  const isHost = room.host === me;
  const seatOf = (color: Color) => room.seats.find((s) => s.color === color);
  const host = seatOf(room.host);

  const header = (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          <h1 className="text-muted">Room code</h1>
          <p className="font-mono text-5xl leading-none font-black tracking-widest text-brass seated:mt-1 seated:text-6xl">
            {room.code}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <InviteLink code={room.code} />
          <ChatButton className="key-quiet min-h-11 px-4 py-2" />
        </div>
      </div>
      {isHost ? (
        <label className="mt-5 flex min-h-11 cursor-pointer items-center justify-between gap-3 split:mt-3 split:text-sm seated:mt-7 seated:text-base">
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
        room.listed && <p className="mt-5 text-muted split:mt-3">Anyone can join or watch this room.</p>
      )}
      <p className="mt-3 text-sm text-muted split:mt-2 seated:mt-4">
        {teams ? '2 vs 2' : `${room.board} players`} · {rulesDescription(room.rules, room.board)}
      </p>
      {(room.board === 6 || teams) && (
        <p className="mt-4 text-sm text-muted split:mt-3 seated:mt-5">
          {teams
            ? 'Change seats to choose your partner. Bots take any seats left empty.'
            : `Two to six can play. Everyone has ${tokensToFinish === 4 ? 'four' : 'two'} tokens, and the first to bring ${oneHomeWins ? 'one' : 'them all'} home wins.`}
        </p>
      )}
    </>
  );

  /** The host can put a bot in any seat without a person. */
  function choice(color: Color) {
    const seat = seatOf(color);
    if (!isHost || seat?.bot === null) return null;
    return (
      <select
        aria-label={`${PLAYER_STYLE[color].label} seat`}
        value={seat?.bot ?? 'open'}
        onChange={(e) =>
          setBot(color, e.target.value === 'open' ? null : (e.target.value as Level))
        }
        className="field min-h-11 min-w-0 px-3 py-2 seated:flex-1"
      >
        <option value="open">Open seat</option>
        {LEVELS.map((level) => (
          <option key={level} value={level}>
            {LEVEL_LABEL[level]} bot
          </option>
        ))}
      </select>
    );
  }

  function note(color: Color): string {
    const seat = seatOf(color);
    return [
      color === me && 'You',
      seat?.bot && (isHost ? seat.name : `${LEVEL_LABEL[seat.bot]} bot`),
      seat && color === room.host && 'Host',
      seat && !seat.connected && 'Offline',
    ]
      .filter(Boolean)
      .join(', ');
  }

  /** In a team game people move around to choose partners. Only the host can swap with a person. */
  function move(color: Color) {
    const isPerson = seatOf(color)?.bot === null;
    if (!teams || color === me || (isPerson && !isHost)) return null;
    return (
      <button
        type="button"
        disabled={!connected}
        onClick={() => takeSeat(color)}
        aria-label={`${isPerson ? 'Swap' : 'Sit here'}, ${PLAYER_STYLE[color].label}`}
        className={`key-quiet min-h-11 shrink-0 px-3 py-2 text-sm seated:ml-0 seated:w-full ${note(color) ? '' : 'ml-auto'}`}
      >
        {isPerson ? 'Swap' : 'Sit here'}
      </button>
    );
  }

  let status = '';
  if (!connected) status = 'Connection lost. Reconnecting.';
  else if (notice) status = notice;
  else if (room.seats.length < 2) status = 'You need at least two players.';
  else if (!isHost) status = `Waiting for ${host ? host.name : 'the host'} to start.`;

  return (
    <LobbyLayout
      header={header}
      players={
        <>
          <h2 className="mb-2.5 font-semibold split:sr-only">Players</h2>
          <LobbySeats room={room} me={me} occupant={choice} note={note} action={move} />
        </>
      }
      actions={
        <>
          <p role="status" className={`text-sm text-muted ${status ? 'mb-3' : ''}`}>
            {status}
          </p>
          <div className="flex gap-3">
            {isHost && (
              <button
                type="button"
                disabled={room.seats.length < 2 || !connected}
                onClick={start}
                className="key min-h-11 flex-1 py-3.5 text-lg split:py-2.5 seated:py-3.5"
              >
                Start game
              </button>
            )}
            <button
              type="button"
              onClick={leave}
              className={`key-quiet min-h-11 px-4 py-3.5 split:py-2.5 seated:py-3.5 ${isHost ? '' : 'flex-1'}`}
            >
              Leave<span className={isHost ? 'split:sr-only' : ''}> room</span>
            </button>
          </div>
        </>
      }
    />
  );
}
