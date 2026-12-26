'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useOnline } from '../lib/online.ts';
import { applyUpdate, getReady, subscribeUpdate, updateAvailable } from '../lib/pwa.ts';
import { keepLocalGame } from '../lib/saved.ts';
import { loadSettings } from '../lib/settings.ts';
import { useGame } from '../lib/store.ts';
import { ChatPanel } from './Chat.tsx';
import { GameView } from './GameView.tsx';
import { Home } from './Home.tsx';
import { Lobby } from './Lobby.tsx';
import { QuickLobby } from './QuickLobby.tsx';

const noSubscription = () => () => {};
const readInvite = () => new URLSearchParams(window.location.search).get('room') ?? '';

/** Shown when a new version of the app is ready; reloading is the player's choice. */
function UpdateBanner() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    setAvailable(updateAvailable());
    return subscribeUpdate(() => setAvailable(updateAvailable()));
  }, []);
  if (!available) return null;
  return (
    <div
      role="status"
      className="surface fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-50 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] animate-pop flex-wrap items-center justify-center gap-3 rounded-xl px-4 py-2.5 shadow-xl"
    >
      <p>New version ready.</p>
      <button type="button" onClick={() => applyUpdate()} className="key min-h-11 px-4 py-2">
        Reload
      </button>
    </div>
  );
}

export function App() {
  const playing = useGame((s) => s.game !== null);
  const inRoom = useOnline((s) => s.room !== null);
  const isPublic = useOnline((s) => s.room?.isPublic ?? false);
  const forSix = useOnline((s) => s.room?.board === 6);
  const invite = useSyncExternalStore(noSubscription, readInvite, () => '');

  useEffect(() => {
    loadSettings();
    useOnline.getState().restore(readInvite());
    return keepLocalGame();
  }, []);

  useEffect(() => getReady(() => import('./scene/Scene.tsx').then((m) => m.prepareScene())), []);

  useEffect(() => {
    // A head start on the bigger board. If it fails, the game loads it as usual.
    if (forSix) import('./scene/Scene.tsx').then((m) => m.prepareScene(6)).catch(() => {});
  }, [forSix]);

  if (playing || inRoom) {
    return (
      <>
        <UpdateBanner />
        {playing ? <GameView /> : isPublic ? <QuickLobby /> : <Lobby />}
        <ChatPanel />
      </>
    );
  }
  // The key remounts the menu once the link's code is known, after hydration.
  return (
    <>
      <UpdateBanner />
      <Home key={invite} invite={invite.slice(0, 7)} />
    </>
  );
}
