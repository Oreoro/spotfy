/**
 * Lyrics from LRCLIB (https://lrclib.net), a free, no-key community database
 * that also serves time-synced (LRC) lyrics. Lookups are memoised because the
 * same track tends to be opened repeatedly.
 */

const API = 'https://lrclib.net/api';
// LRCLIB asks clients to identify themselves.
const USER_AGENT = 'spotfy (https://github.com/Oreoro/spotfy)';

const TTL = 24 * 60 * 60 * 1000;
const memo = new Map();

function pick(record) {
  if (!record || typeof record !== 'object') return null;
  return {
    found: true,
    plain: typeof record.plainLyrics === 'string' ? record.plainLyrics : null,
    synced: typeof record.syncedLyrics === 'string' ? record.syncedLyrics : null,
    instrumental: record.instrumental === true,
  };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`lrclib responded HTTP ${res.status}`);
  return res.json();
}

/**
 * Tries an exact match first (artist + track + duration is the most precise),
 * then falls back to a search and takes the closest result.
 */
export async function getLyrics({ artist, title, duration }) {
  const cleanArtist = String(artist ?? '').trim();
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) return { found: false };

  const key = `${cleanArtist}|${cleanTitle}|${duration ? Math.round(duration) : ''}`;
  const hit = memo.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  let result = { found: false };
  try {
    const params = new URLSearchParams({ track_name: cleanTitle });
    if (cleanArtist && cleanArtist !== 'Unknown artist') params.set('artist_name', cleanArtist);
    if (Number.isFinite(duration) && duration > 0) params.set('duration', String(Math.round(duration)));

    const exact = pick(await getJson(`${API}/get?${params.toString()}`));
    if (exact) {
      result = exact;
    } else {
      const searchParams = new URLSearchParams({ track_name: cleanTitle });
      if (cleanArtist && cleanArtist !== 'Unknown artist') searchParams.set('artist_name', cleanArtist);
      const list = await getJson(`${API}/search?${searchParams.toString()}`);
      if (Array.isArray(list)) {
        // Prefer an entry that actually carries lyrics, then the closest duration.
        const ranked = list
          .filter((entry) => entry && (entry.plainLyrics || entry.syncedLyrics || entry.instrumental))
          .sort((a, b) => {
            if (!Number.isFinite(duration)) return 0;
            return Math.abs((a.duration ?? 0) - duration) - Math.abs((b.duration ?? 0) - duration);
          });
        result = pick(ranked[0]) ?? { found: false };
      }
    }
  } catch {
    // Lyrics are a nicety; a lookup failure must not surface as a hard error.
    result = { found: false };
  }

  memo.set(key, { value: result, expires: Date.now() + TTL });
  return result;
}