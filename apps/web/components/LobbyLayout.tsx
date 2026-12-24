import type { ReactNode } from 'react';

/**
 * How a lobby is laid out. On an upright phone the actions stay at the bottom, in reach of a thumb.
 * With more width they go on the left, next to the players.
 */
export function LobbyLayout({
  header,
  players,
  actions,
}: {
  header: ReactNode;
  players: ReactNode;
  actions: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md animate-rise flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))] sm:max-w-xl sm:pt-12 split:grid split:h-dvh split:max-w-6xl split:grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)] split:grid-rows-[minmax(0,1fr)_auto] split:gap-x-6 split:pt-0 split:pr-[max(1.25rem,env(safe-area-inset-right))] split:pl-[max(1.25rem,env(safe-area-inset-left))] seated:h-auto seated:grid-rows-[1fr_auto_auto_1fr] seated:gap-x-10 seated:px-8 seated:py-6">
      <div className="split:overflow-y-auto split:pt-4 seated:row-start-2 seated:pt-0">{header}</div>
      <div className="mt-6 mb-6 split:col-start-2 split:row-[1/3] split:my-0 split:overflow-y-auto split:py-4 seated:row-[1/5] seated:self-center seated:overflow-visible seated:py-0">
        {players}
      </div>
      <div className="sticky bottom-0 -mx-5 mt-auto border-t border-line bg-[#0a2220] px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-0 sm:mb-6 sm:rounded-2xl sm:border split:static split:m-0 split:rounded-none split:border-0 split:bg-transparent split:px-0 seated:row-start-3 seated:pt-6">
        {actions}
      </div>
    </main>
  );
}
