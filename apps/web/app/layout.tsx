import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '');

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: {
    default: 'Ludo — play online with friends or against bots',
    template: '%s · Ludo',
  },
  description:
    'A 3D Ludo game for two to six players. Play on this device, create a room for friends, join a quick match with strangers, or take on bots from easy to expert.',
  keywords: ['Ludo', 'online Ludo', 'board game', 'multiplayer', '2 vs 2', 'six player Ludo'],
  ...(siteUrl ? { alternates: { canonical: '/' } } : {}),
  openGraph: {
    title: 'Ludo — play online with friends or against bots',
    description:
      'A 3D Ludo game for two to six players, on this device or online with friends and strangers.',
    type: 'website',
    siteName: 'Ludo',
    locale: 'en_BD',
    ...(siteUrl ? { url: '/' } : {}),
  },
  twitter: { card: 'summary_large_image' },
  robots: { index: true, follow: true },
  appleWebApp: { capable: true, title: 'Ludo', statusBarStyle: 'black' },
};

export const viewport: Viewport = { themeColor: '#12312e', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-BD">
      {/* Some browser extensions add attributes here before React starts, which it would report. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
