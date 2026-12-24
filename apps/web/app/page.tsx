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
  const title = invited ? 'Join my game of Ludo' : 'Ludo';
  const description = invited
    ? 'Open the link to take a seat, or to watch if the game has started.'
    : 'A 3D Ludo game to play with friends online, or against bots.';
  return {
    metadataBase: await siteAddress(),
    title,
    description,
    openGraph: { title, description, type: 'website', siteName: 'Ludo' },
    twitter: { card: 'summary_large_image' },
  };
}

export default function Page() {
  return <App />;
}
