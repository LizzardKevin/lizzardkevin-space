// In photo mode the same sample IDs settle into a low-discrepancy image plane.
export const vertexShader = `
attribute vec2 grain;
attribute vec3 color;
uniform mat3 basis;
uniform vec2 screenSize, centre;
uniform float titleEdge, unit, pixelScale, seconds, arrival, pressure;
uniform vec3 brush, echo, pulse;
uniform vec4 plate;
uniform int sampleCount;
uniform float printMix, preview, pointCount;
uniform sampler2D photo;
varying vec3 ink;
varying float opacity;

void main() {
  float id = float(gl_VertexID + gl_InstanceID * sampleCount);
  float r = float((int(round(grain.x * 255.)) + 97 * gl_InstanceID) & 255) * (1. / 255.);
  vec3 salt = fract(vec3(id) * vec3(.618034,.7548777,.4142136) + r * vec3(13.81,33.21,19.83));
  vec3 n = basis * normal;
  vec3 p = basis * position;
  float ao = grain.y;
  float drift = sin(seconds * 2.1 + r * 6.28 + p.y * 9.);
  float crest = pow(max(0.,cos(7.8*p.y - 2.3*seconds + p.x * 2.)),12.);
  float scatter = smoothstep(.947,1.,salt.y);
  float spacing = unit;
  float spread = 1.;
  #if !defined(COLORED) && !defined(PRINTING)
    // A broad site fills more of the view than a tall sculpture. Decouple
    // grain size from its coarse source mesh and keep thin edges legible.
    spacing = min(unit,.006);
    spread = mix(1.,.55,smoothstep(.005,.006,unit));
  #endif
  p += (salt-.5) * spacing * 1.55 * spread;
  p += n * (.0035 * drift + .009 * crest) * spread;
  scatter += .12 * crest * spread;
  #ifdef PRINTING
    float layer = smoothstep(-.04,.04,position.y + .29*cos(seconds*.95));
    p += basis[1] * layer * .045;
    p.xz += layer * (salt.xy-.5) * .046;
  #endif
  p += scatter * (.035 + .026 * drift) * (n + salt-.5);
  vec2 delta = p.xy - brush.xy;
  float d = length(delta);
  vec2 direction = delta / max(d,.0001);
  float touch = (1. - smoothstep(.005,.18,d)) * brush.z;
  float wake = (1. - smoothstep(0.,.22,distance(p.xy,echo.xy))) * echo.z;
  float radius = distance(p.xy,pulse.xy);
  float ring = (1.-smoothstep(.0,.092,abs(radius-pulse.z*.88))) * (1.-smoothstep(.23,.97,pulse.z));
  float kick = (touch * .52 + wake * .36 + ring * .83) * (.48 + r*.72);
  vec2 tangent = vec2(-direction.y,direction.x);
  float curl = sin(27.*d-6.*seconds+salt.z*1.2);
  p.xy += tangent * curl * (.055*pressure*touch + .022*ring);
  p.xy += direction * (touch * (.035 + pressure*.045) + .025*ring);
  p.xy += (brush.xy-echo.xy) * wake * (.32+.7*r);
  p += kick * (n*.055 + (salt-.5)*(.10 + pressure*.18));
  p.z += kick*.067;
  float join = smoothstep(.13 + .26*salt.x + .14*(position.y+.5),.84+.16*salt.z,arrival);
  float spin = (1.-join)*4.4 + salt.x*6.283;
  vec3 start = vec3(cos(spin),1.3*(salt.y-.5),sin(spin)) * (.15+.56*salt.z);
  start.xy += vec2(sin(spin)*.14,-.09);
  p = mix(start,p,join);
  float intensity = clamp(.08 + .61*ao + .27*max(0.,dot(n,vec3(-.46,.81,.36))) + .1*n.z,0.,1.);
  ink = mix(vec3(.085,.137,.20),vec3(.85,.93,.97),intensity*intensity);
  #ifdef COLORED
    ink = color*(.54+.59*intensity);
  #endif
  vec3 spectral = .52+.48*cos(vec3(.2,2.7,4.4)+p.y*7.+p.z*5.+seconds*.88);
  ink = mix(ink,vec3(.025,.32,.56)+.42*spectral,.33+.21*drift);
  ink += .24*crest;
  #ifdef PRINTING
    ink = mix(ink,vec3(.52,.78,.88),layer*.48);
  #endif
  vec3 rainbow = .48+.43*cos(vec3(.1,2.,4.)+p.y*5.+p.x*3.+seconds*1.6);
  ink = mix(ink,rainbow,clamp((1.-join)*.84+kick*.95+scatter*.52,0.,1.));
  vec2 pixel = p.xy*pixelScale + centre;
  float width = spacing*(.83+.23*r) * (.40 + .13*drift + .09*crest);
  float cellSize = max(.85,pixelScale*width * mix(.36,1.,join) * (1.-scatter*.52) * smoothstep(.0,.25,arrival));
  if (printMix > 0. || preview > 0.) {
    vec2 uv = vec2((id+.5)/pointCount,fract(id*.618034));
    float flow = smoothstep(.21*salt.z,.79+.21*salt.x,printMix);
    vec2 landing = plate.xy + (uv-.5)*plate.zw;
    vec2 paint = clamp((pixel-centre)/pixelScale+.5,.0,1.);
    vec3 dye = texture2D(photo,mix(paint,uv,flow)).rgb;
    ink = mix(ink,dye,max(preview*.82,flow));
    pixel = mix(pixel,landing,flow) + sin(flow*3.14159)*(salt.xy-.5)*pixelScale*.34;
    cellSize = mix(cellSize,1.42*sqrt(plate.z*plate.w/pointCount),flow);
    p.z *= 1.-flow;
  }
  // Fragments thrown beyond the silhouette dissolve before the caption,
  // even during a press wave, intro swirl or deliberate close-up.
  float room = titleEdge - (screenSize.y*.5 - pixel.y) - cellSize;
  opacity = smoothstep(.024,.072,room/screenSize.y);
  gl_Position = vec4(2.*pixel/screenSize,-.5*p.z,1.);
  gl_PointSize = max(1.,cellSize);
}`;

export const fragmentShader = `
uniform float arrival;
varying vec3 ink;
varying float opacity;

void main() {
  gl_FragColor = vec4(ink,opacity*smoothstep(.01,.27,arrival));
}`;
