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
import { ARCHIVE_MODELS, type ArchiveModel } from "./archiveInstallation";
import { useAtriumApproach } from "./useAtriumApproach";
import { useSightlines } from "./useSightlines";
import { caseSurface } from "./caseSurface";
import { galleryFinish, PLINTH_GRAY } from "./galleryFinishes";
import { refreshStaticShadowMap } from "./galleryShadow";

const shadowsUrl = publicAssetUrl("/models/case-shadows.webp");
const modelsUrl = publicAssetUrl("/models/atrium-studies.glb");

// The opaque structure shares one draw. The windows reflect the room in two separate passes.
function studyFinish(reflections: Texture) {
  const model = new MeshStandardNodeMaterial({ vertexColors: true, side: DoubleSide, roughness: .75, flatShading: true });
  const paint = attribute<"vec4">("color", "vec4");
  const blueRatio = paint.b.div(paint.r.max(.01));
  const metal = smoothstep(1.11, 1.19, blueRatio);
  const { satin, grazing } = roomReflection(reflections);
  const specular = satin.mul(metal).mul(.14);
  model.emissiveNode = vec3(.8, .935, 1).mul(specular).mul(grazing.add(.34));
  model.roughnessNode = metal.mul(-.35).add(.79);
  return model;
}

function Study({ spec }: { spec: ArchiveModel }) {
  const [target, setTarget] = useState<Group | null>(null);
  const { scene } = useGLTF(modelsUrl, false);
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
  const approached = useAtriumApproach("models", () => {
    useGLTF.preload(modelsUrl, false);
    useLoader.preload(TextureLoader, shadowsUrl);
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
      {approached && (
        <Suspense fallback={null}>
          {ARCHIVE_MODELS.map((spec) => (
            <Study key={spec.id} spec={spec} />
          ))}
        </Suspense>
      )}
    </>
  );
}
