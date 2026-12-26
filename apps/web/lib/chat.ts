import type { Color } from '@ludo/engine';
import type { ChatMessage, ChatReaction } from '@ludo/protocol';
import { create } from 'zustand';
import { REACTION_SOUND } from './funny.ts';
import { play } from './sound.ts';

/** How long something stays next to the name of whoever said it. */
const BUBBLE_MS = 5000;
/** Blocked names are kept on this device, so a block outlives the room and the tab. */
const BLOCKED_KEY = 'ludo.blocked';
const BLOCKED_MAX = 100;

/** Names (or `voiceOf` strings) this device does not want to hear from. */
export function blockedNames(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BLOCKED_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.filter((n): n is string => typeof n === 'string' && n.length > 0))]
      .slice(0, BLOCKED_MAX);
  } catch {
    return []; // Storage can be blocked or damaged.
  }
}

function saveBlocked(names: readonly string[]) {
  try {
    localStorage.setItem(BLOCKED_KEY, JSON.stringify(names.slice(0, BLOCKED_MAX)));
  } catch {
    // The block still applies until the page closes, through the store below.
  }
}

export const isBlocked = (name: string): boolean =>
  name !== '' && (blockedNames().includes(name) || useChat.getState().blocked.includes(name));

export function blockName(name: string) {
  const clean = name.trim().slice(0, 64);
  if (!clean) return;
  const blocked = [...new Set([...blockedNames(), ...useChat.getState().blocked, clean])].slice(
    -BLOCKED_MAX,
  );
  saveBlocked(blocked);
  useChat.setState({ blocked, muted: blocked });
}

export function unblockName(name: string) {
  const blocked = [...new Set([...blockedNames(), ...useChat.getState().blocked])].filter(
    (n) => n !== name,
  );
  saveBlocked(blocked);
  useChat.setState({ blocked, muted: blocked });
}

export interface Bubble {
  id: number;
  text: string;
  /** A single emoji, shown large. */
  isReaction: boolean;
}

interface ChatStore {
  messages: readonly ChatMessage[];
  /** The latest from each player, for a moment. */
  bubbles: Partial<Record<Color, Bubble>>;
  /** Messages that came in while the panel was closed. */
  unread: number;
  open: boolean;
  /**
   * People this device does not want to hear from. See `voiceOf`. This is the persistent block
   * list, so muting someone keeps them muted in the next room too.
   */
  muted: readonly string[];
  /** The same persistent block list, by name. See `blockedNames`. */
  blocked: readonly string[];
  setOpen: (open: boolean) => void;
  toggleMuted: (voice: string) => void;
  /** Take what was said before this device came in. */
  load: (messages: readonly ChatMessage[]) => void;
  hear: (message: ChatMessage, isMine: boolean) => void;
  see: (reaction: ChatReaction) => void;
  clear: () => void;
}

/** Tells people apart. The name is part of it, because someone else can take the same seat later. */
export const voiceOf = ({ color, name }: { color: Color; name: string }) => `${color} ${name}`;

/** Blocked by their exact name, or by the seat-and-name voice a mute was made with. */
const silenced = (who: { color: Color; name: string }) =>
  isBlocked(who.name) || isBlocked(voiceOf(who));

export const useChat = create<ChatStore>((set, get) => {
  function showBubble(color: Color, bubble: Bubble) {
    set((s) => ({ bubbles: { ...s.bubbles, [color]: bubble } }));
    setTimeout(() => {
      if (get().bubbles[color] !== bubble) return; // Something newer took its place.
      const { [color]: _, ...rest } = get().bubbles;
      set({ bubbles: rest });
    }, BUBBLE_MS);
  }

  const initial = typeof localStorage === 'undefined' ? [] : blockedNames();
  return {
    messages: [],
    bubbles: {},
    unread: 0,
    open: false,
    muted: initial,
    blocked: initial,
    setOpen: (open) => set({ open, unread: 0 }),
    toggleMuted: (voice) => {
      if (isBlocked(voice)) unblockName(voice);
      else blockName(voice);
    },
    load: (messages) => set({ messages }),
    hear: (message, isMine) => {
      set((s) => ({ messages: [...s.messages, message].slice(-100) }));
      if (!isMine && silenced(message)) return;
      if (!isMine && !get().open) set((s) => ({ unread: s.unread + 1 }));
      showBubble(message.color, { id: message.id, text: message.text, isReaction: false });
    },
    see: (reaction) => {
      if (silenced(reaction)) return;
      showBubble(reaction.color, { id: reaction.id, text: reaction.reaction, isReaction: true });
      play(REACTION_SOUND[reaction.reaction]);
    },
    // Leaving a room clears the conversation, never the block list.
    clear: () => {
      const blocked = [...new Set([...blockedNames(), ...get().blocked])];
      set({ messages: [], bubbles: {}, unread: 0, open: false, muted: blocked, blocked });
    },
  };
});
