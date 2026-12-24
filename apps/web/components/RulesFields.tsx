import { DEFAULT_RULES, SIX_PLAYER_RULES } from '@ludo/engine';
import type { BoardSize, Rules } from '@ludo/engine';

const OPTIONS: { key: Exclude<keyof Rules, 'tokensToFinish'>; label: string }[] = [
  { key: 'livelyDice', label: 'Lively dice, with more sixes and captures' },
  { key: 'blocks', label: 'Pairs move together, and nobody can pass them' },
  { key: 'threeSixesForfeit', label: 'Three sixes in a row lose the turn' },
  { key: 'playForPlaces', label: 'Keep playing for second and third' },
];

/** The rules each board starts with. */
export const STANDARD_RULES: Readonly<Record<BoardSize, Readonly<Rules>>> = {
  4: DEFAULT_RULES,
  6: SIX_PLAYER_RULES,
};

/** Team games have no second or third place. */
const optionsFor = ({ teams }: Rules) =>
  OPTIONS.filter(({ key }) => !teams || key !== 'playForPlaces');

export function rulesSummary(rules: Rules, board: BoardSize = 4): string {
  const standard = STANDARD_RULES[board];
  const changed = optionsFor(rules).filter(({ key }) => rules[key] !== standard[key]).length;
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
