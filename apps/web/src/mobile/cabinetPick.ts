import { cabinetTarget } from "./turntableFrames.ts";

type Pose = {
  axis: number[]; right: number[]; up: number[]; frame: number[]; distance: number;
};

// meshopt has already ordered nearby triangles together. Bound short runs of
// one rigid part, so a tap only visits triangles along the visible ray.
function pickBlocks(xyz: Int16Array, indices: Uint32Array, slots: Uint8Array, opaque: number) {
  const blocks = [];
  for (let first = 0; first < indices.length;) {
    const slot = slots[indices[first]];
    let end = first;
    let x0 = 32767, y0 = 32767, z0 = 32767, x1 = -32768, y1 = -32768, z1 = -32768;
    while (end < indices.length && end - first < 192 && slots[indices[end]] === slot) {
      const i = indices[end++] * 8;
      const x = xyz[i], y = xyz[i+1], z = xyz[i+2];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    }
    // The screen is behind its glass. Keep solid occluders and the clear
    // sleeves themselves, never the shadow, glass or reflection passes.
    if (first < opaque || slot) blocks.push({ first, end: slot ? end : Math.min(end, opaque), slot, x0, x1, y0, y1, z0, z1 });
    first = end;
  }
  return blocks;
}

// Invert the exact displayed vertex shader, including drawer framing, lens
// shift and the current spring height. All distances below use packed units.
export function makeCabinetPick(vertices: Uint8Array, faces: Uint8Array, slots: Uint8Array, opaque: number) {
  const xyz = new Int16Array(vertices.buffer, vertices.byteOffset, vertices.byteLength / 2);
  const indices = new Uint32Array(faces.buffer, faces.byteOffset, faces.byteLength / 4);
  let blocks: ReturnType<typeof pickBlocks>;
  return function pick(pose: Pose, raised: Float32Array, x: number, y: number, highlight = "") {
    blocks ??= pickBlocks(xyz, indices, slots, opaque);
    const { axis, up, right, frame, distance } = pose;
    const u = (2*x - 1 - frame[2])/frame[0], v = (1 - 2*y - frame[3])/frame[1];
    const ox = (.135 + distance*axis[0])*36000;
    const oy = (.23 + distance*axis[1])*36000;
    const oz = (-.057 + distance*axis[2])*36000;
    const dx = u*right[0] + v*up[0] - axis[0];
    const dy = u*right[1] + v*up[1] - axis[1];
    const dz = u*right[2] + v*up[2] - axis[2];
    const ix = 1/(dx || Number.EPSILON), iy = 1/(dy || Number.EPSILON), iz = 1/(dz || Number.EPSILON);
    let nearest = Infinity, target = 0;
    for (const { first, end, slot, x0, x1, y0, y1, z0, z1 } of blocks) {
      const lift = raised[slot] || 0;
      const ry = oy - lift * (slot < 7 ? 864 : 576);
      const rz = oz - lift * (slot < 7 ? 396 : 72);
      const near = Math.max(((ix > 0 ? x0 : x1)-ox)*ix, ((iy > 0 ? y0 : y1)-ry)*iy, ((iz > 0 ? z0 : z1)-rz)*iz);
      const far = Math.min(((ix > 0 ? x1 : x0)-ox)*ix, ((iy > 0 ? y1 : y0)-ry)*iy, ((iz > 0 ? z1 : z0)-rz)*iz);
      if (near > far || near >= nearest || far < 0) continue;

      // Double-sided ray / triangle intersection. A nearer solid with slot
      // zero cancels a hit behind it, even when the latter was visited first.
      for (let i = first; i < end; i += 3) {
        const a = indices[i]*8, b = indices[i+1]*8, c = indices[i+2]*8;
        const ax = xyz[a], ay = xyz[a+1], az = xyz[a+2];
        const bx = xyz[b]-ax, by = xyz[b+1]-ay, bz = xyz[b+2]-az;
        const cx = xyz[c]-ax, cy = xyz[c+1]-ay, cz = xyz[c+2]-az;
        const px = dy*cz-dz*cy, py = dz*cx-dx*cz, pz = dx*cy-dy*cx;
        const det = bx*px + by*py + bz*pz;
        if (!det) continue;
        const tx = ox-ax, ty = ry-ay, tz = rz-az;
        const s = (tx*px + ty*py + tz*pz)/det;
        if (s < 0 || s > 1) continue;
        const qx = ty*bz-tz*by, qy = tz*bx-tx*bz, qz = tx*by-ty*bx;
        const t = (dx*qx + dy*qy + dz*qz)/det;
        if (t < 0 || s+t > 1) continue;
        const depth = (cx*qx + cy*qy + cz*qz)/det;
        if (depth > 0 && depth < nearest) { nearest = depth; target = slot; }
      }
    }
    return cabinetTarget(target, highlight);
  };
}
