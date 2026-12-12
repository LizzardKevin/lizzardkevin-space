import { LightGeometry, aqua, blue, gold, ice, type Point } from "./lightGeometry.ts";

const TAU = Math.PI * 2;
const centerX = -.55;

// Each ribbon is continuous in world space. The returning sweep below the
// skirting follows the same phase as the light above it.
export function entryInstallation() {
  const g=new LightGeometry();
  const floor=35.993;
  for(const side of [-1,1]){
    const x=centerX+side*2.956;
    const a:Point=[x,floor+.12,-51.9],b:Point=[x,floor+.12,-21.88];
    g.beam(a,b,[0,1,0],aqua,1,.82,.027);
    g.strip([x,floor,a[2]],[x,floor,b[2]],[-side*1.62,0,0],aqua,.16,0);
    g.beam([x,40.53,-51.9],[x,40.53,-21.84],[0,1,0],ice,.6,.48);
    // Long ribs with a shallow physical stand-off from the plaster.
    for(let i=0;i<60;i++){
      const z=-51.72+.5*i;
      const tall=i%6===0;
      g.stroke([x,36.28,z],[x,40.32,z],[0,0,.008],aqua,tall?.23:.065);
      g.stroke([x,36.19,z],[x,36.19+(tall?.37:.08),z],[0,0,tall?.035:.018],ice,tall?1.3:.65);
      if(tall)g.strip([x,floor,z],[x-side*.9,floor,z],[0,0,.012],ice,.35);
    }
    for(let i=0;i<30;i++) {
      const t=i/29;
      const along=(j:number):Point=>{
        const z=-51.76+j*.17;
        const offset=z+side*2;
        const y=37.2+t*1.9+Math.sin(offset*.61+t*4)*.52+Math.sin(t*5+offset*.29)*.47;
        return [x-side*(.145+.123*Math.sin(offset*.67+t*2)),y,z];
      };
      const c=i===18||i===17?gold:i%5===0?ice:t<.46?aqua:blue;
      const power=i===18?2.9:i%5===0?1.86:.68;
      let previous=along(0);
      for(let j=1;j<=175;j++){
        const p=along(j);
        g.stroke(previous,p,[0,i%5===0?.021:.012,0],c,power,.22);
        if(i%2===0)g.stroke([x-side*(previous[1]-36)*.56,floor,previous[2]],
          [x-side*(p[1]-36)*.56,floor,p[2]],[.023,0,0],c,.074);
        previous=p;
      }
    }
    const curb=centerX+side*.987;
    g.beam([curb,floor,-21.808],[curb,39.0,-21.808],[1,0,0],ice,1,.67,.043);
    g.strip([curb,floor,-21.88],[x,floor,-21.88],[0,0,-1.61],blue,.1,0);
    g.beam([curb,36.98,-21.33],[curb,29.98,-11.03],[0,1,0],aqua,1.04,.61,.03);
    g.beam([curb,38.84,-21.33],[curb,31.84,-11.03],[0,1,0],blue,.63,.8,.02);
    for(let i=0;i<41;i++){
      const z=-21.28+i*.25,y=35.82-7*(z+21.28)/10.25;
      const major=i%5===0;
      g.stroke([curb,y+.24,z],[curb,y+(major?.78:.42),z],[0,0,.028],major?gold:aqua,major?1.65:.72);
    }
    const lane=centerX+side*.76;
    g.stroke([lane,floor,-51.8],[lane,floor,-21.88],[.014,0,0],aqua,.58);
    for(let j=0;j<60;j++){
      const z=-51.6+j*.495;
      g.stroke([lane+side*.07,floor,z],[lane+side*(j%6?.14:.39),floor,z],[0,0,.026],j%6?ice:gold,j%6?.4:1.68);
    }
  }
  g.beam([-1.55,38.98,-21.81],[.45,38.98,-21.81],[0,1,0],ice,1.1,.37);
  for(let i=0;i<3;i++){
    const z=-23.52+i*.41;
    for(const side of [-1,1])g.stroke([centerX+side*.32,floor,z],[centerX,floor,z+.15],[0,0,.035],gold,1.25);
  }
  return g.build();
}

// Suspended line sculpture with open sightlines down the middle of the atrium.
export function atriumMobile() {
  const g=new LightGeometry();
  const start=-Math.PI*.5;
  for(let i=0;i<32;i++){
    const t=i/31, r=2.54+3.62*t;
    const position=(j:number):Point=>{
      const a=start+j/192*TAU;
      const radius=r+Math.sin(3*a+t*4)*.63+Math.sin(a*2+t)*.23;
      return [radius*Math.cos(a),1.27*Math.sin(2*a+t*3)+.72*Math.cos(3*a-t*2)+t*.8,radius*Math.sin(a)];
    };
    const c=i<4?gold:i%6===0?ice:i<22?aqua:blue;
    let prev=position(0);
    for(let j=1;j<=192;j++){
      const p=position(j);
      g.stroke(prev,p,[0,i%6===0?.036:.019,0],c,i%6===0?2.5:1.16,.39);
      if(i%6===0)g.stroke(prev,p,[.046*Math.cos(TAU*j/192+start),0,.046*Math.sin(TAU*j/192+start)],c,1.35,.39);
      if((i===31||i===1)&&j%3===0){
        const [x,y,z]=p;
        const fall=1.6+3*(.5+.5*Math.sin(.23*j+i))**3;
        g.strip(p,[x,y-fall,z],[.011,0,.009],c,.59,0,.39);
        g.stroke([x,y-fall,z],[x,y-fall-.16,z],[.031,0,.022],ice,2.38,.39);
      }
      prev=p;
    }
  }
  for(let i=0;i<240;i++){
    const a=i/240*TAU,r=i%10===0?7.26:7.11;
    g.stroke([7*Math.cos(a),.11,7*Math.sin(a)],[r*Math.cos(a),.11,r*Math.sin(a)],[0,.032,0],i%10?ice:gold,1.58);
  }
  return g.build();
}

export function hallLighting(){
  const g=new LightGeometry();
  // Inner galleries, interrupted at the access bridges.
  for (const y of [21.997,25.0,29.0]) {
    for (const [start,end] of [[-34.4,-21.96],[-17.43,-5.16]]) {
      for (const z of [-15.9,4.59]) {
        g.beam([start,y,z],[end,y,z],[0,0,1],aqua,.57,.9,.028);
      }
    }
    for (const x of [-34.33,-5.21]) {
      for (const [za,zb] of [[-15.8,-9.2],[-2.2,4.44]]) {
        g.beam([x,y,za],[x,y,zb],[1,0,0],ice,.55,.8,.027);
      }
    }
  }
  for(const x of [-7.98,-31.54]){
    for(const z of [-13.12,1.79]){
      g.beam([x,22.04,z],[x,39.91,z],[1,0,0],aqua,.44,.35);
      g.beam([x,22.04,z],[x,39.91,z],[0,0,1],aqua,.44,.35);
    }
  }
  const x=-19.76,z=-5.64;
  for (const y of [24.99,28.99]){
    for(const edge of [-13.12,1.74]) g.beam([-31.53,y,edge],[-7.97,y,edge],[0,1,0],ice,.55,.23,.026);
    for(const edge of [-31.48,-8.05]) g.beam([edge,y,-13.05],[edge,y,1.7],[0,1,0],aqua,.78,.23,.03);
  }
  for(const [cx,cz,r] of [[-12.59,-5.63,2.25],[-19.76,-9.2,2.98],[-26.97,-5.66,2.09]]) {
    g.ellipse([cx,21.997,cz],r,r,aqua,.86,.032,.018);
    g.ellipse([cx,21.998,cz],r,r,aqua,.078,.79);
    for(let i=0;i<72;i++){
      const a=i*TAU/72,u=Math.cos(a),v=Math.sin(a),extra=i%6===0?.22:.093;
      g.stroke([cx+(r+.09)*u,22,cz+(r+.09)*v],[cx+(r+extra+.09)*u,22,cz+(r+extra+.09)*v],
        [-v*.023,0,u*.023],i%6?aqua:gold,.79);
    }
  }
  // The suspended light is reflected as a broad, broken pool at floor level.
  g.ellipse([x,21.992,z],5.35,4.18,blue,.042,3.25);
  for(const sx of [-1.51,.41]){
    g.beam([sx,29,-10.96],[sx,29,1.94],[1,0,0],aqua,.74,.54);
    g.beam([sx,29.96,1.95],[sx,25.99,7.77],[0,1,0],aqua,.76,.46);
  }
  return g.build();
}
