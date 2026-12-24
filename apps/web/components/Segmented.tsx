/** A choice between a few options, shown side by side. */
export function Segmented<T extends string>({
  label,
  name,
  options,
  value,
  onChange,
}: {
  /** Read out by screen readers. */
  label: string;
  /** Unique on the page, because it groups the radio buttons. */
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="field flex rounded-lg p-1">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex-1 cursor-pointer rounded-md px-2 py-1.5 text-center whitespace-nowrap min-[23rem]:px-3 text-muted transition-colors duration-200 has-checked:bg-brass has-checked:font-semibold has-checked:text-panel has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brass"
        >
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
