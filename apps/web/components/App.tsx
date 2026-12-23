'use client';

import { useGame } from '../lib/store.ts';
import { GameView } from './GameView.tsx';
import { SetupForm } from './SetupForm.tsx';

export function App() {
  const playing = useGame((s) => s.game !== null);
  return playing ? <GameView /> : <SetupForm />;
}
