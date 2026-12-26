import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  blockName,
  blockedNames,
  isBlocked,
  unblockName,
  useChat,
  voiceOf,
} from '../lib/chat.ts';

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
  useChat.setState({ messages: [], bubbles: {}, unread: 0, open: false, muted: [], blocked: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe('blocked names', () => {
  it('persist across rooms and clearing the chat', () => {
    blockName('Rude');
    expect(blockedNames()).toEqual(['Rude']);
    expect(isBlocked('Rude')).toBe(true);
    useChat.getState().clear();
    expect(isBlocked('Rude')).toBe(true);
    expect(useChat.getState().muted).toContain('Rude');
    unblockName('Rude');
    expect(blockedNames()).toEqual([]);
    expect(isBlocked('Rude')).toBe(false);
  });

  it('ignores damaged storage', () => {
    localStorage.setItem('ludo.blocked', '{"nope":true}');
    expect(blockedNames()).toEqual([]);
    localStorage.setItem('ludo.blocked', '["Asha", 3, "Asha", ""]');
    expect(blockedNames()).toEqual(['Asha']);
  });

  it('muting a voice persists through the block list', () => {
    const voice = voiceOf({ color: 'yellow', name: 'Cat' });
    useChat.getState().toggleMuted(voice);
    expect(blockedNames()).toEqual([voice]);
    useChat.getState().clear();
    expect(useChat.getState().muted).toContain(voice);
    useChat.getState().toggleMuted(voice);
    expect(blockedNames()).toEqual([]);
  });

  it('a blocked name gets no bubble and no unread count, whatever seat they take', () => {
    blockName('Rude');
    useChat.getState().hear({ id: 1, color: 'blue', name: 'Rude', text: 'hi' }, false);
    expect(useChat.getState().bubbles).toEqual({});
    expect(useChat.getState().unread).toBe(0);
    useChat.getState().hear({ id: 2, color: 'blue', name: 'Kind', text: 'hi' }, false);
    expect(useChat.getState().unread).toBe(1);
    expect(useChat.getState().bubbles.blue?.text).toBe('hi');
  });
});
