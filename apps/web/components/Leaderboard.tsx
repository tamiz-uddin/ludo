'use client';

import type { Leader, Leaders, Period } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import { loadLeaders } from '../lib/online.ts';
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
  const listed = me !== null && me.rank <= top.length;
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
        {top.map((leader) => (
          <Row key={leader.rank} leader={leader} isMe={leader.rank === me?.rank} />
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
  const [tries, setTries] = useState(0);
  /** Null if they could not be loaded, and undefined while loading. */
  const [leaders, setLeaders] = useState<Leaders | null | undefined>(undefined);
  useEffect(() => loadLeaders(period, setLeaders), [period, tries]);

  return (
    <>
      <Segmented
        label="Matches to count"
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
              className="key-quiet mt-3 px-4 py-2"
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
    </>
  );
}

/** Opens the ranking of online players. */
export function Leaderboard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="key-quiet mt-4 w-full animate-rise py-3 [animation-delay:340ms]"
      >
        Leaderboard
      </button>
      {open && (
        <Modal title="Leaderboard" onClose={() => setOpen(false)}>
          <Panel />
        </Modal>
      )}
    </>
  );
}
