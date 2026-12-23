import type { NextConfig } from 'next';

const config: NextConfig = {
  // Tests build into their own folder, so they never disturb a server you have running.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  transpilePackages: ['@ludo/ai', '@ludo/engine', '@ludo/protocol'],
};

export default config;
