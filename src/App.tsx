import { useEffect, useRef, useState } from 'react';
import { Toaster } from './components/ui/sonner';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MainContent } from './components/MainContent';
import { PlaylistView } from './components/PlaylistView';
import { ArtistView } from './components/ArtistView';
import { SearchView } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { PlayerBar } from './components/PlayerBar';
import { QueuePanel } from './components/QueuePanel';
import { ImportPlaylist } from './components/ImportPlaylist';
import { LyricsPanel } from './components/LyricsPanel';
import { PlayerProvider } from './lib/playerStore';
import { LibraryProvider } from './lib/library';
import { usePlayer } from './lib/playerContext';
import { onNavigate } from './lib/navigation';
import type { Collection } from './lib/types';

type View =
  | { name: 'home' }
  | { name: 'collection'; collection: Collection }
  | { name: 'artist'; artist: string }
  | { name: 'search'; query: string }
  | { name: 'settings' };

export default function App() {
  return (
    <PlayerProvider>
      <LibraryProvider>
        <AppShell />
      </LibraryProvider>
    </PlayerProvider>
  );
}

function AppShell() {
  const player = usePlayer();
  const { current } = player;
  const [view, setView] = useState<View>({ name: 'home' });
  const [searchQuery, setSearchQuery] = useState('');
  const [showQueue, setShowQueue] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const openCollection = (collection: Collection) => {
    setView({ name: 'collection', collection });
    setSidebarOpen(false);
  };

  const openHome = () => {
    setView({ name: 'home' });
    setSearchQuery('');
  };

  // Desktop player shortcuts. Held in a ref so the listener is bound once and
  // always sees the latest player state instead of re-registering per render.
  const playerRef = useRef(player);
  playerRef.current = player;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const p = playerRef.current;
      switch (e.code) {
        case 'Space': e.preventDefault(); p.toggle(); break;
        case 'ArrowRight': e.preventDefault(); p.seek(p.elapsed + 5); break;
        case 'ArrowLeft': e.preventDefault(); p.seek(p.elapsed - 5); break;
        case 'ArrowUp': e.preventDefault(); p.setVolume(Math.min(1, p.volume + 0.05)); break;
        case 'ArrowDown': e.preventDefault(); p.setVolume(Math.max(0, p.volume - 0.05)); break;
        case 'KeyN': p.next(); break;
        case 'KeyP': p.previous(); break;
        case 'KeyM': p.toggleMute(); break;
        case 'KeyS': p.toggleShuffle(); break;
        case 'KeyR': p.cycleRepeat(); break;
        case 'KeyL': if (p.current) p.likeTrack(p.current); break;
        case 'Slash': e.preventDefault(); document.getElementById('global-search')?.focus(); break;
        case 'BracketLeft': p.setPlaybackRate(Math.max(0.5, p.playbackRate - 0.25)); break;
        case 'BracketRight': p.setPlaybackRate(Math.min(3, p.playbackRate + 0.25)); break;
        case 'KeyQ': setShowQueue((v) => !v); break;
        case 'KeyY': if (p.current) setShowLyrics((v) => !v); break;
        case 'Escape':
          setShowQueue(false);
          setShowLyrics(false);
          setShowImport(false);
          setSidebarOpen(false);
          break;
        default: break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Cross-view navigation requests emitted from deep in the tree (e.g. the
  // "Go to artist" row action).
  useEffect(() => onNavigate((intent) => {
    if (intent.type === 'artist') {
      setView({ name: 'artist', artist: intent.name });
    } else {
      setSearchQuery(intent.query);
      setView({ name: 'search', query: intent.query });
    }
  }), []);

  return (
    <div className="h-screen w-screen bg-black text-white overflow-hidden">
      <Toaster position="top-center" />
      <Header
        onHomeClick={openHome}
        searchQuery={searchQuery}
        onSearchQueryChange={(q) => {
          setSearchQuery(q);
          if (q.trim()) setView({ name: 'search', query: q });
          else if (view.name === 'search') setView({ name: 'home' });
        }}
        onSettingsClick={() => setView({ name: 'settings' })}
        onArtistClick={(name) => setView({ name: 'artist', artist: name })}
        onMenuClick={() => setSidebarOpen((v) => !v)}
      />

      {view.name === 'settings' ? (
        <SettingsView onClose={openHome} />
      ) : (
        <>
          <Sidebar
            onOpenCollection={openCollection}
            onAddPlaylist={() => setShowImport(true)}
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />

          {view.name === 'collection' ? (
            <PlaylistView collection={view.collection} onBack={openHome} />
          ) : view.name === 'artist' ? (
            <ArtistView name={view.artist} />
          ) : view.name === 'search' ? (
            <SearchView searchQuery={view.query} />
          ) : (
            <MainContent
              onOpenCollection={openCollection}
              onArtistClick={(name) => setView({ name: 'artist', artist: name })}
              onSearch={(q) => {
                setSearchQuery(q);
                setView({ name: 'search', query: q });
              }}
            />
          )}

          {showQueue && <QueuePanel onClose={() => setShowQueue(false)} />}
          <PlayerBar
            onQueueClick={() => setShowQueue((v) => !v)}
            onLyricsClick={() => setShowLyrics(true)}
          />
        </>
      )}

      {showImport && (
        <ImportPlaylist
          onClose={() => setShowImport(false)}
          onImported={(collection) => openCollection(collection)}
        />
      )}

      {showLyrics && current && (
        <LyricsPanel onClose={() => setShowLyrics(false)} />
      )}
    </div>
  );
}
