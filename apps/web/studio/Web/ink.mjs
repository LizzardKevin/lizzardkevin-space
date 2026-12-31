// Both reading surfaces use the same colourless mask. The grid is measured
// in the plane's own units, so moving the camera never slides it over the ink.
export function setInkGrid(target,width,ratio){
  const columns=Math.max(82,Math.min(340,Math.round(width/3.45)))
  target.set(columns,Math.round(columns/ratio))
}
export const inkVertex=`
  varying vec2 look;
  void inkView(vec4 eye){
    vec3 v=normalize(-eye.xyz);
    look=vec2(dot(v,normalize(modelViewMatrix[0].xyz)),-dot(v,normalize(modelViewMatrix[1].xyz)));
  }
`
export const inkFragment=`
  varying vec2 look;
  float pixelNoise(vec2 p){
    return fract(52.982*fract(dot(p,vec2(.06711,.005837))));
  }
  // Ink is black. All highlights, the reflected image and the gaps between
  // emitters change only its coverage. Return premultiplied white light and alpha.
  vec2 printLight(sampler2D map,vec2 p,vec2 uv,vec2 grid,float atlasScale,float fade,float t,float bar){
    vec2 g=p*grid,cell=floor(g),d=fract(g)-.5;
    float n=pixelNoise(cell);
    vec2 pixel=vec2(length(vec2(dFdx(g.x),dFdy(g.x))),length(vec2(dFdx(g.y),dFdy(g.y))));
    float clarity=1.-smoothstep(.33,.78,max(pixel.x,pixel.y));
    float aa=clamp(.42*max(pixel.x,pixel.y),.035,.22);
    float r=length(max(abs(d)-.212,vec2(0.)));
    float dotMask=1.-smoothstep(.205-aa,.228+aa,r);
    float field=1.-smoothstep(.122-aa,.156+aa,length(d));
    vec2 echoCell=fract(g-look*1.32-.16)-.5;
    float rear=1.-smoothstep(.20-aa,.245+aa,length(echoCell));
    vec2 texel=vec2(1.,-atlasScale)/grid;
    vec2 snapped=uv-d*texel*(.208*clarity);
    float letter=texture2D(map,snapped,-.24).a;
    float haze=texture2D(map,uv,2.12).a;
    float echo=texture2D(map,uv-texel*(look*.86+vec2(.05,.16)),.26).a;
    float pixels=mix(1.,.55+.48*dotMask,clarity);
    float modulation=1.-clarity*(.045*n+.058*step(.5,fract(cell.y*.5)));
    float ink=smoothstep(.015,.965,letter)*min(.988,pixels*modulation)*.986*fade;
    float behind=max(0.,echo-letter)*.19*fade;
    ink=max(ink,max(behind,bar));
    // Fade the field over the same distance as the photograph. The ink
    // gets a shorter fade so the outer letters and scroll thumb stay legible.
    vec2 side=min(p,1.-p);
    float veil=smoothstep(.0,.136,side.x*grid.x/grid.y)*smoothstep(.0,.134,side.y);
    ink*=smoothstep(.0,.034,side.x)*smoothstep(.0,.031,side.y);
    float rim=(1.-smoothstep(.035,.5,letter))*smoothstep(.01,.31,haze)*fade;
    float glimmer=.5+.5*sin(n*6.283+t*1.12);
    float glow=.044+.052*dotMask+clarity*rear*(.072+.064*glimmer);
    float facets=veil*clarity*(.034+.016*n)*max(0.,.90-dotMask);
    float white=veil*clamp(glow+rim*.52,0.,.96)*(1.-ink);
    float gridShade=veil*clarity*(.105+.086*n)*field;
    float shadow=(facets+gridShade)*(1.-ink)*(1.-white);
    return vec2(white,clamp(ink+white+shadow,0.,1.));
  }
  vec4 blackType(sampler2D map,vec2 p,vec2 uv,vec2 grid,float atlasScale,float fade,float t,float bar){
    vec2 c=printLight(map,p,uv,grid,atlasScale,fade,t,bar);
    float light=c.x/max(c.y,.0001);
    // Blend the two neutral layers in the display's output space.
    return vec4(vec3(pow(max(0.,light),2.2)),c.y);
  }
  float inkRail(vec2 p,vec3 rail,float shown){
    float dx=abs(p.x-rail.x),px=max(.0001,fwidth(p.x));
    float thumb=smoothstep(rail.y-.008,rail.y+.008,p.y)*(1.-smoothstep(rail.z-.008,rail.z+.008,p.y));
    return shown*((1.-smoothstep(px*.72,px*1.58,dx))*.19+(1.-smoothstep(px*1.46,px*2.32,dx))*.68*thumb);
  }
`
