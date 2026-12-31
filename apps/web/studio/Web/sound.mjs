import * as T from 'three'
import {mixer} from './mixer.mjs'

export function sound(a,spec){
 const amp=spec.drivers.map(d=>({...d,object:a.chosen(d.node),z:a.chosen(d.node).position.z}))
 const ringing={value:new T.Vector2()}
 // The sheet is invisible at rest. At a transient the refracted view of the real grille
 // moves a fraction of a millimetre along the pressure front.
 const air=new T.MeshPhysicalMaterial({transmission:1,transparent:true,ior:1.095,roughness:0,thickness:.0031,
   color:0xffffff,reflectivity:.009,specularIntensity:.01,depthWrite:false,envMapIntensity:.1})
 air.onBeforeCompile=s=>{
    s.uniforms.pulse=ringing
    s.vertexShader='varying vec2 loc;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nloc=position.xy;')
    s.fragmentShader='varying vec2 loc;uniform vec2 pulse;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      float radius=length(loc);
      float strength=pulse.y*exp(-pow(abs(radius-pulse.x)*205.,2.))*(1.-smoothstep(.047,.059,radius));
      if(strength<.002)discard;
      diffuseColor.a=clamp(1.28*strength,0.,.82);
      vec3 pressure=vec3(sin((radius-pulse.x)*408.)*normalize(loc+vec2(.00001))*strength*.43,0.);
      normal=normalize(normal+mat3(viewMatrix)*pressure);
    `).replace('#include <opaque_fragment>','outgoingLight+=vec3(strength*.012);\n#include <opaque_fragment>')
 }
 const wave=new T.Mesh(new T.RingGeometry(.001,.059,88,2),air)
 wave.name='AcousticFront'
 wave.position.fromArray(spec.drivers[0].center);wave.position.z=-.00297
 wave.visible=false;wave.raycast=()=>{};a.root.add(wave)
 const fx=mixer(spec.foley,spec.strings)
 let levels=[0,0],bass=0,peak=0,trigger=-1000
 function tick(t,dt,setLevels,phones){
    const running=fx.audible,channels=fx.channels
    if(!running&&Math.max(...levels)<.002&&t-trigger>530){
       if(wave.visible||Math.abs(amp[0].object.position.z-amp[0].z)>1e-7){
          for(const d of amp)d.object.position.z=d.z
          wave.visible=false;setLevels(0,0);a.invalidate()
       }
       return false
    }
    let energy=0
    channels.forEach(({analyzer,wave,bins},i)=>{
       analyzer.getFloatTimeDomainData(wave);analyzer.getByteFrequencyData(bins)
       let e=0
       for(const val of wave)e+=val*val
       const power=running?T.MathUtils.clamp(Math.sqrt(e/wave.length)*4.2,0,1):0
       levels[i]=T.MathUtils.damp(levels[i],power,power>levels[i]?42:10,dt)
       energy+=running?(bins[1]+bins[2]+bins[3]+bins[4])/2040:0
    })
    const v=a.settings.active
    setLevels(levels[0],levels[1],t*.001)
    peak=T.MathUtils.damp(peak,energy,4.8,dt)
    bass=T.MathUtils.damp(bass,Math.max(0,energy-peak)*3.8,18,dt)
    const attack=Math.min(1,bass+.21*energy)
    if(energy-peak>.036&&t-trigger>265)trigger=t
    const age=(t-trigger)/500
    wave.visible=!a.touch&&running&&!phones&&age>=0&&age<1&&v.ripple>0&&!a.reduced
    ringing.value.set(.009+.049*age,Math.max(0,1-age)*v.ripple)
    amp.forEach((d,k)=>{d.object.position.z=d.z+(a.reduced||!running||phones?0:.001*d.strokeMM*v.beat*attack*Math.sin(t*(k?.083:.051)))})
    return true
 }
 fx.tick=tick;fx.levels=levels
 return fx
}
