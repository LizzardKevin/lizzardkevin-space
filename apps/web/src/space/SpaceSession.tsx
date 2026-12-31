import { Physics, useRapier } from "@react-three/rapier";
import { useFrame } from "@react-three/fiber";
import { Suspense, useContext, useEffect, useRef, type RefObject } from "react";
import { RoomDeparture } from "./roomDeparture";
import { GalleryDolly } from "./GalleryDolly";
import type { ExhibitTarget, WorkExhibitTarget } from "../exhibits/exhibitTarget";
import type { ExhibitManifestItem } from "../exhibits/manifest";
import { releaseExhibitBuilder } from "../scenes/exhibits/accelerateExhibitRaycasts";
import { GalleryRenderPipeline } from "../rendering/GalleryRenderPipeline";
import { nextSceneDpr, type RendererProfile } from "../rendering/rendererProfile";
import { SpaceScene } from "../scenes/SpaceScene";
import { GalleryAtmosphere } from "../scenes/gallery/GalleryAtmosphere";
import {
  ENABLE_GALLERY_RUNTIME_SHADOWS,
  ENABLE_GALLERY_TOON,
  GALLERY_SHADOW,
  GALLERY_TOON,
} from "../scenes/gallery/galleryConfig";
import { GALLERY_KEY_LIGHT_NAME } from "../scenes/gallery/galleryShadow.ts";
import type { ProjectorReadout, ProjectorSlideCommand } from "../scenes/projector/projectorSlides";
import type { SpacePlayerPose } from "./spaceDailyResume";
import type { SpaceOnboardingRun } from "../scenes/onboarding/spaceOnboardingConfig";
import type { SpaceQualityConfig } from "./spaceVisualSettings";
import type { ExhibitFocusSample } from "../rendering/exhibitFocusDepth";
import type { GalleryArrival } from "../lobby/galleryPassageMotion";

const SPACE_PHYSICS_TIME_STEP = 1 / 60;

// The lobby already covers loading. Letting Fiber draw even an empty scene
// here allocates a second, persistent full-size tone-mapping framebuffer.
export function GalleryLoadingFrame() {
  useFrame(() => undefined, 1);
  return null;
}

function PhysicsBootBoundary({ onReady }: { onReady: () => void }) {
  useRapier();
  useEffect(() => onReady(), [onReady]);
  return null;
}

export type SpaceSessionProps = {
  arrival: GalleryArrival | null;
  profile: RendererProfile;
  quality: SpaceQualityConfig;
  motionBlurEnabled: boolean;
  onAdaptiveDprChange: (dpr: number) => void;
  exhibitTarget: ExhibitTarget | null;
  focusVignetteRef: RefObject<HTMLDivElement | null>;
  suspended: boolean;
  focusEnabled: boolean;
  onTargetChange: (target: ExhibitTarget | null) => void;
  loadExhibits: boolean;
  exhibits: ExhibitManifestItem[] | null;
  onPhysicsReady: () => void;
  onEnvironmentReady: () => void;
  onGalleryReady: () => void;
  onExhibitReady: (exhibitId: string) => void;
  onExhibitFailed: (exhibitId: string) => void;
  onExhibitDeferred: (exhibitId: string) => void;
  pointerControlsEnabled: boolean;
  controlsEnabled: boolean;
  projectorCommand: ProjectorSlideCommand | null;
  onProjectorReadout: (readout: ProjectorReadout | null) => void;
  onFocusExhibit: (target: WorkExhibitTarget) => void;
  onEmptyClick: () => void;
  onboardingEnabled: boolean;
  initialPose: SpacePlayerPose | null;
  onPoseSample: (pose: SpacePlayerPose) => void;
  onboardingRun: SpaceOnboardingRun;
};

const FRAME_BUDGET_WINDOW_SECONDS = 1.25;

function TargetFrameRateController({
  targetFps,
  maxDpr,
  onDprChange,
}: {
  targetFps: number;
  maxDpr: number;
  onDprChange: (dpr: number) => void;
}) {
  const sample = useRef({ elapsed: 0, frames: 0 });

  useFrame((state, delta) => {
    if (document.hidden || delta <= 0 || delta > 1) {
      sample.current.elapsed = 0;
      sample.current.frames = 0;
      return;
    }

    sample.current.elapsed += delta;
    sample.current.frames += 1;
    if (sample.current.elapsed < FRAME_BUDGET_WINDOW_SECONDS || sample.current.frames < 6) return;

    const measuredFps = sample.current.frames / sample.current.elapsed;
    const currentDpr = state.viewport.dpr;
    const nextDpr = nextSceneDpr(currentDpr, maxDpr, measuredFps, targetFps);
    if (Math.abs(nextDpr - currentDpr) >= 0.01) onDprChange(nextDpr);
    sample.current.elapsed = 0;
    sample.current.frames = 0;
  });

  return null;
}

export function SpaceSession({
  arrival,
  profile,
  quality,
  motionBlurEnabled,
  focusVignetteRef,
  suspended,
  focusEnabled,
  onAdaptiveDprChange,
  onPhysicsReady,
  ...sceneProps
}: SpaceSessionProps) {
  const focusSampleRef = useRef<ExhibitFocusSample | null>(null);
  const departure = useContext(RoomDeparture);
  useEffect(() => releaseExhibitBuilder, []);
  return (
    <>
      {/* Shader compilation and the isolated shard draw are not samples of walking performance. */}
      {!arrival && (
        <TargetFrameRateController
          targetFps={quality.performance.targetFps}
          onDprChange={onAdaptiveDprChange}
          maxDpr={Math.max(1, Math.min(profile.maxDpr, window.devicePixelRatio || 1))}
        />
      )}
      <color attach="background" args={[GALLERY_TOON.background]} />
      <GalleryAtmosphere />
      <ambientLight intensity={ENABLE_GALLERY_TOON ? GALLERY_TOON.ambientIntensity : 0.42} />
      {ENABLE_GALLERY_TOON ? (
        <>
          <directionalLight
            name={GALLERY_KEY_LIGHT_NAME}
            position={GALLERY_TOON.keyLight.position}
            intensity={GALLERY_TOON.keyLight.intensity}
            color={GALLERY_TOON.keyLight.color}
            castShadow={profile.shadows && ENABLE_GALLERY_RUNTIME_SHADOWS}
            shadow-mapSize-width={GALLERY_SHADOW.mapSize}
            shadow-mapSize-height={GALLERY_SHADOW.mapSize}
            shadow-normalBias={GALLERY_SHADOW.normalBias}
            shadow-bias={GALLERY_SHADOW.bias}
            shadow-radius={GALLERY_SHADOW.radius}
            shadow-intensity={GALLERY_SHADOW.intensity}
            shadow-autoUpdate={false}
          />
          <directionalLight
            position={GALLERY_TOON.fillLight.position}
            intensity={GALLERY_TOON.fillLight.intensity}
            color={GALLERY_TOON.fillLight.color}
          />
        </>
      ) : null}
      <hemisphereLight
        args={
          ENABLE_GALLERY_TOON
            ? [
                GALLERY_TOON.hemisphere.sky,
                GALLERY_TOON.hemisphere.ground,
                GALLERY_TOON.hemisphere.intensity,
              ]
            : ["#e8eef5", "#8a8078", 0.35]
        }
      />
      <Suspense fallback={<GalleryLoadingFrame />}>
        <Physics gravity={[0, -9.81, 0]} timeStep={SPACE_PHYSICS_TIME_STEP} updatePriority={-2}>
          <PhysicsBootBoundary onReady={onPhysicsReady} />
          <SpaceScene {...sceneProps} focusSampleRef={focusSampleRef} quality={quality} profile={profile} />
          {departure && <GalleryDolly flight={departure} />}
        </Physics>
        {profile.postProcessing || motionBlurEnabled || quality.post.ambientOcclusion.enabled || quality.post.exhibitFocus.enabled ? (
          <GalleryRenderPipeline
            arrival={arrival}
            bloom={quality.post.bloom}
            ambientOcclusion={quality.post.ambientOcclusion}
            exhibitFocus={quality.post.exhibitFocus}
            focusSampleRef={focusSampleRef}
            focusVignetteRef={focusVignetteRef}
            suspended={suspended}
            focusEnabled={focusEnabled}
            fullPostProcessing={profile.postProcessing}
            motionBlurEnabled={motionBlurEnabled}
          />
        ) : null}
      </Suspense>
    </>
  );
}
