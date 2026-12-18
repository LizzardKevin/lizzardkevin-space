export const count = 20000;
export const frameSpan = 60500;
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
export type CloudLayout = { order: Uint16Array; scale: number };

export function arrange(data: Int16Array, [yaw, pitch]: [number, number], aspect: number, layout?: CloudLayout) {
  const c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(pitch), v = Math.sin(pitch);
  const points = new Float32Array(count * 4);
  let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
  // Stratified sampling avoids visible stripes on photographic grids.
  const sample = (i: number) => {
    const jitter = (Math.imul(i + 37, 0x9e3779b1) >>> 0) / 4294967296;
    return Math.floor((i + jitter) * (data.length / 4) / count);
  };
  for (let i = 0; i < count; i++) {
    const j = sample(i) * 4;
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
  const scale = frameSpan * Math.min(aspect / (right - left), 1 / (high - low));
  if (layout) layout.scale = scale;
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
    if (layout) layout.order[i] = sample(k / 4);
    for (let axis = 0; axis < 4; axis++) ordered[4*i+axis] = points[k+axis];
  }
  return ordered;
}

// The 53 m Rhino model has two natural breaks above the base and below the
// canopy. Undo camera pitch to classify the actual decks, then project their
// vertical displacements back into the same sorted point order.
export function lunarSection(model: Float32Array, pitch: number) {
  const c = Math.cos(pitch), s = Math.sin(pitch);
  const lifts = new Float32Array(model.length / 4);
  const rims = new Uint8Array(lifts.length);
  let bottom = Infinity, top = -Infinity;
  for (let i = 0; i < lifts.length; i++) {
    const y = model[4*i+1] * c + model[4*i+2] * s;
    lifts[i] = y;
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  const unit = (top - bottom) / 53;
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < lifts.length; i++) {
    const metres = (lifts[i] - bottom) / unit;
    lifts[i] = unit * (metres < 11 ? -25 : metres < 29 ? 0 : 28);
    const y = model[4*i+1] + lifts[i] * c;
    low = Math.min(low, y);
    high = Math.max(high, y);
    if (Math.abs(metres - 18.6) < .1 || Math.abs(metres - 34.7) < .1 || Math.abs(metres - 10.15) < .08) rims[i] = 1;
  }
  const fit = Math.min(1, frameSpan / (high - low));
  return {
    rims,
    apply(frame: Float32Array, open: number) {
      const scale = 1 + open * (fit - 1);
      for (let i = 0; i < lifts.length; i++) {
        const j = i * 4, shift = lifts[i] * open;
        frame[j] = model[j] * scale;
        frame[j+1] = (model[j+1] + shift * c) * scale;
        frame[j+2] = (model[j+2] + shift * s) * scale;
        frame[j+3] = model[j+3];
      }
    },
  };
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
