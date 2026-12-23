'use client';

import { useState } from 'react';
import { useOnline } from '../lib/online.ts';
import { OnlineForm } from './OnlineForm.tsx';
import { SetupForm } from './SetupForm.tsx';

const TABS = [
  { online: false, label: 'This device' },
  { online: true, label: 'Online' },
];

/** The first screen. `invite` is a room code from a shared link. */
export function Home({ invite }: { invite: string }) {
  const [online, setOnline] = useState(invite !== '');
  const notice = useOnline((s) => s.notice);
  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 py-10 sm:py-16">
      <h1 className="text-5xl font-black tracking-tight">Ludo</h1>
      <div role="group" aria-label="Where to play" className="my-7 flex rounded-lg bg-panel p-1">
        {TABS.map((tab) => (
          <button
            key={tab.label}
            type="button"
            aria-pressed={online === tab.online}
            onClick={() => setOnline(tab.online)}
            className="flex-1 rounded-md py-2.5 font-semibold text-muted aria-pressed:bg-line aria-pressed:text-cream"
          >
            {tab.label}
          </button>
        ))}
      </div>
      {notice && (
        <p role="alert" className="mb-6 rounded-lg border border-cream/50 px-4 py-3">
          {notice}
        </p>
      )}
      {online ? <OnlineForm invite={invite} /> : <SetupForm />}
    </main>
  );
}
