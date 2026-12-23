import type { Metadata } from 'next';
import Link from 'next/link';
import { PHOTOS } from '../../lib/photos.ts';

export const metadata: Metadata = { title: 'Photo credits' };

export default function Credits() {
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-5 py-12">
      <h1 className="text-3xl font-black">Photo credits</h1>
      <p className="mt-3 text-muted">
        These photos come from Wikimedia Commons and were cropped to a square and resized. Each crop
        is shared under the same licence as its original. The people shown have no connection with
        this game and do not endorse it.
      </p>
      <ul className="mt-8 space-y-4">
        {PHOTOS.map(
          ({ file, name, region, credit }) =>
            credit && (
              <li key={file} className="surface flex items-center gap-4 rounded-2xl p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/board/${file}`}
                  alt=""
                  width={72}
                  height={72}
                  loading="lazy"
                  className="size-18 shrink-0 rounded-xl object-cover"
                />
                <p className="min-w-0 leading-snug">
                  <a href={credit.page} className="font-semibold underline underline-offset-4">
                    {name}
                  </a>
                  <span className="block text-sm text-muted">{region}</span>
                  <span className="block text-sm text-muted">
                    Photo by {credit.author},{' '}
                    {credit.licenseUrl ? (
                      <a href={credit.licenseUrl} className="underline underline-offset-4">
                        {credit.license}
                      </a>
                    ) : (
                      credit.license
                    )}
                  </span>
                </p>
              </li>
            ),
        )}
      </ul>
      <Link href="/" className="key mt-10 inline-block px-6 py-3">
        Back to the game
      </Link>
    </main>
  );
}
