export type WorkCopyBounds = { right: number; bottom: number };

// Project the sampled model at its authored rest angle, without the ground
// field. A long tower and a low ring can have identical bounding spheres.
export function workView(
  points: Float32Array,
  distance: number,
  offset: number,
  elevation: number,
  fov: number,
  width: number,
  height: number,
  copy: WorkCopyBounds,
) {
  const focal = (height * 0.5) / Math.tan((fov * Math.PI) / 360);
  const c = Math.cos(elevation),
    s = Math.sin(elevation);
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i],
      y = points[i + 1],
      z = points[i + 2];
    const projection = focal / (distance - y * s - z * c);
    const px = (x + offset) * projection,
      py = (z * s - y * c) * projection;
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }
  const stacked = width <= 900;
  const left = stacked ? width * 0.06 : Math.max(width * 0.408, copy.right - 12);
  const right = stacked ? width * 0.94 : width - Math.max(38, width * 0.079);
  const top = stacked ? Math.min(copy.bottom + 27, height * 0.64) : height * 0.124;
  const bottom = height * (stacked ? 0.95 : 0.912);
  const zoom = Math.min(1.46, (right - left) / (maxX - minX), (bottom - top) / (maxY - minY));
  // Three's view offset is the location of the cropped sensor, so it has
  // the opposite sign to the desired motion of the subject on the page.
  return {
    x: (width - left - right + (maxX + minX) * zoom) / 2,
    y: (height - top - bottom + (maxY + minY) * zoom) / 2,
    zoom,
  };
}
