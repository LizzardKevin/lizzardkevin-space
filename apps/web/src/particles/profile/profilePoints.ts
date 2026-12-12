import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, Points, Sphere, Sprite } from 'three';
import type { PointsNodeMaterial } from 'three/webgpu';
import { attribute, instancedBufferAttribute } from 'three/tsl';

/** Each profile layer owns its buffers. WebGL uses one vertex per point, WebGPU a resizable quad. */
export class ProfilePoints {
  readonly geometry?: BufferGeometry;
  readonly buffer: typeof BufferAttribute | typeof InstancedBufferAttribute;

  constructor(native: boolean) {
    this.buffer = native ? BufferAttribute : InstancedBufferAttribute;
    if (native) {
      this.geometry = new BufferGeometry();
      // The card starts in two-dimensional screen coordinates. All three layers
      // compute final positions in the shader, so CPU sphere fitting is invalid.
      this.geometry.boundingSphere = new Sphere();
    }
  }

  bind<T extends 'vec2' | 'vec3' | 'vec4'>(name: string, data: BufferAttribute, type: T) {
    if (!this.geometry) return instancedBufferAttribute<T>(data, type);
    this.geometry.setAttribute(name, data);
    return attribute<T>(name, type);
  }

  create(material: PointsNodeMaterial, count: number) {
    const layer = this.geometry ? new Points(this.geometry, material) : new Sprite(material);
    if (layer instanceof Sprite) {
      layer.geometry = layer.geometry.clone();
      layer.count = count;
    } else {
      layer.geometry.setDrawRange(0, count);
    }
    layer.frustumCulled = false;
    return layer;
  }
}

export type ProfilePointLayer = ReturnType<ProfilePoints['create']>;
