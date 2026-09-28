import { useEffect, useState } from 'react';
import { fetchPlaylist } from './api';
import type { Playlist } from './types';

export interface PlaylistState {
  playlist: Playlist | null;
  loading: boolean;
  error: string | null;
}

/** Loads a YouTube playlist over the API. Reloads when `url` changes. */
export function usePlaylist(url: string | undefined): PlaylistState {
  const [state, setState] = useState<PlaylistState>({ playlist: null, loading: false, error: null });

  useEffect(() => {
    if (!url) {
      setState({ playlist: null, loading: false, error: null });
      return;
    }
    const controller = new AbortController();
    setState({ playlist: null, loading: true, error: null });
    fetchPlaylist(url, controller.signal)
      .then((playlist) => {
        if (controller.signal.aborted) return;
        setState({ playlist, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          playlist: null,
          loading: false,
          error: err instanceof Error ? err.message : 'Could not load that playlist',
        });
      });
    return () => controller.abort();
  }, [url]);

  return state;
}
