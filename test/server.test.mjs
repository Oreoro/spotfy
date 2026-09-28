import test from 'node:test';
import assert from 'node:assert/strict';

import { AUDIO_MIME, assertTrackId, mimeForExt, toTrack } from '../server/ytdlp.mjs';

test('mimeForExt maps audio containers the browser understands', () => {
  assert.equal(mimeForExt('.m4a'), 'audio/mp4');
  assert.equal(mimeForExt('m4a'), 'audio/mp4');
  assert.equal(mimeForExt('.webm'), 'audio/webm');
  assert.equal(mimeForExt('.opus'), 'audio/ogg');
  assert.equal(mimeForExt('.mp3'), 'audio/mpeg');
  assert.equal(mimeForExt('.unknown'), 'application/octet-stream');
});

test('AUDIO_MIME covers the formats the selector can pick', () => {
  for (const ext of ['.m4a', '.webm', '.opus', '.mp3']) {
    assert.ok(AUDIO_MIME[ext], `${ext} should have a mime type`);
  }
});

test('assertTrackId accepts real ids and rejects anything else', () => {
  assert.equal(assertTrackId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(assertTrackId('a-b_C'), 'a-b_C');
  assert.throws(() => assertTrackId('has space'));
  assert.throws(() => assertTrackId(''));
  assert.throws(() => assertTrackId('../../etc/passwd'));
  assert.throws(() => assertTrackId(undefined));
  assert.throws(() => assertTrackId('a'.repeat(65)));
});

test('toTrack normalises a yt-dlp entry', () => {
  const track = toTrack({
    id: 'abc123',
    title: 'A Song',
    uploader: 'An Artist',
    duration: 212.7,
    view_count: 1234,
    webpage_url: 'https://www.youtube.com/watch?v=abc123',
    thumbnails: [
      { url: 'small.jpg', width: 120 },
      { url: 'large.jpg', width: 640 },
    ],
  });

  assert.equal(track.id, 'abc123');
  assert.equal(track.title, 'A Song');
  assert.equal(track.artist, 'An Artist');
  assert.equal(track.duration, 213);
  assert.equal(track.thumbnail, 'large.jpg');
  assert.equal(track.viewCount, 1234);
  assert.equal(track.isLive, false);
});

test('toTrack falls back sensibly and flags live entries', () => {
  const live = toTrack({ id: 'live1', title: 'Radio', is_live: true });
  assert.equal(live.artist, 'Unknown artist');
  assert.equal(live.duration, null);
  assert.equal(live.isLive, true);
  assert.equal(live.url, 'https://www.youtube.com/watch?v=live1');
});

test('toTrack rejects entries without a usable id', () => {
  assert.equal(toTrack(null), null);
  assert.equal(toTrack({ title: 'no id' }), null);
  assert.equal(toTrack({ id: 'bad id!' }), null);
});