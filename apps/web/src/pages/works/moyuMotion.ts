import { views } from "../../mobile/cloudSource.ts";
import { arrange, count } from "./catalogueMotion.ts";

// PVB1 uses three samples per catalogue point. Keep the layers contiguous
// until arrange() sorts them, so no extra attribute or asset is needed.
export const moyu = {
  lamps: 10400, sea: 10800, rod: 19000, line: 19170, catch: 19300, spray: 19700,
  left: -5.0, right: 7.2,
};

const { sin, cos, PI } = Math;
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

export function swell(x: number, z: number, t: number) {
  const wave = .195 * sin(.53 * x + 1.03 * z + 1.92 * t)
    + .092 * sin(-.91 * x + 1.92 * z + 2.43 * t);
  return wave + wave * wave * .94 - .022 + .029 * sin(1.28 * x - 5.14 * z - 3.2 * t);
}

// Sample the water at the ends of the keel. The rod socket shares this
// rigid transform even as the tip bends under tension.
export function fishingPose(t: number) {
  const a = swell(-2.4, 0, t), b = swell(2.4, 0, t);
  const y = .25 * (a + b) + .5 * swell(0, 0, t);
  const tilt = Math.atan2(b - a, 4.8);
  const c = cos(tilt), s = sin(tilt);
  const baseX = 2.4 * c - .93 * s, baseY = y + 2.4 * s + .93 * c;
  // The still shows the catch in mid-air. Land, cast back out, then dip
  // the float twice before the next strike.
  const phase = (t + .625) % 5;
  const cast = smooth((phase - 2.05) / .95);
  const lift = smooth(phase / 1.58) - cast;
  const bite = sin(PI * smooth((phase - 4.26) / .24)) + sin(PI * smooth((phase - 4.62) / .38));
  const bend = sin(PI * Math.min(1, phase / 1.55));
  const angle = .55 + lift * 1.19 + tilt - bite * .16 + .13 * bend;
  const tipX = baseX + 3.48 * cos(angle), tipY = baseY + 3.48 * sin(angle);
  const arc = 4 * lift * (1 - lift);
  const hookX = 5.84 - 3.32 * lift + .26 * arc;
  const hookZ = 1.66 - .91 * lift;
  const hookY = (swell(hookX, hookZ, t) + .08 - bite * .16) * (1 - lift)
    + (baseY + .14) * lift + 2.65 * arc;
  const fishAngle = -1.03 + .44 * arc + .19 * sin(15 * t);
  const wag = .105 * sin(21 * t);
  const size = 1 - smooth((phase - 1.2) / .36) + smooth((phase - 4.7) / .3);
  const rig = (point: number, out: Float32Array) => {
    if (point < moyu.line) {
      const u = (point - moyu.rod) / (moyu.line - moyu.rod);
      const flex = (.44 + 1.51 * bend + bite) * u * (1 - u);
      out[0] = baseX + (tipX - baseX) * u - flex * sin(angle);
      out[1] = baseY + (tipY - baseY) * u + flex * cos(angle);
      out[2] = .87 + .59 * u;
    } else if (point < moyu.catch) {
      const u = (point - moyu.line) / (moyu.catch - moyu.line);
      out[0] = tipX + (hookX - tipX) * u + (.08 + .32 * (1 - bend)) * u * (1 - u);
      out[1] = tipY + (hookY - tipY) * u;
      out[2] = 1.46 + (hookZ - 1.46) * u;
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
      out[0] = 5.84 + radius * cos(theta);
      out[2] = 1.66 + radius * sin(theta);
      out[1] = swell(out[0], out[2], t) + (1.15 + 3.65 * (u * 111 % 1)) * rise * (1 - rise);
    }
  };
  return { y, tilt, rig };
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
  const rest = fishingPose(0);
  // packCloud centres the three axes independently. Recover the origin
  // from a sampled waterline point at the left bank of this patch.
  const unit = 65534 / (moyu.right - moyu.left), scale = unit * layout.scale;
  const edge = moyu.sea * 4;
  const bankY = swell(moyu.left, 0, 0);
  for (let i = 0; i < count; i++) {
    const index = layout.order[i], k = index * 4;
    world[3*i] = (data[k] - data[edge]) / unit + moyu.left;
    const y = world[3*i+1] = (data[k+1] - data[edge+1]) / unit + bankY;
    const z = world[3*i+2] = (data[k+2] - data[edge+2]) / unit;
    if (index < moyu.sea) {
      rims[i] = +(index >= moyu.lamps || y < .18 || (z > 1.485 && y > .2));
    } else if (index < moyu.rod) {
      world[3*i+1] = swell(world[3*i], world[3*i+2], 0);
      rims[i] = foam(index, world[3*i+1], z);
    } else {
      rest.rig(index + .5, point);
      world.set(point, i * 3);
      rims[i] = +(index >= moyu.line);
    }
  }
  function apply(frame: Float32Array, seconds: number) {
    const pose = fishingPose(seconds);
    const a = cos(pose.tilt - rest.tilt), b = sin(pose.tilt - rest.tilt);
    for (let i = 0; i < count; i++) {
      const index = layout.order[i], k = 4*i;
      const x = world[3*i], y = world[3*i+1], z = world[3*i+2];
      let dx = 0, dy: number, dz = 0;
      if (index < moyu.sea) {
        dx = x * (a - 1) - (y - rest.y) * b;
        dy = pose.y - rest.y + x * b + (y - rest.y) * (a - 1);
      } else if (index < moyu.rod) {
        const height = Math.fround(swell(x, z, seconds));
        dy = height - y;
        rims[i] = foam(index, height, z);
      } else {
        pose.rig(index + .5, point);
        dx = point[0] - x;
        dy = point[1] - y;
        dz = point[2] - z;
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
