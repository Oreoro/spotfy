import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Trash2, X } from 'lucide-react';
import { Button } from './ui/button';
import { Switch } from './ui/switch';
import { useLibrary } from '../lib/library';
import { usePlayer } from '../lib/playerContext';
import { clearCache, fetchCache, type CacheStats } from '../lib/api';
import { formatBytes } from '../lib/format';
import { toast } from 'sonner';

interface SettingsViewProps {
  onClose: () => void;
}

const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ['Space', 'Play / pause'],
  ['← / →', 'Seek 5 seconds'],
  ['↑ / ↓', 'Volume'],
  ['N / P', 'Next / previous'],
  ['S / R', 'Shuffle / repeat'],
  ['L / M', 'Like / mute'],
  ['[ / ]', 'Playback speed'],
  ['Q / Y', 'Queue / lyrics'],
  ['/', 'Focus search'],
  ['Esc', 'Close panels'],
];

export function SettingsView({ onClose }: SettingsViewProps) {
  const { health, likedTracks, collections } = useLibrary();
  const { volume, setVolume, liked, queue, autoplay, toggleAutoplay } = usePlayer();
  const [cache, setCache] = useState<CacheStats | null>(null);
  const [clearing, setClearing] = useState(false);

  const refreshCache = useCallback(() => {
    fetchCache().then(setCache).catch(() => setCache(null));
  }, []);

  useEffect(() => {
    refreshCache();
  }, [refreshCache]);

  const onClearCache = useCallback(async () => {
    setClearing(true);
    try {
      const { removed } = await clearCache();
      toast.success(`Removed ${removed} cached track${removed === 1 ? '' : 's'}`);
      refreshCache();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not clear the cache');
    } finally {
      setClearing(false);
    }
  }, [refreshCache]);

  return (
    <div className="fixed inset-0 bg-black z-40 overflow-y-auto">
      <div className="min-h-screen pt-20 pb-32 px-8">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <h1 className="text-3xl">Settings</h1>
            <Button variant="ghost" size="icon" className="rounded-full" onClick={onClose} aria-label="Close settings">
              <X className="w-6 h-6" />
            </Button>
          </div>

          <div className="mb-8">
            <h2 className="text-lg mb-2">Backend</h2>
            <p className="text-sm text-zinc-400 mb-4">
              Audio and search are provided by a local yt-dlp process.
            </p>
            <div className="py-4 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${health?.ok ? 'bg-green-500' : 'bg-red-500'}`} />
                <span className="text-sm">
                  {health?.ok ? `yt-dlp ${health.version}` : (health?.error ?? 'checking…')}
                </span>
              </div>
            </div>
          </div>

          <div className="mb-8">
            <h2 className="text-lg mb-4">Your library</h2>
            <div className="py-4 border-b border-zinc-800 text-sm text-zinc-400 space-y-1">
              <p><span className="text-white">{liked.length}</span> liked songs</p>
              <p><span className="text-white">{likedTracks.length}</span> liked songs with cached metadata</p>
              <p><span className="text-white">{collections.length - 1}</span> imported playlists</p>
            </div>
            <div className="py-4 border-b border-zinc-800 text-sm text-zinc-400">
              <p><span className="text-white">{queue.length}</span> tracks in the current queue</p>
            </div>
          </div>

          <div className="mb-8">
            <h2 className="text-lg mb-2">Offline cache</h2>
            <p className="text-sm text-zinc-400 mb-4">
              Played and downloaded tracks are stored on disk so they start instantly and play without the network.
              The oldest are evicted automatically once the cache is full.
            </p>
            <div className="py-4 border-b border-zinc-800 text-sm text-zinc-400 space-y-1">
              <p>
                <span className="text-white">{cache ? formatBytes(cache.bytes) : '—'}</span>
                {cache && cache.limit > 0 && <> of {formatBytes(cache.limit)}</>} used
              </p>
              <p><span className="text-white">{cache?.count ?? 0}</span> tracks cached</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="mt-4 rounded-full gap-2 border-zinc-700"
              onClick={onClearCache}
              disabled={clearing || !cache || cache.count === 0}
            >
              <Trash2 className="w-3 h-3" />
              {clearing ? 'Clearing…' : 'Clear cache'}
            </Button>
          </div>

          <div className="mb-8">
            <h2 className="text-lg mb-2">Playback</h2>
            <p className="text-sm text-zinc-400 mb-4">Default volume</p>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              className="w-full max-w-md"
            />
            <p className="text-xs text-zinc-500 mt-2">Current: {Math.round(volume * 100)}%</p>
          </div>

          <div className="mb-8">
            <h2 className="text-lg mb-2">Discovery</h2>
            <p className="text-sm text-zinc-400 mb-4">
              The home page learns from what you play and like, and rotates fresh picks each day.
            </p>
            <div className="flex items-center gap-3">
              <Switch id="autoplay" checked={autoplay} onCheckedChange={() => toggleAutoplay()} />
              <label htmlFor="autoplay" className="text-sm text-zinc-300">
                Autoplay radio when the queue ends
              </label>
            </div>
          </div>

          <div className="mb-8">
            <h2 className="text-lg mb-2">Keyboard shortcuts</h2>
            <p className="text-sm text-zinc-400 mb-4">Desktop only; ignored while typing in the search box.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 max-w-2xl">
              {SHORTCUTS.map(([keys, label]) => (
                <div key={keys} className="flex items-center justify-between border-b border-zinc-800 py-2 text-sm text-zinc-400">
                  <span>{label}</span>
                  <kbd className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-200">{keys}</kbd>
                </div>
              ))}
            </div>
          </div>

          <div className="mb-8">
            <h2 className="text-lg mb-2">How this works</h2>
            <ul className="text-sm text-zinc-400 space-y-2 list-disc pl-5 max-w-2xl">
              <li>Search results, playlist track lists and audio all come from YouTube via yt-dlp running on this machine.</li>
              <li>Audio streams instantly while a copy is saved to the cache, so replays need no network.</li>
              <li>The next track is prefetched while the current one plays, which keeps skipping smooth.</li>
              <li>Live streams (24/7 radio) are transcoded on the fly; they cannot be saved for offline.</li>
              <li>Liked songs and imported playlists live in this browser's local storage, not on a server.</li>
              <li>Audio quality is whatever YouTube serves — there is no re-encoding.</li>
            </ul>
            <Button
              variant="outline"
              size="sm"
              className="mt-6 rounded-full gap-2 border-zinc-700"
              onClick={() => window.open('https://github.com/yt-dlp/yt-dlp', '_blank', 'noopener,noreferrer')}
            >
              yt-dlp project <ExternalLink className="w-3 h-3" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
