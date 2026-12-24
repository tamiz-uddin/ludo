import { SECTIONS, WEIGHT_COUNT } from './network.ts';
import * as solo from './expert-weights.ts';
import * as team from './team-weights.ts';

/**
 * The trained weights, stored as one byte each to keep the download small. Team games have their
 * own, because playing for a pair is different enough to weaken the other kind when mixed.
 */
export function unpackWeights(teams = false): Float32Array {
  const { PACKED, SCALES } = teams ? team : solo;
  const bytes = Uint8Array.from(atob(PACKED), (c) => c.charCodeAt(0));
  const small = new Int8Array(bytes.buffer);
  const weights = new Float32Array(WEIGHT_COUNT);
  SCALES.forEach((scale, section) => {
    for (let i = SECTIONS[section]!; i < SECTIONS[section + 1]!; i++) {
      weights[i] = small[i]! * scale;
    }
  });
  return weights;
}
