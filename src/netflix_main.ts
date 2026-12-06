// Netflix exposes its player in the page's JavaScript context.
(() => {
  interface SubtitleTrack {
    trackId?: string | number;
    displayName?: string;
    bcp47?: string;
    language?: string;
    rawTrackType?: string;
    trackType?: string;
    isNoneTrack?: boolean;
    isForcedNarrative?: boolean;
  }

  interface Player {
    getCurrentTime(): number;
    getDuration(): number;
    seek(time: number): void;
    getTimedTextTrackList(): SubtitleTrack[];
    getTimedTextTrack(): SubtitleTrack | null;
    setTimedTextTrack(track: SubtitleTrack): void;
  }

  interface NetflixApp {
    appContext: { state: { playerApp: { getAPI(): { videoPlayer: {
      getAllPlayerSessionIds(): string[];
      getVideoPlayerBySessionId(id: string): Player;
    } } } } };
  }

  function getPlayer(): Player | undefined {
    const netflix = (window as Window & { netflix?: NetflixApp }).netflix;
    const api = netflix?.appContext?.state?.playerApp?.getAPI()?.videoPlayer;
    if (!api) return;
    const ids = api.getAllPlayerSessionIds();
    const id = ids.find(value => value.startsWith('watch')) ?? ids[0];
    return id ? api.getVideoPlayerBySessionId(id) : undefined;
  }

  function isOff(track: SubtitleTrack): boolean {
    return !!track.isNoneTrack || /^none$/i.test(track.rawTrackType ?? track.trackType ?? '') ||
      (track.language ?? track.bcp47) === 'none' || /^(off|끄기|꺼짐|없음|자막 끄기)$/i.test(track.displayName ?? '');
  }

  function isForced(track: SubtitleTrack): boolean {
    return !!track.isForcedNarrative || /forced/i.test(track.rawTrackType ?? track.trackType ?? '');
  }

  function sameTrack(a: SubtitleTrack, b: SubtitleTrack): boolean {
    return a === b || (a.trackId != null && a.trackId === b.trackId) ||
      (!!a.displayName && a.displayName === b.displayName && a.trackType === b.trackType);
  }

  let previous: SubtitleTrack | undefined;
  window.addEventListener('seekstep-toggle-captions', event => {
    try {
      const player = getPlayer();
      if (!player) return;
      const tracks = player.getTimedTextTrackList();
      const off = tracks.find(isOff);
      const current = player.getTimedTextTrack();
      const choices = tracks.filter(track => !isOff(track) && !isForced(track));
      if (!off || !choices.length) return;
      if (current && !isOff(current) && !sameTrack(current, off) && !isForced(current)) {
        player.setTimedTextTrack(off);
        previous = current;
      } else {
        const next = choices.find(track => previous && sameTrack(track, previous)) ??
          choices.find(track => /^en\b/i.test(track.bcp47 ?? track.language ?? '')) ?? choices[0];
        player.setTimedTextTrack(next);
      }
      event.preventDefault();
    } catch {
      // Player sessions can disappear while Netflix changes titles.
    }
  });

  window.addEventListener('message', event => {
    if (event.source !== window || event.data?.type !== 'SEEKSTEP') return;
    const offset = event.data.offsetSec;
    if (typeof offset !== 'number' || !Number.isFinite(offset)) return;
    try {
      const player = getPlayer();
      if (!player) return;
      const target = player.getCurrentTime() + offset * 1000;
      player.seek(Math.max(0, Math.min(player.getDuration(), target)));
    } catch {
      // Seeking is unavailable until the player session is ready.
    }
  });
})();
