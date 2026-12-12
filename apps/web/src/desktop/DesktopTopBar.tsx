import { APP_ROUTE_PATHS } from "../app/routeConfig";
import { TopBar, type TopBarPlate, type TopBarTab } from "../components/TopBar";

export function DesktopTopBar({
  onOpenArchive,
  onReturnToLobby,
  onPlateReady,
}: {
  onOpenArchive: (path: (typeof APP_ROUTE_PATHS)[TopBarTab], plate: TopBarPlate) => void;
  onReturnToLobby: (plate: TopBarPlate) => void;
  onPlateReady?: (plate: TopBarPlate) => void;
}) {
  const openArchive = (tab: TopBarTab, plate: TopBarPlate) =>
    onOpenArchive(APP_ROUTE_PATHS[tab], plate);

  return <TopBar onOpenTab={openArchive} onReturnToLobby={onReturnToLobby} onPlateReady={onPlateReady} />;
}
