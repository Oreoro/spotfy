import { useState } from 'react';
import { Link2, Loader2, X } from 'lucide-react';
import { Button } from './ui/button';
import { useLibrary } from '../lib/library';
import type { Collection } from '../lib/types';

interface ImportPlaylistProps {
  onClose: () => void;
  onImported: (collection: Collection) => void;
}

export function ImportPlaylist({ onClose, onImported }: ImportPlaylistProps) {
  const { importPlaylist, importing, importError, clearImportError } = useLibrary();
  const [value, setValue] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const collection = await importPlaylist(value);
    if (collection) {
      onImported(collection);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-lg p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl">Add a playlist</h2>
          <Button variant="ghost" size="icon" className="w-8 h-8" onClick={onClose} aria-label="Close">
            <X className="w-5 h-5" />
          </Button>
        </div>

        <p className="text-sm text-zinc-400 mb-4">
          Paste a YouTube playlist link, or any YouTube URL/search. yt-dlp reads the track list
          and the audio streams are streamed on demand.
        </p>

        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="relative">
            <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              autoFocus
              value={value}
              onChange={(e) => { setValue(e.target.value); clearImportError(); }}
              placeholder="https://www.youtube.com/playlist?list=…"
              className="w-full bg-zinc-800 rounded pl-10 pr-4 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>
          {importError && <p className="text-sm text-red-400">{importError}</p>}
          <Button
            type="submit"
            className="rounded-full bg-green-500 text-black hover:bg-green-400 font-semibold"
            disabled={importing || value.trim().length === 0}
          >
            {importing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {importing ? 'Reading playlist…' : 'Add playlist'}
          </Button>
        </form>
      </div>
    </div>
  );
}
