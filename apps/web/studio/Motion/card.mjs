// SPACE / signature 1. Keep the recipe independent of the clock, viewport,
// device, locale, interaction history and WebGL implementation.
export function field(text){
  const name=String(text).normalize('NFKC').trim().replace(/\s+/gu,' ')
  const key=name.toLowerCase()
  let h=2166136261
  for(const c of key)h=Math.imul(h^c.codePointAt(0),16777619)
  const mix=x=>{
    x=Math.imul(x^(x>>>16),0x7feb352d)
    x=Math.imul(x^(x>>>15),0x846ca68b)
    return (x^(x>>>16))>>>0
  }
  const seed=mix(h)
  const random=i=>mix(seed+Math.imul(i,0x9e3779b9))/4294967296
  const kinds=['Pure Field','Grain','ASCII','Dither','Halftone','Sparkle','Liquid','Mosaic','Chroma']
  const weights=[39,13,12,10,9,7,5,4,1]
  let p=Math.floor(random(1)*100),algorithm=0
  while(p>=weights[algorithm])p-=weights[algorithm++]
  // The two creator signatures share Chroma, but keep their own colour and motion.
  if(key==='lizzardkevin'||key==='光脚的大树')algorithm=kinds.indexOf('Chroma')
  const hsv=(h,s,v)=>[0,4,2].map(n=>{
    const k=(n+h*6)%6
    return v*(1-s*Math.max(0,Math.min(1,k,4-k)))
  })
  const hue=key==='光脚的大树'?.432:random(2),drift=(random(3)>.5?1:-1)*(.034+.17*random(4))
  return {name,seed,algorithm,kind:kinds[algorithm],rarity:weights[algorithm],
    flow:[random(5)*6.2831853,.52+random(6)*.62,random(7)*2-1,.6+.8*random(8)],
    shape:[random(9),random(10),random(11),random(12)],
    dark:hsv(hue,.44+random(13)*.48,.085+random(14)*.14),
    middle:hsv(hue,.53+random(15)*.43,.53+random(16)*.37),
    bright:hsv(1+hue+drift,.4+random(17)*.49,1),
    highlight:hsv(1+hue+2*drift,.06+random(18)*.24,1)}
}

export const fieldFragment=`uniform vec2 size;
uniform vec4 flow, shape;
uniform vec3 dark, middle, bright, highlight;
uniform int mode;
uniform float elapsed;
float T;
float hash(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.1147,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
mat2 rotate(float a){
  return mat2(cos(a),sin(a),-sin(a),cos(a));
}
vec3 pigment(float f){
  vec3 c=mix(dark,middle,smoothstep(.02,.69,f));
  c=mix(c,bright,smoothstep(.49,.91,f));
  return mix(c,highlight,smoothstep(.78,1.05,f));
}
// The bend, phase, shear, speed and width all come from the same signature.
float silk(vec2 p){
  p=rotate(.31*flow.z)*p;
  float a=T*.79+shape.x*6.28;
  float b=p.x*(2.15+shape.y)+a;
  float y=p.y+.26*sin(b+.84*cos(p.y*3.2-T*.34))+.13*cos(p.x*4.1-a*.8);
  float w=(.145+.115*shape.z+.125*(.5+.5*cos(b)))*(.77+.23*flow.w);
  float d=abs(y)/w;
  float band=exp(-d*d*.74);
  float seam=.12*exp(-d*d*10.0);
  float back=.21*exp(-pow(abs((y+.52*sin(b+1.2))/.32),2.0));
  return .06+.74*band+seam+.77*back;
}
float tide(vec2 p){
  p+=.13*sin(p.yx*3.7+vec2(T,-T*.76));
  vec2 q=rotate(.72*flow.z)*p;
  float d=q.y+.215*sin(3.75*q.x-T+.85*sin(2.6*q.y+T));
  return .09+.72*exp(-abs(d)*3.3)+.22*exp(-abs(d-.26*sin(5.*q.x+T))*7.);
}
float marble(vec2 p){
  vec2 a=p;
  for(int i=1;i<=4;i++){
    float f=float(i);
    p+=.17/f*vec2(sin(4.3*f*p.y+T+shape.x*4.),cos(4.8*f*p.x-.65*T+shape.y*4.));
  }
  float h=sin(6.8*p.x+T)+cos(6.1*p.y-T*.72)+sin(3.7*(p.x+p.y)+T*.43);
  return .23+.48*exp(-abs(h)*.9)+.27*exp(-abs(h-.33)*6.)+.11*sin(h*3.+a.x);
}
float glyph(vec2 cell, float density){
  // Five by seven, packed as seven 5-bit rows. Keep a one-dot gutter.
  ivec2 g=ivec2(floor(fract(cell)*vec2(6.,8.)));
  if(g.x>4||g.y>6)return 0.;
  int id=int(clamp(density*8.,0.,7.));
  int k=g.y;
  int m=0;
  if(id==0)m=k==1?4:0;
  if(id==1)m=k==3?14:0;
  if(id==2)m=k==3?31:(k>0&&k<6?4:0);
  if(id==3)m=(k==1||k==5)?17:(k==2||k==4?10:(k==3?4:0));
  if(id==4)m=(k==0||k==6)?14:17;
  if(id==5)m=(k==2||k==4)?31:10;
  if(id==6)m=(k==0||k==3||k==6)?31:17;
  if(id==7)m=k==0||k==6?14:(k==1||k==5?17:29);
  return float((m>>g.x)&1);
}
float bayer(vec2 pos){
  ivec2 q=ivec2(pos);
  int k=0;
  for(int i=0;i<3;i++){
    int x=(q.x>>i)&1, y=(q.y>>i)&1;
    k=k*4+((x^y)*2+y);
  }
  return (float(k)+.5)/64.;
}
vec3 sampleFieldAt(vec2 coord){
  T=flow.x+elapsed*flow.y;
  vec2 uv=coord/size;
  vec2 p=(uv-.5)*vec2(2.,1.);
  vec3 c;
  if(mode==0){
    c=pigment(silk(p));
  }else if(mode==1){
    float f=tide(p);
    float dust=hash(coord+floor(T*13.));
    float fine=hash(floor(uv*vec2(810.,405.))+floor(T*7.));
    c=pigment(f+.26*(dust+fine-1.))+.17*(dust-.5);
  }else if(mode==2){
    vec2 grid=vec2(139.,54.);
    vec2 cell=uv*grid;
    vec2 q=((floor(cell)+.5)/grid-.5)*vec2(2.,1.);
    float f=silk(q);
    float bits=glyph(cell,f+.11*sin(T+hash(floor(cell))*6.28));
    c=pigment(f)*.49+bits*pigment(f+.18)*.68;
  }else if(mode==3){
    vec2 grid=vec2(372.,186.);
    vec2 q=floor(uv*grid);
    float f=tide(((q+.5)/grid-.5)*vec2(2.,1.));
    float threshold=bayer(q);
    c=pigment(floor(f*4.2+threshold)/4.2);
    c+=.094*(threshold-.5);
  }else if(mode==4){
    mat2 turn=rotate(.49+shape.y*.34);
    float freq=61.+floor(26.*shape.w);
    vec2 pos=turn*p*freq;
    vec2 cell=transpose(turn)*(floor(pos)+.5)/freq;
    float f=silk(cell);
    float d=length(fract(pos)-.5);
    float r=.082+.412*clamp(f,0.,1.);
    float aa=.7*freq/size.y;
    c=mix(dark*.74,pigment(.17+.86*f),1.-smoothstep(r-aa,r+aa,d));
    c+=.19*pigment(f);
  }else if(mode==5){
    float f=silk(p);
    c=pigment(.88*f);
    for(int i=0;i<3;i++){
      float n=float(i);
      vec2 grid=p*(19.+21.*n)+vec2(T*.19,T*.13)*n;
      vec2 id=floor(grid);
      float phase=hash(id+23.*n);
      vec2 d=abs(fract(grid)-.2-.6*vec2(hash(id),hash(id+7.)));
      float flash=pow(.5+.5*sin(3.1*T+phase*31.4),9.);
      float star=exp(-length(d)*31.)+.58*exp(-min(d.x,d.y)*75.-max(d.x,d.y)*6.);
      c+=highlight*star*flash*step(.42,phase)*(.61+f)*2.6;
    }
  }else if(mode==6){
    float m=marble(p);
    c=pigment(m);
    c+=highlight*.25*pow(max(0.,cos(14.*m+T*.21)),9.);
  }else if(mode==7){
    vec2 grid=vec2(80.,40.)*(.75+shape.w*.72);
    vec2 cell=floor(uv*grid);
    vec2 q=((cell+.5)/grid-.5)*vec2(2.,1.);
    float f=silk(q)+.1*(hash(cell)-.5);
    float glint=dot(fract(uv*grid)-.5,vec2(-.06,.13));
    c=pigment(f+glint);
  }else{
    // Thin-film colour bands refract along the normal to the moving crest.
    vec2 q=rotate(flow.z*.25)*p;
    if(shape.x<.5){
      vec2 drift=vec2(.29*sin(T*.72),.085*cos(T));
      vec2 lensPoint=q-drift;
      float lens=exp(-2.58*dot(lensPoint,lensPoint));
      q=rotate(lens*(2.1+.68*sin(T*.81)))*lensPoint+drift;
    }
    vec2 normal=vec2(cos(T*.5+q.y*3.),sin(T*.59+q.x*4.));
    vec2 offset=(.046+.025*shape.w)*normal;
    vec3 spectrum=vec3(silk(q-offset),silk(q),silk(q+offset));
    float f=tide(q),crest=silk(q);
    vec3 film=.5+.5*cos(vec3(.3,2.4,4.5)+T+13.*f+4.*q.x+shape.w*6.);
    c=pigment(crest*.84)*.63+.57*pow(max(spectrum,vec3(0.)),vec3(2.5));
    c+=film*(.11+.55*f)*smoothstep(.02,.7,crest+f*.4);
    c+=.17*highlight*exp(-abs(f-.6)*21.);
    float peak=max(c.r,max(c.g,c.b));
    c*=(1.-exp(-1.54*peak))/max(.001,peak);
  }
  float edge=1.-smoothstep(.39,1.33,length(p*vec2(.92,1.18)));
  return c*(.68+.32*edge);
}`

function paint(canvas,card,seconds,recipe,mode='card',fragment=fieldFragment){
  if(!paint.renderer){
    const screen=document.createElement('canvas')
    screen.width=1440;screen.height=720
    const gl=screen.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false})
    const program=gl.createProgram()
    function shader(type,source){
      const part=gl.createShader(type)
      gl.shaderSource(part,source)
      gl.compileShader(part)
      if(!gl.getShaderParameter(part,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(part))
      gl.attachShader(program,part)
      gl.deleteShader(part)
    }
    shader(gl.VERTEX_SHADER,`#version 300 es
      void main(){
        vec2 corner=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);
        gl_Position=vec4(corner,0.,1.);
      }`)
    shader(gl.FRAGMENT_SHADER,`#version 300 es
precision highp float;
precision highp int;
out vec4 pixel;
${fragment}
void main(){pixel=vec4(sampleFieldAt(gl_FragCoord.xy),1.);}`)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const loc={}
    for(const name of ['size','mode','elapsed','flow','shape','dark','middle','bright','highlight']){
      loc[name]=gl.getUniformLocation(program,name)
    }
    paint.renderer={gl,screen,loc}
  }
  const {gl,screen,loc}=paint.renderer
  const spec=recipe(card.text)
  const w=canvas.width,h=canvas.height
  gl.viewport(0,0,w,h)
  gl.uniform2f(loc.size,w,h)
  gl.uniform1i(loc.mode,spec.algorithm)
  gl.uniform1f(loc.elapsed,(card.time||0)+seconds)
  gl.uniform4fv(loc.flow,spec.flow);gl.uniform4fv(loc.shape,spec.shape)
  for(const key of ['dark','middle','bright','highlight'])gl.uniform3fv(loc[key],spec[key])
  gl.drawArrays(gl.TRIANGLES,0,3)
  const c=canvas.getContext('2d')
  c.drawImage(screen,0,screen.height-h,w,h,0,0,w,h)
  if(mode==='display')return canvas
  c.save()
  c.scale(w/1200,h/600)
  if(mode==='card'){
    const shade=c.createLinearGradient(0,390,0,600)
    shade.addColorStop(0,'#03051400');shade.addColorStop(1,'#04061085')
    c.fillStyle=shade;c.fillRect(0,390,1200,210)
  }
  c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff'
  const face=' Arial,"Microsoft YaHei",sans-serif'
  c.font='bold 76px'+face
  const size=Math.min(76,76*1024/Math.max(1,c.measureText(spec.name).width))
  c.font='bold '+size+'px'+face
  // Keep the brightest part of the moving band from washing out thin strokes.
  c.save()
  c.translate(600,300)
  c.scale(.5*c.measureText(spec.name).width+size*1.2,size*1.42)
  const ink=c.createRadialGradient(0,0,0,0,0,1)
  ink.addColorStop(0,'#03060ca6');ink.addColorStop(.54,'#03060c91');ink.addColorStop(1,'#03060c00')
  c.fillStyle=ink;c.fillRect(-1,-1,2,2)
  c.restore()
  c.shadowColor='#080923c0';c.shadowBlur=w*.006;c.shadowOffsetY=w*.0018
  c.fillText(spec.name,600,300)
  if(mode==='card'){
    c.shadowBlur=0;c.shadowOffsetY=0;c.fillStyle='#ffffffeb'
    c.textAlign='left';c.font='bold 24px'+face
    c.fillText(spec.kind+'  ·  '+spec.rarity+'%',44,550)
  }
  c.restore()
  return canvas
}

export function drawCard(canvas,state,seconds=0){
  return paint(canvas,state,seconds,field)
}
export function drawImageFrame(canvas,state,seconds){
  return paint(canvas,state,seconds,field,'image')
}
export function drawDisplay(canvas,state){
  return paint(canvas,state,0,field,'display')
}
export function sampleField(text,time,plot){
  const c=document.createElement('canvas')
  c.width=60;c.height=30
  drawDisplay(c,{text,time})
  const data=c.getContext('2d').getImageData(0,0,60,30).data
  for(let j=0;j<30;j++)for(let i=0;i<60;i++){
    const k=4*(60*j+i),r=data[k],g=data[k+1],b=data[k+2]
    plot(i,j,(r<<16)|(g<<8)|b,Math.max(r,g,b)/510)
  }
}
export function cardSource({text}){
  const en=typeof document!=='undefined'&&document.documentElement.lang==='en'
  const data=JSON.stringify({text:field(text).name,time:0}).replace(/[<>&\u2028\u2029]/g,
    c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))
  return `<!doctype html>
<html lang="${en?'en':'zh-CN'}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SPACE / ${en?'Animated card':'动态名片'}</title>
<style>
body{margin:0;display:grid;min-height:100dvh;place-items:center;background:#111217}
canvas{width:min(92vw,176vh,1440px);height:auto;box-shadow:0 14px 40px #03040933}
</style>
<canvas width="1440" height="720" aria-label="${en?'Your animated card':'专属动态名片'}"></canvas>
<script>
const card = ${data}
const field = ${field.toString()}
const paint = ${paint.toString()}
const fieldFragment = ${JSON.stringify(fieldFragment)}
const canvas = document.querySelector('canvas')
const start = performance.now()
let last = -Infinity
function frame(now) {
  if (now - last >= 1000/30 - 1) {
    paint(canvas, card, Math.max(0, now - start) / 1000, field, 'card', fieldFragment)
    last = now
  }
  requestAnimationFrame(frame)
}
frame(start)
</script></html>`
}
