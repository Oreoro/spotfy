import { useMemo } from 'react';
import { History, Pause, Play, Radio, Shuffle, Sparkles } from 'lucide-react';
import { ScrollArea } from './ui/scroll-area';
import { Button } from './ui/button';
import { curatedCollection, useShelves } from '../lib/browse';
import {
  buildArtistChips, buildDiscoverShelves, buildPersonalShelves, FIXED_SHELVES, greeting,
  useContinueListening, type Shelf,
} from '../lib/discovery';
import { usePlayer } from '../lib/playerContext';
import { useLibrary } from '../lib/library';
import { CARD_GRID, CONTENT_AREA, VIEWPORT } from '../lib/layout';
import type { Collection, Track } from '../lib/types';

interface MainContentProps {
  onOpenCollection: (collection: Collection) => void;
  onArtistClick: (name: string) => void;
  onSearch: (query: string) => void;
}

export function MainContent({ onOpenCollection, onArtistClick, onSearch }: MainContentProps) {
  const {
    playQueue, current, isPlaying, toggle, recent, searches, clearSearches, clearRecent, startRadio,
  } = usePlayer();
  const { likedTracks, likedCollection, health } = useLibrary();

  // The personal shelves change when the taste profile or the hour changes, not
  // on every render, so the key is a compact signature rather than the arrays.
  const profileKey = useMemo(() => {
    const top = [...recent.slice(0, 5).map((t) => t.artist), ...likedTracks.slice(0, 5).map((t) => t.artist)].join(',');
    return `${recent[0]?.id ?? ''}|${top}|${searches[0] ?? ''}|${new Date().getHours()}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recent, likedTracks, searches]);

  const personal = useMemo(
    () => buildPersonalShelves(recent, likedTracks, searches),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileKey],
  );
  const discover = useMemo(() => buildDiscoverShelves(), []);
  const artistChips = useMemo(() => buildArtistChips(recent, likedTracks), [recent, likedTracks]);
  const continueListening = useContinueListening(recent);

  const allShelves = useMemo<Shelf[]>(
    () => [...personal, ...discover, ...FIXED_SHELVES],
    [personal, discover],
  );
  const { byShelf, loading, error } = useShelves(allShelves);

  const quickAccess: Collection[] = [
    likedCollection,
    ...personal.slice(0, 3).map((s) => curatedCollection(s)),
  ];

  const coverFor = (shelfId: string): string | null => byShelf[shelfId]?.[0]?.thumbnail ?? null;
  const radioSeed = recent[0] ?? likedTracks[0] ?? null;

  const TrackCard = ({ track, tracks, collection }: { track: Track; tracks: Track[]; collection: Collection }) => (
    <div className="bg-zinc-900/40 hover:bg-zinc-800/40 p-3 sm:p-4 rounded-lg group transition">
      <div className="relative mb-3 sm:mb-4">
        {track.thumbnail ? (
          <img src={track.thumbnail} alt="" className="w-full aspect-square object-cover rounded" loading="lazy" />
        ) : (
          <div className="w-full aspect-square rounded bg-zinc-800" />
        )}
        <Button
          size="icon"
          className="absolute bottom-2 right-2 w-11 h-11 rounded-full bg-green-500 hover:bg-green-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-lg"
          onClick={() => {
            if (current?.id === track.id) toggle();
            else playQueue(tracks, tracks.findIndex((t) => t.id === track.id), collection);
          }}
          aria-label={`Play ${track.title} by ${track.artist}`}
        >
          {current?.id === track.id && isPlaying
            ? <Pause className="w-5 h-5 text-black fill-black" />
            : <Play className="w-5 h-5 text-black fill-black ml-0.5" />}
        </Button>
      </div>
      <h3 className="text-sm mb-1 truncate">{track.title}</h3>
      <p className="text-xs text-zinc-400 truncate">{track.artist}</p>
    </div>
  );

  const ShelfSection = ({ shelf }: { shelf: Shelf }) => {
    const tracks = byShelf[shelf.id] ?? [];
    const collection = curatedCollection(shelf);
    return (
      <section>
        <div className="flex items-center justify-between mb-4 gap-3">
          <h2 className="text-xl sm:text-2xl truncate">{shelf.title}</h2>
          <button className="text-sm text-zinc-400 hover:text-white shrink-0" onClick={() => onOpenCollection(collection)}>
            Show all
          </button>
        </div>
        {loading && tracks.length === 0 ? (
          <div className={CARD_GRID}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-4 rounded-lg bg-zinc-900/40 animate-pulse">
                <div className="w-full aspect-square rounded bg-zinc-800 mb-4" />
                <div className="h-3 w-3/4 rounded bg-zinc-800" />
              </div>
            ))}
          </div>
        ) : tracks.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing found for this shelf.</p>
        ) : (
          <div className={CARD_GRID}>
            {tracks.map((track) => (
              <TrackCard key={track.id} track={track} tracks={tracks} collection={collection} />
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <main className={`fixed ${CONTENT_AREA} right-0 ${VIEWPORT} overflow-y-auto bg-gradient-to-b from-zinc-900 to-black`}>
      <ScrollArea className="h-full">
        <div className="p-4 sm:p-6 space-y-8">
          {health && !health.ok && (
            <div className="rounded bg-red-950/40 border border-red-900 text-sm text-red-300 px-4 py-3">
              yt-dlp is not available: {health.error ?? 'unknown error'}. Run <code>npm run setup</code> and restart the server.
            </div>
          )}

          <section className="rounded-xl bg-gradient-to-br from-green-900/40 via-zinc-900 to-black p-5 sm:p-8">
            <p className="text-sm text-green-400 mb-1">{greeting()}</p>
            <h1 className="text-3xl sm:text-5xl mb-3 break-words">Your music</h1>
            <p className="text-sm text-zinc-400 mb-6 max-w-xl">
              Personalised from what you actually play, plus a fresh set of picks every day.
            </p>
            <div className="flex flex-wrap gap-3">
              {likedTracks.length > 0 && (
                <Button
                  className="rounded-full bg-green-500 text-black hover:bg-green-400 gap-2 font-semibold"
                  onClick={() => playQueue(likedTracks, Math.floor(Math.random() * likedTracks.length), likedCollection)}
                >
                  <Shuffle className="w-4 h-4" /> Shuffle Liked Songs
                </Button>
              )}
              {radioSeed && (
                <Button
                  variant="outline"
                  className="rounded-full gap-2 border-zinc-600"
                  onClick={() => startRadio(radioSeed)}
                >
                  <Radio className="w-4 h-4" /> Radio from {radioSeed.artist}
                </Button>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {quickAccess.map((collection) => {
              const cover = collection.id === likedCollection.id
                ? null
                : coverFor(collection.id.replace('curated:', ''));
              return (
                <button
                  key={collection.id}
                  className="flex items-center gap-4 bg-zinc-800/50 hover:bg-zinc-700/50 rounded overflow-hidden group transition"
                  onClick={() => onOpenCollection(collection)}
                >
                  {collection.id === likedCollection.id ? (
                    <div className="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center bg-gradient-to-br from-purple-700 to-purple-900 text-2xl sm:text-3xl shrink-0">
                      💜
                    </div>
                  ) : cover ? (
                    <img src={cover} alt="" className="w-16 h-16 sm:w-20 sm:h-20 object-cover shrink-0" />
                  ) : (
                    <div className="w-16 h-16 sm:w-20 sm:h-20 bg-zinc-700 shrink-0" />
                  )}
                  <span className="text-sm pr-4 truncate text-left">{collection.title}</span>
                </button>
              );
            })}
          </div>

          {continueListening.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <History className="w-5 h-5 text-green-500" />
                <h2 className="text-xl sm:text-2xl">Continue listening</h2>
              </div>
              <div className={CARD_GRID}>
                {continueListening.slice(0, 5).map((track) => (
                  <TrackCard
                    key={track.id}
                    track={track}
                    tracks={continueListening}
                    collection={{ id: 'continue', title: 'Continue listening', kind: 'curated' }}
                  />
                ))}
              </div>
            </section>
          )}

          {error && (
            <div className="rounded bg-zinc-900/60 border border-zinc-800 text-sm text-zinc-300 px-4 py-3">{error}</div>
          )}

          {personal.length > 0 && (
            <section className="space-y-8">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-green-500" />
                <h2 className="text-2xl sm:text-3xl">For you</h2>
              </div>
              {personal.map((shelf) => <ShelfSection key={shelf.id} shelf={shelf} />)}
            </section>
          )}

          <section className="space-y-8">
            <h2 className="text-2xl sm:text-3xl">Discover</h2>
            {discover.map((shelf) => <ShelfSection key={shelf.id} shelf={shelf} />)}
          </section>

          <section className="space-y-8">
            <h2 className="text-2xl sm:text-3xl">Browse</h2>
            {FIXED_SHELVES.map((shelf) => <ShelfSection key={shelf.id} shelf={shelf} />)}
          </section>

          <section>
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-5 h-5 text-green-500" />
              <h2 className="text-xl sm:text-2xl">Artists to explore</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {artistChips.map((name) => (
                <button
                  key={name}
                  onClick={() => onArtistClick(name)}
                  className="px-4 py-2 rounded-full bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-sm transition"
                >
                  {name}
                </button>
              ))}
            </div>
          </section>

          {searches.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl sm:text-2xl">Recent searches</h2>
                <button className="text-sm text-zinc-400 hover:text-white" onClick={clearSearches}>
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {searches.map((query) => (
                  <button
                    key={query}
                    onClick={() => onSearch(query)}
                    className="px-4 py-2 rounded-full bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-sm transition"
                  >
                    {query}
                  </button>
                ))}
              </div>
            </section>
          )}

          {recent.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl sm:text-2xl">Recently played</h2>
                <button className="text-sm text-zinc-400 hover:text-white" onClick={clearRecent}>
                  Clear
                </button>
              </div>
              <div className={CARD_GRID}>
                {recent.slice(0, 5).map((track) => (
                  <TrackCard
                    key={track.id}
                    track={track}
                    tracks={recent}
                    collection={{ id: 'recent', title: 'Recently played', kind: 'curated' }}
                  />
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl sm:text-2xl">Liked Songs</h2>
              <button className="text-sm text-zinc-400 hover:text-white" onClick={() => onOpenCollection(likedCollection)}>
                Show all
              </button>
            </div>
            {likedTracks.length === 0 ? (
              <p className="text-sm text-zinc-500">Songs you like are saved here in your browser.</p>
            ) : (
              <div className={CARD_GRID}>
                {likedTracks.slice(0, 5).map((track) => (
                  <TrackCard key={track.id} track={track} tracks={likedTracks} collection={likedCollection} />
                ))}
              </div>
            )}
          </section>
        </div>
      </ScrollArea>
    </main>
  );
}