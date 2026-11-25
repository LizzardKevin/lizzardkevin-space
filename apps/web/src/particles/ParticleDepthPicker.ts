import { Matrix4, NearestFilter, RenderTarget, Vector2, Vector3 } from 'three';
import type { PerspectiveCamera, Texture } from 'three';
import { NodeMaterial, QuadMesh, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import { Fn, If, float, int, perspectiveDepthToViewZ, screenUV, texture, uniform, uniformArray, vec2, vec4 } from 'three/tsl';
import { BRUSH_SAMPLES, type ParticleBrush } from './ParticleBrush.ts';
import { ParticlePixelReadback } from './ParticlePixelReadback.ts';

const OFFSETS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
const PACK_MAX = 0xffffff;

/** Sample the same depth that survived clipping, point masks and occlusion in the visible draw. */
export class ParticleDepthPicker {
  private readonly target = new RenderTarget(BRUSH_SAMPLES, 1, { depthBuffer: false });
  private readonly coordinates = Array.from({ length: BRUSH_SAMPLES }, () => new Vector2(-10, -10));
  private readonly query = uniformArray<'vec2'>(this.coordinates, 'vec2');
  private readonly pixel = uniform(new Vector2());
  private readonly near = uniform(1);
  private readonly far = uniform(100);
  private readonly material = new NodeMaterial();
  private readonly quad = new QuadMesh(this.material);
  private readonly world = new Matrix4();
  private readonly anchor = new Matrix4();
  private readonly direction = new Vector3();
  private readonly center = new Vector3();
  private pending = false;
  private disposed = false;
  private failed = false;
  private lastAt = -Infinity;
  private pixelReadback: ParticlePixelReadback | null = null;

  constructor(depth: Texture) {
    depth.minFilter = depth.magFilter = NearestFilter;
    this.material.depthTest = false;
    this.material.depthWrite = false;
    this.material.toneMapped = false;
    this.material.fragmentNode = Fn((builder: NodeBuilder) => {
      const reversed = builder.renderer.reversedDepthBuffer;
      const index = int(screenUV.x.mul(BRUSH_SAMPLES));
      const uv = this.query.element(index);
      const sample = texture(depth, uv);
      const best = float(reversed ? 0 : 1).toVar();
      const offsetId = float(0).toVar();
      OFFSETS.forEach(([x, y], i) => {
        const position = uv.add(this.pixel.mul(vec2(x, y)));
        const d = sample.sample(position).r;
        const inBounds = position.x.greaterThanEqual(0).and(position.x.lessThanEqual(1))
          .and(position.y.greaterThanEqual(0)).and(position.y.lessThanEqual(1));
        If(inBounds.and(reversed ? d.greaterThan(best) : d.lessThan(best)), () => {
          best.assign(d);
          offsetId.assign(i + 1);
        });
      });
      const distance = perspectiveDepthToViewZ(best, this.near, this.far).negate();
      // Encode logarithmic view depth in RGB. RGBA8 readback works on both backends.
      const code = distance.div(this.near).max(1).log2().div(this.far.div(this.near).log2()).clamp(0, 1)
        .mul(PACK_MAX).add(.5).floor();
      return vec4(code.div(65536).floor(), code.div(256).floor().mod(256), code.mod(256), offsetId).div(255);
    })();
  }

  sample(renderer: WebGPURenderer, camera: PerspectiveCamera, brush: ParticleBrush,
    width: number, height: number, anchorFromRender?: Matrix4) {
    const now = performance.now();
    if (!brush.active || this.pending || this.failed || this.disposed || now - this.lastAt < 23) return;
    this.lastAt = now;
    brush.samplePath();
    const count = brush.sampleCount;
    const generation = brush.generation;
    const sx = camera.projectionMatrix.elements[0];
    const sy = camera.projectionMatrix.elements[5];
    const near = camera.near, far = camera.far;
    const speed = brush.velocity.length();
    const dx = 1.7 / width, dy = 1.7 / height;
    this.world.copy(camera.matrixWorld);
    this.anchor.identity();
    if (anchorFromRender) this.anchor.copy(anchorFromRender);
    this.direction.set(brush.velocity.x, brush.velocity.y, 0);
    if (speed > 0) {
      this.direction.transformDirection(this.world).transformDirection(this.anchor).multiplyScalar(Math.min(.68, speed * .088));
    }
    this.pixel.value.set(dx, dy);
    this.near.value = near;
    this.far.value = far;
    for (let i = 0; i < BRUSH_SAMPLES; i++) {
      const point = brush.samples[i];
      this.coordinates[i].set(i < count ? (point.x + 1) * .5 : -10, (1 - point.y) * .5);
    }
    const previous = renderer.getRenderTarget();
    let read: ReturnType<WebGPURenderer['readRenderTargetPixelsAsync']>;
    try {
      renderer.setRenderTarget(this.target);
      this.quad.render(renderer);
      const context = renderer.getContext();
      if (context instanceof WebGL2RenderingContext) {
        this.pixelReadback ??= new ParticlePixelReadback(context, BRUSH_SAMPLES);
        read = this.pixelReadback.read();
      } else {
        read = renderer.readRenderTargetPixelsAsync(this.target, 0, 0, BRUSH_SAMPLES, 1);
      }
    } catch (error) {
      this.disable(brush, error);
      return;
    } finally {
      renderer.setRenderTarget(previous);
    }
    this.pending = true;
    void read.then(pixels => {
      if (this.disposed || generation !== brush.generation) return;
      const latest = this.coordinates[count - 1];
      const stale = Math.hypot(latest.x * 2 - 1 - brush.pointer.x, 1 - latest.y * 2 - brush.pointer.y) > .09;
      for (let i = 0; i < count; i++) {
        const channel = i * 4;
        const offset = OFFSETS[pixels[channel + 3] - 1];
        const current = i === count - 1 && !stale;
        if (!offset) { brush.resolveContact(null, 1, this.direction, speed, current); continue; }
        const code = pixels[channel] * 65536 + pixels[channel + 1] * 256 + pixels[channel + 2];
        const depth = near * (far / near) ** (code / PACK_MAX);
        const uv = this.coordinates[i];
        this.center.set((uv.x * 2 - 1 + offset[0] * dx * 2) * depth / sx,
          (1 - uv.y * 2 - offset[1] * dy * 2) * depth / sy, -depth);
        this.center.applyMatrix4(this.world).applyMatrix4(this.anchor);
        brush.resolveContact(this.center, depth * .12 / sy, this.direction, speed, current);
      }
    }).catch(error => {
      if (!this.disposed) this.disable(brush, error);
    }).finally(() => { this.pending = false; });
  }

  private disable(brush: ParticleBrush, error: unknown) {
    this.failed = true;
    brush.reset();
    console.warn('[Particles] surface picking unavailable', error);
  }

  poll() { this.pixelReadback?.poll(); }

  dispose() {
    this.disposed = true;
    this.pixelReadback?.dispose();
    this.target.dispose();
    this.material.dispose();
  }
}
