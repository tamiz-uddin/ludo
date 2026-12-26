import { createHash, createHmac } from 'node:crypto';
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

/** The schema version this code writes, kept in the file's `user_version`. */
const SCHEMA_VERSION = 1;

interface Row {
  id: number;
  name: string;
  matches: number;
  wins: number;
  rank: number;
}

/**
 * Everyone's standing in one period, worked out by SQLite. Most wins first;
 * with the same wins, whoever needed fewer matches is ahead. Players level on
 * both share a rank: rank is one plus the number of players strictly ahead.
 */
const STANDINGS = `
  WITH totals AS (
    SELECT player.id AS id, player.name AS name,
           COUNT(*) AS matches, SUM(result.won) AS wins
    FROM result JOIN player ON player.id = result.player
    WHERE result.at >= ?
    GROUP BY player.id
  )
  SELECT id, name, matches, wins,
         RANK() OVER (ORDER BY wins DESC, matches ASC) AS rank
  FROM totals
`;

/** Results of online matches, kept in one SQLite file so they survive a restart. */
export class Leaderboard {
  private readonly db: DatabaseSync;
  private readonly secret: string | undefined;

  /**
   * `file` can be ':memory:' to keep nothing. With `secret`, player ids are
   * hashed with HMAC-SHA256 instead of plain SHA-256; setting or changing the
   * secret orphans existing rows, because the same player hashes differently.
   */
  constructor(file: string, secret?: string) {
    this.secret = secret || undefined;
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 1000;
      PRAGMA foreign_keys = ON;
    `);
    this.migrate();
    this.checkIntegrity();
  }

  /** Bring the file up to the schema this code expects. */
  private migrate() {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as {
      user_version: number;
    };
    if (version > SCHEMA_VERSION) {
      console.error(
        JSON.stringify({
          event: 'leaderboard_schema_newer',
          version,
          expected: SCHEMA_VERSION,
        }),
      );
      return;
    }
    if (version < 1) {
      this.db.exec(`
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
        CREATE INDEX IF NOT EXISTS result_player ON result (player);
        PRAGMA user_version = 1;
      `);
    }
    // Later versions migrate here, one step at a time, bumping user_version.
  }

  /** A damaged file should be loud in the log, but must not stop the game. */
  private checkIntegrity() {
    try {
      const row = this.db.prepare('PRAGMA integrity_check').get() as
        | Record<string, unknown>
        | undefined;
      const result = row ? Object.values(row)[0] : undefined;
      if (result !== 'ok') {
        console.error(JSON.stringify({ event: 'leaderboard_integrity_check', result }));
      }
    } catch (error) {
      console.error(
        JSON.stringify({ event: 'leaderboard_integrity_check', error: String(error) }),
      );
    }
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
        const { id } = addPlayer.get(this.keyOf(player), name) as { id: number };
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
    const since = period === 'week' ? now - WEEK_MS : 0;
    const mine = player === undefined ? undefined : this.find(player);
    const top = this.db
      .prepare(`${STANDINGS} ORDER BY wins DESC, matches ASC, id ASC LIMIT ?`)
      .all(since, MOST_SHOWN) as unknown as Row[];
    let me: Leader | null = null;
    if (mine !== undefined) {
      const row = this.db.prepare(`SELECT * FROM (${STANDINGS}) WHERE id = ?`).get(since, mine) as
        | Row
        | undefined;
      if (row) me = { ...toLeader(row), me: true };
    }
    return {
      top: top.map((row) => (row.id === mine ? { ...toLeader(row), me: true } : toLeader(row))),
      me,
    };
  }

  /** Forget a player and every result they have. */
  delete(player: string) {
    const id = this.find(player);
    if (id === undefined) return;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM result WHERE player = ?').run(id);
      this.db.prepare('DELETE FROM player WHERE id = ?').run(id);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close() {
    if (this.db.isOpen) this.db.close();
  }

  private find(player: string): number | undefined {
    const row = this.db.prepare('SELECT id FROM player WHERE key = ?').get(this.keyOf(player));
    return row?.id as number | undefined;
  }

  /**
   * Only a hash is stored, so a copy of the file does not let anyone play as
   * someone else. With a secret it is an HMAC, so the file alone does not
   * even let anyone test a guessed id against it.
   */
  private keyOf(player: string): string {
    return this.secret
      ? createHmac('sha256', this.secret).update(player).digest('base64url')
      : createHash('sha256').update(player).digest('base64url');
  }
}

function toLeader({ rank, name, matches, wins }: Row): Leader {
  return { rank, name, matches, wins };
}
