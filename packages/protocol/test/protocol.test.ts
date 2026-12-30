import { describe, expect, it } from 'vitest';
import {
  PHOTO_PREFERENCES,
  PROTOCOL_VERSION,
  REACTIONS,
  animationMs,
  containsAbuse,
  isReservedName,
  maskAbuse,
  randomName,
  requests,
} from '../src/index.ts';
import type { RequestData, RequestName } from '../src/index.ts';

const RULES = {
  tokensToFinish: 4,
  teams: false,
  blocks: true,
  threeSixesForfeit: true,
  bonusOnCapture: true,
  bonusOnHome: true,
  playForPlaces: true,
  livelyDice: true,
  captureToGoHome: false,
  headStart: false,
  oneHomeWins: false,
} as const;

const PLAYER = '0123456789abcdef'.repeat(2);
const TOKEN = 'A'.repeat(43);

function ok<K extends RequestName>(event: K, data: unknown): RequestData<K> {
  const parsed = requests[event].safeParse(data);
  if (!parsed.success) throw new Error(`${event} should accept ${JSON.stringify(data)}`);
  return parsed.data as RequestData<K>;
}

function bad(event: RequestName, data: unknown) {
  expect(requests[event].safeParse(data).success, `${event} ${JSON.stringify(data)}`).toBe(false);
}

describe('every request', () => {
  const valid: Record<RequestName, unknown> = {
    'room:create': { name: 'Asha', photos: 'actresses', player: PLAYER, rules: RULES },
    'room:join': { code: 'ABCDE', name: 'Asha', photos: 'actors', player: PLAYER },
    'room:quick': { name: 'Asha', photos: 'none', player: PLAYER },
    'room:list': {},
    'room:summary': { code: 'ABCDE' },
    'room:watch': { code: 'ABCDE' },
    'room:resume': { token: TOKEN },
    'room:peek': { token: TOKEN },
    'room:leave': {},
    'room:bot': { color: 'yellow', level: 'expert' },
    'room:seat': { color: 'green' },
    'room:listed': { listed: true },
    'room:start': {},
    'room:lobby': {},
    'room:pause': { paused: false },
    'chat:say': { text: 'hello' },
    'chat:react': { reaction: '🔥' },
    'chat:report': { color: 'blue' },
    'game:roll': { seq: 0 },
    'game:move': { seq: 3, token: 2 },
    'game:away': {},
    'game:back': {},
    'leaders:list': { period: 'week', player: PLAYER },
    'leaders:delete': { player: PLAYER },
  };

  it('accepts a well-formed request', () => {
    for (const [event, data] of Object.entries(valid)) ok(event as RequestName, data);
  });

  it('refuses unknown fields, wrong types, and non-objects', () => {
    for (const [event, data] of Object.entries(valid)) {
      bad(event as RequestName, { ...(data as object), extra: 1 });
      bad(event as RequestName, null);
      bad(event as RequestName, 'hello');
      bad(event as RequestName, []);
    }
  });

  it('carries a protocol version, and refuses a newer one', () => {
    expect(PROTOCOL_VERSION).toBe(2);
    for (const [event, data] of Object.entries(valid)) {
      ok(event as RequestName, { ...(data as object), v: PROTOCOL_VERSION });
      ok(event as RequestName, { ...(data as object), v: 1 });
      bad(event as RequestName, { ...(data as object), v: PROTOCOL_VERSION + 1 });
      bad(event as RequestName, { ...(data as object), v: '2' });
      bad(event as RequestName, { ...(data as object), v: -1 });
    }
  });
});

describe('photos instead of gender', () => {
  it('offers actresses, actors, or none', () => {
    expect(PHOTO_PREFERENCES).toEqual(['actresses', 'actors', 'none']);
    for (const photos of PHOTO_PREFERENCES) {
      expect(ok('room:join', { code: 'ABCDE', name: 'A', photos }).photos).toBe(photos);
    }
    bad('room:join', { code: 'ABCDE', name: 'A', photos: 'everyone' });
  });

  it('defaults to actresses when nothing is chosen', () => {
    expect(ok('room:create', { name: 'A', rules: RULES }).photos).toBe('actresses');
    expect(ok('room:join', { code: 'ABCDE', name: 'A' }).photos).toBe('actresses');
    expect(ok('room:quick', { name: 'A' }).photos).toBe('actresses');
  });

  it('maps a legacy gender, and drops it', () => {
    const man = ok('room:join', { code: 'ABCDE', name: 'A', gender: 'man' });
    const woman = ok('room:join', { code: 'ABCDE', name: 'A', gender: 'woman' });
    expect(man.photos).toBe('actresses');
    expect(woman.photos).toBe('actors');
    expect(man).not.toHaveProperty('gender');
    expect(woman).not.toHaveProperty('gender');
    // An explicit choice wins over the legacy field.
    expect(ok('room:join', { code: 'ABCDE', name: 'A', gender: 'man', photos: 'none' }).photos).toBe(
      'none',
    );
    bad('room:join', { code: 'ABCDE', name: 'A', gender: 'other' });
  });
});

describe('names', () => {
  const join = (name: unknown) => requests['room:join'].safeParse({ code: 'ABCDE', name });

  it('normalises, collapses whitespace, and trims', () => {
    expect(ok('room:join', { code: 'ABCDE', name: '  Asha   Rahman ' }).name).toBe('Asha Rahman');
    // e + combining acute becomes the single composed character.
    expect(ok('room:join', { code: 'ABCDE', name: 'Cafe\u0301' }).name).toBe('Café');
  });

  it('counts graphemes, so Bengali conjuncts and emoji count once', () => {
    // Sixteen Bengali conjuncts with joiners: far more than 16 code points.
    const conjunct = 'র\u200d্য';
    expect(join(conjunct.repeat(16)).success).toBe(true);
    expect(join(conjunct.repeat(17)).success).toBe(false);
    expect(join('👨‍👩‍👧‍👦'.repeat(16)).success).toBe(true);
    expect(join('x'.repeat(16)).success).toBe(true);
    expect(join('x'.repeat(17)).success).toBe(false);
  });

  it('allows joiners but refuses control and direction-changing characters', () => {
    expect(join('র\u200d্য').success).toBe(true);
    expect(join('a\u200cb').success).toBe(true);
    expect(join('a\u202eb').success).toBe(false); // right-to-left override
    expect(join('a\u2066b').success).toBe(false); // bidi isolate
    expect(join('a\u0007b').success).toBe(false); // bell
    expect(join('   ').success).toBe(false);
    expect(join('').success).toBe(false);
    expect(join(42).success).toBe(false);
  });
});

describe('chat text', () => {
  const say = (text: unknown) => requests['chat:say'].safeParse({ text });

  it('is one normalised line, keeping Bengali joiners', () => {
    expect(ok('chat:say', { text: ' র\u200d্য\nhi\u202e ' }).text).toBe('র\u200d্য hi');
    expect(ok('chat:say', { text: 'Cafe\u0301' }).text).toBe('Café');
  });

  it('caps graphemes, not code points', () => {
    expect(say('x'.repeat(120)).success).toBe(true);
    expect(say('x'.repeat(121)).success).toBe(false);
    expect(say('👨‍👩‍👧‍👦'.repeat(120)).success).toBe(true);
    expect(say('👨‍👩‍👧‍👦'.repeat(121)).success).toBe(false);
    expect(say(' \u202e ').success).toBe(false);
    expect(say('').success).toBe(false);
  });
});

describe('codes, tokens, and player ids', () => {
  it('normalises room codes', () => {
    expect(ok('room:join', { code: ' abcde ', name: 'A' }).code).toBe('ABCDE');
    expect(ok('room:summary', { code: 'xyz23' }).code).toBe('XYZ23');
    for (const code of ['ABCD', 'ABCDEF', 'ABIDE', 'AB0DE', '../..', '', 12345]) {
      bad('room:join', { code, name: 'A' });
    }
  });

  it('requires a 43-character base64url seat token', () => {
    expect(ok('room:resume', { token: `${'aB3-_'.repeat(8)}xyz` }).token).toHaveLength(43);
    for (const token of ['short', 'A'.repeat(44), `${'A'.repeat(42)}!`, `${'A'.repeat(42)}+`, 42]) {
      bad('room:resume', { token });
      bad('room:peek', { token });
    }
  });

  it('requires a 32-character hex player id', () => {
    expect(ok('leaders:delete', { player: PLAYER }).player).toBe(PLAYER);
    for (const player of ['xyz', PLAYER.toUpperCase(), PLAYER.slice(1), `${PLAYER}0`, undefined]) {
      bad('leaders:delete', { player });
    }
    // Optional where it only identifies the asker.
    expect(ok('leaders:list', { period: 'all' }).player).toBeUndefined();
    bad('leaders:list', { period: 'all', player: 'nope' });
    bad('leaders:list', { period: 'month' });
  });
});

describe('boards and rules', () => {
  it('keeps rules and board compatible', () => {
    ok('room:create', { name: 'A', rules: RULES });
    ok('room:create', { name: 'A', rules: { ...RULES, teams: true } });
    ok('room:create', { name: 'A', board: 6, rules: { ...RULES, tokensToFinish: 2 } });
    ok('room:create', { name: 'A', board: 6, rules: { ...RULES, tokensToFinish: 4 } });
    bad('room:create', { name: 'A', rules: { ...RULES, tokensToFinish: 2 } });
    bad('room:create', { name: 'A', board: 6, rules: { ...RULES, teams: true } });
    bad('room:create', { name: 'A', board: 5, rules: RULES });
    bad('room:create', { name: 'A', rules: { ...RULES, tokensToFinish: 3 } });
    bad('room:create', { name: 'A', rules: { ...RULES, livelyDice: 'yes' } });
    // An older client may not send tokensToFinish at all.
    const { tokensToFinish: _dropped, ...older } = RULES;
    expect(ok('room:create', { name: 'A', rules: older }).rules.tokensToFinish).toBe(4);
  });

  it('takes the rules of every mode, and classic ones from a client that knows no modes', () => {
    const quick = { ...RULES, captureToGoHome: true, headStart: true, oneHomeWins: true };
    expect(ok('room:create', { name: 'A', rules: quick }).rules).toEqual(quick);
    const { captureToGoHome: _a, headStart: _b, oneHomeWins: _c, ...older } = RULES;
    expect(ok('room:create', { name: 'A', rules: older }).rules).toEqual(RULES);
    bad('room:create', { name: 'A', rules: { ...RULES, oneHomeWins: 1 } });
  });

  it('times a move by its squares, also when it goes round again', () => {
    const moved = (from: number, to: number) =>
      [
        { type: 'moved', move: { color: 'red', token: 0, from, to, pairedWith: null, captures: [] } },
      ] as const;
    const hop = animationMs(moved(3, 4), 4);
    expect(hop).toBeGreaterThan(0);
    expect(animationMs(moved(48, 1), 4)).toBe(5 * hop);
    expect(animationMs(moved(75, 2), 6)).toBe(5 * hop);
  });

  it('defaults quick match length by board, and only matches like with like', () => {
    expect(ok('room:quick', { name: 'A' })).toMatchObject({ board: 4, tokensToFinish: 4 });
    expect(ok('room:quick', { name: 'A', board: 6 })).toMatchObject({ tokensToFinish: 2 });
    expect(ok('room:quick', { name: 'A', board: 6, tokensToFinish: 4 }).tokensToFinish).toBe(4);
    // The board for four always plays the full game.
    expect(ok('room:quick', { name: 'A', board: 4, tokensToFinish: 2 }).tokensToFinish).toBe(4);
    bad('room:quick', { name: 'A', board: 6, teams: true });
    bad('room:quick', { name: 'A', tokensToFinish: 3 });
  });
});

describe('the rest of the requests', () => {
  it('checks colours, levels, reactions, and sequences', () => {
    ok('room:bot', { color: 'pink', level: null });
    bad('room:bot', { color: 'orange', level: 'easy' });
    bad('room:bot', { color: 'red', level: 'impossible' });
    bad('chat:report', { color: 'orange' });
    for (const reaction of REACTIONS) ok('chat:react', { reaction });
    bad('chat:react', { reaction: '<b>' });
    bad('game:roll', { seq: -1 });
    bad('game:roll', { seq: 1.5 });
    bad('game:move', { seq: 0, token: 4 });
    bad('game:move', { seq: 0, token: -1 });
    ok('game:move', { seq: 0, token: 3 });
  });
});

describe('moderation', () => {
  it('finds abuse in English and transliterated Bangla', () => {
    for (const text of [
      'fuck off',
      'you BITCH',
      'f.u.c.k',
      'sh!t happens',
      'khanki kothakar',
      'madarchod',
      'tui ekta randi',
    ]) {
      expect(containsAbuse(text), text).toBe(true);
    }
  });

  it('leaves innocent words alone', () => {
    for (const text of [
      'a classy move',
      'shiitake mushrooms',
      'Scunthorpe',
      'hello Asha, well played',
      'balcony seats',
      'shalaam alaikum',
    ]) {
      expect(containsAbuse(text), text).toBe(false);
      expect(maskAbuse(text)).toBe(text);
    }
  });

  it('masks abuse keeping the shape of the message', () => {
    expect(maskAbuse('fuck off, khanki')).toBe('**** off, ******');
    expect(maskAbuse('f.u.c.k')).toBe('*.*.*.*');
    expect(maskAbuse('well played')).toBe('well played');
  });

  it('reserves official-sounding names', () => {
    for (const name of ['Admin', 'admin123', 'Ludo Official', 'support-team', 'MODERATOR', 'bot']) {
      expect(isReservedName(name), name).toBe(true);
    }
    for (const name of ['Modesto', 'LudoKing', 'Asha', 'Supporter', 'Botanist']) {
      expect(isReservedName(name), name).toBe(false);
    }
  });
});

describe('randomName', () => {
  it('avoids names already taken, whatever their case', () => {
    const taken = ['tiger', 'ROCKET', ' shapla '];
    for (let i = 0; i < 50; i++) {
      expect(taken.map((name) => name.trim().toLowerCase())).not.toContain(
        randomName(taken).toLowerCase(),
      );
    }
  });

  it('falls back to Player when every name is taken', () => {
    const all = new Set<string>();
    // Collect the whole list by asking until nothing new appears.
    for (let i = 0; i < 500 && all.size < 40; i++) all.add(randomName());
    expect(randomName(all)).toBe('Player');
  });
});
