'use client';

import { useSyncExternalStore } from 'react';
import { install, installsFromShareMenu, useInstall } from '../lib/pwa.ts';
import { HomeButton } from './HomeButton.tsx';

const noSubscription = () => () => {};

/** Offers to put the game on the home screen, where the browser allows it. */
export function InstallApp() {
  const offered = useInstall((s) => s.offer !== null);
  if (!offered) return null;
  return (
    <HomeButton label="Install app" onClick={() => void install()}>
      <path d="M12 3.5v11m0 0 4.5-4.5M12 14.5 7.5 10M4.5 16v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V16" />
    </HomeButton>
  );
}

/** How to do the same in browsers that only offer it in a menu. */
export function InstallHint() {
  const manual = useSyncExternalStore(noSubscription, installsFromShareMenu, () => false);
  if (!manual) return null;
  return <p>To install, open the Share menu and choose Add to Home Screen.</p>;
}
