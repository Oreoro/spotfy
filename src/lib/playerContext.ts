import { createContext, useContext } from 'react';
import type { Collection, RepeatMode, Track } from './types';

export interface PlayerApi {
  queue: Track[];
  index: number;
  current: Track | null;
  isPlaying: boolean;
  isLoading: boolean;
  /** True while a continuous stream (radio) is playing; the seek bar is hidden. */
  isLive: boolean;
  error: string | null;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  muted: boolean;
  liked: string[];
  collections: Collection[];
  activeCollection: Collection | null;
  /** Most recently played tracks, newest first (capped at 12). */
  recent: Track[];
  /** Recent search terms, newest first (capped at 8). */
  searches: string[];
  /** Tracks explicitly saved for offline playback. */
  downloads: Track[];
  duration: number;
  elapsed: number;
  playbackRate: number;
  /** Seconds left on the sleep timer, or 0 when it is off. */
  sleepRemaining: number;
  /** When true, a radio mix is appended if the queue runs out. */
  autoplay: boolean;

  playQueue: (tracks: Track[], startIndex: number, collection: Collection) => void;
  /** Builds an endless station around a track and starts it. */
  startRadio: (track: Track) => void;
  toggleAutoplay: () => void;
  /** Queue editing. */
  playNext: (track: Track) => void;
  enqueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  /** Search history. */
  rememberSearch: (query: string) => void;
  clearSearches: () => void;
  clearRecent: () => void;
  /** Records a track saved offline so it shows in the Downloads list. */
  rememberDownload: (track: Track) => void;
  /** Sleep timer; pass null (or 0) to cancel. */
  setSleepTimer: (minutes: number | null) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  seekRatio: (ratio: number) => void;
  setVolume: (value: number) => void;
  setPlaybackRate: (rate: number) => void;
  cyclePlaybackRate: () => void;
  toggleMute: () => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  likeTrack: (track: Track) => void;
  isLiked: (id: string) => boolean;
  /** Lets the library receive newly liked tracks so their metadata is cached. */
  registerLikedTrackHandler: (handler: ((track: Track) => void) | null) => void;
  addCollection: (collection: Collection) => void;
  removeCollection: (id: string) => void;
  openCollection: (collection: Collection) => void;
}

export const PlayerContext = createContext<PlayerApi | null>(null);

export function usePlayer(): PlayerApi {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside <PlayerProvider>');
  return ctx;
}
