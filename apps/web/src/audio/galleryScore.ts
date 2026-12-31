// Measured on the web edit of 玻璃在水下 B. The quiet file boundary falls
// between beats. Use decoded samples rather than the padded MP3 duration.
export const scoreDuration = 5_963_378 / 44_100;
export const beatSeconds = scoreDuration / 160;
// Leave the synthesized attack 3 ms to open before the measured drum transient.
const firstBeat = .372;

// The score holds an F pedal. Transpose the original A-based room voices
// together, keeping their relative intervals and the dry centre of the mix.
export const roomTuning = 2 ** (-4 / 12);

export function nextPulse(seconds: number | null) {
  if (seconds === null) return 0;
  const time = seconds % scoreDuration;
  // A renderer arriving up to one frame late can still catch this attack.
  const beat = Math.ceil((time - firstBeat - .03) / beatSeconds);
  return Math.max(0, firstBeat + beat * beatSeconds - time);
}
