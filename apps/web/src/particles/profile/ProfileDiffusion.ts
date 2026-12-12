import { RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import { pass, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { type Camera, type Scene, UnsignedByteType } from 'three';
import { PROFILE_CARD_RESOLUTION, PROFILE_DIFFUSION } from './profileAtmosphere.ts';
import { ParticleDepthPicker } from '../ParticleDepthPicker.ts';

/** One restrained highlight diffusion pass for the card and all particle scenes. */
export class ProfileDiffusion {
  private readonly pipeline:RenderPipeline;
  private readonly scenePass:ReturnType<typeof pass>;
  private readonly bloomNode?:ReturnType<typeof bloom>;
  readonly picker:ParticleDepthPicker;
  constructor(renderer:WebGPURenderer,scene:Scene,camera:Camera,lightweight=false){
    this.pipeline=new RenderPipeline(renderer);
    this.scenePass=pass(scene,camera,lightweight?{samples:0,type:UnsignedByteType}:{});
    this.picker=new ParticleDepthPicker(this.scenePass.getTexture('depth'));
    const original=this.scenePass.getTextureNode('output');
    if(lightweight){
      // Preserve depth for cursor wakes. The simplified renderer needs only the colour resolve.
      this.pipeline.outputNode=original;
      return;
    }
    this.bloomNode=bloom(original,PROFILE_DIFFUSION.strength,PROFILE_DIFFUSION.radius,PROFILE_DIFFUSION.threshold);
    const halo=this.bloomNode.rgb;
    // Transparent clear needs bloom coverage too; HTML text stays outside the pass.
    const coverage=original.a.max(halo.dot(vec3(.2126,.7152,.0722)).clamp(0,1));
    // Both canvas backends use premultiplied alpha. Preserve the resolved light;
    // dividing by tiny halo coverage would turn a mild glow into a white veil.
    this.pipeline.outputNode=vec4(original.rgb.add(halo),coverage);
  }
  setPointScale(card:boolean,portrait:boolean){
    if(!this.bloomNode)this.scenePass.setResolutionScale(card ? PROFILE_CARD_RESOLUTION : portrait ? .46 : 1);
  }
  render(){this.picker.poll();this.pipeline.render();}
  dispose(){this.picker.dispose();this.pipeline.dispose();this.bloomNode?.dispose();this.scenePass.dispose();}
}
