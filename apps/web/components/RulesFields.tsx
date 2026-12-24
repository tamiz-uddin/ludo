import { DEFAULT_RULES } from '@ludo/engine';
import type { Rules } from '@ludo/engine';

const OPTIONS: { key: keyof Rules; label: string }[] = [
  { key: 'livelyDice', label: 'Lively dice, with more sixes and captures' },
  { key: 'blocks', label: 'Opponents cannot pass two matching tokens' },
  { key: 'threeSixesForfeit', label: 'Three sixes in a row lose the turn' },
  { key: 'playForPlaces', label: 'Keep playing for second and third' },
];

/** Team games have no second or third place. */
const optionsFor = ({ teams }: Rules) =>
  OPTIONS.filter(({ key }) => !teams || key !== 'playForPlaces');

export function rulesSummary(rules: Rules): string {
  const changed = optionsFor(rules).filter(({ key }) => rules[key] !== DEFAULT_RULES[key]).length;
  return changed === 0 ? 'Standard' : `${changed} changed`;
}

export function RulesFields({
  rules,
  onChange,
}: {
  rules: Rules;
  onChange: (rules: Rules) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">Rules</legend>
      {optionsFor(rules).map(({ key, label }) => (
        <label key={key} className="flex cursor-pointer items-center justify-between gap-3 py-1.5">
          {label}
          <input
            type="checkbox"
            className="switch"
            checked={rules[key]}
            onChange={(e) => onChange({ ...rules, [key]: e.target.checked })}
          />
        </label>
      ))}
    </fieldset>
  );
}
