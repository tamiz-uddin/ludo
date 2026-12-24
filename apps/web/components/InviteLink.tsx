'use client';

import { useState } from 'react';

/** Ways to send someone a link that opens this room. Shown only in the browser. */
export function InviteLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/?room=${code}`;
  // Browsers only offer sharing and the clipboard on secure pages, so fall back to the link itself.
  if (!navigator.clipboard) return <p className="w-full text-sm break-all select-all">{link}</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {'share' in navigator && (
        <button
          type="button"
          className="key px-4 py-2"
          onClick={() => {
            // Rejects when the player closes the share sheet, which is fine.
            navigator.share({ title: 'Ludo', text: 'Play Ludo with me', url: link }).catch(() => {});
          }}
        >
          Invite friends
        </button>
      )}
      <button
        type="button"
        className="key-quiet px-4 py-2"
        onClick={() => {
          navigator.clipboard.writeText(link).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? 'Link copied' : 'Copy link'}
      </button>
    </div>
  );
}
