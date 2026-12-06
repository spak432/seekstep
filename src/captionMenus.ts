interface CaptionMenu {
  trigger: string;
  triggerLabel: RegExp;
  offLabel: RegExp;
}

const coupangMenu: CaptionMenu = {
  trigger: 'button[data-testid="audio-subtitles"], button[data-testid="audio-and-subtitles"]',
  triggerLabel: /^(?:음성\s*(?:&|＆|및|\/|·)\s*자막|audio\s*(?:&|and)\s*subtitles|자막|subtitles)$/i,
  offLabel: /^(?:자막\s*없음|자막\s*끄기|끄기|꺼짐|없음|off)$/i,
};

const tubiMenu: CaptionMenu = {
  trigger: '[data-id="captionsComponent"] button, button[data-id="captionsComponent"]',
  triggerLabel: /^(?:CC|closed captions|subtitles|captions)(?: settings)?$/i,
  offLabel: /^(?:(?:closed )?captions?\s+off|no subtitles|off|none)$/i,
};

const peacockMenu: CaptionMenu = {
  trigger: 'button[data-testid="audio-subtitles"], button[data-t="audio-and-subtitles"]',
  triggerLabel: /^(?:audio\s*(?:&|and)\s*subtitles|subtitles(?:\s*(?:&|and)\s*audio)?|closed captions)$/i,
  offLabel: /^(?:subtitles off|no subtitles|off|none)$/i,
};

const lastMenuTrack = new WeakMap<HTMLVideoElement, string>();
const pendingCaptionMenus = new WeakSet<HTMLVideoElement>();
const optionSelector = 'button, input[type="radio"], [role="option"], [role="radio"], [role="menuitemradio"], [role="menuitem"]';
const controlSelector = 'button, [role="button"], [aria-label], [title]';

function captionControlLabel(control: HTMLElement): string {
  const inputLabel = control instanceof HTMLInputElement
    ? control.labels?.[0]?.textContent ?? control.getAttribute('value')
    : null;
  return (control.getAttribute('aria-label') || inputLabel || control.textContent?.trim() ||
    control.getAttribute('title') || '').trim().replace(/\s+/g, ' ');
}

function coupangOptionLabel(control: HTMLElement): string {
  // Selecting an option can append an SVG checkmark with its own title.
  // Use the option's text so the same label identifies it in either state.
  let text = control.textContent;
  if (control.querySelector('svg title, svg desc, svg text')) {
    const label = control.cloneNode(true) as HTMLElement;
    label.querySelectorAll('svg').forEach(icon => icon.remove());
    text = label.textContent;
  }
  return text?.trim().replace(/\s+/g, ' ') || captionControlLabel(control);
}

function availableCaptionControl(control: HTMLElement, allowHidden = false): boolean {
  if (control.matches(':disabled, [aria-disabled="true"]')) return false;
  if (allowHidden) return true;
  for (let node: HTMLElement | null = control; node; node = node.parentElement) {
    if (node.matches('[hidden], [inert], [aria-hidden="true"]')) return false;
    const style = getComputedStyle(node);
    if (style.display === 'none' && node === control && node.matches('input[type="radio"]')) {
      continue;
    }
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function captionControlSelected(control: HTMLElement, config: CaptionMenu): boolean {
  if (control instanceof HTMLInputElement) return control.checked;
  if (control.matches('[aria-checked="true"], [aria-selected="true"], [data-selected="true"], [data-state="checked"]')) return true;
  if (control.matches('[aria-checked="false"], [aria-selected="false"], [data-selected="false"], [data-state="unchecked"]')) return false;
  const checkmark = '[class*="checkmark" i], [data-icon="check"], svg[class*="check" i], img[src*="check" i]';
  return !!control.querySelector(config === coupangMenu ? checkmark + ', svg' : checkmark);
}

function captionMenuRoots(video: HTMLVideoElement): ParentNode[] {
  const container = video.closest('[data-id="hls"], .video-player, [data-testid="video-player"], [data-testid="player"]');
  const roots = new Set<ParentNode>();
  if (container) roots.add(container);
  const root = video.getRootNode();
  if (root instanceof ShadowRoot) roots.add(root);
  if (document.fullscreenElement?.contains(video)) roots.add(document.fullscreenElement);
  roots.add(document);
  return Array.from(roots);
}

function selectCaptionMenuTrack(
  video: HTMLVideoElement, root: ParentNode, config: CaptionMenu, allowHidden = false
): boolean {
  const isCoupang = config === coupangMenu;
  const labelFor = isCoupang ? coupangOptionLabel : captionControlLabel;
  const controls = Array.from(root.querySelectorAll<HTMLElement>(optionSelector));
  const isOff = (control: HTMLElement) => {
    const label = labelFor(control);
    // A hidden generic "Off" can belong to another setting in the player.
    const matchesOff = allowHidden ? /^자막\s*(?:없음|끄기)$|^no subtitles$/i : config.offLabel;
    return matchesOff.test(label) && availableCaptionControl(control, allowHidden);
  };
  // Find the subtitle group around its Off option. A combined panel can also
  // contain audio tracks and subtitle styling controls.
  const off = controls.find(isOff);
  const customRows = isCoupang ? 'li, div, p, span' : 'li, div, span';
  const maxChildren = isCoupang ? 2 : 0;
  const fallbackOff = off ?? Array.from(root.querySelectorAll<HTMLElement>(customRows)).find(control =>
    control.children.length <= maxChildren && isOff(control)
  );
  if (!fallbackOff) return false;

  let row = fallbackOff;
  if (!off) {
    // A custom option can wrap its label and checkmark in separate elements.
    while (row.parentElement && config.offLabel.test(labelFor(row.parentElement))) {
      row = row.parentElement;
    }
  }
  let group = (row.closest('label') ?? row).parentElement;
  while (group && group.children.length === 1) group = group.parentElement;
  if (!group || group.matches('body, html')) return false;

  const options = Array.from(group.querySelectorAll<HTMLElement>(optionSelector))
    .filter(control => availableCaptionControl(control, allowHidden) && labelFor(control));
  const rows = options.includes(row) && options.length >= 2 ? options :
    Array.from(group.children).filter((control): control is HTMLElement =>
      control instanceof HTMLElement && availableCaptionControl(control, allowHidden) && !!labelFor(control)
    );
  const offRow = rows.find(control => control === row || control.contains(row));
  const languages = rows.filter(control => control !== offRow &&
    !/^(?:자막\s*스타일|subtitle style|caption settings|settings)$/i.test(labelFor(control)));
  if (!offRow || !languages.length) return false;

  const current = languages.find(control => captionControlSelected(control, config));
  if (current && !captionControlSelected(offRow, config)) {
    lastMenuTrack.set(video, labelFor(current));
    offRow.click();
    return true;
  }
  const previous = lastMenuTrack.get(video);
  const next = languages.find(control => labelFor(control) === previous) ??
    languages.find(control => /\bEnglish\b|영어/i.test(labelFor(control))) ?? languages[0];
  next.click();
  return true;
}

function coupangTriggerLabels(control: HTMLElement): string[] {
  const ids = [control.getAttribute('aria-labelledby'), control.getAttribute('aria-describedby')]
    .filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
  const root = control.getRootNode() as Document | ShadowRoot;
  return [
    control.getAttribute('data-tooltip') ?? '',
    control.querySelector('svg title')?.textContent ?? '',
    ...ids.map(id => root.getElementById(id)?.textContent ?? ''),
  ];
}

function hoverCaptionButton(button: HTMLElement, entering: boolean) {
  const direction = entering ? 'over' : 'out';
  const boundary = entering ? 'enter' : 'leave';
  if (typeof PointerEvent === 'function') {
    button.dispatchEvent(new PointerEvent('pointer' + direction, { bubbles: true, pointerType: 'mouse' }));
    button.dispatchEvent(new PointerEvent('pointer' + boundary, { pointerType: 'mouse' }));
  }
  button.dispatchEvent(new MouseEvent('mouse' + direction, { bubbles: true }));
  button.dispatchEvent(new MouseEvent('mouse' + boundary));
}

function toggleCaptionMenu(video: HTMLVideoElement): boolean {
  const host = location.hostname;
  let config: CaptionMenu;
  if (/(^|\.)coupangplay\.com$/.test(host) || host === 'play.coupang.com') config = coupangMenu;
  else if (/(^|\.)peacocktv\.com$/.test(host)) config = peacockMenu;
  else if (/(^|\.)(tubitv\.com|tubi\.tv)$/.test(host)) config = tubiMenu;
  else return false;

  if (pendingCaptionMenus.has(video)) return true;
  const usesHover = config === coupangMenu;
  const roots = captionMenuRoots(video);
  // Synthetic mouse events reach event listeners but do not activate CSS :hover.
  // Coupang's mounted subtitle rows can be selected directly in that case.
  const selectTrack = () => roots.some(root => selectCaptionMenuTrack(video, root, config)) ||
    (usesHover && roots.some(root => selectCaptionMenuTrack(video, root, config, true)));
  if (selectTrack()) return true;

  const candidates = roots.flatMap(root => Array.from(root.querySelectorAll<HTMLElement>(config.trigger + ', ' + controlSelector)));
  const button = candidates.find(control => {
    if (!control.matches('button, [role="button"]') || !availableCaptionControl(control, usesHover)) return false;
    const label = control.getAttribute('aria-label') || control.getAttribute('title') || captionControlLabel(control);
    return control.matches(config.trigger) || config.triggerLabel.test(label.trim()) ||
      (usesHover && coupangTriggerLabels(control).some(value => config.triggerLabel.test(value.trim())));
  });
  if (!button || button.getAttribute('aria-expanded') === 'true') return false;

  if (usesHover) hoverCaptionButton(button, true);
  else button.click();
  const closeMenu = () => {
    if (usesHover) hoverCaptionButton(button, false);
    else if (button.getAttribute('aria-expanded') === 'true') button.click();
  };
  if (selectTrack()) {
    closeMenu();
    return true;
  }

  // React players can mount the options after the triggering click returns.
  pendingCaptionMenus.add(video);
  const observer = new MutationObserver(() => {
    if (!video.isConnected || selectTrack()) finish();
  });
  const finish = () => {
    observer.disconnect();
    clearTimeout(timeout);
    pendingCaptionMenus.delete(video);
    closeMenu();
  };
  const timeout = window.setTimeout(() => {
    finish();
    if (video.isConnected) toggleNativeCaptions(video);
  }, 350);
  for (const root of roots) {
    observer.observe(root, { childList: true, subtree: true, attributes: true });
  }
  return true;
}
