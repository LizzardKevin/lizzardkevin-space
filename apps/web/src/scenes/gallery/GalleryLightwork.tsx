import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, DoubleSide, type Mesh } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { attribute, float, positionLocal, sin, uniform, varying, vec3 } from "three/tsl";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import { landingLighting } from "./landingLighting";
import { ENTRY_MASK, ALL_HALLS_MASK } from "./galleryViewLayers";
import { ArchiveModels } from "./ArchiveModels";
import { atriumMobile, entryInstallation, hallLighting } from "./kineticLight";

function createLightMaterial() {
  const clock = uniform(0);
  const p = positionLocal;
  const motion = attribute<"float">("drift", "float");
  const phase = p.z.mul(0.91).add(p.x.mul(0.7)).add(p.y.mul(0.54)).sub(clock.mul(0.82));
  const wave = sin(phase)
    .mul(0.63)
    .add(sin(phase.mul(1.7).add(clock)).mul(0.37));
  const material = new MeshBasicNodeMaterial({
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
  });
  material.positionNode = p.add(vec3(0, wave.mul(motion), 0));
  const crest = sin(p.z.mul(0.82).sub(clock.mul(1.65)).add(p.x.mul(0.28)))
    .mul(0.5)
    .add(0.5)
    .pow(12);
  material.colorNode = varying(attribute<"vec3">("radiance", "vec3").mul(float(0.87).add(crest.mul(0.62))));
  material.forceSinglePass = true;
  return {
    material,
    advance(dt: number) {
      clock.value += dt;
      return clock.value;
    },
  };
}

export function GalleryLightwork({ simplified }: { simplified: boolean }) {
  const { material, advance } = useMemo(() => createLightMaterial(), []);
  const entry = useMemo(() => entryInstallation(), []);
  const mobile = useMemo(() => atriumMobile(), []);
  const landings = useMemo(() => landingLighting(), []);
  const hall = useMemo(() => hallLighting(), []);
  const sculpture = useRef<Mesh>(null);
  const reduced = useRef(readSpaceReducedMotionPreference());
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      reduced.current = media.matches;
    };
    media.addEventListener("change", update);
    return () => {
      media.removeEventListener("change", update);
      material.dispose();
      entry.dispose();
      mobile.dispose();
      landings.dispose();
      hall.dispose();
    };
  }, [material, entry, mobile, landings, hall]);
  useFrame((_, dt) => {
    if (reduced.current || document.hidden) return;
    const elapsed = advance(Math.min(0.08, dt));
    if (sculpture.current) sculpture.current.rotation.y = elapsed * 0.063;
  });
  return (
    <group name="Gallery light installation" dispose={null}>
      <mesh layers-mask={ENTRY_MASK} geometry={entry} material={material} raycast={() => null} />
      <ArchiveModels light={material} simplified={simplified} />
      <mesh layers-mask={ALL_HALLS_MASK} geometry={landings} material={material} raycast={() => null} />
      <mesh geometry={hall} material={material} raycast={() => null} />
      <mesh
        ref={sculpture}
        geometry={mobile}
        material={material}
        position={[-19.76, 34.25, -5.64]}
        raycast={() => null}
      />
    </group>
  );
}
