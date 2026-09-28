# spotfy

![CI](https://github.com/Oreoro/spotfy/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)
![React](https://img.shields.io/badge/React-18.3-blue.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5-6-blue.svg)
![Vite](https://img.shields.io/badge/Vite-6.3-646CFF.svg)
![Tailwind](https://img.shields.io/badge/Tailwind-4-38bdf8.svg)

![App Demo](./image.png)

A local music player web app. Search, playlists and audio all come from YouTube,
resolved by a **yt-dlp process running on your own machine** — there is no API
key, no account and no third-party service in the loop.

> **Docs:** [Architecture](docs/ARCHITECTURE.md) · [API reference](docs/API.md) · [Contributing](CONTRIBUTING.md)

## ✨ Features

- 🎵 **Full player** — play/pause, skip, shuffle, repeat (off/all/one), seek, volume/mute
- ⚡ **Instant playback** — audio streams from YouTube's CDN while a copy is cached, so tracks start in about a second instead of after a full download
- 📻 **Live radio** — 24/7 streams are transcoded on the fly (with a `LIVE` badge and no seek bar) instead of downloading forever
- 🧠 **A home page that learns** — shelves are built from what you actually play and like (*Because you played…*, *More from…*), a time-of-day pick, and a **rotating discovery set** that changes daily
- 📻 **Autoplay radio & Start radio** — an endless station seeded from any track; autoplay extends the queue when it runs out
- 🎙️ **Podcasts & audiobooks** — dedicated shelves, long-form playback and a **speed control** (0.75×–2×) for talk content
- ⏯️ **Resume where you left off** — playback position is remembered per track, so long episodes pick back up
- 💾 **Session restore** — the queue and current track survive a page reload
- 🎤 **Real lyrics** — time-synced lyrics from [LRCLIB](https://lrclib.net), highlighted line by line as you listen
- 📥 **Downloads library** — saved tracks get their own collection in the sidebar
- 🌙 **Sleep timer** — 15–90 minutes, with a gentle fade-out; great for falling asleep to something
- 🧩 **Queue editing** — *Play next* / *Add to queue* / *Start radio* / *Go to artist* from any row; reorder or remove entries, clear it all
- 🕘 **Recently played & recent searches** — one tap to get back to what you were doing
- 🎧 **OS media keys** — MediaSession integration drives hardware play/pause/next and the lock-screen now-playing card
- ⏭️ **Gapless skip** — the next track is prefetched while the current one plays, and hovering a row warms it too
- 💾 **Offline downloads** — save any track to disk and replay it with no network
- ⌨️ **Keyboard shortcuts** — space, arrows, `N`/`P`, `S`/`R`, `L`/`M`, `[`/`]`, `Q`/`Y`, `/`, `Esc` (listed in Settings)
- 📱 **Responsive** — every view adapts from 320px phones to desktop; touch-friendly controls
- 🔍 **Live search** — debounced YouTube search, stale responses discarded
- 🎤 **Artist view** — search an artist and play their catalogue
- 📚 **Playlists** — import any YouTube playlist URL, or search to find one
- ❤️ **Liked Songs** — stored in the browser, with cached metadata
- 📑 **Queue panel** — reorder-free but replayable, works on every collection
- 🌙 **Dark UI** — Radix/shadcn primitives, Lucide icons, Sonner toasts

## 🚀 Tech Stack

- **React 18.3** + **TypeScript 5.6** (strict)
- **Vite 6.3** with the SWC transform
- **Tailwind CSS v4** via `@tailwindcss/vite`
- **Radix UI** / **shadcn/ui** components
- **Express 4** API server
- **Playwright** for the end-to-end check

## 📋 Prerequisites

- **Node.js 18+**
- **yt-dlp** (installed by `npm run setup`)
- **ffmpeg** — required for live streams and HLS-only tracks; install with
  `brew install ffmpeg` or `apt install ffmpeg`

## 🛠️ Installation

```bash
npm install
npm run setup   # creates venv/ and installs a current yt-dlp
```

`npm run setup` is worth re-running from time to time: a **stale yt-dlp still
resolves search results but is rejected (HTTP 403) on every media URL**, so the
app would search fine and then fail to play anything.

## 🎮 Usage

### Development

```bash
npm run dev
```

- Web UI: http://localhost:3000
- API: http://localhost:3001 (Vite proxies `/api` to it, so the browser only
  ever talks to one origin)

### Production

```bash
npm run build   # type-checks, then emits build/
npm start       # serves the built app *and* the API on one origin
```

Open http://127.0.0.1:4173 — Express serves the built SPA and `/api` together,
so there is no proxy or CORS step to get wrong.

### Verifying a change

```bash
npm run typecheck   # tsc --noEmit
npm test            # unit tests for the server logic
npm run verify      # full browser suite (needs a running server)
```

`npm run verify` drives a real browser through playback, pause/resume, seeking,
liking, search, the queue, lyrics, downloads, discovery and media-session
metadata, then exercises the streaming backend (live transcode, prefetch,
offline download, cache stats). It fails on any console error. Run it against
production with `BASE=http://127.0.0.1:4173 npm run verify`.

CI runs typecheck, tests and the build on every push (`.github/workflows/ci.yml`);
the network-bound browser suite runs nightly and on demand
(`.github/workflows/e2e.yml`).

## 📁 Project Structure

```
src/
├── components/            # Header, Sidebar, PlayerBar, QueuePanel, views
│   └── ui/                # shadcn/ui primitives
├── lib/
│   ├── playerStore.tsx    # audio element + queue/shuffle/repeat state
│   ├── playerContext.ts   # the player API consumed by components
│   ├── library.tsx        # liked songs, collections, backend health
│   ├── discovery.ts       # taste profile, rotating pool, home shelves
│   ├── browse.ts          # shelf fetching + debounced search
│   ├── navigation.ts      # cross-view navigation event bus
│   ├── api.ts             # typed fetch wrappers
│   ├── layout.ts          # shared shell offsets and grid classes
│   ├── format.ts          # duration/count formatting
│   └── types.ts
├── App.tsx
└── index.css              # Tailwind entry + design tokens

server/
├── index.mjs              # Express routes, HTTP range streaming
├── ytdlp.mjs              # yt-dlp resolution, search, playlist, download
├── lyrics.mjs             # LRCLIB lookup + cache
└── config.mjs             # PORT / HOST / media dir

test/server.test.mjs       # unit tests (node --test)
scripts/verify.mjs         # end-to-end browser suite
docs/                      # architecture + API reference
```

## 🔧 How playback works

1. You press play; the app requests `/api/stream/<videoId>`.
2. If the track is already cached in `.media/`, it is served from disk with
   HTTP range support (this is what makes seeking work in Safari).
3. Otherwise the server resolves the direct audio URL with yt-dlp — preferring
   `m4a` (AAC, plays natively everywhere) — and **proxies YouTube's CDN**,
   forwarding your `Range` header. Playback starts immediately.
4. While that first pass plays it is **teed to the cache**, and the player
   **prefetches the next track**, so replays and skips are instant.

Details worth knowing:

- **Live streams** (24/7 radio) are HLS manifests, not files. They are piped
  through ffmpeg into an endless AAC stream, so they play instantly and are
  never written to disk. They show a `LIVE` badge and have no seek bar.
- **Cache growth is bounded.** Played and downloaded tracks accumulate in
  `.media/` up to `MAX_CACHE_BYTES` (2 GB by default); the least-recently-used
  files are evicted automatically. Clear it any time from Settings, or delete
  the folder and let it rebuild.
- **Resolution is memoised.** The direct URL for a track is reused for ~20
  minutes, and the slow default `web` player client is skipped
  (`YTDLP_PLAYER_CLIENT`), which cuts first-play latency.

## ⚙️ Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` (`4173` via `npm start`) | API / app port |
| `HOST` | `127.0.0.1` | Bind address |
| `MEDIA_DIR` | `.media` | Audio cache location |
| `MAX_CACHE_BYTES` | `2147483648` (2 GB) | Cache budget before LRU eviction; `0` disables pruning |
| `SERVE_STATIC` | unset | `1` also serves the built SPA from this process |
| `STATIC_DIR` | `build` | Built SPA location when serving static |
| `ALLOW_CORS` | unset | Set to `1` to send CORS headers |
| `YTDLP_PATH` | unset | Explicit yt-dlp binary |
| `YTDLP_PLAYER_CLIENT` | `default,-web` | YouTube player clients to use (skip the slow `web` one) |
| `YTDLP_CONCURRENCY` | `3` | Max yt-dlp processes at once |
| `DOWNLOAD_CONCURRENCY` | `2` | Max cache downloads at once |
| `FFMPEG_LOCATION` | auto | Explicit ffmpeg directory |

## 🔒 Notes

Liked songs, downloads, playback positions, the queue and imported playlists all
live in this browser's `localStorage`; there is no server-side user data and no
accounts. Audio is streamed from YouTube through yt-dlp, so use it in line with
YouTube's terms — it is intended for personal listening.

## 📝 License

Source available. UI primitives from [shadcn/ui](https://ui.shadcn.com/) (MIT).
Photos from [Unsplash](https://unsplash.com).
