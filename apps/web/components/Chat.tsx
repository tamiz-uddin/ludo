'use client';

import type { Color } from '@ludo/engine';
import { LONGEST_MESSAGE, REACTIONS } from '@ludo/protocol';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useChat, voiceOf } from '../lib/chat.ts';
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

/** What a player just said, next to their name. */
export function ChatBubble({ color }: { color: Color }) {
  const bubble = useChat((s) => s.bubbles[color]);
  if (!bubble) return null;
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
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Not returned, because some browsers give a promise here and React would call it to clean up.
    void end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);
  const heard = messages.filter((message) => !muted.includes(voiceOf(message)));
  if (heard.length === 0) return <p className="py-3 text-sm text-muted">No messages yet.</p>;
  return (
    <ul className="space-y-1.5 py-1 select-text">
      {heard.map((message) => (
        <li key={message.id} className="leading-snug [overflow-wrap:anywhere]">
          <span className="font-semibold" style={{ color: PLAYER_STYLE[message.color].hex }}>
            {message.color === me ? 'You' : message.name}
          </span>{' '}
          {message.text}
        </li>
      ))}
      <li ref={end} aria-hidden />
    </ul>
  );
}

/** Lets this device stop hearing someone. They are not told. */
function Mute() {
  const seats = useOnline((s) => s.room?.seats);
  const me = useOnline((s) => s.me);
  const muted = useChat((s) => s.muted);
  const others = (seats ?? []).filter((seat) => seat.bot === null && seat.color !== me);
  if (others.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {others.map((seat) => {
        const isMuted = muted.includes(voiceOf(seat));
        return (
          <button
            key={seat.color}
            type="button"
            onClick={() => useChat.getState().toggleMuted(voiceOf(seat))}
            className="key-quiet max-w-full truncate px-2.5 py-1.5 text-xs"
          >
            {isMuted ? 'Unmute' : 'Mute'} {seat.name}
          </button>
        );
      })}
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
          className="field min-w-0 flex-1 px-3 py-2.5 text-base placeholder:text-muted"
        />
        <button type="submit" disabled={!connected || !text.trim()} className="key shrink-0 px-4">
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
  const last = useChat((s) => s.messages.at(-1));
  const muted = useChat((s) => s.muted);
  const me = useOnline((s) => s.me);
  if (!inRoom) return null;
  const close = () => useChat.getState().setOpen(false);
  const news = last && last.color !== me && !muted.includes(voiceOf(last)) ? `${last.name}: ${last.text}` : '';
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {news}
      </p>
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
          <div className="min-h-10 flex-1 overflow-y-auto overscroll-contain">
            <Log />
          </div>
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
