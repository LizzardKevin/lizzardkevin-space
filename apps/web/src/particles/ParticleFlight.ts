import { BufferAttribute, BufferGeometry, InstancedBufferAttribute } from "three";
import type { ParticleField } from "./projectedParticleDensity.ts";

// Reserve two independent budgets. A sparse tower can turn into a broad low
// building without letting a single floor sample become part of the facade.
const MODEL_LIMIT = 65536;
const FLOOR_LIMIT = 131072;
export const FLIGHT_SECONDS = .86;
export const CURL = .24;
export const PUSH = .14;
export const VARIATION = .25;

type Shape = Pick<ParticleField["merged"], "positions" | "normals" | "rands" | "fades" | "totalCount"> & {
  modelCount: number;
  presence?: Float32Array;
};

/** One allocation per canvas. Six attributes fit alongside the WebGPU sprite
 * quad. The WebGL2 path uses identical data with native point primitives. */
export class ParticleFlight {
  readonly attributes;
  private readonly order: Uint32Array;
  private target?: Shape;
  private modelSlots = 0;
  private slots = 0;
  private resting = 0;
  private radius = 1;

  constructor(native: boolean, capacity = MODEL_LIMIT + FLOOR_LIMIT) {
    const Attribute = native ? BufferAttribute : InstancedBufferAttribute;
    const buffer = (size: number) => new Attribute(new Float32Array(capacity * size), size);
    this.attributes = {
      position: buffer(3),
      surveyNormal: buffer(4), // xyz, random
      scatter: buffer(3),
      origin: buffer(4),       // xyz, starting coverage
      originNormal: buffer(4), // xyz, random
      style: buffer(4),        // source/target shading, floor flag, end coverage
    };
    this.order = new Uint32Array(capacity);
  }

  geometry() {
    const geometry = new BufferGeometry();
    for (const [key, attr] of Object.entries(this.attributes)) geometry.setAttribute(key, attr);
    return geometry;
  }

  get restCount() { return this.resting; }
  get flightCount() { return this.slots; }

  // Only a reversal needs a CPU snapshot. This matches the shader's local
  // normal + tangential arc, in the order of the moving samples, not storage order.
  snapshot(t: number): Shape {
    if (t >= 1 && this.target) return this.target;
    const { position, surveyNormal, origin, originNormal, style } = this.attributes;
    const positions = new Float32Array(this.slots * 3), normals = new Float32Array(this.slots * 3);
    const rands = new Float32Array(this.slots), fades = new Float32Array(this.slots);
    const presence = new Float32Array(this.slots);
    const s = 1 - t;
    for (let j = 0; j < this.slots; j++) {
      const i = this.order[j], k = i * 4;
      const x = origin.array[k] * s + position.array[3*i] * t;
      const y = origin.array[k+1] * s + position.array[3*i+1] * t;
      const z = origin.array[k+2] * s + position.array[3*i+2] * t;
      const arc = 4 * t * s * (1 - style.array[k+2]);
      const push = this.radius * (PUSH + VARIATION * surveyNormal.array[k+3]);
      for (let a = 0; a < 3; a++) normals[3*j+a] = originNormal.array[k+a] * s + surveyNormal.array[k+a] * t;
      positions[3*j] = x + arc * (push * normals[3*j] - CURL*y);
      positions[3*j+1] = y + arc * (push * normals[3*j+1] + CURL*x);
      positions[3*j+2] = z + arc * push * normals[3*j+2];
      rands[j] = originNormal.array[k+3] * s + surveyNormal.array[k+3] * t;
      fades[j] = style.array[k] * s + style.array[k+1] * t;
      presence[j] = origin.array[k+3] * s + style.array[k+3] * t;
    }
    return { positions, normals, rands, fades, presence, modelCount: this.modelSlots, totalCount: this.slots };
  }

  bind(field: ParticleField, radius: number, progress: number, immediate: boolean) {
    const { merged, modelCount } = field;
    const source = !this.target || immediate ? undefined : this.snapshot(progress);
    const dest = { ...merged, modelCount };
    const old: Shape = source ?? dest;
    const ratio = source ? radius / this.radius : 1;
    const { position, surveyNormal, origin, originNormal, style, scatter } = this.attributes;
    const models = Math.min(MODEL_LIMIT, modelCount);
    const floor = Math.min(FLOOR_LIMIT, merged.totalCount - modelCount);
    this.modelSlots = Math.min(MODEL_LIMIT, Math.max(old.modelCount, modelCount));
    this.slots = this.modelSlots + Math.min(FLOOR_LIMIT,
      Math.max(old.totalCount - old.modelCount, merged.totalCount - modelCount));
    let extra = models + floor;

    // Match quantiles within each spatially ordered group. One copy of every
    // destination is kept in the prefix. Extra points merge into their nearest
    // neighbour, then fall outside the draw range without another upload.
    const pair = (base: number, length: number, from: number, n: number, to: number, m: number, ground: number) => {
      let previousA = -1, previousB = -1;
      for (let j = 0; j < length; j++) {
        const a = from + Math.floor(j * n / length);
        const b = to + Math.floor(j * m / length);
        const primary = m > 0 && b !== previousB;
        const i = primary ? (ground ? models : 0) + Math.min(j, b-to) : extra++;
        const k = 4*i;
        this.order[base+j] = i;
        for (let axis = 0; axis < 3; axis++) {
          const start = n ? old.positions[3*a+axis] * ratio : dest.positions[3*b+axis];
          const normal = n ? old.normals[3*a+axis] : dest.normals[3*b+axis];
          origin.array[k+axis] = start;
          originNormal.array[k+axis] = normal;
          position.array[3*i+axis] = m ? dest.positions[3*b+axis] : start;
          surveyNormal.array[k+axis] = m ? dest.normals[3*b+axis] : normal;
          scatter.array[3*i+axis] = m ? merged.alts[3*b+axis] : start;
        }
        origin.array[k+3] = n && previousA !== a ? old.presence?.[a] ?? 1 : 0;
        originNormal.array[k+3] = n ? old.rands[a] : dest.rands[b];
        surveyNormal.array[k+3] = m ? dest.rands[b] : old.rands[a];
        style.array[k] = n ? old.fades[a] : dest.fades[b];
        style.array[k+1] = m ? dest.fades[b] : old.fades[a];
        style.array[k+2] = ground;
        style.array[k+3] = primary ? 1 : 0;
        previousA = a;
        previousB = b;
      }
    };
    pair(0, this.modelSlots, 0, old.modelCount, 0, modelCount, 0);
    pair(this.modelSlots, this.slots-this.modelSlots, old.modelCount, old.totalCount-old.modelCount,
      modelCount, dest.totalCount-modelCount, 1);
    this.target = dest;
    this.radius = radius;
    for (const attr of Object.values(this.attributes)) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, attr.itemSize * this.slots);
      attr.needsUpdate = true;
    }
    this.resting = models + floor;
  }
}
