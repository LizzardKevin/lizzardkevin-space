import { ARCHIVE_MODELS } from "./archiveInstallation.ts";
import { LightGeometry, aqua, blue, gold, ice, type Point } from "./lightGeometry.ts";

function projectionWell(g: LightGeometry, base: Point, radius: number) {
  const [x, floor, z] = base,
    y = floor + 0.017;
  const r = radius * 1.04;
  g.ellipse([x, y, z], r, r, aqua, 0.64, 0.09, 0.019);
  g.ellipse([x, y, z], r, r, blue, 0.13, 0.62);
  g.ellipse([x, y, z], r * 0.56, r * 0.56, aqua, 0.075, r * 0.58);
  // Project a fine index ring on the underside of the ceiling too.
  g.ellipse([x, 18.792, z], r * 0.85, r * 0.85, ice, 0.46, 0.18, 0.014);
  for (let i = 0; i < 96; i++) {
    const a = (i * Math.PI) / 48,
      u = Math.cos(a),
      v = Math.sin(a);
    const at = (d: number, h = 0): Point => [x + u * d, y + h, z + v * d];
    const major = i % 8 === 0;
    g.stroke(
      at(r + 0.065),
      at(r + (major ? 0.24 : 0.13)),
      [-v * 0.018, 0, u * 0.018],
      major ? gold : ice,
      major ? 1.35 : 0.52,
    );
    if (i % 2) continue;
    const h = 0.54 + 0.24 * Math.cos(4 * a + z);
    g.strip(at(0.06, 0.01), at(r * 0.86, h), [-v * 0.018, 0, u * 0.018], blue, 0.13, 0.01, 0.035);
    if (major) {
      const top = at(r * 0.85, 18.79 - y);
      g.strip(top, [top[0], top[1] - 1.07, top[2]], [-v * 0.013, 0, u * 0.013], aqua, 0.32, 0.01);
    }
  }
}

export function archiveLighting() {
  const g = new LightGeometry();
  for (const { base, radius } of ARCHIVE_MODELS) projectionWell(g, base, radius);
  // Double datum on the front face of the raised archive. Clear both stairs.
  g.beam([-12.51, 14.255, -3.766], [-1.59, 14.255, -3.766], [0, 1, 0], ice, 0.65, 0.35, 0.026);
  g.beam([-12.51, 13.36, -3.766], [-1.59, 13.36, -3.766], [0, 1, 0], blue, 0.48, 0.63, 0.019);
  for (let i = 0; i < 50; i++) {
    const x = -12.39 + i * 0.218;
    g.stroke(
      [x, 14.18, -3.766],
      [x, i % 5 === 0 ? 13.91 : 14.09, -3.766],
      [0.018, 0, 0],
      i % 5 === 0 ? gold : aqua,
      0.54,
    );
  }
  const wall = -10.76;
  g.beam([-14.55, 18.66, wall], [0.39, 18.66, wall], [0, 1, 0], blue, 0.67, 0.93, 0.027);
  g.beam([-14.55, 14.45, wall], [0.39, 14.45, wall], [0, 1, 0], aqua, 0.52, 0.77);
  for (const x of [-14.523, 0.424]) {
    g.beam([x, 18.68, -10.72], [x, 18.68, 7.1], [0, 1, 0], ice, 0.47, 0.76, 0.018);
    g.beam([x, 13.48, -2.18], [x, 13.48, 7.09], [0, 1, 0], aqua, 0.48, 0.72);
    for (let i = 0; i < 12; i++) {
      const z = -8.39 + i * 1.34;
      g.strip([x, 18.61, z], [x, 14.55, z], [0, 0, 0.152], blue, 0.125, 0.008);
      g.stroke([x, 18.55, z], [x, 17.41, z], [0, 0, 0.016], aqua, 0.46);
    }
  }
  // Architectural traces behind the long model. All lines stay on the back wall.
  for (let i = 0; i < 19; i++) {
    const at = (j: number): Point => {
      const t = j / 90,
        h = 0.33 * Math.cos(t * 9.6 + i * 0.36) + 0.43 * Math.sin(t * 6.3 + i * 0.18);
      return [-14.51 + 14.9 * t, 15.5 + i * 0.115 + h, wall + 0.012 * Math.sin(t * 8 + i)];
    };
    for (let j = 0; j < 90; j++)
      g.stroke(
        at(j),
        at(j + 1),
        [0, i % 6 ? 0.009 : 0.016, 0],
        i === 6 ? gold : i % 6 ? blue : aqua,
        i % 6 ? 0.39 : 0.84,
        0.13,
      );
  }
  for (const x of [-13.55, -0.55]) {
    for (let i = 0; i < 5; i++) {
      const p: Point = [x, 13.526 + i * 0.2, -2.211 - i * 0.4];
      for (const dir of [-1, 1])
        g.stroke([x + dir * 0.98, p[1], p[2]], [x + dir * 0.68, p[1], p[2]], [0, 0, 0.034], gold, 1.1);
    }
  }
  return g.build();
}
