import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";

export type Point = [number, number, number];
export const aqua = new Color("#4cead9");
export const ice = new Color("#adf9ff");
export const gold = new Color("#ff9757");
export const blue = new Color("#489bfe");
export const paper = new Color("#fff1d8");

// Inner and outer edges share a draw. Intensity tapers in linear light, so
// luminous cores, penumbrae and reflected light can use the same material.
export class LightGeometry {
  private positions: number[] = [];
  private colors: number[] = [];
  private motion: number[] = [];
  private indices: number[] = [];

  strip(a: Point, b: Point, across: Point, c: Color, first: number, last = first, drift = 0) {
    const start = this.positions.length / 3;
    for (const p of [a, b]) {
      this.positions.push(...p, p[0] + across[0], p[1] + across[1], p[2] + across[2]);
      for (const intensity of [first, last]) {
        this.colors.push(c.r * intensity, c.g * intensity, c.b * intensity);
        this.motion.push(drift);
      }
    }
    this.indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  }

  // A soft falloff down the length of the fixture and around its ends.
  // The edge widens as the light travels away from the source.
  spill(a: Point, b: Point, across: Point, c: Color, power: number, spread: number) {
    const edge = new Vector3(...b).sub(new Vector3(...a));
    const length = edge.length();
    edge.normalize();
    const offsets = [-1, -0.5, 0, 0.45];
    for (let row = 0; row <= 4; row++) {
      const t = row / 4;
      const width = spread * (0.27 + t * 0.73);
      const xs = [...offsets.map((k) => k * width), ...offsets.map((k) => length - k * width).reverse()];
      const intensity = [0, 0.22, 0.71, 1, 1, 0.71, 0.22, 0];
      const origin = new Vector3(...a).addScaledVector(new Vector3(...across), t);
      xs.forEach((d, i) => {
        const p = origin.clone().addScaledVector(edge, d);
        const k = this.positions.length / 3;
        const value = power * (1 - t) ** 2 * intensity[i];
        this.positions.push(p.x, p.y, p.z);
        this.colors.push(c.r * value, c.g * value, c.b * value);
        this.motion.push(0);
        if (i && row) this.indices.push(k - 9, k - 8, k - 1, k - 8, k, k - 1);
      });
    }
  }

  stroke(a: Point, b: Point, width: Point, c: Color, intensity: number, drift = 0) {
    const move = (p: Point): Point => [p[0] - width[0] / 2, p[1] - width[1] / 2, p[2] - width[2] / 2];
    this.strip(move(a), move(b), width, c, intensity, intensity, drift);
  }

  beam(a: Point, b: Point, axis: Point, c: Color, intensity = 1, radius = 0.3, width = 0.023) {
    const h = new Vector3(...axis);
    this.stroke(a, b, h.clone().multiplyScalar(width).toArray(), c, intensity * 2.4);
    for (const sign of [-1, 1]) {
      this.strip(
        a,
        b,
        h
          .clone()
          .multiplyScalar(sign * radius * 0.2)
          .toArray(),
        c,
        0.29 * intensity,
        0,
      );
      this.strip(
        a,
        b,
        h
          .clone()
          .multiplyScalar(sign * radius)
          .toArray(),
        c,
        0.086 * intensity,
        0,
      );
    }
  }

  ellipse(center: Point, rx: number, rz: number, color: Color, intensity: number, spread: number, width = 0) {
    const [x, y, z] = center;
    const start = this.positions.length / 3;
    const steps = 96;
    for (let j = 0; j <= steps; j++) {
      const angle = (Math.PI * 2 * j) / steps,
        c = Math.cos(angle),
        s = Math.sin(angle);
      for (const [offset, power] of [
        [-Math.min(spread, rx, rz), 0],
        [0, intensity],
        [width, intensity],
        [width + spread, 0],
      ]) {
        this.positions.push(x + c * (rx + offset), y, z + s * (rz + offset));
        this.colors.push(color.r * power, color.g * power, color.b * power);
        this.motion.push(0);
      }
      if (!j) continue;
      for (let k = 0; k < 3; k++) {
        const i = start + (j - 1) * 4 + k;
        this.indices.push(i, i + 1, i + 4, i + 1, i + 5, i + 4);
      }
    }
  }

  build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("radiance", new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("drift", new Float32BufferAttribute(this.motion, 1));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    geometry.boundingSphere!.radius += 0.65;
    return geometry;
  }
}
