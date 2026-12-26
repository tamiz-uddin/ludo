'use client';

import type { Color } from '@ludo/engine';
import { LONGEST_MESSAGE, REACTIONS } from '@ludo/protocol';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { blockName, blockedNames, isBlocked, unblockName, useChat, voiceOf } from '../lib/chat.ts';
import { useOnline } from '../lib/online.ts';
import { PLAYER_STYLE } from '../lib/players.ts';

const panelId = 'chat';

/** Opens the chat, and counts what came in meanwhile. Shown only in online rooms. */
export function ChatButton({ className }: { className: string }) {
  const inRoom = useOnline((s) => s.room !== null);
  const open = useChat((s) => s.open);
  const unread = useChat((s) => s.unread);
  if (!inRoom) return null;
  return (
    <button
      type="button"
      data-chat-button
      aria-expanded={open}
      aria-controls={panelId}
      onClick={() => useChat.getState().setOpen(!open)}
      className={`relative ${className}`}
    >
      Chat
      {unread > 0 && (
        <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 animate-pop place-items-center rounded-full bg-brass px-1 text-xs font-bold text-panel tabular-nums">
          {unread > 9 ? '9+' : unread}
          <span className="sr-only"> new</span>
        </span>
      )}
    </button>
  );
}

/** What a player just said, next to their name. Blocked players get no bubble. */
export function ChatBubble({ color }: { color: Color }) {
  const bubble = useChat((s) => s.bubbles[color]);
  const name = useOnline((s) => s.room?.seats.find((seat) => seat.color === color)?.name);
  const muted = useChat((s) => s.muted);
  if (!bubble) return null;
  if (name && (isBlocked(name) || muted.includes(voiceOf({ color, name })))) return null;
  return (
    <span
      key={bubble.id}
      className={`pointer-events-none absolute top-[calc(100%-0.6rem)] left-2 z-20 w-max max-w-[calc(100%+1rem)] origin-top-left animate-pop rounded-xl bg-cream text-panel shadow-xl ${bubble.isReaction ? 'px-2 py-0.5 text-3xl' : 'line-clamp-3 px-3 py-1.5 text-sm leading-snug font-semibold [overflow-wrap:anywhere]'}`}
    >
      {bubble.text}
    </span>
  );
}

function Log() {
  const messages = useChat((s) => s.messages);
  const muted = useChat((s) => s.muted);
  const me = useOnline((s) => s.me);
  const [reported, setReported] = useState<readonly number[]>([]);
  const [, setBlockedTick] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const heard = messages.filter(
    (message) => !muted.includes(voiceOf(message)) && !isBlocked(message.name),
  );

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const last = heard.at(-1);
    // Follow new messages only if the reader is already near the bottom (or
    // just sent one); never yank them away from what they are reading.
    if (nearBottom.current || last?.color === me) {
      element.scrollTop = element.scrollHeight;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  return (
    <div
      ref={box}
      onScroll={(event) => {
        const element = event.currentTarget;
        nearBottom.current =
          element.scrollHeight - element.scrollTop - element.clientHeight < 80;
      }}
      tabIndex={0}
      className="min-h-10 flex-1 overflow-y-auto overscroll-contain"
    >
      {heard.length === 0 ? (
        <p className="py-3 text-sm text-muted">No messages yet.</p>
      ) : (
        <ul role="log" aria-label="Chat messages" className="space-y-1.5 py-1 select-text">
          {heard.map((message) => (
            <li key={message.id} className="leading-snug [overflow-wrap:anywhere]">
              <span className="font-semibold" style={{ color: PLAYER_STYLE[message.color].hex }}>
                {message.color === me ? 'You' : message.name}
              </span>{' '}
              {message.text}
              {message.color !== me && (
                <span className="ml-1 inline-flex align-middle">
                  <button
                    type="button"
                    disabled={reported.includes(message.id)}
                    aria-label={`Report ${message.name}`}
                    onClick={() => {
                      void useOnline.getState().report(message.color);
                      setReported((done) => [...done, message.id]);
                    }}
                    className="min-h-11 px-2 text-xs text-muted underline underline-offset-2 hover:text-cream disabled:no-underline"
                  >
                    {reported.includes(message.id) ? 'Reported' : 'Report'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Block ${message.name}`}
                    onClick={() => {
                      blockName(message.name);
                      setBlockedTick((tick) => tick + 1);
                    }}
                    className="min-h-11 px-2 text-xs text-muted underline underline-offset-2 hover:text-cream"
                  >
                    Block
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Lets this device stop hearing someone. They are not told. */
function Mute() {
  const seats = useOnline((s) => s.room?.seats);
  const me = useOnline((s) => s.me);
  const muted = useChat((s) => s.muted);
  const [, setBlockedTick] = useState(0);
  const others = (seats ?? []).filter((seat) => seat.bot === null && seat.color !== me);
  const blocked = blockedNames();
  if (others.length === 0 && blocked.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {others.map((seat) => {
        const isMuted = muted.includes(voiceOf(seat));
        return (
          <button
            key={seat.color}
            type="button"
            onClick={() => useChat.getState().toggleMuted(voiceOf(seat))}
            className="key-quiet min-h-11 max-w-full truncate px-2.5 py-1.5 text-xs"
          >
            {isMuted ? 'Unmute' : 'Mute'} {seat.name}
          </button>
        );
      })}
      {blocked.map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => {
            unblockName(name);
            setBlockedTick((tick) => tick + 1);
          }}
          className="key-quiet min-h-11 max-w-full truncate px-2.5 py-1.5 text-xs"
        >
          Unblock {name}
        </button>
      ))}
    </div>
  );
}

function Compose() {
  const connected = useOnline((s) => s.connected);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // On a phone this would bring up the keyboard, which hides the reactions.
    if (window.matchMedia('(pointer: fine)').matches) field.current?.focus();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const said = text.trim();
    if (!said) return;
    setText('');
    const refusal = await useOnline.getState().say(said);
    setProblem(refusal);
    // Give the words back, unless they have begun something else.
    if (refusal) setText((typed) => typed || said);
  }

  return (
    <>
      <div role="group" aria-label="Reactions" className="grid grid-cols-8 gap-1">
        {REACTIONS.map((reaction) => (
          <button
            key={reaction}
            type="button"
            disabled={!connected}
            aria-label={`React ${reaction}`}
            onClick={() => void useOnline.getState().react(reaction).then(setProblem)}
            className="grid min-h-11 place-items-center rounded-lg text-2xl transition-transform hover:bg-white/10 active:scale-90 disabled:opacity-40"
          >
            {reaction}
          </button>
        ))}
      </div>
      <form onSubmit={(event) => void submit(event)} className="flex gap-2">
        <input
          ref={field}
          type="text"
          aria-label="Message"
          placeholder="Message"
          maxLength={LONGEST_MESSAGE}
          autoComplete="off"
          enterKeyHint="send"
          value={text}
          onChange={(event) => setText(event.target.value)}
          // Any smaller and iPhones zoom the page in.
          className="field min-h-11 min-w-0 flex-1 px-3 py-2.5 text-base placeholder:text-muted"
        />
        <button
          type="submit"
          disabled={!connected || !text.trim()}
          className="key min-h-11 shrink-0 px-4"
        >
          Send
        </button>
      </form>
      {problem && (
        <p role="alert" className="text-sm text-brass">
          {problem}
        </p>
      )}
    </>
  );
}

/** The conversation. It stays open during play, along the bottom of a phone or in a corner. */
export function ChatPanel() {
  const inRoom = useOnline((s) => s.room !== null);
  const watching = useOnline((s) => s.watching);
  const open = useChat((s) => s.open);
  const strangers = useOnline((s) => (s.room ? s.room.isPublic || s.room.listed : false));
  if (!inRoom) return null;
  const close = () => {
    useChat.getState().setOpen(false);
    // Put focus back on the Chat button that opened this, not on the board.
    requestAnimationFrame(() => {
      const buttons = document.querySelectorAll<HTMLButtonElement>('[data-chat-button]');
      const visible = [...buttons].find((button) => button.offsetParent !== null);
      (visible ?? buttons[0])?.focus();
    });
  };
  return (
    <>
      {open && (
        <section
          id={panelId}
          aria-label="Chat"
          // The game listens for keys too, and should not hear these.
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Escape') close();
          }}
          className="surface fixed inset-x-0 bottom-0 z-40 flex max-h-[min(24rem,60dvh)] animate-rise flex-col gap-2.5 rounded-t-2xl px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-3 sm:bottom-3 sm:w-88 sm:rounded-2xl short:max-h-[calc(100dvh-1.5rem)]"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Chat</h2>
            <button
              type="button"
              aria-label="Close chat"
              onClick={close}
              className="-mr-2.5 grid size-11 place-items-center rounded-xl text-muted transition-colors hover:text-cream"
            >
              <svg aria-hidden viewBox="0 0 20 20" className="size-5 stroke-current stroke-2" strokeLinecap="round">
                <path d="m4 4 12 12M16 4 4 16" />
              </svg>
            </button>
          </div>
          {strangers && (
            <p className="text-sm text-muted">
              Strangers can read this chat. Do not share personal details; use Report or Block if
              someone misbehaves.
            </p>
          )}
          <Log />
          <Mute />
          {watching ? (
            <p className="text-sm text-muted">Only players can write.</p>
          ) : (
            <Compose />
          )}
        </section>
      )}
    </>
  );
}
