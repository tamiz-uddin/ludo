import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Leader, Leaders, Period } from '@ludo/protocol';

/** How one person did in a match. */
export interface Outcome {
  /** The secret id from their browser. */
  readonly player: string;
  readonly name: string;
  readonly won: boolean;
}

const MOST_SHOWN = 50;
const WEEK_MS = 7 * 24 * 60 * 60_000;

/** How long one ranking is reused, since working it out reads every match. */
const FRESH_MS = 5000;

interface Standings {
  readonly until: number;
  readonly leaders: readonly Leader[];
  /** Each player's position in `leaders`, by their row in the database. */
  readonly places: ReadonlyMap<number, number>;
}

/** Results of online matches, kept in one SQLite file so they survive a restart. */
export class Leaderboard {
  private readonly db: DatabaseSync;
  private readonly standings: Partial<Record<Period, Standings>> = {};

  /** `file` can be ':memory:' to keep nothing. */
  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 1000;
      CREATE TABLE IF NOT EXISTS player (
        id INTEGER PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS result (
        player INTEGER NOT NULL REFERENCES player (id),
        at INTEGER NOT NULL,
        won INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS result_at ON result (at);
    `);
  }

  /** Save a match. Ones without at least two different people do not count. */
  record(outcomes: readonly Outcome[], now = Date.now()) {
    // Someone playing two seats from one browser is still one person.
    const people = new Map<string, Outcome>();
    for (const outcome of outcomes) {
      const won = outcome.won || (people.get(outcome.player)?.won ?? false);
      people.set(outcome.player, { ...outcome, won });
    }
    if (people.size < 2) return;

    const addPlayer = this.db.prepare(`
      INSERT INTO player (key, name) VALUES (?, ?)
      ON CONFLICT (key) DO UPDATE SET name = excluded.name
      RETURNING id
    `);
    const addResult = this.db.prepare('INSERT INTO result (player, at, won) VALUES (?, ?, ?)');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const { player, name, won } of people.values()) {
        const { id } = addPlayer.get(keyOf(player), name) as { id: number };
        addResult.run(id, now, won ? 1 : 0);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** The best players, and where the person asking stands. */
  list(period: Period, player?: string, now = Date.now()): Leaders {
    let standings = this.standings[period];
    if (!standings || now >= standings.until) {
      standings = this.rank(period, now);
      this.standings[period] = standings;
    }
    const me = player === undefined ? undefined : this.find(player);
    const place = me === undefined ? undefined : standings.places.get(me);
    return {
      top: standings.leaders.slice(0, MOST_SHOWN),
      me: place === undefined ? null : standings.leaders[place]!,
    };
  }

  close() {
    if (this.db.isOpen) this.db.close();
  }

  private find(player: string): number | undefined {
    const row = this.db.prepare('SELECT id FROM player WHERE key = ?').get(keyOf(player));
    return row?.id as number | undefined;
  }

  /** Most wins first. With the same wins, whoever needed fewer matches is ahead. */
  private rank(period: Period, now: number): Standings {
    const rows = this.db
      .prepare(
        `SELECT player.id, player.name, COUNT(*) AS matches, SUM(result.won) AS wins
         FROM result JOIN player ON player.id = result.player
         WHERE result.at >= ?
         GROUP BY player.id
         ORDER BY wins DESC, matches, player.id`,
      )
      .all(period === 'week' ? now - WEEK_MS : 0) as {
      id: number;
      name: string;
      matches: number;
      wins: number;
    }[];
    return {
      until: now + FRESH_MS,
      leaders: rows.map(({ name, matches, wins }, i) => ({ rank: i + 1, name, matches, wins })),
      places: new Map(rows.map(({ id }, i) => [id, i])),
    };
  }
}

/** Only a hash is stored, so a copy of the file does not let anyone play as someone else. */
function keyOf(player: string): string {
  return createHash('sha256').update(player).digest('base64url');
}
