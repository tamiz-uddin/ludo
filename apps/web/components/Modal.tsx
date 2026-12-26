'use client';

import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

/** A panel over everything else. Closes with its button, Escape or a tap outside it. */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current.close()}
      // The game listens for keys too, and should not hear these.
      onKeyDown={(event) => event.stopPropagation()}
      className="surface pointer-events-auto m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overscroll-contain rounded-2xl text-cream backdrop:bg-[#081a19]/75 open:flex open:animate-pop"
    >
      <div className="flex min-h-0 w-full flex-col select-text">
        <header className="flex items-center justify-between gap-3 py-3 pr-3 pl-5">
          <h2 id={id} className="text-xl font-black">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => dialog.current!.close()}
            className="grid size-11 place-items-center rounded-xl text-muted transition-colors hover:text-cream"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 stroke-current stroke-2" strokeLinecap="round">
              <path d="m4 4 12 12M16 4 4 16" />
            </svg>
          </button>
        </header>
        <div tabIndex={0} className="min-h-0 overflow-y-auto px-5 pb-5">{children}</div>
      </div>
    </dialog>
  );
}
