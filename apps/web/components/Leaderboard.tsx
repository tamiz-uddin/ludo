'use client';

import type { Leader, Leaders, Period } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import { loadLeaders, useOnline } from '../lib/online.ts';
import { HomeButton } from './HomeButton.tsx';
import { Modal } from './Modal.tsx';
import { Segmented } from './Segmented.tsx';

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: 'week', label: 'Last 7 days' },
  { value: 'all', label: 'All time' },
];

function Row({ leader, isMe }: { leader: Leader; isMe: boolean }) {
  const { rank, name, wins, matches } = leader;
  return (
    <tr className={isMe ? 'bg-brass/15 font-semibold' : 'odd:bg-white/4'}>
      <td className={`rounded-l-lg py-2.5 pl-3 ${rank <= 3 ? 'font-black text-brass' : 'text-muted'}`}>
        {rank}
      </td>
      <th scope="row" className="w-full max-w-0 truncate px-2 text-left font-semibold">
        {name}
        {isMe && <span className="ml-1.5 text-sm font-normal text-brass">You</span>}
      </th>
      <td className="px-2 text-right font-semibold">{wins}</td>
      <td className="px-2 text-right text-muted">{matches}</td>
      <td className="rounded-r-lg pr-3 pl-2 text-right text-muted">
        {Math.round((wins / matches) * 100)}%
      </td>
    </tr>
  );
}

function Table({ top, me }: Leaders) {
  // `me` on a row is the tie-safe identity: ranks alone can be shared.
  const listed = top.some((leader) => leader.me === true);
  return (
    <table className="w-full tabular-nums">
      <thead className="text-xs text-muted">
        <tr>
          <th scope="col" className="py-2 pl-3 text-left font-normal">
            <span className="sr-only">Place</span>
          </th>
          <th scope="col" className="px-2 text-left font-normal">Player</th>
          <th scope="col" className="px-2 text-right font-normal">Wins</th>
          <th scope="col" className="px-2 text-right font-normal">Played</th>
          <th scope="col" className="pr-3 pl-2 text-right font-normal">Win %</th>
        </tr>
      </thead>
      <tbody>
        {top.map((leader, i) => (
          <Row
            key={`${leader.rank}-${leader.name}-${leader.wins}-${leader.matches}-${i}`}
            leader={leader}
            isMe={leader.me === true}
          />
        ))}
      </tbody>
      {me && !listed && (
        <tbody className="border-t-8 border-transparent">
          <Row leader={me} isMe />
        </tbody>
      )}
    </table>
  );
}

function Panel() {
  const [period, setPeriod] = useState<Period>('week');
  const [askingDelete, setAskingDelete] = useState(false);
  const [deleteNote, setDeleteNote] = useState('');
  const [tries, setTries] = useState(0);
  /** Null if they could not be loaded, and undefined while loading. */
  const [leaders, setLeaders] = useState<Leaders | null | undefined>(undefined);
  useEffect(() => loadLeaders(period, setLeaders), [period, tries]);

  return (
    <>
      <Segmented
        label="Matches to count"
        visibleLabel
        name="period"
        options={PERIOD_OPTIONS}
        value={period}
        onChange={(next) => {
          setLeaders(undefined);
          setPeriod(next);
        }}
      />
      <div className="mt-3 min-h-40">
        {leaders === undefined && <p role="status" className="py-4 text-muted">Loading.</p>}
        {leaders === null && (
          <div role="alert" className="py-4">
            <p>Can&apos;t reach the game server.</p>
            <button
              type="button"
              className="key-quiet mt-3 min-h-11 px-4 py-2"
              onClick={() => {
                setLeaders(undefined);
                setTries(tries + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}
        {leaders && leaders.top.length === 0 && (
          <p className="py-4 text-muted">No matches yet. Win one online to be first.</p>
        )}
        {leaders && leaders.top.length > 0 && <Table {...leaders} />}
      </div>
      <p className="mt-4 text-sm text-muted">
        Counts online matches between two or more people. Everyone can see the name you play with
        here. Leaving early counts as a loss, and a win only counts if you finish it yourself.
      </p>
      <div className="mt-4 border-t border-line pt-4">
        {askingDelete ? (
          <div className="space-y-2">
            <p className="text-sm">
              Delete your leaderboard data? Your wins and matches under this device&rsquo;s player
              identity are removed, and this cannot be undone.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="key min-h-11 px-4 py-2"
                onClick={() => {
                  void useOnline
                    .getState()
                    .deleteLeaderboard()
                    .then(() => {
                      setAskingDelete(false);
                      setDeleteNote('Your leaderboard data has been deleted.');
                      setLeaders(undefined);
                      setTries((t) => t + 1);
                    })
                    .catch(() => setDeleteNote('Deleting did not work. Try again.'));
                }}
              >
                Yes, delete my data
              </button>
              <button
                type="button"
                autoFocus
                className="key-quiet min-h-11 px-4 py-2"
                onClick={() => setAskingDelete(false)}
              >
                Keep my data
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="key-quiet min-h-11 px-4 py-2"
            onClick={() => setAskingDelete(true)}
          >
            Delete my data
          </button>
        )}
        {deleteNote && (
          <p role="status" className="mt-2 text-sm text-muted">
            {deleteNote}
          </p>
        )}
      </div>
    </>
  );
}

/** Opens the ranking of online players. */
export function Leaderboard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <HomeButton label="Leaderboard" onClick={() => setOpen(true)}>
        <path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0zM7.5 5.5h-3v1a4 4 0 0 0 3.4 4M16.5 5.5h3v1a4 4 0 0 1-3.4 4M12 14v3.5M8.5 20.5h7M12 17.5c-1.4 0-2.2 1.2-2.2 3h4.4c0-1.8-.8-3-2.2-3z" />
      </HomeButton>
      {open && (
        <Modal title="Leaderboard" onClose={() => setOpen(false)}>
          <Panel />
        </Modal>
      )}
    </>
  );
}
