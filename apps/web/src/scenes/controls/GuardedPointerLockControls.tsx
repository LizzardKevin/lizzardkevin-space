import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  POINTER_LOCK_MOUSE_SENSITIVITY,
  POINTER_LOCK_WARMUP_MOVES,
  publishGuardedPointerLockDebugSample,
  requestPointerLockWithRawFallback,
  resolveGuardedPointerDelta,
} from "./guardedPointerLock";
import {
  isSpacePointerLockActive,
  resolveSpacePointerLockTarget,
} from "../../space/spacePointerLockTarget";
import { MOTION_PREVIEW_EVENT, readMotion } from "../../space/spaceMotionSettings";
import { advanceLook, initialLookMotion, pushLook, takePitch, takeRotation } from "./lookMotion";

const HALF_PI = Math.PI / 2;

export function GuardedPointerLockControls({
  enabled = true,
  pointerSpeed = 1,
  minPolarAngle = 0,
  maxPolarAngle = Math.PI,
}: {
  enabled?: boolean;
  pointerSpeed?: number;
  minPolarAngle?: number;
  maxPolarAngle?: number;
}) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const get = useThree((state) => state.get);
  const setEvents = useThree((state) => state.setEvents);
  const invalidate = useThree((state) => state.invalidate);
  const canvasElement = gl.domElement;

  const euler = useMemo(() => new THREE.Euler(0, 0, 0, "YXZ"), []);
  const lockElement = resolveSpacePointerLockTarget(canvasElement) ?? canvasElement;
  const warmupMovesRef = useRef(POINTER_LOCK_WARMUP_MOVES);
  const enabledRef = useRef(enabled);
  const motion = useRef(initialLookMotion(0));
  const minPitch = HALF_PI - maxPolarAngle;
  const maxPitch = HALF_PI - minPolarAngle;

  const clearMotion = useCallback(() => {
    motion.current = initialLookMotion(performance.now());
    euler.setFromQuaternion(camera.quaternion);
    euler.set(euler.x, euler.y, 0);
    camera.quaternion.setFromEuler(euler);
  }, [camera, euler]);

  useFrame(() => {
    if (!enabledRef.current) return;
    const state = motion.current;
    const settings = readMotion().values;
    advanceLook(state, performance.now(), settings);
    euler.setFromQuaternion(camera.quaternion);
    const pitch = takePitch(state, euler.x, minPitch, maxPitch);
    // Euler yaw and bank coincide at the poles. Fade the bank there.
    const bank = Math.tanh(state.bank * 5) * THREE.MathUtils.degToRad(settings.lean * settings.amount / 100) * Math.cos(pitch);
    euler.set(pitch, euler.y + takeRotation(state.yaw), bank);
    camera.quaternion.setFromEuler(euler);
  }, -3);

  useLayoutEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) clearMotion();
  }, [enabled, clearMotion]);

  useEffect(() => {
    if (!enabled) return;

    const oldCompute = get().events.compute;
    setEvents({
      compute(_event, state) {
        const offsetX = state.size.width / 2;
        const offsetY = state.size.height / 2;
        state.pointer.set((offsetX / state.size.width) * 2 - 1, -((offsetY / state.size.height) * 2 - 1));
        state.raycaster.setFromCamera(state.pointer, state.camera);
      },
    });

    return () => setEvents({ compute: oldCompute });
  }, [enabled, get, setEvents]);

  useEffect(() => {
    const onPointerLockChange = () => {
      warmupMovesRef.current = POINTER_LOCK_WARMUP_MOVES;
      clearMotion();
    };

    const turn = (x: number, y: number) => {
      const settings = readMotion().values;
      const scale = POINTER_LOCK_MOUSE_SENSITIVITY * pointerSpeed * settings.sensitivity;
      advanceLook(motion.current, performance.now(), settings);
      euler.setFromQuaternion(camera.quaternion);
      const pitch = y * scale * settings.vertical / 100 * (settings.invert ? 1 : -1);
      pushLook(motion.current, -x * scale, pitch, euler.x, minPitch, maxPitch, settings);
      invalidate();
    };
    const preview = (event: Event) => {
      if (!enabledRef.current || document.pointerLockElement) return;
      switch ((event as CustomEvent<string>).detail) {
        case "left": turn(-140, 0); break;
        case "right": turn(140, 0); break;
        case "up": turn(0, -100); break;
        case "down": turn(0, 100); break;
      }
    };

    const onMouseMove = (event: MouseEvent) => {
      if (!enabledRef.current) return;
      if (!isSpacePointerLockActive(lockElement)) return;

      const delta = resolveGuardedPointerDelta({
        movementX: event.movementX,
        movementY: event.movementY,
        skip: warmupMovesRef.current > 0,
      });
      if (warmupMovesRef.current > 0) warmupMovesRef.current -= 1;
      publishGuardedPointerLockDebugSample({
        timestamp: performance.now(),
        rawMovementX: event.movementX,
        rawMovementY: event.movementY,
        appliedMovementX: delta.movementX,
        appliedMovementY: delta.movementY,
        dropped: delta.dropped,
        reason: delta.reason,
      });
      if (delta.dropped) return;

      turn(delta.movementX, delta.movementY);
    };

    const lock = () => {
      if (!enabledRef.current) return;
      requestPointerLockWithRawFallback(lockElement);
    };

    window.addEventListener("blur", clearMotion);
    window.addEventListener(MOTION_PREVIEW_EVENT, preview);
    document.addEventListener("pointerlockchange", onPointerLockChange);
    document.addEventListener("mousemove", onMouseMove);
    canvasElement.addEventListener("click", lock);

    return () => {
      window.removeEventListener("blur", clearMotion);
      window.removeEventListener(MOTION_PREVIEW_EVENT, preview);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      document.removeEventListener("mousemove", onMouseMove);
      canvasElement.removeEventListener("click", lock);
    };
  }, [
    camera,
    canvasElement,
    euler,
    invalidate,
    lockElement,
    clearMotion,
    minPitch,
    maxPitch,
    pointerSpeed,
  ]);

  return null;
}
