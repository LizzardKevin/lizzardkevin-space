import { useRef } from "react";
import { useAudioDirector } from "../../audio/useAudioDirector";
import { consumeStepSound, initialStepCycle } from "./playerMotion";

export const SPRINT_SPEED = 3.85;

export function useFootsteps() {
  const audio = useAudioDirector();
  const stepCycleRef = useRef(initialStepCycle());

  // A slow frame can contain multiple physics ticks. Play only the latest
  // contact, on the frame that presents the corresponding camera movement.
  function sampleStep() {
    const step = stepCycleRef.current;
    if (!step.pending) return step.bobTarget;
    const sound = consumeStepSound(step, performance.now());
    if (sound === "step") audio.playFootstep();
    else if (sound === "takeoff") audio.playJumpStart();
    else if (sound === "land") audio.playJumpLand();
    return step.bobTarget;
  }

  return { stepCycleRef, sampleStep };
}
