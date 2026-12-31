// Measure the projected samples, not the corners of their bounding box.
// The gallery contains hollow frames, thin towers and very flat sites.
export function fitVolume(
  positions: ArrayLike<number>, count: number, basis: ArrayLike<number>,
  width: number, height: number, titleTop: number, desiredScale: number,
) {
  let top = 0, bottom = 0, halfWidth = 0;
  for (let j = 0; j < count * 3; j += 3) {
    const x = positions[j], y = positions[j + 1], z = positions[j + 2];
    const dy = x * basis[1] + y * basis[4] + z * basis[7];
    const dx = x * basis[0] + y * basis[3] + z * basis[6];
    top = Math.max(top, dy);
    bottom = Math.max(bottom, -dy);
    halfWidth = Math.max(halfWidth, Math.abs(dx));
  }
  const ceiling = height * .055;
  const floor = titleTop - height * .066;
  const scale = Math.min(desiredScale, width * .46 / halfWidth, (floor - ceiling) / (top + bottom));
  const y = Math.max(ceiling + top * scale, Math.min(height * .42, floor - bottom * scale));
  return { scale, y, top, bottom, halfWidth };
}

export function onOuterMargin(x: number, y: number, width: number, height: number) {
  if (x < 0 || x >= width || y < 0 || y >= height) return false;
  return Math.min(x, width - x) < width * .16 || Math.min(y, height - y) < height * .105;
}
