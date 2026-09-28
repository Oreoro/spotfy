import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');

export const PORT = Number(process.env.PORT ?? 3001);
export const YTDLPMEDIA_DIR = process.env.MEDIA_DIR
  ? path.resolve(process.env.MEDIA_DIR)
  : path.join(repoRoot, '.media');

export const HOST = process.env.HOST ?? '127.0.0.1';

/**
 * Upper bound on the on-disk audio cache. Played and prefetched tracks are kept
 * so replays are instant and can be played offline; once this budget is
 * exceeded the least-recently-used files are evicted. Set to 0 to disable
 * pruning (and let the cache grow without bound).
 */
export const MAX_CACHE_BYTES = Number(process.env.MAX_CACHE_BYTES ?? 2 * 1024 * 1024 * 1024);

/**
 * The Vite dev server proxies /api to this process, so the browser only ever
 * talks to one origin and no CORS headers are needed. Set ALLOW_CORS=1 when the
 * API is reached from a different origin.
 */
export const ALLOW_CORS = process.env.ALLOW_CORS === '1';

/**
 * In production this process serves the built SPA itself, so `npm start` is a
 * single origin with no proxy to misconfigure. `npm run dev` leaves it off and
 * lets Vite handle the frontend.
 */
export const SERVE_STATIC = process.env.SERVE_STATIC === '1' || process.env.NODE_ENV === 'production';
export const STATIC_DIR = path.resolve(process.env.STATIC_DIR ?? path.join(repoRoot, 'build'));
