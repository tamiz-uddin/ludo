/**
 * Runs the whole application in one process: Next.js serves the pages, and
 * Socket.IO runs online games on the same port. Pass --dev for development.
 */
import { createServer } from 'node:http';
import { readConfig } from './config.ts';
import { attachGameServer, isGameRequest } from './game.ts';
import { SERVICE_WORKER_PATH, buildServiceWorker, sendServiceWorker } from './serviceWorker.ts';

const dev = process.argv.includes('--dev');
// React and Next.js read this as they load, so it has to be set before importing them.
Object.assign(process.env, { NODE_ENV: dev ? 'development' : 'production' });
const { default: next } = await import('next');

const config = readConfig(process.env);

// Next.js listens for every WebSocket on the server it is given, and can close ones
// it does not know. Giving it a stand-in means it only sees the ones meant for it.
const nextUpgrades = createServer();
const dir = `${import.meta.dirname}/..`;
const app = next({
  dev,
  dir,
  port: config.port,
  httpServer: nextUpgrades,
});
await app.prepare();
const handle = app.getRequestHandler();

// Not in development, where saved copies would hide changes.
const serviceWorker = dev
  ? null
  : await buildServiceWorker(dir, process.env.NEXT_DIST_DIR || '.next');

const http = createServer((req, res) => {
  if (serviceWorker !== null && req.url === SERVICE_WORKER_PATH) {
    sendServiceWorker(req, res, serviceWorker);
  } else void handle(req, res);
});
const game = attachGameServer(http, config);
http.on('upgrade', (req, socket, head) => {
  if (isGameRequest(req)) return;
  // Only hot reload uses these. Anything else would be left open with nobody listening.
  const forNext = dev && req.url?.startsWith('/_next/');
  if (!forNext || !nextUpgrades.emit('upgrade', req, socket, head)) socket.destroy();
});

http.once('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
http.listen(config.port, config.host, () => {
  console.log(`Ludo is ready on http://localhost:${config.port}${dev ? ' (development)' : ''}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void game.close().finally(() => process.exit(0));
    // Browsers hold connections open, for hot reload especially, so do not wait on them.
    setTimeout(() => process.exit(0), 500);
  });
}
