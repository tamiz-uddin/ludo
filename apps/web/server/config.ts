import { join } from 'node:path';

type Env = Record<string, string | undefined>;

export interface Config {
  /** Address to listen on, or undefined for all of them. */
  host: string | undefined;
  port: number;
  /** Web origins allowed to connect, or null for only pages served from this address. */
  origins: ReadonlySet<string> | null;
  /**
   * Take visitors' addresses from the proxy in front. Without a proxy this must be off, or
   * anyone could claim any address and get around the limits.
   */
  trustProxy: boolean;
  /** Time a person has to roll or move before it is done for them. */
  turnMs: number;
  /** The same, for someone whose connection has dropped. */
  offlineTurnMs: number;
  /** How long someone can be offline in the lobby before losing their seat. */
  lobbyGraceMs: number;
  /** Wait for more strangers once a quick match has two. */
  quickStartMs: number;
  /** How long someone can be offline while a quick match gathers. */
  quickGraceMs: number;
  /** Longest pause, so a host who has gone cannot leave everyone waiting. */
  pauseMs: number;
  /** How long a room survives with nobody connected. */
  emptyRoomMs: number;
  /** Multiplies animation and bot delays. Tests use 0. */
  pace: number;
  maxRooms: number;
  maxConnectionsPerIp: number;
  /** Rooms created or joined per IP address each minute. */
  entriesPerMinute: number;
  /** Where the leaderboard is kept, or ':memory:' to forget it on restart. */
  dataFile: string;
}

export const DEFAULT_CONFIG: Config = {
  host: undefined,
  port: 3000,
  origins: null,
  trustProxy: false,
  turnMs: 10_000,
  offlineTurnMs: 5_000,
  lobbyGraceMs: 60_000,
  quickStartMs: 10_000,
  quickGraceMs: 5_000,
  pauseMs: 10 * 60_000,
  emptyRoomMs: 5 * 60_000,
  pace: 1,
  maxRooms: 2000,
  maxConnectionsPerIp: 30,
  entriesPerMinute: 20,
  // So that tests write nothing. `readConfig` names the real file.
  dataFile: ':memory:',
};

const DATA_FILE = join(import.meta.dirname, '../data/ludo.db');

function number(env: Env, key: string, fallback: number): number {
  const text = env[key];
  if (text === undefined || text === '') return fallback;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${key} must be a positive number`);
  return value;
}

function flag(env: Env, key: string): boolean {
  const text = env[key] || '0';
  if (text !== '0' && text !== '1') throw new Error(`${key} must be 0 or 1`);
  return text === '1';
}

export function readConfig(env: Env): Config {
  const origins = env.WEB_ORIGINS
    ? // Parsing catches typos, and drops trailing slashes that browsers never send.
      new Set(env.WEB_ORIGINS.split(',').map((o) => new URL(o.trim()).origin))
    : null;
  return {
    ...DEFAULT_CONFIG,
    host: env.HOST || DEFAULT_CONFIG.host,
    port: number(env, 'PORT', DEFAULT_CONFIG.port),
    origins,
    trustProxy: flag(env, 'TRUST_PROXY'),
    turnMs: number(env, 'TURN_MS', DEFAULT_CONFIG.turnMs),
    offlineTurnMs: number(env, 'OFFLINE_TURN_MS', DEFAULT_CONFIG.offlineTurnMs),
    quickStartMs: number(env, 'QUICK_START_MS', DEFAULT_CONFIG.quickStartMs),
    pace: number(env, 'PACE', DEFAULT_CONFIG.pace),
    entriesPerMinute: number(env, 'ENTRIES_PER_MINUTE', DEFAULT_CONFIG.entriesPerMinute),
    dataFile: env.DATA_FILE || DATA_FILE,
  };
}
