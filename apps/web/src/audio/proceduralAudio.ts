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

// Tap the side glass and overhead ribs before the returns blur together. Remove
// the bottom octave from the diffuse field so heel strikes stay in the dry path.
function roomResponse(sampleRate: number) {
  const length = Math.round(sampleRate * .93);
  const buffer = [new Float32Array(length), new Float32Array(length)];
  const highPass = 1 - Math.exp(-tau * 149 / sampleRate);
  const scale = .077 * Math.sqrt(48_000 / sampleRate);
  for (const [channel, data] of buffer.entries()) {
    for (const [left, right, gain] of [
      [15, 18, .39], [31, 26, -.27], [38, 45, .18], [62, 56, .13], [83, 91, -.09],
    ]) {
      data[Math.round(sampleRate * (channel ? right : left) / 1000)] = gain;
    }
    let low = 0;
    let floor = 0;
    for (let i = Math.round(sampleRate * .042); i < data.length; i++) {
      const t = i / sampleRate;
      low += (noise() - low) * (1 - Math.exp(-tau * 3600 / ((1 + t * 6) * sampleRate)));
      floor += (low - floor) * highPass;
      data[i] += (low - floor) * scale * Math.exp(-t * 5.9) * Math.min(1, (t - .042) * 40);
    }
  }
  return buffer;
}

// Rubbing materials lose both the highest hiss and the low thump of a strike.
function friction(lowHz: number, highHz: number) {
  const high = 1 - Math.exp(-tau * highHz / rate);
  const low = 1 - Math.exp(-tau * lowHz / rate);
  let surface = 0;
  let base = 0;
  let grit = 0;
  return () => {
    grit += (noise() - grit) * high;
    surface += (grit - surface) * high;
    base += (surface - base) * low;
    return surface - base;
  };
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
  // The recorded footfalls contain the heel below 120 Hz. Rubber contact
  // and the forefoot roll are independent so they need not repeat in lockstep.
  const heel = friction(420, 2550);
  const leather = friction(370, 1980);
  const sole = mono(.133, t =>
    .032 * strike(t, 226, 62, 2.82) + .008 * strike(t - .004, 627, 92, 1.87) +
    heel() * (.048 * Math.exp(-t * 92) + .028 * Math.exp(-Math.abs(t - .019) * 76)));
  const toe = mono(.146, t =>
    .026 * strike(t, 174, 58, 2.53) + .007 * strike(t - .013, 449, 82, 1.66) +
    leather() * (.042 * Math.exp(-t * 97) + .029 * Math.exp(-Math.abs(t - .027) * 68)));
  const impact = mono(.16, t => .1 * strike(t, 98, 40, 1.98));

  // The gate catches, slips one tooth, then settles against the film.
  const gate = friction(600, 2800);
  const projector = mono(.234, t =>
    .56 * strike(t, 253, 59, 2.17) + .24 * strike(t - .011, 977, 88, 2.23) +
    .36 * strike(t - .061, 179, 43, 2.22) + .15 * strike(t - .066, 667, 69, 3.12) +
    gate() * (.48 * Math.exp(-t * 104) + .23 * Math.exp(-Math.abs(t - .055) * 52)));
  const selector = mono(.224, t =>
    .36 * strike(t, 356, 57, 2.61) + .18 * strike(t - .005, 802, 61, 1.9) +
    .27 * strike(t - .026, 210, 47, 2.49) + .11 * strike(t - .029, 1307, 57, 1.41) +
    gate() * .38 * Math.exp(-Math.abs(t - .023) * 91));
  const latch = mono(.287, t =>
    .57 * strike(t, 122, 31, 2.29) + .23 * strike(t - .024, 364, 62, 1.49) +
    .16 * strike(t - .037, 784, 73, 1.63) + gate() * .22 * Math.exp(-t * 78));

  const paper = friction(620, 2620);
  const crease = friction(224, 1600);
  const storybook = mono(.354, t => {
    const flutter = 1 + .24 * Math.sin(tau * (54 * t - 96 * t * t));
    const edge = .47 * Math.exp(-Math.abs(t - .037) * 47) + .52 * Math.exp(-Math.abs(t - .172) * 39);
    const sheet = Math.exp(-Math.abs(t - .109) * 24);
    return paper() * edge * flutter + crease() * sheet * .74 + .31 * strike(t - .185, 257, 52, 1.84);
  });
  const voices = { air, reel, halo, glass, bass, motor, sole, toe, impact, projector, selector, latch, storybook };
  return { voices, rate, response: roomResponse(sampleRate) };
}
