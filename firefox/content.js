"use strict";
const coupangMenu = {
    trigger: 'button[data-testid="audio-subtitles"], button[data-testid="audio-and-subtitles"]',
    triggerLabel: /^(?:음성\s*(?:&|＆|및|\/|·)\s*자막|audio\s*(?:&|and)\s*subtitles|자막|subtitles)$/i,
    offLabel: /^(?:자막\s*없음|자막\s*끄기|끄기|꺼짐|없음|off)$/i,
};
const tubiMenu = {
    trigger: '[data-id="captionsComponent"] button, button[data-id="captionsComponent"]',
    triggerLabel: /^(?:CC|closed captions|subtitles|captions)(?: settings)?$/i,
    offLabel: /^(?:(?:closed )?captions?\s+off|no subtitles|off|none)$/i,
};
const peacockMenu = {
    trigger: 'button[data-testid="audio-subtitles"], button[data-t="audio-and-subtitles"]',
    triggerLabel: /^(?:audio\s*(?:&|and)\s*subtitles|subtitles(?:\s*(?:&|and)\s*audio)?|closed captions)$/i,
    offLabel: /^(?:subtitles off|no subtitles|off|none)$/i,
};
const lastMenuTrack = new WeakMap();
const pendingCaptionMenus = new WeakSet();
const optionSelector = 'button, input[type="radio"], [role="option"], [role="radio"], [role="menuitemradio"], [role="menuitem"]';
const controlSelector = 'button, [role="button"], [aria-label], [title]';
function captionControlLabel(control) {
    const inputLabel = control instanceof HTMLInputElement
        ? control.labels?.[0]?.textContent ?? control.getAttribute('value')
        : null;
    return (control.getAttribute('aria-label') || inputLabel || control.textContent?.trim() ||
        control.getAttribute('title') || '').trim().replace(/\s+/g, ' ');
}
function coupangOptionLabel(control) {
    // Selecting an option can append an SVG checkmark with its own title.
    // Use the option's text so the same label identifies it in either state.
    let text = control.textContent;
    if (control.querySelector('svg title, svg desc, svg text')) {
        const label = control.cloneNode(true);
        label.querySelectorAll('svg').forEach(icon => icon.remove());
        text = label.textContent;
    }
    return text?.trim().replace(/\s+/g, ' ') || captionControlLabel(control);
}
function availableCaptionControl(control, allowHidden = false) {
    if (control.matches(':disabled, [aria-disabled="true"]'))
        return false;
    if (allowHidden)
        return true;
    for (let node = control; node; node = node.parentElement) {
        if (node.matches('[hidden], [inert], [aria-hidden="true"]'))
            return false;
        const style = getComputedStyle(node);
        if (style.display === 'none' && node === control && node.matches('input[type="radio"]')) {
            continue;
        }
        if (style.display === 'none' || style.visibility === 'hidden')
            return false;
    }
    return true;
}
function captionControlSelected(control, config) {
    if (control instanceof HTMLInputElement)
        return control.checked;
    if (control.matches('[aria-checked="true"], [aria-selected="true"], [data-selected="true"], [data-state="checked"]'))
        return true;
    if (control.matches('[aria-checked="false"], [aria-selected="false"], [data-selected="false"], [data-state="unchecked"]'))
        return false;
    const checkmark = '[class*="checkmark" i], [data-icon="check"], svg[class*="check" i], img[src*="check" i]';
    return !!control.querySelector(config === coupangMenu ? checkmark + ', svg' : checkmark);
}
function captionMenuRoots(video) {
    const container = video.closest('[data-id="hls"], .video-player, [data-testid="video-player"], [data-testid="player"]');
    const roots = new Set();
    if (container)
        roots.add(container);
    const root = video.getRootNode();
    if (root instanceof ShadowRoot)
        roots.add(root);
    if (document.fullscreenElement?.contains(video))
        roots.add(document.fullscreenElement);
    roots.add(document);
    return Array.from(roots);
}
function selectCaptionMenuTrack(video, root, config, allowHidden = false) {
    const isCoupang = config === coupangMenu;
    const labelFor = isCoupang ? coupangOptionLabel : captionControlLabel;
    const controls = Array.from(root.querySelectorAll(optionSelector));
    const isOff = (control) => {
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
    const fallbackOff = off ?? Array.from(root.querySelectorAll(customRows)).find(control => control.children.length <= maxChildren && isOff(control));
    if (!fallbackOff)
        return false;
    let row = fallbackOff;
    if (!off) {
        // A custom option can wrap its label and checkmark in separate elements.
        while (row.parentElement && config.offLabel.test(labelFor(row.parentElement))) {
            row = row.parentElement;
        }
    }
    let group = (row.closest('label') ?? row).parentElement;
    while (group && group.children.length === 1)
        group = group.parentElement;
    if (!group || group.matches('body, html'))
        return false;
    const options = Array.from(group.querySelectorAll(optionSelector))
        .filter(control => availableCaptionControl(control, allowHidden) && labelFor(control));
    const rows = options.includes(row) && options.length >= 2 ? options :
        Array.from(group.children).filter((control) => control instanceof HTMLElement && availableCaptionControl(control, allowHidden) && !!labelFor(control));
    const offRow = rows.find(control => control === row || control.contains(row));
    const languages = rows.filter(control => control !== offRow &&
        !/^(?:자막\s*스타일|subtitle style|caption settings|settings)$/i.test(labelFor(control)));
    if (!offRow || !languages.length)
        return false;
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
function coupangTriggerLabels(control) {
    const ids = [control.getAttribute('aria-labelledby'), control.getAttribute('aria-describedby')]
        .filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
    const root = control.getRootNode();
    return [
        control.getAttribute('data-tooltip') ?? '',
        control.querySelector('svg title')?.textContent ?? '',
        ...ids.map(id => root.getElementById(id)?.textContent ?? ''),
    ];
}
function hoverCaptionButton(button, entering) {
    const direction = entering ? 'over' : 'out';
    const boundary = entering ? 'enter' : 'leave';
    if (typeof PointerEvent === 'function') {
        button.dispatchEvent(new PointerEvent('pointer' + direction, { bubbles: true, pointerType: 'mouse' }));
        button.dispatchEvent(new PointerEvent('pointer' + boundary, { pointerType: 'mouse' }));
    }
    button.dispatchEvent(new MouseEvent('mouse' + direction, { bubbles: true }));
    button.dispatchEvent(new MouseEvent('mouse' + boundary));
}
function toggleCaptionMenu(video) {
    const host = location.hostname;
    let config;
    if (/(^|\.)coupangplay\.com$/.test(host) || host === 'play.coupang.com')
        config = coupangMenu;
    else if (/(^|\.)peacocktv\.com$/.test(host))
        config = peacockMenu;
    else if (/(^|\.)(tubitv\.com|tubi\.tv)$/.test(host))
        config = tubiMenu;
    else
        return false;
    if (pendingCaptionMenus.has(video))
        return true;
    const usesHover = config === coupangMenu;
    const roots = captionMenuRoots(video);
    // Synthetic mouse events reach event listeners but do not activate CSS :hover.
    // Coupang's mounted subtitle rows can be selected directly in that case.
    const selectTrack = () => roots.some(root => selectCaptionMenuTrack(video, root, config)) ||
        (usesHover && roots.some(root => selectCaptionMenuTrack(video, root, config, true)));
    if (selectTrack())
        return true;
    const candidates = roots.flatMap(root => Array.from(root.querySelectorAll(config.trigger + ', ' + controlSelector)));
    const button = candidates.find(control => {
        if (!control.matches('button, [role="button"]') || !availableCaptionControl(control, usesHover))
            return false;
        const label = control.getAttribute('aria-label') || control.getAttribute('title') || captionControlLabel(control);
        return control.matches(config.trigger) || config.triggerLabel.test(label.trim()) ||
            (usesHover && coupangTriggerLabels(control).some(value => config.triggerLabel.test(value.trim())));
    });
    if (!button || button.getAttribute('aria-expanded') === 'true')
        return false;
    if (usesHover)
        hoverCaptionButton(button, true);
    else
        button.click();
    const closeMenu = () => {
        if (usesHover)
            hoverCaptionButton(button, false);
        else if (button.getAttribute('aria-expanded') === 'true')
            button.click();
    };
    if (selectTrack()) {
        closeMenu();
        return true;
    }
    // React players can mount the options after the triggering click returns.
    pendingCaptionMenus.add(video);
    const observer = new MutationObserver(() => {
        if (!video.isConnected || selectTrack())
            finish();
    });
    const finish = () => {
        observer.disconnect();
        clearTimeout(timeout);
        pendingCaptionMenus.delete(video);
        closeMenu();
    };
    const timeout = window.setTimeout(() => {
        finish();
        if (video.isConnected)
            toggleNativeCaptions(video);
    }, 350);
    for (const root of roots) {
        observer.observe(root, { childList: true, subtree: true, attributes: true });
    }
    return true;
}
const lastDisneySubtitle = new WeakMap();
function disneyTrackKey(input) {
    return input.id || input.getAttribute('value') || input.labels?.[0]?.textContent?.trim();
}
function disneySubtitlePicker(video) {
    let node = video;
    while (true) {
        const player = node.closest('disney-web-player');
        if (player) {
            const picker = player.querySelector('#subtitleTrackPicker') ??
                player.shadowRoot?.getElementById('subtitleTrackPicker') ??
                player.querySelector('disney-web-player-ui')?.shadowRoot?.getElementById('subtitleTrackPicker');
            if (picker)
                return picker;
        }
        const root = node.getRootNode();
        if (!(root instanceof ShadowRoot))
            break;
        const local = root.getElementById('subtitleTrackPicker');
        if (local)
            return local;
        node = root.host;
    }
    const detachedMenu = document.getElementById('subtitleTrackPicker');
    return detachedMenu?.closest('disney-web-player') ? null : detachedMenu;
}
function toggleDisneyPrimeCaptions(video) {
    if (/(^|\.)(primevideo|amazon)\.com$/.test(location.hostname)) {
        const player = video.closest('[id^="dv-web-player"]') ??
            video.closest('.atvwebplayersdk-player-container');
        if (!player)
            return false;
        // Older players only expose the language menu. Let their own C handler run.
        const buttons = player.querySelectorAll('button[aria-label]:not(:disabled):not([aria-disabled="true"])');
        const toggle = Array.from(buttons).find(button => /^(?:turn (?:on|off) subtitles|자막\s*(?:켜기|끄기))$/i.test(button.getAttribute('aria-label')?.trim() ?? ''));
        if (!toggle)
            return false;
        toggle.click();
        return true;
    }
    if (!/(^|\.)disneyplus\.com$/.test(location.hostname))
        return false;
    const picker = disneySubtitlePicker(video);
    if (!picker)
        return false;
    const off = picker.querySelector('input#subtitleTrackPicker-off, input[type="radio"][value="off"]');
    if (!off || off.matches(':disabled'))
        return false;
    const tracks = Array.from(picker.querySelectorAll('input[type="radio"]'))
        .filter(input => input !== off && !input.matches(':disabled'));
    const selected = tracks.find(input => input.checked);
    if (selected) {
        const key = disneyTrackKey(selected);
        if (key)
            lastDisneySubtitle.set(video, key);
        off.click();
        return true;
    }
    if (!off.checked || !tracks.length)
        return false;
    const previous = lastDisneySubtitle.get(video);
    const target = (previous ? tracks.find(input => disneyTrackKey(input) === previous) : undefined) ??
        tracks.find(input => /\bEnglish\b|영어/i.test(input.labels?.[0]?.textContent ?? '')) ??
        tracks[0];
    target.click();
    return true;
}
// Physical key codes also work while a Korean keyboard layout is active.
const KEY_OFFSETS = {
    ArrowLeft: -5,
    ArrowRight: 5,
    BracketLeft: -3, // [
    BracketRight: 3, // ]
    KeyZ: -3, // z
    KeyX: 3, // x
};
function isYouTubeHost() {
    const host = location.hostname;
    return host === 'youtu.be' ||
        host === 'youtube.com' ||
        host.endsWith('.youtube.com') ||
        host === 'youtube-nocookie.com' ||
        host.endsWith('.youtube-nocookie.com');
}
function isTyping(target) {
    return target instanceof HTMLElement && (target.matches('input, textarea, select, [role="textbox"]') || target.isContentEditable);
}
// Recursively collect video elements hidden inside shadow DOM
function collectVideos(root, out) {
    root.querySelectorAll('video').forEach(v => out.push(v));
    root.querySelectorAll('*').forEach(el => {
        if (el.shadowRoot)
            collectVideos(el.shadowRoot, out);
    });
}
// Disney+ has a hidden stub video alongside the real one. Touching the stub
// pauses playback, so we only consider videos that are actually decoding
// (readyState > 2), have a source, and are visible on screen — then pick
// the main feature (longest duration).
function findVideo(minimumReadyState = HTMLMediaElement.HAVE_FUTURE_DATA) {
    const all = [];
    collectVideos(document, all);
    const candidates = all.filter(v => v.readyState >= minimumReadyState &&
        v.currentSrc &&
        v.duration > 0 &&
        getComputedStyle(v).display !== 'none' &&
        v.offsetWidth > 0);
    if (candidates.length === 0)
        return null;
    const playing = candidates.filter(v => !v.paused);
    const pool = playing.length ? playing : candidates;
    return pool.reduce((a, b) => (b.duration > a.duration ? b : a));
}
// Accumulate rapid key presses: if the previous seek hasn't finished yet
// (video.seeking), stack relative to its target (-5, -5 → -10).
// If the seek already completed, playback has advanced, so base off the
// actual currentTime instead.
let pendingTarget = null;
let pendingAt = 0;
let watchdog;
function seekVideo(offsetSec) {
    const video = findVideo();
    if (!video)
        return false;
    const max = isFinite(video.duration) ? video.duration : Number.MAX_SAFE_INTEGER;
    const base = pendingTarget !== null && video.seeking && performance.now() - pendingAt < 2000
        ? pendingTarget : video.currentTime;
    const target = Math.max(0, Math.min(max - 0.5, base + offsetSec));
    pendingTarget = target;
    pendingAt = performance.now();
    video.currentTime = target;
    guardStall(video, target);
    return true;
}
// When the player renders subtitles via native TextTrack, a seek can leave
// stale cues. Toggle the track mode to force the cue list to recalculate.
function resyncTextTracks(video) {
    const tracks = video.textTracks;
    if (!tracks)
        return;
    for (const t of tracks) {
        if (t.mode === 'showing') {
            t.mode = 'hidden';
            t.mode = 'showing';
        }
    }
}
// MSE players can stall when seeking into an unbuffered region — they fail to
// refetch segments. If the seek doesn't settle, retry once, then wake playback.
function guardStall(video, target) {
    clearTimeout(watchdog);
    const settled = () => {
        clearTimeout(watchdog);
        video.removeEventListener('seeked', settled);
        resyncTextTracks(video);
    };
    video.addEventListener('seeked', settled);
    watchdog = setTimeout(() => {
        video.removeEventListener('seeked', settled);
        if (video.readyState >= 3 && !video.seeking)
            return;
        // Seeking the same spot again prompts the player to refetch segments
        video.currentTime = target + 0.01;
        setTimeout(() => {
            if (video.paused)
                video.play().catch(() => { });
        }, 800);
    }, 1200);
}
// Briefly show the seek offset on screen (e.g., "◀ 5s / 3s ▶")
let toastEl = null;
let toastTimer;
function showToast(offsetSec) {
    if (!document.body)
        return;
    if (!toastEl || !toastEl.isConnected) {
        toastEl = document.createElement('div');
        toastEl.style.cssText = [
            'position:fixed', 'top:12%', 'left:50%', 'transform:translateX(-50%)',
            'z-index:2147483647', 'padding:10px 22px', 'border-radius:8px',
            'background:rgba(0,0,0,0.65)', 'color:#fff',
            'font:600 22px/1.2 sans-serif', 'pointer-events:none',
            'transition:opacity 0.2s', 'opacity:0'
        ].join(';');
        document.body.appendChild(toastEl);
    }
    toastEl.textContent = offsetSec < 0 ? `◀ ${-offsetSec}s` : `${offsetSec}s ▶`;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (toastEl)
        toastEl.style.opacity = '0'; }, 600);
}
// Some players render their own captions. Use their controls first so their
// menus and language preferences stay in sync with the picture.
const lastCaptionTrack = new WeakMap();
function toggleNativeCaptions(video) {
    const tracks = Array.from(video.textTracks).filter(track => track.kind === 'captions' || track.kind === 'subtitles');
    const visible = tracks.filter(track => track.mode === 'showing');
    if (visible.length) {
        lastCaptionTrack.set(video, visible[0]);
        for (const track of visible)
            track.mode = 'disabled';
        return true;
    }
    const previous = lastCaptionTrack.get(video);
    const defaultTrack = video.querySelector('track[default][kind="subtitles"], track[default][kind="captions"]')?.track;
    const next = [previous, defaultTrack].find(track => track && tracks.includes(track)) ?? tracks[0];
    if (!next)
        return false;
    next.mode = 'showing';
    return true;
}
function toggleCaptions() {
    const host = location.hostname;
    if (isYouTubeHost())
        return false;
    if (host.endsWith('.netflix.com') || host === 'netflix.com') {
        if (!/\/watch\/\d+/.test(location.pathname))
            return false;
        // The page-world listener cancels the event only when it selected a track.
        return !window.dispatchEvent(new Event('seekstep-toggle-captions', { cancelable: true }));
    }
    const video = findVideo(HTMLMediaElement.HAVE_METADATA);
    if (!video)
        return false;
    // Prime has a native C shortcut when its dedicated toggle is unavailable.
    if (/(^|\.)(primevideo|amazon)\.com$/.test(host))
        return toggleDisneyPrimeCaptions(video);
    if (toggleDisneyPrimeCaptions(video) || toggleCaptionMenu(video))
        return true;
    return toggleNativeCaptions(video);
}
// We must block keyup/keypress too for keys we handled.
// Some players trigger their own skip on keyup, causing double-seek.
const swallowedKeys = new Set();
window.addEventListener('blur', () => swallowedKeys.clear());
window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
        return;
    if (e.isComposing || e.composedPath().some(isTyping))
        return;
    if (e.code === 'KeyC') {
        if (e.repeat ? swallowedKeys.has(e.code) : toggleCaptions()) {
            swallowedKeys.add(e.code);
            e.preventDefault();
            e.stopImmediatePropagation();
        }
        return;
    }
    const offset = KEY_OFFSETS[e.code];
    if (offset === undefined)
        return;
    // YouTube already seeks 5s on arrow keys. stopImmediatePropagation in
    // isolated world doesn't stop page handlers, so handling arrows would
    // cause double-seek (5s + 5s). On YouTube we only handle [ / ] for 3s.
    if (isYouTubeHost() && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))
        return;
    // Ignore auto-repeat while holding a key — prevents dozens of seeks/sec
    if (e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
    }
    let handled;
    if (location.hostname.endsWith('netflix.com')) {
        // Netflix only works on watch pages (/watch). The actual seek is
        // performed by netflix_main.js in the page context via internal APIs.
        handled = location.pathname.startsWith('/watch');
        if (handled)
            window.postMessage({ type: 'SEEKSTEP', offsetSec: offset }, '*');
    }
    else {
        handled = seekVideo(offset);
    }
    // Only block default behavior (player skip, page navigation) on success
    if (handled) {
        e.preventDefault();
        e.stopImmediatePropagation();
        swallowedKeys.add(e.code);
        showToast(offset);
    }
}, true);
for (const type of ['keyup', 'keypress']) {
    window.addEventListener(type, (e) => {
        if (!swallowedKeys.has(e.code))
            return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === 'keyup')
            swallowedKeys.delete(e.code);
    }, true);
}
