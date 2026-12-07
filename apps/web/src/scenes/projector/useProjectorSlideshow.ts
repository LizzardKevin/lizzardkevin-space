import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import type { ProjectorSlide, ProjectorSlideCommand } from "./projectorSlides";
import { createProjectorSlideshow, type ProjectorPresentation } from "./projectorSlideshow";
import { loadProjectorImageTexture } from "./projectorTexture";

export function useProjectorSlideshow(
  slides: readonly ProjectorSlide[],
  command: ProjectorSlideCommand | null,
  interactive: boolean,
  view: ProjectorPresentation | null,
) {
  const slideshow = useRef<ReturnType<typeof createProjectorSlideshow> | null>(null);
  const lastHandledCommandNonceRef = useRef(command?.nonce ?? 0);

  useLayoutEffect(() => {
    if (!view || slides.length === 0) return;
    const player = createProjectorSlideshow(
      slides, view, loadProjectorImageTexture, readSpaceReducedMotionPreference,
    );
    const updateVisibility = () => player.setHidden(document.hidden);
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    slideshow.current = player;
    return () => {
      slideshow.current = null;
      document.removeEventListener("visibilitychange", updateVisibility);
      player.dispose();
    };
  }, [slides, view]);
  useLayoutEffect(() => {
    slideshow.current?.setInteractive(interactive);
  }, [interactive, slides, view]);
  useLayoutEffect(() => {
    if (!command || command.nonce <= lastHandledCommandNonceRef.current) return;
    lastHandledCommandNonceRef.current = command.nonce;
    slideshow.current?.request(command);
  }, [command]);

  // Update the screen and its interaction ID before the raycast reads this frame.
  useFrame((_, delta) => slideshow.current?.advance(delta * 1000), -1);
}
