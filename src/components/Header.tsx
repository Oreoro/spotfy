import { Home, Search, Menu, Sparkles, Wifi, WifiOff } from 'lucide-react';
import { Button } from './ui/button';
import { useLibrary } from '../lib/library';

interface HeaderProps {
  onHomeClick: () => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  onSettingsClick: () => void;
  onArtistClick: (name: string) => void;
  onMenuClick: () => void;
}

export function Header({
  onHomeClick,
  searchQuery,
  onSearchQueryChange,
  onSettingsClick,
  onArtistClick,
  onMenuClick,
}: HeaderProps) {
  const { health } = useLibrary();

  return (
    <header className="fixed top-0 right-0 left-0 z-50 bg-black px-3 sm:px-6 py-3 flex items-center gap-3">
      <div className="flex items-center gap-3 sm:gap-6 flex-1 min-w-0">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden shrink-0"
          onClick={onMenuClick}
          aria-label="Open your library"
        >
          <Menu className="w-5 h-5" />
        </Button>
        <div className="hidden sm:flex items-center gap-2">
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="white">
            <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
          </svg>
        </div>

        <Button variant="ghost" size="icon" className="hidden sm:inline-flex rounded-full bg-zinc-900 hover:bg-zinc-800" onClick={onHomeClick} aria-label="Go to home">
          <Home className="w-5 h-5" />
        </Button>

        <form
          className="flex-1 min-w-0 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (searchQuery.trim()) onSearchQueryChange(searchQuery);
          }}
        >
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-zinc-400" />
            <input
              id="global-search"
              type="text"
              placeholder="Search YouTube for artists, songs, playlists"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              className="w-full bg-zinc-900 hover:bg-zinc-800 rounded-full pl-10 pr-3 sm:pr-4 py-2 text-sm text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-white"
            />
          </div>
        </form>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
        <div
          className="flex items-center gap-2 text-xs text-zinc-400"
          title={health?.ok ? `yt-dlp ${health.version}` : (health?.error ?? 'backend unreachable')}
        >
          {health?.ok ? <Wifi className="w-4 h-4 text-green-500" /> : <WifiOff className="w-4 h-4 text-red-500" />}
          <span className="hidden lg:inline">{health?.ok ? 'yt-dlp ready' : 'offline'}</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="rounded-full gap-2 px-2 sm:px-3"
          onClick={() => onArtistClick('Radiohead')}
          aria-label="Try an artist"
          title="Try an artist"
        >
          <Sparkles className="w-4 h-4" />
          <span className="hidden md:inline">Try an artist</span>
        </Button>
        <Button variant="ghost" size="icon" className="rounded-full bg-zinc-800" onClick={onSettingsClick} aria-label="Settings">
          <div className="w-6 h-6 rounded-full bg-purple-600 flex items-center justify-center text-xs">M</div>
        </Button>
      </div>
    </header>
  );
}
