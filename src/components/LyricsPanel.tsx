import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Music2, X } from 'lucide-react';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { fetchLyrics, type Lyrics } from '../lib/api';
import { usePlayer } from '../lib/playerContext';

interface LyricsPanelProps {
  onClose: () => void;
}

interface LrcLine {
  time: number;
  text: string;
}

/** Parses `[mm:ss.xx] line` timestamps out of an LRC document. */
function parseLrc(text: string): LrcLine[] {
  const lines: LrcLine[] = [];
  for (const raw of text.split('\n')) {
    const match = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(raw.trim());
    if (!match) continue;
    const content = match[3].trim();
    if (!content) continue;
    lines.push({ time: Number(match[1]) * 60 + Number(match[2]), text: content });
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function LyricsPanel({ onClose }: LyricsPanelProps) {
  const { current, elapsed } = usePlayer();
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef<HTMLParagraphElement>(null);

  const trackId = current?.id ?? null;

  useEffect(() => {
    if (!current) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setLyrics(null);
    fetchLyrics(
      { artist: current.artist, title: current.title, duration: current.duration },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setLyrics(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Could not load lyrics');
        setLoading(false);
      });
    return () => controller.abort();
    // Refetch only when the track changes, not on every position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId]);

  const lines = useMemo(() => (lyrics?.synced ? parseLrc(lyrics.synced) : []), [lyrics]);

  const activeIndex = useMemo(() => {
    if (lines.length === 0) return -1;
    let index = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].time <= elapsed + 0.25) index = i;
      else break;
    }
    return index;
  }, [lines, elapsed]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeIndex]);

  return (
    <div
      className="fixed right-0 top-16 bottom-24 w-full sm:w-96 bg-zinc-950 border-l border-zinc-900 z-30 flex flex-col"
      role="dialog"
      aria-label={`Lyrics for ${current?.title ?? 'track'}`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-900">
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{current?.title ?? 'Lyrics'}</div>
          <div className="text-xs text-zinc-400 truncate">{current?.artist ?? ''}</div>
        </div>
        <Button variant="ghost" size="icon" className="w-8 h-8" onClick={onClose} aria-label="Close lyrics">
          <X className="w-4 h-4" />
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-6 text-sm leading-relaxed">
          {loading && <p className="text-zinc-500">Looking for lyrics…</p>}
          {!loading && error && <p className="text-zinc-500">{error}</p>}
          {!loading && !error && lyrics && !lyrics.found && (
            <div className="text-zinc-500">
              <Music2 className="w-6 h-6 mb-3 text-zinc-600" />
              No lyrics found for this track.
            </div>
          )}
          {!loading && lyrics?.instrumental && (
            <p className="text-zinc-500">This track is instrumental.</p>
          )}

          {!loading && lines.length > 0 && (
            <div className="space-y-3">
              {lines.map((line, i) => (
                <p
                  key={`${line.time}-${i}`}
                  ref={i === activeIndex ? activeRef : undefined}
                  className={`transition-colors ${
                    i === activeIndex ? 'text-white font-medium' : 'text-zinc-500'
                  }`}
                >
                  {line.text}
                </p>
              ))}
            </div>
          )}

          {!loading && lines.length === 0 && lyrics?.plain && (
            <pre className="whitespace-pre-wrap font-sans text-zinc-300">{lyrics.plain}</pre>
          )}
        </div>
      </ScrollArea>

      <div className="border-t border-zinc-900 p-3 flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-600">Lyrics via LRCLIB</span>
        {current && (
          <Button
            variant="outline"
            size="sm"
            className="rounded-full gap-2 border-zinc-700"
            onClick={() => window.open(current.url, '_blank', 'noopener,noreferrer')}
          >
            Open on YouTube <ExternalLink className="w-3 h-3" />
          </Button>
        )}
      </div>
    </div>
  );
}