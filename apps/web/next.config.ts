import type { NextConfig } from 'next';

const DAY = 24 * 60 * 60;

// Sent with every page and file Next.js serves. No Content-Security-Policy yet:
// Next.js and the 3D board need inline scripts/styles and blob workers, so a
// policy that does not break the game needs nonce plumbing first. HSTS is set
// by Nginx instead (see deploy/nginx.conf), because it must only be sent over
// HTTPS and this config also serves plain-HTTP development.
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Invite links carry a room code; never send the address to another site.
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

const config: NextConfig = {
  // Tests build into their own folder, so they never disturb a server you have running.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  transpilePackages: ['@ludo/ai', '@ludo/engine', '@ludo/protocol'],
  headers: async () => [
    { source: '/:path*', headers: SECURITY_HEADERS },
    // Next.js already marks its own hashed files as never changing. These keep their names, so
    // browsers use their copy for a month, then check for a new one in the background.
    // Listed after the security headers, and setting only Cache-Control, so the
    // service worker and these files keep exactly the caching they had.
    ...['board', 'sounds', 'icons'].map((folder) => ({
      source: `/${folder}/:file*`,
      headers: [
        {
          key: 'Cache-Control',
          value: `public, max-age=${30 * DAY}, stale-while-revalidate=${365 * DAY}`,
        },
      ],
    })),
  ],
};

export default config;
