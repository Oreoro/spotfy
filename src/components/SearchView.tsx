import { useEffect } from 'react';
import { Play } from 'lucide-react';
import { ScrollArea } from './ui/scroll-area';
import { Button } from './ui/button';
import { TrackList } from './TrackList';
import { usePlayer } from '../lib/playerContext';
import { useTrackSearch } from '../lib/browse';
import { CONTENT_AREA, VIEWPORT } from '../lib/layout';
import { Search as SearchIcon } from 'lucide-react';

interface SearchViewProps {
  searchQuery: string;
}

export function SearchView({ searchQuery }: SearchViewProps) {
  const { tracks, loading, error } = useTrackSearch(searchQuery);
  const { playQueue, current, isPlaying, rememberSearch } = usePlayer();

  // Only remember a query that actually returned something, so a typo does not
  // pollute the history.
  useEffect(() => {
    if (!loading && !error && tracks.length > 0) rememberSearch(searchQuery);
  }, [loading, error, tracks.length, searchQuery, rememberSearch]);

  const topResult = tracks[0];
  const songs = tracks;
  const hasResults = songs.length > 0;

  const playTop = () => {
    if (topResult) playQueue([topResult], 0, { id: 'search', title: `Search: ${searchQuery}`, kind: 'curated' });
  };

  return (
    <main className={`fixed ${CONTENT_AREA} right-0 ${VIEWPORT} overflow-hidden bg-gradient-to-b from-zinc-900 to-black`}>
      <ScrollArea className="h-full">
        <div className="p-4 sm:p-6">
          <h1 className="text-2xl sm:text-3xl mb-6 truncate">Search results for "{searchQuery}"</h1>

          {loading && (
            <div className="py-20 text-center">
              <p className="text-xl text-zinc-400">Searching YouTube…</p>
            </div>
          )}

          {!loading && error && (
            <div className="py-20 text-center">
              <p className="text-xl text-red-400">Search failed</p>
              <p className="text-sm text-zinc-500 mt-2">{error}</p>
            </div>
          )}

          {!loading && !error && !hasResults && (
            <div className="text-center py-20">
              <p className="text-xl text-zinc-400">No results found for "{searchQuery}"</p>
              <p className="text-sm text-zinc-500 mt-2">Try a different artist, song or playlist name</p>
            </div>
          )}

          {hasResults && topResult && (
            <section className="mb-8">
              <h2 className="text-2xl mb-4">Top result</h2>
              <div
                className="bg-zinc-900/40 hover:bg-zinc-800/40 p-6 rounded-lg cursor-pointer group transition max-w-md"
                onClick={playTop}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') playTop(); }}
              >
                {topResult.thumbnail ? (
                  <img
                    src={topResult.thumbnail}
                    alt={topResult.title}
                    className="w-24 h-24 rounded-full object-cover mb-4"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-zinc-800 mb-4" />
                )}
                <h3 className="text-xl sm:text-3xl mb-2 line-clamp-2">{topResult.title}</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="bg-zinc-900 rounded-full px-3 py-1 text-xs">Song</span>
                  <span className="text-sm text-zinc-400">{topResult.artist}</span>
                </div>
                <div className="mt-4">
                  <Button
                    size="icon"
                    className="w-12 h-12 rounded-full bg-green-500 hover:bg-green-400"
                    onClick={(e) => { e.stopPropagation(); playTop(); }}
                    aria-label={`Play ${topResult.title}`}
                  >
                    {current?.id === topResult.id && isPlaying
                      ? <span className="text-black">▮▮</span>
                      : <Play className="w-5 h-5 text-black fill-black ml-0.5" />}
                  </Button>
                </div>
              </div>
            </section>
          )}

          {songs.length > 0 && (
            <section className="mb-8">
              <h2 className="text-2xl mb-4">Songs</h2>
              <TrackList
                tracks={songs}
                collection={{ id: 'search', title: `Search: ${searchQuery}`, kind: 'curated' }}
                showPlays
              />
            </section>
          )}

          {!loading && !error && songs.length === 0 && (
            <div className="mt-10 text-xs text-zinc-600 flex items-center gap-2">
              <SearchIcon className="w-4 h-4" />
              Results come from YouTube via yt-dlp on your machine.
            </div>
          )}
        </div>
      </ScrollArea>
    </main>
  );
}
