'use client';

import { LEVELS } from '@ludo/ai';
import { COLORS, DEFAULT_RULES, perColor } from '@ludo/engine';
import type { Color, Rules } from '@ludo/engine';
import { GENDERS, randomName } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import type { Genders, Names, Seat, Seats } from '../lib/players.ts';
import { saveGender, saveName, savedGender, savedName } from '../lib/profile.ts';
import { DEFAULT_GENDERS, useGame } from '../lib/store.ts';
import { Badge } from './Badge.tsx';
import { Expander } from './Expander.tsx';
import { GameTypeField } from './GameTypeField.tsx';
import type { GameType } from './GameTypeField.tsx';
import { GenderField } from './GenderField.tsx';
import { RulesFields, rulesSummary } from './RulesFields.tsx';
import type { Table } from './HomeBoard.tsx';
import { SeatList } from './SeatList.tsx';

type Pick = Seat | 'none';

/** Six players are only for online rooms. */
const TYPES: readonly GameType[] = ['four', 'teams'];

export function SetupForm({ onTable }: { onTable: (table: Table) => void }) {
  const start = useGame((s) => s.start);
  const [picked, setPicked] = useState<Record<Color, Pick>>(() => ({
    ...perColor((): Pick => 'none'),
    red: 'person',
    yellow: 'medium',
  }));
  const [names, setNames] = useState<Names>(() => perColor(() => ''));
  const [genders, setGenders] = useState<Genders>(DEFAULT_GENDERS);
  // After the first render, because the server knows neither what is saved nor the random names.
  useEffect(() => {
    // The first seat is the owner's until they change it.
    const fresh = [savedName() || randomName()];
    while (fresh.length < COLORS.length) fresh.push(randomName(fresh));
    setNames((typed) => {
      const filled = { ...typed };
      COLORS.forEach((color, i) => (filled[color] ||= fresh[i]!));
      return filled;
    });
    setGenders((chosen) => ({ ...chosen, [COLORS[0]!]: savedGender() ?? chosen[COLORS[0]!] }));
  }, []);

  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });
  const { teams } = rules;
  // Two against two needs everyone, so bots take the seats left over.
  const seats = perColor((c) => (teams && picked[c] === 'none' ? 'medium' : picked[c]));

  const colors = COLORS.filter((c) => seats[c] !== 'none');
  const ready = colors.length >= 2;
  const owner = colors.find((c) => seats[c] === 'person');

  useEffect(() => {
    const playing = COLORS.filter((color) => teams || picked[color] !== 'none');
    onTable({ size: 4, genders: Object.fromEntries(playing.map((c) => [c, genders[c]])) });
  }, [onTable, picked, teams, genders]);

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
      <GameTypeField
        types={TYPES}
        value={teams ? 'teams' : 'four'}
        onChange={(type) => setRules({ ...rules, teams: type === 'teams' })}
      />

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
                    setPicked({ ...picked, [color]: e.target.value as Pick })
                  }
                  className={`field min-w-0 px-3 py-2.5 ${seats[color] === 'person' ? 'w-28 grow min-[23rem]:grow-0' : 'flex-1'}`}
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
                    onChange={(e) => {
                      setNames({ ...names, [color]: e.target.value });
                      // Guests share the device, so only the first person's choices are kept.
                      if (color === owner) saveName(e.target.value);
                    }}
                    onFocus={(e) => e.target.select()}
                    // On the narrowest phones the name goes on a line of its own, below the seat.
                    className="field ml-25 w-[calc(100%-6.25rem)] animate-fade px-3 py-2.5 placeholder:text-muted min-[23rem]:ml-0 min-[23rem]:w-0 min-[23rem]:min-w-0 min-[23rem]:flex-1"
                  />
                )}
                {seats[color] === 'person' && (
                  <div className="w-full animate-fade pl-25 @min-[30rem]:w-42 @min-[30rem]:pl-0">
                    <GenderField
                      label={`${label} is a`}
                      name={`gender-${color}`}
                      value={genders[color]}
                      onChange={(gender) => {
                        setGenders({ ...genders, [color]: gender });
                        if (color === owner) saveGender(gender);
                      }}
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
      <div className="sticky bottom-0 z-10 -mx-4 -mt-3 -mb-4 rounded-b-2xl bg-linear-to-t from-[#0b2523] from-70% to-transparent px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] seated:-mx-6 seated:-mb-6 seated:px-6 seated:pb-6">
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
