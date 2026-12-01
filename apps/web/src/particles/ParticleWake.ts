import { Matrix4, Vector2, Vector3, Vector4 } from 'three';
import { uniform, uniformArray } from 'three/tsl';

export const WAKE_SAMPLES = 5;
const WAKE_COUNT = 6;
const WAKE_MAX_STRENGTH = .9;
const WAKE_MIN_STRENGTH = .012;
const WAKE_MAX_DURATION_SEC = 2.5;
const DECAY_RATE = Math.log(WAKE_MAX_STRENGTH / WAKE_MIN_STRENGTH) / WAKE_MAX_DURATION_SEC;

type Wake = { center: Vector3; direction: Vector3; radius: number; strength: number; age: number };

/** A bounded set of surface contacts follows the cursor without changing particle buffers. */
export class ParticleWake {
  readonly pointer = new Vector2(10, 10);
  readonly velocity = new Vector2();
  readonly samples = Array.from({ length: WAKE_SAMPLES }, () => new Vector2());
  readonly centers = Array.from({ length: WAKE_COUNT }, () => new Vector4());
  readonly impulses = Array.from({ length: WAKE_COUNT }, () => new Vector4());
  readonly uniforms = {
    centers: uniformArray<'vec4'>(this.centers, 'vec4'),
    impulses: uniformArray<'vec4'>(this.impulses, 'vec4'),
    count: uniform(0),
    cursor: uniform(new Vector2(10, 10)),
  };
  private readonly wakes: Wake[] = Array.from({ length: WAKE_COUNT }, () => ({
    center: new Vector3(), direction: new Vector3(), radius: 1, strength: 0, age: 0,
  }));
  generation = 0;
  sampleCount = 0;
  private readonly sampled = new Vector2(10, 10);
  private readonly transformed = new Vector3();
  private lastAt = -Infinity;
  private nextWake = 0;
  private dirty = false;
  private inside = false;
  private aspect = 1;

  get active() { return this.inside; }
  get pending() { return this.dirty; }

  move(x: number, y: number, at: number, aspect: number) {
    if (Math.abs(x) > 1 || Math.abs(y) > 1) { this.leave(); return; }
    const dt = (at - this.lastAt) / 1000;
    if (!this.active || dt <= 0 || dt > .15) {
      this.velocity.set(0, 0);
      this.sampled.set(x, y);
      this.dirty = false;
    } else {
      this.velocity.set((x - this.pointer.x) * aspect, y - this.pointer.y)
        .divideScalar(Math.max(.004, dt)).clampLength(0, 6);
      this.dirty = true;
    }
    this.pointer.set(x, y);
    this.uniforms.cursor.value.set(x, y);
    this.inside = true;
    this.aspect = aspect;
    this.lastAt = at;
  }

  /** Pointer exit leaves existing waves to fade, including a read already in flight. */
  leave() {
    this.inside = false;
    if (!this.dirty) {
      this.pointer.set(10, 10);
      this.sampled.copy(this.pointer);
      this.velocity.set(0, 0);
    }
    this.lastAt = -Infinity;
  }

  reset(keepPointer = false) {
    if (!keepPointer) this.leave();
    this.generation++;
    this.velocity.set(0, 0);
    this.sampled.copy(this.pointer);
    this.dirty = false;
    this.lastAt = -Infinity;
    for (const wake of this.wakes) wake.strength = 0;
    this.uniforms.count.value = 0;
  }

  samplePath() {
    if (!this.dirty) return false;
    const distance = Math.hypot((this.pointer.x - this.sampled.x) * this.aspect, this.pointer.y - this.sampled.y);
    this.sampleCount = Math.max(1, Math.min(WAKE_SAMPLES, Math.ceil(distance / .045)));
    for (let i = 0; i < this.sampleCount; i++) {
      this.samples[i].lerpVectors(this.sampled, this.pointer, (i + 1) / this.sampleCount);
    }
    this.sampled.copy(this.pointer);
    this.dirty = false;
    const moving = this.velocity.length() > .05;
    if (!this.active) {
      this.pointer.set(10, 10);
      this.sampled.copy(this.pointer);
      this.velocity.set(0, 0);
    }
    return moving;
  }

  add(center: Vector3, radius: number, direction: Vector3, speed: number) {
    const wake = this.wakes[this.nextWake];
    this.nextWake = (this.nextWake + 1) % WAKE_COUNT;
    wake.center.copy(center);
    wake.direction.copy(direction);
    wake.radius = radius;
    wake.strength = Math.min(WAKE_MAX_STRENGTH, speed * .32);
    wake.age = 0;
  }

  advance(dt: number, renderFromAnchor?: Matrix4) {
    let count = 0;
    for (const wake of this.wakes) {
      if (!wake.strength) continue;
      wake.age += Math.max(0, dt);
      const strength = wake.strength * Math.exp(-DECAY_RATE * wake.age);
      if (strength < WAKE_MIN_STRENGTH) { wake.strength = 0; continue; }
      this.transformed.copy(wake.center);
      if (renderFromAnchor) this.transformed.applyMatrix4(renderFromAnchor);
      this.centers[count].set(this.transformed.x, this.transformed.y, this.transformed.z, wake.radius);
      this.transformed.copy(wake.direction);
      if (renderFromAnchor) this.transformed.transformDirection(renderFromAnchor);
      this.transformed.multiplyScalar(strength * wake.radius);
      this.impulses[count].set(this.transformed.x, this.transformed.y, this.transformed.z, wake.age);
      count++;
    }
    this.uniforms.count.value = count;
  }

  getState() {
    return { count: this.uniforms.count.value, velocity: this.velocity.toArray(),
      impulse: this.impulses.slice(0, this.uniforms.count.value).map(value => [value.x, value.y, value.z]) };
  }
}

export type ParticleWakeUniforms = ParticleWake['uniforms'];
