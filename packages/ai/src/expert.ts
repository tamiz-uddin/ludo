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

/** The trained weights, stored as one byte each to keep the download small. */
export function unpackWeights(kind: Expertise = 'solo'): Float32Array {
  const { board, packed } = EXPERTS[kind];
  const { sections } = SHAPES[board];
  const bytes = Uint8Array.from(atob(packed.PACKED), (c) => c.charCodeAt(0));
  const small = new Int8Array(bytes.buffer);
  const weights = new Float32Array(sections[5]);
  packed.SCALES.forEach((scale, section) => {
    for (let i = sections[section]!; i < sections[section + 1]!; i++) {
      weights[i] = small[i]! * scale;
    }
  });
  return weights;
}
