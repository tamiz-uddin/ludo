'use client';

import { YARD, boardOf, legalMoves, moverOf } from '@ludo/engine';
import type { ComponentType } from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PLAYER_STYLE } from '../lib/players.ts';
import { reducedMotion } from '../lib/settings.ts';
import { selectCanAct, useGame } from '../lib/store.ts';
import { Hud } from './Hud.tsx';
import { useBots } from './useBots.ts';
import { useOnlyMove } from './useOnlyMove.ts';
import { useSounds } from './useSounds.ts';

let webgl: boolean | undefined;
function hasWebGL(): boolean {
  if (webgl === undefined) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    webgl = context !== null;
    // Release the probe context at once; browsers only allow a few live ones.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return webgl;
}
const noSubscription = () => () => {};

/**
 * The board without WebGL: whose turn it is, the die, and buttons to roll and move. It settles
 * animations itself, since there is no scene to do it, so a game stays playable to the end.
 */
function FallbackBoard({ note }: { note?: string }) {
  const game = useGame((s) => s.game);
  const names = useGame((s) => s.names);
  const face = useGame((s) => s.face);
  const message = useGame((s) => s.message);
  const pending = useGame((s) => s.pending);
  const canAct = useGame(selectCanAct);
  const roll = useGame((s) => s.roll);
  const move = useGame((s) => s.move);

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(
      () => {
        const { land, settle } = useGame.getState();
        land(pending.id);
        settle(pending.id);
      },
      reducedMotion() ? 0 : 350,
    );
    return () => clearTimeout(timer);
  }, [pending]);

  if (!game) return <p className="grid h-full place-items-center text-muted">Setting up the board</p>;
  const mover = moverOf(game);
  const moves = canAct && game.phase === 'move' ? legalMoves(game) : [];
  const movable = new Set(moves.map((m) => m.token));
  const home = boardOf(game).home;
  const where = (progress: number) =>
    progress === YARD ? 'Yard' : progress === home ? 'Home' : `Square ${progress}`;
  const button = 'key min-h-11 px-4 disabled:opacity-40';

  return (
    <section
      aria-label="Board (simple view)"
      className="mx-auto flex h-full w-full max-w-xl flex-col gap-3 overflow-y-auto p-3"
    >
      {note && <p className="text-center text-sm text-muted">{note}</p>}
      <div className="surface flex items-center justify-between gap-3 rounded-xl px-4 py-3">
        <p role="status" className="min-w-0">
          {game.phase === 'over' ? (
            'Game over.'
          ) : (
            <>
              <strong>{names[game.current]}</strong> to {game.phase === 'roll' ? 'roll' : 'move'}
              {mover !== game.current ? ` for ${names[mover]}` : ''}.
            </>
          )}
          {message && <span className="block text-sm text-muted">{message}</span>}
        </p>
        <p aria-label={`Die shows ${face}`} className="text-4xl font-black tabular-nums">
          {face}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          className={button}
          disabled={!canAct || game.phase !== 'roll'}
          onClick={() => roll()}
        >
          Roll
        </button>
        {moves
          .filter((m) => m.pairedWith === null || m.token < m.pairedWith)
          .map((m) => (
            <button
              key={m.token}
              type="button"
              className={button}
              onClick={() => move(m.token)}
              aria-label={`Move token ${m.token + 1}${m.captures.length > 0 ? ', captures' : ''}`}
            >
              Move {m.token + 1}
            </button>
          ))}
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {game.players.map((color) => (
          <li
            key={color}
            className={`surface rounded-xl px-3 py-2 ${color === game.current && game.phase !== 'over' ? 'outline-2 outline-brass' : ''}`}
          >
            <p className="font-semibold">
              <span aria-hidden style={{ color: PLAYER_STYLE[color].hex }}>
                {PLAYER_STYLE[color].symbol}{' '}
              </span>
              {names[color]}
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {game.tokens[color].map((progress, token) => {
                const label = `${token + 1}: ${where(progress)}`;
                return color === mover && movable.has(token) ? (
                  <button
                    key={token}
                    type="button"
                    className="key min-h-11 px-2.5 text-sm"
                    onClick={() => move(token)}
                    aria-label={`Move token ${label}`}
                  >
                    {label}
                  </button>
                ) : (
                  <span key={token} className="rounded-md bg-panel px-2.5 py-2 text-sm text-muted">
                    {label}
                  </span>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GameView() {
  useBots();
  useOnlyMove();
  useSounds();
  const isHexagon = useGame((s) => s.game?.board === 6);
  const hasGame = useGame((s) => s.game !== null);
  const supported = useSyncExternalStore(noSubscription, hasWebGL, () => true);
  const [Scene, setScene] = useState<ComponentType | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [simple, setSimple] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const main = useRef<HTMLElement>(null);

  // Load the 3D board as its own chunk, with a retry if that download fails.
  useEffect(() => {
    void attempt; // Retry re-runs the import.
    if (!supported || simple) return;
    let current = true;
    setLoadFailed(false);
    import('./scene/Scene.tsx')
      .then((m) => {
        if (current) setScene(() => m.Scene);
      })
      .catch(() => {
        if (current) setLoadFailed(true);
      });
    return () => {
      current = false;
    };
  }, [supported, simple, attempt]);

  // A lost graphics context (driver reset, too many tabs) gets the simple board, not a freeze.
  useEffect(() => {
    const element = main.current;
    if (!element) return;
    const lost = (event: Event) => {
      event.preventDefault(); // Allow the browser to restore it.
      setContextLost(true);
    };
    const restored = () => setContextLost(false);
    element.addEventListener('webglcontextlost', lost, true);
    element.addEventListener('webglcontextrestored', restored, true);
    return () => {
      element.removeEventListener('webglcontextlost', lost, true);
      element.removeEventListener('webglcontextrestored', restored, true);
    };
  }, []);

  const board = () => {
    if (!supported) {
      return (
        <FallbackBoard note="This browser can't draw the 3D board, so here is the simple one. The game plays the same." />
      );
    }
    if (simple) return <FallbackBoard />;
    if (contextLost) {
      return (
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center justify-center gap-2 p-2 text-center text-sm">
            <span>The 3D board lost its graphics context. You can keep playing here.</span>
            <button type="button" className="key min-h-11 px-3" onClick={() => setContextLost(false)}>
              Try 3D again
            </button>
            <button
              type="button"
              className="key min-h-11 px-3"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <FallbackBoard />
          </div>
        </div>
      );
    }
    if (loadFailed) {
      return (
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center justify-center gap-2 p-2 text-center text-sm">
            <span>The 3D board could not be downloaded.</span>
            <button
              type="button"
              className="key min-h-11 px-3"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Retry
            </button>
            <button type="button" className="key min-h-11 px-3" onClick={() => setSimple(true)}>
              Use simple board
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <FallbackBoard />
          </div>
        </div>
      );
    }
    if (!Scene) {
      return <p className="grid h-full place-items-center text-muted">Setting up the board</p>;
    }
    return <Scene key={attempt} />;
  };

  if (!hasGame) {
    return (
      <main className="grid h-dvh place-items-center p-6 text-center">
        <p className="max-w-sm text-muted">Setting up the board</p>
      </main>
    );
  }
  return (
    <main
      ref={main}
      // On an upright phone the turn panel sits right below the board, and the one for six is taller.
      className={`${isHexagon ? '[--board:107vw]' : '[--board:100vw]'} grid h-dvh touch-manipulation grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)_minmax(0,var(--board))_auto_minmax(0,1fr)] overflow-hidden overscroll-none pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] select-none wide:[--side:clamp(11rem,19vw,16rem)] wide:grid-cols-[var(--side)_minmax(min(100dvh,100vw-var(--side)-6.5rem),1fr)_minmax(6rem,11rem)] wide:grid-rows-[auto_minmax(0,1fr)]`}
    >
      <Hud>{board()}</Hud>
    </main>
  );
}
