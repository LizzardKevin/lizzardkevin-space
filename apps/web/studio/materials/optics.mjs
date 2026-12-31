// All lengths in this GLB family are metres. The UI speaks in millimetres.
import * as T from 'three'
import {makeWear,marksDecl,marksRelief,marksFinish} from './wear.mjs'
import selected from './selected.json'
export const fields = [
  ['ior','折射率',1,2.2,.01,''],
  ['wall','光学厚度',.1,18,.1,' mm'],
  ['transmission','透射率',.1,1,.01,'%'],
  ['roughness','粗糙度',0,.8,.01,''],
  ['dispersion','色散',0,12,.1,''],
  ['coat','清漆反光',0,1,.01,'%'],
  ['aberration','色差偏移',0,1,.01,'%'],
  ['pattern','纹理深度',0,1,.01,'%']
]
// A common optical model with different surface profiles. These are art-directed
// settings, not manufacturer specifications or measurements of physical samples.
function sample(id,name,short,note,structure,absorb,settings){
  const choice=selected.sides.find(o=>o.id===id)
  const values=Object.fromEntries(fields.map(([key],i)=>[key,choice?choice[key]:settings[i]]))
  return {id,name,short,note,structure,absorb,values,selected:choice}
}
export const finishes = [
  sample('smoke','烟晶色散','烟晶','ATOM63 观感参考 · 看内部轮廓的色差',0,0x85919c),
  sample('clear','光学亚克力','清透','近无色 · 看排线和金属卡扣',0,0xf7fcff,[1.49,2.6,.99,.07,.5,.34,.02,.03]),
  sample('satin','细砂雾透','细砂','细腻哑光 · 看刻度和细字的清晰度',1,0xeff6fc),
  sample('opal','乳白柔透','乳白','柔和透光 · 看白灯周围的散射',1,0xf7fafb,[1.48,5.1,.46,.5,.2,.27,.06,.06]),
  sample('flute','竖纹透镜','竖纹','平行细棱 · 横向转动看折射错位',2,0xd5e8ef,[1.52,4.4,.96,.12,.8,.32,.06,.69]),
  sample('prism','微棱晶格','微棱','交叉微棱 · 看高光如何随角度跳动',3,0xe8e3f1,[1.57,4.8,.96,.1,3.1,.4,.36,.52])
]
export const selectedPair=selected.sides.map(choice=>finishes.findIndex(f=>f.id===choice.id))
export const fresh = () => finishes.map(f=>({...f.values}))

// Physical transmission (incl. its built-in RGB dispersion and attenuation) stays
// inside Three. Offset the samples behind the whole part rather than painting RGB on it.
const uniforms = `
varying vec3 skinPos;
varying vec3 skinNorm;
vec3 skinWarp=vec3(0.);
uniform float skinSplit, skinMM, skinTexture, skinPattern, skinTint;
uniform vec3 skinExtent;
uniform float skinRadius;
`
const relief = `
vec3 materialP = skinPos;
vec3 face = abs(normalize(skinNorm));
vec3 labU = face.x>face.z ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
vec3 labV = vec3(0.,1.,0.);
vec3 localHalf = skinExtent;
if (face.y > max(face.x,face.z)) {
  labU=vec3(1.,0.,0.); labV=vec3(0.,0.,1.);
}
vec2 skinUV=vec2(dot(materialP,labU),dot(materialP,labV));
vec2 uvBounds=vec2(dot(localHalf,labU),dot(localHalf,labV));
vec2 q=abs(skinUV)-uvBounds+skinRadius;
float margin=max(0., skinRadius-length(max(q,vec2(0.)))-min(max(q.x,q.y),0.));
float bend = 1. - max(max(face.x,face.y),face.z);
float rim = max(smoothstep(.001,.17,bend),exp(-margin/(skinRadius*.50 + .15)));
float fView = 1.-max(0.,dot(normal,normalize(vViewPosition)));
float grazing = clamp(fView*fView,0.,1.);
float lineMask=clamp(.23*rim + .36*grazing,0.,1.);
vec2 slope = vec2(0.);
float wavePitch=skinExtent.x>50.?5.4:2.3;
float pixel = max(length(dFdx(skinUV)),length(dFdy(skinUV)));
float fadePattern=1.-smoothstep(wavePitch*.18,wavePitch*.56,pixel);
vec2 wave = skinUV*6.2831853/wavePitch;
if(skinPattern>2.5) {
  slope = vec2(sin(wave.x+wave.y)+sin(wave.x-wave.y),
               sin(wave.x+wave.y)-sin(wave.x-wave.y))*.31*fadePattern;
  slope=sign(slope)*pow(abs(slope),vec2(.72));
} else if(skinPattern>1.5) {
  slope = vec2(sin(wave.x)*.44+sin(2.*wave.x)*.074, 0.)*fadePattern;
} else if(skinPattern>.5) {
  vec3 m = fract(floor(materialP*22.)*vec3(.1031,.1030,.0973));
  m += dot(m,m.yzx+33.33);
  slope=(fract((m.xx+m.yz)*m.zy)-.5)*.19;
} else {
  // Very light mould undulation, specified in local rather than screen space.
  slope=vec2(sin(skinUV.x*.35+skinUV.y*.55)+sin(skinUV.y*.29), cos(skinUV.y*.26-skinUV.x*.24))*(.005+.085*skinTexture);
}
normal = normalize(normal + skinTexture*(mat3(viewMatrix)*(labU*slope.x + labV*slope.y)));
`
const finish=`
outgoingLight*=1.-(lineMask+.18*rim)*(.58+.39*skinTint);
#include <opaque_fragment>`

// Reuse Three's physical transmission buffer and its native dispersion samples.
// No added tint: flat light stays flat, only details behind the resin can split.
// Distance in mm keeps the result independent of viewport resolution and DPR.
const stock='vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );'
const transmission=T.ShaderChunk.transmission_pars_fragment
if(!transmission.includes(stock))throw new Error('请对照 Three 的色散采样位置更新透明材质。')
const opticsChunk=transmission
  .replace('vec4 transmittedLight;', 'vec4 transmittedLight=vec4(0.); vec3 centerRay=vec3(0.);')
  .replace('transmittedLight.a /= 3.0;', 'transmittedLight.a /= 3.0; transmittedLight.rgb=mix(centerRay,transmittedLight.rgb,.72);')
  .replace(stock,`
  vec3 local=skinPos/max(skinExtent,vec3(.01));
  vec3 viewN=mat3(viewMatrix)*n;
  vec3 localN=normalize(skinNorm);
  vec3 alongPanel=local-localN*dot(localN,local);
  vec2 radial=(mat3(viewMatrix)*alongPanel).xy;
  vec2 prism=vec2(-.38,.53)+radial*.83+viewN.xy*.74;
  float scale=skinExtent.x>50.?1.09:1.47;
  float sizeMM=pow(skinExtent.x*skinExtent.y*skinExtent.z,.33333333);
  float power=skinSplit*(.020+.010*clamp((ior-1.)/.6,0.,1.3))*scale;
  float zDist=max(.001,-(viewMatrix*vec4(position,1.)).z);
  vec2 imageScale=.5*vec2(projMatrix[0][0],projMatrix[1][1])*sizeMM*skinMM/zDist;
  vec2 channelOffset=(prism+skinWarp.xy*1.12)*imageScale*power*(float(i)-1.0);
  vec2 refractedField=skinWarp.xy*imageScale*(skinExtent.x>50.?.014:.029)*clamp(thickness/(skinMM*4.),.025,1.8)*clamp(2.*(ior-1.),0.,1.5);
  vec2 splitUV=refractionCoords+channelOffset+refractedField;
  vec4 transmissionSample=getTransmissionSample(splitUV,roughness,iors[i]);
  if(i==1)centerRay=transmissionSample.rgb;
`)

export function plastic({marks=false,box=null,clearFace=false}={}) {
  const wear=marks?makeWear():null
  const mat=new T.MeshPhysicalMaterial({
    color:0xffffff,metalness:0,roughness:.11,transmission:.97,ior:1.55,
    thickness:.004,attenuationDistance:.011,clearcoat:.25,clearcoatRoughness:.12,
    dispersion:1,envMapIntensity:.86,side:T.FrontSide,depthWrite:true,
  })
  const u={skinSplit:{value:0},skinMM:{value:box?1:.001},skinTexture:{value:0},skinPattern:{value:0},skinTint:{value:0},
    skinExtent:{value:new T.Vector3(158,83,43)},skinRadius:{value:16}}
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,u,wear?.u)
    shader.vertexShader=uniforms+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      skinPos = ${box?'position':'position*1000. - vec3(0.,skinExtent.y,-skinExtent.z)'};
      skinNorm = normal;
    `)
    shader.fragmentShader=uniforms+(wear?marksDecl:'')+shader.fragmentShader
      .replace('#include <transmission_pars_fragment>',clearFace?T.ShaderChunk.transmission_pars_fragment:opticsChunk)
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+relief)
      .replace('#include <lights_physical_fragment>',(wear?marksRelief:'')+'\n#include <lights_physical_fragment>\n'+(wear?'material.clearcoatRoughness=clamp(material.clearcoatRoughness+.48*wearCuts+.26*wearOil,0.,1.);':''))
      .replace('#include <opaque_fragment>',finish.replace('#include <opaque_fragment>',(wear?marksFinish:'')+(clearFace?'\noutgoingLight=vec3(dot(outgoingLight,vec3(.2126,.7152,.0722)));':'')+'\n#include <opaque_fragment>'))
  }
  mat.customProgramCacheKey=()=>['plastic',marks,!!box,clearFace].join(':')
  function apply(index,v,device,wearValues){
    wear?.apply(wearValues,device)
    const radio=device==='radio'
    if(clearFace){
      // The neutral optical window has no relationship to the casing recipe.
      mat.ior=1.49;mat.transmission=1;mat.roughness=.053
      mat.thickness=.00062;mat.attenuationColor.set(0xffffff)
      mat.clearcoat=.38;mat.clearcoatRoughness=.095;mat.dispersion=0
      return
    }
    const profile=finishes[index]
    mat.ior=v.ior;mat.transmission=v.transmission;mat.roughness=v.roughness
    mat.thickness=v.wall*(box?1:.001)
    mat.attenuationDistance=box?11:.011
    mat.attenuationColor.setHex(profile.absorb)
    mat.clearcoat=Math.max(.0001,v.coat)
    mat.clearcoatRoughness=.025+.36*v.roughness
    mat.dispersion=Math.max(.0001,v.dispersion)
    u.skinSplit.value=v.aberration
    u.skinTexture.value=v.pattern
    u.skinTint.value=index===0?1:0
    u.skinPattern.value=profile.structure
    u.skinExtent.value.set(...(radio?[21.6,37.35,9.7]:[158,83,43]))
    u.skinRadius.value=radio?4.3:17
    if(box){u.skinExtent.value.set(box[0]*.5,box[1]*.5,box[2]*.5);u.skinRadius.value=box[3]}
  }
  return {mat,apply}
}
