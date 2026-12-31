import { useFrame, useThree } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Group } from "three";
import { queueGalleryMaterials } from "../../rendering/prepareGalleryMaterials";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { ARCHIVE_VIEW_HEIGHT, approachingArchive, inArchiveView, gamePlinths, games, type GameWork } from "./archiveRoom";
import { ArchiveFittings } from "./ArchiveFittings";
import { archiveRails } from "./archiveFixtureLayout";
import { ArchivePrints } from "./GalleryPrints";
import { HarbourModel } from "./HarbourModel";
import { StudyModel } from "./GamePlinth";
import { preloadArchive } from "./studyAssets";

const Banyan = lazy(() => import("./Banyan"));

function PreparedGroup({ children }: { children: ReactNode }) {
  const root = useRef<Group>(null);
  const scene = useThree((state) => state.scene);
  useLayoutEffect(() => queueGalleryMaterials(scene, root.current!), [scene]);
  return <group ref={root}>{children}</group>;
}

function GameCase({ id, active }: { id: GameWork; active: boolean }) {
  const [target, setTarget] = useState<Group | null>(null);
  useRegisterExhibitInteractionTarget(target, active);
  const { x, y, z } = gamePlinths[id];
  return (
    <group
      ref={setTarget}
      name={id}
      position={[x, y, z]}
      userData={{
        exhibitId: id,
        archiveScreen: true,
        disableExhibitHoverHighlight: true,
        exhibitMaxDistance: 7,
      }}
    >
      {id === "game_detective_study" ? <StudyModel /> : <HarbourModel />}
    </group>
  );
}

export function ArchiveRoom({ active }: { active: boolean }) {
  const requested = useRef(false);
  // Keep the assembled cases between visits, but stop drawing and picking
  // them downstairs. The water simulation already uses this same sightline.
  const [phase, setPhase] = useState<"deferred" | "visible" | "hidden">("deferred");
  const visible = phase === "visible";
  useFrame(({ camera }) => {
    const approaching = approachingArchive(camera.position);
    if (!requested.current && approaching) {
      requested.current = true;
      preloadArchive();
    }
    const show = inArchiveView(camera.position);
    if (show && !visible) setPhase("visible");
    else if (!show && (visible || (phase === "deferred" && approaching && camera.position.y > ARCHIVE_VIEW_HEIGHT))) {
      setPhase("hidden");
    }
  });
  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        {games.map((id) => {
          const { width, height, depth, x, y, z } = gamePlinths[id];
          return (
            <CuboidCollider
              key={id}
              name={id}
              position={[x, y + height / 2, z]}
              args={[width / 2, height / 2, depth / 2]}
            />
          );
        })}
        {archiveRails.map(({ x, y, z, height, length }) => (
          <CuboidCollider
            key={x}
            name="Archive guard"
            args={[0.024, height / 2, length / 2]}
            position={[x, y + height / 2, z]}
          />
        ))}
      </RigidBody>
      {phase !== "deferred" && (
        <group visible={visible}>
          <PreparedGroup><ArchiveFittings /></PreparedGroup>
          <Suspense fallback={null}>
            <Banyan active={visible && active} />
          </Suspense>
          {games.map((id) => (
            <Suspense key={id} fallback={null}>
              <PreparedGroup><GameCase id={id} active={visible} /></PreparedGroup>
            </Suspense>
          ))}
          <Suspense fallback={null}>
            <PreparedGroup><ArchivePrints active={visible} /></PreparedGroup>
          </Suspense>
        </group>
      )}
    </>
  );
}
