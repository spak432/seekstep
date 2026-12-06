import assert from 'node:assert/strict';
import test from 'node:test';
import { playerFixture } from './player.ts';

test('Coupang Play toggles the mounted subtitle rows even when the hover menu is hidden', t => {
  const { dom, window, pressC } = playerFixture('play.coupang.com', `
    <video></video>
    <button></button>
    <section hidden>
      <h4>자막</h4>
      <div id="subtitles">
        <div id="off">자막없음</div>
        <div id="ko"><span>한국어</span><svg></svg></div>
        <div id="en"><span>영어</span></div>
      </div>
      <h4>음성</h4>
      <div id="audio">한국어</div>
    </section>
  `);
  t.after(() => dom.window.close());
  const { document } = window;
  const button = document.querySelector('button')!;
  const menu = document.querySelector('section')!;
  const openMenu = t.mock.fn();
  button.addEventListener('click', openMenu);
  const audio = t.mock.fn();
  document.getElementById('audio')!.addEventListener('click', audio);
  for (const row of document.querySelectorAll('#subtitles > div')) {
    row.addEventListener('click', () => {
      menu.querySelector('svg')?.remove();
      const mark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = '선택됨';
      mark.append(title);
      row.append(mark);
    });
  }

  assert.equal(pressC(), true);
  assert.equal(menu.querySelector('svg')?.parentElement?.id, 'off');
  assert.equal(menu.hidden, true);
  assert.equal(pressC(), true);
  assert.equal(menu.querySelector('svg')?.parentElement?.id, 'ko');
  assert.equal(pressC(), true);
  assert.equal(menu.querySelector('svg')?.parentElement?.id, 'off');
  assert.equal(pressC(), true);
  assert.equal(menu.querySelector('svg')?.parentElement?.id, 'ko');
  assert.equal(audio.mock.callCount(), 0);
  assert.equal(openMenu.mock.callCount(), 0);
});

test('Coupang Play opens a lazy subtitle menu through hover and restores the previous track', async t => {
  const { dom, window, pressC } = playerFixture('www.coupangplay.com', `
    <video></video>
    <button aria-describedby="subtitle-tooltip"></button>
    <span id="subtitle-tooltip" hidden>음성 &amp; 자막</span>
  `);
  t.after(() => dom.window.close());
  const trigger = window.document.querySelector('button')!;
  let selected = 'ko';
  const clickTrigger = t.mock.fn();
  trigger.addEventListener('click', clickTrigger);
  trigger.addEventListener('mouseover', () => window.queueMicrotask(() => {
    const panel = window.document.createElement('section');
    panel.innerHTML = `<h4>자막</h4><div>
      <button id="off">자막없음</button>
      <button id="en">영어</button>
      <button id="ko">한국어</button>
    </div>`;
    panel.querySelectorAll('button').forEach(row => {
      row.setAttribute('aria-checked', String(row.id === selected));
      row.addEventListener('click', () => { selected = row.id; });
    });
    trigger.after(panel);
  }));
  trigger.addEventListener('mouseout', () => window.document.querySelector('section')?.remove());

  assert.equal(pressC(), true);
  await new Promise(resolve => window.setTimeout(resolve, 0));
  assert.equal(selected, 'off');
  assert.equal(window.document.querySelector('section'), null);
  assert.equal(pressC(), true);
  await new Promise(resolve => window.setTimeout(resolve, 0));
  assert.equal(selected, 'ko');
  assert.equal(clickTrigger.mock.callCount(), 0);
});

test('Tubi uses only the subtitle options when a CC menu is open', t => {
  const { dom, window, pressC } = playerFixture('tubitv.com', `
    <div data-id="hls">
      <video></video>
      <div role="menu" aria-label="Closed Captions">
        <button role="menuitemradio" aria-checked="true">Off</button>
        <button role="menuitemradio" aria-checked="false">English</button>
        <button role="menuitemradio" aria-checked="false">Español</button>
      </div>
    </div>
  `);
  t.after(() => dom.window.close());
  const tracks = Array.from(window.document.querySelectorAll('button'));
  for (const track of tracks) track.onclick = () => {
    tracks.forEach(option => option.setAttribute('aria-checked', String(option === track)));
  };
  tracks[2].click();
  assert.equal(pressC(), true);
  assert.equal(tracks[0].getAttribute('aria-checked'), 'true');
  assert.equal(pressC(), true);
  assert.equal(tracks[2].getAttribute('aria-checked'), 'true');
});

test('Peacock waits for a subtitle menu that mounts asynchronously', async t => {
  const { dom, window, pressC } = playerFixture('www.peacocktv.com', `
    <div class="video-player">
      <video></video>
      <button aria-label="Audio &amp; Subtitles" aria-expanded="false"></button>
    </div>
  `);
  t.after(() => dom.window.close());
  const { document } = window;
  const trigger = document.querySelector('button')!;
  let chosen = '';
  trigger.onclick = () => {
    const expanded = trigger.getAttribute('aria-expanded') === 'true';
    trigger.setAttribute('aria-expanded', String(!expanded));
    if (expanded) {
      document.querySelector('[role="menu"]')?.remove();
      return;
    }
    window.queueMicrotask(() => {
      const menu = document.createElement('div');
      menu.setAttribute('role', 'menu');
      menu.innerHTML = '<button aria-checked="true">Off</button><button aria-checked="false">English [CC]</button>';
      menu.querySelectorAll('button').forEach(button => {
        button.onclick = () => { chosen = button.textContent!; };
      });
      trigger.after(menu);
    });
  };
  assert.equal(pressC(), true);
  await new Promise(resolve => window.setTimeout(resolve, 0));
  assert.equal(chosen, 'English [CC]');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
});
