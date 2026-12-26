/**
 * Turn a trained weights file into the source file the expert bot uses.
 *   pnpm --filter @ludo/ai pack-weights <weights file> [solo|team|six]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { EXPERTS, packWeights } from '../src/expert.ts';
import type { Expertise } from '../src/expert.ts';

const [file, kind = 'solo'] = process.argv.slice(2);
if (!file || !(kind in EXPERTS)) throw new Error('Usage: pack-weights <weights file> [solo|team|six]');
const expert = EXPERTS[kind as Expertise];
const bytes = readFileSync(file);
if (bytes.byteLength % 4 !== 0) throw new Error('This file does not fit the network');
const weights = new Float32Array(new Uint8Array(bytes).buffer);
// packWeights checks the length and that every weight is finite.
const { SCALES: scales, PACKED: packed } = packWeights(weights, expert.board);

writeFileSync(
  new URL(`../src/${expert.file}-weights.ts`, import.meta.url),
  `// Made by scripts/pack.ts from a trained network. Do not edit by hand.
export const SCALES = [${scales.join(', ')}];
export const PACKED =
  '${packed}';
`,
);
