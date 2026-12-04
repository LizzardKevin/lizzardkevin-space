import { useEffect } from "react";
import { useAudioDirector } from "../audio/useAudioDirector";
import { releaseSpacePointerLock } from "./requestSpacePointerLock";

export function SpaceRouteCoordinator({ routeBlocked, started }: { routeBlocked: boolean; started: boolean }) {
  const audio = useAudioDirector();
  const inGallery = started && !routeBlocked;

  useEffect(() => {
    if (started && routeBlocked) {
      releaseSpacePointerLock();
    }
  }, [routeBlocked, started]);

  useEffect(() => {
    const syncAudio = () => {
      audio.setListeningScene(document.hidden ? "hidden" : inGallery ? "gallery" : "page");
    };
    syncAudio();
    document.addEventListener("visibilitychange", syncAudio);
    return () => document.removeEventListener("visibilitychange", syncAudio);
  }, [audio, inGallery]);

  useEffect(() => () => audio.setListeningScene("hidden"), [audio]);

  return null;
}
