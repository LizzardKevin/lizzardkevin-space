import * as T from 'three'
import {inkVertex,inkFragment,setInkGrid} from './ink.mjs'
import {opening} from './opening.mjs'

const {clamp,smoothstep}=T.MathUtils
const slideSeconds=6,dissolve=.62
const vertexShader=inkVertex+`
  varying vec2 local;
  void main(){
    local=uv;
    vec4 eye=modelViewMatrix*vec4(position,1.);
    inkView(eye);
    gl_Position=projectionMatrix*eye;
  }`
const fragmentShader=inkFragment+`
  varying vec2 local;
  uniform sampler2D photoA,photoB,letters;
  uniform vec2 fitA,fitB,grid,typeGrid;
  uniform vec4 atlas,rail;
  uniform float ratio,phase,amount,blend,read,paperLight;
  uniform bool playingFilm,spread;
  float grain(vec2 p){
    return fract(52.982*fract(dot(p,vec2(.06711,.005837))));
  }
  vec4 expose(sampler2D frame,vec2 fit,vec2 uv){
    vec2 q=(uv-.5)*fit+.5;
    vec2 edge=min(q,1.-q)/fit;
    vec2 feather=spread?vec2(.10,.068):vec2(.136,.134);
    float w=smoothstep(.0,feather.x,edge.x*ratio)*smoothstep(.0,feather.y,edge.y);
    vec4 c=texture2D(frame,q);
    return vec4(c.rgb,c.a*w);
  }
  void main(){
    vec2 g=local*grid;
    vec2 cell=floor(g);
    float n=grain(cell);
    float period=1./max(.0001,max(fwidth(g.x),fwidth(g.y)));
    float detail=smoothstep(.93,2.82,period);
    float sweep=smoothstep(-.17,.125,1.43*amount-local.x+.062*(n-.5));
    float wave=sin(local.y*14.+phase*1.28+sin(local.x*7.-phase*.87));
    float scan=exp(-44.*abs(fract(local.y*.58+local.x*.096-phase*.155)-.5));
    vec2 uv=mix(local,(cell+.5)/grid,.65*detail);
    uv.x+=wave*.00074*(.52+scan)+(1.-sweep)*.017*(n-.5);
    vec3 c=vec3(0.);
    float a=0.;
    if(read<1.){
      // Transferred ImageBitmaps use a top-left origin.
      vec4 photo=expose(photoA,fitA,playingFilm?vec2(uv.x,1.-uv.y):uv);
      if(blend>0.){
        float f=smoothstep(-.09,.09,blend*1.22-.09-n*.78-local.x*.22);
        vec4 next=expose(photoB,fitB,uv);
        float w=mix(photo.a,next.a,f);
        photo=vec4(mix(photo.rgb*photo.a,next.rgb*next.a,f)/max(w,.0001),w);
      }
      vec2 sub=abs(fract(g)-.5);
      float spot=length(sub);
      float aperture=1.-smoothstep(.30,.488,spot);
      float power=mix(.66,aperture,detail);
      float l=dot(photo.rgb,vec3(.2126,.7152,.0722));
      c=max(vec3(.0),mix(vec3(l),photo.rgb,1.09));
      c=c*vec3(.945,1.,1.026)*(.83+.23*power)+vec3(.004,.012,.019);
      c+=vec3(.096,.166,.211)*(scan*.24+(1.-sweep)*.54)*power;
      c+=vec3(.011,.024,.027)*max(.0,wave)*(.36+.59*power);
      float dots=(playingFilm||spread)?(.68+.29*power):(.462+.486*power);
      a=photo.a*(dots+.033*(n-.5));
    }
    if(read>0.){
      float morph=smoothstep(-.13,.13,read*1.34-.17-local.x+.075*(n-.5));
      float top=1.-local.y;
      float y=(top-atlas.x)*atlas.z+atlas.w;
      vec2 uvText=vec2(local.x,1.-y);
      vec2 pos=vec2(local.x,top);
      float fade=smoothstep(atlas.x-.005,atlas.x+.026,top)*(1.-smoothstep(atlas.y-.026,atlas.y+.005,top));
      float bar=inkRail(pos,rail.xyz,rail.w*fade);
      vec4 layer=blackType(letters,pos,uvText,typeGrid,atlas.z,fade,phase,bar);
      float glyph=layer.a;
      vec3 text=layer.rgb;
      float opacity=mix(a,glyph,morph);
      c=mix(c*a,text*glyph,morph)/max(opacity,.0001);
      a=opacity;
    }
    gl_FragColor=vec4(c,a*sweep*smoothstep(.0,.24,amount)*paperLight);
    #include <colorspace_fragment>
  }`

// Keep the chosen type size. Only the visible rows and a small scroll buffer
// occupy GPU memory, even for introductions longer than the device texture limit.
const cnWords=new Intl.Segmenter('zh-CN',{granularity:'word'})
const enWords=new Intl.Segmenter('en',{granularity:'word'})
export function wrap(ctx,text,limit){
  const segmenter=document.documentElement.lang==='en'?enWords:cnWords
  const rows=[]
  for(const paragraph of String(text).trim().split(/\r?\n/)){
    if(!paragraph.trim()){rows.push('');continue}
    const tokens=[]
    for(const {segment:word} of segmenter.segment(paragraph)){
      if(tokens.length&&(/^[，。！？、…）】”’％%.,!?：；]/.test(word)||/[（【“‘]$/.test(tokens.at(-1))))tokens[tokens.length-1]+=word
      else if(ctx.measureText(word).width>limit)tokens.push(...word)
      else tokens.push(word)
    }
    const widths=tokens.map(word=>ctx.measureText(word).width)
    const lines=max=>{
      let line='',width=0
      const set=[]
      for(let i=0;i<tokens.length;i++){
        if(line&&width+widths[i]>max){set.push(line.trim());line='';width=0}
        if(!line&&!tokens[i].trim())continue
        line+=tokens[i];width+=widths[i]
      }
      if(line.trim())set.push(line.trim())
      return set
    }
    let set=lines(limit)
    if(set.length>1&&set.length<=12){
      const target=widths.reduce((sum,w)=>sum+w,0)/set.length
      for(let m=target;m<limit;m+=limit*.025){
        const next=lines(m)
        if(next.length===set.length){set=next;break}
      }
    }
    rows.push(...set)
  }
  return rows
}
function projectedWidth(a,ratio){
  const [w,h]=a.size,mobile=w/h<.91
  return Math.max(1,Math.round(Math.min(w*(mobile?.79:.397),h*ratio*(mobile?.286:.516))))
}
function printIntro(text,ratio,width,u){
  const c=document.createElement('canvas'),ctx=c.getContext('2d')
  const W=1080,H=W/ratio
  const preferred=Math.round(W*(document.documentElement.lang==='en'?clamp(19/width,.049,.083):clamp(20.5/width,.062,.106)))
  const limit=.829*W
  let size=preferred,step,font,rows
  // Fit a final short line on the same sheet without shrinking long notes.
  for(;;){
    step=Math.ceil(1.42*size)
    font='400 '+size+'px "SPACE Ink","Microsoft YaHei","PingFang SC",sans-serif'
    ctx.font=font
    rows=wrap(ctx,text,limit)
    const extra=rows.length-Math.floor(H*.874/step)
    if(extra!==1||size<=preferred*.92)break
    size--
  }
  const count=Math.min(rows.length,Math.max(1,Math.floor(H*.874/step)))
  const slots=Math.min(count+6,rows.length)
  const inset=.5*(H-count*step)/H
  const max=Math.max(0,(rows.length-count)*step*width/W)
  const length=Math.max(.1,count/Math.max(1,rows.length))
  const track=1-2*inset
  c.width=W;c.height=slots*step
  ctx.font=font;ctx.textBaseline='middle';ctx.fillStyle='#000'
  const start=max?W*.072:(W-Math.min(limit,rows.reduce((m,row)=>Math.max(m,ctx.measureText(row).width),0)))*.5
  const texture=new T.CanvasTexture(c)
  texture.anisotropy=4
  setInkGrid(u.typeGrid.value,width,ratio)
  let first=-1
  function at(px){
    const y=px*W/width
    if(first<0||y<first*step-.001||y+count*step>(first+slots)*step+.001){
      first=clamp(Math.floor(y/step)-3,0,rows.length-slots)
      ctx.clearRect(0,0,W,c.height)
      for(let i=0;i<slots;i++)ctx.fillText(rows[i+first],start,(i+.548)*step,limit)
      texture.needsUpdate=true
    }
    u.atlas.value.set(inset,1-inset,H/c.height,(y-first*step)/c.height)
    const top=inset+(max?px/max:0)*track*(1-length)
    u.rail.value.set(.952,top,top+track*length,max?1:0)
  }
  return {texture,width,max,at,railSpan:track*(1-length),railHit(uv){
    if(!max||!uv||Math.abs(uv.x-.952)>clamp(14/width,.018,.063))return null
    const y=1-uv.y
    if(y<inset-.035||y>1-inset+.035)return null
    return clamp((y-inset-length*track*.5)/(track*(1-length)),0,1)
  }}
}
function loadPhoto(src){
  if(Array.isArray(src)){
    const image=document.createElement('canvas')
    const loaded=Promise.all(src.map(url=>loadPhoto(url).loaded)).then(pages=>{
      const h=image.height=Math.min(900,...pages.map(p=>p.naturalHeight))
      const widths=pages.map(p=>Math.round(h*p.naturalWidth/p.naturalHeight))
      image.width=widths.reduce((a,b)=>a+b,0)
      const ink=image.getContext('2d')
      let x=0
      for(const [i,p] of pages.entries()){
        ink.drawImage(p,x,0,widths[i],h)
        x+=widths[i]
      }
      return image
    })
    return {src,image,loaded,texture:null}
  }
  const image=new Image()
  image.crossOrigin='anonymous';image.decoding='async';image.src=src
  const photo={image,src,texture:null}
  photo.loaded=image.decode().then(()=>image)
  return photo
}
function contain(fit,ratio,image){
  const aspect=image.width/image.height
  fit.value.set(Math.max(1,ratio/aspect),Math.max(1,aspect/ratio))
}
function upload(photo,u,fit,ratio){
  const map=photo.texture=new T.Texture(photo.image)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;map.needsUpdate=true
  u.value=map
  contain(fit,ratio,photo.image)
}

export function createGallery(a){
  const u={
    paperLight:{value:1},playingFilm:{value:false},spread:{value:false},photoA:{value:null},photoB:{value:null},letters:{value:null},
    fitA:{value:new T.Vector2(1,1)},fitB:{value:new T.Vector2(1,1)},
    grid:{value:new T.Vector2(168,112)},typeGrid:{value:new T.Vector2()},
    atlas:{value:new T.Vector4()},rail:{value:new T.Vector4()},
    ratio:{value:1.5},phase:{value:0},amount:{value:0},blend:{value:0},read:{value:0}
  }
  const material=new T.ShaderMaterial({uniforms:u,vertexShader,fragmentShader,depthWrite:false,transparent:true,toneMapped:false})
  const panel=new T.Mesh(new T.PlaneGeometry(1,1),material)
  panel.name='SPACE_Project';panel.frustumCulled=false;panel.renderOrder=14;panel.visible=false
  let warm=null,item=null,current=null,next=null,open=false,ready=false,reading=false
  let index=0,elapsed=0,now=null,revision=0
  let page=null,offset=0,target=0
  let film=null,foreground=true
  function setForeground(value){
    foreground=value
    if(!value)film?.stop()
    now=null
    a.invalidate()
  }
  function endFilm(){
    film?.dispose()
    film=null
    u.playingFilm.value=false
  }
  function preload(work){
    const src=work.photos[0]
    if(current?.src===src)return current.loaded
    if(warm?.src!==src){
      warm=loadPhoto(src)
      warm.loaded.catch(()=>{if(warm?.src===src)warm=null})
    }
    return warm.loaded
  }
  function release(){
    revision++
    endFilm()
    current?.texture?.dispose();next?.texture?.dispose();u.letters.value?.dispose()
    u.photoA.value=u.photoB.value=u.letters.value=null
    current=next=item=null
    panel.visible=ready=reading=false;page=null;offset=target=0
    u.amount.value=u.read.value=u.blend.value=0
    now=null;elapsed=0;index=0
  }
  function show(work){
    release()
    item=work;open=true
    const id=revision,src=work.photos[0]
    u.spread.value=Array.isArray(src)
    current=warm?.src===src?warm:loadPhoto(src);warm=null
    current.loaded.then(image=>{
      if(id!==revision||!open)return
      const ratio=u.ratio.value=clamp(image.width/image.height,.86,1.61)
      upload(current,u.photoA,u.fitA,ratio)
      u.photoB.value=u.photoA.value
      u.fitB.value.copy(u.fitA.value)
      if(work.preview&&!a.reduced)film=opening(work.id,a.invalidate)
      ready=true;a.invalidate()
    }).catch(e=>{if(id===revision)console.error('作品首图不可用',work.title,e)})
    a.invalidate()
  }
  function hide(){
    open=false
    release()
    a.invalidate()
  }
  function typeset(){
    const width=Math.round(panel.userData.projectedWidth||projectedWidth(a,u.ratio.value))
    const lang=document.documentElement.lang==='en'?'en':'zh'
    if(page&&page.width===width&&page.lang===lang)return
    const fraction=page?.max?target/page.max:0
    page?.texture.dispose()
    page=printIntro(lang==='en'?item.en.intro:item.intro,u.ratio.value,width,u)
    page.lang=lang
    u.letters.value=page.texture
    offset=target=page.max*fraction;page.at(offset)
  }
  function toggle(){
    if(!open||!ready)return false
    if(!reading)typeset()
    reading=!reading
    if(reading)film?.stop()
    now=null
    a.invalidate()
    return reading
  }
  function scroll(delta){
    if(!reading||!page.max)return false
    target=clamp(target+delta,0,page.max)
    if(a.reduced){offset=target;page.at(offset)}
    a.invalidate()
    return true
  }
  function scrollTo(fraction){
    if(!reading||!page.max)return false
    offset=target=clamp(fraction,0,1)*page.max
    page.at(offset);a.invalidate()
    return true
  }
  function beginDrag(uv){
    if(!reading||!page.max)return null
    const hit=page.railHit(uv)
    const rail=hit!=null
    if(rail){
      const {y,z}=u.rail.value
      // Keep the actual grab point when the thumb is already under the finger.
      if(1-uv.y<y||1-uv.y>z)scrollTo(hit)
    }
    return {rail,v:uv.y,start:offset/page.max,slope:rail?-1/page.railSpan:page.width/u.ratio.value/page.max}
  }
  function drag(grip,v){
    if(grip&&v!=null)scrollTo(grip.start+(v-grip.v)*grip.slope)
  }
  function stage(){
    const id=revision
    const nextIndex=(index+1)%item.photos.length
    next=loadPhoto(item.photos[nextIndex])
    next.index=nextIndex
    next.loaded.then(()=>{
      if(id!==revision||!open)return
      upload(next,u.photoB,u.fitB,u.ratio.value)
      a.invalidate()
    }).catch(e=>{if(id===revision)console.error('作品轮播图不可用',item.title,e)})
  }
  function tick(t,dt,amount){
    if(!ready)return false
    let dirty=u.amount.value!==amount
    u.amount.value=amount;panel.visible=amount>0
    const delta=now===null?0:Math.max(0,t-now)
    now=t
    if(!panel.visible){film?.stop();return dirty}
    if(reading){
      typeset()
      if(offset!==target){
        offset=a.reduced?target:T.MathUtils.damp(offset,target,22,Math.min(dt,.1))
        if(Math.abs(target-offset)<.15)offset=target
        page.at(offset);dirty=true
      }
    }
    const goal=reading?1:0
    if(goal!==u.read.value){
      const step=Math.min(.11,dt)/(reading?.38:.29)
      u.read.value=a.reduced?goal:clamp(u.read.value+(reading?step:-step),0,1)
      dirty=true
    }
    const width=a.size[0]
    // Keep fine architectural details legible in a moving projection.
    const cols=clamp(Math.round(width*(width<700?.79:.393)/27)*8,80,304)*((u.playingFilm.value||u.spread.value)?1.5:1)
    if(cols!==u.grid.value.x||u.grid.value.y!==Math.round(cols/u.ratio.value)){
      u.grid.value.set(cols,Math.round(cols/u.ratio.value));dirty=true
    }
    u.phase.value=a.reduced?0:t
    const presenting=open&&foreground&&!document.hidden&&!reading&&u.read.value===0&&amount>=.995&&u.paperLight.value===1
    if(film){
      film.update(presenting)
      const frame=film.texture
      if(frame&&presenting&&u.photoA.value!==frame){
        u.photoA.value=frame
        contain(u.fitA,u.ratio.value,frame.image)
        u.playingFilm.value=true
        dirty=true
      }
      if(!film.finished)return dirty
      // B still holds the original spread, even while A plays widescreen
      // frames. Crossfade back to it without a second image request.
      if(u.playingFilm.value&&presenting){
        elapsed+=Math.min(delta,.1)
        u.blend.value=smoothstep(elapsed,0,dissolve)
        dirty=true
      }
      if(u.playingFilm.value&&elapsed<dissolve)return dirty
      endFilm()
      u.photoA.value=current.texture;u.fitA.value.copy(u.fitB.value)
      elapsed=u.blend.value=0
      return true
    }
    if(presenting&&item.photos.length>1){
      elapsed+=delta
      if(!next&&elapsed>=slideSeconds-1.72)stage()
      if(next?.texture){
        const f=a.reduced?0:smoothstep(elapsed,slideSeconds-dissolve,slideSeconds)
        if(f!==u.blend.value){u.blend.value=f;dirty=true}
        if(elapsed>=slideSeconds){
          endFilm()
          current.texture.dispose();current=next;next=null
          u.photoA.value=current.texture;u.fitA.value.copy(u.fitB.value)
          u.blend.value=0;index=current.index
          elapsed=0;dirty=true
        }
      }
    }
    return dirty
  }
  return {panel,preload,show,hide,tick,toggle,scroll,scrollTo,beginDrag,drag,setForeground,hover(){},
    railHit(uv){return reading?page.railHit(uv):null},
    get reading(){return reading},get scrollable(){return reading&&page.max>0},
    get scrollTop(){return offset},get scrollMax(){return page?.max||0},
    get ratio(){return u.ratio.value},get index(){return index},get ready(){return ready},
    dispose(){release();warm=null;panel.removeFromParent();panel.geometry.dispose();material.dispose()}}
}
