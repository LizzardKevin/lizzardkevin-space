import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { PlaneGeometry, SRGBColorSpace, TextureLoader, type Group, type Texture } from "three";
import { workCover } from "../../content/workCover";
import { publicAssetUrl } from "../../platform/publicAssets";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { ENTRY_MASK, LOWER_MASK } from "./galleryViewLayers";
import {
  atriumColumns,
  atriumPrints,
  entrancePrints,
  lowerPrints,
  type PrintPlacement,
} from "./galleryPrintLayout";
import { printSurround } from "./printSurround";

function originals(prints: readonly PrintPlacement[]) {
  return prints.map(({ id, file }) =>
    file ? publicAssetUrl("/exhibits/" + id + "/" + file) : workCover(id),
  );
}

const collections = {
  entrance: { prints: entrancePrints, urls: originals(entrancePrints), mask: ENTRY_MASK },
  atrium: { prints: atriumPrints, urls: [publicAssetUrl("/models/atrium-prints.webp")], mask: 1 },
  lower: { prints: lowerPrints, urls: originals(lowerPrints), mask: LOWER_MASK },
};
type Room = keyof typeof collections;
useLoader.preload(TextureLoader, collections.entrance.urls);
const moulding = { depth: 0.099, bevelEnabled: false };

function mountBoard(work: PrintPlacement, photo: Texture, tile: number | null) {
  const { width, height } = work;
  const innerWidth = width - 0.056,
    innerHeight = height - 0.056;
  const frame = printSurround(width, height, innerWidth, innerHeight);
  if (tile !== null) {
    // Each plate stays independently selectable with one shared GPU texture.
    const picture = new PlaneGeometry(innerWidth, innerHeight);
    const uv = picture.attributes.uv;
    const rows = Math.ceil(atriumPrints.length / atriumColumns);
    for (let i = 0; i < uv.count; i++) {
      const u = ((tile % atriumColumns) + uv.getX(i)) / atriumColumns;
      const v = 1 - (Math.floor(tile / atriumColumns) + 1 - uv.getY(i)) / rows;
      uv.setXY(i, u, v);
    }
    return { frame, mat: null, picture };
  }
  const { naturalWidth: w, naturalHeight: h } = photo.image as HTMLImageElement;
  const border = width * 0.046;
  const fit = Math.min((width - 2 * border) / w, (height - 2 * border) / h);
  return {
    frame,
    mat: printSurround(innerWidth, innerHeight, w * fit, h * fit),
    picture: new PlaneGeometry(w * fit, h * fit),
  };
}

function Print({
  work,
  photo,
  mask,
  tile,
}: {
  work: PrintPlacement;
  photo: Texture;
  mask: number;
  tile: number | null;
}) {
  const [target, setTarget] = useState<Group | null>(null);
  const { id, position, rotation } = work;
  useRegisterExhibitInteractionTarget(target);
  const { frame, mat, picture } = useMemo(() => mountBoard(work, photo, tile), [work, photo, tile]);
  useEffect(() => () => picture.dispose(), [picture]);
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
      {mat && (
        <mesh position={[0, 0, 0.091]} layers-mask={mask}>
          <shapeGeometry args={[mat]} />
          <meshBasicMaterial color="#eeeae1" toneMapped={false} />
        </mesh>
      )}
      <mesh geometry={picture} position={[0, 0, 0.091]} layers-mask={mask}>
        <meshBasicMaterial map={photo} color="#f6f5f1" toneMapped={false} />
      </mesh>
    </group>
  );
}

function Collection({ room }: { room: Room }) {
  const { prints, urls, mask } = collections[room];
  const originals = useLoader(TextureLoader, urls);
  const textures = useMemo(
    () =>
      originals.map((photo) => {
        const texture = photo.clone();
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 8;
        texture.needsUpdate = true;
        return texture;
      }),
    [originals],
  );
  useEffect(() => () => textures.forEach((texture) => texture.dispose()), [textures]);
  return (
    <>
      {prints.map((work, i) => (
        <Print
          key={work.id + i}
          work={work}
          mask={mask}
          photo={textures[room === "atrium" ? 0 : i]}
          tile={room === "atrium" ? i : null}
        />
      ))}
    </>
  );
}

export function GalleryPrints() {
  const [floor, setFloor] = useState<Room | null>("entrance");
  const approached = useRef(false);
  useFrame(
    ({
      camera: {
        position: { x, y, z },
      },
    }) => {
      if (!approached.current && z > -23 && y > 20 && x > -8) {
        approached.current = true;
        useLoader.preload(TextureLoader, collections.atrium.urls);
      }
      const next = y < 21 ? "lower" : z < -13 && y > 32 ? "entrance" : x < -4 && z < 6.5 ? "atrium" : null;
      if (next !== floor) setFloor(next);
    },
  );
  return floor ? (
    <Suspense fallback={null}>
      <Collection key={floor} room={floor} />
    </Suspense>
  ) : null;
}
