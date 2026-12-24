import type { Rules } from '@ludo/engine';
import { Segmented } from './Segmented.tsx';

const OPTIONS = [
  { value: 'short', label: 'Short game' },
  { value: 'long', label: 'Long game' },
] as const;

/** How many tokens it takes to win with six players, where a full game takes over an hour. */
export function LengthField({
  rules,
  onChange,
}: {
  rules: Rules;
  onChange: (rules: Rules) => void;
}) {
  const long = rules.tokensToFinish === 4;
  return (
    <div className="mb-2">
      <Segmented
        label="Game length"
        name="game-length"
        options={OPTIONS}
        value={long ? 'long' : 'short'}
        onChange={(value) => onChange({ ...rules, tokensToFinish: value === 'long' ? 4 : 2 })}
      />
      <p className="mt-1.5 text-sm text-muted">
        {long
          ? 'The first player with all four tokens home wins. This often takes over an hour.'
          : 'The first player with two tokens home wins.'}
      </p>
    </div>
  );
}
