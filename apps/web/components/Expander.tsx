import type { ReactNode } from 'react';

/** Settings most people leave alone, folded away behind one line. */
export function Expander({
  title,
  summary,
  children,
}: {
  title: string;
  /** What the settings are now, so nobody has to open it to check. */
  summary: string;
  children: ReactNode;
}) {
  return (
    <details className="group field rounded-xl">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">{title}</span>
        <span className="min-w-0 flex-1 truncate text-right text-sm text-muted">{summary}</span>
        <svg
          aria-hidden
          viewBox="0 0 12 8"
          className="w-3 shrink-0 fill-none stroke-muted stroke-2 transition-transform duration-300 ease-glide group-open:rotate-180"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M1.5 1.5 6 6l4.5-4.5" />
        </svg>
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}
