import { ChevronDown, ChevronUp, ListMusic, Trash2, X } from 'lucide-react';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { formatDuration } from '../lib/format';
import { usePlayer } from '../lib/playerContext';
import type { Collection } from '../lib/types';

interface QueuePanelProps {
  onClose: () => void;
}

const QUEUE_COLLECTION: Collection = { id: 'queue', title: 'Queue', kind: 'curated' };

export function QueuePanel({ onClose }: QueuePanelProps) {
  const {
    queue, index, current, isPlaying, toggle, playQueue, activeCollection,
    removeFromQueue, moveInQueue, clearQueue,
  } = usePlayer();

  return (
    <aside
      className="fixed right-0 top-16 bottom-24 w-full sm:w-80 bg-zinc-950 border-l border-zinc-900 z-30 flex flex-col"
      aria-label="Play queue"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-900">
        <div className="flex items-center gap-2">
          <ListMusic className="w-5 h-5" />
          <div>
            <div className="text-sm font-medium">Queue</div>
            {activeCollection && (
              <div className="text-xs text-zinc-400 truncate max-w-[200px]">{activeCollection.title}</div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {queue.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-xs text-zinc-400 hover:text-red-300"
              onClick={clearQueue}
              aria-label="Clear queue"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </Button>
          )}
          <Button variant="ghost" size="icon" className="w-8 h-8" onClick={onClose} aria-label="Close queue">
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="flex-1 flex items-center justify-center px-6">
          <p className="text-sm text-zinc-500 text-center">
            Nothing queued yet. Play a playlist, an artist page, or search for a track.
          </p>
        </div>
      ) : (
        <ScrollArea className="flex-1">
          <div className="p-2">
            {queue.map((track, i) => {
              const isCurrent = i === index;
              return (
                <div
                  key={`${track.id}-${i}`}
                  className={`group flex items-center gap-1 p-2 rounded transition ${
                    isCurrent ? 'bg-white/10' : 'hover:bg-white/5'
                  }`}
                >
                  <button
                    onClick={() => {
                      if (isCurrent) {
                        toggle();
                        return;
                      }
                      playQueue(queue, i, activeCollection ?? QUEUE_COLLECTION);
                    }}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    aria-label={`Play ${track.title} by ${track.artist}`}
                  >
                    {track.thumbnail ? (
                      <img src={track.thumbnail} alt="" className="w-10 h-10 rounded object-cover shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded bg-zinc-800 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className={`text-sm truncate ${isCurrent ? 'text-green-500' : ''}`}>{track.title}</div>
                      <div className="text-xs text-zinc-400 truncate">{track.artist}</div>
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <span className="text-xs text-zinc-500 tabular-nums px-1 group-hover:hidden">
                      {track.isLive ? 'LIVE' : formatDuration(track.duration)}
                    </span>
                    <button
                      className="hidden group-hover:flex p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                      onClick={() => moveInQueue(i, i - 1)}
                      disabled={i === 0}
                      aria-label="Move up in queue"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      className="hidden group-hover:flex p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                      onClick={() => moveInQueue(i, i + 1)}
                      disabled={i === queue.length - 1}
                      aria-label="Move down in queue"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <button
                      className="hidden group-hover:flex p-1 text-zinc-400 hover:text-red-300"
                      onClick={() => removeFromQueue(i)}
                      aria-label="Remove from queue"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}

      {current && (
        <div className="border-t border-zinc-900 p-3 flex items-center gap-3">
          {current.thumbnail && <img src={current.thumbnail} alt="" className="w-10 h-10 rounded" />}
          <div className="min-w-0 flex-1">
            <div className="text-xs text-zinc-400">Now playing</div>
            <div className="text-sm truncate">{current.title}</div>
          </div>
          <Button variant="ghost" size="sm" onClick={toggle}>
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
        </div>
      )}
    </aside>
  );
}
