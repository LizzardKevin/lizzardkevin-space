import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { refreshStaticShadowMap } from "./galleryShadow";
import {
  exhibitSelector, SELECTOR_OPENING_CENTER, SELECTOR_OPENING_HALF_WIDTH,
  SELECTOR_PIVOT, SELECTOR_SLOT_NAMES, type SelectorFrame,
} from "./exhibitSelectorMotion";

type Assembly = { wheel: THREE.Group; arms: THREE.Group[] };

const radial = [
  new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1),
];

function applyFrame(assembly: Assembly, frame: SelectorFrame) {
  assembly.wheel.rotation.x = frame.angle;
  assembly.arms.forEach((arm, index) => {
    const initialExtension = index === 0 ? 2 : 0;
    arm.position.copy(radial[index]).multiplyScalar(frame.extensions[index] - initialExtension);
  });
}

/** The moving parts are authored as independent Rhino meshes in space_main. */
export function ExhibitSelector({ root }: { root: THREE.Object3D }) {
  const assemblyRef = useRef<Assembly | null>(null);
  const shadowAge = useRef(0);
  const [target, setTarget] = useState<THREE.Mesh | null>(null);
  const busy = useSyncExternalStore(exhibitSelector.subscribe, () => exhibitSelector.getSnapshot().busy);
  const scene = useThree(state => state.scene);
  useRegisterExhibitInteractionTarget(target);

  useLayoutEffect(() => {
    const rotor = root.getObjectByName("ARCH_SELECTOR_ROTOR_001");
    const parts = SELECTOR_SLOT_NAMES.map(slot => root.getObjectByName(`ARCH_SELECTOR_PLATFORM_${slot}_001`));
    if (!rotor || parts.some(part => !part)) {
      if (import.meta.env.DEV) console.error("[ExhibitSelector] Missing selector geometry in space_main.glb");
      return undefined;
    }
    const objects = [rotor, ...parts] as THREE.Object3D[];
    const previous = objects.map(object => ({
      object, parent: object.parent!, position: object.position.clone(),
      quaternion: object.quaternion.clone(), scale: object.scale.clone(),
    }));
    const wheel = new THREE.Group();
    wheel.name = "SELECTOR_ROTATING_ASSEMBLY";
    wheel.position.set(...SELECTOR_PIVOT);
    root.add(wheel);
    root.updateMatrixWorld(true);
    wheel.attach(rotor);
    const arms = parts.map(part => {
      const arm = new THREE.Group();
      wheel.add(arm);
      arm.attach(part!);
      return arm;
    });
    const assembly = { wheel, arms };
    assemblyRef.current = assembly;
    applyFrame(assembly, exhibitSelector.getFrame());
    return () => {
      assemblyRef.current = null;
      for (const item of previous) {
        item.parent.add(item.object);
        item.object.position.copy(item.position);
        item.object.quaternion.copy(item.quaternion);
        item.object.scale.copy(item.scale);
        item.object.updateMatrix();
      }
      root.remove(wheel);
    };
  }, [root]);

  useFrame((_, delta) => {
    const assembly = assemblyRef.current;
    if (!assembly || document.hidden) return;
    const pose = exhibitSelector.advance(delta);
    if (!pose) return;
    applyFrame(assembly, pose);
    // The followers consume this pose at priority 0. Three draws the dirty map
    // inside the same scene render, after all world transforms are current.
    // The 4096² map includes the entire gallery. Keep the mechanism at
    // display rate, and sample its slow shadow independently on fast screens.
    shadowAge.current += delta;
    const settled = !exhibitSelector.getSnapshot().busy;
    if (settled || shadowAge.current >= 1 / 60) {
      shadowAge.current = settled ? 0 : shadowAge.current % (1 / 60);
      refreshStaticShadowMap(scene);
    }
  }, -1);

  const [x, floorY, z] = SELECTOR_OPENING_CENTER;
  const half = SELECTOR_OPENING_HALF_WIDTH;
  // Keep the reticle on the display when the model descends into the well.
  // This target only reports the turn in progress. It never opens a work.
  const targetHeight = busy ? 1.05 : .26;
  return (
    <>
      <RigidBody key={busy ? "opening-barrier" : "selector-platform"} type="fixed" colliders={false}>
        {busy ? (
          <CuboidCollider name="COL_SELECTOR_OPENING_BARRIER" args={[half, 1.5, half]} position={[x, floorY + 1.5, z]} />
        ) : (
          <CuboidCollider name="COL_SELECTOR_ACTIVE_PLATFORM" args={[half, .125, half]} position={[x, floorY + .125, z]} />
        )}
      </RigidBody>
      <mesh ref={setTarget} name="SELECTOR_INTERACTION" position={[x, floorY + targetHeight / 2, z]}
        scale={[half * 2, targetHeight, half * 2]} userData={{ interactionKind: "selector", exhibitMaxDistance: 6 }}>
        <boxGeometry />
        <meshBasicMaterial visible={false} />
      </mesh>
    </>
  );
}
