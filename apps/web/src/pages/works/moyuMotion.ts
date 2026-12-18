import { createHarbour, seaFloor } from "../../exhibits/moyu/harbourWaves.ts";
import { views } from "../../mobile/cloudSource.ts";
import { arrange, count } from "./catalogueMotion.ts";

// PVB1 uses three samples per catalogue point. Keep the layers contiguous
// until arrange() sorts them, so no extra attribute or asset is needed.
export const moyu = {
  lamps: 13200, sea: 13600, cut: 17300, rod: 19000, line: 19170, catch: 19300, spray: 19700,
  halfWidth: 7.25, halfDepth: 3.875,
};

const { sin, cos, PI } = Math;
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

// Only the catalogue animates the fishing rig. Its rest samples belong
// to the water, so the detail and phone share the same exhibit silhouette.
function fishingPose(t: number, water: ReturnType<typeof createHarbour>) {
  const { bob, trim, roll } = water.hull;
  const baseX = 3.3 * cos(trim) - 1.37 * sin(trim);
  const up = 3.3 * sin(trim) + 1.37 * cos(trim);
  const baseY = bob + up * cos(roll) - 1.2 * sin(roll);
  const baseZ = 1.2 * cos(roll) + up * sin(roll);
  const phase = (t + 3.625) % 5;
  const cast = smooth((phase - 2.05) / .95);
  const lift = smooth(phase / 1.58) - cast;
  const bite = sin(PI * smooth((phase - 4.26) / .24)) + sin(PI * smooth((phase - 4.62) / .38));
  const bend = sin(PI * Math.min(1, phase / 1.55));
  const angle = .55 + lift * 1.19 + trim - bite * .16 + .13 * bend;
  const tipX = baseX + 3.87 * cos(angle), tipY = baseY + 3.87 * sin(angle);
  const arc = 4 * lift * (1 - lift);
  const hookX = 6.84 - 3.44 * lift + .26 * arc;
  const hookZ = 1.93 - .98 * lift;
  const hookY = (water.level(hookX, hookZ) + .08 - bite * .16) * (1 - lift)
    + (baseY + .14) * lift + 2.93 * arc;
  const fishAngle = -1.03 + .44 * arc + .19 * sin(15 * t);
  const wag = .105 * sin(21 * t);
  const size = 1 - smooth((phase - 1.2) / .36) + smooth((phase - 4.7) / .3);
  const rig = (point: number, out: Float32Array) => {
    if (point < moyu.line) {
      const u = (point - moyu.rod) / (moyu.line - moyu.rod);
      const flex = (.44 + 1.51 * bend + bite) * u * (1 - u);
      out[0] = baseX + (tipX - baseX) * u - flex * sin(angle);
      out[1] = baseY + (tipY - baseY) * u + flex * cos(angle);
      out[2] = baseZ + (1.53 - baseZ) * u;
    } else if (point < moyu.catch) {
      const u = (point - moyu.line) / (moyu.catch - moyu.line);
      out[0] = tipX + (hookX - tipX) * u + (.08 + .32 * (1 - bend)) * u * (1 - u);
      out[1] = tipY + (hookY - tipY) * u;
      out[2] = 1.53 + (hookZ - 1.53) * u;
    } else if (point < moyu.spray) {
      // Spindle, forked tail and dorsal fin. Fold the catch into the
      // float for the return cast, keeping every particle on the line.
      const u = (point - moyu.catch) / (moyu.spray - moyu.catch);
      const r = u * 713.37 % 1, w = u * 199.72 % 1;
      const body = Math.min(1, u / .7);
      const width = .165 * Math.pow(sin(PI * body), .73) * (1.31 - .58 * body);
      const x = u < .7 ? body * .92 : u < .91 ? .84 + .37 * r : .29 + .32 * r;
      const h = u < .7 ? width * cos(2 * PI * r)
        : u < .91 ? (.034 + r * .25) * (w < .5 ? -1 : 1) * (.17 + .83 * (w * 2 % 1)) : .15 + .2 * r * w;
      const d = h + x * x * wag;
      out[0] = hookX + size * (x * cos(fishAngle) - d * sin(fishAngle)) + (1 - size) * .035 * cos(2 * PI * r);
      out[1] = hookY + size * (x * sin(fishAngle) + d * cos(fishAngle)) + (1 - size) * .17 * (u - .5);
      out[2] = hookZ + size * width * .59 * sin(2 * PI * r);
    } else {
      const u = (point - moyu.spray) / (count - moyu.spray);
      const theta = 2 * PI * (u * 23.82 % 1);
      const rise = Math.max(0, Math.min(1, (phase - u * .32) / (.48 + .49 * (u * 61 % 1))));
      const spread = rise - smooth((phase - 1.36) / 2.62);
      const radius = .18 + .19 * (u * 71 % 1) + (.37 + .65 * (u * 193 % 1)) * spread;
      out[0] = 6.84 + radius * cos(theta);
      out[2] = 1.93 + radius * sin(theta);
      out[1] = water.level(out[0], out[2]) + (1.15 + 3.65 * (u * 111 % 1)) * rise * (1 - rise);
    }
  };
  return rig;
}

function foam(index: number, height: number, z: number) {
  return +(height > .17 && (index % 3 !== 0 || Math.abs(z) < 2));
}

export function createMoyuMotion(data: Int16Array, aspect: number) {
  const [yaw, pitch] = views.game_shenzhen_waters;
  const c = cos(yaw), s = sin(yaw), u = cos(pitch), v = sin(pitch);
  const layout = { order: new Uint16Array(count), scale: 1 };
  const model = arrange(data, [yaw, pitch], aspect, layout);
  const rims = new Uint8Array(count);
  const world = new Float32Array(count * 3);
  const point = new Float32Array(3);
  const water = createHarbour();
  // The cut corners fix the original units and floor after packCloud
  // normalises positions. Keep each point's fractional depth on the walls.
  const unit = 32767 / moyu.halfWidth, scale = unit * layout.scale;
  const edge = moyu.cut * 4;
  const depthRatio = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const index = layout.order[i], k = index * 4;
    const x = data[k] / unit, z = data[k+2] / unit;
    const y = (data[k+1] - data[edge+1]) / unit + seaFloor;
    world[3*i] = x;
    world[3*i+1] = y;
    world[3*i+2] = z;
    if (index < moyu.sea) {
      const windscreen = x > -3.32 && x < -1.03 && Math.abs(z) < .67 && y > 1.53 && y < 2.13;
      const stripe = y > .658 && y < .792 && Math.abs(z) > 1.5;
      rims[i] = +(index >= moyu.lamps || windscreen || stripe || (z > 2.47 && y > .2));
    } else if (index >= moyu.cut && index < moyu.rod) {
      depthRatio[i] = Math.min(1, (y - seaFloor) / (water.level(x, z) - seaFloor));
      rims[i] = +(depthRatio[i] > .98);
    } else {
      rims[i] = foam(index, y, z);
    }
  }
  const still = rims.slice();
  function apply(frame: Float32Array, seconds: number) {
    water.advance(seconds);
    if (seconds === 0) {
      frame.set(model);
      rims.set(still);
      return;
    }
    const rig = fishingPose(seconds, water);
    const { bob, trim, roll } = water.hull;
    const a = cos(trim), b = sin(trim), cr = cos(roll), sr = sin(roll);
    const cast = smooth(seconds / .54);
    for (let i = 0; i < count; i++) {
      const index = layout.order[i], k = 4*i;
      const x = world[3*i], y = world[3*i+1], z = world[3*i+2];
      let dx = 0, dy: number, dz = 0;
      if (index < moyu.sea) {
        const up = x * b + y * a;
        dx = x * (a - 1) - y * b;
        dy = bob + up * cr - z * sr - y;
        dz = z * (cr - 1) + up * sr;
      } else if (index < moyu.cut) {
        const height = water.level(x, z);
        dy = height - y;
        rims[i] = foam(index, height, z);
      } else if (index < moyu.rod) {
        dy = seaFloor + depthRatio[i] * (water.level(x, z) - seaFloor) - y;
      } else {
        rig(index + .5, point);
        dx = (point[0] - x) * cast;
        dy = (point[1] - y) * cast;
        dz = (point[2] - z) * cast;
        rims[i] = +(index >= moyu.line);
      }
      const depth = dz * c - dx * s;
      frame[k] = model[k] + (dx * c + dz * s) * scale;
      frame[k+1] = model[k+1] + (dy * u - depth * v) * scale;
      frame[k+2] = model[k+2] + (dy * v + depth * u) * scale;
      frame[k+3] = model[k+3];
    }
  }
  return { model, rims, apply };
}
