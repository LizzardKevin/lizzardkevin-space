// Metres and seconds in the model's horizontal XZ plane.
export const swells = [
  { x: 1.74, z: 2.15, rate: 1.27, amplitude: 0.011 },
  { x: -2.52, z: 3.66, rate: 0.76, amplitude: 0.005 },
] as const;

export const waveletAmplitude = 0.0028;
const amplitude = swells.reduce((sum, w) => sum + w.amplitude, waveletAmplitude);
// Round the troughs and sharpen the ridges. Subtract the mean displacement
// so the waterline doesn't rise when the wave amplitude changes.
export const crestFactor = 0.5 / amplitude;
export const waveBias =
  crestFactor * 0.5 * swells.reduce((sum, w) => sum + w.amplitude ** 2, waveletAmplitude ** 2);

export function waterHeight(x: number, z: number, t: number) {
  let y = 0;
  for (const wave of swells) {
    y += wave.amplitude * Math.sin(wave.x * x + wave.z * z + wave.rate * t);
  }
  return y + y * y * crestFactor - waveBias;
}

// Sample the water on the hull, averaging along each axis instead of riding
// individual wavelets. Positive rotation about X raises the negative Z edge.
export function harbourPose(t: number) {
  const bow = waterHeight(0.69, 0, t),
    stern = waterHeight(-0.69, 0, t);
  const port = waterHeight(0, -0.27, t),
    starboard = waterHeight(0, 0.27, t);
  return {
    y: (bow + stern + port + starboard + waterHeight(0, 0, t) * 2) / 6,
    pitch: Math.atan2(port - starboard, 0.54),
    roll: Math.atan2(bow - stern, 1.38),
  };
}
