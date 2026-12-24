import type { NextConfig } from 'next';

const DAY = 24 * 60 * 60;

const config: NextConfig = {
  // Tests build into their own folder, so they never disturb a server you have running.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  transpilePackages: ['@ludo/ai', '@ludo/engine', '@ludo/protocol'],
  // Next.js already marks its own hashed files as never changing. These keep their names, so
  // browsers use their copy for a month, then check for a new one in the background.
  headers: async () =>
    ['board', 'sounds', 'icons'].map((folder) => ({
      source: `/${folder}/:file*`,
      headers: [
        {
          key: 'Cache-Control',
          value: `public, max-age=${30 * DAY}, stale-while-revalidate=${365 * DAY}`,
        },
      ],
    })),
};

export default config;
