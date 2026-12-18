import { useEffect, useMemo } from "react";
import { GALLERY_LIGHT_EMISSIVE } from "./galleryConfig";
import { architecturalGlass } from "./galleryReflections";
import { useGalleryReflections } from "./useGalleryReflections";
import { MeshStandardMaterial, BoxGeometry, CylinderGeometry, Float32BufferAttribute, Quaternion, Vector3, type BufferGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { archiveRails, lightPanels, lightTracks, printLights } from "./archiveFixtureLayout";

function combine(parts: BufferGeometry[]) {
  const all = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return all;
}

// Three static draws for the luminaires, the trim and the stair glazing.
// The rays for the two rows of heads are integrated into the building atlas.
function fittings() {
  const trim: BufferGeometry[] = [],
    lamps: BufferGeometry[] = [],
    glass: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  for (const { x, y, z, height: h, length: l } of archiveRails) {
    glass.push(new BoxGeometry(0.021, h - 0.068, l - 0.042).translate(x, y + h / 2 + 0.014, z));
    trim.push(new BoxGeometry(0.054, 0.045, l).translate(x, y + h, z));
    trim.push(new BoxGeometry(0.05, 0.067, l).translate(x, y + 0.033, z));
    trim.push(new BoxGeometry(0.046, h - 0.05, 0.032).translate(x, y + h / 2, z + l / 2 - 0.017));
  }
  for (const { x, y, z, width: w, depth: d } of lightPanels) {
    lamps.push(new BoxGeometry(w, 0.03, d).translate(x, y, z));
    for (const side of [-1, 1]) {
      trim.push(new BoxGeometry(w + 0.08, 0.122, 0.04).translate(x, y + 0.026, z + side * (d / 2 + 0.02)));
      trim.push(new BoxGeometry(0.04, 0.122, d).translate(x + side * (w / 2 + 0.02), y + 0.026, z));
      trim.push(new BoxGeometry(0.022, 0.032, d).translate(x + (side * w) / 6, y - 0.016, z));
    }
  }
  for (const { x, y, z, length } of lightTracks) {
    trim.push(new BoxGeometry(length, 0.064, 0.085).translate(x, y, z));
  }
  for (const { origin, aim } of printLights) {
    const start = new Vector3(...origin);
    const axis = new Vector3(...aim).sub(start).normalize();
    const align = new Quaternion().setFromUnitVectors(up, axis);
    const barrel = start.clone().addScaledVector(axis, -0.073);
    trim.push(
      new CylinderGeometry(0.072, 0.058, 0.145, 12).applyQuaternion(align).translate(...barrel.toArray()),
    );
    trim.push(new BoxGeometry(0.036, 0.144, 0.036).translate(origin[0], origin[1] + 0.107, origin[2]));
    lamps.push(new CylinderGeometry(0.055, 0.055, 0.004, 12).applyQuaternion(align).translate(...origin));
  }
  const panels = lamps.slice(0, lightPanels.length).reduce((n, part) => n + part.attributes.position.count, 0);
  const bulbs = combine(lamps);
  const colors = new Float32Array(bulbs.attributes.position.count * 3);
  colors.fill(GALLERY_LIGHT_EMISSIVE.panelGain, 0, panels * 3);
  colors.fill(GALLERY_LIGHT_EMISSIVE.spotGain, panels * 3);
  bulbs.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return { metal: combine(trim), bulbs, panes: combine(glass) };
}

export function ArchiveFittings() {
  const reflections = useGalleryReflections();
  const glass = useMemo(() => architecturalGlass(new MeshStandardMaterial({ name: "Archive glazing", opacity: .125, roughness: .25 }), reflections), [reflections]);
  useEffect(() => () => glass.dispose(), [glass]);
  const { metal, bulbs, panes } = useMemo(() => fittings(), []);
  useEffect(
    () => () => {
      metal.dispose();
      bulbs.dispose();
      panes.dispose();
    },
    [metal, bulbs, panes],
  );
  return (
    <group name="Archive fittings">
      <mesh geometry={metal} raycast={() => null} receiveShadow>
        <meshStandardMaterial color="#757b7f" roughness={0.65} metalness={0.16} />
      </mesh>
      <mesh geometry={bulbs} raycast={() => null}>
        <meshBasicMaterial vertexColors color={GALLERY_LIGHT_EMISSIVE.color} toneMapped={false} />
      </mesh>
      <mesh geometry={panes} raycast={() => null}>
        <primitive object={glass} attach="material" />
      </mesh>
    </group>
  );
}
