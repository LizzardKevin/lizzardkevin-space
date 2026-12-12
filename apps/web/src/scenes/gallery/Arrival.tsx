import { useEffect, useMemo } from "react";
import {
  BoxGeometry,
  CylinderGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ENTRY_MASK } from "./galleryViewLayers";
import { ashFinish } from "./galleryFinishes";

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
  const result = { wood: mergeGeometries(rails), metal: mergeGeometries(brackets) };
  for (const part of [...rails, ...brackets]) part.dispose();
  return result;
}

function signature() {
  const plate = document.createElement("canvas");
  plate.width = 1536;
  plate.height = 240;
  const ink = plate.getContext("2d")!;
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  ink.font = '500 180px "Bodoni MT", Didot, Georgia, serif';
  ink.fillStyle = "#332e28";
  ink.fillText("Tianyi Wang", 768, 115);
  return plate;
}

export function Arrival() {
  const print = useMemo(() => signature(), []);
  const { wood, metal } = useMemo(() => handrail(), []);
  const oak = useMemo(() => ashFinish("#99673e"), []);
  useEffect(
    () => () => {
      wood.dispose();
      metal.dispose();
      oak.dispose();
    },
    [wood, metal, oak],
  );
  return (
    <group name="Entrance stair" raycast={() => null}>
      <mesh geometry={wood} material={oak} layers-mask={ENTRY_MASK} raycast={() => null} />
      <mesh geometry={metal} layers-mask={ENTRY_MASK} raycast={() => null}>
        <meshStandardMaterial color="#433f38" metalness={0.25} roughness={0.66} />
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
