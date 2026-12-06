const lastDisneySubtitle = new WeakMap<HTMLVideoElement, string>();

function disneyTrackKey(input: HTMLInputElement) {
  return input.id || input.getAttribute('value') || input.labels?.[0]?.textContent?.trim();
}

function disneySubtitlePicker(video: HTMLVideoElement): Element | null {
  let node: Element = video;
  while (true) {
    const player = node.closest('disney-web-player');
    if (player) {
      const picker = player.querySelector('#subtitleTrackPicker') ??
        player.shadowRoot?.getElementById('subtitleTrackPicker') ??
        player.querySelector('disney-web-player-ui')?.shadowRoot?.getElementById('subtitleTrackPicker');
      if (picker) return picker;
    }
    const root = node.getRootNode();
    if (!(root instanceof ShadowRoot)) break;
    const local = root.getElementById('subtitleTrackPicker');
    if (local) return local;
    node = root.host;
  }
  const detachedMenu = document.getElementById('subtitleTrackPicker');
  return detachedMenu?.closest('disney-web-player') ? null : detachedMenu;
}

function toggleDisneyPrimeCaptions(video: HTMLVideoElement): boolean {
  if (/(^|\.)(primevideo|amazon)\.com$/.test(location.hostname)) {
    const player = video.closest('[id^="dv-web-player"]') ??
      video.closest('.atvwebplayersdk-player-container');
    if (!player) return false;

    // Older players only expose the language menu. Let their own C handler run.
    const buttons = player.querySelectorAll<HTMLButtonElement>(
      'button[aria-label]:not(:disabled):not([aria-disabled="true"])'
    );
    const toggle = Array.from(buttons).find(button =>
      /^(?:turn (?:on|off) subtitles|자막\s*(?:켜기|끄기))$/i.test(
        button.getAttribute('aria-label')?.trim() ?? ''
      )
    );
    if (!toggle) return false;
    toggle.click();
    return true;
  }

  if (!/(^|\.)disneyplus\.com$/.test(location.hostname)) return false;

  const picker = disneySubtitlePicker(video);
  if (!picker) return false;
  const off = picker.querySelector<HTMLInputElement>(
    'input#subtitleTrackPicker-off, input[type="radio"][value="off"]'
  );
  if (!off || off.matches(':disabled')) return false;

  const tracks = Array.from(picker.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .filter(input => input !== off && !input.matches(':disabled'));
  const selected = tracks.find(input => input.checked);
  if (selected) {
    const key = disneyTrackKey(selected);
    if (key) lastDisneySubtitle.set(video, key);
    off.click();
    return true;
  }
  if (!off.checked || !tracks.length) return false;

  const previous = lastDisneySubtitle.get(video);
  const target = (previous ? tracks.find(input => disneyTrackKey(input) === previous) : undefined) ??
    tracks.find(input => /\bEnglish\b|영어/i.test(input.labels?.[0]?.textContent ?? '')) ??
    tracks[0];
  target.click();
  return true;
}
