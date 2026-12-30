import type { Rules } from '@ludo/engine';
import { Segmented } from './Segmented.tsx';

const OPTIONS = [
  { value: 'short', label: 'Short game' },
  { value: 'long', label: 'Long game' },
] as const;

/** How many tokens everyone has with six players, where a full game takes about two hours. */
export function LengthField({
  rules,
  onChange,
  name = 'game-length',
}: {
  rules: Rules;
  onChange: (rules: Rules) => void;
  name?: string;
}) {
  const long = rules.tokensToFinish === 4;
  return (
    <div className="mb-2">
      <Segmented
        label="Game length"
        visibleLabel
        name={name}
        options={OPTIONS}
        value={long ? 'long' : 'short'}
        onChange={(value) => onChange({ ...rules, tokensToFinish: value === 'long' ? 4 : 2 })}
      />
      <p className="mt-1.5 text-sm text-muted">
        {rules.oneHomeWins
          ? `Everyone has ${long ? 'four' : 'two'} tokens, and the first to bring one home wins.`
          : long
          ? 'Everyone has four tokens, and the first to bring them all home wins. This takes about two hours.'
          : 'Everyone has two tokens, and the first to bring both home wins. This takes about 20 minutes.'}
      </p>
    </div>
  );
}
