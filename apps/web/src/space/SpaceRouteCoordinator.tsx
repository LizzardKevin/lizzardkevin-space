import { useEffect } from "react";
import { useAudioDirector } from "../audio/useAudioDirector";
import { releaseSpacePointerLock } from "./requestSpacePointerLock";

export function SpaceRouteCoordinator({
  pauseMainAudio: routePausesAudio,
  routeBlocked,
}: {
  pauseMainAudio: boolean;
  routeBlocked: boolean;
}) {
  const audio = useAudioDirector();

  useEffect(() => {
    if (routeBlocked) {
      releaseSpacePointerLock();
    }
  }, [routeBlocked]);

  useEffect(() => {
    const syncAudio = () => {
      const pauseMainAudio = routePausesAudio || document.hidden;
      audio.setRoutePaused(pauseMainAudio);
    };
    syncAudio();
    document.addEventListener("visibilitychange", syncAudio);
    return () => {
      document.removeEventListener("visibilitychange", syncAudio);
      audio.setRoutePaused(true);
    };
  }, [audio, routePausesAudio]);

  return null;
}
