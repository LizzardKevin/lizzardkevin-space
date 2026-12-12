import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Suspense, useRef, useState } from "react";
import type { Group } from "three";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { approachingArchive, inArchiveView, gamePlinths, games, type GameWork } from "./archiveRoom";
import { ArchiveFittings } from "./ArchiveFittings";
import { archiveRails } from "./archiveFixtureLayout";
import { ArchivePrints } from "./GalleryPrints";
import { HarbourModel } from "./HarbourModel";
import { StudyModel } from "./GamePlinth";
import { preloadArchive } from "./studyAssets";

function GameCase({ id }: { id: GameWork }) {
  const [target, setTarget] = useState<Group | null>(null);
  useRegisterExhibitInteractionTarget(target);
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

export function ArchiveRoom() {
  const requested = useRef(false);
  const [visible, setVisible] = useState(false);
  useFrame(({ camera }) => {
    if (!requested.current && approachingArchive(camera.position)) {
      requested.current = true;
      preloadArchive();
    }
    const show = inArchiveView(camera.position);
    if (show !== visible) setVisible(show);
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
      {visible && (
        <>
          <ArchiveFittings />
          {games.map((id) => (
            <Suspense key={id} fallback={null}>
              <GameCase id={id} />
            </Suspense>
          ))}
          <Suspense fallback={null}>
            <ArchivePrints />
          </Suspense>
        </>
      )}
    </>
  );
}
