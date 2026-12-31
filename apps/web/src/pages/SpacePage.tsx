import StartLobby from "../lobby/StartLobby";

export function SpacePage({
  disposing,
  onTrustedEnter,
  onGalleryCovered,
  onStudioCovered,
  onDisposed,
}: {
  disposing: boolean;
  onTrustedEnter: () => void;
  onGalleryCovered: () => void;
  onStudioCovered: () => void;
  onDisposed: () => void;
}) {
  return (
    <StartLobby
      disposing={disposing}
      onTrustedEnter={onTrustedEnter}
      onGalleryCovered={onGalleryCovered}
      onStudioCovered={onStudioCovered}
      onDisposed={onDisposed}
    />
  );
}

export default SpacePage;
