import { useLayoutEffect } from "react";
import StartLobby from "../lobby/StartLobby";

export function SpacePage({
  disposing,
  onTrustedEnter,
  onDisposed,
  replayIntro = false,
  onReady,
}: {
  disposing: boolean;
  onTrustedEnter: () => void;
  onDisposed: () => void;
  replayIntro?: boolean;
  onReady?: () => void;
}) {
  useLayoutEffect(() => onReady?.(), [onReady]);
  return (
    <StartLobby
      disposing={disposing}
      onTrustedEnter={onTrustedEnter}
      onDisposed={onDisposed}
      replayIntro={replayIntro}
      holdIntro={Boolean(onReady)}
    />
  );
}

export default SpacePage;
