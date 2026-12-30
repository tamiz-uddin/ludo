import { MODES, modeOf } from '@ludo/engine';
import type { Mode, Rules } from '@ludo/engine';
import { Segmented } from './Segmented.tsx';

export const MODE_LABEL: Readonly<Record<Mode, string>> = {
  classic: 'Classic',
  master: 'Master',
  quick: 'Quick',
};

const OPTIONS = (Object.keys(MODES) as Mode[]).map((value) => ({ value, label: MODE_LABEL[value] }));

function describeMode(mode: Mode, { teams, tokensToFinish }: Rules): string {
  if (mode === 'classic') return 'Bring all your tokens home to win.';
  const column = teams
    ? 'Your home column stays shut until you or your partner captures a token. Until then, your tokens go round again.'
    : 'Your home column stays shut until you capture a token. Until then, your tokens go round again.';
  if (mode === 'master') return `Bring all your tokens home to win. ${column}`;
  const out = tokensToFinish === 4 ? 'Two of your tokens start' : 'One of your tokens starts';
  const goal = teams ? 'you and your partner win with one token home each' : 'the first token home wins';
  return `A short game: ${goal}. ${out} on the board. ${column}`;
}

/** The kind of game, as people know them from other Ludo apps. */
export function ModeField({
  rules,
  onChange,
  name = 'mode',
}: {
  rules: Rules;
  onChange: (rules: Rules) => void;
  name?: string;
}) {
  const mode = modeOf(rules);
  return (
    <div>
      <Segmented
        label="Mode"
        visibleLabel
        name={name}
        options={OPTIONS}
        value={mode}
        onChange={(chosen) => onChange({ ...rules, ...MODES[chosen] })}
      />
      <p className="mt-1.5 text-sm text-muted">{describeMode(mode, rules)}</p>
    </div>
  );
}
