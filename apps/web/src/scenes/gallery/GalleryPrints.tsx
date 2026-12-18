import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { Mesh } from "three";
import { GalleryImageLoader } from "./galleryImageLoader";
import { publicAssetUrl } from "../../platform/publicAssets";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import {
  PRINT_FINISH,
  archivePrints,
  archiveColumns,
  atriumColumns,
  atriumPrints,
  keyDrawing,
  printViewingDistance,
  type PrintPlacement,
} from "./galleryPrintLayout";
import { canSeeAtrium } from "./archiveInstallation";
import { archivePlatesUrl } from "./studyAssets";
import { printSheets } from "./printSheets";
import { printSurround } from "./printSurround";

const atriumUrl = publicAssetUrl("/models/atrium-prints.webp");
const drawingUrl = publicAssetUrl(keyDrawing.file);
const moulding = { depth: PRINT_FINISH.depth, bevelEnabled: false };

function PrintTarget({ work }: { work: PrintPlacement }) {
  // A ray can hit the printed face or its moulding. Keep one precise hit box
  // per work without submitting an extra draw for each of them.
  const [target, setTarget] = useState<Mesh | null>(null);
  useRegisterExhibitInteractionTarget(target);
  const [x, y, z] = work.position;
  const d = PRINT_FINISH.depth;
  return (
    <mesh
      ref={setTarget}
      visible={false}
      name={"Framed print " + work.id}
      position={[x + (Math.sin(work.rotation) * d) / 2, y, z + (Math.cos(work.rotation) * d) / 2]}
      rotation={[0, work.rotation, 0]}
      userData={{
        exhibitId: work.id,
        frameSize: [work.width, work.height, d / 2],
        archiveScreen: true,
        exhibitMaxDistance: printViewingDistance(work.width),
        disableExhibitHoverHighlight: true,
      }}
    >
      <boxGeometry args={[work.width, work.height, d]} />
    </mesh>
  );
}

function PrintSet({
  works,
  columns,
  url,
}: {
  works: readonly PrintPlacement[];
  columns: number;
  url: string;
}) {
  const texture = useLoader(GalleryImageLoader, url);
  const { frames, pictures } = useMemo(() => printSheets(works, columns), [works, columns]);
  useEffect(
    () => () => {
      frames.dispose();
      pictures.dispose();
    },
    [frames, pictures],
  );
  return (
    <>
      <mesh geometry={frames} name="Picture frames" receiveShadow>
        <meshStandardMaterial color={PRINT_FINISH.edge} roughness={0.63} metalness={0.07} />
      </mesh>
      <mesh geometry={pictures} name="Matte prints">
        <meshBasicMaterial map={texture} color="#f4f5f4" toneMapped={false} />
      </mesh>
      {works.map((work) => (
        <PrintTarget key={work.id + work.file} work={work} />
      ))}
    </>
  );
}

function KeyDrawing() {
  const texture = useLoader(GalleryImageLoader, drawingUrl);
  const { position, rotation, width, height } = keyDrawing;
  const w = width - 2 * PRINT_FINISH.rim,
    h = height - 2 * PRINT_FINISH.rim;
  const frame = useMemo(() => printSurround(width, height, w, h), [width, height, w, h]);
  const mat = useMemo(() => printSurround(w, h, w * 0.925, h * 0.925), [w, h]);
  return (
    <group position={position} rotation={[0, rotation, 0]} name="Sanyuanli Key Drawing">
      <mesh receiveShadow>
        <extrudeGeometry args={[frame, moulding]} />
        <meshStandardMaterial color={PRINT_FINISH.edge} roughness={0.63} metalness={0.07} />
      </mesh>
      <mesh position={[0, 0, PRINT_FINISH.depth - 0.005]}>
        <shapeGeometry args={[mat]} />
        <meshBasicMaterial color={PRINT_FINISH.mat} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, PRINT_FINISH.depth - 0.005]}>
        <planeGeometry args={[w * 0.925, h * 0.925]} />
        <meshBasicMaterial map={texture} color="#f4f5f4" toneMapped={false} />
      </mesh>
    </group>
  );
}

export function ArchivePrints() {
  return <PrintSet works={archivePrints} columns={archiveColumns} url={archivePlatesUrl} />;
}

export function GalleryPrints() {
  const [visible, setVisible] = useState(false);
  const requested = useRef(false);
  useFrame(({ camera }) => {
    const { x, y, z } = camera.position;
    if (!requested.current && y < 33 && y > 20 && z < 8) {
      requested.current = true;
      useLoader.preload(GalleryImageLoader, atriumUrl);
      useLoader.preload(GalleryImageLoader, drawingUrl);
    }
    const near = canSeeAtrium(x, y, z);
    if (near !== visible) setVisible(near);
  });
  return visible ? (
    <>
      <Suspense fallback={null}>
        <PrintSet works={atriumPrints} columns={atriumColumns} url={atriumUrl} />
      </Suspense>
      <Suspense fallback={null}>
        <KeyDrawing />
      </Suspense>
    </>
  ) : null;
}
