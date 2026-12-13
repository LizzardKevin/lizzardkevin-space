import { useEffect, useMemo } from "react";
import {
  BoxGeometry,
  CylinderGeometry,
  Color,
  BufferAttribute,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { galleryLettering } from "../../space/minimap/galleryWayfinding";
import { useCanvasFamily } from "./useCanvasFamily";
import { ENTRY_MASK } from "./galleryViewLayers";

function handrail() {
  const rails: BufferGeometry[] = [],
    brackets: BufferGeometry[] = [];
  const axis = new Vector3(0, 1, 0);
  function rail(a: Vector3, b: Vector3) {
    const span = b.clone().sub(a);
    const centre = a.clone().lerp(b, 0.5);
    const tube = new CylinderGeometry(0.034, 0.034, span.length(), 16);
    tube.applyQuaternion(new Quaternion().setFromUnitVectors(axis, span.normalize()));
    tube.translate(centre.x, centre.y, centre.z);
    rails.push(tube);
  }
  for (const side of [1, -1]) {
    const x = -0.55 + 0.91 * side;
    const a = new Vector3(x, 36.86, -21.74),
      b = new Vector3(x, 29.87, -11.25);
    rail(a, b);
    rail(a, a.clone().add(new Vector3(0, 0, -0.36)));
    rail(b, b.clone().add(new Vector3(0, 0, 0.3)));
    for (let i = 0; i <= 10; i++) {
      const c = a.clone().lerp(b, (i + 0.1) / 10.2);
      brackets.push(new BoxGeometry(0.102, 0.018, 0.023).translate(x + side * 0.046, c.y - 0.107, c.z));
      brackets.push(new BoxGeometry(0.017, 0.097, 0.023).translate(x, c.y - 0.058, c.z));
    }
  }
  const result = { tubes: mergeGeometries(rails), metal: mergeGeometries(brackets) };
  for (const part of [...rails, ...brackets]) part.dispose();
  return result;
}

// Recessed skirting, the door return and step nosings share one draw.
// All faces follow the original Rhino landing and the 42 equal treads.
function reveals() {
  const pieces: BufferGeometry[] = [];
  function strip(x: number, y: number, z: number, w: number, h: number, d: number, paint: string) {
    const piece = new BoxGeometry(w, h, d).translate(x, y, z);
    const color = new Color(paint);
    const paintData = new Float32Array(piece.attributes.position.count * 3);
    for (let i = 0; i < paintData.length; i += 3) color.toArray(paintData, i);
    piece.setAttribute("color", new BufferAttribute(paintData, 3));
    pieces.push(piece);
  }
  const floor = 35.976776;
  for (const side of [-1, 1]) {
    const x = -0.55 + side * 2.987;
    strip(x, floor + 0.038, -37.02, 0.027, 0.076, 30.455, "#a6aaad");
    strip(x, floor + 0.084, -37.02, 0.021, 0.016, 30.455, "#6b7379");
    strip(x, floor + 4.963, -37.02, 0.033, 0.054, 30.455, "#989da3");
    strip(-0.55 + side * 1.982, floor + 0.04, -21.8, 1.965, 0.08, 0.029, "#a6aaad");
    strip(-0.55 + side * 1.015, floor + 1.5, -21.806, 0.032, 3.0, 0.044, "#9aa0a4");
  }
  strip(-0.55, floor + 0.04, -52.235, 5.956, 0.08, 0.032, "#a6aaad");
  strip(-0.55, floor + 3.015, -21.806, 2.06, 0.032, 0.044, "#9aa0a4");
  for (let step = 0; step < 42; step++) {
    strip(-0.55, floor - step / 6 + 0.001, -21.534 + step * 0.25 - 0.037, 1.945, 0.004, 0.027, "#848b91");
  }
  const geometry = mergeGeometries(pieces);
  pieces.forEach((part) => part.dispose());
  return geometry;
}

function signature(family: string, name: string) {
  const plate = document.createElement("canvas");
  plate.width = 1536;
  plate.height = 240;
  const ink = plate.getContext("2d")!;
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  ink.font = "485 180px " + family;
  ink.fillStyle = "#50555b";
  ink.fillText(name, 768, 132);
  return plate;
}

export function Arrival() {
  const name = galleryLettering[usePageLanguage()].signature;
  const family = useCanvasFamily("display", name);
  const print = useMemo(() => signature(family, name), [family, name]);
  const trim = useMemo(() => reveals(), []);
  const { tubes, metal } = useMemo(() => handrail(), []);
  useEffect(
    () => () => {
      trim.dispose();
      tubes.dispose();
      metal.dispose();
    },
    [tubes, metal, trim],
  );
  return (
    <group name="Entrance stair" raycast={() => null}>
      <mesh geometry={trim} layers-mask={ENTRY_MASK} raycast={() => null} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.74} />
      </mesh>
      <mesh geometry={tubes} layers-mask={ENTRY_MASK} raycast={() => null} castShadow receiveShadow>
        <meshStandardMaterial color="#85898d" metalness={0.24} roughness={0.54} />
      </mesh>
      <mesh geometry={metal} layers-mask={ENTRY_MASK} raycast={() => null}>
        <meshStandardMaterial color="#64696e" metalness={0.25} roughness={0.66} />
      </mesh>
      <mesh
        layers-mask={ENTRY_MASK}
        rotation={[0, Math.PI, 0]}
        position={[-0.55, 39.55, -21.802]}
        raycast={() => null}
      >
        <planeGeometry args={[4.54, 0.71]} />
        <meshBasicMaterial transparent depthWrite={false} toneMapped={false}>
          <canvasTexture attach="map" args={[print]} colorSpace={SRGBColorSpace} anisotropy={4} />
        </meshBasicMaterial>
      </mesh>
    </group>
  );
}
