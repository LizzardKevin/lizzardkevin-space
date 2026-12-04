import { Html } from "@react-three/drei";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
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
import { projectOnboardingSign } from "./projectOnboardingSign.ts";

function SpaceOnboardingSignText({ sign, active, exiting, canPractice }: {
  sign: SpaceOnboardingSign;
  active: boolean;
  exiting: boolean;
  canPractice: boolean;
}) {
  const { t } = useTranslation();
  const lng = usePageLanguage();
  const calculatePosition = useMemo(() => projectOnboardingSign(sign.position), [sign]);

  const className = [
    "space-onboarding-sign",
    active ? "space-onboarding-sign--active" : "",
    exiting ? "space-onboarding-sign--exiting" : "",
  ].filter(Boolean).join(" ");

  return (
    <Html center position={[0, 0, -1]} calculatePosition={calculatePosition}
      wrapperClass="space-onboarding-anchor" zIndexRange={[8, 1]}>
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
  );
}

export function SpaceOnboarding({ enabled, run }: { enabled: boolean; run: SpaceOnboardingRun }) {
  const camera = useThree(state => state.camera);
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
  return createPortal(
    <group name="space_onboarding">
      {Object.values(SPACE_ONBOARDING_SIGNS).map(sign => (
        <SpaceOnboardingSignText key={sign.id} sign={sign} active={!exiting && step === sign.id}
          exiting={exiting && sign.id === "look"} canPractice={canPractice} />
      ))}
    </group>, camera,
  );
}
