'use client';

import { useEffect, useRef, useState } from 'react';
import { useOnline } from '../lib/online.ts';
import { GRAPHICS, changeSettings, useSettings } from '../lib/settings.ts';
import type { Graphics } from '../lib/settings.ts';
import { unlockSound } from '../lib/sound.ts';
import { useGame } from '../lib/store.ts';

const GRAPHICS_LABEL: Record<Graphics, string> = {
  auto: 'Automatic',
  high: 'Best looking',
  low: 'Fastest',
};

function Leave() {
  const online = useGame((s) => s.remote !== null);
  const watching = useOnline((s) => s.watching);
  const [asking, setAsking] = useState(false);
  const leave = online ? useOnline.getState().leave : useGame.getState().leave;
  const style = 'key-quiet w-full px-3 py-2.5';
  if (watching) {
    return (
      <button type="button" className={style} onClick={leave}>
        Stop watching
      </button>
    );
  }
  if (!asking) {
    return (
      <button type="button" className={style} onClick={() => setAsking(true)}>
        Leave
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <button type="button" className={style} onClick={leave}>
        {online ? 'Leave for good' : 'End this game'}
      </button>
      <button type="button" autoFocus className={style} onClick={() => setAsking(false)}>
        Keep playing
      </button>
    </div>
  );
}

/** Hands turns to a bot at once. The banner over the board has the button to take them back. */
function HandOver({ onDone }: { onDone: () => void }) {
  const online = useGame((s) => s.remote !== null);
  const over = useGame((s) => s.game?.phase === 'over');
  const seats = useGame((s) => s.seats);
  const players = useGame((s) => s.game?.players);
  const names = useGame((s) => s.names);
  const resting = useGame((s) => s.away);
  const me = useOnline((s) => s.me);
  const connected = useOnline((s) => s.connected);
  const awayOnline = useOnline((s) => s.room?.seats.find((p) => p.color === s.me)?.away ?? false);

  if (over) return null;
  const people = online
    ? me !== null && !awayOnline
      ? [me]
      : []
    : (players ?? []).filter((color) => seats[color] === 'person');
  return people
    .filter((color) => !resting.includes(color))
    .map((color) => (
      <button
        key={color}
        type="button"
        disabled={online && !connected}
        className="key-quiet w-full px-3 py-2.5"
        onClick={() => {
          if (online) useOnline.getState().handOver();
          else useGame.getState().setAway(color, true);
          onDone();
        }}
      >
        Let a bot play for {people.length === 1 ? 'me' : names[color]}
      </button>
    ));
}

/** The room's creator can stop the game for everyone. Strangers in a quick match have nobody in charge. */
function Pause({ onDone }: { onDone: () => void }) {
  const isHost = useOnline((s) => s.room !== null && !s.room.isPublic && s.room.host === s.me);
  const over = useGame((s) => s.game?.phase === 'over');
  const paused = useOnline((s) => s.pausedUntil !== null);
  const connected = useOnline((s) => s.connected);
  if (!isHost || over) return null;
  return (
    <button
      type="button"
      disabled={!connected}
      className="key-quiet w-full px-3 py-2.5"
      onClick={() => {
        useOnline.getState().setPaused(!paused);
        onDone();
      }}
    >
      {paused ? 'Resume game' : 'Pause game'}
    </button>
  );
}

/** Settings and the way out, tucked away to leave room for the board. */
export function Menu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const sound = useSettings((s) => s.sound);
  const graphics = useSettings((s) => s.graphics);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="surface grid min-h-11 min-w-11 place-items-center rounded-xl text-sm font-semibold transition-transform active:scale-95 sm:px-4"
      >
        <span className="hidden sm:block">Menu</span>
        {/* Upright phones need the room for the players' names. */}
        <svg aria-hidden viewBox="0 0 20 20" className="size-5 stroke-current stroke-2 sm:hidden" strokeLinecap="round">
          <path d="M3 5h14M3 10h14M3 15h14" />
        </svg>
      </button>
      {open && (
        <div className="surface absolute top-full right-0 z-20 mt-2 max-h-[calc(100dvh-5rem)] w-64 overflow-y-auto overscroll-contain origin-top-right animate-unfold space-y-3 rounded-2xl p-4">
          <label className="flex items-center justify-between py-1">
            Sound
            <input
              type="checkbox"
              className="switch"
              checked={sound}
              onChange={(e) => {
                changeSettings({ sound: e.target.checked });
                unlockSound();
              }}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            Graphics
            <select
              value={graphics}
              onChange={(e) => changeSettings({ graphics: e.target.value as Graphics })}
              className="field px-3 py-2"
            >
              {GRAPHICS.map((value) => (
                <option key={value} value={value}>
                  {GRAPHICS_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <Pause onDone={() => setOpen(false)} />
          <HandOver onDone={() => setOpen(false)} />
          <Leave />
        </div>
      )}
    </div>
  );
}
