import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { PROJECTOR_COLLAPSE_MS, PROJECTOR_TRANSITION_MS, projectorFrameAt } from "../projector/projectorTransition";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import {
  STORYBOOK_EXHIBIT_ID, STORYBOOK_INITIAL_PAGE, STORYBOOK_PAGE_COUNT,
  STORYBOOK_PAGE_EVENT, storybookIsCover, storybookPageUrl,
} from "../../storybook/storybookAssets";

type Page = { index: number; texture: THREE.Texture };

/** A shallow physical frame with the original book sequence on its screen. */
export function WallStorybook({ active }: { active: boolean }) {
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const [desiredPage, setDesiredPage] = useState(STORYBOOK_INITIAL_PAGE);
  const desiredRef = useRef(STORYBOOK_INITIAL_PAGE);
  const current = useRef<Page | null>(null);
  const pending = useRef<Page | null>(null);
  const transition = useRef<{ elapsed: number; swapped: boolean } | null>(null);
  const screen = useRef<THREE.Mesh>(null);
  const screenMaterial = useRef<THREE.MeshBasicMaterial>(null);
  useRegisterExhibitInteractionTarget(target);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!document.pointerLockElement || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const delta = event.code === "KeyE" ? 1 : event.code === "KeyQ" ? -1 : 0;
      if (!delta) return;
      event.preventDefault();
      const next = Math.max(0, Math.min(STORYBOOK_PAGE_COUNT - 1, desiredRef.current + delta));
      if (next === desiredRef.current) return;
      desiredRef.current = next;
      pending.current?.texture.dispose();
      pending.current = null;
      setDesiredPage(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  useEffect(() => {
    if (current.current?.index === desiredPage) return;
    let cancelled = false;
    let loaded = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled || desiredRef.current !== desiredPage) return;
      loaded = true;
      // The reading page keeps the full 3840px spread. The wall uses a smaller
      // texture so that switching pages does not retain two full-size GPU images.
      const scale = Math.min(1, 1920 / image.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      context?.drawImage(image, 0, 0, canvas.width, canvas.height);
      const texture = context ? new THREE.CanvasTexture(canvas) : new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      pending.current?.texture.dispose();
      pending.current = { index: desiredPage, texture };
    };
    image.onerror = () => {
      if (!cancelled) console.warn(`[WallStorybook] Unable to load page ${desiredPage + 1}`);
    };
    image.src = storybookPageUrl(desiredPage);
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
      if (!loaded) image.src = "";
    };
  }, [desiredPage]);

  useEffect(() => () => {
    current.current?.texture.dispose();
    pending.current?.texture.dispose();
    current.current = null;
    pending.current = null;
  }, []);

  useFrame((_, delta) => {
    const mesh = screen.current;
    const material = screenMaterial.current;
    if (!mesh || !material || document.hidden) return;
    const commit = () => {
      const next = pending.current;
      if (!next) return;
      pending.current = null;
      const previous = current.current;
      current.current = next;
      material.map = next.texture;
      material.needsUpdate = true;
      mesh.visible = true;
      mesh.scale.x = storybookIsCover(next.index) ? 0.5 : 1;
      previous?.texture.dispose();
      window.dispatchEvent(new CustomEvent(STORYBOOK_PAGE_EVENT, { detail: next.index }));
    };
    if (!current.current && pending.current) commit();
    if (pending.current && !transition.current) {
      if (readSpaceReducedMotionPreference()) commit();
      else transition.current = { elapsed: 0, swapped: false };
    }
    const changing = transition.current;
    if (!changing) return;
    changing.elapsed += Math.min(delta, 0.5) * 1000;
    if (!changing.swapped && changing.elapsed >= PROJECTOR_COLLAPSE_MS) {
      commit();
      changing.swapped = true;
    }
    const frame = projectorFrameAt(changing.elapsed);
    mesh.scale.y = frame.height;
    material.opacity = frame.opacity;
    if (changing.elapsed >= PROJECTOR_TRANSITION_MS) {
      mesh.scale.y = 1;
      material.opacity = 1;
      transition.current = null;
    }
  }, -1);

  return (
    <group ref={setTarget} position={[-17.98, 30.9, -15.96]} name="NYC Storybook" userData={{ exhibitId: STORYBOOK_EXHIBIT_ID, exhibitMaxDistance: 12 }}>
      <mesh>
        <boxGeometry args={[2.01, 1.06, 0.14]} />
        <meshStandardMaterial color="#252c2a" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.071]}>
        <planeGeometry args={[1.9, 0.95]} />
        <meshBasicMaterial color="#050505" toneMapped={false} />
      </mesh>
      <mesh ref={screen} position={[0, 0, 0.073]} visible={false}>
        <planeGeometry args={[1.9, 0.95]} />
        <meshBasicMaterial ref={screenMaterial} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}
