import type { ReactNode } from 'react';

/** A smaller action on the first screen: an icon on phones, with its name where there is room. */
export function HomeButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  /** The icon's lines, on a 24 by 24 grid. */
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className="key-quiet flex h-11 min-w-11 animate-fade items-center justify-center gap-2.5 split:@sm:px-5"
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-5.5 fill-none stroke-brass stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
      <span className="sr-only split:@sm:not-sr-only">{label}</span>
    </button>
  );
}
