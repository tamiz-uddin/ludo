import { DEFAULT_RULES, SIX_PLAYER_RULES } from '@ludo/engine';
import type { BoardSize, Rules } from '@ludo/engine';

const OPTIONS: {
  key: Exclude<keyof Rules, 'tokensToFinish' | 'teams' | 'bonusOnCapture' | 'bonusOnHome'>;
  label: string;
  description: string;
}[] = [
  {
    key: 'livelyDice',
    label: 'Lively dice',
    description:
      'A six, and a roll that captures, are more likely when you are behind or have waited a long time. Turn it off for even dice, where every number is equally likely.',
  },
  {
    key: 'blocks',
    label: 'Pairs',
    description:
      'Two of your tokens on one square form a pair. They move together, by half of an even roll, and nobody can pass or capture them except another pair.',
  },
  {
    key: 'threeSixesForfeit',
    label: 'Three sixes lose the turn',
    description: 'Rolling three sixes in a row ends your turn without a move.',
  },
  {
    key: 'playForPlaces',
    label: 'Play for places',
    description: 'After someone wins, keep playing for second and third place.',
  },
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

/** The rules in one plain line, for lobbies and invite summaries. */
export function rulesDescription(rules: Rules, board: BoardSize = 4): string {
  const parts = [
    rules.livelyDice ? 'Lively dice' : 'Even dice',
    rules.blocks ? 'Pairs on' : 'No pairs',
    rules.threeSixesForfeit ? 'Three sixes lose the turn' : 'No three-sixes penalty',
  ];
  if (!rules.teams && rules.playForPlaces) parts.push('Play for places');
  if (board === 6) {
    parts.push(rules.tokensToFinish === 4 ? 'Long game, 4 tokens' : 'Short game, 2 tokens');
  }
  return parts.join(' · ');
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
      {optionsFor(rules).map(({ key, label, description }) => (
        <label
          key={key}
          className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2"
        >
          <span className="min-w-0">
            <span className="block font-medium">{label}</span>
            <span className="block text-sm text-muted">{description}</span>
          </span>
          <input
            type="checkbox"
            className="switch shrink-0"
            checked={rules[key]}
            onChange={(e) => onChange({ ...rules, [key]: e.target.checked })}
          />
        </label>
      ))}
    </fieldset>
  );
}
