export interface Track {
  id: string;
  title: string;
  artist: string;
  duration: number | null;
  thumbnail: string | null;
  url: string;
  viewCount: number | null;
  /** A continuous stream (24/7 radio): no seek bar, cannot be downloaded. */
  isLive?: boolean;
}

export interface Playlist {
  title: string;
  description: string;
  thumbnail: string | null;
  channel: string | null;
  count: number;
  tracks: Track[];
}

export interface Collection {
  id: string;
  title: string;
  kind: 'curated' | 'imported' | 'liked' | 'downloads';
  url?: string;
}

export type RepeatMode = 'off' | 'all' | 'one';

export const EMPTY_COLLECTION_ID = 'liked';
