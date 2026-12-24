/**
 * Write the weights the expert uses now to a file, to continue training from them.
 *   pnpm --filter @ludo/ai unpack-weights <weights file> [solo|team|six]
 */
import { writeFileSync } from 'node:fs';
import { EXPERTS, unpackWeights } from '../src/expert.ts';
import type { Expertise } from '../src/expert.ts';

const [file, kind = 'solo'] = process.argv.slice(2);
if (!file || !(kind in EXPERTS)) throw new Error('Usage: unpack-weights <weights file> [solo|team|six]');
writeFileSync(file, new Uint8Array(unpackWeights(kind as Expertise).buffer as ArrayBuffer));
