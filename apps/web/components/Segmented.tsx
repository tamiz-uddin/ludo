/** A choice between a few options, shown side by side. */
export function Segmented<T extends string>({
  label,
  ariaLabel,
  visibleLabel = false,
  name,
  options,
  value,
  onChange,
}: {
  /** Read out by screen readers, and shown when `visibleLabel` is set. */
  label: string;
  /** A fuller name for screen readers when the visible label is short or repeated. */
  ariaLabel?: string | undefined;
  visibleLabel?: boolean;
  /** Unique on the page, because it groups the radio buttons. */
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset aria-label={ariaLabel} className="min-w-0">
      <legend className={visibleLabel ? 'mb-1.5 text-sm font-semibold' : 'sr-only'}>
        {label}
      </legend>
      <div className="field flex rounded-lg p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md px-1.5 py-1.5 text-center text-sm whitespace-nowrap text-muted transition-colors duration-200 min-[23rem]:px-3 min-[23rem]:text-base has-checked:bg-brass has-checked:font-semibold has-checked:text-panel has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brass"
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
      </div>
    </fieldset>
  );
}
