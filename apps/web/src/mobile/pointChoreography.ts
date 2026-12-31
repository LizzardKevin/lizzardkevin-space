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
