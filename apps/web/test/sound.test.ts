import { expect, it } from 'vitest';
import { captureSound } from '../lib/sound.ts';

it('plays the long recording after every two or three captures', () => {
  const long = Array.from({ length: 10 }, (_, i) => i + 1).filter(
    (times) => captureSound(times) === 'manushPannai',
  );
  expect(long).toEqual([2, 5, 7, 10]);
});
