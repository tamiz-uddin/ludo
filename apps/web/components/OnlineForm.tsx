'use client';

import { DEFAULT_RULES } from '@ludo/engine';
import type { Rules } from '@ludo/engine';
import { CODE_LENGTH } from '@ludo/protocol';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useOnline } from '../lib/online.ts';
import { RulesFields } from './RulesFields.tsx';

const FIELD = 'w-full rounded-md border border-line bg-panel px-3 py-2.5 placeholder:text-muted';

export function OnlineForm({ invite }: { invite: string }) {
  const busy = useOnline((s) => s.busy);
  const create = useOnline((s) => s.create);
  const join = useOnline((s) => s.join);
  const quick = useOnline((s) => s.quick);
  const [name, setName] = useState('');
  const [code, setCode] = useState(invite);
  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES });

  const named = name.trim() !== '';

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    if (named && code.trim() && !busy) void join(code, name);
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
        />
        <span className="mt-1.5 block text-sm text-muted">
          Other players see this. A nickname is fine.
        </span>
      </label>

      {!invite && (
        <div>
          <button
            type="button"
            disabled={!named || busy}
            onClick={() => void quick(name)}
            className="w-full rounded-lg bg-cream py-3.5 text-lg font-bold text-panel disabled:opacity-40"
          >
            Quick match
          </button>
          <p className="mt-1.5 text-sm text-muted">Play whoever else is online now.</p>
        </div>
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
            className="shrink-0 rounded-lg border-2 border-cream px-5 font-bold disabled:opacity-40"
          >
            Join room
          </button>
        </div>
      </form>

      {!invite && (
        <div className="space-y-5 border-t border-line pt-6">
          <RulesFields rules={rules} onChange={setRules} />
          <button
            type="button"
            disabled={!named || busy}
            onClick={() => void create(name, rules)}
            className="w-full rounded-lg border-2 border-cream py-3 text-lg font-bold disabled:opacity-40"
          >
            Create a room
          </button>
        </div>
      )}
    </div>
  );
}
