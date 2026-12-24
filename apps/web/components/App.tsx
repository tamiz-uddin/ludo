'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useOnline } from '../lib/online.ts';
import { getReady } from '../lib/pwa.ts';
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
        {playing ? <GameView /> : isPublic ? <QuickLobby /> : <Lobby />}
        <ChatPanel />
      </>
    );
  }
  // The key remounts the menu once the link's code is known, after hydration.
  return <Home key={invite} invite={invite.slice(0, 7)} />;
}
