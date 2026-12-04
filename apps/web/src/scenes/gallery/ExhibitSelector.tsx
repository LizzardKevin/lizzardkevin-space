import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { nextSelectorShadowRefresh, refreshStaticShadowMap } from "./galleryShadow";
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
  const shadowRefreshAt = useRef(0);
  const [target, setTarget] = useState<THREE.Mesh | null>(null);
  const snapshot = useSyncExternalStore(exhibitSelector.subscribe, exhibitSelector.getSnapshot, exhibitSelector.getSnapshot);
  const scene = useThree(state => state.scene);
  useRegisterExhibitInteractionTarget(target, !snapshot.busy);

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

  useFrame(({ clock }, delta) => {
    const assembly = assemblyRef.current;
    if (!assembly || document.hidden) return;
    const wasBusy = exhibitSelector.getSnapshot().busy;
    exhibitSelector.advance(delta);
    applyFrame(assembly, exhibitSelector.getFrame());
    if (!wasBusy) return;
    const next = nextSelectorShadowRefresh(clock.elapsedTime, shadowRefreshAt.current, !exhibitSelector.getSnapshot().busy);
    if (next !== null) {
      shadowRefreshAt.current = next;
      refreshStaticShadowMap(scene);
    }
  }, -1); // Publish the pose before exhibit followers and the final render pass.

  const [x, floorY, z] = SELECTOR_OPENING_CENTER;
  const half = SELECTOR_OPENING_HALF_WIDTH;
  return (
    <>
      <RigidBody key={snapshot.busy ? "opening-barrier" : "selector-platform"} type="fixed" colliders={false}>
        {snapshot.busy ? (
          <CuboidCollider name="COL_SELECTOR_OPENING_BARRIER" args={[half, 1.5, half]} position={[x, floorY + 1.5, z]} />
        ) : (
          <CuboidCollider name="COL_SELECTOR_ACTIVE_PLATFORM" args={[half, .125, half]} position={[x, floorY + .125, z]} />
        )}
      </RigidBody>
      <mesh ref={setTarget} name="SELECTOR_INTERACTION_PLANE" position={[x, floorY + .26, z]}
        rotation={[-Math.PI / 2, 0, 0]} userData={{ interactionKind: "selector", exhibitMaxDistance: 6 }}>
        <planeGeometry args={[half * 2, half * 2]} />
        <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
      </mesh>
    </>
  );
}
