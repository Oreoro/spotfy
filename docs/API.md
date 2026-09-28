# API reference

The Express server (`server/index.mjs`) exposes a small JSON/audio API. In
development Vite proxies `/api` to it; in production it serves the built SPA and
the API from the same origin. Default port **3001** (dev) / **4173** (`npm start`).

All JSON errors look like `{ "error": "message" }` with a `4xx`/`5xx` status.
`400` is used for a bad request (missing query, invalid track id); `502` means
the upstream (YouTube / LRCLIB) failed.

## Types

```ts
interface Track {
  id: string;
  title: string;
  artist: string;
  duration: number | null;   // seconds
  thumbnail: string | null;
  url: string;               // canonical YouTube watch URL
  viewCount: number | null;
  isLive?: boolean;          // continuous stream (radio)
}
```

## Endpoints

### `GET /api/health`

Readiness of the media backend.

```json
{ "ok": true, "version": "2025.01.15", "ffmpeg": true }
```

`ok` is false (with `error`) when no yt-dlp can be run. `ffmpeg` false means live
streams are disabled.

### `GET /api/search?q=<query>&limit=<n>`

YouTube search via `yt-dlp "ytsearchN:"`. `limit` is clamped to 1–50 (default
20). Results are memoised in memory and on disk for 6 hours.

```json
{ "tracks": [ { "id": "…", "title": "…", "artist": "…", "duration": 212, … } ] }
```

### `GET /api/tracks/:id`

Metadata for a single video. `404` when the id cannot be resolved.

```json
{ "track": { "id": "…", "title": "…", "isLive": false, … } }
```

### `GET /api/playlists?url=<youtube-url>`

Reads a playlist (or any YouTube URL, including a search-results URL). Capped at
200 entries and cached for 6 hours.

```json
{
  "title": "…", "description": "…", "thumbnail": "…", "channel": "…",
  "count": 42, "tracks": [ … ]
}
```

### `GET /api/lyrics?artist=<a>&title=<t>&duration=<seconds>`

Time-synced lyrics from [LRCLIB](https://lrclib.net). `duration` improves match
accuracy but is optional. Cached in memory for 24 hours. A miss is a `200` with
`found: false`, not an error.

```json
{ "found": true, "plain": "…", "synced": "[00:12.30] …", "instrumental": false }
```

### `GET /api/stream/:id`

The audio itself. This is the important one:

- If the track is cached in `MEDIA_DIR`, it is served from disk with full HTTP
  range support (seeking).
- Otherwise the direct media URL is resolved with yt-dlp and **proxied** from
  YouTube's CDN, forwarding your `Range` header so playback starts immediately.
- While a full pass plays it is **teed to the cache** for next time.
- Live/HLS sources are transcoded through ffmpeg to an endless AAC stream
  (`audio/aac`) and never cached.

Responses: `200`/`206` audio, `400` invalid id, `502` upstream failure.

### `GET /api/prefetch/:id`

Fire-and-forget cache warm-up for the track the player is about to reach.

- `200 { "status": "cached" }` — already on disk
- `202 { "status": "downloading" }` — download started
- Live streams are skipped (they cannot be cached).

### `POST /api/download/:id`

Downloads and caches a track, resolving once the file is complete.

```json
{ "ok": true, "cached": false, "bytes": 3433512 }
```

Returns `502` for a live stream or an upstream failure.

### `GET /api/cache`

```json
{ "count": 24, "bytes": 94746649, "limit": 2147483648 }
```

### `DELETE /api/cache`

Empties the audio cache.

```json
{ "removed": 24 }
```

## Environment

See the table in the [README](../README.md#️-configuration). The most relevant:
`PORT`, `HOST`, `MEDIA_DIR`, `MAX_CACHE_BYTES`, `YTDLP_PATH`,
`YTDLP_PLAYER_CLIENT`, `YTDLP_CONCURRENCY`, `DOWNLOAD_CONCURRENCY`,
`FFMPEG_LOCATION`.