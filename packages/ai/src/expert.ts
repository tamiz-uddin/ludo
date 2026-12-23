import { SECTIONS, WEIGHT_COUNT } from './network.ts';
import { PACKED, SCALES } from './expert-weights.ts';

/** The trained weights, stored as one byte each to keep the download small. */
export function unpackWeights(): Float32Array {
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
