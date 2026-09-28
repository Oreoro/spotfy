import { createReadStream, createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { finished } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { stat, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { ALLOW_CORS, HOST, PORT, SERVE_STATIC, STATIC_DIR, YTDLPMEDIA_DIR } from './config.mjs';
import {
  audioFileFor, cacheStats, clearCache, ensureAudioFile, findAudioFile, getPlaylist, getTrack,
  health, isCaching, markTeeing, mimeForExt, openUpstream, pruneCache, resolveStream,
  searchTracks, spawnLiveTranscode,
} from './ytdlp.mjs';
import { getLyrics } from './lyrics.mjs';

mkdirSync(YTDLPMEDIA_DIR, { recursive: true });

const app = express();
app.disable('x-powered-by');

if (ALLOW_CORS) {
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    next();
  });
}

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function audioMime(file) {
  return mimeForExt(path.extname(file));
}

/** Serves a complete cached file with HTTP range support (needed to seek). */
async function serveFile(file, req, res) {
  const info = await stat(file);
  const mime = audioMime(file);

  const range = req.headers.range;
  if (!range) {
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': info.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    createReadStream(file).pipe(res);
    return;
  }

  // Seek support: Safari will not scrub an <audio> element without this.
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) {
    res.status(416).setHeader('Content-Range', `bytes */${info.size}`).end();
    return;
  }
  const [, rawStart, rawEnd] = match;
  const start = rawStart === '' ? Math.max(info.size - Number(rawEnd), 0) : Number(rawStart);
  const end = rawEnd === '' || rawStart === '' ? info.size - 1 : Math.min(Number(rawEnd), info.size - 1);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= info.size) {
    res.status(416).setHeader('Content-Range', `bytes */${info.size}`).end();
    return;
  }

  res.writeHead(206, {
    'Content-Type': mime,
    'Content-Length': end - start + 1,
    'Content-Range': `bytes ${start}-${end}/${info.size}`,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  createReadStream(file, { start, end }).pipe(res);
}

/**
 * Streams a live/HLS source through ffmpeg. The first chunk is awaited before
 * the status line is sent, so a failed transcode still surfaces as an error
 * instead of a 200 with an empty body.
 */
async function serveLive(info, req, res) {
  const child = await spawnLiveTranscode(info);
  const first = await new Promise((resolve, reject) => {
    const cleanup = () => {
      child.stdout.off('data', onData);
      child.off('error', onError);
      child.off('close', onClose);
    };
    const onData = (chunk) => { cleanup(); resolve(chunk); };
    const onError = (err) => { cleanup(); reject(err); };
    const onClose = () => { cleanup(); reject(new Error('live stream ended before any audio arrived')); };
    child.stdout.once('data', onData);
    child.once('error', onError);
    child.once('close', onClose);
  });

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    child.kill('SIGKILL');
  };
  req.on('close', cleanup);
  child.on('error', () => { if (!res.writableEnded) res.end(); });
  child.on('close', () => { if (!res.writableEnded) res.end(); });

  res.writeHead(200, {
    'Content-Type': 'audio/aac',
    'Cache-Control': 'no-store',
  });
  res.write(first);
  child.stdout.pipe(res);
  await finished(res).catch(() => {});
  cleanup();
}

/**
 * Streams a progressive (non-live) track by proxying YouTube's CDN, forwarding
 * Range so seeking works immediately. While the first full pass plays it is
 * teed to the cache, so the same track is instant and offline next time.
 */
async function serveProgressive(info, req, res) {
  const range = req.headers.range;
  const upstream = await openUpstream(info, range);
  const length = upstream.headers.get('content-length');
  const contentRange = upstream.headers.get('content-range');

  const headers = {
    'Content-Type': info.mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  if (length) headers['Content-Length'] = length;
  if (contentRange) headers['Content-Range'] = contentRange;
  res.writeHead(upstream.status, headers);

  const source = Readable.fromWeb(upstream.body);

  // Only tee a request for the *whole* stream from byte 0. A bounded range
  // (bytes=0-200000) is a partial read, and caching it would store a truncated
  // file that later plays as if it were complete.
  const trimmedRange = (range ?? '').trim();
  const fromStart = trimmedRange === '' || trimmedRange === 'bytes=0-';
  const cacheable = fromStart && !isCaching(info.id) && !(await findAudioFile(info.id));
  const partPath = `${audioFileFor(info.id, info.ext)}.part`;
  const sink = cacheable ? createWriteStream(partPath) : null;
  if (sink) markTeeing(info.id, true);

  let complete = false;
  source.on('data', (chunk) => {
    sink?.write(chunk);
  });
  source.on('end', () => { complete = true; });
  source.on('error', () => { if (!res.writableEnded) res.destroy(); });
  res.on('close', () => { if (!res.writableEnded) source.destroy(); });

  source.pipe(res);
  await finished(res).catch(() => {});

  if (sink) {
    sink.end();
    // `complete` means the upstream body ended on its own. If the client seeks
    // away or the upstream errors, the source is destroyed and this stays false,
    // so a partial read can never be promoted to a finished cache file.
    if (complete) await rename(partPath, audioFileFor(info.id, info.ext)).catch(() => {});
    else await unlink(partPath).catch(() => {});
    markTeeing(info.id, false);
  }
}

app.get('/api/health', asyncRoute(async (_req, res) => {
  res.json(await health());
}));

app.get('/api/search', asyncRoute(async (req, res) => {
  const query = String(req.query.q ?? '').trim();
  if (!query) {
    res.status(400).json({ error: 'missing query parameter q' });
    return;
  }
  res.json({ tracks: await searchTracks(query, req.query.limit) });
}));

app.get('/api/tracks/:id', asyncRoute(async (req, res) => {
  const track = await getTrack(req.params.id);
  // An unresolvable id is a 404, not a 200 carrying null: the client cannot
  // otherwise tell a real empty response from a failed lookup.
  if (!track) {
    res.status(404).json({ error: `no track found for id ${req.params.id}` });
    return;
  }
  res.json({ track });
}));

app.get('/api/playlists', asyncRoute(async (req, res) => {
  const url = String(req.query.url ?? '').trim();
  if (!url) {
    res.status(400).json({ error: 'missing query parameter url' });
    return;
  }
  res.json(await getPlaylist(url));
}));

app.get('/api/lyrics', asyncRoute(async (req, res) => {
  const title = String(req.query.title ?? '').trim();
  if (!title) {
    res.status(400).json({ error: 'missing query parameter title' });
    return;
  }
  const duration = Number(req.query.duration);
  res.json(await getLyrics({
    artist: String(req.query.artist ?? '').trim(),
    title,
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
  }));
}));

app.get('/api/stream/:id', asyncRoute(async (req, res) => {
  const id = req.params.id;
  const cached = await findAudioFile(id);
  if (cached) {
    await serveFile(cached, req, res);
    return;
  }
  const info = await resolveStream(id);
  if (info.transcode) await serveLive(info, req, res);
  else await serveProgressive(info, req, res);
}));

/** Fire-and-forget cache warm-up for the track the player is about to reach. */
app.get('/api/prefetch/:id', asyncRoute(async (req, res) => {
  const id = req.params.id;
  const cached = await findAudioFile(id);
  if (cached) {
    res.json({ status: 'cached' });
    return;
  }
  ensureAudioFile(id).catch(() => {});
  res.status(202).json({ status: 'downloading' });
}));

/** Explicit offline download; resolves once the file is fully on disk. */
app.post('/api/download/:id', asyncRoute(async (req, res) => {
  const { file, cached } = await ensureAudioFile(req.params.id);
  const info = await stat(file);
  res.json({ ok: true, cached, bytes: info.size });
}));

app.get('/api/cache', asyncRoute(async (_req, res) => {
  res.json(await cacheStats());
}));

app.delete('/api/cache', asyncRoute(async (_req, res) => {
  res.json(await clearCache());
}));

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'not found' });
});

// Production: serve the built SPA from the same origin as the API.
if (SERVE_STATIC) {
  if (!existsSync(STATIC_DIR)) {
    console.warn(`[api] SERVE_STATIC is on but ${STATIC_DIR} does not exist — run \`npm run build\` first.`);
  } else {
    app.use(express.static(STATIC_DIR, { index: 'index.html' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(STATIC_DIR, 'index.html'));
    });
  }
}

app.use((err, _req, res, _next) => {
  // Once a stream has started there is no status line left to change; drop the
  // connection so the client fails over rather than hanging on a broken body.
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const status = /invalid track id|missing query/i.test(err?.message ?? '') ? 400 : 502;
  console.error(`[api] ${err?.message ?? err}`);
  res.status(status).json({ error: err?.message ?? 'request failed' });
});

app.listen(PORT, HOST, () => {
  console.log(`[api] listening on http://${HOST}:${PORT}`);
  console.log(`[api] media cache: ${YTDLPMEDIA_DIR}`);
  pruneCache()
    .then(({ removed }) => {
      if (removed > 0) console.log(`[api] pruned ${removed} cached track(s)`);
    })
    .catch(() => {});
  health().then((h) => {
    if (h.ok) console.log(`[api] yt-dlp ${h.version}${h.ffmpeg ? '' : ' (ffmpeg missing: live streams disabled)'}`);
    else console.warn(`[api] yt-dlp unavailable: ${h.error}`);
  });
});