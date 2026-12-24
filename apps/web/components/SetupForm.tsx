'use client';

import { LEVELS } from '@ludo/ai';
import { COLORS, DEFAULT_RULES } from '@ludo/engine';
import type { Color, Rules } from '@ludo/engine';
import { GENDERS, randomName } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import type { Genders, Names, Seat, Seats } from '../lib/players.ts';
import { DEFAULT_GENDERS, useGame } from '../lib/store.ts';
import { Badge } from './Badge.tsx';
import { Expander } from './Expander.tsx';
import { GenderField } from './GenderField.tsx';
import { RulesFields, rulesSummary } from './RulesFields.tsx';
import { SeatList } from './SeatList.tsx';
import { TeamsField } from './TeamsField.tsx';

export function SetupForm() {
  const start = useGame((s) => s.start);
  const [picked, setPicked] = useState<Record<Color, Seat | 'none'>>({
    red: 'person',
    green: 'none',
    yellow: 'medium',
    blue: 'none',
  });
  const [names, setNames] = useState<Names>({ red: '', green: '', yellow: '', blue: '' });
  const [genders, setGenders] = useState<Genders>(DEFAULT_GENDERS);
  // After the first render, because the server cannot know which names will be picked.
  useEffect(() => {
    const random: string[] = [];
    for (let i = 0; i < COLORS.length; i++) random.push(randomName(random));
    setNames((typed) => {
      const filled = { ...typed };
      COLORS.forEach((color, i) => (filled[color] ||= random[i]!));
      return filled;
    });
  }, []);

  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });
  const { teams } = rules;
  // Two against two needs everyone, so bots take the seats left over.
  const seats = Object.fromEntries(
    COLORS.map((c) => [c, teams && picked[c] === 'none' ? 'medium' : picked[c]]),
  ) as Record<Color, Seat | 'none'>;

  const colors = COLORS.filter((c) => seats[c] !== 'none');
  const ready = colors.length >= 2;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const chosen: Seats = {};
    const shown = { ...names };
    const cast = { ...genders };
    for (const color of colors) {
      chosen[color] = seats[color] as Seat;
      shown[color] = names[color].trim() || randomName(Object.values(shown));
      if (seats[color] !== 'person') {
        cast[color] = GENDERS[Math.floor(Math.random() * GENDERS.length)]!;
      }
    }
    start(chosen, shown, rules, cast);
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <TeamsField teams={teams} onChange={(on) => setRules({ ...rules, teams: on })} />

      <fieldset className="min-w-0">
        <legend className="mb-3 font-semibold">Players</legend>
        <SeatList teams={teams}>
          {(color) => {
            const { label } = PLAYER_STYLE[color];
            const playing = seats[color] !== 'none';
            return (
              <li
                className={`flex flex-wrap items-center gap-2 py-1 transition-opacity duration-300 ${playing ? '' : 'opacity-60'}`}
              >
                <span className="flex w-23 shrink-0 items-center gap-2.5 font-semibold">
                  <Badge color={color} />
                  {label}
                </span>
                <select
                  aria-label={`${label} player`}
                  value={seats[color]}
                  onChange={(e) =>
                    setPicked({ ...picked, [color]: e.target.value as Seat | 'none' })
                  }
                  className={`field min-w-0 px-3 py-2.5 ${seats[color] === 'person' ? 'w-28 shrink-0' : 'flex-1'}`}
                >
                  {!teams && <option value="none">Not playing</option>}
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
                    className="field w-0 min-w-0 flex-1 animate-fade px-3 py-2.5 placeholder:text-muted"
                  />
                )}
                {seats[color] === 'person' && (
                  <div className="w-full animate-fade pl-25">
                    <GenderField
                      label={`${label} is a`}
                      name={`gender-${color}`}
                      value={genders[color]}
                      onChange={(gender) => setGenders({ ...genders, [color]: gender })}
                    />
                  </div>
                )}
              </li>
            );
          }}
        </SeatList>
        <p className="mt-3 text-sm text-muted">
          Men get actresses in their yard, and women get actors. Each capture brings a new star.
        </p>
      </fieldset>

      <Expander title="Rules" summary={rulesSummary(rules)}>
        <RulesFields rules={rules} onChange={setRules} />
      </Expander>

      {/* Stays in reach on screens too short for the whole form. */}
      <div className="sticky bottom-3 z-10">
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
