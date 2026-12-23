import { GENDERS } from '@ludo/protocol';
import type { Gender } from '@ludo/protocol';

const LABEL: Record<Gender, string> = { man: 'Man', woman: 'Woman' };

/** A choice between two, which decides whose photos appear in the player's yard. */
export function GenderField({
  label,
  name,
  value,
  onChange,
}: {
  /** Read out by screen readers. */
  label: string;
  /** Unique on the page, because it groups the two radio buttons. */
  name: string;
  value: Gender;
  onChange: (gender: Gender) => void;
}) {
  return (
    <fieldset className="field flex rounded-lg p-1">
      <legend className="sr-only">{label}</legend>
      {GENDERS.map((gender) => (
        <label
          key={gender}
          className="flex-1 cursor-pointer rounded-md px-3 py-1.5 text-center text-muted transition-colors duration-200 has-checked:bg-brass has-checked:font-semibold has-checked:text-panel has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brass"
        >
          <input
            type="radio"
            name={name}
            checked={value === gender}
            onChange={() => onChange(gender)}
            className="sr-only"
          />
          {LABEL[gender]}
        </label>
      ))}
    </fieldset>
  );
}
