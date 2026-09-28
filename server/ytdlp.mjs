import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { constants, createWriteStream } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MAX_CACHE_BYTES, YTDLPMEDIA_DIR } from './config.mjs';

/**
 * Resolved lazily. `command` may be a bare binary (spawned directly) or
 * "python -m yt_dlp" style, which we pass as leading args.
 */
let resolved = null;
let resolving = null;

// Resolved once, lazily. Passed to yt-dlp explicitly so a broken or missing
// ffmpeg on PATH produces a clear error instead of a silent format failure.
let ffmpegDir = null;
let ffmpegChecked = false;
let ffmpegPromise = null;

/**
 * Preferred formats, in order. Audio-only containers are tried first because
 * they play natively in every browser and need no post-processing. `best` is
 * the last resort: it can hand back a muxed video container, which is why long
 * videos used to be downloaded as multi-hundred-megabyte .mp4 files.
 */
const AUDIO_FORMAT = 'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio[ext=opus]/bestaudio/best';

/**
 * The default `web` player client is by far the slowest to extract (it is also
 * the one that most often demands a PO token). Skipping it cuts resolution from
 * ~15s to a few seconds while keeping the other clients' audio-only formats.
 * Override with YTDLP_PLAYER_CLIENT (e.g. `tv` or `web`) if a video needs it.
 */
function playerClientArgs() {
  const clients = process.env.YTDLP_PLAYER_CLIENT ?? 'default,-web';
  return clients ? ['--extractor-args', `youtube:player_client=${clients}`] : [];
}

export const AUDIO_MIME = {
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.opus': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ts': 'video/mp2t',
  '.m4v': 'video/mp4',
};

export function mimeForExt(ext) {
  const clean = String(ext ?? '').startsWith('.') ? String(ext) : `.${ext}`;
  return AUDIO_MIME[clean.toLowerCase()] ?? 'application/octet-stream';
}

async function resolveFfmpegLocation() {
  if (ffmpegChecked) return ffmpegDir;
  // Memoised as a promise: two callers arriving before the lookup settles must
  // not let the second one observe a not-yet-populated `ffmpegDir`.
  if (ffmpegPromise) return ffmpegPromise;
  ffmpegChecked = true;
  ffmpegPromise = (async () => {
    if (process.env.FFMPEG_LOCATION) {
      ffmpegDir = process.env.FFMPEG_LOCATION;
      return ffmpegDir;
    }
    const bin = await which('ffmpeg');
    ffmpegDir = bin ? path.dirname(bin) : null;
    return ffmpegDir;
  })();
  return ffmpegPromise;
}

async function resolveFfmpegBinary() {
  const dir = await resolveFfmpegLocation();
  if (!dir) return null;
  const bin = path.join(dir, 'ffmpeg');
  return (await exists(bin)) ? bin : null;
}

async function exists(p) {
  try {
    await access(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function which(bin) {
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, bin);
    if (await exists(candidate)) return candidate;
  }
  return null;
}

async function candidateList() {
  const candidates = [];
  if (process.env.YTDLP_PATH) candidates.push([process.env.YTDLP_PATH]);
  // Prefer the venv: a stale yt-dlp still resolves search fine but 403s or
  // stalls on every media URL, so it only fails once you press play.
  const venv = path.resolve('venv/bin/yt-dlp');
  if (await exists(venv)) candidates.push([venv]);

  const onPath = await which('yt-dlp');
  if (onPath) candidates.push([onPath]);

  candidates.push(['python3', ['-m', 'yt_dlp']]);
  candidates.push(['python', ['-m', 'yt_dlp']]);

  return candidates;
}

async function probe(command, prefixArgs) {
  const { stdout } = await run(command, [...prefixArgs, '--version'], 15_000);
  const version = stdout.trim();
  if (!/^\d{4}\.\d{2}\.\d{2}/.test(version)) throw new YtDlpError('unexpected version output');
  return { command, prefixArgs, version };
}

async function resolveYtDlp() {
  if (resolved) return resolved;
  if (resolving) return resolving;

  resolving = (async () => {
    const candidates = await candidateList();
    const failures = [];
    for (const [command, prefixArgs = []] of candidates) {
      try {
        resolved = await probe(command, prefixArgs);
        return resolved;
      } catch (err) {
        failures.push(`${command} (${err.message})`);
      }
    }
    throw new Error(
      `yt-dlp is not installed or not runnable. Tried: ${failures.join(', ')}. ` +
      'Install it (`brew install yt-dlp`, `pipx install yt-dlp`) or run `npm run setup`.',
    );
  })().finally(() => {
    resolving = null;
  });

  return resolving;
}

class YtDlpError extends Error {
  constructor(message, { exitCode = null, stderr = '' } = {}) {
    super(message);
    this.name = 'YtDlpError';
    this.exitCode = exitCode;
    this.stderr = stderr;
  }
}

/**
 * yt-dlp is CPU- and network-heavy. The home page fires several searches at
 * once, and spawning them all in parallel made every one of them slower than
 * running them a few at a time. This caps concurrent yt-dlp processes.
 */
const MAX_CONCURRENT_YTDLP = Math.max(1, Number(process.env.YTDLP_CONCURRENCY ?? 3));
let activeRuns = 0;
const runQueue = [];

async function acquireRunSlot() {
  if (activeRuns < MAX_CONCURRENT_YTDLP) {
    activeRuns += 1;
    return;
  }
  await new Promise((resolve) => runQueue.push(resolve));
  activeRuns += 1;
}

function releaseRunSlot() {
  activeRuns -= 1;
  const next = runQueue.shift();
  if (next) next();
}

async function run(command, args, timeoutMs) {
  await acquireRunSlot();
  try {
    return await runProcess(command, args, timeoutMs);
  } finally {
    releaseRunSlot();
  }
}

function runProcess(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new YtDlpError(`yt-dlp timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout.on('data', (d) => {
      stdout += d;
    });
    child.stderr.on('data', (d) => {
      // yt-dlp writes progress to stderr, so this is expected to be non-empty.
      stderr += d;
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new YtDlpError(`failed to run ${command}: ${err.message}`));
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new YtDlpError(firstErrorLine(stderr) || `yt-dlp exited with code ${code}`, { exitCode: code, stderr }));
    });
  });
}

function firstErrorLine(stderr) {
  const line = stderr
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('ERROR'));
  return line ?? null;
}

async function runJson(args, timeoutMs) {
  const { command, prefixArgs } = await resolveYtDlp();
  const { stdout } = await run(
    command,
    [...prefixArgs, ...args, ...playerClientArgs(), '--dump-json', '--no-warnings'],
    timeoutMs,
  );
  const trimmed = stdout.trim();
  if (!trimmed) throw new YtDlpError('yt-dlp returned no output');

  // --dump-json emits ONE object per line whenever the output is capped with
  // --playlist-end, and a single nested object otherwise. Parse per line
  // first, so a capped playlist is not silently truncated to its first entry.
  const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
  const objects = [];
  for (const line of lines) {
    try {
      objects.push(JSON.parse(line));
    } catch {
      /* fall through to a whole-document parse below */
    }
  }
  if (objects.length > 0) {
    // A multi-line pretty-printed document parses line-by-line only by luck;
    // if exactly one chunk parsed and there were several lines, it was nested.
    if (objects.length === 1 && lines.length > 1) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return objects;
      }
    }
    return objects;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    throw new YtDlpError('yt-dlp returned unparseable output');
  }
}

/** Retries a flaky lookup once before giving up; search/playlists are network-bound. */
async function withRetry(fn, attempts = 2) {
  let last;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (err) {
      last = err;
    }
  }
  throw last;
}

/** Small TTL memo so repeated searches/playlists/stream resolutions are instant. */
const memo = new Map();

function memoGet(key) {
  const entry = memo.get(key);
  if (!entry) return null;
  if (entry.expires < Date.now()) {
    memo.delete(key);
    return null;
  }
  return entry.value;
}

function memoSet(key, value, ttlMs) {
  memo.set(key, { value, expires: Date.now() + ttlMs });
}

/**
 * Search and playlist lookups are slow (a full YouTube round trip) but their
 * results barely change. They are persisted to disk as well as memory, so the
 * home shelves are instant on a revisit and survive a server restart. Stream
 * URLs are deliberately *not* persisted — they carry a short-lived signature.
 */
const META_DIR = path.join(YTDLPMEDIA_DIR, '.meta');

function metaPath(key) {
  return path.join(META_DIR, `${createHash('sha1').update(key).digest('hex')}.json`);
}

async function diskGet(key) {
  try {
    const parsed = JSON.parse(await readFile(metaPath(key), 'utf8'));
    if (!parsed || typeof parsed.expires !== 'number' || parsed.expires < Date.now()) return null;
    return parsed.value;
  } catch {
    return null;
  }
}

async function diskSet(key, value, ttlMs) {
  try {
    await mkdir(META_DIR, { recursive: true });
    await writeFile(metaPath(key), JSON.stringify({ value, expires: Date.now() + ttlMs }));
  } catch {
    /* the cache is best-effort; a read-only disk must not break playback */
  }
}

const SEARCH_TTL = 6 * 60 * 60 * 1000;
const PLAYLIST_TTL = 6 * 60 * 60 * 1000;

function bestThumb(thumbnails) {
  if (!Array.isArray(thumbnails) || thumbnails.length === 0) return null;
  const usable = thumbnails.filter((t) => typeof t?.url === 'string' && t.url);
  if (usable.length === 0) return null;
  return usable.reduce((best, t) => ((t.width ?? 0) > (best.width ?? 0) ? t : best)).url;
}

/**
 * Boundary decode: yt-dlp entries are huge, loosely typed and vary per extractor.
 * Everything the client sees has been through here.
 */
export function toTrack(entry, { channel } = {}) {
  if (!entry || typeof entry !== 'object') return null;
  const id = typeof entry.id === 'string' ? entry.id : null;
  if (!id || !/^[\w-]{1,64}$/.test(id)) return null;

  const duration = Number.isFinite(entry.duration) ? Math.round(entry.duration) : null;
  const artist =
    (typeof entry.artist === 'string' && entry.artist) ||
    (typeof entry.uploader === 'string' && entry.uploader) ||
    (typeof entry.channel === 'string' && entry.channel) ||
    channel ||
    'Unknown artist';

  // Flat search entries omit live_status; a missing duration on a flat entry is
  // the best signal that the result is a continuous stream. The authoritative
  // flag is attached when the stream itself is resolved.
  const isLive = entry.is_live === true || entry.live_status === 'is_live';

  return {
    id,
    title: typeof entry.title === 'string' ? entry.title : 'Unknown title',
    artist,
    duration,
    thumbnail: bestThumb(entry.thumbnails),
    url: typeof entry.webpage_url === 'string' ? entry.webpage_url : `https://www.youtube.com/watch?v=${id}`,
    viewCount: Number.isFinite(entry.view_count) ? entry.view_count : null,
    isLive,
  };
}

const VALID_ID = /^[\w-]{1,64}$/;

export function assertTrackId(id) {
  if (typeof id !== 'string' || !VALID_ID.test(id)) {
    throw new YtDlpError('invalid track id');
  }
  return id;
}

export async function searchTracks(query, limit = 20) {
  const count = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const key = `search:${count}:${query}`;
  const hit = memoGet(key);
  if (hit) return hit;
  const disk = await diskGet(key);
  if (disk) {
    memoSet(key, disk, 5 * 60 * 1000);
    return disk;
  }

  const target = `ytsearch${count}:${query}`;
  const raw = await withRetry(() => runJson([target, '--flat-playlist'], 45_000));
  const entries = Array.isArray(raw) ? raw : (raw?.entries ?? []);
  const tracks = entries.map((e) => toTrack(e)).filter(Boolean);
  memoSet(key, tracks, 5 * 60 * 1000);
  if (tracks.length > 0) diskSet(key, tracks, SEARCH_TTL);
  return tracks;
}

export async function getPlaylist(url) {
  const key = `playlist:${url}`;
  const hit = memoGet(key);
  if (hit) return hit;
  const disk = await diskGet(key);
  if (disk) {
    memoSet(key, disk, 10 * 60 * 1000);
    return disk;
  }

  // The flat pass returns one JSON object per track and drops the playlist's own
  // title/description, so a cheap second probe supplies those separately.
  const list = await withRetry(() => runJson([url, '--flat-playlist', '--playlist-end', '200'], 60_000));
  const entries = Array.isArray(list) ? list : (list?.entries ?? []);
  const tracks = entries.map((e) => toTrack(e)).filter(Boolean);
  const meta = await describePlaylist(url);
  const result = {
    title: meta?.title ?? (typeof list?.title === 'string' ? list.title : 'YouTube playlist'),
    description: meta?.description ?? '',
    thumbnail: tracks[0]?.thumbnail ?? null,
    channel: meta?.channel ?? null,
    count: tracks.length,
    tracks,
  };
  memoSet(key, result, 10 * 60 * 1000);
  if (tracks.length > 0) diskSet(key, result, PLAYLIST_TTL);
  return result;
}

/** Playlist-level metadata only, without walking the track list again. */
async function describePlaylist(url) {
  try {
    // --playlist-end 0 is rejected by yt-dlp, so fetch a single entry and read
    // the playlist-level fields off it. Those live under the `playlist_*` keys;
    // the bare `title` on this object is the *track's* title, not the playlist's.
    const result = await runJson([url, '--flat-playlist', '--playlist-end', '1'], 45_000);
    // A capped flat listing arrives as an array of track objects, each carrying
    // the playlist-level fields; an uncapped one arrives as a nested object.
    const raw = Array.isArray(result) ? result[0] : result;
    if (!raw || typeof raw !== 'object') return null;
    const title = typeof raw?.playlist_title === 'string' ? raw.playlist_title : null;
    const channel = typeof raw?.playlist_channel === 'string' ? raw.playlist_channel : null;
    if (!title) return null;
    return {
      title,
      description: typeof raw?.playlist_description === 'string' ? raw.playlist_description.slice(0, 1000) : '',
      channel,
    };
  } catch {
    // Metadata is a nicety; the track list is what the user came for.
    return null;
  }
}

/**
 * A single-video lookup arrives as a one-element array because runJson parses
 * output line-by-line (which is what makes capped playlists work). Callers that
 * expect one object unwrap it here.
 */
function firstObject(raw) {
  return Array.isArray(raw) ? raw[0] : raw;
}

export async function getTrack(id) {
  assertTrackId(id);
  const raw = await runJson([`https://www.youtube.com/watch?v=${id}`, '--no-playlist', '-f', AUDIO_FORMAT], 45_000);
  return toTrack(firstObject(raw));
}

function toStreamInfo(raw, id) {
  const url = typeof raw?.url === 'string' && raw.url ? raw.url : null;
  if (!url) throw new YtDlpError('yt-dlp returned no stream URL');
  const ext = typeof raw.ext === 'string' ? raw.ext : 'm4a';
  const protocol = typeof raw.protocol === 'string' ? raw.protocol : '';
  const isLive = raw.is_live === true || raw.live_status === 'is_live';
  const httpHeaders = {};
  if (raw.http_headers && typeof raw.http_headers === 'object') {
    for (const [k, v] of Object.entries(raw.http_headers)) {
      if (typeof v === 'string' && v) httpHeaders[k] = v;
    }
  }
  // HLS/DASH sources hand back a manifest or fragment list rather than a
  // progressive file, so they are routed through ffmpeg instead of proxied.
  const transcode = isLive || /m3u8|dash/i.test(protocol);

  return {
    id,
    url,
    ext,
    mime: mimeForExt(ext),
    protocol,
    isLive,
    transcode,
    duration: Number.isFinite(raw.duration) ? Math.round(raw.duration) : null,
    filesize: Number.isFinite(raw.filesize)
      ? raw.filesize
      : (Number.isFinite(raw.filesize_approx) ? raw.filesize_approx : null),
    httpHeaders,
    title: typeof raw.title === 'string' ? raw.title : null,
    artist: typeof raw.artist === 'string' ? raw.artist
      : (typeof raw.uploader === 'string' ? raw.uploader : null),
    thumbnail: bestThumb(raw.thumbnails),
  };
}

/**
 * Resolves the direct media URL and the metadata the HTTP layer needs to stream
 * it. Cached briefly in memory: the signed googlevideo URL expires after a few
 * hours, and re-resolving on every range request would add seconds of latency.
 */
export async function resolveStream(id) {
  assertTrackId(id);
  const key = `stream:${id}`;
  const hit = memoGet(key);
  if (hit) return hit;

  const raw = await runJson(
    [`https://www.youtube.com/watch?v=${id}`, '--no-playlist', '-f', AUDIO_FORMAT],
    60_000,
  );
  const info = toStreamInfo(firstObject(raw), id);
  // Live URLs go stale almost immediately; cache them for far less time.
  memoSet(key, info, info.isLive ? 60 * 1000 : 20 * 60 * 1000);
  return info;
}

/**
 * Opens the upstream media URL, forwarding the client's Range header so seeking
 * is handled by YouTube's CDN rather than by us. Returns the raw web response.
 */
export async function openUpstream(info, rangeHeader) {
  const headers = { ...info.httpHeaders };
  if (rangeHeader) headers.Range = rangeHeader;
  const upstream = await fetch(info.url, { headers, redirect: 'follow' });
  if (!upstream.ok && upstream.status !== 206) {
    throw new YtDlpError(`upstream media responded HTTP ${upstream.status}`);
  }
  return upstream;
}

/**
 * Pipes an HLS/live source through ffmpeg into a browser-playable ADTS AAC
 * stream. This is what makes 24/7 radio work: instead of downloading forever
 * into a file, the live audio is remuxed and forwarded as it arrives.
 */
export async function spawnLiveTranscode(info) {
  const ffmpeg = await resolveFfmpegBinary();
  if (!ffmpeg) {
    throw new YtDlpError('ffmpeg is required for live streams. Install it with `brew install ffmpeg`.');
  }
  const args = ['-hide_banner', '-loglevel', 'error'];
  const ua = info.httpHeaders['User-Agent'];
  if (ua) args.push('-user_agent', ua);
  args.push('-i', info.url, '-vn', '-c:a', 'aac', '-b:a', '160k', '-f', 'adts', 'pipe:1');
  const child = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'ignore'] });
  return child;
}

export function audioFileFor(id, ext = 'm4a') {
  return path.join(YTDLPMEDIA_DIR, `${id}.${ext}`);
}

export async function findAudioFile(id) {
  const preferred = audioFileFor(id);
  try {
    await access(preferred, constants.R_OK);
    return preferred;
  } catch {
    /* fall through to a directory scan: yt-dlp may have picked webm/opus */
  }
  let entries;
  try {
    entries = await readdir(YTDLPMEDIA_DIR);
  } catch {
    return null;
  }
  // Skip yt-dlp's ".temp"/".part" sidecars: they are the partially written
  // target of an interrupted download, and serving one plays as a truncated file.
  const match = entries.find(
    (name) => name.startsWith(`${id}.`) && !name.includes('.temp.') && !name.endsWith('.part'),
  );
  if (!match) return null;
  const file = path.join(YTDLPMEDIA_DIR, match);
  try {
    await access(file, constants.R_OK);
    return file;
  } catch {
    return null;
  }
}

async function downloadAudio(candidate, id) {
  const args = [
    ...candidate.prefixArgs,
    `https://www.youtube.com/watch?v=${id}`,
    '-f',
    AUDIO_FORMAT,
    ...playerClientArgs(),
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--no-part',
    '-o',
    path.join(YTDLPMEDIA_DIR, `${id}.%(ext)s`),
  ];
  if (ffmpegDir) args.push('--ffmpeg-location', ffmpegDir);
  // HLS-only tracks are assembled segment-by-segment and are much slower than a
  // plain progressive download, so these get a longer budget.
  await run(candidate.command, args, 600_000);
}

/** Downloads the already-resolved progressive URL straight to disk. */
async function downloadDirect(info) {
  const target = audioFileFor(info.id, info.ext);
  const part = `${target}.part`;
  const upstream = await fetch(info.url, { headers: info.httpHeaders });
  if (!upstream.ok || !upstream.body) {
    throw new YtDlpError(`download failed (HTTP ${upstream.status})`);
  }
  try {
    await pipeline(Readable.fromWeb(upstream.body), createWriteStream(part));
    await rename(part, target);
  } catch (err) {
    await unlink(part).catch(() => {});
    throw err;
  }
  return target;
}

const MEDIA_403 = /HTTP Error 403/;

/**
 * A yt-dlp that is too old still resolves metadata but is rejected on every
 * media URL. Rather than making the user diagnose that, fall through to the
 * remaining candidates and adopt the first one that can actually download.
 */
async function demoteAndRetry(id) {
  resolved = null;
  const candidates = await candidateList();
  const failures = [];
  for (const candidate of candidates) {
    let probed = null;
    try {
      probed = await probe(candidate[0], candidate[1] ?? []);
      await downloadAudio(probed, id);
      resolved = probed;
      return;
    } catch (err) {
      failures.push(`${probed?.version ?? candidate[0]}: ${err.message}`);
    }
  }
  throw new YtDlpError(
    'Every yt-dlp available was rejected when downloading the audio (HTTP 403). ' +
      'They are all out of date. Run `npm run setup` to install a current one, or ' +
      '`pipx install yt-dlp` / `brew upgrade yt-dlp`.',
  );
}

/** Downloads for the same track are shared instead of racing. */
const inflight = new Map();

/**
 * Cache writes (prefetch, offline download, stream tee) share a small pool.
 * Hover-prefetching a long list can request many at once; running them all in
 * parallel would saturate bandwidth and the disk for no benefit.
 */
const MAX_CONCURRENT_DOWNLOADS = Math.max(1, Number(process.env.DOWNLOAD_CONCURRENCY ?? 2));
let activeDownloads = 0;
const downloadQueue = [];

async function acquireDownloadSlot() {
  if (activeDownloads < MAX_CONCURRENT_DOWNLOADS) {
    activeDownloads += 1;
    return;
  }
  await new Promise((resolve) => downloadQueue.push(resolve));
  activeDownloads += 1;
}

function releaseDownloadSlot() {
  activeDownloads -= 1;
  const next = downloadQueue.shift();
  if (next) next();
}

/** True while a track is being written to the cache (by prefetch, download or tee). */
export function isCaching(id) {
  return inflight.has(id) || teeing.has(id);
}

const teeing = new Set();

/** Marks a stream-through write so a concurrent prefetch does not also download. */
export function markTeeing(id, active) {
  if (active) teeing.add(id);
  else teeing.delete(id);
}

/**
 * Guarantees a complete, playable file in the cache. Used for offline downloads
 * and for prefetching the next track. Live streams are rejected here so a
 * prefetch can never turn into an endless download.
 */
export function ensureAudioFile(id) {
  assertTrackId(id);
  const existing = inflight.get(id);
  if (existing) return existing;

  const job = (async () => {
    const cached = await findAudioFile(id);
    if (cached) return { file: cached, cached: true };

    const info = await resolveStream(id);
    if (info.isLive) {
      throw new YtDlpError('Live streams are played directly and cannot be downloaded.');
    }

    await resolveFfmpegLocation();
    await acquireDownloadSlot();
    let file = null;
    try {
      try {
        file = await downloadDirect(info);
      } catch (err) {
        if (err instanceof YtDlpError && MEDIA_403.test(err.stderr ?? '')) {
          await demoteAndRetry(id);
        } else {
          // A direct URL can fail (expired signature, throttling); yt-dlp retries.
          const candidate = await resolveYtDlp();
          try {
            await downloadAudio(candidate, id);
          } catch (fallbackErr) {
            if (fallbackErr instanceof YtDlpError && MEDIA_403.test(fallbackErr.stderr ?? '')) {
              await demoteAndRetry(id);
            } else {
              throw fallbackErr;
            }
          }
        }
        file = await findAudioFile(id);
      }
    } finally {
      releaseDownloadSlot();
    }

    if (!file) file = await findAudioFile(id);
    if (!file) throw new YtDlpError('yt-dlp finished but produced no audio file');
    const info2 = await stat(file);
    if (info2.size === 0) {
      await unlink(file).catch(() => {});
      throw new YtDlpError('downloaded audio file is empty');
    }
    pruneCache().catch(() => {});
    return { file, cached: false };
  })().finally(() => inflight.delete(id));

  inflight.set(id, job);
  return job;
}

/** Total bytes currently held in the cache, excluding in-progress partials. */
export async function cacheStats() {
  let entries = [];
  try {
    entries = await readdir(YTDLPMEDIA_DIR);
  } catch {
    return { count: 0, bytes: 0, limit: MAX_CACHE_BYTES };
  }
  let bytes = 0;
  let count = 0;
  for (const name of entries) {
    if (name.endsWith('.part') || name.includes('.temp.')) continue;
    try {
      const s = await stat(path.join(YTDLPMEDIA_DIR, name));
      if (s.isFile()) {
        bytes += s.size;
        count += 1;
      }
    } catch {
      /* raced with a delete */
    }
  }
  return { count, bytes, limit: MAX_CACHE_BYTES };
}

/**
 * Evicts least-recently-used tracks until the cache is back under its budget,
 * and drops abandoned partial downloads. Without this the cache grows forever.
 */
export async function pruneCache() {
  if (!Number.isFinite(MAX_CACHE_BYTES) || MAX_CACHE_BYTES <= 0) {
    return { removed: 0, bytes: 0 };
  }
  let entries;
  try {
    entries = await readdir(YTDLPMEDIA_DIR);
  } catch {
    return { removed: 0, bytes: 0 };
  }

  const files = [];
  let total = 0;
  const stalePart = 60 * 60 * 1000;
  for (const name of entries) {
    const full = path.join(YTDLPMEDIA_DIR, name);
    try {
      const s = await stat(full);
      if (!s.isFile()) continue;
      if (name.endsWith('.part') || name.includes('.temp.')) {
        if (Date.now() - s.mtimeMs > stalePart) await unlink(full).catch(() => {});
        continue;
      }
      files.push({ full, size: s.size, used: Math.max(s.atimeMs, s.mtimeMs) });
      total += s.size;
    } catch {
      /* raced with a delete */
    }
  }

  files.sort((a, b) => a.used - b.used);
  let removed = 0;
  for (const file of files) {
    if (total <= MAX_CACHE_BYTES) break;
    try {
      await unlink(file.full);
      total -= file.size;
      removed += 1;
    } catch {
      /* raced with a delete */
    }
  }
  return { removed, bytes: total };
}

export async function clearCache() {
  let entries;
  try {
    entries = await readdir(YTDLPMEDIA_DIR);
  } catch {
    return { removed: 0 };
  }
  let removed = 0;
  for (const name of entries) {
    try {
      await unlink(path.join(YTDLPMEDIA_DIR, name));
      removed += 1;
    } catch {
      /* raced with a delete */
    }
  }
  return { removed };
}

export async function health() {
  try {
    const { version } = await resolveYtDlp();
    const ffmpeg = await resolveFfmpegBinary();
    return { ok: true, version, ffmpeg: Boolean(ffmpeg) };
  } catch (err) {
    return { ok: false, version: null, error: err.message };
  }
}