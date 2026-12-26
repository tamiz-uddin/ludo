'use client';

import { useEffect, useRef, useState } from 'react';

/** Ways to send someone a link that opens this room. Shown only in the browser. */
export function InviteLink({ code }: { code: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const link = `${window.location.origin}/?room=${code}`;

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function copied() {
    setState('copied');
    if (timer.current) clearTimeout(timer.current);
    // The label goes back, so the button reads as an action again.
    timer.current = setTimeout(() => setState('idle'), 2500);
  }

  const showLink = state === 'failed' || !navigator.clipboard;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {'share' in navigator && (
        <button
          type="button"
          className="key min-h-11 px-4 py-2"
          onClick={() => {
            // Rejects when the player closes the share sheet, which is fine.
            navigator.share({ title: 'Ludo', text: 'Play Ludo with me', url: link }).catch(() => {});
          }}
        >
          Invite friends
        </button>
      )}
      {navigator.clipboard && (
        <button
          type="button"
          className="key-quiet min-h-11 px-4 py-2"
          onClick={() => {
            navigator.clipboard.writeText(link).then(copied, () => setState('failed'));
          }}
        >
          {state === 'copied' ? 'Link copied' : 'Copy link'}
        </button>
      )}
      <span aria-live="polite" className="sr-only">
        {state === 'copied' ? 'Invite link copied.' : ''}
      </span>
      {showLink && (
        <p className="w-full text-sm">
          {state === 'failed' && <span className="block text-muted">Copying did not work. Copy this link instead:</span>}
          <span className="break-all select-all">{link}</span>
        </p>
      )}
    </div>
  );
}
