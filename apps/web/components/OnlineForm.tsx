'use client';

import { BOARDS } from '@ludo/engine';
import type { BoardSize, Rules } from '@ludo/engine';
import { CODE_LENGTH, randomName } from '@ludo/protocol';
import type { Gender } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useOnline } from '../lib/online.ts';
import { saveGender, saveName, savedGender, savedName } from '../lib/profile.ts';
import { Expander } from './Expander.tsx';
import { GameTypeField } from './GameTypeField.tsx';
import type { GameType } from './GameTypeField.tsx';
import { GenderField } from './GenderField.tsx';
import type { Table } from './HomeBoard.tsx';
import { LengthField } from './LengthField.tsx';
import { PublicRooms } from './PublicRooms.tsx';
import { RulesFields, STANDARD_RULES, rulesSummary } from './RulesFields.tsx';

const FIELD = 'field w-full px-3 py-2.5 placeholder:text-muted';

export function OnlineForm({
  invite,
  onTable,
}: {
  invite: string;
  onTable: (table: Table) => void;
}) {
  const busy = useOnline((s) => s.busy);
  const create = useOnline((s) => s.create);
  const join = useOnline((s) => s.join);
  const quick = useOnline((s) => s.quick);
  const watch = useOnline((s) => s.watch);
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('man');
  // After the first render, because the server knows neither what is saved nor the random name.
  useEffect(() => {
    setName((typed) => typed || savedName() || randomName());
    setGender((chosen) => savedGender() ?? chosen);
  }, []);
  const [code, setCode] = useState(invite);
  const [type, setType] = useState<GameType>('four');
  const board: BoardSize = type === 'six' ? 6 : 4;
  const teams = type === 'teams';
  const [allRules, setAllRules] = useState(STANDARD_RULES);
  const rules: Rules = { ...allRules[board], teams };
  const setRules = (next: Rules) => setAllRules({ ...allRules, [board]: next });
  const [listed, setListed] = useState(false);

  // A full table, with the player's own choice in the yard nearest them.
  useEffect(() => {
    const everyone = BOARDS[board].colors.map((c) => [c, c === 'red' ? gender : 'man']);
    onTable({ size: board, genders: Object.fromEntries(everyone) });
  }, [onTable, board, gender]);

  const named = name.trim() !== '';

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    if (named && code.trim() && !busy) void join(code, name, gender);
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="grid gap-x-4 gap-y-3 @min-[30rem]:grid-cols-[1fr_12rem]">
          <label className="block">
            <span className="mb-2 block font-semibold">Your name</span>
            <input
              type="text"
              className={FIELD}
              maxLength={16}
              autoComplete="off"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                saveName(e.target.value);
              }}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="self-end">
            <GenderField
              label="You are a"
              name="gender"
              value={gender}
              onChange={(chosen) => {
                setGender(chosen);
                saveGender(chosen);
              }}
            />
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          Other players see your name, and a nickname is fine. Men get actresses in their yard, and
          women get actors. Each capture brings a new star.
        </p>
      </div>

      {!invite && (
        <div className="space-y-3">
          <GameTypeField value={type} onChange={setType} />
          <div className="grid gap-3 @min-[30rem]:grid-cols-2">
            <button
              type="button"
              disabled={!named || busy}
              onClick={() => void quick(name, gender, { board, teams })}
              className="key w-full py-3.5 text-lg"
            >
              Quick match
            </button>
            <button
              type="button"
              disabled={!named || busy}
              onClick={() => void create(name, gender, rules, { board, listed })}
              className="key-quiet w-full py-3.5 text-lg"
            >
              Create a room
            </button>
          </div>
          <p className="text-sm text-muted">
            Quick match finds whoever is online now. A room is for playing with friends.
            {board === 6 && ' Six players have their own board, and two or more can start.'}
          </p>
          <Expander title="Room settings" summary={`${rulesSummary(rules, board)}, ${listed ? 'open' : 'private'}`}>
            {board === 6 && <LengthField rules={rules} onChange={setRules} />}
            <RulesFields rules={rules} onChange={setRules} />
            <label className="mt-2 flex cursor-pointer items-center justify-between gap-3 border-t border-line pt-3">
              Show in open rooms, so anyone can join or watch
              <input
                type="checkbox"
                className="switch"
                checked={listed}
                onChange={(e) => setListed(e.target.checked)}
              />
            </label>
          </Expander>
        </div>
      )}

      <form onSubmit={submitJoin} className={invite ? '' : 'border-t border-line pt-5'}>
        <label htmlFor="room-code" className="mb-2 block font-semibold">
          Room code
        </label>
        <div className="flex gap-2">
          <input
            id="room-code"
            type="text"
            className={`${FIELD} font-mono text-lg tracking-widest uppercase`}
            maxLength={CODE_LENGTH + 2}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button
            type="submit"
            disabled={!named || !code.trim() || busy}
            className={`${invite ? 'key' : 'key-quiet'} shrink-0 px-5`}
          >
            Join room
          </button>
        </div>
      </form>

      {!invite && (
        <PublicRooms
          canJoin={named && !busy}
          canWatch={!busy}
          onJoin={(room) => void join(room.code, name, gender)}
          onWatch={(match) => void watch(match.code)}
        />
      )}
    </div>
  );
}
