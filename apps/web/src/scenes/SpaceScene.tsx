import { RigidBody } from "@react-three/rapier";
import type { ExhibitTarget, WorkExhibitTarget } from "../exhibits/exhibitTarget";
import type { ExhibitManifestItem } from "../exhibits/manifest";
import { ExhibitHoverHighlight } from "../exhibits/ExhibitHoverHighlight";
import { ExhibitRaycast } from "./exhibits/ExhibitRaycast";
import { ExhibitInteractionRegistryProvider } from "./exhibits/ExhibitInteractionRegistryProvider";
import { GuardedPointerLockControls } from "./controls/GuardedPointerLockControls";
import { GallerySoundscape } from "../audio/GallerySoundscape";
import { PlayerController } from "./Player/PlayerController";
import { ENABLE_GALLERY_GLB } from "./gallery/galleryConfig";
import { GalleryModel } from "./gallery/GalleryModel";
import { GallerySpawnProvider } from "./gallery/GallerySpawnProvider";
import { useGallerySpawn } from "./gallery/useGallerySpawn";
import { SafetyGround } from "./gallery/SafetyGround";
import { WallStorybook } from "./gallery/WallStorybook";
import { STORYBOOK_EXHIBIT_ID } from "../storybook/storybookAssets";
import { SpaceOnboarding } from "./onboarding/SpaceOnboarding";
import type { SpaceOnboardingRun } from "./onboarding/spaceOnboardingConfig";
import type { SpacePlayerPose } from "../space/spaceDailyResume";
import type { SpaceQualityConfig } from "../space/spaceVisualSettings";
import type { RendererProfile } from "../rendering/rendererProfile";
import type { ProjectorReadout, ProjectorSlideCommand } from "./projector/projectorSlides";
import type { RefObject } from "react";
import type { ExhibitFocusSample } from "../rendering/exhibitFocusDepth";

type SpaceSceneProps = {
  exhibitTarget: ExhibitTarget | null;
  focusSampleRef: RefObject<ExhibitFocusSample | null>;
  onTargetChange: (target: ExhibitTarget | null) => void;
  loadExhibits: boolean;
  exhibits: ExhibitManifestItem[] | null;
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
  initialPose?: SpacePlayerPose | null;
  onPoseSample?: (pose: SpacePlayerPose) => void;
  onboardingRun: SpaceOnboardingRun;
  quality: SpaceQualityConfig;
  profile: RendererProfile;
};

function SpaceSceneContent({
  exhibitTarget,
  focusSampleRef,
  onTargetChange,
  loadExhibits,
  exhibits,
  onEnvironmentReady,
  onGalleryReady,
  onExhibitReady,
  onExhibitFailed,
  onExhibitDeferred,
  pointerControlsEnabled,
  controlsEnabled,
  projectorCommand,
  onProjectorReadout,
  onFocusExhibit,
  onEmptyClick,
  onboardingEnabled,
  initialPose,
  onPoseSample,
  onboardingRun,
  quality,
  profile,
}: SpaceSceneProps) {
  const { spawn, safetyGroundY, safetyCenterX, safetyCenterZ } = useGallerySpawn();

  return (
    <ExhibitInteractionRegistryProvider>
      <GuardedPointerLockControls enabled={pointerControlsEnabled} />

      {ENABLE_GALLERY_GLB ? <SafetyGround y={safetyGroundY} centerX={safetyCenterX} centerZ={safetyCenterZ} /> : null}
      {ENABLE_GALLERY_GLB ? (
        <GalleryModel
          loadExhibits={loadExhibits}
          exhibits={exhibits}
          onEnvironmentReady={onEnvironmentReady}
          onGalleryReady={onGalleryReady}
          onExhibitReady={onExhibitReady}
          onExhibitFailed={onExhibitFailed}
          onExhibitDeferred={onExhibitDeferred}
          quality={quality}
          profile={profile}
          projectorInteractive={controlsEnabled}
          projectorCommand={projectorCommand}
          onProjectorReadout={onProjectorReadout}
        />
      ) : null}

      {ENABLE_GALLERY_GLB && loadExhibits && exhibits?.some((exhibit) => exhibit.exhibitId === STORYBOOK_EXHIBIT_ID) ? (
        <WallStorybook active={controlsEnabled && exhibitTarget?.interactionKind === "exhibit" && exhibitTarget.exhibitId === STORYBOOK_EXHIBIT_ID} />
      ) : null}

      {!ENABLE_GALLERY_GLB ? (
        <RigidBody type="fixed" colliders="trimesh">
          <mesh position={[0, 0, 0]} receiveShadow>
            <boxGeometry args={[18, 0.2, 18]} />
            <meshToonMaterial color="#ffffff" />
          </mesh>
          <mesh position={[0, 2, -9]} receiveShadow>
            <boxGeometry args={[18, 4, 0.2]} />
            <meshToonMaterial color="#8a8a8a" />
          </mesh>
          <mesh position={[0, 2, 9]} receiveShadow>
            <boxGeometry args={[18, 4, 0.2]} />
            <meshToonMaterial color="#8a8a8a" />
          </mesh>
          <mesh position={[-9, 2, 0]} receiveShadow>
            <boxGeometry args={[0.2, 4, 18]} />
            <meshToonMaterial color="#8a8a8a" />
          </mesh>
          <mesh position={[9, 2, 0]} receiveShadow>
            <boxGeometry args={[0.2, 4, 18]} />
            <meshToonMaterial color="#8a8a8a" />
          </mesh>
        </RigidBody>
      ) : null}

      <PlayerController
        enabled={pointerControlsEnabled}
        spawn={ENABLE_GALLERY_GLB ? spawn : undefined}
        initialPose={initialPose}
        onPoseSample={onPoseSample}
      />

      <GallerySoundscape exhibits={exhibits} />
      <ExhibitHoverHighlight target={controlsEnabled ? exhibitTarget : null} />
      <SpaceOnboarding
        key={onboardingRun.revision}
        enabled={onboardingEnabled}
        run={onboardingRun}
      />
      <ExhibitRaycast
        focusSampleRef={focusSampleRef}
        onTargetChange={onTargetChange}
        onFocusExhibit={onFocusExhibit}
        onEmptyClick={onEmptyClick}
        enabled={controlsEnabled}
      />
    </ExhibitInteractionRegistryProvider>
  );
}

export function SpaceScene(props: SpaceSceneProps) {
  const content = <SpaceSceneContent {...props} />;
  return ENABLE_GALLERY_GLB ? (
    <GallerySpawnProvider>{content}</GallerySpawnProvider>
  ) : content;
}
