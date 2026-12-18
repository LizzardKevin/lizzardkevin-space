// Generated from Moyu d413ff82e0112797858af7256060253ddc504de6 by scripts/export-moyu-vessel.mjs.
type ShipPose = {origin:number[];yaw:number;speed:number;roll?:number;trim?:number};
export const transom=-5.84, prow=4.45;
const stations: [number,number][] = [
  [transom,1.57],[-5.35,2.06],[-4.52,2.34],[-3.52,2.40],[-1.25,2.46],[.98,2.38],
  [1.98,2.21],[2.88,1.91],[3.58,1.43],[4.14,.76],[prow,0],
];
export function deckSpanAt(x:number) {
  for(let i=1; i<stations.length; i++) {
    const [a,za]=stations[i-1], [b,zb]=stations[i];
    if(x>=a && x<=b)return za+(zb-za)*(x-a)/(b-a);
  }
  return 0;
}
export const oceanPitch=.1425;
const step=oceanPitch;
const half=46;
const farSteps=[.17,.19,.22,.252,.29,.33,.382];
const count=2*(half+farSteps.length);
export const side=count+1; const positions=side*side;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(n:number)=>{const u=clamp(n);return u*u*(3-2*u);};
const axis=(()=>{
  const right=Array.from({length:half+1},(_,k)=>k*step);
  for (const d of farSteps)right.push(right[right.length-1]+d);
  return [...right.slice(1).reverse().map(v=>-v),...right];
})();
const wakeStart=transom+.41;
const beam=Float32Array.from({length:Math.round((prow-wakeStart)*100)+1},(_,k)=>deckSpanAt(k*.01+wakeStart));

// Separate the two axes using sin(x+z) = sin(x)cos(z) + cos(x)sin(z).
// A fixed number of trig calls per row/column, including while sailing.
class Carrier {
  private sx=new Float32Array(side);
  private cx=new Float32Array(side);
  private sz=new Float32Array(side);
  private cz=new Float32Array(side);
  private kx:number;private kz:number;private w:number;
  constructor(x:number,z:number,w:number){this.kx=x;this.kz=z;this.w=w;}
  phase(x:number,z:number,t:number){
    for(let i=0;i<side;i++){
      const a=this.kx*(axis[i]+x)-this.w*t,b=this.kz*(axis[i]+z);
      this.sx[i]=Math.sin(a);this.cx[i]=Math.cos(a);
      this.sz[i]=Math.sin(b);this.cz[i]=Math.cos(b);
    }
  }
  at(i:number,j:number){return this.sx[i]*this.cz[j]+this.cx[i]*this.sz[j];}
}

export class OceanCells {
  readonly position=new Float32Array(positions*3);
  readonly uv=new Float32Array(positions*2);
  private height=new Float32Array(positions);
  private salt=new Float32Array(positions);
  private swell=new Float32Array(positions);
  private falloff=new Float32Array(positions);
  private carriers=[new Carrier(.71,.44,1.07),new Carrier(-.52,1.26,1.51),
    new Carrier(3.15,-1.74,2.73),new Carrier(1.94,4.42,3.62),new Carrier(5.9,5.42,4.3),new Carrier(-1.71,-1.46,2.08)];
  private centerX=NaN;
  private centerZ=NaN;
  private tick=-1;
  private align(x0:number,z0:number){
    const x=Math.round(x0/step)*step,z=Math.round(z0/step)*step;
    if(x===this.centerX&&z===this.centerZ)return;
    this.centerX=x;this.centerZ=z;
    const p=this.position;
    for(let j=0,k=0;j<side;j++){
      const zc=axis[j]+z;
      for(let i=0;i<side;i++,k++){
        const xc=axis[i]+x;
        const d=Math.sqrt(axis[i]**2+axis[j]**2);
        this.falloff[k]=(1-smooth((d-12)/24)*.61)*(1-smooth((d-25)/18));
        this.salt[k]=Math.sin(xc*15.5-zc*3.91)*Math.cos(zc*12.18-xc*5.1);
        this.swell[k]=.79+.21*Math.sin(xc*.15-zc*.082);
        p[k*3]=xc;p[k*3+2]=zc;
      }
    }
  }
  update(ship:ShipPose,time:number,motion:boolean,rough:number){
    const tick=Math.floor(time*30);
    if(this.tick===tick)return false;
    this.tick=tick;

    this.align(ship.origin[0],ship.origin[2]);
    const c=Math.cos(ship.yaw),s=Math.sin(ship.yaw),speed=clamp(ship.speed/.48);
    const t=motion?time:0;
    for(const wave of this.carriers)wave.phase(this.centerX,this.centerZ,t);
    const [main,cross,cap,cap2,swirl,ridge]=this.carriers;
    const h=this.height,uv=this.uv,xShift=this.centerX-ship.origin[0],zShift=this.centerZ-ship.origin[2];
    const surge=motion?1.375+rough*1.465:0,crestScale=.828+rough*.762;
    for(let row=0,k=0;row<side;row++){
      const dz=axis[row]+zShift;
      for(let col=0;col<side;col++,k++){
        const dx=axis[col]+xShift,r2=dx*dx+dz*dz;
        // The second harmonic steepens a moving lip without raising the mean
        // sea level. Leave the largest storm swell within the old height range.
        const salt=this.salt[k],broad=main.at(col,row),sideWave=cross.at(col,row);
        const peak=.11*(2*broad*broad-1)+.057*broad*sideWave;
        const swell=this.swell[k]*(.137*(broad+peak)+.054*sideWave);
        const breaker=ridge.at(col,row);
        const whitewater=smooth((breaker-.33)*1.62);
        const capA=cap.at(col,row),capB=cap2.at(col,row);
        const short=.044*capA+.024*capB+.049*breaker+whitewater*(.018+.012*capA);
        // Fragments break where the two trains converge, not in a uniform band.
        const breaking=whitewater*(.70+.30*capB)+.20*capA*capA;
        const localDrop=1-smooth((r2-99)/134);
        const open=1+(.26-.06*rough)*smooth((r2-32)/66);
        const chop=(swell*surge+short*crestScale*(.58+.42*localDrop)+salt*.0046*localDrop)*this.falloff[k]*open;
        const along=dx*c-dz*s;
        let wake=0;
        if(r2<259&&along<prow+.68){
          const across=Math.abs(dx*s+dz*c),rear=Math.max(0,wakeStart-along);
          const width=beam[Math.max(0,Math.min(beam.length-1,Math.round((along-wakeStart)*100)))];
          const offset=across-width-rear*(.16+.08*speed);
          if(Math.abs(offset)<1.62+.072*rear||speed>0&&rear>0&&across<1.26+rear*.17){
            const eddy=swirl.at(col,row);
            const ebb=Math.sin(offset*12.7+along*2.2-t*4.17+salt*.61);
            const crest=.067+.068*eddy+.031*salt;
            const edge=1-smooth((Math.abs(offset-crest)-.015)/(.20+.23*speed+.039*rear));
            const flank=(.46+.35*speed)*edge*(.72+.28*ebb)*(1-smooth((along-prow+.38)/1.05));
            const bow=smooth((along-1.43)/2)*edge*(.21+.25*speed)*(1-smooth((along-prow)/.68));
            const aerated=.82+.18*Math.sin(rear*6.15+across*3.25-t*5.58+.34*salt);
            const propeller=speed*smooth(rear*2)*(1-smooth((across-.44)/(.58+rear*.16)))*(.75+.25*ebb)*aerated;
            const band=1-smooth(Math.abs(offset-.44-.054*rear-.086*eddy)/.33);
            wake=clamp((flank+bow+propeller+.23*speed*band*(1+ebb))*(1-smooth(rear/10)))
              *(.80+.22*eddy+salt*.20);
          }
        }
        const raw=chop+wake*(.118+.073*speed);
        const quantum=.022+rough*.016;
        const a=raw/quantum,whole=Math.floor(a);
        h[k]=raw+.36*(smooth((a-whole-.12)/.76)-(a-whole))*quantum;
        const crest=smooth((raw-.107-rough*.129)/(.127+rough*.144))*(.33+.76*breaking);
        const foam=clamp((speed*.25+1.11)*wake+crest*(.595+.475*rough)*(.86+.14*salt));
        const face=clamp(.51+salt*.028+chop*1.77+short*.84);
        uv[k*2]=foam;uv[k*2+1]=face;
      }
    }
    for(let k=0;k<positions;k++)this.position[k*3+1]=h[k];
    return true;
  }
  private cell(at:number) {
    if(Math.abs(at)<half*step)return Math.floor(at/step)+count/2;
    const end=axis.findIndex(x=>x>at);
    return end<0?count-1:Math.max(0,end-1);
  }
  level(x:number,z:number) {
    const p=this.position,k=this.cell(z-this.centerZ)*side+this.cell(x-this.centerX);
    const u=clamp((x-p[k*3])/(p[k*3+3]-p[k*3])), v=clamp((z-p[k*3+2])/(p[(k+side)*3+2]-p[k*3+2]));
    const a=this.height[k],b=this.height[k+1],c=this.height[k+side],d=this.height[k+side+1];
    return u>v?a+(b-a)*u+(d-b)*v:a+(c-a)*v+(d-c)*u;
  }
}
const limit=(n:number,m:number)=>Math.min(m,Math.max(-m,n));
export class HullMotion {
  roll=0;trim=0;bob=0;sway=0;bend=0;
  private angle=0;private velocity=0;
  reset(){
    this.roll=this.trim=this.bob=this.sway=this.bend=this.angle=this.velocity=0;

  }
  step(frame:ShipPose,level:(x:number,z:number)=>number,seconds:number,rough:number,secondsDelta:number,motion:boolean) {
    const c=Math.cos(frame.yaw),s=Math.sin(frame.yaw);
    const sea=(x:number,z:number)=>level(frame.origin[0]+c*x+s*z,frame.origin[2]-s*x+c*z);
    const aft=sea(-3.17,0),middle=sea(0,0),fore=sea(3.04,0);
    const heave=.3*(aft+fore)+.4*middle;
    const slope=(x:number)=>Math.atan2(sea(x,-1.59)-sea(x,1.59),3.18);
    const swell=(.017+.042*rough)*Math.sin(1.64*seconds+frame.yaw*.47);
    const bank=(.29*slope(-2.6)+.46*slope(0)+.25*slope(2.6))*.84+swell;
    const rise=Math.atan2(fore-aft,6.21)*.65+.29*swell;
    const dt=Math.min(.16,secondsDelta);
    if(!motion){
      this.bob=heave;
      this.roll=this.trim=this.sway=this.bend=this.angle=this.velocity=0;
    }else{
      this.bob+=(heave-this.bob)*(1-Math.exp(-dt*8.4));
      this.roll+=(limit(bank,.134)-this.roll)*(1-Math.exp(-dt*6.35));
      this.trim+=(limit(rise,.059)-this.trim)*(1-Math.exp(-dt*4.82));
      this.angle+=(this.roll-this.angle)*(1-Math.exp(-dt*3.13));
      this.sway=limit(this.angle*.69-this.roll*.23,.055);
      // Elastic whip responding to a change of heel with a delayed spring.
      for(let t=dt;t>0;t-=1/90){
        const h=Math.min(1/90,t);
        this.velocity+=((-.64*this.roll+2.2*(this.angle-this.roll)-this.bend)*99-6.4*this.velocity)*h;
        this.bend=limit(this.bend+this.velocity*h,.16);
      }
    }
    frame.roll=this.roll;frame.trim=this.trim;
  }
}
