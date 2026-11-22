import { TopBar, type TopBarPlate, type TopBarTab } from "../components/TopBar";

export function DesktopTopBar({
  onOpenArchive,
  onReturnToLobby,
}: {
  onOpenArchive: (path: "/profile" | "/devstories", plate: TopBarPlate) => void;
  onReturnToLobby: () => void;
}) {
  const openArchive = (tab: TopBarTab, plate: TopBarPlate) =>
    onOpenArchive(tab === "devStories" ? "/devstories" : "/profile", plate);

  return <TopBar onOpenTab={openArchive} onReturnToLobby={onReturnToLobby} />;
}
