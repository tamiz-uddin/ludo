'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useOnline } from '../lib/online.ts';
import { InstallApp } from './InstallApp.tsx';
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
  const notice = useOnline((s) => s.notice);
  const watchable = useOnline((s) => s.watchable);
  const watch = useOnline((s) => s.watch);
  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 py-7 sm:py-10">
      <Wordmark />
      <div
        role="group"
        aria-label="Where to play"
        className="field relative mt-7 mb-4 flex animate-rise rounded-xl p-1 [animation-delay:200ms]"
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
            className="relative flex-1 rounded-lg py-2.5 font-semibold text-muted transition-colors hover:text-cream aria-pressed:text-cream"
          >
            {tab.label}
          </button>
        ))}
      </div>
      {notice && (
        <div className="surface mb-4 flex animate-pop items-center justify-between gap-3 rounded-xl px-4 py-3">
          <p role="alert">{notice}</p>
          {watchable && (
            <button
              type="button"
              onClick={() => void watch(watchable)}
              className="key-quiet shrink-0 px-4 py-2"
            >
              Watch it
            </button>
          )}
        </div>
      )}
      <div className="surface animate-rise rounded-2xl p-4 [animation-delay:280ms] sm:p-6">
        <div key={String(online)} className="animate-fade">
          {online ? <OnlineForm invite={invite} /> : <SetupForm />}
        </div>
      </div>
      <Leaderboard />
      <InstallApp />
      <p className="mt-3.5 text-center text-sm">
        <Link href="/credits" className="inline-block py-2.5 text-muted underline underline-offset-4 hover:text-cream">
          Photo credits
        </Link>
      </p>
    </main>
  );
}
