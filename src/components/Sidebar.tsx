import { Download, Library, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { useLibrary } from '../lib/library';
import { usePlayer } from '../lib/playerContext';
import { SIDEBAR_WIDTH_CLASS } from '../lib/layout';
import type { Collection } from '../lib/types';

interface SidebarProps {
  onOpenCollection: (collection: Collection) => void;
  onAddPlaylist: () => void;
  /** Mobile only: the drawer is an overlay there, so it dismisses on navigate. */
  onClose?: () => void;
  open?: boolean;
}

export function Sidebar({ onOpenCollection, onAddPlaylist, onClose, open = true }: SidebarProps) {
  const { collections, likedTracks, downloads, health } = useLibrary();
  const { activeCollection, removeCollection } = usePlayer();

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 top-16 bottom-24 bg-black/60 z-30 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed left-0 top-0 bottom-0 w-72 ${SIDEBAR_WIDTH_CLASS} bg-black pt-20 flex flex-col z-40 transition-transform ${
          open ? 'translate-x-0' : '-translate-x-full'
        } md:translate-x-0`}
        aria-label="Your library"
      >
      <div className="px-3 py-4">
        <div className="flex items-center justify-between mb-4">
          <Button variant="ghost" className="gap-2 text-zinc-400 hover:text-white">
            <Library className="w-5 h-5" />
            Your Library
          </Button>
          <button
            className="w-8 h-8 flex items-center justify-center text-zinc-400 hover:text-white rounded-full hover:bg-zinc-800"
            onClick={onAddPlaylist}
            aria-label="Add a playlist"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {health && (
          <div className="mb-4 text-xs text-zinc-500 px-1">
            {health.ok ? `yt-dlp ${health.version}` : 'yt-dlp not found'}
          </div>
        )}
      </div>

      <ScrollArea className="flex-1 px-3">
        <div className="space-y-1 pb-24">
          {collections.map((collection) => {
            const isLiked = collection.kind === 'liked';
            const isDownloads = collection.kind === 'downloads';
            const subtitle = isLiked
              ? `Playlist • ${likedTracks.length} songs`
              : isDownloads
                ? `Playlist • ${downloads.length} songs`
                : collection.kind === 'imported'
                  ? 'Playlist • YouTube'
                  : 'Curated from YouTube';
            const isActive = activeCollection?.id === collection.id;

            return (
              <div key={collection.id} className="group relative">
                <button
                  className={`w-full flex items-center gap-3 p-2 rounded text-left transition ${
                    isActive ? 'bg-zinc-800' : 'hover:bg-zinc-900'
                  }`}
                  onClick={() => {
                    onOpenCollection(collection);
                    onClose?.();
                  }}
                >
                  {isLiked ? (
                    <div className="w-12 h-12 flex items-center justify-center bg-gradient-to-br from-purple-700 to-purple-900 rounded text-2xl">
                      💜
                    </div>
                  ) : isDownloads ? (
                    <div className="w-12 h-12 rounded bg-gradient-to-br from-green-800 to-zinc-900 flex items-center justify-center">
                      <Download className="w-5 h-5 text-green-400" />
                    </div>
                  ) : collection.kind === 'curated' ? (
                    <div className="w-12 h-12 rounded bg-gradient-to-br from-zinc-700 to-zinc-900 flex items-center justify-center text-lg">
                      🎧
                    </div>
                  ) : (
                    <div className="w-12 h-12 rounded bg-zinc-800 flex items-center justify-center">
                      <Search className="w-4 h-4 text-zinc-500" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-white text-sm truncate">{collection.title}</div>
                    <div className="text-zinc-400 text-xs truncate">{subtitle}</div>
                  </div>
                </button>
                {collection.kind === 'imported' && (
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 w-7 h-7 flex items-center justify-center rounded-full bg-zinc-800 hover:bg-red-900 text-zinc-400 hover:text-red-200 transition"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeCollection(collection.id);
                    }}
                    aria-label={`Remove ${collection.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>
      </aside>
    </>
  );
}
