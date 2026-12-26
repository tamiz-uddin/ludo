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
  /** Longest single pause, so a host who has gone cannot leave everyone waiting. */
  pauseMs: number;
  /** How many pauses one game may have. */
  maxPauses: number;
  /** How long after a pause ends before the next one may start. */
  pauseCooldownMs: number;
  /** How long a room survives with nobody connected. */
  emptyRoomMs: number;
  /** How long a lobby may sit with nothing happening before it closes. */
  lobbyIdleMs: number;
  /** The longest a room may live, however busy it is. */
  maxRoomMs: number;
  /** How long the host may be offline mid-game before someone else takes over. */
  hostTransferMs: number;
  /** Multiplies animation and bot delays. Tests use 0. */
  pace: number;
  maxRooms: number;
  /** Connections from one address at once. */
  maxConnectionsPerIp: number;
  /** Connections from everywhere at once. */
  maxConnections: number;
  /** Viewers across every room at once. */
  maxViewersTotal: number;
  /** Rooms created or joined per IP address each minute. */
  entriesPerMinute: number;
  /**
   * How long a shutdown waits for rooms to empty before closing anyway.
   * 0 closes at once.
   */
  drainMs: number;
  /** Where the leaderboard is kept, or ':memory:' to forget it on restart. */
  dataFile: string;
  /**
   * Secret for hashing leaderboard player ids with HMAC. Without it a plain
   * hash is used. Setting or changing it orphans existing rows, because the
   * same player then hashes differently.
   */
  leaderboardSecret: string | undefined;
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
  maxPauses: 3,
  pauseCooldownMs: 60_000,
  emptyRoomMs: 5 * 60_000,
  lobbyIdleMs: 30 * 60_000,
  maxRoomMs: 6 * 60 * 60_000,
  hostTransferMs: 60_000,
  pace: 1,
  maxRooms: 2000,
  maxConnectionsPerIp: 30,
  maxConnections: 10_000,
  maxViewersTotal: 5_000,
  entriesPerMinute: 20,
  drainMs: 30_000,
  // So that tests write nothing. `readConfig` names the real file.
  dataFile: ':memory:',
  leaderboardSecret: undefined,
};

const DATA_FILE = join(import.meta.dirname, '../data/ludo.db');

/** A whole number in range, written plainly: no decimals, signs, or exponents. */
function integer(env: Env, key: string, fallback: number, min: number, max: number): number {
  const text = env[key];
  if (text === undefined || text === '') return fallback;
  if (!/^\d+$/.test(text.trim())) throw new Error(`${key} must be a whole number`);
  const value = Number(text.trim());
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${key} must be between ${min} and ${max}`);
  }
  return value;
}

const DAY_MS = 24 * 60 * 60_000;
/** A duration in milliseconds. 0 is allowed where it means "at once" or "never waits". */
const duration = (env: Env, key: string, fallback: number) =>
  integer(env, key, fallback, 0, DAY_MS);

function flag(env: Env, key: string): boolean {
  const text = env[key] || '0';
  if (text !== '0' && text !== '1') throw new Error(`${key} must be 0 or 1`);
  return text === '1';
}

export function readConfig(env: Env): Config {
  let origins: ReadonlySet<string> | null = null;
  if (env.WEB_ORIGINS) {
    // Parsing catches typos, and drops trailing slashes that browsers never send.
    // Pages served from this same address are always allowed, listed or not.
    origins = new Set(
      env.WEB_ORIGINS.split(',').map((origin) => {
        const text = origin.trim();
        if (!text || !URL.canParse(text)) {
          throw new Error(`WEB_ORIGINS must be a comma-separated list of origins, not "${text}"`);
        }
        return new URL(text).origin;
      }),
    );
  }
  const paceText = env.PACE;
  let pace = DEFAULT_CONFIG.pace;
  if (paceText !== undefined && paceText !== '') {
    if (!/^\d+(\.\d+)?$/.test(paceText.trim())) throw new Error('PACE must be a number');
    pace = Number(paceText.trim());
    if (pace > 10) throw new Error('PACE must be between 0 and 10');
  }
  const secret = env.LEADERBOARD_SECRET?.trim();
  return {
    ...DEFAULT_CONFIG,
    host: env.HOST?.trim() || DEFAULT_CONFIG.host,
    port: integer(env, 'PORT', DEFAULT_CONFIG.port, 0, 65_535),
    origins,
    trustProxy: flag(env, 'TRUST_PROXY'),
    turnMs: duration(env, 'TURN_MS', DEFAULT_CONFIG.turnMs),
    offlineTurnMs: duration(env, 'OFFLINE_TURN_MS', DEFAULT_CONFIG.offlineTurnMs),
    lobbyGraceMs: duration(env, 'LOBBY_GRACE_MS', DEFAULT_CONFIG.lobbyGraceMs),
    quickStartMs: duration(env, 'QUICK_START_MS', DEFAULT_CONFIG.quickStartMs),
    quickGraceMs: duration(env, 'QUICK_GRACE_MS', DEFAULT_CONFIG.quickGraceMs),
    pauseMs: duration(env, 'PAUSE_MS', DEFAULT_CONFIG.pauseMs),
    maxPauses: integer(env, 'MAX_PAUSES', DEFAULT_CONFIG.maxPauses, 0, 100),
    pauseCooldownMs: duration(env, 'PAUSE_COOLDOWN_MS', DEFAULT_CONFIG.pauseCooldownMs),
    emptyRoomMs: duration(env, 'EMPTY_ROOM_MS', DEFAULT_CONFIG.emptyRoomMs),
    lobbyIdleMs: duration(env, 'LOBBY_IDLE_MS', DEFAULT_CONFIG.lobbyIdleMs),
    maxRoomMs: integer(env, 'MAX_ROOM_MS', DEFAULT_CONFIG.maxRoomMs, 0, 7 * DAY_MS),
    hostTransferMs: duration(env, 'HOST_TRANSFER_MS', DEFAULT_CONFIG.hostTransferMs),
    pace,
    maxRooms: integer(env, 'MAX_ROOMS', DEFAULT_CONFIG.maxRooms, 1, 1_000_000),
    maxConnectionsPerIp: integer(
      env,
      'CONNECTIONS_PER_IP',
      DEFAULT_CONFIG.maxConnectionsPerIp,
      1,
      1_000_000,
    ),
    maxConnections: integer(env, 'MAX_CONNECTIONS', DEFAULT_CONFIG.maxConnections, 1, 1_000_000),
    maxViewersTotal: integer(
      env,
      'MAX_VIEWERS_TOTAL',
      DEFAULT_CONFIG.maxViewersTotal,
      0,
      1_000_000,
    ),
    entriesPerMinute: integer(
      env,
      'ENTRIES_PER_MINUTE',
      DEFAULT_CONFIG.entriesPerMinute,
      1,
      1_000_000,
    ),
    drainMs: duration(env, 'DRAIN_MS', DEFAULT_CONFIG.drainMs),
    dataFile: env.DATA_FILE || DATA_FILE,
    leaderboardSecret: secret || undefined,
  };
}
