import { useFrame, useThree } from "@react-three/fiber";
import {
  CapsuleCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierCollider,
} from "@react-three/rapier";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  buildSpaceFrameRateDebugSample,
  buildSpaceLookRotationDebugSample,
  publishSpaceMovementDebug,
  resolveSpaceCollisionDebugName,
  type SpaceFrameRateDebugSample,
  type SpaceLookRotationDebugSample,
} from "../debug/spaceMovementDebug";
import { useKeyboard } from "../controls/useKeyboard";
import { MOTION_JUMP_EVENT, readMotion, setGaitPreview } from "../../space/spaceMotionSettings";
import { useFootsteps } from "./useFootsteps";
import {
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  playerEyeOffset,
  spawnToCameraPosition,
} from "../gallery/resolveGallerySpawn";
import { GALLERY_INITIAL_LOOK_DIRECTION, GALLERY_INITIAL_LOOK_DISTANCE } from "../gallery/galleryConfig";
import {
  advanceStepCycle,
  advanceViewMotion,
  initialViewMotion,
  jumpLaunch,
  initialStepCycle,
  initialFloorMotion,
  smoothFloor,
  initialPlayerSpawnMotionState,
  nextLandingStepState,
} from "./playerMotion";
import type { SpacePlayerPose } from "../../space/spaceDailyResume";

type RigidBodyRef = React.ElementRef<typeof RigidBody>;

const PLAYER_PHYSICS_TIME_STEP = 1 / 60;

function applyFieldOfView(camera: THREE.Camera, degrees: number) {
  if (!(camera instanceof THREE.PerspectiveCamera) || camera.fov === degrees) return;
  camera.fov = degrees;
  camera.updateProjectionMatrix();
}

/** Smoothstep on the per-frame blend — softer ease-in/out at start and stop. */
function easedMoveBlend(raw: number) {
  const t = Math.min(Math.max(raw, 0), 1);
  return t * t * (3 - 2 * t);
}

function initialLookAtFromEye(eye: [number, number, number]): [number, number, number] {
  return [
    eye[0] + GALLERY_INITIAL_LOOK_DIRECTION[0] * GALLERY_INITIAL_LOOK_DISTANCE,
    eye[1] + GALLERY_INITIAL_LOOK_DIRECTION[1] * GALLERY_INITIAL_LOOK_DISTANCE,
    eye[2] + GALLERY_INITIAL_LOOK_DIRECTION[2] * GALLERY_INITIAL_LOOK_DISTANCE,
  ];
}

export function PlayerController({
  enabled,
  spawn,
  initialPose,
  onPoseSample,
}: {
  enabled: boolean;
  spawn?: [number, number, number];
  initialPose?: SpacePlayerPose | null;
  onPoseSample?: (pose: SpacePlayerPose) => void;
}) {
  const { camera } = useThree();
  const keys = useKeyboard();
  const { world, rigidBodyStates } = useRapier();
  const { stepCycleRef, sampleStep } = useFootsteps();

  const rb = useRef<RigidBodyRef>(null);
  const colliderRef = useRef<RapierCollider>(null);
  const controllerRef = useRef<ReturnType<typeof world.createCharacterController> | null>(null);
  const bobRef = useRef(0);
  const swayRef = useRef(0);
  const floorRef = useRef(initialFloorMotion());
  const surgeRef = useRef(0);
  const viewRef = useRef(initialViewMotion());
  const lateralRef = useRef(0);
  const runRef = useRef(0);
  const enabledRef = useRef(enabled);
  const onPoseSampleRef = useRef(onPoseSample);
  const spawnKeyRef = useRef<string | null>(null);
  const pendingJumpRef = useRef(false);
  const jumpGravityRef = useRef(0);
  const landingStepArmedRef = useRef(false);

  const tmp = useMemo(
    () => ({
      forward: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0),
      targetVel: new THREE.Vector3(),
      step: new THREE.Vector3(),
      displayPosition: new THREE.Vector3(),
      lookEuler: new THREE.Euler(0, 0, 0, "YXZ"),
    }),
    [],
  );

  const verticalVelocity = useRef(0);
  const grounded = useRef(false);
  const horizontalVelocity = useRef(new THREE.Vector3());
  const lookRotationDebugRef = useRef<SpaceLookRotationDebugSample | null>(null);
  const frameRateDebugRef = useRef<SpaceFrameRateDebugSample | null>(null);
  const movementDebugTickRef = useRef(0);

  useLayoutEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      lookRotationDebugRef.current = null;
      stepCycleRef.current = initialStepCycle();
      bobRef.current = swayRef.current = surgeRef.current = 0;
      lateralRef.current = runRef.current = 0;
      viewRef.current = initialViewMotion();
      floorRef.current = initialFloorMotion();
      horizontalVelocity.current.set(0, 0, 0);
      pendingJumpRef.current = false;
      setGaitPreview(null);
    }
  }, [enabled, stepCycleRef]);

  useEffect(() => {
    onPoseSampleRef.current = onPoseSample;
  }, [onPoseSample]);

  useEffect(() => {
    const controller = world.createCharacterController(0.01);
    controller.setSlideEnabled(true);
    controller.enableSnapToGround(0.35);
    controller.enableAutostep(0.35, 0.15, true);
    controller.setMaxSlopeClimbAngle((40 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    controllerRef.current = controller;
    return () => {
      controllerRef.current = null;
    };
  }, [world]);

  useEffect(() => {
    const body = rb.current;
    if (!body || (!spawn && !initialPose)) return;
    const key = initialPose
      ? `resume:${initialPose.position.join(",")}:${initialPose.yawRad}:${initialPose.pitchRad}`
      : spawn!.join(",");
    if (spawnKeyRef.current === key) return;
    spawnKeyRef.current = key;
    const position = initialPose?.position ?? spawn!;
    const spawnMotion = initialPlayerSpawnMotionState();
    body.setTranslation({ x: position[0], y: position[1], z: position[2] }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    verticalVelocity.current = spawnMotion.verticalVelocity;
    horizontalVelocity.current.set(0, 0, 0);
    grounded.current = spawnMotion.grounded;
    stepCycleRef.current = initialStepCycle();
    bobRef.current = swayRef.current = surgeRef.current = 0;
    lateralRef.current = runRef.current = 0;
    viewRef.current = initialViewMotion();
    floorRef.current = initialFloorMotion();
    landingStepArmedRef.current = spawnMotion.landingStepArmed;
    jumpGravityRef.current = 0;
    pendingJumpRef.current = false;
    const eye = spawnToCameraPosition(position, readMotion().values.eye);
    camera.position.fromArray(eye);
    if (initialPose) {
      tmp.lookEuler.set(initialPose.pitchRad, initialPose.yawRad, 0, "YXZ");
      camera.quaternion.setFromEuler(tmp.lookEuler);
    } else {
      camera.lookAt(...initialLookAtFromEye(eye));
    }
    lookRotationDebugRef.current = null;
    frameRateDebugRef.current = null;
    movementDebugTickRef.current = 0;
  }, [initialPose, spawn, camera, tmp, stepCycleRef]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!enabledRef.current || e.defaultPrevented) return;
      if (e.code !== "Space") return;
      if (!document.pointerLockElement && e.target instanceof Element &&
          e.target.closest("button, a[href], input, select, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      if (e.repeat) return;
      pendingJumpRef.current = true;
    };

    const previewJump = () => {
      if (enabledRef.current && !document.pointerLockElement) pendingJumpRef.current = true;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(MOTION_JUMP_EVENT, previewJump);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(MOTION_JUMP_EVENT, previewJump);
    };
  }, []);

  useFrame((_, delta) => {
    if (import.meta.env.DEV) {
      frameRateDebugRef.current = buildSpaceFrameRateDebugSample({
        deltaSec: delta,
        previous: frameRateDebugRef.current,
      });
    }

    const body = rb.current;
    if (!body) return;

    const t = body.translation();
    // Rapier has already interpolated this Object3D between its fixed steps.
    // Collision and saved poses continue to use the simulated body.
    const displayBody = rigidBodyStates.get(body.handle)?.object;
    const position = displayBody && enabledRef.current ? displayBody.getWorldPosition(tmp.displayPosition) : t;
    const { values: settings, preview } = readMotion();
    const amount = settings.amount / 100;
    let eyeHeight = playerEyeOffset(settings.eye);
    if (enabledRef.current) {
      const frameSeconds = Math.min(delta, 0.1);
      const yawStep = Number(!!keys.ArrowLeft) - Number(!!keys.ArrowRight);
      const pitchStep = Number(!!keys.ArrowUp) - Number(!!keys.ArrowDown);
      if (document.pointerLockElement && (yawStep || pitchStep)) {
        const angle = frameSeconds * THREE.MathUtils.degToRad(settings.keyTurn);
        const look = tmp.lookEuler.setFromQuaternion(camera.quaternion, "YXZ");
        look.y += yawStep * angle;
        look.x = THREE.MathUtils.clamp(look.x + pitchStep * angle * 2 / 3, -Math.PI / 2, Math.PI / 2);
        camera.quaternion.setFromEuler(look);
      }
      // Smooth fixed physics samples between frames without advancing a second clock.
      bobRef.current = THREE.MathUtils.damp(bobRef.current, sampleStep(), 30, frameSeconds);
      swayRef.current = THREE.MathUtils.damp(swayRef.current, stepCycleRef.current.swayTarget, 22, frameSeconds);
      surgeRef.current = THREE.MathUtils.damp(surgeRef.current, stepCycleRef.current.surgeTarget, 22, frameSeconds);
      const view = viewRef.current;
      const idle = !preview && grounded.current && horizontalVelocity.current.lengthSq() <= 0.0025 ** 2;
      advanceViewMotion(view, settings, idle, lateralRef.current, runRef.current, frameSeconds);
      const fov = settings.fov + view.sprint * settings.sprintFov * amount;
      applyFieldOfView(camera, Math.round(fov * 1000) / 1000);
      eyeHeight += amount * (bobRef.current + view.breath - view.dip) +
        smoothFloor(floorRef.current, position.y, grounded.current, frameSeconds, settings.stairs);
    }
    tmp.lookEuler.setFromQuaternion(camera.quaternion, "YXZ");
    const sideways = amount * (swayRef.current + viewRef.current.drift + viewRef.current.bankShift);
    const surge = amount * surgeRef.current;
    const sin = Math.sin(tmp.lookEuler.y);
    const cos = Math.cos(tmp.lookEuler.y);
    camera.position.set(
      position.x + cos * sideways - sin * surge,
      position.y + eyeHeight,
      position.z - sin * sideways - cos * surge,
    );
    if (onPoseSampleRef.current) {
      onPoseSampleRef.current({
        position: [t.x, t.y, t.z],
        yawRad: tmp.lookEuler.y,
        pitchRad: tmp.lookEuler.x,
      });
    }
  });

  useBeforePhysicsStep(() => {
    const body = rb.current;
    const controller = controllerRef.current;
    const collider = colliderRef.current;
    if (!body || !controller || !collider || !enabledRef.current) return;

    const dt = PLAYER_PHYSICS_TIME_STEP;
    const t = body.translation();

    // Yaw remains meaningful when looking straight up or down.
    tmp.lookEuler.setFromQuaternion(camera.quaternion, "YXZ");
    tmp.forward.set(-Math.sin(tmp.lookEuler.y), 0, -Math.cos(tmp.lookEuler.y));
    tmp.right.copy(tmp.forward).cross(tmp.up);

    const { values: settings, preview } = readMotion();
    const forward = Number(!!keys.KeyW) - Number(!!keys.KeyS);
    const sideways = Number(!!keys.KeyD) - Number(!!keys.KeyA);
    const isMoving = !!(forward || sideways);
    const sprinting = settings.tapRun ? !!keys.runLatched : !!(keys.ShiftLeft || keys.ShiftRight);
    const maxSpeed = sprinting ? settings.sprint : settings.walk;
    // Normalize before directional scaling so diagonal movement cannot exceed maxSpeed.
    const speed = maxSpeed / Math.max(1, Math.hypot(forward, sideways));
    tmp.targetVel.copy(tmp.forward).multiplyScalar(forward * speed * (forward < 0 ? settings.reverse / 100 : 1));
    tmp.targetVel.addScaledVector(tmp.right, sideways * speed * settings.strafe / 100);

    const rate = isMoving ? settings.acceleration : settings.braking;
    const control = grounded.current ? 1 : settings.airControl / 100;
    const blend = easedMoveBlend(1 - Math.exp(-rate * dt)) * control;
    horizontalVelocity.current.lerp(tmp.targetVel, blend);

    tmp.step.copy(horizontalVelocity.current).multiplyScalar(dt);
    const desiredHorizontal = tmp.step;

    const wasGrounded = grounded.current;
    if (grounded.current && verticalVelocity.current < 0) verticalVelocity.current = 0;
    if (pendingJumpRef.current) {
      pendingJumpRef.current = false;
      if (grounded.current) {
        const jump = jumpLaunch(settings, dt);
        verticalVelocity.current = jump.velocity;
        jumpGravityRef.current = jump.gravity;
        grounded.current = false;
        stepCycleRef.current.pending = "takeoff";
      }
    }
    verticalVelocity.current -= (jumpGravityRef.current || 9.81) * dt;

    const desired = {
      x: desiredHorizontal.x,
      y: verticalVelocity.current * dt,
      z: desiredHorizontal.z,
    };

    controller.computeColliderMovement(collider, desired);
    const m = controller.computedMovement();
    const horizontalDistance = Math.sqrt(m.x * m.x + m.z * m.z);
    grounded.current = controller.computedGrounded();
    if (import.meta.env.DEV) {
      const collisionCount = controller.numComputedCollisions();
      const desiredSpeed = horizontalVelocity.current.length();
      const targetSpeed = tmp.targetVel.length();
      const contactNames: string[] = [];
      for (let i = 0; i < collisionCount; i += 1) {
        const collision = controller.computedCollision(i);
        const contactName = resolveSpaceCollisionDebugName(collision?.collider);
        if (contactName && !contactNames.includes(contactName)) contactNames.push(contactName);
      }
      const appliedHorizontalSpeed = horizontalDistance / dt;
      tmp.lookEuler.setFromQuaternion(camera.quaternion, "YXZ");
      const lookRotation = buildSpaceLookRotationDebugSample({
        tick: movementDebugTickRef.current + 1,
        yawRad: tmp.lookEuler.y,
        pitchRad: tmp.lookEuler.x,
        previous: lookRotationDebugRef.current,
      });
      movementDebugTickRef.current = lookRotation.tick;
      lookRotationDebugRef.current = lookRotation;
      const frameRate = frameRateDebugRef.current ?? { fps: 0, frameMs: 0 };
      publishSpaceMovementDebug({
        timestamp: performance.now(),
        enabled: enabledRef.current,
        grounded: grounded.current,
        collisionCount,
        contactNames,
        position: { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z },
        desiredSpeed,
        actualSpeed: appliedHorizontalSpeed,
        targetSpeed,
        speedRatio: desiredSpeed > 0.001 ? appliedHorizontalSpeed / desiredSpeed : null,
        verticalVelocity: verticalVelocity.current,
        lookRotation,
        frameRate,
        dt,
      });
    }
    if (wasGrounded !== grounded.current) {
      const landingStep = nextLandingStepState({
        wasGrounded,
        grounded: grounded.current,
        landingStepArmed: landingStepArmedRef.current,
      });
      landingStepArmedRef.current = landingStep.landingStepArmed;
      if (landingStep.shouldPlayLandingStep) {
        jumpGravityRef.current = 0;
        const view = viewRef.current;
        view.impact = THREE.MathUtils.clamp((-verticalVelocity.current - 1) / 2.5, 0, 1);
        view.impactAge = 0;
        stepCycleRef.current.pending = "land";
      }
    }

    if (grounded.current && desired.y < 0) verticalVelocity.current = 0;

    body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });

    // Preview only drives the stride and sound. It never moves the capsule or saved pose.
    if (preview && (isMoving || !grounded.current)) setGaitPreview(null);
    const trial = preview && !isMoving && grounded.current ? preview : null;
    const distance = trial ? settings[trial] * dt : horizontalDistance;
    const running = trial ? trial === "sprint" : sprinting;
    const sideDistance = m.x * tmp.right.x + m.z * tmp.right.z;
    lateralRef.current = grounded.current ? THREE.MathUtils.clamp(sideDistance / (maxSpeed * dt), -1, 1) : 0;
    runRef.current = running && grounded.current ? Math.min(1, distance / (settings.sprint * dt)) : 0;
    advanceStepCycle(stepCycleRef.current, grounded.current, distance, settings.walk * dt, running, settings);
  });

  return (
    <RigidBody
      ref={rb}
      type="kinematicPosition"
      position={initialPose?.position ?? spawn ?? [0, 1, 6]}
      colliders={false}
      enabledRotations={[false, false, false]}
    >
      <CapsuleCollider ref={colliderRef} args={[PLAYER_CAPSULE_HALF_HEIGHT, PLAYER_CAPSULE_RADIUS]} />
    </RigidBody>
  );
}
