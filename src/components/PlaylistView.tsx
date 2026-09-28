import { ArrowLeft, Clock, MoreHorizontal, Pause, Play, Plus, Shuffle } from 'lucide-react';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { TrackList } from './TrackList';
import { formatTotalDuration } from '../lib/format';
import { usePlayer } from '../lib/playerContext';
import { useLibrary } from '../lib/library';
import { usePlaylist } from '../lib/usePlaylist';
import { CONTENT_AREA, HERO_TITLE, VIEWPORT } from '../lib/layout';
import type { Collection } from '../lib/types';
import { toast } from 'sonner';

interface PlaylistViewProps {
  collection: Collection;
  onBack: () => void;
}

export function PlaylistView({ collection, onBack }: PlaylistViewProps) {
  const { likedTracks, downloads } = useLibrary();
  const { playQueue, current, isPlaying, toggle, isLiked, likeTrack } = usePlayer();
  const { playlist, loading, error } = usePlaylist(collection.kind === 'imported' ? collection.url : undefined);

  const tracks = collection.kind === 'liked'
    ? likedTracks
    : collection.kind === 'downloads'
      ? downloads
      : (playlist?.tracks ?? []);

  const playAll = () => {
    if (tracks.length > 0) playQueue(tracks, 0, collection);
  };

  const playShuffled = () => {
    if (tracks.length > 0) playQueue(tracks, Math.floor(Math.random() * tracks.length), collection);
  };

  const isThisPlaying = current !== null && tracks.some((t) => t.id === current.id);
  const cover = playlist?.thumbnail ?? tracks[0]?.thumbnail ?? null;
  const subtitle = collection.kind === 'liked'
    ? 'Songs you have liked'
    : collection.kind === 'downloads'
      ? 'Saved for offline'
      : collection.kind === 'imported'
        ? 'Imported from YouTube'
        : 'Curated from YouTube';

  return (
    <main className={`fixed ${CONTENT_AREA} right-0 ${VIEWPORT} overflow-hidden bg-gradient-to-b from-zinc-900 to-black`}>
      <ScrollArea className="h-full">
        <div>
          <div className="relative p-4 sm:p-6 pb-8">
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-4 left-4 rounded-full bg-black/40 hover:bg-black/60"
              onClick={onBack}
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>

            <div className="flex flex-col sm:flex-row items-start sm:items-end gap-4 sm:gap-6 pt-12 min-w-0">
              {collection.kind === 'liked' ? (
                <div className="w-40 h-40 sm:w-56 sm:h-56 rounded shadow-2xl bg-gradient-to-br from-purple-700 to-zinc-900 flex items-center justify-center text-5xl sm:text-7xl shrink-0">
                  💜
                </div>
              ) : cover ? (
                <img src={cover} alt="" className="w-40 h-40 sm:w-56 sm:h-56 object-cover rounded shadow-2xl shrink-0" />
              ) : (
                <div className="w-40 h-40 sm:w-56 sm:h-56 rounded shadow-2xl bg-zinc-800 shrink-0" />
              )}

              <div className="flex-1 pb-2 min-w-0">
                <p className="text-sm mb-2">Playlist</p>
                <h1 className={`${HERO_TITLE} mb-4`}>{playlist?.title ?? collection.title}</h1>
                <div className="flex items-center gap-2 text-sm text-zinc-300 flex-wrap">
                  <span>{subtitle}</span>
                  {playlist?.channel && (
                    <>
                      <span>•</span>
                      <span>{playlist.channel}</span>
                    </>
                  )}
                  {tracks.length > 0 && (
                    <>
                      <span>•</span>
                      <span>{tracks.length} songs, about {formatTotalDuration(tracks)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-6 py-6 flex items-center gap-4 sm:gap-6 bg-black/20">
            <Button
              size="icon"
              className="w-14 h-14 rounded-full bg-green-500 hover:bg-green-400 hover:scale-105 transition"
              onClick={isThisPlaying ? toggle : playAll}
              aria-label={isThisPlaying && isPlaying ? 'Pause' : 'Play'}
              disabled={tracks.length === 0}
            >
              {isThisPlaying && isPlaying
                ? <Pause className="w-6 h-6 text-black fill-black" />
                : <Play className="w-6 h-6 text-black fill-black ml-1" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="w-10 h-10"
              onClick={playShuffled}
              aria-label="Shuffle play"
              disabled={tracks.length === 0}
            >
              <Shuffle className="w-6 h-6" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="w-10 h-10"
              disabled={tracks.length === 0}
              onClick={() => {
                tracks.forEach((t) => {
                  if (!isLiked(t.id)) likeTrack(t);
                });
                toast.success('Added playlist to Liked Songs');
              }}
              aria-label="Add all tracks to Liked Songs"
            >
              <Plus className="w-6 h-6" />
            </Button>
            <Button variant="ghost" size="icon" className="w-10 h-10" onClick={() => toast.info('No more options yet.')} aria-label="More options">
              <MoreHorizontal className="w-6 h-6" />
            </Button>
          </div>

          <div className="px-4 sm:px-6 pb-6">
            <div className="grid grid-cols-[24px_1fr_auto] gap-2 sm:gap-4 px-2 sm:px-4 py-2 text-sm text-zinc-400 border-b border-zinc-800 mb-2">
              <div>#</div>
              <div>Title</div>
              <div className="flex items-center">
                <Clock className="w-4 h-4" />
              </div>
            </div>

            {loading && <div className="py-10 text-center text-sm text-zinc-500">Loading playlist from YouTube…</div>}
            {error && <div className="py-10 text-center text-sm text-red-400">{error}</div>}
            {!loading && !error && (
              <TrackList tracks={tracks} collection={collection} emptyMessage="No tracks in this playlist yet." />
            )}
          </div>
        </div>
      </ScrollArea>
    </main>
  );
}
