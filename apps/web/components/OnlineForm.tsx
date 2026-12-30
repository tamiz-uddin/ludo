'use client';

import { BOARDS } from '@ludo/engine';
import type { BoardSize, Rules } from '@ludo/engine';
import { CODE_ALPHABET, CODE_LENGTH, randomName } from '@ludo/protocol';
import type { PhotoPreference, RoomSummary } from '@ludo/protocol';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useOnline } from '../lib/online.ts';
import { saveName, savePhotoPreference, savedName, savedPhotoPreference } from '../lib/profile.ts';
import { Expander } from './Expander.tsx';
import { GameTypeField } from './GameTypeField.tsx';
import type { GameType } from './GameTypeField.tsx';
import type { Table } from './HomeBoard.tsx';
import { LengthField } from './LengthField.tsx';
import { ModeField } from './ModeField.tsx';
import { PhotoField } from './PhotoField.tsx';
import { PublicRooms } from './PublicRooms.tsx';
import { RulesFields, STANDARD_RULES, rulesDescription, rulesSummary } from './RulesFields.tsx';
import { Segmented } from './Segmented.tsx';

const FIELD = 'field min-h-11 w-full px-3 py-2.5 placeholder:text-muted';

/** Pull a room code out of a pasted invite link, or tidy a typed one. */
export function extractCode(input: string): string {
  const text = input.trim();
  try {
    const fromLink = new URL(text).searchParams.get('room');
    if (fromLink) return fromLink.trim().toUpperCase().slice(0, CODE_LENGTH);
  } catch {
    // Not a link; fall through to looking for a code in the text.
  }
  const found = text.toUpperCase().match(new RegExp(`[${CODE_ALPHABET}]{${CODE_LENGTH}}`));
  if (found && (text.length > CODE_LENGTH || /[^A-Za-z0-9]/.test(text))) return found[0];
  return text.toUpperCase().replace(/\s+/g, '');
}

const isValidCode = (code: string) =>
  code.length === CODE_LENGTH && [...code].every((letter) => CODE_ALPHABET.includes(letter));

function Summary({ summary }: { summary: RoomSummary }) {
  const { board, teams } = summary;
  const length =
    board === 6
      ? summary.rules.tokensToFinish === 4
        ? 'Long game, 4 tokens'
        : 'Short game, 2 tokens'
      : null;
  return (
    <div className="field mt-3 rounded-xl px-3 py-2.5 text-sm" aria-live="polite">
      <p className="font-semibold">
        Room {summary.code}, hosted by {summary.hostName}
      </p>
      <p className="mt-0.5 text-muted">
        {[
          teams ? '2 vs 2' : `${board} players`,
          `${summary.seatsTaken} of ${summary.seatsTotal} seats taken`,
          summary.phase === 'playing' && 'Match in progress',
          summary.phase === 'over' && 'Match finished',
          summary.listed && 'Open room',
          length,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className="mt-0.5 text-muted">{rulesDescription(summary.rules, board)}</p>
    </div>
  );
}

export function OnlineForm({
  invite,
  onTable,
  active = true,
}: {
  invite: string;
  onTable: (table: Table) => void;
  active?: boolean;
}) {
  const busy = useOnline((s) => s.busy);
  const create = useOnline((s) => s.create);
  const join = useOnline((s) => s.join);
  const quick = useOnline((s) => s.quick);
  const watch = useOnline((s) => s.watch);
  const [name, setName] = useState('');
  // Actresses by default, as before; a saved choice (including a migrated
  // legacy one) wins, and "No photos" is right there in the control.
  const [photos, setPhotos] = useState<PhotoPreference>('actresses');
  // After the first render, because the server knows neither what is saved nor the random name.
  useEffect(() => {
    setName((typed) => typed || savedName() || randomName());
    setPhotos((chosen) => savedPhotoPreference() ?? chosen);
  }, []);
  // Both forms stay mounted; when this one comes back, pick up the name and
  // photo choice the local form may have saved meanwhile.
  useEffect(() => {
    if (!active) return;
    const saved = savedName();
    if (saved) setName((typed) => (typed === saved ? typed : saved));
    const preference = savedPhotoPreference();
    if (preference) setPhotos((chosen) => (chosen === preference ? chosen : preference));
  }, [active]);

  const [code, setCode] = useState(() => extractCode(invite));
  const [type, setType] = useState<GameType>('four');
  const board: BoardSize = type === 'six' ? 6 : 4;
  const teams = type === 'teams';
  const [allRules, setAllRules] = useState(STANDARD_RULES);
  const rules: Rules = { ...allRules[board], teams };
  const setRules = (next: Rules) => setAllRules({ ...allRules, [board]: next });
  const [listed, setListed] = useState(false);
  const [quickLength, setQuickLength] = useState<'short' | 'long'>('short');

  const [summary, setSummary] = useState<RoomSummary | null | undefined>(undefined);
  const summaryFor = useRef('');
  useEffect(() => {
    if (!active || !isValidCode(code)) {
      setSummary(undefined);
      summaryFor.current = '';
      return;
    }
    let cancelled = false;
    summaryFor.current = code;
    setSummary(undefined);
    const timer = setTimeout(() => {
      void useOnline
        .getState()
        .roomSummary(code)
        .then((found: RoomSummary | null) => {
          if (!cancelled && summaryFor.current === code) setSummary(found);
        })
        .catch(() => {
          if (!cancelled && summaryFor.current === code) setSummary(null);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, code]);

  // A full table, with the player's own choice in the yard nearest them.
  useEffect(() => {
    if (!active) return; // The hidden form must not fight the visible one for the board.
    const everyone = BOARDS[board].colors.map((c) => [c, c === 'red' ? photos : 'actresses']);
    onTable({ size: board, photoPrefs: Object.fromEntries(everyone) });
  }, [active, onTable, board, photos]);

  const named = name.trim() !== '';
  const codeValid = isValidCode(code);
  const codeProblem =
    code !== '' && !codeValid
      ? `A room code is ${CODE_LENGTH} letters or numbers, like the one in an invite link.`
      : '';
  const nameReason = !named ? 'Enter your name first.' : busy ? 'Working…' : '';

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    if (named && codeValid && !busy) void join(code, name, photos);
  }

  const joinForm = (
    <form onSubmit={submitJoin} className={invite ? '' : 'border-t border-line pt-5'}>
      <h2 className="mb-2 font-semibold">{invite ? 'Join this room' : 'Join with a code'}</h2>
      <label htmlFor="room-code" className="mb-2 block text-sm font-semibold">
        Room code
      </label>
      <div className="flex gap-2">
        <input
          id="room-code"
          type="text"
          className={`${FIELD} font-mono text-lg tracking-widest uppercase`}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={codeProblem ? true : undefined}
          aria-describedby={codeProblem ? 'room-code-problem' : undefined}
          placeholder="Paste a code or invite link"
          value={code}
          onChange={(e) => setCode(extractCode(e.target.value))}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            if (pasted.includes('room=') || pasted.trim().length > CODE_LENGTH) {
              e.preventDefault();
              setCode(extractCode(pasted));
            }
          }}
        />
        <button
          type="submit"
          disabled={!named || !codeValid || busy}
          className={`${invite ? 'key' : 'key-quiet'} min-h-11 shrink-0 px-5`}
        >
          Join room
        </button>
      </div>
      {codeProblem && (
        <p id="room-code-problem" role="alert" className="mt-2 text-sm text-brass">
          {codeProblem}
        </p>
      )}
      {codeValid && summary === undefined && (
        <p role="status" className="mt-2 text-sm text-muted">
          Looking up room {code}…
        </p>
      )}
      {codeValid && summary === null && (
        <p role="status" className="mt-2 text-sm text-muted">
          No room found with code {code}. Check the code, or ask for a fresh invite link.
        </p>
      )}
      {codeValid && summary && <Summary summary={summary} />}
      {(!named || !codeValid) && (
        <p className="mt-2 text-sm text-muted">
          {!named ? 'Enter your name above to join.' : 'Enter the room code to join.'}
        </p>
      )}
    </form>
  );

  return (
    <div className="space-y-5">
      <div>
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
        <div className="mt-3 @min-[30rem]:max-w-sm">
          <PhotoField
            name="photos"
            value={photos}
            onChange={(chosen) => {
              setPhotos(chosen);
              savePhotoPreference(chosen);
            }}
          />
        </div>
        <p className="mt-2 text-sm text-muted">
          Room members see your yard photos, and each capture brings a new star. Bots get actresses
          or actors at random.
        </p>
        <div className="field mt-3 rounded-xl px-3 py-2.5 text-sm text-muted">
          <p>
            Before you play online: your name is public on the leaderboard (a nickname is fine),
            leaving a match early counts as a loss, and strangers in quick or open rooms can chat
            with you.
            {(invite ? (summary?.rules.livelyDice ?? true) : true) &&
              ' Lively dice are on: a capturing roll is likelier than on even dice, most of all for a player who is behind, and so is a six after a long wait.'}
          </p>
        </div>
      </div>

      {invite ? (
        <div className="sticky bottom-2 z-10">{joinForm}</div>
      ) : (
        <>
          <GameTypeField value={type} onChange={setType} name="online-game-type" />

          <section aria-labelledby="quick-heading" className="space-y-3">
            <h2 id="quick-heading" className="font-semibold">
              Quick match
            </h2>
            <p className="text-sm text-muted">
              Play whoever is online now, with the classic rules
              {teams ? ' for 2 vs 2' : board === 6 ? ' on the six-player board' : ''}: lively dice,
              pairs, and three sixes lose the turn. Create a room below for other modes and rules.
            </p>
            {board === 6 && (
              <div>
                <Segmented
                  label="Quick match length"
                  visibleLabel
                  name="quick-length"
                  options={[
                    { value: 'short', label: 'Short game' },
                    { value: 'long', label: 'Long game' },
                  ] as const}
                  value={quickLength}
                  onChange={setQuickLength}
                />
                <p className="mt-1.5 text-sm text-muted">
                  {quickLength === 'long'
                    ? 'Four tokens each; about two hours.'
                    : 'Two tokens each; about 20 minutes.'}
                </p>
              </div>
            )}
            <button
              type="button"
              disabled={!named || busy}
              onClick={() =>
                void quick(name, photos, {
                  board,
                  teams,
                  ...(board === 6
                    ? { tokensToFinish: quickLength === 'long' ? 4 : 2 }
                    : {}),
                })
              }
              className="key sticky bottom-2 z-10 min-h-11 w-full py-3.5 text-lg"
            >
              Quick match
            </button>
            {nameReason && <p className="text-sm text-muted">{nameReason}</p>}
          </section>

          <section aria-labelledby="create-heading" className="space-y-3 border-t border-line pt-5">
            <h2 id="create-heading" className="font-semibold">
              Create a room
            </h2>
            <p className="text-sm text-muted">
              A room for friends, with your own rules.
              {board === 6 && ' Six players have their own board, and two or more can start.'}
            </p>
            <ModeField rules={rules} onChange={setRules} name="room-mode" />
            <Expander
              title="Room settings"
              summary={`${rulesSummary(rules, board)}, ${listed ? 'open' : 'private'}`}
            >
              {board === 6 && <LengthField rules={rules} onChange={setRules} name="room-length" />}
              <RulesFields rules={rules} onChange={setRules} />
              <label className="mt-2 flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t border-line pt-3">
                <span>
                  Show in open rooms
                  <span className="block text-sm text-muted">
                    Anyone can find it, join, or watch, and strangers can chat.
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="switch shrink-0"
                  checked={listed}
                  onChange={(e) => setListed(e.target.checked)}
                />
              </label>
            </Expander>
            <button
              type="button"
              disabled={!named || busy}
              onClick={() => void create(name, photos, rules, { board, listed })}
              className="key-quiet min-h-11 w-full py-3.5 text-lg"
            >
              Create a room
            </button>
            {nameReason && <p className="text-sm text-muted">{nameReason}</p>}
          </section>

          {joinForm}

          {active && (
            <PublicRooms
              canJoin={named && !busy}
              canWatch={!busy}
              onJoin={(room) => void join(room.code, name, photos)}
              onWatch={(match) => void watch(match.code)}
            />
          )}
        </>
      )}
    </div>
  );
}
