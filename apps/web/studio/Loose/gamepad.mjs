import * as T from 'three'
import {assemble} from '../Web/assemble.mjs'
import {stroke,viewport} from '../Web/throw.mjs'
import {bindKnight} from './knight.mjs'
import {deskShadow} from '../Web/desk-tone.mjs'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const V=T.Vector3, PI=Math.PI, clamp=T.MathUtils.clamp
const mm=.001, table=-.022
function texture(w,h,draw,colour=true) {
  const canvas=document.createElement('canvas')
  canvas.width=w; canvas.height=h
  draw(canvas.getContext('2d'),w,h)
  const tex=new T.CanvasTexture(canvas)
  if(colour) tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=8
  return tex
}
const material=(color,roughness=.56,metalness=.06,props={})=>new T.MeshStandardMaterial({color,roughness,metalness,...props})
function group(parent,name,x=0,y=0,z=0){
  const obj=new T.Group()
  obj.name='Pad_'+name
  obj.position.set(x,y,z)
  parent.add(obj)
  return obj
}
function mesh(parent,geometry,mat,x=0,y=0,z=0) {
  const obj=new T.Mesh(geometry,mat)
  obj.position.set(x,y,z)
  parent.add(obj)
  return obj
}
const box=(parent,mat,x,y,z,w,h,d,r)=>mesh(parent,new RoundedBoxGeometry(w,h,d,3,r),mat,x,y,z)
function lathe(parent,mat,profile,x=0,y=0,z=0) {
  return mesh(parent,new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),48),mat,x,y,z)
}
function ring(parent,mat,x,y,z,r,t) {
  const o=mesh(parent,new T.TorusGeometry(r,t,8,52),mat,x,y,z)
  o.rotation.x=PI/2
  return o
}
// Artwork is drawn in millimetres on the housing, with no game textures.
// The control centres and the 152 x 106 mm envelope follow the front view.
function shellPrint(back) {
  let seed=6217
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  return texture(1536,1152,(ctx,w,h)=>{
    ctx.scale(w/160,h/120);ctx.translate(80,60)
    ctx.fillStyle='#35363b';ctx.fillRect(-80,-60,160,120)
    const gradient=ctx.createLinearGradient(0,-51,0,26)
    ;['#55565a','#3d3f44','#2a2b31'].forEach((c,i)=>gradient.addColorStop(i*.5,c))
    ctx.fillStyle=gradient;ctx.fillRect(-80,-60,160,120)
    ctx.save()
    ctx.translate(-13,-12);ctx.rotate(-.46)
    ctx.strokeStyle='rgba(12,14,17,.24)';ctx.lineWidth=.62
    for(let j=-3;j<=3;j++)for(let i=-4;i<=4;i++){
      ctx.save();ctx.translate(22*i,16*j)
      ctx.rotate(.25*Math.sin(i*3+j))
      ctx.beginPath();ctx.roundRect(-6,-4,13,8,3);ctx.stroke()
      ctx.beginPath();ctx.moveTo(-5,1);ctx.lineTo(-2,-1);ctx.lineTo(1,2);ctx.lineTo(5,-2);ctx.stroke()
      ctx.beginPath();ctx.arc(-3.5,-1.8,1,0,2*PI);ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
    function splash(x,z,r){
      ctx.save();ctx.translate(x,z)
      ctx.fillStyle='rgba(9,11,15,.85)'
      ctx.beginPath()
      const n=18
      for(let i=0;i<n;i++){
        const a=2*PI*i/n,dx=Math.cos(a),dy=Math.sin(a)
        const len=r*(.89+rand()**3*1.95),tip=.32+rand()*.91
        const pt=(s,t)=>[s*dx-t*dy,s*dy+t*dx]
        if(i===0)ctx.moveTo(...pt(.72*r,-.145*r))
        ctx.bezierCurveTo(...pt(r,-r*.06),...pt(len-tip,-tip),...pt(len,-tip))
        ctx.bezierCurveTo(...pt(len+1.6*tip,-tip),...pt(len+1.2*tip,tip),...pt(len,tip))
        ctx.bezierCurveTo(...pt(len-tip,tip),...pt(.83*r,0),...pt(.72*r,.143*r))
      }
      ctx.closePath();ctx.fill()
      for(let i=0;i<15;i++){
        const a=2*PI*rand(),s=r*(1.3+rand()*1.15)
        ctx.beginPath();ctx.arc(Math.cos(a)*s,Math.sin(a)*s,rand()*.95+.23,0,PI*2);ctx.fill()
      }
      ctx.restore()
    }
    for(const args of (back?[[-44,-18,10],[31,-20,11],[12,5,8],[-23,7,7]]:[[-44,-29,13],[-34,11,11],[-20,-12,9],[34,3,13],[51,-24,9],[26,-41,7],[2,10,7]]))splash(...args)
    ctx.fillStyle='#15171b';ctx.textAlign='center'
    if(!back){
      ctx.save();ctx.translate(0,-36.4);ctx.scale(.89,.87)
      ctx.beginPath();ctx.roundRect(-5.5,-5.5,11,11,3.3);ctx.fill()
      ctx.fillStyle='#808184'
      ctx.beginPath();ctx.roundRect(-4.55,-4.55,3.95,9.05,1.85);ctx.fill()
      ctx.beginPath();ctx.arc(2.8,.65,1.12,0,2*PI);ctx.fill()
      ctx.fillStyle='#121318';ctx.fillRect(-.39,-6,.82,12)
      ctx.beginPath();ctx.arc(-2.67,-1.38,1.07,0,2*PI);ctx.fill()
      ctx.font='bold 2.3px Arial';ctx.fillText('N I N T E N D O',0,8.35)
      ctx.font='900 3.86px Arial';ctx.fillText('SWITCH',0,12.12);ctx.restore()
    } else {
      ctx.save();ctx.scale(-1,1)
      ctx.fillStyle='#45464b';ctx.beginPath();ctx.roundRect(-13,-19.6,26,6,3);ctx.fill()
      ctx.strokeStyle='#191a1f';ctx.lineWidth=.58;ctx.stroke()
      ctx.fillStyle='#191a1f';ctx.font='bold 4.3px Arial';ctx.fillText('Nintendo',0,-15)
      ctx.restore()
    }
    for(const side of [-1,1]) {
      ctx.save();ctx.scale(side,1)
      ctx.beginPath();ctx.moveTo(69,-20)
      ctx.bezierCurveTo(62,-10,48,10,36,23)
      ctx.lineTo(32,60);ctx.lineTo(82,60);ctx.lineTo(82,-30);ctx.closePath()
      ctx.strokeStyle='#14141a';ctx.lineWidth=.65;ctx.stroke()
      ctx.clip()
      ctx.fillStyle=side<0?'#414dae':'#d6ee39';ctx.fillRect(0,-60,80,120)
      for(let j=-14;j<38;j++)for(let i=20;i<54;i++){
        const x=i*1.4+(j%2)*.7,y=j*1.4
        ctx.fillStyle='rgba(0,0,0,.18)'
        ctx.beginPath();ctx.arc(x,y,.235,0,PI*2);ctx.fill()
        ctx.fillStyle='rgba(255,255,255,.25)'
        ctx.beginPath();ctx.arc(x,y+.18,.17,0,PI*2);ctx.fill()
      }
      ctx.restore()
    }
    if(!back)for(const [x,z,r] of [[-42,-21,14],[20,0,14],[-23,0,13],[40,-21,19],[-18.8,-32,5],[18.8,-32,5],[-10.7,-21,4],[10.7,-21,5]]){
      const shade=ctx.createRadialGradient(x,z,r*.46,x,z,r*1.27)
      shade.addColorStop(0,'rgba(0,0,0,.88)');shade.addColorStop(1,'rgba(0,0,0,0)')
      ctx.fillStyle=shade;ctx.fillRect(x-r*1.4,z-r*1.4,r*2.8,r*2.8)
    }
  })
}

// Matched perimeter sections form the shell lip, the join and the undercut
// at the fingers. Profile coordinates are [inward offset, height].
function housing(parent) {
  const half=[[0,-50.7],[33,-50.5],[48,-49.8],[57,-46],[63,-40],[66,-31],[69.2,-15],[73.4,8],[75.65,26],[76,36],[74.7,44],[70.4,50],[64,52.8],[57,52],[51.6,47],[46,36],[41,26],[37.2,22.3],[30,21.6]]
  // Matched stations avoid the folded offsets a normal extrusion creates
  // around the inside of the fork. The grips taper to a continuous oval.
  const inner=[[0,-39],[31,-39],[45,-38.6],[50.5,-37.4],[53.6,-34.3],[55,-28],[57.8,-13],[61.2,8],[63.6,26],[64.2,35],[63.7,38.6],[62.8,40.1],[61.5,40.7],[60.2,40.4],[59.1,39],[55,30],[49.3,18.5],[42.6,12.2],[29,10]]
  function contour(points,mid) {
    const outline=points.concat([[0,mid]],points.slice(1).reverse().map(([x,z])=>[-x,z]))
    return new T.CatmullRomCurve3(outline.map(([x,z])=>new V(x,0,z)),true,'catmullrom',.44)
  }
  const path=contour(half,21.6),core=contour(inner,10)
  const count=304,pts=path.getPoints(count).slice(0,count)
  const inward=core.getPoints(count).map((v,i)=>i<count?v.sub(pts[i]).multiplyScalar(1/11.6):v)
  const makeSide=(back,profile)=>{
    const pos=[],uv=[],index=[],coat=[]
    const rim=[]
    profile.forEach(([s,h],k)=>{
      for(let i=0;i<count;i++){
        const {x,z}=pts[i].clone().addScaledVector(inward[i],s)
        const down=Math.pow(Math.max(0,z-15)/38,1.8)*12
        const y=h-down-(back?Math.max(0,-z-34)*.26*Math.min(1,Math.max(0,(-h-.5)/8)):0)
        const grip=T.MathUtils.smoothstep(Math.abs(x)+z*.755,53.2,54.25)
        const tint=new T.Color(x<0?0x404bae:0xd6ee39)
        tint.lerp(new T.Color(0x292b31),1-grip)
        const seam=.34+.66*T.MathUtils.smoothstep(Math.abs(h+.5),0,.57)
        coat.push(tint.r*seam,tint.g*seam,tint.b*seam,1-T.MathUtils.smoothstep(s,1.2,8))
        const shoulderSeat=Math.max(0,-z-38)*.41
        pos.push(x,y,z+shoulderSeat)
        uv.push((x+80)/160,1-(z+60)/120)
        if(k===profile.length-1)rim.push(new T.Vector2(x,z))
        if(k){
          const a=(k-1)*count+i,b=(k-1)*count+(i+1)%count
          if(back)index.push(a,b,a+count,b,b+count,a+count)
          else index.push(a,a+count,b,b,a+count,b+count)
        }
      }
    })
    const off=(profile.length-1)*count
    for(const [i,j,k] of T.ShapeUtils.triangulateShape(rim,[])){
      if(back)index.push(off+i,off+j,off+k)
      else index.push(off+i,off+k,off+j)
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setAttribute('coatTint',new T.Float32BufferAttribute(coat,4))
    geo.setIndex(index);geo.computeVertexNormals()
    // Normals on the large inner cap follow the grip curvature independently
    // of the triangulation of the concave outline.
    for(let i=off;i<off+count;i++){
      const z=pos[i*3+2]
      const slope=12*1.8/38*Math.pow(Math.max(0,z-15)/38,.8)
      const k=(back?-1:1)/Math.hypot(1,slope)
      geo.attributes.normal.setXYZ(i,0,k,k*slope)
    }
    const map=shellPrint(back)
    const plastic=material(0xffffff,.49,.05,{map})
    plastic.onBeforeCompile=shader=>{
      shader.vertexShader='attribute vec4 coatTint; varying vec4 mould;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n mould=coatTint;')
      shader.fragmentShader='varying vec4 mould;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,mould.rgb,mould.a);')
    }
    mesh(parent,geo,plastic)
  }
  for(const back of [false,true]){
    const profile=[[.46,-.5],[.43,back?-.72:-.28],[.07,back?-.87:-.13]]
    for(let i=0;i<=18;i++){
      const t=i*PI/36
      profile.push([11.6*(1-Math.cos(t)),back?-1.16-14.64*Math.sin(t):.16+11.56*Math.sin(t)])
    }
    makeSide(back,profile)
  }
}


// Coalesce only the pieces that share a material and never move relative
// to each other. The two gimbals and all switch axes remain independent.
function batchParts(parent) {
  const sets=new Map()
  for(const part of parent.children)if(part.isMesh){
    const list=sets.get(part.material)||[]
    list.push(part);sets.set(part.material,list)
  }
  for(const [mat,list] of sets)if(list.length>1){
    const geos=list.map(part=>{
      part.updateMatrix()
      const geo=part.geometry.index?part.geometry.toNonIndexed():part.geometry
      geo.applyMatrix4(part.matrix)
      parent.remove(part)
      return geo
    })
    mesh(parent,mergeGeometries(geos),mat)
    for(const g of geos)g.dispose()
  }
}
// Top rail viewed along -Z. Each wing follows the handle in plan, but
// the rear paddle wraps down over the grip instead of stacking two boxes.
function shoulders(casing,control) {
  const trim=material(0x14161b,.30,.13)
  const gap=material(0x08090c,.70)
  const keys=material(0x292b31,.44,.04)
  const dark=material(0x0b0d10,.64)
  const bevel=[[.93,-10.5],[.995,-4.1],[1,-1.24],[.993,-.69],[.977,-.31],[.95,-.092],[.912,0]]
  // Closed shoulder surfaces with curved crowns and rolled edges. Control
  // origins are the physical pivots, not the middle of the visible patch.
  function sculpt(parent,mat,loop,cx,cy,depth,side=1,profile=bevel){
    let curve=new T.CatmullRomCurve3(loop.map(([x,y])=>new V(x,y,0)),true,'catmullrom',.39)
    const N=96, perimeter=curve.getPoints(N).slice(0,N)
    const pos=[],ix=[]
    function vertex(x,y,z){
      pos.push(side*x-parent.position.x,y-parent.position.y,-z-parent.position.z)
    }
    function triangle(a,b,c){
      if(side>0)ix.push(a,b,c)
      else ix.push(a,c,b)
    }
    vertex(cx,cy,depth(cx,cy)-11)
    const rings=[...profile]
    for(let k=11;k>0;k--)rings.push([.912*k/12,0])
    for(const [k,[s,d]] of rings.entries()){
      for(const p of perimeter){
        const x=cx+(p.x-cx)*s,y=cy+(p.y-cy)*s
        vertex(x,y,depth(x,y)+d)
      }
      for(let i=0;i<N;i++){
        const a=1+k*N+i,b=1+k*N+(i+1)%N
        if(k===0)triangle(0,b,a)
        else {triangle(a-N,b-N,b);triangle(a-N,b,a)}
      }
    }
    const centre=pos.length/3
    vertex(cx,cy,depth(cx,cy))
    for(let i=0;i<N;i++)triangle(centre-N+i,centre-N+(i+1)%N,centre)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    // All perimeter definitions start at the upper inside corner and
    // proceed clockwise. Invert any counter-clockwise station list.
    if(T.ShapeUtils.area(perimeter)>0)ix.reverse()
    g.setIndex(ix);g.computeVertexNormals()
    g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pos.length/3*2),2))
    mesh(parent,g,mat)
  }
  function legend(parent,side,label,x,y,depth){
    const map=texture(224,128,c=>{
      c.textAlign='center';c.font='bold 86px Arial'
      c.fillStyle='#62646b';c.fillText(label,112,93)
      c.fillStyle='#111215';c.fillText(label,112,89)
    })
    const g=new T.PlaneGeometry(10,5.8,10,6)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const u=x*side+p.getX(i), v=y-p.getY(i)
      p.setXYZ(i,u-parent.position.x,v-parent.position.y,-depth(side*u,v)-.08-parent.position.z)
    }
    g.computeVertexNormals()
    mesh(parent,g,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-2,toneMapped:false}))
  }
  const bridge=(x,y)=>50.42-.00083*x*x-.0095*(y-1)**2-.0005*Math.max(0,-y-8)**3
  const bridgeLoop=[[-23,9.5],[-15,10],[0,10.1],[15,10],[23,9.5],[25.8,4],[29,-5.8],[34,-18.6],[33.6,-19.5],[0,-20.2],[-33.6,-19.5],[-34,-18.6],[-29,-5.8],[-25.8,4]]
  sculpt(casing,trim,bridgeLoop,0,-4,bridge)
  for(const side of [-1,1]){
    const letter=side<0?'L':'R'
    const rocker=control(letter,43*side,4.9,-48,'key','z',-1.35)
    const paddle=control('Z'+letter,43*side,-4.25,-47,'key','z',-1.24)
    const crown=(x,y)=>52.95-.0052*(x-33)**2-.024*Math.max(0,x-50)**2-.023*(y-4.3)**2
    const trigger=(x,y)=>52.74-.0044*(x-39)**2-.026*Math.max(0,x-50)**2
      -.010*(y+7.2)**2-.00165*Math.max(0,-y-9)**3
    const bed=(x,y)=>Math.min(crown(x,clamp(y,0,10)),trigger(x,y))-2.05
    sculpt(casing,gap,[[23.4,9.3],[38,11],[51,9.9],[59.2,7.5],[63,2],[61,-10],[56,-19],[49,-23],[36,-22.2],[30,-10]],43,-4,bed,side)
    sculpt(rocker,keys,[[24,9.15],[27,10.18],[37,10.54],[48,9.55],[56.8,7.07],[60.9,3.32],[61.1,2.06],[54.2,2.85],[44.6,2.66],[35,1.70],[27.5,.40],[26.55,1.23]],42,5.6,crown,side)
    sculpt(paddle,keys,[[28.8,-2.51],[37.9,-1.22],[49,-.40],[58.6,-.63],[61.45,-1.54],[61.03,-6.6],[58.62,-13.1],[55,-18.8],[50.1,-21.5],[44.6,-22.1],[39.6,-21.2],[35.48,-21.15],[34.44,-19.85],[31.1,-10.6]],44,-9.7,trigger,side)
    legend(rocker,side,letter,41.2,6.05,crown)
    legend(paddle,side,'Z'+letter,42.6,-6.8,trigger)
  }
  // Rolled USB-C lip with a dark inner socket, a central blade, charge
  // indicator on the left, and separate round pairing switch on the right.
  function capsule(w,h,z,m) {
    const s=new T.Shape(),r=h/2
    s.absarc((w-h)/2,0,r,-PI/2,PI/2)
    s.absarc(-(w-h)/2,0,r,PI/2,1.5*PI)
    s.closePath()
    mesh(casing,new T.ExtrudeGeometry(s,{depth:.6,bevelSize:.065,bevelThickness:.05,bevelSegments:3}),m,0,1.1,z)
  }
  capsule(10.6,4.44,-50.54,material(0x060709,.51))
  capsule(9.76,3.86,-50.72,material(0x909090,.29,.88))
  capsule(8.85,3.13,-50.87,dark)
  box(casing,trim,0,1.1,-51.01,7.08,.81,.39,.19)
  const sync=control('Sync',10.7,1.13,-50.6,'key','z',-.53)
  for(const [parent,m,x,y,z,r] of [[casing,dark,10.7,1.13,-50.25,2.44],[sync,keys,0,0,-.32,1.87],[casing,dark,-10.7,1.13,-50.25,.93],[casing,trim,-10.7,1.13,-50.69,.54]]){
    lathe(parent,m,[[0,-.47],[r,-.47],[r,.19],[r*.94,.36],[r*.83,.44],[0,.46]],x,y,z).rotation.x=-PI/2
  }
}

export function buildPad(pause){return assemble(buildParts(),pause)}
function* buildParts() {
  const root=new T.Group();root.name='Pad_Assembly'
  root.scale.setScalar(mm)
  const casing=group(root,'Body'),parts=[]
  housing(casing)
  yield
  const recess=material(0x090a0d,.82),rim=material(0x1a1c20,.37,.12)
  const black=material(0x27292e,.41),rubber=material(0x292c30,.79),edge=material(0x15161a,.48)
  const metal=material(0x56595b,.3,.65),ivory=material(0xc7c8c8,.51)
  function face(parent,label,r,y){
    const map=texture(128,128,ctx=>{
      ctx.translate(64,64)
      ctx.fillStyle='#e0e0df';ctx.strokeStyle='#dadcda';ctx.lineWidth=6
      if(label==='Home'){
        ctx.beginPath();ctx.moveTo(-37,-6);ctx.lineTo(0,-36);ctx.lineTo(37,-6)
        ctx.lineTo(27,-6);ctx.lineTo(27,27);ctx.lineTo(-27,27);ctx.lineTo(-27,-6);ctx.closePath();ctx.stroke()
        ctx.fillRect(-7,3,14,22)
      }else if(label==='L'||label==='R'){
        ctx.font='bold 74px Arial';ctx.textAlign='center';ctx.fillText(label,0,27)
      }else{
        ctx.font=label.length>1?'bold 47px Arial':'66px Arial';ctx.textAlign='center';ctx.fillText(label,0,label.length>1?16:22)
      }
    })
    const o=mesh(parent,new T.CircleGeometry(r,40),material(0xffffff,.65,0,{map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),0,y+.072,0)
    o.rotation.x=-PI/2
    return o
  }
  function control(name,x,y,z,type,axis='y',depth=1.62) {
    const pivot=group(root,name,x,y,z)
    const part={name,pivot,type,rest:pivot.position.clone(),axis,depth,pos:new V(),speed:new V(),goal:new V()}
    pivot.userData.control=part.name
    parts.push(part)
    return pivot
  }
  for(const side of [-1,1]){
    yield
    const left=side===-1,x=left?-42:20,z=left?-21:0
    lathe(casing,recess,[[0,10],[14.6,10],[14.15,12.4],[13,13.1],[0,13.1]],x,0,z)
    ring(casing,rim,x,12.8,z,13.2,.82)
    ring(casing,metal,x,13.11,z,12.25,.21)
    const pivot=control(left?'LeftStick':'RightStick',x,12.5,z,'stick')
    lathe(pivot,edge,[[0,-8],[8.8,-7],[11.9,-2.2],[12,0],[11.3,2],[9.6,4],[7,5.7],[4.4,6.4],[4.2,10],[0,10]])
    lathe(pivot,rubber,[[0,8],[5.1,8.45],[8.6,9.4],[9.45,10.5],[9.65,11.4],[9.65,13.9],[9.22,14.9],[8.32,15.2],[7.7,15.05],[6.7,14.7],[4,14.4],[0,14.22]])
    for(const y of [11.55,12.16,12.77,13.38,14])ring(pivot,black,0,y,0,9.61,.16)
    ring(pivot,edge,0,14.79,0,7.14,.24)
    ring(pivot,rubber,0,14.89,0,7.55,.27)
    const key=control(left?'Minus':'Plus',18.8*side,12,-32,'key','y',1.14)
    ring(casing,recess,18.8*side,11.8,-32,3.82,.49)
    lathe(key,black,[[0,-2],[3.52,-2],[3.55,1.2],[3.35,1.7],[0,1.7]])
    box(key,edge,0,1.9,0,5.3,.42,1.05,.16)
    if(!left)box(key,edge,0,1.9,0,1.05,.42,5.3,.16)
    const extra=control(left?'Capture':'Home',side*10.7,12,-21,'key','y',.95)
    if(left){
      box(casing,recess,-10.7,11.68,-21,7.3,.74,7.3,1)
      box(extra,black,0,.11,0,6.24,2.4,6.24,.87)
      ring(extra,edge,0,1.30,0,2.03,.17)
    }else{
      ring(casing,metal,10.7,11.91,-21,3.96,.54)
      lathe(extra,edge,[[0,-1.9],[3.6,-1.9],[3.6,.83],[3.31,1.34],[0,1.34]])
      face(extra,'Home',3.13,1.38)
    }
    // Shell fasteners recessed into the back.
    for(const [u,v] of [[38,-24],[28,9]]) {
      const screw=mesh(casing,new T.CylinderGeometry(2.1,2.1,.63,20),recess,side*u,-15.91,v)
      box(casing,metal,screw.position.x,-16.28,v,2.1,.07,.51,.02)
    }
  }
  for(const [k,x,z] of [['A',52.2,-21],['B',40.3,-10.35],['X',40.3,-31.67],['Y',28.3,-21]]){
    const button=control(k,x,11.68,z,'key','y',2.17)
    lathe(casing,recess,[[0,10],[6.27,10],[6.27,11.85],[5.8,12.15],[0,12.15]],x,0,z)
    lathe(button,black,[[0,-2],[5.56,-2],[5.56,2.23],[5.49,2.8],[5.09,3.34],[4.63,3.54],[0,3.54]])
    ring(button,rim,0,.6,0,5.52,.13)
    face(button,k,5.08,3.59)
  }
  const cross=control('DPad',-23.4,12,.12,'cross')
  for(const o of [casing,cross]){
    const base=o===casing, b=base?4.10:3.34, l=base?11.9:11.03
    const shape=new T.Shape()
    shape.moveTo(-b,-l)
    for(const [x,y] of [[b,-l],[b,-b],[l,-b],[l,b],[b,b],[b,l],[-b,l],[-b,b],[-l,b],[-l,-b],[-b,-b]])shape.lineTo(x,y)
    shape.closePath()
    const r=base?.38:.55
    const g=new T.ExtrudeGeometry(shape,{depth:base?.86:3.43,bevelSize:r,bevelThickness:r,bevelSegments:5})
    g.rotateX(-PI/2)
    mesh(o,g,base?recess:black,base?-23.4:0,base?11.15:-1.41,base?.12:0)
  }
  for(let i=0;i<4;i++){
    const t=i*PI/2
    const arrow=mesh(cross,new T.CylinderGeometry(1.13,1.13,.126,3),ivory,Math.sin(t)*8.14,2.6,Math.cos(t)*8.14)
    arrow.rotation.y=t
  }
  yield
  shoulders(casing,control)
  yield
  for(let i=0;i<4;i++)box(casing,edge,(i-1.5)*4,-2,21.55,2,1.3,.55,.25)
  for(const part of parts)batchParts(part.pivot)
  batchParts(casing)
  return {root,parts,casing}
}


function shade(scene){
  const map=texture(512,390,(c,w,h)=>{
    c.scale(w/245,h/187);c.translate(122.5,93.5)
    for(const [x,z,rx,rz,opacity] of [[0,-10,114,70,.3],[-40,-32,42,25,.52],[40,-32,42,25,.52],[-58,33,29,30,.65],[58,33,29,30,.65],[-58,34,20,16,.6],[58,34,20,16,.6]]){
      c.save();c.translate(x,z);c.scale(rx,rz)
      const g=c.createRadialGradient(0,0,.05,0,0,1)
      g.addColorStop(0,'rgba(27,22,19,'+opacity+')');g.addColorStop(1,'rgba(27,22,19,0)')
      c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
    }
  })
  const obj=mesh(scene,new T.PlaneGeometry(.245,.187),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}))
  obj.rotation.order='YXZ';obj.rotation.x=-PI/2;obj.renderOrder=-5
  obj.name='Pad_Shadow';obj.raycast=()=>{}
  deskShadow(obj.material)
  return obj
}
function spring(x,v,dest,dt,k=22,f=25){
  const r=x-dest,h=Math.exp(-k*dt),a=Math.cos(f*dt),b=Math.sin(f*dt)/f
  return [dest+h*(r*a+(v+k*r)*b),h*(v*(a-k*b)-(k*k+f*f)*r*b)]
}
function approach(part,dt,reduced){
  let moving=false
  for(const key of ['x','y','z']){
    const dest=part.goal[key],x=part.pos[key],v=part.speed[key]
    if(x===dest && v===0)continue
    const keycap=part.type==='key'
    const [value,speed]=spring(x,v,dest,dt,keycap?38:19,keycap?44:27)
    if(reduced||Math.abs(value-dest)+Math.abs(speed)*.015<.00028){
      part.pos[key]=dest;part.speed[key]=0
    }else{
      part.pos[key]=value;part.speed[key]=speed;moving=true
    }
  }
  const {pivot,type,pos,axis,rest,depth}=part
  if(type==='key'){
    pivot.position[axis]=rest[axis]-depth*pos.y
    if(part.name==='ZL'||part.name==='ZR')pivot.rotation.x=-.086*pos.y
  }
  else {
    pivot.rotation.set(pos.z,0,-pos.x)
    pivot.position.y=rest.y-pos.y
  }
  return moving
}

export function bindGamepad(a,fx,closeCaptions,model=buildPad()) {
  const {root,parts,casing}=model
  const sticker=bindKnight(a)
  const {scene,canvas,camera,controls}=a
  const shadow=shade(scene),home=new V(-.337,0,-.014)
  scene.add(root)
  const rest=new T.Quaternion().setFromEuler(new T.Euler(-.035,1.01,0,'YXZ'))
  root.quaternion.copy(rest)
  home.y=table-new T.Box3().setFromObject(root,true).min.y+.00012
  root.position.copy(home)
  shadow.position.set(home.x,table+.00012,home.z)
  shadow.rotation.y=1.01
  const down=new Map()
  let hot=null,inspect=false,drag=null,dirty=true,wasEnabled=true,anim=0,vel=0
  const carrying=new V(),target=new V(),speed=new V(),roll=new V(),turn=new V()
  const cabinet=new T.Box3(new V(-.27,-.12,-.264),new V(.508,.60,.107))
  const desk=new V(),prior=new V(),spin=new V(),lean=new V(),angular=new V()
  let airborne=false,grounded=false,placed=false,heading=1.01,bounces=0,gliding=false
  const bounds=viewport(a,force=>{
    if(gliding)return
    bounces++
    angular.y+=clamp(speed.x*3.4-speed.z*2.7,-6,6)
    sound('cushion',clamp(force*.38,.15,.79))
  })
  let previousWidth=0,previousHeight=0
  const gripCentre=new V(),temp=new V(),q=new T.Quaternion()
  const buttons=new Map(parts.map(s=>[s.pivot,s]))
  const shell={name:'Body',type:'body',pivot:casing}
  const busy=()=>a.blockProps?.()
  const sound=(key,gain)=>fx?.play(key,{gain,pan:clamp(root.position.x-.14,-.6,.6)})
  function wake(){dirty=true;a.invalidate()}
  function hovered(hit){
    if(hot===hit)return
    const badgeChange=hot===sticker||hit===sticker
    hot=hit
    if(badgeChange)sticker.hover(hit===sticker)
    if(badgeChange||hit)fx?.space?.focus(hit===sticker?'knight':null)
    a.cursor?.hover(hit?{id:hit===shell||hit.type==='stick'?'pad':'button'}:null)
  }
  function find(x,y){
    if(busy()||a.moving)return null
    const r=a.pointer(x,y)
    if(!inspect&&sticker.find(r))return sticker
    root.updateMatrixWorld(true)
    if(r.ray.distanceSqToPoint(root.position)>.101**2)return null
    const hit=r.intersectObject(root,true)[0]
    if(!hit)return null
    if(!inspect) {
      if(a.deskInFront?.(r,hit.distance))return null
      const earlier=r.intersectObject(a.root,true).find(h=>{
        if(h.distance>=hit.distance)return false
        let o=h.object
        while(o?.visible)o=o.parent
        return !o
      })
      if(earlier)return null
    }
    return buttons.get(hit.object.parent)||shell
  }
  function centre() {
    const [width,height]=a.size
    const size=Math.min((width<620?.82:.53)*width,.79*height)
    const depth=.152*height/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2))*size)
    const sight=a.pointer(width/2,height/2).ray
    return sight.at(depth/sight.direction.dot(camera.getWorldDirection(gripCentre)),gripCentre)
  }
  function restore(){
    if(!down.size&&!inspect)controls.enabled=wasEnabled
  }
  function show(value){
    inspect=value
    if(value)controls.enabled=false
    else {turn.setScalar(0);restore()}
    wake()
  }
  function axisInput(g,x,y){
    const part=g.part
    const d=part.type==='cross'
    const p=part.pivot.getWorldPosition(temp)
    const ref=a.project(p)
    const px=a.project(p.clone().add(new V(.01,0,0).applyQuaternion(root.quaternion)))
    const pz=a.project(p.clone().add(new V(0,0,.01).applyQuaternion(root.quaternion)))
    const dx=x-(d?ref[0]:g.x),dy=y-(d?ref[1]:g.y)
    let u=px[0]-ref[0],v=px[1]-ref[1],w=pz[0]-ref[0],h=pz[1]-ref[1]
    const det=u*h-v*w
    let sx=dx,sz=dy
    if(Math.abs(det)>.1){sx=(dx*h-dy*w)/det;sz=(dy*u-dx*v)/det}
    const len=Math.hypot(sx,sz)||1
    const scale=d?.141:Math.min(.46,Math.hypot(dx,dy)/Math.max(18,Math.hypot(u,v)*1.04)*.46)
    part.goal.set(sx*scale/len,d?.44:.36,sz*scale/len)
    const quadrant=Math.round(Math.atan2(sz,sx)*2/PI)
    if(scale>.27&&g.zone!==quadrant){g.zone=quadrant;sound('dial',.15)}
  }
  // Pull along the pick ray. A constant screen offset preserves the grab
  // point while the hand moves to the front of the headphone cups.
  function aimGrab(g,x,y){
    const ray=a.pointer(x+g.offsetX,y+g.offsetY).ray
    if(g.dist<=6){
      target.copy(home).addScaledVector(ray.direction,-.073)
      desk.copy(home)
      return
    }
    const plane=(home.y-ray.origin.y)/ray.direction.y
    if(plane>0 && plane<5){
      ray.at(plane,desk)
      if(free(desk)){
        // Follow the original pick ray, raising the grips just off the desk.
        ray.at(Math.max(.13,plane-.055/Math.max(.18,-ray.direction.y)),target)
        target.y=Math.max(.05,target.y)
        return
      }
    }
    let distance=g.depth
    if(ray.direction.y<-.001)distance=Math.min(distance,(.068-ray.origin.y)/ray.direction.y)
    const cross=ray.intersectBox(cabinet,temp)
    if(cross&&!cabinet.containsPoint(ray.origin))distance=Math.min(distance,ray.origin.distanceTo(cross)-.005)
    ray.at(Math.max(.15,distance),target)
    desk.copy(target).setY(home.y)
    if(!free(desk))desk.z=frontEdge(desk.x,home.y)
  }
  const frontEdge=(x,y)=>x<.084&&x>-.27 ? .19-.10*T.MathUtils.smoothstep(y,.03,.11) : .104
  const free=p=>p.x<=-.27||p.x>=.508||p.z>=frontEdge(p.x,p.y)
  function contactHeight(){
    return home.y+.049*Math.abs(Math.sin(lean.x))+.064*Math.abs(Math.sin(lean.z))
  }
  function constrainBody(){
    const p=carrying
    if(free(p))return
    if(prior.x<=-.27||prior.x>=.508){
      const left=prior.x<=-.27
      p.x=left?-.27:.508
      speed.x=Math.abs(speed.x)*(left?-.43:.43)
    }else if(prior.x>=.084 && p.x<.084 && p.z>=.104){
      p.x=.084;speed.x=Math.abs(speed.x)*.42
    }else{
      p.z=frontEdge(p.x,p.y)
      speed.z=Math.abs(speed.z)*.42
    }
  }
  function letGo(g,e,cancel) {
    const hand=!cancel&&!a.reduced&&g.stroke.velocity(e.timeStamp)
    grounded=false
    airborne=true
    gliding=!hand
    speed.setScalar(0)
    if(hand){
      const depth=temp.subVectors(carrying,camera.position).dot(camera.getWorldDirection(gripCentre))
      const scale=2*Math.tan(camera.fov*PI/360)*Math.max(.13,depth)/a.size[1]
      speed.set(hand[0],-hand[1],0).applyQuaternion(camera.quaternion).multiplyScalar(.83*scale).clampLength(0,2.65)
      speed.y+=Math.min(.35,speed.length()*.18)
      angular.y=clamp(angular.y*.38-speed.x*3.14+speed.z*2.78,-8,8)
    }else{
      // A paused hand indicates placement. Drop to the actual desk point,
      // not the previous resting position or a screen-space home marker.
      if(!cancel)aimGrab(g,...a.local(e))
      if(!free(desk))desk.z=frontEdge(desk.x,home.y)
      bounds.contain(desk,temp.setScalar(0),.07,true)
      if(!free(desk)){
        if(carrying.x>=.508)desk.x=.508
        else if(carrying.x<=-.27)desk.x=-.27
        else desk.z=frontEdge(desk.x,home.y)
      }
      angular.y=0
    }
    angular.x=clamp(angular.x,-5,5)
    angular.z=clamp(angular.z,-5,5)
  }
  function fly(dt){
    prior.copy(carrying)
    if(!grounded){
      if(gliding){
        const fall=Math.sqrt(Math.max(.001,2*(carrying.y-home.y)/9.81))
        const remain=Math.max(dt,(speed.y+Math.hypot(speed.y,9.81*fall))/9.81)
        speed.x=clamp((desk.x-carrying.x)/remain,-1.7,1.7)
        speed.z=clamp((desk.z-carrying.z)/remain,-1.7,1.7)
      }
      speed.y-=9.81*dt
    }else{
      const s=Math.hypot(speed.x,speed.z)
      speed.multiplyScalar(s?Math.max(0,1-dt*(4+2.9/s)):0)
    }
    carrying.addScaledVector(speed,dt)
    for(const k of ['x','z']){
      ;[lean[k],angular[k]]=spring(lean[k],angular[k],0,dt,grounded?26:9,grounded?29:13)
    }
    lean.y+=angular.y*dt
    angular.y*=Math.exp(-(grounded?10:2.05)*dt)
    constrainBody()
    const ground=contactHeight()
    if(!grounded&&carrying.y<=ground&&speed.y<=0){
      const impact=-speed.y
      if(gliding){
        if(free(desk)&&carrying.distanceToSquared(desk)<.007**2)carrying.copy(desk)
        speed.x=speed.z=0
      }
      gliding=false
      carrying.y=ground
      speed.y=.27*impact
      speed.x*=.77;speed.z*=.77
      angular.y*=.61
      angular.x+=Math.min(2.5,impact*1.2)
      angular.z-=clamp(speed.x*1.4,-1.8,1.8)
      if(impact>.19)sound('cushion',Math.min(.92,impact*.34))
      if(speed.y<.19){grounded=true;speed.y=0}
    }
    if(grounded)carrying.y=ground
    bounds.contain(carrying,speed,.07,grounded||carrying.y<home.y+.09)
    constrainBody()
    carrying.y=Math.max(carrying.y,ground)
    if(grounded&&speed.lengthSq()<.00004&&angular.lengthSq()<.0006&&Math.hypot(lean.x,lean.z)<.002){
      heading=T.MathUtils.euclideanModulo(heading+lean.y,2*PI)
      rest.setFromEuler(new T.Euler(-.035,heading,0,'YXZ'))
      home.set(carrying.x,home.y,carrying.z)
      carrying.setScalar(0);speed.setScalar(0)
      lean.setScalar(0);angular.setScalar(0)
      airborne=false;placed=true
    }
  }
  function capture(e,hold=false) {
    if(e.button!==0||busy()||drag||(!controls.enabled&&!inspect&&!down.size))return
    const [x,y]=a.local(e),part=find(x,y)
    if(!part && !inspect)return
    closeCaptions(part===sticker?'knight':null)
    if(!part&&inspect){if(!down.size)show(false);e.stopImmediatePropagation();return}
    e.preventDefault();e.stopImmediatePropagation()
    if([...down.values()].some(g=>g.part===part) || (down.size && part===shell))return
    if(!down.size&&!inspect)wasEnabled=controls.enabled
    controls.enabled=false
    const g={x,y,part,dist:hold&&part===shell?7:0,rx:turn.x,ry:turn.y}
    down.set(e.pointerId,g)
    canvas.setPointerCapture(e.pointerId)
    hovered(part)
    a.cursor?.press({id:part===shell||part.type==='stick'?'pad':'button'})
    if(part===sticker){
      fx?.space?.focus('knight',e.pointerType==='touch',true)
      sticker.press(true)
      sound('touch',.37)
    }else if(part===shell){
      drag=g
      g.twist=0
      if(!inspect){
        g.stroke=stroke(x,y,e.timeStamp)
        airborne=false
      }
      const [px,py]=a.project(root.position)
      g.offsetX=px-x;g.offsetY=py-y
      g.depth=camera.position.distanceTo(root.position)-.135
      aimGrab(g,x,y)
      carrying.copy(root.position);speed.setScalar(0)
      sound('touch',.57)
    } else {
      if(part.type==='key')part.goal.y=1
      else axisInput(g,x,y)
      sound('press',.62)
    }
    wake()
  }
  function move(e){
    const g=down.get(e.pointerId),[x,y]=a.local(e)
    if(!g) {
      if(e.buttons||down.size||e.pointerType==='touch')return
      hovered(find(x,y))
      if(hot)e.stopImmediatePropagation()
      return
    }
    e.preventDefault();e.stopImmediatePropagation()
    const dx=x-g.x,dy=y-g.y
    g.dist=Math.max(g.dist,Math.hypot(dx,dy))
    if(g.part===shell){
      if(inspect) {
        turn.x=g.rx+dy*.008;turn.y=g.ry+dx*.008
      }else{
        const dx=x-(g.lastX??g.x),dy=y-(g.lastY??g.y)
        const length=Math.hypot(dx,dy)
        if(length>1){
          const angle=Math.atan2(-dx,-dy)
          if(g.heading!==undefined)g.twist+=clamp(Math.atan2(Math.sin(angle-g.heading),Math.cos(angle-g.heading)),-.4,.4)*.65
          g.heading=angle;g.lastX=x;g.lastY=y
        }
        g.stroke.sample(x,y,e.timeStamp)
        aimGrab(g,x,y)
      }
    } else if(g.part!==sticker&&g.part.type!=='key')axisInput(g,x,y)
    wake()
  }
  function release(e){
    const g=down.get(e.pointerId)
    if(!g)return
    e.stopImmediatePropagation()
    const cancel=e.type!=='pointerup'
    down.delete(e.pointerId)
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
    if(g.part===sticker) {
      sticker.press(false)
      if(!cancel && g.dist<=6){
        sticker.toggle()
        if(!sticker.open)fx?.space?.silence()
      }
    }else if(g===drag) {
      drag=null
      if(!cancel&&g.dist<=6)show(!inspect)
      else if(!inspect)letGo(g,e,cancel)
    } else {
      g.part.goal.setScalar(0)
      if(!a.reduced&&g.part.type==='key'&&g.part.pos.y<.5)g.part.speed.y=59
      sound('release',.47)
    }
    restore()
    a.cursor?.release(cancel)
    hovered(g.part===sticker && !cancel && e.pointerType!=='touch' && find(...a.local(e))===sticker?sticker:null)
    wake()
  }
  function close(){
    for(const pointerId of down.keys())release({pointerId,type:'cancel',stopImmediatePropagation(){}})
    if(inspect)show(false)
    sticker.close()
    hovered(null)
  }
  canvas.addEventListener('pointerdown',capture,true)
  canvas.addEventListener('pointermove',move,true)
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release,true)
  canvas.addEventListener('pointerleave',()=>{if(!down.size)hovered(null)})
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(inspect||down.size||sticker.open)){close();e.preventDefault()}
  },true)
  document.addEventListener('shot',close)
  window.addEventListener('blur',close)
  function tick(dt) {
    if(busy()&&(inspect||down.size||hot||sticker.open))close()
    const floating=sticker.tick(dt)
    const [w,h]=a.size
    if(previousWidth!==w||previousHeight!==h) {
      const narrow=1-T.MathUtils.smoothstep(w/h,.86,1.42)
      if(!placed&&!airborne&&!drag){
        home.x=-.337+.065*narrow;home.z=-.014-.132*narrow
      }
      previousWidth=w;previousHeight=h;dirty=true
    }
    if(!dirty&&!drag&&!airborne)return floating
    const t=Math.min(.08,dt)
    dirty=false
    for(const part of parts)if(approach(part,t,a.reduced))dirty=true
    // Switch travel belongs to the local mechanism only. Keep the pose
    // under the user's finger even if they press just after turning it.
    if(down.size&&!drag&&!airborne)return true
    const lift=inspect?1:0
    ;[anim,vel]=spring(anim,vel,lift,t,14,10)
    if(a.reduced||Math.abs(anim-lift)+Math.abs(vel)*.01<.00012){anim=lift;vel=0}
    else dirty=true
    if(airborne){
      for(let left=t;left>0;left-=1/180){
        if(!airborne)break
        fly(Math.min(left,1/180))
      }
      dirty=true
    }else if(drag&&!inspect || carrying.lengthSq()>1e-8){
      const goal=drag&&!inspect?target:home
      prior.copy(carrying)
      for (const key of ['x','y','z']) {
        ;[carrying[key],speed[key]]=spring(carrying[key],speed[key],goal[key],t,21,28)
      }
      if(drag&&!inspect && drag.dist>6){
        constrainBody()
        const x=clamp(speed.x,-1.8,1.8),z=clamp(speed.z,-1.8,1.8)
        spin.set(clamp(.26*speed.y+.22*z,-.43,.51),drag.twist+clamp(-.62*x+.45*z,-1.24,1.24),-.36*x)
        for(const k of ['x','y','z']){
          ;[lean[k],angular[k]]=spring(lean[k],angular[k],spin[k],t,12,19)
        }
        carrying.y=Math.max(carrying.y,contactHeight())
      }
      if(!drag && carrying.distanceToSquared(home)<1e-8 && speed.lengthSq()<.0001){
        carrying.setScalar(0);speed.setScalar(0)
      }else dirty=true
    }
    root.position.copy(carrying.lengthSq()?carrying:home)
    if(!drag&&!inspect && root.position.y<home.y)root.position.y=home.y+(home.y-root.position.y)*.5
    if(anim>0){
      root.position.lerp(centre(),anim)
      const arc=Math.sin(anim*PI)
      root.position.z+=.077*arc
      root.position.y+=.074*arc
      const towardCentre=clamp((.5-a.project(home)[0]/w)*3.8,-1,1)
      root.position.addScaledVector(temp.set(1,0,0).applyQuaternion(camera.quaternion),.086*arc*towardCentre)
    }
    for(const key of ['x','y']){
      roll[key]=T.MathUtils.damp(roll[key],turn[key],17,t)
      if(Math.abs(roll[key]-turn[key])>1e-4)dirty=true
      else roll[key]=turn[key]
    }
    q.setFromEuler(new T.Euler(PI/2-.19+roll.x,roll.y,0,'YXZ')).premultiply(camera.quaternion)
    root.quaternion.copy(rest).slerp(q,clamp(anim,0,1))
    if((drag&&!inspect)||airborne)root.rotateY(lean.y).rotateX(lean.x).rotateZ(lean.z)
    contactShadow()
    return true
  }
  function contactShadow(){
    shadow.rotation.y=heading+lean.y
    shadow.material.opacity=Math.max(0,1-anim)*Math.exp(-Math.max(0,root.position.y-home.y)*18)
    shadow.position.x=root.position.x;shadow.position.z=root.position.z
  }
  // Only the displayed rest height changes, never the grab target or throw.
  function cableSupport(height){
    if(inspect||anim||drag)return
    root.position.y=airborne||carrying.lengthSq()?Math.max(root.position.y,home.y+height):home.y+height
  }
  return {root,parts,sticker,tick,home,find,capture,cableSupport,contactShadow,get cableActive(){return !inspect&&!anim},get airborne(){return airborne},get bounces(){return bounces},get hovered(){return !!hot},get held(){return down.size>0},get active(){return down.values().next().value?.part.name??hot?.name??null},get inspecting(){return inspect}}
}
