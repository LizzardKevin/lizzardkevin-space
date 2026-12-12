import { useEffect, useMemo } from "react";
import { BoxGeometry, CylinderGeometry, Quaternion, Vector3, type BufferGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { readingLamps } from "./galleryPrintLayout";
import { LOWER_MASK } from "./galleryViewLayers";

function buildTracks() {
  const frames: BufferGeometry[] = [];
  const lenses: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  for (const z of [2, -7.35]) {
    frames.push(new BoxGeometry(z === 2 ? 13 : 6, 0.055, 0.074).translate(-7.05, 18.772, z));
  }
  for (const [x, y, z, a, b, c] of readingLamps) {
    const mount = new Vector3(x, y, z);
    const forward = new Vector3(a, b, c).sub(mount).normalize();
    const rotation = new Quaternion().setFromUnitVectors(up, forward);
    frames.push(new CylinderGeometry(0.016, 0.016, 0.22, 8).translate(x, y + 0.18, z));
    frames.push(new CylinderGeometry(0.097, 0.083, 0.218, 24).applyQuaternion(rotation).translate(x, y, z));
    const lens = mount.addScaledVector(forward, 0.111);
    lenses.push(
      new CylinderGeometry(0.079, 0.079, 0.009, 24)
        .applyQuaternion(rotation)
        .translate(lens.x, lens.y, lens.z),
    );
  }
  const body = mergeGeometries(frames),
    glass = mergeGeometries(lenses);
  for (const piece of [...frames, ...lenses]) piece.dispose();
  return { body, glass };
}
export function ReadingLights() {
  const { body, glass } = useMemo(() => buildTracks(), []);
  useEffect(
    () => () => {
      body.dispose();
      glass.dispose();
    },
    [body, glass],
  );
  return (
    <>
      <mesh layers-mask={LOWER_MASK} geometry={body} raycast={() => null}>
        <meshStandardMaterial color="#403b32" roughness={0.71} />
      </mesh>
      <mesh layers-mask={LOWER_MASK} geometry={glass} raycast={() => null}>
        <meshBasicMaterial color="#fff9e6" toneMapped={false} />
      </mesh>
    </>
  );
}
