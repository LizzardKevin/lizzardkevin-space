import { type PerspectiveCamera, type Scene, UnsignedByteType } from 'three';
import { RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import { pass } from 'three/tsl';
import { ParticleDepthPicker } from './ParticleDepthPicker.ts';

/** Exposes the visible particle depth for picking while retaining the same scene draw. */
export class ParticleSurfacePass {
  private readonly pipeline: RenderPipeline;
  private readonly scenePass: ReturnType<typeof pass>;
  readonly picker: ParticleDepthPicker;

  constructor(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, lightweight = false) {
    this.scenePass = pass(scene, camera, lightweight ? { samples: 0, type: UnsignedByteType } : {});
    this.pipeline = new RenderPipeline(renderer, this.scenePass.getTextureNode('output'));
    this.picker = new ParticleDepthPicker(this.scenePass.getTexture('depth'));
  }

  render(scene: Scene, camera: PerspectiveCamera) {
    this.scenePass.scene = scene;
    this.scenePass.camera = camera;
    this.picker.poll();
    this.pipeline.render();
  }

  dispose() {
    this.picker.dispose();
    this.pipeline.dispose();
    this.scenePass.dispose();
  }
}
