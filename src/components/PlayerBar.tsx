import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download, Heart, ListMusic, Maximize2, Mic2, Moon, Pause, Play, Repeat, Repeat1,
  Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX,
} from 'lucide-react';
import { Button } from './ui/button';
import { formatDuration } from '../lib/format';
import { usePlayer } from '../lib/playerContext';
import { downloadTrack } from '../lib/api';
import { SLEEP_PRESETS } from '../lib/playerStore';
import { toast } from 'sonner';

interface PlayerBarProps {
  onQueueClick: () => void;
  onLyricsClick: () => void;
}

export function PlayerBar({ onQueueClick, onLyricsClick }: PlayerBarProps) {
  const {
    current, isPlaying, isLoading, isLive, error, shuffle, repeat, volume, muted, duration,
    elapsed, playbackRate, sleepRemaining, toggle, next, previous, seekRatio, setVolume, toggleMute,
    cycleRepeat, toggleShuffle, cyclePlaybackRate, likeTrack, isLiked, setSleepTimer, rememberDownload,
  } = usePlayer();
  const [downloading, setDownloading] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const sleepRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sleepOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!sleepRef.current?.contains(e.target as Node)) setSleepOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [sleepOpen]);

  const sleepLabel = sleepRemaining > 0
    ? `${Math.floor(sleepRemaining / 60)}:${String(sleepRemaining % 60).padStart(2, '0')}`
    : null;

  const download = useCallback(async () => {
    if (!current || isLive) return;
    setDownloading(true);
    try {
      const result = await downloadTrack(current.id);
      rememberDownload(current);
      toast.success(result.cached ? 'Already saved for offline' : 'Saved for offline');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  }, [current, isLive, rememberDownload]);

  const scrub = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seekRatio((e.clientX - rect.left) / rect.width);
  }, [seekRatio]);

  const scrubVolume = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setVolume((e.clientX - rect.left) / rect.width);
  }, [setVolume]);

  const totalDuration = duration > 0 ? duration : (current?.duration ?? 0);
  const progress = totalDuration > 0 ? Math.min(100, (elapsed / totalDuration) * 100) : 0;
  const effectiveVolume = muted ? 0 : volume;
  const isCurrentLiked = current ? isLiked(current.id) : false;

  const volumeIcon = effectiveVolume === 0 ? <VolumeX className="w-4 h-4" />
    : effectiveVolume < 0.5 ? <Volume1 className="w-4 h-4" />
      : <Volume2 className="w-4 h-4" />;

  return (
    <footer className="fixed bottom-0 left-0 right-0 h-24 bg-black border-t border-zinc-900 flex flex-col justify-end">
      {/* Phones lose the desktop timeline, so they get a thin one pinned to the
          top edge. A live stream has no meaningful position, so it is omitted. */}
      {!isLive && (
        <div className="md:hidden h-1 w-full bg-zinc-800 group/progress" onClick={scrub}>
          <div
            className="h-full bg-green-500 pointer-events-none"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
      <div className="px-3 sm:px-4 h-[calc(6rem-0.25rem)] flex items-center justify-between gap-2">
      <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0">
        {current ? (
          <>
            {current.thumbnail ? (
              <img src={current.thumbnail} alt={current.title} className="w-12 h-12 sm:w-14 sm:h-14 rounded object-cover shrink-0" />
            ) : (
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded bg-zinc-800 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-sm truncate cursor-pointer hover:underline">{current.title}</div>
              <div className="text-xs text-zinc-400 truncate">{current.artist}</div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="hidden sm:inline-flex w-8 h-8 shrink-0"
              onClick={() => likeTrack(current)}
              aria-label={isCurrentLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
            >
              <Heart className={`w-4 h-4 ${isCurrentLiked ? 'fill-green-500 text-green-500' : ''}`} />
            </Button>
          </>
        ) : (
          <div className="text-sm text-zinc-500">Pick something to play</div>
        )}
      </div>

      {/* Transport: always reachable, just fewer secondary controls on phones. */}
      <div className="flex items-center gap-1 sm:gap-4 shrink-0">
        <Button
          variant="ghost" size="icon"
          className={`hidden sm:inline-flex w-8 h-8 ${shuffle ? 'text-green-500' : ''}`}
          onClick={toggleShuffle}
          disabled={!current}
          aria-label="Shuffle"
        >
          <Shuffle className="w-4 h-4" />
        </Button>
        <Button variant="ghost" size="icon" className="w-8 h-8" onClick={previous} disabled={!current} aria-label="Previous track">
          <SkipBack className="w-5 h-5" />
        </Button>
        <Button
          variant="ghost" size="icon"
          className="w-8 h-8 bg-white rounded-full hover:bg-white/90 hover:scale-105 transition disabled:opacity-50"
          onClick={toggle}
          disabled={!current}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isLoading ? (
            <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-5 h-5 text-black fill-black" />
          ) : (
            <Play className="w-5 h-5 text-black fill-black ml-0.5" />
          )}
        </Button>
        <Button variant="ghost" size="icon" className="w-8 h-8" onClick={next} disabled={!current} aria-label="Next track">
          <SkipForward className="w-5 h-5" />
        </Button>
        <Button
          variant="ghost" size="icon"
          className={`hidden sm:inline-flex w-8 h-8 relative ${repeat !== 'off' ? 'text-green-500' : ''}`}
          onClick={cycleRepeat}
          disabled={!current}
          aria-label="Repeat"
        >
          {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
        </Button>
      </div>

      <div className="hidden md:flex flex-col items-center gap-2 flex-1">
        {isLive ? (
          <div className="flex items-center gap-2 text-xs font-medium text-red-500" aria-label="Live stream">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            LIVE
            <span className="text-zinc-500 font-normal">· continuous stream</span>
          </div>
        ) : (
          <div className="flex items-center gap-3 w-full max-w-2xl group/progress">
            <span className="text-xs text-zinc-400 min-w-[40px] text-right tabular-nums">{formatDuration(elapsed)}</span>
            <div
              className="flex-1 relative h-1 bg-zinc-600 rounded-full cursor-pointer group/slider"
              onClick={scrub}
            >
              <div
                className="absolute h-full bg-white rounded-full group-hover/progress:bg-green-500 transition-colors pointer-events-none"
                style={{ width: `${progress}%` }}
              />
              <div
                className="absolute w-3 h-3 bg-white rounded-full top-1/2 opacity-0 group-hover/progress:opacity-100 transition-opacity shadow-md pointer-events-none"
                style={{ left: `${progress}%`, transform: 'translate(-50%, -50%)' }}
              />
            </div>
            <span className="text-xs text-zinc-400 min-w-[40px] tabular-nums">{formatDuration(totalDuration)}</span>
          </div>
        )}
        {error && <div className="text-xs text-red-400 max-w-2xl truncate">{error}</div>}
      </div>

      <div className="flex items-center gap-1 sm:gap-2 justify-end flex-1 min-w-0">
        <Button
          variant="ghost"
          size="sm"
          className={`w-9 h-8 px-0 text-xs tabular-nums ${playbackRate !== 1 ? 'text-green-500' : 'text-zinc-300'}`}
          onClick={cyclePlaybackRate}
          disabled={!current}
          aria-label={`Playback speed ${playbackRate} times`}
          title="Playback speed"
        >
          {playbackRate}×
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="hidden sm:inline-flex w-8 h-8"
          onClick={download}
          disabled={!current || isLive || downloading}
          aria-label="Save for offline"
        >
          {downloading
            ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            : <Download className="w-4 h-4" />}
        </Button>
        <Button variant="ghost" size="icon" className="hidden sm:inline-flex w-8 h-8" onClick={onLyricsClick} disabled={!current} aria-label="Lyrics">
          <Mic2 className="w-4 h-4" />
        </Button>
        <Button variant="ghost" size="icon" className="w-8 h-8" onClick={onQueueClick} aria-label="Toggle queue">
          <ListMusic className="w-4 h-4" />
        </Button>
        <div className="relative" ref={sleepRef}>
          <Button
            variant="ghost" size="icon"
            className={`w-8 h-8 ${sleepRemaining > 0 ? 'text-green-500' : ''}`}
            onClick={() => setSleepOpen((v) => !v)}
            aria-label="Sleep timer"
            title={sleepLabel ? `Sleep in ${sleepLabel}` : 'Sleep timer'}
          >
            <Moon className="w-4 h-4" />
          </Button>
          {sleepOpen && (
            <div className="absolute bottom-10 right-0 w-40 rounded-lg border border-zinc-800 bg-zinc-900 shadow-2xl py-1 text-sm z-50">
              <div className="px-3 py-1.5 text-xs text-zinc-500">Sleep timer</div>
              <button
                className="w-full text-left px-3 py-2 hover:bg-zinc-800 flex items-center justify-between"
                onClick={() => { setSleepTimer(null); setSleepOpen(false); }}
              >
                Off {sleepRemaining === 0 && <span className="text-green-500">•</span>}
              </button>
              {SLEEP_PRESETS.map((min) => (
                <button
                  key={min}
                  className="w-full text-left px-3 py-2 hover:bg-zinc-800"
                  onClick={() => { setSleepTimer(min); setSleepOpen(false); toast.success(`Sleeping in ${min} min`); }}
                >
                  {min} minutes
                </button>
              ))}
            </div>
          )}
        </div>
        {sleepRemaining > 0 && (
          <span className="hidden sm:inline text-xs text-green-500 tabular-nums" aria-label="Sleep timer remaining">
            {sleepLabel}
          </span>
        )}
        <Button variant="ghost" size="icon" className="w-8 h-8 shrink-0" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
          {volumeIcon}
        </Button>
        <div className="hidden md:block w-24 relative h-1 bg-zinc-600 rounded-full cursor-pointer group/volume" onClick={scrubVolume}>
          <div
            className="absolute h-full bg-white rounded-full group-hover/volume:bg-green-500 transition-colors pointer-events-none"
            style={{ width: `${effectiveVolume * 100}%` }}
          />
          <div
            className="absolute w-3 h-3 bg-white rounded-full top-1/2 opacity-0 group-hover/volume:opacity-100 transition-opacity shadow-md pointer-events-none"
            style={{ left: `${effectiveVolume * 100}%`, transform: 'translate(-50%, -50%)' }}
          />
        </div>
        <Button
          variant="ghost" size="icon" className="hidden sm:inline-flex w-8 h-8"
          onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)}
          aria-label="Full screen"
        >
          <Maximize2 className="w-4 h-4" />
        </Button>
      </div>
      </div>
    </footer>
  );
}
