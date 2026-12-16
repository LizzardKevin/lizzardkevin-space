import { Box3, Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { createWebGPURenderer } from '../../rendering/createWebGPURenderer.ts';
import type { RendererProfileId, RendererResolution } from '../../rendering/rendererProfile.ts';
import type { ProfileExteriorData, ProfileModelData, ProfileMotionGroup, ProfileShot } from './profileCache.ts';
import { buildProfileParticleArrays } from './profileParticleArrays.ts';
import { createProfileParticleMaterial, createProfileUniforms } from './profileParticleMaterial.ts';
import { resolveProfileTimeline, type ProfileTimeline } from './profileTimeline.ts';
import { profileSceneCamera, extendProfileShots } from './profileCamera.ts';
import { advanceProfilePointer, createProfilePointer, profileParallaxMatrix, profileCursorJitter } from './profilePointer.ts';
import { profileColumnHeight, profileColumnGrowing } from './profileColumnMotion.ts';
import { profileBreathingOffset } from './profileSceneDecorations.ts';
import type { ColumnAnchor } from './profileColumnLabels.ts';
import { ProfileCulturalCloud } from './ProfileCulturalCloud.ts';
import type { CulturalScene } from './profileCultural.ts';
import { ProfileScreen } from "./ProfileScreen.ts";
import { ProfilePoints, type ProfilePointLayer } from './profilePoints.ts';
import { ProfileCardField } from './ProfileCardField.ts';
import { ProfileDiffusion } from './ProfileDiffusion.ts';
import { profileCardMix, profileNativeDpr, PROFILE_DIFFUSION } from './profileAtmosphere.ts';
import { profileFlightHandoff } from './profileCardFlight.ts';
import { ParticleWake } from '../ParticleWake.ts';

export class ProfileParticleRenderer {
  readonly uniforms=createProfileUniforms();
  readonly camera=new PerspectiveCamera(50,1,.002,200);
  private readonly scene=new Scene();
  private renderer: WebGPURenderer | null=null;
  private pixelRatio = 0;
  private points: ProfilePointLayer | null=null;
  private get nativePoints(){return this.resolution?.backend==='webgl2';}
  private data:ProfileModelData|undefined;
  private shots:ProfileShot[]=[];
  private exterior:ProfileExteriorData|undefined;
  private cultural:ProfileCulturalCloud|undefined;
  private card:ProfileCardField|undefined;
  private stage?:ProfileScreen;
  private game="game_shenzhen_waters";
  previewGame(id:string){this.game=id;}
  private diffusion:ProfileDiffusion|undefined;
  private columnBounds=new Map<number,Box3>();
  private columns: ProfileMotionGroup[] = [];
  private readonly corner = new Vector3();
  private state=resolveProfileTimeline(0,[]);
  private readonly pointer=createProfilePointer();
  private readonly wake=new ParticleWake();
  private readonly renderFromAnchor=new Matrix4();
  private readonly anchorFromRender=new Matrix4();
  private wakeEnabled=false;
  private reducedMotion=false;
  private disposed=false;
  resolution: RendererResolution | null=null;

  private readonly onStillReady?:()=>void;
  constructor(onStillReady?:()=>void) { this.onStillReady=onStillReady; }

  async init(canvas:HTMLCanvasElement, requestedProfile?:RendererProfileId) {
    const renderer=await createWebGPURenderer({canvas,alpha:true,requestedProfile,onResolved:r=>{this.resolution=r;}});
    if(this.disposed){renderer.dispose();return;}
    this.renderer=renderer;
    this.card=new ProfileCardField(this.uniforms,this.nativePoints);this.scene.add(this.card.points);
    this.diffusion=new ProfileDiffusion(renderer,this.scene,this.camera,this.resolution?.profile==='simplified');
    this.replacePoints();
  }
  private replacePoints() {
    if(this.disposed)return;
    this.wake.reset(true);
    const arrays=buildProfileParticleArrays(this.data,this.exterior);
    const layer=new ProfilePoints(this.nativePoints);
    const material=createProfileParticleMaterial(arrays,this.uniforms,this.wake.uniforms,layer);
    const points=layer.create(material,arrays.count);
    if(this.points){this.scene.remove(this.points);this.points.geometry.dispose();this.points.material.dispose();}
    this.points=points;this.scene.add(points);
    this.card?.setTargets(arrays,this.shots);
    points.visible=profileFlightHandoff(1-profileCardMix(this.state))>0;
  }
  setScene(model?:ProfileModelData,exterior?:ProfileExteriorData){
    if(this.disposed)return;
    this.exterior=exterior;
    // The exterior may arrive independently of the main scene. Only the
    // latter owns the motion groups, camera path and label anchors.
    if (this.data !== model) {
      this.data = model;
      this.shots = model ? extendProfileShots(model.model.shots) : [];
      this.columns = model ? model.model.groups.filter(group => group.kind === 'height') : [];
      this.columnBounds.clear();
      if (model) {
        const point = new Vector3();
        for (let i = 0; i < model.cache.groupIndices.length; i++) {
          const group = model.cache.groupIndices[i];
          if (model.model.groups[group].kind !== 'height') continue;
          let bounds = this.columnBounds.get(group);
          if (!bounds) this.columnBounds.set(group, bounds = new Box3());
          bounds.expandByPoint(point.fromArray(model.cache.positions, i * 3));
        }
        this.uniforms.jitterA.value=profileCursorJitter(model.model,model.cache.groupIndices.length);
      }
    }
    if(exterior){const p=exterior.exterior.portal;this.uniforms.portalRect.value.set(p.xMin,p.xMax,p.yMin,p.yMax);this.uniforms.portalZ.value=p.z;}
    const boxes=exterior?.exterior.occluders;
    this.uniforms.occlusionEnabled.value=boxes?.length===2?1:0;
    if(boxes?.length===2){
      this.uniforms.occluderMinA.value.fromArray(boxes[0].min);this.uniforms.occluderMaxA.value.fromArray(boxes[0].max);
      this.uniforms.occluderMinB.value.fromArray(boxes[1].min);this.uniforms.occluderMaxB.value.fromArray(boxes[1].max);
      this.uniforms.occlusionBias.value=exterior?.exterior.occlusionSurfaceBias??.012;
    }
    this.uniforms.availableA.value=model?1:0;
    if(this.renderer)this.replacePoints();
    this.setTimeline(this.state);
  }
  setTimeline(state:ProfileTimeline){
    this.state=state;
    const u=this.uniforms;u.offset.value=state.viewOffset;u.flow.value=state.motionTime;
    const cardMix=profileCardMix(state);
    u.cloudVisibility.value=profileFlightHandoff(1-cardMix);
    const wakeEnabled=u.cloudVisibility.value>0;
    if(wakeEnabled!==this.wakeEnabled){this.wakeEnabled=wakeEnabled;this.wake.reset();}
    if(this.nativePoints)this.diffusion?.setPointScale(cardMix>.5,Math.abs(state.cameraProgress-4)<.2);
    this.card?.setVisibility(cardMix,state.from==='experiments'||state.from==='links'||state.to==='links');
    if(this.points)this.points.visible=u.cloudVisibility.value>0;
    this.updateViews();
  }
  private updateViews(){
    const state=this.state,u=this.uniforms,p=this.pointer;
    if(this.shots.length){
      const frame=profileSceneCamera(this.shots,state.cameraProgress,this.camera.aspect);
      u.viewA.value.copy(frame.view).premultiply(profileParallaxMatrix(p.azimuth,p.elevation,frame.distance));
      u.projectionA.value.copy(frame.projection);
      u.eyeB.value.setFromMatrixPosition(u.viewA.value.clone().invert());
    }
    u.fieldView.value.copy(profileParallaxMatrix(p.azimuth,p.elevation,3));
  }
  resize(width:number,height:number,dpr:number){
    const w=Math.max(1,width),h=Math.max(1,height);
    const maxDpr=this.resolution?.profile==='simplified'?1:2;
    const ratio=this.nativePoints?profileNativeDpr(w,h):Math.min(dpr||1,maxDpr);
    const changed = w/h!==this.camera.aspect || h!==this.uniforms.height.value;
    if (!changed && ratio===this.pixelRatio) return;
    if(changed)this.wake.reset();
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.uniforms.fixedProjection.value.set(this.camera.projectionMatrix.elements[0],this.camera.projectionMatrix.elements[5]);
    this.uniforms.aspect.value=w/h;this.uniforms.height.value=h;
    if (this.renderer) {
      this.renderer.setDrawingBufferSize(w, h, ratio);
      this.pixelRatio = ratio;
    }
    this.setTimeline(this.state);
    this.card?.resize(w,h);
  }
  setCursor(x:number,y:number){this.pointer.targetX=x;this.pointer.targetY=y;}
  moveWake(x:number,y:number,at:number){if(this.wakeEnabled&&!this.reducedMotion)this.wake.move(x,y,at,this.camera.aspect);}
  leaveWake(){this.wake.leave();}
  resetWake(){this.wake.reset();}
  setReducedMotion(value:boolean){
    this.reducedMotion=value;
    if(value){
      this.wake.reset();
      this.pointer.azimuth=this.pointer.elevation=0;
      this.updateViews();
    }
  }
  getWakeState(){return this.wake.getState();}
  getPointerPose(){return {azimuth:this.pointer.azimuth,elevation:this.pointer.elevation};}
  setCultural(scenes:CulturalScene[]){
    if(this.disposed)return;
    if(this.cultural){this.scene.remove(this.cultural.points);this.cultural.dispose();}
    this.cultural=new ProfileCulturalCloud(scenes,this.uniforms,this.wake.uniforms,this.nativePoints);this.scene.add(this.cultural.points);
  }
  get visualIndex(){return this.cultural?.current;}
  selectVisual(index:number){this.cultural?.select(index);}
  getCulturalState(){return this.cultural?.getState();}
  getAtmosphereState(){return {card:profileCardMix(this.state),flight:1-profileCardMix(this.state),particles:this.uniforms.cloudVisibility.value,cursor:this.uniforms.cursor.value.toArray(),diffusion:PROFILE_DIFFUSION};}
  getColumnAnchors():ColumnAnchor[]{
    const time=this.uniforms.time.value,p=this.uniforms.projectionA.value;
    const [bx,by]=profileBreathingOffset(time);
    return this.columns.map(g=>{
      const height=profileColumnHeight(time,g),bounds=this.columnBounds.get(g.index);
      if(!bounds)return {index:g.index,x:0,y:0,height,growing:false};
      const top=g.pivot[1]+(bounds.max.y-g.pivot[1])*height;
      // The highest projected roof corner, rather than an interior point, keeps
      // text above the entire cap even in Career's oblique camera and parallax.
      let left = Infinity, right = -Infinity, highest = Infinity, front = true;
      for (let i = 0; i < 4; i++) {
        const v = this.corner.set(i & 2 ? bounds.max.x : bounds.min.x, top, i & 1 ? bounds.max.z : bounds.min.z)
          .applyMatrix4(this.uniforms.viewA.value);
        const x = ((v.x*p.x+v.z*p.z)/-v.z+this.state.viewOffset+bx+1)/2;
        left = Math.min(left, x);
        right = Math.max(right, x);
        highest = Math.min(highest, (1-((v.y*p.y+v.z*p.w)/-v.z+by))/2);
        front = front && v.z < -.002;
      }
      return {index:g.index, x:(left+right)/2, y:highest-18/this.uniforms.height.value,
        height, growing:front && profileColumnGrowing(time,g)};
    });
  }
  pauseVideo(){this.stage?.pause();}
  render(dt:number){
    if(this.disposed || !this.renderer)return;
    const step=Math.max(0,Math.min(dt,.05));
    if(this.reducedMotion){
      this.pointer.x=this.pointer.targetX;this.pointer.y=this.pointer.targetY;
    }else if(advanceProfilePointer(this.pointer,step))this.updateViews();
    this.uniforms.cursor.value.set(this.pointer.x,this.pointer.y);
    if(!this.reducedMotion)this.uniforms.time.value+=step;
    this.cultural?.update(this.reducedMotion?0:step,this.state.cameraProgress);
    const progress=this.state.cameraProgress;
    if(!this.stage && (Math.abs(progress-3)<.37||progress>4.65) && this.uniforms.cloudVisibility.value>.01){
      this.stage=new ProfileScreen(this.onStillReady);
      this.scene.add(this.stage.screen);
    }
    this.stage?.update(this.uniforms,progress,step,this.reducedMotion,this.game);
    const u=this.uniforms;
    if(this.wakeEnabled){
      const projection=u.projectionA.value,fixed=u.fixedProjection.value;
      const [bx,by]=profileBreathingOffset(u.time.value);
      // Reproject saved surface contacts as the authored camera and parallax move.
      if(u.availableA.value){
        this.renderFromAnchor.set(projection.x/fixed.x,0,(projection.z-u.offset.value-bx)/fixed.x,0,
          0,projection.y/fixed.y,(projection.w-by)/fixed.y,0,0,0,1,0,0,0,0,1).multiply(u.viewA.value);
      }else{
        this.renderFromAnchor.set(1,0,-u.offset.value/fixed.x,0,0,1,0,0,0,0,1,0,0,0,0,1).multiply(u.fieldView.value);
      }
      this.wake.advance(step,this.renderFromAnchor);
    }
    this.diffusion?.render();
    if(this.wakeEnabled&&this.diffusion&&(this.wake.active||this.wake.pending)){
      this.anchorFromRender.copy(this.renderFromAnchor).invert();
      this.diffusion.picker.sample(this.renderer,this.camera,this.wake,u.height.value*this.camera.aspect,u.height.value,this.anchorFromRender);
    }
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;
    this.wake.reset();
    if(this.points){this.scene.remove(this.points);this.points.geometry.dispose();this.points.material.dispose();this.points=null;}
    if(this.cultural){this.scene.remove(this.cultural.points);this.cultural.dispose();this.cultural=undefined;}
    if(this.card){this.scene.remove(this.card.points);this.card.dispose();this.card=undefined;}
    if(this.stage){this.scene.remove(this.stage.screen);this.stage.dispose();this.stage=undefined;}
    this.diffusion?.dispose();this.diffusion=undefined;
    this.renderer?.dispose();this.renderer=null;this.data=undefined;this.shots=[];this.exterior=undefined;
    this.columns=[];this.columnBounds.clear();
  }
}
