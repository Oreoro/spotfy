# Architecture

Two layers: a React single-page app and a small Express service that wraps
`yt-dlp` and `ffmpeg`. There is no database and no accounts — all user state
(likes, downloads, queue, positions, history) lives in the browser's
`localStorage`.

## Processes

| Mode | Command | Layout |
| --- | --- | --- |
| Development | `npm run dev` | Vite on `:3000` proxies `/api` to Express on `:3001` |
| Production | `npm run build && npm start` | Express serves the built SPA **and** `/api` on `:4173` (one origin, no proxy, no CORS) |

```
 Browser
   │  /api/*            (dev: Vite proxy, prod: same origin)
   ▼
 Express  ──►  yt-dlp     (search, playlist, metadata, direct media URL)
   │      └►  ffmpeg     (HLS/live → AAC)
   │
   └─►  .media/          (audio cache, LRU-pruned)
        .media/.meta/    (search/playlist JSON cache)
```

## Playback pipeline

`GET /api/stream/:id` is the heart of the app (`server/index.mjs`):

1. **Cache hit** → serve the file from `.media/` with range support
   (`serveFile`). Seeking is handled by the OS, not the network.
2. **Cache miss, progressive track** → resolve the direct media URL with yt-dlp
   (`resolveStream`), then `fetch` it from YouTube's CDN forwarding the client's
   `Range` header (`serveProgressive`). Playback starts on the first bytes
   instead of after a full download. A request that starts at byte 0 is **teed**
   to a `.part` file and atomically renamed on completion, so the next play is a
   cache hit.
3. **Live / HLS** (`protocol` contains `m3u8`/`dash`, or `is_live`) →
   `spawnLiveTranscode` pipes the source through ffmpeg to an endless ADTS AAC
   stream. Nothing is written to disk, so a 24/7 radio never fills the cache.

Why proxy instead of letting the browser hit YouTube directly: the signed media
URL is IP-bound, so it must be fetched from the machine that resolved it — and
proxying lets us support ranges, tee to the cache, and keep one origin.

### Caching

- **In-memory TTL memo** (`memo`) for search, playlist and stream resolutions.
  Stream URLs expire after a few hours, so they are cached for ~20 min (1 min
  for live).
- **Disk meta cache** (`.media/.meta/*.json`) for search and playlist results,
  so the home page is instant on a revisit and survives a restart. Stream URLs
  are deliberately *not* persisted.
- **Audio cache** (`.media/`) with LRU eviction to `MAX_CACHE_BYTES`
  (`pruneCache`, run on startup and after each download).

### Resource limits

yt-dlp is CPU/network heavy, so `server/ytdlp.mjs` caps concurrency:

- `YTDLP_CONCURRENCY` (default 3) — simultaneous yt-dlp processes, shared by a
  small semaphore (`run`).
- `DOWNLOAD_CONCURRENCY` (default 2) — simultaneous cache writes, so
  hover-prefetching a long list cannot saturate the disk.

`resolveYtDlp` probes candidates in order (venv → PATH → `python3 -m yt_dlp`),
and if every one is rejected with `HTTP 403` (an out-of-date build) it demotes
and retries the next.

## Client state

Three providers, mounted in `src/App.tsx`:

- **`PlayerProvider`** (`src/lib/playerStore.tsx`) — the `<audio>` element, the
  queue and its shuffle `order`, repeat, volume, playback rate, sleep timer,
  likes, downloads, resume positions, recent history and search history.
  Persists each to `localStorage`. Exposes everything through
  `playerContext.ts`, which is the contract components consume.
- **`LibraryProvider`** (`src/lib/library.tsx`) — cached metadata for liked and
  downloaded tracks (so lists render without hitting the API), the sidebar
  collections, and backend health.
- **`discovery.ts`** — pure functions that turn listening history into shelves;
  no state of its own.

Cross-view navigation (e.g. the "Go to artist" row action) goes through a tiny
event bus (`src/lib/navigation.ts`) so deep components do not need callbacks
threaded from the top.

## Discovery

The home page is generated, not hard-coded:

1. **Taste profile** — `topArtists` ranks artists from `recent` (recency
   weighted) and `likedTracks` (weighted higher).
2. **For you** — *Because you played …*, *More from {artist}*, and a
   **time-of-day** pick.
3. **Discover** — a slice of a 24-entry pool, chosen by a **date-seeded**
   shuffle (`daySeed`), so it rotates daily but is stable (and cacheable)
   within a day.
4. **Autoplay radio** — when the queue ends, `fillRadio` appends a mix seeded
   from the last track. *Start radio* does the same on demand.

`useShelves` diffs shelves by `id + query`, so only new or changed shelves are
fetched — playing a track does not reload the whole page.

## Testing

- `npm test` — Node's test runner against the pure server logic
  (`test/server.test.mjs`).
- `npm run verify` — a Playwright suite (`scripts/verify.mjs`) that drives a
  real browser through playback, seeking, queue editing, lyrics, downloads,
  discovery, live transcoding and cache management, failing on any console
  error. It needs YouTube access, so CI runs it nightly rather than per-push.