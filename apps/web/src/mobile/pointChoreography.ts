const tau = Math.PI * 2;
export const holdMs = 5000;
export const flightMs = 1500;
export const turn = Math.PI / 6;

export function shuffledCycle(ids: readonly string[], last?: string, random = Math.random) {
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order.length > 1 && order[0] === last) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

// The same point follows one path through both halves of the transition.
export function fly(out: Float32Array, a: Float32Array, b: Float32Array, progress: number) {
  if (progress <= 0) return out.set(a);
  if (progress >= 1) return out.set(b);
  for (let i = 0; i < out.length; i += 4) {
    const hash = Math.imul(i + 51, 0x9e3779b1) >>> 0;
    const t = Math.max(0, Math.min(1, progress * 1.22 - .22 * (hash & 255) / 255));
    const u = t * t * (3 - 2 * t);
    const spread = 4 * u * (1 - u);
    const x = a[i] + (b[i] - a[i]) * u;
    const y = a[i+1] + (b[i+1] - a[i+1]) * u;
    const dx = ((hash >>> 8 & 255) - 127.5) * 135;
    const dy = ((hash >>> 16 & 255) - 127.5) * 112;
    out[i] = x + (dx - y * .39) * spread;
    out[i+1] = y + (dy + x * .39) * spread;
    out[i+2] = a[i+2] + (b[i+2] - a[i+2]) * u + ((hash >>> 24) - 127.5) * spread * 90;
    out[i+3] = a[i+3] + (b[i+3] - a[i+3]) * u;
  }
}

export function makeWake(length: number) {
  const offset = new Float32Array(length), velocity = new Float32Array(length);
  let x = 0, y = 0, radius = 0, remaining = 0;
  return {
    push(px: number, py: number, reach: number) { x = px; y = py; radius = reach; remaining = 1.6; },
    release() { radius = 0; },
    step(dt: number) {
      if (!radius && remaining <= 0) return;
      if (!radius) remaining -= dt;
      // Analytic critically damped spring stays stable at low refresh rates.
      const decay = Math.exp(-9 * dt);
      for (let i = 0; i < length; i++) {
        const p = offset[i], v = velocity[i], s = (v + 9 * p) * dt;
        offset[i] = (p + s) * decay;
        velocity[i] = (v - 9 * s) * decay;
      }
      return { x, y, radius, offset, velocity, dt };
    },
  };
}

export type Wake = ReturnType<ReturnType<typeof makeWake>["step"]>;

// A family of folded, continuously threaded ribbons. Parameters change only
// between poses; the vertices keep moving through the entire interpolation.
export const silkPoses = [
  [2, .42, .34, .26, 1.15], [3, .27, .47, .46, .62],
  [5, .18, .31, .5, .23], [2, .37, .52, .39, .37],
  [4, .21, .45, .23, 1.03], [1, .48, .28, .58, .85],
] as const;
export const strands = 56, samples = 240;

export function weave(out: Float32Array, pose: number, time: number, aspect: number) {
  const [folds, wave, depth, twist, pitch] = silkPoses[pose];
  const tilt = pitch + .32 * Math.sin(.42 * time);
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const scale = 23500 * Math.min(1.24, aspect);
  for (let j = 0; j < samples; j++) {
    const t = j / samples * tau;
    const a = t + time * .21;
    const cos = Math.cos(a), sin = Math.sin(a);
    const bend = folds * t + .65 * time;
    const phase = twist * Math.PI * Math.cos(bend) + .75 * Math.sin(t * 2 - time);
    const width = .24 + .08 * Math.cos(t * 3 + time);
    const r = .79 + wave * Math.cos(bend);
    const z = depth * Math.sin(bend + time * .14);
    const dr = width * Math.cos(phase), dz = width * Math.sin(phase);
    for (let k = 0; k < strands; k++) {
      const v = k / (strands - 1) * 2 - 1;
      const i = 4 * (k * samples + j);
      const radius = r + dr * v;
      const y = radius * sin, h = z + dz * v;
      out[i] = radius * cos * scale;
      out[i+1] = (y*c - h*s) * scale;
      out[i+2] = (h*c + y*s) * scale;
      out[i+3] = 13000 + 16000 * (1 - v*v);
    }
  }
}
