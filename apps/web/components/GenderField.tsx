import type { Gender } from '@ludo/protocol';
import { Segmented } from './Segmented.tsx';

const OPTIONS: { value: Gender; label: string }[] = [
  { value: 'man', label: 'Man' },
  { value: 'woman', label: 'Woman' },
];

/** Decides whose photos appear in the player's yard. */
export function GenderField(props: {
  label: string;
  name: string;
  value: Gender;
  onChange: (gender: Gender) => void;
}) {
  return <Segmented options={OPTIONS} {...props} />;
}
