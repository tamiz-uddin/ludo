'use client';

import dynamic from 'next/dynamic';
import { useSyncExternalStore } from 'react';
import { useGame } from '../lib/store.ts';
import { Hud } from './Hud.tsx';
import { useBots } from './useBots.ts';
import { useOnlyMove } from './useOnlyMove.ts';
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
  useOnlyMove();
  useSounds();
  const isHexagon = useGame((s) => s.game?.board === 6);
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
    <main
      // On an upright phone the turn panel sits right below the board, and the one for six is taller.
      className={`${isHexagon ? '[--board:107vw]' : '[--board:100vw]'} grid h-dvh touch-manipulation grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)_minmax(0,var(--board))_auto_minmax(0,1fr)] overflow-hidden overscroll-none pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] select-none wide:[--side:clamp(11rem,19vw,16rem)] wide:grid-cols-[var(--side)_minmax(min(100dvh,100vw-var(--side)-6.5rem),1fr)_minmax(6rem,11rem)] wide:grid-rows-[auto_minmax(0,1fr)]`}
    >
      <Hud>
        <Scene />
      </Hud>
    </main>
  );
}
