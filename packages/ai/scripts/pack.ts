/**
 * Turn a trained weights file into the source file the expert bot uses.
 *   pnpm --filter @ludo/ai pack-weights <weights file> [solo|team|six]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { EXPERTS } from '../src/expert.ts';
import type { Expertise } from '../src/expert.ts';
import { SHAPES } from '../src/network.ts';

const [file, kind = 'solo'] = process.argv.slice(2);
if (!file || !(kind in EXPERTS)) throw new Error('Usage: pack-weights <weights file> [solo|team|six]');
const expert = EXPERTS[kind as Expertise];
const { sections } = SHAPES[expert.board];
const weights = new Float32Array(new Uint8Array(readFileSync(file)).buffer);
if (weights.length !== sections[5]) throw new Error('This file does not fit the network');

const small = new Int8Array(weights.length);
const scales = sections.slice(1).map((end, section) => {
  const part = weights.subarray(sections[section], end);
  const scale = part.reduce((most, w) => Math.max(most, Math.abs(w)), 0) / 127;
  part.forEach((w, i) => (small[sections[section]! + i] = Math.round(w / scale)));
  return Number(scale.toPrecision(7));
});

writeFileSync(
  new URL(`../src/${expert.file}-weights.ts`, import.meta.url),
  `// Made by scripts/pack.ts from a trained network. Do not edit by hand.
export const SCALES = [${scales.join(', ')}];
export const PACKED =
  '${Buffer.from(small.buffer).toString('base64')}';
`,
);
