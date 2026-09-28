import { useRef, useState } from 'react';
import { Check, Download, Heart, Link2, ListPlus, ListStart, MoreVertical, Pause, Play, Radio, User } from 'lucide-react';
import { formatCount, formatDuration } from '../lib/format';
import { usePlayer } from '../lib/playerContext';
import { navigate } from '../lib/navigation';
import { downloadTrack, prefetchTrack } from '../lib/api';
import { toast } from 'sonner';
import type { Collection, Track } from '../lib/types';

/** Dedupes hover prefetches across every rendered row for the session. */
const prefetched = new Set<string>();
function prefetchOnce(id: string) {
  if (prefetched.has(id)) return;
  prefetched.add(id);
  prefetchTrack(id).catch(() => {});
}

interface TrackRowProps {
  track: Track;
  index: number;
  tracks: Track[];
  collection: Collection;
  showPlays?: boolean;
}

function TrackRow({ track, index, tracks, collection, showPlays }: TrackRowProps) {
  const {
    current, isPlaying, playQueue, toggle, isLiked, likeTrack, playNext, enqueue, startRadio, rememberDownload,
  } = usePlayer();
  const isCurrent = current?.id === track.id;
  const [downloading, setDownloading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);

  // Warm the cache when a pointer lingers (or a finger taps) on a row, so the
  // first play of a track picked out of a long list is not a cold start.
  const schedulePrefetch = () => {
    if (track.isLive) return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => prefetchOnce(track.id), 350);
  };
  const cancelPrefetch = () => window.clearTimeout(hoverTimer.current);

  const onPlay = () => {
    if (isCurrent) {
      toggle();
      return;
    }
    playQueue(tracks, index, collection);
  };

  const onDownload = async () => {
    setDownloading(true);
    try {
      await downloadTrack(track.id);
      rememberDownload(track);
      setSaved(true);
      toast.success('Saved for offline');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  const openMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    const rect = moreRef.current?.getBoundingClientRect();
    if (!rect) return;
    setMenuAt({ x: rect.right, y: rect.bottom });
  };

  const copyLink = async () => {
    setMenuAt(null);
    try {
      await navigator.clipboard.writeText(track.url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link');
    }
  };

  return (
    <div
      className="grid grid-cols-[24px_1fr_auto] gap-2 sm:gap-4 px-2 sm:px-4 py-2 rounded hover:bg-white/10 group items-center cursor-pointer"
      onClick={onPlay}
      onMouseEnter={schedulePrefetch}
      onMouseLeave={cancelPrefetch}
      onTouchStart={schedulePrefetch}
      role="button"
      tabIndex={0}
      aria-label={`Play ${track.title} by ${track.artist}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPlay();
        }
      }}
    >
      <div className="relative w-6 h-6 flex items-center justify-center">
        <span className={`text-sm text-zinc-400 group-hover:hidden ${isCurrent ? 'text-green-500' : ''}`}>
          {isCurrent && isPlaying ? '▮▮' : index + 1}
        </span>
        <span className="hidden group-hover:block">
          {isCurrent && isPlaying
            ? <Pause className="w-4 h-4 fill-white text-white" />
            : <Play className="w-4 h-4 fill-white text-white" />}
        </span>
      </div>

      <div className="flex items-center gap-3 min-w-0">
        {track.thumbnail ? (
          <img src={track.thumbnail} alt="" className="w-10 h-10 rounded object-cover" />
        ) : (
          <div className="w-10 h-10 rounded bg-zinc-800" />
        )}
        <div className="min-w-0">
          <div className={`text-sm truncate ${isCurrent ? 'text-green-500' : 'group-hover:text-white'}`}>
            {track.title}
          </div>
          <div className="text-xs text-zinc-400 truncate">{track.artist}</div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {showPlays && (
          <div className="text-sm text-zinc-400 hidden lg:block tabular-nums w-20 text-right">
            {formatCount(track.viewCount)}
          </div>
        )}
        <button
          ref={moreRef}
          className="hidden sm:flex p-1 rounded transition opacity-60 hover:opacity-100"
          onClick={openMenu}
          aria-label={`More actions for ${track.title}`}
        >
          <MoreVertical className="w-4 h-4 text-zinc-400" />
        </button>
        {!track.isLive && (
          <button
            className={`p-1 rounded transition ${saved ? 'opacity-100' : 'opacity-60 hover:opacity-100'}`}
            onClick={(e) => {
              e.stopPropagation();
              void onDownload();
            }}
            disabled={downloading || saved}
            aria-label={saved ? 'Saved for offline' : 'Save for offline'}
          >
            {saved
              ? <Check className="w-4 h-4 text-green-500" />
              : downloading
                ? <span className="block w-4 h-4 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" />
                : <Download className="w-4 h-4 text-zinc-400" />}
          </button>
        )}
        <button
          className="p-1 rounded transition opacity-60 hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation();
            likeTrack(track);
          }}
          aria-label={isLiked(track.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
        >
          <Heart className={`w-4 h-4 ${isLiked(track.id) ? 'fill-green-500 text-green-500 opacity-100' : 'text-zinc-400'}`} />
        </button>
        {track.isLive ? (
          <div className="flex items-center gap-1 text-xs text-red-500 tabular-nums w-10 justify-end" title="Live stream">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            LIVE
          </div>
        ) : (
          <div className="text-sm text-zinc-400 tabular-nums w-10 text-right">{formatDuration(track.duration)}</div>
        )}
      </div>

      {menuAt && (
        <div
          className="fixed inset-0 z-50"
          onClick={(e) => { e.stopPropagation(); setMenuAt(null); }}
        >
          <div
            className="absolute w-48 rounded-lg border border-zinc-800 bg-zinc-900 shadow-2xl py-1 text-sm"
            style={{
              top: Math.min(menuAt.y + 4, window.innerHeight - 220),
              left: Math.max(8, Math.min(menuAt.x - 192, window.innerWidth - 200)),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="w-full flex items-center gap-3 px-3 py-2 hover:bg-zinc-800 text-left"
              onClick={() => { playNext(track); setMenuAt(null); toast.success('Playing next'); }}
            >
              <ListStart className="w-4 h-4 text-zinc-400" /> Play next
            </button>
            <button
              className="w-full flex items-center gap-3 px-3 py-2 hover:bg-zinc-800 text-left"
              onClick={() => { setMenuAt(null); startRadio(track); toast.success(`Starting radio · ${track.artist}`); }}
            >
              <Radio className="w-4 h-4 text-zinc-400" /> Start radio
            </button>
            {track.artist && track.artist !== 'Unknown artist' && (
              <button
                className="w-full flex items-center gap-3 px-3 py-2 hover:bg-zinc-800 text-left"
                onClick={() => { setMenuAt(null); navigate({ type: 'artist', name: track.artist }); }}
              >
                <User className="w-4 h-4 text-zinc-400" /> Go to artist
              </button>
            )}
            <button
              className="w-full flex items-center gap-3 px-3 py-2 hover:bg-zinc-800 text-left"
              onClick={() => { enqueue(track); setMenuAt(null); toast.success('Added to queue'); }}
            >
              <ListPlus className="w-4 h-4 text-zinc-400" /> Add to queue
            </button>
            {!track.isLive && (
              <button
                className="w-full flex items-center gap-3 px-3 py-2 hover:bg-zinc-800 text-left"
                onClick={() => { setMenuAt(null); void onDownload(); }}
              >
                <Download className="w-4 h-4 text-zinc-400" /> Save offline
              </button>
            )}
            <button
              className="w-full flex items-center gap-3 px-3 py-2 hover:bg-zinc-800 text-left"
              onClick={copyLink}
            >
              <Link2 className="w-4 h-4 text-zinc-400" /> Copy link
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface TrackListProps {
  tracks: Track[];
  collection: Collection;
  emptyMessage?: string;
  showPlays?: boolean;
}

export function TrackList({ tracks, collection, emptyMessage, showPlays }: TrackListProps) {
  if (tracks.length === 0) {
    return <div className="py-16 text-center text-sm text-zinc-500">{emptyMessage ?? 'No tracks yet.'}</div>;
  }
  return (
    <div className="space-y-1">
      {tracks.map((track, i) => (
        <TrackRow
          key={`${track.id}-${i}`}
          track={track}
          index={i}
          tracks={tracks}
          collection={collection}
          showPlays={showPlays}
        />
      ))}
    </div>
  );
}
