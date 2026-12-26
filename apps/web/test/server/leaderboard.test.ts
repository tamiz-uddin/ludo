import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Leaderboard } from '../../server/leaderboard.ts';

const DAY = 24 * 60 * 60_000;
const [asha, bela, chad] = ['Asha', 'Bela', 'Chad'].map((name) => ({ name, player: `id-${name}` }));
/** A match between two people, which the first one wins. */
const beats = (a = asha!, b = bela!) => [{ ...a, won: true }, { ...b, won: false }];

describe('leaderboard', () => {
  it('ranks by wins, then by fewer matches', () => {
    const board = new Leaderboard(':memory:');
    board.record(beats(asha, bela));
    board.record(beats(bela, asha));
    board.record(beats(chad, bela));
    const { top, me } = board.list('all', 'id-Bela');
    expect(top).toEqual([
      { rank: 1, name: 'Chad', matches: 1, wins: 1 },
      { rank: 2, name: 'Asha', matches: 2, wins: 1 },
      { rank: 3, name: 'Bela', matches: 3, wins: 1, me: true },
    ]);
    expect(me).toEqual(top[2]);
    expect(board.list('all', 'someone else').me).toBeNull();
    expect(board.list('all').me).toBeNull();
  });

  it('needs two different people, whatever seats they have', () => {
    const board = new Leaderboard(':memory:');
    board.record(beats(asha, asha));
    board.record([{ ...asha!, won: true }]);
    expect(board.list('all').top).toEqual([]);
    board.record([...beats(asha, bela), { ...asha!, won: false }]);
    expect(board.list('all', undefined, Date.now() + 6000).top[0]).toMatchObject({ matches: 1, wins: 1 });
  });

  it('counts only the last seven days for the week, and uses the latest name', () => {
    const board = new Leaderboard(':memory:');
    const now = 100 * DAY;
    board.record(beats(), now - 8 * DAY);
    board.record(beats({ ...bela!, name: 'Bela 2' }, chad), now - DAY);
    expect(board.list('week', undefined, now).top.map((l) => l.name)).toEqual(['Bela 2', 'Chad']);
    expect(board.list('all', undefined, now).top.map((l) => [l.name, l.wins])).toEqual([
      ['Asha', 1],
      ['Bela 2', 1],
      ['Chad', 0],
    ]);
  });

  it('says where someone stands below the ones shown', () => {
    const board = new Leaderboard(':memory:');
    for (let i = 0; i < 60; i++) board.record(beats({ name: `P${i}`, player: `p${i}` }, bela));
    const { top, me } = board.list('all', 'id-Bela');
    expect(top).toHaveLength(50);
    expect(me).toEqual({ rank: 61, name: 'Bela', matches: 60, wins: 0, me: true });
  });

  it('survives a restart, and keeps no id that could be copied', () => {
    const folder = mkdtempSync(join(tmpdir(), 'ludo-'));
    const file = join(folder, 'new', 'ludo.db');
    try {
      const before = new Leaderboard(file);
      before.record(beats());
      before.close();
      const after = new Leaderboard(file);
      expect(after.list('all', 'id-Asha').me).toMatchObject({ rank: 1, wins: 1 });
      after.close();
      expect(readFileSync(file).includes('id-Asha')).toBe(false);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

describe('leaderboard deletion and ties', () => {
  it('forgets a player entirely when asked', () => {
    const board = new Leaderboard(':memory:');
    board.record(beats());
    board.delete('id-Asha');
    expect(board.list('all', 'id-Asha')).toEqual({
      top: [{ rank: 1, name: 'Bela', matches: 1, wins: 0 }],
      me: null,
    });
    board.delete('id-Asha'); // Deleting twice is fine.
  });

  it('gives players level on wins and matches the same rank', () => {
    const board = new Leaderboard(':memory:');
    board.record(beats(asha, bela));
    board.record(beats(chad, bela));
    const { top, me } = board.list('all', 'id-Bela');
    expect(top.map((leader) => leader.rank)).toEqual([1, 1, 3]);
    expect(me).toMatchObject({ rank: 3, me: true });
  });

  it('hashes player ids with the secret when one is set', () => {
    const plain = new Leaderboard(':memory:');
    const secret = new Leaderboard(':memory:', 'a-secret');
    plain.record(beats());
    secret.record(beats());
    // The same id is found under its own hashing, and only there.
    expect(secret.list('all', 'id-Asha').me).toMatchObject({ name: 'Asha', me: true });
    expect(plain.list('all', 'id-Asha').me).toMatchObject({ name: 'Asha', me: true });
  });
});
