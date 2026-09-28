# Contributing

Thanks for taking a look. This is a small, self-contained project; the notes
below are everything you need to run it, change it and get a change merged.

## Requirements

- **Node.js 18+**
- **yt-dlp** — `npm run setup` installs it into `venv/`, or install it yourself
- **ffmpeg** — required for live streams and HLS-only tracks (`brew install ffmpeg` / `apt install ffmpeg`)

## Getting started

```bash
npm run setup     # optional: provisions venv/bin/yt-dlp
npm run dev       # API on :3001, Vite on :3000
```

Open http://127.0.0.1:3000. Production is `npm run build && npm start`
(http://127.0.0.1:4173, one origin).

## Before you open a pull request

Run the same checks CI runs:

```bash
npm run typecheck   # tsc --noEmit
npm test            # node --test
npm run build       # typecheck + vite build
```

If your change touches playback, search or the UI, also run the browser suite
against a running server:

```bash
npm run build && npm start          # in one terminal
BASE=http://127.0.0.1:4173 npm run verify   # in another
```

The suite drives a real Chromium instance through playback, seeking, queue
editing, lyrics, discovery and the streaming backend, and fails on any console
error. It needs network access to YouTube, so it is allowed to fail on CI (the
`E2E` workflow runs nightly / on demand).

## Project layout

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). In short:

- `server/` — Express API and the yt-dlp/ffmpeg streaming layer (plain `.mjs`)
- `src/lib/` — state (player, library, discovery), API client, helpers
- `src/components/` — UI, with shadcn/ui primitives under `components/ui/`
- `scripts/` — `setup-ytdlp.mjs` and the end-to-end `verify.mjs`

## Style

- TypeScript on the front end, ES modules on the server. No comments that just
  restate the code — explain *why*, especially around the yt-dlp/ffmpeg edge
  cases.
- Keep the player's public surface in `src/lib/playerContext.ts` in sync when
  you add to the store.
- Prefer extending the existing primitives (Button, ScrollArea, Switch…) over
  new dependencies.

## Reporting bugs

Open an issue with your OS, Node/yt-dlp/ffmpeg versions (`curl localhost:3001/api/health`),
what you expected, and what happened. The server log is helpful for playback
problems.