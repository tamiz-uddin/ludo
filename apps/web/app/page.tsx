import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { App } from '../components/App.tsx';

/** Where this page was asked for, so shared links can show a picture whatever the domain is. */
async function siteAddress(): Promise<URL | null> {
  const sent = await headers();
  const host = sent.get('host');
  const protocol = sent.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  return host ? URL.parse(`${protocol}://${host}`) : null;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const invited = (await searchParams).room !== undefined;
  const title = invited ? 'Join my game of Ludo' : 'Ludo — play online with friends or against bots';
  const description = invited
    ? 'Open the link to take a seat in this Ludo room, or to watch if the game has started.'
    : 'A 3D Ludo game for two to six players: on this device, in a room with friends, in a quick match, or against bots.';
  const base = await siteAddress();
  return {
    metadataBase: base,
    title,
    description,
    // Invite links all point search engines at the plain home page.
    ...(base ? { alternates: { canonical: '/' } } : {}),
    openGraph: { title, description, type: 'website', siteName: 'Ludo', locale: 'en_BD' },
    twitter: { card: 'summary_large_image' },
  };
}

export default function Page() {
  return <App />;
}
