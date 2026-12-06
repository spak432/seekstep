import assert from 'node:assert/strict';
import test from 'node:test';
import { playerFixture } from './player.ts';

test('a Netflix watch session turns off the current track and restores its exact variant', () => {
  const { window, pressC } = playerFixture('www.netflix.com', '<video></video>');
  const off = { trackId: 'no', isNoneTrack: true, displayName: '끄기' };
  const english = { trackId: 'en', bcp47: 'en', displayName: 'English' };
  const captions = { trackId: 'en-cc', bcp47: 'en', displayName: 'English [CC]' };
  let current = captions;
  let tracks = [off, english, captions];
  window.netflix = { appContext: { state: { playerApp: { getAPI: () => ({ videoPlayer: {
    getAllPlayerSessionIds: () => ['preview', 'watch-1'],
    getVideoPlayerBySessionId: (id: string) => {
      assert.equal(id, 'watch-1');
      return {
        getTimedTextTrackList: () => tracks,
        getTimedTextTrack: () => current,
        setTimedTextTrack: track => { current = track; },
      };
    },
  } }) } } } };
  assert.equal(pressC(), true);
  assert.equal(current, off);
  assert.equal(pressC(), true);
  assert.equal(current, captions);
  assert.equal(pressC(), true);
  tracks = [off];
  assert.equal(pressC(), false);
  assert.equal(current, off);
  window.close();
});

test('native fallback restores a manually selected track and leaves metadata alone', () => {
  const { video, window, pressC } = playerFixture('tubitv.com', '<video></video>');
  const tracks = [
    { kind: 'metadata', mode: 'hidden' },
    { kind: 'captions', mode: 'disabled' },
    { kind: 'subtitles', mode: 'showing' },
  ];
  Object.defineProperty(video, 'textTracks', { value: tracks });
  assert.equal(pressC(), true);
  assert.deepEqual(tracks.map(t => t.mode), ['hidden', 'disabled', 'disabled']);
  assert.equal(pressC(), true);
  assert.deepEqual(tracks.map(t => t.mode), ['hidden', 'disabled', 'showing']);
  window.close();
});

test('YouTube keeps native C, and pages without captions leave C available', () => {
  for (const host of ['www.youtube.com', 'www.youtube-nocookie.com', 'tubitv.com']) {
    const { pressC, video, window } = playerFixture(host, '<video></video>');
    if (host.includes('youtube')) {
      Object.defineProperty(video, 'textTracks', { value: [{ kind: 'captions', mode: 'showing' }] });
    }
    assert.equal(pressC(), false);
    window.close();
  }
});

test('C ignores text entry, modifiers, IME composition, and repeat keydowns', () => {
  const { video, window } = playerFixture('tubitv.com', '<video></video><input>');
  const track = { kind: 'subtitles', mode: 'showing' };
  Object.defineProperty(video, 'textTracks', { value: [track] });
  function key(target: EventTarget, init: KeyboardEventInit = {}) {
    return target.dispatchEvent(new window.KeyboardEvent('keydown', {
      key: 'c', code: 'KeyC', bubbles: true, cancelable: true, ...init,
    }));
  }
  assert.equal(key(window.document.querySelector('input')!), true);
  for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { isComposing: true }]) {
    assert.equal(key(window, init), true);
  }
  assert.equal(track.mode, 'showing');
  assert.equal(key(window), false);
  assert.equal(key(window, { repeat: true }), false);
  assert.equal(track.mode, 'disabled');
  window.close();
});
