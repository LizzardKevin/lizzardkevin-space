import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useState } from "react";
import { printSurround } from "./printSurround";
import { SRGBColorSpace, TextureLoader, type Group, type Texture } from "three";
import { workCover } from "../../content/workCover";
import { publicAssetUrl } from "../../platform/publicAssets";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { ENTRY_MASK, LOWER_MASK } from "./galleryViewLayers";
import { mountedPrints, type PrintPlacement } from "./galleryPrintLayout";

function collection(lower: boolean) {
  const prints: readonly PrintPlacement[] = mountedPrints.filter((work) => work.position[1] < 20 === lower);
  const urls = prints.map(({ id, file }) =>
    file ? publicAssetUrl("/exhibits/" + id + "/img/" + file) : workCover(id),
  );
  return { prints, urls };
}
const upperWorks = collection(false);
const lowerWorks = collection(true);
useLoader.preload(TextureLoader, upperWorks.urls);

const moulding = { depth: 0.099, bevelEnabled: false };

function Print({ work, photo }: { work: PrintPlacement; photo: Texture }) {
  const [target, setTarget] = useState<Group | null>(null);
  const { id, position, rotation, width, height } = work;
  const mask = position[1] < 20 ? LOWER_MASK : ENTRY_MASK;
  useRegisterExhibitInteractionTarget(target);
  const surface = useMemo(() => {
    const texture = photo.clone();
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
  }, [photo]);
  useEffect(() => () => surface.dispose(), [surface]);
  const { naturalWidth: w, naturalHeight: h } = photo.image as HTMLImageElement;
  const border = width * 0.046;
  const fit = Math.min((width - 2 * border) / w, (height - 2 * border) / h);
  const frame = useMemo(() => printSurround(width, height, width - 0.056, height - 0.056), [width, height]);
  const mat = useMemo(
    () => printSurround(width - 0.056, height - 0.056, w * fit, h * fit),
    [width, height, w, h, fit],
  );
  return (
    <group
      ref={setTarget}
      name={"Framed print " + id}
      position={position}
      rotation={[0, rotation, 0]}
      userData={{
        exhibitId: id,
        archiveScreen: true,
        exhibitMaxDistance: 7,
        disableExhibitHoverHighlight: true,
      }}
    >
      <mesh layers-mask={mask}>
        <extrudeGeometry args={[frame, moulding]} />
        <meshStandardMaterial color="#3d372c" roughness={0.74} />
      </mesh>
      <mesh position={[0, 0, 0.091]} layers-mask={mask}>
        <shapeGeometry args={[mat]} />
        <meshBasicMaterial color="#eeeae1" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.091]} layers-mask={mask}>
        <planeGeometry args={[w * fit, h * fit]} />
        <meshBasicMaterial map={surface} color="#f6f5f1" toneMapped={false} />
      </mesh>
    </group>
  );
}

function Collection({ lower }: { lower: boolean }) {
  const { prints, urls } = lower ? lowerWorks : upperWorks;
  const textures = useLoader(TextureLoader, urls);
  return (
    <>
      {prints.map((work, i) => (
        <Print key={work.id} work={work} photo={textures[i]} />
      ))}
    </>
  );
}

export function GalleryPrints() {
  const [floor, setFloor] = useState<"upper" | "lower" | null>("upper");
  useFrame(({ camera }) => {
    const next =
      camera.position.y < 21 ? "lower" : camera.position.z < -9 && camera.position.y > 28 ? "upper" : null;
    if (next !== floor) setFloor(next);
  });
  return floor ? (
    <Suspense fallback={null}>
      <Collection lower={floor === "lower"} />
    </Suspense>
  ) : null;
}
