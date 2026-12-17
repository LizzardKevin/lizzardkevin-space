export const count = 20000;
export function wrap(index: number, size: number) {
  return ((index % size) + size) % size;
}

export function distance(index: number, center: number, size: number) {
  return wrap(index - center + size / 2, size) - size / 2;
}

export function wheelRow(offset: number) {
  const depth = Math.abs(offset);
  return {
    scale: .47 + .53 * Math.exp(-.82 * depth),
    opacity: Math.exp(-.47 * depth),
  };
}

// Assign each point a stable neighbourhood on screen. A coarse spatial
// ordering keeps the outline coherent while individual points travel.
export function arrange(data: Int16Array, [yaw, pitch]: [number, number], aspect: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(pitch), v = Math.sin(pitch);
  const points = new Float32Array(count * 4);
  let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
  for (let i = 0; i < count; i++) {
    // Stratified sampling avoids visible stripes on photographic grids.
    const jitter = (Math.imul(i + 37, 0x9e3779b1) >>> 0) / 4294967296;
    const j = Math.floor((i + jitter) * (data.length / 4) / count) * 4;
    const x = data[j], y = data[j + 1], z = data[j + 2];
    const d = z * c - x * s;
    const px = x * c + z * s, py = y * u - d * v;
    left = Math.min(left, px);
    right = Math.max(right, px);
    low = Math.min(low, py);
    high = Math.max(high, py);
    points[4*i] = px;
    points[4*i+1] = py;
    points[4*i+2] = d * u + y * v;
    points[4*i+3] = data[j+3];
  }
  const scale = 60500 * Math.min(aspect / (right - left), 1 / (high - low));
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const k = 4*i;
    const x = Math.floor((points[k] - left) * 31 / (right - left));
    const y = Math.floor((points[k+1] - low) * 31 / (high - low));
    order[i] = ((y * 32 + (y % 2 ? 31-x : x)) << 16) | i;
    points[k] = (points[k] - (left + right) * .5) * scale;
    points[k+1] = (points[k+1] - (low + high) * .5) * scale;
    points[k+2] *= scale;
  }
  order.sort();
  const ordered = new Float32Array(points.length);
  for (let i = 0; i < count; i++) {
    const k = (order[i] & 65535) * 4;
    for (let axis = 0; axis < 4; axis++) ordered[4*i+axis] = points[k+axis];
  }
  return ordered;
}

export function interpolate(points: Float32Array, start: Float32Array, end: Float32Array, t: number) {
  if (t >= 1) return points.set(end);
  for (let i = 0; i < points.length; i += 4) {
    const phase = Math.min(1, Math.max(0, t * 1.28 - (i % 137) * .002));
    const mix = phase * phase * (3 - 2 * phase);
    const arc = mix * (1 - mix);
    const dx = end[i] - start[i], dy = end[i+1] - start[i+1];
    points[i] = start[i] + dx * mix - dy * arc;
    points[i+1] = start[i+1] + dy * mix + dx * arc + arc * ((i * 127 % 14021) - 3400);
    points[i+2] = start[i+2] + (end[i+2] - start[i+2]) * mix;
    points[i+3] = start[i+3] + (end[i+3] - start[i+3]) * mix;
  }
}
