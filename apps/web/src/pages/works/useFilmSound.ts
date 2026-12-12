import { useEffect, useRef } from "react";
import { useAudioDirector } from "../../audio/useAudioDirector";

// Native video controls can change the mute state without a React render.
export function useFilmSound(source: string | undefined) {
  const ref = useRef<HTMLVideoElement>(null);
  const audio = useAudioDirector();
  useEffect(() => {
    const video = ref.current;
    if (!video || !source) return;
    const sync = () => audio.setFilmAudible(
      !video.paused && !video.ended && !video.muted && video.volume > 0 &&
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA,
    );
    const pauseBackgroundFilm = () => {
      if (document.hidden && document.pictureInPictureElement !== video) video.pause();
    };
    // Looping hero reels already pause and resume with their viewport.
    if (!video.loop) document.addEventListener("visibilitychange", pauseBackgroundFilm);
    const events = ["playing", "pause", "volumechange", "ended", "emptied"];
    for (const event of events) video.addEventListener(event, sync);
    sync();
    return () => {
      for (const event of events) video.removeEventListener(event, sync);
      document.removeEventListener("visibilitychange", pauseBackgroundFilm);
      audio.setFilmAudible(false);
    };
  }, [audio, source]);
  return ref;
}
