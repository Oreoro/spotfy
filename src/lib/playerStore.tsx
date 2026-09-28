import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Collection, RepeatMode, Track } from './types';
import { PlayerContext, type PlayerApi } from './playerContext';
import { prefetchTrack, searchTracks } from './api';

const LIKED_KEY = 'ytmusic.liked';
const VOLUME_KEY = 'ytmusic.volume';
const MUTED_KEY = 'ytmusic.muted';
const COLLECTIONS_KEY = 'ytmusic.collections';
const RATE_KEY = 'ytmusic.rate';
const RECENT_KEY = 'ytmusic.recent';
const POSITIONS_KEY = 'ytmusic.positions';
const SEARCHES_KEY = 'ytmusic.searches';
const AUTOPLAY_KEY = 'ytmusic.autoplay';
const QUEUE_KEY = 'ytmusic.queue';
const DOWNLOADS_KEY = 'ytmusic.downloads';

/** The playback speeds offered by the player, fastest-first for cycling. */
export const PLAYBACK_RATES = [1, 1.25, 1.5, 1.75, 2, 0.75] as const;

/** Sleep-timer presets, in minutes. */
export const SLEEP_PRESETS = [15, 30, 45, 60, 90] as const;

/** Seconds of playback progress kept per track (podcasts resume where you left). */
const RESUME_MIN_SECONDS = 5;
/** Don't bother remembering the last few seconds; treat it as finished. */
const RESUME_TAIL_SECONDS = 10;

function readStringList(key: string, max: number): string[] {
  const parsed = readJson<unknown>(key, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((v): v is string => typeof v === 'string' && v.length > 0).slice(0, max);
}

function isTrackLike(v: unknown): v is Track {
  return (
    typeof v === 'object' && v !== null &&
    typeof (v as Track).id === 'string' &&
    typeof (v as Track).title === 'string'
  );
}

function readTracks(key: string): Track[] {
  const parsed = readJson<unknown>(key, []);
  return Array.isArray(parsed) ? parsed.filter(isTrackLike) : [];
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode / quota exceeded: in-memory state still works */
  }
}

function readIdList(key: string): string[] {
  const parsed = readJson<unknown>(key, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((v): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v));
}

function shuffleIndexes(length: number, current: number): number[] {
  const indexes = Array.from({ length }, (_, i) => i);
  for (let i = indexes.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
  }
  // Keep the current track first so toggling shuffle never interrupts playback.
  const at = indexes.indexOf(current);
  if (at > 0) {
    [indexes[0], indexes[at]] = [indexes[at], indexes[0]];
  }
  return indexes;
}

export function PlayerProvider({
  children,
}: {
  children: ReactNode;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [order, setOrder] = useState<number[]>([]);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [duration, setDuration] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [liked, setLiked] = useState<string[]>(() => readIdList(LIKED_KEY));
  const [collections, setCollections] = useState<Collection[]>(() => readJson<Collection[]>(COLLECTIONS_KEY, []));
  // Held as the object, not just the id: curated shelves and Liked Songs are not
  // in `collections`, so looking the id back up would not find them and the
  // queue would not be able to replay itself.
  const [nowPlayingCollection, setNowPlayingCollection] = useState<Collection | null>(null);
  const [volume, setVolumeState] = useState<number>(() => {
    const stored = Number(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(stored) && stored >= 0 && stored <= 1 ? stored : 0.8;
  });
  const [muted, setMuted] = useState<boolean>(() => localStorage.getItem(MUTED_KEY) === '1');
  const [playbackRate, setPlaybackRateState] = useState<number>(() => {
    const stored = Number(localStorage.getItem(RATE_KEY));
    return Number.isFinite(stored) && stored >= 0.5 && stored <= 3 ? stored : 1;
  });
  const [recent, setRecent] = useState<Track[]>(() => readTracks(RECENT_KEY));
  const [downloads, setDownloads] = useState<Track[]>(() => readTracks(DOWNLOADS_KEY));
  const [searches, setSearches] = useState<string[]>(() => readStringList(SEARCHES_KEY, 8));
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepRemaining, setSleepRemaining] = useState(0);
  const [autoplay, setAutoplay] = useState<boolean>(() => localStorage.getItem(AUTOPLAY_KEY) !== '0');

  // Guards the async play() below against a fast next/previous skipping past it.
  const playTokenRef = useRef(0);
  // Counts consecutive failed tracks so a queue full of dead videos cannot spin
  // through itself forever.
  const errorCountRef = useRef(0);
  // Set by the library, which mounts inside this provider and consumes player
  // state. A ref keeps the two stores from depending on each other at render time.
  const onLikedTrackRef = useRef<((track: Track) => void) | null>(null);
  // Mirrors of live state for the audio element's listeners and for callbacks
  // that must not close over a stale queue/index.
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const indexRef = useRef(index);
  indexRef.current = index;
  const currentIdRef = useRef<string | null>(null);
  const isLiveRef = useRef(false);
  const restoredQueueRef = useRef(false);
  // Where to seek once the next track's metadata loads, plus throttling for
  // writing resume positions to disk.
  const pendingSeekRef = useRef<number | null>(null);
  const positionsRef = useRef<Record<string, number>>(readJson(POSITIONS_KEY, {}));
  const lastPositionWriteRef = useRef(0);
  const flushPositions = useCallback(() => {
    writeJson(POSITIONS_KEY, positionsRef.current);
    lastPositionWriteRef.current = Date.now();
  }, []);
  const current = queue[index] ?? null;
  // Live radio never reports a duration; fall back to noticing that playback is
  // advancing while no finite duration was ever announced.
  const isLive = Boolean(current?.isLive) || (isPlaying && duration === 0 && elapsed > 3);

  const registerLikedTrackHandler = useCallback((handler: ((track: Track) => void) | null) => {
    onLikedTrackRef.current = handler;
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const onLoaded = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      // Restore the saved position for this track once its length is known, so
      // a podcast picks up where it was left off.
      const target = pendingSeekRef.current;
      if (target != null) {
        pendingSeekRef.current = null;
        if (Number.isFinite(audio.duration) && target < audio.duration - RESUME_TAIL_SECONDS) {
          try {
            audio.currentTime = target;
          } catch {
            /* seeking before the stream is ready is harmless to skip */
          }
        }
      }
    };
    const onTime = () => {
      setElapsed(audio.currentTime);
      const id = currentIdRef.current;
      if (!id || isLiveRef.current || audio.currentTime < RESUME_MIN_SECONDS) return;
      positionsRef.current[id] = audio.currentTime;
      // Throttle the localStorage write (timeupdate fires several times a second)
      // but keep writing during continuous playback, not only after it stops.
      if (Date.now() - lastPositionWriteRef.current > 4000) flushPositions();
    };
    const onEnded = () => {
      setIsPlaying(false);
      const id = currentIdRef.current;
      if (id) {
        delete positionsRef.current[id];
        writeJson(POSITIONS_KEY, positionsRef.current);
      }
    };
    const onWaiting = () => setIsLoading(true);
    const onPlaying = () => {
      setIsLoading(false);
      setError(null);
      setIsPlaying(true);
      errorCountRef.current = 0;
    };
    const onPause = () => {
      setIsPlaying(false);
      flushPositions();
    };
    const onError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      setError('This track could not be played.');
    };

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('durationchange', onLoaded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('error', onError);

    // A detached <audio> element is not guaranteed to buffer, and some browsers
    // will not start playback for one. Rendering it keeps it in the document.
    audio.dataset.ytmusicPlayer = 'true';
    document.body.appendChild(audio);

    return () => {
      audio.pause();
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('durationchange', onLoaded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('error', onError);
      audio.remove();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    writeJson(LIKED_KEY, liked);
  }, [liked]);

  useEffect(() => {
    writeJson(COLLECTIONS_KEY, collections);
  }, [collections]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = volume;
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = playbackRate;
    localStorage.setItem(RATE_KEY, String(playbackRate));
  }, [playbackRate]);

  useEffect(() => {
    isLiveRef.current = isLive;
  }, [isLive]);

  // Restore the previous session's queue so a reload does not lose your place.
  // Playback does not auto-start (browsers block it), but the track is loaded
  // and pressing play resumes from the saved position.
  useEffect(() => {
    if (restoredQueueRef.current) return;
    restoredQueueRef.current = true;
    const saved = readJson<{ tracks?: unknown; index?: unknown } | null>(QUEUE_KEY, null);
    if (!saved || !Array.isArray(saved.tracks)) return;
    const tracks = saved.tracks.filter(isTrackLike);
    if (tracks.length === 0) return;
    const start = Number.isFinite(saved.index) ? Number(saved.index) : 0;
    setQueue(tracks);
    setIndex(Math.min(Math.max(start, 0), tracks.length - 1));
  }, []);

  useEffect(() => {
    if (queue.length === 0) {
      try {
        localStorage.removeItem(QUEUE_KEY);
      } catch {
        /* ignore */
      }
      return;
    }
    writeJson(QUEUE_KEY, { tracks: queue, index });
  }, [queue, index]);

  // Sleep timer: when it expires, fade the volume out over a few seconds and
  // pause, so it does not cut off abruptly.
  useEffect(() => {
    if (!sleepEndsAt) {
      setSleepRemaining(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.round((sleepEndsAt - Date.now()) / 1000));
      setSleepRemaining(remaining);
      if (remaining > 0) return;
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        const startVolume = audio.volume;
        const startedAt = Date.now();
        const fade = () => {
          const progress = Math.min(1, (Date.now() - startedAt) / 4000);
          audio.volume = startVolume * (1 - progress);
          if (progress < 1) requestAnimationFrame(fade);
          else {
            audio.pause();
            audio.volume = startVolume;
          }
        };
        requestAnimationFrame(fade);
      }
      setSleepEndsAt(null);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepEndsAt]);

  // Show what is playing in the tab / window title.
  useEffect(() => {
    document.title = current
      ? `${isPlaying ? '▶ ' : '❚❚ '}${current.title} · ${current.artist}`
      : 'Music Player';
  }, [current, isPlaying]);

  /** Points the element at `tracks[next]` and starts playing it. */
  const load = useCallback((next: number, tracks: Track[]) => {
    const audio = audioRef.current;
    const track = tracks[next];
    if (!audio || !track) return;
    const token = ++playTokenRef.current;
    setIndex(next);
    setIsLoading(true);
    setError(null);
    setDuration(track.duration ?? 0);
    setElapsed(0);
    currentIdRef.current = track.id;
    const saved = positionsRef.current[track.id];
    pendingSeekRef.current = saved && saved > RESUME_MIN_SECONDS ? saved : null;
    // Remember what was played so podcasts and long shows are easy to find again.
    setRecent((prev) => {
      const next = [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 12);
      writeJson(RECENT_KEY, next);
      return next;
    });
    audio.src = `/api/stream/${track.id}`;
    void audio.play().catch(() => {
      // A fast next/previous can leave a stale track's play() rejecting after a
      // newer one has already started; only surface the error for the current one.
      if (token !== playTokenRef.current) return;
      setIsLoading(false);
      setError('Playback was blocked by the browser. Press play again.');
    });
  }, []);

  const playIndex = useCallback((next: number) => {
    load(next, queue);
  }, [load, queue]);

  const playQueue = useCallback((tracks: Track[], startIndex: number, collection: Collection) => {
    if (tracks.length === 0) return;
    const safeStart = Math.min(Math.max(startIndex, 0), tracks.length - 1);
    setQueue(tracks);
    setOrder(shuffleIndexes(tracks.length, safeStart));
    setNowPlayingCollection(collection);
    // playIndex closes over the `queue` from the render it was created in, which
    // is still the previous one here, so it cannot resolve the new first track.
    load(safeStart, tracks);
  }, [load, shuffle]);

  /** Insert a track to play immediately after the current one. */
  const playNext = useCallback((track: Track) => {
    const q = queueRef.current;
    if (q.length === 0) {
      setQueue([track]);
      setOrder(shuffleIndexes(1, 0));
      load(0, [track]);
      return;
    }
    const next = [...q];
    next.splice(indexRef.current + 1, 0, track);
    setQueue(next);
    setOrder(shuffleIndexes(next.length, indexRef.current));
  }, [load]);

  /** Append a track to the end of the queue. */
  const enqueue = useCallback((track: Track) => {
    const q = queueRef.current;
    if (q.length === 0) {
      playNext(track);
      return;
    }
    const next = [...q, track];
    setQueue(next);
    setOrder(shuffleIndexes(next.length, indexRef.current));
  }, [playNext]);

  /** Remove a queue entry, advancing playback if the current track is removed. */
  const removeFromQueue = useCallback((removeIndex: number) => {
    const q = queueRef.current;
    if (removeIndex < 0 || removeIndex >= q.length) return;
    const removingCurrent = removeIndex === indexRef.current;
    const next = q.filter((_, i) => i !== removeIndex);
    if (next.length === 0) {
      audioRef.current?.pause();
      setQueue([]);
      setIndex(0);
      setOrder([]);
      setIsPlaying(false);
      return;
    }
    let newIndex = indexRef.current;
    if (removeIndex < indexRef.current) newIndex -= 1;
    else if (removingCurrent) newIndex = Math.min(indexRef.current, next.length - 1);
    setQueue(next);
    setOrder(shuffleIndexes(next.length, newIndex));
    if (removingCurrent) load(newIndex, next);
    else setIndex(newIndex);
  }, [load]);

  /** Move a queue entry up or down by one position. */
  const moveInQueue = useCallback((from: number, to: number) => {
    const q = queueRef.current;
    if (from === to || from < 0 || from >= q.length || to < 0 || to >= q.length) return;
    const next = [...q];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setQueue(next);
    setOrder(shuffleIndexes(next.length, indexRef.current));
    setIndex((prev) => {
      if (prev === from) return to;
      if (from < prev && to >= prev) return prev - 1;
      if (from > prev && to <= prev) return prev + 1;
      return prev;
    });
  }, []);

  const clearQueue = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
    }
    currentIdRef.current = null;
    setQueue([]);
    setIndex(0);
    setOrder([]);
    setIsPlaying(false);
    setElapsed(0);
    setDuration(0);
  }, []);

  const rememberSearch = useCallback((query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearches((prev) => {
      const next = [trimmed, ...prev.filter((s) => s.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
      writeJson(SEARCHES_KEY, next);
      return next;
    });
  }, []);

  const clearSearches = useCallback(() => {
    setSearches([]);
    writeJson(SEARCHES_KEY, []);
  }, []);

  const clearRecent = useCallback(() => {
    setRecent([]);
    writeJson(RECENT_KEY, []);
  }, []);

  /** Records a track saved for offline so it appears in the Downloads list. */
  const rememberDownload = useCallback((track: Track) => {
    setDownloads((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      const next = [track, ...prev].slice(0, 500);
      writeJson(DOWNLOADS_KEY, next);
      return next;
    });
  }, []);

  const setSleepTimer = useCallback((minutes: number | null) => {
    setSleepEndsAt(minutes && minutes > 0 ? Date.now() + minutes * 60_000 : null);
  }, []);

  const toggleAutoplay = useCallback(() => {
    setAutoplay((prev) => {
      localStorage.setItem(AUTOPLAY_KEY, prev ? '0' : '1');
      return !prev;
    });
  }, []);

  /**
   * Appends a mix seeded from a track so playback keeps discovering instead of
   * dead-ending. The server caches the search, and the results are deduped
   * against what is already queued.
   */
  const fillRadio = useCallback(async (seed: Track) => {
    try {
      const res = await searchTracks(`${seed.artist} mix`, undefined, 20);
      const existing = new Set(queueRef.current.map((t) => t.id));
      const additions = res.tracks.filter((t) => !existing.has(t.id));
      if (additions.length === 0) {
        setIsPlaying(false);
        return;
      }
      const base = queueRef.current.length;
      const nextQueue = [...queueRef.current, ...additions];
      setQueue(nextQueue);
      setOrder(shuffleIndexes(nextQueue.length, base));
      setNowPlayingCollection({ id: 'radio', title: `Radio · ${seed.artist}`, kind: 'curated' });
      load(base, nextQueue);
    } catch {
      setIsPlaying(false);
    }
  }, [load]);

  /** Starts an endless station around a track, immediately. */
  const startRadio = useCallback(async (track: Track) => {
    const collection: Collection = { id: `radio:${track.id}`, title: `Radio · ${track.artist}`, kind: 'curated' };
    try {
      const res = await searchTracks(`${track.artist} mix`, undefined, 20);
      const related = res.tracks.filter((t) => t.id !== track.id);
      playQueue([track, ...related], 0, collection);
    } catch {
      playQueue([track], 0, collection);
    }
  }, [playQueue]);

  const step = useCallback((delta: number, auto = false) => {
    if (queue.length === 0) return;
    if (auto && repeat === 'one') {
      playIndex(index);
      return;
    }
    if (shuffle && order.length === queue.length) {
      const position = order.indexOf(index);
      const nextPosition = position + delta;
      if (nextPosition < 0) {
        if (auto) return; // do not wrap into the previous track on autoplay
        playIndex(order[order.length - 1]);
        return;
      }
      if (nextPosition >= order.length) {
        if (repeat === 'all') {
          playIndex(order[0]);
          return;
        }
        if (auto && autoplay) {
          const seed = queueRef.current[queueRef.current.length - 1];
          if (seed) {
            void fillRadio(seed);
            return;
          }
        }
        setIsPlaying(false);
        return;
      }
      playIndex(order[nextPosition]);
      return;
    }
    const next = index + delta;
    if (next < 0) {
      if (auto) return;
      playIndex(0);
      return;
    }
    if (next >= queue.length) {
      if (repeat === 'all') {
        playIndex(0);
        return;
      }
      // The queue ran out: keep discovering instead of stopping.
      if (auto && autoplay) {
        const seed = queueRef.current[queueRef.current.length - 1];
        if (seed) {
          void fillRadio(seed);
          return;
        }
      }
      setIsPlaying(false);
      audioRef.current?.pause();
      return;
    }
    playIndex(next);
  }, [autoplay, fillRadio, index, order, playIndex, queue.length, repeat, shuffle]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => step(1, true);
    audio.addEventListener('ended', onEnded);
    return () => audio.removeEventListener('ended', onEnded);
  }, [step]);

  // A track that will not load is skipped rather than stranding playback on an
  // error. Capped at three in a row so a queue of dead videos cannot thrash.
  useEffect(() => {
    if (!error || queue.length === 0 || errorCountRef.current >= 3) return;
    const timer = setTimeout(() => {
      errorCountRef.current += 1;
      step(1, true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [error, step, queue.length]);

  /** The track that will play after the current one, honouring shuffle/repeat. */
  const peekNext = useCallback((): Track | null => {
    if (queue.length === 0) return null;
    if (shuffle && order.length === queue.length) {
      const position = order.indexOf(index);
      const nextPosition = position + 1;
      if (nextPosition < order.length) return queue[order[nextPosition]] ?? null;
      return repeat === 'all' ? (queue[order[0]] ?? null) : null;
    }
    const next = index + 1;
    if (next < queue.length) return queue[next] ?? null;
    return repeat === 'all' ? (queue[0] ?? null) : null;
  }, [index, order, queue, repeat, shuffle]);

  // Warm the cache for the next track while the current one plays. This is what
  // makes skipping feel gapless: the bytes are already local when it starts.
  useEffect(() => {
    const next = peekNext();
    if (!next || next.id === current?.id || next.isLive) return;
    prefetchTrack(next.id).catch(() => {});
  }, [peekNext, current?.id]);

  // OS-level media integration: hardware keys, lock screen and the media hub.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!current) {
      ms.metadata = null;
      return;
    }
    ms.metadata = new MediaMetadata({
      title: current.title,
      artist: current.artist,
      album: nowPlayingCollection?.title ?? 'Music Player',
      artwork: current.thumbnail
        ? [{ src: current.thumbnail, sizes: '512x512', type: 'image/jpeg' }]
        : [],
    });
  }, [current, nowPlayingCollection]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    if (!audio.src) {
      if (queue.length > 0) playIndex(index);
      return;
    }
    void audio.play().catch(() => setError('Playback was blocked by the browser. Press play again.'));
  }, [index, isPlaying, playIndex, queue.length]);

  const previous = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    step(-1);
  }, [step]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    audio.currentTime = Math.max(0, Math.min(seconds, duration || seconds));
  }, [duration]);

  const seekRatio = useCallback((ratio: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    if (total > 0) seek(Math.max(0, Math.min(1, ratio)) * total);
  }, [duration, seek]);

  // Media key / lock-screen transport. Registered after the handlers it calls
  // exist, and re-registered when they change identity.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => { void audioRef.current?.play(); });
    ms.setActionHandler('pause', () => audioRef.current?.pause());
    ms.setActionHandler('previoustrack', () => previous());
    ms.setActionHandler('nexttrack', () => step(1));
    if (isLive) {
      ms.setActionHandler('seekto', null);
      ms.setActionHandler('seekbackward', null);
      ms.setActionHandler('seekforward', null);
    } else {
      ms.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seek(details.seekTime);
      });
      ms.setActionHandler('seekbackward', (details) => {
        const audio = audioRef.current;
        if (audio) seek(audio.currentTime - (details.seekOffset ?? 10));
      });
      ms.setActionHandler('seekforward', (details) => {
        const audio = audioRef.current;
        if (audio) seek(audio.currentTime + (details.seekOffset ?? 10));
      });
    }
    return () => {
      for (const action of ['play', 'pause', 'previoustrack', 'nexttrack', 'seekto', 'seekbackward', 'seekforward'] as const) {
        ms.setActionHandler(action, null);
      }
    };
  }, [previous, step, seek, isLive]);

  const setVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setVolumeState(clamped);
    setMuted(clamped === 0);
    localStorage.setItem(VOLUME_KEY, String(clamped));
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    if (!Number.isFinite(rate)) return;
    setPlaybackRateState(Math.max(0.5, Math.min(3, rate)));
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRateState((prev) => {
      const rates = PLAYBACK_RATES as readonly number[];
      const at = rates.indexOf(prev);
      return rates[(at + 1) % rates.length] ?? 1;
    });
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      localStorage.setItem(MUTED_KEY, prev ? '0' : '1');
      return !prev;
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => {
      const modes: RepeatMode[] = ['off', 'all', 'one'];
      return modes[(modes.indexOf(prev) + 1) % modes.length];
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      if (next) setOrder(shuffleIndexes(queue.length, index));
      return next;
    });
  }, [index, queue.length]);

  const isLiked = useCallback((id: string) => liked.includes(id), [liked]);

  /**
   * Liking a track the library holds no metadata for would leave a headless id
   * in Liked Songs, so the track itself is handed to the library too. Likes made
   * from search, the home shelves or the player bar all go through here.
   */
  const likeTrack = useCallback((track: Track) => {
    const wasLiked = liked.includes(track.id);
    setLiked((prev) => (prev.includes(track.id) ? prev.filter((v) => v !== track.id) : [...prev, track.id]));
    if (!wasLiked) onLikedTrackRef.current?.(track);
  }, [liked]);

  const addCollection = useCallback((collection: Collection) => {
    setCollections((prev) => [collection, ...prev.filter((c) => c.id !== collection.id)]);
  }, []);

  const removeCollection = useCallback((id: string) => {
    setCollections((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const openCollection = useCallback((collection: Collection) => {
    setNowPlayingCollection(collection);
  }, []);

  const api = useMemo<PlayerApi>(() => ({
    queue,
    index,
    current,
    isPlaying,
    isLoading,
    isLive,
    error,
    shuffle,
    repeat,
    volume,
    muted,
    liked,
    collections,
    activeCollection: nowPlayingCollection,
    recent,
    downloads,
    searches,
    duration,
    elapsed,
    playbackRate,
    sleepRemaining,
    autoplay,
    playQueue,
    startRadio,
    toggleAutoplay,
    toggle,
    next: () => step(1),
    previous,
    seek,
    seekRatio,
    setVolume,
    setPlaybackRate,
    cyclePlaybackRate,
    toggleMute,
    cycleRepeat,
    toggleShuffle,
    likeTrack,
    isLiked,
    playNext,
    enqueue,
    removeFromQueue,
    moveInQueue,
    clearQueue,
    rememberSearch,
    clearSearches,
    clearRecent,
    rememberDownload,
    setSleepTimer,
    registerLikedTrackHandler,
    addCollection,
    removeCollection,
    openCollection,
  }), [
    addCollection, autoplay, clearQueue, clearRecent, clearSearches, collections, current, cyclePlaybackRate,
    cycleRepeat, downloads, duration, elapsed, enqueue, error, index, isLiked, isLoading, isLive, isPlaying,
    likeTrack, liked, moveInQueue, muted, nowPlayingCollection, openCollection, playbackRate, playNext,
    playQueue, previous, queue, recent, registerLikedTrackHandler, rememberDownload, rememberSearch,
    removeCollection, removeFromQueue, repeat, searches, seek, seekRatio, setPlaybackRate, setSleepTimer,
    setVolume, shuffle, sleepRemaining, startRadio, step, toggle, toggleAutoplay, toggleMute, toggleShuffle,
    volume,
  ]);

  return <PlayerContext.Provider value={api}>{children}</PlayerContext.Provider>;
}
