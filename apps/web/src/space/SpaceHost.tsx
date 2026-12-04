import { Suspense } from "react";
import type { SpaceBootController } from "../boot/useSpaceBootController";
import { SpaceDesktopExperience } from "../pages/SpaceDesktopExperience";

export default function SpaceHost({
  boot,
  entered,
  onNavigateToWork,
  routeBlocked,
}: {
  boot: SpaceBootController;
  entered: boolean;
  onNavigateToWork: (exhibitId: string) => void;
  routeBlocked: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <SpaceDesktopExperience
        boot={boot}
        entered={entered}
        loadExhibits
        onNavigateToWork={onNavigateToWork}
        overlay={{ isOverlayOpen: routeBlocked }}
        routeBlocked={routeBlocked}
      />
    </Suspense>
  );
}
