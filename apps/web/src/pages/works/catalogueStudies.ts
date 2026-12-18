import { views } from "../../mobile/cloudSource.ts";
import { arrange, count, frameSpan, lunarSection } from "./catalogueMotion.ts";

export type Study = {
  model: Float32Array;
  rims: Uint8Array;
  apply: (frame: Float32Array, open: number, seconds: number) => void;
  continuous?: boolean;
};

// Work in the original XYZ axes, before the catalogue camera is applied.
// A unit spans the longest dimension of the packed model. Keep the order of
// the particles fixed when scrubbing the assembly or interrupting a flight.
type Part = [dx: number, dy: number, dz: number, blue: boolean, delay: number];
type Plan = (x: number, y: number, z: number, source: number) => Part;
const near = (a: number, b: number, radius: number) => Math.abs(a - b) < radius;

const plans: Record<string, Plan> = {
  arch_treehabitat(x, y, z, source) {
    // Garden podium, transfer floors and the fork surrounding the lift core.
    const lateral = (x - .506) * .825 + (z - .476) * .565;
    if (source >= .67) return [0, 0, 0, near(y, .268, .005) || near(y, .477, .003) || near(y, .695, .003), 0];
    if (y < .266) return [0, -.052, 0, near(y, .231, .005), .19];
    const wing = Math.sign(lateral), crown = y > .695;
    const gap = wing * (crown ? .14 : .119);
    return [gap * .825, (crown ? .105 : .03) + wing * .018, gap * .565,
      near(y, .477, .007) || near(y, .695, .007) || near(y, .932, .004), crown ? .14 : .025];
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
  arch_sovereignty_of_voices(_x, y, z) {
    // Lift the public ground plane to expose the theatre cuts beneath it.
    if (y > .501) return [0, .18, -.035, near(y, .516, .0015), 0];
    if (y > .466) return [0, .018, 0, near(y, .478, .001), .12];
    return [0, -.137, .026, near(y, .462, .001) && z > .42, .24];
  },
  arch_antarctic_station(_x, y, z) {
    // A longitudinal section in five steps along the station spine.
    const bay = z < .185 ? 0 : z < .36 ? 1 : z < .56 ? 2 : z < .775 ? 3 : 4;
    const offset = bay - 2;
    return [0, -offset * .052 + (y > .525 ? .059 : 0), offset * .04,
      near(y, .506, .0014) || near(y, .521, .001), bay * .065];
  },
  arch_mongolia_new_city(x, y, z) {
    // Lift the city from the site, then draw apart the twin towers.
    if (y < .349) return [0, -.104, 0, near(y, .342, .0014), .17];
    if (y < .472) return [0, 0, 0, near(y, .375, .002), .1];
    const side = x < .176 ? -1 : 1;
    return [.062 * side, .105, -.025 * side, y > .629, z * .24];
  },
  arch_the_home_alive(x, y, z) {
    // Translate along the frame's diagonal rails, not the screen axes.
    if (y > .798) return [0, .24, 0, near(y, .856, .007), 0];
    const side = x + z > 1 ? 1 : -1;
    if (y > .47) return [.14 * side, .059, .14 * side, near(y, .483, .004), .12];
    if (y < .25) return [0, -.119, 0, near(y, .22, .002) && side < 0, .22];
    return [-.078 * side, 0, -.078 * side, near(y, .439, .002), .18];
  },
  arch_waterfront_complex(_x, y) {
    const pier = y < .309;
    if (pier) return [0, -.095, 0, near(y, .301, .0015), .18];
    if (y < .357) return [.035, -.013, 0, near(y, .332, .0015), .1];
    return [0, .073, 0, false, 0];
  },
  arch_sky_village(x, y, z) {
    const lane = Math.max(-2, Math.min(2, Math.round((x - z) * 2.85)));
    if (y < .435) return [0, -.094, 0, near(y, .410, .002), .2];
    const roof = y > .593;
    return [lane * .046, roof ? .15 : .025, -lane * .046,
      near(y, .457, .002) || near(y, .575, .002), (lane + 2) * .052];
  },
  game_detective_study(x, y, z) {
    // Pull the bookcase back, bring the desk forward, isolate the evidence.
    if (z < .29) return [0, .08, -.155, near(y, .617, .004), .06];
    if (x < .12 || x > .87) return [Math.sign(x - .5) * .1, 0, 0, y > .66, .12];
    const clue = y > .4 && z > .46;
    return [0, clue ? .186 : -.042, .107, clue, clue ? .27 : 0];
  },
  photo_nyc_storybook(x, y) {
    // The two leaves of a spread meet in a recessed, blue-threaded spine.
    const leaf = x - .5;
    const edge = Math.abs(leaf);
    return [-leaf * .1, edge * .29 - (y - .5) * (.24 - edge * .2), edge * .56,
      edge < .009 || (y < .046 && y > .038), edge * .45];
  },
  arch_storyline_studio(x, y, z) {
    const strip = Math.floor(Math.min(2, x * 3)) - 1;
    return [strip * .047, strip * .085, strip * .064 + (y - .5) * .11,
      near(x, .333, .005) || near(x, .667, .005) || (z < .47 && near(y, .49, .006)), (strip + 1) * .095];
  },
};

export function createStudy(id: string, data: Int16Array, aspect: number): Study {
  const view = views[id] ?? [0, 0];
  const layout = { order: new Uint16Array(count), scale: 1 };
  const model = arrange(data, view, aspect, layout);
  if (id === "arch_lunar_station") return { model, ...lunarSection(model, view[1]) };
  const plan = plans[id];
  const rims = new Uint8Array(count);
  const [yaw, pitch] = view;
  const c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(pitch), v = Math.sin(pitch);
  const unit = layout.scale * 65534;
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
      if (radius > .024 && radius < .219 && Math.abs(axial) < .014 && (radius > .179 || y > .37)) {
        wheel.push(k, along * unit, height * unit);
        offsets[k] = 0;
        offsets[k+1] = .073 * unit * u;
        offsets[k+2] = .073 * unit * v;
        offsets[k+3] = 0;
        rims[i] = Number(radius > .198);
      }
    }
    const px = model[k] + offsets[k], py = model[k+1] + offsets[k+1];
    left = Math.min(left, px);
    right = Math.max(right, px);
    low = Math.min(low, py);
    high = Math.max(high, py);
  }
  const fit = Math.min(frameSpan * aspect / (right-left), frameSpan / (high-low));
  return {
    model, rims,
    continuous: !!wheel,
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
