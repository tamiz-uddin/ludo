'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useOnline } from '../lib/online.ts';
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
  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 py-10 sm:py-14">
      <Wordmark />
      <div
        role="group"
        aria-label="Where to play"
        className="field relative mt-10 mb-4 flex animate-rise rounded-xl p-1 [animation-delay:200ms]"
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
        <p role="alert" className="surface mb-4 animate-pop rounded-xl px-4 py-3">
          {notice}
        </p>
      )}
      <div className="surface animate-rise rounded-2xl p-4 [animation-delay:280ms] sm:p-6">
        <div key={String(online)} className="animate-fade">
          {online ? <OnlineForm invite={invite} /> : <SetupForm />}
        </div>
      </div>
      <p className="mt-6 text-center text-sm">
        <Link href="/credits" className="text-muted underline underline-offset-4 hover:text-cream">
          Photo credits
        </Link>
      </p>
    </main>
  );
}
