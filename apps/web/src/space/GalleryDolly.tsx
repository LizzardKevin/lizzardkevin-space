import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useLayoutEffect, useRef } from "react";
import { Vector3 } from "three";
import { DOLLY_METRES, type GalleryDeparture } from "./roomMotion";

/** Animate only the eye, after the player's pose sample. Neither the body nor
 * the stored return position follows the move through the white field. */
export function GalleryDolly({ flight }: { flight: GalleryDeparture }) {
  const camera = useThree((state) => state.camera);
  const { world, rapier } = useRapier();
  const rest = useRef({ position: new Vector3(), forward: new Vector3(), zoom: 1, travel: 1 });
  useLayoutEffect(() => {
    const pose = rest.current;
    pose.position.copy(camera.position);
    camera.getWorldDirection(pose.forward);
    pose.zoom = camera.zoom;
    // A single read of the existing collision world prevents a close wall
    // from revealing the room behind it. The lens still makes the full move.
    const range = DOLLY_METRES * 2;
    const obstruction = world.castShape(
      pose.position, camera.quaternion, pose.forward, new rapier.Ball(.12), 0, range, true,
      rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    pose.travel = obstruction ? obstruction.time_of_impact / range : 1;
    return () => {
      camera.position.copy(pose.position);
      camera.zoom = pose.zoom;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };
  }, [camera, world, rapier]);
  useFrame(({ camera }) => {
    const now = Number(document.timeline.currentTime);
    if (flight.returning) flight.launch(now);
    const move = flight.sample(now);
    const pose = rest.current;
    camera.position.copy(pose.position).addScaledVector(pose.forward, move.distance * pose.travel);
    camera.zoom = pose.zoom * move.zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });
  return null;
}
