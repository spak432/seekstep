import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const bundle = readFileSync(new URL('../chrome/content.js', import.meta.url), 'utf8');
const netflix = readFileSync(new URL('../chrome/netflix_main.js', import.meta.url), 'utf8');

export function playerFixture(host: string, html: string, path = '/watch/12345') {
  const dom = new JSDOM(html, { url: 'https://' + host + path, runScripts: 'outside-only' });
  const { window } = dom;
  const video = window.document.querySelector('video')!;
  Object.defineProperties(video, {
    readyState: { value: 4, configurable: true },
    paused: { value: false, configurable: true },
    duration: { value: 3600, configurable: true },
    currentSrc: { value: 'blob:video', configurable: true },
    offsetWidth: { value: 1280, configurable: true },
    textTracks: { value: [], configurable: true },
  });
  if (host.endsWith('netflix.com')) window.eval(netflix);
  window.eval(bundle);
  function pressC() {
    const options = { key: 'c', code: 'KeyC', bubbles: true, cancelable: true };
    const down = new window.KeyboardEvent('keydown', options);
    window.dispatchEvent(down);
    window.dispatchEvent(new window.KeyboardEvent('keyup', options));
    return down.defaultPrevented;
  }
  return { dom, window, video, pressC };
}
