import { Matrix4, Vector2, Vector3 } from 'three';
import { BRUSH_SLOTS, createBrushUniforms } from './particleBrushNode.ts';

export const BRUSH_SAMPLES = 5;
const RETURN_RATE = 8;

type Stamp = { center: Vector3; impulse: Vector3; radius: number; amount: number };
const stamp = (): Stamp => ({ center: new Vector3(), impulse: new Vector3(), radius: 1, amount: 0 });

/** A live contact and a bounded trail of surface contacts, stored in the scene's anchor space. */
export class ParticleBrush {
  readonly uniforms = createBrushUniforms();
  readonly pointer = new Vector2(10, 10);
  readonly samples = Array.from({ length: BRUSH_SAMPLES }, () => new Vector2());
  readonly velocity = new Vector2();
  readonly contact = stamp();
  generation = 0;
  sampleCount = 0;
  private readonly sampledPointer = new Vector2(10, 10);
  private readonly aim = new Vector3();
  private readonly wakes = Array.from({ length: BRUSH_SLOTS - 1 }, stamp);
  private readonly direction = new Vector3();
  private nextWake = 0;
  private eventTime = -Infinity;
  private hit = false;
  private missedFor = 0;

  move(x: number, y: number, at: number, aspect: number) {
    if (Math.abs(x) > 1 || Math.abs(y) > 1) { this.leave(); return; }
    const dt = (at - this.eventTime) / 1000;
    if (dt > 0 && dt < .12 && this.active) {
      this.velocity.set((x - this.pointer.x) * aspect, y - this.pointer.y).divideScalar(Math.max(dt, .004));
      this.velocity.clampLength(0, 9);
    } else if (dt !== 0) {
      this.velocity.set(0, 0);
    }
    this.eventTime = at;
    this.pointer.set(x, y);
  }

  get active() { return Math.abs(this.pointer.x) <= 1 && Math.abs(this.pointer.y) <= 1; }

  leave() {
    if (this.active) this.generation++;
    this.pointer.set(10, 10);
    this.sampledPointer.copy(this.pointer);
    this.velocity.set(0, 0);
    this.eventTime = -Infinity;
    this.hit = false;
    this.missedFor = 0;
  }

  reset(keepPointer = false) {
    if (!keepPointer) this.leave();
    this.generation++;
    this.hit = false;
    this.missedFor = 0;
    this.contact.amount = 0;
    this.contact.impulse.set(0, 0, 0);
    this.velocity.set(0, 0);
    this.sampledPointer.copy(this.pointer);
    this.wakes.forEach(wake => { wake.amount = 0; });
    this.uniforms.count.value = 0;
  }

  samplePath() {
    const speed = this.velocity.length();
    const hasPrevious = Math.abs(this.sampledPointer.x) <= 1 && Math.abs(this.sampledPointer.y) <= 1;
    const distance = hasPrevious ? this.sampledPointer.distanceTo(this.pointer) : 0;
    this.sampleCount = speed > 1.6 ? Math.min(BRUSH_SAMPLES, 1 + Math.floor(distance / .048)) : 1;
    for (let i = 0; i < this.sampleCount; i++) {
      this.samples[i].lerpVectors(this.sampledPointer, this.pointer, (i + 1) / this.sampleCount);
    }
    this.sampledPointer.copy(this.pointer);
  }

  resolveContact(center: Vector3 | null, radius: number, direction: Vector3, speed: number, latest: boolean) {
    if (center) {
      if (speed > 1.6) {
        this.wake(center, radius, direction, Math.min(.94, .43 + speed * .072));
      }
      if (latest) {
        if (!this.hit || this.aim.distanceTo(center) > radius * .55) {
          const separated = this.contact.center.distanceTo(center) > radius * .9;
          if (this.contact.amount > .025 && separated) {
            this.wake(this.contact.center, this.contact.radius, this.contact.impulse, this.contact.amount);
          }
          this.contact.center.copy(center);
          if (separated) this.contact.amount = 0;
        }
        this.hit = true;
        this.missedFor = 0;
        this.aim.copy(center);
        this.contact.radius = radius;
        if (speed > 1.6) this.contact.impulse.copy(direction).multiplyScalar(.35);
      }
    } else if (latest) {
      // Small gaps between sprite cores can briefly lose depth while the grains
      // are moving. Start the release without throwing away the current contact.
      if (this.hit && this.missedFor === 0) this.missedFor = Number.EPSILON;
    }
  }

  private wake(center: Vector3, radius: number, direction: Vector3, amount: number) {
    const wake = this.wakes[this.nextWake];
    this.nextWake = (this.nextWake + 1) % this.wakes.length;
    wake.center.copy(center);
    wake.radius = radius;
    wake.impulse.copy(direction);
    wake.amount = amount;
  }

  advance(dt: number, renderFromAnchor?: Matrix4) {
    const decay = Math.exp(-RETURN_RATE * dt);
    this.velocity.multiplyScalar(decay);
    if (this.missedFor > 0) {
      this.missedFor += dt;
      if (this.missedFor > .075) this.hit = false;
    }
    if (this.hit && this.missedFor <= .035) {
      this.contact.center.lerp(this.aim, 1 - Math.exp(-16 * dt));
      this.contact.amount += (.86 - this.contact.amount) * (1 - decay);
    } else {
      this.contact.amount *= decay;
    }
    this.contact.impulse.multiplyScalar(Math.exp(-5 * dt));
    let count = this.write(this.contact, 0, renderFromAnchor);
    for (const wake of this.wakes) {
      wake.amount *= decay;
      wake.impulse.multiplyScalar(Math.exp(-3.5 * dt));
      count = this.write(wake, count, renderFromAnchor);
    }
    this.uniforms.count.value = count;
  }

  private write(stamp: Stamp, index: number, transform?: Matrix4) {
    if (stamp.amount < .028) return index;
    this.direction.copy(stamp.center);
    if (transform) this.direction.applyMatrix4(transform);
    this.uniforms.centers[index].set(this.direction.x, this.direction.y, this.direction.z, stamp.radius);
    this.direction.copy(stamp.impulse);
    if (transform && this.direction.lengthSq() > 0) {
      const length = this.direction.length();
      this.direction.transformDirection(transform).multiplyScalar(length);
    }
    this.uniforms.impulses[index].set(this.direction.x, this.direction.y, this.direction.z, stamp.amount);
    return index + 1;
  }

  getState() {
    return { hit: this.hit, count: this.uniforms.count.value, exposure: this.contact.amount,
      impulse: Math.max(this.contact.impulse.length() * this.contact.amount, ...this.wakes.map(wake => wake.impulse.length() * wake.amount)),
      pushX: this.uniforms.count.value > 0 ? this.uniforms.impulses[0].x : 0 };
  }
}
