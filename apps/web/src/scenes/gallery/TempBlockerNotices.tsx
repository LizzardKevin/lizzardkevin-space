import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as THREE from "three";
import { isTempBlockerMeshName } from "./prepareGalleryScene";
import { spaceExplorationStore } from "../../space/quests/spaceQuests";

export const TEMP_BLOCKER_NOTICE_DISTANCE_M = 3;
// Keep depth occlusion through the CSS opacity transition and its first paint.
const TEMP_BLOCKER_NOTICE_FADE_MS = 260;
const TEMP_BLOCKER_NOTICE_FADE_PAINT_GRACE_MS = 50;

const TEMP_BLOCKER_NOTICE_SURFACE_OFFSET_M = 0.04;
const TEMP_BLOCKER_NOTICE_MIN_HEIGHT_M = 1.25;
const TEMP_BLOCKER_NOTICE_TOP_INSET_M = 0.45;

type TempBlockerNoticeSpec = {
  name: string;
  box: THREE.Box3;
  position: [number, number, number];
  quaternion: THREE.Quaternion;
};

function isMesh(obj: THREE.Object3D): obj is THREE.Mesh {
  return !!obj && (obj as THREE.Mesh).isMesh === true;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function resolveTempBlockerNoticeTransform(box: THREE.Box3): {
  position: [number, number, number];
  quaternion: THREE.Quaternion;
} {
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const position = center.clone();

  const useXAxis = size.x <= size.z;
  const axis = useXAxis ? "x" : "z";
  const halfDepth = (useXAxis ? size.x : size.z) / 2;
  const inwardDirection = center[axis] >= 0 ? -1 : 1;
  position[axis] = center[axis] + inwardDirection * (halfDepth + TEMP_BLOCKER_NOTICE_SURFACE_OFFSET_M);
  const surfaceNormal = useXAxis
    ? new THREE.Vector3(inwardDirection, 0, 0)
    : new THREE.Vector3(0, 0, inwardDirection);

  const readableY = box.min.y + TEMP_BLOCKER_NOTICE_MIN_HEIGHT_M;
  const upperY = box.max.y - TEMP_BLOCKER_NOTICE_TOP_INSET_M;
  position.y = upperY > readableY ? clamp(center.y, readableY, upperY) : center.y;

  return {
    position: [position.x, position.y, position.z],
    quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), surfaceNormal),
  };
}

function collectTempBlockerNoticeSpecs(root: THREE.Object3D): TempBlockerNoticeSpec[] {
  root.updateMatrixWorld(true);
  const specs: TempBlockerNoticeSpec[] = [];

  root.traverse((obj) => {
    if (!isMesh(obj) || !isTempBlockerMeshName(obj.name)) return;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const transform = resolveTempBlockerNoticeTransform(box);
    specs.push({
      name: obj.name,
      box: box.clone(),
      position: transform.position,
      quaternion: transform.quaternion,
    });
  });

  return specs;
}

export function TempBlockerNotices({ root }: { root: THREE.Object3D }) {
  const { i18n, t } = useTranslation();
  const noticeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const camera = useThree((state) => state.camera);
  const specs = useMemo(() => collectTempBlockerNoticeSpecs(root), [root]);
  const [visibility, setVisibility] = useState({ activeKey: "", occludingKey: "" });
  const committedActiveNamesRef = useRef(new Set<string>());
  const fadeUntilRef = useRef(new Map<string, number>());

  useFrame(() => {
    const now = performance.now();
    const nextActiveNames = new Set(specs
      .filter((spec) => spec.box.distanceToPoint(camera.position) <= TEMP_BLOCKER_NOTICE_DISTANCE_M)
      .map((spec) => spec.name));

    const occludingNames = specs
      .filter((spec) => nextActiveNames.has(spec.name)
        || committedActiveNamesRef.current.has(spec.name)
        || (fadeUntilRef.current.get(spec.name) ?? 0) > now)
      .map((spec) => spec.name);
    for (const [name, until] of fadeUntilRef.current) {
      if (until <= now) fadeUntilRef.current.delete(name);
    }

    const activeKey = [...nextActiveNames].join("|");
    const occludingKey = occludingNames.join("|");
    setVisibility((current) => current.activeKey === activeKey && current.occludingKey === occludingKey
      ? current
      : { activeKey, occludingKey });
  });

  const { activeKey, occludingKey } = visibility;
  const activeNames = useMemo(() => new Set(activeKey ? activeKey.split("|") : []), [activeKey]);
  const occludingNames = useMemo(() => new Set(occludingKey ? occludingKey.split("|") : []), [occludingKey]);

  useLayoutEffect(() => {
    // Only committed visibility changes start fades. Frames batched before a
    // commit must not leave an invisible notice occluding indefinitely.
    const deadline = performance.now() + TEMP_BLOCKER_NOTICE_FADE_MS + TEMP_BLOCKER_NOTICE_FADE_PAINT_GRACE_MS;
    for (const name of committedActiveNamesRef.current) {
      if (!activeNames.has(name)) fadeUntilRef.current.set(name, deadline);
    }
    for (const name of activeNames) fadeUntilRef.current.delete(name);
    committedActiveNamesRef.current = activeNames;
  }, [activeNames]);

  // 探索提示:提示由隐藏变为可见(距离触发激活)时投递一次;离开再靠近会重新激活。
  useEffect(() => {
    if (!activeKey) return;
    spaceExplorationStore.dispatch(
      { type: "closed-zone-hint-shown", zoneId: activeKey },
      Date.now(),
    );
  }, [activeKey]);

  if (specs.length === 0) return null;

  return (
    <>
      {specs.map((spec) => {
        const active = activeNames.has(spec.name);
        return (
          <group key={spec.name} position={spec.position} quaternion={spec.quaternion}>
            <Html
              key={noticeLanguage}
              transform
              occlude={occludingNames.has(spec.name)}
              center
              distanceFactor={7}
              style={{ pointerEvents: "none", userSelect: "none" }}
            >
              <div
                className={`space-temp-blocker-notice${active ? " space-temp-blocker-notice--active" : ""}`}
                role="note"
                aria-hidden={!active}
              >
                {t("space.tempBlocker.notice")}
              </div>
            </Html>
          </group>
        );
      })}
    </>
  );
}
