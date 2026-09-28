import { useMemo, useState } from 'react';
import { Check, MoreHorizontal, Pause, Play, Shuffle } from 'lucide-react';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { TrackList } from './TrackList';
import { usePlayer } from '../lib/playerContext';
import { useTrackSearch } from '../lib/browse';
import { CONTENT_AREA, VIEWPORT } from '../lib/layout';
import type { Collection } from '../lib/types';

interface ArtistViewProps {
  name: string;
}

export function ArtistView({ name }: ArtistViewProps) {
  const { tracks, loading, error } = useTrackSearch(`${name} official audio`);
  const { playQueue, current, isPlaying, toggle } = usePlayer();
  const [isFollowing, setIsFollowing] = useState(false);
  const [isShuffling, setIsShuffling] = useState(false);

  const collection = useMemo<Collection>(
    () => ({ id: `artist:${name}`, title: name, kind: 'curated' }),
    [name],
  );

  const topTracks = useMemo(() => tracks.filter((t) => {
    const haystack = `${t.title} ${t.artist}`.toLowerCase();
    return haystack.includes(name.toLowerCase().split(' ')[0] ?? name.toLowerCase());
  }), [tracks, name]);
  const shown = topTracks.length > 0 ? topTracks : tracks;
  const cover = shown[0]?.thumbnail ?? null;

  const playAll = () => {
    if (shown.length > 0) playQueue(shown, 0, collection);
  };

  const playShuffled = () => {
    if (shown.length === 0) return;
    setIsShuffling(true);
    playQueue(shown, Math.floor(Math.random() * shown.length), collection);
  };

  const isThisPlaying = current !== null && shown.some((t) => t.id === current.id);

  return (
    <main className={`fixed ${CONTENT_AREA} right-0 ${VIEWPORT} overflow-hidden`}>
      <ScrollArea className="h-full">
        <div>
          <div
            className="relative h-64 sm:h-96 bg-cover bg-center"
            style={{
              // An empty url() makes the browser re-request the page, so the
              // gradient is applied on its own when there is no artwork.
              backgroundImage: cover
                ? `linear-gradient(to bottom, rgba(0,0,0,0.3), rgba(0,0,0,0.7)), url(${cover})`
                : 'linear-gradient(to bottom, #3f3f46, #18181b)',
              backgroundColor: '#18181b',
            }}
          >
            <div className="absolute bottom-8 left-4 sm:left-8 right-4">
              <div className="flex items-center gap-2 mb-4">
                <Check className="w-5 h-5 text-blue-500" />
                <span className="text-sm">Verified Artist</span>
              </div>
              <h1 className="text-4xl sm:text-6xl lg:text-7xl mb-4 break-words">{name}</h1>
              <p className="text-sm text-zinc-300">
                {loading ? 'Loading…' : `${shown.length} available on YouTube`}
              </p>
            </div>
          </div>

          <div className="bg-gradient-to-b from-zinc-900/60 to-black px-4 sm:px-8 py-6">
            <div className="flex items-center gap-3 sm:gap-6 flex-wrap">
              <Button
                size="icon"
                className="w-14 h-14 rounded-full bg-green-500 hover:bg-green-400 hover:scale-105 transition shrink-0"
                onClick={isThisPlaying ? toggle : playAll}
                aria-label={isThisPlaying && isPlaying ? 'Pause' : 'Play'}
                disabled={shown.length === 0}
              >
                {isThisPlaying && isPlaying
                  ? <Pause className="w-6 h-6 text-black fill-black" />
                  : <Play className="w-6 h-6 text-black fill-black ml-1" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className={`w-10 h-10 shrink-0 ${isShuffling ? 'text-green-500' : ''}`}
                onClick={playShuffled}
                aria-label="Shuffle play"
                disabled={shown.length === 0}
              >
                <Shuffle className="w-6 h-6" />
              </Button>
              <Button
                variant={isFollowing ? 'default' : 'outline'}
                className={`rounded-full px-6 ${isFollowing ? 'bg-zinc-800 border-zinc-700' : ''}`}
                onClick={() => setIsFollowing((v) => !v)}
              >
                {isFollowing ? 'Following' : 'Follow'}
              </Button>
              <Button variant="ghost" size="icon" className="hidden sm:inline-flex w-10 h-10" aria-label="More options">
                <MoreHorizontal className="w-6 h-6" />
              </Button>
            </div>
          </div>

          <div className="px-4 sm:px-8 py-6 bg-black">
            <h2 className="text-2xl mb-6">Popular</h2>
            {loading && <div className="py-8 text-sm text-zinc-500">Searching YouTube…</div>}
            {error && <div className="py-8 text-sm text-red-400">{error}</div>}
            {!loading && !error && (
              <TrackList tracks={shown} collection={collection} showPlays />
            )}
          </div>
        </div>
      </ScrollArea>
    </main>
  );
}
