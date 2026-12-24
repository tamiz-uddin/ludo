/**
 * Turn a trained weights file into the source file the expert bot uses.
 *   pnpm --filter @ludo/ai pack-weights <weights file> [teams]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { SECTIONS, WEIGHT_COUNT } from '../src/network.ts';

const [file, teams] = process.argv.slice(2);
if (!file) throw new Error('Usage: pack-weights <weights file> [teams]');
const weights = new Float32Array(new Uint8Array(readFileSync(file)).buffer);
if (weights.length !== WEIGHT_COUNT) throw new Error('This file does not fit the network');

const small = new Int8Array(WEIGHT_COUNT);
const scales = SECTIONS.slice(1).map((end, section) => {
  const part = weights.subarray(SECTIONS[section], end);
  const scale = part.reduce((most, w) => Math.max(most, Math.abs(w)), 0) / 127;
  part.forEach((w, i) => (small[SECTIONS[section]! + i] = Math.round(w / scale)));
  return Number(scale.toPrecision(7));
});

writeFileSync(
  new URL(`../src/${teams ? 'team' : 'expert'}-weights.ts`, import.meta.url),
  `// Made by scripts/pack.ts from a trained network. Do not edit by hand.
export const SCALES = [${scales.join(', ')}];
export const PACKED =
  '${Buffer.from(small.buffer).toString('base64')}';
`,
);
