import assert from 'node:assert/strict';
import test from 'node:test';
import { playerFixture } from './player.ts';

test('Disney+ prefers English initially and restores the track most recently selected', t => {
  const { window, dom, pressC } = playerFixture('www.disneyplus.com', `
    <disney-web-player>
      <video></video>
      <fieldset id="subtitleTrackPicker">
        <label><input type="radio" name="sub" id="subtitleTrackPicker-off" checked>끄기</label>
        <label><input type="radio" name="sub" id="korean">한국어</label>
        <label><input type="radio" name="sub" id="english">영어 [CC]</label>
      </fieldset>
    </disney-web-player>
  `);
  t.after(() => dom.window.close());
  const selected = () => window.document.querySelector('input:checked')?.id;

  assert.equal(pressC(), true);
  assert.equal(selected(), 'english');
  window.document.getElementById('korean')!.click();
  assert.equal(pressC(), true);
  assert.equal(selected(), 'subtitleTrackPicker-off');
  assert.equal(pressC(), true);
  assert.equal(selected(), 'korean');
});

test('Prime Video clicks the dedicated subtitle toggle and preserves its language menu', t => {
  const { window, dom, pressC } = playerFixture('www.primevideo.com', `
    <div id="dv-web-player-1">
      <video></video>
      <button id="menu" aria-label="Audio and subtitles"></button>
      <button id="cc" aria-label="Turn on subtitles"></button>
    </div>
  `);
  t.after(() => dom.window.close());
  const menu = window.document.getElementById('menu')!;
  const button = window.document.getElementById('cc')!;
  let clicks = 0;
  button.addEventListener('click', () => {
    clicks++;
    button.setAttribute('aria-label', 'Turn off subtitles');
  });
  const menuClicked = t.mock.fn();
  menu.addEventListener('click', menuClicked);

  assert.equal(pressC(), true);
  assert.equal(pressC(), true);
  assert.equal(clicks, 2);
  button.remove();
  assert.equal(pressC(), false);
  assert.equal(menuClicked.mock.callCount(), 0);
});

test('Disney+ finds the caption picker alongside a video inside an open shadow root', t => {
  const { video, dom, pressC } = playerFixture('www.disneyplus.com',
    '<disney-web-player><video></video></disney-web-player>');
  t.after(() => dom.window.close());
  const root = video.parentElement!.attachShadow({ mode: 'open' });
  root.innerHTML = `<fieldset id="subtitleTrackPicker">
    <input type="radio" name="sub" value="off" checked>
    <input type="radio" name="sub" value="en">
  </fieldset>`;
  root.append(video);
  assert.equal(pressC(), true);
  assert.equal(root.querySelector<HTMLInputElement>('input:checked')?.value, 'en');
});
