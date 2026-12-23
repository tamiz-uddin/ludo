import type { Rules } from '@ludo/engine';

const OPTIONS: { key: keyof Rules; label: string }[] = [
  { key: 'livelyDice', label: 'Lively dice, with more sixes and captures' },
  { key: 'blocks', label: 'Two matching tokens block the path' },
  { key: 'threeSixesForfeit', label: 'Three sixes in a row lose the turn' },
  { key: 'playForPlaces', label: 'Keep playing for second and third' },
];

export function RulesFields({
  rules,
  onChange,
}: {
  rules: Rules;
  onChange: (rules: Rules) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">Rules</legend>
      {OPTIONS.map(({ key, label }) => (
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
