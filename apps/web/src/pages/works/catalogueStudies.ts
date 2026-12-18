import { views } from "../../mobile/cloudSource.ts";
import { arrange, count, frameSpan, lunarSection } from "./catalogueMotion.ts";

export type Study = {
  model: Float32Array;
  rims: Uint8Array;
  apply: (frame: Float32Array, open: number, seconds: number) => void;
  continuous?: boolean;
  fixed?: boolean;
};

// Work in the original XYZ axes, before the catalogue camera is applied.
// A unit spans the longest dimension of the packed model. Keep the order of
// the particles fixed when scrubbing the assembly or interrupting a flight.
type Part = [dx: number, dy: number, dz: number, blue: boolean, delay: number];
type Plan = (x: number, y: number, z: number, source: number) => Part;
const near = (a: number, b: number, radius: number) => Math.abs(a - b) < radius;

const plans: Record<string, Plan> = {
  arch_treehabitat(x, y, z, source) {
    // The source shells MODEL_GLASS_001/002/004 meet at a common
    // transfer deck (25.06 m). The core and supporting roots stay put.
    const dx = x - .504, dz = z - .477;
    if (source >= .67 || y < .338 || dx*dx + dz*dz < .00024)
      return [0, 0, 0, source >= .67 && source < .9 && y > .338, 0];
    if (-dz > .57735 * Math.abs(dx)) return [0, 0, -.252, near(y, .695, .004), 0];
    const radius = dx < 0 ? .226 : .167;
    return [Math.sign(dx) * radius * .8660254, 0, radius / 2, near(y, .695, .004), 0];
  },
  arch_uabb_exhibit(x, y, z) {
    // Separate the market plan, shop plinths, shop models and index wall.
    if (z > .93 && y > .34) return [0, .14, .045, y > .638, .2];
    if (y < .337) return [0, -.108, 0, near(y, .325, .00018) && x < .15, .16];
    if (y < .516) return [0, -.038, 0, y > .505, .1];
    return [0, .073, 0, near(y, .52, .006), x * .24];
  },
  arch_3d_printing_architecture(_x, y) {
    // Separate the printed courses in construction order.
    const level = y < .455 ? 0 : y < .517 ? 1 : y < .593 ? 2 : 3;
    return [0, [-.126, -.025, .062, .169][level], 0,
      near(y, .483, .002) || near(y, .562, .002) || near(y, .64, .002), level * .09];
  },
  arch_sovereignty_of_voices(_x, _y, _z, source) {
    // Sampling order in bake-architecture-clouds: site, theatres, walkable
    // roof, landscape, columns, ramps and glass. Lift only the roof garden.
    const layer = source * 105;
    if (layer >= 41 && layer < 78) return [0, .155, 0, layer >= 71, 0];
    return [0, 0, 0, false, 0];
  },
  arch_the_home_alive(x, y, z) {
    // Translate along the frame's diagonal rails, not the screen axes.
    if (y > .798) return [0, .24, 0, near(y, .856, .007), 0];
    const side = x + z > 1 ? 1 : -1;
    if (y > .47) return [.14 * side, .059, .14 * side, near(y, .483, .004), .12];
    if (y < .25) return [0, -.119, 0, near(y, .22, .002) && side < 0, .22];
    return [-.078 * side, 0, -.078 * side, near(y, .439, .002), .18];
  },
  arch_waterfront_complex() { return [0, 0, 0, false, 0]; },
};

export function createStudy(id: string, data: Int16Array, aspect: number): Study {
  // Look between two shells so all three arms read separately in projection.
  const view: [number, number] = id === "arch_treehabitat" ? [.286, .29] : views[id] ?? [0, 0];
  const layout = { order: new Uint16Array(count), scale: 1 };
  const model = arrange(data, view, aspect, layout);
  if (id === "arch_lunar_station") return { model, ...lunarSection(model, view[1]) };
  const plan = plans[id];
  const rims = new Uint8Array(count);
  if (!plan) {
    // Photographs, continuous envelopes and landscapes keep their silhouette.
    for (let i = 0; i < count; i++) {
      const j = layout.order[i] * 4;
      const y = data[j+1] / 65534 + .5;
      rims[i] = Number(id === "arch_antarctic_station" ? layout.order[i] < count * 28/140 :
        id === "arch_mongolia_new_city" ? y > .629 :
        id === "arch_sky_village" ? near(y, .457, .002) || near(y, .575, .002) :
        data[j+3] > 27600 && (i % 13 === 0));
    }
    return { model, rims, fixed: true, apply(frame) { frame.set(model); } };
  }
  const [yaw, pitch] = view;
  const c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(pitch), v = Math.sin(pitch);
  const unit = layout.scale * 65534 * (id === "arch_treehabitat" ? Math.min(1.32, aspect * 1.85) : 1);
  const offsets = new Float32Array(model.length);
  // The wheel's plane is oblique to the site. Only move points on the
  // rotating rim and spokes. The supporting A-frame stays attached to the hub.
  const wheel = id === "arch_waterfront_complex" ? [] as number[] : null;
  let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
  for (let i = 0; i < count; i++) {
    const k = i * 4, j = layout.order[i] * 4;
    const x = data[j] / 65534 + .5, y = data[j+1] / 65534 + .5, z = data[j+2] / 65534 + .5;
    const [dx, dy, dz, accent, delay] = plan(x, y, z, layout.order[i] / count);
    const depth = dz*c - dx*s;
    offsets[k] = (dx*c + dz*s) * unit;
    offsets[k+1] = (dy*u - depth*v) * unit;
    offsets[k+2] = (dy*v + depth*u) * unit;
    offsets[k+3] = delay;
    rims[i] = Number(accent);
    if (wheel) {
      const along = (x - .315) * .9133 + (z - .409) * .4072;
      const axial = (z - .409) * .9133 - (x - .315) * .4072;
      const height = y - .539, radius = Math.hypot(along, height);
      if (radius > .024 && radius < .219 && Math.abs(axial) < (radius > .18 ? .025 : .009) && (radius > .179 || y > .37)) {
        wheel.push(k, along * unit, height * unit);
        rims[i] = Number(radius > .198);
      }
    }
    const px = model[k] + offsets[k], py = model[k+1] + offsets[k+1];
    left = Math.min(left, px);
    right = Math.max(right, px);
    low = Math.min(low, py);
    high = Math.max(high, py);
  }
  const fit = wheel || id === "arch_treehabitat" ? 1 : Math.min(frameSpan * aspect / (right-left), frameSpan / (high-low));
  return {
    model, rims,
    continuous: !!wheel, fixed: !!wheel,
    apply(frame, open, seconds) {
      if (!open && (!wheel || !seconds)) { frame.set(model); return; }
      const scale = 1 + open * (fit - 1);
      for (let k = 0; k < model.length; k += 4) {
        const delay = offsets[k+3];
        const progress = Math.max(0, (open - delay) / (1 - delay));
        frame[k] = (model[k] + offsets[k] * progress) * scale;
        frame[k+1] = (model[k+1] + offsets[k+1] * progress) * scale;
        frame[k+2] = (model[k+2] + offsets[k+2] * progress) * scale;
        frame[k+3] = model[k+3];
      }
      if (wheel) {
        const a = Math.cos(seconds * .18) - 1, b = Math.sin(seconds * .18);
        for (let i = 0; i < wheel.length; i += 3) {
          const k = wheel[i], x = wheel[i+1], y = wheel[i+2];
          const horizontal = (x*a - y*b) * scale, rise = (x*b + y*a) * scale;
          const depth = (.4072*c - .9133*s) * horizontal;
          frame[k] += (.9133*c + .4072*s) * horizontal;
          frame[k+1] += rise*u - depth*v;
          frame[k+2] += rise*v + depth*u;
        }
      }
    },
  };
}
