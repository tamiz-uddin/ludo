import { Segmented } from './Segmented.tsx';

const OPTIONS = [
  { value: 'four', label: '4 players' },
  { value: 'six', label: '6 players' },
  { value: 'teams', label: '2 vs 2' },
] as const;

export type GameType = (typeof OPTIONS)[number]['value'];

const ALL: readonly GameType[] = OPTIONS.map(({ value }) => value);

/** Which board to play on, and whether players win alone or with a partner. */
export function GameTypeField({
  value,
  onChange,
  types = ALL,
  name = 'game-type',
}: {
  value: GameType;
  onChange: (type: GameType) => void;
  /** The types to offer. */
  types?: readonly GameType[];
  name?: string;
}) {
  return (
    <div>
      <Segmented
        label="Game type"
        visibleLabel
        name={name}
        options={OPTIONS.filter((option) => types.includes(option.value))}
        value={value}
        onChange={onChange}
      />
      {value === 'teams' && (
        <p className="mt-1.5 animate-fade text-sm text-muted">
          Partners sit opposite each other and win together. Once your tokens are home, you roll for
          your partner.
        </p>
      )}
    </div>
  );
}
