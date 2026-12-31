import {PI,rad,sin,cos,tau,mesh,frame,contour,rect,shell,box,ball,ring,rim,tube,screw,roller,joint,spin,press,back,top,side} from './shape.mjs'
import {label} from './finish.mjs'
export const cx=12.8,cy=40.9,flange=22.9,plan=[-PI/2,0,PI]
const round=(p,m,x,y,z,r,h,n=32)=>ring(p,m,r,z,z+h,0,.09,n,x,y)
const flat=(p,m,x,y,z,w,h,r=.1,angle=0)=>box(p,m,x,y,z,w,h,.07,r,.02,[0,0,angle],2)
function torso(root,m){
 const p=frame(root,0,0,0,plan)
 // The two shoulders have different outlines, and the top deck laps over a relieved back.
 const trace=[[-65.25,10],[-65.25,-12.6],[-64.35,-17.05],[-61.9,-19.45],[-57,-20.2],[13,-20.2],[19.8,-20.7],[24.9,-22.1],[39.2,-22.1],[46,-23.3],[56.5,-24.05],[62,-22.3],[64,-18],[64.15,9.8],[57,14.8],[40,16.55],[27.3,16.85],[-46,16.85],[-56,15.95],[-62.65,13.85]]
 const cross=(k)=>contour(trace.map(([x,y])=>[x*(1-k/64),y*(1-k/22)]),3)
 shell(p,m.shadowSkin,[[.28,cross(3.1)],[.55,cross(1.83)],[1.6,cross(.67)],[3.95,cross(.03)],[8.3,cross(0)],[56.95,cross(0)],[57.5,cross(.33)]])
 shell(p,m.seam,[[57.35,cross(.48)],[57.97,cross(.48)]])
 shell(p,m.skin,[[57.8,cross(.21)],[58.2,cross(-.01)],[64.8,cross(-.01)],[67.55,cross(.35)],[69.16,cross(1.2)],[69.55,cross(2.1)]])
 // Smooth bottom and top chamfers, sculpted forefinger recess under the shutter.
 const hand=(s,pinch=0,off=0)=>{
  const pts=[[28.25,11.8],[29.15,19.7-pinch*.36],[31.05,31.7-pinch*.96],[33.4,38.05-pinch],[37.9,41.55-pinch],[45.5,42.7-pinch],[51,42.6-pinch],[57.9,39.9-pinch*.67],[62.1,32.75-pinch*.25],[64.7,22.7],[65.42,10.7],[65.2,-11.4],[63.4,-18.55],[59,-20.5],[53.7,-16],[50.65,-4.9],[45.8,8.7],[36.2,10.5]]
  return contour(pts.map(([x,y])=>[47+(x-47)*(1-s/19)+off,11+(y-11)*(1-s/30)]),4)
 }
 shell(p,m.grip,[[.48,hand(3.5)],[.92,hand(1.36)],[2.63,hand(.27)],[6,hand(.1)],[29,hand(.01)],[36,hand(.02,.4)],[42,hand(.19,1.45,.16)],[48.7,hand(.23,5.1,.28)],[51.8,hand(.2,5.9,.27)],[54.6,hand(.04,5.35,.14)],[57.35,hand(.02,3.55)],[59.1,hand(.02,1.83)],[60.65,hand(.05,.36)],[61.55,hand(.28,.25)]])
 shell(p,m.seam,[[61.49,hand(.39,.3)],[61.97,hand(.35,.25)]])
 const shoulderQ=contour([[26,14],[29,26],[33.3,37.9],[38.8,42.05],[46,43.05],[51.6,42.9],[58,39.7],[62.1,32.4],[64.7,18],[65.13,5.7],[64.5,-6.2],[61,-11],[39,-7],[28,4]],5)
 const sloped=(k)=>((x,y)=>70.18+k-.204*Math.max(0,y-15)+.009*(x-47))
 const trim=(s)=>shoulderQ.map(([x,y])=>[45+(x-45)*(1-s/19),13+(y-13)*(1-s/28)])
 shell(p,m.deckSkin,[[61.8,trim(.3)],[62.36,trim(0)],[sloped(-.89),trim(0)],[sloped(-.15),trim(.48)],[sloped(0),trim(1.2)]])
 const plate=contour([[-65.47,10.9],[-65.4,-9.6],[-61.7,-12.9],[-51.9,-15.23],[-36.7,-15.48],[-32.6,-14.3],[-31.52,10.9],[-33.9,16.6],[-52.5,16.46],[-61.3,14.6]],5)
 const panel=(pts,low,high,x,y)=>{
  const shrink=t=>pts.map(([u,v])=>[x+(u-x)*(1-t),y+(v-y)*(1-t)])
  shell(p,m.seam,[[low,shrink(.013)],[low+.56,shrink(.013)]])
  shell(p,x<0?m.lidSkin:m.deckSkin,[[low+.54,shrink(.016)],[low+1.1,pts],[high-.58,pts],[high-.17,shrink(.017)],[high,shrink(.048)]])
 }
 panel(plate,68.5,71.25,-46,0)
 const topR=contour([[5.8,15.8],[13.7,16.5],[39.2,16.75],[55.5,16.41],[61.9,13.95],[63.87,7.91],[64.8,-6],[64,-14.3],[61.53,-18.6],[55.5,-19.75],[37.55,-19.91],[9.15,-18.65],[5,-13.6]],4)
 panel(topR,68.9,71,37,1)
 label(p,m.chalk,'@focal',-43.3,3.6,71.3,6.25,6.25)
 box(p,m.shadowSkin,-48.63,-17.48,68.89,29.12,6.4,2.8,3,.38)
 label(p,m.chalk,'α7 IV',-45.48,-17.84,70.34,8.7,2.23)
 // Infrared/assist window on the front, plus the embossed model badges.
 box(root,m.seam,-17.5,66.1,16.92,10.4,4.95,.71,2.42,.26)
 box(root,m.rubber,-17.43,66.1,17.25,9.86,4.44,.28,2.14,.095)
 round(root,m.screw,-19.83,66.1,17.3,1.91,.25)
 round(root,m.clearBlack,-19.83,66.1,17.54,1.57,.12)
 ball(root,m.lamp,-19.83,66.1,17.62,1.23,1.23,.28)
 label(root,m.typeMetal,'α',51.55,62.5,17.02,6.54,4.98)
 box(root,m.seam,51.55,55.03,16.94,10.07,4.17,.19,.37,.05)
 box(root,m.black,51.55,55.03,17.03,9.62,3.73,.17,.21,.05)
 label(root,m.typeMetal,'7',51.55,55.02,17.16,2.8,3.01)
 const release=frame(root,-14.3,18.74,16.78,[0,0,.68])
 box(release,m.seam,0,0,.85,10.7,8.75,2.25,3.98,.59)
 const button=press(release,'LensRelease',0,0,1.76,1.02)
 box(button,m.matte,0,0,.78,9.42,7.27,1.92,3.43,.6)
 for(let j=-3;j<=3;j++)box(button,m.lip,j*.79,0,1.74,.2,4.52,.12,.085,.04,null,1)
}
function finders(root,m){
 const x=cx
 // Keystone finder casting and the tapering Sony face.
 const p=frame(root,x,0,0,top)
 const draw=(w,a,b,r)=>rect(w,b-a,r,6,0,-(a+b)/2)
 shell(p,m.prismSkin,[[63.4,draw(47.4,-15.9,17.55,3.9)],[67.2,draw(47.1,-19.4,21.94,3.3)],[69,draw(46.1,-20.5,22.19,2.77)],[73,draw(44.9,-22,21,2.43)],[87.5,draw(34.2,-22,15.87,2.17)],[90.35,draw(31.67,-21.6,14.76,2.64)],[90.72,draw(30.19,-21.4,14.3,2.87)]])
 const face=frame(root,x,80.43,18.95,[-.34,0,0])
 shell(face,m.nameSkin,[[-.96,[[-21.42,-9.69],[21.42,-9.69],[15.35,10.44],[-15.35,10.44]]],[.19,[[-20.94,-9.39],[20.94,-9.39],[15.23,10.24],[-15.23,10.24]]],[.63,[[-20.68,-9.12],[20.68,-9.12],[14.98,9.94],[-14.98,9.94]]]])
 label(face,m.chalk,'SONY',0,.89,.74,24.68,4.62)
 // Auxiliary microphone slots occupy the sloping chamfers either side of the finder.
 for(const sign of [-1,1]){
  const port=frame(root,x+sign*19.99,79.1,9.1,[0,sign*PI/2,sign*0.0])
  port.rotateX(-.356)
  box(port,m.seam,0,0,.11,6.37,1.3,.86,.6,.19)
  for(let i=-4;i<=4;i++)box(port,m.screw,i*.51,0,.562,.102,.61,.058)
 }
 // Rounded tunnel and concave rubber eye cup. The central opening is left through.
 const ev=frame(root,x,80.22,-10.8,back)
 box(ev,m.skin,0,-1.23,5.94,39.1,26.17,14.22,8.38,2.21)
 box(ev,m.shadowSkin,0,0,9.18,38.31,25.25,12.86,9.4,1.39)
 box(ev,m.seam,0,0,15,40.9,26.34,1.95,8.95,.51)
 box(ev,m.black,0,0,16.25,42.57,26.7,1.65,9.1,.47)
 const cup=(z,w,h,rt,rb,dy)=>[z,rect(w,h,1,8).map(([a,b],j)=>{
  const k=Math.floor(j/9),u=(k+j%9/8)*PI/2,r=k<2?rt:rb
  return [((k===0||k===3)?1:-1)*(w/2-r)+r*cos(u),(k<2?1:-1)*(h/2-r)+r*sin(u)+dy]})]
 shell(ev,m.rubber,[cup(16.21,43.2,26.42,10.15,5.72,.16),cup(17.24,45,27.34,10.95,5.71,.1),cup(20.1,45.85,28.09,11.5,5.91,0),cup(22.99,46.21,28.07,11.8,6.19,.02),cup(24.71,45.93,27.8,11.8,6.33,.16),cup(25.57,44.51,26.69,11.8,5.9,.39),cup(25.79,43.48,25.99,11.55,5.3,.52),cup(25.27,41.24,24.1,10.7,4.88,.75),cup(23.23,38.44,21.65,9.65,4.6,.98),cup(20.09,35.66,19.15,8.4,3.65,.87),cup(18.36,34.36,18.91,7.56,3.49,.78),cup(17,34.36,18.91,7.56,3.49,.78)],false)
 rim(ev,m.matte,0,.98,16.93,29.3,18.93,3.3,2.65,2.05)
 rim(ev,m.seam,0,.98,17.32,24.06,13.92,1.86,1.51,1.26)
 box(ev,m.clearBlack,0,.98,17.45,21.59,11.54,.62,.86,.15)
 box(ev,m.finder,0,.98,17.83,21.24,11.21,.33,.91,.15)
 box(ev,m.clearBlack,0,.98,18.01,16.9,9.66,.105,.44,.049)
 box(ev,m.rubber,0,-10.36,21.13,15.92,5.86,3.34,1.19,.41)
 box(ev,m.seam,0,-10.1,22.85,9.71,2.83,.21,.62,.07)
 box(ev,m.lamp,0,-10.1,22.99,8.13,1.8,.13,.54,.03)
 for(let k of [-1,1])box(ev,m.seal,k*10.6,-11.68,23.18,2.23,3.64,1.21,.4,.28)
 label(root,m.red,'T*',x+19.61,80.45,-21.02,3.9,2.68,side)
 const diopter=frame(root,x-19.7,79.12,-17.29,[0,-PI/2,0])
 ring(diopter,m.seam,5.95,-.8,.18,0,.07,36)
 const adj=spin(diopter,'Diopter',0,0,.1,[-1.66,1.66])
 ring(adj,m.black,5.32,-.4,1.88,0,.15,44)
 roller(adj,m.matte,0,0,-.07,1.71,5.65,40,.39)
 ring(adj,m.rubber,3.99,1.86,2,0,.06,32)
 // Multi Interface shoe, separate rails, spring plate and recessed contacts.
 const shoe=frame(root,x,90.57,-1.41,plan)
 box(shoe,m.shadowSkin,0,0,.65,26.93,23.75,2.18,2.26,.84)
 box(shoe,m.skin,0,0,2.24,23.78,21.53,2.16,1.44,.5)
 box(shoe,m.seam,0,-.31,3.34,19.81,19.53,.31,.39,.1)
 box(shoe,m.rubber,0,.6,3.56,16.27,17.75,.49,.51,.17)
 round(shoe,m.seam,0,-.68,3.72,2.9,.22)
 round(shoe,m.steel,0,-.68,3.96,2.21,.33)
 round(shoe,m.silver,0,-.68,4.28,1.68,.045)
 for(let k of [-1,1]){
  box(shoe,m.graphite,k*9.58,0,4.03,1.21,19.98,2.3,.31,.19)
  box(shoe,m.steel,k*7.79,-.62,5.04,4.87,18.73,1.04,.42,.21)
  box(shoe,m.skin,k*7.79,-.62,5.59,4.7,18.52,.15,.4,.06)
  box(shoe,m.graphite,k*3.92,-4.73,3.94,2.5,7.36,.34,.83,.1)
  screw(shoe,m,k*3.96,-6.57,4.12,.91)
 }
 box(shoe,m.skin,0,9.07,4.73,20.48,2.33,1.81,.37,.24)
 box(shoe,m.seam,0,7.6,4.15,11.14,1.12,.9,.21,.08)
 for(let i=-10;i<=10;i++)box(shoe,m.gold,i*.49,7.09,4.41,.21,.81,.15)
}
function doors(root,m){
 // Rounded port doors wrap around the left side, staggered at the hinge.
 const p=frame(root,64.91,0,0,side)
 const door=(x,y,w,h,r)=>{
  box(p,m.seam,x,y,.28,w,h,.85,r,.23)
  box(p,m.shadowSkin,x,y,.492,w-.77,h-.73,.76,r-.28,.29)
 }
 door(-5.62,45.51,14.9,35.41,1.55)
 door(-5.62,17.02,14.9,20.67,1.56)
 door(8.92,46.28,13.65,28.96,1.75)
 door(8.92,18.97,13.65,24.8,1.39)
 for(let [k,x,y] of [['MIC',-6.05,56.38],['@head',-6.01,35.08],['HDMI',-5.95,16.35],['@usb',9.06,48.9],['MULTI',8.99,25.83]]){
  label(p,m.rim,k,x,y,.925,k[0]==='@'?3.13:6.63,k[0]==='@'?3.13:1.45)
 }
 for(const [x,y] of [[-6.7,28.1],[10.5,32],[15.88,44.5],[1.64,16.1]])box(p,m.seam,x,y,.87,3.52,.88,.15,.38,.06)
 screw(p,m,-9.68,8.51,.85,1.11)
 screw(p,m,16.96,57.95,.11,1.27)
 const card=frame(root,-64.68,0,-4,[0,-PI/2,0])
 box(card,m.seam,.03,31.12,.13,25,51.13,1.16,3,.34)
 box(card,m.grip,.03,31.12,.6,24.37,50.61,1.05,2.67,.32)
 box(card,m.seam,-7.46,42.46,1.19,4.93,12.32,.34,2.21,.12)
 const latch=joint(card,'CardLatch',-7.46,43.28,1.28,'slide',[0,-1,0],[0,.002])
 box(latch,m.rubber,0,0,.18,3.77,7.42,.78,1.62,.18)
 for(let j=-2;j<=2;j++)box(latch,m.lip,0,j*.87,.63,2.7,.33,.32,.13,.09,null,2)
 const base=frame(root,0,0,0,[PI/2,0,0])
 box(base,m.skin,16.85,-.88,-.54,91.94,31.06,.89,2.47,.31)
 box(base,m.seam,cx,3.62,-.1,7.64,7.64,.092,3.81,.04)
 ring(base,m.steel,3.72,-.095,-.009,2.53,.028,36,cx,3.62)
 ring(base,m.seam,2.54,-.076,-.057,0,0,32,cx,3.62)
 ring(base,m.silver,2.49,-.07,-.052,2.19,.007,32,cx,3.62)
 for(let j=-4;j<=4;j++)for(let s of [-1,1]){
  const start=Math.abs(j)<3?4.75:1.22
  flat(base,m.screw,cx+s*(start+17)/2,1+j*2.21,-.052,17-start,.46)
 }
 for(const [x,y] of [[-49.76,38.15],[-55,-12],[-40,-14],[-24,-12],[-27,11],[-3,-12],[19,-12],[6,11.02],[20,11.02],[57.2,10.1],[57.2,-11.36]]){
   screw(base,m,x,y,x<-29?-.333:-.14,1.56,null,.74+.033*x)
 }
 box(base,m.seam,-46.34,11.63,-.43,27.8,44.34,.67,4.7,.26)
 box(base,m.shadowSkin,-46.34,11.63,-.275,27.01,43.64,.52,4.47,.21)
 box(base,m.seam,-45.98,13.7,-.053,7.26,13.1,.08,1,.023)
 const lock=joint(base,'BatteryLatch',-45.91,14.74,-.09,'slide',[0,-1,0],[0,.002])
 box(lock,m.matte,0,0,.02,4.57,7.56,.115,.71,.05)
 for(let j=-2;j<=2;j++)flat(lock,m.rim,0,j*.93,.052,3.31,.23)
 for(let [s,t] of [['LOCK',-1],['OPEN',1]])label(base,m.rim,s,-46+t*6.6,14,-.001,6.65,1.49,[0,0,-PI/2])
}
export function cameraBody(root,m){
 torso(root,m);finders(root,m);doors(root,m)
}
