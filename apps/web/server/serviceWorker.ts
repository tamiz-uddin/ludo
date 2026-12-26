import { readFile, readdir } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

export const SERVICE_WORKER_PATH = '/sw.js';

async function list(folder: string, url: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort()
    .map((name) => `${url}/${name}`);
}

/** The service worker with the files of the current build filled in. */
export async function buildServiceWorker(app: string, distDir: string): Promise<string> {
  const [source, build, files, photos, sounds] = await Promise.all([
    readFile(join(import.meta.dirname, 'service-worker.js'), 'utf8'),
    readFile(join(app, distDir, 'BUILD_ID'), 'utf8'),
    list(join(app, distDir, 'static/chunks'), '/_next/static/chunks'),
    list(join(app, 'public/board'), '/board'),
    list(join(app, 'public/sounds'), '/sounds'),
  ]);
  const values = {
    BUILD: build.trim(),
    FILES: files.filter((file) => /\.(js|css)$/.test(file)),
    MEDIA: [...photos, ...sounds],
  };
  const filled = Object.entries(values).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};\n`);
  return filled.join('') + source;
}

export function sendServiceWorker(req: IncomingMessage, res: ServerResponse, text: string) {
  res.writeHead(200, {
    'Content-Type': 'application/javascript; charset=utf-8',
    // Always checked again, so players get a new version as soon as there is one.
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : text);
}
