/**
 * A modest profanity filter for names and chat. It is a safety net, not a
 * moderator: whole-word matching keeps ordinary words that merely contain a
 * listed word (a "class", a "Scunthorpe") untouched, while simple evasions —
 * separators between letters, leetspeak, stretched letters — are still caught.
 * It works token by token rather than with one big pattern, so no message,
 * however odd, can make it slow.
 */

// English first, then Bangla written in Latin letters, which is how most
// players type it. Deliberately short and unambiguous: words that are also
// ordinary names or everyday words ("bal", "shala", "sala") are left out.
const ABUSE = [
  'motherfucker',
  'fuckface',
  'fucking',
  'fucker',
  'fuck',
  'bitch',
  'bastard',
  'asshole',
  'dickhead',
  'pussy',
  'cunt',
  'whore',
  'slut',
  'nigger',
  'nigga',
  'faggot',
  'shithead',
  'bullshit',
  'shit',
  'madarchod',
  'maderchod',
  'banchod',
  'benchod',
  'khankir',
  'khanki',
  'haramzada',
  'haramzade',
  'randi',
  'magi',
  'choda',
  'chudi',
  'chod',
  'chud',
] as const;

const WORDS = new Set<string>(ABUSE);
const LONGEST = Math.max(...ABUSE.map((word) => word.length));

/** Letters that leetspeak commonly swaps in, mapped back to the real letter. */
const LEET: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '3': 'e',
  '4': 'a',
  '@': 'a',
  '5': 's',
  $: 's',
  '7': 't',
};

interface Token {
  start: number;
  end: number;
  /** Lowercased, with leetspeak read as the letters it stands for. `*` is kept. */
  normal: string;
}

/** Words in the text: runs of letters, digits, and the symbols leetspeak uses. */
function tokensOf(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(/[\p{L}\p{N}@$!*]+/gu)) {
    const raw = match[0];
    // A token of nothing but symbols is punctuation, not a word.
    if (!/[\p{L}\p{N}]/u.test(raw)) continue;
    tokens.push({
      start: match.index,
      end: match.index + raw.length,
      // Trailing exclamation marks are punctuation, not leetspeak: "fuck!"
      normal: [...raw.toLowerCase().replace(/^[!*]+|[!*]+$/g, '')]
        .map((char) => LEET[char] ?? char)
        .join(''),
    });
  }
  return tokens;
}

/** "fuuuck" and "fuck" stretched or squeezed to the same shape. */
const squeezed = (word: string) => word.replace(/(.)\1+/g, '$1');
const SQUEEZED = new Set(ABUSE.map(squeezed));

function isAbusiveWord(normal: string): boolean {
  if (WORDS.has(normal) || SQUEEZED.has(squeezed(normal))) return true;
  // One letter starred out, as in "f*ck".
  if (normal.includes('*')) {
    return ABUSE.some(
      (word) =>
        word.length === normal.length &&
        [...word].every((letter, i) => normal[i] === '*' || normal[i] === letter),
    );
  }
  return false;
}

/** The spans of `text` that are abusive, as [start, end) pairs. */
function abusiveSpans(text: string): [number, number][] {
  const tokens = tokensOf(text);
  const spans: [number, number][] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (isAbusiveWord(token.normal)) {
      spans.push([token.start, token.end]);
      continue;
    }
    // Letters split up with separators: "f.u.c.k", "f u c k", "fu ck".
    let joined = token.normal;
    for (let j = i + 1; j < tokens.length && joined.length < LONGEST; j++) {
      const next = tokens[j]!;
      const gap = next.start - tokens[j - 1]!.end;
      if (gap > 2 || joined.includes('*') || next.normal.includes('*')) break;
      joined += next.normal;
      if (WORDS.has(joined)) {
        spans.push([token.start, next.end]);
        i = j;
        break;
      }
    }
  }
  return spans;
}

/** Whether the text contains a listed abusive word. */
export function containsAbuse(text: string): boolean {
  return abusiveSpans(text).length > 0;
}

/** The text with every listed abusive word starred out, keeping its shape. */
export function maskAbuse(text: string): string {
  const spans = abusiveSpans(text);
  if (spans.length === 0) return text;
  // Spans are in UTF-16 offsets, as are string indexes; star letters and
  // digits only, so separators and emoji survive untouched.
  let masked = '';
  let at = 0;
  for (const [start, end] of spans) {
    masked += text.slice(at, start);
    masked += text.slice(start, end).replace(/[\p{L}\p{N}]/gu, '*');
    at = end;
  }
  return masked + text.slice(at);
}

/** Names nobody may take, because they claim to run the place. */
const RESERVED = new Set([
  'admin',
  'administrator',
  'moderator',
  'mod',
  'system',
  'support',
  'staff',
  'official',
  'ludo',
  'server',
  'bot',
]);

/**
 * Whether a name claims an official role: "Admin", "admin123", "Ludo Official"
 * and "support-team" are reserved, while "Modesto" or "LudoKing" are not.
 */
export function isReservedName(name: string): boolean {
  const words = name
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word.replace(/\p{N}+$/u, ''));
  return words.some((word) => RESERVED.has(word));
}
