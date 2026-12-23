'use client';

import { DEFAULT_RULES } from '@ludo/engine';
import type { Rules } from '@ludo/engine';
import { CODE_LENGTH, randomName } from '@ludo/protocol';
import type { Gender } from '@ludo/protocol';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useOnline } from '../lib/online.ts';
import { GenderField } from './GenderField.tsx';
import { PublicRooms } from './PublicRooms.tsx';
import { RulesFields } from './RulesFields.tsx';

const FIELD = 'field w-full px-3 py-2.5 placeholder:text-muted';

export function OnlineForm({ invite }: { invite: string }) {
  const busy = useOnline((s) => s.busy);
  const create = useOnline((s) => s.create);
  const join = useOnline((s) => s.join);
  const quick = useOnline((s) => s.quick);
  const watch = useOnline((s) => s.watch);
  const [name, setName] = useState('');
  // After the first render, because the server cannot know which name will be picked.
  useEffect(() => setName((typed) => typed || randomName()), []);
  const [gender, setGender] = useState<Gender>('man');
  const [code, setCode] = useState(invite);
  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });
  const [listed, setListed] = useState(false);

  const named = name.trim() !== '';

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    if (named && code.trim() && !busy) void join(code, name, gender);
  }

  return (
    <div className="space-y-7">
      <label className="block">
        <span className="mb-2 block font-semibold">Your name</span>
        <input
          type="text"
          className={FIELD}
          maxLength={16}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        <span className="mt-1.5 block text-sm text-muted">
          Other players see this. A nickname is fine.
        </span>
      </label>

      <div>
        <GenderField label="You are a" name="gender" value={gender} onChange={setGender} />
        <p className="mt-1.5 text-sm text-muted">
          Men get actresses in their yard, and women get actors. Each capture brings a new star from
          the next country.
        </p>
      </div>

      {!invite && (
        <div>
          <button
            type="button"
            disabled={!named || busy}
            onClick={() => void quick(name, gender)}
            className="key w-full py-3.5 text-lg"
          >
            Quick match
          </button>
          <p className="mt-3 text-sm text-muted">Play whoever else is online now.</p>
        </div>
      )}

      {!invite && (
        <PublicRooms
          canJoin={named && !busy}
          canWatch={!busy}
          onJoin={(room) => void join(room.code, name, gender)}
          onWatch={(match) => void watch(match.code)}
        />
      )}

      <form onSubmit={submitJoin} className={invite ? '' : 'border-t border-line pt-6'}>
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
            className="key-quiet shrink-0 px-5"
          >
            Join room
          </button>
        </div>
      </form>

      {!invite && (
        <div className="space-y-5 border-t border-line pt-6">
          <RulesFields rules={rules} onChange={setRules} />
          <label className="flex cursor-pointer items-center justify-between gap-3">
            Show in open rooms, so anyone can join or watch
            <input
              type="checkbox"
              className="switch"
              checked={listed}
              onChange={(e) => setListed(e.target.checked)}
            />
          </label>
          <button
            type="button"
            disabled={!named || busy}
            onClick={() => void create(name, gender, rules, listed)}
            className="key-quiet w-full py-3 text-lg"
          >
            Create a room
          </button>
        </div>
      )}
    </div>
  );
}
