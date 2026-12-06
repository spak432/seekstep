"use strict";
// Netflix exposes its player in the page's JavaScript context.
(() => {
    function getPlayer() {
        const netflix = window.netflix;
        const api = netflix?.appContext?.state?.playerApp?.getAPI()?.videoPlayer;
        if (!api)
            return;
        const ids = api.getAllPlayerSessionIds();
        const id = ids.find(value => value.startsWith('watch')) ?? ids[0];
        return id ? api.getVideoPlayerBySessionId(id) : undefined;
    }
    function isOff(track) {
        return !!track.isNoneTrack || /^none$/i.test(track.rawTrackType ?? track.trackType ?? '') ||
            (track.language ?? track.bcp47) === 'none' || /^(off|끄기|꺼짐|없음|자막 끄기)$/i.test(track.displayName ?? '');
    }
    function isForced(track) {
        return !!track.isForcedNarrative || /forced/i.test(track.rawTrackType ?? track.trackType ?? '');
    }
    function sameTrack(a, b) {
        return a === b || (a.trackId != null && a.trackId === b.trackId) ||
            (!!a.displayName && a.displayName === b.displayName && a.trackType === b.trackType);
    }
    let previous;
    window.addEventListener('seekstep-toggle-captions', event => {
        try {
            const player = getPlayer();
            if (!player)
                return;
            const tracks = player.getTimedTextTrackList();
            const off = tracks.find(isOff);
            const current = player.getTimedTextTrack();
            const choices = tracks.filter(track => !isOff(track) && !isForced(track));
            if (!off || !choices.length)
                return;
            if (current && !isOff(current) && !sameTrack(current, off) && !isForced(current)) {
                player.setTimedTextTrack(off);
                previous = current;
            }
            else {
                const next = choices.find(track => previous && sameTrack(track, previous)) ??
                    choices.find(track => /^en\b/i.test(track.bcp47 ?? track.language ?? '')) ?? choices[0];
                player.setTimedTextTrack(next);
            }
            event.preventDefault();
        }
        catch {
            // Player sessions can disappear while Netflix changes titles.
        }
    });
    window.addEventListener('message', event => {
        if (event.source !== window || event.data?.type !== 'SEEKSTEP')
            return;
        const offset = event.data.offsetSec;
        if (typeof offset !== 'number' || !Number.isFinite(offset))
            return;
        try {
            const player = getPlayer();
            if (!player)
                return;
            const target = player.getCurrentTime() + offset * 1000;
            player.seek(Math.max(0, Math.min(player.getDuration(), target)));
        }
        catch {
            // Seeking is unavailable until the player session is ready.
        }
    });
})();
