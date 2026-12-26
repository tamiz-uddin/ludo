'use client';

import { useOnline } from '../lib/online.ts';
import { ChatButton } from './Chat.tsx';
import { InviteLink } from './InviteLink.tsx';
import { LobbyLayout } from './LobbyLayout.tsx';
import { LobbySeats } from './LobbySeats.tsx';
import { rulesDescription } from './RulesFields.tsx';
import { useSecondsLeft } from './useSecondsLeft.ts';

/** Waiting for strangers. The server decides when the game starts. */
export function QuickLobby() {
  const room = useOnline((s) => s.room)!;
  const me = useOnline((s) => s.me)!;
  const connected = useOnline((s) => s.connected);
  const leave = useOnline((s) => s.leave);
  const seconds = useSecondsLeft(useOnline((s) => s.startsAt));
  const { teams } = room.rules;

  const counting = connected && seconds !== null;
  let status = 'Waiting for another player to join.';
  if (!connected) status = 'Connection lost. Reconnecting.';
  else if (counting) {
    status = `Starting in ${seconds} s. `;
    status += teams ? 'Bots take the empty seats.' : 'Others can still join.';
  }

  return (
    <LobbyLayout
      header={
        <>
          <h1 className="text-4xl font-black tracking-tight split:text-3xl seated:text-5xl">
            Quick match
          </h1>
          <p className="mt-1 text-brass">
            {teams ? '2 vs 2' : room.board === 6 ? '6 players' : '4 players'}
          </p>
          {/* The countdown itself is not a live region, so it is not read out every second. */}
          <p className="mt-3 min-h-6 text-muted">
            {counting ? (
              <>
                <span aria-hidden>{status}</span>
                <span role="status" className="sr-only">
                  Starting soon. {teams ? 'Bots take the empty seats.' : 'Others can still join.'}
                </span>
              </>
            ) : (
              <span role="status">{status}</span>
            )}
          </p>
          <p className="mt-1 text-sm text-muted">{rulesDescription(room.rules, room.board)}</p>
          <div className="mt-4 flex flex-wrap gap-2 split:mt-3 seated:mt-6">
            {room.seats.length < room.board && <InviteLink code={room.code} />}
            <ChatButton className="key-quiet min-h-11 px-4 py-2" />
          </div>
        </>
      }
      players={<LobbySeats room={room} me={me} note={(color) => (color === me ? 'You' : '')} />}
      actions={
        <>
          {room.seats.length < 2 && (
            <p className="mb-3 text-sm text-muted">
              Nobody around? Leave, then choose This device to play the computer.
            </p>
          )}
          <button type="button" onClick={leave} className="key-quiet min-h-11 w-full py-3.5 split:py-2.5 seated:py-3.5">
            Leave
          </button>
        </>
      }
    />
  );
}
