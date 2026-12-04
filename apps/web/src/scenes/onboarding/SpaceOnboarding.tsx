import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as THREE from "three";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import {
  SPACE_ONBOARDING_COMPLETE_FADE_MS,
  SPACE_ONBOARDING_SIGNS,
  type SpaceOnboardingRun,
  type SpaceOnboardingSign,
} from "./spaceOnboardingConfig.ts";
import { createInitialSpaceOnboardingState, reduceSpaceOnboardingState } from "./spaceOnboardingState.ts";

function SpaceOnboardingSignText({ sign, active, exiting, canPractice }: {
  sign: SpaceOnboardingSign;
  active: boolean;
  exiting: boolean;
  canPractice: boolean;
}) {
  const { t } = useTranslation();
  const lng = usePageLanguage();
  const anchor = useMemo(() => new THREE.Vector3(...sign.position), [sign]);
  const screen = useMemo(() => new THREE.Vector3(), []);
  const group = useRef<THREE.Group>(null);

  useFrame(({ camera }) => {
    if (!group.current) return;
    // Use the authored corridor position while it is in reading range. A
    // visitor who turns away or replays elsewhere can still see the gesture.
    screen.copy(anchor).applyMatrix4(camera.matrixWorldInverse);
    const inRange = screen.z < -0.6 && screen.z > -9;
    screen.applyMatrix4(camera.projectionMatrix);
    if (inRange && Math.abs(screen.x) < 0.70 && Math.abs(screen.y) < 0.55) {
      group.current.position.copy(anchor);
    } else {
      group.current.position.copy(screen.set(0, -0.36, 0.5).unproject(camera));
    }
  });

  const className = [
    "space-onboarding-sign",
    active ? "space-onboarding-sign--active" : "",
    exiting ? "space-onboarding-sign--exiting" : "",
  ].filter(Boolean).join(" ");

  return (
    <group ref={group} position={sign.position}>
      <Html center wrapperClass="space-onboarding-anchor" zIndexRange={[8, 1]}>
        <div className={className} aria-hidden={!active} data-step={sign.id}>
          <span className="space-onboarding-sign__text">{t(sign.textKey, { lng })}</span>
          {sign.keycaps && (
            <span className="space-onboarding-sign__keycaps" aria-hidden>
              {sign.keycaps.map(cap => <kbd key={cap} className="space-onboarding-sign__keycap">{cap}</kbd>)}
            </span>
          )}
          {!canPractice && <span className="space-onboarding-sign__resume">{t("space.resumeControls", { lng })}</span>}
        </div>
      </Html>
    </group>
  );
}

export function SpaceOnboarding({ enabled, run }: { enabled: boolean; run: SpaceOnboardingRun }) {
  const { step, canPractice, onStepChange } = run;
  const moveStartRef = useRef<THREE.Vector3 | null>(null);
  const lookStartQuaternionRef = useRef<THREE.Quaternion | null>(null);
  const [exiting, setExiting] = useState(false);
  const state = useMemo(() => createInitialSpaceOnboardingState(step), [step]);

  useEffect(() => {
    // Rebase on the first controlled frame after a pause or a route return.
    moveStartRef.current = null;
    lookStartQuaternionRef.current = null;
  }, [enabled, canPractice, step]);

  useEffect(() => {
    if (!exiting) return;
    const timer = window.setTimeout(() => onStepChange("complete"), SPACE_ONBOARDING_COMPLETE_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [exiting, onStepChange]);

  useFrame(({ camera }) => {
    if (!enabled || !canPractice || exiting) return;
    if (step === "move") {
      const start = moveStartRef.current ??= camera.position.clone();
      const distanceM = Math.hypot(camera.position.x - start.x, camera.position.z - start.z);
      if (reduceSpaceOnboardingState(state, { type: "moveProgress", distanceM }).step === "look") {
        onStepChange("look");
      }
    } else if (step === "look") {
      const start = lookStartQuaternionRef.current ??= camera.quaternion.clone();
      const radians = start.angleTo(camera.quaternion);
      if (reduceSpaceOnboardingState(state, { type: "lookChanged", radians }).completed) setExiting(true);
    }
  });

  if (!enabled) return null;
  return (
    <group name="space_onboarding">
      {Object.values(SPACE_ONBOARDING_SIGNS).map(sign => (
        <SpaceOnboardingSignText key={sign.id} sign={sign} active={!exiting && step === sign.id}
          exiting={exiting && sign.id === "look"} canPractice={canPractice} />
      ))}
    </group>
  );
}
