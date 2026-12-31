// WebKit can leave Canvas2D.filter unset. Paint only the blurred shadow of a
// shape outside the canvas, once per footprint, in the object's own mm space.
export const phoneDesks=new WeakSet()

function footprint(c,width,depth,ox=0,oz=0){
 const ctx=c.getContext('2d'),x=c.width/width,z=c.height/depth
 const offset=c.width*2
 ctx.resetTransform()
 ctx.clearRect(0,0,c.width,c.height)
 ctx.filter='none'
 ctx.globalAlpha=1
 ctx.shadowOffsetX=offset
 return (cx,cz,w,d,r,sigma,alpha)=>{
    ctx.shadowBlur=2*sigma*x
    ctx.shadowColor='rgba(22,20,19,'+alpha+')'
    ctx.beginPath()
    ctx.roundRect(c.width/2+(cx-w/2-ox)*x-offset,c.height/2+(cz-d/2-oz)*z,w*x,d*z,r*x)
    ctx.fill()
 }
}

export function cabinetShade(){
 const c=document.createElement('canvas')
 c.width=768;c.height=480
 const rect=footprint(c,1440,900,116,6)
 // The chassis sits 22 mm above the desk. Only its four feet touch.
 rect(252,-113,444,174,58,83,.16)
 rect(218,-91,408,152,40,38,.22)
 rect(203,-81,380,130,26,18,.18)
 for(const x of [43.672,353.672])for(const z of [-28.87,-128.87]){
    rect(x+2,z-1,39,34,16,12,.30)
    rect(x,z,22,20,10,4.6,.49)
 }
 return c
}

// Keep the existing lift, heading, contact plane and lens defocus animated
// by the individual rigs. Replace just their resting alpha field.
export function softenProp(mesh,texture){
 const c=texture.image
 if(mesh.name==='Archive contact'){
    const rect=footprint(c,256,320)
    rect(11,2,144,196,20,21,.20)
    rect(4,1,151,204,14,12,.26)
    rect(1,0,148,201,9,5,.38)
 }else if(mesh.name==='A7 / contact'){
    const rect=footprint(c,384,384,48,51)
    rect(19,28,139,123,48,31,.19)
    rect(5,0,137,60,24,15,.28)
    rect(0,0,125,36,11,5,.42)
    rect(-46,16,32,42,13,6,.37)
    rect(15,78,48,98,23,14,.24)
    rect(13,127,34,18,8,6,.34)
 }else if(mesh.name==='Pad_Shadow'){
    const rect=footprint(c,245,187)
    rect(4,-5,141,91,42,20,.19)
    for(const s of [-1,1]){
       rect(41*s,-28,53,36,18,13,.34)
       rect(57*s,30,40,45,20,12,.39)
       rect(58*s,34,28,20,10,5,.38)
    }
 }else return
 texture.anisotropy=1
 texture.needsUpdate=true
}
