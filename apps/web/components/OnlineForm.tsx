'use client';

import { DEFAULT_RULES } from '@ludo/engine';
import type { Rules } from '@ludo/engine';
import { CODE_LENGTH, randomName } from '@ludo/protocol';
import type { Gender } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useOnline } from '../lib/online.ts';
import { saveGender, saveName, savedGender, savedName } from '../lib/profile.ts';
import { Expander } from './Expander.tsx';
import { GenderField } from './GenderField.tsx';
import { PublicRooms } from './PublicRooms.tsx';
import { RulesFields, rulesSummary } from './RulesFields.tsx';
import { TeamsField } from './TeamsField.tsx';

const FIELD = 'field w-full px-3 py-2.5 placeholder:text-muted';

export function OnlineForm({ invite }: { invite: string }) {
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
  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });
  const [listed, setListed] = useState(false);

  const named = name.trim() !== '';

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    if (named && code.trim() && !busy) void join(code, name, gender);
  }

  return (
    <div className="space-y-5">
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
        <span className="mt-1.5 block text-sm text-muted">
          Other players see this. A nickname is fine.
        </span>
      </label>

      <div>
        <GenderField
          label="You are a"
          name="gender"
          value={gender}
          onChange={(chosen) => {
            setGender(chosen);
            saveGender(chosen);
          }}
        />
        <p className="mt-1.5 text-sm text-muted">
          Men get actresses in their yard, and women get actors. Each capture brings a new star.
        </p>
      </div>

      {!invite && (
        <div className="space-y-3">
          <TeamsField
            teams={rules.teams}
            onChange={(teams) => setRules({ ...rules, teams })}
          />
          <button
            type="button"
            disabled={!named || busy}
            onClick={() => void quick(name, gender, rules.teams)}
            className="key w-full py-3.5 text-lg"
          >
            Quick match
          </button>
          <button
            type="button"
            disabled={!named || busy}
            onClick={() => void create(name, gender, rules, listed)}
            className="key-quiet w-full py-3 text-lg"
          >
            Create a room
          </button>
          <p className="text-sm text-muted">
            Quick match finds whoever is online now. A room is for playing with friends.
          </p>
          <Expander title="Room settings" summary={`${rulesSummary(rules)}, ${listed ? 'open' : 'private'}`}>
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
