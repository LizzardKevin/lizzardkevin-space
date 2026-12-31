import {carve,top,bottom} from './edge.mjs'
import {contour,rounded,plate,block,lathe,disc,tube} from '../Bass/form.mjs'
import {largeControls,smallControls,toggles} from './design.mjs'

const {cos,sin,PI} = Math
const metal=0x747276, nickel=0xe3e3db, coal=0x19191b, dark=0x09090b
const back=[0,0,-1]
export function screw(parts,x,y,z,r,c=metal,sign=1) {
  const {chrome,black}=parts
  const a=sin(x*y+78)*1.37, axis=[0,0,sign]
  lathe(chrome,[x,y,z],[[r,-.15],[r,r*.07,13],[r*.956,r*.157,38],[r*.82,r*.258,64],[.55*r,.32*r,85],[0,.32*r,90]],c,20,axis)
  for(const angle of [a,a+PI/2]){
    const u=r*.64*cos(angle),v=r*.64*sin(angle)
    const p=black.vertex(x-u+.18*v,y-v-.18*u,z+sign*.332*r,0,0,sign,dark)
    black.vertex(x+u+.18*v,y+v-.18*u,z+sign*.332*r,0,0,sign,dark)
    black.vertex(x+u-.18*v,y+v+.18*u,z+sign*.332*r,0,0,sign,dark)
    black.vertex(x-u-.18*v,y-v+.18*u,z+sign*.332*r,0,0,sign,dark)
    if(sign>0) black.indices.push(p,p+1,p+2,p,p+2,p+3)
    else black.indices.push(p,p+2,p+1,p,p+3,p+2)
  }
}

function shell(parts){
  const {black,chrome}=parts
  carve(parts)
  for(const [x,y,dir] of [[0,13,[0,-1,0]],[-104,491,[.43,.903,0]]]){
    const a=[x,y,0]
    lathe(black,a,[[0,-2,-90],[6.8,-2],[6.6,.8],[6.1,1,90],[0,1,90]],dark,32,dir)
    lathe(chrome,a,[[5.6,.6,-35],[5.4,1.9,22],[3.3,2.8,47],[3.1,5.8,0],
      [3.45,6.7,-37],[6.44,11,-32],[6.37,12.8,23],[5.95,13,90],
      [3.42,13,90],[3.13,12.4,151],[2.7,11.5,174],[0,11.5,90]],metal,36,dir)
  }
  const jack=[137,37.4,-.9],out=[.688,-.726,0]
  lathe(black,jack,[[11.85,-5],[11.85,-.48],[11.61,-.11,43],[10.92,.04,85],[0,.04,90]],dark,48,out)
  lathe(chrome,jack,[[11.5,-.14],[11.5,.43,10],[11.38,.77,39],[11.1,1.04,66],[10.72,1.17,86],[7.2,1.17,90],
    [6.79,1.08,121],[6.5,.8,151],[6.34,.51,175],[6.33,.18,180]],0x969394,52,out)
  lathe(black,jack,[[7,.1],[7,1.15,7],[6.78,1.43,41],[6.42,1.57,81],[3.61,1.56,98],
    [3.23,1.37,121],[3.1,1.01,174],[3.1,.3,180],[0,.26,90]],dark,40,out)
}

function cavities(parts){
  const {chrome,black,rim}=parts
  // Contoured neck heel, four recessed neck ferrules.
  for(const [x,y] of [[22,302],[-30,305],[13.5,359],[-25,368]]){
    const z=bottom(x,y)
    lathe(chrome,[x,y,z],[[8.2,-1.1],[8.2,.02],[7.84,.55,51],[7.53,.65,89],[5.79,.61,93],[5.43,.31,146],[5.38,.2,180],[0,.2,90]],0x434248,36,back)
    screw(parts,x,y,z-.05,4.85,0x39373b,-1)
  }
  const panel=contour([[50,64],[50,132],[51,190],[53,199],[60,205],[69,207],[79,204],
    [85,198],[107,163],[125,128],[136,98],[136,80],[130,64],[119,50],[102,40],[84,36],[68,37],[56,43]],4)
  plate(black,panel,-21.96,-21.3,.25,0x212126,{steps:1})
  const gap=panel.map(([x,y])=>[x,y,-21.8])
  gap.push(gap[0])
  tube(black,gap,.36,dark,5)
  for(const [x,y] of [[64,202],[54,106],[82,40],[132,95]]) screw(parts,x,y,-21.98,2.21,0x969698,-1)
  block(black,64,254,-21.78,28.6,56.5,1.63,3,0x232227)
  block(black,64,256,-22.59,21.9,46.8,.77,1.7,dark)
  block(black,64,256,-23.04,20.3,45.5,.66,1,0x29282c)
  block(black,64,276.2,-23.47,11.8,4.8,.91,.7,0x101014)
  for(let j=0;j<4;j++)block(rim,64,274.9+j*.8,-23.945,9.3,.4,.34,.16,0x343435,0,.05,1)
}

function pickups(parts){
  const {black,burl,chrome}=parts
  for(const [i,y] of [218,138].entries()){
    const z=i?33.8:33.1
    const width=i?102.5:101.4
    block(black,0,y,21.25,width+2.3,36.4,1.3,4.25,0x060607,0,.35,7)
    plate(black,rounded(0,y,width,34.5,3.88,9),20.8,z-1.12,.61,0x461421,{steps:3})
    plate(burl,rounded(0,y,width,34.5,3.85,9),z-1.47,z,.66,0xffffff,{
      texture:(x,t)=>[1541+i*330+x*2.95,940-(t-y)*2.86],steps:5
    })
    for(const k of [-1,1])for(const side of [-1,1]){
      const a=side*(width/2-4.8),b=y+k*11.9
      disc(black,a,b,z-.1,2.86,.28,0x141216,24,.08)
      lathe(chrome,[a,b,z],[[2.56,.16,45],[2.28,.28,90],[1.92,.28,90],[1.8,.18,147]],0x4c474a,24)
      screw(parts,a,b,z+.13,1.65,0x7e7776)
    }
  }
}

export function hexNut(out,x,y,z,r,h,colour){
  const shape=[],round=.115*r
  for(let i=0;i<6;i++){
    const q=i*PI/3
    const a=x+(r-round)*cos(q),b=y+(r-round)*sin(q)
    for(let j=-2;j<=2;j++){
      const t=q+j*PI/12
      shape.push([a+round*cos(t),b+round*sin(t)])
    }
  }
  plate(out,shape,z,z+h,Math.min(h*.22,round*.54),colour,{steps:2})
}

function electronics(parts){
  const {chrome,black,rim,ink}=parts
  for(const [i,[x,y]] of largeControls.entries()){
    const z=top(x,y)-.2
    const p=[x,y,z]
    lathe(chrome,p,[[8.7,-.8],[8.7,1],[8.1,1.51,70],[5.91,1.55,90]],metal,36)
    lathe(black,p,[[9.17,.73,-63],[9.57,.94,-34],[9.78,1.27,-9],[9.81,1.83],
      [9.77,11.64,1],[9.69,12.58,12],[9.42,13.38,26],[9.03,14.04,38],
      [8.44,14.65,54],[7.56,15.11,65],[6.42,15.43,76],[4.86,15.7,83],[2.31,15.9,87],[0,15.95,90]],0x202024,48)
    const a=[1.91,2.59,2.22][i]
    disc(ink,x+8.41*cos(a),y+8.41*sin(a),z+14.46,.93,.42,0xf8f9ec,16,.115,[.56*cos(a),.56*sin(a),1])
  }
  for(const [i,[x,y]] of smallControls.entries()){
    const z=top(x,y)
    lathe(chrome,[x,y,z],[[8.2,-.43],[8.21,.73],[7.55,1.06,75],[5.1,1.06,90]],nickel,36)
    hexNut(chrome,x,y,z+.98,7.56,2.08,nickel)
    lathe(chrome,[x,y,z],[[6.69,3],[6.97,3.3],[7,15.6],[6.74,15.94,48],[6.31,16.07,90],[0,16.07,90]],0x37363a,48)
    let last
    for(const h of [3.83,15.46]){
      const ring=[]
      for(let j=0;j<124;j++){
        const a=2*PI*j/124,r=j%2?7.13:7.01,q=a+(j%2?-.36:.36)
        ring.push(chrome.vertex(x+cos(a)*r,y+sin(a)*r,z+h,cos(q),sin(q),0,j%2?0x3a3b3e:0x29272b))
      }
      if(last)chrome.join(last,ring)
      last=ring
    }
    const radial=[.82,-.572,0]
    lathe(chrome,[x,y,z+7.31],[[1.22,6.84],[1.27,7.14],[1.12,7.28,71],[.79,7.29,90],[.67,7.18,155]],metal,16,radial)
    disc(black,x+7.16*radial[0],y+7.16*radial[1],z+7.31,.81,.075,dark,6,.015,radial)
    const a=[3.23,3.59,3.63][i]
    disc(ink,x+5.64*cos(a),y+5.64*sin(a),z+16,.61,.21,0xffffff,16,.07)
  }
  for(const [i,[x,y]] of toggles.entries()){
    const p=[x,y,top(x,y)]
    lathe(chrome,p,[[6.1,-.98],[6.05,.83],[5.51,1.18,70],[3.2,1.18,90]],nickel,36)
    hexNut(chrome,x,y,p[2]+1.10,5.36,1.86,nickel)
    lathe(chrome,p,[[3.31,2.88],[3.25,5.1],[3,5.42,47],[2.38,5.42,90],[1.95,4.9,157]],nickel,26)
    lathe(rim,p,[[2.25,3.38],[2.32,4.86,7],[1.26,5.25,78],[0,5.26,90]],coal,16)
    lathe(chrome,[x,y,p[2]+4.4],[[1.17,.21],[.91,1.65],[.89,3],[1.18,6.77],[1.2,7.55],
      [1.15,7.87,16],[.99,8.17,34],[.76,8.45,52],[.42,8.62,71],[0,8.7,90]],nickel,24,[.05,i?.27:-.27,1])
  }
}

export function makeBody(parts){
  shell(parts)
  cavities(parts)
  pickups(parts)
  electronics(parts)
}
