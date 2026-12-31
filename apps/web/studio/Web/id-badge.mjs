import * as T from 'three'
import {bindLanguageInk} from './language-ink.mjs'
import {makeWear} from '../materials/wear.mjs'

// The label sits on the flat part of the printer's front glass, inside its R5 return.
const centre=new T.Vector3(.3198,.36425,-.00366867)
const side=.0176,half=side/2,corner=.00165
const screen=new T.Box3(new T.Vector3(.3135,.328,-.0055),new T.Vector3(.3945,.372,-.0025))

function dieCut(){
  const edge=.00006,r=corner-edge,d=half-corner
  const outline=new T.Shape()
  for(let i=0;i<4;i++){
    const start=i*Math.PI*.5
    outline.absarc(i===0||i===3?d:-d,i<2?d:-d,r,start,start+Math.PI*.5)
  }
  outline.closePath()
  const geometry=new T.ExtrudeGeometry(outline,{
    depth:.00016,bevelThickness:edge,bevelSize:edge,bevelSegments:2,curveSegments:5
  })
  geometry.translate(0,0,-.00008)
  const {position,normal,uv}=geometry.attributes
  const tint=new T.BufferAttribute(new Float32Array(position.count*3),3)
  for(let i=0;i<position.count;i++){
    // The cut edge and adhesive reverse are unprinted.
    const front=normal.getZ(i)>.99
    if(front)uv.setXY(i,.5+position.getX(i)/side,.5+position.getY(i)/side)
    else uv.setXY(i,.04,.90)
    const tone=front?1:.63+.17*normal.getY(i)+.13*normal.getZ(i)
    tint.setXYZ(i,tone,tone,tone)
  }
  geometry.setAttribute('color',tint)
  geometry.computeBoundingBox()
  return geometry
}

// Web/main loads SPACE Ink before creating the machine. Align the ink bounds,
// including the descender of “printer”, rather than the font's line box.
function imprint(map,zh){
  const ctx=map.image.getContext('2d')
  ctx.fillStyle='#fff9e9';ctx.fillRect(0,0,512,512)
  ctx.fillStyle='#ff702e';ctx.fillRect(0,350,512,162)
  ctx.font='400 256px "SPACE Ink"'
  ctx.fillStyle='#141c22'
  function type(text,x,y,w,h){
    const m=ctx.measureText(text)
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(w/(m.actualBoundingBoxRight+m.actualBoundingBoxLeft),h/(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent))
    ctx.fillText(text,m.actualBoundingBoxLeft,m.actualBoundingBoxAscent)
    ctx.restore()
  }
  type('ID',57,37,398,278)
  if(zh)type('打印机',71,376,370,108)
  else type('printer',47,379,418,103)
  map.needsUpdate=true
}

// The same synthetic ridge texture used by the acrylic shell. The film is
// fixed to the glass and has no pick target, depth writes or animation clock.
function contactFilm(){
  const material=new T.ShaderMaterial({
    uniforms:{oil:makeWear().u.marksOil},
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 mm;
      varying vec3 sight;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        mm=position.xy*1000.;
        sight=-view.xyz*mat3(modelViewMatrix);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      uniform sampler2D oil;
      varying vec2 mm;
      varying vec3 sight;
      float contact(vec2 p){
        float residue=texture2D(oil,p*.5+.5).r;
        // At room scale the 0.5 mm furrows are subpixel. Preserve the loop
        // direction with a lower frequency that fades before it aliases.
        float footprint=max(fwidth(p.x),fwidth(p.y));
        vec2 q=p+vec2(.21*p.y+.13*p.y*p.y-.11,.11-.115*p.x*p.x);
        q.x+=.042*sin(p.y*5.+1.9*p.x);
        q.y+=.022*sin(p.x*6.+p.y);
        q.y*=q.y<0.?.40:1.09;
        float phase=.195*atan(q.y,q.x+.001)+.055*sin(10.*p.x+5.*p.y);
        float ring=length(q);
        float ridges=6.2831853*(ring*7.68+phase);
        float distant=6.2831853*(ring*4.35+phase);
        float wave=mix(cos(ridges),cos(distant),smoothstep(.044,.079,footprint));
        float ridge=smoothstep(-.18,.64,wave);
        float pressure=(1.-smoothstep(.51,1.,length(p)));
        float broad=(.12+1.13*ridge)*residue+pressure*.26*ridge;
        float visible=smoothstep(.006,.022,footprint)*(1.-smoothstep(.124,.207,footprint));
        return mix(residue,broad,visible);
      }
      void main(){
        vec2 a=mat2(.940,.342,-.342,.940)*(mm+vec2(2.8,-1.8))/vec2(9.4,11.4);
        vec2 b=mat2(.966,-.259,.259,.966)*(mm-vec2(4.4,-1.55))/vec2(8.15,10.4);
        float first=contact(a);
        float second=contact(b);
        vec3 r=reflect(-normalize(sight),vec3(0.,0.,1.));
        float key=pow(max(0.,dot(r,normalize(vec3(-.46,-.30,.84)))),78.);
        float strip=pow(max(0.,dot(r,normalize(vec3(-.65,-.20,.74)))),130.);
        float amount=first*(.012+.268*key+.116*strip)+second*(.006+.135*key+.113*strip);
        gl_FragColor=vec4(.94,.976,1.,min(.216,amount));
        #include <colorspace_fragment>
      }`
  })
  const film=new T.Mesh(new T.PlaneGeometry(.033,.031),material)
  film.position.set(.3641,.34565,-.003822)
  film.name='T_ScreenContact'
  film.renderOrder=16
  film.raycast=()=>{}
  return film
}

export function bindIDBadge(a){
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=512
  const map=new T.CanvasTexture(sheet)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const material=new T.MeshBasicMaterial({map,vertexColors:true,toneMapped:false,transparent:true,depthWrite:true})
  bindLanguageInk(a,material,true)
  const sticker=new T.Mesh(dieCut(),material)
  sticker.name='T_IDSticker'
  sticker.position.copy(centre)
  sticker.rotation.z=T.MathUtils.degToRad(18)
  sticker.renderOrder=17
  const film=contactFilm()
  a.root.add(sticker,film)
  let zh=document.documentElement.lang.startsWith('zh')
  imprint(map,zh)

  const cursor=new T.Vector2(),held=new T.Vector2(),point=new T.Vector3()
  const local=new T.Ray(),inverse=new T.Matrix4(),hits=[]
  let hot=false,actual=false,lift=0
  function hit(ray){
    if(!a.root.visible||!sticker.visible)return null
    sticker.updateWorldMatrix(true,false)
    local.copy(ray.ray).applyMatrix4(inverse.copy(a.root.matrixWorld).invert())
    if(local.direction.z>=-.04)return null
    const [w,h]=a.size
    const q=ray.ray.at(1,point).project(ray.camera)
    cursor.set(q.x*w*.5,q.y*h*.5)
    hits.length=0
    ray.intersectObject(sticker,false,hits)
    actual=hits.length!==0
    if(actual)return {id:'idSticker',d:hits[0].distance}
    // Do not alter the orbit. A genuine desktop hover can outlive the camera
    // settling under a stationary pointer, but not a move towards the screen.
    const stationary=!a.turnCabinet&&hot&&cursor.distanceToSquared(held)<4
    if(!stationary&&!a.turnCabinet)return null
    if(!stationary){
      if(local.intersectsBox(screen))return null
      const depth=(centre.z-local.origin.z)/local.direction.z
      if(local.at(depth,point).y<centre.y-.013)return null
    }
    sticker.getWorldPosition(point)
    const d=point.distanceTo(ray.ray.origin)
    point.project(ray.camera)
    const dx=point.x*w*.5-cursor.x,dy=point.y*h*.5-cursor.y
    const radius=stationary?Math.min(w,h)*.092:13
    if(dx*dx+dy*dy>radius*radius)return null
    // Only the empty bezel receives extra reach. Any physical SD card,
    // button or neighbouring control under the finger stays ahead of it.
    return {id:'idSticker',d:d+.20}
  }
  function hover(on){
    if(on&&(!hot||actual))held.copy(cursor)
    if(hot===on)return
    hot=on;a.invalidate()
  }
  function tick(now,dt){
    const language=document.documentElement.lang.startsWith('zh')
    const changed=zh!==language
    if(changed){zh=language;imprint(map,zh)}
    const target=hot?1:0
    if(lift===target)return changed
    lift=a.reduced?target:T.MathUtils.damp(lift,target,23,dt)
    if(Math.abs(lift-target)<.001)lift=target
    sticker.position.z=centre.z+.00029*lift
    sticker.position.y=centre.y+.00046*lift
    sticker.scale.set(1+.041*lift,1+.041*lift,1)
    return true
  }
  function dispose(){
    film.removeFromParent();film.geometry.dispose();film.material.dispose()
    sticker.removeFromParent()
    sticker.geometry.dispose();material.dispose();map.dispose()
  }
  return {sticker,hit,hover,tick,dispose}
}
