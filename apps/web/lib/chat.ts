import type { Color } from '@ludo/engine';
import type { ChatMessage, ChatReaction } from '@ludo/protocol';
import { create } from 'zustand';
import { REACTION_SOUND } from './funny.ts';
import { play } from './sound.ts';

/** How long something stays next to the name of whoever said it. */
const BUBBLE_MS = 5000;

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
  /** People this device does not want to hear from. See `voiceOf`. */
  muted: readonly string[];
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

const EMPTY = { messages: [], bubbles: {}, unread: 0, open: false, muted: [] };

export const useChat = create<ChatStore>((set, get) => {
  function showBubble(color: Color, bubble: Bubble) {
    set((s) => ({ bubbles: { ...s.bubbles, [color]: bubble } }));
    setTimeout(() => {
      if (get().bubbles[color] !== bubble) return; // Something newer took its place.
      const { [color]: _, ...rest } = get().bubbles;
      set({ bubbles: rest });
    }, BUBBLE_MS);
  }

  return {
    ...EMPTY,
    setOpen: (open) => set({ open, unread: 0 }),
    toggleMuted: (voice) =>
      set(({ muted }) => ({
        muted: muted.includes(voice) ? muted.filter((v) => v !== voice) : [...muted, voice],
      })),
    load: (messages) => set({ messages }),
    hear: (message, isMine) => {
      set((s) => ({ messages: [...s.messages, message].slice(-100) }));
      if (get().muted.includes(voiceOf(message))) return;
      if (!isMine && !get().open) set((s) => ({ unread: s.unread + 1 }));
      showBubble(message.color, { id: message.id, text: message.text, isReaction: false });
    },
    see: (reaction) => {
      if (get().muted.includes(voiceOf(reaction))) return;
      showBubble(reaction.color, { id: reaction.id, text: reaction.reaction, isReaction: true });
      play(REACTION_SOUND[reaction.reaction]);
    },
    clear: () => set(EMPTY),
  };
});
