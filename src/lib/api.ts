import type { Playlist, Track } from './types';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body?.error) return body.error;
  } catch {
    /* fall through to the status text */
  }
  return res.statusText || `request failed (${res.status})`;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new ApiError(await readError(res), res.status);
  return (await res.json()) as T;
}

async function postJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { method: 'POST', signal });
  if (!res.ok) throw new ApiError(await readError(res), res.status);
  return (await res.json()) as T;
}

async function deleteJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { method: 'DELETE', signal });
  if (!res.ok) throw new ApiError(await readError(res), res.status);
  return (await res.json()) as T;
}

export function searchTracks(query: string, signal?: AbortSignal, limit = 25): Promise<{ tracks: Track[] }> {
  return getJson(`/api/search?q=${encodeURIComponent(query)}&limit=${limit}`, signal);
}

export function fetchPlaylist(url: string, signal?: AbortSignal): Promise<Playlist> {
  return getJson(`/api/playlists?url=${encodeURIComponent(url)}`, signal);
}

export interface Health {
  ok: boolean;
  version: string | null;
  error?: string;
  ffmpeg?: boolean;
}

export function fetchHealth(signal?: AbortSignal): Promise<Health> {
  return getJson('/api/health', signal);
}

/** Warms the cache for the track the player is about to reach. */
export function prefetchTrack(id: string, signal?: AbortSignal): Promise<{ status: string }> {
  return getJson(`/api/prefetch/${encodeURIComponent(id)}`, signal);
}

/** Saves a track to disk so it plays without touching the network. */
export function downloadTrack(id: string, signal?: AbortSignal): Promise<{ ok: boolean; cached: boolean; bytes: number }> {
  return postJson(`/api/download/${encodeURIComponent(id)}`, signal);
}

export interface CacheStats {
  count: number;
  bytes: number;
  limit: number;
}

export function fetchCache(signal?: AbortSignal): Promise<CacheStats> {
  return getJson('/api/cache', signal);
}

export function clearCache(signal?: AbortSignal): Promise<{ removed: number }> {
  return deleteJson('/api/cache', signal);
}

export interface Lyrics {
  found: boolean;
  plain: string | null;
  synced: string | null;
  instrumental: boolean;
}

export function fetchLyrics(
  params: { artist: string; title: string; duration?: number | null },
  signal?: AbortSignal,
): Promise<Lyrics> {
  const query = new URLSearchParams({ artist: params.artist, title: params.title });
  if (params.duration) query.set('duration', String(Math.round(params.duration)));
  return getJson(`/api/lyrics?${query.toString()}`, signal);
}
