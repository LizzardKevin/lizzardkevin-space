import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { PlaneGeometry, SRGBColorSpace, TextureLoader, type Group, type Texture } from "three";
import { publicAssetUrl } from "../../platform/publicAssets";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import {
  PRINT_FINISH,
  atriumColumns,
  atriumPrints,
  keyDrawing,
  type PrintPlacement,
} from "./galleryPrintLayout";
import { printSurround } from "./printSurround";

const urls = [publicAssetUrl("/models/atrium-prints.webp"), publicAssetUrl(keyDrawing.file)];
const moulding = { depth: PRINT_FINISH.depth, bevelEnabled: false };

function mounting(work: PrintPlacement | typeof keyDrawing, tile?: number) {
  const { width, height } = work;
  const w = width - 2 * PRINT_FINISH.rim,
    h = height - 2 * PRINT_FINISH.rim;
  const frame = printSurround(width, height, w, h);
  const scale = tile == null ? 0.925 : 1;
  const mat = tile == null ? printSurround(w, h, w * scale, h * scale) : null;
  const picture = new PlaneGeometry(w * scale, h * scale);
  if (tile != null) {
    const uv = picture.attributes.uv;
    const rows = Math.ceil(atriumPrints.length / atriumColumns);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(
        i,
        ((tile % atriumColumns) + uv.getX(i)) / atriumColumns,
        1 - (Math.floor(tile / atriumColumns) + 1 - uv.getY(i)) / rows,
      );
    }
  }
  return { frame, mat, picture };
}

function Print({
  work,
  photo,
  tile,
}: {
  work: PrintPlacement | typeof keyDrawing;
  photo: Texture;
  tile?: number;
}) {
  const [target, setTarget] = useState<Group | null>(null);
  const id = "id" in work ? work.id : null;
  useRegisterExhibitInteractionTarget(target, id !== null);
  const { frame, mat, picture } = useMemo(() => mounting(work, tile), [work, tile]);
  useEffect(() => () => picture.dispose(), [picture]);
  return (
    <group
      ref={setTarget}
      name={id ? "Framed print " + id : "Sanyuanli Key Drawing"}
      position={work.position}
      rotation={[0, work.rotation, 0]}
      userData={
        id
          ? { exhibitId: id, archiveScreen: true, exhibitMaxDistance: 7, disableExhibitHoverHighlight: true }
          : {}
      }
    >
      <mesh receiveShadow>
        <extrudeGeometry args={[frame, moulding]} />
        <meshStandardMaterial color={PRINT_FINISH.edge} roughness={0.63} metalness={0.07} />
      </mesh>
      {mat && (
        <mesh position={[0, 0, PRINT_FINISH.depth - 0.005]}>
          <shapeGeometry args={[mat]} />
          <meshBasicMaterial color={PRINT_FINISH.mat} toneMapped={false} />
        </mesh>
      )}
      <mesh geometry={picture} position={[0, 0, PRINT_FINISH.depth - 0.005]}>
        <meshBasicMaterial map={photo} color="#f4f5f4" toneMapped={false} />
      </mesh>
    </group>
  );
}

function Collection() {
  const originals = useLoader(TextureLoader, urls);
  const textures = useMemo(
    () =>
      originals.map((photo) => {
        const copy = photo.clone();
        copy.colorSpace = SRGBColorSpace;
        copy.anisotropy = 8;
        copy.needsUpdate = true;
        return copy;
      }),
    [originals],
  );
  useEffect(() => () => textures.forEach((texture) => texture.dispose()), [textures]);
  return (
    <>
      {atriumPrints.map((work, i) => (
        <Print key={work.file} work={work} photo={textures[0]} tile={i} />
      ))}
      <Print work={keyDrawing} photo={textures[1]} />
    </>
  );
}

export function GalleryPrints() {
  const [visible, setVisible] = useState(false);
  const requested = useRef(false);
  useFrame(({ camera }) => {
    const { x, y, z } = camera.position;
    if (!requested.current && y < 33 && y > 20 && z < 8) {
      requested.current = true;
      useLoader.preload(TextureLoader, urls);
    }
    const near = x < -3.75 && y > 20.5 && z < 8;
    if (near !== visible) setVisible(near);
  });
  return visible ? (
    <Suspense fallback={null}>
      <Collection />
    </Suspense>
  ) : null;
}
