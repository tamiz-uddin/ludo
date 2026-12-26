'use client';

import { BOARDS } from '@ludo/engine';
import type { BoardSize, Color } from '@ludo/engine';
import type { PhotoPreference } from '@ludo/protocol';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { starFor } from '../lib/stars.ts';
import { BoardPreview } from './BoardPreview.tsx';

/** The game being set up: its board, and who is in each seat that is taken. */
export interface Table {
  size: BoardSize;
  photoPrefs: Partial<Record<Color, PhotoPreference>>;
}

const PAUSE_MS = 4500;
/** Enough to see every yard change a few times, without loading photos for as long as the page is open. */
const LAST_STEP = 24;

/** The sides of the die, and how to turn it so that each one faces the front. */
const SIDES = [
  { pips: [4], side: '', turn: [0, 0] },
  { pips: [0, 8], side: 'rotateX(90deg)', turn: [-90, 0] },
  { pips: [0, 4, 8], side: 'rotateY(90deg)', turn: [0, -90] },
  { pips: [0, 2, 6, 8], side: 'rotateY(-90deg)', turn: [0, 90] },
  { pips: [0, 2, 4, 6, 8], side: 'rotateX(-90deg)', turn: [90, 0] },
  { pips: [0, 2, 3, 5, 6, 8], side: 'rotateY(180deg)', turn: [0, 180] },
] as const;
const ROLLS = [5, 2, 4, 0, 3, 1] as const;

function Die({ roll }: { roll: number }) {
  const [x, y] = SIDES[ROLLS[roll % ROLLS.length]!]!.turn;
  return (
    <div className="absolute right-0 bottom-[14%] size-(--die) split:bottom-[3%] animate-deal [--die:clamp(1.75rem,13cqmin,4rem)] [animation-delay:500ms] transform-3d">
      <div className="size-full transform-3d" style={{ transform: 'rotateX(-24deg) rotateY(-30deg)' }}>
        <div
          className="relative size-full transition-transform duration-1000 ease-glide transform-3d"
          style={{ transform: `rotateX(${x + roll * 360}deg) rotateY(${y + roll * 360}deg)` }}
        >
          {SIDES.map(({ pips, side }, i) => (
            <span
              key={i}
              className="absolute inset-0 grid grid-cols-3 grid-rows-3 rounded-[18%] bg-linear-160 from-[#fffaf0] to-[#e4cf9f] p-[14%] shadow-[inset_0_0_0_1px_rgb(120_84_30/0.25)]"
              style={{ transform: `${side} translateZ(calc(var(--die) / 2))` }}
            >
              {pips.map((cell) => (
                <span
                  key={cell}
                  className="m-[12%] rounded-full bg-[#1b1916]"
                  style={{ gridArea: `${Math.floor(cell / 3) + 1} / ${(cell % 3) + 1}` }}
                />
              ))}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The board on the first screen. It follows the choices in the form, and shows some of the stars. */
export function HomeBoard({ table }: { table: Table }) {
  const { size, photoPrefs } = table;
  const [step, setStep] = useState(0);
  const board = useRef<HTMLDivElement>(null);
  const taken = BOARDS[size].colors.filter((color) => photoPrefs[color] !== undefined);

  /** Yards take turns to move on to their next star, as they would after a capture. */
  const photoOf = (color: Color, at: number) => {
    const turns = Math.floor((at + taken.length - 1 - taken.indexOf(color)) / taken.length);
    return `/board/${starFor(color, photoPrefs[color]!, turns, 0).file}`;
  };
  const photos = Object.fromEntries(taken.map((color) => [color, photoOf(color, step)]));
  const upcoming = taken.length > 0 ? photoOf(taken[step % taken.length]!, step + 1) : null;

  useEffect(() => {
    if (!upcoming || step >= LAST_STEP) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let isCurrent = true;
    const timer = setTimeout(() => {
      // Load it first, so the yard never goes blank. Without a connection the board just stays as it is.
      const image = new Image();
      image.src = upcoming;
      image.decode().then(
        () => isCurrent && setStep(step + 1),
        () => {},
      );
    }, PAUSE_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [step, upcoming]);

  function lean(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    board.current?.style.setProperty('--x', String((event.clientX - box.left) / box.width - 0.5));
    board.current?.style.setProperty('--y', String((event.clientY - box.top) / box.height - 0.5));
  }

  function settle() {
    board.current?.style.removeProperty('--x');
    board.current?.style.removeProperty('--y');
  }

  return (
    <div aria-hidden onPointerMove={lean} onPointerLeave={settle} className="@container-size relative size-full">
      {/* On phones the board leans back further, so it can be wider than it is tall. */}
      <div className="absolute top-1/2 left-1/2 size-[145cqh] -translate-1/2 animate-rise perspective-[60rem] split:size-[min(100cqw,100cqh)]">
        <div
          ref={board}
          className="size-full transition-transform duration-300 ease-out"
          style={{
            transform:
              'scale(0.94) rotateX(calc(var(--lean) - var(--y, 0) * 14deg)) rotateY(calc(var(--x, 0) * 14deg))',
          }}
        >
          <div key={size} className="size-full animate-pop">
            <BoardPreview size={size} near="red" taken={taken} photos={photos} />
          </div>
        </div>
        <Die roll={step} />
      </div>
    </div>
  );
}
