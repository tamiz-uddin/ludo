'use client';

import dynamic from 'next/dynamic';
import { useSyncExternalStore } from 'react';
import { Hud } from './Hud.tsx';
import { useBots } from './useBots.ts';
import { useSounds } from './useSounds.ts';

const Scene = dynamic(() => import('./scene/Scene.tsx').then((m) => m.Scene), {
  ssr: false,
  loading: () => <p className="grid h-full place-items-center text-muted">Setting up the board</p>,
});

let webgl: boolean | undefined;
function hasWebGL(): boolean {
  webgl ??= document.createElement('canvas').getContext('webgl2') !== null;
  return webgl;
}
const noSubscription = () => () => {};

export function GameView() {
  useBots();
  useSounds();
  const supported = useSyncExternalStore(noSubscription, hasWebGL, () => true);
  if (!supported) {
    return (
      <main className="grid h-dvh place-items-center p-6 text-center">
        <p className="max-w-sm">
          This browser can&apos;t draw the 3D board. Turn on hardware acceleration or try another
          browser.
        </p>
      </main>
    );
  }
  return (
    <main className="flex h-dvh touch-manipulation flex-col overflow-hidden overscroll-none pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] select-none short:flex-row">
      <Hud>
        <Scene />
      </Hud>
    </main>
  );
}
