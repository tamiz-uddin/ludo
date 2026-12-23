'use client';

import { LEVELS } from '@ludo/ai';
import { COLORS, DEFAULT_RULES } from '@ludo/engine';
import type { Color, Rules } from '@ludo/engine';
import { randomName } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import type { Names, Seat, Seats } from '../lib/players.ts';
import { useGame } from '../lib/store.ts';
import { Badge } from './Badge.tsx';
import { RulesFields } from './RulesFields.tsx';

export function SetupForm() {
  const start = useGame((s) => s.start);
  const [seats, setSeats] = useState<Record<Color, Seat | 'none'>>({
    red: 'person',
    green: 'none',
    yellow: 'medium',
    blue: 'none',
  });
  const [names, setNames] = useState<Names>({ red: '', green: '', yellow: '', blue: '' });
  // After the first render, because the server cannot know which names will be picked.
  useEffect(() => {
    const picked: string[] = [];
    for (let i = 0; i < COLORS.length; i++) picked.push(randomName(picked));
    setNames((typed) => {
      const filled = { ...typed };
      COLORS.forEach((color, i) => (filled[color] ||= picked[i]!));
      return filled;
    });
  }, []);

  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });

  const colors = COLORS.filter((c) => seats[c] !== 'none');
  const ready = colors.length >= 2;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const chosen: Seats = {};
    const shown = { ...names };
    for (const color of colors) {
      chosen[color] = seats[color] as Seat;
      shown[color] = names[color].trim() || randomName(Object.values(shown));
    }
    start(chosen, shown, rules);
  }

  return (
    <form onSubmit={submit} className="space-y-7">
      <fieldset className="min-w-0">
        <legend className="mb-3 font-semibold">Players</legend>
        <div className="space-y-2">
          {COLORS.map((color) => {
            const { label } = PLAYER_STYLE[color];
            const playing = seats[color] !== 'none';
            return (
              <div
                key={color}
                className={`flex items-center gap-2 py-1 transition-opacity duration-300 ${playing ? '' : 'opacity-60'}`}
              >
                <span className="flex w-23 shrink-0 items-center gap-2.5 font-semibold">
                  <Badge color={color} />
                  {label}
                </span>
                <select
                  aria-label={`${label} player`}
                  value={seats[color]}
                  onChange={(e) =>
                    setSeats({ ...seats, [color]: e.target.value as Seat | 'none' })
                  }
                  className={`field min-w-0 px-3 py-2.5 ${seats[color] === 'person' ? 'w-28 shrink-0' : 'flex-1'}`}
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
                    onFocus={(e) => e.target.select()}
                    className="field w-full min-w-0 flex-1 animate-fade px-3 py-2.5 placeholder:text-muted"
                  />
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      <RulesFields rules={rules} onChange={setRules} />

      <div>
        <button
          type="submit"
          disabled={!ready}
          className="key w-full py-3.5 text-lg"
        >
          Start game
        </button>
        {!ready && <p className="mt-2 text-sm text-muted">Choose at least two players.</p>}
      </div>
    </form>
  );
}
