import { Segmented } from './Segmented.tsx';

const OPTIONS = [
  { value: 'solo', label: 'Solo' },
  { value: 'teams', label: '2 vs 2 teams' },
] as const;

/** Whether players win alone or with a partner. */
export function TeamsField({
  teams,
  onChange,
}: {
  teams: boolean;
  onChange: (teams: boolean) => void;
}) {
  return (
    <div>
      <Segmented
        label="Game type"
        name="game-type"
        options={OPTIONS}
        value={teams ? 'teams' : 'solo'}
        onChange={(value) => onChange(value === 'teams')}
      />
      {teams && (
        <p className="mt-1.5 animate-fade text-sm text-muted">
          Partners sit opposite each other and win together. Once your tokens are home, you roll for
          your partner.
        </p>
      )}
    </div>
  );
}
