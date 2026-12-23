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
  const [asking, setAsking] = useState(false);
  const leave = online ? useOnline.getState().leave : useGame.getState().leave;
  const style = 'w-full rounded-lg border border-line px-3 py-2.5 font-semibold';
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
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="min-h-11 rounded-lg bg-panel px-3 text-sm font-semibold short:w-full"
      >
        Menu
      </button>
      {open && (
        <div className="absolute top-full right-0 z-20 mt-2 w-60 space-y-3 rounded-xl border border-line bg-panel p-4 short:right-auto short:left-0">
          <label className="flex items-center justify-between py-1">
            Sound
            <input
              type="checkbox"
              className="size-5 accent-cream"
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
              className="rounded-md bg-table px-2 py-2"
            >
              {GRAPHICS.map((value) => (
                <option key={value} value={value}>
                  {GRAPHICS_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <Leave />
        </div>
      )}
    </div>
  );
}
