'use client';

import { LEVELS } from '@ludo/ai';
import { COLORS, DEFAULT_RULES } from '@ludo/engine';
import type { Color, Rules } from '@ludo/engine';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import type { Names, Seat, Seats } from '../lib/players.ts';
import { useGame } from '../lib/store.ts';

const RULE_OPTIONS: { key: keyof Rules; label: string }[] = [
  { key: 'blocks', label: 'Two matching tokens block the path' },
  { key: 'threeSixesForfeit', label: 'Three sixes in a row lose the turn' },
  { key: 'playForPlaces', label: 'Keep playing for second and third' },
];

export function SetupForm() {
  const start = useGame((s) => s.start);
  const [seats, setSeats] = useState<Record<Color, Seat | 'none'>>({
    red: 'person',
    green: 'none',
    yellow: 'medium',
    blue: 'none',
  });
  const [names, setNames] = useState<Names>({ red: '', green: '', yellow: '', blue: '' });
  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });

  const colors = COLORS.filter((c) => seats[c] !== 'none');
  const ready = colors.length >= 2;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const chosen: Seats = {};
    const shown = { ...names };
    for (const color of COLORS) {
      const seat = seats[color];
      const { label } = PLAYER_STYLE[color];
      if (seat === 'none') continue;
      chosen[color] = seat;
      shown[color] =
        seat === 'person' ? names[color].trim() || label : `${label} (${LEVEL_LABEL[seat]})`;
    }
    start(chosen, shown, rules);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-8">
      <h1 className="text-5xl font-black tracking-tight">Ludo</h1>
      <p className="mt-2 text-muted">Play the computer, or share this device with friends.</p>

      <form onSubmit={submit} className="mt-8 space-y-7">
        <fieldset className="min-w-0">
          <legend className="mb-3 font-semibold">Players</legend>
          <div className="space-y-2">
            {COLORS.map((color) => {
              const { label, hex, symbol } = PLAYER_STYLE[color];
              return (
                <div
                  key={color}
                  className="flex items-center gap-2 rounded-lg border border-line bg-panel p-2 pl-3"
                >
                  <span className="flex w-20 shrink-0 items-center gap-2">
                    <span aria-hidden style={{ color: hex }}>
                      {symbol}
                    </span>
                    {label}
                  </span>
                  <select
                    aria-label={`${label} player`}
                    value={seats[color]}
                    onChange={(e) =>
                      setSeats({ ...seats, [color]: e.target.value as Seat | 'none' })
                    }
                    className="w-32 shrink-0 rounded-md bg-table px-2 py-2.5"
                  >
                    <option value="none">Not playing</option>
                    <option value="person">Person</option>
                    {LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {LEVEL_LABEL[level]} bot
                      </option>
                    ))}
                  </select>
                  {seats[color] === 'person' && (
                  <input
                    type="text"
                    aria-label={`Name for ${label}`}
                    placeholder="Name"
                    maxLength={16}
                    autoComplete="off"
                    value={names[color]}
                    onChange={(e) => setNames({ ...names, [color]: e.target.value })}
                    className="w-full min-w-0 flex-1 rounded-md bg-table px-3 py-2 placeholder:text-muted"
                  />
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 font-semibold">Rules</legend>
          {RULE_OPTIONS.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-3 py-1.5">
              <input
                type="checkbox"
                className="size-5 accent-cream"
                checked={rules[key]}
                onChange={(e) => setRules({ ...rules, [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </fieldset>

        <div>
          <button
            type="submit"
            disabled={!ready}
            className="w-full rounded-lg bg-cream py-3.5 text-lg font-bold text-panel disabled:opacity-40"
          >
            Start game
          </button>
          {!ready && <p className="mt-2 text-sm text-muted">Choose at least two players.</p>}
        </div>
      </form>
    </main>
  );
}
