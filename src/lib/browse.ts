import { useEffect, useRef, useState } from 'react';
import { searchTracks } from './api';
import type { Shelf } from './discovery';
import type { Collection, Track } from './types';

export type { Shelf } from './discovery';

export function curatedCollection(shelf: { id: string; title: string }): Collection {
  return { id: `curated:${shelf.id}`, title: shelf.title, kind: 'curated' };
}

export interface SearchState {
  query: string;
  tracks: Track[];
  loading: boolean;
  error: string | null;
}

/** Debounced live search against yt-dlp; stale responses are discarded. */
export function useTrackSearch(query: string): SearchState {
  const [state, setState] = useState<SearchState>({ query: '', tracks: [], loading: false, error: null });

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setState({ query: '', tracks: [], loading: false, error: null });
      return;
    }
    const controller = new AbortController();
    setState((prev) => ({ ...prev, query: trimmed, loading: true, error: null }));
    const timer = setTimeout(() => {
      searchTracks(trimmed, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setState({ query: trimmed, tracks: res.tracks, loading: false, error: null });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setState({
            query: trimmed,
            tracks: [],
            loading: false,
            error: err instanceof Error ? err.message : 'Search failed',
          });
        });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return state;
}

/** Only the first screenful is fetched; the rest load as you scroll. */
const SHELF_LIMIT = 10;
const SHELF_CARDS = 6;
const SHELF_CONCURRENCY = 3;

/**
 * Fetches the given shelves a few at a time and publishes each as soon as it
 * resolves, so the page fills in progressively instead of waiting on the
 * slowest query. `shelves` should be memoised so a re-render does not refetch.
 */
export function useShelves(shelves: ReadonlyArray<Shelf>) {
  const [byShelf, setByShelf] = useState<Record<string, Track[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // id -> the query it was fetched with, so changing one shelf does not refetch
  // the others and re-rendering the page does not refetch anything.
  const fetchedRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const pending = shelves.filter((shelf) => fetchedRef.current.get(shelf.id) !== shelf.query);
    if (pending.length === 0) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    const queue = [...pending];
    let failures = 0;
    setLoading(true);

    const worker = async () => {
      for (;;) {
        const shelf = queue.shift();
        if (!shelf || cancelled) return;
        try {
          const res = await searchTracks(shelf.query, controller.signal, SHELF_LIMIT);
          if (cancelled) return;
          fetchedRef.current.set(shelf.id, shelf.query);
          setByShelf((prev) => ({ ...prev, [shelf.id]: res.tracks.slice(0, SHELF_CARDS) }));
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
          failures += 1;
        }
      }
    };

    Promise.all(Array.from({ length: Math.min(SHELF_CONCURRENCY, pending.length) }, worker)).then(() => {
      if (cancelled) return;
      setLoading(false);
      setError(failures === pending.length ? 'Could not reach the yt-dlp backend.' : null);
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [shelves]);

  return { byShelf, loading, error };
}