import type { Wake } from "./pointChoreography.ts";

export function resizeCloudImage(
  context: CanvasRenderingContext2D, previous: ImageData | undefined, width: number, height: number,
) {
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
  if (previous?.width === w && previous.height === h) return previous;
  context.canvas.width = w;
  context.canvas.height = h;
  return context.createImageData(w, h);
}

export function paintCover(image: ImageData, points: Float32Array, angle: number,
  aspect: number, ink: number, pixels: Uint32Array, wake?: Wake) {
  const { width, height } = image;
  const fit = Math.min(width * Math.max(1, 1 / aspect), height * Math.max(1, aspect)) / 68500;
  const c = Math.cos(angle), s = Math.sin(angle);
  const dark = (ink & 255) > 127;
  pixels.fill(0);
  for (let i = 0; i < points.length; i += 4) {
    let x = width * .5 + (points[i] * c + points[i+2] * s) * fit;
    let y = height * .5 - points[i+1] * fit;
    if (wake) {
      const j = i / 2;
      x += wake.offset[j];
      y += wake.offset[j+1];
      const dx = x - wake.x, dy = y - wake.y;
      const square = dx * dx + dy * dy;
      if (square < wake.radius * wake.radius) {
        const d = Math.sqrt(square);
        const impulse = (wake.radius - d) ** 2 * 520 * wake.dt / (wake.radius * (d + 1));
        wake.velocity[j] += (dx - dy * .35) * impulse;
        wake.velocity[j + 1] += (dy + dx * .35) * impulse;
      }
    }
    if (x < 1 || x >= width - 2 || y < 1 || y >= height - 2) continue;
    const tone = points[i+3] / 32767;
    const alpha = Math.min(255, (dark ? tone : 1 - tone) * 308);
    if (alpha < 7) continue;
    const cell = (y | 0) * width + (x | 0);
    const fx = x % 1, fy = y % 1;
    for (let row = -1; row <= 2; row++) {
      const dy = row - fy;
      for (let column = -1; column <= 2; column++) {
        const dx = column - fx;
        const weight = 1.38 - .58 * (dx*dx + dy*dy);
        const opacity = Math.min(1, weight) * alpha;
        const target = cell + row * width + column;
        if (opacity > (pixels[target] >>> 24)) pixels[target] = ink | (opacity << 24);
      }
    }
  }
}
