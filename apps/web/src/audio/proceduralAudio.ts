import type { SelectorSlot } from "../scenes/gallery/exhibitSelectorMotion.ts";

export type ExhibitCue =
  | { kind: "projector" }
  | { kind: "selector"; slot: SelectorSlot }
  | { kind: "storybook"; direction: number };

const tau = 2 * Math.PI;

const rate = 24_000;
function mono(seconds: number, sample: (time: number) => number) {
  const data = new Float32Array(Math.round(rate * seconds));
  for (let i = 0; i < data.length; i++) {
    data[i] = sample(i / rate) * Math.min(1, i / 12, (data.length - 1 - i) / 240);
  }
  return data;
}

function noise() {
  return Math.random() * 2 - 1;
}

function strike(time: number, hz: number, decay: number, partial: number) {
  if (time < 0) return 0;
  const phase = tau * hz * time;
  const envelope = (1 - Math.exp(-time * 350)) * Math.exp(-time * decay);
  return envelope * (0.78 * Math.sin(phase) + 0.22 * Math.exp(-time * 25) * Math.sin(phase * partial));
}

// Early glass reflections, then a darker and increasingly diffuse tail.
function roomResponse(sampleRate: number) {
  const length = Math.round(sampleRate * 1.06);
  const buffer = [new Float32Array(length), new Float32Array(length)];
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer[channel];
    let low = 0;
    for (let i = Math.round(sampleRate * 0.046); i < data.length; i++) {
      const t = i / sampleRate;
      low += (noise() - low) * (0.36 / (1 + t * 6));
      data[i] = low * 0.12 * Math.exp(-t * 6.3);
    }
    for (const [ms, gain] of [[18, 0.37], [29, -0.24], [47, 0.17], [71, 0.09]]) {
      data[Math.round(sampleRate * (ms + channel * gain * 9) / 1000)] = gain;
    }
  }
  return buffer;
}

export function renderGallerySounds(sampleRate: number) {
  let low = 0;
  const air = mono(4.8, t => {
    low += 0.06 * (noise() - low);
    return (low + 0.03 * noise()) * Math.min(1, t * 100);
  });
  const reel = mono(2, t => {
    low += 0.11 * (noise() - low);
    const tooth = t % (1 / 18);
    const pulse = Math.exp(-tooth * 180) * (1 - Math.exp(-tooth * 1200));
    return (low * 0.17 + pulse * (0.042 * noise() + 0.02 * Math.sin(tau * 830 * tooth))) *
      Math.min(1, t * 100);
  });
  const halo = mono(4.2, t => {
    const phase = tau * 220 * t;
    const bow = (1 - Math.exp(-t * 1.25)) * Math.exp(-t * 0.87);
    const root = Math.sin(phase) + 0.42 * Math.sin(phase * 1.004 + 0.3);
    const fifth = 0.38 * Math.sin(phase * 1.5 + 0.25 * Math.sin(tau * 0.83 * t));
    return 0.18 * bow * (root + fifth + 0.18 * Math.sin(phase * 3.001));
  });
  const glass = mono(3.8, t => {
    const phase = tau * 440 * t;
    const body = Math.sin(phase) + 0.42 * Math.sin(phase * 1.002) +
      0.31 * Math.sin(phase * 2.001) * Math.exp(-t * 2);
    return 0.16 * body * (1 - Math.exp(-t * 22)) * Math.exp(-t * 1.35) +
      0.05 * strike(t, 1321, 6, 1.4) + 0.026 * strike(t, 1796, 12, 1.3);
  });
  const bass = mono(1.1, t => {
    const phase = tau * (110 * t + 0.08 * (1 - Math.exp(-t * 48)));
    return (1 - Math.exp(-t * 170)) * Math.exp(-t * 4.8) *
      (0.26 * Math.sin(phase) + 0.14 * Math.sin(2 * phase) + 0.08 * Math.sin(phase * 3) * Math.exp(-t * 9));
  });
  const motor = mono(2, t => {
    const phase = tau * 82 * t + 0.14 * Math.sin(tau * 7 * t);
    low += (noise() - low) * 0.17;
    const gear = Math.exp(-((t * 14) % 1) * 6);
    const bearing = 0.024 * Math.sin(phase) + 0.006 * Math.sin(phase * 3) + 0.004 * Math.sin(phase * 7);
    return (bearing + low * (0.055 + 0.095 * gear)) * Math.min(1, t * 100);
  });
  // The low impact is in the original clips. Add the sole and toe after it.
  const sole = mono(0.16, t =>
    0.017 * strike(t, 318, 59, 3.73) + 0.008 * strike(t - 0.049, 225, 51, 2.1) +
    noise() * (0.012 * Math.exp(-t * 70) + 0.006 * Math.exp(-Math.abs(t - 0.054) * 74)));
  const impact = mono(0.16, t => 0.1 * strike(t, 98, 40, 1.98));
  const projector = mono(0.17, t =>
    0.77 * strike(t, 215, 68, 2.17) + 0.23 * strike(t - 0.045, 290, 74, 2.17) +
    0.1 * strike(t - 0.051, 1450, 95, 1.1) + 0.11 * noise() * Math.exp(-t * 140));
  const selector = mono(0.18, t =>
    0.59 * strike(t, 880, 44, 1.53) + 0.14 * strike(t, 176, 90, 2.64));
  const latch = mono(0.22, t =>
    0.56 * strike(t, 122, 34, 2.29) + 0.24 * strike(t - 0.024, 364, 62, 1.49));
  const storybook = mono(0.25, t => {
    low += (noise() - low) * 0.42;
    return low * (0.32 * Math.exp(-Math.abs(t - 0.046) * 53) + 0.44 * Math.exp(-Math.abs(t - 0.14) * 32)) +
      0.27 * strike(t - 0.155, 255, 50, 1.5);
  });
  const voices = { air, reel, halo, glass, bass, motor, sole, impact, projector, selector, latch, storybook };
  return { voices, rate, response: roomResponse(sampleRate) };
}
