import { loadGalleryPage } from "./galleryImageLoader";
import { PRINT_FINISH } from "./galleryPrintLayout";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import { createPhotoBook, LEAF_METRES, TURN_SECONDS, type Spread } from "../../storybook/bookLeaf";
import {
  STORYBOOK_EXHIBIT_ID,
  STORYBOOK_INITIAL_PAGE,
  STORYBOOK_PAGE_COUNT,
  STORYBOOK_PAGE_EVENT,
  storybookIsCover,
  storybookPageUrl,
} from "../../storybook/storybookAssets";

const centre = new THREE.Vector3(-17.98, 30.9, -15.96);

export function WallStorybook({ active }: { active: boolean }) {
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const [near, setNear] = useState(false);
  const [desiredPage, setDesiredPage] = useState(STORYBOOK_INITIAL_PAGE);
  const desiredRef = useRef(STORYBOOK_INITIAL_PAGE);
  const current = useRef<Spread | null>(null);
  const queued = useRef<Spread | null>(null);
  const turning = useRef<{ next: Spread; elapsed: number } | null>(null);
  const book = useMemo(() => createPhotoBook(), []);
  useRegisterExhibitInteractionTarget(target);
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !document.pointerLockElement ||
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const delta = event.code === "KeyE" ? 1 : event.code === "KeyQ" ? -1 : 0;
      if (!delta) return;
      event.preventDefault();
      const next = Math.max(0, Math.min(STORYBOOK_PAGE_COUNT - 1, desiredRef.current + delta));
      if (next === desiredRef.current) return;
      desiredRef.current = next;
      queued.current?.texture.dispose();
      queued.current = null;
      setDesiredPage(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  useEffect(() => {
    if (!near || (turning.current?.next.index ?? current.current?.index) === desiredPage) return;
    const controller = new AbortController();
    // The wall uses 960px per leaf. The full edition remains in the reader.
    const width = storybookIsCover(desiredPage) ? 960 : 1920;
    void loadGalleryPage(storybookPageUrl(desiredPage), controller.signal, width)
      .then((texture) => {
        if (controller.signal.aborted || desiredRef.current !== desiredPage) {
          texture.dispose();
          return;
        }
        texture.anisotropy = 4;
        queued.current?.texture.dispose();
        queued.current = { index: desiredPage, texture };
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          console.warn("[WallStorybook] Unable to load page " + (desiredPage + 1), error);
      });
    return () => controller.abort();
  }, [desiredPage, near]);

  useEffect(
    () => () => {
      current.current?.texture.dispose();
      queued.current?.texture.dispose();
      turning.current?.next.texture.dispose();
      current.current = null;
      queued.current = null;
      turning.current = null;
      book.dispose();
    },
    [book],
  );

  useFrame(({ camera }, dt) => {
    if (!near) {
      if (camera.position.distanceToSquared(centre) < 21 * 21) setNear(true);
      return;
    }
    if (document.hidden || (!turning.current && !queued.current)) return;
    if (!turning.current && queued.current) {
      turning.current = { next: queued.current, elapsed: 0 };
      queued.current = null;
    }
    const flip = turning.current;
    if (!flip) return;
    flip.elapsed += Math.min(0.1, dt);
    const previous = current.current;
    if (previous && flip.elapsed < TURN_SECONDS && !readSpaceReducedMotionPreference()) {
      book.turn(previous, flip.next, flip.elapsed / TURN_SECONDS);
      return;
    }
    book.settle(flip.next);
    current.current = flip.next;
    turning.current = null;
    previous?.texture.dispose();
    window.dispatchEvent(new CustomEvent(STORYBOOK_PAGE_EVENT, { detail: flip.next.index }));
  }, -1);

  const width = LEAF_METRES * 2,
    height = LEAF_METRES;
  return (
    <group
      ref={setTarget}
      position={centre}
      name="NYC Storybook"
      userData={{
        exhibitId: STORYBOOK_EXHIBIT_ID,
        exhibitMaxDistance: 12,
        disableExhibitHoverHighlight: true,
      }}
    >
      <mesh>
        <boxGeometry args={[width + 0.28, height + 0.28, 0.145]} />
        <meshStandardMaterial color={PRINT_FINISH.edge} roughness={0.5} metalness={0.22} />
      </mesh>
      <mesh position={[0, 0, 0.074]}>
        <planeGeometry args={[width + 0.21, height + 0.21]} />
        <meshBasicMaterial color="#53585c" toneMapped={false} />
      </mesh>
      <primitive object={book.group} position={[0, 0, 0.1]} />
    </group>
  );
}
