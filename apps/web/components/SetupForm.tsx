'use client';

import { LEVELS } from '@ludo/ai';
import { COLORS, DEFAULT_RULES, perColor } from '@ludo/engine';
import type { Color, Rules } from '@ludo/engine';
import { randomName } from '@ludo/protocol';
import type { PhotoPreference } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { LEVEL_LABEL, PLAYER_STYLE } from '../lib/players.ts';
import type { Names, PhotoPrefs, Seat, Seats } from '../lib/players.ts';
import { saveName, savePhotoPreference, savedName, savedPhotoPreference } from '../lib/profile.ts';
import { DEFAULT_PHOTO_PREFS, useGame } from '../lib/store.ts';
import { Badge } from './Badge.tsx';
import { Expander } from './Expander.tsx';
import { GameTypeField } from './GameTypeField.tsx';
import type { GameType } from './GameTypeField.tsx';
import { ModeField } from './ModeField.tsx';
import { PhotoField } from './PhotoField.tsx';
import { RulesFields, rulesSummary } from './RulesFields.tsx';
import type { Table } from './HomeBoard.tsx';
import { SeatList } from './SeatList.tsx';

type Pick = Seat | 'none';

/** Six players are only for online rooms. */
const TYPES: readonly GameType[] = ['four', 'teams'];

export function SetupForm({ onTable, active = true }: { onTable: (table: Table) => void; active?: boolean }) {
  const start = useGame((s) => s.start);
  const [picked, setPicked] = useState<Record<Color, Pick>>(() => ({
    ...perColor((): Pick => 'none'),
    red: 'person',
    yellow: 'medium',
  }));
  const [names, setNames] = useState<Names>(() => perColor(() => ''));
  const [photoPrefs, setPhotoPrefs] = useState<PhotoPrefs>(DEFAULT_PHOTO_PREFS);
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
    setPhotoPrefs((chosen) => ({ ...chosen, [COLORS[0]!]: savedPhotoPreference() ?? chosen[COLORS[0]!] }));
  }, []);

  // Both forms stay mounted; when this one comes back, pick up the name and
  // photo choice the online form may have saved meanwhile.
  useEffect(() => {
    if (!active) return;
    const saved = savedName();
    if (saved) {
      setNames((typed) => {
        const first = COLORS.find((color) => picked[color] === 'person') ?? COLORS[0]!;
        return typed[first] === saved ? typed : { ...typed, [first]: saved };
      });
    }
    const preference = savedPhotoPreference();
    if (preference) {
      setPhotoPrefs((chosen) => {
        const first = COLORS.find((color) => picked[color] === 'person') ?? COLORS[0]!;
        return chosen[first] === preference ? chosen : { ...chosen, [first]: preference };
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });
  const { teams } = rules;
  // Two against two needs everyone, so bots take the seats left over.
  const seats = perColor((c) => (teams && picked[c] === 'none' ? 'medium' : picked[c]));

  const colors = COLORS.filter((c) => seats[c] !== 'none');
  const people = colors.filter((c) => seats[c] === 'person');
  const typed = people.map((c) => names[c].trim().toLowerCase()).filter(Boolean);
  const duplicate = typed.find((name, i) => typed.indexOf(name) !== i);
  const ready = colors.length >= 2 && !duplicate;
  const owner = colors.find((c) => seats[c] === 'person');

  useEffect(() => {
    if (!active) return; // The hidden form must not fight the visible one for the board.
    const playing = COLORS.filter((color) => teams || picked[color] !== 'none');
    onTable({ size: 4, photoPrefs: Object.fromEntries(playing.map((c) => [c, photoPrefs[c]])) });
  }, [active, onTable, picked, teams, photoPrefs]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const chosen: Seats = {};
    const shown = { ...names };
    const cast = { ...photoPrefs };
    for (const color of colors) {
      chosen[color] = seats[color] as Seat;
      shown[color] = names[color].trim() || randomName(Object.values(shown));
      if (seats[color] !== 'person') {
        // Bots get actresses or actors at random; people choose for themselves.
        const botPhotos: PhotoPreference[] = ['actresses', 'actors'];
        cast[color] = botPhotos[Math.floor(Math.random() * botPhotos.length)]!;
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
      <ModeField rules={rules} onChange={setRules} />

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
                  className={`field min-h-11 min-w-0 px-3 py-2.5 ${seats[color] === 'person' ? 'w-28 grow min-[23rem]:grow-0' : 'flex-1'}`}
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
                    className="field ml-25 min-h-11 w-[calc(100%-6.25rem)] animate-fade px-3 py-2.5 placeholder:text-muted min-[23rem]:ml-0 min-[23rem]:w-0 min-[23rem]:min-w-0 min-[23rem]:flex-1"
                  />
                )}
                {seats[color] === 'person' && (
                  <div className="w-full animate-fade pl-25 @min-[34rem]:w-64 @min-[34rem]:pl-0">
                    <PhotoField
                      ariaLabel={`${label} yard photos`}
                      name={`photos-${color}`}
                      value={photoPrefs[color]}
                      onChange={(photos) => {
                        setPhotoPrefs({ ...photoPrefs, [color]: photos });
                        if (color === owner) savePhotoPreference(photos);
                      }}
                    />
                  </div>
                )}
              </li>
            );
          }}
        </SeatList>
        <p className="mt-3 text-sm text-muted">
          Each person sharing this device chooses their own yard photos; bots get actresses or
          actors at random. Each capture brings a new star.
        </p>
        {duplicate && (
          <p role="alert" className="mt-2 text-sm text-brass">
            Two players are both called “{names[people.find((c) => names[c].trim().toLowerCase() === duplicate)!].trim()}”.
            Give each person a different name so turns and chat stay clear.
          </p>
        )}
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
        {!ready && (
          <p className="mt-2 text-sm text-muted">
            {duplicate ? 'Change one of the duplicate names to start.' : 'Choose at least two players to start.'}
          </p>
        )}
      </div>
    </form>
  );
}
