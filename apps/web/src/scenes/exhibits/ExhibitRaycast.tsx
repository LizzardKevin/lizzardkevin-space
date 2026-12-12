import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { buildExhibitTarget, isExhibitWithinRange, type ExhibitTarget, type WorkExhibitTarget } from "../../exhibits/exhibitTarget";
import { isPendingEscapePointerLockRecovery } from "../../space/requestSpacePointerLock";
import { findSceneExhibitRoot } from "./exhibitPlacement.ts";
import { createExhibitOcclusion } from "./accelerateExhibitRaycasts.ts";
import { useExhibitInteractionTargets } from "./exhibitInteractionRegistry";
import { publishSpaceRaycastDebug } from "../debug/spaceMovementDebug";
import { spaceExplorationStore } from "../../space/quests/spaceQuests";
import { updateExhibitFocusSample, type ExhibitFocusSample } from "../../rendering/exhibitFocusDepth";

const EXHIBIT_INTERACTION_RAYCAST_FAR = 30;

export function ExhibitRaycast({
  onTargetChange,
  onFocusExhibit,
  onEmptyClick,
  focusSampleRef,
  enabled,
}: {
  onTargetChange: (target: ExhibitTarget | null) => void;
  onFocusExhibit: (target: WorkExhibitTarget) => void;
  onEmptyClick: () => void;
  focusSampleRef: RefObject<ExhibitFocusSample | null>;
  enabled: boolean;
}) {
  const { camera, gl, scene } = useThree();
  const interactionTargets = useExhibitInteractionTargets();
  const lastActiveKey = useRef<string | null>(null);
  const lastTarget = useRef<ExhibitTarget | null>(null);
  const occlusionRef = useRef<ReturnType<typeof createExhibitOcclusion> | null>(null);
  const onTargetChangeRef = useRef(onTargetChange);
  const onFocusExhibitRef = useRef(onFocusExhibit);
  const onEmptyClickRef = useRef(onEmptyClick);

  useEffect(() => {
    onTargetChangeRef.current = onTargetChange;
    onFocusExhibitRef.current = onFocusExhibit;
    onEmptyClickRef.current = onEmptyClick;
  }, [onTargetChange, onFocusExhibit, onEmptyClick]);

  const raycaster = useMemo(() => {
    const caster = new THREE.Raycaster();
    caster.near = 0;
    caster.far = EXHIBIT_INTERACTION_RAYCAST_FAR;
    // Only the nearest hit is used; accelerated exhibit meshes can stop there.
    caster.firstHitOnly = true;
    return caster;
  }, []);
  const center = useMemo(() => new THREE.Vector2(0, 0), []);
  const lastDebugHitMeshName = useRef<string | null>(null);

  useLayoutEffect(() => {
    const occlusion = createExhibitOcclusion(scene);
    occlusionRef.current = occlusion;
    return () => {
      occlusionRef.current = null;
      occlusion.dispose();
    };
  }, [scene]);

  useEffect(() => {
    if (enabled) return;
    lastActiveKey.current = null;
    lastTarget.current = null;
    focusSampleRef.current = null;
    onTargetChangeRef.current(null);
  }, [enabled, focusSampleRef]);

  useEffect(() => () => { focusSampleRef.current = null; }, [focusSampleRef]);

  useFrame(() => {
    if (!enabled) return;
    if (interactionTargets.length === 0) {
      focusSampleRef.current = null;
      if (lastActiveKey.current !== null) {
        lastActiveKey.current = null;
        lastTarget.current = null;
        onTargetChangeRef.current(null);
      }
      return;
    }
    raycaster.setFromCamera(center, camera);

    const hits = raycaster.intersectObjects(interactionTargets, true);
    let frontHit = hits[0]?.object as THREE.Object3D | undefined;

    // 遮挡判定：射线必须先命中场景碰撞网格（COL_）才算被阻挡——
    // 隔墙/隔物时即使准星对着展品（含投影仪）也不触发提示与交互。
    if (frontHit && occlusionRef.current?.isBlocked(raycaster, hits[0].distance)) frontHit = undefined;

    if (import.meta.env.DEV) {
      const debugHit = frontHit;
      const hitMeshName = debugHit ? debugHit.name || debugHit.parent?.name || debugHit.uuid : null;
      if (hitMeshName !== lastDebugHitMeshName.current) {
        lastDebugHitMeshName.current = hitMeshName;
        publishSpaceRaycastDebug({
          timestamp: performance.now(),
          hitMeshName,
        });
      }
    }
    // A hit may be a child mesh. Walk up to its screen or exhibit root.
    let hitObject: THREE.Object3D | null = frontHit ?? null;
    let target: ExhibitTarget | null = null;
    while (hitObject) {
      if (hitObject.userData?.interactionKind === "selector") {
        if (isExhibitWithinRange(hits[0].distance, hitObject)) target = { interactionKind: "selector", object: hitObject };
        break;
      }
      if (hitObject.userData?.interactionKind === "projector") {
        if (isExhibitWithinRange(hits[0].distance, hitObject)) {
          target = { interactionKind: "projector", object: hitObject };
        }
        break;
      }
      if (hitObject.userData?.exhibitId != null) {
        const exhibitId = String(hitObject.userData.exhibitId);
        const root = findSceneExhibitRoot(hitObject, exhibitId);
        if (isExhibitWithinRange(hits[0].distance, root)) target = buildExhibitTarget(root, exhibitId);
        break;
      }
      hitObject = hitObject.parent;
    }

    updateExhibitFocusSample(focusSampleRef, target, frontHit ? (hits[0]?.point ?? null) : null);
    lastTarget.current = target;
    const activeKey = target
      ? target.interactionKind + ":" + target.object.uuid +
        (target.interactionKind === "exhibit" ? ":" + target.exhibitId : "")
      : null;
    if (activeKey !== lastActiveKey.current) {
      lastActiveKey.current = activeKey;
      if (target?.interactionKind === "exhibit" && target.object.userData.archiveScreen) {
        spaceExplorationStore.dispatch({ type: "gallery-screen-viewed", zoneId: target.exhibitId }, Date.now());
      }
      onTargetChangeRef.current(target);
    }
  });

  useEffect(() => {
    const canvas = gl.domElement;
    const eventRoot = canvas.parentElement ?? canvas;

    /** Pointer lock 可能落在 R3F 事件根节点（父 div）而非 canvas 本身。 */
    const isSpaceCanvasInput = (e: PointerEvent) => {
      const lockEl = document.pointerLockElement;
      if (lockEl) {
        return (
          lockEl === canvas ||
          lockEl === eventRoot ||
          lockEl.contains(canvas) ||
          eventRoot.contains(lockEl)
        );
      }
      const target = e.target;
      return (
        (target instanceof Node && (canvas.contains(target) || eventRoot.contains(target))) ||
        target === canvas ||
        target === eventRoot
      );
    };

    const tryFocus = () => {
      if (!enabled) return;
      // ESC 回 SPACE 后指针锁恢复前：吞掉左键，避免误进作品详情
      if (isPendingEscapePointerLockRecovery()) return;
      const target = lastTarget.current;
      if (target?.interactionKind === "projector") return;
      if (target?.interactionKind === "selector") return;
      if (target?.interactionKind === "exhibit") onFocusExhibitRef.current(target);
      else onEmptyClickRef.current();
    };

    const onEnter = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || !enabled || !document.pointerLockElement ||
        event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
        event.isComposing || lastTarget.current?.interactionKind !== "exhibit") return;
      if (event.target instanceof Element &&
        event.target.closest("button, a[href], input, select, textarea, [contenteditable=true]")) return;
      event.preventDefault();
      tryFocus();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (!isSpaceCanvasInput(e)) return;
      tryFocus();
    };

    // capture + pointerdown：先解析展品交互；pointer lock 只由 GuardedPointerLockControls 的 click owner 请求。
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onEnter);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onEnter);
    };
  }, [enabled, gl.domElement]);

  return null;
}
