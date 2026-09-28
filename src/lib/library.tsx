import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchHealth, fetchPlaylist, type Health } from './api';
import { usePlayer } from './playerContext';
import { EMPTY_COLLECTION_ID, type Collection, type Track } from './types';

const LIKED_TRACKS_KEY = 'ytmusic.likedTracks';

function isTrackLike(value: unknown): value is Track {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Track).id === 'string' &&
    typeof (value as Track).title === 'string'
  );
}

function readCachedTracks(): Track[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LIKED_TRACKS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isTrackLike) : [];
  } catch {
    return [];
  }
}

function writeCachedTracks(tracks: Track[]): void {
  try {
    localStorage.setItem(LIKED_TRACKS_KEY, JSON.stringify(tracks));
  } catch {
    /* quota exceeded: in-memory list is still correct */
  }
}

export const LIKED_COLLECTION: Collection = {
  id: EMPTY_COLLECTION_ID,
  title: 'Liked Songs',
  kind: 'liked',
};

export const DOWNLOADS_COLLECTION: Collection = {
  id: 'downloads',
  title: 'Downloads',
  kind: 'downloads',
};

export interface LibraryApi {
  health: Health | null;
  likedTracks: Track[];
  likedCollection: Collection;
  downloads: Track[];
  downloadsCollection: Collection;
  collections: Collection[];
  importing: boolean;
  importError: string | null;
  clearImportError: () => void;
  importPlaylist: (urlOrQuery: string) => Promise<Collection | null>;
  rememberTrack: (track: Track) => void;
}

const LibraryContext = createContext<LibraryApi | null>(null);

/**
 * Library state is shared rather than per-hook: the sidebar, player bar and every
 * view read the same liked count, and a health probe should run once per app
 * load instead of once per consumer.
 */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const player = usePlayer();
  const [health, setHealth] = useState<Health | null>(null);
  const [cachedTracks, setCachedTracks] = useState<Track[]>(readCachedTracks);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then(setHealth)
      .catch(() => {
        if (controller.signal.aborted) return;
        setHealth({ ok: false, version: null, error: 'Backend unreachable' });
      });
    return () => controller.abort();
  }, []);

  // Liked ids live in the player store; track metadata is cached here so the
  // Liked Songs view renders without a round trip to YouTube. A track can be
  // liked from search, the home shelves or the player bar, so the id is resolved
  // against anything already seen this session rather than relying on the view
  // that happened to render it to call rememberTrack.
  useEffect(() => {
    setCachedTracks((prev) => {
      const byId = new Map(prev.map((t) => [t.id, t]));
      for (const track of player.queue) byId.set(track.id, track);
      const next = player.liked.flatMap((id) => {
        const cached = byId.get(id);
        return cached ? [cached] : [];
      });
      if (next.length === prev.length && next.every((t, i) => t.id === prev[i]?.id)) return prev;
      writeCachedTracks(next);
      return next;
    });
  }, [player.liked, player.queue]);

  const rememberTrack = useCallback((track: Track) => {
    setCachedTracks((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      const next = [{ ...track }, ...prev];
      writeCachedTracks(next);
      return next;
    });
  }, []);

  // The player is the outer provider and the library the inner one, so the
  // library hands the player a callback instead of the two importing each other.
  useEffect(() => {
    player.registerLikedTrackHandler(rememberTrack);
    return () => player.registerLikedTrackHandler(null);
  }, [player, rememberTrack]);

  const importPlaylist = useCallback(
    async (urlOrQuery: string): Promise<Collection | null> => {
      const input = urlOrQuery.trim();
      if (!input) return null;
      setImporting(true);
      setImportError(null);
      try {
        const target = /^https?:\/\//i.test(input)
          ? input
          : `https://www.youtube.com/results?search_query=${encodeURIComponent(input)}`;
        const playlist = await fetchPlaylist(target);
        if (playlist.tracks.length === 0) {
          setImportError('No playable tracks found in that playlist.');
          return null;
        }
        const collection: Collection = {
          id: `yt:${target}`,
          title: playlist.title,
          kind: 'imported',
          url: target,
        };
        player.addCollection(collection);
        return collection;
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Could not import that playlist');
        return null;
      } finally {
        setImporting(false);
      }
    },
    [player],
  );

  const clearImportError = useCallback(() => setImportError(null), []);

  return (
    <LibraryContext.Provider
      value={{
        health,
        likedTracks: cachedTracks,
        likedCollection: LIKED_COLLECTION,
        downloads: player.downloads,
        downloadsCollection: DOWNLOADS_COLLECTION,
        collections: [LIKED_COLLECTION, DOWNLOADS_COLLECTION, ...player.collections],
        importing,
        importError,
        clearImportError,
        importPlaylist,
        rememberTrack,
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
}

export function useLibrary(): LibraryApi {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside <LibraryProvider>');
  return ctx;
}
