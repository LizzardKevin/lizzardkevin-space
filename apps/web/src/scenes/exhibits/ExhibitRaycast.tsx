import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { positionFrameCaption } from "../../space/frameCaption";
import { resolveAimTarget, type ExhibitTarget, type WorkExhibitTarget } from "../../exhibits/exhibitTarget";
import { isPendingEscapePointerLockRecovery } from "../../space/requestSpacePointerLock";
import { createExhibitOcclusion } from "./accelerateExhibitRaycasts.ts";
import { EXHIBIT_INTERACTION_RAYCAST_FAR } from "./exhibitPlacement.ts";
import { useExhibitInteractionTargets } from "./exhibitInteractionRegistry";
import { publishSpaceRaycastDebug } from "../debug/spaceMovementDebug";
import { spaceExplorationStore } from "../../space/quests/spaceQuests";
import { updateExhibitFocusSample, type ExhibitFocusSample } from "../../rendering/exhibitFocusDepth";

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
  const hitsRef = useRef<THREE.Intersection[]>([]);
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
    lastTarget.current = null;
    focusSampleRef.current = null;
    onTargetChangeRef.current(null);
  }, [enabled, focusSampleRef]);

  useEffect(() => () => { focusSampleRef.current = null; }, [focusSampleRef]);

  useFrame(() => {
    if (!enabled) return;
    raycaster.setFromCamera(center, camera);
    const hits = hitsRef.current;
    const [hit] = raycaster.intersectObjects(interactionTargets, true, hits);
    hits.length = 0;
    const previous = lastTarget.current;
    let target = resolveAimTarget(hit, previous);
    // The inspector also reports distant meshes. In the public build, only
    // reachable targets need a second ray against the building.
    const blocked = hit && (target || import.meta.env.DEV) && occlusionRef.current?.isBlocked(raycaster, hit.distance);
    if (blocked) target = null;
    if (target) positionFrameCaption(target.object, camera);

    if (import.meta.env.DEV) {
      const debugHit = blocked ? undefined : hit?.object;
      const hitMeshName = debugHit ? debugHit.name || debugHit.parent?.name || debugHit.uuid : null;
      if (hitMeshName !== lastDebugHitMeshName.current) {
        lastDebugHitMeshName.current = hitMeshName;
        publishSpaceRaycastDebug({
          timestamp: performance.now(),
          hitMeshName,
        });
      }
    }
    updateExhibitFocusSample(focusSampleRef, target, hit?.point ?? null);
    if (target !== previous) {
      lastTarget.current = target;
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
