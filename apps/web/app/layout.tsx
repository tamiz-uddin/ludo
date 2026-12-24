import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ludo',
  description: 'A 3D Ludo game for two to six players',
  appleWebApp: { capable: true, title: 'Ludo', statusBarStyle: 'black' },
};

export const viewport: Viewport = { themeColor: '#12312e', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-AU">
      {/* Some browser extensions add attributes here before React starts, which it would report. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
