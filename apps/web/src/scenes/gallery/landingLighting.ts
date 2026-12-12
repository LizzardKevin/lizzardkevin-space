import { LightGeometry, aqua, blue, gold, ice, type Point } from "./lightGeometry.ts";

function stairEdges(g: LightGeometry) {
  // Offsets are measured from the polished upper face of each Rhino tread.
  // Two short inserts leave the centre of the flight dark.
  const flights = [
    [-0.55, 35.977, -21.784, 43, -1],
    [-0.55, 28.81, 1.966, 23, -1],
    [-3.05, 21.143, 1.966, 23, 1],
    [1.95, 21.143, 1.966, 23, 1],
    [-0.55, 20.81, 1.966, 21, -1],
  ];
  for (const [x, height, start, count, slope] of flights) {
    for (let i = 0; i < count; i++) {
      const y = height + (slope * i) / 6 + 0.013;
      const z = start + i * 0.25 + (slope > 0 ? 0.036 : 0.214);
      for (const side of [-1, 1]) {
        const long = i % 6 === 0;
        g.stroke(
          [x + side * 0.96, y, z],
          [x + side * (long ? 0.57 : 0.77), y, z],
          [0, 0, long ? 0.032 : 0.022],
          long ? gold : ice,
          long ? 1.12 : 0.64,
        );
      }
    }
  }
  for (let i = 0; i < 24; i++) {
    const x = -1.55 - 0.25 * i - 0.214,
      y = 17.323 - i / 6;
    for (const side of [-1, 1]) {
      const z = 8.266 + side * 0.901;
      g.stroke([x, y, z], [x, y, z - side * 0.21], [0.028, 0, 0], i % 6 ? ice : gold, 0.84);
    }
  }
}

function portal(g: LightGeometry, x: number, y: number, z: number, width: number, height: number) {
  const main = x < 0,
    c = main ? aqua : gold;
  const half = width / 2,
    spill = 2.61;
  for (const side of [-1, 1]) {
    const a: Point = [x, y, z + side * half];
    const b: Point = [x, y + height, z + side * half];
    g.spill(a, b, [0, 0, side * 1.07], c, 0.122, 0.77);
    g.beam(a, b, [0, 0, 1], c, main ? 0.98 : 0.62, 0.31, 0.028);
    g.stroke(
      [x, y + height + 0.21, z + side * half],
      [x, y + height + 0.79, z + side * half],
      [0, 0, 0.017],
      c,
      0.61,
    );
  }
  const near = z - half,
    far = z + half;
  g.beam([x, y + height, near], [x, y + height, far], [0, 1, 0], ice, 0.72, 0.41);
  if (!main) return;
  g.spill([x, y, near], [x, y, far], [spill, 0, 0], c, 0.14, 0.7);
  for (const side of [-1, 1]) {
    const edge = z + side * 0.86;
    g.stroke([x - 0.78, y, edge], [-1.58, y, edge], [0, 0, 0.029], ice, 0.95);
  }
  for (let i = 0; i < 3; i++) {
    const a = -1.69 - i * 0.34;
    for (const s of [-1, 1]) g.stroke([a, y, z + s * 0.36], [a - 0.21, y, z], [0.058, 0, 0], ice, 1.15);
  }
}

export function landingLighting() {
  const g = new LightGeometry();
  stairEdges(g);
  // These rails are already visible at the far end of the entrance stair.
  for (const sx of [-1.51, 0.41]) {
    g.beam([sx, 29, -10.96], [sx, 29, 1.94], [1, 0, 0], aqua, 0.74, 0.54);
    g.beam([sx, 29.96, 1.95], [sx, 25.99, 7.77], [0, 1, 0], aqua, 0.76, 0.46);
  }
  portal(g, -4.033, 28.994, -5.659, 2.054, 3.035);
  portal(g, 2.933, 28.994, -5.659, 2.054, 3.035);
  portal(g, 2.933, 24.994, 16.606, 9.812, 4.03);
  portal(g, 2.933, 20.994, 0.466, 2.054, 3.035);
  // Place reflected light at the recessed screens, level with each floor.
  for (const [x, y, z, h] of [
    [3.64, 28.995, -5.659, 1],
    [3.9, 20.995, 0.466, 1],
    [3.9, 24.995, 16.606, 4.86],
  ]) {
    g.spill([x, y, z - h], [x, y, z + h], [-3.83, 0, 0], gold, 0.205, 0.96);
  }
  for (const x of [-3.99, 2.9]) {
    g.beam([x, 24.993, 8.02], [x, 24.993, 11.35], [1, 0, 0], aqua, 0.62, 0.75, 0.023);
    g.beam([x, 21.09, 1.968], [x, 25.03, 7.731], [0, 1, 0], aqua, 0.51, 0.29);
  }
  // The second-floor edge turns into the projection room beside the stage.
  g.beam([-3.97, 24.994, 11.77], [-11.02, 24.994, 11.77], [0, 0, 1], ice, 0.5, 0.48, 0.023);
  g.beam([2.88, 24.994, 21.41], [-11.02, 24.994, 21.41], [0, 0, 1], aqua, 0.49, 0.64, 0.024);
  for (const x of [-1.51, 0.41]) {
    g.beam([x, 21.08, 1.97], [x, 17.55, 7.19], [0, 1, 0], aqua, 0.64, 0.28);
    g.beam([x, 21, 1.89], [x, 21, -0.976], [1, 0, 0], ice, 0.65, 0.37, 0.027);
  }
  g.beam([-4, 21.09, -1.018], [2.9, 21.09, -1.018], [0, 1, 0], blue, 0.6, 0.8);
  g.beam([-4.032, 21.09, -1.0], [-4.032, 21.09, 1.952], [0, 1, 0], blue, 0.6, 0.8);
  g.beam([-1.58, 17.53, 9.188], [-7.54, 13.55, 9.188], [0, 1, 0], aqua, 0.63, 0.44);
  return g.build();
}
