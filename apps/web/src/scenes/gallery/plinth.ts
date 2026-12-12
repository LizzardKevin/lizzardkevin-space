import { BufferAttribute, Vector3, type BufferGeometry, type Matrix4 } from "three";

// The original Rhino scene contains three fixed pedestals and four faces
// of the turntable. The moving faces point in different directions at rest.
const pads: Record<string, readonly [number, number, number]> = {
  ARCH_WALL_PLASTER_WHITE_002: [0, 1, 0],
  ARCH_WALL_PLASTER_WHITE_003: [0, 1, 0],
  ARCH_WALL_PLASTER_WHITE_024: [0, 1, 0],
  ARCH_SELECTOR_PLATFORM_A_001: [0, 1, 0],
  ARCH_SELECTOR_PLATFORM_B_001: [0, 0, -1],
  ARCH_SELECTOR_PLATFORM_C_001: [0, -1, 0],
  ARCH_SELECTOR_PLATFORM_D_001: [0, 0, 1],
};

export function isPlinth(name: string) {
  return Object.hasOwn(pads, name);
}

// Store distances in metres. The reveal stays attached to the moving piece
// throughout the quarter turn and has the same width on both low and tall bases.
export function markPlinth(geometry: BufferGeometry, name?: string, world?: Matrix4) {
  if (geometry.hasAttribute("plinthProfile")) return geometry;
  const axis = name ? new Vector3(...pads[name]) : new Vector3(0, 1, 0);
  const pos = geometry.attributes.position;
  const heights = new Float32Array(pos.count * 2),
    v = new Vector3();
  let high = -Infinity,
    low = Infinity;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (world) v.applyMatrix4(world);
    const value = v.dot(axis);
    high = Math.max(high, value);
    low = Math.min(low, value);
    heights[i * 2] = value;
  }
  if (name?.startsWith("ARCH_SELECTOR_")) low = high - 0.25;
  for (let i = 0; i < pos.count; i++) {
    const level = heights[i * 2];
    heights[i * 2] = high - level;
    heights[i * 2 + 1] = level - low;
  }
  geometry.setAttribute("plinthProfile", new BufferAttribute(heights, 2));
  return geometry;
}
