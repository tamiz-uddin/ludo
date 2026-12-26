import type { BoardSize } from '@ludo/engine';
import { SHAPES } from './network.ts';
import * as six from './six-weights.ts';
import * as solo from './expert-weights.ts';
import * as team from './team-weights.ts';

/** Each kind of game has its own weights, because mixing them makes the expert weaker at all of them. */
export const EXPERTS = {
  solo: { board: 4, file: 'expert', packed: solo },
  team: { board: 4, file: 'team', packed: team },
  six: { board: 6, file: 'six', packed: six },
} as const;
export type Expertise = keyof typeof EXPERTS;

/** Weights stored as one byte each, with one scale per section of the network. */
export interface PackedWeights {
  readonly SCALES: readonly number[];
  readonly PACKED: string;
}

const corrupt = (detail: string) => new Error(`Corrupt expert weights: ${detail}`);

/**
 * Decode packed weights, checking them first. A truncated or edited weights file
 * must fail loudly here rather than quietly making the expert play nonsense:
 * the decoded bytes must be exactly one per weight, there must be one finite,
 * positive scale per section, and every weight must come out finite.
 */
export function unpackPackedWeights(packed: PackedWeights, board: BoardSize): Float32Array {
  const { sections } = SHAPES[board];
  const wanted = sections[5]!;
  if (!packed || typeof packed.PACKED !== 'string' || !Array.isArray(packed.SCALES)) {
    throw corrupt('expected a base64 string and a list of scales');
  }
  if (packed.SCALES.length !== sections.length - 1) {
    throw corrupt(`expected ${sections.length - 1} scales, got ${packed.SCALES.length}`);
  }
  packed.SCALES.forEach((scale, section) => {
    if (!Number.isFinite(scale) || scale <= 0) {
      throw corrupt(`scale ${section} must be a positive finite number, got ${String(scale)}`);
    }
  });
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(packed.PACKED), (c) => c.charCodeAt(0));
  } catch {
    throw corrupt('the packed weights are not valid base64');
  }
  if (bytes.length !== wanted) {
    throw corrupt(`expected ${wanted} packed bytes for the board for ${board}, got ${bytes.length}`);
  }
  const small = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const weights = new Float32Array(wanted);
  packed.SCALES.forEach((scale, section) => {
    for (let i = sections[section]!; i < sections[section + 1]!; i++) {
      weights[i] = small[i]! * scale;
    }
  });
  if (!weights.every(Number.isFinite)) throw corrupt('some weights are not finite');
  return weights;
}

/**
 * Pack trained weights as one byte each. The inverse of unpackPackedWeights,
 * apart from the rounding to a byte. scripts/pack.ts writes the result to a
 * source file; this is shared so the round trip can be tested.
 */
export function packWeights(weights: Float32Array, board: BoardSize): PackedWeights {
  const { sections } = SHAPES[board];
  if (weights.length !== sections[5]) {
    throw corrupt(`expected ${sections[5]} weights for the board for ${board}, got ${weights.length}`);
  }
  if (!weights.every(Number.isFinite)) throw corrupt('some weights are not finite');
  const small = new Int8Array(weights.length);
  const scales = sections.slice(1).map((end, section) => {
    const part = weights.subarray(sections[section], end);
    const most = part.reduce((max, w) => Math.max(max, Math.abs(w)), 0);
    // An all-zero section still needs a usable scale.
    const scale = most === 0 ? 1 : Number((most / 127).toPrecision(7));
    part.forEach((w, i) => (small[sections[section]! + i] = Math.round(w / scale)));
    return scale;
  });
  let binary = '';
  const bytes = new Uint8Array(small.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { SCALES: scales, PACKED: btoa(binary) };
}

/** The trained weights for one kind of game. See WEIGHTS.md for where they came from. */
export function unpackWeights(kind: Expertise = 'solo'): Float32Array {
  const expert = EXPERTS[kind];
  if (!expert) throw corrupt(`unknown kind of game: ${String(kind)}`);
  return unpackPackedWeights(expert.packed, expert.board);
}
