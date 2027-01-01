import { MeshoptDecoder } from "meshoptimizer/decoder";
import { unpackStudio } from "../studioTransfer";
import { makeCabinetPick } from "./cabinetPick";
import paintUrl from "./cabinet.webp";
import { catalogue } from "./studioCatalogue";
import { combineView, type StudioView, type View } from "./studioView";

// Two draws of the actual resting assembly while the full controller starts.
// The 16-byte vertex layout is written by tools/bake-phone-desk.mjs.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec2 oct;
layout(location=2) in vec4 base;
layout(location=3) in vec2 uv;
layout(location=4) in float slot;
uniform float lift[11];
uniform vec3 right,up,axis;
uniform vec4 frame;
uniform float distanceToDesk;
out vec4 color;
out vec2 coords;
flat out int isPanel;
void main(){
  vec3 p=position/36000.-vec3(.135,.23,-.057);
  isPanel=slot==13. ? 1 : 0;
  if(slot>0.&&slot<11.)p+=lift[int(slot)]*(slot<7.?vec3(0.,.024,.011):vec3(0.,.016,.002));
  float depth=distanceToDesk-dot(axis,p);
  vec2 xy=vec2(dot(right,p),dot(up,p));
  gl_Position=vec4(xy*frame.xy+frame.zw*depth,depth*1.008-.14,depth);
  vec3 n=vec3(oct,1.-abs(oct.x)-abs(oct.y));
  if(n.z<0.) n.xy=(1.-abs(n.yx))*sign(n.xy);
  n=normalize(n);
  vec3 eye=normalize(distanceToDesk*axis-p),r=reflect(-eye,n);
  float edge=pow(max(0.,1.-abs(dot(eye,n))),3.);
  float packedInk=floor(base.w*255.+.5);
  float metal=floor(packedInk/32.)/7., alpha=mod(packedInk,32.)/31.;
  float light=.65+.14*n.y+.34*max(0.,dot(n,vec3(-.3,.8,.5)))+.24*max(0.,dot(n,vec3(.8,.4,.36)));
  float cards=1.-smoothstep(.07,.37,abs(abs(r.x)-.79));
  color.rgb=base.rgb*mix(light,.62+.35*cards,metal)+vec3(.07*edge+.046*cards);
  color.a=alpha<.90?min(.94,alpha+.24*edge+.05*cards):1.;
  // ActiveMatrix uses the same physical face as the full player.
  coords=isPanel==1 ? (position.xy/36000.-vec2(.00566667,.36425))/vec2(.276,-.145) : uv;
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 coords;
uniform sampler2D atlas;
uniform sampler2D titleInk;
uniform vec2 transport;
flat in int isPanel;
in vec4 color;
out vec4 pixel;
void main(){
  pixel=color;
  if(isPanel==1) {
    vec2 xy=coords*vec2(64.,32.);
    vec2 centre=floor(xy)+.5;
    float dots=texture(titleInk,centre/vec2(64.,32.)).a;
    if(int(xy.y)==28&&centre.x>6.&&centre.x<58.){
      float progress=(centre.x-6.)/52.;
      float beam=smoothstep(.78,1.,cos((progress-transport.y)*6.283));
      dots=transport.x<0.?0.:max(progress<=transport.x?.70:.07,beam);
    }
    float radius=length(xy-centre);
    float lit=1.-smoothstep(.34,.58,radius);
    vec3 face=vec3(.751,.75,.74)-.045*lit;
    pixel=vec4(mix(face,vec3(1.),dots*(.50+.5*lit)),1.);
  }else if(coords.x>0.){
    vec4 ink=texture(atlas,coords);
    pixel*=ink;
    if(ink.a<.01)discard;
  }
}`;

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t*t*t*(t*(6*t-15)+10);
};
const high = (angle: number) => smooth((angle-15)/25);
const radians = Math.PI / 180;
const focal = 1 / Math.tan(17.5*radians);

// Match the controller's orbit pivot and centre the same outline, including
// the rack and headphones. The camera must not jump at the handover.
function camera(w: number, h: number, hand: View, tilt: View, outline: Float32Array) {
  const { yaw, pitch } = combineView(hand, tilt);
  const az = yaw+30, el = pitch+28.5, ratio = w/h;
  const c = Math.cos(az*radians), s = Math.sin(az*radians);
  const t = Math.sin(el*radians), u = Math.cos(el*radians);
  const square = Math.max(0, Math.min(1, (ratio-.64)/.19, (1.34-ratio)/.24));
  const left = Math.max(0, Math.min(1, -yaw/24));
  const low = w>h ? Math.max(0,pitch/19) : 0;
  const scale = .9-.11*square+Math.abs(yaw)*.00086+left*.22+Math.abs(pitch)*.0019+low*.08;
  let distance = Math.max(.835/ratio,.696*h/Math.max(172,h-(h>565?76:49)))*.5*focal;
  distance += .185*16/49+.125*high(el)*(.66+.34*high(Math.abs(az)));
  distance *= scale*(1+.176*smooth((1.34-ratio)/.24)*smooth((ratio-.64)/.19));
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(let i=0;i<outline.length;i+=3){
    const x=outline[i]-.135,y=outline[i+1]-.23,z=outline[i+2]+.057;
    const d=distance-u*(x*s+z*c)-y*t;
    const px=(x*c-z*s)/d,py=(y*u-t*(x*s+z*c))/d;
    x0=Math.min(x0,px); x1=Math.max(x1,px);
    y0=Math.min(y0,py); y1=Math.max(y1,py);
  }
  const zoom=hand.zoom??1;
  const dx=(-.5*(x0+x1)*focal/ratio-.04+.09*left)*zoom+2*(hand.panX??0);
  const dy=(-.5*(y0+y1)*focal+.08*low)*zoom-2*(hand.panY??0);
  return {right:[c,0,-s],up:[-s*t,u,-c*t],axis:[s*u,t,c*u],distance,frame:[zoom*focal/ratio,zoom*focal,dx,dy]};
}

export async function cabinet(canvas: HTMLCanvasElement, view: StudioView, signal: AbortSignal) {
  signal.throwIfAborted();
  const meshUrl = new URL("./cabinet.bin", import.meta.url);
  const image = new Image();
  image.src = paintUrl;
  const [data] = await Promise.all([
    fetch(meshUrl, {signal, priority:"high"}).then(response => unpackStudio(response, () => {
      canvas.dispatchEvent(new Event("studio-progress"));
    })), image.decode(), MeshoptDecoder.ready,
  ]);
  signal.throwIfAborted();
  const [count,opaque,glass,bytes,length] = new Uint32Array(data,0,5);
  const outline = new Float32Array(data,20,length).slice();
  const slots = new Uint8Array(data,20+outline.byteLength,count).slice();
  const offset = 20+outline.byteLength+slots.byteLength;
  const vertices = new Uint8Array(16*count), indices = new Uint8Array(4*(opaque+glass));
  MeshoptDecoder.decodeVertexBuffer(vertices,count,16,new Uint8Array(data,offset,bytes));
  MeshoptDecoder.decodeIndexBuffer(indices,opaque+glass,4,new Uint8Array(data,offset+bytes));
  const pick=makeCabinetPick(vertices,indices,slots,opaque);
  const gl=canvas.getContext("webgl2",{alpha:false,antialias:true});
  if(!gl) throw Error("No preview context");
  const program=gl.createProgram()!;
  const buffers: WebGLBuffer[]=[];
  const texture=gl.createTexture(), display=gl.createTexture();
  signal.addEventListener("abort",()=>{
    for(const buffer of buffers)gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteTexture(display);
    gl.deleteProgram(program);
    canvas.width=canvas.height=1;
  },{once:true});
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
    const shader=gl.createShader(type)!;
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)??"STUDIO");
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,display);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.uniform1i(gl.getUniformLocation(program,"titleInk"),1);
  const bar=gl.getUniformLocation(program,"transport");
  const title=document.createElement("canvas");
  title.width=64;title.height=32;
  const pen=title.getContext("2d")!;
  const letter=(id:string)=>{
    const work=catalogue.find(item=>item.id===id)??catalogue[0];
    pen.clearRect(0,0,64,32);
    pen.textAlign="center";
    pen.font="bold 8px sans-serif";
    pen.fillText(work.code,32,10,56);
    pen.font='10px "SPACE Ink Entry", sans-serif';
    pen.fillText(work.spine.en.toUpperCase(),32,23,58);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,title);
  }
  for(const [type,data] of [[gl.ARRAY_BUFFER,vertices],[gl.ELEMENT_ARRAY_BUFFER,indices]] as const){
    const buffer=gl.createBuffer()!;
    buffers.push(buffer);
    gl.bindBuffer(type,buffer);
    gl.bufferData(type,data,gl.STATIC_DRAW);
  }
  for(const [i,n,type,start] of [[0,3,gl.SHORT,0],[1,2,gl.BYTE,6],[2,4,gl.UNSIGNED_BYTE,8],[3,2,gl.UNSIGNED_SHORT,12]]){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,n,type,i>0,16,start);
  }
  const media=gl.createBuffer()!;
  buffers.push(media);
  gl.bindBuffer(gl.ARRAY_BUFFER,media);
  gl.bufferData(gl.ARRAY_BUFFER,slots,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4,1,gl.UNSIGNED_BYTE,false,1,0);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);

  const uniform=(name:string)=>gl.getUniformLocation(program,name);
  const right=uniform("right"),up=uniform("up"),axis=uniform("axis"),frame=uniform("frame"),dist=uniform("distanceToDesk");
  const heights=uniform("lift[0]");
  const raised=new Float32Array(11), from=new Float32Array(11);
  let pending=0, selected:string|undefined, medium=0, start=-Infinity;
  let lastPose: ReturnType<typeof camera> | undefined;
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  const draw = () => {
    pending=0;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h||signal.aborted)return;
    const ratio=Math.min(devicePixelRatio,1.25,Math.sqrt(540000/(w*h)));
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const pose=camera(w,h,view.pose,view.tilt,outline);
    if(canvas.dataset.night==="true")gl.clearColor(39/255,40/255,41/255,1);
    else gl.clearColor(237/255,237/255,234/255,1);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.uniform3fv(right,pose.right);gl.uniform3fv(up,pose.up);gl.uniform3fv(axis,pose.axis);
    gl.uniform4fv(frame,pose.frame);gl.uniform1f(dist,pose.distance);
    const now=performance.now();
    const choice=canvas.dataset.highlight || "";
    if(choice!==selected){
      selected=choice;
      letter(choice);
      const item=catalogue.find(m=>m.id===choice);
      const next=!item?0:item.medium==="sd"?7:parseInt(item.number,10)+(item.medium==="usb"?7:0);
      from.set(raised);
      if(next===medium&&medium) from[medium]*=.56;
      medium=next;
      start=now;
    }
    const t=reduce.matches?1:Math.min(1,(now-start)/360);
    const k=t===1?1:1-Math.exp(-6*t)*(Math.cos(10*t)+.6*Math.sin(10*t));
    for(let i=1;i<raised.length;i++)raised[i]=from[i]+(Number(i===medium)-from[i])*k;
    gl.uniform1fv(heights,raised);
    gl.uniform2f(bar,Number(canvas.dataset.transfer??0),reduce.matches?0:(now%1450)/1450);
    lastPose=pose;
    if(t<1)schedule();
    gl.depthMask(true);gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES,opaque,gl.UNSIGNED_INT,0);
    gl.enable(gl.BLEND);gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES,glass,gl.UNSIGNED_INT,opaque*4);
  };
  const schedule=()=>{if(!pending)pending=requestAnimationFrame(draw);};
  canvas.addEventListener("studio-paint",schedule,{ signal });
  const observer=new ResizeObserver(schedule);
  observer.observe(canvas);
  const unsubscribe=view.subscribe(schedule);
  const timer=window.setInterval(()=>{
    if (!reduce.matches && !document.hidden && canvas.dataset.active==="true") schedule();
  },240);
  signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
  signal.addEventListener("abort",()=>{unsubscribe();observer.disconnect();cancelAnimationFrame(pending);},{once:true});
  await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
  if (gl.isContextLost()) throw Error("Preview context lost");
  return (x:number,y:number) => lastPose && pick(lastPose,raised,x,y,selected);

}
