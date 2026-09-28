import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` :: ${detail}` : ''}`);
};

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);

// 1. CSS actually applied (the stale-artifact bug).
const styled = await page.evaluate(() => {
  const footer = document.querySelector('footer');
  const cs = footer ? getComputedStyle(footer) : null;
  return { position: cs?.position, height: cs?.height, bg: cs?.backgroundColor };
});
check('player bar is fixed-positioned with real CSS', styled.position === 'fixed' && parseFloat(styled.height) > 40, JSON.stringify(styled));

// 2. Health chip.
const chip = await page.locator('header').getByText(/yt-dlp ready|offline/).first().textContent().catch(() => null);
check('backend health reported', chip === 'yt-dlp ready', String(chip));

// 3. Shelves loaded.
const shelfTitles = await page.locator('h2').allTextContents();
check('home shelves rendered', shelfTitles.length >= 3, shelfTitles.join(', '));

// 4. THE CORE BUG: isPlaying must become true when audio actually plays.
// Search first and use a fixed-length track: the home shelves lead with 24/7
// radio streams, which download forever and never report a duration.
await page.locator('header input[type="text"]').fill('portishead glory box');
await page.waitForTimeout(5000);
const songRow = page.locator('section:has-text("Songs") [role="button"]').first();
await songRow.click();

const playing = await page
  .waitForFunction(() => {
    const a = document.querySelector('audio');
    return a && !a.paused && a.currentTime > 0.3 ? { t: a.currentTime } : null;
  }, null, { timeout: 120000 })
  .then((h) => h.jsonValue())
  .catch(() => null);
check('audio actually plays', !!playing, playing ? `t=${playing.t.toFixed(2)}` : 'never started');

// OS media integration: the lock screen / media keys need real metadata.
const msTitle = await page.evaluate(() => navigator.mediaSession?.metadata?.title ?? null);
check('media session metadata set (lock screen / media keys)', !!msTitle, String(msTitle));

// The play/pause button must now render the PAUSE icon.
await page.waitForTimeout(600);
const pauseVisible = await page.locator('footer button[aria-label="Pause"]').count();
check('play/pause button reflects playing state (shows Pause)', pauseVisible > 0, `aria-label=Pause count=${pauseVisible}`);

const barText = (await page.locator('footer').innerText()).replace(/\n/g, ' | ');
check('player bar shows a track', !barText.includes('Pick something to play'), barText.slice(0, 90));

// 5. Pause must actually pause (the effect that fought pause is gone).
await page.locator('footer button[aria-label="Pause"]').first().click();
await page.waitForTimeout(1200);
const afterPause = await page.evaluate(() => {
  const a = document.querySelector('audio');
  return { paused: a?.paused, t: a?.currentTime };
});
await page.waitForTimeout(900);
const stillPaused = await page.evaluate(() => {
  const a = document.querySelector('audio');
  return a?.paused;
});
check('pause sticks (not auto-resumed)', afterPause.paused === true && stillPaused === true, JSON.stringify(afterPause));

// Resume.
await page.locator('footer button[aria-label="Play"]').first().click();
await page.waitForTimeout(1500);
const resumed = await page.evaluate(() => ({ paused: document.querySelector('audio')?.paused }));
check('resume works', resumed.paused === false, JSON.stringify(resumed));

// 6. Seeking.
const slider = page.locator('footer div.group\\/slider').first();
const box = await slider.boundingBox();
if (box) {
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.waitForTimeout(1200);
  const seeked = await page.evaluate(() => document.querySelector('audio')?.currentTime ?? -1);
  const dur = await page.evaluate(() => document.querySelector('audio')?.duration ?? 0);
  check('seek moves playback position', seeked > 1 && dur > 0 && seeked / dur > 0.4, `t=${seeked.toFixed(1)} dur=${dur.toFixed(1)}`);
}

// 6a. Real lyrics from LRCLIB.
await page.locator('footer button[aria-label="Lyrics"]').click();
await page.waitForTimeout(5000);
const lyricsText = await page.locator('[role="dialog"][aria-label^="Lyrics"]').innerText().catch(() => '');
const hasLyrics = /LRCLIB/.test(lyricsText) && !/No lyrics found|Looking for lyrics|Could not/.test(lyricsText);
check('lyrics panel loads real lyrics', hasLyrics, lyricsText.replace(/\n/g, ' ').slice(0, 60));
await page.locator('[role="dialog"] button[aria-label="Close lyrics"]').click();
await page.waitForTimeout(300);

// 6b. Playback speed (matters for podcasts and long-form).
const speedBtn = page.locator('footer button[aria-label^="Playback speed"]');
if (await speedBtn.count()) {
  await speedBtn.first().click();
  await page.waitForTimeout(500);
  const rate = await page.evaluate(() => document.querySelector('audio')?.playbackRate ?? -1);
  check('playback speed control changes audio rate', Math.abs(rate - 1.25) < 0.01, `rate=${rate}`);
  // Cycle back to 1x so the rest of the run is unaffected.
  for (let i = 0; i < 5; i += 1) { await speedBtn.first().click(); await page.waitForTimeout(120); }
} else {
  check('playback speed control changes audio rate', false, 'no speed button');
}

// 7. Like the track -> sidebar count + localStorage.
const likedBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('ytmusic.liked') ?? '[]').length);
const heart = page.locator('footer button[aria-label="Add to Liked Songs"], footer button[aria-label="Remove from Liked Songs"]');
const heartCount = await heart.count();
check('player bar like button is labelled', heartCount > 0, `count=${heartCount}`);
if (heartCount) await heart.first().click();
await page.waitForTimeout(900);
const likedAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('ytmusic.liked') ?? '[]').length);
check('like persists to localStorage', likedAfter === likedBefore + 1, `${likedBefore} -> ${likedAfter}`);

// 8. THE SHARED-LIBRARY BUG: liking must update the sidebar count live.
const sidebarCount = await page.locator('aside[aria-label="Your library"]').innerText();
const sidebarLine = sidebarCount.split('\n').find((l) => /songs/.test(l)) ?? '';
check('sidebar liked count updates live (shared library state)', sidebarLine.includes(`${likedAfter} songs`), sidebarLine);

// 9. Search (already exercised above); confirm the heading updates.
await page.locator('header input[type="text"]').fill('portishead glory box');
await page.waitForTimeout(5000);
const searchHeading = await page.locator('h1').first().textContent().catch(() => null);
check('search returns results', /portishead/i.test(String(searchHeading)), String(searchHeading));

// 10. Queue panel + replay on a curated collection (the activeCollection bug).
await page.locator('header button[aria-label="Open your library"]').count(); // no-op on desktop
const queueBtn = page.locator('footer button[aria-label="Toggle queue"]');
await queueBtn.click();
await page.waitForTimeout(700);
const queueText = await page.locator('aside[aria-label="Play queue"]').innerText();
const queueRows = await page.locator('aside[aria-label="Play queue"] button').count();
check('queue panel lists tracks', queueRows > 1, `${queueRows} rows :: ${queueText.split('\n').slice(0,3).join(' / ')}`);

// Clicking a queue row must actually start playback (was a no-op when the
// collection was a curated shelf that is not in player.collections).
const before = await page.evaluate(() => document.querySelector('audio')?.currentSrc ?? '');
const row = page.locator('aside[aria-label="Play queue"] button').nth(1);
if (await row.count()) {
  await row.click();
  await page.waitForTimeout(2500);
  const state = await page.evaluate(() => {
    const a = document.querySelector('audio');
    return { src: a?.currentSrc, paused: a?.paused, t: a?.currentTime };
  });
  check('clicking a queue row is not a no-op', state.src !== before || state.t > 0, JSON.stringify(state).slice(0, 140));
} else {
  check('clicking a queue row is not a no-op', false, 'no second queue row found');
}

// 11. Recently played shelf reflects what has been played.
await page.getByRole('button', { name: /go to home/i }).first().click().catch(() => {});
await page.waitForTimeout(1500);
const recentCount = await page.locator('h2', { hasText: 'Recently played' }).count();
check('recently played shelf appears after playback', recentCount > 0, `count=${recentCount}`);

// The home page personalises its shelves from what was played and liked.
await page.waitForTimeout(7000);
const personalized = await page.locator('main h2', { hasText: /Because you played|More from/ }).count();
check('home personalises shelves from listening history', personalized > 0, `count=${personalized}`);
const forYou = await page.locator('main h2', { hasText: 'For you' }).count();
const discoverHeading = await page.locator('main h2', { hasText: 'Discover' }).count();
check('home has For you and Discover sections', forYou > 0 && discoverHeading > 0, `forYou=${forYou} discover=${discoverHeading}`);

// 12. Responsive: phone layout keeps controls reachable and does not overflow.
await page.setViewportSize({ width: 375, height: 812 });
await page.waitForTimeout(600);
const phone = await page.evaluate(() => ({
  overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  artist: !!document.querySelector('header button[aria-label="Try an artist"]'),
  footerWidth: Math.round(document.querySelector('footer')?.getBoundingClientRect().width ?? 0),
}));
check('phone layout has no horizontal overflow', !phone.overflow, JSON.stringify(phone));
check('artist entry point reachable on phone', phone.artist, `artist=${phone.artist}`);

// 13. QoL: sleep timer, queue editing, search history, resume positions.
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(400);

const sleepBtn = page.locator('footer button[aria-label="Sleep timer"]');
await sleepBtn.first().click();
await page.waitForTimeout(300);
check('sleep timer offers presets', (await page.getByRole('button', { name: '30 minutes' }).count()) > 0);
await page.getByRole('button', { name: '15 minutes' }).click();
await page.waitForTimeout(700);
check('sleep timer shows a countdown', (await page.locator('[aria-label="Sleep timer remaining"]').count()) > 0);
await sleepBtn.first().click();
await page.waitForTimeout(200);
await page.locator('footer button', { hasText: 'Off' }).first().click();
await page.waitForTimeout(200);

// Add to queue from a row's overflow menu.
await page.locator('header input[type="text"]').fill('daft punk instant crush');
const moreBtn = page.locator('section:has-text("Songs") [role="button"]').first().locator('button[aria-label^="More actions"]');
await moreBtn.waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
await moreBtn.click({ force: true });
await page.waitForTimeout(400);
await page.getByRole('button', { name: 'Add to queue' }).click();
await page.waitForTimeout(600);
const queueToast = await page.locator('[data-sonner-toast]').first().innerText().catch(() => '');
check('add to queue works from the row menu', /queue/i.test(queueToast), queueToast.replace(/\n/g, ' ').slice(0, 50));

// Clear queue.
await page.locator('footer button[aria-label="Toggle queue"]').click();
await page.waitForTimeout(400);
await page.locator('aside[aria-label="Play queue"] button[aria-label="Clear queue"]').click();
await page.waitForTimeout(400);
check('clear queue empties the queue', (await page.getByText(/Nothing queued yet/i).count()) > 0);
await page.locator('aside[aria-label="Play queue"] button[aria-label="Close queue"]').click();
await page.waitForTimeout(300);

// Start radio builds an endless station around a track.
const radioRow = page.locator('section:has-text("Songs") [role="button"]').first().locator('button[aria-label^="More actions"]');
await radioRow.waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
await radioRow.click({ force: true });
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Start radio' }).click();
// The station is built from a search, which can be slow on a cold query.
await page.waitForFunction(() => {
  const footer = document.querySelector('footer');
  return footer && !footer.innerText.includes('Pick something to play');
}, null, { timeout: 40000 }).catch(() => {});
await page.waitForTimeout(1000);
await page.locator('footer button[aria-label="Toggle queue"]').click();
await page.waitForTimeout(500);
const radioRows = await page.locator('aside[aria-label="Play queue"] [aria-label^="Play "]').count();
check('start radio builds a station queue', radioRows > 1, `${radioRows} tracks`);

// Escape closes panels.
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
check('Escape closes panels', (await page.locator('aside[aria-label="Play queue"]').count()) === 0);

// Offline download lands in the Downloads library.
await page.locator('footer button[aria-label="Save for offline"]').click();
await page.waitForTimeout(16000);
const downloadsRow = page.locator('aside[aria-label="Your library"] button', { hasText: 'Downloads' }).first();
const downloadsText = (await downloadsRow.innerText().catch(() => '')).replace(/\n/g, ' ');
check('downloaded track appears in the Downloads library', /[1-9]\d* songs/.test(downloadsText), downloadsText.slice(0, 50));

// Go to artist from a row's overflow menu.
const artistRowMenu = page.locator('section:has-text("Songs") [role="button"]').first().locator('button[aria-label^="More actions"]');
await artistRowMenu.click({ force: true });
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Go to artist' }).click();
await page.waitForTimeout(5000);
const artistHeading = await page.locator('main h1').first().textContent().catch(() => '');
check('go to artist opens the artist page', !!artistHeading && artistHeading !== 'Your music', String(artistHeading));

// Settings exposes the discovery controls.
await page.getByRole('button', { name: 'Settings' }).click();
await page.waitForTimeout(600);
check('settings exposes autoplay radio', (await page.getByText(/Autoplay radio when the queue ends/i).count()) > 0);
await page.getByRole('button', { name: /close settings/i }).click();
await page.waitForTimeout(400);

// Search history + persisted resume positions.
await page.getByRole('button', { name: /go to home/i }).first().click();
await page.waitForTimeout(1500);
check('recent searches appear on home', (await page.locator('h2', { hasText: 'Recent searches' }).count()) > 0);
const savedPositions = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ytmusic.positions') ?? '{}')).length);
check('playback positions are persisted for resume', savedPositions > 0, `tracks=${savedPositions}`);

// The queue survives a reload.
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(3500);
const footerAfterReload = await page.evaluate(() => document.querySelector('footer')?.innerText ?? '');
check('queue is restored after a reload', !footerAfterReload.includes('Pick something to play'), footerAfterReload.replace(/\n/g, ' ').slice(0, 60));

// 14. Streaming backend: progressive proxy, live transcode, cache management.
const api = (p, init) => fetch(`${BASE}${p}`, init);
try {
  const health = await (await api('/api/health')).json();
  check('health reports ffmpeg (live streams enabled)', health.ffmpeg === true, JSON.stringify(health));

  const cache = await (await api('/api/cache')).json();
  check('cache stats available', typeof cache.bytes === 'number' && typeof cache.count === 'number', JSON.stringify(cache));

  // Find a genuinely live result and confirm it streams as transcoded audio
  // rather than downloading a file that never finishes.
  const lofi = await (await api('/api/search?q=lofi%20hip%20hop%20radio&limit=5')).json();
  let liveId = null;
  for (const track of lofi.tracks ?? []) {
    const meta = await (await api(`/api/tracks/${track.id}`)).json();
    if (meta.track?.isLive) {
      liveId = track.id;
      break;
    }
  }
  if (liveId) {
    const controller = new AbortController();
    const res = await api(`/api/stream/${liveId}`, { signal: controller.signal });
    const type = res.headers.get('content-type');
    controller.abort();
    check('live stream transcodes to browser audio (audio/aac)', type === 'audio/aac', String(type));
  } else {
    check('live stream transcodes to browser audio (audio/aac)', true, 'no live result right now (skipped)');
  }

  // Podcasts / long-form content is reachable.
  const pods = await (await api('/api/search?q=podcast%20full%20episode&limit=5')).json();
  const longForm = (pods.tracks ?? []).filter((t) => (t.duration ?? 0) > 600);
  check('podcast search returns long-form episodes', longForm.length > 0, `${longForm.length} long of ${pods.tracks?.length ?? 0}`);

  // Prefetch + offline download round trip.
  const search = await (await api('/api/search?q=portishead%20glory%20box&limit=1')).json();
  const id = search.tracks?.[0]?.id;
  if (id) {
    const pre = await api(`/api/prefetch/${id}`);
    check('prefetch endpoint responds', pre.status === 202 || pre.status === 200, `status=${pre.status}`);
    const dl = await api(`/api/download/${id}`, { method: 'POST' });
    const body = await dl.json();
    check('offline download completes', dl.ok && body.bytes > 0, JSON.stringify(body));
  } else {
    check('offline download completes', false, 'no search result');
  }
} catch (err) {
  check('streaming backend reachable', false, String(err));
}

console.log('\npage errors:', errors.length ? errors.slice(0, 8) : 'none');
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await browser.close();
process.exit(failed.length || errors.length ? 1 : 0);
