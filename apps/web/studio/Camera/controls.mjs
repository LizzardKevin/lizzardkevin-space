import * as T from 'three'
import {PI,tau,rad,sin,cos,frame,box,ring,lathe,roller,rim,ball,mesh,tube,contour,shell,joint,press,spin,back} from './shape.mjs'
import {label,band} from './finish.mjs'
import {plan} from './body.mjs'
const full=[-tau,tau]
function key(p,m,id,x,y,z,r,txt=id,w=r*1.44,h=2.05,edge=1.21,travel=.61){
 const base=frame(p,x,y,z)
 ring(base,m.seam,r+.92,-1.02,.31,0,.18,30)
 ring(base,m.matte,r+.64,.15,.64,r+.13,.15,30)
 const k=press(base,id,0,0,.28,travel)
 lathe(k,m.key,[[0,-.36],[r-.16,-.36],[r,0],[r,edge-.45],[r-.09,edge-.17],[r-.41,edge],[0,edge]],32)
 if(txt)label(k,m.chalk,txt,0,.03,edge+.038,w,h)
 return k
}
function upper(root,m){
 const p=frame(root,0,0,0,plan)
 // Stepped combination mode selector. Both dials share an axle but their locks are independent.
 const mount=frame(p,22.03,.23,71)
 ring(mount,m.seam,11.53,-.7,.49,0,.24,64)
 const lower=spin(mount,'DriveMode',0,0,.23,[-.72,0],null,{stops:[0,-.36,-.72],values:['Still','Movie','S&Q']})
 ring(lower,m.black,10.94,0,4.64,0,.19,72)
 ring(lower,m.graphite,10.87,4.56,4.96,0,.1,72)
 box(lower,m.jet,-3.01,9.89,2.06,5.91,3.52,4,.65,.36,[0,0,.27])
 const unlock=press(lower,'DriveLock',-3.24,11.41,2.06,.87,[-PI/2,0,.23])
 box(unlock,m.key,0,0,.43,4.6,3,.99,.51,.2)
 for(let j=-1;j<=1;j++)box(unlock,m.rim,j*1.08,0,.98,.35,2.04,.19,.16,.07)
 for(let [j,s] of ['@photo','@movie','S&Q'].entries())band(lower,m.chalk,s,10.99,2.47,PI+j*.36,j===2?3.45:2.73,j===2?1.79:2.11)
 box(mount,m.chalk,0,-12.91,.17,.64,2.78,.48,.24,.14)
 const dial=spin(mount,'Mode',0,0,4.96,[-PI,PI],null,{step:PI/4,stops:[-PI,-PI*.75,-PI*.5,-PI*.25,0,PI*.25,PI*.5,PI*.75],values:['P','A','S','M','1','2','3','AUTO'],index:PI})
 ring(dial,m.key,10.35,-.14,6.5,0,.21,72)
 roller(dial,m.key,0,0,.15,5.99,10.69,88,.47,.13)
 roller(dial,m.rim,0,0,.15,5.99,10.69,88,.47,-.13)
 ring(dial,m.rim,10.59,5.94,6.25,0,.12,72)
 ring(dial,m.key,10.38,6.24,6.57,0,.13,72)
 mesh(dial,new T.CircleGeometry(10.25,88),m.dial,0,0,6.589)
 // Each legend points towards the index when its detent sits at nine o'clock.
 const {stops,values}=dial.userData.alpha
 values.forEach((s,i)=>{
  const t=PI-stops[i],auto=s==='AUTO',number=/^\d$/.test(s)
  const radius=auto?5.61:number?7.44:7.57
  const pivot=frame(dial,radius*cos(t),radius*sin(t),6.605,[0,0,t-PI])
  if(auto)box(pivot,m.teal,0,0,0,6.88,2.69,.061,.32,.02)
  label(pivot,m.chalk,s,0,0,.064,auto?6.12:s==='M'?3.05:number?1.89:2.41,auto?1.78:2.62)
 })
 for(let r of [5.26,9.49])lathe(dial,m.paper,[[r+.15,6.59],[r+.15,6.65],[r-.15,6.65],[r-.15,6.59]],40,0,0,0,null,PI*.375,PI*1.125)
 for(let a of [PI*.375,PI*1.125])box(dial,m.paper,7.35*cos(a),7.35*sin(a),6.63,4.31,.32,.068,.14,.02,[0,0,a])
 box(mount,m.chalk,-11.79,0,1.76,1.84,.66,1.21,.25,.14)
 // Rear command dials, right-hand centre is a mechanical push lock.
 for(const [id,x,y,r,z] of [['DialL',38.19,-12.23,7.72,71.04],['DialR',55.64,-8.53,8.52,70.91]]){
  const lock=id==='DialR'
  ring(p,m.seam,r+.38,z-.42,z+.41,0,.19,52,x,y)
  const wheel=spin(p,id,x,y,z+.29,full,null,{continuous:true})
  ring(wheel,m.black,r-.19,-.14,3.92,0,.23,58)
  roller(wheel,m.black,0,0,.1,3.69,r+.27,lock?35:31,.49)
  ring(wheel,m.lip,r-.21,3.79,3.98,0,.09,62)
  ring(wheel,m.skin,r-.34,3.96,4.13,lock?3.38:0,.07,60).userData.film=lock?[13.9,-8.2,.21]:[7.8,6.9,-.36]
  if(lock){
   ring(wheel,m.seam,3.49,3.96,4.16,0,.09,30)
   ring(wheel,m.steel,2.58,4.07,4.23,1.84,.061,32)
   const b=press(p,'DialLock',x,y,z+4.16,.96)
   ring(b,m.rim,1.91,-.37,1.56,0,.24,32)
   ring(b,m.key,1.69,1.47,1.67,0,.08,32)
  }
 }
 key(p,m,'C2',37.56,9.64,71,3.04,'C2',4.11,2.08)
 const rec=key(p,m,'REC',51.13,9.72,71,4.04,null,0,0,1.16,.8)
 ring(rec,m.accent,3.13,1.134,1.39,2.37,.1,44)
 ring(rec,m.rim,2.34,1.162,1.31,0,.065,34)
 // Shutter and surrounding power lever are coaxial but move separately.
 const slope=frame(p,43.18,27.34,67.96,[-.201,0,-.025])
 ring(slope,m.seam,8.43,-1.26,.23,0,.31,64)
 const power=spin(slope,'Power',0,0,.02,[-.48,0],null,{values:['ON','OFF'],stops:[-.48,0]})
 lathe(power,m.key,[[5.66,-.49],[8.18,-.49],[8.18,.77],[7.55,2.52],[7.01,2.81],[5.95,2.81],[5.65,2.47],[5.66,-.49]],56)
 box(power,m.key,0,7.48,1.21,5.36,4.32,2.39,1.48,.43)
 box(power,m.deep,0,8.71,1.85,1.22,2.3,1.52,.36,.21)
 box(power,m.chalk,7.58,-1.08,1.49,.68,.71,2.13,.21,.093,[0,-.303,-.139])
 box(power,m.chalk,6.93,-.98,2.807,1.04,.71,.076,.19,.036,[0,0,-.139])
 for(const side of [-1,1])box(power,m.rim,side*.95,8.77,2.46,.27,2.23,.12,.124,.04)
 const shutter=press(slope,'Shutter',0,0,1.6,1.2,null,{half:.00058})
 lathe(shutter,m.gun,[[0,-.63],[5.43,-.63],[5.43,1.1],[5.32,1.57],[4.98,1.83],[0,1.83]],56)
 ring(shutter,m.graphite,5.04,1.813,1.91,0,.037,56)
 mesh(shutter,new T.CircleGeometry(4.93,64),m.shutter,0,0,1.935)
 label(slope,m.chalk,'OFF',11.52,-1.56,.15,4.66,1.98,[0,0,0])
 label(slope,m.chalk,'ON',9.66,-6.95,.154,3.63,1.98,[0,0,0])
 const front=frame(p,46.03,34.82,59.76,[-.124,0,0])
 ring(front,m.seam,8.81,-1.52,2.16,0,.24,48)
 const f=spin(front,'DialFront',0,0,0,full,null,{continuous:true})
 ring(f,m.black,9.24,-1.44,1.93,0,.18,56)
 roller(f,m.lip,0,0,-1.38,1.9,9.88,42,.68)
}
function monitor(backPanel,m){
 const p=backPanel
 // Fixed recess, double hinge and a 3:2 active panel with conventional lower-left UV origin.
 box(p,m.seam,-19.42,30.64,20.56,79.88,54.09,1.98,1.72,.61)
 box(p,m.rubber,-19.42,30.64,21.54,78.91,53.18,.46,1.15,.16)
 for(const sy of [8.74,50.68]){
  box(p,m.shadowSkin,-60.61,sy,20.97,4.13,9.86,4.95,.79,.36)
  const post=frame(p,-60.61,sy,23.47,[-PI/2,0,0])
  ring(post,m.skin,2.09,-4.91,4.91,0,.29,28)
  ring(post,m.matte,1.51,sy<20?-4.86:-6.75,sy<20?7.96:4.86,0,.11,24)
 }
 const hinge=joint(p,'ScreenHinge',-60.61,30.61,23.47,'turn',[0,1,0],[-PI,0])
 const axis=frame(hinge,0,0,0,[-PI/2,0,0])
 ring(axis,m.black,2.28,-14.81,14.81,0,.35,30)
 ring(axis,m.skin,2.33,-12.66,12.66,0,.21,30)
 const pivot=joint(hinge,'ScreenTilt',1.73,0,.56,'turn',[1,0,0],[-PI,PI/2])
 box(pivot,m.black,1.27,0,0,4.66,14.84,3.44,1.52,.71)
 box(pivot,m.shadowSkin,39.44,0,-.07,78.44,52.72,4.77,1.34,.69)
 box(pivot,m.seam,39.44,0,2.01,77.63,51.98,.61,1.12,.16)
 box(pivot,m.lcdEdge,39.44,0,2.37,77.08,51.62,.46,.96,.19)
 rim(pivot,m.graphite,39.44,0,2.29,77.36,51.71,1.22,.36,.35)
 const plate=new T.MeshStandardMaterial({name:'A7_PanelGlass',color:0x343449,metalness:.62,roughness:.295})
 const lcd=mesh(pivot,new T.PlaneGeometry(62.35,41.57),plate,41.53,.04,2.635)
 lcd.name='A7_Screen'
 lcd.userData.alpha={id:'Screen',kind:'display',width:.06235,height:.04157,normal:[0,0,1],up:[0,1,0],aspect:1.5,flipY:true}
 box(pivot,m.rubber,39.43,0,-2.47,76.62,50.58,.42,.88,.18)
}
function lower(root,m){
 const p=frame(root,0,0,0,back)
 monitor(p,m)
 // A shaped command deck follows the swell of the thumb grip.
 const controls=contour([[20,2.25],[22.77,1.68],[50.95,1.68],[58.78,3.85],[62.58,9.33],[62.58,54.5],[60.64,61.72],[52,63.21],[25.08,59.55],[21.27,56.88],[21.2,37],[20.98,32],[19.94,27.98],[19.76,18.06],[21.13,12.38]],3)
 const inset=s=>controls.map(([x,y])=>[41+(x-41)*(1-s),32+(y-32)*(1-s*.8)])
 shell(p,m.skin,[[18.5,inset(.043)],[22.35,inset(0)],[23.97,inset(.028)],[24.82,inset(.068)],[25.02,inset(.095)]])
 const thumb=contour([[40.31,57.52],[41.34,59.83],[51,59.84],[56.44,58.18],[59.41,52.67],[59.28,11.23],[58.16,5.39],[52.74,4.81],[49.64,5.96],[49.06,15.06],[47.99,28.89],[44.56,33.86],[40.76,37.76]],4)
 const profile=s=>thumb.map(([x,y])=>[51+(x-51)*(1-s),32+(y-32)*(1-s*.32)])
 shell(p,m.seam,[[24.3,profile(-.035)],[25.24,profile(-.035)]])
 shell(p,m.thumb,[[25.14,profile(.007)],[25.74,profile(.025)],[26.61,profile(.163)],[27.08,profile(.32)]])
 // Top row just below the finder.
 box(p,m.shadowSkin,-41.87,64.12,19.94,39.24,11.98,3.48,3.13,.97)
 key(p,m,'C3',-53.12,64.48,21.67,3.59,'C3',4.54,2.22)
 label(p,m.chalk,'@key',-58.97,67.01,21.81,3.67,2.32)
 const menu=frame(p,-40.69,64.44,21.86)
 box(menu,m.seam,0,0,.05,13.38,7.67,.64,3.71,.23)
 box(menu,m.matte,0,0,.39,12.82,7.09,.76,3.54,.28)
 const mk=press(menu,'Menu',0,0,.69,.75)
 box(mk,m.key,0,0,.32,11.47,5.84,1.37,2.86,.47)
 label(mk,m.chalk,'MENU',0,0,1.07,7.48,2.02)
 box(p,m.shadowSkin,35.71,64.16,21.83,52.28,11.06,5.32,4.19,1.37)
 key(p,m,'C1',16.26,64.7,24.49,3.52,'C1',4.3,2.14)
 key(p,m,'AFON',28.73,64.42,24.49,4.34,'AF-ON',6.66,1.74,1.71)
 label(p,m.chalk,'@mag',36.61,66.79,24.54,3.01,3.31)
 key(p,m,'AEL',52.93,64.13,24.49,3.39,'AEL',4.69,1.77)
 label(p,m.chalk,'@grid',57.77,67.11,24.56,3.64,2.95)
 ring(p,m.matte,6.11,24.99,25.67,0,.26,44,29.54,51.09)
 ring(p,m.seam,5.63,25.12,25.86,0,.17,42,29.54,51.09)
 const stick=joint(p,'Joystick',29.54,51.09,25.67,'stick',[0,0,-1],[0,.00064],null,{tilt:.198})
 ring(stick,m.deep,3.09,-.27,1.62,0,.38,32)
 lathe(stick,m.key,[[0,.91],[3.89,.91],[4.58,1.33],[4.82,2.53],[4.52,2.91],[4.07,3.09],[0,3.09]],34)
 for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){
  const x=i*1.38+(j%2)*.68,y=j*1.2
  if(x*x+y*y<16.6)ball(stick,m.rim,x,y,3.05,.51,.5,.47,8)
 }
 key(p,m,'Fn',29.61,39.74,25.04,2.95,'Fn',3.84,2.18)
 label(p,m.chalk,'@return',34.65,42.83,25.07,3.33,3.46)
 const w=frame(p,34.22,24.02,25)
 ring(w,m.seam,10.94,-.59,.27,0,.29,70)
 ring(w,m.matte,10.51,.22,.83,8.91,.27,62)
 const wheel=spin(w,'Wheel',0,0,.45,full,null,{continuous:true})
 ring(wheel,m.key,9.41,-.37,1.11,4.02,.23,64)
 roller(wheel,m.rim,0,0,.31,1.53,9.72,52,.51)
 for(let k=0;k<4;k++){
  const a=PI/2-k*PI/2
  const piece=press(w,['Up','Right','Down','Left'][k],0,0,1.49,.49,null,{sector:a})
  lathe(piece,m.skin,[[3.91,-.18],[9.19,-.18],[9.29,.14],[8.94,.56],[8.18,.76],[5.74,.66],[4.56,.38],[3.99,.31],[3.91,-.18]],18,0,0,0,null,a-PI/4+.004,a+PI/4-.004)
  for(let j=-5;j<=5;j++){
   let t=a+j*.133
   box(piece,m.rim,8.89*cos(t),8.89*sin(t),.54,.88,.31,.19,.14,.06,[0,0,t],1)
  }
 }
 const ok=press(w,'Center',0,0,1.01,.67)
 ring(ok,m.key,3.89,-.73,1.27,0,.23,46)
 ring(ok,m.topSkin,3.54,1.22,1.41,0,.08,40).userData.film=[-5.4,3.2,-.54]
 label(w,m.chalk,'DISP',0,11.73,.094,4.78,1.62)
 label(w,m.chalk,'ISO',12.18,.02,.154,2.97,1.58)
 label(w,m.chalk,'@drive',-11.72,0,.154,2.32,5.59)
 key(p,m,'Playback',29.83,7.93,25.03,3.1,'@play',3.86,3.55)
 key(p,m,'C4',41.84,7.93,25.03,3.1,'@delete',3.67,3.69)
 label(p,m.chalk,'C4',46.25,12.43,25.11,4.35,2.2)
}
export function controls(root,m){upper(root,m);lower(root,m)}
