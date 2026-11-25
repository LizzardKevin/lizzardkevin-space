import type { PerspectiveCamera, Scene } from 'three';
import { RenderPipeline, type Node, type WebGPURenderer } from 'three/webgpu';
import { pass, screenSize, screenUV, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { ParticleDepthPicker } from './ParticleDepthPicker.ts';

const HALO_SAMPLES = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]] as const;

/** Depth for cursor contact and a short highlight halo share one scene draw. */
export class WorkParticlePass {
  private readonly pipeline: RenderPipeline;
  private readonly scenePass: ReturnType<typeof pass>;
  readonly picker: ParticleDepthPicker;

  constructor(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera) {
    this.scenePass = pass(scene, camera);
    const original = this.scenePass.getTextureNode('output');
    const texel = vec2(1).div(screenSize);
    let halo: Node<'vec3'> = vec3(0);
    for (const offset of HALO_SAMPLES) {
      const neighbor = original.sample(screenUV.add(texel.mul(vec2(...offset))));
      const light = smoothstep(.39, .90, neighbor.rgb.dot(vec3(.2126, .7152, .0722)));
      halo = halo.add(neighbor.rgb.mul(light).mul(neighbor.a).mul(.052));
    }
    this.pipeline = new RenderPipeline(renderer, vec4(original.rgb.add(halo), original.a.max(halo.dot(vec3(.2126, .7152, .0722)))));
    this.picker = new ParticleDepthPicker(this.scenePass.getTexture('depth'));
  }

  render(scene: Scene, camera: PerspectiveCamera) {
    this.picker.poll();
    this.scenePass.scene = scene;
    this.scenePass.camera = camera;
    this.pipeline.render();
  }

  dispose() {
    this.picker.dispose();
    this.pipeline.dispose();
    this.scenePass.dispose();
  }
}
