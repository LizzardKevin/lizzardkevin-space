import type { Wake } from "./pointChoreography.ts";

type Mode = "model" | "portrait" | "photograph" | "morph";
const cap = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));

// ResizeObserver also runs after the initial measurement. Assigning the
// same canvas width again would clear the frame and rebuild the projection.
export function resizeCloudImage(
  context: CanvasRenderingContext2D, previous: ImageData | undefined, width: number, height: number,
) {
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
  if (previous?.width === w && previous.height === h) return previous;
  context.canvas.width = w;
  context.canvas.height = h;
  return context.createImageData(w, h);
}

// Fractional point positions keep small bright dots from flickering as the
// model rotates. Only visit the pixels touched by a dot, at most 4 x 4.
function dotBrush(radius: number, width: number) {
  const offsets: number[] = [],
    weights: number[] = [],
    start: number[] = [];
  for (let phase = 0; phase < 64; phase++) {
    start.push(weights.length);
    const dx = ((phase & 7) + 0.5) * 0.125,
      dy = ((phase >> 3) + 0.5) * 0.125;
    for (let j = -1; j <= 2; j++)
      for (let i = -1; i <= 2; i++) {
        const distance = Math.hypot(i + 0.5 - dx, j + 0.5 - dy);
        const amount = cap(radius + 0.52 - distance, 0, 1);
        if (amount <= 0.015) continue;
        offsets.push(j * width + i);
        weights.push(amount);
      }
  }
  start.push(weights.length);
  return {
    offsets: new Int32Array(offsets),
    weights: new Float32Array(weights),
    start: new Uint16Array(start),
  };
}

export function createProjection(
  points: Int16Array | Float32Array,
  w: number,
  h: number,
  azimuth: number,
  pitch: number,
  mode: Mode,
  { catalogue = false, centreY = .5 } = {},
) {
  const projected = new Float32Array(points.length);
  const photo = mode === "photograph",
    model = mode === "model" || mode === "morph";
  const columns = Math.ceil(w / 5);
  const depthGrid = model ? new Float32Array(columns * Math.ceil(h / 5)) : null;
  const u = Math.cos(pitch),
    v = Math.sin(pitch);
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  // The catalogue interpolates in camera space. Keep its frame fixed so
  // the image cannot zoom in on itself while points cross paths.
  if (mode === "morph") {
    bottom = 32767;
    right = bottom * w / h;
    top = -bottom;
    left = -right;
  } else for (const delta of [-0.185, 0, 0.185]) {
    const a = azimuth + delta,
      c = Math.cos(a),
      s = Math.sin(a);
    for (let i = 0; i < points.length; i += 4) {
      const x = points[i],
        y = points[i + 1],
        z = points[i + 2];
      const px = x * c + z * s,
        py = (z * c - x * s) * v - y * u;
      left = Math.min(left, px);
      right = Math.max(right, px);
      top = Math.min(top, py);
      bottom = Math.max(bottom, py);
    }
  }
  const fit = 0.938 * Math.min(w / (right - left), h / (bottom - top));
  const fullWidth = fit * (right - left),
    fullHeight = fit * (bottom - top);
  const step = Math.sqrt((fullWidth * fullHeight) / (points.length / 4));
  // A full-viewport preview should gain space between samples, not larger discs.
  const radius = catalogue ? .76
    : photo ? cap(step * 0.56, 0.8, 1.82) : cap((fullWidth + fullHeight) / 945, 0.74, 1.46);
  const { offsets, weights, start } = dotBrush(radius, w);
  // Lift subpixel coverage once, without expanding the footprint or adding samples.
  if (catalogue) {
    for (let i = 0; i < weights.length; i++) weights[i] = Math.sqrt(weights[i]);
  }
  const midX = (right + left) * 0.5,
    midY = (bottom + top) * 0.5;
  const halfFrame = catalogue ? .49 : .472;
  const padX = w * halfFrame, padY = h * halfFrame;
  const centreX = w * (catalogue && w > h ? .55 : .5);

  return function paint(
    pixels: Uint32Array,
    angle: number,
    progress: number,
    ink: number,
    accent: number,
    flat = 0,
    wake?: Wake,
    rims?: Uint8Array,
  ) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const onDark = (ink & 255) > 127;
    const rise = 1 - progress * 1.36;
    const drift = progress < 1;
    let xmin = Infinity,
      xmax = -Infinity,
      ymin = Infinity,
      ymax = -Infinity;
    for (let i = 0; i < points.length; i += 4) {
      const x = points[i],
        y = points[i + 1],
        z = points[i + 2];
      const d = z * c - x * s;
      const px = x * c + z * s,
        py = d * v - y * u;
      xmin = Math.min(xmin, px);
      xmax = Math.max(xmax, px);
      ymin = Math.min(ymin, py);
      ymax = Math.max(ymax, py);
      projected[i] = px;
      projected[i + 1] = py;
      projected[i + 2] = (d * u + y * v) / 32767;
      projected[i + 3] = drift ? Math.max(0, rise + (y + 32767) * 0.000005) : 0;
    }
    // Honour the composition at rest. Longer diagonals need a little more
    // room during a full turn, especially in a portrait viewport.
    // Keep a stable scale through the flight. Covers retain more breathing room
    // than models, and a turning silhouette never loses its outermost points.
    const framing = catalogue ? fit * (1.125 - .075 * flat) : fit;
    // Apply the inset after fitting so rotation and wide covers keep the same margin.
    const fitted = Math.min(framing, (2 * padX) / (xmax - xmin), (2 * padY) / (ymax - ymin));
    const scale = catalogue ? fitted * .85 : fitted;
    const cx = centreX - (catalogue ? (xmin + xmax) / 2 : cap(midX, xmax - padX / scale, xmin + padX / scale)) * scale;
    // On phones the tab bar takes up part of the viewport. Shift short works
    // towards screen centre only as far as the available headroom permits.
    const shift = catalogue ? cap((centreY - .5) * h, (ymax - ymin) * scale / 2 - padY, 0) : 0;
    const cy = h * .5 + shift - (catalogue ? (ymin + ymax) / 2 : cap(midY, ymax - padY / scale, ymin + padY / scale)) * scale;
    depthGrid?.fill(-2);
    for (let i = 0; i < projected.length; i += 4) {
      const scatter = projected[i + 3] ** 2;
      let x = cx + projected[i] * scale + (drift ? scatter * (((i * 79) % 181) - 90) : 0);
      let y = cy + projected[i + 1] * scale + scatter * h * 0.42;
      if (wake) {
        const j = i / 2;
        const dx = x + wake.offset[j] - wake.x, dy = y + wake.offset[j + 1] - wake.y;
        const d2 = dx*dx + dy*dy;
        if (d2 < wake.radius * wake.radius) {
          const d = Math.sqrt(d2);
          // Stable variation keeps a mouse sweep from pushing the whole cloud into a hard ring.
          const response = catalogue ? .04 + ((i * .154508497) % 1) ** 2 : 1;
          const impulse = (wake.radius - d) ** 2 * 520 * wake.dt * response / (wake.radius * (d + 1));
          wake.velocity[j] += (dx - dy * .35) * impulse;
          wake.velocity[j + 1] += (dy + dx * .35) * impulse;
        }
        x += wake.offset[j];
        y += wake.offset[j + 1];
      }
      projected[i] = x;
      projected[i + 1] = y;
      if (depthGrid && x >= 0 && x < w && y >= 0 && y < h) {
        const cell = Math.floor(y / 5) * columns + Math.floor(x / 5);
        depthGrid[cell] = Math.max(depthGrid[cell], projected[i + 2]);
      }
    }
    pixels.fill(0);
    for (let i = 0; i < points.length; i += 4) {
      const px = projected[i],
        py = projected[i + 1],
        x = px | 0,
        y = py | 0;
      if (x < 1 || x >= w - 2 || y < 1 || y >= h - 2) continue;
      const front = projected[i + 2],
        tone = points[i + 3] / 32767;
      let strength: number;
      if (depthGrid) {
        const gap = depthGrid[Math.floor(y / 5) * columns + Math.floor(x / 5)] - front;
        const surface = Math.max(0.055, 1 - gap * 4.45);
        const light = onDark ? 0.42 + 0.65 * tone : 1.35 - 0.66 * tone;
        strength = light * surface * (0.91 + front * 0.37);
        if (flat) strength += ((onDark ? tone : 1 - tone) * 1.15 - strength) * flat;
      } else if (photo) {
        strength = (onDark ? tone : 1 - tone) * 1.16;
      } else {
        strength = tone * 1.1;
      }
      // Colour belongs to the sample, so the marked points turn with the model.
      const marking = rims ? rims[i / 4] : model && flat < 0.5 && i % 19 === 0;
      const color = marking ? accent : ink;
      const alpha = Math.min(255, (1 - projected[i + 3]) * strength * (marking ? 338 : 287));
      if (alpha <= 6) continue;
      const cell = y * w + x;
      const phase = (((py - y) * 8) | 0) * 8 + (((px - x) * 8) | 0);
      const end = start[phase + 1];
      for (let k = start[phase]; k < end; k++) {
        const idx = cell + offsets[k],
          a = alpha * weights[k];
        if (a > pixels[idx] >>> 24) pixels[idx] = color | (a << 24);
      }
    }
  };
}
