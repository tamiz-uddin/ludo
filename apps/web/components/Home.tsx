'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useOnline } from '../lib/online.ts';
import { HomeBoard } from './HomeBoard.tsx';
import type { Table } from './HomeBoard.tsx';
import { HowToPlay } from './HowToPlay.tsx';
import { InstallApp, InstallHint } from './InstallApp.tsx';
import { Leaderboard } from './Leaderboard.tsx';
import { OnlineForm } from './OnlineForm.tsx';
import { SetupForm } from './SetupForm.tsx';
import { Wordmark } from './Wordmark.tsx';

const TABS = [
  { online: false, label: 'This device' },
  { online: true, label: 'Online' },
];

/** The first screen. `invite` is a room code from a shared link. */
export function Home({ invite }: { invite: string }) {
  const [online, setOnline] = useState(invite !== '');
  const [table, setTable] = useState<Table>({ size: 4, photoPrefs: { red: 'actresses', yellow: 'actresses' } });
  const notice = useOnline((s) => s.notice);
  const watchable = useOnline((s) => s.watchable);
  const watch = useOnline((s) => s.watch);
  const held = useOnline((s) => s.held);
  const busy = useOnline((s) => s.busy);
  const { rejoin, dismissHeld } = useOnline.getState();
  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:max-w-xl split:grid split:max-w-7xl split:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] split:gap-6 split:py-0 split:pr-[max(1rem,env(safe-area-inset-right))] split:pl-[max(1rem,env(safe-area-inset-left))] seated:grid-cols-[minmax(0,1fr)_36rem] seated:gap-14 seated:px-8">
      <header className="@container split:sticky split:top-0 split:h-dvh">
        <div className="grid grid-cols-[1fr_auto] items-center split:flex split:h-full split:flex-col split:justify-center split:gap-4 split:py-4 seated:gap-7 seated:py-8">
          <Wordmark />
          {/* Skipped on phones without the height for it. */}
          <div className="col-span-2 row-start-2 mt-3 hidden h-42 [--lean:50deg] [@media(min-height:44rem)]:block split:mt-0 split:block split:h-auto split:max-h-152 split:min-h-0 split:w-full split:flex-1 split:[--lean:16deg]">
            <HomeBoard table={table} />
          </div>
          <div className="flex gap-2 split:gap-3">
            <HowToPlay />
            <Leaderboard />
            <InstallApp />
          </div>
        </div>
      </header>

      <div className="mt-4 min-w-0 split:mt-0 split:self-center split:py-4 seated:py-8">
        <div
          role="group"
          aria-label="Where to play"
          className="field relative mb-3 flex animate-rise rounded-xl p-1 [animation-delay:120ms] seated:mb-4"
        >
          <span
            aria-hidden
            className={`surface absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg transition-transform duration-300 ease-glide ${online ? 'translate-x-full' : ''}`}
          />
          {TABS.map((tab) => (
            <button
              key={tab.label}
              type="button"
              aria-pressed={online === tab.online}
              onClick={() => setOnline(tab.online)}
              className="relative min-h-11 flex-1 rounded-lg py-2.5 font-semibold text-muted transition-colors hover:text-cream aria-pressed:text-cream"
            >
              {tab.label}
            </button>
          ))}
        </div>
        {held && (
          <section
            aria-label="Your match"
            className="surface mb-4 flex animate-pop flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
          >
            <p>You still have a seat in room {held}.</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={rejoin} className="key min-h-11 px-4 py-2">
                Rejoin
              </button>
              <button type="button" onClick={dismissHeld} className="key-quiet min-h-11 px-4 py-2">
                Not now
              </button>
            </div>
          </section>
        )}
        {notice && (
          <div className="surface mb-4 flex animate-pop items-center justify-between gap-3 rounded-xl px-4 py-3">
            <p role="alert">{notice}</p>
            {watchable && (
              <button
                type="button"
                onClick={() => void watch(watchable)}
                className="key-quiet min-h-11 shrink-0 px-4 py-2"
              >
                Watch it
              </button>
            )}
          </div>
        )}
        <div className="surface animate-rise rounded-2xl p-4 [animation-delay:200ms] seated:p-6">
          {/* Both stay mounted, hidden, so switching tabs keeps names and choices. */}
          <div hidden={online} className="@container">
            <SetupForm active={!online} onTable={setTable} />
          </div>
          <div hidden={!online} className="@container">
            <OnlineForm active={online} invite={invite} onTable={setTable} />
          </div>
        </div>
        <footer className="mt-2 text-center text-sm text-muted">
          <InstallHint />
          <Link href="/credits" className="inline-block min-h-11 py-2.5 underline underline-offset-4 hover:text-cream">
            Credits
          </Link>
          <p className="pb-1 text-xs">Ludo version 0.1.0</p>
        </footer>
      </div>
    </main>
  );
}
