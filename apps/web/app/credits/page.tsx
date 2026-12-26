import type { Metadata } from 'next';
import Link from 'next/link';
import { PHOTOS } from '../../lib/photos.ts';

export const metadata: Metadata = {
  title: 'Credits',
  description: 'Photo, sound, and licence credits for Ludo.',
};

const CLIPS = ['cry.mp3', 'manush-pannai.mp3', 'turban.mp3'];

export default function Credits() {
  const credited = PHOTOS.filter((photo) => photo.credit);
  const generic = PHOTOS.filter((photo) => !photo.credit);
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-5 py-12">
      <h1 className="text-3xl font-black">Credits</h1>

      <h2 className="mt-8 text-xl font-bold">Star photos</h2>
      <p className="mt-3 text-muted">
        These photos come from Wikimedia Commons and were cropped to a square and resized. Each crop
        is shared under the same licence as its original. The people shown have no connection with
        this game and do not endorse it.
      </p>
      <ul className="mt-6 space-y-4">
        {credited.map(({ file, name, region, credit }) => (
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
              <a href={credit!.page} className="font-semibold underline underline-offset-4">
                {name}
              </a>
              <span className="block text-sm text-muted">{region}</span>
              <span className="block text-sm text-muted">
                Photo by {credit!.author},{' '}
                {credit!.licenseUrl ? (
                  <a href={credit!.licenseUrl} className="underline underline-offset-4">
                    {credit!.license}
                  </a>
                ) : (
                  credit!.license
                )}
              </span>
            </p>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 text-xl font-bold">Generic yard photos</h2>
      <p className="mt-3 text-muted">
        These plain yard images ship with the game. Their origin and licence are not recorded yet.
      </p>
      {/* TODO(owner): record where each generic photo came from and its licence,
          or replace it with an asset whose licence is known. */}
      <ul className="mt-4 space-y-2 text-sm text-muted">
        {generic.map(({ file, region }) => (
          <li key={file} className="surface flex items-center gap-4 rounded-2xl p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/board/${file}`}
              alt=""
              width={48}
              height={48}
              loading="lazy"
              className="size-12 shrink-0 rounded-lg object-cover"
            />
            <span>
              <span className="font-mono text-cream">{file}</span>
              {region && <span className="block">{region}</span>}
              <span className="block">Origin and licence unknown — to be confirmed by the owner.</span>
            </span>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 text-xl font-bold">Sound clips</h2>
      {/* TODO(owner): record where each MP3 clip came from and its licence,
          or replace it with a clip whose licence is known. */}
      <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
        {CLIPS.map((clip) => (
          <li key={clip}>
            <span className="font-mono text-cream">{clip}</span> — origin and licence unknown, to
            be confirmed by the owner.
          </li>
        ))}
      </ul>

      <h2 className="mt-10 text-xl font-bold">Licences</h2>
      <p className="mt-3 text-muted">
        The game code is MIT licensed. Photos, sound clips, and other assets are separate from the
        code licence and keep their own terms, as listed above; assets marked unknown must not be
        reused until their licence is confirmed.
      </p>

      <Link href="/" className="key mt-10 inline-block min-h-11 px-6 py-3">
        Back to the game
      </Link>
    </main>
  );
}
