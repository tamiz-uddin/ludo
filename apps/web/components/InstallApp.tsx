'use client';

import { useSyncExternalStore } from 'react';
import { install, installsFromShareMenu, useInstall } from '../lib/pwa.ts';

const noSubscription = () => () => {};

/** Offers to put the game on the home screen, where the browser allows it. */
export function InstallApp() {
  const offered = useInstall((s) => s.offer !== null);
  const manual = useSyncExternalStore(noSubscription, installsFromShareMenu, () => false);
  if (offered) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="key-quiet mt-5 w-full animate-fade py-3"
      >
        Install app
      </button>
    );
  }
  if (!manual) return null;
  return (
    <p className="mt-6 text-center text-sm text-muted">
      To install, open the Share menu and choose Add to Home Screen.
    </p>
  );
}
