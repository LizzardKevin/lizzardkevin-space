import { Suspense } from "react";
import type { SpaceBootController } from "../boot/useSpaceBootController";
import type { GalleryArrival } from "../lobby/galleryPassageMotion";
import { SpaceDesktopExperience } from "../pages/SpaceDesktopExperience";

export default function SpaceHost({
  boot,
  arrival,
  movingDuringArrival,
  entered,
  routeBlocked,
}: {
  boot: SpaceBootController;
  arrival: GalleryArrival | null;
  movingDuringArrival: boolean;
  entered: boolean;
  routeBlocked: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <SpaceDesktopExperience
        boot={boot}
        arrival={arrival}
        movingDuringArrival={movingDuringArrival}
        entered={entered}
        loadExhibits
        overlay={{ isOverlayOpen: routeBlocked }}
        routeBlocked={routeBlocked}
      />
    </Suspense>
  );
}
