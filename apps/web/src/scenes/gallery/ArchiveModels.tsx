import { useGLTF } from "@react-three/drei";
import { useFrame, useLoader } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { DoubleSide, TextureLoader, type Group, type Mesh, type Texture } from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, smoothstep, vec3 } from "three/tsl";
import { studyGlass, studySurfaces } from "./archiveStudy";
import { roomReflection } from "./galleryReflections";
import { useGalleryReflections } from "./useGalleryReflections";
import { publicAssetUrl } from "../../platform/publicAssets";
import { accelerateExhibitRaycasts } from "../exhibits/accelerateExhibitRaycasts";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { ARCHIVE_MODELS, canSeeAtrium, type ArchiveModel } from "./archiveInstallation";
import { useSightlines } from "./useSightlines";
import { caseSurface } from "./caseSurface";
import { galleryFinish, PLINTH_GRAY } from "./galleryFinishes";
import { refreshStaticShadowMap } from "./galleryShadow";

const shadowsUrl = publicAssetUrl("/models/case-shadows.webp");
const modelsUrl = publicAssetUrl("/models/atrium-studies.glb");

// Only opaque surfaces retain the baked colour. Blue water and grey aluminium
// still share one draw, with separate reflective panes in front of the interiors.
function studyFinish(reflections: Texture) {
  const model = new MeshStandardNodeMaterial({ vertexColors: true, side: DoubleSide, roughness: .75, flatShading: true });
  const paint = attribute<"vec4">("color", "vec4");
  const blueRatio = paint.b.div(paint.r.max(.01));
  const water = smoothstep(1.39, 1.55, blueRatio);
  const metal = smoothstep(1.11, 1.19, blueRatio).mul(water.oneMinus());
  const { sharp, satin, grazing, light } = roomReflection(reflections);
  const specular = sharp.mul(.38).add(light.mul(.18)).mul(water).add(satin.mul(metal).mul(.14));
  model.emissiveNode = vec3(.8, .935, 1).mul(specular).mul(grazing.add(.34));
  model.roughnessNode = water.mul(-.56).add(.79).sub(metal.mul(.35));
  return model;
}

function Study({ spec }: { spec: ArchiveModel }) {
  const [target, setTarget] = useState<Group | null>(null);
  const { scene } = useGLTF(modelsUrl);
  const source = scene.getObjectByName(spec.id) as Mesh;
  const shadows = useLoader(TextureLoader, shadowsUrl);
  const reflections = useGalleryReflections();
  const model = useMemo(() => studyFinish(reflections), [reflections]);
  const surfaces = studySurfaces(source);
  const blue = useMemo(() => studyGlass(reflections, true), [reflections]);
  const clear = useMemo(() => studyGlass(reflections, false), [reflections]);
  useEffect(() => () => {
    model.dispose();
    blue.dispose();
    clear.dispose();
  }, [model, blue, clear]);
  const base = useMemo(() => caseSurface(spec), [spec]);
  const finish = useMemo(() => galleryFinish(PLINTH_GRAY, "plinth", undefined, shadows, reflections), [shadows, reflections]);
  useEffect(() => () => base.dispose(), [base]);
  useEffect(() => () => finish.dispose(), [finish]);
  const height = spec.size[1];
  useRegisterExhibitInteractionTarget(target);
  useSightlines(target);
  useEffect(() => (target ? accelerateExhibitRaycasts(target) : undefined), [target]);
  const shadowReady = useRef(false);
  useFrame(({ scene }) => {
    if (shadowReady.current) return;
    shadowReady.current = true;
    refreshStaticShadowMap(scene);
  }, -1);
  return (
    <group
      ref={setTarget}
      name={spec.id}
      position={spec.base}
      userData={{
        exhibitId: spec.id,
        archiveScreen: true,
        exhibitMaxDistance: 8,
        disableExhibitHoverHighlight: true,
      }}
    >
      <mesh position={[0, height * 0.5, 0]} geometry={base} material={finish} castShadow receiveShadow />
      <group position={[0, height, 0]} rotation={[0, spec.yaw, 0]}>
        <mesh geometry={surfaces[0]} material={model} castShadow receiveShadow />
        <mesh geometry={surfaces[1]} material={blue} />
        <mesh geometry={surfaces[2]} material={clear} />
      </group>
    </group>
  );
}

export function ArchiveModels() {
  const [visible, setVisible] = useState(false);
  const requested = useRef(false);
  useFrame(({ camera }) => {
    const { x, y, z } = camera.position;
    if (!requested.current && y > 20 && y < 33 && z < 8) {
      requested.current = true;
      useGLTF.preload(modelsUrl);
      useLoader.preload(TextureLoader, shadowsUrl);
    }
    const near = canSeeAtrium(x, y, z);
    if (near !== visible) setVisible(near);
  });
  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        {ARCHIVE_MODELS.map(({ id, base: [x, y, z], size: [w, h, d] }) => (
          <CuboidCollider
            key={id}
            name={id}
            args={[w * 0.5, h * 0.5, d * 0.5]}
            position={[x, y + h * 0.5, z]}
          />
        ))}
      </RigidBody>
      {visible && (
        <Suspense fallback={null}>
          {ARCHIVE_MODELS.map((spec) => (
            <Study key={spec.id} spec={spec} />
          ))}
        </Suspense>
      )}
    </>
  );
}
