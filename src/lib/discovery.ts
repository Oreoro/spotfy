import { useMemo } from 'react';
import type { Track } from './types';

/**
 * A shelf is a titled, playable row backed by a real YouTube search. The home
 * page builds its shelves from the listener's own history plus a rotating pool,
 * so it is different for every person and changes from day to day.
 */
export interface Shelf {
  id: string;
  title: string;
  query: string;
  kind?: 'music' | 'podcast' | 'live' | 'audiobook';
}

/** Always present: these are destinations, not recommendations. */
export const FIXED_SHELVES: ReadonlyArray<Shelf> = [
  { id: 'podcasts', title: 'Podcasts', query: 'podcast full episode', kind: 'podcast' },
  { id: 'live', title: 'Live Radio', query: '24/7 live radio music', kind: 'live' },
  { id: 'audiobooks', title: 'Audiobooks', query: 'audiobook full', kind: 'audiobook' },
];

/**
 * The discovery pool. A handful are chosen each day (see `buildDiscoverShelves`)
 * so the page never looks stale, but the same day gives the same picks — which
 * keeps the server-side result cache warm.
 */
export const CURATED_POOL: ReadonlyArray<Shelf> = [
  { id: 'chill', title: 'Chill & Focus', query: 'lofi hip hop radio' },
  { id: 'rock', title: 'Rock Classics', query: 'classic rock hits' },
  { id: 'pop', title: 'Pop Hits', query: 'top pop hits' },
  { id: 'hiphop', title: 'Hip-Hop', query: 'hip hop hits playlist' },
  { id: 'rnb', title: 'R&B & Soul', query: 'rnb soul hits playlist' },
  { id: 'indie', title: 'Indie Gems', query: 'indie songs playlist' },
  { id: 'synthwave', title: 'Synthwave', query: 'synthwave retro mix' },
  { id: '90s', title: '90s Throwbacks', query: '90s hits playlist' },
  { id: '2000s', title: '2000s Nostalgia', query: '2000s hits playlist' },
  { id: 'bollywood', title: 'Bollywood Hits', query: 'bollywood hit songs' },
  { id: 'pakistani', title: 'Old Pakistani Songs', query: 'old Pakistani ghazal nazia hassan' },
  { id: 'kpop', title: 'K-Pop', query: 'kpop hits' },
  { id: 'latin', title: 'Latin Vibes', query: 'latin hits playlist' },
  { id: 'country', title: 'Country', query: 'country hits playlist' },
  { id: 'reggae', title: 'Reggae & Dub', query: 'reggae vibes playlist' },
  { id: 'workout', title: 'Workout Energy', query: 'workout motivation music' },
  { id: 'acoustic', title: 'Acoustic Covers', query: 'acoustic covers playlist' },
  { id: 'piano', title: 'Peaceful Piano', query: 'peaceful piano instrumental' },
  { id: 'jazz', title: 'Jazz Vibes', query: 'jazz coffee shop' },
  { id: 'classical', title: 'Classical', query: 'classical music greatest works' },
  { id: 'ambient', title: 'Ambient & Sleep', query: 'ambient sleep music' },
  { id: 'lofi', title: 'Lo-fi Beats', query: 'lofi beats to study to' },
  { id: 'throwback', title: 'Throwback Party', query: 'throwback party hits' },
  { id: 'guitar', title: 'Guitar Heroes', query: 'best guitar solos' },
];

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Still up?';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Good night';
}

/** A time-of-day shelf so the home page acknowledges when you are listening. */
export function timeOfDayShelf(now: Date = new Date()): Shelf {
  const h = now.getHours();
  if (h >= 5 && h < 12) return { id: 'tod-morning', title: 'Morning energy', query: 'upbeat morning playlist' };
  if (h >= 12 && h < 17) return { id: 'tod-afternoon', title: 'Afternoon focus', query: 'focus instrumental music' };
  if (h >= 17 && h < 22) return { id: 'tod-evening', title: 'Evening wind-down', query: 'chill evening songs' };
  return { id: 'tod-night', title: 'Late night', query: 'late night chill music' };
}

/**
 * Ranks artists from listening history. Recent plays are weighted by recency and
 * likes count extra, which is the whole "algorithm": pay attention to what was
 * actually listened to and surface more of it.
 */
export function topArtists(recent: Track[], likedTracks: Track[], limit = 4): string[] {
  const scores = new Map<string, number>();
  const add = (name: string, weight: number) => {
    if (!name || name === 'Unknown artist') return;
    scores.set(name, (scores.get(name) ?? 0) + weight);
  };
  recent.forEach((track, i) => add(track.artist, recent.length - i));
  likedTracks.forEach((track) => add(track.artist, 3));
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, limit);
}

/** Deterministic PRNG so a given seed always yields the same order. */
function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function daySeed(now: Date = new Date()): number {
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

/** Shelves derived from the listener: favourite artists, last track, last search. */
export function buildPersonalShelves(recent: Track[], likedTracks: Track[], searches: string[]): Shelf[] {
  const shelves: Shelf[] = [];
  // Lead with the freshest signal — what was just played — then the artists that
  // keep coming up, then the time of day.
  const seed = recent[0];
  if (seed) {
    shelves.push({
      id: 'algo-seed',
      title: `Because you played “${seed.title}”`,
      query: `${seed.artist} ${seed.title}`,
    });
  }
  topArtists(recent, likedTracks, 2).forEach((artist, i) => {
    shelves.push({ id: `algo-artist-${i}`, title: `More from ${artist}`, query: `${artist} greatest hits` });
  });
  shelves.push(timeOfDayShelf());
  const lastSearch = searches[0];
  if (lastSearch && shelves.length < 4) {
    shelves.push({ id: 'algo-search', title: `More like “${lastSearch}”`, query: lastSearch });
  }
  // A short, high-signal set: too many rows is worse than too few.
  return shelves.slice(0, 4);
}

/** A rotating slice of the discovery pool, stable for the day. */
export function buildDiscoverShelves(seed: number = daySeed()): Shelf[] {
  return seededShuffle(CURATED_POOL, seed).slice(0, 4);
}

/** Artists shown as quick chips: your top artists first, then a fallback cast. */
export function buildArtistChips(recent: Track[], likedTracks: Track[]): string[] {
  const fallback = ['Arijit Singh', 'Taylor Swift', 'Coldplay', 'Radiohead', 'The Weeknd', 'Nusrat Fateh Ali Khan'];
  const seen = new Set<string>();
  const chips: string[] = [];
  for (const name of [...topArtists(recent, likedTracks, 4), ...fallback]) {
    if (seen.has(name)) continue;
    seen.add(name);
    chips.push(name);
    if (chips.length >= 8) break;
  }
  return chips;
}

const POSITIONS_KEY = 'ytmusic.positions';

/** Reads saved playback positions (written by the player) without a store read. */
export function readPositions(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(POSITIONS_KEY) ?? '{}') as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value)) out[id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Tracks from recent history that were left partway through — the "continue
 * listening" row. Anything barely started or nearly finished is excluded.
 */
export function useContinueListening(recent: Track[]): Track[] {
  return useMemo(() => {
    const positions = readPositions();
    return recent.filter((track) => {
      const at = positions[track.id] ?? 0;
      if (at <= 15) return false;
      if (track.duration && at >= track.duration - 20) return false;
      return true;
    });
  }, [recent]);
}