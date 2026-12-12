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
import { useFootsteps, SPRINT_SPEED } from "./useFootsteps";
import {
  EYE_OFFSET,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
} from "../gallery/resolveGallerySpawn";
import { GALLERY_INITIAL_LOOK_DIRECTION, GALLERY_INITIAL_LOOK_DISTANCE } from "../gallery/galleryConfig";
import {
  advanceStepCycle,
  initialStepCycle,
  initialPlayerSpawnMotionState,
  nextLandingStepState,
} from "./playerMotion";
import type { SpacePlayerPose } from "../../space/spaceDailyResume";
import {
  readSpaceReducedMotionPreference,
  resolveSpaceMotionPolicy,
} from "../../space/spaceMotionPolicy";

type RigidBodyRef = React.ElementRef<typeof RigidBody>;

const WALK_SPEED = 2.45;
const JUMP_HEIGHT_M = 0.4;
const JUMP_DURATION_SCALE = 0.8;
const JUMP_GRAVITY_SCALE = 1 / (JUMP_DURATION_SCALE * JUMP_DURATION_SCALE);
/** Higher = reaches target speed faster when starting / changing direction. */
const MOVE_ACCEL = 11;
/** Higher = stops faster when keys are released. */
const MOVE_DECEL = 15;
const PLAYER_PHYSICS_TIME_STEP = 1 / 60;

/** Smoothstep on the per-frame blend — softer ease-in/out at start and stop. */
function easedMoveBlend(raw: number) {
  const t = Math.min(Math.max(raw, 0), 1);
  return t * t * (3 - 2 * t);
}

function initialLookAtFromSpawn(spawn: [number, number, number]): [number, number, number] {
  return [
    spawn[0] + GALLERY_INITIAL_LOOK_DIRECTION[0] * GALLERY_INITIAL_LOOK_DISTANCE,
    spawn[1] + EYE_OFFSET + GALLERY_INITIAL_LOOK_DIRECTION[1] * GALLERY_INITIAL_LOOK_DISTANCE,
    spawn[2] + GALLERY_INITIAL_LOOK_DIRECTION[2] * GALLERY_INITIAL_LOOK_DISTANCE,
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
  const motionPolicy = useMemo(
    () => resolveSpaceMotionPolicy(readSpaceReducedMotionPreference()),
    [],
  );

  const rb = useRef<RigidBodyRef>(null);
  const colliderRef = useRef<RapierCollider>(null);
  const controllerRef = useRef<ReturnType<typeof world.createCharacterController> | null>(null);
  const bobRef = useRef(0);
  const idlePhase = useRef(0);
  const idleRef = useRef(0);
  const enabledRef = useRef(enabled);
  const onPoseSampleRef = useRef(onPoseSample);
  const spawnKeyRef = useRef<string | null>(null);
  const pendingJumpRef = useRef(false);
  const jumpedThisAirRef = useRef(false);
  const landingStepArmedRef = useRef(false);

  const tmp = useMemo(
    () => ({
      move: new THREE.Vector3(),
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
      bobRef.current = 0;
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
    bobRef.current = 0;
    landingStepArmedRef.current = spawnMotion.landingStepArmed;
    jumpedThisAirRef.current = false;
    pendingJumpRef.current = false;
    camera.position.set(position[0], position[1] + EYE_OFFSET, position[2]);
    if (initialPose) {
      tmp.lookEuler.set(initialPose.pitchRad, initialPose.yawRad, 0, "YXZ");
      camera.quaternion.setFromEuler(tmp.lookEuler);
    } else {
      camera.lookAt(...initialLookAtFromSpawn(position));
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

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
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
    let eyeHeight = EYE_OFFSET;
    if (enabledRef.current) {
      const frameSeconds = Math.min(delta, 0.1);
      const yawStep = Number(!!keys.ArrowLeft) - Number(!!keys.ArrowRight);
      const pitchStep = Number(!!keys.ArrowUp) - Number(!!keys.ArrowDown);
      if (document.pointerLockElement && (yawStep || pitchStep)) {
        const seconds = Math.min(frameSeconds, .05);
        const look = tmp.lookEuler.setFromQuaternion(camera.quaternion, "YXZ");
        look.y += yawStep * seconds * 1.64;
        look.x = THREE.MathUtils.clamp(look.x + pitchStep * seconds * 1.1, -Math.PI / 2, Math.PI / 2);
        camera.quaternion.setFromEuler(look);
      }
      // Smooth fixed physics samples between frames without advancing a second clock.
      bobRef.current = THREE.MathUtils.damp(bobRef.current, sampleStep(), 30, frameSeconds);
      let idleTarget = 0;
      if (motionPolicy.allowIdleCameraDrift && grounded.current && horizontalVelocity.current.lengthSq() <= 0.0025 ** 2) {
        idlePhase.current += frameSeconds;
        const phase = idlePhase.current;
        idleTarget = 0.007 * (Math.sin(phase * 0.9) * 0.6 +
          Math.sin(phase * 1.7 + 1.3) * 0.3 + Math.sin(phase * 2.3 + 2.4) * 0.1);
      }
      idleRef.current = THREE.MathUtils.damp(idleRef.current, idleTarget, 8, frameSeconds);
      eyeHeight += bobRef.current + idleRef.current;
    }
    camera.position.set(position.x, position.y + eyeHeight, position.z);
    if (onPoseSampleRef.current) {
      tmp.lookEuler.setFromQuaternion(camera.quaternion, "YXZ");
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

    camera.getWorldDirection(tmp.forward);
    tmp.forward.set(tmp.forward.x, 0, tmp.forward.z);
    if (tmp.forward.lengthSq() < 1e-6) tmp.forward.set(0, 0, -1);
    tmp.forward.normalize();
    tmp.right.copy(tmp.forward).cross(tmp.up).normalize();

    tmp.move.set(0, 0, 0);
    if (keys.KeyW) tmp.move.add(tmp.forward);
    if (keys.KeyS) tmp.move.sub(tmp.forward);
    if (keys.KeyD) tmp.move.add(tmp.right);
    if (keys.KeyA) tmp.move.sub(tmp.right);

    const isMoving = tmp.move.lengthSq() > 0;
    if (isMoving) tmp.move.normalize();

    const sprinting = keys.ShiftLeft || keys.ShiftRight;
    const maxSpeed = sprinting ? SPRINT_SPEED : WALK_SPEED;
    if (isMoving) tmp.targetVel.copy(tmp.move).multiplyScalar(maxSpeed);
    else tmp.targetVel.set(0, 0, 0);

    const rate = isMoving ? MOVE_ACCEL : MOVE_DECEL;
    const blend = easedMoveBlend(1 - Math.exp(-rate * dt));
    horizontalVelocity.current.lerp(tmp.targetVel, blend);

    tmp.step.copy(horizontalVelocity.current).multiplyScalar(dt);
    const desiredHorizontal = tmp.step;

    const wasGrounded = grounded.current;
    const g = -9.81;
    const jumpGravity = Math.abs(g) * JUMP_GRAVITY_SCALE;
    if (grounded.current && verticalVelocity.current < 0) verticalVelocity.current = 0;
    if (pendingJumpRef.current) {
      pendingJumpRef.current = false;
      if (grounded.current) {
        verticalVelocity.current = Math.sqrt(2 * jumpGravity * JUMP_HEIGHT_M);
        grounded.current = false;
        jumpedThisAirRef.current = true;
        stepCycleRef.current.pending = "takeoff";
      }
    }
    const gravityScale = jumpedThisAirRef.current ? JUMP_GRAVITY_SCALE : 1;
    verticalVelocity.current += g * gravityScale * dt;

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
        jumpedThisAirRef.current = false;
        stepCycleRef.current.pending = "land";
      }
    }

    if (grounded.current && desired.y < 0) verticalVelocity.current = 0;

    body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });

    advanceStepCycle(stepCycleRef.current, grounded.current, horizontalDistance, WALK_SPEED * dt, sprinting);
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
